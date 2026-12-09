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
import com.google.android.gms.tasks.Tasks;
import com.google.firebase.FirebaseApp;
import com.google.firebase.Timestamp;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.auth.FirebaseUser;
import com.google.firebase.firestore.Blob;
import com.google.firebase.firestore.CollectionReference;
import com.google.firebase.firestore.DocumentReference;
import com.google.firebase.firestore.DocumentSnapshot;
import com.google.firebase.firestore.FieldValue;
import com.google.firebase.firestore.FirebaseFirestore;
import com.google.firebase.firestore.FirebaseFirestoreSettings;
import com.google.firebase.firestore.MemoryCacheSettings;
import com.google.firebase.firestore.QuerySnapshot;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * b071 — FaceLedger ক্লাউড: the online backup in Cloud Firestore (Firebase, free Spark plan).
 *
 * The page encrypts everything before it gets here (gzip → AES-256-GCM per chunk, key from the owner's
 * backup password with PBKDF2-SHA256, 600,000 rounds; AAD = uid | backupId | chunk index). This class only
 * keeps the newest staged backup on the phone and moves ciphertext to and from Firestore:
 *
 *   users/{uid}/backups/{backupId}            { createdAt, appVersion, bytes, chunks, sha256, salt, iter, status }
 *   users/{uid}/backups/{backupId}/chunks/{i} { data: Bytes ≤ 900,000, iv: Bytes(12) }
 *
 * A backup is marked "ready" only after every chunk is written; the newest 2 ready backups are kept.
 * Everything that touches the network sits behind one small interface (Store), so the storage can later
 * move (e.g. to Cloud Storage) without changing the screens.
 */
final class CloudBackup {
    static final String PREFS = "fl_cloud";
    private static final String WORK = "fl-cloud-nightly";
    private static final String KS = "AndroidKeyStore", KEY_ALIAS = "fl_cloud_backup_key";
    private static final int KEEP = 2;
    private static final long TIMEOUT_S = 60;

