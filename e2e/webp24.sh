#!/usr/bin/env bash
# Android 7: the four lossless WebP logos next to the PNGs they were made from, in the oldest WebView; green = every point the same
mkdir -p /tmp/w; cp brand/webp/*.webp brand/png/lockup_*.png /tmp/w/; cat > /tmp/w/index.html <<'H'
<body style="background:#888;margin:0"><img src="lockup_bn_light.webp" width=300><script>
var n=['bn_light','bn_dark','en_light','en_dark'],r=[];function px(s,f){var i=new Image();i.onload=function(){var c=document.createElement('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;var g=c.getContext('2d');g.drawImage(i,0,0);f(g.getImageData(0,0,c.width,c.height).data,c.width+'x'+c.height)};i.onerror=function(){r.push('no '+s);done()};i.src=s}
function done(){if(r.length<4)return;var ok=r.every(function(x){return /same/.test(x)});document.body.style.background=ok?'#0a0':'#a00';new Image().src='/RESULT?'+encodeURIComponent(r.join(' ')+' | '+navigator.userAgent)}
n.forEach(function(k){px('lockup_'+k+'.webp',function(a,s){px('lockup_'+k+'.png',function(b){var same=a.length===b.length;for(var i=0;same&&i<a.length;i++)if(a[i]!==b[i])same=false;r.push(k+' '+s+(same?' same':' DIFFERENT'));done()})})})
</script>
H
(cd /tmp/w && nohup python3 -m http.server 8799 > /tmp/w.log 2>&1 &) ; sleep 2
echo "API $(adb shell getprop ro.build.version.sdk), WebView $(adb shell dumpsys package com.google.android.webview com.android.webview | grep -m1 versionName)"
adb reverse tcp:8799 tcp:8799; adb shell am start -a android.intent.action.VIEW -d http://localhost:8799/index.html org.chromium.webview_shell; sleep 25
adb exec-out screencap -p > webp24.png; grep RESULT /tmp/w.log || { sleep 5; adb shell pm list packages | grep -iE "webview|chrome|browser"; adb shell am start -a android.intent.action.VIEW -d http://localhost:8799/index.html; sleep 25; adb exec-out screencap -p > webp24.png; }
grep RESULT /tmp/w.log | python3 -c "import sys,urllib.parse;print('WEBP '+urllib.parse.unquote(sys.stdin.read()))"; [ "$(grep RESULT /tmp/w.log | grep -o same | wc -l)" -ge 4 ]; R=$?; pkill -f "http.server 8799"; exit $R
