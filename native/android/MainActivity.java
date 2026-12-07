package __TAKT_PACKAGE__;

import android.Manifest;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.webkit.PermissionRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

/**
 * Minimal BridgeActivity registering TaktPlayerPlugin (Media3 native engine).
 * Playback lifecycle, audio focus, wake locks, and notifications are owned by TaktPlaybackService.
 */
public class MainActivity extends BridgeActivity {
    private static final String TAG = "TAKT";
    public static final int REQ_POST_NOTIFICATIONS = 101;
    private static final int REQ_MEDIA_CAPTURE = 102;
    private PermissionRequest pendingWebPermissionRequest = null;
    private String[] pendingWebResources = null;
    private boolean askedStartupNotificationPerm = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TaktPlayerPlugin.class);
        registerPlugin(TaktVaultPlugin.class);
        super.onCreate(savedInstanceState);

        // Request Android 13+ notification permission directly inside the app on launch
        // so lock-screen & shade media controls work immediately without manual OS settings.
        if (!askedStartupNotificationPerm && Build.VERSION.SDK_INT >= 33) {
            askedStartupNotificationPerm = true;
            if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
                try {
                    requestPermissions(
                        new String[]{Manifest.permission.POST_NOTIFICATIONS},
                        REQ_POST_NOTIFICATIONS
                    );
                } catch (Throwable t) {
                    Log.w(TAG, "Startup POST_NOTIFICATIONS request skipped", t);
                }
            }
        }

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
        }
    }

    private static boolean isKlyxAuthDeepLink(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        String host = uri.getHost();
        if (scheme == null || host == null) return false;
        if (!"auth".equalsIgnoreCase(host)) return false;
        return "com.klyx.music".equalsIgnoreCase(scheme)
            || "klyx".equalsIgnoreCase(scheme)
            || "takt".equalsIgnoreCase(scheme);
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
        }
    }

    @Override
    public void onDestroy() {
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
