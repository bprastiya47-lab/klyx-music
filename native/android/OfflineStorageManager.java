package __TAKT_PACKAGE__;

import android.content.Context;
import android.net.Uri;
import android.util.Base64;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * Modular offline audio file & storage manager extracted from TaktPlayerPlugin.
 * Handles safe base64/HTTP downloads via shared OkHttp pool and LRU cache limit enforcement.
 */
public final class OfflineStorageManager {
    private static final String TAG = "ReFourX-Offline";

    public interface DownloadProgressCallback {
        void onProgress(int percent);
    }

    public static final class StoredFileResult {
        public final String uri;
        public final long sizeBytes;
        public final String mimeType;

        public StoredFileResult(String uri, long sizeBytes, String mimeType) {
            this.uri = uri;
            this.sizeBytes = sizeBytes;
            this.mimeType = mimeType;
        }
    }

    public static final class LookupResult {
        public final boolean exists;
        @Nullable public final String uri;
        public final long sizeBytes;

        public LookupResult(boolean exists, @Nullable String uri, long sizeBytes) {
            this.exists = exists;
            this.uri = uri;
            this.sizeBytes = sizeBytes;
        }
    }

    private OfflineStorageManager() {}

    public static File resolveDirectory(@NonNull Context context, @Nullable String subdir) {
        boolean isStudio = "studio".equalsIgnoreCase(subdir);
        File base = isStudio ? context.getCacheDir() : context.getFilesDir();
        return new File(base, isStudio ? "studio" : "offline");
    }

    public static StoredFileResult saveBase64Audio(
        @NonNull Context context,
        @NonNull String id,
        @NonNull String base64,
        @Nullable String subdir,
        @Nullable String ext
    ) throws Exception {
        File dir = resolveDirectory(context, subdir);
        if (!dir.exists() && !dir.mkdirs()) {
            throw new IllegalStateException("Failed to create audio directory");
        }
        String safeName = OfflineCachePolicy.sanitizeSafeFilename(id, ext);
        byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
        File target = new File(dir, safeName);
        try (FileOutputStream fos = new FileOutputStream(target)) {
            fos.write(bytes);
            fos.flush();
        }
        enforceStudioCacheBudgetIfNeeded(context, subdir);
        return new StoredFileResult(Uri.fromFile(target).toString(), target.length(), "audio/mpeg");
    }

    public static LookupResult lookupOfflineFile(
        @NonNull Context context,
        @NonNull String id,
        @Nullable String ext
    ) {
        String safeName = OfflineCachePolicy.sanitizeSafeFilename(id, ext);
        File target = new File(new File(context.getFilesDir(), "offline"), safeName);
        boolean ok = target.exists() && target.length() > 0;
        return new LookupResult(ok, target.exists() ? Uri.fromFile(target).toString() : null, target.exists() ? target.length() : 0L);
    }

    public static boolean deleteOfflineFile(
        @NonNull Context context,
        @NonNull String id,
        @Nullable String ext
    ) {
        String safeName = OfflineCachePolicy.sanitizeSafeFilename(id, ext);
        File target = new File(new File(context.getFilesDir(), "offline"), safeName);
        return target.exists() && target.delete();
    }

