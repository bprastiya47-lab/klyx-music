package __TAKT_PACKAGE__.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;
import __TAKT_PACKAGE__.R;
import __TAKT_PACKAGE__.TaktPlaybackStore;

/**
 * Widget 3 — ReFourX Quick Mood & Akses Cepat (2x2).
 * Four instant touch tiles: Lagu Favorit, Mix Santai, Mode Fokus, and Panggil Bot X.
 */
public class ReFourXQuickMoodWidget extends AppWidgetProvider {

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
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_refourx_quick_mood);

        views.setOnClickPendingIntent(
            R.id.widget_mood_favorites,
            ReFourXWidgetHelper.createActivityActionPendingIntent(
                context,
                4300 + appWidgetId,
                "ACTION_PLAY_MOOD",
                "favorites"
            )
        );
        views.setOnClickPendingIntent(
            R.id.widget_mood_santai,
            ReFourXWidgetHelper.createActivityActionPendingIntent(
                context,
                4310 + appWidgetId,
                "ACTION_PLAY_MOOD",
                "santai"
            )
        );
        views.setOnClickPendingIntent(
            R.id.widget_mood_fokus,
            ReFourXWidgetHelper.createActivityActionPendingIntent(
                context,
                4320 + appWidgetId,
                "ACTION_PLAY_MOOD",
                "fokus"
            )
        );
        views.setOnClickPendingIntent(
            R.id.widget_mood_summon_x,
            ReFourXWidgetHelper.createActivityActionPendingIntent(
                context,
                4330 + appWidgetId,
                "ACTION_SUMMON_X",
                null
            )
        );

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }
}
