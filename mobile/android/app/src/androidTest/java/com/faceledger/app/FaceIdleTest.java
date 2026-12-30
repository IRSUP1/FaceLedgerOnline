package com.faceledger.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.os.Debug;
import android.util.Log;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import com.getcapacitor.JSObject;

import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.ByteArrayOutputStream;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

/** b135: the face engine is read when it is needed, given back when it is not, and never crashes or refuses in between. */
@RunWith(AndroidJUnit4.class)
public class FaceIdleTest {
    private final Context c = InstrumentationRegistry.getInstrumentation().getTargetContext();

    private static byte[] picture() {
        Bitmap b = Bitmap.createBitmap(320, 240, Bitmap.Config.ARGB_8888);
        new Canvas(b).drawColor(Color.GRAY);
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        b.compress(Bitmap.CompressFormat.JPEG, 80, o);
        return o.toByteArray();
    }

    private static JSObject ask(FaceEngine e, byte[] jpeg) throws Exception {
        CountDownLatch l = new CountDownLatch(1);
        AtomicReference<JSObject> ok = new AtomicReference<>();
        AtomicReference<String> bad = new AtomicReference<>();
        FaceEngine.Done d = new FaceEngine.Done() {
            @Override public void done(JSObject r) { ok.set(r); l.countDown(); }
            @Override public void failed(String m) { bad.set(m); l.countDown(); }
        };
        if (jpeg == null) e.status(d); else e.faces(jpeg, 0, 320, 0.6f, true, null, d);
        assertTrue("an answer came", l.await(90, TimeUnit.SECONDS));
        assertEquals("no failure", null, bad.get());
        return ok.get();
    }

    private static long nativeKb() { return Debug.getNativeHeapAllocatedSize() / 1024; }

    @Test
    public void loadedWhenAskedGivenBackAndLoadedAgain() throws Exception {
        FaceEngine e = FaceEngine.get(c);
        JSObject st = ask(e, null);
        assertTrue("ready: " + st, st.optBoolean("ready") && e.loaded());
        assertTrue(ask(e, picture()).has("faces"));
        int loads = e.loads;
        long with = nativeKb();
        e.freeNow();
        for (int i = 0; i < 100 && e.loaded(); i++) Thread.sleep(50);
        assertFalse("given back", e.loaded());
        long without = nativeKb();
        Log.i("FLTEST", "FACE native heap " + with + " KB with the models, " + without + " KB without");
        assertTrue("at least 15 MB less (" + with + " -> " + without + ")", with - without > 15_000);
        assertTrue("a picture right after: loaded again by itself", ask(e, picture()).has("faces"));
        assertEquals("once", loads + 1, e.loads);
    }

    @Test
    public void callsWhileItLoadsAndWhileItIsGivenBack() throws Exception {
        FaceEngine e = FaceEngine.get(c);
        byte[] jpeg = picture();
        AtomicInteger good = new AtomicInteger();
        AtomicReference<Throwable> bad = new AtomicReference<>();
        Thread[] t = new Thread[4];
        for (int i = 0; i < t.length; i++) {
            final int n = i;
            t[i] = new Thread(() -> {
                try { for (int k = 0; k < 6; k++) { if ((k + n) % 3 == 0) e.freeNow(); ask(e, (k + n) % 4 == 0 ? null : jpeg); good.incrementAndGet(); } }
                catch (Throwable x) { bad.set(x); }
            });
            t[i].start();
        }
        for (Thread x : t) x.join(300_000);
        assertEquals("no failure in between", null, bad.get());
        assertEquals("every call was answered", 24, good.get());
    }
}
