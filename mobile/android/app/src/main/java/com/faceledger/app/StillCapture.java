package com.faceledger.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.util.Size;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.camera.core.Camera;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.FocusMeteringAction;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageCapture;
import androidx.camera.core.ImageCaptureException;
import androidx.camera.core.ImageProxy;
import androidx.camera.core.MeteringPoint;
import androidx.camera.core.Preview;
import androidx.camera.core.resolutionselector.AspectRatioStrategy;
import androidx.camera.core.resolutionselector.ResolutionSelector;
import androidx.camera.core.resolutionselector.ResolutionStrategy;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.content.ContextCompat;
import androidx.lifecycle.LifecycleOwner;

import com.google.common.util.concurrent.ListenableFuture;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognizer;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * "Scan product": one high-resolution still of the pack, for reading its words.
 *
 * A full-screen camera (CameraX) with the scan square, continuous autofocus, tap-to-focus and a torch.
 * It takes the picture by itself when the view is steady and sharp, or when the shutter is tapped. The
 * still is taken at the camera's highest resolution, kept in memory only (never written to a file),
 * cropped to the square as it was on screen, and read with Google's ML Kit text reader from Play services
 * (downloaded once, then works offline; nothing is sent anywhere). The full still is dropped right after; the
 * page gets the cropped square (for the Bangla reading and the product photo) and the lines read.
 */
final class StillCapture {
    interface Done { void result(JSONObject out); }

    private final Activity act;
    private final Done done;
    private final String tip, shutterText, torchText, skipText, cancelText;
    private final boolean canSkip;
    private Dialog dlg;
    private PreviewView pv;
    private ProcessCameraProvider provider;
    private Preview preview;
    private ImageCapture capture;
    private ImageAnalysis analysis;
    private Camera camera;
    private boolean torchOn = false, taking = false, finished = false;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private long openedAt, steadySince = 0;
    private double bestSharp = 0;
    private byte[] lastSmall;
    private static final float SQUARE = 0.78f; // the square: this part of the smaller screen side

    StillCapture(Activity act, JSONObject opts, Done done) {
        this.act = act; this.done = done;
        this.tip = opts.optString("tip", "");
        this.shutterText = opts.optString("shutter", "Take photo");
        this.torchText = opts.optString("torch", "Light");
        this.skipText = opts.optString("skip", "Skip");
        this.cancelText = opts.optString("cancel", "Cancel");
        this.canSkip = opts.optBoolean("canSkip", false);
    }

