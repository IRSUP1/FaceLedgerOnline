package com.faceledger.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioManager;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import androidx.core.app.NotificationCompat;
import java.io.File;

/**
 * b083: ভয়েস নোট — records the shopkeeper's voice memo as AAC (M4A), mono, 32 kbps, in a foreground service,
 * so it keeps recording with the screen off or the app in the background ("FaceLedger রেকর্ড করছে · থামান").
 *
 *  - at most 10 minutes (then it saves by itself); under 1 second is thrown away
 *  - a phone call pauses it (Android 7+; older phones stop and save), the shopkeeper resumes or saves after
 *  - the finished recording waits in "done" until the page has made its note (vnAck), so a recording stopped
 *    from the notification while the page was asleep is never lost
 *  - files: the app's private storage, filesDir/voicenotes/(id) (no other app can read them)
 */
public class VoiceNoteService extends Service {
    static final String CH = "fl_voicenote";
    static final int NOTIF_ID = 4711;
    static final long MAX_MS = 10 * 60 * 1000L;
    static final String ACTION_START = "start", ACTION_STOP = "stop";

    static volatile VoiceNoteService live;

    private MediaRecorder mr;
    private String id = "";
    private File file;
    private long segStart; // elapsedRealtime when the running part began
    private long acc;      // ms recorded before it
    private boolean paused, pausedByCall;
    private String text = "FaceLedger রেকর্ড করছে", stopLabel = "থামান", pausedText = "রেকর্ড থামানো আছে";
    private final Handler h = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock wl;

