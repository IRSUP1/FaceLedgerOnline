/*
 * b116: reading another khata's customer list — from screenshots (the words the phone read on each picture), a CSV
 * or Excel report, or a PDF report with text in it. All on the phone: nothing is sent anywhere.
 *
 *   FLImport.rows(items, { width, colorOf })   items: [{ text, conf, x, y, w, h }] read on ONE picture (its pixels)
 *       → [{ name, phone, amount (paisa; < 0 = advance), unclear, dirUnsure, y }]
 *   FLImport.merge(lists)                     the pictures' rows as one list (a person seen on two pictures once)
 *   FLImport.table(cells2d)                   a CSV / Excel sheet (rows of cells) → the same rows
 *   FLImport.csv(text) → cells2d              FLImport.xlsx(bytes) → Promise<cells2d>
 *   FLImport.pdf(bytes) → Promise<{ pages, items, width }>   (items in the same shape as a picture's, y downwards)
 *   FLImport.amount(text) → { value, cur, dir } | null        FLImport.key(name) → a name to compare
 *
 * Which way an amount goes: a word on the row (পাবো · পাওনা · বাকি · Receivable → baki; দেবো · অগ্রিম · Payable ·
 * Advance → advance); else the colour the number is printed in (red → baki, green → advance); else baki, marked
 * for checking (dirUnsure).
 */
