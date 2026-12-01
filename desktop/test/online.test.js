'use strict';
// FaceLedger Online: the backend in licence-only mode against a stand-in licence server.
// Covers login errors, the licence rules, plan features, "no shop data is uploaded", a removed
// device, password change and the update check.
const test = require('node:test');
const assert = require('node:assert/strict');
const { LocalDB } = require('../src/main/db');
const { createBackend } = require('../src/main/backend');
const { startMockServer, DAY } = require('../../offline/test/mock-licence-server');

const quiet = { info() {}, warn() {}, error() {} };
let clock = 0; // 0 = real time; otherwise the time both the app and the server see
const realNow = Date.now;
const now = () => (clock || realNow());

async function setup(shopOpts = {}) {
  const srv = await startMockServer({ now });
  const shop = srv.addShop({ email: 'shop@example.com', password: 'start-1234', ...shopOpts });
  const make = (extra = {}) => {
    const db = new LocalDB(':memory:');
    const events = [];
    const be = createBackend({ db, config: { serverUrl: srv.url, licencePublicKey: srv.publicKey }, appVersion: '1.5.0 · b001', platform: 'offline',
      emit: (e, ...a) => events.push([e, ...a]), log: quiet, newId: () => require('crypto').randomUUID(), offline: false, licenceOnly: true, ...extra });
    const call = async (name, args) => { const r = await be.invoke(name, args); if (!r.ok) throw Object.assign(new Error(r.error), { code: r.code }); return r.data; };
    return { db, be, call, events };
  };
  return { srv, shop, make };
}
const login = (pc, over = {}) => pc.call('activation.activate', { email: 'shop@example.com', password: 'start-1234', deviceName: 'Test phone', ...over });
async function ownerIn(pc) {
  await pc.call('auth.setupOwner', { name: 'Owner', pin: '1234', shopName: 'Test Shop' });
}
test.beforeEach(() => { clock = 0; Date.now = now; });
test.after(() => { Date.now = realNow; });

test('login: stores the device, token and licence but never the password', async () => {
  const { srv, make } = await setup();
  const pc = make();
  assert.equal(pc.be.appState().activated, false);
  assert.equal(pc.be.appState().online, true);
  await login(pc);
  const st = pc.be.appState();
  assert.equal(st.activated, true);
  assert.equal(st.licence.state, 'active');
  assert.equal(st.shop.name, 'Test Shop');
  assert.equal(st.account.email, 'shop@example.com');
  assert.ok(pc.db.kvGet('device.id') && pc.db.kvGet('device.token') && pc.db.kvGet('licence'));
  const stored = JSON.stringify(pc.db.all('SELECT k, v FROM kv'));
  assert.ok(!stored.includes('start-1234'), 'the password must not be kept on the device');
  const act = srv.requests.find((r) => r.path === '/api/v1/activate');
  assert.deepEqual(Object.keys(act.body).sort(), ['appVersion', 'deviceName', 'email', 'password']);
  assert.equal(act.headers.authorization, undefined);
  await srv.close();
});

test('login errors keep the server\'s code and message', async () => {
  const { srv, shop, make } = await setup({ maxDevices: 1 });
  const pc = make();
  const fails = async (over, code, re) => { await assert.rejects(login(pc, over), (e) => { assert.equal(e.code, code); assert.match(e.message, re); return true; }); };
  await fails({ email: '', password: '' }, 'invalid', /Enter your email and password/);
  await fails({ password: 'nope' }, 'bad_credentials', /Email or password is wrong/);
  for (let i = 0; i < 9; i++) await fails({ password: 'nope' }, 'bad_credentials', /wrong/);
  await fails({ password: 'start-1234' }, 'locked', /Too many wrong passwords\. Try again in 15 minutes/); // 10 wrong tries: locked even with the right one
  shop.failUntil = 0;
  shop.suspended = true;
  await fails({}, 'suspended', /suspended/);
  shop.suspended = false;
  await login(pc);
  const second = make();
  await assert.rejects(login(second), (e) => { assert.equal(e.code, 'device_limit'); assert.match(e.message, /Device limit reached \(1\)/); return true; });
  assert.equal(second.be.appState().activated, false);
  srv.setOffline(true);
  await assert.rejects(login(make()), (e) => { assert.equal(e.code, 'offline'); assert.match(e.message, /Cannot reach the FaceLedger server/); return true; });
  await srv.close();
});

