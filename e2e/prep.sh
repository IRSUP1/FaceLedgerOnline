#!/usr/bin/env bash
# prep.sh <source dir> <build number> <out.apk>: the shipped build, except: its server is localhost:8788, the page can be driven,
# a throwaway key, and a note of when the PIN screen / Home was drawn. The native library is built from the source in it.
set -euo pipefail
cd "$1"; export FL_BUILD="$2"
KEY=$(cat /tmp/e2e-key.txt)
rm -f mobile/android/app/google-services.json
npm --prefix offline ci >/dev/null; npm --prefix mobile ci >/dev/null || npm --prefix mobile install >/dev/null
cd mobile; bash scripts/fetch-face-models.sh >/dev/null; node scripts/prep-www.js
python3 - "$KEY" <<'PY'
import sys
P='www/index.html'; s=open(P,encoding='utf8').read(); a='https://faceledger-licence.faceledger.workers.dev'; k='qZLtDxNNtbTDFrxTNahglvkMIodcRIpCqcD9vBA7oRc='
assert a in s and k in s; s=s.replace(a,'http://localhost:8788').replace(k,sys.argv[1])
note='''<script>window.__at={};new MutationObserver(function(){var a=window.__at;if(!a.pin&&document.querySelector('.pinpad'))requestAnimationFrame(function(){a.pin=a.pin||Date.now()});if(!a.home&&document.querySelector('#homeReceive'))a.home=Date.now()}).observe(document,{childList:true,subtree:true});</script>'''
i=s.index('</head>'); s=s[:i]+note+s[i:]
open(P,'w',encoding='utf8').write(s)
P='capacitor.config.json'; s=open(P).read(); assert '"webContentsDebuggingEnabled": false' in s; open(P,'w').write(s.replace('"webContentsDebuggingEnabled": false','"webContentsDebuggingEnabled": true').replace('"appName"','"loggingBehavior": "production", "appName"'))
PY
npx cap sync android >/dev/null
cd android; chmod +x gradlew; ./gradlew :app:assembleRelease --no-daemon -q
cp app/build/outputs/apk/release/app-release.apk "$3"; ls -l "$3"; unzip -l "$3" | grep -E 'libflface|index.html'
