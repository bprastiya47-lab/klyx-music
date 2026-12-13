package __TAKT_PACKAGE__;

import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

/**
 * Opt-in Floating Dynamic Island Overlay (Auvalys-style mini music pill over other apps).
 * - Requires explicit user SYSTEM_ALERT_WINDOW permission (Settings.canDrawOverlays).
 * - Draggable X/Y position persisted in SharedPreferences.
 * - Supports "compact" and "standard" pill sizes.
 * - Power-efficient: automatically hides/sleeps on ACTION_SCREEN_OFF and wakes on ACTION_SCREEN_ON.
 */
public class ReFourXFloatingIslandService extends Service {
    private static final String TAG = "ReFourX-Island";
    private static final String PREFS = "refourx_floating_island_v1";
    private static final String KEY_ENABLED = "enabled";
    private static final String KEY_SIZE = "size";
    private static final String KEY_POS_X = "pos_x";
    private static final String KEY_POS_Y = "pos_y";

    public static final String ACTION_CONFIGURE = "id.my.ohternyatapedia.takt.ISLAND_CONFIGURE";
    public static final String ACTION_UPDATE_STATE = "id.my.ohternyatapedia.takt.ISLAND_UPDATE_STATE";

    private static volatile boolean running = false;

    private WindowManager windowManager;
    private WindowManager.LayoutParams layoutParams;
    private LinearLayout pillRoot;
    private TextView dotIndicator;
    private TextView titleView;
    private TextView artistView;
    private TextView playPauseBtn;
    private TextView nextBtn;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private String currentSize = "compact";
    private String currentTitle = "ReFourX Music";
    private String currentArtist = "Siap diputar";
    private boolean currentPlaying = false;
    private String currentAccentHex = "#C4F135";
    private boolean screenReceiverRegistered = false;

