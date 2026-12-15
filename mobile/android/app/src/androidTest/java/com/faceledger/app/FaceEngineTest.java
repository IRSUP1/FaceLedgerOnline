package com.faceledger.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Log;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;

/**
 * The phone's face engine (libflface.so, the small OpenCV) gives the same faces and face codes as
 * OpenCV 4.10's own FaceDetectorYN / FaceRecognizerSF (reference made with opencv-python 4.10 on a PC):
 * customers' saved phone-engine codes stay valid. Run on a 64-bit and on a 32-bit ARM app.
 */
@RunWith(AndroidJUnit4.class)
public class FaceEngineTest {
    private static final String TAG = "FLTEST";

    private static String copy(Context c, String asset, File to) throws Exception {
        to.getParentFile().mkdirs();
        try (InputStream in = c.getAssets().open(asset); FileOutputStream os = new FileOutputStream(to)) {
            byte[] b = new byte[1 << 16];
            for (int n; (n = in.read(b)) > 0; ) os.write(b, 0, n);
        }
        return to.getAbsolutePath();
    }

    private static String text(InputStream in) throws Exception {
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        byte[] b = new byte[8192];
        for (int n; (n = in.read(b)) > 0; ) bo.write(b, 0, n);
        return bo.toString("UTF-8");
    }

    @Test
    public void sameFacesAndCodesAsOpenCV() throws Exception {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        Context test = InstrumentationRegistry.getInstrumentation().getContext();
        String libDir = app.getApplicationInfo().nativeLibraryDir;
        String abi = libDir.endsWith("arm64") ? "arm64-v8a" : libDir.endsWith("/arm") ? "armeabi-v7a" : libDir;
        File dir = new File(app.getCacheDir(), "facetest");
        String y = copy(app, "faces/yunet.onnx", new File(dir, "yunet.onnx"));
        String s = copy(app, "faces/sface_int8.onnx", new File(dir, "sface_int8.onnx"));
        long t0 = System.nanoTime();
        assertTrue("models load: " + FaceNative.nError(), FaceNative.nInit(y, s));
        long loadMs = (System.nanoTime() - t0) / 1000000;
        JSONObject ref = new JSONObject(text(test.getAssets().open("faceref/ref.json")));
        StringBuilder report = new StringBuilder();
        for (java.util.Iterator<String> it = ref.keys(); it.hasNext(); ) {
            String name = it.next();
            JSONArray want = ref.getJSONArray(name);
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inPreferredConfig = Bitmap.Config.ARGB_8888;
            Bitmap bmp = BitmapFactory.decodeStream(test.getAssets().open("faceref/" + name + ".png"), null, o);
            long img = FaceNative.nImage(bmp);
            assertNotEquals("picture " + name, 0, img);
            long t1 = System.nanoTime();
            float[] got = FaceNative.nDetect(img, null, 640, 0.6f);
            long detMs = (System.nanoTime() - t1) / 1000000;
            assertEquals(name + ": faces found", want.length(), got.length / 15);
            for (int i = 0; i < want.length(); i++) {
                JSONArray wr = want.getJSONObject(i).getJSONArray("row");
                float boxDiff = 0;
                float[] row = new float[15];
                System.arraycopy(got, i * 15, row, 0, 15);
                for (int k = 0; k < 14; k++) boxDiff = Math.max(boxDiff, Math.abs(row[k] - (float) wr.getDouble(k)));
                long t2 = System.nanoTime();
                float[] f = FaceNative.nFeature(img, row);
                long ftMs = (System.nanoTime() - t2) / 1000000;
                JSONArray wf = want.getJSONObject(i).getJSONArray("feat");
                assertEquals(128, f.length);
                double dot = 0, na = 0, nb = 0;
                for (int k = 0; k < 128; k++) { double a = f[k], b = wf.getDouble(k); dot += a * b; na += a * a; nb += b * b; }
                double cos = dot / Math.sqrt(na * nb);
                report.append(String.format(java.util.Locale.US, " %s: box diff %.3f px, code cosine %.6f (detect %d ms, code %d ms);", name, boxDiff, cos, detMs, ftMs));
                // (a PC's and a phone's processors round 8-bit maths a little differently)
                assertTrue(name + ": box within 1 px (" + boxDiff + ")", boxDiff < 1f);
                assertTrue(name + ": same face code as on a PC (cosine " + cos + ")", cos > 0.998);
            }
            FaceNative.nFree(img);
            bmp.recycle();
        }
        Log.i(TAG, "ABI " + abi + " · models " + loadMs + " ms ·" + report);
    }

    private static double cosine(float[] a, float[] b) {
        double d = 0, na = 0, nb = 0;
        for (int k = 0; k < a.length; k++) { d += a[k] * (double) b[k]; na += a[k] * (double) a[k]; nb += b[k] * (double) b[k]; }
        return d / Math.sqrt(na * nb);
    }

