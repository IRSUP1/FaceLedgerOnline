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
import { createBackground, homeCamOn, nativeDevice as nativeApp } from './background.js';
import { createCameraManager } from './cameras.js';
import { createBiometric } from './biometric.js';
import { createVoiceNotes } from './voicenotes.js';
import { createUsage } from './usage.js';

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
const idbDel = (db, k) => new Promise((ok, no) => { const t = db.transaction('files', 'readwrite'); t.objectStore('files').delete(k); t.oncomplete = ok; t.onerror = () => no(t.error); });
// b104: the change journal lives in the same store, one record per committed change: key j:<seq, 12 digits>
// (the same store, so a saved copy and the journal it makes old are written in ONE transaction — and no
// database upgrade, which an older build could not open)
/** b104: an error for the log only (never shown to the shop: the recovery screen has its own words). */
const logErr = (m) => new Error(m);
const jKey = (n) => 'j:' + String(n).padStart(12, '0');
const J_ALL = () => IDBKeyRange.bound('j:', 'j:~');
/** Several records in one transaction, stored ("strict") before it counts as done. dels: keys or key ranges removed first. */
const idbWrite = (db, puts, dels = []) => new Promise((ok, no) => {
  const t = db.transaction('files', 'readwrite', { durability: 'strict' }); const st = t.objectStore('files');
  for (const d of dels) st.delete(d);
  for (const [k, v] of puts) st.put(v, k);
  t.oncomplete = ok; t.onerror = () => no(t.error); t.onabort = () => no(t.error || new Error('aborted'));
});
/** The journal's records, oldest first: [{ key, rec }]. */
const idbJournal = (db) => new Promise((ok, no) => {
  const st = db.transaction('files').objectStore('files'); const kr = st.getAllKeys(J_ALL()), vr = st.getAll(J_ALL());
  vr.onsuccess = () => ok(kr.result.map((key, i) => ({ key, rec: vr.result[i] })));
  vr.onerror = () => no(vr.error); kr.onerror = () => no(kr.error);
});

const isSqlite = (u8) => u8 && u8.length > 100 && String.fromCharCode(...u8.subarray(0, 15)) === 'SQLite format 3';

/**
 * Make sql.js look like node:sqlite and tell us about every write.
 * b104: `journal` (the app's own database only): every write that succeeds is handed to it — BEGIN … COMMIT as one
 * unit, a write outside a transaction as a unit of its own; a rolled-back transaction is dropped.
 */
const isReadSql = (sql) => /^\s*(SELECT|PRAGMA\s+(quick_check|integrity_check|table_info))/i.test(sql);
const txWord = (sql) => { const m = /^\s*(BEGIN|COMMIT|END|ROLLBACK)\b/i.exec(sql); return m ? m[1].toUpperCase() : null; };
class SqlJsDriver {
  constructor(SQL, bytes, onWrite, journal) { this.SQL = SQL; this.d = new SQL.Database(bytes || undefined); this.onWrite = onWrite; this.stmts = new Map(); this.journal = journal || null; }
  exec(sql) {
    const j = this.journal, w = txWord(sql), read = isReadSql(sql);
    try { this.d.exec(sql); }
    catch (e) { if (j && !w && !read) j.unsure(); throw e; } // (a batch that failed part-way: only a full copy is sure)
    if (j) { if (w === 'BEGIN') j.begin(); else if (w === 'COMMIT' || w === 'END') j.commit(); else if (w === 'ROLLBACK') j.rollback(); else if (!read) j.add(sql, null); }
    if (!read) this.onWrite();
  }
  /** b103: a read's compiled statement is kept and used again (sql.js frees them all on export: see export()). */
  stmt(sql) {
    let st = this.stmts.get(sql);
    if (st) { this.stmts.delete(sql); this.stmts.set(sql, st); return st; }
    st = this.d.prepare(sql);
    this.stmts.set(sql, st);
    if (this.stmts.size > 300) { const [k, old] = this.stmts.entries().next().value; this.stmts.delete(k); try { old.free(); } catch (e) { /* */ } }
    return st;
  }
  dropStmts() { for (const st of this.stmts.values()) { try { st.free(); } catch (e) { /* already freed */ } } this.stmts.clear(); }
  prepare(sql) {
    const d = this.d, self = this;
    const bind = (p) => p.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
    const rows = (p, one) => {
      const st = self.stmt(sql);
      let ok = false;
      try {
        if (p.length) st.bind(bind(p));
        const out = [];
        // (b103: the column names once per call, not once per row as getAsObject does; the same objects)
        let names = null;
        while (st.step()) {
          if (!names) names = st.getColumnNames();
          const v = st.get(), o = {};
          for (let i = 0; i < names.length; i++) o[names[i]] = v[i];
          out.push(o);
          if (one) break;
        }
        ok = true;
        return out;
      } finally {
        try { st.reset(); } catch (e) { ok = false; }
        if (!ok) { self.stmts.delete(sql); try { st.free(); } catch (e) { /* */ } }
      }
    };
    return {
      get: (...p) => rows(p, true)[0],
      all: (...p) => rows(p, false),
      run: (...p) => { const b = p.length ? bind(p) : undefined; d.run(sql, b); if (self.journal) self.journal.add(sql, b || null); self.onWrite(); return { changes: d.getRowsModified() }; },
    };
  }
  close() { this.dropStmts(); this.d.close(); }
  export() { this.dropStmts(); return this.d.export(); }
}

// ---------- persistence ----------
let store = null, driver = null, localDb = null, seq = 0, saveTimer = null, saving = false, dirty = false, slot = 'A';
let vaultKey = null, protMeta = null;
let bg = null; // Android: background watching (service, alerts, restart)
let cams = null; // Wi-Fi/IP camera reader (Android plugin or the PC Camera Helper) // set when the owner turns on at-rest encryption
let changesSinceAuto = 1; // (b135: 1 = "look" at the start; whether anything really changed since the last copy is read from the data, see dataMark)
// b079: set once a restore has written its database — no ordinary save may land after it (the old database in
// memory would otherwise be saved with a newer number and opened again after the reload: the restore lost)
let restoring = false;

// ---------- b104: the change journal ----------
// Every committed change goes at once into a small journal record (stored "strict" before the call that made it
// returns to the screen). The whole database (a "full copy", slots A/B) is written only now and then: idle for
// 30 s, after 200 changes once the user pauses, when the app is put away or closed, and before a backup, a
// restore or a log-out. Start-up loads the newest good copy and replays the journal records after it, in order.
let jHead = 0;            // number of the last committed change (in memory)
let jQueue = [];          // committed, not yet stored
let jPumping = null;      // the writer, while it runs
let jBroken = false;      // a record could not be stored (or a change cannot be journaled): full copies only, until two have been written
let jBrokenCopies = 0;
let jSinceFull = 0;       // changes since the last full copy
let jTx = null;           // the open transaction's statements
let jUnsure = false;      // a write failed part-way: the next unit cannot be trusted, a full copy must cover it
let jOn = false;          // off while the database is loaded and the journal replayed
const slotJ = { A: 0, B: 0 }; // the last change each saved copy contains
let lastUnitAt = 0, lastInputAt = 0, lastFullSize = 0;
for (const ev of ['pointerdown', 'keydown', 'input', 'touchstart']) document.addEventListener(ev, () => { lastInputAt = Date.now(); }, { capture: true, passive: true });
const copyParams = (b) => (b ? b.map((v) => (v instanceof Uint8Array ? v.slice() : v)) : null);
const journal = {
  begin() { jTx = []; jUnsure = false; },
  add(sql, params) { if (!jOn) return; const st = [sql, copyParams(params)]; if (jTx) jTx.push(st); else this.unit([st]); },
  commit() { const t = jTx, bad = jUnsure; jTx = null; jUnsure = false; if (bad) this.unit(null); else if (t && t.length) this.unit(t); },
  rollback() { jTx = null; jUnsure = false; }, // (rolled back: whatever failed in it is gone too)
  /** A batch of statements failed part-way: what it left cannot be replayed — a full copy must cover it. */
  unsure() { if (!jOn) return; if (jTx) jUnsure = true; else this.unit(null); },
  unit(statements) {
    if (!jOn || restoring) return;
    jHead++; jSinceFull++; lastUnitAt = Date.now();
    if (!statements) { breakJournal('', true); return; }
    if (jBroken) return; // (not journaled: the full copy that is coming covers it)
    jQueue.push({ seq: jHead, st: statements });
    jPump();
  },
};
/** A unit as stored: JSON (a byte array as {"$u8": base64}); encrypted with the shop's key when at-rest encryption is on. */
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
const packJson = (u) => JSON.stringify(u, (k, v) => (v instanceof Uint8Array ? { $u8: b64(v) } : v));
const unpackJson = (t) => JSON.parse(t, (k, v) => (v && typeof v === 'object' && typeof v.$u8 === 'string' ? unb64(v.$u8) : v));
async function packUnit(u) {
  const json = packJson({ seq: u.seq, st: u.st });
  return vaultKey ? { seq: u.seq, enc: await VaultCrypto.encryptBytes(vaultKey, new TextEncoder().encode(json)) } : { seq: u.seq, json };
}
async function unpackUnit(rec) {
  if (rec && rec.enc) { if (!vaultKey) throw logErr('encrypted change without the key'); return unpackJson(new TextDecoder().decode(await VaultCrypto.decryptBytes(vaultKey, rec.enc))); }
  if (rec && typeof rec.json === 'string') return unpackJson(rec.json);
  throw logErr('not a change record');
}
/** Stores the queued units, oldest first, several in one transaction. */
function jPump() {
  if (jPumping) return jPumping;
  jPumping = (async () => {
    while (jQueue.length && !jBroken) {
      const batch = jQueue.splice(0, jQueue.length);
      try {
        const recs = await Promise.all(batch.map(packUnit));
        await idbWrite(store, batch.map((u, i) => [jKey(u.seq), recs[i]]));
        lastSaveOk = true;
        emit('saved', { at: Date.now(), size: lastFullSize, journal: batch[batch.length - 1].seq });
      } catch (e) {
        console.error('[journal] could not store', e);
        jQueue = [];
        breakJournal(String(e && e.message || e));
      }
    }
  })().finally(() => { jPumping = null; });
  return jPumping;
}
/** Every change made so far is stored (or the journal broke: the red bar is up). */
async function journalSettled() { for (let i = 0; i < 50 && (jQueue.length || jPumping); i++) await (jPumping || jPump()); }
/** No more journal records until two full copies are written. quiet: nothing failed to store (no red bar). */
function breakJournal(why, quiet) {
  jBroken = true; jBrokenCopies = 0; dirty = true;
  if (!quiet) { lastSaveOk = false; emit('save-failed', why); }
  clearTimeout(saveTimer); saveTimer = setTimeout(save, quiet ? 0 : 1000);
}

