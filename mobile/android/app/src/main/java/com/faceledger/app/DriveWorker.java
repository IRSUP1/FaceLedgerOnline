package com.faceledger.app;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import org.json.JSONObject;

/** 11 PM: send the latest encrypted backup to the owner's Google Drive (app open or closed). */
public class DriveWorker extends Worker {
    public DriveWorker(@NonNull Context c, @NonNull WorkerParameters p) { super(c, p); }

    @NonNull
    @Override
    public Result doWork() {
        Context c = getApplicationContext();
        if (!DriveBackup.prefs(c).getBoolean("connected", false)) return Result.success();
        JSONObject r = DriveBackup.uploadNow(c, false);
        if (r.optBoolean("ok")) return Result.success();
        // a network hiccup: try again a little later (at most 3 times tonight); a sign-in problem waits for the owner
        String err = r.optString("error", "");
        if (getRunAttemptCount() < 3 && !err.contains("Sign in") && !err.contains("Nothing to back up")) return Result.retry();
        return Result.success();
    }
}
