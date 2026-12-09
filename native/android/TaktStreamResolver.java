package __TAKT_PACKAGE__;

import android.util.Log;
import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import okhttp3.ConnectionPool;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.RequestBody;
import org.json.JSONArray;
import org.json.JSONObject;
import org.schabi.newpipe.extractor.InfoItem;
import org.schabi.newpipe.extractor.ListExtractor;
import org.schabi.newpipe.extractor.NewPipe;
import org.schabi.newpipe.extractor.ServiceList;
import org.schabi.newpipe.extractor.downloader.Downloader;
import org.schabi.newpipe.extractor.downloader.Request;
import org.schabi.newpipe.extractor.downloader.Response;
import org.schabi.newpipe.extractor.exceptions.ReCaptchaException;
import org.schabi.newpipe.extractor.localization.ContentCountry;
import org.schabi.newpipe.extractor.localization.Localization;
import org.schabi.newpipe.extractor.search.SearchExtractor;
import org.schabi.newpipe.extractor.stream.AudioStream;
import org.schabi.newpipe.extractor.stream.StreamInfo;
import org.schabi.newpipe.extractor.stream.StreamInfoItem;
import org.schabi.newpipe.extractor.stream.StreamType;

/**
 * On-device audio stream & catalog resolver using NewPipeExtractor (GPLv3) over OkHttp,
 * with hard 10-second timeout, typed ResolveException, expire-aware cache TTL,
 * on-device YouTube search, and native fallback chain (NewPipe -> Piped/Invidious -> Server).
 */
public final class TaktStreamResolver {
    private static final String TAG = "ReFourX";
    public static final long RESOLVE_TIMEOUT_SECONDS = 10L;
    public static final String USER_AGENT =
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

    private static final String[] DEFAULT_PIPED_INSTANCES = {
        "https://pipedapi.kavin.rocks",
        "https://pipedapi.adminforge.de",
        "https://api.piped.private.coffee"
    };

    private static volatile boolean initialized = false;
    private static volatile String apiBaseUrl = "https://refourx.vercel.app";

    public static final class SearchCatalogItem {
        public final String videoId;
        public final String title;
        public final String artist;
        public final String channelName;
        public final long durationSec;
        public final String artworkUrl;

        public SearchCatalogItem(
            String videoId,
            String title,
            String artist,
            String channelName,
            long durationSec,
            String artworkUrl
        ) {
            this.videoId = videoId;
            this.title = title;
            this.artist = artist;
            this.channelName = channelName;
            this.durationSec = durationSec;
            this.artworkUrl = artworkUrl;
        }
    }

    public static final class ResolvedStream {
        public final String url;
        public final long durationMs;
        public final long expiresAtMs;
        public final String source;

        public ResolvedStream(String url, long durationMs, long expiresAtMs, String source) {
            this.url = url;
            this.durationMs = durationMs;
            this.expiresAtMs = expiresAtMs;
            this.source = source != null ? source : "NewPipe";
        }
    }

    private static final ConcurrentHashMap<String, ResolvedStream> CACHE = new ConcurrentHashMap<>();
    private static final ExecutorService RESOLVE_POOL = Executors.newCachedThreadPool();

    private static final OkHttpClient SHARED_HTTP_CLIENT = new OkHttpClient.Builder()
        .connectionPool(new ConnectionPool(8, 5, TimeUnit.MINUTES))
        .connectTimeout(6, TimeUnit.SECONDS)
        .readTimeout(8, TimeUnit.SECONDS)
        .followRedirects(true)
        .build();

