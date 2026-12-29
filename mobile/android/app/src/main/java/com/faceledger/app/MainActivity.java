package com.faceledger.app;

import android.content.Intent;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebView;

import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;

import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends BridgeActivity {
    static final String UI_PREFS = "fl_ui";
    static final String BG_KEY = "bg";
    static final int DEFAULT_BG = 0xFFF5F5F5; // the app's light background
    // b109: the colours behind the status bar (the navy header) and the gesture / 3-button bar (the nav colour)
    static final String TOP_KEY = "barTop", BOTTOM_KEY = "barBottom";
    static final int DEFAULT_TOP = 0xFF1E3A5F, DEFAULT_BOTTOM = 0xFFFFFFFF;

    /** The window behind the page and the WebView itself in the app's background colour (never black);
     *  b109: with the bar colours at the top and bottom edges (see BarsBackground). */
    static void paintBackground(android.app.Activity a, WebView w, int col, int top, int bottom) {
        try {
            a.getWindow().setBackgroundDrawable(new BarsBackground(a.getWindow().getDecorView(), col, top, bottom));
            if (w != null) w.setBackgroundColor(col);
        } catch (Exception e) { /* keep going */ }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FLCameraPlugin.class); // Wi-Fi / IP cameras (RTSP, MJPEG) and the Wi-Fi camera scan
        registerPlugin(FLDevicePlugin.class); // save/share files and print through Android
        registerPlugin(FLBioPlugin.class); // fingerprint unlock (Android's BiometricPrompt)
        super.onCreate(savedInstanceState);
        // b109: Android 15/16 draw every app edge to edge (target 36: no opt-out). The page pads its header, nav and
        // sheets with the insets (Capacitor's SystemBars plugin, insetsHandling "css": --safe-area-inset-* in the page).
        // Only after super.onCreate: BridgeActivity switches from the launch (splash) theme to AppTheme.NoActionBar
        // there, and touching the window before that would build it with the launch theme's title bar (seen on Android 17).
        EdgeToEdge.enable(this);
        // the last theme the page used (light or dark), so the first moments are never black
        android.content.SharedPreferences ui = getSharedPreferences(UI_PREFS, MODE_PRIVATE);
        paintBackground(this, getBridge() != null ? getBridge().getWebView() : null,
                ui.getInt(BG_KEY, DEFAULT_BG), ui.getInt(TOP_KEY, DEFAULT_TOP), ui.getInt(BOTTOM_KEY, DEFAULT_BOTTOM));
        // camera pictures are served to the page as image files (FrameStore), not as text over the bridge
        getBridge().setWebViewClient(new BridgeWebViewClient(getBridge()) {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                WebResourceResponse r = FrameStore.intercept(request);
                return r != null ? r : super.shouldInterceptRequest(view, request);
            }
        });
        UsageNotes.first(this); // b134: (the WebView is there now, with a crash handler of its own)
        // full-quality camera video, laid over the camera tiles of the page
        VideoLayer.attach(this, getBridge().getWebView());
        // b102: the screen is kept on only while camera watching is on (FLDevicePlugin.keepScreenOn, from keepRunning)
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        // Back button: let the page close what is open (dialog, customer, settings section, other tab);
        // the page keeps one history step while something is open. With nothing open, leave as usual.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView wv = getBridge() != null ? getBridge().getWebView() : null;
                if (wv != null && wv.canGoBack()) {
                    wv.goBack();
                } else {
                    // nothing left to close: go to the home screen but keep running (and watching)
                    moveTaskToBack(true);
                }
            }
        });
        handleIntent(getIntent());
        // reopened by the watch service after a restart: keep watching from the background
        if (getIntent() != null && getIntent().getBooleanExtra("fl_background", false)) moveTaskToBack(true);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    /** Opened by tapping a customer alert: show that customer. */
    private void handleIntent(Intent intent) {
        if (intent == null) return;
        // b117: Share → FaceLedger (a payment message, or a picture of the shop's QR)
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            String type = intent.getType() == null ? "" : intent.getType();
            if (type.startsWith("text/")) {
                CharSequence t = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
                if (t != null && t.length() > 0) FLDevicePlugin.sharedText(t.toString());
            } else if (type.startsWith("image/")) {
                final android.net.Uri u = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (u != null) {
                    final android.content.Context ctx = getApplicationContext();
                    new Thread(() -> { String d = FLDevicePlugin.imageDataUrl(ctx, u, 1600); if (d != null) FLDevicePlugin.sharedImage(d); }).start();
                }
            }
            intent.setAction(Intent.ACTION_MAIN); // (handled once: not again when the activity is recreated)
            intent.removeExtra(Intent.EXTRA_TEXT); intent.removeExtra(Intent.EXTRA_STREAM);
            return;
        }
        String id = intent.getStringExtra("fl_customer");
        if (id != null && !id.isEmpty()) FLDevicePlugin.openCustomer(id);
        intent.removeExtra("fl_customer");
        String open = intent.getStringExtra("fl_open"); // the night summary: Close the day
        // b093: a baki reminder: "today" (আজ চাইতে হবে), "pay:<id>" (টাকা পেলাম), "cust:<id>" (the customer's page)
        if (open != null && (open.equals("closeday") || open.equals("today") || open.startsWith("pay:") || open.startsWith("cust:"))) FLDevicePlugin.openScreen(open);
        intent.removeExtra("fl_open");
    }
}
