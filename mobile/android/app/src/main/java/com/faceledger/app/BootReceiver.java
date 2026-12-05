package com.faceledger.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** After the phone restarts (or the app is updated): schedule the night summary, start watching the counter again. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent intent) {
        String a = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(a) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)
                && !"android.intent.action.QUICKBOOT_POWERON".equals(a)) return;
        DaySummary.schedule(c); // the night summary, if it is on
        if (!FLWatchService.prefs(c).getBoolean("watch", false)) return;
        FLWatchService.reopen(c);
    }
}
