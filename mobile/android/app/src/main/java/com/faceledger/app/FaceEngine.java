package com.faceledger.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.SystemClock;
import android.util.Log;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * The phone app's face engine, on the phone itself (nothing is sent anywhere), with OpenCV (a small
 * build with only what these two models need, see mobile/native and FaceNative):
 *  - YuNet (OpenCV Zoo, MIT licence) finds faces, from about 10 px wide, with 5 landmarks;
 *  - SFace (OpenCV Zoo, Apache 2.0 licence, 99.4% on LFW) turns each face, aligned on its landmarks,
 *    into a 128-number "face code".
 * Face codes are scaled so the usual match limit (SFace: 1.128 between unit vectors) becomes 0.5, the
 * same scale the page's matcher has always used.
 *
 * One engine thread for the whole app; calls are answered in order.
 *
 * b135: the models (tens of MB) are read when a call first needs them, and given back when no call has come for
 * 3 minutes (with a camera on, one comes every few seconds). The next call reads them again. Loading, freeing and
 * the calls all happen on the one engine thread, so a call never meets a half-loaded or freed engine.
 */
final class FaceEngine {
    interface Done { void done(JSObject result); void failed(String error); }

    private static final String TAG = "FLFace";
    static final float SCALE = 0.5f / 1.128f;
    static final long IDLE_MS = 3 * 60_000;
    private static FaceEngine instance;

    private final Context ctx;
    private final Handler h;
    private volatile String error;
    private volatile boolean ready;
    private long loadMs, triedAt;
    // the last picture decoded (a native handle; for face codes asked for afterwards, see codes())
    private long cached;
    private String cachedKey;

    private FaceEngine(Context c) {
        ctx = c.getApplicationContext();
        HandlerThread t = new HandlerThread("fl-face");
        t.start();
        h = new Handler(t.getLooper());
    }

    /** On the engine thread, before every call: the models are in memory (read now if they are not); the rest starts again. */
    private void need() {
        h.removeCallbacks(idle);
        if (!ready && (error == null || SystemClock.elapsedRealtime() - triedAt > 30_000)) load(); // (one that fails is not tried for every picture)
        h.postDelayed(idle, IDLE_MS);
    }

    private final Runnable idle = this::free;

    /** On the engine thread: nobody needed a face for a while. */
    private void free() {
        h.removeCallbacks(idle);
        if (cached != 0) { FaceNative.nFree(cached); cached = 0; cachedKey = null; }
        if (!ready) return;
        ready = false;
        try { FaceNative.nRelease(); frees++; Log.i(TAG, "face engine put away"); } catch (Throwable e) { Log.w(TAG, "face engine not put away", e); }
    }
    volatile int loads, frees; // (read by the device test)
    boolean loaded() { return ready; }
    void freeNow() { h.post(this::free); } // (the device test)

    static synchronized FaceEngine get(Context c) {
        if (instance == null) instance = new FaceEngine(c);
        return instance;
    }

    private void load() {
        long t0 = SystemClock.elapsedRealtime();
        triedAt = t0;
        try {
            File dir = new File(ctx.getNoBackupFilesDir(), "faces");
            String yunet = copyAsset("faces/yunet.onnx", new File(dir, "yunet.onnx"));
            String sface = copyAsset("faces/sface_int8.onnx", new File(dir, "sface_int8.onnx"));
            // loads both models and runs each once (the first run sets itself up: now, not on the first customer)
            if (!FaceNative.nInit(yunet, sface)) throw new IllegalStateException("face models did not load: " + FaceNative.nError());
            ready = true; error = null; loads++;
            loadMs = SystemClock.elapsedRealtime() - t0;
            Log.i(TAG, "face engine ready in " + loadMs + " ms");
        } catch (Throwable e) {
            error = String.valueOf(e.getMessage());
            Log.e(TAG, "face engine failed to load", e);
        }
    }

    private String copyAsset(String asset, File out) throws Exception {
        //noinspection ResultOfMethodCallIgnored
        out.getParentFile().mkdirs();
        long size;
        try (android.content.res.AssetFileDescriptor fd = ctx.getAssets().openFd(asset)) { size = fd.getLength(); } catch (Exception e) { size = -1; }
        if (out.exists() && size > 0 && out.length() == size) return out.getAbsolutePath();
        File tmp = new File(out.getPath() + ".part");
        try (InputStream in = ctx.getAssets().open(asset); OutputStream os = new FileOutputStream(tmp)) {
            byte[] b = new byte[1 << 16];
            for (int n; (n = in.read(b)) > 0; ) os.write(b, 0, n);
        }
        if (!tmp.renameTo(out)) throw new IllegalStateException("could not store " + asset);
        return out.getAbsolutePath();
    }

    /** Load it if it is not in memory; answers when it is ready (or failed). */
    void status(Done d) {
        h.post(() -> {
            need();
            JSObject r = new JSObject();
            r.put("ready", ready);
            r.put("engine", "yunet+sface");
            r.put("loadMs", loadMs);
            if (error != null) r.put("error", error);
            d.done(r);
        });
    }

    /**
     * Faces in a JPEG picture. detectWidth: the picture is shrunk to this width for finding faces (YuNet
     * works best around 640); face codes are made from the full picture. roi: only this part (zone).
     */
    void faces(byte[] jpeg, long seq, int detectWidth, float score, boolean features, int[] roi, Done d) { faces(jpeg, seq, null, detectWidth, score, features, roi, d); }

