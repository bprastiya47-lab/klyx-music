package __TAKT_PACKAGE__;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Log;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

public class MainActivity extends BridgeActivity {
    private static final String TAG = "TAKT";
    public static volatile MainActivity instance;
    private static final int REQ_POST_NOTIFICATIONS = 101;
    private static final int REQ_RECORD_AUDIO = 102;
    private PermissionRequest pendingWebPermissionRequest = null;

    public class TaktMediaBridge {
        @JavascriptInterface
        public void syncState(String title, String artist, String coverUrl, boolean playing) {
            try {
                runOnUiThread(() -> {
                    try {
                        TaktAudioService existing = TaktAudioService.instance;
                        if (playing) {
                            if (existing != null) {
                                existing.updateMedia(title, artist, coverUrl, true);
                            } else {
                                Intent svc = new Intent(MainActivity.this, TaktAudioService.class);
                                svc.setAction(TaktAudioService.ACTION_SYNC);
                                svc.putExtra(TaktAudioService.EXTRA_TITLE, title);
                                svc.putExtra(TaktAudioService.EXTRA_ARTIST, artist);
                                svc.putExtra(TaktAudioService.EXTRA_COVER_URL, coverUrl);
                                svc.putExtra(TaktAudioService.EXTRA_PLAYING, true);
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                                    startForegroundService(svc);
                                } else {
                                    startService(svc);
                                }
                            }
                        } else if (existing != null) {
                            existing.updateMedia(title, artist, coverUrl, false);
                        }
                    } catch (Throwable t) {
                        Log.e(TAG, "syncState failed", t);
                    }
                });
            } catch (Throwable t) {
                Log.e(TAG, "syncState outer failed", t);
            }
        }

        @JavascriptInterface
        public void syncTiming(long positionMs, long durationMs) {
            try {
                TaktAudioService s = TaktAudioService.instance;
                if (s != null) {
                    s.updateTiming(positionMs, durationMs);
                }
            } catch (Throwable t) {
                Log.e(TAG, "syncTiming failed", t);
            }
        }

