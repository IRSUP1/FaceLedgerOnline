/*
 * window.fl for FaceLedger Online (the single-file app with an online login).
 *
 * Runs the same backend as the desktop and web apps, but:
 *  - the database is SQLite (sql.js) kept in memory and saved to the browser's
 *    IndexedDB after every change, alternating between two slots so a crash or
 *    power cut in the middle of a save can never destroy the last good copy
 *  - the shop logs in with an email and password; the licence server (online.config.json) answers
 *    with a signed licence, checked with the public key built into this app. The server handles
 *    login, licences and app updates ONLY: customers, photos, face data and sales never leave the device
 *  - only one tab may have the app open (Web Locks), so two tabs can't overwrite each other
 */
import initSqlJs from 'sql.js/dist/sql-wasm.js';
import { LocalDB } from '../../desktop/src/main/db.js';
import { createBackend } from '../../desktop/src/main/backend.js';
import ONLINE from '../online.config.json';
import VaultCrypto from '../../shared/vault-crypto.js';
import BackupCrypto from '../../shared/backup-crypto.js';
import Phone from '../../shared/phone.js';
import { createBackground, nativeDevice as nativeApp } from './background.js';
import { createCameraManager } from './cameras.js';
import { createBiometric } from './biometric.js';

const CHECK_IN_MS = 10 * 60e3; // licence check-in: when the app opens, then every 10 minutes while it is open
const VERSION = window.FL_VERSION || 'offline';
const listeners = new Map();
const emit = (event, ...args) => { for (const cb of listeners.get(event) || []) { try { cb(...args); } catch (e) { console.error(e); } } };
const log = { info: (...a) => console.log(...a), warn: (...a) => console.warn(...a), error: (...a) => console.error(...a) };

