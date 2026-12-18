'use strict';
/*
 * b118: লাভ — buying prices given afterwards ("কেনা দাম দিন"), and the "late costs" that let sales ALREADY made
 * count with them. The sales are never touched (entries are append-only): a late_costs row says "this product cost
 * ৳X in this period", and the report uses it for a line of that product with no cost of its own.
 */
const crypto = require('node:crypto');
const { err } = require('./auth');

const GUESS = [0, 5, 8, 10, 15];

module.exports = {
  /** product_id → its late costs, newest first: [{ cost, from, to }] */
  lateCostMap() {
    const m = new Map();
    for (const r of this.db.all('SELECT product_id, cost, from_at, to_at, created_at FROM late_costs WHERE deleted = 0 ORDER BY created_at DESC')) {
      if (!m.has(r.product_id)) m.set(r.product_id, []);
      m.get(r.product_id).push({ cost: Number(r.cost) || 0, from: Number(r.from_at), to: Number(r.to_at) });
    }
    return m;
  },
  /** The late cost for a line of this product sold at `at` (the newest row covering it), else 0. */
  lateCostAt(map, productId, at) {
    const l = productId && map.get(productId); if (!l) return 0;
    for (const r of l) if (r.from <= at && at < r.to && r.cost > 0) return r.cost;
    return 0;
  },
  /** The guess % for sales typed as an amount (no product, so no buying price): 0 · 5 · 8 · 10 · 15. */
  guessPct() {
    const v = Number(((this.getSettings().profit) || {}).guessPct) || 0;
    return GUESS.includes(v) ? v : 0;
  },

  /**
   * b119: the product has a buying price NOW — its own price, or a late cost reaching into the period — although some
   * of the period's sales still have none (e.g. the price was given with the tick off).
   */
  pricedNow(p, late, from, to) {
    if ((Number(p.cost) || 0) > 0) return true;
    return (late.get(p.id) || []).some((r) => r.cost > 0 && r.from < to && r.to > from);
  },
  /** b119: the sheet's order — not priced first, then most sold first */
  sortUncosted(rows) { return rows.sort((a, b) => (a.priced - b.priced) || (b.amount - a.amount)); },

  /** report()'s product lines with no buying price → the sheet's rows (names, prices, the price now, priced) */
  uncostedRows(uncBy, amountSales, from, to, late) {
    const rows = [];
    if (uncBy.size) {
      const prods = new Map(this.db.all('SELECT id, name, name_en, name_bn, price, cost, unit FROM products WHERE deleted = 0').map((p) => [p.id, p]));
      for (const [id, u] of uncBy) {
        const p = prods.get(id); if (!p) continue;
        rows.push({ productId: p.id, name: p.name, nameEn: p.name_en || '', nameBn: p.name_bn || '', unit: p.unit || u.unit || '', qty: u.qty, amount: u.amount, price: Number(p.price) || 0, cost: Number(p.cost) || 0, priced: this.pricedNow(p, late || new Map(), from, to) });
      }
    }
    return { rows: this.sortUncosted(rows), amountSales, guessPct: this.guessPct() };
  },

  /**
   * "কেনা দাম দিন": the products sold in the period with lines that have no buying price (no late cost covers them)
   * — not priced first, most sold first (b119: `priced` = it has a price now); and the sales typed as an amount.
   * → { rows: [{ productId, name, unit, qty, amount, price, cost, priced }], amountSales, guessPct }
   */
  uncostedProducts({ from, to } = {}) {
    this.session.require('reports.view');
    from = Number(from); to = Number(to);
    if (!(to > from)) throw err('Invalid date range', 'invalid');
    const voided = new Set(this.db.all("SELECT ref_id FROM entries WHERE type = 'void' AND deleted = 0").map((r) => r.ref_id));
    const rows = this.db.all("SELECT * FROM entries WHERE deleted = 0 AND type = 'sale' AND created_at >= ? AND created_at < ?", from, to).map((e) => this.db.decode('entries', e)).filter((e) => !voided.has(e.id));
    const prods = new Map(this.db.all('SELECT id, name, name_en, name_bn, price, cost, unit FROM products WHERE deleted = 0').map((p) => [p.id, p]));
    const late = this.lateCostMap();
    const by = new Map(); let amountSales = 0;
    for (const e of rows) {
      for (const it of e.items || []) {
        const amt = Math.round((Number(it.qty) || 0) * (Number(it.price) || 0));
        if (it.amount || !it.product_id) { if (it.amount || !((Number(it.cost) || 0) > 0)) amountSales += amt; continue; } // (typed as an amount, or a name with no product)
        const p = prods.get(it.product_id);
        if (!p) { amountSales += amt; continue; } // (a name with no product behind it: like an amount)
        const pc = Number(p.cost) || 0;
        if ((Number(it.cost) || 0) > 0 && pc > 0) continue; // (its own buying price: the report counts it)
        if (this.lateCostAt(late, it.product_id, e.created_at) > 0) continue;
        // (a product with a price now but sold before it — the tick was off — is listed again, its price filled in)
        const cur = by.get(p.id) || { productId: p.id, name: p.name, nameEn: p.name_en || '', nameBn: p.name_bn || '', unit: p.unit || it.unit || '', qty: 0, amount: 0, price: Number(p.price) || 0, cost: pc, priced: this.pricedNow(p, late, from, to) };
        cur.qty += Number(it.qty) || 0; cur.amount += amt;
        by.set(p.id, cur);
      }
    }
    return { rows: this.sortUncosted([...by.values()]), amountSales, guessPct: this.guessPct() };
  },

  /**
   * Save the buying prices typed in the sheet: each product's price from now on (as in Products); with `apply`, also
   * a late cost for the period, so its sales already made count too. Optionally the guess %.
   * rows: [{ productId, cost (paisa) }] → { n }
   */
  saveCosts({ rows, from, to, apply, guessPct } = {}) {
    this.session.require('reports.view');
    this.session.require('product.manage');
    from = Number(from); to = Number(to);
    const list = (Array.isArray(rows) ? rows : []).map((r) => ({ productId: String((r && r.productId) || ''), cost: Math.round(Number(r && r.cost) || 0) })).filter((r) => r.productId && r.cost > 0);
    if (apply && list.length && !(to > from)) throw err('Invalid date range', 'invalid');
    const staff = this.session.staff;
    let n = 0;
    this.db.tx(() => {
      for (const r of list) {
        const p = this.db.getRow('products', r.productId);
        if (!p || p.deleted) continue;
        const names = p.name_en || p.name_bn ? { nameEn: p.name_en || '', nameBn: p.name_bn || '' } : { name: p.name };
        this.saveProduct({ id: p.id, ...names, cost: r.cost });
        if (apply) {
          this.save('late_costs', { id: crypto.randomUUID(), product_id: p.id, cost: r.cost, from_at: from, to_at: to, staff_id: (staff && staff.id) || '' });
          this.audit('product.late_cost', p.id, { name: p.name, cost: r.cost, from, to });
        }
        n++;
      }
      if (guessPct !== undefined && GUESS.includes(Number(guessPct))) {
        const cur = this.getSettings().profit || {};
        if (String(cur.guessPct || '0') !== String(Number(guessPct)) && this.session.can && this.session.can('settings.manage')) this.saveSettings({ key: 'profit', value: { guessPct: String(Number(guessPct)) } });
      }
    });
    this.changed('products', 'entries');
    return { n };
  },
};
