package __TAKT_PACKAGE__;

import android.Manifest;
import android.accounts.AccountManager;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import android.util.Log;
import androidx.activity.result.ActivityResult;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.NoCredentialException;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.PlaybackParameters;
import androidx.media3.common.Player;
import androidx.media3.session.MediaController;
import androidx.media3.session.SessionToken;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException;
import com.google.common.util.concurrent.ListenableFuture;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "TaktPlayer")
public class TaktPlayerPlugin extends Plugin {
    private static final String TAG = "ReFourX";
    private static final String LRCLIB_NATIVE_UA = "ReFourX-Music/11.0.0 (https://refourx.vercel.app)";
    private static final long SNAPSHOT_INTERVAL_MS = 250L; // max 4/sec foreground only
    private static final int EVENT_RING_BUFFER_MAX = 100;

    private static volatile TaktPlayerPlugin activeInstance;

    private static final class BufferedEvent {
        final String name;
        final JSObject payload;

        BufferedEvent(String name, JSObject payload) {
            this.name = name;
            this.payload = payload;
        }
    }

    private static final class ParseResult {
        final List<MediaItem> items;
        final JSArray rejected;

        ParseResult(List<MediaItem> items, JSArray rejected) {
            this.items = items;
            this.rejected = rejected;
        }
    }

    private ListenableFuture<MediaController> controllerFuture;
    private MediaController controller;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService standaloneNetExecutor = Executors.newFixedThreadPool(2);
    private final List<Runnable> pendingActions = new ArrayList<>();
    private final Deque<BufferedEvent> backgroundEventBuffer = new ArrayDeque<>();
    private volatile boolean foregroundActive = true;
    private volatile boolean promptedNotificationPermOnce = false;
    private TextToSpeech nativeTts;
    private volatile boolean nativeTtsReady = false;
    private volatile boolean nativeTtsInitStarted = false;
    private static volatile boolean nativeTtsSpeakingNow = false;
    private final List<Runnable> pendingTtsTasks = new ArrayList<>();

    public static boolean isNativeTtsSpeakingNow() {
        return nativeTtsSpeakingNow;
    }

    private final Runnable snapshotTicker = new Runnable() {
        @Override
        public void run() {
            if (foregroundActive && controller != null) {
                emitSnapshot();
                if (controller.isPlaying() || controller.getPlaybackState() == Player.STATE_BUFFERING) {
                    long interval = TaktPlaybackService.isScreenOff()
                        ? TaktPlaybackService.SNAPSHOT_INTERVAL_SCREEN_OFF_MS
                        : SNAPSHOT_INTERVAL_MS;
                    mainHandler.postDelayed(this, interval);
                }
            }
        }
    };

    public static void dispatchNotificationPermissionResult(boolean granted, boolean permanentlyDenied) {
        TaktPlayerPlugin plugin = activeInstance;
        if (plugin == null) return;
        JSObject payload = new JSObject();
        payload.put("kind", "notifications");
        payload.put("granted", granted);
        payload.put("permanentlyDenied", permanentlyDenied);
        plugin.emitOrBufferEvent("permission", payload);
    }

    public static void dispatchWidgetAction(String action, @Nullable String moodId) {
        if (action == null || action.trim().isEmpty()) return;
        TaktPlayerPlugin plugin = activeInstance;
        if (plugin == null) return;
        JSObject payload = new JSObject();
        payload.put("action", action.trim());
        if (moodId != null && !moodId.trim().isEmpty()) {
            payload.put("moodId", moodId.trim());
        }
        payload.put("source", "android_widget");
        payload.put("timestamp", System.currentTimeMillis());
        plugin.emitOrBufferEvent("widgetAction", payload);
    }

    public static void dispatchNativeVoiceCommand(
        String rawTranscript,
        String commandType,
        String query,
        String language,
        boolean handledNatively
    ) {
        TaktPlayerPlugin plugin = activeInstance;
        if (plugin == null) return;
        JSObject payload = new JSObject();
        payload.put("rawTranscript", rawTranscript != null ? rawTranscript : "");
        payload.put("commandType", commandType != null ? commandType : "delegate");
        payload.put("query", query != null ? query : "");
        payload.put("language", language != null ? language : "id-ID");
        payload.put("handledNatively", handledNatively);
        payload.put("timestamp", System.currentTimeMillis());
        plugin.emitOrBufferEvent("nativeVoiceCommand", payload);
    }

    public static void dispatchNativeVoiceStatus(
        boolean standbyRunning,
        boolean listening,
        String audioRoute,
        String phase
    ) {
        dispatchNativeVoiceStatus(standbyRunning, listening, audioRoute, phase, null);
    }

    public static void dispatchNativeVoiceStatus(
        boolean standbyRunning,
        boolean listening,
        String audioRoute,
        String phase,
        @Nullable String message
    ) {
        TaktPlayerPlugin plugin = activeInstance;
        if (plugin == null) return;
        JSObject payload = new JSObject();
        payload.put("standbyRunning", standbyRunning);
        payload.put("listening", listening);
        payload.put("audioRoute", audioRoute != null ? audioRoute : "speaker");
        payload.put("phase", phase != null ? phase : "idle");
        if (message != null && !message.trim().isEmpty()) {
            payload.put("message", message.trim());
        }
        payload.put("timestamp", System.currentTimeMillis());
        plugin.emitOrBufferEvent("nativeVoiceStatus", payload);
    }

    public static void dispatchNativeVoicePartial(String transcript, boolean isFinal) {
        if (transcript == null || transcript.trim().isEmpty()) return;
        TaktPlayerPlugin plugin = activeInstance;
        if (plugin == null) return;
        JSObject payload = new JSObject();
        payload.put("transcript", transcript.trim());
        payload.put("isFinal", isFinal);
        payload.put("timestamp", System.currentTimeMillis());
        plugin.emitOrBufferEvent("nativeVoicePartial", payload);
    }

    public static void dispatchAudioOutputDeviceChanged(@NonNull DeviceAudioMonitor.OutputDeviceSnapshot snap) {
        TaktPlayerPlugin plugin = activeInstance;
        if (plugin == null) return;
        JSObject payload = new JSObject();
        payload.put("type", snap.type);
        payload.put("productName", snap.productName);
        payload.put("isUsbDac", snap.isUsbDac);
        payload.put("supportsDirectHiRes", snap.supportsDirectHiRes);
        payload.put("maxSampleRateHz", snap.maxSampleRateHz);
        payload.put("timestamp", System.currentTimeMillis());
        plugin.emitOrBufferEvent("audioOutputDeviceChanged", payload);
    }

    public static void dispatchIncomingAudioFile(
        @NonNull String uri,
        @Nullable String mimeType,
        @Nullable String displayName
    ) {
        TaktPlayerPlugin plugin = activeInstance;
        if (plugin == null) return;
        JSObject payload = new JSObject();
        payload.put("uri", uri);
        payload.put("mimeType", mimeType != null ? mimeType : "audio/*");
        payload.put("displayName", displayName != null ? displayName : "Audio Lokal");
        payload.put("timestamp", System.currentTimeMillis());
        plugin.emitOrBufferEvent("incomingAudioFile", payload);
    }

    public static void dispatchPipModeChanged(boolean isInPip) {
        TaktPlayerPlugin plugin = activeInstance;
        if (plugin == null) return;
        JSObject payload = new JSObject();
        payload.put("isInPip", isInPip);
        payload.put("timestamp", System.currentTimeMillis());
        plugin.emitOrBufferEvent("pipModeChanged", payload);
    }

    @Override
    public void load() {
        activeInstance = this;
        ReFourXVoiceService.setAppForeground(foregroundActive);
        TaktPlaybackService.setServiceEventListener(new TaktPlaybackService.ServiceEventListener() {
            @Override
            public void onItemFailed(String mediaId, ErrorKind kind, String message) {
                JSObject payload = new JSObject();
                payload.put("mediaId", mediaId);
                payload.put("kind", kind != null ? kind.name() : ErrorKind.UNKNOWN.name());
                payload.put("code", kind != null ? kind.toJsErrorCode() : "UNKNOWN");
                payload.put("message", message != null ? message : "Gagal memutar lagu.");
                emitOrBufferEvent("itemFailed", payload);
            }

            @Override
            public void onQueueExtended(List<MediaItem> addedItems) {
                JSObject payload = new JSObject();
                JSArray ids = new JSArray();
                JSArray itemsArr = new JSArray();
                for (MediaItem item : addedItems) {
                    ids.put(item.mediaId);
                    itemsArr.put(mediaItemToJson(item));
                }
                payload.put("addedMediaIds", ids);
                payload.put("addedItems", itemsArr);
                emitOrBufferEvent("queueExtended", payload);
            }

            @Override
            public void onStateGuard(String fromState, String toState, String reason) {
                JSObject payload = new JSObject();
                payload.put("from", fromState);
                payload.put("to", toState);
                payload.put("reason", reason);
                emitOrBufferEvent("stateGuard", payload);
            }

            @Override
            public void onResumedFromStore() {
                emitOrBufferEvent("resumed", new JSObject());
            }
        });
        connectController();
    }

    private void emitOrBufferEvent(String eventName, JSObject payload) {
        mainHandler.post(() -> {
            if (foregroundActive) {
                notifyListeners(eventName, payload);
            } else {
                synchronized (backgroundEventBuffer) {
                    while (backgroundEventBuffer.size() >= EVENT_RING_BUFFER_MAX) {
                        backgroundEventBuffer.pollFirst();
                    }
                    backgroundEventBuffer.addLast(new BufferedEvent(eventName, payload));
                }
            }
        });
    }

    private void flushBackgroundEventBuffer() {
        List<BufferedEvent> toFlush;
        synchronized (backgroundEventBuffer) {
            if (backgroundEventBuffer.isEmpty()) return;
            toFlush = new ArrayList<>(backgroundEventBuffer);
            backgroundEventBuffer.clear();
        }
        for (BufferedEvent ev : toFlush) {
            notifyListeners(ev.name, ev.payload);
        }
    }

    private String transitionReasonToString(int reason) {
        switch (reason) {
            case Player.MEDIA_ITEM_TRANSITION_REASON_AUTO:
                return "AUTO";
            case Player.MEDIA_ITEM_TRANSITION_REASON_SEEK:
                return "SEEK";
            case Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT:
                return "REPEAT";
            case Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED:
            default:
                return "PLAYLIST_CHANGED";
        }
    }

