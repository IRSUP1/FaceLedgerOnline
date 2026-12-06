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
import com.google.mlkit.vision.text.TextRecognizer;

import org.junit.Test;
import org.junit.runner.RunWith;

/**
 * Google's English reader from Play services (Scan product, "Needs name" chips) inside the app's own
 * process: downloaded in advance the way the app asks for it, then read on this ABI. Also: an unfinished
 * download is recognised as "not ready" (the page then says English isn't read yet).
 */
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
        TextRecognizer rec = FLDevicePlugin.textReader();
        // the download the app starts at launch; wait for it (the phone is online here)
        android.content.Context ctx = androidx.test.platform.app.InstrumentationRegistry.getInstrumentation().getTargetContext();
        com.google.android.gms.common.moduleinstall.ModuleInstallClient mi = com.google.android.gms.common.moduleinstall.ModuleInstall.getClient(ctx);
        long w0 = System.nanoTime();
        boolean have = false;
        try { have = Tasks.await(mi.areModulesAvailable((com.google.android.gms.common.api.OptionalModuleApi) rec)).areModulesAvailable(); }
        catch (Exception e) { Log.i("FLTEST", "MLKIT module check not available here: " + e.getMessage()); org.junit.Assume.assumeTrue("no ModuleInstall API on this device", false); }
        Log.i("FLTEST", "MLKIT module already on the phone: " + have);
        if (!have) {
            try { Tasks.await(mi.installModules(com.google.android.gms.common.moduleinstall.ModuleInstallRequest.newBuilder().addApi((com.google.android.gms.common.api.OptionalModuleApi) rec).build()), 60, java.util.concurrent.TimeUnit.SECONDS); } catch (Exception e) { Log.i("FLTEST", "MLKIT install request: " + e.getMessage()); }
            for (int i = 0; i < 180 && !have; i++) { Thread.sleep(1000); have = Tasks.await(mi.areModulesAvailable((com.google.android.gms.common.api.OptionalModuleApi) rec)).areModulesAvailable(); }
        }
        Log.i("FLTEST", "MLKIT module available: " + have + " after " + (System.nanoTime() - w0) / 1000000 + " ms");
        // the build server's emulators can't always fetch Play-services modules (Android 11: no ModuleInstall;
        // Android 14: no Play Store account). Then this check is skipped, not passed: the page's "not ready yet"
        // path is covered by unfinishedDownloadIsNotReady and AppSmokeTest. A real phone downloads it.
        org.junit.Assume.assumeTrue("Play services could not download the text reader on this device", have);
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

    @Test
    public void unfinishedDownloadIsNotReady() {
        assertTrue(FLDevicePlugin.notReady(new java.util.concurrent.ExecutionException(new Exception("Waiting for the text optional module to be downloaded. Please wait."))));
        assertTrue(!FLDevicePlugin.notReady(new IllegalArgumentException("bad picture")));
    }
}
