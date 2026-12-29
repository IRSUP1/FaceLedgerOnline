package com.faceledger.app;

import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * b134: FaceLedger's own crash notes, only while the shopkeeper's answer is হ্যাঁ. A crash leaves one short line in the
 * app's private storage: day | build | Android version | exception type | class and line of our own code. The message
 * text is never read. The page collects the lines on a later start (FLDevicePlugin.usageNotes) and sends them as counts
 * with the day's usage. Whatever goes wrong in here, the crash goes on exactly as it would have without it.
 */
final class UsageNotes {
    private static final String FILE = "usage-crashes.txt", ANR_SEEN = "usageExitSeen", OURS = "com.faceledger.app.";
    private static final int MAX_FILE = 4000; // bytes: about 40 crashes
    static final AtomicBoolean busy = new AtomicBoolean(); // one note per crash, and none about a crash in here (the app ends)
    private static int build = 0;

    private UsageNotes() {}

    static File file(Context c) { return new File(c.getFilesDir(), FILE); }

    static void install(Context app) {
        try {
            android.content.pm.PackageInfo p = app.getPackageManager().getPackageInfo(app.getPackageName(), 0);
            build = p.versionCode;
        } catch (Exception e) { /* 0 = not known */ }
        first(app);
    }

    /**
     * Our handler goes first, then the one that was there. Called again once the page is up: Android's WebView puts a
     * handler of its own in front, which ends the app there and then, so ours would never be reached.
     */
    static void first(Context app) {
        Thread.UncaughtExceptionHandler now = Thread.getDefaultUncaughtExceptionHandler();
        if (!(now instanceof Handler)) Thread.setDefaultUncaughtExceptionHandler(new Handler(app.getApplicationContext() == null ? app : app.getApplicationContext(), now));
    }

    private static final class Handler implements Thread.UncaughtExceptionHandler {
        private final Context app;
        private final Thread.UncaughtExceptionHandler old;
        Handler(Context app, Thread.UncaughtExceptionHandler old) { this.app = app; this.old = old; }

        @Override
        public void uncaughtException(Thread t, Throwable e) {
            try { if (busy.compareAndSet(false, true)) note(app, e); } catch (Throwable x) { /* the crash itself goes on */ }
            if (old != null) old.uncaughtException(t, e);
            else { android.os.Process.killProcess(android.os.Process.myPid()); System.exit(10); }
        }
    }

    static boolean on(Context c) { return CloudBackup.prefs(c).getBoolean("usage", false); }

    static void note(Context c, Throwable e) throws Exception {
        if (!on(c)) return;
        File f = file(c);
        if (f.length() > MAX_FILE) return;
        String line = day(System.currentTimeMillis()) + "|" + build + "|" + android() + "|" + kind(e) + "|" + place(c, e) + "\n";
        try (FileOutputStream o = new FileOutputStream(f, true)) { o.write(line.getBytes(StandardCharsets.UTF_8)); o.getFD().sync(); }
    }

    /** The day in Bangladesh, in plain digits. */
    static String day(long at) {
        SimpleDateFormat d = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        d.setTimeZone(TimeZone.getTimeZone("GMT+6"));
        return d.format(new Date(at));
    }

    /** "14", "7.1" */
    static String android() {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("^[0-9]{1,2}(\\.[0-9])?").matcher(String.valueOf(Build.VERSION.RELEASE));
        return m.find() ? m.group() : "";
    }

    /** The innermost cause: what really went wrong. */
    private static Throwable root(Throwable e) {
        for (int i = 0; i < 10 && e.getCause() != null && e.getCause() != e; i++) e = e.getCause();
        return e;
    }

    /** Its type. (a library's own type has a shortened name in the shipped app: then the nearest known type above it) */
    static String kind(Throwable e) {
        Class<?> k = root(e).getClass();
        while (k != Throwable.class && !k.getName().matches("(java|javax|android|kotlin|org\\.json|com\\.faceledger)\\..{1,75}")) k = k.getSuperclass();
        return k.getName();
    }

