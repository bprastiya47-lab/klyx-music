package __TAKT_PACKAGE__;

import android.Manifest;
import android.app.PictureInPictureParams;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.OpenableColumns;
import android.util.Log;
import android.util.Rational;
import android.view.View;
import android.webkit.PermissionRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.annotation.RequiresApi;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;
import java.io.File;

/**
 * Minimal BridgeActivity registering TaktPlayerPlugin (Media3 native engine).
 * Playback lifecycle, audio focus, wake locks, and notifications are owned by TaktPlaybackService.
 */
public class MainActivity extends BridgeActivity {
    private static final String TAG = "TAKT";
    public static final int REQ_POST_NOTIFICATIONS = 101;
    private static final int REQ_MEDIA_CAPTURE = 102;
    private static final int REQ_VOICE_STANDBY_AUDIO = 103;
    public static final String EXTRA_WIDGET_ACTION = "refourx_widget_action";
    public static final String EXTRA_WIDGET_MOOD = "refourx_widget_mood";
    private static final long NATIVE_SPLASH_MAX_HOLD_MS = 750L;
    private static final long STARTUP_NOTIF_PERM_DELAY_MS = 2_800L;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private volatile boolean webViewFirstPaintReady = false;
    private long splashInstallUptimeMs = 0L;
    private PermissionRequest pendingWebPermissionRequest = null;
    private String[] pendingWebResources = null;
    private String pendingVoiceStandbyLanguage = "id-ID";
    private boolean pendingVoiceTriggerAfterGrant = false;
    private String pendingVoiceTriggerSource = "orb_tap";
    private boolean pendingVoiceStartStandbyAfterGrant = false;
    private boolean askedStartupNotificationPerm = false;
    private final Runnable deferredNotificationPermTask = this::requestStartupNotificationPermissionIfNeeded;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Install AndroidX Core SplashScreen BEFORE super.onCreate() and hold it cleanly
        // until WebView onPageFinished (or max 750ms) so there is zero blank flash between OS splash and WebView.
        splashInstallUptimeMs = SystemClock.uptimeMillis();
        try {
            SplashScreen splashScreen = SplashScreen.installSplashScreen(this);
            splashScreen.setKeepOnScreenCondition(() ->
                !webViewFirstPaintReady
                    && (SystemClock.uptimeMillis() - splashInstallUptimeMs) < NATIVE_SPLASH_MAX_HOLD_MS
            );
        } catch (Throwable t) {
            Log.w(TAG, "Core SplashScreen install skipped", t);
        }
        registerPlugin(TaktPlayerPlugin.class);
        registerPlugin(TaktVaultPlugin.class);
        super.onCreate(savedInstanceState);
        try {
            getWindow().getDecorView().setBackgroundColor(Color.parseColor("#0B0F0C"));
        } catch (Throwable ignored) {}
        configureEdgeToEdgeWindowInsets();

        // Defer Android 13+ notification permission dialog until after the Splash Intro finishes
        // so the system popup never interrupts or overlaps the intro animation.
        mainHandler.removeCallbacks(deferredNotificationPermTask);
        mainHandler.postDelayed(deferredNotificationPermTask, STARTUP_NOTIF_PERM_DELAY_MS);

        boolean isDebuggable = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        WebView.setWebContentsDebuggingEnabled(isDebuggable);

