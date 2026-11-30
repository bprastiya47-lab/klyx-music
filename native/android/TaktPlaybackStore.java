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
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Native SharedPreferences persistence for Media3 queue, index, position, repeat, and shuffle.
 * Enables cold-start playback resumption (Bluetooth/headset/OS media resumption) without JS.
 */
public final class TaktPlaybackStore {
    private static final String TAG = "TAKT";
    private static final String PREFS_NAME = "takt_native_playback_v4";
    private static final String KEY_STATE_JSON = "state_json";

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
                obj.put("title", meta.title != null ? meta.title.toString() : "TAKT Music");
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

            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putString(KEY_STATE_JSON, root.toString()).apply();
        } catch (Throwable t) {
            Log.w(TAG, "Failed saving native playback state", t);
        }
    }

    public static SavedState restore(Context context) {
        if (context == null) return null;
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY_STATE_JSON, null);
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
                    .setTitle(obj.optString("title", "TAKT Music"))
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

    public static void clear(Context context) {
        if (context == null) return;
        try {
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .remove(KEY_STATE_JSON)
                .apply();
        } catch (Throwable t) {
            Log.w(TAG, "Failed clearing native playback state", t);
        }
    }
}
