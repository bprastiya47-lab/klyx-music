package __TAKT_PACKAGE__;

import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.audiofx.LoudnessEnhancer;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;
import android.util.LruCache;
import android.view.KeyEvent;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.Timeline;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.database.StandaloneDatabaseProvider;
import androidx.media3.datasource.DataSpec;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.HttpDataSource;
import androidx.media3.datasource.ResolvingDataSource;
import androidx.media3.datasource.cache.CacheDataSource;
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor;
import androidx.media3.datasource.cache.SimpleCache;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy;
import androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy;
import androidx.media3.session.CommandButton;
import androidx.media3.session.DefaultMediaNotificationProvider;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;
import androidx.media3.session.SessionCommand;
import androidx.media3.session.SessionCommands;
import androidx.media3.session.SessionResult;
import com.google.common.collect.ImmutableList;
import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Media3 MediaSessionService owning ExoPlayer, SimpleCache, audio focus, wake/wifi lock,
 * typed error recovery (no STATE_IDLE dead-ends), screen-off Auto-Radio extension,
 * cold-start playback resumption, and native 5-band Equalizer.
 */
@OptIn(markerClass = UnstableApi.class)
public class TaktPlaybackService extends MediaSessionService {
    private static final String TAG = "TAKT";
    private static final long MAX_CACHE_BYTES = OfflineCachePolicy.DEFAULT_MEDIA3_CACHE_LIMIT_BYTES; // 512 MB LRU
    private static final long FAILED_ID_TTL_MS = 60L * 1000L;
    private static final long PERIODIC_SAVE_INTERVAL_MS = 15_000L;
    private static final long PAUSE_FOREGROUND_GRACE_MS = 60_000L;
    private static final long PLAYBACK_LOCK_TIMEOUT_MS = 15L * 60L * 1000L;
    public static final long SNAPSHOT_INTERVAL_SCREEN_ON_MS = 250L;
    public static final long SNAPSHOT_INTERVAL_SCREEN_OFF_MS = 1_000L;

    public static final String ACTION_WIDGET_PREV = "id.my.ohternyatapedia.takt.WIDGET_PREV";
    public static final String ACTION_WIDGET_PLAY_PAUSE = "id.my.ohternyatapedia.takt.WIDGET_PLAY_PAUSE";
    public static final String ACTION_WIDGET_NEXT = "id.my.ohternyatapedia.takt.WIDGET_NEXT";
    public static final String ACTION_PLAY_VOICE_SEARCH = "id.my.ohternyatapedia.takt.PLAY_VOICE_SEARCH";
    public static final String ACTION_LOCKSCREEN_LYRICS_UPDATE =
        "id.my.ohternyatapedia.takt.LOCKSCREEN_LYRICS_UPDATE";
    public static final String CUSTOM_CMD_OPEN_LOCKSCREEN_LYRICS =
        "id.my.ohternyatapedia.takt.OPEN_LOCKSCREEN_LYRICS";
    private static final long NATIVE_LYRIC_TICK_MS = 350L;
    private static final Pattern LRC_TIMESTAMP_PATTERN =
        Pattern.compile("\\[(\\d{1,2}):(\\d{2})(?:[.:](\\d{1,3}))?\\]");
    private static final int LOCKSCREEN_ARTWORK_MAX_DIM = 512;
    private static final int LOCKSCREEN_ARTWORK_MAX_BYTES = 2 * 1024 * 1024;

    public static final class LyricLine {
        public final long timeMs;
        public final String text;

        public LyricLine(long timeMs, String text) {
            this.timeMs = timeMs;
            this.text = text;
        }
    }

    public static volatile TaktPlaybackService instance;
    private static volatile List<TaktStreamResolver.SearchCatalogItem> pendingVoiceSearchItems = null;
    private static volatile boolean screenOff = false;
    private static volatile boolean playbackCurrentlyActive = false;
    private static SimpleCache sharedSimpleCache;

    public static boolean isPlayingAudio() {
        return playbackCurrentlyActive && instance != null;
    }

    public interface ServiceEventListener {
        void onItemFailed(String mediaId, ErrorKind kind, String message);
        void onQueueExtended(List<MediaItem> addedItems);
        void onStateGuard(String fromState, String toState, String reason);
        void onResumedFromStore();
    }

    private static volatile ServiceEventListener serviceEventListener;

    private ExoPlayer player;
    private MediaSession mediaSession;
    private final AudioDspBridge dspBridge = new AudioDspBridge();
    private DeviceAudioMonitor deviceAudioMonitor;

    private final ExecutorService prefetchExecutor = Executors.newFixedThreadPool(3);
    private final ExecutorService radioExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService retryExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService artworkExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService lyricsExecutor = Executors.newSingleThreadExecutor();
    private final LruCache<String, byte[]> artworkBytesCache = new LruCache<>(8);
    private final ConcurrentHashMap<String, List<LyricLine>> syncedLyricsByMediaId = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, String> lyricStatusByMediaId = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, String> originalArtistByMediaId = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, String> originalAlbumByMediaId = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Integer> retryCounts = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Long> failedIds = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Uri> uriRegistry = new ConcurrentHashMap<>();
    private final Set<String> recentlyPlayedVideoIds = Collections.synchronizedSet(new LinkedHashSet<>());
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private volatile boolean autoRadioEnabled = true;
    private volatile boolean explicitStopRequested = false;
    private volatile boolean radioFetchInFlight = false;
    private volatile boolean errorRecoveryInFlight = false;
    private volatile boolean voiceDucked = false;
    private volatile boolean focusDucked = false;
    private volatile float preDuckVolume = 1.0f;
    private AudioManager playbackAudioManager;
    private Object playbackAudioFocusRequest;
    private volatile boolean playbackAudioFocusHeld = false;
    private volatile boolean resumeAfterTransientFocusLoss = false;
    private static final long NATIVE_SLEEP_FADE_MS = 5_000L;
    private volatile long nativeSleepDeadlineElapsedMs = 0L;
    private volatile boolean nativeSleepFadeEnabled = true;
    private volatile float preSleepFadeVolume = 1.0f;
    private volatile boolean sleepFadeActive = false;

    private final Runnable nativeSleepTimerTickTask = new Runnable() {
        @Override
        public void run() {
            if (nativeSleepDeadlineElapsedMs <= 0L || player == null) {
                return;
            }
            long remainingMs = nativeSleepDeadlineElapsedMs - SystemClock.elapsedRealtime();
            if (remainingMs <= 0L) {
                nativeSleepDeadlineElapsedMs = 0L;
                sleepFadeActive = false;
                try {
                    player.pause();
                    player.setVolume(Math.max(0.2f, Math.min(1.0f, preSleepFadeVolume)));
                } catch (Throwable t) {
                    Log.w(TAG, "Native sleep timer pause failed", t);
                }
                return;
            }
            if (nativeSleepFadeEnabled && remainingMs <= NATIVE_SLEEP_FADE_MS) {
                if (!sleepFadeActive) {
                    float cur = player.getVolume();
                    preSleepFadeVolume = cur > 0.2f ? cur : 1.0f;
                    sleepFadeActive = true;
                }
                float ratio = Math.max(0.02f, (float) remainingMs / (float) NATIVE_SLEEP_FADE_MS);
                try {
                    player.setVolume(Math.max(0.02f, preSleepFadeVolume * ratio));
                } catch (Throwable ignored) {}
                mainHandler.postDelayed(this, 250L);
            } else {
                long nextDelay = Math.min(1_000L, Math.max(250L, remainingMs - NATIVE_SLEEP_FADE_MS));
                mainHandler.postDelayed(this, nextDelay);
            }
        }
    };
    private volatile boolean lockscreenLyricsEnabled = true;
    private volatile boolean androidLockscreenOverlayEnabled = false;
    private volatile String currentLockscreenPrev2Lyric = "";
    private volatile String currentLockscreenPrevLyric = "";
    private volatile String currentLockscreenActiveLyric = "";
    private volatile String currentLockscreenNextLyric = "";
    private volatile String currentLockscreenNext2Lyric = "";
    private volatile String currentLockscreenLyricStatus = "loading";
    private volatile List<LyricLine> activeSyncedLyrics = Collections.emptyList();
    private volatile String activeSyncedLyricsMediaId = "";
    private volatile String lastAppliedLockscreenLyricKey = "";
    private volatile boolean pendingLyricSyncWhileScreenOff = false;
    private int consecutiveFailures = 0;
    private String lastActiveMediaId = null;

    private final Runnable nativeLyricTickerTask = new Runnable() {
        @Override
        public void run() {
            if (screenOff || player == null || !player.isPlaying()) {
                return;
            }
            List<LyricLine> lines = activeSyncedLyrics;
            if (lines == null || lines.isEmpty()) {
                return;
            }
            syncNativeLyricLinesForPosition(player.getCurrentPosition());
            mainHandler.postDelayed(this, NATIVE_LYRIC_TICK_MS);
        }
    };

    private PowerManager.WakeLock playbackWakeLock;
    private WifiManager.WifiLock playbackWifiLock;
    private boolean screenReceiverRegistered = false;

