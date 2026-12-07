'use strict';
// b039: fixes from the screen recording
module.exports = async function (T) {
  const { p, fl, shot, must, step, dlgOpen, dlgClosed, more, theme } = T;
  const toTab = async (tab) => { await p.evaluate((x) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === x).click(); }, tab); await p.waitForTimeout(500); };
  const homeNums = () => p.evaluate(() => ({ skel: document.querySelectorAll('#todaySum .skel').length, hero: document.querySelector('#todaySum .ts-hero b').textContent.trim(), tx: document.querySelectorAll('#todayTx .txr').length }));

  step('Home: the numbers load (no grey skeletons) — on open, after a sale, after switching tabs, after unlock');
  await toTab('counter'); await p.waitForTimeout(800);
  let h = await homeNums();
  must(h.skel === 0 && /৳/.test(h.hero) && h.tx > 0, 'Home shows today\'s numbers: ' + JSON.stringify(h));
  const before = h.hero;
  await fl('svc.createSale', { customerId: 'cash-sale', items: [{ name: 'Lux soap', qty: 1, price: 6500 }], paid: 6500, method: 'cash' });
  await p.waitForFunction((b) => document.querySelector('#todaySum .ts-hero b').textContent.trim() !== b, before, { timeout: 5000 });
  ok('a sale saved updates the Today card by itself');
  await toTab('khata'); await toTab('counter'); h = await homeNums();
  must(h.skel === 0 && /৳/.test(h.hero), 'after switching tabs');
  await p.click('#lockBtn'); await p.waitForSelector('.pinpad', { timeout: 8000 });
  await p.evaluate(() => { document.querySelector('#todaySum').innerHTML = ''; document.querySelector('#todayTx').innerHTML = ''; }); // as if drawn behind the lock
  for (const k of ['1', '2', '3', '4']) await p.click(`.pinpad [data-k="${k}"]`); await p.click('.pinpad [data-k="ok"]').catch(() => {});
  await p.waitForFunction(() => !document.querySelector('#lockLayer').innerHTML.trim(), null, { timeout: 8000 });
  await p.waitForFunction(() => /৳/.test((document.querySelector('#todaySum .ts-hero b') || {}).textContent || '') && document.querySelectorAll('#todayTx .txr').length > 0, null, { timeout: 5000 });
  ok('after unlock the card and Today\'s entries are drawn again');
  await shot('b39-01-home');

  step('Header: title, help and lock only (no days chip, no log-out icon)');
  must(!(await p.$('#syncPill')) && !(await p.$('#logoutBtn')) && !(await p.$('#helpBtn')) && await p.$('#lockBtn'), 'header trimmed (help is in আরও › সাহায্য now)');

  step('Bottom nav: ~64px + safe area, Sell label on the same line as the others, small pill behind the active icon');
  const nav = await p.evaluate(() => {
    const sb = document.querySelector('#sidebar').getBoundingClientRect();
    const labs = [...document.querySelectorAll('#nav button .nl')].map((l) => Math.round(l.getBoundingClientRect().bottom));
    const on = document.querySelector('#nav button.on'), oi = on.querySelector('.ni').getBoundingClientRect();
    return { h: Math.round(sb.height), labs, onBg: getComputedStyle(on).backgroundColor, pill: [Math.round(oi.width), Math.round(oi.height)], pillBg: getComputedStyle(on.querySelector('.ni')).backgroundColor };
  });
  must(nav.h <= 70, 'nav height ' + nav.h + 'px');
  must(Math.max(...nav.labs) - Math.min(...nav.labs) <= 1, 'all labels (with Sell) on one baseline: ' + nav.labs.join(','));
  must(/rgba\(0, 0, 0, 0\)|transparent/.test(nav.onBg) && nav.pill[1] <= 34 && !/rgba\(0, 0, 0, 0\)/.test(nav.pillBg), 'active: a small pill behind the icon only ' + JSON.stringify(nav.pill));

  step('Sell sheet, empty: no Discount / Cash received; quick-pick tiles whole');
  await p.click('#nav [data-sell]'); await dlgOpen(); await p.waitForTimeout(500);
  if (await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode'))) { await p.click('[data-smode="items"]'); await p.waitForTimeout(200); }
  const sm = await p.evaluate(() => {
    const links = document.querySelector('#dlg .bill-links'), dock = document.querySelector('#dlg .sell-dock').getBoundingClientRect();
    const tiles = [...document.querySelectorAll('#pickArea .qp')].map((q) => { const r = q.getBoundingClientRect(), pr = q.querySelector('.qp-pr').getBoundingClientRect(); return { b: r.bottom, pb: pr.bottom }; });
    return { hidden: getComputedStyle(links).display === 'none', dockTop: dock.top, worst: Math.max(...tiles.map((x) => x.pb)), n: tiles.length };
  });
  must(sm.hidden, 'Discount and Cash received are hidden with 0 items');
  must(sm.worst <= sm.dockTop, `all ${sm.n} quick picks show name + price above the dock`);
  await shot('b39-02-sell-empty');
  await p.click('#pickArea .qp'); await p.waitForTimeout(200);
  const row = await p.evaluate(() => { const r = document.querySelector('#dlg .bill-links'); const ls = [...r.querySelectorAll('.blink')].map((l) => Math.round(l.getBoundingClientRect().top)); return { shown: getComputedStyle(r).display !== 'none', ls }; });
  must(row.shown && row.ls.length >= 2 && row.ls[0] === row.ls[1], 'with an item: "+ Discount" and "+ What the customer gave" as small links in one row');
  step('Sell sheet close: content fades out first, the empty sheet shrinks');
  await p.click('#dlg .sh-x'); await p.waitForSelector('#dcDrop'); // (b064: a bill with items asks first)
  await p.click('#dcDrop');
  await p.waitForTimeout(130);
  const op = await p.evaluate(() => [...document.querySelectorAll('#dlgForm > *:not(.sell-dock)')].map((e) => +getComputedStyle(e).opacity));
  must(op.length && op.every((o) => o < 0.05), 'content opacity after 130 ms: ' + op.join(','));
  await dlgClosed();

  step('More pages: one title (the header); Shop has one Save at the bottom that saves the baki limit too');
  await more('shop');
  must(await p.evaluate(() => getComputedStyle(document.querySelector('#sbody > h2')).display === 'none'), 'no second "Shop" title');
  must((await p.$$('#sbody button.primary')).length === 1 && await p.$('#sbody .shop-save button'), 'one Save button, at the bottom');
  await p.fill('#shopForm [name=lim]', '750'); await p.fill('#shopForm [name=name]', 'Karim Store');
  await p.click('#sbody .shop-save button'); await p.waitForTimeout(500);
  must((await fl('svc.getSettings')).credit.defaultLimit === '75000', 'the one Save saved the shop limit');
  await fl('svc.saveSettings', { key: 'credit', value: { defaultLimit: '0' } });
  await shot('b39-03-shop');
  await more('account'); await p.waitForTimeout(300);
  const acc = await p.evaluate(() => { const bs = [...document.querySelectorAll('#sbody .acc-btns button')]; const v = document.querySelector('#v-settings'); v.scrollTop = v.scrollHeight; const navTop = document.querySelector('#sidebar').getBoundingClientRect().top; const last = bs[bs.length - 1].getBoundingClientRect(); const w = document.querySelector('#sbody').getBoundingClientRect(); return { n: bs.length, full: bs.every((b) => b.getBoundingClientRect().width > w.width - 60), one: bs.every((b) => b.getBoundingClientRect().height < 60), clear: last.bottom <= navTop, plan: /Subscription valid until/.test(document.querySelector('#sbody').textContent) }; });
  must(acc.full && acc.one && acc.clear && !acc.plan, 'Account: stacked full-width single-line buttons clear of the nav, no subscription block ' + JSON.stringify(acc));
  await shot('b39-04-account');
  await more('products');
  must(!(await p.$('#sbody .share-cat')) && await p.evaluate(() => { const s = document.querySelector('#sbody .psearch'); return !!s; }), 'Products list starts with the search box');
  await more('privacy');
  must(await p.$('#sbody .share-cat #shareCat'), 'Share product info is in Privacy & data');

  step('Google Drive: the real reason when Connect fails, with a hint, Copy details and the Activity log');
  await p.evaluate(() => { window.__flDriveMock = { async call(m) { if (m === 'driveStatus') return { connected: false }; if (m === 'driveConnect') return { connected: false, code: 10, codeName: 'DEVELOPER_ERROR', message: '10: ' }; return {}; } }; });
  await p.evaluate(async () => { await window.fl.call('drive.disconnect').catch(() => {}); });
  await more('backup');
  await p.click('#dConnect'); await dlgOpen();
  await p.fill('#dlg [name=pw]', 'start-1234'); await p.fill('#dlg [name=pw2]', 'start-1234');
  await p.click('#dlg .dlg-foot .primary'); await p.waitForSelector('#dErr', { timeout: 8000 });
  const de = await p.textContent('#dErr');
  must(/isn’t registered with Google yet/.test(de) && /10 DEVELOPER_ERROR/.test(de), 'shows: ' + de.replace(/\s+/g, ' '));
  must(await p.$('#dErrCopy'), 'Copy error details');
  const log = await fl('svc.auditLog', { limit: 5 });
  must(log.some((a) => a.action === 'drive.connect_failed' && /10 DEVELOPER_ERROR/.test(a.detail)), 'logged in the Activity log');
  await shot('b39-05-drive-error');

  step('Scan product: nothing on screen (a floor) → no photo, still "Show the FRONT of the pack"');
  await p.evaluate(() => { const floor = () => { const c = document.createElement('canvas'); c.width = c.height = 720; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 720, 720); gr.addColorStop(0, '#9a8b76'); gr.addColorStop(1, '#7d6e5a'); g.fillStyle = gr; g.fillRect(0, 0, 720, 720); g.strokeStyle = 'rgba(60,50,40,.35)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 400); g.lineTo(720, 380); g.stroke(); return c; }; window.__flScanFrame = floor; window.__flScanStill = () => floor(); window.__flLastReject = 0; });
  await more('products'); await p.evaluate(() => window.__flNewProduct()); // Products → + goes straight to the camera
  await p.waitForSelector('dialog.pscan-dlg, dialog.camwhy-dlg', { timeout: 8000 });
  if (await p.$('dialog.camwhy-dlg')) await p.click('dialog.camwhy-dlg .cw-ok');
  await p.waitForSelector('dialog.pscan-dlg .ps-tip', { timeout: 15000 });
  try { await p.waitForFunction(() => window.__flLastReject > 0, null, { timeout: 90000 }); } catch (e) { console.log('TIP', await p.textContent('.ps-tip').catch(() => '?'), await p.evaluate(() => document.querySelector('dialog.pscan-dlg') && document.querySelector('dialog.pscan-dlg').textContent.slice(0, 300))); throw e; }
  must(/Show the FRONT of the pack/.test(await p.textContent('.ps-tip')), 'still asking for the FRONT');
  const vid = await p.evaluate(() => { const v = document.querySelector('dialog.pscan-dlg video'); return v ? { poster: (v.getAttribute('poster') || '').slice(0, 14), controls: v.controls } : null; });
  must(vid && vid.poster.startsWith('data:image/gif') && !vid.controls, 'the video has a blank poster and no controls (no play-button icon)');
  await p.click('dialog.pscan-dlg .ps-stop'); await p.waitForFunction(() => !document.querySelector('dialog.pscan-dlg'), null, { timeout: 15000 });
  must(await p.evaluate(() => window.__flLastScan && window.__flLastScan.photo === 0 && document.querySelector('#psFound').classList.contains('hidden')), 'no photo was kept');
  await p.evaluate(() => { document.querySelector('#dlg').close(); window.__flScanFrame = undefined; window.__flScanStill = undefined; });

  step('Bangla + dark: Home, nav, Shop, Account');
  await p.evaluate(() => window.fl.call('local.set', { lang: 'bn', theme: 'dark' }));
  await p.waitForFunction(() => /[ঀ-৿]/.test(document.querySelector('#nav').textContent));
  await toTab('counter'); await p.waitForTimeout(600);
  h = await homeNums(); must(h.skel === 0 && /৳/.test(h.hero), 'Bangla Home numbers: ' + h.hero);
  await shot('b39-10-home-bn-dark');
  await more('shop'); await shot('b39-11-shop-bn-dark');
  await more('account'); await shot('b39-12-account-bn-dark');
  await p.evaluate(() => window.fl.call('local.set', { lang: 'en', theme: 'light' }));
};
const ok = (m) => console.log('  ✓ ' + m);
