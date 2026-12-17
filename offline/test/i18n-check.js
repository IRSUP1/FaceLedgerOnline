#!/usr/bin/env node
/* Bangla completeness check (run by build.js: the build fails on any problem).
 *  1. every English text key has a Bangla text, and the Bangla text is Bangla (not English left in)
 *  2. every t('key') the app asks for exists
 *  3. no user-facing English written straight into the app's code (outside the dictionaries)
 *  4. every message the records engine can show has a Bangla version (I18N.errBn / errBnPat)
 *  5. the Bangla uses the glossary's words (docs/glossary-bn.json), not the ones to avoid
 *   node test/i18n-check.js
 */
'use strict';
const fs = require('fs'), path = require('path');
const acorn = require('acorn');
const ROOT = path.join(__dirname, '..', '..');
const R = (p) => path.join(ROOT, p);
const problems = [];
const bad = (m) => problems.push(m);

// ---- the dictionaries ----
global.window = {}; global.document = { documentElement: {} };
global.FLMoney = { asciiToBnDigits: (s) => String(s).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d]) };
delete require.cache[R('desktop/src/renderer/i18n.js')];
require(R('desktop/src/renderer/i18n.js'));
const I = global.window.I18N; const { en, bn } = I.dict;
const NOT_WORDS = new Set(['app_name', 'waiting_ready_ico', 'update_from_to', 'qr_h']); // (qr_h: "Bangla QR" is the national QR standard's own name) // brand, emoji, build numbers
const bnLetters = /[ঀ-৿]/;
for (const k of Object.keys(en)) {
  if (!(k in bn)) { bad(`no Bangla for "${k}": ${JSON.stringify(en[k])}`); continue; }
  const v = bn[k];
  // (words shops use as they are: SMS, PIN, WhatsApp, CSV …)
  const rest = typeof v === 'string' ? v.replace(/\{\w+\}/g, '').replace(/\b(SMS|PIN|WhatsApp|CSV|JSON|PDF|QR|IP|Wi-Fi|FaceLedger|Google Firebase|Google|bKash|MRP)\b/g, '') : '';
  if (typeof v === 'string' && !NOT_WORDS.has(k) && /[A-Za-z]{2,}/.test(rest) && !bnLetters.test(v)) bad(`Bangla text of "${k}" is English: ${JSON.stringify(v)}`);
}
for (const k of Object.keys(bn)) if (!(k in en)) bad(`Bangla key "${k}" has no English`);

// ---- 5. glossary ----
const G = JSON.parse(fs.readFileSync(R('docs/glossary-bn.json'), 'utf8'));
for (const term of G.terms) for (const w of term.avoid || []) {
  // (the screens' texts and the engine's Bangla messages alike)
  for (const [k, v] of [...Object.entries(bn), ...Object.entries(I.errBn).map(([e, b]) => ['errBn: ' + e.slice(0, 40), b])]) {
    if (typeof v !== 'string' || (term.except || []).includes(k)) continue;
    let text = w === 'নগদ' ? v.replace(/নগদ বিক্রি/g, '') : v; // "নগদ বিক্রি" (cash sale) is the one place নগদ means cash
    text = text.replace(/বিক্রেতা/g, ''); // seller, not customer
    if (text.includes(w)) bad(`"${k}" uses "${w}" — the glossary says "${term.bn}" (${term.en}): ${v}`);
  }
}