// ---------- IndexedDB slots ----------
const IDB = 'faceledger-online'; // its own store: never the offline app's data
function idb() {
  return new Promise((ok, no) => {
    const r = indexedDB.open(IDB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
const idbGet = (db, k) => new Promise((ok, no) => { const r = db.transaction('files').objectStore('files').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const idbPut = (db, k, v) => new Promise((ok, no) => { const t = db.transaction('files', 'readwrite', { durability: 'strict' }); t.objectStore('files').put(v, k); t.oncomplete = ok; t.onerror = () => no(t.error); t.onabort = () => no(t.error); });

const isSqlite = (u8) => u8 && u8.length > 100 && String.fromCharCode(...u8.subarray(0, 15)) === 'SQLite format 3';

/** Make sql.js look like node:sqlite and tell us about every write. */
class SqlJsDriver {
  constructor(SQL, bytes, onWrite) { this.SQL = SQL; this.d = new SQL.Database(bytes || undefined); this.onWrite = onWrite; }
  exec(sql) { this.d.exec(sql); if (!/^\s*(SELECT|PRAGMA\s+quick_check)/i.test(sql)) this.onWrite(); }
  prepare(sql) {
    const d = this.d, self = this;
    const bind = (p) => p.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
    const rows = (p, one) => {
      const st = d.prepare(sql);
      try {
        if (p.length) st.bind(bind(p));
        const out = [];
        while (st.step()) { out.push(st.getAsObject()); if (one) break; }
        return out;
      } finally { st.free(); }
    };
    return {
      get: (...p) => rows(p, true)[0],
      all: (...p) => rows(p, false),
      run: (...p) => { d.run(sql, p.length ? bind(p) : undefined); self.onWrite(); return { changes: d.getRowsModified() }; },
    };
  }
  close() { this.d.close(); }
  export() { return this.d.export(); }
}

// ---------- persistence ----------
let store = null, driver = null, localDb = null, seq = 0, saveTimer = null, saving = false, dirty = false, slot = 'A';
let vaultKey = null, protMeta = null;
let bg = null; // Android: background watching (service, alerts, restart)
let cams = null; // Wi-Fi/IP camera reader (Android plugin or the PC Camera Helper) // set when the owner turns on at-rest encryption
let changesSinceAuto = 0;
function markDirty() {
  dirty = true; changesSinceAuto++; changesSinceDrive++;
  if (saveTimer) return;
  saveTimer = setTimeout(save, 150);
}
async function save() {
  saveTimer = null;
  if (!dirty || !driver) return;
  if (saving || (localDb && localDb.inTx)) { saveTimer = setTimeout(save, 200); return; }
  saving = true; dirty = false;
  try {
    const bytes = driver.export();
    slot = slot === 'A' ? 'B' : 'A';
    seq++;
    const rec = vaultKey ? { enc: await VaultCrypto.encryptBytes(vaultKey, bytes), seq, savedAt: Date.now(), version: VERSION }
      : { bytes, seq, savedAt: Date.now(), version: VERSION };
    await idbPut(store, slot, rec);
    emit('saved', { at: Date.now(), size: bytes.length });
  } catch (e) {
    dirty = true;
    console.error('[save] failed', e);
    emit('save-failed', String(e && e.message || e));
    saveTimer = setTimeout(save, 3000);
  } finally { saving = false; }
}
/** Wait until every change so far is safely stored (also waits for a save already in progress). */
async function flushAll() {
  for (let i = 0; i < 200; i++) {
    if (saving) { await new Promise((r) => setTimeout(r, 25)); continue; }
    if (!dirty) return true;
    clearTimeout(saveTimer); saveTimer = null;
    await save();
  }
  return !dirty;
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && dirty) save(); });
window.addEventListener('pagehide', () => { if (dirty) save(); });
window.addEventListener('beforeunload', (e) => { if (dirty || saving) { save(); e.preventDefault(); e.returnValue = ''; } });

// ---------- start ----------
let backend = null, SQL = null, lastCheckIn = 0;
listeners.set('sync-status', new Set([(s) => { if (s && s.state !== 'syncing') lastCheckIn = Date.now(); }]));
const ready = (async () => {
  if (navigator.locks) {
    const got = await new Promise((resolve) => {
      navigator.locks.request('faceledger-online-app', { ifAvailable: true }, (lock) => { resolve(!!lock); return lock ? new Promise(() => {}) : undefined; });
    });
    if (!got) throw Object.assign(new Error('FaceLedger is already open in another tab or window. Close it there, then reload this page.'), { code: 'other_tab' });
  }
  // the database engine: a file next to the page (its reading started as the page opened)
  const wasm = new Uint8Array(await window.FLAssets.bytes('wasm/sql-wasm.wasm'));
  SQL = await initSqlJs({ wasmBinary: wasm });
  store = await idb();
  // if the owner turned on at-rest encryption, unlock before anything is read into memory
  protMeta = ((await idbGet(store, 'prot').catch(() => null)) || null);
  if (protMeta && protMeta.vault) vaultKey = await promptUnlock(protMeta.vault);
  else protMeta = null;
  // newest good copy wins; a damaged slot falls back to the other one
  const raw = [await idbGet(store, 'A').catch(() => null), await idbGet(store, 'B').catch(() => null)]
    .map((c, i) => c && { ...c, slot: i ? 'B' : 'A' }).filter(Boolean);
  for (const c of raw) { // decrypt an encrypted slot before checking/loading it
    if (c.enc && vaultKey) { try { c.bytes = await VaultCrypto.decryptBytes(vaultKey, c.enc); } catch (e) { c.bytes = null; } }
  }
  const copies = raw.filter((c) => c.bytes && isSqlite(c.bytes)).sort((a, b) => b.seq - a.seq);
  for (const c of copies) {
    try {
      driver = new SqlJsDriver(SQL, c.bytes, markDirty);
      localDb = new LocalDB(driver);
      seq = c.seq; slot = c.slot;
      break;
    } catch (e) { console.warn('[load] slot', c.slot, 'damaged:', e.message); driver = null; localDb = null; }
  }
  if (!localDb) { driver = new SqlJsDriver(SQL, null, markDirty); localDb = new LocalDB(driver); }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  // The install ID (one free trial per install) lives in the database and, as a second copy, in the
  // browser's own storage, so it stays the same if either is kept. A restored backup never replaces it.
  try {
    const kept = localDb.kvGet('install.id') || localStorage.getItem('fl.installId');
    if (kept && /^[0-9a-f-]{36}$/i.test(kept)) { if (localDb.kvGet('install.id') !== kept) localDb.kvSet('install.id', kept); }
  } catch (e) { /* storage off */ }
  // Online mode: the licence comes from the server after an email + password login and is verified
  // with the baked-in key. `licenceOnly` keeps every row on this device (nothing is ever uploaded).
  backend = createBackend({
    db: localDb, config: { serverUrl: ONLINE.serverUrl, licencePublicKey: ONLINE.licencePublicKey },
    appVersion: VERSION, platform: 'offline', emit, log,
    newId: () => crypto.randomUUID(), offline: false, licenceOnly: true,
  });
  try { localStorage.setItem('fl.installId', localDb.kvGet('install.id')); } catch (e) { /* storage off */ }
  Object.assign(backend.handlers, platformHandlers());
  createBiometric({ backend }).install(); // fingerprint unlock (phone app)
  // Wi-Fi/IP cameras: start/stop readers whenever the camera list changes
  bg = createBackground({ backend, emit });
  cams = createCameraManager({ emit, getCameras: () => backend.localSettings().cameras, keepInBackground: () => bg.watching() });
  if (!listeners.has('state')) listeners.set('state', new Set());
  listeners.get('state').add(() => { cams.sync(); bg.apply(); });
  await bg.start();
  cams.sync();
  await save();
  // licence check-in: once now (the app was opened), then every 10 minutes while it is open
  backend.sync.start(CHECK_IN_MS);
  // Android pauses timers while the app is put away: coming back after more than 10 minutes checks in at once
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastCheckIn > CHECK_IN_MS) backend.sync.syncNow();
  });
  setInterval(() => backend.pushState(), 10 * 60e3); // licence countdown, backup reminder
  setTimeout(() => autoBackup.run({ reason: 'start' }), 5000);
  setInterval(() => autoBackup.run({ reason: 'timer' }), 60 * 60e3); // hourly
  setInterval(() => driveBackup.stage().catch(() => {}), 60 * 60e3); // the file the 11 PM Drive backup sends
  setTimeout(() => driveBackup.stage().catch(() => {}), 20000);
})();

// ---------- automatic backup to a folder the owner chose ----------
// Writes ONE file, FaceLedger-backup.db, replaced about every hour (and when the app is put away) whenever
// something changed. The dated FaceLedger-auto-YYYY-MM-DD.db files older builds wrote are removed after a good write.
const autoBackup = {
  FILE: 'FaceLedgerOnline-backup.db', // its own name: the offline app may keep FaceLedger-backup.db in the same folder
  OLD: /^FaceLedgerOnline-auto-\d{4}-\d{2}-\d{2}\.db$/,
  async meta() { return (await idbGet(store, 'autoBackupMeta').catch(() => null)) || {}; },
  async setMeta(patch) { const m = { ...(await this.meta()), ...patch }; await idbPut(store, 'autoBackupMeta', m); return m; },
  async dir() { return idbGet(store, 'backupDir').catch(() => null); },
  // Android app: the folder comes from Android's own picker ({native:true, uri, name})
  async permission(dir, ask) {
    if (!dir) return null;
    if (dir.native) {
      const cap = nativeApp();
      if (!cap) return 'denied';
      const r = await cap.nativePromise('FLDevice', 'backupFolderOk', { uri: dir.uri }).catch(() => ({}));
      return r.ok ? 'granted' : 'prompt';
    }
    if (!dir.queryPermission) return 'granted';
    let p = await dir.queryPermission({ mode: 'readwrite' });
    if (p !== 'granted' && ask) p = await dir.requestPermission({ mode: 'readwrite' });
    return p;
  },
  async status() {
    const dir = await this.dir();
    const m = await this.meta();
    return { supported: !!nativeApp() || typeof window.showDirectoryPicker === 'function', folder: dir ? dir.name : null, permission: await this.permission(dir, false), last: m.last || 0, lastFile: m.file || '', error: m.error || '', size: m.size || 0 };
  },
  async choose() {
    const cap = nativeApp();
    if (cap) {
      const r = await cap.nativePromise('FLDevice', 'backupPickFolder', {});
      if (!r || !r.uri) return this.status(); // cancelled
      return this.useFolder({ native: true, uri: r.uri, name: r.name || 'FaceLedger' });
    }
    const dir = await window.showDirectoryPicker({ id: 'faceledger-backups', mode: 'readwrite', startIn: 'documents' });
    return this.useFolder(dir);
  },
  async useFolder(dir) {
    await idbPut(store, 'backupDir', dir);
    await this.run({ force: true, ask: true });
    return this.status();
  },
  async off() { await idbPut(store, 'backupDir', null); await this.setMeta({ error: '' }); return this.status(); },
  async run({ force = false, ask = false } = {}) {
    if (this.running) return this.status();
    this.running = true;
    try {
      const dir = await this.dir();
      if (!dir) return this.status();
      if ((await this.permission(dir, ask)) !== 'granted') {
        if (dir.native && ask) throw new Error('The backup folder is no longer available. Choose it again.');
        return this.status();
      }
      const m = await this.meta();
      const name = this.FILE;
      if (!force && m.file === name && changesSinceAuto === 0) return this.status();
      await flushAll();
      const bytes = driver.export();
      changesSinceAuto = 0;
      if (dir.native) {
        // Android: written natively beside the old file, checked, then swapped in; old dated files removed
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        await nativeApp().nativePromise('FLDevice', 'backupWrite', { uri: dir.uri, name, base64: btoa(bin), keep: 0, pattern: this.OLD.source }); // never the offline app's files
        await this.setMeta({ last: Date.now(), file: name, size: bytes.length, error: '' });
        emit('auto-backup', await this.status());
        return this.status();
      }
      const fh = await dir.getFileHandle(name, { create: true });
      const w = await fh.createWritable(); // written to a temporary file, swapped in on close
      await w.write(bytes);
      await w.close();
      const check = new Uint8Array(await (await fh.getFile()).arrayBuffer());
      if (check.length !== bytes.length || !isSqlite(check)) throw new Error('backup file did not verify');
      // one backup file only: remove the dated ones older builds wrote
      const autos = [];
      for await (const [n, h] of dir.entries()) if (h.kind === 'file' && this.OLD.test(n)) autos.push(n);
      for (const old of autos) await dir.removeEntry(old).catch(() => {});
      await this.setMeta({ last: Date.now(), file: name, size: bytes.length, error: '' });
      emit('auto-backup', await this.status());
    } catch (e) {
      console.warn('[auto-backup]', e);
      changesSinceAuto++; // try again next time
      await this.setMeta({ error: String(e && e.message || e) }).catch(() => {});
    } finally { this.running = false; }
    return this.status();
  },
};
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && changesSinceAuto > 0 && backend) autoBackup.run({ reason: 'hidden' }); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && changesSinceDrive > 0 && backend) driveBackup.stage().catch(() => {}); });
// ---------- Google Drive backup: the owner's own Drive, encrypted on the phone first ----------
// Only the Android app can sign in to Google (drive.file scope: the app sees only the files it made).
// The page encrypts the database (shared/backup-crypto.js) and hands the file to the app, which keeps
// the latest one and uploads it: now ("Back up now") or at 11 PM by WorkManager, even with the app closed.
// The key comes from the owner's account password and stays on this phone (never in a backup or online).
let changesSinceDrive = 1;
const driveNative = () => {
  if (window.__flDriveMock) return window.__flDriveMock; // (tests: a stand-in for the Android side)
  const cap = nativeApp();
  return cap ? { call: (m, o) => cap.nativePromise('FLDevice', m, o || {}) } : null;
};
const driveBackup = {
  async key() { return idbGet(store, 'driveKey').catch(() => null); },
  async options() { return { nightly: true, wifiOnly: false, photos: true, ...((localDb && localDb.kvGet('drive.options')) || {}) }; },
  firstUse() { let f = localDb.kvGet('app.firstUse'); if (!f) { f = Date.now(); localDb.kvSet('app.firstUse', f); } return f; },
  async status() {
    const n = driveNative();
    const firstUse = this.firstUse();
    const tipDue = Date.now() - firstUse > 3 * 86400e3;
    if (!n) return { available: false, connected: false, tipDue: false };
    const k = await this.key();
    let st = {}; try { st = (await n.call('driveStatus')) || {}; } catch (e) { st = {}; }
    return { available: true, connected: !!(k && st.connected), email: st.email || '', last: Number(st.last) || 0, size: Number(st.size) || 0, error: st.error || '', options: await this.options(), tipDue };
  },
  /** The encrypted file of this shop's data, handed to the app (kept until the next one). */
  async stage(force) {
    const n = driveNative(), k = await this.key();
    if (!n || !k) return false;
    if (!force && changesSinceDrive === 0) return true;
    // an empty shop (a new phone before its restore) never replaces the backups in Drive
    const has = localDb.get('SELECT (SELECT COUNT(*) FROM customers WHERE deleted = 0) + (SELECT COUNT(*) FROM entries) + (SELECT COUNT(*) FROM products WHERE deleted = 0) n').n;
    if (!has) return false;
    await flushAll();
    let bytes = driver.export();
    const o = await this.options();
    if (!o.photos) { // "Include product photos" off: a copy without them
      const c = new SqlJsDriver(SQL, bytes, () => {});
      c.exec("UPDATE products SET photo = NULL WHERE photo IS NOT NULL AND photo != ''");
      bytes = c.export(); c.close();
    }
    const shop = localDb.kvGet('shop') || {};
    const file = await BackupCrypto.encrypt(bytes, k, { at: Date.now(), shop: shop.id || '', app: VERSION });
    changesSinceDrive = 0;
    await n.call('driveStage', { base64: BackupCrypto.b64(file), size: file.length, nightly: o.nightly, wifiOnly: o.wifiOnly });
    return true;
  },
  async connect(password) {
    const n = driveNative(); if (!n) throw err('Google Drive backup works in the phone app.');
    const r = await n.call('driveConnect', {}); // Google's own sign-in sheet (drive.file only)
    // not connected: hand back Google's own reason (status code, name, message) for the screen to explain
    if (!r || !r.connected) return { failed: { code: Number(r && r.code) || 0, name: (r && r.codeName) || '', message: (r && (r.message || r.error)) || '' } };
    await idbPut(store, 'driveKey', await BackupCrypto.newKey(password));
    const o = await this.options();
    await n.call('driveSchedule', { nightly: o.nightly, wifiOnly: o.wifiOnly });
    changesSinceDrive = 1; await this.stage(true);
    return this.status();
  },
  async backupNow() {
    const n = driveNative(); if (!n) throw err('Google Drive backup works in the phone app.');
    const staged = await this.stage(true);
    if (!staged) throw err('Nothing to back up yet.');
    const r = await n.call('driveUpload', {});
    if (r && r.error) throw err(r.error);
    return this.status();
  },
  async setOptions(patch) {
    const o = { ...(await this.options()), ...patch };
    localDb.kvSet('drive.options', o);
    const n = driveNative(); if (n) await n.call('driveSchedule', { nightly: o.nightly, wifiOnly: o.wifiOnly }).catch(() => {});
    changesSinceDrive = 1; this.stage(true).catch(() => {});
    return o;
  },
  async disconnect() {
    const n = driveNative(); if (n) await n.call('driveDisconnect', {}).catch(() => {});
    await idbPut(store, 'driveKey', null);
    return this.status();
  },
  async list() { const n = driveNative(); if (!n) return []; const r = await n.call('driveList', {}); return (r && r.files) || []; },
  async restore(id, password) {
    const n = driveNative(); if (!n) throw err('Google Drive backup works in the phone app.');
    const r = await n.call('driveDownload', { id: String(id) });
    if (!r || !r.base64) throw err((r && r.error) || 'Could not download the backup.');
    let opened;
    try { opened = await BackupCrypto.decrypt(BackupCrypto.unb64(r.base64), password); }
    catch (e) { throw err(e.code === 'bad_password' ? 'Wrong password: use the account password you had when this backup was made.' : 'This file is not a FaceLedger backup.', e.code || 'invalid'); }
    // the key for new backups on this phone: the same password (a new salt)
    await idbPut(store, 'driveKey', await BackupCrypto.newKey(password));
    return restoreBytes(opened.bytes, 'Google Drive ' + new Date(Number(opened.header.at) || Date.now()).toISOString().slice(0, 16));
  },
};

