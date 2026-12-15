package com.faceledger.app;

import static org.junit.Assert.assertTrue;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import android.util.Log;
import android.webkit.WebView;

import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.ByteArrayOutputStream;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/**
 * The shipped app (R8-shrunk release build) opened for real: the page loads, and native features are
 * called the way the page calls them (through the app's bridge): the face engine on a photo, ML Kit
 * reading English, the page's files (face models, Bangla OCR), the online backup and the night summary.
 */
@RunWith(AndroidJUnit4.class)
public class AppSmokeTest {
    private static String js(WebView w, String code) throws Exception {
        AtomicReference<String> out = new AtomicReference<>();
        CountDownLatch done = new CountDownLatch(1);
        w.post(() -> w.evaluateJavascript(code, (v) -> { out.set(v); done.countDown(); }));
        done.await(20, TimeUnit.SECONDS);
        return out.get();
    }

    @Test
    public void nativeFeaturesFromThePage() throws Exception {
        android.content.Context test = InstrumentationRegistry.getInstrumentation().getContext();
        Bitmap face = BitmapFactory.decodeStream(test.getAssets().open("faceref/messi.png"));
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        face.compress(Bitmap.CompressFormat.JPEG, 92, bo);
        String faceJpeg = Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP);
        try (ActivityScenario<MainActivity> sc = ActivityScenario.launch(MainActivity.class)) {
            AtomicReference<WebView> wv = new AtomicReference<>();
            sc.onActivity(a -> wv.set(a.getBridge().getWebView()));
            WebView w = wv.get();
            String ready = "false";
            for (int i = 0; i < 90 && !"true".equals(ready); i++) { Thread.sleep(1000); ready = js(w, "!!(window.fl && window.FLAssets && window.FLPackReader && document.querySelector('.lang-card, #obNew, #obLogin, .pinpad, #setupForm'))"); }
            Log.i("FLTEST", "SMOKE page ready: " + ready + " · WebView " + js(w, "navigator.userAgent.match(/Chrome\\/[\\d.]+/)[0]"));
            Log.i("FLTEST", "SMOKE page errors: " + js(w, "JSON.stringify(window.__flErrors||null)"));
            assertTrue("the page loads", "true".equals(ready));
            // b109 (edge to edge, target 36): the page has the phone layout; when the window does not keep the page out of
            // the status bar (WebView 140+ with viewport-fit=cover), the page's own strip is as tall as the status bar
            AtomicReference<String> win = new AtomicReference<>();
            sc.onActivity(a -> {
                android.view.View d = a.getWindow().getDecorView();
                androidx.core.view.WindowInsetsCompat ins = androidx.core.view.ViewCompat.getRootWindowInsets(d);
                int sb = ins != null ? ins.getInsets(androidx.core.view.WindowInsetsCompat.Type.systemBars()).top : -1;
                win.set(d.getPaddingTop() + "," + sb + "," + a.getResources().getDisplayMetrics().density + "," + a.getBridge().getWebView().getHeight() + "," + (d.getHeight() - d.getPaddingTop() - d.getPaddingBottom()));
            });
            String e2e = js(w, "(()=>{const t=document.getElementById('sbTop'),cs=getComputedStyle(document.documentElement),p=document.createElement('div');p.style.cssText='position:fixed;top:0;width:1px;height:env(safe-area-inset-top,0px)';document.body.appendChild(p);const env=p.getBoundingClientRect().height;p.remove();"
                + "return JSON.stringify({phone:document.documentElement.classList.contains('phone'),cap:!!(window.Capacitor&&window.Capacitor.isNativePlatform&&window.Capacitor.isNativePlatform()),inj:cs.getPropertyValue('--safe-area-inset-top'),sa:cs.getPropertyValue('--sa-top'),env:env,strip:t?t.getBoundingClientRect().height:-1,bg:t?getComputedStyle(t).backgroundColor:'',vp:(document.querySelector('meta[name=viewport]')||{}).content,ih:innerHeight});})()");
            Log.i("FLTEST", "SMOKE edge-to-edge window padTop,statusBar,density=" + win.get() + " page=" + e2e);
            JSONObject E = new JSONObject(new JSONObject("{\"v\":" + e2e + "}").getString("v"));
            String[] wp = win.get().split(",");
            assertTrue("the page has the phone layout: " + e2e, E.optBoolean("phone"));
            // no title bar or anything else above the page: the WebView fills the window (less the bars it is kept out of)
            assertTrue("the page fills the window (web view " + wp[3] + " px of " + wp[4] + ")", Integer.parseInt(wp[3]) >= Integer.parseInt(wp[4]) - 2);
            if (Integer.parseInt(wp[0]) == 0 && Integer.parseInt(wp[1]) > 0)
                assertTrue("drawn under the status bar: the page's navy strip is as tall as it: " + e2e, E.optDouble("strip", 0) > 0.5 * Integer.parseInt(wp[1]) / Float.parseFloat(wp[2]));
            String code = "window.__smoke=null;(async()=>{const r={};const t=async(k,f)=>{const t0=performance.now();try{r[k]=await f();}catch(e){r[k]='ERROR '+(e&&e.message||e);}r[k+'Ms']=Math.round(performance.now()-t0);};"
                + "await t('engine',async()=>{let s;for(let i=0;i<120;i++){s=await fl.faceNative('faceEngine',{});if(s&&(s.ready||s.error))break;await new Promise(z=>setTimeout(z,500));}return s&&s.ready?'ready':JSON.stringify(s);});"
                + "await t('faces',async()=>{const x=await fl.faceNative('faces',{jpeg:'" + faceJpeg + "',width:640,score:0.6,features:true});return (x.faces||[]).map(f=>Math.round(f.w)+'px code '+(f.d||[]).length).join(',');});"
                + "await t('mlkit',async()=>{const c=document.createElement('canvas');c.width=900;c.height=300;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,900,300);g.fillStyle='#000';g.font='bold 80px sans-serif';g.fillText('TEER OIL 1L',60,180);const x=await fl.call('device.readText',{jpeg:c.toDataURL('image/jpeg',0.92)});return (x.lines||[]).map(l=>l.text).join('|');});"
                + "await t('english',async()=>{const c=document.createElement('canvas');c.width=900;c.height=300;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,900,300);g.fillStyle='#000';g.font='bold 80px sans-serif';g.fillText('ACI SALT 1kg',60,180);const l=await FLPackReader.lines(c,'eng');return l.map(x=>x.text+':'+x.src).join('|');});"
                + "await t('faceClassic',async()=>String(FLAssets.has('faceClassic')));"
                + "await t('bangla',async()=>FLPackReader.available()?String(await FLPackReader.start())+(FLPackReader.lastError?' '+FLPackReader.lastError:''):'no WebAssembly SIMD in this WebView');"
                + "await t('banglaRead',async()=>{const c=document.createElement('canvas');c.width=900;c.height=300;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,900,300);g.fillStyle='#000';g.font='bold 90px sans-serif';g.fillText('\u099a\u09be\u09b2',60,190);const l=await FLPackReader.lines(c,'ben');return l.map(x=>x.text).join('|');});"
                + "await t('product',async()=>{await FLProductEye.start();return FLProductEye.backend;});"
                + "await t('cloud',async()=>JSON.stringify(await fl.call('cloud.status')));"
                + "await t('summary',async()=>String(await fl.call('device.scheduleSummary',{on:false})));"
                + "await t('device',async()=>JSON.stringify(Object.keys(await fl.call('device.status')||{})));"
                + "window.__smoke=JSON.stringify(r);})();";
            js(w, code);
            String res = "null";
            for (int i = 0; i < 240 && "null".equals(res); i++) { Thread.sleep(1000); res = js(w, "window.__smoke"); }
            String obj = new JSONObject("{\"v\":" + res + "}").getString("v");
            Log.i("FLTEST", "SMOKE " + obj);
            JSONObject r = new JSONObject(obj);
            assertTrue("face engine ready: " + r.opt("engine"), "ready".equals(r.optString("engine")));
            assertTrue("a face with a 128-number code: " + r.opt("faces"), r.optString("faces").contains("code 128"));
            // English: read by Play services' reader, or (reader not downloaded on this emulator) a clean "ocr_not_ready"
            boolean notReady = r.optString("mlkit").contains("ocr_not_ready");
            Log.i("FLTEST", "SMOKE english reader " + (notReady ? "not downloaded here (ocr_not_ready, handled)" : "ready"));
            assertTrue("ML Kit reads English, or says it isn't downloaded yet: " + r.opt("mlkit"), notReady || r.optString("mlkit").toUpperCase().contains("TEER"));
            assertTrue("English from the pack reader goes to ML Kit: " + r.opt("english"), r.optString("english").contains(notReady ? "ocr_not_ready" : "mlkit"));
            assertTrue("the app carries only the phone face engine: " + r.opt("faceClassic"), "false".equals(r.optString("faceClassic")));
            assertTrue("the product model still runs (its TensorFlow comes with the face library file): " + r.opt("product"), !r.optString("product").startsWith("ERROR") && r.optString("product").length() > 0);
            assertTrue("online backup status answers: " + r.opt("cloud"), r.optString("cloud").startsWith("{"));
            assertTrue("night summary can be scheduled: " + r.opt("summary"), "true".equals(r.optString("summary")));
            assertTrue("Bangla OCR starts (or this WebView has no SIMD): " + r.opt("bangla"), !r.optString("bangla").startsWith("ERROR") && !"false".equals(r.optString("bangla")));
        }
    }
}
