package __TAKT_PACKAGE__;

import android.util.Log;
import java.io.IOException;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.RequestBody;
import org.schabi.newpipe.extractor.NewPipe;
import org.schabi.newpipe.extractor.downloader.Downloader;
import org.schabi.newpipe.extractor.downloader.Request;
import org.schabi.newpipe.extractor.downloader.Response;
import org.schabi.newpipe.extractor.exceptions.ReCaptchaException;
import org.schabi.newpipe.extractor.stream.AudioStream;
import org.schabi.newpipe.extractor.stream.StreamInfo;

/**
 * On-device audio stream resolver using NewPipeExtractor (GPLv3) over OkHttp.
 * Runs on ExoPlayer's background loader thread so screen-off autoplay requires zero JS.
 */
public final class TaktStreamResolver {
    private static final String TAG = "TAKT";
    private static final long CACHE_TTL_MS = 30L * 60L * 1000L; // 30 minutes
    private static volatile boolean initialized = false;

    public static final class ResolvedStream {
        public final String url;
        public final long durationMs;
        public final long expiresAtMs;

        public ResolvedStream(String url, long durationMs, long expiresAtMs) {
            this.url = url;
            this.durationMs = durationMs;
            this.expiresAtMs = expiresAtMs;
        }
    }

    private static final ConcurrentHashMap<String, ResolvedStream> CACHE = new ConcurrentHashMap<>();

    private static final class OkHttpDownloader extends Downloader {
        private final OkHttpClient client = new OkHttpClient.Builder()
            .connectTimeout(12, TimeUnit.SECONDS)
            .readTimeout(15, TimeUnit.SECONDS)
            .followRedirects(true)
            .build();

        @Override
        public Response execute(Request request) throws IOException, ReCaptchaException {
            okhttp3.Request.Builder builder = new okhttp3.Request.Builder().url(request.url());
            Map<String, List<String>> headers = request.headers();
            if (headers != null) {
                for (Map.Entry<String, List<String>> entry : headers.entrySet()) {
                    for (String val : entry.getValue()) {
                        builder.addHeader(entry.getKey(), val);
                    }
                }
            }
            byte[] dataToSend = request.dataToSend();
            RequestBody body = null;
            if (dataToSend != null) {
                String contentType = "application/octet-stream";
                if (headers != null && headers.containsKey("Content-Type") && !headers.get("Content-Type").isEmpty()) {
                    contentType = headers.get("Content-Type").get(0);
                }
                body = RequestBody.create(dataToSend, MediaType.parse(contentType));
            } else if ("POST".equalsIgnoreCase(request.httpMethod())) {
                body = RequestBody.create(new byte[0], null);
            }
            builder.method(request.httpMethod(), body);

            try (okhttp3.Response resp = client.newCall(builder.build()).execute()) {
                if (resp.code() == 429) {
                    throw new ReCaptchaException("reCaptcha Challenge requested", request.url());
                }
                String bodyStr = resp.body() != null ? resp.body().string() : "";
                return new Response(
                    resp.code(),
                    resp.message(),
                    resp.headers().toMultimap(),
                    bodyStr,
                    resp.request().url().toString()
                );
            }
        }
    }

    public static synchronized void ensureInitialized() {
        if (!initialized) {
            NewPipe.init(new OkHttpDownloader());
            initialized = true;
        }
    }

    public static void invalidate(String videoId) {
        if (videoId == null) return;
        for (String key : CACHE.keySet()) {
            if (key.startsWith(videoId + ":")) {
                CACHE.remove(key);
            }
        }
    }

    public static ResolvedStream resolve(String videoId, String quality, boolean bypassCache) throws IOException {
        if (videoId == null || videoId.trim().isEmpty()) {
            throw new IOException("Invalid videoId");
        }
        String normQuality = (quality == null || quality.isEmpty()) ? "normal" : quality.toLowerCase();
        String cacheKey = videoId + ":" + normQuality;
        long now = System.currentTimeMillis();

        if (!bypassCache) {
            ResolvedStream hit = CACHE.get(cacheKey);
            if (hit != null && hit.expiresAtMs > now) {
                return hit;
            }
        }

        ensureInitialized();
        String watchUrl = "https://www.youtube.com/watch?v=" + videoId;
        try {
            StreamInfo info = StreamInfo.getInfo(watchUrl);
            List<AudioStream> audioStreams = info.getAudioStreams();
            if (audioStreams == null || audioStreams.isEmpty()) {
                throw new IOException("EXTRACTOR_BROKEN: No audio streams returned for " + videoId);
            }

            AudioStream chosen = selectAudioStream(audioStreams, normQuality);
            String streamUrl = chosen != null ? chosen.getContent() : null;
            if (streamUrl == null || streamUrl.isEmpty()) {
                throw new IOException("EXTRACTOR_BROKEN: Empty stream content URL for " + videoId);
            }

            long durMs = info.getDuration() > 0 ? info.getDuration() * 1000L : -1L;
            ResolvedStream resolved = new ResolvedStream(streamUrl, durMs, now + CACHE_TTL_MS);
            CACHE.put(cacheKey, resolved);
            return resolved;
        } catch (IOException io) {
            throw io;
        } catch (Throwable t) {
            Log.w(TAG, "NewPipeExtractor resolve failed for " + videoId + ": " + t.getMessage());
            throw new IOException("EXTRACTOR_BROKEN: " + t.getMessage(), t);
        }
    }

    private static AudioStream selectAudioStream(List<AudioStream> streams, String quality) {
        List<AudioStream> valid = new java.util.ArrayList<>();
        for (AudioStream s : streams) {
            if (s != null && s.getContent() != null && !s.getContent().isEmpty()) {
                valid.add(s);
            }
        }
        if (valid.isEmpty()) return null;

        Collections.sort(valid, Comparator.comparingInt(AudioStream::getAverageBitrate));

        if ("low".equals(quality)) {
            for (AudioStream s : valid) {
                if (s.getAverageBitrate() >= 48) return s;
            }
            return valid.get(0);
        }
        if ("high".equals(quality)) {
            return valid.get(valid.size() - 1);
        }
        // "normal": target ~128 kbps
        AudioStream best = valid.get(0);
        int bestDist = Integer.MAX_VALUE;
        for (AudioStream s : valid) {
            int dist = Math.abs(s.getAverageBitrate() - 128);
            if (dist < bestDist) {
                bestDist = dist;
                best = s;
            }
        }
        return best;
    }
}
