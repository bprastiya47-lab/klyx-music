package __TAKT_PACKAGE__;

import android.media.audiofx.BassBoost;
import android.media.audiofx.Equalizer;
import android.media.audiofx.LoudnessEnhancer;
import android.util.Log;
import androidx.media3.common.C;

/**
 * Modular native Android DSP coordinator extracted from TaktPlayerPlugin / TaktPlaybackService.
 * Manages Equalizer (5-band & 10-band interpolation), BassBoost, LoudnessEnhancer,
 * and optional USB-DAC Bit-Perfect Direct Output bypass.
 */
public final class AudioDspBridge {
    private static final String TAG = "ReFourX-DSP";
    private static final double[] FIVE_BAND_HZ = {60.0, 230.0, 910.0, 3600.0, 14000.0};
    private static final double[] TEN_BAND_HZ = {
        32.0, 64.0, 125.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0, 16000.0
    };

    private Equalizer nativeEq;
    private BassBoost nativeBassBoost;
    private LoudnessEnhancer nativeLoudness;

    private float[] lastEqBandsDb = new float[]{0f, 0f, 0f, 0f, 0f};
    private volatile int lastBoostPercent = TaktBoostMapper.MIN_PERCENT;
    private volatile short lastBassStrength = 0;
    private volatile boolean smartLoudnessEnabled = true;
    private static final int SMART_LOUDNESS_SAFE_GAIN_MB = 250; // +2.5 dB safe leveling floor preventing clipping
    private volatile boolean loudnessSupported = true;
    private volatile boolean usbDacBitPerfectEnabled = false;
    private volatile int currentAudioSessionId = C.AUDIO_SESSION_ID_UNSET;

