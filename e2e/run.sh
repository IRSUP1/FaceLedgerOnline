#!/usr/bin/env bash
cd phonecheck; R=0
node ../e2e/e2e.js || R=1
adb unroot > /dev/null 2>&1; sleep 4; adb wait-for-device
[ -n "${QUICK:-}" ] || bash ../mobile/scripts/emulator-check.sh || R=1
exit $R
