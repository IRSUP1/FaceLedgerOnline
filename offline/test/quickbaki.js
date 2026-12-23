#!/usr/bin/env node
/*
 * Quick Baki (name/photo-less credit): a baki sale saved with no customer lands in the Khata
 * "Quick baki · no name" group; its amount counts in the total; it can be given a name (moves to
 * Named customers) or linked to a saved customer (balance merges), and never leaves the device.
 *
 *   node test/quickbaki.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-qb-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'Karim Store', ownerName: 'Karim', plan: 'basic', days: 200, maxDevices: 5 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(path.dirname(APP), 'assets'), { recursive: true });

  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, permissions: ['camera'],
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported/.test(m.text())) errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const shot = (n) => p.screenshot({ path: path.join(OUT, n + '.png') });
  const home = () => p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && v.querySelector('.home'); }, null, { timeout: 30000 });
  const toKhata = async () => { await p.evaluate(() => { const b = [...document.querySelectorAll('#nav button')].find((x) => x.dataset.tab === 'khata'); b && b.click(); }); await p.waitForFunction(() => document.querySelector('#v-khata .khata'), null, { timeout: 8000 }); await p.waitForTimeout(250); };

  await p.goto('file://' + APP);
  await p.waitForSelector('#obNew, .lang-card', { timeout: 60000 }); if (await p.$('.lang-card')) { await p.click('#langGo'); await p.waitForSelector('#obNew', { timeout: 20000 }); } // (a new phone: the language screen first)
  await p.evaluate(async () => {
    await window.fl.call('local.set', { lang: 'en' });
    await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await window.fl.call('auth.setupOwner', { name: 'Karim', pin: '1234', shopName: 'Karim Store' });
    await window.fl.call('svc.saveProduct', { name: 'Rice 1kg', price: 6000, unit: 'kg' });
    window.__named = (await window.fl.call('svc.createCustomer', { name: 'Shirin Akter', phone: '01822000002' })).id;
  });
  await home(); await p.waitForTimeout(300);

  step('a baki sale with no customer saves as a Quick Baki (no name, no photo)');
  const qb = await p.evaluate(async () => {
    const r = await window.fl.call('svc.createQuickBaki', { items: [{ name: 'Rice 1kg', qty: 2, price: 6000 }], paid: 0, method: 'baki', tag: 'lal genji' });
    const list = await window.fl.call('svc.listCustomers');
    const c = list.find((x) => x.id === r.id);
    return { id: r.id, due: r.due, quick: c && c.quick, name: c && c.name, tag: c && c.notes };
  });
  must(qb.due === 12000 && qb.quick === 1 && !qb.name, 'saved with amount only: quick flag set, no name, due ৳120');
  must(qb.tag === 'lal genji', 'the optional tag is kept');

  step('the Khata shows a Quick Baki group with its own subtotal, above named customers');
  await toKhata();
  await p.waitForSelector('#khQuick', { timeout: 5000 }).catch(() => {}); must(await p.$('#khQuick'), 'a Quick Baki section is shown');
  const head = await p.textContent('#kqToggle');
  must(/Nameless baki/i.test(head) && /120/.test(head), // (b101: one line — "Nameless baki · 1 … ৳120 ›")
    'header has the title and the ৳120 subtotal: ' + head.replace(/\s+/g, ' ').trim());
  await p.click('#kqToggle'); await p.waitForTimeout(300); // (b101: closed until tapped)
  must(await p.$('#khQuick .kq-row .av.anon'), 'the entry has a dashed "?" avatar');
  must(/lal genji/.test(await p.textContent('#khQuick .kq-row')), 'the tag shows on the entry');
  must(/170|120/.test(await p.textContent('.kh-hero')), 'the total baki hero includes the quick baki');
  must(!(await p.$eval('#khList', (e) => e.textContent)).match(/lal genji/), 'the quick baki is not duplicated in the named list');
  await shot('qb-khata');

  step('Home lists it as "Quick baki" with one Baki tag; the setup banner stays on Home');
  must(!(await p.$('#setupOpen')), 'no "finish setting up" banner on Khata');
  await p.evaluate(() => { const b = [...document.querySelectorAll('#nav button')].find((x) => x.dataset.tab === 'counter'); b && b.click(); });
  await p.waitForFunction(() => document.querySelector('#fdList [data-fid]'), null, { timeout: 8000 }); // (b102: Home's list today)
  const row = await p.$eval('#fdList [data-fid]', (e) => ({ title: e.querySelector('.txr-m b').textContent.trim(), tags: [...e.querySelectorAll('.txr-amt, .bk-due')].map((x) => x.className + ':' + x.textContent.trim()) }));
  must(row.title === 'lal genji' && row.tags.length === 1 && /bk-due/.test(row.tags[0]) && /due$/.test(row.tags[0]), 'the entry is titled by its tag, only what is left in red, "… due" (b073): ' + JSON.stringify(row));
  const strip = await p.$eval('#setupOpen .ring', (e) => e.textContent.trim()).catch(() => '0');
  const openSteps = await p.$$eval('#detail-counter .gs-step:not(.done)', (e) => e.length);
  must(String(openSteps) === strip || (strip === '0' && openSteps === 0), `the banner count (${strip}) matches the Welcome card's open steps (${openSteps})`);
  await toKhata();

  step('a quick baki can be given a name (moves to Named customers)');
  await p.evaluate((id) => { window.__qid = id; }, qb.id);
  await p.evaluate(async () => { await window.fl.call('svc.updateCustomer', { id: window.__qid, name: 'Rickshaw Rahim' }); });
  const afterName = await p.evaluate(async () => { const c = (await window.fl.call('svc.listCustomers')).find((x) => x.id === window.__qid); return { quick: c.quick, name: c.name }; });
  must(afterName.quick === 0 && afterName.name === 'Rickshaw Rahim', 'naming it clears the quick flag');

  step('linking a quick baki to a saved customer merges the balance');
  const merged = await p.evaluate(async () => {
    const r = await window.fl.call('svc.createQuickBaki', { items: [{ name: 'Rice 1kg', qty: 1, price: 6000 }], paid: 0, method: 'baki' });
    const before = (await window.fl.call('svc.listCustomers')).find((x) => x.id === window.__named).due || 0;
    await window.fl.call('svc.mergeQuick', { fromId: r.id, toId: window.__named });
    const list = await window.fl.call('svc.listCustomers');
    const named = list.find((x) => x.id === window.__named);
    const quickGone = !list.find((x) => x.id === r.id);
    return { before, namedDue: named.due, quickGone };
  });
  must(merged.namedDue === merged.before + 6000 && merged.quickGone, 'the ৳60 moved onto the saved customer and the quick entry is retired');

  step('no page errors through the whole flow');
  must(errs.length === 0, 'no page errors: ' + JSON.stringify(errs.slice(0, 3)));

  console.log('\nALL QUICK BAKI CHECKS PASSED');
  await browser.close(); srv.close && srv.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
