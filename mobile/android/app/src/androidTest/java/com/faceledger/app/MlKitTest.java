package com.faceledger.app;

import static org.junit.Assert.assertTrue;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.util.Log;

import androidx.test.ext.junit.runners.AndroidJUnit4;

import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import org.junit.Test;
import org.junit.runner.RunWith;

/** ML Kit's bundled English reader (Scan product, "Needs name" chips) inside the app's own process. */
@RunWith(AndroidJUnit4.class)
public class MlKitTest {
    @Test
    public void readsEnglishOnThisAbi() throws Exception {
        Bitmap b = Bitmap.createBitmap(900, 300, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        c.drawColor(Color.WHITE);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(Color.BLACK); p.setTextSize(80); p.setTypeface(Typeface.DEFAULT_BOLD);
        c.drawText("FRESH ATTA 2kg", 40, 180, p);
        TextRecognizer rec = TextRecognition.getClient(new TextRecognizerOptions.Builder().build());
        long t0 = System.nanoTime();
        Text t = Tasks.await(rec.process(InputImage.fromBitmap(b, 0)));
        rec.close();
        // the same calls the app makes (blocks → lines → text): R8 keeps exactly what the app uses
        StringBuilder sb = new StringBuilder();
        for (Text.TextBlock bl : t.getTextBlocks()) for (Text.Line ln : bl.getLines()) sb.append(ln.getText()).append('|');
        String read = sb.toString();
        String libDir = androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().getTargetContext().getApplicationInfo().nativeLibraryDir;
        Log.i("FLTEST", "MLKIT on " + (libDir.endsWith("arm64") ? "arm64-v8a" : libDir.endsWith("/arm") ? "armeabi-v7a" : libDir) + ": \"" + read + "\" in " + (System.nanoTime() - t0) / 1000000 + " ms");
        assertTrue("ML Kit reads the words: " + read, read.toUpperCase().contains("FRESH ATTA"));
    }
}