test('a licence is only accepted when signed for the key built into the app', async () => {
  const { srv, shop, make } = await setup();
  const forged = srv.forgeKeys();
  shop.forgeKey = forged.privateKey; shop.forgePublicKey = forged.publicKey; // server (or a fake one) signs with its own key and sends that key along
  const pc = make();
  await assert.rejects(login(pc), (e) => e.code === 'bad_signature');
  assert.equal(pc.be.appState().activated, false);
  assert.equal(pc.db.kvGet('licence.publicKey'), null, 'a key sent by a server is never stored');
  // a real login, then a forged licence arrives at check-in: ignored, the good one stays
  delete shop.forgeKey; delete shop.forgePublicKey;
  await login(pc);
  const good = pc.db.kvGet('licence');
  shop.forgeKey = forged.privateKey; shop.plan = 'pro';
  await pc.call('sync.now');
  assert.deepEqual(pc.db.kvGet('licence'), good);
  assert.equal(pc.be.appState().licence.plan, 'basic');
  // a licence edited on the device is refused: read-only, basic features only
  const lic = pc.db.kvGet('licence');
  pc.db.kvSet('licence', { ...lic, payload: { ...lic.payload, plan: 'pro', validUntil: lic.payload.validUntil + 365 * DAY } });
  const st = pc.be.appState().licence;
  assert.equal(st.state, 'readonly'); assert.equal(st.reason, 'invalid');
  assert.deepEqual(st.features, { billing: true, customers: true, faces: true });
  await srv.close();
});

test('plans lock features: the licence status always carries payload.features', async () => {
  const { srv, shop, make } = await setup({ plan: 'basic' });
  const pc = make();
  await login(pc);
  let L = pc.be.appState().licence;
  assert.deepEqual(L.features, { billing: true, customers: true, faces: true });
  assert.equal(L.tierName, 'basic');
  shop.plan = 'standard';
  await pc.call('sync.now');
  L = pc.be.appState().licence;
  assert.deepEqual(L.features, { billing: true, customers: true, faces: true, inventory: true, profit: true });
  shop.plan = 'pro';
  await pc.call('sync.now');
  L = pc.be.appState().licence;
  assert.equal(L.features.analytics, true); assert.equal(L.features.multiCam, true); assert.equal(L.tierName, 'pro');
  // a licence that names no features falls back to its plan's set, never to "everything"
  shop.plan = 'basic'; shop.noFeatures = true;
  await pc.call('sync.now');
  L = pc.be.appState().licence;
  assert.deepEqual(L.features, { billing: true, customers: true, faces: true });
  await srv.close();
});

test('no shop data is uploaded: every check-in sends an empty list and nothing waits as pending', async () => {
  const { srv, make } = await setup({ plan: 'pro' });
  const pc = make();
  await login(pc);
  await ownerIn(pc);
  const c = await pc.call('svc.createCustomer', { name: 'Karim Secretname', phone: '01712000000', consent: true });
  await pc.call('svc.createSale', { customerId: c.id, items: [{ name: 'Rice Secretitem', qty: 2, price: 10000 }], paid: 5000 });
  await pc.call('svc.saveProduct', { name: 'Oil Secretproduct', price: 20000 });
  assert.equal(pc.db.dirtyCount(), 0, 'no row is marked for upload');
  assert.equal(pc.db.dirtyRows().length, 0);
  for (const t of ['customers', 'entries', 'products', 'audit', 'staff']) assert.equal(pc.db.get(`SELECT COUNT(*) n FROM ${t} WHERE dirty = 1`).n, 0, t);
  await pc.call('sync.now');
  await pc.call('sync.now');
  const syncs = srv.requests.filter((r) => r.path === '/api/v1/sync');
  assert.ok(syncs.length >= 3);
  for (const r of syncs) {
    assert.deepEqual(r.body.changes, [], 'changes must always be an empty list');
    assert.deepEqual(Object.keys(r.body).sort(), ['changes', 'cursor', 'schema']);
    assert.match(r.headers.authorization, /^Bearer .+/);
  }
  const everything = srv.requests.map((r) => r.raw).join('\n');
  for (const secret of ['Secretname', 'Secretitem', 'Secretproduct', '01712000000', 'Owner']) assert.ok(!everything.includes(secret), secret + ' left the device');
  assert.equal(pc.be.appState().sync.pending, 0);
  // the server is never asked for anything else
  assert.deepEqual([...new Set(srv.requests.map((r) => r.path))].sort(), ['/api/v1/activate', '/api/v1/sync']);
  // rows a restored backup marked for upload are cleared when the app starts
  pc.db.run('UPDATE customers SET dirty = 1');
  pc.db.disableSync();
  assert.equal(pc.db.get('SELECT COUNT(*) n FROM customers WHERE dirty = 1').n, 0);
  // camera-bridge and token handlers do not exist in this mode
  for (const h of ['bridge.pairCode', 'bridge.remove', 'bridge.token']) assert.equal(pc.be.handlers[h], undefined);
  await srv.close();
});

