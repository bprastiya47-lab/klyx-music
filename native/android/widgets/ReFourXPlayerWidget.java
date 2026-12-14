package __TAKT_PACKAGE__.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import __TAKT_PACKAGE__.R;
import __TAKT_PACKAGE__.TaktPlaybackStore;

/**
 * Widget 1 — ReFourX Player + Mic Leo (4x1 & 4x2 resizable).
 * Obsidian glass rounded card with rounded album artwork, dynamic live status badge,
 * frosted transport pill with circular Play/Pause hero button, and electric lime Mic Leo trigger.
 */
public class ReFourXPlayerWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        if (context == null || appWidgetManager == null || appWidgetIds == null) return;
        TaktPlaybackStore.WidgetState state = TaktPlaybackStore.loadWidgetState(context);
        for (int appWidgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId, state);
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (context == null || intent == null) return;
        if (ReFourXWidgetHelper.BROADCAST_TRANSPORT_ACTION.equals(intent.getAction())) {
            String cmd = intent.getStringExtra(ReFourXWidgetHelper.EXTRA_TRANSPORT_CMD);
            if (cmd != null && !cmd.isEmpty()) {
                ReFourXWidgetHelper.executeTransportCommand(context, cmd);
            }
        }
    }

    public static void updateAppWidget(
        Context context,
        AppWidgetManager appWidgetManager,
        int appWidgetId,
        TaktPlaybackStore.WidgetState state
    ) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_refourx_player);

        String badgeText = state.voiceListening
            ? "ASISTEN LEO"
            : (state.isPlaying ? "REFOURX · LIVE" : "REFOURX");
        views.setTextViewText(R.id.widget_player_badge, badgeText);
        views.setTextViewText(R.id.widget_player_title, state.title);
        views.setTextViewText(
            R.id.widget_player_artist,
            state.voiceListening ? "Asisten Leo mendengarkan..." : state.artist
        );
        ReFourXWidgetHelper.bindCoverArt(views, R.id.widget_player_cover, state.artworkThumbnailBase64);

        views.setImageViewResource(
            R.id.widget_player_play_pause,
            state.isPlaying ? R.drawable.ic_widget_pause_dark : R.drawable.ic_widget_play_dark
        );

        views.setOnClickPendingIntent(
            R.id.widget_player_root,
            ReFourXWidgetHelper.createOpenAppPendingIntent(context, 4100 + appWidgetId)
        );
        views.setOnClickPendingIntent(
            R.id.widget_player_prev,
            ReFourXWidgetHelper.createTransportPendingIntent(context, 4110 + appWidgetId, "ACTION_PREV")
        );
        views.setOnClickPendingIntent(
            R.id.widget_player_play_pause,
            ReFourXWidgetHelper.createTransportPendingIntent(context, 4120 + appWidgetId, "ACTION_PLAY_PAUSE")
        );
        views.setOnClickPendingIntent(
            R.id.widget_player_next,
            ReFourXWidgetHelper.createTransportPendingIntent(context, 4130 + appWidgetId, "ACTION_NEXT")
        );
        views.setOnClickPendingIntent(
            R.id.widget_player_mic_x,
            ReFourXWidgetHelper.createActivityActionPendingIntent(context, 4140 + appWidgetId, "ACTION_SUMMON_X", null)
        );

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }
}
