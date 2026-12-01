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
   * Log this device in. FaceLedger Online sends { email, password }; the older editions send
   * { shopCode, activationKey }. The password is used for this one request and never stored.
   */
  async activate({ email, password, shopCode, activationKey, deviceName }) {
    const cred = this.licenceOnly ? { email, password } : { shopCode, activationKey };
    const data = await this.open('/api/v1/activate', { ...cred, deviceName, appVersion: this.appVersion }, this.licenceOnly ? 'Login failed' : 'Activation failed');
    return this.loggedIn(data, email);
  }

  /**
   * Create a shop account with a free trial (FaceLedger Online). The server answers like a login, plus
   * `trialDays`; it allows one trial per `installId`. Resolves { shop, trialDays }.
   */
  async signup({ shopName, email, password, phone, deviceName, installId }) {
    const body = { shopName, email, password, deviceName, appVersion: this.appVersion, installId };
    if (phone) body.phone = phone;
    const data = await this.open('/api/v1/signup', body, 'Could not create the account');
    const shop = this.loggedIn(data, email, Math.max(0, Math.round(Number(data.trialDays) || 0)));
    return { shop, trialDays: this.db.kvGet('account.welcomeTrial', 0) };
  }

  /** Store a successful login or signup: device ID, token and licence. Never the password. */
  loggedIn(data, email, trialDays = 0) {
    const key = this.licenceOnly ? this.publicKey : (this.publicKey || data.publicKey);
    if (!data.token || !data.deviceId || !licence.verify(data.licence, key)) throw Object.assign(new Error('Server licence signature is invalid. Is the server address correct?'), { code: 'bad_signature' });
    this.db.tx(() => {
      this.db.kvSet('device.id', data.deviceId);
      this.db.kvSet('device.token', data.token);
      this.db.kvSet('shop', data.shop);
      this.db.kvSet('licence', data.licence);
      if (!this.publicKey) this.db.kvSet('licence.publicKey', data.publicKey);
      this.db.kvSet('sync.cursor', 0);
      if (this.licenceOnly) {
        this.db.kvSet('account.email', String(email || '').trim().slice(0, 200));
        this.db.kvDel('account.signedOut');
        // a new account: the screens say "Your free trial is N days" once before the app opens
        if (trialDays > 0) this.db.kvSet('account.welcomeTrial', trialDays); else this.db.kvDel('account.welcomeTrial');
      }
    });
    this.onLicence && this.onLicence(data.licence);
    return data.shop;
  }

  /** Choose a new password for the shop account. Neither password is stored on the device. */
  async changePassword({ email, password, newPassword }) {
    await this.open('/api/v1/password', { email, password, newPassword }, 'Could not change the password');
    return { ok: true };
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
