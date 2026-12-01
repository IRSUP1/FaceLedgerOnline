#!/usr/bin/env node
/*
 * End-to-end test of FaceLedger Online: the real page in Chrome against a stand-in licence server.
 *
 *  login screen (email + hidden password with a show button, "forgot password" note) ->
 *  wrong password / locked account / suspended shop / device limit show the server's message ->
 *  log in, create the owner -> a basic-plan shop cannot open standard or pro features ->
 *  customer + sale, then a network log proves no shop data left the page ->
 *  expiry: active -> grace warning -> read-only -> active again after renewal ->
 *  change password -> removed device is logged out at the next check-in, logs in again, data kept ->
 *  (as the Android app) update check: no update, a higher build is offered and handed to the installer.
 *
 *   FL_ONLINE_TEST_CONFIG is written by this test; run:  node test/online.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { startMockServer, DAY } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-online-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (cond, m) => { if (!cond) throw new Error('FAILED: ' + m); ok(m); };

async function main() {
  const srv = await startMockServer();
  const shop = srv.addShop({ email: 'karim@shop.test', password: 'start-1234', name: 'Karim Store', plan: 'basic', days: 20, maxDevices: 5 });
  const other = srv.addShop({ email: 'full@shop.test', password: 'full-12345', name: 'Full Shop', maxDevices: 0 });
  const susp = srv.addShop({ email: 'susp@shop.test', password: 'susp-12345', name: 'Suspended Shop' });
  susp.suspended = true;

  step('build the page against the stand-in server');
  const cfg = path.join(TMP, 'config.json');
  fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'FaceLedgerOnline.htm');
  fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP);
  const html = fs.readFileSync(APP, 'utf8');
  must(!/api\.github\.com|script\.google/.test(html), 'the page has no GitHub or Google address in it');
  must(/<title>FaceLedger Online<\/title>/.test(html), 'the page is called FaceLedger Online');

  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const profile = async (init) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
    if (init) await ctx.addInitScript(init);
    const p = await ctx.newPage();
    const errs = [], net = [];
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text()); });
    p.on('request', (r) => { if (!/^(file|data|blob|about):/.test(r.url())) net.push({ url: r.url(), method: r.method(), body: r.postData() || '' }); });
    p.on('dialog', (d) => d.accept());
    await p.goto('file://' + APP);
    return { ctx, p, errs, net };
  };
  const A = await profile();
  const p = A.p;
  const banners = () => p.textContent('#banners');
  const syncNow = async () => p.evaluate(() => window.fl.call('sync.now'));
  const state = () => p.evaluate(() => window.fl.call('app.state'));

  step('login screen');
  await p.waitForSelector('#actForm input[name=email]', { timeout: 60000 });
  await p.click('[data-lang=en]');
  await p.waitForSelector('text=Use the email and password from your FaceLedger provider.');
  must(await p.getAttribute('#actForm input[name=password]', 'type') === 'password', 'the password box is hidden');
  must(!(await p.$('#actForm input[name=code]')) && !(await p.$('#actForm input[name=key]')), 'no shop code / activation key boxes');
  await p.fill('#actForm input[name=password]', 'peek');
  await p.click('#olShow');
  must(await p.getAttribute('#actForm input[name=password]', 'type') === 'text' && (await p.textContent('#olShow')) === 'Hide', 'Show reveals the password');
  await p.click('#olShow');
  must(await p.getAttribute('#actForm input[name=password]', 'type') === 'password', 'Hide hides it again');
  must(/Forgot password\? Contact your FaceLedger provider/.test(await p.textContent('#actForm')), '"Forgot password? Contact your FaceLedger provider" note is shown');
  await p.screenshot({ path: path.join(OUT, 'online-01-login.png') });

  const tryLogin = async (email, password) => {
    await p.fill('#actForm input[name=email]', email);
    await p.fill('#actForm input[name=password]', password);
    await p.click('#actForm button.primary');
    await p.waitForFunction(() => !document.querySelector('#actForm') || (document.querySelector('#actErr').textContent && !document.querySelector('#actForm button.primary').disabled), null, { timeout: 15000 });
    return (await p.$('#actErr')) ? p.textContent('#actErr') : '';
  };
  step('login errors show the server\'s message');
  must(/Enter your email and password/.test(await tryLogin('', '')), 'empty boxes: asked for both');
  must((await tryLogin('karim@shop.test', 'wrong')) === 'Email or password is wrong.', 'wrong password: "Email or password is wrong."');
  await p.screenshot({ path: path.join(OUT, 'online-02-wrong-password.png') });
  must((await tryLogin('susp@shop.test', 'susp-12345')) === 'This account is suspended. Contact your FaceLedger provider.', 'suspended shop: the server\'s message');
  must(/^Device limit reached \(0\)\. Ask your provider/.test(await tryLogin('full@shop.test', 'full-12345')), 'device limit: the server\'s message');
  for (let i = 0; i < 9; i++) await tryLogin('karim@shop.test', 'wrong' + i);
  must((await tryLogin('karim@shop.test', 'start-1234')) === 'Too many wrong passwords. Try again in 15 minutes.', 'locked after 10 wrong tries, even with the right password');
  shop.failUntil = 0; // 15 minutes later
  srv.setOffline(true);
  must(/Cannot reach the FaceLedger server/.test(await tryLogin('karim@shop.test', 'start-1234')), 'no internet: a clear message');
  srv.setOffline(false);
  must(!(await state()).activated, 'still on the login screen');

  step('log in and create the owner');
  await tryLogin('karim@shop.test', 'start-1234');
  await p.waitForSelector('#setupForm', { timeout: 30000 });
  must(await p.inputValue('#setupForm input[name=shop]') === 'Karim Store', 'the shop name from the account is filled in');
  await p.fill('input[name=name]', 'Owner'); await p.fill('input[name=pin]', '1234'); await p.fill('input[name=pin2]', '1234');
  await p.click('#setupForm button.primary');
  await p.waitForSelector('#camGrid', { timeout: 30000 });
  const stored = await p.evaluate(async () => JSON.stringify(await window.fl.call('app.state')));
  must(!stored.includes('start-1234'), 'the password is not in the app state');
  must(/Subscription: 20 days left/.test(await p.getAttribute('#syncPill', 'title')), 'the pill shows the subscription days from the server licence');

  step('a basic-plan shop cannot open standard or pro features');
  await p.click('#nav [data-tab=settings]');
  await p.waitForSelector('[data-st=about]');
  const tabs = () => p.$$eval('[data-st]', (els) => els.map((e) => e.dataset.st));
  let tl = await tabs();
  must(!tl.includes('products') && !tl.includes('suppliers'), 'basic: Products and Suppliers (inventory) are not offered');
  must(/Basic/.test(await p.textContent('#v-settings')), 'About shows the Basic plan');
  must(/karim@shop\.test/.test(await p.textContent('#v-settings')), 'About shows the account email');
  await p.screenshot({ path: path.join(OUT, 'online-03-about-basic.png') });
  must((await state()).licence.features.inventory === undefined && (await state()).licence.features.analytics === undefined, 'licence status carries the plan\'s features');
  shop.plan = 'standard';
  await p.click('#syncNow');
  await p.waitForFunction(() => [...document.querySelectorAll('[data-st]')].some((e) => e.dataset.st === 'products'), null, { timeout: 10000 });
  must(!(await state()).licence.features.analytics, 'standard: inventory opens, analytics stays locked');
  shop.plan = 'pro';
  await syncNow();
  must((await state()).licence.features.analytics === true && (await state()).licence.features.multiCam === true, 'pro: everything is unlocked');
  shop.plan = 'basic';
  await syncNow();
  await p.click('#nav [data-tab=counter]'); await p.click('#nav [data-tab=settings]');
  tl = await tabs();
  must(!tl.includes('products'), 'back on basic at the next check-in: inventory is locked again');

  step('customer and sale, then the network log');
  await p.click('#nav [data-tab=customers]');
  await p.click('#addCust');
  await p.fill('dialog input[name=name]', 'Rahim Secretcustomer');
  await p.fill('dialog input[name=phone]', '01712-345678');
  await p.click('dialog button.primary');
  await p.waitForSelector('#custList .row:has-text("Rahim")');
  await p.click('#custList .row');
  await p.waitForSelector('#detail-customers h2:has-text("Rahim")');
  await p.click('#detail-customers [data-act=sale]');
  await p.fill('#rows .it:nth-child(1) .nm', 'Secretrice');
  await p.fill('#rows .it:nth-child(1) .qt', '2');
  await p.fill('#rows .it:nth-child(1) .pr', '100');
  await p.fill('dialog input[name=paid]', '50');
  await p.click('dialog button.primary');
  await p.waitForFunction(() => document.querySelector('#detail-customers .due-box strong')?.textContent.includes('150'), null, { timeout: 8000 });
  ok('sale on credit recorded: due 150');
  await p.waitForTimeout(4500); // older builds uploaded 3 seconds after a change
  await syncNow();
  must((await state()).sync.pending === 0, 'nothing is waiting to upload');
  const hosts = [...new Set(A.net.map((r) => new URL(r.url).origin))];
  must(hosts.length === 1 && hosts[0] === srv.url, 'the page talked to the licence server only: ' + hosts.join(', '));
  const paths = [...new Set(srv.requests.map((r) => r.path))].sort();
  must(paths.join(' ') === '/api/v1/activate /api/v1/sync', 'only login and check-in were called: ' + paths.join(' '));
  const syncs = srv.requests.filter((r) => r.path === '/api/v1/sync');
  must(syncs.length > 0 && syncs.every((r) => Array.isArray(r.body.changes) && r.body.changes.length === 0), `all ${syncs.length} check-ins sent "changes": []`);
  const sent = srv.requests.map((r) => r.raw).join('\n') + A.net.map((r) => r.body).join('\n');
  must(!/Secretcustomer|Secretrice|01712|Rahim|Owner/.test(sent), 'no customer, phone, item or staff name left the page');
  must(!srv.requests.some((r) => /admin/.test(r.path)), 'the app never called /admin');
  fs.writeFileSync(path.join(OUT, 'online-network-log.json'), JSON.stringify(srv.requests.map((r) => ({ method: r.method, path: r.path, body: r.path.endsWith('/activate') ? { ...r.body, password: '***' } : r.body })), null, 1));

  step('expiry: active -> grace warning -> read-only -> active after renewal');
  await p.click('#nav [data-tab=counter]');
  shop.validUntil = Date.now() - 1 * DAY;
  await syncNow();
  await p.waitForFunction(() => /renew within 6 days/.test(document.querySelector('#banners').textContent), null, { timeout: 8000 });
  ok('grace: "Subscription: renew within 6 days"');
  must(/Subscription expired/.test(await p.getAttribute('#syncPill', 'title')), 'the pill says the subscription expired');
  await p.screenshot({ path: path.join(OUT, 'online-04-grace.png') });
  shop.validUntil = Date.now() - 8 * DAY;
  await syncNow();
  await p.waitForFunction(() => /Subscription expired — sales are paused/.test(document.querySelector('#banners').textContent), null, { timeout: 8000 });
  ok('read-only: "Subscription expired — sales are paused"');
  const blocked = await p.evaluate(async () => { const c = (await window.fl.call('svc.listCustomers'))[0]; try { await window.fl.call('svc.createSale', { customerId: c.id, items: [{ name: 'x', qty: 1, price: 100 }], paid: 0 }); return 'allowed'; } catch (e) { return e.code; } });
  must(blocked === 'licence', 'a new sale is refused while read-only');
  await p.click('#nav [data-tab=customers]'); await p.click('#custList .row');
  must(await p.isDisabled('#detail-customers [data-act=sale]'), 'the New sale button is disabled');
  await p.screenshot({ path: path.join(OUT, 'online-05-readonly.png') });
  shop.validUntil = Date.now() + 30 * DAY;
  await syncNow();
  await p.waitForFunction(() => !/Subscription/.test(document.querySelector('#banners').textContent), null, { timeout: 8000 });
  must((await state()).licence.state === 'active', 'renewed on the server: active again at the next check-in');
  shop.suspended = true;
  await syncNow();
  await p.waitForFunction(() => /Account suspended/.test(document.querySelector('#banners').textContent), null, { timeout: 8000 });
  ok('suspended on the server: "Account suspended — contact your provider", read-only');
  shop.suspended = false;
  await syncNow();

  step('change password (Settings > About)');
  await p.click('#nav [data-tab=settings]');
  await p.click('[data-st=about]');
  await p.click('#abPass');
  await p.waitForSelector('dialog input[name=cur]');
  must(await p.inputValue('dialog input[name=email]') === 'karim@shop.test', 'the email is filled in');
  must(await p.getAttribute('dialog input[name=next]', 'type') === 'password', 'the password boxes are hidden');
  const change = async (cur, next, next2) => {
    await p.fill('dialog input[name=cur]', cur); await p.fill('dialog input[name=next]', next); await p.fill('dialog input[name=next2]', next2 == null ? next : next2);
    await p.click('dialog button.primary');
    await p.waitForFunction(() => !document.querySelector('#dlg').open || document.querySelector('#dlg .err').textContent, null, { timeout: 10000 });
    return (await p.evaluate(() => document.querySelector('#dlg').open)) ? p.textContent('#dlg .err') : '';
  };
  must(/at least 8 characters/.test(await change('start-1234', 'short')), 'a new password under 8 characters is refused');
  must(/not the same/.test(await change('start-1234', 'brand-new-99', 'brand-new-98')), 'the two new passwords must match');
  must((await change('not-my-password', 'brand-new-99')) === 'Email or password is wrong.', 'wrong current password: the server\'s message');
  await p.screenshot({ path: path.join(OUT, 'online-06-change-password.png') });
  must((await change('start-1234', 'brand-new-99')) === '' && shop.password === 'brand-new-99', 'password changed on the server');
  must((await syncNow()).state === 'ok', 'the device stays logged in after the change');

  step('backup file (for the restore check below)');
  await p.click('[data-st=backup]');
  await p.waitForSelector('#bExp');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#bExp')]);
  must(/^FaceLedgerOnline-backup-.*\.db$/.test(dl.suggestedFilename()), 'the backup file is named ' + dl.suggestedFilename());
  const BACKUP = path.join(TMP, dl.suggestedFilename());
  await dl.saveAs(BACKUP);
  const tokenA = (srv.devicesOf(shop)[0] || {}).id;
  await p.click('[data-st=about]');

  step('a removed device is logged out at the next check-in');
  srv.revokeAll(shop);
  await p.click('#syncNow');
  await p.waitForSelector('#actForm input[name=email]', { timeout: 10000 });
  must(/removed from the shop account/.test(await p.textContent('#olNotice')), 'the login screen says the device was removed');
  must(await p.inputValue('#actForm input[name=email]') === 'karim@shop.test', 'the email is remembered, the password is not');
  await p.screenshot({ path: path.join(OUT, 'online-07-removed.png') });
  must((await tryLogin('karim@shop.test', 'start-1234')) === 'Email or password is wrong.', 'the old password no longer works');
  await tryLogin('karim@shop.test', 'brand-new-99');
  await p.waitForSelector('.pinpad', { timeout: 15000 });
  for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`);
  await p.waitForSelector('#camGrid', { timeout: 15000 });
  const custs = await p.evaluate(() => window.fl.call('svc.listCustomers'));
  must(custs.length === 1 && custs[0].name === 'Rahim Secretcustomer' && custs[0].due === 15000, 'after logging in again the records are all there');
  await A.ctx.close();
  must(A.errs.length === 0, 'no page errors: ' + JSON.stringify(A.errs.slice(0, 3)));

  step('restore that backup on another device: the login and licence stay this device\'s own');
  const C = await profile();
  const r = C.p;
  await r.waitForSelector('#actForm input[name=email]', { timeout: 60000 });
  await r.click('[data-lang=en]');
  await r.fill('#actForm input[name=email]', 'karim@shop.test'); await r.fill('#actForm input[name=password]', 'brand-new-99');
  await r.click('#actForm button.primary');
  await r.waitForSelector('#setupForm', { timeout: 30000 });
  await r.fill('input[name=name]', 'Temp'); await r.fill('input[name=pin]', '9999'); await r.fill('input[name=pin2]', '9999');
  await r.click('#setupForm button.primary');
  await r.waitForSelector('#camGrid', { timeout: 30000 });
  const devC = (await r.evaluate(() => window.fl.call('app.state'))).deviceId;
  await r.click('#nav [data-tab=settings]'); await r.click('[data-st=backup]');
  await r.waitForSelector('#bImp');
  const [fc] = await Promise.all([r.waitForEvent('filechooser'), r.click('#bImp')]);
  await Promise.all([r.waitForNavigation({ timeout: 30000 }), fc.setFiles(BACKUP)]);
  await r.waitForSelector('.pinpad', { timeout: 60000 }); // logged in already (this device's own token), the backup's owner PIN is asked
  for (const k of ['1', '2', '3', '4', 'ok']) await r.click(`.pinpad [data-k="${k}"]`);
  await r.waitForSelector('#camGrid', { timeout: 15000 });
  const stC = await r.evaluate(() => window.fl.call('app.state'));
  must(stC.activated && stC.deviceId === devC && stC.deviceId !== tokenA, 'still logged in as THIS device, not the one the backup came from');
  must(stC.licence.state === 'active', 'this device\'s licence is kept');
  const custC = await r.evaluate(() => window.fl.call('svc.listCustomers'));
  must(custC.length === 1 && custC[0].due === 15000, 'the customers and dues came back from the file');
  must((await r.evaluate(() => window.fl.call('sync.now'))).state === 'ok' && stC.sync.pending === 0, 'check-in works after the restore and nothing waits to upload');
  must(C.errs.length === 0, 'no page errors: ' + JSON.stringify(C.errs.slice(0, 3)));
  await C.ctx.close();

  step('update check, as the Android app (a stand-in for the phone)');
  srv.requests.length = 0;
  const B = await profile(() => {
    window.__native = undefined;
    window.__flCalls = [];
    window.Capacitor = {
      isNativePlatform: () => true, Plugins: { FLDevice: {} }, addListener: () => ({ remove() {} }),
      nativePromise: (plugin, method, args) => {
        window.__flCalls.push({ plugin, method, args });
        if (method === 'appBuild') return Promise.resolve({ build: 7, versionName: '1.5.0 · b007', canInstall: true });
        if (method === 'status') return Promise.resolve({ notifications: true, battery: true });
        return Promise.resolve({});
      },
    };
  });
  const q = B.p;
  await q.waitForSelector('#actForm input[name=email]', { timeout: 60000 });
  await q.click('[data-lang=en]');
  await q.fill('#actForm input[name=email]', 'karim@shop.test'); await q.fill('#actForm input[name=password]', 'brand-new-99');
  await q.click('#actForm button.primary');
  await q.waitForSelector('#setupForm', { timeout: 30000 });
  await q.fill('input[name=name]', 'Owner'); await q.fill('input[name=pin]', '1234'); await q.fill('input[name=pin2]', '1234');
  await q.click('#setupForm button.primary');
  await q.waitForFunction(() => window.__fl && window.__fl.S && window.__fl.S.screen === 'main', null, { timeout: 30000 });
  const updates = () => srv.requests.filter((r) => r.path === '/api/v1/update');
  await q.waitForFunction(() => +localStorage.getItem('fl.updateCheck') > 0, null, { timeout: 15000 });
  await q.waitForTimeout(800);
  must(updates().length === 1 && updates()[0].method === 'POST' && /^Bearer /.test(updates()[0].headers.authorization), 'one update check when the app opens, to the server, with the device token');
  must(!(await q.evaluate(() => !!window.__fl.S.newUpdate)), 'server says build 0: no update offered');
  await q.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await q.waitForTimeout(500);
  must(updates().length === 1, 'no second check within 6 hours');
  srv.setRelease({ build: 7, name: '1.5.0', notes: '', size: 1000 });
  await q.evaluate(() => { localStorage.setItem('fl.updateCheck', String(Date.now() - 7 * 3600000)); document.dispatchEvent(new Event('visibilitychange')); });
  await q.waitForFunction(() => +localStorage.getItem('fl.updateCheck') > Date.now() - 60000, null, { timeout: 10000 });
  await q.waitForTimeout(500);
  must(updates().length === 2 && !(await q.evaluate(() => !!window.__fl.S.newUpdate)), 'after 6 hours it asks again; the same build (7) is not offered');
  srv.setRelease({ build: 9, name: '1.5.1', notes: 'Fixes', size: 14500000 });
  await q.evaluate(() => { localStorage.setItem('fl.updateCheck', String(Date.now() - 7 * 3600000)); document.dispatchEvent(new Event('visibilitychange')); });
  await q.waitForSelector('#upGo', { timeout: 10000 });
  must(/14\.5 MB/.test(await q.textContent('#dlg')), 'a higher build (9 > 7) is offered, with its size');
  await q.screenshot({ path: path.join(OUT, 'online-08-update.png') });
  await q.click('#upGo');
  await q.waitForFunction(() => window.__flCalls.some((c) => c.method === 'installUpdate'), null, { timeout: 10000 });
  const inst = await q.evaluate(() => window.__flCalls.find((c) => c.method === 'installUpdate'));
  must(/^https:\/\/updates\.test\/dl\/9\/FaceLedger-b009\.apk\?e=\d+&s=/.test(inst.args.url), 'the server\'s download link is handed to the Android installer');
  const hostsB = [...new Set(B.net.map((r) => new URL(r.url).origin))];
  must(hostsB.length === 1 && hostsB[0] === srv.url, 'still only the licence server: no api.github.com');
  const errsB = B.errs.filter((e) => !/rec_not_supported/.test(e)); // the stand-in phone has no camera recorder
  must(errsB.length === 0, 'no page errors: ' + JSON.stringify(errsB.slice(0, 3)));
  await B.ctx.close();

  await browser.close();
  await srv.close();
  console.log('\nAll FaceLedger Online checks passed.');
}
main().catch((e) => { console.error('\n' + (e && e.stack || e)); process.exit(1); });