test('expiry: active -> grace warning -> read-only, and active again after renewal', async () => {
  const { srv, shop, make } = await setup({ days: 3 });
  const pc = make();
  await login(pc);
  await ownerIn(pc);
  const c = await pc.call('svc.createCustomer', { name: 'Karim', consent: true });
  const sale = () => pc.call('svc.createSale', { customerId: c.id, items: [{ name: 'Rice', qty: 1, price: 1000 }], paid: 0 });
  assert.equal(pc.be.appState().licence.state, 'active');
  assert.equal(pc.be.appState().licence.daysLeft, 3);
  clock = realNow() + 4 * DAY; // one day past the end
  await pc.call('sync.now');
  let L = pc.be.appState().licence;
  assert.equal(L.state, 'grace'); assert.equal(L.reason, 'expired'); assert.equal(L.daysLeft, 6);
  await sale(); // still allowed during the 7 days of grace
  clock = realNow() + 11 * DAY; // 8 days past the end
  await pc.call('sync.now');
  L = pc.be.appState().licence;
  assert.equal(L.state, 'readonly'); assert.equal(L.reason, 'expired');
  await assert.rejects(sale(), (e) => e.code === 'licence');
  await pc.call('svc.createPayment', { customerId: c.id, amount: 500 }); // payments are still taken
  shop.validUntil = clock + 30 * DAY; // renewed on the server
  await pc.call('sync.now');
  L = pc.be.appState().licence;
  assert.equal(L.state, 'active'); assert.equal(L.daysLeft, 30);
  await sale();
  // suspended on the server: read-only at the next check-in
  shop.suspended = true;
  await pc.call('sync.now');
  L = pc.be.appState().licence;
  assert.equal(L.state, 'readonly'); assert.equal(L.reason, 'suspended');
  await srv.close();
});

test('30 days without a check-in: warning 5 days before, then read-only; back to active once online', async () => {
  const { srv, make } = await setup({ days: 365 });
  const pc = make();
  await login(pc);
  srv.setOffline(true);
  const t0 = realNow();
  clock = t0 + 24 * DAY; await pc.call('sync.now');
  assert.equal(pc.be.appState().licence.state, 'active');
  assert.equal(pc.be.appState().sync.state, 'offline');
  clock = t0 + 26 * DAY;
  let L = pc.be.appState().licence;
  assert.equal(L.state, 'grace'); assert.equal(L.reason, 'offline_soon');
  clock = t0 + 31 * DAY;
  L = pc.be.appState().licence;
  assert.equal(L.state, 'readonly'); assert.equal(L.reason, 'offline_too_long');
  srv.setOffline(false);
  await pc.call('sync.now');
  assert.equal(pc.be.appState().licence.state, 'active');
  await srv.close();
});

test('setting the device date back does not stretch a licence', async () => {
  const { srv, shop, make } = await setup({ days: 3 });
  const pc = make();
  await login(pc);
  const t0 = realNow();
  srv.setOffline(true);
  clock = t0 + 12 * DAY; // 9 days past the end, device offline
  assert.equal(pc.be.appState().licence.state, 'readonly');
  clock = t0 + 1 * DAY; // the owner sets the date back to when the licence was valid
  assert.equal(pc.be.appState().licence.state, 'readonly', 'the latest time seen still counts');
  // a clock that was wrongly ahead is forgiven at the next check-in (the server's time is trusted)
  srv.setOffline(false);
  shop.validUntil = t0 + 30 * DAY;
  await pc.call('sync.now');
  assert.equal(pc.be.appState().licence.state, 'active');
  await srv.close();
});

