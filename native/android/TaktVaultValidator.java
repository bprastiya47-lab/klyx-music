package __TAKT_PACKAGE__;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;

/**
 * Pure JVM validator for TaktVaultPlugin (Android Keystore OAuth Token Vault, S15).
 * Enforces strict provider allowlist and 16 KB payload cap.
 */
public final class TaktVaultValidator {
    public static final int MAX_JSON_LENGTH = 16_384;

    private static final Set<String> ALLOWED_PROVIDERS = Collections.unmodifiableSet(
        new HashSet<>(Arrays.asList(
            "google",
            "spotify",
            "youtube_music",
            "supabase",
            "lastfm",
            "pkce_pending"
        ))
    );

    private TaktVaultValidator() {}

    public static boolean isAllowedProvider(String provider) {
        if (provider == null) return false;
        return ALLOWED_PROVIDERS.contains(provider);
    }

    public static boolean isValidJsonPayload(String json) {
        if (json == null || json.isEmpty()) return false;
        return json.length() <= MAX_JSON_LENGTH;
    }
}