ready.catch((e) => showFatal(e.message));

// Lock screen shown at boot when at-rest encryption is on. Resolves with the data key once unlocked.
function promptUnlock(vault) {
  return new Promise((resolve) => {
    const show = () => {
      const o = document.createElement('div');
      o.id = 'flLock';
      o.style = 'position:fixed;inset:0;background:#1f272e;display:flex;align-items:center;justify-content:center;z-index:99999;font-family:system-ui,Arial;padding:16px';
      o.innerHTML = `<form id="flLockForm" style="background:#fff;color:#1f272e;padding:26px;border-radius:12px;width:330px;max-width:92vw;box-shadow:0 10px 40px rgba(0,0,0,.4)">
        <h2 style="margin:0 0 6px">FaceLedger</h2>
        <p style="margin:0 0 14px;color:#5b6570;font-size:13.5px;line-height:1.5">এই ডিভাইস খুলতে পাসকোড দিন। রিকভারি কোডও দিতে পারেন।<br>Enter your passcode to unlock this device. You can also type your recovery code.</p>
        <input id="flPass" type="password" autocomplete="current-password" style="width:100%;padding:10px;border:1px solid #cfd6dd;border-radius:8px;font-size:16px;box-sizing:border-box">
        <div id="flPassErr" style="color:#b91c1c;font-size:13px;min-height:18px;margin:6px 0"></div>
        <button style="width:100%;padding:11px;background:#1f272e;color:#fff;border:0;border-radius:8px;font-size:15px;font-weight:700;cursor:pointer">খুলুন / Unlock</button>
      </form>`;
      document.body.appendChild(o);
      const f = o.querySelector('#flLockForm'), inp = o.querySelector('#flPass'), er = o.querySelector('#flPassErr');
      setTimeout(() => inp.focus(), 60);
      f.onsubmit = async (e) => {
        e.preventDefault();
        er.textContent = ''; const btn = f.querySelector('button'); btn.disabled = true;
        try { const key = await VaultCrypto.unlock(vault, inp.value); o.remove(); resolve(key); }
        catch (x) { er.textContent = 'পাসকোড বা রিকভারি কোড ভুল / Wrong passcode or recovery code'; btn.disabled = false; inp.select(); }
      };
    };
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  });
}

