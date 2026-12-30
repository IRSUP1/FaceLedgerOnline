/*
 * A stand-in for the Android side of the online backup (CloudBackup.java + FLDevicePlugin cloud… and usage… methods),
 * for page tests. b077: the account is the shop's FaceLedger login, handed over by the page on every status
 * check ({ server, token, uid }); the "server" (FaceLedger's Worker) takes a backup whole in one request, keeps
 * the newest 2 per shop and shows each shop only its own. The server lives in window.__cloud.srv and can be
 * carried into a new browser (a reinstall) with window.__cloudSeed.
 * window.__cloud.dev.asUid (tests only) makes the "server" treat this phone as another shop.
 */
(() => {
  const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  // the phone's own state survives a page reload (a restore reloads); a new browser is a reinstall
  const kept = load('__cloudState'), seed = load('__cloudSeed');
  const srv = (kept && kept.srv) || (seed && seed.srv) || { users: {} };
  const dev = (kept && kept.dev) || { acct: { server: '', token: '', uid: '' }, asUid: '', prefs: { last: 0, lastBytes: 0, lastHash: '', error: '' }, key: '', stage: null, consent: null };
  const save = () => { try { localStorage.setItem('__cloudState', JSON.stringify({ srv, dev })); } catch (e) { /* full */ } };
  const net = { online: true, dropUpload: false };
  const calls = [];
  const signedIn = () => !!(dev.acct.server && dev.acct.token && dev.acct.uid);
  const uid = () => (signedIn() ? dev.acct.uid : null);
  const srvUid = () => dev.asUid || uid(); // the shop the server sees (from the token)
  const mine = (u) => (srv.users[u] || (srv.users[u] = { backups: {} }));
  const list = (u) => Object.entries(mine(u).backups).map(([id, b]) => ({ id, createdAt: b.createdAt, bytes: b.bytes, appVersion: b.appVersion })).sort((x, y) => y.createdAt - x.createdAt);
  const take = (o) => {
    if (!o || o.token === undefined) return;
    const a = { server: String(o.server || ''), token: String(o.token || ''), uid: String(o.uid || '') };
    if (a.uid !== dev.acct.uid) dev.prefs = { last: 0, lastBytes: 0, lastHash: '', error: '' };
    dev.acct = a;
  };
  let clock = Date.now();
  const handlers = {
    cloudStatus: (o) => { take(o); const u = uid(); return { configured: true, available: true, signedIn: !!u, uid: u || '', email: '', ...dev.prefs, lastBytes: dev.prefs.lastBytes, remembered: !!dev.key, staged: !!dev.stage }; },
    cloudSignIn: (o) => { take(o); const u = uid(); return u ? { uid: u, email: '' } : { error: 'signin' }; },
    cloudSignOut: () => { dev.acct = { server: '', token: '', uid: '' }; return {}; },
    cloudKeyPut: (o) => { dev.key = o.key || ''; return {}; },
    cloudKeyGet: () => ({ key: dev.key }),
    cloudStage: (o) => { dev.stage = JSON.parse(o.json); return {}; },
    cloudSchedule: () => ({}),
    cloudUpload: () => {
      const u = uid(); if (!u) return { error: 'signin' };
      const s = dev.stage; if (!s) return { error: 'nothing' };
      if (s.uid !== u) { dev.stage = null; return { error: 'nothing' }; }
      if (s.plainHash === dev.prefs.lastHash && !s.force) return { ok: true, same: true, last: dev.prefs.last };
      if (!net.online || net.dropUpload) { dev.prefs.error = 'offline'; return { error: 'offline' }; } // the one request never arrived whole
      const all = mine(srvUid()).backups;
      all[s.backupId] = { createdAt: (clock += 60000), appVersion: s.appVersion, bytes: s.bytes, chunks: s.parts.length, sha256: s.sha256, salt: s.salt, iter: s.iter, parts: s.parts.map((p) => ({ data: p.data, iv: p.iv })) };
      for (const x of list(srvUid()).slice(2)) delete all[x.id]; // the server keeps the newest 2
      dev.prefs = { last: Date.now(), lastBytes: s.bytes, lastHash: s.plainHash, error: '' };
      return { ok: true, last: dev.prefs.last, bytes: s.bytes };
    },
    cloudList: () => { if (!uid()) return { error: 'signin' }; if (!net.online) return { error: 'offline' }; return { backups: list(srvUid()) }; },
    cloudDownload: (o) => {
      const u = uid(); if (!u) return { error: 'signin' };
      if (!net.online) return { error: 'offline' };
      const b = mine(srvUid()).backups[o.id];
      if (!b) return { error: 'none' };
      return { id: o.id, uid: u, bytes: b.bytes, chunks: b.chunks, sha256: b.sha256, salt: b.salt, iter: b.iter, createdAt: b.createdAt, parts: b.parts };
    },
    cloudDeleteAll: () => { if (!uid()) return { error: 'signin' }; mine(srvUid()).backups = {}; dev.prefs = { last: 0, lastBytes: 0, lastHash: '', error: '' }; return { ok: true }; },
    cloudDeleteAccount: () => { if (!uid()) return { error: 'signin' }; mine(srvUid()).backups = {}; dev.key = ''; dev.prefs = { last: 0, lastBytes: 0, lastHash: '', error: '' }; return { ok: true }; },
    usageConsent: (o) => { dev.consent = !!o.on; return {}; },
    usageNotes: () => { const notes = dev.notes || []; dev.notes = []; return { android: '13', notes }; }, // b134: Android's crash notes, once
  };
  window.__cloud = { srv, dev, net, calls, save, uid };
  window.__flCloudMock = {
    call: async (m, o) => {
      calls.push({ m, o: o ? JSON.parse(JSON.stringify(o)) : {} });
      if (!handlers[m]) throw new Error('unknown ' + m);
      const r = handlers[m](o || {}); save(); // (the bridge hands the call to Android at once, as a page reload can follow)
      await new Promise((res) => setTimeout(res, 5));
      return r;
    },
  };
})();
