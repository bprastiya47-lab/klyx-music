package __TAKT_PACKAGE__;

import android.util.Log;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Set;
import okhttp3.Request;
import okhttp3.Response;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Screen-off native Auto-Radio extender.
 * Fetches related tracks without WebView/JS:
 *   1. NewPipeExtractor StreamInfo.getRelatedItems()
 *   2. TAKT server /api/suggest endpoint via OkHttp
 * Then filters via RadioFilter (duration 60s-15m, non-live, no duplicates, max queue 50).
 */
public final class RadioExtender {
    private static final String TAG = "TAKT";

    private RadioExtender() {}

    public static List<RadioFilter.Candidate> fetchNextBatch(
        String seedVideoId,
        String seedTitle,
        String seedArtist,
        Set<String> existingVideoIds,
        Set<String> recentlyPlayedIds,
        int currentQueueSize,
        int maxToAdd
    ) {
        if (currentQueueSize >= RadioFilter.MAX_AUTO_QUEUE_SIZE || maxToAdd <= 0) {
            return Collections.emptyList();
        }

        // 1. Primary: NewPipeExtractor related items (strictly seed-language & genre filtered)
        if (seedVideoId != null && !seedVideoId.trim().isEmpty()) {
            List<RadioFilter.Candidate> rawRelated = TaktStreamResolver.fetchRelatedFromNewPipe(seedVideoId);
            List<RadioFilter.Candidate> filtered = RadioFilter.filterCandidatesForSeed(
                seedTitle,
                seedArtist,
                rawRelated,
                existingVideoIds,
                recentlyPlayedIds,
                currentQueueSize,
                RadioFilter.MAX_AUTO_QUEUE_SIZE,
                maxToAdd
            );
            if (!filtered.isEmpty()) {
                Collections.shuffle(filtered);
                return filtered;
            }
        }

        // 2. Fallback: TAKT server /api/suggest (strictly seed-language & genre filtered)
        List<RadioFilter.Candidate> serverRaw = fetchFromServerSuggest(seedTitle, seedArtist);
        List<RadioFilter.Candidate> serverFiltered = RadioFilter.filterCandidatesForSeed(
            seedTitle,
            seedArtist,
            serverRaw,
            existingVideoIds,
            recentlyPlayedIds,
            currentQueueSize,
            RadioFilter.MAX_AUTO_QUEUE_SIZE,
            maxToAdd
        );
        Collections.shuffle(serverFiltered);
        return serverFiltered;
    }

    private static List<RadioFilter.Candidate> fetchFromServerSuggest(String title, String artist) {
        String query = ((artist != null ? artist : "") + " " + (title != null ? title : "")).trim();
        if (query.isEmpty()) return Collections.emptyList();

        List<RadioFilter.Candidate> out = new ArrayList<>();
        try {
            String url = TaktStreamResolver.getApiBaseUrl()
                + "/api/suggest?q=" + URLEncoder.encode(query, StandardCharsets.UTF_8.name());
            Request req = new Request.Builder()
                .url(url)
                .header("User-Agent", TaktStreamResolver.USER_AGENT)
                .build();
            try (Response resp = TaktStreamResolver.getHttpClient().newCall(req).execute()) {
                if (!resp.isSuccessful() || resp.body() == null) return out;
                String body = resp.body().string();
                JSONArray items = null;
                if (body.trim().startsWith("[")) {
                    items = new JSONArray(body);
                } else {
                    JSONObject obj = new JSONObject(body);
                    items = obj.optJSONArray("tracks");
                    if (items == null) items = obj.optJSONArray("items");
                    if (items == null) items = obj.optJSONArray("results");
                }
                if (items == null) return out;

                for (int i = 0; i < items.length(); i++) {
                    JSONObject t = items.optJSONObject(i);
                    if (t == null) continue;
                    String vid = t.optString("videoId", "");
                    if (vid.isEmpty()) vid = RadioFilter.extractVideoId(t.optString("url", ""));
                    if (vid == null || vid.isEmpty()) continue;
                    long durSec = t.optLong("duration", 210L);
                    out.add(new RadioFilter.Candidate(
                        vid,
                        t.optString("title", "ReFourX Radio"),
                        t.optString("artist", ""),
                        t.optString("artworkUrl", ""),
                        durSec,
                        t.optBoolean("isLive", false)
                    ));
                }
            }
        } catch (Throwable t) {
            Log.w(TAG, "RadioExtender server fallback failed: " + t.getMessage());
        }
        return out;
    }
}
