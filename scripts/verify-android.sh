#!/usr/bin/env bash
# TAKT v3 Android Verification Script (Section 9.3)
# Run on a machine with Android SDK + adb + emulator (API 33/34) or physical device.
set -euo pipefail

APK_PATH="${1:-TAKT.apk}"
PKG="id.my.ohternyatapedia.takt"

if [ ! -f "$APK_PATH" ]; then
  echo "Usage: $0 <path-to-signed-TAKT.apk>"
  exit 1
fi

echo "[1/5] Installing APK ($APK_PATH)..."
adb install -r "$APK_PATH"

echo "[2/5] Clearing logcat and launching MainActivity..."
adb logcat -c
adb shell am start -n "${PKG}/.MainActivity"

echo "[3/5] Waiting 60s idle to verify zero ForegroundServiceDidNotStartInTimeException crashes..."
sleep 60
if adb logcat -d | grep -E "FATAL|AndroidRuntime|ForegroundServiceDidNotStartInTimeException|DidNotStart"; then
  echo "FAIL: Crash detected during 60s idle test!"
  exit 1
fi
echo "PASS: Zero crashes after 60s idle."

echo "[4/5] Start playing a track in TAKT now, then press Enter to lock screen & test Doze..."
read -r _
adb shell input keyevent 26
echo "Screen off. Forcing Doze idle mode..."
adb shell dumpsys deviceidle force-idle || true
echo "Waiting 60s (extend to 600s for full 10-minute burn-in)..."
sleep 60

echo "[5/5] Inspecting MediaSession & WakeLock state..."
adb shell dumpsys media_session | grep -A6 -i "takt" || true
adb shell dumpsys power | grep -i "takt" || true
adb shell dumpsys deviceidle unforce || true
echo "Done. Also test manually: deny POST_NOTIFICATIONS, incoming call focus, unplug headset, swipe from Recents."
