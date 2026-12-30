#!/usr/bin/env node
/*
 * b135 — a lighter app. The page with a stand-in for Android (cameras, the face engine, the watch service, the backups).
 *  1. camera never used: nothing is watched, no face engine, no camera call                2. on, then off: everything stops within 1 s
 *  3. off while a Wi-Fi camera records: goes on until the recording ends                    4. a face added / corrected right after a fresh start
 *  5. (the emulator: mobile/scripts, FaceIdleTest)   6. an old "watching" state is put right at the first start
 *  7. backups after sales, one after the other; none when nothing changed; a sale survives the app being killed
 *  8. a calm start: nothing while typing, one thing at a time    9. the khata list scrolls without a hitch    10. the logo files
 *   node test/b135.js            ONLY=9 runs only that part
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-135-'));
const J = JSON.stringify, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const step = (m) => console.log(`\n▶ ${m}`), ok = (m) => console.log(`  ✓ ${m}`);
const bad = []; const is = (what, got, want = true) => { if (J(got) === J(want)) ok(what); else { bad.push(what); console.log(`  ✗ ${what}: ${J(got)}, want ${J(want)}`); } };
const ONLY = process.env.ONLY || '';

/** The phone, as the page sees it through Capacitor. What must outlive a reload is in localStorage (__phone). */
const PHONE = () => {
  const K = '__phone', kept = JSON.parse(localStorage.getItem(K) || 'null') || { rec: {}, service: false, files: 0 };
  const save = () => localStorage.setItem(K, JSON.stringify(kept));
  const listeners = {}, N = window.__ph = { calls: [], kept, save, engine: { loaded: false, loading: null, loads: 0 }, busy: [], over: 0 };
  const emit = (ev, d) => (listeners['FLCamera:' + ev] || []).forEach((cb) => cb(d));
  N.emit = emit;
  const wait = (ms, v) => new Promise((r) => setTimeout(() => r(v), ms));
  const heavy = async (name, ms, v) => { if (N.busy.length) N.over++; N.busy.push(name); await wait(ms); N.busy.splice(N.busy.indexOf(name), 1); return v; };
  const load = () => { const E = N.engine; if (E.loaded) return Promise.resolve(); if (!E.loading) E.loading = wait(900).then(() => { E.loaded = true; E.loads++; E.loading = null; }); return E.loading; };
  const code = () => Array.from({ length: 128 }, (_, i) => Math.round(Math.sin(i * 7.3) * 0.039 * 1e4) / 1e4);
  const face = { x: 200, y: 120, w: 220, h: 260, score: 0.95, lm: [260, 210, 360, 210, 310, 260, 270, 310, 350, 310], d: code() };
  const cloud = () => window.__flCloudMock;
  window.Capacitor = {
    isNativePlatform: () => true, Plugins: { FLCamera: {}, FLDevice: {} },
    addListener(p, ev, cb) { (listeners[p + ':' + ev] = listeners[p + ':' + ev] || []).push(cb); return { remove() {} }; },
    nativePromise(plugin, method, o) {
      N.calls.push({ plugin, method, o: { ...(o || {}), jpeg: undefined, base64: undefined }, hidden: document.hidden, at: Date.now() });
      if (plugin === 'FLCamera') {
        if (method === 'faceEngine') return load().then(() => ({ ready: true, engine: 'yunet+sface', loadMs: 900 }));
        if (method === 'faces') return load().then(() => ({ seq: o.seq || 0, width: 640, height: 480, faces: o.jpeg ? [face] : [], decodeMs: 1, detectMs: 1 }));
        if (method === 'faceCodes') return Promise.resolve({ codes: (o.faces || []).map(() => code()), featureMs: 1 });
        if (method === 'record') { if (o.on) { kept.rec[o.id] = Date.now(); save(); setTimeout(() => emit('recording', { id: o.id, on: true, width: 1920, height: 1080, fps: 25, since: kept.rec[o.id] }), 150); } else { delete kept.rec[o.id]; save(); setTimeout(() => emit('recording', { id: o.id, on: false, reason: 'stopped', ms: 4000 }), 80); } return Promise.resolve({}); }
        if (method === 'recordState') return Promise.resolve({ list: Object.entries(kept.rec).map(([id, since]) => ({ id, on: true, since })) });
        return Promise.resolve({});
      }
      if (method === 'keepRunning') { kept.service = !!o.on; save(); return Promise.resolve({}); }
      if (method === 'status') return Promise.resolve({ notifications: true, battery: true, reopen: false, running: kept.service, maker: 'samsung', sdk: 33 });
      if (method === 'vnStatus') return Promise.resolve({ state: 'idle' });
      if (method === 'backupPickFolder') return Promise.resolve({ uri: 'content://tree/x', name: 'FaceLedger' });
      if (method === 'backupFolderOk') return Promise.resolve({ ok: true });
      if (method === 'backupWrite') { kept.files++; save(); return heavy('file', 700, { size: atob(o.base64).length, name: o.name }); }
      if (method === 'cloudStage') return heavy('online', 500).then(() => (cloud() ? cloud().call(method, o) : {}));
      if (cloud() && /^(cloud|usage)/.test(method)) return cloud().call(method, o);
      return Promise.resolve({});
    },
  };
};

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'standard', days: 200, maxDevices: 5 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, J({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'ignore', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka', permissions: ['camera'], userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  await ctx.addInitScript({ path: path.join(__dirname, 'cloud-mock.js') });
  await ctx.addInitScript(() => { const call = window.__flCloudMock.call; window.__cloudCall = call; window.__flCloudMock.call = (m, o) => { if (m !== 'cloudStage') return call(m, o); return window.Capacitor.nativePromise('FLDevice', '_stage', o) && window.__stage(o, call); }; });
  await ctx.addInitScript(PHONE);
  await ctx.addInitScript(() => { window.__stage = async (o, call) => { const N = window.__ph; N.calls.push({ plugin: 'FLDevice', method: 'cloudStage', o: {}, at: Date.now() }); if (N.busy.length) N.over++; N.busy.push('online'); await new Promise((r) => setTimeout(r, 500)); N.busy.splice(N.busy.indexOf('online'), 1); return call('cloudStage', o); }; });
  let p = await ctx.newPage(); const errs = [];
  const watchErr = (q) => { q.on('pageerror', (e) => errs.push(e.message)); q.on('dialog', (d) => d.accept()); q.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text() + ' @' + J(m.location()).slice(-60) + ' ' + q.isClosed()); }); };
  watchErr(p);
  const f = (n, a) => p.evaluate(([x, y]) => window.fl.call(x, y || {}), [n, a]);
  const n = () => p.evaluate(() => window.__ph.calls.length);
  const calls = (from = 0, re = '.') => p.evaluate(([a, r]) => window.__ph.calls.slice(a).filter((c) => new RegExp(r).test(c.plugin + '.' + c.method)), [from, re]);
  const last = async (m) => { const c = (await calls(0, 'FLDevice\\.' + m + '$')).pop(); return c ? c.o : null; };
  const lookAt = 'FLCamera\\.(faces|faceCodes|faceEngine|start|snapshot|scan|recordState)$';
  const watching = () => p.evaluate(() => window.fl.watchInBackground());
  const within = async (what, fn, ms = 1000) => { const t0 = Date.now(); for (;;) { if (await fn()) { ok(`${what} (${Date.now() - t0} ms)`); return true; } if (Date.now() - t0 > ms + 100) { bad.push(what); console.log(`  ✗ ${what}: not within ${ms} ms`); return false; } await sleep(40); } };
  const unlock = async () => {
    await p.waitForFunction(() => document.querySelector('.pinpad') || document.querySelector('#homeReceive') || /কাউন্টারে কে আছেন/.test(document.body.innerText), null, { timeout: 60000 });
    if (!(await p.$('.pinpad')) && !(await p.$('#homeReceive'))) { await p.getByText('করিম', { exact: true }).first().click(); await p.waitForSelector('.pinpad'); }
    if (await p.$('.pinpad')) for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`);
    await p.waitForFunction(() => document.querySelector('#homeReceive') && !document.querySelector('.pinpad'), null, { timeout: 30000 });
  };
  const open = async () => { await p.goto('file://' + APP); await unlock(); };
  const tab = async (t) => { await p.evaluate((x) => { [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === x).click(); }, t); await sleep(400); };
  const hidden = (h) => p.evaluate((x) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => x }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (x ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, h);
  const PHCAM = { id: 'ph', name: 'ফোনের ক্যামেরা', kind: 'webcam', deviceId: '', facing: 'environment', enabled: true };
  const WIFI = { id: 'door', name: 'দরজা', kind: 'stream', url: 'rtsp://192.0.2.7:554/live', enabled: true };
  const shot = (name) => p.screenshot({ path: path.join(OUT, name + '.png') });
  const run = (k) => !ONLY || ONLY.split(',').includes(String(k));

  await p.goto('file://' + APP); await p.waitForSelector('.lang-card', { timeout: 60000 }); await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
  await f('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' }); await f('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: 'জয়তুন স্টোর' });
  await p.waitForSelector('#homeReceive', { timeout: 30000 }); await f('usage.set', { on: false });
  const cust = await f('svc.createCustomer', { name: 'রহিম', phone: '01712000001' });

  await open(); errs.splice(0, errs.length, ...errs.filter((e) => e !== 'Object')); // (b134 has it too: one "locked" answer when the page is loaded again right after the very first set-up)

  if (run(1)) {
    step('1 · the camera was never used: after a start and 60 s on Home');
    await open(); await sleep(60000);
    is('the watch service was never asked for', (await calls(0, 'keepRunning')).filter((c) => c.o.on), []);
    is('no face engine, no camera call', (await calls(0, lookAt)).map((c) => c.method), []);
    is('the screen may sleep', (await calls(0, 'keepScreen')).filter((c) => c.o.on), []);
    is('the scanner / reader download was asked for once', (await calls(0, 'prefetchModules')).length, 1);
    is('the recogniser is there, its engine is not loaded', await p.evaluate(() => [!!window.__fl.vision, window.__fl.vision.ready]), [true, false]);
  }

  if (run(2)) {
    step('2 · the camera on, then off');
    await open(); await f('local.set', { cameras: [PHCAM] }); await sleep(600);
    is('a camera is set up but switched off: not watched', [await watching(), (await calls(0, 'keepRunning')).filter((c) => c.o.on).length], [false, 0]);
    const on = async (why) => {
      const a = await n(); await p.click('#cdSwitch');
      await within(`${why}: watched`, async () => (await watching()) && (await calls(a, 'keepRunning')).some((c) => c.o.on && c.o.camera && !c.o.wifi));
      return a;
    };
    await on('switched on');
    await p.waitForFunction(() => /মুখ চেনার ব্যবস্থা চালু হচ্ছে/.test((document.querySelector('#visionMsg:not(.hidden)') || {}).textContent || ''), null, { timeout: 3000 }).then(() => ok('"loading" is shown while the engine is read'), () => { bad.push('loading text'); console.log('  ✗ no loading text'); });
    await shot('b135-1-loading');
    await p.waitForFunction(() => window.__ph.calls.filter((c) => c.method === 'faces').length > 2, null, { timeout: 15000 }); ok('faces are looked for');
    is('and the text is gone', await p.evaluate(() => document.querySelector('#visionMsg').classList.contains('hidden')));
    await within('the picture is on the screen: the screen stays on', async () => (await last('keepScreen') || {}).on === true, 3000);
    await tab('khata');
    await within('another tab: the screen may sleep', async () => (await last('keepScreen')).on === false);
    is('but it is still watched', [await watching(), (await last('keepRunning')).on], [true, true]);
    await tab('counter'); await within('back on Home: the screen stays on', async () => (await last('keepScreen')).on === true);
    await hidden(true); await sleep(2500);
    is('put away: still watched, by the app\'s own camera reader', [await watching(), (await calls(0, 'FLCamera\\.start')).some((c) => c.o.url === 'phone:back')], [true, true]);
    await hidden(false); await sleep(1200);
    const gone = async (why, act) => {
      const a = await n(); await act();
      await within(`${why}: the service is stopped`, async () => { const c = (await calls(a, 'keepRunning')).pop(); return !!c && c.o.on === false; });
      is(`${why}: not watched, the screen may sleep`, [await watching(), (await last('keepScreen')).on], [false, false]);
      await sleep(900); const b = await n(); await sleep(5000);
      is(`${why}: no camera or face call any more`, (await calls(b, lookAt)).map((c) => c.method), []);
      is(`${why}: the phone's camera is closed`, await p.evaluate(() => [...document.querySelectorAll('video')].filter((v) => v.srcObject && v.srcObject.active).length), 0);
    };
    await gone('switched off', () => p.click('#cdSwitch'));
    await shot('b135-2-off');
    { const a = await on('on again'); await p.waitForFunction((x) => window.__ph.calls.slice(x).filter((c) => c.method === 'faces').length > 2, a, { timeout: 15000 }); ok('on again: works'); }
    await gone('the camera removed', () => f('local.set', { cameras: [] }));
    await f('local.set', { cameras: [PHCAM] }); await within('added again (the switch is still on): watched', () => watching(), 3000); await sleep(1500);
    await gone('signed out', async () => { await f('auth.logout'); });
    await open(); await within('signed in: watched again (a saved "on" stays on)', () => watching(), 5000);
    await f('local.set', { background: { watch: false, notify: 'due', newFaces: false } }); await sleep(500);
    is('"keep watching" off: no service, the picture stays', [await watching(), (await last('keepRunning')).on, (await last('keepScreen')).on], [false, false, true]);
    await f('local.set', { background: { watch: true, notify: 'due', newFaces: false } });
    await sleep(500); await p.click('#cdSwitch'); await sleep(600);
  }

  if (run(3)) {
    step('3 · the camera off while a Wi-Fi camera records');
    await open(); await f('local.set', { cameras: [WIFI] }); await sleep(500);
    is('a Wi-Fi camera with the switch off is not read', (await calls(0, 'FLCamera\\.start')).length, 0);
    let a = await n(); await p.click('#cdSwitch');
    await within('switched on: read, with the Wi-Fi lock', async () => (await calls(a, 'FLCamera\\.start')).length === 1 && ((await calls(a, 'keepRunning')).pop() || { o: {} }).o.wifi === true);
    await p.click('#recBar .rec-btn'); await p.waitForSelector('#recBar .rec-btn.on .rec-time');
    a = await n(); await p.click('#cdSwitch'); await sleep(1500);
    is('switched off: the reader and the app go on for the recording', [(await calls(a, 'FLCamera\\.stop')).length, await watching(), (await last('keepRunning')).on, (await last('keepRunning')).wifi, (await last('keepScreen')).on], [0, true, true, true, true]);
    is('nobody is recognised meanwhile', (await calls(a, 'FLCamera\\.(faces|faceEngine)')).length, 0);
    await open(); await sleep(2500);
    is('the page loaded again: never stopped, still running', [(await calls(0, 'keepRunning')).filter((c) => !c.o.on).length, await watching(), (await calls(0, 'FLCamera\\.stop')).length], [0, true, 0]);
    await hidden(true); a = await n();
    await p.evaluate(() => { const N = window.__ph; N.kept.rec = {}; N.save(); N.emit('recording', { id: 'door', on: false, reason: 'rec_storage_low', ms: 9000 }); });
    await within('the recording ends (with the app put away): all of it stops', async () => { const c = (await calls(a, 'keepRunning')).pop(); return !!c && !c.o.on && (await calls(a, 'FLCamera\\.stop')).length === 1 && !(await watching()); });
    await hidden(false);
    await f('local.set', { cameras: [PHCAM, WIFI] }); await sleep(300); await p.click('#cdSwitch'); await sleep(1500);
    is('both cameras: camera and Wi-Fi', (({ on, camera, wifi }) => [on, camera, wifi])(await last('keepRunning')), [true, true, true]);
    await p.click('#cdSwitch'); await sleep(500); await f('local.set', { cameras: [PHCAM] });
  }

  if (run(6)) {
    step('6 · after the update: the camera is off, but the service of b134 is still running');
    await p.evaluate(() => { localStorage.setItem('fl.homeCam', 'off'); window.__ph.kept.service = true; window.__ph.save(); });
    await p.goto('file://' + APP); await p.waitForFunction(() => window.__ph.calls.some((c) => c.method === 'keepRunning'), null, { timeout: 60000 });
    is('the very first word to it is "stop" (still on the PIN screen)', [(await calls(0, 'keepRunning'))[0].o.on, await p.evaluate(() => window.__ph.kept.service)], [false, false]);
    await unlock();
  }

  if (run(4)) {
    step('4 · a face, right after a fresh start with the camera off');
    const jpg = path.join(TMP, 'face.jpg'); fs.writeFileSync(jpg, Buffer.from(await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d'); g.fillStyle = '#caa'; g.fillRect(0, 0, 640, 480); return c.toDataURL('image/jpeg').split(',')[1]; }), 'base64'));
    const pick = async (sel) => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click(sel)]); await fc.setFiles(jpg); };
    const toastNow = () => p.evaluate(() => (document.querySelector('#toasts') || {}).innerText || '');
    await open();
    is('the engine is not loaded yet', await p.evaluate(() => window.__ph.engine.loads), 0);
    await tab('khata'); await p.click('#kpNew'); await p.waitForSelector('#dlg[open] #knFace'); await sleep(400);
    await p.fill('#dlg input[name=name]', 'জসিম'); await p.click('#knFace'); await p.click('#knGo'); await p.waitForSelector('#dlg[open] #fromPhoto', { timeout: 8000 });
    await pick('#fromPhoto'); await sleep(250);
    is('it says that it is loading', /মুখ চেনার ব্যবস্থা চালু হচ্ছে/.test(await toastNow())); await shot('b135-3-face');
    await p.waitForFunction(() => ((document.querySelector('#enCount') || {}).textContent || '').trim() === '1', null, { timeout: 15000 }); ok('the face is read from the photo');
    await p.check('#dlg input[name=consent]'); await p.click('#dlg button.primary'); await p.waitForFunction(() => !document.querySelector('#dlg').open, null, { timeout: 10000 });
    is('the new customer is saved with the face', await p.evaluate(async () => { const c = (await window.fl.call('svc.listCustomers', {})).find((x) => x.name === 'জসিম'); return (await window.fl.call('svc.faces', {})).filter((x) => c && x.id === c.id).map((x) => x.sface.length); }), [1]);
    is('read once', await p.evaluate(() => window.__ph.engine.loads), 1);
    // "not this person" uses what the camera saw; the engine is not needed for it, and nothing waits
    await open(); const c2 = await f('svc.createCustomer', { name: 'সালমা', phone: '01712000002', consent: true, descriptors: [], sface: [Array.from({ length: 128 }, (_, i) => Math.sin(i * 1.7) * 0.039)] }); await sleep(300);
    const r = await p.evaluate(async ([a, b]) => { const code = Array.from({ length: 128 }, (_, i) => Math.cos(i * 3.1) * 0.039); return window.fl.call('svc.correctRecognition', { wrongId: a, rightId: b, visitId: null, learned: null, code, kind: window.__fl.vision ? window.__fl.vision.kind : 'sface' }); }, [cust.id, c2.id]);
    is('a wrong name is corrected and the right one taught', [!!r.taught, await p.evaluate(async (id) => (await window.fl.call('svc.faces', {})).filter((x) => x.id === id).map((x) => x.sface.length), c2.id), await p.evaluate(() => window.__ph.engine.loads)], [true, [2], 0]);
    const many = await p.evaluate(async () => { const v = window.__fl.vision; await Promise.all([v.need(), v.need(), v.need()]); return [v.ready, window.__ph.calls.filter((c) => c.method === 'faceEngine').length, window.__ph.engine.loads]; });
    is('asked for by three at once: loaded once', many, [true, 1, 1]);
    // after a long rest the app has given the memory back: it is read again, and says so
    const again = await p.evaluate(async () => { const v = window.__fl.vision, real = Date.now; Date.now = () => real() + 200000; const a = v.awake; window.__ph.engine.loaded = false; const w = v.need(), saying = document.querySelector('#visionMsg').textContent; await w; Date.now = real; return [a, /চালু হচ্ছে/.test(saying), v.ready, window.__ph.engine.loads]; });
    is('after a long rest: read again, with the text', again, [false, true, true, 2]);
    await open();
    is('nobody waits for an old face to be moved: the engine is not loaded for it', await p.evaluate(async () => { await new Promise((r) => setTimeout(r, 12000)); return [window.__flCalm.some((c) => c[0] === 'faces'), window.__ph.engine.loads]; }), [true, 0]);
  }

  if (run(7)) {
    step('7 · backups after sales');
    await open(); await f('backup.auto.choose'); await f('cloud.status'); await f('cloud.setPassword', { password: 'khata-2026', remember: true });
    await sleep(500);
    const files = () => p.evaluate(() => window.__ph.calls.filter((c) => c.method === 'backupWrite').length), staged = () => p.evaluate(() => window.__ph.calls.filter((c) => c.method === 'cloudStage').length);
    const base = [await files(), await staged()];
    await f('svc.createSale', { customerId: cust.id, amount: 25000, paid: 0 });
    await hidden(true); await sleep(4500);
    is('put away after a sale: the phone\'s file, then the online copy, once each', [await files() - base[0], await staged() - base[1]], [1, 1]);
    is('never both at once', await p.evaluate(() => window.__ph.over), 0);
    const order = await p.evaluate(() => window.__ph.calls.filter((c) => /backupWrite|cloudStage/.test(c.method)).slice(-2).map((c) => c.method)); is('in that order', order, ['backupWrite', 'cloudStage']);
    await hidden(false); await sleep(300); await hidden(true); await sleep(2500); await hidden(false);
    is('put away again, nothing changed: no copy', [await files() - base[0], await staged() - base[1]], [1, 1]);
    await open();
    await p.waitForFunction(() => ['backup', 'cloud'].every((k) => window.__flCalm.some((c) => c[0] === k)), null, { timeout: 60000 }); await sleep(1500);
    is('opened again, nothing changed: looked at, no copy made', [await files(), await staged()], [0, 0]);
    // a sale, and the app is killed before anything else happens
    await p.evaluate((id) => window.fl.call('svc.createSale', { customerId: id, amount: 7700, paid: 0 }), cust.id);
    const pg = p; await pg.close({ runBeforeUnload: false }); await sleep(1500); p = await ctx.newPage(); watchErr(p); // (the pause: the stand-in's own localStorage has to reach the disk)
    await open();
    is('the sale is there after the app was killed', await p.evaluate(async (id) => (await window.fl.call('svc.listCustomers', {})).find((c) => c.id === id).due, cust.id), 32700);
    await p.waitForFunction(() => window.__ph.calls.some((c) => c.method === 'cloudStage'), null, { timeout: 40000 }).catch(async () => console.log('    ' + J(await p.evaluate(() => [window.__flCalm, window.__ph.calls.map((c) => c.method).slice(-20)]))));
    is('and the copies that were missed are made at the next start', [await files(), await staged(), await p.evaluate(() => window.__ph.over)], [1, 1, 0]);
  }

  if (run(8)) {
    step('8 · a calm start');
    await open(); await p.evaluate((id) => { window.__typing = setInterval(() => document.dispatchEvent(new Event('input', { bubbles: true })), 700); }, 0);
    await sleep(15000);
    is('while someone types: nothing is started', await p.evaluate(() => window.__flCalm.map((c) => c[0])), []);
    await p.evaluate(() => { clearInterval(window.__typing); window.__typed = Date.now(); });
    await p.waitForFunction(() => ['update', 'backup', 'cloud', 'usage', 'modules'].every((k) => window.__flCalm.some((c) => c[0] === k)), null, { timeout: 60000 }).catch(async () => console.log('    ' + J(await p.evaluate(() => window.__flCalm))));
    const L = await p.evaluate(() => ({ l: window.__flCalm, t: window.__typed }));
    is('then, after a pause of 4 s', L.l[0][1] - L.t >= 3900);
    is('one at a time, never together', L.l.every((c, i) => !i || c[1] >= L.l[i - 1][1] + L.l[i - 1][2]));
    is('after one that did real work: 5 s of rest', L.l.every((c, i) => !i || L.l[i - 1][2] <= 60 || c[1] >= L.l[i - 1][1] + L.l[i - 1][2] + 4900));
    is('each once', L.l.length, new Set(L.l.map((c) => c[0])).size);
    console.log('    ' + L.l.map((c) => `${c[0]} +${((c[1] - L.t) / 1000).toFixed(1)} s (${c[2]} ms)`).join(' · '));
  }

  if (run(10)) {
    step('10 · the logo files');
    const P = await p.evaluate(async () => { const r = {}; for (const l of ['bn', 'en']) for (const th of ['light', 'dark']) { const u = await window.FLAssets.blobUrl(`brand/lockup_${l}_${th}.webp`, 'image/webp'); const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext('2d').drawImage(i, 0, 0); r[`${l}_${th}`] = c.toDataURL('image/png'); } return r; });
    const same = await p.evaluate(async ([A, B]) => { const px = async (s) => { const i = new Image(); i.src = s; await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; }; const o = {}; for (const k of Object.keys(A)) { const a = await px(A[k]), b = await px(B[k]); o[k] = a.length === b.length && a.every((v, i) => v === b[i]); } return o; },
      [P, Object.fromEntries(Object.keys(P).map((k) => [k, 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '..', '..', 'brand', 'png', `lockup_${k}.png`)).toString('base64')]))]);
    is('every point of every picture is the same as in the PNG', same, { bn_light: true, bn_dark: true, en_light: true, en_dark: true });
  }
  is('no error in the app', errs, []);
  await browser.close(); await srv.close();

  if (run(9)) {
    step('9 · the khata list with 300 customers, CPU slowed 4×');
    const s = await require('./perf-seed').openShop(); const cdp = await s.ctx.newCDPSession(s.p); const max = [];
    for (let i = 0; i < 5; i++) {
      if (i) { await s.p.reload(); await s.unlock(); }
      await sleep(5000); await s.toTab('khata'); await s.p.waitForSelector('#khList .kp-row'); await sleep(2500);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const r = await s.p.evaluate(async () => {
        const v = document.querySelector('#v-khata'); let last = performance.now(), want = v.scrollTop, m = 0, jumps = 0, still = 0; const t0 = last;
        await new Promise((res) => { const fr = () => { const t = performance.now(); m = Math.max(m, t - last); last = t; if (Math.abs(v.scrollTop - want) > 2) jumps++; const before = v.scrollTop; v.scrollTop += 60; want = v.scrollTop; still = want === before ? still + 1 : 0; if (still > 8 || t - t0 > 20000) return res(); requestAnimationFrame(fr); }; requestAnimationFrame(fr); });
        return { max: Math.round(m), jumps, rows: document.querySelectorAll('#khList .kp-row').length };
      });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); max.push(r.max);
      is(`run ${i + 1}: all 300 rows came, no jump (longest frame ${r.max} ms)`, [r.rows, r.jumps], [300, 0]);
      if (!i) { await sleep(2500); is('the month\'s report is there once the scrolling stopped', await s.p.evaluate(() => !!document.querySelector('#khTail') && document.querySelector('#khTail').children.length > 0)); }
    }
    max.sort((a, b) => a - b); is(`no frame over 80 ms (${max.join(', ')} ms; the middle one of 5 counts: now and then the browser tidies its memory in one of them)`, max[2] <= 80);
    await s.close();
  }
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(bad.length ? `\nFAILED ${bad.length}: ${bad.join(' · ')}` : '\nAll b135 checks passed.');
  process.exit(bad.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