function markDirty() {
  if (restoring) return;
  dirty = true; changesSinceAuto++; changesSinceCloud++;
  // the journal makes each change safe; only without it (broken, or before it starts) is the whole copy written soon
  if ((jBroken || !jOn) && !saveTimer) saveTimer = setTimeout(save, 150);
}
/** A full copy: the whole database to the next slot, with the number of the last change in it; journal records
 *  that both copies now contain are removed in the same transaction. */
async function save() {
  saveTimer = null;
  if (restoring || !dirty || !driver) return;
  if (saving || (localDb && localDb.inTx)) { saveTimer = setTimeout(save, 200); return; }
  saving = true; dirty = false;
  const wasBroken = jBroken;
  try {
    const bytes = driver.export();
    const upTo = jHead; // (between transactions: every change up to here is in these bytes)
    slot = slot === 'A' ? 'B' : 'A';
    seq++;
    const rec = vaultKey ? { enc: await VaultCrypto.encryptBytes(vaultKey, bytes), seq, jseq: upTo, savedAt: Date.now(), version: VERSION }
      : { bytes, seq, jseq: upTo, savedAt: Date.now(), version: VERSION };
    const other = slot === 'A' ? 'B' : 'A';
    const keepAfter = Math.min(upTo, slotJ[other]); // (the other copy may be needed if this one is ever damaged)
    await idbWrite(store, [[slot, rec]], keepAfter > 0 ? [IDBKeyRange.bound(jKey(0), jKey(keepAfter))] : []);
    slotJ[slot] = upTo; jSinceFull = jHead - upTo; lastFullSize = bytes.length;
    lastSaveOk = true;
    if (wasBroken) { // the journal is used again once BOTH copies are past the gap the failure left
      if (++jBrokenCopies >= 2) { jBroken = false; jBrokenCopies = 0; } else { dirty = true; saveTimer = setTimeout(save, 0); }
    }
    emit('saved', { at: Date.now(), size: bytes.length, full: true });
    if (!acctKept) { try { const ph = localDb.kvGet('account.phone'); if (ph) { localStorage.setItem('fl.acctPhone', String(ph)); acctKept = true; } } catch (e) { /* */ } }
  } catch (e) {
    dirty = true; lastSaveOk = false;
    console.error('[save] failed', e);
    emit('save-failed', String(e && e.message || e));
    saveTimer = setTimeout(save, 3000);
  } finally { saving = false; }
}
let lastSaveOk = true, acctKept = false;
/** Wait until every change so far is in a full copy (also waits for a save already in progress). */
async function flushAll() {
  await journalSettled();
  let fails = 0;
  for (let i = 0; i < 200; i++) {
    if (saving) { await new Promise((r) => setTimeout(r, 25)); continue; }
    if (!dirty) return true;
    clearTimeout(saveTimer); saveTimer = null;
    await save();
    if (!lastSaveOk && ++fails >= 2) { if (!saveTimer) saveTimer = setTimeout(save, 3000); return false; } // (b102: the storage is full — say so, do not spin)
  }
  return !dirty;
}
// when a full copy is written: never while the user is typing or selling
setInterval(() => {
  if (!jOn || !dirty || saving || restoring || (localDb && localDb.inTx) || document.visibilityState === 'hidden') return;
  const now = Date.now(), quiet = Math.min(now - lastInputAt, now - lastUnitAt);
  if ((now - lastUnitAt >= 30000 && now - lastInputAt >= 30000) || (jSinceFull >= 200 && quiet >= 3000)) save();
}, 1000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && dirty) save(); });
window.addEventListener('pagehide', () => { if (dirty) save(); });
// (with the journal every change is already stored; the page asks to wait only while one is still being written)
window.addEventListener('beforeunload', (e) => { if (dirty) save(); if (jQueue.length || jPumping || (jBroken && dirty) || (!jOn && dirty)) { e.preventDefault(); e.returnValue = ''; } });

const DEVICE_KEYS = ['install.id', 'account.created', 'account.phone', 'account.ownerName', 'account.address', 'account.extraPhone', 'device.localId', 'device.id', 'device.token', 'licence', 'shop', 'account.signedOut', 'sync.cursor', 'sync.lastOk'];
// ---------- b102: reading the saved copies carefully ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** { ok: true, rec } — rec undefined when there is no record; { ok: false, error } when every try threw. */
async function readSlot(k) {
  let last = null;
  for (let i = 0; i < 3; i++) {
    try { return { ok: true, rec: await idbGet(store, k) }; } catch (e) { last = e; if (i < 2) await sleep(500); }
  }
  console.error('[load] reading', k, 'failed 3 times:', last);
  return { ok: false, error: String(last && last.message || last) };
}
/** b104: the journal's changes after copy number `from`, replayed in order. Throws at the first that cannot be. */
async function replayJournal(drv, from, recs) {
  let expect = from + 1, n = 0;
  for (const { key, rec } of recs) {
    const k = Number(String(key).slice(2));
    if (!(k > from)) continue; // (already in the copy)
    if (k !== expect) throw logErr(`change ${expect} is missing (the next stored is ${k})`);
    const u = await unpackUnit(rec);
    if (!u || u.seq !== k || !Array.isArray(u.st)) throw logErr(`change ${k} is not readable`);
    const many = u.st.length > 1;
    try {
      if (many) drv.d.exec('BEGIN');
      for (const [sql, params] of u.st) { if (params) drv.d.run(sql, params); else drv.d.exec(sql); }
      if (many) drv.d.exec('COMMIT');
    } catch (e) {
      if (many) { try { drv.d.exec('ROLLBACK'); } catch (x) { /* */ } }
      throw logErr(`change ${k} could not be replayed: ${e.message}`);
    }
    expect++; n++;
  }
  return { head: expect - 1, n };
}
/** Before any restore or fresh start: the copies that would not open are kept under A_bad_<time> / B_bad_<time>
 *  (b104: and the journal's records under J_bad_<time>, then removed). */
