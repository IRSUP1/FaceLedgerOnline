package com.faceledger.app;

import android.content.Context;
import android.content.SharedPreferences;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;
import com.google.android.gms.tasks.Tasks;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Google Drive backup into the OWNER'S OWN Drive, scope drive.file only: the app can see and change
 * only the files it created itself, nothing else in the user's Drive. The file is already encrypted by
 * the page (AES-256-GCM, key from the owner's password) before it gets here; this class only keeps the
 * latest one and uploads it, keeps the last 7 and deletes older ones. Free: no server of ours in between.
 */
final class DriveBackup {
    static final String SCOPE = "https://www.googleapis.com/auth/drive.file";
    static final String FOLDER = "FaceLedger backups";
    static final String WORK = "fl-drive-nightly";
    static final int KEEP = 7;

    private DriveBackup() {}

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("fl_drive", Context.MODE_PRIVATE); }
    static File staged(Context c) { File d = new File(c.getFilesDir(), "drive"); //noinspection ResultOfMethodCallIgnored
        d.mkdirs(); return new File(d, "latest.flbk"); }

    static AuthorizationRequest request() {
        return AuthorizationRequest.builder().setRequestedScopes(Collections.singletonList(new Scope(SCOPE))).build();
    }

    /** An access token without asking (null when the owner has to sign in again). Never on the main thread. */
    static String tokenSilently(Context c) throws Exception {
        AuthorizationResult r = Tasks.await(Identity.getAuthorizationClient(c).authorize(request()), 30, TimeUnit.SECONDS);
        if (r.hasResolution()) return null;
        return r.getAccessToken();
    }

    // ---------- the nightly job (WorkManager: runs with the app closed, survives restarts) ----------
    static void schedule(Context c) {
        SharedPreferences p = prefs(c);
        WorkManager wm = WorkManager.getInstance(c);
        if (!p.getBoolean("connected", false) || !p.getBoolean("nightly", true)) { wm.cancelUniqueWork(WORK); return; }
        Calendar at = Calendar.getInstance();
        at.set(Calendar.HOUR_OF_DAY, 23); at.set(Calendar.MINUTE, 0); at.set(Calendar.SECOND, 0); at.set(Calendar.MILLISECOND, 0);
        if (at.getTimeInMillis() <= System.currentTimeMillis()) at.add(Calendar.DAY_OF_YEAR, 1);
        Constraints cons = new Constraints.Builder()
                .setRequiredNetworkType(p.getBoolean("wifiOnly", false) ? NetworkType.UNMETERED : NetworkType.CONNECTED)
                .build();
        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(DriveWorker.class, 24, TimeUnit.HOURS)
                .setInitialDelay(at.getTimeInMillis() - System.currentTimeMillis(), TimeUnit.MILLISECONDS)
                .setConstraints(cons)
                .build();
        wm.enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.CANCEL_AND_REENQUEUE, req);
    }

    /** Upload the staged file now: { ok } or { error }. Records the result for the Backup page. */
    static JSONObject uploadNow(Context c, boolean interactiveHint) {
        SharedPreferences p = prefs(c);
        JSONObject out = new JSONObject();
        try {
            File f = staged(c);
            if (!f.exists() || f.length() < 16) throw new Exception("Nothing to back up yet.");
            String token = tokenSilently(c);
            if (token == null) throw new Exception("Sign in to Google again (Settings → Backup → Connect Google Drive).");
            String folder = folderId(token, p);
            String name = "FaceLedger-backup-" + stamp() + ".flbk";
            JSONObject meta = new JSONObject().put("name", name).put("mimeType", "application/octet-stream")
                    .put("parents", new JSONArray().put(folder)).put("appProperties", new JSONObject().put("faceledger", "1"));
            HttpURLConnection start = open("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id", "POST", token);
            start.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            start.setRequestProperty("X-Upload-Content-Type", "application/octet-stream");
            start.setRequestProperty("X-Upload-Content-Length", String.valueOf(f.length()));
            send(start, meta.toString().getBytes(StandardCharsets.UTF_8));
            String loc = start.getHeaderField("Location");
            check(start);
            if (loc == null) throw new Exception("Drive did not accept the upload.");
            HttpURLConnection put = (HttpURLConnection) new URL(loc).openConnection();
            put.setRequestMethod("PUT"); put.setDoOutput(true); put.setConnectTimeout(30000); put.setReadTimeout(120000);
            put.setFixedLengthStreamingMode(f.length());
            put.setRequestProperty("Content-Type", "application/octet-stream");
            try (OutputStream os = put.getOutputStream(); InputStream in = new FileInputStream(f)) {
                byte[] buf = new byte[65536]; int n; while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
            }
            check(put);
            prune(token, folder);
            p.edit().putLong("last", System.currentTimeMillis()).putLong("size", f.length()).putString("error", "").apply();
            out.put("ok", true);
        } catch (Exception e) {
            String msg = e.getMessage() == null ? e.toString() : e.getMessage();
            p.edit().putString("error", msg).apply();
            try { out.put("error", msg); } catch (Exception ignored) { /* never */ }
        }
        return out;
    }

    /** The app's own folder (created the first time). */
    static String folderId(String token, SharedPreferences p) throws Exception {
        String id = p.getString("folder", "");
        if (!id.isEmpty()) {
            HttpURLConnection g = open("https://www.googleapis.com/drive/v3/files/" + id + "?fields=id,trashed", "GET", token);
            if (g.getResponseCode() == 200) { JSONObject o = new JSONObject(read(g)); if (!o.optBoolean("trashed")) return id; }
        }
        String q = URLEncoder.encode("name = '" + FOLDER + "' and mimeType = 'application/vnd.google-apps.folder' and trashed = false", "UTF-8");
        HttpURLConnection s = open("https://www.googleapis.com/drive/v3/files?spaces=drive&fields=files(id)&q=" + q, "GET", token);
        check(s);
        JSONArray files = new JSONObject(read(s)).optJSONArray("files");
        if (files != null && files.length() > 0) id = files.getJSONObject(0).getString("id");
        else {
            HttpURLConnection mk = open("https://www.googleapis.com/drive/v3/files?fields=id", "POST", token);
            mk.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            send(mk, new JSONObject().put("name", FOLDER).put("mimeType", "application/vnd.google-apps.folder").toString().getBytes(StandardCharsets.UTF_8));
            check(mk);
            id = new JSONObject(read(mk)).getString("id");
        }
        p.edit().putString("folder", id).apply();
        return id;
    }

    /** The backups in Drive, newest first: [{id, name, size, time}]. */
    static JSONArray list(Context c) throws Exception {
        String token = tokenSilently(c);
        if (token == null) throw new Exception("Sign in to Google again.");
        String folder = folderId(token, prefs(c));
        String q = URLEncoder.encode("'" + folder + "' in parents and trashed = false", "UTF-8");
        HttpURLConnection l = open("https://www.googleapis.com/drive/v3/files?orderBy=createdTime%20desc&pageSize=50&fields=files(id,name,size,createdTime)&q=" + q, "GET", token);
        check(l);
        JSONArray files = new JSONObject(read(l)).optJSONArray("files");
        JSONArray out = new JSONArray();
        SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US); iso.setTimeZone(TimeZone.getTimeZone("UTC"));
        for (int i = 0; files != null && i < files.length(); i++) {
            JSONObject f = files.getJSONObject(i);
            long t = 0; try { Date d = iso.parse(f.optString("createdTime")); if (d != null) t = d.getTime(); } catch (Exception ignored) { /* no time */ }
            out.put(new JSONObject().put("id", f.getString("id")).put("name", f.optString("name")).put("size", f.optLong("size")).put("time", t));
        }
        return out;
    }

    static void prune(String token, String folder) throws Exception {
        String q = URLEncoder.encode("'" + folder + "' in parents and trashed = false", "UTF-8");
        HttpURLConnection l = open("https://www.googleapis.com/drive/v3/files?orderBy=createdTime%20desc&pageSize=100&fields=files(id)&q=" + q, "GET", token);
        check(l);
        JSONArray files = new JSONObject(read(l)).optJSONArray("files");
        for (int i = KEEP; files != null && i < files.length(); i++) {
            HttpURLConnection d = open("https://www.googleapis.com/drive/v3/files/" + files.getJSONObject(i).getString("id"), "DELETE", token);
            d.getResponseCode(); d.disconnect();
        }
    }

    static byte[] download(Context c, String id) throws Exception {
        String token = tokenSilently(c);
        if (token == null) throw new Exception("Sign in to Google again.");
        if (!id.matches("[A-Za-z0-9_-]{5,200}")) throw new Exception("bad id");
        HttpURLConnection g = open("https://www.googleapis.com/drive/v3/files/" + id + "?alt=media", "GET", token);
        check(g);
        try (InputStream in = g.getInputStream(); ByteArrayOutputStream bo = new ByteArrayOutputStream()) {
            byte[] buf = new byte[65536]; int n; while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
            return bo.toByteArray();
        }
    }

    static String email(String token) {
        try {
            HttpURLConnection a = open("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)", "GET", token);
            if (a.getResponseCode() != 200) return "";
            return new JSONObject(read(a)).optJSONObject("user").optString("emailAddress", "");
        } catch (Exception e) { return ""; }
    }

    static void stage(Context c, byte[] bytes) throws Exception {
        File f = staged(c), tmp = new File(f.getParentFile(), "latest.tmp");
        try (FileOutputStream os = new FileOutputStream(tmp)) { os.write(bytes); os.getFD().sync(); }
        if (!tmp.renameTo(f)) throw new Exception("could not keep the backup file");
    }

    // ---------- tiny HTTP helpers ----------
    static HttpURLConnection open(String url, String method, String token) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setRequestMethod(method);
        h.setConnectTimeout(30000); h.setReadTimeout(60000);
        h.setRequestProperty("Authorization", "Bearer " + token);
        return h;
    }
    static void send(HttpURLConnection h, byte[] body) throws Exception {
        h.setDoOutput(true); h.setFixedLengthStreamingMode(body.length);
        try (OutputStream os = h.getOutputStream()) { os.write(body); }
    }
    static void check(HttpURLConnection h) throws Exception {
        int code = h.getResponseCode();
        if (code >= 200 && code < 300) return;
        String msg = "";
        try (InputStream es = h.getErrorStream()) { if (es != null) { JSONObject e = new JSONObject(readAll(es)).optJSONObject("error"); if (e != null) msg = e.optString("message"); } } catch (Exception ignored) { /* no body */ }
        if (code == 401 || code == 403) throw new Exception("Google Drive refused (" + code + "). Sign in to Google again." + (msg.isEmpty() ? "" : " " + msg));
        if (code == 507 || msg.toLowerCase(Locale.US).contains("quota")) throw new Exception("Your Google Drive is full.");
        throw new Exception("Google Drive error " + code + (msg.isEmpty() ? "" : ": " + msg));
    }
    static String read(HttpURLConnection h) throws Exception { try (InputStream in = h.getInputStream()) { return readAll(in); } }
    static String readAll(InputStream in) throws Exception {
        ByteArrayOutputStream bo = new ByteArrayOutputStream(); byte[] b = new byte[8192]; int n;
        while ((n = in.read(b)) > 0) bo.write(b, 0, n);
        return bo.toString("UTF-8");
    }
    static String stamp() {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd-HHmm", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("GMT+06:00"));
        return f.format(new Date());
    }
}
