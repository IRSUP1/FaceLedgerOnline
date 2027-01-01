#!/usr/bin/env bash
# Runs on an Android emulator that can run ARM apps (CI): for 64-bit (arm64-v8a) and 32-bit (armeabi-v7a)
#  1. the face engine test (FaceEngineTest) inside the app: same faces and codes as OpenCV 4.10;
#  2. the signed release APK (R8-shrunk) starts and shows its first screen, with no crash.
# Files expected here: release.apk (the shipped APK) and test.apk (its phone checks, same key)
set -uo pipefail
fail() { echo "::error::$*"; FAILED=1; }
FAILED=0
adb wait-for-device
echo "emulator ABIs: $(adb shell getprop ro.product.cpu.abilist | tr -d '\r')"
echo "WebView: $(adb shell dumpsys package com.google.android.webview | grep -m1 versionName | tr -d '\r')"
echo "Android API $(adb shell getprop ro.build.version.sdk | tr -d '\r'), page size $(adb shell getconf PAGE_SIZE 2>/dev/null | tr -d '\r') bytes"
ABIS_HERE=$(adb shell getprop ro.product.cpu.abilist | tr -d '\r')
RAN=0
WV=$(adb shell dumpsys package com.google.android.webview | grep -m1 versionName | sed 's/.*=\([0-9]*\).*/\1/' | tr -d '\r')
for ABI in arm64-v8a armeabi-v7a; do
  case ",$ABIS_HERE," in *",$ABI,"*) ;; *) echo "=== $ABI: this emulator cannot run it ==="; continue;; esac
  echo "=== $ABI ==="
  RAN=1
  adb uninstall com.faceledger.online.test > /dev/null 2>&1; adb uninstall com.faceledger.online > /dev/null 2>&1
  adb install -r --abi "$ABI" release.apk || { fail "$ABI: the release APK did not install"; continue; }
  adb install -r --abi "$ABI" test.apk || { fail "$ABI: the test APK did not install"; continue; }
  adb shell dumpsys package com.faceledger.online | grep -m1 primaryCpuAbi
  # 1. a plain start: the first screen is drawn, nothing crashes
  adb logcat -c
  adb shell am start -W -n com.faceledger.online/com.faceledger.app.MainActivity | grep -E "TotalTime|Status"
  sleep 30
  adb exec-out screencap -p > "start-$ABI.png"
  # (what is on the screen, for the log: the focused window, the texts it shows)
  adb shell dumpsys window 2>/dev/null | grep -m2 -E "mCurrentFocus|mFocusedApp" || true
  adb exec-out uiautomator dump /dev/tty 2>/dev/null | grep -oE '(text|content-desc)="[^"]+"' | head -25 | tr '\n' ' ' || true; echo
  adb logcat -d > "logcat-$ABI.txt"
  # (only our app's lines: the emulator's own apps log warnings of their own)
  PID=$(adb shell pidof com.faceledger.online | tr -d '\r')
  if grep -E "FATAL EXCEPTION|Process: com\.faceledger|UnsatisfiedLinkError|ClassNotFoundException|NoSuchMethodError|NoClassDefFoundError" "logcat-$ABI.txt" | grep -E "com\.faceledger|faceledger|^.{19} +${PID:-NOPID} " ; then fail "$ABI: the release app crashed or misses a class"; fi
  adb shell pidof com.faceledger.online > /dev/null || fail "$ABI: the release app is not running after start"
  [ "${WV:-0}" -lt 97 ] || python3 - "start-$ABI.png" <<'PY' || fail "$ABI: the release app's first screen is empty, or its status bar is not navy"
import sys, zlib, struct
d = open(sys.argv[1], 'rb').read(); assert d[:8] == b'\x89PNG\r\n\x1a\n'
w, h, bd, ct = struct.unpack('>IIBB', d[16:26]); i, idat = 8, b''
while i < len(d):
    n, t = struct.unpack('>I4s', d[i:i + 8]); idat += d[i + 8:i + 8 + n] if t == b'IDAT' else b''; i += 12 + n
