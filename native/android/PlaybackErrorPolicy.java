package __TAKT_PACKAGE__;

/**
 * Pure Java decision engine for handling ExoPlayer playback errors without leaving
 * the player in STATE_IDLE or killing media controls.
 */
public final class PlaybackErrorPolicy {
    public static final int MAX_RETRIES_PER_TRACK = 2;
    public static final int MAX_CONSECUTIVE_FAILURES = 3;

    // ExoPlayer PlaybackException error code constants (Media3 1.4.1)
    public static final int EXO_ERROR_TIMEOUT = 1003;
    public static final int EXO_ERROR_IO_NETWORK_CONNECTION_FAILED = 2001;
    public static final int EXO_ERROR_IO_NETWORK_CONNECTION_TIMEOUT = 2002;
    public static final int EXO_ERROR_IO_BAD_HTTP_STATUS = 2004;
    public static final int EXO_ERROR_PARSING_CONTAINER_MALFORMED = 3001;
    public static final int EXO_ERROR_PARSING_CONTAINER_UNSUPPORTED = 3003;
    public static final int EXO_ERROR_DECODER_INIT_FAILED = 4001;
    public static final int EXO_ERROR_DECODING_FAILED = 4003;
    public static final int EXO_ERROR_DECODING_FORMAT_UNSUPPORTED = 4005;

    public enum Decision {
        RETRY_SAME,
        SKIP_NEXT,
        EXTEND_QUEUE_THEN_SKIP,
        PAUSE_KEEP_SESSION
    }

    private PlaybackErrorPolicy() {}

    public static ErrorKind classifyExoError(int exoErrorCode, Throwable cause, int httpStatusCode) {
        if (cause != null) {
            ErrorKind fromCause = ResolveException.classifyThrowable(cause);
            if (fromCause != ErrorKind.UNKNOWN) {
                return fromCause;
            }
        }
        if (httpStatusCode == 403 || httpStatusCode == 410) {
            return ErrorKind.HTTP_FORBIDDEN_OR_GONE;
        }
        if (exoErrorCode == EXO_ERROR_IO_NETWORK_CONNECTION_TIMEOUT || exoErrorCode == EXO_ERROR_TIMEOUT) {
            return ErrorKind.TIMEOUT;
        }
        if (exoErrorCode == EXO_ERROR_IO_NETWORK_CONNECTION_FAILED) {
            return ErrorKind.NETWORK;
        }
        if (exoErrorCode == EXO_ERROR_IO_BAD_HTTP_STATUS) {
            return ErrorKind.HTTP_FORBIDDEN_OR_GONE;
        }
        if (exoErrorCode == EXO_ERROR_PARSING_CONTAINER_MALFORMED
            || exoErrorCode == EXO_ERROR_PARSING_CONTAINER_UNSUPPORTED
            || exoErrorCode == EXO_ERROR_DECODER_INIT_FAILED
            || exoErrorCode == EXO_ERROR_DECODING_FAILED
            || exoErrorCode == EXO_ERROR_DECODING_FORMAT_UNSUPPORTED) {
            return ErrorKind.UNSUPPORTED_FORMAT;
        }
        return ErrorKind.UNKNOWN;
    }

    public static Decision decide(
        ErrorKind kind,
        int attemptsForItem,
        int consecutiveFailures,
        boolean hasNextItem,
        boolean autoRadioEnabled,
        boolean isTaktScheme
    ) {
        ErrorKind safeKind = kind != null ? kind : ErrorKind.UNKNOWN;

        if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
            return Decision.PAUSE_KEEP_SESSION;
        }

        // Network outage should pause & keep session alive if retries are exhausted
        if (isTaktScheme && attemptsForItem < MAX_RETRIES_PER_TRACK && safeKind.isRetryableSameTrack()) {
            return Decision.RETRY_SAME;
        }

        if (safeKind == ErrorKind.NETWORK && !isTaktScheme && attemptsForItem < 1) {
            return Decision.RETRY_SAME;
        }

        if (safeKind == ErrorKind.NETWORK) {
            return Decision.PAUSE_KEEP_SESSION;
        }

        if (hasNextItem) {
            return Decision.SKIP_NEXT;
        }

        if (autoRadioEnabled) {
            return Decision.EXTEND_QUEUE_THEN_SKIP;
        }

        return Decision.PAUSE_KEEP_SESSION;
    }
}
