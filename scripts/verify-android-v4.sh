#!/usr/bin/env bash
# TAKT v4 Android Device/Emulator Verification Script (S1–S18)
# Runs dumpsys & logcat captures before/after playback scenarios and saves to verify-output/.
# Usage:
#   ./scripts/verify-android-v4.sh <scenario-id> <phase>
# Example:
#   ./scripts/verify-android-v4.sh S2 before
#   ./scripts/verify-android-v4.sh S2 after
#   ./scripts/verify-android-v4.sh S12 kill-and-resume

set -euo pipefail

PKG="id.my.ohternyatapedia.takt"
OUT_DIR="verify-output"
SCENARIO="${1:-SNAPSHOT}"
PHASE="${2:-check}"
STAMP="$(date +%Y%m%d-%H%M%S)"
TARGET_DIR="${OUT_DIR}/${SCENARIO}_${PHASE}_${STAMP}"

if ! command -v adb >/dev/null 2>&1; then
  echo "[verify-android-v4] ERROR: adb tidak ditemukan di PATH." >&2
  exit 1
fi

DEVICE_COUNT="$(adb devices | awk 'NR>1 && $2=="device" {count++} END {print count+0}')"
if [ "${DEVICE_COUNT}" -eq 0 ]; then
  echo "[verify-android-v4] ERROR: Tidak ada emulator/perangkat Android yang terhubung." >&2
  exit 1
fi

mkdir -p "${TARGET_DIR}"

capture_state() {
  local label="$1"
  local prefix="${TARGET_DIR}/${label}"

  echo "[verify-android-v4] Capturing ${label} -> ${prefix}_*.txt"
  adb shell dumpsys media_session | grep -A15 -i "takt" > "${prefix}_media_session.txt" || true
  adb shell dumpsys notification --noredact | grep -B2 -A20 "${PKG}" > "${prefix}_notification.txt" || true
  adb shell dumpsys audio | grep -i -A6 "takt" > "${prefix}_audio.txt" || true
  adb shell dumpsys power | grep -i -A4 "takt" > "${prefix}_power.txt" || true
  adb shell dumpsys meminfo "${PKG}" > "${prefix}_meminfo.txt" || true
  adb logcat -d | grep -E "TAKT|FATAL|AndroidRuntime|ExoPlayer" | tail -n 200 > "${prefix}_logcat.txt" || true
}

case "${SCENARIO}" in
  S12)
    capture_state "before_kill"
    echo "[verify-android-v4] Killing process ${PKG}..."
    adb shell am kill "${PKG}" || true
    sleep 2
    echo "[verify-android-v4] Sending KEYCODE_MEDIA_PLAY..."
    adb shell input keyevent KEYCODE_MEDIA_PLAY
    sleep 4
    capture_state "after_resumption"
    ;;
  S15)
    capture_state "before_doze"
    echo "[verify-android-v4] Forcing Doze idle..."
    adb shell dumpsys deviceidle force-idle || true
    sleep 10
    capture_state "during_doze"
    adb shell dumpsys deviceidle unforce || true
    ;;
  *)
    capture_state "capture"
    ;;
esac

echo "[verify-android-v4] Selesai. Bukti tersimpan di ${TARGET_DIR}/"
ls -la "${TARGET_DIR}"
