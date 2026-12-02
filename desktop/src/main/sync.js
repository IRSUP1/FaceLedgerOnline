'use strict';
/*
 * Keeps this PC in step with the central server. Works offline: everything is
 * saved locally first and pushed whenever the internet is back.
 *
 * FaceLedger Online runs it with `licenceOnly: true`: the server then handles login, the licence
 * and app updates only. The check-in always sends an EMPTY list of changes, nothing the server
 * returns is written into the shop's tables, and the licence is verified with the key baked into
 * the app (never with a key a server sends).
 */
const licence = require('../shared/licence');
const { SCHEMA_VERSION } = require('../shared/schema');

class SyncClient {
  constructor({ db, serverUrl, publicKey, appVersion, log, onStatus, onChanged, onLicence, onSignedOut, fetchImpl, licenceOnly = false }) {
    Object.assign(this, { db, serverUrl: (serverUrl || '').replace(/\/+$/, ''), publicKey, appVersion, log, onStatus, onChanged, onLicence, onSignedOut, licenceOnly: !!licenceOnly });
    if (this.licenceOnly && !publicKey) throw new Error('licence-only mode needs the licence public key built into the app');
    // HTTP header values must be plain ASCII ("1.5.0 · b012" is not)
    this.versionHeader = String(appVersion || '').replace(/[^\x20-\x7e]+/g, '-').slice(0, 40);
    this.fetch = fetchImpl || ((...a) => fetch(...a)); // browsers reject fetch called as a method of another object
    this.timer = null;
    this.running = false;
    this.again = false;
    this.failures = 0;
    this.state = { state: 'idle', lastOk: db.kvGet('sync.lastOk', 0), error: '', pending: 0, clockSkew: 0 };
  }

  get token() { return this.db.kvGet('device.token'); }
  pubKey() { return this.licenceOnly ? this.publicKey : (this.publicKey || this.db.kvGet('licence.publicKey')); }

  emit(patch) {
    Object.assign(this.state, patch, { pending: this.db.dirtyCount() });
    try { this.onStatus && this.onStatus({ ...this.state }); } catch (e) {}
  }

