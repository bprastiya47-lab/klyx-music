package __TAKT_PACKAGE__;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.media.app.NotificationCompat.MediaStyle;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;

public class TaktAudioService extends Service {
    private static final String TAG = "TAKT";
    public static final String CHANNEL_ID = "takt_media_channel";
    private static final int NOTIFICATION_ID = 1001;
    private static final int MAX_COVER_DIM_PX = 512;
    private static final int MAX_COVER_BYTES = 4 * 1024 * 1024;
    private static final long WAKELOCK_TIMEOUT_MS = 10L * 60L * 1000L;
    private static final long WAKELOCK_RENEW_INTERVAL_MS = 5L * 60L * 1000L;

    public static final String ACTION_PREV = "com.takt.ACTION_PREV";
    public static final String ACTION_PLAY_PAUSE = "com.takt.ACTION_PLAY_PAUSE";
    public static final String ACTION_NEXT = "com.takt.ACTION_NEXT";
    public static final String ACTION_STOP = "com.takt.ACTION_STOP";
    public static final String ACTION_SYNC = "com.takt.ACTION_SYNC";

    public static final String EXTRA_TITLE = "extra_title";
    public static final String EXTRA_ARTIST = "extra_artist";
    public static final String EXTRA_COVER_URL = "extra_cover_url";
    public static final String EXTRA_PLAYING = "extra_playing";

    public static volatile TaktAudioService instance;

    private MediaSessionCompat mediaSession;
    private PowerManager.WakeLock wakeLock;
    private volatile long lastWakeLockAcquireElapsed = 0L;
    private AudioManager audioManager;
    private AudioFocusRequest focusRequest;
    private AudioManager.OnAudioFocusChangeListener focusChangeListener;
    private final ExecutorService coverExecutor = Executors.newSingleThreadExecutor();
    private final AtomicLong coverRequestSeq = new AtomicLong(0L);

    private String currentTitle = "TAKT Music";
    private String currentArtist = "Siap memutar lagu";
    private String lastCoverUrl = "";
    private Bitmap currentCover = null;
    private volatile boolean isPlaying = false;
    private volatile boolean wasPausedByTransientFocusLoss = false;
    private boolean hasPostedNotification = false;
    private boolean noisyReceiverRegistered = false;
    private volatile long currentPositionMs = 0L;
    private volatile long currentDurationMs = -1L;

