package __TAKT_PACKAGE__;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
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
import android.view.WindowManager;
import android.content.res.ColorStateList;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;
import java.util.Locale;

/**
 * Opt-in Android lockscreen synced-lyrics Activity for ReFourX.
 * Displays album cover, clean title & artist, 3 synced lyric lines (prev dim, active bold bright, next dim),
 * progress bar, Prev / Play-Pause / Next controls, and quick close button when screen turns on during playback.
 */
public class ReFourXLockscreenLyricsActivity extends Activity {

    private static final int BG_OBSIDIAN = Color.parseColor("#0B0F0C");
    private static final int SURFACE_CARD = Color.parseColor("#141915");
    private static final int TEXT_PRIMARY = Color.parseColor("#F4F7F4");
    private static final int TEXT_SECONDARY = Color.parseColor("#9BA89E");
    private static final int TEXT_DIM = Color.parseColor("#6B7280");
    private static final int ACCENT_LIME = Color.parseColor("#C4F135");

    private ImageView artworkView;
    private TextView titleView;
    private TextView artistView;
    private TextView prevLyricView;
    private TextView activeLyricView;
    private TextView nextLyricView;
    private SeekBar seekBar;
    private TextView elapsedTimeView;
    private TextView totalTimeView;
    private TextView playPauseBtn;
    private boolean userScrubbing = false;

    private final Handler uiHandler = new Handler(Looper.getMainLooper());
    private boolean receiverRegistered = false;

