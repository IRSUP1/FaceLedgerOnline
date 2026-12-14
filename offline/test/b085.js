#!/usr/bin/env node
/*
 * b085 — voice notes: "সব দেখুন ›" in the open Home card's header; the list's swipeable শোনা বাকি / সব pages
 * (finger-following highlight, velocity snap, vertical scroll never pages, per-page search + scroll, heard notes stay
 * until the page is left, one-time hint, hold → মুছুন); every audio play button amber with a navy icon.
 *   node test/b085.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-85-'));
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
  const touch = async (pts, gap = 16) => { // [[x,y], …]: one finger, start … end
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1] }] });
    for (const [x, y] of pts.slice(1)) { await p.waitForTimeout(gap); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] }); }
    await p.waitForTimeout(gap); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const line = (x0, y0, x1, y1, n = 12) => Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  const hold = async () => { await micOut(); const r = await p.$eval('#vnfBtn', (b) => { const x = b.getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; }); await p.mouse.move(r.x, r.y); await p.mouse.down(); await p.waitForTimeout(800); await p.mouse.up(); await p.waitForTimeout(200); };
  const sw = () => p.evaluate(() => {
    const s = document.querySelector('#vnlSw'); if (!s) return null;
    const hl = document.querySelector('#vnlHl').getBoundingClientRect(), sr = s.getBoundingClientRect(), tr = document.querySelector('#vnlTrack').getBoundingClientRect(), pg = document.querySelector('#vnlPager').getBoundingClientRect();
    const btn = (f) => { const b = s.querySelector(`[data-vf="${f}"]`), c = b.querySelector('.vnl-cnt'); return { on: b.classList.contains('on'), col: getComputedStyle(b).color, cnt: c.classList.contains('hidden') ? '' : c.textContent, cbg: getComputedStyle(c).backgroundColor, label: b.firstElementChild.textContent }; };
    const vis = (pgn) => [...document.querySelectorAll(`.vnl-pg[data-pg="${pgn}"] .vn-row`)].map((r) => r.querySelector('.vn-m b').textContent);
    return { pos: window.__flVnPos, hlFrac: (hl.left - sr.left - 6) / (sr.width - 12) * 2, trFrac: (pg.left - tr.left) / pg.width, newBtn: btn('new'), allBtn: btn('all'),
      band: getComputedStyle(document.querySelector('.vnl-band')).backgroundColor, bar: getComputedStyle(document.querySelector('.topbar')).backgroundColor, swBg: getComputedStyle(s).backgroundColor, swR: getComputedStyle(s).borderTopLeftRadius, hlBg: getComputedStyle(document.querySelector('#vnlHl')).backgroundColor,
      rowsNew: vis('new'), rowsAll: vis('all'), hint: !!document.querySelector('#vnlHint:not(.gone)'), hintT: (document.querySelector('#vnlHint') || {}).textContent || '',
      topNew: document.querySelector('.vnl-pg[data-pg="new"]').scrollTop, topAll: document.querySelector('.vnl-pg[data-pg="all"]').scrollTop,
      end: (document.querySelector('.vnl-pg[data-pg="new"] .vnl-end') || {}).textContent || '', fabBadge: (document.querySelector('#vnfBadge:not(.hidden)') || {}).textContent || '' };
  });
  const pgBox = () => p.$eval('#vnlPager', (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });

  step('1 · 14 older notes (written up) + 2 new recordings: 2 not heard, 16 in all');
  await p.evaluate(async () => { for (let i = 0; i < 14; i++) { const id = 'old' + i; await window.fl.call('svc.createVoiceNote', { id, ms: 20000 + i * 1000 }); await window.fl.call('svc.updateVoiceNote', { id, title: 'পুরনো নোট ' + (i + 1), status: 'done' }); } });
  await record(2.2); await record(2.2);
  const ids = await p.evaluate(async () => (await window.fl.call('svc.listVoiceNotes', { filter: 'new' })).notes.map((n) => n.id));
  await p.evaluate((id) => window.fl.call('svc.updateVoiceNote', { id, title: 'মাল অর্ডার' }), ids[1]);
  await p.goto('file://' + APP); await unlock(); await p.waitForSelector('#vnCard');
  must(ids.length === 2, '2 not heard');

  step('2 · Home card: collapsed = badge + ›, no pill; open = "সব দেখুন ›" between the title and ˄; a tap opens the list (the card stays open)');
  const head = () => p.evaluate(() => { const c = document.querySelector('#vnCard'), sa = c.querySelector('.vnc-sa'), cs = getComputedStyle(sa), r = sa.getBoundingClientRect(), tt = c.querySelector('.vnc-t').getBoundingClientRect(), ch = c.querySelector('.vnc-chev').getBoundingClientRect(), b = c.querySelector('.vnc-badge');
    return { open: c.classList.contains('open'), shown: cs.display !== 'none' && r.height > 0, txt: sa.textContent, col: cs.color, bg: cs.backgroundColor, fs: cs.fontSize, fw: cs.fontWeight, rad: cs.borderTopLeftRadius, h: Math.round(r.height), order: r.left >= tt.right - 1 && r.right <= ch.left + 1, badge: !!(b && getComputedStyle(b).display !== 'none'), chev: c.querySelector('.vnc-chev').textContent }; });
  let H = await head();
  must(!H.open && !H.shown && H.badge && H.chev === '›', 'collapsed: no pill, red badge, ›');
  await p.click('#vnCardH'); await p.waitForTimeout(450);
  H = await head();
  must(H.open && H.shown && H.txt === 'সব দেখুন ›' && H.order && H.chev === '˄', `open: "${H.txt}" right of the title, left of ˄`);
  must(H.col === 'rgb(31, 95, 209)' && H.bg === 'rgb(238, 244, 254)' && H.fs === '13.5px' && +H.fw >= 700 && H.rad === '10px' && H.h >= 40, `pill #1F5FD1 on #EEF4FE, 13.5 bold, r10, ${H.h}px tall`);
  await p.screenshot({ path: path.join(OUT, 'b085-1-card.png') });
  await p.click('#vnCardSA'); await p.waitForSelector('#vnlSw'); await p.waitForTimeout(400);
  let W = await sw();
  must(W.pos === 0 && W.newBtn.on && W.newBtn.cnt === '২' && W.allBtn.cnt === '১৬', `opens on শোনা বাকি (২) · সব (১৬)`);
  await p.click('#crumbBack'); await home(); await p.waitForTimeout(300);
  must((await head()).open, 'back on Home: the card is still open (the pill did not fold it)');
  await p.click('#vnCardAll'); await p.waitForSelector('#vnlSw'); await p.waitForTimeout(300);
  must((await sw()).pos === 0, 'the footer link still opens the list');

  step('3 · the list: navy band, switch, highlight, counts, the one-time hint');
  await p.click('#crumbBack'); await home();
  await p.evaluate(() => localStorage.removeItem('fl.vnSwipeHint'));
  await p.click('#vnCardSA'); await p.waitForSelector('#vnlSw'); await p.waitForTimeout(300);
  W = await sw();
  must(W.band === W.bar && W.swBg === 'rgba(255, 255, 255, 0.12)' && W.swR === '14px' && W.hlBg === 'rgb(255, 255, 255)', `band = the header's navy; switch rgba(255,255,255,.12) r14; white highlight`);
  must(W.newBtn.col === 'rgb(18, 38, 63)' && W.allBtn.col === 'rgb(201, 213, 228)' && W.newBtn.cbg === 'rgb(229, 72, 61)', 'selected navy text; the other #C9D5E4; red count');
  must(W.hint && W.hintT === '← বাঁয়ে সরান: সব নোট', 'hint: "← বাঁয়ে সরান: সব নোট"');
  must(W.rowsNew.length === 2 && W.end === 'শোনা বাকি নোট এখানেই শেষ', `শোনা বাকি page: 2 notes + "${W.end}"`);
  await p.screenshot({ path: path.join(OUT, 'b085-2-list.png') });

  step('4 · swipe: the pages and the highlight move with the finger; release snaps (velocity-aware)');
  let B = await pgBox();
  const y0 = B.y + 200;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: B.x + B.w * 0.85, y: y0 }] });
  for (let i = 1; i <= 10; i++) { await p.waitForTimeout(30); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: B.x + B.w * 0.85 - i * (B.w * 0.04), y: y0 + i }] }); }
  await p.waitForTimeout(60);
  W = await sw();
  must(W.pos > 0.2 && W.pos < 0.6 && Math.abs(W.hlFrac - W.pos) < 0.03 && Math.abs(W.trFrac - W.pos) < 0.03, `mid-swipe: pages at ${W.trFrac.toFixed(2)}, highlight at ${W.hlFrac.toFixed(2)} (together)`);
  must(!W.hint, 'the hint went with the first swipe');
  await p.screenshot({ path: path.join(OUT, 'b085-3-mid.png') });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(400);
  W = await sw();
  must(W.pos === 1 && W.allBtn.on && W.rowsAll.length === 16 && W.allBtn.col === 'rgb(18, 38, 63)' && W.allBtn.cbg === 'rgb(18, 38, 63)', 'released past half: snaps to সব (16 notes, navy count)');
  await touch(line(B.x + B.w * 0.3, y0, B.x + B.w * 0.42, y0, 4), 12); await p.waitForTimeout(400); // a short quick flick right
  must((await sw()).pos === 0, 'a short, quick flick right: back to শোনা বাকি (velocity)');
  await touch(line(B.x + B.w * 0.8, y0, B.x + B.w * 0.62, y0, 12), 40); await p.waitForTimeout(400); // slow and short
  must((await sw()).pos === 0, 'a slow short drag: springs back');
  await p.click('#vnlSw [data-vf="all"]'); await p.waitForTimeout(110);
  const midTap = (await sw()).pos;
  await p.waitForTimeout(300);
  must(midTap > 0.05 && midTap < 1 && (await sw()).pos === 1, `label tap slides (${midTap.toFixed(2)} at 110 ms) to সব`);

  step('5 · a vertical scroll never changes the page; each page keeps its scroll; search per page');
  await touch(line(B.x + B.w * 0.5, B.y + B.h - 60, B.x + B.w * 0.5 + 40, B.y + 120, 14), 16); await p.waitForTimeout(600);
  W = await sw();
  must(W.pos === 1 && W.topAll > 60, `scrolled up-down (with some sideways drift): still সব, scrolled ${Math.round(W.topAll)}px`);
  const kept = W.topAll;
  await p.click('#vnlSw [data-vf="new"]'); await p.waitForTimeout(400);
  await p.click('#vnlSw [data-vf="all"]'); await p.waitForTimeout(400);
  W = await sw();
  must(Math.abs(W.topAll - kept) < 2, 'সব kept its scroll across the switch');
  await p.$eval('.vnl-pg[data-pg="all"]', (e) => { e.scrollTop = 0; });
  await p.fill('[data-vq="all"]', 'মাল'); await p.waitForTimeout(700);
  W = await sw();
  must(W.rowsAll.length === 1 && W.rowsAll[0] === 'মাল অর্ডার' && W.rowsNew.length === 2, 'search on সব filters only সব');
  await p.click('#vnlSw [data-vf="new"]'); await p.waitForTimeout(400); await p.click('#vnlSw [data-vf="all"]'); await p.waitForTimeout(400);
  must((await p.inputValue('[data-vq="all"]')) === 'মাল', 'its text is kept');
  await p.fill('[data-vq="all"]', ''); await p.waitForTimeout(700);

  step('6 · listening on শোনা বাকি: the note stays while playing; counts drop everywhere; gone after leaving the page');
  await p.click('#vnlSw [data-vf="new"]'); await p.waitForTimeout(400);
  const first = await p.$eval('.vnl-pg[data-pg="new"] .vn-row', (r) => r.dataset.vn);
  await p.click(`.vnl-pg[data-pg="new"] [data-vplay="${first}"]`);
  await p.waitForFunction(() => document.querySelector('#vnlCntNew').textContent === '১', null, { timeout: 8000 });
  W = await sw();
  must(W.rowsNew.length === 2 && W.newBtn.cnt === '১' && W.fabBadge === '১', 'heard (80 %): still on the page; tab ১, the 🎙 badge ১');
  const ring = await p.evaluate((id) => { const b = document.querySelector(`.vnl-pg[data-pg="new"] [data-vplay="${id}"]`); return b && b.classList.contains('on') ? { bg: getComputedStyle(b).backgroundColor, ic: getComputedStyle(b).color, arc: getComputedStyle(b.querySelector('.vp-arc')).stroke, trk: getComputedStyle(b.querySelector('.vp-trk')).stroke, pause: b.querySelector('.vp-ic path').getAttribute('d').includes('h3.200') } : null; }, first);
  must(ring && ring.bg === 'rgb(245, 165, 36)' && ring.ic === 'rgb(18, 38, 63)' && ring.arc === 'rgb(30, 58, 95)' && ring.trk === 'rgb(255, 227, 168)' && ring.pause, 'playing: navy ⏸ on amber, navy ring on #FFE3A8');
  await p.screenshot({ path: path.join(OUT, 'b085-4-playing.png') });
  await p.waitForTimeout(2200);
  must((await sw()).rowsNew.length === 2, 'played to the end: still there');
  await p.click('#vnlSw [data-vf="all"]'); await p.waitForTimeout(400); await p.click('#vnlSw [data-vf="new"]'); await p.waitForTimeout(500);
  W = await sw();
  must(W.rowsNew.length === 1 && W.rowsNew[0] === 'মাল অর্ডার', 'after leaving the page: gone');
  await p.click('#crumbBack'); await home(); await p.waitForTimeout(400);
  must(/১টি শোনা বাকি/.test(await p.$eval('#vnCard .vnc-t small', (e) => e.textContent)), 'Home card: ১টি শোনা বাকি');

  step('7 · nothing left: empty শোনা বাকি + "সব নোট দেখুন" slides over; openers pick the page');
  await p.evaluate((id) => window.fl.call('svc.markVoiceNoteHeard', { id }), ids[1]);
  await hold(); await p.click('.vnf-menu [data-vm="all"]'); await p.waitForSelector('#vnlSw'); await p.waitForTimeout(400);
  W = await sw();
  must(W.pos === 1 && W.newBtn.cnt === '', 'none unheard: the 🎙 "সব নোট" opens on সব; no red count');
  await p.click('#vnlSw [data-vf="new"]'); await p.waitForTimeout(400);
  const em = await p.$eval('.vnl-pg[data-pg="new"] .vnl-empty', (e) => e.innerText);
  must(/কোনো নোট শোনা বাকি নেই/.test(em) && /সব নোট দেখুন/.test(em), 'empty: "কোনো নোট শোনা বাকি নেই" + "সব নোট দেখুন"');
  await p.click('.vnl-pg[data-pg="new"] [data-vgo="all"]'); await p.waitForTimeout(400);
  must((await sw()).pos === 1, 'the link slides to সব');

  step('8 · hold a row → মুছুন (undo); Android back from সব goes home');
  const victim = await p.$eval('.vnl-pg[data-pg="all"] .vn-row[data-vn^="old"]', (r) => r.dataset.vn);
  const vr = await p.$eval(`.vnl-pg[data-pg="all"] [data-vn="${victim}"] .vn-m`, (e) => { const r = e.getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2 }; });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: vr.x, y: vr.y }] }); await p.waitForTimeout(700); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(400);
  must(await p.$(`.vnr-wrap.open[data-vnw="${victim}"]`), 'hold: মুছুন slides out');
  must((await sw()).pos === 1, '(no page change)');
  await p.click(`[data-vndel="${victim}"]`); await p.waitForTimeout(600);
  must(!(await p.$(`.vnl-pg[data-pg="all"] [data-vn="${victim}"]`)) && (await sw()).allBtn.cnt === '১৫', 'deleted: ১৫ left');
  await p.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
  await p.evaluate(() => history.back()); await p.waitForTimeout(700);
  must((await p.evaluate(() => document.documentElement.dataset.tab)) === 'counter', 'Android back from সব: Home (not the other page)');
  await home();

  step('9 · every play button amber with a navy icon (Home card, list, note, baki rows/sheets, naming queue); 🎙 unchanged');
  const V = wav(3);
  await p.evaluate(async (v) => { await window.fl.call('svc.createQuickBaki', { amount: 3600, amountSale: true, amountName: 'x', paid: 0, tag: '', voice: v, voiceMs: 3000 }); }, V);
  await p.goto('file://' + APP); await unlock(); await p.waitForTimeout(800);
  const amber = (sel) => p.evaluate((s) => [...document.querySelectorAll(s)].filter((b) => b.getBoundingClientRect().height).map((b) => { const c = getComputedStyle(b); return c.backgroundColor + '|' + c.color; }), sel);
  const isAmber = (a) => a.length > 0 && a.every((x) => x === 'rgb(245, 165, 36)|rgb(18, 38, 63)');
  let A = await amber('#v-counter button.vp');
  must(isAmber(A), `Home: ${A.length} play buttons amber/navy (card + baki)`);
  const fabB = await p.$eval('#vnfBtn', (b) => getComputedStyle(b).backgroundColor);
  must(fabB === 'rgb(255, 255, 255)', 'the floating 🎙 stays white');
  await p.click('#seeAllTx'); await p.waitForSelector('#hvList [data-vplay]', { timeout: 20000 }); await p.waitForTimeout(300);
  A = await amber('#hvList button.vp'); must(isAmber(A), `History: ${A.length} amber`);
  await toTab('khata'); await p.waitForTimeout(900);
  /* since b101 the nameless baki rows (with their players) sit behind the collapsed header */
  if (await p.$('#kqToggle')) { await p.click('#kqToggle'); await p.waitForTimeout(500); }
  A = await amber('#v-khata button.vp'); must(isAmber(A), `খাতা: ${A.length} amber`);
  await toTab('counter'); await p.waitForTimeout(500);
  if (!(await p.$('#vnCard.open'))) { await p.click('#vnCardH'); await p.waitForTimeout(450); }
  await p.click('#vnCard .vnc-more [data-vnc] .vn-m'); await p.waitForSelector('.vpbar-note'); await p.waitForTimeout(300);
  A = await amber('.vpbar-note button.vp'); must(isAmber(A) && (await p.$eval('.vpbar-note button.vp', (b) => Math.round(b.getBoundingClientRect().width))) === 56, 'note screen: 56dp amber');
  const qs = await p.evaluate(() => { const out = []; for (const c of ['cdq-play', 'wv-play']) { const b = document.createElement('button'); b.className = c; document.body.appendChild(b); const s = getComputedStyle(b); out.push(s.backgroundColor + '|' + s.color); b.remove(); } return out; });
  must(isAmber(qs), 'the naming-queue and the who-sheet players: amber/navy');

  step('10 · 360/412 · light/night · bn/en');
  for (const [vw, vh] of [[360, 780], [412, 915]]) for (const theme of ['light', 'dark']) for (const lang of ['bn', 'en']) {
    await p.setViewportSize({ width: vw, height: vh });
    await p.evaluate(async ([th, lg]) => { await window.fl.call('local.set', { theme: th, lang: lg }); }, [theme, lang]); await p.waitForTimeout(1500);
    await p.goto('file://' + APP); await unlock(); await p.waitForSelector('#vnCard');
    const tag = `${vw}x${vh}-${theme === 'light' ? 'day' : 'night'}-${lang}`;
    if (!(await p.$('#vnCard.open'))) { await p.click('#vnCardH'); await p.waitForTimeout(450); }
    H = await head();
    must(H.shown && H.order && H.txt === (lang === 'bn' ? 'সব দেখুন ›' : 'See all ›'), `${tag}: "${H.txt}"`);
    must(await p.$eval('#vnCard .vnc-t small', (e) => e.scrollWidth <= e.clientWidth + 1), `${tag}: the count line is whole`);
    const pl = await p.evaluate(() => { const b = document.querySelector('#vnCard button.vp'); const c = getComputedStyle(b); return c.backgroundColor + '|' + c.color; });
    must(pl === (theme === 'dark' ? 'rgb(255, 185, 56)|rgb(18, 38, 63)' : 'rgb(245, 165, 36)|rgb(18, 38, 63)'), `${tag}: play ${pl}`);
    await p.screenshot({ path: path.join(OUT, `b085-${tag}-1.png`) });
    await p.click('#vnCardSA'); await p.waitForSelector('#vnlSw'); await p.waitForTimeout(400);
    W = await sw();
    must(W.band === W.bar && W.allBtn.label === (lang === 'bn' ? 'সব' : 'All') && W.newBtn.label === (lang === 'bn' ? 'শোনা বাকি' : 'Not heard'), `${tag}: switch "${W.newBtn.label}" · "${W.allBtn.label}"`);
    const sh = await p.evaluate(() => { const s = document.querySelector('#vnlSw'); return s.scrollWidth <= s.clientWidth + 1 && [...s.querySelectorAll('button')].every((b) => b.scrollWidth <= b.clientWidth + 1); });
    must(sh, `${tag}: the labels fit`);
    if (theme === 'dark') {
      const ring = await p.evaluate(() => { const b = document.createElement('button'); b.className = 'vp on'; b.innerHTML = '<svg class="vp-ring"><circle class="vp-trk"/><circle class="vp-arc"/></svg>'; document.body.appendChild(b); const r = getComputedStyle(b.querySelector('.vp-arc')).stroke + '|' + getComputedStyle(b.querySelector('.vp-trk')).stroke; b.remove(); return r; });
      must(ring === 'rgb(244, 247, 251)|rgb(74, 58, 26)', `${tag}: night ring #F4F7FB on #4A3A1A`);
    }
    await p.screenshot({ path: path.join(OUT, `b085-${tag}-2.png`) });
    B = await pgBox();
    await touch(line(B.x + B.w * 0.85, B.y + 200, B.x + B.w * 0.15, B.y + 205, 10), 20); await p.waitForTimeout(400);
    must((await sw()).pos === 1, `${tag}: swipe → সব`);
    await p.screenshot({ path: path.join(OUT, `b085-${tag}-3.png`) });
  }
  await p.evaluate(() => window.fl.call('local.set', { theme: 'light', lang: 'bn' }));
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await browser.close();
}
main().then(() => { console.log('\nb085 passed'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