    private final BroadcastReceiver becomingNoisyReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent != null ? intent.getAction() : null)) {
                if (isPlaying) {
                    Log.i(TAG, "Audio becoming noisy (headset disconnected), pausing playback");
                    dispatchToWeb("pause");
                }
            }
        }
    };

    public boolean isCurrentlyPlaying() {
        return isPlaying;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        ensureNotificationChannel();

        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "TAKT:AudioWakeLock");
            wakeLock.setReferenceCounted(false);
        }

        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        focusChangeListener = focusChange -> {
            switch (focusChange) {
                case AudioManager.AUDIOFOCUS_LOSS:
                    wasPausedByTransientFocusLoss = false;
                    releaseWakeLock();
                    dispatchToWeb("pause");
                    break;
                case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT:
                    if (isPlaying) {
                        wasPausedByTransientFocusLoss = true;
                        dispatchToWeb("pause");
                    }
                    break;
                case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK:
                    dispatchToWeb("duck");
                    break;
                case AudioManager.AUDIOFOCUS_GAIN:
                    dispatchToWeb("unduck");
                    if (wasPausedByTransientFocusLoss) {
                        wasPausedByTransientFocusLoss = false;
                        dispatchToWeb("play");
                    }
                    break;
                default:
                    break;
            }
        };

        try {
            IntentFilter noisyFilter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(becomingNoisyReceiver, noisyFilter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                registerReceiver(becomingNoisyReceiver, noisyFilter);
            }
            noisyReceiverRegistered = true;
        } catch (Throwable t) {
            Log.w(TAG, "Failed to register ACTION_AUDIO_BECOMING_NOISY receiver", t);
        }

        mediaSession = new MediaSessionCompat(this, "TaktMediaSession");
        mediaSession.setCallback(new MediaSessionCompat.Callback() {
            @Override
            public void onPlay() {
                dispatchToWeb("play");
            }

            @Override
            public void onPause() {
                wasPausedByTransientFocusLoss = false;
                dispatchToWeb("pause");
            }

            @Override
            public void onSkipToNext() {
                dispatchToWeb("next");
            }

            @Override
            public void onSkipToPrevious() {
                dispatchToWeb("prev");
            }

            @Override
            public void onStop() {
                handleStop();
            }

            @Override
            public void onSeekTo(long posMs) {
                long clamped = Math.max(0L, posMs);
                long dur = currentDurationMs;
                if (dur > 0L && clamped > dur) {
                    clamped = dur;
                }
                currentPositionMs = clamped;
                pushPlaybackState();
                dispatchToWeb("seek:" + clamped);
            }
        });
        mediaSession.setActive(true);
    }

    private void ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) {
                NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    "TAKT Media Player",
                    NotificationManager.IMPORTANCE_LOW
                );
                ch.setShowBadge(false);
                ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                nm.createNotificationChannel(ch);
            }
        }
    }

    private synchronized void acquireOrRenewWakeLock() {
        if (wakeLock == null) return;
        long now = SystemClock.elapsedRealtime();
        if (!wakeLock.isHeld() || (now - lastWakeLockAcquireElapsed) >= WAKELOCK_RENEW_INTERVAL_MS) {
            try {
                wakeLock.acquire(WAKELOCK_TIMEOUT_MS);
                lastWakeLockAcquireElapsed = now;
            } catch (Throwable t) {
                Log.w(TAG, "WakeLock acquire failed", t);
            }
        }
    }

    private synchronized void releaseWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Throwable t) {
                Log.w(TAG, "WakeLock release failed", t);
            }
        }
        lastWakeLockAcquireElapsed = 0L;
    }

    private void requestAudioFocus() {
        if (audioManager == null || focusChangeListener == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build();
                focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(attrs)
                    .setOnAudioFocusChangeListener(focusChangeListener)
                    .build();
                audioManager.requestAudioFocus(focusRequest);
            } else {
                audioManager.requestAudioFocus(
                    focusChangeListener,
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN
                );
            }
        } catch (Throwable t) {
            Log.w(TAG, "requestAudioFocus failed", t);
        }
    }

    private void abandonAudioFocus() {
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (focusRequest != null) {
                    audioManager.abandonAudioFocusRequest(focusRequest);
                }
            } else if (focusChangeListener != null) {
                audioManager.abandonAudioFocus(focusChangeListener);
            }
        } catch (Throwable t) {
            Log.w(TAG, "abandonAudioFocus failed", t);
        }
    }

    private void dispatchToWeb(String cmd) {
        MainActivity act = MainActivity.instance;
        if (act != null) {
            act.sendMediaCommand(cmd);
        }
    }

    public synchronized void handleStop() {
        isPlaying = false;
        wasPausedByTransientFocusLoss = false;
        hasPostedNotification = false;
        currentPositionMs = 0L;
        releaseWakeLock();
        abandonAudioFocus();
        pushPlaybackState();
        dispatchToWeb("stop");
        try {
            stopForeground(true);
        } catch (Throwable t) {
            Log.w(TAG, "stopForeground failed", t);
        }
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(NOTIFICATION_ID);
        }
        stopSelf();
    }

    public synchronized void updateTiming(long pos, long dur) {
        long normalizedDur = dur > 0L ? dur : -1L;
        long clampedPos = Math.max(0L, pos);
        if (normalizedDur > 0L && clampedPos > normalizedDur) {
            clampedPos = normalizedDur;
        }
        boolean durationChanged = (normalizedDur != this.currentDurationMs);
        this.currentPositionMs = clampedPos;
        this.currentDurationMs = normalizedDur;

        if (isPlaying) {
            acquireOrRenewWakeLock();
        }

        pushPlaybackState();
        if (durationChanged) {
            pushMetadata();
        }
    }

    public synchronized void updateMedia(String title, String artist, String coverUrl, boolean playing) {
        String nextTitle = (title != null && !title.isEmpty()) ? title : this.currentTitle;
        String nextArtist = (artist != null && !artist.isEmpty()) ? artist : this.currentArtist;
        boolean trackChanged = !nextTitle.equals(this.currentTitle) || !nextArtist.equals(this.currentArtist);
        boolean stateChanged = (playing != this.isPlaying);

        this.currentTitle = nextTitle;
        this.currentArtist = nextArtist;
        this.isPlaying = playing;

        if (playing) {
            wasPausedByTransientFocusLoss = false;
            requestAudioFocus();
            acquireOrRenewWakeLock();
        } else {
            releaseWakeLock();
        }

        if (trackChanged) {
            this.currentPositionMs = 0L;
            this.currentDurationMs = -1L;
        }

        boolean coverRequested = false;
        if (coverUrl != null && !coverUrl.isEmpty() && !coverUrl.equals(lastCoverUrl)) {
            lastCoverUrl = coverUrl;
            coverRequested = true;
            final String requestedUrl = coverUrl;
            final long reqId = coverRequestSeq.incrementAndGet();
            coverExecutor.execute(() -> {
                Bitmap bmp = fetchScaledCoverBitmap(requestedUrl);
                if (bmp != null && reqId == coverRequestSeq.get()) {
                    synchronized (TaktAudioService.this) {
                        if (requestedUrl.equals(lastCoverUrl)) {
                            currentCover = bmp;
                            pushMetadata();
                            rebuildNotification();
                        }
                    }
                }
            });
        } else if ((coverUrl == null || coverUrl.isEmpty()) && trackChanged) {
            coverRequestSeq.incrementAndGet();
            lastCoverUrl = "";
            currentCover = null;
        }

        if (trackChanged || stateChanged || !hasPostedNotification || coverRequested) {
            pushMetadata();
            pushPlaybackState();
            rebuildNotification();
        }
    }

    private Bitmap fetchScaledCoverBitmap(String urlString) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(urlString).openConnection();
            conn.setConnectTimeout(4000);
            conn.setReadTimeout(4000);
            conn.setInstanceFollowRedirects(true);
            int status = conn.getResponseCode();
            if (status < 200 || status >= 300) {
                return null;
            }
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int total = 0;
            try (InputStream in = conn.getInputStream()) {
                int read;
                while ((read = in.read(buffer)) != -1) {
                    total += read;
                    if (total > MAX_COVER_BYTES) {
                        Log.w(TAG, "Cover image exceeded 4MB cap, skipping");
                        return null;
                    }
                    baos.write(buffer, 0, read);
                }
            }
            byte[] data = baos.toByteArray();
            if (data.length == 0) return null;

            BitmapFactory.Options boundsOpts = new BitmapFactory.Options();
            boundsOpts.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(data, 0, data.length, boundsOpts);
            if (boundsOpts.outWidth <= 0 || boundsOpts.outHeight <= 0) {
                return null;
            }

            int inSampleSize = 1;
            int maxDim = Math.max(boundsOpts.outWidth, boundsOpts.outHeight);
            while ((maxDim / inSampleSize) > MAX_COVER_DIM_PX) {
                inSampleSize *= 2;
            }

            BitmapFactory.Options decodeOpts = new BitmapFactory.Options();
            decodeOpts.inSampleSize = inSampleSize;
            decodeOpts.inPreferredConfig = Bitmap.Config.RGB_565;
            return BitmapFactory.decodeByteArray(data, 0, data.length, decodeOpts);
        } catch (Throwable t) {
            Log.w(TAG, "Failed to decode cover artwork", t);
            return null;
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private PendingIntent actionIntent(String action, int reqCode) {
        Intent i = new Intent(this, TaktAudioService.class);
        i.setAction(action);
        return PendingIntent.getService(
            this,
            reqCode,
            i,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private void pushMetadata() {
        if (mediaSession == null) return;
        long dur = currentDurationMs > 0L ? currentDurationMs : -1L;
        MediaMetadataCompat.Builder meta = new MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, currentTitle)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, currentArtist)
            .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, dur);
        if (currentCover != null) {
            meta.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, currentCover);
        }
        mediaSession.setMetadata(meta.build());
    }

    private void pushPlaybackState() {
        if (mediaSession == null) return;
        int state = isPlaying ? PlaybackStateCompat.STATE_PLAYING : PlaybackStateCompat.STATE_PAUSED;
        long actions = PlaybackStateCompat.ACTION_PLAY
            | PlaybackStateCompat.ACTION_PAUSE
            | PlaybackStateCompat.ACTION_PLAY_PAUSE
            | PlaybackStateCompat.ACTION_SKIP_TO_NEXT
            | PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS
            | PlaybackStateCompat.ACTION_SEEK_TO
            | PlaybackStateCompat.ACTION_STOP;
        float speed = state == PlaybackStateCompat.STATE_PLAYING ? 1.0f : 0f;
        long pos = Math.max(0L, currentPositionMs);
        if (currentDurationMs > 0L && pos > currentDurationMs) {
            pos = currentDurationMs;
        }
        mediaSession.setPlaybackState(
            new PlaybackStateCompat.Builder()
                .setActions(actions)
                .setState(state, pos, speed, SystemClock.elapsedRealtime())
                .build()
        );
    }

    private Notification buildNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent contentPi = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_IMMUTABLE
        );

        int playPauseIcon = isPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play;
        String playPauseLabel = isPlaying ? "Pause" : "Play";

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(currentTitle)
            .setContentText(currentArtist)
            .setSubText("TAKT")
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setLargeIcon(currentCover)
            .setContentIntent(contentPi)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true)
            .setOngoing(isPlaying)
            .addAction(android.R.drawable.ic_media_previous, "Previous", actionIntent(ACTION_PREV, 1))
            .addAction(playPauseIcon, playPauseLabel, actionIntent(ACTION_PLAY_PAUSE, 2))
            .addAction(android.R.drawable.ic_media_next, "Next", actionIntent(ACTION_NEXT, 3))
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop", actionIntent(ACTION_STOP, 4))
            .setStyle(
                new MediaStyle()
                    .setMediaSession(mediaSession.getSessionToken())
                    .setShowActionsInCompactView(0, 1, 2)
            );
        return builder.build();
    }

    private void promoteToForeground(Notification notif) {
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTIFICATION_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(NOTIFICATION_ID, notif);
            }
            hasPostedNotification = true;
        } catch (Throwable t) {
            Log.e(TAG, "startForeground failed", t);
        }
    }

    private void rebuildNotification() {
        Notification notif = buildNotification();
        hasPostedNotification = true;
        try {
            if (isPlaying) {
                promoteToForeground(notif);
            } else {
                stopForeground(false);
                NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                if (nm != null) {
                    nm.notify(NOTIFICATION_ID, notif);
                }
            }
        } catch (Throwable t) {
            Log.w(TAG, "rebuildNotification failed", t);
        }
    }

    public synchronized void refreshNotificationIfActive() {
        if (hasPostedNotification || isPlaying) {
            pushMetadata();
            pushPlaybackState();
            rebuildNotification();
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        // Always enter foreground immediately to satisfy Android's 5-second FGS contract
        promoteToForeground(buildNotification());

        if (intent != null && intent.getAction() != null) {
            switch (intent.getAction()) {
                case ACTION_SYNC: {
                    String title = intent.getStringExtra(EXTRA_TITLE);
                    String artist = intent.getStringExtra(EXTRA_ARTIST);
                    String coverUrl = intent.getStringExtra(EXTRA_COVER_URL);
                    boolean playing = intent.getBooleanExtra(EXTRA_PLAYING, true);
                    updateMedia(title, artist, coverUrl, playing);
                    break;
                }
                case ACTION_PREV:
                    dispatchToWeb("prev");
                    break;
                case ACTION_PLAY_PAUSE:
                    dispatchToWeb("toggle");
                    break;
                case ACTION_NEXT:
                    dispatchToWeb("next");
                    break;
                case ACTION_STOP:
                    handleStop();
                    return START_NOT_STICKY;
                default:
                    break;
            }
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        releaseWakeLock();
        abandonAudioFocus();
        if (noisyReceiverRegistered) {
            try {
                unregisterReceiver(becomingNoisyReceiver);
            } catch (Throwable t) {
                Log.w(TAG, "Failed to unregister noisy receiver", t);
            }
            noisyReceiverRegistered = false;
        }
        coverExecutor.shutdownNow();
        if (mediaSession != null) {
            mediaSession.release();
            mediaSession = null;
        }
        instance = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
