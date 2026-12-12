package com.faceledger.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** After the phone restarts (or the app is updated): schedule the night summary and the baki reminders, start watching the counter again. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent intent) {
        String a = intent.getAction();
        // b093: a clock / time-zone change, or the "Alarms & reminders" switch: the baki reminders again
        if (Intent.ACTION_TIME_CHANGED.equals(a) || Intent.ACTION_TIMEZONE_CHANGED.equals(a)
                || "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED".equals(a)) { BakiReminders.schedule(c); DaySummary.schedule(c); return; }
        if (!Intent.ACTION_BOOT_COMPLETED.equals(a) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)
                && !"android.intent.action.QUICKBOOT_POWERON".equals(a)) return;
        DaySummary.schedule(c); // the night summary, if it is on
        BakiReminders.schedule(c); // b093: the baki reminders
        if (!FLWatchService.prefs(c).getBoolean("watch", false)) return;
        FLWatchService.reopen(c);
    }
}
