#!/usr/bin/env bash
P=com.faceledger.online
echo "API $(adb shell getprop ro.build.version.sdk) page $(adb shell getconf PAGE_SIZE) $(adb shell cat /proc/meminfo | head -3 | tr '\n' ' ')"
for R in 1 2 3 4; do for B in $( [ $((R%2)) = 1 ] && echo "b135 b134" || echo "b134 b135"); do
  adb uninstall $P >/dev/null 2>&1; adb install -r $B.apk >/dev/null; adb logcat -b all -c; adb shell am start -W -n $P/com.faceledger.app.MainActivity | grep TotalTime
  D=""; for i in $(seq 1 45); do sleep 2; if ! adb shell pidof $P >/dev/null; then D=$((i*2)); break; fi; done
  echo "ROUND $R $B: $( [ -n "$D" ] && echo "DIED after about $D s" || echo "alive after 90 s")"
  if [ -n "$D" ]; then adb logcat -b all -d | grep -iE "faceledger|lowmemorykiller|am_kill|am_proc_died|Fatal signal|DEBUG  *:" | grep -viE "Capacitor/|chatty" | tail -45 | cut -c1-260; adb shell dumpsys activity exit-info $P | head -30; fi
done; done
exit 0
