package __TAKT_PACKAGE__;

import android.content.Context;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.annotation.RequiresApi;

/**
 * Monitors active Android audio output devices via AudioDeviceCallback (API 23+).
 * Auto-detects wired headsets, Bluetooth A2DP/BLE, USB-DAC high-res devices, and built-in speaker.
 */
public final class DeviceAudioMonitor {
    private static final String TAG = "ReFourX-AudioDev";

    public static final String TYPE_USB_DAC = "usb-dac";
    public static final String TYPE_BLUETOOTH = "bluetooth";
    public static final String TYPE_WIRED = "wired";
    public static final String TYPE_SPEAKER = "speaker";

    public static final class OutputDeviceSnapshot {
        public final String type;
        public final String productName;
        public final boolean isUsbDac;
        public final boolean supportsDirectHiRes;
        public final int maxSampleRateHz;

        public OutputDeviceSnapshot(
            String type,
            String productName,
            boolean isUsbDac,
            boolean supportsDirectHiRes,
            int maxSampleRateHz
        ) {
            this.type = type;
            this.productName = productName;
            this.isUsbDac = isUsbDac;
            this.supportsDirectHiRes = supportsDirectHiRes;
            this.maxSampleRateHz = maxSampleRateHz;
        }
    }

    public interface DeviceChangeListener {
        void onOutputDeviceChanged(@NonNull OutputDeviceSnapshot snapshot);
    }

    private final Context appContext;
    private final AudioManager audioManager;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    @Nullable private DeviceChangeListener listener;
    @Nullable private Object callback;
    private volatile OutputDeviceSnapshot lastSnapshot =
        new OutputDeviceSnapshot(TYPE_SPEAKER, "Speaker", false, false, 48000);
    private boolean registered = false;

    public DeviceAudioMonitor(@NonNull Context context) {
        this.appContext = context.getApplicationContext();
        this.audioManager = (AudioManager) appContext.getSystemService(Context.AUDIO_SERVICE);
        refreshSnapshot(false);
    }

    public void start(@Nullable DeviceChangeListener changeListener) {
        this.listener = changeListener;
        refreshSnapshot(true);
        if (registered || audioManager == null) {
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            registerAudioCallbackApi23();
        }
    }

    @RequiresApi(api = Build.VERSION_CODES.M)
    private void registerAudioCallbackApi23() {
        try {
            AudioDeviceCallback cb = new AudioDeviceCallback() {
                @Override
                public void onAudioDevicesAdded(AudioDeviceInfo[] addedDevices) {
                    refreshSnapshot(true);
                }

                @Override
                public void onAudioDevicesRemoved(AudioDeviceInfo[] removedDevices) {
                    refreshSnapshot(true);
                }
            };
            audioManager.registerAudioDeviceCallback(cb, mainHandler);
            callback = cb;
            registered = true;
        } catch (Throwable t) {
            Log.w(TAG, "Failed registering AudioDeviceCallback", t);
            registered = false;
        }
    }

    public void stop() {
        this.listener = null;
        if (!registered || audioManager == null || callback == null) {
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && callback instanceof AudioDeviceCallback) {
            try {
                audioManager.unregisterAudioDeviceCallback((AudioDeviceCallback) callback);
            } catch (Throwable ignored) {}
        }
        callback = null;
        registered = false;
    }

    @NonNull
    public OutputDeviceSnapshot getActiveOutputDevice() {
        refreshSnapshot(false);
        return lastSnapshot;
    }

    private void refreshSnapshot(boolean notifyIfChanged) {
        OutputDeviceSnapshot next = detectActiveOutputDevice();
        OutputDeviceSnapshot prev = lastSnapshot;
        lastSnapshot = next;
        if (notifyIfChanged && listener != null) {
            boolean changed = prev == null
                || !prev.type.equals(next.type)
                || !prev.productName.equals(next.productName)
                || prev.isUsbDac != next.isUsbDac;
            if (changed) {
                try {
                    listener.onOutputDeviceChanged(next);
                } catch (Throwable t) {
                    Log.w(TAG, "DeviceChangeListener threw", t);
                }
            }
        }
    }

