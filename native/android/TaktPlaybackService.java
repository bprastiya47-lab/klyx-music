package __TAKT_PACKAGE__;

import android.content.Intent;
import android.media.audiofx.BassBoost;
import android.media.audiofx.Equalizer;
import android.media.audiofx.LoudnessEnhancer;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DataSpec;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.HttpDataSource;
import androidx.media3.datasource.ResolvingDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;
import java.io.IOException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Media3 MediaSessionService owning ExoPlayer, audio focus, wake/wifi lock,
 * just-in-time stream resolution, background prefetch, and native 5-band Equalizer.
 */
@OptIn(markerClass = UnstableApi.class)
public class TaktPlaybackService extends MediaSessionService {
    private static final String TAG = "TAKT";
    private static final double[] TAKT_EQ_CENTER_HZ = {60.0, 230.0, 910.0, 3600.0, 14000.0};
    private static final int MAX_RETRIES_PER_TRACK = 2;

    public static volatile TaktPlaybackService instance;

    private ExoPlayer player;
    private MediaSession mediaSession;
    private Equalizer nativeEq;
    private BassBoost nativeBassBoost;
    private LoudnessEnhancer nativeLoudness;
    private float[] lastEqBandsDb = new float[]{0f, 0f, 0f, 0f, 0f};

    private final ExecutorService prefetchExecutor = Executors.newFixedThreadPool(2);
    private final ConcurrentHashMap<String, Integer> retryCounts = new ConcurrentHashMap<>();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;

        DefaultHttpDataSource.Factory httpFactory = new DefaultHttpDataSource.Factory()
            .setUserAgent("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36")
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(10_000)
            .setReadTimeoutMs(15_000);

        DefaultDataSource.Factory baseDataSourceFactory = new DefaultDataSource.Factory(this, httpFactory);

        ResolvingDataSource.Factory resolvingFactory = new ResolvingDataSource.Factory(
            baseDataSourceFactory,
            new ResolvingDataSource.Resolver() {
                @NonNull
                @Override
                public DataSpec resolveDataSpec(@NonNull DataSpec dataSpec) throws IOException {
                    Uri uri = dataSpec.uri;
                    if (!"takt".equals(uri.getScheme())) {
                        return dataSpec;
                    }
                    String videoId = uri.getQueryParameter("v");
                    String quality = uri.getQueryParameter("q");
                    if (videoId == null || videoId.isEmpty()) {
                        throw new IOException("Missing videoId in takt:// URI");
                    }
                    TaktStreamResolver.ResolvedStream resolved =
                        TaktStreamResolver.resolve(videoId, quality, false);
                    return dataSpec.withUri(Uri.parse(resolved.url));
                }
            }
        );

        DefaultMediaSourceFactory mediaSourceFactory =
            new DefaultMediaSourceFactory(this).setDataSourceFactory(resolvingFactory);

        AudioAttributes audioAttributes = new AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .build();

        player = new ExoPlayer.Builder(this)
            .setMediaSourceFactory(mediaSourceFactory)
            .setAudioAttributes(audioAttributes, true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build();

        player.addListener(new Player.Listener() {
            @Override
            public void onAudioSessionIdChanged(int audioSessionId) {
                attachAudioEffects(audioSessionId);
            }

            @Override
            public void onMediaItemTransition(@Nullable MediaItem mediaItem, int reason) {
                schedulePrefetchForUpcoming();
            }

            @Override
            public void onPlayerError(@NonNull PlaybackException error) {
                handlePlaybackError(error);
            }
        });

        int initialSessionId = player.getAudioSessionId();
        if (initialSessionId != C.AUDIO_SESSION_ID_UNSET && initialSessionId != 0) {
            attachAudioEffects(initialSessionId);
        }

        mediaSession = new MediaSession.Builder(this, player).build();
    }

    private void handlePlaybackError(PlaybackException error) {
        MediaItem item = player.getCurrentMediaItem();
        if (item == null || item.localConfiguration == null) return;

        Uri uri = item.localConfiguration.uri;
        boolean isHttpExpired = false;
        Throwable cause = error.getCause();
        if (cause instanceof HttpDataSource.InvalidResponseCodeException) {
            int code = ((HttpDataSource.InvalidResponseCodeException) cause).responseCode;
            isHttpExpired = (code == 403 || code == 410);
        }

        if ("takt".equals(uri.getScheme())) {
            String videoId = uri.getQueryParameter("v");
            if (videoId != null && !videoId.isEmpty()) {
                int attempts = retryCounts.getOrDefault(videoId, 0);
                if (attempts < MAX_RETRIES_PER_TRACK && (isHttpExpired || error.errorCode == PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS)) {
                    retryCounts.put(videoId, attempts + 1);
                    long resumePos = Math.max(0L, player.getCurrentPosition());
                    int idx = player.getCurrentMediaItemIndex();
                    Log.w(TAG, "Stream expired/403 for " + videoId + ", re-resolving (attempt " + (attempts + 1) + ")");
                    TaktStreamResolver.invalidate(videoId);
                    mainHandler.post(() -> {
                        if (player != null) {
                            player.seekTo(idx, resumePos);
                            player.prepare();
                            player.play();
                        }
                    });
                }
            }
        }
    }

