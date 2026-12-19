#!/usr/bin/env node
/*
 * b075 — Home shows every transaction ("সব লেনদেন"), grouped by Dhaka day.
 *  1. order and labels: আজ, গতকাল, weekday names for the last 7 days, "৩০ নভেম্বর", a date with its year;
 *     each day's band = হিসাব for that day; days with nothing are skipped
 *  2. the band sticks while scrolling through its day, and changes at the next day
 *  3. filters (সব / বিক্রি / বাকি / আদায়): only the right rows, the bands keep full-day totals; search in
 *     Bangla, English, Banglish and Bangla digits; "কিছু পাওয়া যায়নি"
 *  4. closing a baki from the list: the row updates in place, "+৳" on top of today, the band and the summary follow
 *  5. paging (30 days), "আরও পুরোনো দেখুন", "এখানেই শুরু"; "↑ আজ"; the last row clears the nav
 *  6. 5,000 transactions on a 4× slower CPU: render and scroll times; 412×915 night English; no console errors
 *   node test/b075.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-75-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const DAY = 86400000;
const bnD = (s) => String(s).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]);

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'জয়তুন স্টোর', ownerName: 'করিম', plan: 'basic', days: 900, maxDevices: 9 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const errs = [];
  const phone = async (vw) => {
    const ctx = await browser.newContext({ viewport: vw, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka',
      userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(m.text()); });
    p.on('dialog', (d) => d.accept());
    await p.goto('file://' + APP);
    await p.waitForSelector('.lang-card', { timeout: 60000 });
    await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
    await p.evaluate(async () => {
      await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
      await window.fl.call('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: '' });
      try { await window.fl.call('local.set', { confirmAfterSave: false, speakAloud: false }); } catch (e) { /* older */ }
    });
    await home(p);
    if (await p.$('#tourSkip')) await p.click('#tourSkip');
    return { ctx, p };
  };
  const home = (p) => p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#homeReceive'); }, null, { timeout: 30000 });
  const toTab = async (p, x) => { await p.evaluate((tb) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === tb).click(); }, x); await p.waitForTimeout(700); };
  const feedReady = (p) => p.waitForFunction(() => document.querySelector('#fdList .fd-day') || document.querySelector('#fdList .fd-empty'), null, { timeout: 30000 });
  // (days far off screen are not laid out — content-visibility — so the text is read without layout)
  const days = (p) => p.evaluate(() => {
    const tx = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
    const leaf = (r) => [...r.querySelectorAll('b, small, .txr-amt, .bk-due, .bk-tap, .bk-struck, .bk-done')].filter((e) => !e.querySelector('b, small, span')).map(tx).filter(Boolean).join(' ');
    return [...document.querySelectorAll('#fdList > .fd-day')].map((d) => ({ day: d.dataset.day, head: tx(d.querySelector('.fd-dlab')) + ' ' + tx(d.querySelector('.fd-dsum')), chips: [...d.querySelectorAll('.fd-dchips .fd-pill')].map(tx).join(' '), rows: [...d.querySelectorAll('.fd-rows > [data-fid]')].map(leaf) }));
  });
  const view = (p) => p.evaluate(() => { const v = document.querySelector('#v-counter'); return { top: v.scrollTop, h: v.clientHeight, sh: v.scrollHeight }; });

  // ================================================================================================
  step('1 · a shop with entries on many days → Home\'s "সব লেনদেন"');
  const A = await phone({ width: 360, height: 780 });
  const p = A.p;
  const seed = await p.evaluate(async () => {
    const f = window.fl.call, real = Date.now, DAY = 86400000;
    const at = (daysAgo, h) => { const n = new Date(real()); n.setHours(h, 10, 0, 0); return n.getTime() - daysAgo * DAY; };
    const when = async (ts, fn) => { Date.now = () => ts; try { return await fn(); } finally { Date.now = real; } };
    const r = (await f('svc.createCustomer', { name: 'রহিমা বেগম', phone: '01711000101' })).id;
    const j = (await f('svc.createCustomer', { name: 'Jamal Uddin', phone: '01827000027' })).id;
    const out = {};
    for (const d of [0, 1, 3, 5, 12, 40, 400]) {
      out[d] = {};
      out[d].cash = (await when(at(d, 8), () => f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'Soybean Oil 1L', qty: 1, price: 19000 }], paid: 19000, method: 'cash' }))).id;
      out[d].baki = (await when(at(d, 10), () => f('svc.createSale', { customerId: r, items: [{ name: 'চাল', qty: 1, price: 46500 }], paid: 0 }))).id;
      out[d].jamal = (await when(at(d, 13), () => f('svc.createSale', { customerId: j, items: [{ name: 'Sugar', qty: 1, price: 12000 }], paid: 2000 }))).id;
      out[d].pay = (await when(at(d, 17), () => f('svc.createPayment', { customerId: j, amount: 5000, method: 'cash' }))).id;
      if (d < 20) out[d].q = await when(at(d, 19), () => f('svc.createQuickBaki', { amount: 5000, amountSale: true, amountName: 'x', paid: 0, tag: 'lal genji' }));
    }
    return out;
  });
  await toTab(p, 'khata'); await toTab(p, 'counter'); await home(p); await feedReady(p); await p.waitForTimeout(800);
  const order = await p.evaluate(() => { const ids = ['todaySum', 'homeReceive', 'homeFeed']; return ids.map((i) => { const e = document.getElementById(i); return e ? Math.round(e.getBoundingClientRect().top + document.querySelector('#v-counter').scrollTop) : -1; }); });
  must(order.every((y, i) => y >= 0 && (i === 0 || y > order[i - 1])) && !(await p.$('.today-entries')), 'Home: summary → বাকি আদায় → "সব লেনদেন" (no "আজকের লেনদেন" card; b076 brought "সব দেখুন ›" back beside the title)');
  const head = await p.evaluate(() => ({ t: document.querySelector('.fd-title').textContent, chips: [...document.querySelectorAll('.fd-chips .kchip')].map((c) => c.textContent + (c.classList.contains('on') ? '*' : '')), rows: new Set([...document.querySelectorAll('.fd-chips .kchip')].map((c) => Math.round(c.getBoundingClientRect().top))).size, s: !!document.querySelector('#fdSearchBtn') }));
  must(head.t === 'সব লেনদেন' && head.chips.join(' ') === 'সব* বিক্রি বাকি আদায়' && head.rows === 1 && head.s, `"${head.t}": ${head.chips.join(' · ')} on one line, 🔍`);
  let D = await days(p);
  const want = (d) => { const n = new Date(Date.now() - d * DAY); return n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0'); };
  must(JSON.stringify(D.map((x) => x.day)) === JSON.stringify([0, 1, 3, 5, 12].map(want)), `the first page (30 days): ${D.map((x) => x.day).join(', ')} — newest first, empty days skipped`);
  const wd = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহস্পতি', 'শুক্র', 'শনি'];
  must(/^আজ · /.test(D[0].head) && /^গতকাল · /.test(D[1].head) && D[2].head.startsWith(wd[new Date(Date.now() - 3 * DAY).getDay()] + ' · ') && D[3].head.startsWith(wd[new Date(Date.now() - 5 * DAY).getDay()] + ' · ') && !/ · /.test(D[4].head.split('বিক্রি')[0]), `labels: ${D.map((x) => x.head.split(' বিক্রি')[0]).join(' | ')}`);
  must(/^গতকাল · [^,]+, ৮|^গতকাল · [^,]+, [০-৯]+ /.test(D[1].head) && /বিক্রি ৳৮২৫ · ৪টি$/.test(D[1].head) && !D[1].chips /* b081: one line per day, no chips */, `গতকাল: "${D[1].head}" / ${D[1].chips}`);
  // the bands = হিসাব for each day
  const rep = await p.evaluate(async (list) => { const out = []; for (const d of list) { const a = new Date(d + 'T00:00:00+06:00').getTime(); const r = await window.fl.call('svc.report', { from: a, to: a + 86400000 }); out.push([d, r.totals.billed, r.totals.sales, r.totals.cashFromSales, r.totals.credit, r.totals.payments]); } return out; }, D.map((x) => x.day));
  const bandNums = D.map((x) => { const n = (s) => Number(bnD(s).replace(/[০-৯]/g, (c) => '০১২৩৪৫৬৭৮৯'.indexOf(c)).replace(/,/g, '')) * 100; const h = x.head.match(/বিক্রি ৳([০-৯,]+) · ([০-৯]+)টি/); return [x.day, n(h[1]), n(h[2]) / 100]; });
  must(JSON.stringify(bandNums) === JSON.stringify(rep.map((r) => r.slice(0, 3))), 'every day band (বিক্রি, count) = হিসাব for that day (b081: one line, no chips)');
  must(/ক্যাশ · সকাল|Soybean Oil 1L · সকাল/.test(D[1].rows.join(' | ')) && /৳১৯০/.test(D[1].rows.join(' ')) && /বাকি আদায় · Jamal Uddin.*\+৳৫০/.test(D[1].rows.join(' | ')) && /৳৪৬৫ বাকি/.test(D[1].rows.join(' ')), 'rows: cash sale, "৳৪৬৫ বাকি · চাপ দিন", "বাকি আদায় · Jamal Uddin +৳৫০"');
  must(D[1].rows[0].includes('lal genji') && /রাত|সন্ধ্যা/.test(D[1].rows[0]) && /সকাল/.test(D[1].rows[D[1].rows.length - 1]), 'inside a day: newest first; times say সকাল … রাত');
  await p.screenshot({ path: path.join(OUT, 'b075-1-feed.png') });

  // ================================================================================================
  step('2 · the day band sticks while scrolling through its day');
  const stick = await p.evaluate(async () => {
    const v = document.querySelector('#v-counter'), vt = document.querySelector('#fdBar').getBoundingClientRect().bottom - (v.scrollTop ? 0 : 0);
    const dd = [...document.querySelectorAll('#fdList > .fd-day')];
    const at = async (y) => { v.scrollTop = y; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); };
    const out = [];
    for (const i of [1, 2]) {
      const d = dd[i], top = d.getBoundingClientRect().top - v.getBoundingClientRect().top + v.scrollTop;
      await at(top + 120); // inside that day
      const h = d.querySelector('.fd-dh').getBoundingClientRect(), bar = document.querySelector('#fdBar').getBoundingClientRect();
      out.push({ day: d.dataset.day, top: Math.round(h.top - bar.bottom), first: [...document.elementsFromPoint(180, bar.bottom + 20)].some((e) => e.closest('.fd-dh') === d.querySelector('.fd-dh')) });
    }
    return out;
  });
  must(stick.every((s) => Math.abs(s.top) <= 12 && s.first), `scrolled into ${stick.map((s) => s.day).join(' then ')}: each band sits right under the pinned chips (${stick.map((s) => s.top + 'px').join(', ')})`);
  await p.screenshot({ path: path.join(OUT, 'b075-2-sticky.png') });

  // ================================================================================================
  step('3 · filters and search');
  const filt = async (k) => { await p.click(`.fd-chips [data-ftype="${k}"]`); await p.waitForTimeout(900); return days(p); };
  D = await filt('sales');
  must(D.every((d) => d.rows.every((r) => !/বাকি আদায় ·/.test(r))) && D[1].rows.length === 4 && /বিক্রি ৳৮২৫ · ৪টি$/.test(D[1].head), 'বিক্রি: cash and baki sales only; the band still shows the whole day (আদায় ৳৫০)');
  D = await filt('baki');
  must(D.every((d) => d.rows.every((r) => /বাকি|আদায় হয়েছে/.test(r) && !/বাকি আদায় ·/.test(r) && !/Soybean/.test(r))) && D[1].rows.length === 3, 'বাকি: baki sales only (paid off or not)');
  D = await filt('pay');
  must(D.every((d) => d.rows.every((r) => /বাকি আদায় ·/.test(r))) && D.every((d) => d.rows.length === 1), 'আদায়: payments only');
  await p.click('.fd-chips [data-ftype="all"]'); await p.waitForTimeout(900);
  const search = async (q) => { if (!(await p.isVisible('#fdQ'))) await p.click('#fdSearchBtn'); await p.fill('#fdQ', q); await p.waitForTimeout(1100); return days(p); };
  D = await search('রহিমা'); must(D.length && D.every((d) => d.rows.every((r) => /রহিমা বেগম/.test(r))), `Bangla "রহিমা": ${D.reduce((t, d) => t + d.rows.length, 0)} rows, all রহিমা বেগম`);
  D = await search('jamal'); must(D.length && D.every((d) => d.rows.every((r) => /Jamal Uddin/.test(r))), 'English "jamal"');
  D = await search('soyabin'); must(D.length && D.every((d) => d.rows.every((r) => /Soybean|নগদ|ক্যাশ/.test(r))), 'Banglish "soyabin" finds the Soybean Oil sales');
  D = await search('৪৬৫'); must(D.length && D.every((d) => d.rows.every((r) => /৪৬৫/.test(r))), 'Bangla digits "৪৬৫"');
  await p.click('.fd-chips [data-ftype="pay"]'); await p.waitForTimeout(900);
  D = await search('রহিমা'); must(!D.length && /কিছু পাওয়া যায়নি/.test(await p.textContent('#fdList')), 'search inside আদায় for রহিমা: "কিছু পাওয়া যায়নি"');
  await p.click('#fdQx'); await p.click('.fd-chips [data-ftype="all"]'); await p.waitForTimeout(900);
  // the filter is remembered while the app is open
  await p.click('.fd-chips [data-ftype="baki"]'); await p.waitForTimeout(700); await toTab(p, 'khata'); await toTab(p, 'counter'); await feedReady(p);
  must(await p.evaluate(() => document.querySelector('.fd-chips [data-ftype="baki"]').classList.contains('on')), 'the filter stays while the app is open');
  await p.click('.fd-chips [data-ftype="all"]'); await p.waitForTimeout(900);

  // ================================================================================================
  step('4 · closing a baki from the list');
  const sumTxt = () => p.evaluate(() => document.querySelector('#todaySum').innerText.replace(/\s+/g, ' '));
  const s0 = await sumTxt(); D = await days(p);
  const yRow = `#fdList [data-fid="${seed[1].baki}"]`;
  await p.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), yRow);
  await p.click(yRow); await p.waitForSelector('#dlg[open] #csFull');
  await p.click('#csFull'); await p.waitForTimeout(1300);
  const D2 = await days(p);
  const yr = await p.evaluate((s) => document.querySelector(s).innerText.replace(/\s+/g, ' '), yRow);
  must(/৳৪৬৫/.test(yr) && /আদায় হয়েছে/.test(yr), `গতকাল's ৳৪৬৫ row updated in place: "${yr}"`);
  const pi = D2[0].rows.findIndex((r) => /বাকি আদায় · রহিমা বেগম.*\+৳৪৬৫/.test(r)), ei = D2[0].rows.findIndex((r) => /সকাল ১০:১০/.test(r)); // (the seed put some of today's rows later today)
  must(pi >= 0 && (pi < ei || new Date().getHours() * 60 + new Date().getMinutes() < 10 * 60 + 10 /* (before 10:10 the seeded row is newer) */), 'today: "+৳৪৬৫" on top (b081: the day\'s আদায় shows in the summary card)');
  const s1 = await sumTxt();
  must(s0 !== s1 && /আদায় ৳৫১৫/.test(s1), `Home summary: ${s1}`);
  must(D2[1].head === D[1].head && D2.length === D.length, 'the other days were left alone');

  // ================================================================================================
  step('5 · paging, "এখানেই শুরু", "↑ আজ", the last row');
  const end0 = await p.textContent('#fdEnd');
  await p.evaluate(() => { const v = document.querySelector('#v-counter'); v.scrollTop = v.scrollHeight; });
  await p.waitForFunction(() => /এখানেই শুরু/.test(document.querySelector('#fdEnd').innerText), null, { timeout: 15000 });
  D = await days(p);
  const old = D.slice(-2).map((x) => x.head.split(' বিক্রি')[0]);
  must(D.length === 7 && /^[০-৯]+ [^\s]+$/.test(old[0]) && /[০-৯]{4}$/.test(old[1]), `scrolled to the end: older pages loaded (${old.join(' | ')}; last year's date has its year) → "— এখানেই শুরু —" (was "${end0.trim()}")`);
  const last = await p.evaluate(() => { const v = document.querySelector('#v-counter'); v.scrollTop = v.scrollHeight; const rows = [...document.querySelectorAll('#fdList [data-fid]')]; const r = rows[rows.length - 1].getBoundingClientRect(); const nav = document.querySelector('#nav').getBoundingClientRect(); return { b: Math.round(r.bottom), nav: Math.round(nav.top) }; });
  must(last.b <= last.nav, `the last row ends at ${last.b}px, above the bottom nav (${last.nav}px)`);
  must(await p.isVisible('#fdTop') && /↑ আজ/.test(await p.textContent('#fdTop')), '"↑ আজ" shows after scrolling past the cards');
  const pill = await p.evaluate(() => { const a = document.querySelector('#fdTop').getBoundingClientRect(), f = document.querySelector('#nav .sellfab').getBoundingClientRect(), n = document.querySelector('#nav').getBoundingClientRect(); const m = document.querySelector('#vnFab:not(.hidden)'), mr = m && m.getBoundingClientRect();
    return { clear: a.left > f.right || a.right < f.left || a.bottom < f.top, above: a.bottom <= n.top, right: Math.round(innerWidth - a.right), left: Math.round(a.left), mic: !!(mr && !(a.right < mr.left || a.left > mr.right || a.bottom < mr.top || a.top > mr.bottom)), micR: !!(m && m.dataset.side === 'r') }; });
  // (b114: "↑ আজ" sits at the bottom centre, above + Sell)
  must(pill.above && !pill.mic && Math.abs(pill.left - pill.right) <= 2, `above the nav at the bottom centre, clear of the 🎙 ` + JSON.stringify(pill));
  await p.screenshot({ path: path.join(OUT, 'b075-3-end.png') });
  await p.evaluate(() => document.querySelector('#fdTop').click()); /* (b120: a tap where it is — Playwright's scroll-into-view moves the feed under a fixed button) */ await p.waitForFunction(() => document.querySelector('#v-counter').scrollTop < 5, null, { timeout: 5000 });
  must(!(await p.isVisible('#fdTop')), '"↑ আজ" → back at the top (the pill hides)');
  await A.ctx.close();

  // ================================================================================================
  step('6 · 5,000 transactions on a 4× slower CPU; 412×915 night English');
  const B = await phone({ width: 412, height: 915 });
  const q = B.p;
  const t0 = Date.now();
  const n = await q.evaluate(async () => {
    const f = window.fl.call, real = Date.now, DAY = 86400000;
    const ids = []; for (let i = 0; i < 40; i++) ids.push((await f('svc.createCustomer', { name: 'Customer ' + i, phone: '0171100' + String(1000 + i) })).id);
    let n = 0;
    for (let d = 0; d < 120; d++) {
      for (let k = 0; k < 42; k++) {
        const ts = real() - d * DAY - k * 600000; Date.now = () => ts;
        try {
          const c = ids[(d * 7 + k) % ids.length];
          if (k % 5 === 4) await f('svc.createPayment', { customerId: c, amount: 2000, method: 'cash' });
          else if (k % 3 === 0) await f('svc.createSale', { customerId: c, items: [{ name: 'চাল', qty: 1, price: 6000 + k * 100 }], paid: 0 });
          else await f('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'Soybean Oil 1L', qty: 1, price: 19000 }], paid: 19000, method: 'cash' });
          n++;
        } finally { Date.now = real; }
      }
    }
    return n;
  });
  ok(`${n} transactions over 120 days (seeded in ${Math.round((Date.now() - t0) / 1000)} s)`);
  await q.evaluate(async () => { await window.fl.call('local.set', { theme: 'dark', lang: 'en' }); });
  const cdp = await B.ctx.newCDPSession(q);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await q.evaluate(() => { window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: false }); });
  const eng = await q.evaluate(async () => { const a = performance.now(); const r = await window.fl.call('svc.homeFeed', {}); const b = performance.now(); return [Math.round(b - a), r.rows.length]; });
  console.log(`   engine: homeFeed ${eng[0]} ms for ${eng[1]} rows (4× CPU)`);
  await toTab(q, 'khata');
  const r0 = Date.now();
  await q.evaluate(() => [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === 'counter').click()); await home(q);
  // (b103: Home draws today first and more days as the list is scrolled — not the whole 30-day page at once)
  await q.waitForFunction(() => document.querySelectorAll('#fdList .fd-day [data-fid]').length >= 40, null, { timeout: 60000 });
  const firstMs = Date.now() - r0;
  console.log(`   drawing the list: ${await q.evaluate(() => window.__flFeedMs)} ms`);
  const nRows = await q.evaluate(() => document.querySelectorAll('#fdList [data-fid]').length);
  // scroll like a thumb: 40 flicks of 700 px, one per 120 ms, measuring frames
  const sc = await q.evaluate(async () => {
    const v = document.querySelector('#v-counter'); window.__lt = [];
    const frames = []; let last = performance.now(), on = true;
    const tick = (t) => { frames.push(t - last); last = t; if (on) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    for (let i = 0; i < 40; i++) { v.scrollBy(0, 700); await new Promise((r) => setTimeout(r, 120)); }
    on = false; await new Promise((r) => setTimeout(r, 200));
    frames.sort((a, b) => a - b);
    return { p95: Math.round(frames[Math.floor(frames.length * 0.95)]), max: Math.round(frames[frames.length - 1]), long: window.__lt.slice(), loaded: document.querySelectorAll('#fdList .fd-day').length };
  });
  console.log(`   Home with its first page: ${nRows} rows / 30 days ready in ${firstMs} ms (4× CPU); scrolling: frame p95 ${sc.p95} ms, worst ${sc.max} ms, long tasks ${JSON.stringify(sc.long)}, days loaded ${sc.loaded}`);
  must(sc.p95 <= 50 && firstMs < 15000, `smooth on a 4× slower CPU: 95% of frames ≤ ${sc.p95} ms while flicking through ${sc.loaded} days`);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const night = await q.evaluate(() => { const h = document.querySelector('.fd-dh'); return { bg: getComputedStyle(h).backgroundColor, l: getComputedStyle(h.querySelector('.fd-dl')).color, d: getComputedStyle(h.querySelector('.fd-dd') || h.querySelector('.fd-dl')).color, t: h.innerText.replace(/\s+/g, ' ') }; });
  must(night.bg === 'rgb(30, 51, 84)' && night.l === 'rgb(244, 247, 251)' && night.d === 'rgb(180, 194, 211)', `night band #1E3354, label #F4F7FB, date #B4C2D3 ("${night.t}")`);
  await q.screenshot({ path: path.join(OUT, 'b075-4-night-en.png') });
  await q.evaluate(() => document.querySelector('#fdTop').click()); await q.waitForFunction(() => document.querySelector('#v-counter').scrollTop < 2, null, { timeout: 10000 }); await q.waitForTimeout(300); // (b103: back up a longer list — wait for the top, not a fixed time)
  const enHead = await q.evaluate(() => document.querySelector('.fd-title').textContent + ' | ' + [...document.querySelectorAll('.fd-chips .kchip')].map((c) => c.textContent).join(' ') + ' | ' + document.querySelector('.fd-dh1').innerText.replace(/\s+/g, ' '));
  must(/^All transactions \| All Sales Baki Collected \| Today · /.test(enHead), `English: ${enHead}`);
  await q.screenshot({ path: path.join(OUT, 'b075-5-night-en-top.png') });
  await B.ctx.close();
  must(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await browser.close(); srv.close && srv.close();
  console.log('\nb075: all passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
