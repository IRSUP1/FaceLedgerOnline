#!/usr/bin/env bash
# Runs on an Android emulator that can run ARM apps (CI): for 64-bit (arm64-v8a) and 32-bit (armeabi-v7a)
#  1. the face engine test (FaceEngineTest) inside the app: same faces and codes as OpenCV 4.10;
#  2. the signed release APK (R8-shrunk) starts and shows its first screen, with no crash.
# Files expected here: app-debug.apk, app-debug-androidTest.apk, release.apk
set -uo pipefail
fail() { echo "::error::$*"; FAILED=1; }
FAILED=0
adb wait-for-device
echo "emulator ABIs: $(adb shell getprop ro.product.cpu.abilist | tr -d '\r')"
for ABI in arm64-v8a armeabi-v7a; do
  echo "=== $ABI ==="
  adb uninstall com.faceledger.online.debug > /dev/null 2>&1; adb uninstall com.faceledger.online.debug.test > /dev/null 2>&1
  adb install -r --abi "$ABI" app-debug.apk || { fail "$ABI: debug app did not install"; continue; }
  adb install -r app-debug-androidTest.apk || { fail "$ABI: test did not install"; continue; }
  adb shell dumpsys package com.faceledger.online.debug | grep -m1 primaryCpuAbi
  adb logcat -c
  adb shell am instrument -w -r -e class com.faceledger.app.FaceEngineTest com.faceledger.online.debug.test/androidx.test.runner.AndroidJUnitRunner > "inst-$ABI.txt" 2>&1
  grep -E "stack=|Error|OK \(|FAILURES|Tests run" "inst-$ABI.txt" | head -12
  adb logcat -d -s FLTEST:I | grep FLTEST | tail -3
  grep -qE "^OK \(2 tests\)" "inst-$ABI.txt" || fail "$ABI: face engine test failed (see inst-$ABI.txt)"

  adb uninstall com.faceledger.online > /dev/null 2>&1
  adb install -r --abi "$ABI" release.apk || { fail "$ABI: release APK did not install"; continue; }
  adb shell dumpsys package com.faceledger.online | grep -m1 primaryCpuAbi
  adb logcat -c
  adb shell am start -W -n com.faceledger.online/com.faceledger.app.MainActivity | grep -E "TotalTime|Status"
  sleep 30
  adb exec-out screencap -p > "start-$ABI.png"
  adb logcat -d > "logcat-$ABI.txt"
  if grep -E "FATAL EXCEPTION|UnsatisfiedLinkError|ClassNotFoundException|NoSuchMethodError|NoClassDefFoundError" "logcat-$ABI.txt" | grep -v "^--"; then fail "$ABI: the release app crashed or misses a class (see logcat-$ABI.txt)"; fi
  adb shell pidof com.faceledger.online > /dev/null || fail "$ABI: the release app is not running after start"
  grep -iE "Capacitor|chromium.*Console|FLFace" "logcat-$ABI.txt" | head -12
  # what the page shows (the WebView's text, as Android's accessibility sees it)
  adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 && adb shell cat /sdcard/ui.xml | grep -oE 'text="[^"]+"' | head -20 | tr '\n' ' '; echo
done
exit $FAILED
