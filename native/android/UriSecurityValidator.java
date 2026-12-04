package __TAKT_PACKAGE__;

import java.io.File;
import java.io.IOException;
import java.net.URI;
import java.util.Locale;

/**
 * Pure-JVM URI and path security validator for TAKT Android native plugin & resolver (S5, S7, S11).
 * Blocks cleartext http://, directory traversal (../), symlinks escaping app private dir,
 * foreign content:// providers, and disallowed stream hosts.
 */
public final class UriSecurityValidator {
    private UriSecurityValidator() {}

    private static final String[] ALLOWED_AUDIO_HOST_SUFFIXES = {
        ".googlevideo.com",
        ".audius.co",
        ".audiuscontent.com",
        ".jamendo.com",
        ".jamen.do",
        ".dzcdn.net",
        ".mzstatic.com",
        ".archive.org",
        ".vercel.app"
    };

    private static final String[] ALLOWED_AUDIO_EXACT_HOSTS = {
        "api.audius.co",
        "archive.org",
        "audio-ssl.itunes.apple.com",
        "takt-music.vercel.app",
        "api.piped.private.coffee",
        "pipedproxy.kavin.rocks",
        "pipedapi.kavin.rocks",
        "pipedapi.adminforge.de",
        "inv.nadeko.net",
        "invidious.nerdvpn.de"
    };

    private static boolean isPrivateOrLoopbackHost(String host) {
        String h = host.toLowerCase(Locale.ROOT);
        if (h.equals("localhost") || h.equals("0.0.0.0") || h.equals("::1")
            || h.endsWith(".local") || h.endsWith(".internal")
            || h.startsWith("127.") || h.startsWith("10.")
            || h.startsWith("192.168.") || h.startsWith("169.254.")
            || h.startsWith("[")) {
            return true;
        }
        return false;
    }

    /**
     * Validates remote stream URLs: strictly HTTPS only, no credentials, no private hosts,
     * and host must match allowlist (or configured API base host).
     */
    public static boolean isAllowedHttpsStreamUrl(String rawUrl, String allowedApiHost) {
        if (rawUrl == null || rawUrl.trim().isEmpty() || rawUrl.length() > 2048) {
            return false;
        }
        try {
            URI uri = URI.create(rawUrl.trim());
            if (!"https".equalsIgnoreCase(uri.getScheme())) {
                return false;
            }
            if (uri.getRawUserInfo() != null && !uri.getRawUserInfo().isEmpty()) {
                return false;
            }
            int port = uri.getPort();
            if (port != -1 && port != 443) {
                return false;
            }
            String host = uri.getHost();
            if (host == null || host.isEmpty() || host.endsWith(".") || host.contains("xn--")) {
                return false;
            }
            String lower = host.toLowerCase(Locale.ROOT);
            if (isPrivateOrLoopbackHost(lower)) {
                return false;
            }
            if (allowedApiHost != null && !allowedApiHost.isEmpty()
                && lower.equals(allowedApiHost.toLowerCase(Locale.ROOT))) {
                return true;
            }
            for (String exact : ALLOWED_AUDIO_EXACT_HOSTS) {
                if (lower.equals(exact)) return true;
            }
            for (String suffix : ALLOWED_AUDIO_HOST_SUFFIXES) {
                if (lower.endsWith(suffix)) return true;
            }
            return false;
        } catch (Throwable t) {
            return false;
        }
    }

    /**
     * Validates that a file:// URI resolves canonically inside allowedRootDir
     * (blocks ../ traversal and symlinks pointing outside the app private files dir).
     */
    public static boolean isSafePrivateFileUri(String rawUri, File allowedRootDir) {
        if (rawUri == null || allowedRootDir == null || !rawUri.startsWith("file:")) {
            return false;
        }
        try {
            URI uri = URI.create(rawUri);
            if (!"file".equalsIgnoreCase(uri.getScheme())) {
                return false;
            }
            if (uri.getAuthority() != null && !uri.getAuthority().isEmpty()) {
                return false;
            }
            File target = new File(uri);
            String rootCanonical = allowedRootDir.getCanonicalPath();
            String targetCanonical = target.getCanonicalPath();
            String prefix = rootCanonical.endsWith(File.separator)
                ? rootCanonical
                : rootCanonical + File.separator;
            return targetCanonical.startsWith(prefix);
        } catch (IOException | IllegalArgumentException e) {
            return false;
        }
    }

    /**
     * Validates that a content:// URI belongs strictly to TAKT's own FileProvider authority.
     */
    public static boolean isSafeOwnFileProviderUri(String rawUri, String expectedAuthority) {
        if (rawUri == null || expectedAuthority == null || expectedAuthority.isEmpty()) {
            return false;
        }
        if (!rawUri.startsWith("content://")) {
            return false;
        }
        try {
            URI uri = URI.create(rawUri);
            return "content".equalsIgnoreCase(uri.getScheme())
                && expectedAuthority.equals(uri.getAuthority());
        } catch (Throwable t) {
            return false;
        }
    }
}
