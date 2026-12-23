// GENERATED from /shared/productscan.js by scripts/sync-shared.js - edit the original.
/*
 * "Scan product": turning what was read on a pack into choices for the Add product form.
 *
 * The phone reads the pack (ML Kit for Latin letters, Tesseract for Bangla, both on the phone) into lines
 * { text, conf 0-100, x, y, w, h }. This file is the plain-JavaScript part after that, so it can be tested
 * on its own. Nothing is guessed silently: it returns CANDIDATES (chips) for each field, best first, and
 * the dokani picks.
 *   candidates(lines)  -> { en: [..], bn: [..], sizes: [..], prices: [..] }  (each { text|value, score, pick })
 *   mergeLines(a, b)   two readings of one picture, line by line (the clearer one stays)
 *   readTsv(tsv)       Tesseract's word table -> lines
 *   guessCategory(nameEn, nameBn, lang)   from keywords (CATEGORIES below: edit freely)
 *   productCode(value) a barcode / QR value that is a plain product code, else ''
 * Nothing here leaves the phone.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FLProductScan = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const BN = '০১২৩৪৫৬৭৮৯';
  const ascii = (s) => String(s || '').replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));

  /** Built-in keyword table: category (English / Bangla) and words in either name that point to it. */
  const CATEGORIES = [
    { en: 'Oil & ghee', bn: 'তেল ও ঘি', words: ['oil', 'তেল', 'ghee', 'ঘি', 'soybean', 'soyabean', 'সয়াবিন', 'mustard', 'সরিষা', 'sunflower', 'palm', 'পাম', 'vanaspati', 'ডালডা', 'dalda', 'rice bran'] },
    { en: 'Rice', bn: 'চাল', words: ['rice', 'চাল', 'চাউল', 'basmati', 'বাসমতি', 'miniket', 'মিনিকেট', 'nazirshail', 'নাজিরশাইল', 'chinigura', 'চিনিগুঁড়া', 'polao', 'পোলাও'] },
    { en: 'Flour & atta', bn: 'আটা ও ময়দা', words: ['atta', 'আটা', 'flour', 'ময়দা', 'maida', 'suji', 'সুজি', 'semolina'] },
    { en: 'Lentils', bn: 'ডাল', words: ['dal', 'daal', 'ডাল', 'lentil', 'lentils', 'masoor', 'মসুর', 'moog', 'মুগ', 'chickpea', 'বুট', 'ছোলা'] },
    { en: 'Spices', bn: 'মসলা', words: ['spice', 'spices', 'masala', 'মসলা', 'মশলা', 'turmeric', 'হলুদ', 'chili', 'chilli', 'মরিচ', 'cumin', 'জিরা', 'coriander', 'ধনিয়া', 'ধনে', 'garam', 'গরম'] },
    { en: 'Biscuits & snacks', bn: 'বিস্কুট ও নাস্তা', words: ['biscuit', 'biscuits', 'বিস্কুট', 'cookie', 'cookies', 'cracker', 'chips', 'চিপস', 'chanachur', 'চানাচুর', 'cake', 'কেক', 'noodles', 'নুডলস', 'wafer', 'chocolate', 'চকলেট'] },
    { en: 'Tea & coffee', bn: 'চা ও কফি', words: ['tea', 'চা', 'coffee', 'কফি'] },
    { en: 'Sugar & salt', bn: 'চিনি ও লবণ', words: ['sugar', 'চিনি', 'salt', 'লবণ', 'লবন'] },
    { en: 'Dairy', bn: 'দুধ ও দুগ্ধজাত', words: ['milk', 'দুধ', 'butter', 'মাখন', 'yogurt', 'yoghurt', 'দই', 'cheese', 'পনির', 'dairy'] },
    { en: 'Drinks', bn: 'পানীয়', words: ['juice', 'জুস', 'drink', 'drinks', 'water', 'পানি', 'cola', 'soda', 'lassi', 'লাচ্ছি', 'mango'] },
    { en: 'Toiletries', bn: 'প্রসাধনী', words: ['soap', 'সাবান', 'shampoo', 'শ্যাম্পু', 'toothpaste', 'টুথপেস্ট', 'lotion', 'লোশন', 'cream', 'ক্রিম', 'facewash', 'beauty'] },
    { en: 'Cleaning', bn: 'পরিষ্কারক', words: ['detergent', 'ডিটারজেন্ট', 'washing', 'dishwash', 'bleach', 'cleaner', 'toilet', 'floor', 'vim', 'ভিম'] },
    { en: 'Baby care', bn: 'শিশুর যত্ন', words: ['diaper', 'diapers', 'ডায়াপার', 'baby', 'বেবি'] },
  ];
  const KEYWORDS = new Set(CATEGORIES.flatMap((c) => c.words));

  const BN_RE = /[ঀ-৿]/g, LAT_RE = /[A-Za-z]/g;
  /** 'bn' | 'latin' | '' by the letters a line is written in. */
  function scriptOf(text) {
    const b = (String(text).match(BN_RE) || []).length, l = (String(text).match(LAT_RE) || []).length;
    if (!b && !l) return '';
    return b >= l ? 'bn' : 'latin';
  }

  // lines that are on every pack but are never the product's name
  const JUNK = [
    /\b(ltd|limited|pvt|plc|inc|company)\b/i, /লিমিটেড|কোম্পানি/,
    /\b(manufactur\w*|marketed|distributed|packed|imported|produced|mfd|mfg|exp|expiry|best\s*before|use\s*by|batch|lot|b\.?\s*no)\b/i,
    /উৎপাদনকারী|উৎপাদন|বাজারজাতকারী|বাজারজাতকারক|প্রস্তুতকারক|প্রস্তুত|মেয়াদ|ব্যাচ|লট/,
    /\b(ingredients?|contains?|nutrition|allerg\w*|storage|store\s*in|directions?|how\s*to)\b/i, /উপাদান|পুষ্টি|সংরক্ষণ|ব্যবহারবিধি/,
    /\b(www|http|com|e-?mail|hotline|helpline|call|phone|bsti|halal|iso)\b/i, /হটলাইন|ফোন/,
    /\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/, // dates
    /\b(mrp|m\.r\.p|price|net|volume|weight|wt|qty|quantity|contents)\b/i, /মূল্য|ওজন|দাম|পরিমাণ/,
  ];
  function isJunk(t) {
    const s = ascii(t).trim();
    const letters = (s.match(/[\p{L}\p{M}]/gu) || []).length;
    if (letters < 3) return true; // 1-2 character fragments
    if ((s.match(/,/g) || []).length >= 3) return true; // ingredient lists
    if ((s.match(/\d/g) || []).length > letters) return true;
    return JUNK.some((re) => re.test(s));
  }

  // "1 L", "500g", "২৫০ গ্রাম", "Net Wt. 1 kg"… (ASCII units must not run on into a word: "1 Lux" is not a size)
  const SIZE_RE = /(\d+(?:[.,]\d+)?)\s*(ml|mls|mi|ltrs?|litres?|liters?|l|kgs?|gms?|grams?|gm|g|pcs|pc|pieces?|লিটার|লি\.|মিলি(?:লিটার)?|কেজি|গ্রাম|গ্রা\.|পিস|টি)(?![A-Za-z])/gi;
  const UNIT = (u) => {
    const x = u.toLowerCase().replace(/\.$/, '');
    if (/^(l|ltrs?|litres?|liters?|লিটার|লি)$/.test(x)) return 'L';
    if (/^(ml|mls|mi|মিলি|মিলিলিটার)$/.test(x)) return 'ml'; // ("250 mi": the reader's usual slip)
    if (/^(kgs?|কেজি)$/.test(x)) return 'kg';
    if (/^(g|gm|gms|grams?|গ্রাম|গ্রা)$/.test(x)) return 'g';
    if (/^(pcs|pc|pieces?|পিস|টি)$/.test(x)) return 'pcs';
    return x;
  };
  /** Every pack size in a text, written the shop's way ("1 L", "500 g", "1 kg", "250 ml"). */
  function sizesIn(text) {
    const out = [];
    for (const m of ascii(text).matchAll(SIZE_RE)) {
      const n = Number(m[1].replace(',', '.'));
      if (n > 0 && n <= 100000) out.push(`${Number(n.toFixed(3))} ${UNIT(m[2])}`);
    }
    return out;
  }
  const findSize = (text) => sizesIn(text)[0] || '';

  // MRP labels, with the reader's usual slips (MBP, MRF, M.R.P.), and the taka sign read as ৳ b 8 & ট Tk TK টাকা
  const LABEL = /(M\.?\s?[RB]\.?\s?[PF]\.?|Max(?:imum)?\.?\s*Retail\s*Price|Retail\s*Price|Price|সর্বোচ্চ\s*খুচরা\s*মূল্য|খুচরা\s*মূল্য|মূল্য|দাম)/i;
  const CUR = '(?:৳|ট|Tk\\.?|TK\\.?|Taka|টাকা|Rs\\.?|b|&)';
  const NUM = '((?:\\d{1,3}(?:,\\d{3})+|\\d{1,6})(?:\\.\\d{1,2})?)';
  const AFTER_LABEL = new RegExp(`^[^\\d]{0,16}?(${CUR})?\\s*${NUM}`, 'i');
  const WITH_CUR = new RegExp(`(?:৳|Tk\\.?\\s?|TK\\.?\\s?)\\s*${NUM}|${NUM}\\s*(?:টাকা|Taka|/-)`, 'gi');
  const NEAR_NOT_PRICE = /(mfg|mfd|exp|batch|lot|b\.?\s*no|bsti|reg|code|hotline|tel|phone|উৎপাদন|মেয়াদ|ব্যাচ)\W{0,6}$/i;
  const num = (s) => Number(String(s).replace(/,/g, ''));
  /** Prices on one line: { paisa, labelled }. */
  function pricesIn(text) {
    const s = ascii(text), out = [];
    if (/\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/.test(s) && !LABEL.test(s)) return out; // a line of dates
    const lm = s.match(LABEL);
    if (lm) {
      const rest = s.slice(lm.index + lm[0].length);
      const m = rest.match(AFTER_LABEL);
      if (m) {
        const v = num(m[2]);
        // the taka sign read as "8" in front of the number (৳185 -> 8185): offer both, the shorter first
        if (!m[1] && /^8\d{3}$/.test(m[2])) out.push({ paisa: num(m[2].slice(1)) * 100, labelled: true });
        if (v >= 1 && v <= 100000) out.push({ paisa: Math.round(v * 100), labelled: true, misread: !m[1] && /^8\d{3}$/.test(m[2]) });
      }
    }
    for (const m of s.matchAll(WITH_CUR)) {
      if (NEAR_NOT_PRICE.test(s.slice(0, m.index))) continue;
      const v = num(m[1] || m[2]);
      if (v >= 1 && v <= 100000 && !out.some((o) => o.paisa === Math.round(v * 100))) out.push({ paisa: Math.round(v * 100), labelled: false });
    }
    return out;
  }
  function findMrp(text) { const p = pricesIn(text); const l = p.find((x) => x.labelled && !x.misread) || p[0]; return l ? l.paisa : 0; }

  /** Tesseract's TSV word table -> lines { text, conf, x, y, w, h }. */
  function readTsv(tsv) {
    const lines = new Map();
    for (const row of String(tsv || '').split('\n')) {
      const c = row.split('\t');
      if (c[0] !== '5' || c.length < 12) continue;
      const text = c.slice(11).join(' ').trim(), conf = Number(c[10]);
      if (!text || !(conf >= 0)) continue;
      const key = `${c[2]}.${c[3]}.${c[4]}`;
      if (!lines.has(key)) lines.set(key, []);
      lines.get(key).push({ text, x: +c[6], y: +c[7], w: +c[8], h: +c[9], conf });
    }
    const out = [];
    for (const words of lines.values()) {
      words.sort((a, b) => a.x - b.x);
      const hs = words.map((w) => w.h).sort((a, b) => a - b);
      const x = Math.min(...words.map((w) => w.x)), y = Math.min(...words.map((w) => w.y));
      out.push({ text: words.map((w) => w.text).join(' '), h: hs[Math.floor(hs.length / 2)], conf: words.reduce((s, w) => s + w.conf, 0) / words.length,
        x, y, w: Math.max(...words.map((w) => w.x + w.w)) - x });
    }
    return out.sort((a, b) => a.y - b.y || a.x - b.x);
  }

  const overlapX = (a, b) => (a.w == null || b.w == null) || Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > -Math.max(a.h, b.h);
  /** Two readings of one picture -> one: where both read a line at the same place, the clearer one stays. */
  function mergeLines(a, b) {
    const out = (a || []).slice();
    const score = (l) => l.conf * Math.min(1, ((String(l.text).match(/[\p{L}\p{M}]/gu) || []).length) / 4);
    for (const l of b || []) {
      const cy = l.y + l.h / 2;
      const i = out.findIndex((o) => Math.abs(o.y + o.h / 2 - cy) < Math.max(o.h, l.h) * 0.5 && overlapX(o, l));
      if (i < 0) out.push(l); else if (score(l) > score(out[i])) out[i] = l;
    }
    return out.sort((x, y) => x.y - y.y || x.x - y.x);
  }

  const tidy = (t) => String(t).replace(/^[^\p{L}\p{M}\d]+|[^\p{L}\p{M}\d.&'+)-]+$/gu, '').replace(/\s{2,}/g, ' ').trim();
  const caps = (w) => (/^[A-Z][A-Z'&-]{3,}$/.test(w) ? w[0] + w.slice(1).toLowerCase() : w); // TEER -> Teer (ACI stays ACI)
  const words = (t) => String(t).toLowerCase().split(/[^\p{L}\p{M}]+/u).filter(Boolean);

  /**
   * Name chips for one script: the lines that can be (part of) the name, best first. The best guess, in
   * order: the brand (a big short line) and then the product line (a line naming what it is).
   */
  const COMPANY = /^([A-Z][A-Za-z&'-]{2,})\s+(?:foods?|group|industries|consumer|products?|beverages?|edible|limited|ltd)\b/i;
  function nameChips(lines, script, minConf, makerLines) {
    const pool = [];
    // the brand is often the first word of the maker's line ("PRAN Foods Ltd." -> Pran), front or back
    const brands = script === 'latin' ? lines.concat(makerLines || []).filter((l) => l.conf >= minConf).map((l) => (tidy(l.text).match(COMPANY) || [])[1]).filter(Boolean) : [];
    for (const l of lines) {
      if (scriptOf(l.text) !== script || l.conf < minConf) continue;
      let t = tidy(l.text);
      for (const sz of String(ascii(t)).matchAll(SIZE_RE)) t = ascii(t).replace(sz[0], ' ');
      // stray 1-2 letter bits at either end (a band's edge, a logo's corner) are not part of the name
      const ws = tidy(t).split(/\s+/);
      while (ws.length > 1 && /^[\p{L}\p{M}]{1,2}$/u.test(ws[0]) && !/^(&|of|o|la|de)$/i.test(ws[0])) ws.shift();
      while (ws.length > 1 && /^[\p{L}\p{M}]{1,2}$/u.test(ws[ws.length - 1]) && !/^(&|ii|xl)$/i.test(ws[ws.length - 1])) ws.pop();
      t = ws.map(caps).join(' ');
      if (!t || isJunk(t) || t.length > 48) continue;
      if (pool.some((p) => p.text.toLowerCase() === t.toLowerCase())) continue;
      pool.push({ text: t, h: l.h || 0, y: l.y || 0, conf: l.conf, kw: words(t).some((w) => KEYWORDS.has(w)), n: t.split(/\s+/).length });
    }
    for (const b of brands) {
      const t = caps(b), lt = t.toLowerCase();
      // a brand line read with a letter lost at its edge ("RAN" on the band, "PRAN Foods" in small print): the maker's spelling
      const cut = pool.find((p) => p.n === 1 && p.text.length >= lt.length - 2 && p.text.length < lt.length && lt.includes(p.text.toLowerCase()));
      if (cut) { cut.text = t; continue; }
      if (!pool.some((p) => p.text.toLowerCase().split(/\s+/).includes(lt))) pool.push({ text: t, h: 0, y: -1, conf: 50, kw: false, n: 1, maker: true });
    }
    if (!pool.length) return [];
    const maxH = Math.max(...pool.map((p) => p.h)) || 1;
    for (const p of pool) p.score = (p.h / maxH) * 50 + (p.conf / 100) * 25 + (p.kw ? 30 : 0) - Math.max(0, p.n - 4) * 6;
    pool.sort((a, b) => b.score - a.score);
    const product = pool.find((p) => p.kw);
    const brand = pool.filter((p) => p !== product && !p.maker && p.n <= 2 && p.h >= maxH * 0.6).sort((a, b) => b.h - a.h)[0];
    // no brand line read on the front: the maker's name leads, when there is one (Pran + Mango Juice)
    const maker = !brand && product && pool.find((p) => p.maker && !product.text.toLowerCase().includes(p.text.toLowerCase()));
    const pick = product && brand ? [brand, product].sort((a, b) => a.y - b.y) : product && maker ? [maker, product] : [product || pool[0]];
    return pool.slice(0, 7).map((p) => ({ text: p.text, score: Math.round(p.score), pick: pick.indexOf(p) + 1 }));
  }

  /** All the choices the pictures of a pack give, for the dokani to pick from. */
  function candidates(lines, opts = {}) {
    const all = lines || [];
    const sizes = new Map(), prices = new Map();
    all.forEach((l, i) => {
      const t = ascii(l.text), labelled = /net\s*w(eigh)?t|net\s*vol|net\s*qty/i.test(t) || /নিট|ওজন|পরিমাণ/.test(String(l.text));
      const found = sizesIn(t);
      for (const s of found) { const e = sizes.get(s) || { value: s, score: 0 }; e.score += (labelled ? 30 : 10) + (l.h || 0) / 10; sizes.set(s, e); }
      // "Net Volume 1" (the unit not read): the label says which kind; both units offered, lower
      const bare = !found.length && t.match(/net\s*(vol(?:ume)?|w(?:eigh)?t\.?|qty)\W{0,4}(\d+(?:[.,]\d+)?)\s*$/i);
      if (bare) { const n = Number(bare[2].replace(',', '.')), vol = /^vol/i.test(bare[1]); for (const s of (vol ? (n >= 50 ? [`${n} ml`, `${n} L`] : [`${n} L`, `${n} ml`]) : (n >= 50 ? [`${n} g`, `${n} kg`] : [`${n} kg`, `${n} g`]))) { const e = sizes.get(s) || { value: s, score: 0 }; e.score += s === (vol ? (n >= 50 ? `${n} ml` : `${n} L`) : (n >= 50 ? `${n} g` : `${n} kg`)) ? 8 : 4; sizes.set(s, e); } }
      const weak = l.conf != null && l.conf < 45; // a garbled reading ("…দাম ছারা ৭" from English print): never a price from it
      const ps = weak ? [] : pricesIn(t);
      if (!weak && !ps.length && LABEL.test(t) && all[i + 1] && !(all[i + 1].conf != null && all[i + 1].conf < 45)) for (const p of pricesIn('MRP ' + ascii(all[i + 1].text))) ps.push(p); // the price on the next line
      for (const p of ps) { const e = prices.get(p.paisa) || { value: p.paisa, score: 0 }; e.score += (p.labelled ? 40 : 15) - (p.misread ? 25 : 0) + (l.conf || 0) / 20; prices.set(p.paisa, e); }
    });
    const list = (m) => [...m.values()].sort((a, b) => b.score - a.score).slice(0, 5).map((e, i) => ({ value: e.value, score: Math.round(e.score), pick: i === 0 ? 1 : 0 }));
    return { en: nameChips(all, 'latin', opts.minLatin || 50, opts.makerLines), bn: nameChips(all, 'bn', opts.minBangla || 55), sizes: list(sizes), prices: list(prices) };
  }

  /** A category from words in either name ('' = no guess). lang 'bn' gives the Bangla label. */
  function guessCategory(nameEn, nameBn, lang, table) {
    const ws = words(`${nameEn || ''} ${nameBn || ''}`), joined = ws.join(' ');
    for (const c of table || CATEGORIES) if (c.words.some((w) => (w.includes(' ') ? joined.includes(w) : ws.includes(w)))) return lang === 'bn' ? c.bn : c.en;
    return '';
  }

  const eanOk = (d) => { // EAN-8 / UPC-A / EAN-13 / GTIN-14 check digit
    const n = d.split('').map(Number), last = n.pop();
    let s = 0; n.reverse().forEach((x, i) => { s += x * (i % 2 === 0 ? 3 : 1); });
    return (10 - (s % 10)) % 10 === last;
  };
  /** A barcode / QR value that is a plain product code ('' for a web link, text, or a misread EAN). */
  function productCode(value) {
    const v = ascii(String(value || '').trim());
    if (!v || v.length > 40 || /\s/.test(v) || /:\/\/|^www\.|@/i.test(v)) return '';
    if (/^\d+$/.test(v)) return [8, 12, 13, 14].includes(v.length) ? (eanOk(v) ? v : '') : (v.length >= 6 ? v : '');
    return /^[A-Za-z0-9-]{4,30}$/.test(v) && /\d/.test(v) ? v : '';
  }

  return { CATEGORIES, scriptOf, isJunk, readTsv, mergeLines, candidates, sizesIn, findSize, pricesIn, findMrp, guessCategory, productCode };
});
