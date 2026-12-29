#!/usr/bin/env node
/*
 * b134 — usage data and crash notes go to FaceLedger's own server. The page with a stand-in for Android (cloud-mock.js)
 * and a stand-in server; every request the app makes is also given to the real worker.js (cloudflare/test/fake-d1.js).
 *  1. না: nothing is stored, nothing is sent           2. হ্যাঁ: one request a day, only allowed fields
 *  3. offline for 3 days: sent once, with the right days  4. the answer is lost: sent again, counted once
 *  5. a made-up crash with a name, a phone, an amount and a path in its message: none of it anywhere
 *  6. an old server: quiet, tried again another day      7. never more than 7 days
 *  8. switched off: what waits is deleted at once         9. the question and the privacy page, bn and en
 *   node test/b134.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');
const { startWorker } = require('../../cloudflare/test/fake-d1.js');
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-134-'));
const J = JSON.stringify, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), DAY = 86400000;
const step = (m) => console.log(`\n▶ ${m}`), ok = (m) => console.log(`  ✓ ${m}`);
const bad = []; const is = (what, got, want = true) => { if (J(got) === J(want)) ok(what); else { bad.push(what); console.log(`  ✗ ${what}: ${J(got)}, want ${J(want)}`); } };

async function main() {
  let ago = 10; // the phone and the server live this many days ago; it goes down as the days pass
  const day = (n = ago) => new Date(Date.now() - n * DAY + 6 * 36e5).toISOString().slice(0, 10);
  const srv = await startMockServer({ now: () => Date.now() - ago * DAY });
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'মায়ের দোয়া স্টোর', ownerName: 'করিম', plan: 'standard', days: 200, maxDevices: 5 });
  const real = await startWorker();
  const rs = (await real.admin('POST', '/shops', { name: 'T', phone: '01711000009', ownerName: 'T', plan: 'basic', days: 30, maxDevices: 9 })).body.shop;
  await real.admin('POST', `/shops/${rs.id}/reset-password`, { password: 'secret1' });
  const token = (await real.call('POST', '/api/v1/activate', { body: { phone: '01711000009', password: 'secret1', deviceName: 'T' } })).body.token;
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, J({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'ignore', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(TMP, 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka', userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  const p = await ctx.newPage(), errs = [], says = [];
  p.on('pageerror', (e) => { if (!/MADE-UP/.test(e.message)) errs.push(e.message); }); p.on('dialog', (d) => d.accept());
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|MADE-UP/.test(m.text())) errs.push(m.text()); });
  await p.exposeFunction('__ago', () => ago);
  await ctx.addInitScript({ path: path.join(__dirname, 'cloud-mock.js') });

  const sent = () => srv.requests.filter((r) => r.path === '/api/v1/usage');
  const store = () => p.evaluate(() => JSON.parse(localStorage.getItem('fl.usage')));
  const rowsOf = (r) => r.body.parts.flatMap((x) => x.rows);
  const crashesOf = (r) => r.body.parts.flatMap((x) => x.crashes);
  const toReal = async (r) => { try { real.sql.exec("DELETE FROM usage_calls WHERE k LIKE 'p:%'"); } catch (e) { /* no table yet */ } return (await real.call('POST', '/api/v1/usage', { token, raw: r.raw })).body; }; // (these days pass in minutes)
  const has = () => real.sql.prepare('SELECT day, build, event, detail, n FROM usage_days ORDER BY day, event, detail').all().map((r) => ({ ...r }));
  const unlock = async () => {
    await p.waitForFunction(() => document.querySelector('.pinpad') || document.querySelector('#homeReceive') || /কাউন্টারে কে আছেন|Who is using the counter/.test(document.body.innerText), null, { timeout: 60000 });
    if (!(await p.$('.pinpad')) && !(await p.$('#homeReceive'))) { await p.getByText('করিম', { exact: true }).first().click(); await p.waitForSelector('.pinpad'); }
    if (await p.$('.pinpad')) for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`);
    await p.waitForSelector('#homeReceive', { timeout: 30000 });
  };
  let shiftScript = 0;
  const open = async () => { // the app is opened, `ago` days ago
    await ctx.addInitScript(([k, ms]) => { if (window.__sh && window.__sh > k) return; window.__sh = k; const D = window.__D || (window.__D = Date); class S extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() - ms); } static now() { return D.now() - ms; } } window.Date = S; }, [++shiftScript, ago * DAY]);
    await p.goto('file://' + APP); await unlock(); await sleep(500);
  };
  const sale = (amount) => p.evaluate(async (a) => { const c = (await window.fl.call('svc.listCustomers', {})).find((x) => x.name === 'রহিমা বেগম') || await window.fl.call('svc.createCustomer', { name: 'রহিমা বেগম', phone: '01712345678' }); await window.fl.call('svc.createSale', { customerId: c.id, amount: a, paid: 0 }); }, amount);
  const waitSent = async (n, ms = 40000) => { const t = Date.now(); while (Date.now() - t < ms && sent().length < n) await sleep(250); await sleep(600); return sent().length; };
  const back = () => p.evaluate(() => { window.dispatchEvent(new Event('online')); }); // the internet is back (the app tries 10 s later)
  const SECRET = /রহিমা|বেগম|01712345678|1712345678|77777|777\.77|করিম|মায়ের|01711000001|\/data\/|MADE-UP/;

  step('1 · না: nothing stored, nothing sent');
  await ctx.addInitScript(([k, ms]) => { window.__sh = k; const D = window.__D = Date; class S extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() - ms); } static now() { return D.now() - ms; } } window.Date = S; }, [0, ago * DAY]);
  await p.goto('file://' + APP); await p.waitForSelector('.lang-card', { timeout: 60000 }); await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
  await p.evaluate(async () => { const f = window.fl.call; await f('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' }); await f('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: 'মায়ের দোয়া স্টোর' }); });
  await p.waitForSelector('#usageCard', { timeout: 30000 });
  const card = await p.textContent('#usageCard');
  is('the question names our own server', /FaceLedger-এর নিজের সার্ভারে \(Cloudflare\)/.test(card));
  is('before any answer nothing is stored', await store(), null);
  await sleep(300); await p.screenshot({ path: path.join(OUT, 'b134-1-question.png') });
  await p.click('#ucNo'); await sale(7777700);
  await p.evaluate(() => { setTimeout(() => { throw new TypeError('MADE-UP রহিমা বেগম 01712345678'); }, 0); });
  await open(); await sleep(19000);
  is('no counts on the phone', await p.evaluate(() => Object.keys(localStorage).filter((k) => /^fl\.usage/.test(k))), []);
  is('no request', sent().length, 0);

  step('2 · হ্যাঁ: one request a day, only allowed fields');
  await p.evaluate(() => window.fl.call('usage.set', { on: true }).then(() => window.fl.call('usage.event', { name: 'app_open' })));
  await p.evaluate(async () => { for (const params of [{ mode: 'cash', by: 'amount', amount: 7777700, name: 'রহিমা' }, { mode: '01712345678', by: 'items' }]) await window.fl.call('usage.event', { name: 'sale_done', params }); await window.fl.call('usage.event', { name: 'customer_name', params: { name: 'রহিমা' } }); });
  await sale(7777700);
  is('one request', await waitSent(1), 1);
  const r1 = sent()[0];
  is('only the parts field', Object.keys(r1.body), ['parts']);
  is('only the allowed row fields', rowsOf(r1).every((r) => J(Object.keys(r)) === J(['day', 'build', 'event', 'detail', 'n'])));
  is('the counts', rowsOf(r1).map((r) => [r.day, r.event, r.detail, r.n]), [[day(), 'app_open', '', 1], [day(), 'sale_done', 'by=items', 1], [day(), 'sale_done', 'mode=baki,by=amount', 1], [day(), 'sale_done', 'mode=cash,by=amount', 1]]);
  is('no name, phone or amount in it', SECRET.test(r1.raw), false);
  is('only the token goes with it', Object.keys(r1.headers).filter((h) => /^x-|cookie|device|install/i.test(h)), []);
  is('the real server stores every row', await toReal(r1), { ok: true, stored: 4 });
  is('nothing waits', await store(), { c: {}, x: {}, parts: [] });
  await sale(100); await open(); await back(); await sleep(19000);
  is('opened again and sold again the same day: no second request', sent().length, 1);
  is('the new sale waits, the app is not counted as opened twice', Object.keys((await store()).c).map((k) => k.split('|')[2]), ['sale_done']);

  step('3 · offline for 3 days: sent once, with the right days');
  srv.setOffline(true);
  for (let i = 0; i < 3; i++) { ago--; await open(); await sale(100 + i); if (i === 1) await sale(5); await sleep(17000); } // (each day it tries and fails)
  is('nothing arrived', sent().length, 1);
  ago--; srv.setOffline(false); await open(); await waitSent(2); await back(); await sleep(14000);
  is('one request after 3 days', sent().length, 2);
  const r2 = sent()[1], sum = {};
  for (const r of rowsOf(r2)) sum[r.day + ' ' + r.event] = (sum[r.day + ' ' + r.event] || 0) + r.n;
  is('every day with its own counts', sum, { [day(10) + ' sale_done']: 1, [day(9) + ' app_open']: 1, [day(9) + ' sale_done']: 1, [day(8) + ' app_open']: 1, [day(8) + ' sale_done']: 2, [day(7) + ' app_open']: 1, [day(7) + ' sale_done']: 1, [day(6) + ' app_open']: 1 });
  const s2 = await toReal(r2); is('the real server stores all of it', s2.stored, rowsOf(r2).length);

  step('4 · the answer is lost: the same request again, counted once');
  ago--; srv.setUsage('lost'); await open(); await sale(100); await waitSent(3);
  srv.setUsage('ok'); await back(); await waitSent(4);
  const [a, b] = sent().slice(2, 4);
  is('sent again with the same number', a.body.parts[0].id === b.body.parts[0].id && a.raw === b.raw);
  is('the first is stored', (await toReal(a)).stored, rowsOf(a).length);
  is('the second adds nothing', await toReal(b), { ok: true, stored: 0 });
  is('opened once that day, on the server', has().filter((r) => r.day === day() && r.event === 'app_open').map((r) => r.n), [1]);

  step('5 · a made-up crash: no name, phone, amount or path');
  ago--;
  await p.evaluate((d) => { window.__cloud.dev.notes = [{ day: d, build: 134, android: '13', kind: 'java.lang.IllegalStateException', place: 'FLDevicePlugin:1337' }]; window.__cloud.save(); }, day());
  await open();
  await p.evaluate(() => {
    const msg = 'MADE-UP রহিমা বেগম 01712345678 owes 777.77 at /data/user/0/x.db:77777:01712\n    at 01712345678:777:77';
    setTimeout(() => { throw new TypeError(msg); }, 0);
    setTimeout(() => { const e = new Error(msg); e.name = 'রহিমা'; throw e; }, 0);
    Promise.reject(new RangeError(msg));
    Promise.reject(Object.assign(new Error(msg), { code: 'offline' })); // (an answer of the app, not a crash)
  });
  await sleep(500);
  const note = await p.evaluate(() => Object.keys(localStorage).filter((k) => /^fl\.usage/.test(k)).map((k) => localStorage.getItem(k)).join(' '));
  is('three page errors noted, nothing of the message', [Object.keys(JSON.parse(note.split(' ')[0].startsWith('{"c"') ? note.split(' ')[0] : note.split(' ')[1]).x).length, SECRET.test(note)], [3, false]);
  await waitSent(5);
  const r5 = sent()[4];
  is('the request: types, lines and columns only', crashesOf(r5).map((c) => c.kind).sort(), ['java.lang.IllegalStateException', 'page:Error', 'page:RangeError', 'page:TypeError']);
  is('only the allowed crash fields', crashesOf(r5).every((c) => J(Object.keys(c)) === J(['day', 'build', 'android', 'kind', 'place', 'n']) && c.android === '13' && /^(FLDevicePlugin:1337|\d+:\d+)$/.test(c.place)));
  is('nothing of the message', SECRET.test(r5.raw), false);
  is('the column inside the message is not taken for a place', /777:77|77777/.test(r5.raw), false);
  is('the real server stores them', (await toReal(r5)).stored, rowsOf(r5).length + crashesOf(r5).length);

  step('6 · an old server without /api/v1/usage');
  ago--; srv.setUsage('old'); await open(); await sale(100); await waitSent(6); await back(); await sleep(14000);
  is('asked once, then quiet for the day', sent().length, 6);
  is('no message on the screen', await p.evaluate(() => [...document.querySelectorAll('.toast, #toast, .toasts > *')].map((x) => x.textContent.trim()).filter(Boolean).join('|')), '');
  is('the counts are kept', (await store()).parts.length, 1);
  ago--; srv.setUsage('ok'); await open(); await waitSent(7);
  is('the next day it goes, both days', [...new Set(rowsOf(sent()[6]).map((r) => r.day))], [day(3), day(2)]);
  await toReal(sent()[6]);

  step('7 · never more than 7 days');
  const seven = await p.evaluate(async () => {
    const real = window.Date; for (let d = 9; d >= 0; d--) { window.Date = class extends real { constructor(...a) { if (a.length) super(...a); else super(real.now() - d * 864e5); } static now() { return real.now() - d * 864e5; } }; await window.fl.call('usage.event', { name: 'camera_on' }); }
    window.Date = real; return [...new Set(Object.keys(JSON.parse(localStorage.getItem('fl.usage')).c).map((k) => k.slice(0, 10)))].length;
  });
  is('10 days of counts: the newest 7 are kept', seven, 7);

  step('8 · switched off: deleted at once, nothing more is sent');
  await p.evaluate(() => { [...document.querySelectorAll('#nav button')].find((x) => x.dataset.tab === 'settings').click(); }); await sleep(700);
  await p.click('.snav [data-st="privacy"]'); await p.waitForSelector('#usageOn'); await sleep(400);
  is('the switch shows on', await p.isChecked('#usageOn'));
  await p.locator('.privacy-doc').scrollIntoViewIfNeeded(); await p.evaluate(() => { const h = [...document.querySelectorAll('.privacy-doc h3')][2]; h.scrollIntoView({ block: 'start' }); window.scrollBy(0, -140); }); await sleep(300);
  await p.screenshot({ path: path.join(OUT, 'b134-2-privacy.png') });
  const pv = await p.evaluate(() => document.querySelector('.privacy-doc').innerText);
  is('the privacy page: our own server, totals only', /FaceLedger-এর নিজের সার্ভারে \(Cloudflare\)/.test(pv) && /শুধু মোট সংখ্যা/.test(pv));
  await p.click('#usageOn'); await sleep(200);
  is('counts and crash notes gone at once', await store(), null);
  is('Android is told', await p.evaluate(() => window.__cloud.calls.filter((c) => c.m === 'usageConsent').pop().o.on), false);
  await sale(100); ago--; await open(); await sleep(19000);
  is('nothing sent, nothing stored', [sent().length, await store()], [7, null]);

  step('9 · in English; and the whole count on the real server');
  await p.evaluate(async () => { await window.fl.call('local.set', { lang: 'en' }); }); await open();
  await p.evaluate(() => { [...document.querySelectorAll('#nav button')].find((x) => x.dataset.tab === 'settings').click(); }); await sleep(700);
  await p.click('.snav [data-st="privacy"]'); await p.waitForSelector('.privacy-doc'); await sleep(400);
  await p.evaluate(() => { const h = [...document.querySelectorAll('.privacy-doc h3')][2]; h.scrollIntoView({ block: 'start' }); window.scrollBy(0, -140); }); await sleep(300);
  await p.screenshot({ path: path.join(OUT, 'b134-3-privacy-en.png') });
  const en = await p.evaluate(() => document.querySelector('.privacy-doc').innerText);
  is('the English page says the same, and does not say that nothing goes to Google', /FaceLedger’s own server \(Cloudflare\)/.test(en) && /totals only/.test(en) && !/Google/.test(en + pv));
  is('every day opened once', has().filter((r) => r.event === 'app_open').map((r) => [r.day, r.n]), [10, 9, 8, 7, 6, 5, 4, 3, 2].map((n) => [day(n), 1]));
  is('nothing of the shop in the server\'s tables', SECRET.test(J([has(), real.sql.prepare('SELECT * FROM crashes').all(), real.sql.prepare('SELECT * FROM usage_calls').all()])), false);
  is('no other request carried counts', srv.requests.filter((r) => r.path !== '/api/v1/usage' && /app_open|sale_done|page:/.test(r.raw)).length, 0);
  is('no error in the app', errs, []);

  await browser.close(); await srv.close(); fs.rmSync(TMP, { recursive: true, force: true });
  console.log(bad.length ? `\nFAILED ${bad.length}: ${bad.join(' · ')}` : '\nAll b134 checks passed.');
  process.exit(bad.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