        // Configure unified API base URL injected by patch-android.mjs (S5)
        try {
            int apiBaseResId = getResources().getIdentifier("takt_api_base", "string", getPackageName());
            if (apiBaseResId != 0) {
                String apiBase = getString(apiBaseResId);
                if (apiBase != null && apiBase.startsWith("https://")) {
                    TaktStreamResolver.setApiBaseUrl(apiBase);
                }
            }
        } catch (Throwable t) {
            Log.w(TAG, "Failed to read takt_api_base string resource", t);
        }

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView wv = this.bridge.getWebView();
            wv.setBackgroundColor(Color.parseColor("#0B0F0C"));
            wv.setWebViewClient(new BridgeWebViewClient(this.bridge) {
                @Override
                public void onPageFinished(WebView view, String url) {
                    super.onPageFinished(view, url);
                    webViewFirstPaintReady = true;
                }
            });
            WebSettings ws = wv.getSettings();
            ws.setMediaPlaybackRequiresUserGesture(false);
            // Harden WebView against local file / content provider exposure (Tahap 3.1)
            ws.setAllowFileAccess(false);
            ws.setAllowContentAccess(false);
            ws.setAllowFileAccessFromFileURLs(false);
            ws.setAllowUniversalAccessFromFileURLs(false);
            wv.setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
                @Override
                public void onPermissionRequest(final PermissionRequest request) {
                    if (request == null) return;
                    String originStr = request.getOrigin() != null ? request.getOrigin().toString() : "";
                    if (!TaktBoostMapper.isAllowedCapacitorOrigin(originStr)) {
                        Log.w(TAG, "Denied WebView media permission for untrusted origin: " + originStr);
                        try {
                            request.deny();
                        } catch (Throwable t) {
                            Log.w(TAG, "Failed denying untrusted permission request", t);
                        }
                        return;
                    }

                    boolean wantsAudio = false;
                    boolean wantsVideo = false;
                    String[] resources = request.getResources();
                    if (resources != null) {
                        for (String r : resources) {
                            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) {
                                wantsAudio = true;
                            } else if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) {
                                wantsVideo = true;
                            }
                        }
                    }

                    if (wantsAudio || wantsVideo) {
                        final boolean reqAudio = wantsAudio;
                        final boolean reqVideo = wantsVideo;
                        runOnUiThread(() -> {
                            java.util.List<String> grantedRes = new java.util.ArrayList<>();
                            java.util.List<String> missingAndroidPerms = new java.util.ArrayList<>();

                            if (reqAudio) {
                                grantedRes.add(PermissionRequest.RESOURCE_AUDIO_CAPTURE);
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                                    && checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                                        != PackageManager.PERMISSION_GRANTED) {
                                    missingAndroidPerms.add(Manifest.permission.RECORD_AUDIO);
                                }
                            }
                            if (reqVideo) {
                                grantedRes.add(PermissionRequest.RESOURCE_VIDEO_CAPTURE);
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                                    && checkSelfPermission(Manifest.permission.CAMERA)
                                        != PackageManager.PERMISSION_GRANTED) {
                                    missingAndroidPerms.add(Manifest.permission.CAMERA);
                                }
                            }

                            String[] resArr = grantedRes.toArray(new String[0]);
                            if (missingAndroidPerms.isEmpty()) {
                                try {
                                    request.grant(resArr);
                                } catch (Throwable t) {
                                    Log.w(TAG, "Failed to grant media capture permission", t);
                                }
                            } else {
                                if (pendingWebPermissionRequest != null) {
                                    try {
                                        pendingWebPermissionRequest.deny();
                                    } catch (Throwable t) {
                                        Log.w(TAG, "Failed to deny previous permission request", t);
                                    }
                                }
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                                    pendingWebPermissionRequest = request;
                                    pendingWebResources = resArr;
                                    requestPermissions(
                                        missingAndroidPerms.toArray(new String[0]),
                                        REQ_MEDIA_CAPTURE
                                    );
                                } else {
                                    try {
                                        request.grant(resArr);
                                    } catch (Throwable t) {
                                        Log.w(TAG, "Failed to grant media capture permission on API < 23", t);
                                    }
                                }
                            }
                        });
                        return;
                    }
                    super.onPermissionRequest(request);
                }
            });
        }

        handleWidgetIntent(getIntent());
        handleIncomingAudioIntent(getIntent());
    }

    public void notifyWebIntroComplete() {
        webViewFirstPaintReady = true;
        mainHandler.removeCallbacks(deferredNotificationPermTask);
        mainHandler.postDelayed(deferredNotificationPermTask, 320L);
    }

    private void requestStartupNotificationPermissionIfNeeded() {
        if (isFinishing() || isDestroyed()) return;
        if (askedStartupNotificationPerm || Build.VERSION.SDK_INT < 33) return;
        askedStartupNotificationPerm = true;
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED) {
            try {
                ActivityCompat.requestPermissions(
                    this,
                    new String[]{Manifest.permission.POST_NOTIFICATIONS},
                    REQ_POST_NOTIFICATIONS
                );
            } catch (Throwable t) {
                Log.w(TAG, "Deferred POST_NOTIFICATIONS request skipped", t);
            }
        }
    }

    private void configureEdgeToEdgeWindowInsets() {
        try {
            WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
            View content = findViewById(android.R.id.content);
            if (content != null) {
                content.setBackgroundColor(Color.parseColor("#0B0F0C"));
                WindowInsetsCompat initial = ViewCompat.getRootWindowInsets(content);
                if (initial != null) {
                    Insets bars = initial.getInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                    );
                    content.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                }
                ViewCompat.setOnApplyWindowInsetsListener(content, (v, insets) -> {
                    Insets bars = insets.getInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                    );
                    if (v.getPaddingLeft() != bars.left
                        || v.getPaddingTop() != bars.top
                        || v.getPaddingRight() != bars.right
                        || v.getPaddingBottom() != bars.bottom) {
                        v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                    }
                    return insets;
                });
                ViewCompat.requestApplyInsets(content);
            }
        } catch (Throwable t) {
            Log.w(TAG, "Edge-to-edge WindowInsets setup skipped", t);
        }
    }

    public boolean enterVideoPipMode() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return false;
        }
        try {
            if (!getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) {
                return false;
            }
            PictureInPictureParams params = new PictureInPictureParams.Builder()
                .setAspectRatio(new Rational(16, 9))
                .build();
            return enterPictureInPictureMode(params);
        } catch (Throwable t) {
            Log.w(TAG, "enterVideoPipMode failed", t);
            return false;
        }
    }

    @RequiresApi(api = Build.VERSION_CODES.O)
    @Override
    public void onPictureInPictureModeChanged(boolean isInPictureInPictureMode, Configuration newConfig) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig);
        TaktPlayerPlugin.dispatchPipModeChanged(isInPictureInPictureMode);
        dispatchWebUiLifecycleEvent(
            isInPictureInPictureMode ? "refourx:android-pip-enter" : "refourx:android-pip-exit"
        );
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent == null) return;
        setIntent(intent);
        Uri data = intent.getData();
        if (data != null && isKlyxAuthDeepLink(data)) {
            Log.i(TAG, "Captured OAuth deep-link callback scheme=" + data.getScheme());
            if (this.bridge != null) {
                this.bridge.onNewIntent(intent);
            }
            return;
        }
        handleWidgetIntent(intent);
        handleIncomingAudioIntent(intent);
    }

    private void handleIncomingAudioIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (!Intent.ACTION_VIEW.equals(action) && !Intent.ACTION_SEND.equals(action)) {
            return;
        }
        try {
            Uri audioUri = Intent.ACTION_SEND.equals(action)
                ? (Build.VERSION.SDK_INT >= 33
                    ? intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class)
                    : intent.getParcelableExtra(Intent.EXTRA_STREAM))
                : intent.getData();
            if (audioUri == null) return;
            if (!OfflineCachePolicy.isAllowedIncomingAudioUriScheme(audioUri.getScheme())) {
                return;
            }
            String mime = intent.getType();
            if (mime == null || mime.trim().isEmpty()) {
                mime = getContentResolver().getType(audioUri);
            }
            if (!OfflineCachePolicy.isAllowedIncomingAudioMime(mime)) {
                return;
            }
            String displayName = resolveDisplayName(audioUri);
            TaktPlayerPlugin.dispatchIncomingAudioFile(audioUri.toString(), mime, displayName);
        } catch (Throwable t) {
            Log.w(TAG, "Failed handling incoming audio intent", t);
        }
    }

    private String resolveDisplayName(Uri uri) {
        if (uri == null) return "Audio Lokal";
        try (Cursor cursor = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String name = cursor.getString(idx);
                    if (name != null && !name.trim().isEmpty()) return name.trim();
                }
            }
        } catch (Throwable ignored) {}
        String last = uri.getLastPathSegment();
        return (last != null && !last.trim().isEmpty()) ? last.trim() : "Audio Lokal";
    }

    private void handleWidgetIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getStringExtra(EXTRA_WIDGET_ACTION);
        String moodId = intent.getStringExtra(EXTRA_WIDGET_MOOD);

        Uri data = intent.getData();
        if ((action == null || action.trim().isEmpty()) && data != null && isWidgetDeepLink(data)) {
            action = data.getQueryParameter("action");
            moodId = data.getQueryParameter("mood");
        }

        if (action == null || action.trim().isEmpty()) return;
        String normalized = action.trim().toUpperCase(java.util.Locale.US);
        if (!isAllowedWidgetAction(normalized)) {
            Log.w(TAG, "Ignored untrusted widget action: " + normalized);
            return;
        }

        // Clear extras so activity recreation does not replay stale actions
        intent.removeExtra(EXTRA_WIDGET_ACTION);
        intent.removeExtra(EXTRA_WIDGET_MOOD);

        TaktPlaybackStore.savePendingWidgetAction(this, normalized, moodId);
        TaktPlayerPlugin.dispatchWidgetAction(normalized, moodId);
    }

    private static boolean isAllowedWidgetAction(String action) {
        return "ACTION_PREV".equals(action)
            || "ACTION_PLAY_PAUSE".equals(action)
            || "ACTION_NEXT".equals(action)
            || "ACTION_LIKE".equals(action)
            || "ACTION_SUMMON_X".equals(action)
            || "ACTION_PLAY_MOOD".equals(action)
            || "ACTION_SEARCH".equals(action)
            || "ACTION_OFFLINE".equals(action);
    }

    private static boolean isWidgetDeepLink(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        String host = uri.getHost();
        if (scheme == null || host == null) return false;
        if (!"widget".equalsIgnoreCase(host)) return false;
        return "refourx".equalsIgnoreCase(scheme)
            || "klyx".equalsIgnoreCase(scheme)
            || "takt".equalsIgnoreCase(scheme)
            || "com.klyx.music".equalsIgnoreCase(scheme);
    }

    private static boolean isKlyxAuthDeepLink(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        String host = uri.getHost();
        if (scheme == null || host == null) return false;
        if (!"auth".equalsIgnoreCase(host)) return false;
        return "com.klyx.music".equalsIgnoreCase(scheme)
            || "refourx".equalsIgnoreCase(scheme)
            || "klyx".equalsIgnoreCase(scheme)
            || "takt".equalsIgnoreCase(scheme);
    }

    /**
     * Resolves an Android 11+ scoped-storage safe `FileProvider` content URI for sharing exported
     * audio/video/image media files directly to WhatsApp, Instagram, or Telegram without FileUriExposedException.
     */
    public static Uri buildShareableFileProviderUri(Context context, File file) {
        if (context == null || file == null) return null;
        String authority = context.getPackageName() + ".fileprovider";
        return FileProvider.getUriForFile(context, authority, file);
    }

    /**
     * Launches a scoped Android share chooser with explicit `FLAG_GRANT_READ_URI_PERMISSION` + `ClipData`
     * so target apps (WhatsApp/Instagram) can immediately read the exported media file on Android 11+.
     */
    public boolean shareMediaFileViaFileProvider(File file, String mimeType, String chooserTitle) {
        if (file == null || !file.exists()) return false;
        try {
            Uri contentUri = buildShareableFileProviderUri(this, file);
            if (contentUri == null) return false;
            String safeMime = (mimeType != null && !mimeType.trim().isEmpty()) ? mimeType : "*/*";
            Intent sendIntent = new Intent(Intent.ACTION_SEND);
            sendIntent.setType(safeMime);
            sendIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
            sendIntent.setClipData(ClipData.newRawUri(chooserTitle != null ? chooserTitle : "ReFourX Media", contentUri));
            sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(sendIntent, chooserTitle != null ? chooserTitle : "Bagikan Media ReFourX");
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(chooser);
            return true;
        } catch (Throwable t) {
            Log.w(TAG, "Failed to share media file via FileProvider", t);
            return false;
        }
    }

    @Override
    public void onBackPressed() {
        TaktPlaybackService svc = TaktPlaybackService.instance;
        if (svc != null && svc.isCurrentlyPlaying()) {
            moveTaskToBack(true);
            return;
        }
        super.onBackPressed();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_POST_NOTIFICATIONS) {
            boolean granted = grantResults != null
                && grantResults.length > 0
                && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            boolean permanentlyDenied = !granted
                && Build.VERSION.SDK_INT >= 33
                && !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS);
            TaktPlayerPlugin.dispatchNotificationPermissionResult(granted, permanentlyDenied);
            return;
        }

        if (requestCode == REQ_MEDIA_CAPTURE && pendingWebPermissionRequest != null) {
            boolean allGranted = grantResults != null && grantResults.length > 0;
            if (allGranted) {
                for (int r : grantResults) {
                    if (r != PackageManager.PERMISSION_GRANTED) {
                        allGranted = false;
                        break;
                    }
                }
            }
            try {
                if (allGranted && pendingWebResources != null && pendingWebResources.length > 0) {
                    pendingWebPermissionRequest.grant(pendingWebResources);
                } else {
                    pendingWebPermissionRequest.deny();
                }
            } catch (Throwable t) {
                Log.w(TAG, "Failed to resolve pending web permission request", t);
            }
            pendingWebPermissionRequest = null;
            pendingWebResources = null;
            return;
        }

        if (requestCode == REQ_VOICE_STANDBY_AUDIO) {
            boolean hasMic = ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED;
            boolean shouldTriggerNow = pendingVoiceTriggerAfterGrant;
            String triggerSrc = pendingVoiceTriggerSource != null ? pendingVoiceTriggerSource : "orb_tap";
            boolean keepStandby = pendingVoiceStartStandbyAfterGrant
                || ReFourXVoiceService.isStandbyPreferenceEnabled(this);
            pendingVoiceTriggerAfterGrant = false;
            pendingVoiceStartStandbyAfterGrant = false;
            String route = ReFourXVoiceService.getDetectedAudioRoute(this);

            if (hasMic) {
                if (shouldTriggerNow) {
                    if (keepStandby && !ReFourXVoiceService.isStandbyRunning()) {
                        ReFourXVoiceService.startStandby(this, pendingVoiceStandbyLanguage);
                    }
                    boolean triggered = ReFourXVoiceService.triggerActiveListening(
                        this,
                        triggerSrc,
                        pendingVoiceStandbyLanguage
                    );
                    TaktPlayerPlugin.dispatchNativeVoiceStatus(
                        ReFourXVoiceService.isStandbyRunning() || keepStandby,
                        triggered,
                        route,
                        triggered ? "listening" : "error",
                        triggered ? "" : "Gagal memulai mikrofon Leo setelah izin diberikan."
                    );
                } else {
                    boolean started = ReFourXVoiceService.startStandby(this, pendingVoiceStandbyLanguage);
                    TaktPlayerPlugin.dispatchNativeVoiceStatus(
                        started,
                        false,
                        route,
                        started ? "standby" : "error",
                        started ? "" : "Gagal mengaktifkan layanan mikrofon siaga Leo."
                    );
                }
            } else {
                boolean permanentlyDenied = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    && !shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO);
                TaktPlayerPlugin.dispatchNativeVoiceStatus(
                    false,
                    false,
                    route,
                    permanentlyDenied ? "permission_permanently_denied" : "permission_denied",
                    permanentlyDenied
                        ? "Izin mikrofon ditolak permanen. Buka Pengaturan Aplikasi untuk mengaktifkan mikrofon Leo."
                        : "Izin mikrofon diperlukan agar Leo bisa mendengarmu."
                );
            }
        }
    }

    public void requestVoicePermissionAndTrigger(String source, String language) {
        pendingVoiceStandbyLanguage = (language != null && !language.trim().isEmpty()) ? language.trim() : "id-ID";
        pendingVoiceTriggerSource = (source != null && !source.trim().isEmpty()) ? source.trim() : "orb_tap";
        pendingVoiceTriggerAfterGrant = true;
        pendingVoiceStartStandbyAfterGrant = ReFourXVoiceService.isStandbyPreferenceEnabled(this);
        runOnUiThread(() -> {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M
                || ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                pendingVoiceTriggerAfterGrant = false;
                boolean triggered = ReFourXVoiceService.triggerActiveListening(
                    this,
                    pendingVoiceTriggerSource,
                    pendingVoiceStandbyLanguage
                );
                TaktPlayerPlugin.dispatchNativeVoiceStatus(
                    ReFourXVoiceService.isStandbyRunning() || pendingVoiceStartStandbyAfterGrant,
                    triggered,
                    ReFourXVoiceService.getDetectedAudioRoute(this),
                    triggered ? "listening" : "error",
                    triggered ? "" : "Gagal memulai mikrofon Leo."
                );
                return;
            }
            java.util.List<String> needed = new java.util.ArrayList<>();
            needed.add(Manifest.permission.RECORD_AUDIO);
            if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.POST_NOTIFICATIONS);
            }
            if (Build.VERSION.SDK_INT >= 31
                && ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.BLUETOOTH_CONNECT);
            }
            try {
                ActivityCompat.requestPermissions(this, needed.toArray(new String[0]), REQ_VOICE_STANDBY_AUDIO);
            } catch (Throwable t) {
                pendingVoiceTriggerAfterGrant = false;
                Log.w(TAG, "Failed requesting voice trigger permissions", t);
                TaktPlayerPlugin.dispatchNativeVoiceStatus(
                    false,
                    false,
                    ReFourXVoiceService.getDetectedAudioRoute(this),
                    "permission_denied",
                    "Gagal membuka dialog izin mikrofon Android."
                );
            }
        });
    }

    public void requestVoiceStandbyPermission(String language) {
        pendingVoiceStandbyLanguage = (language != null && !language.trim().isEmpty()) ? language.trim() : "id-ID";
        pendingVoiceTriggerAfterGrant = false;
        pendingVoiceStartStandbyAfterGrant = true;
        runOnUiThread(() -> {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
                ReFourXVoiceService.startStandby(this, pendingVoiceStandbyLanguage);
                return;
            }
            java.util.List<String> needed = new java.util.ArrayList<>();
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.RECORD_AUDIO);
            }
            if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.POST_NOTIFICATIONS);
            }
            if (Build.VERSION.SDK_INT >= 31
                && ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.BLUETOOTH_CONNECT);
            }
            if (needed.isEmpty()) {
                ReFourXVoiceService.startStandby(this, pendingVoiceStandbyLanguage);
                return;
            }
            try {
                ActivityCompat.requestPermissions(this, needed.toArray(new String[0]), REQ_VOICE_STANDBY_AUDIO);
            } catch (Throwable t) {
                Log.w(TAG, "Failed requesting voice standby permissions", t);
            }
        });
    }

    private void dispatchWebUiLifecycleEvent(String eventName) {
        try {
            if (this.bridge != null && this.bridge.getWebView() != null) {
                final WebView wv = this.bridge.getWebView();
                final String script = "window.dispatchEvent(new CustomEvent('" + eventName + "'));";
                runOnUiThread(() -> {
                    try {
                        wv.evaluateJavascript(script, null);
                    } catch (Throwable ignored) {}
                });
            }
        } catch (Throwable t) {
            Log.w(TAG, "Failed dispatching WebView UI lifecycle event: " + eventName, t);
        }
    }

    @Override
    public void onPause() {
        ReFourXVoiceService.setAppForeground(false);
        dispatchWebUiLifecycleEvent("refourx:android-ui-pause");
        super.onPause();
    }

    @Override
    public void onResume() {
        super.onResume();
        ReFourXVoiceService.setAppForeground(true);
        dispatchWebUiLifecycleEvent("refourx:android-ui-resume");
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacks(deferredNotificationPermTask);
        if (pendingWebPermissionRequest != null) {
            try {
                pendingWebPermissionRequest.deny();
            } catch (Throwable t) {
                Log.w(TAG, "Failed to deny pending permission request on destroy", t);
            }
            pendingWebPermissionRequest = null;
        }
        super.onDestroy();
    }
}