    private void connectController() {
        if (controllerFuture != null) return;
        Context ctx = getContext();
        SessionToken token = new SessionToken(ctx, new ComponentName(ctx, TaktPlaybackService.class));
        controllerFuture = new MediaController.Builder(ctx, token).buildAsync();
        controllerFuture.addListener(() -> {
            try {
                controller = controllerFuture.get();
                controller.addListener(new Player.Listener() {
                    @Override
                    public void onPlaybackStateChanged(int playbackState) {
                        emitSnapshot();
                        if (foregroundActive && (controller.isPlaying() || playbackState == Player.STATE_BUFFERING)) {
                            scheduleSnapshotTick();
                        }
                    }

                    @Override
                    public void onIsPlayingChanged(boolean isPlaying) {
                        emitSnapshot();
                        if (foregroundActive && isPlaying) {
                            scheduleSnapshotTick();
                        }
                    }

                    @Override
                    public void onMediaItemTransition(@Nullable MediaItem mediaItem, int reason) {
                        JSObject data = new JSObject();
                        data.put("index", controller.getCurrentMediaItemIndex());
                        data.put("mediaId", mediaItem != null ? mediaItem.mediaId : JSONObject.NULL);
                        data.put("reason", transitionReasonToString(reason));
                        emitOrBufferEvent("trackChanged", data);
                        emitSnapshot();
                    }

                    @Override
                    public void onPlayerError(@NonNull PlaybackException error) {
                        ErrorKind kind = PlaybackErrorPolicy.classifyExoError(error.errorCode, error.getCause(), -1);
                        JSObject err = new JSObject();
                        err.put("code", kind.toJsErrorCode());
                        err.put("kind", kind.name());
                        err.put("message", error.getMessage() != null ? error.getMessage() : "Gagal memutar lagu.");
                        err.put("recoverable", true);
                        emitOrBufferEvent("error", err);
                        emitSnapshot();
                    }
                });
                List<Runnable> queued = new ArrayList<>(pendingActions);
                pendingActions.clear();
                for (Runnable action : queued) {
                    action.run();
                }
                emitSnapshot();
            } catch (Throwable t) {
                Log.e(TAG, "Failed to connect MediaController", t);
            }
        }, ContextCompat.getMainExecutor(ctx));
    }

    private void runWithController(PluginCall call, Runnable action) {
        mainHandler.post(() -> {
            Runnable safeAction = () -> {
                try {
                    action.run();
                } catch (Throwable t) {
                    Log.e(TAG, "Plugin controller action failed", t);
                    if (call != null) {
                        call.reject("NATIVE_ERROR", t.getMessage() != null ? t.getMessage() : "Native error");
                    }
                }
            };
            if (controller != null) {
                safeAction.run();
            } else {
                pendingActions.add(safeAction);
                connectController();
            }
        });
    }

    private void scheduleSnapshotTick() {
        mainHandler.removeCallbacks(snapshotTicker);
        if (foregroundActive) {
            long interval = TaktPlaybackService.isScreenOff()
                ? TaktPlaybackService.SNAPSHOT_INTERVAL_SCREEN_OFF_MS
                : SNAPSHOT_INTERVAL_MS;
            mainHandler.postDelayed(snapshotTicker, interval);
        }
    }

    private JSObject buildSnapshotJson() {
        JSObject obj = new JSObject();
        if (controller == null) {
            obj.put("status", "idle");
            obj.put("index", -1);
            obj.put("mediaId", JSONObject.NULL);
            obj.put("positionMs", 0);
            obj.put("durationMs", JSONObject.NULL);
            obj.put("bufferedMs", 0);
            obj.put("rate", 1.0);
            return obj;
        }

        int pbState = controller.getPlaybackState();
        String status;
        if (controller.getPlayerError() != null) {
            status = "error";
        } else if (pbState == Player.STATE_BUFFERING) {
            status = "buffering";
        } else if (pbState == Player.STATE_ENDED) {
            status = "ended";
        } else if (pbState == Player.STATE_IDLE) {
            status = "idle";
        } else if (controller.isPlaying()) {
            status = "playing";
        } else {
            status = "paused";
        }

        MediaItem cur = controller.getCurrentMediaItem();
        long dur = controller.getDuration();
        obj.put("status", status);
        obj.put("index", controller.getCurrentMediaItemIndex());
        obj.put("mediaId", cur != null ? cur.mediaId : JSONObject.NULL);
        obj.put("positionMs", Math.max(0L, controller.getCurrentPosition()));
        if (dur != C.TIME_UNSET && dur > 0L) {
            obj.put("durationMs", dur);
        } else {
            obj.put("durationMs", JSONObject.NULL);
        }
        obj.put("bufferedMs", Math.max(0L, controller.getBufferedPosition()));
        obj.put("rate", controller.getPlaybackParameters().speed);
        return obj;
    }

    private void emitSnapshot() {
        if (!foregroundActive) return;
        notifyListeners("snapshot", buildSnapshotJson());
    }

    private JSObject mediaItemToJson(MediaItem item) {
        JSObject obj = new JSObject();
        obj.put("id", item.mediaId);
        MediaMetadata meta = item.mediaMetadata;
        obj.put("title", meta.title != null ? meta.title.toString() : "ReFourX Music");
        obj.put("artist", meta.artist != null ? meta.artist.toString() : "");
        obj.put("artworkUrl", meta.artworkUri != null ? meta.artworkUri.toString() : "");
        if (item.localConfiguration != null) {
            Uri uri = item.localConfiguration.uri;
            if ("takt".equals(uri.getScheme())) {
                obj.put("videoId", uri.getQueryParameter("v"));
            } else if ("file".equals(uri.getScheme())) {
                obj.put("localFileUri", uri.toString());
            } else {
                obj.put("streamUrl", uri.toString());
            }
        }
        return obj;
    }

    private ParseResult parseQueueItems(JSArray queueArr) throws Exception {
        List<MediaItem> items = new ArrayList<>();
        JSArray rejected = new JSArray();
        for (int i = 0; i < queueArr.length(); i++) {
            JSONObject item = queueArr.getJSONObject(i);
            MediaItem built = buildSingleMediaItem(item, i, rejected);
            if (built != null) {
                items.add(built);
            }
        }
        return new ParseResult(items, rejected);
    }

    private static String safeOptString(JSONObject obj, String key, String fallback) {
        if (obj == null || !obj.has(key) || obj.isNull(key)) {
            return fallback;
        }
        String val = obj.optString(key, fallback);
        if (val == null || val.isEmpty() || "null".equals(val)) {
            return fallback;
        }
        return val;
    }

    @Nullable
    private MediaItem buildSingleMediaItem(JSONObject item, int fallbackIdx, JSArray rejectedOut) {
        String id = safeOptString(item, "id", "track-" + fallbackIdx);
        String title = safeOptString(item, "title", "ReFourX Music");
        String artist = safeOptString(item, "artist", "");
        String artwork = safeOptString(item, "artworkUrl", "");
        String localFileUri = safeOptString(item, "localFileUri", "");
        String streamUrl = safeOptString(item, "streamUrl", "");
        String videoId = safeOptString(item, "videoId", "");
        String quality = safeOptString(item, "quality", "normal");

        String ownAuthority = getContext().getPackageName() + ".fileprovider";
        String apiHost = null;
        try {
            apiHost = java.net.URI.create(TaktStreamResolver.getApiBaseUrl()).getHost();
        } catch (Throwable ignored) {}

        Uri mediaUri;
        if (!localFileUri.isEmpty()) {
            if (UriSecurityValidator.isSafePrivateFileUri(localFileUri, getContext().getFilesDir())
                || UriSecurityValidator.isSafeOwnFileProviderUri(localFileUri, ownAuthority)) {
                mediaUri = Uri.parse(localFileUri);
            } else {
                if (rejectedOut != null) {
                    JSObject rej = new JSObject();
                    rej.put("mediaId", id);
                    rej.put("reason", "UNSAFE_LOCAL_URI");
                    rejectedOut.put(rej);
                }
                return null;
            }
        } else if (!streamUrl.isEmpty()) {
            if (UriSecurityValidator.isAllowedHttpsStreamUrl(streamUrl, apiHost)) {
                mediaUri = Uri.parse(streamUrl);
            } else {
                if (rejectedOut != null) {
                    JSObject rej = new JSObject();
                    rej.put("mediaId", id);
                    rej.put("reason", "UNSAFE_STREAM_URL");
                    rejectedOut.put(rej);
                }
                return null;
            }
        } else if (!videoId.isEmpty()) {
            mediaUri = Uri.parse("takt://track/" + Uri.encode(id)
                + "?v=" + Uri.encode(videoId)
                + "&q=" + Uri.encode(quality));
        } else {
            if (rejectedOut != null) {
                JSObject rej = new JSObject();
                rej.put("mediaId", id);
                rej.put("reason", "NO_PLAYABLE_SOURCE");
                rejectedOut.put(rej);
            }
            return null;
        }

        if (TaktPlaybackService.instance != null) {
            TaktPlaybackService.instance.registerItemUri(id, mediaUri);
        }

        MediaMetadata.Builder meta = new MediaMetadata.Builder()
            .setTitle(title)
            .setArtist(artist);
        if (!artwork.isEmpty()) {
            meta.setArtworkUri(Uri.parse(artwork));
        }

        return new MediaItem.Builder()
            .setMediaId(id)
            .setUri(mediaUri)
            .setRequestMetadata(new MediaItem.RequestMetadata.Builder().setMediaUri(mediaUri).build())
            .setMediaMetadata(meta.build())
            .build();
    }

    private int findIndexByMediaId(String mediaId) {
        if (controller == null || mediaId == null || mediaId.isEmpty()) return -1;
        int count = controller.getMediaItemCount();
        for (int i = 0; i < count; i++) {
            if (mediaId.equals(controller.getMediaItemAt(i).mediaId)) {
                return i;
            }
        }
        return -1;
    }

    @PluginMethod
    public void load(PluginCall call) {
        try {
            JSArray queueArr = call.getArray("queue");
            String startMediaId = call.getString("startMediaId", null);
            int startIndex = call.getInt("startIndex", 0);
            long startPosMs = call.getLong("startPositionMs", 0L);

            if (queueArr == null || queueArr.length() == 0) {
                call.reject("EMPTY_QUEUE", "Queue is empty");
                return;
            }

            ParseResult parsed = parseQueueItems(queueArr);
            if (parsed.items.isEmpty()) {
                call.reject("NO_PLAYABLE_ITEMS", "No playable items in queue");
                return;
            }

            runWithController(call, () -> {
                if (TaktPlaybackService.instance != null) {
                    TaktPlaybackService.instance.markExplicitStop(false);
                }
                int resolvedIndex = Math.max(0, Math.min(startIndex, parsed.items.size() - 1));
                if (startMediaId != null && !startMediaId.isEmpty()) {
                    for (int i = 0; i < parsed.items.size(); i++) {
                        if (startMediaId.equals(parsed.items.get(i).mediaId)) {
                            resolvedIndex = i;
                            break;
                        }
                    }
                }
                controller.setMediaItems(parsed.items, resolvedIndex, Math.max(0L, startPosMs));
                controller.prepare();
                JSObject res = new JSObject();
                res.put("acceptedCount", parsed.items.size());
                res.put("startIndex", resolvedIndex);
                res.put("rejected", parsed.rejected);
                call.resolve(res);
            });
        } catch (Throwable t) {
            Log.e(TAG, "load failed", t);
            call.reject("LOAD_FAILED", t.getMessage() != null ? t.getMessage() : "Load failed");
        }
    }

