package __TAKT_PACKAGE__;

/**
 * Classified playback and stream-resolution failure categories shared across
 * TaktStreamResolver, PlaybackErrorPolicy, TaktPlaybackService, and TaktPlayerPlugin.
 */
public enum ErrorKind {
    NETWORK,
    HTTP_FORBIDDEN_OR_GONE,
    GEO_BLOCKED,
    AGE_RESTRICTED,
    REMOVED,
    EXTRACTOR_BROKEN,
    TIMEOUT,
    UNSUPPORTED_FORMAT,
    UNKNOWN;

    public boolean isRetryableSameTrack() {
        return this == HTTP_FORBIDDEN_OR_GONE || this == TIMEOUT || this == NETWORK;
    }

    public String toJsErrorCode() {
        switch (this) {
            case HTTP_FORBIDDEN_OR_GONE:
                return "PROXY_403";
            case UNSUPPORTED_FORMAT:
                return "UNKNOWN";
            default:
                return name();
        }
    }
}
