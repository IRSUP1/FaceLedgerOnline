'use strict';
/*
 * The app "backend": everything except windows, cameras-from-ffmpeg, printing
 * and files. The Electron main process and the web app's background worker
 * both run exactly this code, so a shop behaves the same on every platform.
 */
const { Session, verifyPin, err: authErr } = require('./auth');
const { Service } = require('./service');
const { SyncClient } = require('./sync');
const licence = require('../shared/licence');
const OfflineKey = require('../shared/offline-key');
const Phone = require('../shared/phone');

// a camera stream's picture size and rate, as measured on the phone
const resInfo = (r) => (r && Number.isInteger(r.w) && Number.isInteger(r.h) && r.w > 0 && r.w <= 8192 && r.h > 0 && r.h <= 8192
  ? { w: r.w, h: r.h, fps: Math.max(0, Math.min(240, Math.round(+r.fps || 0))) } : undefined);

const DEFAULT_LOCAL = {
  hdReviewed: false, // phone app: cameras switched to full quality once
  lang: 'bn',
  langChosen: false,
  textSize: 'm', // 's' | 'm' | 'l' (More › দেখতে সুবিধা): all text and tap targets
  ui: { lessMotion: 'auto', haptics: true }, // b120 (More › দেখতে-শুনতে): কম নড়াচড়া 'auto' | 'on' | 'off' (auto: on with 2 GB RAM or less) · কাঁপুনি. This phone only.
  saveSound: true, // a short "টুং" + 50 ms buzz after every successful save
  vnFab: true, // b083: the floating ভয়েস নোট button (More › দেখতে সুবিধা › ভাসমান নোট বোতাম)
  vnFabPos: null, // b083: where it was left: {side: 'l' | 'r', bottom: px from the bottom}
  vnPos114: false, // b114: the mic was moved to its new default (bottom-left) once
  confirmAfterSave: true, // b069: after a baki or payment, the full-screen card to show the customer (off → the toast)
  speakAloud: true, // b069: and read it aloud (recorded clips, or the phone's Bangla voice)
  phoneDigits: 'auto', // phone numbers on screen: 'auto' (Bangla digits in Bangla) | 'en' (always 0-9). Dialled and sent in 0-9 always. // the first-launch "Choose language" screen was answered (Bangla is preselected)
  cameras: [], // {id, name, kind:'webcam'|'stream', deviceId, facing, url, preset, ip, user, pass, sub, bridgeId, enabled, fps}
  recognition: { threshold: 0.5, margin: 0.04, mode: 'fast', intervalMs: 250, visitGapMin: 2, passSec: 10, summaryAt: '21:00', sound: true, minFace: 45, learn: true },
  statsOff: false, // anonymous usage stats to the developer (opt-out); only active if the build has an endpoint
  idleLockMin: 0,
  bioAllowStaff: false, // phone app, this device only: staff (not just the owner) may unlock with a fingerprint
  printer: { deviceName: '', silent: false, paper: '80mm', autoPrint: false },
  bridgeHost: { enabled: false }, // desktop only: share this PC's CCTV cameras with phones/tablets
  chartHint: false, // b121: the Home chart's one-time hint ("পুরো বার = বিক্রি · নিচের সবুজ = লাভ") was shown on this phone
  hideAmounts: false, // device-only: don't show due amounts on screen, so onlookers can't read them
  theme: 'auto', // 'light' | 'dark' | 'auto' (follow the phone)
  // phone app: keep watching the counter with the app in the background / screen off
  background: { watch: true, notify: 'due', newFaces: true }, // notify: 'all' | 'due' | 'off'
};

const QUIET_CODES = ['zero_total', 'damaged', 'none', 'signin', 'cancel', 'too_big', 'unavailable', 'reauth', 'need_password', 'nothing', 'bad_pin', 'over_limit', 'bad_password', 'invalid', 'locked', 'consent', 'licence', 'forbidden', 'opt_out', 'not_logged_in', 'offline', 'bad_credentials', 'device_limit', 'suspended', 'device_revoked', 'bad_signature', 'server_error', 'bad_phone', 'short_password', 'other_shop',
  'phone_taken', 'trial_used', 'signup_limit', 'signup_closed'];

/**
 * @param {object} o
 * @param {LocalDB} o.db
 * @param {{serverUrl, licencePublicKey}} o.config
 * @param {string} o.appVersion
 * @param {'desktop'|'web'} o.platform
 * @param {(event:string, ...args)=>void} o.emit   send an event to the UI
 * @param {object} o.log
 * @param {object} [o.fetchImpl]
 * @param {boolean} [o.licenceOnly]  FaceLedger Online: the server does login, licence and updates only;
 *                                   shop data stays on the device and is never uploaded
 */
