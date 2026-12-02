// GENERATED from /shared/productmatch.js by scripts/sync-shared.js - edit the original.
/*
 * Telling packaged products apart by how they look (camera, no barcode).
 *
 * The picture network (offline/models/product-net.bin, run by the renderer) turns a camera picture
 * into 192 numbers, the "feature". This file is everything after that, in plain JavaScript:
 *
 *  - a LOOK is one remembered picture of a product: the feature, centred on the average of many
 *    products, scaled to length 1 and stored as 192 small whole numbers (256 letters of text).
 *    Looks stay in the shop's own database on the device. A look cannot be turned back into a picture.
 *  - two pictures of ONE product differ in known ways (light, angle, hand, distance). The "prior"
 *    that ships with the network measured that on many products; `white` stretches the directions
 *    that separate products and squeezes the ones that only change from photo to photo.
 *  - a new picture is compared with every product's looks. The answer is a short list, best first,
 *    and how far to trust it:
 *       'sure'   the first product is clearly ahead of the second (measured: right 99 times in 100)
 *       'choose' not clear: show the first three and let the person pick
 *       'none'   nothing in the shop looks like this
 *    The app always asks for one tap before a product goes on a bill.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FLProductMatch = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DIM = 192;
  const LOOK_CHARS = 256; // 192 bytes as base64
  const MAX_LOOKS = 12; // per product
  // Measured on photos of look-alike cartons held in a shop (docs/PRODUCT-CAMERA.md)
  const SURE_RATIO = 0.75; // best distance / second-best distance
  const SURE_DIST = 340;
  const SURE_ALONE = 260; // only one product has looks: no second to compare with
  const NONE_DIST = 440;

  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const REV = (() => { const r = new Int16Array(128).fill(-1); for (let i = 0; i < 64; i++) r[A.charCodeAt(i)] = i; return r; })();
  function toB64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 3) {
      const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
      s += A[n >> 18] + A[(n >> 12) & 63] + (i + 1 < bytes.length ? A[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? A[n & 63] : '=');
    }
    return s;
  }
  function fromB64(s) {
    const len = s.length, pad = s[len - 1] === '=' ? (s[len - 2] === '=' ? 2 : 1) : 0;
    const out = new Uint8Array((len / 4) * 3 - pad);
    for (let i = 0, o = 0; i < len; i += 4) {
      const n = (REV[s.charCodeAt(i)] << 18) | (REV[s.charCodeAt(i + 1)] << 12) | ((REV[s.charCodeAt(i + 2)] & 63) << 6) | (REV[s.charCodeAt(i + 3)] & 63);
      if (o < out.length) out[o++] = n >> 16;
      if (o < out.length) out[o++] = (n >> 8) & 255;
      if (o < out.length) out[o++] = n & 255;
    }
    return out;
  }

  /** A look is exactly 256 base64 letters (192 bytes). */
  const isLook = (s) => typeof s === 'string' && s.length === LOOK_CHARS && /^[A-Za-z0-9+/]+$/.test(s);
  /** A clean list of looks out of whatever is stored (JSON text or an array). */
  function parseLooks(v) {
    let a = v;
    if (typeof v === 'string') { try { a = JSON.parse(v); } catch (e) { a = []; } }
    return Array.isArray(a) ? a.filter(isLook).slice(0, MAX_LOOKS) : [];
  }

  function unit(v) {
    let n = 0;
    for (let i = 0; i < v.length; i++) n += v[i] * v[i];
    n = Math.sqrt(n) || 1;
    const o = new Float32Array(v.length);
    for (let i = 0; i < v.length; i++) o[i] = v[i] / n;
    return o;
  }
  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  const dist2 = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return s; };

  /** look -> centred vector, length 1 */
  function decode(look) {
    const b = fromB64(look), v = new Float32Array(DIM);
    for (let i = 0; i < DIM; i++) v[i] = b[i] > 127 ? b[i] - 256 : b[i];
    return unit(v);
  }
  /**
   * Remember one more look of a product. Returns the new list (the old one when the look adds nothing).
   * A full list gives up the look that is most like another one, so different sides are kept.
   */
  function addLook(looks, look) {
    const cur = parseLooks(looks);
    if (!isLook(look)) return cur;
    const vs = cur.map(decode), v = decode(look);
    if (vs.some((x) => dot(x, v) > 0.985)) return cur; // the same picture again
    cur.push(look); vs.push(v);
    if (cur.length > MAX_LOOKS) {
      let drop = 0, worst = -Infinity;
      for (let i = 0; i < vs.length; i++) {
        let m = -Infinity;
        for (let j = 0; j < vs.length; j++) if (j !== i) m = Math.max(m, dot(vs[i], vs[j]));
        if (m > worst) { worst = m; drop = i; }
      }
      cur.splice(drop, 1);
    }
    return cur;
  }

  /**
   * The matcher for one network. prior = { mean: Float32Array(192), white: Float32Array(192 * 192) }
   * (both come out of product-net.bin).
   */
  function create(prior) {
    if (!prior || !prior.mean || !prior.white || prior.mean.length !== DIM || prior.white.length !== DIM * DIM) throw new Error('product prior missing');
    const mean = prior.mean, white = prior.white;

    /** feature (192 numbers from the network) -> centred, length 1 */
    function centre(feature) {
      if (!feature || feature.length !== DIM) throw new Error('bad feature');
      const c = new Float32Array(DIM);
      for (let i = 0; i < DIM; i++) c[i] = feature[i] - mean[i];
      return unit(c);
    }
    /** feature -> look (text to store) */
    function encode(feature) {
      const u = centre(feature);
      let m = 0;
      for (let i = 0; i < DIM; i++) m = Math.max(m, Math.abs(u[i]));
      const b = new Uint8Array(DIM), k = 127 / (m || 1);
      for (let i = 0; i < DIM; i++) b[i] = Math.max(-127, Math.min(127, Math.round(u[i] * k))) & 255;
      return toB64(b);
    }
    /** centred vector -> the space distances are measured in */
    function whiten(u) {
      const z = new Float32Array(DIM);
      for (let r = 0, o = 0; r < DIM; r++) { let s = 0; for (let c = 0; c < DIM; c++, o++) s += white[o] * u[c]; z[r] = s; }
      return z;
    }
    const zOf = (x) => whiten(typeof x === 'string' ? decode(x) : centre(x));

    /** How alike two pictures are, 1 = the same (features or looks). Used to see that the camera is held still. */
    function alike(a, b) {
      return dot(typeof a === 'string' ? decode(a) : centre(a), typeof b === 'string' ? decode(b) : centre(b));
    }

    /**
     * The products of one shop, ready to be asked. products = [{ id, looks: [look, …] }]
     * Products without looks are left out.
     */
    function index(products) {
      const items = [];
      for (const p of products || []) {
        const looks = parseLooks(p.looks);
        if (!looks.length) continue;
        const zs = looks.map(zOf), proto = new Float32Array(DIM);
        for (const z of zs) for (let i = 0; i < DIM; i++) proto[i] += z[i] / zs.length;
        items.push({ id: p.id, zs, proto });
      }
      /** feature (or look) -> { decision, list: [{ id, d }] best first (up to `top`), ratio } */
      function match(x, top) {
        if (!items.length) return { decision: 'none', list: [], ratio: 1, empty: true };
        const z = zOf(x);
        const list = items.map((it) => {
          let near = Infinity;
          for (const l of it.zs) { const d = dist2(z, l); if (d < near) near = d; }
          return { id: it.id, d: 0.5 * (dist2(z, it.proto) + near) }; // half "the product on average", half "its closest look"
        }).sort((a, b) => a.d - b.d);
        const d1 = list[0].d, d2 = list.length > 1 ? list[1].d : Infinity, ratio = d2 === Infinity ? 0 : d1 / d2;
        let decision = 'choose';
        if (d1 > NONE_DIST) decision = 'none';
        else if (list.length === 1 ? d1 <= SURE_ALONE : (ratio <= SURE_RATIO && d1 <= SURE_DIST)) decision = 'sure';
        return { decision, list: list.slice(0, top || 3), ratio };
      }
      return { match, size: items.length };
    }

    return { centre, encode, decode, alike, index, addLook };
  }

  /** The average of a few features of the same thing (a steadier picture than any one of them). */
  function average(features) {
    const o = new Float32Array(DIM);
    for (const f of features) for (let i = 0; i < DIM; i++) o[i] += f[i] / features.length;
    return o;
  }

  return { DIM, MAX_LOOKS, SURE_RATIO, SURE_DIST, NONE_DIST, create, isLook, parseLooks, decode, addLook, average, toB64, fromB64 };
});