(function (root) {
  'use strict';
  const BN = '০১২৩৪৫৬৭৮৯';
  const ascii = (s) => String(s == null ? '' : s).replace(/[০-৯]/g, (d) => BN.indexOf(d));
  const BAKI_W = /(পাবো|পাবেন|পাব|পাওনা|বাকি|বকেয়া|receivable|you'?ll get|you will get|will get|to get|to receive|\bdue\b|\bget\b)/i;
  const ADV_W = /(দেবো|দিবো|দেব|দেনা|অগ্রিম|জমা|payable|advance|you'?ll give|you will give|will give|to give|\bgive\b)/i;
  const TOTAL_W = /(সর্বমোট|মোট|total|grand)/i;
  const CUR = /(৳|টাকা|tk\.?|taka|bdt|\/-)/gi;
  const MONTHS = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b|জানু|ফেব্রু|মার্চ|এপ্রিল|মে\b|জুন|জুলাই|আগস্ট|সেপ্টে|অক্টো|নভে|ডিসে|বৈশাখ|জ্যৈষ্ঠ|আষাঢ়|শ্রাবণ|ভাদ্র|আশ্বিন|কার্তিক|অগ্রহায়ণ|পৌষ|মাঘ|ফাল্গুন|চৈত্র/i;
  const WHEN = /\b(ago|today|yesterday|am|pm|days?|hours?|mins?|minutes?|weeks?|months?|years?)\b|আগে|আজ|গতকাল|গত|দিন|ঘণ্টা|মিনিট|সপ্তাহ|মাস|বছর|সকাল|বিকাল|বিকেল|রাত|দুপুর|সন্ধ্যা/i;
  // the other app's own words (tabs, buttons, titles): never a customer
  const MENU = /^(customers?|suppliers?|কাস্টমার|গ্রাহক|সাপ্লায়ার|পার্টি|parties|party|search|খুঁজুন|সার্চ|reports?|রিপোর্ট|add|যোগ করুন|নতুন|new|home|হোম|settings?|সেটিংস|cash ?box|ক্যাশবক্স|tally ?khata|টালি ?খাতা|khata|খাতা|hisab|হিসাব|filter|ফিল্টার|sort|menu|more|আরও|all|সব|balance|ব্যালেন্স|you|আপনি|তুমি|name|নাম|amount|টাকা|phone|mobile|মোবাইল|ফোন|transactions?|লেনদেন|collect|tagada|তাগাদা|sms|whatsapp|call|কল)$/i;

  /** "৳১,৭০৫" · "1,705 Tk" · "৳ 45,110.50" → { value: paisa, cur, dir } (null: not one amount). */
  function amount(text) {
    let raw = String(text == null ? '' : text).trim();
    let tk = false;
    // the Bangla reader takes ৳ for ট (or ৮ in front of Bangla digits: "৮৪৫,১১০" is ৳৪৫,১১০ — no lakh grouping has 845,110)
    if (/^[টঢ](?=\s?[০-৯\d])/.test(raw)) { raw = raw.replace(/^[টঢ]\s?/, ''); tk = true; }
    if (/^৮[০-৯]/.test(raw) && /,/.test(raw) && !/^[০-৯]{1,2}(,[০-৯]{2})*,[০-৯]{3}(\.[০-৯]+)?$/.test(raw) && /^[০-৯]{1,2}(,[০-৯]{2})*,[০-৯]{3}(\.[০-৯]+)?$/.test(raw.slice(1))) { raw = raw.slice(1); tk = true; }
    if (/^\$\s?(?=\d)/.test(raw)) { raw = raw.replace(/^\$\s?/, ''); tk = true; } // (the Latin reader: ৳ → $)
    let s = ascii(raw).replace(/[‐‑–—−]/g, '-').trim();
    let dir = BAKI_W.test(s) ? 'baki' : ADV_W.test(s) ? 'adv' : '';
    s = s.replace(BAKI_W, ' ').replace(ADV_W, ' ');
    const cur = tk || /৳|টাকা|tk|taka|bdt|\/-/i.test(s);
    if (/\d\s*[:.]\s*\d{2}\s*(am|pm)\b|\d\s*:\s*\d/i.test(s)) return null; // (a time)
    s = s.replace(CUR, ' ').replace(/[()[\]:]/g, ' ').trim();
    let neg = false; if (/^[-]\s*/.test(s)) { neg = true; s = s.replace(/^-\s*/, ''); }
    // O → 0, l / I → 1 inside a number the reader nearly got (the row is then marked for checking)
    let fixed = false;
    if (/^[0-9OoIl,.\s]+$/.test(s) && /[0-9]/.test(s) && /[OoIl]/.test(s)) { s = s.replace(/[Oo]/g, '0').replace(/[Il]/g, '1'); fixed = true; }
    s = s.replace(/\s+/g, '');
    if (!/^(\d{1,3}(,\d{2,3})+|\d+)(\.\d{1,2})?$/.test(s)) return null;
    const v = Math.round(parseFloat(s.replace(/,/g, '')) * 100);
    if (!(v >= 0) || v > 1e9) return null;
    if (neg && !dir) dir = 'adv';
    return { value: v, cur, dir, fixed };
  }
  const phoneOf = (text) => { const d = ascii(text).replace(/[\s\-().]/g, ''); const m = /^(?:\+?88)?(01[3-9]\d{8})$/.exec(d); return m ? m[1] : ''; };
  const phoneIn = (text) => { const m = /(?:\+?88[\s-]?)?(01[3-9](?:[\s-]?\d){8})/.exec(ascii(text)); return m ? m[1].replace(/[\s-]/g, '') : ''; };
  const isDate = (text) => { const s = ascii(text); return /\b\d{1,2}[/.\-]\d{1,2}([/.\-]\d{2,4})?\b/.test(s) || /\d{1,2}:\d{2}/.test(s) || MONTHS.test(s) || WHEN.test(s); };
  const letters = (s) => (String(s).match(/[A-Za-z\u0980-\u09FF]/g) || []).length;
  /** A name as people write it: no symbols the reader added, spaces tidied, at most 60 letters. */
  function cleanName(s) {
    return String(s).normalize('NFC').replace(/[|_*#@~`^<>{}[\]\\=+›»«‹•●○◦✓✔→←]/g, ' ').replace(/\s*[,.:;]+\s*$/, '').replace(/^[\s,.:;'"-]+/, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  }
  /** A name to compare by: lower case, no spaces or marks. */
  const key = (name) => String(name || '').normalize('NFC').toLowerCase().replace(/[\s.,'"()\-_/]+/g, '');

  /** One read line → its parts: a line holding a name and an amount ("Karim 1,705") becomes two. */
  function parts(it) {
    const text = String(it.text || '').replace(/\s+/g, ' ').trim(); if (!text) return [];
    const base = { conf: it.conf == null ? 90 : it.conf, y: it.y, h: it.h || 20 };
    const out = [];
    const m = /^(.*?[A-Za-z\u0980-\u09FF][^\d০-৯]*?)\s+((?:৳|tk\.?|টাকা)?\s*-?[\d০-৯][\d০-৯,]*(?:\.[\d০-৯]{1,2})?\s*(?:৳|tk\.?|টাকা|\/-)?\s*(?:পাবো|পাব|পাওনা|বাকি|দেবো|দেব|অগ্রিম)?)$/i.exec(text);
    if (m && amount(m[2]) && !phoneOf(m[2])) {
      const k = m[1].length / text.length;
      out.push({ ...base, text: m[1], x: it.x, w: (it.w || 0) * k });
      out.push({ ...base, text: m[2], x: it.x + (it.w || 0) * (1 - (m[2].length / text.length)), w: (it.w || 0) * (m[2].length / text.length), whole: it });
    } else out.push({ ...base, text, x: it.x, w: it.w || 0, whole: it });
    for (const p of out) {
      const t = p.text;
      const a = amount(t), ph = phoneOf(t);
      if (ph) { p.kind = 'phone'; p.phone = ph; } else if (a) { p.kind = 'amt'; p.amt = a; } else if (TOTAL_W.test(t) && letters(t.replace(TOTAL_W, '').replace(BAKI_W, '').replace(ADV_W, '')) < 3) p.kind = 'total';
      else if (letters(t.replace(BAKI_W, '').replace(ADV_W, '').replace(CUR, '')) < 2 && (BAKI_W.test(t) || ADV_W.test(t))) { p.kind = 'kw'; p.dir = BAKI_W.test(t) ? 'baki' : 'adv'; }
      else if (isDate(t) && letters(t.replace(MONTHS, '').replace(WHEN, '')) < 3) p.kind = 'skip';
      else if (TOTAL_W.test(t)) p.kind = 'total';
      else if (letters(t) >= 2 && !MENU.test(cleanName(t))) { p.kind = 'name'; const inPh = phoneIn(t); if (inPh) { p.phone = inPh; p.text = t.replace(/(?:\+?88[\s-]?)?01[3-9](?:[\s-]?[\d০-৯]){8}/, ' '); } }
      else p.kind = 'skip';
      p.cy = p.y + p.h / 2;
    }
    return out;
  }

  /**
   * The rows of one picture: each amount on the right with the name nearest to it on its left (the same line, or
   * the line the amount sits beside); a phone number under or beside that name; a word or the colour for which way.
   */
  function rows(items, opts = {}) {
    const W = opts.width || Math.max(1, ...items.map((i) => (i.x || 0) + (i.w || 0)));
    const all = items.flatMap(parts);
    const hs = all.map((p) => p.h).sort((a, b) => a - b), H = hs.length ? hs[Math.floor(hs.length / 2)] : 20;
    // a smudge where the amount should be (right side, a digit or barely read): an amount to check, never dropped
    for (const p of all) {
      if ((p.kind === 'skip' || p.kind === 'name') && p.x + p.w / 2 > W * 0.55 && String(p.text).length <= 14 && !isDate(p.text) && (/[\d০-৯]/.test(p.text) || (p.conf != null && p.conf < 50))) {
        const d = ascii(p.text).replace(/[^\d]/g, '');
        p.kind = 'amt'; p.blot = true; p.amt = { value: d && d.length <= 7 ? +d * 100 : 0, cur: false, dir: '', fixed: true };
      }
    }
    const amts = all.filter((p) => p.kind === 'amt' && p.x + p.w / 2 > W * 0.42).sort((a, b) => a.cy - b.cy);
    const names = all.filter((p) => p.kind === 'name' && p.x < W * 0.62);
    const used = new Set(), usedPh = new Set(), out = [];
    for (const a of amts) {
      let best = null, bd = Infinity;
      for (const n of names) {
        if (used.has(n) || n.x + n.w * 0.5 > a.x) continue;
        const dy = a.cy - n.cy, lim = Math.max(n.h, a.h, H) * 1.35;
        if (Math.abs(dy) > lim) continue;
        const d = Math.abs(dy) + (dy < 0 ? H * 0.25 : 0); // (a name above or level with the amount before one below it)
        if (d < bd) { bd = d; best = n; }
      }
      // a total line (মোট / Total) next to it: not a person
      const band = (p) => Math.abs(p.cy - a.cy) < Math.max(p.h, a.h) * 0.8;
      if (all.some((p) => p.kind === 'total' && band(p)) || (best && TOTAL_W.test(best.text) && letters(best.text.replace(TOTAL_W, '')) < 3)) { if (best) used.add(best); continue; }
      if (!best) continue;
      used.add(best);
      const name = cleanName(best.text);
      if (letters(name) < 2) continue;
      // which way: the amount's own word, a word next to it, a word in the name's line; else its colour
      let dir = a.amt.dir;
      if (!dir) { const kw = all.find((p) => p.kind === 'kw' && Math.abs(p.cy - a.cy) < Math.max(H, a.h) * 1.6 && p.x > best.x + best.w * 0.5); if (kw) dir = kw.dir; }
      if (!dir && (BAKI_W.test(best.whole ? best.whole.text : '') || ADV_W.test(best.whole ? best.whole.text : ''))) dir = BAKI_W.test(best.whole.text) ? 'baki' : 'adv';
      let dirUnsure = false;
      if (!dir && opts.colorOf) { const c = opts.colorOf(a); if (c === 'red') dir = 'baki'; else if (c === 'green') dir = 'adv'; }
      if (!dir) { dir = 'baki'; dirUnsure = !opts.plain; }
      // a phone number on the name's line or just under it
      let phone = best.phone || '';
      if (!phone) {
        const ph = all.filter((p) => p.kind === 'phone' && !usedPh.has(p) && p.cy > best.cy - best.h * 0.7 && p.cy < best.cy + Math.max(best.h, H) * 2.3)
          .sort((p, q) => Math.abs(p.cy - best.cy) - Math.abs(q.cy - best.cy))[0];
        if (ph) { phone = ph.phone; usedPh.add(ph); }
      }
      const unclear = a.amt.fixed || (a.conf != null && a.conf < 50);
      out.push({ name, phone, amount: dir === 'adv' ? -a.amt.value : a.amt.value, unclear: !!unclear, dirUnsure, y: best.y });
    }
    return out.sort((p, q) => p.y - q.y);
  }

  /** The pictures' rows as one list, in order: the same name with the same amount on two pictures is one person. */
  function merge(lists) {
    const seen = new Map(), out = [];
    for (const l of lists) for (const r of l) {
      const k = key(r.name) + '|' + r.amount;
      const had = seen.get(k);
      if (had) { if (!had.phone && r.phone) had.phone = r.phone; if (had.unclear && !r.unclear) had.unclear = false; continue; }
      const x = { ...r }; seen.set(k, x); out.push(x);
    }
    return out;
  }

  // ---------- CSV / Excel ----------
  function csv(text) {
    const s = String(text || '').replace(/^\uFEFF/, '');
    const first = s.split(/\r?\n/).find((l) => l.trim()) || '';
    const cnt = (c) => (first.match(new RegExp(c === '\t' ? '\\t' : '\\' + c, 'g')) || []).length;
    const sep = [',', ';', '\t'].sort((a, b) => cnt(b) - cnt(a))[0];
    const out = []; let row = [], cell = '', q = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
      if (c === '"') q = true; else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = ''; } else cell += c;
    }
    if (cell || row.length) { row.push(cell); out.push(row); }
    return out.filter((r) => r.some((c) => String(c).trim()));
  }
  const H_NAME = /(name|নাম|customer|কাস্টমার|গ্রাহক|party|পার্টি)/i, H_PHONE = /(phone|mobile|মোবাইল|ফোন|number|নম্বর|নাম্বার|contact)/i;
  const H_AMT0 = /(amount|টাকা|বাকি|due|balance|ব্যালেন্স|পাবো|পাব|দেবো|দেব|পাওনা|দেনা|receivable|payable|advance|অগ্রিম|জমা|৳)/i;
  const H_AMT = { test: (c) => H_AMT0.test(c) || BAKI_W.test(c) || ADV_W.test(c) };
  /** A sheet (rows of cells) → rows: the columns found by their header words. */
  function table(cells) {
    const hi = cells.findIndex((r) => r.some((c) => H_NAME.test(String(c))) && r.some((c) => H_AMT.test(String(c))));
    if (hi < 0) return null;
    const hd = cells[hi].map((c) => String(c || '').trim());
    const nameC = hd.findIndex((c) => H_NAME.test(c) && !H_AMT.test(c)) >= 0 ? hd.findIndex((c) => H_NAME.test(c) && !H_AMT.test(c)) : hd.findIndex((c) => H_NAME.test(c));
    const phoneC = hd.findIndex((c, i) => i !== nameC && H_PHONE.test(c) && !H_AMT.test(c));
    const amtCs = hd.map((c, i) => (i !== nameC && i !== phoneC && H_AMT.test(c) ? i : -1)).filter((i) => i >= 0);
    const bakiC = amtCs.find((i) => BAKI_W.test(hd[i]) && !ADV_W.test(hd[i])), advC = amtCs.find((i) => ADV_W.test(hd[i]) && !BAKI_W.test(hd[i]));
    const typeC = hd.findIndex((c) => /^(type|ধরন|ধরণ)$/i.test(c));
    const out = [];
    for (const r of cells.slice(hi + 1)) {
      const name = cleanName(r[nameC] || '');
      if (!name || letters(name) < 2 || TOTAL_W.test(name) && letters(name.replace(TOTAL_W, '')) < 3) continue;
      let amt = null, dir = '';
      if (bakiC != null || advC != null) {
        const b = bakiC != null ? amount(r[bakiC] || '') : null, a = advC != null ? amount(r[advC] || '') : null;
        if (b && b.value) { amt = b; dir = 'baki'; } else if (a && a.value) { amt = a; dir = 'adv'; } else amt = b || a || { value: 0 };
      } else {
        for (const i of amtCs) { const a = amount(r[i] || ''); if (a) { amt = a; dir = a.dir || (BAKI_W.test(hd[i]) ? '' : ADV_W.test(hd[i]) ? 'adv' : ''); break; } }
      }
      if (!amt) continue;
      if (typeC >= 0) { const tx = String(r[typeC] || ''); if (ADV_W.test(tx)) dir = 'adv'; else if (BAKI_W.test(tx)) dir = 'baki'; }
      if (!dir) dir = amt.dir || 'baki';
      out.push({ name, phone: phoneC >= 0 ? phoneOf(r[phoneC] || '') : '', amount: dir === 'adv' ? -amt.value : amt.value, unclear: false, dirUnsure: false, y: out.length });
    }
    return out;
  }

  const td = (b) => new TextDecoder('utf-8').decode(b);
  async function inflate(bytes, raw) {
    if (root.__flInflate) return root.__flInflate(bytes, raw);
    const ds = new DecompressionStream(raw ? 'deflate-raw' : 'deflate');
    const buf = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
    return new Uint8Array(buf);
  }
  /** The files inside a .xlsx (a zip): { name: Uint8Array } for the ones asked for. */
  async function unzip(u8, want) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), out = {};
    let e = u8.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('not a zip');
    let p = dv.getUint32(e + 16, true); const n = dv.getUint16(e + 10, true);
    for (let i = 0; i < n; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const name = td(u8.subarray(p + 46, p + 46 + nl));
      if (want(name)) {
        const ln = dv.getUint16(off + 26, true), lx = dv.getUint16(off + 28, true), data = u8.subarray(off + 30 + ln + lx, off + 30 + ln + lx + csize);
        out[name] = method === 0 ? data : await inflate(data, true);
      }
      p += 46 + nl + xl + cl;
    }
    return out;
  }
  const xmlText = (s) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  /** The first sheet of a .xlsx as rows of cells. */
  async function xlsx(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const f = await unzip(u8, (n) => n === 'xl/sharedStrings.xml' || n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
    const ss = f['xl/sharedStrings.xml'] ? [...td(f['xl/sharedStrings.xml']).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => xmlText(m[1])) : [];
    let sheet = Object.keys(f).filter((n) => /worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
    try { // the first sheet in the workbook's order
      const wb = td(f['xl/workbook.xml']), rels = td(f['xl/_rels/workbook.xml.rels']);
      const rid = (/<sheet\b[^>]*r:id="([^"]+)"/.exec(wb) || [])[1];
      const tgt = rid && (new RegExp(`<Relationship[^>]*Id="${rid}"[^>]*Target="([^"]+)"`).exec(rels) || new RegExp(`<Relationship[^>]*Target="([^"]+)"[^>]*Id="${rid}"`).exec(rels) || [])[1];
      if (tgt) { const nm = 'xl/' + tgt.replace(/^\/?xl\//, '').replace(/^\.\//, ''); if (f[nm]) sheet = nm; }
    } catch (e) { /* the first file */ }
    if (!sheet) throw new Error('no sheet');
    const xml = td(f[sheet]), rowsOut = [];
    for (const rm of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const row = [];
      for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const at = cm[1], inner = cm[2] || '';
        const ref = (/\br="([A-Z]+)\d+"/.exec(at) || [])[1];
        const col = ref ? [...ref].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1 : row.length;
        const tp = (/\bt="([^"]+)"/.exec(at) || [])[1];
        const v = (/<v>([\s\S]*?)<\/v>/.exec(inner) || [])[1];
        let val = '';
        if (tp === 's') val = ss[+v] || ''; else if (tp === 'inlineStr') val = xmlText((/<is>([\s\S]*?)<\/is>/.exec(inner) || [])[1] || ''); else if (v != null) val = xmlText(v);
        row[col] = val;
      }
      rowsOut.push(Array.from(row, (c) => (c == null ? '' : c)));
    }
    return rowsOut.filter((r) => r.some((c) => String(c).trim()));
  }

  // ---------- PDF (the text in it; a scanned PDF has none) ----------
  const latin1 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return s; };
  /** A small reader for PDF objects: dictionaries, arrays, names, numbers, strings, references. */
  function parseObj(s, i) {
    const ws = () => { for (;;) { while (i < s.length && /[\s\0]/.test(s[i])) i++; if (s[i] === '%') { while (i < s.length && s[i] !== '\n' && s[i] !== '\r') i++; } else break; } };
    const val = () => {
      ws();
      const c = s[i];
      if (c === '<' && s[i + 1] === '<') {
        i += 2; const d = {};
        for (;;) { ws(); if (s[i] === '>' && s[i + 1] === '>') { i += 2; return d; } if (i >= s.length) return d; const k = val(); const v = val(); if (k && k.n) d[k.n] = v; }
      }
      if (c === '[') { i++; const a = []; for (;;) { ws(); if (s[i] === ']') { i++; return a; } if (i >= s.length) return a; a.push(val()); } }
      if (c === '/') { i++; let n = ''; while (i < s.length && !/[\s\0/<>[\]()%{}]/.test(s[i])) n += s[i++]; return { n: n.replace(/#([0-9a-f]{2})/gi, (m, h) => String.fromCharCode(parseInt(h, 16))) }; }
      if (c === '(') { i++; let d = 1, out = ''; while (i < s.length) { const ch = s[i++]; if (ch === '\\') { const e = s[i++]; const map = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }; if (map[e]) out += map[e]; else if (/[0-7]/.test(e)) { let o = e; while (o.length < 3 && /[0-7]/.test(s[i])) o += s[i++]; out += String.fromCharCode(parseInt(o, 8) & 255); } else if (e === '\r') { if (s[i] === '\n') i++; } else if (e !== '\n') out += e; } else if (ch === '(') { d++; out += ch; } else if (ch === ')') { if (!--d) break; out += ch; } else out += ch; } return { s: out }; }
      if (c === '<') { i++; let h = ''; while (i < s.length && s[i] !== '>') h += s[i++]; i++; h = h.replace(/\s/g, ''); if (h.length % 2) h += '0'; let out = ''; for (let k = 0; k < h.length; k += 2) out += String.fromCharCode(parseInt(h.substr(k, 2), 16)); return { s: out }; }
      const m = /^[+-]?(\d+\.?\d*|\.\d+)/.exec(s.slice(i, i + 32));
      if (m) {
        i += m[0].length;
        const r = /^\s+(\d+)\s+R\b/.exec(s.slice(i, i + 24));
        if (r && /^\d+$/.test(m[0])) { i += r[0].length; return { r: +m[0] }; }
        return +m[0];
      }
      const w = /^[A-Za-z]+/.exec(s.slice(i, i + 16)); if (w) { i += w[0].length; return w[0] === 'true' ? true : w[0] === 'false' ? false : w[0] === 'null' ? null : { op: w[0] }; }
      i++; return null;
    };
    const v = val();
    return { v, i };
  }
  async function pdfDoc(u8) {
    const s = latin1(u8), objs = new Map();
    const streamAt = (dict, start) => {
      let p = start; if (s[p] === '\r') p++; if (s[p] === '\n') p++;
      let len = typeof dict.Length === 'number' ? dict.Length : -1;
      if (!(len >= 0) || s.slice(p + len, p + len + 30).indexOf('endstream') < 0) { const e = s.indexOf('endstream', p); len = e - p; while (len > 0 && /[\r\n]/.test(s[p + len - 1])) len--; }
      return u8.subarray(p, p + len);
    };
    const re = /(\d+)\s+(\d+)\s+obj\b/g; let m;
    while ((m = re.exec(s))) {
      const { v, i } = parseObj(s, m.index + m[0].length);
      let j = i; while (/[\s]/.test(s[j])) j++;
      const o = { v };
      if (s.startsWith('stream', j) && v && typeof v === 'object') o.raw = streamAt(v, j + 6);
      if (!objs.has(+m[1]) || o.raw) objs.set(+m[1], o);
    }
    const get = (x) => (x && x.r != null ? (objs.get(x.r) || {}).v : x);
    const data = async (o) => {
      if (!o || !o.raw) return new Uint8Array(0);
      const f = o.v.Filter, fs = Array.isArray(f) ? f.map((z) => get(z)) : f ? [get(f)] : [];
      let d = o.raw;
      for (const ff of fs) { if (ff && ff.n === 'FlateDecode') d = await inflate(d); else if (ff) return new Uint8Array(0); }
      return d;
    };
    // objects packed in object streams (newer PDFs)
    for (const [, o] of [...objs]) {
      if (!o.v || !o.v.Type || o.v.Type.n !== 'ObjStm' || !o.raw) continue;
      try {
        const t = latin1(await data(o)), first = get(o.v.First), n = get(o.v.N);
        const head = t.slice(0, first).trim().split(/\s+/).map(Number);
        for (let k = 0; k < n; k++) { const num = head[2 * k], off = head[2 * k + 1]; if (!objs.has(num)) objs.set(num, { v: parseObj(t, first + off).v }); }
      } catch (e) { /* skipped */ }
    }
    return { objs, get, data, s };
  }
  /** A ToUnicode map: code (as a string of bytes) → text. */
  function cmapOf(t) {
    const map = new Map(); let bytes = 1;
    const hex = (h) => h.replace(/[<>\s]/g, '');
    const uni = (h) => { h = hex(h); let o = ''; for (let k = 0; k + 4 <= h.length; k += 4) o += String.fromCharCode(parseInt(h.substr(k, 4), 16)); return o; };
    const code = (h) => { h = hex(h); bytes = Math.max(bytes, h.length / 2); let o = ''; for (let k = 0; k < h.length; k += 2) o += String.fromCharCode(parseInt(h.substr(k, 2), 16)); return o; };
    for (const sec of t.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const m of sec[1].matchAll(/(<[0-9a-fA-F\s]+>)\s*(<[0-9a-fA-F\s]*>)/g)) map.set(code(m[1]), uni(m[2]));
    for (const sec of t.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      for (const m of sec[1].matchAll(/(<[0-9a-fA-F]+>)\s*(<[0-9a-fA-F]+>)\s*(\[[^\]]*\]|<[0-9a-fA-F\s]+>)/g)) {
        const a = parseInt(hex(m[1]), 16), b = parseInt(hex(m[2]), 16), w = hex(m[1]).length;
        if (b - a > 65535) continue;
        const list = m[3].startsWith('[') ? [...m[3].matchAll(/<([0-9a-fA-F\s]+)>/g)].map((x) => uni(x[1])) : null;
        const startU = list ? null : uni(m[3]);
        for (let c = a; c <= b; c++) {
          const ch = code(c.toString(16).padStart(w, '0'));
          if (list) map.set(ch, list[c - a] || ''); else map.set(ch, startU.slice(0, -1) + String.fromCharCode(startU.charCodeAt(startU.length - 1) + (c - a)));
        }
      }
    }
    return { map, bytes };
  }
  // Bangla in a PDF comes in the order it is drawn: the vowel signs written before a letter (ি ে ৈ) go back after it
  const bnOrder = (t) => t.replace(/([িেৈ])((?:[ক-হড়ঢ়য়ৎ]\u09CD)*[ক-হড়ঢ়য়ৎ]\u09BC?)/g, '$2$1').normalize('NFC');
  const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
  /** The text of a PDF: each page's pieces of text with where they are (points, y downwards). */
  async function pdf(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (latin1(u8.subarray(0, 8)).indexOf('%PDF') < 0) throw new Error('not a pdf');
    const D = await pdfDoc(u8), { get } = D;
    // the pages in order: from the catalogue's page tree (else every /Page object as found)
    let pages = [];
    const walk = (node, inh, depth) => {
      const n = get(node); if (!n || depth > 30) return;
      const res = n.Resources || inh.res, mb = n.MediaBox || inh.mb;
      if (n.Type && n.Type.n === 'Pages') for (const k of get(n.Kids) || []) walk(k, { res, mb }, depth + 1);
      else pages.push({ n, res, mb });
    };
    let rootRef = (/\/Root\s+(\d+)\s+\d+\s+R/.exec(D.s) || [])[1];
    const cat = rootRef ? get({ r: +rootRef }) : null;
    if (cat && cat.Pages) walk(cat.Pages, {}, 0);
    if (!pages.length) for (const [, o] of D.objs) if (o.v && o.v.Type && o.v.Type.n === 'Page') pages.push({ n: o.v, res: o.v.Resources, mb: o.v.MediaBox });
    const items = []; let yOff = 0, width = 0;
    for (const pg of pages.slice(0, 50)) {
      const mb = (get(pg.mb) || [0, 0, 612, 792]).map((x) => get(x));
      const ph = (mb[3] - mb[1]) || 792; width = Math.max(width, (mb[2] - mb[0]) || 612);
      const res = get(pg.res) || {}, fontsD = get(res.Font) || {}, fonts = {};
      for (const [k, ref] of Object.entries(fontsD)) {
        const f = get(ref) || {}; let cm = null;
        if (f.ToUnicode) { const o = D.objs.get(f.ToUnicode.r); if (o) cm = cmapOf(latin1(await D.data(o))); }
        const two = !!(f.Subtype && f.Subtype.n === 'Type0');
        // the glyphs' widths (1/1000 of the size): a CID font's /W, a simple font's /Widths
        const wmap = new Map(); let dw = 1000, first = 0, widths = [];
        if (two) {
          const df = get((get(f.DescendantFonts) || [])[0]) || {};
          dw = get(df.DW) || 1000;
          const W = get(df.W) || [];
          for (let i = 0; i < W.length;) {
            const a0 = get(W[i]), b0 = get(W[i + 1]);
            if (Array.isArray(b0)) { b0.forEach((w, j) => wmap.set(a0 + j, get(w))); i += 2; } else { const w = get(W[i + 2]); for (let c = a0; c <= b0 && c - a0 < 65536; c++) wmap.set(c, w); i += 3; }
          }
        } else { first = get(f.FirstChar) || 0; widths = (get(f.Widths) || []).map((w) => get(w)); dw = 500; }
        fonts[k] = { cm, two, wmap, dw, first, widths };
      }
      const cont = get(pg.n.Contents);
      const list = Array.isArray(cont) ? cont : [pg.n.Contents];
      let text = ''; for (const c of list) { const o = c && c.r != null ? D.objs.get(c.r) : null; if (o) text += latin1(await D.data(o)) + '\n'; }
      // the drawing operators that place text
      let ctm = [1, 0, 0, 1, 0, 0], tm = [1, 0, 0, 1, 0, 0], tlm = tm, font = null, size = 12, lead = 0; const stack = [], ops = [];
      const decode = (str) => {
        const f = font || {}, cm = f.cm, n = f.two ? 2 : cm ? cm.bytes : 1; let o = '', w = 0;
        for (let k = 0; k < str.length; k += n) {
          const c = str.substr(k, n), code = n === 2 ? (c.charCodeAt(0) << 8) | (c.charCodeAt(1) || 0) : c.charCodeAt(0);
          o += cm ? (cm.map.has(c) ? cm.map.get(c) : '') : n === 2 ? '' : c;
          w += f.two ? (f.wmap.has(code) ? f.wmap.get(code) : f.dw) : (f.widths && f.widths[code - f.first] != null ? f.widths[code - f.first] : f.dw || 500);
        }
        return { o, w: w / 1000 };
      };
      let span = null; // (inside /ActualText: the real letters of a cluster drawn as several glyphs)
      const show = (str) => {
        const { o: t, w } = decode(str);
        const m = mul(tm, ctm), sx = Math.hypot(m[0], m[1]) || 1, sz = Math.abs(size * Math.hypot(m[2], m[3])) || size, x = m[4], y = ph - m[5], ww = w * size * sx;
        tm = mul([1, 0, 0, 1, w * size, 0], tm);
        if (span) { span.x0 = Math.min(span.x0, x); span.x1 = Math.max(span.x1, x + ww); span.y = y; span.sz = sz; return; }
        if (!t.trim()) return;
        items.push({ text: bnOrder(t), x, y: yOff + y - sz * 0.8, w: ww, h: sz, conf: 99, page: pages.indexOf(pg) });
      };
      const u16 = (b) => { let o = ''; let k = b.charCodeAt(0) === 0xfe && b.charCodeAt(1) === 0xff ? 2 : 0; for (; k + 1 < b.length; k += 2) o += String.fromCharCode((b.charCodeAt(k) << 8) | b.charCodeAt(k + 1)); return o; };
      let p = 0;
      while (p < text.length) {
        const r = parseObj(text, p); if (r.i <= p) break; p = r.i;
        const v = r.v;
        if (!v || !v.op) { ops.push(v); continue; }
        const a = ops.splice(0);
        switch (v.op) {
          case 'q': stack.push(ctm); break;
          case 'Q': ctm = stack.pop() || [1, 0, 0, 1, 0, 0]; break;
          case 'cm': if (a.length >= 6) ctm = mul(a.slice(-6), ctm); break;
          case 'BT': tm = tlm = [1, 0, 0, 1, 0, 0]; break;
          case 'Tf': font = fonts[(a[0] || {}).n] || null; size = +a[1] || size; break;
          case 'TL': lead = +a[0] || 0; break;
          case 'Td': tlm = mul([1, 0, 0, 1, +a[0] || 0, +a[1] || 0], tlm); tm = tlm; break;
          case 'TD': lead = -(+a[1] || 0); tlm = mul([1, 0, 0, 1, +a[0] || 0, +a[1] || 0], tlm); tm = tlm; break;
          case 'Tm': if (a.length >= 6) { tlm = a.slice(-6).map(Number); tm = tlm; } break;
          case 'T': break;
          case 'Tj': if (a[0] && a[0].s != null) show(a[0].s); break;
          case 'TJ': { for (const z of a[0] || []) { if (z && z.s != null) show(z.s); else if (typeof z === 'number') tm = mul([1, 0, 0, 1, (-z / 1000) * size, 0], tm); } break; }
          case "'": tlm = mul([1, 0, 0, 1, 0, -lead], tlm); tm = tlm; if (a[0] && a[0].s != null) show(a[0].s); break;
          case '"': tlm = mul([1, 0, 0, 1, 0, -lead], tlm); tm = tlm; if (a[2] && a[2].s != null) show(a[2].s); break;
          case 'BI': { const e = text.indexOf('EI', p); p = e < 0 ? text.length : e + 2; break; }
          case 'BDC': { const dd = a[a.length - 1]; if (dd && dd.ActualText && dd.ActualText.s != null) span = { t: u16(dd.ActualText.s), x0: Infinity, x1: -Infinity, y: 0, sz: size }; break; }
          case 'EMC': if (span) { const sp = span; span = null; if (sp.t.trim() && sp.x1 > -Infinity) items.push({ text: sp.t.normalize('NFC'), x: sp.x0, y: yOff + sp.y - sp.sz * 0.8, w: sp.x1 - sp.x0, h: sp.sz, conf: 99, page: pages.indexOf(pg) }); } break;
          default: if (v.op === 'T' || v.op === 'Tstar') break;
        }
        if (v.op === 'T' && text[p] === '*') { p++; tlm = mul([1, 0, 0, 1, 0, -lead], tlm); tm = tlm; }
      }
      yOff += ph + 40;
    }
    // pieces on one line close together are one piece ("Karim" "Uddin" → "Karim Uddin")
    const lines = [];
    for (const it of items.sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x)) {
      const l = lines.find((z) => z.page === it.page && Math.abs(z.y - it.y) < it.h * 0.45);
      if (l) l.parts.push(it); else lines.push({ page: it.page, y: it.y, parts: [it] });
    }
    const out = [];
    for (const l of lines) {
      const ps = l.parts.sort((a, b) => a.x - b.x); let cur = null;
      for (const it of ps) {
        if (cur && it.x - (cur.x + cur.w) < it.h * 1.1) { cur.text += (it.x - (cur.x + cur.w) > it.h * 0.18 ? ' ' : '') + it.text; cur.w = Math.max(cur.w, it.x + it.w - cur.x); }
        else { if (cur) out.push(cur); cur = { ...it }; }
      }
      if (cur) out.push(cur);
    }
    return { pages: pages.length, items: out, width: width || 612 };
  }

  /**
   * The two readings of one picture as one list: English letters from the Latin reader, Bangla from the Bangla reader
   * (each also "reads" the other script as nonsense). For a number both read, the Bangla reading wins where it has the
   * ৳ (the Latin reader takes ৳ for a 5, $ or &); two different numbers for one place are marked unclear.
   */
  function mergeReads(latin, bangla) {
    const bnL = (t) => (String(t).match(/[\u0980-\u09FF]/g) || []).length, laL = (t) => (String(t).match(/[A-Za-z]/g) || []).length;
    const bnD = (t) => /[০-৯]/.test(t) && !/[0-9]/.test(t), digs = (t) => (ascii(t).match(/\d/g) || []).length;
    const overA = (a, b) => { const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return ix > 0 && iy > 0 ? ix * iy : 0; };
    const over = (a, b) => overA(a, b) > 0.35 * Math.min(a.w * a.h, b.w * b.h);
    const tkSeen = (b) => /^[টঢ৳]/.test(String(b.text).trim()) || (/^৮/.test(String(b.text).trim()) && !!amount(b.text) && amount(b.text).cur);
    /** The Latin reading of a number with the ৳ the Bangla reading saw: its first character is that ৳. */
    const latinTk = (l, b) => {
      const tx = String(l.text).trim();
      if (b && tkSeen(b) && /^[5$&8bBtSs]\s?[\d]/.test(tx) && digs(tx.slice(1)) >= 1) return '৳' + tx.slice(1).replace(/^\s/, '');
      if (/^[$&]\s?\d/.test(tx)) return '৳' + tx.slice(1).trim();
      return tx;
    };
    const out = [], usedB = new Set();
    for (const l of latin) {
      let twin = null, best = 0;
      for (const b of bangla) { if (usedB.has(b)) continue; const o = overA(l, b); if (o > best && over(l, b)) { best = o; twin = b; } }
      if (twin) usedB.add(twin);
      const lt = latinTk(l, twin), la = amount(lt), ba = twin ? amount(twin.text) : null;
      if (la || ba) {
        // Bangla digits: the Bangla reading; English digits: the Latin one; one number read two ways: marked unclear
        if (ba && twin && bnD(twin.text)) { out.push({ ...twin }); continue; }
        if (la) { const dis = ba && twin && ba.value !== la.value && !bnD(twin.text) && (l.conf || 0) < 60; out.push({ ...l, text: lt, conf: dis ? Math.min(l.conf || 0, 55) : l.conf }); continue; }
        out.push({ ...twin }); continue;
      }
      if (!twin) { if (laL(l.text) >= 2 || digs(l.text)) out.push(l); continue; }
      // words: the surer reading (each reader turns the other script into nonsense, with a low confidence)
      const lc = l.conf || 0, bc = twin.conf || 0;
      if (bnL(twin.text) >= 2 && bc >= lc) out.push(twin);
      else if (laL(l.text) >= 2 && lc > bc) out.push(l);
      else out.push(digs(twin.text) > digs(l.text) ? { ...twin, conf: Math.min(bc, 40) } : { ...l, conf: Math.min(lc, 40) });
    }
    for (const b of bangla) if (!usedB.has(b) && (bnL(b.text) >= 2 || amount(b.text) || digs(b.text))) out.push(b);
    return out;
  }

  const api = { mergeReads, amount, rows, merge, table, csv, xlsx, pdf, key, cleanName, phoneOf, parts, bnOrder };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FLImport = api;
})(typeof window !== 'undefined' ? window : globalThis);
