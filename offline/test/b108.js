#!/usr/bin/env node
/*
 * b108 — polish: the mic rests tucked on the list screens; the header under 340dp; whole taka everywhere; night blues;
 *   "আজ চাইতে হবে" count badge; the khata reminder short form; the camera card title; "ক্যাশ" tag contrast; reminder pill tap area.
 *   Every check in Bangla and English, light and night, 320 and 360dp, normal and large text.
 *   node test/b108.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-108-'));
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
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'standard', days: 900, maxDevices: 9 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const errs = []; global.__errs = errs;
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
  await ctx.addInitScript(() => {
    const K = 'fl.test.rm';
    const load = () => { try { return JSON.parse(localStorage.getItem(K) || '{}'); } catch (e) { return {}; } };
    const save = (o) => { try { localStorage.setItem(K, JSON.stringify(o)); } catch (e) { /* */ } };
    window.__rmState = () => load();
    window.__flRemind = (what, o) => {
      const st = load(); st.plans = st.plans || []; st.tests = st.tests || []; st.asks = st.asks || 0;
      const status = { notifications: st.notif !== false, exact: false, battery: false, maker: 'xiaomi', sdk: 34, scheduled: 0 };
      if (what === 'plan') { st.plans.push(o); st.plans = st.plans.slice(-4); }
      if (what === 'test') st.tests.push(o);
      if (what === 'ask') st.asks++;
      if (what === 'later') { const l = st.later || []; st.later = []; save(st); return { list: l }; }
      save(st); return status;
    };
    window.__flShareImage = (x) => { const st = load(); (st.shares = st.shares || []).push(x); save(st); };
    window.__flOpenUrl = (u) => { const st = load(); (st.urls = st.urls || []).push(u); save(st); };
  });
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

  const F = (name, a) => p.evaluate(([n, x]) => window.fl.call(n, x), [name, a || {}]);
  const shot = (n) => p.screenshot({ path: path.join(OUT, `b108-${n}.png`) });
  const sleep = (ms) => p.waitForTimeout(ms);
  const dlgOpen = () => p.waitForFunction(() => { const d = document.querySelector('#dlg'); return d && d.open && !d.classList.contains('closing'); }, null, { timeout: 8000 });
  const closeDlg = () => p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  const setTS = async (ts, w, h, lang, theme) => { await p.setViewportSize({ width: w, height: h }); await p.evaluate(async ([a, l, th]) => { await window.fl.call('local.set', { textSize: a, lang: l, theme: th }); }, [ts, lang, theme]); await sleep(900); };
  // page helpers: contrast, "is this text cut", effective background
  const helpers = () => p.evaluate(() => {
    if (window.__c) return;
    const rgb = (c) => { if (/^color\(srgb/.test(c)) { const m = c.match(/[\d.]+/g).map(Number); return [m[0] * 255, m[1] * 255, m[2] * 255, m[3] === undefined ? 1 : m[3]]; } const m = (c.match(/[\d.]+/g) || []).map(Number); return [m[0] || 0, m[1] || 0, m[2] || 0, m[3] === undefined ? 1 : m[3]]; };
    const lum = (c) => { const [r, g, b] = rgb(c).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (rgb(c)[3] > 0.5) return c; } return document.documentElement.dataset.theme === 'dark' ? 'rgb(13, 21, 32)' : 'rgb(255, 255, 255)'; };
    const contrast = (el) => { const a = lum(getComputedStyle(el).color), b = lum(bgOf(el)); return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100; };
    const cut = (el) => { if (!el || !el.offsetWidth) return false; const r = el.getBoundingClientRect(); if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).textOverflow !== 'ellipsis') return true; const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n; while ((n = tw.nextNode())) { if (!n.textContent.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(n); for (const x of rg.getClientRects()) if (x.right > r.right + 0.5 || x.left < r.left - 0.5) return true; } return false; };
    window.__c = { contrast, cut, bgOf };
  });

  // ---------- the shop's day ----------
  step('seed: a sale with paisa profit, cash and baki today, reminders (2 missed, 1 tomorrow 4:48 PM)');
  const seed = await p.evaluate(async () => {
    const f = window.fl.call, real = Date.now, DAY = 86400000, now = real();
    const when = async (ts, fn) => { Date.now = () => ts; try { return await fn(); } finally { Date.now = real; } };
    const pr = await f('svc.saveProduct', { name: 'সাবান', nameEn: 'Soap', price: 20000, cost: 9212 });
    await f('svc.createSale', { customerId: 'cash-sale', items: [{ productId: pr.id, name: 'সাবান', qty: 1, price: 20000 }], paid: 20000, method: 'cash' });
    const c = async (name, page) => (await f('svc.createCustomer', { name, phone: '0171100' + String(4000 + page), pageNo: page })).id;
    const a = await c('আয়েশা আক্তার', 41), b = await c('রফিক মিয়া', 42), m = await c('মনির হোসেন', 43);
    for (const [id, amt] of [[a, 54000], [b, 32000], [m, 21000]]) await when(now - 3 * DAY, () => f('svc.createSale', { customerId: id, items: [{ name: 'চাল', qty: 1, price: amt }], paid: 0, method: 'cash' }));
    await f('svc.createSale', { customerId: m, items: [{ name: 'ডাল', qty: 1, price: 12000 }], paid: 0, method: 'cash' }); // a baki today (a reminder pill on Home)
    await when(now - 3 * DAY, () => f('svc.addReminder', { customerId: a, at: now - 2 * DAY }));
    await when(now - 3 * DAY, () => f('svc.addReminder', { customerId: b, at: now - DAY }));
    const t = new Date(); t.setDate(t.getDate() + 1); t.setHours(16, 48, 0, 0);
    await f('svc.addReminder', { customerId: m, at: t.getTime() });
    const rep = await f('svc.report', {}).catch(() => null);
    return { a, b, m };
  });
  must(!!seed.m, 'seeded');
  const combos = [];
  for (const lang of ['bn', 'en']) for (const theme of ['light', 'dark']) for (const [w, h] of [[320, 640], [360, 780]]) for (const ts of ['m', 'l']) combos.push({ lang, theme, w, h, ts });
  const tag = (c) => `${c.lang} ${c.theme} ${c.w} ${c.ts}`;

  for (const c of combos.filter((x) => !process.env.ONLY || tag(x) === process.env.ONLY)) {
    step(tag(c));
    await setTS(c.ts, c.w, c.h, c.lang, c.theme); await helpers();
    // ---- Home: 2 header, 7 camera card, 8 cash pill, 9 reminder pills
    await toTab('counter'); await p.waitForSelector('#homeReceive'); await sleep(500);
    const H = await p.evaluate(() => {
      const cp = document.querySelector('#crumbPage'), cd = document.querySelector('#crumbDate'), ub = document.querySelector('#userBox');
      const dShown = !!(cd && cd.offsetWidth && cd.textContent.trim());
      const inl = [...cp.querySelectorAll('*')].filter((e) => e.offsetWidth && !/^inline$/.test(getComputedStyle(e).display) && !e.matches('svg, svg *, img')).map((e) => e.className || e.tagName);
      const cr = cp.getBoundingClientRect();
      const over = (dShown && cr.right > cd.getBoundingClientRect().left + 0.5) || (ub && ub.offsetWidth && cr.right > ub.getBoundingClientRect().left + 0.5);
      const ell = cp.scrollWidth > cp.clientWidth + 1;
      const R = (e) => (e ? (({ left, right }) => `${Math.round(left)}-${Math.round(right)}`)(e.getBoundingClientRect()) : '');
      const name = { txt: cp.textContent.trim(), ell, to: getComputedStyle(cp).textOverflow, ws: getComputedStyle(cp).whiteSpace, inl, geo: `crumbs ${R(cp.parentElement)} (${getComputedStyle(cp.parentElement).display}) page ${R(cp)} sw ${cp.scrollWidth}/${cp.clientWidth} date ${R(cd)} user ${R(ub)}` };
      const cam = document.querySelector('#camDrawer'), ttl = document.querySelector('#cdTitle'), btn = document.querySelector('#cdSwitch');
      const camR = ttl && ttl.offsetWidth ? { cut: window.__c.cut(ttl), lines: Math.round(ttl.getBoundingClientRect().height / parseFloat(getComputedStyle(ttl).lineHeight)), btnCut: btn && btn.offsetWidth ? window.__c.cut(btn) || btn.scrollWidth > btn.clientWidth + 1 : false, shrink: btn ? getComputedStyle(btn).flexShrink : '', btnIn: !btn || btn.getBoundingClientRect().right <= cam.getBoundingClientRect().right + 0.5, txt: ttl.textContent } : null;
      const cash = [...document.querySelectorAll('.ts-pill.cash, .fd-pill.cash')].filter((e) => e.offsetWidth).map((e) => window.__c.contrast(e));
      return { w: innerWidth, dShown, over, name, cam: camR, cash };
    });
    must(c.w >= 340 || !H.dShown, `2 · ${tag(c)}: under 340dp no date (${H.dShown ? 'date shown' : 'no date'})`);
    must(!H.over && (!H.name.ell || (H.name.to === 'ellipsis' && H.name.ws === 'nowrap' && !H.name.inl.length)), `2 · the shop name "${H.name.txt}" ${H.name.ell ? 'ends with …' : 'fits'}, not under the date ${H.name.inl.length ? JSON.stringify(H.name.inl) : ''}${H.over ? ' ' + H.name.geo : ''}`);
    if (H.cam) must(!H.cam.cut && H.cam.lines <= 2 && !H.cam.btnCut && H.cam.shrink === '0' && H.cam.btnIn, `7 · camera card "${H.cam.txt}": ${H.cam.lines} line(s), the button whole and not shrinking`);
    must(H.cash.length && H.cash.every((x) => x >= 4.5), `8 · Home "ক্যাশ" pill contrast ${H.cash.join(', ')}`);
    const nPills = await p.evaluate(() => { const e = [...document.querySelectorAll('.rm-pill')].find((x) => x.offsetWidth); if (e) e.scrollIntoView({ block: 'center' }); return document.querySelectorAll('.rm-pill').length; }); await sleep(400);
    const pills = await p.evaluate(() => {
      const fab = document.querySelector('#vnFab'), fr = fab && !fab.classList.contains('hidden') ? fab.getBoundingClientRect() : null, top = document.querySelector('.topbar').getBoundingClientRect().bottom, nav = document.querySelector('#nav'), bot = nav ? nav.getBoundingClientRect().top : innerHeight;
      return [...document.querySelectorAll('.rm-pill')].filter((e) => e.offsetWidth).map((e) => {
        const r = e.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const pts = [[cx - 19.5, cy], [cx + 19.5, cy], [cx, cy - 17.5], [cx, cy + 17.5], [cx - 19.5, cy - 17.5], [cx + 19.5, cy + 17.5]];
        if (cy - 18 < top || cy + 18 > bot || pts.some(([x, y]) => x < 0 || x > innerWidth || (fr && x >= fr.left && x <= fr.right && y >= fr.top && y <= fr.bottom))) return null;
        const hits = pts.map(([x, y]) => { const el = document.elementFromPoint(x, y); return !!(el && el.closest('.rm-pill') === e); });
        return { h: e.offsetHeight, hits: hits.every(Boolean), miss: pts.filter((x, i) => !hits[i]).map((q) => q.map(Math.round)) };
      }).filter(Boolean);
    });
    must(pills.length >= 1 && pills.every((x) => x.hits && x.h <= 27), `9 · (${nPills}) reminder pills look ${pills.map((x) => x.h).join('/')}px tall, tap area ≥ 40×36 ${pills.filter((x) => !x.hits).length ? JSON.stringify(pills) : ''}`);
    if (c.w === 320 && c.ts === 'l') await shot(`home-${c.lang}-${c.theme}`);
    // ---- Khata list: 5 "আজ চাইতে হবে", 6 the reminder line
    await toTab('khata'); await p.waitForSelector('.kp-list'); await sleep(500);
    const K = await p.evaluate(() => {
      const card = document.querySelector('#kpToday'), tt = card && card.querySelector('.kt-t'), n = card && card.querySelector('.kt-n');
      const cr = card ? card.getBoundingClientRect() : null;
      const rows = [...document.querySelectorAll('.kp-row .kp-rem:not(.miss) span')].filter((e) => e.offsetWidth).map((e) => ({ t: e.textContent, cut: e.scrollWidth > e.clientWidth + 1 || window.__c.cut(e.parentElement) }));
      return { title: tt ? tt.innerText.replace(/\s+/g, ' ') : '', cut: !tt || window.__c.cut(tt.querySelector('span')) || window.__c.cut(n) || n.getBoundingClientRect().right > cr.right, badge: n ? n.textContent : '', rows };
    });
    must(K.title && !K.cut && (c.lang === 'bn' ? K.badge === '২ জন' : K.badge === '2 people'), `5 · "${K.title}": title and the count badge "${K.badge}" whole`);
    must(K.rows.length >= 1 && K.rows.every((x) => !x.cut) && K.rows.some((x) => (c.lang === 'bn' ? /^কাল ৪:৪৮$/ : /^Tmrw 4:48 PM$/).test(x.t)), `6 · khata reminder line ${K.rows.map((x) => `"${x.t}"`).join(' ')} not cut`);
    if (c.w === 320 && c.ts === 'l') await shot(`khata-${c.lang}-${c.theme}`);
    // ---- 4 night: the new-customer strip link
    if (c.theme === 'dark') {
      await p.click('#kpNew'); await p.waitForSelector('#knOld b'); await sleep(300);
      const k = await p.evaluate(() => { const b = document.querySelector('#knOld b'); return { col: getComputedStyle(b).color, c: window.__c.contrast(b) }; });
      must(k.col === 'rgb(140, 184, 255)' && k.c >= 4.5, `4 · night "যোগ করুন ›" ${k.col}, contrast ${k.c}`);
      await closeDlg(); await sleep(300);
    }
    // ---- See all (the list of entries): 8 cash tags, 9 pills
    await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); }); await toTab('counter'); await sleep(300);
    await p.evaluate(() => { const b = document.querySelector('#fdSeeAll') || document.querySelector('#seeAllTx'); b.click(); });
    await p.waitForFunction(() => !document.querySelector('#v-history').classList.contains('hidden') && document.querySelector('#v-history .htag'), null, { timeout: 8000 }); await sleep(400);
    const SA = await p.evaluate(() => ({ cash: [...document.querySelectorAll('#v-history .htag.cash, #v-history .txtag.cash')].filter((e) => e.offsetWidth).map((e) => window.__c.contrast(e)) }));
    must(SA.cash.length && SA.cash.every((x) => x >= 4.5), `8 · See all "ক্যাশ" tag contrast ${SA.cash.join(', ')}`);
    // ---- Reports: 3 whole taka
    await toTab('reports'); await sleep(1200);
    const R = await p.evaluate(() => {
      const v = document.querySelector('#v-reports'), txt = v.innerText;
      const paisa = (txt.match(/৳\s?[0-9০-৯,]+\.[0-9০-৯]{2}(?![0-9০-৯])/g) || []).concat([...v.querySelectorAll('.num, td, b, strong')].map((e) => e.textContent.trim()).filter((x) => /^[−-]?\s?৳?\s?[0-9০-৯,]+\.[0-9০-৯]{2}$/.test(x)));
      return { paisa, has108: /(৳|\s|^)(১০৮|108)(?![0-9০-৯.,])/m.test(txt) };
    });
    must(!R.paisa.length && R.has108, `3 · Reports in whole taka (profit ৳১০৭.৮৮ → ১০৮) ${R.paisa.length ? JSON.stringify(R.paisa.slice(0, 5)) : ''}`);
    if (c.w === 320 && c.ts === 'l') await shot(`reports-${c.lang}-${c.theme}`);
    // ---- 4 night: Help headings
    if (c.theme === 'dark') {
      await p.evaluate(() => window.__fl.help()); await p.waitForSelector('#dlg[open] .help h3'); await sleep(300);
      const hh = await p.evaluate(() => [...document.querySelectorAll('.help h3, .help-tour b, .help-call b')].filter((e) => e.offsetWidth).map((e) => ({ col: getComputedStyle(e).color, c: window.__c.contrast(e) })));
      must(hh.length >= 5 && hh.every((x) => x.c >= 4.5) && hh.filter((x) => x.col === 'rgb(140, 184, 255)').length >= 5, `4 · night Help headings ${[...new Set(hh.map((x) => `${x.col} ${x.c}`))].join(' | ')}`);
      if (c.w === 360 && c.ts === 'm') await shot(`help-${c.lang}-night`);
      await closeDlg(); await sleep(300);
    }
  }

  if (process.env.ONLY) { console.log('(only ' + process.env.ONLY + ')'); process.exit(errs.length ? 1 : 0); }
  // ---------- 1 · the mic rests tucked on the list screens ----------
  step('1 · the mic on the list screens');
  for (const c of [{ lang: 'bn', theme: 'light', w: 360, h: 780, ts: 'm' }, { lang: 'en', theme: 'dark', w: 320, h: 640, ts: 'l' }]) {
    await setTS(c.ts, c.w, c.h, c.lang, c.theme);
    const mic = () => p.evaluate(() => { const f = document.querySelector('#vnFab'), b = f && f.querySelector('.vnf-b'); if (!f || f.classList.contains('hidden') || !b) return null; const r = b.getBoundingClientRect(); return { rested: f.classList.contains('rested'), shown: Math.round((Math.max(0, Math.min(innerWidth, r.right) - Math.max(0, r.left)) / r.width) * 100) / 100, op: +getComputedStyle(b).opacity, rec: f.classList.contains('rec'), top: Math.round(f.getBoundingClientRect().top), side: f.dataset.side }; });
    for (const tb of ['counter', 'khata', 'reports']) {
      await toTab(tb); await sleep(700);
      const m = await mic();
      must(m && m.rested && m.shown > 0.3 && m.shown < 0.5 && Math.abs(m.op - 0.85) < 0.02, `${tag(c)} ${tb}: at rest tucked, ${Math.round(m.shown * 100)}% shows, opacity ${m.op}`);
    }
    await toTab('counter'); await p.evaluate(() => document.querySelector('#fdSeeAll, #seeAllTx').click()); await p.waitForFunction(() => !document.querySelector('#v-history').classList.contains('hidden')); await sleep(700);
    must((await mic()).rested, `${tag(c)} See all: at rest tucked`);
    await toTab('settings'); await sleep(700);
    let m = await mic();
    must(m && !m.rested && m.shown > 0.99 && m.op === 1, `${tag(c)} Settings: unchanged (fully shown)`);
    await toTab('khata'); await p.waitForSelector('.kp-list'); await sleep(700);
    const before = await mic();
    if (c.lang === 'bn') await shot('mic-rested-khata');
    const tap = () => p.evaluate(() => { const b = document.querySelector('#vnfBtn'), r = b.getBoundingClientRect(), x = Math.min(innerWidth - 4, r.right - 6), y = r.top + r.height / 2;
      for (const ty of ['pointerdown', 'pointerup']) b.dispatchEvent(new PointerEvent(ty, { bubbles: true, clientX: x, clientY: y, pointerId: 9, isPrimary: true, button: 0 })); });
    await tap(); await sleep(400);
    m = await mic();
    must(!m.rested && m.shown > 0.99 && !m.rec && !(await p.$('#dlg[open]')) && m.top === before.top && m.side === before.side, `${tag(c)} a tap brings it out fully (no recording, same edge and height)`);
    await sleep(2500);
    // a touch that is not a tap (put down, then the finger slides off): no recording, but it counts as a touch
    await p.evaluate(() => { const b = document.querySelector('#vnfBtn'), r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerId: 10, isPrimary: true, button: 0 }));
      b.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, clientX: x, clientY: y, pointerId: 10, isPrimary: true })); });
    await sleep(3400);
    m = await mic();
    must(m && !m.rested, `${tag(c)} a touch starts the 4 s again (still out after 3 s)`);
    await sleep(1600);
    m = await mic();
    must(m && m.rested && m.top === before.top && m.side === before.side, `${tag(c)} 4 s with no touch: tucked again, at the same place`);
  }

  if (errs.length) throw new Error('FAILED: console errors: ' + errs.slice(0, 4).join(' | '));
  console.log('\nb108 PASSED');
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error('page errors:', global.__errs.slice(0, 5)); process.exit(1); });
