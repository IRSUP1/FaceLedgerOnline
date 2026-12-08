#!/usr/bin/env node
/*
 * b069 Phase 4 — the nameless baki: a voice note and the area; and fixing it at the day close.
 * 360×800, Bangla, camera off (a fake microphone for recording):
 *  - who-sheet নাম ছাড়া বাকি: amount in #B26A00, red 48px mic, tag, লিখুন; hold to record (≤10 s), the strip above with
 *    play and ✕; area chips from settings + "+ নতুন" inline; the new caption; mic refused → no mic button
 *  - saved with the quick baki: tag, area, voice (mono opus/webm); normal customers get an optional area too
 *  - day close: "আজ Nটা বাকিতে নাম নেই", one card each (play or "?"), the first open with same-area regulars (most visits
 *    first; no area → who comes most) and "অন্য কেউ…"; picking moves the baki to that page with the right total;
 *    the rest stay nameless and the day still closes; night; no console errors
 *   node test/b069-p4.js
 */
'use strict';
const { chromium } = require('../../desktop/node_modules/playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { startMockServer } = require('./mock-licence-server');

const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'fl-694-'));
const step = (m) => console.log(`\n▶ ${m}`);
const ok = (m) => console.log(`  ✓ ${m}`);
const must = (c, m) => { if (!c) throw new Error('FAILED: ' + m); ok(m); };
const DAY = 86400000;