    @PluginMethod
    public void appendQueue(PluginCall call) {
        addToEnd(call);
    }

    @PluginMethod
    public void addToEnd(PluginCall call) {
        try {
            JSArray queueArr = call.getArray("items");
            if (queueArr == null || queueArr.length() == 0) {
                JSObject res = new JSObject();
                res.put("acceptedCount", 0);
                res.put("rejected", new JSArray());
                call.resolve(res);
                return;
            }
            ParseResult parsed = parseQueueItems(queueArr);
            runWithController(call, () -> {
                if (!parsed.items.isEmpty()) {
                    controller.addMediaItems(parsed.items);
                }
                JSObject res = new JSObject();
                res.put("acceptedCount", parsed.items.size());
                res.put("rejected", parsed.rejected);
                call.resolve(res);
            });
        } catch (Throwable t) {
            Log.e(TAG, "addToEnd failed", t);
            call.reject("ADD_TO_END_FAILED", t.getMessage() != null ? t.getMessage() : "addToEnd failed");
        }
    }

    @PluginMethod
    public void insertAfterCurrent(PluginCall call) {
        try {
            JSObject itemObj = call.getObject("item");
            if (itemObj == null) {
                call.reject("INVALID_ITEM", "Missing item");
                return;
            }
            JSArray rejected = new JSArray();
            MediaItem built = buildSingleMediaItem(itemObj, 0, rejected);
            if (built == null) {
                call.reject("NO_PLAYABLE_SOURCE", "Item has no playable source");
                return;
            }
            runWithController(call, () -> {
                int existingIdx = findIndexByMediaId(built.mediaId);
                if (existingIdx >= 0 && existingIdx != controller.getCurrentMediaItemIndex()) {
                    controller.removeMediaItem(existingIdx);
                }
                int count = controller.getMediaItemCount();
                int insertAt = count == 0 ? 0 : Math.min(count, controller.getCurrentMediaItemIndex() + 1);
                controller.addMediaItem(insertAt, built);
                call.resolve();
            });
        } catch (Throwable t) {
            Log.e(TAG, "insertAfterCurrent failed", t);
            call.reject("INSERT_FAILED", t.getMessage() != null ? t.getMessage() : "insertAfterCurrent failed");
        }
    }

    @PluginMethod
    public void removeByMediaId(PluginCall call) {
        try {
            String mediaId = call.getString("mediaId", "");
            if (mediaId == null || mediaId.isEmpty()) {
                call.reject("INVALID_MEDIA_ID", "Missing mediaId");
                return;
            }
            runWithController(call, () -> {
                int idx = findIndexByMediaId(mediaId);
                if (idx >= 0) {
                    controller.removeMediaItem(idx);
                }
                call.resolve();
            });
        } catch (Throwable t) {
            Log.e(TAG, "removeByMediaId failed", t);
            call.reject("REMOVE_FAILED", t.getMessage() != null ? t.getMessage() : "removeByMediaId failed");
        }
    }

    @PluginMethod
    public void moveByMediaId(PluginCall call) {
        try {
            String mediaId = call.getString("mediaId", "");
            int toIndex = call.getInt("toIndex", -1);
            if (mediaId == null || mediaId.isEmpty() || toIndex < 0) {
                call.reject("INVALID_ARGS", "Missing mediaId or toIndex");
                return;
            }
            runWithController(call, () -> {
                int fromIdx = findIndexByMediaId(mediaId);
                int count = controller.getMediaItemCount();
                if (fromIdx >= 0 && count > 0) {
                    int clampedTo = Math.max(0, Math.min(toIndex, count - 1));
                    if (fromIdx != clampedTo) {
                        controller.moveMediaItem(fromIdx, clampedTo);
                    }
                }
                call.resolve();
            });
        } catch (Throwable t) {
            Log.e(TAG, "moveByMediaId failed", t);
            call.reject("MOVE_FAILED", t.getMessage() != null ? t.getMessage() : "moveByMediaId failed");
        }
    }

    @PluginMethod
    public void clearKeepCurrent(PluginCall call) {
        try {
            runWithController(call, () -> {
                int count = controller.getMediaItemCount();
                int cur = controller.getCurrentMediaItemIndex();
                if (count > 1 && cur >= 0 && cur < count) {
                    if (cur + 1 < count) {
                        controller.removeMediaItems(cur + 1, count);
                    }
                    if (cur > 0) {
                        controller.removeMediaItems(0, cur);
                    }
                }
                call.resolve();
            });
        } catch (Throwable t) {
            Log.e(TAG, "clearKeepCurrent failed", t);
            call.reject("CLEAR_FAILED", t.getMessage() != null ? t.getMessage() : "clearKeepCurrent failed");
        }
    }

    @PluginMethod
    public void jumpToMediaId(PluginCall call) {
        try {
            String mediaId = call.getString("mediaId", "");
            if (mediaId == null || mediaId.isEmpty()) {
                call.reject("INVALID_MEDIA_ID", "Missing mediaId");
                return;
            }
            runWithController(call, () -> {
                int idx = findIndexByMediaId(mediaId);
                if (idx < 0) {
                    call.reject("NOT_FOUND", "mediaId not in native queue: " + mediaId);
                    return;
                }
                if (TaktPlaybackService.instance != null) {
                    TaktPlaybackService.instance.markExplicitStop(false);
                }
                controller.seekToDefaultPosition(idx);
                controller.prepare();
                controller.play();
                call.resolve();
            });
        } catch (Throwable t) {
            Log.e(TAG, "jumpToMediaId failed", t);
            call.reject("JUMP_FAILED", t.getMessage() != null ? t.getMessage() : "jumpToMediaId failed");
        }
    }

    @PluginMethod
    public void getQueueIds(PluginCall call) {
        try {
            runWithController(call, () -> {
                JSObject out = new JSObject();
                JSArray ids = new JSArray();
                int count = controller.getMediaItemCount();
                for (int i = 0; i < count; i++) {
                    ids.put(controller.getMediaItemAt(i).mediaId);
                }
                MediaItem cur = controller.getCurrentMediaItem();
                out.put("ids", ids);
                out.put("currentMediaId", cur != null ? cur.mediaId : JSONObject.NULL);
                out.put("index", controller.getCurrentMediaItemIndex());
                call.resolve(out);
            });
        } catch (Throwable t) {
            Log.e(TAG, "getQueueIds failed", t);
            call.reject("GET_QUEUE_IDS_FAILED", t.getMessage() != null ? t.getMessage() : "getQueueIds failed");
        }
    }

    @PluginMethod
    public void getQueueState(PluginCall call) {
        try {
            runWithController(call, () -> {
                JSObject out = new JSObject();
                JSArray ids = new JSArray();
                JSArray items = new JSArray();
                int count = controller.getMediaItemCount();
                for (int i = 0; i < count; i++) {
                    MediaItem mi = controller.getMediaItemAt(i);
                    ids.put(mi.mediaId);
                    items.put(mediaItemToJson(mi));
                }
                MediaItem cur = controller.getCurrentMediaItem();
                out.put("ids", ids);
                out.put("items", items);
                out.put("currentMediaId", cur != null ? cur.mediaId : JSONObject.NULL);
                out.put("index", controller.getCurrentMediaItemIndex());
                out.put("snapshot", buildSnapshotJson());
                out.put("consecutiveFailures",
                    TaktPlaybackService.instance != null ? TaktPlaybackService.instance.getConsecutiveFailures() : 0);
                call.resolve(out);
            });
        } catch (Throwable t) {
            Log.e(TAG, "getQueueState failed", t);
            call.reject("GET_QUEUE_STATE_FAILED", t.getMessage() != null ? t.getMessage() : "getQueueState failed");
        }
    }

    @PluginMethod
    public void play(PluginCall call) {
        try {
            if (!promptedNotificationPermOnce
                && Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED
                && getActivity() != null) {
                promptedNotificationPermOnce = true;
                try {
                    ActivityCompat.requestPermissions(
                        getActivity(),
                        new String[]{Manifest.permission.POST_NOTIFICATIONS},
                        MainActivity.REQ_POST_NOTIFICATIONS
                    );
                } catch (Throwable permErr) {
                    Log.w(TAG, "POST_NOTIFICATIONS request skipped", permErr);
                }
            }
            runWithController(call, () -> {
                if (TaktPlaybackService.instance != null) {
                    TaktPlaybackService.instance.markExplicitStop(false);
                }
                if (controller.getPlaybackState() == Player.STATE_IDLE && controller.getMediaItemCount() > 0) {
                    controller.prepare();
                }
                controller.play();
                scheduleSnapshotTick();
                call.resolve();
            });
        } catch (Throwable t) {
            Log.e(TAG, "play failed", t);
            call.reject("PLAY_FAILED", t.getMessage() != null ? t.getMessage() : "play failed");
        }
    }

    @PluginMethod
    public void pause(PluginCall call) {
        try {
            runWithController(call, () -> {
                controller.pause();
                call.resolve();
            });
        } catch (Throwable t) {
            Log.e(TAG, "pause failed", t);
            call.reject("PAUSE_FAILED", t.getMessage() != null ? t.getMessage() : "pause failed");
        }
    }

    @PluginMethod
    public void stopExplicit(PluginCall call) {
        try {
            runWithController(call, () -> {
                if (TaktPlaybackService.instance != null) {
                    TaktPlaybackService.instance.markExplicitStop(true);
                }
                controller.pause();
                controller.seekTo(0);
                call.resolve();
            });
        } catch (Throwable t) {
            Log.e(TAG, "stopExplicit failed", t);
            call.reject("STOP_FAILED", t.getMessage() != null ? t.getMessage() : "stopExplicit failed");
        }
    }

    @PluginMethod
    public void seekTo(PluginCall call) {
        try {
            long posMs = call.getLong("positionMs", 0L);
            runWithController(call, () -> {
                controller.seekTo(Math.max(0L, posMs));
                call.resolve();
            });
        } catch (Throwable t) {
            Log.e(TAG, "seekTo failed", t);
            call.reject("SEEK_FAILED", t.getMessage() != null ? t.getMessage() : "seekTo failed");
        }
    }

    @PluginMethod
    public void next(PluginCall call) {
        try {
            runWithController(call, () -> {
                if (controller.hasNextMediaItem()) {
                    controller.seekToNextMediaItem();
                    if (controller.getPlaybackState() == Player.STATE_IDLE) {
                        controller.prepare();
                    }
                    controller.play();
                } else if (controller.getRepeatMode() == Player.REPEAT_MODE_ALL && controller.getMediaItemCount() > 0) {
                    controller.seekToDefaultPosition(0);
                    controller.prepare();
                    controller.play();
                }
                call.resolve();
            });
        } catch (Throwable t) {
            Log.e(TAG, "next failed", t);
            call.reject("NEXT_FAILED", t.getMessage() != null ? t.getMessage() : "next failed");
        }
    }

