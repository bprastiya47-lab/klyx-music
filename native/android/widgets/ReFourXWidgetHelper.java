package __TAKT_PACKAGE__.widgets;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.util.Base64;
import android.util.Log;
import android.widget.RemoteViews;
import __TAKT_PACKAGE__.MainActivity;
import __TAKT_PACKAGE__.R;
import __TAKT_PACKAGE__.TaktPlaybackService;
import __TAKT_PACKAGE__.TaktPlaybackStore;

/**
 * Shared event-driven helper for all ReFourX Android home-screen widgets.
 * Handles rounded 128px thumbnail decoding, aura accent parsing, immutable PendingIntents,
 * and cross-widget refresh broadcasts with zero background polling.
 */
public final class ReFourXWidgetHelper {
    private static final String TAG = "ReFourXWidget";
    public static final String BROADCAST_TRANSPORT_ACTION = "id.my.ohternyatapedia.takt.WIDGET_TRANSPORT";
    public static final String EXTRA_TRANSPORT_CMD = "transport_cmd";
    public static final int MAX_WIDGET_COVER_PX = 256;

    private static volatile String lastPlayerSignature = "";
    private static volatile String lastLyricsSignature = "";

    private ReFourXWidgetHelper() {}

    public static boolean isScreenInteractive(Context context) {
        if (context == null) return true;
        try {
            PowerManager pm = (PowerManager) context.getApplicationContext().getSystemService(Context.POWER_SERVICE);
            if (pm == null) return true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT_WATCH) {
                return pm.isInteractive();
            }
            return true;
        } catch (Throwable ignored) {
            return true;
        }
    }

    private static String buildPlayerSignature(TaktPlaybackStore.WidgetState state) {
        if (state == null) return "";
        int thumbHash = state.artworkThumbnailBase64 != null ? state.artworkThumbnailBase64.hashCode() : 0;
        return state.trackId + "|" + state.title + "|" + state.artist + "|" + state.isPlaying + "|" + state.voiceListening + "|" + thumbHash;
    }

    private static String buildLyricsSignature(TaktPlaybackStore.WidgetState state) {
        if (state == null) return "";
        int thumbHash = state.artworkThumbnailBase64 != null ? state.artworkThumbnailBase64.hashCode() : 0;
        return state.trackId + "|" + state.title + "|" + state.artist + "|" + state.isPlaying
            + "|" + state.activeLyricLine + "|" + state.prevLyricLine + "|" + state.nextLyricLine
            + "|" + state.accentHex + "|" + thumbHash;
    }

    public static void broadcastRefreshAll(Context context) {
        broadcastRefreshAll(context, false);
    }

    public static void broadcastRefreshAll(Context context, boolean force) {
        if (context == null) return;
        try {
            Context appCtx = context.getApplicationContext();
            AppWidgetManager mgr = AppWidgetManager.getInstance(appCtx);
            if (mgr == null) return;

            TaktPlaybackStore.WidgetState state = TaktPlaybackStore.loadWidgetState(appCtx);
            boolean interactive = isScreenInteractive(appCtx);

            int[] playerIds = mgr.getAppWidgetIds(new ComponentName(appCtx, ReFourXPlayerWidget.class));
            if (playerIds != null && playerIds.length > 0) {
                String playerSig = buildPlayerSignature(state);
                if (force || !playerSig.equals(lastPlayerSignature)) {
                    lastPlayerSignature = playerSig;
                    for (int id : playerIds) {
                        ReFourXPlayerWidget.updateAppWidget(appCtx, mgr, id, state);
                    }
                }
            }

            // Skip lyric line RemoteViews pushes while screen is off (PowerManager.isInteractive() == false) to save battery
            int[] lyricsIds = mgr.getAppWidgetIds(new ComponentName(appCtx, ReFourXLyricsWidget.class));
            if (lyricsIds != null && lyricsIds.length > 0 && (force || interactive)) {
                String lyricsSig = buildLyricsSignature(state);
                if (force || !lyricsSig.equals(lastLyricsSignature)) {
                    lastLyricsSignature = lyricsSig;
                    for (int id : lyricsIds) {
                        ReFourXLyricsWidget.updateAppWidget(appCtx, mgr, id, state);
                    }
                }
            }

            int[] moodIds = mgr.getAppWidgetIds(new ComponentName(appCtx, ReFourXQuickMoodWidget.class));
            if (moodIds != null && moodIds.length > 0 && (force || interactive)) {
                for (int id : moodIds) {
                    ReFourXQuickMoodWidget.updateAppWidget(appCtx, mgr, id, state);
                }
            }
        } catch (Throwable t) {
            Log.w(TAG, "Failed refreshing ReFourX widgets", t);
        }
    }

    public static PendingIntent createOpenAppPendingIntent(Context context, int requestCode) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context, requestCode, intent, immutableFlags());
    }

    public static PendingIntent createActivityActionPendingIntent(
        Context context,
        int requestCode,
        String action,
        String moodId
    ) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        intent.putExtra(MainActivity.EXTRA_WIDGET_ACTION, action);
        if (moodId != null && !moodId.isEmpty()) {
            intent.putExtra(MainActivity.EXTRA_WIDGET_MOOD, moodId);
        }
        Uri.Builder uri = new Uri.Builder()
            .scheme("refourx")
            .authority("widget")
            .appendQueryParameter("action", action);
        if (moodId != null && !moodId.isEmpty()) {
            uri.appendQueryParameter("mood", moodId);
        }
        intent.setData(uri.build());
        return PendingIntent.getActivity(context, requestCode, intent, immutableFlags());
    }

    public static PendingIntent createTransportPendingIntent(
        Context context,
        int requestCode,
        String transportAction
    ) {
        Intent intent = new Intent(context, ReFourXPlayerWidget.class);
        intent.setAction(BROADCAST_TRANSPORT_ACTION);
        intent.putExtra(EXTRA_TRANSPORT_CMD, transportAction);
        return PendingIntent.getBroadcast(context, requestCode, intent, immutableFlags());
    }

    public static void executeTransportCommand(Context context, String transportAction) {
        if (context == null || transportAction == null) return;
        TaktPlaybackService svc = TaktPlaybackService.instance;
        if (svc != null) {
            Intent svcIntent = new Intent(context, TaktPlaybackService.class);
            if ("ACTION_PREV".equals(transportAction)) {
                svcIntent.setAction(TaktPlaybackService.ACTION_WIDGET_PREV);
            } else if ("ACTION_NEXT".equals(transportAction)) {
                svcIntent.setAction(TaktPlaybackService.ACTION_WIDGET_NEXT);
            } else {
                svcIntent.setAction(TaktPlaybackService.ACTION_WIDGET_PLAY_PAUSE);
            }
            try {
                context.startService(svcIntent);
                return;
            } catch (Throwable t) {
                Log.w(TAG, "Background service transport start skipped, falling back to MainActivity", t);
            }
        }
        // Cold-start safe fallback: wake MainActivity with allowlisted widget action
        try {
            Intent launch = new Intent(context, MainActivity.class);
            launch.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            launch.putExtra(MainActivity.EXTRA_WIDGET_ACTION, transportAction);
            context.startActivity(launch);
        } catch (Throwable t) {
            Log.w(TAG, "Failed launching MainActivity for widget command", t);
        }
    }

    public static void bindCoverArt(RemoteViews views, int imageViewId, String base64Thumb) {
        Bitmap bmp = decodeThumbnailSafe(base64Thumb);
        if (bmp != null) {
            Bitmap rounded = toRoundedBitmap(bmp, 0.22f);
            views.setImageViewBitmap(imageViewId, rounded != null ? rounded : bmp);
        } else {
            views.setImageViewResource(imageViewId, R.drawable.ic_launcher_foreground);
        }
    }

    /**
     * Rounds album cover corners cleanly across all Android versions (API 21..35)
     * since RemoteViews ImageView does not clip square bitmaps to drawable corners automatically.
     */
    public static Bitmap toRoundedBitmap(Bitmap src, float cornerRatio) {
        if (src == null || src.getWidth() <= 0 || src.getHeight() <= 0) return null;
        try {
            int size = Math.min(src.getWidth(), src.getHeight());
            int xOff = (src.getWidth() - size) / 2;
            int yOff = (src.getHeight() - size) / 2;
            Bitmap squared = (xOff == 0 && yOff == 0)
                ? src
                : Bitmap.createBitmap(src, xOff, yOff, size, size);

            Bitmap out = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(out);
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
            paint.setShader(new BitmapShader(squared, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP));
            float radius = size * Math.max(0.05f, Math.min(0.5f, cornerRatio));
            canvas.drawRoundRect(new RectF(0f, 0f, size, size), radius, radius, paint);
            return out;
        } catch (Throwable t) {
            Log.w(TAG, "Rounded widget cover bitmap skipped", t);
            return src;
        }
    }

    public static Bitmap decodeThumbnailSafe(String base64) {
        if (base64 == null || base64.trim().isEmpty()) return null;
        try {
            String raw = base64.trim();
            int commaIdx = raw.indexOf(',');
            if (commaIdx >= 0) {
                raw = raw.substring(commaIdx + 1);
            }
            byte[] bytes = Base64.decode(raw, Base64.DEFAULT);
            if (bytes == null || bytes.length == 0 || bytes.length > 160_000) {
                return null;
            }
            // Pass 1: inspect dimensions so RemoteViews cover never exceeds 256x256 (prevents TransactionTooLargeException)
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
            int sampleSize = 1;
            int maxDim = Math.max(bounds.outWidth, bounds.outHeight);
            while (maxDim / sampleSize > MAX_WIDGET_COVER_PX * 2) {
                sampleSize *= 2;
            }
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = sampleSize;
            opts.inPreferredConfig = Bitmap.Config.RGB_565;
            Bitmap decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
            if (decoded == null) return null;
            if (decoded.getWidth() > MAX_WIDGET_COVER_PX || decoded.getHeight() > MAX_WIDGET_COVER_PX) {
                float scale = Math.min(
                    (float) MAX_WIDGET_COVER_PX / decoded.getWidth(),
                    (float) MAX_WIDGET_COVER_PX / decoded.getHeight()
                );
                int targetW = Math.max(1, Math.round(decoded.getWidth() * scale));
                int targetH = Math.max(1, Math.round(decoded.getHeight() * scale));
                Bitmap scaled = Bitmap.createScaledBitmap(decoded, targetW, targetH, true);
                if (scaled != decoded) {
                    decoded.recycle();
                }
                return scaled;
            }
            return decoded;
        } catch (Throwable t) {
            Log.w(TAG, "Widget thumbnail decode skipped", t);
            return null;
        }
    }

    public static int parseSafeColor(String hex, int fallbackColor) {
        if (hex == null || !hex.startsWith("#")) return fallbackColor;
        try {
            return Color.parseColor(hex.trim());
        } catch (Throwable ignored) {
            return fallbackColor;
        }
    }

    public static int buildSoftAuraTintColor(String auraRgb, String accentHex) {
        try {
            if (auraRgb != null && auraRgb.contains(",")) {
                String[] parts = auraRgb.split(",");
                if (parts.length == 3) {
                    int r = clampByte(Integer.parseInt(parts[0].trim()));
                    int g = clampByte(Integer.parseInt(parts[1].trim()));
                    int b = clampByte(Integer.parseInt(parts[2].trim()));
                    // Subtle tinted dark obsidian overlay (24% tint strength for legible white typography)
                    int baseR = 11 + (int) ((r - 11) * 0.24f);
                    int baseG = 15 + (int) ((g - 15) * 0.24f);
                    int baseB = 12 + (int) ((b - 12) * 0.24f);
                    return Color.rgb(clampByte(baseR), clampByte(baseG), clampByte(baseB));
                }
            }
        } catch (Throwable ignored) {}
        int parsed = parseSafeColor(accentHex, Color.rgb(196, 241, 53));
        int baseR = 11 + (int) ((Color.red(parsed) - 11) * 0.22f);
        int baseG = 15 + (int) ((Color.green(parsed) - 15) * 0.22f);
        int baseB = 12 + (int) ((Color.blue(parsed) - 12) * 0.22f);
        return Color.rgb(clampByte(baseR), clampByte(baseG), clampByte(baseB));
    }

    private static int clampByte(int v) {
        return Math.max(0, Math.min(255, v));
    }

    private static int immutableFlags() {
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return flags;
    }
}
