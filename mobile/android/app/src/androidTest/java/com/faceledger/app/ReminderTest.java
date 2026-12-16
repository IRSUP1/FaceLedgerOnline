package com.faceledger.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.service.notification.StatusBarNotification;
import android.util.Log;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.FileInputStream;

/**
 * b093: বাকির রিমাইন্ডার on this Android version — the alarm rings at its time with কল করুন · টাকা পেলাম · পরে,
 * "পরে" moves it, a restart / clock change schedules everything again, the morning list and the "অনেকদিন দেয়নি"
 * notification, and without the exact-alarm permission it still schedules (within ±10 minutes).
 */
@RunWith(AndroidJUnit4.class)
public class ReminderTest {
    private Context c;
    private NotificationManager nm;

    private static void shell(String cmd) {
        try {
            ParcelFileDescriptor pfd = InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand(cmd);
            try (FileInputStream in = new FileInputStream(pfd.getFileDescriptor())) { byte[] b = new byte[4096]; while (in.read(b) > 0) { /* drain */ } }
            pfd.close();
        } catch (Exception e) { Log.i("FLTEST", "REMIND shell failed: " + cmd + " " + e.getMessage()); }
    }

    @Before
    public void setUp() {
        c = InstrumentationRegistry.getInstrumentation().getTargetContext();
        nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 33) shell("pm grant " + c.getPackageName() + " android.permission.POST_NOTIFICATIONS");
        if (Build.VERSION.SDK_INT >= 31 && !BakiReminders.canExact(c)) shell("appops set " + c.getPackageName() + " SCHEDULE_EXACT_ALARM allow");
        BakiReminders.prefs(c).edit().clear().commit();
        nm.cancelAll();
        cancelAlarms();
    }

    // b113: each check leaves nothing behind — an alarm one check set (the ±10-minute one may go off up to 20 minutes
    // later) must not go off inside the next check and re-plan under it
    @After
    public void tearDown() throws Exception {
        BakiReminders.prefs(c).edit().clear().commit();
        cancelAlarms();
        nm.cancelAll();
        Thread.sleep(300); // (a receiver already on its way finishes before the next check starts)
    }
    private void cancelAlarms() {
        android.app.AlarmManager am = (android.app.AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        for (String w : new String[] { "r1", "~morning", "~test" }) { PendingIntent pi = BakiReminders.firePi(c, w, PendingIntent.FLAG_NO_CREATE); if (pi != null) { am.cancel(pi); pi.cancel(); } }
    }
    /** b113: an alarm's receiver plans again (cancels, then sets) on the main thread: wait for it instead of looking once */
    /** b113: both scheduled — at once, or within 3 s (logged, so a slow phone shows up in the CI log) */
    private boolean scheduledSoon() throws Exception {
        if (pending("r1") && pending("~morning")) return true;
        long t = System.currentTimeMillis();
        boolean ok = pendingSoon("r1", 3000) && pendingSoon("~morning", 3000);
        Log.i("FLTEST", "REMIND scheduled again only after " + (System.currentTimeMillis() - t) + " ms: " + ok + why());
        return ok;
    }
    /** b113: what Android holds, for the failure message */
    private String why() {
        String al = "";
        try {
            ParcelFileDescriptor pfd = InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand("dumpsys alarm");
            StringBuilder sb = new StringBuilder();
            try (java.io.BufferedReader r = new java.io.BufferedReader(new java.io.InputStreamReader(new FileInputStream(pfd.getFileDescriptor())))) {
                String line; while ((line = r.readLine()) != null) if (line.contains("flremind")) sb.append(line.trim()).append(" | ");
            }
            pfd.close(); al = sb.length() > 600 ? sb.substring(0, 600) : sb.toString();
        } catch (Exception e) { al = "dumpsys: " + e.getMessage(); }
        return " [r1=" + pending("r1") + " morning=" + pending("~morning") + " exact=" + BakiReminders.canExact(c) + " sdk=" + Build.VERSION.SDK_INT
            + " scheduled=" + BakiReminders.prefs(c).getString("scheduled", "?") + " alarms: " + al + "]";
    }
    private boolean pendingSoon(String what, int ms) throws Exception {
        long end = System.currentTimeMillis() + ms;
        while (System.currentTimeMillis() < end) { if (pending(what)) return true; Thread.sleep(100); }
        return pending(what);
    }

    private JSONObject plan(long at, long morningAt) throws Exception {
        JSONObject labels = new JSONObject().put("channel", "বাকির রিমাইন্ডার").put("call", "কল করুন").put("got", "টাকা পেলাম").put("later", "পরে").put("list", "তালিকা দেখুন");
        JSONObject it = new JSONObject().put("id", "r1").put("cid", "c1").put("at", at).put("tel", "+8801712345678")
                .put("title", "টাকা চাওয়ার সময়: করিম").put("body", "পাতা ১২ · বাকি ৳১,৭০৫");
        JSONObject auto = new JSONObject().put("cid", "c2").put("tel", "+8801610000111").put("wa", "https://wa.me/8801610000111?text=x")
                .put("title", "শুভ ২০ দিন টাকা দেয়নি").put("body", "বাকি ৳৩,১০০");
        JSONObject morning = new JSONObject().put("on", morningAt > 0).put("at", morningAt).put("title", "আজ চাইতে হবে: ২ জন").put("body", "মোট ৳৪,৮০৫")
                .put("lines", new JSONArray().put("পাতা ১২ · করিম — ৳১,৭০৫").put("পাতা ১৩ · শুভ — ৳৩,১০০"));
        return new JSONObject().put("on", true).put("snooze", 60).put("labels", labels).put("items", new JSONArray().put(it)).put("morning", morning).put("auto", new JSONArray().put(auto));
    }
    private void use(JSONObject plan) {
        BakiReminders.prefs(c).edit().putString("plan", plan.toString()).commit();
        BakiReminders.channel(c);
        BakiReminders.schedule(c);
    }
    private StatusBarNotification waitFor(int id, int seconds) throws Exception {
        for (int i = 0; i < seconds * 4; i++) {
            for (StatusBarNotification s : nm.getActiveNotifications()) if (s.getId() == id) return s;
            Thread.sleep(250);
        }
        return null;
    }
    private boolean pending(String what) { return BakiReminders.firePi(c, what, PendingIntent.FLAG_NO_CREATE) != null; }

    @Test
    public void ringsOnTimeWithItsButtons() throws Exception {
        assertTrue("notifications are allowed for the check", nm.areNotificationsEnabled());
        long t0 = System.currentTimeMillis();
        use(plan(t0 + 5000, 0));
        assertTrue("scheduled", pending("r1"));
        Log.i("FLTEST", "REMIND exact=" + BakiReminders.canExact(c) + " sdk=" + Build.VERSION.SDK_INT);
        StatusBarNotification s = waitFor(BakiReminders.nid("r1"), 40);
        assertNotNull("the reminder did not ring within 40 s", s);
        long late = System.currentTimeMillis() - (t0 + 5000);
        Log.i("FLTEST", "REMIND rang " + late + " ms after its time");
        Notification n = s.getNotification();
        assertEquals("টাকা চাওয়ার সময়: করিম", n.extras.getCharSequence(Notification.EXTRA_TITLE).toString());
        assertEquals(3, n.actions.length);
        assertEquals("কল করুন", n.actions[0].title.toString());
        assertEquals("টাকা পেলাম", n.actions[1].title.toString());
        assertEquals("পরে", n.actions[2].title.toString());
        if (Build.VERSION.SDK_INT >= 26) {
            assertEquals(BakiReminders.CH, n.getChannelId());
            assertEquals("বাকির রিমাইন্ডার", nm.getNotificationChannel(BakiReminders.CH).getName().toString());
            assertEquals(NotificationManager.IMPORTANCE_HIGH, nm.getNotificationChannel(BakiReminders.CH).getImportance());
        }
        // rung once: scheduling again (an app start) does not ring it a second time
        nm.cancelAll();
        BakiReminders.schedule(c);
        Thread.sleep(3000);
        assertNull("rang twice", waitFor(BakiReminders.nid("r1"), 1));
    }

    @Test
    public void laterMovesIt() throws Exception {
        long t0 = System.currentTimeMillis();
        use(plan(t0 + 3600000, 0));
        new BakiReminders().onReceive(c, new Intent(c, BakiReminders.class).setAction(BakiReminders.LATER).setData(Uri.parse("flremind://later/r1")));
        JSONArray l = BakiReminders.takeLater(c);
        assertEquals("one পরে", 1, l.length());
        long to = l.getJSONObject(0).getLong("to");
        assertTrue("পরে = 60 minutes", Math.abs(to - (t0 + 3600000)) < 60000);
        assertTrue("পরে: still scheduled", pendingSoon("r1", 3000));
    }

    @Test
    public void restartAndClockChangeScheduleAgain() throws Exception {
        long t0 = System.currentTimeMillis();
        use(plan(t0 + 3600000, t0 + 7200000));
        assertTrue("scheduled", pending("r1") && pending("~morning"));
        // what a restart leaves: nothing scheduled
        android.app.AlarmManager am = (android.app.AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        for (String w : new String[] { "r1", "~morning" }) { PendingIntent pi = BakiReminders.firePi(c, w, PendingIntent.FLAG_NO_CREATE); am.cancel(pi); pi.cancel(); }
        assertTrue("a restart leaves nothing scheduled", !pending("r1") && !pending("~morning"));
        new BootReceiver().onReceive(c, new Intent(Intent.ACTION_BOOT_COMPLETED));
        assertTrue("restart: scheduled again" + why(), scheduledSoon());
        for (String w : new String[] { "r1", "~morning" }) { PendingIntent pi = BakiReminders.firePi(c, w, PendingIntent.FLAG_NO_CREATE); am.cancel(pi); pi.cancel(); }
        new BootReceiver().onReceive(c, new Intent(Intent.ACTION_TIME_CHANGED));
        assertTrue("clock change: scheduled again" + why(), scheduledSoon());
        // turned off: everything cancelled
        use(plan(t0 + 3600000, t0 + 7200000).put("on", false));
        assertTrue("off: nothing left", !pending("r1") && !pending("~morning"));
    }

    @Test
    public void morningListAndLongUnpaid() throws Exception {
        use(plan(System.currentTimeMillis() + 3600000, System.currentTimeMillis() + 4000));
        StatusBarNotification m = waitFor(BakiReminders.NID_MORNING, 40);
        assertNotNull("the morning list did not come", m);
        assertEquals("আজ চাইতে হবে: ২ জন", m.getNotification().extras.getCharSequence(Notification.EXTRA_TITLE).toString());
        assertEquals("তালিকা দেখুন", m.getNotification().actions[0].title.toString());
        StatusBarNotification a = waitFor(BakiReminders.autoNid("c2"), 5);
        assertNotNull("the অনেকদিন দেয়নি notification did not come", a);
        assertEquals(2, a.getNotification().actions.length);
        assertEquals("WhatsApp", a.getNotification().actions[1].title.toString());
        // and the morning list is set for tomorrow
        assertTrue("the morning list is set for tomorrow", pendingSoon("~morning", 5000));
        // not the same customer again the next morning (at most about once a week)
        nm.cancelAll();
        // (b109: the alarm's receiver posts the notification, then saves "asked c2 at"; give it that moment — on a slow
        //  emulator the check could run in between and see c2 as never asked)
        Thread.sleep(1500);
        BakiReminders.showMorning(c, BakiReminders.plan(c));
        assertNull("the same customer again the next morning", waitFor(BakiReminders.autoNid("c2"), 2));
    }

    @Test
    public void withoutExactAlarmsItStillSchedules() throws Exception {
        // (taking the "Alarms & reminders" permission away would stop the app's process, so the check takes
        // the same path through a switch instead: setWindow, within ±10 minutes)
        BakiReminders.exactForTest = false;
        try {
            long t0 = System.currentTimeMillis();
            use(plan(t0 + 4000, 0));
            assertTrue("scheduled within ±10 minutes", pending("r1"));
            Log.i("FLTEST", "REMIND without exact alarms: scheduled");
        } finally {
            BakiReminders.exactForTest = null;
        }
    }
}