// ---------- things the browser does ----------
// Inside the Android app a web download goes nowhere: hand the file to Android's share sheet
// (Files, Google Drive, WhatsApp...) and print through Android printing instead.
function nativeDevice() {
  const cap = window.Capacitor;
  return cap && cap.isNativePlatform && cap.isNativePlatform() && cap.Plugins && cap.Plugins.FLDevice ? cap : null;
}

// update progress/status from the native installer -> a window event the page listens to
let flUpdateWired = false;
function flUpdateBridge(cap) {
  if (flUpdateWired || !cap) return;
  flUpdateWired = true;
  try { cap.addListener('FLDevice', 'update', (d) => { try { window.dispatchEvent(new CustomEvent('fl-update', { detail: d || {} })); } catch (e) {} }); } catch (e) { flUpdateWired = false; }
}
function blobToBase64(blob) {
  return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).split(',')[1] || ''); r.onerror = () => reject(r.error); r.readAsDataURL(blob); });
}
function download(blob, name) {
  const cap = nativeDevice();
  if (cap) {
    return blobToBase64(blob).then((b64) => cap.nativePromise('FLDevice', 'share', { name, base64: b64, mime: blob.type || 'application/octet-stream' }));
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
window.flSaveFile = download;
function pickFile(accept) {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = accept;
    inp.onchange = () => resolve(inp.files[0] || null);
    inp.click();
  });
}
const err = (message, code = 'invalid') => Object.assign(new Error(message), { code });

