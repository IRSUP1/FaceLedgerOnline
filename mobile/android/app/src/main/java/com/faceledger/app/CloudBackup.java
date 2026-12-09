package com.faceledger.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import androidx.annotation.RequiresApi;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import com.google.firebase.FirebaseApp;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.concurrent.TimeUnit;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * FaceLedger ক্লাউড: the online backup, kept by FaceLedger's own server (the Cloudflare Worker that also
 * does the login and the licence). b077: moved there from Firebase (Firestore + Google sign-in).
 *
 * The page encrypts everything before it gets here (gzip → AES-256-GCM per chunk, key from the owner's
 * backup password with PBKDF2-SHA256, 600,000 rounds; AAD = uid | backupId | chunk index). This class only
 * keeps the newest staged backup on the phone and moves ciphertext to and from the server:
 *
 *   GET    {server}/api/v1/backups        the list (the server keeps the newest 2)
 *   POST   {server}/api/v1/backups        the chunks one after another; header x-fl-backup = base64url(JSON)
 *   GET    {server}/api/v1/backups/{id}   the chunks back, with the same header
 *   DELETE {server}/api/v1/backups        every backup of this shop
 *
 * The account is the shop's FaceLedger login: the page hands over the server address, this device's token
 * and the shop's uid ("shop_" + shop id) on every status check, and they are kept for the nightly job.
 */
final class CloudBackup {
    static final String PREFS = "fl_cloud";
    private static final String WORK = "fl-cloud-nightly";
    private static final String KS = "AndroidKeyStore", KEY_ALIAS = "fl_cloud_backup_key";
    private static final int TIMEOUT_MS = 60_000;

    private CloudBackup() {}

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
    static File staged(Context c) { return new File(c.getFilesDir(), "cloud-stage.json"); }

    /** Is a Firebase project built in (google-services.json)? Only the opt-in usage / crash data needs it now. */
    static boolean configured(Context c) {
        try {
            if (!FirebaseApp.getApps(c).isEmpty()) return true;
            return FirebaseApp.initializeApp(c) != null;
        } catch (Exception e) { return false; }
    }

    // ================= the account: the shop's FaceLedger login =================
    /** The page's login (server, device token, uid); an empty token = logged out (the nightly job stops). */
    static void setAccount(Context c, String server, String token, String uid) {
        SharedPreferences p = prefs(c);
        server = server == null ? "" : server.replaceAll("/+$", "");
        token = token == null ? "" : token; uid = uid == null ? "" : uid;
        boolean was = signedIn(c);
        if (server.equals(p.getString("server", "")) && token.equals(p.getString("token", "")) && uid.equals(p.getString("uid", ""))) return;
        SharedPreferences.Editor e = p.edit().putString("server", server).putString("token", token).putString("uid", uid);
        // another shop on this phone: what is known about the last backup belongs to the old one
        if (!uid.equals(p.getString("uid", ""))) e.remove("last").remove("lastBytes").remove("lastHash").remove("error");
        e.apply();
        if (was != signedIn(c)) schedule(c);
    }

    static boolean signedIn(Context c) {
        SharedPreferences p = prefs(c);
        return !p.getString("server", "").isEmpty() && !p.getString("token", "").isEmpty() && !p.getString("uid", "").isEmpty();
    }

    static String uid(Context c) { return signedIn(c) ? prefs(c).getString("uid", "") : null; }

    static boolean online(Context c) {
        try {
            ConnectivityManager cm = (ConnectivityManager) c.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (Build.VERSION.SDK_INT < 23) { //noinspection deprecation (Android 5.1)
                android.net.NetworkInfo ni = cm.getActiveNetworkInfo(); return ni != null && ni.isConnected(); }
            NetworkCapabilities nc = cm.getNetworkCapabilities(cm.getActiveNetwork());
            return nc != null && nc.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Exception e) { return true; }
    }

    // ================= talking to the server =================
    /** A server answer that is not 2xx: its code ("signin", "too_many", "not_ready", "none", …) is the message. */
    static final class ServerError extends Exception {
        final int status;
        ServerError(int status, String code) { super(code); this.status = status; }
    }

