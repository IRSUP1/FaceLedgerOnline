// GENERATED from /shared/backup-crypto.js by scripts/sync-shared.js - edit the original.
/*
 * backup-crypto — the encrypted backup file sent to the owner's own Google Drive.
 *
 * The database is encrypted on the phone with AES-256-GCM before it leaves it. The key is derived from
 * the owner's account password with PBKDF2-SHA256 (600,000 rounds, random 16-byte salt per phone), so
 * neither Google nor anyone else who gets the file can read it without that password.
 *
 * File: "FLBK" | version (1 byte) | header length (4 bytes, big-endian) | header JSON | ciphertext.
 * The header (salt, rounds, iv, when, which shop) is not secret but is bound to the ciphertext as
 * GCM additional data, so it cannot be changed without the file failing to open.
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
  return { ITER, newKey, deriveRaw, encrypt, decrypt, readHeader, b64, unb64 };
});