function platformHandlers() {
  return {
    'app.openLogs': () => null,
    'app.installUpdate': () => location.reload(),
    'app.canInstall': () => false,
    'app.install': () => false,
    'print.printers': () => [],
    // in-app update (Android): compare build, then download + stream-install the newer APK
    'update.info': async () => {
      const cap = nativeDevice();
      if (!cap) return { native: false };
      const r = await cap.nativePromise('FLDevice', 'appBuild', {}).catch(() => ({}));
      return { native: true, build: Number(r.build) || 0, versionName: r.versionName || '', canInstall: !!r.canInstall };
    },
    'update.install': ({ url }) => {
      const cap = nativeDevice();
      if (!cap) return Promise.reject(new Error('not_native'));
      flUpdateBridge(cap);
      return cap.nativePromise('FLDevice', 'installUpdate', { url: String(url || '') });
    },
    'update.allow': () => {
      const cap = nativeDevice();
      if (!cap) return Promise.reject(new Error('not_native'));
      return cap.nativePromise('FLDevice', 'openInstallSettings', {});
    },
    'open.url': ({ url }) => {
      const u = String(url || '');
      if (!/^(https:\/\/wa\.me\/|sms:|tel:)/.test(u)) throw new Error('bad_url');
      if (nativeDevice()) return nativeDevice().nativePromise('FLDevice', 'openUrl', { url: u }).then(() => true);
      window.open(u, '_blank', 'noopener'); return true;
    },
    'print.html': ({ html }) => (nativeDevice() ? nativeDevice().nativePromise('FLDevice', 'print', { html: String(html), name: 'FaceLedger' }).then(() => true) : new Promise((resolve) => {
      const f = document.createElement('iframe');
      f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
      f.srcdoc = String(html);
      f.onload = () => setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) {} setTimeout(() => { f.remove(); resolve(true); }, 1500); }, 150);
      document.body.appendChild(f);
    })),
    'file.saveText': ({ name, content, ext }) => { download(new Blob([(ext === 'csv' ? '﻿' : '') + String(content)], { type: ext === 'csv' ? 'text/csv' : 'text/plain' }), name || 'export.' + (ext || 'txt')); return name; },
    'camera.test': async ({ url }) => { backend.sess.require('cameras.manage'); return cams.snapshot(String(url || '')); },
    'camera.status': () => (cams ? cams.status() : {}),
    'camera.restart': ({ id }) => (cams ? cams.restart(String(id)) : false),
    'camera.scan': async () => { backend.sess.require('cameras.manage'); return cams.scan(); },
    'camera.helper': () => cams.helperInfo(),
    // Android app: record a Wi-Fi camera to a video file; list, play, share and delete recordings
    'rec.start': ({ id, name }) => { backend.sess.require('customer.view'); return cams.rec('record', { id: String(id), on: true, name: String(name || 'Camera') }); },
    'rec.stop': ({ id }) => cams.rec('record', { id: String(id), on: false }),
    'rec.state': () => cams.rec('recordState'),
    'rec.list': () => { backend.sess.require('customer.view'); return cams.rec('recordings'); },
    'rec.open': ({ uri }) => cams.rec('recordingOpen', { uri: String(uri) }),
    'rec.share': ({ uri, name }) => cams.rec('recordingShare', { uri: String(uri), name: String(name || '') }),
    'rec.delete': ({ uri }) => { backend.sess.require('cameras.manage'); return cams.rec('recordingDelete', { uri: String(uri) }); },
    // Android app: the window and WebView behind the page in the app's own background colour (never black)
    // Scan product: a high-resolution still + ML Kit Latin reading, on the phone (null where there is no native camera)
    'device.captureStill': (opts) => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'captureStill', opts || {}) : null; },
    'device.readText': (opts) => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'readText', opts || {}) : null; },
    // voice input (🎤 on Sell search and amount fields): Android's speech recogniser in Bangla
    // (the tests play the recogniser with window.__flSpeechStub)
    'device.speechAvailable': () => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'speechAvailable', {}) : window.__flSpeechStub ? window.__flSpeechStub.available() : { available: false }; },
    'device.listen': (opts) => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'listen', opts || {}) : window.__flSpeechStub ? window.__flSpeechStub.listen(opts) : { cancelled: true }; },
    'device.setBackground': ({ color }) => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'setBackground', { color: String(color || '#F5F5F5') }).then(() => true) : false; },
    'device.status': () => bg.status(),
    'device.openSettings': ({ what }) => bg.openSettings(String(what || 'app')),
    'device.notify': (o) => bg.notify(o || {}),
    // Android app: scan a barcode with the phone camera -> {code} or {cancelled:true}
    'device.scanBarcode': () => {
      const cap = nativeApp();
      if (!cap) throw new Error('scan_unavailable');
      return cap.nativePromise('FLDevice', 'scanBarcode', {});
    },
    'bridge.list': () => [],
    'backup.list': () => [],
    'backup.status': async () => ({ lastExport: localDb.kvGet('backup.lastExport', 0), customers: localDb.get('SELECT COUNT(*) n FROM customers WHERE deleted = 0').n, auto: await autoBackup.status() }),
    'vault.status': () => ({ supported: VaultCrypto.supported, protected: !!protMeta }),
    'vault.enable': async ({ passcode }) => {
      backend.sess.require('settings.manage');
      if (protMeta) throw err('This device is already protected.');
      if (!VaultCrypto.supported) throw err('This browser cannot encrypt data.');
      if (String(passcode || '').trim().length < 4) throw err('Choose a passcode of at least 4 characters.');
      const { vault, recoveryCode, dataKey } = await VaultCrypto.createVault(passcode);
      vaultKey = dataKey; protMeta = vault;
      await idbPut(store, 'prot', { vault });
      dirty = true; await flushAll(); dirty = true; await flushAll(); // rewrite both slots encrypted
      return { recoveryCode };
    },
    'vault.disable': async ({ secret }) => {
      backend.sess.require('settings.manage');
      if (!protMeta) return { ok: true };
      try { await VaultCrypto.unlock(protMeta.vault, secret); } catch (e) { throw err('Wrong passcode or recovery code.'); }
      vaultKey = null; protMeta = null;
      await idbPut(store, 'prot', null);
      dirty = true; await flushAll(); dirty = true; await flushAll(); // rewrite both slots in the clear
      return { ok: true };
    },
    'vault.changePasscode': async ({ current, next }) => {
      backend.sess.require('settings.manage');
      if (!protMeta) throw err('This device is not protected.');
      if (String(next || '').trim().length < 4) throw err('Choose a passcode of at least 4 characters.');
      try { await VaultCrypto.unlock(protMeta.vault, current); } catch (e) { throw err('Current passcode is wrong.'); }
      protMeta = await VaultCrypto.changePasscode(protMeta.vault, vaultKey, next);
      await idbPut(store, 'prot', { vault: protMeta });
      return { ok: true };
    },
    'backup.auto.choose': async () => { if (!backend.svc.needsOwnerSetup()) backend.sess.require('backup.manage'); return autoBackup.choose(); },
    'backup.auto.resume': () => autoBackup.run({ force: true, ask: true }),
    'backup.auto.run': () => { backend.sess.require('backup.manage'); return autoBackup.run({ force: true, ask: true }); },
    'backup.auto.off': () => { backend.sess.require('backup.manage'); return autoBackup.off(); },
    'backup.export': async () => {
      if (!backend.svc.needsOwnerSetup()) backend.sess.require('backup.manage');
      localDb.kvSet('backup.lastExport', Date.now());
      await flushAll();
      const shop = (backend.svc.getSettings().shop.name || 'shop').replace(/[^\wঀ-৿-]+/g, '-').slice(0, 40);
      const name = `FaceLedgerOnline-backup-${shop}-${new Date().toISOString().slice(0, 10)}.db`;
      download(new Blob([driver.export()], { type: 'application/octet-stream' }), name);
      backend.pushState();
      return name;
    },
    'backup.restore': async () => {
      if (!backend.svc.needsOwnerSetup()) backend.sess.require('backup.manage');
      const file = await pickFile('.db,application/octet-stream');
      if (!file) return null;
      return restoreBytes(new Uint8Array(await file.arrayBuffer()), file.name);
    },
    // ---- Google Drive backup (owner only) ----
    'drive.status': () => driveBackup.status(),
    'drive.connect': ({ password }) => { backend.sess.require('backup.manage'); return driveBackup.connect(String(password || '')); },
    'drive.backupNow': () => { backend.sess.require('backup.manage'); return driveBackup.backupNow(); },
    'drive.options': (o) => { backend.sess.require('backup.manage'); const p = {}; for (const k of ['nightly', 'wifiOnly', 'photos']) if (o && o[k] !== undefined) p[k] = !!o[k]; return driveBackup.setOptions(p); },
    'drive.disconnect': () => { backend.sess.require('backup.manage'); return driveBackup.disconnect(); },
    'drive.list': () => { backend.sess.require('backup.manage'); return driveBackup.list(); },
    'drive.restore': ({ id, password }) => { if (!backend.svc.needsOwnerSetup()) backend.sess.require('backup.manage'); return driveBackup.restore(id, String(password || '')); },
    // ---- night summary notification + share a picture (Android) ----
    'device.daySummary': (o) => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'daySummary', o || {}).then(() => true) : false; },
    'device.scheduleSummary': (o) => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'scheduleSummary', o || {}).then(() => true) : false; },
    'device.pendingOpen': () => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'takePendingOpen', {}) : null; },
    'device.shareImage': (o) => { const cap = nativeApp(); if (!cap) throw err('not_native'); return cap.nativePromise('FLDevice', 'shareImage', o || {}); },
  };
}

