package __TAKT_PACKAGE__;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;
import android.util.Log;
import androidx.annotation.RequiresApi;
import org.json.JSONObject;

/**
 * Android Quick Settings Tile (API 24+) for one-tap Play/Pause control from the system shade.
 */
@RequiresApi(api = Build.VERSION_CODES.N)
public class ReFourXQuickTileService extends TileService {
    private static final String TAG = "ReFourX-Tile";

    public static void requestTileSync(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return;
        try {
            TileService.requestListeningState(
                context.getApplicationContext(),
                new ComponentName(context.getApplicationContext(), ReFourXQuickTileService.class)
            );
        } catch (Throwable ignored) {}
    }

    @Override
    public void onStartListening() {
        super.onStartListening();
        updateTileUi();
    }

    @Override
    public void onClick() {
        super.onClick();
        try {
            TaktPlaybackService svc = TaktPlaybackService.instance;
            if (svc != null) {
                if (svc.isCurrentlyPlaying()) {
                    svc.executeVoiceTransport("PAUSE");
                } else {
                    svc.executeVoiceTransport("PLAY");
                }
            } else {
                Intent playPauseIntent = new Intent(this, TaktPlaybackService.class);
                playPauseIntent.setAction(TaktPlaybackService.ACTION_WIDGET_PLAY_PAUSE);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    startForegroundService(playPauseIntent);
                } else {
                    startService(playPauseIntent);
                }
            }
            updateTileUi();
        } catch (Throwable t) {
            Log.w(TAG, "Quick Settings Tile toggle failed", t);
        }
    }

    private void updateTileUi() {
        Tile tile = getQsTile();
        if (tile == null) return;
        try {
            TaktPlaybackService svc = TaktPlaybackService.instance;
            boolean isPlaying = svc != null && svc.isCurrentlyPlaying();
            JSONObject meta = TaktPlaybackStore.loadWidgetState(this);
            String title = meta != null ? meta.optString("title", "ReFourX") : "ReFourX";
            if (!isPlaying && meta != null) {
                isPlaying = meta.optBoolean("isPlaying", false);
            }

            tile.setState(isPlaying ? Tile.STATE_ACTIVE : Tile.STATE_INACTIVE);
            tile.setLabel(isPlaying ? "ReFourX · Putar" : "ReFourX");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                tile.setSubtitle(title != null && !title.trim().isEmpty() ? title.trim() : "Ketuk untuk putar");
            }
            tile.setIcon(Icon.createWithResource(this, R.drawable.ic_stat_takt));
            tile.updateTile();
        } catch (Throwable t) {
            Log.w(TAG, "Failed updating Quick Settings Tile", t);
        }
    }
}