    /** The class and line of our own code nearest to the crash ("FLDevicePlugin:1337"), or nothing. */
    static String place(Context c, Throwable e) {
        String p = place1(c, root(e));
        return p.isEmpty() ? place1(c, e) : p;
    }

    private static String place1(Context c, Throwable e) {
        for (StackTraceElement s : e.getStackTrace()) {
            String n = s.getClassName();
            if (!n.startsWith(OURS)) continue;
            n = n.substring(OURS.length());
            int line = line(c, n + "." + s.getMethodName(), s.getLineNumber());
            int i = n.indexOf('$'); if (i > 0) n = n.substring(0, i);
            return n + ":" + Math.max(0, line);
        }
        return "";
    }

    /** The line in the source. The shipped app's own numbers are positions made by R8: crash-lines.txt (app/build.gradle) says which line each is. */
    private static int line(Context c, String method, int at) {
        try (BufferedReader in = new BufferedReader(new InputStreamReader(c.getAssets().open("crash-lines.txt"), StandardCharsets.UTF_8))) {
            for (String l; (l = in.readLine()) != null; ) {
                if (!l.startsWith(method + "|")) continue;
                for (String r : l.substring(method.length() + 1).split(";")) {
                    String[] p = r.split(",");
                    if (at >= Integer.parseInt(p[0]) && at <= Integer.parseInt(p[1])) return Integer.parseInt(p[2]);
                }
            }
            return 0; // (not in the table: the class alone)
        } catch (java.io.FileNotFoundException e) { return at; // (a developer build has no table and real lines)
        } catch (Exception e) { return 0; }
    }

    /** The switch (আরও → গোপনীয়তা, or the one-time question). Off: what was noted is deleted at once. */
    static void consent(Context c, boolean on) {
        SharedPreferences p = CloudBackup.prefs(c);
        SharedPreferences.Editor e = p.edit().putBoolean("usage", on);
        if (!on) { e.remove(ANR_SEEN); file(c).delete(); }
        else if (!p.contains(ANR_SEEN)) e.putLong(ANR_SEEN, System.currentTimeMillis()); // (only from now on)
        e.commit();
    }

    /** What was noted since the last time (and is then forgotten): { android, notes: [{ day, build, android, kind, place }] } */
    static JSObject take(Context c) {
        JSObject r = new JSObject();
        JSArray notes = new JSArray();
        r.put("android", android());
        r.put("notes", notes);
        if (!on(c)) return r;
        File f = file(c);
        if (f.exists()) {
            try (BufferedReader in = new BufferedReader(new InputStreamReader(new FileInputStream(f), StandardCharsets.UTF_8))) {
                for (String line; (line = in.readLine()) != null; ) {
                    String[] p = line.split("\\|", -1);
                    if (p.length != 5) continue; // (cut off while it was being written)
                    try { notes.put(one(p[0], Integer.parseInt(p[1]), p[2], p[3], p[4])); } catch (NumberFormatException x) { /* skip */ }
                }
            } catch (Exception e) { /* what could be read */ }
            f.delete();
        }
        // Android 11+: "not responding" from Android's own list of how the app ended (the reason only)
        if (Build.VERSION.SDK_INT >= 30) {
            try {
                SharedPreferences p = CloudBackup.prefs(c);
                long seen = p.getLong(ANR_SEEN, System.currentTimeMillis()), last = seen;
                ActivityManager am = (ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE);
                for (ApplicationExitInfo x : am.getHistoricalProcessExitReasons(null, 0, 16)) {
                    if (x.getTimestamp() <= seen) continue;
                    last = Math.max(last, x.getTimestamp());
                    if (x.getReason() == ApplicationExitInfo.REASON_ANR) notes.put(one(day(x.getTimestamp()), build, android(), "not_responding", ""));
                }
                p.edit().putLong(ANR_SEEN, last).apply();
            } catch (Exception e) { /* not on this phone */ }
        }
        return r;
    }

    private static JSObject one(String day, int build, String android, String kind, String place) {
        JSObject o = new JSObject();
        o.put("day", day); o.put("build", build); o.put("android", android); o.put("kind", kind); o.put("place", place);
        return o;
    }
}