    public static StoredFileResult downloadOfflineTrack(
        @NonNull Context context,
        @NonNull String id,
        @Nullable String videoId,
        @Nullable String streamUrl,
        @Nullable String quality,
        @Nullable DownloadProgressCallback progressCallback
    ) throws Exception {
        String targetUrl = null;
        String apiHost = null;
        try {
            apiHost = java.net.URI.create(TaktStreamResolver.getApiBaseUrl()).getHost();
        } catch (Throwable ignored) {}

        if (streamUrl != null && UriSecurityValidator.isAllowedHttpsStreamUrl(streamUrl, apiHost)) {
            targetUrl = streamUrl;
        } else if (videoId != null && !videoId.trim().isEmpty()) {
            TaktStreamResolver.ResolvedStream resolved =
                TaktStreamResolver.resolve(videoId.trim(), quality != null ? quality : "normal", false);
            targetUrl = resolved.url;
        }
        if (targetUrl == null || targetUrl.isEmpty()) {
            throw new IllegalStateException("NO_SOURCE: Sumber audio tidak tersedia untuk diunduh.");
        }

        File dir = new File(context.getFilesDir(), "offline");
        if (!dir.exists() && !dir.mkdirs()) {
            throw new IllegalStateException("IO_ERROR: Gagal membuat folder penyimpanan offline.");
        }

        String safeName = OfflineCachePolicy.sanitizeSafeFilename(id, "audio");
        File finalFile = new File(dir, safeName);
        File tmpFile = new File(dir, safeName + ".tmp");

        try {
            okhttp3.Request req = new okhttp3.Request.Builder()
                .url(targetUrl)
                .header("User-Agent", TaktStreamResolver.USER_AGENT)
                .build();

            okhttp3.OkHttpClient dlClient = TaktStreamResolver.getHttpClient()
                .newBuilder()
                .readTimeout(45, TimeUnit.SECONDS)
                .build();

            try (okhttp3.Response resp = dlClient.newCall(req).execute()) {
                if (!resp.isSuccessful() || resp.body() == null) {
                    throw new IllegalStateException("HTTP_" + resp.code() + ": Gagal mengunduh audio (HTTP " + resp.code() + ").");
                }
                String mime = resp.header("Content-Type", "audio/mp4");
                long totalBytes = resp.body().contentLength();
                long received = 0L;
                int lastPct = 10;

                try (InputStream in = resp.body().byteStream();
                     FileOutputStream fos = new FileOutputStream(tmpFile)) {
                    byte[] buf = new byte[16 * 1024];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        fos.write(buf, 0, n);
                        received += n;
                        int pct = totalBytes > 0
                            ? Math.min(92, (int) ((received * 80L) / totalBytes) + 12)
                            : Math.min(90, 12 + (int) (received / 50_000L));
                        if (pct >= lastPct + 5) {
                            lastPct = pct;
                            if (progressCallback != null) {
                                progressCallback.onProgress(pct);
                            }
                        }
                    }
                    fos.flush();
                }

                if (finalFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    finalFile.delete();
                }
                if (!tmpFile.renameTo(finalFile)) {
                    throw new IllegalStateException("IO_ERROR: Gagal memfinalisasi berkas offline.");
                }
                return new StoredFileResult(
                    Uri.fromFile(finalFile).toString(),
                    finalFile.length(),
                    mime != null ? mime : "audio/mp4"
                );
            }
        } catch (Throwable t) {
            if (tmpFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                tmpFile.delete();
            }
            throw t;
        }
    }

    public static long computeDirectoryBytes(@Nullable File dir) {
        if (dir == null || !dir.exists() || !dir.isDirectory()) return 0L;
        File[] files = dir.listFiles();
        if (files == null) return 0L;
        long total = 0L;
        for (File f : files) {
            if (f != null && f.isFile()) {
                total += f.length();
            }
        }
        return total;
    }

    private static void enforceStudioCacheBudgetIfNeeded(@NonNull Context context, @Nullable String subdir) {
        if (!"studio".equalsIgnoreCase(subdir)) return;
        try {
            File dir = resolveDirectory(context, "studio");
            File[] files = dir.listFiles();
            if (files == null || files.length == 0) return;
            List<OfflineCachePolicy.CacheEntry> entries = new ArrayList<>();
            for (File f : files) {
                if (f != null && f.isFile()) {
                    entries.add(new OfflineCachePolicy.CacheEntry(f.getName(), f.length(), f.lastModified(), false));
                }
            }
            long limit = OfflineCachePolicy.computeSafeCacheLimitBytes(
                OfflineCachePolicy.DEFAULT_MEDIA3_CACHE_LIMIT_BYTES,
                dir.getUsableSpace()
            );
            List<String> evict = OfflineCachePolicy.planEviction(entries, limit);
            for (String name : evict) {
                File f = new File(dir, name);
                if (f.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    f.delete();
                }
            }
        } catch (Throwable t) {
            Log.w(TAG, "Studio cache budget check skipped", t);
        }
    }
}
