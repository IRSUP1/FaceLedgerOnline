#!/usr/bin/env node
'use strict';
// b118: লাভ — the card's states, "কেনা দাম দিন" (late costs; sales never touched), the guess %, by day, date ranges.
// node test/profit.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const D = path.join(__dirname, '../../desktop/src/main');
const { LocalDB } = require(path.join(D, 'db'));
const { Session } = require(path.join(D, 'auth'));
const { Service } = require(path.join(D, 'service'));
const quiet = { info() {}, warn() {}, error() {} };
const DAY = 86400000;

const realNow = Date.now;
/** run fn with the clock at ts */
const at = (ts, fn) => { Date.now = () => ts; try { return fn(); } finally { Date.now = realNow; } };

function shop() {
  const db = new LocalDB(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'flprofit-')), 'f.db'));
  const session = new Session();
  const svc = new Service(db, { session, deviceId: () => 'dev1', licenceState: () => 'active', log: quiet, onChange: () => {} });
  svc.setupOwner({ name: 'Owner', pin: '1234' });
  return { db, svc };
}
const prod = (svc, nameEn, price, cost) => { svc.saveProduct({ nameEn, nameBn: nameEn, price, cost: cost || 0, unit: 'kg' }); return svc.listProducts().find((p) => p.name_en === nameEn); };
const sell = (svc, ts, p, qty) => at(ts, () => svc.createSale({ customerId: 'cash-sale', items: [{ productId: p.id, name: p.name_en, qty, price: p.price }], paid: Math.round(qty * p.price) }));
const sellAmount = (svc, ts, amount) => at(ts, () => svc.createSale({ customerId: 'cash-sale', amount, paid: amount }));
const entriesHash = (db) => crypto.createHash('sha256').update(JSON.stringify(db.all('SELECT rowid AS r, * FROM entries ORDER BY rowid'))).digest('hex');
/** the card's state, as the app picks it (profitCardHtml) */
const state = (r) => (!r.totals.sales ? 'a' : r.totals.costedRevenue <= 0 ? 'b' : r.totals.uncostedRevenue > 0 ? 'c' : 'd');
const dayStart = (y, m, d) => new Date(y, m - 1, d).getTime();

test('no sales → a; a sale typed as an amount only → b', () => {
  const { svc } = shop();
  const from = dayStart(2026, 12, 1), to = from + DAY;
  assert.equal(state(svc.report({ from, to })), 'a');
  sellAmount(svc, from + 10 * 3600e3, 50000);
  const r = svc.report({ from, to });
  assert.equal(state(r), 'b');
  assert.equal(r.totals.amountSales, 50000);
  const u = svc.uncostedProducts({ from, to });
  assert.equal(u.rows.length, 0); assert.equal(u.amountSales, 50000);
});

test('a product with no buying price → b; the sheet with the tick → the same past sale counts (d); entries untouched', () => {
  const { svc, db } = shop();
  const from = dayStart(2026, 12, 1), to = dayStart(2026, 12, 8);
  const rice = prod(svc, 'Rice', 8000, 0);
  const oil = prod(svc, 'Oil', 20000, 0);
  sell(svc, from + 2 * DAY + 3600e3, rice, 10); // ৳800
  sell(svc, from + 3 * DAY + 3600e3, oil, 1); // ৳200
  sell(svc, from + 4 * DAY + 3600e3, rice, 5); // ৳400
  const r0 = svc.report({ from, to });
  assert.equal(state(r0), 'b'); assert.equal(r0.totals.profit, 0);
  const u = svc.uncostedProducts({ from, to });
  assert.deepEqual(u.rows.map((x) => [x.name, x.qty, x.amount]), [['Rice', 15, 120000], ['Oil', 1, 20000]], 'most sold first');
  const h0 = entriesHash(db);
  const res = svc.saveCosts({ rows: [{ productId: rice.id, cost: 7000 }, { productId: oil.id, cost: 18000 }], from, to, apply: true });
  assert.equal(res.n, 2);
  assert.equal(entriesHash(db), h0, 'the entries table is byte-for-byte unchanged');
  const r1 = svc.report({ from, to });
  assert.equal(state(r1), 'd');
  assert.equal(r1.totals.profit, 15 * 1000 + 2000);
  assert.equal(r1.totals.cogs, 15 * 7000 + 18000);
  assert.equal(svc.listProducts().find((p) => p.id === rice.id).cost, 7000, 'the product price is set');
  assert.equal(svc.uncostedProducts({ from, to }).rows.length, 0);
  const log = svc.auditLog({ limit: 20 });
  const lc = log.filter((x) => x.action === 'product.late_cost');
  assert.equal(lc.length, 2, 'the audit notes the late cost');
  assert.deepEqual(JSON.parse(lc.find((x) => JSON.parse(x.detail).name === 'Rice').detail), { name: 'Rice', cost: 7000, from, to });
  // a sale after the period is not covered by the late cost but by the product's price (its own snapshot)
  sell(svc, to + 3600e3, rice, 1);
  const r2 = svc.report({ from: to, to: to + DAY });
  assert.equal(state(r2), 'd'); assert.equal(r2.totals.profit, 1000);
  // outside the period, before it: a sale with no cost stays uncosted
  sell(svc, from - DAY, oil, 1);
});

