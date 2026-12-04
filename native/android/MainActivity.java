package __TAKT_PACKAGE__;

import android.Manifest;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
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
    private static final int REQ_RECORD_AUDIO = 102;
    private PermissionRequest pendingWebPermissionRequest = null;
    private boolean askedStartupNotificationPerm = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TaktPlayerPlugin.class);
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
                    boolean wantsAudio = false;
                    String[] resources = request.getResources();
                    if (resources != null) {
                        for (String r : resources) {
                            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) {
                                wantsAudio = true;
                                break;
                            }
                        }
                    }
                    if (wantsAudio) {
                        runOnUiThread(() -> {
                            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M
                                || checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                                    == PackageManager.PERMISSION_GRANTED) {
                                try {
                                    request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                                } catch (Throwable t) {
                                    Log.w(TAG, "Failed to grant audio capture permission", t);
                                }
                            } else {
                                if (pendingWebPermissionRequest != null) {
                                    try {
                                        pendingWebPermissionRequest.deny();
                                    } catch (Throwable t) {
                                        Log.w(TAG, "Failed to deny previous permission request", t);
                                    }
                                }
                                pendingWebPermissionRequest = request;
                                requestPermissions(
                                    new String[]{Manifest.permission.RECORD_AUDIO},
                                    REQ_RECORD_AUDIO
                                );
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
                && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                && !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS);
            TaktPlayerPlugin.dispatchNotificationPermissionResult(granted, permanentlyDenied);
            return;
        }

        if (requestCode == REQ_RECORD_AUDIO && pendingWebPermissionRequest != null) {
            boolean granted = grantResults != null
                && grantResults.length > 0
                && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            try {
                if (granted) {
                    pendingWebPermissionRequest.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                } else {
                    pendingWebPermissionRequest.deny();
                }
            } catch (Throwable t) {
                Log.w(TAG, "Failed to resolve pending web permission request", t);
            }
            pendingWebPermissionRequest = null;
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