async function quarantine({ readA, readB }) {
  const at = Date.now();
  try {
    const jr = await idbJournal(store);
    if (jr.length) await idbWrite(store, [[`J_bad_${at}`, jr]], [J_ALL()]);
  } catch (e) { console.error('[quarantine] journal', e); }
  for (const [k, r] of [['A', readA], ['B', readB]]) {
    let rec = r.ok ? r.rec : undefined;
    if (!r.ok) { const again = await readSlot(k); if (again.ok) rec = again.rec; }
    if (rec === undefined && r.ok) continue; // nothing there
    await idbPut(store, `${k}_bad_${at}`, rec !== undefined ? rec : { unreadable: true, error: r.error || '', at });
  }
  try { localStorage.setItem('fl.quarantinedAt', String(at)); } catch (e) { /* */ }
  return at;
}
/** The recovery screen: "হিসাব খোলা যাচ্ছে না". Resolves 'fresh' or 'cloud' (then the app starts empty); a file restore reloads. */
function recoveryScreen(reads) {
  return new Promise((resolve) => {
    const show = () => {
      const o = document.createElement('div');
      o.id = 'flRecover';
      o.style.cssText = 'position:fixed;inset:0;background:#F2F4F7;color:#12263F;display:flex;align-items:center;justify-content:center;padding:16px;z-index:99999;font-family:system-ui,Arial;overflow:auto';
      const btn = 'display:block;width:100%;box-sizing:border-box;margin:8px 0 0;padding:12px;border-radius:12px;font-size:15.5px;font-weight:700;cursor:pointer;text-align:center;white-space:normal;line-height:1.35;';
      o.innerHTML = `<div style="background:#fff;border-radius:16px;padding:22px;max-width:420px;width:100%;box-shadow:0 6px 24px rgba(0,0,0,.12)">
        <h2 style="margin:0 0 6px;font-size:21px">হিসাব খোলা যাচ্ছে না</h2>
        <p style="margin:0 0 4px;color:#5B6879;font-size:14.5px;line-height:1.5">ফোনে রাখা হিসাব পড়া যাচ্ছে না। কিছুই মোছা হয়নি — আগে আবার চেষ্টা করুন, না হলে ব্যাকআপ থেকে ফেরান।</p>
        <p style="margin:0 0 10px;color:#8A93A0;font-size:13px;line-height:1.45">Your hisab cannot be opened. Nothing has been deleted — try again first, or restore from a backup.</p>
        <button type="button" id="rvRetry" style="${btn}background:#1E3A5F;color:#fff;border:0">আবার চেষ্টা / Try again</button>
        <button type="button" id="rvFile" style="${btn}background:#fff;color:#1E3A5F;border:1.5px solid #1E3A5F">ফোনের ব্যাকআপ ফাইল থেকে ফেরান / Restore from a backup file</button>
        <button type="button" id="rvCloud" style="${btn}background:#fff;color:#1E3A5F;border:1.5px solid #1E3A5F">অনলাইন ব্যাকআপ থেকে ফেরান / Restore from the online backup</button>
        <div id="rvErr" role="alert" style="color:#B3261E;font-size:14px;min-height:18px;margin-top:8px"></div>
        <details id="rvFreshD" style="margin-top:14px;border-top:1px solid #E5E9EF;padding-top:10px">
          <summary style="cursor:pointer;color:#B3261E;font-weight:700;font-size:14.5px">নতুন করে শুরু / Start again</summary>
          <p style="margin:8px 0;color:#5B6879;font-size:13.5px;line-height:1.45">পুরোনো হিসাব একপাশে রাখা থাকবে, কিন্তু অ্যাপ খালি খুলবে। নিশ্চিত হতে দোকানের মোবাইল নম্বর লিখুন। / The old copies are kept aside, but the app opens empty. Type the shop's mobile number to confirm.</p>
          <input id="rvPhone" inputmode="tel" autocomplete="off" placeholder="01XXXXXXXXX" style="width:100%;box-sizing:border-box;padding:11px;border:1.5px solid #CFD6DD;border-radius:10px;font-size:16px">
          <button type="button" id="rvFresh" style="${btn}background:#fff;color:#B3261E;border:1.5px solid #E5534B">নতুন করে শুরু / Start again</button>
        </details></div>`;
      document.body.appendChild(o);
      const er = o.querySelector('#rvErr');
      const busy = (on) => o.querySelectorAll('button').forEach((b) => { b.disabled = on; });
      o.querySelector('#rvRetry').onclick = () => location.reload();
      o.querySelector('#rvFile').onclick = async () => {
        er.textContent = '';
        const file = await pickFile('.db,application/octet-stream'); if (!file) return;
        busy(true);
        try { await restoreIntoEmpty(new Uint8Array(await file.arrayBuffer()), file.name, reads); }
        catch (e) { er.textContent = e.message || String(e); busy(false); }
      };
      o.querySelector('#rvCloud').onclick = async () => { busy(true); try { await quarantine(reads); o.remove(); resolve('cloud'); } catch (e) { er.textContent = e.message || String(e); busy(false); } };
      o.querySelector('#rvFresh').onclick = async () => {
        er.textContent = '';
        const typed = Phone.accountBD(o.querySelector('#rvPhone').value);
        let kept = ''; try { kept = Phone.accountBD(localStorage.getItem('fl.acctPhone')) || ''; } catch (e) { kept = ''; }
        if (!typed || (kept && typed !== kept)) { er.textContent = kept ? 'নম্বর মেলেনি। দোকানের মোবাইল নম্বর লিখুন। / That is not the shop\'s number.' : 'সঠিক মোবাইল নম্বর লিখুন। / Type a valid mobile number.'; return; }
        busy(true);
        try { await quarantine(reads); o.remove(); resolve('fresh'); } catch (e) { er.textContent = e.message || String(e); busy(false); }
      };
    };
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  });
}
/** A backup file restored on the recovery screen (no database is open): the same checks and clean-up as restoreBytes. */
async function restoreIntoEmpty(bytes, fromName, reads) {
  if (!isSqlite(bytes)) throw err('এটি FaceLedger ব্যাকআপ ফাইল নয়। / This file is not a FaceLedger backup.');
  let test;
  try {
    test = new LocalDB(new SqlJsDriver(SQL, bytes, () => {}));
    if (test.get("SELECT COUNT(*) n FROM sqlite_master WHERE name IN ('customers','entries','kv')").n !== 3) throw new Error('x');
  } catch (e) { throw err('এটি FaceLedger ব্যাকআপ ফাইল নয়। / This file is not a FaceLedger backup.'); }
  // this phone's login and licence cannot be read: the restored shop logs in again (as on a new phone)
  for (const k of [...DEVICE_KEYS, 'sync.cleared', 'licence.publicKey', 'device.revoked', 'offline.installId', 'offline.keys', 'offline.firstRun', 'clock.maxSeen', 'backup.lastExport', 'usage.consent']) test.kvDel(k);
  try { const id = localStorage.getItem('fl.installId'); if (id && /^[0-9a-f-]{36}$/i.test(id)) test.kvSet('install.id', id); } catch (e) { /* */ }
  const vn = createVoiceNotes({ nativeApp, idbGet, idbPut, idbDel, store, svc: () => null, onChange: () => {} });
  await vn.takeAudio(test).catch(() => 0);
  const out = test.db.export();
  await quarantine(reads);
  const top = Math.max(0, ...[reads.readA, reads.readB].map((r) => (r.ok && r.rec && Number(r.rec.seq)) || 0)) + 1;
  restoring = true;
  // (b104: the copy, B gone and an empty journal — in one transaction)
  await idbWrite(store, [['A', { bytes: out, seq: top, jseq: 0, savedAt: Date.now(), version: VERSION, restoredFrom: fromName }]], ['B', J_ALL()]);
  location.reload();
}