    private final BroadcastReceiver screenStateReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || intent.getAction() == null) return;
            if (Intent.ACTION_SCREEN_OFF.equals(intent.getAction())) {
                screenOff = true;
                mainHandler.removeCallbacks(nativeLyricTickerTask);
            } else if (Intent.ACTION_SCREEN_ON.equals(intent.getAction())) {
                screenOff = false;
                boolean hadPendingSync = pendingLyricSyncWhileScreenOff;
                pendingLyricSyncWhileScreenOff = false;
                if (hadPendingSync || (player != null && player.getCurrentMediaItem() != null)) {
                    if (hadPendingSync) {
                        lastAppliedLockscreenLyricKey = "";
                    }
                    mainHandler.post(() -> {
                        if (player != null && !activeSyncedLyrics.isEmpty()) {
                            syncNativeLyricLinesForPosition(player.getCurrentPosition());
                        }
                        applyLockscreenLyricToActiveItem();
                        broadcastLockscreenLyricsUpdate();
                        scheduleNativeLyricTickerIfNeeded();
                    });
                }
                if (androidLockscreenOverlayEnabled && player != null && player.isPlaying()) {
                    maybeLaunchLockscreenLyricsActivity();
                }
            }
        }
    };

    private boolean isPhoneCallAudioMode() {
        if (playbackAudioManager == null) return false;
        try {
            int mode = playbackAudioManager.getMode();
            return mode == AudioManager.MODE_IN_CALL
                || mode == AudioManager.MODE_RINGTONE
                || mode == AudioManager.MODE_IN_COMMUNICATION;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private void applyEffectivePlayerVolume() {
        if (player == null) return;
        try {
            if (voiceDucked) {
                player.setVolume(Math.min(preDuckVolume, 0.15f));
            } else if (focusDucked) {
                player.setVolume(Math.min(preDuckVolume, 0.22f));
            } else {
                player.setVolume(Math.max(0.2f, Math.min(1.0f, preDuckVolume)));
            }
        } catch (Throwable t) {
            Log.w(TAG, "Failed applying effective ExoPlayer volume", t);
        }
    }

    private final AudioManager.OnAudioFocusChangeListener playbackFocusChangeListener = focusChange ->
        mainHandler.post(() -> {
            if (player == null) return;
            switch (focusChange) {
                case AudioManager.AUDIOFOCUS_GAIN:
                    playbackAudioFocusHeld = true;
                    focusDucked = false;
                    applyEffectivePlayerVolume();
                    if (resumeAfterTransientFocusLoss && !explicitStopRequested && player.getMediaItemCount() > 0) {
                        resumeAfterTransientFocusLoss = false;
                        player.play();
                    }
                    break;
                case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK:
                    // Ignore transient ducking from our own passive Leo standby wake-word probe
                    if (ReFourXVoiceService.isStandbyProbeInProgress() && !isPhoneCallAudioMode()) {
                        return;
                    }
                    if (!voiceDucked && !focusDucked) {
                        float current = player.getVolume();
                        if (current > 0.2f) preDuckVolume = current;
                    }
                    focusDucked = true;
                    applyEffectivePlayerVolume();
                    break;
                case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT:
                    // Phone calls always pause playback cleanly
                    if (isPhoneCallAudioMode()) {
                        if (player.getPlayWhenReady()) {
                            resumeAfterTransientFocusLoss = true;
                            player.pause();
                        }
                        return;
                    }
                    // NEVER stop music during Leo's passive wake-word standby probe (no wake-word heard yet)
                    if (ReFourXVoiceService.isStandbyProbeInProgress()) {
                        Log.d(TAG, "Ignoring transient focus loss from passive Leo standby probe");
                        return;
                    }
                    // When Leo is actively listening (wake-word heard) or speaking TTS, duck softly instead of pausing
                    if (ReFourXVoiceService.isCurrentlyListening()
                        || ReFourXVoiceService.isTtsSpeakingNow()
                        || TaktPlayerPlugin.isNativeTtsSpeakingNow()) {
                        setVoiceDucking(true);
                        return;
                    }
                    if (player.getPlayWhenReady()) {
                        resumeAfterTransientFocusLoss = true;
                        player.pause();
                    }
                    break;
                case AudioManager.AUDIOFOCUS_LOSS:
                    if (ReFourXVoiceService.isStandbyProbeInProgress() && !isPhoneCallAudioMode()) {
                        return;
                    }
                    resumeAfterTransientFocusLoss = false;
                    playbackAudioFocusHeld = false;
                    focusDucked = false;
                    if (player.getPlayWhenReady()) {
                        player.pause();
                    }
                    break;
                default:
                    break;
            }
        });

    private void requestPlaybackAudioFocus() {
        if (playbackAudioManager == null) {
            playbackAudioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        }
        if (playbackAudioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (!(playbackAudioFocusRequest instanceof AudioFocusRequest)) {
                    android.media.AudioAttributes focusAttrs = new android.media.AudioAttributes.Builder()
                        .setUsage(android.media.AudioAttributes.USAGE_MEDIA)
                        .setContentType(android.media.AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build();
                    playbackAudioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                        .setAudioAttributes(focusAttrs)
                        .setAcceptsDelayedFocusGain(true)
                        .setOnAudioFocusChangeListener(playbackFocusChangeListener)
                        .build();
                }
                int res = playbackAudioManager.requestAudioFocus((AudioFocusRequest) playbackAudioFocusRequest);
                playbackAudioFocusHeld = (res == AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
            } else {
                int res = playbackAudioManager.requestAudioFocus(
                    playbackFocusChangeListener,
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN
                );
                playbackAudioFocusHeld = (res == AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
            }
        } catch (Throwable t) {
            Log.w(TAG, "requestPlaybackAudioFocus skipped", t);
        }
    }

    private void abandonPlaybackAudioFocus() {
        if (playbackAudioManager == null || !playbackAudioFocusHeld) return;
        playbackAudioFocusHeld = false;
        resumeAfterTransientFocusLoss = false;
        focusDucked = false;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && playbackAudioFocusRequest instanceof AudioFocusRequest) {
                playbackAudioManager.abandonAudioFocusRequest((AudioFocusRequest) playbackAudioFocusRequest);
            } else {
                playbackAudioManager.abandonAudioFocus(playbackFocusChangeListener);
            }
        } catch (Throwable t) {
            Log.w(TAG, "abandonPlaybackAudioFocus skipped", t);
        }
    }

    private final Runnable detachForegroundAfterPauseTask = () -> {
        if (player != null && !player.isPlaying()) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    stopForeground(STOP_FOREGROUND_DETACH);
                } else {
                    stopForeground(false);
                }
            } catch (Throwable t) {
                Log.w(TAG, "Deferred stopForeground(DETACH) skipped", t);
            }
            playbackCurrentlyActive = false;
            if (!resumeAfterTransientFocusLoss) {
                abandonPlaybackAudioFocus();
            }
            releasePlaybackLocks();
        }
    };

    private final Runnable periodicSaveTask = new Runnable() {
        @Override
        public void run() {
            if (player != null && player.isPlaying()) {
                acquirePlaybackLocks();
                TaktPlaybackStore.save(TaktPlaybackService.this, player);
                long delay = screenOff ? (PERIODIC_SAVE_INTERVAL_MS * 2L) : PERIODIC_SAVE_INTERVAL_MS;
                mainHandler.postDelayed(this, delay);
            }
        }
    };

    public static boolean isScreenOff() {
        return screenOff;
    }

    public static long getRecommendedSnapshotIntervalMs() {
        return screenOff ? SNAPSHOT_INTERVAL_SCREEN_OFF_MS : SNAPSHOT_INTERVAL_SCREEN_ON_MS;
    }

    private void acquirePlaybackLocks() {
        try {
            if (playbackWakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    playbackWakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ReFourX:PlaybackWakeLock");
                    playbackWakeLock.setReferenceCounted(false);
                }
            }
            if (playbackWakeLock != null) {
                playbackWakeLock.acquire(PLAYBACK_LOCK_TIMEOUT_MS);
            }
        } catch (Throwable t) {
            Log.w(TAG, "Failed acquiring playback wake lock", t);
        }
        try {
            if (playbackWifiLock == null) {
                WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                    int mode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                        ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                        : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
                    playbackWifiLock = wm.createWifiLock(mode, "ReFourX:PlaybackWifiLock");
                    playbackWifiLock.setReferenceCounted(false);
                }
            }
            if (playbackWifiLock != null && !playbackWifiLock.isHeld()) {
                playbackWifiLock.acquire();
            }
        } catch (Throwable t) {
            Log.w(TAG, "Failed acquiring playback wifi lock", t);
        }
    }

    private void releasePlaybackLocks() {
        try {
            if (playbackWakeLock != null && playbackWakeLock.isHeld()) {
                playbackWakeLock.release();
            }
        } catch (Throwable ignored) {}
        try {
            if (playbackWifiLock != null && playbackWifiLock.isHeld()) {
                playbackWifiLock.release();
            }
        } catch (Throwable ignored) {}
    }

    public static void setServiceEventListener(@Nullable ServiceEventListener listener) {
        serviceEventListener = listener;
    }

    private static synchronized SimpleCache getOrCreateCache(android.content.Context context) {
        if (sharedSimpleCache == null) {
            File cacheDir = new File(context.getCacheDir(), "media3");
            StandaloneDatabaseProvider dbProvider = new StandaloneDatabaseProvider(context.getApplicationContext());
            LeastRecentlyUsedCacheEvictor evictor = new LeastRecentlyUsedCacheEvictor(MAX_CACHE_BYTES);
            sharedSimpleCache = new SimpleCache(cacheDir, evictor, dbProvider);
        }
        return sharedSimpleCache;
    }

    /**
     * Fast-fail LoadErrorHandlingPolicy: ResolveException fails immediately without ExoPlayer
     * exponential backoff retries; ordinary IO/network errors retry at most 2 times quickly.
     */
    private static final class TaktLoadErrorHandlingPolicy extends DefaultLoadErrorHandlingPolicy {
        @Override
        public long getRetryDelayMsFor(@NonNull LoadErrorHandlingPolicy.LoadErrorInfo loadErrorInfo) {
            Throwable exc = loadErrorInfo.exception;
            if (exc instanceof ResolveException || (exc != null && exc.getCause() instanceof ResolveException)) {
                return C.TIME_UNSET;
            }
            if (exc instanceof HttpDataSource.InvalidResponseCodeException) {
                int code = ((HttpDataSource.InvalidResponseCodeException) exc).responseCode;
                if (code == 403 || code == 404 || code == 410) {
                    return C.TIME_UNSET;
                }
            }
            if (loadErrorInfo.errorCount > 2) {
                return C.TIME_UNSET;
            }
            return loadErrorInfo.errorCount * 1500L;
        }

        @Override
        public int getMinimumLoadableRetryCount(int dataType) {
            return 2;
        }
    }

    private final class TaktSessionCallback implements MediaSession.Callback {
        @NonNull
        @Override
        public ListenableFuture<List<MediaItem>> onAddMediaItems(
            @NonNull MediaSession session,
            @NonNull MediaSession.ControllerInfo controller,
            @NonNull List<MediaItem> mediaItems
        ) {
            List<MediaItem> resolved = new ArrayList<>(mediaItems.size());
            for (MediaItem item : mediaItems) {
                if (item.localConfiguration != null) {
                    uriRegistry.put(item.mediaId, item.localConfiguration.uri);
                    resolved.add(item);
                    continue;
                }
                Uri recovered = item.requestMetadata.mediaUri;
                if (recovered == null) {
                    recovered = uriRegistry.get(item.mediaId);
                }
                if (recovered != null) {
                    uriRegistry.put(item.mediaId, recovered);
                    resolved.add(item.buildUpon().setUri(recovered).build());
                } else {
                    resolved.add(item);
                }
            }
            return Futures.immediateFuture(resolved);
        }

        @NonNull
        @Override
        public ListenableFuture<MediaSession.MediaItemsWithStartPosition> onPlaybackResumption(
            @NonNull MediaSession session,
            @NonNull MediaSession.ControllerInfo controller
        ) {
            TaktPlaybackStore.SavedState saved = TaktPlaybackStore.restore(TaktPlaybackService.this);
            if (saved == null || saved.items.isEmpty()) {
                return Futures.immediateFailedFuture(
                    new UnsupportedOperationException("Tidak ada antrean tersimpan untuk dilanjutkan.")
                );
            }
            for (MediaItem item : saved.items) {
                if (item.localConfiguration != null) {
                    uriRegistry.put(item.mediaId, item.localConfiguration.uri);
                }
            }
            mainHandler.post(() -> {
                if (player != null) {
                    player.setRepeatMode(saved.repeatMode);
                    player.setShuffleModeEnabled(saved.shuffleEnabled);
                }
                ServiceEventListener listener = serviceEventListener;
                if (listener != null) {
                    listener.onResumedFromStore();
                }
            });
            return Futures.immediateFuture(
                new MediaSession.MediaItemsWithStartPosition(
                    saved.items,
                    saved.startIndex,
                    saved.startPositionMs
                )
            );
        }

        @Override
        public boolean onMediaButtonEvent(
            @NonNull MediaSession session,
            @NonNull MediaSession.ControllerInfo controllerInfo,
            @NonNull Intent intent
        ) {
            try {
                KeyEvent event = Build.VERSION.SDK_INT >= 33
                    ? intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT, KeyEvent.class)
                    : intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT);
                if (event != null && event.getAction() == KeyEvent.ACTION_DOWN) {
                    int code = event.getKeyCode();
                    boolean isVoiceAssistKey = code == KeyEvent.KEYCODE_VOICE_ASSIST
                        || code == KeyEvent.KEYCODE_ASSIST
                        || (code == KeyEvent.KEYCODE_HEADSETHOOK && event.isLongPress());
                    if (isVoiceAssistKey) {
                        Log.i(TAG, "Hardware TWS/Headset voice key detected (keyCode=" + code + ") -> activating Assistant X");
                        if (ReFourXVoiceService.triggerActiveListening(TaktPlaybackService.this, "tws_button")) {
                            return true;
                        }
                    }
                }
            } catch (Throwable t) {
                Log.w(TAG, "Failed inspecting media button event", t);
            }
            return MediaSession.Callback.super.onMediaButtonEvent(session, controllerInfo, intent);
        }

        @NonNull
        @Override
        public MediaSession.ConnectionResult onConnect(
            @NonNull MediaSession session,
            @NonNull MediaSession.ControllerInfo controller
        ) {
            MediaSession.ConnectionResult base = MediaSession.Callback.super.onConnect(session, controller);
            SessionCommands sessionCommands = base.availableSessionCommands
                .buildUpon()
                .add(new SessionCommand(CUSTOM_CMD_OPEN_LOCKSCREEN_LYRICS, Bundle.EMPTY))
                .build();
            return new MediaSession.ConnectionResult.AcceptedResultBuilder(session)
                .setAvailableSessionCommands(sessionCommands)
                .setAvailablePlayerCommands(base.availablePlayerCommands)
                .build();
        }

        @NonNull
        @Override
        public ListenableFuture<SessionResult> onCustomCommand(
            @NonNull MediaSession session,
            @NonNull MediaSession.ControllerInfo controller,
            @NonNull SessionCommand customCommand,
            @NonNull Bundle args
        ) {
            if (CUSTOM_CMD_OPEN_LOCKSCREEN_LYRICS.equals(customCommand.customAction)) {
                mainHandler.post(() -> openLockscreenLyricsActivitySafely());
                return Futures.immediateFuture(new SessionResult(SessionResult.RESULT_SUCCESS));
            }
            return MediaSession.Callback.super.onCustomCommand(session, controller, customCommand, args);
        }
    }

    private void ensurePlaybackNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                if (nm != null) {
                    NotificationChannel ch = new NotificationChannel(
                        "takt_playback",
                        getString(R.string.takt_channel_name),
                        NotificationManager.IMPORTANCE_LOW
                    );
                    ch.setDescription("Kontrol pemutaran musik ReFourX di notifikasi dan layar kunci");
                    ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                    ch.setShowBadge(false);
                    nm.createNotificationChannel(ch);
                }
            } catch (Throwable t) {
                Log.w(TAG, "Failed creating playback notification channel", t);
            }
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;

        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT_WATCH) {
                screenOff = !pm.isInteractive();
            }
            IntentFilter screenFilter = new IntentFilter();
            screenFilter.addAction(Intent.ACTION_SCREEN_OFF);
            screenFilter.addAction(Intent.ACTION_SCREEN_ON);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(screenStateReceiver, screenFilter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(screenStateReceiver, screenFilter);
            }
            screenReceiverRegistered = true;
        } catch (Throwable t) {
            Log.w(TAG, "Failed registering screen state receiver", t);
        }

        try {
            deviceAudioMonitor = new DeviceAudioMonitor(this);
            deviceAudioMonitor.start(snapshot -> {
                TaktPlayerPlugin.dispatchAudioOutputDeviceChanged(snapshot);
            });
        } catch (Throwable t) {
            Log.w(TAG, "DeviceAudioMonitor startup skipped", t);
        }

        ensurePlaybackNotificationChannel();
        // Warm up NewPipeExtractor off main thread so the very first track resolves faster
        prefetchExecutor.execute(TaktStreamResolver::ensureInitialized);

        DefaultMediaNotificationProvider notificationProvider =
            new DefaultMediaNotificationProvider.Builder(this)
                .setChannelId("takt_playback")
                .setChannelName(R.string.takt_channel_name)
                .build();
        notificationProvider.setSmallIcon(R.drawable.ic_stat_takt);
        setMediaNotificationProvider(notificationProvider);
        setListener(new MediaSessionService.Listener() {
            @Override
            public void onForegroundServiceStartNotAllowedException() {
                Log.e(TAG, "ForegroundServiceStartNotAllowedException: OS blocked media FGS start");
            }
        });

        DefaultHttpDataSource.Factory httpFactory = new DefaultHttpDataSource.Factory()
            .setUserAgent(TaktStreamResolver.USER_AGENT)
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(8_000)
            .setReadTimeoutMs(12_000);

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
                        throw new ResolveException(ErrorKind.REMOVED, "Missing videoId in takt:// URI");
                    }
                    String cacheKey = "takt:" + videoId + ":" + (quality != null ? quality : "normal");
                    TaktStreamResolver.ResolvedStream resolved =
                        TaktStreamResolver.resolve(videoId, quality, false);
                    return dataSpec.buildUpon()
                        .setUri(Uri.parse(resolved.url))
                        .setKey(cacheKey)
                        .build();
                }
            }
        );

        androidx.media3.datasource.DataSource.Factory effectiveDataSourceFactory = resolvingFactory;
        try {
            effectiveDataSourceFactory = new CacheDataSource.Factory()
                .setCache(getOrCreateCache(this))
                .setUpstreamDataSourceFactory(resolvingFactory)
                .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR);
        } catch (Throwable cacheErr) {
            Log.w(TAG, "SimpleCache init failed, falling back to uncached ResolvingDataSource", cacheErr);
        }

        DefaultMediaSourceFactory mediaSourceFactory =
            new DefaultMediaSourceFactory(this)
                .setDataSourceFactory(effectiveDataSourceFactory)
                .setLoadErrorHandlingPolicy(new TaktLoadErrorHandlingPolicy());

        AudioAttributes audioAttributes = new AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .build();

        DefaultLoadControl loadControl = new DefaultLoadControl.Builder()
            .setBufferDurationsMs(
                15_000, // minBufferMs
                60_000, // maxBufferMs
                500,    // bufferForPlaybackMs (fast start: 0.5s instead of 2.5s)
                1_500   // bufferForPlaybackAfterRebufferMs (1.5s instead of 5s)
            )
            .setPrioritizeTimeOverSizeThresholds(true)
            .build();

        playbackAudioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);

        // handleAudioFocus=false because TaktPlaybackService owns smart audio-focus handling:
        // music pauses for calls & external apps, NEVER for ReFourXVoiceService's passive standby wake-word probe.
        player = new ExoPlayer.Builder(this)
            .setMediaSourceFactory(mediaSourceFactory)
            .setLoadControl(loadControl)
            .setAudioAttributes(audioAttributes, false)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build();

        player.addListener(new Player.Listener() {
            @Override
            public void onAudioSessionIdChanged(int audioSessionId) {
                attachAudioEffects(audioSessionId);
            }

            @Override
            public void onPlayWhenReadyChanged(boolean playWhenReady, int reason) {
                if (playWhenReady) {
                    resumeAfterTransientFocusLoss = false;
                    requestPlaybackAudioFocus();
                }
            }

            @Override
            public void onIsPlayingChanged(boolean isPlaying) {
                playbackCurrentlyActive = isPlaying;
                if (isPlaying) {
                    if (!playbackAudioFocusHeld) {
                        requestPlaybackAudioFocus();
                    }
                    explicitStopRequested = false;
                    errorRecoveryInFlight = false;
                    consecutiveFailures = 0;
                    mainHandler.removeCallbacks(detachForegroundAfterPauseTask);
                    acquirePlaybackLocks();
                    MediaItem cur = player.getCurrentMediaItem();
                    if (cur != null) {
                        retryCounts.remove(cur.mediaId);
                        failedIds.remove(cur.mediaId);
                        String vid = extractVideoId(cur);
                        if (vid != null) {
                            recentlyPlayedVideoIds.add(vid);
                            if (recentlyPlayedVideoIds.size() > 80) {
                                String first = recentlyPlayedVideoIds.iterator().next();
                                recentlyPlayedVideoIds.remove(first);
                            }
                        }
                    }
                    mainHandler.removeCallbacks(periodicSaveTask);
                    mainHandler.postDelayed(periodicSaveTask, PERIODIC_SAVE_INTERVAL_MS);
                    scheduleNativeLyricTickerIfNeeded();
                } else {
                    mainHandler.removeCallbacks(periodicSaveTask);
                    mainHandler.removeCallbacks(nativeLyricTickerTask);
                    releasePlaybackLocks();
                    mainHandler.removeCallbacks(detachForegroundAfterPauseTask);
                    mainHandler.postDelayed(detachForegroundAfterPauseTask, PAUSE_FOREGROUND_GRACE_MS);
                    TaktPlaybackStore.save(TaktPlaybackService.this, player);
                }
                TaktPlaybackStore.updateWidgetPlaybackMeta(TaktPlaybackService.this, player);
                __TAKT_PACKAGE__.widgets.ReFourXWidgetHelper.broadcastRefreshAll(TaktPlaybackService.this);
                syncOverlayAndTileState();
                broadcastLockscreenLyricsUpdate();
            }

            @Override
            public void onTimelineChanged(@NonNull Timeline timeline, int reason) {
                if (reason == Player.TIMELINE_CHANGE_REASON_PLAYLIST_CHANGED && !timeline.isEmpty()) {
                    schedulePrefetchForUpcoming();
                }
            }

            @Override
            public void onMediaItemTransition(@Nullable MediaItem mediaItem, int reason) {
                boolean isMetadataOnlyUpdate =
                    mediaItem != null
                        && mediaItem.mediaId != null
                        && mediaItem.mediaId.equals(lastActiveMediaId)
                        && reason == Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED;
                if (isMetadataOnlyUpdate) {
                    return;
                }
                if (mediaItem != null) {
                    lastActiveMediaId = mediaItem.mediaId;
                    if (isMarkedFailed(mediaItem.mediaId) && player.hasNextMediaItem()
                        && reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO) {
                        Log.w(TAG, "Auto-skipping prefetched-failed item: " + mediaItem.mediaId);
                        mainHandler.post(() -> {
                            if (player != null && player.hasNextMediaItem()) {
                                player.seekToNextMediaItem();
                                player.prepare();
                                player.play();
                            }
                        });
                        return;
                    }
                }
                TaktPlaybackStore.save(TaktPlaybackService.this, player);
                TaktPlaybackStore.updateWidgetPlaybackMeta(TaktPlaybackService.this, player);
                __TAKT_PACKAGE__.widgets.ReFourXWidgetHelper.broadcastRefreshAll(TaktPlaybackService.this);
                syncOverlayAndTileState();
                lastAppliedLockscreenLyricKey = "";
                currentLockscreenPrev2Lyric = "";
                currentLockscreenPrevLyric = "";
                currentLockscreenActiveLyric = "";
                currentLockscreenNextLyric = "";
                currentLockscreenNext2Lyric = "";
                ensureNativeLyricsLoadedForCurrentItem(mediaItem);
                ensureArtworkBytesLoadedForCurrentItem();
                broadcastLockscreenLyricsUpdate();
                schedulePrefetchForUpcoming();
                maybeExtendRadioQueue(false);
            }

            @Override
            public void onPlaybackStateChanged(int playbackState) {
                if (playbackState == Player.STATE_READY) {
                    errorRecoveryInFlight = false;
                } else if (playbackState == Player.STATE_ENDED) {
                    handleEndedStateGuard();
                } else if (playbackState == Player.STATE_IDLE) {
                    handleIdleStateGuard();
                }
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

        Intent launchIntent = new Intent(this, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int sessionActivityFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            sessionActivityFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent sessionActivity = PendingIntent.getActivity(
            this,
            0,
            launchIntent,
            sessionActivityFlags
        );

        mediaSession = new MediaSession.Builder(this, player)
            .setId("takt-main")
            .setSessionActivity(sessionActivity)
            .setCallback(new TaktSessionCallback())
            .build();

        try {
            CommandButton lockscreenLyricsBtn = new CommandButton.Builder()
                .setDisplayName("Lirik Layar Kunci")
                .setIconResId(R.drawable.ic_stat_takt)
                .setSessionCommand(new SessionCommand(CUSTOM_CMD_OPEN_LOCKSCREEN_LYRICS, Bundle.EMPTY))
                .build();
            mediaSession.setCustomLayout(ImmutableList.of(lockscreenLyricsBtn));
        } catch (Throwable t) {
            Log.w(TAG, "Failed setting custom lockscreen lyrics button on MediaSession", t);
        }
    }

    public void setAutoRadioEnabled(boolean enabled) {
        this.autoRadioEnabled = enabled;
    }

    public boolean isAutoRadioEnabled() {
        return autoRadioEnabled;
    }

    public void markExplicitStop(boolean stopped) {
        this.explicitStopRequested = stopped;
    }

    public void registerItemUri(String mediaId, Uri uri) {
        if (mediaId != null && uri != null) {
            uriRegistry.put(mediaId, uri);
        }
    }

    public int getConsecutiveFailures() {
        return consecutiveFailures;
    }

    private boolean isMarkedFailed(String mediaId) {
        Long ts = failedIds.get(mediaId);
        if (ts == null) return false;
        if (System.currentTimeMillis() - ts > FAILED_ID_TTL_MS) {
            failedIds.remove(mediaId);
            return false;
        }
        return true;
    }

    @Nullable
    private String extractVideoId(@Nullable MediaItem item) {
        if (item == null || item.localConfiguration == null) return null;
        Uri uri = item.localConfiguration.uri;
        if ("takt".equals(uri.getScheme())) {
            return uri.getQueryParameter("v");
        }
        return null;
    }

    private void handlePlaybackError(PlaybackException error) {
        if (player == null || player.getMediaItemCount() == 0) return;

        MediaItem item = player.getCurrentMediaItem();
        if (item == null) {
            recoverToHealthyPausedState("ERROR_NO_CURRENT_ITEM");
            return;
        }

        errorRecoveryInFlight = true;
        final String mediaId = item.mediaId;
        final int currentIdx = player.getCurrentMediaItemIndex();
        final long resumePos = Math.max(0L, player.getCurrentPosition());
        final String videoId = extractVideoId(item);
        final boolean isTaktScheme = videoId != null && !videoId.isEmpty();

        int httpCode = -1;
        Throwable cause = error.getCause();
        if (cause instanceof HttpDataSource.InvalidResponseCodeException) {
            httpCode = ((HttpDataSource.InvalidResponseCodeException) cause).responseCode;
        }

        final ErrorKind kind = PlaybackErrorPolicy.classifyExoError(error.errorCode, cause, httpCode);
        int attempts = retryCounts.getOrDefault(mediaId, 0);
        boolean hasNext = player.hasNextMediaItem();

        PlaybackErrorPolicy.Decision decision = PlaybackErrorPolicy.decide(
            kind,
            attempts,
            consecutiveFailures,
            hasNext,
            autoRadioEnabled && player.getRepeatMode() == Player.REPEAT_MODE_OFF,
            isTaktScheme
        );

        Log.w(TAG, "Playback error mediaId=" + mediaId + " kind=" + kind
            + " attempts=" + attempts + " consecutive=" + consecutiveFailures
            + " decision=" + decision);

        if (decision == PlaybackErrorPolicy.Decision.RETRY_SAME) {
            retryCounts.put(mediaId, attempts + 1);
            final String quality = item.localConfiguration != null
                ? item.localConfiguration.uri.getQueryParameter("q")
                : "normal";
            retryExecutor.execute(() -> {
                if (isTaktScheme) {
                    TaktStreamResolver.invalidate(videoId);
                    try {
                        TaktStreamResolver.resolve(videoId, quality, true);
                    } catch (Throwable t) {
                        Log.w(TAG, "Re-resolve failed on retry for " + videoId + ": " + t.getMessage());
                    }
                }
                mainHandler.post(() -> {
                    if (player != null && currentIdx < player.getMediaItemCount()) {
                        player.seekTo(currentIdx, resumePos);
                        player.prepare();
                        player.play();
                    }
                });
            });
            return;
        }

        // Non-retryable or retries exhausted for this item
        failedIds.put(mediaId, System.currentTimeMillis());
        consecutiveFailures++;
        ServiceEventListener listener = serviceEventListener;
        if (listener != null) {
            listener.onItemFailed(
                mediaId,
                kind,
                error.getMessage() != null ? error.getMessage() : kind.name()
            );
        }

        if (decision == PlaybackErrorPolicy.Decision.SKIP_NEXT && player.hasNextMediaItem()) {
            mainHandler.post(() -> {
                if (player != null && player.hasNextMediaItem()) {
                    player.seekToNextMediaItem();
                    player.prepare();
                    player.play();
                } else {
                    recoverToHealthyPausedState("SKIP_NEXT_NO_TARGET");
                }
            });
            return;
        }

        if (decision == PlaybackErrorPolicy.Decision.EXTEND_QUEUE_THEN_SKIP) {
            maybeExtendRadioQueue(true);
            return;
        }

        recoverToHealthyPausedState("POLICY_PAUSE_KEEP_SESSION:" + kind.name());
    }

    private void handleEndedStateGuard() {
        if (player == null || explicitStopRequested || player.getMediaItemCount() == 0) return;

        if (autoRadioEnabled && player.getRepeatMode() == Player.REPEAT_MODE_OFF) {
            maybeExtendRadioQueue(true);
            return;
        }

        Log.w(TAG, "STATE_GUARD ENDED -> PAUSED_AT_START (keep Media3 session alive)");
        ServiceEventListener listener = serviceEventListener;
        if (listener != null) {
            listener.onStateGuard("ENDED", "PAUSED", "END_OF_QUEUE_KEEP_SESSION");
        }
        mainHandler.post(() -> {
            if (player != null && player.getMediaItemCount() > 0) {
                player.seekToDefaultPosition(0);
                player.prepare();
                player.pause();
            }
        });
    }

    private void handleIdleStateGuard() {
        if (player == null || explicitStopRequested || errorRecoveryInFlight) return;
        if (player.getMediaItemCount() == 0) return;
        if (player.getPlayerError() != null) return; // handled by onPlayerError

        recoverToHealthyPausedState("IDLE_WITH_NONEMPTY_QUEUE");
    }

    private void recoverToHealthyPausedState(String reason) {
        if (player == null || player.getMediaItemCount() == 0) return;
        int count = player.getMediaItemCount();
        int cur = Math.max(0, Math.min(player.getCurrentMediaItemIndex(), count - 1));
        int targetIdx = cur;

        // Find nearest non-failed item so session stays alive & playable
        for (int offset = 0; offset < count; offset++) {
            int candidate = (cur + offset) % count;
            MediaItem mi = player.getMediaItemAt(candidate);
            if (!isMarkedFailed(mi.mediaId)) {
                targetIdx = candidate;
                break;
            }
        }

        final int safeTarget = targetIdx;
        Log.w(TAG, "STATE_GUARD recovering to paused healthy item index=" + safeTarget + " reason=" + reason);
        ServiceEventListener listener = serviceEventListener;
        if (listener != null) {
            listener.onStateGuard("IDLE", "PAUSED", reason);
        }
        errorRecoveryInFlight = false;
        mainHandler.post(() -> {
            if (player != null && safeTarget < player.getMediaItemCount()) {
                player.seekToDefaultPosition(safeTarget);
                player.prepare();
                player.pause();
            }
        });
    }

    private void maybeExtendRadioQueue(boolean playImmediatelyWhenAdded) {
        if (player == null || !autoRadioEnabled || radioFetchInFlight) return;
        if (player.getRepeatMode() != Player.REPEAT_MODE_OFF) return;

        int count = player.getMediaItemCount();
        int current = player.getCurrentMediaItemIndex();
        if (count == 0 || current < 0) return;

        int remaining = count - 1 - current;
        if (!playImmediatelyWhenAdded && remaining > 2 && count > 1) return;
        if (count >= RadioFilter.MAX_AUTO_QUEUE_SIZE) return;

        MediaItem seed = player.getCurrentMediaItem();
        if (seed == null) return;
        final String seedVideoId = extractVideoId(seed);
        final String seedTitle = seed.mediaMetadata.title != null ? seed.mediaMetadata.title.toString() : "";
        final String seedArtist = seed.mediaMetadata.artist != null ? seed.mediaMetadata.artist.toString() : "";

        Set<String> existingVids = new HashSet<>();
        for (int i = 0; i < count; i++) {
            String vid = extractVideoId(player.getMediaItemAt(i));
            if (vid != null) existingVids.add(vid);
        }

        radioFetchInFlight = true;
        final int snapshotCount = count;
        radioExecutor.execute(() -> {
            try {
                List<RadioFilter.Candidate> batch = RadioExtender.fetchNextBatch(
                    seedVideoId,
                    seedTitle,
                    seedArtist,
                    existingVids,
                    new HashSet<>(recentlyPlayedVideoIds),
                    snapshotCount,
                    6
                );
                if (batch.isEmpty()) {
                    if (playImmediatelyWhenAdded) {
                        mainHandler.post(() -> recoverToHealthyPausedState("RADIO_EMPTY_KEEP_SESSION"));
                    }
                    return;
                }

                List<MediaItem> newItems = new ArrayList<>(batch.size());
                for (RadioFilter.Candidate c : batch) {
                    String mediaId = "yt-" + c.videoId;
                    Uri uri = Uri.parse("takt://track/" + Uri.encode(mediaId)
                        + "?v=" + Uri.encode(c.videoId) + "&q=normal");
                    uriRegistry.put(mediaId, uri);
                    MediaMetadata.Builder meta = new MediaMetadata.Builder()
                        .setTitle(c.title)
                        .setArtist(c.artist);
                    if (c.artworkUrl != null && !c.artworkUrl.isEmpty()) {
                        meta.setArtworkUri(Uri.parse(c.artworkUrl));
                    }
                    newItems.add(
                        new MediaItem.Builder()
                            .setMediaId(mediaId)
                            .setUri(uri)
                            .setRequestMetadata(new MediaItem.RequestMetadata.Builder().setMediaUri(uri).build())
                            .setMediaMetadata(meta.build())
                            .build()
                    );
                }

                mainHandler.post(() -> {
                    if (player == null) return;
                    int insertStart = player.getMediaItemCount();
                    player.addMediaItems(newItems);
                    TaktPlaybackStore.save(TaktPlaybackService.this, player);
                    ServiceEventListener listener = serviceEventListener;
                    if (listener != null) {
                        listener.onQueueExtended(newItems);
                    }
                    if (playImmediatelyWhenAdded && insertStart < player.getMediaItemCount()) {
                        errorRecoveryInFlight = false;
                        player.seekToDefaultPosition(insertStart);
                        player.prepare();
                        player.play();
                    }
                });
            } catch (Throwable t) {
                Log.w(TAG, "maybeExtendRadioQueue failed: " + t.getMessage());
                if (playImmediatelyWhenAdded) {
                    mainHandler.post(() -> recoverToHealthyPausedState("RADIO_ERROR_KEEP_SESSION"));
                }
            } finally {
                radioFetchInFlight = false;
            }
        });
    }

    private void schedulePrefetchForUpcoming() {
        if (player == null) return;
        int current = player.getCurrentMediaItemIndex();
        int count = player.getMediaItemCount();
        for (int offset = 1; offset <= 3; offset++) {
            int targetIdx = current + offset;
            if (targetIdx >= 0 && targetIdx < count) {
                MediaItem upcoming = player.getMediaItemAt(targetIdx);
                if (upcoming.localConfiguration != null) {
                    Uri uri = upcoming.localConfiguration.uri;
                    if ("takt".equals(uri.getScheme())) {
                        final String mediaId = upcoming.mediaId;
                        final String vid = uri.getQueryParameter("v");
                        final String q = uri.getQueryParameter("q");
                        if (vid != null && !vid.isEmpty()) {
                            prefetchExecutor.execute(() -> {
                                try {
                                    TaktStreamResolver.resolve(vid, q, false);
                                } catch (ResolveException re) {
                                    if (!re.getKind().isRetryableSameTrack()) {
                                        failedIds.put(mediaId, System.currentTimeMillis());
                                    }
                                    Log.w(TAG, "Prefetch marked failed (" + re.getKind() + ") for " + vid);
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
        dspBridge.attach(audioSessionId);
    }

    private synchronized void releaseAudioEffects() {
        dspBridge.release();
    }

    public synchronized void applyEqBands(float[] bandsDb) {
        dspBridge.applyEqBands(bandsDb);
    }

    public synchronized void applyBassBoostStrength(int strengthThousandths) {
        dspBridge.applyBassBoostStrength(strengthThousandths);
    }

    public synchronized boolean applyBoostPercent(int percent) {
        return dspBridge.applyBoostPercent(percent);
    }

    /**
     * Enables or disables Smart Loudness Normalization backed by Android's {@link LoudnessEnhancer}
     * inside {@link AudioDspBridge}, capped at a safe gain floor to prevent digital clipping.
     */
    public synchronized boolean setSmartLoudnessEnabled(boolean enabled) {
        return dspBridge.setSmartLoudnessEnabled(enabled);
    }

    public boolean isSmartLoudnessEnabled() {
        return dspBridge.isSmartLoudnessEnabled();
    }

    /**
     * Schedules a screen-off/Doze-resilient Native Sleep Timer on the playback service handler
     * with an optional 5-second linear fade-out before pausing ExoPlayer.
     */
    public void setNativeSleepTimer(long durationMs, boolean fadeOutEnabled) {
        mainHandler.post(() -> {
            mainHandler.removeCallbacks(nativeSleepTimerTickTask);
            if (durationMs <= 0L) {
                cancelNativeSleepTimerInternal();
                return;
            }
            if (player != null) {
                float cur = player.getVolume();
                preSleepFadeVolume = cur > 0.2f ? cur : 1.0f;
            }
            sleepFadeActive = false;
            nativeSleepFadeEnabled = fadeOutEnabled;
            nativeSleepDeadlineElapsedMs = SystemClock.elapsedRealtime() + durationMs;
            mainHandler.post(nativeSleepTimerTickTask);
        });
    }

    public void cancelNativeSleepTimer() {
        mainHandler.post(this::cancelNativeSleepTimerInternal);
    }

    private void cancelNativeSleepTimerInternal() {
        mainHandler.removeCallbacks(nativeSleepTimerTickTask);
        nativeSleepDeadlineElapsedMs = 0L;
        if (sleepFadeActive && player != null) {
            sleepFadeActive = false;
            try {
                player.setVolume(Math.max(0.2f, Math.min(1.0f, preSleepFadeVolume)));
            } catch (Throwable ignored) {}
        }
    }

    public long getNativeSleepTimerRemainingMs() {
        long deadline = nativeSleepDeadlineElapsedMs;
        if (deadline <= 0L) return 0L;
        return Math.max(0L, deadline - SystemClock.elapsedRealtime());
    }

    /**
     * Preloads the known next track into ExoPlayer's active MediaItem queue so transitions
     * between consecutive tracks execute with 0ms true gapless handoff.
     */
    public void preloadNextGaplessItem(@Nullable MediaItem nextItem, @Nullable Uri resolvedUri) {
        if (nextItem == null || nextItem.mediaId == null || nextItem.mediaId.isEmpty()) return;
        mainHandler.post(() -> {
            if (player == null) return;
            try {
                if (resolvedUri != null) {
                    uriRegistry.put(nextItem.mediaId, resolvedUri);
                }
                int count = player.getMediaItemCount();
                if (count == 0) return;
                int currentIdx = Math.max(0, player.getCurrentMediaItemIndex());
                int nextIdx = currentIdx + 1;
                if (nextIdx < count) {
                    MediaItem existing = player.getMediaItemAt(nextIdx);
                    if (nextItem.mediaId.equals(existing.mediaId)) {
                        schedulePrefetchForUpcoming();
                        return;
                    }
                    player.replaceMediaItem(nextIdx, nextItem);
                } else {
                    player.addMediaItem(nextItem);
                }
                schedulePrefetchForUpcoming();
            } catch (Throwable t) {
                Log.w(TAG, "Gapless preloadNextGaplessItem skipped", t);
            }
        });
    }

    public synchronized void setUsbDacBitPerfect(boolean enabled) {
        dspBridge.setUsbDacBitPerfect(enabled);
    }

    public boolean isUsbDacBitPerfectEnabled() {
        return dspBridge.isUsbDacBitPerfectEnabled();
    }

    @NonNull
    public DeviceAudioMonitor.OutputDeviceSnapshot getActiveAudioOutputDevice() {
        if (deviceAudioMonitor == null) {
            deviceAudioMonitor = new DeviceAudioMonitor(this);
        }
        return deviceAudioMonitor.getActiveOutputDevice();
    }

    public boolean isBoostSupported() {
        return dspBridge.isBoostSupported();
    }

    public int getLastBoostPercent() {
        return dspBridge.getLastBoostPercent();
    }

    public boolean isCurrentlyPlaying() {
        return player != null && player.isPlaying();
    }

    private void syncOverlayAndTileState() {
        try {
            String title = "ReFourX Music";
            String artist = "Siap diputar";
            boolean playing = player != null && player.isPlaying();
            if (player != null) {
                MediaItem cur = player.getCurrentMediaItem();
                if (cur != null && cur.mediaMetadata != null) {
                    if (cur.mediaMetadata.title != null && cur.mediaMetadata.title.length() > 0) {
                        title = cur.mediaMetadata.title.toString();
                    }
                    if (cur.mediaMetadata.artist != null && cur.mediaMetadata.artist.length() > 0) {
                        artist = cur.mediaMetadata.artist.toString();
                    }
                }
            }
            ReFourXFloatingIslandService.syncPlaybackStateIfRunning(this, title, artist, playing, "#C4F135");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                ReFourXQuickTileService.requestTileSync(this);
            }
            broadcastLockscreenLyricsUpdate();
        } catch (Throwable ignored) {}
    }

    public void setLockscreenLyricsConfig(boolean lyricsEnabled, boolean overlayEnabled) {
        boolean changed = (this.lockscreenLyricsEnabled != lyricsEnabled);
        this.lockscreenLyricsEnabled = lyricsEnabled;
        this.androidLockscreenOverlayEnabled = overlayEnabled;
        if (changed) {
            this.lastAppliedLockscreenLyricKey = "";
            if (screenOff) {
                pendingLyricSyncWhileScreenOff = true;
            } else {
                mainHandler.post(() -> {
                    applyLockscreenLyricToActiveItem();
                    broadcastLockscreenLyricsUpdate();
                });
            }
        }
    }

    /**
     * Parses standard LRC timestamps ([mm:ss.xx]) into sorted LyricLine entries.
     */
    public static List<LyricLine> parseLrcContent(@Nullable String lrc) {
        List<LyricLine> lines = new ArrayList<>();
        if (lrc == null || lrc.trim().isEmpty()) return lines;
        String[] rawLines = lrc.split("\\r?\\n");
        for (String raw : rawLines) {
            if (raw == null || raw.trim().isEmpty()) continue;
            Matcher m = LRC_TIMESTAMP_PATTERN.matcher(raw);
            List<Long> timestamps = new ArrayList<>();
            int lastMatchEnd = 0;
            while (m.find()) {
                try {
                    long min = Long.parseLong(m.group(1));
                    long sec = Long.parseLong(m.group(2));
                    String frac = m.group(3);
                    long ms = 0L;
                    if (frac != null && !frac.isEmpty()) {
                        if (frac.length() == 1) ms = Long.parseLong(frac) * 100L;
                        else if (frac.length() == 2) ms = Long.parseLong(frac) * 10L;
                        else ms = Long.parseLong(frac.substring(0, 3));
                    }
                    timestamps.add((min * 60_000L) + (sec * 1_000L) + ms);
                    lastMatchEnd = m.end();
                } catch (Throwable ignored) {}
            }
            if (timestamps.isEmpty()) continue;
            String lyricText = sanitizeSingleLyricLine(raw.substring(lastMatchEnd));
            if (lyricText.isEmpty()) continue;
            for (Long ts : timestamps) {
                lines.add(new LyricLine(ts, lyricText));
            }
        }
        Collections.sort(lines, Comparator.comparingLong(a -> a.timeMs));
        return lines;
    }

    /**
     * Receives full timestamped synced lyrics from JS bridge so native Android keeps
     * ticking and displaying 5-line synced lyrics even when WebView sleeps in background.
     */
    public boolean setSyncedLyricsFromJs(@Nullable String trackId, @Nullable String lrcLinesJson) {
        if (lrcLinesJson == null || lrcLinesJson.trim().isEmpty()) return false;
        try {
            JSONArray arr = new JSONArray(lrcLinesJson);
            List<LyricLine> parsed = new ArrayList<>(arr.length());
            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj == null) continue;
                String text = sanitizeSingleLyricLine(obj.optString("text", ""));
                if (text.isEmpty()) continue;
                long timeMs;
                if (obj.has("timeMs")) {
                    timeMs = Math.max(0L, obj.optLong("timeMs", 0L));
                } else {
                    timeMs = Math.max(0L, Math.round(obj.optDouble("time", 0.0) * 1000.0));
                }
                parsed.add(new LyricLine(timeMs, text));
            }
            Collections.sort(parsed, Comparator.comparingLong(a -> a.timeMs));
            String resolvedId = (trackId != null && !trackId.trim().isEmpty())
                ? trackId.trim()
                : (lastActiveMediaId != null ? lastActiveMediaId : "");
            if (parsed.isEmpty()) {
                if (!resolvedId.isEmpty()) {
                    lyricStatusByMediaId.put(resolvedId, "instrumental");
                }
                return false;
            }
            if (!resolvedId.isEmpty()) {
                syncedLyricsByMediaId.put(resolvedId, parsed);
                lyricStatusByMediaId.put(resolvedId, "synced");
            }
            mainHandler.post(() -> {
                String currentId = (player != null && player.getCurrentMediaItem() != null)
                    ? player.getCurrentMediaItem().mediaId
                    : lastActiveMediaId;
                if (resolvedId.isEmpty() || (currentId != null && currentId.equals(resolvedId))) {
                    activeSyncedLyricsMediaId = currentId != null ? currentId : resolvedId;
                    activeSyncedLyrics = parsed;
                    currentLockscreenLyricStatus = "synced";
                    if (player != null) {
                        syncNativeLyricLinesForPosition(player.getCurrentPosition());
                    }
                    scheduleNativeLyricTickerIfNeeded();
                }
            });
            return true;
        } catch (Throwable t) {
            Log.w(TAG, "setSyncedLyricsFromJs parse failed", t);
            return false;
        }
    }

    private void ensureNativeLyricsLoadedForCurrentItem(@Nullable MediaItem item) {
        mainHandler.removeCallbacks(nativeLyricTickerTask);
        if (item == null || item.mediaId == null) {
            activeSyncedLyrics = Collections.emptyList();
            activeSyncedLyricsMediaId = "";
            currentLockscreenLyricStatus = "instrumental";
            return;
        }
        final String mediaId = item.mediaId;
        List<LyricLine> cached = syncedLyricsByMediaId.get(mediaId);
        if (cached != null && !cached.isEmpty()) {
            activeSyncedLyricsMediaId = mediaId;
            activeSyncedLyrics = cached;
            currentLockscreenLyricStatus = "synced";
            if (player != null) {
                syncNativeLyricLinesForPosition(player.getCurrentPosition());
            }
            scheduleNativeLyricTickerIfNeeded();
            return;
        }

        activeSyncedLyricsMediaId = mediaId;
        activeSyncedLyrics = Collections.emptyList();
        currentLockscreenLyricStatus = "loading";
        lyricStatusByMediaId.put(mediaId, "loading");

        final String rawTitle = (item.mediaMetadata != null && item.mediaMetadata.title != null)
            ? item.mediaMetadata.title.toString().trim()
            : "";
        final String rawArtist = originalArtistByMediaId.containsKey(mediaId)
            ? originalArtistByMediaId.get(mediaId)
            : ((item.mediaMetadata != null && item.mediaMetadata.artist != null)
                ? item.mediaMetadata.artist.toString().trim()
                : "");
        if (rawTitle.isEmpty() || "ReFourX Music".equalsIgnoreCase(rawTitle)) {
            currentLockscreenLyricStatus = "instrumental";
            return;
        }

        final String cleanTitle = cleanTrackTitleForLrclib(rawTitle);
        final String cleanArtist = cleanArtistForLrclib(rawArtist);

        lyricsExecutor.execute(() -> {
            List<LyricLine> fetched = fetchLrclibSyncedLyrics(cleanTitle, cleanArtist);
            mainHandler.post(() -> {
                if (fetched != null && !fetched.isEmpty()) {
                    syncedLyricsByMediaId.put(mediaId, fetched);
                    lyricStatusByMediaId.put(mediaId, "synced");
                    if (mediaId.equals(activeSyncedLyricsMediaId)) {
                        activeSyncedLyrics = fetched;
                        currentLockscreenLyricStatus = "synced";
                        if (player != null) {
                            syncNativeLyricLinesForPosition(player.getCurrentPosition());
                        }
                        scheduleNativeLyricTickerIfNeeded();
                        broadcastLockscreenLyricsUpdate();
                    }
                } else {
                    // Only mark instrumental if JS hasn't pushed synced lyrics in the meantime
                    if (!syncedLyricsByMediaId.containsKey(mediaId)) {
                        lyricStatusByMediaId.put(mediaId, "instrumental");
                        if (mediaId.equals(activeSyncedLyricsMediaId)) {
                            currentLockscreenLyricStatus = "instrumental";
                            broadcastLockscreenLyricsUpdate();
                        }
                    }
                }
            });
        });
    }

    private static String cleanTrackTitleForLrclib(String raw) {
        if (raw == null) return "";
        return raw
            .replaceAll("(?i)\\((?:official\\s*(?:music\\s*)?(?:video|audio|lyric\\s*video)|mv|hd|4k|lyrics?|lirik)[^)]*\\)", "")
            .replaceAll("(?i)\\[(?:official\\s*(?:music\\s*)?(?:video|audio|lyric\\s*video)|mv|hd|4k|lyrics?|lirik)[^\\]]*\\]", "")
            .replaceAll("\\s+", " ")
            .trim();
    }

    private static String cleanArtistForLrclib(@Nullable String raw) {
        if (raw == null) return "";
        String cleaned = raw.trim();
        if (cleaned.startsWith("♪ ") && cleaned.contains(" • ")) {
            cleaned = cleaned.substring(cleaned.lastIndexOf(" • ") + 3).trim();
        }
        cleaned = cleaned.replaceAll("(?i)\\s*-\\s*Topic$", "").trim();
        if ("ReFourX".equalsIgnoreCase(cleaned) || "ReFourX Music".equalsIgnoreCase(cleaned)) {
            return "";
        }
        return cleaned;
    }

    @Nullable
    private static List<LyricLine> fetchLrclibSyncedLyrics(String title, String artist) {
        try {
            OkHttpClient client = TaktStreamResolver.getHttpClient();
            // 1. Direct exact get endpoint
            if (!artist.isEmpty()) {
                String getUrl = "https://lrclib.net/api/get?track_name="
                    + URLEncoder.encode(title, StandardCharsets.UTF_8.name())
                    + "&artist_name="
                    + URLEncoder.encode(artist, StandardCharsets.UTF_8.name());
                Request req = new Request.Builder()
                    .url(getUrl)
                    .header("User-Agent", "ReFourX/15.6 Android")
                    .header("Accept", "application/json")
                    .build();
                try (Response resp = client.newCall(req).execute()) {
                    if (resp.isSuccessful() && resp.body() != null) {
                        JSONObject obj = new JSONObject(resp.body().string());
                        String synced = obj.optString("syncedLyrics", "");
                        if (synced != null && !synced.trim().isEmpty()) {
                            List<LyricLine> lines = parseLrcContent(synced);
                            if (!lines.isEmpty()) return lines;
                        }
                    }
                } catch (Throwable ignored) {}
            }

            // 2. Fallback search endpoint
            String query = artist.isEmpty() ? title : (title + " " + artist);
            String searchUrl = "https://lrclib.net/api/search?q="
                + URLEncoder.encode(query, StandardCharsets.UTF_8.name());
            Request searchReq = new Request.Builder()
                .url(searchUrl)
                .header("User-Agent", "ReFourX/15.6 Android")
                .header("Accept", "application/json")
                .build();
            try (Response resp = client.newCall(searchReq).execute()) {
                if (resp.isSuccessful() && resp.body() != null) {
                    JSONArray arr = new JSONArray(resp.body().string());
                    for (int i = 0; i < Math.min(arr.length(), 6); i++) {
                        JSONObject cand = arr.optJSONObject(i);
                        if (cand == null) continue;
                        String synced = cand.optString("syncedLyrics", "");
                        if (synced != null && !synced.trim().isEmpty()) {
                            List<LyricLine> lines = parseLrcContent(synced);
                            if (!lines.isEmpty()) return lines;
                        }
                    }
                }
            }
        } catch (Throwable t) {
            Log.w(TAG, "Native LRCLIB fetch skipped: " + t.getMessage());
        }
        return null;
    }

    private void scheduleNativeLyricTickerIfNeeded() {
        mainHandler.removeCallbacks(nativeLyricTickerTask);
        if (!screenOff && player != null && player.isPlaying() && !activeSyncedLyrics.isEmpty()) {
            mainHandler.postDelayed(nativeLyricTickerTask, NATIVE_LYRIC_TICK_MS);
        }
    }

    private void syncNativeLyricLinesForPosition(long positionMs) {
        List<LyricLine> lines = activeSyncedLyrics;
        if (lines == null || lines.isEmpty()) return;

        int lo = 0;
        int hi = lines.size() - 1;
        int activeIdx = -1;
        while (lo <= hi) {
            int mid = (lo + hi) >>> 1;
            if (lines.get(mid).timeMs <= positionMs) {
                activeIdx = mid;
                lo = mid + 1;
            } else {
                hi = mid - 1;
            }
        }

        String p2 = (activeIdx >= 2) ? lines.get(activeIdx - 2).text : "";
        String p1 = (activeIdx >= 1) ? lines.get(activeIdx - 1).text : "";
        String cur = (activeIdx >= 0) ? lines.get(activeIdx).text : "";
        String n1 = (activeIdx + 1 < lines.size()) ? lines.get(activeIdx + 1).text : "";
        String n2 = (activeIdx + 2 < lines.size()) ? lines.get(activeIdx + 2).text : "";

        boolean changed = !cur.equals(currentLockscreenActiveLyric)
            || !p1.equals(currentLockscreenPrevLyric)
            || !n1.equals(currentLockscreenNextLyric)
            || !p2.equals(currentLockscreenPrev2Lyric)
            || !n2.equals(currentLockscreenNext2Lyric);

        currentLockscreenPrev2Lyric = lockscreenLyricsEnabled ? p2 : "";
        currentLockscreenPrevLyric = lockscreenLyricsEnabled ? p1 : "";
        currentLockscreenActiveLyric = lockscreenLyricsEnabled ? cur : "";
        currentLockscreenNextLyric = lockscreenLyricsEnabled ? n1 : "";
        currentLockscreenNext2Lyric = lockscreenLyricsEnabled ? n2 : "";

        if (changed) {
            if (screenOff) {
                pendingLyricSyncWhileScreenOff = true;
            } else {
                applyLockscreenLyricToActiveItem();
                broadcastLockscreenLyricsUpdate();
            }
        }
    }

    /**
     * Event-driven synced lyric line bridge for Android 13-16 Media3 lockscreen & optional full-screen overlay.
     * Avoids CPU wakeups when the screen is off by deferring visual metadata updates until ACTION_SCREEN_ON.
     */
    public void updateLockscreenLyric(
        @Nullable String activeLine,
        @Nullable String prevLine,
        @Nullable String nextLine,
        boolean enabled
    ) {
        this.lockscreenLyricsEnabled = enabled;
        String safeActive = sanitizeSingleLyricLine(activeLine);
        String safePrev = sanitizeSingleLyricLine(prevLine);
        String safeNext = sanitizeSingleLyricLine(nextLine);
        this.currentLockscreenActiveLyric = enabled ? safeActive : "";
        this.currentLockscreenPrevLyric = enabled ? safePrev : "";
        this.currentLockscreenNextLyric = enabled ? safeNext : "";
        if (enabled && !safeActive.isEmpty()) {
            this.currentLockscreenLyricStatus = "synced";
        }

        if (screenOff) {
            pendingLyricSyncWhileScreenOff = true;
            return;
        }

        mainHandler.post(() -> {
            applyLockscreenLyricToActiveItem();
            broadcastLockscreenLyricsUpdate();
        });
    }

    private static String sanitizeSingleLyricLine(@Nullable String raw) {
        if (raw == null) return "";
        String cleaned = raw.replace('\r', ' ').replace('\n', ' ').replace('\t', ' ').trim();
        if (cleaned.length() > 140) {
            cleaned = cleaned.substring(0, 140).trim();
        }
        return cleaned;
    }

    private void applyLockscreenLyricToActiveItem() {
        if (player == null || player.getMediaItemCount() == 0) return;
        int idx = player.getCurrentMediaItemIndex();
        if (idx < 0 || idx >= player.getMediaItemCount()) return;

        MediaItem cur = player.getMediaItemAt(idx);
        if (cur == null || cur.mediaMetadata == null) return;

        String mediaId = cur.mediaId != null ? cur.mediaId : ("idx-" + idx);
        String existingArtist = cur.mediaMetadata.artist != null
            ? cur.mediaMetadata.artist.toString().trim()
            : "";

        String baseArtist = originalArtistByMediaId.get(mediaId);
        if (baseArtist == null) {
            if (existingArtist.startsWith("♪ ") && existingArtist.contains(" • ")) {
                int sep = existingArtist.lastIndexOf(" • ");
                baseArtist = existingArtist.substring(sep + 3).trim();
            } else {
                baseArtist = existingArtist;
            }
            if (baseArtist.isEmpty()) {
                baseArtist = "ReFourX";
            }
            originalArtistByMediaId.put(mediaId, baseArtist);
        }

        String baseAlbum = originalAlbumByMediaId.get(mediaId);
        if (baseAlbum == null) {
            String existingAlbum = cur.mediaMetadata.albumTitle != null
                ? cur.mediaMetadata.albumTitle.toString().trim()
                : "";
            if (existingAlbum.startsWith("♪ ") || existingAlbum.isEmpty()
                || "TAKT".equalsIgnoreCase(existingAlbum) || "KLYX".equalsIgnoreCase(existingAlbum)) {
                baseAlbum = "ReFourX Music";
            } else {
                baseAlbum = existingAlbum;
            }
            originalAlbumByMediaId.put(mediaId, baseAlbum);
        }

        String line = lockscreenLyricsEnabled ? currentLockscreenActiveLyric : "";
        String formattedArtist = !line.isEmpty()
            ? ("♪ " + line + " • " + baseArtist)
            : baseArtist;
        String formattedAlbum = !line.isEmpty()
            ? ("♪ " + line)
            : baseAlbum;

        String nextKey = mediaId + "::" + formattedArtist + "::" + formattedAlbum;
        if (nextKey.equals(lastAppliedLockscreenLyricKey)) {
            return;
        }
        lastAppliedLockscreenLyricKey = nextKey;

        try {
            MediaMetadata nextMeta = cur.mediaMetadata.buildUpon()
                .setArtist(formattedArtist)
                .setAlbumTitle(formattedAlbum)
                .setSubtitle(line.isEmpty() ? null : ("♪ " + line))
                .setDescription(line.isEmpty() ? null : ("♪ " + line))
                .build();
            MediaItem updated = cur.buildUpon()
                .setMediaMetadata(nextMeta)
                .build();
            player.replaceMediaItem(idx, updated);
        } catch (Throwable t) {
            Log.w(TAG, "applyLockscreenLyricToActiveItem skipped", t);
        }
    }

    private void ensureArtworkBytesLoadedForCurrentItem() {
        if (player == null || player.getMediaItemCount() == 0) return;
        final int idx = player.getCurrentMediaItemIndex();
        if (idx < 0 || idx >= player.getMediaItemCount()) return;

        final MediaItem cur = player.getMediaItemAt(idx);
        if (cur == null || cur.mediaMetadata == null) return;
        if (cur.mediaMetadata.artworkData != null && cur.mediaMetadata.artworkData.length > 0) {
            return;
        }
        final Uri artUri = cur.mediaMetadata.artworkUri;
        if (artUri == null) return;
        final String artUrl = artUri.toString();
        if (!isSafeArtworkHttpsUrl(artUrl)) return;

        final String targetMediaId = cur.mediaId;
        byte[] cached = artworkBytesCache.get(artUrl);
        if (cached != null && cached.length > 0) {
            attachArtworkBytesToActiveItem(targetMediaId, cached);
            return;
        }

        artworkExecutor.execute(() -> {
            byte[] jpegBytes = downloadDownsampledArtwork(artUrl);
            if (jpegBytes != null && jpegBytes.length > 0) {
                artworkBytesCache.put(artUrl, jpegBytes);
                mainHandler.post(() -> {
                    attachArtworkBytesToActiveItem(targetMediaId, jpegBytes);
                    broadcastLockscreenLyricsUpdate();
                });
            }
        });
    }

    private void attachArtworkBytesToActiveItem(@Nullable String targetMediaId, @NonNull byte[] jpegBytes) {
        if (player == null || player.getMediaItemCount() == 0) return;
        int idx = player.getCurrentMediaItemIndex();
        if (idx < 0 || idx >= player.getMediaItemCount()) return;
        MediaItem cur = player.getMediaItemAt(idx);
        if (cur == null || cur.mediaMetadata == null) return;
        if (targetMediaId != null && !targetMediaId.equals(cur.mediaId)) return;
        try {
            MediaMetadata nextMeta = cur.mediaMetadata.buildUpon()
                .setArtworkData(jpegBytes, MediaMetadata.PICTURE_TYPE_FRONT_COVER)
                .build();
            MediaItem updated = cur.buildUpon()
                .setMediaMetadata(nextMeta)
                .build();
            player.replaceMediaItem(idx, updated);
        } catch (Throwable t) {
            Log.w(TAG, "attachArtworkBytesToActiveItem skipped", t);
        }
    }

    private static boolean isSafeArtworkHttpsUrl(@Nullable String rawUrl) {
        if (rawUrl == null || rawUrl.isEmpty() || rawUrl.length() > 2048) return false;
        try {
            URI uri = URI.create(rawUrl.trim());
            if (!"https".equalsIgnoreCase(uri.getScheme())) return false;
            if (uri.getRawUserInfo() != null && !uri.getRawUserInfo().isEmpty()) return false;
            String host = uri.getHost();
            if (host == null || host.isEmpty()) return false;
            String lower = host.toLowerCase(Locale.ROOT);
            if (lower.equals("localhost") || lower.equals("0.0.0.0") || lower.equals("::1")
                || lower.endsWith(".local") || lower.endsWith(".internal")
                || lower.startsWith("127.") || lower.startsWith("10.")
                || lower.startsWith("192.168.") || lower.startsWith("169.254.")
                || lower.startsWith("[")) {
                return false;
            }
            return true;
        } catch (Throwable ignored) {
            return false;
        }
    }

    @Nullable
    private static byte[] downloadDownsampledArtwork(@NonNull String artUrl) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(artUrl);
            conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(4000);
            conn.setReadTimeout(5000);
            conn.setRequestProperty("User-Agent", "ReFourX/13.0 Android");
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) return null;

            ByteArrayOutputStream rawBuf = new ByteArrayOutputStream();
            try (InputStream is = conn.getInputStream()) {
                byte[] chunk = new byte[8192];
                int n;
                int total = 0;
                while ((n = is.read(chunk)) != -1) {
                    total += n;
                    if (total > LOCKSCREEN_ARTWORK_MAX_BYTES) {
                        return null;
                    }
                    rawBuf.write(chunk, 0, n);
                }
            }
            byte[] rawBytes = rawBuf.toByteArray();
            if (rawBytes.length == 0) return null;

            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.length, bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;

            int inSampleSize = 1;
            int maxSide = Math.max(bounds.outWidth, bounds.outHeight);
            while ((maxSide / inSampleSize) > LOCKSCREEN_ARTWORK_MAX_DIM * 2) {
                inSampleSize *= 2;
            }

            BitmapFactory.Options decodeOpts = new BitmapFactory.Options();
            decodeOpts.inSampleSize = inSampleSize;
            Bitmap decoded = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.length, decodeOpts);
            if (decoded == null) return null;

            Bitmap finalBmp = decoded;
            int w = decoded.getWidth();
            int h = decoded.getHeight();
            if (w > LOCKSCREEN_ARTWORK_MAX_DIM || h > LOCKSCREEN_ARTWORK_MAX_DIM) {
                float scale = (float) LOCKSCREEN_ARTWORK_MAX_DIM / (float) Math.max(w, h);
                int tw = Math.max(1, Math.round(w * scale));
                int th = Math.max(1, Math.round(h * scale));
                Bitmap scaled = Bitmap.createScaledBitmap(decoded, tw, th, true);
                if (scaled != decoded) {
                    decoded.recycle();
                    finalBmp = scaled;
                }
            }

            ByteArrayOutputStream out = new ByteArrayOutputStream();
            finalBmp.compress(Bitmap.CompressFormat.JPEG, 85, out);
            finalBmp.recycle();
            return out.toByteArray();
        } catch (Throwable t) {
            Log.w(TAG, "Lockscreen artwork download skipped: " + t.getMessage());
            return null;
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    public boolean openLockscreenLyricsActivitySafely() {
        try {
            Intent intent = new Intent(this, ReFourXLockscreenLyricsActivity.class);
            intent.addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK
                    | Intent.FLAG_ACTIVITY_SINGLE_TOP
                    | Intent.FLAG_ACTIVITY_NO_USER_ACTION
            );
            startActivity(intent);
            return true;
        } catch (Throwable t) {
            Log.w(TAG, "Unable to open lockscreen lyrics activity safely", t);
            return false;
        }
    }

    private void maybeLaunchLockscreenLyricsActivity() {
        try {
            KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            if (km == null || !km.isKeyguardLocked()) return;
            // On Android 10+, avoid BAL crash; attempt direct launch if overlay permission granted or allowed
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && !Settings.canDrawOverlays(this)) {
                openLockscreenLyricsActivitySafely();
                return;
            }
            openLockscreenLyricsActivitySafely();
        } catch (Throwable t) {
            Log.w(TAG, "Unable to open lockscreen lyrics overlay", t);
        }
    }

    private void broadcastLockscreenLyricsUpdate() {
        try {
            Intent update = new Intent(ACTION_LOCKSCREEN_LYRICS_UPDATE);
            update.setPackage(getPackageName());
            sendBroadcast(update);
        } catch (Throwable ignored) {}
    }

    public String getCurrentLockscreenPrev2Lyric() {
        return currentLockscreenPrev2Lyric;
    }

    public String getCurrentLockscreenActiveLyric() {
        return currentLockscreenActiveLyric;
    }

    public String getCurrentLockscreenPrevLyric() {
        return currentLockscreenPrevLyric;
    }

    public String getCurrentLockscreenNextLyric() {
        return currentLockscreenNextLyric;
    }

    public String getCurrentLockscreenNext2Lyric() {
        return currentLockscreenNext2Lyric;
    }

    public String getCurrentLockscreenLyricStatus() {
        return currentLockscreenLyricStatus;
    }

    public boolean isShuffleEnabled() {
        return player != null && player.getShuffleModeEnabled();
    }

    public int getRepeatMode() {
        return player != null ? player.getRepeatMode() : Player.REPEAT_MODE_OFF;
    }

    public void cycleRepeatMode() {
        mainHandler.post(() -> {
            if (player == null) return;
            int cur = player.getRepeatMode();
            int next = (cur == Player.REPEAT_MODE_OFF)
                ? Player.REPEAT_MODE_ALL
                : (cur == Player.REPEAT_MODE_ALL ? Player.REPEAT_MODE_ONE : Player.REPEAT_MODE_OFF);
            player.setRepeatMode(next);
            broadcastLockscreenLyricsUpdate();
        });
    }

    public String getCurrentTrackTitleForLockscreen() {
        if (player == null) return "ReFourX Music";
        MediaItem cur = player.getCurrentMediaItem();
        if (cur != null && cur.mediaMetadata != null && cur.mediaMetadata.title != null) {
            String t = cur.mediaMetadata.title.toString().trim();
            if (!t.isEmpty()) return t;
        }
        return "ReFourX Music";
    }

    public String getCurrentTrackArtistForLockscreen() {
        if (player == null) return "ReFourX";
        MediaItem cur = player.getCurrentMediaItem();
        if (cur != null) {
            String orig = originalArtistByMediaId.get(cur.mediaId);
            if (orig != null && !orig.isEmpty()) return orig;
            if (cur.mediaMetadata != null && cur.mediaMetadata.artist != null) {
                String a = cur.mediaMetadata.artist.toString().trim();
                if (!a.isEmpty()) return a;
            }
        }
        return "ReFourX";
    }

    @Nullable
    public byte[] getCurrentArtworkBytesForLockscreen() {
        if (player == null) return null;
        MediaItem cur = player.getCurrentMediaItem();
        if (cur == null || cur.mediaMetadata == null) return null;
        if (cur.mediaMetadata.artworkData != null && cur.mediaMetadata.artworkData.length > 0) {
            return cur.mediaMetadata.artworkData;
        }
        if (cur.mediaMetadata.artworkUri != null) {
            return artworkBytesCache.get(cur.mediaMetadata.artworkUri.toString());
        }
        return null;
    }

    public long getCurrentPositionMs() {
        return player != null ? Math.max(0L, player.getCurrentPosition()) : 0L;
    }

    public long getDurationMs() {
        return player != null ? Math.max(0L, player.getDuration()) : 0L;
    }

    /**
     * Smoothly ducks ExoPlayer output to 15% while Voice Assistant Leo listens or speaks,
     * and restores the previous player volume immediately upon completion.
     */
    public void setVoiceDucking(boolean ducked) {
        mainHandler.post(() -> {
            if (player == null) return;
            try {
                if (ducked) {
                    if (!voiceDucked) {
                        float current = player.getVolume();
                        preDuckVolume = current > 0.2f ? current : 1.0f;
                        voiceDucked = true;
                    }
                    applyEffectivePlayerVolume();
                } else if (voiceDucked) {
                    voiceDucked = false;
                    applyEffectivePlayerVolume();
                }
            } catch (Throwable t) {
                Log.w(TAG, "Failed updating ExoPlayer voice ducking", t);
            }
        });
    }

    /**
     * Executes instant voice transport commands directly on ExoPlayer so screen-off
     * "Halo Leo" / "Hey Leo" (and alias "Halo X") commands work reliably even if WebView is suspended.
     */
    public void executeVoiceTransport(String command) {
        if (command == null || command.trim().isEmpty()) return;
        final String upper = command.trim().toUpperCase(java.util.Locale.US);
        mainHandler.post(() -> {
            if (player == null) return;
            try {
                if (player.getMediaItemCount() == 0) {
                    TaktPlaybackStore.SavedState saved = TaktPlaybackStore.restore(this);
                    if (saved != null && !saved.items.isEmpty()) {
                        for (MediaItem item : saved.items) {
                            if (item.localConfiguration != null) {
                                uriRegistry.put(item.mediaId, item.localConfiguration.uri);
                            }
                        }
                        player.setMediaItems(saved.items, saved.startIndex, saved.startPositionMs);
                        player.setRepeatMode(saved.repeatMode);
                        player.setShuffleModeEnabled(saved.shuffleEnabled);
                        player.prepare();
                    }
                }
                switch (upper) {
                    case "NEXT":
                        if (player.hasNextMediaItem()) {
                            player.seekToNextMediaItem();
                            player.prepare();
                            player.play();
                        } else {
                            maybeExtendRadioQueue(true);
                        }
                        break;
                    case "PREV":
                        if (player.getCurrentPosition() > 3000L) {
                            player.seekTo(0L);
                        } else if (player.hasPreviousMediaItem()) {
                            player.seekToPreviousMediaItem();
                            player.prepare();
                            player.play();
                        } else {
                            player.seekTo(0L);
                        }
                        break;
                    case "PAUSE":
                        player.pause();
                        break;
                    case "PLAY":
                        if (player.getMediaItemCount() > 0) {
                            if (player.getPlaybackState() == Player.STATE_IDLE) {
                                player.prepare();
                            }
                            player.play();
                        }
                        break;
                    case "REPEAT":
                        player.seekTo(0L);
                        if (!player.isPlaying() && player.getMediaItemCount() > 0) {
                            player.play();
                        }
                        break;
                    case "SHUFFLE":
                        player.setShuffleModeEnabled(!player.getShuffleModeEnabled());
                        break;
                    default:
                        break;
                }
                TaktPlaybackStore.updateWidgetPlaybackMeta(this, player);
                __TAKT_PACKAGE__.widgets.ReFourXWidgetHelper.broadcastRefreshAll(this);
            } catch (Throwable t) {
                Log.w(TAG, "Failed executing native voice transport: " + upper, t);
            }
        });
    }

    /**
     * Loads and immediately plays on-device catalog search items directly on ExoPlayer.
     * Enables Leo voice song/mood requests ("Halo Leo, setel lagu ...") to play reliably
     * in foreground, background, and screen-off modes without waiting for WebView JS.
     */
    public void playVoiceSearchItems(@Nullable List<TaktStreamResolver.SearchCatalogItem> items) {
        if (items == null || items.isEmpty()) return;
        final List<TaktStreamResolver.SearchCatalogItem> snapshot = new ArrayList<>(items);
        mainHandler.post(() -> {
            if (player == null) return;
            try {
                List<MediaItem> mediaItems = new ArrayList<>(snapshot.size());
                for (TaktStreamResolver.SearchCatalogItem item : snapshot) {
                    if (item == null || item.videoId == null || item.videoId.trim().isEmpty()) continue;
                    String vid = item.videoId.trim();
                    String mediaId = "yt-" + vid;
                    Uri uri = Uri.parse("takt://track/" + Uri.encode(mediaId)
                        + "?v=" + Uri.encode(vid) + "&q=normal");
                    uriRegistry.put(mediaId, uri);
                    String safeTitle = item.title != null && !item.title.trim().isEmpty()
                        ? item.title.trim()
                        : "ReFourX Track";
                    String safeArtist = item.artist != null && !item.artist.trim().isEmpty()
                        ? item.artist.trim()
                        : "ReFourX";
                    originalArtistByMediaId.put(mediaId, safeArtist);
                    MediaMetadata.Builder meta = new MediaMetadata.Builder()
                        .setTitle(safeTitle)
                        .setArtist(safeArtist);
                    if (item.artworkUrl != null && !item.artworkUrl.trim().isEmpty()) {
                        meta.setArtworkUri(Uri.parse(item.artworkUrl.trim()));
                    }
                    mediaItems.add(
                        new MediaItem.Builder()
                            .setMediaId(mediaId)
                            .setUri(uri)
                            .setRequestMetadata(new MediaItem.RequestMetadata.Builder().setMediaUri(uri).build())
                            .setMediaMetadata(meta.build())
                            .build()
                    );
                }
                if (mediaItems.isEmpty()) return;
                explicitStopRequested = false;
                errorRecoveryInFlight = false;
                requestPlaybackAudioFocus();
                player.setMediaItems(mediaItems, 0, 0L);
                player.prepare();
                player.play();
                TaktPlaybackStore.save(this, player);
                TaktPlaybackStore.updateWidgetPlaybackMeta(this, player);
                __TAKT_PACKAGE__.widgets.ReFourXWidgetHelper.broadcastRefreshAll(this);
                syncOverlayAndTileState();
                ServiceEventListener listener = serviceEventListener;
                if (listener != null) {
                    listener.onQueueExtended(mediaItems);
                }
            } catch (Throwable t) {
                Log.w(TAG, "playVoiceSearchItems failed", t);
            }
        });
    }

    /**
     * Plays resolved voice search items on the running playback service, or cold-starts
     * TaktPlaybackService in the background/screen-off state so playback starts immediately.
     */
    public static boolean enqueueVoiceSearchItemsAndStart(
        Context context,
        @Nullable List<TaktStreamResolver.SearchCatalogItem> items
    ) {
        if (context == null || items == null || items.isEmpty()) return false;
        TaktPlaybackService running = instance;
        if (running != null) {
            running.playVoiceSearchItems(items);
            return true;
        }
        pendingVoiceSearchItems = new ArrayList<>(items);
        try {
            Intent intent = new Intent(context.getApplicationContext(), TaktPlaybackService.class);
            intent.setAction(ACTION_PLAY_VOICE_SEARCH);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.getApplicationContext().startForegroundService(intent);
            } else {
                context.getApplicationContext().startService(intent);
            }
            return true;
        } catch (Throwable t) {
            Log.w(TAG, "Failed cold-starting TaktPlaybackService for voice search playback", t);
            return false;
        }
    }

    /**
     * Seeks playback forward or backward by {@code deltaSeconds} directly on ExoPlayer
     * for screen-off Leo voice commands ("maju 30 detik", "mundur 15 detik").
     */
    public void executeVoiceSeekRelative(int deltaSeconds) {
        seekByDeltaMs(deltaSeconds * 1000L);
    }

    /**
     * Seeks playback to an exact millisecond position (used by interactive lockscreen SeekBar).
     */
    public void seekToPositionMs(long positionMs) {
        mainHandler.post(() -> {
            if (player == null) return;
            try {
                long duration = player.getDuration();
                long target = Math.max(0L, positionMs);
                if (duration > 0L) {
                    target = Math.min(duration, target);
                }
                player.seekTo(target);
                TaktPlaybackStore.updateWidgetPlaybackMeta(this, player);
                __TAKT_PACKAGE__.widgets.ReFourXWidgetHelper.broadcastRefreshAll(this);
                broadcastLockscreenLyricsUpdate();
            } catch (Throwable t) {
                Log.w(TAG, "Failed seeking to positionMs: " + positionMs, t);
            }
        });
    }

    /**
     * Seeks playback forward or backward by {@code deltaMs} milliseconds.
     */
    public void seekByDeltaMs(long deltaMs) {
        mainHandler.post(() -> {
            if (player == null) return;
            try {
                long currentPos = Math.max(0L, player.getCurrentPosition());
                long duration = player.getDuration();
                long target = Math.max(0L, currentPos + deltaMs);
                if (duration > 0L) {
                    target = Math.min(duration, target);
                }
                player.seekTo(target);
                TaktPlaybackStore.updateWidgetPlaybackMeta(this, player);
                __TAKT_PACKAGE__.widgets.ReFourXWidgetHelper.broadcastRefreshAll(this);
                broadcastLockscreenLyricsUpdate();
            } catch (Throwable t) {
                Log.w(TAG, "Failed seeking by deltaMs: " + deltaMs, t);
            }
        });
    }

    @Nullable
    public String getCurrentTrackAnnouncement(boolean english) {
        if (player == null) return null;
        try {
            MediaItem item = player.getCurrentMediaItem();
            if (item == null || item.mediaMetadata == null) return null;
            CharSequence title = item.mediaMetadata.title;
            CharSequence artist = item.mediaMetadata.artist;
            String t = title != null ? title.toString().trim() : "";
            String a = artist != null ? artist.toString().trim() : "";
            if (t.isEmpty()) return null;
            if (english) {
                return a.isEmpty() ? ("Now playing " + t + ".") : ("Now playing " + t + " by " + a + ".");
            }
            return a.isEmpty() ? ("Sekarang diputar " + t + ".") : ("Sekarang diputar " + t + " oleh " + a + ".");
        } catch (Throwable t) {
            Log.w(TAG, "Failed reading current track metadata for voice", t);
            return null;
        }
    }

    @Override
    public int onStartCommand(@Nullable Intent intent, int flags, int startId) {
        int result = super.onStartCommand(intent, flags, startId);
        if (intent != null && intent.getAction() != null) {
            final String action = intent.getAction();
            if (ACTION_WIDGET_PLAY_PAUSE.equals(action)
                || ACTION_WIDGET_NEXT.equals(action)
                || ACTION_WIDGET_PREV.equals(action)) {
                mainHandler.post(() -> handleWidgetTransportAction(action));
            } else if (ACTION_PLAY_VOICE_SEARCH.equals(action)) {
                List<TaktStreamResolver.SearchCatalogItem> queued = pendingVoiceSearchItems;
                pendingVoiceSearchItems = null;
                if (queued != null && !queued.isEmpty()) {
                    playVoiceSearchItems(queued);
                }
            }
        }
        return result;
    }

    private void handleWidgetTransportAction(String action) {
        if (player == null) return;
        try {
            if (player.getMediaItemCount() == 0) {
                TaktPlaybackStore.SavedState saved = TaktPlaybackStore.restore(this);
                if (saved != null && !saved.items.isEmpty()) {
                    for (MediaItem item : saved.items) {
                        if (item.localConfiguration != null) {
                            uriRegistry.put(item.mediaId, item.localConfiguration.uri);
                        }
                    }
                    player.setMediaItems(saved.items, saved.startIndex, saved.startPositionMs);
                    player.setRepeatMode(saved.repeatMode);
                    player.setShuffleModeEnabled(saved.shuffleEnabled);
                    player.prepare();
                }
            }

            if (ACTION_WIDGET_PLAY_PAUSE.equals(action)) {
                if (player.isPlaying()) {
                    player.pause();
                } else if (player.getMediaItemCount() > 0) {
                    if (player.getPlaybackState() == Player.STATE_IDLE) {
                        player.prepare();
                    }
                    player.play();
                }
            } else if (ACTION_WIDGET_NEXT.equals(action)) {
                if (player.hasNextMediaItem()) {
                    player.seekToNextMediaItem();
                    player.prepare();
                    player.play();
                } else {
                    maybeExtendRadioQueue(true);
                }
            } else if (ACTION_WIDGET_PREV.equals(action)) {
                if (player.getCurrentPosition() > 3000L) {
                    player.seekTo(0L);
                } else if (player.hasPreviousMediaItem()) {
                    player.seekToPreviousMediaItem();
                    player.prepare();
                    player.play();
                } else {
                    player.seekTo(0L);
                }
            }
            TaktPlaybackStore.updateWidgetPlaybackMeta(this, player);
            __TAKT_PACKAGE__.widgets.ReFourXWidgetHelper.broadcastRefreshAll(this);
        } catch (Throwable t) {
            Log.w(TAG, "Failed handling widget transport action: " + action, t);
        }
    }

    @Nullable
    @Override
    public MediaSession onGetSession(@NonNull MediaSession.ControllerInfo controllerInfo) {
        return mediaSession;
    }

    @Override
    public void onTaskRemoved(@Nullable Intent rootIntent) {
        if (player == null
            || !player.getPlayWhenReady()
            || player.getMediaItemCount() == 0
            || player.getPlaybackState() == Player.STATE_IDLE) {
            pauseAllPlayersAndStopSelf();
        }
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacks(periodicSaveTask);
        mainHandler.removeCallbacks(detachForegroundAfterPauseTask);
        mainHandler.removeCallbacks(nativeSleepTimerTickTask);
        mainHandler.removeCallbacks(nativeLyricTickerTask);
        nativeSleepDeadlineElapsedMs = 0L;
        playbackCurrentlyActive = false;
        abandonPlaybackAudioFocus();
        releasePlaybackLocks();
        if (screenReceiverRegistered) {
            try {
                unregisterReceiver(screenStateReceiver);
            } catch (Throwable ignored) {}
            screenReceiverRegistered = false;
        }
        if (deviceAudioMonitor != null) {
            deviceAudioMonitor.stop();
            deviceAudioMonitor = null;
        }
        if (player != null) {
            TaktPlaybackStore.save(this, player);
        }
        releaseAudioEffects();
        prefetchExecutor.shutdownNow();
        radioExecutor.shutdownNow();
        retryExecutor.shutdownNow();
        artworkExecutor.shutdownNow();
        lyricsExecutor.shutdownNow();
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
