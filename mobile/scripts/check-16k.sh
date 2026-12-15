#!/usr/bin/env bash
# b109: 16 KB memory pages (needed for Google Play updates from 1 Feb 2027, and on Android 15+ phones with 16 KB pages).
#  1. every native library in the APK (arm64-v8a and armeabi-v7a) has all its LOAD segments aligned to 16 KB (0x4000) or more;
#  2. the libraries sit uncompressed at 16 KB boundaries in the APK (zipalign -P 16), so Android can map them from it.
# Usage: check-16k.sh <app.apk>     (needs readelf and the SDK's build-tools zipalign)
set -uo pipefail
APK="$1"; BAD=0
T=$(mktemp -d); unzip -q -o "$APK" 'lib/*' -d "$T"
for so in $(cd "$T" && find lib -name '*.so' | sort); do
  ALIGNS=$(readelf -lW "$T/$so" | awk '$1=="LOAD"{print $NF}' | sort -u | tr '\n' ' ')
  OK=1; for a in $ALIGNS; do [ $(( a )) -ge $(( 0x4000 )) ] || OK=0; done
  if [ "$OK" = 1 ]; then echo "16 KB OK   $so  (LOAD align $ALIGNS)"; else echo "::error::$so is not 16 KB aligned (LOAD align $ALIGNS)"; BAD=1; fi
done
rm -rf "$T"
BT="${ANDROID_HOME:-$ANDROID_SDK_ROOT}/build-tools/$(ls "${ANDROID_HOME:-$ANDROID_SDK_ROOT}/build-tools" | sort -V | tail -1)"
if "$BT/zipalign" -c -P 16 -v 4 "$APK" > /tmp/zipalign.txt 2>&1; then echo "zipalign -P 16: OK"; else grep -E "lib/.*\.so" /tmp/zipalign.txt | grep -v "(OK" | head -10; echo "::error::the native libraries are not 16 KB aligned inside the APK (zipalign -P 16)"; BAD=1; fi
exit $BAD
