package __TAKT_PACKAGE__;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.media.audiofx.BassBoost;
import android.media.audiofx.Equalizer;
import android.media.audiofx.LoudnessEnhancer;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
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
import androidx.media3.session.DefaultMediaNotificationProvider;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;
import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;
import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Media3 MediaSessionService owning ExoPlayer, SimpleCache, audio focus, wake/wifi lock,
 * typed error recovery (no STATE_IDLE dead-ends), screen-off Auto-Radio extension,
 * cold-start playback resumption, and native 5-band Equalizer.
 */
@OptIn(markerClass = UnstableApi.class)
public class TaktPlaybackService extends MediaSessionService {
    private static final String TAG = "TAKT";
    private static final double[] TAKT_EQ_CENTER_HZ = {60.0, 230.0, 910.0, 3600.0, 14000.0};
    private static final long MAX_CACHE_BYTES = 512L * 1024L * 1024L; // 512 MB LRU
    private static final long FAILED_ID_TTL_MS = 60L * 1000L;
    private static final long PERIODIC_SAVE_INTERVAL_MS = 15_000L;

    public static final String ACTION_WIDGET_PREV = "id.my.ohternyatapedia.takt.WIDGET_PREV";
    public static final String ACTION_WIDGET_PLAY_PAUSE = "id.my.ohternyatapedia.takt.WIDGET_PLAY_PAUSE";
    public static final String ACTION_WIDGET_NEXT = "id.my.ohternyatapedia.takt.WIDGET_NEXT";

    public static volatile TaktPlaybackService instance;
    private static SimpleCache sharedSimpleCache;

    public interface ServiceEventListener {
        void onItemFailed(String mediaId, ErrorKind kind, String message);
        void onQueueExtended(List<MediaItem> addedItems);
        void onStateGuard(String fromState, String toState, String reason);
        void onResumedFromStore();
    }

    private static volatile ServiceEventListener serviceEventListener;

    private ExoPlayer player;
    private MediaSession mediaSession;
    private Equalizer nativeEq;
    private BassBoost nativeBassBoost;
    private LoudnessEnhancer nativeLoudness;
    private float[] lastEqBandsDb = new float[]{0f, 0f, 0f, 0f, 0f};
    private volatile int lastBoostPercent = TaktBoostMapper.MIN_PERCENT;
    private volatile boolean loudnessSupported = true;

    private final ExecutorService prefetchExecutor = Executors.newFixedThreadPool(3);
    private final ExecutorService radioExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService retryExecutor = Executors.newSingleThreadExecutor();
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
    private volatile float preDuckVolume = 1.0f;
    private int consecutiveFailures = 0;
    private String lastActiveMediaId = null;

    private final Runnable periodicSaveTask = new Runnable() {
        @Override
        public void run() {
            if (player != null && player.isPlaying()) {
                TaktPlaybackStore.save(TaktPlaybackService.this, player);
                mainHandler.postDelayed(this, PERIODIC_SAVE_INTERVAL_MS);
            }
        }
    };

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
                    ch.setDescription("Kontrol pemutaran musik TAKT di notifikasi dan layar kunci");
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

        player = new ExoPlayer.Builder(this)
            .setMediaSourceFactory(mediaSourceFactory)
            .setLoadControl(loadControl)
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
            public void onIsPlayingChanged(boolean isPlaying) {
                if (isPlaying) {
                    explicitStopRequested = false;
                    errorRecoveryInFlight = false;
                    consecutiveFailures = 0;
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
                } else {
                    mainHandler.removeCallbacks(periodicSaveTask);
                    TaktPlaybackStore.save(TaktPlaybackService.this, player);
                }
                TaktPlaybackStore.updateWidgetPlaybackMeta(TaktPlaybackService.this, player);
                __TAKT_PACKAGE__.widgets.ReFourXWidgetHelper.broadcastRefreshAll(TaktPlaybackService.this);
            }

            @Override
            public void onTimelineChanged(@NonNull Timeline timeline, int reason) {
                if (reason == Player.TIMELINE_CHANGE_REASON_PLAYLIST_CHANGED && !timeline.isEmpty()) {
                    schedulePrefetchForUpcoming();
                }
            }

            @Override
            public void onMediaItemTransition(@Nullable MediaItem mediaItem, int reason) {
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
        PendingIntent sessionActivity = PendingIntent.getActivity(
            this,
            0,
            launchIntent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );

        mediaSession = new MediaSession.Builder(this, player)
            .setId("takt-main")
            .setSessionActivity(sessionActivity)
            .setCallback(new TaktSessionCallback())
            .build();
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
            loudnessSupported = true;
            applyBoostPercentInternal(lastBoostPercent);
        } catch (Throwable t) {
            Log.w(TAG, "Native LoudnessEnhancer unavailable on this device", t);
            nativeLoudness = null;
            loudnessSupported = false;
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

    public synchronized boolean applyBoostPercent(int percent) {
        int clamped = TaktBoostMapper.clampPercent(percent);
        lastBoostPercent = clamped;
        return applyBoostPercentInternal(clamped);
    }

    private boolean applyBoostPercentInternal(int clampedPercent) {
        if (nativeLoudness == null) {
            return clampedPercent <= TaktBoostMapper.MIN_PERCENT && loudnessSupported;
        }
        try {
            int mb = TaktBoostMapper.percentToMillibels(clampedPercent);
            if (mb <= 0) {
                nativeLoudness.setTargetGain(0);
                nativeLoudness.setEnabled(false);
            } else {
                nativeLoudness.setTargetGain(mb);
                nativeLoudness.setEnabled(true);
            }
            return true;
        } catch (Throwable t) {
            Log.w(TAG, "Failed applying LoudnessEnhancer gain", t);
            loudnessSupported = false;
            return false;
        }
    }

    public boolean isBoostSupported() {
        return loudnessSupported;
    }

    public int getLastBoostPercent() {
        return lastBoostPercent;
    }

    public boolean isCurrentlyPlaying() {
        return player != null && player.isPlaying();
    }

    /**
     * Smoothly ducks ExoPlayer output to 15% while Voice Assistant X listens or speaks,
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
                    player.setVolume(Math.min(preDuckVolume, 0.15f));
                } else if (voiceDucked) {
                    voiceDucked = false;
                    player.setVolume(Math.max(0.2f, Math.min(1.0f, preDuckVolume)));
                }
            } catch (Throwable t) {
                Log.w(TAG, "Failed updating ExoPlayer voice ducking", t);
            }
        });
    }

    /**
     * Executes instant voice transport commands directly on ExoPlayer so screen-off
     * "Hello X" / "Halo X" commands work reliably even if WebView is suspended.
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
        if (player != null) {
            TaktPlaybackStore.save(this, player);
        }
        releaseAudioEffects();
        prefetchExecutor.shutdownNow();
        radioExecutor.shutdownNow();
        retryExecutor.shutdownNow();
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