test('tick off → only the product price: the past sale stays uncosted, a new sale is costed', () => {
  const { svc, db } = shop();
  const from = dayStart(2026, 12, 10), to = from + DAY;
  const rice = prod(svc, 'Rice', 8000, 0);
  sell(svc, from + 3600e3, rice, 2);
  const h0 = entriesHash(db);
  svc.saveCosts({ rows: [{ productId: rice.id, cost: 6000 }], from, to, apply: false });
  assert.equal(entriesHash(db), h0);
  assert.equal(db.get('SELECT COUNT(*) n FROM late_costs').n, 0, 'no late cost');
  let r = svc.report({ from, to });
  assert.equal(state(r), 'b', 'the past sale stays uncosted');
  // listed again, its price filled in
  const u = svc.uncostedProducts({ from, to });
  assert.equal(u.rows.length, 1); assert.equal(u.rows[0].cost, 6000);
  sell(svc, from + 5 * 3600e3, rice, 1);
  r = svc.report({ from, to });
  assert.equal(state(r), 'c');
  assert.equal(r.totals.profit, 2000, 'the new sale is costed');
});

test('a snapshot cost is never replaced by a late cost; the newest late cost wins', () => {
  const { svc } = shop();
  const from = dayStart(2026, 11, 1), to = dayStart(2026, 12, 1);
  const dal = prod(svc, 'Dal', 10000, 9000);
  sell(svc, from + DAY, dal, 1); // snapshot cost ৳90
  svc.saveProduct({ id: dal.id, nameEn: 'Dal', nameBn: 'Dal', cost: 0 }); // cleared
  const salt = prod(svc, 'Salt', 4000, 0);
  sell(svc, from + 2 * DAY, salt, 1);
  svc.saveCosts({ rows: [{ productId: dal.id, cost: 5000 }, { productId: salt.id, cost: 3000 }], from, to, apply: true });
  let r = svc.report({ from, to });
  assert.equal(r.totals.profit, (10000 - 9000) + (4000 - 3000), 'the snapshot ৳90 wins over the late ৳50');
  svc.saveCosts({ rows: [{ productId: salt.id, cost: 2500 }], from: from + DAY, to, apply: true });
  r = svc.report({ from, to });
  assert.equal(r.totals.profit, 1000 + 1500, 'the newest late cost wins');
});

test('guess % 10 → guessProfit; T.profit unchanged; "না" = 0', () => {
  const { svc } = shop();
  const from = dayStart(2026, 12, 12), to = from + DAY;
  const rice = prod(svc, 'Rice', 8000, 7000);
  sell(svc, from + 3600e3, rice, 1);
  sellAmount(svc, from + 2 * 3600e3, 30000);
  const before = svc.report({ from, to });
  assert.equal(before.guessProfit, 0); assert.equal(before.guessPct, 0);
  svc.saveCosts({ rows: [], from, to, apply: true, guessPct: 10 });
  const r = svc.report({ from, to });
  assert.equal(r.guessPct, 10);
  assert.equal(r.guessProfit, 3000);
  assert.equal(r.totals.profit, before.totals.profit, 'never added to T.profit');
  assert.equal(r.totals.profit, 1000);
  assert.equal(state(r), 'c');
  svc.saveCosts({ rows: [], from, to, apply: true, guessPct: 0 });
  assert.equal(svc.report({ from, to }).guessProfit, 0);
});

