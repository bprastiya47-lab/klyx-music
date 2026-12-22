package __TAKT_PACKAGE__;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewOutlineProvider;
import android.view.WindowManager;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;
import androidx.media3.common.Player;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.Locale;

/**
 * ReFourX v15.6 Flagship Lockscreen Synced Lyrics & Full Media Player Activity.
 * Renders a crisp Obsidian (#0B0F0C) x Electric Lime (#C4F135) lockscreen experience featuring:
 * - Minimalist live Clock & Date + Open App & Close controls
 * - Rounded HD Album Artwork + Track Title & Artist
 * - 5-line real-time synced lyrics stage (prev2, prev, active, next, next2)
 * - Full media player: interactive SeekBar, Shuffle, Prev, Play/Pause, Next, Repeat, -10s/+10s, and Mic Leo quick trigger.
 */
public class ReFourXLockscreenLyricsActivity extends Activity {
    private static final long PROGRESS_TICK_MS = 400L;

    private TextView clockView;
    private TextView dateView;
    private ImageView artworkView;
    private TextView titleView;
    private TextView artistView;
    private TextView prev2LyricView;
    private TextView prevLyricView;
    private TextView activeLyricView;
    private TextView nextLyricView;
    private TextView next2LyricView;
    private SeekBar seekBar;
    private TextView elapsedView;
    private TextView durationView;
    private TextView shuffleBtn;
    private TextView playPauseBtn;
    private TextView repeatBtn;
    private TextView micLeoBtn;

    private final Handler uiHandler = new Handler(Looper.getMainLooper());
    private boolean userSeeking = false;
    private boolean receiverRegistered = false;
    private byte[] lastArtworkBytes = null;
    private final SimpleDateFormat clockFormat = new SimpleDateFormat("HH:mm", Locale.getDefault());
    private final SimpleDateFormat dateFormat = new SimpleDateFormat("EEE, d MMM", new Locale("id", "ID"));

    private final Runnable progressTicker = new Runnable() {
        @Override
        public void run() {
            if (isFinishing() || isDestroyed()) return;
            refreshClockAndProgress();
            uiHandler.postDelayed(this, PROGRESS_TICK_MS);
        }
    };