    /**
     * The real question: on this phone, does the new engine give the same codes as the engine b042 shipped
     * (the full OpenCV 4.10 from Maven, here only inside this test)? The same steps as b042's FaceEngine.java.
     */
    @Test
    public void sameCodesAsTheOldEngine() throws Exception {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        Context test = InstrumentationRegistry.getInstrumentation().getContext();
        File dir = new File(app.getCacheDir(), "facetest");
        String y = copy(app, "faces/yunet.onnx", new File(dir, "yunet.onnx"));
        String s = copy(app, "faces/sface_int8.onnx", new File(dir, "sface_int8.onnx"));
        assertTrue("new engine loads", FaceNative.nInit(y, s));
        // b109: the old engine (Maven's OpenCV 4.10, only in this test APK, never shipped) is built for 4 KB pages and
        // cannot load on a 16 KB-page phone; the comparison is made on the other Android versions here. The app's own
        // engine (libflface) is 16 KB aligned and checked by the other tests on this phone too.
        org.junit.Assume.assumeTrue("old engine needs 4 KB pages (this phone: " + android.system.Os.sysconf(android.system.OsConstants._SC_PAGESIZE) + " bytes)",
                android.system.Os.sysconf(android.system.OsConstants._SC_PAGESIZE) == 4096);
        assertTrue("old engine (full OpenCV) loads", org.opencv.android.OpenCVLoader.initLocal());
        org.opencv.objdetect.FaceDetectorYN det = org.opencv.objdetect.FaceDetectorYN.create(y, "", new org.opencv.core.Size(640, 360), 0.6f, 0.3f, 50);
        org.opencv.objdetect.FaceRecognizerSF rec = org.opencv.objdetect.FaceRecognizerSF.create(s, "");
        StringBuilder report = new StringBuilder();
        double worst = 1;
        for (String name : new String[] { "lena", "messi", "bball" }) {
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inPreferredConfig = Bitmap.Config.ARGB_8888;
            Bitmap bmp = BitmapFactory.decodeStream(test.getAssets().open("faceref/" + name + ".png"), null, o);
            // old: b042's steps
            org.opencv.core.Mat rgba = new org.opencv.core.Mat(), bgr = new org.opencv.core.Mat(), small = new org.opencv.core.Mat(), faces = new org.opencv.core.Mat();
            org.opencv.android.Utils.bitmapToMat(bmp, rgba);
            org.opencv.imgproc.Imgproc.cvtColor(rgba, bgr, org.opencv.imgproc.Imgproc.COLOR_RGBA2BGR);
            float sc = Math.min(1f, 640 / (float) bgr.cols());
            org.opencv.core.Mat in = bgr;
            if (sc < 1f) { org.opencv.imgproc.Imgproc.resize(bgr, small, new org.opencv.core.Size(Math.round(bgr.cols() * sc), Math.round(bgr.rows() * sc)), 0, 0, org.opencv.imgproc.Imgproc.INTER_AREA); in = small; }
            det.setInputSize(in.size());
            det.setScoreThreshold(0.6f);
            det.detect(in, faces);
            // new
            long img = FaceNative.nImage(bmp);
            float[] got = FaceNative.nDetect(img, null, 640, 0.6f);
            assertEquals(name + ": same number of faces", faces.rows(), got.length / 15);
            for (int i = 0; i < faces.rows(); i++) {
                float[] f = new float[15];
                faces.get(i, 0, f);
                for (int k = 0; k < 14; k++) f[k] = f[k] / sc;
                float[] g = new float[15];
                System.arraycopy(got, i * 15, g, 0, 15);
                float boxDiff = 0;
                for (int k = 0; k < 14; k++) boxDiff = Math.max(boxDiff, Math.abs(f[k] - g[k]));
                org.opencv.core.Mat row = new org.opencv.core.Mat(1, 15, org.opencv.core.CvType.CV_32F), al = new org.opencv.core.Mat(), ft = new org.opencv.core.Mat();
                row.put(0, 0, f);
                rec.alignCrop(bgr, row, al);
                rec.feature(al, ft);
                float[] oldCode = new float[(int) ft.total()];
                ft.get(0, 0, oldCode);
                float[] newCode = FaceNative.nFeature(img, g);
                double cos = cosine(oldCode, newCode);
                worst = Math.min(worst, cos);
                report.append(String.format(java.util.Locale.US, " %s: box diff %.4f px, code cosine %.7f;", name, boxDiff, cos));
                assertTrue(name + ": same box as the old engine (" + boxDiff + ")", boxDiff < 0.5f);
                assertTrue(name + ": same face code as the old engine (cosine " + cos + ")", cos > 0.9995);
            }
            FaceNative.nFree(img);
            bmp.recycle();
        }
        String libDir = app.getApplicationInfo().nativeLibraryDir;
        Log.i(TAG, "OLD vs NEW engine on " + (libDir.endsWith("arm64") ? "arm64-v8a" : libDir.endsWith("/arm") ? "armeabi-v7a" : libDir) + ": worst cosine " + worst + " ·" + report);
    }
}