/** Put a backup's database in place of this phone's (same shop only), keeping this device's login. */
async function restoreBytes(bytes, fromName) {
  {
    {
      if (!isSqlite(bytes)) throw err('This file is not a FaceLedger backup.');
      let test;
      try {
        test = new LocalDB(new SqlJsDriver(SQL, bytes, () => {}));
        if (test.get("SELECT COUNT(*) n FROM sqlite_master WHERE name IN ('customers','entries','kv')").n !== 3) throw new Error('x');
      } catch (e) { throw err('This file is not a FaceLedger backup.'); }
      // A backup may be restored ONLY into the same shop account on this phone. Each backup carries the
      // shop it was made for (the shop id the server issued, and the login number); without this check a
      // shopkeeper could load another shop's backup and read its customers, dues and faces. The shop id is
      // the ground truth (it never changes, even if the number is edited on the server); the number is the
      // fallback for a very old backup that has no id. (Read these before the device keys are cleared below.)
      {
        const bShop = test.kvGet('shop'), bPhone = Phone.accountBD(test.kvGet('account.phone'));
        const mShop = localDb.kvGet('shop'), mPhone = Phone.accountBD(localDb.kvGet('account.phone'));
        const haveAccount = (mShop && mShop.id) || mPhone; // this phone is logged in to an account to protect
        let same = false;
        if (bShop && bShop.id && mShop && mShop.id) same = bShop.id === mShop.id; // id vs id
        else if (bPhone && mPhone) same = bPhone === mPhone;                      // number vs number (older backup)
        if (haveAccount && !same) {
          const lang = ((localDb.kvGet('local.settings') || {}).lang) === 'en' ? 'en' : 'bn';
          const who = Phone.displayBD(test.kvGet('account.phone')) || (bShop && bShop.name) || '';
          throw err(lang === 'en'
            ? `This backup belongs to a different shop${who ? ` (${who})` : ''}. You can only restore a backup made by this account.`
            : `এই ব্যাকআপ অন্য একটি দোকানের${who ? ` (${who})` : ''}। শুধু এই অ্যাকাউন্টে তৈরি ব্যাকআপ রিস্টোর করা যাবে।`, 'backup_other_shop');
        }
      }
      // the login and licence belong to THIS device, not to the backup file (which may come from another
      // device, or from the offline app) — everything else comes back from the file, including this-device
      // settings (cameras with their address/user/password, theme, printer, recognition). Only a backup with
      // no settings keeps this device's.
      const DEVICE_KEYS = ['install.id', 'account.created', 'account.phone', 'account.ownerName', 'account.address', 'account.extraPhone', 'device.localId', 'device.id', 'device.token', 'licence', 'shop', 'account.signedOut', 'sync.cursor', 'sync.lastOk'];
      for (const k of [...DEVICE_KEYS, 'sync.cleared', 'licence.publicKey', 'device.revoked', 'offline.installId', 'offline.keys', 'offline.firstRun', 'clock.maxSeen']) test.kvDel(k);
      for (const k of DEVICE_KEYS) { const v = localDb.kvGet(k); if (v != null) test.kvSet(k, v); }
      if (test.kvGet('local.settings') == null && localDb.kvGet('local.settings') != null) test.kvSet('local.settings', localDb.kvGet('local.settings'));
      test.kvDel('backup.lastExport');
      const merged = test.db.export();
      seq++; slot = slot === 'A' ? 'B' : 'A';
      await idbPut(store, slot, { bytes: merged, seq, savedAt: Date.now(), version: VERSION, restoredFrom: fromName });
      dirty = false;
      location.reload();
      return true;
    }
  }
}

