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
  /**
   * b130: one line of a sale as the report counts it — the ONE rule for sales and for what came back from them:
   * its own cost (while its product still has a cost price), else a late cost covering the SALE's time, else unknown.
   * kind: 'amount' (typed as an amount) · 'costed' · 'typed' (a name with no product behind it) · 'unc' (no buying price)
   * → { kind, unit: the cost of one }
   */
  lineCost(it, soldAt, prodCost, late) {
    if (it.amount) return { kind: 'amount', unit: 0 };
    const own = Number(it.cost) || 0, known = own > 0 && (!it.product_id || (prodCost.get(it.product_id) || 0) > 0);
    const unit = known ? own : !(own > 0) && it.product_id ? this.lateCostAt(late, it.product_id, soldAt) : 0;
    if (unit > 0 && Math.round((Number(it.qty) || 0) * unit) > 0) return { kind: 'costed', unit };
    return { kind: !it.product_id || !prodCost.has(it.product_id) ? 'typed' : 'unc', unit: 0 };
  },
  /**
   * b130: what each return takes off, worked out from its SALE (also one outside the period): nothing is written.
   * rets: the returns asked about. Returns of one sale are counted one after another, so that all of it back leaves
   * exactly 0 whatever the rounding. → Map: id → { lines: [{ kind, name, unit, product_id, qty, amt, cost }], costed,
   * cd (their share of the bill discount), cogs, returned (all lines, after the discount) } · null (its sale is not
   * counted any more) · nothing (the goods aren't known)
   */
  returnParts(rets, voided, prodCost, late, rows = []) { // (rows: entries already read, so they aren't read again)
    const out = new Map(), have = new Map(rets.concat(rows).map((e) => [e.id, e])), want = [...new Set(rets.filter((r) => r.ref_id && Array.isArray(r.items) && r.items.length).map((r) => r.ref_id))];
    for (let n = 0; n < want.length; n += 400) {
      const ids = want.slice(n, n + 400), q = ids.map(() => '?').join(','), of = new Map();
      const read = (list) => { const miss = list.filter((id) => !have.has(id)); if (miss.length) for (const e of this.db.all(`SELECT * FROM entries WHERE id IN (${miss.map(() => '?').join(',')})`, ...miss)) have.set(e.id, this.db.decode('entries', e)); return list.map((id) => have.get(id)).filter(Boolean); };
      const back1 = this.db.all(`SELECT id FROM entries WHERE type = 'return' AND deleted = 0 AND ref_id IN (${q}) ORDER BY created_at, id`, ...ids).map((r) => r.id).filter((id) => !voided.has(id));
      for (const r of read(back1)) { if (!of.has(r.ref_id)) of.set(r.ref_id, []); of.get(r.ref_id).push(r); }
      for (const s of read(ids).filter((e) => e.type === 'sale')) {
        const list = of.get(s.id) || [];
        if (s.deleted || voided.has(s.id)) { for (const r of list) out.set(r.id, null); continue; }
        const its = s.items || [], back = its.map(() => 0), info = its.map((it) => this.lineCost(it, s.created_at, prodCost, late));
        const gross = its.reduce((a, it) => a + Math.round(it.qty * it.price), 0), off = (s.discount || 0) - (s.roundoff || 0);
        const share = (v) => (gross > 0 ? Math.round(off * (v / gross)) : 0); // (the bill discount's share, as for the sale)
        let G = 0, C = 0; // (what has come back so far: every line, the costed lines)
        for (const r of list) {
          const x = { lines: [], costed: 0, cd: 0, cogs: 0, returned: 0 }, g0 = G, c0 = C;
          for (const b of r.items || []) {
            const it = its[b.line]; if (!Number.isInteger(b.line) || !it) continue;
            const a0 = back[b.line]; let a1 = Math.min(Number(it.qty) || 0, Math.round((a0 + (Number(b.qty) || 0)) * 1000) / 1000); if (!(a1 > a0)) continue;
            if (Math.round((it.qty - a1) * 1000) <= 0) a1 = it.qty; // (sold by taka, 0.333333 kg: 0.333 back is all of it)
            back[b.line] = a1;
            const { kind, unit } = info[b.line], amt = Math.round(a1 * it.price) - Math.round(a0 * it.price), cost = Math.round(a1 * unit) - Math.round(a0 * unit);
            G += amt; if (kind === 'costed') { C += amt; x.cogs += cost; }
            x.lines.push({ kind, name: String(it.name || '').trim(), unit: it.unit || '', product_id: it.product_id || '', qty: Math.round((a1 - a0) * 1000) / 1000, amt, cost });
          }
          if (!x.lines.length) continue;
          x.costed = C - c0; x.cd = share(C) - share(c0); x.returned = G - g0 - (share(G) - share(g0));
          out.set(r.id, x);
        }
      }
    }
    return out;
  },
  /** b130: what came back is no longer "sold with no buying price" (by: product_id → { qty, amount, … }) */
  takeBack(by, l) { const u = by.get(l.product_id); if (!u) return; u.qty = Math.round((u.qty - l.qty) * 1000) / 1000; u.amount -= l.amt; if (!(u.qty > 0)) by.delete(l.product_id); },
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
    // b130: what came back in the period, as the report takes it off
    const rets = this.db.all("SELECT * FROM entries WHERE deleted = 0 AND type = 'return' AND created_at >= ? AND created_at < ?", from, to).map((e) => this.db.decode('entries', e)).filter((e) => !voided.has(e.id));
    const parts = rets.length ? this.returnParts(rets, voided, new Map([...prods.values()].map((p) => [p.id, Number(p.cost) || 0])), late) : null;
    for (const r of rets) {
      const x = parts.get(r.id); if (!x) continue;
      for (const l of x.lines) { if (l.kind === 'unc') this.takeBack(by, l); else if (l.kind !== 'costed') amountSales = Math.max(0, amountSales - l.amt); }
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