    private final BroadcastReceiver lyricUpdateReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            refreshFromService();
        }
    };

    private final Runnable progressTicker = new Runnable() {
        @Override
        public void run() {
            updateProgressOnly();
            uiHandler.postDelayed(this, 1000L);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(false);
        } else {
            //noinspection deprecation
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED);
        }
        getWindow().setStatusBarColor(BG_OBSIDIAN);
        getWindow().setNavigationBarColor(BG_OBSIDIAN);

        setContentView(buildContentView());
        refreshFromService();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (!receiverRegistered) {
            IntentFilter filter = new IntentFilter(TaktPlaybackService.ACTION_LOCKSCREEN_LYRICS_UPDATE);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(lyricUpdateReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(lyricUpdateReceiver, filter);
            }
            receiverRegistered = true;
        }
        refreshFromService();
        uiHandler.removeCallbacks(progressTicker);
        uiHandler.post(progressTicker);
    }

    @Override
    protected void onPause() {
        super.onPause();
        uiHandler.removeCallbacks(progressTicker);
        if (receiverRegistered) {
            try {
                unregisterReceiver(lyricUpdateReceiver);
            } catch (Throwable ignored) {}
            receiverRegistered = false;
        }
    }

    private View buildContentView() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(BG_OBSIDIAN);
        root.setPadding(dp(24), dp(40), dp(24), dp(36));
        root.setGravity(Gravity.CENTER_HORIZONTAL);

        // Top bar: brand label + quick close button
        LinearLayout topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams topLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        topBar.setLayoutParams(topLp);

        TextView brandLabel = new TextView(this);
        brandLabel.setText("REFOURX · LAYAR KUNCI");
        brandLabel.setTextColor(ACCENT_LIME);
        brandLabel.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f);
        brandLabel.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        LinearLayout.LayoutParams brandLp = new LinearLayout.LayoutParams(
            0,
            LinearLayout.LayoutParams.WRAP_CONTENT,
            1f
        );
        brandLabel.setLayoutParams(brandLp);
        topBar.addView(brandLabel);

        TextView closeBtn = new TextView(this);
        closeBtn.setText("✕");
        closeBtn.setTextColor(TEXT_PRIMARY);
        closeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f);
        closeBtn.setGravity(Gravity.CENTER);
        closeBtn.setBackground(makeCircleBg(SURFACE_CARD));
        LinearLayout.LayoutParams closeLp = new LinearLayout.LayoutParams(dp(40), dp(40));
        closeBtn.setLayoutParams(closeLp);
        closeBtn.setContentDescription("Tutup layar lirik");
        closeBtn.setOnClickListener(v -> finish());
        topBar.addView(closeBtn);
        root.addView(topBar);

        // Album cover card
        artworkView = new ImageView(this);
        artworkView.setScaleType(ImageView.ScaleType.CENTER_CROP);
        artworkView.setBackground(makeRoundedBg(SURFACE_CARD, dp(20)));
        artworkView.setClipToOutline(true);
        LinearLayout.LayoutParams artLp = new LinearLayout.LayoutParams(dp(144), dp(144));
        artLp.topMargin = dp(24);
        artworkView.setLayoutParams(artLp);
        root.addView(artworkView);

        // Title & Artist
        titleView = new TextView(this);
        titleView.setTextColor(TEXT_PRIMARY);
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f);
        titleView.setTypeface(Typeface.DEFAULT_BOLD);
        titleView.setGravity(Gravity.CENTER);
        titleView.setMaxLines(2);
        titleView.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        titleLp.topMargin = dp(18);
        titleView.setLayoutParams(titleLp);
        root.addView(titleView);

        artistView = new TextView(this);
        artistView.setTextColor(TEXT_SECONDARY);
        artistView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f);
        artistView.setGravity(Gravity.CENTER);
        artistView.setSingleLine(true);
        artistView.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams artistLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        artistLp.topMargin = dp(4);
        artistView.setLayoutParams(artistLp);
        root.addView(artistView);

        // 3 Synced Lyric Lines stage (prev dim, active bright/large, next dim)
        LinearLayout lyricsStage = new LinearLayout(this);
        lyricsStage.setOrientation(LinearLayout.VERTICAL);
        lyricsStage.setGravity(Gravity.CENTER);
        lyricsStage.setBackground(makeRoundedBg(SURFACE_CARD, dp(20)));
        lyricsStage.setPadding(dp(20), dp(22), dp(20), dp(22));
        LinearLayout.LayoutParams stageLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            0,
            1f
        );
        stageLp.topMargin = dp(22);
        stageLp.bottomMargin = dp(22);
        lyricsStage.setLayoutParams(stageLp);

        prevLyricView = createLyricTextView(14f, TEXT_DIM, false);
        activeLyricView = createLyricTextView(21f, ACCENT_LIME, true);
        nextLyricView = createLyricTextView(14f, TEXT_DIM, false);

        LinearLayout.LayoutParams activeLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        activeLp.topMargin = dp(12);
        activeLp.bottomMargin = dp(12);
        activeLyricView.setLayoutParams(activeLp);

        lyricsStage.addView(prevLyricView);
        lyricsStage.addView(activeLyricView);
        lyricsStage.addView(nextLyricView);
        root.addView(lyricsStage);

        // Interactive SeekBar + elapsed/total timestamps
        seekBar = new SeekBar(this);
        seekBar.setMax(1000);
        seekBar.setProgress(0);
        seekBar.setProgressTintList(ColorStateList.valueOf(ACCENT_LIME));
        seekBar.setThumbTintList(ColorStateList.valueOf(ACCENT_LIME));
        seekBar.setProgressBackgroundTintList(ColorStateList.valueOf(Color.parseColor("#2A312C")));
        LinearLayout.LayoutParams progLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        progLp.bottomMargin = dp(4);
        seekBar.setLayoutParams(progLp);
        seekBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar bar, int progress, boolean fromUser) {
                if (!fromUser) return;
                TaktPlaybackService svc = TaktPlaybackService.instance;
                long dur = svc != null ? svc.getDurationMs() : 0L;
                if (dur > 0L) {
                    elapsedTimeView.setText(formatDurationMs((dur * progress) / 1000L));
                }
            }

            @Override
            public void onStartTrackingTouch(SeekBar bar) {
                userScrubbing = true;
            }

            @Override
            public void onStopTrackingTouch(SeekBar bar) {
                userScrubbing = false;
                TaktPlaybackService svc = TaktPlaybackService.instance;
                if (svc != null) {
                    long dur = svc.getDurationMs();
                    if (dur > 0L) {
                        svc.seekToPositionMs((dur * bar.getProgress()) / 1000L);
                    }
                }
            }
        });
        root.addView(seekBar);

        LinearLayout timeRow = new LinearLayout(this);
        timeRow.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams timeRowLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        timeRowLp.bottomMargin = dp(18);
        timeRow.setLayoutParams(timeRowLp);

        elapsedTimeView = new TextView(this);
        elapsedTimeView.setText("0:00");
        elapsedTimeView.setTextColor(TEXT_SECONDARY);
        elapsedTimeView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f);
        elapsedTimeView.setTypeface(Typeface.MONOSPACE);
        elapsedTimeView.setLayoutParams(new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));

        totalTimeView = new TextView(this);
        totalTimeView.setText("0:00");
        totalTimeView.setTextColor(TEXT_DIM);
        totalTimeView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f);
        totalTimeView.setTypeface(Typeface.MONOSPACE);
        totalTimeView.setGravity(Gravity.END);
        totalTimeView.setLayoutParams(new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));

        timeRow.addView(elapsedTimeView);
        timeRow.addView(totalTimeView);
        root.addView(timeRow);

        // Full Transport controls (-10s / Prev / Play-Pause / Next / +10s)
        LinearLayout controls = new LinearLayout(this);
        controls.setOrientation(LinearLayout.HORIZONTAL);
        controls.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams controlsLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        controls.setLayoutParams(controlsLp);

        TextView rwBtn = createControlButton("-10", dp(42), SURFACE_CARD, TEXT_SECONDARY);
        rwBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
        rwBtn.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        rwBtn.setContentDescription("Mundur 10 detik");
        rwBtn.setOnClickListener(v -> seekDeltaMs(-10_000L));

        TextView prevBtn = createControlButton("⏮", dp(50), SURFACE_CARD, TEXT_PRIMARY);
        prevBtn.setContentDescription("Lagu sebelumnya");
        LinearLayout.LayoutParams prevLp = new LinearLayout.LayoutParams(dp(50), dp(50));
        prevLp.leftMargin = dp(12);
        prevBtn.setLayoutParams(prevLp);
        prevBtn.setOnClickListener(v -> sendTransport("PREV"));

        playPauseBtn = createControlButton("⏸", dp(64), ACCENT_LIME, BG_OBSIDIAN);
        playPauseBtn.setContentDescription("Putar atau jeda");
        LinearLayout.LayoutParams ppLp = new LinearLayout.LayoutParams(dp(64), dp(64));
        ppLp.leftMargin = dp(16);
        ppLp.rightMargin = dp(16);
        playPauseBtn.setLayoutParams(ppLp);
        playPauseBtn.setOnClickListener(v -> {
            TaktPlaybackService svc = TaktPlaybackService.instance;
            if (svc != null) {
                svc.executeVoiceTransport(svc.isCurrentlyPlaying() ? "PAUSE" : "PLAY");
                uiHandler.postDelayed(this::refreshFromService, 120L);
            }
        });

        TextView nextBtn = createControlButton("⏭", dp(50), SURFACE_CARD, TEXT_PRIMARY);
        nextBtn.setContentDescription("Lagu berikutnya");
        LinearLayout.LayoutParams nextLp = new LinearLayout.LayoutParams(dp(50), dp(50));
        nextLp.rightMargin = dp(12);
        nextBtn.setLayoutParams(nextLp);
        nextBtn.setOnClickListener(v -> sendTransport("NEXT"));

        TextView ffBtn = createControlButton("+10", dp(42), SURFACE_CARD, TEXT_SECONDARY);
        ffBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
        ffBtn.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        ffBtn.setContentDescription("Maju 10 detik");
        ffBtn.setOnClickListener(v -> seekDeltaMs(10_000L));

        controls.addView(rwBtn);
        controls.addView(prevBtn);
        controls.addView(playPauseBtn);
        controls.addView(nextBtn);
        controls.addView(ffBtn);
        root.addView(controls);

        return root;
    }

    private TextView createLyricTextView(float sp, int color, boolean bold) {
        TextView tv = new TextView(this);
        tv.setTextColor(color);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        tv.setTypeface(Typeface.DEFAULT, bold ? Typeface.BOLD : Typeface.NORMAL);
        tv.setGravity(Gravity.CENTER);
        tv.setMaxLines(2);
        tv.setEllipsize(TextUtils.TruncateAt.END);
        tv.setLayoutParams(new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ));
        return tv;
    }

    private TextView createControlButton(String glyph, int sizePx, int bgColor, int fgColor) {
        TextView btn = new TextView(this);
        btn.setText(glyph);
        btn.setTextColor(fgColor);
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f);
        btn.setGravity(Gravity.CENTER);
        btn.setBackground(makeCircleBg(bgColor));
        btn.setLayoutParams(new LinearLayout.LayoutParams(sizePx, sizePx));
        return btn;
    }

    private void sendTransport(String cmd) {
        TaktPlaybackService svc = TaktPlaybackService.instance;
        if (svc != null) {
            svc.executeVoiceTransport(cmd);
            uiHandler.postDelayed(this::refreshFromService, 150L);
        }
    }

    private void seekDeltaMs(long deltaMs) {
        TaktPlaybackService svc = TaktPlaybackService.instance;
        if (svc != null) {
            svc.seekByDeltaMs(deltaMs);
            uiHandler.postDelayed(this::updateProgressOnly, 120L);
        }
    }

    private void refreshFromService() {
        TaktPlaybackService svc = TaktPlaybackService.instance;
        if (svc == null) {
            titleView.setText("ReFourX Music");
            artistView.setText("Siap diputar");
            prevLyricView.setText("");
            activeLyricView.setText("♪ Menunggu lirik sinkron…");
            nextLyricView.setText("");
            playPauseBtn.setText("▶");
            return;
        }

        titleView.setText(svc.getCurrentTrackTitleForLockscreen());
        artistView.setText(svc.getCurrentTrackArtistForLockscreen());
        playPauseBtn.setText(svc.isCurrentlyPlaying() ? "⏸" : "▶");

        String prev = svc.getCurrentLockscreenPrevLyric();
        String active = svc.getCurrentLockscreenActiveLyric();
        String next = svc.getCurrentLockscreenNextLyric();

        prevLyricView.setText(prev != null ? prev : "");
        activeLyricView.setText(
            active != null && !active.isEmpty() ? ("♪ " + active) : "♪ Instrumental · Nikmati musiknya"
        );
        nextLyricView.setText(next != null ? next : "");

        byte[] artBytes = svc.getCurrentArtworkBytesForLockscreen();
        if (artBytes != null && artBytes.length > 0) {
            Bitmap bmp = BitmapFactory.decodeByteArray(artBytes, 0, artBytes.length);
            if (bmp != null) {
                artworkView.setImageBitmap(bmp);
            }
        }

        updateProgressOnly();
    }

    private void updateProgressOnly() {
        TaktPlaybackService svc = TaktPlaybackService.instance;
        if (svc == null || userScrubbing) return;
        long dur = svc.getDurationMs();
        long pos = svc.getCurrentPositionMs();
        elapsedTimeView.setText(formatDurationMs(pos));
        totalTimeView.setText(formatDurationMs(dur));
        if (dur > 0) {
            int pct = (int) Math.max(0L, Math.min(1000L, (pos * 1000L) / dur));
            seekBar.setProgress(pct);
        } else {
            seekBar.setProgress(0);
        }
    }

    private static String formatDurationMs(long ms) {
        long totalSec = Math.max(0L, ms / 1000L);
        long mins = totalSec / 60L;
        long secs = totalSec % 60L;
        return String.format(Locale.US, "%d:%02d", mins, secs);
    }

    private GradientDrawable makeCircleBg(int color) {
        GradientDrawable d = new GradientDrawable();
        d.setShape(GradientDrawable.OVAL);
        d.setColor(color);
        return d;
    }

    private GradientDrawable makeRoundedBg(int color, float radiusPx) {
        GradientDrawable d = new GradientDrawable();
        d.setShape(GradientDrawable.RECTANGLE);
        d.setCornerRadius(radiusPx);
        d.setColor(color);
        return d;
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value,
            getResources().getDisplayMetrics()
        ));
    }
}
