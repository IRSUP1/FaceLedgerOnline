'use strict';
// The product camera: the matcher (shared/productmatch.js) on features of real photos, the network file,
// and how looks are stored with products.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('node:crypto');
const { LocalDB } = require('../src/main/db');
const { createBackend } = require('../src/main/backend');
const { startMockServer } = require('../../offline/test/mock-licence-server');
const PM = require('../src/shared/productmatch');
const { readNet } = require('../../tools/product-model/readnet');

const NET = path.join(__dirname, '..', '..', 'offline', 'models', 'product-net.bin');
const net = readNet(fs.readFileSync(NET));
const m = PM.create({ mean: net.tensors['prior.mean'], white: net.tensors['prior.white'] });
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'product-features.json'), 'utf8'));
const feat = (b64) => { const b = Buffer.from(b64, 'base64'), f = new Float32Array(192); for (let i = 0; i < 192; i++) f[i] = b.readInt16LE(i * 2) / 500; return f; };

test('the network file is whole: every layer, the prior and the self-test', () => {
  const h = net.header;
  assert.equal(h.dim, 192); assert.equal(h.depth, 12); assert.equal(h.size, 224);
  assert.equal(h.selftest.length, 192);
  assert.ok(fs.statSync(NET).size < 7e6, 'small enough to travel inside the app');
  for (let b = 0; b < 12; b++) for (const k of ['attn.qkv.weight', 'attn.proj.weight', 'mlp.fc1.weight', 'mlp.fc2.weight']) {
    assert.ok(net.tensors[`b${b}.${k}`] instanceof Int8Array, `b${b}.${k}`);
    assert.ok(net.tensors[`b${b}.${k}.scale`] instanceof Float32Array);
  }
  assert.equal(net.tensors['prior.white'].length, 192 * 192);
  assert.ok(net.tensors['prior.white'].every(Number.isFinite));
});

test('a look is 256 letters, survives storing, and cannot be confused with other text', () => {
  const f = feat(fx.products[0].teach[0]), look = m.encode(f);
  assert.equal(look.length, 256);
  assert.ok(PM.isLook(look));
  assert.ok(m.alike(look, f) > 0.999, 'the stored look is the same picture');
  assert.equal(m.encode(f), look, 'the same picture gives the same look');
  for (const bad of ['', 'x', look.slice(1), look + 'A', look.slice(0, 255) + '!', null, 5, {}]) assert.equal(PM.isLook(bad), false);
  assert.deepEqual(PM.parseLooks(JSON.stringify([look, 'junk', 7])), [look]);
  assert.deepEqual(PM.parseLooks('not json'), []);
  assert.deepEqual(PM.fromB64(PM.toB64(Uint8Array.from([1, 2, 3, 254, 255]))), Uint8Array.from([1, 2, 3, 254, 255]));
});

test('real photos of look-alike cartons: the right product is first, or in the first three', () => {
  for (const K of [1, 3, 5]) {
    const ix = m.index(fx.products.map((p) => ({ id: p.id, looks: p.teach.slice(0, K).map((b) => m.encode(feat(b))) })));
    let n = 0, top1 = 0, top3 = 0, sure = 0, sureRight = 0;
    for (const p of fx.products) for (const b of p.ask) {
      const r = ix.match(feat(b), 3);
      n++; if (r.list[0].id === p.id) top1++; if (r.list.some((x) => x.id === p.id)) top3++;
      if (r.decision === 'sure') { sure++; if (r.list[0].id === p.id) sureRight++; }
      assert.ok(r.list.length === 3 && r.list[0].d <= r.list[1].d && r.list[1].d <= r.list[2].d);
    }
    const need = { 1: [0.7, 0.9], 3: [0.82, 0.95], 5: [0.85, 0.96] }[K];
    assert.ok(top1 / n >= need[0], `${K} looks: first guess right ${top1}/${n}`);
    assert.ok(top3 / n >= need[1], `${K} looks: in the first three ${top3}/${n}`);
    assert.ok(sure === 0 || sureRight / sure >= 0.97, `${K} looks: "sure" was right ${sureRight}/${sure}`);
    if (K >= 3) assert.ok(sure / n > 0.3, `${K} looks: "sure" often enough (${sure}/${n})`);
  }
});

test('nothing learned, one product, and something the shop never showed', () => {
  assert.deepEqual(m.index([]).match(feat(fx.products[0].ask[0])), { decision: 'none', list: [], ratio: 1, empty: true });
  assert.equal(m.index([{ id: 'x', looks: [] }, { id: 'y', looks: 'junk' }]).size, 0);
  const one = m.index([{ id: 'p0', looks: fx.products[0].teach.map((b) => m.encode(feat(b))) }]);
  const r = one.match(feat(fx.products[0].teach[0]));
  assert.equal(r.list.length, 1); assert.equal(r.decision, 'sure');
  // noise is not a product
  let x = 1; const noise = Float32Array.from({ length: 192 }, () => { x = (x * 9301 + 49297) % 233280; return (x / 233280 - 0.5) * 20; });
  assert.notEqual(one.match(noise).decision, 'sure');
});