    /** key: names the picture (camera + number), so face codes asked for later can reuse it. */
    void faces(byte[] jpeg, long seq, String key, int detectWidth, float score, boolean features, int[] roi, Done d) {
        h.post(() -> {
            need();
            if (!ready) { d.failed(error != null ? error : "face_engine_loading"); return; }
            long t0 = SystemClock.elapsedRealtime();
            Bitmap bmp = null;
            long bgr = 0;
            boolean keep = false;
            try {
                bmp = BitmapFactory.decodeByteArray(jpeg, 0, jpeg.length);
                if (bmp == null) { d.failed("bad picture"); return; }
                bgr = FaceNative.nImage(bmp);
                if (bgr == 0) { d.failed("bad picture"); return; }
                if (key != null) { if (cached != 0) FaceNative.nFree(cached); cached = bgr; cachedKey = key; keep = true; }
                long tDecode = SystemClock.elapsedRealtime();
                int W = FaceNative.nWidth(bgr), H = FaceNative.nHeight(bgr);
                // the watch zone only (fractions of the picture are turned into pixels by the page); the
                // faces come back in the full picture's pixels
                float[] all = FaceNative.nDetect(bgr, roi, detectWidth, score);
                if (all == null) throw new IllegalStateException(FaceNative.nError());
                long tDetect = SystemClock.elapsedRealtime();
                JSArray list = new JSArray();
                for (int i = 0; i + 15 <= all.length; i += 15) {
                    float[] f = new float[15];
                    System.arraycopy(all, i, f, 0, 15);
                    JSObject o = new JSObject();
                    o.put("x", f[0]); o.put("y", f[1]); o.put("w", f[2]); o.put("h", f[3]); o.put("score", f[14]);
                    JSArray lm = new JSArray();
                    for (int k = 4; k < 14; k++) lm.put(Double.valueOf(f[k]));
                    o.put("lm", lm);
                    if (features) {
                        float[] v = FaceNative.nFeature(bgr, f);
                        if (v == null) throw new IllegalStateException(FaceNative.nError());
                        double n = 0;
                        for (float x : v) n += x * x;
                        n = Math.sqrt(n);
                        JSArray dv = new JSArray();
                        for (float x : v) dv.put(Double.valueOf(Math.round(x / n * SCALE * 1e6) / 1e6));
                        o.put("d", dv);
                    }
                    list.put(o);
                }
                long tEnd = SystemClock.elapsedRealtime();
                JSObject r = new JSObject();
                r.put("seq", seq);
                r.put("width", W);
                r.put("height", H);
                r.put("faces", list);
                r.put("decodeMs", tDecode - t0);
                r.put("detectMs", tDetect - tDecode);
                r.put("featureMs", tEnd - tDetect);
                d.done(r);
            } catch (Throwable e) {
                Log.w(TAG, "face check failed", e);
                d.failed(String.valueOf(e.getMessage()));
            } finally {
                if (bgr != 0 && !keep) FaceNative.nFree(bgr);
                if (bmp != null) bmp.recycle();
            }
        });
    }

    /**
     * Face codes for faces already found in a picture (rows: x, y, w, h, 10 landmark numbers), only for
     * the faces that need one now: a face recognised a moment ago and still in place is not coded again.
     */
    void codes(byte[] jpeg, String key, float[][] rows, Done d) {
        h.post(() -> {
            need();
            if (!ready) { d.failed("face_engine_loading"); return; }
            long t0 = SystemClock.elapsedRealtime();
            long bgr = 0;
            Bitmap bmp = null;
            boolean own = false;
            try {
                if (key != null && key.equals(cachedKey) && cached != 0) bgr = cached;
                else {
                    if (jpeg == null) { d.failed("no_picture"); return; }
                    bmp = BitmapFactory.decodeByteArray(jpeg, 0, jpeg.length);
                    if (bmp == null) { d.failed("bad picture"); return; }
                    bgr = FaceNative.nImage(bmp); own = true;
                    if (bgr == 0) { d.failed("bad picture"); return; }
                }
                JSArray list = new JSArray();
                for (float[] r : rows) {
                    float[] f = new float[15];
                    System.arraycopy(r, 0, f, 0, Math.min(14, r.length));
                    f[14] = 1f;
                    float[] v = FaceNative.nFeature(bgr, f);
                    if (v == null) throw new IllegalStateException(FaceNative.nError());
                    double n = 0;
                    for (float x : v) n += x * x;
                    n = Math.sqrt(n);
                    JSArray dv = new JSArray();
                    for (float x : v) dv.put(Double.valueOf(Math.round(x / n * SCALE * 1e6) / 1e6));
                    list.put(dv);
                }
                JSObject r = new JSObject();
                r.put("codes", list);
                r.put("featureMs", SystemClock.elapsedRealtime() - t0);
                r.put("reused", !own);
                d.done(r);
            } catch (Throwable e) {
                Log.w(TAG, "face codes failed", e);
                d.failed(String.valueOf(e.getMessage()));
            } finally {
                if (own && bgr != 0) FaceNative.nFree(bgr);
                if (bmp != null) bmp.recycle();
            }
        });
    }
}