// ---------- start ----------
let backend = null, SQL = null, lastCheckIn = 0;
let voiceNotes = null; // b083: ভয়েস নোট (voicenotes.js)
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
  // b102: a read that throws is tried 3 times, 500 ms apart — and never taken for "nothing there"
  const readA = await readSlot('A'), readB = await readSlot('B'), readP = await readSlot('prot');
  protMeta = (readP.ok && readP.rec) || null;
  if (protMeta && protMeta.vault) vaultKey = await promptUnlock(protMeta.vault);
  else protMeta = null;
  // newest good copy wins; a damaged slot falls back to the other one
  const raw = [readA.ok ? readA.rec : null, readB.ok ? readB.rec : null]
    .map((c, i) => c && { ...c, slot: i ? 'B' : 'A' }).filter(Boolean);
  for (const c of raw) { // decrypt an encrypted slot before checking/loading it
    if (c.enc && vaultKey) { try { c.bytes = await VaultCrypto.decryptBytes(vaultKey, c.enc); } catch (e) { c.bytes = null; } }
  }
  const copies = raw.filter((c) => c.bytes && isSqlite(c.bytes)).sort((a, b) => b.seq - a.seq);
  for (const c of raw) slotJ[c.slot] = Number(c.jseq) || 0;
  // b104: the journal — the changes stored after the copies
  let jRecs = null, jErr = '';
  for (let i = 0; i < 3 && !jRecs; i++) { try { jRecs = await idbJournal(store); } catch (e) { jErr = String(e && e.message || e); if (i < 2) await sleep(500); } }
  let replayFailed = !jRecs;
  if (replayFailed) console.error('[load] the journal could not be read:', jErr);
  for (const c of copies) {
    if (replayFailed) break;
    let drv;
    try {
      drv = new SqlJsDriver(SQL, c.bytes, markDirty, journal);
      const qc = drv.d.exec('PRAGMA quick_check'); // (a damaged copy: the other one)
      if (!qc.length || qc[0].values[0][0] !== 'ok') throw logErr('quick_check: ' + (qc.length ? qc[0].values[0][0] : '?'));
    } catch (e) { console.warn('[load] slot', c.slot, 'damaged:', e.message); continue; }
    // the changes after this copy, in order; one that cannot be replayed stops everything (never skipped)
    try {
      const r = await replayJournal(drv, Number(c.jseq) || 0, jRecs);
      const qc = drv.d.exec('PRAGMA quick_check');
      if (!qc.length || qc[0].values[0][0] !== 'ok') throw logErr('quick_check after the changes: ' + (qc.length ? qc[0].values[0][0] : '?'));
      driver = drv;
      try { localDb = new LocalDB(driver); }
      catch (e) { if (r.n) throw e; console.warn('[load] slot', c.slot, 'did not open:', e.message); driver = null; localDb = null; continue; } // (nothing replayed: the other copy, as before)
      seq = c.seq; slot = c.slot;
      jHead = Math.max(r.head, ...raw.map((x) => Number(x.jseq) || 0));
      if (r.n) { dirty = true; console.log(`[load] ${r.n} change(s) replayed after copy ${c.slot}`); }
      break;
    } catch (e) { console.error('[load] the journal could not be replayed:', e); driver = null; localDb = null; replayFailed = true; jErr = e.message; }
  }
  if (!localDb) {
    // b102: a real first run has no record at all. A record that is there but did not load (damaged, cannot be
    // decrypted) or a read that kept failing is NOT a new shop: nothing is created or saved — the recovery screen.
    // (b104: nor are journal records that cannot be read or replayed)
    const there = replayFailed || [readA, readB].some((r) => !r.ok || r.rec) || (jRecs && jRecs.length);
    if (there) {
      const how = await recoveryScreen({ readA, readB });
      if (how === 'cloud') { try { localStorage.setItem('fl.recoverCloud', '1'); } catch (e) { /* */ } }
      seq = Math.max(0, ...raw.map((c) => Number(c.seq) || 0)); // the fresh copy is saved after the old ones
    }
    jHead = 0; slotJ.A = 0; slotJ.B = 0; // (the journal was set aside with the copies)
    driver = new SqlJsDriver(SQL, null, markDirty, journal); localDb = new LocalDB(driver);
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); // (once, at start; the answer does not matter)
  try { const ph = localDb.kvGet('account.phone'); if (ph) localStorage.setItem('fl.acctPhone', String(ph)); } catch (e) { /* (the recovery screen asks for it) */ }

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
  // b083: ভয়েস নোট (audio in the phone's private storage; the recorder is a foreground service in the app)
  voiceNotes = createVoiceNotes({ nativeApp, idbGet, idbPut, idbDel, store, svc: () => backend.svc, onChange: () => {} });
  Object.assign(backend.handlers, platformHandlers());
  createBiometric({ backend }).install(); // fingerprint unlock (phone app)
  // Wi-Fi/IP cameras: start/stop readers whenever the camera list changes
  bg = createBackground({ backend, emit });
  cams = createCameraManager({ emit, getCameras: () => backend.localSettings().cameras, keepInBackground: () => bg.watching(), homeOn: homeCamOn });
  if (!listeners.has('state')) listeners.set('state', new Set());
  listeners.get('state').add(() => { cams.sync(); bg.apply(); });
  // b135: the Home camera switched on or off, a recording begun or ended: the Wi-Fi readers follow at once (bg listens itself)
  for (const ev of ['fl-watch', 'fl-recording']) window.addEventListener(ev, () => cams.sync());
  await cams.recState();
  await bg.start();
  cams.sync();
  await save();
  jOn = true; // b104: from here every committed change is journaled at once
  // licence check-in: once now (the app was opened), then every 10 minutes while it is open
  backend.sync.start(CHECK_IN_MS);
  // Android pauses timers while the app is put away: coming back after more than 10 minutes checks in at once
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastCheckIn > CHECK_IN_MS) backend.sync.syncNow();
  });
  setInterval(() => backend.pushState(), 10 * 60e3); // licence countdown, backup reminder
  // b135: at the start and every hour, one after the other and never while someone is typing or selling (see "calm")
  const hourly = () => { calmLater('backup', () => autoBackup.run({ reason: 'timer' })); calmLater('cloud', () => cloudBackup.stage().catch(() => {})); }; // (cloud: what the 11 PM online backup sends)
  calmLater('voice', () => { voiceNotes.wake().catch(() => {}); voiceNotes.purgeDeleted().catch(() => {}); });
  hourly(); setInterval(hourly, 60 * 60e3);
  // b083: a recording finished while the page was asleep (the notification's থামান, the 10-minute limit)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') voiceNotes.wake().catch(() => {}); });
  { const cap = nativeApp(); if (cap) { try { cap.addListener('FLDevice', 'voiceNote', (d) => { voiceNotes.wake().catch(() => {}).then(() => emit('voice-note', d || {})); }); } catch (e) { /* older app */ } } }
  // b134: the saved answer, the first count of the day, and the day's one request (never at once, never while in use)
  { const a = localDb.kvGet('usage.consent'); if (a === true || a === false || usageStore.on()) usageApply(a === true); } // (not asked in these books: nothing kept from before)
  usage('app_open');
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { usage('app_open'); usageSendSoon(20000); } });
  window.addEventListener('online', () => usageSendSoon(10000));
  setInterval(() => usageSendSoon(0), 60 * 60e3);
  usageSendSoon(0);
  // the barcode scanner and the English text reader of Google Play services: asked for at most once a day, until both are here
  { const cap = nativeApp(); if (cap) calmLater('modules', () => cap.nativePromise('FLDevice', 'prefetchModules', {}).catch(() => {})); }
  calmStart();
})();

// ---------- b135: a calm start ----------
// The PIN screen and Home come first. What can wait stands in this line: one job at a time, only while Home is drawn
// (or nobody has come for a while), nobody has touched the phone for 4 seconds, nothing was just saved and no sheet is
// open; after a job that did real work the next one waits a few seconds more. A job already in the line is not added twice.
const CALM_PAUSE = 4000, CALM_GAP = 5000, CALM_NOHOME = 90000;
const calm = { q: [], home: false, from: Date.now(), next: 0, busy: false, timer: null };
window.__flCalm = []; // (tests: [name, started at, took ms])
window.addEventListener('fl-home', () => { calm.home = true; });
let lastScrollAt = 0; document.addEventListener('scroll', () => { lastScrollAt = Date.now(); }, { capture: true, passive: true }); // (a list still gliding counts as being used)
function calmLater(name, fn) { const i = calm.q.findIndex((j) => j.name === name); if (i >= 0) calm.q[i].fn = fn; else calm.q.push({ name, fn }); calmStart(); }
const CALM_ORDER = ['voice', 'faces', 'update', 'backup', 'cloud', 'usage', 'stats', 'modules'];
const CALM_AWAY = new Set(['voice', 'backup', 'cloud', 'usage', 'modules']); // (put away: nobody is disturbed; what shows something waits)
function calmFree() {
  const now = Date.now(), rest = Math.min(now - lastInputAt, now - lastUnitAt, now - lastScrollAt);
  if (calm.busy || now < calm.next) return false;
  if (document.hidden) return rest >= CALM_PAUSE && !jQueue.length && !saving && calm.q.some((j) => CALM_AWAY.has(j.name));
  if (!calm.home && now - calm.from < CALM_NOHOME) return false;
  if (rest < CALM_PAUSE || jQueue.length || saving) return false;
  return !document.querySelector('dialog[open]') || rest >= 60000; // (a sale or a form is open: not now)
}
async function calmTick() {
  calm.timer = null;
  if (calm.q.length && calmFree()) {
    calm.q.sort((a, b) => CALM_ORDER.indexOf(a.name) - CALM_ORDER.indexOf(b.name));
    const j = calm.q.splice(document.hidden ? calm.q.findIndex((x) => CALM_AWAY.has(x.name)) : 0, 1)[0], t0 = Date.now();
    calm.busy = true;
    try { await Promise.race([Promise.resolve(j.fn()), sleep(120000)]); } catch (e) { console.warn('[calm]', j.name, e); }
    calm.busy = false;
    const ms = Date.now() - t0;
    window.__flCalm.push([j.name, t0, ms]); if (window.__flCalm.length > 60) window.__flCalm.shift();
    calm.next = Date.now() + (ms > 60 ? CALM_GAP : 500);
  }
  if (calm.q.length) calmStart();
}
function calmStart() { if (!calm.timer && calm.q.length) calm.timer = setTimeout(calmTick, document.hidden ? 5000 : 500); }

