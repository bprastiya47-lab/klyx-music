package __TAKT_PACKAGE__;

/**
 * Pure JVM helper for KLYX v6 native Android Volume Booster (K20) & WebView origin guard (K29).
 * Unit-tested in TaktNativeLogicTest.java.
 */
public final class TaktBoostMapper {
    public static final int MIN_PERCENT = 100;
    public static final int MAX_PERCENT = 400;
    public static final int MAX_GAIN_MILLIBELS = 1200; // +12 dB ceiling (~400%)

    private TaktBoostMapper() {}

    public static int clampPercent(int percent) {
        if (percent < MIN_PERCENT) return MIN_PERCENT;
        if (percent > MAX_PERCENT) return MAX_PERCENT;
        return percent;
    }

    public static double percentToDecibels(int percent) {
        int clamped = clampPercent(percent);
        if (clamped <= MIN_PERCENT) return 0.0;
        return 20.0 * Math.log10(clamped / 100.0);
    }

    /**
     * Converts booster percentage (100..400%) to Android LoudnessEnhancer target gain in millibels (0..1200 mB).
     */
    public static int percentToMillibels(int percent) {
        double db = percentToDecibels(percent);
        int mb = (int) Math.round(db * 100.0);
        if (mb < 0) return 0;
        if (mb > MAX_GAIN_MILLIBELS) return MAX_GAIN_MILLIBELS;
        return mb;
    }

    /**
     * Exact Capacitor own-origin validation for WebChromeClient.onPermissionRequest (CAMERA / RECORD_AUDIO).
     */
    public static boolean isAllowedCapacitorOrigin(String origin) {
        if (origin == null || origin.trim().isEmpty()) return false;
        String normalized = origin.trim();
        while (normalized.endsWith("/")) {
            normalized = normalized.substring(0, normalized.length() - 1);
        }
        return "https://localhost".equalsIgnoreCase(normalized)
            || "capacitor://localhost".equalsIgnoreCase(normalized)
            || "http://localhost".equalsIgnoreCase(normalized);
    }
}