    @SuppressLint("ClickableViewAccessibility")
    void show() {
        dlg = new Dialog(act, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
        dlg.requestWindowFeature(Window.FEATURE_NO_TITLE);
        FrameLayout root = new FrameLayout(act);
        root.setBackgroundColor(Color.BLACK);
        pv = new PreviewView(act);
        pv.setScaleType(PreviewView.ScaleType.FILL_CENTER);
        pv.setImplementationMode(PreviewView.ImplementationMode.COMPATIBLE);
        root.addView(pv, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(new SquareOverlay(act), new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        TextView tv = new TextView(act);
        tv.setText(tip); tv.setTextColor(Color.parseColor("#1E3A5F")); tv.setTextSize(17); tv.setGravity(Gravity.CENTER);
        tv.setPadding(dp(16), dp(10), dp(16), dp(10));
        GradientDrawable tipBg = new GradientDrawable(); tipBg.setColor(Color.parseColor("#F5A524")); tipBg.setCornerRadius(dp(14));
        tv.setBackground(tipBg);
        FrameLayout.LayoutParams tlp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP);
        tlp.setMargins(dp(14), dp(18), dp(14), 0);
        root.addView(tv, tlp);

        LinearLayout bar = new LinearLayout(act);
        bar.setOrientation(LinearLayout.HORIZONTAL); bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(14), dp(10), dp(14), dp(22));
        bar.setBackgroundColor(Color.parseColor("#CC0B0F14"));
        Button left = flat(canSkip ? skipText : cancelText);
        left.setOnClickListener(v -> finish(result(canSkip ? "skipped" : "cancelled")));
        Button shutter = new Button(act);
        shutter.setText(shutterText); shutter.setTextColor(Color.parseColor("#1E3A5F")); shutter.setAllCaps(false); shutter.setTextSize(16);
        GradientDrawable sb = new GradientDrawable(); sb.setColor(Color.WHITE); sb.setCornerRadius(dp(30)); sb.setStroke(dp(4), Color.parseColor("#F5A524"));
        shutter.setBackground(sb);
        shutter.setOnClickListener(v -> take());
        Button torch = flat(torchText);
        torch.setOnClickListener(v -> { torchOn = !torchOn; if (camera != null) camera.getCameraControl().enableTorch(torchOn); torch.setAlpha(torchOn ? 1f : 0.75f); });
        torch.setAlpha(0.75f);
        bar.addView(left, new LinearLayout.LayoutParams(0, dp(52), 1f));
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(0, dp(60), 1.4f); slp.setMargins(dp(10), 0, dp(10), 0);
        bar.addView(shutter, slp);
        bar.addView(torch, new LinearLayout.LayoutParams(0, dp(52), 1f));
        root.addView(bar, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM));

        // tap anywhere on the picture: focus there
        pv.setOnTouchListener((v, e) -> {
            if (e.getAction() == MotionEvent.ACTION_UP && camera != null) {
                MeteringPoint pt = pv.getMeteringPointFactory().createPoint(e.getX(), e.getY());
                camera.getCameraControl().startFocusAndMetering(new FocusMeteringAction.Builder(pt).build());
            }
            return true;
        });

        dlg.setContentView(root);
        // b109 (edge-to-edge): the tip stays below the status bar / camera cut-out, the buttons above the gesture bar
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, ins) -> {
            Insets e = ins.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            tlp.setMargins(dp(14) + e.left, dp(18) + e.top, dp(14) + e.right, 0);
            tv.setLayoutParams(tlp);
            bar.setPadding(dp(14) + e.left, dp(10), dp(14) + e.right, dp(22) + e.bottom);
            return ins;
        });
        dlg.setOnCancelListener(d -> finish(result("cancelled")));
        Window w = dlg.getWindow();
        if (w != null) { w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); w.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT); }
        dlg.show();
        openedAt = System.currentTimeMillis();
        start();
    }

    private void start() {
        final ListenableFuture<ProcessCameraProvider> f = ProcessCameraProvider.getInstance(act);
        f.addListener(() -> {
            try {
                provider = f.get();
                ResolutionSelector best = new ResolutionSelector.Builder()
                        .setAspectRatioStrategy(AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY)
                        .setResolutionStrategy(ResolutionStrategy.HIGHEST_AVAILABLE_STRATEGY).build();
                ResolutionSelector small = new ResolutionSelector.Builder()
                        .setAspectRatioStrategy(AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY)
                        .setResolutionStrategy(new ResolutionStrategy(new Size(640, 480), ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER)).build();
                preview = new Preview.Builder().setResolutionSelector(new ResolutionSelector.Builder().setAspectRatioStrategy(AspectRatioStrategy.RATIO_4_3_FALLBACK_AUTO_STRATEGY).build()).build();
                preview.setSurfaceProvider(pv.getSurfaceProvider());
                capture = new ImageCapture.Builder().setCaptureMode(ImageCapture.CAPTURE_MODE_MAXIMIZE_QUALITY).setResolutionSelector(best).build();
                analysis = new ImageAnalysis.Builder().setResolutionSelector(small).setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build();
                analysis.setAnalyzer(worker, this::watch);
                camera = provider.bindToLifecycle((LifecycleOwner) act, CameraSelector.DEFAULT_BACK_CAMERA, preview, capture, analysis);
            } catch (Exception e) {
                try { // some phones cannot run three uses at once: no auto-capture then (the shutter still works)
                    if (provider != null) { provider.unbind(analysis); camera = provider.bindToLifecycle((LifecycleOwner) act, CameraSelector.DEFAULT_BACK_CAMERA, preview, capture); analysis = null; }
                } catch (Exception e2) { finish(error("camera: " + e2.getMessage())); }
            }
        }, ContextCompat.getMainExecutor(act));
    }

    /** Auto-capture: the square has been steady for a moment and is about as sharp as it gets. */
    private void watch(@NonNull ImageProxy img) {
        try {
            if (taking || finished) return;
            ImageProxy.PlaneProxy y = img.getPlanes()[0];
            int w = img.getWidth(), h = img.getHeight(), rs = y.getRowStride();
            ByteBuffer buf = y.getBuffer();
            int side = (int) (Math.min(w, h) * SQUARE), x0 = (w - side) / 2, y0 = (h - side) / 2, step = Math.max(2, side / 96);
            int n = side / step;
            byte[] small = new byte[n * n];
            for (int j = 0; j < n; j++) for (int i = 0; i < n; i++) small[j * n + i] = buf.get((y0 + j * step) * rs + x0 + i * step);
            double s = 0, s2 = 0; int c = 0;
            for (int j = 1; j < n - 1; j++) for (int i = 1; i < n - 1; i++) {
                int k = j * n + i;
                double l = 4 * (small[k] & 255) - (small[k - 1] & 255) - (small[k + 1] & 255) - (small[k - n] & 255) - (small[k + n] & 255);
                s += l; s2 += l * l; c++;
            }
            double sharp = c > 0 ? s2 / c - (s / c) * (s / c) : 0;
            double diff = 0;
            if (lastSmall != null && lastSmall.length == small.length) { for (int k = 0; k < small.length; k++) diff += Math.abs((small[k] & 255) - (lastSmall[k] & 255)); diff /= small.length; }
            lastSmall = small;
            long now = System.currentTimeMillis();
            bestSharp = Math.max(bestSharp * 0.995, sharp);
            boolean steady = lastSmall != null && diff < 4.0;
            if (!steady) steadySince = 0; else if (steadySince == 0) steadySince = now;
            if (now - openedAt > 1500 && steadySince > 0 && now - steadySince > 700 && sharp >= bestSharp * 0.8 && sharp > 60) main.post(this::take);
        } catch (Exception ignored) {
        } finally { img.close(); }
    }

    private void take() {
        if (taking || finished || capture == null) return;
        taking = true;
        capture.takePicture(worker, new ImageCapture.OnImageCapturedCallback() {
            @Override public void onCaptureSuccess(@NonNull ImageProxy img) {
                JSONObject out;
                try { out = read(img); } catch (Throwable e) { out = error("read: " + e.getMessage()); }
                finally { img.close(); }
                finish(out);
            }
            @Override public void onError(@NonNull ImageCaptureException e) { taking = false; }
        });
    }

    /** The still -> the square as it was on screen -> ML Kit Latin. The full still is dropped here. */
    private JSONObject read(ImageProxy img) throws Exception {
        ByteBuffer b = img.getPlanes()[0].getBuffer();
        byte[] jpeg = new byte[b.remaining()]; b.get(jpeg);
        Bitmap full = BitmapFactory.decodeByteArray(jpeg, 0, jpeg.length);
        jpeg = null;
        int rot = img.getImageInfo().getRotationDegrees();
        if (rot != 0) { Matrix m = new Matrix(); m.postRotate(rot); Bitmap r = Bitmap.createBitmap(full, 0, 0, full.getWidth(), full.getHeight(), m, true); if (r != full) full.recycle(); full = r; }
        // where the square was: the preview fills the screen (FILL_CENTER), the square is centred on it
        float vw = pv.getWidth(), vh = pv.getHeight(), iw = full.getWidth(), ih = full.getHeight();
        float k = Math.max(vw / iw, vh / ih), ox = (vw - iw * k) / 2f, oy = (vh - ih * k) / 2f;
        float side = Math.min(vw, vh) * SQUARE, sx = (vw - side) / 2f, sy = (vh - side) / 2f;
        int cx = clamp(Math.round((sx - ox) / k), 0, (int) iw - 1), cy = clamp(Math.round((sy - oy) / k), 0, (int) ih - 1);
        int cs = Math.min(Math.round(side / k), Math.min((int) iw - cx, (int) ih - cy));
        Bitmap sq = Bitmap.createBitmap(full, cx, cy, cs, cs);
        full.recycle();
        if (cs > 2400) { Bitmap d = Bitmap.createScaledBitmap(sq, 2400, 2400, true); sq.recycle(); sq = d; cs = 2400; }
        JSONObject out = new JSONObject();
        JSONArray lines = new JSONArray();
        // English on the pack: Google's text reader from Play services. Not downloaded yet (or no Play
        // services): the photo still comes back, without "lines" (the page then says English isn't read yet)
        boolean read = false;
        TextRecognizer rec = null;
        try {
            rec = FLDevicePlugin.textReader();
            Text text = com.google.android.gms.tasks.Tasks.await(rec.process(InputImage.fromBitmap(sq, 0)));
            for (Text.TextBlock bl : text.getTextBlocks()) for (Text.Line ln : bl.getLines()) {
                Rect r = ln.getBoundingBox(); if (r == null) continue;
                JSONObject o = new JSONObject();
                o.put("text", ln.getText());
                o.put("conf", Math.round(ln.getConfidence() * 100));
                o.put("x", r.left); o.put("y", r.top); o.put("w", r.width()); o.put("h", r.height());
                lines.put(o);
            }
            read = true;
        } catch (Throwable e) {
            if (FLDevicePlugin.notReady(e)) out.put("textError", "ocr_not_ready");
            else out.put("textError", String.valueOf(e.getMessage()));
        } finally { if (rec != null) rec.close(); }
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        sq.compress(Bitmap.CompressFormat.JPEG, 90, bo);
        sq.recycle();
        out.put("status", "ok");
        out.put("jpeg", "data:image/jpeg;base64," + Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP));
        out.put("size", cs);
        if (read) out.put("lines", lines);
        return out;
    }

    private void finish(JSONObject out) {
        if (finished) return;
        finished = true;
        main.post(() -> {
            try { if (provider != null) { if (analysis != null) provider.unbind(analysis); provider.unbind(capture, preview); } } catch (Exception ignored) { }
            try { if (dlg != null) dlg.dismiss(); } catch (Exception ignored) { }
            worker.shutdown();
            done.result(out);
        });
    }

    private JSONObject result(String status) { JSONObject o = new JSONObject(); try { o.put("status", status); } catch (Exception ignored) { } return o; }
    private JSONObject error(String msg) { JSONObject o = result("error"); try { o.put("error", msg); } catch (Exception ignored) { } return o; }
    private static int clamp(int v, int lo, int hi) { return Math.max(lo, Math.min(hi, v)); }
    private int dp(int v) { return Math.round(v * act.getResources().getDisplayMetrics().density); }
    private Button flat(String text) {
        Button b = new Button(act);
        b.setText(text); b.setTextColor(Color.WHITE); b.setAllCaps(false); b.setTextSize(15);
        GradientDrawable g = new GradientDrawable(); g.setColor(Color.TRANSPARENT); g.setCornerRadius(dp(12)); g.setStroke(dp(1), Color.parseColor("#66FFFFFF"));
        b.setBackground(g);
        return b;
    }

    /** The dimmed screen with the clear square in the middle (the part that is read). */
    private static final class SquareOverlay extends View {
        private final Paint dim = new Paint(), line = new Paint(Paint.ANTI_ALIAS_FLAG);
        SquareOverlay(Activity a) {
            super(a);
            dim.setColor(Color.parseColor("#66000000"));
            line.setStyle(Paint.Style.STROKE); line.setColor(Color.WHITE); line.setStrokeWidth(6f * a.getResources().getDisplayMetrics().density / 2f);
        }
        @Override protected void onDraw(Canvas c) {
            float w = getWidth(), h = getHeight(), side = Math.min(w, h) * SQUARE, x = (w - side) / 2f, y = (h - side) / 2f, r = side * 0.05f;
            RectF sq = new RectF(x, y, x + side, y + side);
            Path p = new Path(); p.addRect(0, 0, w, h, Path.Direction.CW); p.addRoundRect(sq, r, r, Path.Direction.CCW);
            c.drawPath(p, dim);
            c.drawRoundRect(sq, r, r, line);
        }
    }
}
