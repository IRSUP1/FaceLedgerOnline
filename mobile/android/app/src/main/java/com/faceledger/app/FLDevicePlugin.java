package com.faceledger.app;

import android.Manifest;
import android.app.Activity;
import org.json.JSONArray;
import org.json.JSONObject;
import android.app.Notification;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.util.Base64;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.PermissionState;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import androidx.activity.result.ActivityResult;
import androidx.documentfile.provider.DocumentFile;

/**
 * Things a web page cannot do inside the Android app:
 *   share({name, base64, mime})  save or send a file (backup, CSV, statement picture) through the
 *                                Android share sheet: Files, WhatsApp, email...
 *   print({html, name})          print a receipt or report through Android printing
 *                                (Wi-Fi / Bluetooth printers via their print service, or Save as PDF)
 *   keepRunning({on, camera, texts})  start/stop the background watch service
 *   status()                     what Android allows: notifications, battery, reopen-after-restart
 *   openSettings({what})         battery | overlay | notifications | autostart | app
 *   notify({title, body, customerId, urgent})   a customer alert; tapping it opens that customer
 *   event "open" {customerId}    the owner tapped an alert
 */
@CapacitorPlugin(name = "FLDevice", permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }), @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO }) })
public class FLDevicePlugin extends Plugin {
    private WebView printView; // kept alive until the print job has its pages
    private static FLDevicePlugin instance;

    private volatile boolean resumed;

    @Override
    public void load() {
        instance = this;
        resumed = true;
        prefetchScanner();
        // the nightly online backup (FaceLedger's own server, b077)
        CloudBackup.schedule(getContext());
    }

    @Override protected void handleOnResume() { resumed = true; cleanKhataImages(60000); }
    @Override protected void handleOnPause() { resumed = false; }
    @Override protected void handleOnDestroy() { if (instance == this) instance = null; }

    // ---------- watchdog (see FLWatchService): is the page still there and answering? ----------

    /** The plugin of the live page, or null when the page is gone (the app was closed or destroyed). */
    static FLDevicePlugin live() { return instance; }
    boolean isResumed() { return resumed; }

    /** Ask the page to answer; it calls watchBeat back. Not a timer in the page, so it is never throttled. */
    void ping() {
        try {
            final WebView w = getBridge().getWebView();
            w.post(() -> { try { w.evaluateJavascript("window.__flBeat&&window.__flBeat()", null); } catch (Exception ignored) { /* page going away */ } });
        } catch (Exception ignored) { /* no page */ }
    }

    /** The page stopped answering while nobody is looking at it: load it again. */
    void reloadPage() {
        try {
            final WebView w = getBridge().getWebView();
            w.post(() -> { try { w.reload(); } catch (Exception ignored) { /* page going away */ } });
        } catch (Exception ignored) { /* no page */ }
    }

    /** b102: FLAG_KEEP_SCREEN_ON only while the counter phone watches with cameras (battery). */
    void keepScreenOn(boolean on) {
        final Activity a = getActivity();
        if (a == null) return;
        a.runOnUiThread(() -> {
            try {
                if (on) a.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else a.getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            } catch (Exception ignored) { /* the window is going away */ }
        });
    }

    @PluginMethod
    public void watchBeat(PluginCall call) {
        FLWatchService.beat(getContext());
        call.resolve();
    }

    // ---------- barcode scanning with the phone's camera (Google's code scanner, Play services) ----------

    /** Google downloads the scanner and the English text reader on first use; fetch both now, while the
     *  phone may be online, so the first scan and the first pack read also work without internet later. */
    private void prefetchScanner() {
        prefetch(com.google.mlkit.vision.codescanner.GmsBarcodeScanning.getClient(getContext()));
        prefetch(textReader());
    }
    private void prefetch(Object api) {
        try {
            com.google.android.gms.common.moduleinstall.ModuleInstallRequest req = com.google.android.gms.common.moduleinstall.ModuleInstallRequest.newBuilder()
                    .addApi((com.google.android.gms.common.api.OptionalModuleApi) api).build();
            com.google.android.gms.common.moduleinstall.ModuleInstall.getClient(getContext()).installModules(req);
        } catch (Throwable ignored) { /* no Play services: the scan button explains it when used; English on packs is not read */ }
    }
    /** Google's English (Latin) text reader, from Play services. */
    static com.google.mlkit.vision.text.TextRecognizer textReader() {
        return com.google.mlkit.vision.text.TextRecognition.getClient(new com.google.mlkit.vision.text.latin.TextRecognizerOptions.Builder().build());
    }
    /** The reader's download has not finished (or the phone has no Play services): "ocr_not_ready". */
    static boolean notReady(Throwable e) {
        for (Throwable c = e; c != null; c = c.getCause()) {
            if (c instanceof com.google.mlkit.common.MlKitException && ((com.google.mlkit.common.MlKitException) c).getErrorCode() == com.google.mlkit.common.MlKitException.UNAVAILABLE) return true;
            String m = String.valueOf(c.getMessage()).toLowerCase(java.util.Locale.ROOT);
            if (m.contains("download") || m.contains("module")) return true;
        }
        return false;
    }

    /** Opens the camera scanner; resolves {code, format} or {cancelled:true}. */
    @PluginMethod
    public void scanBarcode(final PluginCall call) {
        try {
            com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions opts = new com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions.Builder()
                    .setBarcodeFormats(com.google.mlkit.vision.barcode.common.Barcode.FORMAT_ALL_FORMATS)
                    .enableAutoZoom()
                    .build();
            com.google.mlkit.vision.codescanner.GmsBarcodeScanning.getClient(getActivity(), opts).startScan()
                    .addOnSuccessListener((b) -> {
                        JSObject o = new JSObject();
                        o.put("code", b.getRawValue() == null ? "" : b.getRawValue());
                        o.put("format", b.getFormat());
                        call.resolve(o);
                    })
                    .addOnCanceledListener(() -> { JSObject o = new JSObject(); o.put("cancelled", true); call.resolve(o); })
                    .addOnFailureListener((e) -> call.reject("scan_unavailable", e instanceof Exception ? (Exception) e : null));
        } catch (Throwable e) {
            call.reject("scan_unavailable");
        }
    }

    /** Called by MainActivity when the app is opened from an alert. */
    static void openCustomer(String id) {
        if (instance == null || id == null) return;
        JSObject o = new JSObject();
        o.put("customerId", id);
        instance.notifyListeners("open", o, true);
    }

    // ---------- in-app update: download the new APK and stream it straight into Android's installer ----------
    // No APK file is saved where the user can see or keep it; Android installs from the stream and
    // clears it. The update must be signed with the same key as the installed app (it always is).

    private boolean canInstall() {
        if (Build.VERSION.SDK_INT < 26) return true;
        try { return getContext().getPackageManager().canRequestPackageInstalls(); } catch (Exception e) { return false; }
    }