    private void schedulePrefetchForUpcoming() {
        if (player == null) return;
        int current = player.getCurrentMediaItemIndex();
        int count = player.getMediaItemCount();
        for (int offset = 1; offset <= 2; offset++) {
            int targetIdx = current + offset;
            if (targetIdx >= 0 && targetIdx < count) {
                MediaItem upcoming = player.getMediaItemAt(targetIdx);
                if (upcoming.localConfiguration != null) {
                    Uri uri = upcoming.localConfiguration.uri;
                    if ("takt".equals(uri.getScheme())) {
                        final String vid = uri.getQueryParameter("v");
                        final String q = uri.getQueryParameter("q");
                        if (vid != null && !vid.isEmpty()) {
                            prefetchExecutor.execute(() -> {
                                try {
                                    TaktStreamResolver.resolve(vid, q, false);
                                } catch (Throwable t) {
                                    Log.w(TAG, "Prefetch skipped for " + vid + ": " + t.getMessage());
                                }
                            });
                        }
                    }
                }
            }
        }
    }

    private synchronized void attachAudioEffects(int audioSessionId) {
        releaseAudioEffects();
        if (audioSessionId == C.AUDIO_SESSION_ID_UNSET || audioSessionId == 0) return;
        try {
            nativeEq = new Equalizer(0, audioSessionId);
            nativeEq.setEnabled(true);
            applyEqBandsInternal(lastEqBandsDb);
        } catch (Throwable t) {
            Log.w(TAG, "Native Equalizer unavailable on this device", t);
            nativeEq = null;
        }
        try {
            nativeBassBoost = new BassBoost(0, audioSessionId);
            nativeBassBoost.setEnabled(false);
        } catch (Throwable t) {
            nativeBassBoost = null;
        }
        try {
            nativeLoudness = new LoudnessEnhancer(audioSessionId);
            nativeLoudness.setEnabled(false);
        } catch (Throwable t) {
            nativeLoudness = null;
        }
    }

    private synchronized void releaseAudioEffects() {
        if (nativeEq != null) {
            try { nativeEq.release(); } catch (Throwable ignored) {}
            nativeEq = null;
        }
        if (nativeBassBoost != null) {
            try { nativeBassBoost.release(); } catch (Throwable ignored) {}
            nativeBassBoost = null;
        }
        if (nativeLoudness != null) {
            try { nativeLoudness.release(); } catch (Throwable ignored) {}
            nativeLoudness = null;
        }
    }

    public synchronized void applyEqBands(float[] fiveBandDb) {
        if (fiveBandDb == null || fiveBandDb.length == 0) return;
        float[] copy = new float[5];
        for (int i = 0; i < 5; i++) {
            copy[i] = i < fiveBandDb.length ? fiveBandDb[i] : 0f;
        }
        lastEqBandsDb = copy;
        applyEqBandsInternal(copy);
    }

    private void applyEqBandsInternal(float[] fiveBandDb) {
        if (nativeEq == null) return;
        try {
            short numBands = nativeEq.getNumberOfBands();
            short[] range = nativeEq.getBandLevelRange();
            short minMb = range[0];
            short maxMb = range[1];
            double[] logSrc = new double[TAKT_EQ_CENTER_HZ.length];
            for (int i = 0; i < TAKT_EQ_CENTER_HZ.length; i++) {
                logSrc[i] = Math.log10(TAKT_EQ_CENTER_HZ[i]);
            }

            for (short b = 0; b < numBands; b++) {
                int centerMilliHz = nativeEq.getCenterFreq(b);
                double hz = Math.max(20.0, centerMilliHz / 1000.0);
                double logTarget = Math.log10(hz);
                double db;
                if (logTarget <= logSrc[0]) {
                    db = fiveBandDb[0];
                } else if (logTarget >= logSrc[logSrc.length - 1]) {
                    db = fiveBandDb[fiveBandDb.length - 1];
                } else {
                    int hi = 1;
                    while (hi < logSrc.length - 1 && logSrc[hi] < logTarget) {
                        hi++;
                    }
                    int lo = hi - 1;
                    double t = (logTarget - logSrc[lo]) / (logSrc[hi] - logSrc[lo]);
                    db = fiveBandDb[lo] + t * (fiveBandDb[hi] - fiveBandDb[lo]);
                }
                int mb = (int) Math.round(db * 100.0);
                short clamped = (short) Math.max(minMb, Math.min(maxMb, mb));
                nativeEq.setBandLevel(b, clamped);
            }
        } catch (Throwable t) {
            Log.w(TAG, "Failed applying EQ bands", t);
        }
    }

    public boolean isCurrentlyPlaying() {
        return player != null && player.isPlaying();
    }

    @Nullable
    @Override
    public MediaSession onGetSession(@NonNull MediaSession.ControllerInfo controllerInfo) {
        return mediaSession;
    }

    @Override
    public void onTaskRemoved(@Nullable Intent rootIntent) {
        // Keep playing when swiped from Recents; only stop service if not actively playing.
        if (player == null || !player.getPlayWhenReady() || player.getMediaItemCount() == 0) {
            stopSelf();
        }
    }

    @Override
    public void onDestroy() {
        releaseAudioEffects();
        prefetchExecutor.shutdownNow();
        if (mediaSession != null) {
            mediaSession.release();
            mediaSession = null;
        }
        if (player != null) {
            player.release();
            player = null;
        }
        instance = null;
        super.onDestroy();
    }
}
