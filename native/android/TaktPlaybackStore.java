package __TAKT_PACKAGE__;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.Log;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.Player;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Native SharedPreferences persistence for Media3 queue, index, position, repeat, and shuffle.
 * Enables cold-start playback resumption (Bluetooth/headset/OS media resumption) without JS.
 * All disk writes are offloaded to a dedicated background ExecutorService to avoid Main Thread ANRs.
 */
public final class TaktPlaybackStore {
    private static final String TAG = "TAKT";
    private static final String PREFS_NAME = "takt_native_playback_v4";
    private static final String KEY_STATE_JSON = "state_json";
    private static final String KEY_WIDGET_STATE_JSON = "refourx_widget_state_v1";
    private static final String KEY_PENDING_WIDGET_ACTION = "refourx_pending_widget_action_v1";

    private static final ExecutorService STORE_IO_EXECUTOR = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "ReFourX-PlaybackStoreIO");
        t.setDaemon(true);
        return t;
    });
    private static volatile WidgetState cachedWidgetState = null;
    private static volatile String cachedPlaybackJson = null;

    public static final class WidgetState {
        public final String trackId;
        public final String title;
        public final String artist;
        public final String artworkUrl;
        public final String artworkThumbnailBase64;
        public final boolean isPlaying;
        public final boolean isLiked;
        public final String activeLyricLine;
        public final String prevLyricLine;
        public final String nextLyricLine;
        public final String accentHex;
        public final String auraRgb;
        public final boolean voiceListening;
        public final long updatedAt;

        public WidgetState(
            String trackId,
            String title,
            String artist,
            String artworkUrl,
            String artworkThumbnailBase64,
            boolean isPlaying,
            boolean isLiked,
            String activeLyricLine,
            String prevLyricLine,
            String nextLyricLine,
            String accentHex,
            String auraRgb,
            boolean voiceListening,
            long updatedAt
        ) {
            this.trackId = trackId != null ? trackId : "";
            this.title = title != null && !title.isEmpty() ? title : "ReFourX Music";
            this.artist = artist != null ? artist : "Siap diputar";
            this.artworkUrl = artworkUrl != null ? artworkUrl : "";
            this.artworkThumbnailBase64 = artworkThumbnailBase64 != null ? artworkThumbnailBase64 : "";
            this.isPlaying = isPlaying;
            this.isLiked = isLiked;
            this.activeLyricLine = activeLyricLine != null ? activeLyricLine : "";
            this.prevLyricLine = prevLyricLine != null ? prevLyricLine : "";
            this.nextLyricLine = nextLyricLine != null ? nextLyricLine : "";
            this.accentHex = accentHex != null && accentHex.startsWith("#") ? accentHex : "#C4F135";
            this.auraRgb = auraRgb != null && !auraRgb.isEmpty() ? auraRgb : "196, 241, 53";
            this.voiceListening = voiceListening;
            this.updatedAt = updatedAt;
        }
    }

    public static final class SavedState {
        public final List<MediaItem> items;
        public final int startIndex;
        public final long startPositionMs;
        public final int repeatMode;
        public final boolean shuffleEnabled;

        public SavedState(
            List<MediaItem> items,
            int startIndex,
            long startPositionMs,
            int repeatMode,
            boolean shuffleEnabled
        ) {
            this.items = items;
            this.startIndex = startIndex;
            this.startPositionMs = startPositionMs;
            this.repeatMode = repeatMode;
            this.shuffleEnabled = shuffleEnabled;
        }
    }

    private TaktPlaybackStore() {}

    public static void save(Context context, Player player) {
        if (context == null || player == null) return;
        int count = player.getMediaItemCount();
        if (count <= 0) return;

        try {
            JSONArray queueArr = new JSONArray();
            int cap = Math.min(count, 60);
            for (int i = 0; i < cap; i++) {
                MediaItem item = player.getMediaItemAt(i);
                JSONObject obj = new JSONObject();
                obj.put("mediaId", item.mediaId);
                MediaMetadata meta = item.mediaMetadata;
                obj.put("title", meta.title != null ? meta.title.toString() : "ReFourX Music");
                obj.put("artist", meta.artist != null ? meta.artist.toString() : "");
                obj.put("artworkUri", meta.artworkUri != null ? meta.artworkUri.toString() : "");
                String uriStr = "";
                if (item.localConfiguration != null) {
                    uriStr = item.localConfiguration.uri.toString();
                } else if (item.requestMetadata.mediaUri != null) {
                    uriStr = item.requestMetadata.mediaUri.toString();
                }
                obj.put("uri", uriStr);
                queueArr.put(obj);
            }

            JSONObject root = new JSONObject();
            root.put("queue", queueArr);
            root.put("index", Math.max(0, Math.min(player.getCurrentMediaItemIndex(), cap - 1)));
            root.put("positionMs", Math.max(0L, player.getCurrentPosition()));
            root.put("repeat", player.getRepeatMode());
            root.put("shuffle", player.getShuffleModeEnabled());
            root.put("savedAt", System.currentTimeMillis());

            final String serialized = root.toString();
            cachedPlaybackJson = serialized;
            final Context appCtx = context.getApplicationContext();
            STORE_IO_EXECUTOR.execute(() -> {
                try {
                    SharedPreferences prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                    prefs.edit().putString(KEY_STATE_JSON, serialized).apply();
                } catch (Throwable ioErr) {
                    Log.w(TAG, "Async playback state write failed", ioErr);
                }
            });
        } catch (Throwable t) {
            Log.w(TAG, "Failed saving native playback state", t);
        }
    }

    public static SavedState restore(Context context) {
        if (context == null) return null;
        try {
            String raw = cachedPlaybackJson;
            if (raw == null || raw.isEmpty()) {
                SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                raw = prefs.getString(KEY_STATE_JSON, null);
                cachedPlaybackJson = raw;
            }
            if (raw == null || raw.isEmpty()) return null;

            JSONObject root = new JSONObject(raw);
            JSONArray queueArr = root.optJSONArray("queue");
            if (queueArr == null || queueArr.length() == 0) return null;

            List<MediaItem> items = new ArrayList<>();
            for (int i = 0; i < queueArr.length(); i++) {
                JSONObject obj = queueArr.optJSONObject(i);
                if (obj == null) continue;
                String mediaId = obj.optString("mediaId", "");
                String uriStr = obj.optString("uri", "");
                if (mediaId.isEmpty() || uriStr.isEmpty()) continue;

                Uri uri = Uri.parse(uriStr);
                MediaMetadata.Builder meta = new MediaMetadata.Builder()
                    .setTitle(obj.optString("title", "ReFourX Music"))
                    .setArtist(obj.optString("artist", ""));
                String artwork = obj.optString("artworkUri", "");
                if (!artwork.isEmpty()) {
                    meta.setArtworkUri(Uri.parse(artwork));
                }

                MediaItem.RequestMetadata reqMeta = new MediaItem.RequestMetadata.Builder()
                    .setMediaUri(uri)
                    .build();

                items.add(
                    new MediaItem.Builder()
                        .setMediaId(mediaId)
                        .setUri(uri)
                        .setRequestMetadata(reqMeta)
                        .setMediaMetadata(meta.build())
                        .build()
                );
            }

            if (items.isEmpty()) return null;
            int idx = Math.max(0, Math.min(root.optInt("index", 0), items.size() - 1));
            long posMs = Math.max(0L, root.optLong("positionMs", 0L));
            int repeat = root.optInt("repeat", Player.REPEAT_MODE_OFF);
            boolean shuffle = root.optBoolean("shuffle", false);
            return new SavedState(items, idx, posMs, repeat, shuffle);
        } catch (Throwable t) {
            Log.w(TAG, "Failed restoring native playback state", t);
            return null;
        }
    }

    public static void saveWidgetState(Context context, WidgetState state) {
        if (context == null || state == null) return;
        try {
            JSONObject obj = new JSONObject();
            obj.put("trackId", state.trackId);
            obj.put("title", state.title);
            obj.put("artist", state.artist);
            obj.put("artworkUrl", state.artworkUrl);
            // Cap thumbnail base64 to ~96KB so SharedPreferences stays fast and memory-safe
            String thumb = state.artworkThumbnailBase64 != null && state.artworkThumbnailBase64.length() <= 96_000
                ? state.artworkThumbnailBase64
                : "";
            obj.put("artworkThumbnailBase64", thumb);
            obj.put("isPlaying", state.isPlaying);
            obj.put("isLiked", state.isLiked);
            obj.put("activeLyricLine", state.activeLyricLine);
            obj.put("prevLyricLine", state.prevLyricLine);
            obj.put("nextLyricLine", state.nextLyricLine);
            obj.put("accentHex", state.accentHex);
            obj.put("auraRgb", state.auraRgb);
            obj.put("voiceListening", state.voiceListening);
            obj.put("updatedAt", state.updatedAt > 0 ? state.updatedAt : System.currentTimeMillis());

            cachedWidgetState = state;
            final String serialized = obj.toString();
            final Context appCtx = context.getApplicationContext();
            STORE_IO_EXECUTOR.execute(() -> {
                try {
                    SharedPreferences prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                    prefs.edit().putString(KEY_WIDGET_STATE_JSON, serialized).apply();
                } catch (Throwable ioErr) {
                    Log.w(TAG, "Async widget state write failed", ioErr);
                }
            });
        } catch (Throwable t) {
            Log.w(TAG, "Failed saving widget state", t);
        }
    }

    public static void saveWidgetStateFromJson(Context context, JSONObject obj) {
        if (context == null || obj == null) return;
        WidgetState prev = loadWidgetState(context);
        String trackId = obj.optString("trackId", "");
        boolean sameTrack = !trackId.isEmpty() && prev != null && trackId.equals(prev.trackId);
        String thumb = obj.optString("artworkThumbnailBase64", "");
        if (thumb.isEmpty() && sameTrack && prev != null) {
            thumb = prev.artworkThumbnailBase64;
        }
        WidgetState next = new WidgetState(
            trackId,
            obj.optString("title", "ReFourX Music"),
            obj.optString("artist", "Siap diputar"),
            obj.optString("artworkUrl", ""),
            thumb,
            obj.optBoolean("isPlaying", false),
            obj.optBoolean("isLiked", false),
            obj.optString("activeLyricLine", ""),
            obj.optString("prevLyricLine", ""),
            obj.optString("nextLyricLine", ""),
            obj.optString("accentHex", "#C4F135"),
            obj.optString("auraRgb", "196, 241, 53"),
            obj.optBoolean("voiceListening", false),
            obj.optLong("updatedAt", System.currentTimeMillis())
        );
        saveWidgetState(context, next);
    }

    public static WidgetState loadWidgetState(Context context) {
        WidgetState cached = cachedWidgetState;
        if (cached != null) {
            return cached;
        }
        if (context == null) {
            return new WidgetState("", "ReFourX Music", "Siap diputar", "", "", false, false, "", "", "", "#C4F135", "196, 241, 53", false, 0L);
        }
        try {
            SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY_WIDGET_STATE_JSON, null);
            if (raw == null || raw.isEmpty()) {
                return new WidgetState("", "ReFourX Music", "Siap diputar", "", "", false, false, "", "", "", "#C4F135", "196, 241, 53", false, 0L);
            }
            JSONObject obj = new JSONObject(raw);
            WidgetState loaded = new WidgetState(
                obj.optString("trackId", ""),
                obj.optString("title", "ReFourX Music"),
                obj.optString("artist", "Siap diputar"),
                obj.optString("artworkUrl", ""),
                obj.optString("artworkThumbnailBase64", ""),
                obj.optBoolean("isPlaying", false),
                obj.optBoolean("isLiked", false),
                obj.optString("activeLyricLine", ""),
                obj.optString("prevLyricLine", ""),
                obj.optString("nextLyricLine", ""),
                obj.optString("accentHex", "#C4F135"),
                obj.optString("auraRgb", "196, 241, 53"),
                obj.optBoolean("voiceListening", false),
                obj.optLong("updatedAt", 0L)
            );
            cachedWidgetState = loaded;
            return loaded;
        } catch (Throwable t) {
            Log.w(TAG, "Failed loading widget state", t);
            return new WidgetState("", "ReFourX Music", "Siap diputar", "", "", false, false, "", "", "", "#C4F135", "196, 241, 53", false, 0L);
        }
    }

    /**
     * Event-driven merge directly from Media3 Player so widgets stay fresh even when JS is backgrounded.
     */
    public static void updateWidgetPlaybackMeta(Context context, Player player) {
        if (context == null || player == null) return;
        try {
            WidgetState prev = loadWidgetState(context);
            MediaItem item = player.getCurrentMediaItem();
            if (item == null) {
                saveWidgetState(context, new WidgetState(
                    prev.trackId,
                    prev.title,
                    prev.artist,
                    prev.artworkUrl,
                    prev.artworkThumbnailBase64,
                    player.isPlaying(),
                    prev.isLiked,
                    prev.activeLyricLine,
                    prev.prevLyricLine,
                    prev.nextLyricLine,
                    prev.accentHex,
                    prev.auraRgb,
                    prev.voiceListening,
                    System.currentTimeMillis()
                ));
                return;
            }
            MediaMetadata meta = item.mediaMetadata;
            String mediaId = item.mediaId != null ? item.mediaId : "";
            String title = meta.title != null && meta.title.length() > 0 ? meta.title.toString() : prev.title;
            String artist = meta.artist != null ? meta.artist.toString() : prev.artist;
            String artwork = meta.artworkUri != null ? meta.artworkUri.toString() : prev.artworkUrl;
            boolean sameTrack = !mediaId.isEmpty() && mediaId.equals(prev.trackId);

            saveWidgetState(context, new WidgetState(
                mediaId,
                title,
                artist,
                artwork,
                sameTrack ? prev.artworkThumbnailBase64 : "",
                player.isPlaying(),
                sameTrack && prev.isLiked,
                sameTrack ? prev.activeLyricLine : "",
                sameTrack ? prev.prevLyricLine : "",
                sameTrack ? prev.nextLyricLine : "",
                prev.accentHex,
                prev.auraRgb,
                prev.voiceListening,
                System.currentTimeMillis()
            ));
        } catch (Throwable t) {
            Log.w(TAG, "Failed updating widget playback metadata", t);
        }
    }

    public static void savePendingWidgetAction(Context context, String action, String moodId) {
        if (context == null || action == null || action.trim().isEmpty()) return;
        try {
            JSONObject obj = new JSONObject();
            obj.put("action", action.trim());
            if (moodId != null && !moodId.trim().isEmpty()) {
                obj.put("moodId", moodId.trim());
            }
            obj.put("timestamp", System.currentTimeMillis());
            final String serialized = obj.toString();
            final Context appCtx = context.getApplicationContext();
            STORE_IO_EXECUTOR.execute(() -> {
                try {
                    appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                        .edit()
                        .putString(KEY_PENDING_WIDGET_ACTION, serialized)
                        .apply();
                } catch (Throwable ioErr) {
                    Log.w(TAG, "Async pending widget action write failed", ioErr);
                }
            });
        } catch (Throwable t) {
            Log.w(TAG, "Failed saving pending widget action", t);
        }
    }

    public static String[] consumePendingWidgetAction(Context context) {
        if (context == null) return null;
        try {
            final Context appCtx = context.getApplicationContext();
            SharedPreferences prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY_PENDING_WIDGET_ACTION, null);
            if (raw == null || raw.isEmpty()) return null;
            STORE_IO_EXECUTOR.execute(() -> {
                try {
                    appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                        .edit()
                        .remove(KEY_PENDING_WIDGET_ACTION)
                        .apply();
                } catch (Throwable ignored) {}
            });
            JSONObject obj = new JSONObject(raw);
            String action = obj.optString("action", "");
            if (action.isEmpty()) return null;
            String moodId = obj.optString("moodId", "");
            return new String[]{ action, moodId };
        } catch (Throwable t) {
            Log.w(TAG, "Failed consuming pending widget action", t);
            return null;
        }
    }

    public static void clear(Context context) {
        if (context == null) return;
        cachedPlaybackJson = null;
        final Context appCtx = context.getApplicationContext();
        STORE_IO_EXECUTOR.execute(() -> {
            try {
                appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .remove(KEY_STATE_JSON)
                    .apply();
            } catch (Throwable t) {
                Log.w(TAG, "Failed clearing native playback state", t);
            }
        });
    }
}
