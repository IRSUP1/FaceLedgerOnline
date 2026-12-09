package com.faceledger.app;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import org.json.JSONObject;

/** 11 PM: send the newest staged (already encrypted) backup to FaceLedger ক্লাউড — only if the data changed. */
public class CloudWorker extends Worker {
    public CloudWorker(@NonNull Context c, @NonNull WorkerParameters p) { super(c, p); }

    @NonNull
    @Override
    public Result doWork() {
        Context c = getApplicationContext();
        if (!CloudBackup.configured(c) || CloudBackup.user(c) == null) return Result.success();
        JSONObject r = CloudBackup.uploadNow(c);
        if (r.optBoolean("ok")) return Result.success();
        // a network hiccup: try again a little later (at most 3 times tonight); sign-in / nothing staged waits
        String err = r.optString("error", "");
        if (getRunAttemptCount() < 3 && ("offline".equals(err) || "failed".equals(err))) return Result.retry();
        return Result.success();
    }
}
