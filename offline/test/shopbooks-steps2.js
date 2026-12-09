'use strict';
module.exports = async function (T) {
  const { p, fl, shot, must, step, dlgOpen, dlgClosed, more, theme, tk } = T; const ok = (m) => console.log('  ✓ ' + m);
  const toTab = async (tab) => { await p.evaluate((x) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === x).click(); }, tab); await p.waitForTimeout(400); };
  const openCustomer = async (name) => { await toTab('khata'); await p.click(`#khList .kh-row:has-text("${name}")`); await p.waitForSelector('.cust .due-box'); await p.waitForTimeout(300); };

  step('Customer page: Baki limit line, Share khata → picture with header, entries, Total due');
  await openCustomer('Jamal Uddin');
  const ll = await p.textContent('.cust .lim-line');
  must(/Baki limit:\s*৳\s?500/.test(ll) && !/Over limit/.test(ll), 'limit line: ' + ll.replace(/\s+/g, ' ').trim());
  await shot('sb-11-customer-limit');
  await p.click('.cust [data-act=sharekhata]'); await dlgOpen();
  await p.waitForFunction(() => window.__flKhataImg && document.querySelector('#skPrev img'), null, { timeout: 8000 });
  const ki = await p.evaluate(() => window.__flKhataImg);
  must(ki.rows >= 3 && ki.due === 42000 && ki.size > 20000, 'image drawn: ' + JSON.stringify(ki));
  must(await p.$('#skWa') && await p.$('#skOther'), 'Share on WhatsApp + Share another way');
  await p.click('.sk-seg [data-r=all]'); await p.waitForTimeout(400);
  await shot('sb-12-share-khata');
  const png = await p.evaluate(async () => { const img = document.querySelector('#skPrev img'); const b = await (await fetch(img.src)).blob(); return await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); }); });
  require('fs').writeFileSync(require('path').join(__dirname, 'out', 'sb-13-khata-picture.png'), Buffer.from(png.split(',')[1], 'base64'));
  await p.evaluate(() => document.querySelector('#dlg').close());
  // many entries: the last 15 + "and N more"
  await p.evaluate(async () => { for (let i = 0; i < 18; i++) await window.fl.call('svc.createPayment', { customerId: window.__jamal, amount: 100, method: i % 2 ? 'bkash' : 'cash' }); });
  await p.click('.cust [data-act=sharekhata]'); await dlgOpen(); await p.waitForTimeout(800);
  await p.click('.sk-seg [data-r=all]'); await p.waitForFunction(() => window.__flKhataImg && window.__flKhataImg.rows > 15, null, { timeout: 8000 });
  ok('long khata: ' + (await p.evaluate(() => window.__flKhataImg.rows)) + ' entries → last 15 + "and N more"');
  const png2 = await p.evaluate(async () => { const img = document.querySelector('#skPrev img'); const b = await (await fetch(img.src)).blob(); return await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); }); });
  require('fs').writeFileSync(require('path').join(__dirname, 'out', 'sb-14-khata-picture-long.png'), Buffer.from(png2.split(',')[1], 'base64'));
  await p.evaluate(() => document.querySelector('#dlg').close());
  await p.click('.cust [data-act=sms]'); await dlgOpen();
  must(await p.$('#rmPic'), 'reminder options include Share as picture');
  await p.evaluate(() => document.querySelector('#dlg').close());

  step('Reorder list: low items by supplier, suggested qty, WhatsApp text, Mark as ordered, badge on More');
  const salt = (await fl('svc.listProducts')).find((x) => x.name === 'ACI Salt 1kg');
  await fl('svc.saveProduct', { id: salt.id, nameEn: 'ACI Salt 1kg', nameBn: 'এসিআই লবণ ১ কেজি', reorder: 20, pack: 12 });
  const lux = (await fl('svc.listProducts')).find((x) => x.name === 'Lux soap');
  await fl('svc.adjustStock', { productId: lux.id, qty: 0.0001 }); await fl('svc.adjustStock', { productId: lux.id, qty: 0 });
  await p.evaluate(() => window.fl.call('svc.reorderList'));
  await toTab('counter'); await p.evaluate(() => { const b = [...document.querySelectorAll('#nav button')].find((x) => x.dataset.tab === 'counter'); }); 
  await p.evaluate(async () => { await new Promise((r) => setTimeout(r, 50)); });
  await more('reorder');
  await p.waitForSelector('.ro-g');
  const groups = await p.$$eval('.ro-g', (g) => g.map((x) => x.querySelector('.ro-h b').textContent + ': ' + [...x.querySelectorAll('.ro-row')].map((r) => r.querySelector('.ro-m b').textContent + ' ' + r.querySelector('.stk').textContent + ' → ' + r.querySelector('.ro-q').textContent).join(', ')));
  must(groups.some((g) => /Rahim Traders: ACI Salt 1kg 1\d left → 12/.test(g)), 'salt under Rahim Traders, suggested one pack of 12: ' + groups.join(' | '));
  must(groups.some((g) => /No supplier: .*Lux soap 0 left/.test(g)), 'Lux (finished) under No supplier');
  must(await p.$('#nav [data-tab=settings] .nav-dot'), 'alert badge on More');
  await p.click('.ro-row .plus');
  await p.evaluate(() => { window.__opened = null; window.__realOpen = window.open; window.open = (x) => { window.__opened = x; }; document.querySelector('[data-wa]').click(); });
  await p.waitForFunction(() => window.__opened, null, { timeout: 4000 });
  const wa = await p.evaluate(() => { window.open = window.__realOpen; return window.__opened; });
  must(wa && /wa\.me\/8801711222333/.test(wa) && /Rahim%20Traders%20%E2%80%94%20order%20from%20Karim%20Store/.test(wa) && /ACI%20Salt%201kg%20%C3%97%2024/.test(wa), 'WhatsApp order text: ' + decodeURIComponent(String(wa).split('text=')[1] || ''));
  await shot('sb-15-reorder-en');
  await p.click('[data-ord="0"]'); await p.waitForTimeout(500);
  must(!(await p.textContent('#sbody')).includes('ACI Salt 1kg'), 'Mark as ordered hides it (3 days)');

  step('Received opens Buy on credit pre-filled');
  await fl('svc.markOrdered', { ids: [salt.id], on: false });
  await more('reorder'); await p.waitForSelector('[data-recv]');
  await p.click('.ro-g:has-text("Rahim Traders") [data-recv]'); await dlgOpen(); await p.waitForTimeout(400);
  const pre = await p.evaluate(() => window.__flBuy.lines());
  must(pre.length === 1 && pre[0].name === 'ACI Salt 1kg' && pre[0].qty === 24 && pre[0].cost === 3800, 'pre-filled: ' + JSON.stringify(pre));
  await p.evaluate(() => document.querySelector('#dlg').close());

  step('Online backup (stand-in for the Android side; b077: the FaceLedger login is the account): password, back up, keep 2, restore');
  await p.addScriptTag({ content: require('fs').readFileSync(require('path').join(__dirname, 'cloud-mock.js'), 'utf8') });
  await p.evaluate(() => window.fl.call('usage.set', { on: false })); // (the one-time question, answered)
  await more('backup');
  await shot('sb-16-backup-before');
  await p.click('#clSetPw'); await dlgOpen(); // (b077: no Google sign-in — straight to the backup password)
  await p.fill('#dlg [name=pw]', 'start-1234'); await p.fill('#dlg [name=pw2]', 'start-1234');
  await p.click('#dlg .dlg-foot .primary'); await dlgClosed();
  await p.waitForSelector('.cl-last', { timeout: 30000 });
  const sv = await p.evaluate(() => Object.values(window.__cloud.srv.users[window.__cloud.dev.acct.uid].backups));
  must(sv.length === 1 && sv[0].iter === 600000 && sv[0].sha256.length === 64 && /^shop_/.test(await p.evaluate(() => window.__cloud.dev.acct.uid)), 'one backup under the shop (shop_<id>): PBKDF2 600k, sha256');
  const raw = Buffer.from(Object.values(sv[0].parts)[0].data, 'base64').toString('latin1');
  must(!/Jamal Uddin|Karim Store|SQLite format/.test(raw), 'no customer name or SQLite header readable in what goes online');
  for (let i = 0; i < 3; i++) { await fl('svc.createCustomer', { name: 'Backup ' + i }); await p.click('#clNow'); await p.waitForTimeout(400); await p.waitForSelector('#clNow:not([disabled])'); }
  must((await p.evaluate(() => Object.keys(window.__cloud.srv.users[window.__cloud.dev.acct.uid].backups).length)) === 2, 'only the newest 2 backups are kept');
  const bt = await p.textContent('.cloud-box');
  must((await p.textContent('.cl-acc')).trim().length > 0 && /Last online backup:/.test(bt) && /✓/.test(bt), 'shows the account (the shop\'s login) and "Last online backup … ✓"');
  await shot('sb-17-backup-online');
  // a change after the backup, then restore the backup: the change is gone, the data is back
  const before = (await fl('svc.listCustomers')).length;
  await fl('svc.createCustomer', { name: 'After Backup' });
  await p.click('#clRestore'); await dlgOpen();
  must((await p.$$('#dlg [data-cid]')).length === 2, 'pick from the 2 kept backups');
  await p.click('#dlg [data-cid]'); await dlgOpen();
  await p.fill('#dlg [name=pw]', 'wrong-pass');
  await p.click('#dlg .dlg-foot .primary'); await p.waitForFunction(() => /Wrong password/.test((document.querySelector('#dlg .err') || {}).textContent || ''), null, { timeout: 15000 });
  ok('a wrong password is refused');
  const nav = p.waitForEvent('load', { timeout: 30000 });
  await p.fill('#dlg [name=pw]', 'start-1234'); await p.click('#dlg .dlg-foot .primary');
  await nav; await p.waitForTimeout(2500);
  const after = await p.evaluate(async () => { const st = await window.fl.call('auth.staff'); await window.fl.call('auth.login', { staffId: st.find((x) => x.role === 'owner').id, pin: '1234' }); return (await window.fl.call('svc.listCustomers')).map((c) => c.name); });
  must(after.includes('Jamal Uddin') && !after.includes('After Backup') && after.length === before, 'restored: the backup\'s customers are back, the later change is gone');
  const sups = await p.evaluate(() => window.fl.call('svc.listSuppliers'));
  must(sups.length === 1 && sups[0].owed === 61400, 'dena came back with it (৳614)');
  await p.reload(); await p.waitForTimeout(3000);
  await p.evaluate(async () => { const st = await window.fl.call('auth.staff'); await window.fl.call('auth.login', { staffId: st.find((x) => x.role === 'owner').id, pin: '1234' }).catch(() => {}); });
  await T.home(); await p.waitForTimeout(800);
  await require('./shopbooks-steps3.js')(T);
};