raw = zlib.decompress(idat); bpp = 4 if ct == 6 else 3; stride = w * bpp; rows = []; prev = bytearray(stride)
for y in range(h):
    f = raw[y * (stride + 1)]; line = bytearray(raw[y * (stride + 1) + 1:(y + 1) * (stride + 1)])
    for x in range(stride):
        a = line[x - bpp] if x >= bpp else 0; b = prev[x]; c = prev[x - bpp] if x >= bpp else 0
        if f == 1: line[x] = (line[x] + a) & 255
        elif f == 2: line[x] = (line[x] + b) & 255
        elif f == 3: line[x] = (line[x] + (a + b) // 2) & 255
        elif f == 4:
            p = a + b - c; pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
            line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
    rows.append(line); prev = line
near = lambda px, c: all(abs(px[k] - c[k]) < 40 for k in range(3))
navy = amber = black = total = 0
for y in range(0, h, 2):
    r = rows[y]
    for x in range(0, w, 2):
        px = r[x * bpp:x * bpp + 3]
        navy += near(px, (30, 58, 95)); amber += near(px, (245, 165, 36)); black += all(v < 12 for v in px); total += 1
print(f"first screen {w}x{h}: navy pixels {navy}, amber pixels {amber}, black {round(100 * black / max(1, total))}%")
from collections import Counter
cc = Counter()
for y in range(0, h, 4):
    r = rows[y]
    for x in range(0, w, 4): cc[tuple(v // 16 * 16 for v in r[x * bpp:x * bpp + 3])] += 1
print("main colours:", ", ".join(f"#{c[0]:02X}{c[1]:02X}{c[2]:02X} {round(100 * n / sum(cc.values()))}%" for c, n in cc.most_common(6)))
# b109 (edge to edge, target 36): the status bar shows the header's navy (light icons on it), on every Android here —
# drawn by the page (#sbTop) or, with an old WebView, by the window behind it (BarsBackground)
band = [rows[y] for y in range(4, max(8, int(h * 0.018)))]
navy_top = sum(near(r[x * bpp:x * bpp + 3], (30, 58, 95)) for r in band for x in range(0, w, 3)) / max(1, len(band) * len(range(0, w, 3)))
print(f"status bar band: {round(100 * navy_top)}% navy")
for y in range(0, min(h, 48), 4):  # what the top rows show (for the log)
    rc = Counter(tuple(v // 16 * 16 for v in rows[y][x * bpp:x * bpp + 3]) for x in range(0, w, 2))
    print(f"  row {y}: " + ", ".join(f"#{c[0]:02X}{c[1]:02X}{c[2]:02X} {round(100 * n / sum(rc.values()))}%" for c, n in rc.most_common(3)))
# a new install opens on "ভাষা বেছে নিন" (light page, amber choice and button); never a black screen
sys.exit(0 if amber > 200 and black < 0.2 * total and navy_top > 0.5 else 1)
PY
  # (b109: the same 20 s later, and how the window's insets are made up — for the log)
  sleep 20; adb exec-out screencap -p > "start2-$ABI.png"; python3 ../mobile/scripts/topband.py "start2-$ABI.png" "20 s later" | head -6
  # (b109: on Android 17 the picture itself goes into the log — this runner's files cannot always be downloaded)
  if [ "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" -ge 37 ]; then base64 -w0 "start2-$ABI.png" | fold -w 3000 | sed 's/^/IMG64 /'; echo; fi
  adb shell dumpsys window windows 2>/dev/null | grep -iE "faceledger.*(mFrame|frame=)|captionBar|InsetsSource.*(statusBars|mandatory)|mAppearance|mInsetsSourceProviders" | head -10 | cut -c1-260
  # b109 (predictive back, enableOnBackInvokedCallback): Back on the first screen goes to the home screen and keeps the app
  # running (MainActivity's OnBackPressedDispatcher callback), never a crash
  adb logcat -c; adb shell input keyevent 4; sleep 3
  if adb shell pidof com.faceledger.online > /dev/null; then echo "back: the app went to the background, still running"
  else
    echo "back: the app's process is gone — what Android says:"; adb shell dumpsys activity activities | grep -iE "faceledger" | head -4
    adb logcat -d | grep -iE "faceledger|Fatal signal|ActivityManager: (Kill|Process)" | tail -15 | cut -c1-300
    fail "$ABI: Back stopped the app"
  fi
  adb logcat -d | grep -E "FATAL EXCEPTION|Fatal signal" -A3 | grep -i faceledger && fail "$ABI: the app crashed on Back"
  adb shell am force-stop com.faceledger.online
  # 2. the face engine (same codes as b042's engine) and the native features through the page (R8 build)
  adb logcat -c
  # the page checks need a web view that allows WebAssembly under the page's rules (Chrome 97+); on an
  # older one only the in-app checks (face engine, ML Kit) are run
  # b093: ReminderTest — the baki reminders (alarms, buttons, পরে, restart) on every Android version here (5 checks)
  if [ "${WV:-0}" -ge 97 ]; then CLASSES=com.faceledger.app.FaceEngineTest,com.faceledger.app.MlKitTest,com.faceledger.app.AppSmokeTest,com.faceledger.app.ReminderTest,com.faceledger.app.UsageNotesTest,com.faceledger.app.FaceIdleTest,com.faceledger.app.WatchSwitchTest; WANT=18
  else CLASSES=com.faceledger.app.FaceEngineTest,com.faceledger.app.MlKitTest,com.faceledger.app.ReminderTest,com.faceledger.app.UsageNotesTest,com.faceledger.app.FaceIdleTest,com.faceledger.app.WatchSwitchTest; WANT=17; echo "(web view $WV: the page checks run on the Android 14 image)"; fi
  # b134: UsageNotesTest — the crash notes (a crash is made at this line of CloudBackup.java; the note must name it)
  LINE=$(grep -n "static SharedPreferences prefs(Context c)" ../mobile/android/app/src/main/java/com/faceledger/app/CloudBackup.java | cut -d: -f1)
  : > "inst-$ABI.txt"; PASSED=0
  for C in ${CLASSES//,/ }; do  # one class at a time, so one crash does not hide the others
    adb logcat -c
    adb shell am instrument -w -r -e crashLine "${LINE:-0}" -e class "$C" com.faceledger.online.test/androidx.test.runner.AndroidJUnitRunner > "inst-one.txt" 2>&1
    cat inst-one.txt >> "inst-$ABI.txt"
    R=$(grep -E "^OK \(|FAILURES|shortMsg" inst-one.txt | head -1)
    echo "  ${C##*.}: ${R:-no result}"
    # (b113: for each failed check: its first line, where in the test it failed, and the test's name)
    awk '/stack=/{f=1; n=0; print "    " substr($0, 1, 1500); next} f&&/at com\.faceledger/&&n<2{print "    " $0; n++} f&&/INSTRUMENTATION_STATUS: test=/{print "    " $0; f=0}' inst-one.txt | head -12
    grep -q "AssumptionViolated" inst-one.txt && echo "  (a check was skipped on this emulator: $(grep -oE "AssumptionViolatedException: [^\\]*" inst-one.txt | head -1 | cut -c1-160))"
    if grep -q "shortMsg=Process crashed" inst-one.txt; then adb logcat -d -b crash | tail -25; fi
    adb logcat -d -s FLTEST:I | grep FLTEST | cut -c1-1500
    grep -qE "^OK \(" inst-one.txt && PASSED=$((PASSED + $(grep -oE "^OK \(([0-9]+)" inst-one.txt | grep -oE "[0-9]+")))
  done
  echo "OK ($PASSED tests)" >> "inst-$ABI.txt"
  [ "$PASSED" -eq "$WANT" ] || fail "$ABI: phone checks failed ($PASSED of $WANT passed)"
  adb logcat -d | grep -E "FATAL EXCEPTION|UnsatisfiedLinkError|ClassNotFoundException|NoSuchMethodError" | grep -i faceledger | head -5
done
[ "$RAN" = 1 ] || fail "this emulator (Android API $(adb shell getprop ro.build.version.sdk | tr -d '\r'), ABIs $ABIS_HERE) cannot run the ARM app: nothing was checked"
exit $FAILED