    public synchronized void attach(int audioSessionId) {
        release();
        currentAudioSessionId = audioSessionId;
        if (audioSessionId == C.AUDIO_SESSION_ID_UNSET || audioSessionId == 0) {
            return;
        }
        if (usbDacBitPerfectEnabled) {
            Log.i(TAG, "USB-DAC Bit-Perfect active: skipping DSP effect attachment for session " + audioSessionId);
            return;
        }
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
            if (lastBassStrength > 0) {
                nativeBassBoost.setStrength(lastBassStrength);
                nativeBassBoost.setEnabled(true);
            } else {
                nativeBassBoost.setEnabled(false);
            }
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

    public synchronized void release() {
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

    /**
     * Enables or disables USB-DAC High-Res / Bit-Perfect Direct Output mode.
     * When enabled, all audiofx processing (EQ, BassBoost, LoudnessEnhancer) is cleanly bypassed
     * and detached to avoid software resampling/gain stages.
     */
    public synchronized void setUsbDacBitPerfect(boolean enabled) {
        if (usbDacBitPerfectEnabled == enabled) {
            return;
        }
        usbDacBitPerfectEnabled = enabled;
        if (enabled) {
            release();
            Log.i(TAG, "USB-DAC Bit-Perfect enabled: audiofx bypassed");
        } else if (currentAudioSessionId != C.AUDIO_SESSION_ID_UNSET && currentAudioSessionId != 0) {
            attach(currentAudioSessionId);
            Log.i(TAG, "USB-DAC Bit-Perfect disabled: audiofx restored");
        }
    }

    public boolean isUsbDacBitPerfectEnabled() {
        return usbDacBitPerfectEnabled;
    }

    public synchronized void applyEqBands(float[] bandsDb) {
        if (bandsDb == null || bandsDb.length == 0) return;
        float[] copy = new float[bandsDb.length];
        for (int i = 0; i < bandsDb.length; i++) {
            float v = bandsDb[i];
            if (Float.isNaN(v) || Float.isInfinite(v)) v = 0f;
            copy[i] = Math.max(-15f, Math.min(15f, v));
        }
        lastEqBandsDb = copy;
        if (!usbDacBitPerfectEnabled) {
            applyEqBandsInternal(copy);
        }
    }

    private void applyEqBandsInternal(float[] bandsDb) {
        if (nativeEq == null || bandsDb == null || bandsDb.length == 0) return;
        try {
            short numBands = nativeEq.getNumberOfBands();
            short[] range = nativeEq.getBandLevelRange();
            short minMb = range[0];
            short maxMb = range[1];
            double[] srcHz = bandsDb.length >= 10 ? TEN_BAND_HZ : FIVE_BAND_HZ;
            int srcCount = Math.min(srcHz.length, bandsDb.length);
            double[] logSrc = new double[srcCount];
            for (int i = 0; i < srcCount; i++) {
                logSrc[i] = Math.log10(srcHz[i]);
            }

            for (short b = 0; b < numBands; b++) {
                int centerMilliHz = nativeEq.getCenterFreq(b);
                double hz = Math.max(20.0, centerMilliHz / 1000.0);
                double logTarget = Math.log10(hz);
                double db;
                if (logTarget <= logSrc[0]) {
                    db = bandsDb[0];
                } else if (logTarget >= logSrc[srcCount - 1]) {
                    db = bandsDb[srcCount - 1];
                } else {
                    int hi = 1;
                    while (hi < srcCount - 1 && logSrc[hi] < logTarget) {
                        hi++;
                    }
                    int lo = hi - 1;
                    double t = (logTarget - logSrc[lo]) / Math.max(1e-6, (logSrc[hi] - logSrc[lo]));
                    db = bandsDb[lo] + t * (bandsDb[hi] - bandsDb[lo]);
                }
                int mb = (int) Math.round(db * 100.0);
                short clamped = (short) Math.max(minMb, Math.min(maxMb, mb));
                nativeEq.setBandLevel(b, clamped);
            }
        } catch (Throwable t) {
            Log.w(TAG, "Failed applying EQ bands", t);
        }
    }

    public synchronized void applyBassBoostStrength(int strengthThousandths) {
        short clamped = (short) Math.max(0, Math.min(1000, strengthThousandths));
        lastBassStrength = clamped;
        if (usbDacBitPerfectEnabled || nativeBassBoost == null) return;
        try {
            if (clamped <= 0) {
                nativeBassBoost.setStrength((short) 0);
                nativeBassBoost.setEnabled(false);
            } else {
                nativeBassBoost.setStrength(clamped);
                nativeBassBoost.setEnabled(true);
            }
        } catch (Throwable t) {
            Log.w(TAG, "Failed applying BassBoost", t);
        }
    }

    public synchronized boolean applyBoostPercent(int percent) {
        int clamped = TaktBoostMapper.clampPercent(percent);
        lastBoostPercent = clamped;
        if (usbDacBitPerfectEnabled) {
            return true;
        }
        return applyBoostPercentInternal(clamped);
    }

    /**
     * Enables or disables safe Smart Loudness Normalization (+2.5 dB gentle floor via LoudnessEnhancer)
     * when boost is at 100%, keeping peak output safely below clipping.
     */
    public synchronized boolean setSmartLoudnessEnabled(boolean enabled) {
        smartLoudnessEnabled = enabled;
        if (usbDacBitPerfectEnabled) {
            return true;
        }
        return applyBoostPercentInternal(lastBoostPercent);
    }

    public boolean isSmartLoudnessEnabled() {
        return smartLoudnessEnabled;
    }

    private boolean applyBoostPercentInternal(int clampedPercent) {
        if (nativeLoudness == null) {
            return clampedPercent <= TaktBoostMapper.MIN_PERCENT && loudnessSupported;
        }
        try {
            int boostMb = TaktBoostMapper.percentToMillibels(clampedPercent);
            int targetMb = boostMb > 0
                ? boostMb
                : (smartLoudnessEnabled ? SMART_LOUDNESS_SAFE_GAIN_MB : 0);
            if (targetMb <= 0) {
                nativeLoudness.setTargetGain(0);
                nativeLoudness.setEnabled(false);
            } else {
                nativeLoudness.setTargetGain(targetMb);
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
}
