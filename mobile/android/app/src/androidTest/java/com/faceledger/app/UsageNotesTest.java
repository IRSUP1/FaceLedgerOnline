package com.faceledger.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.util.Log;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.json.JSONObject;
import org.junit.After;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.util.concurrent.atomic.AtomicReference;

/** b134: the app's own crash notes, in the shipped (R8) build: type, class and line; never the message; the old handler goes on. */
@RunWith(AndroidJUnit4.class)
public class UsageNotesTest {
    private static final String SECRET = "Rahim Store 01712345678 owes 777.77 at /data/user/0/shop.db";
    private final Context c = InstrumentationRegistry.getInstrumentation().getTargetContext();

    @After
    public void off() { UsageNotes.busy.set(false); UsageNotes.consent(c, false); }

    /** A crash in our own code, wrapped the way Android wraps them, with a shop's data in the messages. */
    private static Throwable crash() {
        try { CloudBackup.prefs(null); } catch (NullPointerException e) { return new RuntimeException(SECRET, new IllegalStateException(SECRET, e)); }
        throw new AssertionError("no crash");
    }

    @Test
    public void typeClassAndLineOnly() throws Exception {
        UsageNotes.consent(c, false);
        UsageNotes.note(c, crash());
        assertFalse("switch off: nothing is written", UsageNotes.file(c).exists());
        UsageNotes.consent(c, true);
        UsageNotes.note(c, crash());
        UsageNotes.note(c, new IllegalArgumentException(SECRET));
        JSONObject r = new JSONObject(UsageNotes.take(c).toString());
        Log.i("FLTEST", "USAGE notes " + r);
        assertFalse("nothing of the message: " + r, r.toString().matches("(?s).*(Rahim|0171|777|/data).*"));
        assertEquals(2, r.getJSONArray("notes").length());
        JSONObject n = r.getJSONArray("notes").getJSONObject(0);
        assertEquals("java.lang.NullPointerException", n.getString("kind"));
        String line = InstrumentationRegistry.getArguments().getString("crashLine", "0");
        assertEquals("the class and the line in the source", "CloudBackup:" + line, n.getString("place"));
        assertTrue(n.getString("day").matches("\\d{4}-\\d\\d-\\d\\d") && n.getInt("build") > 0 && n.getString("android").matches("\\d{1,2}(\\.\\d)?"));
        assertEquals("taken once", 0, UsageNotes.take(c).getJSONArray("notes").length());
        UsageNotes.note(c, crash());
        UsageNotes.consent(c, false);
        assertFalse("switched off: deleted at once", UsageNotes.file(c).exists());
    }

    @Test
    public void theOldHandlerAlwaysGoesOn() throws Exception {
        Thread.UncaughtExceptionHandler before = Thread.getDefaultUncaughtExceptionHandler();
        assertNotNull("the app has its handler from the start", before);
        AtomicReference<Throwable> got = new AtomicReference<>();
        try {
            UsageNotes.consent(c, true);
            Throwable e = crash();
            Thread.setDefaultUncaughtExceptionHandler((t, x) -> got.set(x));
            UsageNotes.busy.set(false);
            UsageNotes.install(c);
            Thread.getDefaultUncaughtExceptionHandler().uncaughtException(Thread.currentThread(), e);
            assertSame("the old handler gets the same crash", e, got.get());
            assertTrue("and the note is there", UsageNotes.file(c).length() > 0);
            // the note cannot be written: the crash still goes to the old handler, once, with no second crash
            assertTrue(UsageNotes.file(c).delete() && UsageNotes.file(c).mkdir());
            got.set(null);
            Thread.setDefaultUncaughtExceptionHandler((t, x) -> { assertTrue("once", got.get() == null); got.set(x); });
            UsageNotes.busy.set(false);
            UsageNotes.install(c);
            Thread.getDefaultUncaughtExceptionHandler().uncaughtException(Thread.currentThread(), e);
            assertSame(e, got.get());
            assertTrue(UsageNotes.file(c).delete());
        } finally { Thread.setDefaultUncaughtExceptionHandler(before); }
    }
}