test('a removed device is logged out at the next check-in and keeps its records', async () => {
  const { srv, shop, make } = await setup();
  const pc = make();
  await login(pc);
  await ownerIn(pc);
  await pc.call('svc.createCustomer', { name: 'Karim', consent: true });
  srv.revokeAll(shop);
  await pc.call('sync.now');
  const st = pc.be.appState();
  assert.equal(st.activated, false, 'the login screen comes back');
  assert.equal(st.account.signedOut, 'revoked');
  assert.equal(st.account.email, 'shop@example.com');
  assert.equal(pc.db.kvGet('device.token'), null);
  assert.equal(pc.db.kvGet('licence'), null);
  assert.ok(pc.events.some(([e]) => e === 'state'), 'the screen was told');
  assert.equal(pc.db.get('SELECT COUNT(*) n FROM customers WHERE deleted = 0').n, 1, 'records stay on the device');
  const before = srv.requests.length;
  await pc.call('sync.now'); // logged out: no more requests
  assert.equal(srv.requests.length, before);
  await login(pc); // logging in again brings everything back
  assert.equal(pc.be.appState().activated, true);
  assert.equal(pc.be.appState().account.signedOut, '');
  await srv.close();
});

test('change password: owner only, 8+ characters, server errors shown, nothing stored', async () => {
  const { srv, shop, make } = await setup();
  const pc = make();
  await login(pc);
  const change = (a) => pc.call('account.changePassword', a);
  await assert.rejects(change({ password: 'start-1234', newPassword: 'brand-new-99' }), (e) => e.code === 'forbidden'); // nobody signed in with a PIN yet
  await ownerIn(pc);
  await assert.rejects(change({ password: 'start-1234', newPassword: 'short' }), (e) => e.code === 'invalid' && /at least 8 characters/.test(e.message));
  await assert.rejects(change({ password: 'wrong-one', newPassword: 'brand-new-99' }), (e) => e.code === 'bad_credentials' && /Email or password is wrong/.test(e.message));
  assert.deepEqual(await change({ password: 'start-1234', newPassword: 'brand-new-99' }), { ok: true });
  assert.equal(shop.password, 'brand-new-99');
  const req = srv.requests.filter((r) => r.path === '/api/v1/password').pop();
  assert.deepEqual(req.body, { email: 'shop@example.com', password: 'start-1234', newPassword: 'brand-new-99' });
  const stored = JSON.stringify(pc.db.all('SELECT k, v FROM kv')) + JSON.stringify(pc.db.all('SELECT * FROM audit'));
  assert.ok(!stored.includes('brand-new-99') && !stored.includes('start-1234'));
  // the device stays logged in with its token after the change
  await pc.call('sync.now');
  assert.equal(pc.be.appState().sync.state, 'ok');
  await srv.close();
});

test('update check asks the server (never GitHub) and reports the build it answers', async () => {
  const { srv, shop, make } = await setup();
  const pc = make();
  assert.deepEqual(await pc.call('update.check'), { build: 0, name: '', notes: '', url: '', size: 0 }); // not logged in: no request
  assert.equal(srv.requests.length, 0);
  await login(pc);
  assert.equal((await pc.call('update.check')).build, 0);
  srv.setRelease({ build: 12, name: '1.5.1', notes: 'Fixes', size: 123456 });
  const u = await pc.call('update.check');
  assert.equal(u.build, 12); assert.equal(u.name, '1.5.1'); assert.equal(u.size, 123456);
  assert.match(u.url, /^https:\/\/updates\.test\/dl\/12\/FaceLedger-b012\.apk\?e=\d+&s=/);
  const req = srv.requests.filter((r) => r.path === '/api/v1/update').pop();
  assert.equal(req.method, 'POST'); assert.match(req.headers.authorization, /^Bearer .+/);
  assert.equal(req.headers['x-app-version'], '1.5.0 - b001'); // header values must be plain ASCII
  srv.revokeAll(shop);
  await assert.rejects(pc.call('update.check'), (e) => e.code === 'device_revoked');
  assert.equal(pc.be.appState().activated, false);
  await srv.close();
});

