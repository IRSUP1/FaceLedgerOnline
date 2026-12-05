package com.faceledger.app;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONArray;

/**
 * The night summary: a local notification (no internet, no SMS) at the time the owner set, default
 * 10 PM, with the day's Sales · Cash in · Baki given · Baki collected. The page keeps the latest
 * numbers here (daySummary) whenever they change, so the notification works with the app closed.
 * Skipped when there were no sales that day. Tapping it opens Close the day. Survives restarts:
 * BootReceiver schedules it again.
 */
public class DaySummary extends BroadcastReceiver {
    static final String CH = "fl_summary";
    static final int NID = 4242;
    private static final String ACTION = "com.faceledger.app.DAY_SUMMARY";

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("fl_summary", Context.MODE_PRIVATE); }

    /** Bangladesh date, the same day key the page uses (UTC+6). */
    static String today() {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("GMT+06:00"));
        return f.format(new Date());
    }

    /** (Re)schedule the next notification, or cancel it when it is off. */
    static void schedule(Context c) {
        SharedPreferences p = prefs(c);
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = PendingIntent.getBroadcast(c, 4243, new Intent(c, DaySummary.class).setAction(ACTION),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        am.cancel(pi);
        if (!p.getBoolean("on", false)) return;
        Calendar at = Calendar.getInstance();
        at.set(Calendar.HOUR_OF_DAY, p.getInt("hour", 22));
        at.set(Calendar.MINUTE, p.getInt("minute", 0));
        at.set(Calendar.SECOND, 0);
        at.set(Calendar.MILLISECOND, 0);
        if (at.getTimeInMillis() <= System.currentTimeMillis() + 5000) at.add(Calendar.DAY_OF_YEAR, 1);
        // no exact-alarm permission needed: Android may deliver it a few minutes late while dozing
        if (Build.VERSION.SDK_INT >= 23) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at.getTimeInMillis(), pi);
        else am.set(AlarmManager.RTC_WAKEUP, at.getTimeInMillis(), pi);
    }

    static void channel(Context c, String name) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CH, name == null || name.isEmpty() ? "Daily summary" : name, NotificationManager.IMPORTANCE_DEFAULT);
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        try { show(c); } finally { schedule(c); } // and again tomorrow
    }

    /** Post tonight's summary if today had sales. */
    static void show(Context c) {
        SharedPreferences p = prefs(c);
        if (!p.getBoolean("on", false)) return;
        if (!today().equals(p.getString("day", "")) || p.getLong("sales", 0) <= 0) return; // no sales today: nothing to say
        channel(c, p.getString("channel", "Daily summary"));
        if (!NotificationManagerCompat.from(c).areNotificationsEnabled()) return;
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("fl_open", "closeday");
        PendingIntent pi = PendingIntent.getActivity(c, 4244, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.InboxStyle style = new NotificationCompat.InboxStyle();
        try {
            JSONArray lines = new JSONArray(p.getString("lines", "[]"));
            for (int i = 0; i < lines.length(); i++) style.addLine(lines.optString(i));
        } catch (Exception ignored) { /* the one-line body is shown */ }
        String title = p.getString("title", "Today's hisab");
        style.setBigContentTitle(title);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CH)
                .setSmallIcon(R.drawable.ic_stat_watch)
                .setContentTitle(title)
                .setContentText(p.getString("body", ""))
                .setStyle(style)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setAutoCancel(true)
                .setContentIntent(pi);
        String act = p.getString("open", "");
        if (!act.isEmpty()) b.addAction(0, act, pi);
        try { NotificationManagerCompat.from(c).notify(NID, b.build()); } catch (SecurityException ignored) { /* permission removed */ }
    }
}
