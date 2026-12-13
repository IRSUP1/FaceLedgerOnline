#!/usr/bin/env node
/*
 * perf-seed — a big shop for the speed tests (b103), reusable by any test:
 *   300 named customers with a photo and face data, 240 nameless bakis, about 4,200 entries over the
 *   last 120 days, 12 products.
 *
 *   const { openShop } = require('./perf-seed');
 *   const s = await openShop();           // built app + browser + seeded shop, signed in, unlocked on Home
 *   ... s.p (page), s.ctx, s.browser, s.unlock(), s.toTab(), s.close()
 *
 *   node test/perf-seed.js                 // seeds once and prints the shop's size
 *
 * The data goes in through the app's own service calls (so dues, bakis, stock and the audit log are
 * real), with the clock moved back day by day while it is written.
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const SHOP = { phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম' };

/** Runs in the page: writes the shop through window.fl.call. Returns counts. */
async function seedInPage(page, o = {}) {
  return page.evaluate(async (opt) => {
    const N = { customers: 300, nameless: 240, entries: 4200, days: 120, products: 12, ...opt };
    const f = window.fl.call;
    // a fixed, repeatable "random"
    let sd = 103; const rnd = () => { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return sd / 0x7fffffff; };
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    const realNow = Date.now; const T0 = realNow.call(Date);
    let fake = 0; Date.now = () => (fake ? fake : realNow.call(Date));
    const dayStart = (d) => { const x = new Date(T0 - d * 86400000); x.setHours(8, 0, 0, 0); return x.getTime(); };
    const first = ['রহিম', 'করিম', 'জসিম', 'সালমা', 'রুবিনা', 'হাসান', 'মিনা', 'আলম', 'নাসির', 'শাহানা', 'কামাল', 'ফারুক', 'লাইলা', 'মোস্তফা', 'শিউলি', 'রফিক', 'জাহানারা', 'বাবুল', 'তানিয়া', 'ইকবাল'];
    const last = ['মিয়া', 'উদ্দিন', 'বেগম', 'আক্তার', 'হোসেন', 'খান', 'সরকার', 'মোল্লা', 'শেখ', 'চৌধুরী', 'ভাই', 'আপা', 'দোকান', 'বাড়ি', 'মাস্টার'];
    const goods = [['চাল', 6500], ['ডাল', 13000], ['তেল', 18500], ['চিনি', 12500], ['আটা', 5500], ['লবণ', 4200], ['ডিম', 1300], ['সাবান', 6000], ['বিস্কুট', 2000], ['চা পাতা', 9000], ['দুধ', 9500], ['পেঁয়াজ', 7000]];
    try { await f('local.set', { confirmAfterSave: false, speakAloud: false }); } catch (e) { /* */ }
    // products, with stock bought in at the start
    fake = dayStart(N.days + 1);
    const prods = [];
    for (const [name, price] of goods.slice(0, N.products)) {
      const r = await f('svc.saveProduct', { name, price, cost: Math.round(price * 0.85), unit: 'pcs', reorder: 10 });
      prods.push({ id: r.id, name, price });
    }
    for (const p of prods) await f('svc.adjustStock', { productId: p.id, qty: 400, note: 'opening' });
    // a small face photo per customer (a coloured square with a darker oval), JPEG
    const cv = document.createElement('canvas'); cv.width = cv.height = 96; const g = cv.getContext('2d');
    const photo = (i) => { g.fillStyle = `hsl(${(i * 37) % 360},45%,70%)`; g.fillRect(0, 0, 96, 96); g.fillStyle = `hsl(${(i * 53) % 360},35%,40%)`; g.beginPath(); g.ellipse(48, 46, 26, 32, 0, 0, 7); g.fill(); return cv.toDataURL('image/jpeg', 0.7); };
    const vec = () => Array.from({ length: 128 }, () => Math.round((rnd() * 2 - 1) * 1e4) / 1e4);
    const custs = [];
    for (let i = 0; i < N.customers; i++) {
      fake = dayStart(N.days - Math.floor((i / N.customers) * N.days * 0.6)) + 3600000;
      const name = pick(first) + ' ' + pick(last) + (i >= 280 ? ' ' + (i - 279) : '');
      const r = await f('svc.createCustomer', { name, phone: rnd() < 0.7 ? '01' + String(700000000 + Math.floor(rnd() * 99999999)) : '', descriptors: [vec(), vec()], sface: [vec()], photo: photo(i), consent: true, openingDue: rnd() < 0.15 ? Math.round(rnd() * 200) * 1000 : 0 });
      custs.push({ id: r.id, from: N.days - Math.floor((i / N.customers) * N.days * 0.6) });
    }
    // the entries, day by day: cash sales, khata sales, payments, nameless bakis
    const quickLeft = N.nameless; const perDay = (N.entries - N.nameless) / N.days;
    let made = 0, q = 0, k = 0;
    const lines = () => { const n = 1 + Math.floor(rnd() * 3), out = []; for (let j = 0; j < n; j++) { const p = pick(prods); out.push({ productId: p.id, name: p.name, qty: 1 + Math.floor(rnd() * 3), price: p.price }); } return out; };
    for (let d = N.days; d >= 0; d--) {
      const nq = Math.round((quickLeft / (N.days + 1)) * (1 + (d % 2 ? 0.1 : -0.1)));
      const n = Math.round(perDay * (0.8 + rnd() * 0.4));
      const total = d === 0 ? Math.max(0, N.entries - made - (N.nameless - q)) : n;
      const slot = (j, of) => dayStart(d) + Math.floor(((j + 1) / (of + 2)) * 13 * 3600000);
      const toDo = [];
      for (let j = 0; j < total; j++) toDo.push('x');
      for (let j = 0; j < (d === 0 ? N.nameless - q : Math.min(nq, N.nameless - q)); j++) toDo.splice(Math.floor(rnd() * toDo.length), 0, 'q');
      for (let j = 0; j < toDo.length; j++) {
        fake = slot(j, toDo.length);
        if (fake > T0 - 60000) fake = T0 - 60000 - (toDo.length - j) * 1000;
        if (toDo[j] === 'q') {
          await f('svc.createQuickBaki', rnd() < 0.5 ? { items: lines(), paid: 0, tag: rnd() < 0.5 ? pick(last) : '' } : { amount: (1 + Math.floor(rnd() * 40)) * 1000 });
          q++; made++; continue;
        }
        const live = custs.filter((c) => c.from >= d);
        const r = rnd();
        if (r < 0.42 || !live.length) await f('svc.createSale', { customerId: 'cash-sale', items: lines(), paid: null, method: 'cash' });
        else if (r < 0.8) {
          const c = pick(live); const it = lines(); const tot = it.reduce((s, x) => s + x.qty * x.price, 0);
          await f('svc.createSale', { customerId: c.id, items: it, paid: rnd() < 0.4 ? Math.round(tot / 2 / 100) * 100 : 0, method: 'cash', overLimit: true });
        } else if (r < 0.86) await f('svc.createSale', { customerId: pick(live).id, amount: (2 + Math.floor(rnd() * 30)) * 1000, paid: 0, overLimit: true });
        else { const c = pick(live); await f('svc.createPayment', { customerId: c.id, amount: (1 + Math.floor(rnd() * 20)) * 5000, method: 'cash' }).catch(() => null); }
        made++; k++;
      }
    }
    fake = 0; Date.now = realNow;
    const cs = await f('svc.listCustomers', {});
    return { customers: cs.filter((c) => !c.quick).length, nameless: cs.filter((c) => c.quick).length, entries: made, products: prods.length };
  }, o);
}

