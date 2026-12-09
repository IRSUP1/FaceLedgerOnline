/*
 * A stand-in for the Android side of the online backup (CloudBackup.java + FLDevicePlugin cloud… and usage… methods),
 * for page tests. It keeps the same rules as the app: a backup is written "uploading" first, its chunks
 * next, and only then marked "ready"; lists and downloads see "ready" backups only; the newest 2 are kept;
 * every user sees only their own (users/{uid}). The "server" lives in window.__cloud.srv and can be carried
 * into a new browser (a reinstall) with window.__cloudSeed.
 */
(() => {
  const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  // the phone's own state survives a page reload (a restore reloads); a new browser is a reinstall
  const kept = load('__cloudState'), seed = load('__cloudSeed');
  const srv = (kept && kept.srv) || (seed && seed.srv) || { users: {} };
  const ACCOUNTS = { a: { uid: 'uidAAAA1', email: 'karim.store@gmail.com' }, b: { uid: 'uidBBBB2', email: 'other.shop@gmail.com' } };
  const dev = (kept && kept.dev) || { signedIn: false, acc: 'a', prefs: { last: 0, lastBytes: 0, lastHash: '', error: '' }, key: '', stage: null, consent: null };
  const save = () => { try { localStorage.setItem('__cloudState', JSON.stringify({ srv, dev })); } catch (e) { /* full */ } };
  const net = { online: true, dropAfter: -1 };
  const calls = [];
  const user = () => (dev.signedIn ? ACCOUNTS[dev.acc] : null);
  const mine = (uid) => (srv.users[uid] || (srv.users[uid] = { backups: {} }));
  const ready = (uid) => Object.entries(mine(uid).backups).filter(([, b]) => b.status === 'ready').map(([id, b]) => ({ id, createdAt: b.createdAt, bytes: b.bytes, appVersion: b.appVersion, status: b.status })).sort((x, y) => y.createdAt - x.createdAt);
  let clock = Date.now();
  const handlers = {
    cloudStatus: () => { const u = user(); return { configured: true, available: true, signedIn: !!u, uid: u ? u.uid : '', email: u ? u.email : '', ...dev.prefs, lastBytes: dev.prefs.lastBytes, remembered: !!dev.key }; },
    cloudSignIn: () => { if (!net.online) return { error: 'offline' }; dev.signedIn = true; const u = user(); return { uid: u.uid, email: u.email }; },
    cloudSignOut: () => { dev.signedIn = false; return {}; },
    cloudKeyPut: (o) => { dev.key = o.key || ''; return {}; },
    cloudKeyGet: () => ({ key: dev.key }),
    cloudStage: (o) => { dev.stage = JSON.parse(o.json); return {}; },
    cloudSchedule: () => ({}),
    cloudUpload: () => {
      const u = user(); if (!u) return { error: 'signin' };
      const s = dev.stage; if (!s) return { error: 'nothing' };
      if (s.uid !== u.uid) { dev.stage = null; return { error: 'nothing' }; }
      if (s.plainHash === dev.prefs.lastHash && !s.force) return { ok: true, same: true, last: dev.prefs.last };
      if (!net.online) { dev.prefs.error = 'offline'; return { error: 'offline' }; }
      const b = mine(u.uid).backups[s.backupId] = { createdAt: (clock += 60000), appVersion: s.appVersion, bytes: s.bytes, chunks: s.parts.length, sha256: s.sha256, salt: s.salt, iter: s.iter, status: 'uploading', parts: {} };
      for (let i = 0; i < s.parts.length; i++) {
        if (net.dropAfter >= 0 && i >= net.dropAfter) { dev.prefs.error = 'offline'; return { error: 'offline', message: 'UNAVAILABLE' }; } // airplane mode mid-upload
        b.parts[i] = { data: s.parts[i].data, iv: s.parts[i].iv };
      }
      b.status = 'ready';
      dev.prefs = { last: Date.now(), lastBytes: s.bytes, lastHash: s.plainHash, error: '' };
      const keep = ready(u.uid).slice(0, 2).map((x) => x.id);
      for (const id of Object.keys(mine(u.uid).backups)) if (mine(u.uid).backups[id].status === 'ready' && !keep.includes(id)) delete mine(u.uid).backups[id];
      return { ok: true, last: dev.prefs.last, bytes: s.bytes };
    },
    cloudList: () => { const u = user(); if (!u) return { error: 'signin' }; if (!net.online) return { error: 'offline' }; return { backups: ready(u.uid) }; },
    cloudDownload: (o) => {
      const u = user(); if (!u) return { error: 'signin' };
      if (!net.online) return { error: 'offline' };
      const b = mine(u.uid).backups[o.id];
      if (!b || b.status !== 'ready') return { error: 'none' };
      const parts = []; for (let i = 0; i < b.chunks; i++) { if (!b.parts[i]) return { error: 'damaged' }; parts.push(b.parts[i]); }
      return { id: o.id, uid: u.uid, bytes: b.bytes, chunks: b.chunks, sha256: b.sha256, salt: b.salt, iter: b.iter, createdAt: b.createdAt, parts };
    },
    cloudDeleteAll: () => { const u = user(); if (!u) return { error: 'signin' }; mine(u.uid).backups = {}; dev.prefs = { last: 0, lastBytes: 0, lastHash: '', error: '' }; return { ok: true }; },
    cloudDeleteAccount: () => { const u = user(); if (!u) return { error: 'signin' }; delete srv.users[u.uid]; dev.signedIn = false; dev.key = ''; dev.prefs = { last: 0, lastBytes: 0, lastHash: '', error: '' }; return { ok: true }; },
    usageConsent: (o) => { dev.consent = !!o.on; return {}; },
    usageEvent: (o) => { (dev.events || (dev.events = [])).push(o); return {}; },
  };
  window.__cloud = { srv, dev, net, calls, ACCOUNTS, save };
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