    /**
     * Paint the window and the WebView in the app's own background colour (light or dark theme), so
     * any moment before the page draws (start-up, coming back from the fingerprint sheet, after unlock)
     * shows the app background, never black. Remembered for the next start (see MainActivity).
     */
    /**
     * b109 (edge to edge): the system-bar insets the page must keep clear of, in the page's pixels — the same values
     * Capacitor's SystemBars plugin puts in --safe-area-inset-*, asked for directly so the page has them even when that
     * reached it before the page was there. 0 where the window already keeps the page out of the bars (an old WebView);
     * with the keyboard up only the part of the navigation bar it does not cover.
     */
    @PluginMethod
    public void insets(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            JSObject r = new JSObject();
            android.view.View d = getActivity().getWindow().getDecorView();
            androidx.core.view.WindowInsetsCompat ins = androidx.core.view.ViewCompat.getRootWindowInsets(d);
            if (ins == null) { r.put("ok", false); call.resolve(r); return; }
            int sb = androidx.core.view.WindowInsetsCompat.Type.systemBars() | androidx.core.view.WindowInsetsCompat.Type.displayCutout();
            androidx.core.graphics.Insets b = ins.getInsets(sb), ime = ins.getInsets(androidx.core.view.WindowInsetsCompat.Type.ime());
            boolean padded = d.getPaddingTop() > 0 || d.getPaddingLeft() > 0 || d.getPaddingRight() > 0;
            boolean kb = ins.isVisible(androidx.core.view.WindowInsetsCompat.Type.ime());
            float den = getActivity().getResources().getDisplayMetrics().density;
            int bottom = kb ? Math.max(0, b.bottom - ime.bottom) : b.bottom;
            r.put("ok", true);
            r.put("padded", padded);
            r.put("top", padded ? 0 : (int) (b.top / den));
            r.put("right", padded ? 0 : (int) (b.right / den));
            r.put("bottom", padded ? 0 : (int) (bottom / den));
            r.put("left", padded ? 0 : (int) (b.left / den));
            call.resolve(r);
        });
    }

    @PluginMethod
    public void setBackground(PluginCall call) {
        final int col, top, bottom;
        try {
            col = android.graphics.Color.parseColor(call.getString("color", "#F5F5F5"));
            // b109: the colours behind the status bar and the navigation bar (edge-to-edge; see BarsBackground)
            top = android.graphics.Color.parseColor(call.getString("top", "#1E3A5F"));
            bottom = android.graphics.Color.parseColor(call.getString("bottom", "#FFFFFF"));
        } catch (Exception e) { call.reject("bad colour"); return; }
        getContext().getSharedPreferences(MainActivity.UI_PREFS, Context.MODE_PRIVATE).edit()
                .putInt(MainActivity.BG_KEY, col).putInt(MainActivity.TOP_KEY, top).putInt(MainActivity.BOTTOM_KEY, bottom).apply();
        getActivity().runOnUiThread(() -> {
            MainActivity.paintBackground(getActivity(), getBridge() != null ? getBridge().getWebView() : null, col, top, bottom);
            call.resolve();
        });
    }

    /**
     * Scan product: one high-resolution still of the pack (CameraX), cropped to the on-screen square and
     * read with Google's ML Kit text reader (Play services), all on the phone. Resolves { status: ok|skipped|cancelled|error,
     * jpeg (the square, data URL), size, lines: [{ text, conf, x, y, w, h }] }.
     */
    @PluginMethod
    public void captureStill(PluginCall call) {
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.CAMERA) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            JSObject o = new JSObject(); o.put("status", "error"); o.put("error", "no_permission"); call.resolve(o); return;
        }
        final org.json.JSONObject opts = call.getData();
        getActivity().runOnUiThread(() -> new StillCapture(getActivity(), opts, (out) -> {
            try { call.resolve(JSObject.fromJSONObject(out)); } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
        }).show());
    }

    /**
     * English (Latin) words in a picture the page already has (JPEG, base64), read with Google's ML Kit text
     * reader from Play services, on the phone (nothing leaves it). Resolves { lines: [{ text, conf, x, y, w, h }] } in the
     * picture's own pixels, the same as captureStill's lines.
     */
    @PluginMethod
    public void readText(PluginCall call) {
        final String b64 = call.getString("jpeg", "");
        new Thread(() -> {
            android.graphics.Bitmap bmp = null;
            com.google.mlkit.vision.text.TextRecognizer rec = null;
            try {
                String data = b64.startsWith("data:") ? b64.substring(b64.indexOf(',') + 1) : b64;
                byte[] jpg = android.util.Base64.decode(data, android.util.Base64.DEFAULT);
                bmp = android.graphics.BitmapFactory.decodeByteArray(jpg, 0, jpg.length);
                if (bmp == null) { call.reject("bad picture"); return; }
                rec = textReader();
                com.google.mlkit.vision.text.Text text = com.google.android.gms.tasks.Tasks.await(rec.process(com.google.mlkit.vision.common.InputImage.fromBitmap(bmp, 0)));
                com.getcapacitor.JSArray lines = new com.getcapacitor.JSArray();
                for (com.google.mlkit.vision.text.Text.TextBlock bl : text.getTextBlocks()) for (com.google.mlkit.vision.text.Text.Line ln : bl.getLines()) {
                    android.graphics.Rect r = ln.getBoundingBox(); if (r == null) continue;
                    JSObject o = new JSObject();
                    o.put("text", ln.getText());
                    o.put("conf", Math.round(ln.getConfidence() * 100));
                    o.put("x", r.left); o.put("y", r.top); o.put("w", r.width()); o.put("h", r.height());
                    lines.put(o);
                }
                JSObject out = new JSObject();
                out.put("lines", lines);
                call.resolve(out);
            } catch (Throwable e) {
                // not downloaded yet: ask for it again (it arrives in the background) and say so
                if (notReady(e)) { prefetch(textReader()); call.reject("ocr_not_ready", "ocr_not_ready"); }
                else call.reject(String.valueOf(e.getMessage()));
            } finally {
                if (rec != null) rec.close();
                if (bmp != null) bmp.recycle();
            }
        }, "fl-read").start();
    }

    /** The installed build number (Android versionCode) and whether this app may install updates. */
    @PluginMethod
    public void appBuild(PluginCall call) {
        JSObject o = new JSObject();
        long vc = 0; String vn = "";
        try {
            PackageInfo pi = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            vc = Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : (long) pi.versionCode;
            vn = pi.versionName;
        } catch (Exception e) { /* keep 0 */ }
        o.put("build", vc);
        o.put("versionName", vn);
        o.put("canInstall", canInstall());
        call.resolve(o);
    }

    /** Open Android's "allow installing apps from FaceLedger" screen (one-time, remembered). */
    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) { call.reject("no_settings"); }
    }

    /** Download the APK at {url} and feed it straight into Android's installer, with progress events. */
    @PluginMethod
    public void installUpdate(final PluginCall call) {
        final String url = call.getString("url", "");
        if (url == null || !url.startsWith("https://")) { call.reject("bad_url"); return; }
        if (!canInstall()) { call.reject("need_permission"); return; }
        new Thread(() -> {
            PackageInstaller.Session session = null;
            try {
                emitUpdate("downloading", 0, null);
                HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
                conn.setConnectTimeout(20000);
                conn.setReadTimeout(40000);
                conn.setInstanceFollowRedirects(true);
                int code = conn.getResponseCode();
                if (code != 200) { emitUpdate("failed", 0, "http_" + code); call.reject("http_" + code); return; }
                long total = conn.getContentLengthLong();
                PackageInstaller installer = getContext().getPackageManager().getPackageInstaller();
                PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                if (total > 0) params.setSize(total);
                // only ever an update of THIS app: an APK of another app (e.g. the offline FaceLedger) is refused by Android
                params.setAppPackageName(getContext().getPackageName());
                int sessionId = installer.createSession(params);
                session = installer.openSession(sessionId);
                byte[] buf = new byte[65536];
                long written = 0; int lastPct = -1, n;
                try (InputStream in = conn.getInputStream(); OutputStream out = session.openWrite("fl", 0, total > 0 ? total : -1)) {
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        written += n;
                        if (total > 0) {
                            int pct = (int) (written * 100L / total);
                            if (pct != lastPct) { lastPct = pct; emitUpdate("downloading", pct, null); }
                        }
                    }
                    session.fsync(out);
                }
                conn.disconnect();
                emitUpdate("installing", 100, null);
                Intent intent = new Intent(getContext(), UpdateReceiver.class);
                int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                PendingIntent pi = PendingIntent.getBroadcast(getContext(), sessionId, intent, flags);
                session.commit(pi.getIntentSender());
                session.close();
                call.resolve();
            } catch (Exception e) {
                if (session != null) { try { session.abandon(); } catch (Exception x) { /* ignore */ } }
                emitUpdate("failed", 0, e.getMessage());
                call.reject("install_failed", e);
            }
        }).start();
    }

    private void emitUpdate(String state, int pct, String message) {
        JSObject o = new JSObject();
        o.put("state", state);
        o.put("pct", pct);
        if (message != null) o.put("message", message);
        notifyListeners("update", o, true);
    }

    /** Called by UpdateReceiver with the install result. */
    static void onInstallResult(String state, String message) {
        if (instance == null) return;
        JSObject o = new JSObject();
        o.put("state", state);
        if (message != null) o.put("message", message);
        instance.notifyListeners("update", o, true);
    }

    // ---------- voice input: Android's own speech recogniser, Bangla (bn-BD), free ----------

    private Intent speechIntent(String lang, String prompt) {
        Intent i = new Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, lang);
        i.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang);
        i.putExtra(android.speech.RecognizerIntent.EXTRA_MAX_RESULTS, 5);
        i.putExtra(android.speech.RecognizerIntent.EXTRA_PREFER_OFFLINE, true); // on the phone when its Bangla voice pack is there
        if (prompt != null && !prompt.isEmpty()) i.putExtra(android.speech.RecognizerIntent.EXTRA_PROMPT, prompt);
        return i;
    }

    /** Whether this phone can turn speech into text ({available}); the 🎤 buttons are hidden when it can't. */
    @PluginMethod
    public void speechAvailable(PluginCall call) {
        JSObject o = new JSObject();
        boolean ok = false;
        try { ok = speechIntent("bn-BD", null).resolveActivity(getContext().getPackageManager()) != null; } catch (Throwable ignored) { }
        o.put("available", ok);
        call.resolve(o);
    }

    // ---------- b083: ভয়েস নোট (see VoiceNoteService) ----------

    /** The microphone permission: {state: granted | denied | prompt}; request:true asks Android (once). */
    @PluginMethod
    public void vnMic(PluginCall call) {
        PermissionState st = getPermissionState("microphone");
        if (st == PermissionState.GRANTED) { JSObject o = new JSObject(); o.put("state", "granted"); call.resolve(o); return; }
        if (call.getBoolean("request", false)) { requestPermissionForAlias("microphone", call, "vnMicResult"); return; }
        JSObject o = new JSObject(); o.put("state", st == PermissionState.DENIED ? "denied" : "prompt"); call.resolve(o);
    }
    @PermissionCallback
    private void vnMicResult(PluginCall call) {
        JSObject o = new JSObject(); o.put("state", getPermissionState("microphone") == PermissionState.GRANTED ? "granted" : "denied"); call.resolve(o);
    }

    /** Start recording note {id} in the foreground service; {text, stop, paused}: the notification's words. */
    @PluginMethod
    public void vnStart(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) { call.reject("mic_denied", "mic_denied"); return; }
        if (VoiceNoteService.live != null) { call.reject("busy", "busy"); return; }
        Context c = getContext();
        VoiceNoteService.prefs(c).edit().remove("error").apply();
        Intent i = new Intent(c, VoiceNoteService.class).setAction(VoiceNoteService.ACTION_START)
                .putExtra("id", call.getString("id", "")).putExtra("text", call.getString("text", "FaceLedger রেকর্ড করছে"))
                .putExtra("stop", call.getString("stop", "থামান")).putExtra("paused", call.getString("paused", "রেকর্ড থামানো আছে"));
        try { ContextCompat.startForegroundService(c, i); } catch (Exception e) { call.reject("start_failed: " + e.getMessage(), "start_failed"); return; }
        // the service starts on the main thread: answer once it records (or failed)
        final long t0 = System.currentTimeMillis();
        final android.os.Handler hh = new android.os.Handler(android.os.Looper.getMainLooper());
        hh.post(new Runnable() {
            @Override public void run() {
                if (VoiceNoteService.live != null) { call.resolve(vnState()); return; }
                String e = VoiceNoteService.prefs(c).getString("error", null);
                if (e != null || System.currentTimeMillis() - t0 > 4000) { call.reject(e != null ? e : "start_timeout", "start_failed"); return; }
                hh.postDelayed(this, 50);
            }
        });
    }
    @PluginMethod public void vnPause(PluginCall call) { VoiceNoteService s = VoiceNoteService.live; if (s != null) s.pause(); call.resolve(vnState()); }
    @PluginMethod public void vnResume(PluginCall call) { VoiceNoteService s = VoiceNoteService.live; if (s != null) s.resume(); call.resolve(vnState()); }
    /** Stop: {discard} throws it away. Answers {id, ms} (ms 0 = nothing kept). */
    @PluginMethod
    public void vnStop(PluginCall call) {
        VoiceNoteService s = VoiceNoteService.live;
        JSObject o = new JSObject();
        if (s == null) { o.put("id", ""); o.put("ms", 0); call.resolve(o); return; }
        String vid = s.id();
        long ms = s.finish(call.getBoolean("discard", false), "stop");
        o.put("id", vid); o.put("ms", ms); call.resolve(o);
    }
    /** {state: idle | rec | paused, id, ms, amp (0..1), canPause, call, done: {id, ms, reason} | null} */
    @PluginMethod public void vnStatus(PluginCall call) { call.resolve(vnState()); }
    private JSObject vnState() {
        JSObject o = new JSObject();
        VoiceNoteService s = VoiceNoteService.live;
        o.put("state", s == null ? "idle" : s.paused() ? "paused" : "rec");
        o.put("id", s == null ? "" : s.id());
        o.put("ms", s == null ? 0 : s.ms());
        o.put("amp", s == null ? 0 : Math.min(1.0, s.amp() / 20000.0));
        o.put("canPause", Build.VERSION.SDK_INT >= 24);
        o.put("call", s != null && s.pausedByCall());
        SharedPreferences p = VoiceNoteService.prefs(getContext());
        String did = p.getString("done_id", null);
        if (did != null) { JSObject d = new JSObject(); d.put("id", did); d.put("ms", p.getLong("done_ms", 0)); d.put("reason", p.getString("done_reason", "")); o.put("done", d); }
        String e = p.getString("error", null); if (e != null) o.put("error", e);
        return o;
    }
    /** The page made its note for the finished recording {id}. */
    @PluginMethod
    public void vnAck(PluginCall call) {
        SharedPreferences p = VoiceNoteService.prefs(getContext());
        if (call.getString("id", "").equals(p.getString("done_id", ""))) p.edit().remove("done_id").remove("done_ms").remove("done_reason").apply();
        call.resolve();
    }
    void voiceNoteDone(String vid, long ms, String reason) {
        JSObject o = new JSObject(); o.put("id", vid); o.put("ms", ms); o.put("reason", reason);
        notifyListeners("voiceNote", o, true);
    }
    /** One note's audio, for playing and for the phone file backup: {base64} ('' when there is none). */
    @PluginMethod
    public void vnRead(PluginCall call) {
        File f = VoiceNoteService.fileOf(getContext(), call.getString("id", ""));
        JSObject o = new JSObject();
        if (!f.exists()) { o.put("base64", ""); call.resolve(o); return; }
        try (InputStream in = new java.io.FileInputStream(f)) {
            java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream((int) f.length());
            byte[] buf = new byte[65536]; int n;
            while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
            o.put("base64", Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP));
            call.resolve(o);
        } catch (Exception e) { call.reject("read_failed"); }
    }
    /** Put a note's audio back (restoring the phone file backup). */
    @PluginMethod
    public void vnWrite(PluginCall call) {
        File f = VoiceNoteService.fileOf(getContext(), call.getString("id", ""));
        try (OutputStream out = new FileOutputStream(f)) { out.write(Base64.decode(call.getString("base64", ""), Base64.DEFAULT)); call.resolve(); }
        catch (Exception e) { call.reject("write_failed"); }
    }
    @PluginMethod
    public void vnDelete(PluginCall call) { File f = VoiceNoteService.fileOf(getContext(), call.getString("id", "")); if (f.exists()) f.delete(); call.resolve(); }
    /** All the voice-note audio on this phone: {bytes, count}. */
    @PluginMethod
    public void vnSize(PluginCall call) {
        long b = 0; int n = 0;
        File[] fs = VoiceNoteService.dir(getContext()).listFiles();
        if (fs != null) for (File f : fs) { b += f.length(); n++; }
        JSObject o = new JSObject(); o.put("bytes", b); o.put("count", n); call.resolve(o);
    }

    /** b081: the media volume (voice notes play through it, even on silent): {cur, max}. */
    @PluginMethod
    public void mediaVolume(PluginCall call) {
        JSObject o = new JSObject();
        try {
            android.media.AudioManager am = (android.media.AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            o.put("cur", am.getStreamVolume(android.media.AudioManager.STREAM_MUSIC));
            o.put("max", am.getStreamMaxVolume(android.media.AudioManager.STREAM_MUSIC));
        } catch (Throwable e) { o.put("cur", -1); o.put("max", -1); }
        call.resolve(o);
    }

    /** Listens once; resolves {texts: [best first]} or {cancelled: true}. */
    @PluginMethod
    public void listen(PluginCall call) {
        try { startActivityForResult(call, speechIntent(call.getString("lang", "bn-BD"), call.getString("prompt", "")), "speechHeard"); }
        catch (Throwable e) { call.reject("speech_unavailable", "speech_unavailable"); }
    }

    @ActivityCallback
    private void speechHeard(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject o = new JSObject();
        Intent data = result.getData();
        java.util.ArrayList<String> texts = data == null ? null : data.getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS);
        if (result.getResultCode() != android.app.Activity.RESULT_OK || texts == null || texts.isEmpty()) { o.put("cancelled", true); call.resolve(o); return; }
        com.getcapacitor.JSArray a = new com.getcapacitor.JSArray();
        for (String x : texts) a.put(x);
        o.put("texts", a);
        call.resolve(o);
    }

    // ---------- automatic backup to a folder the owner picks once (Android's own folder picker) ----------

    /**
     * b090: "ফোনবুক" — Android's own contact picker for one phone number (ACTION_PICK: the picker hands back just the
     * chosen row, so no contacts permission is needed). Resolves {name, phone}, or {} if cancelled / no picker.
     */
    @PluginMethod
    public void pickContact(PluginCall call) {
        try {
            Intent i = new Intent(Intent.ACTION_PICK, android.provider.ContactsContract.CommonDataKinds.Phone.CONTENT_URI);
            startActivityForResult(call, i, "contactPicked");
        } catch (Exception e) {
            call.resolve(new JSObject());
        }
    }

    @ActivityCallback
    private void contactPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject out = new JSObject();
        Intent data = result.getData();
        if (result.getResultCode() == android.app.Activity.RESULT_OK && data != null && data.getData() != null) {
            String[] cols = { android.provider.ContactsContract.CommonDataKinds.Phone.NUMBER,
                    android.provider.ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME };
            try (android.database.Cursor c = getContext().getContentResolver().query(data.getData(), cols, null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    out.put("phone", c.getString(0) == null ? "" : c.getString(0));
                    out.put("name", c.getString(1) == null ? "" : c.getString(1));
                }
            } catch (Exception e) { /* nothing picked */ }
        }
        call.resolve(out);
    }

    /** Opens Android's folder picker; resolves {uri, name}, or {} if the owner cancelled. */
    @PluginMethod
    public void backupPickFolder(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        startActivityForResult(call, i, "backupFolderPicked");
    }

    @ActivityCallback
    private void backupFolderPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != android.app.Activity.RESULT_OK || data == null || data.getData() == null) {
            call.resolve(new JSObject());
            return;
        }
        Uri tree = data.getData();
        try {
            getContext().getContentResolver().takePersistableUriPermission(tree,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        } catch (Exception e) {
            call.reject("This folder cannot be used for backups. Please choose another one.");
            return;
        }
        DocumentFile dir = DocumentFile.fromTreeUri(getContext(), tree);
        JSObject o = new JSObject();
        o.put("uri", tree.toString());
        o.put("name", dir != null && dir.getName() != null ? dir.getName() : "FaceLedger");
        call.resolve(o);
    }

    /** Is the chosen folder still there and writable (permission kept)? */
    @PluginMethod
    public void backupFolderOk(PluginCall call) {
        JSObject o = new JSObject();
        o.put("ok", folder(call.getString("uri")) != null);
        call.resolve(o);
    }

    private DocumentFile folder(String uri) {
        if (uri == null) return null;
        try {
            Uri u = Uri.parse(uri);
            boolean held = false;
            for (android.content.UriPermission p : getContext().getContentResolver().getPersistedUriPermissions()) {
                if (p.getUri().equals(u) && p.isWritePermission()) held = true;
            }
            DocumentFile d = DocumentFile.fromTreeUri(getContext(), u);
            return held && d != null && d.exists() && d.canWrite() ? d : null;
        } catch (Exception e) {
            return null;
        }
    }

    /** Write {name} = base64 into the folder (replacing the previous copy safely), check it, keep the newest
     *  {keep} files whose names match {pattern} (the dated files of older builds; 0 = remove them). Resolves {size}. */
    @PluginMethod
    public void backupWrite(PluginCall call) {
        final String uri = call.getString("uri"), name = call.getString("name"), b64 = call.getString("base64");
        final String pattern = call.getString("pattern", "^FaceLedger-auto-\\d{4}-\\d{2}-\\d{2}\\.db$");
        final int keep = call.getInt("keep", 30);
        if (uri == null || name == null || b64 == null) { call.reject("missing data"); return; }
        new Thread(() -> {
            try {
                DocumentFile dir = folder(uri);
                if (dir == null) { call.reject("folder_lost"); return; }
                byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
                // Write the new copy beside the old one first, check it, and only then swap it in — so a
                // crash or a full disk half-way never damages the one good backup.
                final String tmpName = name + ".new";
                DocumentFile f = null;
                DocumentFile tmp = dir.findFile(tmpName);
                if (tmp != null) tmp.delete();
                tmp = dir.createFile("application/octet-stream", tmpName);
                boolean swapped = false;
                if (tmp != null) {
                    try {
                        try (OutputStream os = getContext().getContentResolver().openOutputStream(tmp.getUri(), "wt")) {
                            if (os == null) throw new java.io.IOException("cannot write");
                            os.write(bytes);
                        }
                        if (DocumentFile.fromSingleUri(getContext(), tmp.getUri()).length() == bytes.length) {
                            DocumentFile old = dir.findFile(name);
                            if (old != null) old.delete();
                            if (tmp.renameTo(name) && dir.findFile(name) != null) { f = dir.findFile(name); swapped = true; }
                        }
                    } catch (Exception ignore) { /* fall through to the direct write */ }
                }
                if (!swapped) {
                    // this folder cannot rename (some cloud folders): write the file directly
                    DocumentFile left = dir.findFile(tmpName);
                    if (left != null) left.delete();
                    f = dir.findFile(name);
                    if (f == null) f = dir.createFile("application/octet-stream", name);
                    if (f == null) { call.reject("Could not create the backup file in this folder."); return; }
                    try (OutputStream os = getContext().getContentResolver().openOutputStream(f.getUri(), "wt")) {
                        if (os == null) throw new java.io.IOException("cannot write");
                        os.write(bytes);
                    }
                }
                long len = DocumentFile.fromSingleUri(getContext(), f.getUri()).length();
                if (len != bytes.length) { call.reject("The backup file did not verify (" + len + " of " + bytes.length + " bytes)."); return; }
                // dated backups from older builds: keep the newest {keep} only
                List<String> autos = new ArrayList<>();
                for (DocumentFile x : dir.listFiles()) if (x.isFile() && x.getName() != null && x.getName().matches(pattern)) autos.add(x.getName());
                Collections.sort(autos, Collections.reverseOrder());
                for (int i = keep; i < autos.size(); i++) {
                    DocumentFile old = dir.findFile(autos.get(i));
                    if (old != null) old.delete();
                }
                JSObject o = new JSObject();
                o.put("size", bytes.length);
                o.put("name", f.getName());
                call.resolve(o);
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        }, "fl-backup").start();
    }

    @PluginMethod
    public void keepRunning(PluginCall call) {
        Context c = getContext();
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        keepScreenOn(on); // b102: the screen stays on only while camera watching is on
        SharedPreferences.Editor e = FLWatchService.prefs(c).edit().putBoolean("watch", on);
        for (String k : new String[]{"title", "text", "resumeTitle", "resumeText", "chWatch", "chAlert"}) {
            String v = call.getString(k);
            if (v != null) e.putString(k, v);
        }
        e.apply();
        Intent svc = new Intent(c, FLWatchService.class);
        if (on) {
            svc.putExtra("camera", Boolean.TRUE.equals(call.getBoolean("camera", false)));
            try {
                ContextCompat.startForegroundService(c, svc);
            } catch (Exception ex) {
                call.reject(String.valueOf(ex.getMessage()));
                return;
            }
        } else {
            c.stopService(svc);
        }
        call.resolve();
    }

    @PluginMethod
    public void status(PluginCall call) {
        Context c = getContext();
        JSObject o = new JSObject();
        o.put("notifications", NotificationManagerCompat.from(c).areNotificationsEnabled());
        PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
        o.put("battery", Build.VERSION.SDK_INT < 23 || pm.isIgnoringBatteryOptimizations(c.getPackageName()));
        o.put("reopen", false); // (b096: the app no longer draws over other apps; a notification asks instead)
        o.put("running", FLWatchService.running);
        o.put("maker", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER.toLowerCase());
        o.put("sdk", Build.VERSION.SDK_INT);
        call.resolve(o);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        String what = call.getString("what", "app");
        Context c = getContext();
        String pkg = c.getPackageName();
        try {
            if ("notifications".equals(what)) {
                if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
                    requestPermissionForAlias("notifications", call, "notificationsResult");
                    return;
                }
                Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg);
                getActivity().startActivity(i);
            } else if ("battery".equals(what) && Build.VERSION.SDK_INT >= 23) {
                // b096: no direct "ignore optimisation" dialog (and no permission for it): the maker's own battery
                // screen for this app where there is one (Xiaomi), otherwise Android's battery-optimisation list
                if (!openMakerBattery(pkg)) {
                    Intent i = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    if (i.resolveActivity(c.getPackageManager()) != null) getActivity().startActivity(i); else openAppDetails(pkg);
                }
            } else if ("exact".equals(what) && Build.VERSION.SDK_INT >= 31) {
                // b093: Android 12+ "Alarms & reminders" — the reminder at the exact minute
                getActivity().startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + pkg)));
            } else if ("autostart".equals(what)) {
                if (!openMakerAutostart()) openAppDetails(pkg);
            } else {
                openAppDetails(pkg);
            }
            call.resolve();
        } catch (Exception e) {
            try { openAppDetails(pkg); call.resolve(); } catch (Exception e2) { call.reject(String.valueOf(e2.getMessage())); }
        }
    }

    @PermissionCallback
    private void notificationsResult(PluginCall call) { call.resolve(); }

    private void openAppDetails(String pkg) {
        getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg)));
    }

    /** b096: the maker's own per-app battery screen (Xiaomi / Redmi / POCO: "Battery saver → No restrictions"). */
    private boolean openMakerBattery(String pkg) {
        String m = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER.toLowerCase();
        if (!(m.contains("xiaomi") || m.contains("redmi") || m.contains("poco"))) return false;
        String label = "FaceLedger";
        try { label = String.valueOf(getContext().getPackageManager().getApplicationLabel(getContext().getApplicationInfo())); } catch (Exception ignored) { /* */ }
        Intent i = new Intent().setComponent(new ComponentName("com.miui.powerkeeper", "com.miui.powerkeeper.ui.HiddenAppsConfigActivity"))
                .putExtra("package_name", pkg).putExtra("package_label", label).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (i.resolveActivity(getContext().getPackageManager()) == null) return false;
        try { getContext().startActivity(i); return true; } catch (Exception e) { return false; }
    }

    /** The "auto-start" / "background" screens phone makers add on top of Android. */
    private boolean openMakerAutostart() {
        String[][] screens = {
                {"com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"},     // Xiaomi, Redmi, POCO
                {"com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"}, // Oppo, Realme
                {"com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"},
                {"com.oplus.safecenter", "com.oplus.safecenter.permission.startup.StartupAppListActivity"},
                {"com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"},
                {"com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"}, // Vivo, iQOO
                {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"},
                {"com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"}, // Huawei, Honor
                {"com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
                {"com.transsion.phonemaster", "com.cyin.himgr.autostart.AutoStartActivity"},                    // Tecno, Infinix, itel
                {"com.samsung.android.lool", "com.samsung.android.sm.battery.ui.BatteryActivity"},               // Samsung
                {"com.asus.mobilemanager", "com.asus.mobilemanager.autostart.AutoStartActivity"},
        };
        for (String[] s : screens) {
            Intent i = new Intent().setComponent(new ComponentName(s[0], s[1])).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (i.resolveActivity(getContext().getPackageManager()) != null) {
                try { getContext().startActivity(i); return true; } catch (Exception ignored) { /* try the next */ }
            }
        }
        return false;
    }

    /** WhatsApp (https://wa.me/...) and SMS (sms:...) links: the page cannot open them inside the app. */
    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url", "");
        if (!(url.startsWith("https://wa.me/") || url.startsWith("sms:") || url.startsWith("smsto:") || url.startsWith("tel:"))) { call.reject("bad_url"); return; }
        try {
            // b093: smsto: opens the phone's own Messages with the text written in (the app has no SEND_SMS permission)
            if (url.startsWith("smsto:")) {
                int q = url.indexOf("?body=");
                Intent sm = new Intent(Intent.ACTION_SENDTO, android.net.Uri.parse(q < 0 ? url : url.substring(0, q))).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                if (q >= 0) sm.putExtra("sms_body", android.net.Uri.decode(url.substring(q + 6)));
                getContext().startActivity(sm);
                call.resolve(); return;
            }
            // tel: opens the dialer with the number typed in; the app never places a call itself (it has no CALL_PHONE permission)
            Intent i = new Intent(url.startsWith("tel:") ? Intent.ACTION_DIAL : Intent.ACTION_VIEW, android.net.Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) { call.reject("no_app"); }
    }

    @PluginMethod
    public void notify(PluginCall call) {
        Context c = getContext();
        FLWatchService.channels(c);
        if (!NotificationManagerCompat.from(c).areNotificationsEnabled()) { call.resolve(); return; }
        String id = call.getString("customerId");
        int nid = 5000 + Math.abs((id == null ? "new" : id).hashCode() % 4000);
        Notification n = new NotificationCompat.Builder(c, FLWatchService.CH_ALERT)
                .setSmallIcon(R.drawable.ic_stat_watch)
                .setContentTitle(call.getString("title", "FaceLedger"))
                .setContentText(call.getString("body", ""))
                .setStyle(new NotificationCompat.BigTextStyle().bigText(call.getString("body", "")))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setAutoCancel(true)
                .setDefaults(Boolean.TRUE.equals(call.getBoolean("urgent", false)) ? NotificationCompat.DEFAULT_ALL : NotificationCompat.DEFAULT_SOUND | NotificationCompat.DEFAULT_LIGHTS)
                .setContentIntent(FLWatchService.openApp(c, id == null ? "" : id, nid))
                .build();
        try { NotificationManagerCompat.from(c).notify(nid, n); } catch (SecurityException ignored) { /* permission removed */ }
        call.resolve();
    }

    @PluginMethod
    public void share(PluginCall call) {
        String name = call.getString("name", "faceledger-file");
        String b64 = call.getString("base64");
        String mime = call.getString("mime", "application/octet-stream");
        if (b64 == null) { call.reject("no file"); return; }
        try {
            File dir = new File(getContext().getCacheDir(), "share");
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) //noinspection ResultOfMethodCallIgnored
                f.delete();
            String safe = name.replaceAll("[\\\\/:*?\"<>|]", "_");
            File out = new File(dir, safe);
            try (FileOutputStream os = new FileOutputStream(out)) {
                os.write(Base64.decode(b64, Base64.DEFAULT));
            }
            Context ctx = getContext();
            Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", out);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(mime);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.putExtra(Intent.EXTRA_SUBJECT, safe);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, safe);
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);
            JSObject r = new JSObject();
            r.put("name", safe);
            call.resolve(r);
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void print(final PluginCall call) {
        final String html = call.getString("html", "");
        final String name = call.getString("name", "FaceLedger");
        getActivity().runOnUiThread(() -> {
            try {
                WebView wv = new WebView(getActivity());
                wv.getSettings().setJavaScriptEnabled(false);
                wv.setWebViewClient(new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView view, String url) {
                        PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                        PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(name);
                        pm.print(name, adapter, new PrintAttributes.Builder().build());
                        call.resolve();
                    }
                });
                printView = wv;
                wv.loadDataWithBaseURL("https://localhost/", html, "text/html", "UTF-8", null);
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    // ================= b117: Share → FaceLedger; the system photo picker =================

    /** The last item shared into the app, kept (in memory only) until the page takes it. */
    private static JSObject pendingShared = null;
    static synchronized void sharedText(String text) {
        JSObject o = new JSObject(); o.put("kind", "text"); o.put("text", text.length() > 2000 ? text.substring(0, 2000) : text);
        giveShared(o);
    }
    static synchronized void sharedImage(String dataUrl) {
        JSObject o = new JSObject(); o.put("kind", "image"); o.put("dataUrl", dataUrl);
        giveShared(o);
    }
    private static void giveShared(JSObject o) {
        pendingShared = o;
        if (instance != null) instance.notifyListeners("shared", new JSObject(), true); // (the page then asks with takeShared)
    }
    @PluginMethod
    public void takeShared(PluginCall call) {
        JSObject o;
        synchronized (FLDevicePlugin.class) { o = pendingShared; pendingShared = null; }
        call.resolve(o == null ? new JSObject() : o);
    }

    /** A picture from the phone as a JPEG data URL (quality 90), its long side at most maxSide; null if unreadable. */
    static String imageDataUrl(Context ctx, Uri uri, int maxSide) {
        try {
            android.graphics.Bitmap bmp;
            if (Build.VERSION.SDK_INT >= 28) {
                android.graphics.ImageDecoder.Source src = android.graphics.ImageDecoder.createSource(ctx.getContentResolver(), uri);
                bmp = android.graphics.ImageDecoder.decodeBitmap(src, (dec, info, s2) -> {
                    int w = info.getSize().getWidth(), h = info.getSize().getHeight(), m = Math.max(w, h);
                    if (m > maxSide) { float k = maxSide / (float) m; dec.setTargetSize(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))); }
                    dec.setAllocator(android.graphics.ImageDecoder.ALLOCATOR_SOFTWARE);
                });
            } else {
                android.graphics.BitmapFactory.Options o = new android.graphics.BitmapFactory.Options(); o.inJustDecodeBounds = true;
                try (InputStream in = ctx.getContentResolver().openInputStream(uri)) { android.graphics.BitmapFactory.decodeStream(in, null, o); }
                int m = Math.max(o.outWidth, o.outHeight), sample = 1;
                while (m / (sample * 2) >= maxSide) sample *= 2;
                android.graphics.BitmapFactory.Options o2 = new android.graphics.BitmapFactory.Options(); o2.inSampleSize = sample;
                try (InputStream in = ctx.getContentResolver().openInputStream(uri)) { bmp = android.graphics.BitmapFactory.decodeStream(in, null, o2); }
                if (bmp == null) return null;
                int bm = Math.max(bmp.getWidth(), bmp.getHeight());
                if (bm > maxSide) { float k = maxSide / (float) bm; bmp = android.graphics.Bitmap.createScaledBitmap(bmp, Math.round(bmp.getWidth() * k), Math.round(bmp.getHeight() * k), true); }
            }
            if (bmp == null) return null;
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
            bmp.compress(android.graphics.Bitmap.CompressFormat.JPEG, 90, out);
            return "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        } catch (Throwable e) {
            return null;
        }
    }

    /** b117: one picture from the system photo picker (no permission; androidx backports it, else GET_CONTENT) → {dataUrl} or {}. */
    @PluginMethod
    public void pickImage(PluginCall call) {
        Intent i = null;
        try {
            i = new androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia().createIntent(getContext(),
                    new androidx.activity.result.PickVisualMediaRequest.Builder()
                            .setMediaType(androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia.ImageOnly.INSTANCE).build());
            if (i.resolveActivity(getContext().getPackageManager()) == null) i = null;
        } catch (Throwable e) { i = null; }
        if (i == null) { i = new Intent(Intent.ACTION_GET_CONTENT); i.setType("image/*"); i.addCategory(Intent.CATEGORY_OPENABLE); }
        try { startActivityForResult(call, i, "imagePicked"); } catch (Exception e) { call.resolve(new JSObject()); }
    }

    @ActivityCallback
    private void imagePicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) { call.resolve(new JSObject()); return; }
        final Uri u = data.getData();
        final Context ctx = getContext().getApplicationContext();
        new Thread(() -> {
            String d = imageDataUrl(ctx, u, 1600);
            JSObject o = new JSObject(); if (d != null) o.put("dataUrl", d);
            call.resolve(o);
        }).start();
    }

    // ================= b037: night summary, share a picture =================

    private static String pendingScreen = null;
    /** Opened from the night summary: go to Close the day (now, or when the page asks). */
    static void openScreen(String screen) {
        pendingScreen = screen;
        if (instance == null) return;
        JSObject o = new JSObject(); o.put("screen", screen);
        instance.notifyListeners("openScreen", o, true);
    }
    @PluginMethod
    public void takePendingOpen(PluginCall call) {
        JSObject o = new JSObject(); o.put("screen", pendingScreen == null ? "" : pendingScreen);
        pendingScreen = null;
        call.resolve(o);
    }

    /** The day's numbers for tonight's notification (kept here so it works with the app closed). */
    @PluginMethod
    public void daySummary(PluginCall call) {
        SharedPreferences.Editor e = DaySummary.prefs(getContext()).edit();
        e.putString("day", call.getString("day", ""));
        e.putLong("sales", call.getLong("sales", 0L) == null ? 0 : call.getLong("sales", 0L));
        e.putString("title", call.getString("title", "Today's hisab"));
        e.putString("body", call.getString("body", ""));
        e.putString("open", call.getString("open", ""));
        e.putString("channel", call.getString("channel", "Daily summary"));
        try { JSONArray l = call.getArray("lines"); e.putString("lines", l == null ? "[]" : l.toString()); } catch (Exception ex) { e.putString("lines", "[]"); }
        e.apply();
        call.resolve();
    }
    @PluginMethod
    public void scheduleSummary(PluginCall call) {
        Context c = getContext();
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", true));
        DaySummary.prefs(c).edit().putBoolean("on", on).putInt("hour", call.getInt("hour", 22)).putInt("minute", call.getInt("minute", 0))
                .putString("channel", call.getString("channel", "Daily summary")).apply();
        DaySummary.channel(c, call.getString("channel", "Daily summary"));
        DaySummary.schedule(c);
        // Android 13+: notifications need the owner's yes once
        // only when the owner saves the setting (not at every start): Android 13+ asks once for notifications
        boolean ask = Boolean.TRUE.equals(call.getBoolean("ask", false));
        if (on && ask && Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) { requestPermissionForAlias("notifications", call, "afterNotifyPerm"); return; }
        call.resolve();
    }
    @PermissionCallback
    private void afterNotifyPerm(PluginCall call) { call.resolve(); }

    // ================= b093: বাকির রিমাইন্ডার =================

    /** The page's plan (texts already in the shop's language): kept and scheduled. */
    @PluginMethod
    public void remindPlan(PluginCall call) {
        Context c = getContext();
        BakiReminders.prefs(c).edit().putString("plan", call.getData().toString()).apply();
        BakiReminders.channel(c);
        BakiReminders.schedule(c);
        call.resolve(remindState(c));
    }
    private JSObject remindState(Context c) {
        JSObject o = new JSObject();
        o.put("notifications", NotificationManagerCompat.from(c).areNotificationsEnabled());
        o.put("exact", BakiReminders.canExact(c));
        PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
        o.put("battery", Build.VERSION.SDK_INT < 23 || pm.isIgnoringBatteryOptimizations(c.getPackageName()));
        o.put("maker", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER.toLowerCase());
        o.put("sdk", Build.VERSION.SDK_INT);
        try { o.put("scheduled", new JSONArray(BakiReminders.prefs(c).getString("scheduled", "[]")).length()); } catch (Exception e) { o.put("scheduled", 0); }
        return o;
    }
    @PluginMethod
    public void remindStatus(PluginCall call) { call.resolve(remindState(getContext())); }
    /** "পরীক্ষা": a reminder in 10 seconds. */
    @PluginMethod
    public void remindTest(PluginCall call) {
        BakiReminders.test(getContext(), call.getData());
        call.resolve(remindState(getContext()));
    }
    /** "পরে" pressed on a notification while the app was closed: [{id, to}] (then forgotten here). */
    @PluginMethod
    public void remindTakeLater(PluginCall call) {
        JSObject o = new JSObject();
        o.put("list", BakiReminders.takeLater(getContext()));
        BakiReminders.clearLater(getContext());
        call.resolve(o);
    }
    /** Android 13+: ask once for notifications (when the owner turns the reminders on or tests them). */
    @PluginMethod
    public void remindAsk(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) { requestPermissionForAlias("notifications", call, "afterRemindPerm"); return; }
        call.resolve(remindState(getContext()));
    }
    @PermissionCallback
    private void afterRemindPerm(PluginCall call) { call.resolve(remindState(getContext())); }

    /** A khata picture: straight to WhatsApp (to that customer's number when known), else Android's share sheet. */
    @PluginMethod
    public void shareImage(PluginCall call) {
        String b64 = call.getString("base64");
        if (b64 == null) { call.reject("no image"); return; }
        try {
            Context ctx = getContext();
            File dir = new File(ctx.getCacheDir(), "khata");
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
            cleanKhataImages(0);
            String name = call.getString("name", "khata.png").replaceAll("[\\\\/:*?\"<>|]", "_");
            File out = new File(dir, name);
            try (FileOutputStream os = new FileOutputStream(out)) { os.write(Base64.decode(b64, Base64.DEFAULT)); }
            Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", out);
            // b124: "সব পাতা" — more pictures in the same share (each khata page one picture)
            java.util.ArrayList<Uri> all = new java.util.ArrayList<>();
            all.add(uri);
            com.getcapacitor.JSArray more = call.getArray("more");
            if (more != null) for (int i = 0; i < more.length(); i++) {
                org.json.JSONObject m = more.optJSONObject(i);
                if (m == null) continue;
                String mb = m.optString("base64", "");
                if (mb.isEmpty()) continue;
                String mn = m.optString("name", "khata-" + (i + 2) + ".png").replaceAll("[\\\\/:*?\"<>|]", "_");
                File mo = new File(dir, mn);
                try (FileOutputStream os = new FileOutputStream(mo)) { os.write(Base64.decode(mb, Base64.DEFAULT)); }
                all.add(FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", mo));
            }
            Intent send = all.size() > 1
                ? new Intent(Intent.ACTION_SEND_MULTIPLE).setType("image/png").putParcelableArrayListExtra(Intent.EXTRA_STREAM, all).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                : new Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            String text = call.getString("text", ""); // b093: মনে করান — the message goes with the page picture
            if (text != null && !text.isEmpty()) send.putExtra(Intent.EXTRA_TEXT, text);
            boolean wa = Boolean.TRUE.equals(call.getBoolean("whatsapp", false));
            String phone = call.getString("phone", "");
            boolean sent = false;
            if (wa) for (String pkg : new String[] { "com.whatsapp", "com.whatsapp.w4b" }) {
                try {
                    Intent w = new Intent(send).setPackage(pkg);
                    if (phone != null && phone.matches("\\d{8,15}")) w.putExtra("jid", phone + "@s.whatsapp.net");
                    getActivity().startActivity(w); sent = true; break;
                } catch (Exception ignored) { /* not installed: try the next, then the share sheet */ }
            }
            if (!sent) {
                Intent chooser = Intent.createChooser(send, name);
                chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                getActivity().startActivity(chooser);
            }
            // the picture is only for this share: it is deleted from the cache shortly after
            new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> cleanKhataImages(0), 10 * 60 * 1000);
            JSObject r = new JSObject(); r.put("whatsapp", wa && sent); call.resolve(r);
        } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
    }
    private void cleanKhataImages(long olderThanMs) {
        try {
            File[] fs = new File(getContext().getCacheDir(), "khata").listFiles();
            if (fs == null) return;
            long now = System.currentTimeMillis();
            for (File f : fs) if (now - f.lastModified() >= olderThanMs) //noinspection ResultOfMethodCallIgnored
                f.delete();
        } catch (Exception ignored) { /* nothing to clean */ }
    }

    // ================= b071: FaceLedger ক্লাউড (online backup) + opt-in anonymous usage / crash data =================
    private static final java.util.concurrent.ExecutorService CLOUD_IO = java.util.concurrent.Executors.newSingleThreadExecutor();

    private static JSObject js(org.json.JSONObject o) { try { return JSObject.fromJSONObject(o); } catch (Exception e) { return new JSObject(); } }

    /** The page passes the shop's FaceLedger login on every check: { server, token, uid } (empty token = logged out). */
    private static void takeAccount(Context c, PluginCall call) {
        if (call.getData().has("token")) CloudBackup.setAccount(c, call.getString("server", ""), call.getString("token", ""), call.getString("uid", ""));
    }

    @PluginMethod
    public void cloudStatus(PluginCall call) {
        Context c = getContext();
        takeAccount(c, call);
        SharedPreferences p = CloudBackup.prefs(c);
        boolean in = CloudBackup.signedIn(c);
        JSObject o = new JSObject();
        o.put("configured", true);
        o.put("available", true);
        o.put("signedIn", in);
        o.put("uid", in ? CloudBackup.uid(c) : "");
        o.put("email", "");
        o.put("last", p.getLong("last", 0));
        o.put("lastBytes", p.getLong("lastBytes", 0));
        o.put("lastHash", p.getString("lastHash", ""));
        o.put("error", p.getString("error", ""));
        o.put("auto", p.getBoolean("auto", true));
        o.put("wifiOnly", p.getBoolean("wifiOnly", true));
        o.put("remembered", CloudBackup.keyGet(c) != null);
        call.resolve(o);
    }

    /** No separate sign-in any more: the FaceLedger login is the backup account (b077). Kept for older pages. */
    @PluginMethod
    public void cloudSignIn(PluginCall call) {
        Context c = getContext();
        takeAccount(c, call);
        JSObject o = new JSObject();
        if (!CloudBackup.signedIn(c)) o.put("error", "signin");
        else { o.put("uid", CloudBackup.uid(c)); o.put("email", ""); CloudBackup.schedule(c); }
        call.resolve(o);
    }

    @PluginMethod
    public void cloudSignOut(PluginCall call) {
        CloudBackup.setAccount(getContext(), "", "", "");
        call.resolve();
    }

    /** The derived backup key (base64), kept wrapped by Android Keystore ("remember on this phone"); empty = forget. */
    @PluginMethod
    public void cloudKeyPut(PluginCall call) {
        try { CloudBackup.keyPut(getContext(), call.getString("key", "")); call.resolve(); }
        catch (Exception e) { call.reject("Could not keep the key: " + e.getMessage()); }
    }

    @PluginMethod
    public void cloudKeyGet(PluginCall call) {
        JSObject o = new JSObject(); String k = CloudBackup.keyGet(getContext()); o.put("key", k == null ? "" : k); call.resolve(o);
    }

    @PluginMethod
    public void cloudStage(PluginCall call) {
        String json = call.getString("json", "");
        CLOUD_IO.execute(() -> {
            try { CloudBackup.stage(getContext(), new org.json.JSONObject(json)); call.resolve(); }
            catch (Exception e) { call.reject("Could not keep the backup: " + e.getMessage()); }
        });
    }

    @PluginMethod
    public void cloudUpload(PluginCall call) { CLOUD_IO.execute(() -> call.resolve(js(CloudBackup.uploadNow(getContext())))); }

    @PluginMethod
    public void cloudSchedule(PluginCall call) {
        CloudBackup.prefs(getContext()).edit().putBoolean("auto", !Boolean.FALSE.equals(call.getBoolean("auto", true)))
                .putBoolean("wifiOnly", !Boolean.FALSE.equals(call.getBoolean("wifiOnly", true))).apply();
        CloudBackup.schedule(getContext());
        call.resolve();
    }

    @PluginMethod
    public void cloudList(PluginCall call) {
        CLOUD_IO.execute(() -> {
            JSObject o = new JSObject();
            try { o.put("backups", CloudBackup.readyBackups(getContext())); }
            catch (Exception e) { o.put("error", CloudBackup.errorCode(getContext(), e)); o.put("message", String.valueOf(e.getMessage())); }
            call.resolve(o);
        });
    }

    @PluginMethod
    public void cloudDownload(PluginCall call) {
        String id = call.getString("id", "");
        CLOUD_IO.execute(() -> {
            try { call.resolve(js(CloudBackup.loadBackup(getContext(), id))); }
            catch (Exception e) {
                JSObject o = new JSObject();
                o.put("error", CloudBackup.errorCode(getContext(), e));
                o.put("message", String.valueOf(e.getMessage()));
                call.resolve(o);
            }
        });
    }

    @PluginMethod
    public void cloudDeleteAll(PluginCall call) {
        CLOUD_IO.execute(() -> {
            JSObject o = new JSObject();
            try { CloudBackup.deleteAll(getContext()); CloudBackup.staged(getContext()).delete(); o.put("ok", true); }
            catch (Exception e) { o.put("error", CloudBackup.errorCode(getContext(), e)); o.put("message", String.valueOf(e.getMessage())); }
            call.resolve(o);
        });
    }

    /** "Delete account" = every online backup of this shop + the remembered key (the login itself stays: it is the shop's account). */
    @PluginMethod
    public void cloudDeleteAccount(PluginCall call) {
        CLOUD_IO.execute(() -> {
            JSObject o = new JSObject();
            Context c = getContext();
            try {
                CloudBackup.deleteAll(c);
                CloudBackup.staged(c).delete();
                CloudBackup.keyPut(c, "");
                CloudBackup.prefs(c).edit().remove("last").remove("lastBytes").remove("lastHash").remove("error").apply(); // (the usage answer stays)
                o.put("ok", true);
            } catch (Exception e) { o.put("error", CloudBackup.errorCode(c, e)); o.put("message", String.valueOf(e.getMessage())); }
            call.resolve(o);
        });
    }

    // ---------- anonymous usage + crash data: OFF until the shopkeeper says হ্যাঁ; only allow-listed events ----------
    private static final java.util.Map<String, String[]> USAGE_EVENTS = new java.util.HashMap<>();
    static {
        USAGE_EVENTS.put("app_open", new String[]{});
        USAGE_EVENTS.put("sale_done", new String[]{"mode", "by"});
        USAGE_EVENTS.put("baki_collected", new String[]{"part"});
        USAGE_EVENTS.put("customer_added", new String[]{"has_name", "has_photo"});
        USAGE_EVENTS.put("product_added", new String[]{"via"});
        USAGE_EVENTS.put("camera_on", new String[]{});
        USAGE_EVENTS.put("backup_done", new String[]{"where"});
        USAGE_EVENTS.put("restore_done", new String[]{"where"});
    }

    @PluginMethod
    public void usageConsent(PluginCall call) {
        Context c = getContext();
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        c.getSharedPreferences(CloudBackup.PREFS, Context.MODE_PRIVATE).edit().putBoolean("usage", on).apply();
        if (CloudBackup.configured(c)) {
            try {
                com.google.firebase.analytics.FirebaseAnalytics fa = com.google.firebase.analytics.FirebaseAnalytics.getInstance(c);
                fa.setAnalyticsCollectionEnabled(on);
                java.util.Map<com.google.firebase.analytics.FirebaseAnalytics.ConsentType, com.google.firebase.analytics.FirebaseAnalytics.ConsentStatus> m = new java.util.EnumMap<>(com.google.firebase.analytics.FirebaseAnalytics.ConsentType.class);
                m.put(com.google.firebase.analytics.FirebaseAnalytics.ConsentType.ANALYTICS_STORAGE, on ? com.google.firebase.analytics.FirebaseAnalytics.ConsentStatus.GRANTED : com.google.firebase.analytics.FirebaseAnalytics.ConsentStatus.DENIED);
                m.put(com.google.firebase.analytics.FirebaseAnalytics.ConsentType.AD_STORAGE, com.google.firebase.analytics.FirebaseAnalytics.ConsentStatus.DENIED);
                m.put(com.google.firebase.analytics.FirebaseAnalytics.ConsentType.AD_USER_DATA, com.google.firebase.analytics.FirebaseAnalytics.ConsentStatus.DENIED);
                m.put(com.google.firebase.analytics.FirebaseAnalytics.ConsentType.AD_PERSONALIZATION, com.google.firebase.analytics.FirebaseAnalytics.ConsentStatus.DENIED);
                fa.setConsent(m);
                if (!on) fa.resetAnalyticsData();
            } catch (Exception ignored) { /* no analytics */ }
            try {
                com.google.firebase.crashlytics.FirebaseCrashlytics.getInstance().setCrashlyticsCollectionEnabled(on);
                if (!on) com.google.firebase.crashlytics.FirebaseCrashlytics.getInstance().deleteUnsentReports();
            } catch (Exception ignored) { /* no crash reports */ }
        }
        call.resolve();
    }

    @PluginMethod
    public void usageEvent(PluginCall call) {
        Context c = getContext();
        String name = call.getString("name", "");
        String[] allowed = USAGE_EVENTS.get(name);
        if (allowed == null || !c.getSharedPreferences(CloudBackup.PREFS, Context.MODE_PRIVATE).getBoolean("usage", false) || !CloudBackup.configured(c)) { call.resolve(); return; }
        android.os.Bundle b = new android.os.Bundle();
        JSObject params = call.getObject("params", new JSObject());
        for (String k : allowed) {
            Object v = params == null ? null : params.opt(k);
            if (v instanceof Boolean) b.putString(k, ((Boolean) v) ? "yes" : "no");
            else if (v instanceof String && ((String) v).matches("[a-z_]{1,12}")) b.putString(k, (String) v);
        }
        try { com.google.firebase.analytics.FirebaseAnalytics.getInstance(c).logEvent(name, b); } catch (Exception ignored) { /* no analytics */ }
        call.resolve();
    }
}