/** Builds the test app, opens a phone, signs the shop in, seeds it, reloads and unlocks on Home. */
async function openShop(o = {}) {
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-perf-'));
  const srv = await startMockServer();
  srv.addShop({ ...SHOP, plan: 'basic', days: 900, maxDevices: 9 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const errs = [];
  const ctx = await browser.newContext({ viewport: { width: o.width || 360, height: o.height || 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka', acceptDownloads: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const home = () => p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#homeReceive') && document.querySelector('#fdList .fd-day'); }, null, { timeout: 120000 });
  const toTab = (x) => p.evaluate((tb) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === tb).click(); }, x);
  /** The PIN screen, up to (not including) the last key. */
  const toPin = async () => {
    await p.waitForFunction(() => /কাউন্টারে কে আছেন|Who is (at|using) the counter/.test(document.body.innerText) || document.querySelector('.pinpad') || document.querySelector('#homeReceive'), null, { timeout: 120000 });
    if (!(await p.$('.pinpad')) && !(await p.$('#homeReceive'))) { await p.getByText(SHOP.ownerName, { exact: true }).first().click(); await p.waitForSelector('.pinpad'); }
    if (await p.$('.pinpad')) for (const k of ['1', '2', '3', '4']) await p.click(`.pinpad [data-k="${k}"]`);
  };
  const unlock = async () => { await toPin(); if (await p.$('.pinpad')) await p.click('.pinpad [data-k="ok"]'); await home(); if (await p.$('#tourSkip')) await p.click('#tourSkip'); };

  await p.goto('file://' + APP);
  await p.waitForSelector('.lang-card', { timeout: 60000 });
  await p.click(`.lang-card[data-pick="${o.lang || 'bn'}"]`); await p.click('#langGo');
  await p.evaluate(async (s) => {
    const f = window.fl.call;
    await f('activation.activate', { phone: s.phone, password: s.password, deviceName: 'T' });
    await f('auth.setupOwner', { name: s.ownerName, pin: '1234', shopName: s.name });
  }, SHOP);
  // the screen behind is not needed while the shop is written
  await p.evaluate(() => { document.body.style.display = 'none'; });
  const t0 = Date.now();
  const counts = await seedInPage(p, o.seed);
  const seedMs = Date.now() - t0;
  await p.evaluate(() => window.fl.flush());
  await p.waitForTimeout(1500);
  await p.goto('file://' + APP);
  if (!o.noUnlock) await unlock();
  const close = async () => { await browser.close(); srv.close && srv.close(); fs.rmSync(TMP, { recursive: true, force: true }); };
  return { p, ctx, browser, srv, APP, errs, counts, seedMs, home, toTab, toPin, unlock, close };
}

module.exports = { openShop, seedInPage, SHOP };

if (require.main === module) {
  (async () => {
    const s = await openShop();
    const nodes = await s.p.evaluate(() => document.getElementsByTagName('*').length);
    console.log('seeded in', (s.seedMs / 1000).toFixed(1), 's:', JSON.stringify(s.counts), '· Home DOM nodes', nodes, '· errors', s.errs.length);
    if (s.errs.length) console.log(s.errs.slice(0, 5).join('\n'));
    await s.close();
  })().catch((e) => { console.error(e); process.exit(1); });
}
