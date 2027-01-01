package com.faceledger.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;

import android.Manifest;
import android.app.Instrumentation;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;
import android.util.Log;

import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

/**
 * b136: the camera switched on and off quickly. Android closes an app whose service is stopped between
 * startForegroundService and startForeground: this test's own process would go with it.
 */
@RunWith(AndroidJUnit4.class)
public class WatchSwitchTest {
    private final Instrumentation inst = InstrumentationRegistry.getInstrumentation();
    private final Context c = inst.getTargetContext();
    private ActivityScenario<MainActivity> page;

    private void on() { FLWatchService.on(c, FLWatchService.prefs(c).edit(), false, false); }
    private void off() { FLWatchService.off(c, FLWatchService.prefs(c).edit()); }

    private boolean notice(int id) {
        for (StatusBarNotification n : c.getSystemService(NotificationManager.class).getActiveNotifications()) if (n.getId() == id) return true;
        return false;
    }

    /** the service and its notification are (not) there within 5 s, and it stays so */
    private void ends(boolean up, String what) {
        long t0 = SystemClock.elapsedRealtime();
        while ((FLWatchService.running != up || notice(FLWatchService.ID_WATCH) != up) && SystemClock.elapsedRealtime() - t0 < 5000) SystemClock.sleep(50);
        long ms = SystemClock.elapsedRealtime() - t0;
        SystemClock.sleep(700);
        assertEquals(what + ": the service", up, FLWatchService.running);
        assertEquals(what + ": its notification", up, notice(FLWatchService.ID_WATCH));
        assertFalse(what + ": no \"stopped watching\" notification", notice(FLWatchService.ID_RESUME));
        Log.i("FLTEST", "SWITCH " + what + (up ? ": up after " : ": gone after ") + ms + " ms");
    }

    @Before
    public void open() {
        if (Build.VERSION.SDK_INT >= 33) inst.getUiAutomation().grantRuntimePermission(c.getPackageName(), Manifest.permission.POST_NOTIFICATIONS);
        page = ActivityScenario.launch(MainActivity.class);
        SystemClock.sleep(15000); // (the page says once at its start that nothing is to be watched)
        off();
        ends(false, "start");
    }

    @After
    public void shut() { off(); SystemClock.sleep(500); page.close(); }

    @Test
    public void onOffQuickly() {
        for (int gap : new int[]{100, 0, 20, 130}) {
            for (int i = 0; i < 20; i++) { on(); SystemClock.sleep(gap); off(); SystemClock.sleep(gap); }
            ends(false, "20 times on, off, " + gap + " ms apart");
        }
    }

    @Test
    public void onOffOnQuickly() {
        for (int gap : new int[]{100, 0, 20}) {
            for (int i = 0; i < 20; i++) { on(); SystemClock.sleep(gap); off(); SystemClock.sleep(gap); on(); SystemClock.sleep(gap); }
            ends(true, "20 times on, off, on, " + gap + " ms apart");
            off();
            ends(false, "then off");
        }
    }

    /** From many threads at once, as the page's calls and the service's own start come. */
    @Test
    public void fromTwoThreads() throws Exception {
        Thread a = new Thread(() -> { for (int i = 0; i < 40; i++) { on(); SystemClock.sleep(7); } });
        Thread b = new Thread(() -> { for (int i = 0; i < 40; i++) { off(); SystemClock.sleep(9); } });
        a.start(); b.start(); a.join(); b.join();
        on(); ends(true, "two threads, then on");
        off(); ends(false, "two threads, then off");
    }

    /** Android brings the service back (or a start comes late) while watching is off: it ends by itself. */
    @Test
    public void startedWhileOff() {
        FLWatchService.prefs(c).edit().putBoolean("watch", false).commit();
        c.startService(new Intent(c, FLWatchService.class));
        ends(false, "started while off");
    }
}