    static File dir(Context c) { File d = new File(c.getFilesDir(), "voicenotes"); if (!d.exists()) d.mkdirs(); return d; }
    static File fileOf(Context c, String id) { return new File(dir(c), id.replaceAll("[^A-Za-z0-9_.-]", "_")); }
    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("fl_voicenote", MODE_PRIVATE); }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String a = intent != null ? intent.getAction() : null;
        if (ACTION_STOP.equals(a)) { finish(false, "notification"); return START_NOT_STICKY; }
        if (!ACTION_START.equals(a) || mr != null) return START_NOT_STICKY;
        id = intent.getStringExtra("id"); if (id == null) id = "vn_" + System.currentTimeMillis();
        if (intent.getStringExtra("text") != null) text = intent.getStringExtra("text");
        if (intent.getStringExtra("stop") != null) stopLabel = intent.getStringExtra("stop");
        if (intent.getStringExtra("paused") != null) pausedText = intent.getStringExtra("paused");
        try {
            Notification n = notification(false);
            if (Build.VERSION.SDK_INT >= 30) startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            else startForeground(NOTIF_ID, n);
        } catch (Exception e) {
            prefs(this).edit().putString("error", "fgs: " + e.getMessage()).apply();
            stopSelf(); return START_NOT_STICKY;
        }
        try {
            file = fileOf(this, id);
            mr = Build.VERSION.SDK_INT >= 31 ? new MediaRecorder(this) : new MediaRecorder();
            mr.setAudioSource(MediaRecorder.AudioSource.MIC);
            mr.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            mr.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            mr.setAudioChannels(1);
            mr.setAudioSamplingRate(22050);
            mr.setAudioEncodingBitRate(32000);
            mr.setMaxDuration((int) MAX_MS);
            mr.setOutputFile(file.getAbsolutePath());
            mr.setOnInfoListener((r, what, extra) -> { if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED) h.post(() -> finish(false, "limit")); });
            mr.setOnErrorListener((r, what, extra) -> h.post(() -> finish(false, "error")));
            mr.prepare();
            mr.start();
        } catch (Exception e) {
            prefs(this).edit().putString("error", "mic: " + e.getMessage()).apply();
            if (mr != null) { try { mr.release(); } catch (Exception ignored) { /* */ } mr = null; }
            if (file != null) file.delete();
            stopForeground(true); stopSelf(); return START_NOT_STICKY;
        }
        prefs(this).edit().remove("error").apply();
        segStart = SystemClock.elapsedRealtime(); acc = 0; paused = false; pausedByCall = false;
        try {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "faceledger:voicenote");
            wl.acquire(MAX_MS + 60000);
        } catch (Exception ignored) { /* the service still records */ }
        live = this;
        h.postDelayed(watchCalls, 500);
        return START_NOT_STICKY;
    }

    /** A phone call (or a WhatsApp / IMO call) takes the microphone: pause, and say so in the notification. */
    private final Runnable watchCalls = new Runnable() {
        @Override public void run() {
            if (mr == null) return;
            try {
                AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
                int m = am.getMode();
                boolean inCall = m == AudioManager.MODE_IN_CALL || m == AudioManager.MODE_IN_COMMUNICATION || m == AudioManager.MODE_RINGTONE;
                if (inCall && !paused) {
                    if (Build.VERSION.SDK_INT >= 24) { pause(); pausedByCall = true; }
                    else { finish(false, "call"); return; }
                }
            } catch (Exception ignored) { /* keep recording */ }
            h.postDelayed(this, 500);
        }
    };

    long ms() { return acc + (paused || mr == null ? 0 : SystemClock.elapsedRealtime() - segStart); }
    int amp() { try { return mr != null && !paused ? mr.getMaxAmplitude() : 0; } catch (Exception e) { return 0; } }
    String id() { return id; }
    boolean paused() { return paused; }
    boolean pausedByCall() { return pausedByCall; }

    boolean pause() {
        if (mr == null || paused || Build.VERSION.SDK_INT < 24) return false;
        try { mr.pause(); } catch (Exception e) { return false; }
        acc += SystemClock.elapsedRealtime() - segStart; paused = true;
        update();
        return true;
    }
    boolean resume() {
        if (mr == null || !paused || Build.VERSION.SDK_INT < 24) return false;
        try { mr.resume(); } catch (Exception e) { return false; }
        segStart = SystemClock.elapsedRealtime(); paused = false; pausedByCall = false;
        update();
        return true;
    }

    /** Stop. Kept (as "done", until the page makes its note) unless discarded or under 1 second. */
    synchronized long finish(boolean discard, String reason) {
        if (mr == null) { stopSelf(); return 0; }
        long total = Math.min(MAX_MS, ms());
        boolean ok = true;
        try { mr.stop(); } catch (Exception e) { ok = false; } // (no audio at all: stop() throws)
        try { mr.release(); } catch (Exception ignored) { /* */ }
        mr = null;
        h.removeCallbacks(watchCalls);
        if (wl != null && wl.isHeld()) { try { wl.release(); } catch (Exception ignored) { /* */ } }
        if (discard || !ok || total < 1000) {
            if (file != null) file.delete();
            total = 0;
        } else {
            prefs(this).edit().putString("done_id", id).putLong("done_ms", total).putString("done_reason", reason).apply();
        }
        live = null;
        try { stopForeground(true); } catch (Exception ignored) { /* */ }
        stopSelf();
        FLDevicePlugin p = FLDevicePlugin.live();
        if (p != null) p.voiceNoteDone(id, total, reason);
        return total;
    }

    private void update() {
        try { ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(NOTIF_ID, notification(paused)); } catch (Exception ignored) { /* */ }
    }

    private Notification notification(boolean isPaused) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CH) == null) {
            NotificationChannel ch = new NotificationChannel(CH, "ভয়েস নোট", NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (open == null) open = new Intent(this, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pOpen = PendingIntent.getActivity(this, 4712, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Intent stop = new Intent(this, VoiceNoteService.class).setAction(ACTION_STOP);
        PendingIntent pStop = PendingIntent.getService(this, 4713, stop, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(this, CH)
                .setSmallIcon(R.drawable.ic_stat_watch)
                .setContentTitle(isPaused ? pausedText : text)
                .setContentText(stopLabel)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setUsesChronometer(!isPaused)
                .setWhen(System.currentTimeMillis() - ms())
                .setContentIntent(pOpen)
                .addAction(0, stopLabel, pStop)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setCategory(NotificationCompat.CATEGORY_SERVICE)
                .build();
    }

    @Override
    public void onDestroy() {
        if (mr != null) finish(false, "destroyed");
        super.onDestroy();
    }
}
