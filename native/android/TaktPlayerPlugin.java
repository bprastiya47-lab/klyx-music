package __TAKT_PACKAGE__;

import android.Manifest;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;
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
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.common.util.concurrent.ListenableFuture;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

@CapacitorPlugin(name = "TaktPlayer")
public class TaktPlayerPlugin extends Plugin {
    private static final String TAG = "TAKT";
    private static final long SNAPSHOT_INTERVAL_MS = 250L; // max 4/sec foreground only

    private ListenableFuture<MediaController> controllerFuture;
    private MediaController controller;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService resolveExecutor = Executors.newSingleThreadExecutor();
    private final List<Runnable> pendingActions = new ArrayList<>();
    private volatile boolean foregroundActive = true;
    private boolean askedNotifPermission = false;

    private final Runnable snapshotTicker = new Runnable() {
        @Override
        public void run() {
            if (foregroundActive && controller != null) {
                emitSnapshot();
                if (controller.isPlaying() || controller.getPlaybackState() == Player.STATE_BUFFERING) {
                    mainHandler.postDelayed(this, SNAPSHOT_INTERVAL_MS);
                }
            }
        }
    };

    @Override
    public void load() {
        connectController();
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
                        notifyListeners("trackChanged", data);
                        emitSnapshot();
                    }