async function main() {
  const srv = await startMockServer();
  srv.addShop({ phone: '01711000001', password: 'start-1234', name: 'মায়ের দোয়া স্টোর', ownerName: 'করিম', plan: 'basic', days: 200, maxDevices: 5 });
  const cfg = path.join(TMP, 'c.json'); fs.writeFileSync(cfg, JSON.stringify({ serverUrl: srv.url, licencePublicKey: srv.publicKey }));
  execFileSync(process.execPath, [path.join(__dirname, '..', 'build.js')], { stdio: 'inherit', env: { ...process.env, FL_ONLINE_TEST_CONFIG: cfg } });
  const APP = path.join(TMP, 'a.htm'); fs.copyFileSync(path.join(__dirname, '..', 'dist', 'FaceLedgerOnline-test.htm'), APP); fs.cpSync(path.join(__dirname, '..', 'dist', 'assets-test'), path.join(path.dirname(APP), 'assets'), { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--allow-file-access-from-files', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: 'Asia/Dhaka',
    userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' });
  await ctx.addInitScript(() => { try { localStorage.setItem('fl.tourForce', '1'); } catch (e) {} });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|rec_not_supported|play\(\)|NotAllowedError|NotSupportedError/.test(m.text())) errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  const toTab = async (x) => { await p.evaluate((tb) => { const d = document.querySelector('#dlg'); if (d.open) d.close(); [...document.querySelectorAll('#nav button')].find((b) => b.dataset.tab === tb).click(); }, x); await p.waitForTimeout(650); };
  const home = () => p.waitForFunction(() => { const v = document.querySelector('#v-counter'); return v && !v.classList.contains('hidden') && document.querySelector('#homeReceive'); }, null, { timeout: 30000 });
  const openSell = async () => {
    await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
    await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] .sell2'); await p.waitForTimeout(450);
    if (await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode'))) { await p.click('[data-smode="items"]'); await p.waitForTimeout(200); }
  };

  await p.goto('file://' + APP);
  await p.waitForSelector('.lang-card', { timeout: 60000 });
  await p.click('.lang-card[data-pick="bn"]'); await p.click('#langGo');
  await p.evaluate(async () => {
    await window.fl.call('activation.activate', { phone: '01711000001', password: 'start-1234', deviceName: 'T' });
    await window.fl.call('auth.setupOwner', { name: 'করিম', pin: '1234', shopName: '' });
  });
  await home();




  await p.waitForSelector('#tour .tour-card', { timeout: 8000 }).catch(() => {}); if (await p.$('#tourSkip')) { await p.click('#tourSkip'); await p.waitForTimeout(300); }
  await p.setViewportSize({ width: 360, height: 800 });


  const ids = await p.evaluate(async () => {
    const mk = async (name, area, page, visits) => { const id = (await window.fl.call('svc.createCustomer', { name, area, pageNo: page })).id; const real = Date.now; let off = 0; Date.now = () => real() - 86400000 + off; try { for (let i = 0; i < visits; i++) { off += 3 * 3600e3; await window.fl.call('svc.recordVisit', { id, camera: 't', gapMinutes: 1 }).catch(() => {}); } } finally { Date.now = real; } return id; };
    await window.fl.call('svc.saveSettings', { key: 'counter', value: { areas: 'বাজারের দিক|মসজিদ রোড' } });
    const r = { karim: await mk('করিম শেখ', 'বাজারের দিক', 12, 6), jamal: await mk('জামাল উদ্দিন', 'বাজারের দিক', 5, 2), rahima: await mk('রহিমা বেগম', 'মসজিদ রোড', 27, 9), sumon: await mk('সুমন মিয়া', '', 3, 4) };
    await window.fl.call('svc.createSale', { customerId: r.karim, items: [{ name: 'চাল', qty: 1, price: 30000 }], paid: 0 });
    return r;
  });
  await p.reload(); await p.waitForSelector('.pinpad, #homeReceive', { timeout: 30000 });
  if (await p.$('.pinpad')) { for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); }
  await home(); await p.waitForTimeout(400);
  const visits = await p.evaluate(async () => Object.fromEntries((await window.fl.call('svc.listCustomers')).filter((c) => !c.quick).map((c) => [c.name, c.visits])));
  ok('visits: ' + JSON.stringify(visits));
  const cust = (id) => p.evaluate(async (i) => (await window.fl.call('svc.getCustomer', { id: i })), id);
  const openSell2 = async () => {
    await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
    await p.click('#nav .sellfab'); await p.waitForSelector('#dlg[open] .sell2'); await p.waitForTimeout(450);
    if (!(await p.evaluate(() => document.querySelector('#dlg form').classList.contains('amt-mode')))) { await p.click('[data-smode="amt"]'); await p.waitForTimeout(250); }
  };
  const keys = async (v) => { for (const ch of v) await p.click(`#amtPane [data-ak="${ch}"]`); };
  const toQuick = async (amt) => { await openSell2(); await keys(amt); await p.click('#sellBaki'); await p.waitForSelector('#whoQuick'); await p.waitForTimeout(400); };
  const hold = async (ms) => { await p.dispatchEvent('#whoRec', 'pointerdown', { button: 0, pointerId: 1, isPrimary: true }); await p.waitForTimeout(ms); await p.dispatchEvent('#whoRec', 'pointerup', { button: 0, pointerId: 1, isPrimary: true }); await p.waitForTimeout(700); };
  const closeCard = async () => { if (await p.$('#savedDlg')) { await p.click('#scOk'); await p.waitForFunction(() => !document.querySelector('#savedDlg'), null, { timeout: 3000 }); } };
  const quickRows = () => p.evaluate(async () => (await window.fl.call('svc.listCustomers')).filter((c) => c.quick).sort((a, b) => a.created_at - b.created_at).map((c) => ({ id: c.id, tag: c.notes || '', area: c.area || '', ms: c.voice_ms || 0, due: c.due })));

  step('who-sheet নাম ছাড়া বাকি: header, mic, tag, লিখুন, area chips, caption');
  await toQuick('120');
  const Q = await p.evaluate(() => {
    const q = document.querySelector('.who-qcard'), mic = q.querySelector('#whoRec'), mcs = getComputedStyle(mic), amt = q.querySelector('.wq-amt'), row = q.querySelector('.wq-row'), lab = q.querySelector('.wq-area > b');
    return { head: q.querySelector('.wq-h b').textContent, amt: amt.textContent, amtC: getComputedStyle(amt).color, mic: { vis: !mic.classList.contains('hidden'), w: Math.round(mic.getBoundingClientRect().width), h: Math.round(mic.getBoundingClientRect().height), bg: mcs.backgroundColor, r: mcs.borderRadius, c: mcs.color },
      order: [...row.children].map((x) => x.id), lab: lab.textContent, labFs: getComputedStyle(lab).fontSize, labFw: getComputedStyle(lab).fontWeight,
      chips: [...q.querySelectorAll('.wq-chip')].map((c) => c.textContent), chipH: Math.round(q.querySelector('.wq-chip').getBoundingClientRect().height), addStyle: getComputedStyle(q.querySelector('.wq-chip.add')).borderTopStyle,
      cap: q.querySelector('.wq-cap').textContent, dashed: getComputedStyle(q).borderTopStyle, strip: q.querySelector('#whoVoice').classList.contains('hidden') };
  });
  must(Q.head === 'নাম ছাড়া বাকি' && Q.amt === '৳১২০' && Q.amtC === 'rgb(178, 106, 0)' && Q.dashed === 'dashed', `"? ${Q.head}" … ${Q.amt} in #B26A00, dashed amber card`);
  must(Q.mic.vis && Q.mic.w === 48 && Q.mic.h === 48 && Q.mic.bg === 'rgb(224, 62, 62)' && Q.mic.r === '12px' && Q.mic.c === 'rgb(255, 255, 255)' && Q.order.join(' ') === 'whoRec whoTag whoQuick', 'row: red 48×48 mic (12px radius, white icon) · tag · লিখুন');
  must(Q.lab === 'কোন দিকের লোক?' && Q.labFs === '14px' && +Q.labFw >= 700 && Q.chips.join(' | ') === 'বাজারের দিক | মসজিদ রোড | + নতুন' && Q.chipH === 40 && Q.addStyle === 'dashed', `"${Q.lab}" (14px bold): ${Q.chips.join(' | ')} (40px, "+ নতুন" dashed) ` + JSON.stringify([Q.labFs, Q.labFw, Q.chipH, Q.addStyle]));
  must(Q.cap === 'ভয়েস, এলাকা, ট্যাগ — সবই ঐচ্ছিক। ক্যামেরা থাকলে ছবিও রাখা হবে।' && Q.strip, `caption "${Q.cap}"; no voice strip yet`);
  await p.screenshot({ path: path.join(OUT, 'b69-quick.png') });

  step('hold to record, play, ✕ delete; the 10-second limit');
  await p.dispatchEvent('#whoRec', 'pointerdown', { button: 0, pointerId: 1, isPrimary: true }); await p.waitForTimeout(1300);
  const live = await p.evaluate(() => ({ t: document.querySelector('#wvT').textContent, live: document.querySelector('#whoVoice').classList.contains('live'), rec: document.querySelector('#whoRec').classList.contains('rec'), above: document.querySelector('#whoVoice').compareDocumentPosition(document.querySelector('.wq-row')) & Node.DOCUMENT_POSITION_FOLLOWING }));
  must(live.live && live.rec && /রেকর্ড হচ্ছে…$/.test(live.t) && live.above, `while holding: "${live.t}" in the strip above the row`);
  await p.dispatchEvent('#whoRec', 'pointerup', { button: 0, pointerId: 1, isPrimary: true }); await p.waitForTimeout(800);
  let V = await p.evaluate(() => ({ t: document.querySelector('#wvT').textContent, vis: !document.querySelector('#whoVoice').classList.contains('hidden'), v: window.__flVoice, play: document.querySelector('#wvPlay').getBoundingClientRect().width, bg: getComputedStyle(document.querySelector('#wvPlay')).backgroundColor, bars: document.querySelectorAll('.wv-wave i').length }));
  must(V.vis && V.t === '০:০১ · ভয়েস রাখা হয়েছে' && V.v && V.v.size > 0 && /audio\/webm/.test(V.v.type) && V.play === 44 && V.bg === 'rgb(30, 58, 95)' && V.bars > 5, `released: "${V.t}" — ${V.v && V.v.type}, ${V.v && V.v.size} bytes; 44px navy play, waveform`);
  await p.click('#wvPlay'); await p.waitForTimeout(600);
  must((await p.evaluate(() => window.__flVoicePlayed)) === 1 && !errs.some((e) => /Loading media|Content Security/.test(e)), 'play plays it back (a blob: address, allowed by the page\'s policy)');
  await p.click('#wvDel'); await p.waitForTimeout(200);
  must(await p.evaluate(() => document.querySelector('#whoVoice').classList.contains('hidden') && !window.__flVoice), '✕ deletes it');
  await hold(11500);
  V = await p.evaluate(() => ({ t: document.querySelector('#wvT').textContent, v: window.__flVoice, rec: document.querySelector('#whoRec').classList.contains('rec') }));
  must(V.t === '০:১০ · ভয়েস রাখা হয়েছে' && V.v.ms === 10000 && !V.rec, `held 11.5 s: stopped by itself at "${V.t}"`);

  step('area: "+ নতুন" adds one inline; pick an area; save');
  await p.click('#wqAdd'); await p.fill('#wqAreaIn', 'স্কুলের পাশে'); await p.click('#wqAreaOk'); await p.waitForTimeout(400);
  let chips = await p.evaluate(() => [...document.querySelectorAll('.wq-chip')].map((c) => (c.classList.contains('on') ? '*' : '') + c.textContent));
  const areasNow = await p.evaluate(() => window.__fl.S.settings.counter.areas);
  must(chips.join(' | ') === 'বাজারের দিক | মসজিদ রোড | *স্কুলের পাশে | + নতুন' && areasNow === 'বাজারের দিক|মসজিদ রোড|স্কুলের পাশে', `added and chosen: ${chips.join(' | ')} (kept in settings)`);
  await p.click('.wq-chip[data-area="বাজারের দিক"]'); await p.waitForTimeout(150);
  const sel = await p.evaluate(() => { const c = document.querySelector('.wq-chip.on'); const cs = getComputedStyle(c); return { t: c.textContent, b: cs.borderTopWidth + ' ' + cs.borderTopColor, bg: cs.backgroundColor, c: cs.color, fw: cs.fontWeight }; });
  must(sel.t === 'বাজারের দিক' && sel.b === '2px rgb(30, 58, 95)' && sel.bg === 'rgb(230, 237, 245)' && sel.c === 'rgb(30, 58, 95)' && +sel.fw >= 700, `chosen chip "${sel.t}": 2px navy border, navy-tint, navy bold`);
  await p.fill('#whoTag', 'লাল গেঞ্জি'); await p.click('#whoQuick'); await p.waitForTimeout(800); await closeCard();
  let QR = await quickRows();
  const v1 = await p.evaluate(async (id) => await window.fl.call('svc.quickVoice', { id }), QR[0].id);
  must(QR.length === 1 && QR[0].tag === 'লাল গেঞ্জি' && QR[0].area === 'বাজারের দিক' && QR[0].ms === 10000 && QR[0].due === 12000 && /^data:audio\/webm/.test(v1.voice), `saved: "${QR[0].tag}" · ${QR[0].area}, voice ${QR[0].ms / 1000} s (${v1.voice.split(';')[0]}), ৳${QR[0].due / 100}`);

  step('two more nameless bakis: one with nothing, one with area + a short voice');
  await toQuick('50'); await p.click('#whoQuick'); await p.waitForTimeout(800); await closeCard();
  await toQuick('70'); await hold(2300); await p.click('.wq-chip[data-area="মসজিদ রোড"]'); await p.click('#whoQuick'); await p.waitForTimeout(800); await closeCard();
  QR = await quickRows();
  must(QR.length === 3 && QR[1].tag === '' && QR[1].area === '' && QR[1].ms === 0 && QR[2].area === 'মসজিদ রোড' && QR[2].ms >= 2000 && QR[2].ms < 3000, `3 nameless today: ${QR.map((x) => `[${x.tag || '–'} · ${x.area || '–'} · ${x.ms}ms · ৳${x.due / 100}]`).join(' ')}`);

  step('the microphone refused: no mic button');
  await openSell2(); await keys('10'); await p.click('#sellBaki'); await p.waitForSelector('#whoQuick');
  await p.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' })); Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async () => ({ state: 'prompt' }) } }); }); // (as on a phone after "Don't allow")
  await p.dispatchEvent('#whoRec', 'pointerdown', { button: 0, pointerId: 1, isPrimary: true }); await p.waitForTimeout(500);
  const den = await p.evaluate(() => ({ hid: document.querySelector('#whoRec').classList.contains('hidden'), toast: [...document.querySelectorAll('#toasts .toast')].map((x) => x.textContent).join(' | ') }));
  must(den.hid && /মাইক বন্ধ/.test(den.toast), `pressing it with the mic refused: the button goes ("${den.toast}")`);
  await p.click('#whoBack'); await p.waitForTimeout(200); await p.click('#sellBaki'); await p.waitForSelector('#whoQuick'); await p.waitForTimeout(400);
  must(await p.evaluate(() => document.querySelector('#whoRec').classList.contains('hidden')), 'and stays hidden next time');
  await p.evaluate(() => { localStorage.removeItem('fl.micDenied'); const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  await p.reload(); await p.waitForSelector('.pinpad, #homeReceive', { timeout: 30000 });
  if (await p.$('.pinpad')) { for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); }
  await home(); await p.waitForTimeout(400);
  await p.evaluate(() => { Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async () => ({ state: 'denied' }) } }); });
  await toQuick('10'); await p.waitForTimeout(300);
  must(await p.evaluate(() => document.querySelector('#whoRec').classList.contains('hidden')), 'Android says the mic is denied → no mic button from the start');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  await p.reload(); await p.waitForSelector('.pinpad, #homeReceive', { timeout: 30000 });
  if (await p.$('.pinpad')) { for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); }
  await home(); await p.waitForTimeout(400);

  step('day close: today\'s nameless bakis above the cash count');
  const karimDue0 = (await cust(ids.karim)).due, rahimaDue0 = (await cust(ids.rahima)).due;
  await p.evaluate(() => { window.__flEvening = true; }); await toTab('khata'); await toTab('counter'); await p.waitForSelector('#homeCloseBtn'); await p.click('#homeCloseBtn'); await p.waitForSelector('#dlg[open] #cdQ'); await p.waitForTimeout(400);
  const D = await p.evaluate(() => {
    const q = document.querySelector('#cdQ'), h = q.querySelector('#cdQh'), cards = [...q.querySelectorAll('.cdq-card')];
    const kids = [...document.querySelector('#dlg .cd-sheet').children].map((x) => x.id || x.className.split(' ')[0]);
    return { h: h.textContent, hFs: getComputedStyle(h).fontSize, hFw: getComputedStyle(h).fontWeight, sub: q.querySelector('.cdq-sub').textContent, subFs: getComputedStyle(q.querySelector('.cdq-sub')).fontSize,
      cards: cards.map((c) => ({ open: c.classList.contains('open'), play: !!c.querySelector('.cdq-play'), q: !!c.querySelector('.cdq-q'), t: c.querySelector('.cdq-m b').textContent, s: c.querySelector('.cdq-m small').textContent, a: c.querySelector('.cdq-amt').textContent, ac: getComputedStyle(c.querySelector('.cdq-amt')).color, dashed: getComputedStyle(c).borderTopStyle })),
      pick: (q.querySelector('.cdq-pick small') || {}).textContent, chips: [...q.querySelectorAll('.cdq-chip')].map((c) => (c.classList.contains('on') ? '*' : '') + c.textContent),
      order: kids.indexOf('cdQ') < kids.indexOf('cdQdiv') && kids.indexOf('cdQdiv') < kids.indexOf('cd-count'), left: (document.querySelector('#cdQleft') || {}).textContent, leftAfter: !!document.querySelector('#dlg .dlg-foot + #cdQleft') };
  });
  must(D.h === 'আজ ৩টা বাকিতে নাম নেই' && D.hFs === '17px' && +D.hFw >= 700 && D.sub === 'এখনো মনে আছে? চাপ দিলেই তার পাতায় চলে যাবে।' && D.order, `"${D.h}" (17px bold), "${D.sub}"; above a divider and the cash count`);
  const c0 = D.cards[0], c1 = D.cards[1], c2 = D.cards[2];
  must(c0.open && c0.play && c0.t === 'লাল গেঞ্জি · বাজারের দিক' && /· ভয়েস ০:১০$/.test(c0.s) && c0.a === '৳১২০' && c0.ac === 'rgb(178, 106, 0)' && c0.dashed === 'dashed', `card 1 (open): ▶ "${c0.t}" — "${c0.s}" — ${c0.a}`);
  must(!c1.open && c1.q && !c1.play && c1.t === 'নাম ছাড়া বাকি' && !/ভয়েস/.test(c1.s) && c1.a === '৳৫০', `card 2: dashed "?" — "${c1.t}" — "${c1.s}" — ${c1.a}`);
  must(c2.play && c2.t === 'মসজিদ রোড' && /ভয়েস ০:০২$/.test(c2.s), `card 3: ▶ "${c2.t}" — "${c2.s}"`);
  must(D.pick === 'বাজারের দিক-র পুরনো কাস্টমার:' && D.chips.join(' | ') === '১২ · করিম শেখ | ৫ · জামাল উদ্দিন | অন্য কেউ…', `"${D.pick}" ${D.chips.join(' | ')} (most visits first; b070: none chosen in advance)`);
  must(D.left === 'যেগুলো চেনা গেল না, নাম ছাড়াই থাকবে' && D.leftAfter, `under "সেভ করে দিন শেষ": "${D.left}"`);
  await p.screenshot({ path: path.join(OUT, 'b69-dayclose.png') });
  await p.click('.cdq-card.open .cdq-play'); await p.waitForTimeout(400);
  const played = await p.evaluate(() => window.__flVoicePlayed || 0);
  must(played >= 1, 'the ▶ plays its voice');

  step('picking: the baki moves to that customer\'s page with the right total');
  await p.click('.cdq-chip[data-to]'); await p.waitForTimeout(900);
  let D2 = await p.evaluate(() => ({ h: document.querySelector('#cdQh').textContent, n: document.querySelectorAll('.cdq-card').length, open: document.querySelector('.cdq-card.open .cdq-m b').textContent, pick: document.querySelector('.cdq-pick small').textContent, chips: [...document.querySelectorAll('.cdq-card.open .cdq-chip')].map((c) => c.textContent) }));
  const K = await cust(ids.karim); QR = await quickRows();
  must(K.due === karimDue0 + 12000 && QR.length === 2 && !QR.some((x) => x.tag === 'লাল গেঞ্জি'), `করিম শেখ: ৳${karimDue0 / 100} → ৳${K.due / 100}; the nameless one is gone`);
  must(D2.h === 'আজ ২টা বাকিতে নাম নেই' && D2.n === 2 && D2.open === 'নাম ছাড়া বাকি' && D2.pick === 'যারা বেশি আসেন:' && D2.chips.join(' | ') === '২৭ · রহিমা বেগম | ১২ · করিম শেখ | ৩ · সুমন মিয়া | অন্য কেউ…', `the next opens: "${D2.open}" — no area → "${D2.pick}" ${D2.chips.join(' | ')}`);
  const kEnt = K.entries.find((e) => e.note === '#merged from quick baki');
  must(kEnt && kEnt.amount === 12000, 'on করিম\'s page: a ৳১২০ entry "from a nameless baki"');
  await p.click('.cdq-card.open .cdq-chip.other'); await p.waitForSelector('#dlg .who-card'); await p.waitForTimeout(300);
  await p.evaluate(() => [...document.querySelectorAll('#dlg .who-card')].find((b) => /রহিমা/.test(b.textContent)).click()); await p.waitForTimeout(900);
  const R = await cust(ids.rahima); D2 = await p.evaluate(() => ({ h: document.querySelector('#cdQh').textContent, n: document.querySelectorAll('.cdq-card').length }));
  must(R.due === rahimaDue0 + 5000 && D2.n === 1 && D2.h === 'আজ ১টা বাকিতে নাম নেই', `অন্য কেউ… → রহিমা বেগম: ৳${rahimaDue0 / 100} → ৳${R.due / 100}; 1 left`);

  step('the last one stays nameless; the day still closes');
  await p.evaluate(() => { const f = document.querySelector('#dlg form'); for (const k of '500') f.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });
  await p.click('#dlg .dlg-foot button.primary'); await p.waitForFunction(() => !document.querySelector('#dlg').open, null, { timeout: 6000 }); await p.waitForTimeout(500);
  QR = await quickRows();
  const closed = await p.evaluate(async () => !!(await window.fl.call('svc.dayCash', {})).closed);
  must(closed && QR.length === 1 && QR[0].area === 'মসজিদ রোড', 'day closed; the unrecognised baki stays nameless (মসজিদ রোড)');

  step('normal customers: an optional area');
  await p.evaluate(async () => { await window.fl.call('svc.reopenDay', { day: (await window.fl.call('svc.dayCash', {})).day }).catch(() => {}); });
  await toQuick('10'); await p.click('#whoNew'); await p.waitForSelector('#whoNewBox:not(.hidden) #whoNewArea');
  must((await p.getAttribute('#whoNewArea', 'placeholder')) === 'এলাকা (ঐচ্ছিক)', 'the new-customer box has "এলাকা (ঐচ্ছিক)"');
  await p.fill('#whoNewName', 'নাসির'); await p.fill('#whoNewArea', 'স্কুলের পাশে'); await p.click('#whoNewOk'); await p.waitForTimeout(900); await closeCard();
  const N = await p.evaluate(async () => (await window.fl.call('svc.listCustomers')).find((c) => c.name === 'নাসির'));
  must(N && N.area === 'স্কুলের পাশে', 'saved with its area');
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  await p.evaluate((id) => window.__fl.showCustomer ? window.__fl.showCustomer(id) : null, N.id); await p.waitForTimeout(600);
  await p.evaluate(() => { const b = document.querySelector('#detail-customers [data-act="edit"]'); if (b) b.click(); }); await p.waitForSelector('#dlg[open] input[name=area]');
  must((await p.inputValue('#dlg input[name=area]')) === 'স্কুলের পাশে', 'the edit form shows it');
  await p.fill('#dlg input[name=area]', 'বাজারের দিক'); await p.click('#dlg .dlg-foot button.primary'); await p.waitForTimeout(700);
  must((await p.evaluate(async (id) => (await window.fl.call('svc.getCustomer', { id })).customer.area, N.id)) === 'বাজারের দিক', 'and changes it');

  step('night');
  await p.evaluate(async () => { await window.fl.call('local.set', { theme: 'dark' }); }); await p.waitForTimeout(800);
  await p.reload(); await p.waitForSelector('.pinpad, #homeReceive', { timeout: 30000 });
  if (await p.$('.pinpad')) { for (const k of ['1', '2', '3', '4', 'ok']) await p.click(`.pinpad [data-k="${k}"]`); }
  await home(); await p.waitForTimeout(400);
  await toQuick('90'); await hold(1500); await p.screenshot({ path: path.join(OUT, 'b69-quick-night.png') });
  must(await p.evaluate(() => { const e = document.querySelector('#wvT'); return e.scrollWidth <= e.clientWidth + 1 && /ভয়েস রাখা হয়েছে$/.test(e.textContent); }), 'night, 360px: "… · ভয়েস রাখা হয়েছে" shows in full');
  await p.click('#whoQuick'); await p.waitForTimeout(800); await closeCard();
  await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) d.close(); });
  await p.evaluate(() => { window.__flEvening = true; }); await toTab('khata'); await toTab('counter'); await p.waitForSelector('#homeCloseBtn'); await p.click('#homeCloseBtn'); await p.waitForSelector('#dlg[open] .cd-sheet'); await p.waitForTimeout(500);
  await p.screenshot({ path: path.join(OUT, 'b69-dayclose-night.png') });
  must(!errs.length, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''));
  await browser.close(); srv.close && srv.close();
  console.log('\nb069 phase 4: all passed');
}
main().catch((e) => { console.error(e); process.exit(1); });
