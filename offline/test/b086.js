#!/usr/bin/env node
/*
 * b086 — the floating 🎙 hidden = a slim amber edge tab (same edge, same height, off ▶ / amounts / main buttons),
 * "নোট বোতাম লুকানো হয়েছে · ফেরত আনুন", the one-time tip, tap or drag out to bring it back on any screen,
 * আরও → দেখতে সুবিধা → ভাসমান নোট বোতাম (a switch: off = nothing at all), recording always shows its pill.
 *   node test/b086.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-86-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const STOP = process.env.STOP || '';

/** A real, playable WAV (8 kHz, 8-bit mono): a soft tone that rises and falls, `sec` seconds long. */
function wav(sec) {
  const rate = 8000, n = Math.round(rate * sec), b = Buffer.alloc(44 + n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  for (let i = 0; i < n; i++) b[44 + i] = 128 + Math.round(20 * Math.sin(i / 9) * Math.sin((Math.PI * i) / n));
  return 'data:audio/wav;base64,' + b.toString('base64');
}

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'basic', days: 900, maxDevices: 9 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const errs = [];
  const newPhone = async (w = 360, h = 780) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka', acceptDownloads: true,
      userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text()); });
    p.on('dialog', (d) => d.accept());
    return { ctx, p };
  };
  const { ctx, p } = await newPhone();
  const home = (pg = p) => pg.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#homeReceive') && document.querySelector('#fdList .fd-day'); }, null, { timeout: 30000 });
  const toTab = async (x, pg = p) => { await pg.evaluate((tb) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === tb).click(); }, x); await pg.waitForTimeout(700); };
  const unlock = async (pg = p) => {
    await pg.waitForFunction(() => /কাউন্টারে কে আছেন|Who is (at|using) the counter/.test(document.body.innerText) || document.querySelector('.pinpad') || document.querySelector('#homeReceive'), null, { timeout: 60000 });
    if (!(await pg.$('.pinpad')) && !(await pg.$('#homeReceive'))) { await pg.getByText('করিম', { exact: true }).first().click(); await pg.waitForSelector('.pinpad'); }
    if (await pg.$('.pinpad')) for (const k of ['1', '2', '3', '4', 'ok']) await pg.click(`.pinpad [data-k="${k}"]`);
    await home(pg);
    if (await pg.$('#tourSkip')) await pg.click('#tourSkip');
  };


  await p.goto('file://' + APP);
  await p.waitForSelector('.lang-card', { timeout: 60000 });
  await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
  await p.evaluate(async () => {
    const f = window.fl.call;
    await f('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await f('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: 'জয়তুন স্টোর' });
    try { await f('local.set', { confirmAfterSave: false, speakAloud: false }); } catch (e) { /* */ }
    await f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'চাল', qty: 1, price: 6500 }], paid: 6500, method: 'cash' });
  });
  await p.waitForTimeout(2500); await p.goto('file://' + APP);
  await unlock();
  const fab = () => p.evaluate(() => { const f = document.querySelector('#vnFab'); if (!f || f.classList.contains('hidden')) return null; const r = f.getBoundingClientRect(), b = f.querySelector('.vnf-b'), cs = b && getComputedStyle(b);
    const nav = document.querySelector('#nav').getBoundingClientRect(), plus = document.querySelector('#nav .sellfab .ni').getBoundingClientRect();
    return { l: Math.round(r.left), r: Math.round(innerWidth - r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height), navTop: Math.round(nav.top), plusTop: Math.round(plus.top),
      bg: cs && cs.backgroundColor, sh: cs && cs.boxShadow, col: cs && cs.color, rec: f.classList.contains('rec'), badge: (f.querySelector('#vnfBadge:not(.hidden)') || {}).textContent || '', tip: (f.querySelector('.vnf-tip') || {}).textContent || '', side: f.dataset.side,
      pill: !!f.querySelector('#vnfPill:not(.hidden)'), time: (f.querySelector('#vnfT') || {}).textContent }; });


  const cardOf = (pg = p) => pg.evaluate(() => {
    const box = document.querySelector('#vnHome'); const c = box && !box.classList.contains('hidden') && box.querySelector('.vnc'); if (!c) return null;
    const cs = getComputedStyle(c), r = c.getBoundingClientRect(), j = document.querySelector('#homeReceive').getBoundingClientRect(), feed = document.querySelector('#homeFeed');
    const vis = (e) => { const x = e.getBoundingClientRect(); return x.height > 0 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.vnc-one[style*="none"]') && (e.closest('.vnc-more') ? c.classList.contains('open') : !c.classList.contains('open')); };
    const rows = [...c.querySelectorAll('.vnc-row')].filter(vis).map((x) => ({ id: x.dataset.vnc, name: x.querySelector('.vn-m b').textContent, sub: x.querySelector('.vn-m small').textContent, chip: (x.querySelector('.vn-chip') || {}).textContent || '', playLeft: x.firstElementChild.classList.contains('vpc') }));
    return { sub: c.querySelector('.vnc-t small').textContent, badge: (c.querySelector('.vnc-badge') || {}).textContent || '', chev: c.querySelector('.vnc-chev').textContent, open: c.classList.contains('open'), rows,
      gap: Math.round(r.top - j.bottom), border: cs.boxShadow, radius: cs.borderTopLeftRadius, bg: cs.backgroundColor, h: Math.round(r.height), afterJoma: r.top > j.bottom, beforeFeed: !feed || r.bottom <= feed.getBoundingClientRect().top,
      fab: (document.querySelector('#vnfBadge:not(.hidden)') || {}).textContent || '', ic: getComputedStyle(c.querySelector('.vnc-ic')).backgroundColor + ' ' + getComputedStyle(c.querySelector('.vnc-ic')).color };
  });
  // (b108: on the list screens the mic rests tucked at its edge; a first tap brings it out)
  const micOut = async () => { if (await p.$('#vnFab.rested')) { await p.evaluate(() => { const b = document.querySelector('#vnfBtn'), r = b.getBoundingClientRect(), x = Math.min(innerWidth - 4, r.right - 6), y = r.top + r.height / 2; for (const ty of ['pointerdown', 'pointerup']) b.dispatchEvent(new PointerEvent(ty, { bubbles: true, clientX: x, clientY: y, pointerId: 31, isPrimary: true, button: 0 })); }); await p.waitForTimeout(350); } };
  const record = async (sec) => { await micOut(); await p.click('#vnfBtn'); await p.waitForTimeout(400); if (await p.$('#vnMicGo')) await p.click('#vnMicGo'); await p.waitForSelector('#vnfPill:not(.hidden)', { timeout: 10000 }); await p.waitForTimeout(sec * 1000); await p.click('#vnfStop'); await p.waitForSelector('.toast.vn-toast', { timeout: 8000 }); await p.waitForTimeout(800); await p.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove())); };



  const cdp = await ctx.newCDPSession(p);
  const still = async () => { let a = ''; for (let i = 0; i < 20; i++) { const b = await p.$eval('#vnFab', (e) => JSON.stringify(e.getBoundingClientRect())); if (b === a) return; a = b; await p.waitForTimeout(150); } };
  const hold = async () => { await micOut(); await still(); const r = await p.$eval('#vnfBtn', (b) => { const x = b.getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; }); await p.mouse.move(r.x, r.y); await p.mouse.down(); await p.waitForTimeout(800); await p.mouse.up(); await p.waitForTimeout(200); };
  const st = () => p.evaluate(() => {
    const f = document.querySelector('#vnFab'), on = f && !f.classList.contains('hidden');
    const tab = f && f.querySelector('#vnfTab:not(.hidden)'), btn = f && f.querySelector('#vnfBtn:not(.hidden)'), pill = f && f.querySelector('#vnfPill:not(.hidden)');
    const tr = tab && tab.getBoundingClientRect(), br = btn && btn.getBoundingClientRect();
    const tcs = tab && getComputedStyle(tab);
    const nav = document.querySelector('#nav').getBoundingClientRect(), top = document.querySelector('.topbar').getBoundingClientRect();
    const bar = document.querySelector('.vn-hidebar'), tip = document.querySelector('#vnTabTip');
    return { on, tab: !!(on && tab), btn: !!(on && btn), pill: !!(on && pill), side: f && f.dataset.side,
      t: tr && { l: Math.round(tr.left), r: Math.round(tr.right), w: Math.round(tr.width), h: Math.round(tr.height), top: Math.round(tr.top), mid: Math.round(tr.top + tr.height / 2), vis: Math.round(Math.min(innerWidth, tr.right) - Math.max(0, tr.left)), bg: tcs.backgroundColor, col: tcs.color, rad: tcs.borderTopLeftRadius + ' ' + tcs.borderTopRightRadius + ' ' + tcs.borderBottomRightRadius + ' ' + tcs.borderBottomLeftRadius, sh: tcs.boxShadow !== 'none', badge: !!tab.querySelector('.vnf-badge') },
      b: br && { mid: Math.round(br.top + br.height / 2), r: Math.round(innerWidth - br.right), top: Math.round(br.top) },
      navTop: Math.round(nav.top), hdr: Math.round(top.bottom), bar: bar ? bar.innerText.replace(/\s+/g, ' ').trim() : '', barB: bar ? Math.round(bar.getBoundingClientRect().bottom) : 0, tip: tip ? tip.textContent : '' };
  });
  const covers = () => p.evaluate(() => { const tab = document.querySelector('#vnFab:not(.hidden) #vnfTab:not(.hidden)'); if (!tab) return []; const t = tab.getBoundingClientRect();
    return [...document.querySelectorAll('[data-vplay], button.primary, .sellfab .ni, .txr-amt, .txr-r, .hr-r, .bk-r, .bk-due, .kq-amt, .kw-amt, .amt')].filter((e) => !e.closest('#vnFab')).filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height && r.left < t.right && r.right > t.left && r.top < t.bottom && r.bottom > t.top; }).map((e) => e.className || e.tagName); });
  const hideNow = async () => { await hold(); await p.click('.vnf-menu [data-vm="hide"]'); await p.waitForTimeout(450); };

  step('1 · a shop with notes, baki with a voice, sales');
  await record(1.6); await record(1.6);
  await p.evaluate(async (v) => { const f = window.fl.call; for (let i = 0; i < 6; i++) await f('svc.createQuickBaki', { amount: 1200 + i * 100, amountSale: true, amountName: 'x', paid: 0, tag: '', voice: v, voiceMs: 3000 }); for (let i = 0; i < 4; i++) await f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'ডাল', qty: 1, price: 2000 + i }], paid: 2000 + i, method: 'cash' }); }, wav(3));
  await p.evaluate(async () => { await window.fl.call('local.set', { vnFabPos: { side: 'r' }, vnPos114: true }); }); // (b114: the default is bottom-left now; these checks are about the right edge, where a user may put it)
  await p.goto('file://' + APP); await unlock(); await p.waitForSelector('#vnFab:not(.hidden)'); await p.waitForTimeout(600);
  let S0 = await st();
  must(S0.btn && !S0.tab, 'the full 🎙 on Home');

  step('2 · hold → menu, "এখন লুকান" in red; hide → a slim amber tab at the same height, the bar, the one-time tip');
  await hold();
  const mh = await p.$eval('.vnf-menu [data-vm="hide"]', (b) => { const c = getComputedStyle(b); return { col: c.color, bg: c.backgroundColor, t: b.innerText.trim() }; });
  must(mh.col === 'rgb(201, 52, 43)' && mh.bg === 'rgb(253, 236, 234)' && mh.t === 'এখন লুকান', `"${mh.t}" #C9342B on light red`);
  await p.screenshot({ path: path.join(OUT, 'b086-1-menu.png') });
  await p.click('.vnf-menu [data-vm="hide"]'); await p.waitForTimeout(100);
  const mid = await st();
  must(mid.btn && !mid.tab, '(at 100 ms the button is still sliding out)');
  await p.waitForTimeout(350);
  let T = await st();
  must(T.tab && !T.btn && T.t.w === 20 && T.t.h === 48 && T.t.vis === 14 && T.t.r > 1000 - 1000 && T.side === 'r', `tab ${T.t.w}×${T.t.h}, ${T.t.vis}px visible, on the right edge`);
  must(Math.abs(T.t.mid - S0.b.mid) <= 2, `same height (middle ${T.t.mid} vs ${S0.b.mid})`);
  must(T.t.bg === 'rgb(245, 165, 36)' && T.t.col === 'rgb(255, 255, 255)' && T.t.sh && /^12px 0px 0px 12px$/.test(T.t.rad) && !T.t.badge, `amber, white mic, shadow, rounded inside only (${T.t.rad}), no badge`);
  must(T.t.top >= T.hdr && T.t.top + 48 <= T.navTop, 'below the header, above the bottom nav');
  must(T.bar === 'নোট বোতাম লুকানো হয়েছে ফেরত আনুন' && T.barB <= T.navTop, `bar: "${T.bar}" above the nav`);
  must(T.tip === 'লুকানো বোতাম এখানে — চাপলে ফেরত আসে', `tip: "${T.tip}"`);
  await p.screenshot({ path: path.join(OUT, 'b086-2-tab.png') });
  await p.click('#vnHideBack'); await p.waitForTimeout(400);
  T = await st();
  must(T.btn && !T.tab && !T.bar && Math.abs(T.b.mid - S0.b.mid) <= 2 && T.b.r === 16, '"ফেরত আনুন": the button is back, same place');

  step('3 · tip is one-time; the bar goes after 6 s; the tab on every screen; tap → back');
  await hideNow();
  T = await st();
  must(T.tab && !T.tip, 'the second hide: no tip');
  await p.waitForTimeout(6300);
  must(!(await st()).bar, 'the bar went after 6 s');
  for (const [tb, name] of [['khata', 'খাতা'], ['reports', 'হিসাব'], ['settings', 'আরও']]) {
    await toTab(tb); await p.waitForTimeout(700);
    T = await st();
    const cv = await covers();
    must(T.tab && !T.btn && T.t.top + 48 <= T.navTop && T.t.top >= T.hdr && cv.length === 0, `${name}: the tab is there, covering nothing`);
  }
  await p.screenshot({ path: path.join(OUT, 'b086-3-settings.png') });
  await toTab('khata'); await p.waitForTimeout(500);
  await p.click('#vnfTab'); await p.waitForTimeout(400);
  T = await st();
  must(T.btn && !T.tab, 'খাতা: a tap on the tab brings the button back');

  step('4 · hide again → drag the tab out: the button follows the finger, then snaps to the edge');
  await hideNow();
  T = await st();
  const y = T.t.mid, x0 = 360 - 6;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
  for (let i = 1; i <= 8; i++) { await p.waitForTimeout(20); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 - i * 18, y }] }); }
  await p.waitForTimeout(50);
  const drag = await st();
  must(drag.btn && !drag.tab && Math.abs((360 - drag.b.r - 29) - (x0 - 144)) <= 3, `while dragging: the full button under the finger (${360 - drag.b.r - 29} ≈ ${x0 - 144})`);
  await p.screenshot({ path: path.join(OUT, 'b086-4-drag.png') });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(450);
  T = await st();
  must(T.btn && !T.tab && T.b.r === 16 && Math.abs(T.b.mid - y) <= 8, 'released: back on the right edge at that height');

  step('5 · the tab steps off a main button / ▶ / amount on its edge');
  await toTab('counter'); await p.waitForTimeout(500);
  await hideNow();
  T = await st();
  await p.evaluate((top) => { const b = document.createElement('button'); b.className = 'primary'; b.id = 'tBlock'; b.textContent = 'x'; Object.assign(b.style, { position: 'fixed', left: '10px', right: '10px', top: (top - 10) + 'px', height: '60px', zIndex: 1 }); document.body.appendChild(b); }, T.t.top);
  await p.evaluate(() => window.dispatchEvent(new Event('resize'))); await p.waitForTimeout(400);
  let T2 = await st();
  const cv = await covers();
  must(T2.tab && cv.length === 0 && T2.t.top !== T.t.top && T2.t.top + 48 <= T2.navTop, `moved ${T2.t.top - T.t.top}px to a free spot (nothing covered)`);
  await p.evaluate(() => document.querySelector('#tBlock').remove());
  for (let k = 0; k < 6; k++) { await p.evaluate((d) => { const v = document.querySelector('#v-counter'); v.scrollTop = d; }, k * 120); await p.waitForTimeout(150); const c = await covers(); must(c.length === 0, `Home scrolled ${k * 120}px: the tab covers nothing`); }

  step('6 · recording while hidden: the red pill shows; afterwards the tab again');
  await p.evaluate(() => { const v = document.querySelector('#v-counter'); v.scrollTop = 0; }); await p.waitForTimeout(300);
  if (!(await p.$('#vnCard.open'))) { await p.click('#vnCardH'); await p.waitForTimeout(450); }
  await p.click('#vnCardNew'); await p.waitForTimeout(400); if (await p.$('#vnMicGo')) await p.click('#vnMicGo');
  await p.waitForSelector('#vnfPill:not(.hidden)', { timeout: 10000 });
  T = await st();
  must(T.pill && !T.tab, 'hidden + recording: the red pill');
  await p.waitForTimeout(1200); await p.click('#vnfStop'); await p.waitForSelector('.toast.vn-toast', { timeout: 8000 }); await p.waitForTimeout(500);
  await p.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
  must((await st()).tab, 'saved: the tab again');

  step('7 · the setting: a switch with its two lines; off = nothing; the card still records; on = back at once');
  await toTab('settings'); await p.click('.snav [data-st=see]'); await p.waitForSelector('#seeVnFab');
  const set = await p.evaluate(() => { const i = document.querySelector('#seeVnFab'), r = i.getBoundingClientRect(), t = document.querySelector('.vnfs-t').getBoundingClientRect(); return { sw: i.getAttribute('role'), on: i.checked, right: r.left > t.right - 2, w: Math.round(r.width), sub: document.querySelector('.vnfs-t small').textContent, note: document.querySelector('.vnfs-note').textContent, ncol: getComputedStyle(document.querySelector('.vnfs-note')).color }; });
  must(set.sw === 'switch' && set.on && set.right && set.w === 54, 'a switch on the right, on ' + JSON.stringify(set));
  must(set.sub === 'বন্ধ করলেও হোমের ভয়েস নোট কার্ড থেকে রেকর্ড করা যাবে' && set.note === 'বন্ধ: স্ক্রিনে বোতাম বা ট্যাব কিছুই থাকবে না · চালু করলেই সাথে সাথে ফিরে আসবে', `"${set.sub}" / "${set.note}"`);
  await p.click('#seeVnFab'); await p.waitForTimeout(500);
  T = await st();
  must(!T.on, 'off: no button, no tab');
  await p.screenshot({ path: path.join(OUT, 'b086-5-setting.png') });
  await toTab('counter'); await p.waitForTimeout(500);
  must(!(await st()).on, 'off on Home too');
  if (!(await p.$('#vnCard.open'))) { await p.click('#vnCardH'); await p.waitForTimeout(450); }
  await p.click('#vnCardNew'); await p.waitForTimeout(400); if (await p.$('#vnMicGo')) await p.click('#vnMicGo');
  await p.waitForSelector('#vnfPill:not(.hidden)', { timeout: 10000 }); await p.waitForTimeout(1200); await p.click('#vnfStop');
  await p.waitForSelector('.toast.vn-toast', { timeout: 8000 }); await p.waitForTimeout(500); await p.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
  must(!(await st()).on, 'the Home card recorded (off: its pill only while recording); nothing after');
  await toTab('settings'); await p.click('.snav [data-st=see]'); await p.waitForSelector('#seeVnFab');
  await p.click('#seeVnFab'); await p.waitForTimeout(400);
  T = await st();
  must(T.btn && !T.tab, 'on: the full button at once (the hidden state cleared)');
  await toTab('counter'); await hideNow();
  await p.goto('file://' + APP); await unlock(); await p.waitForSelector('#vnFab:not(.hidden)'); await p.waitForTimeout(500);
  T = await st();
  must(T.btn && !T.tab, 'hidden, then the app restarts: the button is back');

  step('8 · 360/412 · light/night · bn/en');
  for (const [vw, vh] of [[360, 780], [412, 915]]) for (const theme of ['light', 'dark']) for (const lang of ['bn', 'en']) {
    await p.setViewportSize({ width: vw, height: vh });
    await p.evaluate(async ([th, lg]) => { await window.fl.call('local.set', { theme: th, lang: lg }); }, [theme, lang]); await p.waitForTimeout(1500);
    await p.goto('file://' + APP); await unlock(); await p.waitForSelector('#vnFab:not(.hidden)'); await p.waitForTimeout(500);
    const tag = `${vw}x${vh}-${theme === 'light' ? 'day' : 'night'}-${lang}`;
    S0 = await st();
    await hold();
    const mh2 = await p.$eval('.vnf-menu [data-vm="hide"]', (b) => b.innerText.trim());
    must(mh2 === (lang === 'bn' ? 'এখন লুকান' : 'Hide for now'), `${tag}: "${mh2}"`);
    await p.click('.vnf-menu [data-vm="hide"]'); await p.waitForTimeout(450);
    T = await st();
    must(T.tab && T.t.vis === 14 && Math.abs(T.t.mid - S0.b.mid) <= 2 && (await covers()).length === 0, `${tag}: tab at the same height, covering nothing`);
    must(T.bar === (lang === 'bn' ? 'নোট বোতাম লুকানো হয়েছে ফেরত আনুন' : 'Note button hidden Bring back'), `${tag}: "${T.bar}"`);
    if (theme === 'dark') must(T.t.bg === 'rgb(255, 185, 56)' && T.t.col === 'rgb(18, 38, 63)', `${tag}: night tab #FFB938, icon #12263F`);
    const bw = await p.$eval('.vn-hidebar', (b) => b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().left >= 0 && b.getBoundingClientRect().right <= innerWidth);
    must(bw, `${tag}: the bar fits`);
    await p.screenshot({ path: path.join(OUT, `b086-${tag}.png`) });
    await p.click('#vnfTab'); await p.waitForTimeout(400);
    must((await st()).btn, `${tag}: tap → back`);
    if (theme === 'dark') {
      await toTab('settings'); await p.click('.snav [data-st=see]'); await p.waitForSelector('#seeVnFab'); await p.waitForTimeout(300);
      await p.screenshot({ path: path.join(OUT, `b086-${tag}-set.png`) });
    }
  }
  await p.evaluate(() => window.fl.call('local.set', { theme: 'light', lang: 'bn' }));
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await browser.close();
}
main().then(() => { console.log('\nb086 passed'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
