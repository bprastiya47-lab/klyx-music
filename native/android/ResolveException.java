package __TAKT_PACKAGE__;

import java.io.IOException;
import java.net.ConnectException;
import java.net.NoRouteToHostException;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.util.Locale;
import java.util.concurrent.TimeoutException;

/**
 * Typed IOException thrown by TaktStreamResolver so ExoPlayer's LoadErrorHandlingPolicy
 * and PlaybackErrorPolicy can classify failures without brittle string matching.
 */
public class ResolveException extends IOException {
    private final ErrorKind kind;

    public ResolveException(ErrorKind kind, String message) {
        super(message);
        this.kind = kind != null ? kind : ErrorKind.UNKNOWN;
    }

    public ResolveException(ErrorKind kind, String message, Throwable cause) {
        super(message, cause);
        this.kind = kind != null ? kind : ErrorKind.UNKNOWN;
    }

    public ErrorKind getKind() {
        return kind;
    }

    /**
     * Classifies arbitrary exceptions (including NewPipeExtractor exceptions) into ErrorKind.
     * Uses class-hierarchy simple names so it can be unit-tested on pure JVM without Android runtime.
     */
    public static ErrorKind classifyThrowable(Throwable t) {
        Throwable cursor = t;
        int depth = 0;
        while (cursor != null && depth < 8) {
            if (cursor instanceof ResolveException) {
                return ((ResolveException) cursor).getKind();
            }
            if (cursor instanceof SocketTimeoutException || cursor instanceof TimeoutException) {
                return ErrorKind.TIMEOUT;
            }
            if (cursor instanceof UnknownHostException
                || cursor instanceof ConnectException
                || cursor instanceof NoRouteToHostException) {
                return ErrorKind.NETWORK;
            }

            ErrorKind byType = classifyByClassHierarchy(cursor.getClass());
            if (byType != null) {
                return byType;
            }

            cursor = cursor.getCause();
            depth++;
        }

        if (t != null && t.getMessage() != null) {
            String msg = t.getMessage().toLowerCase(Locale.ROOT);
            if (msg.contains("timeout") || msg.contains("timed out")) {
                return ErrorKind.TIMEOUT;
            }
            if (msg.contains("403") || msg.contains("410") || msg.contains("forbidden")) {
                return ErrorKind.HTTP_FORBIDDEN_OR_GONE;
            }
            if (msg.contains("unable to resolve host") || msg.contains("network") || msg.contains("failed to connect")) {
                return ErrorKind.NETWORK;
            }
        }
        return ErrorKind.UNKNOWN;
    }

    private static ErrorKind classifyByClassHierarchy(Class<?> cls) {
        Class<?> current = cls;
        while (current != null && current != Object.class) {
            String simple = current.getSimpleName();
            if ("GeographicRestrictionException".equals(simple)) {
                return ErrorKind.GEO_BLOCKED;
            }
            if ("AgeRestrictedContentException".equals(simple)) {
                return ErrorKind.AGE_RESTRICTED;
            }
            if ("PrivateContentException".equals(simple)
                || "PaidContentException".equals(simple)
                || "ContentNotAvailableException".equals(simple)) {
                return ErrorKind.REMOVED;
            }
            if ("ReCaptchaException".equals(simple)) {
                return ErrorKind.HTTP_FORBIDDEN_OR_GONE;
            }
            if ("ParsingException".equals(simple) || "ExtractionException".equals(simple)) {
                return ErrorKind.EXTRACTOR_BROKEN;
            }
            current = current.getSuperclass();
        }
        return null;
    }
}
