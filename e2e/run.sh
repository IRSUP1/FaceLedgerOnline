#!/usr/bin/env bash
P=com.faceledger.online; B=$BLD
adb install -r --abi arm64-v8a $B.apk >/dev/null; adb install -r --abi arm64-v8a test.apk >/dev/null; adb logcat -b all -c; adb shell am start -W -n $P/com.faceledger.app.MainActivity | grep TotalTime
D=""; for i in $(seq 1 60); do sleep 2; if ! adb shell pidof $P >/dev/null; then D=$((i*2)); break; fi; done
echo "RESULT $B $N: $( [ -n "$D" ] && echo "DIED after about $D s" || echo "alive after 2 min")"
adb shell cat /proc/meminfo | head -3
if [ -n "$D" ]; then sleep 2; adb logcat -b all -d | grep -iE "faceledger|lowmemorykiller|am_kill|am_proc_died|Fatal signal|DEBUG  *:" | grep -viE "Capacitor/|chatty" | tail -40 | cut -c1-260 | sed 's/^/LOG /'; adb shell dumpsys activity exit-info $P | head -24 | sed 's/^/EXIT /'; fi
exit 0
