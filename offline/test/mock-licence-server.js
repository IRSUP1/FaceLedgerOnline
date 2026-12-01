'use strict';
/*
 * A stand-in for the live FaceLedger licence server, for tests only.
 *
 * It answers the four app endpoints the way the real server documents them (same JSON, same error
 * codes and messages, same CORS headers) and signs licences with a throw-away Ed25519 key made for
 * the test run. It keeps every request it receives in `requests`, so a test can prove what the app
 * sent. It stores no shop data, like the real one.
 *
 *   const srv = await startMockServer();
 *   srv.url, srv.publicKey, srv.addShop({ email, password, plan }), srv.requests, await srv.close()
 */
const http = require('http');
const crypto = require('crypto');

const DAY = 86400000;
const PLANS = {
  basic: { billing: true, customers: true, faces: true },
  standard: { billing: true, customers: true, faces: true, inventory: true, profit: true },
  pro: { billing: true, customers: true, faces: true, inventory: true, profit: true, analytics: true, multiCam: true },
};
const MAX_FAILS = 10, LOCK_MS = 15 * 60000;

function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  return JSON.stringify(v);
}

async function startMockServer({ now = () => Date.now() } = {}) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const rawPub = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('base64');
  const shops = new Map(); // email -> shop
  const devices = new Map(); // token -> { id, shop, revoked, name }
  const requests = []; // { method, path, headers, body (parsed JSON or raw string) }
  let release = null; // { build, name, notes, size, file: Buffer }
  let offline = false; // true: drop connections, like no internet
  const signup = { on: true, days: 14, plan: 'basic', limit: false }; // self sign-up settings (the admin page's)
  const usedInstalls = new Set();

  const sign = (payload, key = privateKey) => ({ payload, sig: crypto.sign(null, Buffer.from(canonical(payload)), key).toString('base64') });
  function makeLicence(shop, deviceId) {
    const plan = PLANS[shop.plan] ? shop.plan : 'basic';
    const payload = { shopId: shop.id, shopCode: shop.code, shopName: shop.name, deviceId, plan,
      features: shop.noFeatures ? undefined : PLANS[plan], validUntil: shop.validUntil, issuedAt: now(), suspended: !!shop.suspended };
    if (payload.features === undefined) delete payload.features;
    return sign(payload, shop.forgeKey || privateKey);
  }
  const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
    'access-control-allow-headers': 'content-type, authorization, x-app-version', 'access-control-max-age': '86400' };
  const send = (res, status, data) => { res.writeHead(status, { 'content-type': 'application/json', ...CORS }); res.end(JSON.stringify(data)); };
  const fail = (res, status, code, error) => send(res, status, { code, error });

  function findLogin(res, body) {
    const id = String(body.email || '').trim().toLowerCase();
    const pw = String(body.password || '').trim();
    if (!id || !pw) { fail(res, 400, 'invalid', 'Enter your email and password.'); return null; }
    const shop = shops.get(id);
    if (shop && shop.failUntil > now()) { fail(res, 429, 'locked', 'Too many wrong passwords. Try again in 15 minutes.'); return null; }
    if (!shop || shop.password !== pw) {
      if (shop) { shop.fails++; if (shop.fails >= MAX_FAILS) { shop.fails = 0; shop.failUntil = now() + LOCK_MS; } }
      fail(res, 403, 'bad_credentials', 'Email or password is wrong.'); return null;
    }
    shop.fails = 0; shop.failUntil = 0;
    return shop;
  }
  const deviceOf = (req) => { const m = /^Bearer (.+)$/.exec(req.headers.authorization || ''); return m ? devices.get(m[1]) : null; };

  const server = http.createServer((req, res) => {
    if (offline) { req.socket.destroy(); return; }
    const url = new URL(req.url, 'http://x');
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch (e) { body = null; }
      if (req.method !== 'OPTIONS') requests.push({ method: req.method, path, headers: req.headers, body: body === null ? raw : body, raw });
      if (req.method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return; }
      if (body === null) return fail(res, 400, 'bad_request', 'Invalid request');

      if (path === '/api/v1/activate' && req.method === 'POST') {
        const shop = findLogin(res, body);
        if (!shop) return;
        if (shop.suspended) return fail(res, 403, 'suspended', 'This account is suspended. Contact your FaceLedger provider.');
        const live = [...devices.values()].filter((d) => d.shop === shop && !d.revoked).length;
        if (live >= shop.maxDevices) return fail(res, 403, 'device_limit', `Device limit reached (${shop.maxDevices}). Ask your provider to remove an old device or raise the limit.`);
        const deviceId = crypto.randomUUID(), token = crypto.randomBytes(32).toString('base64url');
        devices.set(token, { id: deviceId, shop, revoked: false, name: String(body.deviceName || 'Device').slice(0, 80), appVersion: body.appVersion });
        return send(res, 200, { deviceId, token, shop: { id: shop.id, code: shop.code, name: shop.name }, licence: makeLicence(shop, deviceId),
          publicKey: shop.forgePublicKey || rawPub });
      }
      if (path === '/api/v1/signup' && req.method === 'POST') {
        if (!signup.on) return fail(res, 403, 'signup_closed', 'Sign up is closed. Contact your FaceLedger provider for an account.');
        const name = String(body.shopName || '').trim().slice(0, 120), email = String(body.email || '').trim().toLowerCase(), pw = String(body.password || '').trim();
        const install = String(body.installId || '').trim().slice(0, 100);
        if (!name) return fail(res, 400, 'invalid', 'Enter your shop name.');
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail(res, 400, 'invalid', 'Enter a valid email address.');
        if (pw.length < 8) return fail(res, 400, 'invalid', 'The password needs at least 8 characters.');
        if (shops.has(email)) return fail(res, 409, 'email_taken', 'This email already has an account. Log in instead.');
        if (install && usedInstalls.has(install)) return fail(res, 403, 'trial_used', 'This phone has already used its free trial. Log in, or contact your FaceLedger provider.');
        if (signup.limit) return fail(res, 429, 'signup_limit', 'Too many new accounts right now. Try again tomorrow, or contact your FaceLedger provider.');
        const shop = { id: crypto.randomUUID(), code: 'FL-' + crypto.randomBytes(3).toString('hex').toUpperCase(), email, password: pw, name, plan: signup.plan,
          validUntil: now() + signup.days * DAY, suspended: false, maxDevices: 1, fails: 0, failUntil: 0, phone: String(body.phone || '').slice(0, 30), source: 'signup' };
        shops.set(email, shop);
        if (install) usedInstalls.add(install);
        const deviceId = crypto.randomUUID(), token = crypto.randomBytes(32).toString('base64url');
        devices.set(token, { id: deviceId, shop, revoked: false, name: String(body.deviceName || 'Device').slice(0, 80), appVersion: body.appVersion });
        return send(res, 200, { deviceId, token, shop: { id: shop.id, code: shop.code, name: shop.name }, licence: makeLicence(shop, deviceId), publicKey: rawPub, trialDays: signup.days });
      }
      if (path === '/api/v1/password' && req.method === 'POST') {
        const shop = findLogin(res, body);
        if (!shop) return;
        const np = String(body.newPassword || '').trim();
        if (np.length < 8) return fail(res, 400, 'invalid', 'The new password needs at least 8 characters.');
        shop.password = np;
        return send(res, 200, { ok: true });
      }
      if (path === '/api/v1/sync' && req.method === 'POST') {
        const d = deviceOf(req);
        if (!d || d.revoked) return fail(res, 401, 'device_revoked', 'This device was removed from the shop account.');
        return send(res, 200, { pushed: { rejected: [] }, changes: [], cursor: 0, hasMore: false, licence: makeLicence(d.shop, d.id), serverTime: now() });
      }
      if (path === '/api/v1/update' && (req.method === 'POST' || req.method === 'GET')) {
        const d = deviceOf(req);
        if (!d || d.revoked) return fail(res, 401, 'device_revoked', 'This device was removed from the shop account.');
        if (!release) return send(res, 200, { build: 0, name: '', notes: '', url: '', size: 0 });
        return send(res, 200, { build: release.build, name: release.name, notes: release.notes, size: release.size,
          url: `${release.origin || 'https://updates.test'}/dl/${release.build}/FaceLedger-b${String(release.build).padStart(3, '0')}.apk?e=${now() + DAY}&s=test` });
      }
      return fail(res, 404, 'not_found', 'Unknown route');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  return {
    url: `http://127.0.0.1:${server.address().port}`,
    publicKey: rawPub,
    requests,
    shops,
    signup,
    addShop({ email, password, name = 'Test Shop', plan = 'basic', days = 30, maxDevices = 2 }) {
      const shop = { id: crypto.randomUUID(), code: 'FL-' + crypto.randomBytes(3).toString('hex').toUpperCase(), email: email.toLowerCase(), password, name, plan,
        validUntil: now() + days * DAY, suspended: false, maxDevices, fails: 0, failUntil: 0 };
      shops.set(shop.email, shop);
      return shop;
    },
    devicesOf: (shop) => [...devices.values()].filter((d) => d.shop === shop),
    revokeAll(shop) { for (const d of devices.values()) if (d.shop === shop) d.revoked = true; },
    setRelease(r) { release = r; },
    setOffline(v) { offline = !!v; },
    /** A second key pair, to sign a forged licence the app must refuse. */
    forgeKeys() { const k = crypto.generateKeyPairSync('ed25519'); return { privateKey: k.privateKey, publicKey: k.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('base64') }; },
    close: () => new Promise((r) => { server.closeAllConnections && server.closeAllConnections(); server.close(r); }),
  };
}

module.exports = { startMockServer, PLANS, DAY };