// Copies of the whole shop (the phone's backup file, the online backup) are heavy: never two at once.
let heavyLast = Promise.resolve();
function heavy(fn) { const p = heavyLast.then(fn, fn); heavyLast = p.catch(() => {}); return p; }

/**
 * A short mark of the shop's data: two equal marks = nothing a backup holds has changed. Read from the data itself (row
 * counts and change times of every table, and the settings), so it is right also after the app was killed. Left out: the
 * log of who logged in, and what the app notes for itself (last check-in, clock, licence).
 */
const MARK_SKIP = /^(sync\.|clock\.|device\.|install\.|offline\.|licence|backup\.lastExport|app\.firstUse|resume\.staff|privacy\.lastPurge|usage\.consent|account\.(signedOut|created))/;
function dataMark() {
  const out = [];
  for (const { name } of localDb.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT IN ('kv', 'sync_errors', 'audit') ORDER BY name")) {
    try { const r = localDb.get(`SELECT COUNT(*) n, COALESCE(SUM(updated_at % 1000003), 0) s, COALESCE(MAX(updated_at), 0) m, COALESCE(SUM(deleted), 0) d FROM ${name}`); out.push(`${name}:${r.n}:${r.s}:${r.m}:${r.d}`); } catch (e) { /* a table without change times: not one of the shop's */ }
  }
  let h = 5381, g = 52711;
  for (const r of localDb.all('SELECT k, v FROM kv ORDER BY k')) if (!MARK_SKIP.test(r.k)) for (const c of [r.k + '=' + r.v + ';']) for (let i = 0; i < c.length; i++) { const x = c.charCodeAt(i); h = (Math.imul(h, 33) ^ x) >>> 0; g = (Math.imul(g, 31) + x) >>> 0; }
  return out.join('|') + '|kv:' + h.toString(36) + g.toString(36);
}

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
  run(o) { return this.running ? this.status() : heavy(() => this.run0(o)); }, // (b135: never beside the online backup)
  async run0({ force = false, ask = false } = {}) {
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
      const mark = dataMark();
      if (!force && m.file === name && !m.error && m.mark === mark) { changesSinceAuto = 0; return this.status(); } // (b135: the file already holds all this)
      await flushAll();
      const bytes = await voiceNotes.withAudio(driver.export(), SqlJsDriver, SQL); // (b083: with the voice notes' audio)
      changesSinceAuto = 0;
      if (dir.native) {
        // Android: written natively beside the old file, checked, then swapped in; old dated files removed
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        await nativeApp().nativePromise('FLDevice', 'backupWrite', { uri: dir.uri, name, base64: btoa(bin), keep: 0, pattern: this.OLD.source }); // never the offline app's files
        await this.setMeta({ last: Date.now(), file: name, size: bytes.length, error: '', mark });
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
      await this.setMeta({ last: Date.now(), file: name, size: bytes.length, error: '', mark });
      emit('auto-backup', await this.status());
    } catch (e) {
      console.warn('[auto-backup]', e);
      changesSinceAuto++; // try again next time
      await this.setMeta({ error: String(e && e.message || e) }).catch(() => {});
    } finally { this.running = false; }
    return this.status();
  },
};
// Put away: first the whole copy in the app's own storage (every sale is already in the journal), then the phone's backup
// file, then the online backup — one after the other (b135). Back before they are all done: the rest waits for a pause.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'hidden' || !backend || !jOn) return;
  await flushAll().catch(() => {});
  if (changesSinceAuto > 0) await autoBackup.run({ reason: 'hidden' }).catch(() => {});
  if (changesSinceCloud <= 0) return;
  if (document.visibilityState === 'hidden') await cloudBackup.stage().catch(() => {});
  else calmLater('cloud', () => cloudBackup.stage().catch(() => {}));
});
// ---------- FaceLedger ক্লাউড: the online backup, encrypted on the phone first (b071; b077: on FaceLedger's server) ----------
// The account is the shop's FaceLedger login (this device's token, the shop's id); the Android app talks to
// the server (the same Worker as the login and licence: /api/v1/backups). The page makes the backup:
// the same database the file backup holds (customers' face photos and face codes left out unless the owner
// turns them on), gzip → AES-256-GCM chunks with the key from the owner's BACKUP password (PBKDF2-SHA256,
// 600,000 rounds; shared/backup-crypto.js) — and hands the sealed chunks to the app, which keeps the newest
// and uploads them: now ("এখনই ব্যাকআপ") or at 11 PM by WorkManager, even with the app closed.
// The password never leaves the phone; the derived key is kept only if the owner chose "এই ফোনে মনে রাখুন"
// (wrapped by the Android Keystore).
let changesSinceCloud = 1, cloudKeyMem = null;
const MAX_CLOUD_BYTES = 10 * 1024 * 1024;
// b079: what NEVER goes online — photos (customers, products, staff), voice notes and face recognition data.
// They stay on this phone and in the phone file backup ("ফোনে ফাইল রাখুন"). Each group: [table, columns],
// the first column says whether the row has it.
const LOCAL_ONLY = [['customers', ['photo', 'photo_own']], // (b126: photo_own says what kind of photo it is, so it stays with it)
   ['customers', ['descriptors', 'sface']], ['customers', ['voice', 'voice_ms']], ['products', ['photo']], ['staff', ['photo']]];
