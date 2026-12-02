'use strict';
/** Reads product-net.bin (see export_vit.py): { header, tensors: { name: Float32Array | Int8Array } }. */
function readNet(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), n = dv.getUint32(0, true);
  const header = JSON.parse(Buffer.from(u8.subarray(4, 4 + n)).toString('utf8')), base = 4 + n, tensors = {};
  for (const e of header.tensors) {
    const raw = Uint8Array.prototype.slice.call(u8, base + e.offset, base + e.offset + e.bytes); // a copy: aligned
    tensors[e.name] = e.type === 'i8' ? new Int8Array(raw.buffer) : new Float32Array(raw.buffer);
  }
  return { header, tensors };
}
module.exports = { readNet };