    private final BroadcastReceiver screenReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || intent.getAction() == null || pillRoot == null) return;
            if (Intent.ACTION_SCREEN_OFF.equals(intent.getAction())) {
                mainHandler.post(() -> {
                    if (pillRoot != null) {
                        pillRoot.setVisibility(View.GONE);
                    }
                });
            } else if (Intent.ACTION_SCREEN_ON.equals(intent.getAction())) {
                mainHandler.post(() -> {
                    if (pillRoot != null) {
                        pillRoot.setVisibility(View.VISIBLE);
                    }
                });
            }
        }
    };

    public static boolean canDrawOverlays(@NonNull Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return true;
        }
        try {
            return Settings.canDrawOverlays(context.getApplicationContext());
        } catch (Throwable t) {
            return false;
        }
    }

    public static boolean isRunning() {
        return running;
    }

    public static boolean configure(
        @NonNull Context context,
        boolean enabled,
        @Nullable String size,
        @Nullable Integer x,
        @Nullable Integer y
    ) {
        Context app = context.getApplicationContext();
        SharedPreferences prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        SharedPreferences.Editor editor = prefs.edit().putBoolean(KEY_ENABLED, enabled);
        String safeSize = "standard".equalsIgnoreCase(size) ? "standard" : "compact";
        editor.putString(KEY_SIZE, safeSize);
        if (x != null) editor.putInt(KEY_POS_X, x);
        if (y != null) editor.putInt(KEY_POS_Y, y);
        editor.apply();

        if (!enabled) {
            try {
                app.stopService(new Intent(app, ReFourXFloatingIslandService.class));
            } catch (Throwable ignored) {}
            running = false;
            return false;
        }

        if (!canDrawOverlays(app)) {
            running = false;
            return false;
        }

        try {
            Intent intent = new Intent(app, ReFourXFloatingIslandService.class);
            intent.setAction(ACTION_CONFIGURE);
            intent.putExtra("size", safeSize);
            if (x != null) intent.putExtra("x", x.intValue());
            if (y != null) intent.putExtra("y", y.intValue());
            app.startService(intent);
            return true;
        } catch (Throwable t) {
            Log.w(TAG, "Failed starting Floating Island Service", t);
            return false;
        }
    }

    public static void syncPlaybackStateIfRunning(
        @NonNull Context context,
        @Nullable String title,
        @Nullable String artist,
        boolean isPlaying,
        @Nullable String accentHex
    ) {
        if (!running) return;
        try {
            Context app = context.getApplicationContext();
            Intent intent = new Intent(app, ReFourXFloatingIslandService.class);
            intent.setAction(ACTION_UPDATE_STATE);
            intent.putExtra("title", title != null ? title : "ReFourX Music");
            intent.putExtra("artist", artist != null ? artist : "Siap diputar");
            intent.putExtra("isPlaying", isPlaying);
            intent.putExtra("accentHex", accentHex != null ? accentHex : "#C4F135");
            app.startService(intent);
        } catch (Throwable ignored) {}
    }

    @Override
    public void onCreate() {
        super.onCreate();
        if (!canDrawOverlays(this)) {
            stopSelf();
            return;
        }
        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        SharedPreferences prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        currentSize = prefs.getString(KEY_SIZE, "compact");
        int savedX = prefs.getInt(KEY_POS_X, dp(16));
        int savedY = prefs.getInt(KEY_POS_Y, dp(52));

        buildOverlayView(savedX, savedY);
        registerScreenOffAutoSleep();
        running = true;
    }

    @Override
    public int onStartCommand(@Nullable Intent intent, int flags, int startId) {
        if (!canDrawOverlays(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (intent != null) {
            String action = intent.getAction();
            if (ACTION_CONFIGURE.equals(action)) {
                String reqSize = intent.getStringExtra("size");
                if (reqSize != null) {
                    currentSize = "standard".equalsIgnoreCase(reqSize) ? "standard" : "compact";
                }
                if (layoutParams != null) {
                    if (intent.hasExtra("x")) layoutParams.x = intent.getIntExtra("x", layoutParams.x);
                    if (intent.hasExtra("y")) layoutParams.y = intent.getIntExtra("y", layoutParams.y);
                }
                applyPillDimensions();
            } else if (ACTION_UPDATE_STATE.equals(action)) {
                currentTitle = intent.getStringExtra("title") != null ? intent.getStringExtra("title") : currentTitle;
                currentArtist = intent.getStringExtra("artist") != null ? intent.getStringExtra("artist") : currentArtist;
                currentPlaying = intent.getBooleanExtra("isPlaying", currentPlaying);
                if (intent.getStringExtra("accentHex") != null) {
                    currentAccentHex = intent.getStringExtra("accentHex");
                }
            }
            updateUiContent();
        }
        return START_NOT_STICKY;
    }

    private void buildOverlayView(int initialX, int initialY) {
        if (windowManager == null) return;

        int overlayType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            : WindowManager.LayoutParams.TYPE_PHONE;

        layoutParams = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        );
        layoutParams.gravity = Gravity.TOP | Gravity.START;
        layoutParams.x = initialX;
        layoutParams.y = initialY;

        pillRoot = new LinearLayout(this);
        pillRoot.setOrientation(LinearLayout.HORIZONTAL);
        pillRoot.setGravity(Gravity.CENTER_VERTICAL);
        pillRoot.setPadding(dp(12), dp(8), dp(10), dp(8));

        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.argb(236, 14, 18, 15));
        bg.setCornerRadius(dp(26));
        bg.setStroke(dp(1), Color.argb(72, 196, 241, 53));
        pillRoot.setBackground(bg);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            pillRoot.setElevation(dp(8));
        }

        dotIndicator = new TextView(this);
        dotIndicator.setText("●");
        dotIndicator.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
        dotIndicator.setTextColor(Color.parseColor("#C4F135"));
        dotIndicator.setPadding(0, 0, dp(8), 0);
        pillRoot.addView(dotIndicator);

        LinearLayout metaCol = new LinearLayout(this);
        metaCol.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams metaLp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        metaCol.setLayoutParams(metaLp);

        titleView = new TextView(this);
        titleView.setText(currentTitle);
        titleView.setTextColor(Color.WHITE);
        titleView.setTypeface(Typeface.DEFAULT_BOLD);
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        titleView.setSingleLine(true);
        titleView.setEllipsize(TextUtils.TruncateAt.END);
        metaCol.addView(titleView);

        artistView = new TextView(this);
        artistView.setText(currentArtist);
        artistView.setTextColor(Color.argb(185, 255, 255, 255));
        artistView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
        artistView.setSingleLine(true);
        artistView.setEllipsize(TextUtils.TruncateAt.END);
        metaCol.addView(artistView);

        pillRoot.addView(metaCol);

        playPauseBtn = createPillButton("▶", v -> dispatchTransport(TaktPlaybackService.ACTION_WIDGET_PLAY_PAUSE));
        nextBtn = createPillButton("⏭", v -> dispatchTransport(TaktPlaybackService.ACTION_WIDGET_NEXT));

        pillRoot.addView(playPauseBtn);
        pillRoot.addView(nextBtn);

        attachDragAndTapHandler(pillRoot);
        applyPillDimensions();

        try {
            windowManager.addView(pillRoot, layoutParams);
        } catch (Throwable t) {
            Log.e(TAG, "Failed attaching Floating Island overlay window", t);
            stopSelf();
        }
    }

    private TextView createPillButton(String label, View.OnClickListener onClick) {
        TextView btn = new TextView(this);
        btn.setText(label);
        btn.setTextColor(Color.WHITE);
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        btn.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(30), dp(30));
        lp.leftMargin = dp(4);
        btn.setLayoutParams(lp);
        GradientDrawable btnBg = new GradientDrawable();
        btnBg.setColor(Color.argb(40, 255, 255, 255));
        btnBg.setCornerRadius(dp(15));
        btn.setBackground(btnBg);
        btn.setOnClickListener(onClick);
        return btn;
    }

    private void attachDragAndTapHandler(View root) {
        root.setOnTouchListener(new View.OnTouchListener() {
            private int startX;
            private int startY;
            private float touchX;
            private float touchY;
            private boolean dragged;

            @Override
            public boolean onTouch(View v, MotionEvent event) {
                if (layoutParams == null || windowManager == null) return false;
                switch (event.getAction()) {
                    case MotionEvent.ACTION_DOWN:
                        startX = layoutParams.x;
                        startY = layoutParams.y;
                        touchX = event.getRawX();
                        touchY = event.getRawY();
                        dragged = false;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        int dx = Math.round(event.getRawX() - touchX);
                        int dy = Math.round(event.getRawY() - touchY);
                        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
                            dragged = true;
                        }
                        layoutParams.x = Math.max(0, startX + dx);
                        layoutParams.y = Math.max(0, startY + dy);
                        try {
                            windowManager.updateViewLayout(pillRoot, layoutParams);
                        } catch (Throwable ignored) {}
                        return true;
                    case MotionEvent.ACTION_UP:
                        if (dragged) {
                            getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                                .edit()
                                .putInt(KEY_POS_X, layoutParams.x)
                                .putInt(KEY_POS_Y, layoutParams.y)
                                .apply();
                        } else {
                            openMainActivity();
                        }
                        return true;
                    default:
                        return false;
                }
            }
        });
    }

    private void applyPillDimensions() {
        if (pillRoot == null || layoutParams == null || windowManager == null) return;
        boolean standard = "standard".equalsIgnoreCase(currentSize);
        layoutParams.width = dp(standard ? 258 : 204);
        if (artistView != null) {
            artistView.setVisibility(standard ? View.VISIBLE : View.GONE);
        }
        try {
            if (pillRoot.isAttachedToWindow()) {
                windowManager.updateViewLayout(pillRoot, layoutParams);
            }
        } catch (Throwable ignored) {}
    }

    private void updateUiContent() {
        mainHandler.post(() -> {
            if (titleView != null) titleView.setText(currentTitle);
            if (artistView != null) artistView.setText(currentArtist);
            if (playPauseBtn != null) playPauseBtn.setText(currentPlaying ? "⏸" : "▶");
            if (dotIndicator != null) {
                try {
                    dotIndicator.setTextColor(Color.parseColor(currentAccentHex));
                } catch (Throwable ignored) {
                    dotIndicator.setTextColor(Color.parseColor("#C4F135"));
                }
                dotIndicator.setAlpha(currentPlaying ? 1.0f : 0.45f);
            }
        });
    }

    private void dispatchTransport(String action) {
        try {
            Intent intent = new Intent(this, TaktPlaybackService.class);
            intent.setAction(action);
            startService(intent);
        } catch (Throwable t) {
            Log.w(TAG, "Overlay transport dispatch failed: " + action, t);
        }
    }

    private void openMainActivity() {
        try {
            Intent open = new Intent(this, MainActivity.class);
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            startActivity(open);
        } catch (Throwable ignored) {}
    }

    private void registerScreenOffAutoSleep() {
        if (screenReceiverRegistered) return;
        try {
            IntentFilter filter = new IntentFilter();
            filter.addAction(Intent.ACTION_SCREEN_OFF);
            filter.addAction(Intent.ACTION_SCREEN_ON);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(screenReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(screenReceiver, filter);
            }
            screenReceiverRegistered = true;
        } catch (Throwable t) {
            Log.w(TAG, "Failed registering Floating Island screen-off auto-sleep receiver", t);
        }
    }

    private int dp(int value) {
        DisplayMetrics dm = getResources().getDisplayMetrics();
        return Math.round(value * dm.density);
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        running = false;
        if (screenReceiverRegistered) {
            try {
                unregisterReceiver(screenReceiver);
            } catch (Throwable ignored) {}
            screenReceiverRegistered = false;
        }
        if (windowManager != null && pillRoot != null) {
            try {
                windowManager.removeView(pillRoot);
            } catch (Throwable ignored) {}
            pillRoot = null;
        }
        super.onDestroy();
    }
}