const isText = (col) => col === 'photo' || col === 'voice';
const cloudNative = () => {
  if (window.__flCloudMock) return window.__flCloudMock; // (tests: a stand-in for the Android side)
  const cap = nativeApp();
  return cap ? { call: (m, o) => cap.nativePromise('FLDevice', m, o || {}) } : null;
};
/** The shop's FaceLedger login, handed to the app with every status check (no token = logged out). */
const cloudAccount = () => {
  const token = (localDb && localDb.kvGet('device.token')) || '', shop = (localDb && localDb.kvGet('shop')) || {};
  return { server: String(ONLINE.serverUrl || ''), token: ONLINE.serverUrl ? String(token) : '', uid: shop.id ? 'shop_' + shop.id : '' };
};
const cloudErr = (code, extra) => Object.assign(err({
  offline: 'No internet connection.', signin: 'Log in to your FaceLedger account first.', none: 'There is no online backup yet.',
  damaged: 'This backup is damaged.', bad_password: 'Wrong backup password.', need_password: 'Type your backup password.',
  too_big: 'The backup is over 10 MB.', unavailable: 'Online backup works in the phone app.', cancel: 'Sign-in was cancelled.',
  reauth: 'Sign in with Google again to delete the account.', failed: 'Online backup failed. Try again.', nothing: 'Nothing to back up yet.',
  too_many: 'Too many online backups today. Try again tomorrow.', not_ready: 'The backup is still being saved. Try again in a minute.',
}[code] || 'Online backup failed. Try again.', code), extra || {});
const cloudBackup = {
  async options() { const o = { auto: true, wifiOnly: true, remember: true, ...((localDb && localDb.kvGet('cloud.options')) || {}) }; delete o.faces; return o; },
  async status() {
    const n = cloudNative();
    if (!n) return { available: false, signedIn: false };
    let st = {}; try { st = (await n.call('cloudStatus', cloudAccount())) || {}; } catch (e) { st = {}; }
    const o = await this.options();
    let firstUse = localDb.kvGet('app.firstUse'); if (!firstUse) { firstUse = Date.now(); localDb.kvSet('app.firstUse', firstUse); }
    const empty = !localDb.get('SELECT (SELECT COUNT(*) FROM customers WHERE deleted = 0) + (SELECT COUNT(*) FROM entries) n').n;
    return { empty, tipDue: Date.now() - firstUse > 3 * 86400e3, available: !!st.available, configured: !!st.configured, signedIn: !!st.signedIn, email: st.email || String(localDb.kvGet('account.phone') || ''), last: Number(st.last) || 0, bytes: Number(st.lastBytes) || 0,
      error: st.error || '', hasKey: !!(cloudKeyMem || st.remembered), remembered: !!st.remembered, options: o };
  },
  async key() {
    if (cloudKeyMem) return cloudKeyMem;
    const n = cloudNative(); if (!n) return null;
    try { const r = await n.call('cloudKeyGet'); if (r && r.key) { cloudKeyMem = JSON.parse(r.key); return cloudKeyMem; } } catch (e) { /* none */ }
    return null;
  },
  async keep(k, remember) {
    cloudKeyMem = k;
    const n = cloudNative(); if (n) await n.call('cloudKeyPut', { key: remember ? JSON.stringify(k) : '' }).catch(() => {});
  },
  /** The database as it goes online: customers' face photos / face codes out unless the owner turned them on. */
  async plainBytes() {
    await flushAll();
    const c = new SqlJsDriver(SQL, driver.export(), () => {});
    // b078/b079: photos, voice notes and face data NEVER go online (no switch) — they stay on this phone and in the
    // file backup ("ফোনে ফাইল রাখুন"); videos are separate files and never in any backup.
    for (const [tbl, cols] of LOCAL_ONLY) c.exec(`UPDATE ${tbl} SET ${cols.map((k) => `${k} = ${isText(k) ? "''" : 'NULL'}`).join(', ')} WHERE ${cols[0]} IS NOT NULL${isText(cols[0]) ? ` AND ${cols[0]} != ''` : ''}`);
    // b083: no voice notes at all online (their audio is never in the database; the rows go too)
    c.exec('DELETE FROM voice_notes'); c.exec('DROP TABLE IF EXISTS voice_audio');
    c.exec('VACUUM'); // (the old bytes would otherwise stay in SQLite's free pages)
    const bytes = c.export(); c.close();
    return bytes;
  },
  /** b078/b079: an online backup has no photos, voice notes or face data — keep the ones this phone already has
   *  (same row id, empty in the restored row). A new phone has none. */
  keepLocalPhotos(plain) {
    if (!localDb) return plain;
    const c = new SqlJsDriver(SQL, plain, () => {});
    try {
      for (const [tbl, cols] of LOCAL_ONLY) {
        const k0 = cols[0];
        let rows = [];
        try { rows = localDb.all(`SELECT id, ${cols.join(', ')} FROM ${tbl} WHERE ${k0} IS NOT NULL${isText(k0) ? ` AND ${k0} != ''` : ''}`); } catch (e) { rows = []; }
        if (!rows.length) continue;
        // (an online backup from before a column was added: give it the column first)
        { const has = new Set(c.prepare(`PRAGMA table_info(${tbl})`).all().map((x) => x.name)); for (const k of cols) if (!has.has(k)) c.exec(`ALTER TABLE ${tbl} ADD COLUMN ${k} ${k === 'photo_own' ? 'INTEGER' : 'TEXT'}`); }
        const up = c.prepare(`UPDATE ${tbl} SET ${cols.map((k) => `${k} = ?`).join(', ')} WHERE id = ? AND (${k0} IS NULL${isText(k0) ? ` OR ${k0} = ''` : ''})`);
        for (const r of rows) up.run(...cols.map((k) => r[k]), r.id);
      }
      // b083: this phone's voice notes stay (an online backup has none)
      let vns = []; try { vns = localDb.all('SELECT * FROM voice_notes'); } catch (e) { vns = []; }
      if (vns.length) {
        const ks = Object.keys(vns[0]);
        const ins = c.prepare(`INSERT OR IGNORE INTO voice_notes (${ks.join(', ')}) VALUES (${ks.map(() => '?').join(', ')})`);
        for (const r of vns) ins.run(...ks.map((k) => r[k]));
      }
      return c.export();
    } finally { c.close(); }
  },
  /** Seal this shop's data and hand it to the app (kept until the next one). → true | false (nothing to do) */
  stage(force) { return heavy(() => this.stage0(force)); }, // (b135: never beside the phone's backup file)
  async stage0(force) {
    const n = cloudNative(); if (!n) return false;
    const k = await this.key(); if (!k) return false;
    let st = {}; try { st = (await n.call('cloudStatus', cloudAccount())) || {}; } catch (e) { return false; }
    if (!st.available || !st.signedIn || !st.uid) return false;
    if (!force && changesSinceCloud === 0) return true;
    // an empty shop (a new phone before its restore) never replaces the backups online
    const has = localDb.get('SELECT (SELECT COUNT(*) FROM customers WHERE deleted = 0) + (SELECT COUNT(*) FROM entries) + (SELECT COUNT(*) FROM products WHERE deleted = 0) n').n;
    if (!has) return false;
    // b135: these very data were sealed (or sent) already: nothing to do, and nothing is read or packed
    const mark = dataMark(), kept = (await idbGet(store, 'cloudMark').catch(() => null)) || {};
    if (!force && kept.mark === mark && kept.uid === st.uid && (kept.hash === st.lastHash || st.staged === true)) { changesSinceCloud = 0; return true; }
    const keep = (hash) => idbPut(store, 'cloudMark', { mark, uid: st.uid, hash }).catch(() => {});
    const plain = await this.plainBytes();
    const plainHash = await BackupCrypto.sha256hex(plain);
    changesSinceCloud = 0;
    if (!force && plainHash === st.lastHash) { await keep(plainHash); return true; } // unchanged since the last online backup
    const backupId = Array.from(crypto.getRandomValues(new Uint8Array(15)), (b) => 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[b % 62]).join('');
    const sealed = await BackupCrypto.sealChunks(plain, k, { uid: st.uid, backupId });
    if (sealed.bytes > MAX_CLOUD_BYTES) throw cloudErr('too_big');
    const stage = { uid: st.uid, backupId, appVersion: String(VERSION).slice(0, 20), bytes: sealed.bytes, sha256: sealed.sha256, salt: sealed.salt, iter: sealed.iter,
      plainHash, force: !!force, parts: sealed.parts.map((x) => ({ data: BackupCrypto.b64(x.data), iv: BackupCrypto.b64(x.iv) })) };
    await n.call('cloudStage', { json: JSON.stringify(stage) });
    await keep(plainHash);
    return true;
  },
  async signIn() {
    const n = cloudNative(); if (!n) throw cloudErr('unavailable');
    const r = await n.call('cloudSignIn', cloudAccount());
    if (!r || r.error) throw cloudErr((r && r.error) || 'failed', { detail: r && r.message });
    return this.status();
  },
  /** First use: the backup password (typed twice on the screen) → the key; then the first backup. */
  async setPassword(password, remember) {
    if (String(password).length < 6) throw err('The password must be at least 6 characters.', 'invalid');
    const k = await BackupCrypto.newKey(password);
    const o = await this.options(); o.remember = remember !== false; localDb.kvSet('cloud.options', o);
    await this.keep(k, o.remember);
    const n = cloudNative(); if (n) await n.call('cloudSchedule', { auto: o.auto, wifiOnly: o.wifiOnly }).catch(() => {});
    return this.backupNow();
  },
  async backupNow(password) {
    const n = cloudNative(); if (!n) throw cloudErr('unavailable');
    if (password) { const o = await this.options(); await this.keep(await BackupCrypto.newKey(password), o.remember); }
    if (!(await this.key())) throw cloudErr('need_password');
    const staged = await this.stage(true);
    if (!staged) throw cloudErr('nothing');
    const r = await n.call('cloudUpload', {});
    if (!r || r.error) throw cloudErr((r && r.error) || 'failed', { detail: r && r.message });
    usage('backup_done', { where: 'cloud' });
    return this.status();
  },
  async setOptions(patch) {
    const o = { ...(await this.options()), ...patch };
    localDb.kvSet('cloud.options', o);
    const n = cloudNative(); if (n) await n.call('cloudSchedule', { auto: o.auto, wifiOnly: o.wifiOnly }).catch(() => {});
    if (patch.remember !== undefined && cloudKeyMem) await this.keep(cloudKeyMem, o.remember);
    return o;
  },
  async list() {
    const n = cloudNative(); if (!n) throw cloudErr('unavailable');
    const r = await n.call('cloudList', {});
    if (!r || r.error) throw cloudErr((r && r.error) || 'failed');
    if (!(r.backups || []).length) throw cloudErr('none');
    return r.backups.map((b) => ({ id: b.id, at: Number(b.createdAt) || 0, bytes: Number(b.bytes) || 0, app: b.appVersion || '' }));
  },
  async restore(id, password) {
    const n = cloudNative(); if (!n) throw cloudErr('unavailable');
    const r = await n.call('cloudDownload', { id: String(id) });
    if (!r || r.error) throw cloudErr((r && r.error) || 'failed');
    let plain;
    try {
      plain = await BackupCrypto.openChunks({ parts: (r.parts || []).map((x) => ({ data: BackupCrypto.unb64(x.data), iv: BackupCrypto.unb64(x.iv) })), sha256: r.sha256, salt: r.salt, iter: r.iter, uid: r.uid, backupId: r.id || id }, { password: String(password) });
    } catch (e) { throw cloudErr(e.code === 'bad_password' ? 'bad_password' : 'damaged'); }
    // new backups from this phone: the same password (a new salt), remembered as the owner chose — kept
    // before the restore, which reloads the page
    const o = await this.options(), k = await BackupCrypto.newKey(password);
    await this.keep(k, o.remember);
    const out = await restoreBytes(this.keepLocalPhotos(plain), 'FaceLedger ক্লাউড ' + new Date(Number(r.createdAt) || Date.now()).toISOString().slice(0, 16));
    usage('restore_done', { where: 'cloud' });
    return out;
  },
  async deleteBackups() {
    const n = cloudNative(); if (!n) throw cloudErr('unavailable');
    const r = await n.call('cloudDeleteAll', {});
    if (!r || r.error) throw cloudErr((r && r.error) || 'failed');
    return this.status();
  },
  async deleteAccount() {
    const n = cloudNative(); if (!n) throw cloudErr('unavailable');
    const r = await n.call('cloudDeleteAccount', {});
    if (!r || r.error) throw cloudErr((r && r.error) || 'failed');
    cloudKeyMem = null; localDb.kvSet('cloud.options', null);
    return this.status();
  },
  async signOut() {
    const n = cloudNative(); if (n) await n.call('cloudSignOut', {}).catch(() => {});
    return this.status();
  },
};