function createBackend({ db, config, appVersion, platform, emit, log, fetchImpl, newId, offline = false, licenceProvider = null, seller = null, licenceOnly = false }) {
  const sess = new Session();
  if (licenceOnly) {
    if (offline || licenceProvider) throw new Error('licenceOnly cannot be combined with the offline key licence');
    if (!config || !config.serverUrl || !config.licencePublicKey) throw new Error('licenceOnly needs serverUrl and licencePublicKey in the app config');
    db.disableSync(); // no row is ever marked for upload
    // a random ID made once on the first launch and kept for the life of the install; the server allows
    // one free trial per install ID
    if (!db.kvGet('install.id')) db.kvSet('install.id', newId());
  }
  if (!db.kvGet('device.localId')) db.kvSet('device.localId', newId());
  const deviceId = () => db.kvGet('device.id') || db.kvGet('device.localId');
  let syncClient = null, purgeTimer = null;

  const svc = new Service(db, {
    session: sess, deviceId, log,
    licenceState: () => licenceStatus().state,
    onChange: (tables) => { emit('data-changed', tables); if (syncClient && !licenceOnly) syncClient.poke(); },
  });

  // Checking an Ed25519 signature in the page takes several milliseconds on a cheap phone, and the status
  // is asked for on every screen update and every sale. The same licence text with the same key is
  // checked once; any change to the stored licence (a new one from the server, or tampering) is checked again.
  let verifiedText = '', verifiedOk = false;
  function licenceVerified(lic, key) {
    const text = key + '|' + JSON.stringify(lic);
    if (text !== verifiedText) { verifiedOk = licence.verify(lic, key); verifiedText = text; }
    return verifiedOk;
  }
  function licenceStatus() {
    if (licenceProvider) return licenceProvider.status();
    if (db.kvGet('device.revoked')) return { state: 'readonly', reason: 'revoked' };
    const lic = db.kvGet('licence');
    if (!lic) return { state: 'none' };
    // FaceLedger Online: only the key built into the app counts, never one a server sent
    const key = licenceOnly ? config.licencePublicKey : (config.licencePublicKey || db.kvGet('licence.publicKey'));
    if (!(licenceOnly ? licenceVerified(lic, key) : licence.verify(lic, key))) return { state: 'readonly', reason: 'invalid', ...(licenceOnly ? planOf(null) : {}) };
    if (licenceOnly && lic.payload.deviceId !== db.kvGet('device.id')) return { state: 'readonly', reason: 'invalid', ...planOf(null) };
    return { ...licence.status(lic, licenceOnly ? trustedNow() : Date.now()), shopName: lic.payload.shopName, plan: lic.payload.plan, ...(licenceOnly ? planOf(lic.payload) : {}) };
  }
  // FaceLedger Online: setting the device's date back must not stretch a licence. The latest time this
  // device has seen is remembered (at most one write an hour) and used when the clock shows an earlier
  // one. Every successful check-in replaces it with the server's time, so a clock that was once wrongly
  // set ahead is forgiven as soon as the device is online.
  function trustedNow() {
    const now = Date.now(), seen = db.kvGet('clock.maxSeen', 0) || 0;
    if (now > seen + 3600e3) { db.kvSet('clock.maxSeen', now); return now; }
    return Math.max(now, seen);
  }
  // This device already holds one shop's records (an owner exists) and belongs to that shop's number.
  // Logging in or signing up with ANOTHER number here would put a second shop on top of the first
  // shop's customers and dues, so it is refused before anything is sent.
  function sameShopOnly(phone) {
    const mine = Phone.accountBD(db.kvGet('account.phone', ''));
    if (mine && mine !== phone && !svc.needsOwnerSetup()) {
      throw Object.assign(new Error('This phone already holds the records of the shop with the number ' + Phone.displayBD(mine) + '. Log in with that number.'), { code: 'other_shop' });
    }
    return phone;
  }
  // the server trims passwords, so the app does too: what is counted and sent is what the server compares
  const pw = (v) => String(v == null ? '' : v).trim();
  const bad = (code, message) => Object.assign(new Error(message), { code });
  function requireOwner(message) {
    if (!(sess.staff && !sess.locked && sess.staff.role === 'owner')) throw bad('forbidden', message || 'Only the owner can do this');
  }
  // keep only the profile fields the app knows; the plan and subscription come from the signed licence, not here
  function cleanProfile(p) {
    const o = {};
    for (const k of ['shopName', 'ownerName', 'phone', 'address', 'extraPhone']) if (p && p[k] != null) o[k] = String(p[k]);
    return o;
  }
  // the account's mobile number in its one stored form, +8801XXXXXXXXX
  function needPhone(v) {
    const p = Phone.accountBD(v);
    if (!p) throw Object.assign(new Error('Enter a valid mobile number.'), { code: 'bad_phone' });
    return p;
  }
  // FaceLedger Online has ONE subscription: every shop with a valid licence gets every feature, whatever
  // plan name the server writes on the licence. (The expiry / read-only rules do not depend on this.)
  // To sell plans again, set ONE_SUBSCRIPTION to false: the screens then hide what `features` does not list.
  const ONE_SUBSCRIPTION = true;
  const ALL_FEATURES = OfflineKey.FEATURES.pro;
  function planOf(p) {
    const name = p && Object.prototype.hasOwnProperty.call(OfflineKey.FEATURES, p.plan) ? p.plan : 'basic';
    const f = ONE_SUBSCRIPTION ? ALL_FEATURES
      : p && p.features && typeof p.features === 'object' && !Array.isArray(p.features) ? p.features : OfflineKey.FEATURES[name];
    const features = {};
    for (const k of Object.keys(f)) if (f[k] === true) features[k] = true;
    return { plan: name, tierName: name, features, onePlan: ONE_SUBSCRIPTION };
  }

  function localSettings() {
    const s = db.kvGet('local.settings', {});
    return {
      ...DEFAULT_LOCAL, ...s,
      // visits: 10 minutes was the old default; every visit is now recorded (2 minutes out of sight)
      recognition: ((r) => ({ ...r, ...(r.visitGapMin === 10 && !r.gapReviewed ? { visitGapMin: 2 } : {}), ...(r.minFace === 60 ? { minFace: 45 } : {}) }))({ ...DEFAULT_LOCAL.recognition, ...(s.recognition || {}) }),
      background: { ...DEFAULT_LOCAL.background, ...(s.background || {}) },
      ui: { ...DEFAULT_LOCAL.ui, ...(s.ui || {}) },
      printer: { ...DEFAULT_LOCAL.printer, ...(s.printer || {}) },
      bridgeHost: { ...DEFAULT_LOCAL.bridgeHost, ...(s.bridgeHost || {}) },
    };
  }

  // remember who is signed in (setup, login or unlock), so the phone app can resume after a restart
  let resumeId;
  function rememberUser() {
    const id = sess.staff ? sess.staff.id : null;
    if (id && id !== resumeId) { resumeId = id; db.kvSet('resume.staff', id); }
  }
  function appState() {
    rememberUser();
    return {
      version: appVersion, platform,
      activated: offline || !!db.kvGet('device.token'),
      offline, seller,
      online: licenceOnly, // FaceLedger Online: email login + licence from the server, data on this device only
      account: licenceOnly ? {
        phone: db.kvGet('account.phone', ''), ownerName: db.kvGet('account.ownerName', ''), signedOut: db.kvGet('account.signedOut', ''),
        address: db.kvGet('account.address', ''), extraPhone: db.kvGet('account.extraPhone', ''),
        created: db.kvGet('account.created', null), // { trialDays } until the first PIN is saved
      } : null,
      deviceId: deviceId(),
      shop: db.kvGet('shop'),
      licence: licenceStatus(),
      sync: syncClient ? { ...syncClient.state, pending: db.dirtyCount() } : null,
      me: sess.staff, locked: !!sess.locked,
      permissions: sess.permissions(),
      ownerSetup: svc.needsOwnerSetup(),
      smsUsage: db.kvGet('sms.usage'),
      local: localSettings(),
      serverUrl: config.serverUrl || '',
    };
  }
  const pushState = () => emit('state', appState());
  const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  let flushing = false;
  async function flushCatalog() { // products saved while offline, shared once the server can be reached
    if (flushing || !syncClient || !catalogOn()) return;
    flushing = true;
    try {
      let box = db.kvGet('catalog.outbox') || [];
      while (box.length) { await syncClient.request('/api/v1/catalog/share', { item: box[0] }); box = (db.kvGet('catalog.outbox') || []).slice(1); db.kvSet('catalog.outbox', box); }
    } catch (e) { /* still offline: later */ }
    flushing = false;
  }
  const catalogOn = () => { try { const st = svc.getSettings(); const v = st && st.catalog && st.catalog.share; return !(v === false || v === 'false'); } catch (e) { return false; } };

  if (!offline) syncClient = new SyncClient({
    db, serverUrl: config.serverUrl, publicKey: config.licencePublicKey, appVersion, log, fetchImpl,
    onStatus: (s) => emit('sync-status', s),
    onChanged: (tables) => { emit('data-changed', tables); if (tables.includes('staff')) pushState(); },
    onLicence: () => pushState(),
    onSignedOut: (reason) => { if (reason === 'user') sess.logout(); else sess.lock(); pushState(); },
    licenceOnly,
  });

  const handlers = {
    'app.state': () => appState(),
    'activation.activate': async (a) => {
      const shop = await syncClient.activate({
        phone: licenceOnly ? sameShopOnly(needPhone(a.phone)) : undefined, password: licenceOnly ? pw(a.password) : String(a.password || ''),
        shopCode: String(a.shopCode || '').trim(), activationKey: String(a.activationKey || ''), deviceName: String(a.deviceName || 'Shop device').slice(0, 80) });
      db.kvDel('device.revoked');
      await syncClient.syncNow(); // pull existing staff/customers if this shop already has data
      pushState();
      return shop;
    },
    'auth.staff': () => svc.staffForLogin(),
    'auth.setupOwner': (a) => { const r = svc.setupOwner(a); pushState(); return r; },
    'auth.login': (a) => { const r = svc.login(a); pushState(); return r; },
    // phone app restarted by Android (reboot / swiped away): continue watching as the last user, locked
    'auth.resumeLast': () => {
      if (sess.staff) return true;
      const id = db.kvGet('resume.staff');
      const row = id ? db.getRow('staff', id) : null;
      const ok = sess.resumeLocked(row);
      if (ok) pushState();
      return ok;
    },
    'auth.unlock': (a) => { const r = svc.unlock(a); pushState(); return r; },
    'auth.lock': () => { sess.lock(); pushState(); return true; },
    'auth.logout': () => { svc.logout(); resumeId = null; db.kvSet('resume.staff', null); pushState(); return true; },
    'local.get': () => localSettings(),
    'local.set': (a) => {
      const cur = localSettings();
      const adminOnly = ['cameras', 'recognition', 'printer', 'bridgeHost', 'background'];
      for (const k of Object.keys(a || {})) {
        if (!(k in DEFAULT_LOCAL)) continue;
        if (adminOnly.includes(k)) sess.require('cameras.manage');
        if (k === 'idleLockMin') sess.require('settings.manage');
        if (k === 'bioAllowStaff' && !(sess.staff && !sess.locked && sess.staff.role === 'owner')) throw Object.assign(new Error('Only the owner can change this'), { code: 'forbidden' });
        cur[k] = a[k];
      }
      cur.hideAmounts = !!cur.hideAmounts;
      cur.chartHint = !!cur.chartHint;
      { const u = cur.ui || {}; cur.ui = { lessMotion: ['auto', 'on', 'off'].includes(u.lessMotion) ? u.lessMotion : 'auto', haptics: u.haptics !== false }; } // b120
      if (Array.isArray(cur.cameras)) {
        cur.cameras = cur.cameras.slice(0, 8).map((c) => ({
          id: String(c.id || newId()), name: String(c.name || 'Camera').slice(0, 60), kind: c.kind === 'stream' ? 'stream' : 'webcam',
          deviceId: String(c.deviceId || ''), url: String(c.url || '').slice(0, 500), bridgeId: String(c.bridgeId || ''), enabled: !!c.enabled,
          fps: Math.min(10, Math.max(1, +c.fps || 5)),
          // Wi-Fi camera form (brand preset + address) and the phone's lens choice
          preset: ['imou', 'cpplus', 'hikvision', 'tapo', 'reolink', 'ipwebcam', 'droidcam', 'custom'].includes(c.preset) ? c.preset : (c.kind === 'stream' ? 'custom' : ''),
          channel: Math.min(64, Math.max(1, Math.round(+c.channel || 1))), // camera number on a DVR/NVR
          // watch zone (fractions of the picture) and a tiny picture fingerprint to find the camera again
          zone: c.zone && [c.zone.x, c.zone.y, c.zone.w, c.zone.h].every((n) => Number.isFinite(+n) && +n >= 0 && +n <= 1) && +c.zone.w > 0.02 && +c.zone.h > 0.02
            ? { x: +c.zone.x, y: +c.zone.y, w: Math.min(+c.zone.w, 1 - +c.zone.x), h: Math.min(+c.zone.h, 1 - +c.zone.y) } : null,
          sceneHash: /^[0-9a-f]{16}$/.test(String(c.sceneHash || '')) ? String(c.sceneHash) : '',
          ip: String(c.ip || '').trim().slice(0, 100), user: String(c.user || '').slice(0, 100), pass: String(c.pass || '').slice(0, 200),
          sub: c.sub !== false, hdAuto: !!c.hdAuto, hdOk: !!c.hdOk, mainBad: !!c.mainBad,
          res: ['auto', '2160', '1440', '1080', '720', 'low'].includes(c.res) ? c.res : undefined,
          mainRes: resInfo(c.mainRes), subRes: resInfo(c.subRes), facing: c.facing === 'user' ? 'user' : 'environment',
        }));
      }
      cur.bridgeHost = { enabled: !!(cur.bridgeHost && cur.bridgeHost.enabled) };
      const bg = { ...DEFAULT_LOCAL.background, ...(cur.background || {}) };
      cur.background = { watch: bg.watch !== false, notify: ['all', 'due', 'off'].includes(bg.notify) ? bg.notify : 'due', newFaces: bg.newFaces !== false };
      db.kvSet('local.settings', cur);
      pushState();
      return cur;
    },
    // The shared product catalog, on the FaceLedger server only: a barcode -> its names, size, MRP and
    // category. Nothing else is sent (no shop, staff, customer or sales data, no photos). Off when the shop
    // turns "Share product info to help other shops" off. Never waited for: offline it simply answers null.
    'catalog.lookup': async ({ code } = {}) => {
      sess.require('customer.view');
      const c = String(code || '').trim();
      if (!syncClient || !catalogOn() || !/^[0-9A-Za-z-]{4,40}$/.test(c)) return null;
      try {
        const r = await Promise.race([syncClient.request('/api/v1/catalog/lookup', { barcode: c }), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000))]);
        flushCatalog();
        const it = r && r.item;
        return it ? { name_en: str(it.name_en, 120), name_bn: str(it.name_bn, 120), unit: str(it.size, 20), price: Math.max(0, Math.round(Number(it.mrp) || 0)), category: str(it.category, 40), confirmations: Number(it.confirmations) || 0 } : null;
      } catch (e) { return null; }
    },
    // the usual prices of starter-list products (most-confirmed MRP by English name + size); {} when unknown or offline
    'catalog.prices': async ({ items } = {}) => {
      sess.require('customer.view');
      const list = (Array.isArray(items) ? items : []).slice(0, 400).map((x) => ({ en: str(x && x.en, 120), size: str(x && x.size, 20) })).filter((x) => x.en);
      if (!syncClient || !catalogOn() || !list.length) return {};
      try {
        const r = await Promise.race([syncClient.request('/api/v1/catalog/prices', { items: list }), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 5000))]);
        const out = {};
        for (const [k, v] of Object.entries((r && r.prices) || {})) { const m = Math.round(Number(v && v.mrp) || 0); if (m > 0) out[k] = m; }
        return out;
      } catch (e) { return {}; }
    },
    'catalog.share': async (x = {}) => {
      sess.require('product.manage');
      const code = String(x.barcode || '').trim();
      if (!syncClient || !catalogOn() || !/^[0-9A-Za-z-]{4,40}$/.test(code) || !(x.nameEn || x.nameBn)) return false;
      const item = { barcode: code, name_en: str(x.nameEn, 120), name_bn: str(x.nameBn, 120), size: str(x.size, 20), mrp: Math.max(0, Math.round(Number(x.mrp) || 0)), category: str(x.category, 40) };
      // offline (or the server busy): kept, and sent with the next one that gets through
      try { await syncClient.request('/api/v1/catalog/share', { item }); flushCatalog(); return true; }
      catch (e) { if (!e.status || e.status >= 500 || e.status === 429) { const box = (db.kvGet('catalog.outbox') || []).filter((x) => x.barcode !== item.barcode); box.push(item); db.kvSet('catalog.outbox', box.slice(-500)); } return false; }
    },
    'sync.now': async () => { if (!syncClient) return null; await syncClient.syncNow(); return syncClient.state; },
    'sync.errors': () => db.all('SELECT * FROM sync_errors ORDER BY id DESC LIMIT 100'),
    // camera bridges (pairing + list go through the server)
    'bridge.pairCode': async () => { sess.require('cameras.manage'); return syncClient.request('/api/v1/bridge/pair-code', {}); },
    'bridge.remove': async ({ id }) => { sess.require('cameras.manage'); return syncClient.request(`/api/v1/bridges/${encodeURIComponent(id)}/remove`, {}); },
    'bridge.list': async () => {
      sess.require('customer.view');
      const res = await (fetchImpl || fetch)(config.serverUrl.replace(/\/+$/, '') + '/api/v1/bridges', { headers: { authorization: 'Bearer ' + db.kvGet('device.token') }, signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw Object.assign(new Error('Could not load camera bridges'), { code: 'offline' });
      return res.json();
    },
    'bridge.token': () => { sess.require('customer.view'); return { token: db.kvGet('device.token'), serverUrl: config.serverUrl }; },
  };
  if (licenceOnly) {
    // this server has no camera bridges, and the device token is never handed to the screens
    for (const k of ['bridge.pairCode', 'bridge.remove', 'bridge.list', 'bridge.token', 'sync.errors']) delete handlers[k];
    handlers['bridge.list'] = () => [];
    // the shop account's password (the owner's job); neither password is kept on the device
    handlers['account.changePassword'] = async (a) => {
      if (!(sess.staff && !sess.locked && sess.staff.role === 'owner')) throw Object.assign(new Error('Only the owner can change the account password'), { code: 'forbidden' });
      const phone = needPhone(db.kvGet('account.phone', ''));
      const password = pw(a.password), newPassword = pw(a.newPassword);
      if (!password) throw Object.assign(new Error('Enter your current password.'), { code: 'invalid' });
      if (newPassword.length < 6) throw Object.assign(new Error('The new password needs at least 6 letters or numbers.'), { code: 'short_password' });
      const r = await syncClient.changePassword({ phone, password, newPassword });
      svc.audit('account.password', '', {});
      return r;
    };
    // The first PIN on this device. The owner's name and the shop's name come from the account (typed at
    // sign-up, kept by the server), so the screen asks for the PIN only.
    handlers['auth.setupOwner'] = (a) => {
      const name = String((a && a.name) || '').trim() || String(db.kvGet('account.ownerName', '') || '').trim();
      const r = svc.setupOwner({ name, pin: a && a.pin });
      const shop = db.kvGet('shop');
      if (shop && shop.name) { try { svc.saveSettings({ key: 'shop', value: { name: String(shop.name) } }); } catch (e) { log.warn('[setup] shop name not saved: ' + e.message); } }
      db.kvDel('account.created');
      pushState();
      return r;
    };
    // step 1 of sign-up: is the number free? { available }
    handlers['activation.checkPhone'] = async (a) => ({ available: await syncClient.phoneFree(sameShopOnly(needPhone(a.phone))) });
    // create a shop account with a free trial; the answer is treated exactly like a login
    handlers['activation.signup'] = async (a) => {
      const shopName = String(a.shopName || '').trim().slice(0, 120), ownerName = String(a.ownerName || '').trim().slice(0, 80), password = pw(a.password);
      if (!shopName || !ownerName) throw Object.assign(new Error('Enter the shop name and your name.'), { code: 'invalid' });
      if (password.length < 6) throw Object.assign(new Error('The password needs at least 6 letters or numbers.'), { code: 'short_password' });
      const r = await syncClient.signup({ shopName, ownerName, phone: sameShopOnly(needPhone(a.phone)), password, deviceName: String(a.deviceName || 'Shop phone').slice(0, 80), installId: db.kvGet('install.id') });
      db.kvDel('device.revoked');
      await syncClient.syncNow();
      pushState();
      return r;
    };
    // the owner logs this device out of the shop account; the shop's records stay on the device
    handlers['account.logout'] = async () => {
      requireOwner('Only the owner can log out of the account');
      svc.audit('account.logout', '', {});
      return syncClient.logout();
    };
    // The account profile the server keeps: shop name, owner name, address, extra contact number (plus the
    // read-only login number, plan and subscription). The shop's customers and sales are NOT part of this
    // and never leave the device.
    const localProfile = () => ({
      shopName: (db.kvGet('shop') || {}).name || '',
      ownerName: db.kvGet('account.ownerName', '') || '',
      phone: db.kvGet('account.phone', '') || '',
      address: db.kvGet('account.address', '') || '',
      extraPhone: db.kvGet('account.extraPhone', '') || '',
    });
    function storeProfile(p) {
      if (!p || typeof p !== 'object') return;
      db.tx(() => {
        if (p.ownerName != null) db.kvSet('account.ownerName', String(p.ownerName).slice(0, 80));
        if (p.address != null) db.kvSet('account.address', String(p.address).slice(0, 200));
        if (p.extraPhone != null) db.kvSet('account.extraPhone', String(p.extraPhone).slice(0, 20));
        if (p.shopName != null) { const sh = db.kvGet('shop') || {}; db.kvSet('shop', { ...sh, name: String(p.shopName) }); }
      });
      if (p.shopName != null) { try { svc.saveSettings({ key: 'shop', value: { name: String(p.shopName) } }); } catch (e) { /* receipts keep the old name until next change */ } }
    }
    // read the profile; falls back to the cached copy when the server is unreachable or has no profile endpoint yet
    handlers['account.profile'] = async () => {
      const local = localProfile();
      try {
        const p = await syncClient.profile({});
        storeProfile(p);
        pushState();
        return { ...local, ...cleanProfile(p), editable: true };
      } catch (e) {
        if (!e.status) return { ...local, editable: true, offline: true };          // no internet: show what we have
        if (e.code === 'not_supported' || e.status === 404) return { ...local, editable: false }; // server has no profile endpoint yet
        throw e;
      }
    };
    // save the fields the owner changed
    handlers['account.saveProfile'] = async (a) => {
      requireOwner('Only the owner can change the account details');
      const fields = {};
      if (a.shopName != null) { const v = String(a.shopName).trim().slice(0, 120); if (!v) throw bad('invalid', 'Enter the shop name.'); fields.shopName = v; }
      if (a.ownerName != null) { const v = String(a.ownerName).trim().slice(0, 80); if (!v) throw bad('invalid', 'Enter your name.'); fields.ownerName = v; }
      if (a.address != null) fields.address = String(a.address).trim().slice(0, 200);
      if (a.extraPhone != null) fields.extraPhone = String(a.extraPhone).trim().slice(0, 20);
      if (!Object.keys(fields).length) return { ...localProfile(), editable: true };
      const p = await syncClient.profile(fields);
      storeProfile(p);
      svc.audit('account.profile', '', { fields: Object.keys(fields).join(',') });
      pushState();
      return { ...localProfile(), ...cleanProfile(p), editable: true };
    };
    // app update: the server answers { build, name, notes, url, size }
    handlers['update.check'] = () => syncClient.checkUpdate();
  }
  if (licenceProvider) {
    handlers['licence.apply'] = ({ key }) => { const st = licenceProvider.apply(key); svc.audit('licence.apply', '', { until: st.validUntil }); pushState(); return st; };
    handlers['licence.info'] = () => licenceProvider.info();
  }
  handlers['privacy.purgeNow'] = () => { const r = svc.purgeFacesNow(); pushState(); return r; };

  function maybePurge() {
    try {
      if (svc.needsOwnerSetup()) return; // nothing set up yet
      if (Date.now() - db.kvGet('privacy.lastPurge', 0) < 20 * 3600e3) return;
      const r = svc.purgeExpiredFaces();
      if (r.purged) { log.info(`[privacy] erased face data for ${r.purged} customer(s) not seen for ${r.months} months`); pushState(); }
    } catch (e) { log.warn('[privacy] purge failed: ' + e.message); }
  }
  const svcCalls = ['listStaff', 'saveStaff', 'listCustomers', 'customerRow', 'photos', 'productPhotos', 'getCustomer', 'faces', 'createCustomer', 'updateCustomer', 'setCustomerPhoto', 'addFace', 'removeFace',
    'deleteCustomer', 'recordVisit', 'learnFace', 'moveFace', 'faceMoveStatus', 'setPromise', 'clearPromise', 'giveChange', 'logReminder', 'logCall', 'daySummary', 'correctRecognition', 'logRecording', 'deleteVisits', 'visitCount', 'createSale', 'createQuickBaki', 'mergeQuick', 'cashSales', 'createReturn', 'createPayment', 'adjustDue', 'voidEntry', 'getEntry', 'history', 'entryDetail', 'entryTimeline', 'openingBalance', 'setOpeningBalance', 'freePage', 'lineWrite', 'lineHistory', 'khataLastPay', 'lastPayments', 'assignPages', 'previewPages', 'openReminder', 'remindMap', 'entryRow', 'addReminder', 'reminderDone', 'snoozeReminder', 'applySnoozes', 'todayAsk', 'reminderPlan', 'logReminderSent', 'editSale', 'returnItems', 'khataStatement', 'supplierStatement', 'checkBalances', 'products', 'getSettings', 'saveSettings',
    'listProducts', 'sellPicks', 'barcodeInfo', 'productLooks', 'learnProductLook', 'findByBarcode', 'saveProduct', 'archiveProduct', 'deleteProduct',
    'stockLevels', 'adjustStock', 'stockReport', 'listSuppliers', 'getSupplier', 'saveSupplier', 'deleteSupplier', 'createPurchase', 'paySupplier', 'voidPurchase', 'editPurchase', 'reorderList', 'markOrdered',
    'dayCash', 'closeDay', 'reopenDay', 'dayClosings', 'todayNumbers', 'checkLimit', 'homeToday', 'logEvent', 'findDuplicate', 'addProducts', 'needsList', 'needsAdd', 'needsRemove',
    'customerStatement', 'exportData', 'analytics', 'nextPageNo', 'pageCheck', 'quickVoice', 'deleteVoice', 'voiceNotesInfo', 'listVoiceNotes', 'getVoiceNote', 'createVoiceNote', 'updateVoiceNote', 'markVoiceNoteHeard', 'deleteVoiceNote', 'undeleteVoiceNote', 'deletedVoiceFiles', 'linkVoiceNote', 'unmergeQuick', 'undoPayment', 'quickStatus', 'homeFeed',
    'addExpense', 'listExpenses', 'smsPreview', 'smsHonor', 'quickInfo', 'sendSms', 'smsBulkTargets', 'report', 'auditLog', 'usageStats', 'importCustomers', 'importInfo', 'undoImport', 'trxInfo', 'addCustomerPhone', 'uncostedProducts', 'saveCosts'];
  for (const m of svcCalls) handlers['svc.' + m] = (a) => svc[m](a || {});

  // ---- b087: হোম থেকে লুকান (no PIN) · পুরোপুরি মুছুন (the owner's PIN or fingerprint, every time) ----
  // Delete is not an svc.* call: only this handler can run it, after the check. Staff need the OWNER's PIN
  // (a staff fingerprint is never accepted); 3 wrong PINs → 30 s wait.
  const delGuard = { n: 0, until: 0 };
  const delTickets = new Map(); // one-time, from 'bio.deleteTicket' (the owner's fingerprint on this phone)
  handlers['tx.hide'] = (a) => svc.txHide({ entryId: a && a.entryId, hidden: !(a && a.hidden === false) });
  handlers['tx.deletePreview'] = (a) => svc.txDeletePreview({ entryId: a && a.entryId });
  handlers['tx.deleteWho'] = () => { const u = sess.require('customer.view'); return { owner: u.role === 'owner', wait: Math.max(0, delGuard.until - Date.now()) }; };
  /** The owner's PIN (anyone may type it) or the owner's own fingerprint ticket. → { via, approverId } or it throws. */
  const ownerCheck = (a, u) => {
    let via = 'pin', approver = null;
    const tk = a && a.ticket ? delTickets.get(String(a.ticket)) : null;
    if (a && a.ticket) {
      delTickets.delete(String(a.ticket));
      if (!tk || tk.exp < Date.now() || tk.userId !== u.id || u.role !== 'owner') throw authErr('Please try again', 'bad_pin');
      via = 'bio'; approver = u.id;
    } else {
      const now = Date.now();
      if (delGuard.until > now) throw authErr(`Too many wrong PINs. Try again in ${Math.ceil((delGuard.until - now) / 1000)} seconds`, 'locked');
      const pin = String((a && a.pin) || '');
      const hit = db.all("SELECT id, pin_hash FROM staff WHERE deleted = 0 AND active = 1 AND role = 'owner'").find((o) => pin && verifyPin(pin, o.pin_hash));
      if (!hit) {
        delGuard.n++;
        if (delGuard.n >= 3) { delGuard.n = 0; delGuard.until = now + 30000; throw authErr('Too many wrong PINs. Try again in 30 seconds', 'locked'); }
        throw authErr('Wrong PIN', 'bad_pin');
      }
      delGuard.n = 0; approver = hit.id;
    }
    return { via, approverId: approver };
  };
  handlers['tx.delete'] = (a) => {
    const u = sess.require('customer.view');
    const ok = ownerCheck(a, u);
    return svc.txDelete({ entryId: a && a.entryId, via: ok.via, approverId: ok.approverId });
  };
  // ---- b091: correct / cut a line on the khata page. Today's line: its writer or the owner, no PIN.
  // An earlier day's line, and anything a cashier changes: the owner's PIN or fingerprint (staff type the OWNER's PIN). ----
  handlers['line.info'] = (a) => svc.lineInfo({ id: a && a.id });
  handlers['line.edit'] = (a) => {
    const u = sess.require('customer.view');
    const ok = svc.lineNeedsPin(a && a.id) ? ownerCheck(a, u) : {};
    return svc.lineEdit({ id: a && a.id, what: a.what, amount: a.amount, at: a.at, kind: a.kind }, ok);
  };
  handlers['line.cut'] = (a) => { const u = sess.require('customer.view'); return svc.lineCut({ id: a && a.id }, svc.lineNeedsPin(a && a.id) ? ownerCheck(a, u) : {}); };
  // b129: an expense is deleted only with the same check (its own handler: svc.* passes no approval on)
  handlers['svc.deleteExpense'] = (a) => {
    const u = sess.require('entry.void');
    if (!a || !(a.pin || a.ticket)) throw authErr('Wrong PIN', 'bad_pin'); // (not a wrong guess: no wait)
    return svc.deleteExpense({ id: a.id }, ownerCheck(a, u));
  };
  handlers['svc.editExpense'] = (a) => { // b130: the same for a correction
    const u = sess.require('entry.void');
    if (!a || !(a.pin || a.ticket)) throw authErr('Wrong PIN', 'bad_pin');
    return svc.editExpense({ id: a.id, amount: a.amount, category: a.category, note: a.note, method: a.method, at: a.at }, ownerCheck(a, u));
  };
  handlers['tx.undoDelete'] = (a) => svc.txUndoDelete({ token: a && a.token });
  // ---- b114: several at once (hold a row on Home / সব দেখুন). Hide: no PIN. Delete: ONE owner PIN / fingerprint for the batch. ----
  handlers['tx.hideMany'] = (a) => svc.txHideMany({ entryIds: a && a.entryIds, hidden: !(a && a.hidden === false) });
  handlers['tx.deletePreviewMany'] = (a) => svc.txDeletePreviewMany({ entryIds: a && a.entryIds });
  handlers['tx.deleteMany'] = (a) => {
    const u = sess.require('customer.view');
    const ok = ownerCheck(a, u);
    return svc.txDeleteMany({ entryIds: a && a.entryIds, via: ok.via, approverId: ok.approverId, failOn: a && a.failOn });
  };

  /** Run a handler and wrap the result the way the UI expects. */
  async function invoke(name, args) {
    const fn = handlers[name];
    if (!fn) return { ok: false, error: 'Unknown action ' + name, code: 'unknown' };
    try {
      return { ok: true, data: await fn(args || {}) };
    } catch (e) {
      if (!QUIET_CODES.includes(e.code)) log.error(`[action] ${name}`, e);
      return { ok: false, error: e.message || String(e), code: e.code || 'error' };
    }
  }

  return {
    db, svc, sess, handlers, invoke, appState, pushState, licenceStatus, localSettings, delTickets,
    get sync() { return syncClient; },
    start(intervalMs = 60000) {
      if (syncClient) syncClient.start(intervalMs);
      setTimeout(maybePurge, 8000);
      purgeTimer = setInterval(maybePurge, 12 * 3600e3);
      if (purgeTimer.unref) purgeTimer.unref();
    },
    stop() { if (syncClient) syncClient.stop(); clearInterval(purgeTimer); },
  };
}

module.exports = { createBackend, DEFAULT_LOCAL };