                    @Override
                    public void onPlayerError(@NonNull PlaybackException error) {
                        JSObject err = new JSObject();
                        err.put("code", mapErrorCode(error));
                        err.put("message", error.getMessage() != null ? error.getMessage() : "Gagal memutar lagu.");
                        err.put("recoverable", true);
                        notifyListeners("error", err);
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

    private void runWithController(Runnable action) {
        mainHandler.post(() -> {
            if (controller != null) {
                action.run();
            } else {
                pendingActions.add(action);
                connectController();
            }
        });
    }

    private void maybeRequestNotificationPermissionOnce() {
        if (askedNotifPermission || Build.VERSION.SDK_INT < 33) return;
        askedNotifPermission = true;
        if (getContext().checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED && getActivity() != null) {
            try {
                getActivity().requestPermissions(
                    new String[]{Manifest.permission.POST_NOTIFICATIONS},
                    101
                );
            } catch (Throwable t) {
                Log.w(TAG, "Contextual POST_NOTIFICATIONS request skipped", t);
            }
        }
    }

    private void scheduleSnapshotTick() {
        mainHandler.removeCallbacks(snapshotTicker);
        if (foregroundActive) {
            mainHandler.postDelayed(snapshotTicker, SNAPSHOT_INTERVAL_MS);
        }
    }

    private String mapErrorCode(PlaybackException error) {
        int c = error.errorCode;
        if (c == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED
            || c == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT) {
            return "NETWORK";
        }
        if (c == PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS) {
            return "PROXY_403";
        }
        if (c == PlaybackException.ERROR_CODE_TIMEOUT) {
            return "TIMEOUT";
        }
        return "UNKNOWN";
    }

    private JSObject buildSnapshotJson() {
        JSObject obj = new JSObject();
        if (controller == null) {
            obj.put("status", "idle");
            obj.put("index", -1);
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

        long dur = controller.getDuration();
        obj.put("status", status);
        obj.put("index", controller.getCurrentMediaItemIndex());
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

    private List<MediaItem> parseQueueItems(JSArray queueArr) throws Exception {
        List<MediaItem> items = new ArrayList<>();
        for (int i = 0; i < queueArr.length(); i++) {
            JSONObject item = queueArr.getJSONObject(i);
            String id = item.optString("id", "track-" + i);
            String title = item.optString("title", "TAKT Music");
            String artist = item.optString("artist", "");
            String artwork = item.optString("artworkUrl", "");
            String localFileUri = item.optString("localFileUri", "");
            String streamUrl = item.optString("streamUrl", "");
            String videoId = item.optString("videoId", "");
            String quality = item.optString("quality", "normal");

            Uri mediaUri;
            if (!localFileUri.isEmpty()) {
                mediaUri = Uri.parse(localFileUri);
            } else if (!streamUrl.isEmpty()) {
                mediaUri = Uri.parse(streamUrl);
            } else if (!videoId.isEmpty()) {
                mediaUri = Uri.parse("takt://track/" + Uri.encode(id)
                    + "?v=" + Uri.encode(videoId)
                    + "&q=" + Uri.encode(quality));
            } else {
                continue;
            }

            MediaMetadata.Builder meta = new MediaMetadata.Builder()
                .setTitle(title)
                .setArtist(artist);
            if (!artwork.isEmpty()) {
                meta.setArtworkUri(Uri.parse(artwork));
            }

            items.add(
                new MediaItem.Builder()
                    .setMediaId(id)
                    .setUri(mediaUri)
                    .setMediaMetadata(meta.build())
                    .build()
            );
        }
        return items;
    }

    @PluginMethod
    public void load(PluginCall call) {
        JSArray queueArr = call.getArray("queue");
        int startIndex = call.getInt("startIndex", 0);
        long startPosMs = call.getLong("startPositionMs", 0L);

        if (queueArr == null || queueArr.length() == 0) {
            call.reject("Queue is empty");
            return;
        }

        List<MediaItem> items;
        try {
            items = parseQueueItems(queueArr);
        } catch (Throwable t) {
            call.reject("Invalid queue payload: " + t.getMessage());
            return;
        }

        if (items.isEmpty()) {
            call.reject("No playable items in queue");
            return;
        }

        runWithController(() -> {
            int safeIndex = Math.max(0, Math.min(startIndex, items.size() - 1));
            controller.setMediaItems(items, safeIndex, Math.max(0L, startPosMs));
            controller.prepare();
            call.resolve();
        });
    }

    @PluginMethod
    public void appendQueue(PluginCall call) {
        JSArray queueArr = call.getArray("items");
        if (queueArr == null || queueArr.length() == 0) {
            call.resolve();
            return;
        }
        List<MediaItem> items;
        try {
            items = parseQueueItems(queueArr);
        } catch (Throwable t) {
            call.reject("Invalid appendQueue payload: " + t.getMessage());
            return;
        }
        if (items.isEmpty()) {
            call.resolve();
            return;
        }
        runWithController(() -> {
            controller.addMediaItems(items);
            call.resolve();
        });
    }

    @PluginMethod
    public void play(PluginCall call) {
        runWithController(() -> {
            maybeRequestNotificationPermissionOnce();
            controller.play();
            scheduleSnapshotTick();
            call.resolve();
        });
    }

    @PluginMethod
    public void pause(PluginCall call) {
        runWithController(() -> {
            controller.pause();
            call.resolve();
        });
    }

    @PluginMethod
    public void seekTo(PluginCall call) {
        long posMs = call.getLong("positionMs", 0L);
        runWithController(() -> {
            controller.seekTo(Math.max(0L, posMs));
            call.resolve();
        });
    }

    @PluginMethod
    public void next(PluginCall call) {
        runWithController(() -> {
            if (controller.hasNextMediaItem()) {
                controller.seekToNextMediaItem();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void previous(PluginCall call) {
        runWithController(() -> {
            if (controller.hasPreviousMediaItem()) {
                controller.seekToPreviousMediaItem();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setRepeat(PluginCall call) {
        String mode = call.getString("mode", "off");
        int repeatMode = Player.REPEAT_MODE_OFF;
        if ("one".equals(mode)) repeatMode = Player.REPEAT_MODE_ONE;
        else if ("all".equals(mode)) repeatMode = Player.REPEAT_MODE_ALL;
        final int finalMode = repeatMode;
        mainHandler.post(() -> {
            if (controller != null) controller.setRepeatMode(finalMode);
            call.resolve();
        });
    }

    @PluginMethod
    public void setShuffle(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        mainHandler.post(() -> {
            if (controller != null) controller.setShuffleModeEnabled(enabled);
            call.resolve();
        });
    }

    @PluginMethod
    public void setRate(PluginCall call) {
        float rate = call.getFloat("rate", 1.0f);
        float safeRate = Math.max(0.5f, Math.min(2.0f, rate));
        mainHandler.post(() -> {
            if (controller != null) controller.setPlaybackParameters(new PlaybackParameters(safeRate));
            call.resolve();
        });
    }

    @PluginMethod
    public void setVolume(PluginCall call) {
        float vol = call.getFloat("volume", 1.0f);
        float safeVol = Math.max(0f, Math.min(1f, vol));
        mainHandler.post(() -> {
            if (controller != null) controller.setVolume(safeVol);
            call.resolve();
        });
    }

    @PluginMethod
    public void setEq(PluginCall call) {
        JSArray bandsArr = call.getArray("bands");
        if (bandsArr != null && TaktPlaybackService.instance != null) {
            float[] bands = new float[5];
            for (int i = 0; i < 5; i++) {
                bands[i] = (float) bandsArr.optDouble(i, 0.0);
            }
            TaktPlaybackService.instance.applyEqBands(bands);
        }
        call.resolve();
    }

    @PluginMethod
    public void setForegroundActive(PluginCall call) {
        foregroundActive = Boolean.TRUE.equals(call.getBoolean("active", true));
        if (foregroundActive) {
            emitSnapshot();
            scheduleSnapshotTick();
        } else {
            mainHandler.removeCallbacks(snapshotTicker);
        }
        call.resolve();
    }

    @PluginMethod
    public void getSnapshot(PluginCall call) {
        mainHandler.post(() -> call.resolve(buildSnapshotJson()));
    }

    @PluginMethod
    public void resolveOnly(PluginCall call) {
        String videoId = call.getString("videoId", "");
        String quality = call.getString("quality", "normal");
        if (videoId == null || videoId.isEmpty()) {
            call.reject("Missing videoId");
            return;
        }
        resolveExecutor.execute(() -> {
            try {
                TaktStreamResolver.ResolvedStream res = TaktStreamResolver.resolve(videoId, quality, false);
                JSObject out = new JSObject();
                out.put("url", res.url);
                out.put("durationMs", res.durationMs);
                call.resolve(out);
            } catch (Throwable t) {
                call.reject(t.getMessage() != null ? t.getMessage() : "Resolve failed");
            }
        });
    }

    @PluginMethod
    public void hasNotificationPermission(PluginCall call) {
        boolean granted = Build.VERSION.SDK_INT < 33
            || getContext().checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
        JSObject out = new JSObject();
        out.put("granted", granted);
        call.resolve(out);
    }

    @PluginMethod
    public void isIgnoringBatteryOptimizations(PluginCall call) {
        boolean ignoring = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
            ignoring = pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
        }
        JSObject out = new JSObject();
        out.put("ignoring", ignoring);
        call.resolve(out);
    }

    @PluginMethod
    public void requestBatteryOptimizationExemption(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.fromParts("package", getContext().getPackageName(), null));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            } catch (Throwable t) {
                Log.w(TAG, "requestBatteryOptimizationExemption failed", t);
            }
        }
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        mainHandler.removeCallbacks(snapshotTicker);
        resolveExecutor.shutdownNow();
        if (controllerFuture != null) {
            MediaController.releaseFuture(controllerFuture);
            controllerFuture = null;
            controller = null;
        }
        super.handleOnDestroy();
    }
}