// ---- parse helpers ----
const parse = (file) => { const src = fs.readFileSync(file, 'utf8'); return { src, ast: acorn.parse(src, { ecmaVersion: 2022, sourceType: /^(import|export) /m.test(src) ? 'module' : 'script', locations: true, allowHashBang: true }) }; };
function walk(n, f, parents = []) {
  if (!n || typeof n.type !== 'string') return;
  f(n, parents);
  for (const k in n) { if (k === 'loc') continue; const v = n[k]; if (Array.isArray(v)) v.forEach((c) => walk(c, f, parents.concat(n))); else if (v && typeof v.type === 'string') walk(v, f, parents.concat(n)); }
}
const calleeName = (c) => (c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' && !c.computed ? (c.object.type === 'Identifier' ? c.object.name : c.object.type === 'MemberExpression' ? '?' : '') + '.' + c.property.name : '');

// ---- 2 + 3. the page's code ----
const PAGE = ['app.js', 'vision.js', 'receipt.js', 'packreader.js', 'producteye.js'].map((f) => R('desktop/src/renderer/' + f));
// English that is fine: brand and product names, font lists, stored note markers, diagnostics the owner copies for support
const OK_TEXT = [/^Face ?Ledger$/, /Noto Sans Bengali|Segoe UI|system-ui/, /^Opening due$/, /^Adjustment$/, /^TP-Link Tapo$/, /^Phone: IP Webcam app$/, /^English$/];
const looksEnglish = (s) => {
  const t = s.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]*>/g, ' ').replace(/&\w+;/g, ' ').replace(/\s+/g, ' ').trim();
  if (!/[A-Za-z]/.test(t) || OK_TEXT.some((r) => r.test(t))) return '';
  return /\b[A-Z][a-z]+(\s+[a-zA-Z']+)+/.test(t) || (/\b[a-z]+\s+[a-z]+\s+[a-z]+\b/.test(t) && /[.!?…]$/.test(t)) ? t : '';
};
const SKIP_CALLS = /^(t|tErr|console\.\w+|\?\.warn|\w*\.(warn|error|log|setItem|getItem|removeItem|matches|closest|addEventListener|removeEventListener|postMessage|querySelector|querySelectorAll|getElementById|setAttribute|getAttribute|createElement|call|invoke|font|fillText|measureText|includes|startsWith|endsWith|test|match|replace|split|indexOf)|\$|\$\$|Error|TypeError|RegExp|require|fetch|err)$/;
for (const file of PAGE) {
  const { ast, src } = parse(file);
  // one shared formatter (i18n.js): dates, times and numbers never through the browser's own locale formatting
  src.split('\n').forEach((l, i) => { if (/\.toLocale(Date|Time)?String\(/.test(l)) bad(`${path.basename(file)}:${i + 1} formats with toLocale…String (use I18N.fmtDate / fmtTime / fmtNum)`); });
  walk(ast, (n, parents) => {
    if (n.type === 'CallExpression' && calleeName(n.callee) === 't' && n.arguments[0] && n.arguments[0].type === 'Literal' && typeof n.arguments[0].value === 'string') {
      const k = n.arguments[0].value;
      if (!(k in en)) bad(`${path.basename(file)}:${n.loc.start.line} asks for t('${k}'), which is not in the dictionary`);
    }
    if (!((n.type === 'Literal' && typeof n.value === 'string') || n.type === 'TemplateElement')) return;
    const p = parents[parents.length - 1];
    if (p && p.type === 'Property' && p.key === n) return;
    if (parents.some((x) => x.type === 'ThrowStatement')) return;
    const holder = n.type === 'TemplateElement' ? parents[parents.length - 2] : p;
    if (holder && (holder.type === 'CallExpression' || holder.type === 'NewExpression') && SKIP_CALLS.test(calleeName(holder.callee))) return;
    // compared against, not shown: x === 'Some text'
    if (p && p.type === 'BinaryExpression' && /^[!=]==?$/.test(p.operator)) return;
    const txt = looksEnglish(n.type === 'Literal' ? n.value : n.value.cooked || '');
    if (txt) bad(`${path.basename(file)}:${n.loc.start.line} English written into the code (put it in i18n.js): ${txt.slice(0, 100)}`);
  });
}

// ---- 4. the records engine's messages ----
const INTERNAL = new Set(['slow', 'bad_url', 'not_native', 'scan_unavailable', 'rec_not_supported', 'x', 'no_engine',
  'licenceOnly cannot be combined with the offline key licence', 'licenceOnly needs serverUrl and licencePublicKey in the app config', 'licence-only mode needs the licence public key built into the app']);
const ENGINE = fs.readdirSync(R('desktop/src/main')).filter((f) => f.endsWith('.js')).map((f) => R('desktop/src/main/' + f)).concat(fs.readdirSync(R('offline/src')).filter((f) => f.endsWith('.js')).map((f) => R('offline/src/' + f)));
const hasBn = (m) => I.errBn[m] || I.errBnPat.some(([re]) => re.test(m));
for (const file of ENGINE) {
  const { ast } = parse(file);
  walk(ast, (n) => {
    if ((n.type !== 'CallExpression' && n.type !== 'NewExpression') || !n.arguments[0]) return;
    const nm = calleeName(n.callee); if (nm !== 'err' && nm !== 'Error') return;
    const a = n.arguments[0]; let m = null;
    if (a.type === 'Literal' && typeof a.value === 'string') m = a.value;
    else if (a.type === 'TemplateLiteral') m = a.quasis.map((q) => q.value.cooked).join('1');
    else if (a.type === 'BinaryExpression' && a.left.type === 'Literal') m = a.left.value + 'x';
    if (m == null || INTERNAL.has(m) || /^[a-z_]+$/.test(m) || bnLetters.test(m)) return;
    if (!hasBn(m)) bad(`${path.basename(file)}:${n.loc.start.line} message with no Bangla (add it to errBn in i18n.js): ${m}`);
  });
}

if (problems.length) {
  console.error(`Bangla check: ${problems.length} problem(s)\n  - ` + problems.join('\n  - '));
  if (require.main === module) process.exit(1);
  throw new Error('Bangla check failed');
}
console.log(`Bangla check passed: ${Object.keys(en).length} texts in both languages, ${Object.keys(I.errBn).length} engine messages, ${G.terms.length} glossary terms`);
