#!/usr/bin/env node
/*
 * b110 — quantity × price under every item, as saved in that sale: the khata page (English / Bangla, light / night,
 *   320 / 360dp, normal / large text), cut lines struck with them, discount and round-off lines, old lines (names only),
 *   the price changed later (the old price stays), the sent page picture, the A4 print and the small receipt.
 *   node test/b110.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-110-'));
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
  // (the tablet part: the page as the Android app opens it — Capacitor native — at any width)
  await ctx.addInitScript(() => { try { if (localStorage.getItem('fl.test.cap') === '1' && !window.Capacitor) window.Capacitor = { isNativePlatform: () => true, Plugins: {} }; } catch (e) { /* */ } });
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

  const sleep = (ms) => p.waitForTimeout(ms);
  const setTS = async (ts, w, h, lang, theme) => { await p.setViewportSize({ width: w, height: h }); await p.evaluate(async ([a, l, th]) => { await window.fl.call('local.set', { textSize: a, lang: l, theme: th }); }, [ts, lang, theme]); await sleep(900); };

  step('seed: products, a 2-item sale, 1.5 kg, a discount, a payment, an amount-only sale, a cut line');
  const S0 = await p.evaluate(async () => {
    const f = window.fl.call;
    const rice = await f('svc.saveProduct', { nameEn: 'lal chal', name: 'লাল চাল', price: 8400, unit: 'kg' });
    const honey = await f('svc.saveProduct', { nameEn: 'lichu honey 250ml', name: 'লিচু মধু ২৫০ মিলি', price: 45000, unit: 'pcs' });
    const gur = await f('svc.saveProduct', { nameEn: 'Liquid gur', name: 'ঝোলা গুড়', price: 70000, unit: 'kg' });
    const c = await f('svc.createCustomer', { name: 'Greeen city Department', phone: '01878552455', pageNo: 1 });
    const id = (r) => (r && (r.id || r.entryId || (r.entry && r.entry.id))) || '';
    const s1 = await f('svc.createSale', { customerId: c.id, items: [{ productId: rice.id, name: 'lal chal', qty: 5, price: 8400 }, { productId: honey.id, name: 'lichu honey 250ml', qty: 1, price: 45000 }], paid: 0, method: 'cash' });
    const s2 = await f('svc.createSale', { customerId: c.id, items: [{ productId: gur.id, name: 'Liquid gur', qty: 1.5, price: 70000 }], paid: 0, method: 'cash' });
    const s3 = await f('svc.createSale', { customerId: c.id, items: [{ name: 'Soap bar', qty: 2, price: 50000, unit: 'pcs' }], discount: 2000, paid: 0, method: 'cash' });
    await f('svc.createPayment', { customerId: c.id, amount: 9000, method: 'cash' });
    await f('svc.createSale', { customerId: c.id, amount: 20000 });
    const s5 = await f('svc.createSale', { customerId: c.id, items: [{ name: 'ghee 250 gm', qty: 1, price: 70000, unit: 'pcs' }], paid: 0, method: 'cash' });
    await f('svc.voidEntry', { entryId: id(s5), reason: 'test' });
    // the price changes after the sale: the line keeps ৳84
    await f('svc.saveProduct', { id: rice.id, nameEn: 'lal chal', name: 'লাল চাল', price: 9000, unit: 'kg' });
    return { cid: c.id, s1: id(s1), s2: id(s2), s3: id(s3), s5: id(s5) };
  });
  must(S0.cid && S0.s1 && S0.s3 && S0.s5, `seeded ${JSON.stringify(S0)}`);
  const ST = await p.evaluate((cid) => window.fl.call('svc.khataStatement', { id: cid, from: 0 }), S0.cid);
  const r1 = ST.rows.find((r) => r.id === S0.s1), r3 = ST.rows.find((r) => r.id === S0.s3);
  must(r1.items[0].pr === 8400 && r1.items[0].u === 'kg' && r1.items[0].lt === 42000 && r1.items[1].lt === 45000 && r1.total === 87000, 'statement: each item with its saved unit, price and line total (৳84 even after the price became ৳90)');
  must(r3.disc === 2000 && r3.items.reduce((a, i) => a + i.lt, 0) - r3.disc + (r3.ro || 0) === r3.total, `the discount is passed, the items add up (${r3.items[0].lt} − ${r3.disc} = ${r3.total})`);

  const openPage = async () => { await toTab('khata'); await p.waitForSelector('.kp-list'); await p.evaluate((cid) => { const r = [...document.querySelectorAll('.kp-row')].find((x) => x.dataset.open === cid); r.click(); }, S0.cid); await p.waitForSelector('#kpgBar'); await p.waitForFunction(() => document.querySelector('.kpg-led .lr[data-ke]')); await sleep(500); };
  const rowsInfo = () => p.evaluate(() => [...document.querySelectorAll('.kpg-led .lr[data-ke]')].map((r) => {
    const c2 = r.querySelector('.c2'), c2r = c2.getBoundingClientRect(), qps = [...r.querySelectorAll('.kq-qp')];
    const cut = qps.some((q) => { const b = q.getBoundingClientRect(); return b.right > c2r.right + 0.5 || q.scrollWidth > q.clientWidth + 1; });
    const s3 = r.querySelector('.c3').getBoundingClientRect(), h3 = document.querySelector('.kpg-led .lh .c3').getBoundingClientRect();
    return { id: r.dataset.ke, names: [...r.querySelectorAll('.kq-n')].map((x) => x.textContent), qp: qps.map((q) => q.textContent.replace(/\s+/g, ' ').trim()), gave: r.querySelector('.c3').textContent.trim(), text: c2.textContent, cut, colOk: Math.abs(s3.right - h3.right) < 1, struck: !!r.querySelector('s.kw-t .kq-qp'), qpColor: qps[0] ? getComputedStyle(qps[0]).color : '', qpSize: qps[0] ? getComputedStyle(qps[0]).fontSize : '' };
  }));
  const WANT = { en: { s1: ['5 kg × ৳84 = ৳420', '1 pc × ৳450 = ৳450'], s2: ['1.5 kg × ৳700 = ৳1,050'], s3: ['2 pc × ৳500 = ৳1,000', 'Discount −৳20'], gave: '৳870' },
    bn: { s1: ['৫ কেজি × ৳৮৪ = ৳৪২০', '১টি × ৳৪৫০ = ৳৪৫০'], s2: ['১.৫ কেজি × ৳৭০০ = ৳১,০৫০'], s3: ['২টি × ৳৫০০ = ৳১,০০০', 'ছাড় −৳২০'], gave: '৳৮৭০' } };
  for (const lang of ['en', 'bn']) for (const theme of ['light', 'dark']) for (const [w, h] of [[320, 640], [360, 780]]) for (const ts of ['m', 'l']) {
    const tag = `${lang} ${theme} ${w} ${ts}`;
    step(`khata page · ${tag}`);
    await setTS(ts, w, h, lang, theme); await openPage();
    const R = await rowsInfo(), W = WANT[lang];
    const a = R.find((x) => x.id === S0.s1), b = R.find((x) => x.id === S0.s2), d = R.find((x) => x.id === S0.s3), cutRow = R.find((x) => x.id === S0.s5);
    must(a && JSON.stringify(a.qp) === JSON.stringify(W.s1) && a.names.length === 2 && a.gave.includes(W.gave), `2 items: ${a && a.names.join(' / ')} · ${a && a.qp.join(' | ')} · Baki given ${a && a.gave}`);
    must(b && JSON.stringify(b.qp) === JSON.stringify(W.s2), `1.5 kg: ${b && b.qp.join(' | ')}`);
    must(d && JSON.stringify(d.qp) === JSON.stringify(W.s3), `discount: ${d && d.qp.join(' | ')}`);
    must(cutRow && cutRow.struck && cutRow.qp.length === 1, `the cut line keeps its quantity × price line, struck (${cutRow && cutRow.qp.join('')})`);
    const others = R.filter((x) => ![S0.s1, S0.s2, S0.s3, S0.s5].includes(x.id));
    must(others.length >= 2 && others.every((x) => !x.qp.length), `payment and amount-only sale: no extra line (${others.length} rows)`);
    must(R.every((x) => !/undefined|NaN|× ৳0\b|× ৳০(?![০-৯])/.test(x.text)), 'no "undefined" or "× ৳0" anywhere');
    must(R.every((x) => !x.cut) && R.every((x) => x.colOk), 'every quantity × price line whole (wraps, never cut); the amount column stays aligned');
    must(a.qpSize === '11.5px' && a.qpColor === (theme === 'dark' ? 'rgb(154, 169, 188)' : 'rgb(107, 120, 136)'), `the small grey line: ${a.qpSize} ${a.qpColor}`);
    must(await p.evaluate(() => [...document.querySelectorAll('.kw-t .kq-n')].every((e) => { const c = getComputedStyle(e); return c.borderTopStyle === 'none' && c.backgroundColor === 'rgba(0, 0, 0, 0)'; })), 'no box around the items');
    if (w === 360 && ts === 'm') await p.screenshot({ path: path.join(OUT, `b110-khata-${lang}-${theme}.png`) });
    if (w === 320 && ts === 'l') await p.screenshot({ path: path.join(OUT, `b110-khata-${lang}-${theme}-320l.png`) });
  }

  step('old lines with no price saved: names only, no crash');
  await setTS('m', 360, 780, 'bn', 'light');
  await p.evaluate((sid) => { const orig = window.fl.call; window.__flOrigCall = orig; window.fl.call = async (n, a) => { const r = await orig(n, a); if (n === 'svc.khataStatement' && r && r.rows) for (const x of r.rows) if (x.id === sid) x.items = x.items.map((i) => ({ n: i.n, p: i.p, q: i.q })); return r; }; window.__flKpCold(); }, S0.s1);
  await openPage();
  { const R = await rowsInfo(), a = R.find((x) => x.id === S0.s1); must(a && !a.qp.length && /lal chal|লাল চাল/.test(a.text) && !/undefined|৳০|৳0/.test(a.text), `names only: "${a && a.text.trim()}"`); }
  await p.evaluate(() => { window.fl.call = window.__flOrigCall; window.__flKpCold(); });

  step('the sent page picture and the print show the same lines');
  { const url = await p.evaluate(async (cid) => { const r = await window.__flDraw.page(cid); return r instanceof Blob ? await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(r); }) : String(r); }, S0.cid); if (/^data:image/.test(url)) fs.writeFileSync(path.join(OUT, 'b110-sent-page.png'), Buffer.from(url.split(',')[1], 'base64')); else console.log('page returned', String(url).slice(0, 80)); }
  const texts = await p.evaluate(async (cid) => { const got = []; const o = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (s, ...r) { got.push(String(s)); return o.call(this, s, ...r); }; try { await window.__flDraw.page(cid); } finally { CanvasRenderingContext2D.prototype.fillText = o; } return got; }, S0.cid);
  must(['৫ কেজি × ৳৮৪ = ৳৪২০', '১টি × ৳৪৫০ = ৳৪৫০', '১.৫ কেজি × ৳৭০০ = ৳১,০৫০', 'ছাড় −৳২০'].every((s) => texts.some((x) => x.replace(/\s+/g, ' ').includes(s))), `sent page: ${texts.filter((x) => /×|ছাড়/.test(x)).join(' | ')}`);
  const rc = await p.evaluate(async (id) => { const got = []; const o = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (s, ...r) { got.push(String(s)); return o.call(this, s, ...r); }; try { await window.__flDraw.receipt(id, '58mm'); } finally { CanvasRenderingContext2D.prototype.fillText = o; } return got; }, S0.s1);
  must(rc.includes('৫ কেজি × ৳৮৪') && rc.includes('৳৪২০') && rc.includes('১টি × ৳৪৫০'), `small receipt: "qty × price" left, the line total right (${rc.filter((x) => /×/.test(x)).join(' | ')})`);
  const rc3 = await p.evaluate(async (id) => { const got = []; const o = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (s, ...r) { got.push(String(s)); return o.call(this, s, ...r); }; try { await window.__flDraw.receipt(id, '80mm'); } finally { CanvasRenderingContext2D.prototype.fillText = o; } return got; }, S0.s3);
  must(rc3.some((x) => /ছাড়/.test(x)) && rc3.includes('২টি × ৳৫০০'), 'small receipt with the discount line');
  // the A4 print (Print button: the statement)
  const a4 = await p.evaluate(async (cid) => { let html = ''; const o = window.fl.call; window.fl.call = async (n, a) => { if (n === 'print.html') { html = a.html; return true; } return o(n, a); }; try { const pg = document.querySelector('#kpgBar [data-act="stmt"]'); pg.click(); await new Promise((r) => setTimeout(r, 500)); document.querySelector('#kprMonth').click(); /* b124 */ await new Promise((r) => setTimeout(r, 1500)); document.querySelector('#stPrint').click(); await new Promise((r) => setTimeout(r, 800)); } finally { window.fl.call = o; } const d = document.querySelector('#dlg'); if (d.open) d.close(); return html; }, S0.cid);
  must(/৫ কেজি × ৳৮৪ = ৳৪২০/.test(a4) && /১.৫ কেজি × ৳৭০০ = ৳১,০৫০/.test(a4) && /ছাড় −৳২০/.test(a4), 'the A4 print: the same quantity × price lines and the discount');

  if (errs.length) throw new Error('FAILED: console errors: ' + errs.slice(0, 4).join(' | '));
  console.log('\nb110 PASSED');
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error('page errors:', global.__errs.slice(0, 5)); process.exit(1); });