function showFatal(msg) {
  const show = () => {
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;inset:0;background:#f3f0ea;display:flex;align-items:center;justify-content:center;padding:24px;z-index:9999;font:16px system-ui;text-align:center';
    el.innerHTML = '<div style="max-width:460px"><h2 style="margin:0 0 10px">FaceLedger</h2><p></p><button style="padding:10px 18px;border-radius:8px;border:1px solid #ccc;background:#fff">আবার খুলুন / Reload</button></div>';
    el.querySelector('p').textContent = msg;
    el.querySelector('button').onclick = () => location.reload();
    document.body.appendChild(el);
  };
  if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
}

window.fl = {
  platform: 'offline',
  async call(name, args) {
    try { await ready; } catch (e) { throw { name: 'FaceLedgerError', message: e.message, code: e.code || 'error' }; }
    const r = await backend.invoke(name, args);
    // (the records engine writes its messages in English; the page shows them in its language)
    if (!r.ok) throw { name: 'FaceLedgerError', message: window.I18N && window.I18N.tErr ? window.I18N.tErr(r.error) : r.error, code: r.code };
    return r.data;
  },
  on(event, cb) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(cb);
    return () => listeners.get(event).delete(cb);
  },
  ackFrame(id) { if (cams) cams.ack(id); },
  // Android app: Wi-Fi camera video shown natively at full quality (up to 4K 60) over the page's tile
  get nativeVideo() { const c = window.Capacitor; return !!(c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins.FLCamera) && !window.__flNoNativeVideo; },
  videoPlace(id, r) { if (cams) cams.place(id, r); },
  // Android app: the phone's own face engine (YuNet + SFace, see FaceEngine.java)
  async faceNative(method, o) { try { await ready; } catch (e) { /* reported by call() */ } return cams ? cams.rec(method, o) : Promise.reject(new Error('no_engine')); },
  videoOverlay(id, o) { if (cams) cams.overlay(id, o); },
  // Android app: the phone's own camera is read natively too (so it keeps working in the background)
  get nativeWebcam() { const c = window.Capacitor; return !!(c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins.FLCamera); },
  get nativeDevice() { const c = window.Capacitor; return !!(c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins.FLDevice); },
  watchInBackground() { return !!(bg && bg.watching()); },
  flush: () => flushAll(),
  // used by the automated tests (a real shop picks the folder with the browser's folder dialog)
  setBackupFolderForTest: async (dir) => { await ready; return autoBackup.useFolder(dir); },
  autoBackupNowForTest: async () => { await ready; return autoBackup.run({ force: true }); },
};
