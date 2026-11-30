package __TAKT_PACKAGE__;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Pure Java candidate filter for native Auto-Radio queue extension.
 * Enforces duration bounds (60s-15m), non-live streams, deduplication against
 * active queue & recently played history, and a hard cap on auto-queue size (50).
 */
public final class RadioFilter {
    public static final long MIN_DURATION_SEC = 60L;
    public static final long MAX_DURATION_SEC = 15L * 60L;
    public static final int MAX_AUTO_QUEUE_SIZE = 50;

    public static final class Candidate {
        public final String videoId;
        public final String title;
        public final String artist;
        public final String artworkUrl;
        public final long durationSec;
        public final boolean isLive;

        public Candidate(
            String videoId,
            String title,
            String artist,
            String artworkUrl,
            long durationSec,
            boolean isLive
        ) {
            this.videoId = videoId;
            this.title = title;
            this.artist = artist;
            this.artworkUrl = artworkUrl;
            this.durationSec = durationSec;
            this.isLive = isLive;
        }
    }

    private RadioFilter() {}

    public static List<Candidate> filterCandidates(
        List<Candidate> raw,
        Set<String> existingVideoIds,
        Set<String> recentlyPlayedIds,
        int currentQueueSize,
        int maxQueueSize,
        int maxToAdd
    ) {
        List<Candidate> out = new ArrayList<>();
        if (raw == null || raw.isEmpty() || maxToAdd <= 0) {
            return out;
        }
        int effectiveMaxQueue = maxQueueSize > 0 ? maxQueueSize : MAX_AUTO_QUEUE_SIZE;
        int remainingSlots = effectiveMaxQueue - Math.max(0, currentQueueSize);
        if (remainingSlots <= 0) {
            return out;
        }
        int limit = Math.min(maxToAdd, remainingSlots);

        Set<String> seen = new HashSet<>();
        if (existingVideoIds != null) {
            seen.addAll(existingVideoIds);
        }
        if (recentlyPlayedIds != null) {
            seen.addAll(recentlyPlayedIds);
        }

        for (Candidate c : raw) {
            if (out.size() >= limit) break;
            if (c == null || c.videoId == null) continue;
            String vid = c.videoId.trim();
            if (vid.isEmpty() || seen.contains(vid)) continue;
            if (c.isLive) continue;
            if (c.durationSec < MIN_DURATION_SEC || c.durationSec > MAX_DURATION_SEC) continue;

            seen.add(vid);
            out.add(c);
        }
        return out;
    }

    /**
     * Extracts YouTube 11-char videoId from a watch/short/embed URL or raw videoId string.
     */
    public static String extractVideoId(String urlOrId) {
        if (urlOrId == null) return null;
        String trimmed = urlOrId.trim();
        if (trimmed.isEmpty()) return null;
        if (trimmed.matches("^[A-Za-z0-9_-]{11}$")) {
            return trimmed;
        }
        int vIdx = trimmed.indexOf("v=");
        if (vIdx >= 0) {
            String rest = trimmed.substring(vIdx + 2);
            int amp = rest.indexOf('&');
            if (amp >= 0) rest = rest.substring(0, amp);
            int hash = rest.indexOf('#');
            if (hash >= 0) rest = rest.substring(0, hash);
            if (rest.matches("^[A-Za-z0-9_-]{11}$")) return rest;
        }
        int shortIdx = trimmed.indexOf("youtu.be/");
        if (shortIdx >= 0) {
            String rest = trimmed.substring(shortIdx + "youtu.be/".length());
            int q = rest.indexOf('?');
            if (q >= 0) rest = rest.substring(0, q);
            if (rest.matches("^[A-Za-z0-9_-]{11}$")) return rest;
        }
        return null;
    }
}
