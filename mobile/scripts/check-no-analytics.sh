#!/usr/bin/env bash
# b134: usage data and crash notes go to FaceLedger's own server. The build fails if Google's Analytics or Crashlytics
# is anywhere in the APK (code, manifest, resources, page), written with dots or as a class path, in UTF-8 or UTF-16.
# (Not all of com.google.firebase: ML Kit brings a few small helper classes with that name.)
# Usage: check-no-analytics.sh <app.apk>
set -euo pipefail
python3 - "$1" <<'PY'
import sys, zipfile
BANNED = ['com.google.firebase.analytics', 'com.google.firebase.crashlytics', 'com.google.android.gms.measurement', 'app-measurement.com']
forms = {}
for b in BANNED:
    for s in {b, b.replace('.', '/')} if b.startswith('com.') else {b}:
        forms[s.encode()] = b; forms[s.encode('utf-16-le')] = b
bad = 0; files = 0
with zipfile.ZipFile(sys.argv[1]) as z:
    for i in z.infolist():
        d = z.read(i); files += 1
        for f, b in forms.items():
            if f in d or f in i.filename.encode():
                at = max(0, d.find(f)); print(f"::error::{b} is in the APK: {i.filename} ({d[at:at + 90]!r})"); bad = 1
if not files: print("::error::the APK is empty"); bad = 1
print("no Google Analytics / Crashlytics in", files, "files" if not bad else "files: FAILED")
sys.exit(bad)
PY
