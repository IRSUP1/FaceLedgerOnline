package com.faceledger.app;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * b093: বাকির রিমাইন্ডার — local notifications only (no internet, no SMS, no server).
 *
 * The page keeps its plan here (remindPlan): the reminders still to come, tomorrow morning's list and the
 * "অনেকদিন দেয়নি / বেশি বাকি" customers, with every text already written in the shop's language. This class
 * schedules them with AlarmManager — at the exact time when Android allows it (setExactAndAllowWhileIdle,
 * SCHEDULE_EXACT_ALARM), otherwise within ±10 minutes (setWindow) — and schedules them again after a restart,
 * an app update, a clock / time-zone change (BootReceiver) and every time the app starts (the page re-sends).
 *
 * A reminder's buttons: কল করুন (the dialer, number typed in) · টাকা পেলাম (the app, at the আদায় sheet) ·
 * পরে (later: kept here until the app opens and takes it). The morning list: তালিকা দেখুন.
 */
public class BakiReminders extends BroadcastReceiver {
    static final String CH = "fl_baki";
    static final String FIRE = "com.faceledger.app.REMIND_FIRE";
    static final String LATER = "com.faceledger.app.REMIND_LATER";
    static final int NID_MORNING = 6999;
    static final long WEEK = 6L * 86400000L + 12L * 3600000L; // (an auto notification at most about once a week)

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("fl_remind", Context.MODE_PRIVATE); }

    static JSONObject plan(Context c) {
        try { return new JSONObject(prefs(c).getString("plan", "{}")); } catch (Exception e) { return new JSONObject(); }
    }
    static JSONObject map(Context c, String key) {
        try { return new JSONObject(prefs(c).getString(key, "{}")); } catch (Exception e) { return new JSONObject(); }
    }
    static String label(JSONObject plan, String k, String d) {
        JSONObject l = plan.optJSONObject("labels");
        String v = l == null ? "" : l.optString(k, "");
        return v.isEmpty() ? d : v;
    }

    static int nid(String id) { return 7000 + Math.abs((id == null ? "" : id).hashCode() % 1900); }
    static int autoNid(String cid) { return 9000 + Math.abs((cid == null ? "" : cid).hashCode() % 900); }

    static PendingIntent firePi(Context c, String what, int flags) {
        Intent i = new Intent(c, BakiReminders.class).setAction(FIRE).setData(Uri.parse("flremind://fire/" + Uri.encode(what)));
        return PendingIntent.getBroadcast(c, 0, i, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Can this phone ring at the exact minute? (Android 12+: the "Alarms & reminders" switch.) */
    static volatile Boolean exactForTest = null; // (the phone check: the ±10-minute path without touching the permission)
    static boolean canExact(Context c) {
        if (exactForTest != null) return exactForTest;
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        return am != null && am.canScheduleExactAlarms();
    }

    static void alarm(Context c, long at, PendingIntent pi, boolean exactOnly) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        try {
            if (canExact(c)) {
                if (Build.VERSION.SDK_INT >= 23) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                else am.setExact(AlarmManager.RTC_WAKEUP, at, pi);
            } else if (exactOnly) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi); // (the 10-second test: as soon as Android lets it)
            } else {
                am.setWindow(AlarmManager.RTC_WAKEUP, Math.max(System.currentTimeMillis(), at - 600000L), 1200000L, pi); // ±10 minutes
            }
        } catch (SecurityException e) {
            am.setWindow(AlarmManager.RTC_WAKEUP, Math.max(System.currentTimeMillis(), at - 600000L), 1200000L, pi);
        }
    }

    /** When a reminder rings: "পরে" moves it. */
    static long whenOf(JSONObject later, JSONObject it) {
        long at = it.optLong("at", 0);
        long s = later.optLong(it.optString("id"), 0);
        return s > 0 ? s : at;
    }

    /** The next morning-list time after now (the page sends the next one; it repeats daily here). */
    static long nextMorning(JSONObject plan, long now) {
        JSONObject m = plan.optJSONObject("morning");
        long at = m == null ? 0 : m.optLong("at", 0);
        if (at <= 0) return 0;
        while (at <= now) at += 86400000L;
        return at;
    }

    /** Cancel what was scheduled before and schedule the plan again. */
    static void schedule(Context c) {
        SharedPreferences p = prefs(c);
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        try {
            JSONArray old = new JSONArray(p.getString("scheduled", "[]"));
            for (int i = 0; i < old.length(); i++) {
                PendingIntent pi = firePi(c, old.optString(i), PendingIntent.FLAG_NO_CREATE);
                if (pi != null) { am.cancel(pi); pi.cancel(); }
            }
        } catch (Exception ignored) { /* nothing to cancel */ }
        JSONArray done = new JSONArray();
        JSONObject plan = plan(c);
        if (plan.optBoolean("on", false)) {
            long now = System.currentTimeMillis();
            JSONObject later = map(c, "later"), shown = map(c, "shown");
            JSONArray items = plan.optJSONArray("items");
            for (int i = 0; items != null && i < items.length(); i++) {
                JSONObject it = items.optJSONObject(i);
                if (it == null) continue;
                long at = whenOf(later, it);
                if (at <= now - 60000L) continue;
                String id = it.optString("id");
                if (shown.optLong(id, 0) == at) continue; // (already rung at this time)
                alarm(c, Math.max(at, now + 1000L), firePi(c, id, PendingIntent.FLAG_UPDATE_CURRENT), false);
                done.put(id);
            }
            JSONObject m = plan.optJSONObject("morning");
            if (m != null && m.optBoolean("on", false)) {
                long at = nextMorning(plan, now);
                if (at > 0) { alarm(c, at, firePi(c, "~morning", PendingIntent.FLAG_UPDATE_CURRENT), false); done.put("~morning"); }
            }
        }
        p.edit().putString("scheduled", done.toString()).putLong("scheduledAt", System.currentTimeMillis()).apply();
    }

    static void channel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CH, label(plan(c), "channel", "বাকির রিমাইন্ডার"), NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription(label(plan(c), "channelHelp", ""));
        ch.enableVibration(true);
        nm.createNotificationChannel(ch);
    }

    static PendingIntent openApp(Context c, String open, int req) {
        Intent i = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("fl_open", open);
        return PendingIntent.getActivity(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    static PendingIntent view(Context c, String url, int req) {
        Intent i = new Intent(url.startsWith("tel:") ? Intent.ACTION_DIAL : Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, req, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static NotificationCompat.Builder base(Context c, String title, String body) {
        return new NotificationCompat.Builder(c, CH)
                .setSmallIcon(R.drawable.ic_stat_watch)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setAutoCancel(true);
    }
    private static void post(Context c, int id, NotificationCompat.Builder b) {
        channel(c);
        if (!NotificationManagerCompat.from(c).areNotificationsEnabled()) return;
        try { NotificationManagerCompat.from(c).notify(id, b.build()); } catch (SecurityException ignored) { /* permission taken away */ }
    }

    /** One customer's reminder: কল করুন · টাকা পেলাম · পরে. */
    static void showItem(Context c, JSONObject plan, JSONObject it) {
        String id = it.optString("id"), cid = it.optString("cid"), phone = it.optString("tel", "");
        int n = nid(id);
        NotificationCompat.Builder b = base(c, it.optString("title"), it.optString("body"))
                .setContentIntent(openApp(c, "cust:" + cid, n));
        if (!phone.isEmpty()) b.addAction(0, label(plan, "call", "কল করুন"), view(c, "tel:" + phone, n + 20000));
        b.addAction(0, label(plan, "got", "টাকা পেলাম"), openApp(c, "pay:" + cid, n + 40000));
        if (!it.optBoolean("test", false)) {
            Intent l = new Intent(c, BakiReminders.class).setAction(LATER).setData(Uri.parse("flremind://later/" + Uri.encode(id)));
            b.addAction(0, label(plan, "later", "পরে"), PendingIntent.getBroadcast(c, n, l, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        post(c, n, b);
    }

    /** The morning list (তালিকা দেখুন), then a few "অনেকদিন দেয়নি / বেশি বাকি" customers (কল · WhatsApp). */
    static void showMorning(Context c, JSONObject plan) {
        JSONObject m = plan.optJSONObject("morning");
        if (m == null || !m.optBoolean("on", false)) return;
        JSONArray lines = m.optJSONArray("lines");
        if (lines != null && lines.length() > 0) {
            NotificationCompat.InboxStyle st = new NotificationCompat.InboxStyle().setBigContentTitle(m.optString("title"));
            for (int i = 0; i < lines.length() && i < 7; i++) st.addLine(lines.optString(i));
            if (lines.length() > 7) st.setSummaryText(m.optString("more", ""));
            PendingIntent open = openApp(c, "today", NID_MORNING);
            NotificationCompat.Builder b = base(c, m.optString("title"), m.optString("body")).setStyle(st).setContentIntent(open)
                    .addAction(0, label(plan, "list", "তালিকা দেখুন"), open);
            post(c, NID_MORNING, b);
        }
        JSONArray auto = plan.optJSONArray("auto");
        JSONObject last = map(c, "autoLast");
        long now = System.currentTimeMillis();
        boolean changed = false;
        for (int i = 0; auto != null && i < auto.length(); i++) {
            JSONObject a = auto.optJSONObject(i);
            if (a == null) continue;
            String cid = a.optString("cid");
            if (now - last.optLong(cid, 0) < WEEK) continue;
            int n = autoNid(cid);
            NotificationCompat.Builder b = base(c, a.optString("title"), a.optString("body")).setContentIntent(openApp(c, "cust:" + cid, n));
            if (!a.optString("tel").isEmpty()) b.addAction(0, label(plan, "call", "কল"), view(c, "tel:" + a.optString("tel"), n + 20000));
            if (!a.optString("wa").isEmpty()) b.addAction(0, "WhatsApp", view(c, a.optString("wa"), n + 40000));
            post(c, n, b);
            try { last.put(cid, now); changed = true; } catch (Exception ignored) { /* */ }
        }
        if (changed) prefs(c).edit().putString("autoLast", last.toString()).apply();
    }

    static JSONObject findItem(JSONObject plan, String id) {
        JSONArray items = plan.optJSONArray("items");
        for (int i = 0; items != null && i < items.length(); i++) { JSONObject it = items.optJSONObject(i); if (it != null && id.equals(it.optString("id"))) return it; }
        return null;
    }

    /** "পরে": the snooze the shop chose (minutes), or tomorrow morning. */
    static long laterAt(JSONObject plan, long now) {
        int min = plan.optInt("snooze", 60);
        if (min > 0) return now + min * 60000L;
        long m = nextMorning(plan, now);
        return m > 0 ? m : now + 3600000L;
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        String a = intent.getAction();
        Uri d = intent.getData();
        String what = d == null ? "" : Uri.decode(String.valueOf(d.getLastPathSegment()));
        JSONObject plan = plan(c);
        if (FIRE.equals(a)) {
            try {
                if ("~morning".equals(what)) showMorning(c, plan);
                else if ("~test".equals(what)) {
                    try { showItem(c, plan, new JSONObject(prefs(c).getString("test", "{}")).put("test", true)); } catch (Exception ignored) { /* */ }
                } else {
                    JSONObject it = findItem(plan, what);
                    if (it != null && plan.optBoolean("on", false)) {
                        showItem(c, plan, it);
                        JSONObject shown = map(c, "shown");
                        try { shown.put(what, whenOf(map(c, "later"), it)); } catch (Exception ignored) { /* */ }
                        prefs(c).edit().putString("shown", shown.toString()).apply();
                    }
                }
            } finally { if (!"~test".equals(what)) schedule(c); } // (the morning list: again tomorrow)
        } else if (LATER.equals(a)) {
            NotificationManagerCompat.from(c).cancel(nid(what));
            JSONObject later = map(c, "later");
            try { later.put(what, laterAt(plan, System.currentTimeMillis())); } catch (Exception ignored) { /* */ }
            prefs(c).edit().putString("later", later.toString()).apply();
            schedule(c);
        }
    }

    /** The 10-second test from the settings. */
    static void test(Context c, JSONObject item) {
        prefs(c).edit().putString("test", item.toString()).apply();
        channel(c);
        alarm(c, System.currentTimeMillis() + 10000L, firePi(c, "~test", PendingIntent.FLAG_UPDATE_CURRENT), true);
    }

    /** Snoozes ("পরে") the app has not taken yet: [{id, to}], then forgotten here. */
    static JSONArray takeLater(Context c) {
        JSONObject later = map(c, "later");
        JSONArray out = new JSONArray();
        java.util.Iterator<String> k = later.keys();
        while (k.hasNext()) {
            String id = k.next();
            try { out.put(new JSONObject().put("id", id).put("to", later.optLong(id))); } catch (Exception ignored) { /* */ }
        }
        return out;
    }
    static void clearLater(Context c) { prefs(c).edit().putString("later", "{}").apply(); }
}