    @PluginMethod
    public void previous(PluginCall call) {
        try {
            runWithController(call, () -> {
                if (controller.getCurrentPosition() > 3000L) {
                    controller.seekTo(0);
                } else if (controller.hasPreviousMediaItem()) {
                    controller.seekToPreviousMediaItem();
                    if (controller.getPlaybackState() == Player.STATE_IDLE) {
                        controller.prepare();
                    }
                    controller.play();
                } else {
                    controller.seekTo(0);
                }
                call.resolve();
            });
        } catch (Throwable t) {
            Log.e(TAG, "previous failed", t);
            call.reject("PREVIOUS_FAILED", t.getMessage() != null ? t.getMessage() : "previous failed");
        }
    }

    @PluginMethod
    public void setRepeat(PluginCall call) {
        try {
            String mode = call.getString("mode", "off");
            int repeatMode = Player.REPEAT_MODE_OFF;
            if ("one".equals(mode)) repeatMode = Player.REPEAT_MODE_ONE;
            else if ("all".equals(mode)) repeatMode = Player.REPEAT_MODE_ALL;
            final int finalMode = repeatMode;
            runWithController(call, () -> {
                controller.setRepeatMode(finalMode);
                call.resolve();
            });
        } catch (Throwable t) {
            Log.e(TAG, "setRepeat failed", t);
            call.reject("SET_REPEAT_FAILED", t.getMessage() != null ? t.getMessage() : "setRepeat failed");
        }
    }

    @PluginMethod
    public void setShuffle(PluginCall call) {
        try {
            boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
            runWithController(call, () -> {
                controller.setShuffleModeEnabled(enabled);
                call.resolve();
            });
        } catch (Throwable t) {
            Log.e(TAG, "setShuffle failed", t);
            call.reject("SET_SHUFFLE_FAILED", t.getMessage() != null ? t.getMessage() : "setShuffle failed");
        }
    }

    @PluginMethod
    public void setAutoRadio(PluginCall call) {
        try {
            boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
            if (TaktPlaybackService.instance != null) {
                TaktPlaybackService.instance.setAutoRadioEnabled(enabled);
            }
            call.resolve();
        } catch (Throwable t) {
            Log.e(TAG, "setAutoRadio failed", t);
            call.reject("SET_AUTO_RADIO_FAILED", t.getMessage() != null ? t.getMessage() : "setAutoRadio failed");
        }
    }

    @PluginMethod
    public void setRate(PluginCall call) {
        try {
            float rate = call.getFloat("rate", 1.0f);
            float safeRate = Math.max(0.5f, Math.min(2.0f, rate));
            runWithController(call, () -> {
                controller.setPlaybackParameters(new PlaybackParameters(safeRate));
                call.resolve();
            });
        } catch (Throwable t) {
            Log.e(TAG, "setRate failed", t);
            call.reject("SET_RATE_FAILED", t.getMessage() != null ? t.getMessage() : "setRate failed");
        }
    }

    @PluginMethod
    public void setVolume(PluginCall call) {
        try {
            float vol = call.getFloat("volume", 1.0f);
            float safeVol = Math.max(0f, Math.min(1f, vol));
            runWithController(call, () -> {
                controller.setVolume(safeVol);
                call.resolve();
            });
        } catch (Throwable t) {
            Log.e(TAG, "setVolume failed", t);
            call.reject("SET_VOLUME_FAILED", t.getMessage() != null ? t.getMessage() : "setVolume failed");
        }
    }

    @PluginMethod
    public void setEq(PluginCall call) {
        try {
            JSArray bandsArr = call.getArray("bands");
            if (bandsArr != null && TaktPlaybackService.instance != null) {
                int len = bandsArr.length() >= 10 ? 10 : 5;
                float[] bands = new float[len];
                for (int i = 0; i < len; i++) {
                    bands[i] = (float) bandsArr.optDouble(i, 0.0);
                }
                TaktPlaybackService.instance.applyEqBands(bands);
            }
            call.resolve();
        } catch (Throwable t) {
            Log.e(TAG, "setEq failed", t);
            call.reject("SET_EQ_FAILED", t.getMessage() != null ? t.getMessage() : "setEq failed");
        }
    }

    @PluginMethod
    public void setUsbDacBitPerfect(PluginCall call) {
        try {
            boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
            TaktPlaybackService svc = TaktPlaybackService.instance;
            if (svc != null) {
                svc.setUsbDacBitPerfect(enabled);
            }
            JSObject out = new JSObject();
            out.put("enabled", svc != null ? svc.isUsbDacBitPerfectEnabled() : enabled);
            call.resolve(out);
        } catch (Throwable t) {
            Log.e(TAG, "setUsbDacBitPerfect failed", t);
            call.reject("USB_DAC_FAILED", t.getMessage() != null ? t.getMessage() : "setUsbDacBitPerfect failed");
        }
    }

    @PluginMethod
    public void getAudioOutputDevice(PluginCall call) {
        try {
            DeviceAudioMonitor.OutputDeviceSnapshot snap;
            if (TaktPlaybackService.instance != null) {
                snap = TaktPlaybackService.instance.getActiveAudioOutputDevice();
            } else {
                snap = new DeviceAudioMonitor(getContext()).getActiveOutputDevice();
            }
            JSObject out = new JSObject();
            out.put("type", snap.type);
            out.put("productName", snap.productName);
            out.put("isUsbDac", snap.isUsbDac);
            out.put("supportsDirectHiRes", snap.supportsDirectHiRes);
            out.put("maxSampleRateHz", snap.maxSampleRateHz);
            out.put("usbDacBitPerfect", TaktPlaybackService.instance != null && TaktPlaybackService.instance.isUsbDacBitPerfectEnabled());
            call.resolve(out);
        } catch (Throwable t) {
            Log.w(TAG, "getAudioOutputDevice failed", t);
            JSObject fallback = new JSObject();
            fallback.put("type", DeviceAudioMonitor.TYPE_SPEAKER);
            fallback.put("productName", "Speaker Perangkat");
            fallback.put("isUsbDac", false);
            fallback.put("supportsDirectHiRes", false);
            fallback.put("maxSampleRateHz", 48000);
            fallback.put("usbDacBitPerfect", false);
            call.resolve(fallback);
        }
    }

    @PluginMethod
    public void setForegroundActive(PluginCall call) {
        try {
            foregroundActive = Boolean.TRUE.equals(call.getBoolean("active", true));
            ReFourXVoiceService.setAppForeground(foregroundActive);
            if (foregroundActive) {
                mainHandler.post(() -> {
                    flushBackgroundEventBuffer();
                    emitSnapshot();
                    scheduleSnapshotTick();
                });
            } else {
                mainHandler.removeCallbacks(snapshotTicker);
            }
            call.resolve();
        } catch (Throwable t) {
            Log.e(TAG, "setForegroundActive failed", t);
            call.reject("SET_FG_FAILED", t.getMessage() != null ? t.getMessage() : "setForegroundActive failed");
        }
    }

    @PluginMethod
    public void getSnapshot(PluginCall call) {
        try {
            mainHandler.post(() -> call.resolve(buildSnapshotJson()));
        } catch (Throwable t) {
            Log.e(TAG, "getSnapshot failed", t);
            call.reject("SNAPSHOT_FAILED", t.getMessage() != null ? t.getMessage() : "getSnapshot failed");
        }
    }

    @PluginMethod
    public void saveAudioFile(PluginCall call) {
        try {
            String id = call.getString("id", "");
            String base64 = call.getString("base64", "");
            String subdir = call.getString("subdir", "offline");
            String ext = call.getString("ext", "audio");
            if (id == null || id.trim().isEmpty() || base64 == null || base64.isEmpty()) {
                call.reject("INVALID_FILE_ARGS", "Missing id or base64 data");
                return;
            }
            ioExecutor.execute(() -> {
                try {
                    OfflineStorageManager.StoredFileResult saved =
                        OfflineStorageManager.saveBase64Audio(getContext(), id, base64, subdir, ext);
                    JSObject out = new JSObject();
                    out.put("uri", saved.uri);
                    out.put("sizeBytes", saved.sizeBytes);
                    call.resolve(out);
                } catch (Throwable t) {
                    Log.e(TAG, "saveAudioFile failed", t);
                    call.reject("SAVE_FILE_FAILED", t.getMessage() != null ? t.getMessage() : "saveAudioFile failed");
                }
            });
        } catch (Throwable t) {
            Log.e(TAG, "saveAudioFile outer failed", t);
            call.reject("SAVE_FILE_FAILED", t.getMessage() != null ? t.getMessage() : "saveAudioFile failed");
        }
    }

    @PluginMethod
    public void getOfflineFileUri(PluginCall call) {
        try {
            String id = call.getString("id", "");
            String ext = call.getString("ext", "audio");
            if (id == null || id.trim().isEmpty()) {
                call.reject("INVALID_ID", "Missing id");
                return;
            }
            OfflineStorageManager.LookupResult lookup =
                OfflineStorageManager.lookupOfflineFile(getContext(), id, ext);
            JSObject out = new JSObject();
            out.put("exists", lookup.exists);
            out.put("uri", lookup.uri != null ? lookup.uri : JSONObject.NULL);
            out.put("sizeBytes", lookup.sizeBytes);
            call.resolve(out);
        } catch (Throwable t) {
            Log.e(TAG, "getOfflineFileUri failed", t);
            call.reject("GET_OFFLINE_FAILED", t.getMessage() != null ? t.getMessage() : "getOfflineFileUri failed");
        }
    }

    @PluginMethod
    public void deleteOfflineFile(PluginCall call) {
        try {
            String id = call.getString("id", "");
            String ext = call.getString("ext", "audio");
            if (id != null && !id.trim().isEmpty()) {
                OfflineStorageManager.deleteOfflineFile(getContext(), id, ext);
            }
            call.resolve();
        } catch (Throwable t) {
            Log.w(TAG, "deleteOfflineFile failed", t);
            call.resolve();
        }
    }

    @PluginMethod
    public void downloadOfflineTrack(PluginCall call) {
        try {
            final String id = call.getString("id", "");
            final String videoId = call.getString("videoId", "");
            final String streamUrl = call.getString("streamUrl", "");
            final String quality = call.getString("quality", "normal");

            if (id == null || id.trim().isEmpty()) {
                call.reject("INVALID_ID", "Missing track id");
                return;
            }

            ioExecutor.execute(() -> {
                try {
                    OfflineStorageManager.StoredFileResult saved =
                        OfflineStorageManager.downloadOfflineTrack(
                            getContext(),
                            id,
                            videoId,
                            streamUrl,
                            quality,
                            pct -> {
                                JSObject prog = new JSObject();
                                prog.put("id", id);
                                prog.put("progress", pct);
                                emitOrBufferEvent("downloadProgress", prog);
                            }
                        );
                    JSObject out = new JSObject();
                    out.put("uri", saved.uri);
                    out.put("sizeBytes", saved.sizeBytes);
                    out.put("mimeType", saved.mimeType);
                    call.resolve(out);
                } catch (Throwable t) {
                    Log.e(TAG, "downloadOfflineTrack failed for " + id, t);
                    call.reject("DOWNLOAD_FAILED", t.getMessage() != null ? t.getMessage() : "Gagal mengunduh lagu.");
                }
            });
        } catch (Throwable t) {
            Log.e(TAG, "downloadOfflineTrack outer failed", t);
            call.reject("DOWNLOAD_FAILED", t.getMessage() != null ? t.getMessage() : "Gagal mengunduh lagu.");
        }
    }

