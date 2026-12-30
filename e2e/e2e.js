'use strict';
const { _android } = require('../desktop/node_modules/playwright-core');
const { execSync } = require('child_process'); const fs = require('fs');
const PKG = 'com.faceledger.online', J = JSON.stringify, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (c) => { try { return execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 5e7 }).trim(); } catch (e) { return 'ERR ' + String(e.stderr || e.message).slice(0, 300); } };
const bad = []; const is = (what, got, want = true) => { if (J(got) === J(want)) console.log('  ✓ ' + what); else { bad.push(what); console.log(`::error::${what}: ${J(got)}, want ${J(want)}`); } };
const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
(async () => {
  const [dev] = await _android.devices(); dev.setDefaultTimeout(90000);
  let page = null, t0 = 0, cold = 0;
  const shot = (n) => { try { fs.writeFileSync(n + '.png', execSync('adb exec-out screencap -p', { maxBuffer: 5e7 })); } catch (e) { /* */ } };
  const launch = async () => {
    for (let i = 0; ; i++) {
      t0 = Number(sh('adb shell date +%s%3N')); cold = Number((/TotalTime: (\d+)/.exec(sh(`adb shell am start -W -n ${PKG}/com.faceledger.app.MainActivity`)) || [])[1]);
      await sleep(4000);
      try { const wv = await dev.webView({ pkg: PKG }, { timeout: 30000 }); page = await wv.page(); page.setDefaultTimeout(90000); return; }
      catch (e) { shot('launch-' + i); if (i > 3) throw e; sh(`adb shell am force-stop ${PKG}`); await sleep(2000); }
    }
  };
  const call = (n, a) => page.evaluate(async ([x, y]) => { try { return await window.fl.call(x, y || {}); } catch (e) { return { ERR: String(e && (e.code || e.message)) }; } }, [n, a]);
  const tour = async () => { await page.evaluate(() => { const b = document.querySelector('#tourSkip'); if (b) b.click(); }); };
  const pin = () => page.waitForFunction(() => document.querySelector('.pinpad'), null, { timeout: 120000 });
  const unlock = async () => {
    await page.waitForFunction(() => document.querySelector('.pinpad') || document.querySelector('#homeReceive') || /কাউন্টারে কে আছেন/.test(document.body.innerText), null, { timeout: 120000 });
    if (!(await page.$('.pinpad')) && !(await page.$('#homeReceive'))) await page.getByText('করিম', { exact: true }).first().click();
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
  const mem = () => { const m = sh(`adb shell dumpsys meminfo ${PKG}`), g = (re) => Math.round(Number((re.exec(m) || [])[1] || 0) / 1024); return { total: g(/TOTAL PSS:\s+(\d+)/) || g(/^\s*TOTAL\s+(\d+)/m), native: g(/Native Heap:\s+(\d+)/) || g(/^\s*Native Heap\s+(\d+)/m), java: g(/Java Heap:\s+(\d+)/) }; };
  const homeCam = async (on) => { await page.evaluate((x) => { const s = document.querySelector('#cdSwitch'); if ((s.getAttribute('aria-pressed') === 'true') !== x) s.click(); }, on); };
  const cust = {};

  sh('adb reverse tcp:8788 tcp:8788'); sh('adb shell settings put system screen_off_timeout 1800000'); sh('adb shell settings put global stay_on_while_plugged_in 0');

  const look = (w) => console.log('LOOK ' + w + ' ' + keepOn() + ' hold ' + sh('adb shell dumpsys window | grep -iE "mHoldScreen"') + ' bright ' + sh('adb shell dumpsys power | grep -E "BRIGHT_WAKE|faceledger"'));
  sh(`adb uninstall ${PKG}`); sh('adb install -r b135.apk'); sh('adb logcat -c'); await launch(); look('very first start, language page');
  const first = sh('adb logcat -d | grep -E "keepScreen|keepRunning"'); console.log(first.slice(0, 1500));
  await setup(); look('after setup'); sh(`adb shell am force-stop ${PKG}`); await sleep(2000); sh('adb logcat -c'); await launch(); await pin(); look('PIN'); await unlock(); await sleep(3000); look('home');
  console.log(sh('adb logcat -d | grep -E "keepScreen|keepRunning"').slice(0, 1500));
  console.log('page ' + await page.evaluate(() => JSON.stringify([window.__flCamSeen, localStorage.getItem('fl.homeCam'), window.__flRecording, [...document.querySelectorAll('video')].length, navigator.wakeLock && 'has wakeLock'])));
  await page.evaluate(() => window.Capacitor.nativePromise('FLDevice', 'keepScreen', { on: false })); await sleep(1500); look('off asked by hand');
  await page.evaluate(() => window.Capacitor.nativePromise('FLDevice', 'keepScreen', { on: true })); await sleep(1500); look('on asked by hand');
  await page.evaluate(() => window.Capacitor.nativePromise('FLDevice', 'keepScreen', { on: false })); await sleep(1500); look('off again');
  console.log(sh('adb shell dumpsys activity top | sed -n "/faceledger/,/Looper/p" | grep -E "View|Layout|Surface" | head -40'));
  await dev.close(); console.log(bad.length ? `FAILED: ${bad.join(' · ')}` : 'All emulator checks passed.'); process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.log('::error::' + (e && e.stack || e)); process.exit(1); });
