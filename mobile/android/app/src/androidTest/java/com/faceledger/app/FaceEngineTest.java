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
                assertTrue(name + ": box within 1 px (" + boxDiff + ")", boxDiff < 1f);
                assertTrue(name + ": same face code (cosine " + cos + ")", cos > 0.999);
            }
            FaceNative.nFree(img);
            bmp.recycle();
        }
        Log.i(TAG, "ABI " + abi + " · models " + loadMs + " ms ·" + report);
    }
}
