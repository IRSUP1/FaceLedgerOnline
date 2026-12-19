#!/usr/bin/env node
'use strict';
// b120: no drawn faces. Fails if any SVG — in the renderer's source or in the built app — has two eye dots
// ("h.01" / "v.1" style dots) together with a mouth curve under them. Nothing is allow-listed.
// node test/halal-icons.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SRC = path.join(ROOT, 'desktop', 'src', 'renderer');
const DIST = path.join(__dirname, '..', 'dist');

/** the SVG pieces of a text: each <svg>…</svg>, and each string that holds <path…> (icons kept without the wrapper) */
function svgChunks(text) {
  const out = [];
  for (const m of text.matchAll(/<svg\b[\s\S]*?<\/svg>/g)) out.push(m[0]);
  for (const m of text.matchAll(/(['"`])((?:(?!\1)[^\\\n]|\\.){0,4000}?<(?:path|circle)\b(?:(?!\1)[^\\\n]|\\.){0,4000}?)\1/g)) if (!/<svg\b/.test(m[2])) out.push(m[2]);
  return out;
}
const num = (s) => parseFloat(s);
/** two eye dots + a mouth curve under them */
function faceLike(svg) {
  const paths = [...svg.matchAll(/\bd=\\?["']([^"'\\]+)/g)].map((m) => m[1]);
  const dots = [];
  for (const d of paths) {
    const m = d.match(/^M\s*(-?[\d.]+)[\s,]+(-?[\d.]+)\s*[hv]\s*0?\.0?1\s*$/i);
    if (m) dots.push({ x: num(m[1]), y: num(m[2]) });
  }
  for (const m of svg.matchAll(/<circle\b[^>]*>/g)) { const r = (m[0].match(/\br=\\?["']?([\d.]+)/) || [])[1]; const cx = (m[0].match(/\bcx=\\?["']?([\d.]+)/) || [])[1], cy = (m[0].match(/\bcy=\\?["']?([\d.]+)/) || [])[1]; if (r && num(r) <= 0.8 && cx && cy) dots.push({ x: num(cx), y: num(cy) }); }
  if (dots.length < 2) return false;
  // two dots side by side (the eyes)
  let eyes = null;
  for (let i = 0; i < dots.length; i++) for (let j = i + 1; j < dots.length; j++) if (Math.abs(dots[i].y - dots[j].y) < 1.5 && Math.abs(dots[i].x - dots[j].x) >= 2.5 && Math.abs(dots[i].x - dots[j].x) <= 12) eyes = [dots[i], dots[j]];
  if (!eyes) return false;
  const ey = Math.max(eyes[0].y, eyes[1].y), x0 = Math.min(eyes[0].x, eyes[1].x) - 3, x1 = Math.max(eyes[0].x, eyes[1].x) + 3;
  // a mouth: a short curve that starts under the eyes, between them
  return paths.some((d) => { const m = d.match(/^M\s*(-?[\d.]+)[\s,]+(-?[\d.]+)/); return m && /[sScCqQaA]/.test(d) && num(m[2]) > ey + 1 && num(m[2]) < ey + 9 && num(m[1]) >= x0 && num(m[1]) <= x1 && d.length < 90; });
}

test('the face finder works (a drawn smiley is caught; a cash note and a person icon are not)', () => {
  assert.equal(faceLike('<svg><path d="M8 14s1.500 2 4 2 4-2 4-2"/><path d="M9 9h.01"/><path d="M15 9h.01"/></svg>'), true);
  assert.equal(faceLike('<svg><path d="M9 10v.1"/><path d="M15 10v.1"/><path d="M9 14.500c.8.9 1.800 1.300 3 1.300s2.200-.4 3-1.300"/></svg>'), true);
  assert.equal(faceLike('<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01"/><path d="M18 12h.01"/>'), false);
  assert.equal(faceLike('<svg><circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.6-4 3.6-6 7.5-6s6.9 2 7.5 6"/></svg>'), false);
});

test('no drawn face in the renderer source', () => {
  const bad = [];
  for (const f of fs.readdirSync(SRC).filter((x) => x.endsWith('.js') || x.endsWith('.html'))) {
    const text = fs.readFileSync(path.join(SRC, f), 'utf8');
    for (const c of svgChunks(text)) if (faceLike(c)) bad.push(`${f}: ${c.slice(0, 120)}`);
  }
  assert.deepEqual(bad, []);
});

test('no drawn face in the built app', (t) => {
  const files = fs.existsSync(DIST) ? fs.readdirSync(DIST).filter((f) => f.endsWith('.htm')) : [];
  if (!files.length) return t.skip('not built yet (node build.js)');
  const bad = [];
  for (const f of files) { const text = fs.readFileSync(path.join(DIST, f), 'utf8'); for (const c of svgChunks(text)) if (faceLike(c)) bad.push(`${f}: ${c.slice(0, 120)}`); }
  assert.deepEqual(bad, []);
});
