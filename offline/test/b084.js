#!/usr/bin/env node
/*
 * b084 — the permanent "ভয়েস নোট" card on Home: collapsed (the latest note) / expanded in place (3 notes,
 * সব নোট দেখুন, নতুন নোট), live counts = the floating button's badge, staff without the permission see none.
 *   node test/b084.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-84-'));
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

  step('1 · no notes: no card; record one: the card appears with it');
  await p.waitForSelector('#vnFab:not(.hidden)', { timeout: 15000 });
  must(!(await cardOf()), 'no notes: no card on Home');
  await record(2);
  let C = await cardOf();
  console.log('   ', JSON.stringify(C));
  must(C && C.sub === '১টি শোনা বাকি · মোট ১টি' && C.badge === '১' && C.fab === '১' && C.chev === '›' && !C.open, `the card: "${C && C.sub}", badge ১ (the floating button ১ too), collapsed ›`);
  must(C.rows.length === 1 && C.rows[0].name === 'নাম নেই' && /^শেষ নোট · /.test(C.rows[0].sub) && C.rows[0].chip === 'নতুন' && C.rows[0].playLeft, `the latest note: ▶ on the left · "${C.rows[0].name}" · "${C.rows[0].sub}" · ${C.rows[0].chip}`);
  must(C.gap === 8 && C.afterJoma && C.beforeFeed && C.border === 'rgb(245, 208, 138) 0px 0px 0px 1.5px inset' && C.radius === '16px' && C.bg === 'rgb(255, 255, 255)' && C.ic === 'rgb(255, 241, 218) rgb(184, 110, 0)', `after বাকি আদায় (8dp), before সব লেনদেন; white, 1.5dp #F5D08A, 16dp; mic tile #FFF1DA / #B86E00`);

  step('2 · more notes; collapsed on 360×780 the "সব লেনদেন" title still shows without scrolling');
  for (let i = 0; i < 3; i++) await record(1.6);
  C = await cardOf();
  must(C.sub === '৪টি শোনা বাকি · মোট ৪টি' && C.badge === '৪' && C.fab === '৪', `"${C.sub}", badge ৪ = the floating button's`);
  const T = await p.evaluate(() => { const t = document.querySelector('#homeFeed .fd-th').getBoundingClientRect(), n = document.querySelector('#nav').getBoundingClientRect(); return { b: Math.round(t.bottom), nav: Math.round(n.top) }; });
  must(T.b <= T.nav && C.h <= 150, `the card ${C.h}px collapsed; "সব লেনদেন" ends at ${T.b} (nav ${T.nav})`);
  await p.screenshot({ path: path.join(OUT, 'b084-1-collapsed.png') });

  step('3 · ▶ on the card plays right there; to the end → heard: the count drops on the card and the button');
  const latest = C.rows[0].id;
  await p.click(`#vnCard .vnc-one [data-vplay="${latest}"]`); await p.waitForTimeout(500);
  must(await p.evaluate(() => !!document.querySelector('#vnCard [data-vplay].on') && !document.querySelector('#v-notes:not(.hidden)') && !document.querySelector('#dlg[open]')), 'plays on Home (nothing opens)');
  await p.waitForFunction(() => !document.querySelector('[data-vplay].on'), null, { timeout: 15000 });
  await p.waitForFunction(() => /^৩টি/.test((document.querySelector('.vnc-t small') || {}).textContent || ''), null, { timeout: 6000 }).catch(() => {});
  C = await cardOf();
  must(C.sub === '৩টি শোনা বাকি · মোট ৪টি' && C.badge === '৩' && C.fab === '৩' && C.rows[0].chip === '', `"${C.sub}", badges ৩ / ৩, the note's chip gone`);

  step('4 · tap the header: it opens in place (smooth) — 3 notes, unheard first; "সব নোট দেখুন (৪) ›", "🎙 নতুন নোট"');
  await p.click('#vnCardH'); await p.waitForTimeout(60);
  const midH = await p.evaluate(() => document.querySelector('#vnCardMore').getBoundingClientRect().height);
  await p.waitForTimeout(500);
  C = await cardOf();
  const fullH = await p.evaluate(() => document.querySelector('#vnCardMore').getBoundingClientRect().height);
  must(C.open && C.chev === '˄' && midH < fullH && /max-height/.test(await p.evaluate(() => getComputedStyle(document.querySelector('#vnCardMore')).transitionProperty)), `opens smoothly (${Math.round(midH)} → ${Math.round(fullH)}px), ˄`);
  must(C.rows.length === 3 && C.rows.slice(0, 3).every((r) => r.chip === 'নতুন') && C.rows.every((r) => r.playLeft && !/শেষ নোট/.test(r.sub)), `3 rows, the unheard ones first: ${C.rows.map((r) => r.chip || '—').join(' · ')}`);
  const foot = await p.evaluate(() => [document.querySelector('#vnCardAll').textContent.trim(), document.querySelector('#vnCardNew').textContent.trim()]);
  must(foot[0] === 'সব নোট দেখুন (৪) ›' && foot[1] === '🎙 নতুন নোট', `footer: "${foot[0]}" · "${foot[1]}"`);
  await p.screenshot({ path: path.join(OUT, 'b084-2-expanded.png') });
  // one at a time: two notes in the card
  await p.click(`#vnCardMore [data-vplay="${C.rows[0].id}"]`); await p.waitForTimeout(300);
  await p.click(`#vnCardMore [data-vplay="${C.rows[1].id}"]`); await p.waitForTimeout(300);
  const on = await p.evaluate(() => [...new Set([...document.querySelectorAll('[data-vplay].on')].map((b) => b.dataset.vplay))]);
  must(on.length === 1 && on[0] === C.rows[1].id, 'only one plays at a time');
  await toTab('khata'); await p.waitForTimeout(300);
  must(await p.evaluate(() => !document.querySelector('[data-vplay].on') && !(window.__flVoiceProg > 0)), 'leaving Home stops it');
  await toTab('counter'); await home(); await p.waitForTimeout(500);
  must((await cardOf()).open, 'still open while the app is open');
  await p.click('#vnCardAll'); await p.waitForSelector('#v-notes:not(.hidden) .vn-row');
  must(true, '"সব নোট দেখুন" → the ভয়েস নোট list');
  await p.click('#crumbBack'); await home(); await p.waitForTimeout(500);
  await p.click(`#vnCardMore [data-vnc="${C.rows[2].id}"] .vn-m`); await p.waitForSelector('#vnnTitle');
  must(await p.evaluate((id) => document.querySelector('.vpbar-note').dataset.vpc === id, C.rows[2].id), 'a tap on a row\'s text opens that note');
  await p.fill('#vnnTitle', 'মাল অর্ডার'); await p.waitForTimeout(900);
  await p.click('#crumbBack'); await home(); await p.waitForTimeout(700);
  C = await cardOf();
  must(C.sub === '২টি শোনা বাকি · মোট ৪টি', `opened → heard: "${C.sub}"`);
  await p.evaluate((id) => window.fl.call('svc.updateVoiceNote', { id, title: 'দিনের খরচ' }), latest); await p.waitForTimeout(900);
  C = await cardOf();
  must(C.rows.some((r) => r.name === 'দিনের খরচ'), `renamed: "দিনের খরচ" shows in the card at once (${C.rows.map((r) => r.name).join(' · ')})`);
  await p.click('#vnCardNew'); await p.waitForSelector('#vnfPill:not(.hidden)', { timeout: 8000 }); await p.waitForTimeout(1500);
  await p.click('#vnfStop'); await p.waitForSelector('.toast.vn-toast'); await p.waitForTimeout(900);
  C = await cardOf();
  must(C.sub === '৩টি শোনা বাকি · মোট ৫টি' && C.fab === '৩', '"🎙 নতুন নোট" records like the floating button; the card shows it at once (মোট ৫টি)');

  step('5 · all heard: "সব শোনা হয়েছে · মোট Nটি", no badge; deleting updates it; the 🎙 keeps off the card\'s ▶');
  await p.evaluate(async () => { for (const n of (await window.fl.call('svc.listVoiceNotes', { filter: 'new' })).notes) await window.fl.call('svc.markVoiceNoteHeard', { id: n.id }); });
  await p.waitForTimeout(900);
  C = await cardOf();
  must(C.sub === 'সব শোনা হয়েছে · মোট ৫টি' && !C.badge && !C.fab, `"${C.sub}", no badge (and none on the button)`);
  await p.evaluate(async (id) => { await window.fl.call('svc.deleteVoiceNote', { id }); }, C.rows[0].id); await p.waitForTimeout(900);
  must((await cardOf()).sub === 'সব শোনা হয়েছে · মোট ৪টি', 'a note deleted: মোট ৪টি');
  // drag the bubble to the left, level with the card's play buttons
  const pb = await p.$eval('#vnCardMore [data-vplay]', (b) => { const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await micOut();
  const fb = await p.$eval('#vnfBtn', (b) => { const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await p.mouse.move(fb.x, fb.y); await p.mouse.down(); for (let i = 1; i <= 10; i++) { await p.mouse.move(fb.x + ((pb.x - fb.x) * i) / 10, fb.y + ((pb.y - fb.y) * i) / 10); await p.waitForTimeout(16); } await p.mouse.up(); await p.waitForTimeout(500);
  await p.evaluate(() => { const v = document.querySelector('#v-counter'); v.scrollTop += 1; v.scrollTop -= 1; }); await p.waitForTimeout(400);
  const ov = await p.evaluate(() => { const f = document.querySelector('#vnFab').getBoundingClientRect(); return [...document.querySelectorAll('#vnHome [data-vplay]')].filter((b) => { const r = b.getBoundingClientRect(); return r.height && !(f.right < r.left || f.left > r.right || f.bottom < r.top || f.top > r.bottom); }).length; });
  await p.screenshot({ path: path.join(OUT, 'b084-3-bubble.png') });
  must(ov === 0, 'the floating 🎙 dropped on the card\'s ▶ column steps clear of them');

  step('6 · next start: collapsed again; staff without the permission see no card');
  await p.goto('file://' + APP); await unlock(); await p.waitForSelector('#vnCard'); await p.waitForTimeout(400);
  must(!(await cardOf()).open, 'a new app start: collapsed');
  await p.evaluate(async () => { await window.fl.call('svc.saveStaff', { name: 'রহিম', role: 'cashier', pin: '5678', active: 1 }); await window.fl.call('svc.saveSettings', { key: 'voicenotes', value: { staff: 'false' } }); });
  await p.waitForTimeout(3000);
  await p.goto('file://' + APP);
  await p.waitForFunction(() => /কাউন্টারে কে আছেন/.test(document.body.innerText), null, { timeout: 60000 });
  await p.getByText('রহিম', { exact: true }).first().click(); await p.waitForSelector('.pinpad');
  for (const k of ['5', '6', '7', '8', 'ok']) await p.click(`.pinpad [data-k="${k}"]`);
  await home(); await p.waitForTimeout(1200);
  must(!(await cardOf()) && !(await p.evaluate(() => { const f = document.querySelector('#vnFab'); return f && !f.classList.contains('hidden'); })), 'রহিম (staff, voice notes off): no card, no button');
  await p.goto('file://' + APP); await p.waitForFunction(() => /কাউন্টারে কে আছেন/.test(document.body.innerText), null, { timeout: 60000 });
  await p.getByText('করিম', { exact: true }).first().click(); await p.waitForSelector('.pinpad');
  for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`);
  await home();

  step('7 · 360×780 / 412×915 · light / night · Bangla / English');
  await p.evaluate(async () => { const n = (await window.fl.call('svc.listVoiceNotes', {})).notes[0]; await window.fl.call('svc.updateVoiceNote', { id: n.id, status: 'new' }); });
  for (const [vw, vh] of [[360, 780], [412, 915]]) for (const theme of ['light', 'dark']) for (const lang of ['bn', 'en']) {
    await p.setViewportSize({ width: vw, height: vh });
    await p.evaluate(async ([th, lg]) => { await window.fl.call('local.set', { theme: th, lang: lg }); }, [theme, lang]); await p.waitForTimeout(1500);
    await p.goto('file://' + APP); await p.waitForFunction(() => /কাউন্টারে কে আছেন|Who is (at|using) the counter/.test(document.body.innerText), null, { timeout: 60000 });
    await p.getByText('করিম', { exact: true }).first().click(); await p.waitForSelector('.pinpad');
    for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`);
    await home(); await p.waitForSelector('#vnCard'); await p.waitForTimeout(500);
    const tag = `${vw}x${vh}-${theme === 'light' ? 'day' : 'night'}-${lang}`;
    C = await cardOf();
    const T2 = await p.evaluate(() => { const t = document.querySelector('#homeFeed .fd-th').getBoundingClientRect(), n = document.querySelector('#nav').getBoundingClientRect(); return t.bottom <= n.top; });
    must(T2 && (lang === 'bn' ? C.sub === '১টি শোনা বাকি · মোট ৪টি' : C.sub === '1 not heard · 4 in all'), `${tag}: "${C.sub}"; "সব লেনদেন" in view`);
    if (theme === 'dark') must(C.bg === 'rgb(26, 38, 56)' && C.border === 'rgb(74, 58, 26) 0px 0px 0px 1.5px inset' && C.ic === 'rgb(74, 58, 26) rgb(255, 185, 56)', `${tag}: card #1A2638 / border #4A3A1A; tile #4A3A1A / mic #FFB938`);
    await p.screenshot({ path: path.join(OUT, `b084-${tag}-1.png`) });
    await p.click('#vnCardH'); await p.waitForTimeout(500);
    await p.screenshot({ path: path.join(OUT, `b084-${tag}-2.png`) });
  }
  await p.evaluate(() => window.fl.call('local.set', { theme: 'light', lang: 'bn' }));
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await browser.close();
}
main().then(() => { console.log('\nb084 passed'); process.exit(0); }).catch((e) => { console.error(e); process.exit(1); });
