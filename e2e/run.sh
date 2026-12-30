#!/usr/bin/env bash
P=com.faceledger.online; mkdir -p phonecheck; cp $BLD.apk phonecheck/release.apk; cp test.apk phonecheck/; 
cd phonecheck; (adb logcat -b all > /tmp/all.txt 2>/dev/null &); timeout 160 bash ../mobile/scripts/emulator-check.sh > /tmp/ec.txt 2>&1
grep -E "::error|back:|TotalTime" /tmp/ec.txt | sed "s/^::error::/RESULT $BLD $N ERR /;s/^/RESULT $BLD $N /"
grep -iE "am_kill|am_proc_died|am_proc_start|lowmemorykiller|killinfo|Fatal signal|am_crash|Killing" /tmp/all.txt | grep -iE "faceledger|lowmem|killinfo|gms" | cut -c1-240 | sed 's/^/LOG /' | tail -40
adb shell dumpsys activity exit-info $P | head -24 | sed 's/^/EXIT /'
exit 0
