package __TAKT_PACKAGE__.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.graphics.Color;
import android.view.View;
import android.widget.RemoteViews;
import __TAKT_PACKAGE__.R;
import __TAKT_PACKAGE__.TaktPlaybackStore;

/**
 * Widget 2 — ReFourX Live Lyrics & Aura (4x2).
 * Displays 2-3 synchronized lyric lines (prev / active / next) updated strictly on stanza changes
 * over a subtle dynamic aura tinted by the current track's album artwork or celebration palette.
 */
public class ReFourXLyricsWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        if (context == null || appWidgetManager == null || appWidgetIds == null) return;
        TaktPlaybackStore.WidgetState state = TaktPlaybackStore.loadWidgetState(context);
        for (int appWidgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId, state);
        }
    }

    public static void updateAppWidget(
        Context context,
        AppWidgetManager appWidgetManager,
        int appWidgetId,
        TaktPlaybackStore.WidgetState state
    ) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_refourx_lyrics);

        // Apply subtle album/theme aura tint to root background tint on API 31+ safely via backgroundColor fallback
        int auraColor = ReFourXWidgetHelper.buildSoftAuraTintColor(state.auraRgb, state.accentHex);
        views.setInt(R.id.widget_lyrics_aura_strip, "setBackgroundColor", auraColor);

        views.setTextViewText(R.id.widget_lyrics_track, state.title + " • " + state.artist);
        ReFourXWidgetHelper.bindCoverArt(views, R.id.widget_lyrics_cover, state.artworkThumbnailBase64);

        boolean hasActive = state.activeLyricLine != null && !state.activeLyricLine.trim().isEmpty();
        if (hasActive) {
            views.setTextViewText(R.id.widget_lyrics_prev, state.prevLyricLine);
            views.setViewVisibility(
                R.id.widget_lyrics_prev,
                state.prevLyricLine != null && !state.prevLyricLine.trim().isEmpty() ? View.VISIBLE : View.GONE
            );
            views.setTextViewText(R.id.widget_lyrics_active, state.activeLyricLine);
            views.setTextColor(
                R.id.widget_lyrics_active,
                ReFourXWidgetHelper.parseSafeColor(state.accentHex, Color.rgb(196, 241, 53))
            );
            views.setTextViewText(R.id.widget_lyrics_next, state.nextLyricLine);
            views.setViewVisibility(
                R.id.widget_lyrics_next,
                state.nextLyricLine != null && !state.nextLyricLine.trim().isEmpty() ? View.VISIBLE : View.GONE
            );
        } else {
            views.setViewVisibility(R.id.widget_lyrics_prev, View.GONE);
            views.setTextViewText(
                R.id.widget_lyrics_active,
                state.isPlaying ? "Lirik sinkron tampil otomatis saat tersedia" : "Ketuk Play untuk memulai musik ReFourX"
            );
            views.setTextColor(R.id.widget_lyrics_active, Color.rgb(241, 245, 242));
            views.setViewVisibility(R.id.widget_lyrics_next, View.GONE);
        }

        views.setImageViewResource(
            R.id.widget_lyrics_play_pause,
            state.isPlaying ? R.drawable.ic_widget_pause : R.drawable.ic_widget_play
        );

        views.setOnClickPendingIntent(
            R.id.widget_lyrics_root,
            ReFourXWidgetHelper.createOpenAppPendingIntent(context, 4200 + appWidgetId)
        );
        views.setOnClickPendingIntent(
            R.id.widget_lyrics_play_pause,
            ReFourXWidgetHelper.createTransportPendingIntent(context, 4210 + appWidgetId, "ACTION_PLAY_PAUSE")
        );
        views.setOnClickPendingIntent(
            R.id.widget_lyrics_next_btn,
            ReFourXWidgetHelper.createTransportPendingIntent(context, 4220 + appWidgetId, "ACTION_NEXT")
        );
        views.setOnClickPendingIntent(
            R.id.widget_lyrics_mic_x,
            ReFourXWidgetHelper.createActivityActionPendingIntent(context, 4230 + appWidgetId, "ACTION_SUMMON_X", null)
        );

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }
}
