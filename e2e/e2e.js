'use strict';
const { execSync } = require('child_process'); const fs = require('fs');
const PKG = 'com.faceledger.online', J = JSON.stringify, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (c) => { try { return execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 5e7 }).trim(); } catch (e) { return 'ERR ' + String(e.stderr || e.message).slice(0, 300); } };
const bad = []; const is = (what, got, want = true) => { if (J(got) === J(want)) console.log('  ✓ ' + what); else { bad.push(what); console.log(`::error::${what}: ${J(got)}, want ${J(want)}`); } };
const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
(async () => {
  let t0 = 0, cold = 0;
  // the page is reached with one short DevTools call at a time: while DevTools is connected, Chromium itself keeps the screen on
  const target = async () => { const pid = sh('adb shell pidof ' + PKG).split(' ')[0]; sh(`adb forward tcp:9333 localabstract:webview_devtools_remote_${pid}`); const l = await (await fetch('http://127.0.0.1:9333/json')).json(); return l.find((x) => x.type === 'page' && /localhost/.test(x.url)).webSocketDebuggerUrl.replace(/\/\/[^/]*\//, '//127.0.0.1:9333/'); };
  const cdp = (url, expr) => new Promise((ok, no) => { const w = new WebSocket(url), t = setTimeout(() => { w.close(); no(new Error('no answer to ' + expr.slice(0, 90))); }, 60000); w.onopen = () => w.send(J({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true } })); w.onerror = (e) => { clearTimeout(t); no(new Error('ws ' + (e.message || e.type))); };
    w.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id !== 1) return; clearTimeout(t); w.close(); if (d.error || d.result.exceptionDetails) no(new Error(J(d.error || d.result.exceptionDetails).slice(0, 400))); else ok(d.result.result.value); }; });
  const ev = async (fn, a) => cdp(await target(), `(${fn})(${a === undefined ? '' : J(a)})`);
  const until = async (fn, a, ms = 120000) => { const t = Date.now(); for (;;) { try { if (await ev(fn, a)) return; } catch (e) { if (Date.now() - t > ms) throw e; } if (Date.now() - t > ms) throw new Error('not within ' + ms + ' ms: ' + String(fn).slice(0, 120)); await sleep(400); } };
  const has = (q) => ev((x) => !!document.querySelector(x), q), click = (q) => ev((x) => { const e = document.querySelector(x); if (!e) throw new Error('no ' + x); e.click(); }, q);
  const page = { evaluate: ev, $: has, click, waitForSelector: (q) => until((x) => !!document.querySelector(x), q) };
  const shot = (n) => { try { fs.writeFileSync(n + '.png', execSync('adb exec-out screencap -p', { maxBuffer: 5e7 })); } catch (e) { /* */ } };
  const launch = async () => { t0 = Number(sh('adb shell date +%s%3N')); cold = Number((/TotalTime: (\d+)/.exec(sh(`adb shell am start -W -n ${PKG}/com.faceledger.app.MainActivity`)) || [])[1]); await sleep(3000); await until(() => !!document.body); };
  const call = (n, a) => ev(async ([x, y]) => { try { return await window.fl.call(x, y || {}); } catch (e) { return { ERR: String(e && (e.code || e.message)) }; } }, [n, a]);
  const tour = async () => { await page.evaluate(() => { const b = document.querySelector('#tourSkip'); if (b) b.click(); }); };
  const pin = () => until(() => !!document.querySelector('.pinpad'));
  const unlock = async () => {
    await until(() => !!(document.querySelector('.pinpad') || document.querySelector('#homeReceive') || /কাউন্টারে কে আছেন/.test(document.body.innerText)));
    if (!(await has('.pinpad')) && !(await has('#homeReceive'))) await ev(() => { [...document.querySelectorAll('button, [role=button]')].find((b) => /করিম/.test(b.textContent)).click(); });
    await sleep(500); await tour(); if (await page.$('.pinpad')) for (const k of ['1', '2', '3', '4', 'ok']) await page.click(`.pinpad [data-k="${k}"]`);
    await page.waitForSelector('#homeReceive', { timeout: 60000 }); await sleep(800); await tour();
  };
  const setup = async () => {
    await page.waitForSelector('.lang-card', { timeout: 120000 }); await page.click('.lang-card[data-pick="bn"]'); await page.click('#langGo'); await sleep(800);
    const r = await call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'Emulator' }); if (r.ERR) throw new Error('login ' + J(r));
    await call('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: 'জয়তুন স্টোর' }); await call('usage.set', { on: false });
    const c = await call('svc.createCustomer', { name: 'রহিম স্টোর', phone: '01712000001' }); await call('svc.createSale', { customerId: c.id, amount: 25000, paid: 5000 });
    await call('local.set', { cameras: [{ id: 'ph', name: 'ফোনের ক্যামেরা', kind: 'webcam', deviceId: '', facing: 'environment', enabled: true }] });
    await sleep(3000); await tour(); await sleep(5000); return c;
  };
  const services = () => (sh(`adb shell dumpsys activity services ${PKG}`).match(/ServiceRecord\{[^}]*FLWatchService/g) || []).length;
  const cpuLock = () => (sh('adb shell dumpsys power').split('\n').filter((l) => /_WAKE_LOCK\s+'faceledger/.test(l))).length;
  const wifiLock = () => (sh('adb shell dumpsys wifi').split('\n').filter((l) => /WifiLock\{faceledger/.test(l))).length;
  const keepOn = () => { const l = sh('adb shell dumpsys window windows').split('\n'), i = l.findIndex((x) => /Window #\d+ Window\{/.test(x) && x.includes(PKG + '/')), a = i < 0 ? '' : l.slice(i, i + 14).find((x) => /mAttrs=/.test(x)) || ''; const j = l.slice(i + 1, i + 14).filter((x) => /KEEP_SCREEN_ON/.test(x)); if (!keepOn.said) { keepOn.said = true; console.log('  (window: ' + l.slice(i, i + 12).join(' ').replace(/\s+/g, ' ').slice(0, 900) + ' … hold ' + sh('adb shell dumpsys window | grep -iE "mHoldScreen"') + ' … power ' + sh('adb shell dumpsys power | grep -E "_WAKE_LOCK"') + ')'); } return i >= 0 && j.length > 0; };
  const watch = () => ({ service: services(), cpuLock: cpuLock(), wifiLock: wifiLock(), screenOn: keepOn() });
  const free = async () => { await sleep(2500); return watch(); };
  const mem = () => { const m = sh(`adb shell dumpsys meminfo ${PKG}`), g = (re) => Math.round(Number((re.exec(m) || [])[1] || 0) / 1024); return { total: g(/TOTAL PSS:\s+(\d+)/) || g(/^\s*TOTAL\s+(\d+)/m), native: g(/Native Heap:\s+(\d+)/) || g(/^\s*Native Heap\s+(\d+)/m), java: g(/Java Heap:\s+(\d+)/) }; };
  const homeCam = async (on) => { await page.evaluate((x) => { const s = document.querySelector('#cdSwitch'); if ((s.getAttribute('aria-pressed') === 'true') !== x) s.click(); }, on); };
  const cust = {};

  sh('adb reverse tcp:8788 tcp:8788'); sh('adb shell settings put system screen_off_timeout 1800000'); sh('adb shell settings put global stay_on_while_plugged_in 0');
  const T = {};
  for (const b of ['134', '135']) {
    console.log(`▶ b${b}: a fresh phone, a camera set up but switched off`); sh(`adb uninstall ${PKG}`); console.log(sh(`adb install -r b${b}.apk`));
    for (const x of ['CAMERA', 'POST_NOTIFICATIONS']) sh(`adb shell pm grant ${PKG} android.permission.${x}`);
    await launch(); cust[b] = await setup(); sh(`adb shell am force-stop ${PKG}`); await sleep(3000);
    const R = T[b] = { cold: [], pin: [], mem30: [], native30: [], cpu: [] };
    for (let i = 0; i < Number(process.env.ROUNDS || 5); i++) {
      await launch(); await pin(); const at = await page.evaluate(() => window.__at.pin); R.cold.push(cold); R.pin.push(at - t0);
      await unlock(); await sleep(30000); const m = mem(); R.mem30.push(m.total); R.native30.push(m.native);
      const tk = sh(`adb shell cat /proc/$(adb shell pidof ${PKG})/stat`).split(' '); R.cpu.push((Number(tk[13]) + Number(tk[14])) * 10); // (ms of processor time since the start)
      if (!i) { shot('home-' + b); R.w = await free(); console.log('  ' + J({ first: m, ...R.w })); }
      sh(`adb shell am force-stop ${PKG}`); await sleep(2500);
    }
    console.log(`  b${b} ` + J(R));
  }
  is('b135, camera off: nothing is held', T['135'].w, { service: 0, cpuLock: 0, wifiLock: 0, screenOn: false });
  console.log('TABLE ' + J(Object.fromEntries(Object.entries(T).map(([k, r]) => [k, { coldMs: med(r.cold), tapToPinMs: med(r.pin), memMB: med(r.mem30), nativeMB: med(r.native30), cpuMs: med(r.cpu) }]))));

  console.log('▶ b134: on, then off, then the update'); sh(`adb uninstall ${PKG}`); sh('adb install -r b134.apk'); for (const x of ['CAMERA', 'POST_NOTIFICATIONS']) sh(`adb shell pm grant ${PKG} android.permission.${x}`);
  await launch(); const c = await setup(); await homeCam(true); await sleep(9000); console.log('  b134 on  ' + J(watch())); shot('b134-on');
  await homeCam(false); await sleep(4000); const old = await free(); console.log('  b134 off ' + J(old) + '   (the bug: still held)');
  await sleep(6000); console.log(sh('adb install -r b135.apk')); await sleep(3000); console.log('  after the update, not opened yet ' + J(watch()));
  sh(`adb shell am start -W -n ${PKG}/com.faceledger.app.MainActivity`); await sleep(9000); shot('b135-first'); is('the first start of b135, still on the PIN screen: all of it is gone', watch(), { service: 0, cpuLock: 0, wifiLock: 0, screenOn: false });
  await launch(); await unlock(); await sleep(2000); is('the same shop', (await call('svc.listCustomers')).map((x) => [x.name, x.due]), [['রহিম স্টোর', 20000]]);

  console.log('▶ b135: on and off'); await sleep(12000); const m0 = mem();
  await homeCam(true); await sleep(12000); const m1 = mem(), on = await free(); shot('b135-on'); console.log('  on ' + J(on) + ' ' + J(m1) + ' ' + await page.evaluate(() => JSON.stringify([window.__fl.vision.ready, (document.querySelector('#visionMsg') || {}).textContent])));
  is('on: the service, the lock and the screen, no Wi-Fi lock', on, { service: 1, cpuLock: 1, wifiLock: 0, screenOn: true }); is('on: the face engine is ready', await page.evaluate(() => window.__fl.vision.ready));
  sh('adb shell input keyevent 3'); await sleep(8000); is('put away: still watching', [services(), cpuLock()], [1, 1]);
  sh(`adb shell am start -n ${PKG}/com.faceledger.app.MainActivity`); await sleep(3000);
  if (await page.$('.pinpad')) await unlock();
  await call('noop'); await page.evaluate(() => [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'khata').click()); await sleep(1500); is('another tab: still watching, but the screen may sleep', await free(), { service: 1, cpuLock: 1, wifiLock: 0, screenOn: false }); await page.evaluate(() => [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'counter').click()); await sleep(1500);
  await homeCam(false); let ms = Date.now(); for (;;) { if (!services()) break; if (Date.now() - ms > 8000) break; await sleep(100); } ms = Date.now() - ms; console.log(`  off: the service was gone when looked at after ${ms} ms (each look takes about 0.2 s)`);
  await sleep(1000); is('off: nothing is held', await free(), { service: 0, cpuLock: 0, wifiLock: 0, screenOn: false }); const m2 = mem();
  await sleep(215000); const m3 = mem(); console.log(`  memory, MB: before ${J(m0)} · on ${J(m1)} · just off ${J(m2)} · 3.6 minutes later ${J(m3)}`); is('the models were given back (native memory at least 25 MB lower)', m2.native - m3.native >= 25);
  if (await page.$('.pinpad')) await unlock();
  await homeCam(true); await sleep(10000); is('on again: works', [services(), await page.evaluate(() => window.__fl.vision.ready)], [1, true]); await homeCam(false); await sleep(1500);

  console.log('▶ a sale, then killed at once');
  await page.evaluate((id) => window.fl.call('svc.createSale', { customerId: id, amount: 7700, paid: 0 }), c.id); sh(`adb shell am force-stop ${PKG}`);
  await sleep(1500); await launch(); await unlock(); is('the sale is there', (await call('svc.listCustomers')).map((x) => x.due), [27700]);
  await call('cloud.status'); const up = await call('cloud.setPassword', { password: 'khata-2026', remember: true }); is('online backup', !up.ERR); if (up.ERR) console.log(J(up));
  const nStage = () => sh(`adb shell "run-as ${PKG} true; dumpsys jobscheduler ${PKG} | grep -c JOB"`); await sleep(3000);
  await call('svc.createSale', { customerId: c.id, amount: 1100, paid: 0 }); sh('adb shell input keyevent 3'); await sleep(7000); sh(`adb shell am start -n ${PKG}/com.faceledger.app.MainActivity`); await sleep(2500); if (await page.$('.pinpad')) await unlock();
  console.log('  after leaving: ' + J(await page.evaluate(() => window.Capacitor.nativePromise('FLDevice', 'cloudStatus', {}))).replace(/"token[^,]*,/g, '').slice(0, 300) + ' ' + nStage()); is('the online copy with the new sale waits to be sent', (await page.evaluate(() => window.Capacitor.nativePromise('FLDevice', 'cloudStatus', {}))).staged);
  is('no crash', sh('adb logcat -d -b crash | grep -c "com.faceledger"').replace(/ERR.*/, '0'), '0');
  console.log(bad.length ? `FAILED: ${bad.join(' · ')}` : 'All emulator checks passed.'); process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.log('::error::' + (e && e.stack || e)); process.exit(1); });
