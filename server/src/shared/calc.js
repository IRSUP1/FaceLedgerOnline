// GENERATED from /shared/calc.js by scripts/sync-shared.js - edit the original.
/*
 * b083: the হিসাব line of a voice note — a small, safe calculator (no eval).
 * Accepts Bangla and English digits, "১,৫০০" grouping, a decimal point, + − × ÷ ( ), and "x" / "X" / "*"
 * for × and "/" for ÷; ৳ and spaces are ignored. Returns taka as a number, or null when the line does not
 * add up ("হিসাব হয়নি"). UMD: require() in Node, window.FLCalc in the page.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FLCalc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const BN = '০১২৩৪৫৬৭৮৯';

  function tokens(src) {
    const s = String(src == null ? '' : src).replace(/[০-৯]/g, (d) => String(BN.indexOf(d))).replace(/[৳\s]/g, '').replace(/টাকা|tk\.?/gi, '');
    if (!s) return null;
    const out = [];
    for (let i = 0; i < s.length;) {
      const ch = s[i];
      if (/[0-9.]/.test(ch)) {
        let j = i, num = '';
        while (j < s.length && /[0-9.,]/.test(s[j])) { if (s[j] !== ',') num += s[j]; j++; }
        if (!/^(\d+\.?\d*|\.\d+)$/.test(num)) return null;
        out.push({ n: Number(num) }); i = j; continue;
      }
      const op = { '+': '+', '-': '-', '−': '-', '–': '-', '*': '*', 'x': '*', 'X': '*', '×': '*', '/': '/', '÷': '/', '(': '(', ')': ')' }[ch];
      if (!op) return null;
      out.push({ o: op }); i++;
    }
    return out;
  }

  /** "১৫০০×২ + ২২০০ + ১৪০×৫" → 5900; null when it is not a sum. */
  function evaluate(src) {
    const tk = tokens(src);
    if (!tk || !tk.length) return null;
    let i = 0;
    const peek = () => tk[i];
    function expr() {
      let v = term(); if (v === null) return null;
      while (peek() && (peek().o === '+' || peek().o === '-')) { const o = tk[i++].o; const r = term(); if (r === null) return null; v = o === '+' ? v + r : v - r; }
      return v;
    }
    function term() {
      let v = factor(); if (v === null) return null;
      while (peek() && (peek().o === '*' || peek().o === '/')) { const o = tk[i++].o; const r = factor(); if (r === null) return null; if (o === '/' && r === 0) return null; v = o === '*' ? v * r : v / r; }
      return v;
    }
    function factor() {
      const t = tk[i++];
      if (!t) return null;
      if (t.o === '-') { const v = factor(); return v === null ? null : -v; }
      if (t.o === '+') return factor();
      if (t.o === '(') { const v = expr(); if (!peek() || peek().o !== ')') return null; i++; return v; }
      return 'n' in t ? t.n : null;
    }
    const v = expr();
    if (v === null || i !== tk.length || !isFinite(v) || Math.abs(v) > 1e9) return null;
    return Math.round(v * 100) / 100;
  }

  return { evaluate };
});