test('remembering looks: no doubles, at most 12, different sides kept', () => {
  const all = fx.products.flatMap((p) => p.teach.concat(p.ask)).map((b) => m.encode(feat(b)));
  let looks = [];
  looks = PM.addLook(looks, all[0]);
  assert.equal(PM.addLook(looks, all[0]).length, 1, 'the same picture is not kept twice');
  assert.equal(PM.addLook(looks, 'junk').length, 1);
  for (const l of all) looks = PM.addLook(looks, l);
  assert.equal(looks.length, PM.MAX_LOOKS);
  assert.ok(looks.every(PM.isLook));
  assert.equal(new Set(looks).size, looks.length);
});

test('looks are stored with the product, counted in the list, learned from a bill, forgotten on request, never uploaded', async () => {
  const srv = await startMockServer({});
  srv.addShop({ phone: '01711000001', password: 'start-1234' });
  const db = new LocalDB(':memory:');
  const be = createBackend({ db, config: { serverUrl: srv.url, licencePublicKey: srv.publicKey }, appVersion: '1.8.0 · b001', platform: 'offline',
    emit: () => {}, log: { info() {}, warn() {}, error() {} }, newId: () => crypto.randomUUID(), offline: false, licenceOnly: true });
  const call = async (name, args) => { const r = await be.invoke(name, args); if (!r.ok) throw Object.assign(new Error(r.error), { code: r.code }); return r.data; };
  await call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'Test phone' });
  await call('auth.setupOwner', { name: 'Owner', pin: '1234', shopName: 'Test Shop' });
  const L = (p, i) => m.encode(feat(fx.products[p].teach[i]));

  const tea = be.svc.saveProduct({ name: 'Tea 200g', price: 12000, looks: [L(0, 0), L(0, 1), 'junk', 42] }).id;
  const soap = be.svc.saveProduct({ name: 'Soap', price: 3000 }).id;
  const list = () => Object.fromEntries(be.svc.listProducts().map((p) => [p.id, p.lk]));
  assert.deepEqual(list(), { [tea]: 2, [soap]: 0 }, 'junk is dropped, the list says how many looks each product has');
  assert.deepEqual(be.svc.productLooks(), [{ id: tea, looks: [L(0, 0), L(0, 1)] }]);
  assert.deepEqual(be.svc.productLooks({ ids: [soap] }), []);

  // editing other fields keeps the looks
  be.svc.saveProduct({ id: tea, name: 'Tea 200g', price: 12500 });
  assert.equal(list()[tea], 2);

  // told on a bill "this is Soap": remembered; the same picture again changes nothing
  assert.deepEqual(be.svc.learnProductLook({ id: soap, look: L(1, 0) }), { id: soap, looks: 1 });
  assert.deepEqual(be.svc.learnProductLook({ id: soap, look: L(1, 0) }), { id: soap, looks: 1 });
  assert.equal(list()[soap], 1);
  assert.throws(() => be.svc.learnProductLook({ id: soap, look: 'nope' }), /look/i);
  assert.throws(() => be.svc.learnProductLook({ id: 'missing', look: L(1, 0) }), /not found/i);

  // the stored looks find the products again
  const ix = m.index(be.svc.productLooks());
  assert.equal(ix.match(feat(fx.products[0].ask[0])).list[0].id, tea);
  assert.equal(ix.match(feat(fx.products[1].ask[0])).list[0].id, soap);

  // forget, and a deleted product is not offered
  be.svc.saveProduct({ id: tea, name: 'Tea 200g', looks: [] });
  assert.equal(list()[tea], 0);
  be.svc.deleteProduct({ id: soap });
  assert.deepEqual(be.svc.productLooks(), []);

  // the licence check-in still carries no shop data: no looks, no product names
  be.svc.saveProduct({ id: tea, name: 'Tea 200g', looks: [L(0, 0), L(0, 1)] });
  await call('sync.now');
  const sent = JSON.stringify(srv.requests.map((r) => r.body));
  assert.ok(srv.requests.some((r) => r.path === '/api/v1/sync'), 'a check-in happened');
  assert.ok(!sent.includes(L(0, 0)) && !sent.includes('Tea 200g'), 'looks and products stay on the device');
  for (const r of srv.requests.filter((x) => x.path === '/api/v1/sync')) assert.deepEqual(r.body.changes, []);
  be.svc.saveProduct({ id: tea, name: 'Tea 200g', looks: [] });

  // a cashier may teach from a bill but not rewrite a product's looks
  be.svc.saveStaff({ name: 'Rina', role: 'cashier', pin: '5555' });
  const rina = be.svc.staffForLogin().find((s) => s.name === 'Rina');
  be.svc.logout(); be.svc.login({ staffId: rina.id, pin: '5555' });
  assert.equal(be.svc.learnProductLook({ id: tea, look: L(0, 2) }).looks, 1);
  assert.throws(() => be.svc.saveProduct({ id: tea, name: 'Tea 200g', looks: [] }), /allowed/);
  await srv.close();
});
