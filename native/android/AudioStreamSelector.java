package __TAKT_PACKAGE__;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/**
 * Pure Java audio stream selector and YouTube stream expiry parser.
 * Prefers ExoPlayer-safe formats (audio/mp4 / m4a first, then audio/webm / opus).
 */
public final class AudioStreamSelector {
    public static final long DEFAULT_CACHE_TTL_MS = 30L * 60L * 1000L;
    public static final long EXPIRE_SAFETY_MARGIN_MS = 5L * 60L * 1000L;
    public static final long MIN_CACHE_TTL_MS = 60L * 1000L;

    public static final class Candidate {
        public final String url;
        public final int bitrateKbps;
        public final String mimeType;

        public Candidate(String url, int bitrateKbps, String mimeType) {
            this.url = url;
            this.bitrateKbps = bitrateKbps;
            this.mimeType = mimeType != null ? mimeType.toLowerCase(Locale.ROOT) : "";
        }
    }

    private AudioStreamSelector() {}

    public static boolean isSupportedAudioMime(String mimeType) {
        if (mimeType == null || mimeType.trim().isEmpty()) {
            return true; // Unknown mime allowed as fallback
        }
        String m = mimeType.toLowerCase(Locale.ROOT);
        return m.contains("audio/mp4")
            || m.contains("audio/m4a")
            || m.contains("audio/aac")
            || m.contains("audio/webm")
            || m.contains("audio/opus")
            || m.contains("audio/ogg")
            || m.contains("audio/mpeg")
            || m.contains("audio/mp3")
            || m.contains("audio/flac")
            || m.contains("audio/wav");
    }

    public static int formatRank(String mimeType) {
        if (mimeType == null) return 2;
        String m = mimeType.toLowerCase(Locale.ROOT);
        if (m.contains("audio/mp4") || m.contains("audio/m4a") || m.contains("audio/aac")) {
            return 0;
        }
        if (m.contains("audio/webm") || m.contains("audio/opus")) {
            return 1;
        }
        return 2;
    }

    public static Candidate selectBest(List<Candidate> candidates, String quality) {
        if (candidates == null || candidates.isEmpty()) return null;

        List<Candidate> supported = new ArrayList<>();
        for (Candidate c : candidates) {
            if (c != null && c.url != null && !c.url.trim().isEmpty() && isSupportedAudioMime(c.mimeType)) {
                supported.add(c);
            }
        }
        if (supported.isEmpty()) return null;

        // Prefer audio/mp4 group if present; otherwise audio/webm; otherwise any supported
        int bestRank = Integer.MAX_VALUE;
        for (Candidate c : supported) {
            bestRank = Math.min(bestRank, formatRank(c.mimeType));
        }

        List<Candidate> preferred = new ArrayList<>();
        for (Candidate c : supported) {
            if (formatRank(c.mimeType) == bestRank) {
                preferred.add(c);
            }
        }

        preferred.sort(Comparator.comparingInt(c -> c.bitrateKbps));
        String normQuality = quality == null ? "normal" : quality.toLowerCase(Locale.ROOT);

        if ("low".equals(normQuality)) {
            for (Candidate c : preferred) {
                if (c.bitrateKbps >= 48) return c;
            }
            return preferred.get(0);
        }
        if ("high".equals(normQuality)) {
            return preferred.get(preferred.size() - 1);
        }

        // "normal": closest to 128 kbps
        Candidate best = preferred.get(0);
        int bestDist = Integer.MAX_VALUE;
        for (Candidate c : preferred) {
            int dist = Math.abs(c.bitrateKbps - 128);
            if (dist < bestDist) {
                bestDist = dist;
                best = c;
            }
        }
        return best;
    }

    /**
     * Parses YouTube googlevideo `expire=<epoch_seconds>` query parameter and subtracts 5 minutes.
     */
    public static long computeExpiresAtMs(String streamUrl, long nowMs) {
        if (streamUrl != null) {
            int qIdx = streamUrl.indexOf('?');
            if (qIdx >= 0 && qIdx + 1 < streamUrl.length()) {
                String query = streamUrl.substring(qIdx + 1);
                String[] pairs = query.split("&");
                for (String pair : pairs) {
                    if (pair.startsWith("expire=")) {
                        String val = pair.substring("expire=".length());
                        int amp = val.indexOf('#');
                        if (amp >= 0) val = val.substring(0, amp);
                        try {
                            long expireSec = Long.parseLong(val.trim());
                            long expireMs = expireSec * 1000L - EXPIRE_SAFETY_MARGIN_MS;
                            if (expireMs > nowMs + MIN_CACHE_TTL_MS) {
                                return expireMs;
                            }
                            return nowMs + MIN_CACHE_TTL_MS;
                        } catch (NumberFormatException ignored) {
                            break;
                        }
                    }
                }
            }
        }
        return nowMs + DEFAULT_CACHE_TTL_MS;
    }
}