test('check-in timing: once at start, then every 10 minutes, never after each change', async () => {
  const { srv, make } = await setup();
  const pc = make();
  await login(pc);
  await ownerIn(pc);
  const count = () => srv.requests.filter((r) => r.path === '/api/v1/sync').length;
  const base = count();
  const timers = [];
  const realSetTimeout = global.setTimeout;
  // only the check-in loop's own timer is captured; everything else (fetch time-outs…) keeps the real one
  global.setTimeout = (fn, ms, ...a) => { if (fn && fn.name === 'loop') { timers.push({ fn, ms }); return timers.length; } return realSetTimeout(fn, ms, ...a); };
  try {
    pc.be.sync.start(10 * 60000);
    assert.equal(timers[0].ms, 2000); // the check when the app opens
    await timers[0].fn();
    assert.equal(count(), base + 1);
    assert.equal(timers[1].ms, 10 * 60000); // the next one in 10 minutes, not 60 seconds
    await pc.call('svc.createCustomer', { name: 'Karim', consent: true }); // a change on the device
    assert.equal(timers.length, 2, 'a local change schedules no extra check-in');
    srv.setOffline(true);
    await timers[1].fn();
    assert.equal(timers[2].ms, 60000); // a failed check is retried after a minute...
    await timers[2].fn(); await timers[3].fn(); await timers[4].fn(); await timers[5].fn();
    assert.equal(timers[6].ms, 10 * 60000); // ...backing off to no more often than every 10 minutes
  } finally { global.setTimeout = realSetTimeout; pc.be.stop(); }
  await srv.close();
});

test('sign up: creates the account, is treated like a login, and says how long the free trial is', async () => {
  const { srv, make } = await setup();
  srv.signup.days = 21; srv.signup.plan = 'standard';
  const pc = make();
  const installId = pc.db.kvGet('install.id');
  assert.match(installId, /^[0-9a-f-]{36}$/, 'an install ID is made on the first launch');
  const su = (over = {}) => pc.call('activation.signup', { shopName: 'New Shop', email: 'new@shop.test', password: 'first-pass-1', phone: '01712000000', deviceName: 'Shop phone', ...over });
  const fails = async (over, code, re) => { await assert.rejects(su(over), (e) => { assert.equal(e.code, code); assert.match(e.message, re); return true; }); assert.equal(pc.be.appState().activated, false); };
  await fails({ shopName: '' }, 'invalid', /Enter your shop name/);
  await fails({ email: 'not-an-email' }, 'invalid', /Enter a valid email address/);
  await fails({ password: 'short' }, 'invalid', /at least 8 characters/);
  await fails({ email: 'shop@example.com' }, 'email_taken', /already has an account\. Log in instead/);
  srv.signup.limit = true;
  await fails({}, 'signup_limit', /Too many new accounts/);
  srv.signup.limit = false; srv.signup.on = false;
  await fails({}, 'signup_closed', /Sign up is closed/);
  srv.signup.on = true;
  const r = await su();
  assert.equal(r.trialDays, 21); assert.equal(r.shop.name, 'New Shop');
  const st = pc.be.appState();
  assert.equal(st.activated, true);
  assert.equal(st.licence.state, 'active'); assert.equal(st.licence.daysLeft, 21); assert.equal(st.licence.plan, 'standard');
  assert.equal(st.account.email, 'new@shop.test'); assert.equal(st.account.welcomeTrial, 21);
  assert.ok(pc.db.kvGet('device.id') && pc.db.kvGet('device.token') && pc.db.kvGet('licence'));
  assert.ok(!JSON.stringify(pc.db.all('SELECT k, v FROM kv')).includes('first-pass-1'), 'the password is not kept');
  const req = srv.requests.filter((x) => x.path === '/api/v1/signup').pop();
  assert.deepEqual(Object.keys(req.body).sort(), ['appVersion', 'deviceName', 'email', 'installId', 'password', 'phone', 'shopName']);
  assert.equal(req.body.installId, installId);
  assert.equal(req.headers.authorization, undefined);
  await pc.call('account.welcomeSeen');
  assert.equal(pc.be.appState().account.welcomeTrial, 0);
  // the install ID stays the same for the life of the install: a second trial from this device is refused
  srv.revokeAll(srv.shops.get('new@shop.test'));
  await pc.call('sync.now'); // logged out
  assert.equal(pc.db.kvGet('install.id'), installId);
  await fails({ email: 'second@shop.test' }, 'trial_used', /already used its free trial/);
  // an ordinary login never shows the trial screen, and no phone is sent when none was typed
  const other = make();
  await other.call('activation.signup', { shopName: 'No Phone', email: 'np@shop.test', password: 'first-pass-1', deviceName: 'x' });
  assert.ok(!('phone' in srv.requests.filter((x) => x.path === '/api/v1/signup').pop().body));
  await login(make());
  await srv.close();
});
