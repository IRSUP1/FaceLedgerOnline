#!/usr/bin/env node
/*
 * b037: supplier dena + buy on credit, close the day, sell by taka, baki limit, share khata picture,
 * reorder list, payment methods, online backup (with a stand-in for the Android side), night summary.
 * 720x1600 phone (360x800 @2x), English and Bangla, light and dark, offline (no network after login).
 *
 *   node test/shopbooks.js            (SHOTS=1 keeps every screenshot)
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-sb-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const tk = (n) => Math.round(n * 100);

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'Karim Store', ownerName: 'Karim', plan: 'basic', days: 200, maxDevices: 5 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  if (!process.env.NOBUILD) execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(path.dirname(APP), 'assets'), { recursive: true });

  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported/.test(m.text())) errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const shot = (n) => p.screenshot({ path: path.join(OUT, n + '.png') });
  const fl = (name, args) => p.evaluate(([n, a]) => window.fl.call(n, a), [name, args]);
  const home = () => p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && v.querySelector('.home'); }, null, { timeout: 30000 });
  const dlgOpen = () => p.waitForFunction(() => { const d = document.querySelector('#dlg'); return d && d.open && !d.classList.contains('closing'); }, null, { timeout: 8000 });
  const dlgClosed = async () => { try { await p.waitForFunction(() => { const d = document.querySelector('#dlg'); return !d.open; }, null, { timeout: 8000 }); } catch (e) { const er = await p.evaluate(() => [...document.querySelectorAll('#dlg .err')].map((x) => x.textContent).join(' | ') + ' toasts: ' + (document.querySelector('#toasts') || {}).textContent); await p.screenshot({ path: path.join(OUT, 'sb-fail.png') }); throw new Error('dialog did not close: ' + er); } };
  const more = async (tab) => { await p.evaluate((tb) => { const b = [...document.querySelectorAll('#nav button')].find((x) => x.dataset.tab === 'settings'); b.click(); }, tab); await p.waitForSelector('#v-settings [data-st]'); await p.click(`#v-settings [data-st="${tab}"]`); await p.waitForTimeout(400); };
  const theme = (th) => p.evaluate((x) => window.fl.call('local.set', { theme: x }), th);

  await p.goto('file://' + APP);
  await p.waitForSelector('#obNew, .lang-card', { timeout: 60000 }); if (await p.$('.lang-card')) { await p.click('#langGo'); await p.waitForSelector('#obNew', { timeout: 20000 }); } // (a new phone: the language screen first)
  await p.evaluate(async () => {
    await window.fl.call('local.set', { lang: 'en' });
    await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await window.fl.call('auth.setupOwner', { name: 'Karim', pin: '1234', shopName: 'Karim Store' });
    await window.fl.call('svc.saveSettings', { key: 'shop', value: { name: 'Karim Store', phone: '01711000001' } });
  });
  await home(); await p.waitForTimeout(400);
  await p.evaluate(async () => { try { await window.fl.call('local.set', { confirmAfterSave: false }); window.__fl.S.app.local.confirmAfterSave = false; } catch (e) { /* older build */ } }); // (b069: this test checks the toast; test/b069-p2.js covers the card)
  await ctx.setOffline(true); // airplane mode from here on
  module.exports.ctx = { p, fl, shot, must, step, home, dlgOpen, dlgClosed, more, theme, tk, errs };
  await require('./shopbooks-steps.js')(module.exports.ctx);
  must(!errs.length, 'no page errors: ' + errs.slice(0, 5).join(' | '));
  await browser.close(); await srv.close();
  console.log('\nALL PASSED');
}
main().catch((e) => { console.error(e); process.exit(1); });
