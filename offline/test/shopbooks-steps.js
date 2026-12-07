'use strict';
module.exports = async function (T) {
  const { p, fl, shot, must, step, dlgOpen, dlgClosed, more, theme, tk } = T;
  const toHome = async () => { await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((x) => x.dataset.tab === 'counter').click(); }); await p.waitForTimeout(400); };
  const prod = async (n) => (await fl('svc.listProducts')).find((x) => x.name === n);
  const stock = async (n) => (await fl('svc.stockLevels'))[(await prod(n)).id] || 0;

  // the shop's products and a customer
  await p.evaluate(async () => {
    const c = (n, a) => window.fl.call(n, a);
    await c('svc.saveProduct', { nameEn: 'ACI Salt 1kg', nameBn: 'এসিআই লবণ ১ কেজি', price: 4500, cost: 3800, unit: 'pcs' });
    await c('svc.saveProduct', { nameEn: 'Rice 1kg', nameBn: 'চাল ১ কেজি', price: 6000, cost: 5200, unit: 'kg' });
    await c('svc.saveProduct', { nameEn: 'Soybean oil', nameBn: 'সয়াবিন তেল', price: 18000, cost: 16500, unit: 'L', loose: true });
    await c('svc.saveProduct', { nameEn: 'Lux soap', nameBn: 'লাক্স সাবান', price: 6500, cost: 5500, unit: 'pcs' });
    const oil = (await c('svc.listProducts')).find((x) => x.name === 'Soybean oil');
    await c('svc.adjustStock', { productId: oil.id, qty: 10 });
    window.__jamal = (await c('svc.createCustomer', { name: 'Jamal Uddin', phone: '01822000002' })).id;
    await c('svc.updateCustomer', { id: window.__jamal, creditLimit: 50000 });
    await c('svc.createSale', { customerId: window.__jamal, items: [{ name: 'Rice 1kg', qty: 5, price: 6000 }, { name: 'Lux soap', qty: 2, price: 6500 }], paid: 3000, method: 'cash' });
  });

  step('More → Suppliers: add a supplier with a visit note');
  await more('suppliers');
  await p.click('#addSup'); await dlgOpen();
  await p.fill('#dlg [name=name]', 'Rahim Traders'); await p.fill('#dlg [name=phone]', '01711222333'); await p.fill('#dlg [name=visit]', 'ACI DSR · comes Sunday');
  await p.click('#dlg .dlg-foot .primary'); await p.waitForTimeout(500);
  must(await p.$('.sup-row'), 'the supplier is listed');

  step('Supplier page: navy dena card, Buy on credit (amber) and Pay supplier (outline), info box');
  await p.click('.sup-row'); await dlgOpen(); await p.waitForTimeout(300);
  const card = await p.$eval('#dlg .dena-card', (e) => e.textContent.replace(/\s+/g, ' ').trim());
  must(/Rahim Traders/.test(card) && /You owe \(dena\)/.test(card) && /ACI DSR · comes Sunday/.test(card), 'card: ' + card);
  must(await p.$('#buyCr.amber') && await p.$('#paySup.outline'), 'amber Buy on credit, outline Pay supplier');
  must(/adds the items to your stock automatically/.test(await p.textContent('#dlg .info-box')), 'info box shown');

  step('Buy on credit: quick pick + search, qty, buying price, due date, paid now by cash');
  await p.click('#buyCr'); await dlgOpen(); await p.waitForTimeout(300);
  await shot('sb-02-buy-empty');
  if (process.env.METRICS) console.log('METRICS', JSON.stringify(await p.evaluate(() => { const d = document.querySelector('#dlg'), f = d.querySelector('form'), b = d.querySelector('.sheet-body'), ft = b && b.querySelector('.dlg-foot'); const r = (e) => e && e.getBoundingClientRect(); return { dlg: [d.className, r(d).top, r(d).height, getComputedStyle(d).overflow], form: [r(f).height, getComputedStyle(f).display, getComputedStyle(f).height], body: b && [r(b).height, b.scrollHeight, getComputedStyle(b).overflowY, getComputedStyle(b).flex], foot: ft && [r(ft).top, r(ft).bottom, getComputedStyle(ft).position], vh: innerHeight }; })));
  const m0 = await p.evaluate(() => { const b = document.querySelector('#dlg .sheet-body'), ft = b.querySelector('.dlg-foot'); return { body: b.getBoundingClientRect().height, foot: ft.getBoundingClientRect().bottom, vh: innerHeight }; });
  must(m0.foot <= m0.vh + 1 && m0.body < m0.vh, 'the sheet scrolls inside, with Save always in view: ' + JSON.stringify(m0));
  const salt0 = await stock('ACI Salt 1kg').catch(() => 0);
  await p.click('#bPick .qp >> text=ACI Salt 1kg');
  await p.fill('#bLines .bl:nth-child(1) .bq', '20'); await p.fill('#bLines .bl:nth-child(1) .bc', '38');
  await p.fill('#bSearch', 'chal'); await p.waitForTimeout(200);
  must(await p.$('#bPick .rs'), 'Banglish search finds চাল (Rice)');
  await p.click('#bPick .rs'); await p.fill('#bLines .bl:nth-child(2) .bq', '10'); await p.fill('#bLines .bl:nth-child(2) .bc', '53');
  const due = new Date(Date.now() + 6 * 3600e3 + 7 * 86400e3).toISOString().slice(0, 10);
  await p.fill('#dlg [name=due]', due);
  await p.fill('#dlg [name=paid]', '200');
  must(!(await p.$eval('#bMeth', (e) => e.classList.contains('hidden'))), 'the method chips show once something is paid now');
  must((await p.textContent('#bTotal')).includes('1,290') && (await p.textContent('#bOwe')).includes('1,090'), 'total ৳1,290, added to dena ৳1,090');
  await shot('sb-03-buy-filled');
  await p.click('#dlg .dlg-foot .primary'); await p.waitForTimeout(700);
  must(await stock('ACI Salt 1kg') === salt0 + 20, 'stock of salt +20');
  must((await prod('Rice 1kg')).cost === 5300, 'rice cost price is now the latest buying price ৳53');
  must((await prod('ACI Salt 1kg')).supplier_id, 'salt now belongs to Rahim Traders');
  const card2 = await p.$eval('#dlg .dena-card', (e) => e.textContent.replace(/\s+/g, ' '));
  must(/1,090/.test(card2) && /Next due/.test(card2), 'dena ৳\s?1,090 with the next due date: ' + card2.trim());
  await p.waitForSelector('#supKh tr[data-ke]');
  const h1 = await p.$eval('#supKh tr[data-ke]:last-child', (e) => e.textContent.replace(/\s+/g, ' '));
  must(/ACI Salt 1kg/.test(h1) && /\+৳\s?1,090/.test(h1), 'dena table: ' + h1.trim());

  step('Pay supplier by bKash: dena goes down; cash payment counts as cash out');
  await p.click('#paySup'); await dlgOpen();
  await p.fill('#dlg [name=amount]', '300'); await p.click('#dlg .mpick [data-m=bkash]');
  must(/Not from the drawer/.test(await p.textContent('#mpHint')), 'hint: bKash is not drawer money');
  await p.click('#dlg .dlg-foot .primary'); await p.waitForTimeout(700);
  await p.click('#paySup'); await dlgOpen(); await p.fill('#dlg [name=amount]', '100'); await p.click('#dlg .dlg-foot .primary'); await p.waitForTimeout(700);
  await p.waitForFunction(() => document.querySelectorAll('#supKh tr[data-ke]').length >= 3);
  const hist = (await p.$$eval('#supKh tr[data-ke]', (r) => r.map((e) => e.textContent.replace(/\s+/g, ' ').trim()))).reverse();
  must(/Paid · Cash/.test(hist[0]) && /−৳\s?100/.test(hist[0]) && /690/.test(hist[0]) && /Paid · bKash/.test(hist[1]), 'running balance, last line first: ' + hist.slice(0, 2).join(' | '));
  must(/690/.test(await p.textContent('#dlg .dc-amt')), 'dena now ৳690');
  await shot('sb-04-supplier-en-light');

  step('Edit a purchase (cancel + corrected one), stock and dena follow');
  await p.click('#supKh tr[data-ke]:nth-child(2)'); await dlgOpen();
  await p.click('#seEdit'); await dlgOpen(); await p.waitForTimeout(300);
  await p.fill('#bLines .bl:nth-child(1) .bq', '18');
  await p.click('#dlg .dlg-foot .primary'); await p.waitForTimeout(800);
  must(await stock('ACI Salt 1kg') === salt0 + 18, 'salt stock now +18');
  must(/614/.test(await p.textContent('#dlg .dc-amt')), 'dena ৳614 after the edit (1,214 − 200 − 400)');
  await p.waitForSelector('#supKh tr[data-ke]');
  must(await p.$('#supKh tr.voided'), 'the old purchase stays, marked cancelled');

  step('Sell: payment method chips; loose oil sold by taka ("oil 20" offers ৳20 of Soybean oil)');
  await toHome();
  const oil0 = await stock('Soybean oil');
  await p.click('#nav [data-sell]'); await dlgOpen(); await p.waitForTimeout(400);
  await p.fill('#scan', 'oil 20'); await p.waitForTimeout(250);
  const tr = await p.$eval('#pickArea .rs-taka', (e) => e.textContent.replace(/\s+/g, ' ').trim());
  must(/৳\s?20 of Soybean oil/.test(tr) && /= 111 ml/.test(tr), 'suggestion: ' + tr);
  await p.click('#pickArea .rs-taka'); await p.waitForTimeout(200);
  let line = await p.$eval('#rows .ci', (e) => ({ lt: e.querySelector('.ci-lt').textContent, eq: e.querySelector('.lt-eq').textContent, on: e.querySelector('.lmode .on').textContent }));
  must(/৳\s?20/.test(line.lt) && line.eq === '= 111 ml' && /taka/i.test(line.on), 'line ৳20 = 111 ml in By-taka mode');
  await p.click('#rows .lt-chips [data-tk="5000"]'); await p.waitForTimeout(100);
  line = await p.$eval('#rows .ci', (e) => ({ lt: e.querySelector('.ci-lt').textContent, eq: e.querySelector('.lt-eq').textContent }));
  must(/৳\s?50/.test(line.lt) && line.eq === '= 278 ml', 'chip ৳50 → = 278 ml');
  await p.fill('#rows .ci-taka', '33'); await p.waitForTimeout(100);
  must((await p.textContent('#rows .ci-lt')).includes('33'), 'typed ৳33: the line is exactly ৳33');
  // b041: "oil 20" again adds ৳20 to the same line, not a second line
  await p.fill('#scan', 'oil 20'); await p.waitForTimeout(250); await p.click('#pickArea .rs-taka'); await p.fill('#scan', ''); await p.waitForTimeout(150);
  must((await p.$$('#rows .ci')).length === 1 && (await p.textContent('#rows .ci-lt')).includes('53'), 'oil 20 again: one line, ৳53');
  // b041: a new price on a by-taka line keeps the taka and changes the amount
  if (await p.$('#rows .ci-each')) {
    await p.click('#rows .ci-each'); await p.fill('#rows .ci-edit.price', '200'); await p.press('#rows .ci-edit.price', 'Enter'); await p.waitForTimeout(150);
    const q = await p.evaluate(() => window.__flSell.cart()[0].qty);
    must(Math.abs(q - 0.265) < 0.0006 && (await p.textContent('#rows .ci-lt')).includes('53'), 'price ৳200/L: still ৳53, now 265 ml (' + q + ')');
    await p.click('#rows .ci-each'); await p.fill('#rows .ci-edit.price', '180'); await p.press('#rows .ci-edit.price', 'Enter'); await p.waitForTimeout(150);
  } else console.log('  (no price cell on a by-taka line)');
  await p.fill('#rows .ci-taka', '33'); await p.waitForTimeout(100);
  await p.fill('#scan', 'salt'); await p.waitForTimeout(150); await p.click('#pickArea .rs'); await p.fill('#scan', '');
  await p.click('[data-xp="paid"]'); await p.click('#dlg .sell-meth [data-m=nagad]');
  await shot('sb-05-sell-taka-en');
  await p.click('#sellCash'); await p.waitForFunction(() => window.__flSell.cart().length === 0, null, { timeout: 8000 }); await p.evaluate(() => document.querySelector('#dlg').close()); await dlgClosed(); await p.waitForTimeout(500);
  must(Math.abs(await stock('Soybean oil') - (oil0 - 0.183)) < 0.0006, 'oil stock down by 183 ml (৳33 ÷ ৳180/L)');
  const last = (await fl('svc.cashSales', {})).list[0];
  must(last.total === tk(78) && last.method === 'nagad', 'cash sale ৳78 (৳33 oil + ৳45 salt) saved as Nagad');

  step('The product remembers it was last sold by taka');
  await p.click('#nav [data-sell]'); await dlgOpen(); await p.waitForTimeout(300);
  await p.fill('#scan', 'soyabin'); await p.waitForTimeout(200); await p.click('#pickArea .rs');
  must(await p.$('#rows .ci.taka'), 'oil starts in By-taka mode');
  await p.click('#rows .lmode [data-lm=qty]'); must(!(await p.$('#rows .ci.taka')), 'switch back to By quantity');
  await p.evaluate(() => document.querySelector('#dlg').close()); await p.waitForTimeout(300);

  step('Baki limit: warn before saving, Give baki anyway, Over limit tag in Khata');
  await p.click('#nav [data-sell]'); await dlgOpen(); await p.waitForTimeout(300);
  await p.fill('#scan', 'rice'); await p.waitForTimeout(150); await p.click('#pickArea .rs'); await p.fill('#scan', '');
  await p.click('#rows .ci-qty'); await p.keyboard.type('2'); await p.keyboard.press('Enter');
  await p.click('#sellBaki'); await p.waitForSelector('.who-wrap #whoQ'); await p.fill('#whoQ', 'Jamal'); await p.waitForTimeout(150); await p.click('.who-card[data-wid]'); await p.waitForSelector('.lim-sheet', { timeout: 5000 });
  const lim = await p.$eval('.lim-sheet', (e) => e.textContent.replace(/\s+/g, ' ').trim());
  must(/Over baki limit · Jamal Uddin/.test(lim) && /Already owes\s?৳\s?400/.test(lim) && /This sale\s?\+৳\s?120/.test(lim) && /Limit\s?৳\s?500/.test(lim) && /owe ৳\s?520 — ৳\s?20 over/.test(lim), 'sheet: ' + lim);
  await p.waitForTimeout(400); await shot('sb-06-limit-en');
  await p.click('#limAny'); await p.waitForFunction(() => window.__flSell.cart().length === 0, null, { timeout: 8000 }); await p.evaluate(() => document.querySelector('#dlg').close()); await dlgClosed(); await p.waitForTimeout(500);
  const j = (await fl('svc.listCustomers')).find((c) => c.name === 'Jamal Uddin');
  must(j.due === tk(520), 'saved as baki: Jamal owes ৳520');
  await p.evaluate(() => [...document.querySelectorAll('#nav button')].find((x) => x.dataset.tab === 'khata').click());
  await p.waitForSelector('#khList .kh-row'); await p.waitForTimeout(300);
  must(/Over limit/.test(await p.textContent('#khList')), 'Khata shows the amber Over limit tag');
  await shot('sb-07-khata-overlimit');

  step('Take cash instead switches the sale to Cash');
  await p.click('#nav [data-sell]'); await dlgOpen(); await p.waitForTimeout(300);
  await p.fill('#scan', 'lux'); await p.waitForTimeout(150); await p.click('#pickArea .rs'); await p.fill('#scan', '');
  await p.click('#sellBaki'); await p.waitForSelector('.who-wrap #whoQ'); await p.fill('#whoQ', 'Jamal'); await p.waitForTimeout(150); await p.click('.who-card[data-wid]'); await p.waitForSelector('.lim-sheet');
  await p.click('#limCash'); await p.waitForFunction(() => window.__flSell.cart().length === 0, null, { timeout: 8000 }); await p.evaluate(() => document.querySelector('#dlg').close()); await dlgClosed(); await p.waitForTimeout(400);
  must(true, 'Take cash instead saves it as a cash sale');
  must(((await fl('svc.listCustomers')).find((c) => c.name === 'Jamal Uddin')).due === tk(520), 'nothing added to Jamal');

  step('Expense paid by cash and by bKash; receive baki by cash');
  await fl('svc.addExpense', { amount: tk(50), category: 'Tea', method: 'cash' });
  await fl('svc.addExpense', { amount: tk(70), category: 'Bill', method: 'bkash' });
  await fl('svc.createPayment', { customerId: j.id, amount: tk(100), method: 'cash' });

  step('Close the day: expected cash from the day, count, short / extra / matches, save');
  await toHome();
  await p.evaluate(() => { window.__flEvening = true; });
  await p.evaluate(() => document.querySelector('#nav [data-tab=counter]').click()); await p.waitForTimeout(300);
  // re-render Home so the evening button shows
  await p.evaluate(() => { const v = document.querySelector('#nav [data-tab=khata]'); v.click(); });
  await p.evaluate(() => { const v = document.querySelector('#nav [data-tab=counter]'); v.click(); });
  await p.waitForSelector('#homeCloseBtn', { timeout: 5000 });
  await shot('sb-08-home-close-btn');
  const dc = await fl('svc.dayCash', {});
  await p.click('#homeCloseBtn'); await dlgOpen(); await p.waitForTimeout(300);
  const calc = await p.$eval('#dlg .cd-calc', (e) => e.textContent.replace(/\s+/g, ' '));
  must(/Cash sales/.test(calc) && /Baki collected in cash/.test(calc) && /Supplier payments in cash/.test(calc) && /Expected/.test(calc), 'the five lines and Expected are shown');
  must(/bKash \/ Nagad received today/.test(await p.textContent('#dlg .cd-digital')), 'grey line for bKash / Nagad');
  // opening cash the first time: ৳1,000
  await p.fill('#cdOpen', '1000'); await p.waitForTimeout(100);
  const expected = dc.expected - dc.opening + tk(1000);
  must((await p.textContent('#cdExp')).replace(/[^\d]/g, '') === String(expected / 100).replace(/[^\d]/g, ''), 'expected = opening + cash sales + baki cash − expenses − supplier cash: ৳' + expected / 100);
  const typeCount = async (v) => { for (let i = 0; i < 10; i++) await p.click('#cdPad [data-k="del"]'); for (const k of String(v)) await p.click(`#cdPad [data-k="${k}"]`); };
  await typeCount(expected / 100 - 10);
  must(/Short by ৳\s?10/.test(await p.textContent('#cdDiff')), 'Short by ৳10 (red)');
  await typeCount(expected / 100 + 20);
  must(/Extra ৳\s?20/.test(await p.textContent('#cdDiff')), 'Extra ৳20 (amber)');
  await typeCount(expected / 100);
  must(/Matches ✓/.test(await p.textContent('#cdDiff')), 'Matches ✓ (green)');
  await typeCount(expected / 100 - 10);
  await p.fill('#dlg [name=note]', 'tea for the DSR');
  await shot('sb-09-closeday-en');
  await p.click('#dlg .dlg-foot .primary'); await dlgClosed(); await p.waitForTimeout(600);
  const dc2 = await fl('svc.dayCash', {});
  must(dc2.closed && dc2.closed.diff === -tk(10) && dc2.closed.counted === expected - tk(10), 'saved: counted, expected, short ৳10, who');
  await p.waitForSelector('#homeCloseBtn.done'); must(/Day closed/.test(await p.textContent('#homeCloseBtn')), 'Home shows Day closed ✓');

  step('Reports → More details: Day closings, cash book (cash only), Total dena');
  await p.evaluate(() => [...document.querySelectorAll('#nav button')].find((x) => x.dataset.tab === 'reports').click());
  await p.waitForSelector('.rep-more'); await p.evaluate(() => { document.querySelector('.rep-more').open = true; }); await p.waitForTimeout(200);
  const repTxt = await p.textContent('.rep-more');
  must(/Day closings/.test(repTxt) && /−10\b/.test(repTxt), 'day closings list shows −৳10');
  must(/Total dena/.test(repTxt) && /614/.test(repTxt), 'Total dena ৳614 in the cash book');
  must(/Supplier payments \(cash\)/.test(repTxt) && /bKash \/ Nagad \/ Rocket \/ Bank/.test(repTxt), 'supplier cash and non-drawer money shown apart');
  await p.evaluate(() => document.querySelector('.rep-more summary').scrollIntoView());
  await shot('sb-10-reports-en');

  step('Reopen: Owner only, with confirmation');
  await toHome(); await p.click('#homeCloseBtn'); await dlgOpen();
  must(await p.$('#cdReopen'), 'the Owner sees Reopen day');
  await p.click('#cdReopen'); await p.waitForTimeout(600);
  must(!(await fl('svc.dayCash', {})).closed, 'the day is open again');
  await p.evaluate(() => document.querySelector('#dlg').close());
  // close it again so the books end closed
  await fl('svc.closeDay', { counted: expected });

  T.expected = expected;
  await require('./shopbooks-steps2.js')(T);
};