    private static final class OkHttpDownloader extends Downloader {
        @Override
        public Response execute(Request request) throws IOException, ReCaptchaException {
            okhttp3.Request.Builder builder = new okhttp3.Request.Builder()
                .url(request.url())
                .header("User-Agent", USER_AGENT);
            Map<String, List<String>> headers = request.headers();
            if (headers != null) {
                for (Map.Entry<String, List<String>> entry : headers.entrySet()) {
                    if ("User-Agent".equalsIgnoreCase(entry.getKey())) {
                        continue;
                    }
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

            try (okhttp3.Response resp = SHARED_HTTP_CLIENT.newCall(builder.build()).execute()) {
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

    private TaktStreamResolver() {}

    public static void setApiBaseUrl(String baseUrl) {
        if (baseUrl != null && !baseUrl.trim().isEmpty()) {
            String clean = baseUrl.trim();
            while (clean.endsWith("/")) {
                clean = clean.substring(0, clean.length() - 1);
            }
            apiBaseUrl = clean;
        }
    }

    public static String getApiBaseUrl() {
        return apiBaseUrl;
    }

    public static OkHttpClient getHttpClient() {
        return SHARED_HTTP_CLIENT;
    }

    public static synchronized void ensureInitialized() {
        if (!initialized) {
            Locale locale = Locale.getDefault();
            String lang = locale != null && !locale.getLanguage().isEmpty() ? locale.getLanguage() : "id";
            String country = locale != null && !locale.getCountry().isEmpty() ? locale.getCountry() : "ID";
            NewPipe.init(
                new OkHttpDownloader(),
                new Localization(lang, country),
                new ContentCountry(country)
            );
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

    public static ResolvedStream getCached(String videoId, String quality) {
        if (videoId == null || videoId.trim().isEmpty()) return null;
        String normQuality = (quality == null || quality.isEmpty()) ? "normal" : quality.toLowerCase(Locale.ROOT);
        ResolvedStream hit = CACHE.get(videoId + ":" + normQuality);
        if (hit != null && hit.expiresAtMs > System.currentTimeMillis()) {
            return hit;
        }
        return null;
    }

    public static ResolvedStream resolve(String videoId, String quality, boolean bypassCache) throws ResolveException {
        if (videoId == null || videoId.trim().isEmpty()) {
            throw new ResolveException(ErrorKind.REMOVED, "VideoId tidak valid");
        }
        final String cleanVideoId = videoId.trim();
        final String normQuality = (quality == null || quality.isEmpty()) ? "normal" : quality.toLowerCase(Locale.ROOT);
        final String cacheKey = cleanVideoId + ":" + normQuality;
        final long now = System.currentTimeMillis();

        if (!bypassCache) {
            ResolvedStream hit = CACHE.get(cacheKey);
            if (hit != null && hit.expiresAtMs > now) {
                return hit;
            }
        }

        Future<ResolvedStream> future = RESOLVE_POOL.submit(() -> resolveChain(cleanVideoId, normQuality));
        try {
            ResolvedStream resolved = future.get(RESOLVE_TIMEOUT_SECONDS, TimeUnit.SECONDS);
            CACHE.put(cacheKey, resolved);
            return resolved;
        } catch (TimeoutException te) {
            future.cancel(true);
            Log.w(TAG, "Resolve timed out (>10s) for " + cleanVideoId);
            throw new ResolveException(ErrorKind.TIMEOUT, "Waktu resolve habis (>10 dtk)", te);
        } catch (InterruptedException ie) {
            future.cancel(true);
            Thread.currentThread().interrupt();
            throw new ResolveException(ErrorKind.TIMEOUT, "Resolve terhenti", ie);
        } catch (ExecutionException ee) {
            Throwable cause = ee.getCause();
            if (cause instanceof ResolveException) {
                throw (ResolveException) cause;
            }
            ErrorKind kind = ResolveException.classifyThrowable(cause);
            throw new ResolveException(
                kind,
                cause != null && cause.getMessage() != null ? cause.getMessage() : "Resolve gagal",
                cause
            );
        }
    }

    private static ResolvedStream resolveChain(String videoId, String normQuality) throws ResolveException {
        ResolveException primaryError = null;

        // 1. Primary: On-device NewPipeExtractor
        try {
            return resolveViaNewPipe(videoId, normQuality);
        } catch (ResolveException re) {
            primaryError = re;
            // Do not waste time on fallbacks for hard content unavailability
            if (re.getKind() == ErrorKind.AGE_RESTRICTED
                || re.getKind() == ErrorKind.REMOVED
                || re.getKind() == ErrorKind.GEO_BLOCKED) {
                throw re;
            }
            Log.w(TAG, "NewPipe resolve failed (" + re.getKind() + ") for " + videoId + ", trying fallback chain");
        }

        // 2. Fallback: Public Piped instances via OkHttp
        ResolvedStream piped = resolveViaPiped(videoId, normQuality);
        if (piped != null) {
            return piped;
        }

        // 3. Fallback: TAKT server /api/resolve-full-stream
        ResolvedStream server = resolveViaServer(videoId, normQuality);
        if (server != null) {
            return server;
        }

        throw primaryError != null
            ? primaryError
            : new ResolveException(ErrorKind.EXTRACTOR_BROKEN, "Semua sumber stream gagal untuk " + videoId);
    }

    private static ResolvedStream resolveViaNewPipe(String videoId, String normQuality) throws ResolveException {
        ensureInitialized();
        String watchUrl = "https://www.youtube.com/watch?v=" + videoId;
        try {
            StreamInfo info = StreamInfo.getInfo(watchUrl);
            List<AudioStream> audioStreams = info.getAudioStreams();
            if (audioStreams == null || audioStreams.isEmpty()) {
                throw new ResolveException(ErrorKind.EXTRACTOR_BROKEN, "Tidak ada stream audio untuk " + videoId);
            }

            List<AudioStreamSelector.Candidate> candidates = new ArrayList<>();
            for (AudioStream s : audioStreams) {
                if (s == null || s.getContent() == null || s.getContent().isEmpty()) continue;
                String mime = s.getFormat() != null ? s.getFormat().getMimeType() : "";
                candidates.add(new AudioStreamSelector.Candidate(s.getContent(), s.getAverageBitrate(), mime));
            }

            AudioStreamSelector.Candidate chosen = AudioStreamSelector.selectBest(candidates, normQuality);
            if (chosen == null) {
                throw new ResolveException(ErrorKind.UNSUPPORTED_FORMAT, "Format audio tidak didukung untuk " + videoId);
            }

            long durMs = info.getDuration() > 0 ? info.getDuration() * 1000L : -1L;
            long expiresAtMs = AudioStreamSelector.computeExpiresAtMs(chosen.url, System.currentTimeMillis());
            return new ResolvedStream(chosen.url, durMs, expiresAtMs, "NewPipe");
        } catch (ResolveException re) {
            throw re;
        } catch (Throwable t) {
            ErrorKind kind = ResolveException.classifyThrowable(t);
            if (kind == ErrorKind.UNKNOWN) {
                kind = ErrorKind.EXTRACTOR_BROKEN;
            }
            Log.w(TAG, "NewPipeExtractor error (" + kind + ") for " + videoId + ": " + t.getMessage());
            throw new ResolveException(kind, t.getMessage() != null ? t.getMessage() : kind.name(), t);
        }
    }

    private static String safeOptString(JSONObject obj, String key) {
        if (obj == null || !obj.has(key) || obj.isNull(key)) return "";
        String val = obj.optString(key, "");
        return (val == null || "null".equals(val)) ? "" : val;
    }

    private static ResolvedStream resolveViaPiped(String videoId, String normQuality) {
        for (String instance : DEFAULT_PIPED_INSTANCES) {
            if (Thread.currentThread().isInterrupted()) return null;
            String url = instance + "/streams/" + videoId;
            okhttp3.Request req = new okhttp3.Request.Builder()
                .url(url)
                .header("User-Agent", USER_AGENT)
                .build();
            try (okhttp3.Response resp = SHARED_HTTP_CLIENT.newCall(req).execute()) {
                if (!resp.isSuccessful() || resp.body() == null) continue;
                JSONObject json = new JSONObject(resp.body().string());
                JSONArray audioArr = json.optJSONArray("audioStreams");
                if (audioArr == null || audioArr.length() == 0) continue;

                List<AudioStreamSelector.Candidate> candidates = new ArrayList<>();
                for (int i = 0; i < audioArr.length(); i++) {
                    JSONObject item = audioArr.optJSONObject(i);
                    if (item == null) continue;
                    String streamUrl = safeOptString(item, "url");
                    int bitrate = item.optInt("bitrate", 128000);
                    int kbps = bitrate > 1000 ? bitrate / 1000 : bitrate;
                    String mime = safeOptString(item, "mimeType");
                    if (!streamUrl.isEmpty()) {
                        candidates.add(new AudioStreamSelector.Candidate(streamUrl, kbps, mime));
                    }
                }
                AudioStreamSelector.Candidate chosen = AudioStreamSelector.selectBest(candidates, normQuality);
                if (chosen != null) {
                    long durSec = json.optLong("duration", -1L);
                    long durMs = durSec > 0 ? durSec * 1000L : -1L;
                    long expiresAtMs = AudioStreamSelector.computeExpiresAtMs(chosen.url, System.currentTimeMillis());
                    return new ResolvedStream(chosen.url, durMs, expiresAtMs, "Piped");
                }
            } catch (Throwable t) {
                Log.w(TAG, "Piped fallback failed on " + instance + ": " + t.getMessage());
            }
        }
        return null;
    }

    private static ResolvedStream resolveViaServer(String videoId, String normQuality) {
        if (Thread.currentThread().isInterrupted()) return null;
        try {
            String url = apiBaseUrl + "/api/resolve-full-stream?videoId="
                + URLEncoder.encode(videoId, StandardCharsets.UTF_8.name())
                + "&quality=" + URLEncoder.encode(normQuality, StandardCharsets.UTF_8.name());
            okhttp3.Request req = new okhttp3.Request.Builder()
                .url(url)
                .header("User-Agent", USER_AGENT)
                .build();
            try (okhttp3.Response resp = SHARED_HTTP_CLIENT.newCall(req).execute()) {
                if (!resp.isSuccessful() || resp.body() == null) return null;
                JSONObject json = new JSONObject(resp.body().string());
                String playable = safeOptString(json, "playableUrl");
                if (playable.isEmpty()) {
                    playable = safeOptString(json, "directBrowserUrl");
                }
                if (playable.isEmpty()) return null;
                if (playable.startsWith("/")) {
                    playable = apiBaseUrl + playable;
                }
                String apiHost = null;
                try {
                    apiHost = java.net.URI.create(apiBaseUrl).getHost();
                } catch (Throwable ignored) {}
                if (!UriSecurityValidator.isAllowedHttpsStreamUrl(playable, apiHost)) {
                    Log.w(TAG, "Rejected disallowed server stream URL for " + videoId);
                    return null;
                }
                long durSec = json.optLong("resolvedDuration", -1L);
                long durMs = durSec > 0 ? durSec * 1000L : -1L;
                long expiresAtMs = AudioStreamSelector.computeExpiresAtMs(playable, System.currentTimeMillis());
                return new ResolvedStream(playable, durMs, expiresAtMs, "Server");
            }
        } catch (Throwable t) {
            Log.w(TAG, "Server fallback resolve failed for " + videoId + ": " + t.getMessage());
            return null;
        }
    }

    /**
     * Fetches related stream candidates directly from NewPipeExtractor StreamInfo.getRelatedItems()
     * for screen-off native Auto-Radio extension (zero JS required).
     */
    public static List<RadioFilter.Candidate> fetchRelatedFromNewPipe(String videoId) {
        if (videoId == null || videoId.trim().isEmpty()) {
            return Collections.emptyList();
        }
        ensureInitialized();
        Future<List<RadioFilter.Candidate>> future = RESOLVE_POOL.submit(() -> {
            List<RadioFilter.Candidate> list = new ArrayList<>();
            StreamInfo info = StreamInfo.getInfo("https://www.youtube.com/watch?v=" + videoId.trim());
            List<org.schabi.newpipe.extractor.InfoItem> related = info.getRelatedItems();
            if (related == null) return list;
            for (org.schabi.newpipe.extractor.InfoItem item : related) {
                if (!(item instanceof org.schabi.newpipe.extractor.stream.StreamInfoItem)) continue;
                org.schabi.newpipe.extractor.stream.StreamInfoItem s =
                    (org.schabi.newpipe.extractor.stream.StreamInfoItem) item;
                String vid = RadioFilter.extractVideoId(s.getUrl());
                if (vid == null) continue;
                boolean isLive = s.getStreamType() == org.schabi.newpipe.extractor.stream.StreamType.LIVE_STREAM
                    || s.getStreamType() == org.schabi.newpipe.extractor.stream.StreamType.AUDIO_LIVE_STREAM;
                String thumb = "";
                if (s.getThumbnails() != null && !s.getThumbnails().isEmpty()) {
                    thumb = s.getThumbnails().get(s.getThumbnails().size() - 1).getUrl();
                }
                list.add(new RadioFilter.Candidate(
                    vid,
                    s.getName() != null ? s.getName() : "ReFourX Radio",
                    s.getUploaderName() != null ? s.getUploaderName() : "",
                    thumb,
                    s.getDuration(),
                    isLive
                ));
            }
            return list;
        });

        try {
            return future.get(RESOLVE_TIMEOUT_SECONDS, TimeUnit.SECONDS);
        } catch (Throwable t) {
            future.cancel(true);
            Log.w(TAG, "fetchRelatedFromNewPipe failed for " + videoId + ": " + t.getMessage());
            return Collections.emptyList();
        }
    }

    /**
     * On-device YouTube catalog search via NewPipeExtractor (with Piped fallback),
     * enabling 100% standalone Android APK search without Vercel server dependency.
     */
    public static List<SearchCatalogItem> searchCatalog(String rawQuery, int rawLimit) {
        if (rawQuery == null || rawQuery.trim().isEmpty()) {
            return Collections.emptyList();
        }
        final String query = rawQuery.trim();
        final int limit = Math.max(1, Math.min(30, rawLimit <= 0 ? 18 : rawLimit));
        ensureInitialized();

        Future<List<SearchCatalogItem>> future = RESOLVE_POOL.submit(() -> {
            List<SearchCatalogItem> results = searchCatalogViaNewPipe(query, limit);
            if (!results.isEmpty()) {
                return results;
            }
            return searchCatalogViaPiped(query, limit);
        });

        try {
            return future.get(RESOLVE_TIMEOUT_SECONDS, TimeUnit.SECONDS);
        } catch (Throwable t) {
            future.cancel(true);
            Log.w(TAG, "searchCatalog failed for '" + query + "': " + t.getMessage());
            return Collections.emptyList();
        }
    }

    private static List<SearchCatalogItem> searchCatalogViaNewPipe(String query, int limit) {
        List<SearchCatalogItem> out = new ArrayList<>();
        try {
            SearchExtractor extractor = ServiceList.YouTube.getSearchExtractor(query);
            extractor.fetchPage();
            ListExtractor.InfoItemsPage<InfoItem> page = extractor.getInitialPage();
            if (page == null || page.getItems() == null) {
                return out;
            }
            for (InfoItem item : page.getItems()) {
                if (out.size() >= limit) break;
                if (!(item instanceof StreamInfoItem)) continue;
                StreamInfoItem s = (StreamInfoItem) item;
                if (s.getStreamType() == StreamType.LIVE_STREAM
                    || s.getStreamType() == StreamType.AUDIO_LIVE_STREAM) {
                    continue;
                }
                String vid = RadioFilter.extractVideoId(s.getUrl());
                if (vid == null || vid.isEmpty()) continue;
                long durSec = s.getDuration();
                if (durSec > 0 && durSec < 25) continue;
                String title = s.getName() != null ? s.getName().trim() : "";
                if (title.isEmpty()) continue;
                String uploader = s.getUploaderName() != null ? s.getUploaderName().trim() : "Unknown Artist";
                String thumb = "https://i.ytimg.com/vi/" + vid + "/hqdefault.jpg";
                if (s.getThumbnails() != null && !s.getThumbnails().isEmpty()) {
                    String candidateThumb = s.getThumbnails().get(s.getThumbnails().size() - 1).getUrl();
                    if (candidateThumb != null && candidateThumb.startsWith("https://")) {
                        thumb = candidateThumb;
                    }
                }
                out.add(new SearchCatalogItem(
                    vid,
                    title,
                    uploader.replaceAll("(?i)\\s*-\\s*Topic$", "").trim(),
                    uploader,
                    durSec > 0 ? durSec : 210L,
                    thumb
                ));
            }
        } catch (Throwable t) {
            Log.w(TAG, "NewPipe searchCatalog error: " + t.getMessage());
        }
        return out;
    }

    private static List<SearchCatalogItem> searchCatalogViaPiped(String query, int limit) {
        List<SearchCatalogItem> out = new ArrayList<>();
        for (String instance : DEFAULT_PIPED_INSTANCES) {
            if (Thread.currentThread().isInterrupted()) return out;
            try {
                String url = instance + "/search?q="
                    + URLEncoder.encode(query, StandardCharsets.UTF_8.name())
                    + "&filter=music_songs";
                okhttp3.Request req = new okhttp3.Request.Builder()
                    .url(url)
                    .header("User-Agent", USER_AGENT)
                    .build();
                try (okhttp3.Response resp = SHARED_HTTP_CLIENT.newCall(req).execute()) {
                    if (!resp.isSuccessful() || resp.body() == null) continue;
                    JSONObject json = new JSONObject(resp.body().string());
                    JSONArray items = json.optJSONArray("items");
                    if (items == null || items.length() == 0) continue;
                    for (int i = 0; i < items.length() && out.size() < limit; i++) {
                        JSONObject item = items.optJSONObject(i);
                        if (item == null) continue;
                        String itemUrl = safeOptString(item, "url");
                        String vid = RadioFilter.extractVideoId(itemUrl);
                        if (vid == null || vid.isEmpty()) continue;
                        long durSec = item.optLong("duration", 210L);
                        if (durSec <= 0 || durSec < 25) continue;
                        String title = safeOptString(item, "title").trim();
                        if (title.isEmpty()) continue;
                        String uploader = safeOptString(item, "uploaderName").trim();
                        if (uploader.isEmpty()) uploader = "Unknown Artist";
                        String thumb = safeOptString(item, "thumbnail");
                        if (!thumb.startsWith("https://")) {
                            thumb = "https://i.ytimg.com/vi/" + vid + "/hqdefault.jpg";
                        }
                        out.add(new SearchCatalogItem(
                            vid,
                            title,
                            uploader.replaceAll("(?i)\\s*-\\s*Topic$", "").trim(),
                            uploader,
                            durSec,
                            thumb
                        ));
                    }
                    if (!out.isEmpty()) return out;
                }
            } catch (Throwable t) {
                Log.w(TAG, "Piped search fallback failed on " + instance + ": " + t.getMessage());
            }
        }
        return out;
    }
}