// ---------- anonymous usage + crash data (b071): OFF until the owner says হ্যাঁ ----------
// One allow-list. No amounts, names, phones, ids or free text ever: only these events and these values.
const USAGE = {
  app_open: {}, sale_done: { mode: ['cash', 'baki'], by: ['amount', 'items'] }, baki_collected: { part: 'bool' },
  customer_added: { has_name: 'bool', has_photo: 'bool' }, product_added: { via: ['type', 'scan'] }, camera_on: {},
  backup_done: { where: ['cloud', 'file'] }, restore_done: { where: ['cloud', 'file'] },
};
function usage(name, params) {
  try {
    const spec = USAGE[name];
    if (!spec || !localDb || localDb.kvGet('usage.consent') !== true) return false;
    const p = {};
    for (const [k, allow] of Object.entries(spec)) {
      const v = params && params[k];
      if (allow === 'bool') { if (typeof v === 'boolean') p[k] = v; } else if (allow.includes(v)) p[k] = v;
    }
    (window.__flUsageLog || (window.__flUsageLog = [])).push({ name, p });
    usageStore.count(name, p);
    return true;
  } catch (e) { return false; }
}
// which saves count as which event (only the allow-listed facts: never an amount, a name or a phone)
const USAGE_HOOK = {
  'svc.createSale': (a, r) => ['sale_done', { mode: r && r.due > 0 ? 'baki' : 'cash', by: a.items ? 'items' : 'amount' }],
  'svc.createQuickBaki': (a) => ['sale_done', { mode: 'baki', by: a.items ? 'items' : 'amount' }],
  'svc.createPayment': (a, r) => ['baki_collected', { part: !!(r && r.part) }],
  'svc.createCustomer': (a) => ['customer_added', { has_name: !!String(a.name || '').trim(), has_photo: !!(a.photo || a.descriptors || a.sface) }],
  'svc.saveProduct': (a) => (a.id ? null : ['product_added', { via: a.barcode || (a.looks && a.looks.length) ? 'scan' : 'type' }]),
  'backup.export': (a, r) => (r ? ['backup_done', { where: 'file' }] : null),
  'backup.restore': (a, r) => (r ? ['restore_done', { where: 'file' }] : null),
};
// b134: counted on the phone, sent once a day to FaceLedger's own server (usage.js); Android keeps its own crash notes
const usageStore = createUsage({
  build: +((/· b0*(\d+)/.exec(VERSION) || [])[1] || 0),
  account: () => cloudAccount(),
  notes: () => { const n = cloudNative(); return n ? n.call('usageNotes', {}) : null; },
  idle: () => Date.now() - lastInputAt > 4000 && !jQueue.length,
});
let usageTimer = null;
const usageSendSoon = (ms) => { clearTimeout(usageTimer); usageTimer = setTimeout(() => calmLater('usage', () => usageStore.send()), ms); }; // (b135: in the line, never while someone is working)
const usageApply = (on) => { usageStore.consent(on); const n = cloudNative(); if (n) n.call('usageConsent', { on }).catch(() => {}); };
const usageConsent = (on) => { localDb.kvSet('usage.consent', !!on); usageApply(!!on); if (on) usageSendSoon(10000); return { consent: !!on }; };
// errors of the page itself (type, line, column); an answer of the app like "no internet" carries a code and is not one
window.addEventListener('error', (e) => { if (e && (e.error || e.lineno)) usageStore.pageError(e.error, e.lineno, e.colno); });
window.addEventListener('unhandledrejection', (e) => { const r = e && e.reason; if (r instanceof Error && !r.code) usageStore.pageError(r); });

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
// (Files, WhatsApp...) and print through Android printing instead.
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
      if (!/^(https:\/\/wa\.me\/|sms:|smsto:|tel:)/.test(u)) throw new Error('bad_url'); // (b093: smsto: the phone's Messages, text written in)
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
    'device.mediaVolume': () => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'mediaVolume', {}).catch(() => ({ cur: -1, max: -1 })) : window.__flVolumeStub ? window.__flVolumeStub() : { cur: -1, max: -1 }; },
    'device.speechAvailable': () => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'speechAvailable', {}) : window.__flSpeechStub ? window.__flSpeechStub.available() : { available: false }; },
    'device.listen': (opts) => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'listen', opts || {}) : window.__flSpeechStub ? window.__flSpeechStub.listen(opts) : { cancelled: true }; },
    'device.insets': () => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'insets', {}).catch(() => null) : null; },
    'device.setBackground': ({ color, top, bottom, dark }) => {
      const cap = nativeApp(); if (!cap) return false;
      // b109 (edge to edge, target 36): the system-bar icons through Capacitor's SystemBars — light on the navy status bar;
      // on the navigation bar dark on the white nav, light at night. (A phone without the plugin simply keeps its own.)
      for (const [bar, style] of [['StatusBar', 'DARK'], ['NavigationBar', dark ? 'DARK' : 'LIGHT']]) { try { cap.nativePromise('SystemBars', 'setStyle', { bar, style }).catch(() => {}); } catch (e) { /* */ } }
      return cap.nativePromise('FLDevice', 'setBackground', { color: String(color || '#F5F5F5'), top: String(top || '#1E3A5F'), bottom: String(bottom || '#FFFFFF') }).then(() => true);
    },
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
      download(new Blob([await voiceNotes.withAudio(driver.export(), SqlJsDriver, SQL)], { type: 'application/octet-stream' }), name); // (b083: with the voice notes' audio)
      backend.pushState();
      return name;
    },
    'backup.restore': async () => {
      if (!backend.svc.needsOwnerSetup()) backend.sess.require('backup.manage');
      const file = await pickFile('.db,application/octet-stream');
      if (!file) return null;
      return restoreBytes(new Uint8Array(await file.arrayBuffer()), file.name);
    },
    // ---- b083: ভয়েস নোট ----
    'vn.mic': (o) => voiceNotes.mic(!!(o && o.request)),
    'vn.start': (o) => voiceNotes.start(o || {}),
    'vn.pause': () => voiceNotes.pause(),
    'vn.resume': () => voiceNotes.resume(),
    'vn.stop': (o) => voiceNotes.stop(o || {}),
    'vn.status': () => voiceNotes.status(),
    'vn.url': ({ id }) => { backend.svc.requireVoice(); const n = backend.svc.getVoiceNote({ id }); return voiceNotes.url(n.file || n.id); },
    'vn.purge': () => voiceNotes.purgeDeleted(),
    'vn.size': () => voiceNotes.size(),
    // ---- FaceLedger ক্লাউড: the online backup (owner only) ----
    'cloud.status': () => cloudBackup.status(),
    'cloud.signIn': () => { if (!backend.svc.needsOwnerSetup()) backend.sess.require('backup.manage'); return cloudBackup.signIn(); },
    'cloud.setPassword': ({ password, remember }) => { backend.sess.require('backup.manage'); return cloudBackup.setPassword(String(password || ''), remember !== false); },
    'cloud.backupNow': (o) => { backend.sess.require('backup.manage'); return cloudBackup.backupNow(o && o.password ? String(o.password) : ''); },
    'cloud.options': (o) => { backend.sess.require('backup.manage'); const p = {}; for (const k of ['auto', 'wifiOnly', 'remember']) if (o && o[k] !== undefined) p[k] = !!o[k]; return cloudBackup.setOptions(p); },
    'cloud.list': () => { if (!backend.svc.needsOwnerSetup()) backend.sess.require('backup.manage'); return cloudBackup.list(); },
    'cloud.restore': ({ id, password }) => { if (!backend.svc.needsOwnerSetup()) backend.sess.require('backup.manage'); return cloudBackup.restore(id, String(password || '')); },
    'cloud.deleteBackups': () => { backend.sess.require('backup.manage'); return cloudBackup.deleteBackups(); },
    'cloud.deleteAccount': () => { backend.sess.require('backup.manage'); return cloudBackup.deleteAccount(); },
    'cloud.signOut': () => { backend.sess.require('backup.manage'); return cloudBackup.signOut(); },
    // ---- anonymous usage + crash data (asked once; changed in আরও → গোপনীয়তা) ----
    'usage.get': () => ({ consent: localDb.kvGet('usage.consent'), asked: localDb.kvGet('usage.consent') === true || localDb.kvGet('usage.consent') === false }),
    'usage.set': ({ on }) => usageConsent(!!on),
    'usage.event': ({ name, params }) => usage(String(name || ''), params || {}),
    // ---- night summary notification + share a picture (Android) ----
    'device.daySummary': (o) => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'daySummary', o || {}).then(() => true) : false; },
    'device.scheduleSummary': (o) => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'scheduleSummary', o || {}).then(() => true) : false; },
    'device.pendingOpen': () => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'takePendingOpen', {}) : null; },
    // b093: বাকির রিমাইন্ডার — the plan for Android's alarms; the 10-second test; "পরে" taken from a notification
    'device.remindPlan': (o) => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'remindPlan', o || {}) : (window.__flRemind ? window.__flRemind('plan', o) : null); },
    'device.remindStatus': () => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'remindStatus', {}) : (window.__flRemind ? window.__flRemind('status') : null); },
    'device.remindTest': (o) => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'remindTest', o || {}) : (window.__flRemind ? window.__flRemind('test', o) : null); },
    'device.remindAsk': () => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'remindAsk', {}) : (window.__flRemind ? window.__flRemind('ask') : null); },
    'device.remindTakeLater': () => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'remindTakeLater', {}) : (window.__flRemind ? window.__flRemind('later') : { list: [] }); },
    'device.takeShared': () => { const cap = nativeApp(); return cap ? cap.nativePromise('FLDevice', 'takeShared', {}) : {}; }, // (b117: Share → FaceLedger)
    'device.pickImage': () => { const cap = nativeApp(); if (!cap) throw err('not_native'); return cap.nativePromise('FLDevice', 'pickImage', {}); }, // (b117: the system photo picker)
    'device.pickContact': () => { const cap = nativeApp(); if (!cap) throw err('not_native'); return cap.nativePromise('FLDevice', 'pickContact', {}); }, // (b090: ফোনবুক)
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
      // (b102: DEVICE_KEYS is shared with the recovery screen's restore)
      for (const k of [...DEVICE_KEYS, 'sync.cleared', 'licence.publicKey', 'device.revoked', 'offline.installId', 'offline.keys', 'offline.firstRun', 'clock.maxSeen']) test.kvDel(k);
      for (const k of DEVICE_KEYS) { const v = localDb.kvGet(k); if (v != null) test.kvSet(k, v); }
      // (b071) the usage-data answer belongs to this phone, not to the backup
      { const u = localDb.kvGet('usage.consent'); if (u === true || u === false) test.kvSet('usage.consent', u); else test.kvDel('usage.consent'); }
      if (test.kvGet('local.settings') == null && localDb.kvGet('local.settings') != null) test.kvSet('local.settings', localDb.kvGet('local.settings'));
      test.kvDel('backup.lastExport');
      await voiceNotes.takeAudio(test); // (b083: the voice notes' audio goes to this phone's private storage)
      const merged = test.db.export();
      // b079: freeze ordinary saves first, and let one already under way finish, so the restored copy is the newest
      restoring = true; clearTimeout(saveTimer); saveTimer = null;
      for (let i = 0; saving && i < 400; i++) await new Promise((r) => setTimeout(r, 25));
      seq++; slot = slot === 'A' ? 'B' : 'A';
      // b104: the restored copy and an empty journal in ONE transaction (no older change can be replayed over it)
      await journalSettled();
      try { await idbWrite(store, [[slot, { bytes: merged, seq, jseq: jHead, savedAt: Date.now(), version: VERSION, restoredFrom: fromName }]], [J_ALL()]); }
      catch (e) { restoring = false; throw e; }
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