        @JavascriptInterface
        public boolean hasNotificationPermission() {
            try {
                if (Build.VERSION.SDK_INT < 33) return true;
                return checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED;
            } catch (Throwable t) {
                Log.e(TAG, "hasNotificationPermission failed", t);
                return false;
            }
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            try {
                runOnUiThread(() -> {
                    try {
                        if (Build.VERSION.SDK_INT < 33) {
                            sendPermissionResult("notifications", true, false);
                            return;
                        }
                        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                            == PackageManager.PERMISSION_GRANTED) {
                            sendPermissionResult("notifications", true, false);
                            return;
                        }
                        requestPermissions(
                            new String[]{Manifest.permission.POST_NOTIFICATIONS},
                            REQ_POST_NOTIFICATIONS
                        );
                    } catch (Throwable t) {
                        Log.e(TAG, "requestNotificationPermission failed", t);
                    }
                });
            } catch (Throwable t) {
                Log.e(TAG, "requestNotificationPermission outer failed", t);
            }
        }

        @JavascriptInterface
        public void requestMicPermission() {
            try {
                runOnUiThread(() -> {
                    try {
                        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
                            sendPermissionResult("mic", true, false);
                            return;
                        }
                        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                            == PackageManager.PERMISSION_GRANTED) {
                            sendPermissionResult("mic", true, false);
                            return;
                        }
                        requestPermissions(
                            new String[]{Manifest.permission.RECORD_AUDIO},
                            REQ_RECORD_AUDIO
                        );
                    } catch (Throwable t) {
                        Log.e(TAG, "requestMicPermission failed", t);
                    }
                });
            } catch (Throwable t) {
                Log.e(TAG, "requestMicPermission outer failed", t);
            }
        }

        @JavascriptInterface
        public void openAppSettings() {
            try {
                runOnUiThread(() -> {
                    try {
                        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                        intent.setData(Uri.fromParts("package", getPackageName(), null));
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(intent);
                    } catch (Throwable t) {
                        Log.e(TAG, "openAppSettings failed", t);
                    }
                });
            } catch (Throwable t) {
                Log.e(TAG, "openAppSettings outer failed", t);
            }
        }

        @JavascriptInterface
        public boolean isIgnoringBatteryOptimizations() {
            try {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                return pm != null && pm.isIgnoringBatteryOptimizations(getPackageName());
            } catch (Throwable t) {
                Log.e(TAG, "isIgnoringBatteryOptimizations failed", t);
                return false;
            }
        }

        @JavascriptInterface
        public void requestBatteryOptimizationExemption() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
            try {
                runOnUiThread(() -> {
                    try {
                        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                        if (pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName())) {
                            Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                            intent.setData(Uri.fromParts("package", getPackageName(), null));
                            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(intent);
                        }
                    } catch (Throwable t) {
                        Log.w(TAG, "requestBatteryOptimizationExemption failed, falling back to app settings", t);
                        openAppSettings();
                    }
                });
            } catch (Throwable t) {
                Log.e(TAG, "requestBatteryOptimizationExemption outer failed", t);
            }
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        instance = this;

        boolean isDebuggable = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        WebView.setWebContentsDebuggingEnabled(isDebuggable);

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView wv = this.bridge.getWebView();
            WebSettings ws = wv.getSettings();
            ws.setMediaPlaybackRequiresUserGesture(false);
            wv.addJavascriptInterface(new TaktMediaBridge(), "TaktAndroidMedia");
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
        TaktAudioService svc = TaktAudioService.instance;
        if (svc != null && svc.isCurrentlyPlaying()) {
            moveTaskToBack(true);
            return;
        }
        super.onBackPressed();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        boolean granted = grantResults != null
            && grantResults.length > 0
            && grantResults[0] == PackageManager.PERMISSION_GRANTED;

        if (requestCode == REQ_POST_NOTIFICATIONS) {
            boolean permanentlyDenied = !granted && Build.VERSION.SDK_INT >= 33
                && !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS);
            if (granted && TaktAudioService.instance != null) {
                TaktAudioService.instance.refreshNotificationIfActive();
            }
            sendPermissionResult("notifications", granted, permanentlyDenied);
        } else if (requestCode == REQ_RECORD_AUDIO) {
            boolean permanentlyDenied = !granted && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                && !shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO);
            if (pendingWebPermissionRequest != null) {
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
            sendPermissionResult("mic", granted, permanentlyDenied);
        }
    }

    public void sendPermissionResult(String kind, boolean granted, boolean permanentlyDenied) {
        runOnUiThread(() -> {
            if (this.bridge != null && this.bridge.getWebView() != null) {
                String safeKind = kind == null ? "" : kind.replace("'", "");
                String js = "window.__taktPermissionResult && window.__taktPermissionResult('"
                    + safeKind + "', " + granted + ", " + permanentlyDenied + ");";
                this.bridge.getWebView().evaluateJavascript(js, null);
            }
        });
    }

    public void sendMediaCommand(String cmd) {
        runOnUiThread(() -> {
            if (this.bridge != null && this.bridge.getWebView() != null) {
                String safeCmd = cmd == null ? "" : cmd.replace("'", "");
                String js = "window.__taktNativeMediaCmd && window.__taktNativeMediaCmd('"
                    + safeCmd + "');";
                this.bridge.getWebView().evaluateJavascript(js, null);
            }
        });
    }

    private void keepWebViewAlive() {
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView wv = this.bridge.getWebView();
            wv.onResume();
            wv.resumeTimers();
            wv.dispatchWindowVisibilityChanged(View.VISIBLE);
        }
    }

    @Override
    public void onPause() {
        super.onPause();
        TaktAudioService svc = TaktAudioService.instance;
        if (svc != null && svc.isCurrentlyPlaying()) {
            keepWebViewAlive();
            new Handler(Looper.getMainLooper()).postDelayed(this::keepWebViewAlive, 250);
            new Handler(Looper.getMainLooper()).postDelayed(this::keepWebViewAlive, 800);
        }
    }

    @Override
    public void onStop() {
        super.onStop();
        TaktAudioService svc = TaktAudioService.instance;
        if (svc != null && svc.isCurrentlyPlaying()) {
            keepWebViewAlive();
            new Handler(Looper.getMainLooper()).postDelayed(this::keepWebViewAlive, 300);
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
        TaktAudioService svc = TaktAudioService.instance;
        if (svc == null || !svc.isCurrentlyPlaying()) {
            stopService(new Intent(this, TaktAudioService.class));
        }
        instance = null;
        super.onDestroy();
    }
}
