// GENERATED from /shared/backup-crypto.js by scripts/sync-shared.js - edit the original.
/*
 * backup-crypto — encrypted backups (FaceLedger ক্লাউড, b071).
 *
 * Everything is encrypted on the phone with AES-256-GCM before it leaves it. The key is derived from the
 * owner's backup password with PBKDF2-SHA256 (600,000 rounds, random 16-byte salt), so nobody who gets the
 * data — Google / Firebase included — can read it without that password, which never leaves the phone.
 *
 * Online backup (sealChunks / openChunks): gzip → chunks of ≤ 899,984 bytes, each sealed with its own random
 * 12-byte IV and AAD = "uid|backupId|index" (a chunk cannot be moved to another backup, account or place);
 * sha256 (hex) over all ciphertext chunks in order, checked before anything is opened.
 *
 * Single file (encrypt / decrypt): "FLBK" | version (1 byte) | header length (4 bytes, big-endian) | header
 * JSON | ciphertext; the header (salt, rounds, iv, when, which shop) is bound to the ciphertext as GCM AAD.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BackupCrypto = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const subtle = () => globalThis.crypto.subtle;
  const rand = (n) => { const a = new Uint8Array(n); globalThis.crypto.getRandomValues(a); return a; };
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const enc = new TextEncoder(), dec = new TextDecoder();
  const MAGIC = [0x46, 0x4c, 0x42, 0x4b]; // FLBK
  const ITER = 600000;

  /** password + salt -> the raw 32-byte key (kept on this phone so nightly backups need no typing). */
  async function deriveRaw(password, salt, iter = ITER) {
    const base = await subtle().importKey('raw', enc.encode(String(password).normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await subtle().deriveBits({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, 256));
  }
  /** A new key for this phone: { salt, iter, key } (all base64 / numbers). */
  async function newKey(password) {
    const salt = rand(16);
    return { salt: b64(salt), iter: ITER, key: b64(await deriveRaw(password, salt, ITER)) };
  }
  async function encrypt(bytes, k, meta = {}) {
    const iv = rand(12);
    const header = enc.encode(JSON.stringify({ kdf: 'PBKDF2-SHA256', iter: k.iter, salt: k.salt, iv: b64(iv), alg: 'AES-256-GCM', ...meta }));
    const key = await subtle().importKey('raw', unb64(k.key), { name: 'AES-GCM' }, false, ['encrypt']);
    const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: header }, key, bytes));
    const out = new Uint8Array(9 + header.length + ct.length);
    out.set(MAGIC, 0); out[4] = 1;
    new DataView(out.buffer).setUint32(5, header.length);
    out.set(header, 9); out.set(ct, 9 + header.length);
    return out;
  }
  function readHeader(file) {
    if (!(file && file.length > 9) || MAGIC.some((b, i) => file[i] !== b) || file[4] !== 1) throw Object.assign(new Error('not a FaceLedger backup'), { code: 'bad_file' });
    const n = new DataView(file.buffer, file.byteOffset).getUint32(5);
    if (9 + n > file.length) throw Object.assign(new Error('not a FaceLedger backup'), { code: 'bad_file' });
    const raw = file.subarray(9, 9 + n);
    return { header: JSON.parse(dec.decode(raw)), raw, body: file.subarray(9 + n) };
  }
  /** Opens a backup with the password it was made with. Throws code 'bad_password' when it does not fit. */
  async function decrypt(file, password) {
    const { header, raw, body } = readHeader(file);
    const keyRaw = await deriveRaw(password, unb64(header.salt), Number(header.iter) || ITER);
    const key = await subtle().importKey('raw', keyRaw, { name: 'AES-GCM' }, false, ['decrypt']);
    try {
      return { bytes: new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: unb64(header.iv), additionalData: raw }, key, body)), header };
    } catch (e) { throw Object.assign(new Error('wrong password'), { code: 'bad_password' }); }
  }
  // ---------- online backup: chunks ----------
  const CHUNK = 900000 - 16; // plaintext per chunk: + the 16-byte GCM tag = at most 900,000 bytes stored
  const hex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('');
  async function sha256hex(u8) { return hex(new Uint8Array(await subtle().digest('SHA-256', u8))); }
  async function pipe(u8, stream) { const r = new Response(new Blob([u8]).stream().pipeThrough(stream)); return new Uint8Array(await r.arrayBuffer()); }
  const gzip = (u8) => pipe(u8, new CompressionStream('gzip'));
  const gunzip = (u8) => pipe(u8, new DecompressionStream('gzip'));
  const aad = (uid, backupId, i) => enc.encode(`${uid}|${backupId}|${i}`);
  /** sha256 over the ciphertext chunks, in order */
  async function partsHash(parts) {
    const n = parts.reduce((a, p) => a + p.length, 0), all = new Uint8Array(n);
    let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
    return sha256hex(all);
  }
  /**
   * plain bytes + k ({ salt, iter, key } from newKey) → { parts: [{ data, iv }] (Uint8Array), sha256, bytes, salt, iter }
   * bytes = the gzip size (what is stored, before the tags).
   */
  async function sealChunks(plain, k, { uid, backupId }) {
    const z = await gzip(plain);
    const key = await subtle().importKey('raw', unb64(k.key), { name: 'AES-GCM' }, false, ['encrypt']);
    const parts = [];
    for (let i = 0, off = 0; off < z.length || i === 0; i++, off += CHUNK) {
      const iv = rand(12);
      const data = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: aad(uid, backupId, i) }, key, z.subarray(off, off + CHUNK)));
      parts.push({ data, iv });
    }
    return { parts, sha256: await partsHash(parts.map((p) => p.data)), bytes: z.length, salt: k.salt, iter: k.iter };
  }
  /**
   * Opens an online backup. Throws code 'damaged' (the chunks are not what was stored: missing, changed, moved)
   * or 'bad_password' (the stored chunks are intact but the password does not open them).
   * key: { password } or { raw } (32 bytes).
   */
  async function openChunks({ parts, sha256, salt, iter, uid, backupId }, key) {
    if (!Array.isArray(parts) || !parts.length) throw Object.assign(new Error('damaged'), { code: 'damaged' });
    if ((await partsHash(parts.map((p) => p.data))) !== sha256) throw Object.assign(new Error('damaged'), { code: 'damaged' });
    const raw = key.raw || await deriveRaw(key.password, unb64(salt), Number(iter) || ITER);
    const k = await subtle().importKey('raw', raw, { name: 'AES-GCM' }, false, ['decrypt']);
    const out = [];
    for (let i = 0; i < parts.length; i++) {
      try { out.push(new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: parts[i].iv, additionalData: aad(uid, backupId, i) }, k, parts[i].data))); }
      catch (e) {
        if (i > 0) throw Object.assign(new Error('damaged'), { code: 'damaged' });
        // chunk 0 does not open: a wrong password — unless it opens at another place (chunks moved around)
        for (let j = 1; j < parts.length; j++) {
          try { await subtle().decrypt({ name: 'AES-GCM', iv: parts[0].iv, additionalData: aad(uid, backupId, j) }, k, parts[0].data); throw Object.assign(new Error('damaged'), { code: 'damaged' }); }
          catch (e2) { if (e2.code === 'damaged') throw e2; }
        }
        throw Object.assign(new Error('wrong password'), { code: 'bad_password' });
      }
    }
    const n = out.reduce((a, p) => a + p.length, 0), z = new Uint8Array(n);
    let o = 0; for (const p of out) { z.set(p, o); o += p.length; }
    try { return await gunzip(z); } catch (e) { throw Object.assign(new Error('damaged'), { code: 'damaged' }); }
  }
  /** the same key again from a password and a stored salt (restoring, then backing up with it) */
  async function keyFrom(password, salt, iter) { return { salt, iter: Number(iter) || ITER, key: b64(await deriveRaw(password, unb64(salt), Number(iter) || ITER)) }; }
  return { ITER, CHUNK, newKey, keyFrom, deriveRaw, encrypt, decrypt, readHeader, b64, unb64, sha256hex, sealChunks, openChunks };
});
