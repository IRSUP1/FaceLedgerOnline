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
 *   srv.url, srv.publicKey, srv.addShop({ phone, password, plan }), srv.requests, await srv.close()
 */
const http = require('http');
const crypto = require('crypto');

const DAY = 86400000;
const PLANS = {
  basic: { billing: true, customers: true, faces: true },
  standard: { billing: true, customers: true, faces: true, inventory: true, profit: true },
  pro: { billing: true, customers: true, faces: true, inventory: true, profit: true, analytics: true, multiCam: true },
};
const MAX_FAILS = 5, LOCK_MS = 5 * 60000; // 5 wrong passwords, then a 5-minute wait
// 01XXXXXXXXX, 8801XXXXXXXXX, +8801XXXXXXXXX, Bangla digits, spaces, dashes -> +8801XXXXXXXXX (or null)
function normPhone(v) {
  const t = String(v == null ? '' : v).replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/[\s\-().]/g, '');
  const m = /^(?:\+?88)?(01[3-9]\d{8})$/.exec(t);
  return m ? '+88' + m[1] : null;
}

function canonical(v) {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  return JSON.stringify(v);
}

async function startMockServer({ now = () => Date.now() } = {}) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const rawPub = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('base64');
  const shops = new Map(); // phone (+8801XXXXXXXXX) -> shop
  const devices = new Map(); // token -> { id, shop, revoked, name }
  const requests = []; // { method, path, headers, body (parsed JSON or raw string) }
  let release = null; // { build, name, notes, size, file: Buffer }
  let offline = false; // true: drop connections, like no internet
  const signup = { on: true, days: 14, plan: 'basic', limit: false }; // self sign-up settings (the admin page's)
  const usedInstalls = new Set();
  let noLogout = false, noProfile = false, usageMode = 'ok'; // b134: 'ok' | 'old' (no such address) | 'lost' (counted, but the answer never arrives) | 'busy'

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
    const phone = normPhone(body.phone);
    const pw = String(body.password || '');
    if (!phone) { fail(res, 400, 'invalid', 'Enter a valid mobile number.'); return null; }
    if (!pw) { fail(res, 400, 'invalid', 'Enter your password.'); return null; }
    const shop = shops.get(phone);
    if (shop && shop.failUntil > now()) { res.writeHead(429, { 'content-type': 'application/json', ...CORS }); res.end(JSON.stringify({ code: 'locked', error: 'Too many wrong tries. Wait 5 minutes and try again.', retryAfter: Math.ceil((shop.failUntil - now()) / 1000) })); return null; }
    if (!shop || shop.password !== pw) {
      if (shop) { shop.fails++; if (shop.fails >= MAX_FAILS) { shop.fails = 0; shop.failUntil = now() + LOCK_MS; } }
      fail(res, 403, 'bad_credentials', 'Mobile number or password is not correct.'); return null;
    }
    shop.fails = 0; shop.failUntil = 0;
    return shop;
  }
  const shopInfo = (shop) => ({ id: shop.id, code: shop.code, name: shop.name, ownerName: shop.ownerName, phone: shop.phone, address: shop.address || '', extraPhone: shop.extraPhone || '' });
  const catalog = new Map(); // barcode -> shop id -> item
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
        if (live >= shop.maxDevices) { res.writeHead(403, { 'content-type': 'application/json', ...CORS }); res.end(JSON.stringify({ code: 'device_limit', error: `Device limit reached (${shop.maxDevices}).`, limit: shop.maxDevices })); return; }
        const deviceId = crypto.randomUUID(), token = crypto.randomBytes(32).toString('base64url');
        devices.set(token, { id: deviceId, shop, revoked: false, name: String(body.deviceName || 'Device').slice(0, 80), appVersion: body.appVersion });
        return send(res, 200, { deviceId, token, shop: shopInfo(shop), licence: makeLicence(shop, deviceId), publicKey: shop.forgePublicKey || rawPub });
      }
      if (path === '/api/v1/phone-check' && req.method === 'POST') {
        if (!signup.on) return fail(res, 403, 'signup_closed', 'Sign up is closed.');
        const phone = normPhone(body.phone);
        if (!phone) return fail(res, 400, 'invalid', 'Enter a valid mobile number.');
        if (signup.limit) return fail(res, 429, 'signup_limit', 'Too many new accounts right now.');
        return send(res, 200, { available: !shops.has(phone) });
      }
      if (path === '/api/v1/signup' && req.method === 'POST') {
        if (!signup.on) return fail(res, 403, 'signup_closed', 'Sign up is closed.');
        const name = String(body.shopName || '').trim().slice(0, 120), ownerName = String(body.ownerName || '').trim().slice(0, 80), phone = normPhone(body.phone), pw = String(body.password || '');
        const install = String(body.installId || '').trim().slice(0, 100);
        if (!name) return fail(res, 400, 'invalid', 'Enter your shop name.');
        if (!ownerName) return fail(res, 400, 'invalid', 'Enter your name.');
        if (!phone) return fail(res, 400, 'invalid', 'Enter a valid mobile number.');
        if (pw.length < 6) return fail(res, 400, 'invalid', 'The password needs at least 6 characters.');
        if (shops.has(phone)) return fail(res, 409, 'phone_taken', 'This number already has an account.'); // the server refuses a second account, whatever the app checked
        if (install && usedInstalls.has(install)) return fail(res, 403, 'trial_used', 'This phone has already used its free trial.');
        if (signup.limit) return fail(res, 429, 'signup_limit', 'Too many new accounts right now.');
        const shop = { id: crypto.randomUUID(), code: 'FL-' + crypto.randomBytes(3).toString('hex').toUpperCase(), phone, phoneVerified: false, password: pw, name, ownerName, plan: signup.plan,
          validUntil: now() + signup.days * DAY, suspended: false, maxDevices: 1, fails: 0, failUntil: 0, source: 'signup' };
        shops.set(phone, shop);
        if (install) usedInstalls.add(install);
        const deviceId = crypto.randomUUID(), token = crypto.randomBytes(32).toString('base64url');
        devices.set(token, { id: deviceId, shop, revoked: false, name: String(body.deviceName || 'Device').slice(0, 80), appVersion: body.appVersion });
        return send(res, 200, { deviceId, token, shop: shopInfo(shop), licence: makeLicence(shop, deviceId), publicKey: rawPub, trialDays: signup.days });
      }
      // the shared product catalog (as the real server: barcode -> names, size, MRP, category; one vote per shop)
      if ((path === '/api/v1/catalog/lookup' || path === '/api/v1/catalog/share') && req.method === 'POST') {
        const d = deviceOf(req);
        if (!d || d.revoked) return fail(res, 401, 'device_revoked', 'This device was removed from the shop account.');
        if (path.endsWith('/share')) { const it = (body && body.item) || {}; if (!it.barcode || !(it.name_en || it.name_bn)) return fail(res, 400, 'invalid', 'bad'); (catalog.get(it.barcode) || catalog.set(it.barcode, new Map()).get(it.barcode)).set(d.shop.id, it); return send(res, 200, { ok: true }); }
        const votes = [...((catalog.get(String((body && body.barcode) || '')) || new Map()).values())];
        return send(res, 200, { item: votes.length ? { ...votes[votes.length - 1], confirmations: votes.length } : null });
      }
      if (path === '/api/v1/catalog/prices' && req.method === 'POST') { // as the real server: most-confirmed MRP by English name + size
        const d = deviceOf(req);
        if (!d || d.revoked) return fail(res, 401, 'device_revoked', 'This device was removed from the shop account.');
        const prices = {};
        for (const x of (body && body.items) || []) {
          const en = String(x.en || '').toLowerCase(), size = String(x.size || '').toLowerCase(), tally = new Map();
          for (const votes of catalog.values()) for (const v of votes.values()) {
            const n = String(v.name_en || '').toLowerCase(), s = String(v.size || '').toLowerCase();
            if (v.mrp > 0 && ((n === en && (!size || s === size)) || n === en + ' ' + size)) tally.set(v.mrp, (tally.get(v.mrp) || 0) + 1);
          }
          let best = null; for (const [m, c] of tally) if (!best || c > best[1]) best = [m, c];
          if (best) prices[en + '|' + size] = { mrp: best[0], confirmations: best[1] };
        }
        return send(res, 200, { prices });
      }
      if (path === '/api/v1/profile' && req.method === 'POST') {
        if (noProfile) return fail(res, 404, 'not_supported', 'Not available on this server');
        const d = deviceOf(req);
        if (!d || d.revoked) return fail(res, 401, 'device_revoked', 'This device was removed from the shop account.');
        const shop = d.shop;
        if (body.shopName != null) { const v = String(body.shopName).trim().slice(0, 120); if (!v) return fail(res, 400, 'invalid', 'Enter the shop name.'); shop.name = v; }
        if (body.ownerName != null) { const v = String(body.ownerName).trim().slice(0, 80); if (!v) return fail(res, 400, 'invalid', 'Enter your name.'); shop.ownerName = v; }
        if (body.address != null) shop.address = String(body.address).trim().slice(0, 200);
        if (body.extraPhone != null) shop.extraPhone = String(body.extraPhone).trim().slice(0, 20);
        return send(res, 200, { shopName: shop.name, ownerName: shop.ownerName || '', phone: shop.phone, address: shop.address || '', extraPhone: shop.extraPhone || '', plan: shop.plan, validUntil: shop.validUntil, suspended: !!shop.suspended });
      }
      if (path === '/api/v1/usage' && req.method === 'POST') { // (what the real worker does with it: cloudflare/test/usage.test.js)
        if (usageMode === 'old') return fail(res, 404, 'not_supported', 'Not available on this server');
        if (usageMode === 'busy') return fail(res, 500, 'server_error', 'Server error, try again');
        if (usageMode === 'lost') { req.socket.destroy(); return; }
        const d = deviceOf(req);
        if (!d || d.revoked) return fail(res, 401, 'device_revoked', 'This device was removed from the shop account.');
        return send(res, 200, { ok: true });
      }
      if (path === '/api/v1/logout' && req.method === 'POST') {
        const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
        if (noLogout) return fail(res, 404, 'not_found', 'Unknown route'); // an older server without this route
        if (m) devices.delete(m[1]);
        return send(res, 200, { ok: true });
      }
      if (path === '/api/v1/password' && req.method === 'POST') {
        const shop = findLogin(res, body);
        if (!shop) return;
        const np = String(body.newPassword || '');
        if (np.length < 6) return fail(res, 400, 'invalid', 'The new password needs at least 6 characters.');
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
    catalog,
    url: `http://127.0.0.1:${server.address().port}`,
    publicKey: rawPub,
    requests,
    shops,
    signup,
    addShop({ phone, password, name = 'Test Shop', ownerName = 'Owner', plan = 'basic', days = 30, maxDevices = 2 }) {
      const shop = { id: crypto.randomUUID(), code: 'FL-' + crypto.randomBytes(3).toString('hex').toUpperCase(), phone: normPhone(phone), phoneVerified: false, password, name, ownerName, plan,
        validUntil: now() + days * DAY, suspended: false, maxDevices, fails: 0, failUntil: 0 };
      if (!shop.phone) throw new Error('addShop: bad phone ' + phone);
      shops.set(shop.phone, shop);
      return shop;
    },
    setNoLogout(v) { noLogout = !!v; },
    setNoProfile(v) { noProfile = !!v; },
    setUsage(v) { usageMode = v; },
    devicesOf: (shop) => [...devices.values()].filter((d) => d.shop === shop),
    revokeAll(shop) { for (const d of devices.values()) if (d.shop === shop) d.revoked = true; },
    setRelease(r) { release = r; },
    setOffline(v) { offline = !!v; },
    /** A second key pair, to sign a forged licence the app must refuse. */
    forgeKeys() { const k = crypto.generateKeyPairSync('ed25519'); return { privateKey: k.privateKey, publicKey: k.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('base64') }; },
    close: () => new Promise((r) => { server.closeAllConnections && server.closeAllConnections(); server.close(r); }),
  };
}

module.exports = { startMockServer, PLANS, DAY, normPhone };