    @PluginMethod
    public void resolveOnly(PluginCall call) {
        try {
            String videoId = call.getString("videoId", "");
            String quality = call.getString("quality", "normal");
            if (videoId == null || videoId.isEmpty()) {
                call.reject("MISSING_VIDEO_ID", "Missing videoId");
                return;
            }
            ioExecutor.execute(() -> {
                try {
                    TaktStreamResolver.ResolvedStream res = TaktStreamResolver.resolve(videoId, quality, false);
                    JSObject out = new JSObject();
                    out.put("url", res.url);
                    out.put("durationMs", res.durationMs);
                    out.put("source", res.source);
                    call.resolve(out);
                } catch (ResolveException re) {
                    call.reject(re.getKind().name(), re.getMessage() != null ? re.getMessage() : "Resolve failed");
                } catch (Throwable t) {
                    call.reject("RESOLVE_FAILED", t.getMessage() != null ? t.getMessage() : "Resolve failed");
                }
            });
        } catch (Throwable t) {
            Log.e(TAG, "resolveOnly failed", t);
            call.reject("RESOLVE_FAILED", t.getMessage() != null ? t.getMessage() : "resolveOnly failed");
        }
    }

    @PluginMethod
    public void hasNotificationPermission(PluginCall call) {
        try {
            boolean granted = Build.VERSION.SDK_INT < 33
                || ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED;
            JSObject out = new JSObject();
            out.put("granted", granted);
            call.resolve(out);
        } catch (Throwable t) {
            Log.e(TAG, "hasNotificationPermission failed", t);
            call.reject("PERM_CHECK_FAILED", t.getMessage() != null ? t.getMessage() : "Permission check failed");
        }
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT < 33
                || ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED) {
                JSObject out = new JSObject();
                out.put("granted", true);
                out.put("permanentlyDenied", false);
                call.resolve(out);
                return;
            }
            if (getActivity() == null) {
                call.reject("NO_ACTIVITY", "Activity unavailable");
                return;
            }
            ActivityCompat.requestPermissions(
                getActivity(),
                new String[]{Manifest.permission.POST_NOTIFICATIONS},
                MainActivity.REQ_POST_NOTIFICATIONS
            );
            JSObject out = new JSObject();
            out.put("requested", true);
            call.resolve(out);
        } catch (Throwable t) {
            Log.e(TAG, "requestNotificationPermission failed", t);
            call.reject("PERM_REQ_FAILED", t.getMessage() != null ? t.getMessage() : "Permission request failed");
        }
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.fromParts("package", getContext().getPackageName(), null));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Throwable t) {
            Log.e(TAG, "openAppSettings failed", t);
            call.reject("OPEN_SETTINGS_FAILED", t.getMessage() != null ? t.getMessage() : "openAppSettings failed");
        }
    }

    @PluginMethod
    public void isIgnoringBatteryOptimizations(PluginCall call) {
        try {
            boolean ignoring = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
                ignoring = pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
            }
            JSObject out = new JSObject();
            out.put("ignoring", ignoring);
            call.resolve(out);
        } catch (Throwable t) {
            Log.e(TAG, "isIgnoringBatteryOptimizations failed", t);
            call.reject("BATTERY_CHECK_FAILED", t.getMessage() != null ? t.getMessage() : "Battery check failed");
        }
    }

    @PluginMethod
    public void requestBatteryOptimizationExemption(PluginCall call) {
        try {
            boolean requested = false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Context ctx = getContext();
                if (!ReFourXVoiceService.isIgnoringBatteryOptimizations(ctx)) {
                    try {
                        Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                        intent.setData(Uri.fromParts("package", ctx.getPackageName(), null));
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        ctx.startActivity(intent);
                        requested = true;
                    } catch (Throwable directErr) {
                        Log.w(TAG, "Direct battery exemption dialog unavailable; opening battery optimization settings", directErr);
                        Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                        fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        ctx.startActivity(fallback);
                        requested = true;
                    }
                }
            }
            JSObject out = new JSObject();
            out.put("requested", requested);
            out.put("ignoring", ReFourXVoiceService.isIgnoringBatteryOptimizations(getContext()));
            call.resolve(out);
        } catch (Throwable t) {
            Log.e(TAG, "requestBatteryOptimizationExemption failed", t);
            call.reject("BATTERY_REQ_FAILED", t.getMessage() != null ? t.getMessage() : "Battery exemption failed");
        }
    }

    @PluginMethod
    public void pickGoogleAccount(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
                JSObject res = new JSObject();
                res.put("supported", false);
                res.put("reason", "Requires Android 6.0+");
                call.resolve(res);
                return;
            }
            if (getActivity() == null) {
                call.reject("NO_ACTIVITY", "Activity unavailable");
                return;
            }
            Intent intent = AccountManager.newChooseAccountIntent(
                null,
                null,
                new String[]{"com.google"},
                null,
                null,
                null,
                null
            );
            startActivityForResult(call, intent, "handlePickGoogleAccountResult");
        } catch (Throwable t) {
            Log.e(TAG, "pickGoogleAccount failed", t);
            call.reject("ACCOUNT_PICKER_FAILED", t.getMessage() != null ? t.getMessage() : "Account picker unavailable");
        }
    }

    @ActivityCallback
    private void handlePickGoogleAccountResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result == null || result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.reject("CANCELLED", "Account selection cancelled");
            return;
        }
        String email = result.getData().getStringExtra(AccountManager.KEY_ACCOUNT_NAME);
        String accountType = result.getData().getStringExtra(AccountManager.KEY_ACCOUNT_TYPE);
        if (email == null || email.trim().isEmpty()) {
            call.reject("NO_EMAIL", "Selected account has no email");
            return;
        }
        JSObject out = new JSObject();
        out.put("email", email.trim());
        if (accountType != null) {
            out.put("accountType", accountType);
        }
        call.resolve(out);
    }

    @PluginMethod
    public void setBoostPercent(PluginCall call) {
        int rawPercent = call.getInt("percent", TaktBoostMapper.MIN_PERCENT);
        int clamped = TaktBoostMapper.clampPercent(rawPercent);
        TaktPlaybackService svc = TaktPlaybackService.instance;
        if (svc == null) {
            JSObject out = new JSObject();
            out.put("supported", true);
            out.put("percent", clamped);
            out.put("millibels", TaktBoostMapper.percentToMillibels(clamped));
            out.put("deferred", true);
            call.resolve(out);
            return;
        }
        boolean applied = svc.applyBoostPercent(clamped);
        if (!applied && clamped > TaktBoostMapper.MIN_PERCENT) {
            call.reject("BOOST_UNSUPPORTED", "Perangkat Android ini tidak mendukung efek LoudnessEnhancer.");
            return;
        }
        JSObject out = new JSObject();
        out.put("supported", svc.isBoostSupported());
        out.put("percent", clamped);
        out.put("millibels", TaktBoostMapper.percentToMillibels(clamped));
        call.resolve(out);
    }

    @PluginMethod
    public void getBoostSupport(PluginCall call) {
        TaktPlaybackService svc = TaktPlaybackService.instance;
        JSObject out = new JSObject();
        out.put("supported", svc == null || svc.isBoostSupported());
        out.put("maxPercent", TaktBoostMapper.MAX_PERCENT);
        out.put("maxMillibels", TaktBoostMapper.MAX_GAIN_MILLIBELS);
        out.put("currentPercent", svc != null ? svc.getLastBoostPercent() : TaktBoostMapper.MIN_PERCENT);
        call.resolve(out);
    }

    @PluginMethod
    public void updateWidgetState(PluginCall call) {
        try {
            JSONObject payload = new JSONObject();
            payload.put("trackId", call.getString("trackId", ""));
            payload.put("title", call.getString("title", "ReFourX Music"));
            payload.put("artist", call.getString("artist", "Siap diputar"));
            payload.put("artworkUrl", call.getString("artworkUrl", ""));
            payload.put("artworkThumbnailBase64", call.getString("artworkThumbnailBase64", ""));
            payload.put("isPlaying", Boolean.TRUE.equals(call.getBoolean("isPlaying", false)));
            payload.put("isLiked", Boolean.TRUE.equals(call.getBoolean("isLiked", false)));
            payload.put("activeLyricLine", call.getString("activeLyricLine", ""));
            payload.put("prevLyricLine", call.getString("prevLyricLine", ""));
            payload.put("nextLyricLine", call.getString("nextLyricLine", ""));
            payload.put("accentHex", call.getString("accentHex", "#C4F135"));
            payload.put("auraRgb", call.getString("auraRgb", "196, 241, 53"));
            payload.put("voiceListening", Boolean.TRUE.equals(call.getBoolean("voiceListening", false)));
            payload.put("updatedAt", System.currentTimeMillis());

            TaktPlaybackStore.saveWidgetStateFromJson(getContext(), payload);
            __TAKT_PACKAGE__.widgets.ReFourXWidgetHelper.broadcastRefreshAll(getContext());

            JSObject out = new JSObject();
            out.put("ok", true);
            call.resolve(out);
        } catch (Throwable t) {
            Log.w(TAG, "updateWidgetState failed", t);
            call.reject("WIDGET_UPDATE_FAILED", t.getMessage() != null ? t.getMessage() : "Widget update failed");
        }
    }

    @PluginMethod
    public void consumePendingWidgetAction(PluginCall call) {
        try {
            String[] pending = TaktPlaybackStore.consumePendingWidgetAction(getContext());
            JSObject out = new JSObject();
            if (pending != null && pending.length >= 1 && pending[0] != null && !pending[0].isEmpty()) {
                out.put("action", pending[0]);
                if (pending.length >= 2 && pending[1] != null && !pending[1].isEmpty()) {
                    out.put("moodId", pending[1]);
                }
            }
            call.resolve(out);
        } catch (Throwable t) {
            Log.w(TAG, "consumePendingWidgetAction failed", t);
            call.resolve(new JSObject());
        }
    }

    @PluginMethod
    public void getFloatingIslandPermission(PluginCall call) {
        try {
            boolean granted = ReFourXFloatingIslandService.canDrawOverlays(getContext());
            JSObject out = new JSObject();
            out.put("granted", granted);
            out.put("running", ReFourXFloatingIslandService.isRunning());
            call.resolve(out);
        } catch (Throwable t) {
            Log.w(TAG, "getFloatingIslandPermission failed", t);
            JSObject out = new JSObject();
            out.put("granted", false);
            out.put("running", false);
            call.resolve(out);
        }
    }

    @PluginMethod
    public void requestFloatingIslandPermission(PluginCall call) {
        try {
            Context ctx = getContext();
            if (ReFourXFloatingIslandService.canDrawOverlays(ctx)) {
                JSObject out = new JSObject();
                out.put("granted", true);
                out.put("openedSettings", false);
                call.resolve(out);
                return;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Intent intent = new Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + ctx.getPackageName())
                );
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(intent);
            }
            JSObject out = new JSObject();
            out.put("granted", false);
            out.put("openedSettings", true);
            call.resolve(out);
        } catch (Throwable t) {
            Log.e(TAG, "requestFloatingIslandPermission failed", t);
            call.reject("OVERLAY_PERM_FAILED", t.getMessage() != null ? t.getMessage() : "Gagal membuka izin overlay.");
        }
    }

    @PluginMethod
    public void setFloatingIslandConfig(PluginCall call) {
        try {
            boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
            String size = call.getString("size", "compact");
            Integer x = call.getInt("x");
            Integer y = call.getInt("y");
            Context ctx = getContext();
            if (enabled && !ReFourXFloatingIslandService.canDrawOverlays(ctx)) {
                JSObject out = new JSObject();
                out.put("enabled", false);
                out.put("requiresPermission", true);
                call.resolve(out);
                return;
            }
            boolean running = ReFourXFloatingIslandService.configure(ctx, enabled, size, x, y);
            JSObject out = new JSObject();
            out.put("enabled", running);
            out.put("requiresPermission", false);
            out.put("size", "standard".equalsIgnoreCase(size) ? "standard" : "compact");
            call.resolve(out);
        } catch (Throwable t) {
            Log.e(TAG, "setFloatingIslandConfig failed", t);
            call.reject("OVERLAY_CONFIG_FAILED", t.getMessage() != null ? t.getMessage() : "Gagal mengatur Floating Island.");
        }
    }

    @PluginMethod
    public void updateFloatingIslandState(PluginCall call) {
        try {
            String title = call.getString("title", "ReFourX Music");
            String artist = call.getString("artist", "Siap diputar");
            boolean isPlaying = Boolean.TRUE.equals(call.getBoolean("isPlaying", false));
            String accentHex = call.getString("accentHex", "#C4F135");
            ReFourXFloatingIslandService.syncPlaybackStateIfRunning(getContext(), title, artist, isPlaying, accentHex);
            JSObject out = new JSObject();
            out.put("ok", true);
            call.resolve(out);
        } catch (Throwable t) {
            Log.w(TAG, "updateFloatingIslandState failed", t);
            call.resolve(new JSObject());
        }
    }

    @PluginMethod
    public void updateLockscreenLyric(PluginCall call) {
        try {
            String activeLine = call.getString("activeLine", "");
            String prevLine = call.getString("prevLine", "");
            String nextLine = call.getString("nextLine", "");
            boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
            TaktPlaybackService svc = TaktPlaybackService.instance;
            if (svc != null) {
                svc.updateLockscreenLyric(activeLine, prevLine, nextLine, enabled);
            }
            JSObject out = new JSObject();
            out.put("ok", svc != null);
            call.resolve(out);
        } catch (Throwable t) {
            Log.w(TAG, "updateLockscreenLyric failed", t);
            JSObject out = new JSObject();
            out.put("ok", false);
            call.resolve(out);
        }
    }

    @PluginMethod
    public void setLockscreenLyricsConfig(PluginCall call) {
        try {
            boolean lyricsEnabled = Boolean.TRUE.equals(call.getBoolean("lockscreenLyricsEnabled", true));
            boolean overlayEnabled = Boolean.TRUE.equals(call.getBoolean("androidLockscreenOverlayEnabled", false));
            TaktPlaybackService svc = TaktPlaybackService.instance;
            if (svc != null) {
                svc.setLockscreenLyricsConfig(lyricsEnabled, overlayEnabled);
            }
            JSObject out = new JSObject();
            out.put("ok", true);
            call.resolve(out);
        } catch (Throwable t) {
            Log.w(TAG, "setLockscreenLyricsConfig failed", t);
            JSObject out = new JSObject();
            out.put("ok", false);
            call.resolve(out);
        }
    }

    @PluginMethod
    public void pushSyncedLyricsNative(PluginCall call) {
        try {
            String trackId = call.getString("trackId", "");
            String lrcLinesJson = call.getString("lrcLinesJson", "[]");
            TaktPlaybackService svc = TaktPlaybackService.instance;
            boolean ok = false;
            if (svc != null) {
                ok = svc.setSyncedLyricsFromJs(trackId, lrcLinesJson);
            }
            JSObject out = new JSObject();
            out.put("ok", ok);
            call.resolve(out);
        } catch (Throwable t) {
            Log.w(TAG, "pushSyncedLyricsNative failed", t);
            JSObject out = new JSObject();
            out.put("ok", false);
            call.resolve(out);
        }
    }

    @PluginMethod
    public void openLockscreenLyrics(PluginCall call) {
        try {
            TaktPlaybackService svc = TaktPlaybackService.instance;
            boolean opened = false;
            if (svc != null) {
                opened = svc.openLockscreenLyricsActivitySafely();
            } else {
                Context ctx = getContext();
                Intent i = new Intent(ctx, ReFourXLockscreenLyricsActivity.class);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                ctx.startActivity(i);
                opened = true;
            }
            JSObject out = new JSObject();
            out.put("opened", opened);
            call.resolve(out);
        } catch (Throwable t) {
            Log.w(TAG, "openLockscreenLyrics failed", t);
            JSObject out = new JSObject();
            out.put("opened", false);
            call.resolve(out);
        }
    }

    @PluginMethod
    public void setSmartLoudness(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        TaktPlaybackService svc = TaktPlaybackService.instance;
        boolean applied = svc != null && svc.setSmartLoudnessEnabled(enabled);
        JSObject out = new JSObject();
        out.put("ok", applied);
        out.put("enabled", enabled);
        call.resolve(out);
    }

    @PluginMethod
    public void setSleepTimer(PluginCall call) {
        long durationMs = call.getLong("durationMs", 0L);
        boolean fadeOut = Boolean.TRUE.equals(call.getBoolean("fadeOut", true));
        TaktPlaybackService svc = TaktPlaybackService.instance;
        if (svc != null) {
            svc.setNativeSleepTimer(durationMs, fadeOut);
        }
        JSObject out = new JSObject();
        out.put("ok", svc != null);
        out.put("durationMs", Math.max(0L, durationMs));
        call.resolve(out);
    }

    @PluginMethod
    public void cancelSleepTimer(PluginCall call) {
        TaktPlaybackService svc = TaktPlaybackService.instance;
        if (svc != null) {
            svc.cancelNativeSleepTimer();
        }
        JSObject out = new JSObject();
        out.put("ok", true);
        call.resolve(out);
    }

    @PluginMethod
    public void preloadNextGapless(PluginCall call) {
        JSObject itemObj = call.getObject("item");
        if (itemObj == null) {
            JSObject out = new JSObject();
            out.put("ok", false);
            call.resolve(out);
            return;
        }
        try {
            TaktPlaybackService svc = TaktPlaybackService.instance;
            if (svc != null) {
                MediaItem item = buildSingleMediaItem(itemObj, 0, new JSArray());
                if (item != null) {
                    Uri resolved = item.localConfiguration != null ? item.localConfiguration.uri : null;
                    svc.preloadNextGaplessItem(item, resolved);
                }
            }
            JSObject out = new JSObject();
            out.put("ok", svc != null);
            call.resolve(out);
        } catch (Throwable t) {
            Log.w(TAG, "preloadNextGapless failed", t);
            JSObject out = new JSObject();
            out.put("ok", false);
            call.resolve(out);
        }
    }

    @PluginMethod
    public void notifyIntroComplete(PluginCall call) {
        try {
            Activity act = getActivity();
            if (act instanceof MainActivity) {
                ((MainActivity) act).notifyWebIntroComplete();
            }
            JSObject out = new JSObject();
            out.put("ok", true);
            call.resolve(out);
        } catch (Throwable t) {
            Log.w(TAG, "notifyIntroComplete failed", t);
            JSObject out = new JSObject();
            out.put("ok", false);
            call.resolve(out);
        }
    }

    @PluginMethod
    public void enterPipMode(PluginCall call) {
        try {
            Activity act = getActivity();
            if (act instanceof MainActivity) {
                boolean entered = ((MainActivity) act).enterVideoPipMode();
                JSObject out = new JSObject();
                out.put("entered", entered);
                call.resolve(out);
                return;
            }
            JSObject out = new JSObject();
            out.put("entered", false);
            call.resolve(out);
        } catch (Throwable t) {
            Log.w(TAG, "enterPipMode failed", t);
            JSObject out = new JSObject();
            out.put("entered", false);
            call.resolve(out);
        }
    }

    @PluginMethod
    public void startScreenOffVoiceStandby(PluginCall call) {
        try {
            String language = call.getString("language", "id-ID");
            String voiceGender = call.getString("voiceGender");
            Boolean noSleep = call.getBoolean("noSleep");
            Context ctx = getContext();
            if (voiceGender != null && !voiceGender.trim().isEmpty()) {
                ReFourXVoiceService.saveVoiceGenderPreference(ctx, voiceGender);
            }
            if (noSleep != null) {
                ReFourXVoiceService.setNoSleepEnabled(ctx, noSleep);
            }
            boolean hasMic = ReFourXVoiceService.hasRecordAudioPermission(ctx);
            if (!hasMic) {
                Activity act = getActivity();
                if (act instanceof MainActivity) {
                    ((MainActivity) act).requestVoiceStandbyPermission(language);
                }
                JSObject out = new JSObject();
                out.put("started", false);
                out.put("permissionRequested", true);
                out.put("hasMicPermission", false);
                out.put("noSleepEnabled", ReFourXVoiceService.isNoSleepPreferenceEnabled(ctx));
                out.put("audioRoute", ReFourXVoiceService.getDetectedAudioRoute(ctx));
                call.resolve(out);
                return;
            }
            boolean started = ReFourXVoiceService.startStandby(ctx, language);
            JSObject out = new JSObject();
            out.put("started", started);
            out.put("permissionRequested", false);
            out.put("hasMicPermission", true);
            out.put("standbyRunning", started || ReFourXVoiceService.isStandbyRunning());
            out.put("ignoringBatteryOptimizations", ReFourXVoiceService.isIgnoringBatteryOptimizations(ctx));
            out.put("noSleepEnabled", ReFourXVoiceService.isNoSleepPreferenceEnabled(ctx));
            out.put("audioRoute", ReFourXVoiceService.getDetectedAudioRoute(ctx));
            call.resolve(out);
        } catch (Throwable t) {
            Log.e(TAG, "startScreenOffVoiceStandby failed", t);
            call.reject("VOICE_STANDBY_FAILED", t.getMessage() != null ? t.getMessage() : "Gagal mengaktifkan siaga suara layar mati.");
        }
    }

    @PluginMethod
    public void stopScreenOffVoiceStandby(PluginCall call) {
        try {
            ReFourXVoiceService.stopStandby(getContext());
            JSObject out = new JSObject();
            out.put("stopped", true);
            out.put("standbyRunning", false);
            call.resolve(out);
        } catch (Throwable t) {
            Log.e(TAG, "stopScreenOffVoiceStandby failed", t);
            call.reject("VOICE_STOP_FAILED", t.getMessage() != null ? t.getMessage() : "Gagal menghentikan siaga suara layar mati.");
        }
    }

    @PluginMethod
    public void triggerNativeVoiceListening(PluginCall call) {
        try {
            String source = call.getString("source", "js_trigger");
            String language = call.getString("language", "id-ID");
            Context ctx = getContext();
            if (!ReFourXVoiceService.hasRecordAudioPermission(ctx)) {
                Activity act = getActivity();
                if (act instanceof MainActivity) {
                    ((MainActivity) act).requestVoicePermissionAndTrigger(source, language);
                }
                JSObject out = new JSObject();
                out.put("triggered", false);
                out.put("permissionRequested", true);
                out.put("audioRoute", ReFourXVoiceService.getDetectedAudioRoute(ctx));
                call.resolve(out);
                return;
            }
            boolean ok = ReFourXVoiceService.triggerActiveListening(ctx, source, language);
            JSObject out = new JSObject();
            out.put("triggered", ok);
            out.put("permissionRequested", false);
            out.put("audioRoute", ReFourXVoiceService.getDetectedAudioRoute(ctx));
            call.resolve(out);
        } catch (Throwable t) {
            Log.e(TAG, "triggerNativeVoiceListening failed", t);
            call.reject("VOICE_TRIGGER_FAILED", t.getMessage() != null ? t.getMessage() : "Gagal memulai pendengaran suara native.");
        }
    }

    @PluginMethod
    public void cancelNativeVoiceListening(PluginCall call) {
        try {
            ReFourXVoiceService.cancelActiveListening(getContext());
            if (nativeTts != null) {
                try {
                    nativeTts.stop();
                } catch (Throwable ignored) {}
            }
            JSObject out = new JSObject();
            out.put("cancelled", true);
            call.resolve(out);
        } catch (Throwable t) {
            Log.e(TAG, "cancelNativeVoiceListening failed", t);
            call.reject("VOICE_CANCEL_FAILED", t.getMessage() != null ? t.getMessage() : "Gagal membatalkan pendengaran suara native.");
        }
    }

    @PluginMethod
    public void getScreenOffVoiceStatus(PluginCall call) {
        try {
            Context ctx = getContext();
            JSObject out = new JSObject();
            out.put("supported", true);
            out.put("standbyEnabled", ReFourXVoiceService.isStandbyPreferenceEnabled(ctx));
            out.put("standbyRunning", ReFourXVoiceService.isStandbyRunning());
            out.put("listening", ReFourXVoiceService.isCurrentlyListening());
            out.put("hasMicPermission", ReFourXVoiceService.hasRecordAudioPermission(ctx));
            out.put("ignoringBatteryOptimizations", ReFourXVoiceService.isIgnoringBatteryOptimizations(ctx));
            out.put("noSleepEnabled", ReFourXVoiceService.isNoSleepPreferenceEnabled(ctx));
            out.put("audioRoute", ReFourXVoiceService.getDetectedAudioRoute(ctx));
            call.resolve(out);
        } catch (Throwable t) {
            Log.w(TAG, "getScreenOffVoiceStatus failed", t);
            call.resolve(new JSObject());
        }
    }

    private void ensureNativeTtsInitialized(Runnable onReady) {
        mainHandler.post(() -> {
            if (nativeTtsReady && nativeTts != null) {
                onReady.run();
                return;
            }
            pendingTtsTasks.add(onReady);
            if (nativeTtsInitStarted) {
                return;
            }
            nativeTtsInitStarted = true;
            try {
                nativeTts = new TextToSpeech(getContext().getApplicationContext(), status -> {
                    mainHandler.post(() -> {
                        nativeTtsReady = (status == TextToSpeech.SUCCESS && nativeTts != null);
                        if (nativeTtsReady) {
                            try {
                                ReFourXVoiceService.applyLeoTtsVoice(
                                    nativeTts,
                                    new Locale("id", "ID"),
                                    ReFourXVoiceService.getVoiceGenderPreference(getContext())
                                );
                            } catch (Throwable ignored) {}
                        }
                        List<Runnable> tasks = new ArrayList<>(pendingTtsTasks);
                        pendingTtsTasks.clear();
                        for (Runnable r : tasks) {
                            r.run();
                        }
                    });
                });
            } catch (Throwable t) {
                Log.w(TAG, "Native TextToSpeech init failed", t);
                nativeTtsReady = false;
                nativeTtsInitStarted = false;
                List<Runnable> tasks = new ArrayList<>(pendingTtsTasks);
                pendingTtsTasks.clear();
                for (Runnable r : tasks) {
                    r.run();
                }
            }
        });
    }

    @PluginMethod
    public void setNativeVoiceGender(PluginCall call) {
        try {
            String rawGender = call.getString("voiceGender", ReFourXVoiceService.DEFAULT_VOICE_GENDER);
            String normalized = ReFourXVoiceService.normalizeVoiceGender(rawGender);
            ReFourXVoiceService.saveVoiceGenderPreference(getContext(), normalized);
            JSObject out = new JSObject();
            out.put("ok", true);
            out.put("voiceGender", normalized);
            call.resolve(out);
        } catch (Throwable t) {
            Log.w(TAG, "setNativeVoiceGender failed", t);
            JSObject out = new JSObject();
            out.put("ok", false);
            call.resolve(out);
        }
    }

    @PluginMethod
    public void setNativeVoiceNoSleep(PluginCall call) {
        try {
            boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
            ReFourXVoiceService.setNoSleepEnabled(getContext(), enabled);
            JSObject out = new JSObject();
            out.put("ok", true);
            out.put("noSleepEnabled", enabled);
            call.resolve(out);
        } catch (Throwable t) {
            Log.w(TAG, "setNativeVoiceNoSleep failed", t);
            JSObject out = new JSObject();
            out.put("ok", false);
            call.resolve(out);
        }
    }

    @PluginMethod
    public void speakNativeTts(PluginCall call) {
        String rawText = call.getString("text", "");
        String language = call.getString("language", "id-ID");
        String requestedGender = call.getString("voiceGender");
        Double requestedRate = call.getDouble("rate");
        final float speechRate = requestedRate != null
            ? (float) Math.max(0.75d, Math.min(1.35d, requestedRate))
            : 1.07f;
        final String effectiveGender = (requestedGender != null && !requestedGender.trim().isEmpty())
            ? ReFourXVoiceService.normalizeVoiceGender(requestedGender)
            : ReFourXVoiceService.getVoiceGenderPreference(getContext());
        final String cleanText = ReFourXVoiceService.prepareNativeNaturalTtsText(
            rawText != null ? rawText.trim() : "",
            language != null ? language : "id-ID"
        );
        if (cleanText.isEmpty()) {
            JSObject out = new JSObject();
            out.put("spoken", false);
            call.resolve(out);
            return;
        }
        final String spokenText = cleanText.length() > 420 ? cleanText.substring(0, 420) : cleanText;
        ensureNativeTtsInitialized(() -> {
            if (!nativeTtsReady || nativeTts == null) {
                JSObject out = new JSObject();
                out.put("spoken", false);
                out.put("reason", "tts_unavailable");
                call.resolve(out);
                return;
            }
            try {
                Locale loc = (language != null && language.toLowerCase(Locale.ROOT).startsWith("en"))
                    ? Locale.US
                    : new Locale("id", "ID");
                ReFourXVoiceService.applyLeoTtsVoice(nativeTts, loc, effectiveGender);
                nativeTts.setSpeechRate(speechRate);
                final String uttId = "rfx_plugin_tts_" + System.currentTimeMillis();
                final boolean[] settled = new boolean[]{false};

                nativeTtsSpeakingNow = true;
                TaktPlaybackService svc = TaktPlaybackService.instance;
                if (svc != null) {
                    svc.setVoiceDucking(true);
                }

                Runnable finish = () -> {
                    if (settled[0]) return;
                    settled[0] = true;
                    nativeTtsSpeakingNow = false;
                    TaktPlaybackService activeSvc = TaktPlaybackService.instance;
                    if (activeSvc != null && !ReFourXVoiceService.isCurrentlyListening()) {
                        activeSvc.setVoiceDucking(false);
                    }
                    JSObject out = new JSObject();
                    out.put("spoken", true);
                    call.resolve(out);
                };

                nativeTts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override
                    public void onStart(String utteranceId) {}

                    @Override
                    public void onDone(String utteranceId) {
                        if (uttId.equals(utteranceId)) {
                            mainHandler.post(finish);
                        }
                    }

                    @Override
                    public void onError(String utteranceId) {
                        if (uttId.equals(utteranceId)) {
                            mainHandler.post(finish);
                        }
                    }
                });

                Bundle params = new Bundle();
                params.putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, AudioManager.STREAM_MUSIC);
                nativeTts.speak(spokenText, TextToSpeech.QUEUE_FLUSH, params, uttId);
                long failsafeMs = Math.max(4_500L, Math.min(18_000L, spokenText.length() * 85L));
                mainHandler.postDelayed(finish, failsafeMs);
            } catch (Throwable t) {
                Log.w(TAG, "speakNativeTts failed", t);
                nativeTtsSpeakingNow = false;
                TaktPlaybackService activeSvc = TaktPlaybackService.instance;
                if (activeSvc != null && !ReFourXVoiceService.isCurrentlyListening()) {
                    activeSvc.setVoiceDucking(false);
                }
                JSObject out = new JSObject();
                out.put("spoken", false);
                call.resolve(out);
            }
        });
    }

    @PluginMethod
    public void stopNativeTts(PluginCall call) {
        mainHandler.post(() -> {
            nativeTtsSpeakingNow = false;
            try {
                if (nativeTts != null) {
                    nativeTts.stop();
                }
            } catch (Throwable ignored) {}
            TaktPlaybackService activeSvc = TaktPlaybackService.instance;
            if (activeSvc != null && !ReFourXVoiceService.isCurrentlyListening()) {
                activeSvc.setVoiceDucking(false);
            }
            JSObject out = new JSObject();
            out.put("stopped", true);
            call.resolve(out);
        });
    }

    @PluginMethod
    public void searchNativeCatalog(PluginCall call) {
        String query = call.getString("query", "");
        int limit = call.getInt("limit", 18);
        if (query == null || query.trim().isEmpty()) {
            JSObject out = new JSObject();
            out.put("items", new JSArray());
            call.resolve(out);
            return;
        }
        final String cleanQuery = query.trim();
        standaloneNetExecutor.execute(() -> {
            try {
                List<TaktStreamResolver.SearchCatalogItem> found = TaktStreamResolver.searchCatalog(cleanQuery, limit);
                JSArray arr = new JSArray();
                for (TaktStreamResolver.SearchCatalogItem item : found) {
                    JSObject o = new JSObject();
                    o.put("videoId", item.videoId);
                    o.put("title", item.title);
                    o.put("artist", item.artist);
                    o.put("channelName", item.channelName);
                    o.put("duration", item.durationSec);
                    o.put("artworkUrl", item.artworkUrl);
                    arr.put(o);
                }
                JSObject out = new JSObject();
                out.put("items", arr);
                out.put("source", "newpipe-native");
                call.resolve(out);
            } catch (Throwable t) {
                Log.w(TAG, "searchNativeCatalog failed", t);
                JSObject out = new JSObject();
                out.put("items", new JSArray());
                out.put("error", t.getMessage() != null ? t.getMessage() : "Native catalog search failed");
                call.resolve(out);
            }
        });
    }

    @PluginMethod
    public void fetchNativeLyrics(PluginCall call) {
        final String title = call.getString("title", "").trim();
        final String artist = call.getString("artist", "").trim();
        final String album = call.getString("album", "").trim();
        final int durationSec = call.getInt("durationSec", 0);
        if (title.isEmpty()) {
            JSObject out = new JSObject();
            out.put("found", false);
            call.resolve(out);
            return;
        }

        standaloneNetExecutor.execute(() -> {
            try {
                okhttp3.OkHttpClient client = TaktStreamResolver.getHttpClient();
                // 1. Try exact LRCLIB /api/get
                if (!artist.isEmpty()) {
                    StringBuilder getUrl = new StringBuilder("https://lrclib.net/api/get?track_name=")
                        .append(URLEncoder.encode(title, StandardCharsets.UTF_8.name()))
                        .append("&artist_name=")
                        .append(URLEncoder.encode(artist, StandardCharsets.UTF_8.name()));
                    if (!album.isEmpty()) {
                        getUrl.append("&album_name=").append(URLEncoder.encode(album, StandardCharsets.UTF_8.name()));
                    }
                    if (durationSec > 10) {
                        getUrl.append("&duration=").append(durationSec);
                    }
                    okhttp3.Request getReq = new okhttp3.Request.Builder()
                        .url(getUrl.toString())
                        .header("User-Agent", LRCLIB_NATIVE_UA)
                        .header("Lrclib-Client", LRCLIB_NATIVE_UA)
                        .header("Accept", "application/json")
                        .build();
                    try (okhttp3.Response resp = client.newCall(getReq).execute()) {
                        if (resp.isSuccessful() && resp.body() != null) {
                            JSONObject item = new JSONObject(resp.body().string());
                            String synced = item.optString("syncedLyrics", "");
                            String plain = item.optString("plainLyrics", "");
                            boolean instrumental = item.optBoolean("instrumental", false);
                            if (!synced.isEmpty() || !plain.isEmpty() || instrumental) {
                                JSObject out = new JSObject();
                                out.put("found", true);
                                out.put("source", "lrclib-native-get");
                                out.put("syncedLyrics", "null".equals(synced) ? "" : synced);
                                out.put("plainLyrics", "null".equals(plain) ? "" : plain);
                                out.put("instrumental", instrumental);
                                out.put("trackName", item.optString("trackName", title));
                                out.put("artistName", item.optString("artistName", artist));
                                out.put("albumName", item.optString("albumName", album));
                                out.put("duration", item.optDouble("duration", durationSec));
                                call.resolve(out);
                                return;
                            }
                        }
                    } catch (Throwable ignored) {}
                }

                // 2. Fallback: LRCLIB /api/search
                String searchQuery = artist.isEmpty() ? title : (title + " " + artist);
                String searchUrl = "https://lrclib.net/api/search?q="
                    + URLEncoder.encode(searchQuery, StandardCharsets.UTF_8.name());
                okhttp3.Request searchReq = new okhttp3.Request.Builder()
                    .url(searchUrl)
                    .header("User-Agent", LRCLIB_NATIVE_UA)
                    .header("Lrclib-Client", LRCLIB_NATIVE_UA)
                    .header("Accept", "application/json")
                    .build();
                try (okhttp3.Response resp = client.newCall(searchReq).execute()) {
                    if (resp.isSuccessful() && resp.body() != null) {
                        JSONArray arr = new JSONArray(resp.body().string());
                        JSArray candidates = new JSArray();
                        for (int i = 0; i < Math.min(arr.length(), 10); i++) {
                            JSONObject c = arr.optJSONObject(i);
                            if (c == null) continue;
                            JSObject cand = new JSObject();
                            String synced = c.optString("syncedLyrics", "");
                            String plain = c.optString("plainLyrics", "");
                            cand.put("id", c.optInt("id", i));
                            cand.put("trackName", c.optString("trackName", ""));
                            cand.put("artistName", c.optString("artistName", ""));
                            cand.put("albumName", c.optString("albumName", ""));
                            cand.put("duration", c.optDouble("duration", 0));
                            cand.put("instrumental", c.optBoolean("instrumental", false));
                            cand.put("syncedLyrics", "null".equals(synced) ? "" : synced);
                            cand.put("plainLyrics", "null".equals(plain) ? "" : plain);
                            candidates.put(cand);
                        }
                        JSObject out = new JSObject();
                        out.put("found", candidates.length() > 0);
                        out.put("source", "lrclib-native-search");
                        out.put("candidates", candidates);
                        call.resolve(out);
                        return;
                    }
                }
            } catch (Throwable t) {
                Log.w(TAG, "fetchNativeLyrics failed", t);
            }
            JSObject out = new JSObject();
            out.put("found", false);
            call.resolve(out);
        });
    }

    /**
     * Native Android One-Tap Google Sign-In via AndroidX Credential Manager + GoogleIdTokenCredential.
     * Shows the native system Google account bottom sheet inside the app without opening Chrome Custom Tabs.
     */
    @PluginMethod
    public void signInWithGoogleIdToken(PluginCall call) {
        final String clientId = call.getString("clientId", "");
        final String nonce = call.getString("nonce", "");
        if (clientId == null || clientId.trim().isEmpty()) {
            call.reject("MISSING_CLIENT_ID", "Google Web Client ID belum dikonfigurasi.");
            return;
        }
        final Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            call.reject("UNAVAILABLE", "Activity Android tidak tersedia untuk Credential Manager.");
            return;
        }

        mainHandler.post(() -> {
            try {
                GetGoogleIdOption.Builder optionBuilder = new GetGoogleIdOption.Builder()
                    .setFilterByAuthorizedAccounts(false)
                    .setServerClientId(clientId.trim())
                    .setAutoSelectEnabled(false);
                if (nonce != null && !nonce.trim().isEmpty()) {
                    optionBuilder.setNonce(nonce.trim());
                }

                GetCredentialRequest request = new GetCredentialRequest.Builder()
                    .addCredentialOption(optionBuilder.build())
                    .build();

                CredentialManager credentialManager = CredentialManager.create(activity);
                credentialManager.getCredentialAsync(
                    activity,
                    request,
                    null,
                    ContextCompat.getMainExecutor(activity),
                    new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                        @Override
                        public void onResult(GetCredentialResponse result) {
                            try {
                                Credential credential = result.getCredential();
                                if (credential instanceof CustomCredential
                                    && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                                    GoogleIdTokenCredential googleCred =
                                        GoogleIdTokenCredential.createFrom(credential.getData());
                                    String idToken = googleCred.getIdToken();
                                    if (idToken == null || idToken.trim().isEmpty()) {
                                        call.reject("CREDENTIAL_ERROR", "Google ID Token kosong.");
                                        return;
                                    }
                                    JSObject out = new JSObject();
                                    out.put("idToken", idToken.trim());
                                    out.put("email", googleCred.getId() != null ? googleCred.getId() : "");
                                    out.put("name", googleCred.getDisplayName() != null ? googleCred.getDisplayName() : "");
                                    out.put(
                                        "imageUrl",
                                        googleCred.getProfilePictureUri() != null
                                            ? googleCred.getProfilePictureUri().toString()
                                            : ""
                                    );
                                    call.resolve(out);
                                } else {
                                    call.reject("UNAVAILABLE", "Jenis kredensial Google tidak dikenali.");
                                }
                            } catch (Throwable t) {
                                if (t instanceof GoogleIdTokenParsingException) {
                                    Log.w(TAG, "Failed to parse GoogleIdTokenCredential", t);
                                    call.reject("CREDENTIAL_ERROR", "Gagal memproses token akun Google.");
                                } else {
                                    Log.w(TAG, "Unexpected CredentialManager result error", t);
                                    call.reject("CREDENTIAL_ERROR", t.getMessage() != null ? t.getMessage() : "Gagal masuk dengan Google.");
                                }
                            }
                        }

                        @Override
                        public void onError(@NonNull GetCredentialException e) {
                            if (e instanceof GetCredentialCancellationException) {
                                call.reject("CANCELLED", "Login Google dibatalkan.");
                            } else if (e instanceof NoCredentialException) {
                                call.reject("NO_CREDENTIAL", "Tidak ada akun Google tersedia di perangkat ini.");
                            } else {
                                String msg = e.getMessage() != null ? e.getMessage() : "Credential Manager tidak tersedia.";
                                String lower = msg.toLowerCase(Locale.ROOT);
                                if (lower.contains("cancel")) {
                                    call.reject("CANCELLED", "Login Google dibatalkan.");
                                } else if (lower.contains("no provider") || lower.contains("play services") || lower.contains("unavailable")) {
                                    call.reject("UNAVAILABLE", msg);
                                } else {
                                    call.reject("CREDENTIAL_ERROR", msg);
                                }
                            }
                        }
                    }
                );
            } catch (Throwable t) {
                Log.w(TAG, "CredentialManager unavailable on this Android device", t);
                call.reject("UNAVAILABLE", t.getMessage() != null ? t.getMessage() : "Google Play Services / Credential Manager tidak tersedia.");
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        if (activeInstance == this) {
            activeInstance = null;
        }
        TaktPlaybackService.setServiceEventListener(null);
        mainHandler.removeCallbacks(snapshotTicker);
        ioExecutor.shutdownNow();
        standaloneNetExecutor.shutdownNow();
        if (nativeTts != null) {
            try {
                nativeTts.stop();
                nativeTts.shutdown();
            } catch (Throwable ignored) {}
            nativeTts = null;
            nativeTtsReady = false;
        }
        if (controllerFuture != null) {
            MediaController.releaseFuture(controllerFuture);
            controllerFuture = null;
            controller = null;
        }
        super.handleOnDestroy();
    }
}