    @NonNull
    private OutputDeviceSnapshot detectActiveOutputDevice() {
        if (audioManager != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            return detectActiveOutputDeviceApi23();
        }
        return new OutputDeviceSnapshot(TYPE_SPEAKER, "Speaker", false, false, 48000);
    }

    @RequiresApi(api = Build.VERSION_CODES.M)
    @NonNull
    private OutputDeviceSnapshot detectActiveOutputDeviceApi23() {
        try {
            AudioDeviceInfo[] outputs = audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS);
            AudioDeviceInfo usbDevice = null;
            AudioDeviceInfo wiredDevice = null;
            AudioDeviceInfo btDevice = null;
            AudioDeviceInfo speakerDevice = null;

            for (AudioDeviceInfo dev : outputs) {
                if (dev == null) continue;
                int t = dev.getType();
                if (t == AudioDeviceInfo.TYPE_USB_DEVICE
                    || (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && t == AudioDeviceInfo.TYPE_USB_HEADSET)
                    || t == AudioDeviceInfo.TYPE_USB_ACCESSORY) {
                    usbDevice = dev;
                } else if (t == AudioDeviceInfo.TYPE_WIRED_HEADSET
                    || t == AudioDeviceInfo.TYPE_WIRED_HEADPHONES
                    || t == AudioDeviceInfo.TYPE_AUX_LINE
                    || t == AudioDeviceInfo.TYPE_LINE_ANALOG
                    || t == AudioDeviceInfo.TYPE_LINE_DIGITAL) {
                    wiredDevice = dev;
                } else if (t == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP
                    || (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && t == AudioDeviceInfo.TYPE_HEARING_AID)
                    || (Build.VERSION.SDK_INT >= 31 && (t == AudioDeviceInfo.TYPE_BLE_HEADSET
                        || t == AudioDeviceInfo.TYPE_BLE_SPEAKER))
                    || (Build.VERSION.SDK_INT >= 33 && t == AudioDeviceInfo.TYPE_BLE_BROADCAST)) {
                    btDevice = dev;
                } else if (t == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) {
                    speakerDevice = dev;
                }
            }

            if (usbDevice != null) {
                int maxRate = extractMaxSampleRate(usbDevice);
                return new OutputDeviceSnapshot(
                    TYPE_USB_DAC,
                    safeProductName(usbDevice, "USB-DAC Audio"),
                    true,
                    maxRate >= 48000,
                    maxRate
                );
            }
            if (wiredDevice != null) {
                int maxRate = extractMaxSampleRate(wiredDevice);
                return new OutputDeviceSnapshot(
                    TYPE_WIRED,
                    safeProductName(wiredDevice, "Headset Kabel"),
                    false,
                    maxRate >= 96000,
                    maxRate
                );
            }
            if (btDevice != null) {
                int maxRate = extractMaxSampleRate(btDevice);
                return new OutputDeviceSnapshot(
                    TYPE_BLUETOOTH,
                    safeProductName(btDevice, "Audio Bluetooth"),
                    false,
                    false,
                    maxRate
                );
            }
            if (speakerDevice != null) {
                return new OutputDeviceSnapshot(
                    TYPE_SPEAKER,
                    safeProductName(speakerDevice, "Speaker Perangkat"),
                    false,
                    false,
                    extractMaxSampleRate(speakerDevice)
                );
            }
        } catch (Throwable t) {
            Log.w(TAG, "Failed querying output audio devices", t);
        }
        return new OutputDeviceSnapshot(TYPE_SPEAKER, "Speaker Perangkat", false, false, 48000);
    }

    @RequiresApi(api = Build.VERSION_CODES.M)
    private static String safeProductName(AudioDeviceInfo info, String fallback) {
        try {
            CharSequence name = info.getProductName();
            if (name != null) {
                String trimmed = name.toString().trim();
                if (!trimmed.isEmpty()) return trimmed;
            }
        } catch (Throwable ignored) {}
        return fallback;
    }

    @RequiresApi(api = Build.VERSION_CODES.M)
    private static int extractMaxSampleRate(AudioDeviceInfo info) {
        int max = 48000;
        try {
            int[] rates = info.getSampleRates();
            if (rates != null) {
                for (int r : rates) {
                    if (r > max) max = r;
                }
            }
        } catch (Throwable ignored) {}
        return max;
    }
}
