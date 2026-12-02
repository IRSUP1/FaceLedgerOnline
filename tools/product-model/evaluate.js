#!/usr/bin/env node
/*
 * How good is the product camera? Runs the app's own matcher (shared/productmatch.js) on features of real
 * photos:   node evaluate.js feat.f32 meta.json [net.bin]
 * feat.f32 = N × 192 floats, meta.json = { cls: [product of each photo], split: ['train' | other] }.
 * A pretend shop teaches K photos of each of C products, then every other photo of them is asked.
 */
'use strict';
const fs = require('fs'), path = require('path');
const PM = require('../../shared/productmatch.js');
const { readNet } = require('./readnet.js');
const [featFile, metaFile, netFile = path.join(__dirname, '../../offline/models/product-net.bin')] = process.argv.slice(2);
const net = readNet(fs.readFileSync(netFile)), m = PM.create({ mean: net.tensors['prior.mean'], white: net.tensors['prior.white'] });
const buf = fs.readFileSync(featFile), F = new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4), meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
const N = meta.cls.length, f = (i) => F.subarray(i * 192, i * 192 + 192), classes = [...new Set(meta.cls)].sort();
let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function run(C, K, trials) {
  let n = 0, top1 = 0, top3 = 0, sure = 0, sureRight = 0, unk = 0, unkSure = 0, unkNone = 0;
  for (let t = 0; t < trials; t++) {
    const order = shuffle(classes), shop = order.slice(0, C), others = new Set(order.slice(C));
    const products = shop.map((c) => {
      const tr = shuffle([...Array(N).keys()].filter((i) => meta.cls[i] === c && meta.split[i] === 'train')).slice(0, K);
      return { id: c, looks: tr.map((i) => m.encode(f(i))) };
    });
    const ix = m.index(products);
    for (let i = 0; i < N; i++) {
      if (meta.split[i] === 'train') continue;
      const r = ix.match(f(i), 3);
      if (others.has(meta.cls[i])) { unk++; if (r.decision === 'sure') unkSure++; if (r.decision === 'none') unkNone++; continue; }
      n++; const ok = r.list[0].id === meta.cls[i];
      if (ok) top1++; if (r.list.some((x) => x.id === meta.cls[i])) top3++;
      if (r.decision === 'sure') { sure++; if (ok) sureRight++; }
    }
  }
  const pc = (a, b) => (b ? (100 * a / b).toFixed(1) : '-') + '%';
  console.log(`${String(C).padStart(2)} products × ${K} looks: first guess right ${pc(top1, n)}, in the first three ${pc(top3, n)}; says "sure" ${pc(sure, n)} of the time and is then right ${pc(sureRight, sure)}` + (unk ? `; a product it was never shown: "sure" ${pc(unkSure, unk)}, "not known" ${pc(unkNone, unk)}` : ''));
}
for (const [C, K] of [[5, 3], [15, 1], [15, 3], [15, 5], [15, 8], [31, 5]]) run(Math.min(C, classes.length), K, 20);
