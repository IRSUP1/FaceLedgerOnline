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
  const shop = srv.addShop({ phone: '01711000001', password: 'start-1234', ...shopOpts });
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
const PHONE = '+8801711000001';
const login = (pc, over = {}) => pc.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'Test phone', ...over });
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
  assert.equal(st.account.phone, PHONE); assert.equal(st.account.ownerName, 'Owner');
  assert.ok(pc.db.kvGet('device.id') && pc.db.kvGet('device.token') && pc.db.kvGet('licence'));
  const stored = JSON.stringify(pc.db.all('SELECT k, v FROM kv'));
  assert.ok(!stored.includes('start-1234'), 'the password must not be kept on the device');
  const act = srv.requests.find((r) => r.path === '/api/v1/activate');
  assert.deepEqual(Object.keys(act.body).sort(), ['appVersion', 'deviceName', 'password', 'phone']);
  assert.equal(act.body.phone, PHONE, 'the number is sent in its one stored form');
  assert.equal(act.headers.authorization, undefined);
  await srv.close();
});

test('login: the number in any accepted form, and each error with its code', async () => {
  const { srv, shop, make } = await setup({ maxDevices: 1 });
  const pc = make();
  const fails = async (over, code) => { await assert.rejects(login(pc, over), (e) => { assert.equal(e.code, code, e.message); return true; }); assert.equal(pc.be.appState().activated, false); };
  for (const bad of ['', '0171100000', '017110000011', '01211000001', '+8811711000001', 'shop@example.com']) await fails({ phone: bad }, 'bad_phone'); // never sent to the server
  assert.equal(srv.requests.length, 0);
  await fails({ password: 'nope' }, 'bad_credentials');
  for (let i = 0; i < 4; i++) await fails({ password: 'nope' + i }, 'bad_credentials');
  await fails({ password: 'start-1234' }, 'locked'); // 5 wrong tries: a 5-minute wait, even with the right password
  shop.failUntil = 0;
  shop.suspended = true;
  await fails({}, 'suspended');
  shop.suspended = false;
  // 8801…, +8801…, Bangla digits, spaces and dashes are all the same account
  for (const form of ['8801711000001', '+8801711000001', '০১৭১১০০০০০১', '01711-000 001']) {
    const d = make();
    srv.shops.get(PHONE).maxDevices = 99;
    await login(d, { phone: form });
    assert.equal(d.be.appState().account.phone, PHONE);
  }
  srv.shops.get(PHONE).maxDevices = 1;
  srv.revokeAll(shop);
  await login(pc);
  const second = make();
  await assert.rejects(login(second), (e) => e.code === 'device_limit');
  assert.equal(second.be.appState().activated, false);
  srv.setOffline(true);
  await assert.rejects(login(make()), (e) => e.code === 'offline');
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
  pc.db.disableSync(); // already cleared once for this database: starting the app does not scan every table again
  assert.equal(pc.db.get('SELECT COUNT(*) n FROM customers WHERE dirty = 1').n, 1);
  pc.db.kvDel('sync.cleared'); // what a restore does: the restored file is a new database
  pc.db.disableSync();
  assert.equal(pc.db.get('SELECT COUNT(*) n FROM customers WHERE dirty = 1').n, 0);
  assert.equal(pc.db.dirtyCount(), 0);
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
  assert.equal(st.account.phone, PHONE);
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

test('change password: owner only, 6+ characters, for this account\'s number, nothing stored', async () => {
  const { srv, shop, make } = await setup();
  const pc = make();
  await login(pc);
  const change = (a) => pc.call('account.changePassword', a);
  await assert.rejects(change({ password: 'start-1234', newPassword: 'brand-new-99' }), (e) => e.code === 'forbidden'); // nobody signed in with a PIN yet
  await ownerIn(pc);
  await assert.rejects(change({ password: 'start-1234', newPassword: 'abc12' }), (e) => e.code === 'short_password');
  await assert.rejects(change({ password: 'wrong-one', newPassword: 'brand-new-99' }), (e) => e.code === 'bad_credentials');
  assert.deepEqual(await change({ password: 'start-1234', newPassword: 'abc123' }), { ok: true }); // 6 letters or numbers is enough
  assert.equal(shop.password, 'abc123');
  const req = srv.requests.filter((r) => r.path === '/api/v1/password').pop();
  assert.deepEqual(req.body, { phone: PHONE, password: 'start-1234', newPassword: 'abc123' });
  const stored = JSON.stringify(pc.db.all('SELECT k, v FROM kv')) + JSON.stringify(pc.db.all('SELECT * FROM audit'));
  assert.ok(!stored.includes('abc123') && !stored.includes('start-1234'));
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

test('open a new shop: number check, sign-up treated like a login, owner and shop name kept for the PIN step', async () => {
  const { srv, make } = await setup();
  srv.signup.days = 21; srv.signup.plan = 'standard';
  const pc = make();
  const installId = pc.db.kvGet('install.id');
  assert.match(installId, /^[0-9a-f-]{36}$/, 'an install ID is made on the first launch');
  // step 1: is the number free?
  assert.deepEqual(await pc.call('activation.checkPhone', { phone: '01811-222333' }), { available: true });
  assert.deepEqual(await pc.call('activation.checkPhone', { phone: '০১৭১১০০০০০১' }), { available: false }); // the existing shop, typed in Bangla digits
  assert.equal(srv.requests.filter((x) => x.path === '/api/v1/phone-check').pop().body.phone, PHONE);
  await assert.rejects(pc.call('activation.checkPhone', { phone: '12345' }), (e) => e.code === 'bad_phone');
  const su = (over = {}) => pc.call('activation.signup', { shopName: 'Rahim Store', ownerName: 'Rahim', phone: '01811222333', password: 'abc123', deviceName: 'Shop phone', ...over });
  const fails = async (over, code) => { await assert.rejects(su(over), (e) => { assert.equal(e.code, code, e.message); return true; }); assert.equal(pc.be.appState().activated, false); };
  await fails({ shopName: '' }, 'invalid');
  await fails({ ownerName: ' ' }, 'invalid');
  await fails({ phone: '0181122233' }, 'bad_phone');
  await fails({ password: 'abc12' }, 'short_password');
  // the SERVER refuses a number that already has an account, whatever the app checked first
  await fails({ phone: '+8801711000001' }, 'phone_taken');
  srv.signup.limit = true;
  await fails({}, 'signup_limit');
  srv.signup.limit = false; srv.signup.on = false;
  await fails({}, 'signup_closed');
  srv.signup.on = true;
  const r = await su();
  assert.equal(r.trialDays, 21); assert.equal(r.shop.name, 'Rahim Store');
  let st = pc.be.appState();
  assert.equal(st.activated, true); assert.equal(st.ownerSetup, true);
  assert.equal(st.licence.state, 'active'); assert.equal(st.licence.daysLeft, 21); assert.equal(st.licence.plan, 'standard');
  assert.equal(st.account.phone, '+8801811222333'); assert.equal(st.account.ownerName, 'Rahim');
  assert.deepEqual(st.account.created, { trialDays: 21 });
  assert.ok(pc.db.kvGet('device.id') && pc.db.kvGet('device.token') && pc.db.kvGet('licence'));
  assert.ok(!JSON.stringify(pc.db.all('SELECT k, v FROM kv')).includes('abc123'), 'the password is not kept');
  const req = srv.requests.filter((x) => x.path === '/api/v1/signup').pop();
  assert.deepEqual(Object.keys(req.body).sort(), ['appVersion', 'deviceName', 'installId', 'ownerName', 'password', 'phone', 'shopName']);
  assert.equal(req.body.installId, installId); assert.equal(req.body.phone, '+8801811222333');
  assert.equal(req.headers.authorization, undefined);
  assert.equal(srv.shops.get('+8801811222333').phoneVerified, false);
  // the PIN step asks for the PIN only: the owner and the shop name come from sign-up
  await pc.call('auth.setupOwner', { pin: '4321' });
  st = pc.be.appState();
  assert.equal(st.ownerSetup, false); assert.equal(st.me.name, 'Rahim'); assert.equal(st.me.role, 'owner');
  assert.equal(st.account.created, null);
  assert.equal((await pc.call('svc.getSettings')).shop.name, 'Rahim Store');
  // a second account for the same number is refused by the server, from another device too
  await assert.rejects(make().call('activation.signup', { shopName: 'Copy', ownerName: 'X', phone: '8801811222333', password: 'abc123', deviceName: 'x' }), (e) => e.code === 'phone_taken');
  await srv.close();
});

test('log out of the account: the server is told, the login screen returns, records stay; then log in again', async () => {
  const { srv, shop, make } = await setup({ maxDevices: 1 });
  const pc = make();
  await login(pc);
  await assert.rejects(pc.call('account.logout'), (e) => e.code === 'forbidden'); // the owner must be signed in with the PIN
  await ownerIn(pc);
  await pc.call('svc.createCustomer', { name: 'Karim', consent: true });
  // no internet: stay logged in (otherwise the device would keep its place and the next login could be refused)
  srv.setOffline(true);
  await assert.rejects(pc.call('account.logout'), (e) => e.code === 'offline');
  assert.equal(pc.be.appState().activated, true);
  srv.setOffline(false);
  assert.equal(await pc.call('account.logout'), true);
  let st = pc.be.appState();
  assert.equal(st.activated, false); assert.equal(st.me, null); assert.equal(st.account.signedOut, 'user'); assert.equal(st.account.phone, PHONE);
  assert.equal(srv.devicesOf(shop).length, 0, 'the server freed the device');
  assert.equal(pc.db.get('SELECT COUNT(*) n FROM customers WHERE deleted = 0').n, 1);
  // number + password again -> the PIN that is already on the device (no new PIN)
  await login(pc);
  st = pc.be.appState();
  assert.equal(st.activated, true); assert.equal(st.ownerSetup, false); assert.equal(st.me, null);
  // an older server without /logout: the device still logs out here
  await pc.call('auth.login', { staffId: (await pc.call('auth.staff'))[0].id, pin: '1234' });
  srv.setNoLogout(true);
  assert.equal(await pc.call('account.logout'), true);
  assert.equal(pc.be.appState().activated, false);
  await srv.close();
});

test('one phone, one shop: another number is refused while this phone holds a shop\'s records', async () => {
  const { srv, make } = await setup();
  srv.addShop({ phone: '01711000009', password: 'other-1234', name: 'Other Shop', ownerName: 'Other' });
  const pc = make();
  // before any records exist the phone is free to log in as anyone
  await login(pc, { phone: '01711000009', password: 'other-1234' });
  srv.revokeAll(srv.shops.get('+8801711000009'));
  await pc.call('sync.now'); // removed: logged out, still no owner on this phone
  await login(pc);
  await ownerIn(pc);
  await pc.call('svc.createCustomer', { name: 'Karim', consent: true });
  await pc.call('account.logout');
  const sent = srv.requests.length;
  const other = (e) => { assert.equal(e.code, 'other_shop'); assert.match(e.message, /01711-000001/); return true; };
  await assert.rejects(login(pc, { phone: '01711000009', password: 'other-1234' }), other);
  await assert.rejects(pc.call('activation.checkPhone', { phone: '01811000000' }), other);
  await assert.rejects(pc.call('activation.signup', { shopName: 'New', ownerName: 'N', phone: '01811000000', password: 'abc123', deviceName: 'x' }), other);
  assert.equal(srv.requests.length, sent, 'nothing was sent to the server');
  assert.equal(pc.be.appState().activated, false);
  await login(pc); // the shop's own number still works, typed in any form
  assert.equal(pc.be.appState().activated, true);
  await srv.close();
});

test('passwords: spaces at the ends are dropped, as the server does', async () => {
  const { srv, make } = await setup();
  const pc = make();
  await pc.call('activation.signup', { shopName: 'S', ownerName: 'O', phone: '01811000001', password: '  abc123 ', deviceName: 'x' });
  assert.equal(srv.requests.filter((x) => x.path === '/api/v1/signup').pop().body.password, 'abc123');
  await assert.rejects(make().call('activation.signup', { shopName: 'S', ownerName: 'O', phone: '01811000002', password: ' abc12 ', deviceName: 'x' }), (e) => e.code === 'short_password');
  await login(make(), { password: ' start-1234 ' });
  assert.equal(srv.requests.filter((x) => x.path === '/api/v1/activate').pop().body.password, 'start-1234');
  await srv.close();
});

test('the licence signature is checked once per licence, and again when the stored licence changes', async () => {
  const { srv, shop, make } = await setup();
  const licence = require('../src/shared/licence');
  const real = licence.verify;
  let n = 0;
  licence.verify = (...a) => { n++; return real(...a); };
  try {
    const pc = make();
    await login(pc);
    n = 0;
    for (let i = 0; i < 50; i++) pc.be.appState();
    assert.ok(n <= 1, 'fifty status reads cost at most one signature check, not ' + n);
    shop.plan = 'pro';
    await pc.call('sync.now'); // a new licence from the server
    assert.equal(pc.be.appState().licence.plan, 'pro');
    const lic = pc.db.kvGet('licence');
    pc.db.kvSet('licence', { ...lic, payload: { ...lic.payload, validUntil: lic.payload.validUntil + 365 * DAY } }); // edited on the device
    assert.equal(pc.be.appState().licence.reason, 'invalid', 'a changed licence is checked again and refused');
    pc.db.kvSet('licence', lic);
    assert.equal(pc.be.appState().licence.state, 'active');
  } finally { licence.verify = real; }
  await srv.close();
});

test('account profile: owner reads and updates shop name, owner name, address, extra contact on the server', async () => {
  const { srv, make } = await setup();
  const pc = make();
  await login(pc);
  await ownerIn(pc);
  // read: starts from the account, address/extra empty
  let pr = await pc.call('account.profile');
  assert.equal(pr.editable, true);
  assert.equal(pr.phone, PHONE);
  assert.equal(pr.address, ''); assert.equal(pr.extraPhone, '');
  // update all four fields
  pr = await pc.call('account.saveProfile', { shopName: 'Karim Super Store', ownerName: 'Karim Uddin', address: '12 Market Road, Mirpur', extraPhone: '01511-222333' });
  assert.equal(pr.shopName, 'Karim Super Store');
  assert.equal(pr.ownerName, 'Karim Uddin');
  assert.equal(pr.address, '12 Market Road, Mirpur');
  assert.equal(pr.extraPhone, '01511-222333');
  // stored locally and reflected in app state
  const st = pc.be.appState();
  assert.equal(st.shop.name, 'Karim Super Store');
  assert.equal(st.account.ownerName, 'Karim Uddin');
  assert.equal(st.account.address, '12 Market Road, Mirpur');
  assert.equal(st.account.extraPhone, '01511-222333');
  assert.equal((await pc.call('svc.getSettings')).shop.name, 'Karim Super Store', 'receipts use the new shop name');
  // persisted on the server: a fresh login on another device sees them
  const other = make();
  await login(other);
  const st2 = other.be.appState();
  assert.equal(st2.shop.name, 'Karim Super Store');
  assert.equal(st2.account.address, '12 Market Road, Mirpur');
  assert.equal(st2.account.extraPhone, '01511-222333');
  // the request carries only the editable fields, with the device token
  const req = srv.requests.filter((r) => r.path === '/api/v1/profile').find((r) => r.body.shopName);
  assert.deepEqual(Object.keys(req.body).sort(), ['address', 'extraPhone', 'ownerName', 'shopName']);
  assert.match(req.headers.authorization, /^Bearer .+/);
  // empty shop name / owner name are refused before sending
  await assert.rejects(pc.call('account.saveProfile', { shopName: '  ' }), (e) => e.code === 'invalid');
  await assert.rejects(pc.call('account.saveProfile', { ownerName: '' }), (e) => e.code === 'invalid');
  await srv.close();
});

test('account profile: only the owner can change it; a server without the endpoint degrades gracefully', async () => {
  const { srv, make } = await setup();
  const pc = make();
  await login(pc);
  // not signed in with a PIN yet -> saving is refused
  await assert.rejects(pc.call('account.saveProfile', { address: 'x' }), (e) => e.code === 'forbidden');
  await ownerIn(pc);
  // a server that has no profile endpoint: read falls back to the account, marked not editable; saving reports not_supported
  srv.setNoProfile(true);
  const pr = await pc.call('account.profile');
  assert.equal(pr.editable, false);
  assert.equal(pr.shopName, 'Test Shop'); // still shows what we know
  assert.equal(pr.phone, PHONE);
  await assert.rejects(pc.call('account.saveProfile', { address: 'y' }), (e) => e.code === 'not_supported');
  srv.setNoProfile(false);
  // the login number, plan and subscription are never changed through this call
  const before = pc.be.appState();
  await pc.call('account.saveProfile', { shopName: 'Renamed' });
  const after = pc.be.appState();
  assert.equal(after.account.phone, before.account.phone);
  assert.equal(after.licence.plan, before.licence.plan);
  await srv.close();
});

test('cash sale: a sale with no customer is paid in full, counted in the books and never becomes a customer or a due', async () => {
  const { srv, make } = await setup({ plan: 'standard' });
  const pc = make();
  await login(pc); await ownerIn(pc);
  const CASH = require('../src/shared/schema').CASH_SALE_ID;
  const shirin = (await pc.call('svc.createCustomer', { name: 'Shirin' })).id;
  const salt = (await pc.call('svc.saveProduct', { name: 'Salt 1kg', price: 4000, cost: 3000 })).id;
  await pc.call('svc.adjustStock', { productId: salt, qty: 10, note: 'count' });

  // whatever "paid" says, a cash sale is paid in full: nothing can go on an account that does not exist
  const a = await pc.call('svc.createSale', { customerId: CASH, items: [{ name: 'Salt 1kg', qty: 2, price: 4000 }], paid: 0, method: 'cash' });
  assert.deepEqual({ total: a.total, due: a.due, extra: a.extra, changeOwed: a.changeOwed }, { total: 8000, due: 0, extra: 0, changeOwed: 0 });
  const b = await pc.call('svc.createSale', { customerId: CASH, items: [{ name: 'Loose rice', qty: 1.5, price: 6000 }], paid: 50000 });
  assert.equal(b.total, 9000); assert.equal(b.due, 0); assert.equal(b.extra, 0, 'extra cash is change handed back, not kept on an account');

  // no customer appears, nobody owes anything
  const custs = await pc.call('svc.listCustomers');
  assert.deepEqual(custs.map((c) => [c.name, c.due]), [['Shirin', 0]]);
  assert.equal(pc.db.get('SELECT COUNT(*) n FROM customers').n, 1);

  // the money and the stock are in the books
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const rep = await pc.call('svc.report', { from: d0.getTime(), to: d0.getTime() + 86400000 });
  assert.equal(rep.totals.billed, 17000); assert.equal(rep.totals.credit, 0);
  assert.ok(rep.transactions.every((x) => x.customer === 'Cash sale'));
  assert.equal((await pc.call('svc.daySummary', { from: d0.getTime(), to: d0.getTime() + 86400000 })).received, 17000);
  assert.equal((await pc.call('svc.stockLevels'))[salt], 8);

  // the list of cash sales, the receipt, and cancelling a wrong one
  let cs = await pc.call('svc.cashSales', { from: d0.getTime() });
  assert.equal(cs.count, 2); assert.equal(cs.total, 17000);
  assert.deepEqual(cs.list.map((x) => x.id).sort(), [a.id, b.id].sort());
  const rc = await pc.call('svc.getEntry', { id: a.id });
  assert.equal(rc.cash, true); assert.equal(rc.customer, null); assert.equal(rc.dueNow, 0);
  await pc.call('svc.voidEntry', { entryId: a.id, reason: 'wrong item' });
  cs = await pc.call('svc.cashSales', { from: d0.getTime() });
  assert.equal(cs.count, 1); assert.equal(cs.total, 9000);
  assert.equal(cs.list.find((x) => x.id === a.id).voided, true);
  assert.equal((await pc.call('svc.stockLevels'))[salt], 10, 'cancelling puts the goods back');

  // nothing else can be hung on "no customer"
  await assert.rejects(pc.call('svc.createPayment', { customerId: CASH, amount: 1000 }), /not found/i);
  await assert.rejects(pc.call('svc.adjustDue', { customerId: CASH, amount: 1000, note: 'x' }), /not found/i);
  await assert.rejects(pc.call('svc.getCustomer', { id: CASH }), /not found/i);
  // a real customer still sells on baki as before
  const c = await pc.call('svc.createSale', { customerId: shirin, items: [{ name: 'Salt 1kg', qty: 1, price: 4000 }], paid: 1000 });
  assert.equal(c.due, 3000);
  await srv.close();
});
