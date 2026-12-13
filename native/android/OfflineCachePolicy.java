package __TAKT_PACKAGE__;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/**
 * Pure-JVM offline cache budget, LRU eviction planner, and safe file/MIME validator.
 * Zero android.* imports so it runs directly inside the local JDK test suite.
 */
public final class OfflineCachePolicy {
    public static final long DEFAULT_MEDIA3_CACHE_LIMIT_BYTES = 512L * 1024L * 1024L; // 512 MB
    public static final long MIN_CACHE_LIMIT_BYTES = 64L * 1024L * 1024L;             // 64 MB
    public static final long MAX_CACHE_LIMIT_BYTES = 4L * 1024L * 1024L * 1024L;      // 4 GB
    public static final long DEFAULT_OFFLINE_MAX_BYTES = 2L * 1024L * 1024L * 1024L;  // 2 GB

    private OfflineCachePolicy() {}

    public static final class CacheEntry {
        public final String id;
        public final long sizeBytes;
        public final long lastModifiedMs;
        public final boolean pinned;

        public CacheEntry(String id, long sizeBytes, long lastModifiedMs, boolean pinned) {
            this.id = id;
            this.sizeBytes = Math.max(0L, sizeBytes);
            this.lastModifiedMs = lastModifiedMs;
            this.pinned = pinned;
        }
    }

    /**
     * Clamps a user- or device-configured cache limit to safe bounds, keeping at most 25% of
     * available free disk space when freeSpaceBytes is provided (> 0).
     */
    public static long computeSafeCacheLimitBytes(long requestedBytes, long availableFreeBytes) {
        long clamped = Math.max(MIN_CACHE_LIMIT_BYTES, Math.min(MAX_CACHE_LIMIT_BYTES, requestedBytes));
        if (availableFreeBytes > 0L) {
            long quarterFree = availableFreeBytes / 4L;
            if (quarterFree < clamped) {
                clamped = Math.max(MIN_CACHE_LIMIT_BYTES, quarterFree);
            }
        }
        return clamped;
    }

    /**
     * Plans LRU eviction for non-pinned cache entries so total bytes stays <= maxBytes.
     * Returns the ordered list of entry IDs to delete (oldest lastModifiedMs first).
     */
    public static List<String> planEviction(List<CacheEntry> entries, long maxBytes) {
        List<String> toEvict = new ArrayList<>();
        if (entries == null || entries.isEmpty()) return toEvict;
        long limit = Math.max(0L, maxBytes);

        long total = 0L;
        List<CacheEntry> evictable = new ArrayList<>();
        for (CacheEntry entry : entries) {
            if (entry == null) continue;
            total += entry.sizeBytes;
            if (!entry.pinned) {
                evictable.add(entry);
            }
        }

        if (total <= limit) {
            return toEvict;
        }

        Collections.sort(evictable, new Comparator<CacheEntry>() {
            @Override
            public int compare(CacheEntry a, CacheEntry b) {
                int cmp = Long.compare(a.lastModifiedMs, b.lastModifiedMs);
                if (cmp != 0) return cmp;
                return a.id.compareTo(b.id);
            }
        });

        for (CacheEntry candidate : evictable) {
            if (total <= limit) break;
            toEvict.add(candidate.id);
            total -= candidate.sizeBytes;
        }
        return toEvict;
    }

    public static String sanitizeSafeFilename(String id, String ext) {
        String safeId = (id == null ? "" : id.trim()).replaceAll("[^a-zA-Z0-9._-]", "_");
        while (safeId.startsWith(".") || safeId.startsWith("_")) {
            safeId = safeId.substring(1);
        }
        if (safeId.isEmpty()) {
            safeId = "track";
        }
        String safeExt = (ext == null ? "audio" : ext.trim()).replaceAll("[^a-zA-Z0-9]", "");
        if (safeExt.isEmpty()) {
            safeExt = "audio";
        }
        return safeId + "." + safeExt.toLowerCase(Locale.US);
    }

    public static boolean isAllowedIncomingAudioMime(String mimeType) {
        if (mimeType == null) return false;
        String lower = mimeType.trim().toLowerCase(Locale.US);
        return lower.startsWith("audio/")
            || "application/ogg".equals(lower)
            || "application/x-flac".equals(lower);
    }

    public static boolean isAllowedIncomingAudioUriScheme(String scheme) {
        if (scheme == null) return false;
        String lower = scheme.trim().toLowerCase(Locale.US);
        return "content".equals(lower) || "file".equals(lower);
    }
}
