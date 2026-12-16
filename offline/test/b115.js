#!/usr/bin/env node
/*
 * b115 — the Add product form: the photo row with "Scan product" / "Take photo" / "From gallery", the barcode fixed
 *   above Cancel / Save; Scan product (one step: the front of the pack → a card → the form, "from scan" tags); the
 *   barcode sheet (the b107 reader on a real fake-camera EAN-13 video; a barcode another product has); Edit product.
 *   node test/b115.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-115-'));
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

// ---------- a real EAN-13, drawn as a camera would see it ----------
const ean = (b) => { const d = b.split('').map(Number); const s = d.reduce((a, x, i) => a + x * (i % 2 ? 3 : 1), 0); return b + ((10 - (s % 10)) % 10); };
const CODE = ean('894110058123');
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = L.map((x) => x.split('').reverse().map((c) => (c === '1' ? '0' : '1')).join(''));
const R = L.map((x) => x.split('').map((c) => (c === '1' ? '0' : '1')).join(''));
const PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
function modules(code) {
  const d = code.split('').map(Number), par = PAR[d[0]];
  let m = '101';
  for (let i = 1; i <= 6; i++) m += (par[i - 1] === 'L' ? L : G)[d[i]];
  m += '01010';
  for (let i = 7; i <= 12; i++) m += R[d[i]];
  return m + '101';
}
// check the table G (the left-hand "even" set = L reversed): G[0] must be 0100111
if (G[0] !== '0100111') throw new Error('EAN table');
/**
 * a 640×480 y4m (I420), 30 frames, as a phone camera sees a label: grey diagonal stripes, a white label with the bars,
 * 1.9 px a module (not whole pixels), tilted 5°, soft focus, low contrast, noise that changes every frame, and the shine
 * of a glossy pack across the middle of the bars. (Measured in Chrome on the 563×173 box picture: without TRY_HARDER
 * ZXing reads 0 of 20 frames, with it 15 of 20 — like the real camera.)
 */