    private final BroadcastReceiver updateReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            refreshFromService();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(false);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
        }
        getWindow().setStatusBarColor(Color.parseColor("#0B0F0C"));
        getWindow().setNavigationBarColor(Color.parseColor("#0B0F0C"));

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#0B0F0C"));
        int padH = dp(22);
        int padV = dp(28);
        root.setPadding(padH, padV, padH, dp(24));

        // 1. Top Row: Minimalist Clock & Date + Open App & Close
        LinearLayout topRow = new LinearLayout(this);
        topRow.setOrientation(LinearLayout.HORIZONTAL);
        topRow.setGravity(Gravity.CENTER_VERTICAL);

        LinearLayout clockCol = new LinearLayout(this);
        clockCol.setOrientation(LinearLayout.VERTICAL);
        clockCol.setLayoutParams(new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));

        clockView = new TextView(this);
        clockView.setText("00:00");
        clockView.setTextColor(Color.parseColor("#F4F7F4"));
        clockView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 34);
        clockView.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        clockCol.addView(clockView);

        dateView = new TextView(this);
        dateView.setText("ReFourX · Layar Kunci");
        dateView.setTextColor(Color.parseColor("#8E9690"));
        dateView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        dateView.setPadding(0, dp(2), 0, 0);
        clockCol.addView(dateView);

        topRow.addView(clockCol);

        TextView openAppBtn = buildPillActionButton("Buka App", "#151B16", "#D6DDD8", dp(12), dp(8));
        openAppBtn.setContentDescription("Buka Aplikasi ReFourX");
        openAppBtn.setOnClickListener(v -> openMainApp());
        LinearLayout.LayoutParams openLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        openLp.setMarginEnd(dp(8));
        topRow.addView(openAppBtn, openLp);

        TextView closeBtn = buildPillActionButton("✕", "#151B16", "#A1A8A3", dp(12), dp(8));
        closeBtn.setContentDescription("Tutup layar lirik");
        closeBtn.setOnClickListener(v -> finish());
        topRow.addView(closeBtn);

        root.addView(topRow);

        // 2. Track Header: Rounded HD Artwork + Title & Artist
        LinearLayout headerCard = new LinearLayout(this);
        headerCard.setOrientation(LinearLayout.HORIZONTAL);
        headerCard.setGravity(Gravity.CENTER_VERTICAL);
        GradientDrawable cardBg = new GradientDrawable();
        cardBg.setColor(Color.parseColor("#121713"));
        cardBg.setCornerRadius(dp(20));
        cardBg.setStroke(dp(1), Color.parseColor("#1F2A22"));
        headerCard.setBackground(cardBg);
        headerCard.setPadding(dp(14), dp(14), dp(14), dp(14));
        LinearLayout.LayoutParams headerLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        headerLp.topMargin = dp(18);
        headerCard.setLayoutParams(headerLp);

        artworkView = new ImageView(this);
        artworkView.setScaleType(ImageView.ScaleType.CENTER_CROP);
        GradientDrawable artPlaceholder = new GradientDrawable();
        artPlaceholder.setColor(Color.parseColor("#18201A"));
        artPlaceholder.setCornerRadius(dp(14));
        artworkView.setBackground(artPlaceholder);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            artworkView.setClipToOutline(true);
            artworkView.setOutlineProvider(ViewOutlineProvider.BACKGROUND);
        }
        LinearLayout.LayoutParams artLp = new LinearLayout.LayoutParams(dp(72), dp(72));
        artLp.setMarginEnd(dp(14));
        headerCard.addView(artworkView, artLp);

        LinearLayout metaCol = new LinearLayout(this);
        metaCol.setOrientation(LinearLayout.VERTICAL);
        metaCol.setLayoutParams(new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));

        TextView brandTag = new TextView(this);
        brandTag.setText("REFOURX · LIRIK SINKRON");
        brandTag.setTextColor(Color.parseColor("#C4F135"));
        brandTag.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
        brandTag.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        metaCol.addView(brandTag);

        titleView = new TextView(this);
        titleView.setText("ReFourX Music");
        titleView.setTextColor(Color.parseColor("#F4F7F4"));
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        titleView.setTypeface(Typeface.DEFAULT_BOLD);
        titleView.setMaxLines(1);
        titleView.setEllipsize(TextUtils.TruncateAt.END);
        titleView.setPadding(0, dp(3), 0, 0);
        metaCol.addView(titleView);

        artistView = new TextView(this);
        artistView.setText("ReFourX");
        artistView.setTextColor(Color.parseColor("#A1A8A3"));
        artistView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        artistView.setMaxLines(1);
        artistView.setEllipsize(TextUtils.TruncateAt.END);
        artistView.setPadding(0, dp(2), 0, 0);
        metaCol.addView(artistView);

        headerCard.addView(metaCol);
        root.addView(headerCard);

        // 3. 5-Line Synced Lyrics Stage
        LinearLayout lyricsStage = new LinearLayout(this);
        lyricsStage.setOrientation(LinearLayout.VERTICAL);
        lyricsStage.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams stageLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            0,
            1f
        );
        stageLp.topMargin = dp(12);
        stageLp.bottomMargin = dp(12);
        lyricsStage.setLayoutParams(stageLp);

        prev2LyricView = buildLyricLine(13, "#47524A", false, 1);
        prevLyricView = buildLyricLine(15, "#7A857D", false, 2);
        activeLyricView = buildLyricLine(23, "#C4F135", true, 3);
        nextLyricView = buildLyricLine(15, "#7A857D", false, 2);
        next2LyricView = buildLyricLine(13, "#47524A", false, 1);

        lyricsStage.addView(prev2LyricView);
        lyricsStage.addView(prevLyricView);
        lyricsStage.addView(activeLyricView);
        lyricsStage.addView(nextLyricView);
        lyricsStage.addView(next2LyricView);
        root.addView(lyricsStage);

        // 4. Full Media Player Dock (Interactive SeekBar + Time + Transport + Leo Mic)
        LinearLayout playerDock = new LinearLayout(this);
        playerDock.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable dockBg = new GradientDrawable();
        dockBg.setColor(Color.parseColor("#111612"));
        dockBg.setCornerRadius(dp(22));
        dockBg.setStroke(dp(1), Color.parseColor("#1D2620"));
        playerDock.setBackground(dockBg);
        playerDock.setPadding(dp(16), dp(14), dp(16), dp(16));

        seekBar = new SeekBar(this);
        seekBar.setMax(1000);
        seekBar.setProgress(0);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            seekBar.setProgressTintList(ColorStateList.valueOf(Color.parseColor("#C4F135")));
            seekBar.setThumbTintList(ColorStateList.valueOf(Color.parseColor("#C4F135")));
            seekBar.setProgressBackgroundTintList(ColorStateList.valueOf(Color.parseColor("#2A342D")));
        }
        seekBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar bar, int progress, boolean fromUser) {
                if (!fromUser) return;
                TaktPlaybackService svc = TaktPlaybackService.instance;
                long dur = svc != null ? svc.getDurationMs() : 0L;
                if (dur > 0L) {
                    long targetMs = (dur * progress) / 1000L;
                    elapsedView.setText(formatClockMs(targetMs));
                }
            }

            @Override
            public void onStartTrackingTouch(SeekBar bar) {
                userSeeking = true;
            }

            @Override
            public void onStopTrackingTouch(SeekBar bar) {
                userSeeking = false;
                TaktPlaybackService svc = TaktPlaybackService.instance;
                if (svc != null) {
                    long dur = svc.getDurationMs();
                    if (dur > 0L) {
                        long targetMs = (dur * bar.getProgress()) / 1000L;
                        svc.seekToPositionMs(targetMs);
                    }
                }
            }
        });
        playerDock.addView(seekBar);

        LinearLayout timeRow = new LinearLayout(this);
        timeRow.setOrientation(LinearLayout.HORIZONTAL);
        timeRow.setPadding(dp(6), dp(2), dp(6), dp(12));

        elapsedView = new TextView(this);
        elapsedView.setText("00:00");
        elapsedView.setTextColor(Color.parseColor("#8E9690"));
        elapsedView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        elapsedView.setTypeface(Typeface.MONOSPACE);
        elapsedView.setLayoutParams(new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
        timeRow.addView(elapsedView);

        durationView = new TextView(this);
        durationView.setText("00:00");
        durationView.setTextColor(Color.parseColor("#8E9690"));
        durationView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        durationView.setTypeface(Typeface.MONOSPACE);
        timeRow.addView(durationView);
        playerDock.addView(timeRow);

        // Primary Transport Row: Shuffle | Prev | Play/Pause | Next | Repeat
        LinearLayout controlsRow = new LinearLayout(this);
        controlsRow.setOrientation(LinearLayout.HORIZONTAL);
        controlsRow.setGravity(Gravity.CENTER);

        shuffleBtn = buildControlButton("⇄", false, dp(42), 16);
        shuffleBtn.setContentDescription("Mode acak lagu");
        shuffleBtn.setOnClickListener(v -> dispatchTransport("SHUFFLE"));

        TextView prevBtn = buildControlButton("⏮", false, dp(48), 19);
        prevBtn.setContentDescription("Lagu sebelumnya");
        prevBtn.setOnClickListener(v -> dispatchTransport("PREV"));

        playPauseBtn = buildControlButton("⏸", true, dp(64), 24);
        playPauseBtn.setContentDescription("Putar atau jeda");
        playPauseBtn.setOnClickListener(v -> {
            TaktPlaybackService svc = TaktPlaybackService.instance;
            if (svc != null) {
                svc.executeVoiceTransport(TaktPlaybackService.isPlayingAudio() ? "PAUSE" : "PLAY");
                uiHandler.postDelayed(this::refreshFromService, 180L);
            }
        });

        TextView nextBtn = buildControlButton("⏭", false, dp(48), 19);
        nextBtn.setContentDescription("Lagu berikutnya");
        nextBtn.setOnClickListener(v -> dispatchTransport("NEXT"));

        repeatBtn = buildControlButton("↻", false, dp(42), 16);
        repeatBtn.setContentDescription("Mode ulangi lagu");
        repeatBtn.setOnClickListener(v -> {
            TaktPlaybackService svc = TaktPlaybackService.instance;
            if (svc != null) {
                svc.cycleRepeatMode();
                uiHandler.postDelayed(this::refreshFromService, 140L);
            }
        });

        controlsRow.addView(shuffleBtn, controlLp(dp(42), dp(6)));
        controlsRow.addView(prevBtn, controlLp(dp(48), dp(8)));
        controlsRow.addView(playPauseBtn, controlLp(dp(64), dp(10)));
        controlsRow.addView(nextBtn, controlLp(dp(48), dp(8)));
        controlsRow.addView(repeatBtn, controlLp(dp(42), dp(6)));
        playerDock.addView(controlsRow);

        // Secondary Row: -10s | Mic Leo Quick Trigger | +10s
        LinearLayout quickRow = new LinearLayout(this);
        quickRow.setOrientation(LinearLayout.HORIZONTAL);
        quickRow.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams quickLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        quickLp.topMargin = dp(12);
        quickRow.setLayoutParams(quickLp);

        TextView rw10Btn = buildPillActionButton("-10d", "#18201A", "#B9C2BC", dp(14), dp(9));
        rw10Btn.setContentDescription("Mundur 10 detik");
        rw10Btn.setOnClickListener(v -> seekRelativeMs(-10_000L));

        micLeoBtn = buildPillActionButton("🎤 Bicara ke Leo", "#1C2914", "#C4F135", dp(18), dp(9));
        micLeoBtn.setContentDescription("Bicara ke Asisten Leo");
        micLeoBtn.setOnClickListener(v -> {
            boolean triggered = ReFourXVoiceService.triggerActiveListening(this, "lockscreen_mic", null);
            micLeoBtn.setText(triggered ? "🎤 Leo Mendengarkan..." : "🎤 Izin Mic Diperlukan");
            uiHandler.postDelayed(() -> {
                if (!isFinishing() && !isDestroyed()) {
                    micLeoBtn.setText("🎤 Bicara ke Leo");
                }
            }, 3500L);
        });

        TextView ff10Btn = buildPillActionButton("+10d", "#18201A", "#B9C2BC", dp(14), dp(9));
        ff10Btn.setContentDescription("Maju 10 detik");
        ff10Btn.setOnClickListener(v -> seekRelativeMs(10_000L));

        LinearLayout.LayoutParams sidePillLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        sidePillLp.setMarginEnd(dp(10));
        quickRow.addView(rw10Btn, sidePillLp);

        LinearLayout.LayoutParams midPillLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        midPillLp.setMarginEnd(dp(10));
        quickRow.addView(micLeoBtn, midPillLp);

        quickRow.addView(ff10Btn);
        playerDock.addView(quickRow);

        root.addView(playerDock);
        setContentView(root);

        try {
            IntentFilter filter = new IntentFilter(TaktPlaybackService.ACTION_LOCKSCREEN_LYRICS_UPDATE);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(updateReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(updateReceiver, filter);
            }
            receiverRegistered = true;
        } catch (Throwable ignored) {}

        refreshFromService();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        refreshFromService();
    }

    @Override
    protected void onResume() {
        super.onResume();
        refreshFromService();
        uiHandler.removeCallbacks(progressTicker);
        uiHandler.post(progressTicker);
    }

    @Override
    protected void onPause() {
        uiHandler.removeCallbacks(progressTicker);
        super.onPause();
    }

    private void openMainApp() {
        try {
            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            startActivity(openIntent);
            finish();
        } catch (Throwable ignored) {}
    }

    private void dispatchTransport(String cmd) {
        TaktPlaybackService svc = TaktPlaybackService.instance;
        if (svc != null) {
            svc.executeVoiceTransport(cmd);
            uiHandler.postDelayed(this::refreshFromService, 180L);
        }
    }

    private void seekRelativeMs(long deltaMs) {
        TaktPlaybackService svc = TaktPlaybackService.instance;
        if (svc != null) {
            svc.seekByDeltaMs(deltaMs);
            uiHandler.postDelayed(this::refreshClockAndProgress, 120L);
        }
    }

    private void refreshClockAndProgress() {
        Date now = new Date();
        clockView.setText(clockFormat.format(now));
        dateView.setText(dateFormat.format(now));

        TaktPlaybackService svc = TaktPlaybackService.instance;
        if (svc == null) return;
        long pos = svc.getCurrentPositionMs();
        long dur = svc.getDurationMs();
        if (!userSeeking) {
            elapsedView.setText(formatClockMs(pos));
            durationView.setText(formatClockMs(dur));
            int progress = (dur > 0L) ? (int) Math.max(0L, Math.min(1000L, (pos * 1000L) / dur)) : 0;
            seekBar.setProgress(progress);
        }
        playPauseBtn.setText(TaktPlaybackService.isPlayingAudio() ? "⏸" : "▶");
    }

    private void refreshFromService() {
        TaktPlaybackService svc = TaktPlaybackService.instance;
        if (svc == null) {
            activeLyricView.setText("Lagu belum diputar");
            prev2LyricView.setText("");
            prevLyricView.setText("");
            nextLyricView.setText("");
            next2LyricView.setText("");
            refreshClockAndProgress();
            return;
        }
        titleView.setText(svc.getCurrentTrackTitleForLockscreen());
        artistView.setText(svc.getCurrentTrackArtistForLockscreen());

        String prev2 = svc.getCurrentLockscreenPrev2Lyric();
        String prev = svc.getCurrentLockscreenPrevLyric();
        String active = svc.getCurrentLockscreenActiveLyric();
        String next = svc.getCurrentLockscreenNextLyric();
        String next2 = svc.getCurrentLockscreenNext2Lyric();
        String lyricStatus = svc.getCurrentLockscreenLyricStatus();

        prev2LyricView.setText(prev2 != null ? prev2 : "");
        prevLyricView.setText(prev != null ? prev : "");
        if (active != null && !active.isEmpty()) {
            activeLyricView.setText(active);
            activeLyricView.setTextColor(Color.parseColor("#C4F135"));
        } else if ("loading".equals(lyricStatus)) {
            activeLyricView.setText("Memuat lirik sinkron...");
            activeLyricView.setTextColor(Color.parseColor("#A1A8A3"));
        } else {
            activeLyricView.setText("♪ Instrumental · Nikmati musiknya");
            activeLyricView.setTextColor(Color.parseColor("#B5C2B8"));
        }
        nextLyricView.setText(next != null ? next : "");
        next2LyricView.setText(next2 != null ? next2 : "");

        boolean shuffleOn = svc.isShuffleEnabled();
        shuffleBtn.setTextColor(Color.parseColor(shuffleOn ? "#C4F135" : "#8E9690"));

        int repeatMode = svc.getRepeatMode();
        if (repeatMode == Player.REPEAT_MODE_ONE) {
            repeatBtn.setText("↻1");
            repeatBtn.setTextColor(Color.parseColor("#C4F135"));
        } else if (repeatMode == Player.REPEAT_MODE_ALL) {
            repeatBtn.setText("↻");
            repeatBtn.setTextColor(Color.parseColor("#C4F135"));
        } else {
            repeatBtn.setText("↻");
            repeatBtn.setTextColor(Color.parseColor("#8E9690"));
        }

        byte[] artBytes = svc.getCurrentArtworkBytesForLockscreen();
        if (artBytes != null && artBytes.length > 0 && !Arrays.equals(artBytes, lastArtworkBytes)) {
            lastArtworkBytes = artBytes;
            try {
                Bitmap bmp = BitmapFactory.decodeByteArray(artBytes, 0, artBytes.length);
                if (bmp != null) {
                    artworkView.setImageBitmap(bmp);
                }
            } catch (Throwable ignored) {}
        }
        refreshClockAndProgress();
    }

    private TextView buildLyricLine(int sp, String colorHex, boolean bold, int maxLines) {
        TextView tv = new TextView(this);
        tv.setGravity(Gravity.CENTER);
        tv.setTextColor(Color.parseColor(colorHex));
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        tv.setMaxLines(maxLines);
        tv.setEllipsize(TextUtils.TruncateAt.END);
        if (bold) {
            tv.setTypeface(Typeface.DEFAULT_BOLD);
            tv.setPadding(dp(4), dp(12), dp(4), dp(12));
        } else {
            tv.setPadding(dp(4), dp(5), dp(4), dp(5));
        }
        return tv;
    }

    private TextView buildPillActionButton(String label, String bgHex, String textHex, int padH, int padV) {
        TextView btn = new TextView(this);
        btn.setText(label);
        btn.setGravity(Gravity.CENTER);
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        btn.setTypeface(Typeface.DEFAULT_BOLD);
        btn.setTextColor(Color.parseColor(textHex));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor(bgHex));
        bg.setCornerRadius(dp(99));
        bg.setStroke(dp(1), Color.parseColor("#243027"));
        btn.setBackground(bg);
        btn.setPadding(padH, padV, padH, padV);
        return btn;
    }

    private TextView buildControlButton(String label, boolean primary, int sizePx, int textSp) {
        TextView btn = new TextView(this);
        btn.setText(label);
        btn.setGravity(Gravity.CENTER);
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, textSp);
        btn.setTypeface(Typeface.DEFAULT_BOLD);
        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        if (primary) {
            bg.setColor(Color.parseColor("#C4F135"));
            btn.setTextColor(Color.parseColor("#0B0F0C"));
        } else {
            bg.setColor(Color.parseColor("#18201A"));
            btn.setTextColor(Color.parseColor("#F4F7F4"));
        }
        btn.setBackground(bg);
        btn.setMinimumWidth(sizePx);
        btn.setMinimumHeight(sizePx);
        return btn;
    }

    private LinearLayout.LayoutParams controlLp(int sizePx, int marginH) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(sizePx, sizePx);
        lp.setMarginStart(marginH);
        lp.setMarginEnd(marginH);
        return lp;
    }

    private static String formatClockMs(long ms) {
        long safeSec = Math.max(0L, ms / 1000L);
        long mins = safeSec / 60L;
        long secs = safeSec % 60L;
        return String.format(Locale.US, "%02d:%02d", mins, secs);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onDestroy() {
        uiHandler.removeCallbacks(progressTicker);
        if (receiverRegistered) {
            try {
                unregisterReceiver(updateReceiver);
            } catch (Throwable ignored) {}
            receiverRegistered = false;
        }
        super.onDestroy();
    }
}