    private static String b64url(byte[] b) { return Base64.encodeToString(b, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING); }
    private static byte[] unb64url(String s) { return Base64.decode(s, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING); }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] buf = new byte[64 * 1024];
        for (int r; (r = in.read(buf)) > 0; ) o.write(buf, 0, r);
        return o.toByteArray();
    }

    /** One request with this device's login → the open connection (2xx), or ServerError with the server's code. */
    private static HttpURLConnection request(Context c, String method, String path, String header, byte[] body) throws Exception {
        SharedPreferences p = prefs(c);
        if (!signedIn(c)) throw new ServerError(401, "signin");
        HttpURLConnection h = (HttpURLConnection) new URL(p.getString("server", "") + path).openConnection();
        h.setRequestMethod(method);
        h.setConnectTimeout(20_000);
        h.setReadTimeout(TIMEOUT_MS);
        h.setUseCaches(false);
        h.setRequestProperty("Authorization", "Bearer " + p.getString("token", ""));
        if (header != null) h.setRequestProperty("x-fl-backup", header);
        if (body != null) {
            h.setDoOutput(true);
            h.setRequestProperty("Content-Type", "application/octet-stream");
            h.setFixedLengthStreamingMode(body.length);
            try (OutputStream o = h.getOutputStream()) { o.write(body); }
        }
        int st = h.getResponseCode();
        if (st >= 200 && st < 300) return h;
        String code = "failed";
        try (InputStream e = h.getErrorStream()) {
            if (e != null) code = new JSONObject(new String(readAll(e), StandardCharsets.UTF_8)).optString("code", "failed");
        } catch (Exception ignored) { /* no JSON */ }
        h.disconnect();
        if (st == 401 || "device_revoked".equals(code)) code = "signin";
        throw new ServerError(st, code);
    }

    private static JSONObject requestJson(Context c, String method, String path) throws Exception {
        HttpURLConnection h = request(c, method, path, null, null);
        try (InputStream in = h.getInputStream()) { return new JSONObject(new String(readAll(in), StandardCharsets.UTF_8)); }
        finally { h.disconnect(); }
    }

    /** Send one sealed backup (the server keeps the newest 2 and drops the oldest itself). */
    static void save(Context c, JSONObject s, List<byte[]> data, List<byte[]> ivs) throws Exception {
        JSONArray sizes = new JSONArray(), ivList = new JSONArray();
        int total = 0;
        for (byte[] d : data) { sizes.put(d.length); total += d.length; }
        for (byte[] iv : ivs) ivList.put(Base64.encodeToString(iv, Base64.NO_WRAP));
        byte[] body = new byte[total];
        int off = 0;
        for (byte[] d : data) { System.arraycopy(d, 0, body, off, d.length); off += d.length; }
        JSONObject head = new JSONObject()
                .put("id", s.getString("backupId"))
                .put("appVersion", s.optString("appVersion", ""))
                .put("bytes", s.getLong("bytes"))
                .put("sha256", s.getString("sha256"))
                .put("salt", s.getString("salt"))
                .put("iter", s.getLong("iter"))
                .put("sizes", sizes)
                .put("ivs", ivList);
        HttpURLConnection h = request(c, "POST", "/api/v1/backups", b64url(head.toString().getBytes(StandardCharsets.UTF_8)), body);
        try (InputStream in = h.getInputStream()) { readAll(in); } finally { h.disconnect(); }
    }

    /** The shop's backups, newest first: [{ id, createdAt, bytes, appVersion }]. */
    static JSONArray readyBackups(Context c) throws Exception {
        JSONArray all = requestJson(c, "GET", "/api/v1/backups").optJSONArray("backups");
        return all == null ? new JSONArray() : all;
    }

    /** One backup → { id, uid, bytes, chunks, sha256, salt, iter, createdAt, parts: [{ data, iv }] } (base64). */
    static JSONObject loadBackup(Context c, String backupId) throws Exception {
        if (!backupId.matches("[A-Za-z0-9]{10,40}")) throw new ServerError(404, "none");
        HttpURLConnection h = request(c, "GET", "/api/v1/backups/" + backupId, null, null);
        byte[] body; JSONObject head;
        try {
            head = new JSONObject(new String(unb64url(h.getHeaderField("x-fl-backup")), StandardCharsets.UTF_8));
            try (InputStream in = h.getInputStream()) { body = readAll(in); }
        } finally { h.disconnect(); }
        JSONArray sizes = head.getJSONArray("sizes"), ivs = head.getJSONArray("ivs"), parts = new JSONArray();
        if (sizes.length() != ivs.length()) throw new Exception("damaged");
        int off = 0;
        for (int i = 0; i < sizes.length(); i++) {
            int n = sizes.getInt(i);
            if (n <= 0 || off + n > body.length) throw new Exception("damaged");
            byte[] d = new byte[n];
            System.arraycopy(body, off, d, 0, n);
            off += n;
            parts.put(new JSONObject().put("data", Base64.encodeToString(d, Base64.NO_WRAP)).put("iv", ivs.getString(i)));
        }
        if (off != body.length) throw new Exception("damaged");
        return new JSONObject()
                .put("id", head.getString("id"))
                .put("uid", uid(c))
                .put("bytes", head.optLong("bytes"))
                .put("chunks", sizes.length())
                .put("sha256", head.getString("sha256"))
                .put("salt", head.getString("salt"))
                .put("iter", head.getLong("iter"))
                .put("createdAt", head.optLong("createdAt"))
                .put("parts", parts);
    }

    static void deleteAll(Context c) throws Exception {
        requestJson(c, "DELETE", "/api/v1/backups");
        prefs(c).edit().remove("last").remove("lastBytes").remove("lastHash").apply();
    }

    /** A failure in the words the page knows: offline | signin | too_many | not_ready | none | damaged | failed. */
    static String errorCode(Context c, Exception e) {
        if (e instanceof ServerError) return e.getMessage();
        if ("damaged".equals(e.getMessage()) || "none".equals(e.getMessage())) return e.getMessage();
        return !online(c) || e instanceof IOException ? "offline" : "failed";
    }

    // ================= staging (the page hands over the encrypted chunks) =================
    static void stage(Context c, JSONObject s) throws Exception {
        File tmp = new File(c.getFilesDir(), "cloud-stage.tmp");
        try (FileOutputStream o = new FileOutputStream(tmp)) { o.write(s.toString().getBytes(StandardCharsets.UTF_8)); }
        //noinspection ResultOfMethodCallIgnored
        tmp.renameTo(staged(c));
    }

    private static JSONObject readStage(Context c) throws Exception {
        File f = staged(c);
        if (!f.exists()) return null;
        byte[] b = new byte[(int) f.length()];
        try (FileInputStream in = new FileInputStream(f)) { int off = 0, r; while (off < b.length && (r = in.read(b, off, b.length - off)) > 0) off += r; }
        return new JSONObject(new String(b, StandardCharsets.UTF_8));
    }

    /** Upload the staged backup now → { ok, last, bytes } or { error: offline | signin | nothing | too_many | failed, message }. */
    static JSONObject uploadNow(Context c) {
        SharedPreferences p = prefs(c);
        JSONObject out = new JSONObject();
        try {
            String uid = uid(c);
            if (uid == null) return out.put("error", "signin");
            JSONObject s = readStage(c);
            if (s == null) return out.put("error", "nothing");
            if (!uid.equals(s.optString("uid"))) { //noinspection ResultOfMethodCallIgnored
                staged(c).delete(); return out.put("error", "nothing"); }
            if (s.optString("plainHash").equals(p.getString("lastHash", "")) && !s.optBoolean("force")) return out.put("ok", true).put("same", true).put("last", p.getLong("last", 0));
            if (!online(c)) return out.put("error", "offline");
            JSONArray parts = s.getJSONArray("parts");
            List<byte[]> data = new ArrayList<>(), ivs = new ArrayList<>();
            for (int i = 0; i < parts.length(); i++) {
                JSONObject pt = parts.getJSONObject(i);
                data.add(Base64.decode(pt.getString("data"), Base64.NO_WRAP));
                ivs.add(Base64.decode(pt.getString("iv"), Base64.NO_WRAP));
            }
            save(c, s, data, ivs);
            long now = System.currentTimeMillis();
            p.edit().putLong("last", now).putLong("lastBytes", s.optLong("bytes")).putString("lastHash", s.optString("plainHash")).putString("error", "").apply();
            return out.put("ok", true).put("last", now).put("bytes", s.optLong("bytes"));
        } catch (Exception e) {
            String code = errorCode(c, e);
            p.edit().putString("error", code).apply();
            try { return out.put("error", code).put("message", String.valueOf(e.getMessage())); } catch (Exception ignored) { return out; }
        }
    }

    // ================= the nightly job (WorkManager: app open or closed, survives restarts) =================
    static void schedule(Context c) {
        SharedPreferences p = prefs(c);
        WorkManager wm = WorkManager.getInstance(c);
        if (!p.getBoolean("auto", true) || !signedIn(c)) { wm.cancelUniqueWork(WORK); return; }
        Calendar at = Calendar.getInstance();
        at.set(Calendar.HOUR_OF_DAY, 23); at.set(Calendar.MINUTE, 0); at.set(Calendar.SECOND, 0); at.set(Calendar.MILLISECOND, 0);
        if (at.getTimeInMillis() <= System.currentTimeMillis()) at.add(Calendar.DAY_OF_YEAR, 1);
        Constraints cons = new Constraints.Builder()
                .setRequiredNetworkType(p.getBoolean("wifiOnly", true) ? NetworkType.UNMETERED : NetworkType.CONNECTED)
                .build();
        PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(CloudWorker.class, 24, TimeUnit.HOURS)
                .setInitialDelay(at.getTimeInMillis() - System.currentTimeMillis(), TimeUnit.MILLISECONDS)
                .setConstraints(cons)
                .build();
        wm.enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.CANCEL_AND_REENQUEUE, req);
    }

    // ================= "remember the backup password on this phone": the key, wrapped by Android Keystore =================
    @RequiresApi(23)
    private static SecretKey wrapKey() throws Exception {
        KeyStore ks = KeyStore.getInstance(KS); ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) return ((KeyStore.SecretKeyEntry) ks.getEntry(KEY_ALIAS, null)).getSecretKey();
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KS);
        g.init(new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return g.generateKey();
    }

    /** (Android 5.1 has no Keystore AES key: there the password is not remembered, and is typed for each backup.) */
    static void keyPut(Context c, String b64) throws Exception {
        if (b64 == null || b64.isEmpty() || Build.VERSION.SDK_INT < 23) { prefs(c).edit().remove("wrapped").remove("wrapIv").apply(); return; }
        Cipher ci = Cipher.getInstance("AES/GCM/NoPadding");
        ci.init(Cipher.ENCRYPT_MODE, wrapKey());
        byte[] ct = ci.doFinal(b64.getBytes(StandardCharsets.UTF_8));
        prefs(c).edit().putString("wrapped", Base64.encodeToString(ct, Base64.NO_WRAP)).putString("wrapIv", Base64.encodeToString(ci.getIV(), Base64.NO_WRAP)).apply();
    }

    static String keyGet(Context c) {
        try {
            SharedPreferences p = prefs(c);
            String w = p.getString("wrapped", null), iv = p.getString("wrapIv", null);
            if (w == null || iv == null || Build.VERSION.SDK_INT < 23) return null;
            Cipher ci = Cipher.getInstance("AES/GCM/NoPadding");
            ci.init(Cipher.DECRYPT_MODE, wrapKey(), new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            return new String(ci.doFinal(Base64.decode(w, Base64.NO_WRAP)), StandardCharsets.UTF_8);
        } catch (Exception e) { return null; }
    }
}