function video(file, at, o = {}) {
  const W = 640, H = 480, mod = modules(CODE), mw = o.mw || 1.9, bw = mod.length * mw, bh = o.bh || 110, q = 10 * mw;
  const cx0 = at === 'centre' ? W / 2 : 14 + bw / 2 + q, cy0 = at === 'centre' ? H / 2 : 14 + bh / 2 + 10;
  const ang = ((o.tilt === undefined ? 5 : o.tilt) * Math.PI) / 180, ca = Math.cos(ang), sa = Math.sin(ang);
  const dark = o.dark || 78, white = o.white || 196;
  const glare = o.glare === undefined ? 70 : o.glare;
  const scene = (x, y) => {
    const u = (x - cx0) * ca + (y - cy0) * sa + bw / 2, v = -(x - cx0) * sa + (y - cy0) * ca + bh / 2; // label coordinates
    if (u >= -q && u < bw + q && v >= -10 && v < bh + 10) {
      const c = u >= 0 && u < bw && v >= 0 && v < bh && mod[Math.floor(u / mw)] === '1' ? dark : white;
      const g = glare ? Math.max(0, 1 - Math.abs(v - bh / 2) / (glare / 2)) : 0; // shine on a glossy pack, across the middle
      return c + (250 - c) * Math.min(1, g * 1.6);
    }
    return ((x + y) >> 4) & 1 ? 112 : 160; // the striped background
  };
  const base = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let t = 0; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) t += scene(x + (i + 0.5) / 3, y + (j + 0.5) / 3); base[y * W + x] = t / 9; }
  // soft focus: a box blur, twice, each way
  const blur = (a, r) => { const b = new Float32Array(a.length); for (let pass = 0; pass < 2; pass++) { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let t = 0, n = 0; for (let k = -r; k <= r; k++) { const xx = x + k; if (xx >= 0 && xx < W) { t += a[y * W + xx]; n++; } } b[y * W + x] = t / n; } for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let t = 0, n = 0; for (let k = -r; k <= r; k++) { const yy = y + k; if (yy >= 0 && yy < H) { t += b[yy * W + x]; n++; } } a[y * W + x] = t / n; } } return a; };
  blur(base, o.blur === undefined ? 1 : o.blur);
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const frames = [];
  for (let f = 0; f < 30; f++) {
    const Y = Buffer.alloc(W * H), nz = o.noise === undefined ? 14 : o.noise;
    for (let k = 0; k < W * H; k++) Y[k] = Math.max(16, Math.min(235, Math.round(base[k] + (rnd() - 0.5) * nz)));
    frames.push(Buffer.concat([Buffer.from('FRAME\n'), Y, Buffer.alloc((W * H) / 2, 128)]));
  }
  fs.writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F30:1 Ip A1:1 C420jpeg\n`), ...frames]));
}

async function main() {
  const VID = path.join(os.tmpdir(), 'fl-115-code.y4m'); video(VID, 'centre', { glare: 0, tilt: 2, mw: 2.2, bh: 120 });
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'standard', days: 900, maxDevices: 9 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${VID}`] });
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

  const sel = (q) => p.$(q);
  // the pack the camera sees: "Fresh / Mango Juice / 250 ml · MRP ৳30" (a drawn pack, dark print on orange)
  await p.evaluate(() => {
    const pack = (w = 720, h = 900) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
      g.fillStyle = '#3b332a'; g.fillRect(0, 0, w, h);
      const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#FBC27A'); gr.addColorStop(1, '#F2A04A'); g.fillStyle = gr;
      g.beginPath(); g.roundRect(50, 40, w - 100, h - 80, 36); g.fill();
      g.fillStyle = '#2A1600'; g.font = 'bold 128px Arial, sans-serif'; g.fillText('Fresh', 100, 230);
      g.font = 'bold 82px Arial, sans-serif'; g.fillText('Mango Juice', 100, 350);
      g.font = 'bold 58px Arial, sans-serif'; g.fillText('250 ml · MRP ৳30', 100, 700);
      return c; };
    window.__pack = pack(); window.__blank = (() => { const c = document.createElement('canvas'); c.width = 720; c.height = 900; const g = c.getContext('2d'); g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, 720, 900); return c; })();
  });
  const usePack = (which) => p.evaluate((w) => { window.__flScanFrame = () => window[w]; window.__flScanStill = () => window[w]; }, which);
  const noFake = () => p.evaluate(() => { delete window.__flScanFrame; delete window.__flScanStill; delete window.__flScanCode; });
  const nProducts = () => p.evaluate(async () => (await window.fl.call('svc.listProducts')).length);
  const toProducts = async () => { await toTab('settings'); await p.waitForSelector('#v-settings [data-st]'); await p.click('#v-settings [data-st="products"]'); await p.waitForSelector('#addProd'); await sleep(300); };
  await setTS('m', 360, 780, 'en', 'dark');

  if (!process.env.SKIPSCAN) {
  step('A · More → Products → + Add: the amber "Scan with camera" opens the form and starts Scan product; scan-many is a smaller 4th card');
  await toProducts(); await p.click('#addProd'); await p.waitForSelector('#dlg[open] [data-way]');
  const cards = await p.$$eval('#dlg [data-way]', (b) => b.map((x) => [x.dataset.way, x.className, x.querySelector('b').textContent, Math.round(x.getBoundingClientRect().height)]));
  must(cards.map((c) => c[0]).join() === 'scan,type,pick,many' && /amber-card/.test(cards[0][1]) && /small-card/.test(cards[3][1]) && cards[3][2] === 'Scan many packs in a row' && cards[3][3] < cards[1][3], `the chooser: ${cards.map((c) => c[2] + ' ' + c[3]).join(' · ')}`);
  const n0 = await nProducts();
  await usePack('__pack');
  await p.click('#dlg [data-way="scan"]');
  await p.waitForSelector('dialog.pf-dlg[open]'); await p.waitForSelector('dialog.pscan-dlg.simple[open]', { timeout: 8000 });
  await sleep(300);
  must(await p.evaluate(() => { const d = document.querySelector('dialog.pscan-dlg.simple'); return /Show the front of the pack/.test(d.querySelector('.sp-hint').textContent) && d.querySelector('.sp-x') && /Scan product/.test(d.querySelector('.sp-top b').textContent) && getComputedStyle(d.querySelector('.ps-frame')).borderRadius !== '0px'; }), 'the camera: ✕, "Scan product", a tall rounded frame, "Show the front of the pack"');
  await p.waitForSelector('dialog.pscan-dlg .sp-card:not(.hidden)', { timeout: 90000 });
  await sleep(300);
  await p.screenshot({ path: path.join(OUT, 'b115-2-scan.png') });
  const card = await p.evaluate(() => ({ rows: [...document.querySelectorAll('.sp-r')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()), boxes: window.__flSpBoxes, froze: !document.querySelector('.sp-freeze').classList.contains('hidden'), lines: window.__flScanLines }));
  console.log('   ', JSON.stringify(card.rows));
  must(card.froze && card.boxes >= 2, `the picture frozen, ${card.boxes} text blocks outlined in green`);
  must(card.rows[0] === 'Name Fresh Mango Juice 250 ml' && card.rows[1] === 'Price (MRP) ৳30' && card.rows[2] === 'Photo ✓ taken', `the card: ${card.rows.join(' | ')}`);
  must((await nProducts()) === n0, 'nothing saved yet');
  await p.click('.sp-use');
  await p.waitForFunction(() => !document.querySelector('dialog.pscan-dlg'));
  await sleep(400);
  const F = await p.evaluate(() => { const b = document.querySelector('dialog.pf-dlg'); const f = b.querySelector('form'); return { name: f.name.value, price: f.price.value, cat: f.category.value, unit: window.__flProdForm.unit(), auto: window.__flProdForm.auto().sort(), tags: [...b.querySelectorAll('.auto-tag')].map((x) => x.closest('[data-f]').dataset.f), photo: !!b.querySelector('#pfPhoto img'), save: !b.querySelector('#pfSave').classList.contains('off') }; });
  must(F.name === 'Fresh Mango Juice 250 ml' && F.price === '30' && F.unit === 'ml' && F.photo, `the form: "${F.name}", ৳${F.price}, unit ${F.unit}, photo set`);
  must(['name', 'price', 'unit'].every((k) => F.tags.includes(k)) && F.cat === 'Drinks' && F.tags.includes('category'), `"from scan" on: ${F.tags.join(', ')} (category "${F.cat}")`);
  must((await nProducts()) === n0 && F.save, 'still nothing saved; Save is on');
  await p.screenshot({ path: path.join(OUT, 'b115-3-filled.png') });
  await p.fill('dialog.pf-dlg [name=name]', 'Fresh Mango Juice 250ml'); await sleep(100);
  must(!(await p.evaluate(() => window.__flProdForm.auto().includes('name'))), 'editing a field takes its "from scan" tag away');
  await p.fill('dialog.pf-dlg [name=name]', 'Fresh Mango Juice 250 ml');
  await p.click('#pfSave'); await p.waitForFunction(() => !document.querySelector('dialog.pf-dlg')); await sleep(500);
  const saved = await p.evaluate(async () => (await window.fl.call('svc.listProducts')).find((x) => x.name_en === 'Fresh Mango Juice 250 ml'));
  must(saved && saved.price === 3000 && saved.unit === 'ml' && saved.category === 'Drinks' && saved.pv, 'Save: the product with its price, unit, category and photo');
  await noFake();

  step('C · nothing readable for 8 s: "Couldn\'t read the pack", "Take photo" / "Type it"');
  await usePack('__blank');
  await p.evaluate(() => { window.__flProductForm(null, { scan: true }); });
  await p.waitForSelector('dialog.pscan-dlg .sp-fail:not(.hidden)', { timeout: 20000 });
  must(/Couldn't read the pack — try more light or take a photo instead/.test(await p.textContent('.sp-fail')) && await sel('.sp-fail .sp-fphoto') && await sel('.sp-fail .sp-ftype'), '"Couldn\'t read the pack — try more light or take a photo instead" · Take photo · Type it');
  await p.click('.sp-ftype'); await p.waitForFunction(() => !document.querySelector('dialog.pscan-dlg'));
  await sleep(300);
  must(await p.evaluate(() => document.activeElement && document.activeElement.name === 'name'), '"Type it": back in the form, in Product name');
  await noFake();

  } // (SKIPSCAN)
  const n0b = await nProducts();
  step('B · the form: layout, footer always there, Save rules — English / Bangla, light / night, 320 / 360, normal / large');
  await p.evaluate(() => { const d = document.querySelector('dialog.pf-dlg'); if (d && d.__close) d.__close(); });
  for (const lang of ['en', 'bn']) for (const theme of ['light', 'dark']) for (const [w, h] of [[320, 640], [360, 780]]) for (const ts of ['m', 'l']) {
    const tag = `${lang} ${theme} ${w} ${ts}`;
    await setTS(ts, w, h, lang, theme);
    await p.evaluate(() => { window.__flProductForm(null); }); await p.waitForSelector('dialog.pf-dlg[open]'); await sleep(350);
    const L = await p.evaluate(() => {
      const b = document.querySelector('dialog.pf-dlg'), r = (q) => b.querySelector(q).getBoundingClientRect(), ph = b.querySelector('#pfPhoto'), k = ph.getBoundingClientRect().width / ph.offsetWidth;
      const btns = [...b.querySelectorAll('.pf-pbtns .pf-pb')], br = btns.map((x) => x.getBoundingClientRect()), pr = r('#pfPhoto');
      const cut = [...b.querySelectorAll('.lab-t, .pf-pb b, .pf-pb small, .pf-units button, .pf-btns button, .pf-bscan, .pf-bh span, .pf-t')].filter((e) => getComputedStyle(e).display !== 'none' && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim());
      const foot = r('.pf-foot'), sc = b.querySelector('.pf-scroll'), scr = sc.getBoundingClientRect();
      return { photo: [Math.round(pr.width / k), Math.round(pr.height / k)], right: br.every((x) => x.left >= pr.right), stacked: br.every((x, i) => !i || x.top >= br[i - 1].bottom - 0.5), labels: btns.map((x) => x.querySelector('b').textContent),
        emoji: /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(b.querySelector('.pf-prow').textContent), cut, footIn: foot.bottom <= innerHeight + 0.5 && foot.top > innerHeight * 0.5, scrollEnds: scr.bottom <= foot.top + 0.5,
        phFit: (() => { const i = b.querySelector('[name=barcode]'), cs = getComputedStyle(i), c = document.createElement('canvas').getContext('2d'); c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; return c.measureText(i.placeholder).width <= i.clientWidth + 0.5; })(), title: b.querySelector('.pf-t').textContent, bh: b.querySelector('.pf-bh').innerText.replace(/\s+/g, ' '), save: b.querySelector('#pfSave').textContent, ph: b.querySelector('[name=barcode]').placeholder,
        units: [...b.querySelectorAll('#pfUnits button')].map((x) => x.textContent), onUnit: (b.querySelector('#pfUnits .on') || {}).textContent, date: b.querySelector('#pfDate').textContent.trim() };
    });
    const W = lang === 'en' ? { title: 'Add product', l: ['Scan productfills name', 'Take photo', 'From gallery'].map((x) => x.replace('fills name', '')), bh: 'Barcode optional', save: 'Save ✓', ph: 'Scan or type barcode', phs: 'Scan or type', u: 'pcs,kg,g,L,ml,packet,dozen,+ other', date: 'Pick a date' }
      : { title: 'পণ্য যোগ করুন', l: ['পণ্য স্ক্যান', 'ছবি তুলুন', 'গ্যালারি থেকে'], bh: 'বারকোড ইচ্ছা হলে', save: 'রাখুন ✓', ph: 'স্ক্যান করুন বা লিখুন', phs: 'স্ক্যান বা লিখুন', u: 'পিস,কেজি,গ্রাম,লিটার,মিলি,প্যাকেট,ডজন,+ অন্য', date: 'তারিখ বাছুন' };
    must(L.title === W.title && L.labels.join() === W.l.join() && L.bh === W.bh && L.save === W.save && (L.ph === W.ph || L.ph === W.phs) && L.units.join() === W.u && L.onUnit === W.u.split(',')[0] && L.date === W.date, `${tag}: "${L.title}" · ${L.labels.join(' / ')} · ${L.units.join(' ')} · "${L.bh}" · "${L.save}"`);
    must(L.photo.join() === '104,104' && L.right && L.stacked && !L.emoji, `${tag}: a 104×104 photo box, 3 buttons stacked on its right, no emoji`);
    must(!L.cut.length, `${tag}: nothing cut (${L.cut.join(' | ')})`);
    must(L.phFit, `${tag}: the barcode hint "${L.ph}" fully visible`);
    must(L.footIn && L.scrollEnds, `${tag}: the footer at the bottom; the scrolling part ends above it`);
    // scrolled to the end: the footer has not moved, and no field is under it
    const S2 = await p.evaluate(() => { const b = document.querySelector('dialog.pf-dlg'), sc = b.querySelector('.pf-scroll'), f0 = b.querySelector('.pf-foot').getBoundingClientRect().top; sc.scrollTop = sc.scrollHeight; const f1 = b.querySelector('.pf-foot').getBoundingClientRect().top; const last = [...sc.querySelectorAll('.pf-f, .pf-moret')].pop().getBoundingClientRect(); return { same: Math.abs(f0 - f1) < 0.5, lastAbove: last.bottom <= f1 + 0.5 }; });
    must(S2.same && S2.lastAbove, `${tag}: scrolling — the footer stays put; the last field ends above it`);
    // Save: off until a name and a price above ৳0
    const st = () => p.evaluate(() => document.querySelector('#pfSave').classList.contains('off'));
    must(await st(), `${tag}: Save off (no name, no price)`);
    await p.fill('dialog.pf-dlg [name=name]', 'Test item'); must(await st(), `${tag}: name only → still off`);
    await p.fill('dialog.pf-dlg [name=price]', '0'); must(await st(), `${tag}: price 0 → still off`);
    await p.fill('dialog.pf-dlg [name=price]', '12'); must(!(await st()), `${tag}: name + ৳12 → on`);
    if (w === 360 && ts === 'm') await p.screenshot({ path: path.join(OUT, `b115-form-${lang}-${theme}.png`) });
    // the keyboard (the page made shorter): the footer still right above it, the field typed in still in view
    if (ts === 'm') {
      await p.focus('dialog.pf-dlg [name=reorder]');
      await p.setViewportSize({ width: w, height: h - 300 }); await sleep(450);
      const K = await p.evaluate(() => { const b = document.querySelector('dialog.pf-dlg'), foot = b.querySelector('.pf-foot').getBoundingClientRect(), inp = b.querySelector('[name=reorder]').getBoundingClientRect(); return { footIn: foot.bottom <= innerHeight + 0.5, inView: inp.bottom <= foot.top + 0.5 && inp.top >= 0 }; });
      must(K.footIn && K.inView, `${tag}: with the keyboard up, the footer sits above it and the field typed in shows`);
      await p.setViewportSize({ width: w, height: h }); await sleep(250);
    }
    await p.evaluate(() => document.querySelector('dialog.pf-dlg').__close());
  }
  await setTS('m', 360, 780, 'en', 'light');
  await p.evaluate(() => { window.__flProductForm(null); }); await p.waitForSelector('dialog.pf-dlg[open]');
  await p.fill('dialog.pf-dlg [name=name]', 'Only a name');
  await p.click('#pfSave', { force: true }); await sleep(300);
  must(/Fill in the name and a price above ৳0/.test(await p.textContent('#pfErr')) && (await nProducts()) === n0b, 'Save while off: "Fill in the name and a price above ৳0", nothing saved');
  await p.evaluate(() => history.back()); await sleep(500);
  must(!(await sel('dialog.pf-dlg')), 'the phone\'s Back closes the form');

  step('D · the barcode sheet: the b107 reader on a real camera video of an EAN-13');
  await p.evaluate(() => { window.__flProductForm(null); }); await p.waitForSelector('dialog.pf-dlg[open]');
  await p.click('#pfBScan'); await p.waitForSelector('dialog.pfb-dlg[open]');
  await sleep(400);
  if (await sel('dialog.camwhy-dlg')) { must(/camera/i.test(await p.textContent('dialog.camwhy-dlg')), 'the first time: the one-time camera question'); await p.click('dialog.camwhy-dlg .cw-ok'); await sleep(300); }
  const sheet = await p.evaluate(() => { const r = document.querySelector('.pfb').getBoundingClientRect(); return { fromBottom: Math.abs(r.bottom - innerHeight) < 1, notFull: r.top > innerHeight * 0.2, title: document.querySelector('.pfb-h b').textContent }; });
  must(sheet.fromBottom && sheet.notFull && sheet.title === 'Scan barcode', 'a small sheet from the bottom, "Scan barcode" + ✕ (not full screen)');
  await p.waitForSelector('#pfbF:not(.hidden)', { timeout: 20000 });
  const got = await p.evaluate(() => ({ code: document.querySelector('#pfbCode').textContent, dots: document.querySelectorAll('.pfb-dots i.on').length }));
  await p.screenshot({ path: path.join(OUT, 'b115-4-barcode.png') });
  must(got.code === CODE && got.dots === 3, `read after 3 equal reads: ${got.code} (dots ${got.dots})`);
  await p.waitForFunction(() => !document.querySelector('dialog.pfb-dlg'), null, { timeout: 3000 });
  must(await p.evaluate((c) => { const b = document.querySelector('dialog.pf-dlg'); return b.querySelector('[name=barcode]').value === c && b.querySelector('.pf-brow').classList.contains('ok'); }, CODE), 'the sheet closed by itself; the field has the code, green with ✓');
  await p.evaluate(() => document.querySelector('dialog.pf-dlg').__close());
  // another product already has it
  await p.evaluate(async (c) => { await window.fl.call('svc.saveProduct', { nameEn: 'Fresh Mango Juice 1 L', price: 11000, barcode: c, unit: 'L' }); }, CODE);
  await p.evaluate(() => { window.__flProductForm(null); }); await p.waitForSelector('dialog.pf-dlg[open]');
  await p.click('#pfBScan'); await p.waitForSelector('#pfbDup:not(.hidden)', { timeout: 20000 }); await sleep(1200);
  const dup = await p.evaluate(() => ({ open: !!document.querySelector('dialog.pfb-dlg[open]'), t: document.querySelector('#pfbDupT').textContent, again: document.querySelector('#pfbAgain').textContent, use: document.querySelector('#pfbUse').textContent, link: document.querySelector('#pfbOpen').textContent }));
  must(dup.open && dup.t === 'Already used by “Fresh Mango Juice 1 L”. Use it here anyway?' && dup.again === 'Scan again' && dup.use === 'Use ✓' && dup.link === 'Open that product', `a barcode in use: the sheet stays — "${dup.t}" · ${dup.again} | ${dup.use} · ${dup.link}`);
  await p.screenshot({ path: path.join(OUT, 'b115-4-dup.png') });
  await p.click('#pfbUse'); await p.waitForFunction(() => !document.querySelector('dialog.pfb-dlg'));
  must(await p.inputValue('dialog.pf-dlg [name=barcode]') === CODE, '"Use ✓": the code goes in anyway');
  await p.evaluate(() => document.querySelector('dialog.pf-dlg').__close());
  // a typed barcode gets the same check on Save
  await p.evaluate(() => { window.__flScanCode = ''; window.__flProductForm(null); }); await p.waitForSelector('dialog.pf-dlg[open]');
  await p.fill('dialog.pf-dlg [name=name]', 'Mango drink'); await p.fill('dialog.pf-dlg [name=price]', '25'); await p.fill('dialog.pf-dlg [name=barcode]', CODE + 'x');
  must(await p.inputValue('dialog.pf-dlg [name=barcode]') === CODE, 'digits only in the barcode field');
  const nB = await nProducts();
  await p.click('#pfSave'); await p.waitForSelector('#pfDup:not(.hidden)');
  must(/Already used by “Fresh Mango Juice 1 L”/.test(await p.textContent('#pfDup')) && (await nProducts()) === nB, 'a typed barcode in use: the same question on Save, nothing saved yet');
  await p.click('#pfDupUse'); await p.waitForFunction(() => !document.querySelector('dialog.pf-dlg'));
  must((await nProducts()) === nB + 1, '"Use ✓": saved');
  const mv = await p.evaluate(async (c) => { const l = await window.fl.call('svc.listProducts'); return { now: (l.find((x) => x.barcode === c) || {}).name, old: (l.find((x) => x.name_en === 'Fresh Mango Juice 1 L') || {}).barcode }; }, CODE);
  must(mv.now === 'Mango drink' && !mv.old, `the barcode moved to the new product (now "${mv.now}"; the 1 L pack has none)`);
  await p.evaluate(() => { delete window.__flScanCode; });

  step('A · Edit product: the same form, "Edit product", the values filled');
  await toProducts();
  await p.evaluate(() => { const b = [...document.querySelectorAll('[data-edit]')].find((x) => /Fresh Mango Juice 250 ml/.test(x.closest('[data-pid], .pr-row, li, div').textContent)) || document.querySelector('[data-edit]'); b.click(); });
  await p.waitForSelector('dialog.pf-dlg[open]'); await sleep(500);
  const E = await p.evaluate(() => { const b = document.querySelector('dialog.pf-dlg'), f = b.querySelector('form'); return { t: b.querySelector('.pf-t').textContent, name: f.name.value, price: f.price.value, unit: window.__flProdForm.unit(), cat: f.category.value, photo: !!b.querySelector('#pfPhoto img'), del: !!b.querySelector('#pfDel') }; });
  must(E.t === 'Edit product' && E.name && E.price && E.unit && E.del, `Edit: "${E.t}" — ${E.name}, ৳${E.price}, ${E.unit}, ${E.cat}, photo ${E.photo}`);
  await p.evaluate(() => document.querySelector('dialog.pf-dlg').__close());

  step('A · Sell: an unknown barcode opens this form with the code filled; saved → in the cart');
  await toTab('counter'); await p.click('#nav [data-sell]'); await p.waitForSelector('#dlg[open] .sell2'); await sleep(300);
  if (await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode'))) await p.click('[data-smode="items"]');
  await p.fill('#scan', '8941100512347'); await p.press('#scan', 'Enter');
  await p.waitForSelector('dialog.pf-dlg[open]', { timeout: 5000 });
  must(await p.inputValue('dialog.pf-dlg [name=barcode]') === '8941100512347' && await p.evaluate(() => document.querySelector('#dlg').open), 'the form over Sell, the barcode filled; Sell (and its cart) still there');
  await p.fill('dialog.pf-dlg [name=name]', 'Mango Juice 200 ml'); await p.fill('dialog.pf-dlg [name=price]', '20');
  await p.click('#pfSave'); await p.waitForFunction(() => !document.querySelector('dialog.pf-dlg')); await sleep(800);
  must(await p.evaluate(() => [...document.querySelectorAll('#dlg .ci')].some((r) => /Mango Juice 200 ml/.test(r.textContent))), 'saved → the item is in the cart');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); d._beforeClose = null; d.close(); });

  step('Bangla, light: the form filled from a scan (as the picture ⑤)');
  await setTS('m', 360, 780, 'bn', 'light');
  await usePack('__pack');
  await p.evaluate(() => { window.__flProductForm(null, { scan: true }); });
  await p.waitForSelector('dialog.pscan-dlg .sp-card:not(.hidden)', { timeout: 90000 }); await p.click('.sp-use'); await p.waitForFunction(() => !document.querySelector('dialog.pscan-dlg')); await sleep(400);
  const B = await p.evaluate(() => { const b = document.querySelector('dialog.pf-dlg'); return { cat: b.querySelector('[name=category]').value, tags: [...b.querySelectorAll('.auto-tag')].map((x) => x.textContent), on: b.querySelector('#pfUnits .on').textContent }; });
  must(B.cat === 'পানীয়' && B.tags.every((x) => x === 'স্ক্যান থেকে') && B.on === 'মিলি', `Bangla: category "${B.cat}", tags "${B.tags[0]}", unit ${B.on}`);
  await p.screenshot({ path: path.join(OUT, 'b115-5-bn.png') });
  await p.evaluate(() => document.querySelector('dialog.pf-dlg').__close()); await noFake();

  if (errs.length) throw new Error('FAILED: console errors: ' + errs.slice(0, 4).join(' | '));
  console.log('\nb115 PASSED');
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); if (global.__errs && global.__errs.length) console.error('page errors:', global.__errs.slice(0, 5)); process.exit(1); });