  async request(path, body) {
    const res = await this.fetch(this.serverUrl + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (this.token || ''), 'x-app-version': this.versionHeader },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(45000),
    });
    let data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) {
      const e = new Error((data && data.error) || `Server error ${res.status}`);
      e.status = res.status; e.code = data && data.code;
      throw e;
    }
    return data;
  }

  /** A call that needs no device token (login, change password). Server errors keep their code and message. */
  async open(path, body, fallback) {
    const res = await this.fetch(this.serverUrl + path, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    }).catch((e) => { throw Object.assign(new Error('Cannot reach the FaceLedger server. Check the internet connection.'), { code: 'offline', cause: e }); });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || fallback), { code: data.code || 'server_error', status: res.status });
    return data;
  }

  /**
   * Log this device in. FaceLedger Online sends { phone, password } (the shop's mobile number, already
   * normalised to +8801XXXXXXXXX); the older editions send { shopCode, activationKey }. The password
   * is used for this one request and never stored.
   */
  async activate({ phone, password, shopCode, activationKey, deviceName }) {
    const cred = this.licenceOnly ? { phone, password } : { shopCode, activationKey };
    const data = await this.open('/api/v1/activate', { ...cred, deviceName, appVersion: this.appVersion }, this.licenceOnly ? 'Login failed' : 'Activation failed');
    return this.loggedIn(data, { phone });
  }

  /** Is this mobile number free for a new account? Resolves true or false. */
  async phoneFree(phone) {
    const r = await this.open('/api/v1/phone-check', { phone }, 'Could not check the number');
    return !!(r && r.available);
  }

  /**
   * Create a shop account with a free trial (FaceLedger Online). The server answers like a login, plus
   * `trialDays`; it allows one trial per `installId`. Resolves { shop, trialDays }.
   */
  async signup({ shopName, ownerName, phone, password, deviceName, installId }) {
    const data = await this.open('/api/v1/signup', { shopName, ownerName, phone, password, deviceName, appVersion: this.appVersion, installId }, 'Could not create the account');
    const trialDays = Math.max(0, Math.round(Number(data.trialDays) || 0));
    const shop = this.loggedIn(data, { phone, ownerName, created: true, trialDays });
    return { shop, trialDays };
  }

  /** Tell the server this device is logging out (frees its place in the shop's device limit), then forget the login. */
  async logout() {
    if (this.token) {
      try { await this.request('/api/v1/logout', {}); }
      catch (e) {
        // no internet: stay logged in, or the device would keep its place on the server and a new login could be refused
        if (!e.status) throw Object.assign(new Error('Cannot reach the FaceLedger server. Check the internet connection.'), { code: 'offline' });
        // any answer from the server (even "unknown route" on an older server, or "device removed"): log out here
      }
    }
    this.signOut('user');
    return true;
  }

  /** Store a successful login or signup: device ID, token and licence. Never the password. */
  loggedIn(data, { phone, ownerName, created = false, trialDays = 0 } = {}) {
    const key = this.licenceOnly ? this.publicKey : (this.publicKey || data.publicKey);
    if (!data.token || !data.deviceId || !licence.verify(data.licence, key)) throw Object.assign(new Error('Server licence signature is invalid. Is the server address correct?'), { code: 'bad_signature' });
    const shop = data.shop || {};
    this.db.tx(() => {
      this.db.kvSet('device.id', data.deviceId);
      this.db.kvSet('device.token', data.token);
      this.db.kvSet('shop', data.shop);
      this.db.kvSet('licence', data.licence);
      if (!this.publicKey) this.db.kvSet('licence.publicKey', data.publicKey);
      this.db.kvSet('sync.cursor', 0);
      if (this.licenceOnly) {
        this.db.kvSet('account.phone', String(phone || shop.phone || '').slice(0, 20)); // the number that was just accepted, already +8801XXXXXXXXX
        // the owner's name typed at sign-up (or kept by the server): the PIN screen does not ask for it again
        const owner = String(shop.ownerName || ownerName || '').trim().slice(0, 80);
        if (owner) this.db.kvSet('account.ownerName', owner); else this.db.kvDel('account.ownerName');
        this.db.kvDel('account.signedOut');
        // a new account: the PIN screen says "Account created" (and how long the free trial is) once
        if (created) this.db.kvSet('account.created', { trialDays }); else this.db.kvDel('account.created');
        // profile fields the server keeps (address, extra contact). Only overwrite when the server actually
        // sent them, so a server that does not know these fields yet does not wipe a cached value.
        if ('address' in shop) this.db.kvSet('account.address', String(shop.address || '').slice(0, 200));
        if ('extraPhone' in shop) this.db.kvSet('account.extraPhone', String(shop.extraPhone || '').slice(0, 20));
      }
    });
    this.onLicence && this.onLicence(data.licence);
    return data.shop;
  }

  /** Choose a new password for the shop account. Neither password is stored on the device. */
  async changePassword({ phone, password, newPassword }) {
    await this.open('/api/v1/password', { phone, password, newPassword }, 'Could not change the password');
    return { ok: true };
  }

  /**
   * Read or update the account profile the server keeps (shop name, owner name, address, extra contact).
   * An empty `fields` only reads. Returns the full profile the server sends back. The login number, plan
   * and subscription are read-only here. Throws code 'not_supported' if this server has no profile endpoint.
   */
  async profile(fields) {
    try { return await this.request('/api/v1/profile', fields || {}); }
    catch (e) { if (e.code === 'device_revoked') this.signOut('revoked'); throw e; }
  }

  /** Ask the server for the newest app build: { build, name, notes, url, size }; build 0 = nothing newer. */
  async checkUpdate() {
    if (!this.token || !this.serverUrl) return { build: 0, name: '', notes: '', url: '', size: 0 };
    try {
      const r = await this.request('/api/v1/update', {});
      return { build: Number(r && r.build) || 0, name: String((r && r.name) || ''), notes: String((r && r.notes) || ''), url: String((r && r.url) || ''), size: Number(r && r.size) || 0 };
    } catch (e) {
      if (e.code === 'device_revoked') this.signOut('revoked');
      throw e;
    }
  }

  /** The server removed this device: forget the login (never the shop's data) so the login screen comes back. */
  signOut(reason) {
    this.db.tx(() => {
      for (const k of ['device.token', 'device.id', 'licence', 'sync.cursor', 'sync.lastOk']) this.db.kvDel(k);
      this.db.kvSet('account.signedOut', reason || 'revoked');
    });
    this.state.lastOk = 0;
    try { this.onSignedOut && this.onSignedOut(reason); } catch (e) {}
  }

  storeLicence(lic) {
    if (!lic) return;
    if (!licence.verify(lic, this.pubKey())) { this.log.warn('[sync] ignoring licence with bad signature'); return; }
    const cur = this.db.kvGet('licence');
    if (cur && cur.payload && cur.payload.issuedAt > lic.payload.issuedAt) return;
    this.db.kvSet('licence', lic);
    this.onLicence && this.onLicence(lic);
  }

  /** Push local changes and pull remote ones until both sides are up to date. */
  async syncNow() {
    if (!this.token || !this.serverUrl) return;
    if (this.running) { this.again = true; return; }
    this.running = true;
    this.emit({ state: 'syncing', error: '' });
    const changedTables = new Set();
    try {
      if (this.licenceOnly) {
        // Licence check-in only: the list of changes is ALWAYS empty and nothing is written to the shop's tables.
        const res = await this.request('/api/v1/sync', { schema: SCHEMA_VERSION, cursor: 0, changes: [] });
        this.storeLicence(res.licence);
        this.state.clockSkew = res.serverTime ? res.serverTime - Date.now() : 0;
        if (res.serverTime > 0) this.db.kvSet('clock.maxSeen', res.serverTime); // the server's time is the one to trust
      } else for (let round = 0; round < 200; round++) {
        const batch = this.db.dirtyRows(300);
        const cursor = this.db.kvGet('sync.cursor', 0);
        const res = await this.request('/api/v1/sync', { schema: SCHEMA_VERSION, cursor, changes: batch });
        const rejected = new Set((res.pushed && res.pushed.rejected || []).map((r) => r.t + ':' + r.id));
        this.db.tx(() => {
          for (const ch of batch) {
            if (rejected.has(ch.t + ':' + ch.r.id)) {
              const why = res.pushed.rejected.find((r) => r.t === ch.t && r.id === ch.r.id);
              this.db.run('INSERT INTO sync_errors (tbl, row_id, error, at) VALUES (?, ?, ?, ?)', ch.t, ch.r.id, why ? why.error : 'rejected', Date.now());
              this.log.warn(`[sync] server rejected ${ch.t}/${ch.r.id}: ${why && why.error}`);
            }
            this.db.markClean(ch.t, ch.r.id, ch.r.updated_at);
          }
          for (const ch of res.changes || []) if (this.db.applyRemote(ch.t, ch.r)) changedTables.add(ch.t);
          this.db.kvSet('sync.cursor', res.cursor);
        });
        this.storeLicence(res.licence);
        if (res.sms) this.db.kvSet('sms.usage', res.sms);
        this.state.clockSkew = res.serverTime ? res.serverTime - Date.now() : 0;
        if (!res.hasMore && this.db.dirtyCount() === 0) break;
        if (!res.hasMore && batch.length === 0) break;
      }
      this.failures = 0;
      const now = Date.now();
      this.db.kvSet('sync.lastOk', now);
      this.emit({ state: 'ok', lastOk: now, error: '' });
    } catch (e) {
      this.failures++;
      const offline = !e.status;
      if (e.code === 'device_revoked') { if (this.licenceOnly) this.signOut('revoked'); else this.db.kvSet('device.revoked', true); }
      this.log.warn('[sync] failed: ' + e.message);
      this.emit({ state: e.code === 'device_revoked' ? 'revoked' : offline ? 'offline' : 'error', error: e.message });
    } finally {
      this.running = false;
      if (changedTables.size) try { this.onChanged && this.onChanged([...changedTables]); } catch (e) {}
      if (this.again) { this.again = false; setTimeout(() => this.syncNow(), 500); }
    }
  }

  /** Periodic sync with backoff while offline; also called (debounced) after every local change. */
  start(intervalMs = 60000) {
    const loop = async () => {
      await this.syncNow();
      const backoff = !this.failures ? intervalMs
        : this.licenceOnly ? Math.min(intervalMs, 60000 * 2 ** Math.min(this.failures - 1, 4)) // retry after 1, 2, 4, 8 minutes, never sooner
          : Math.min(5 * 60000, 15000 * 2 ** Math.min(this.failures - 1, 4));
      this.timer = setTimeout(loop, backoff);
    };
    this.timer = setTimeout(loop, 2000);
  }
  stop() { clearTimeout(this.timer); clearTimeout(this.debounce); }
  poke() {
    if (this.licenceOnly) return; // a change on the device is no reason to contact the server
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => this.syncNow(), 3000);
  }
}

module.exports = { SyncClient };
