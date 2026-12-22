package __TAKT_PACKAGE__;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFocusRequest;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.util.Log;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Native Android Foreground Microphone Service for ReFourX Voice Assistant "X".
 *
 * Enables screen-off & pocket hands-free voice control via TWO triggers:
 * 1. Zero-touch continuous wake-word standby ("Hello X", "Halo X", "Hey X", "Hai X")
 *    — requires user opt-in + RECORD_AUDIO permission + Android 14+ FOREGROUND_SERVICE_MICROPHONE.
 * 2. On-demand hardware TWS / wired headset trigger or Notification "Bicara" action
 *    — works even when continuous standby is disabled.
 *
 * Instant playback controls (next, prev, pause, play, repeat, volume, what's playing) execute
 * directly on TaktPlaybackService's ExoPlayer so they work 100% reliably while screen is off
 * and WebView is suspended. Online song search / playlist / mood / like / block commands are
 * dispatched to TaktPlayerPlugin with buffered delivery.
 */
public class ReFourXVoiceService extends Service implements RecognitionListener, TextToSpeech.OnInitListener {
    private static final String TAG = "ReFourXVoice";
    private static final String CHANNEL_ID = "refourx_voice_standby";
    private static final int NOTIFICATION_ID = 4107;
    private static final String PREFS_NAME = "takt_playback_store";
    private static final String KEY_STANDBY_ENABLED = "voice_screen_off_standby_v1";
    private static final String KEY_VOICE_LANGUAGE = "voice_screen_off_lang_v1";
    private static final String KEY_VOICE_GENDER = "voice_leo_gender_v1";
    private static final String KEY_NO_SLEEP_ENABLED = "voice_leo_no_sleep_v1";
    public static final String DEFAULT_VOICE_GENDER = "male";

    public static final String ACTION_START_STANDBY = "id.my.ohternyatapedia.takt.VOICE_START_STANDBY";
    public static final String ACTION_STOP_STANDBY = "id.my.ohternyatapedia.takt.VOICE_STOP_STANDBY";
    public static final String ACTION_TRIGGER_ACTIVE = "id.my.ohternyatapedia.takt.VOICE_TRIGGER_ACTIVE";
    public static final String ACTION_CANCEL_ACTIVE = "id.my.ohternyatapedia.takt.VOICE_CANCEL_ACTIVE";
    public static final String ACTION_SET_NO_SLEEP = "id.my.ohternyatapedia.takt.VOICE_SET_NO_SLEEP";
    public static final String EXTRA_LANGUAGE = "language";
    public static final String EXTRA_TRIGGER_SOURCE = "trigger_source";
    public static final String EXTRA_NO_SLEEP = "no_sleep";

    private static final long ACTIVE_WINDOW_TIMEOUT_MS = 14_000L;
    private static final long STANDBY_WAKELOCK_RENEW_MS = 10L * 60L * 1000L;
    private static final long STANDBY_WAKELOCK_RENEW_INTERVAL_MS = 4L * 60L * 1000L;
    @SuppressWarnings("unused")
    private static final long STANDBY_POST_CAPTURE_COOLDOWN_MS = 450L;
    private static final long STANDBY_FAST_POST_CAPTURE_COOLDOWN_MS = 260L;
    private static final long STANDBY_ACTIVE_BREATHER_MS = 350L;
    private static final long STANDBY_VAD_HANDOVER_DELAY_MS = 120L;
    private static final long STANDBY_RECOGNIZER_WATCHDOG_MS = 18_000L;
    private static final long STANDBY_END_OF_SPEECH_WATCHDOG_MS = 4_800L;
    private static final long PARTIAL_WAKE_SETTLE_MS = 240L;
    private static final long STANDBY_FALLBACK_POLL_MS = 5_500L;
    private static final long MAX_BACKOFF_MS = 5_000L;
    private static final long CALL_PAUSE_RETRY_MS = 5_000L;
    private static final int LOW_BATTERY_PAUSE_THRESHOLD_PCT = 15;
    private static final int MAX_CONSECUTIVE_NO_MATCH = 3;
    private static final long STANDBY_NO_MATCH_COOLDOWN_MS = 1_500L;

    // Privacy invariant: voice command audio buffers are strictly transient in RAM and NEVER persisted to disk
    private static final boolean ALLOW_PERMANENT_AUDIO_DISK_SAVE = false;
    private static final float NIGHT_QUIET_TTS_VOLUME = 0.46f;
    private static final float NIGHT_QUIET_TTS_RATE = 0.98f;
    private static final float NORMAL_TTS_RATE = 1.07f;
    private static final int VAD_SAMPLE_RATE_HZ = 16_000;
    private static final int VAD_FRAME_SAMPLES = 320; // 20ms frame at 16kHz
    private static final double VAD_MIN_VOICE_RMS = 420.0;
    private static final double VAD_NOISE_MULTIPLIER = 1.65;
    private static final int VAD_TRIGGER_CONSECUTIVE_FRAMES = 3; // ~60ms crisp voice onset
    private static final double VAD_MIN_VOICE_RMS_PLAYING_SPEAKER = 620.0;
    private static final double VAD_NOISE_MULTIPLIER_PLAYING_SPEAKER = 1.75;
    private static final int VAD_TRIGGER_CONSECUTIVE_FRAMES_PLAYING = 4; // ~80ms deliberate call over speaker music
    private static final long STANDBY_PROBE_FOCUS_GRACE_MS = 1_200L;

    private static final String[] WAKE_GREETINGS_ID = new String[]{
        "Hai! Leo di sini, mau muter lagu atau cerita?",
        "Halo! Leo siap bantu, mau dengerin lagu apa atau lagi pengen ngobrol?",
        "Iya, Leo hadir! Mau putar musik favorit atau curhat santai nih?",
        "Hai hai! Leo siap dengerin, ada yang bisa Leo bantuin sekarang?"
    };
    private static final String[] WAKE_GREETINGS_EN = new String[]{
        "Hey! Leo here. Want to play a song or just chat?",
        "Hi there! Leo is listening. Want some music or feel like talking?",
        "Hey, Leo is ready! Pick a track or tell me what's on your mind.",
        "Hello! Leo here — what are we vibing to today?"
    };

    // Matches primary wake-word "Leo" (plus direct "Leo <anything>", phonetic variants & secondary "Halo X" alias)
    private static final Pattern WAKE_PREFIX_PATTERN = Pattern.compile(
        "(?i)^\\s*(?:(?:eh|uh|nah|bang|bro|tolong|coba|yo)\\s+){0,2}(?:(?:halo|hallo|helo|hello|hey|hei|hai|hi|ok|oke|okay|elo|alo|bang|bro|yo)\\s*[,:]?\\s*(?:leo|lio|lewo|leyo|liyo|liu|lelo|leow|cleo|rio|riyo|neo|theo|deo|leon|lion|(?:x|eks)|ex|exs|iks|ix|axe)\\b|(?:haloleo|haileo|heyleo|heylo|hileo|okleo|okeleo|helloleo|heloleo|halolio|hellolio|helolio|heylio|halolo|halorio|hellorio|haloneo|helloneo|hayek|haiek|haiex|halox|hellox|heyx|heix|okx|okex)\\b|(?:leo|lio|lewo|leyo|liyo|lelo|leow|cleo|rio|neo|theo|leon|lion)\\s*[,:]?\\s+)"
    );
    private static final Pattern STANDALONE_WAKE_PATTERN = Pattern.compile(
        "(?i)^\\s*(?:(?:eh|uh|nah|bang|bro|tolong|coba|yo)\\s+){0,2}(?:(?:halo|hallo|helo|hello|hey|hei|hai|hi|ok|oke|okay|elo|alo|bang|bro|yo)\\s*[,:]?\\s*(?:leo|lio|lewo|leyo|liyo|liu|lelo|leow|cleo|rio|riyo|neo|theo|deo|leon|lion|(?:x|eks)|ex|exs|iks|ix|axe)|(?:haloleo|haileo|heyleo|heylo|hileo|okleo|okeleo|helloleo|heloleo|halolio|hellolio|helolio|heylio|halolo|halorio|hellorio|haloneo|helloneo|hayek|haiek|haiex|halox|hellox|heyx|heix|okx|okex)|(?:leo|lio|lewo|leyo|liyo|lelo|leow|cleo|rio|neo|theo|leon|lion))\\s*[!.,?]*$"
    );
    // Unanchored wake-word detector so "Leo" / "Hello Leo" / "Halo Leo" STILL fires even if song lyrics or noise precede it
    private static final Pattern WAKE_ANYWHERE_PATTERN = Pattern.compile(
        "(?i)(?:^|\\b)(?:(?:halo|hallo|helo|hello|hey|hei|hai|hi|ok|oke|okay|elo|alo|bang|bro|yo)\\s*[,:]?\\s*(?:leo|lio|lewo|leyo|liyo|liu|lelo|leow|cleo|rio|riyo|neo|theo|deo|leon|lion|(?:x|eks)|ex|exs|iks|ix|axe)\\b|(?:haloleo|haileo|heyleo|heylo|hileo|okleo|okeleo|helloleo|heloleo|halolio|hellolio|helolio|heylio|halolo|halorio|hellorio|haloneo|helloneo|hayek|haiek|haiex|halox|hellox|heyx|heix|okx|okex)\\b|(?:leo|lio|lewo|leyo|liyo|lelo|leow)\\b)"
    );
    private static final Pattern EN_HINT_PATTERN = Pattern.compile(
        "(?i)\\b(hello|hey|hi|next|skip|previous|prev|back|restart|repeat|pause|stop|play|resume|volume|louder|quieter|mute|like|favorite|block|what|who|song|playing|search|find|titled|playlist|joke|bored|morning|advice)\\b"
    );
    private static final Pattern ID_HINT_PATTERN = Pattern.compile(
        "(?i)\\b(halo|hai|lanjut|berikutnya|lewati|sebelumnya|lagu|ulang|berhenti|jeda|putar|setel|stel|dengerin|naik|turun|besarkan|kecilkan|bisukan|favorit|suka|blokir|ini|apa|cari|carikan|cariin|berjudul|siapa|kabar|bosen|gabut|cerita|curhat)\\b"
    );

    private static volatile ReFourXVoiceService activeService = null;
    private static volatile boolean standbyRunning = false;
    private static volatile boolean activeListening = false;
    private static volatile boolean standbyProbeActive = false;
    private static volatile long standbyProbeEndedAtMs = 0L;
    private static volatile boolean ttsSpeakingGlobal = false;
    private static volatile boolean appInForeground = false;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService voiceSearchExecutor = Executors.newSingleThreadExecutor();
    private SpeechRecognizer speechRecognizer;
    private TextToSpeech tts;
    private volatile boolean ttsReady = false;
    private volatile boolean ttsSpeaking = false;
    private PowerManager.WakeLock standbyWakeLock;
    private PowerManager.WakeLock commandWakeLock;
    private AudioManager audioManager;
    private boolean btScoActive = false;

    private final Object vadLock = new Object();
    private volatile boolean vadRunning = false;
    private Thread vadThread;
    private AudioRecord activeAudioRecord;

    private boolean standbyEnabled = false;
    private volatile boolean noSleepEnabled = false;
    private boolean activeCommandMode = false;
    private boolean recognizerBusy = false;
    private boolean isDestroyed = false;
    private String preferredLanguage = "id-ID";
    private String preferredVoiceGender = DEFAULT_VOICE_GENDER;
    private long currentBackoffMs = 2_000L;
    private long lastWakeProcessedMs = 0L;
    private int wakeGreetingCounter = 0;
    private int activeRetryCount = 0;
    private int consecutiveStandbyNoMatch = 0;
    private volatile boolean deepIdleVadRequested = false;
    private volatile boolean batteryOrPowerSavePaused = false;
    private boolean batteryReceiverRegistered = false;
    private boolean screenReceiverRegistered = false;
    private String pendingPartialWakeText = null;
    private String pendingPartialWakeLang = null;
    private String pendingPartialOneBreathText = null;
    private String lastActivePartialText = null;
    private Object ttsAudioFocusRequest;
    private boolean ttsAudioFocusHeld = false;
    private final AudioManager.OnAudioFocusChangeListener ttsFocusChangeListener = focusChange -> {};

    private final BroadcastReceiver batteryAndPowerSaveReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            evaluateBatteryAndPowerSaveState(intent);
        }
    };

    private final BroadcastReceiver screenStateReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || intent.getAction() == null || isDestroyed || !standbyEnabled) return;
            if (Intent.ACTION_SCREEN_OFF.equals(intent.getAction())) {
                mainHandler.post(() -> {
                    if (isDestroyed || !standbyEnabled) return;
                    acquireStandbyWakeLock();
                    if (!activeCommandMode && !recognizerBusy && !vadRunning) {
                        scheduleStandbyMonitoring(350L);
                    }
                });
            } else if (Intent.ACTION_SCREEN_ON.equals(intent.getAction())) {
                mainHandler.post(() -> {
                    if (isDestroyed || !standbyEnabled) return;
                    acquireStandbyWakeLock();
                    deepIdleVadRequested = false;
                    consecutiveStandbyNoMatch = 0;
                    if (!activeCommandMode && vadRunning) {
                        stopSilentVadLoop();
                        scheduleStandbyMonitoring(STANDBY_VAD_HANDOVER_DELAY_MS);
                    } else if (!activeCommandMode && !recognizerBusy) {
                        scheduleStandbyMonitoring(250L);
                    }
                });
            }
        }
    };

    private final Runnable restartRecognizerTask = this::startRecognitionCycle;
    private final Runnable startStandbyMonitorTask = this::beginStandbyMonitoring;
    private final Runnable activeTimeoutTask = () -> {
        if (activeCommandMode) {
            Log.d(TAG, "Active listening window timed out; restoring volume");
            exitActiveCommandMode(false);
        }
    };
    private final Runnable recognizerWatchdogTask = () -> {
        if (isDestroyed || !standbyEnabled || activeCommandMode) return;
        if (recognizerBusy) {
            Log.w(TAG, "Standby SpeechRecognizer stalled silently; recreating and resuming");
            destroySpeechRecognizer();
            acquireStandbyWakeLock();
            scheduleStandbyMonitoring(250L);
        }
    };
    private final Runnable wakeLockRenewTask = new Runnable() {
        @Override
        public void run() {
            if (isDestroyed || !standbyEnabled || (batteryOrPowerSavePaused && !noSleepEnabled)) return;
            acquireStandbyWakeLock();
            mainHandler.postDelayed(this, STANDBY_WAKELOCK_RENEW_INTERVAL_MS);
        }
    };
    private final Runnable pendingPartialWakeTask = () -> {
        if (isDestroyed || !standbyEnabled || activeCommandMode) return;
        String wakeText = pendingPartialWakeText;
        String wakeLang = pendingPartialWakeLang;
        pendingPartialWakeText = null;
        pendingPartialWakeLang = null;
        if (wakeText != null && !wakeText.isEmpty()) {
            long now = System.currentTimeMillis();
            if ((now - lastWakeProcessedMs) > 1_500L) {
                lastWakeProcessedMs = now;
                Log.i(TAG, "Confirmed settled partial wake word: " + wakeText);
                enterActiveCommandMode(true, wakeText, wakeLang);
            }
        }
    };

    public static void setAppForeground(boolean foreground) {
        appInForeground = foreground;
        ReFourXVoiceService svc = activeService;
        if (svc != null && !svc.isDestroyed && svc.standbyEnabled && !svc.activeCommandMode) {
            svc.mainHandler.post(() -> {
                if (svc.isDestroyed || !svc.standbyEnabled || svc.activeCommandMode) return;
                if (foreground) {
                    svc.deepIdleVadRequested = false;
                    svc.consecutiveStandbyNoMatch = 0;
                    if (svc.vadRunning) {
                        svc.stopSilentVadLoop();
                        svc.scheduleStandbyMonitoring(STANDBY_VAD_HANDOVER_DELAY_MS);
                    } else if (!svc.recognizerBusy) {
                        svc.scheduleStandbyMonitoring(250L);
                    }
                } else {
                    svc.acquireStandbyWakeLock();
                    if (!svc.recognizerBusy && !svc.vadRunning) {
                        svc.scheduleStandbyMonitoring(300L);
                    }
                }
            });
        }
    }

    public static boolean isStandbyRunning() {
        return standbyRunning;
    }

    public static boolean isCurrentlyListening() {
        return activeListening;
    }

    public static boolean isStandbyProbeInProgress() {
        if (activeListening) return false;
        if (standbyProbeActive) return true;
        return standbyProbeEndedAtMs > 0L
            && (System.currentTimeMillis() - standbyProbeEndedAtMs) < STANDBY_PROBE_FOCUS_GRACE_MS;
    }

    public static boolean isTtsSpeakingNow() {
        return ttsSpeakingGlobal;
    }

    public static String normalizeVoiceGender(@Nullable String raw) {
        if (raw == null) return DEFAULT_VOICE_GENDER;
        String clean = raw.trim().toLowerCase(Locale.ROOT);
        if ("female".equals(clean) || "system".equals(clean) || "male".equals(clean)) {
            return clean;
        }
        return DEFAULT_VOICE_GENDER;
    }

    public static String getVoiceGenderPreference(Context context) {
        if (context == null) return DEFAULT_VOICE_GENDER;
        SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        return normalizeVoiceGender(prefs.getString(KEY_VOICE_GENDER, DEFAULT_VOICE_GENDER));
    }

    public static void saveVoiceGenderPreference(Context context, @Nullable String gender) {
        String normalized = normalizeVoiceGender(gender);
        if (context != null) {
            context.getApplicationContext()
                .getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                .edit()
                .putString(KEY_VOICE_GENDER, normalized)
                .apply();
        }
        ReFourXVoiceService svc = activeService;
        if (svc != null && !svc.isDestroyed) {
            svc.preferredVoiceGender = normalized;
        }
    }

    /**
     * Selects a high-quality Neural/Natural male (default for Leo), female, or system TTS Voice
     * on Android API 21+, skipping uninstalled packs and using light non-robotic pitch calibration.
     */
    public static void applyLeoTtsVoice(TextToSpeech engine, Locale loc, @Nullable String genderPref) {
        if (engine == null) return;
        String gender = normalizeVoiceGender(genderPref);
        try {
            engine.setLanguage(loc);
        } catch (Throwable ignored) {}

        if ("system".equals(gender)) {
            try {
                engine.setPitch(1.0f);
            } catch (Throwable ignored) {}
            return;
        }

        boolean wantMale = "male".equals(gender);
        boolean matchedTargetVoice = false;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            try {
                Set<Voice> voices = engine.getVoices();
                if (voices != null && !voices.isEmpty()) {
                    String langCode = loc.getLanguage().toLowerCase(Locale.ROOT);
                    String countryCode = loc.getCountry().toLowerCase(Locale.ROOT);
                    Voice bestVoice = null;
                    int bestScore = Integer.MIN_VALUE;
                    boolean bestMatchedGender = false;

                    for (Voice v : voices) {
                        if (v == null || v.getLocale() == null) continue;
                        Set<String> features = v.getFeatures();
                        if (features != null && features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) {
                            continue;
                        }
                        String vLang = v.getLocale().getLanguage().toLowerCase(Locale.ROOT);
                        if (!vLang.equals(langCode)) continue;

                        String name = v.getName() != null ? v.getName().toLowerCase(Locale.ROOT) : "";
                        int score = 0;
                        if (v.getLocale().getCountry().toLowerCase(Locale.ROOT).equals(countryCode)) {
                            score += 12;
                        }

                        // Strongly reward high-quality & Neural/WaveNet voices for natural human intonation
                        int quality = v.getQuality();
                        if (quality >= Voice.QUALITY_VERY_HIGH) {
                            score += 35;
                        } else if (quality >= Voice.QUALITY_HIGH) {
                            score += 20;
                        }
                        if (name.contains("neural") || name.contains("wavenet") || name.contains("natural")
                            || name.contains("-network")) {
                            score += 18;
                        }
                        if (!v.isNetworkConnectionRequired()) {
                            score += 10;
                        }

                        boolean isMaleHint = name.contains("id-id-x-dfz")
                            || name.contains("id-id-x-ide")
                            || name.contains("en-us-x-iom")
                            || name.contains("en-us-x-iol")
                            || name.contains("en-us-x-iob")
                            || name.contains("en-us-x-tpd")
                            || name.contains("en-gb-x-rjs")
                            || name.contains("en-gb-x-gbd")
                            || name.contains("en-au-x-aub")
                            || name.contains("ardi")
                            || name.contains("andika")
                            || name.contains("pria")
                            || name.contains("laki")
                            || name.contains("male")
                            || name.contains("guy")
                            || name.contains("david")
                            || name.contains("daniel")
                            || name.contains("ryan")
                            || name.contains("mark");

                        boolean isFemaleHint = name.contains("id-id-x-idc")
                            || name.contains("id-id-x-idd")
                            || name.contains("en-us-x-sfg")
                            || name.contains("en-us-x-tpf")
                            || name.contains("en-us-x-iog")
                            || name.contains("en-gb-x-gba")
                            || name.contains("en-gb-x-gbc")
                            || name.contains("gadis")
                            || name.contains("damayanti")
                            || name.contains("wanita")
                            || name.contains("female")
                            || name.contains("samantha")
                            || name.contains("aria")
                            || name.contains("jenny");

                        boolean matchesTarget = false;
                        if (wantMale) {
                            if (isMaleHint && !isFemaleHint) {
                                score += 60;
                                matchesTarget = true;
                            } else if (isFemaleHint) {
                                score -= 40;
                            }
                        } else {
                            if (isFemaleHint) {
                                score += 60;
                                matchesTarget = true;
                            } else if (isMaleHint) {
                                score -= 40;
                            }
                        }

                        if (score > bestScore) {
                            bestScore = score;
                            bestVoice = v;
                            bestMatchedGender = matchesTarget;
                        }
                    }

                    if (bestVoice != null && bestScore >= 20) {
                        engine.setVoice(bestVoice);
                        matchedTargetVoice = bestMatchedGender;
                    }
                }
            } catch (Throwable t) {
                Log.w(TAG, "Android TTS voice selection fallback", t);
            }
        }

        try {
            if (wantMale) {
                // Light, relaxed male calibration (never drops below 0.94 to avoid robotic/metallic distortion)
                engine.setPitch(matchedTargetVoice ? 1.01f : 0.94f);
            } else {
                engine.setPitch(matchedTargetVoice ? 1.03f : 1.06f);
            }
        } catch (Throwable ignored) {}
    }

    public static String prepareNativeNaturalTtsText(String rawText, String lang) {
        if (rawText == null) return "";
        boolean isEn = "en-US".equalsIgnoreCase(lang);
        String cleaned = rawText
            .replaceAll("[*_`~#]+", "")
            .replaceAll("\\s*[·•|—–]\\s*", ", ")
            .replaceAll("\\bEQ\\b", "equalizer")
            .replaceAll("\\bBPM\\b", "B P M")
            .replaceAll("(\\d+(?:[.,]\\d+)?)\\s*%", isEn ? "$1 percent" : "$1 persen")
            .replaceAll("\\s*&\\s*", isEn ? " and " : " dan ")
            .replaceAll("\\s+", " ")
            .trim();
        return cleaned;
    }

    public static boolean isStandbyPreferenceEnabled(Context context) {
        if (context == null) return false;
        SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        return prefs.getBoolean(KEY_STANDBY_ENABLED, false);
    }

    public static void saveStandbyPreference(Context context, boolean enabled, @Nullable String language) {
        if (context == null) return;
        SharedPreferences.Editor ed = context
            .getApplicationContext()
            .getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
            .edit();
        ed.putBoolean(KEY_STANDBY_ENABLED, enabled);
        if (language != null && !language.trim().isEmpty()) {
            ed.putString(KEY_VOICE_LANGUAGE, language.trim());
        }
        ed.apply();
    }

    public static boolean isNoSleepPreferenceEnabled(Context context) {
        if (context == null) return false;
        SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        return prefs.getBoolean(KEY_NO_SLEEP_ENABLED, false);
    }

    public static void saveNoSleepPreference(Context context, boolean enabled) {
        if (context == null) return;
        context
            .getApplicationContext()
            .getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_NO_SLEEP_ENABLED, enabled)
            .apply();
    }

    public static void setNoSleepEnabled(Context context, boolean enabled) {
        saveNoSleepPreference(context, enabled);
        ReFourXVoiceService svc = activeService;
        if (svc != null && !svc.isDestroyed) {
            svc.mainHandler.post(() -> {
                if (svc.isDestroyed) return;
                svc.applyNoSleepMode(enabled);
            });
        }
    }

    private String getStandbyNotificationText() {
        return noSleepEnabled
            ? "Leo No Sleep aktif · Ucapkan \"Leo\" kapan saja"
            : "Siaga senyap · Ucapkan \"Leo\" atau \"Halo Leo\" kapan saja";
    }

    private void applyNoSleepMode(boolean enabled) {
        noSleepEnabled = enabled;
        deepIdleVadRequested = false;
        consecutiveStandbyNoMatch = 0;
        if (enabled) {
            batteryOrPowerSavePaused = false;
            currentBackoffMs = STANDBY_FAST_POST_CAPTURE_COOLDOWN_MS;
        }
        if (standbyEnabled && !isDestroyed) {
            if (enabled) {
                standbyRunning = true;
                acquireStandbyWakeLock();
                mainHandler.removeCallbacks(wakeLockRenewTask);
                mainHandler.postDelayed(wakeLockRenewTask, STANDBY_WAKELOCK_RENEW_INTERVAL_MS);
            }
            if (!activeCommandMode) {
                updateNotification(getStandbyNotificationText());
                if (enabled) {
                    if (vadRunning) {
                        stopSilentVadLoop();
                        scheduleStandbyMonitoring(STANDBY_VAD_HANDOVER_DELAY_MS);
                    } else if (!recognizerBusy) {
                        scheduleStandbyMonitoring(STANDBY_FAST_POST_CAPTURE_COOLDOWN_MS);
                    }
                    TaktPlayerPlugin.dispatchNativeVoiceStatus(true, false, getDetectedAudioRoute(this), "standby");
                } else {
                    evaluateBatteryAndPowerSaveState(null);
                }
            }
        }
    }

    public static String getDetectedAudioRoute(Context context) {
        if (context == null) return "speaker";
        try {
            AudioManager am = (AudioManager) context.getApplicationContext().getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return "speaker";
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                AudioDeviceInfo[] inputs = am.getDevices(AudioManager.GET_DEVICES_INPUTS);
                if (inputs != null) {
                    boolean hasWired = false;
                    for (AudioDeviceInfo dev : inputs) {
                        int type = dev.getType();
                        if (type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO
                            || (Build.VERSION.SDK_INT >= 31 && type == AudioDeviceInfo.TYPE_BLE_HEADSET)
                            || type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP) {
                            return "bluetooth_tws";
                        }
                        if (type == AudioDeviceInfo.TYPE_WIRED_HEADSET
                            || (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && type == AudioDeviceInfo.TYPE_USB_HEADSET)) {
                            hasWired = true;
                        }
                    }
                    if (hasWired) return "wired_headset";
                }
            }
        } catch (Throwable t) {
            Log.w(TAG, "Failed detecting audio input route", t);
        }
        return "speaker";
    }

    public static boolean hasRecordAudioPermission(Context context) {
        if (context == null) return false;
        return ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO)
            == PackageManager.PERMISSION_GRANTED;
    }

    public static boolean isIgnoringBatteryOptimizations(Context context) {
        if (context == null) return true;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        try {
            PowerManager pm = (PowerManager) context.getApplicationContext().getSystemService(Context.POWER_SERVICE);
            return pm != null && pm.isIgnoringBatteryOptimizations(context.getPackageName());
        } catch (Throwable t) {
            Log.w(TAG, "Failed checking battery optimization exemption", t);
            return false;
        }
    }

    public static boolean startStandby(Context context, @Nullable String language) {
        if (context == null || !hasRecordAudioPermission(context)) {
            return false;
        }
        saveStandbyPreference(context, true, language);
        // Android 14/15 FGS guard: if service is already alive, activate standby directly on its mainHandler
        // without re-calling startForegroundService() from background.
        ReFourXVoiceService svc = activeService;
        if (svc != null && !svc.isDestroyed) {
            final String resolvedLang = (language != null && !language.trim().isEmpty())
                ? language.trim()
                : svc.preferredLanguage;
            svc.mainHandler.post(() -> {
                if (svc.isDestroyed) return;
                svc.preferredLanguage = resolvedLang;
                svc.standbyEnabled = true;
                svc.noSleepEnabled = isNoSleepPreferenceEnabled(svc);
                standbyRunning = true;
                svc.deepIdleVadRequested = false;
                svc.consecutiveStandbyNoMatch = 0;
                svc.acquireStandbyWakeLock();
                svc.mainHandler.removeCallbacks(svc.wakeLockRenewTask);
                svc.mainHandler.postDelayed(svc.wakeLockRenewTask, STANDBY_WAKELOCK_RENEW_INTERVAL_MS);
                svc.updateNotification(svc.getStandbyNotificationText());
                TaktPlayerPlugin.dispatchNativeVoiceStatus(true, svc.activeCommandMode, getDetectedAudioRoute(svc), svc.activeCommandMode ? "listening" : "standby");
                if (!svc.activeCommandMode) {
                    svc.scheduleStandbyMonitoring(200L);
                }
            });
            return true;
        }
        Intent intent = new Intent(context.getApplicationContext(), ReFourXVoiceService.class);
        intent.setAction(ACTION_START_STANDBY);
        if (language != null && !language.trim().isEmpty()) {
            intent.putExtra(EXTRA_LANGUAGE, language.trim());
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.getApplicationContext().startForegroundService(intent);
            } else {
                context.getApplicationContext().startService(intent);
            }
            return true;
        } catch (Throwable t) {
            Log.e(TAG, "Failed starting ReFourXVoiceService standby", t);
            TaktPlayerPlugin.dispatchNativeVoiceStatus(
                false,
                false,
                getDetectedAudioRoute(context),
                "fgs_blocked",
                "Layanan mikrofon latar belakang dibatasi oleh Android saat ini. Buka ReFourX lalu aktifkan lagi."
            );
            return false;
        }
    }

    public static void stopStandby(Context context) {
        if (context == null) return;
        saveStandbyPreference(context, false, null);
        Intent intent = new Intent(context.getApplicationContext(), ReFourXVoiceService.class);
        intent.setAction(ACTION_STOP_STANDBY);
        try {
            context.getApplicationContext().startService(intent);
        } catch (Throwable t) {
            try {
                context.getApplicationContext().stopService(intent);
            } catch (Throwable ignored) {}
        }
    }

    public static boolean triggerActiveListening(Context context, String source) {
        return triggerActiveListening(context, source, null);
    }

    public static boolean triggerActiveListening(Context context, String source, @Nullable String language) {
        if (context == null || !hasRecordAudioPermission(context)) {
            return false;
        }
        final String resolvedSource = source != null ? source : "hardware_button";
        // Android 14/15 FGS guard: reuse live service directly so background/screen-off triggers
        // (TWS button, lockscreen mic, widget) never get rejected by startForegroundService() restrictions.
        ReFourXVoiceService svc = activeService;
        if (svc != null && !svc.isDestroyed) {
            svc.mainHandler.post(() -> {
                if (svc.isDestroyed) return;
                if (language != null && !language.trim().isEmpty()) {
                    svc.preferredLanguage = language.trim();
                }
                svc.standbyEnabled = isStandbyPreferenceEnabled(svc);
                if (svc.standbyEnabled) {
                    svc.acquireStandbyWakeLock();
                }
                boolean shouldSpeakPrompt = !"orb_tap".equals(resolvedSource)
                    && !"auto_listen_followup".equals(resolvedSource)
                    && !"lockscreen_mic".equals(resolvedSource);
                svc.updateNotification("Leo Mendengarkan perintah Anda...");
                svc.enterActiveCommandMode(shouldSpeakPrompt, null, svc.preferredLanguage);
            });
            return true;
        }
        Intent intent = new Intent(context.getApplicationContext(), ReFourXVoiceService.class);
        intent.setAction(ACTION_TRIGGER_ACTIVE);
        intent.putExtra(EXTRA_TRIGGER_SOURCE, resolvedSource);
        if (language != null && !language.trim().isEmpty()) {
            intent.putExtra(EXTRA_LANGUAGE, language.trim());
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.getApplicationContext().startForegroundService(intent);
            } else {
                context.getApplicationContext().startService(intent);
            }
            return true;
        } catch (Throwable t) {
            Log.e(TAG, "Failed triggering ReFourXVoiceService active listening", t);
            TaktPlayerPlugin.dispatchNativeVoiceStatus(
                isStandbyRunning(),
                false,
                getDetectedAudioRoute(context),
                "fgs_blocked",
                "Sistem Android membatasi mikrofon latar belakang. Buka ReFourX lalu ketuk tombol Mic lagi."
            );
            return false;
        }
    }

    public static void cancelActiveListening(Context context) {
        ReFourXVoiceService svc = activeService;
        if (svc != null && !svc.isDestroyed) {
            svc.mainHandler.post(() -> {
                svc.activeRetryCount = 0;
                svc.stopRecognitionInternal();
                if (svc.tts != null) {
                    try {
                        svc.tts.stop();
                    } catch (Throwable ignored) {}
                }
                svc.ttsSpeaking = false;
                ttsSpeakingGlobal = false;
                svc.abandonTtsAudioFocus();
                svc.exitActiveCommandMode(false);
            });
            return;
        }
        if (context == null) return;
        Intent intent = new Intent(context.getApplicationContext(), ReFourXVoiceService.class);
        intent.setAction(ACTION_CANCEL_ACTIVE);
        try {
            context.getApplicationContext().startService(intent);
        } catch (Throwable ignored) {}
    }

    @Override
    public void onCreate() {
        super.onCreate();
        activeService = this;
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        preferredLanguage = prefs.getString(KEY_VOICE_LANGUAGE, "id-ID");
        preferredVoiceGender = normalizeVoiceGender(prefs.getString(KEY_VOICE_GENDER, DEFAULT_VOICE_GENDER));
        noSleepEnabled = prefs.getBoolean(KEY_NO_SLEEP_ENABLED, false);

        try {
            IntentFilter powerFilter = new IntentFilter();
            powerFilter.addAction(Intent.ACTION_BATTERY_CHANGED);
            powerFilter.addAction(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED);
            Intent stickyBattery = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? registerReceiver(batteryAndPowerSaveReceiver, powerFilter, Context.RECEIVER_NOT_EXPORTED)
                : registerReceiver(batteryAndPowerSaveReceiver, powerFilter);
            batteryReceiverRegistered = true;
            evaluateBatteryAndPowerSaveState(stickyBattery);
        } catch (Throwable t) {
            Log.w(TAG, "Failed registering battery/power-save receiver", t);
        }

        try {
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

        ensureNotificationChannel();
        initTextToSpeech();
        initSpeechRecognizer();
    }

    @Override
    public int onStartCommand(@Nullable Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;

        if (ACTION_STOP_STANDBY.equals(action)) {
            standbyEnabled = false;
            standbyRunning = false;
            activeListening = false;
            activeRetryCount = 0;
            mainHandler.removeCallbacks(wakeLockRenewTask);
            saveStandbyPreference(this, false, null);
            exitActiveCommandMode(false);
            releaseStandbyWakeLock();
            stopRecognitionInternal();
            TaktPlayerPlugin.dispatchNativeVoiceStatus(false, false, getDetectedAudioRoute(this), "stopped");
            stopForegroundCompat();
            stopSelf();
            return START_NOT_STICKY;
        }

        if (ACTION_CANCEL_ACTIVE.equals(action)) {
            activeRetryCount = 0;
            stopRecognitionInternal();
            if (tts != null) {
                try {
                    tts.stop();
                } catch (Throwable ignored) {}
            }
            ttsSpeaking = false;
            ttsSpeakingGlobal = false;
            abandonTtsAudioFocus();
            exitActiveCommandMode(false);
            return standbyEnabled ? START_STICKY : START_NOT_STICKY;
        }

        if (ACTION_SET_NO_SLEEP.equals(action)) {
            boolean requestedNoSleep = intent != null && intent.getBooleanExtra(EXTRA_NO_SLEEP, isNoSleepPreferenceEnabled(this));
            saveNoSleepPreference(this, requestedNoSleep);
            applyNoSleepMode(requestedNoSleep);
            return standbyEnabled ? START_STICKY : START_NOT_STICKY;
        }

        if (!hasRecordAudioPermission(this)) {
            Log.w(TAG, "RECORD_AUDIO permission missing; refusing to start microphone FGS");
            standbyEnabled = false;
            standbyRunning = false;
            activeListening = false;
            releaseStandbyWakeLock();
            TaktPlayerPlugin.dispatchNativeVoiceStatus(false, false, getDetectedAudioRoute(this), "permission_denied");
            stopSelf();
            return START_NOT_STICKY;
        }

        if (intent != null) {
            String langExtra = intent.getStringExtra(EXTRA_LANGUAGE);
            if (langExtra != null && !langExtra.trim().isEmpty()) {
                preferredLanguage = langExtra.trim();
            }
            if (intent.hasExtra(EXTRA_NO_SLEEP)) {
                noSleepEnabled = intent.getBooleanExtra(EXTRA_NO_SLEEP, noSleepEnabled);
                saveNoSleepPreference(this, noSleepEnabled);
            } else {
                noSleepEnabled = isNoSleepPreferenceEnabled(this);
            }
        }

        if (ACTION_TRIGGER_ACTIVE.equals(action)) {
            standbyEnabled = isStandbyPreferenceEnabled(this);
            if (standbyEnabled) {
                acquireStandbyWakeLock();
            }
            String source = intent != null ? intent.getStringExtra(EXTRA_TRIGGER_SOURCE) : null;
            boolean shouldSpeakPrompt = !"orb_tap".equals(source) && !"auto_listen_followup".equals(source);
            startAsMicrophoneForeground("Leo Mendengarkan perintah Anda...");
            enterActiveCommandMode(shouldSpeakPrompt, null, preferredLanguage);
            return standbyEnabled ? START_STICKY : START_NOT_STICKY;
        }

        // Default / ACTION_START_STANDBY
        standbyEnabled = true;
        standbyRunning = true;
        deepIdleVadRequested = false;
        consecutiveStandbyNoMatch = 0;
        if (noSleepEnabled) {
            batteryOrPowerSavePaused = false;
        }
        saveStandbyPreference(this, true, preferredLanguage);
        acquireStandbyWakeLock();
        mainHandler.removeCallbacks(wakeLockRenewTask);
        mainHandler.postDelayed(wakeLockRenewTask, STANDBY_WAKELOCK_RENEW_INTERVAL_MS);
        startAsMicrophoneForeground(getStandbyNotificationText());
        TaktPlayerPlugin.dispatchNativeVoiceStatus(true, false, getDetectedAudioRoute(this), "standby");
        scheduleStandbyMonitoring(250L);
        return START_STICKY;
    }

    private void ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) {
                NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Asisten Suara ReFourX (Layar Mati)",
                    NotificationManager.IMPORTANCE_LOW
                );
                channel.setDescription("Mendengarkan frasa \"Halo Leo\" / \"Hey Leo\" dan tombol TWS saat layar mati");
                channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                channel.setShowBadge(false);
                nm.createNotificationChannel(channel);
            }
        }
    }

    private void startAsMicrophoneForeground(String statusLine) {
        Notification notification = buildNotification(statusLine);
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                );
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
        } catch (Throwable t) {
            Log.e(TAG, "startForeground(microphone) rejected by OS", t);
            standbyEnabled = false;
            standbyRunning = false;
            activeListening = false;
            releaseStandbyWakeLock();
            TaktPlayerPlugin.dispatchNativeVoiceStatus(
                false,
                false,
                getDetectedAudioRoute(this),
                "fgs_blocked",
                "Layanan mikrofon latar belakang dibatasi sistem Android. Ketuk Mic dari dalam ReFourX."
            );
            stopSelf();
        }
    }

    private void updateNotification(String statusLine) {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.notify(NOTIFICATION_ID, buildNotification(statusLine));
            }
        } catch (Throwable t) {
            Log.w(TAG, "Failed updating voice notification", t);
        }
    }

    private Notification buildNotification(String statusLine) {
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentPi = PendingIntent.getActivity(this, 4101, openIntent, piFlags);

        Intent speakIntent = new Intent(this, ReFourXVoiceService.class);
        speakIntent.setAction(ACTION_TRIGGER_ACTIVE);
        speakIntent.putExtra(EXTRA_TRIGGER_SOURCE, "notification_button");
        PendingIntent speakPi = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? PendingIntent.getForegroundService(this, 4102, speakIntent, piFlags)
            : PendingIntent.getService(this, 4102, speakIntent, piFlags);

        Intent stopIntent = new Intent(this, ReFourXVoiceService.class);
        stopIntent.setAction(ACTION_STOP_STANDBY);
        PendingIntent stopPi = PendingIntent.getService(this, 4103, stopIntent, piFlags);

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_takt)
            .setContentTitle(activeCommandMode ? "ReFourX · Asisten Leo Aktif" : "ReFourX · Asisten Leo Siaga")
            .setContentText(statusLine)
            .setOngoing(true)
            .setSilent(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(contentPi)
            .addAction(0, "Bicara ke Leo", speakPi)
            .addAction(0, "Matikan", stopPi)
            .build();
    }

    private void stopForegroundCompat() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
        } catch (Throwable ignored) {}
    }

    private void initTextToSpeech() {
        try {
            tts = new TextToSpeech(this, this);
        } catch (Throwable t) {
            Log.w(TAG, "TextToSpeech init failed", t);
            tts = null;
            ttsReady = false;
        }
    }

    @Override
    public void onInit(int status) {
        ttsReady = (status == TextToSpeech.SUCCESS && tts != null);
        if (ttsReady) {
            try {
                Locale initLoc = "en-US".equalsIgnoreCase(preferredLanguage) ? Locale.US : new Locale("id", "ID");
                applyLeoTtsVoice(tts, initLoc, preferredVoiceGender);
            } catch (Throwable ignored) {}
        }
    }

    private void initSpeechRecognizer() {
        mainHandler.post(() -> {
            if (isDestroyed) return;
            if (!SpeechRecognizer.isRecognitionAvailable(this)) {
                Log.w(TAG, "Android SpeechRecognizer is unavailable on this device");
                return;
            }
            destroySpeechRecognizer();
            try {
                speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this);
                speechRecognizer.setRecognitionListener(this);
            } catch (Throwable t) {
                Log.e(TAG, "Failed creating SpeechRecognizer", t);
                speechRecognizer = null;
            }
        });
    }

    private void destroySpeechRecognizer() {
        recognizerBusy = false;
        if (standbyProbeActive) {
            standbyProbeActive = false;
            standbyProbeEndedAtMs = System.currentTimeMillis();
        }
        if (speechRecognizer != null) {
            try {
                speechRecognizer.cancel();
            } catch (Throwable ignored) {}
            try {
                speechRecognizer.destroy();
            } catch (Throwable ignored) {}
            speechRecognizer = null;
        }
    }

    private void stopRecognitionInternal() {
        mainHandler.removeCallbacks(restartRecognizerTask);
        mainHandler.removeCallbacks(startStandbyMonitorTask);
        mainHandler.removeCallbacks(activeTimeoutTask);
        mainHandler.removeCallbacks(recognizerWatchdogTask);
        mainHandler.removeCallbacks(pendingPartialWakeTask);
        pendingPartialWakeText = null;
        pendingPartialWakeLang = null;
        stopSilentVadLoop();
        recognizerBusy = false;
        if (standbyProbeActive) {
            standbyProbeActive = false;
            standbyProbeEndedAtMs = System.currentTimeMillis();
        }
        if (speechRecognizer != null) {
            try {
                speechRecognizer.cancel();
            } catch (Throwable ignored) {}
        }
    }

    private void scheduleStandbyMonitoring(long delayMs) {
        mainHandler.removeCallbacks(startStandbyMonitorTask);
        mainHandler.removeCallbacks(restartRecognizerTask);
        if (isDestroyed || !standbyEnabled || activeCommandMode) return;
        mainHandler.postDelayed(startStandbyMonitorTask, Math.max(120L, delayMs));
    }

    private boolean isScreenInteractive() {
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm == null) return true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT_WATCH) {
                return pm.isInteractive();
            }
            return true;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private boolean isBatteryOrPowerSaveRestricted(@Nullable Intent batteryIntent) {
        if (noSleepEnabled) {
            return false;
        }
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP && pm.isPowerSaveMode()) {
                return true;
            }
            Intent bi = batteryIntent;
            if (bi == null) {
                bi = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            }
            if (bi != null) {
                int level = bi.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = bi.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
                int status = bi.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                boolean charging = status == BatteryManager.BATTERY_STATUS_CHARGING
                    || status == BatteryManager.BATTERY_STATUS_FULL;
                if (!charging && level >= 0 && scale > 0) {
                    int pct = (int) ((level * 100L) / scale);
                    if (pct < LOW_BATTERY_PAUSE_THRESHOLD_PCT) {
                        return true;
                    }
                }
            }
        } catch (Throwable t) {
            Log.w(TAG, "Failed checking battery/power-save state", t);
        }
        return false;
    }

    private void evaluateBatteryAndPowerSaveState(@Nullable Intent intent) {
        boolean restricted = isBatteryOrPowerSaveRestricted(
            intent != null && Intent.ACTION_BATTERY_CHANGED.equals(intent.getAction()) ? intent : null
        );
        if (restricted == batteryOrPowerSavePaused) {
            return;
        }
        batteryOrPowerSavePaused = restricted;
        if (isDestroyed || !standbyEnabled) return;

        mainHandler.post(() -> {
            if (isDestroyed || !standbyEnabled) return;
            if (batteryOrPowerSavePaused) {
                Log.i(TAG, "Auto-pausing wake-word standby due to low battery (<15%) or Android Power Save Mode");
                if (!activeCommandMode) {
                    stopRecognitionInternal();
                    releaseStandbyWakeLock();
                    standbyRunning = false;
                    updateNotification("Asisten Leo dijeda otomatis (Hemat Daya / Baterai < 15%)");
                    TaktPlayerPlugin.dispatchNativeVoiceStatus(
                        false,
                        false,
                        getDetectedAudioRoute(this),
                        "battery_paused",
                        "Wake-word Leo dijeda otomatis karena baterai < 15% atau Hemat Daya aktif"
                    );
                }
            } else if (!activeCommandMode) {
                Log.i(TAG, "Resuming wake-word standby after battery/Power Save recovery");
                standbyRunning = true;
                consecutiveStandbyNoMatch = 0;
                updateNotification(getStandbyNotificationText());
                TaktPlayerPlugin.dispatchNativeVoiceStatus(true, false, getDetectedAudioRoute(this), "standby");
                scheduleStandbyMonitoring(450L);
            }
        });
    }

    private boolean shouldUseDirectForegroundStandby() {
        return appInForeground && isScreenInteractive();
    }

    /**
     * Direct SpeechRecognizer standby avoids the ~500ms AudioRecord -> SpeechRecognizer handover clip
     * so "Leo" / "Hello Leo" / "Halo Leo" triggers on the very first try in foreground, background, and
     * screen-off music playback (TaktPlaybackService ignores our passive standby audio-focus probe).
     * When Leo No Sleep is enabled, always stay in direct SpeechRecognizer standby (never deep-idle VAD).
     */
    private boolean shouldUseDirectStandbyNow() {
        if (noSleepEnabled) return true;
        if (shouldUseDirectForegroundStandby()) return true;
        if (isScreenInteractive()) return true;
        if (TaktPlaybackService.isPlayingAudio()) return true;
        return !deepIdleVadRequested;
    }

    private void beginStandbyMonitoring() {
        if (isDestroyed || !standbyEnabled || activeCommandMode || recognizerBusy) return;
        if (batteryOrPowerSavePaused || isBatteryOrPowerSaveRestricted(null)) {
            batteryOrPowerSavePaused = true;
            standbyRunning = false;
            stopSilentVadLoop();
            releaseStandbyWakeLock();
            updateNotification("Asisten Leo dijeda otomatis (Hemat Daya / Baterai < 15%)");
            TaktPlayerPlugin.dispatchNativeVoiceStatus(false, false, getDetectedAudioRoute(this), "battery_paused");
            return;
        }
        if (ttsSpeaking) {
            scheduleStandbyMonitoring(450L);
            return;
        }
        if (isPhoneCallInProgress()) {
            scheduleStandbyMonitoring(CALL_PAUSE_RETRY_MS);
            return;
        }
        acquireStandbyWakeLock();
        if (shouldUseDirectStandbyNow()) {
            // Direct continuous SpeechRecognizer standby (zero VAD handover clip)
            startRecognitionCycle();
        } else {
            // Ultra-low-power silent AudioRecord VAD during quiet screen-off idle when music is paused
            startSilentVadLoop();
        }
    }

    private void startSilentVadLoop() {
        synchronized (vadLock) {
            if (vadRunning || isDestroyed || !standbyEnabled || activeCommandMode) return;
            vadRunning = true;
            vadThread = new Thread(this::runSilentVadLoop, "ReFourX-VoiceVAD");
            vadThread.setDaemon(true);
            vadThread.start();
        }
    }

    private void stopSilentVadLoop() {
        Thread threadToJoin;
        synchronized (vadLock) {
            vadRunning = false;
            threadToJoin = vadThread;
            vadThread = null;
            if (activeAudioRecord != null) {
                try {
                    activeAudioRecord.stop();
                } catch (Throwable ignored) {}
                try {
                    activeAudioRecord.release();
                } catch (Throwable ignored) {}
                activeAudioRecord = null;
            }
        }
        if (threadToJoin != null && threadToJoin != Thread.currentThread()) {
            threadToJoin.interrupt();
        }
    }

    @SuppressLint("MissingPermission")
    private void runSilentVadLoop() {
        if (!hasRecordAudioPermission(this)) {
            synchronized (vadLock) {
                vadRunning = false;
            }
            return;
        }

        int minBufBytes = AudioRecord.getMinBufferSize(
            VAD_SAMPLE_RATE_HZ,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        );
        if (minBufBytes <= 0) {
            minBufBytes = VAD_FRAME_SAMPLES * 4;
        }
        int bufBytes = Math.max(minBufBytes, VAD_FRAME_SAMPLES * 4);

        AudioRecord recorder = null;
        int[] sources = new int[]{
            MediaRecorder.AudioSource.VOICE_RECOGNITION,
            MediaRecorder.AudioSource.MIC
        };
        for (int src : sources) {
            try {
                AudioRecord candidate = new AudioRecord(
                    src,
                    VAD_SAMPLE_RATE_HZ,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    bufBytes
                );
                if (candidate.getState() == AudioRecord.STATE_INITIALIZED) {
                    recorder = candidate;
                    break;
                }
                candidate.release();
            } catch (Throwable t) {
                Log.w(TAG, "Silent VAD AudioRecord source " + src + " failed", t);
            }
        }

        if (recorder == null) {
            synchronized (vadLock) {
                vadRunning = false;
                vadThread = null;
            }
            // Conservative fallback on exotic devices without AudioRecord access (never tight 500ms spam)
            if (!isDestroyed && standbyEnabled && !activeCommandMode) {
                scheduleRecognitionRestart(STANDBY_FALLBACK_POLL_MS);
            }
            return;
        }

        synchronized (vadLock) {
            if (!vadRunning || isDestroyed || !standbyEnabled || activeCommandMode) {
                try {
                    recorder.release();
                } catch (Throwable ignored) {}
                vadRunning = false;
                vadThread = null;
                return;
            }
            activeAudioRecord = recorder;
        }

        boolean voiceTriggered = false;
        short[] frame = new short[VAD_FRAME_SAMPLES];
        try {
            recorder.startRecording();
            double noiseFloor = 420.0;
            int consecutiveVoiceFrames = 0;
            int warmupFrames = 0;
            int routeRefreshCounter = 0;
            String cachedRoute = getDetectedAudioRoute(this);

            while (vadRunning && standbyEnabled && !activeCommandMode && !isDestroyed) {
                int read = recorder.read(frame, 0, frame.length);
                if (read <= 0) {
                    if (read == AudioRecord.ERROR_INVALID_OPERATION || read == AudioRecord.ERROR_BAD_VALUE) {
                        break;
                    }
                    continue;
                }

                if (ttsSpeaking || isPhoneCallInProgress()) {
                    consecutiveVoiceFrames = 0;
                    continue;
                }

                // If screen turned on or music started while in deep-idle VAD, wake directly into SpeechRecognizer
                if (isScreenInteractive() || TaktPlaybackService.isPlayingAudio()) {
                    deepIdleVadRequested = false;
                    voiceTriggered = true;
                    break;
                }

                double sumSq = 0.0;
                for (int i = 0; i < read; i++) {
                    double s = frame[i];
                    sumSq += s * s;
                }
                double rms = Math.sqrt(sumSq / read);

                if (warmupFrames < 10) {
                    warmupFrames++;
                    noiseFloor = (noiseFloor * 0.85) + (rms * 0.15);
                    continue;
                }

                if (++routeRefreshCounter >= 100) {
                    routeRefreshCounter = 0;
                    cachedRoute = getDetectedAudioRoute(this);
                }
                boolean playingOnSpeaker = TaktPlaybackService.isPlayingAudio()
                    && "speaker".equals(cachedRoute);
                double minVoiceRms = playingOnSpeaker ? VAD_MIN_VOICE_RMS_PLAYING_SPEAKER : VAD_MIN_VOICE_RMS;
                double noiseMultiplier = playingOnSpeaker ? VAD_NOISE_MULTIPLIER_PLAYING_SPEAKER : VAD_NOISE_MULTIPLIER;
                int requiredFrames = playingOnSpeaker ? VAD_TRIGGER_CONSECUTIVE_FRAMES_PLAYING : VAD_TRIGGER_CONSECUTIVE_FRAMES;

                double threshold = Math.max(minVoiceRms, noiseFloor * noiseMultiplier);
                if (rms >= threshold) {
                    consecutiveVoiceFrames++;
                    if (consecutiveVoiceFrames >= requiredFrames) {
                        voiceTriggered = true;
                        break;
                    }
                } else {
                    consecutiveVoiceFrames = Math.max(0, consecutiveVoiceFrames - 1);
                    // Adapt noise floor to steady ambient sound or speaker music playback
                    double adaptAlpha = playingOnSpeaker ? 0.08 : 0.04;
                    noiseFloor = (noiseFloor * (1.0 - adaptAlpha)) + (rms * adaptAlpha);
                }
            }
        } catch (Throwable t) {
            Log.w(TAG, "Silent VAD loop interrupted", t);
        } finally {
            // Zero transient PCM audio buffer in RAM; raw voice audio is never written to disk
            Arrays.fill(frame, (short) 0);
            synchronized (vadLock) {
                vadRunning = false;
                if (activeAudioRecord == recorder) {
                    activeAudioRecord = null;
                }
                vadThread = null;
            }
            try {
                recorder.stop();
            } catch (Throwable ignored) {}
            try {
                recorder.release();
            } catch (Throwable ignored) {}
        }

        if (voiceTriggered && !isDestroyed && standbyEnabled && !activeCommandMode && !ttsSpeaking) {
            // Give AudioFlinger 120ms to finish releasing AudioRecord before SpeechRecognizer opens mic
            deepIdleVadRequested = false;
            consecutiveStandbyNoMatch = 0;
            scheduleRecognitionRestart(STANDBY_VAD_HANDOVER_DELAY_MS);
        } else if (!isDestroyed && standbyEnabled && !activeCommandMode) {
            scheduleStandbyMonitoring(STANDBY_FAST_POST_CAPTURE_COOLDOWN_MS);
        }
    }

    private boolean isPhoneCallInProgress() {
        if (audioManager == null) return false;
        int mode = audioManager.getMode();
        return mode == AudioManager.MODE_IN_CALL || mode == AudioManager.MODE_RINGTONE;
    }

    private void acquireStandbyWakeLock() {
        if (!standbyEnabled || isDestroyed) return;
        try {
            if (standbyWakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    standbyWakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ReFourX:VoiceStandbyLock");
                    standbyWakeLock.setReferenceCounted(false);
                }
            }
            if (standbyWakeLock != null) {
                // Renewable lightweight CPU partial wake lock so "Hai X" / "Hello X" stays responsive during sleep/Doze
                standbyWakeLock.acquire(STANDBY_WAKELOCK_RENEW_MS);
            }
        } catch (Throwable t) {
            Log.w(TAG, "Failed acquiring standby voice wake lock", t);
        }
    }

    private void releaseStandbyWakeLock() {
        try {
            if (standbyWakeLock != null && standbyWakeLock.isHeld()) {
                standbyWakeLock.release();
            }
        } catch (Throwable ignored) {}
    }

    private void acquireCommandWakeLock() {
        try {
            if (commandWakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    commandWakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ReFourX:VoiceCommandLock");
                    commandWakeLock.setReferenceCounted(false);
                }
            }
            if (commandWakeLock != null && !commandWakeLock.isHeld()) {
                commandWakeLock.acquire(ACTIVE_WINDOW_TIMEOUT_MS + 3_000L);
            }
        } catch (Throwable t) {
            Log.w(TAG, "Failed acquiring brief voice wake lock", t);
        }
    }

    private void releaseCommandWakeLock() {
        try {
            if (commandWakeLock != null && commandWakeLock.isHeld()) {
                commandWakeLock.release();
            }
        } catch (Throwable ignored) {}
    }

    private String pickWakeGreeting(String lang) {
        String[] pool = "en-US".equalsIgnoreCase(lang) ? WAKE_GREETINGS_EN : WAKE_GREETINGS_ID;
        int idx = Math.abs(wakeGreetingCounter++) % pool.length;
        return pool[idx];
    }

    private void activateBluetoothScoIfConnected() {
        if (audioManager == null || btScoActive) return;
        // On Android 12+, modifying Bluetooth SCO requires BLUETOOTH_CONNECT if declared
        if (Build.VERSION.SDK_INT >= 31) {
            boolean hasBtPerm = ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_CONNECT)
                == PackageManager.PERMISSION_GRANTED;
            if (!hasBtPerm) return;
            try {
                List<AudioDeviceInfo> commDevices = audioManager.getAvailableCommunicationDevices();
                for (AudioDeviceInfo dev : commDevices) {
                    int type = dev.getType();
                    if (type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO || type == AudioDeviceInfo.TYPE_BLE_HEADSET) {
                        if (audioManager.setCommunicationDevice(dev)) {
                            btScoActive = true;
                            return;
                        }
                    }
                }
            } catch (Throwable t) {
                Log.w(TAG, "API 31+ setCommunicationDevice skipped", t);
            }
        } else {
            try {
                if (audioManager.isBluetoothScoAvailableOffCall() && "bluetooth_tws".equals(getDetectedAudioRoute(this))) {
                    audioManager.startBluetoothSco();
                    audioManager.setBluetoothScoOn(true);
                    btScoActive = true;
                }
            } catch (Throwable t) {
                Log.w(TAG, "Legacy Bluetooth SCO start skipped", t);
            }
        }
    }

    private void releaseBluetoothSco() {
        if (audioManager == null || !btScoActive) return;
        btScoActive = false;
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                audioManager.clearCommunicationDevice();
            } else {
                audioManager.setBluetoothScoOn(false);
                audioManager.stopBluetoothSco();
            }
        } catch (Throwable ignored) {}
    }

    private void setMusicDucking(boolean ducked) {
        TaktPlaybackService svc = TaktPlaybackService.instance;
        if (svc != null) {
            svc.setVoiceDucking(ducked);
        }
    }

    private void enterActiveCommandMode(boolean speakPrompt, @Nullable String wakeTranscript, @Nullable String langOverride) {
        mainHandler.post(() -> {
            if (isDestroyed) return;
            String activeLang = (langOverride != null && !langOverride.trim().isEmpty())
                ? langOverride.trim()
                : preferredLanguage;
            activeCommandMode = true;
            activeListening = true;
            standbyProbeActive = false;
            standbyProbeEndedAtMs = 0L;
            activeRetryCount = 0;
            consecutiveStandbyNoMatch = 0;
            acquireCommandWakeLock();
            setMusicDucking(true);
            activateBluetoothScoIfConnected();
            updateNotification("Leo Mendengarkan perintah Anda...");
            TaktPlayerPlugin.dispatchNativeVoiceStatus(standbyEnabled, true, getDetectedAudioRoute(this), "listening");

            stopRecognitionInternal();
            mainHandler.postDelayed(activeTimeoutTask, ACTIVE_WINDOW_TIMEOUT_MS);

            if (speakPrompt) {
                String greeting = pickWakeGreeting(activeLang);
                if (wakeTranscript != null && !wakeTranscript.trim().isEmpty()) {
                    // Immediately pop open Interactive Companion Drawer with X's natural greeting
                    TaktPlayerPlugin.dispatchNativeVoiceCommand(wakeTranscript.trim(), "wake_only", greeting, activeLang, true);
                }
                if (ttsReady) {
                    speakFeedback(greeting, activeLang, () -> scheduleRecognitionRestart(120L));
                } else {
                    scheduleRecognitionRestart(140L);
                }
            } else {
                scheduleRecognitionRestart(140L);
            }
        });
    }

    private void exitActiveCommandMode(boolean keepDuckingForTts) {
        mainHandler.post(() -> {
            activeCommandMode = false;
            activeListening = false;
            activeRetryCount = 0;
            mainHandler.removeCallbacks(activeTimeoutTask);
            releaseBluetoothSco();
            releaseCommandWakeLock();
            if (!keepDuckingForTts) {
                setMusicDucking(false);
            }
            if (standbyEnabled && !isDestroyed) {
                standbyRunning = true;
                acquireStandbyWakeLock();
                updateNotification(getStandbyNotificationText());
                TaktPlayerPlugin.dispatchNativeVoiceStatus(true, false, getDetectedAudioRoute(this), "standby");
                scheduleStandbyMonitoring(keepDuckingForTts ? 1_200L : STANDBY_FAST_POST_CAPTURE_COOLDOWN_MS);
            } else {
                standbyRunning = false;
                releaseStandbyWakeLock();
                TaktPlayerPlugin.dispatchNativeVoiceStatus(false, false, getDetectedAudioRoute(this), "idle");
                if (!keepDuckingForTts) {
                    stopForegroundCompat();
                    stopSelf();
                }
            }
        });
    }

    private void scheduleRecognitionRestart(long delayMs) {
        mainHandler.removeCallbacks(restartRecognizerTask);
        if (isDestroyed) return;
        if (!standbyEnabled && !activeCommandMode) return;
        mainHandler.postDelayed(restartRecognizerTask, Math.max(120L, delayMs));
    }

    private void startRecognitionCycle() {
        if (isDestroyed) return;
        if (!standbyEnabled && !activeCommandMode) return;
        if (recognizerBusy) return;
        if (!activeCommandMode && ttsSpeaking) {
            scheduleStandbyMonitoring(800L);
            return;
        }
        stopSilentVadLoop();

        if (standbyEnabled) {
            acquireStandbyWakeLock();
        }

        if (isPhoneCallInProgress()) {
            scheduleRecognitionRestart(CALL_PAUSE_RETRY_MS);
            return;
        }

        boolean networkOnline = isNetworkAvailable();
        boolean preferOnDevice = !networkOnline || (!isScreenInteractive() && !activeCommandMode);

        if (speechRecognizer == null) {
            boolean recognitionAvailable = SpeechRecognizer.isRecognitionAvailable(this);
            boolean onDeviceAvailable = Build.VERSION.SDK_INT >= 31
                && SpeechRecognizer.isOnDeviceRecognitionAvailable(this);
            try {
                if (preferOnDevice && onDeviceAvailable && Build.VERSION.SDK_INT >= 31) {
                    speechRecognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this);
                } else if (recognitionAvailable) {
                    speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this);
                } else if (onDeviceAvailable && Build.VERSION.SDK_INT >= 31) {
                    speechRecognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this);
                }
                if (speechRecognizer != null) {
                    speechRecognizer.setRecognitionListener(this);
                }
            } catch (Throwable t) {
                Log.e(TAG, "Recreate SpeechRecognizer failed", t);
                speechRecognizer = null;
                if (recognitionAvailable) {
                    try {
                        speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this);
                        if (speechRecognizer != null) {
                            speechRecognizer.setRecognitionListener(this);
                        }
                    } catch (Throwable ignored) {
                        speechRecognizer = null;
                    }
                }
            }
            if (speechRecognizer == null) {
                if (!recognitionAvailable && !onDeviceAvailable) {
                    Log.w(TAG, "SpeechRecognizer unavailable; stopping voice service cleanly");
                    releaseStandbyWakeLock();
                    TaktPlayerPlugin.dispatchNativeVoiceStatus(
                        false,
                        false,
                        getDetectedAudioRoute(this),
                        "unavailable",
                        "Layanan pengenalan suara Google/Android tidak tersedia di perangkat ini. Gunakan Chat Ketik Leo."
                    );
                    if (activeCommandMode) {
                        exitActiveCommandMode(false);
                    }
                    stopStandby(this);
                    return;
                }
                if (activeCommandMode) {
                    TaktPlayerPlugin.dispatchNativeVoiceStatus(
                        standbyEnabled,
                        false,
                        getDetectedAudioRoute(this),
                        "error",
                        "Gagal menyiapkan mikrofon pengenalan suara. Coba ketuk Mic lagi."
                    );
                    exitActiveCommandMode(false);
                    return;
                }
                scheduleRecognitionRestart(currentBackoffMs);
                currentBackoffMs = Math.min(MAX_BACKOFF_MS, currentBackoffMs * 2L);
                return;
            }
        }

        try {
            lastActivePartialText = null;
            pendingPartialOneBreathText = null;
            Intent recIntent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            recIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            recIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, preferredLanguage);
            recIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, preferredLanguage);
            recIntent.putExtra(RecognizerIntent.EXTRA_ONLY_RETURN_LANGUAGE_PREFERENCE, false);
            recIntent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            recIntent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
            recIntent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
            if (!networkOnline) {
                recIntent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
            }
            recIntent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, activeCommandMode ? 2600L : 1800L);
            recIntent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, activeCommandMode ? 2000L : 1300L);
            if (activeCommandMode) {
                recIntent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 1500L);
            }
            recognizerBusy = true;
            if (!activeCommandMode) {
                standbyProbeActive = true;
                mainHandler.removeCallbacks(recognizerWatchdogTask);
                mainHandler.postDelayed(recognizerWatchdogTask, STANDBY_RECOGNIZER_WATCHDOG_MS);
            }
            speechRecognizer.startListening(recIntent);
        } catch (Throwable t) {
            recognizerBusy = false;
            mainHandler.removeCallbacks(recognizerWatchdogTask);
            if (standbyProbeActive) {
                standbyProbeActive = false;
                standbyProbeEndedAtMs = System.currentTimeMillis();
            }
            Log.w(TAG, "startListening failed; scheduling backoff restart", t);
            destroySpeechRecognizer();
            if (activeCommandMode) {
                if (activeRetryCount < 1) {
                    activeRetryCount++;
                    scheduleRecognitionRestart(180L);
                } else {
                    TaktPlayerPlugin.dispatchNativeVoiceStatus(
                        standbyEnabled,
                        false,
                        getDetectedAudioRoute(this),
                        "audio_error",
                        "Mikrofon gagal dimulai. Pastikan tidak sedang dipakai aplikasi lain lalu coba lagi."
                    );
                    exitActiveCommandMode(false);
                }
                return;
            }
            scheduleRecognitionRestart(currentBackoffMs);
            currentBackoffMs = Math.min(MAX_BACKOFF_MS, currentBackoffMs * 2L);
        }
    }

    private boolean isNetworkAvailable() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Network activeNet = cm.getActiveNetwork();
                if (activeNet == null) return false;
                NetworkCapabilities caps = cm.getNetworkCapabilities(activeNet);
                return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
            }
            return true;
        } catch (Throwable ignored) {
            return true;
        }
    }

    @Override
    public void onReadyForSpeech(Bundle params) {
        currentBackoffMs = 1_500L;
        if (!activeCommandMode && standbyEnabled) {
            mainHandler.removeCallbacks(recognizerWatchdogTask);
            mainHandler.postDelayed(recognizerWatchdogTask, STANDBY_RECOGNIZER_WATCHDOG_MS);
        }
    }

    @Override
    public void onBeginningOfSpeech() {
        consecutiveStandbyNoMatch = 0;
        if (activeCommandMode) {
            mainHandler.removeCallbacks(activeTimeoutTask);
            mainHandler.postDelayed(activeTimeoutTask, ACTIVE_WINDOW_TIMEOUT_MS);
        } else {
            mainHandler.removeCallbacks(recognizerWatchdogTask);
            mainHandler.postDelayed(recognizerWatchdogTask, STANDBY_RECOGNIZER_WATCHDOG_MS);
        }
    }

    @Override
    public void onRmsChanged(float rmsdB) {}

    @Override
    public void onBufferReceived(byte[] buffer) {}

    @Override
    public void onEndOfSpeech() {
        // NEVER clear recognizerBusy here — Google SpeechRecognizer is still decoding final onResults()!
        // Only tighten the standby watchdog so if STT stalls after end-of-speech we still recover cleanly.
        if (!activeCommandMode && standbyEnabled && !isDestroyed) {
            mainHandler.removeCallbacks(recognizerWatchdogTask);
            mainHandler.postDelayed(recognizerWatchdogTask, STANDBY_END_OF_SPEECH_WATCHDOG_MS);
        }
    }

    @Override
    public void onError(int error) {
        recognizerBusy = false;
        mainHandler.removeCallbacks(recognizerWatchdogTask);
        mainHandler.removeCallbacks(pendingPartialWakeTask);
        String savedPartialWake = pendingPartialWakeText;
        String savedPartialLang = pendingPartialWakeLang;
        String savedOneBreath = pendingPartialOneBreathText;
        String savedActivePartial = lastActivePartialText;
        pendingPartialWakeText = null;
        pendingPartialWakeLang = null;
        pendingPartialOneBreathText = null;
        lastActivePartialText = null;
        if (standbyProbeActive) {
            standbyProbeActive = false;
            standbyProbeEndedAtMs = System.currentTimeMillis();
        }
        if (isDestroyed) return;

        if (activeCommandMode) {
            if ((error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT)
                && savedActivePartial != null && savedActivePartial.trim().length() >= 3) {
                String rescued = savedActivePartial.trim();
                Log.i(TAG, "Rescuing active partial command on STT timeout/no-match: " + rescued);
                TaktPlayerPlugin.dispatchNativeVoicePartial(rescued, true);
                processRecognizedSpeech(rescued, true);
                return;
            }
            if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                if (activeRetryCount < 1) {
                    activeRetryCount++;
                    mainHandler.removeCallbacks(activeTimeoutTask);
                    mainHandler.postDelayed(activeTimeoutTask, ACTIVE_WINDOW_TIMEOUT_MS);
                    scheduleRecognitionRestart(180L);
                    return;
                }
                TaktPlayerPlugin.dispatchNativeVoiceStatus(
                    standbyEnabled,
                    false,
                    getDetectedAudioRoute(this),
                    "no_match",
                    "Leo belum menangkap suaramu, coba bicara sedikit lebih dekat atau ketik di bawah"
                );
                exitActiveCommandMode(false);
                return;
            }
            if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY
                || error == SpeechRecognizer.ERROR_CLIENT
                || error == SpeechRecognizer.ERROR_AUDIO) {
                if (activeRetryCount < 1) {
                    activeRetryCount++;
                    destroySpeechRecognizer();
                    mainHandler.removeCallbacks(activeTimeoutTask);
                    mainHandler.postDelayed(activeTimeoutTask, ACTIVE_WINDOW_TIMEOUT_MS);
                    scheduleRecognitionRestart(180L);
                    return;
                }
            }
            if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
                standbyEnabled = false;
                TaktPlayerPlugin.dispatchNativeVoiceStatus(
                    false,
                    false,
                    getDetectedAudioRoute(this),
                    "permission_denied",
                    "Izin mikrofon Android tidak aktif. Aktifkan izin mikrofon agar Leo bisa mendengarmu."
                );
                exitActiveCommandMode(false);
                return;
            }
            String errPhase = "error";
            String errMsg = "Pengenalan suara sempat terganggu. Coba ketuk Mic lagi atau pakai chat ketik.";
            if (error == SpeechRecognizer.ERROR_NETWORK
                || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT
                || error == SpeechRecognizer.ERROR_SERVER) {
                errPhase = "network_error";
                errMsg = "Koneksi pengenalan suara terganggu. Periksa jaringan lalu coba lagi, atau ketik perintah di chat Leo.";
            } else if (error == SpeechRecognizer.ERROR_AUDIO) {
                errPhase = "audio_error";
                errMsg = "Mikrofon sedang sibuk atau dipakai aplikasi lain. Tutup aplikasi perekam lain lalu coba Mic lagi.";
            } else if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY || error == SpeechRecognizer.ERROR_CLIENT) {
                errPhase = "error";
                errMsg = "Layanan suara sedang sibuk. Coba ketuk Mic sekali lagi.";
            }
            TaktPlayerPlugin.dispatchNativeVoiceStatus(
                standbyEnabled,
                false,
                getDetectedAudioRoute(this),
                errPhase,
                errMsg
            );
            exitActiveCommandMode(false);
            return;
        }

        if (!standbyEnabled) return;

        // Rescue already-detected "Halo Leo" / "Hello Leo" (or one-breath command) if STT ends with NO_MATCH/TIMEOUT
        if (error == SpeechRecognizer.ERROR_NO_MATCH
            || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT
            || error == SpeechRecognizer.ERROR_CLIENT) {
            if (savedOneBreath != null && !savedOneBreath.trim().isEmpty()) {
                Log.i(TAG, "Rescuing one-breath partial wake command on STT error: " + savedOneBreath);
                processRecognizedSpeech(savedOneBreath.trim(), true);
                return;
            }
            if (savedPartialWake != null && !savedPartialWake.trim().isEmpty()) {
                long now = System.currentTimeMillis();
                if ((now - lastWakeProcessedMs) > 1_500L) {
                    lastWakeProcessedMs = now;
                    Log.i(TAG, "Rescuing partial wake word on STT error: " + savedPartialWake);
                    enterActiveCommandMode(true, savedPartialWake.trim(), savedPartialLang != null ? savedPartialLang : preferredLanguage);
                    return;
                }
            }
        }

        if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
            standbyEnabled = false;
            standbyRunning = false;
            releaseStandbyWakeLock();
            saveStandbyPreference(this, false, null);
            TaktPlayerPlugin.dispatchNativeVoiceStatus(false, false, getDetectedAudioRoute(this), "permission_denied");
            stopForegroundCompat();
            stopSelf();
            return;
        }

        if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
            if (noSleepEnabled) {
                consecutiveStandbyNoMatch = 0;
                deepIdleVadRequested = false;
                scheduleStandbyMonitoring(STANDBY_FAST_POST_CAPTURE_COOLDOWN_MS);
                return;
            }
            consecutiveStandbyNoMatch++;
            if (consecutiveStandbyNoMatch >= MAX_CONSECUTIVE_NO_MATCH) {
                consecutiveStandbyNoMatch = 0;
                // Only drop into low-power silent VAD when screen is OFF and music is PAUSED;
                // otherwise stay immediately responsive with a brief breather (never 30s deaf sleep!)
                if (!isScreenInteractive() && !TaktPlaybackService.isPlayingAudio()) {
                    deepIdleVadRequested = true;
                    scheduleStandbyMonitoring(STANDBY_NO_MATCH_COOLDOWN_MS);
                } else {
                    scheduleStandbyMonitoring(STANDBY_ACTIVE_BREATHER_MS);
                }
                return;
            }
            long backoffDelay = Math.min(1_200L, STANDBY_FAST_POST_CAPTURE_COOLDOWN_MS * (1L << Math.min(2, consecutiveStandbyNoMatch)));
            scheduleStandbyMonitoring(backoffDelay);
            return;
        }

        // Recoverable recognizer/audio/network hiccup -> recreate and resume quickly
        if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY
            || error == SpeechRecognizer.ERROR_CLIENT
            || error == SpeechRecognizer.ERROR_AUDIO) {
            destroySpeechRecognizer();
        }
        long recoveryDelay = noSleepEnabled
            ? Math.min(currentBackoffMs, 600L)
            : Math.min(currentBackoffMs, 4_000L);
        scheduleStandbyMonitoring(recoveryDelay);
        currentBackoffMs = noSleepEnabled
            ? Math.min(600L, Math.max(STANDBY_FAST_POST_CAPTURE_COOLDOWN_MS, currentBackoffMs))
            : Math.min(MAX_BACKOFF_MS, currentBackoffMs * 2L);
    }

    @Override
    public void onResults(Bundle results) {
        recognizerBusy = false;
        mainHandler.removeCallbacks(recognizerWatchdogTask);
        mainHandler.removeCallbacks(pendingPartialWakeTask);
        pendingPartialWakeText = null;
        pendingPartialWakeLang = null;
        pendingPartialOneBreathText = null;
        lastActivePartialText = null;
        if (standbyProbeActive) {
            standbyProbeActive = false;
            standbyProbeEndedAtMs = System.currentTimeMillis();
        }
        consecutiveStandbyNoMatch = 0;
        deepIdleVadRequested = false;
        if (isDestroyed) return;
        String transcript = pickBestTranscript(results);
        if (transcript == null || transcript.isEmpty()) {
            if (activeCommandMode) {
                exitActiveCommandMode(false);
            } else if (standbyEnabled) {
                scheduleStandbyMonitoring(STANDBY_FAST_POST_CAPTURE_COOLDOWN_MS);
            }
            return;
        }
        if (activeCommandMode) {
            TaktPlayerPlugin.dispatchNativeVoicePartial(transcript, true);
        }
        processRecognizedSpeech(transcript, true);
    }

    @Override
    public void onPartialResults(Bundle partialResults) {
        if (isDestroyed) return;
        String partial = pickBestTranscript(partialResults);
        if (partial == null || partial.isEmpty()) return;

        if (activeCommandMode) {
            lastActivePartialText = partial;
            TaktPlayerPlugin.dispatchNativeVoicePartial(partial, false);
            return;
        }
        if (!standbyEnabled) return;

        mainHandler.removeCallbacks(recognizerWatchdogTask);
        mainHandler.postDelayed(recognizerWatchdogTask, STANDBY_RECOGNIZER_WATCHDOG_MS);

        // Detect standalone or embedded wake-word ("Hello Leo" / "Halo Leo" / "... hello leo") in partial results.
        // Wait a crisp 340ms settle window so one-breath commands ("Hello Leo setel lagu ...") are not cut off early.
        long now = System.currentTimeMillis();
        boolean isStandalone = STANDALONE_WAKE_PATTERN.matcher(partial).matches();
        Matcher anywhere = WAKE_ANYWHERE_PATTERN.matcher(partial);
        if (isStandalone || anywhere.find()) {
            String tail = isStandalone
                ? ""
                : partial.substring(anywhere.end()).replaceAll("^[\\s,.:;!?-]+", "").trim();
            if (tail.isEmpty() && (now - lastWakeProcessedMs) > 1_500L) {
                pendingPartialWakeText = partial;
                pendingPartialWakeLang = detectLanguage(partial);
                pendingPartialOneBreathText = null;
                mainHandler.removeCallbacks(pendingPartialWakeTask);
                mainHandler.postDelayed(pendingPartialWakeTask, PARTIAL_WAKE_SETTLE_MS);
            } else if (!tail.isEmpty()) {
                // User kept speaking a command right after "Hello Leo" -> preserve it so even onError rescues it!
                mainHandler.removeCallbacks(pendingPartialWakeTask);
                pendingPartialWakeText = null;
                pendingPartialWakeLang = null;
                pendingPartialOneBreathText = partial;
            }
        }
    }

    @Override
    public void onEvent(int eventType, Bundle params) {}

    private boolean looksLikeActionableCommand(String raw) {
        if (raw == null || raw.trim().isEmpty()) return false;
        String cleaned = raw.trim();
        Matcher pm = WAKE_PREFIX_PATTERN.matcher(cleaned);
        if (pm.find()) {
            cleaned = cleaned.substring(pm.end()).replaceAll("^[\\s,.:;!?-]+", "").trim();
        }
        if (cleaned.isEmpty()) return false;
        String lower = cleaned.toLowerCase(Locale.ROOT).replaceAll("\\s+", " ").trim();
        String core = stripPoliteFillers(lower);
        if (core.matches("^(next(\\s+song|\\s+track)?|lanjut(\\s+lagu)?|berikutnya|lagu\\s+berikutnya|lagu\\s+selanjutnya|selanjutnya|lewati(\\s+lagu(\\s+ini)?)?|skip(\\s+(this\\s+)?(song|track)|\\s+lagu(\\s+ini)?)?|ganti\\s+lagu)$")) return true;
        if (core.matches("^(prev|previous(\\s+song|\\s+track)?|sebelumnya|lagu\\s+sebelumnya|back|kembali|putar\\s+sebelumnya)$")) return true;
        if (core.matches("^(pause(\\s+(the\\s+)?(music|song|track))?|berhenti(\\s+musik|\\s+lagu)?|jeda(\\s+musik|\\s+lagu)?|stop(\\s+(the\\s+)?(music|song|track))?|henti(kan)?(\\s+musik|\\s+lagu)?|mati(in|kan)\\s+(musik(nya)?|lagu(nya)?)|diam)$")) return true;
        if (core.matches("^(ulang(i|in)?(\\s+lagu(\\s+ini)?)?|putar\\s+(ulang|lagi)(\\s+dari\\s+awal)?|dari\\s+awal|repeat(\\s+song)?|restart(\\s+song)?|play\\s+again)$")) return true;
        if (core.matches("^(play|putar|lanjut(kan|in)?(\\s+(lagi|lagu(nya)?|musik(nya)?))?|resume(\\s+(music|song))?|mulai(\\s+(lagi|lagu(nya)?|musik(nya)?))?|putar\\s+lagu|play\\s+music|nyala(in|kan)\\s+(lagu(nya)?|musik(nya)?))$")) return true;
        if (lower.matches(".*(ini\\s+lagu\\s+apa|lagu\\s+apa\\s+ini|judul\\s+lagu|siapa\\s+penyanyi|what\\s+song\\s+is\\s+this|what'?s\\s+playing|volume|suara|louder|quieter|lirik|lyrics|sleep\\s*timer|timer\\s*tidur|favorit|suka|blokir|block|playlist|santai|semangat|fokus|galau|tidur|pesta|bass\\s*boost|equalizer|\\beq\\b|booster|mode\\s+berkendara|mode\\s+nyetir|driving\\s+mode|maju\\s+\\d+|mundur\\s+\\d+|rewind\\s+\\d+|forward\\s+\\d+|simpan.*offline|unduh\\s+lagu|buka\\s+profil|lihat\\s+album).*")) return true;
        return extractSongQuery(cleaned) != null;
    }

    @Nullable
    private String pickBestTranscript(@Nullable Bundle bundle) {
        if (bundle == null) return null;
        ArrayList<String> matches = bundle.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (matches == null || matches.isEmpty()) return null;
        int limit = Math.min(matches.size(), 5);
        // Prefer any candidate containing the fuzzy wake-word when in standby mode
        if (!activeCommandMode) {
            for (int i = 0; i < limit; i++) {
                String candidate = matches.get(i);
                if (candidate != null && (STANDALONE_WAKE_PATTERN.matcher(candidate).matches()
                    || WAKE_PREFIX_PATTERN.matcher(candidate).find()
                    || WAKE_ANYWHERE_PATTERN.matcher(candidate).find())) {
                    return candidate.trim();
                }
            }
        } else {
            // In active mode, scan up to 5 candidates and prefer one that resolves to an actionable intent
            for (int i = 0; i < limit; i++) {
                String candidate = matches.get(i);
                if (candidate != null && looksLikeActionableCommand(candidate)) {
                    return candidate.trim();
                }
            }
        }
        String first = matches.get(0);
        return first != null ? first.trim() : null;
    }

    private void processRecognizedSpeech(String transcript, boolean isFinal) {
        String lang = detectLanguage(transcript);
        boolean isStandaloneWake = STANDALONE_WAKE_PATTERN.matcher(transcript).matches();
        Matcher prefixMatcher = WAKE_PREFIX_PATTERN.matcher(transcript);
        boolean hasWakePrefix = prefixMatcher.find();

        if (!activeCommandMode) {
            if (isStandaloneWake) {
                lastWakeProcessedMs = System.currentTimeMillis();
                enterActiveCommandMode(true, transcript, lang);
                return;
            }
            if (hasWakePrefix) {
                String commandRest = transcript.substring(prefixMatcher.end())
                    .replaceAll("^[\\s,.:;!?-]+", "")
                    .trim();
                if (commandRest.isEmpty()) {
                    lastWakeProcessedMs = System.currentTimeMillis();
                    enterActiveCommandMode(true, transcript, lang);
                    return;
                }
                // One-breath wake-word + command: e.g. "Hello Leo next" or "Halo Leo putar lagu ..."
                setMusicDucking(true);
                executeCommandAndRespond(transcript, commandRest, lang);
                return;
            }
            Matcher anywhereMatcher = WAKE_ANYWHERE_PATTERN.matcher(transcript);
            if (anywhereMatcher.find()) {
                String commandRest = transcript.substring(anywhereMatcher.end())
                    .replaceAll("^[\\s,.:;!?-]+", "")
                    .trim();
                if (commandRest.isEmpty()) {
                    lastWakeProcessedMs = System.currentTimeMillis();
                    enterActiveCommandMode(true, transcript.substring(anywhereMatcher.start()).trim(), lang);
                    return;
                }
                setMusicDucking(true);
                executeCommandAndRespond(transcript, commandRest, lang);
                return;
            }
            // No wake word heard in standby -> quickly resume listening without dropping audio
            if (standbyEnabled) {
                scheduleStandbyMonitoring(STANDBY_FAST_POST_CAPTURE_COOLDOWN_MS);
            }
            return;
        }

        // Already in active command mode
        String cleaned = transcript;
        if (hasWakePrefix) {
            cleaned = transcript.substring(prefixMatcher.end())
                .replaceAll("^[\\s,.:;!?-]+", "")
                .trim();
        }
        if (cleaned.isEmpty() || isStandaloneWake) {
            if (isFinal) {
                exitActiveCommandMode(false);
            }
            return;
        }
        executeCommandAndRespond(transcript, cleaned, lang);
    }

    private String detectLanguage(String text) {
        if (text == null || text.trim().isEmpty()) return preferredLanguage;
        int enCount = countMatches(EN_HINT_PATTERN, text);
        int idCount = countMatches(ID_HINT_PATTERN, text);
        return enCount > idCount ? "en-US" : "id-ID";
    }

    private static int countMatches(Pattern pattern, String input) {
        int count = 0;
        Matcher m = pattern.matcher(input);
        while (m.find()) count++;
        return count;
    }

    private static String stripPoliteFillers(String lower) {
        return lower
            .replaceFirst("^(tolong|coba|bisa|boleh|mohon|please|can\\s+you|could\\s+you)\\s+", "")
            .replaceFirst("\\s+(dong|ya|yah|nih|deh|aja|saja|sih|sebentar|dulu|sekarang|now|please|pls)$", "")
            .replaceFirst("\\s+(dong|ya|yah|nih|deh|aja|saja|sih|sebentar|dulu)$", "")
            .replaceAll("[.?!,]+$", "")
            .trim();
    }

    private static List<String> splitChainedCommands(String command) {
        List<String> out = new ArrayList<>();
        if (command == null || command.trim().isEmpty()) return out;
        String trimmed = command.trim();
        String[] parts = trimmed.split("(?i)\\s+(?:lalu|terus|kemudian|sekalian)\\s+");
        if (parts.length <= 1) {
            // Only split on "dan" when the second half clearly starts with a separate action verb/control
            String[] danParts = trimmed.split("(?i)\\s+dan\\s+(?=(?:next|lanjut|lewati|skip|prev|sebelumnya|pause|jeda|stop|play|putar|setel|ulang|volume|naik|turun|kecil|besar|mute|bisukan|shuffle|acak|timer|sleep|matikan|maju|mundur|baca|buka|tampilkan|jam|baterai)\\b)");
            if (danParts.length > 1) {
                parts = danParts;
            }
        }
        for (String p : parts) {
            String clean = p != null ? p.trim() : "";
            if (!clean.isEmpty()) out.add(clean);
        }
        return out;
    }

    private int readCurrentBatteryPercent() {
        try {
            BatteryManager bm = (BatteryManager) getSystemService(Context.BATTERY_SERVICE);
            if (bm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                int cap = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
                if (cap >= 0 && cap <= 100) return cap;
            }
            Intent sticky = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (sticky != null) {
                int level = sticky.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = sticky.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
                if (level >= 0 && scale > 0) {
                    return Math.round((level * 100f) / scale);
                }
            }
        } catch (Throwable ignored) {}
        return -1;
    }

    private void executeCommandAndRespond(String rawTranscript, String command, String lang) {
        List<String> chained = splitChainedCommands(command);
        if (chained.size() > 1) {
            executeChainedCommandsAndRespond(rawTranscript, chained, lang);
            return;
        }
        String singleReply = executeSingleNativeCommand(rawTranscript, command, lang, true);
        if (singleReply != null) {
            if (!singleReply.isEmpty()) {
                finishWithSpeech(singleReply, lang);
            }
            return;
        }
        // Delegated to JS Bridge
        TaktPlayerPlugin.dispatchNativeVoiceCommand(
            rawTranscript,
            "delegate",
            command,
            lang,
            false
        );
        if (!appInForeground) {
            boolean isEn = "en-US".equals(lang);
            finishWithSpeech(
                isEn
                    ? "Got it, Leo saved that command and will open it once ReFourX is on screen."
                    : "Siap, perintah itu sudah Leo simpan dan akan dibuka begitu layar ReFourX aktif.",
                lang
            );
        } else {
            // Release mic & ducking cleanly so JS playback + single voice response never collide with native TTS
            exitActiveCommandMode(false);
        }
    }

    private void executeChainedCommandsAndRespond(String rawTranscript, List<String> clauses, String lang) {
        boolean isEn = "en-US".equals(lang);
        List<String> spokenParts = new ArrayList<>();
        boolean asyncSongTriggered = false;
        for (String clause : clauses) {
            String moodQ = extractMoodQuery(clause);
            String songQ = moodQ != null ? moodQ : extractSongQuery(clause);
            if (songQ != null && !songQ.isEmpty() && !asyncSongTriggered) {
                asyncSongTriggered = true;
                executeNativeVoiceSongSearch(rawTranscript, songQ, moodQ != null, lang);
                continue;
            }
            String reply = executeSingleNativeCommand(rawTranscript, clause, lang, false);
            if (reply != null && !reply.isEmpty()) {
                spokenParts.add(reply);
            }
        }
        if (asyncSongTriggered) {
            return;
        }
        if (!spokenParts.isEmpty()) {
            StringBuilder joined = new StringBuilder();
            for (int i = 0; i < spokenParts.size(); i++) {
                if (i > 0) joined.append(" ");
                joined.append(spokenParts.get(i));
            }
            finishWithSpeech(joined.toString(), lang);
        } else {
            finishWithSpeech(isEn ? "Done." : "Siap, semua perintah sudah dijalankan.", lang);
        }
    }

    /**
     * Executes a single command natively if supported.
     * Returns non-null confirmation text (or "" when async/silent handled) if handled natively,
     * or null if the command should be delegated to the JS bridge.
     */
    @Nullable
    private String executeSingleNativeCommand(String rawTranscript, String command, String lang, boolean allowAsyncSongSearch) {
        String lower = command.toLowerCase(Locale.ROOT).replaceAll("\\s+", " ").trim();
        String core = stripPoliteFillers(lower);
        boolean isEn = "en-US".equals(lang);
        TaktPlaybackService playback = TaktPlaybackService.instance;

        // 1. Direct Native Transport Controls (work 100% reliably with screen off & WebView frozen)
        if (core.matches("^(next(\\s+song|\\s+track)?|lanjut(\\s+lagu)?|berikutnya|lagu\\s+berikutnya|lagu\\s+selanjutnya|selanjutnya|lewati(\\s+lagu(\\s+ini)?)?|skip(\\s+(this\\s+)?(song|track)|\\s+lagu(\\s+ini)?)?|ganti\\s+lagu)$")) {
            if (playback != null) {
                playback.executeVoiceTransport("NEXT");
            }
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "next", "", lang, true);
            return isEn ? "Next track." : "Lagu berikutnya.";
        }

        if (core.matches("^(prev|previous(\\s+song|\\s+track)?|sebelumnya|lagu\\s+sebelumnya|back|kembali|putar\\s+sebelumnya)$")) {
            if (playback != null) {
                playback.executeVoiceTransport("PREV");
            }
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "prev", "", lang, true);
            return isEn ? "Previous track." : "Lagu sebelumnya.";
        }

        if (core.matches("^(pause(\\s+(the\\s+)?(music|song|track))?|berhenti(\\s+musik|\\s+lagu)?|jeda(\\s+musik|\\s+lagu)?|stop(\\s+(the\\s+)?(music|song|track))?|henti(kan)?(\\s+musik|\\s+lagu)?|mati(in|kan)\\s+(musik(nya)?|lagu(nya)?)|diam)$")) {
            if (playback != null) {
                playback.executeVoiceTransport("PAUSE");
            }
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "pause", "", lang, true);
            return isEn ? "Paused." : "Musik dijeda.";
        }

        if (core.matches("^(ulang(i|in)?(\\s+lagu(\\s+ini)?)?|putar\\s+(ulang|lagi)(\\s+dari\\s+awal)?|dari\\s+awal|repeat(\\s+song)?|restart(\\s+song)?|play\\s+again)$")) {
            if (playback != null) {
                playback.executeVoiceTransport("REPEAT");
            }
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "repeat_track", "", lang, true);
            return isEn ? "Restarting track." : "Mengulang lagu dari awal.";
        }

        if (core.matches("^(play|putar|lanjut(kan|in)?(\\s+(lagi|lagu(nya)?|musik(nya)?))?|resume(\\s+(music|song))?|mulai(\\s+(lagi|lagu(nya)?|musik(nya)?))?|putar\\s+lagu|play\\s+music|nyala(in|kan)\\s+(lagu(nya)?|musik(nya)?))$")) {
            if (playback != null) {
                playback.executeVoiceTransport("PLAY");
            }
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "play", "", lang, true);
            return isEn ? "Playing." : "Melanjutkan musik.";
        }

        if (lower.matches(".*(ini\\s+lagu\\s+apa|lagu\\s+apa\\s+ini|judul\\s+lagu(\\s+ini)?|siapa\\s+penyanyi|what\\s+song\\s+is\\s+this|what'?s\\s+playing|what\\s+is\\s+playing).*")) {
            String announcement = playback != null ? playback.getCurrentTrackAnnouncement(isEn) : null;
            if (announcement == null || announcement.isEmpty()) {
                announcement = isEn ? "No track is currently playing." : "Belum ada lagu yang sedang diputar.";
            }
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "identify_current", "", lang, true);
            return announcement;
        }

        // 1.1 Lyrics & Lockscreen commands ("baca lirik", "buka layar kunci", "tampilkan lirik")
        if (lower.matches(".*(buka\\s+(lirik\\s+)?layar\\s+kunci|tampil(kan|in)\\s+(lirik\\s+)?layar\\s+kunci|open\\s+lockscreen\\s+lyrics).*")) {
            boolean opened = playback != null && playback.openLockscreenLyricsActivitySafely();
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "open_lockscreen_lyrics", "", lang, true);
            return opened
                ? (isEn ? "Opening lockscreen lyrics." : "Membuka layar kunci lirik ReFourX.")
                : (isEn ? "Lockscreen lyrics ready when playback starts." : "Layar kunci lirik siap dibuka saat lagu diputar.");
        }

        if (lower.matches(".*(baca(kan|in)?\\s+lirik|lirik(nya)?\\s+(apa|sekarang)|tampil(kan|in)\\s+lirik|read\\s+lyrics|show\\s+lyrics).*")) {
            if (lower.contains("tampil") || lower.contains("show")) {
                if (playback != null) {
                    playback.openLockscreenLyricsActivitySafely();
                }
            }
            String activeLyric = playback != null ? playback.getCurrentLockscreenActiveLyric() : "";
            String trackInfo = playback != null ? playback.getCurrentTrackAnnouncement(isEn) : "";
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "read_lyrics", activeLyric != null ? activeLyric : "", lang, true);
            if (activeLyric != null && !activeLyric.trim().isEmpty()) {
                return isEn
                    ? ("Current lyric: " + activeLyric.trim())
                    : ("Lirik sekarang: " + activeLyric.trim());
            }
            if (trackInfo != null && !trackInfo.isEmpty()) {
                return isEn
                    ? (trackInfo + " Synced lyrics are still loading or this track is instrumental.")
                    : (trackInfo + " Lirik sinkron belum tersedia atau lagu ini instrumental.");
            }
            return isEn ? "No track is playing right now." : "Belum ada lagu yang sedang diputar untuk dibacakan liriknya.";
        }

        if (lower.matches(".*(volume\\s+(naik|up|tinggi|tambah|besar|gedein)|naik(in|kan)\\s+(volume|suara)|besar(in|kan)\\s+(volume|suara)|gede(in|kan)\\s+(volume|suara)|keras(in|kan)|kenceng(in|kan)|kencang(in|kan)|lebih\\s+keras|louder|turn\\s+(it\\s+)?up).*")) {
            adjustSystemMusicVolume(AudioManager.ADJUST_RAISE);
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "volume_up", "", lang, true);
            return isEn ? "Volume up." : "Volume dinaikkan.";
        }

        if (lower.matches(".*(volume\\s+(turun|down|rendah|kurang|kecil|kecilin)|turun(in|kan)\\s+(volume|suara)|kecil(in|kan)\\s+(volume|suara)|pelan(in|kan)|quieter|softer|turn\\s+(it\\s+)?down).*")) {
            adjustSystemMusicVolume(AudioManager.ADJUST_LOWER);
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "volume_down", "", lang, true);
            return isEn ? "Volume down." : "Volume diturunkan.";
        }

        // 1a. Native exact volume percent ("volume 50 persen", "suara 30%", "set volume to 60") & mute
        Matcher volPercentMatcher = Pattern.compile(
            "(?i)(?:volume|suara)\\s+(?:ke\\s+|di\\s+|jadi\\s+|to\\s+)?(\\d{1,3})\\s*(?:%|persen|percent)?"
        ).matcher(lower);
        if (volPercentMatcher.find()) {
            int pct = Math.max(0, Math.min(100, Integer.parseInt(volPercentMatcher.group(1))));
            setSystemMusicVolumePercent(pct);
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "volume_set", String.valueOf(pct), lang, true);
            return isEn ? "Volume set to " + pct + " percent." : "Volume diatur ke " + pct + " persen.";
        }

        if (core.matches("^(mute|bisukan|senyap|matikan\\s+suara|mute\\s+(the\\s+)?music)$")) {
            setSystemMusicVolumePercent(0);
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "volume_mute", "", lang, true);
            exitActiveCommandMode(false);
            return "";
        }

        if (core.matches("^(shuffle|acak(\\s+lagu)?|toggle\\s+shuffle|mode\\s+acak)$")) {
            if (playback != null) {
                playback.executeVoiceTransport("SHUFFLE");
            }
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "toggle_shuffle", "", lang, true);
            return isEn ? "Shuffle toggled." : "Mode acak lagu diganti.";
        }

        // 1a2. Native Doze-resilient Sleep Timer ("sleep timer 30 menit", "matikan musik 15 menit lagi", "timer 30 menit")
        Matcher sleepMatcher = Pattern.compile(
            "(?i)(?:sleep\\s*timer|timer\\s*tidur|timer|matikan\\s+musik|matiin\\s+musik|berhenti\\s+otomatis)\\s+(?:selama\\s+|dalam\\s+|setelah\\s+|for\\s+)?(\\d{1,3})\\s*(menit|mnt|minute|minutes|min|jam|hour|hours)"
        ).matcher(lower);
        if (sleepMatcher.find()) {
            int rawVal = Math.max(1, Math.min(240, Integer.parseInt(sleepMatcher.group(1))));
            String unit = sleepMatcher.group(2).toLowerCase(Locale.ROOT);
            int totalMin = (unit.startsWith("jam") || unit.startsWith("hour")) ? rawVal * 60 : rawVal;
            if (playback != null) {
                playback.setNativeSleepTimer(totalMin * 60_000L, true);
            }
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "sleep_timer", String.valueOf(totalMin), lang, true);
            return isEn ? "Sleep timer set for " + totalMin + " minutes." : "Timer tidur diatur " + totalMin + " menit.";
        }

        // 1b. Fast on-device seek_relative ("maju 30 detik", "mundur 15 detik", "rewind 10 seconds")
        Matcher seekMatcher = Pattern.compile(
            "(?i)(maju(?:kan)?|loncat(?:kan)?|forward|skip\\s+forward|mundur(?:kan)?|balik(?:kan)?|rewind|skip\\s+back)\\s+(?:sekitar\\s+)?(\\d{1,3})\\s*(detik|dtk|second|seconds|sec|s|menit|mnt|minute|minutes|min)\\b"
        ).matcher(lower);
        if (seekMatcher.find()) {
            int rawVal = Math.max(1, Math.min(600, Integer.parseInt(seekMatcher.group(2))));
            String unit = seekMatcher.group(3).toLowerCase(Locale.ROOT);
            int deltaSec = unit.startsWith("m") ? rawVal * 60 : rawVal;
            String dirWord = seekMatcher.group(1).toLowerCase(Locale.ROOT);
            if (dirWord.startsWith("mundur") || dirWord.startsWith("balik") || dirWord.startsWith("rewind") || dirWord.contains("back")) {
                deltaSec = -deltaSec;
            }
            if (playback != null) {
                playback.executeVoiceSeekRelative(deltaSec);
            }
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "seek_relative", String.valueOf(deltaSec), lang, true);
            int absSec = Math.abs(deltaSec);
            return deltaSec >= 0
                ? (isEn ? "Skipped forward " + absSec + " seconds." : "Maju " + absSec + " detik.")
                : (isEn ? "Rewound " + absSec + " seconds." : "Mundur " + absSec + " detik.");
        }

        // 1c. Native Offline Daily Assistant (works 100% even with screen off & WebView frozen!)
        if (lower.matches(".*(jam\\s+berapa|pukul\\s+berapa|sekarang\\s+jam|what\\s+time\\s+is\\s+it|current\\s+time).*")) {
            Calendar now = Calendar.getInstance();
            SimpleDateFormat fmt = new SimpleDateFormat(isEn ? "h:mm a" : "HH:mm", isEn ? Locale.US : new Locale("id", "ID"));
            String timeStr = fmt.format(now.getTime());
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "native_time", timeStr, lang, true);
            return isEn ? ("It is " + timeStr + " right now.") : ("Sekarang pukul " + timeStr + ".");
        }

        if (lower.matches(".*(hari\\s+apa(\\s+sekarang|\\s+ini)?|tanggal\\s+berapa(\\s+sekarang|\\s+hari\\s+ini)?|what\\s+day\\s+is\\s+it|what'?s\\s+the\\s+date).*")) {
            Calendar now = Calendar.getInstance();
            SimpleDateFormat fmt = new SimpleDateFormat(
                isEn ? "EEEE, MMMM d, yyyy" : "EEEE, d MMMM yyyy",
                isEn ? Locale.US : new Locale("id", "ID")
            );
            String dateStr = fmt.format(now.getTime());
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "native_date", dateStr, lang, true);
            return isEn ? ("Today is " + dateStr + ".") : ("Hari ini " + dateStr + ".");
        }

        if (lower.matches(".*(baterai\\s+berapa|sisa\\s+baterai|cek\\s+baterai|persen\\s+baterai|battery\\s+(level|percent|percentage)).*")) {
            int pct = readCurrentBatteryPercent();
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "native_battery", String.valueOf(pct), lang, true);
            if (pct >= 0) {
                return isEn
                    ? ("Your battery is at " + pct + " percent.")
                    : ("Sisa baterai perangkatmu saat ini " + pct + " persen.");
            }
            return isEn ? "I couldn't read the battery level right now." : "Leo belum bisa membaca status baterai saat ini.";
        }

        if (core.matches("^(tes|test|testing|cek|check|halo|hai|hello|hi|hey|leo\\s+kamu\\s+masih\\s+dengar|kamu\\s+masih\\s+dengar|masih\\s+dengar|are\\s+you\\s+there|can\\s+you\\s+hear\\s+me)$")) {
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "native_ping", "", lang, true);
            return isEn
                ? "Yes! Leo hears you loud and clear. Just say what you need."
                : "Iya, Leo dengar jelas kok! Mau putar lagu apa atau ada yang bisa Leo bantu?";
        }

        if (core.matches("^(makasih|terima\\s+kasih|thanks|thank\\s+you|mantap|keren|oke\\s+makasih)$")) {
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "native_thanks", "", lang, true);
            return isEn ? "You're welcome! Leo is always here." : "Sama-sama! Leo selalu siap bantu kapan aja.";
        }

        // Brief empathetic curhat + automatic comforting music when screen is off / background
        if (!appInForeground && lower.matches(".*(aku\\s+capek|capek\\s+banget|lelah\\s+banget|aku\\s+sedih|lagi\\s+sedih|lagi\\s+galau|aku\\s+galau|aku\\s+stres|lagi\\s+pusing|butuh\\s+hiburan|i'?m\\s+tired|i'?m\\s+sad).*")) {
            String soothingQuery = lower.contains("sedih") || lower.contains("galau") || lower.contains("sad")
                ? "lagu akustik tenang penyemangat hati"
                : "lagu santai lofi chill penghilang penat";
            if (allowAsyncSongSearch) {
                executeNativeVoiceSongSearch(rawTranscript, soothingQuery, true, lang);
                return "";
            }
            return isEn
                ? "Take a deep breath, you've worked hard today. Leo is right here with you."
                : "Tarik napas pelan ya, kamu sudah hebat hari ini. Leo siap nemenin kamu lewat musik yang adem.";
        }

        // 1d. Fast on-device save_offline ("simpan lagu ini offline", "unduh lagu ini")
        if (lower.matches(".*(simpan\\s+(lagu\\s+ini\\s+)?(ke\\s+)?offline|simpen\\s+offline|unduh\\s+lagu\\s+ini|download\\s+(lagu\\s+ini|this\\s+song)|save\\s+(this\\s+song\\s+)?offline).*")) {
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "save_offline", "", lang, false);
            if (!appInForeground) {
                return isEn
                    ? "Saved request to download this track once ReFourX opens."
                    : "Siap, perintah simpan offline sudah Leo catat dan akan dijalankan saat layar ReFourX aktif.";
            }
            exitActiveCommandMode(false);
            return "";
        }

        // 1e. Fast on-device open_artist ("buka profil <artis>", "lihat album <artis>")
        Matcher artistMatcher = Pattern.compile(
            "(?i)^(?:tolong\\s+)?(?:buka|lihat|tampilkan|open|show)\\s+(?:halaman\\s+)?(?:profil(?:\\s+artis)?|artis|penyanyi|album(?:\\s+dari)?|artist(?:\\s+profile)?)\\s+(.+)$"
        ).matcher(command.trim());
        if (artistMatcher.find() && artistMatcher.group(1) != null && !artistMatcher.group(1).trim().isEmpty()) {
            String artistQuery = artistMatcher.group(1).trim();
            TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, "open_artist", artistQuery, lang, false);
            if (!appInForeground) {
                return isEn
                    ? ("Opening " + artistQuery + " as soon as ReFourX is on screen.")
                    : ("Siap, profil " + artistQuery + " akan dibuka begitu layar ReFourX aktif.");
            }
            exitActiveCommandMode(false);
            return "";
        }

        // 2. Native On-Device Song & Mood Playback (works in foreground, background, AND screen-off!)
        if (allowAsyncSongSearch) {
            String moodQuery = extractMoodQuery(command);
            String searchQuery = moodQuery != null ? moodQuery : extractSongQuery(command);
            boolean isMoodRequest = moodQuery != null;
            if (searchQuery != null && !searchQuery.isEmpty()) {
                executeNativeVoiceSongSearch(rawTranscript, searchQuery, isMoodRequest, lang);
                return "";
            }
        }

        return null;
    }

    private void executeNativeVoiceSongSearch(
        String rawTranscript,
        String searchQuery,
        boolean isMoodRequest,
        String lang
    ) {
        final boolean isEn = "en-US".equals(lang);
        final String commandType = isMoodRequest ? "play_mood" : "play_song";
        // Release active mic cleanly while keeping audio ducked briefly for search confirmation
        exitActiveCommandMode(true);
        updateNotification(isEn ? ("Leo searching: " + searchQuery) : ("Leo mencari: " + searchQuery));

        voiceSearchExecutor.execute(() -> {
            List<TaktStreamResolver.SearchCatalogItem> results = TaktStreamResolver.searchCatalog(searchQuery, 8);
            if ((results == null || results.isEmpty()) && !isMoodRequest && !searchQuery.toLowerCase(Locale.ROOT).contains("song")) {
                results = TaktStreamResolver.searchCatalog(searchQuery + " official audio", 8);
            }
            if (results != null && !results.isEmpty()) {
                TaktStreamResolver.SearchCatalogItem top = results.get(0);
                boolean started = TaktPlaybackService.enqueueVoiceSearchItemsAndStart(getApplicationContext(), results);
                if (started) {
                    String topTitle = top.title != null ? top.title.trim() : searchQuery;
                    String topArtist = top.artist != null ? top.artist.trim() : "";
                    String spoken = isEn
                        ? (topArtist.isEmpty() ? ("Playing " + topTitle + ".") : ("Playing " + topTitle + " by " + topArtist + "."))
                        : (topArtist.isEmpty() ? ("Siap, memutar " + topTitle + ".") : ("Siap, memutar " + topTitle + " oleh " + topArtist + "."));
                    TaktPlayerPlugin.dispatchNativeVoiceCommand(
                        rawTranscript,
                        commandType,
                        topArtist.isEmpty() ? topTitle : (topTitle + " - " + topArtist),
                        lang,
                        true
                    );
                    mainHandler.post(() -> finishWithSpeech(spoken, lang));
                    return;
                }
            }
            // Fallback to JS bridge (e.g., offline IndexedDB library search when no internet)
            mainHandler.post(() -> {
                setMusicDucking(false);
                if (appInForeground) {
                    TaktPlayerPlugin.dispatchNativeVoiceCommand(rawTranscript, commandType, searchQuery, lang, false);
                } else {
                    finishWithSpeech(
                        isEn
                            ? ("Sorry, I couldn't find " + searchQuery + " right now.")
                            : ("Maaf, Leo belum nemu lagu " + searchQuery + " sekarang. Cek koneksi internet ya."),
                        lang
                    );
                }
            });
        });
    }

    @Nullable
    private String extractMoodQuery(String command) {
        String core = stripPoliteFillers(command.toLowerCase(Locale.ROOT).replaceAll("\\s+", " ").trim());
        Matcher m = Pattern.compile(
            "(?i)^(?:(?:aku|gua|gw|lagi)\\s+)?(?:putar(?:kan|in)?|puter(?:kan|in)?|setel(?:kan|in)?|stel(?:kan|in)?|main(?:in|kan)?|nyala(?:in|kan)|gas(?:in)?|kasih|play|mau|pengen|pingin|butuh)?\\s*(?:(?:lagu|musik|music)\\s+)?(?:(?:buat|untuk|mood|vibe|yang)\\s+)?(santai|semangat|fokus|galau|sedih|tidur|rebahan|pesta|olahraga|belajar|kerja|adem|kalem|hype|chill|relax|energetic|workout|focus|study|sad|sleep|party)(?:\\s+(?:mood|vibes?|dong|aja))?$"
        ).matcher(core);
        if (!m.matches()) return null;
        String token = m.group(1).toLowerCase(Locale.ROOT);
        switch (token) {
            case "santai":
            case "chill":
            case "relax":
            case "adem":
            case "kalem":
                return "lagu santai pop indie akustik indonesia";
            case "semangat":
            case "energetic":
            case "workout":
            case "olahraga":
            case "hype":
                return "upbeat energetic workout pop hits";
            case "fokus":
            case "focus":
            case "study":
            case "belajar":
            case "kerja":
                return "lofi instrumental study focus beats";
            case "galau":
            case "sedih":
            case "sad":
                return "lagu galau sedih pop indonesia";
            case "tidur":
            case "sleep":
            case "rebahan":
                return "soft calm piano ambient sleep music";
            case "pesta":
            case "party":
                return "party dance remix club hits";
            default:
                return null;
        }
    }

    @Nullable
    private String extractSongQuery(String command) {
        String cleanedCmd = command == null ? "" : command.trim();
        cleanedCmd = cleanedCmd
            .replaceAll("(?i)^(?:(?:eh|nah|tolong|coba|bisa|boleh|mohon|aku|gua|gw|saya|please|can\\s+you|could\\s+you)\\s+){1,3}", "")
            .replaceAll("(?i)\\s+(?:dong|ya|yah|nih|deh|aja|saja|sih|sebentar|bentar|dulu|sekarang|now|please|pls|bro|bang|kak)$", "")
            .replaceAll("(?i)\\s+(?:dong|ya|yah|nih|deh|aja|saja|sih|sebentar|bentar|dulu)$", "")
            .replaceAll("[.?!,]+$", "")
            .trim();
        String[] patterns = new String[]{
            "(?i)^(?:carikan|cariin|cari)\\s+(?:lagu|musik)\\s+(?:yang\\s+)?(?:berjudul|judul)?\\s*(.+)$",
            "(?i)^(?:putar(?:kan|in)?|puter(?:kan|in)?|setel(?:kan|in)?|stel(?:kan|in)?|main(?:in|kan)|nyala(?:in|kan)|gas(?:in)?|kasih|ganti(?:\\s+ke)?)\\s+(?:lagu|lagunya|musik)\\s+(?:yang\\s+)?(?:berjudul\\s+|judul\\s+)?(.+)$",
            "(?i)^(?:mau|pengen|pingin|ingin)?\\s*denger(?:in|kan)?\\s+(?:lagu\\s+|lagunya\\s+|musik\\s+)?(.+)$",
            "(?i)^(?:putar(?:kan|in)?|puter(?:kan|in)?|setel(?:kan|in)?|stel(?:kan|in)?|main(?:in|kan)|playin|gasin)\\s+(.+)$",
            "(?i)^(?:lagu|lagunya|musik)\\s+(?:yang\\s+)?(?:berjudul\\s+|judul\\s+)?(.+)$",
            "(?i)^(?:find|search(?:\\s+for)?)\\s+(?:a\\s+|the\\s+)?song\\s+(?:titled|called|named)\\s+(.+)$",
            "(?i)^find\\s+song\\s+(.+)$",
            "(?i)^play\\s+(?:the\\s+|a\\s+)?(?:song|track|music)\\s+(?:titled\\s+|called\\s+|named\\s+)?(.+)$",
            "(?i)^(?:play|listen\\s+to)\\s+(.+)$",
            "(?i)^song\\s+(.+)$"
        };
        for (String regex : patterns) {
            Matcher m = Pattern.compile(regex).matcher(cleanedCmd);
            if (m.matches() && m.groupCount() >= 1) {
                String q = m.group(1);
                if (q != null) {
                    q = q.replaceAll("(?i)^(?:yang\\s+)?(?:berjudul|judul|titled|called|named)\\s+", "")
                        .replaceAll("(?i)\\s+(?:dong|ya|yah|nih|deh|aja|saja|sih|sekarang|please|pls)$", "")
                        .trim();
                    if (!q.isEmpty() && !q.matches("(?i)^(musik|music|lagu|lagunya|song|it|ini|itu|apa|sekarang|now|berikutnya|selanjutnya|sebelumnya|yang|saja|aja|dong|lagi|playlist)$")) {
                        return q;
                    }
                }
            }
        }
        return null;
    }

    private void setSystemMusicVolumePercent(int percent) {
        if (audioManager == null) return;
        try {
            int max = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            int target = Math.max(0, Math.min(max, Math.round((percent / 100.0f) * max)));
            audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, target, 0);
        } catch (Throwable t) {
            Log.w(TAG, "Failed setting STREAM_MUSIC volume percent", t);
        }
    }

    private void adjustSystemMusicVolume(int direction) {
        if (audioManager == null) return;
        try {
            audioManager.adjustStreamVolume(AudioManager.STREAM_MUSIC, direction, 0);
            audioManager.adjustStreamVolume(AudioManager.STREAM_MUSIC, direction, 0);
        } catch (Throwable t) {
            Log.w(TAG, "Failed adjusting STREAM_MUSIC volume", t);
        }
    }

    private void finishWithSpeech(String text, String lang) {
        exitActiveCommandMode(true);
        speakFeedback(text, lang, () -> {
            setMusicDucking(false);
            if (!standbyEnabled && !activeCommandMode && !isDestroyed) {
                stopForegroundCompat();
                stopSelf();
            }
        });
    }

    private void requestTtsAudioFocus() {
        if (audioManager == null || ttsAudioFocusHeld) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANT)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build();
                AudioFocusRequest focusReq = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                    .setAudioAttributes(attrs)
                    .setOnAudioFocusChangeListener(ttsFocusChangeListener)
                    .build();
                ttsAudioFocusRequest = focusReq;
                int res = audioManager.requestAudioFocus(focusReq);
                ttsAudioFocusHeld = (res == AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
            } else {
                int res = audioManager.requestAudioFocus(
                    ttsFocusChangeListener,
                    AudioManager.STREAM_MUSIC,
                    AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
                );
                ttsAudioFocusHeld = (res == AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
            }
        } catch (Throwable t) {
            Log.w(TAG, "requestTtsAudioFocus skipped", t);
        }
    }

    private void abandonTtsAudioFocus() {
        if (audioManager == null || !ttsAudioFocusHeld) return;
        ttsAudioFocusHeld = false;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && ttsAudioFocusRequest instanceof AudioFocusRequest) {
                audioManager.abandonAudioFocusRequest((AudioFocusRequest) ttsAudioFocusRequest);
                ttsAudioFocusRequest = null;
            } else {
                audioManager.abandonAudioFocus(ttsFocusChangeListener);
            }
        } catch (Throwable t) {
            Log.w(TAG, "abandonTtsAudioFocus skipped", t);
        }
    }

    private boolean isNightQuietHours() {
        int hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
        return hour >= 22 || hour < 6;
    }

    private void speakFeedback(String text, String lang, @Nullable Runnable onDone) {
        if (!ttsReady || tts == null || text == null || text.trim().isEmpty()) {
            if (onDone != null) mainHandler.post(onDone);
            return;
        }
        try {
            String spoken = prepareNativeNaturalTtsText(text, lang);
            if (spoken.isEmpty()) {
                if (onDone != null) mainHandler.post(onDone);
                return;
            }
            Locale loc = "en-US".equalsIgnoreCase(lang) ? Locale.US : new Locale("id", "ID");
            applyLeoTtsVoice(tts, loc, preferredVoiceGender);
            boolean nightQuiet = isNightQuietHours();
            tts.setSpeechRate(nightQuiet ? NIGHT_QUIET_TTS_RATE : NORMAL_TTS_RATE);
            final String uttId = "rfx_voice_" + System.currentTimeMillis();
            final boolean[] callbackFired = new boolean[]{false};
            ttsSpeaking = true;
            ttsSpeakingGlobal = true;
            stopRecognitionInternal();
            requestTtsAudioFocus();
            Runnable fireOnce = () -> {
                if (!callbackFired[0]) {
                    callbackFired[0] = true;
                    ttsSpeaking = false;
                    ttsSpeakingGlobal = false;
                    abandonTtsAudioFocus();
                    if (onDone != null) onDone.run();
                }
            };
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override
                public void onStart(String utteranceId) {}

                @Override
                public void onDone(String utteranceId) {
                    if (uttId.equals(utteranceId)) {
                        mainHandler.post(fireOnce);
                    }
                }

                @Override
                public void onError(String utteranceId) {
                    if (uttId.equals(utteranceId)) {
                        mainHandler.post(fireOnce);
                    }
                }
            });
            Bundle params = new Bundle();
            params.putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, AudioManager.STREAM_MUSIC);
            params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, nightQuiet ? NIGHT_QUIET_TTS_VOLUME : 1.0f);
            tts.speak(spoken, TextToSpeech.QUEUE_FLUSH, params, uttId);
            // Failsafe timeout so music volume & audio focus are ALWAYS restored even if TTS engine stalls
            mainHandler.postDelayed(fireOnce, 6_500L);
        } catch (Throwable t) {
            ttsSpeaking = false;
            ttsSpeakingGlobal = false;
            abandonTtsAudioFocus();
            Log.w(TAG, "TTS speakFeedback failed", t);
            if (onDone != null) mainHandler.post(onDone);
        }
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        isDestroyed = true;
        standbyRunning = false;
        activeListening = false;
        activeCommandMode = false;
        standbyProbeActive = false;
        standbyProbeEndedAtMs = 0L;
        ttsSpeaking = false;
        ttsSpeakingGlobal = false;
        if (batteryReceiverRegistered) {
            try {
                unregisterReceiver(batteryAndPowerSaveReceiver);
            } catch (Throwable ignored) {}
            batteryReceiverRegistered = false;
        }
        if (screenReceiverRegistered) {
            try {
                unregisterReceiver(screenStateReceiver);
            } catch (Throwable ignored) {}
            screenReceiverRegistered = false;
        }
        stopSilentVadLoop();
        voiceSearchExecutor.shutdownNow();
        mainHandler.removeCallbacksAndMessages(null);
        setMusicDucking(false);
        abandonTtsAudioFocus();
        releaseBluetoothSco();
        releaseCommandWakeLock();
        releaseStandbyWakeLock();
        destroySpeechRecognizer();
        if (tts != null) {
            try {
                tts.stop();
                tts.shutdown();
            } catch (Throwable ignored) {}
            tts = null;
        }
        if (activeService == this) {
            activeService = null;
        }
        super.onDestroy();
    }
}
