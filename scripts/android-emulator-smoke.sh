#!/usr/bin/env bash
set -euo pipefail
LOG_FILE=/tmp/epler-android-logcat.txt
SCREENSHOT_FILE=/tmp/epler-android-smoke.png
adb install -r app/app-debug.apk
adb wait-for-device
boot_ready=false
for attempt in $(seq 1 90); do
  boot_state="$(adb shell getprop sys.boot_completed | tr -d '\r' | tr -d '[:space:]')"
  if [[ "$boot_state" == "1" ]]; then
    boot_ready=true
    echo "Android emulator boot completed on attempt $attempt."
    break
  fi
  echo "Waiting for Android boot completion (attempt $attempt/90; sys.boot_completed='$boot_state')..."
  sleep 2
done
if [[ "$boot_ready" != true ]]; then
  echo "Final Android boot property:"
  adb shell getprop sys.boot_completed || true
  echo "Android emulator did not finish booting within 180 seconds."
  exit 1
fi
adb logcat -c
adb shell am force-stop ai.epler.mobile
adb shell monkey -p ai.epler.mobile 1
sleep 20
app_pid="$(adb shell pidof ai.epler.mobile | tr -d '\r' | tr -d '[:space:]')"
if [[ -z "$app_pid" ]]; then echo "EPLER AI Android process was not running after launch."; exit 1; fi
echo "EPLER AI Android process is running: $app_pid"
activity_state="$(adb shell dumpsys activity activities)"
echo "$activity_state"
if ! grep -Eq 'ai.epler.mobile/.MainActivity|mResumedActivity' <<<"$activity_state"; then echo "EPLER AI main activity was not found."; exit 1; fi
adb logcat -d -t 5000 > "$LOG_FILE"
adb exec-out screencap -p > "$SCREENSHOT_FILE"
if grep -Eq 'FATAL EXCEPTION|Process: ai.epler.mobile.*has died' "$LOG_FILE"; then echo "Android app crashed during launch smoke test."; exit 1; fi
echo "Android emulator launch smoke test passed."