/**
 * b103: before the big reads the screens make when they draw (and draw again after a change), the call waits for
 * a task of its own (a MessageChannel hop, in order) — so a refresh made of several such reads is no longer one
 * long freeze: the screen can draw and answer a tap between them. Writes run on at once, as before.
 */
const nextTask = (() => {
  if (typeof MessageChannel === 'undefined') return () => new Promise((r) => setTimeout(r, 0));
  const ch = new MessageChannel(), q = [];
  ch.port1.onmessage = () => { const f = q.shift(); if (f) f(); };
  return () => new Promise((r) => { q.push(r); ch.port2.postMessage(0); });
})();
const OWN_TASK = new Set(['svc.listCustomers', 'svc.homeFeed', 'svc.homeToday', 'svc.history', 'svc.report', 'svc.analytics', 'svc.stockReport',
  'svc.todayAsk', 'svc.quickInfo', 'svc.quickStatus', 'svc.photos', 'svc.khataStatement', 'svc.getCustomer', 'svc.listProducts', 'svc.products',
  'svc.stockLevels', 'svc.reorderList', 'svc.remindMap', 'svc.dayCash', 'svc.lastPayments', 'svc.khataLastPay', 'svc.faces', 'svc.todayNumbers',
  'svc.reminderPlan', 'svc.entryDetail', 'svc.entryTimeline']);
window.fl = {
  platform: 'offline',
  async call(name, args) {
    try { await ready; } catch (e) { throw { name: 'FaceLedgerError', message: e.message, code: e.code || 'error' }; }
    // b124: …and a big read never runs while a save is on its way to storage: the save is confirmed first
    if (OWN_TASK.has(name)) { await nextTask(); for (let i = 0; i < 20 && (jQueue.length || jPumping); i++) { await journalSettled(); await nextTask(); } }
    const t0 = performance.now();
    const r = await backend.invoke(name, args);
    // b104: what this call changed is stored before the screen hears back (a sale is safe when the screen says so)
    if (jQueue.length || jPumping) await journalSettled();
    if (r.ok && (name === 'auth.logout' || name === 'account.logout')) await flushAll().catch(() => false); // (a full copy at log-out)
    if (window.__flCallLog) window.__flCallLog.push([name, Math.round(t0), Math.round(performance.now() - t0)]); // (test/perf.js CALLS=1)
    // (the records engine writes its messages in English; the page shows them in its language)
    if (!r.ok) throw { name: 'FaceLedgerError', message: window.I18N && window.I18N.tErr ? window.I18N.tErr(r.error) : r.error, code: r.code };
    const u = USAGE_HOOK[name]; if (u) { try { const e = u(args || {}, r.data); if (e) usage(e[0], e[1]); } catch (x) { /* never in the way */ } }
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
  later: (name, fn) => { calmLater(String(name), fn); }, // b135
  flush: () => flushAll(),
  // used by the automated tests (a real shop picks the folder with the browser's folder dialog)
  setBackupFolderForTest: async (dir) => { await ready; return autoBackup.useFolder(dir); },
  autoBackupNowForTest: async () => { await ready; return autoBackup.run({ force: true }); },
};