test('per-day sums equal the total; a range across a month end; a 1-day range', () => {
  const { svc } = shop();
  const rice = prod(svc, 'Rice', 8000, 7000);
  const oil = prod(svc, 'Oil', 20000, 0);
  const d = (m, dd, h) => new Date(2026, m - 1, dd, h).getTime();
  sell(svc, d(11, 29, 10), rice, 2);
  sell(svc, d(11, 30, 11), oil, 1);
  sell(svc, d(12, 1, 9), rice, 3);
  sell(svc, d(12, 2, 15), oil, 2);
  sellAmount(svc, d(12, 2, 16), 9000);
  const from = dayStart(2026, 11, 29), to = dayStart(2026, 12, 3);
  const r = svc.report({ from, to });
  const sum = (k) => r.days.reduce((s, x) => s + x[k], 0);
  assert.equal(sum('profit'), r.totals.profit);
  assert.equal(sum('cogs'), r.totals.cogs);
  assert.equal(sum('costedRevenue'), r.totals.costedRevenue);
  assert.equal(sum('uncosted'), r.totals.uncostedRevenue);
  assert.equal(r.days.length, 4, 'both sides of the month end');
  assert.equal(r.totals.profit, 5 * 1000);
  const one = svc.report({ from: dayStart(2026, 12, 1), to: dayStart(2026, 12, 2) });
  assert.equal(one.totals.sales, 1); assert.equal(one.totals.profit, 3000); assert.equal(one.days.length, 1);
});

/** the range sheet's rules (app.js rangeSheet): first tap start, second end, swapped; same day = 1; max 366 */
function pickDays(taps) {
  let a = null, b = null, pick = 'from';
  for (const ts of taps) {
    if (pick === 'from') { a = ts; b = null; pick = 'to'; }
    else { b = ts; if (b < a) [a, b] = [b, a]; pick = 'from'; }
  }
  const n = a != null && b != null ? Math.round((b - a) / DAY) + 1 : 0;
  return { a, b, n, ok: n > 0 && n <= 366 };
}
test('range picking: swap, one day, 366 vs 367 days', () => {
  const x = pickDays([dayStart(2026, 12, 15), dayStart(2026, 12, 1)]);
  assert.equal(x.a, dayStart(2026, 12, 1)); assert.equal(x.n, 15);
  assert.equal(pickDays([dayStart(2026, 12, 5), dayStart(2026, 12, 5)]).n, 1);
  const y366 = pickDays([dayStart(2025, 12, 1), dayStart(2026, 12, 1)]);
  assert.equal(y366.n, 366); assert.ok(y366.ok);
  const y367 = pickDays([dayStart(2025, 11, 30), dayStart(2026, 12, 1)]);
  assert.equal(y367.n, 367); assert.ok(!y367.ok);
  // the app's sheet has the same rules: check its source says so
  const src = fs.readFileSync(path.join(__dirname, '../../desktop/src/renderer/app.js'), 'utf8');
  assert.ok(/const tooLong = n\(\) > 366;/.test(src));
  assert.ok(/if \(b < a\) \[a, b\] = \[b, a\];/.test(src));
});

test('staff without reports.view cannot read or save', () => {
  const { svc } = shop();
  const from = dayStart(2026, 12, 1), to = from + DAY;
  svc.session.require = (p) => { if (p === 'reports.view') { const e = new Error('Not allowed'); e.code = 'forbidden'; throw e; } };
  assert.throws(() => svc.uncostedProducts({ from, to }));
  assert.throws(() => svc.saveCosts({ rows: [], from, to }));
});