    private CloudBackup() {}

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }
    static File staged(Context c) { return new File(c.getFilesDir(), "cloud-stage.json"); }

    /** Is a Firebase project built in (google-services.json)? Without one, online backup is simply unavailable. */
    static boolean configured(Context c) {
        try {
            if (!FirebaseApp.getApps(c).isEmpty()) return true;
            return FirebaseApp.initializeApp(c) != null;
        } catch (Exception e) { return false; }
    }

    static String webClientId(Context c) {
        int id = c.getResources().getIdentifier("default_web_client_id", "string", c.getPackageName());
        return id == 0 ? null : c.getString(id);
    }

    static FirebaseUser user(Context c) {
        if (!configured(c)) return null;
        try { return FirebaseAuth.getInstance().getCurrentUser(); } catch (Exception e) { return null; }
    }

    static boolean online(Context c) {
        try {
            ConnectivityManager cm = (ConnectivityManager) c.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (Build.VERSION.SDK_INT < 23) { //noinspection deprecation (Android 5.1)
                android.net.NetworkInfo ni = cm.getActiveNetworkInfo(); return ni != null && ni.isConnected(); }
            NetworkCapabilities nc = cm.getNetworkCapabilities(cm.getActiveNetwork());
            return nc != null && nc.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Exception e) { return true; }
    }

    private static FirebaseFirestore db() {
        FirebaseFirestore f = FirebaseFirestore.getInstance();
        try { // no offline queue: a write that cannot reach the server fails now (no half backup sent later)
            f.setFirestoreSettings(new FirebaseFirestoreSettings.Builder().setLocalCacheSettings(MemoryCacheSettings.newBuilder().build()).build());
        } catch (IllegalStateException alreadyStarted) { /* set once per process */ }
        return f;
    }

    // ================= the storage interface =================
    interface Store {
        void saveChunks(String uid, String backupId, JSONObject header, List<byte[]> data, List<byte[]> ivs) throws Exception;
        JSONArray listBackups(String uid) throws Exception;
        JSONObject loadBackup(String uid, String backupId) throws Exception;
        void deleteBackup(String uid, String backupId) throws Exception;
    }

    /** Cloud Firestore. */
    static final class FirestoreStore implements Store {
        private CollectionReference backups(String uid) { return db().collection("users").document(uid).collection("backups"); }

        @Override public void saveChunks(String uid, String backupId, JSONObject h, List<byte[]> data, List<byte[]> ivs) throws Exception {
            DocumentReference doc = backups(uid).document(backupId);
            Map<String, Object> head = new HashMap<>();
            head.put("createdAt", FieldValue.serverTimestamp());
            head.put("appVersion", h.optString("appVersion", ""));
            head.put("bytes", h.getLong("bytes"));
            head.put("chunks", (long) data.size());
            head.put("sha256", h.getString("sha256"));
            head.put("salt", Blob.fromBytes(Base64.decode(h.getString("salt"), Base64.NO_WRAP)));
            head.put("iter", h.getLong("iter"));
            head.put("status", "uploading");
            Tasks.await(doc.set(head), TIMEOUT_S, TimeUnit.SECONDS);
            for (int i = 0; i < data.size(); i++) {
                Map<String, Object> ch = new HashMap<>();
                ch.put("data", Blob.fromBytes(data.get(i)));
                ch.put("iv", Blob.fromBytes(ivs.get(i)));
                Tasks.await(doc.collection("chunks").document(String.valueOf(i)).set(ch), TIMEOUT_S, TimeUnit.SECONDS);
            }
            // only now: "ready" (a cut-off upload stays "uploading": never listed, cleaned up later)
            Tasks.await(doc.update("status", "ready"), TIMEOUT_S, TimeUnit.SECONDS);
        }

        @Override public JSONArray listBackups(String uid) throws Exception {
            QuerySnapshot qs = Tasks.await(backups(uid).get(), TIMEOUT_S, TimeUnit.SECONDS);
            List<JSONObject> out = new ArrayList<>();
            for (DocumentSnapshot d : qs.getDocuments()) {
                Timestamp at = d.getTimestamp("createdAt");
                JSONObject o = new JSONObject();
                o.put("id", d.getId());
                o.put("createdAt", at == null ? 0 : at.toDate().getTime());
                o.put("bytes", d.getLong("bytes") == null ? 0 : d.getLong("bytes"));
                o.put("appVersion", d.getString("appVersion") == null ? "" : d.getString("appVersion"));
                o.put("status", d.getString("status") == null ? "" : d.getString("status"));
                out.add(o);
            }
            Collections.sort(out, (a, b) -> Long.compare(b.optLong("createdAt"), a.optLong("createdAt")));
            JSONArray a = new JSONArray();
            for (JSONObject o : out) a.put(o);
            return a;
        }

        @Override public JSONObject loadBackup(String uid, String backupId) throws Exception {
            DocumentReference doc = backups(uid).document(backupId);
            DocumentSnapshot h = Tasks.await(doc.get(), TIMEOUT_S, TimeUnit.SECONDS);
            if (!h.exists() || !"ready".equals(h.getString("status"))) throw new Exception("none");
            long n = h.getLong("chunks") == null ? 0 : h.getLong("chunks");
            Blob salt = h.getBlob("salt");
            JSONObject out = new JSONObject();
            out.put("id", backupId);
            out.put("bytes", h.getLong("bytes"));
            out.put("chunks", n);
            out.put("sha256", h.getString("sha256"));
            out.put("salt", salt == null ? "" : Base64.encodeToString(salt.toBytes(), Base64.NO_WRAP));
            out.put("iter", h.getLong("iter"));
            Timestamp at = h.getTimestamp("createdAt");
            out.put("createdAt", at == null ? 0 : at.toDate().getTime());
            JSONArray parts = new JSONArray();
            for (int i = 0; i < n; i++) {
                DocumentSnapshot c = Tasks.await(doc.collection("chunks").document(String.valueOf(i)).get(), TIMEOUT_S, TimeUnit.SECONDS);
                Blob d = c.exists() ? c.getBlob("data") : null, iv = c.exists() ? c.getBlob("iv") : null;
                if (d == null || iv == null) throw new Exception("damaged");
                parts.put(new JSONObject().put("data", Base64.encodeToString(d.toBytes(), Base64.NO_WRAP)).put("iv", Base64.encodeToString(iv.toBytes(), Base64.NO_WRAP)));
            }
            out.put("parts", parts);
            return out;
        }

        @Override public void deleteBackup(String uid, String backupId) throws Exception {
            DocumentReference doc = backups(uid).document(backupId);
            QuerySnapshot cs = Tasks.await(doc.collection("chunks").get(), TIMEOUT_S, TimeUnit.SECONDS);
            for (DocumentSnapshot c : cs.getDocuments()) Tasks.await(c.getReference().delete(), TIMEOUT_S, TimeUnit.SECONDS);
            Tasks.await(doc.delete(), TIMEOUT_S, TimeUnit.SECONDS);
        }
    }

    static Store store() { return new FirestoreStore(); }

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

    /** Upload the staged backup now → { ok, last, bytes } or { error: offline | signin | nothing | same | failed, message }. */
    static JSONObject uploadNow(Context c) {
        SharedPreferences p = prefs(c);
        JSONObject out = new JSONObject();
        try {
            if (!configured(c)) return out.put("error", "unavailable");
            FirebaseUser u = user(c);
            if (u == null) return out.put("error", "signin");
            JSONObject s = readStage(c);
            if (s == null) return out.put("error", "nothing");
            if (!u.getUid().equals(s.optString("uid"))) { //noinspection ResultOfMethodCallIgnored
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
            Store st = store();
            st.saveChunks(u.getUid(), s.getString("backupId"), s, data, ivs);
            long now = System.currentTimeMillis();
            p.edit().putLong("last", now).putLong("lastBytes", s.optLong("bytes")).putString("lastHash", s.optString("plainHash")).putString("error", "").apply();
            prune(st, u.getUid(), s.getString("backupId"));
            return out.put("ok", true).put("last", now).put("bytes", s.optLong("bytes"));
        } catch (Exception e) {
            String m = e.getMessage() == null ? e.toString() : e.getMessage();
            boolean off = !online(c) || m.contains("UNAVAILABLE") || e instanceof java.util.concurrent.TimeoutException;
            p.edit().putString("error", off ? "offline" : "failed").apply();
            try { return out.put("error", off ? "offline" : "failed").put("message", m); } catch (Exception ignored) { return out; }
        }
    }

    /** Keep the newest KEEP ready backups; drop older ones and any upload left half-done for over 6 hours. */
    static void prune(Store st, String uid, String keepId) {
        try {
            JSONArray all = st.listBackups(uid);
            int ready = 0;
            long now = System.currentTimeMillis();
            for (int i = 0; i < all.length(); i++) {
                JSONObject b = all.getJSONObject(i);
                String id = b.getString("id");
                if (id.equals(keepId)) { ready++; continue; }
                if ("ready".equals(b.optString("status"))) { if (++ready > KEEP) st.deleteBackup(uid, id); }
                else if (now - b.optLong("createdAt") > 6 * 3600_000L) st.deleteBackup(uid, id);
            }
        } catch (Exception ignored) { /* next time */ }
    }

    static JSONArray readyBackups(Context c) throws Exception {
        FirebaseUser u = user(c);
        if (u == null) throw new Exception("signin");
        JSONArray all = store().listBackups(u.getUid()), out = new JSONArray();
        for (int i = 0; i < all.length(); i++) if ("ready".equals(all.getJSONObject(i).optString("status"))) out.put(all.getJSONObject(i));
        return out;
    }

    static void deleteAll(Context c) throws Exception {
        FirebaseUser u = user(c);
        if (u == null) throw new Exception("signin");
        Store st = store();
        JSONArray all = st.listBackups(u.getUid());
        for (int i = 0; i < all.length(); i++) st.deleteBackup(u.getUid(), all.getJSONObject(i).getString("id"));
        prefs(c).edit().remove("last").remove("lastBytes").remove("lastHash").apply();
    }

    // ================= the nightly job (WorkManager: app open or closed, survives restarts) =================
    static void schedule(Context c) {
        SharedPreferences p = prefs(c);
        WorkManager wm = WorkManager.getInstance(c);
        if (!p.getBoolean("auto", true) || user(c) == null) { wm.cancelUniqueWork(WORK); return; }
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
