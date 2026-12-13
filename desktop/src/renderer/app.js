/* FaceLedger desktop UI */
(function () {
  'use strict';
  const { t, ago, fmtDate, fmtTime, fmtNum, digits, relDay } = I18N;
  const M = FLMoney;
  const esc = Receipts.esc;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const fmt = (p, sym = true) => M.format(p || 0, { lang: I18N.getLang(), symbol: sym ? '৳' : '' });
  /** A big amount in words under the figure (reports, statements): "১ লাখ ২৫ হাজার" */
  const bigW = (p) => { const w = I18N.bigWords(p); return w && !amountsHidden() ? `<small class="bigw">${w}</small>` : ''; };
  // feather-style line icons for the ERPNext-style sidebar
  const NAV_ICONS = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/></svg>',
    khata: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H19a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H5.5A1.5 1.5 0 0 1 4 19.5z"/><path d="M4 17.5h16M8 7h7M8 11h5"/></svg>',
    sell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>',
    counter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>',
    customers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    reports: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><rect x="7" y="11" width="3" height="6"/><rect x="12" y="7" width="3" height="10"/><rect x="17" y="13" width="3" height="4"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  };
  // Android app: keep watching the counter in the background and behind the lock screen
  const NATIVE = !!(window.fl && window.fl.nativeDevice);
  const keepWatching = () => !!(window.fl && window.fl.watchInBackground && window.fl.watchInBackground());
  const amountsHidden = () => !!(S.app && S.app.local && S.app.local.hideAmounts);
  const highDueThreshold = () => Number((S.settings && S.settings.counter && S.settings.counter.highDue) || 0) || 0;
  const tagChips = (tags) => (tags || '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => `<span class="chip ${x === 'bad-debt' ? 'owes' : x === 'vip' ? 'vip' : 'tag'}">${x === 'vip' ? t('tag_vip') : x === 'bad-debt' ? t('tag_bad') : esc(x)}</span>`).join(' ');
  // masked money for lists (no per-row reveal); `reveal` lets the open customer card show the real figure
  const amt = (p, sym = true) => `<span class="amt">${fmt(p, sym)}</span>`;
  const fmtDue = (p, reveal) => (amountsHidden() && !reveal ? '•••' : fmt(p));
  const noteText = (n) => (n === 'Opening due' ? t('opening_due_note') : n === 'Adjustment' ? t('tx_adjust') : n === '#change' ? t('note_change_kept') : n === '#change-back' ? '' : n);
  const visitsText = (n) => (n === 1 ? t('visit_one') : t('visits', { n }));
  /**
   * ONE letter for an avatar: the first letter of the name, kept whole — a Bangla conjunct (ক্ষ, ন্দ) stays
   * together; never two letters.
   */
  const initials = (n) => {
    const str = String(n || '').normalize('NFC').replace(/^[^\p{L}\p{N}]+/u, '');
    if (!str) return '?';
    const ch = [...str]; let out = ch[0], i = 1;
    // a conjunct stays whole (ক + ্ + ষ = ক্ষ, with its nukta: ড়); vowel signs are dropped so it reads as a letter (কি → ক)
    while (i < ch.length && (/[\u09BC\u0981\u200D]/u.test(ch[i]) || (ch[i] === '\u09CD' && i + 1 < ch.length && /\p{L}/u.test(ch[i + 1])) || (/\u09CD$/.test(out) && /\p{L}/u.test(ch[i])))) out += ch[i++];
    out = out.replace(/\u0981$/, '');
    return out.toUpperCase();
  };
  // 8 avatar colours (white letters read on all of them, day and night); stable per customer
  const AV_COLORS = ['#1E3A5F', '#B45309', '#047857', '#7C3AED', '#BE123C', '#0E7490', '#4D7C0F', '#9D174D'];
  // b069: page numbers (পাতা নং) — the badge, and searching by page first
  const pageBadge = (c) => (c && c.page_no ? `<span class="pg-badge" aria-label="${t('page_word')} ${locDigits(c.page_no)}">${locDigits(c.page_no)}</span>` : '');
  /** "২৭" / "27" (digits only, up to 5 — pages go to 99999) → 27; anything else → null */
  const pageQ = (q) => { const a = String(q || '').trim().replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))); return /^\d{1,5}$/.test(a) ? +a : null; };
  /** exact page-number matches first, then the usual name / phone matches */
  const pageFirst = (list, q, match) => { const n = pageQ(q); const exact = n ? list.filter((c) => c.page_no === n) : []; return exact.concat(list.filter((c) => !exact.includes(c) && match(c))); };
  const avColor = (id) => { let h = 0; for (const ch of String(id || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return AV_COLORS[h % AV_COLORS.length]; };
  const DAY = 86400000;
  const OFFLINE = window.fl.platform === 'offline';
  const WEB = window.fl.platform === 'web' || OFFLINE;
  const ONLINE_WEB = window.fl.platform === 'web'; // only the web app reads CCTV through a paired bridge
  // FaceLedger Online: the same on-device app, but the shop logs in with a mobile number and password and the
  // licence (with its plan) comes from the server. Shop data stays on the device.
  const isOnline = () => !!(S.app && S.app.online);
  const KEYED = () => OFFLINE && !isOnline(); // the edition licensed with seller keys
  // Phone layout (the Android app, or any phone browser): bottom tabs in portrait, a side rail in landscape.
  const PHONE = !!((window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())
    || (/Android|iPhone|iPod/i.test(navigator.userAgent) && Math.min(screen.width, screen.height) < 600));
  document.documentElement.classList.toggle('phone', PHONE);
  const ICON = {
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M12 7.500 16.500 10v5L12 17.500 7.500 15v-5z" stroke-width="1.600"/><path d="M7.500 10 12 12.500l4.500-2.500M12 12.500v5" stroke-width="1.600"/></svg>',
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
    logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.2l1.5-2h5.6l1.5 2h2.2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/><circle cx="12" cy="12.8" r="3.4"/></svg>',
    image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.7"/><path d="m20.5 15.5-5-5-8.5 9"/></svg>',
    scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 8v8M10 8v8M13 8v8M16 8v8" stroke-width="1.6"/><path d="M3 12h18" stroke="#e5484d" stroke-width="1.6"/></svg>',
  };

  const S = {
    app: null, customers: [], byId: new Map(), photos: new Map(), products: [], settings: null,
    tab: 'counter', current: null, live: false, flash: false, detail: null,
    q: '', onlyDue: false, sort: 'due', unknown: null, faceCounts: {}, settingsTab: 'about',
    rep: { preset: 'today', from: null, to: null, data: null }, lastVisitCall: new Map(), lastVisit: new Map(),
    visionState: 'loading', update: null, screen: '', revealDetail: false, hideGettingStarted: false,
  };
  let vision = null;
  if (NATIVE) {
    window.fl.notify = (o) => window.fl.call('device.notify', o).catch(() => {});
    window.fl.on('open-customer', (id) => {
      if (!S.app || S.screen !== 'main') { S.pendingOpen = id; return; }
      if (!id) { setTab('counter'); return; } // "new face" alert: just show the counter
      if (S.app.locked) { S.pendingOpen = id; return; }
      setTab('counter'); showCustomer(id, false, false);
    });
    window.fl.on('open-screen', () => { if (S.app && S.screen === 'main' && !S.app.locked) takePendingOpen(); });
  }

  // ---------- basics ----------
  // Every number field (price, qty, amount, phone, discount, stock…) takes Bangla digits from a Bangla
  // keyboard: they become 0-9 as they are typed (same length, so the cursor stays put). Decimal fields
  // also take the Bangla full stop "।" / "৷" as the decimal point.
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!el || el.tagName !== 'INPUT') return;
    const im = el.getAttribute('inputmode');
    if (im !== 'numeric' && im !== 'decimal' && im !== 'tel') return;
    let v = FLMoney.bnToAsciiDigits(el.value);
    if (im === 'decimal') v = v.replace(/[।৷]/g, '.');
    if (v === el.value) return;
    let pos = null; try { pos = el.selectionStart; } catch (x) { /* not a text field */ }
    el.value = v;
    if (pos != null) try { el.setSelectionRange(pos, pos); } catch (x) {}
  }, true);

  function toast(msg, kind) {
    const el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = window.I18N.tErr(msg); // (a message straight from the records engine, in the app's language)
    $('#toasts').appendChild(el);
    setTimeout(() => el.remove(), kind === 'bad' ? 5000 : 3000);
  }
  async function call(name, args, { quiet } = {}) {
    try { return await fl.call(name, args); }
    catch (e) {
      if (e.code === 'not_logged_in') refreshState();
      if (!quiet) toast(e.message || t('err_generic'), 'bad');
      throw e;
    }
  }
  const can = (p) => !!(S.app && S.app.permissions && S.app.permissions[p]);
  // ---------- the logo: the name lockup (Bangla / English, light / night) and the small icon ----------
  const BRAND_SVG = window.FL_BRAND_SVG || {};
  /** The FaceLedger lockup, as the shop sees it now: Bangla or English, light or night. (Filled in by the
   *  watcher below, so any screen can just put lockupHtml() in its markup.) */
  const lockupHtml = (cls) => `<img class="brand-lockup ${cls || ''}" data-lockup alt="FaceLedger" decoding="async">`;
  const lockupKey = () => `brand/lockup_${I18N.getLang() === 'bn' ? 'bn' : 'en'}_${document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'}.png`;
  async function fillLockups(all) {
    const imgs = [...document.querySelectorAll('img[data-lockup]')].filter((i) => all || i.dataset.key !== lockupKey());
    if (!imgs.length) return;
    const key = lockupKey();
    let url = null;
    try { if (window.FLAssets && FLAssets.has('brand')) url = await FLAssets.blobUrl(key, 'image/png'); } catch (e) { url = null; }
    for (const i of imgs) {
      if (url) { i.src = url; i.dataset.key = key; i.classList.remove('as-text'); }
      else if (!i.dataset.key) { i.dataset.key = 'text'; i.replaceWith(Object.assign(document.createElement('div'), { className: 'ob-word', innerHTML: 'Face<span>Ledger</span>' })); }
    }
  }
  /** The small logo (icon_primary): header and the receipt shown on screen. */
  const brandIcon = (size = 24, cls = '') => (BRAND_SVG.primary ? `<span class="brand-ic ${cls}" style="width:${size}px;height:${size}px" aria-hidden="true">${BRAND_SVG.primary}</span>` : '');
  new MutationObserver(() => fillLockups(false)).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-theme', 'lang'] });
  // Feature gating by licence tier. Only the offline edition is tiered; other editions get everything.
  // Before the licence loads (features unknown) nothing is hidden, so the UI never flickers items away.
  const hasFeature = (f) => { const ft = S.app && S.app.licence && S.app.licence.features; return !OFFLINE || !ft ? true : !!ft[f]; };
  const avatar = (c, cls = 'av') => {
    const ph = c && getPhoto(c);
    if (ph) return `<img class="${cls}" src="${esc(ph)}" alt="">`;
    if (c && c.quick && !(c.name || '').trim()) return `<span class="${cls} anon q">?</span>`;
    return `<span class="${cls} letter" style="background:${avColor((c && (c.id || c.name)) || '')}">${esc(initials(c && c.name))}</span>`;
  };
  async function refreshState() { S.app = await fl.call('app.state'); I18N.setLang(S.app.local.lang); applyTheme(); route(); }
  // ---------- on-screen keyboard: <html class="kb-open"> while it is up (sheets hide their dock then) ----------
  (function watchKeyboard() {
    const vv = window.visualViewport, h = () => Math.round(vv ? vv.height : window.innerHeight);
    const typing = (el) => !!el && ((/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/^(checkbox|radio|button|submit|range|color|file)$/i.test(el.type || '')) || el.isContentEditable);
    let base = h();
    const check = () => {
      const ed = typing(document.activeElement);
      if (!ed) base = h(); // keyboard down: remember the full height
      const open = ed && base - h() > 120;
      if (open === document.documentElement.classList.contains('kb-open')) return;
      document.documentElement.classList.toggle('kb-open', open);
      if (open) setTimeout(() => { const a = document.activeElement, box = a && a.closest && a.closest('.it, .qb-quick, label'); if (box) box.scrollIntoView({ block: 'nearest' }); }, 60);
    };
    if (vv) vv.addEventListener('resize', check);
    window.addEventListener('resize', check);
    document.addEventListener('focusin', () => setTimeout(check, 80));
    document.addEventListener('focusout', () => setTimeout(check, 80));
  })();

  function applyTheme() {
    const pref = (S.app && S.app.local && S.app.local.theme) || 'auto';
    const dark = pref === 'dark' || (pref === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const ts = (S.app && S.app.local && S.app.local.textSize) || 'm';
    { const nts = ['s', 'm', 'l'].includes(ts) ? ts : 'm'; if (document.documentElement.dataset.ts !== nts) { document.documentElement.dataset.ts = nts; if (typeof vnSettle === 'function') vnSettle(); } } // text size: everything scales, tap targets too (b102: the mic is placed again)
    if (NATIVE) { // Android: paint the window behind the page in the same colour (no black before the page draws)
      try {
        const c = getComputedStyle(document.body || document.documentElement).backgroundColor.match(/\d+/g) || [245, 245, 245];
        const hex = '#' + c.slice(0, 3).map((v) => (+v).toString(16).padStart(2, '0')).join('');
        if (hex !== S.nativeBg) { S.nativeBg = hex; fl.call('device.setBackground', { color: hex }).catch(() => {}); }
      } catch (e) { /* not the Android app */ }
    }
  }
  if (window.matchMedia) { try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme()); } catch (e) {} }

  // photos are fetched lazily and cached by customer version
  const photoQueue = new Set();
  let photoTimer = null;
  function getPhoto(c) {
    const p = S.photos.get(c.id);
    if (!p || p.v !== c.updated_at) {
      if (c.has_photo === 0) return '';
      photoQueue.add(c.id);
      clearTimeout(photoTimer);
      photoTimer = setTimeout(flushPhotos, 30);
    }
    return p ? p.photo : '';
  }
  async function flushPhotos() {
    const ids = [...photoQueue]; photoQueue.clear();
    if (!ids.length) return;
    try {
      const res = await fl.call('svc.photos', { ids });
      let changed = false;
      for (const [id, v] of Object.entries(res)) { const old = S.photos.get(id); if (!old || old.photo !== v.photo || old.v !== v.v) changed = true; S.photos.set(id, v); }
      if (changed) { renderArrivals(); renderCustomerList(); renderDetail(); }
    } catch (e) {}
  }

  // ---------- routing ----------
  function screenOf(a) {
    if (!a) return '';
    if (!a.activated) return 'activate';
    if (a.offline && a.licence && a.licence.state === 'none') return 'licence';
    if (a.ownerSetup) return 'setup';
    if (!a.me) return 'login';
    return 'main';
  }
  function route() {
    const scr = screenOf(S.app);
    if (scr !== S.screen) {
      if (scr === 'main' && (S.screen === 'bio-check' || S.screen === 'bio-offer')) return; // the fingerprint offer is up
      if (S.screen === 'main') teardownMain();
      // FaceLedger Online: once per device, before the app opens, offer fingerprint unlock (phones that have it)
      if (scr === 'main' && isOnline() && NATIVE && !S.bioChecked && !bioOffered()) {
        S.bioChecked = true; S.screen = 'bio-check';
        maybeOfferFingerprint().then((shown) => { if (!shown && S.screen === 'bio-check') { S.screen = ''; route(); } });
        return;
      }
      S.screen = scr;
      if (scr === 'activate') renderActivation();
      else if (scr === 'licence') renderLicence();
      else if (scr === 'setup') renderSetup();
      else if (scr === 'login') renderLogin();
      else buildMain();
      // b102: "অনলাইন ব্যাকআপ থেকে ফেরান" on the recovery screen — once this phone is signed in again, the restore list
      if (scr === 'setup' || scr === 'main') { let rc = null; try { rc = localStorage.getItem('fl.recoverCloud'); if (rc) localStorage.removeItem('fl.recoverCloud'); } catch (e) { rc = null; } if (rc) setTimeout(() => cloudRestoreFlow(), 700); }
    } else if (scr === 'main') {
      updateChrome();
    }
  }

  // ---------- activation / setup / login ----------
  function langSwitch() {
    return `<div class="lang-switch"><button type="button" data-lang="bn">বাংলা</button><button type="button" data-lang="en">English</button></div>`;
  }
  function wireLang(root) {
    $$('[data-lang]', root).forEach((b) => (b.onclick = async () => { await fl.call('local.set', { lang: b.dataset.lang }); S.app.local.lang = b.dataset.lang; I18N.setLang(b.dataset.lang); S.screen = ''; route(); }));
  }

  // ======================================================================================
  // FaceLedger Online: welcome, log in, open a new shop (2 steps), set a PIN, fingerprint offer.
  // The account is a Bangladesh mobile number + password. No email anywhere.
  // ======================================================================================
  const SUPPORT_TEL = '+8801344472497', SUPPORT_NUM = '01344-472497';
  const supportShown = () => (I18N.getLang() === 'bn' ? digits(SUPPORT_NUM) : SUPPORT_NUM); // ০১৩৪৪-৪৭২৪৯৭ in Bangla
  const OI = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const OB_ICON = {
    book: OI('<path d="M4 19.5A2.500 2.500 0 0 1 6.500 17H20"/><path d="M6.500 2H20v20H6.500A2.500 2.500 0 0 1 4 19.500v-15A2.500 2.500 0 0 1 6.500 2z"/><path d="M9 7h7M9 11h5"/>'),
    face: OI('<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M8 14s1.500 2 4 2 4-2 4-2"/><path d="M9 9h.01"/><path d="M15 9h.01"/>'),
    call: OI('<path d="M22 16.920v3a2 2 0 0 1-2.180 2 19.790 19.790 0 0 1-8.630-3.070 19.500 19.500 0 0 1-6-6 19.790 19.790 0 0 1-3.070-8.670A2 2 0 0 1 4.110 2h3a2 2 0 0 1 2 1.720c.127.960.361 1.903.700 2.810a2 2 0 0 1-.450 2.110L8.090 9.910a16 16 0 0 0 6 6l1.270-1.270a2 2 0 0 1 2.110-.450c.907.339 1.850.573 2.810.700A2 2 0 0 1 22 16.920z"/>'),
    mobile: OI('<rect x="6" y="2" width="12" height="20" rx="2.500"/><path d="M11 18h2"/>'),
    headset: OI('<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>'),
    store: OI('<path d="M4 9v11h16V9"/><path d="M3 9l1.500-5h15L21 9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M9.500 20v-5.500h5V20"/>'),
    user: OI('<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'),
    lock: OI('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
    chev: OI('<path d="M9 18l6-6-6-6"/>'),
    back: OI('<path d="M15 18l-6-6 6-6"/>'),
    login: OI('<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="M10 17l5-5-5-5"/><path d="M15 12H3"/>'),
    check: OI('<path d="M20 6L9 17l-5-5"/>'),
    info: OI('<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.500h.01"/>'),
    finger: OI('<path d="M12 10a2 2 0 0 0-2 2c0 1.020-.100 2.510-.260 4"/><path d="M14 13.120c0 2.380 0 6.380-1 8.880"/><path d="M17.290 21.020c.120-.600.430-2.300.500-3.020"/><path d="M2 12a10 10 0 0 1 18-6"/><path d="M2 16h.01"/><path d="M21.800 16c.200-2 .131-5.354 0-6"/><path d="M5 19.500C5.500 18 6 15 6 12a6 6 0 0 1 .340-2"/><path d="M8.650 22c.210-.660.450-1.320.570-2"/><path d="M9 6.800a6 6 0 0 1 9 5.200v2"/>'),
  };
  /** A phone number on screen: 01711-223344, in Bangla digits in Bangla (unless the owner chose 0-9). Never for dialling. */
  const showPhone = (p) => { const s = FLPhone.displayBD(p) || String(p || ''); return I18N.getLang() === 'bn' && (S.app && S.app.local && S.app.local.phoneDigits) !== 'en' ? digits(s) : s; };
  const fmtPhone = (p) => esc(showPhone(p)); // safe to put into the page
  const telA = (cls, inner) => `<a class="${cls}" href="tel:${SUPPORT_TEL}">${inner}</a>`;
  const obLang = () => `<div class="ob-lang" role="group"><button type="button" data-lang="bn" class="${I18N.getLang() === 'bn' ? 'on' : ''}">বাংলা</button><button type="button" data-lang="en" class="${I18N.getLang() === 'en' ? 'on' : ''}">English</button></div>`;
  const obHelp = (key) => `<div class="ob-help">${telA('ob-helprow', `<span class="ob-hi">${OB_ICON.headset}</span><span>${t(key, { n: `<b>${supportShown()}</b>` })}</span>`)}</div>`;
  const obField = ({ name, label, icon, type = 'text', value = '', ph = '', attrs = '', eye = false }) => `<label class="ob-f${eye ? ' has-eye' : ''}" data-f="${name}"><span class="ob-l">${label}</span>
    <span class="ob-inp"><i>${OB_ICON[icon]}</i><input name="${name}" type="${type}" value="${esc(value)}" placeholder="${esc(ph)}" ${attrs}>${eye ? `<button type="button" class="ob-eye" data-eye="${name}" aria-label="${t('ob_show_pw')}" aria-pressed="false">${t('pw_show')}</button>` : ''}</span>
    <span class="ob-e" data-e="${name}" role="alert"></span></label>`;
  const authState = () => (S.auth || (S.auth = { view: 'welcome', phone: '', shop: '', owner: '', loginPhone: '', device: '' }));
  const deviceName = () => { let d = authState().device; if (!d) { try { d = localStorage.getItem('fl.deviceName') || ''; } catch (e) { d = ''; } } return d || t('ol_device_phone'); };
  // the server's error codes, in the chosen language; the server's own words only for a code the app does not know
  function authMsg(err) {
    const map = { bad_credentials: 'ob_bad_login', bad_phone: 'ob_bad_phone', invalid: 'ob_invalid', locked: 'ob_locked', offline: 'ob_offline', suspended: 'ob_suspended', device_limit: 'ob_device_limit',
      phone_taken: 'ob_taken', trial_used: 'ob_trial_used', signup_limit: 'ob_signup_limit', signup_closed: 'ob_signup_closed', short_password: 'ob_pw_short', bad_signature: 'ob_bad_server' };
    if (err && err.code === 'other_shop') return t('ob_other_shop', { n: fmtPhone((S.app.account || {}).phone) });
    const k = map[err && err.code];
    return k ? t(k) : ((err && err.message) || t('ob_failed'));
  }
  // Android's back button and the on-screen "Back" both go one step back inside these screens
  // (step 2 -> step 1 -> welcome) instead of leaving the app.
  const authParent = (v) => (v === 'signup2' ? 'signup1' : 'welcome');
  const authGuard = () => { try { if (!(history.state && history.state.flAuth)) history.pushState({ flAuth: 1 }, ''); } catch (e) { /* file:// in some browsers */ } };
  function authBack() {
    let guarded = false;
    try { guarded = !!(history.state && history.state.flAuth); } catch (e) { guarded = false; }
    if (guarded) history.back(); // -> popstate below
    else authStepBack();
  }
  function authStepBack() {
    if (S.authKeep) { try { S.authKeep(); } catch (e) { /* screen already gone */ } }
    goAuth(authParent(authState().view));
  }
  window.addEventListener('popstate', () => {
    if (!S.app || S.screen !== 'activate' || !isOnline()) return;
    if ($('#dlg') && $('#dlg').open) { closeDialog(); authGuard(); return; } // back closes the sheet first
    if (authState().view !== 'welcome') authStepBack();
  });
  // one screen: brings the active field above the keyboard, wires the language pill, eye buttons and field errors
  function obMount(html, { keep } = {}) {
    $('#root').innerHTML = `<div class="ob"><div class="ob-in">${html}</div></div>`;
    const root = $('#root .ob');
    $$('[data-lang]', root).forEach((b) => (b.onclick = async () => {
      if (keep) keep();
      await fl.call('local.set', { lang: b.dataset.lang }); S.app.local.lang = b.dataset.lang; I18N.setLang(b.dataset.lang); S.screen = ''; route();
    }));
    $$('[data-eye]', root).forEach((b) => (b.onclick = () => {
      const inp = root.querySelector(`input[name="${b.dataset.eye}"]`), show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      b.textContent = t(show ? 'pw_hide' : 'pw_show'); // (b081: words, no eye icon)
      b.setAttribute('aria-pressed', String(show)); b.setAttribute('aria-label', t(show ? 'ob_hide_pw' : 'ob_show_pw'));
      inp.focus();
    }));
    // the keyboard must not hide the field being typed in, or the main button under it
    $$('input', root).forEach((inp) => inp.addEventListener('focus', () => setTimeout(() => {
      const btn = root.querySelector('.ob-main');
      try { (btn || inp).scrollIntoView({ block: 'nearest' }); inp.scrollIntoView({ block: 'center' }); } catch (e) { /* old WebView */ }
    }, 250)));
    $$('input', root).forEach((inp) => inp.addEventListener('input', () => obErr(inp.name, '')));
    return root;
  }
  function obErr(name, msg) {
    const f = $(`#root .ob [data-f="${name}"]`), e = $(`#root .ob [data-e="${name}"]`);
    if (e) e.textContent = msg || '';
    if (f) f.classList.toggle('bad', !!msg);
    return !msg;
  }
  const obBusy = (btn, on, label) => { btn.disabled = on; btn.classList.toggle('busy', on); if (label) btn.textContent = label; };
  function goAuth(view, patch) { Object.assign(authState(), patch || {}, { view }); S.authKeep = null; renderAuth(); if (authState().view !== 'welcome') authGuard(); }

  function renderAuth() {
    const a = authState();
    // a new phone: choose the language first (Bangla preselected, whatever the phone's own language)
    if (a.view === 'welcome' && !S.app.local.langChosen && !(S.app.account || {}).phone) return renderLangChoice();
    if (a.view === 'login') return renderLoginScreen();
    if (a.view === 'signup1' && !S.signupClosed) return renderSignup1();
    if (a.view === 'signup2' && !S.signupClosed) return renderSignup2();
    return renderWelcomeScreen();
  }

  // ---- first launch: ভাষা বেছে নিন / Choose language (both languages on screen; Bangla preselected) ----
  function renderLangChoice() {
    const B = I18N.dict.bn, E = I18N.dict.en;
    let pick = 'bn';
    const card = (l, name, sub) => `<button type="button" class="lang-card" data-pick="${l}" aria-pressed="false"><span class="lc-t"><b lang="${l}">${name}</b><small lang="${l}">${sub}</small></span><span class="lc-tick">${OB_ICON.check}</span></button>`;
    obMount(`<header class="ob-top">${lockupHtml('ob-lockup')}</header>
      <h1 class="ob-h1 lang-h"><span lang="bn">${B.lang_pick_title}</span> <span class="lang-sep">/</span> <span lang="en">${E.lang_pick_title}</span></h1>
      <div class="lang-cards">${card('bn', 'বাংলা', B.lang_bn_sub)}${card('en', 'English', E.lang_en_sub)}</div>
      <button type="button" class="ob-main" id="langGo"></button>
      <p class="lang-later" id="langLater"></p>`);
    const show = () => {
      $$('.lang-card').forEach((c) => { const on = c.dataset.pick === pick; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); });
      const D = pick === 'bn' ? B : E;
      $('#langGo').textContent = D.lang_continue; $('#langLater').textContent = D.lang_later;
      $('#langGo').lang = $('#langLater').lang = pick;
    };
    $$('.lang-card').forEach((c) => (c.onclick = () => { pick = c.dataset.pick; show(); }));
    $('#langGo').onclick = async () => {
      await fl.call('local.set', { lang: pick, langChosen: true });
      S.app.local.lang = pick; S.app.local.langChosen = true; I18N.setLang(pick); S.screen = ''; route();
    };
    show();
  }

  // ---- welcome: the first screen when not logged in ----
  function renderWelcomeScreen() {
    const acc = S.app.account || {};
    const benefit = (icon, key) => `<li><span class="ob-tile">${OB_ICON[icon]}</span><span>${t(key)}</span></li>`;
    const choice = (id, cls, icon, title, sub) => `<button type="button" class="ob-choice ${cls}" id="${id}"><span class="ob-ci">${OB_ICON[icon]}</span><span class="ob-ct"><b>${t(title)}</b><small>${t(sub)}</small></span><span class="ob-cc">${OB_ICON.chev}</span></button>`;
    obMount(`<header class="ob-top">${lockupHtml('ob-lockup')}${obLang()}</header>
      <h1 class="ob-h1">${t('ob_headline')}</h1><p class="ob-sub">${t('ob_subline')}</p>
      <ul class="ob-benefits">${benefit('book', 'ob_b1')}${benefit('face', 'ob_b2')}${benefit('call', 'ob_b3')}</ul>
      ${acc.signedOut === 'revoked' ? `<p class="ob-note bad" id="olNotice">${t('ol_removed')}</p>` : ''}
      ${S.authNotice ? `<p class="ob-note bad" id="obNotice">${esc(S.authNotice)}</p>` : ''}
      <div class="ob-choices">
        ${S.signupClosed ? '' : choice('obNew', 'primary', 'store', 'ob_new_shop', 'ob_new_shop_sub')}
        ${choice('obLogin', 'secondary', 'login', 'ob_login', 'ob_login_sub')}
      </div>
      ${obHelp('ob_help')}`);
    if ($('#obNew')) $('#obNew').onclick = () => goAuth('signup1');
    $('#obLogin').onclick = () => goAuth('login', { loginPhone: authState().loginPhone || FLPhone.displayBD(acc.phone || '') });
  }

  // ---- log in: mobile number + password ----
  function renderLoginScreen() {
    const a = authState();
    const root = obMount(`<header class="ob-top"><button type="button" class="ob-back" id="obBack">${OB_ICON.back}<span>${t('ob_back')}</span></button>${obLang()}</header>
      <h1 class="ob-h1">${t('ob_login')}</h1><p class="ob-sub">${t('ob_login_intro')}</p>
      <form id="actForm" class="ob-form" novalidate>
        ${obField({ name: 'phone', label: t('ob_mobile'), icon: 'mobile', type: 'tel', value: a.loginPhone || '', ph: '01XXXXXXXXX', attrs: 'inputmode="tel" autocomplete="username" maxlength="20" required' })}
        ${obField({ name: 'password', label: t('ol_password'), icon: 'lock', type: 'password', attrs: 'autocomplete="current-password" autocapitalize="off" spellcheck="false" required', eye: true })}
        <div class="ob-e ob-form-e" id="actErr" role="alert"></div>
        <button class="ob-main" id="obGo">${t('ol_btn')}</button>
        <button type="button" class="ob-link" id="obForgot">${t('ob_forgot')}</button>
      </form>
      ${S.signupClosed ? '' : `<div class="ob-or"><span>${t('ob_or')}</span></div>
      <button type="button" class="ob-choice outline" id="obNew"><span class="ob-ci">${OB_ICON.store}</span><span class="ob-ct"><b>${t('ob_new_shop')}</b><small>${t('ob_no_account')}</small></span><span class="ob-cc">${OB_ICON.chev}</span></button>`}
      <p class="ob-device">${t('ob_device', { name: `<span id="obDevName">${esc(deviceName())}</span>` })} · <button type="button" class="ob-link inline" id="obDevChange">${t('ob_change')}</button></p>`,
    { keep: () => { a.loginPhone = $('#actForm').phone.value; } });
    const f = $('#actForm');
    S.authKeep = () => { a.loginPhone = f.phone.value; };
    $('#obBack').onclick = authBack;
    if ($('#obNew')) $('#obNew').onclick = () => goAuth('signup1', { loginPhone: f.phone.value });
    $('#obForgot').onclick = forgotSheet;
    $('#obDevChange').onclick = () => openDialog({
      html: `<h2>${t('ob_device_title')}</h2><p class="muted">${t('ob_device_intro')}</p><label>${t('ob_device_label')}<input name="dev" maxlength="40" value="${esc(deviceName())}" autocomplete="off"></label>${foot()}`,
      onSubmit(d) { const v = d.dev.value.trim().slice(0, 40); a.device = v; try { v ? localStorage.setItem('fl.deviceName', v) : localStorage.removeItem('fl.deviceName'); } catch (e) { /* storage off */ } $('#obDevName').textContent = deviceName(); },
    });
    f.onsubmit = async (e) => {
      e.preventDefault();
      const btn = $('#obGo');
      $('#actErr').textContent = '';
      const phone = FLPhone.accountBD(f.phone.value);
      let ok = obErr('phone', phone ? '' : t('ob_bad_phone'));
      ok = obErr('password', f.password.value.trim() ? '' : t('ob_need_pw')) && ok;
      if (!ok) return;
      obBusy(btn, true, t('ol_working'));
      try {
        await fl.call('activation.activate', { phone, password: f.password.value.trim(), deviceName: deviceName() });
        f.password.value = ''; S.auth = null; S.authNotice = '';
        await refreshState();
      } catch (err) {
        const msg = authMsg(err);
        if (err.code === 'bad_credentials') obErr('password', msg); // under the field, in red
        else if (err.code === 'bad_phone') obErr('phone', msg);
        else $('#actErr').textContent = msg; // too many tries, no internet, suspended, device limit…
        obBusy(btn, false, t('ol_btn'));
      }
    };
    void root;
  }
  function forgotSheet() {
    openDialog({ html: `<div class="ob-sheet"><span class="ob-sheet-i">${OB_ICON.headset}</span><h2>${t('ob_forgot')}</h2><p>${t('ob_forgot_body')}</p>
      ${telA('ob-main ob-call', `${OB_ICON.call}<span>${t('ob_call', { n: supportShown() })}</span>`)}
      <button type="button" class="ob-link" data-close>${t('close')}</button></div>`, onOpen() { $('#dlg').classList.add('ob-small'); } }); // a small sheet, not a full page
  }

  // ---- open a new shop, step 1 of 2: shop, name, number ----
  const obSteps = (n, key) => `<div class="ob-steps" aria-label="${t(key)}"><div class="ob-bar"><i class="on"></i><i class="${n > 1 ? 'on' : ''}"></i></div><small>${t(key)}</small></div>`;
  function renderSignup1() {
    const a = authState();
    obMount(`<header class="ob-top"><button type="button" class="ob-back" id="obBack">${OB_ICON.back}<span>${t('ob_back')}</span></button>${obLang()}</header>
      ${obSteps(1, 'ob_step1')}
      <h1 class="ob-h1">${t('ob_new_shop')}</h1>
      <form id="suForm" class="ob-form" novalidate>
        ${obField({ name: 'shop', label: t('ob_shop'), icon: 'store', value: a.shop, ph: t('ob_shop_ph'), attrs: 'autocomplete="organization" maxlength="120" required' })}
        ${obField({ name: 'owner', label: t('ob_owner'), icon: 'user', value: a.owner, ph: t('ob_owner_ph'), attrs: 'autocomplete="name" maxlength="80" required' })}
        ${obField({ name: 'phone', label: t('ob_mobile'), icon: 'mobile', type: 'tel', value: a.phone, ph: '01XXXXXXXXX', attrs: 'inputmode="tel" autocomplete="tel" maxlength="20" required' })}
        <div class="ob-taken hidden" id="obTaken"><span>${t('ob_taken')}</span> <button type="button" class="ob-link inline strong" id="obTakenLogin">${t('ob_login_arrow')}</button></div>
        <p class="ob-info">${OB_ICON.info}<span>${t('ob_number_note')}</span></p>
        <div class="ob-e ob-form-e" id="suErr" role="alert"></div>
        <button class="ob-main" id="obNext">${t('ob_next')}</button>
      </form>
      <p class="ob-alt">${t('ob_have_account')} <button type="button" class="ob-link inline strong" id="obToLogin">${t('ob_login')}</button></p>`,
    { keep: () => save() });
    const f = $('#suForm'), btn = $('#obNext');
    const save = () => { a.shop = f.shop.value; a.owner = f.owner.value; a.phone = f.phone.value; };
    const toLogin = () => { save(); goAuth('login', { loginPhone: f.phone.value }); };
    S.authKeep = save;
    $('#obBack').onclick = authBack;
    $('#obToLogin').onclick = toLogin; $('#obTakenLogin').onclick = toLogin;
    // "number already used": red border + red box with "Log in ›"; Next stays off until the number changes
    const taken = (on) => {
      $('#obTaken').classList.toggle('hidden', !on);
      f.querySelector('[data-f="phone"]').classList.toggle('bad', on);
      f.querySelector('[data-f="phone"]').classList.toggle('taken', on);
      btn.disabled = on;
      a.takenPhone = on ? FLPhone.accountBD(f.phone.value) : '';
    };
    f.phone.addEventListener('input', () => { if (a.takenPhone && FLPhone.accountBD(f.phone.value) !== a.takenPhone) taken(false); else if (a.takenPhone) btn.disabled = true; });
    if (a.takenPhone && FLPhone.accountBD(a.phone) === a.takenPhone) taken(true);
    f.onsubmit = async (e) => {
      e.preventDefault();
      $('#suErr').textContent = '';
      const phone = FLPhone.accountBD(f.phone.value);
      let ok = obErr('shop', f.shop.value.trim() ? '' : t('ob_need_shop'));
      ok = obErr('owner', f.owner.value.trim() ? '' : t('ob_need_owner')) && ok;
      ok = obErr('phone', phone ? '' : t('ob_bad_phone')) && ok;
      if (!ok) return;
      save();
      obBusy(btn, true, t('ob_checking'));
      try {
        const r = await fl.call('activation.checkPhone', { phone });
        obBusy(btn, false, t('ob_next'));
        if (!r.available) { taken(true); return; }
        // a "verify this number" step can be put here later, between step 1 and step 2
        goAuth('signup2', { phone: f.phone.value });
      } catch (err) {
        obBusy(btn, false, t('ob_next'));
        if (err.code === 'signup_closed') { S.signupClosed = true; S.authNotice = authMsg(err); goAuth('welcome'); return; }
        if (err.code === 'bad_phone') obErr('phone', authMsg(err));
        else $('#suErr').textContent = err.code === 'signup_limit' ? t('ob_lookup_limit') : authMsg(err); // checking numbers too often is not "too many shops"
      }
    };
  }

  // ---- open a new shop, step 2 of 2: password ----
  function renderSignup2() {
    const a = authState();
    const phone = FLPhone.accountBD(a.phone);
    if (!phone) return goAuth('signup1');
    obMount(`<header class="ob-top"><button type="button" class="ob-back" id="obBack">${OB_ICON.back}<span>${t('ob_back')}</span></button>${obLang()}</header>
      ${obSteps(2, 'ob_step2')}
      <h1 class="ob-h1">${t('ob_set_pw')}</h1>
      <div class="ob-numbox"><div><small>${t('ob_your_number')}</small><b id="obNum">${fmtPhone(phone)}</b></div><button type="button" class="ob-link inline strong" id="obChange">${t('ob_change')}</button></div>
      <p class="ob-sub">${t('ob_need_later')}</p>
      <form id="suForm2" class="ob-form" novalidate>
        ${obField({ name: 'password', label: t('ol_password'), icon: 'lock', type: 'password', attrs: 'autocomplete="new-password" autocapitalize="off" spellcheck="false" required', eye: true })}
        <p class="ob-hint">${t('ob_pw_hint')}</p>
        ${obField({ name: 'password2', label: t('ob_pw_again'), icon: 'lock', type: 'password', attrs: 'autocomplete="new-password" autocapitalize="off" spellcheck="false" required', eye: true })}
        <div class="ob-e ob-form-e" id="suErr" role="alert"></div>
        <div class="ob-taken hidden" id="obTaken"><span>${t('ob_taken')}</span> <button type="button" class="ob-link inline strong" id="obTakenLogin">${t('ob_login_arrow')}</button></div>
        <button class="ob-main" id="obCreate">${t('ob_open_shop')}</button>
      </form>
      ${obHelp('ob_help_pw')}`);
    const f = $('#suForm2'), btn = $('#obCreate');
    // back to step 1: what was typed there is kept
    $('#obBack').onclick = authBack; $('#obChange').onclick = authBack;
    $('#obTakenLogin').onclick = () => goAuth('login', { loginPhone: a.phone });
    f.onsubmit = async (e) => {
      e.preventDefault();
      $('#suErr').textContent = ''; $('#obTaken').classList.add('hidden');
      const pw1 = f.password.value.trim(), pw2 = f.password2.value.trim(); // spaces at the ends are not part of a password (the server drops them too)
      let ok = obErr('password', pw1.length >= 6 ? '' : t('ob_pw_short'));
      ok = obErr('password2', pw1 === pw2 ? '' : t('ob_pw_mismatch')) && ok;
      if (!ok) return;
      obBusy(btn, true, t('ob_opening'));
      try {
        await fl.call('activation.signup', { shopName: a.shop.trim(), ownerName: a.owner.trim(), phone, password: pw1, deviceName: deviceName() });
        f.password.value = f.password2.value = ''; S.auth = null; S.authNotice = '';
        await refreshState(); // -> set a PIN
      } catch (err) {
        obBusy(btn, false, t('ob_open_shop'));
        if (err.code === 'signup_closed') { S.signupClosed = true; S.authNotice = authMsg(err); goAuth('welcome'); return; }
        if (err.code === 'phone_taken' || err.code === 'trial_used') { // someone took the number meanwhile, or this phone already had its trial
          $('#obTaken span').textContent = authMsg(err); $('#obTaken').classList.remove('hidden');
          if (err.code === 'phone_taken') a.takenPhone = phone;
          return;
        }
        if (err.code === 'short_password') obErr('password', authMsg(err)); else $('#suErr').textContent = authMsg(err);
      }
    };
  }

  // ---- after sign-up, or the first login on a device: set the PIN (shop and owner name are already known) ----
  function renderPinSetup() {
    const acc = S.app.account || {}, created = acc.created;
    const needName = !String(acc.ownerName || '').trim(); // only when the server did not send the owner's name
    const boxes = (name, label) => `<label class="ob-pin" data-f="${name}"><span class="ob-l">${label}</span>
      <span class="ob-pinrow"><input name="${name}" type="text" inputmode="numeric" pattern="\\d*" maxlength="4" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="${name === 'pin' ? 'next' : 'done'}" aria-label="${label}"><span class="ob-boxes" aria-hidden="true"><i></i><i></i><i></i><i></i></span></span>
      <span class="ob-e" data-e="${name}" role="alert"></span></label>`;
    obMount(`<header class="ob-top">${lockupHtml('ob-lockup')}${obLang()}</header>
      ${created ? `<div class="ob-okbar" id="obCreated">${OB_ICON.check}<span><b>${t('ob_created')}</b>${created.trialDays > 0 ? `<small>${t('ob_trial', { n: created.trialDays })}</small>` : ''}</span></div>` : ''}
      <h1 class="ob-h1">${t('ob_pin_title')}</h1><p class="ob-sub">${t('ob_pin_body')}</p>
      <form id="setupForm" class="ob-form" novalidate>
        ${needName ? obField({ name: 'name', label: t('ob_owner'), icon: 'user', ph: t('ob_owner_ph'), attrs: 'autocomplete="name" maxlength="80" required' }) : ''}
        ${boxes('pin', t('ob_pin'))}${boxes('pin2', t('ob_pin_again'))}
        <div class="ob-e ob-form-e" id="setupErr" role="alert"></div>
        <button class="ob-main primary" id="obSavePin">${t('ob_save_pin')}</button>
      </form>`, { keep: () => {} });
    const f = $('#setupForm');
    const paint = (inp) => {
      const v = inp.value.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/\D/g, '').slice(0, 4);
      if (v !== inp.value) inp.value = v;
      const cells = inp.parentNode.querySelectorAll('.ob-boxes i');
      cells.forEach((c, i) => { c.className = (i < v.length ? 'full' : '') + (document.activeElement === inp && i === Math.min(v.length, 3) ? ' cur' : ''); });
    };
    for (const inp of [f.pin, f.pin2]) {
      for (const ev of ['input', 'focus', 'blur']) inp.addEventListener(ev, () => paint(inp));
      paint(inp);
    }
    f.pin.addEventListener('input', () => { if (f.pin.value.length === 4) f.pin2.focus(); });
    f.onsubmit = async (e) => {
      e.preventDefault();
      $('#setupErr').textContent = '';
      paint(f.pin); paint(f.pin2);
      let ok = needName ? obErr('name', f.name.value.trim() ? '' : t('ob_need_owner')) : true;
      ok = obErr('pin', /^\d{4}$/.test(f.pin.value) ? '' : t('ob_pin_4')) && ok;
      ok = ok && obErr('pin2', f.pin.value === f.pin2.value ? '' : t('pin_mismatch'));
      if (!ok) return;
      const btn = $('#obSavePin'), pin = f.pin.value;
      obBusy(btn, true);
      try {
        await fl.call('auth.setupOwner', { name: needName ? f.name.value.trim() : '', pin });
        S.pinJustSet = pin; S.bioOfferDue = true; // offer the fingerprint once, right after the PIN
        await refreshState();
      } catch (err) { $('#setupErr').textContent = err.message; obBusy(btn, false); }
    };
  }

  // ---- "Unlock with fingerprint?": once, only on a phone with a sensor and a fingerprint saved ----
  const bioOffered = () => { try { return localStorage.getItem('fl.bioOffered') === '1'; } catch (e) { return true; } };
  const bioOfferDone = () => { S.bioOfferDue = false; S.pinJustSet = ''; try { localStorage.setItem('fl.bioOffered', '1'); } catch (e) { /* storage off */ } };
  /** Resolves true when the offer screen is being shown (the caller must not build the app yet). */
  async function maybeOfferFingerprint() {
    if (!isOnline() || !NATIVE || bioOffered() || !S.app.me || S.app.locked) { S.pinJustSet = ''; return false; }
    let st = null;
    try { st = await fl.call('bio.status'); } catch (e) { st = null; }
    if (S.screen !== 'bio-check') return false; // the screen moved on while the phone was asked
    // no sensor, or no fingerprint saved on the phone: no screen at all (it may be offered when one is added later)
    if (!st || !st.supported || !st.allowed) { S.pinJustSet = ''; return false; }
    if (st.enabled) { bioOfferDone(); return false; }
    S.screen = 'bio-offer';
    const tick = (key) => `<li>${OB_ICON.check}<span>${t(key)}</span></li>`;
    $('#root').innerHTML = `<div class="ob"><div class="ob-in ob-center">
      <span class="ob-fp">${OB_ICON.finger}</span>
      <h1 class="ob-h1">${t('ob_fp_title')}</h1><p class="ob-sub">${t('ob_fp_body')}</p>
      <ul class="ob-ticks">${tick('ob_fp_t1')}${tick('ob_fp_t2')}</ul>
      <div class="ob-e ob-form-e" id="fpErr" role="alert"></div>
      <button type="button" class="ob-main" id="fpOn">${t('ob_fp_on')}</button>
      <button type="button" class="ob-link" id="fpLater">${t('ob_fp_later')}</button></div></div>`;
    const leave = () => { bioOfferDone(); S.screen = ''; route(); };
    $('#fpLater').onclick = leave;
    $('#fpOn').onclick = async () => {
      const btn = $('#fpOn');
      const enable = (pin) => fl.call('bio.enable', { pin, ...bioTexts() }); // the existing "turn on" flow
      obBusy(btn, true);
      try {
        let res = null;
        if (S.pinJustSet) res = await enable(S.pinJustSet);
        else await askPin(t('bio_unlock'), async (pin) => { res = await enable(pin); });
        if (res && res.result === 'ok') { toast(t('bio_on_done')); leave(); return; }
        if (res && res.result !== 'cancel' && res.result !== 'usePin') $('#fpErr').textContent = t('bio_on_failed');
      } catch (err) { $('#fpErr').textContent = err.message || t('bio_on_failed'); }
      obBusy(btn, false);
    };
    return true;
  }

  // Settings > About > Change password (the shop account's password, kept on the server)
  function changePasswordDialog() {
    const acc = S.app.account || {};
    const pw = (name, label, ac) => `<label>${label}<input name="${name}" type="password" required autocomplete="${ac}" autocapitalize="off" spellcheck="false"></label>`;
    openDialog({
      html: `<h2>${t('cp_title')}</h2><p class="muted">${t('cp_intro', { n: `<b>${fmtPhone(acc.phone)}</b>` })}</p>
        ${pw('cur', t('cp_current'), 'current-password')}${pw('next', t('cp_new'), 'new-password')}${pw('next2', t('cp_again'), 'new-password')}
        <label class="check"><input type="checkbox" id="cpShow"> ${t('cp_show')}</label>${foot(t('cp_btn'))}`,
      onOpen(f) { $('#cpShow', f).onchange = (e) => { for (const n of ['cur', 'next', 'next2']) f[n].type = e.target.checked ? 'text' : 'password'; }; },
      async onSubmit(f) {
        const er = (m) => { throw new Error(m); };
        $('.err', f).textContent = ''; // an earlier message must not stay while the server is asked
        const cur = f.cur.value.trim(), next = f.next.value.trim();
        if (!cur) er(t('ob_need_pw'));
        if (next.length < 6) er(t('ob_pw_short'));
        if (next !== f.next2.value.trim()) er(t('ob_pw_mismatch'));
        if (next === cur) er(t('cp_same'));
        try { await call('account.changePassword', { password: cur, newPassword: next }, { quiet: true }); }
        catch (err) { er(authMsg(err)); }
        toast(t('cp_done'));
      },
    });
  }

  function renderActivation() {
    if (isOnline()) return renderAuth();
    $('#root').innerHTML = `<div class="center"><div class="card">
      <div class="brand-big">${lockupHtml('big-lockup')}</div>
      <h1>${t('act_title')}</h1><p class="muted">${t('act_intro')}</p>
      <form id="actForm">
        <label>${t('act_code')}<input name="code" required placeholder="FL-XXXXXX" autocomplete="off"></label>
        <label>${t('act_key')}<input name="key" required placeholder="XXXX-XXXX-XXXX-XXXX" autocomplete="off"></label>
        <label>${t('act_pc')}<input name="pc" value="Counter PC" autocomplete="off"></label>
        <div class="err" id="actErr"></div>
        <button class="primary big">${t('act_btn')}</button>
        <small class="muted">${t('act_server')}: ${esc(S.app.serverUrl || '—')}</small>
      </form>${langSwitch()}</div></div>`;
    wireLang($('#root'));
    $('#actForm').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target, btn = f.querySelector('button.primary');
      btn.disabled = true; btn.textContent = t('act_working'); $('#actErr').textContent = '';
      try {
        await fl.call('activation.activate', { shopCode: f.code.value, activationKey: f.key.value, deviceName: f.pc.value });
        await refreshState();
      } catch (err) { $('#actErr').textContent = err.message; btn.disabled = false; btn.textContent = t('act_btn'); }
    };
  }

  const sellerName = () => (S.app.seller && S.app.seller.name) || t('the_seller');
  const sellerLine = () => (S.app.seller && (S.app.seller.name || S.app.seller.phone) ? `<p><b>${t('seller_contact')}:</b> ${esc(S.app.seller.name || '')} ${S.app.seller.phone ? '· ' + esc(S.app.seller.phone) : ''}</p>` : '');
  function keyBox(prefix) {
    const L = S.app.licence || {};
    return `<div style="background:var(--soft);border-radius:12px;padding:14px;text-align:center"><small class="muted">${t('install_id')}</small>
      <div style="font:700 30px ui-monospace,Consolas,monospace;letter-spacing:3px" id="${prefix}Id">${esc(L.installId || '')}</div>
      <button type="button" id="${prefix}Copy">${t('copy')}</button></div>`;
  }
  function wireCopy(prefix) {
    const b = $('#' + prefix + 'Copy');
    if (b) b.onclick = async () => { try { await navigator.clipboard.writeText($('#' + prefix + 'Id').textContent); b.textContent = t('copied'); } catch (e) { const r = document.createRange(); r.selectNodeContents($('#' + prefix + 'Id')); getSelection().removeAllRanges(); getSelection().addRange(r); } };
  }
  function renderLicence() {
    const L = S.app.licence || {};
    if (L.reason === 'not_personalised') {
      $('#root').innerHTML = `<div class="center"><div class="card"><div class="brand-big">${lockupHtml('big-lockup')}</div><p>${t('not_personalised')}</p>${langSwitch()}</div></div>`;
      wireLang($('#root'));
      return;
    }
    $('#root').innerHTML = `<div class="center"><div class="card">
      <div class="brand-big">${lockupHtml('big-lockup')}</div>
      <h1>${t('lic_title')}</h1><p class="muted">${S.app.seller && S.app.seller.name ? t('lic_intro', { seller: esc(S.app.seller.name) }) : t('lic_intro_plain')}</p>
      ${sellerLine()}${keyBox('lic')}
      <form id="licForm"><label>${t('enter_key')}<textarea name="key" rows="4" placeholder="${t('key_ph')}" style="font-family:ui-monospace,Consolas,monospace"></textarea></label>
      <div class="err" id="licErr"></div><button class="primary big">${t('apply_key')}</button>
      <button type="button" class="ghost" id="licRestore">${t('restore_first')}</button>${NATIVE ? `<button type="button" class="ghost" id="licCloud">${t('cloud_restore_from')}</button>` : ''}</form>${langSwitch()}</div></div>`;
    wireLang($('#root')); wireCopy('lic');
    $('#licRestore').onclick = () => fl.call('backup.restore').catch((e) => { $('#licErr').textContent = e.message; });
    if ($('#licCloud')) $('#licCloud').onclick = () => cloudRestoreFlow();
    $('#licForm').onsubmit = async (e) => {
      e.preventDefault();
      try { await fl.call('licence.apply', { key: e.target.key.value }); await refreshState(); }
      catch (err) { $('#licErr').textContent = err.message; }
    };
  }
  function keyDialog() {
    openDialog({
      html: `<h2>${t('renew_key')}</h2>${sellerLine()}${keyBox('kd')}
        <label>${t('enter_key')}<textarea name="key" rows="4" placeholder="${t('key_ph')}" style="font-family:ui-monospace,Consolas,monospace"></textarea></label>${foot(t('apply_key'))}`,
      onOpen: () => wireCopy('kd'),
      async onSubmit(f) {
        const st = await call('licence.apply', { key: f.key.value }, { quiet: true });
        toast(t('key_ok', { date: fmtDate(st.validUntil, { day: 'numeric', month: 'long', year: 'numeric' }) }));
        await refreshState();
      },
    });
  }

  function renderSetup() {
    if (isOnline()) return renderPinSetup();
    $('#root').innerHTML = `<div class="center"><div class="card">
      <div class="brand-big">${lockupHtml('big-lockup')}</div>
      <h1>${t('setup_title')}</h1><p class="muted">${t('setup_intro')}</p>
      <form id="setupForm">
        ${OFFLINE ? `<label>${t('shop_name_setup')}<input name="shop" autocomplete="off" value="${esc((isOnline() && S.app.shop && S.app.shop.name) || '')}"></label>` : ''}
        <label>${t('your_name')}<input name="name" required autocomplete="off"></label>
        <div class="grid2"><label>${t('pin')}<input name="pin" type="password" inputmode="numeric" required pattern="\\d{4,8}"></label>
        <label>${t('pin_confirm')}<input name="pin2" type="password" inputmode="numeric" required></label></div>
        <div class="err" id="setupErr"></div>
        <button class="primary big">${t('create')}</button>
      </form>${langSwitch()}</div></div>`;
    wireLang($('#root'));
    $('#setupForm').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      if (f.pin.value !== f.pin2.value) { $('#setupErr').textContent = t('pin_mismatch'); return; }
      try {
        await fl.call('auth.setupOwner', { name: f.name.value, pin: f.pin.value });
        if (f.shop && f.shop.value.trim()) await fl.call('svc.saveSettings', { key: 'shop', value: { name: f.shop.value.trim() } });
        await refreshState();
      }
      catch (err) { $('#setupErr').textContent = err.message; }
    };
  }

  function pinPad(onSubmit) {
    return {
      html: `<div class="pin-dots" id="pinDots"></div><input id="pinIn" type="password" inputmode="numeric" autocomplete="off" style="position:absolute;opacity:0;width:1px">
        <div class="pinpad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-k="${n}">${I18N.getLang() === 'bn' ? M.asciiToBnDigits(String(n)) : n}</button>`).join('')}
        <button type="button" data-k="del">⌫</button><button type="button" data-k="0">${I18N.getLang() === 'bn' ? '০' : '0'}</button><button type="button" class="primary" data-k="ok">✓</button></div>
        <div class="err" id="pinErr"></div>`,
      wire(root) {
        let pin = '';
        const dots = () => { $('#pinDots', root).textContent = '•'.repeat(pin.length); };
        const go = async () => { if (pin.length < 4) return; const p = pin; pin = ''; dots(); try { await onSubmit(p); } catch (e) { $('#pinErr', root).textContent = e.message; } };
        $$('[data-k]', root).forEach((b) => (b.onclick = () => {
          const k = b.dataset.k;
          if (k === 'del') pin = pin.slice(0, -1); else if (k === 'ok') return go(); else if (pin.length < 8) pin += k;
          $('#pinErr', root).textContent = ''; dots();
        }));
        const inp = $('#pinIn', root);
        const keyh = (e) => {
          if (!root.isConnected) return document.removeEventListener('keydown', keyh);
          if (/^\d$/.test(e.key) && pin.length < 8) { pin += e.key; dots(); }
          else if (e.key === 'Backspace') { pin = pin.slice(0, -1); dots(); }
          else if (e.key === 'Enter') go();
        };
        document.addEventListener('keydown', keyh);
        inp.focus();
      },
    };
  }

  async function renderLogin() {
    const staff = await fl.call('auth.staff').catch(() => []);
    let selected = staff.length === 1 ? staff[0].id : null;
    const draw = () => {
      const pad = pinPad(async (pin) => { await fl.call('auth.login', { staffId: selected, pin }); const cd = $('#root .center'); if (cd) cd.classList.add('opening'); await refreshState(); });
      $('#root').innerHTML = `<div class="center"><div class="card">
        <div class="brand-big">${lockupHtml('big-lockup')} <small class="muted" style="font-size:14px;font-weight:500">${esc((S.app.shop || {}).name || '')}</small></div>
        <h1>${t('login_title')}</h1>
        <div class="staff-tiles">${staff.map((s) => `<button type="button" data-id="${esc(s.id)}" class="${s.id === selected ? 'sel' : ''}"><span class="av">${esc(initials(s.name))}</span><b>${esc(s.name)}</b><small class="muted">${t('role_' + s.role)}</small></button>`).join('')}</div>
        ${selected ? `<div style="margin-top:16px"><b>${t('login_pin')}</b>${pad.html}</div>` : ''}
        ${langSwitch()}</div></div>`;
      $$('.staff-tiles [data-id]').forEach((b) => (b.onclick = () => { selected = b.dataset.id; draw(); }));
      wireLang($('#root'));
      if (selected) pad.wire($('#root .card'));
    };
    draw();
  }

  // ---------- main shell ----------
  function buildMain() {
    $('#root').innerHTML = `<div class="erp">
      <aside class="sidebar" id="sidebar">
        <div class="side-brand">Face<span>Ledger</span><div class="shopname" id="shopName"></div></div>
        <nav class="nav" id="nav"></nav>
        ${PHONE ? '' : '<div class="side-foot"><button class="pill" id="syncPill"><i></i><span></span></button></div>'}
      </aside>
      <div class="sidebar-scrim" id="scrim"></div>
      <div class="mainarea">
        <header class="topbar">
          <button class="menu-toggle" id="menuToggle" aria-label="${t('menu')}"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
          <div class="crumbs"><button type="button" id="crumbBack" class="crumb-back hidden" aria-label="${t('back')}">${ICON.back}</button><span id="crumbLogo" class="hidden">${brandIcon(26, 'crumb-ic')}</span><span id="crumbPage"></span></div><span id="crumbDate" class="crumb-date"></span>
          <div class="spacer"></div>

          <div class="userbox" id="userBox"></div>
        </header>
        <div id="banners"></div>
        <div class="view" id="v-counter"></div>
        <div class="view hidden" id="v-khata"></div>
        <div class="view hidden" id="v-customers"></div>
        <div class="view hidden" id="v-reports"></div>
        <div class="view hidden" id="v-settings"></div>
        <div class="view hidden" id="v-history"></div>
        <div class="view hidden" id="v-notes"></div>
      </div>
    </div><div id="lockLayer"></div>`;
    if ($('#syncPill')) $('#syncPill').onclick = () => { S.settingsTab = 'about'; S.settingsOpen = true; setTab('settings'); };
    $('#menuToggle').onclick = () => $('#sidebar').classList.toggle('open');
    $('#scrim').onclick = () => $('#sidebar').classList.remove('open');
    if (PHONE && window.ResizeObserver) { // toasts sit just above the nav bar (and the raised + button)
      const sb = $('#sidebar'), put = () => document.documentElement.style.setProperty('--nav-h', Math.ceil(sb.getBoundingClientRect().height + 22) + 'px');
      new ResizeObserver(put).observe(sb); put();
    }
    buildCounter(); updateTodayStrip();
    buildCustomers();
    updateChrome();
    setTab('counter');
    // the camera and face engine start once Home is on screen (so they never hold up the first picture)
    loadAll().then(() => afterHome(startVision));
    vnInfo(); fl.call('vn.status').then((st) => { VN.st = st; if (st.state !== 'idle') vnPoll(); vnFab(); }).catch(() => {}); // b083
  }
  /** Run fn when Home has drawn its numbers and the page is idle (at most 1.5 s later). */
  function afterHome(fn) {
    let done = false;
    const go = () => { if (done) return; done = true; fn(); };
    const idle = () => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 1500 }) : setTimeout(go, 200));
    Promise.resolve(todayReq).catch(() => {}).then(() => requestAnimationFrame(() => setTimeout(idle, 0)));
    setTimeout(go, 2500); // whatever happens, not later than this
  }
  function teardownMain() {
    { const f = $('#vnFab'); if (f) f.classList.add('hidden'); } // b083
    if (vision) { vision.stop(); const host = $('#camGrid'); if (host) vision.setCameras([], host); }
    S.current = null; S.detail = null; S.unknown = null;
    closeDialog();
  }

  function updateChrome() {
    const a = S.app;
    $('#shopName').textContent = (a.shop && a.shop.name) || '';
    // Home | Khata | (Sell +) | Reports | More — the centre Sell is a raised amber button, not a tab
    const tabs = [['counter', 'nav_home', 'home'], ['khata', 'nav_khata', 'khata']];
    if (can('reports.view')) tabs.push(['reports', 'nav_reports', 'reports']);
    tabs.push(['settings', 'nav_more', 'more']);
    const navBtn = ([k, l, ic]) => `<button data-tab="${k}" class="${S.tab === k ? 'on' : ''}"><span class="ni">${NAV_ICONS[ic] || ''}</span><span class="nl">${t(l)}</span></button>`;
    const sellFab = can('sale.create') ? `<button class="sellfab" data-sell aria-label="${t('nav_sell')}"><span class="ni">${NAV_ICONS.sell}</span><span class="nl">${t('nav_sell')}</span></button>` : '';
    // on phones Sell sits in the middle of the bar; on desktop it leads the sidebar
    $('#nav').innerHTML = PHONE
      ? navBtn(tabs[0]) + navBtn(tabs[1]) + sellFab + tabs.slice(2).map(navBtn).join('')
      : sellFab + tabs.map(navBtn).join('');
    $$('#nav [data-tab]').forEach((b) => (b.onclick = () => {
      const tl = $('#toasts'); if (tl) tl.innerHTML = ''; // a message belongs to the screen it was shown on
      if (b.dataset.tab === 'settings') S.settingsOpen = false; // phones: start from the list of settings
      setTab(b.dataset.tab); $('#sidebar').classList.remove('open');
    }));
    const sf = $('#nav [data-sell]'); if (sf) sf.onclick = () => { $('#sidebar').classList.remove('open'); startSell(); };
    const cur = tabs.find((x) => x[0] === S.tab) || tabs[0];
    { const sn = (S.settings && S.settings.shop && S.settings.shop.name) || (S.app && S.app.shop && S.app.shop.name) || ''; setCrumb(PHONE && cur[0] === 'counter' && sn ? sn : t(cur[1])); } // (b102: Home's header is the shop's name, as setTab draws it)
    $('#userBox').innerHTML = `${PHONE ? `<button type="button" id="khFind" class="iconbtn kh-find" aria-label="${t('search')}">${li('<circle cx="11" cy="11" r="6.500"/><path d="m20 20-4.200-4.200"/>', 22)}</button>` : ''}<div class="menu hdr-menu${S.hdrItems ? '' : ' hidden'}" id="hdrMenu"><button type="button" class="iconbtn lbl" id="hdrMenuBtn" aria-label="${t('more_actions')}">${li('<circle cx="12" cy="5" r="1.600" fill="currentColor"/><circle cx="12" cy="12" r="1.600" fill="currentColor"/><circle cx="12" cy="19" r="1.600" fill="currentColor"/>', 20)}<small>${t('hdr_more')}</small></button><div class="menu-list" id="hdrMenuList"></div></div>`
      + (PHONE ? '' : `<button class="helpbtn" id="helpBtn" title="${t('help')}">?</button>`) + (WEB ? '<button id="installTop" class="hidden">' + li('<path d="M12 4v11M7.500 10.500 12 15l4.500-4.500M5 20h14"/>') + ' ' + t('install_app') + '</button>' : '') + (PHONE ? `<button class="iconbtn lbl" id="lockBtn" title="${t('lock')}" aria-label="${t('lock')}">${ICON.lock}<small>${t('lock_short')}</small></button>`
        : `<span>${esc(a.me.name)} · <small>${t('role_' + a.me.role)}</small></span><button id="lockBtn">${t('lock')}</button><button id="logoutBtn">${t('logout')}</button>`);
    if ($('#helpBtn')) $('#helpBtn').onclick = openHelp;
    $('#hdrMenuBtn').onclick = (e) => { e.stopPropagation(); $$('.menu.open').forEach((x) => x.classList.remove('open')); openHdrSheet(); };
    $('#lockBtn').onclick = () => fl.call('auth.lock').then(refreshState);
    if ($('#logoutBtn')) $('#logoutBtn').onclick = () => openDialog({
      html: `<h2>${t('logout_q')}</h2>${foot(t('logout'))}`,
      onSubmit: async () => { await fl.call('auth.logout'); await refreshState(); },
    });
    const it = $('#installTop');
    if (it) fl.call('app.canInstall').then((ok) => { it.classList.toggle('hidden', !ok); it.onclick = () => fl.call('app.install').then(updateChrome); }).catch(() => {});
    renderSyncPill(); renderBanners(); renderLock();
    if (OFFLINE) fl.call('backup.status').then((b) => { S.backup = b; renderBanners(); }).catch(() => {});
    if (NATIVE) fl.call('device.status').then((st) => { S.bgStatus = st; renderBanners(); }).catch(() => {});
    if (NATIVE && !window.__native && !S.updateTimer) {
      setTimeout(() => maybeCheckUpdate(false), 4000);                                // once when the app is opened
      S.updateTimer = setInterval(() => maybeCheckUpdate(false, true), UPDATE_EVERY); // then at most every 6 hours
      // Android pauses timers while the app is put away: on coming back, look only if 6 hours have passed
      document.addEventListener('visibilitychange', () => { if (!document.hidden) maybeCheckUpdate(false, true); });
    }
    if (OFFLINE && !window.__native) setTimeout(() => maybeSendStats(), 8000);
    if (vision && S.camKey !== camKey()) applyCameras();
    setupIdleLock();
  }
  /** The header title; with `back`, a back arrow before it (phone sub-pages such as More → Products). */
  /**
   * The header ⋮: set by a screen that has extra actions ([{ label, icon?, run }]), cleared when the
   * screen changes. Always the same place: top-right, left of ? and the lock.
   */
  function setHeaderMenu(items) {
    const m = $('#hdrMenu'), list = $('#hdrMenuList'); if (!m) return;
    closeHdrSheet();
    S.hdrItems = items && items.length ? items : null;
    m.classList.toggle('hidden', !S.hdrItems);
    if (list) list.innerHTML = '';
  }
  /** The header অপশন menu: a bottom sheet over the tab bar (its own layer, so header button styles never reach it). */
  function openHdrSheet() {
    const items = S.hdrItems; if (!items) return;
    closeHdrSheet();
    const w = document.createElement('div'); w.className = 'hm-wrap'; w.id = 'hmWrap';
    w.innerHTML = `<div class="hm-sheet" role="dialog" aria-modal="true" aria-labelledby="hmTitle"><div class="hm-head"><b id="hmTitle">${t('hdr_menu_title')}</b><button type="button" class="hm-x" id="hmClose" aria-label="${t('close')}">${li('<path d="M6 6l12 12M18 6 6 18"/>', 20)}</button></div>
      <div class="hm-list" id="hdrMenuList">${items.map((x, i) => `<button type="button" class="hm-row" data-hm="${i}">${x.icon ? li(x.icon, 22) : ''}<span>${esc(x.label)}</span></button>`).join('')}</div></div>`;
    document.body.appendChild(w);
    w.__close = () => { w.remove(); const b = $('#hdrMenuBtn'); if (b) b.setAttribute('aria-expanded', 'false'); };
    w.onclick = (e) => { if (e.target === w) w.__close(); };
    $('#hmClose').onclick = () => w.__close();
    $$('[data-hm]', w).forEach((b) => (b.onclick = () => { w.__close(); items[+b.dataset.hm].run(); }));
    const b = $('#hdrMenuBtn'); if (b) b.setAttribute('aria-expanded', 'true');
    backGuard();
  }
  function closeHdrSheet() { const w = $('#hmWrap'); if (w && w.__close) w.__close(); else if (w) w.remove(); }
  function renderCrumbDate() {
    const el = $('#crumbDate'); if (!el) return;
    el.textContent = PHONE && S.tab === 'counter' ? fmtDate(Date.now(), { day: 'numeric', month: 'long' }) : '';
  }
  function setCrumb(text, back) {
    const cp = $('#crumbPage'); if (cp) cp.textContent = text;
    const bi = $('#crumbLogo'); if (bi) bi.classList.toggle('hidden', !(PHONE && S.tab === 'counter' && !back));
    const cb = $('#crumbBack'); if (cb) { cb.classList.toggle('hidden', !back); cb.onclick = back || null; }
    const cr = cp && cp.parentElement; if (cr) cr.classList.toggle('has-back', !!back);
    const tb = cr && cr.closest('.topbar'); if (tb) tb.classList.toggle('sub', !!back); // the trial chip steps aside on sub-pages
  }
  function setTab(tab) {
    vpStop(); // (b081: leaving a screen stops a voice note)
    if (S.tour && tab !== 'counter') endTour();
    if (PHONE && tab === 'customers' && (!S.custOpen || !S.current)) { S.custOpen = false; tab = 'khata'; } // (one list of customers: খাতা — b065: the old list is gone)
    if (tab === 'reports' && !can('reports.view')) tab = 'counter';
    S.tab = tab; vnSettle(); // (b102: the mic is placed again once the new screen has laid out)
    if (tab !== 'customers') kpLayout(false); // (b097: the khata page's fixed layout belongs to that page only)
    document.documentElement.dataset.tab = tab; // CSS keys Home-only pieces (the setup banner) on this
    for (const v of ['counter', 'khata', 'customers', 'reports', 'settings', 'history', 'notes']) $('#v-' + v).classList.toggle('hidden', v !== tab);
    $$('#nav [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    // phones, Home: the shop's name on the left and today's date on the right
    const shopName = (S.settings && S.settings.shop && S.settings.shop.name) || (S.app && S.app.shop && S.app.shop.name) || '';
    setCrumb(PHONE && tab === 'counter' && shopName ? shopName : t({ counter: 'nav_home', khata: 'nav_khata', customers: 'nav_customers', reports: 'nav_reports', settings: 'nav_more', history: 'hs_title', notes: 'vn_title' }[tab]));
    renderCrumbDate();
    setHeaderMenu(null); // (each screen sets its own)
    if (tab !== 'customers') S.custBackHist = false;
    try {
      if (tab === 'history') renderHistory();
      if (tab === 'notes') renderNotes(); else VN.id = '';
      if (tab === 'reports') renderReports();
      if (tab === 'settings') renderSettings();
      if (tab === 'khata') renderKhata();
      if (tab === 'counter') { updateTodayStrip(); maybeTour(); }
      if (tab === 'customers') { renderCustomerList(); renderDetail(); }
      if (PHONE) { const v = $('#v-' + tab); if (v) v.scrollTop = 0; backGuard(); }
    } finally { if (S.app) renderBanners(); if (S.app) vnFab(); } // always re-draw: the setup banner belongs to Home only
  }

  // ---------- Android back button / browser back: close what is open instead of leaving the app ----------
  function phoneHasOpen() {
    return !!(S.tour || ($('#dlg') && $('#dlg').open) || $('#hmWrap') || $('#savedDlg') || $('.txf-wrap') || S.tab !== 'counter');
  }
  function backGuard() {
    if (!PHONE || !phoneHasOpen()) return;
    try { if (!(history.state && history.state.flGuard)) history.pushState({ flGuard: 1 }, ''); } catch (e) { /* file:// in some browsers */ }
  }
  window.addEventListener('popstate', () => {
    if (!PHONE || !S.app || !$('#nav')) return;
    if ($('#lockLayer') && $('#lockLayer').innerHTML.trim()) return;
    const menuOpen = $('.menu.open');
    if (S.tour) { endTour(); backGuard(); return; }
    const who = $('.who-wrap');
    if (who && who.__close) { who.__close(); backGuard(); return; }
    const sv = $('#savedDlg'); if (sv && sv.__close) { sv.__close(); backGuard(); return; }
    const ov = $('.dc-wrap'); if (ov && ov.__close) { ov.__close(); backGuard(); return; }
    if (!($('#dlg') && $('#dlg').open)) { const tf = $('.txf-wrap'); if (tf && tf.__close) { tf.__close(); backGuard(); return; } } // (b088: the details screen)
    const hm = $('#hmWrap'); if (hm && hm.__close) { hm.__close(); backGuard(); return; }
    if ($('#dlg') && $('#dlg').open) closeDialog();
    else if (menuOpen) menuOpen.classList.remove('open');
    else if (S.tab === 'customers' && S.custOpen) custBack();
    else if (S.tab === 'history') histBack();
    else if (S.tab === 'notes') notesBack();
    else if (S.tab === 'settings' && S.settingsOpen && matchMedia('(orientation: portrait)').matches) { S.settingsOpen = false; renderSettings(); }
    else if (S.tab !== 'counter') setTab('counter');
    backGuard();
  });

  function renderSyncPill() {
    const s = S.app.sync || { state: 'idle' };
    const el = $('#syncPill');
    if (!el) return;
    if (isOnline()) {
      // subscription days left (from the licence the server signed); the check-in state is in Settings > About
      const L = S.app.licence || {};
      const expiredNow = L.state === 'readonly' || (L.state === 'grace' && L.reason === 'expired');
      el.className = 'pill ' + (L.state === 'active' && L.daysLeft > 5 ? 'ok' : L.state === 'active' || L.state === 'grace' ? 'syncing' : 'error');
      const full = expiredNow ? t(L.reason === 'suspended' ? 'sub_pill_suspended' : 'sub_pill_expired')
        : L.reason === 'offline_soon' ? t('sub_pill_connect') : t('sub_pill', { n: L.daysLeft });
      el.querySelector('span').textContent = PHONE && !expiredNow && L.reason !== 'offline_soon' ? t('key_pill_short', { n: L.daysLeft }) : full;
      el.title = full;
      return;
    }
    if (OFFLINE) {
      const L = S.app.licence || {};
      el.className = 'pill ' + (L.state === 'active' && L.daysLeft > 5 ? 'ok' : L.state === 'active' || L.state === 'grace' ? 'syncing' : 'error');
      const full = L.state === 'readonly' || L.state === 'grace' ? t('key_pill_expired') : (L.trial ? t('key_pill_trial', { n: L.daysLeft }) : t('key_pill', { n: L.daysLeft }));
      // phones: a short label so the page title keeps its room; the full text stays as the tooltip
      el.querySelector('span').textContent = PHONE && !(L.state === 'readonly' || L.state === 'grace') ? t(L.trial ? 'key_pill_trial_short' : 'key_pill_short', { n: L.daysLeft }) : full;
      el.title = full;
      return;
    }
    el.className = 'pill ' + s.state;
    const txt = s.state === 'ok' ? t('sync_ok', { ago: ago(s.lastOk) }) : s.state === 'syncing' ? t('sync_syncing') : s.state === 'offline' ? t('sync_offline', { n: s.pending || 0 })
      : s.state === 'revoked' ? t('sync_revoked') : s.state === 'error' ? t('sync_error') : s.lastOk ? t('sync_ok', { ago: ago(s.lastOk) }) : t('sync_idle');
    el.querySelector('span').textContent = txt;
    el.title = s.error || '';
  }
  // ---------- barcode with the phone camera (Android app) ----------
  const CAN_CAM_SCAN = NATIVE || PHONE;
  const camScanBtn = (id) => (CAN_CAM_SCAN ? `<button type="button" class="scanbtn" id="${id}" title="${t('scan_camera')}" aria-label="${t('scan_camera')}">${ICON.scan}<span>${t('scan_short')}</span></button>` : '');
  // Google's scanner screen in the Android app; on phones without Google Play services (or in a
  // phone browser) our own scanner on the camera picture.
  async function camScan() {
    window.__flScanning = true; // the app may go to the background for the scanner: don't start watching
    try {
      if (NATIVE) {
        try {
          const r = await fl.call('device.scanBarcode');
          if (r && r.cancelled) return null;
          if (r && r.code) return String(r.code).trim();
        } catch (e) { /* no Google scanner on this phone: use our own */ }
      }
      return await pageScan();
    } finally { setTimeout(() => { window.__flScanning = false; }, 1500); }
  }

  // Read a QR code / barcode out of a picture from the gallery. Resolves the text, '' when the picture
  // has no readable code, or null when nothing was picked.
  function scanFromPhoto() {
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*';
      inp.addEventListener('cancel', () => resolve(null));
      inp.onchange = async () => {
        const file = inp.files && inp.files[0]; if (!file) return resolve(null);
        const url = URL.createObjectURL(file);
        try { toast(t('reading_photo')); resolve(await decodeCodeInImage(await loadImage(url))); }
        catch (e) { resolve(''); }
        finally { URL.revokeObjectURL(url); }
      };
      window.__flScanPhotoInput = inp; // (tests hand a picture to this input)
      inp.click();
    });
  }
  async function decodeCodeInImage(img) {
    const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
    if (!W || !H) return '';
    if ('BarcodeDetector' in window) {
      try {
        const r = await new window.BarcodeDetector().detect(img);
        if (r && r[0] && r[0].rawValue) return String(r[0].rawValue).trim();
      } catch (e) { /* fall through to our own reader */ }
    }
    const Z = window.ZXing; if (!Z) return '';
    const F = Z.BarcodeFormat, hints = new Map();
    hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [F.QR_CODE, F.DATA_MATRIX, F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.CODE_93, F.ITF, F.CODABAR]);
    hints.set(Z.DecodeHintType.TRY_HARDER, true);
    const reader = new Z.MultiFormatReader(); reader.setHints(hints);
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
    // a sticker can be a small part of a big photo: try the whole picture at a few sizes, then its middle
    // and its four quarters enlarged
    const areas = [[0, 0, 1, 1], [0.2, 0.2, 0.6, 0.6], [0, 0, 0.6, 0.6], [0.4, 0, 0.6, 0.6], [0, 0.4, 0.6, 0.6], [0.4, 0.4, 0.6, 0.6]];
    for (const [ax, ay, aw, ah] of areas) {
      const sw = W * aw, sh = H * ah;
      for (const size of (aw === 1 ? [1600, 1000, 640] : [1400, 800])) {
        const k = Math.min(aw === 1 ? 1 : 3, size / Math.max(sw, sh));
        canvas.width = Math.max(1, Math.round(sw * k)); canvas.height = Math.max(1, Math.round(sh * k));
        ctx.drawImage(img, W * ax, H * ay, sw, sh, 0, 0, canvas.width, canvas.height);
        try {
          const res = reader.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(canvas))));
          if (res && res.getText()) return String(res.getText()).trim();
        } catch (e) { /* not found at this size */ }
        reader.reset();
      }
    }
    return '';
  }

  async function pageScan() {
    const hasDetector = 'BarcodeDetector' in window, Z = window.ZXing;
    if (!hasDetector && !Z) { toast(t('scan_unavailable'), 'bad'); return null; }
    S.scanPause = true; applyCameras();
    const dlg = document.createElement('dialog');
    dlg.className = 'scan-dlg';
    dlg.innerHTML = `<div class="scan-box"><video playsinline muted poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" disablepictureinpicture></video><div class="scan-frame"></div></div>
      <p class="scan-hint">${t('scan_hint')}</p><div class="scan-foot"><button type="button" class="scan-cancel">${t('cancel')}</button></div>`;
    document.body.appendChild(dlg);
    dlg.showModal();
    const video = dlg.querySelector('video');
    let stream = null, reader = null, timer = null, done;
    const result = new Promise((r) => { done = r; });
    const finish = (code) => { if (done) { const d = done; done = null; d(code); } };
    dlg.querySelector('.scan-cancel').onclick = () => finish(null);
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); });
    try {
      const constraints = { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false };
      stream = await navigator.mediaDevices.getUserMedia(constraints);
      video.srcObject = stream; await video.play();
      // read a picture from the camera ~5 times a second until a barcode is found
      let det = null, canvas = null, ctx = null;
      if (hasDetector) {
        let formats; try { formats = await window.BarcodeDetector.getSupportedFormats(); } catch (e) { formats = undefined; }
        det = new window.BarcodeDetector(formats && formats.length ? { formats } : undefined);
      } else {
        const F = Z.BarcodeFormat, hints = new Map();
        hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.CODE_93, F.ITF, F.CODABAR, F.QR_CODE, F.DATA_MATRIX]);
        hints.set(Z.DecodeHintType.TRY_HARDER, true);
        reader = new Z.MultiFormatReader(); reader.setHints(hints);
        canvas = document.createElement('canvas'); ctx = canvas.getContext('2d', { willReadFrequently: true });
      }
      const tick = async () => {
        if (!done) return;
        if (video.videoWidth) {
          try {
            if (det) {
              const r = await det.detect(video);
              if (r && r[0] && r[0].rawValue) return finish(String(r[0].rawValue).trim());
            } else {
              const k = Math.min(1, 1280 / video.videoWidth);
              canvas.width = Math.round(video.videoWidth * k); canvas.height = Math.round(video.videoHeight * k);
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const res = reader.decodeWithState(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(canvas))));
              if (res && res.getText()) return finish(String(res.getText()).trim());
            }
          } catch (e) { /* no barcode in this picture yet */ }
        }
        timer = setTimeout(tick, 200);
      };
      tick();
    } catch (e) {
      toast(t('scan_no_camera'), 'bad');
      finish(null);
    }
    const code = await result;
    clearTimeout(timer);
    if (stream) stream.getTracks().forEach((tr) => tr.stop());
    dlg.close(); dlg.remove();
    S.scanPause = false; applyCameras();
    if (code) { try { if (navigator.vibrate) navigator.vibrate(60); } catch (e) { /* no vibration */ } }
    return code;
  }

  // ---------- product camera: know a packaged product by its look, no barcode ----------
  // The shop shows the camera its own products (a few looks each); after that the camera proposes the
  // product and one tap puts it on the bill. Everything runs on the phone (producteye.js + shared/productmatch.js).
  const EYE = window.FLProductEye, PM = window.FLProductMatch, TM = window.FLTextMatch;
  const CAN_SEE = () => CAN_CAM_SCAN && !!EYE && !!PM && EYE.available();
  const seeBtn = (id) => (CAN_SEE() ? `<button type="button" class="scanbtn seebtn" id="${id}" title="${t('see_camera')}" aria-label="${t('see_camera')}">${ICON.eye}<span>${t('see_short')}</span></button>` : '');
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));

  /** The camera screen both product-camera jobs use. Resolves null when the camera cannot be opened. */
  async function openSeeCam(panelHtml, footHtml) {
    S.scanPause = true; applyCameras();
    const dlg = document.createElement('dialog');
    dlg.className = 'scan-dlg see-dlg';
    dlg.innerHTML = `<div class="scan-box"><video playsinline muted poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" disablepictureinpicture></video><div class="see-frame"></div><div class="see-busy">${t('see_starting')}</div></div>
      <div class="see-panel">${panelHtml}</div><div class="scan-foot see-foot">${footHtml}</div>`;
    document.body.appendChild(dlg);
    dlg.showModal();
    const video = dlg.querySelector('video'), busy = dlg.querySelector('.see-busy');
    let stream = null, open = true;
    const close = () => {
      if (!open) return; open = false;
      if (stream) stream.getTracks().forEach((tr) => tr.stop());
      dlg.close(); dlg.remove();
      S.scanPause = false; applyCameras();
    };
    try {
      if (!window.__flProductFrame) {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        video.srcObject = stream; await video.play();
      }
    } catch (e) { close(); toast(t('scan_no_camera'), 'bad'); return null; }
    try { await EYE.start(); } catch (e) { close(); toast(t('see_unavailable'), 'bad'); return null; }
    if (!open) return null;
    busy.remove();
    /** The part of the camera picture inside the square, 224 px (what the network looks at). */
    const frame = () => {
      const c = document.createElement('canvas'); c.width = c.height = 224;
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
      const fake = window.__flProductFrame; // tests put a picture here instead of holding a product to a camera
      if (fake) { g.drawImage(fake, 0, 0, 224, 224); return c; }
      if (!video.videoWidth) return null;
      const box = video.getBoundingClientRect(), fr = dlg.querySelector('.see-frame').getBoundingClientRect();
      const k = Math.max(box.width / video.videoWidth, box.height / video.videoHeight); // the video fills the box (object-fit: cover)
      const ox = (box.width - video.videoWidth * k) / 2, oy = (box.height - video.videoHeight * k) / 2;
      g.drawImage(video, (fr.left - box.left - ox) / k, (fr.top - box.top - oy) / k, fr.width / k, fr.height / k, 0, 0, 224, 224);
      return c;
    };
    return { dlg, frame, close, isOpen: () => open, panel: dlg.querySelector('.see-panel'), foot: dlg.querySelector('.see-foot') };
  }

  /**
   * "What is this product?" Point the camera, tap the product. Resolves the product (a row of the product
   * list) or null. What the person taps is also remembered, so the camera gets better with use.
   */
  async function seeProduct() {
    if (!CAN_SEE()) { toast(t('see_unavailable'), 'bad'); return null; }
    const cam = await openSeeCam(`<p class="scan-hint">${t('see_hint')}</p>`, `<button type="button" class="scan-cancel">${t('cancel')}</button>`);
    if (!cam) return null;
    const { dlg, panel } = cam, m = EYE.matcher;
    let done; const result = new Promise((r) => { done = r; });
    const finish = (v) => { if (done) { const d = done; done = null; d(v); } };
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); });
    cam.foot.querySelector('.scan-cancel').onclick = () => finish(null);
    const byId = new Map((S.catalog || []).map((p) => [p.id, p]));
    let ix = m.index([]);
    try { ix = m.index((await fl.call('svc.productLooks')).filter((x) => byId.has(x.id) && byId.get(x.id).active !== 0)); } catch (e) { /* nothing learned yet */ }

    let look = null, running = false;
    const opt = (p, big) => `<button type="button" class="see-opt${big ? ' big' : ''}" data-pid="${esc(p.id)}"><img class="see-pic" data-pphoto="${esc(p.id)}" alt=""><span class="see-nm">${esc(p.name)}</span><span class="see-pr">${fmt(p.price || 0)}</span></button>`;
    const pictures = async () => {
      const ids = [...panel.querySelectorAll('img[data-pphoto]')].map((im) => im.dataset.pphoto).filter((id) => byId.get(id) && byId.get(id).pv);
      if (!ids.length) return;
      try { const r = await fl.call('svc.productPhotos', { ids }); for (const im of panel.querySelectorAll('img[data-pphoto]')) { const v = r[im.dataset.pphoto]; if (v) im.src = v.photo; } } catch (e) { /* names are enough */ }
    };
    // the person said which product it is: remember the look when that teaches the camera something
    const choose = async (p, how) => {
      if (!done) return;
      if (look && (how !== 'sure' || (p.lk || 0) < 4)) {
        try { await fl.call('svc.learnProductLook', { id: p.id, look }); if (how !== 'sure') toast(t('see_learned', { name: p.name })); } catch (e) { /* selling goes on without it */ }
      }
      finish(p);
    };
    const wireOpts = (how) => panel.querySelectorAll('.see-opt').forEach((b, i) => { b.onclick = () => choose(byId.get(b.dataset.pid), how === 'sure' && i === 0 ? 'sure' : 'chosen'); });
    const moreBtns = (again) => `<div class="see-more"><button type="button" class="see-other">${t('see_other')}</button>${again ? `<button type="button" class="see-again">${t('see_again')}</button>` : ''}</div>`;
    const wireMore = () => {
      const o = panel.querySelector('.see-other'), a = panel.querySelector('.see-again');
      if (o) o.onclick = () => picker(t('see_pick_title'));
      if (a) a.onclick = () => { look = null; panel.innerHTML = `<p class="scan-hint">${t('see_hint')}</p>`; dlg.classList.remove('see-picking'); watch(); };
    };
    const show = (r) => {
      const list = r.list.map((x) => byId.get(x.id)).filter(Boolean);
      dlg.dataset.decision = r.decision; // (tests read this)
      if (r.decision === 'none' || !list.length) { panel.innerHTML = `<p class="see-q">${t('see_none')}</p>${moreBtns(true)}`; wireMore(); return; }
      if (r.decision === 'sure') panel.innerHTML = `<p class="see-q">${t('see_sure')}</p>${opt(list[0], true)}${list.length > 1 ? `<p class="see-sub">${t('see_or')}</p><div class="see-row">${list.slice(1).map((p) => opt(p)).join('')}</div>` : ''}${moreBtns(true)}`;
      else panel.innerHTML = `<p class="see-q">${t('see_choose')}</p><div class="see-col">${list.map((p) => opt(p)).join('')}</div>${moreBtns(true)}`;
      wireOpts(r.decision); wireMore(); pictures();
    };
    // "which product is this?": search the shop's products, or add a new one right here
    const picker = (title) => {
      dlg.classList.add('see-picking'); dlg.dataset.decision = 'pick';
      panel.innerHTML = `<p class="see-q">${esc(title)}</p><input class="see-search" placeholder="${t('see_search')}" autocomplete="off" inputmode="search"><div class="see-list"></div><div class="see-more"><button type="button" class="see-again">${t('see_again')}</button></div>`;
      const q = panel.querySelector('.see-search'), box = panel.querySelector('.see-list');
      const draw = () => {
        const s = q.value.trim();
        const found = s ? searchProducts(s, 30) : (S.catalog || []).filter((p) => p.active !== 0).slice(0, 30);
        const exact = s && (S.catalog || []).some((p) => normTxt(p.name) === normTxt(s));
        box.innerHTML = found.map((p) => `<button type="button" class="see-item" data-pid="${esc(p.id)}"><span>${esc(p.name)}</span><span class="see-pr">${fmt(p.price || 0)}</span></button>`).join('')
          + (s && !exact && can('product.manage') ? `<button type="button" class="see-item see-new">＋ ${esc(t('see_new', { name: s }))}</button>` : '')
          || `<p class="see-sub">${t(can('product.manage') ? 'see_type_name' : 'no_products_yet')}</p>`;
        box.querySelectorAll('.see-item[data-pid]').forEach((b) => { b.onclick = () => choose(byId.get(b.dataset.pid), 'picked'); });
        const nw = box.querySelector('.see-new');
        if (nw) nw.onclick = () => {
          box.innerHTML = `<div class="see-newbox"><b>${esc(s)}</b><label>${t('price')}<input class="see-price" inputmode="decimal" placeholder="0"></label><div class="err"></div><button type="button" class="see-save">${t('save_and_add')}</button></div>`;
          const pr = box.querySelector('.see-price'), er = box.querySelector('.err');
          const save = async () => {
            const price = pr.value.trim() ? M.toPaisa(pr.value) : 0;
            if (Number.isNaN(price)) { er.textContent = t('bad_number'); return; }
            try {
              const r = await fl.call('svc.saveProduct', { name: s, price, looks: look ? [look] : [] });
              S.catalog = await listProductsL();
              const p = S.catalog.find((x) => x.id === r.id);
              toast(t('product_saved_added', { name: s }));
              finish(p || null);
            } catch (e) { er.textContent = e.message || String(e); }
          };
          box.querySelector('.see-save').onclick = save;
          pr.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
          pr.focus();
        };
      };
      q.addEventListener('input', draw); draw(); wireMore();
    };
    // look until the answer is steady: the same thing in the square for 2-3 pictures in a row
    const watch = async () => {
      if (running) return; running = true;
      let feats = [];
      try {
        while (done && cam.isOpen() && !look) {
          const c = cam.frame();
          if (!c) { await pause(150); continue; }
          const f = await EYE.look(c);
          if (!done || !cam.isOpen()) break;
          if (feats.length && m.alike(feats[feats.length - 1], f) < 0.7) feats = []; // the camera moved to something else
          feats.push(f);
          const avg = PM.average(feats), r = ix.match(avg, 3);
          const slow = EYE.ms > 1500; // a slow phone: one picture has to do
          if (r.empty || slow || feats.length >= 3 || (r.decision === 'sure' && feats.length >= 2)) {
            look = m.encode(avg);
            try { if (navigator.vibrate) navigator.vibrate(40); } catch (e) { /* no vibration */ }
            if (r.empty) picker(t('see_first_title')); else show(r);
          }
        }
      } catch (e) { if (done) { toast(t('see_unavailable'), 'bad'); finish(null); } }
      running = false;
    };
    watch();
    const p = await result;
    cam.close();
    return p;
  }

  /**
   * Show a product to the camera a few times (front, back, tilted…). Resolves the new looks, or null.
   */
  async function teachProduct(name, have) {
    if (!CAN_SEE()) { toast(t('see_unavailable'), 'bad'); return null; }
    const tips = ['teach_tip_1', 'teach_tip_2', 'teach_tip_3', 'teach_tip_4', 'teach_tip_5'];
    const cam = await openSeeCam(`<p class="see-q">${esc(name || t('teach_title'))}</p><p class="scan-hint see-tip"></p><div class="see-dots"></div><p class="see-sub see-msg"></p>`,
      `<button type="button" class="scan-cancel">${t('cancel')}</button><button type="button" class="see-shot">${t('teach_shot')}</button><button type="button" class="see-done" disabled>${t('done')}</button>`);
    if (!cam) return null;
    const { dlg, panel, foot } = cam, m = EYE.matcher;
    let looks = [], busy = false, done; const result = new Promise((r) => { done = r; });
    const finish = (v) => { if (done) { const d = done; done = null; d(v); } };
    const draw = (msg) => {
      panel.querySelector('.see-tip').textContent = t(tips[Math.min(looks.length, tips.length - 1)]);
      panel.querySelector('.see-dots').innerHTML = Array.from({ length: 5 }, (_, i) => `<i class="${i < looks.length ? 'on' : ''}"></i>`).join('') + `<span>${t('teach_count', { n: looks.length + (have || 0) })}</span>`;
      panel.querySelector('.see-msg').textContent = msg || (looks.length >= 3 ? t('teach_enough') : t('teach_more'));
      foot.querySelector('.see-done').disabled = !looks.length;
      foot.querySelector('.see-shot').disabled = busy || looks.length >= 8;
    };
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); });
    foot.querySelector('.scan-cancel').onclick = () => finish(null);
    foot.querySelector('.see-done').onclick = () => finish(looks);
    foot.querySelector('.see-shot').onclick = async () => {
      if (busy) return;
      const c = cam.frame(); if (!c) return;
      busy = true; draw(t('see_looking'));
      try {
        const look = m.encode(await EYE.look(c)), next = PM.addLook(looks, look);
        const same = next.length === looks.length;
        looks = next; busy = false;
        try { if (!same && navigator.vibrate) navigator.vibrate(40); } catch (e) { /* no vibration */ }
        draw(same ? t('teach_same') : '');
      } catch (e) { busy = false; draw(t('see_unavailable')); }
    };
    draw();
    const out = await result;
    cam.close();
    return out;
  }

  // ---------- Scan product: one camera session fills the Add product form ----------
  /** Ask once, with the reason, before the phone's own camera question. false = not now (fill by hand). */
  async function cameraReason() {
    try { if (localStorage.getItem('fl.camWhy') === '1') return true; } catch (e) { return true; }
    const d = document.createElement('dialog');
    d.className = 'camwhy-dlg';
    d.innerHTML = `<div class="cw-ic">${ICON.camera}</div><h3>${t('cam_why_title')}</h3><p>${t('cam_why')}</p>
      <div class="cw-acts"><button type="button" class="ghost cw-no">${t('not_now')}</button><button type="button" class="primary cw-ok">${t('cam_allow')}</button></div>`;
    document.body.appendChild(d); d.showModal();
    const ok = await new Promise((r) => { d.querySelector('.cw-ok').onclick = () => r(true); d.querySelector('.cw-no').onclick = () => r(false); d.addEventListener('cancel', (e) => { e.preventDefault(); r(false); }); });
    d.close(); d.remove();
    if (ok) try { localStorage.setItem('fl.camWhy', '1'); } catch (e) { /* private mode */ }
    return ok;
  }

  /** How sharp a picture is (variance of the Laplacian on a small grey copy): picks the best photo. */
  function sharpness(src) {
    const w = 160, h = Math.max(1, Math.round(160 * src.height / src.width));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, Y = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) Y[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    let s = 0, s2 = 0, n = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, l = 4 * Y[i] - Y[i - 1] - Y[i + 1] - Y[i - w] - Y[i + w];
      s += l; s2 += l * l; n++;
    }
    return n ? s2 / n - (s / n) ** 2 : 0;
  }
  /** The product photo: cropped to the product (where the picture has detail), ≤ 640 px JPEG. */
  function productPhoto(src) {
    const w = 120, h = Math.max(1, Math.round(120 * src.height / src.width));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, Y = (x, y) => { const i = (y * w + x) * 4; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; };
    const col = new Float32Array(w), row = new Float32Array(h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const e = Math.abs(Y(x + 1, y) - Y(x - 1, y)) + Math.abs(Y(x, y + 1) - Y(x, y - 1)); col[x] += e; row[y] += e; }
    const span = (a) => { const mx = Math.max(...a), lim = mx * 0.22; let lo = 0, hi = a.length - 1; while (lo < hi && a[lo] < lim) lo++; while (hi > lo && a[hi] < lim) hi--; return [lo, hi]; };
    let [x0, x1] = span(col), [y0, y1] = span(row);
    if ((x1 - x0) * (y1 - y0) < w * h * 0.25) { x0 = 0; y0 = 0; x1 = w - 1; y1 = h - 1; } // nothing clear: keep the square
    const k = src.width / w, m = 0.05;
    const sx = Math.max(0, (x0 - (x1 - x0) * m) * k), sy = Math.max(0, (y0 - (y1 - y0) * m) * k);
    const sw = Math.min(src.width - sx, (x1 - x0) * (1 + 2 * m) * k), sh = Math.min(src.height - sy, (y1 - y0) * (1 + 2 * m) * k);
    const sc = Math.min(1, 640 / Math.max(sw, sh));
    const o = document.createElement('canvas'); o.width = Math.max(1, Math.round(sw * sc)); o.height = Math.max(1, Math.round(sh * sc));
    o.getContext('2d').drawImage(src, sx, sy, sw, sh, 0, 0, o.width, o.height);
    for (const q of [0.82, 0.7, 0.55]) { const u = o.toDataURL('image/jpeg', q); if (u.length <= 190000) return u; }
    return o.toDataURL('image/jpeg', 0.4);
  }

  /**
   * The scan: photo · barcode / QR · words on the pack (name, size, MRP) · 4 views for the product camera,
   * all at once on one camera picture, on the phone. Ends by itself when everything is found or after
   * ~15 s; "Stop & fill the rest myself" ends it at any time and keeps what was found.
   *   opts.mode 'teach' : only add views for the product camera ("Add more photos")
   *   opts.editId       : the product being edited (its own barcode is not "already in your products")
   *   opts.code         : a barcode already known (the Sell camera saw it)
   * -> { photo, barcode, name, nameFrom, size, mrp, category, looks, cameraKnows, existing, choice } or null
   */
  async function scanProduct(opts = {}) {
    const teachOnly = opts.mode === 'teach';
    const fake = window.__flScanFrame;      // (tests) live view: (ms since start) -> canvas
    const fakeStill = window.__flScanStill; // (tests) the high-resolution still: (step 'front'|'price') -> canvas | null
    if (!fake) {
      if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) { toast(t('scan_no_camera'), 'bad'); return null; }
      if (!(await cameraReason())) return null;
    }
    const PS = window.FLProductScan, READ = window.FLPackReader;
    const nativeStill = !fake && NATIVE;                    // the phone app: CameraX still + ML Kit (Latin)
    const canRead = !teachOnly && READ && READ.available(); // Tesseract (Bangla; English too when not native)
    const canSee = CAN_SEE();
    S.scanPause = true; applyCameras();
    const dlg = document.createElement('dialog');
    dlg.className = 'pscan-dlg';
    const ROWS = teachOnly ? ['cam'] : ['photo', 'code', 'name', 'size', 'mrp'].concat(canSee ? ['cam'] : []);
    dlg.innerHTML = `<div class="ps-view"><video playsinline muted poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" disablepictureinpicture></video><div class="ps-frame"></div><div class="ps-tip"></div><div class="ps-busy">${t('see_starting')}</div></div>
      <ul class="ps-list">${ROWS.map((k) => `<li data-k="${k}" class="wait"><i class="ps-ic"></i><span class="ps-tx"></span></li>`).join('')}</ul>
      <div class="ps-dup hidden"></div>
      <div class="ps-review hidden"></div>
      <div class="ps-foot"><button type="button" class="ps-stop">${t(teachOnly ? 'done' : 'ps_stop')}</button><button type="button" class="ps-go primary hidden"></button></div>`;
    document.body.appendChild(dlg); dlg.showModal();
    const $d = (s) => dlg.querySelector(s);
    const video = $d('video'), tip = $d('.ps-tip'), go = $d('.ps-go');
    // what was found; names / size / MRP stay CHOICES until the dokani taps "Use these"
    const R = { photo: '', barcode: opts.code || '', nameEn: '', nameBn: '', size: '', mrp: 0, category: '', looks: [], cameraKnows: false, existing: null, choice: null, known: null, from: '' };
    const lines = { front: [], price: [] };
    let phase = teachOnly ? 'teach' : 'front', reading = 0, stream = null, open = true, done = null, t0 = Date.now(), dupWait = false;
    const result = new Promise((r) => { done = r; });
    const finish = (how) => { if (!done) return; R.how = how; const d = done; done = null; d(R); };

    const row = (k, state, text) => { const li = $d(`.ps-list [data-k="${k}"]`); if (!li) return; li.className = state; li.querySelector('.ps-tx').textContent = text; };
    const cands = () => {
      if (R.known) return null;
      const front = lines.front.length ? lines.front : lines.price;
      const all = (ls) => ls.all || ls;
      const c = PS.candidates(front, { makerLines: lines.price }), back = PS.candidates(all(lines.front).concat(all(lines.price).map((l) => ({ ...l, y: l.y + 100000 }))));
      return { en: c.en, bn: c.bn, sizes: back.sizes, prices: back.prices };
    };
    const draw = () => {
      const c = cands(), k = R.known;
      row('photo', R.photo ? 'ok' : 'busy', t(R.photo ? 'ps_photo_done' : 'ps_photo'));
      row('code', R.barcode ? (R.existing ? 'warn' : 'ok') : 'busy', R.barcode ? t('ps_code_done', { code: R.barcode }) : t('ps_code'));
      const nm = k ? [k.name_en, k.name_bn].filter(Boolean).join(' · ') : c ? [c.en, c.bn].map((x) => x.filter((y) => y.pick).sort((a, b) => a.pick - b.pick).map((y) => y.text).join(' ')).filter(Boolean).join(' · ') : '';
      row('name', reading ? 'busy' : nm ? 'ok' : phase === 'front' ? 'busy' : 'miss', nm ? t('ps_name_done', { name: nm }) : t(reading || phase === 'front' ? 'ps_name' : 'ps_name_none'));
      const sz = k ? k.unit : c && c.sizes[0] ? c.sizes[0].value : '';
      row('size', reading ? 'busy' : sz ? 'ok' : phase === 'front' ? 'busy' : 'miss', sz ? t('ps_size_val', { size: sz }) : t(reading || phase === 'front' ? 'ps_size' : 'ps_size_none'));
      const mp = k ? k.price : c && c.prices[0] ? c.prices[0].value : 0;
      row('mrp', reading ? 'busy' : mp ? 'ok' : phase === 'front' || phase === 'price' ? 'busy' : 'miss', mp ? t('ps_mrp_val', { price: fmt(mp) }) : t(reading || phase === 'front' || phase === 'price' ? 'ps_mrp' : 'ps_mrp_none'));
      row('cam', R.cameraKnows ? 'ok' : phase === 'teach' ? 'busy' : 'wait', R.cameraKnows ? t('ps_cam_done') : phase === 'teach' ? t('ps_cam_turn', { n: digits(Math.min(4, R.looks.length)) }) : t('ps_cam'));
      tip.textContent = phase === 'front' ? t('ps_front') : phase === 'price' ? t('ps_price') : phase === 'teach' ? t('ps_turn', { n: digits(Math.min(4, R.looks.length + 1)) }) : '';
      tip.classList.toggle('turn', phase === 'teach');
      tip.classList.toggle('hidden', phase === 'review');
      const inReview = phase === 'review' && !!$d('.ps-review').dataset.on;
      go.classList.toggle('hidden', !(inReview || ((phase === 'front' || phase === 'price' || phase === 'teach') && !reading)));
      go.textContent = inReview ? t('ps_use') : phase === 'front' ? t('ps_take_front') : phase === 'price' ? t('ps_take_price') : t('ps_next');
      $d('.ps-stop').textContent = t(teachOnly ? 'done' : 'ps_stop');
    };
    $d('.ps-stop').onclick = () => finish(teachOnly ? 'done' : 'stop');
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish('stop'); });
    draw();

    // ---- the live camera (barcode, photo, teaching) ----
    const startLive = async () => {
      if (fake || stream) return true;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        video.srcObject = stream; await video.play();
        try { const tr = stream.getVideoTracks()[0], cap = tr.getCapabilities ? tr.getCapabilities() : {}; if (cap.focusMode && cap.focusMode.includes('continuous')) await tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch (e) { /* not offered */ }
        return true;
      } catch (e) {
        toast(t(e && e.name === 'NotAllowedError' ? 'cam_denied' : 'scan_no_camera'), 'bad');
        return false;
      }
    };
    const stopLive = () => { if (stream) { stream.getTracks().forEach((tr) => tr.stop()); stream = null; video.srcObject = null; } };
    if (!(await startLive())) { dlg.close(); dlg.remove(); S.scanPause = false; applyCameras(); return null; }
    const eyeReady = canSee ? EYE.start().then(() => true).catch(() => false) : Promise.resolve(false);
    if (canRead) READ.start();
    const busyEl = $d('.ps-busy'); if (busyEl) busyEl.remove();

    /** The part of the live picture inside the square, and the whole picture (for barcodes). */
    const grab = () => {
      if (fake) {
        const c = fake(Date.now() - t0); if (!c) return null;
        let v = $d('.ps-fakeview'); if (!v) { v = document.createElement('canvas'); v.className = 'ps-fakeview'; $d('.ps-view').prepend(v); }
        v.width = c.width; v.height = c.height; v.getContext('2d').drawImage(c, 0, 0);
        return { sq: c, full: c };
      }
      if (!video.videoWidth) return null;
      const box = video.getBoundingClientRect(), fr = $d('.ps-frame').getBoundingClientRect();
      const k = Math.max(box.width / video.videoWidth, box.height / video.videoHeight), ox = (box.width - video.videoWidth * k) / 2, oy = (box.height - video.videoHeight * k) / 2;
      const sw = fr.width / k, sh = fr.height / k, side = Math.round(Math.max(sw, sh));
      const sq = document.createElement('canvas'); sq.width = sq.height = side;
      sq.getContext('2d').drawImage(video, (fr.left - box.left - ox) / k, (fr.top - box.top - oy) / k, sw, sh, 0, 0, side, side);
      return { sq, full: video, rel: { x: (fr.left - box.left - ox) / k / video.videoWidth, y: (fr.top - box.top - oy) / k / video.videoHeight, w: sw / video.videoWidth, h: sh / video.videoHeight } };
    };
    // barcodes: the phone's reader, else ZXing (both on the phone)
    let det = null, reader = null, zc = null, zx = null;
    if ('BarcodeDetector' in window) { try { det = new window.BarcodeDetector(); } catch (e) { det = null; } }
    if (!det && window.ZXing) { const Z = window.ZXing, F = Z.BarcodeFormat, h = new Map(); h.set(Z.DecodeHintType.POSSIBLE_FORMATS, [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.QR_CODE]); h.set(Z.DecodeHintType.TRY_HARDER, true); reader = new Z.MultiFormatReader(); reader.setHints(h); zc = document.createElement('canvas'); zx = zc.getContext('2d', { willReadFrequently: true }); }
    const readCode = async (src) => {
      if (window.__flScanCode !== undefined) return window.__flScanCode || '';
      try {
        if (det) { const r = await det.detect(src); return r && r[0] && r[0].rawValue ? String(r[0].rawValue) : ''; }
        if (reader) {
          const Z = window.ZXing, sw = src.videoWidth || src.width, sh = src.videoHeight || src.height, k = Math.min(1, 1400 / Math.max(sw, sh));
          zc.width = Math.round(sw * k); zc.height = Math.round(sh * k); zx.drawImage(src, 0, 0, zc.width, zc.height);
          const res = reader.decodeWithState(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(zc))));
          return res && res.getText() ? String(res.getText()) : '';
        }
      } catch (e) { /* nothing readable in this picture */ }
      return '';
    };
    // a barcode: this shop's product already? saved before on this phone? known to other shops (if shared)?
    const known = (k, from) => {
      if (!open || R.known || !k || !(k.name_en || k.name_bn || k.name)) return;
      const n = k.name_en || k.name_bn ? k : { ...k, ...(/[ঀ-৿]/.test(k.name) ? { name_bn: k.name } : { name_en: k.name }) };
      R.known = { name_en: n.name_en || '', name_bn: n.name_bn || '', unit: k.unit || '', price: k.price || 0, category: k.category || '' };
      R.from = from;
      if (phase === 'front' || phase === 'price') { phase = R.photo || !canSee ? (canSee ? 'teach' : 'review') : phase; } // no reading needed any more
      draw(); if (phase === 'review') showReview();
    };
    const lookup = async (code) => {
      let info = null;
      try { info = await fl.call('svc.barcodeInfo', { code }); } catch (e) { info = null; }
      if (!open) return;
      if (info && info.product && info.product.id !== opts.editId) { // never add the same pack twice
        R.existing = info.product; dupWait = true; draw();
        const box = $d('.ps-dup');
        box.classList.remove('hidden');
        box.innerHTML = `<b>${esc(t('already_product', { name: pname(info.product) || info.product.name }))}</b><div><button type="button" class="ghost ps-anyway">${t('add_anyway')}</button><button type="button" class="primary ps-open">${t('open_it')}</button></div>`;
        box.querySelector('.ps-open').onclick = () => { R.choice = 'open'; finish('open'); };
        box.querySelector('.ps-anyway').onclick = () => { R.choice = 'anyway'; dupWait = false; box.classList.add('hidden'); draw(); };
        return;
      }
      if (info && info.memory) { known(info.memory, 'memory'); return; }
      // the shared FaceLedger catalog (only barcode, names, size, MRP, category): never waited for
      fl.call('catalog.lookup', { code }).then((c) => { if (c && open) known(c, 'catalog'); }).catch(() => {});
    };
    const gotCode = (raw) => {
      const code = PS.productCode(raw);
      if (!code || R.barcode || !open) return;
      R.barcode = code; try { if (navigator.vibrate) navigator.vibrate(40); } catch (e) { /* none */ }
      draw(); lookup(code);
    };
    if (R.barcode) lookup(R.barcode);

    // ---- the high-resolution still, and reading it ----
    const toCanvas = (src) => new Promise((ok, no) => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0); ok(c); }; im.onerror = no; im.src = src; });
    /** One still for reading: native CameraX (phone app), else the web camera's photo, else the live frame. */
    const takeStill = async (step) => {
      if (fakeStill) { const c = fakeStill(step); return c ? { canvas: c, latin: null } : { skipped: true }; }
      if (nativeStill) {
        stopLive(); // one camera at a time
        let r = null;
        try { r = await fl.call('device.captureStill', { tip: t(step === 'front' ? 'ps_front' : 'ps_price'), shutter: t('ps_shutter'), torch: t('ps_torch'), skip: t('ps_skip'), cancel: t('cancel'), canSkip: step === 'price' }); } catch (e) { r = { status: 'error', error: e.message }; }
        await startLive();
        if (!r || r.status === 'skipped') return { skipped: true };
        if (r.status !== 'ok') return { failed: true, error: r && r.error };
        const canvas = await toCanvas(r.jpeg); r.jpeg = null; // the still lives only in memory, and only until read
        if (!r.lines) { engNotReady({ message: r.textError }); return { canvas, latin: [] }; } // English not read (the reader isn't on the phone yet)
        return { canvas, latin: (r.lines || []).map((l) => ({ text: l.text, conf: l.conf, x: l.x, y: l.y, w: l.w, h: l.h, src: 'mlkit' })) };
      }
      const g = grab(); if (!g) return { failed: true };
      try { // the web camera's own still (full sensor size where the phone offers it)
        const tr = stream && stream.getVideoTracks()[0];
        if (tr && window.ImageCapture && g.rel) {
          const bmp = await createImageBitmap(await new window.ImageCapture(tr).takePhoto());
          const r = g.rel, c = document.createElement('canvas'), side = Math.round(Math.min(r.w * bmp.width, r.h * bmp.height));
          c.width = c.height = side; c.getContext('2d').drawImage(bmp, r.x * bmp.width, r.y * bmp.height, side, side, 0, 0, side, side); bmp.close && bmp.close();
          return { canvas: c, latin: null };
        }
      } catch (e) { /* not offered: the live frame (at the camera's own size, not upscaled) */ }
      return { canvas: g.sq, latin: null };
    };
    /** Read one still: Latin (ML Kit, else Tesseract eng) and Bangla (Tesseract ben) separately; barcode too. */
    const readStill = async (still) => {
      const c = still.canvas;
      if (!R.barcode) gotCode(await readCode(c));
      if (R.known || !canRead && !still.latin) return [];
      let latin = still.latin;
      if (!latin && canRead) { try { latin = await READ.lines(c, 'eng'); } catch (e) { engNotReady(e); latin = []; } }
      const latinAll = (latin && latin.all) || latin || [];
      latin = (latin || []).filter((l) => PS.scriptOf(l.text) === 'latin');
      const hs = latin.filter((l) => l.conf >= 60).map((l) => l.h).sort((a, b) => a - b);
      let bangla = [];
      if (canRead && !R.known) { try { bangla = await READ.lines(c, 'ben', hs.length ? { textHeight: hs[Math.floor(hs.length / 2)] } : {}); } catch (e) { bangla = []; } }
      const banglaAll = bangla.all || bangla;
      // the Bangla reader also "reads" English print as Bangla: drop what sits on a clear English line
      bangla = bangla.filter((b) => PS.scriptOf(b.text) === 'bn' && !latin.some((l) => l.conf >= 70 && Math.abs(l.y + l.h / 2 - (b.y + b.h / 2)) < Math.max(l.h, b.h) * 0.6 && Math.min(l.x + l.w, b.x + b.w) - Math.max(l.x, b.x) > Math.min(l.w, b.w) * 0.5));
      const named = latin.concat(bangla).sort((a, b) => a.y - b.y || a.x - b.x);
      named.all = latinAll.concat(banglaAll.filter((b) => PS.scriptOf(b.text) === 'bn' || /\d/.test(b.text))); // for sizes and prices
      return named;
    };
    // a photo is kept only when a pack is really there: words on it, or a barcode (never the floor or a wall)
    const packSeen = (ls) => !!(R.barcode || R.known) || (ls || []).some((l) => (l.conf == null || l.conf >= 55) && ((String(l.text).match(/[A-Za-z\u0980-\u09FF]/g) || []).length >= 3));
    // "a clear object filling the square": a pack has print, edges and colour; a floor or a wall is plain
    const objectLike = (cv) => {
      try {
        const n = 64, c = document.createElement('canvas'); c.width = c.height = n;
        const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(cv, 0, 0, n, n);
        const d = g.getImageData(0, 0, n, n).data, L = new Float32Array(n * n);
        let sum = 0, sum2 = 0, sat = 0;
        for (let i = 0; i < n * n; i++) { const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2]; const y = 0.299 * r + 0.587 * gg + 0.114 * b; L[i] = y; sum += y; sum2 += y * y; sat += Math.max(r, gg, b) - Math.min(r, gg, b); }
        let grad = 0;
        for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x; grad += Math.abs(L[i + 1] - L[i - 1]) + Math.abs(L[i + n] - L[i - n]); }
        grad /= (n - 2) * (n - 2); const sd = Math.sqrt(Math.max(0, sum2 / (n * n) - (sum / (n * n)) ** 2));
        window.__flObj = { grad: +grad.toFixed(1), sd: +sd.toFixed(1), sat: +(sat / (n * n)).toFixed(1) }; // (tests)
        return grad >= 14 && sd >= 28;
      } catch (e) { return true; }
    };
    let autoHold = 0;
    const shoot = async (step, manual) => {
      if (reading || !open) return;
      reading++; draw();
      let rejected = false;
      try {
        const still = await takeStill(step);
        if (still.canvas) lines[step] = await readStill(still);
        if (still.canvas && step === 'front' && !teachOnly) {
          if (packSeen(lines[step]) || objectLike(still.canvas)) { R.photo = productPhoto(still.canvas); photoLocked = true; if (canSee) addLook(still.canvas, true); }
          else { rejected = true; lines[step] = []; }
        }
        if (still.failed && still.error && still.error !== 'cancelled') toast(t('ps_still_failed'), 'bad');
      } catch (e) { /* keep what was found */ }
      reading--;
      if (!open) return;
      if (rejected) { // nothing readable: no photo, ask again for the front of the pack
        autoHold = Date.now() + (nativeStill ? 1e12 : 2500); steadyAt = 0; bestSharp = -1; best = null;
        window.__flLastReject = Date.now(); // (tests)
        if (manual || nativeStill) toast(t('ps_no_pack'), 'bad');
        draw(); return;
      }
      phase = R.known ? (canSee && !R.cameraKnows ? 'teach' : 'review') : step === 'front' ? 'price' : canSee && !R.cameraKnows ? 'teach' : 'review';
      draw();
      if (phase === 'review') showReview();
    };
    go.onclick = () => { if (phase === 'front') shoot('front', true); else if (phase === 'price') shoot('price', true); else if (phase === 'teach') { phase = 'review'; draw(); showReview(); } };

    // ---- teaching the product camera: turn the pack ----
    let lastFeat = null, lookBusy = false, lastLookAt = 0, photoLocked = false, best = null, bestSharp = -1;
    const lookOf = async (sq) => { const c = document.createElement('canvas'); c.width = c.height = 224; c.getContext('2d').drawImage(sq, 0, 0, 224, 224); return EYE.look(c); };
    const addLook = async (sq, force) => {
      if (lookBusy || R.looks.length >= 4 || !(await eyeReady)) return;
      lookBusy = true;
      try {
        const feat = await lookOf(sq), m = EYE.matcher;
        if (force || !lastFeat || m.alike(lastFeat, feat) < 0.92) {
          const next = PM.addLook(R.looks, m.encode(feat));
          if (next.length > R.looks.length && R.looks.length < 4) { R.looks = next; lastFeat = feat; try { if (navigator.vibrate) navigator.vibrate(30); } catch (e) { /* none */ } }
        }
        if (R.looks.length >= 4) { R.cameraKnows = true; if (phase === 'teach') { phase = teachOnly ? 'teach' : 'review'; if (teachOnly) setTimeout(() => finish('done'), 400); else showReview(); } }
        draw();
      } catch (e) { /* keep looking */ }
      lookBusy = false;
    };

    // ---- the live loop: barcode, the best front photo, the turning ----
    let steadyAt = 0, lastSmall = null;
    const tick = async () => {
      if (!open || !done) return;
      const now = Date.now();
      const g = (phase === 'review' || reading) ? null : grab();
      if (g) {
        if (!R.barcode && !teachOnly) gotCode(await readCode(g.full));
        if (phase === 'front' && !teachOnly) {
          const s = sharpness(g.sq);
          if (!photoLocked && s > bestSharp) { bestSharp = s; best = document.createElement('canvas'); best.width = g.sq.width; best.height = g.sq.height; best.getContext('2d').drawImage(g.sq, 0, 0); if (now - t0 > 1000 && (R.barcode || R.known)) R.photo = productPhoto(best); }
          // the web camera: take the front still by itself when the view is steady and sharp
          if (!nativeStill && !fakeStill && !reading) {
            const small = document.createElement('canvas'); small.width = small.height = 32; small.getContext('2d').drawImage(g.sq, 0, 0, 32, 32);
            const px = small.getContext('2d').getImageData(0, 0, 32, 32).data; let diff = 0;
            if (lastSmall) { for (let i = 0; i < px.length; i += 4) diff += Math.abs(px[i] - lastSmall[i]); diff /= 1024; }
            lastSmall = px; steadyAt = diff < 6 ? steadyAt || now : 0;
            if (now - t0 > 1800 && now > autoHold && steadyAt && now - steadyAt > 700 && s >= bestSharp * 0.8) shoot('front');
          }
          if (nativeStill && now - t0 > 1800 && now > autoHold && !reading && !R.known) shoot('front'); // the phone app: on to the still screen (it takes the picture by itself)
        }
        if (phase === 'teach' && canSee && !R.cameraKnows && now - lastLookAt > 450) { lastLookAt = now; addLook(g.sq, false); }
      }
      // a known barcode came before the photo: once the photo is there, on to teaching (no reading needed)
      if (R.known && (phase === 'front' || phase === 'price') && !reading && (R.photo || now - t0 > 3000)) { phase = canSee && !R.cameraKnows ? 'teach' : 'review'; draw(); if (phase === 'review') showReview(); }
      if (fakeStill && phase === 'front' && !reading && now - t0 > 1200 && now > autoHold && !R.known) shoot('front');
      if (fakeStill && phase === 'price' && !reading) shoot('price');
      if (!canSee && phase === 'teach') { phase = 'review'; draw(); showReview(); }
      setTimeout(tick, 140);
    };
    tick();

    // ---- the choices: chips per field, the best guess picked; nothing is filled without being shown ----
    const pick = { en: [], bn: [], size: '', mrp: 0 };
    function showReview() {
      if (!open || $d('.ps-review').dataset.on) return;
      $d('.ps-review').dataset.on = '1';
      stopLive();
      dlg.classList.add('reviewing');
      const c = cands(), k = R.known;
      const chips = k ? {
        en: k.name_en ? [{ text: k.name_en, pick: 1 }] : [], bn: k.name_bn ? [{ text: k.name_bn, pick: 1 }] : [],
        sizes: k.unit ? [{ value: k.unit, pick: 1 }] : [], prices: k.price ? [{ value: k.price, pick: 1 }] : [],
      } : (c || { en: [], bn: [], sizes: [], prices: [] });
      pick.en = chips.en.filter((x) => x.pick).sort((a, b) => a.pick - b.pick).map((x) => x.text);
      pick.bn = chips.bn.filter((x) => x.pick).sort((a, b) => a.pick - b.pick).map((x) => x.text);
      pick.size = (chips.sizes.find((x) => x.pick) || {}).value || '';
      pick.mrp = (chips.prices.find((x) => x.pick) || {}).value || 0;
      const box = $d('.ps-review');
      const nameRow = (key, label, list, lang) => `<div class="rv-row" data-r="${key}"><div class="rv-h">${label}</div>${list.length
        ? `<div class="rv-chips">${list.map((x) => `<button type="button" class="rv-chip" data-v="${esc(x.text)}" lang="${lang}">${esc(x.text)}<i></i></button>`).join('')}</div><div class="rv-val" lang="${lang}"></div>`
        : `<input class="rv-in" data-in="${key}" lang="${lang}" placeholder="${t(key === 'en' ? 'ps_type_en' : 'ps_type_bn')}" autocomplete="off">`}</div>`;
      const oneRow = (key, label, list, show) => `<div class="rv-row" data-r="${key}"><div class="rv-h">${label}</div>${list.length
        ? `<div class="rv-chips">${list.map((x) => `<button type="button" class="rv-chip one" data-v="${esc(String(x.value))}">${esc(show(x.value))}</button>`).join('')}</div>`
        : key === 'size'
          ? `<div class="rv-inrow"><input class="rv-in" data-in="size" inputmode="decimal" placeholder="${t('ps_type_size')}" autocomplete="off"><select class="rv-unit">${['g', 'kg', 'ml', 'L', 'pcs'].map((u) => `<option>${u}</option>`).join('')}</select></div>`
          : `<div class="rv-inrow"><span class="cur">৳</span><input class="rv-in" data-in="mrp" inputmode="decimal" placeholder="${t('ps_type_mrp')}" autocomplete="off"></div>`}</div>`;
      box.innerHTML = `${R.from ? `<div class="rv-from">${t(R.from === 'catalog' ? 'ps_from_catalog' : 'ps_from_memory')}</div>` : ''}
        ${nameRow('en', t('ps_en_name'), chips.en, 'en')}${nameRow('bn', t('ps_bn_name'), chips.bn, 'bn')}
        ${oneRow('size', t('ps_size_h'), chips.sizes, (v) => v)}${oneRow('mrp', t('ps_mrp_h'), chips.prices, (v) => fmt(v))}`;
      box.classList.remove('hidden');
      const paint = () => {
        for (const key of ['en', 'bn']) {
          const r = box.querySelector(`[data-r="${key}"]`); if (!r || !r.querySelector('.rv-chips')) continue;
          r.querySelectorAll('.rv-chip').forEach((b) => { const i = pick[key].indexOf(b.dataset.v); b.classList.toggle('on', i >= 0); b.querySelector('i').textContent = i >= 0 ? digits(i + 1) : ''; });
          r.querySelector('.rv-val').textContent = pick[key].join(' ');
        }
        box.querySelectorAll('[data-r="size"] .rv-chip').forEach((b) => b.classList.toggle('on', b.dataset.v === pick.size));
        box.querySelectorAll('[data-r="mrp"] .rv-chip').forEach((b) => b.classList.toggle('on', Number(b.dataset.v) === pick.mrp));
      };
      box.addEventListener('click', (e) => {
        const b = e.target.closest('.rv-chip'); if (!b) return;
        const key = b.closest('.rv-row').dataset.r;
        if (key === 'en' || key === 'bn') { const i = pick[key].indexOf(b.dataset.v); if (i >= 0) pick[key].splice(i, 1); else pick[key].push(b.dataset.v); } // the name is built in tap order
        else if (key === 'size') pick.size = pick.size === b.dataset.v ? '' : b.dataset.v;
        else pick.mrp = pick.mrp === Number(b.dataset.v) ? 0 : Number(b.dataset.v);
        paint();
      });
      paint();
      phase = 'review'; draw();
      go.classList.remove('hidden'); go.textContent = t('ps_use'); go.onclick = useThese;
    }
    function useThese() {
      const box = $d('.ps-review'), inp = (k) => { const x = box.querySelector(`[data-in="${k}"]`); return x ? x.value.trim() : ''; };
      R.nameEn = pick.en.length ? pick.en.join(' ') : inp('en');
      R.nameBn = pick.bn.length ? pick.bn.join(' ') : inp('bn');
      if (pick.size) R.size = pick.size;
      else if (inp('size')) { const n = Number(M.bnToAsciiDigits(inp('size'))); if (n > 0) R.size = `${n} ${box.querySelector('.rv-unit').value}`; }
      if (pick.mrp) R.mrp = pick.mrp;
      else if (inp('mrp')) { const v = M.toPaisa(inp('mrp')); if (v > 0) R.mrp = v; }
      R.category = (R.known && R.known.category) || PS.guessCategory(R.nameEn, R.nameBn, I18N.getLang() === 'bn' ? 'bn' : 'en');
      finish('use');
    }

    await result;
    open = false;
    if (!R.photo && best && !teachOnly && packSeen(lines.front)) R.photo = productPhoto(best); // never a photo of nothing
    if (R.how === 'stop' && R.known) { // stopped early: what a known barcode gives is still offered (to check in the form)
      R.nameEn = R.known.name_en; R.nameBn = R.known.name_bn; R.size = R.known.unit; R.mrp = R.known.price; R.category = R.known.category;
    }
    stopLive();
    if (window.__flScanFrame) window.__flScanLines = { front: lines.front.map((l) => `${l.src}|${Math.round(l.conf)}|${Math.round(l.h)}|${l.text}`), price: lines.price.map((l) => `${l.src}|${Math.round(l.conf)}|${Math.round(l.h)}|${l.text}`) }; // (tests)
    lines.front = []; lines.price = [];
    dlg.close(); dlg.remove();
    S.scanPause = false; applyCameras();
    if (canRead) READ.rest();
    window.__flLastScan = { ...R, photo: R.photo ? R.photo.length : 0, looks: R.looks.length }; // (tests)
    return R;
  }

  // diagnostics: time spent drawing the screen (see vision.js trace)
  const traced = (name, fn) => function (...a) { const t0 = performance.now(); try { return fn.apply(this, a); } finally { if (window.__flTraceAdd) window.__flTraceAdd(name, t0); } };
  setTimeout(() => {
    renderDetail = traced('renderDetail', renderDetail); renderArrivals = traced('renderArrivals', renderArrivals); renderCustomerList = traced('renderCustomerList', renderCustomerList);
    renderBanners = traced('renderBanners', renderBanners); applyCameras = traced('applyCameras', applyCameras); onUnknown = traced('onUnknown', onUnknown); onRecognized = traced('onRecognized', onRecognized);
  }, 0);

  // ---------- one-time setup checklist ----------
  function setupTasks() {
    const out = [];
    if (OFFLINE && S.backup && can('backup.manage') && S.backup.auto && S.backup.auto.supported && S.backup.customers > 0) {
      out.push({ id: 'backup', done: !!S.backup.auto.folder, title: t('fin_backup'), sub: t(NATIVE ? 'auto_setup_banner_phone' : 'auto_setup_banner'), btn: t('fin_choose_folder') });
    }
    if (NATIVE && S.bgStatus && keepWatching() && can('cameras.manage')) {
      out.push({ id: 'background', done: !!(S.bgStatus.battery && S.bgStatus.notifications), title: t('fin_background'), sub: t('bg_banner'), btn: t('bg_setup') });
    }
    return out;
  }
  // ONE list of open setup steps — the Welcome card, the Home banner, the "Finish setting up" sheet and
  // the red dot on More all read it, so their counts can never disagree.
  const shopNameOf = () => ((S.settings && S.settings.shop && S.settings.shop.name) || (S.app && S.app.shop && S.app.shop.name) || '').trim();
  function setupSteps() {
    const out = [];
    if (!S.hideGettingStarted) {
      const hasShop = !!shopNameOf(); // (the same name the header shows)
      const hasCam = ((S.app.local && S.app.local.cameras) || []).some((c) => c.enabled);
      const hasCust = S.customers.length > 0;
      const hasProd = !can('product.manage') || !S.catalogOk || (S.catalog || []).length > 0;
      if (!hasShop || !hasCam || !hasCust || !hasProd) out.push(
        { id: 'shop', done: hasShop, title: t('gs_shop'), sub: t('gs_shop_s'), btn: t('gs_open'), row: can('settings.manage') ? 'shop' : '' },
        { id: 'cameras', done: hasCam, title: t('gs_camera'), sub: t(PHONE ? 'gs_camera_s_phone' : 'gs_camera_s'), btn: t('gs_open'), row: can('cameras.manage') ? 'cameras' : '' },
        { id: 'first', done: hasCust, title: t('gs_first'), sub: t('gs_first_s'), btn: '', row: '' },
        ...(can('product.manage') ? [{ id: 'products', done: hasProd, title: t('tip_products'), sub: t('tip_products_sub'), btn: t('gs_open'), task: true }] : []));
    }
    return out.concat(setupTasks().map((x) => ({ ...x, task: true, row: x.id })));
  }
  const attnSeen = () => { try { return JSON.parse(localStorage.getItem('fl.attnSeen') || '[]'); } catch (e) { return []; } };
  /** More-menu rows that need attention and have not been opened yet (the red dots). */
  function attnRows() {
    if (!S.app || !S.app.permissions || S.app.locked) return [];
    const seen = attnSeen(), have = new Set(settingsTabs().map(([k]) => k));
    return [...new Set(setupSteps().filter((x) => !x.done && x.row && have.has(x.row) && !seen.includes(x.row)).map((x) => x.row))];
  }
  function attnOpened(row) {
    const seen = attnSeen(); if (seen.includes(row)) return;
    try { localStorage.setItem('fl.attnSeen', JSON.stringify(seen.concat(row).slice(-20))); } catch (e) { /* storage off */ }
  }
  function setupSheet() {
    const draw = () => {
      const tasks = setupSteps(), left = tasks.filter((x) => !x.done).length;
      return `<h2>${t('fin_title')}</h2><p class="muted" style="margin-top:-4px">${left ? t(left === 1 ? 'fin_left_1' : 'fin_left', { n: left }) : t('fin_all_done')}</p>
        <div class="setup-list">${tasks.map((x) => `<div class="bg-row ${x.done ? 'ok' : ''}"><span class="bg-ic">${x.done ? '✓' : '!'}</span><div class="b"><b>${x.title}</b><small>${x.sub}</small></div>
          ${x.done ? `<span class="chip clear">${t('bg_ok')}</span>` : x.task ? `<button type="button" class="primary" data-task="${x.id}">${x.btn}</button>` : x.row ? `<button type="button" class="primary" data-row="${x.row}">${x.btn}</button>` : ''}</div>`).join('')}</div>
        <div class="dlg-foot">${left ? `<button type="button" id="setupLater">${t('fin_later')}</button>` : ''}<button type="button" data-close>${t('close')}</button></div>`;
    };
    openDialog({
      html: draw(),
      onOpen() {
        const wire = () => {
          const l = $('#setupLater');
          if (l) l.onclick = () => { try { localStorage.setItem('fl.setupSnooze', String(Date.now() + 3 * DAY)); } catch (e) { /* storage off */ } closeDialog(); renderBanners(); };
          $$('#dlg [data-close]').forEach((b) => (b.onclick = () => closeDialog()));
          $$('#dlg [data-row]').forEach((b) => (b.onclick = () => { closeDialog(); S.settingsTab = b.dataset.row; S.settingsOpen = true; attnOpened(b.dataset.row); setTab('settings'); }));
          $$('#dlg [data-task]').forEach((b) => (b.onclick = async () => {
            if (b.dataset.task === 'background') { closeDialog(); S.settingsTab = 'background'; S.settingsOpen = true; setTab('settings'); return; }
            if (b.dataset.task === 'products') { closeDialog(); starterDialog(); return; }
            try {
              await fl.call('backup.auto.choose'); await refreshBackup();
              if (S.backup.auto.folder) toast(t('auto_done', { folder: S.backup.auto.folder }));
            } catch (e) { if (e && e.name !== 'AbortError' && !/abort/i.test(e.message || '')) toast(e.message, 'bad'); }
            if (!setupSteps().some((x) => !x.done)) { closeDialog(); renderBanners(); return; } // all done
            const f = $('#dlg form') || $('#dlg'); if (f && $('#dlg').open) { f.innerHTML = draw(); wire(); }
          }));
        };
        wire();
      },
    });
  }

  const RENEW_TEL = '+8801344472497', RENEW_TEL_SHOW = '01344-472497'; // (FaceLedger Online: renewals)
  function renderBanners() {
    const el = $('#banners');
    if (!el) return;
    const out = [];
    const L = S.app.licence || {};
    const renewBtn = KEYED() ? ` <button data-renew>${t('renew_key')}</button>` : '';
    if (KEYED() && L.reason === 'clock') out.push(['bad', t('lic_clock')]);
    else if (KEYED() && L.state === 'readonly') out.push(['bad', t('lic_readonly_off') + renewBtn]);
    else if (KEYED() && L.state === 'grace') out.push(['warn', t('lic_grace_off', { n: L.daysLeft }) + renewBtn]);
    else if (KEYED() && L.state === 'active' && L.daysLeft <= 5) out.push(['warn', t('lic_expiring', { n: L.daysLeft, seller: esc(sellerName()) }) + renewBtn]);
    else if (L.reason === 'revoked') out.push(['bad', t('lic_revoked')]);
    else if (L.state === 'readonly') out.push(['bad', L.reason === 'suspended' ? t('lic_suspended') : L.reason === 'offline_too_long' ? t(isOnline() ? 'lic_offline_now' : 'lic_offline_soon') : L.reason === 'invalid' && isOnline() ? t('lic_invalid') : t('lic_readonly')]);
    else if (L.state === 'grace') out.push(['warn', L.reason === 'offline_soon' ? t('lic_offline_soon') : t('lic_grace', { n: L.daysLeft })]);
    else if (isOnline() && L.state === 'active' && L.daysLeft <= 5) out.push(['sub', t('lic_sub_line', { n: digits(L.daysLeft) })]); // (b097: one line, Home only)
    if (S.lowSpace) out.push(['warn', `<b>${t('space_low')}</b> ${t('space_low_sub')}`]); // (b102)
    const skew = S.app.sync && S.app.sync.clockSkew;
    if (skew && Math.abs(skew) > 5 * 60000) out.push(['warn', t('clock_wrong', { n: Math.round(Math.abs(skew) / 60000) })]);
    if (OFFLINE && S.backup && can('backup.manage')) {
      const A = S.backup.auto || {};
      const lastAny = Math.max(S.backup.lastExport || 0, A.last || 0);
      if (A.folder && A.permission !== 'granted') out.push(['warn', `${t(NATIVE ? 'auto_paused_phone' : 'auto_paused')} <button data-auto-resume>${t('auto_resume')}</button>`]);
      else if (A.folder && A.error && Date.now() - (A.last || 0) > 2 * DAY) out.push(['bad', `${t('auto_failed', { err: esc(A.error) })} <button data-auto-setup>${t('auto_change')}</button>`]);
      // not set up yet: that is a setup task (the "Finish setup" line), not a banner
      else if (A.folder && S.backup.customers > 0 && Date.now() - lastAny > 7 * DAY) out.push(['warn', `${t('backup_reminder', { when: lastAny ? ago(lastAny) : t('never') })} <button data-backup-now>${t('backup_now')}</button>`]);
    }
    if (vision && vision.kind === 'sface' && vision.classicFailed && S.faceMigrateDone && facesWaiting() > 0) out.push(['warn', `${t(facesWaiting() === 1 ? 'fm_banner_one' : 'fm_banner', { n: digits(facesWaiting()) })} <button data-goto="recognition">${t('fm_see_who')}</button>`]);
    if (S.newUpdate) out.push(['info', `${t('update_title')} <button id="updNow">${t('update_now')}</button>`]);
    if (S.update) out.push(['info', `${t('update_ready', { v: S.update.version })} <button id="updBtn">${t('restart_update')}</button>`]);
    // one-time setup tasks: one small line, not a banner each (real problems above stay banners)
    const left = S.app.permissions && !S.app.locked ? setupSteps().filter((x) => !x.done).length : 0;
    // the red dot on More always has a matching dot on a row inside, and clears once that row is opened
    const nb = $('#nav [data-tab=settings]'); if (nb) nb.classList.toggle('dot', attnRows().length > 0);
    let snoozed = 0; try { snoozed = +localStorage.getItem('fl.setupSnooze') || 0; } catch (e) { /* storage off */ }
    const strip = left && S.tab === 'counter' && Date.now() > snoozed && !PHONE // (phones: one small card under today's list)
      ? `<button type="button" class="setup-strip" id="setupOpen"><span class="ring">${digits(left)}</span><span class="tx">${t(left === 1 ? 'fin_left_1' : 'fin_left', { n: left })}</span><span class="chev">›</span></button>` : '';
    // b097: the subscription line — Home only, and its ✕ hides it until tomorrow
    let subHid = ''; try { subHid = localStorage.getItem('fl.subHide') || ''; } catch (e) { /* */ }
    const todayKey = new Date().toDateString();
    el.innerHTML = out.filter(([k]) => k !== 'sub' || (S.tab === 'counter' && subHid !== todayKey)).map(([k, h]) => (k === 'sub'
      ? `<div class="banner warn sub-line"><button type="button" class="sub-go" id="subGo">${h} <b>${t('lic_renew')} ›</b></button><button type="button" class="sub-x" id="subX" aria-label="${t('close')}">✕</button></div>`
      : `<div class="banner ${k}">${h}</div>`)).join('') + strip;
    const sx = $('#subX'); if (sx) sx.onclick = () => { try { localStorage.setItem('fl.subHide', todayKey); } catch (e) { /* */ } renderBanners(); };
    const sg = $('#subGo'); if (sg) sg.onclick = () => openDialog({ sheet: 'up', html: `<div class="kn sub-sheet"><span class="cs-grip" aria-hidden="true"></span><h2>${t('lic_renew_t')}</h2><p>${t('lic_expiring_online', { n: digits(L.daysLeft) })}</p><a class="primary big sub-call" href="tel:${RENEW_TEL}" id="subCall">${li(P_PHONE, 20)} ${locDigits(RENEW_TEL_SHOW)}</a><button type="button" class="linkish" data-close>${t('close')}</button></div>`,
      onOpen(f) { const a = $('#subCall', f); a.onclick = (e) => { e.preventDefault(); fl.call('open.url', { url: 'tel:' + RENEW_TEL }).catch(() => { window.location.href = 'tel:' + RENEW_TEL; }); }; } });
    // the Welcome card lists the same steps: redraw it if its open count has drifted from the banner's
    const gsCard = $('#detail-counter .gs');
    if (gsCard && !S.current && !S.detail && gsCard.querySelectorAll('.gs-step:not(.done)').length !== left) renderDetail();
    const so = $('#setupOpen'); if (so) so.onclick = setupSheet;
    const ub = $('#updBtn'); if (ub) ub.onclick = () => fl.call('app.installUpdate');
    const un = $('#updNow'); if (un) un.onclick = () => { const u = S.newUpdate; if (u && !($('#dlg') && $('#dlg').open)) updateDialog(u.rel, u.info, u.cur); };
    $$('[data-renew]', el).forEach((b) => (b.onclick = keyDialog));
    $$('[data-backup-now]', el).forEach((b) => (b.onclick = async () => { await call('backup.export'); S.backup = await fl.call('backup.status'); renderBanners(); }));
    $$('[data-auto-resume]', el).forEach((b) => (b.onclick = async () => { await call('backup.auto.resume'); await refreshBackup(); }));
    $$('[data-auto-setup]', el).forEach((b) => (b.onclick = async () => { try { await fl.call('backup.auto.choose'); await refreshBackup(); if (S.backup.auto.folder) toast(t('auto_done', { folder: S.backup.auto.folder })); } catch (e) { if (e && e.name !== 'AbortError' && !/abort/i.test(e.message || '')) toast(e.message, 'bad'); } }));
  }
  /** Unlock accepted: the lock screen turns into the app background with a small spinner (never black). */
  function lockOpening() { const ls = $('#lockLayer .lockscreen'); if (ls) ls.classList.add('opening'); }
  const afterPaint = (fn) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(fn, 0)));
  function renderLock() {
    const layer = $('#lockLayer');
    if (!layer) return;
    if (!S.app.locked) {
      if (layer.innerHTML) {
        layer.innerHTML = '';
        // Home shows first; the camera and the reading of what waited behind the lock come right after
        afterPaint(() => {
          if (vision && vision.ready && !homeCamOff()) vision.start();
          // what could not be read behind the lock (products with their photos, settings) is read now
          if (!S.catalogOk || !S.settingsOk) Promise.all([S.catalogOk ? null : reloadProducts(), S.settingsOk ? null : reloadSettings()]).then(() => { if (S.current) renderDetail(); });
        });
        setTimeout(callReturned, 400); // a "you called…" question that waited behind the lock
        updateTodayStrip(); // Home's numbers could not be read behind the lock
        if (S.pendingOpen) { const id = S.pendingOpen; S.pendingOpen = null; setTab('counter'); showCustomer(id, false, false); }
      }
      return;
    }
    if (layer.innerHTML) return;
    if (vision && !keepWatching()) vision.stop(); // the phone app keeps watching behind the lock
    const pad = pinPad(async (pin) => { await fl.call('auth.unlock', { pin }); lockOpening(); await refreshState(); });
    const me = S.app.me;
    layer.innerHTML = `<div class="lockscreen"><div class="card">
      <div class="lock-head"><span class="av lock-av">${esc(initials(me.name))}</span><div><b>${esc(me.name)}</b><small>${t('role_' + me.role)} · ${t('locked_title')}</small></div></div>
      <div id="bioBox"></div>${pad.html}
      <div class="dlg-foot"><button type="button" id="switchUser">${t('switch_user')}</button></div></div></div>`;
    pad.wire(layer);
    $('#switchUser').onclick = () => fl.call('auth.logout').then(refreshState);
    lockSeq++;
    bioAuto();
  }

  // ---------- fingerprint unlock (phone app) ----------
  // The phone's own sheet asks for the finger; the app never draws a "touch here" picture, because it
  // cannot know where the sensor is. The PIN pad stays as it is: fingerprint is only a shortcut.
  const ICON_FP = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/><path d="M14 13.12c0 2.38 0 6.38-1 8.88"/><path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/><path d="M2 12a10 10 0 0 1 18-6"/><path d="M2 16h.01"/><path d="M21.8 16c.2-2 .13-5.35 0-6"/><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"/><path d="M8.65 22c.21-.66.45-1.32.57-2"/><path d="M9 6.8a6 6 0 0 1 9 5.2v2"/></svg>';
  const bioTexts = (title) => ({ title: t(title || 'bio_title'), subtitle: [(S.app.me && S.app.me.name) || '', (S.settings && S.settings.shop && S.settings.shop.name) || (S.app.shop && S.app.shop.name) || ''].filter(Boolean).join(' · '), negative: t('bio_use_pin') });
  let lockSeq = 0, bioAutoFor = 0, bioBusy = false;
  async function refreshBio() { try { S.bio = await fl.call('bio.status'); } catch (e) { S.bio = null; } return S.bio; }
  /** The fingerprint part of the lock card: the button, or why the PIN is needed, or nothing at all. */
  async function drawBioBox() {
    if (!$('#bioBox')) return null;
    const st = await refreshBio();
    const box = $('#bioBox');
    if (!box) return st;
    const mine = !!(st && st.supported && st.enabled && st.allowed);
    const failed = mine && st.reason === 'failed';
    const offer = mine && (st.usable || failed); // after a restart / 72 hours the PIN is simply asked: nothing is offered
    box.innerHTML = `${st && st.supported && st.changed ? `<div class="bio-msg">${t('bio_changed')}</div>` : ''}${failed ? `<div class="bio-msg">${t('bio_failed3')}</div>` : ''}
      ${offer ? `<button type="button" class="bio-btn" id="bioBtn" ${failed ? 'disabled' : ''}>${ICON_FP}<span>${t('bio_use')}</span></button><div class="bio-or"><span>${t('bio_or_pin')}</span></div>` : ''}`;
    const b = $('#bioBtn'); if (b && !failed) b.onclick = () => bioTry();
    return st;
  }
  async function bioTry() {
    if (bioBusy || !S.app.locked || document.hidden) return;
    bioBusy = true;
    try {
      const r = await fl.call('bio.unlock', bioTexts());
      if (r.result === 'ok') { lockOpening(); await refreshState(); return; }
      if (r.result === 'background') bioAutoFor = 0; // the sheet was never shown: ask when the app is in front again
      await drawBioBox();
    } catch (e) { /* the PIN pad is still there */ } finally { bioBusy = false; }
  }
  /** Open the phone's fingerprint sheet by itself, once for each time the screen locks. */
  async function bioAuto() {
    if (!S.app || !S.app.locked || document.hidden) return;
    const st = await drawBioBox();
    if (!st || !st.usable || !S.app.locked || document.hidden || bioAutoFor === lockSeq) return;
    bioAutoFor = lockSeq;
    bioTry();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.app && S.app.locked && S.screen === 'main') bioAuto(); });

  /** Ask for a PIN in a small box. Resolves true when the signed-in user's PIN was right. */
  function askPin(title, check) {
    return new Promise((resolve) => {
      let ok = false;
      openDialog({
        html: `<h2>${title}</h2><label>${t('pin')}<input name="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" required></label>${foot(t('continue_btn'))}`,
        onSubmit: async (f) => { await check(f.pin.value); ok = true; },
        onClose: () => resolve(ok),
      });
    });
  }
  /** "Ask again for sensitive actions": fingerprint, or the PIN of the user who is signed in. */
  async function sure() {
    let r;
    try { r = await fl.call('bio.confirm', bioTexts('bio_confirm_title')); } catch (e) { return true; } // not the phone app: nothing to ask
    if (r.result === 'ok') return true;
    if (r.result === 'cancel' || r.result === 'background' || r.result === 'busy') return false;
    return askPin(t('bio_confirm_title'), (pin) => fl.call('bio.checkPin', { pin }));
  }
  let idleTimer = null, lastActivity = Date.now();
  function setupIdleLock() {
    clearInterval(idleTimer);
    const min = Number(S.app.local.idleLockMin) || 0;
    if (!min) return;
    idleTimer = setInterval(() => { if (!S.app.locked && Date.now() - lastActivity > min * 60000 && !$('#dlg').open) fl.call('auth.lock').then(refreshState); }, 15000);
  }
  ['mousemove', 'keydown', 'mousedown', 'touchstart'].forEach((ev) => document.addEventListener(ev, () => { lastActivity = Date.now(); }, { passive: true }));

  // keyboard shortcuts for a mouse+keyboard counter (ignored while typing or in a dialog)
  document.addEventListener('keydown', (e) => {
    if (S.screen !== 'main' || e.ctrlKey || e.metaKey || e.altKey) return;
    const el = document.activeElement;
    const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
    if (($('#dlg') && $('#dlg').open) || typing || S.app.locked) return;
    if (e.key === '?') { e.preventDefault(); openHelp(); return; }
    if (e.key === '/' && S.tab === 'customers') { const q = $('#q'); if (q) { e.preventDefault(); q.focus(); } return; }
    if (!S.current || (S.tab !== 'counter' && S.tab !== 'customers')) return;
    const act = { s: 'sale', p: 'pay', r: 'sms', e: 'edit', f: 'face' }[e.key.toLowerCase()];
    if (!act) return;
    const btn = document.querySelector(`${S.tab === 'counter' ? '#detail-counter' : '#detail-customers'} [data-act=${act}]`);
    if (btn && !btn.disabled) { e.preventDefault(); btn.click(); }
  });

  async function refreshBackup() {
    if (!OFFLINE) return;
    try { S.backup = await fl.call('backup.status'); } catch (e) { return; }
    renderBanners();
    if (S.tab === 'settings' && S.settingsTab === 'backup' && !$('#dlg').open) renderSettings();
  }
  fl.on('auto-backup', () => refreshBackup());

  // ---------- data ----------
  async function loadAll() {
    await Promise.all([reloadCustomers(), reloadProducts(), reloadSettings()]);
    refreshReorderBadge(); scheduleSummary(); takePendingOpen(); pushRemindPlan(2500); // (b093: the baki reminders, scheduled again at every start)
  }
  /** The phone app was opened from the night summary: go to Close the day. */
  async function takePendingOpen() {
    if (!NATIVE) return;
    try { const r = await fl.call('device.pendingOpen'); if (r && r.screen === 'closeday') { setTab('counter'); closeDayDialog(); } else if (r && r.screen) rmOpen(r.screen); } catch (e) { /* older app */ }
  }
  async function reloadCustomers() {
    try {
      const list = await fl.call('svc.listCustomers');
      S.customers = list; S.byId = new Map(list.map((c) => [c.id, c]));
      renderArrivals(); renderCustomerList(); updateTodayStrip();
      if (!S.current && !S.detail) renderDetail(); // the Welcome card and the setup banner read the same list:
      if (S.app) renderBanners();                   // keep both current so their counts always match
      // the backup reminder depends on how many customers there are: keep it current
      if (OFFLINE && S.backup && S.backup.customers !== list.length) fl.call('backup.status').then((b) => { S.backup = b; renderBanners(); }).catch(() => {});
    } catch (e) {}
  }
  async function reloadFaces() { if (vision) try { vision.setIndex(await fl.call('svc.faces')); } catch (e) {} }
  async function reloadProducts() {
    try { S.products = await fl.call('svc.products'); $('#productList').innerHTML = S.products.map((p) => `<option value="${esc(p.name)}">`).join(''); } catch (e) {}
    // S.catalogOk: the list was really read. After a cold start the app comes back locked, and a locked
    // app is refused the product list; it must be read again once the PIN (or fingerprint) is accepted.
    try { S.catalog = await listProductsL(); S.catalogOk = true; } catch (e) { S.catalog = S.catalog || []; S.catalogOk = false; }
    try { S.stock = await fl.call('svc.stockLevels'); } catch (e) { S.stock = S.stock || {}; }
    if (S.tab === 'settings' && (S.settingsTab === 'products' || S.settingsTab === 'suppliers')) renderSettings();
  }
  async function reloadSettings() { try { S.settings = await fl.call('svc.getSettings'); S.settingsOk = true; } catch (e) { S.settingsOk = false; }
    // b102: Home's header is the shop's name — set again once the settings (which carry it) have arrived
    if (PHONE && S.tab === 'counter' && S.screen === 'main') { const sn = S.settings && S.settings.shop && S.settings.shop.name; const cp = $('#crumbPage'); if (sn && cp && cp.textContent !== sn && !$('#crumbBack:not(.hidden)')) setCrumb(sn); } if (S.app && !S.app.locked) { if (!S.current && !S.detail) renderDetail(); renderBanners(); } }
  async function reloadDetail() {
    if (!S.current) { S.detail = null; renderDetail(); return; }
    if (!S.catalogOk && S.app && !S.app.locked) await reloadProducts(); // the product list (and which products have photos) before the page is drawn
    S.detailErr = false;
    try { const d = await fl.call('svc.getCustomer', { id: S.current }); if (d && d.customer) S.detail = d; else { S.detail = null; S.detailErr = true; } }
    catch (e) { S.detail = null; S.detailErr = true; }
    renderDetail();
  }

  let pendingTables = new Set(), dataTimer = null;
  // ---------- b102 A1: a save that did not reach the phone's storage is never silent ----------
  const SF = { n: 0, dlg: false, size: 0 };
  function saveFailBar(on) {
    let b = document.getElementById('saveFail');
    if (!on) { if (b) b.remove(); document.documentElement.classList.remove('save-failing'); return; }
    if (!b) {
      b = document.createElement('div'); b.id = 'saveFail'; b.setAttribute('role', 'alert');
      b.innerHTML = `<p>${t('sf_text')}</p><div class="sf-b"><button type="button" id="sfRetry">${t('sf_retry')}</button><button type="button" id="sfExport">${t('sf_export')}</button></div>`;
      document.body.appendChild(b);
      $('#sfRetry', b).onclick = async () => { const x = $('#sfRetry', b); x.disabled = true; try { await fl.flush(); } catch (e) { /* the bar stays */ } x.disabled = false; };
      $('#sfExport', b).onclick = async () => { try { const n = await fl.call('backup.export'); if (n) toast(t('sf_exported')); } catch (e) { toast(e.message, 'bad'); } };
    }
    document.documentElement.classList.add('save-failing');
  }
  fl.on('save-failed', () => {
    SF.n++; saveFailBar(true);
    if (SF.n >= 3 && !SF.dlg) { SF.dlg = true; openDialog({ html: `<div class="sf-dlg" id="sfDlg"><h2>${t('sf_title')}</h2><p>${t('sf_text')}</p></div><div class="dlg-foot"><button class="primary">${t('close')}</button></div>` }); }
  });
  fl.on('saved', (d) => { SF.n = 0; if (d && d.size) SF.size = d.size; saveFailBar(false); });
  /** b102: at start and once a day — little space left (under 3× the database, or under 50 MB) → an amber line. */
  async function storageCheck() {
    if (!navigator.storage || !navigator.storage.estimate) return;
    let e = null; try { e = await navigator.storage.estimate(); } catch (x) { return; }
    if (!e || !e.quota) return;
    const free = e.quota - (e.usage || 0), db = SF.size || 0;
    const low = free < 50 * 1024 * 1024 || (db > 0 && free < 3 * db);
    try { localStorage.setItem('fl.spaceCheck', String(Date.now())); } catch (x) { /* */ }
    if (low !== !!S.lowSpace) { S.lowSpace = low; if (S.app) renderBanners(); }
  }
  setTimeout(storageCheck, 4000);
  setInterval(storageCheck, DAY);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') return; let last = 0; try { last = +localStorage.getItem('fl.spaceCheck') || 0; } catch (x) { /* */ } if (Date.now() - last > DAY) storageCheck(); });
  fl.on('data-changed', (tables) => {
    tables.forEach((x) => pendingTables.add(x));
    clearTimeout(dataTimer);
    dataTimer = setTimeout(async () => {
      const tb = pendingTables; pendingTables = new Set();
      if (S.screen !== 'main') return;
      const jobs = [];
      if (['customers', 'entries', 'visits', 'sms'].some((x) => tb.has(x))) jobs.push(reloadCustomers());
      if (['customers', 'entries', 'reminders', 'settings'].some((x) => tb.has(x))) { pushRemindPlan(); if (S.tab === 'khata') rmTodayCard(); } // b093
      if (tb.has('reminders')) refreshRemMap(); // b100: the bells
      if (tb.has('customers')) jobs.push(reloadFaces());
      if (tb.has('products') || tb.has('stock_moves')) { jobs.push(reloadProducts()); refreshReorderBadge(); } // the More badge follows the stock
      if (['suppliers', 'purchases'].some((x) => tb.has(x)) && S.tab === 'settings' && S.settingsTab === 'suppliers') jobs.push(Promise.resolve().then(renderSettings));
      if (tb.has('settings')) jobs.push(reloadSettings());
      if (tb.has('voice_notes') || tb.has('settings') || tb.has('staff')) jobs.push(vnInfo()); // b083
      if (S.tab === 'history' && ['entries', 'customers'].some((x) => tb.has(x))) jobs.push(loadHistory(true));
      await Promise.all(jobs);
      if (S.current && ['customers', 'entries', 'visits', 'sms'].some((x) => tb.has(x))) await reloadDetail();
      if (tb.has('staff') && S.tab === 'settings' && S.settingsTab === 'staff') renderSettings();
      if (S.tab === 'reports' && ['entries', 'expenses', 'customers'].some((x) => tb.has(x))) renderReports();
      if (['entries', 'expenses', 'purchases', 'day_closings'].some((x) => tb.has(x))) updateTodayStrip(); // Home's Today card, even when not on view
    }, 250);
  });
  fl.on('state', (st) => { const prevLang = S.app && S.app.local.lang; S.app = st; I18N.setLang(st.local.lang); if (prevLang !== st.local.lang) localizeProducts(S.catalog); applyTheme(); if (prevLang && prevLang !== st.local.lang && S.screen === 'main') { S.screen = ''; } route(); if (S.screen === 'main') vnInfo(); else { const f = $('#vnFab'); if (f) f.classList.add('hidden'); } });
  fl.on('sync-status', (s) => { if (S.app) { S.app.sync = s; renderSyncPill(); renderBanners(); } });
  fl.on('update', (u) => { S.update = u; renderBanners(); });
  fl.on('bridges', () => { if (S.tab === 'settings' && S.settingsTab === 'cameras' && !$('#dlg').open && !document.activeElement.closest('.cam-cfg')) renderSettings(); });
  fl.on('install-available', () => { if (S.screen === 'main') updateChrome(); });
  setInterval(() => { if (S.screen === 'main') { renderSyncPill(); renderCrumbDate(); if (S.tab === 'counter') updateTodayStrip(); } }, 30000);

  // ---------- vision ----------
  const camKey = () => JSON.stringify(S.app.local.cameras || []);
  function startVision() {
    if (!vision) {
      vision = new Vision({
        settings: () => S.app.local.recognition,
        onLearn: (id, descriptor, kind) => { fl.call('svc.learnFace', { id, descriptor, kind }).catch(() => {}); },
        // moving to the phone engine: the classic engine recognised this customer for certain
        onMove: (id, descriptor) => { fl.call('svc.moveFace', { id, descriptor }).catch(() => {}); },
        labelFor: (id) => {
          const c = S.byId.get(id);
          if (!c) return null;
          return { name: c.name, due: c.due, label: c.name + (c.due > 0 && !amountsHidden() ? '  •  ' + fmt(c.due) : '') };
        },
        onFaceCount: (cam, n) => { S.faceCounts[cam] = n; },
        onRecognized,
        onUnknown,
        onFaceTap,
      });
      setVisionMsg(t('models_loading'));
      vision.init().then(async () => { setVisionMsg(''); await reloadFaces(); if (!homeCamOff() && (!S.app.locked || keepWatching())) vision.start(); setTimeout(() => { migrateFromPhotos().catch(() => {}); }, 6000); })
        .catch((e) => { console.error(e); setVisionMsg(t('models_failed') + ': ' + (e.code === 'face_engine_unavailable' ? t('face_engine_unavailable') : e.message)); });
    }
    applyCameras();
    if (vision.ready && !homeCamOff() && (!S.app.locked || keepWatching())) { reloadFaces(); vision.start(); }
  }
  /**
   * Customers saved with the classic face engine get a phone-engine code from their saved face photo
   * (provisional: they stay known to the classic engine until a live sighting confirms it). Customers
   * without a usable photo keep waiting to be recognised live. Nobody's face is ever removed.
   */
  async function migrateFromPhotos() {
    if (!vision || vision.kind !== 'sface' || !vision.engine || S.faceMigrating) return;
    const has = (a) => Array.isArray(a) && a.length;
    const waiting = (vision.faces || []).filter((f) => !has(f.sface) && has(f.descriptors)).map((f) => f.id);
    if (!waiting.length) { S.faceMigrateDone = true; return; }
    S.faceMigrating = true;
    let moved = 0;
    try {
      for (let i = 0; i < waiting.length; i += 10) {
        const ids = waiting.slice(i, i + 10).filter((id) => { const c = S.byId.get(id); return c && c.has_photo !== 0; });
        if (!ids.length) continue;
        let res = {};
        try { res = await fl.call('svc.photos', { ids }); } catch (e) { continue; }
        for (const id of ids) {
          const ph = res[id] && res[id].photo; if (!ph) continue;
          const img = new Image(); img.src = ph;
          try { await img.decode(); } catch (e) { continue; }
          let dets = [];
          try { dets = await vision.engine.detect(img, { nativeWidth: 640, nativeScore: 0.7 }); } catch (e) { continue; }
          const side = Math.min(img.naturalWidth, img.naturalHeight);
          const best = dets.filter((d) => d.descriptor && d.box.width >= side * 0.3 && d.score >= 0.7).sort((a, b) => b.box.width * b.box.height - a.box.width * a.box.height)[0];
          if (!best) continue;
          const r = await fl.call('svc.moveFace', { id, descriptor: Array.from(best.descriptor), fromPhoto: true }).catch(() => null);
          if (r && r.moved) moved++;
        }
      }
    } finally { S.faceMigrating = false; }
    S.faceMigrateDone = true; // only now are those still waiting really waiting (the Home banner)
    window.__flFaceMigrate = { tried: waiting.length, moved }; // (tests)
    if (moved) await reloadFaces();
    renderBanners();
  }
  /** Google's English reader is still downloading (Play services): say so, once per session. */
  function engNotReady(e) {
    if (!e || !/ocr_not_ready/.test(String(e.message || e)) || S.ocrWaitSaid) return;
    S.ocrWaitSaid = true; toast(t('ocr_eng_wait'));
  }
  /** How many customers can only be recognised by the classic engine (the owner is told; see Recognition). */
  const facesWaiting = () => (vision && vision.kind === 'sface' && vision.oldIndex ? vision.oldIndex.entries.filter((e) => !(vision.prov && vision.prov.has(e.id))).length : 0);
  function applyCameras() {
    renderCamCard();
    if (hdOnce()) return; // saved; the cameras restart with the new setting
    const host = $('#camGrid');
    if (!host || !vision) return;
    S.camKey = camKey();
    // while the barcode scanner uses the phone camera, the counter's own phone camera pauses
    const cams = homeCamOff() ? [] : (S.app.local.cameras || []).filter((c) => c.enabled && !(S.scanPause && c.kind === 'webcam'));
    vision.setCameras(cams, host);
    $('#camsEmpty').classList.toggle('hidden', cams.length > 0 || homeCamOff());
    // a camera switched off or removed while it was recording: its recording ends (and the app no
    // longer keeps running for it)
    const recIds = new Set(recCams().map((c) => c.id));
    for (const id of [...S.rec.keys()]) if (!recIds.has(id)) { S.rec.delete(id); fl.call('rec.stop', { id }).catch(() => {}); }
    for (const [id, r] of S.rec) vision.setRecording && vision.setRecording(id, r.since || 0);
    renderRecBar();
    syncRecState();
  }

  // ---------- recording (Android app, Wi-Fi cameras) ----------
  // S.rec: camera id -> { on, since, waiting }
  S.rec = new Map();
  const recCams = () => (NATIVE && S.app ? (S.app.local.cameras || []).filter((c) => c.enabled && c.kind === 'stream' && /^rtsp:/i.test(c.url || '')) : []);
  const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
  function renderRecBar() {
    // the app keeps running (and its cameras) while something is being recorded, see background.js
    const n = [...S.rec.values()].filter((r) => r.on || r.waiting).length;
    if ((window.__flRecording || 0) !== n) { window.__flRecording = n; window.dispatchEvent(new Event('fl-recording')); }
    const bar = $('#recBar');
    if (!bar) return;
    // one row per camera on screen: record (Wi-Fi cameras in the phone app) on the left, reload on the right
    const canRec = new Set(recCams().map((c) => c.id));
    const cams = S.app ? (S.app.local.cameras || []).filter((c) => c.enabled && !(S.scanPause && c.kind === 'webcam')) : [];
    bar.classList.toggle('hidden', !cams.length);
    bar.innerHTML = cams.map((c) => {
      const r = S.rec.get(c.id);
      const rec = !canRec.has(c.id) ? `<span class="rec-name">${esc(c.name)}</span>`
        : r && (r.on || r.waiting) ? `<button type="button" class="rec-btn on" data-rec="${esc(c.id)}"><span class="rec-dot"></span><b>${esc(c.name)}</b> <span class="rec-time">${r.waiting ? t('rec_waiting') : clock(Date.now() - r.since)}</span><span class="rec-stop">${t('rec_stop')}</span></button>`
          : `<button type="button" class="rec-btn" data-rec="${esc(c.id)}"><span class="rec-dot off"></span>${t('rec_record', { name: esc(c.name) })}</button>`;
      return `<div class="cam-row">${rec}<button type="button" class="cam-reload${S.reloading.has(c.id) ? ' busy' : ''}" data-reload="${esc(c.id)}" title="${t('cam_reload', { name: esc(c.name) })}" aria-label="${t('cam_reload', { name: esc(c.name) })}"><span>↻</span></button></div>`;
    }).join('');
    $$('[data-rec]', bar).forEach((b) => (b.onclick = () => toggleRec(b.dataset.rec)));
    $$('[data-reload]', bar).forEach((b) => (b.onclick = () => reloadCam(b.dataset.reload)));
  }
  /** Stuck or lost picture: close this camera and connect to it again. A recording goes on in a new file. */
  S.reloading = new Set();
  async function reloadCam(id) {
    if (!vision || S.reloading.has(id)) return;
    const c = (S.app.local.cameras || []).find((x) => x.id === id);
    if (!c) return;
    S.reloading.add(id); renderRecBar();
    const r = S.rec.get(id);
    const wasRec = !!(r && (r.on || r.waiting));
    try {
      if (wasRec) { await fl.call('rec.stop', { id }).catch(() => {}); S.rec.delete(id); if (vision.setRecording) vision.setRecording(id, 0); }
      await fl.call('camera.restart', { id }).catch(() => {}); // Wi-Fi cameras: a new connection to the camera
      vision.reloadCamera(id);
      toast(t('cam_reloading', { name: c.name }));
      if (wasRec) { await new Promise((ok) => setTimeout(ok, 800)); await toggleRec(id); }
    } catch (e) { toast(e.message || String(e), 'bad'); }
    setTimeout(() => { S.reloading.delete(id); renderRecBar(); }, 1500);
  }
  async function toggleRec(id) {
    const c = recCams().find((x) => x.id === id);
    if (!c) return;
    const r = S.rec.get(id);
    try {
      if (r && (r.on || r.waiting)) {
        await fl.call('rec.stop', { id });
        S.rec.delete(id); if (vision && vision.setRecording) vision.setRecording(id, 0);
        fl.call('svc.logRecording', { action: 'stopped', camera: c.name }).catch(() => {});
      } else {
        S.rec.set(id, { on: false, waiting: true, since: Date.now() });
        await fl.call('rec.start', { id, name: c.name });
        fl.call('svc.logRecording', { action: 'started', camera: c.name }).catch(() => {});
      }
    } catch (e) {
      S.rec.delete(id);
      const m = String(e.message || e);
      toast(/^[a-z_]+$/.test(m) ? t(m) : m);
    }
    renderRecBar();
  }
  if (window.fl && window.fl.on) window.fl.on('cam-recording', (id, d) => {
    const c = (S.app && S.app.local.cameras || []).find((x) => x.id === id);
    const name = c ? c.name : '';
    const was = S.rec.get(id);
    // a camera switched off (or removed) meanwhile: no recording for it
    if ((d.on || d.reason === 'rec_waiting') && !recCams().some((x) => x.id === id)) { S.rec.delete(id); fl.call('rec.stop', { id }).catch(() => {}); renderRecBar(); return; }
    if (d.on) {
      const since = was && was.on && was.since ? was.since : (d.since || (was && was.since) || Date.now());
      S.rec.set(id, { on: true, since });
      if (vision && vision.setRecording) vision.setRecording(id, since);
      if (!was || !was.on) toast(t('rec_started', { name, size: `${d.width}×${d.height} · ${d.fps} fps` }));
    } else if (d.reason === 'rec_waiting') {
      S.rec.set(id, { on: false, waiting: true, since: was ? was.since : Date.now() });
    } else {
      S.rec.delete(id);
      if (vision && vision.setRecording) vision.setRecording(id, 0);
      if (d.reason === 'rec_storage_full') alert(t('rec_storage_full', { name }));
      else if (d.reason && d.reason !== 'stopped') toast(`${name}: ${t(d.reason)}`);
      else if (d.ms) toast(t('rec_saved', { name, time: clock(d.ms) }));
    }
    renderRecBar();
  });
  // after the page was reloaded (an update, a restart of the screen), the phone may still be recording
  let recSynced = false;
  async function syncRecState() {
    if (recSynced || !NATIVE || !S.app) return;
    recSynced = true;
    try {
      const st = await fl.call('rec.state');
      for (const r of (st && st.list) || []) {
        S.rec.set(r.id, { on: !!r.on, waiting: !r.on, since: r.since || Date.now() });
        if (vision && vision.setRecording) vision.setRecording(r.id, r.since || Date.now());
      }
      renderRecBar();
    } catch (e) { /* not available */ }
  }
  setInterval(() => { if ([...S.rec.values()].some((r) => r.on)) $$('#recBar .rec-btn.on').forEach((b) => { const r = S.rec.get(b.dataset.rec); const tm = $('.rec-time', b); if (r && r.on && tm) tm.textContent = clock(Date.now() - r.since); }); }, 1000);

  // outline icons for empty states (the same on every phone, unlike emoji)
  const ICON_USER = '<svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.6-4 3.6-6 7.5-6s6.9 2 7.5 6"/></svg>';
  const ICON_SEARCH = '<svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.500 4.500"/></svg>';
  const ICON_DOOR = '<svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 21V4.500A1.500 1.500 0 0 1 7.500 3h9A1.500 1.500 0 0 1 18 4.500V21"/><path d="M3.500 21h17"/><path d="M14.500 12v.1"/></svg>';
  const ICON_FACE = '<svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V5.500A1.500 1.500 0 0 1 5.500 4H8"/><path d="M16 4h2.500A1.500 1.500 0 0 1 20 5.500V8"/><path d="M20 16v2.500a1.500 1.500 0 0 1-1.500 1.500H16"/><path d="M8 20H5.500A1.500 1.500 0 0 1 4 18.500V16"/><path d="M9 10v.1"/><path d="M15 10v.1"/><path d="M9 14.500c.8.9 1.800 1.300 3 1.300s2.200-.4 3-1.300"/></svg>';
  const fmtDateTime = (ts) => fmtDate(ts, { day: 'numeric', month: 'short', year: 'numeric' }) + ' ' + fmtTime(ts);
  async function setRecordings(body) {
    body.innerHTML = `<h2>${t('set_recordings')}</h2><p class="muted">${t('rec_loading')}</p>`;
    let res;
    try { res = await fl.call('rec.list'); } catch (e) { body.innerHTML = `<h2>${t('set_recordings')}</h2><p class="muted">${t('rec_not_supported')}</p>`; return; }
    const mb = (b) => (b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.max(0.1, b / 1e6).toFixed(1) + ' MB');
    const list = res.list || [];
    const camOf = (n) => n.replace(/^FaceLedger /, '').replace(/ \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.mp4$/, '');
    const canDel = can('cameras.manage');
    body.innerHTML = `<h2>${t('set_recordings')}</h2>
      <p class="muted" style="margin-top:-6px">${t('rec_intro')}</p>
      <p><b>${t('rec_space', { used: mb(res.used || 0), free: mb(res.free || 0) })}</b></p>
      ${list.length ? `<div class="rec-list">${list.map((r, i) => `<div class="rec-row" data-i="${i}">
          <div class="b"><b>${esc(camOf(r.name))}</b><small>${esc(fmtDateTime(r.at))} · ${clock(r.duration || 0)} · ${mb(r.size || 0)}</small></div>
          <button type="button" data-ract="open">${t('rec_play')}</button><button type="button" data-ract="share">${t('rec_share')}</button>
          ${canDel ? `<button type="button" class="danger" data-ract="del">${t('rec_delete')}</button>` : ''}</div>`).join('')}</div>`
        : `<p class="muted">${t('rec_none')}</p>`}`;
    $$('[data-ract]', body).forEach((b) => (b.onclick = async () => {
      const r = list[+b.closest('.rec-row').dataset.i];
      try {
        if (b.dataset.ract === 'open') await fl.call('rec.open', { uri: r.uri });
        else if (b.dataset.ract === 'share') await fl.call('rec.share', { uri: r.uri, name: r.name });
        else if (confirm(t('rec_delete_confirm', { name: camOf(r.name), when: fmtDateTime(r.at) }))) {
          await fl.call('rec.delete', { uri: r.uri });
          fl.call('svc.logRecording', { action: 'deleted', camera: camOf(r.name), file: r.name }).catch(() => {});
          toast(t('rec_deleted'));
          setRecordings(body);
        }
      } catch (e) { const m = String(e.message || e); toast(/^[a-z_]+$/.test(m) ? t(m) : m); }
    }));
  }
  function setVisionMsg(m) { const el = $('#visionMsg'); if (el) { el.textContent = m; el.classList.toggle('hidden', !m); } }

  async function onRecognized(id, cam, primary = true) {
    const c = S.byId.get(id);
    if (!c) return;
    // someone else in view at the same time: their visit is recorded and the owner alerted,
    // but the screen stays on the nearest customer
    if (!primary) { if (S.current === id) primary = true; }
    const now = Date.now();
    const last = S.lastVisitCall.get(id) || 0;
    // every few seconds while in view: the visit learns how long they stayed (walked past or came in)
    if (now - last > 3000) {
      S.lastVisitCall.set(id, now);
      try {
        const rs = S.app.local.recognition;
        const r = await fl.call('svc.recordVisit', { id, camera: cam.name, gapMinutes: rs.visitGapMin, role: camRole(cam), passSec: rs.passSec || 10 });
        if (r.visitId) S.lastVisit.set(id, { visitId: r.visitId, at: now });
        if (r.newVisit) {
          accCount('rec');
          const hi = highDueThreshold() > 0 && c.due >= highDueThreshold();
          const missed = c.due > 0 && r.promise && r.promise.status === 'missed';
          c.seen_since = r.seenSince; c.passed_since = r.passedSince; c.last_paid = r.lastPaid; // keep the list current
          if (document.hidden || S.app.locked) alertArrival(c, hi || missed || isAvoiding(c.due, r.passedSince), r);
          else if (missed) toast(`${c.name} — ${t('promise_missed_seen', { date: fmtDay(r.promise.at) })}`);
          else if (c.due < 0 && !amountsHidden()) toast(`${c.name} — ${t('shop_owes')} ${fmt(-c.due)}`);
          chime(c.due > 0, hi || missed);
          greet(c);
          if (S.app.locked) return; // behind the lock: logged and alerted, nothing opened
          if (!primary) { toast(`${c.name} — ${c.due > 0 ? t('amount_due') + ' ' + fmt(c.due) : t('no_dues')}`); return; }
          if (S.tab !== 'counter') toast(`${c.name} — ${c.due > 0 ? t('amount_due') + ' ' + fmt(c.due) : t('no_dues')}`);
          if (!$('#dlg').open && now - (S.manualAt || 0) > 60000) { showReco(c); if (!(PHONE && S.tab === 'counter')) showCustomer(id, true, true); return; }
        }
      } catch (e) {}
    }
    if (S.app.locked || !primary) return;
    const manualHold = !S.live && S.current && now - (S.manualAt || 0) < 60000;
    if (!$('#dlg').open && S.current !== id && S.tab === 'counter' && !manualHold && (!S.live || now - (S.liveSince || 0) > 8000)) showCustomer(id, true, false);
    if (S.unknown) hideUnknown();
  }
  // "Avoiding payment": owes money and walked past the shop 3 times or more since they last paid.
  const AVOID_AFTER = 3;
  const isAvoiding = (due, passed) => due > 0 && (passed || 0) >= AVOID_AFTER;
  const daysAgo = (ts) => Math.max(0, Math.floor((Date.now() - ts) / 86400000));
  const seenLine = (seenSince, lastPaid, passed) => (!seenSince ? '' : (lastPaid
    ? t(seenSince === 1 ? 'seen_since_1' : 'seen_since', { n: seenSince, d: daysAgo(lastPaid) })
    : t(seenSince === 1 ? 'seen_never_paid_1' : 'seen_never_paid', { n: seenSince })) + (passed ? ' · ' + (passed >= seenSince ? t('passed_all') : t(passed === 1 ? 'passed_n_1' : 'passed_n', { n: passed })) : ''));
  const fmtDay = (ts) => fmtDate(ts, { day: 'numeric', month: 'short' });
  /** Door / street cameras count people walking past; a counter camera sees only people who came in. */
  const camRole = (cam) => cam.role || (cam.kind === 'webcam' ? 'counter' : 'door');
  const remindedLine = (ts) => (ts ? t('reminded_ago', { d: daysAgo(ts) === 0 ? t('today_word') : t('days_ago', { n: daysAgo(ts) }) }) : '');
  // how often the camera named someone, and how often the owner had to say "not this person" (per day, on this phone)
  const dayKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  function accCount(k) {
    try {
      const a = JSON.parse(localStorage.getItem('fl.accuracy') || '{}');
      const day = dayKey(Date.now());
      a[day] = a[day] || { rec: 0, corr: 0 }; a[day][k]++;
      for (const d of Object.keys(a).sort().slice(0, -60)) delete a[d];
      localStorage.setItem('fl.accuracy', JSON.stringify(a));
    } catch (e) {}
  }
  function accuracy(days) {
    let rec = 0, corr = 0;
    try {
      const a = JSON.parse(localStorage.getItem('fl.accuracy') || '{}');
      const from = dayKey(Date.now() - (days - 1) * 86400000);
      for (const [d, v] of Object.entries(a)) if (d >= from) { rec += v.rec || 0; corr += v.corr || 0; }
    } catch (e) {}
    return { rec, corr, pct: rec ? Math.max(0, Math.round(((rec - corr) / rec) * 1000) / 10) : null };
  }
  /** Phone app hidden or locked: tell the owner with a notification. */
  function alertArrival(c, urgent, r) {
    const bg = S.app.local.background || {};
    if (!fl.notify || bg.notify === 'off' || (bg.notify !== 'all' && !(c.due !== 0))) return;
    let seen = c.due > 0 && r ? seenLine(r.seenSince, r.lastPaid, r.passedSince) : '';
    if (c.due > 0 && r && r.promise && r.promise.status === 'missed') seen = t('promise_missed_seen', { date: fmtDay(r.promise.at) }) + (seen ? ' · ' + seen : '');
    const body = amountsHidden() ? t('notif_arrived') : c.due > 0 ? `${t('amount_due')} ${fmt(c.due)}${seen ? ' · ' + seen : ''}` : c.due < 0 ? `${t('shop_owes')} ${fmt(-c.due)}` : t('no_dues');
    fl.notify({ title: c.name, body: body, customerId: c.id, urgent: !!urgent });
  }
  function onUnknown(info) {
    if ((document.hidden || S.app.locked) && fl.notify && (S.app.local.background || {}).newFaces !== false) {
      fl.notify({ title: t('notif_new_face'), body: t('notif_new_face_b'), customerId: '' });
    }
    if ($('#dlg').open || !can('customer.create')) return;
    S.unknown = info;
    const bar = $('#unkBar');
    $('#unkImg').src = info.photo;
    bar.classList.remove('hidden');
  }
  /** A tap on a face in the live picture: open that customer, or add this person as a new one. */
  function onFaceTap(info) {
    if (S.app.locked || $('#dlg').open) return;
    if (info.id) {
      if (!S.byId.has(info.id)) return;
      if (S.tab !== 'counter') setTab('counter');
      showCustomer(info.id, true, false).then(() => { const d = $('#detail-counter'); if (d && d.scrollIntoView) d.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });
      return;
    }
    if (!can('customer.create')) { toast(t('face_tap_no_right')); return; }
    hideUnknown();
    registerDialog(info.descriptor ? info : null);
  }
  /** The line at the top of the counter: what was sold today and how much credit is out. A tap opens Reports. */
  // ---------- Home: today summary + today's entries ----------
  const HOMECAM_KEY = 'fl.homeCam';
  // the live camera on Home starts OFF (collapsed) so a new shopkeeper sees their sales first, and the
  // camera permission is only asked for when they pull the panel down. The choice is kept per device.
  function homeCamOff() {
    if (S.homeCamOff === undefined) { try { S.homeCamOff = localStorage.getItem(HOMECAM_KEY) !== 'on'; } catch (e) { S.homeCamOff = true; } }
    return S.homeCamOff;
  }
  function setHomeCam(on) {
    S.homeCamOff = !on;
    try { localStorage.setItem(HOMECAM_KEY, on ? 'on' : 'off'); } catch (e) { /* private mode */ }
    const dr = $('#camDrawer');
    if (dr) {
      dr.classList.remove('cd-dragging'); dr.classList.toggle('on', on);
      const sw = $('#cdSwitch'); if (sw && !sw.classList.contains('add')) { sw.setAttribute('aria-pressed', on ? 'true' : 'false'); sw.setAttribute('aria-checked', on ? 'true' : 'false'); sw.classList.toggle('on', on); }
      const ti = $('#cdTitle'); if (ti) ti.textContent = t(on ? 'cam_on_short' : 'cam_is_off');
      const b = $('#cdBody'); if (b) { b.style.maxHeight = ''; b.style.opacity = ''; }
    }
    applyCameras();
    if (on) { if (vision && vision.ready && (!S.app.locked || keepWatching())) { reloadFaces(); vision.start(); } }
    else { hideReco(); if (vision) vision.stop(); }
  }
  // the recognised-customer card over the live feed: avatar, name, baki now, and a one-tap Sell
  function showReco(c) {
    const el = $('#recoCard'); if (!el || homeCamOff()) return;
    const dz = S.recoDismissed; if (dz && dz.id === c.id && Date.now() - dz.at < 2 * 60000) return; // dismissed: stay quiet a while
    c = S.byId.get(c.id) || c;
    el.classList.remove('hidden');
    el.dataset.cid = c.id;
    el.innerHTML = `<div class="rc-top">${avatar(c, 'av')}<div class="rc-info"><b>${esc(c.name || t('quick_baki'))}</b>${c.due > 0 ? `<span class="plus">${t('baki_now', { amount: fmtDue(c.due) })}</span>` : `<span class="ok-t">${t('no_dues')}</span>`}
        <button type="button" class="linkish rc-view">${t('view_profile')}</button></div>
        <button type="button" class="rc-x" aria-label="${t('dismiss')}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
      <div class="rc-acts">${can('sale.create') ? `<button type="button" class="primary rc-sell">${t('nav_sell')}</button>` : ''}${can('payment.create') ? `<button type="button" class="outline rc-recv">${t('receive')}</button>` : ''}</div>`;
    const open = () => { hideReco(); showCustomer(c.id, false, true); };
    el.querySelector('.rc-view').onclick = open;
    el.querySelector('.rc-x').onclick = () => { hideReco(); S.recoDismissed = { id: c.id, at: Date.now() }; };
    const sell = el.querySelector('.rc-sell'); if (sell) sell.onclick = () => startSell(c);
    const rv = el.querySelector('.rc-recv'); if (rv) rv.onclick = () => paymentDialog(c, Math.max(0, c.due || 0));
    clearTimeout(S.recoTimer); S.recoTimer = setTimeout(hideReco, 45000);
  }
  function hideReco() { const el = $('#recoCard'); if (el) { el.classList.add('hidden'); el.dataset.cid = ''; } clearTimeout(S.recoTimer); }

  const todayRange = () => { const d0 = new Date(); d0.setHours(0, 0, 0, 0); return [d0.getTime(), d0.getTime() + DAY]; };
  /** Today's numbers + entries for Home (one call for both). Retries a few times; never leaves skeletons. */
  let todayReq = null, todayFails = 0, todayRetry = null;
  function loadToday() {
    if (todayReq) return todayReq;
    const [from, to] = todayRange();
    todayReq = fl.call('svc.homeToday', { from, to }).then((r) => { todayFails = 0; return r; }, (e) => {
      todayFails++; console.warn('[home] today', e && (e.code || e.message));
      clearTimeout(todayRetry);
      if (todayFails < 6) todayRetry = setTimeout(() => { if (S.screen === 'main' && S.tab === 'counter') updateTodayStrip(); }, 1500 * todayFails);
      throw e;
    }).finally(() => { setTimeout(() => { todayReq = null; }, 0); });
    return todayReq;
  }
  async function updateTodayStrip() { renderHomeOwe(); renderSetupCard(); await Promise.all([renderTodaySum(), renderTodayTx()]); }
  window.__flHome = () => updateTodayStrip(); // (tests)
  /** Today's sales card + tiles. With no figures yet (T = null) the same card with grey placeholders,
   *  so Home does not jump when the numbers arrive. */
  function todaySumHtml(T) {
    const sk0 = (w) => `<i class="skel" style="width:${w}"></i>`;
    const failed = T === 'failed'; if (failed) T = null;
    const sk = failed ? () => '—' : sk0;
    const m = (p) => (!T ? sk('4.5ch') : amountsHidden() ? '•••' : fmt(p));
    // b081: a text pill (no eye icon anywhere): "৳ লুকান" / "৳ দেখান"
    return `<button type="button" class="ts-eye ts-pill81" data-tseye aria-pressed="${amountsHidden()}">${t(amountsHidden() ? 'amt_show_t' : 'amt_hide_t')}</button><div class="ts-hero"><span>${PHONE ? (!T ? t('todays_sales') : t('todays_sales_n', { n: fmtNum(T.sales) })) : t('todays_sales')}</span><b>${!T ? sk('6ch') : m(T.billed)}</b>${PHONE ? '' : `<small>${!T ? sk('7ch') : t('sales_n', { n: fmtNum(T.sales) })}</small>`}
        <div class="ts-pills"><span class="ts-pill cash">${t('cash')} ${T ? m(T.cashFromSales) : m()}</span><span class="ts-pill baki">${t('baki')} ${T ? m(T.credit) : m()}</span><span class="ts-pill joma">${t('hs_tag_received')} ${T ? m(T.payments) : m()}</span></div></div>
        ${failed ? `<button type="button" class="ts-retry" data-tsretry>${t('try_again')}</button>` : ''}
        ${PHONE ? '' : `<div class="ts-tiles">
          <div class="ts-tile good"><span>${t('cash_in')}</span><b>${T ? m(T.cashFromSales + T.payments) : m()}</b></div>
          <div class="ts-tile bad"><span>${t('baki_given')}</span><b>${T ? m(T.credit) : m()}</b></div>
          <div class="ts-tile good"><span>${t('collected')}</span><b>${T ? m(T.payments) : m()}</b></div>
        </div>`}`;
  }
  async function renderTodaySum() {
    const el = $('#todaySum'); if (!el) return;
    if (!el.innerHTML) el.innerHTML = todaySumHtml(null);
    try {
      const r = await loadToday();
      el.innerHTML = todaySumHtml(r.totals);
    } catch (e) { el.innerHTML = todaySumHtml('failed'); const b = el.querySelector('[data-tsretry]'); if (b) b.onclick = () => { todayFails = 0; updateTodayStrip(); }; }
    wireTodayMenu(el);
    renderCloseDayBtn();
    pushDaySnapshot();
  }
  function wireTodayMenu(el) {
    const eye = el.querySelector('[data-tseye]');
    if (eye) eye.onclick = async () => { S.app.local = await fl.call('local.set', { hideAmounts: !amountsHidden() }); renderTodaySum(); renderHomeOwe(); renderTodayTx(); wireHideAmtBtn(); };
    const mb = el.querySelector('[data-tsmenu]'); if (!mb) return;
    mb.onclick = (e) => { e.stopPropagation(); const m = mb.closest('.menu'); $$('.menu.open').forEach((x) => x !== m && x.classList.remove('open')); m.classList.toggle('open'); };
    const cb = el.querySelector('[data-tsclose]'); if (cb) cb.onclick = () => { mb.closest('.menu').classList.remove('open'); closeDayDialog(); };
    const cc = el.querySelector('.menu-cancel'); if (cc) cc.onclick = () => mb.closest('.menu').classList.remove('open');
  }
  /** Home: "Close the day" after 6 PM (anytime from the Today's sales card ⋮). Shows ✓ once it is closed. */
  async function renderCloseDayBtn() {
    const host = $('#homeClose'); if (!host) return;
    if (!can('day.close') || new Date(Date.now() + 6 * 3600e3).getUTCHours() < 18 && !window.__flEvening) { host.innerHTML = ''; return; }
    let d = null; try { d = await fl.call('svc.dayCash', {}); } catch (e) { d = null; }
    host.innerHTML = `<button type="button" class="big ${d && d.closed ? 'outline done' : 'navy'}" id="homeCloseBtn">${li('<path d="M18 15.500A7 7 0 0 1 8.500 6a7 7 0 1 0 9.500 9.500z"/>', 20)}<span>${d && d.closed ? t('day_closed_btn', { a: fmt(d.closed.counted) }) : t('close_day')}</span></button>`;
    $('#homeCloseBtn').onclick = () => closeDayDialog();
  }
  /** The numbers for tonight's notification, kept on the phone (the app may be closed at 10 PM). */
  let snapT = null;
  function pushDaySnapshot() {
    if (!NATIVE) return;
    clearTimeout(snapT);
    snapT = setTimeout(async () => {
      try {
        const n = await fl.call('svc.todayNumbers');
        const line = (k, v) => `${t(k)} ${fmt(v)}`;
        await fl.call('device.daySummary', { day: n.day, sales: n.sales, count: n.salesCount, title: t('ns_title'),
          body: [line('ns_sales', n.sales), line('ns_cash_in', n.cashIn), line('ns_baki_given', n.bakiGiven), line('ns_baki_collected', n.bakiCollected)].join(' · '),
          lines: [line('ns_sales', n.sales), line('ns_cash_in', n.cashIn), line('ns_baki_given', n.bakiGiven), line('ns_baki_collected', n.bakiCollected)], open: t('close_day'), channel: t('ns_channel') });
      } catch (e) { /* not on a phone, or not logged in */ }
    }, 800);
  }
  function txRow(x) {
    const c = x.customerId && !x.cash ? S.byId.get(x.customerId) : null;
    const name = x.cash ? '' : ((c && c.name) || x.customer || '');
    const items = x.items || [];
    // title: the customer's name; with no customer, the first item; a nameless credit is a "Quick baki"
    const isPay = x.type === 'payment';
    const fromItem = !name && x.cash && items.length > 0;
    // an item's name in the app's language (the bill keeps the name it was sold under)
    const locItem = (n) => { const p = (S.catalog || []).find((q) => q.name === n || q.name_en === n || q.name_bn === n); return p ? pname(p) : n; };
    const who = name || (fromItem ? locItem(items[0]) : x.cash ? t('cash_sale') : t('quick_baki'));
    const pic = x.cash ? `<span class="av sm cash-av">${esc(initials(t('cash_sale')))}</span>` : name ? avatar(c || { name }, 'av sm') : `<span class="av sm anon q">?</span>`;
    // exactly one tag, matching how it was saved: Cash (green) or Baki (red)
    const owes = !x.cash && (x.total || 0) - (x.paid || 0) > 0;
    const tag = isPay ? `<span class="txtag paid">+${t('receive')}</span>` : owes ? `<span class="txtag baki">${t('baki')}</span>` : `<span class="txtag cash">${t('cash')}</span>`;
    const rest = fromItem ? items.slice(1) : items;
    const det = isPay ? t('payment_received') : (rest.length ? rest.slice(0, 2).join(', ') + (rest.length > 2 ? '…' : '') : fmtTime(x.at));
    const amt = isPay ? x.amount : x.total;
    if (PHONE && isPay) { // b073: a payment: blue ✓ · "বাকি আদায় · <who>" · "টাকা পেলাম · <time>" · +৳৫০
      const qc = c && c.quick ? c : null;
      const whoP = qc ? ((qc.notes || '').trim() || t('quick_baki')) : who;
      return `<div class="txr simple pay${x.voided ? ' voided' : ''}" ${x.customerId && !x.cash ? `data-open="${esc(x.customerId)}"` : `data-txprint="${esc(x.id)}"`}>
      ${payAv()}<div class="txr-m"><b>${esc(t('bk_pay_title'))} · ${esc(whoP)}</b><small class="muted">${esc([t('bk_pay_sub'), x.method && x.method !== 'cash' ? methodName(x.method) : '', fmtTime(x.at)].filter(Boolean).join(' · '))}</small></div>
      <div class="txr-r"><span class="txr-amt k-joma">${amountsHidden() ? '•••' : '+' + fmt(amt)}</span></div></div>`;
    }
    if (PHONE && x.bk && !x.voided) { // b073: a baki entry: only what is left of it, in red; tap → আদায়
      const qc = c && c.quick ? c : null;
      const title = qc ? ((qc.notes || '').trim() || t('quick_baki')) : who;
      const part = bkSub(x.bk);
      return `<div class="txr simple bkrow${x.bk.left > 0 ? ' open' : ' done'}" data-bkrow="${esc(x.id)}" role="button" tabindex="0">
      ${pic}<div class="txr-m"><b>${esc(title)}</b><small class="muted">${esc(part || ((x.paid || 0) > 0 ? t('part_paid') : t('baki')) + ' · ' + fmtTime(x.at))}</small></div>
      <div class="txr-r">${bkRight(x.bk)}</div></div>`;
    }
    if (PHONE) { // simple: who, when, and the amount with its kind in colour (৳৪৬৫ বাকি · ৳১৩৮ · +৳৫০০ আদায়)
      const kind = isPay ? 'joma' : owes ? 'baki' : 'cash';
      const right = amountsHidden() ? '•••' : isPay ? `+${fmt(amt)} ${t('hs_tag_received')}` : owes ? `${fmt(amt)} ${t('baki')}` : fmt(amt);
      // title: the name / নগদ বিক্রি / the nameless baki's tag; under it "<how> · <time>"
      const qc = c && c.quick ? c : null;
      const title = x.cash ? t('cash_sale') : qc ? ((qc.notes || '').trim() || t('quick_baki')) : who;
      const how = isPay || (!owes && x.method) ? methodName(x.method) : owes ? ((x.paid || 0) > 0 ? t('part_paid') : t('baki')) : methodName('cash');
      return `<div class="txr simple${x.voided ? ' voided' : ''}" ${x.customerId && !x.cash ? `data-open="${esc(x.customerId)}"` : `data-txprint="${esc(x.id)}"`}>
      ${pic}<div class="txr-m"><b>${esc(title)}</b><small class="muted">${esc(how)} · ${fmtTime(x.at)}</small></div>
      <div class="txr-r"><span class="txr-amt k-${kind}">${right}</span></div></div>`;
    }
    return `<div class="txr${x.voided ? ' voided' : ''}" ${x.customerId && !x.cash ? `data-open="${esc(x.customerId)}"` : `data-txprint="${esc(x.id)}"`}>
      ${pic}<div class="txr-m"><b>${esc(who)}</b><small class="muted">${esc(det)}</small></div>
      <div class="txr-r"><span class="txr-amt">${amountsHidden() ? '•••' : fmt(amt)}</span>${tag}</div></div>`;
  }
  // ---------- b075: Home's "সব লেনদেন" — every sale, baki and আদায়, by Dhaka day, newest first ----------
  // ---------- b081: voice notes, playable wherever their baki shows (one light round ▶ button) ----------
  // Lists carry only {vid, vms}; the audio is fetched on the tap (svc.quickVoice). One note plays at a time;
  // every button for the same note (a row and its sheet) shows the same ring. A note that can't play hides.
  const VP = { a: null, vid: null, ms: 0, url: '', raf: 0, bad: new Set(), cache: new Map(), gen: 0, kind: '', rate: 1, heard: false, seekTo: 0 };
  const VP_PLAY = '<path d="M8.500 5.800v12.400L18.500 12z" fill="currentColor" stroke="none"/>';
  const VP_PAUSE = '<path d="M7.500 5.500h3.200v13H7.500zM13.300 5.500h3.200v13h-3.200z" fill="currentColor" stroke="none"/>';
  const vpOn = (vid) => !!(VP.a && VP.vid === vid);
  function vpBtn(vid, ms, big, kind) {
    const on = vpOn(vid);
    return `<button type="button" class="vp${big ? ' big' : ''}${on ? ' on' : ''}" data-vplay="${esc(vid)}" data-vms="${Math.round(ms) || 0}"${kind ? ` data-vkind="${kind}"` : ''} aria-label="${t(on ? 'voice_stop' : 'voice_play')}" aria-pressed="${on}">`
      + `<svg class="vp-ring" viewBox="0 0 48 48" aria-hidden="true"><circle class="vp-trk" cx="24" cy="24" r="22"/><circle class="vp-arc" cx="24" cy="24" r="22" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/></svg>`
      + `<svg class="vp-ic" viewBox="0 0 24 24" aria-hidden="true">${on ? VP_PAUSE : VP_PLAY}</svg></button>`;
  }
  /** A list row's player: the circle, and its length under it ("০:০৭"). '' when there is no voice. */
  const voiceCell = (vid, ms, kind) => (vid && ms > 0 && !VP.bad.has(vid) ? `<span class="vpc" data-vpc="${esc(vid)}">${vpBtn(vid, ms, false, kind)}<small class="vp-t">${mmss(ms)}</small></span>` : '');
  /** The আদায় sheet's / the details' player: a bigger circle, a waveform and "০:০৩ / ০:০৭". */
  function voiceBar(vid, ms, kind) {
    if (!vid || !(ms > 0) || VP.bad.has(vid)) return '';
    let h = 0; for (const ch of String(vid)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const bars = Array.from({ length: 26 }, (_, i) => { h = (Math.imul(h, 1103515245) + 12345) >>> 0; const v = 28 + ((h >>> 16) % 64) * (0.55 + 0.45 * Math.sin((i / 25) * Math.PI)); return `<i style="height:${Math.round(Math.min(100, v))}%"></i>`; }).join('');
    return `<div class="vpbar${kind ? ' vpbar-' + kind : ''}" data-vpc="${esc(vid)}">${vpBtn(vid, ms, true, kind)}<span class="vp-wave"${kind === 'note' ? ` data-vseek="${esc(vid)}" data-vms="${Math.round(ms) || 0}" role="slider" aria-label="${t('vn_seek')}"` : ' aria-hidden="true"'}>${bars}</span><span class="vp-time"><b data-vpcur>${mmss(0)}</b> / ${mmss(ms)}</span></div>`;
  }
  /** How far the note in play is (0…1); recorded webm often has no duration, so its saved length counts. */
  function vpProg() {
    const a = VP.a; if (!a) return 0;
    const d = isFinite(a.duration) && a.duration > 0 ? a.duration : VP.ms / 1000;
    return d > 0 ? Math.max(0, Math.min(1, a.currentTime / d)) : 0;
  }
  function vpPaint(vid, on) {
    const p = on ? vpProg() : 0;
    for (const b of document.querySelectorAll(`[data-vplay="${CSS.escape(vid)}"]`)) {
      if (b.classList.contains('on') !== on) {
        b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', t(on ? 'voice_stop' : 'voice_play'));
        const ic = b.querySelector('.vp-ic'); if (ic) ic.innerHTML = on ? VP_PAUSE : VP_PLAY;
      }
      const arc = b.querySelector('.vp-arc'); if (arc) arc.setAttribute('stroke-dashoffset', String(Math.round((1 - p) * 1000) / 10));
    }
    for (const w of document.querySelectorAll(`[data-vpc="${CSS.escape(vid)}"]`)) {
      const bars = w.querySelectorAll('.vp-wave i'); const n = Math.round(p * bars.length);
      bars.forEach((x, i) => x.classList.toggle('on', i < n));
      const cur = w.querySelector('[data-vpcur]'); if (cur) cur.textContent = mmss(on && VP.a ? VP.a.currentTime * 1000 : 0);
    }
    window.__flVoiceProg = on ? p : 0; // (tests)
  }
  function vpLoop() {
    cancelAnimationFrame(VP.raf); if (!VP.a) return; vpPaint(VP.vid, true);
    // b083: a voice note played to 80 % counts as heard (the badge drops)
    if (VP.kind === 'note' && !VP.heard && vpProg() >= 0.8) { VP.heard = true; vnHeard(VP.vid); }
    VP.raf = requestAnimationFrame(vpLoop);
  }
  function vpStop() {
    const vid = VP.vid, a = VP.a;
    VP.gen++; VP.a = null; VP.vid = null; cancelAnimationFrame(VP.raf);
    if (a) { try { a.onended = a.onerror = null; a.pause(); } catch (e) { /* */ } }
    if (VP.url) { try { URL.revokeObjectURL(VP.url); } catch (e) { /* */ } VP.url = ''; }
    if (vid) vpPaint(vid, false);
  }
  function vpFail(vid) {
    if (VP.vid === vid) vpStop();
    VP.bad.add(vid);
    for (const w of document.querySelectorAll(`[data-vpc="${CSS.escape(vid)}"]`)) w.remove();
    toast(t('voice_fail'), 'bad');
  }
  async function vpToggle(vid, ms, kind) {
    if (vpOn(vid)) { vpStop(); return; }
    vpStop();
    const gen = VP.gen;
    VP.vid = vid; VP.ms = ms; VP.kind = kind || ''; VP.heard = false;
    let v = VP.cache.get(vid);
    if (!v && kind === 'note') { // b083: a voice note's audio (the phone's private storage) → a blob URL
      let u = ''; try { u = await fl.call('vn.url', { id: vid }); } catch (e) { u = ''; }
      if (gen !== VP.gen) { if (u) URL.revokeObjectURL(u); return; }
      if (!u) { vpFail(vid); return; }
      fl.call('device.mediaVolume').then((r) => { if (r && r.cur === 0 && r.max > 0) toast(t('voice_vol_up')); }).catch(() => {});
      const a = new Audio(u);
      VP.a = a; VP.url = u;
      a.playbackRate = VP.rate || 1;
      a.onended = () => { if (VP.a === a) { if (!VP.heard) { VP.heard = true; vnHeard(vid); } vpStop(); } };
      a.onerror = () => { if (VP.a === a) vpFail(vid); };
      vpPaint(vid, true);
      try { await a.play(); } catch (e) { if (VP.a === a && gen === VP.gen) vpFail(vid); return; }
      if (VP.seekTo > 0) { const d = isFinite(a.duration) && a.duration > 0 ? a.duration : ms / 1000; try { a.currentTime = VP.seekTo * d; } catch (e) { /* */ } VP.seekTo = 0; }
      window.__flVoicePlayed = (window.__flVoicePlayed || 0) + 1;
      vpLoop();
      return;
    }
    if (!v) {
      try { const r = await fl.call('svc.quickVoice', { id: vid }); v = r && r.voice; if (r && r.ms) VP.ms = r.ms; } catch (e) { v = null; }
      if (gen !== VP.gen) return;
      if (!v) { vpFail(vid); return; }
      VP.cache.set(vid, v); if (VP.cache.size > 6) VP.cache.delete(VP.cache.keys().next().value);
    }
    // through the media volume (it plays on silent too); at volume 0: "আওয়াজ বাড়ান"
    fl.call('device.mediaVolume').then((r) => { if (r && r.cur === 0 && r.max > 0) toast(t('voice_vol_up')); }).catch(() => {});
    const u = voiceUrl(v); if (!u) { vpFail(vid); return; }
    const a = new Audio(u);
    VP.a = a; VP.url = u;
    a.onended = () => { if (VP.a === a) vpStop(); };
    a.onerror = () => { if (VP.a === a) vpFail(vid); };
    vpPaint(vid, true);
    try { await a.play(); } catch (e) { if (VP.a === a && gen === VP.gen) vpFail(vid); return; }
    window.__flVoicePlayed = (window.__flVoicePlayed || 0) + 1;
    vpLoop();
  }
  // a tap on the circle only plays (the row under it keeps its own action)
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-vplay]'); if (!b) return;
    e.stopPropagation(); e.preventDefault();
    vpToggle(b.dataset.vplay, Number(b.dataset.vms) || 0, b.dataset.vkind || '');
  }, true);
  // b083: a voice note's waveform: a tap seeks there (and plays)
  document.addEventListener('click', (e) => {
    const w = e.target.closest && e.target.closest('[data-vseek]'); if (!w) return;
    const r = w.getBoundingClientRect(), p = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    vpSeek(w.dataset.vseek, Number(w.dataset.vms) || 0, p);
  });
  function vpSeek(vid, ms, p) {
    if (vpOn(vid) && VP.a) { const d = isFinite(VP.a.duration) && VP.a.duration > 0 ? VP.a.duration : VP.ms / 1000; try { VP.a.currentTime = Math.max(0, Math.min(d - 0.05, p * d)); } catch (e) { /* */ } vpPaint(vid, true); return; }
    VP.seekTo = p; vpToggle(vid, ms, 'note');
  }
  function vpBack(sec) { if (VP.a) { try { VP.a.currentTime = Math.max(0, VP.a.currentTime - sec); } catch (e) { /* */ } vpPaint(VP.vid, true); } }
  function vpRate(r) { VP.rate = r; if (VP.a && VP.kind === 'note') VP.a.playbackRate = r; }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') vpStop(); });
  // (rows that hold a ▶ are <div role="button">: Enter / Space open them, as a button would)
  document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('div[role="button"][tabindex]')) { e.preventDefault(); e.target.click(); } });
  /** ভয়েস মুছুন (asks first): the baki stays, its voice goes. */
  async function deleteVoice(vid, after) {
    if (!confirm(t('voice_del_q'))) return;
    if (VP.vid === vid) vpStop();
    try { await call('svc.deleteVoice', { id: vid }, { quiet: true }); } catch (e) { toast(e.message, 'bad'); return; }
    VP.cache.delete(vid);
    toast(t('voice_deleted'));
    try { await reloadCustomers(); } catch (e) { /* */ }
    updateTodayStrip(); if (S.tab === 'khata') renderKhata(); if (S.tab === 'history') loadHistory(true).catch(() => {});
    if (after) after();
  }
  // ================= b083: ভয়েস নোট — the floating 🎙, recording, the list and one note =================
  // The floating button sits on every screen (not on the lock screen, onboarding, or over a sheet / the keyboard).
  // Tap: records at once (the button becomes a red pill: ● ০:১২ ■). Hold: a small menu (record on the big
  // screen · সব নোট · এখন লুকান). Drag: snaps to the nearer side; where it was left is remembered.
  const VN = { st: { state: 'idle', ms: 0 }, poll: null, info: { unheard: 0, allowed: false }, hidden: false, warned30: false, amps: [], drag: null, sheet: false, list: { filter: null, q: { new: '', all: '' } }, back: 'counter', id: '', saveT: null };
  const VN_MIC = '<path d="M12 3.500a3 3 0 0 0-3 3V12a3 3 0 0 0 6 0V6.500a3 3 0 0 0-3-3z"/><path d="M6 11a6 6 0 0 0 12 0"/><path d="M12 17v3.500"/><path d="M9 20.500h6"/>';
  const vnRec = () => VN.st.state === 'rec' || VN.st.state === 'paused';
  const vnOk = () => !!(S.app && VN.info.allowed && !S.app.locked);
  const bytesText = (b) => (b >= 1048576 ? locDigits((b / 1048576).toFixed(b >= 10485760 ? 0 : 1)) + ' MB' : locDigits(Math.max(1, Math.round(b / 1024))) + ' KB');

  async function vnInfo() {
    try { VN.info = await fl.call('svc.voiceNotesInfo'); } catch (e) { VN.info = { unheard: 0, allowed: false }; }
    vnFab(); vnHomeCard();
    if (S.tab === 'notes' && !VN.id) vnPaintFilters();
    return VN.info;
  }
  function vnHeard(id) { if (S.tab === 'notes' && !VN.id && VN.list.keep && VN.list.filter === 'new') VN.list.keep.add(id); fl.call('svc.markVoiceNoteHeard', { id }).then(() => { vnInfo(); if (S.tab === 'notes' && !VN.id) vnLoadList(); }).catch(() => {}); }

  // ---------- the floating button ----------
  function vnFabEl() {
    let el = $('#vnFab');
    if (!el) {
      el = document.createElement('div'); el.id = 'vnFab'; el.className = 'vnfab hidden';
      el.innerHTML = `<button type="button" class="vnf-b" id="vnfBtn" aria-label="${t('vn_title')}"><span class="vnf-mic">${li(VN_MIC, 26)}</span><span class="vnf-badge hidden" id="vnfBadge"></span></button>
        <button type="button" class="vnf-tab hidden" id="vnfTab" aria-label="${t('vn_tab_back')}">${li(VN_MIC, 13)}</button>
        <div class="vnf-pill hidden" id="vnfPill"><button type="button" class="vnf-time" id="vnfTime" aria-label="${t('vn_recording')}"><i class="vnf-dot"></i><b id="vnfT">${mmss(0)}</b></button><button type="button" class="vnf-stop" id="vnfStop" aria-label="${t('vn_notif_stop')}"><i></i></button></div>`;
      document.body.appendChild(el);
      vnWireFab(el);
    }
    return el;
  }
  /** Is a task in the way (a sheet, the full-screen card, the keyboard, the lock screen, a tour)? */
  function vnBlocked() {
    if (!S.app || S.screen !== 'main' || S.app.locked || S.tour) return true;
    if ($('#lockLayer') && $('#lockLayer').innerHTML.trim()) return true;
    if (($('#dlg') && $('#dlg').open) || $('.who-wrap') || $('#savedDlg') || $('#hmWrap') || $('.dc-wrap') || document.fullscreenElement) return true;
    const vv = window.visualViewport; if (PHONE && vv && vv.height < window.innerHeight * 0.72) return true; // the on-screen keyboard
    return false;
  }
  /** b102: again once the layout has settled (two frames) — after a tab change, a text-size change, a resize. */
  function vnSettle() { if (!S.app) return; requestAnimationFrame(() => requestAnimationFrame(() => { if (S.app) vnFab(); })); }
  function vnFab() {
    const el = vnFabEl();
    // b086: "এখন লুকান" leaves a slim amber tab on the edge (a recording always shows its red pill)
    const want = vnOk() && (S.app.local.vnFab !== false || vnRec()) && !vnBlocked();
    el.classList.toggle('hidden', !want);
    if (!want) { document.documentElement.classList.remove('vnfab-low', 'vnfab-low-r'); return; }
    const rec = vnRec();
    const tab = !!VN.hidden && !rec;
    if (tab !== el.classList.contains('tab') && !el.classList.contains('going')) { el.classList.toggle('tab', tab); $('#vnfTab').classList.toggle('hidden', !tab); }
    if (tab) { $('#vnfBtn').classList.add('hidden'); $('#vnfPill').classList.add('hidden'); $$('.vnf-menu', el).forEach((m) => m.remove()); document.documentElement.classList.remove('vnfab-low', 'vnfab-low-r'); vnPlaceTab(el); return; }
    el.classList.toggle('rec', rec);
    $('#vnfBtn').classList.toggle('hidden', rec); $('#vnfPill').classList.toggle('hidden', !rec);
    el.classList.toggle('paused', VN.st.state === 'paused');
    const n = VN.info.unheard || 0, bd = $('#vnfBadge');
    bd.textContent = locDigits(String(n > 99 ? '99+' : n)); bd.classList.toggle('hidden', !(n > 0) || rec);
    $('#vnfT').textContent = mmss(VN.st.ms || 0);
    const pl = vnPlace(el);
    document.documentElement.classList.toggle('vnfab-low', pl.top > window.innerHeight - 220);
    document.documentElement.classList.toggle('vnfab-low-r', pl.top > window.innerHeight - 220 && pl.side === 'r'); // ("↑ আজ" moves to the other side)
    vnTip(el);
  }
  /** Where it may sit: under the header, above the bottom nav (and the + button), 16dp from the side. */
  /**
   * b102: large / small text zooms the page (body zoom 1.15 / .92): rectangles are in screen pixels, but `top` is
   * written in the zoomed page's pixels. The scale is read off the button itself (screen height ÷ layout height).
   */
  function vnScale(el) { const h = el.offsetHeight, r = h ? el.getBoundingClientRect().height : 0; const k = h && r ? r / h : 1; return k > 0.5 && k < 2 ? k : 1; }
  function vnBounds(el) {
    const k = vnScale(el), er = el.getBoundingClientRect();
    const W = er.width || 58 * k, H = er.height || 58 * k;
    const top = ($('.topbar') ? $('.topbar').getBoundingClientRect().bottom : 56) + 8;
    const nav = $('#nav'), nr = nav && getComputedStyle(nav).display !== 'none' ? nav.getBoundingClientRect() : null; // (b102: #nav is position:fixed — offsetParent is always null)
    const fab = $('#nav .sellfab .ni'), fr = fab ? fab.getBoundingClientRect() : null;
    let bottomEdge = nr && nr.height ? nr.top : window.innerHeight;
    if (fr && fr.height && fr.top < bottomEdge) bottomEdge = Math.min(bottomEdge, fr.top + 4);
    let minY = top;
    if (document.documentElement.classList.contains('kp-open')) { // b097: never over the page's bottom bar or its three buttons
      const bar = $('#kpgBar'), hd = $('#kpgHead');
      if (bar && bar.offsetHeight) bottomEdge = Math.min(bottomEdge, bar.getBoundingClientRect().top + 4);
      if (hd && hd.offsetHeight) minY = Math.max(minY, hd.getBoundingClientRect().bottom + 8);
      const vb = [...el.querySelectorAll('#vnfBtn, #vnfPill')].find((x) => !x.classList.contains('hidden') && x.offsetHeight), BH = vb ? vb.getBoundingClientRect().bottom - er.top : H; // (the round button itself)
      return { W, H, k, minY, maxY: Math.max(minY, bottomEdge - 12 - BH), vw: window.innerWidth, kp: true }; // (bar height + 12dp)
    }
    // b102: a bar fixed at the bottom of a screen (History's day total) is like the nav: the mic stays above it
    const sum = $('#v-history .hv-sum'); if (sum && sum.offsetHeight && S.tab === 'history') { const r = sum.getBoundingClientRect(); if (r.top < bottomEdge && r.bottom >= window.innerHeight - 140) bottomEdge = Math.min(bottomEdge, r.top); }
    return { W, H, k, minY, maxY: Math.max(top, bottomEdge - 16 - H), vw: window.innerWidth };
  }
  /** b102: no-go buttons that scroll with the page ("দিন শেষ"): the mic moves above (or below) them. */
  function vnAvoidNoGo(el, top) {
    const b = vnBounds(el), er = el.getBoundingClientRect();
    const L = er.left, R = er.right || L + b.W;
    const hits = $$('#homeCloseBtn, #repCloseDay, .hv-sum, [data-mic-nogo]').filter((x) => x.offsetHeight && x.closest('.view:not(.hidden), #main, body')).map((x) => x.getBoundingClientRect()).filter((r) => r.height && r.bottom > 0 && r.top < window.innerHeight && r.right > L - 4 && r.left < R + 4);
    if (!hits.length) return top;
    const over = () => hits.some((r) => top < r.bottom + 8 && top + b.H > r.top - 8);
    if (!over()) return top;
    const above = Math.min(...hits.map((r) => r.top)) - 10 - b.H, below = Math.max(...hits.map((r) => r.bottom)) + 10;
    if (above >= b.minY) return above;
    if (below <= b.maxY) return below;
    return top;
  }
  function vnPlace(el, side, y) {
    const b = vnBounds(el), pos = S.app.local.vnFabPos || {};
    const sd = side || pos.side || 'r';
    let top = y != null ? y : b.kp ? b.maxY : pos.bottom != null ? window.innerHeight - pos.bottom - b.H : b.maxY; // (b097: on the khata page always just above its bottom bar)
    top = Math.max(b.minY, Math.min(b.maxY, top));
    if (y == null) top = vnAvoidNoGo(el, vnAvoidCard(el, top)); // (b084: not over the Home card's ▶; b102: nor "দিন শেষ"; a drag still goes anywhere)
    el.style.top = Math.round(top / b.k) + 'px'; // (b102: in the zoomed page's pixels)
    el.style.left = sd === 'l' ? '16px' : 'auto'; el.style.right = sd === 'r' ? '16px' : 'auto';
    el.dataset.side = sd;
    return { side: sd, top };
  }
  /** The first recording: one line over the pill (where a toast would cover it). */
  function vnRecTip() {
    const el = $('#vnFab'); if (!el) return;
    const tip = document.createElement('div'); tip.className = 'vnf-tip vnf-rtip'; tip.textContent = t('vn_rec_toast');
    el.appendChild(tip); setTimeout(() => tip.remove(), 6000); document.addEventListener('pointerdown', () => tip.remove(), { once: true, capture: true });
  }
  function vnTip(el) {
    let seen = false; try { seen = localStorage.getItem('fl.vnTip') === '1'; } catch (e) { seen = true; }
    if (seen || el.querySelector('.vnf-tip') || vnRec()) return;
    const tip = document.createElement('div'); tip.className = 'vnf-tip'; tip.textContent = t('vn_tip');
    el.appendChild(tip);
    const done = () => { tip.remove(); try { localStorage.setItem('fl.vnTip', '1'); } catch (e) { /* */ } };
    setTimeout(done, 7000); document.addEventListener('pointerdown', done, { once: true, capture: true }); // (any tap dismisses it; it never blocks one)
  }
  function vnWireFab(el) {
    const btn = $('#vnfBtn', el);
    let holdT = null, moved = false, sx = 0, sy = 0, st = null, held = false;
    btn.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      moved = false; held = false; sx = e.clientX; sy = e.clientY; st = { top: el.getBoundingClientRect().top, left: el.getBoundingClientRect().left };
      try { btn.setPointerCapture(e.pointerId); } catch (x) { /* */ }
      clearTimeout(holdT); holdT = setTimeout(() => { if (!moved) { held = true; vnMenu(el); } }, 520);
    });
    btn.addEventListener('pointermove', (e) => {
      if (!st) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 8) return;
      moved = true; clearTimeout(holdT);
      el.classList.add('dragging');
      const b = vnBounds(el);
      el.style.left = Math.max(4, Math.min(b.vw - b.W - 4, st.left + dx)) + 'px'; el.style.right = 'auto';
      el.style.top = Math.max(b.minY, Math.min(b.maxY, st.top + dy)) / b.k + 'px';
    });
    const end = async () => {
      clearTimeout(holdT);
      if (!st) return;
      const was = st; st = null;
      if (moved) {
        el.classList.remove('dragging');
        const r = el.getBoundingClientRect();
        const side = r.left + r.width / 2 < window.innerWidth / 2 ? 'l' : 'r';
        const p = vnPlace(el, side, r.top);
        const pos = { side: p.side, bottom: Math.round(window.innerHeight - p.top - r.height) };
        try { S.app.local = await fl.call('local.set', { vnFabPos: pos }); } catch (x) { S.app.local.vnFabPos = pos; }
        return;
      }
      void was;
      if (!held) vnTapRecord();
    };
    btn.addEventListener('pointerup', end);
    btn.addEventListener('pointercancel', () => { clearTimeout(holdT); st = null; el.classList.remove('dragging'); if (moved) vnPlace(el); });
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
    btn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); vnTapRecord(); } });
    vnWireTab(el); // (b086)
    $('#vnfStop', el).onclick = () => vnStop();
    $('#vnfTime', el).onclick = () => vnSheet();
    window.addEventListener('resize', () => { if (!el.classList.contains('hidden')) { if (el.classList.contains('tab')) vnPlaceTab(el); else vnPlace(el); } });
    // (b084: Home scrolls under it — keep it off the voice-note card's ▶ buttons)
    let sRaf = 0;
    document.addEventListener('scroll', () => { if (sRaf || el.classList.contains('hidden') || el.classList.contains('dragging') || (S.tab !== 'counter' && !el.classList.contains('tab'))) return; sRaf = requestAnimationFrame(() => { sRaf = 0; if (el.classList.contains('tab')) vnPlaceTab(el); else vnPlace(el); }); }, true);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', () => vnFab());
    window.addEventListener('resize', () => vnSettle());
    // b102: a screen that scrolls a no-go button ("দিন শেষ") under the mic moves it
    let scrollRaf = 0; document.addEventListener('scroll', () => { if (scrollRaf || !$('#homeCloseBtn, #repCloseDay, .hv-sum')) return; scrollRaf = requestAnimationFrame(() => { scrollRaf = 0; vnFab(); }); }, { capture: true, passive: true });
    // sheets, the lock screen and the full-screen card come and go: follow them
    new MutationObserver(() => vnFab()).observe(document.body, { childList: true, subtree: false });
    new MutationObserver(() => { vnFab(); if (VN.refresh && !$('#dlg').open) { VN.refresh = false; if (S.tab === 'notes' && VN.id) renderNote(); } }).observe($('#dlg'), { attributes: true, attributeFilter: ['open'] });
  }
  function vnMenu(el) {
    $$('.vnf-menu').forEach((m) => m.remove());
    const m = document.createElement('div'); m.className = 'vnf-menu'; m.setAttribute('role', 'menu');
    m.innerHTML = `<button type="button" role="menuitem" data-vm="big">${li(VN_MIC, 18)}<span>${t('vn_big')}</span></button>
      <button type="button" role="menuitem" data-vm="all">${li('<path d="M4 6h16M4 12h16M4 18h10"/>', 18)}<span>${t('vn_all_notes')}</span></button>
      <button type="button" role="menuitem" data-vm="hide" class="vnf-m-hide">${li('<path d="M5 12h14"/>', 18)}<span>${t('vn_hide_now')}</span></button>`;
    el.appendChild(m);
    const close = () => { m.remove(); document.removeEventListener('pointerdown', outside, true); };
    const outside = (e) => { if (!m.contains(e.target)) close(); };
    setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
    m.querySelector('[data-vm="big"]').onclick = () => { close(); vnTapRecord(true); };
    m.querySelector('[data-vm="all"]').onclick = () => { close(); openNotes(); };
    m.querySelector('[data-vm="hide"]').onclick = () => { close(); vnHide(); };
    if (navigator.vibrate) { try { navigator.vibrate(15); } catch (e) { /* */ } }
  }

  // ---------- b086: hidden = a slim amber tab on the same edge, at the same height; a tap or a drag out brings it back ----------
  const VNTAB_H = 48;
  function vnHide() {
    const el = $('#vnFab'); if (!el || vnRec()) return;
    const top = el.getBoundingClientRect().top;
    VN.tabTop = top + (58 - VNTAB_H) / 2; // (the tab's middle = the button's middle)
    el.classList.add('going');
    setTimeout(() => {
      el.classList.remove('going'); VN.hidden = true; vnFab();
      vnHideBar(); vnTabTip(el);
    }, 200);
  }
  function vnUnhide(top) {
    const el = $('#vnFab'); VN.hidden = false;
    $$('.vn-hidebar').forEach((b) => b.remove()); vnTabTipGone();
    if (!el) return;
    el.classList.remove('tab'); $('#vnfTab').classList.add('hidden');
    el.classList.add('coming'); el.style.top = Math.round(top != null ? top : (VN.tabTop != null ? VN.tabTop - (58 - VNTAB_H) / 2 : el.getBoundingClientRect().top)) + 'px';
    vnFab();
    if (top != null || VN.tabTop != null) vnPlace(el, null, top != null ? top : VN.tabTop - (58 - VNTAB_H) / 2);
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('coming')));
  }
  /** The tab: the button's edge and height; off a row's ▶, an amount or a main button (up or down to the nearest free place). */
  function vnPlaceTab(el) {
    const pos = S.app.local.vnFabPos || {}, side = pos.side || 'r';
    const b = vnBounds(el), minY = b.minY, maxY = Math.max(minY, b.maxY); // (the element is tab-sized here)
    let want = VN.tabTop != null ? VN.tabTop : (pos.bottom != null ? window.innerHeight - pos.bottom - 58 : b.maxY) + (58 - VNTAB_H) / 2;
    want = Math.max(minY, Math.min(maxY, want));
    const vw = window.innerWidth, x0 = side === 'r' ? vw - 18 : 0, x1 = side === 'r' ? vw : 18;
    const SEL = '[data-vplay], button.primary, .sellfab .ni, .txr-amt, .txr-r, .hr-r, .bk-r, .bk-due, .kq-amt, .kw-amt, .k-amt, .cr-amt, .amt, .money';
    const busy = $$(SEL).filter((e) => !e.closest('#vnFab')).map((e) => e.getBoundingClientRect()).filter((r) => r.height && r.width && r.right > x0 - 2 && r.left < x1 + 2 && r.bottom > 0 && r.top < window.innerHeight)
      .map((r) => [r.top - 6, r.bottom + 6]);
    const free = (y) => !busy.some(([a, z]) => y < z && y + VNTAB_H > a);
    let top = want;
    if (!free(want)) {
      const c = [];
      for (const [a, z] of busy) { c.push(a - VNTAB_H, z); }
      top = c.filter((y) => y >= minY && y <= maxY && free(y)).sort((p, q) => Math.abs(p - want) - Math.abs(q - want))[0];
      if (top == null) top = want;
    }
    el.style.top = Math.round(top) + 'px';
    el.style.left = side === 'l' ? '0px' : 'auto'; el.style.right = side === 'r' ? '0px' : 'auto';
    el.dataset.side = side;
    return top;
  }
  /** "নোট বোতাম লুকানো হয়েছে · ফেরত আনুন" for 6 s above the bottom nav. */
  function vnHideBar() {
    $$('.vn-hidebar').forEach((b) => b.remove());
    const bar = document.createElement('div'); bar.className = 'toast undo bkpay vn-hidebar';
    bar.innerHTML = `<span>${esc(t('vn_hidden_bar'))}</span><button type="button" class="t-undo" id="vnHideBack">${t('vn_bring_back')}</button>`;
    document.body.appendChild(bar);
    // above the bottom nav — and above the tab, so its tip stays in view
    const nav = $('#nav'), nr = nav && nav.offsetParent !== null ? nav.getBoundingClientRect() : null, tb = $('#vnfTab:not(.hidden)');
    let bottom = (nr && nr.height ? nr.top : window.innerHeight) - 12;
    const tr = tb && tb.getBoundingClientRect(); if (tr && tr.height && tr.top - 10 < bottom && tr.bottom > bottom - 64) bottom = tr.top - 10;
    bar.style.bottom = Math.round(window.innerHeight - bottom) + 'px';
    bar.querySelector('button').onclick = () => { bar.remove(); vnUnhide(); };
    setTimeout(() => bar.remove(), 6000);
  }
  /** One time: "লুকানো বোতাম এখানে — চাপলে ফেরত আসে" beside the tab (4 s, or the first tap). */
  function vnTabTip(el) {
    let seen = false; try { seen = localStorage.getItem('fl.vnTabTip') === '1'; } catch (e) { seen = true; }
    if (seen || !el || !el.classList.contains('tab')) return;
    try { localStorage.setItem('fl.vnTabTip', '1'); } catch (e) { /* */ }
    const tip = document.createElement('div'); tip.className = 'vnf-tip vnf-ttip'; tip.id = 'vnTabTip'; tip.textContent = t('vn_tab_tip');
    el.appendChild(tip);
    VN.tabTipT = setTimeout(vnTabTipGone, 4000);
    setTimeout(() => document.addEventListener('pointerdown', vnTabTipGone, { once: true, capture: true }), 0);
  }
  function vnTabTipGone() { clearTimeout(VN.tabTipT); const x = $('#vnTabTip'); if (x) x.remove(); }
  function vnWireTab(el) {
    const tab = $('#vnfTab', el);
    let d = null;
    tab.addEventListener('pointerdown', (e) => { if (e.button) return; d = { x: e.clientX, y: e.clientY, top: el.getBoundingClientRect().top, out: false }; try { tab.setPointerCapture(e.pointerId); } catch (x) { /* */ } });
    tab.addEventListener('pointermove', (e) => {
      if (!d) return;
      const side = el.dataset.side || 'r', inward = side === 'r' ? d.x - e.clientX : e.clientX - d.x;
      if (!d.out && inward > 10) { // dragged out: the whole button follows the finger
        d.out = true; VN.hidden = false; vnTabTipGone(); $$('.vn-hidebar').forEach((b) => b.remove());
        el.classList.remove('tab'); tab.classList.add('hidden'); el.classList.add('dragging');
        $('#vnfBtn').classList.remove('hidden');
        d.btop = Math.max(vnBounds(el).minY, Math.min(vnBounds(el).maxY, d.top - (58 - VNTAB_H) / 2));
      }
      if (d.out) { const vw = window.innerWidth; el.style.right = 'auto'; el.style.left = Math.max(4, Math.min(vw - 62, e.clientX - 29)) + 'px'; el.style.top = Math.round(d.btop) + 'px'; }
    });
    const up = () => {
      if (!d) return; const was = d; d = null;
      if (was.out) { el.classList.remove('dragging'); vnFab(); vnPlace(el, el.dataset.side || null, was.btop); return; } // (snaps back to that edge)
      vnUnhide(was.top - (58 - VNTAB_H) / 2);
    };
    tab.addEventListener('pointerup', up);
    tab.addEventListener('pointercancel', () => { if (d && d.out) { el.classList.remove('dragging'); vnFab(); } d = null; });
    tab.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); vnUnhide(); } });
  }

  // ---------- recording ----------
  /** The microphone: asked with a Bangla explanation first; when it is off, how to turn it on. */
  async function vnMicOk() {
    let st = 'prompt'; try { st = (await fl.call('vn.mic', {})).state; } catch (e) { st = 'prompt'; }
    if (st === 'granted') return true;
    if (st === 'prompt') {
      const yes = await new Promise((res) => {
        openDialog({ sheet: 'up', html: `<div class="vn-mic"><span class="vn-mic-ic">${li(VN_MIC, 30)}</span><h3>${t('vn_mic_on')}</h3><p>${t('vn_mic_why')}</p>
          <div class="row"><button type="button" class="primary" id="vnMicGo">${t('vn_mic_on')}</button><button type="button" class="ghost" data-close>${t('cancel')}</button></div></div>`,
          onOpen: () => { $('#vnMicGo').onclick = () => { res(true); closeDialog(); }; }, onClose: () => res(false) });
      });
      if (!yes) return false;
      try { st = (await fl.call('vn.mic', { request: true })).state; } catch (e) { st = 'denied'; }
      if (st === 'granted') return true;
    }
    openDialog({ sheet: 'up', html: `<div class="vn-mic"><span class="vn-mic-ic off">${li(VN_MIC, 30)}</span><h3>${t('vn_mic_on')}</h3><p>${t('vn_mic_denied')}</p>
      <div class="row">${fl.nativeDevice ? `<button type="button" class="primary" id="vnMicSet">${t('vn_settings')}</button>` : ''}<button type="button" class="ghost" data-close>${t('close')}</button></div></div>`,
      onOpen: () => { const b = $('#vnMicSet'); if (b) b.onclick = () => { fl.call('device.openSettings', { what: 'app' }).catch(() => {}); closeDialog(); }; } });
    return false;
  }
  function vnBeep(up) {
    if (navigator.vibrate) { try { navigator.vibrate(35); } catch (e) { /* */ } }
    try {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      const ctx = new C(), o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = up ? 880 : 620; g.gain.value = 0.0001;
      o.connect(g); g.connect(ctx.destination); o.start();
      g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.16);
      o.stop(ctx.currentTime + 0.18); setTimeout(() => ctx.close().catch(() => {}), 400);
    } catch (e) { /* */ }
  }
  async function vnTapRecord(big) {
    if (vnRec()) { if (big) vnSheet(); return; }
    if (!vnOk()) return;
    vpStop();
    if (!(await vnMicOk())) return;
    try {
      VN.st = await fl.call('vn.start', { text: t('vn_notif'), stop: t('vn_notif_stop'), paused: t('vn_paused_notif') });
    } catch (e) { toast(/mic|denied|NotAllowed/i.test(String(e.message || e.code)) ? t('vn_mic_denied') : e.message, 'bad'); return; }
    VN.warned30 = false; VN.amps = [];
    vnBeep(true);
    vnFab();
    if (big) vnSheet();
    else { let seen = false; try { seen = localStorage.getItem('fl.vnRecTip') === '1'; localStorage.setItem('fl.vnRecTip', '1'); } catch (e) { seen = true; } if (!seen) vnRecTip(); }
    vnPoll();
  }
  function vnPoll() {
    clearInterval(VN.poll);
    VN.poll = setInterval(async () => {
      let st; try { st = await fl.call('vn.status'); } catch (e) { return; }
      const was = VN.st.state;
      VN.st = st;
      if (st.state === 'idle') { clearInterval(VN.poll); VN.poll = null; if (was !== 'idle') vnFinished(st.last); return; }
      VN.amps.push(st.state === 'rec' ? st.amp || 0 : 0); if (VN.amps.length > 64) VN.amps.shift();
      if (!VN.warned30 && st.ms >= 9.5 * 60e3) { VN.warned30 = true; toast(t('vn_30s')); }
      const tt = $('#vnfT'); if (tt) tt.textContent = mmss(st.ms);
      const fe = $('#vnFab'); if (fe) fe.classList.toggle('paused', st.state === 'paused');
      vnPaintSheet();
    }, 200);
  }
  /** ■: the note is kept at once; "নোট রাখা হয়েছে · খুলুন". */
  async function vnStop(discard) {
    clearInterval(VN.poll); VN.poll = null;
    let r = null; try { r = await fl.call('vn.stop', { discard: !!discard }); } catch (e) { toast(e.message, 'bad'); }
    VN.st = { state: 'idle', ms: 0 };
    if (VN.sheet && $('#dlg').open) closeDialog();
    vnFab();
    if (!discard && r && r.kept) { vnBeep(false); vnSaved(r.id); }
    vnInfo();
  }
  function vnFinished(last) { // stopped by itself (the 10-minute limit, the notification, a call on an old phone)
    if (VN.sheet && $('#dlg').open) closeDialog();
    vnFab();
    if (last && last.id) vnSaved(last.id);
    vnInfo();
  }
  function vnSaved(id) {
    const el = document.createElement('div');
    el.className = 'toast vn-toast';
    el.innerHTML = `<span>${esc(t('vn_saved'))}</span><button type="button" class="t-undo">${t('vn_open')}</button>`;
    $('#toasts').appendChild(el);
    el.querySelector('button').onclick = () => { el.remove(); openNote(id); };
    setTimeout(() => el.remove(), 6000);
    if (S.tab === 'notes' && !VN.id) vnLoadList();
  }
  /** The big recording sheet: timer, live waveform, ✕ বাদ দিন · ■ · ⏸ থামান / ▶ চালান. Closing keeps recording. */
  function vnSheet() {
    if (!vnRec()) return;
    VN.sheet = true;
    openDialog({ sheet: 'up', html: `<div class="vn-rec">
        <div class="vnr-h"><i class="vnr-dot"></i><b id="vnrLab">${t('vn_recording')}</b></div>
        <div class="vnr-time" id="vnrTime">${mmss(VN.st.ms)}</div>
        <div class="vnr-wave" id="vnrWave" aria-hidden="true">${'<i></i>'.repeat(32)}</div>
        <p class="vnr-hint">${t('vn_hint')}</p>
        <div class="vnr-ctl">
          <button type="button" class="vnr-x" id="vnrX"><span>✕</span><small>${t('vn_discard')}</small></button>
          <button type="button" class="vnr-stop" id="vnrStop" aria-label="${t('vn_notif_stop')}"><i></i></button>
          <button type="button" class="vnr-p${VN.st.canPause === false ? ' hidden' : ''}" id="vnrP"><span id="vnrPi"></span><small id="vnrPl"></small></button>
        </div>
        <p class="vnr-foot muted">${t('vn_save_hint')}</p></div>`,
      onOpen: () => {
        $('#vnrStop').onclick = () => vnStop();
        $('#vnrX').onclick = () => { if (VN.st.ms > 5000 && !confirm(t('vn_discard_q'))) return; vnStop(true); };
        $('#vnrP').onclick = async () => { try { VN.st = await fl.call(VN.st.state === 'paused' ? 'vn.resume' : 'vn.pause'); } catch (e) { toast(e.message, 'bad'); } vnPaintSheet(); vnFab(); };
        vnPaintSheet();
      },
      onClose: () => { VN.sheet = false; setTimeout(vnFab, 50); } });
  }
  function vnPaintSheet() {
    const tm = $('#vnrTime'); if (!tm) return;
    tm.textContent = mmss(VN.st.ms);
    const p = VN.st.state === 'paused';
    $('#vnrLab').textContent = p ? t('vn_paused_notif') : t('vn_recording');
    $('.vn-rec').classList.toggle('paused', p);
    $('#vnrPi').textContent = p ? '▶' : '⏸'; $('#vnrPl').textContent = t(p ? 'vn_resume' : 'vn_pause');
    const bars = $$('#vnrWave i'), a = VN.amps.slice(-bars.length);
    bars.forEach((b, i) => { const v = a[i - (bars.length - a.length)] || 0; b.style.height = Math.round(12 + Math.min(1, v) * 88) + '%'; });
  }

  // ---------- Home: "Nটি নোট শোনা বাকি" (after the বাকি আদায় card, only when there are some) ----------
  // b084: a permanent "ভয়েস নোট" card on Home (after বাকি আদায়) — collapsed: the latest note; a tap on its header
  // opens it in place (the latest 3, "সব নোট দেখুন (N) ›", "🎙 নতুন নোট"). Hidden only when there are no notes.
  async function vnHomeCard() {
    const box = $('#vnHome'); if (!box) return;
    if (!VN.info.allowed || !(VN.info.total > 0)) { box.innerHTML = ''; box.classList.add('hidden'); return; }
    let notes = [];
    try { notes = (await fl.call('svc.listVoiceNotes', { filter: 'all' })).notes; } catch (e) { notes = []; }
    if (!notes.length) { box.innerHTML = ''; box.classList.add('hidden'); return; }
    const unheard = VN.info.unheard || 0, total = VN.info.total || notes.length;
    // expanded: the unheard ones first (newest first), then the newest others — 3 in all
    const three = notes.filter((n) => n.status === 'new').concat(notes.filter((n) => n.status !== 'new')).slice(0, 3);
    const row = (n, last) => {
      const chip = n.status === 'new' ? `<span class="vn-chip new">${t('vn_new')}</span>` : n.status === 'done' ? `<span class="vn-chip done">✓ ${t('vn_done')}</span>` : '';
      return `<div class="vn-row vnc-row" role="button" tabindex="0" data-vnc="${esc(n.id)}">${voiceCell(n.id, n.ms, 'note')}<span class="vn-m"><b class="${n.title ? '' : 'none'}">${esc(n.title || t('vn_noname'))}</b><small>${last ? esc(t('vn_last')) + ' · ' : ''}${esc(fmtTime(n.createdAt))}</small></span>${chip}</div>`;
    };
    const open = !!VN.cardOpen;
    const playing = VP.a && VP.kind === 'note' ? VP.vid : '';
    box.classList.remove('hidden');
    box.innerHTML = `<section class="vnc${open ? ' open' : ''}" id="vnCard">
      <div class="vnc-h" id="vnCardH" role="button" tabindex="0" aria-expanded="${open}"><span class="vnc-ic">${li(VN_MIC, 22)}</span><span class="vnc-t"><b>${t('vn_title')}</b><small>${unheard > 0 ? t('vn_unheard_n', { n: locDigits(String(unheard)) }) : t('vn_all_heard')} · ${t('vn_total_n', { n: locDigits(String(total)) })}</small></span>${unheard > 0 ? `<span class="vnc-badge">${locDigits(String(unheard > 99 ? '99+' : unheard))}</span>` : ''}<button type="button" class="vnc-sa" id="vnCardSA">${t('vn_see_all_short')} ›</button><span class="vnc-chev" aria-hidden="true">${open ? '˄' : '›'}</span></div>
      <div class="vnc-one">${row(notes[0], true)}</div>
      <div class="vnc-more" id="vnCardMore"><div class="vnc-more-in">${three.map((n) => row(n, false)).join('')}
        <div class="vnc-foot"><button type="button" class="linkish vnc-all" id="vnCardAll">${t('vn_see_all', { n: locDigits(String(total)) })} ›</button><button type="button" class="vnc-new" id="vnCardNew">🎙 ${t('vn_new_note')}</button></div></div></div>
    </section>`;
    const card = $('#vnCard'), more = $('#vnCardMore');
    if (open) more.style.maxHeight = 'none'; // (b086: not a measured height — Home may be hidden while this draws)
    $('#vnCardH').onclick = () => {
      VN.cardOpen = !VN.cardOpen;
      card.classList.toggle('open', VN.cardOpen); $('#vnCardH').setAttribute('aria-expanded', String(VN.cardOpen));
      $('.vnc-chev', card).textContent = VN.cardOpen ? '˄' : '›';
      if (VN.cardOpen) { more.style.maxHeight = more.scrollHeight + 'px'; clearTimeout(more.__t); more.__t = setTimeout(() => { if (VN.cardOpen) more.style.maxHeight = 'none'; }, 320); }
      else { clearTimeout(more.__t); more.style.maxHeight = more.scrollHeight + 'px'; void more.offsetHeight; more.style.maxHeight = '0px'; }
      setTimeout(vnFab, 320);
    };
    $$('[data-vnc]', card).forEach((r) => { r.onclick = () => openNote(r.dataset.vnc); });
    $('#vnCardAll').onclick = () => openNotes();
    $('#vnCardSA').onclick = (e) => { e.stopPropagation(); openNotes(); }; // (b085: never folds the card)
    $('#vnCardNew').onclick = () => vnTapRecord();
    if (playing) vpPaint(playing, true);
    vnFab();
  }
  /** The floating 🎙 never sits on the card's ▶ buttons: it steps up (or down) past them, without moving its saved place. */
  function vnAvoidCard(el, top) {
    const box = $('#vnHome'); if (!box || box.classList.contains('hidden') || S.tab !== 'counter') return top;
    const er = el.getBoundingClientRect(), H = er.height || 58, L = er.left, R = er.right || L + 58; // (b102: screen pixels, as the rectangles)
    const hits = $$('#vnHome [data-vplay]').map((b) => b.getBoundingClientRect()).filter((r) => r.height && r.right > L - 4 && r.left < R + 4);
    if (!hits.length) return top;
    const b = vnBounds(el);
    const over = () => hits.some((r) => top < r.bottom + 6 && top + H > r.top - 6);
    if (!over()) return top;
    const above = Math.min(...hits.map((r) => r.top)) - 10 - H, below = Math.max(...hits.map((r) => r.bottom)) + 10;
    if (above >= b.minY) return above;
    if (below <= b.maxY) return below;
    return top;
  }

  // ---------- the list: শোনা বাকি (N) · সব · 🔍, by day ----------
  function openNotes(id) {
    if (!vnOk()) return;
    if (S.tab !== 'notes') VN.back = ['counter', 'khata', 'reports', 'settings', 'history', 'customers'].includes(S.tab) ? S.tab : 'counter';
    VN.id = id || '';
    if (S.tab === 'notes' && id) VN.list.keepTop = true; // (b085: back from a note: the same page, same place)
    else VN.list.filter = null;
    if ($('#dlg') && $('#dlg').open) closeDialog();
    setTab('notes');
  }
  function openNote(id) { if (S.tab === 'notes' && !VN.id) VN.fromList = true; else VN.fromList = false; openNotes(id); }
  function notesBack() {
    if (VN.id && VN.fromList) { VN.id = ''; VN.fromList = false; renderNotes(); return; }
    VN.id = ''; setTab(VN.back || 'counter');
  }
  // b085: two pages side by side — শোনা বাকি · সব — under a navy two-part switch; a sideways swipe anywhere moves them
  // with the finger (the white highlight follows), a label tap slides there; each page keeps its own search and scroll.
  const VNL_PAGES = ['new', 'all'];
  function renderNotes() {
    const el = $('#v-notes'); if (!el) return;
    vpStop();
    if (VN.id) { el.classList.remove('vnl-mode'); renderNote(); return; }
    setCrumb(t('vn_title'), notesBack);
    const L = VN.list;
    if (L.filter == null) L.filter = (VN.info.unheard || 0) > 0 ? 'new' : 'all';
    if (!L.q || typeof L.q !== 'object') L.q = { new: '', all: '' };
    if (!L.top || L.keepTop !== true) L.top = { new: 0, all: 0 };
    L.keepTop = false;
    L.keep = new Set(); // (heard while on শোনা বাকি: stays until the page is left)
    el.classList.add('vnl-mode');
    const page = (pg) => `<div class="vnl-pg" data-pg="${pg}" role="tabpanel"><div class="vnl-q"><span class="vnl-qi">${li(ICON_SRCH, 18)}</span><input type="search" autocomplete="off" data-vq="${pg}" placeholder="${t('vn_search_ph')}" value="${esc(L.q[pg] || '')}"></div><div class="vnl-list" data-vl="${pg}"><div class="hv-skel"><i></i><b></b></div></div></div>`;
    el.innerHTML = `<div class="vnl">
      <div class="vnl-band"><div class="vnl-sw" id="vnlSw" role="tablist"><i class="vnl-hl" id="vnlHl"></i>
        <button type="button" role="tab" data-vf="new"><span>${t('vn_unheard')}</span><span class="vnl-cnt red" id="vnlCntNew"></span></button>
        <button type="button" role="tab" data-vf="all"><span>${t('vn_all')}</span><span class="vnl-cnt" id="vnlCntAll"></span></button></div></div>
      <div class="vnl-pager" id="vnlPager"><div class="vnl-track" id="vnlTrack">${VNL_PAGES.map(page).join('')}</div></div></div>`;
    vnPager();
    vnPaintFilters();
    for (const pg of VNL_PAGES) {
      const pgEl = $(`.vnl-pg[data-pg="${pg}"]`, el); pgEl.scrollTop = L.top[pg] || 0;
      pgEl.addEventListener('scroll', () => { L.top[pg] = pgEl.scrollTop; }, { passive: true });
      let qT = null;
      $(`[data-vq="${pg}"]`, el).addEventListener('input', (e) => { clearTimeout(qT); qT = setTimeout(() => { L.q[pg] = e.target.value.trim(); vnLoadPage(pg); }, 220); });
    }
    vnLoadList();
    vnSwipeHint();
  }
  /** The pager: finger-following, velocity-aware snap; vertical scrolls stay with the page (touch-action: pan-y). */
  function vnPager() {
    const pager = $('#vnlPager'), track = $('#vnlTrack'), hl = $('#vnlHl'); if (!pager) return;
    const L = VN.list;
    let pos = VNL_PAGES.indexOf(L.filter); if (pos < 0) pos = 0; // 0 … 1, the current place (fractional while moving)
    const W = () => pager.clientWidth || 1;
    const paint = (x) => {
      pos = Math.max(0, Math.min(1, x));
      track.style.transform = `translate3d(${-pos * 50}%,0,0)`;
      hl.style.transform = `translate3d(${pos * 100}%,0,0)`;
      const sel = pos < 0.5 ? 'new' : 'all';
      $$('#vnlSw [data-vf]').forEach((b) => { const on = b.dataset.vf === sel; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
      window.__flVnPos = pos; // (tests)
    };
    let anim = 0;
    const settle = (to, ms = 250) => {
      cancelAnimationFrame(anim);
      const from = pos, t0 = performance.now();
      const step = (now) => {
        const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 3); // ease-out
        paint(from + (to - from) * e);
        if (k < 1) anim = requestAnimationFrame(step);
        else vnPageSet(VNL_PAGES[to]);
      };
      if (Math.abs(to - from) < 0.001) { paint(to); vnPageSet(VNL_PAGES[to]); return; }
      anim = requestAnimationFrame(step);
    };
    VN.list.slide = (pg) => settle(Math.max(0, VNL_PAGES.indexOf(pg)));
    paint(pos);
    $$('#vnlSw [data-vf]').forEach((b) => (b.onclick = () => settle(VNL_PAGES.indexOf(b.dataset.vf))));
    // drag: only once the sideways move is clearly bigger than the up-down one
    let d = null;
    pager.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || e.target.closest('input, [data-vplay], .vn-del')) return;
      d = { x: e.clientX, y: e.clientY, p0: pos, on: false, pts: [[e.timeStamp, e.clientX]], id: e.pointerId };
    });
    pager.addEventListener('pointermove', (e) => {
      if (!d || e.pointerId !== d.id) return;
      const mx = e.clientX - d.x, my = e.clientY - d.y;
      if (!d.on) {
        if (Math.abs(my) > 10 && Math.abs(my) >= Math.abs(mx)) { d = null; return; } // a vertical scroll: never a page change
        if (Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(my) * 1.5) { d.on = true; cancelAnimationFrame(anim); d.p0 = pos; d.x = e.clientX; try { pager.setPointerCapture(e.pointerId); } catch (x) { /* */ } vnHintGone(); clearTimeout(VN.lpT); }
        else return;
      }
      let x = d.p0 - (e.clientX - d.x) / W();
      if (x < 0) x = x / 3; if (x > 1) x = 1 + (x - 1) / 3; // (a little give at the ends)
      paint(Math.max(-0.08, Math.min(1.08, x)) );
      d.pts.push([e.timeStamp, e.clientX]); if (d.pts.length > 6) d.pts.shift();
    });
    const up = (e) => {
      if (!d || (e && e.pointerId !== d.id)) return;
      const was = d; d = null; if (!was.on) return;
      const a = was.pts[0], b = was.pts[was.pts.length - 1], v = (b[1] - a[1]) / Math.max(1, b[0] - a[0]); // px/ms, + = to the right
      let to = Math.round(pos);
      if (Math.abs(v) > 0.35) to = v < 0 ? Math.ceil(pos - 0.001 + 0.002) : Math.floor(pos + 0.001 - 0.002);
      to = Math.max(0, Math.min(1, to));
      pager.__swiped = Date.now();
      settle(to, 230);
    };
    pager.addEventListener('pointerup', up); pager.addEventListener('pointercancel', up);
    // a drag never ends in a tap on the row under the finger
    pager.addEventListener('click', (e) => { if (pager.__swiped && Date.now() - pager.__swiped < 400) { e.stopPropagation(); e.preventDefault(); } }, true);
    window.__flVnSlide = (pg) => settle(VNL_PAGES.indexOf(pg)); // (tests)
  }
  /** Settled on a page: leaving শোনা বাকি lets the notes heard there go. */
  function vnPageSet(pg) {
    const L = VN.list; if (L.filter === pg) return;
    const was = L.filter; L.filter = pg;
    if (was === 'new' && L.keep && L.keep.size) { L.keep.clear(); vnLoadPage('new'); }
  }
  function vnPaintFilters() {
    const a = $('#vnlCntNew'), b = $('#vnlCntAll'); if (!a) return;
    const n = VN.info.unheard || 0, tot = VN.info.total || 0;
    a.textContent = locDigits(String(n > 99 ? '99+' : n)); a.classList.toggle('hidden', !(n > 0));
    b.textContent = locDigits(String(tot > 999 ? '999+' : tot));
  }
  /** One-time: "← বাঁয়ে সরান: সব নোট" (gone after the first swipe, or 4 s). */
  function vnSwipeHint() {
    let seen = false; try { seen = localStorage.getItem('fl.vnSwipeHint') === '1'; } catch (e) { seen = true; }
    if (seen || VN.list.filter !== 'new') return;
    try { localStorage.setItem('fl.vnSwipeHint', '1'); } catch (e) { /* */ }
    const h = document.createElement('div'); h.className = 'vnl-hint'; h.id = 'vnlHint'; h.textContent = t('vn_swipe_hint');
    $('#v-notes .vnl').appendChild(h);
    VN.hintT = setTimeout(vnHintGone, 4000);
  }
  function vnHintGone() { clearTimeout(VN.hintT); const h = $('#vnlHint'); if (h) { h.classList.add('gone'); setTimeout(() => h.remove(), 250); } }
  async function vnLoadList() { await Promise.all(VNL_PAGES.map(vnLoadPage)); }
  async function vnLoadPage(pg) {
    const box = $(`#v-notes [data-vl="${pg}"]`); if (!box) return;
    const L = VN.list, q = (L.q && L.q[pg]) || '';
    let r; try { r = await fl.call('svc.listVoiceNotes', { filter: 'all', q }); } catch (e) { box.innerHTML = `<p class="muted pad">${esc(e.message)}</p>`; return; }
    if (!$(`#v-notes [data-vl="${pg}"]`)) return;
    VN.info = { ...VN.info, ...r.info }; vnPaintFilters(); vnFab();
    const notes = pg === 'new' ? r.notes.filter((n) => n.status === 'new' || (L.keep && L.keep.has(n.id))) : r.notes;
    if (!notes.length) {
      if (pg === 'new' && !q) box.innerHTML = `<div class="vnl-empty">${li(VN_MIC, 34)}<p>${t('vn_none_unheard')}</p><button type="button" class="linkish vnl-go" data-vgo="all">${t('vn_see_all_notes')}</button></div>`;
      else box.innerHTML = `<div class="vnl-empty">${li(VN_MIC, 34)}<p>${t('vn_empty')}</p></div>`;
      const go = $('[data-vgo]', box); if (go) go.onclick = () => VN.list.slide && VN.list.slide('all');
      return;
    }
    const days = new Map();
    for (const n of notes) { const d = dhakaDay(n.createdAt); if (!days.has(d)) days.set(d, []); days.get(d).push(n); }
    box.innerHTML = [...days].map(([d, ns]) => `<section class="vnl-day"><div class="fd-dh vnl-dh"><div class="fd-dh1"><span class="fd-dlab">${feedDayHead(d)}</span></div></div>${ns.map(vnRowHtml).join('')}</section>`).join('')
      + (pg === 'new' && !q ? `<p class="vnl-end">${t('vn_unheard_end')}</p>` : '');
    $$('[data-vn]', box).forEach((row) => vnWireRow(row));
    if (VP.a && VP.kind === 'note') vpPaint(VP.vid, true);
  }
  function vnRowHtml(n) {
    const chip = n.status === 'new' ? `<span class="vn-chip new">${t('vn_new')}</span>` : n.status === 'done' ? `<span class="vn-chip done">✓ ${t('vn_done')}</span>` : '';
    return `<div class="vnr-wrap" data-vnw="${esc(n.id)}"><button type="button" class="vn-del" data-vndel="${esc(n.id)}">${t('vn_del')}</button>
      <div class="vn-row" role="button" tabindex="0" data-vn="${esc(n.id)}">${voiceCell(n.id, n.ms, 'note')}
        <span class="vn-m"><b class="${n.title ? '' : 'none'}">${esc(n.title || t('vn_noname'))}</b><small>${esc(fmtTime(n.createdAt))}</small>${n.line ? `<span class="vn-line">${esc(n.line)}</span>` : ''}</span>${chip}</div></div>`;
  }
  /** Tap: the note. b085: hold (½ s): মুছুন slides out (with an undo) — a sideways swipe now changes the page. */
  function vnWireRow(row) {
    const id = row.dataset.vn, wrap = row.parentElement;
    let sx = 0, sy = 0;
    const cancel = () => { clearTimeout(VN.lpT); row.classList.remove('pressing'); };
    row.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || e.target.closest('[data-vplay]')) return;
      sx = e.clientX; sy = e.clientY; clearTimeout(VN.lpT); row.classList.add('pressing');
      VN.lpT = setTimeout(() => {
        row.classList.remove('pressing');
        $$('#v-notes .vnr-wrap.open').forEach((w) => { if (w !== wrap) w.classList.remove('open'); });
        wrap.classList.add('open'); row.dataset.swiped = '1'; setTimeout(() => { delete row.dataset.swiped; }, 700);
        try { if (navigator.vibrate) navigator.vibrate(15); } catch (x) { /* */ }
      }, 500);
    });
    row.addEventListener('pointermove', (e) => { if (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8) cancel(); });
    row.addEventListener('pointerup', cancel); row.addEventListener('pointercancel', cancel); row.addEventListener('pointerleave', cancel);
    row.addEventListener('contextmenu', (e) => e.preventDefault());
    row.addEventListener('click', () => { if (row.dataset.swiped) return; if (wrap.classList.contains('open')) { wrap.classList.remove('open'); return; } openNote(id); });
    wrap.querySelector('[data-vndel]').onclick = () => vnDelete(id, true);
  }
  async function vnDelete(id, fromList) {
    if (!fromList && !confirm(t('vn_del_q'))) return;
    if (VP.vid === id) vpStop();
    try { await call('svc.deleteVoiceNote', { id }, { quiet: true }); } catch (e) { toast(e.message, 'bad'); return; }
    let undone = false;
    toastUndo(t('vn_deleted'), async () => { undone = true; try { await call('svc.undeleteVoiceNote', { id }, { quiet: true }); } catch (e) { /* */ } vnInfo(); if (S.tab === 'notes') { if (VN.id) renderNote(); else vnLoadList(); } }, 6000);
    setTimeout(() => { if (!undone) fl.call('vn.purge').catch(() => {}); }, 6500);
    vnInfo();
    if (!fromList) { VN.id = ''; if (VN.fromList) renderNotes(); else setTab(VN.back || 'counter'); } else vnLoadList();
  }

  // ---------- one note: title, player (speed · ↺ ৫ সে. · seek), শুনে লিখে রাখুন, হিসাব, লেখা হয়েছে ----------
  async function renderNote() {
    const el = $('#v-notes'), id = VN.id;
    setCrumb(t('vn_note'), notesBack);
    let n; try { n = await fl.call('svc.getVoiceNote', { id }); } catch (e) { toast(e.message, 'bad'); VN.id = ''; renderNotes(); return; }
    if (n.status === 'new') { fl.call('svc.markVoiceNoteHeard', { id }).then(vnInfo).catch(() => {}); n.status = 'heard'; } // (opened: heard)
    const lines = n.calc.length ? n.calc.slice() : [''];
    const rate = VP.rate || 1;
    el.innerHTML = `<div class="vnn">
      <section class="vnn-card">
        <input class="vnn-title" id="vnnTitle" maxlength="120" autocomplete="off" placeholder="${t('vn_name_ph')}" value="${esc(n.title)}">
        <p class="vnn-sub muted">${esc(relDay(n.createdAt) || fmtDay(n.createdAt))} ${esc(fmtTime(n.createdAt))} · ${mmss(n.ms)}</p>
        ${voiceBar(n.id, n.ms, 'note')}
        <div class="vnn-speed">${[['1', '১x'], ['0.75', '০.৭৫x'], ['1.25', '১.২৫x']].map(([v, l]) => `<button type="button" class="hchip${Number(v) === rate ? ' on' : ''}" data-rate="${v}">${(S.app.local.lang || 'bn') === 'bn' ? l : v + 'x'}</button>`).join('')}<button type="button" class="hchip" id="vnnBack">${t('vn_back5')}</button></div>
      </section>
      <section class="vnn-card">
        <label class="vnn-h" for="vnnText">${t('vn_write_h')}</label>
        <textarea id="vnnText" rows="3" placeholder="">${esc(n.text)}</textarea>
        <div class="vnn-h">${t('vn_calc_h')}</div>
        <div class="vnn-calc" id="vnnCalc"></div>
      </section>
      <div class="vnn-links" id="vnnLinks"></div>
      <button type="button" class="vnn-done${n.status === 'done' ? ' is-done' : ''}" id="vnnDone">✓ ${t('vn_done')}</button>
      ${n.status === 'done' ? `<button type="button" class="linkish vnn-renew" id="vnnRenew">${t('vn_renew')}</button>` : ''}
      <div class="vnn-acts"><button type="button" id="vnnBaki">${t('vn_as_baki')}</button><button type="button" id="vnnSale">${t('vn_as_sale')}</button><button type="button" class="danger" id="vnnDel">${t('vn_del')}</button></div>
    </div>`;
    const save = (patch) => { clearTimeout(VN.saveT); VN.saveT = setTimeout(() => fl.call('svc.updateVoiceNote', { id, ...patch() }).catch((e) => toast(e.message, 'bad')), 500); };
    const title = $('#vnnTitle'), text = $('#vnnText');
    title.addEventListener('input', () => save(() => ({ title: title.value })));
    title.addEventListener('blur', () => { clearTimeout(VN.saveT); fl.call('svc.updateVoiceNote', { id, title: title.value }).catch(() => {}); });
    const grow = () => { text.style.height = 'auto'; text.style.height = Math.max(76, text.scrollHeight + 2) + 'px'; };
    text.addEventListener('input', () => { grow(); save(() => ({ text: text.value })); }); grow();
    text.addEventListener('blur', () => { clearTimeout(VN.saveT); fl.call('svc.updateVoiceNote', { id, text: text.value }).catch(() => {}); });
    // হিসাব: one box per line (Enter adds a line); "= ৳৫,৯০০" live, "হিসাব হয়নি" when it does not add up; মোট of them all
    const calcBox = $('#vnnCalc');
    const totalOf = () => lines.map((x) => FLCalc.evaluate(x)).filter((v) => v != null).reduce((a, b) => a + b, 0);
    const resText = (v) => (v == null ? `<span class="vc-bad">${t('vn_calc_bad')}</span>` : `<b>= ${fmt(Math.round(v * 100))}</b>`);
    const drawCalc = (focusI) => {
      const many = lines.filter((x) => x.trim()).length > 1;
      calcBox.innerHTML = lines.map((x, i) => `<div class="vc-line"><input data-ci="${i}" inputmode="text" autocomplete="off" value="${esc(x)}" placeholder="${i === 0 ? '১৫০০×২ + ২২০০' : ''}" aria-label="${t('vn_calc_h')}"><span class="vc-res" data-cr="${i}">${x.trim() ? resText(FLCalc.evaluate(x)) : ''}</span></div>`).join('')
        + (many ? `<div class="vc-total"><span>${t('vn_total')}</span><b id="vcTotal">= ${fmt(Math.round(totalOf() * 100))}</b></div>` : '');
      $$('[data-ci]', calcBox).forEach((inp) => {
        const i = Number(inp.dataset.ci);
        inp.addEventListener('input', () => {
          lines[i] = inp.value;
          const r = $(`[data-cr="${i}"]`, calcBox); if (r) r.innerHTML = inp.value.trim() ? resText(FLCalc.evaluate(inp.value)) : '';
          const tt = $('#vcTotal'); if (tt) tt.textContent = '= ' + fmt(Math.round(totalOf() * 100));
          else if (lines.filter((x) => x.trim()).length > 1) { drawCalc(i); }
          save(() => ({ calc: lines.filter((x) => x.trim()) }));
        });
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lines.splice(i + 1, 0, ''); drawCalc(i + 1); } else if (e.key === 'Backspace' && !inp.value && lines.length > 1) { e.preventDefault(); lines.splice(i, 1); drawCalc(Math.max(0, i - 1)); save(() => ({ calc: lines.filter((x) => x.trim()) })); } });
      });
      if (focusI != null) { const f = $(`[data-ci="${focusI}"]`, calcBox); if (f) { f.focus(); try { f.setSelectionRange(f.value.length, f.value.length); } catch (e) { /* */ } } }
    };
    drawCalc();
    // what was written from it
    const links = $('#vnnLinks');
    links.innerHTML = (n.tx || []).filter((x) => !x.voided).map((x) => `<div class="vnn-link">${li('<path d="M20 6 9 17l-5-5"/>', 16)}<span>${t('vn_from')}: <b>${fmt(x.total)}</b> ${x.baki ? t('baki') : t('vn_sale_w')}</span></div>`).join('');
    $$('[data-rate]', el).forEach((b) => (b.onclick = () => { vpRate(Number(b.dataset.rate)); $$('[data-rate]', el).forEach((x) => x.classList.toggle('on', x === b)); }));
    $('#vnnBack').onclick = () => { if (VP.vid === id) vpBack(5); };
    $('#vnnDone').onclick = async () => { try { await call('svc.updateVoiceNote', { id, status: n.status === 'done' ? 'heard' : 'done', title: title.value, text: text.value, calc: lines.filter((x) => x.trim()) }, { quiet: true }); } catch (e) { toast(e.message, 'bad'); return; } vnInfo(); renderNote(); };
    const rn = $('#vnnRenew'); if (rn) rn.onclick = async () => { await call('svc.updateVoiceNote', { id, status: 'new' }, { quiet: true }).catch(() => {}); vnInfo(); renderNote(); };
    const write = async (baki) => {
      clearTimeout(VN.saveT);
      await fl.call('svc.updateVoiceNote', { id, title: title.value, text: text.value, calc: lines.filter((x) => x.trim()) }).catch(() => {});
      const amount = Math.round(totalOf() * 100);
      saleDialog(cashCustomer(), null, { fromNote: { amount: amount > 0 ? amount : 0, note: title.value.trim() || t('vn_title'), baki, onSaved: (entryId) => { if (entryId) fl.call('svc.linkVoiceNote', { id, entryId }).then(() => { VN.refresh = true; if (!$('#dlg').open) { VN.refresh = false; if (S.tab === 'notes' && VN.id === id) renderNote(); } }).catch(() => {}); } } });
    };
    $('#vnnBaki').onclick = () => write(true);
    $('#vnnSale').onclick = () => write(false);
    $('#vnnDel').onclick = () => vnDelete(id, false);
    if (!can('sale.create')) { $('#vnnBaki').classList.add('hidden'); $('#vnnSale').classList.add('hidden'); }
  }
  // the sell sheet closed after a sale from a note: show "এই নোট থেকে লেখা" at once
  fl.on('data-changed', (tables) => { if (S.tab === 'notes' && VN.id && tables.includes('voice_notes') && !$('#dlg').open && !document.activeElement.closest('.vnn')) renderNote(); });
  fl.on('voice-note', () => { vnInfo(); if (VN.poll == null && VN.st.state !== 'idle') { fl.call('vn.status').then((st) => { VN.st = st; if (st.state === 'idle') vnFinished(st.last); }).catch(() => {}); } });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !S.app) return;
    fl.call('vn.status').then((st) => { const was = VN.st.state; VN.st = st; if (st.state !== 'idle' && !VN.poll) vnPoll(); else if (st.state === 'idle' && was !== 'idle') vnFinished(st.last); vnFab(); }).catch(() => {});
  });
  S.feed = { type: 'all', q: '', pages: [], atStart: false, loading: false, html: {}, rows: new Map(), gen: 0, sort: 'new' }; // (b089: sort lasts while the app is open)
  const FEED_TYPES = [['all', 'fd_all'], ['sales', 'fd_sales'], ['baki', 'fd_baki'], ['pay', 'fd_pay']];
  const DAYMS = 86400000;
  const dhakaDay = (ts) => new Date(ts + 6 * 3600000).toISOString().slice(0, 10);
  /** "আজ · ৯ ডিসেম্বর" / "গতকাল · ৮ ডিসেম্বর" / "সোম · ৭ ডিসেম্বর" (last 7 days) / "৩০ নভেম্বর" (+ year if not this year) */
  function feedDayHead(day) {
    const [y, m, d] = day.split('-').map(Number);
    const noon = Date.UTC(y, m - 1, d, 6);
    const diff = Math.round((Date.parse(dhakaDay(Date.now()) + 'T00:00:00Z') - Date.parse(day + 'T00:00:00Z')) / DAYMS);
    const thisYear = Number(dhakaDay(Date.now()).slice(0, 4)) === y;
    // b081: the short form, so it never truncates or runs under the + button: "বৃহঃ, ১০ ডিসে."
    const date = `${locDigits(String(d))} ${t('mon_s_' + m)}` + (thisYear ? '' : ` ${locDigits(String(y))}`);
    const wdn = t('wds_' + new Date(noon).getUTCDay());
    const label = diff === 0 ? t('fd_today') : diff === 1 ? t('fd_yesterday') : diff > 1 && diff < 7 ? wdn : '';
    const sub = diff === 0 || diff === 1 ? `${wdn}, ${date}` : date;
    return label ? `<b class="fd-dl">${esc(label)}</b><span class="fd-dd"> · ${esc(sub)}</span>` : `<b class="fd-dl">${esc(date)}</b>`;
  }
  /** One row of সব লেনদেন (mockup feed.png): cash green, baki red / struck + ✓, আদায় blue; returns and adjustments grey. */
  function feedRow(x) {
    const c = x.customerId && !x.cash ? S.byId.get(x.customerId) : null;
    const time = fmtTime(x.at);
    const nameless = x.quick && !x.name;
    const who = x.cash ? t('cash_sale') : nameless ? x.tag || t('cs_nameless_sub') : x.name || t('quick_baki');
    const pic = x.cash ? `<span class="av sm cash-av">${esc(initials(t('cash_sale')))}</span>` : nameless ? '<span class="av sm fd-q">?</span>' : avatar(c || { name: x.name }, 'av sm');
    const its = (x.items || []).filter((i) => !i.a).map((i) => itemName(i));
    const itTxt = its.slice(0, 2).join(', ') + (its.length > 2 ? '…' : '');
    const hid = amountsHidden();
    let mid, right, cls = '';
    if (x.type === 'payment') {
      cls = ' pay';
      mid = `<b>${esc(t('bk_pay_title'))} · ${esc(who)}</b><small class="muted">${esc([t('bk_pay_sub'), x.method && x.method !== 'cash' ? methodName(x.method) : '', time].filter(Boolean).join(' · '))}</small>`;
      return `<div data-fid="${esc(x.id)}" class="txr simple fdr pay${x.voided ? ' voided' : ''}">${payAv()}<div class="txr-m">${mid}</div><div class="txr-r"><span class="txr-amt k-joma">${hid ? '•••' : '+' + fmt(x.amount)}</span></div></div>`;
    }
    if (x.bk && !x.voided) {
      const part = bkSub(x.bk);
      cls = ' bkrow' + (x.bk.left > 0 ? ' open' : ' done');
      mid = `<b>${esc(who)}</b><small class="muted">${esc(part || [x.bk.left > 0 && (x.paid || 0) > 0 ? t('part_paid') : t('baki'), itTxt, time].filter(Boolean).join(' · '))}</small>`;
      right = bkRight(x.bk, x);
    } else if (x.type === 'sale') {
      // cash: titled by what was sold ("চাল ৫ কেজি"), else নগদ বিক্রি; a named customer who paid in full: their name
      const title = x.cash ? itTxt || t('cash_sale') : who;
      mid = `<b>${esc(title)}</b><small class="muted">${esc([methodName(x.method || 'cash'), x.cash ? '' : itTxt, time].filter(Boolean).join(' · '))}</small>`;
      right = `<div class="txr-r"><span class="txr-amt k-cash">${hid ? '•••' : fmt(x.total)}</span></div>`;
    } else {
      const what = x.type === 'return' ? t('hs_return') : x.note === '#change-back' ? t('tx_change_back') : t('tx_adjust');
      return `<div data-fid="${esc(x.id)}" class="txr simple fdr other${x.voided ? ' voided' : ''}"><span class="av sm fd-other">${x.type === 'return' ? '↩' : '±'}</span><div class="txr-m"><b>${esc(who)}</b><small class="muted">${esc(what)} · ${time}</small></div>${x.voided ? '' : voiceCell(x.vid, x.vms)}
        <div class="txr-r"><span class="txr-amt">${hid ? '•••' : fmt(Math.abs(x.amount || 0))}</span></div></div>`;
    }
    return `<div data-fid="${esc(x.id)}" class="txr simple fdr${cls}${x.voided ? ' voided' : ''}">${pic}<div class="txr-m">${mid}</div>${x.voided ? '' : voiceCell(x.vid, x.vms)}${right.startsWith('<div') ? right : `<div class="txr-r">${right}</div>`}</div>`;
  }
  function feedDayHtml(day, rows, tot) {
    const m = (v) => (amountsHidden() ? '•••' : fmt(v || 0));
    tot = tot || { billed: 0, n: 0, cash: 0, baki: 0, recv: 0 };
    const isToday = day === dhakaDay(Date.now());
    const hid = (S.feed.hidden || {})[day] || 0; // (b087)
    return `<div class="fd-dh"><div class="fd-dh1"><span class="fd-dlab">${feedDayHead(day)}</span><span class="fd-dsum">${t('fd_day_sum', { a: m(tot.billed), n: digits(tot.n) })}</span></div>
${hid ? `<button type="button" class="fd-hid" data-hday="${day}">${t('tx_day_hidden', { n: digits(hid) })}</button>` : ''}</div>
      <div class="fd-rows"${isToday ? ' id="todayTx"' : ''}>${rows.map(feedRow).join('')}</div>`;
  }
  const feedArgs = () => ({ type: S.feed.type, q: S.feed.q.trim() });
  /** Group the loaded pages by day (newest first), with each day's full totals. */
  function feedGroups() {
    const groups = new Map(), totals = {};
    S.feed.hidden = {};
    for (const pg of S.feed.pages) {
      Object.assign(totals, pg.days); Object.assign(S.feed.hidden, pg.hidden || {});
      for (const x of pg.rows) { if (!groups.has(x.day)) groups.set(x.day, []); groups.get(x.day).push(x); }
    }
    for (const d of Object.keys(S.feed.hidden)) if (!groups.has(d) && !S.feed.q.trim() && S.feed.type === 'all') groups.set(d, []); // (b087: a day whose rows are all hidden keeps its header)
    const cmp = feedSortCmp(S.feed.sort);
    return [...groups.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([day, rows]) => ({ day, rows: rows.sort(cmp), tot: totals[day] }));
  }
  // ---------- b089: ⇅ sort Home's list — inside each day (days, their headers and totals stay) ----------
  const FEED_SORTS = ['new', 'old', 'big', 'small', 'unpaid', 'name'];
  const FS_ICONS = {
    new: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>',
    old: '<path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 4v4M4.9 9.9l2.1 2.1M19.1 9.9 17 12"/>',
    big: '<path d="M4 6h16M4 11h11M4 16h6M18 13v7M15.5 17.5 18 20l2.5-2.5"/>',
    small: '<path d="M4 6h6M4 11h11M4 16h16M18 4v7M15.5 6.5 18 4l2.5 2.5"/>',
    unpaid: '<circle cx="12" cy="12" r="8"/><path d="M12 8v5M12 16v.5"/>',
    name: '<path d="M4 18 8 6l4 12M5.5 14h5M14 7h6l-6 11h6"/>',
  };
  /** The row's main amount: a sale's total, a payment's amount, else the adjustment / return. */
  const feedAmt = (x) => (x.type === 'sale' ? x.total || 0 : Math.abs(x.amount || 0));
  const feedOpen = (x) => !!(x.bk && x.bk.left > 0 && !x.voided);
  const feedName = (x) => (x.cash ? '' : x.quick && !x.name ? '' : x.name || '');
  let feedColl = null;
  function feedSortCmp(k) {
    const newest = (a, b) => b.at - a.at || (a.id < b.id ? 1 : -1);
    if (k === 'old') return (a, b) => a.at - b.at || (a.id < b.id ? -1 : 1);
    if (k === 'big') return (a, b) => feedAmt(b) - feedAmt(a) || newest(a, b);
    if (k === 'small') return (a, b) => feedAmt(a) - feedAmt(b) || newest(a, b);
    if (k === 'unpaid') return (a, b) => (feedOpen(b) - feedOpen(a)) || (feedOpen(a) ? (b.bk.left - a.bk.left) : 0) || newest(a, b);
    if (k === 'name') {
      const bn = (S.lang || I18N.getLang()) === 'bn';
      feedColl = new Intl.Collator(bn ? ['bn', 'en'] : ['en', 'bn'], { sensitivity: 'base', numeric: true });
      return (a, b) => { const x = feedName(a), y = feedName(b); if (!x !== !y) return x ? -1 : 1; return (x && y ? feedColl.compare(x, y) : 0) || newest(a, b); }; // (nameless last)
    }
    return newest;
  }
  function feedSortPill() {
    const k = S.feed.sort, on = k !== 'new';
    return `<span class="fs-ic" aria-hidden="true">⇅</span><span class="fs-l">${t('fd_sort_' + k)}</span>${on ? `<span class="fs-x" id="fdSortX" role="button" tabindex="0" aria-label="${t('fd_sort_reset')}">✕</span>` : '<span class="fs-dd" aria-hidden="true">▾</span>'}`;
  }
  function paintSortPill() {
    const b = $('#fdSort'); if (!b) return;
    b.innerHTML = feedSortPill(); b.classList.toggle('on', S.feed.sort !== 'new');
    b.setAttribute('aria-label', `${t('fs_title')}: ${t('fs_t_' + S.feed.sort)}`);
    const th = b.closest('.fd-th'); // (short of space: only ⇅ + the label; still short (a 5-inch phone, big text): the title ends in "…")
    if (th) { th.classList.remove('tight', 'tighter'); if (th.scrollWidth > th.clientWidth + 1) th.classList.add('tight'); if (th.scrollWidth > th.clientWidth + 1) th.classList.add('tighter'); }
    const x = $('#fdSortX'); if (x) { const reset = (e) => { e.stopPropagation(); e.preventDefault(); setFeedSort('new', false); }; x.onclick = reset; x.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') reset(e); }; }
  }
  /** Apply an order (bar: "সাজানো হয়েছে: …" + ফেরত for 4 s). */
  function setFeedSort(k, bar) {
    const prev = S.feed.sort;
    if (!FEED_SORTS.includes(k) || k === prev) return;
    S.feed.sort = k; paintSortPill(); drawFeed();
    $$('.act-bar').forEach((x) => x.remove());
    if (bar) {
      const what = t('fs_t_' + k), lw = (S.lang || I18N.getLang()) === 'bn' ? what : what.charAt(0).toLowerCase() + what.slice(1);
      actBar(t('fd_sorted', { what: lw }), () => setFeedSort(prev, false), 4000, t('fd_undo'));
    }
  }
  function feedSortSheet() {
    const cur = S.feed.sort;
    openDialog({ sheet: 'up', html: `<div class="fs-sheet"><span class="cs-grip" aria-hidden="true"></span>
      <div class="fs-head"><div class="fs-ht"><h2>${t('fs_title')}</h2><p class="muted">${t('fs_sub')}</p></div>${txX()}</div>
      <div class="fs-opts" role="radiogroup">${FEED_SORTS.map((k) => `<button type="button" role="radio" aria-checked="${k === cur}" class="fs-opt${k === cur ? ' on' : ''}" data-sort="${k}"><span class="fs-oi">${li(FS_ICONS[k], 22)}</span><span class="fs-ot"><b>${t('fs_t_' + k)}</b><small>${t('fs_s_' + k)}</small></span><span class="fs-radio" aria-hidden="true"></span></button>`).join('')}</div></div>`,
      onOpen(f) { $$('[data-sort]', f).forEach((b) => (b.onclick = () => { const k = b.dataset.sort; closeDialog(); setFeedSort(k, true); })); sheetSwipe(f); },
    });
  }
  /** Draw: unchanged days keep their DOM; changed days are replaced; new days are inserted in order. */
  function drawFeed() {
    const list = $('#fdList'); if (!list) return;
    const groups = feedGroups();
    S.feed.rows = new Map(); for (const g of groups) for (const x of g.rows) S.feed.rows.set(x.id, x);
    if (!groups.length) { list.innerHTML = `<div class="empty fd-empty">${t(S.feed.q.trim() || S.feed.type !== 'all' ? 'fd_none' : 'no_entries_today')}</div>`; S.feed.html = {}; drawFeedEnd(); return; }
    const empty = list.querySelector('.fd-empty, .skel-row'); if (empty) list.innerHTML = '';
    const have = new Map([...list.querySelectorAll(':scope > .fd-day')].map((n) => [n.dataset.day, n]));
    const keep = new Set(groups.map((g) => g.day));
    for (const [d, n] of have) if (!keep.has(d)) { n.remove(); have.delete(d); delete S.feed.html[d]; }
    let prev = null;
    for (const g of groups) {
      const html = feedDayHtml(g.day, g.rows, g.tot);
      let node = have.get(g.day);
      if (!node) { node = document.createElement('div'); node.className = 'fd-day'; node.dataset.day = g.day; node.innerHTML = html; S.feed.html[g.day] = html; }
      else if (S.feed.html[g.day] !== html || !node.querySelector('.fd-rows') || node.querySelector('.fd-rows').childElementCount !== g.rows.length) { node.innerHTML = html; S.feed.html[g.day] = html; } // (also when its rows were wiped)
      const want = prev ? prev.nextSibling : list.firstChild;
      if (want !== node) list.insertBefore(node, want);
      prev = node;
    }
    drawFeedEnd();
    rmApplyFlash(); // (b100)
  }
  function drawFeedEnd() {
    const end = $('#fdEnd'); if (!end) return;
    end.innerHTML = (S.feed.loading ? `<span class="fd-loader" aria-label="${t('loading')}"></span>` : S.feed.atStart ? `<span class="fd-start">— ${t('fd_start')} —</span>` : S.feed.pages.length ? `<button type="button" class="linkish fd-more" id="fdMore">— ${t('fd_more')} —</button>` : '')
      + (S.feed.pages.length ? `<button type="button" class="see-all-pill fd-seeall" id="fdSeeAll">${t('see_all')} ›</button>` : '');
    const b = $('#fdMore'); if (b) b.onclick = () => feedMore();
    const sa = $('#fdSeeAll'); if (sa) sa.onclick = entriesDialog;
  }
  /** Reload what is on screen (all loaded pages, same windows) — after a sale, a baki, an আদায়, or a filter change. */
  async function feedRefresh(reset) {
    const gen = ++S.feed.gen;
    try {
      if (reset || !S.feed.pages.length) {
        const pg = await fl.call('svc.homeFeed', feedArgs());
        if (gen !== S.feed.gen) return;
        S.feed.pages = [pg]; S.feed.atStart = pg.atStart; if (pg.rem) S.remMap = pg.rem; // (b100)
        if (reset) { const l = $('#fdList'); if (l) l.innerHTML = ''; S.feed.html = {}; }
      } else {
        // the newest page from now (a new day may have begun), the rest with the same windows
        const first = await fl.call('svc.homeFeed', feedArgs());
        const rest = await Promise.all(S.feed.pages.slice(1).map((p) => fl.call('svc.homeFeed', { ...feedArgs(), to: p.to })));
        if (gen !== S.feed.gen) return;
        S.feed.pages = [first, ...rest]; if (first.rem) S.remMap = first.rem; // (b100)
      }
      const d0 = performance.now();
      drawFeed();
      window.__flFeedMs = Math.round(performance.now() - d0); // (tests: how long drawing the list took)
      if (S.feed.keep && S.tab === 'counter') {
        // the same place again — re-applied for a moment while Home's other cards finish loading (until the user scrolls)
        const k = S.feed.keep; S.feed.keep = null;
        const v = $('#v-counter'); let n = 0, moved = false;
        const stop = () => { moved = true; }; if (v) { v.addEventListener('touchstart', stop, { once: true, passive: true }); v.addEventListener('wheel', stop, { once: true, passive: true }); }
        const put = () => { if (!v || moved || S.tab !== 'counter') return; if (Math.abs(v.scrollTop - k.scroll) > 1) v.scrollTop = k.scroll; if (++n < 12) setTimeout(put, 100); };
        requestAnimationFrame(put);
      }
    } catch (e) { const l = $('#fdList'); if (l && !l.querySelector('.fd-day')) l.innerHTML = `<div class="empty">— <button type="button" class="linkish" id="fdRetry">${t('try_again')}</button></div>`; const r = $('#fdRetry'); if (r) r.onclick = () => feedRefresh(true); }
  }
  async function feedMore() {
    if (S.feed.loading || S.feed.atStart || !S.feed.pages.length) return;
    S.feed.loading = true; drawFeedEnd();
    const gen = S.feed.gen;
    try {
      const last = S.feed.pages[S.feed.pages.length - 1];
      const pg = await fl.call('svc.homeFeed', { ...feedArgs(), to: last.from });
      if (gen === S.feed.gen) { S.feed.pages.push(pg); S.feed.atStart = pg.atStart; }
    } catch (e) { S.feed.loading = false; drawFeed(); return; } // (the button stays)
    S.feed.loading = false;
    drawFeed();
    // still at the end (a short page)? keep going, one page at a time
    requestAnimationFrame(() => { const e = $('#fdEnd'); if (e && !S.feed.atStart && e.getBoundingClientRect().top < innerHeight + 600) feedMore(); });
  }
  /** The element that scrolls Home (the page or a scrolling ancestor). */
  function feedScroller() {
    let n = $('#homeFeed');
    while (n && n !== document.body) { const o = getComputedStyle(n).overflowY; if (o === 'auto' || o === 'scroll') return n; n = n.parentElement; }
    return document.scrollingElement || document.documentElement;
  }
  function wireFeed() {
    const sec = $('#homeFeed'); if (!sec) return;
    $$('[data-ftype]', sec).forEach((b) => (b.onclick = () => {
      if (S.feed.type === b.dataset.ftype) return;
      S.feed.type = b.dataset.ftype;
      $$('[data-ftype]', sec).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
      feedRefresh(true);
    }));
    const sb = $('#fdSearchBtn'), box = $('#fdSearch'), q = $('#fdQ');
    sb.onclick = () => { box.classList.toggle('hidden'); if (!box.classList.contains('hidden')) q.focus(); else if (S.feed.q) { S.feed.q = ''; q.value = ''; feedRefresh(true); } };
    let qt = null;
    q.oninput = () => { clearTimeout(qt); qt = setTimeout(() => { S.feed.q = q.value; feedRefresh(true); }, 250); };
    $('#fdQx').onclick = () => { q.value = ''; S.feed.q = ''; box.classList.add('hidden'); feedRefresh(true); };
    // one listener for every row: an open baki → the আদায় sheet; anything else → its details
    $('#fdList').onclick = (e) => {
      const hd = e.target.closest('[data-hday]'); // b087: "Nটি লুকানো · সব দেখুন-এ আছে" → History, লুকানো, that day
      if (hd) { const a = new Date(hd.dataset.hday + 'T00:00:00').getTime(), v = $('#v-counter'); S.feed.keep = { scroll: v ? v.scrollTop : 0 }; openHistory({ from: a, to: a + DAY, type: 'hidden' }); return; }
      const r = e.target.closest('[data-fid]'); if (!r) return;
      e.stopPropagation(); e.preventDefault();
      const x = S.feed.rows.get(r.dataset.fid); if (!x) return;
      if ($('#dlg').open) closeDialog();
      if (x.bk && x.bk.left > 0 && !x.voided && collectFromRow(x, x.id)) return;
      entrySheet(x.id);
    };
    // more as the end comes into view; "↑ আজ" once Home's cards are scrolled past
    const sc = feedScroller(), root = sc === document.scrollingElement || sc === document.documentElement ? null : sc;
    if (window.IntersectionObserver) {
      if (S.feed.io) S.feed.io.disconnect();
      S.feed.io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) feedMore(); }, { root, rootMargin: '600px 0px' });
      S.feed.io.observe($('#fdEnd'));
    }
    const top = $('#fdTop');
    const onScroll = () => { const f = $('#homeFeed'); if (!f || !top) return; const past = f.getBoundingClientRect().top < 0; top.classList.toggle('hidden', !past); };
    (root || window).addEventListener('scroll', onScroll, { passive: true });
    top.onclick = () => { (root || window).scrollTo({ top: 0, behavior: 'smooth' }); };
    const bar = $('#fdBar'); if (bar) requestAnimationFrame(() => { const h = bar.getBoundingClientRect().height; if (h) sec.style.setProperty('--fd-bar', Math.round(h) + 'px'); });
    S.feed.scrollTo = () => { const f = $('#homeFeed'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  }

  async function renderTodayTx(host) {
    if (!host && $('#homeFeed')) return feedRefresh(false); // (b075: Home's list is the feed)
    const el = host || $('#todayTx'); if (!el) return;
    try {
      const r = host ? await (async () => { const [from, to] = todayRange(); return fl.call('svc.homeToday', { from, to }); })() : await loadToday();
      const list = r.transactions.slice().reverse();
      el.innerHTML = list.length ? list.map(txRow).join('') : `<div class="empty"><span class="ico">${li('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>', 32)}</span>${t('no_entries_today')}</div>`;
      $$('[data-open]', el).forEach((b) => (b.onclick = () => { const c = S.byId.get(b.dataset.open); if (c && c.quick) { if ($('#dlg').open) closeDialog(); quickDetails(c); } else showCustomer(b.dataset.open, false, false); }));
      // b073: a baki row: open → the আদায় sheet; paid off → who it was
      $$('[data-bkrow]', el).forEach((b) => (b.onclick = () => {
        const x = list.find((y) => y.id === b.dataset.bkrow); if (!x) return;
        if ($('#dlg').open) closeDialog();
        if (collectFromRow(x)) return;
        const c = S.byId.get(x.customerId); if (c && c.quick) quickDetails(c); else if (x.customerId) showCustomer(x.customerId, false, false);
      }));
      $$('[data-txprint]', el).forEach((b) => (b.onclick = () => { if (can('receipt.print')) printEntry(b.dataset.txprint); }));
    } catch (e) { el.innerHTML = `<div class="empty">— <button type="button" class="linkish" data-txretry>${t('try_again')}</button></div>`; const b = el.querySelector('[data-txretry]'); if (b) b.onclick = () => { todayFails = 0; updateTodayStrip(); }; }
  }
  // "See all" / all recent entries
  /**
   * b076: "সব দেখুন ›" → the History screen (today), as in b074. Home's filter comes along (বাকি → Baki,
   * আদায় → Received; বিক্রি has no single History type, so it opens on All) and so does Home's search;
   * Back returns to Home with the same pages, filter and scroll position.
   */
  function entriesDialog() {
    const v = $('#v-counter');
    if (S.tab === 'counter' && $('#homeFeed')) S.feed.keep = { scroll: v ? v.scrollTop : 0 };
    openHistory({ range: 'today', type: { baki: 'baki', pay: 'received' }[S.feed.type] || 'all', q: S.feed.q.trim() });
  }
  // Home "Receive baki": pick a customer who owes, then the usual payment flow
  async function receiveBakiDialog() {
    try { S.qinfo = await fl.call('svc.quickInfo'); } catch (e) { /* the cards show less */ }
    const owing = (S.customers || []).filter((c) => c.due > 0);
    openDialog({ sheet: PHONE, html: '<div class="who-host"></div>',
      onOpen(f) {
        whoPicker(f, { title: t('who_joma'), sub: t('who_joma_sub'), owingOnly: true, withQuick: true, onClose: () => closeDialog(),
          onPick: (c) => { closeDialog(); paymentDialog(c, c.due); } });
        if (!owing.length) { const b = f.querySelector('#whoBody'); if (b) b.innerHTML = `<div class="empty">${t('hb_joma_none')}</div>`; }
      } });
  }
  function hideUnknown() { S.unknown = null; const b = $('#unkBar'); if (b) b.classList.add('hidden'); }

  let actx = null;
  function chime(owes, urgent) {
    if (!S.app.local.recognition.sound) return;
    try {
      actx = actx || new AudioContext();
      const t0 = actx.currentTime;
      const notes = urgent ? [[622, 0], [466, 0.18], [622, 0.36]] : owes ? [[659, 0], [440, 0.2]] : [[880, 0], [1175, 0.15]];
      for (const [f, d] of notes) {
        const o = actx.createOscillator(), g = actx.createGain();
        o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0 + d);
        g.gain.exponentialRampToValueAtTime(0.25, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.35);
        o.connect(g).connect(actx.destination); o.start(t0 + d); o.stop(t0 + d + 0.4);
      }
    } catch (e) {}
  }

  // Speak a short greeting when a known customer is recognised, if the shop turned it on.
  function greet(c) {
    const r = S.app.local.recognition;
    if (!r || !r.greet || !window.speechSynthesis) return;
    try {
      const bn = (S.lang || 'en') === 'bn';
      let text = (bn ? 'স্বাগতম, ' : 'Welcome, ') + c.name;
      if (c.due > 0 && r.greetDue) text += bn ? `। বাকি ${Math.round(c.due / 100)} টাকা।` : `. Due ${Math.round(c.due / 100)} taka.`;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = bn ? 'bn-BD' : 'en-US'; u.rate = 0.95;
      const v = speechSynthesis.getVoices().find((x) => x.lang === u.lang) || speechSynthesis.getVoices().find((x) => x.lang.startsWith(bn ? 'bn' : 'en'));
      if (v) u.voice = v;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch (e) {}
  }

  // ---------- counter ----------
  function buildCounter() {
    const expanded = !homeCamOff();
    $('#v-counter').innerHTML = `<div class="counter-grid">
      <div class="counter-left home">
        ${PHONE ? `<section class="today-sum" id="todaySum">${todaySumHtml(null)}</section>` : ''}
        <section class="cam-drawer cd81${expanded ? ' on' : ''}" id="camDrawer">
          <div class="cd-body" id="cdBody">
            <div class="cams-wrap">
              <div class="cam-grid" id="camGrid" data-n="1"></div>
              <div class="rec-bar hidden" id="recBar"></div>
              <div class="cams-empty" id="camsEmpty"><b>${t('cam_off')}</b><span>${t(PHONE ? 'cam_off_hint_phone' : 'cam_off_hint')}</span>${can('cameras.manage') ? `<div class="row-btns">${PHONE ? `<button class="primary" id="usePhoneCam">${t('cam_use_phone')}</button>` : ''}<button id="goCams">${t(PHONE ? 'cam_add_wifi_short' : 'set_cameras')}</button>${NATIVE ? `<button id="qrPhotoCam" class="ico-btn" title="${t('cam_qr_photo')}">${ICON.image}<span>${t('cam_qr_photo_short')}</span></button>` : ''}</div>` : ''}</div>
              <div class="vision-msg hidden" id="visionMsg"></div>
              <div class="unknown-bar hidden" id="unkBar"><img id="unkImg" alt=""><div class="t">${t('new_face')}</div>
                <button class="primary" id="unkReg">${t('register')}</button><button class="ghost" id="unkDis">${t('dismiss')}</button></div>
            </div>
            </div>
          <div class="cd-handle" id="cdHandle" role="button" tabindex="0">
            <span class="cd-ic" aria-hidden="true">${li('<path d="M3.500 8h3.200l1.600-2.500h7.400L17.300 8h3.200v11h-17z"/><circle cx="12" cy="13.200" r="3.400"/>', 22)}</span>
            <span class="cd-status"><b class="cd-title" id="cdTitle">${t(expanded ? 'cam_on_short' : 'cam_is_off')}</b><small class="cd-sub hidden" id="cdSub"></small></span>
            <button type="button" class="cd-sw${expanded ? ' on' : ''}" id="cdSwitch" role="switch" aria-checked="${expanded}" aria-pressed="${expanded}" aria-label="${t('cam_switch_label')}"><i class="cd-kn" aria-hidden="true"></i></button>
          </div>
        </section>
        <div class="reco-card hidden" id="recoCard"></div>
        ${PHONE ? '' : `<section class="today-sum" id="todaySum">${todaySumHtml(null)}</section>`}
        <div class="home-actions">
          ${can('payment.create') ? (PHONE ? `<button type="button" class="home-big joma" id="homeReceive"><span class="hb-ic">${li('<path d="M12 4v12"/><path d="m6.500 10.500 5.500 5.500 5.500-5.500"/><path d="M5 20h14"/>', 26)}</span><span class="hb-t"><b>${t('receive_baki')}</b><small id="hbOwe">&nbsp;</small></span><i class="hb-chev" aria-hidden="true">›</i></button>` : `<button type="button" class="big outline" id="homeReceive">${t('receive_baki')}</button>`) : ''}
          <span id="homeClose" class="home-close"></span>
        </div>
        <div id="vnHome" class="vnh-box hidden"></div>
        <div id="homeTip"></div>
        ${PHONE ? '<div id="setupCard"></div>' : ''}
        <section class="feed" id="homeFeed">
          <div class="fd-th"><h3 class="fd-title">${t('fd_title')}</h3><button type="button" class="fd-sort${S.feed.sort !== 'new' ? ' on' : ''}" id="fdSort">${feedSortPill()}</button><button type="button" class="see-all-pill" id="seeAllTx">${t('see_all')} ›</button></div>
          <div class="fd-bar" id="fdBar"><div class="fd-chips" role="radiogroup">${FEED_TYPES.map(([k, key]) => `<button type="button" role="radio" class="kchip${S.feed.type === k ? ' on' : ''}" data-ftype="${k}" aria-checked="${S.feed.type === k}">${t(key)}</button>`).join('')}</div><button type="button" class="fd-sbtn" id="fdSearchBtn" aria-label="${t('search')}">${li(ICON_SRCH, 20)}</button></div>
          <div class="fd-search${S.feed.q.trim() ? '' : ' hidden'}" id="fdSearch"><input id="fdQ" type="search" autocomplete="off" placeholder="${t('fd_search_ph')}" value="${esc(S.feed.q)}"><button type="button" class="kq-x" id="fdQx" aria-label="${t('close')}">×</button></div>
          <div class="fd-list" id="fdList">${[0, 1, 2].map(() => `<div class="txr skel-row"><span class="av sm skel-av"></span><div class="txr-m"><b><i class="skel" style="width:9ch"></i></b><small><i class="skel" style="width:6ch"></i></small></div></div>`).join('')}</div>
          <div class="fd-end" id="fdEnd"></div>
        </section>
        <button type="button" class="fd-top hidden" id="fdTop">↑ ${t('fd_top')}</button>
        ${PHONE ? '' : '<div id="setupCard"></div>'}
      </div>
      <aside class="panel detail" id="detail-counter"></aside>
    </div>`;
    // b081: one slim row "ক্যামেরা বন্ধ" + a switch; a tap on the row or the switch turns it on / off (the live
    // feed opens above the row, like a notification toggle). No camera yet: "ক্যামেরা যোগ করুন" + যোগ করুন.
    const camTap = (e) => { e.stopPropagation(); if (!hasHomeCam()) { if (can('cameras.manage')) openCamSetup(); return; } setHomeCam(homeCamOff()); };
    $('#cdSwitch').onclick = camTap; $('#cdHandle').onclick = camTap;
    renderCamCard();
    renderSetupCard(); renderHomeOwe(); usageAsk();
    const hr = $('#homeReceive'); if (hr) hr.onclick = receiveBakiDialog;
    // (b075: সব লেনদেন; its rows come with updateTodayStrip). Back from History (b076): the same pages, then the same scroll.
    if (!S.feed.keep) S.feed.pages = [];
    S.feed.html = {}; wireFeed();
    $('#seeAllTx').onclick = entriesDialog;
    $('#fdSort').onclick = () => feedSortSheet(); paintSortPill(); // (b089)
    { // (re-measure the title row once fonts / the text size are in, and whenever it changes width)
      const th = $('#homeFeed .fd-th');
      if (th && window.ResizeObserver) { let w = 0; const ro = new ResizeObserver(() => { const nw = Math.round(th.clientWidth); if (nw !== w) { w = nw; paintSortPill(); } }); ro.observe(th); }
      try { document.fonts && document.fonts.ready.then(() => paintSortPill()); } catch (e) { /* */ }
    }
    renderHomeTip();
    const gc = $('#goCams'); if (gc) gc.onclick = () => { S.settingsTab = 'cameras'; S.settingsOpen = true; setTab('settings'); };
    // Wi-Fi camera straight from a photo of its sticker: read it, find the camera, save it
    const qp = $('#qrPhotoCam');
    if (qp) qp.onclick = async () => {
      const cams = (S.app.local.cameras || []).slice();
      const cam = { id: crypto.randomUUID(), name: t('cam_wifi_name') + ' ' + (cams.length + 1), kind: 'stream', preset: 'imou', ip: '', user: 'admin', pass: '', res: 'auto', sub: cams.filter((x) => x.kind === 'stream' && x.sub === false).length >= MAX_HD, hdAuto: true, url: '', fps: 4, enabled: true, bridgeId: '' };
      const done = await stickerConnect(cam, true);
      if (!done && !cam.pass) return; // nothing was read
      cams.push({ ...cam, enabled: !!done });
      await saveLocal({ cameras: cams.slice(0, 8) }); applyCameras();
      if (done) renderDetail();
      else { S.settingsTab = 'cameras'; S.settingsOpen = true; setTab('settings'); } // read, not connected: finish it by hand
    };
    const pc = $('#usePhoneCam');
    if (pc) pc.onclick = async () => {
      const cams = (S.app.local.cameras || []).slice();
      cams.push({ id: crypto.randomUUID(), name: t('cam_phone_name'), kind: 'webcam', deviceId: '', facing: 'environment', enabled: true });
      await saveLocal({ cameras: cams }); applyCameras(); renderDetail();
    };
    $('#unkReg').onclick = () => { const u = S.unknown; hideUnknown(); registerDialog(u); };
    $('#unkDis').onclick = hideUnknown;
    wireHideAmtBtn();
    renderDetail();
  }
  /** A camera to watch the shop with is set up (the phone's own, or a Wi-Fi one) */
  const hasHomeCam = () => ((S.app.local && S.app.local.cameras) || []).some((c) => c.enabled);
  const openCamSetup = () => { S.settingsTab = 'cameras'; S.settingsOpen = true; setTab('settings'); };
  /** No camera yet: the card says so and offers to add one (no switch that does nothing). With one: on / off. */
  function renderCamCard() {
    const d = $('#camDrawer'), sw = $('#cdSwitch'); if (!d || !sw || !$('#cdSub')) return;
    const none = !hasHomeCam();
    d.classList.toggle('nocam', none);
    $('#cdSub').classList.toggle('hidden', !none);
    $('#cdSub').classList.add('hidden'); // (b081: one slim row, no second line)
    if (none) {
      d.classList.remove('on');
      $('#cdTitle').textContent = t('cam_add_title');
      sw.innerHTML = esc(t('cam_add_btn')); sw.className = 'cd-btn add'; sw.removeAttribute('role'); sw.removeAttribute('aria-checked'); sw.setAttribute('aria-pressed', 'false'); sw.removeAttribute('aria-label');
      if (!can('cameras.manage')) sw.classList.add('hidden');
    } else {
      const on = !homeCamOff();
      sw.className = 'cd-sw' + (on ? ' on' : ''); sw.innerHTML = '<i class="cd-kn" aria-hidden="true"></i>'; sw.setAttribute('role', 'switch'); sw.setAttribute('aria-label', t('cam_switch_label'));
      $('#cdTitle').textContent = t(on ? 'cam_on_short' : 'cam_is_off');
      sw.setAttribute('aria-checked', String(on)); sw.setAttribute('aria-pressed', String(on));
    }
  }
  function wireHideAmtBtn() {
    const b = $('#hideAmtBtn');
    if (!b) return;
    b.textContent = amountsHidden() ? t('show_amounts') : t('hide_amounts_short');
    b.onclick = async () => { S.app.local = await fl.call('local.set', { hideAmounts: !amountsHidden() }); wireHideAmtBtn(); renderArrivals(); renderDetail(); renderCustomerList(); };
  }

  function renderArrivals() {
    const el = $('#arrivals');
    if (!el) return;
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const list = S.customers.filter((c) => c.last_visit && c.last_visit >= start.getTime()).sort((a, b) => b.last_visit - a.last_visit).slice(0, 100);
    el.innerHTML = list.length ? list.map((c) => `<div class="arr" data-open="${esc(c.id)}"><small class="muted">${fmtTime(c.last_visit)}</small>${avatar(c)}<span class="n">${esc(c.name)}</span>
      <span class="chip ${c.due > 0 ? 'owes' : 'clear'}">${c.due > 0 ? fmtDue(c.due) : t('no_dues')}</span></div>`).join('') : `<div class="empty"><span class="ico">${ICON_DOOR}</span>${t('arrivals_empty')}</div>`;
  }

  async function showCustomer(id, live, flash) {
    if (PHONE && live) { const rc = S.byId.get(id); if (rc && S.tab === 'counter') showReco(rc); return; } // Home: compact card only
    if (PHONE && !live && S.tab === 'khata') { const v = $('#v-khata'); S.khScroll = v ? v.scrollTop : 0; } else if (PHONE && !live && S.tab !== 'customers') S.khScroll = 0;
    if (S.current !== id) { S.revealDetail = false; S.custView = 'account'; }
    S.current = id;
    if (PHONE && !live && S.tab !== 'customers') { S.custFrom = S.tab === 'history' ? null : S.tab; S.custOpen = true; setTab('customers'); } // the customer page (back always returns to খাতা) S.live = !!live; S.flash = !!flash;
    if (S.tab === 'customers' && !live) S.custOpen = true;
    if (live) S.liveSince = Date.now(); else S.manualAt = Date.now();
    await reloadDetail();
    S.flash = false;
    renderCustomerList();
    if (PHONE) { const v = $('#v-' + S.tab); if (v && !live) v.scrollTop = 0; backGuard(); }
    else if (!live && window.innerWidth <= 820) { const d = $(S.tab === 'customers' ? '#detail-customers' : '#detail-counter'); if (d) d.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  }

  function renderDetail() {
    for (const el of [$('#detail-counter'), $('#detail-customers')]) if (el) {
      // phones: Home shows only the setup card (or nothing) — a customer's full profile lives on its own page
      el.innerHTML = PHONE && el.id === 'detail-counter' ? phoneHomeDetail() : detailHtml(); loadProdPhotos(el);
    }
    const ce = $('#custRetry'); if (ce) { ce.onclick = () => reloadDetail(); $('#custToKhata').onclick = () => custBack(); }
    if (S.current && S.detail && S.detail.customer && S.custView !== 'report') loadKhataTable();
    const cur = !!(S.current && S.detail && S.detail.customer);
    const g1 = $('#v-counter .counter-grid'); if (g1) g1.classList.toggle('has-cur', cur && !PHONE);
    const g2 = $('#v-customers .split'); if (g2) g2.classList.toggle('has-cur', (cur || !!(S.current && S.detailErr)) && (!PHONE || !!S.custOpen));
    // phones: a customer's page is a sub-page — back arrow + their name in the header
    if (PHONE && !(S.tab === 'customers' && cur && S.custOpen && !S.detail.customer.quick)) kpLayout(false); // (b097)
    if (PHONE && S.tab === 'customers') {
      setCrumb(cur && S.custOpen ? S.detail.customer.name || t('quick_baki') : t('nav_customers'), S.custOpen ? custBack : null);
      if (cur && S.custOpen) khPageWire(S.detail); // (b090: "পাতা ১২ করিম উদ্দিন", the ⋮ menu, swipe, the bottom bar)
    }
  }
  /** One step back from a customer's page: to History, Khata, Home… wherever it was opened from. */
  function custBack() {
    S.custOpen = false; S.custFrom = null; S.custBackHist = false; S.detailErr = false;
    if (PHONE) { S.khRestore = S.khScroll || 0; setTab('khata'); return; } // (renderKhata puts the scroll back once the list is drawn)
    renderDetail(); renderCustomerList(); if (PHONE) { const v = $('#v-customers'); if (v) v.scrollTop = 0; }
  }
  function phoneHomeDetail() {
    return ''; // (phones: the small "দোকান সাজানো" card under today's list instead)
    const steps = setupSteps(); // eslint-disable-line no-unreachable
    return !S.hideGettingStarted && steps.some((x) => !x.done && !x.task) ? counterIdleHtml() : '';
  }
  function counterIdleHtml() {
    const steps = setupSteps();
    if (!S.hideGettingStarted && steps.some((x) => !x.done && !x.task)) {
      const step = (x, n) => `<div class="gs-step ${x.done ? 'done' : ''}"><div class="gs-num">${x.done ? '✓' : digits(n)}</div>
        <div class="b"><b>${x.title}</b><small>${x.sub}</small></div>${x.done ? `<span class="chip clear">${t('gs_done_lbl')}</span>` : x.task ? `<button data-setup-open>${t('gs_open')}</button>` : x.row ? `<button data-goto="${x.row}">${t('gs_open')}</button>` : ''}</div>`;
      return `<div class="gs"><div style="text-align:center"><span class="ico">${ICON_FACE}</span><h2>${t('gs_title')}</h2><p class="sub">${t('gs_sub')}</p></div>
        ${steps.map((x, i) => step(x, i + 1)).join('')}
        <div class="gs-hide"><button data-gs-dismiss>${t('gs_hide')}</button></div></div>`;
    }
    return `<div class="empty"><span class="ico">${ICON_FACE}</span><b>${t('waiting')}</b><br>${t('waiting_hint')}</div>`;
  }
  // ---------- first-run tour: 3 steps, a spotlight on each (dim + white ring + a tip card with an arrow) ----------
  const tourOn = () => { try { return localStorage.getItem('fl.tourForce') === '1' || !!(window.FLAssets && FLAssets.has('tour')); } catch (e) { return false; } };
  const tourDone = () => { try { return localStorage.getItem('fl.tourDone') === '1'; } catch (e) { return true; } };
  function maybeTour() {
    if (!PHONE || tourDone() || !tourOn() || S.tour) return;
    setTimeout(() => { if (S.tab === 'counter' && !($('#dlg') && $('#dlg').open) && !$('.who-wrap') && !tourDone()) startTour(); }, 700);
  }
  function endTour() {
    const el = $('#tour'); if (el) el.remove();
    S.tour = null; window.removeEventListener('resize', placeTour); window.removeEventListener('scroll', placeTour, true);
    try { localStorage.setItem('fl.tourDone', '1'); } catch (e) {}
  }
  const tourHere = () => PHONE && S.tab === 'counter' && !($('#dlg') && $('#dlg').open) && !$('.who-wrap') && !$('#v-counter').classList.contains('hidden');
  function startTour() {
    if (!PHONE || !tourHere()) return;
    if ($('#tour')) $('#tour').remove();
    const steps = [
      { sel: '#nav .sellfab .ni', also: '#nav .sellfab .nl', h: 'tour1_h', b: 'tour1_b', pill: true }, // (b065: the ring holds the ৳ and its "বিক্রি" label)
      { sel: '#homeReceive', h: 'tour2_h', b: 'tour2_b' },
      { sel: '#nav [data-tab="khata"]', h: 'tour3_h', b: 'tour3_b' },
    ].filter((x) => $(x.sel));
    if (!steps.length) return;
    S.tour = { steps, i: 0 };
    const el = document.createElement('div');
    el.id = 'tour'; el.className = 'tour'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = `<div class="tour-ring" id="tourRing"></div><div class="tour-card" id="tourCard"><i class="tour-arrow"></i>
      <small class="tour-step" id="tourStep"></small><b class="tour-h" id="tourH"></b><p class="tour-b" id="tourB"></p>
      <div class="tour-foot"><span class="tour-dots" id="tourDots"></span><button type="button" class="tour-skip" id="tourSkip">${t('tour_skip')}</button><button type="button" class="tour-next" id="tourNext"></button></div></div>`;
    document.body.appendChild(el);
    const next = () => { if (!S.tour) return; if (S.tour.i >= S.tour.steps.length - 1) endTour(); else { S.tour.i++; drawTour(); } };
    $('#tourNext').onclick = next;
    $('#tourRing').onclick = next; // tapping the lit-up button also moves on
    $('#tourSkip').onclick = endTour;
    el.addEventListener('click', (e) => e.stopPropagation());
    window.addEventListener('resize', placeTour);
    window.addEventListener('scroll', placeTour, true); // (any scrolling box: measure again)
    backGuard();
    drawTour();
  }
  function drawTour() {
    const T = S.tour; if (!T) return;
    const st = T.steps[T.i], n = T.steps.length;
    $('#tourStep').textContent = t('tour_step', { i: digits(T.i + 1), n: digits(n) });
    $('#tourH').textContent = t(st.h);
    $('#tourB').textContent = t(st.b);
    $('#tourDots').innerHTML = T.steps.map((_, k) => `<i class="${k === T.i ? 'on' : ''}"></i>`).join('');
    $('#tourNext').textContent = T.i === n - 1 ? t('tour_done') : t('tour_next');
    if (!tourHere()) { endTour(); return; }
    const tg = $(st.sel);
    if (!tg || !tg.getClientRects().length) { endTour(); return; }
    // not on screen: bring it into view first, then measure where it really is
    const r0 = tg.getBoundingClientRect();
    if (r0.top < 60 || r0.bottom > window.innerHeight - 10) tg.scrollIntoView({ block: 'center' });
    placeTour(); requestAnimationFrame(placeTour); setTimeout(placeTour, 250);
  }
  function placeTour() {
    const T = S.tour; if (!T) return;
    if (!tourHere()) { endTour(); return; }
    const tg = $(T.steps[T.i].sel), ring = $('#tourRing'), card = $('#tourCard'); if (!tg || !ring || !card) return;
    const st = T.steps[T.i], r0 = tg.getBoundingClientRect(), r1 = st.also && $(st.also) ? $(st.also).getBoundingClientRect() : null;
    const r = r1 ? (() => { const left = Math.min(r0.left, r1.left), top = Math.min(r0.top, r1.top), right = Math.max(r0.right, r1.right), bottom = Math.max(r0.bottom, r1.bottom); return { left, top, right, bottom, width: right - left, height: bottom - top }; })() : r0;
    const pad = st.pill ? 6 : st.round ? 5 : 6;
    ring.classList.toggle('round', !!st.round); ring.classList.toggle('pillring', !!st.pill);
    // (the body may be zoomed for the text size: rects are in zoomed pixels, fixed boxes are not)
    const z = parseFloat(getComputedStyle(document.body).zoom) || 1;
    const rTop = r.top - pad, rBot = Math.min(r.bottom + pad, window.innerHeight - 3); // (kept inside the screen: the label sits near its bottom edge)
    Object.assign(ring.style, { left: (r.left - pad) / z + 'px', top: rTop / z + 'px', width: (r.width + pad * 2) / z + 'px', height: (rBot - rTop) / z + 'px' });
    const vh = window.innerHeight / z, below = (r.top + r.height / 2) / z < vh / 2;
    card.classList.toggle('below', below); card.classList.toggle('above', !below);
    card.style.top = below ? (r.bottom + pad) / z + 14 + 'px' : 'auto';
    card.style.bottom = below ? 'auto' : vh - (r.top - pad) / z + 14 + 'px';
    card.style.width = Math.min(320, window.innerWidth / z - 24) + 'px';
    const cx = (r.left + r.width / 2) / z, cw = card.offsetWidth || 300, left = Math.max(12, Math.min(window.innerWidth / z - cw - 12, cx - cw / 2));
    card.style.left = left + 'px';
    card.querySelector('.tour-arrow').style.left = Math.max(18, Math.min(cw - 30, cx - left - 9)) + 'px';
  }
  function openHelp() {
    const sec = (h, b) => `<h3>${t(h)}</h3><p>${t(b)}</p>`;
    openDialog({
      wide: true,
      html: `<h2>${t('help_title')}</h2><div class="help">
        <a class="help-call" href="tel:${SUPPORT_TEL}">${OB_ICON.call}<span><b>${t('help_call')}</b><span class="help-num">${esc(supportShown())}</span></span></a>
        ${PHONE ? `<button type="button" class="help-tour" id="helpTour">${li('<circle cx="12" cy="12" r="9"/><path d="M10 8.500 15 12l-5 3.500z"/>', 22)}<span><b>${t('tour_again')}</b><small>${t('tour_again_s')}</small></span></button>` : ''}
        ${sec('help_sell_h', 'help_sell_b')}
        ${sec('help_baki_h', 'help_baki_b')}
        ${sec('help_joma_h', 'help_joma_b')}
        ${sec('help_counter_h', 'help_counter_b')}
        ${sec('help_register_h', 'help_register_b')}
        ${sec('help_reminder_h', 'help_reminder_b')}
        ${sec('help_backup_h', 'help_backup_b')}
        ${!PHONE && window.innerWidth > 820 ? sec('help_keys_h', 'help_keys_b') : ''}
      </div><div class="dlg-foot"><button type="button" class="primary" data-close>${t('got_it')}</button></div>`,
      onOpen() { const b = $('#helpTour'); if (b) b.onclick = () => { closeDialog(); if (S.tab !== 'counter') setTab('counter'); setTimeout(startTour, 350); }; },
    });
  }
  function detailHtml() {
    const d = S.detail;
    if (S.current && S.detailErr && S.tab === 'customers') return `<div class="cust-err" role="alert" id="custErr">${li('<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.500v.500"/>', 28)}<b>${t('cust_load_fail')}</b>
      <div class="ce-btns"><button type="button" class="primary" id="custRetry">${t('cust_load_retry')}</button><button type="button" class="outline" id="custToKhata">${t('back_to_khata')}</button></div></div>`;
    if (!d || !S.current) {
      if (S.tab === 'customers') return `<div class="empty"><span class="ico">${ICON_USER}</span>${t('select_customer')}</div>`;
      return counterIdleHtml();
    }
    const c = { ...d.customer, has_photo: d.customer.photo ? 1 : 0 };
    S.photos.set(c.id, { photo: d.customer.photo || '', v: c.updated_at });
    const due = d.due;
    if (PHONE && S.tab === 'customers' && S.custView !== 'report' && !c.quick) return khPageHtml(d, c); // (b090: the khata page)
    const rows = d.entries.filter((e) => e.type !== 'void').map((e) => {
      let det, bill = '', paid = '', chg = 0;
      if (e.type === 'sale') { det = e.items.map((i) => `<span class="hitem">${prodPic(prodOf(i), i.name, 'sm')}${esc(itemName(i))} ×${esc(fmtNum(i.qty))}</span>`).join(', ') + (e.discount > 0 ? ` · ${t('discount')} ${fmt(e.discount, false)}` : ''); bill = fmt(e.total, false); paid = fmt(e.paid, false); chg = e.total - e.paid; }
      else if (e.type === 'payment') { det = t('tx_payment'); paid = fmt(e.amount, false); chg = -e.amount; }
      else if (e.type === 'return') { det = t('tx_return') + (e.refunded > 0 ? ` · ${t('refunded')} ${fmt(e.refunded, false)}` : ''); bill = fmt(e.amount, false); chg = -((e.amount || 0) - (e.refunded || 0)); }
      else { det = e.note === '#change-back' ? t('tx_change_back') : t('tx_adjust'); chg = e.amount; }
      const ml = e.method ? t('m_' + e.method) : ''; // an unknown method never shows as a raw key
      const notes = [ml && ml !== 'm_' + e.method ? ml : '', noteText(e.note), e.staff].filter(Boolean).join(' · ');
      if (notes) det += `<br><small class="muted">${esc(notes)}</small>`;
      if (e.voided) det += ` <small class="chip warn">${t('voided')}</small>`;
      const canEdit = e.type === 'sale' && !e.voided && can('entry.void');
      const acts = (e.type === 'sale' || e.type === 'payment' ? `<button class="x" data-act="print" data-id="${esc(e.id)}" title="${t('print')}" aria-label="${t('print')}">${li('<path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z"/>')}</button>` : '')
        + (canEdit ? `<button class="x" data-act="editsale" data-id="${esc(e.id)}" title="${t('edit_sale')}" aria-label="${t('edit_sale')}">${li('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m14 6 4 4"/>')}</button>` : '')
        + (!e.voided && can('entry.void') ? `<div class="menu ent-menu"><button class="x" data-act="menu" aria-label="${t('more_actions')}" title="${t('more_actions')}">⋮</button><div class="menu-list">${PHONE ? `<div class="menu-title">${esc(fmtDate(e.created_at))}</div>` : ''}<button data-act="void" data-id="${esc(e.id)}" class="danger-t">${t('void')}</button>${PHONE ? `<button data-act="menuclose" class="menu-cancel">${t('cancel')}</button>` : ''}</div></div>` : '');
      return `<tr class="${e.voided ? 'void' : ''}"><td style="white-space:nowrap">${fmtDate(e.created_at)}</td><td>${det}</td><td class="num" data-label="${t('col_bill')}">${bill}</td><td class="num" data-label="${t('col_paid')}">${paid}</td>
        <td class="num ${chg > 0 ? 'plus' : chg < 0 ? 'minus' : ''}">${chg > 0 ? '+' : chg < 0 ? '−' : ''}${fmt(Math.abs(chg), false)}</td><td class="acts" style="white-space:nowrap">${acts}</td></tr>`;
    }).join('');
    const ro = S.app.licence.state === 'readonly';
    const more = [
      can('entry.void') ? `<button data-act="return" ${ro ? 'disabled' : ''}>${t('return_refund')}</button>` : '',
      can('due.adjust') ? `<button data-act="adjust">${t('adjust_due')}</button>` : '',
      `<button data-act="stmt">${t('print_statement')}</button>`,
      can('face.remove') && d.customer.faces ? `<button data-act="rmface">${t('remove_face')}</button>` : '',
      can('customer.delete') ? `<button data-act="delete" style="color:var(--due)">${t('delete_customer')}</button>` : '',
    ].join('');
    const back = PHONE && S.tab === 'customers';
    return `<div class="cust">

      <div class="cust-head">${avatar(c)}
        <div style="flex:1;min-width:0">
          ${S.live ? `<span class="badge-live">${t('recognised')}</span> <button class="notme" data-act="notme">${t('not_this_person')}</button>` : ''}
          <h2>${c.page_no ? `<span class="pg-badge pg-long">${t('page_word')} ${locDigits(c.page_no)}</span>` : ''}${esc(c.name)}</h2>
          <div class="muted">${c.phone ? fmtPhone(c.phone) + ' · ' : ''}${visitsText(d.visits)} · ${t('last_seen', { ago: ago(d.lastVisit) })}</div>
          ${c.notes ? `<div class="muted"><small>${esc(c.notes)}</small></div>` : ''}
          ${c.tags ? `<div style="margin-top:4px">${tagChips(c.tags)}</div>` : ''}
          ${!d.customer.faces ? `<div class="noface">${t('no_face')}</div>` : ''}
          ${d.customer.faces && d.customer.consent_at ? `<div class="muted"><small>${t('consent_on', { date: fmtDate(d.customer.consent_at, { day: 'numeric', month: 'short', year: 'numeric' }) })}</small></div>` : ''}
        </div>
        ${back ? '' : `<button class="ghost closebtn" data-act="close" title="${t('close')}" aria-label="${t('close')}">✕</button>`}
      </div>
      ${highDueThreshold() > 0 && due >= highDueThreshold() ? `<div class="high-due-alert">${t('high_due_alert')}</div>` : ''}
      ${due > 0 && (d.seenSince || c.reminded_at) ? `<div class="seen-line ${isAvoiding(due, d.passedSince) ? 'avoid' : ''}">${isAvoiding(due, d.passedSince) ? `<b>${t('avoiding')}</b> · ` : ''}${seenLine(d.seenSince, d.lastPaid, d.passedSince)}${c.reminded_at ? `${d.seenSince ? ' · ' : ''}${remindedLine(c.reminded_at)}` : ''}</div>` : ''}
      ${c.no_answer_at && due > 0 && sameDay(c.no_answer_at, Date.now()) ? `<div class="dtags"><span class="dtag noans">${li(P_MISSED, 14)}${t('called_no_answer')}</span></div>` : ''}
      ${d.promise ? `<div class="promise-line ${d.promise.status}">${d.promise.status === 'missed' ? `<b>${t('promise_missed')}</b> · ` : ''}${t('promise_text', { amount: d.promise.amount ? amt(d.promise.amount) : t('promise_some'), date: fmtDay(d.promise.at) })}${d.promise.paid > 0 ? ' · ' + t('promise_paid_so_far', { amount: amt(d.promise.paid) }) : ''}${d.promise.note ? ` · <i>${esc(d.promise.note)}</i>` : ''}${can('payment.create') ? ` <button class="x" data-act="unpromise" title="${t('promise_clear')}">✕</button>` : ''}</div>` : ''}
      <div class="due-box navy ${due > 0 ? 'owes' : 'clear'} ${S.flash ? 'flash' : ''}"><div class="db-l" ${amountsHidden() ? `data-act="revealDue" title="${t('tap_to_show')}" style="cursor:pointer"` : ''}><span>${due > 0 ? t('hs_owes_now') : due < 0 ? t('advance') : t('no_dues')}</span><strong>${fmtDue(Math.abs(due), S.revealDetail)}</strong></div>${can('payment.create') ? `<button type="button" class="db-recv" data-act="pay">${t('receive')}</button>` : ''}</div>
      ${(() => { const own = Number(c.credit_limit) || 0, lim = limitOf({ credit_limit: own }), over = lim > 0 && due > lim;
        return `<div class="lim-line${over ? ' over' : ''}"><span>${t('baki_limit')}: <b>${lim > 0 ? fmt(lim) : t('no_limit')}</b>${!own && lim > 0 ? ` <small class="muted">(${t('shop_default')})</small>` : ''}${over ? ` · <span class="dtag overlim">${t('over_limit_tag')}</span>` : ''}</span>${can('customer.edit') ? `<button type="button" class="linkish" data-act="limit">${t(own ? 'edit' : 'set_limit')}</button>` : ''}</div>`; })()}
      <div class="actions">
        ${can('sale.create') ? `<button class="primary big" data-act="sale" ${ro ? 'disabled' : ''}>${t('new_sale')}<kbd>S</kbd></button>` : ''}
        ${can('payment.create') && !PHONE ? `<button class="big" data-act="pay">${t('receive_payment')}<kbd>P</kbd></button>` : ''}
        ${can('payment.create') && due < 0 ? `<button data-act="changeback" class="primary">${t('change_give_back')}</button>` : ''}
        <div class="tiles">${can('payment.create') && due > 0 ? `<button data-act="promise">${t(d.promise ? 'promise_change' : 'act_promise')}</button>` : ''}
        ${can('sms.send') && due > 0 ? `<button data-act="sms" ${ro && !OFFLINE ? 'disabled' : ''}>${OFFLINE ? t('act_remind') : t('sms_reminder')}<kbd>R</kbd></button>` : ''}
        <button data-act="sharekhata">${t('share_khata')}</button>
        ${can('customer.face') ? `<button data-act="face" ${ro ? 'disabled' : ''}>${t('add_face')}<kbd>F</kbd></button>` : ''}
        ${can('customer.edit') ? `<button data-act="edit">${t('edit')}<kbd>E</kbd></button>` : ''}</div>
        <div class="menu"><button data-act="menu">${t('more')} ▾</button><div class="menu-list">${PHONE ? `<div class="menu-title">${esc(c.name)}</div>` : ''}${more}${PHONE ? `<button data-act="menuclose" class="menu-cancel">${t('cancel')}</button>` : ''}</div></div>
      </div>
      <div class="seg" role="tablist"><button data-act="view" data-view="account" class="${S.custView !== 'report' ? 'on' : ''}">${t('cv_account')}</button><button data-act="view" data-view="report" class="${S.custView === 'report' ? 'on' : ''}">${t('cv_report')}</button></div>
      ${S.custView === 'report' ? customerReportHtml(d) : `
      <div class="sec"><h4>${t('usually_buys')}</h4>${d.topItems.length ? `<div class="chips">${d.topItems.map((i) => `<button data-act="again" data-name="${esc(i.name)}" data-price="${i.price}">${prodPic(prodOf(i), i.name, 'sm')}${esc(i.name)} · ${esc(fmtNum(i.qty))}</button>`).join('')}</div>` : `<small class="muted">${t('no_purchases')}</small>`}</div>
      <div class="sec kh-sec" data-kh="${esc(c.id)}">${S.khFor === c.id && S.khHtml ? S.khHtml : `<h4>${t('hs_khata_h')}</h4><div class="hv-skel"><i></i><b></b></div>`}</div>
      ${d.sms.length ? `<div class="sec"><h4>${t('sms_history')}</h4><div class="sms-list">${d.sms.map((s) => `<div>${fmtDate(s.created_at)} — <b>${t('sms_status_' + s.status)}</b>${s.error ? ' · ' + esc(s.error) : ''}</div>`).join('')}</div></div>` : ''}`}
    </div>`;
  }

  // ---------- customer report: totals, charts, visits, items bought ----------
  function customerReportHtml(d) {
    const num = (n) => fmtNum(n);
    const money = (p) => (amountsHidden() && !S.revealDetail ? '•••' : fmt(p));
    const live = d.entries.filter((e) => !e.voided && e.type !== 'void');
    const sales = live.filter((e) => e.type === 'sale');
    const paidOf = (e) => (e.type === 'sale' ? e.paid || 0 : e.type === 'payment' ? e.amount || 0 : e.type === 'return' ? -(e.refunded || 0) : 0);
    const boughtOf = (e) => (e.type === 'sale' ? e.total || 0 : e.type === 'return' ? -(e.amount || 0) : 0);
    const bought = live.reduce((s, e) => s + boughtOf(e), 0), paid = live.reduce((s, e) => s + paidOf(e), 0);
    const first = live.length ? Math.min(...live.map((e) => e.created_at)) : d.customer.created_at;
    const visits = d.visitLog || [];
    const tile = (v, l, cls = '') => `<div class="stat ${cls}"><b>${v}</b><span>${l}</span></div>`;

    // last 6 months: bought and paid
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) { const m = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push({ y: m.getFullYear(), m: m.getMonth(), label: fmtDate(m.getTime(), { month: 'short' }), bought: 0, paid: 0, visits: 0 }); }
    const slot = (ts) => { const x = new Date(ts); return months.find((q) => q.y === x.getFullYear() && q.m === x.getMonth()); };
    for (const e of live) { const q = slot(e.created_at); if (q) { q.bought += Math.max(0, boughtOf(e)); q.paid += Math.max(0, paidOf(e)); } }
    for (const v of visits) { const q = slot(v.at); if (q) q.visits++; }
    const maxMoney = Math.max(1, ...months.map((q) => Math.max(q.bought, q.paid)));
    const maxVis = Math.max(1, ...months.map((q) => q.visits));
    const pct = (v, max) => (v > 0 ? Math.max(3, Math.round((v / max) * 100)) : 0);
    const short = (p) => { const tk = p / 100; return tk >= 100000 ? num(Math.round(tk / 1000)) + 'k' : tk >= 10000 ? num(Math.round(tk / 100) / 10) + 'k' : num(Math.round(tk)); };
    const moneyChart = `<div class="bars">${months.map((q) => `<div class="bcol"><div class="bpair">
        <div class="bar b1" style="height:${pct(q.bought, maxMoney)}%" title="${money(q.bought)}"></div><div class="bar b2" style="height:${pct(q.paid, maxMoney)}%" title="${money(q.paid)}"></div></div>
        <small class="bval">${amountsHidden() && !S.revealDetail ? '' : (q.bought || q.paid ? short(q.bought) : '')}</small><small>${q.label}</small></div>`).join('')}</div>
      <div class="legend"><span><i class="b1"></i>${t('cr_bought')}</span><span><i class="b2"></i>${t('cr_paid')}</span></div>`;
    const visitChart = `<div class="bars low">${months.map((q) => `<div class="bcol"><div class="bpair"><div class="bar b3" style="height:${pct(q.visits, maxVis)}%"></div></div><small class="bval">${q.visits ? num(q.visits) : ''}</small><small>${q.label}</small></div>`).join('')}</div>`;

    // which days of the week and what time of day the camera sees them
    const wd = [0, 0, 0, 0, 0, 0, 0], tod = [0, 0, 0, 0];
    for (const v of visits) { const x = new Date(v.at); wd[x.getDay()]++; const h = x.getHours(); tod[h < 12 ? 0 : h < 16 ? 1 : h < 20 ? 2 : 3]++; }
    const order = [6, 0, 1, 2, 3, 4, 5]; // the week starts on Saturday
    const maxWd = Math.max(1, ...wd);
    const dayName = (i) => fmtDate(new Date(2024, 0, 7 + i).getTime(), { weekday: 'short' });
    const weekChart = `<div class="bars low">${order.map((i) => `<div class="bcol"><div class="bpair"><div class="bar b3" style="height:${pct(wd[i], maxWd)}%"></div></div><small class="bval">${wd[i] ? num(wd[i]) : ''}</small><small>${dayName(i)}</small></div>`).join('')}</div>`;
    const todMax = Math.max(...tod), todTop = todMax ? t(['cr_morning', 'cr_noon', 'cr_evening', 'cr_night'][tod.indexOf(todMax)]) : '';
    const dayTop = Math.max(...wd) ? fmtDate(new Date(2024, 0, 7 + wd.indexOf(Math.max(...wd))).getTime(), { weekday: 'long' }) : '';

    const items = d.allItems || d.topItems || [];
    const canDelVisits = can('customer.delete');
    return `
      <div class="cards crcards">
        ${tile(money(bought), t('cr_total_bought'))}${tile(money(paid), t('cr_total_paid'), 'ok')}
        ${tile(money(Math.abs(d.due)), d.due < 0 ? t('advance') : t('amount_due'), d.due > 0 ? 'due' : '')}${tile(num(d.visits), t('cr_visits'))}
        ${tile(sales.length ? money(Math.round(sales.reduce((s, e) => s + e.total, 0) / sales.length)) : '—', t('cr_avg_bill', { n: num(sales.length) }))}
        ${tile(fmtDate(first, { day: 'numeric', month: 'short', year: 'numeric' }), t('cr_since'))}
      </div>
      <div class="sec"><h4>${t('cr_money_h')}</h4>${live.length ? moneyChart : `<small class="muted">${t('no_purchases')}</small>`}</div>
      <div class="sec"><h4>${t('cr_visits_h')}</h4>${visits.length ? `${visitChart}
        <h5 class="crsub">${t('cr_weekdays')}</h5>${weekChart}
        <p class="muted crnote">${t('cr_usually', { day: dayTop, time: todTop })}</p>
        <h5 class="crsub">${t(S.allVisits ? 'cr_all_visits' : 'cr_recent_visits')} · ${num(visits.length)}</h5>
        <div class="crlist">${(S.allVisits ? visits : visits.slice(0, 12)).map((v) => `<div><span>${fmtDate(v.at, { weekday: 'short', day: 'numeric', month: 'short', year: new Date(v.at).getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined, hour: 'numeric', minute: '2-digit' })}</span><span class="vr"><small class="muted">${esc(v.camera || '')}</small>${canDelVisits ? `<button class="x" data-act="delvisit" data-id="${esc(v.id)}" title="${t('delete')}" aria-label="${t('delete')}">✕</button>` : ''}</span></div>`).join('')}</div>
        <div class="row-btns crvbtns">${visits.length > 12 ? `<button data-act="allvisits">${S.allVisits ? t('cr_fewer_visits') : t('cr_show_all_visits', { n: num(visits.length) })}</button>` : ''}${canDelVisits ? `<button class="danger ghost" data-act="delvisits">${t('del_visit_history')}</button>` : ''}</div>`
        : `<small class="muted">${t('cr_no_visits')}</small>`}</div>
      <div class="sec"><h4>${t('cr_items_h')}</h4>${items.length ? `<div class="scroll"><table class="ledger critems"><thead><tr><th>${t('item')}</th><th class="num">${t('qty')}</th><th class="num">${t('cr_times')}</th><th class="num">${t('amount')}</th><th class="num">${t('cr_last')}</th></tr></thead>
        <tbody>${items.map((i) => `<tr><td>${prodImg(prodOf(i), 'sm')}${esc(i.name)}</td><td class="num">${esc(fmtNum(i.qty))}</td><td class="num">${num(i.times)}</td><td class="num">${amountsHidden() && !S.revealDetail ? '•••' : fmt(i.amount, false)}</td><td class="num" style="white-space:nowrap">${fmtDate(i.last, { day: 'numeric', month: 'short' })}</td></tr>`).join('')}</tbody></table></div>`
        : `<small class="muted">${t('no_purchases')}</small>`}</div>`;
  }

  // one listener for all customer actions
  document.addEventListener('click', (e) => {
    const goto = e.target.closest('[data-goto]');
    if (goto) { S.settingsTab = goto.dataset.goto; S.settingsOpen = true; attnOpened(goto.dataset.goto); setTab('settings'); return; }
    if (e.target.closest('[data-setup-open]')) { setupSheet(); return; }
    if (e.target.closest('[data-gs-dismiss]')) { S.hideGettingStarted = true; renderDetail(); renderBanners(); return; }
    const open = e.target.closest('[data-open]');
    if (open) { if (S.tab === 'reports') setTab('customers'); showCustomer(open.dataset.open, false, false); return; }
    const menuOpen = $('.menu.open');
    const b = e.target.closest('[data-act]');
    if (menuOpen && (!b || b.dataset.act !== 'menu')) menuOpen.classList.remove('open');
    if (!b || !S.detail) return;
    const d = S.detail, c = d.customer;
    switch (b.dataset.act) {
      case 'menu': b.parentElement.classList.toggle('open'); break;
      case 'revealDue': S.revealDetail = true; renderDetail(); setTimeout(() => { S.revealDetail = false; if (S.current) renderDetail(); }, 6000); break;
      case 'back': custBack(); break;
      case 'close': S.current = null; S.detail = null; S.live = false; renderDetail(); renderCustomerList(); break;
      case 'sale': saleDialog(c); break;
      case 'view': S.custView = b.dataset.view; S.allVisits = false; renderDetail(); break;
      case 'allvisits': S.allVisits = !S.allVisits; renderDetail(); break;
      case 'delvisit':
        if (!confirm(t('del_visit_confirm'))) break;
        call('svc.deleteVisits', { visitId: b.dataset.id }).then(() => { toast(t('deleted')); showCustomer(c.id, false, false); reloadCustomers(); }).catch(() => {}); break;
      case 'delvisits':
        if (!confirm(t('del_visits_customer_confirm', { name: c.name, n: d.visits }))) break;
        call('svc.deleteVisits', { customerId: c.id }).then((r) => { toast(t('del_visits_done', { n: r.deleted })); showCustomer(c.id, false, false); reloadCustomers(); }).catch(() => {}); break;
      case 'again': saleDialog(c, [{ name: b.dataset.name, price: +b.dataset.price }]); break;
      case 'pay': paymentDialog(c, d.due); break;
      case 'sms': smsDialog(c); break;
      case 'remind': remindSheet(c); break; // b093: বাকি আদায় মনে করান
      case 'promise': promiseDialog(c, d); break;
      case 'unpromise': if (confirm(t('promise_clear_confirm'))) call('svc.clearPromise', { id: c.id }).then(() => showCustomer(c.id, false, false)).catch(() => {}); break;
      case 'notme': notThisPersonDialog(c); break;
      case 'changeback': changeBackDialog(c, -d.due); break;
      case 'face': addFaceDialog(c); break;
      case 'edit': editDialog(c); break;
      case 'adjust': sure().then((ok) => { if (ok) adjustDialog(c); }); break;
      case 'return': returnDialog(c, d.due); break;
      case 'editsale': editSale(b.dataset.id); break;
      case 'stmt': statementDialog(c, d); break;
      case 'limit': limitDialog(c); break;
      case 'sharekhata': if (PHONE) pageSendSheet(c); else shareKhataDialog(c); break;
      case 'kcall': khCall(c); break;
      case 'kopening': openingSheet(c); break;
      case 'kreport': S.custView = 'report'; renderDetail(); break;
      case 'rmface': if (confirm(t('confirm_remove_face', { name: c.name }))) sure().then((ok) => { if (ok) call('svc.removeFace', { id: c.id }).then(() => toast(t('saved'))); }); break;
      case 'delete': if (confirm(t('confirm_delete', { name: c.name }))) sure().then((ok) => { if (ok) call('svc.deleteCustomer', { id: c.id }).then(() => { S.current = null; S.detail = null; renderDetail(); }); }); break;
      case 'void': voidDialog(b.dataset.id); break;
      case 'print': printEntry(b.dataset.id); break;
    }
  });

  // ---------- customers tab ----------
  function buildCustomers() {
    if (PHONE) { $('#v-customers').innerHTML = '<div class="split cust-only"><aside class="panel detail" id="detail-customers"></aside></div>'; return; } // (b065: the one customer list is খাতা)
    $('#v-customers').innerHTML = `<div class="split">
      <section class="panel list-col">
        <div class="tools ctools">
          <div class="ct-row"><input type="search" id="q" placeholder="${t('search')}">
            <label class="sortbtn" title="${t('sort_by')}" aria-label="${t('sort_by')}">${li('<path d="M3 6h18"/><path d="M7 12h10"/><path d="M10 18h4"/>', 22)}
              <select id="sort"><option value="due">${t('sort_due')}</option><option value="name">${t('sort_name')}</option><option value="recent">${t('sort_recent')}</option><option value="avoid">${t('sort_avoid')}</option></select></label></div>
          <div class="fchips" id="custChips"></div></div>
        <div class="ctiles" id="custSummary"></div>
        <div class="sortline"><span id="sortNow"></span><button type="button" class="linkish" id="todayBtn">${t('today_summary_link')}</button></div>
        <div class="list" id="custList"></div>
        ${can('customer.create') && !PHONE ? `<button type="button" id="addCust" class="primary fab">${li('<path d="M12 5v14"/><path d="M5 12h14"/>', 20)}<span>${t('add_customer_fab')}</span></button>` : ''}
      </section>
      <aside class="panel detail" id="detail-customers"></aside></div>`;
    $('#q').oninput = (e) => { S.q = e.target.value; renderCustomerList(); };
    $('#sort').value = S.sort || 'due';
    navHeight(); requestAnimationFrame(navHeight); setTimeout(navHeight, 400);
    $('#sort').onchange = (e) => { S.sort = e.target.value; renderCustomerList(); };
    // one chip at a time: All, With dues, Came today, Promised, each tag; "Held" opens the held bills
    $('#custChips').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.id === 'heldBtn') return heldDialog();
      S.cfilter = b.dataset.f || 'all'; renderCustomerList();
    });
    const ac = $('#addCust'); if (ac) ac.onclick = () => registerDialog(null, true);
    $('#todayBtn').onclick = () => daySummaryDialog();
    // the round button on a row: Call (or, in the "avoiding" list, the reminder screen). Never opens the customer.
    $('#custList').addEventListener('click', (e) => {
      const clr = e.target.closest('[data-clear]');
      if (clr) { e.stopPropagation(); S.cfilter = 'all'; S.q = ''; $('#q').value = ''; if (S.sort === 'avoid') { S.sort = 'due'; $('#sort').value = 'due'; } renderCustomerList(); return; }
      const add = e.target.closest('[data-addcust]');
      if (add) { e.stopPropagation(); registerDialog(null, true); return; }
      const b = e.target.closest('[data-remind1], [data-ccall]');
      if (!b) return;
      e.stopPropagation(); e.preventDefault();
      const c = S.byId.get(b.dataset.remind1 || b.dataset.ccall);
      if (!c) return;
      if (b.dataset.remind1) smsDialog(c); else callCustomer(c);
    }, true);
  }
  /** "Today", "Yesterday", "3 days ago", "Last week", "3 weeks ago", then the date. */
  function visitWhen(ts) {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const v = new Date(ts); v.setHours(0, 0, 0, 0);
    const days = Math.round((d0.getTime() - v.getTime()) / DAY);
    if (days <= 0) return t('lv_today');
    if (days === 1) return t('lv_yesterday');
    if (days < 7) return t('lv_days', { n: days });
    if (days < 14) return t('lv_last_week');
    if (days < 28) return t('lv_weeks', { n: Math.floor(days / 7) });
    return fmtDay(ts);
  }
  const ICON_SCANOFF = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8V5a2 2 0 0 1 2-2h3"/><path d="M16 3h3a2 2 0 0 1 2 2v3"/><path d="M21 16v3a2 2 0 0 1-2 2h-3"/><path d="M8 21H5a2 2 0 0 1-2-2v-3"/><path d="M8 16l8-8"/></svg>';
  const tagName = (x) => (x === 'vip' ? t('tag_vip') : x === 'bad-debt' ? t('tag_bad') : x);
  function renderCustomerList() {
    const el = $('#custList');
    if (!el || S.tab !== 'customers') return;
    const q = S.q.trim().toLowerCase();
    const all = S.customers;
    const now = Date.now();
    const tagsOf = (c) => (c.tags || '').split(',').map((x) => x.trim()).filter(Boolean);
    const came = (c) => Math.max(c.last_visit || 0, c.last_tx || 0);
    // chips: the fixed ones, then every tag in use (VIP and Bad debt first)
    const tags = [...new Set(['vip', 'bad-debt', ...all.flatMap(tagsOf)])];
    let f = S.cfilter || 'all';
    if (f.indexOf('tag:') === 0 && !tags.includes(f.slice(4))) f = S.cfilter = 'all';
    const chips = [['all', t('f_all')], ['due', t('f_due')], ['today', t('f_today')], ['promised', t('f_promised')], ...tags.map((x) => ['tag:' + x, tagName(x)])];
    const held = heldBills().length;
    $('#custChips').innerHTML = chips.map(([k, l]) => `<button type="button" data-f="${esc(k)}" class="${f === k ? 'on' : ''}">${esc(l)}</button>`).join('')
      + `<button type="button" id="heldBtn" class="heldchip ${held ? '' : 'hidden'}">${t('held')} (<span id="heldN">${digits(held)}</span>)</button>`;
    const sameDayAs = (ts) => { const a = new Date(ts), b = new Date(now); return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); };
    const pass = (c) => (f === 'due' ? c.due > 0 : f === 'today' ? !!came(c) && sameDayAs(came(c)) : f === 'promised' ? c.due > 0 && c.promise_at > now : f.indexOf('tag:') === 0 ? tagsOf(c).includes(f.slice(4)) : true);
    let list = all.filter((c) => (!q || FLTextMatch.matchPerson(q, c.name, c.phone)) && pass(c));
    if (S.sort === 'avoid') list = list.filter((c) => c.due > 0 && (c.passed_since > 0 || (c.promise_at && c.promise_at < now)));
    const missedP = (c) => (c.promise_at && c.promise_at < now ? 1 : 0);
    list.sort(S.sort === 'avoid' ? (a, b) => missedP(b) - missedP(a) || b.passed_since - a.passed_since || (b.last_visit || 0) - (a.last_visit || 0) || b.due - a.due : S.sort === 'name' ? (a, b) => a.name.localeCompare(b.name) : S.sort === 'recent' ? (a, b) => (b.last_visit || 0) - (a.last_visit || 0) : (a, b) => b.due - a.due || a.name.localeCompare(b.name));
    // the tiles count what the chip and the search show
    const total = list.reduce((sum, c) => sum + Math.max(0, c.due), 0);
    $('#custSummary').innerHTML = `<div class="ctile"><span>${t('tile_customers')}</span><b>${fmtNum(list.length)}</b></div><div class="ctile"><span>${t('tile_owe')}</span><b>${fmtNum(list.filter((c) => c.due > 0).length)}</b></div><div class="ctile due"><span>${t('tile_total')}</span><b>${amountsHidden() ? '•••' : amt(total)}</b></div>`;
    $('#sortNow').innerHTML = `↓ <b>${t('sort_' + (S.sort || 'due'))}</b>`;
    const filtered = !!q || f !== 'all' || S.sort === 'avoid';
    const shown = list.slice(0, 300);
    const avoidMode = S.sort === 'avoid';
    el.innerHTML = shown.length ? shown.map((c) => {
      const avoiding = isAvoiding(c.due, c.passed_since) || avoidMode;
      const seen = avoiding ? seenLine(c.seen_since, c.last_paid, c.passed_since) : '';
      const line3 = seen ? `<div class="cl3">${seen}${c.reminded_at ? ' · ' + remindedLine(c.reminded_at) : ''}</div>` : '';
      const promise = c.due > 0 && c.promise_at ? (c.promise_at < now ? `<span class="dtag missed">${t('promise_missed')}</span>` : `<span class="dtag promise">${li(P_CAL, 14)}${t('promised_by', { date: fmtDay(c.promise_at) })}</span>`) : '';
      return `<div class="row crow ${c.id === S.current ? 'sel' : ''}" data-open="${esc(c.id)}"><span class="avwrap">${avatar(c)}${c.faces ? '' : `<span class="nofacebadge" role="img" title="${t('no_face_short')}" aria-label="${t('no_face_short')}">${ICON_SCANOFF}</span>`}</span>
      <div class="n"><div class="cn"><b>${esc(c.name)}</b>${tagsOf(c).map((x) => `<span class="ctag ${x === 'bad-debt' ? 'bad' : x === 'vip' ? 'vip' : ''}">${esc(tagName(x))}</span>`).join('')}</div>
        <div class="cl2">${came(c) ? t('last_visit', { when: visitWhen(came(c)) }) : t('no_visits')}</div>${line3}${promise ? `<div class="dtags">${promise}</div>` : ''}</div>
      <span class="chip ${c.due > 0 ? 'owes' : 'clear'}">${c.due > 0 ? fmtDue(c.due) : t('no_dues_list')}</span>
      ${avoidMode && can('sms.send') ? `<button type="button" class="ccall" data-remind1="${esc(c.id)}" title="${t('due_reminder')}" aria-label="${t('due_reminder')}">${li(P_MSG, 19)}</button>` : `<button type="button" class="ccall" data-ccall="${esc(c.id)}" title="${t('call_word')}" aria-label="${t('call_word')}">${li(P_PHONE, 19)}</button>`}</div>`;
    }).join('') + (list.length > 300 ? `<div class="empty">+${digits(list.length - 300)}</div>` : '')
      : !all.length ? `<div class="empty cempty"><span class="ico">${ICON_USER}</span><b>${t('no_customers_yet')}</b>${can('customer.create') ? `<button type="button" class="primary" data-addcust>${t('add_customer_fab')}</button>` : ''}</div>`
        : `<div class="empty cempty"><span class="ico">${ICON_SEARCH}</span><b>${avoidMode && !q && f === 'all' ? t('avoid_none') : t('no_customers_match')}</b>${filtered ? `<button type="button" class="linkish" data-clear>${t('clear_filter')}</button>` : ''}</div>`;
  }

  function updateHeldBadge() {
    const btn = $('#heldBtn'), n = $('#heldN');
    const count = heldBills().length;
    if (n) n.textContent = count;
    if (btn) btn.classList.toggle('hidden', count === 0);
  }
  function heldDialog() {
    const list = heldBills();
    openDialog({
      wide: true,
      html: `<h2>${t('held_bills')}</h2>${!list.length ? `<div class="empty">${t('no_held')}</div>` : `<table class="ledger"><tbody>${list.map((h) => {
        const gross = h.items.reduce((s, i) => s + Math.round(i.qty * i.price), 0);
        return `<tr><td><b>${esc(h.customer.name)}</b><br><small class="muted">${h.items.map((i) => esc(itemName(i))).slice(0, 4).join(', ')} · ${ago(h.at)}</small></td><td class="num">${fmt(Math.max(0, gross - (h.discount || 0)), false)}</td>
          <td class="rowact"><button data-resume="${esc(h.id)}" class="primary sm">${t('resume')}</button> <button data-drop="${esc(h.id)}" class="ghost sm">${t('discard')}</button></td></tr>`;
      }).join('')}</tbody></table>`}
      <div class="dlg-foot"><button type="button" data-close>${t('close')}</button></div>`,
      onOpen(f) {
        f.querySelectorAll('[data-resume]').forEach((b) => (b.onclick = () => {
          const h = heldBills().find((x) => x.id === b.dataset.resume); if (!h) return;
          setHeld(heldBills().filter((x) => x.id !== h.id));
          closeDialog();
          saleDialog(h.customer, h.items, { discount: h.discount, paid: h.paid, method: h.method, note: h.note });
        }));
        f.querySelectorAll('[data-drop]').forEach((b) => (b.onclick = () => { setHeld(heldBills().filter((x) => x.id !== b.dataset.drop)); if (!heldBills().length) closeDialog(); else heldDialog(); }));
      },
    });
  }

  // ---------- dialogs ----------
  const dlg = $('#dlg');
  let dlgForm = $('#dlgForm');
  let dlgClose = null;
  // ---------- first-use tips: one short line, dismissible, remembered on this phone ----------
  const tipSeen = (k) => { try { return localStorage.getItem('fl.tip.' + k) === '1'; } catch (e) { return false; } };
  const tipLine = (k) => (tipSeen(k) ? '' : `<div class="tip1" data-tip="${k}"><span class="tip1-i" aria-hidden="true">${li('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 10.900c.600.500 1 1.200 1 2.100h5c0-.900.400-1.600 1-2.100A6 6 0 0 0 12 3z"/>', 18)}</span><span>${t('tip_' + k)}</span><button type="button" class="tip1-x" data-tipx="${k}" aria-label="${t('close')}">✕</button></div>`);
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-tipx]'); if (!b) return;
    try { localStorage.setItem('fl.tip.' + b.dataset.tipx, '1'); } catch (x) {}
    const el = b.closest('.tip1'); if (el) el.remove();
  });

  // ---------- 🎤 voice input in Bangla (Android's speech recogniser; hidden where the phone has none) ----------
  const MIC = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0"/><path d="M12 17.5V21"/></svg>';
  const speechReady = () => S.speechP || (S.speechP = fl.call('device.speechAvailable').then((r) => !!(r && r.available)).catch(() => false));
  /** Listens once; the best text, or null (cancelled / nothing heard). */
  async function listenOnce() {
    let r = null;
    try { r = await fl.call('device.listen', { lang: 'bn-BD', prompt: t('voice_prompt') }); } catch (e) { toast(t('voice_failed'), 'bad'); return null; }
    return r && r.texts && r.texts[0] ? String(r.texts[0]) : null;
  }
  /** 🎤 next to the amount fields of a dialog: "পাঁচশো টাকা" fills ৳500 into the field (shown, and it can be corrected). */
  function addAmountMics(root) {
    const fields = $$('input[inputmode="decimal"][name="amount"], input[inputmode="decimal"][name="paid"], input[inputmode="decimal"][name="discount"]', root);
    if (!fields.length) return;
    speechReady().then((ok) => {
      if (!ok) return;
      for (const inp of fields) {
        if (!inp.isConnected || inp.parentElement.classList.contains('mic-wrap')) continue;
        const wrap = document.createElement('span'); wrap.className = 'mic-wrap';
        inp.before(wrap); wrap.appendChild(inp);
        const b = document.createElement('button'); b.type = 'button'; b.className = 'micb sm'; b.innerHTML = MIC; b.setAttribute('aria-label', t('voice_say_amount'));
        wrap.appendChild(b);
        b.onclick = async () => {
          const said = await listenOnce(); if (!said) return;
          const a = FLVoice.amount(said);
          if (a == null) { toast(t('voice_no_amount', { said }), 'bad'); return; }
          inp.value = String(a); inp.dispatchEvent(new Event('input', { bubbles: true }));
          toast(t('voice_heard_amount', { said, amt: fmt(Math.round(a * 100)) }));
          inp.focus();
        };
      }
    });
  }

  function openDialog({ html, onSubmit, onOpen, onClose, wide, sheet, noFocus }) {
    if (S.tour) endTour(); // a sheet over Home ends the tour
    dlg._beforeClose = null;
    if (dlg.open) { const c = dlgClose; dlgClose = null; dlg.classList.remove('closing'); dlg.close(); if (c) { try { c(); } catch (e) { /* the old dialog's clean-up */ } } }
    if (sheetAnims) { sheetAnims.forEach((a) => a.cancel()); sheetAnims = null; }
    dlg.className = (wide ? 'wide' : '') + (sheet ? ' sheet' : '') + (sheet === 'morph' ? ' morph' : '');
    if (S.dockRO) { S.dockRO.disconnect(); S.dockRO = null; }
    if (sheet === 'morph') { // the sheet grows out of the + button: remember where that button sits
      const fab = $('#nav .sellfab .ni'), r = fab && fab.getBoundingClientRect();
      let fb = r && r.width ? Math.round((window.innerHeight - r.bottom) * 100) / 100 : 22; // (b066: to the fraction of a pixel, so the circle lands exactly on the +)
      if (!(fb >= 6 && fb <= 72)) fb = 22; // the button is off-screen or hidden: use the usual spot
      dlg.style.setProperty('--fab-b', fb + 'px');
      // b066: the amber + that the circle grows out of and shrinks back into (as in b063); only for the motion
      if (!dlg.querySelector('.morph-fab')) { const g = document.createElement('span'); g.className = 'morph-fab'; g.setAttribute('aria-hidden', 'true'); g.innerHTML = NAV_ICONS.sell; dlg.appendChild(g); }
    }
    // a fresh form each time, so listeners from an earlier dialog never leak into this one
    const f = document.createElement('form');
    f.id = 'dlgForm'; f.method = 'dialog'; f.noValidate = true;
    f.innerHTML = html;
    dlgForm.replaceWith(f);
    dlgForm = f;
    dlgClose = onClose;
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!onSubmit) return closeDialog();
      const btn = f.querySelector('.dlg-foot button.primary');
      if (btn) btn.disabled = true;
      try {
        const keep = (await onSubmit(f)) === false;
        if (!keep && dlgForm === f) closeDialog();
      } catch (err) {
        const el = $('.err', f);
        if (el) el.textContent = err.message; else toast(err.message, 'bad');
      } finally { if (btn) btn.disabled = false; }
    });
    dlg.showModal();
    { const g = dlg.querySelector('.morph-fab'); if (g && sheet === 'morph') { const fb = parseFloat(dlg.style.getPropertyValue('--fab-b')) || 22, bb = parseFloat(getComputedStyle(dlg).borderBottomWidth) || 0; g.style.bottom = (fb - bb) + 'px'; } } // (b066: the night sheet's 1px border — the + still lands exactly on the bar's +)
    { const ae = document.activeElement; if (ae && ae.matches && ae.matches('.sh-x, [data-close]') && f.contains(ae)) ae.blur(); } // (b065: the × is not focused on open)
    if (sheet) sheetOpenAnim(sheet === 'morph' ? 'morph' : 'up');
    if (PHONE) backGuard();
    $$('[data-close]', f).forEach((b) => (b.onclick = () => closeDialog()));
    const sx = f.querySelector('.sheet-x');
    if (sx) { // the ×/+ button reacts on touch-down; a tap while closing turns the sheet around
      let downAt = 0;
      const act = () => (dlg.classList.contains('closing') ? reopenSheet() : closeDialog());
      sx.addEventListener('pointerdown', (e) => { if (e.button > 0) return; downAt = Date.now(); act(); });
      sx.onclick = (e) => { e.preventDefault(); if (Date.now() - downAt < 800) return; act(); }; // keyboard / no pointer
    }
    const dock = f.querySelector('.sell-dock');
    if (dock && window.ResizeObserver) { // the list's bottom padding follows the dock's real height
      const put = () => dlg.style.setProperty('--dock-h', Math.ceil(dock.getBoundingClientRect().height) + 'px');
      S.dockRO = new ResizeObserver(put); S.dockRO.observe(dock); put();
    }
    if (onOpen) onOpen(f);
    addAmountMics(f);
    const first = f.querySelector('[autofocus]') || (noFocus ? null : f.querySelector('input:not([type=hidden]):not([type=checkbox]):not([readonly]),select,textarea'));
    if (first) setTimeout(() => { if (!f.contains(document.activeElement)) first.focus(); }, 30);
    if (noFocus) setTimeout(() => { const a = document.activeElement; if (a && f.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) a.blur(); }, 0);
  }
  // ---- sheet motion (Web Animations). Open: the + button's circle grows into the sheet (unchanged).
  // Close: the same element along the same path back into the button, the × turning back to + and the
  // scrim fading on the same clock. Every change of direction starts from where the sheet is right now,
  // so a tap mid-way turns it around without a jump. ----
  let sheetAnims = null, sheetKind = null;
  // close: ease-in that moves from the very first frame; turning around mid-way: a soft ease-out
  const SHEET_OPEN_EASE = 'cubic-bezier(.22,1,.36,1)', SHEET_CLOSE_EASE = 'cubic-bezier(.38,.14,1,1)', SHEET_TURN_EASE = 'cubic-bezier(.3,.3,.4,1)';
  const reduceMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  function sheetEnds(kind, open) {
    if (kind === 'morph') {
      const fb = parseFloat(dlg.style.getPropertyValue('--fab-b')) || 22;
      return open ? { clip: 'inset(0px 0px 0px 0px round 22px 22px 0px 0px)', rot: 45, bd: 1, fo: 0 }
        : { clip: `inset(calc(100% - ${fb + 54}px) calc(50% - 27px) ${fb}px calc(50% - 27px) round 27px 27px 27px 27px)`, rot: 0, bd: 0, fo: 1 };
    }
    return open ? { tr: 'translateY(0px)', bd: 1 } : { tr: 'translateY(100%)', bd: 0 };
  }
  function sheetNow() { // the sheet's current shape, × angle and scrim, as painted
    const cs = getComputedStyle(dlg), x = dlg.querySelector('.morph-fab') || dlg.querySelector('.sheet-x');
    let rot = 45, fo = 0;
    if (x) { const xs = getComputedStyle(x), m = xs.transform.match(/matrix\(([^,]+),\s*([^,]+)/); if (m) rot = Math.atan2(+m[2], +m[1]) * 180 / Math.PI; fo = +xs.opacity || 0; }
    let bd = 1; try { bd = +getComputedStyle(dlg, '::backdrop').opacity; } catch (e) { /* no backdrop styles */ }
    return { clip: cs.clipPath && cs.clipPath !== 'none' ? cs.clipPath : null, tr: cs.transform && cs.transform !== 'none' ? cs.transform : 'translateY(0px)', rot, fo, bd: Number.isFinite(bd) ? Math.min(1, Math.max(0, bd)) : 1 };
  }
  function sheetRun(kind, from, to, ms, easing) {
    const opts = { duration: reduceMotion() ? 1 : Math.max(1, Math.round(ms)), easing, fill: 'both' };
    const list = [];
    try {
      if (kind === 'morph') {
        list.push(dlg.animate([{ clipPath: from.clip || to.clip }, { clipPath: to.clip }], opts));
        const x = dlg.querySelector('.morph-fab');
        if (x) {
          list.push(x.animate([{ transform: `rotate(${from.rot}deg)` }, { transform: `rotate(${to.rot}deg)` }], opts));
          // the + stays solid while the circle is small, and gives way to the sheet as it opens (back again on close)
          const fo0 = from.fo == null ? 1 - to.fo : from.fo, fo1 = to.fo;
          list.push(x.animate(fo1 < fo0 ? [{ opacity: fo0 }, { opacity: fo0, offset: 0.55 }, { opacity: fo1 }] : [{ opacity: fo0 }, { opacity: fo1, offset: 0.35 }, { opacity: fo1 }], opts));
        }
      } else {
        list.push(dlg.animate([{ transform: from.tr }, { transform: to.tr }], opts));
      }
      try { list.push(dlg.animate([{ opacity: from.bd }, { opacity: to.bd }], { ...opts, pseudoElement: '::backdrop' })); } catch (e) { /* older WebView */ }
    } catch (e) { list.forEach((a) => a.cancel()); return null; }
    return list;
  }
  function sheetOpenAnim(kind) {
    sheetKind = kind;
    sheetAnims = sheetRun(kind, sheetEnds(kind, false), sheetEnds(kind, true), kind === 'morph' ? 300 : 240, SHEET_OPEN_EASE);
  }
  function finishSheetClose() {
    const anims = sheetAnims; sheetAnims = null;
    dlg.classList.remove('sheet', 'morph', 'closing');
    dlg.close();                                   // reset only after the last frame…
    if (anims) anims.forEach((a) => a.cancel());   // …then drop the animations (nothing is painted between)
  }
  /** A tap on the button while the sheet is closing: turn around and grow back from where it is. */
  function reopenSheet() {
    if (!sheetAnims || !dlg.classList.contains('closing')) return;
    const now = sheetNow();
    sheetAnims.forEach((a) => a.cancel());
    dlg.classList.remove('closing');
    sheetAnims = sheetRun(sheetKind, now, sheetEnds(sheetKind, true), Math.max(170, (sheetKind === 'morph' ? 300 : 240) * (1 - now.bd)), SHEET_TURN_EASE);
  }
  function closeDialog(force) {
    if (!dlg.open) return;
    // a sheet may ask first (the Sell sheet with items on the bill: "বিলটা বাদ দেবেন?")
    if (!force && dlg._beforeClose && !dlg.classList.contains('closing')) { try { if (dlg._beforeClose() === false) return; } catch (e) { /* close anyway */ } }
    vpStop(); // (b081: closing a sheet stops a voice note)
    if (dlg.classList.contains('sheet') && sheetAnims) {
      if (dlg.classList.contains('closing')) return;
      const now = sheetNow();                  // starts on this same tap, from where the sheet is now
      sheetAnims.forEach((a) => a.cancel());
      dlg.classList.add('closing');
      const a = document.activeElement; if (a && dlg.contains(a) && a.blur) a.blur();
      const anims = sheetRun(sheetKind, now, sheetEnds(sheetKind, false), (sheetKind === 'morph' ? 280 : 220) * Math.max(0.35, now.bd), SHEET_CLOSE_EASE);
      if (!anims) { finishSheetClose(); return; }
      // the content fades out in the first 80 ms, so only the empty sheet shrinks into the button
      if (sheetKind === 'morph') {
        const parts = [...dlg.querySelectorAll('#dlgForm > *:not(.sell-dock), #dlgForm > .sell-dock > *:not(.sheet-x)')];
        for (const el of parts) { try { anims.push(el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], { duration: reduceMotion() ? 1 : 80, easing: 'linear', fill: 'both' })); } catch (e) { /* older WebView */ } }
      }
      sheetAnims = anims;
      // close one frame later, so the last frame (sheet = the button, scrim clear) is always painted first
      anims[0].onfinish = () => requestAnimationFrame(() => { if (sheetAnims === anims && dlg.classList.contains('closing')) finishSheetClose(); });
      return;
    }
    dlg.close();
  }
  // Escape / the system back gesture on the dialog itself, and a tap on the scrim: the same animated close
  dlg.addEventListener('cancel', (e) => { if (sheetAnims) { e.preventDefault(); closeDialog(); } });
  dlg.addEventListener('pointerdown', (e) => {
    if (e.target !== dlg || !sheetAnims || dlg.classList.contains('closing')) return;
    const r = dlg.getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) closeDialog();
  });
  // (a close queued while another dialog already opened in its place belongs to the old one: its clean-up ran then)
  dlg.addEventListener('close', () => { if (dlg.open) return; const c = dlgClose; dlgClose = null; if (c) c(); });
  const foot = (label = t('save')) => `<div class="err"></div><div class="dlg-foot"><button type="button" data-close>${t('cancel')}</button><button class="primary" type="submit">${label}</button></div>`;
  const fail = (msg) => { const e = new Error(msg); throw e; };

  // Parked / held bills: a device-only scratch list (localStorage), so a cashier can set a cart
  // aside to serve someone else and resume it later. Not synced — it is a transient counter aid.
  const HELD_KEY = 'fl.held';
  const heldBills = () => { try { return JSON.parse(localStorage.getItem(HELD_KEY) || '[]'); } catch (e) { return []; } };
  const setHeld = (list) => { try { localStorage.setItem(HELD_KEY, JSON.stringify(list.slice(0, 50))); } catch (e) {} if (typeof updateHeldBadge === 'function') updateHeldBadge(); };

  const loadImage = (url) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('load')); i.src = url; });
  // Let the user enroll a face from a still photo file; calls onResult({descriptor, photo}).
  // Face samples come from the phone engine (kind 'sface', with the classic code in .old when the
  // classic engine could read it) or from the classic engine: the service keeps both kinds.
  const faceFields = (list) => {
    const sf = list.filter((x) => x.kind === 'sface').map((x) => x.descriptor);
    const cl = list.map((x) => (x.kind === 'sface' ? x.old : x.descriptor)).filter((d) => Array.isArray(d) && d.length === 128);
    return { descriptors: cl.length ? cl : null, sface: sf.length ? sf : null };
  };
  function pickFacePhoto(onResult) {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = async () => {
      const file = inp.files && inp.files[0]; if (!file) return;
      const url = URL.createObjectURL(file);
      try { toast(t('reading_photo')); const img = await loadImage(url); const r = await vision.describeImage(img); onResult(r); }
      catch (e) { toast(e && e.code === 'many_faces' ? t('photo_many_faces') : e && e.code === 'no_face' ? t('photo_no_face') : t('photo_failed'), 'bad'); }
      finally { URL.revokeObjectURL(url); }
    };
    inp.click();
  }

  function registerDialog(unknown, manual, afterCreate) {
    const hasCams = vision && vision.ready && vision.cameraCount > 0;
    const enrolling = hasCams && !manual;
    const samples = unknown ? [unknown] : [];
    let photo = unknown ? unknown.photo : '';
    let photoUsed = false;
    const others = [...S.customers].sort((a, b) => a.name.localeCompare(b.name));
    openDialog({
      html: `<h2>${t('reg_title')}</h2>
        ${enrolling ? `<div class="enroll"><img id="enPhoto" src="${esc(photo)}" alt="">
          <div style="flex:1"><b>${t('samples')}: <span id="enCount">${samples.length}</span>/5</b><div class="meter"><i id="enBar" style="width:${samples.length * 20}%"></i></div>
          <div class="hint" id="enHint"></div><small class="muted">${t('sample_hint')}</small></div></div>
          <label>${t('attach_to')}<select name="link"><option value="">${t('new_customer')}</option>${others.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}${c.phone ? ' — ' + esc(c.phone) : ''}</option>`).join('')}</select></label>` : ''}
        <div id="newFields" style="display:flex;flex-direction:column;gap:12px">
          <div class="grid2"><label>${t('name')} *<input name="name" autocomplete="off"></label><label>${t('phone')}<input name="phone" inputmode="tel" autocomplete="off" placeholder="01XXXXXXXXX"></label></div>
          <label>${t('notes')}<input name="notes" autocomplete="off" placeholder="${t('notes_ph')}"></label>
          <label>${t('opening_due')}<input name="opening" inputmode="decimal" value="0"></label>
        </div>
        ${enrolling ? '' : `<div id="photoEnroll"><button type="button" class="ghost" id="fromPhoto">${t('enroll_from_photo')}</button><span id="photoOk" class="muted" style="margin-left:8px"></span></div>`}
        ${enrolling ? `<label class="check"><input type="checkbox" name="consent"> ${t('consent')}</label>` : `<label class="check" id="consentRow" style="display:none"><input type="checkbox" name="consent"> ${t('consent')}</label>`}
        ${foot()}`,
      onOpen(f) {
        if (!enrolling) {
          const fp = $('#fromPhoto');
          if (fp) fp.onclick = () => pickFacePhoto((r) => { samples.length = 0; samples.push(r); photo = r.photo; photoUsed = true; $('#photoOk').textContent = '✓ ' + t('face_captured'); $('#consentRow').style.display = ''; });
          return;
        }
        f.link.onchange = () => { $('#newFields').style.display = f.link.value ? 'none' : 'flex'; };
        vision.beginEnroll({
          max: 6 - samples.length,
          onSample: (s) => { samples.push(s); if (!photo) { photo = s.photo; $('#enPhoto').src = photo; } $('#enCount').textContent = Math.min(5, samples.length); $('#enBar').style.width = Math.min(100, samples.length * 20) + '%'; },
          onHint: (r) => { const h = $('#enHint'); if (h) h.textContent = r.length ? r.map((x) => (x === 'face_only_one' ? t('face_only_one', { name: '1' }) : t('q_' + x))).join(' · ') : ''; },
        });
      },
      onClose: () => { if (enrolling) vision.endEnroll(); },
      async onSubmit(f) {
        const link = enrolling ? f.link.value : '';
        if (enrolling && samples.length < (link ? 2 : 3)) fail(t('need_samples'));
        const biometric = enrolling || photoUsed;
        if (biometric && (!f.consent || !f.consent.checked)) fail(t('consent_needed'));
        if (link) {
          await call('svc.addFace', { id: link, ...faceFields(samples), photo, consent: true }, { quiet: true });
          toast(t('face_added'));
          if (afterCreate) { await reloadCustomers(); reloadFaces(); return afterCreate(link); }
          showCustomer(link, false, true);
          return;
        }
        if (!f.name.value.trim()) fail(t('name_needed'));
        const opening = M.toPaisa(f.opening.value);
        if (Number.isNaN(opening) || opening < 0) fail(t('bad_number'));
        const r = await call('svc.createCustomer', { name: f.name.value, phone: f.phone.value, notes: f.notes.value, openingDue: opening, ...(biometric ? faceFields(samples) : {}), photo, consent: biometric && f.consent.checked }, { quiet: true });
        toast(t('registered', { name: f.name.value.trim() }));
        await reloadCustomers(); reloadFaces();
        if (afterCreate) return afterCreate(r.id);
        showCustomer(r.id, false, true);
      },
    });
  }

  const waNumber = (phone) => { let d = String(phone || '').replace(/\D/g, ''); if (!d) return ''; if (d.startsWith('0')) d = '88' + d; else if (d.length === 10 && d.startsWith('1')) d = '880' + d; else if (!d.startsWith('88')) d = '88' + d; return d; };
  function downloadBlob(blob, name) { if (window.flSaveFile) return window.flSaveFile(blob, name); const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }

  // Draw a shareable statement card to a PNG blob (works offline, no html2canvas).
  function statementImage(st, shop) {
    const W = 720, pad = 36, lh = 30; const rows = st.rows.slice(-16);
    const H = 300 + rows.length * lh + 120;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d');
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#1f272e'; x.fillRect(0, 0, W, 8);
    let y = pad + 24;
    x.fillStyle = '#1f272e'; x.font = '700 30px system-ui,Arial'; x.fillText(String(shop.name || 'FaceLedger').slice(0, 34), pad, y);
    y += 30; x.fillStyle = '#6b7280'; x.font = '15px system-ui,Arial'; if (shop.phone) x.fillText(String(shop.phone), pad, y);
    y += 34; x.fillStyle = '#111827'; x.font = '600 20px system-ui,Arial'; x.fillText(`${t('statement')} · ${esc(st.customer.name)}`, pad, y);
    y += 24; x.fillStyle = '#6b7280'; x.font = '14px system-ui,Arial'; x.fillText(`${fmtDate(st.from)} – ${fmtDate(st.to - 1)}`, pad, y);
    y += 28; x.strokeStyle = '#e5e7eb'; x.beginPath(); x.moveTo(pad, y); x.lineTo(W - pad, y); x.stroke();
    y += 24; x.fillStyle = '#374151'; x.font = '14px system-ui,Arial';
    x.fillText(`${t('opening')}: ${fmtPlain(st.opening)}`, pad, y); y += lh;
    for (const e of rows) {
      const det = e.type === 'sale' ? (e.items || []).map((i) => itemName(i)).slice(0, 2).join(', ') || t('tx_sale') : e.type === 'payment' ? t('tx_payment') : e.type === 'return' ? t('tx_return') : t('tx_adjust');
      const amt = e.type === 'sale' ? e.total : e.type === 'payment' ? -e.amount : dueDeltaUI(e);
      x.fillStyle = '#6b7280'; x.font = '13px system-ui,Arial'; x.fillText(fmtDate(e.created_at, { day: 'numeric', month: 'short' }), pad, y);
      x.fillStyle = '#111827'; x.fillText(String(det).slice(0, 40), pad + 90, y);
      x.fillStyle = amt < 0 ? '#047857' : '#111827'; x.textAlign = 'right'; x.fillText((amt < 0 ? '−' : '') + fmtPlain(Math.abs(amt)), W - pad, y); x.textAlign = 'left';
      y += lh;
    }
    y += 6; x.strokeStyle = '#e5e7eb'; x.beginPath(); x.moveTo(pad, y); x.lineTo(W - pad, y); x.stroke(); y += 30;
    x.fillStyle = '#111827'; x.font = '700 22px system-ui,Arial'; x.fillText(t('amount_due'), pad, y);
    x.textAlign = 'right'; x.fillStyle = st.closing > 0 ? '#b91c1c' : '#047857'; x.fillText(fmtPlain(st.closing), W - pad, y); x.textAlign = 'left';
    y += 34; x.fillStyle = '#9ca3af'; x.font = '12px system-ui,Arial'; x.fillText('FaceLedger', pad, y);
    return new Promise((res) => cv.toBlob((b) => res(b), 'image/png'));
  }
  const dueDeltaUI = (e) => e.type === 'sale' ? e.total - e.paid : e.type === 'payment' ? -e.amount : e.type === 'return' ? -((e.amount || 0) - (e.refunded || 0)) : (e.amount || 0);
  const fmtPlain = (p) => M.format(p, { lang: I18N.getLang() });

  function statementDialog(c, d) {
    const now = new Date(); const monthVal = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    let st = null;
    openDialog({
      wide: true,
      html: `<h2>${t('monthly_statement')}</h2>
        <div class="grid2"><label>${t('month')}<input type="month" name="month" value="${monthVal(now)}" max="${monthVal(now)}"></label>
        <label>${t('phone')}<input name="phone" value="${esc(c.phone || '')}" inputmode="tel" placeholder="01XXXXXXXXX"></label></div>
        <div id="stPreview" class="st-preview"><div class="muted">${t('loading')}…</div></div>
        <div class="dlg-foot"><button type="button" data-close>${t('close')}</button><div>
          <button type="button" class="ghost" id="stPrint">${t('print')}</button>
          <button type="button" class="ghost" id="stImg">${t('save_image')}</button>
          <button type="button" class="primary" id="stWa">${t('send_whatsapp')}</button></div></div>`,
      onOpen(f) {
        const load = async () => {
          const [y, m] = f.month.value.split('-').map(Number);
          const from = new Date(y, m - 1, 1).getTime(), to = new Date(y, m, 1).getTime();
          try { st = await call('svc.customerStatement', { id: c.id, from, to }, { quiet: true }); } catch (e) { $('#stPreview').innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
          const line = (e) => { const amt = dueDeltaUI(e); const det = e.type === 'sale' ? (e.items || []).map((i) => `${i.name}×${fmtNum(i.qty)}`).join(', ') : e.type === 'payment' ? t('tx_payment') : e.type === 'return' ? t('tx_return') : (e.note || t('tx_adjust')); return `<tr><td>${fmtDate(e.created_at, { day: 'numeric', month: 'short' })}</td><td>${esc(det)}</td><td class="num ${amt < 0 ? 'plus' : ''}">${(amt < 0 ? '−' : '') + fmt(Math.abs(amt), false)}</td></tr>`; };
          $('#stPreview').innerHTML = `<div class="st-sum"><span>${t('opening')}: <b>${fmt(st.opening)}</b></span><span>${t('rep_billed')}: <b>${fmt(st.billed)}</b></span><span>${t('rep_collected')}: <b>${fmt(st.paid)}</b></span><span class="${st.closing > 0 ? 'owes' : ''}">${t('amount_due')}: <b>${fmt(st.closing)}</b></span></div>
            ${st.rows.length ? `<div class="scroll" style="max-height:220px"><table>${st.rows.map(line).join('')}</table></div>` : `<div class="empty">${t('no_tx_month')}</div>`}`;
        };
        f.month.onchange = load; load();
        $('#stPrint').onclick = () => { if (st) printHtml(Receipts.statement({ detail: d, shop: S.settings.shop, t, fmt, fmtDate }), 'A4'); };
        $('#stImg').onclick = async () => { if (!st) return; const blob = await statementImage(st, S.settings.shop || {}); downloadBlob(blob, `statement-${esc(c.name)}-${f.month.value}.png`); toast(t('image_saved')); };
        $('#stWa').onclick = async () => {
          if (!st) return;
          const num = waNumber(f.phone.value);
          const msg = `*${S.settings.shop && S.settings.shop.name ? S.settings.shop.name : 'FaceLedger'}*\n${t('statement')} — ${esc(c.name)}\n${f.month.value}\n\n${t('opening')}: ${fmtPlain(st.opening)}\n${t('rep_billed')}: ${fmtPlain(st.billed)}\n${t('rep_collected')}: ${fmtPlain(st.paid)}\n*${t('amount_due')}: ${fmtPlain(st.closing)}*`;
          const blob = await statementImage(st, S.settings.shop || {});
          const file = new File([blob], 'statement.png', { type: 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            try { await navigator.share({ files: [file], text: msg }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
          }
          downloadBlob(blob, `statement-${esc(c.name)}-${f.month.value}.png`);
          window.open(`https://wa.me/${num}?text=${encodeURIComponent(msg)}`, '_blank');
          toast(t('wa_image_hint'));
        };
      },
    });
  }

  function addFaceDialog(c) {
    const cams = !!(vision && vision.ready && vision.cameraCount);
    const samples = []; let photo = ''; let photoUsed = false;
    const refresh = () => { $('#enCount').textContent = Math.min(5, samples.length); $('#enBar').style.width = Math.min(100, samples.length * 20) + '%'; if (photo) $('#enPhoto').src = photo; };
    openDialog({
      html: `<h2>${t('add_face_title', { name: esc(c.name) })}</h2>
        <div class="enroll"><img id="enPhoto" alt=""><div style="flex:1"><b>${t('samples')}: <span id="enCount">0</span>/5</b><div class="meter"><i id="enBar"></i></div>
        <div class="hint" id="enHint">${cams ? '' : t('no_cam_use_photo')}</div><small class="muted">${t('face_only_one', { name: esc(c.name) })}</small></div></div>
        <div><button type="button" class="ghost" id="fromPhoto">${t('enroll_from_photo')}</button></div>
        ${c.consent_at ? '' : `<label class="check"><input type="checkbox" name="consent"> ${t('consent')}</label>`}
        <label class="check"><input type="checkbox" name="setPhoto" ${c.photo ? '' : 'checked'}> ${t('set_photo')}</label>${foot()}`,
      onOpen() {
        $('#fromPhoto').onclick = () => pickFacePhoto((r) => { samples.push(r); photo = r.photo; photoUsed = true; refresh(); });
        if (cams) vision.beginEnroll({
          max: 6,
          onSample: (s) => { samples.push(s); if (!photo) { photo = s.photo; } refresh(); },
          onHint: (r) => { const h = $('#enHint'); if (h) h.textContent = r.map((x) => (x === 'face_only_one' ? t('face_only_one', { name: c.name }) : t('q_' + x))).join(' · '); },
        });
      },
      onClose: () => { if (cams) vision.endEnroll(); },
      async onSubmit(f) {
        if (samples.length < (photoUsed ? 1 : 2)) fail(t('need_samples'));
        if (f.consent && !f.consent.checked) fail(t('consent_needed'));
        await call('svc.addFace', { id: c.id, ...faceFields(samples), photo, setPhoto: f.setPhoto.checked, consent: true }, { quiet: true });
        toast(t('face_added'));
      },
    });
  }

  const methodSelect = (sel = 'cash') => methodPick(sel); // Cash · bKash · Nagad · Rocket · Bank

  // ---------- product search as you type (sale screen) ----------
  const normTxt = (x) => String(x || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  /** One letter wrong, missing or extra ("chps", "chipss"): still the same word. */
  function nearWord(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, miss = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++miss > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return miss + (a.length - i) + (b.length - j) <= 1;
  }
  /**
   * Products matching what was typed, best first: the name starts with it, a word in the name starts
   * with it, the name contains it, every typed word is somewhere in the name / category / barcode,
   * and last a near miss (one letter off). Any part of the name is enough - no need to type it all.
   */
  /** A product's name in the app's language (the other one when that is empty). */
  function pname(p) {
    if (!p) return '';
    const en = p.name_en || '', bn = p.name_bn || '';
    return (I18N.getLang() === 'bn' ? bn || en : en || bn) || p.name_key || p.name || '';
  }
  /** Products as the screens use them: `name` in the app's language, the main name kept in name_key. */
  function localizeProducts(list) {
    for (const p of list || []) {
      if (p.name_key === undefined) p.name_key = p.name;
      if (!p.name_en && !p.name_bn) { if (/[\u0980-\u09FF]/.test(p.name_key)) p.name_bn = p.name_key; else p.name_en = p.name_key; }
      p.name = pname(p);
      p._keys = TM.keysOf(p.name_en, p.name_bn);
    }
    return list;
  }
  /** The other name (shown small under the main one). */
  const pname2 = (p) => { const o = I18N.getLang() === 'bn' ? p.name_en : p.name_bn; return o && o !== p.name ? o : ''; };
  const listProductsL = (a) => fl.call('svc.listProducts', a).then(localizeProducts);
  function searchProducts(q, max = 8) {
    const s0 = normTxt(q);
    if (!s0) return [];
    const digitsQ = M.bnToAsciiDigits(String(q).trim());
    const out = [];
    for (const p of S.catalog || []) {
      if (p.active === 0) continue;
      if (!p._keys) p._keys = TM.keysOf(p.name_en || p.name, p.name_bn);
      let score = TM.score(q, p._keys);
      const code = String(p.barcode || ''), cat = normTxt(p.category);
      if (!score && code && /^\d{3,}$/.test(digitsQ) && code.includes(digitsQ)) score = 62;
      if (!score && cat && s0.split(' ').every((k) => cat.includes(k))) score = 40;
      if (score) out.push({ p, score, name: p.name || '' });
    }
    out.sort((a, b) => b.score - a.score || a.name.length - b.name.length || a.name.localeCompare(b.name));
    return out.slice(0, max).map((x) => x.p);
  }
  /** The typed part in bold, as search boxes do. */
  function markMatch(name, q) {
    const s = normTxt(q), low = String(name).toLowerCase();
    for (const k of [s, ...s.split(' ')].filter(Boolean)) {
      const i = low.indexOf(k);
      if (i >= 0) return esc(name.slice(0, i)) + '<b>' + esc(name.slice(i, i + k.length)) + '</b>' + esc(name.slice(i + k.length));
    }
    return esc(name);
  }
  const sugRow = (p, q) => `<button type="button" class="psug-row" data-id="${esc(p.id)}">${prodPic(p, p.name, 'qs')}<span class="psug-name"><span>${markMatch(p.name, q)}</span>${p.category ? `<small>${esc(p.category)}</small>` : ''}</span><span class="psug-price">${p.price != null ? fmt(p.price, false) : ''}${p.unit ? `<small>/${esc(p.unit)}</small>` : ''}</span></button>`;

  // ---------- cash sale: a sale with no customer (someone who buys and pays on the spot) ----------
  const CASH_ID = 'cash-sale'; // the same id as CASH_SALE_ID in shared/schema.js
  const cashCustomer = () => ({ id: CASH_ID, name: t('cash_sale') });
  const cashBar = () => (can('sale.create') ? `<div class="cashbar"><button type="button" class="primary cash-new">${li('<circle cx="9" cy="20" r="1.500"/><circle cx="18" cy="20" r="1.500"/><path d="M2 3h3l2.600 12.500h11L21 7H6.200"/>', 20)}<span>${t('cash_sale')}</span></button><button type="button" class="ghost cash-list">${t('cash_sales_list')}</button></div>` : '');
  function wireCashBar(root) {
    const n = root.querySelector('.cash-new'), l = root.querySelector('.cash-list');
    if (n) n.onclick = () => saleDialog(cashCustomer());
    if (l) l.onclick = () => cashSalesDialog(0);
  }
  /** Cash sales of today (days = 0) or of the last 7 days: look, print again, cancel a wrong one. */
  /** Cash sales: History with the Cash chip (one list of entries). */
  function cashSalesDialog(days) { openHistory({ range: days ? 'week' : 'today', type: 'cash' }); }

  // the Sell flow: opened by the centre Sell button (cash by default), by a customer's "New sale",
  // or by a recognised customer on Home (baki, pre-set to them)
  // ---------- 🧮 টাকা: a sale by amount, like a calculator ----------
  const KEYS = ['7', '8', '9', 'bk', '4', '5', '6', '+', '1', '2', '3', '-', '0', '00', '.', 'C'];
  function amountPaneHtml() {
    const lab = (k) => (k === 'bk' ? '⌫' : k === '-' ? '−' : k === 'C' ? 'C' : k === '+' || k === '.' ? k : locDigits(k));
    return `<div class="amt-pane" id="amtPane">
      <div class="amt-disp" aria-live="polite"><div class="amt-expr" id="amtExpr">&nbsp;</div><div class="amt-total" id="amtTotal">${fmt(0)}</div></div>
      <input class="amt-note" id="amtNote" autocomplete="off" placeholder="${t('amt_note_ph')}" aria-label="${t('note')}">
      <div class="amt-keys">${KEYS.map((k) => `<button type="button" class="ak${/^[0-9.]|00/.test(k) ? '' : ' op'}${k === 'C' ? ' clr' : ''}" data-ak="${k}" aria-label="${k === 'bk' ? t('amt_backspace') : k === 'C' ? t('amt_clear') : lab(k)}">${lab(k)}</button>`).join('')}</div>
    </div>`;
  }
  /** "50+120+60" -> paisa total (every part rounded to paisa; never below 0), or 0 */
  const exprTotal = (ex) => { const parts = String(ex).match(/[+-]?[^+-]+/g) || []; let p = 0; for (const x of parts) { const v = Number(x); if (Number.isFinite(v)) p += Math.round(v * 100); } return Math.max(0, p); };
  function wireAmountPane(f, getCur, onChange, init) {
    let ex = init && init.amount > 0 ? M.toInputString(init.amount).replace(/,/g, '') : ''; // (b083: from a voice note's হিসাব)
    if (init && init.note) { const n = $('#amtNote', f); if (n) n.value = init.note; }
    const show = () => {
      $('#amtExpr', f).textContent = ex ? locDigits(ex.replace(/([+-])/g, ' $1 ').replace(/-/g, '−')) : '\u00a0';
      const p = exprTotal(ex); $('#amtTotal', f).textContent = fmt(p);
      if (onChange) onChange();
    };
    const press = (k) => {
      const last = ex.slice(-1), num = ex.split(/[+-]/).pop();
      if (k === 'C') ex = '';
      else if (k === 'bk') ex = ex.slice(0, -1);
      else if (k === '+' || k === '-') { if (!ex) return; ex = /[+-]$/.test(ex) ? ex.slice(0, -1) + k : ex.replace(/\.$/, '') + k; }
      else if (k === '.') { if (num.includes('.')) return; ex += num ? '.' : '0.'; }
      else { if (/\.\d\d$/.test(num)) return; if (num.replace('.', '').length >= 9) return; if (num === '0' && k !== '.') ex = ex.slice(0, -1); ex += k === '00' && !num ? '0' : k; }
      void last; show();
    };
    $$('[data-ak]', f).forEach((b) => (b.onclick = () => press(b.dataset.ak)));
    const noteOf = () => { const n = $('#amtNote', f).value.trim(); const e = /[+-]/.test(ex) ? locDigits(ex.replace(/([+-])/g, ' $1 ')) : ''; return [e, n].filter(Boolean).join(' · '); };
    const done = (msg, entryId, conf) => {
      if (init && init.onSaved) { const cb = init.onSaved; init.onSaved = null; try { cb(entryId); } catch (e) { /* */ } } // (b083: linked back to the note)
      afterSave(msg, entryId, conf, async () => { try { await call('svc.voidEntry', { entryId, reason: t('undo_reason') }, { quiet: true }); toast(t('undone')); await reloadCustomers(); updateTodayStrip(); } catch (e) { toast(e.message, 'bad'); } });
      if (f.isConnected) { ex = ''; $('#amtNote', f).value = ''; show(); }
      reloadCustomers(); if (S.tab === 'khata') renderKhata(); else updateTodayStrip();
    };
    const cash = async () => {
      const p = exprTotal(ex); if (!(p > 0)) return;
      const b = $('#sellCash', f); if (b) b.disabled = true;
      try {
        const r = await call('svc.createSale', { customerId: CASH_ID, amount: p, amountName: t('amount_sale'), note: noteOf(), paid: p, method: 'cash' }, { quiet: true });
        done(t('amt_cash_saved', { amt: fmt(p) }), r.id);
      } catch (e) { toast(e.message, 'bad'); show(); }
    };
    const baki = () => {
      const p = exprTotal(ex); if (!(p > 0)) return;
      const save = async (c, quick, extra) => {
        try {
          if (quick) { const r = await call('svc.createQuickBaki', { amountSale: true, amount: p, amountName: t('amount_sale'), paid: 0, note: noteOf(), tag: quick === true ? '' : quick, ...quickExtra(extra) }, { quiet: true }); voiceNote(extra, r); done(t('amt_baki_saved', { amt: fmt(p), name: quick === true || !quick ? t('quick_baki') : quick }), r.entryId, { kind: 'baki', customerId: r.id, amount: p, note: noteOf() }); return; }
          let lim = null; try { lim = await fl.call('svc.checkLimit', { customerId: c.id, add: p }); } catch (e) { lim = null; }
          const go = async (overOk) => { const r = await call('svc.createSale', { customerId: c.id, amount: p, amountName: t('amount_sale'), note: noteOf(), paid: 0, overLimit: !!overOk }, { quiet: true }); done(t('amt_baki_saved', { amt: fmt(p), name: c.name }), r.id, { kind: 'baki', customerId: c.id, amount: p, note: noteOf() }); };
          if (lim && lim.over > 0) { limitSheet(f, lim, { cash: () => cash(), anyway: () => go(true) }); return; }
          await go(false);
        } catch (e) { toast(e.message, 'bad'); }
      };
      const cur = getCur();
      if (cur) { save(cur); return; }
      whoPicker(f, { baki: true, amount: p, onPick: (c) => save(c), onQuick: (tag, extra) => save(null, tag || true, extra), onNew: (c) => save(c) });
    };
    show();
    return { cash, baki, total: () => exprTotal(ex) };
  }
  /** "টুং" + a short vibration after every successful save (More › দেখতে সুবিধা can turn it off). */
  let tungUrl = null;
  function saveFeedback() {
    if (S.app.local.saveSound === false) return;
    try { if (navigator.vibrate) navigator.vibrate(50); } catch (e) { /* no vibrator */ }
    (async () => {
      try {
        if (!tungUrl && window.FLAssets && FLAssets.has('sounds/tung')) tungUrl = await FLAssets.blobUrl('sounds/tung.wav', 'audio/wav');
        if (tungUrl) { const a = new Audio(tungUrl); a.volume = 0.8; await a.play(); window.__flTung = (window.__flTung || 0) + 1; }
      } catch (e) { /* sound off on this phone */ }
    })();
  }
  // ---------- b069 Phase 4: the nameless baki's area and voice note ----------
  const areaList = () => String(((S.settings || {}).counter || {}).areas || '').split('|').map((x) => x.trim()).filter(Boolean);
  async function addArea(v) {
    const list = areaList(); if (list.includes(v)) return;
    try { S.settings = await fl.call('svc.saveSettings', { key: 'counter', value: { areas: list.concat(v).join('|').slice(0, 1000) } }); } catch (e) { /* kept for this baki only */ }
  }
  /** A kept voice note (data: URL) as something the page may play: media-src allows blob: only. */
  const voiceUrl = (dataUrl) => { try { const [h, b64] = String(dataUrl).split(','); const type = (h.match(/^data:([^;,]+)/) || [])[1] || 'audio/webm'; const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return URL.createObjectURL(new Blob([u8], { type })); } catch (e) { return ''; } };
  const playVoice = (dataUrl, prev) => { vpStop(); if (prev) { try { prev.pause(); if (prev.__url) URL.revokeObjectURL(prev.__url); } catch (e) { /* */ } } const u = voiceUrl(dataUrl); if (!u) return null; const a = new Audio(u); a.__url = u; a.onended = () => URL.revokeObjectURL(u); a.play().catch(() => {}); window.__flVoicePlayed = (window.__flVoicePlayed || 0) + 1; return a; };
  const VOICE_MAX = 190000; // b070: the voice column holds 200,000 characters; anything longer is left out
  const quickExtra = (x) => {
    if (!x) return {};
    let voice = x.voice || null;
    if (voice && voice.length > VOICE_MAX) { voice = null; x.voiceDropped = true; }
    return { area: x.area || '', voice, voiceMs: voice ? x.voiceMs || 0 : 0 };
  };
  const voiceNote = (x, r) => { if ((x && x.voiceDropped) || (r && r.voiceDropped)) setTimeout(() => toast(t('wq_voice_big'), 'bad'), 50); };
  const mmss = (ms) => { const sec = Math.round((ms || 0) / 1000); return locDigits(Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')); };
  /** Can this phone record here? (no MediaRecorder / mic refused → no mic button) */
  async function micUsable() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) return false;
    try { if (navigator.permissions && navigator.permissions.query) { const st = await navigator.permissions.query({ name: 'microphone' }); if (st.state === 'denied') return false; if (st.state === 'granted') { try { localStorage.removeItem('fl.micDenied'); } catch (e) { /* */ } } } } catch (e) { /* no permissions API */ }
    try { return localStorage.getItem('fl.micDenied') !== '1'; } catch (e) { return true; }
  }
  /** Hold the mic to record (up to 10 s), release to keep; play / ✕ in the strip above. → { take() } */
  function quickVoiceRecorder(w) {
    const btn = w.querySelector('#whoRec'), strip = w.querySelector('#whoVoice'), tEl = w.querySelector('#wvT');
    let rec = null, stream = null, chunks = [], t0 = 0, tick = null, stopT = null, voice = null, ms = 0, audio = null;
    let pressed = false, starting = false, stopAsked = false; // b070: the finger, and a start still on its way
    micUsable().then((ok) => { if (ok && btn) btn.classList.remove('hidden'); });
    const show = (txt, live) => { strip.classList.remove('hidden'); strip.classList.toggle('live', !!live); tEl.textContent = txt; };
    const stopAll = () => { clearInterval(tick); clearTimeout(stopT); if (stream) stream.getTracks().forEach((x) => x.stop()); stream = null; };
    const start = async (e) => {
      if (e) e.preventDefault();
      pressed = true; stopAsked = false;
      if (rec || starting) return;
      starting = true;
      let st = null;
      try {
        st = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      } catch (err) {
        starting = false;
        if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) { try { localStorage.setItem('fl.micDenied', '1'); } catch (x) { /* */ } btn.classList.add('hidden'); toast(t('wq_mic_denied')); }
        return;
      }
      starting = false;
      // the finger was lifted during the permission prompt or while the mic was opening: record nothing
      if (!pressed) { st.getTracks().forEach((x) => x.stop()); window.__flVoiceSkipped = (window.__flVoiceSkipped || 0) + 1; return; }
      stream = st;
      const type = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || '';
      try { rec = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 16000 } : { audioBitsPerSecond: 16000 }); } catch (x) { rec = new MediaRecorder(stream); }
      chunks = []; t0 = Date.now(); btn.classList.add('rec');
      rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
      rec.onstop = () => {
        const dur = Date.now() - t0; btn.classList.remove('rec'); stopAll();
        const r0 = rec; rec = null;
        if (dur < 500 || !chunks.length) { if (!voice) strip.classList.add('hidden'); else show(t('wq_voice_kept', { t: mmss(ms) })); return; }
        const blob = new Blob(chunks, { type: (r0 && r0.mimeType) || type || 'audio/webm' });
        const fr = new FileReader(); fr.onload = () => { voice = String(fr.result); ms = Math.min(10000, dur); show(t('wq_voice_kept', { t: mmss(ms) })); window.__flVoice = { ms, size: blob.size, type: blob.type }; }; fr.readAsDataURL(blob);
      };
      rec.start(250);
      if (stopAsked || !pressed) { stop(); return; } // (asked to stop while it was starting: stop now)
      show(t('wq_recording', { t: mmss(0) }), true);
      tick = setInterval(() => show(t('wq_recording', { t: mmss(Date.now() - t0) }), true), 250);
      stopT = setTimeout(stop, 10000); // 10 seconds at most
    };
    const stop = () => { if (rec && rec.state !== 'inactive') { try { rec.stop(); } catch (x) { /* */ } } };
    const release = () => { pressed = false; if (starting) stopAsked = true; stop(); };
    if (btn) {
      btn.addEventListener('pointerdown', start); btn.addEventListener('pointerup', release); btn.addEventListener('pointerleave', release); btn.addEventListener('pointercancel', release);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
      btn.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !rec) start(e); });
      btn.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') release(); });
    }
    w.querySelector('#wvPlay').onclick = () => { if (!voice) return; audio = playVoice(voice, audio); };
    w.querySelector('#wvDel').onclick = () => { if (audio) audio.pause(); voice = null; ms = 0; strip.classList.add('hidden'); window.__flVoice = null; };
    return { take: () => { pressed = false; stopAsked = true; stop(); stopAll(); return voice ? { voice, voiceMs: ms } : {}; } };
  }

  // ---------- b069 Phase 2: after a baki or a payment — show it (and say it) to the customer ----------
  const confirmOn = () => S.app.local.confirmAfterSave !== false;
  const speakOn = () => S.app.local.speakAloud !== false;
  /**
   * Reading amounts aloud without a Bangla voice on the phone: short recorded clips (offline/audio/bn → the
   * app's audio/bn/) played one after another with Web Audio. 0–99, শো, হাজার, লাখ and the words of the two
   * sentences. With clips missing: the phone's own Bangla voice if one is installed, else nothing.
   */
  const FLSay = (() => {
    let ctx = null, playing = null; const bufs = new Map();
    const pack = () => (window.FL_ASSETS && window.FL_ASSETS.voiceBn) || null;
    const num = (n) => { // whole taka → clip names: ৪,৩২,১৫৭ → 4 lakh 32 hajar 1 sho 57
      n = Math.max(0, Math.round(n)); if (n >= 1e7) return null;
      const o = [], lakh = Math.floor(n / 1e5); n %= 1e5; const haj = Math.floor(n / 1000); n %= 1000; const sho = Math.floor(n / 100); n %= 100;
      if (lakh) o.push(String(lakh), 'lakh'); if (haj) o.push(String(haj), 'hajar'); if (sho) o.push(String(sho), 'sho'); if (n || !o.length) o.push(String(n));
      return o;
    };
    const tokens = (kind, a, b) => { const x = num(a), y = num(b); if (!x || !y) return null; return kind === 'baki' ? ['aj', ...x, 'taka', 'baki', '|', 'mot', ...y, 'taka'] : [...x, 'taka', 'pelam', '|', 'baki', 'thaklo', ...y, 'taka']; };
    const haveClips = (tk) => { const p = pack(); return !!(p && Array.isArray(p.clips) && tk && tk.every((k) => k === '|' || p.clips.includes(k))); };
    const buf = (k) => { const p = pack(); if (!bufs.has(k)) bufs.set(k, FLAssets.bytes(`audio/bn/${k}.${(p.exts && p.exts[k]) || p.ext}`).then((by) => new Promise((ok, no) => ctx.decodeAudioData(by instanceof ArrayBuffer ? by.slice(0) : by.buffer.slice(by.byteOffset, by.byteOffset + by.byteLength), ok, no))).catch((e) => { bufs.delete(k); throw e; })); return bufs.get(k); };
    const bnVoice = () => { try { return (window.speechSynthesis && speechSynthesis.getVoices().find((v) => /^bn/i.test(v.lang))) || null; } catch (e) { return null; } };
    const enVoice = () => { try { return (window.speechSynthesis && speechSynthesis.getVoices().find((v) => /^en/i.test(v.lang))) || null; } catch (e) { return null; } };
    function stop() {
      if (playing) { try { playing.forEach((n) => n.stop()); } catch (e) { /* ended */ } playing = null; }
      try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) { /* none */ }
    }
    /** → Promise of { mode: 'clips' | 'voice' | 'none' }; resolves when the speaking ends. */
    async function say({ kind, amt, rest, text, lang }) {
      stop();
      const tk = lang === 'bn' ? tokens(kind, amt, rest) : null;
      window.__flSay = { kind, tokens: tk, mode: 'none', text };
      if (tk && haveClips(tk)) {
        try {
          ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
          if (ctx.state === 'suspended') await ctx.resume();
          const list = await Promise.all(tk.map((k) => (k === '|' ? null : buf(k))));
          let at = ctx.currentTime + 0.05; const nodes = [];
          list.forEach((b) => { if (!b) { at += 0.28; return; } const n = ctx.createBufferSource(); n.buffer = b; n.connect(ctx.destination); n.start(at); nodes.push(n); at += b.duration + 0.03; });
          playing = nodes; window.__flSay.mode = 'clips'; window.__flSay.played = tk.filter((k) => k !== '|');
          await new Promise((ok) => setTimeout(ok, Math.max(0, (at - ctx.currentTime) * 1000)));
          if (playing === nodes) playing = null;
          return { mode: 'clips' };
        } catch (e) { /* fall through to a voice */ }
      }
      const v = lang === 'bn' ? bnVoice() : enVoice();
      if (v && window.SpeechSynthesisUtterance) {
        return new Promise((ok) => {
          try {
            const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.rate = 0.95;
            u.onend = u.onerror = () => ok({ mode: 'voice' });
            window.__flSay.mode = 'voice'; speechSynthesis.cancel(); speechSynthesis.speak(u);
            setTimeout(() => ok({ mode: 'voice' }), 12000);
          } catch (e) { ok({ mode: 'none' }); }
        });
      }
      return { mode: 'none' };
    }
    return { say, stop, tokens, num, canSpeak: (lang, kind) => (lang === 'bn' ? haveClips(tokens(kind || 'pay', 1, 1)) || !!bnVoice() : !!enVoice()) };
  })();
  window.__flSayer = FLSay;

  /**
   * The full-screen "show the phone to the customer" card after a baki or a payment.
   * o = { kind: 'baki' | 'pay', customerId, amount, entryId, note, method, undo, print }
   */
  async function savedConfirm(o) {
    let d = null; try { d = await fl.call('svc.getCustomer', { id: o.customerId }); } catch (e) { d = null; }
    if (!d || !d.customer) return false;
    const c = d.customer, bn = (S.lang || I18N.getLang()) === 'bn';
    const name = c.name || (c.notes || '').trim() || t('quick_baki');
    const newDue = d.due, oldDue = o.kind === 'baki' ? newDue - o.amount : newDue + o.amount;
    const taka = (p) => Math.round(Math.max(0, p) / 100);
    const text = o.kind === 'baki' ? t('say_baki', { name, amt: locDigits(taka(o.amount)), total: locDigits(taka(newDue)) }) : t('say_pay', { amt: locDigits(taka(o.amount)), rest: locDigits(taka(newDue)) });
    let extra = '';
    if (o.kind === 'pay' && d.promise && d.promise.at) extra = t('sc_promise', { date: fmtDay(d.promise.at) });
    if (o.kind === 'baki') { try { const l = await fl.call('svc.checkLimit', { customerId: c.id, add: 0 }); if (l && l.limit > 0) extra = t('sc_limit', { limit: fmt(l.limit), left: fmt(Math.max(0, l.limit - l.owes)) }); } catch (e) { /* no limit check */ } }
    let ph = (S.photos.get(c.id) || {}).photo || '';
    if (!ph && !c.quick) { try { const r = await fl.call('svc.photos', { ids: [c.id] }); const v = r && r[c.id]; if (v) { S.photos.set(c.id, v); ph = v.photo || ''; } } catch (e) { /* no photo */ } }
    const av = ph ? `<img class="sc-av" src="${esc(ph)}" alt="">` : c.quick && !c.name ? '<span class="sc-av letter anon">?</span>' : `<span class="sc-av letter" style="background:${avColor(c.id)}">${esc(initials(name))}</span>`;
    const sub = o.kind === 'baki' ? (o.note || '') : methodName(o.method);
    const wa = c.phone ? waLink(c.phone, text) : '';
    const old = $('#savedDlg'); if (old) { try { old.close(); } catch (e) { /* closed */ } old.remove(); }
    const dg = document.createElement('dialog'); dg.id = 'savedDlg'; dg.className = 'sc-dlg ' + (o.kind === 'baki' ? 'is-baki' : 'is-pay');
    dg.setAttribute('aria-labelledby', 'scHead');
    dg.innerHTML = `<div class="sc-in">
      <div class="sc-say hidden" id="scSay">${li('<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.500 8.500a5 5 0 0 1 0 7"/><path d="M18.500 5.500a9 9 0 0 1 0 13"/>', 18)}<span>${t('sc_speaking')}</span></div>
      <h2 id="scHead">${t('sc_show_customer')}</h2>
      <div class="sc-card">
        <div class="sc-who">${av}<div class="sc-nm"><b>${esc(name)}</b>${c.page_no ? `<small>${t('page_word')} ${locDigits(c.page_no)}</small>` : ''}</div></div>
        <div class="sc-mid"><small>${t(o.kind === 'baki' ? 'sc_took_baki' : 'sc_gave_today')}</small><div class="sc-amt">${fmt(o.amount)}</div>${sub ? `<small class="sc-sub">${esc(sub)}</small>` : ''}</div>
        <div class="sc-due"><span>${t(o.kind === 'baki' ? 'sc_total_baki' : 'sc_left_baki')}</span><span class="sc-chg"><s>${fmt(Math.max(0, oldDue))}</s> → <b>${fmt(Math.max(0, newDue))}</b></span></div>
        ${extra ? `<div class="sc-warn">${esc(extra)}</div>` : ''}
        <small class="sc-when">${esc(fmtDateTime(Date.now()))}</small>
      </div>
      <div class="sc-text">“${esc(text)}”</div>
      <div class="sc-foot">
        <button type="button" class="sc-ok" id="scOk">${t('sc_ok')}</button>
        <div class="sc-three">
          <button type="button" id="scAgain">${t('sc_again')}</button>
          ${o.kind === 'pay' ? `<button type="button" id="scPrint">${t('print_receipt')}</button>` : `<button type="button" id="scUndo">${t('undo')}</button>`}
          ${wa ? `<a class="sc-wa" id="scWa" href="${esc(wa)}" target="_blank" rel="noopener">${waLogo()}<span>WhatsApp</span></a>` : ''}
        </div>
        <small class="sc-auto" id="scAuto">${t('sc_auto_close')}</small>
      </div></div>`;
    document.body.appendChild(dg);
    let timer = null, closed = false;
    const close = () => { if (closed) return; closed = true; clearTimeout(timer); FLSay.stop(); try { dg.close(); } catch (e) { /* closed */ } dg.remove(); };
    dg.__close = close;
    const speak = async () => {
      if (!speakOn()) return;
      const pill = $('#scSay', dg); pill.classList.remove('hidden');
      try { await FLSay.say({ kind: o.kind, amt: taka(o.amount), rest: taka(newDue), text, lang: bn ? 'bn' : 'en' }); } catch (e) { /* silent */ }
      if (!closed) pill.classList.add('hidden');
    };
    const touched = () => { if (timer) { clearTimeout(timer); timer = null; $('#scAuto', dg).classList.add('off'); } };
    dg.addEventListener('pointerdown', touched, true);
    dg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    $('#scOk', dg).onclick = close;
    $('#scAgain', dg).onclick = () => speak();
    const pb = $('#scPrint', dg); if (pb) pb.onclick = () => { if (o.entryId) printEntry(o.entryId); };
    const ub = $('#scUndo', dg); if (ub) ub.onclick = async () => { close(); if (o.undo) await o.undo(); };
    dg.showModal(); backGuard();
    timer = setTimeout(close, 8000);
    speak();
    return true;
  }
  /** After a baki or payment: the confirmation card (setting on), else today's toast with ফেরত নিন. */
  function afterSave(msg, entryId, conf, undo) {
    saveFeedback();
    if (conf && entryId && confirmOn() && conf.amount > 0) {
      savedConfirm({ ...conf, entryId, undo }).then((ok) => { if (!ok) toastUndo(msg, undo); }).catch(() => toastUndo(msg, undo));
      return;
    }
    if (!entryId) { toast(msg); return; }
    toastUndo(msg, undo);
  }
  /** After an everyday save: "টুং", and the message with ফেরত নিন (Undo) for 5 s — no "are you sure?" first. */
  function savedUndo(msg, entryId, conf) {
    afterSave(msg, entryId, conf, async () => { try { await call('svc.voidEntry', { entryId, reason: t('undo_reason') }, { quiet: true }); toast(t('undone')); await reloadCustomers(); if (S.tab === 'khata') renderKhata(); else updateTodayStrip(); } catch (e) { toast(e.message, 'bad'); } });
  }
  /** A toast with an Undo button (5 s), instead of asking "are you sure?" before everyday saves. */
  function toastUndo(msg, onUndo, ms, host, cls) {
    const el = document.createElement('div');
    el.className = 'toast undo' + (cls ? ' ' + cls : '');
    el.innerHTML = `<span>${esc(msg)}</span><button type="button" class="t-undo">${t('undo')}</button>`;
    // host: a sheet that is open (b070, the day close) — the toast goes inside it, so it sits on top and can be tapped
    let box = $('#toasts');
    if (host) { box = host.querySelector(':scope > .toasts-in'); if (!box) { box = document.createElement('div'); box.className = 'toasts-in'; host.appendChild(box); } }
    box.appendChild(el);
    let used = false;
    el.querySelector('.t-undo').onclick = () => { if (used) return; used = true; el.remove(); onUndo(); };
    setTimeout(() => el.remove(), ms || 5000);
  }
  // ---------- "কার বাকি?" — the ONE screen that asks whose baki (and who is paying) ----------
  /**
   * Drawn over the open sheet (host = its form). Search (Bangla / Banglish / phone, mic), the people as big
   * photos 3 across (just recognised by the camera first, amber ring), a "নাম ছাড়া বাকি" card with an
   * optional tag, then "+ নতুন কাস্টমার" (typed right here, so the bill is kept) and "‹ ফিরে যান".
   * opts: { baki: true, amount } for "কার বাকি?" — or { title, sub, owingOnly, withQuick } for other questions;
   * onPick(c) · onQuick(tag)? · onNew(c)? (the customer just made) · onClose()?
   */
  function whoPicker(host, opts) {
    const old = host.querySelector('.who-wrap'); if (old) old.remove();
    const w = document.createElement('div'); w.className = 'who-wrap';
    const title = opts.baki ? t('who_baki') : opts.title, sub = opts.baki ? t('who_baki_tap') : opts.sub || '';
    w.innerHTML = `<div class="who-sheet" role="dialog" aria-labelledby="whoH">
      <div class="who-head"><div class="who-ht"><h3 id="whoH">${esc(title)}</h3><small>${esc(sub)}</small></div>${opts.amount != null ? `<b class="who-amt">${fmt(opts.amount)}</b>` : ''}</div>
      <div class="who-search"><span class="ws-ic" aria-hidden="true">${li('<circle cx="11" cy="11" r="6.500"/><path d="m20 20-4.200-4.200"/>', 20)}</span><input type="search" id="whoQ" placeholder="${t('who_search_ph2')}" autocomplete="off" inputmode="search"><button type="button" class="micb sm hidden" id="whoMic" aria-label="${t('voice_say_item')}">${MIC}</button></div>
      <div class="who-body" id="whoBody"></div>
      ${opts.onQuick ? `<div class="who-qcard"><div class="wq-h"><span class="wq-av">?</span><b>${t('who_quick')}</b>${opts.amount > 0 ? `<span class="wq-amt">${fmt(opts.amount)}</span>` : ''}</div>
        <div class="wq-voice hidden" id="whoVoice"><button type="button" class="wv-play" id="wvPlay" aria-label="${t('wq_voice_play')}">${li('<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/>', 20)}</button>
          <span class="wv-wave" aria-hidden="true">${[6, 12, 18, 10, 16, 8, 14, 20, 10, 6, 12, 16, 8].map((h, i) => `<i style="height:${h}px;animation-delay:${i * 60}ms"></i>`).join('')}</span>
          <span class="wv-t" id="wvT"></span><button type="button" class="wv-del" id="wvDel" aria-label="${t('wq_voice_del')}">✕</button></div>
        <div class="wq-row"><button type="button" class="wq-mic hidden" id="whoRec" aria-label="${t('wq_rec_hold')}">${MIC}</button><input id="whoTag" autocomplete="off" maxlength="60" placeholder="${t('who_tag_ph')}" enterkeyhint="done"><button type="button" class="wq-go" id="whoQuick">${t('who_write')}</button></div>
        <div class="wq-area"><b>${t('wq_area_q')}</b><div class="wq-chips" id="wqAreas" role="radiogroup" aria-label="${t('wq_area_q')}"></div></div>
        <small class="wq-cap">${t('wq_cap2')}</small></div>` : ''}
      <div class="who-new-box hidden" id="whoNewBox"><b>${t('new_customer')}</b>
        <div class="wn-two"><label class="wn-page"><span>${t('page_no_label')}</span><input id="whoNewPage" inputmode="numeric" autocomplete="off" maxlength="5" enterkeyhint="next"></label><label class="wn-name"><span>${t('name_nick_label')}</span><input id="whoNewName" autocomplete="off" placeholder="${t('name_nickname_ph')}" enterkeyhint="next"></label></div>
        <small class="wn-help">${t('page_help')}</small><div class="err wn-perr" id="whoNewPErr"></div>
        <input id="whoNewPhone" inputmode="tel" autocomplete="off" placeholder="${t('phone_optional')}" enterkeyhint="next">
        <input id="whoNewArea" autocomplete="off" maxlength="40" list="flAreas" placeholder="${t('area_optional')}" enterkeyhint="done"><datalist id="flAreas">${areaList().map((a) => `<option value="${esc(a)}">`).join('')}</datalist>
        <small class="muted">${t('who_new_photo_later')}</small><div class="wn-acts"><button type="button" class="linkish" id="whoNewNo">${t('cancel')}</button><button type="button" class="wq-go" id="whoNewOk">${t(opts.baki ? 'who_new_save_baki' : 'save')}</button></div><div class="err" id="whoNewErr"></div></div>
      <div class="who-foot">${opts.onNew ? `<button type="button" class="who-link" id="whoNew">+ ${t('new_customer')}</button>` : '<span></span>'}<button type="button" class="who-link back" id="whoBack">‹ ${t('go_back')}</button></div></div>`;
    host.appendChild(w);
    const close = () => { w.remove(); };
    const back = () => { close(); if (opts.onClose) opts.onClose(); };
    w.querySelector('#whoBack').onclick = back;
    w.__close = back; // (Android back)
    const now = Date.now();
    const recent = (c) => { const v = S.lastVisit && S.lastVisit.get(c.id); return v && now - v.at < 120000; };
    const people = (S.customers || []).filter((c) => (opts.withQuick || !c.quick) && (!opts.owingOnly || c.due > 0));
    const nameOf = (c) => c.name || [t('quick_baki'), (c.notes || '').trim()].filter(Boolean).join(' · ');
    const card = (c) => {
      const ph = getPhoto(c);
      const pic = ph ? `<img class="who-av" src="${esc(ph)}" alt="">` : c.quick && !c.name ? `<span class="who-av letter anon">?</span>` : `<span class="who-av letter" style="background:${avColor(c.id)}">${esc(initials(c.name))}</span>`;
      return `<button type="button" class="who-card${recent(c) ? ' just' : ''}" data-wid="${esc(c.id)}">${pageBadge(c)}${recent(c) ? `<span class="who-just">${t('who_just_seen')}</span>` : ''}${pic}<span class="who-nm">${esc(nameOf(c))}</span>
        <span class="who-due ${c.due > 0 ? 'owes' : 'clear'}">${c.due > 0 ? (amountsHidden() ? '•••' : fmt(c.due)) : t('no_baki')}</span></button>`;
    };
    const pick = (c) => { close(); opts.onPick(c); };
    // a nameless baki as a card: dashed "?", its tag (or "নাম নেই"), the day, the amount in amber — so two can be told apart
    const qcard = (c) => { const q0 = (S.qinfo || {})[c.id] || {}; const at = I18N.okTs(c.created_at) ? c.created_at : q0.at; const what = quickWhat(q0);
      return `<button type="button" class="who-card qk" data-wid="${esc(c.id)}"><span class="who-av letter anon">?</span><span class="who-nm">${esc((c.notes || '').trim() || t('no_name_yet'))}</span><span class="who-when">${esc([relDays(at), what].filter(Boolean).join(' · '))}</span><span class="who-due qk">${amountsHidden() ? '•••' : fmt(c.due)}</span></button>`; };
    const draw = () => {
      const q = w.querySelector('#whoQ').value.trim();
      let list, head;
      if (opts.owingOnly && opts.withQuick) { // who is paying: people who owe, by amount; then the nameless ones
        const m = (c) => !q || FLTextMatch.matchPerson(q, c.name || c.notes || '', c.phone) || (c.quick && FLTextMatch.matchPerson(q, c.notes || '', ''));
        const named0 = people.filter((c) => !c.quick && m(c)).sort((a, b) => (b.due || 0) - (a.due || 0));
        const named = q && pageQ(q) ? pageFirst(people.filter((c) => !c.quick).sort((a, b) => (b.due || 0) - (a.due || 0)), q, (c) => named0.includes(c)) : named0;
        const quick = people.filter((c) => c.quick && m(c)).sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
        w.querySelector('#whoBody').innerHTML = (named.length ? `<div class="who-h">${t('who_owing')}</div><div class="who-grid">${named.map(card).join('')}</div>` : '')
          + (quick.length ? `<div class="who-h qk">${t('quick_baki')}</div><div class="who-grid">${quick.map(qcard).join('')}</div>` : '')
          || `<div class="empty">${t('no_match')}</div>`;
        $$('[data-wid]', w).forEach((b) => (b.onclick = () => { const c = S.byId.get(b.dataset.wid); if (c) pick(c); }));
        const need = named.filter((c) => c.has_photo !== 0 && !getPhoto(c)).map((c) => c.id);
        if (need.length) fl.call('svc.photos', { ids: need }).then((res) => { for (const [id, v] of Object.entries(res || {})) { S.photos.set(id, v); const b = w.querySelector(`[data-wid="${id}"] .who-av`); if (b && v.photo) b.outerHTML = `<img class="who-av" src="${esc(v.photo)}" alt="">`; } }).catch(() => {});
        return;
      }
      if (q) { list = pageFirst(people, q, (c) => FLTextMatch.matchPerson(q, c.name, c.phone)).slice(0, 30); head = ''; }
      else {
        const just = people.filter(recent).sort((a, b) => (S.lastVisit.get(b.id).at - S.lastVisit.get(a.id).at));
        const often = people.filter((c) => !recent(c)).sort((a, b) => (opts.owingOnly ? (b.due || 0) - (a.due || 0) : 0) || (b.visits || 0) - (a.visits || 0) || (b.last_tx || 0) - (a.last_tx || 0)).slice(0, Math.max(9, 12 - just.length));
        list = just.concat(often); head = `<div class="who-h">${t(opts.owingOnly ? 'who_owing' : 'who_seen_often')}</div>`;
      }
      w.querySelector('#whoBody').innerHTML = list.length ? `${head}<div class="who-grid">${list.map(card).join('')}</div>` : `<div class="empty">${t('no_match')}</div>`;
      $$('[data-wid]', w).forEach((b) => (b.onclick = () => { const c = S.byId.get(b.dataset.wid); if (c) pick(c); }));
      // pictures not loaded yet: fetch, then put them in
      const need = list.filter((c) => c.has_photo !== 0 && !getPhoto(c)).map((c) => c.id);
      if (need.length) fl.call('svc.photos', { ids: need }).then((res) => { for (const [id, v] of Object.entries(res || {})) { S.photos.set(id, v); const b = w.querySelector(`[data-wid="${id}"] .who-av`); if (b && v.photo) b.outerHTML = `<img class="who-av" src="${esc(v.photo)}" alt="">`; } }).catch(() => {});
    };
    w.querySelector('#whoQ').addEventListener('input', draw);
    speechReady().then((ok) => { const m = w.querySelector('#whoMic'); if (!ok || !m) return; m.classList.remove('hidden'); m.onclick = async () => { const said = await listenOnce(); if (said) { w.querySelector('#whoQ').value = said; draw(); } }; });
    const qb = w.querySelector('#whoQuick');
    if (qb) {
      const tag = w.querySelector('#whoTag');
      // b069: a voice note (hold the mic, ≤10 s) and the area — both optional, kept with the nameless baki
      const vq = quickVoiceRecorder(w);
      let area = '';
      const drawAreas = () => {
        const list = areaList(), box = w.querySelector('#wqAreas');
        box.innerHTML = list.map((a) => `<button type="button" class="wq-chip${a === area ? ' on' : ''}" role="radio" aria-checked="${a === area}" data-area="${esc(a)}">${esc(a)}</button>`).join('')
          + `<button type="button" class="wq-chip add" id="wqAdd">${t('wq_area_new')}</button>`;
        $$('[data-area]', box).forEach((b) => (b.onclick = () => { area = area === b.dataset.area ? '' : b.dataset.area; drawAreas(); }));
        box.querySelector('#wqAdd').onclick = () => {
          const ad = box.querySelector('#wqAdd');
          ad.outerHTML = `<span class="wq-newarea"><input id="wqAreaIn" maxlength="30" autocomplete="off" placeholder="${t('wq_area_ph')}" enterkeyhint="done"><button type="button" id="wqAreaOk" aria-label="${t('save')}">✓</button></span>`;
          const inp = box.querySelector('#wqAreaIn'); inp.focus();
          const add = async () => { const v = inp.value.trim().replace(/\|/g, ' ').slice(0, 30); if (!v) { drawAreas(); return; } await addArea(v); area = v; drawAreas(); };
          box.querySelector('#wqAreaOk').onclick = add;
          inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
        };
      };
      drawAreas();
      qb.onclick = () => { const v = tag.value.trim(); const extra = { area, ...vq.take() }; close(); opts.onQuick(v, extra); };
      tag.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); qb.click(); } });
    }
    // + নতুন কাস্টমার: name (and phone) right here — the photo can be taken later from their page
    const nb = w.querySelector('#whoNew');
    if (nb) {
      const box = w.querySelector('#whoNewBox'), nm = w.querySelector('#whoNewName'), ph = w.querySelector('#whoNewPhone'), er = w.querySelector('#whoNewErr');
      const pg = w.querySelector('#whoNewPage'), per = w.querySelector('#whoNewPErr');
      // the next free page fills in by itself; a page someone already has is named right away
      const pageOk = async () => {
        const v = pg.value.trim(); per.textContent = ''; pg.classList.remove('bad');
        if (!v) return true;
        let r = null; try { r = await fl.call('svc.pageCheck', { pageNo: v }); } catch (e) { r = null; }
        if (r && r.invalid) { per.textContent = t('page_bad'); pg.classList.add('bad'); return false; }
        if (r && !r.free) { per.textContent = t('page_taken_by', { n: locDigits(pageQ(v) || v), name: r.owner.name || t('quick_baki') }); pg.classList.add('bad'); return false; }
        return true;
      };
      pg.addEventListener('input', () => { clearTimeout(pg._t); pg._t = setTimeout(pageOk, 200); });
      nb.onclick = async () => {
        box.classList.remove('hidden'); nb.classList.add('hidden'); w.querySelector('.who-sheet').scrollTop = 1e6; setTimeout(() => nm.focus(), 30);
        if (khCfg().autoPage) { try { const r = await fl.call('svc.freePage', { from: 1 }); if (!pg.value) pg.value = locDigits(r.pageNo); } catch (e) { /* no number: fine */ } } // (b101: খাতার নিয়ম)
      };
      w.querySelector('#whoNewNo').onclick = () => { box.classList.add('hidden'); nb.classList.remove('hidden'); };
      const ok = async () => {
        const name = nm.value.trim(); if (!name) { er.textContent = t('name_required'); nm.focus(); return; }
        if (!(await pageOk())) { pg.focus(); return; }
        try {
          const r = await call('svc.createCustomer', { name, phone: ph.value.trim(), pageNo: pg.value.trim() || null, area: (w.querySelector('#whoNewArea').value || '').trim() }, { quiet: true });
          await reloadCustomers();
          close(); opts.onNew(S.byId.get(r.id) || { id: r.id, name, due: 0 });
        } catch (e) { if (e.code === 'page_taken') { await pageOk(); pg.focus(); } else er.textContent = e.message || String(e); }
      };
      w.querySelector('#whoNewOk').onclick = ok;
      pg.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nm.focus(); } });
      nm.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ph.focus(); } });
      ph.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); w.querySelector('#whoNewArea').focus(); } });
      w.querySelector('#whoNewArea').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } });
    }
    draw();
  }
  function startSell(customer) { saleDialog(customer && customer.id !== CASH_ID ? customer : cashCustomer()); }
  function saleDialog(c, prefill, preset) {
    let cur = c && c.id !== CASH_ID ? c : null; // the chosen customer (null = a cash sale)
    let cash = !cur;                             // current mode; the Cash / Baki toggle flips it
    const catOf = (name) => (S.catalog || []).find((x) => x.name.toLowerCase() === String(name).trim().toLowerCase());
    const byPid = (id) => (id && (S.catalog || []).find((x) => x.id === id)) || null;
    const roundTo = Math.min(50000, Math.max(0, Number((S.settings.counter || {}).roundTo) || 0));
    const roundNet = (net) => (roundTo > 0 ? Math.round(net / roundTo) * roundTo : net);
    const camOk = CAN_CAM_SCAN && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    const qtyText = (q) => locDigits(Number(Number(q).toFixed(3)));

    // ---- the cart: one line per product (the bill). Items come from search, quick picks or the camera ----
    let cart = [], seq = 0;
    const mkLine = (it) => {
      const id = it.productId || it.product_id || '';
      const p = byPid(id) || catOf(it.name || '');
      const price = it.price != null && Number.isFinite(Number(it.price)) ? Number(it.price) : (p && p.price) || 0;
      const l = { k: ++seq, pid: (p && p.id) || id, name: String(it.name || (p && p.name) || '').trim(), qty: Number(it.qty) > 0 ? Number(it.qty) : 1, price, unit: (p && p.unit) || it.unit || '', oneOff: !!it.oneOff, taka: 0 };
      if (Number(it.taka) > 0 && price > 0) { l.taka = Number(it.taka); l.qty = l.taka / price; }
      return l;
    };
    if (prefill && prefill.length) cart = prefill.filter((x) => x && String(x.name || '').trim()).map(mkLine);
    let picks = { top: [], stock: {} };

    const P_CASH = '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.600"/><path d="M6.500 9.500v5M17.500 9.500v5"/>';
    const P_BAKI = '<path d="M5 4h11l3 3v13H5z"/><path d="M8.500 10h7M8.500 14h7M8.500 18h4"/>';
    const editing = !!(preset && preset.editOf);
    openDialog({
      sheet: 'morph', noFocus: true,
      html: `<div class="sell-body sell2">
        <div class="sheet-head"><h2>${t('sell_title')}</h2><span class="sheet-count" id="sellCount">${t('n_items', { n: digits(0) })}</span><button type="button" class="sh-x" data-close aria-label="${t('close')}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
        <div class="sell-modes" role="tablist">${['amt', 'items'].map((m) => `<button type="button" role="tab" data-smode="${m}"><span class="sm-ic" aria-hidden="true">${m === 'amt' ? li('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M11 11h2M14 11h2M8 14h2M11 14h2M14 14h2M8 17h2M11 17h2M14 17h2"/>', 20) : li('<path d="M3 4h2l2.400 11.200a1 1 0 0 0 1 .800h8.800a1 1 0 0 0 1-.800L20 8H6"/><circle cx="9" cy="20" r="1.300"/><circle cx="17" cy="20" r="1.300"/>', 20)}</span><span>${t(m === 'amt' ? 'smode_amt' : 'smode_items')}</span></button>`).join('')}</div>
        ${amountPaneHtml()}
        <div class="sell-stick">
          <div class="sell-top"><div class="sbox"><svg class="sbox-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><input id="scan" placeholder="${t('sell_search2')}" autocomplete="off" autocorrect="off" spellcheck="false" inputmode="search" enterkeyhint="search" aria-label="${t('sell_search2')}"><button type="button" class="sclear hidden" id="scanClear" aria-label="${t('clear')}">${li('<path d="M6 6l12 12M18 6 6 18"/>', 18)}</button><button type="button" class="smic hidden" id="micBtn" aria-label="${t('voice_say_item')}">${MIC}</button></div>${camOk ? `<button type="button" class="camb" id="camBtn" aria-pressed="false" aria-label="${t('sell_cam')}">${ICON.camera}</button>` : ''}</div>
          <div class="s-hint hidden" id="scanHint">${t('sell_type_hint')}</div>
          <div id="sellCam" class="sell-cam hidden"></div>
          <div id="camSug" class="cam-sug hidden"></div>
        </div>
        <div id="voiceBox" class="hidden"></div>
        <div id="pickArea" class="pick-area"></div>
        <div class="cart-wrap" id="cartWrap">
          <div class="sale-cust hidden" id="saleCust"></div>
          <div class="bill-h" id="billH"><b>${t('bill')}</b><span id="billN"></span></div>
          <div id="rows" class="cart"></div>
          <div class="bill-sums">
            <div class="sumrow" id="discRow" style="display:none"><span>${t('discount')}</span><b id="sDisc">${fmt(0)}</b></div>
            <div class="sumrow" id="roundRow" style="display:none"><span>${t('round_off')}</span><b id="sRound">${fmt(0)}</b></div>
            <div class="sumrow" id="dueRow" style="display:none"><span id="sDueL"></span><b id="sDue">${fmt(0)}</b></div>
            <div id="sExtra" class="extra-note hidden"></div>
            <div id="creditWarn" class="credit-warn"></div>
          </div>
          <div class="bill-links" id="billLinks">
            <button type="button" class="blink" data-xp="disc"></button>
            <button type="button" class="blink" data-xp="paid"></button>
            <button type="button" class="blink" data-xp="note"></button>
          </div>
          <div class="xp hidden" data-xpbox="disc"><label>${t('discount')}<input name="discount" inputmode="decimal" placeholder="0" autocomplete="off" enterkeyhint="done"></label><button type="button" class="linkish xp-ok">${t('done_word')}</button></div>
          <div class="xp hidden" data-xpbox="paid"><label>${t('cust_gave')}<input name="paid" inputmode="decimal" placeholder="0" autocomplete="off" enterkeyhint="done"></label>
            <div class="sell-meth"><div class="flab">${t('paid_by')}</div>${methodPick('cash')}</div><button type="button" class="linkish xp-ok">${t('done_word')}</button></div>
          <div class="xp hidden" data-xpbox="note"><label>${t('note')}<input name="note" autocomplete="off" enterkeyhint="done"></label>
            <label class="check"><input type="checkbox" name="print" ${S.app.local.printer.autoPrint ? 'checked' : ''}> ${t('print_receipt')}</label><button type="button" class="linkish xp-ok">${t('done_word')}</button></div>
          <div class="err"></div>
        </div>
      </div>
      <div id="sellBar" class="sell-bar hidden" role="status" aria-live="polite"></div>
      <div class="sell-dock dock2">
        ${editing ? '' : `<div class="d2-hint d2-hint-s" id="sellHint" role="note">${li('<path d="M12 21V5"/><path d="m6.500 10.500 5.500-5.500 5.500 5.500"/>', 16)}<span>${t('sell_hint0_s')}</span></div>`}
        <div class="d2-total"><span>${t('total')}</span><b id="sTotal">${fmt(0)}</b></div>
        ${editing ? `<div class="d2-go one"><button type="submit" class="d2-save" id="sellSave">${t('save')}</button></div>`
          : `<div class="d2-go"><button type="button" class="d2-cash off" id="sellCash" aria-disabled="true">${li(P_CASH, 24)}<span><b>${t('cash')}</b><small>${t('cash_got')}</small></span></button><button type="button" class="d2-baki off" id="sellBaki" aria-disabled="true">${li(P_BAKI, 24)}<span><b>${t('baki')}</b><small>${t('baki_later')}</small></span></button></div>`}
        ${editing ? '' : `<button type="button" class="d2-hold" id="holdBill">${t('hold_keep')}</button>`}
      </div>`,
      onOpen(f) {
        // two ways to sell: 🧮 টাকা (just the amount, like a calculator) and 🛒 পণ্য (item by item).
        // The last one used is remembered; a shop with no products starts in টাকা; a bill being edited is items.
        let mode0 = null; try { mode0 = localStorage.getItem('fl.sellMode'); } catch (e) { /* storage off */ }
        const noProducts = !(S.catalog || []).some((p) => p.active !== 0);
        const setSellMode = (m) => {
          f.classList.toggle('amt-mode', m === 'amt');
          $$('[data-smode]', f).forEach((b) => { b.classList.toggle('on', b.dataset.smode === m); b.setAttribute('aria-selected', String(b.dataset.smode === m)); });
          try { localStorage.setItem('fl.sellMode', m); } catch (e) { /* storage off */ }
          if (f._updateDock) f._updateDock(); // (the total, the hint and পরে করব follow the mode)
        };
        $$('[data-smode]', f).forEach((b) => (b.onclick = () => setSellMode(b.dataset.smode)));
        setSellMode(preset && preset.fromNote ? 'amt' : prefill && prefill.length ? 'items' : mode0 || (noProducts ? 'amt' : 'items'));
        // the body's bottom padding = the footer's real height (hint, buttons, পরে করব), so nothing hides under it
        // b065: measured as the real overlap (scroll area's bottom − footer's top), so a phone's safe area or WebView
        // sizing can't hide the last row; again whenever the footer, the hint or the screen changes size
        { const dk = f.querySelector('.sell-dock'), sb = f.querySelector('.sell-body');
          const setDH = () => {
            if (!f.isConnected) { window.removeEventListener('resize', setDH); return; }
            if (!dk || !dk.offsetHeight) return;
            f.style.setProperty('--dock-h', dk.offsetHeight + 'px');
            if (sb && sb.getClientRects().length) {
              const over = Math.ceil(sb.getBoundingClientRect().bottom - dk.getBoundingClientRect().top);
              const pad = Math.max(dk.offsetHeight, over) + 16;
              sb.style.setProperty('padding-bottom', pad + 'px', 'important'); sb.style.setProperty('scroll-padding-bottom', pad + 'px');
            }
          };
          f._setDH = setDH;
          setDH(); requestAnimationFrame(setDH);
          if (window.ResizeObserver && dk) { const ro = new ResizeObserver(setDH); ro.observe(dk); if (sb) ro.observe(sb); }
          window.addEventListener('resize', setDH); }
        let dockReady = false; // (the calculator reports its first ৳০ before the dock is wired)
        const AP = wireAmountPane(f, () => cur, () => { if (dockReady) updateDock(); }, preset && preset.fromNote ? preset.fromNote : null);
        if (preset && preset.fromNote && preset.fromNote.baki) setTimeout(() => { if (f.isConnected) AP.baki(); }, 350); // (b083: "বাকি হিসেবে লিখুন" — whose baki?)
        const isAmt = () => f.classList.contains('amt-mode');
        const dlgEl = f.closest('dialog');
        const live = () => f.isConnected && dlgEl && dlgEl.open && !dlgEl.classList.contains('closing');
        // a sale opened for one customer (their page, or recognised on Home): a small strip at the top of the
        // bill; বাকি then goes straight onto their khata. × takes them off (বাকি then asks "কার বাকি?").
        const custBox = $('#saleCust');
        const renderCust = () => {
          if (!cur) { custBox.classList.add('hidden'); custBox.innerHTML = ''; return; }
          custBox.classList.remove('hidden');
          custBox.innerHTML = `<div class="sc-strip">${avatar(cur, 'av sm')}<div class="sc-info"><b>${esc(cur.name)}</b>${cur.due > 0 ? `<small class="plus">${t('amount_due')} ${fmt(cur.due)}</small>` : `<small class="ok-t">${t('no_baki')}</small>`}</div>${editing ? '' : `<button type="button" class="sc-x" id="scX" aria-label="${t('remove')}">${li('<path d="M6 6l12 12M18 6 6 18"/>', 18)}</button>`}</div>`;
          const x = $('#scX'); if (x) x.onclick = () => { cur = null; renderCust(); recalc(); };
        };
        renderCust();
        // ---- the dock: মোট, then ক্যাশ / বাকি (one tap each), the same in টাকা and পণ্য ----
        const billTotal = () => { const gross = cart.reduce((s0, l) => s0 + lineTotal(l), 0); const disc = Math.min(gross, M.toPaisa(f.discount.value) || 0); return roundNet(Math.max(0, gross - disc)); };
        function updateDock() {
          if (f._setDH) requestAnimationFrame(f._setDH); // (the hint shows or hides: the padding follows)
          const tot = isAmt() ? AP.total() : billTotal();
          $('#sTotal').textContent = fmt(tot);
          const c1 = $('#sellCash'), b1 = $('#sellBaki');
          for (const b of [c1, b1]) if (b) { b.classList.toggle('off', !(tot > 0)); b.setAttribute('aria-disabled', String(!(tot > 0))); b.disabled = false; }
          const hn = $('#sellHint'); if (hn) hn.classList.toggle('hidden', tot > 0);
          const hb = $('#holdBill'); if (hb) hb.classList.toggle('hidden', isAmt());
        }
        f._updateDock = updateDock;
        // the bill as the service wants it
        const billArgs = () => {
          const its = cart.map((l) => ({ name: l.name, qty: l.qty, price: l.price, productId: l.pid || undefined, oneOff: l.oneOff || undefined, taka: l.taka || undefined }));
          if (!its.length) throw new Error(t('need_item'));
          if (its.some((x) => Number.isNaN(x.qty) || !(x.qty > 0) || Number.isNaN(x.price) || x.price < 0)) throw new Error(t('bad_number'));
          const discount = f.discount.value.trim() === '' ? 0 : M.toPaisa(f.discount.value);
          if (Number.isNaN(discount) || discount < 0) throw new Error(t('bad_number'));
          const paid = f.paid.value.trim() === '' ? null : M.toPaisa(f.paid.value);
          if (paid != null && (Number.isNaN(paid) || paid < 0)) throw new Error(t('bad_number'));
          return { items: its, discount, paid, note: f.note.value, method: f.method ? f.method.value : 'cash', print: !!(f.print && f.print.checked), total: billTotal() };
        };
        const showErr = (e) => { const er = f.querySelector('.err'); if (er) er.textContent = e.message || String(e); toast(e.message || String(e), 'bad'); };
        // after a save: clear the bill (the sheet stays open for the next customer), টুং + ফেরত নিন
        const billDone = (msg, entryId, print, conf) => {
          savedUndo(msg, entryId, conf);
          if (print && entryId) printEntry(entryId);
          cart = []; drawCart(); f.discount.value = ''; f.paid.value = ''; f.note.value = ''; setXp(); scan.value = ''; draw(); afterChange();
          if (!c || c.id === CASH_ID) { cur = null; renderCust(); }
          reloadCustomers().then(() => { if (S.tab === 'khata') renderKhata(); else updateTodayStrip(); }).catch(() => {});
        };
        let busy = false;
        const billNote = (a) => [a.items.map((it) => itemName(it)).filter(Boolean).join(', '), (a.note || '').trim()].filter(Boolean).join(' · ').slice(0, 90);
        const saveCash = async () => {
          if (busy) return;
          let a; try { a = billArgs(); } catch (e) { showErr(e); return; }
          const got = a.paid == null ? a.total : a.paid;
          if (got < a.total) { showErr(new Error(t('cash_short2'))); return; }
          busy = true;
          try {
            const r = await call('svc.createSale', { customerId: cur ? cur.id : CASH_ID, items: a.items, paid: a.total, discount: a.discount, note: a.note, method: a.method }, { quiet: true });
            billDone(got > a.total ? t('cash_saved_change', { amount: fmt(got - a.total) }) : t('amt_cash_saved', { amt: fmt(a.total) }), r.id, a.print);
          } catch (e) { showErr(e); } finally { busy = false; }
        };
        /** বাকি on the bill: to c0 (after the baki-limit warning), or as নাম ছাড়া বাকি with an optional tag. */
        const saveBaki = async (c0, tag, overOk, extra) => {
          if (busy) return;
          let a; try { a = billArgs(); } catch (e) { showErr(e); return; }
          const paid = a.paid || 0;
          if (paid > a.total && !can('payment.create')) { showErr(new Error(t('bad_number'))); return; }
          busy = true;
          try {
            if (!c0) {
              const r = await call('svc.createQuickBaki', { items: a.items, paid, discount: a.discount, note: a.note, method: a.method, tag: tag || '', phone: '', ...quickExtra(extra) }, { quiet: true }); voiceNote(extra, r);
              billDone(t('amt_baki_saved', { amt: fmt(Math.max(0, a.total - paid)), name: tag || t('quick_baki') }), r.entryId, a.print, { kind: 'baki', customerId: r.id, amount: Math.max(0, a.total - paid), note: billNote(a) });
              return;
            }
            if (a.total - paid > 0 && !overOk) {
              let lim = null; try { lim = await fl.call('svc.checkLimit', { customerId: c0.id, add: a.total - paid }); } catch (e) { lim = null; }
              if (lim && lim.over > 0) { busy = false; limitSheet(f, lim, { cash: () => saveCash(), anyway: () => saveBaki(c0, '', true) }); return; }
            }
            const r = await call('svc.createSale', { customerId: c0.id, items: a.items, paid, discount: a.discount, note: a.note, method: a.method, overLimit: !!overOk }, { quiet: true });
            billDone(r.changeOwed > 0 ? t('sale_saved_change', { amount: fmt(r.changeOwed) }) : t('amt_baki_saved', { amt: fmt(r.due), name: c0.name }), r.id, a.print, r.changeOwed > 0 ? null : { kind: 'baki', customerId: c0.id, amount: Math.max(0, a.total - paid), note: billNote(a) });
          } catch (e) { showErr(e); } finally { busy = false; }
        };
        const askWho = () => {
          let tot; try { tot = billArgs(); } catch (e) { showErr(e); return; }
          whoPicker(f, { baki: true, amount: Math.max(0, tot.total - (tot.paid || 0)), onPick: (c0) => saveBaki(c0), onQuick: (tag, extra) => saveBaki(null, tag, false, extra),
            onNew: (c0) => saveBaki(c0) });
        };
        const shakeHint = () => { const hn = $('#sellHint'); if (!hn) return; hn.classList.remove('shake'); void hn.offsetWidth; hn.classList.add('shake'); };
        const nothingYet = (b) => b.classList.contains('off');
        if (!editing) {
          $('#sellCash').onclick = (e) => { if (nothingYet(e.currentTarget)) { shakeHint(); return; } isAmt() ? AP.cash() : saveCash(); };
          $('#sellBaki').onclick = (e) => { if (nothingYet(e.currentTarget)) { shakeHint(); return; } isAmt() ? AP.baki() : cur ? saveBaki(cur) : askWho(); };
          // closing with items on the bill: ask first — throw it away, keep it for later, or go back
          dlg._beforeClose = () => {
            if (!cart.length || !f.isConnected) return true;
            discardAsk();
            return false;
          };
        }
        function discardAsk() {
          const old = f.querySelector('.dc-wrap'); if (old) old.remove();
          const w = document.createElement('div'); w.className = 'dc-wrap';
          w.innerHTML = `<div class="dc-sheet" role="alertdialog" aria-labelledby="dcH"><h3 id="dcH">${t('discard_title')}</h3><p class="muted">${t('discard_sub', { n: digits(cart.length) })}</p>
            <button type="button" class="dc-keep primary big" id="dcKeep">${t('hold_keep')}</button><button type="button" class="dc-drop big outline" id="dcDrop">${t('discard_go')}</button><button type="button" class="linkish" id="dcBack">${t('go_back_bill')}</button></div>`;
          f.appendChild(w);
          $('#dcBack').onclick = () => w.remove();
          $('#dcDrop').onclick = () => { w.remove(); cart = []; closeDialog(true); };
          $('#dcKeep').onclick = () => { w.remove(); const hb = $('#holdBill'); if (hb) hb.click(); };
          w.__close = () => w.remove();
        }
        // ---- + ছাড় · + কাস্টমার যা দিলেন · + নোট: small links that open a field only when tapped ----
        const setXp = (open) => {
          const disc = M.toPaisa(f.discount.value) || 0, paidV = f.paid.value.trim() ? M.toPaisa(f.paid.value) || 0 : 0, nt = f.note.value.trim();
          const lab = { disc: disc ? `${t('discount')} ${fmt(disc)} ✎` : '+ ' + t('discount'), paid: paidV ? `${t('cust_gave_set', { amt: fmt(paidV) })} ✎` : '+ ' + t('cust_gave'), note: nt ? `${t('note')}: ${nt.length > 14 ? nt.slice(0, 14) + '…' : nt} ✎` : '+ ' + t('note') };
          $$('[data-xp]', f).forEach((b) => { b.textContent = lab[b.dataset.xp]; b.classList.toggle('set', !!({ disc, paid: paidV, note: nt })[b.dataset.xp]); b.classList.toggle('hidden', b.dataset.xp === open); });
          $$('[data-xpbox]', f).forEach((x) => x.classList.toggle('hidden', x.dataset.xpbox !== open));
        };
        $$('[data-xp]', f).forEach((b) => (b.onclick = () => { setXp(b.dataset.xp); const inp = f.querySelector(`[data-xpbox="${b.dataset.xp}"] input`); if (inp) setTimeout(() => inp.focus(), 30); }));
        $$('.xp-ok', f).forEach((b) => (b.onclick = () => setXp()));
        $$('[data-xpbox] input', f).forEach((inp) => inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); setXp(); } }));
        setXp();
        // ---- the bar above the dock: "✓ Added … · Undo" and "Removed … · Undo" ----
        const bar = $('#sellBar');
        let barTimer = null;
        const hideBar = () => { clearTimeout(barTimer); bar.classList.add('hidden'); bar.innerHTML = ''; };
        const showBar = (html, kind, onUndo, ms = 2500) => {
          clearTimeout(barTimer);
          // with the camera on, the bar sits at the foot of the viewfinder, where the dokani is looking
          const host = cam && camBox.querySelector('video') ? camBox : f;
          if (bar.parentNode !== host) host.appendChild(bar);
          bar.className = 'sell-bar ' + kind;
          bar.innerHTML = `<span class="sb-msg">${html}</span>${onUndo ? `<button type="button" class="sb-undo">${t('undo')}</button>` : ''}`;
          if (onUndo) bar.querySelector('.sb-undo').onclick = () => { hideBar(); onUndo(); };
          barTimer = setTimeout(hideBar, ms);
        };

        // ---- the cart ----
        const rows = $('#rows');
        const lineTotal = (l) => (l.taka > 0 ? l.taka : M.lineTotal(l.qty, l.price));
        const isLoose = (l) => { const p = byPid(l.pid); return !!(p && p.loose); };
        const looseRow = (l) => {
          if (!isLoose(l)) return '';
          const tk = l.taka > 0;
          return `<div class="ci-loose"><div class="seg sm lmode" role="tablist"><button type="button" data-lm="qty" class="${tk ? '' : 'on'}">${esc(l.unit ? unitText(l.unit) : t('by_qty'))}</button><button type="button" data-lm="taka" class="${tk ? 'on' : ''}" ${l.price > 0 ? '' : 'disabled'}>${t('by_taka2')}</button></div>
            ${tk ? `<div class="lt-row"><span class="prwrap"><span class="cur">৳</span><input class="ci-taka" inputmode="decimal" enterkeyhint="done" value="${esc(locDigits(M.toInputString(l.taka)))}" aria-label="${t('by_taka')}"></span><span class="lt-eq">= ${esc(looseQtyText(l.qty, l.unit))}</span></div>
            <div class="lt-chips">${[1000, 2000, 5000, 10000].map((v) => `<button type="button" data-tk="${v}" class="${l.taka === v ? 'on' : ''}">${fmt(v)}</button>`).join('')}</div>` : ''}</div>`;
        };
        // "৳১৩ প্রতিটি" for pieces, "৳৭৮/কেজি" for anything sold by a unit
        const eachText = (l) => (l.unit && !/^(pcs?|pieces?|পিস)$/i.test(String(l.unit).trim()) ? esc(fmt(l.price) + ' / ' + unitText(l.unit)) : esc(t('each_price', { price: fmt(l.price) })));
        const inCart = (pid) => cart.reduce((s, l) => s + (l.pid === pid ? l.qty : 0), 0);
        const rowHtml = (l) => {
          const p = byPid(l.pid);
          return `<div class="ci${l.taka > 0 ? ' taka' : ''}" data-k="${l.k}"><div class="ci-in">
            <span class="ci-th">${prodPic(p, l.name, 'qs th40')}</span>
            <div class="ci-mid"><b class="ci-nm">${esc(l.name)}</b><button type="button" class="ci-each${l.oneOff ? ' changed' : ''}">${eachText(l)}</button></div>
            <span class="ci-step"><button type="button" class="stp minus" aria-label="−">−</button><button type="button" class="ci-qty" aria-label="${t('qty')}">${qtyText(l.qty)}</button><button type="button" class="stp plus" aria-label="+">+</button></span>
            <b class="ci-lt">${fmt(lineTotal(l))}</b></div>${looseRow(l)}</div>`;
        };
        const drawCart = () => { rows.innerHTML = cart.map(rowHtml).join(''); loadProdPhotos(rows); };
        const rowEl = (k) => rows.querySelector(`.ci[data-k="${k}"]`);
        const redrawRow = (l) => { const r = rowEl(l.k); if (!r) return drawCart(); const tmp = document.createElement('div'); tmp.innerHTML = rowHtml(l); r.replaceWith(tmp.firstElementChild); loadProdPhotos(rowEl(l.k)); };
        const setTaka = (l, v, redraw) => { l.taka = Math.max(0, Math.round(v) || 0); l.qty = l.price > 0 && l.taka > 0 ? l.taka / l.price : l.qty; if (l.taka > 0) looseMem(l.pid, 'taka', l.taka); if (redraw) redrawRow(l); else { const r = rowEl(l.k); if (r) { r.querySelector('.ci-lt').textContent = fmt(lineTotal(l)); const eq = r.querySelector('.lt-eq'); if (eq) eq.textContent = '= ' + looseQtyText(l.qty, l.unit); r.querySelectorAll('[data-tk]').forEach((b) => b.classList.toggle('on', Number(b.dataset.tk) === l.taka)); } } afterChange(); };
        const refreshRow = (l) => { const r = rowEl(l.k); if (!r) return drawCart(); r.querySelector('.ci-qty').textContent = qtyText(l.qty); r.querySelector('.ci-lt').textContent = fmt(lineTotal(l)); const e = r.querySelector('.ci-each'); e.innerHTML = eachText(l); e.classList.toggle('changed', l.oneOff); };
        const flash = (l, scroll = true) => {
          const r = rowEl(l.k); if (!r) return;
          r.classList.remove('hl'); void r.offsetWidth; r.classList.add('hl');
          setTimeout(() => r.classList.remove('hl'), 1000);
          // bring it into view inside the cart, which scrolls on its own (search, picks and the camera stay put)
          // bring it into view above the dock (the whole sheet body scrolls)
          if (scroll) { const body = f.querySelector('.sell-body'), dock = f.querySelector('.sell-dock'); const rr = r.getBoundingClientRect(), br = body.getBoundingClientRect();
            const bottom = Math.min(br.bottom, dock ? dock.getBoundingClientRect().top : br.bottom);
            if (rr.bottom > bottom - 6) body.scrollTo({ top: body.scrollTop + rr.bottom - bottom + 12, behavior: 'smooth' });
            else if (rr.top < br.top) body.scrollTo({ top: body.scrollTop - (br.top - rr.top) - 8, behavior: 'smooth' }); }
        };
        const afterChange = () => { recalc(); badges(); };
        /** Add a product (+1, or +qty). Returns the line, so the camera can undo just this add. */
        const addProduct = (p, qty = 1, taka = 0) => {
          // a loose product sold by taka last time starts in taka mode, with the amount used last
          const mem = p.loose ? looseMem(p.id) : null;
          if (!taka && mem && mem.mode === 'taka' && p.price > 0 && qty === 1) taka = mem.taka || 2000;
          const tl = taka ? cart.find((x) => x.pid === p.id && x.taka > 0 && !x.oneOff) : null;
          if (tl) { setTaka(tl, tl.taka + taka, true); flash(tl); return tl; }
          let l = taka ? null : cart.find((x) => x.pid === p.id && !x.oneOff && !x.taka) || cart.find((x) => x.pid === p.id && !x.taka);
          if (l) { l.qty = Number((l.qty + qty).toFixed(3)); refreshRow(l); }
          else { l = mkLine({ productId: p.id, name: p.name, price: p.price, qty, taka }); cart.push(l); rows.insertAdjacentHTML('beforeend', rowHtml(l)); loadProdPhotos(rowEl(l.k)); }
          afterChange(); flash(l);
          return l;
        };
        const addFree = (name, price) => { const l = mkLine({ name, price, qty: 1 }); cart.push(l); rows.insertAdjacentHTML('beforeend', rowHtml(l)); afterChange(); flash(l); return l; };
        const removeLine = (l, withUndo = true) => {
          const i = cart.indexOf(l); if (i < 0) return;
          cart.splice(i, 1);
          const r = rowEl(l.k); if (r) r.remove();
          afterChange();
          if (withUndo) showBar(esc(t('item_removed', { name: l.name })), 'gray', () => { cart.splice(Math.min(i, cart.length), 0, l); drawCart(); afterChange(); flash(l); }, 3500);
        };
        const undoAdd = (l, qty) => { if (!cart.includes(l)) return; if (l.qty - qty <= 0.0005) removeLine(l, false); else { l.qty = Number((l.qty - qty).toFixed(3)); refreshRow(l); afterChange(); } };
        const lineOf = (el) => { const r = el.closest('.ci'); return r ? cart.find((x) => String(x.k) === r.dataset.k) : null; };
        // −/+ (− at 1 takes the line off, with Undo); tap the quantity or the price to type it
        rows.addEventListener('click', (e) => {
          const l = lineOf(e.target); if (!l || Date.now() - swipedAt < 400) return;
          const lm = e.target.closest('[data-lm]'), tk = e.target.closest('[data-tk]');
          if (lm) { if (lm.dataset.lm === 'taka' && !l.taka && l.price > 0) { const m0 = looseMem(l.pid); setTaka(l, (m0 && m0.taka) || 2000, true); } else if (lm.dataset.lm === 'qty' && l.taka) { l.taka = 0; l.qty = 1; looseMem(l.pid, 'qty'); redrawRow(l); afterChange(); } return; }
          if (tk) { setTaka(l, Number(tk.dataset.tk)); return; }
          if (e.target.closest('.plus')) { l.qty = Number((l.qty + 1).toFixed(3)); refreshRow(l); afterChange(); flash(l, false); }
          else if (e.target.closest('.minus')) { if (l.qty <= 1) removeLine(l); else { l.qty = Number((l.qty - 1).toFixed(3)); refreshRow(l); afterChange(); } }
          else if (e.target.closest('.ci-qty')) editCell(l, 'qty');
          else if (e.target.closest('.ci-each')) editCell(l, 'price');
        });
        rows.addEventListener('input', (e) => { if (!e.target.classList.contains('ci-taka')) return; const l = lineOf(e.target); if (!l) return; const v = M.toPaisa(e.target.value); if (v > 0) setTaka(l, v); });
        // a small box in place of the number: numeric keypad, Enter / leaving the box keeps it
        const editCell = (l, what) => {
          const r = rowEl(l.k); if (!r || r.querySelector('.ci-edit')) return;
          const host = r.querySelector(what === 'qty' ? '.ci-qty' : '.ci-each');
          const box = document.createElement('input');
          box.className = 'ci-edit ' + what; box.inputMode = 'decimal'; box.autocomplete = 'off'; box.enterKeyHint = 'done';
          box.value = what === 'qty' ? qtyText(l.qty) : locDigits(M.toInputString(l.price));
          box.setAttribute('aria-label', what === 'qty' ? t('qty') : t('price_this_sale'));
          host.replaceWith(box); box.focus(); box.select();
          let done = false;
          const commit = (keep) => {
            if (done) return; done = true;
            if (keep) {
              if (what === 'qty') { const q = M.toQty(box.value); if (q > 0) l.qty = Number(q.toFixed(3)); }
              else { const pr = M.toPaisa(box.value); if (!Number.isNaN(pr) && pr >= 0) { const p = byPid(l.pid); l.price = pr; l.oneOff = !!p && pr !== (p.price || 0); } }
            }
            box.replaceWith(host);
            // sold by taka: the taka stays, the quantity follows the new price (no price: back to a quantity)
            if (l.taka > 0) { if (l.price > 0) l.qty = l.taka / l.price; else { l.taka = 0; l.qty = 1; } redrawRow(l); } else refreshRow(l);
            afterChange();
          };
          box.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(true); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); commit(false); } });
          box.addEventListener('blur', () => commit(true));
        };
        // swipe a line to the left to take it off (with Undo)
        let sw = null, swipedAt = 0;
        rows.addEventListener('pointerdown', (e) => {
          const r = e.target.closest('.ci'); if (!r || e.target.closest('input,.ci-loose') || (e.pointerType === 'mouse' && e.button !== 0)) return;
          sw = { r, x: e.clientX, y: e.clientY, dx: 0, on: false, id: e.pointerId };
        });
        rows.addEventListener('pointermove', (e) => {
          if (!sw || e.pointerId !== sw.id) return;
          const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
          if (!sw.on) { if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { sw = null; return; } if (dx < -12 && Math.abs(dx) > Math.abs(dy) * 1.4) { sw.on = true; sw.r.classList.add('swiping'); try { sw.r.setPointerCapture(e.pointerId); } catch (er) { /* fine */ } } else return; }
          sw.dx = Math.min(0, dx);
          sw.r.querySelector('.ci-in').style.transform = `translateX(${sw.dx}px)`;
        });
        const endSwipe = () => {
          if (!sw) return; const s = sw; sw = null;
          if (!s.on) return;
          const inner = s.r.querySelector('.ci-in'), w = s.r.getBoundingClientRect().width;
          inner.style.transition = 'transform .16s ease-out, opacity .16s ease-out';
          if (s.dx < -Math.min(110, w * 0.3)) { inner.style.transform = `translateX(${-w}px)`; inner.style.opacity = '0'; const l = lineOf(s.r); setTimeout(() => l && removeLine(l), 160); }
          else { inner.style.transform = ''; setTimeout(() => { s.r.classList.remove('swiping'); inner.style.transition = ''; }, 170); }
          swipedAt = Date.now(); // the swipe is not a tap
        };
        rows.addEventListener('pointerup', endSwipe);
        rows.addEventListener('pointercancel', () => { if (sw && sw.on) sw.r.querySelector('.ci-in').style.transform = ''; if (sw) sw.r.classList.remove('swiping'); sw = null; });

        if ($('#holdBill')) $('#holdBill').onclick = () => {
          const its = cart.map((l) => ({ name: l.name, qty: l.qty, price: l.price, productId: l.pid || undefined, taka: l.taka || undefined }));
          if (!its.length) { toast(t('need_item'), 'bad'); return; }
          const held = heldBills();
          const hc = cur ? { id: cur.id, name: cur.name, phone: cur.phone, credit_limit: cur.credit_limit } : cashCustomer();
          held.unshift({ id: 'h' + Date.now(), customer: hc, items: its, discount: M.toPaisa(f.discount.value) || 0, paid: M.toPaisa(f.paid.value) || 0, method: f.method ? f.method.value : '', note: f.note.value, at: Date.now() });
          setHeld(held);
          closeDialog(true);
          toast(t('bill_held'));
        };
        let hadItems = null;
        const recalc = () => {
          const n = cart.length;
          const cnt = $('#sellCount'); if (cnt) cnt.textContent = t(n === 1 ? 'n_items_1' : 'n_items', { n: digits(n) });
          $('#billN').textContent = t(n === 1 ? 'n_items_1' : 'n_items', { n: digits(n) });
          f.classList.toggle('has-items', n > 0);
          const gross = cart.reduce((s0, l) => s0 + lineTotal(l), 0);
          const disc = Math.min(gross, M.toPaisa(f.discount.value) || 0);
          const net = Math.max(0, gross - disc);
          $('#discRow').style.display = disc > 0 ? '' : 'none';
          $('#sDisc').textContent = '−' + fmt(disc);
          const total = roundNet(net);
          $('#roundRow').style.display = total !== net ? '' : 'none';
          $('#sRound').textContent = (total - net > 0 ? '+' : '') + fmt(total - net, false);
          // what the customer gave: change to hand back, or what stays as baki
          const paidV = f.paid.value.trim() ? M.toPaisa(f.paid.value) || 0 : 0;
          const dr = $('#dueRow');
          if (paidV > 0 && total > 0 && paidV !== total) {
            dr.style.display = '';
            $('#sDueL').textContent = t(paidV > total ? 'change_to_give' : 'remaining_baki');
            $('#sDue').textContent = fmt(Math.abs(paidV - total));
            $('#sDue').className = paidV > total ? '' : 'plus';
          } else dr.style.display = 'none';
          const limit = cur ? limitOf(S.byId.get(cur.id) || cur) : 0;
          const curDue = cur ? Math.max(0, ((S.byId.get(cur.id) || cur).due) || 0) : 0;
          const projected = curDue + Math.max(0, total - paidV);
          $('#creditWarn').textContent = limit > 0 && projected > limit ? t('credit_warn', { due: fmt(projected), limit: fmt(limit) }) : '';
          updateDock();
          // the picks: a 3×2 grid on an empty bill, one row of small chips once the bill has items
          if (hadItems !== (n > 0)) { hadItems = n > 0; if (drawReady && !scan.value.trim()) draw(); }
        };
        let drawReady = false;

        // ---- search box, quick picks and results ----
        const scan = $('#scan'), clearBtn = $('#scanClear'), area = $('#pickArea');
        const active = () => (S.catalog || []).filter((p) => p.active !== 0);
        const stockOf = (p) => (Object.prototype.hasOwnProperty.call(picks.stock, p.id) ? Number(picks.stock[p.id]) : null);
        const stockTag = (p) => {
          const s = stockOf(p); if (s == null) return '';
          const low = (p.reorder || 0) > 0 && s * 1000 <= p.reorder;
          return `<span class="stk ${s <= 0 ? 'out' : low ? 'low' : 'ok'}">${t('stock_n', { n: locDigits(Number(s.toFixed(3))) })}</span>`;
        };
        const inCartText = (pid) => { const tk = cart.filter((l) => l.pid === pid && l.taka > 0).reduce((s0, l) => s0 + l.taka, 0), q = cart.filter((l) => l.pid === pid && !l.taka).reduce((s0, l) => s0 + l.qty, 0); return [q ? '×' + qtyText(q) : '', tk ? fmt(tk) : ''].filter(Boolean).join(' + '); };
        const qBadge = (pid) => { const q = inCartText(pid); return `<i class="inq${q ? '' : ' hidden'}">${q}</i>`; };
        const find = (q) => {
          const out = searchProducts(q, 5), ascii = M.bnToAsciiDigits(q);
          if (ascii !== q) for (const p of searchProducts(ascii, 5)) if (!out.includes(p)) out.push(p);
          return out.slice(0, 5);
        };
        const pickList = () => {
          const all = active();
          const top = picks.top.map(byPid).filter((p) => p && p.active !== 0);
          for (const p of all) { if (top.length >= 6) break; if (!top.includes(p)) top.push(p); }
          return top.slice(0, 6);
        };
        let newOpen = false; // the "add as new item" price box is open
        // what the box shows: picks (grid / chips) while it is empty, the results list while it has text.
        // Never left half-drawn: if anything fails, a plain results list is shown instead.
        let lastQ = null;
        const draw = () => {
          lastQ = scan.value;
          try { drawInner(); } catch (e) {
            console.error('[sell search]', e && e.message);
            const q = scan.value.trim(); if (!q) return;
            const list = find(q);
            area.className = 'pick-area results';
            area.innerHTML = list.map((p) => `<div class="rs" data-id="${esc(p.id)}" role="button" tabindex="0"><span class="rs-mid"><span class="rs-nm">${esc(p.name)}</span></span><span class="rs-pr">${fmt(p.price || 0)}</span><button type="button" class="rs-add" aria-label="${t('sell_add')}">+</button></div>`).join('')
              + `<button type="button" class="rs-new" id="rsNew">${esc(t('sell_new_named', { name: q }))}</button>`;
          }
        };
        const drawInner = () => {
          clearBtn.classList.toggle('hidden', !scan.value);
          const mbt = $('#micBtn'); if (mbt && f.classList.contains('has-mic')) mbt.classList.toggle('hidden', !!scan.value);
          if (newOpen && $('#nwBox')) return; // the "new item" box stays until it is saved or cancelled
          newOpen = false;
          const q = scan.value.trim();
          if (camOn && !q) { area.innerHTML = ''; area.className = 'pick-area'; return; }
          $('#scanHint').classList.toggle('hidden', !q);
          if (!q) {
            const list = pickList();
            const priceTxt = (p) => fmt(p.price || 0) + (p.loose && p.unit ? '/' + unitText(p.unit) : '');
            if (cart.length) { // the bill has items: one row of small chips, so the bill gets the room
              area.className = 'pick-area chips';
              area.innerHTML = list.length ? `<div class="qc-lab">${t('sell_add_more')}</div><div class="qc-row">${list.map((p) => `<button type="button" class="qc" data-id="${esc(p.id)}">${prodPic(p, p.name, 'qs qc-img')}<span class="qc-nm">${esc(p.name)}</span>${qBadge(p.id)}</button>`).join('')}</div>` : '';
            } else {
              area.className = 'pick-area picks';
              area.innerHTML = list.length ? `<div class="qp-lab">${t('sell_picks_lab')}</div><div class="qp-grid">${list.map((p) => `<button type="button" class="qp" data-id="${esc(p.id)}">${prodPic(p, p.name, 'qs qp-img')}<span class="qp-nm">${esc(p.name)}</span><span class="qp-pr">${esc(priceTxt(p))}</span>${qBadge(p.id)}</button>`).join('')}</div>`
                : `<div class="qp-hint">${t('sell_pick_hint')}</div>`;
            }
            loadProdPhotos(area);
            return;
          }
          const list = find(q);
          area.className = 'pick-area results';
          const tq = takaQuery(q);
          const takaRows = tq ? find(tq.name).filter((p) => p.loose && p.price > 0).slice(0, 3) : [];
          area.innerHTML = takaRows.map((p) => `<button type="button" class="rs-taka" data-tid="${esc(p.id)}" data-tk="${tq.paisa}">${prodPic(p, p.name, 'qs th40')}<span class="rs-mid"><span class="rs-nm">${esc(t('taka_of', { a: fmt(tq.paisa), name: p.name }))}</span><span class="rs-sub">= ${esc(looseQtyText(tq.paisa / p.price, p.unit))} · ${fmt(p.price)}<small>/${esc(unitText(p.unit))}</small></span></span><span class="rs-add" aria-hidden="true">+</span></button>`).join('') + list.filter((p) => !takaRows.includes(p)).map((p) => { const bn = I18N.getLang() === 'bn', main = bn ? p.name_bn || p.name : p.name, other = bn ? (p.name_en && p.name_en !== main ? p.name_en : '') : pname2(p); return `<div class="rs" data-id="${esc(p.id)}" role="button" tabindex="0">${prodPic(p, p.name, 'qs th40')}<span class="rs-mid"><span class="rs-nm">${markMatch(main, q)}</span><span class="rs-alt">${esc([other, p.unit ? unitText(p.unit) : ''].filter(Boolean).join(' · '))}</span></span><span class="rs-pr">${fmt(p.price || 0)}${stockTag(p)}</span>${qBadge(p.id)}<button type="button" class="rs-add" aria-label="${t('sell_add')}">+</button></div>`; }).join('')
            + `<button type="button" class="rs-new" id="rsNew">${esc(t('sell_new_named', { name: q }))}</button>`;
          loadProdPhotos(area);
        };
        const badges = () => area.querySelectorAll('[data-id]').forEach((b) => { const i = b.querySelector('.inq'); if (!i) return; const q = inCartText(b.dataset.id); i.textContent = q; i.classList.toggle('hidden', !q); });
        const pulse = (el) => { el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); };
        // (a tap must not take the keyboard away from the search box)
        area.addEventListener('pointerdown', (e) => { if (e.target.closest('.rs,.rs-new,.rs-taka') && document.activeElement === scan) e.preventDefault(); });
        area.addEventListener('click', (e) => {
          const tr = e.target.closest('.rs-taka');
          if (tr) { const p = byPid(tr.dataset.tid); if (p) { addProduct(p, 1, Number(tr.dataset.tk)); looseMem(p.id, 'taka', Number(tr.dataset.tk)); scan.value = ''; draw(); } return; }
          const tile = e.target.closest('.qp,.rs,.qc');
          if (tile) { const p = byPid(tile.dataset.id); if (p) { addProduct(p); pulse(tile); } return; }
          if (e.target.closest('#rsNew')) openNew(scan.value.trim());
        });
        area.addEventListener('keydown', (e) => { const r = e.target.closest('.rs'); if (r && e.key === 'Enter') { e.preventDefault(); r.click(); } });
        // "Not in list? Add … as new item": a small price box right here, then into the bill and into Products
        const openNew = (name, code) => {
          if (!name && !code) return;
          newOpen = true;
          area.className = 'pick-area results';
          area.innerHTML = `<div class="nw" id="nwBox" data-code="${esc(code || '')}"><div class="nw-h">${code ? `<b>${t('cam_new_code')}</b><span class="mono">${esc(code)}</span>` : `<b>${esc(name)}</b>`}</div>
            ${code && camOk ? `<button type="button" class="pscan-card sm" id="nwScan"><span class="psc-ic">${ICON.camera}</span><span class="psc-t"><b>${t('scan_it')}</b><small>${t('scan_it_sub')}</small></span></button>` : ''}
            <div class="nw-row">${code ? `<input id="nwName" placeholder="${t('product_name')}" autocomplete="off" enterkeyhint="next" value="${esc(name || '')}">` : ''}<span class="prwrap"><span class="cur">৳</span><input id="nwPrice" inputmode="decimal" placeholder="${t('price')}" autocomplete="off" enterkeyhint="done" aria-label="${t('price')}"></span><button type="button" class="nw-ok" id="nwOk">${t('sell_add')}</button></div>
            <div class="err" id="nwErr"></div><button type="button" class="linkish nw-no" id="nwNo">${t('cancel')}</button></div>`;
          const nm = $('#nwName'), pr = $('#nwPrice'), er = $('#nwErr');
          let extra = {}; // what a scan found besides name + price (photo, unit, category, the camera's views)
          const autoMark = (inp, on) => { const w = inp && inp.closest('.prwrap') ? inp.closest('.prwrap') : inp; if (w) w.classList.toggle('auto', on); };
          [nm, pr].forEach((x) => x && x.addEventListener('input', () => autoMark(x, false)));
          if ($('#nwScan')) $('#nwScan').onclick = async () => {
            const wasCam = !!cam; if (wasCam) stopCam(); // one camera at a time
            const R = await scanProduct({ code });
            if (!live()) return;
            if (R) {
              if (R.choice === 'open' && R.existing) { const ex = byPid(R.existing.id) || R.existing; newOpen = false; addProduct(ex); draw(); }
              else {
                const shown = I18N.getLang() === 'bn' ? R.nameBn || R.nameEn : R.nameEn || R.nameBn;
                if (shown && nm && (!nm.value.trim() || nm.classList.contains('auto'))) { nm.value = shown; autoMark(nm, true); }
                if (R.mrp && (!pr.value.trim() || pr.closest('.prwrap').classList.contains('auto'))) { pr.value = locDigits(M.toInputString(R.mrp)); autoMark(pr, true); }
                extra = { photo: R.photo || undefined, unit: R.size || undefined, category: R.category || undefined, looks: R.looks && R.looks.length ? R.looks : undefined, nameEn: R.nameEn || '', nameBn: R.nameBn || '' };
                (nm && !nm.value.trim() ? nm : pr).focus();
              }
            }
            if (wasCam && live()) startCam();
          };
          const save = async () => {
            const nmv = nm ? nm.value.trim() : name;
            if (!nmv) { er.textContent = t('name_required'); nm && nm.focus(); return; }
            const price = pr.value.trim() ? M.toPaisa(pr.value) : 0;
            if (Number.isNaN(price) || !(price > 0)) { er.textContent = t('qa_need_price'); pr.focus(); return; }
            let p = null;
            if (can('product.manage')) {
              const dn = 'nameEn' in extra ? [extra.nameEn, extra.nameBn, nmv] : [nmv];
              const dc = await dupCheck($('#nwBox'), dn, code || '');
              if (dc.open) { const ex = byPid(dc.open.id) || localizeProducts([{ ...dc.open }])[0]; newOpen = false; addProduct(ex); scan.value = ''; draw(); return; }
              // both names from a scan; the one typed here replaces the name of its own script
              const named = (() => { if (!('nameEn' in extra)) return { name: nmv }; const x = { nameEn: extra.nameEn, nameBn: extra.nameBn }; if (/[\u0980-\u09FF]/.test(nmv)) x.nameBn = nmv; else x.nameEn = nmv; return x; })();
              const { nameEn: _e, nameBn: _b, ...rest } = extra;
              const xid = dc.anyway ? { id: 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) } : {}; // a second product with the same name
              try { const r = await call('svc.saveProduct', code ? { ...named, price, barcode: code, ...rest, ...xid } : { name: nmv, price, ...xid }, { quiet: true });
                if (code) { const nn = named.name ? (/[\u0980-\u09FF]/.test(named.name) ? { nameBn: named.name } : { nameEn: named.name }) : named; fl.call('catalog.share', { barcode: code, ...nn, size: rest.unit, mrp: price, category: rest.category }).catch(() => {}); } S.catalog = await listProductsL(); p = byPid(r && r.id) || catOf(nmv); }
              catch (e2) { er.textContent = e2.message || String(e2); return; }
            }
            if (!live()) return;
            if (p) addProduct(p); else addFree(nmv, price);
            if (cam && p) { cam.last = { pid: p.id, at: Date.now(), seen: Date.now(), gone: false }; cam.unknown = null; showBar(`✓ ${esc(t('cam_added', { name: p.name, price: fmt(p.price || 0) }))}`, 'ok', null); }
            newOpen = false; scan.value = ''; draw();
            if (camOn) { camSugClear(); } else scan.focus();
          };
          $('#nwOk').onclick = save;
          $('#nwNo').onclick = () => { newOpen = false; draw(); if (!camOn) scan.focus(); };
          pr.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
          if (nm) nm.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); pr.focus(); } });
          (nm && !nm.value ? nm : pr).focus();
        };
        // every way a phone keyboard may report text (some only say so at the end of a word, or not at all):
        // input, the end of a composition, key-up, change — and a light check while the box has focus
        const onType = () => { if (scan.value === lastQ) return; newOpen = false; draw(); };
        for (const ev of ['input', 'compositionupdate', 'compositionend', 'keyup', 'change']) scan.addEventListener(ev, () => setTimeout(onType, 0));
        let typeTimer = null;
        scan.addEventListener('focus', () => { clearInterval(typeTimer); typeTimer = setInterval(() => { if (!f.isConnected) { clearInterval(typeTimer); return; } onType(); }, 120); });
        scan.addEventListener('blur', () => { clearInterval(typeTimer); onType(); });
        // 🎤 "দুই কেজি চাল" -> চাল × ২ কেজি: what was understood is shown first; Add puts it on the bill
        speechReady().then((ok) => {
          const mb = $('#micBtn');
          if (!ok || !live() || !mb) return;
          f.classList.add('has-mic'); mb.classList.toggle('hidden', !!scan.value);
          mb.onclick = async () => {
            const said = await listenOnce(); if (!said || !live()) return;
            const v = FLVoice.parse(said) || {};
            const name = v.name || '';
            const ranked = name ? active().map((p) => ({ p, s: TM.score(name, p._keys || (p._keys = TM.keysOf(p.name_en || p.name, p.name_bn))) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s) : [];
            let box = $('#voiceBox');
            if (!box) return;
            if (!ranked.length) { scan.value = name || said; newOpen = false; draw(); toast(t('voice_no_product', { said })); return; }
            const p = ranked[0].p;
            const byTaka = v.amount != null && p.loose;
            let qty = byTaka ? 1 : FLVoice.inUnit(v.qty || 1, v.unit, p.unit);
            box.innerHTML = `<div class="voice-box" role="dialog" aria-live="polite"><small>${t('voice_heard', { said: esc(said) })}</small>
              <div class="vb-row"><b>${esc(pname(p))}</b>${byTaka ? `<span class="vb-x">${fmt(Math.round(v.amount * 100))}</span>` : `<span class="vb-x">×</span><input class="vb-qty" inputmode="decimal" value="${esc(digits(String(Number(qty.toFixed(3)))))}" aria-label="${t('qty')}"><span class="muted">${p.unit ? unitText(p.unit) : ""}</span>`}</div>
              ${ranked.length > 1 ? `<div class="vb-alt">${ranked.slice(1, 4).map((x, i) => `<button type="button" class="chip" data-valt="${i + 1}">${esc(pname(x.p))}</button>`).join('')}</div>` : ''}
              <div class="vb-acts"><button type="button" class="primary" id="vbAdd">${t('voice_add')}</button><button type="button" id="vbAgain">${MIC}<span>${t('voice_again')}</span></button><button type="button" class="ghost" id="vbNo">${t('cancel')}</button></div></div>`;
            box.classList.remove('hidden');
            let pick = p;
            $$('[data-valt]', box).forEach((c) => (c.onclick = () => { pick = ranked[+c.dataset.valt].p; box.querySelector('.vb-row b').textContent = pname(pick); }));
            const close = () => { box.innerHTML = ''; box.classList.add('hidden'); };
            $('#vbNo').onclick = close;
            $('#vbAgain').onclick = () => { close(); mb.click(); };
            $('#vbAdd').onclick = () => {
              const qi = box.querySelector('.vb-qty');
              const q = byTaka ? 1 : M.toQty(qi ? qi.value : '1');
              if (!(q > 0)) { qi.focus(); return; }
              close();
              if (byTaka) addProduct(pick, 1, Math.round(v.amount * 100)); else addProduct(pick, Number(q.toFixed(3)));
            };
          };
        });
        clearBtn.addEventListener('pointerdown', (e) => e.preventDefault());
        clearBtn.onclick = () => { scan.value = ''; newOpen = false; draw(); scan.focus(); };
        // a code from a handheld scanner (types it + Enter), or Enter on a name
        const bare = (x) => String(x || '').replace(/^0+/, '');
        const byCode = (v) => (S.catalog || []).find((x) => x.barcode && (x.barcode === v || (bare(v) && bare(x.barcode) === bare(v))));
        const looksLikeCode = (v) => /^[0-9A-Za-z-]{4,}$/.test(v) && /\d/.test(v);
        scan.addEventListener('keydown', async (e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          const v = M.bnToAsciiDigits(scan.value.trim()); if (!v) return;
          let p = byCode(v) || catOf(v);
          if (!p && /^\d{6,}$/.test(v)) { try { p = await call('svc.findByBarcode', { code: v }, { quiet: true }); } catch (er) { /* not found */ } }
          if (!p && !/^\d{6,}$/.test(v)) p = find(scan.value.trim())[0];
          if (p) { addProduct(p); scan.value = ''; draw(); return; }
          if (looksLikeCode(v) && can('product.manage')) { scan.value = ''; openNew('', v); }
        });

        // ---- the camera, inside the sheet: barcodes and product photos, one after another ----
        const camBox = $('#sellCam'), camSug = $('#camSug'), camBtn = $('#camBtn');
        let camOn = false, cam = null;
        const camHint = (txt, unsure) => { const h = camBox.querySelector('.sc-hint'); if (h) { h.textContent = txt; h.classList.toggle('unsure', !!unsure); } };
        const camSugClear = () => { camSug.classList.add('hidden'); camSug.innerHTML = ''; if (cam) { cam.unsure = null; camHint(t('cam_hint')); } };
        // a chip cut off at the right edge: a fade + "›" says "scroll for more"
        const chipCue = () => { const row = camSug.querySelector('.cs-chips'); if (!row) return; camSug.classList.toggle('more', row.scrollWidth - row.scrollLeft - row.clientWidth > 4); };
        // two or three chips that nearly fit: tighter padding first, so all of them show whole
        const chipFit = () => { const row = camSug.querySelector('.cs-chips'); if (!row) return; camSug.classList.remove('tight'); if (row.children.length <= 3 && row.scrollWidth > row.clientWidth) camSug.classList.add('tight'); chipCue(); };
        const beep = () => {
          try { if (navigator.vibrate) navigator.vibrate(35); } catch (e) { /* no vibration */ }
          try { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const ac = S.beepCtx || (S.beepCtx = new A()); const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 1320; g.gain.setValueAtTime(0.0001, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.06, ac.currentTime + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.09); o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.1); } catch (e) { /* no sound */ }
        };
        /** The camera saw p (by its code or its look): add 1, unless it is the same thing still in view. */
        const camAdd = (p, how) => {
          const now = Date.now(), last = cam.last;
          if (last && last.pid === p.id && (now - last.at < 1500 || !last.gone)) { last.seen = now; return; }
          const l = addProduct(p);
          cam.last = { pid: p.id, at: now, seen: now, gone: false };
          beep(); camSugClear();
          showBar(`✓ ${esc(t('cam_added', { name: p.name, price: fmt(p.price || 0) }))}`, 'ok', () => undoAdd(l, 1));
          if (how === 'look' && cam.look && (p.lk || 0) < 4) fl.call('svc.learnProductLook', { id: p.id, look: cam.look }).catch(() => {});
        };
        const camChips = (list) => {
          if (!list.length) { camSugClear(); return; }
          cam.unsure = list.map((p) => p.id).join(',');
          camSug.classList.remove('hidden');
          camSug.innerHTML = `<div class="cs-chips" role="group" aria-label="${t('cam_not_sure')}">${list.map((p) => `<button type="button" class="cs-chip" data-id="${esc(p.id)}">${prodPic(p, p.name, 'qs')}<span class="cs-nm">${esc(p.name)}</span><b>${fmt(p.price || 0)}</b></button>`).join('')}</div><span class="cs-more" aria-hidden="true">›</span>`;
          camHint(t('cam_not_sure'), true);
          loadProdPhotos(camSug);
          camSug.querySelector('.cs-chips').addEventListener('scroll', chipCue, { passive: true });
          chipFit(); requestAnimationFrame(chipFit);
          camSug.querySelectorAll('.cs-chip').forEach((b) => (b.onclick = () => {
            const p = byPid(b.dataset.id); if (!p || !cam) return;
            const look = cam.look;
            cam.last = null; camAdd(p, 'chip');
            if (look) fl.call('svc.learnProductLook', { id: p.id, look }).catch(() => {});
          }));
        };
        const stopCam = () => {
          if (!cam) return; const c0 = cam; cam = null; camOn = false; f.classList.remove("cam-on");
          c0.stop = true; clearTimeout(c0.timer);
          if (c0.stream) c0.stream.getTracks().forEach((tr) => tr.stop());
          if (bar.parentNode === camBox) { hideBar(); f.appendChild(bar); }
          camBox.classList.add('hidden'); camBox.innerHTML = ''; camSugClear();
          if (camBtn) { camBtn.classList.remove('on'); camBtn.setAttribute('aria-pressed', 'false'); }
          S.scanPause = false; applyCameras();
          if (live()) draw();
        };
        const startCam = async () => {
          if (cam) return;
          camOn = true; $$(".tip1", f).forEach((x) => x.remove()); f.classList.add("cam-on"); // (the camera needs the room; the tip comes back next time)
          const nb = $('#nwBox'); if (!(nb && nb.dataset.code)) newOpen = false; // a new barcode's box (maybe just filled by a scan) stays
          const c0 = cam = { stop: false, last: null, feats: [], look: null, unsure: null, timer: null, stream: null };
          if (document.activeElement === scan) scan.blur();
          camBtn.classList.add('on'); camBtn.setAttribute('aria-pressed', 'true');
          camBox.classList.remove('hidden');
          camBox.innerHTML = `<video playsinline muted poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" disablepictureinpicture></video><div class="sc-frame"></div><div class="sc-busy">${t('see_starting')}</div><div class="sc-hint">${t('cam_hint')}</div><button type="button" class="sc-done">${t('done')}</button>`;
          camBox.querySelector('.sc-done').onclick = stopCam;
          draw();
          S.scanPause = true; applyCameras(); // the Home face camera lets go of the phone camera meanwhile
          const video = camBox.querySelector('video');
          const fake = window.__flProductFrame !== undefined || window.__flSellCode !== undefined; // (tests)
          try {
            if (!fake) {
              c0.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
              if (c0.stop) { c0.stream.getTracks().forEach((tr) => tr.stop()); return; }
              video.srcObject = c0.stream; await video.play();
            }
          } catch (e) { if (cam === c0) { stopCam(); toast(t('scan_no_camera'), 'bad'); } return; }
          if (c0.stop) return;
          // barcodes: the phone's own reader, else ZXing on a picture of the video
          let det = null, reader = null, cv = null, cx = null;
          if ('BarcodeDetector' in window) { try { let fm; try { fm = await window.BarcodeDetector.getSupportedFormats(); } catch (e) { fm = undefined; } det = new window.BarcodeDetector(fm && fm.length ? { formats: fm } : undefined); } catch (e) { det = null; } }
          if (!det && window.ZXing) { const Z = window.ZXing, F = Z.BarcodeFormat, h = new Map(); h.set(Z.DecodeHintType.POSSIBLE_FORMATS, [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.CODE_93, F.ITF, F.CODABAR, F.QR_CODE, F.DATA_MATRIX]); reader = new Z.MultiFormatReader(); reader.setHints(h); cv = document.createElement('canvas'); cx = cv.getContext('2d', { willReadFrequently: true }); }
          // product photos: the shop's own looks (only when some products were shown to the camera)
          let ix = null, m = null;
          if (CAN_SEE() && (S.catalog || []).some((x) => x.lk)) {
            try { await EYE.start(); m = EYE.matcher; ix = m.index((await fl.call('svc.productLooks')).filter((x) => byPid(x.id) && byPid(x.id).active !== 0)); } catch (e) { ix = null; }
          }
          if (c0.stop) return;
          const busy = camBox.querySelector('.sc-busy'); if (busy) busy.remove();
          const readCode = async () => {
            if (window.__flSellCode !== undefined) return window.__flSellCode || '';
            if (!video.videoWidth) return '';
            try {
              if (det) { const r = await det.detect(video); return r && r[0] && r[0].rawValue ? String(r[0].rawValue).trim() : ''; }
              if (reader) { const Z = window.ZXing, k = Math.min(1, 960 / video.videoWidth); cv.width = Math.round(video.videoWidth * k); cv.height = Math.round(video.videoHeight * k); cx.drawImage(video, 0, 0, cv.width, cv.height); const res = reader.decodeWithState(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(cv)))); return res && res.getText() ? String(res.getText()).trim() : ''; }
            } catch (e) { /* nothing readable in this picture */ }
            return '';
          };
          const square = () => { // the part of the picture inside the square, 224 px (what the network looks at)
            const cvs = document.createElement('canvas'); cvs.width = cvs.height = 224;
            const g = cvs.getContext('2d');
            if (window.__flProductFrame) { g.drawImage(window.__flProductFrame, 0, 0, 224, 224); return cvs; }
            if (!video.videoWidth) return null;
            const box = video.getBoundingClientRect(), fr = camBox.querySelector('.sc-frame').getBoundingClientRect();
            const k = Math.max(box.width / video.videoWidth, box.height / video.videoHeight), ox = (box.width - video.videoWidth * k) / 2, oy = (box.height - video.videoHeight * k) / 2;
            g.drawImage(video, (fr.left - box.left - ox) / k, (fr.top - box.top - oy) / k, fr.width / k, fr.height / k, 0, 0, 224, 224);
            return cvs;
          };
          const pendingCode = new Set(); // unknown codes being looked up / asked about
          const tick = async () => {
            if (c0.stop || cam !== c0) return;
            if (!live()) { stopCam(); return; }
            const now = Date.now();
            let seen = null;
            try {
              const raw = await readCode();
              const code = raw ? M.bnToAsciiDigits(raw) : '';
              if (code) {
                let p = byCode(code);
                if (!p && c0.unknown !== code && !pendingCode.has(code)) {
                  pendingCode.add(code);
                  try { p = await call('svc.findByBarcode', { code }, { quiet: true }); } catch (e) { p = null; }
                  pendingCode.delete(code);
                  if (p) { if (!byPid(p.id)) { try { S.catalog = await listProductsL(); } catch (e) { /* keep the old list */ } } p = byPid(p.id) || p; }
                  else if (!c0.stop) { // a code the shop does not know yet: name + price, right here
                    c0.unknown = code; beep(); camSugClear();
                    if (can('product.manage')) { const box = $('#nwBox'); if (!(newOpen && box && box.dataset.code === code)) openNew('', code); } else showBar(esc(t('no_match_scan_staff')), 'gray', null, 2500);
                  }
                }
                if (p) { seen = p.id; camAdd(p, 'code'); } else seen = 'code:' + code;
              } else if (ix && !ix.empty) {
                const fr = square();
                if (fr) {
                  const feat = await EYE.look(fr);
                  if (c0.stop) return;
                  if (c0.feats.length && m.alike(c0.feats[c0.feats.length - 1], feat) < 0.7) c0.feats = []; // something else came into view
                  c0.feats.push(feat); if (c0.feats.length > 3) c0.feats.shift();
                  const avg = PM.average(c0.feats), r = ix.match(avg, 3);
                  const list = (r.list || []).map((x) => byPid(x.id)).filter(Boolean).slice(0, 3);
                  camBox.dataset.decision = r.decision || 'none'; // (tests read this)
                  // on the bill by itself only when it is very clearly that product (stricter than the matcher's
                  // "sure", which was made for a tap to confirm); a likely-but-not-certain match asks instead
                  const d1 = r.list[0] ? r.list[0].d : Infinity, alone = (r.list || []).length === 1;
                  const auto = r.decision === 'sure' && list[0] && (alone ? d1 <= 85 : d1 <= 110 && r.ratio <= 0.55);
                  if (auto && (c0.feats.length >= 2 || EYE.ms > 1500)) { c0.look = m.encode(avg); seen = list[0].id; camAdd(list[0], 'look'); }
                  else if (r.decision !== 'none' && list.length && c0.feats.length >= 3) { c0.look = m.encode(avg); seen = 'maybe'; if (cam && cam.unsure !== list.map((p) => p.id).join(',')) camChips(list); }
                }
              }
            } catch (e) { /* keep watching */ }
            // what was added stays "in view" until the camera sees something else (or nothing) for a moment
            if (c0.last && seen !== c0.last.pid && now - c0.last.seen > 450) c0.last.gone = true;
            if (c0.last && seen === c0.last.pid) c0.last.seen = now;
            c0.timer = setTimeout(tick, 120);
          };
          tick();
        };
        if (camBtn) camBtn.onclick = () => (cam ? stopCam() : startCam());
        // the camera stops as soon as the sheet starts closing, and never outlives it
        if (dlgEl) {
          dlgEl.addEventListener('close', stopCam, { once: true });
          const mo = new MutationObserver(() => { if (!live()) { stopCam(); if (!f.isConnected || !dlgEl.open) mo.disconnect(); } });
          mo.observe(dlgEl, { attributes: true, attributeFilter: ['class', 'open'] });
        }
        // start the picture network now when the shop uses it, so the camera finds things without a wait
        if (camOk && CAN_SEE() && (S.catalog || []).some((x) => x.lk)) EYE.start().catch(() => {});

        // the product list may have changed since it was last read (another phone, a restore): read it again,
        // with the shop's most-sold products and the stock
        Promise.all([listProductsL().catch(() => null), fl.call('svc.sellPicks', { days: 30, limit: 6 }).catch(() => null)]).then(([list, pk]) => {
          if (list) S.catalog = list; if (pk) picks = pk;
          if (f.isConnected && !newOpen) draw();
        });
        f.addEventListener('input', (e) => { if (['discount', 'paid'].includes(e.target.name)) recalc(); });
        if (preset && preset.editOf) { // editing an earlier sale: same customer (or cash), same number
          f.classList.add('editing');
          const hb = $('#holdBill'); if (hb) hb.classList.add('hidden');
          const ttl = document.createElement('div'); ttl.className = 'edit-ban'; ttl.textContent = t('hs_editing', { n: digits(preset.no || '') });
          const top = f.querySelector('.sell-body') || f.firstElementChild; if (top) top.prepend(ttl);
        }
        if (preset) {
          if (preset.discount) f.discount.value = M.toInputString(preset.discount);
          if (preset.method && f.method) { const mb = f.querySelector(`.sell-meth [data-m="${preset.method}"]`); if (mb) mb.click(); }
          if (preset.note) f.note.value = preset.note;
          if (preset.paid != null && !(cash && !preset.paid)) f.paid.value = M.toInputString(preset.paid);
          setXp();
        }
        drawReady = true; dockReady = true; drawCart(); draw(); recalc();
        window.__flSell = { cart: () => cart.map((l) => ({ name: l.name, qty: l.qty, price: l.price, pid: l.pid, oneOff: l.oneOff })), camOn: () => !!cam, chips: (names) => cam && camChips(names.map((n) => (S.catalog || []).find((x) => x.name === n)).filter(Boolean)) }; // (tests)
      },
      async onSubmit(f) {
        if (!(preset && preset.editOf)) return false; // (ক্যাশ / বাকি save by themselves; Enter in a box never sells)
        const its = cart.map((l) => ({ name: l.name, qty: l.qty, price: l.price, productId: l.pid || undefined, oneOff: l.oneOff || undefined, taka: l.taka || undefined }));
        if (!its.length) fail(t('need_item'));
        if (its.some((i) => Number.isNaN(i.qty) || !(i.qty > 0) || Number.isNaN(i.price) || i.price < 0)) fail(t('bad_number'));
        const gross = cart.reduce((a, l) => a + (l.taka > 0 ? l.taka : M.lineTotal(l.qty, l.price)), 0);
        const discount = f.discount.value.trim() === '' ? 0 : M.toPaisa(f.discount.value);
        if (Number.isNaN(discount) || discount < 0) fail(t('bad_number'));
        const total = roundNet(Math.max(0, gross - Math.min(gross, discount)));
        // save the corrected sale in the old one's place (same customer, or cash; same number)
        const pd = cash ? total : f.paid.value.trim() === '' ? 0 : M.toPaisa(f.paid.value);
        if (Number.isNaN(pd) || pd < 0) fail(t('bad_number'));
        const r = await call('svc.editSale', { entryId: preset.editOf, items: its, paid: Math.min(pd, total), discount, note: f.note.value, method: f.method ? f.method.value : '' }, { quiet: true });
        toast(t('hs_edit_saved'));
        if (f.print.checked) printEntry(r.id);
        setTimeout(() => entrySheet(r.id), 0);
      },
    });
  }

  // Add details to a quick baki later — all optional: a name/nickname, a photo (so the camera knows
  // them next time), or link to a saved customer (merges the balance into that customer's khata).
  // ---------- b073: "টাকা পেলাম" — closing one baki entry ----------
  /** The right side of a row holding a baki entry: red "৳৫০ বাকি" + grey "চাপ দিন ›"; paid off: struck "৳৫০" + ✓ আদায় হয়েছে. */
  // ---------- b100: the reminder bell on a baki row (Home's list, History) ----------
  S.remMap = { c: {}, e: {} };
  /** Which reminder a row's bell is about: a named customer's one (as on the khata page) or a nameless baki's own. null: no bell. */
  function rmRowInfo(x) {
    if (!x || !x.bk || !(x.bk.left > 0) || x.voided || x.hidden || x.cash || !can('customer.view')) return null;
    const cid = x.bk.customerId || x.customerId, c = S.byId.get(cid);
    const nameless = c ? !!c.quick : !!x.quick;
    const m = S.remMap || { c: {}, e: {} };
    return { cid, nameless, rem: (nameless ? (m.e || {})[x.id] : (m.c || {})[cid]) || null };
  }
  const rmDay0 = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
  /** "Today" · "Tomorrow" · "Mon" (within 6 days) · "14 Dec" */
  function rmShortDay(at) {
    const n = Math.round((rmDay0(at) - rmDay0(Date.now())) / DAY), d = new Date(at);
    if (n === 0) return t('rm_p_today');
    if (n === 1) return t('rm_p_tomorrow');
    if (Math.abs(n) <= 6) return t('wds_' + d.getDay());
    return `${locDigits(String(d.getDate()))} ${t('mon_s_' + (d.getMonth() + 1)).replace(/\.$/, '')}`;
  }
  /** "9 AM" / "9:30 AM"; Bangla "সকাল ৯টা" / "সকাল ৯:৩০" */
  const rmShortTime = (at) => { const x = fmtTime(at); return (S.lang || I18N.getLang()) === 'bn' ? x.replace(/:০০$/, 'টা') : x.replace(/:00(?= )/, ''); };
  function rmPillText(v) { return !v ? t('rm_p_set') : v.missed ? t('rm_p_missed', { d: rmShortDay(v.at) }) : `${rmShortDay(v.at)} ${rmShortTime(v.at)}`; }
  function rmPill(x) {
    const r = rmRowInfo(x); if (!r) return '';
    const v = r.rem, label = rmPillText(v);
    return `<button type="button" class="rm-pill${v ? (v.missed ? ' miss' : ' set') : ''}" data-rmp="${esc(x.id)}" aria-label="${esc(t('rm_p_aria'))}: ${esc(label)}">${li(KP_BELL, 13)}<span>${esc(label)}</span></button>`;
  }
  const rmRowById = (id) => (S.feed && S.feed.rows && S.feed.rows.get(id)) || ((S.hist && S.hist.rows) || []).find((x) => x.id === id) || (S.rmRow && S.rmRow.id === id ? S.rmRow : null);
  /** The build-99 sheet for this row's baki; when it closes, the list shows the change at once. */
  function rmForRow(x) {
    const r = rmRowInfo(x); if (!r) return;
    const after = (res) => rmListAfter(x.id, res);
    if (r.nameless) { remindSheet(null, { entry: x, after }); return; }
    const c = S.byId.get(r.cid); if (!c) return;
    remindSheet(c, { after });
  }
  async function refreshRemMap() {
    let m; try { m = (await fl.call('svc.remindMap')) || { c: {}, e: {} }; } catch (e) { return; }
    // (missed is time-based, so it is part of the comparison: a reminder that has just passed turns red)
    if (JSON.stringify(m) === JSON.stringify(S.remMap)) return;
    S.remMap = m;
    if ($('#fdList') && S.feed.pages.length) drawFeed();
    if (S.tab === 'history' && $('#hvList') && S.hist.rows && S.hist.rows.length) drawHistory();
    if (S.tab === 'khata' && $('#khList') && S.khDraw) S.khDraw(); // (b101: the reminder under the amount)
  }
  async function rmListAfter(id, res) {
    await refreshRemMap();
    if (!res || !res.at) return;
    S.rmFlash = { id, until: Date.now() + 1500 }; rmApplyFlash();
    setTimeout(() => { $$('.rm-flash').forEach((x) => x.classList.remove('rm-flash')); }, 1520);
    rmToast(t('rm_set_toast', { w: `${fmtDate(res.at, { weekday: 'short', day: 'numeric', month: 'short' })} · ${fmtTime(res.at)}` }));
  }
  /** The row just set flashes for 1.5 s — also when the list is drawn again meanwhile. */
  function rmApplyFlash() {
    const f = S.rmFlash; if (!f || Date.now() > f.until) return;
    const sel = (window.CSS && CSS.escape) ? CSS.escape(f.id) : f.id;
    $$(`#fdList [data-fid="${sel}"], #hvList [data-he="${sel}"]`).forEach((r) => r.classList.add('rm-flash'));
  }
  /** A dark toast with the bell, above the bottom bar, 2.5 s. */
  function rmToast(text) {
    const el = document.createElement('div');
    $$('#toasts .toast:not(.bad)').forEach((x) => x.remove()); // (the sheet's own "মনে করিয়ে দেব" says the same)
    el.className = 'toast rm-toast'; el.setAttribute('role', 'status');
    el.innerHTML = `${li(KP_BELL, 18)}<span>${esc(text)}</span>`;
    $('#toasts').appendChild(el);
    setTimeout(() => el.remove(), 2500);
  }
  /** A notification for a nameless baki: that entry's sheet. */
  async function rmOpenEntry(id) {
    let x = null; try { x = await fl.call('svc.entryRow', { id }); } catch (e) { return; }
    if (!x || !x.bk || !(x.bk.left > 0)) { toast(t('rm_anon_gone')); return; }
    S.rmRow = x;
    if ($('#dlg').open) closeDialog();
    collectFromRow(x, x.id);
  }
  // the bell is its own button: it never opens the row's sheet underneath
  document.addEventListener('click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('[data-rmp]') : null; if (!b) return;
    e.stopPropagation(); e.preventDefault();
    const x = rmRowById(b.dataset.rmp); if (!x) return;
    if ($('#dlg').open) closeDialog();
    rmForRow(x);
  }, true);
  document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.closest && e.target.closest('[data-rmp]')) e.stopPropagation(); }, true);
  /** x (b100): the row — Home's list and History put the reminder bell where "চাপুন ›" was. */
  function bkRight(bk, x) {
    const bell = x ? rmPill(x) : '';
    if (amountsHidden()) return `<span class="bk-r"><span class="bk-due">•••</span>${bell}</span>`;
    if (bk.left > 0) return `<span class="bk-r"><span class="bk-due">${t('bk_left', { a: fmt(bk.left) })}</span>${bell || `<small class="bk-tap">${t('bk_tap')} ›</small>`}</span>`;
    return `<span class="bk-r"><s class="bk-struck">${fmt(bk.orig)}</s><span class="bk-done">✓ ${t('bk_done')}</span></span>`;
  }
  /** Under a part-paid entry: "৳৩০ আদায় · সকাল ৮:১০" ('' when nothing has come yet, or it is paid off) */
  const bkSub = (bk) => (bk && bk.left > 0 && bk.collected > 0 ? t('bk_part_sub', { a: fmt(bk.collected), when: I18N.okTs(bk.lastAt) ? fmtTime(bk.lastAt) : '' }) : '');
  /** A payment line: blue ✓, "বাকি আদায় · <who>", "টাকা পেলাম · <time>", "+৳৫০" */
  const payAv = () => `<span class="av sm pay-av" aria-hidden="true">✓</span>`;
  /**
   * The আদায় sheet for one baki entry. o = { entryId, left, title, sub, quick (the nameless customer, for
   * নাম যোগ / ছবি যোগ), customer (a named one, for the avatar), detail (an entry id: "বিস্তারিত ›") }
   */
  function collectSheet(o) {
    const allowed = can('payment.create');
    const q = o.quick;
    const av = q ? '<span class="av cs-av anon q dashed">?</span>' : avatar(o.customer || { name: o.title }, 'av cs-av');
    // b088: ✕ at the top right (no Cancel); "+ নাম" / "+ ছবি" pills under the name; the voice at the right of the name row;
    // a "পুরো বিস্তারিত" row; লুকান / মুছুন side by side at the bottom
    const pills = q && can('customer.edit') ? `<span class="cs-pills"><button type="button" class="cs-pill" id="csName">${t('cs_pill_name')}</button>${CAN_CAM_SCAN ? `<button type="button" class="cs-pill" id="csPhoto">${t('cs_pill_photo')}</button>` : ''}</span>` : '';
    const vo = o.voice && o.voice.id && o.voice.ms > 0 ? voiceCell(o.voice.id, o.voice.ms) : '';
    const eid = o.entryId;
    const rmRow = o.row ? rmRowInfo(o.row) : null; // (b100: "এই বাকির কথা মনে করান")
    openDialog({ sheet: 'up', html: `<div class="cs cs2"><span class="cs-grip" aria-hidden="true"></span>
      <div class="cs-who">${av}<div class="cs-wt"><b>${esc(o.title)}</b><small class="muted">${esc(o.sub || '')}</small>${pills}</div>${vo}${txX()}</div>
      <div class="cs-due"><span>${t('fd_col_due')}</span><b>${amountsHidden() ? '•••' : fmt(o.left)}</b></div>
      ${allowed ? `<button type="button" class="cs-full" id="csFull">✓ ${t('cs_full', { a: fmt(o.left) })}</button>
      <button type="button" class="cs-part" id="csPart">${t('cs_part')}</button>` : `<p class="cs-noperm">${t('cs_no_perm')}</p>`}
      ${rmRow ? `<button type="button" class="cs-rm${rmRow.rem && rmRow.rem.missed ? ' miss' : ''}" id="csRemind"><span class="cs-rmi">${li(KP_BELL, 20)}</span><span class="cs-rmt"><b>${t('cs_rm_t')}</b><small>${rmRow.rem ? esc(t('cs_rm_on', { w: rmWhen(rmRow.rem.at) })) : t('cs_rm_none')}</small></span><span class="cs-rma">${t(rmRow.rem ? 'cs_rm_change' : 'cs_rm_set')} ›</span></button>` : ''}
      ${eid ? txFullRow() : ''}
      ${eid ? txHdHtml({ hidden: !!o.hidden }) : ''}</div>`,
      onOpen(f) {
        const nm = $('#csName'); if (nm) nm.onclick = () => { closeDialog(); quickDetails(q); };
        const ph = $('#csPhoto'); if (ph) ph.onclick = () => { closeDialog(); addFaceDialog(q); };
        const fu = $('#csFull'); if (fu) fu.onclick = () => { fu.disabled = true; collectPay(o, o.left).finally(() => { if (fu.isConnected) fu.disabled = false; }); };
        const pa = $('#csPart'); if (pa) pa.onclick = () => partialSheet(o);
        const rb = $('#csRemind'); if (rb) rb.onclick = () => { closeDialog(); rmForRow(o.row); };
        if (eid) { const fd = $('#txFullGo', f); fd.onclick = () => { closeDialog(); txFull(eid); }; txHdWire(f, eid); }
        window.__flCollect = { entryId: eid }; // (tests)
        sheetSwipe(f);
      } });
  }
  /** "কত টাকা পেলেন?": a Bangla keypad, quick chips, what stays owed; never more than the baki (no advance here). */
  function partialSheet(o) {
    const due = o.left;
    const steps = [1000, 2000, 3000, 5000, 10000, 20000, 50000, 100000];
    const chips = steps.filter((v) => v < due).slice(-3);
    let val = 0, over = false;
    const av = o.quick ? '<span class="av pp-av anon q dashed">?</span>' : avatar(o.customer || { name: o.title }, 'av pp-av');
    openDialog({ sheet: 'up', html: `<div class="pp"><span class="cs-grip" aria-hidden="true"></span>
      <div class="pp-head">${av}<div><h2>${t('pp_title')}</h2><p class="muted pp-sub">${esc(t('pp_sub', { name: o.title, a: fmt(due) }))}</p></div></div>
      <div class="pp-amtw"><span class="pp-amt" id="ppAmt" aria-live="polite">${fmt(0)}</span><i class="pp-caret" aria-hidden="true"></i></div>
      <div class="pp-left" id="ppLeft"></div>
      <div class="pp-chips">${chips.map((v) => `<button type="button" class="pp-chip" data-pv="${v}">${fmt(v)}</button>`).join('')}<button type="button" class="pp-chip" data-pv="${due}">${t('pp_full_chip', { a: fmt(due) })}</button></div>
      <div class="keypad pp-pad" id="ppPad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'del'].map((k) => `<button type="button" data-k="${k}" ${k === 'del' ? `aria-label="${t('delete')}"` : ''}>${k === 'del' ? '⌫' : esc(locDigits(k))}</button>`).join('')}</div>
      <button type="button" class="cs-full pp-go" id="ppGo" disabled></button></div>`,
      onOpen(f) {
        const draw = () => {
          $('#ppAmt', f).textContent = fmt(val);
          const l = $('#ppLeft', f);
          if (over) { l.className = 'pp-left over'; l.textContent = t('pp_over', { a: fmt(due) }); }
          else if (val > 0 && val < due) { l.className = 'pp-left'; l.innerHTML = `${esc(t('remaining_baki'))} <b>${fmt(due - val)}</b>`; }
          else { l.className = 'pp-left'; l.textContent = ''; }
          const go = $('#ppGo', f); go.disabled = !(val > 0); go.textContent = `✓ ${t('pp_go', { a: fmt(val) })}`;
          $$('[data-pv]', f).forEach((b) => b.classList.toggle('on', Number(b.dataset.pv) === val));
        };
        // the amount is typed in whole taka (the keypad has no paisa); capped at the baki
        let digitsTyped = '';
        const set = (s) => { digitsTyped = s.replace(/^0+/, '').slice(0, 9); const v = (Number(digitsTyped) || 0) * 100; over = v > due; val = Math.min(v, due); draw(); };
        $('#ppPad', f).addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (!b) return; const k = b.dataset.k; set(k === 'del' ? digitsTyped.slice(0, -1) : digitsTyped + k); });
        $$('[data-pv]', f).forEach((b) => (b.onclick = () => { over = false; val = Number(b.dataset.pv); digitsTyped = String(Math.round(val / 100)); draw(); }));
        // a keyboard works too: Bangla or English digits, Backspace
        f.addEventListener('keydown', (e) => {
          const d = '০১২৩৪৫৬৭৮৯'.indexOf(e.key), k = d >= 0 ? String(d) : /^[0-9]$/.test(e.key) ? e.key : null;
          if (k != null) { e.preventDefault(); set(digitsTyped + k); } else if (e.key === 'Backspace') { e.preventDefault(); set(digitsTyped.slice(0, -1)); } else if (e.key === 'Enter' && val > 0) { e.preventDefault(); $('#ppGo', f).click(); }
        });
        $('#ppGo', f).onclick = () => { if (!(val > 0)) return; const b = $('#ppGo', f); b.disabled = true; collectPay(o, val).finally(() => { if (b.isConnected) b.disabled = false; }); };
        f.tabIndex = -1; f.focus();
        draw();
      } });
  }
  /** Record it: one payment for this entry; light tick, the voice line, "✓ ৳৫০ আদায় হয়েছে — <who>" with ফেরত নিন for 6 s. */
  async function collectPay(o, amount) {
    let r;
    try { r = await call('svc.createPayment', { entryId: o.entryId, amount, method: 'cash' }, { quiet: true }); }
    catch (e) { toast(e.message, 'bad'); return; }
    closeDialog();
    try { if (navigator.vibrate) navigator.vibrate(15); } catch (e) { /* no vibration */ }
    if (speakOn()) {
      const tk = (p) => Math.round(Math.max(0, p) / 100), bn = (S.lang || I18N.getLang()) === 'bn';
      const text = t('say_pay', { amt: locDigits(tk(r.amount)), rest: locDigits(tk(r.left)) });
      FLSay.say({ kind: 'pay', amt: tk(r.amount), rest: tk(r.left), text, lang: bn ? 'bn' : 'en' }).catch(() => {});
    }
    const redraw = async () => { await reloadCustomers(); updateTodayStrip(); if (S.tab === 'khata') renderKhata(); };
    await redraw();
    toastUndo(`✓ ${t('bk_paid_toast', { a: fmt(r.amount), name: o.title })}`, async () => {
      try { await call('svc.undoPayment', { id: r.id }, { quiet: true }); } catch (e) { toast(e.message, 'bad'); return; }
      await redraw();
    }, 6000, null, 'bkpay');
  }
  /** The sheet for a list row that carries a baki entry (Home, History, a customer's khata). */
  function collectFromRow(x, detail) {
    const bk = x.bk; if (!bk || !(bk.left > 0)) return false;
    const c = S.byId.get(bk.customerId) || S.byId.get(x.customerId);
    const quick = c && c.quick ? c : null;
    const at = x.at || x.created_at;
    const title = quick ? ((quick.notes || '').trim() || t('quick_baki')) : (c && c.name) || x.name || x.customer || t('quick_baki');
    const sub = quick ? [t('cs_nameless_sub'), I18N.okTs(at) ? relWhen(at) : ''].filter(Boolean).join(' · ') : [c && c.name !== title ? c.name : '', c && c.phone ? showPhone(c.phone) : ''].filter(Boolean).join(' · ');
    collectSheet({ entryId: x.id, left: bk.left, title, sub, quick, customer: c, detail, hidden: !!x.hidden, voice: x.vid ? { id: x.vid, ms: x.vms } : null, row: x });
    return true;
  }

  function quickDetails(c) {
    const tag = (c.notes || '').trim();
    openDialog({
      sheet: PHONE,
      html: `<h2>${t('add_details')}</h2>
        <div class="qd-sum"><span class="av sm anon q">?</span><div class="qd-sum-t"><b class="kq-amt">${fmtDue(c.due)}</b><small class="muted">${esc(shortWhenG(c.created_at))}${tag ? ' · ' + esc(tag) : ''}</small></div></div>
        <label>${t('name_nickname')}<input name="name" autocomplete="off" value="${esc(c.name || tag)}" placeholder="${t('name_nickname_ph')}"></label>
        <div class="qd-acts"><button type="button" class="ghost" id="qdPhoto">${t('take_photo_reco')}</button><button type="button" class="ghost" id="qdLink">${t('link_customer')}</button></div>
        <div class="dlg-foot"><button type="button" data-close>${t('leave_as_quick')}</button><button type="submit" class="primary">${t('save')}</button><div class="err"></div></div>`,
      onOpen(f) {
        $('#qdPhoto').onclick = () => addFaceDialog(c);
        // whose baki is it? the same picture screen as everywhere else
        $('#qdLink').onclick = () => whoPicker(f, { title: t('who_baki'), sub: t('who_link_sub'), amount: c.due, onPick: async (to) => {
          try { await call('svc.mergeQuick', { fromId: c.id, toId: to.id }, { quiet: true }); } catch (e) { toast(e.message, 'bad'); return; }
          toast(t('merged_ok')); closeDialog(); await reloadCustomers(); if (S.tab === 'khata') renderKhata();
        } });
      },
      async onSubmit(f) {
        const name = f.name.value.trim();
        if (name) { await call('svc.updateCustomer', { id: c.id, name }, { quiet: true }); toast(t('saved')); }
        await reloadCustomers(); if (S.tab === 'khata') renderKhata();
      },
    });
  }

  // A short "Today 10:14" style stamp, usable outside renderKhata.
  function shortWhenG(ts) {
    if (!ts) return '';
    const d = new Date(ts), n = new Date(); const sd = d.toDateString() === n.toDateString();
    const yy = new Date(n); yy.setDate(n.getDate() - 1); const yd = d.toDateString() === yy.toDateString();
    return (relDay(ts) || fmtDay(ts)) + ' ' + fmtTime(ts);
  }

  // A searchable customer picker; calls cb(id) with the chosen saved (non-quick) customer.


  // b067: the receive-payment sheet — the amount starts EMPTY (most payments are part payments), quick amounts,
  // what stays owed, when the rest will come (a promise), and a footer that says exactly what will be saved.
  function paymentDialog(c, due) {
    const nm = c.name || (c.quick ? ((c.notes || '').trim() || t('quick_baki')) : '');
    due = Math.max(0, Math.round(Number(due) || 0));
    const quick = due > 0 ? [['full', due], ['500', 50000], ['200', 20000], ['100', 10000]].filter(([k, v]) => k === 'full' || v < due) : [];
    const DAY_MS = 86400000;
    const noon = (d) => { const x = new Date(d); x.setHours(12, 0, 0, 0); return x.getTime(); };
    const promiseDay = (k) => {
      const n = new Date();
      if (k === 'week') return noon(n.getTime() + 7 * DAY_MS);
      if (k === 'd15') return noon(n.getTime() + 15 * DAY_MS);
      if (k === 'month') { let e = new Date(n.getFullYear(), n.getMonth() + 1, 0); if (e.getDate() === n.getDate()) e = new Date(n.getFullYear(), n.getMonth() + 2, 0); return noon(e.getTime()); }
      return null;
    };
    // "২৩ ডিসে" — the short Bangla month as on a paper khata ("Dec 23" in English)
    const BN_MON = ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রি', 'মে', 'জুন', 'জুলা', 'আগ', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];
    const chipDay = (ts) => (I18N.getLang() === 'bn' ? locDigits(new Date(ts).getDate()) + ' ' + BN_MON[new Date(ts).getMonth()] : fmtDay(ts));
    const PR = [['week', 'pr_week'], ['d15', 'pr_15'], ['month', 'pr_month_end'], ['none', 'pr_not_said']];
    const extra = PAY_METHODS.slice(2);
    openDialog({
      html: `<h2>${t('pay_title', { name: esc(nm) })}</h2>${tipLine('joma')}
        <div class="sumrow"><span>${t('current_due')}</span><b class="${due > 0 ? 'plus' : 'minus'}">${fmt(due)}</b></div>
        <div class="pay2">
          <label class="p2-lab" for="payAmt">${t('pay_how_much')}</label>
          <input id="payAmt" name="amount" class="p2-amt" inputmode="numeric" autocomplete="off" value="" autofocus>
          ${quick.length ? `<div class="p2-quick">${quick.map(([k, v]) => `<button type="button" data-qa="${v}">${k === 'full' ? t('pay_full', { amt: fmt(v) }) : locDigits(v / 100)}</button>`).join('')}</div>` : ''}
          <div class="p2-left hidden" id="payLeft"><span id="payLeftL"></span><b id="payLeftV"></b></div>
          <div class="p2-when hidden" id="payWhen"><div class="p2-wl">${t('pay_when_rest')}</div>
            <div class="p2-chips">${PR.map(([k, key]) => `<button type="button" class="p2-chip" data-pr="${k}" aria-pressed="false"><span>${t(key)}</span><small></small></button>`).join('')}</div></div>
          <div class="p2-mrow"><span class="p2-ml">${t('method')}</span>${methodPick('cash').replace('class="mpick"', 'class="mpick pay-mp"')}</div>
          <div class="p2-links"><button type="button" class="p2-link" id="payNoteBtn">${t('pay_add_note')}</button><button type="button" class="p2-link" id="payPrintBtn" aria-pressed="false"></button></div>
          <label class="p2-note hidden" id="payNote">${t('note')}<input name="note" autocomplete="off"></label>
          <input type="checkbox" name="print" class="hidden" ${S.app.local.printer.autoPrint ? 'checked' : ''}>
        </div>
        <div class="err"></div><div class="dlg-foot pay-foot"><button type="button" class="pf-cancel" data-close>${t('cancel')}</button><button class="primary pf-save" type="submit" id="paySave" disabled aria-disabled="true">${t('pay_enter_amount')}</button></div>`,
      onOpen(f) {
        const amtIn = f.amount, left = $('#payLeft', f), when = $('#payWhen', f), save = $('#paySave', f);
        let pr = null; // the chosen promise chip
        // the method chips: ক্যাশ · বিকাশ · আরও ▾ (the rest appear on আরও)
        const mp = $('.pay-mp', f);
        if (mp && extra.length) {
          extra.forEach((m) => { const b = mp.querySelector(`[data-m="${m}"]`); if (b) b.classList.add('p2-extra', 'hidden'); });
          const more = document.createElement('button'); more.type = 'button'; more.className = 'p2-more'; more.textContent = t('pay_more_methods'); more.setAttribute('aria-expanded', 'false');
          more.onclick = () => { mp.querySelectorAll('.p2-extra').forEach((b) => b.classList.remove('hidden')); more.remove(); };
          mp.appendChild(more);
        }
        const amount = () => { const v = M.toPaisa(amtIn.value); return Number.isFinite(v) && v > 0 ? v : 0; };
        const paintPrint = () => { const on = f.print.checked; const b = $('#payPrintBtn', f); b.textContent = on ? t('pay_print_on') : t('pay_add_print'); b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on); };
        const paintChips = () => $$('.p2-chip', f).forEach((b) => {
          const on = b.dataset.pr === pr, at = promiseDay(b.dataset.pr);
          b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
          b.querySelector('small').textContent = on && at ? ' · ' + chipDay(at) : '';
        });
        const update = () => {
          const a = amount();
          $$('.p2-quick button', f).forEach((b) => b.classList.toggle('on', a > 0 && +b.dataset.qa === a));
          if (a > 0 && a < due) { left.classList.remove('hidden', 'adv'); $('#payLeftL', f).textContent = t('remaining_baki'); $('#payLeftV', f).textContent = fmt(due - a); }
          else if (a > due) { left.classList.remove('hidden'); left.classList.add('adv'); $('#payLeftL', f).textContent = t('advance'); $('#payLeftV', f).textContent = fmt(a - due); }
          else left.classList.add('hidden');
          const part = a > 0 && a < due;
          when.classList.toggle('hidden', !part);
          if (!part && pr) { pr = null; paintChips(); }
          save.disabled = !(a > 0); save.setAttribute('aria-disabled', String(!(a > 0)));
          save.textContent = a > 0 ? t('pay_save_amt', { amt: fmt(a) }) : t('pay_enter_amount');
        };
        amtIn.addEventListener('input', update);
        $$('.p2-quick button', f).forEach((b) => (b.onclick = () => { amtIn.value = M.toInputString(+b.dataset.qa); update(); }));
        $$('.p2-chip', f).forEach((b) => (b.onclick = () => { pr = pr === b.dataset.pr ? null : b.dataset.pr; paintChips(); }));
        $('#payNoteBtn', f).onclick = (e) => { $('#payNote', f).classList.remove('hidden'); e.currentTarget.remove(); f.note.focus(); };
        $('#payPrintBtn', f).onclick = () => { f.print.checked = !f.print.checked; paintPrint(); };
        f._payPromise = () => pr;
        paintPrint(); update();
      },
      async onSubmit(f) {
        const amt = M.toPaisa(f.amount.value);
        if (!(amt > 0)) fail(t('amount_needed'));
        // b068: whether this customer has an active promise — read before the payment (which may settle it)
        let hadPromise = !!c.promise_at;
        if (!('promise_at' in c)) { try { const d = await fl.call('svc.getCustomer', { id: c.id }); hadPromise = !!(d && d.customer && d.customer.promise_at); } catch (e) { hadPromise = false; } }
        const r = await call('svc.createPayment', { customerId: c.id, amount: amt, note: f.note.value, method: f.method.value }, { quiet: true });
        // when the rest will come: a promise for what is still owed; a payment that clears the due clears any promise
        try {
          const k = f._payPromise && f._payPromise(), at = k ? promiseDay(k) : null;
          if (due > 0 && amt < due && at) await fl.call('svc.setPromise', { id: c.id, at, amount: due - amt, note: '' });
          else if (hadPromise && due > 0 && amt >= due) await fl.call('svc.clearPromise', { id: c.id, reason: 'kept' });
        } catch (e) { toast(e.message, 'bad'); }
        savedUndo(t('payment_saved', { amt: fmt(amt) }), r.id, { kind: 'pay', customerId: c.id, amount: amt, method: f.method.value });
        if (f.print.checked) printEntry(r.id);
      },
    });
  }

  function adjustDialog(c) {
    openDialog({
      html: `<h2>${t('adj_title', { name: esc(c.name) })}</h2>
        <label>${t('adj_amount')}<input name="amount" inputmode="decimal" placeholder="+500 / -200"></label>
        <label>${t('reason')} *<input name="note" autocomplete="off"></label>${foot()}`,
      async onSubmit(f) {
        const raw = f.amount.value.replace('+', '').replace('−', '-');
        const amt = M.toPaisa(raw);
        if (!amt || Number.isNaN(amt)) fail(t('amount_needed'));
        if (!f.note.value.trim()) fail(t('reason_needed'));
        await call('svc.adjustDue', { customerId: c.id, amount: amt, note: f.note.value }, { quiet: true });
        toast(t('saved'));
      },
    });
  }

  function returnDialog(c, due) {
    openDialog({
      html: `<h2>${t('return_title', { name: esc(c.name) })}</h2>
        <div class="sumrow"><span>${t('current_due')}</span><b class="${due > 0 ? 'plus' : 'minus'}">${fmt(due)}</b></div>
        <div class="grid2"><label>${t('return_amount')}<input name="amount" inputmode="decimal" autofocus></label>
        <label>${t('return_cash')}<input name="refunded" inputmode="decimal" placeholder="0"></label></div>
        <small class="muted">${t('return_hint')}</small>
        <label>${t('note')}<input name="note" autocomplete="off"></label>${foot(t('save'))}`,
      async onSubmit(f) {
        const amount = M.toPaisa(f.amount.value);
        if (!(amount > 0)) fail(t('amount_needed'));
        const refunded = f.refunded.value.trim() === '' ? 0 : M.toPaisa(f.refunded.value);
        if (Number.isNaN(refunded) || refunded < 0 || refunded > amount) fail(t('bad_number'));
        await call('svc.createReturn', { customerId: c.id, amount, refunded, note: f.note.value }, { quiet: true });
        toast(t('saved'));
      },
    });
  }
  async function editSale(entryId) {
    try { editSaleFlow(await fl.call('svc.entryDetail', { id: entryId })); } catch (e) { toast(e.message, 'bad'); }
  }

  function expenseDialog() {
    openDialog({
      html: `<h2>${t('expense_title')}</h2>
        <div class="grid2"><label>${t('exp_amount')}<input name="amount" inputmode="decimal" autofocus></label>
        <label>${t('exp_category')}<input name="category" list="expCats" autocomplete="off" placeholder="${t('exp_cat_ph')}"></label></div>
        <datalist id="expCats">${['Transport', 'Rent', 'Electricity', 'Tea/Snacks', 'Salary', 'Supplies', 'Other'].map((x) => `<option value="${x}">`).join('')}</datalist>
        <div class="flab">${t('paid_by')}</div>${methodPick('cash')}
        <label>${t('exp_note')}<input name="note" autocomplete="off"></label>${foot(t('save'))}`,
      async onSubmit(f) {
        const amount = M.toPaisa(f.amount.value);
        if (!(amount > 0)) fail(t('amount_needed'));
        await call('svc.addExpense', { amount, category: f.category.value, note: f.note.value, method: f.method.value }, { quiet: true });
        toast(t('expense_added'));
        if (S.tab === 'reports') renderReports(); else updateTodayStrip();
      },
    });
  }

  function voidDialog(entryId) {
    openDialog({
      html: `<h2>${t('void_q')}</h2><p class="muted">${t('void_cant_undo')} ${t('void_hint')}</p><label>${t('reason')} *<input name="reason" autocomplete="off"></label>${foot(t('void'))}`,
      onOpen() { const b = $('#dlg .dlg-foot button.primary'); if (b) b.classList.add('danger'); },
      async onSubmit(f) {
        if (!f.reason.value.trim()) fail(t('reason_needed'));
        await call('svc.voidEntry', { entryId, reason: f.reason.value }, { quiet: true });
        toast(t('saved'));
      },
    });
  }

  /**
   * b101: the "খাতার পাতা নম্বর" field (edit / new customer). Free or empty → fine. Taken → the red box: "পাতা ১২ আগে থেকে
   * “রফিক”-এর। অন্য নম্বর দিন, অথবা দুজনের নম্বর বদলে দিন" — the link makes the save swap the two (the other gets this
   * customer's old number, or the smallest free one). Save stays blocked until it is one or the other.
   */
  function pageFieldWire(input, box, { exceptId, myOld } = {}) {
    const st = { swap: false, n: null };
    st.check = async () => {
      const v = input.value.trim(); input.classList.remove('bad'); box.className = 'pg-box hidden'; box.innerHTML = '';
      if (!v) { st.swap = false; return true; }
      let r = null; try { r = await fl.call('svc.pageCheck', { pageNo: v, exceptId }); } catch (e) { r = null; }
      if (r && r.invalid) { box.className = 'pg-box bad'; box.textContent = t('page_bad'); input.classList.add('bad'); st.swap = false; return false; }
      if (r && !r.free) {
        const n = pageQ(v), name = r.owner.name || t('quick_baki');
        if (st.swap && st.n === n) { box.className = 'pg-box swap'; box.innerHTML = t('page_swap_on', { name: esc(name), to: myOld ? `${t('page_word')} ${locDigits(myOld)}` : t('page_swap_next') }); return true; }
        st.swap = false; st.n = n;
        box.className = 'pg-box bad'; input.classList.add('bad');
        box.innerHTML = `${t('page_taken_q', { n: locDigits(n), name: esc(name) })} <button type="button" class="linkish pg-swap">${t('page_swap_link')}</button>`;
        box.querySelector('.pg-swap').onclick = () => { st.swap = true; st.check(); };
        return false;
      }
      st.swap = false; return true;
    };
    input.addEventListener('input', () => { st.swap = false; clearTimeout(st.t); st.t = setTimeout(st.check, 200); });
    return st;
  }
  function editDialog(c) {
    openDialog({
      html: `<h2>${t('edit_title')}</h2>
        <label><span>${t('name')} *</span><input name="name" value="${esc(c.name)}"></label>
        <label><span>${t('kn_mobile')}</span><input name="phone" inputmode="tel" value="${esc(c.phone || '')}"></label>
        <label><span>${t('kn_area')}</span><input name="area" maxlength="40" list="flAreasEd" autocomplete="off" value="${esc(c.area || '')}" placeholder="${t('optional')}"><datalist id="flAreasEd">${areaList().map((a) => `<option value="${esc(a)}">`).join('')}</datalist></label>
        <label class="pg-field"><span>${t('kp_page_field')}</span><input name="pageno" inputmode="numeric" autocomplete="off" maxlength="5" value="${c.page_no ? esc(locDigits(c.page_no)) : ''}"></label>
        <small class="pg-help">${t('kp_page_help')}</small>
        <div class="pg-box hidden" id="edPErr" role="alert"></div>
        <label>${t('notes')}<input name="notes" value="${esc(c.notes || '')}"></label>
        <div class="grid2"><label>${t('credit_limit')}<input name="credit" inputmode="decimal" value="${c.credit_limit ? esc(M.toInputString(c.credit_limit)) : ''}" placeholder="0"></label>
        <label>${t('tags_label')}<input name="tags" value="${esc(c.tags || '')}" placeholder="${t('tags_ph')}" autocomplete="off"></label></div>
        <label class="check"><input type="checkbox" name="optout" ${c.sms_opt_out ? 'checked' : ''}> ${t('sms_opt_out')}</label>${foot()}`,
      onOpen(f) {
        f._pg = pageFieldWire(f.pageno, $('#edPErr', f), { exceptId: c.id, myOld: c.page_no || null });
      },
      async onSubmit(f) {
        if (!f.name.value.trim()) fail(t('name_needed'));
        if (!(await f._pg.check())) { f.pageno.focus(); fail(t('page_fix_first')); }
        await call('svc.updateCustomer', { id: c.id, name: f.name.value, phone: f.phone.value, notes: f.notes.value, smsOptOut: f.optout.checked, creditLimit: f.credit.value.trim() ? M.toPaisa(f.credit.value) : 0, tags: f.tags.value, pageNo: f.pageno.value.trim() || null, area: f.area.value.trim(), swapPage: !!f._pg.swap }, { quiet: true });
        toast(t('saved'));
      },
    });
  }

  const waLink = (phone, text) => { const n = FLPhone.normalizeBD(phone); return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : ''; };
  const smsLink = (phone, text) => { const n = FLPhone.normalizeBD(phone); return n ? `sms:+${n}?body=${encodeURIComponent(text)}` : ''; };
  // ---------- anonymous, de-identified usage stats (opt-out) ----------
  // Counts and trends only — never a customer name, phone, face, or per-customer row. Nothing is sent
  // unless this build carries an endpoint (window.FL_STATS). What the developer sees improves the app.
  const statsCfg = () => (window.FL_STATS && window.FL_STATS.url ? window.FL_STATS : null);
  function pushError(msg) {
    try {
      const scrub = String(msg || '').replace(/\+?\d[\d\s().-]{5,}\d/g, '####').replace(/\s+/g, ' ').slice(0, 200);
      const a = JSON.parse(localStorage.getItem('fl.errlog') || '[]');
      a.push({ at: Date.now(), m: scrub });
      localStorage.setItem('fl.errlog', JSON.stringify(a.slice(-20)));
    } catch (e) {}
  }
  window.addEventListener('error', (e) => pushError(e && e.message));
  window.addEventListener('unhandledrejection', (e) => pushError(e && e.reason && (e.reason.message || e.reason)));
  // one-time, plain-language notice before anything is ever sent
  function statsNotice() {
    if (!statsCfg() || localStorage.getItem('fl.statsNoticed') || S.app.local.statsOff) return;
    localStorage.setItem('fl.statsNoticed', '1');
    openDialog({
      html: `<h2>${t('stats_notice_title')}</h2><p>${t('stats_notice_body')}</p>
        <div class="dlg-foot"><button type="button" id="statsOff">${t('stats_turn_off')}</button><button type="button" class="primary" data-close>${t('ok')}</button></div>`,
      onOpen(f) { $('#statsOff', f).onclick = async () => { await saveLocal({ statsOff: true }); closeDialog(); toast(t('stats_off_done')); }; },
    });
  }
  async function maybeSendStats() {
    const cfg = statsCfg();
    if (!cfg || !OFFLINE) return;
    if (!localStorage.getItem('fl.statsNoticed')) { statsNotice(); return; } // tell them first, send from next time
    if (S.app.local.statsOff) return;
    const now = Date.now();
    if (now - (+(localStorage.getItem('fl.statsSent') || 0)) < 20 * 3600000) return;
    let s; try { s = await fl.call('svc.usageStats'); } catch (e) { return; }
    let errs = []; try { errs = JSON.parse(localStorage.getItem('fl.errlog') || '[]'); } catch (e) {}
    const payload = { t: 'faceledger-stats', v: 1, token: cfg.token || '', sentAt: now,
      version: window.FL_VERSION || '', build: myBuild(), platform: 'android',
      sdk: (S.bgStatus && S.bgStatus.sdk) || 0, lang: (S.app.local || {}).lang || '',
      cameras: ((S.app.local || {}).cameras || []).length, recognition: accuracy(30), errors: errs, ...s };
    try {
      await fetch(cfg.url, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) });
      localStorage.setItem('fl.statsSent', String(now));
      localStorage.setItem('fl.errlog', '[]');
    } catch (e) {}
  }

  // ---------- in-app update (Android): ask the FaceLedger server, download and install the newer APK ----------
  // The app never talks to GitHub. The server answers { build, name, notes, url, size } to a logged-in
  // device; "url" is a link to the APK on that server. build 0 = nothing newer.
  const UPDATE_EVERY = 6 * 3600000;
  const myBuild = () => { const m = /b(\d+)/i.exec(String(window.FL_VERSION || '')); return m ? parseInt(m[1], 10) : 0; };
  const fmtSize = (b) => (b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB');
  const lastUpdateCheck = () => { try { return +(localStorage.getItem('fl.updateCheck') || 0); } catch (e) { return 0; } };
  async function latestRelease() {
    const r = (await fl.call('update.check')) || {};
    const build = Number(r.build) || 0, url = String(r.url || '');
    if (!build || !/^https:\/\//.test(url)) return { build: 0, name: '', notes: '', url: '', size: 0 };
    return { build, name: String(r.name || ''), notes: String(r.notes || ''), url, size: Number(r.size) || 0 };
  }
  /**
   * Looks for a newer version: once when the app is opened and at most every 6 hours after that, or when
   * the owner asks. A newer one is offered in a box once (per version, per run of the app); after "Later"
   * it stays as a line at the top with an Update button, so nobody is asked again and again.
   */
  let updateChecking = false;
  async function maybeCheckUpdate(manual, timed) {
    if (!NATIVE) { if (manual) toast(t('update_only_android')); return; }
    if (!S.app || !S.app.activated) return; // the server only answers a logged-in device
    const now = Date.now();
    // a timed look is skipped unless 6 hours have passed; reopening within 5 minutes is not worth a request
    if (!manual && now - lastUpdateCheck() < (timed ? UPDATE_EVERY : 5 * 60000)) return;
    if (updateChecking) return;
    updateChecking = true;
    let info, rel;
    try { localStorage.setItem('fl.updateCheck', String(now)); } catch (e) { /* storage off */ }
    try { info = await fl.call('update.info'); rel = await latestRelease(); }
    catch (e) { if (manual) toast(t('update_check_failed')); return; }
    finally { updateChecking = false; }
    const cur = (info && info.build) || myBuild();
    // install only a build that is HIGHER than the one installed
    if (!rel.url || !rel.build || rel.build <= cur) { S.newUpdate = null; renderBanners(); if (manual) toast(t('update_none', { v: window.FL_VERSION || '' })); return; }
    S.newUpdate = { rel, info, cur };
    renderBanners();
    const busy = ($('#dlg') && $('#dlg').open) || S.app.locked;
    if (manual && busy) { toast(t('update_busy')); return; }
    if (manual || (!busy && S.updateAsked !== rel.build)) { S.updateAsked = rel.build; updateDialog(rel, info, cur); }
  }
  function updateDialog(rel, info, cur) {
    let onEvt = null;
    openDialog({
      html: `<h2>${t('update_title')}</h2>
        <div class="muted" style="margin:-4px 0 8px">${t('update_ready_line')}${rel.size ? ' · ' + fmtSize(rel.size) : ''}</div>
        <div id="upProg" class="hidden"><div class="upbar"><div id="upFill"></div></div><div id="upMsg" class="muted"></div></div>
        <div class="err"></div>
        <div class="dlg-foot"><button type="button" data-close>${t('later')}</button><button type="button" class="primary" id="upGo">${t('update_now')}</button></div>`,
      onClose() { if (onEvt) window.removeEventListener('fl-update', onEvt); },
      onOpen(f) {
        const prog = $('#upProg', f), fill = $('#upFill', f), msg = $('#upMsg', f), go = $('#upGo', f), err = $('.err', f);
        onEvt = (e) => {
          const d = e.detail || {};
          prog.classList.remove('hidden');
          if (d.state === 'downloading') { fill.style.width = (d.pct || 0) + '%'; msg.textContent = t('update_downloading', { pct: d.pct || 0 }); }
          else if (d.state === 'installing') { fill.style.width = '100%'; msg.textContent = t('update_installing'); }
          else if (d.state === 'confirm') { msg.textContent = t('update_confirm'); }
          else if (d.state === 'done') { msg.textContent = t('update_done'); }
          else if (d.state === 'cancelled') { prog.classList.add('hidden'); go.disabled = false; go.textContent = t('update_now'); }
          else if (d.state === 'failed') { prog.classList.add('hidden'); go.disabled = false; go.textContent = t('update_retry'); err.textContent = t('update_failed'); }
        };
        window.addEventListener('fl-update', onEvt);
        go.onclick = async () => {
          err.textContent = '';
          if (!info.canInstall) {
            try { await fl.call('update.allow'); } catch (e) {}
            err.textContent = t('update_allow_then_retry');
            info = await fl.call('update.info').catch(() => info);
            return;
          }
          go.disabled = true;
          try { await fl.call('update.install', { url: rel.url }); }
          catch (e) {
            const m = String(e.message || e);
            go.disabled = false;
            if (m.includes('need_permission')) { err.textContent = t('update_allow_then_retry'); info.canInstall = false; }
            else { err.textContent = t('update_failed'); go.textContent = t('update_retry'); }
          }
        };
      },
    });
  }

  // ---------- change the shop owes (the customer paid more than the bill) ----------
  function changeBackDialog(c, owed) {
    openDialog({
      html: `<h2>${t('change_title', { name: esc(c.name) })}</h2>
        <div class="sumrow"><span>${t('shop_owes')}</span><b class="minus">${fmt(owed)}</b></div>
        <label>${t('change_giving_now')}<input name="amount" inputmode="decimal" value="${esc(M.toInputString(owed))}"></label>
        <p class="muted">${t('change_help')}</p><div class="err"></div>
        <div class="dlg-foot"><button type="button" data-close>${t('cancel')}</button><button class="primary">${t('change_given')}</button></div>`,
      async onSubmit(f) {
        const amt = M.toPaisa(f.amount.value);
        if (!(amt > 0) || amt > owed) throw new Error(t('change_bad_amount', { amount: fmt(owed) }));
        const r = await call('svc.giveChange', { customerId: c.id, amount: amt });
        toast(r.left > 0 ? t('change_left', { amount: fmt(r.left) }) : t('change_done'));
        showCustomer(c.id, false, false); reloadCustomers();
      },
    });
  }

  // ---------- promise to pay ----------
  function promiseDialog(c, d) {
    const p = d.promise;
    const in3 = toDateInput(Date.now() + 3 * 86400000);
    openDialog({
      html: `<h2>${t('promise_title', { name: esc(c.name) })}</h2><p class="muted">${t('promise_help')}</p>
        <div class="grid2"><label>${t('promise_by')}<input type="date" name="at" required value="${p ? toDateInput(p.at) : in3}" min="${toDateInput(Date.now())}"></label>
        <label>${t('promise_amount')}<input name="amount" inputmode="decimal" value="${esc(M.toInputString(p ? p.amount || d.due : d.due))}"></label></div>
        <div class="chips">${[[1, 'promise_tomorrow'], [3, 'promise_3d'], [7, 'promise_week']].map(([n, k]) => `<button type="button" data-days="${n}">${t(k)}</button>`).join('')}</div>
        <label>${t('note')}<input name="note" maxlength="200" value="${esc(p ? p.note : '')}" placeholder="${t('promise_note_ph')}"></label>
        <div class="err"></div>
        <div class="dlg-foot"><button type="button" data-close>${t('cancel')}</button><button class="primary">${t('save')}</button></div>`,
      onOpen(f) { $$('[data-days]', f).forEach((b) => (b.onclick = () => { f.at.value = toDateInput(Date.now() + +b.dataset.days * 86400000); })); },
      async onSubmit(f) {
        const at = new Date(f.at.value + 'T12:00:00').getTime();
        if (!Number.isFinite(at)) throw new Error(t('promise_pick_date'));
        await call('svc.setPromise', { id: c.id, at, amount: M.toPaisa(f.amount.value || '0') || 0, note: f.note.value });
        toast(t('saved'));
        showCustomer(c.id, false, false); reloadCustomers();
      },
    });
  }

  // ---------- "not this person": the camera put the wrong name on someone ----------
  function notThisPersonDialog(c) {
    const info = vision && vision.forCorrection ? vision.forCorrection(c.id) : {};
    const lv = S.lastVisit.get(c.id);
    const visitId = lv && Date.now() - lv.at < 15 * 60000 ? lv.visitId : null;
    const list = (q) => S.customers.filter((x) => x.id !== c.id && (!q || FLTextMatch.matchPerson(q, x.name, x.phone))).slice(0, 30)
      .map((x) => `<button type="button" class="pick-row" data-right="${esc(x.id)}">${avatar(x)}<span><b>${esc(x.name)}</b><br><small class="muted">${esc(x.phone || '')}</small></span></button>`).join('') || `<div class="empty">${t('no_matches')}</div>`;
    const done = async (rightId) => {
      try {
        const r = await call('svc.correctRecognition', { wrongId: c.id, rightId: rightId || null, visitId, learned: info.learned, code: info.code, kind: info.kind });
        if (vision && vision.corrected) vision.corrected(c.id, info.code);
        accCount('corr');
        S.lastVisit.delete(c.id); S.lastVisitCall.delete(c.id);
        closeDialog();
        S.live = false;
        toast(rightId ? (r.taught ? t('corr_taught', { name: (S.byId.get(rightId) || {}).name || '' }) : t('corr_moved')) : t('corr_noted'));
        await reloadCustomers();
        if (rightId) showCustomer(rightId, false, false); else { S.current = null; S.detail = null; renderDetail(); }
      } catch (e) { toast(e.message, 'bad'); }
    };
    openDialog({
      html: `<h2>${t('corr_title', { name: esc(c.name) })}</h2><p class="muted">${t('corr_help')}</p>
        <input type="search" name="q" placeholder="${t('search')}" autocomplete="off">
        <div class="pick-list" id="corrList">${list('')}</div>
        <div class="actions"><button type="button" data-right="">${t('corr_someone_new')}</button><button type="button" data-right="" data-unknown="1">${t('corr_dont_know')}</button></div>
        <div class="dlg-foot"><button type="button" data-close>${t('cancel')}</button></div>`,
      onOpen(f) {
        f.q.oninput = () => { $('#corrList').innerHTML = list(f.q.value.trim().toLowerCase()); };
        f.addEventListener('click', (e) => { const b = e.target.closest('[data-right]'); if (b) done(b.dataset.right); });
      },
    });
  }

  // ---------- the day in one look ----------
  async function daySummaryDialog(back = 0) {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0); d0.setDate(d0.getDate() - back);
    const sum = await call('svc.daySummary', { from: d0.getTime(), to: d0.getTime() + 86400000 });
    const row = (x, extra) => `<tr><td><button type="button" class="linkish" data-sumopen="${esc(x.id)}">${esc(x.name)}</button><br><small class="muted">${extra}</small></td><td class="num plus">${fmt(x.due)}</td>
      <td>${can('sms.send') ? `<button type="button" data-remind1d="${esc(x.id)}" title="${t('due_reminder')}" aria-label="${t('due_reminder')}">${li('<path d="M4 5h16v11H8l-4 3.500z"/>')}</button>` : ''}</td></tr>`;
    openDialog({
      wide: true,
      html: `<h2>${t(back ? 'summary_yesterday' : 'summary_today')}</h2>
        <div class="cards">${[[sum.passed.length, t('sum_passed')], [fmt(sum.passedDue), t('sum_passed_due')], [sum.came, t('sum_came')], [fmt(sum.received), t('sum_received')]].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('')}</div>
        ${sum.missed.length ? `<h4>${t('sum_missed')}</h4><table><tbody>${sum.missed.map((x) => row(x, t('promise_missed_on', { date: fmtDay(x.at) }))).join('')}</tbody></table>` : ''}
        <h4>${t('sum_passed_list')}</h4>${sum.passed.length ? `<table><tbody>${sum.passed.map((x) => row(x, t(x.passes === 1 ? 'passed_today_1' : 'passed_today', { n: x.passes }))).join('')}</tbody></table>` : `<p class="muted">${t('sum_none')}</p>`}
        <div class="dlg-foot"><button type="button" id="sumOther">${t(back ? 'summary_today' : 'summary_yesterday')}</button><button type="button" class="primary" data-close>${t('close')}</button></div>`,
      onOpen(f) {
        $('#sumOther').onclick = () => daySummaryDialog(back ? 0 : 1);
        f.addEventListener('click', (e) => {
          const o = e.target.closest("[data-sumopen]"); if (o) { closeDialog(); setTab("customers"); showCustomer(o.dataset.sumopen, false, false); return; }
          const b = e.target.closest('[data-remind1d]'); if (b) { const c = S.byId.get(b.dataset.remind1d); if (c) smsDialog(c); }
        });
      },
    });
  }
  // at the time the owner chose (default 21:00): a notification with the day's passers-by who owe money
  setInterval(async () => {
    try {
      const rs = S.app && S.app.local && S.app.local.recognition;
      if (!rs || rs.summaryAt === 'off' || !fl.notify) return;
      const [h, m] = String(rs.summaryAt || '21:00').split(':').map(Number);
      const at = new Date(Date.now()); at.setHours(h || 0, m || 0, 0, 0);
      const key = dayKey(Date.now());
      if (Date.now() < at.getTime() || Date.now() - at.getTime() > 3 * 3600000 || localStorage.getItem('fl.summaryDay') === key) return;
      const d0 = new Date(Date.now()); d0.setHours(0, 0, 0, 0);
      const sum = await fl.call('svc.daySummary', { from: d0.getTime(), to: d0.getTime() + 86400000 });
      localStorage.setItem('fl.summaryDay', key);
      if (!sum.passed.length && !sum.missed.length) return;
      const body = amountsHidden() ? t('notif_summary_hidden', { n: sum.passed.length }) : t('notif_summary', { n: sum.passed.length, amount: fmt(sum.passedDue), names: sum.passed.slice(0, 3).map((x) => x.name).join(', ') }) + (sum.missed.length ? ' · ' + t('notif_summary_missed', { n: sum.missed.length }) : '');
      fl.notify({ title: t('summary_today'), body, customerId: '' });
    } catch (e) {}
  }, 60000);

  // one handler for every WhatsApp / SMS reminder link: the phone app opens them through Android
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-remind]');
    if (!a) return;
    const url = a.getAttribute('href') || '';
    if (!url || url === '#') { e.preventDefault(); return; }
    if (NATIVE || OFFLINE) {
      e.preventDefault();
      fl.call('open.url', { url }).catch((er) => { const m = String(er.message || er); if (m.includes('no_app')) toast(t('no_app_for_link')); else try { window.open(url, '_blank', 'noopener'); } catch (x) {} });
    }
    fl.call('svc.logReminder', { id: a.dataset.remind, via: a.dataset.via }).then(() => { const c = S.byId.get(a.dataset.remind); if (c) c.reminded_at = Date.now(); a.classList.add('done'); }).catch(() => {});
  });
  // ---------- due reminders: call or message ----------
  const li = (d, size = 18) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const P_PHONE = '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>';
  const P_MSG = '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>';
  const P_CAL = '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>';
  const P_MISSED = '<path d="m22 2-6 6"/><path d="m16 2 6 6"/>' + P_PHONE;
  const P_CASH = '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01"/><path d="M18 12h.01"/>';
  // The official WhatsApp logo is put here by the build when its file is present (offline/assets/whatsapp-logo.svg
  // or .png, taken unchanged from WhatsApp's brand resources). Without the file the button shows the word only.
  const WA_LOGO = '__WA_LOGO_DATA__';
  const waLogo = () => (WA_LOGO && WA_LOGO.indexOf('data:') === 0 ? `<img class="wa-logo" src="${WA_LOGO}" alt="">` : '');
  const telLink = (phone) => { const n = FLPhone.normalizeBD(phone); return n ? `tel:+${n}` : ''; };
  const localNumber = (phone) => { const n = FLPhone.normalizeBD(phone); return n ? '0' + n.slice(3) : ''; };
  const validMobile = (v) => { const n = FLPhone.normalizeBD(v); return n && /^8801[3-9]\d{8}$/.test(n) ? n : ''; };
  const sameDay = (a, b) => { const x = new Date(a), y = new Date(b); return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate(); };
  /** The small tags under a customer's name: an open promise, or "called today, no answer". */
  function dueTags(c) {
    if (!c || !(c.due > 0)) return '';
    const out = [];
    if (!c.quick && overLimit(c)) out.push(`<span class="dtag overlim">${t('over_limit_tag')}</span>`);
    if (c.promise_at) out.push(c.promise_at < Date.now() ? `<span class="dtag missed">${t('promise_missed')}</span>` : `<span class="dtag promise">${li(P_CAL, 14)}${t('promised_by', { date: fmtDay(c.promise_at) })}</span>`);
    if (c.no_answer_at && sameDay(c.no_answer_at, Date.now())) out.push(`<span class="dtag noans">${li(P_MISSED, 14)}${t('called_no_answer')}</span>`);
    return out.length ? `<div class="dtags">${out.join('')}</div>` : '';
  }

  const CALL_KEY = 'fl.lastCall', CALL_WINDOW = 30 * 60000;
  const lastCall = () => { try { return JSON.parse(localStorage.getItem(CALL_KEY) || 'null'); } catch (e) { return null; } };
  const setLastCall = (v) => { try { if (v) localStorage.setItem(CALL_KEY, JSON.stringify(v)); else localStorage.removeItem(CALL_KEY); } catch (e) { /* private mode */ } };
  /** Open the phone's dialer with the customer's number typed in. The app never places the call itself. */
  async function callCustomer(c) {
    const url = telLink(c.phone);
    if (!url) return reminderDialogOffline(c);
    setLastCall({ id: c.id, at: Date.now(), left: false });
    try { if (NATIVE || OFFLINE) await fl.call('open.url', { url }); else window.location.href = url; }
    catch (er) { setLastCall(null); toast(String(er.message || er).includes('no_app') ? t('no_app_for_link') : (er.message || String(er)), 'bad'); return; }
    fl.call('svc.logCall', { id: c.id, result: 'dialer' }).catch(() => {});
  }
  // back from the dialer: ask once what happened (the app cannot know whether the call connected)
  function callLeft() { const lc = lastCall(); if (lc && !lc.left) setLastCall({ ...lc, left: true }); }
  function callReturned() {
    const lc = lastCall();
    if (!lc || !lc.left) return;
    if (Date.now() - lc.at > CALL_WINDOW) return setLastCall(null);
    if (document.hidden || !S.app || !S.app.me || S.app.locked || S.screen !== 'main') return; // asked once the app is in front and unlocked
    const c = S.byId.get(lc.id);
    setLastCall(null); // once
    if (c) afterCallSheet(c);
  }
  document.addEventListener('visibilitychange', () => (document.hidden ? callLeft() : setTimeout(callReturned, 350)));
  // how tall the bottom tab bar is, so floating buttons sit just above it
  function navHeight() { const n = $('#nav'); if (n && PHONE) document.documentElement.style.setProperty('--navh', Math.max(0, Math.round(window.innerHeight - n.getBoundingClientRect().top)) + 'px'); }
  window.addEventListener('resize', navHeight);
  // the on-screen keyboard: floating buttons step aside while it is up
  if (window.visualViewport) {
    let tallest = window.visualViewport.height;
    window.visualViewport.addEventListener('resize', () => { const h = window.visualViewport.height; if (h > tallest) tallest = h; document.documentElement.classList.toggle('kb', h < tallest - 140); });
  }
  window.addEventListener('blur', callLeft);
  window.addEventListener('focus', () => setTimeout(callReturned, 350));

  function afterCallSheet(c) {
    closeDialog();
    const old = $('#callSheet'); if (old) old.remove();
    const wrap = document.createElement('div');
    wrap.id = 'callSheet'; wrap.className = 'sheet-back';
    document.body.appendChild(wrap);
    const close = () => wrap.remove();
    wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); }); // a tap outside: nothing is saved
    const opt = (key, cls, icon, title, sub) => `<button type="button" class="call-opt" data-o="${key}"><span class="co-ic ${cls}">${li(icon, 20)}</span><span class="co-tx"><b>${title}</b><small>${sub}</small></span></button>`;
    let amtText = M.toInputString(c.due);
    const step1 = () => {
      wrap.innerHTML = `<div class="sheet"><h2>${t('called_title', { name: esc(c.name) })}</h2><p class="muted">${t('called_sub')}</p>
        ${opt('promised', 'amber', P_CAL, t('call_promised'), t('call_promised_sub'))}
        ${opt('no_answer', 'red', P_MISSED, t('call_no_answer'), t('call_no_answer_sub'))}
        ${opt('paying', 'green', P_CASH, t('call_paying'), t('call_paying_sub'))}
        <button type="button" class="sheet-skip" data-o="skip">${t('skip')}</button></div>`;
      $$('[data-o]', wrap).forEach((b) => (b.onclick = async () => {
        const o = b.dataset.o;
        if (o === 'skip') return close();
        if (o === 'promised') return step2();
        if (o === 'no_answer') {
          try { await fl.call('svc.logCall', { id: c.id, result: 'no_answer' }); c.no_answer_at = Date.now(); toast(t('call_noted')); } catch (e) { toast(e.message, 'bad'); }
          close(); afterCallRefresh(c); return;
        }
        fl.call('svc.logCall', { id: c.id, result: 'paying' }).catch(() => {});
        close(); paymentDialog(c, c.due);
      }));
    };
    const step2 = () => {
      const day = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); return d.getTime() + n * DAY; };
      let at = day(3), sel = '3';
      const draw = () => {
        const chip = (k, label) => `<button type="button" data-d="${k}" class="${sel === k ? 'on' : ''}">${label}</button>`;
        wrap.innerHTML = `<div class="sheet"><h2>${t('call_when')}</h2>
          <div class="call-chips">${chip('1', t('promise_tomorrow'))}${chip('3', t('promise_3d'))}${chip('7', t('promise_week'))}${chip('pick', t('promise_pick_date'))}</div>
          ${sel === 'pick' ? `<input type="date" id="callDate" value="${toDateInput(at)}" min="${toDateInput(Date.now())}">` : ''}
          <div class="call-date">${fmtDate(at, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
          <label>${t('call_amount')}<input id="callAmt" inputmode="decimal" value="${esc(amtText)}"></label>
          <div class="err" id="callErr"></div>
          <div class="dlg-foot"><button type="button" id="callBack">${t('back_btn')}</button><button type="button" class="primary" id="callSave">${t('call_save')}</button></div></div>`;
        const keep = () => { amtText = $('#callAmt').value; };
        $$('[data-d]', wrap).forEach((b) => (b.onclick = () => { keep(); sel = b.dataset.d; if (sel !== 'pick') at = day(+sel); draw(); }));
        const di = $('#callDate'); if (di) di.onchange = () => { const v = new Date(di.value + 'T12:00:00').getTime(); if (Number.isFinite(v)) { keep(); at = v; draw(); } };
        $('#callBack').onclick = () => { keep(); step1(); };
        $('#callSave').onclick = async () => {
          try {
            // the same promise feature as "Promise" on the customer page
            await fl.call('svc.setPromise', { id: c.id, at, amount: M.toPaisa($('#callAmt').value || '0') || 0, note: '' });
            await fl.call('svc.logCall', { id: c.id, result: 'promised' }).catch(() => {});
            toast(t('saved')); close(); afterCallRefresh(c);
          } catch (e) { $('#callErr').textContent = e.message || String(e); }
        };
      };
      draw();
    };
    step1();
  }
  async function afterCallRefresh(c) {
    await reloadCustomers();
    if (S.tab === 'reports') renderReports();
    if (S.current === c.id) showCustomer(c.id, false, false);
  }

  /** "Remind": call the customer, or send the reminder by SMS / WhatsApp. Fixes a missing number on the spot. */
  async function reminderDialogOffline(c) {
    const lang0 = (S.settings && S.settings.sms.lang) || 'bn';
    let p = null;
    try { p = await fl.call('svc.smsPreview', { customerId: c.id, lang: lang0 }); } catch (e) { p = null; } // staff who may not send reminders can still call
    const has = !!validMobile(c.phone), off = has ? '' : ' off';
    openDialog({
      html: `<h2>${t('remind_title', { name: esc(c.name) })}</h2>
        <div class="rm-due"><span>${t('amount_due')}</span><b>${amt(c.due)}</b></div>
        ${has ? `<div class="rm-num"><span class="muted">${t('phone')}</span><b>${fmtPhone(c.phone)}</b></div>`
    : `<div class="bio-msg">${t('rm_no_number')}</div>
           <label>${t('rm_add_number')}<input id="rmPhone" inputmode="tel" autocomplete="off" placeholder="01XXXXXXXXX" maxlength="20" value="${esc(c.phone || '')}"></label>
           <div class="err" id="rmErr"></div><button type="button" class="primary rm-save" id="rmSave">${t('rm_save_number')}</button>`}
        <button type="button" class="primary rm-call${off}" id="rmCall" ${has ? '' : 'disabled'}>${li(P_PHONE, 20)}<span>${t('call_big')}</span></button>
        <small class="muted rm-help">${t('call_help')}</small>
        ${p ? `<div class="bio-or"><span>${t('rm_or_message')}</span></div>
        <div class="rm-tones" role="radiogroup" aria-label="${t('rm_tone')}">${['soft', 'normal', 'urgent'].map((k) => `<button type="button" role="radio" class="chip rm-tone${k === p.tone ? ' on' : ''}" data-tone="${k}" aria-checked="${k === p.tone}">${t('rm_tone_' + k)}</button>`).join('')}</div>
        <div class="rm-opts"><label>${t('lang')}<select name="lang"><option value="bn">বাংলা</option><option value="en">English</option></select></label>
          <label>${t('rm_honor')}<select name="honor"><option value="bhai">ভাই</option><option value="apa">আপা</option></select></label></div>
        <label><textarea name="message" rows="4" maxlength="700">${esc(p.text)}</textarea></label>
        <div class="sms-count" id="smsCount" aria-live="polite"></div>
        <div class="rm-two"><a class="btnlink${off}" id="smsGo" data-remind="${esc(c.id)}" data-via="sms">${li(P_MSG)}<span>${t('sms_word')}</span></a><a class="btnlink${off}" id="waGo" target="_blank" rel="noopener" data-remind="${esc(c.id)}" data-via="wa">${waLogo()}<span>WhatsApp</span></a></div>
        <small class="muted rm-help">${t('wa_needs_net')}</small>` : ''}
        <button type="button" class="outline rm-pic" id="rmPic">${li('<rect x="3.500" y="4.500" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.700"/><path d="m20.500 16-5-5-8 8.500"/>', 20)}<span>${t('share_as_picture')}</span></button>
        <button type="button" class="rm-close" data-close>${t('close')}</button>`,
      onOpen(f) {
        if (p) {
          f.lang.value = lang0; f.honor.value = p.honor || 'bhai';
          let tone = p.tone || 'normal';
          const upd = () => {
            const w = has ? waLink(c.phone, f.message.value) : '', m = has ? smsLink(c.phone, f.message.value) : ''; $('#waGo').href = w || '#'; $('#smsGo').href = m || '#';
            smsCounter($('#smsCount'), f.message.value);
          };
          f.message.oninput = upd; upd();
          const again = async () => { const q = await call('svc.smsPreview', { customerId: c.id, lang: f.lang.value, tone }); f.message.value = q.text; upd(); };
          f.lang.onchange = again;
          f.honor.onchange = async () => { await call('svc.smsHonor', { customerId: c.id, honor: f.honor.value }); again(); };
          $$('.rm-tone', f).forEach((b) => (b.onclick = () => { tone = b.dataset.tone; $$('.rm-tone', f).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); }); again(); }));
        }
        $('#rmCall').onclick = () => { if (has) callCustomer(c); };
        $('#rmPic').onclick = () => shareKhataDialog(c);
        const sv = $('#rmSave');
        if (sv) {
          const save = async () => {
            const n = validMobile($('#rmPhone').value.trim());
            if (!n) { $('#rmErr').textContent = t('rm_bad_number'); return; }
            try { await fl.call('svc.updateCustomer', { id: c.id, phone: '0' + n.slice(3) }); }
            catch (e) { $('#rmErr').textContent = e.message || String(e); return; }
            c.phone = '0' + n.slice(3);
            reloadCustomers();
            reminderDialogOffline(c); // the same screen, now with the number
          };
          sv.onclick = save;
          $('#rmPhone').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } };
        }
      },
    });
  }
  /** "৬৯/৭০ অক্ষর · ১টি SMS" in green; amber once it takes 2 or more SMS (Bangla 70 / 67 per part, English 160 / 153). */
  function smsCounter(el, text) {
    if (!el) return;
    const s = FLPhone.smsParts(text || '');
    el.textContent = t('sms_count', { len: digits(s.length), cap: digits(s.cap), parts: digits(s.parts) });
    el.classList.toggle('multi', s.parts > 1);
  }
  async function smsDialog(c) {
    if (OFFLINE) return reminderDialogOffline(c);
    const lang0 = (S.settings && S.settings.sms.lang) || 'bn';
    const p = await call('svc.smsPreview', { customerId: c.id, lang: lang0 });
    openDialog({
      html: `<h2>${t('sms_title', { name: esc(c.name) })}</h2>
        ${!p.valid ? `<div class="banner bad">${t('sms_no_phone')}</div>` : ''}${p.optOut ? `<div class="banner bad">${t('sms_opted_out')}</div>` : ''}
        <div class="grid2"><label>${t('phone')}<input value="${esc(p.phone || '')}" readonly></label>
        <label>${t('lang')}<select name="lang"><option value="bn">বাংলা</option><option value="en">English</option></select></label></div>
        <label><textarea name="message" rows="4" maxlength="700">${esc(p.text)}</textarea></label>
        <small class="muted" id="smsInfo"></small>${foot(t('sms_send'))}`,
      onOpen(f) {
        f.lang.value = lang0;
        const info = () => smsCounter($('#smsInfo'), f.message.value);
        f.message.oninput = info; info();
        f.lang.onchange = async () => { const q = await call('svc.smsPreview', { customerId: c.id, lang: f.lang.value }); f.message.value = q.text; info(); };
        if (!p.valid || p.optOut) $('.dlg-foot button.primary', f).disabled = true;
      },
      async onSubmit(f) {
        const r = await call('svc.sendSms', { customerId: c.id, message: f.message.value }, { quiet: true });
        toast(t('sms_queued'));
        if (r.warnRecent) toast(t('sms_recent'));
        fl.call('sync.now').catch(() => {});
      },
    });
  }

  // ---------- printing ----------
  async function printHtml(html, paper) {
    try { await fl.call('print.html', { html, paper }); } catch (e) { toast(e.message, 'bad'); }
  }
  async function printEntry(id) {
    try {
      const data = await fl.call('svc.getEntry', { id });
      const paper = S.app.local.printer.paper || '80mm';
      if (paper === '58mm' || paper === '80mm') {
        // thermal printers mostly have no Bangla font: the whole receipt goes as one picture (Noto Sans
        // Bengali drawn here, 384 / 576 dots wide), never as printer text
        const png = await thermalReceipt(data, paper);
        await printHtml(thermalPage(png, paper), paper);
        return;
      }
      await printHtml(Receipts.receipt({ data, shop: S.settings.shop, paper, t, fmt, fmtDate, fmtNum, toWords: M.toWords }), paper);
    } catch (e) { toast(e.message, 'bad'); }
  }
  /** The print page for a receipt picture: nothing but the picture, at the paper's width. */
  const thermalPage = (png, paper) => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>@page{size:${paper === '58mm' ? '58mm' : '80mm'} auto;margin:0}html,body{margin:0;padding:0;background:#fff}
    img{display:block;width:${paper === '58mm' ? '48mm' : '72mm'};margin:0 auto;image-rendering:pixelated}</style></head><body><img src="${png}" alt=""></body></html>`;
  /**
   * A receipt as a black-and-white picture for a 58 mm (384 dots) or 80 mm (576 dots) thermal printer:
   * shop, address / phone, "৬ ডিসেম্বর ২০২৬ · সকাল ৯:৪২", items with quantity and price, মোট, বাকি খাতায়,
   * মোট পাওনা, and the shop's own footer ("ধন্যবাদ, আবার আসবেন"). Returns a PNG data URL.
   */
  async function thermalReceipt(d, paper) {
    try { if (document.fonts) { await Promise.all([document.fonts.load('400 20px "Noto Sans Bengali"', 'বাংলা'), document.fonts.load('700 20px "Noto Sans Bengali"', 'বাংলা'), document.fonts.load('700 20px Inter', 'A')]); await document.fonts.ready; } } catch (er) { /* system font */ }
    const e = d.entry, shop = S.settings.shop || {}, items = e.type === 'sale' ? e.items || [] : [];
    const W = paper === '58mm' ? 384 : 576, P = paper === '58mm' ? 6 : 12, k = W / 384;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = 4000;
    const x = cv.getContext('2d');
    const F = (w, sz) => `${w} ${Math.round(sz * k)}px "Noto Sans Bengali", Inter, sans-serif`;
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, cv.height); x.fillStyle = '#000'; x.textBaseline = 'alphabetic';
    let y = 0;
    // text that does not fit is wrapped onto the next line (never cut)
    const wrap = (str, font, max) => { x.font = font; const out = []; let cur = ''; for (const w of String(str || '').split(/\s+/)) { const tryS = cur ? cur + ' ' + w : w; if (x.measureText(tryS).width <= max || !cur) cur = tryS; else { out.push(cur); cur = w; } } if (cur) out.push(cur); return out; };
    const center = (str, font, lh) => { for (const l of wrap(str, font, W - 2 * P)) { y += lh * k; x.font = font; x.textAlign = 'center'; x.fillText(l, W / 2, y); } x.textAlign = 'left'; };
    const pair = (l, v, font, lh) => { const vf = font; x.font = vf; const vw = x.measureText(v).width; const ls = wrap(l, font, W - 2 * P - vw - 10 * k); ls.forEach((ln, i) => { y += lh * k; x.font = font; x.textAlign = 'left'; x.fillText(ln, P, y); if (i === 0) { x.textAlign = 'right'; x.fillText(v, W - P, y); } }); x.textAlign = 'left'; };
    const dash = () => { y += 10 * k; x.save(); x.setLineDash([6 * k, 4 * k]); x.lineWidth = Math.max(1, Math.round(1.5 * k)); x.beginPath(); x.moveTo(P, y); x.lineTo(W - P, y); x.stroke(); x.restore(); y += 4 * k; };
    // the logo on top, in black (icon_mono_black)
    if (BRAND_SVG.mono) {
      try {
        const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(BRAND_SVG.mono);
        await (im.decode ? im.decode() : new Promise((ok, no) => { im.onload = ok; im.onerror = no; }));
        const sz = Math.round(64 * k); y += 6 * k; x.drawImage(im, (W - sz) / 2, y, sz, sz); y += sz;
      } catch (err) { /* no logo: the receipt still prints */ }
    }
    center(shop.name || (S.app.shop && S.app.shop.name) || 'FaceLedger', F(700, 26), 34);
    if (shop.address) center(shop.address, F(400, 17), 24);
    if (shop.phone) center(showPhone(shop.phone), F(400, 17), 24);
    dash();
    pair(I18N.fmtStamp(e.created_at), d.no ? t('rc_no', { n: digits(d.no) }) : '', F(400, 17), 26);
    if (d.customer) pair(d.customer.name || t('quick_baki'), '', F(700, 19), 28);
    else if (d.cash) pair(t('cash_sale'), '', F(700, 19), 28);
    if (d.voided) center('— ' + t('voided') + ' —', F(700, 22), 32);
    dash();
    for (const it of items) {
      const amt = fmt(it.taka > 0 ? it.taka : Math.round(it.qty * it.price));
      for (const ln of wrap(itemName({ n: it.name, p: it.product_id }), F(600, 19), W - 2 * P)) { y += 26 * k; x.font = F(600, 19); x.fillText(ln, P, y); }
      pair(`${qtyFmt(it.qty)}${it.unit ? ' ' + unitText(it.unit) : ''} × ${fmt(it.price)}`, amt, F(400, 17), 24);
    }
    if (items.length) dash();
    if (e.type === 'sale') {
      if (e.discount > 0) pair(t('discount'), '− ' + fmt(e.discount), F(400, 18), 26);
      pair(t('rc_total'), fmt(e.total), F(700, 24), 34);
      pair(`${t('rc_paid')} · ${methodName(e.method)}`, fmt(d.cash ? e.total : e.paid), F(400, 18), 26);
      const due = d.cash ? 0 : e.total - e.paid;
      if (due > 0) pair(t('rc_to_khata'), fmt(due), F(700, 19), 28);
    } else pair(e.type === 'payment' ? t('rc_baki_paid') : t('amount'), fmt(e.amount || 0), F(700, 22), 32);
    const owes = d.dueAfter != null ? d.dueAfter : d.customer && d.customer.due; // what they owe after this receipt
    if (d.customer && owes > 0) { dash(); pair(t('rc_total_due'), fmt(owes), F(700, 22), 32); }
    dash();
    const foot = shop.receiptFooter && shop.receiptFooter !== 'ধন্যবাদ / Thank you!' ? shop.receiptFooter : t('rc_footer');
    center(foot, F(400, 18), 28);
    y += 24 * k;
    // only what was drawn, pure black and white (thermal heads print dots, not grey)
    const out = document.createElement('canvas'); out.width = W; out.height = Math.ceil(y);
    const o = out.getContext('2d'); o.drawImage(cv, 0, 0);
    const im = o.getImageData(0, 0, W, out.height), px = im.data;
    for (let i = 0; i < px.length; i += 4) { const v = px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11 < 150 ? 0 : 255; px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255; }
    o.putImageData(im, 0, 0);
    window.__flLastReceipt = { width: W, height: out.height }; // (tests)
    return out.toDataURL('image/png');
  }

  // ---------- b042: History — one list of every sale, baki, payment and return ----------
  S.hist = { range: 'today', from: 0, to: 0, type: 'all', q: '', staff: '', rows: [], days: {}, sum: null, count: 0, more: false, loading: false, seq: 0, back: 'counter', staffList: [] };
  const HIST_TYPES = ['all', 'cash', 'baki', 'received', 'return', 'hidden'];
  const ICON_CAL = '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>';
  const ICON_SRCH = '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>';
  function histRange(r) {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const today = d0.getTime();
    if (r === 'yesterday') return [today - DAY, today];
    if (r === 'week') return [today - ((d0.getDay() + 1) % 7) * DAY, today + DAY]; // the week starts on Saturday
    if (r === 'month') return [new Date(d0.getFullYear(), d0.getMonth(), 1).getTime(), today + DAY];
    if (r === 'custom') return [S.hist.from, S.hist.to];
    return [today, today + DAY];
  }
  const shortDate = (ts) => fmtDate(ts, { day: 'numeric', month: 'short', year: new Date(ts).getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });
  const rangeText = (a, b) => (b - a <= DAY ? shortDate(a) : `${shortDate(a)} – ${shortDate(b - 1)}`);
  /** An item's name in the app's language (the product's Bangla / English name when it is known). */
  // b102: a sale by amount keeps no language of its own — "Sale by amount" / "টাকায় বিক্রি" read in the app's language
  const isAmountName = (n) => n === 'Sale by amount' || n === 'টাকায় বিক্রি'; // (the two stored names, compared only)
  const itemName = (it) => { const p = it.p && (S.catalog || []).find((x) => x.id === it.p); const n = (p && p.name) || it.n || it.name || ''; return isAmountName(n) ? t('amount_sale') : n; };
  const itemsShort = (items, n = 3) => { const l = (items || []).map(itemName).filter(Boolean); return l.slice(0, n).join(', ') + (l.length > n ? '…' : ''); };
  const hTag = (kind, voided) => (voided ? `<span class="htag void">${t('hs_tag_voided')}</span>` : `<span class="htag ${kind}">${t('hs_tag_' + kind)}</span>`);

  /** Open History (from Home, Reports, More or the Cash sales button); o: { range, from, to, type, q } */
  function openHistory(o = {}) {
    if (S.tab !== 'history') S.hist.back = ['counter', 'khata', 'reports', 'settings'].includes(S.tab) ? S.tab : 'counter';
    Object.assign(S.hist, { range: o.range || 'today', type: o.type || 'all', q: o.q || '', staff: '' });
    if (o.from != null) { S.hist.range = 'custom'; S.hist.from = o.from; S.hist.to = o.to; }
    if ($('#dlg') && $('#dlg').open) closeDialog();
    setTab('history');
  }
  function histBack() { setTab(S.hist.back || 'counter'); }

  function renderHistory() {
    const el = $('#v-history'); if (!el) return;
    const H = S.hist;
    setCrumb(t('hs_title'), histBack);
    const chip = (k, on, label) => `<button type="button" data-hr="${k}" class="hchip${on ? ' on' : ''}">${label}</button>`;
    el.innerHTML = `<div class="hv">
      <div class="hv-top" id="hvTop">
        <div class="hv-search"><span class="hv-si">${li(ICON_SRCH, 18)}</span><input id="hvQ" type="search" enterkeyhint="search" autocomplete="off" placeholder="${t('hs_search_ph')}" value="${esc(H.q)}">
          <button type="button" class="hv-x${H.q ? '' : ' hidden'}" id="hvX" aria-label="${t('clear')}">✕</button>
          <button type="button" class="hv-menu hidden" id="hvMenu" aria-label="${t('hs_by_staff')}">⋮</button></div>
        <div class="hv-chips" id="hvRange">${['today', 'yesterday', 'week', 'month'].map((k) => chip(k, H.range === k, t('hs_' + k))).join('')}
          ${chip('custom', H.range === 'custom', li(ICON_CAL, 16) + (H.range === 'custom' ? `<span>${esc(rangeText(H.from, H.to))}</span>` : ''))}</div>
        <div class="hv-chips hv-types" id="hvTypes">${HIST_TYPES.map((k) => `<button type="button" data-ht="${k}" class="hchip t-${k}${H.type === k ? ' on' : ''}${k === 'hidden' && !(H.hiddenCount > 0) && H.type !== 'hidden' ? ' hidden' : ''}">${k === 'hidden' ? t('tx_hidden_chip', { n: digits(H.hiddenCount || 0) }) : t('hs_t_' + k)}</button>`).join('')}</div>
        <div class="hv-staff${H.staff ? '' : ' hidden'}" id="hvStaff"></div>
      </div>
      <div class="hv-list" id="hvList">${'<div class="hv-skel"><i></i><b></b></div>'.repeat(5)}</div>
      <div class="hv-sentinel" id="hvMore"></div>
      <div class="hv-sum" id="hvSum"></div>
    </div>`;
    const q = $('#hvQ');
    let qT = null;
    q.addEventListener('input', () => { $('#hvX').classList.toggle('hidden', !q.value); clearTimeout(qT); qT = setTimeout(() => { H.q = q.value.trim(); loadHistory(true); }, 250); });
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(qT); H.q = q.value.trim(); loadHistory(true); q.blur(); } });
    $('#hvX').onclick = () => { q.value = ''; H.q = ''; $('#hvX').classList.add('hidden'); loadHistory(true); };
    $$('#hvRange [data-hr]').forEach((b) => (b.onclick = () => { if (b.dataset.hr === 'custom') { histCalendar(); return; } H.range = b.dataset.hr; renderHistory(); }));
    $$('#hvTypes [data-ht]').forEach((b) => (b.onclick = () => { H.type = b.dataset.ht; $$('#hvTypes [data-ht]').forEach((x) => x.classList.toggle('on', x === b)); loadHistory(true); }));
    $('#hvMenu').onclick = histStaffPick;
    const top = $('#hvTop'), putTop = () => el.style.setProperty('--hv-top', Math.ceil(top.getBoundingClientRect().height) + 'px');
    if (window.ResizeObserver) { if (S.histRO) S.histRO.disconnect(); S.histRO = new ResizeObserver(putTop); S.histRO.observe(top); }
    putTop();
    if (window.IntersectionObserver) {
      if (S.histIO) S.histIO.disconnect();
      S.histIO = new IntersectionObserver((ents) => { if (ents.some((x) => x.isIntersecting) && H.more && !H.loading && S.tab === 'history') loadHistory(false); }, { rootMargin: '400px 0px' });
      S.histIO.observe($('#hvMore'));
    }
    loadHistory(true);
  }
  async function loadHistory(reset) {
    const H = S.hist;
    if (!reset && (H.loading || !H.more)) return;
    const seq = ++H.seq;
    H.loading = true;
    const [from, to] = histRange(H.range);
    let r;
    try { r = await fl.call('svc.history', { from, to, type: H.type, q: H.q, staffId: H.staff || undefined, offset: reset ? 0 : H.rows.length, limit: 50, tz: new Date().getTimezoneOffset() }); }
    catch (e) { if (seq === H.seq) { H.loading = false; const l = $('#hvList'); if (l && reset) l.innerHTML = `<div class="empty">${esc(e.message || '')} <button type="button" class="linkish" id="hvRetry">${t('try_again')}</button></div>`; const b = $('#hvRetry'); if (b) b.onclick = () => loadHistory(true); } return; }
    if (seq !== H.seq) return; // a newer search took over
    H.loading = false;
    if (reset) { H.rows = []; H.days = r.days; H.sum = r.summary; H.count = r.count; H.staffList = r.staff || []; H.hiddenCount = r.hiddenCount || 0; }
    H.rows = H.rows.concat(r.rows); H.more = r.more;
    if (r.rem) S.remMap = r.rem; // (b100)
    drawHistory();
    window.__flHistory = { count: H.count, shown: H.rows.length, sum: H.sum, ids: H.rows.map((x) => x.id), more: H.more }; // (tests)
    // one more page straight away if the list does not fill the screen yet
    if (H.more) { const m = $('#hvMore'); if (m && m.getBoundingClientRect().top < window.innerHeight + 300) setTimeout(() => loadHistory(false), 0); }
  }
  function histDayHead(day) {
    const H = S.hist, d = new Date(day + 'T00:00:00'), ts = d.getTime();
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const rel = ts === d0.getTime() ? t('hs_today_cap') : ts === d0.getTime() - DAY ? t('hs_yesterday_cap') : ts === d0.getTime() - 2 * DAY ? t('day_before_yesterday') : '';
    const label = fmtDate(ts, { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() !== d0.getFullYear() ? 'numeric' : undefined });
    const s = H.days[day];
    return `<div class="hv-dh"><span>${rel ? `<b>${rel}</b> · ` : ''}${esc(label)}</span>${s && s.count ? `<span class="hv-ds">${t('hs_day_sales', { a: amountsHidden() ? '•••' : fmt(s.sales), n: digits(s.count) })}</span>` : ''}</div>`;
  }
  function histRow(x) {
    const c = x.customerId ? S.byId.get(x.customerId) : null;
    const tile = x.cash ? `<span class="av sm ht-cash">৳</span>` : x.quick && !x.name ? `<span class="av sm ht-quick">?</span>` : avatar(c || { name: x.name }, 'av sm');
    const who = x.cash ? t('cash_sale') : x.name ? x.name : x.tag ? t('hs_quick_tag', { tag: x.tag }) : t('quick_baki');
    const time = fmtTime(x.at);
    const hidTag = x.hidden && !x.voided ? ` <span class="hv-hid">${t('tx_hidden')}</span>` : ''; // (b087)
    const showBtn = x.hidden && !x.voided && S.hist.type === 'hidden' ? `<button type="button" class="hv-show" data-hshow="${esc(x.id)}">${t('tx_show_home')}</button>` : '';
    let sub;
    if (x.type === 'payment') sub = [t('hs_baki_received'), methodName(x.method), time].join(' · ');
    else if (x.type === 'return') sub = [t('hs_return'), itemsShort(x.items, 2), time].filter(Boolean).join(' · ');
    else if (x.type === 'adjust') sub = [x.note === '#change-back' ? t('tx_change_back') : x.amount > 0 && x.kind === 'baki' ? t('hs_baki_added') : t('tx_adjust'), time].join(' · ');
    else sub = [itemsShort(x.items, 3), time].filter(Boolean).join(' · ');
    if (x.name && x.tag && x.quick === false && x.movedTo) sub = t('hs_quick_tag', { tag: x.tag }) + ' · ' + sub;
    // b073: a payment: blue ✓, "বাকি আদায় · <who>", "টাকা পেলাম · <time>"; a baki entry: only what is left of it
    if (x.type === 'payment' && !x.voided) {
      return `<button type="button" class="hrow pay" data-he="${esc(x.id)}">${payAv()}<span class="hr-m"><b>${esc(t('bk_pay_title'))} · ${esc(x.quick && !x.name ? x.tag || t('quick_baki') : who)}${hidTag}</b><small>${esc([t('bk_pay_sub'), x.method && x.method !== 'cash' ? methodName(x.method) : '', time].filter(Boolean).join(' · '))}</small></span>
      <span class="hr-r"><span class="hr-a k-received">${amountsHidden() ? '•••' : '+' + fmt(x.amount)}</span></span></button>`;
    }
    if (x.bk && !x.voided) {
      const part = bkSub(x.bk);
      return `<div role="button" tabindex="0" class="hrow bkrow${x.bk.left > 0 ? ' open' : ' done'}" data-he="${esc(x.id)}" data-bkh="1">${tile}<span class="hr-m"><b>${esc(who)}${hidTag}</b><small>${esc(part ? part : sub)}</small></span>
      ${voiceCell(x.vid, x.vms)}${showBtn ? `<span class="hr-r">${bkRight(x.bk)}${showBtn}</span>` : bkRight(x.bk, x)}</div>`;
    }
    const money = amountsHidden() ? '•••' : (x.kind === 'received' ? '+' : '') + fmt(x.amount);
    return `<div role="button" tabindex="0" class="hrow${x.voided ? ' voided' : ''}" data-he="${esc(x.id)}">${tile}<span class="hr-m"><b>${esc(who)}${hidTag}</b><small>${esc(sub)}</small></span>
      ${x.voided ? '' : voiceCell(x.vid, x.vms)}<span class="hr-r"><span class="hr-a k-${x.voided ? 'void' : x.kind}">${money}</span>${showBtn || hTag(x.kind, x.voided)}</span></div>`;
  }
  function drawHistory() {
    const H = S.hist, list = $('#hvList'); if (!list) return;
    { const hc = $('#hvTypes [data-ht="hidden"]'); if (hc) { hc.textContent = t('tx_hidden_chip', { n: digits(H.hiddenCount || 0) }); hc.classList.toggle('hidden', !(H.hiddenCount > 0) && H.type !== 'hidden'); } } // (b087)
    if (!H.rows.length) {
      const filtered = H.type !== 'all' || H.q || H.staff;
      list.innerHTML = `<div class="empty hv-empty"><span class="ico">${li(ICON_SRCH, 44)}</span><b>${t('hs_empty')}</b>
        <div class="row-btns">${filtered ? `<button type="button" class="outline" id="hvClear">${t('hs_clear')}</button>` : ''}${H.q && H.range !== 'all' ? `<button type="button" class="ghost" id="hvAll">${t('hs_search_all')}</button>` : ''}</div></div>`;
      const cl = $('#hvClear'); if (cl) cl.onclick = () => { H.type = 'all'; H.q = ''; H.staff = ''; renderHistory(); };
      const al = $('#hvAll'); if (al) al.onclick = () => { H.range = 'custom'; H.from = 0; H.to = Date.now() + DAY; renderHistory(); };
    } else {
      let html = '', cur = '';
      for (const x of H.rows) {
        if (x.day !== cur) { if (cur) html += '</div>'; cur = x.day; html += `<div class="hv-day">${histDayHead(x.day)}`; }
        html += histRow(x);
      }
      list.innerHTML = html + '</div>' + (H.more ? '<div class="hv-loading">…</div>' : '');
      $$('[data-he]', list).forEach((b) => (b.onclick = (ev) => { const sh = ev.target.closest('[data-hshow]'); if (sh) { ev.stopPropagation(); txHideNow(sh.dataset.hshow, false); return; } const x = b.dataset.bkh && H.rows.find((y) => y.id === b.dataset.he); if (x && collectFromRow(x, x.id)) return; entrySheet(b.dataset.he); }));
      if (H.type === 'hidden') list.insertAdjacentHTML('beforeend', `<p class="hv-hidnote">${t('tx_show_note')}</p>`);
      loadProdPhotos(list);
    }
    rmApplyFlash(); // (b100)
    const s = H.sum || { sales: 0, cash: 0, baki: 0, received: 0 }, m = (v) => (amountsHidden() ? '•••' : fmt(v));
    $('#hvSum').innerHTML = `<div class="hs-main"><span>${t('hs_sales_total')}<small>${esc(H.range === 'custom' ? rangeText(H.from, H.to) : t('hs_' + H.range))}${H.count ? ' · ' + t(H.count === 1 ? 'hs_n_entry' : 'hs_n_entries', { n: digits(H.count) }) : ''}</small></span><b>${m(s.sales)}</b></div>
      <div class="hs-split"><span class="c"><i></i>${t('cash')} <b>${m(s.cash)}</b></span><span class="b"><i></i>${t('baki')} <b>${m(s.baki)}</b></span><span class="r"><i></i>${t('hs_t_received')} <b>${m(s.received)}</b></span></div>`;
    const menu = $('#hvMenu'); if (menu) menu.classList.toggle('hidden', !(H.staffList.length > 1));
    const st = $('#hvStaff');
    if (st) { const who = H.staffList.find((x) => x.id === H.staff); st.classList.toggle('hidden', !who); st.innerHTML = who ? `<span>${t('hs_staff_only', { name: esc(who.name) })}</span><button type="button" class="linkish" id="hvStaffX">${t('hs_everyone')}</button>` : ''; const x = $('#hvStaffX'); if (x) x.onclick = () => { H.staff = ''; loadHistory(true); }; }
  }
  function histStaffPick() {
    const H = S.hist;
    openDialog({ sheet: PHONE ? 'up' : false, html: `<h2>${t('hs_by_staff')}</h2><div class="pick-list">${[{ id: '', name: t('hs_everyone') }, ...H.staffList].map((s) => `<button type="button" class="pick-row${H.staff === s.id ? ' on' : ''}" data-sid="${esc(s.id)}">${esc(s.name)}</button>`).join('')}</div><div class="dlg-foot"><span></span><button type="button" data-close>${t('close')}</button></div>`,
      onOpen(f) { $$('[data-sid]', f).forEach((b) => (b.onclick = () => { H.staff = b.dataset.sid; closeDialog(); loadHistory(true); })); } });
  }
  /** 📅: one day, or a from–to range */
  function histCalendar(onPick) {
    const H = S.hist, [a0, b0] = onPick ? [Date.now(), Date.now() + DAY] : histRange(H.range);
    openDialog({ sheet: PHONE ? 'up' : false,
      html: `<h2>${t('hs_pick_dates')}</h2>
        <div class="hv-chips hv-cal-seg"><button type="button" data-cm="one" class="hchip${b0 - a0 <= DAY ? ' on' : ''}">${t('hs_one_day')}</button><button type="button" data-cm="range" class="hchip${b0 - a0 > DAY ? ' on' : ''}">${t('hs_from_to')}</button></div>
        <div class="grid2"><label>${t('from')}<input type="date" name="from" value="${toDateInput(a0)}" max="${toDateInput(Date.now())}"></label><label class="hv-to${b0 - a0 > DAY ? '' : ' hidden'}">${t('to')}<input type="date" name="to" value="${toDateInput(b0 - DAY)}" max="${toDateInput(Date.now())}"></label></div>${foot(t('hs_show'))}`,
      onOpen(f) { $$('[data-cm]', f).forEach((b) => (b.onclick = () => { $$('[data-cm]', f).forEach((x) => x.classList.toggle('on', x === b)); f.querySelector('.hv-to').classList.toggle('hidden', b.dataset.cm !== 'range'); })); },
      onSubmit(f) {
        if (!f.from.value) fail(t('sk_pick_dates'));
        const one = !f.querySelector('.hv-to').offsetParent || f.querySelector('[data-cm=one]').classList.contains('on');
        let a = new Date(f.from.value + 'T00:00:00').getTime(), b = one ? a + DAY : new Date((f.to.value || f.from.value) + 'T00:00:00').getTime() + DAY;
        if (b <= a) [a, b] = [b - DAY, a + DAY];
        if (onPick) { onPick(a, b); return; }
        H.range = 'custom'; H.from = a; H.to = b;
        setTimeout(renderHistory, 0);
      } });
  }

  // ---------- one entry, in detail (tap any row in History, a khata line, …) ----------
  async function entrySheet(id) {
    let d, tl = null;
    try { [d, tl] = await Promise.all([fl.call('svc.entryDetail', { id }), fl.call('svc.entryTimeline', { id }).catch(() => null)]); } catch (e) { toast(e.message, 'bad'); return; }
    const e = d.entry, c = d.customer, m = (v) => fmt(v || 0);
    const voided = !!d.voided || !!d.replaced;
    const title = e.type === 'sale' ? t('hs_sale_no', { n: digits(d.no || '') }) : e.type === 'payment' ? t('hs_baki_received') : e.type === 'return' ? t('hs_return') : e.amount > 0 && e.note !== '#change-back' ? t('hs_baki_added') : e.note === '#change-back' ? t('tx_change_back') : t('tx_adjust');
    const when = `${fmtDate(e.created_at, { weekday: 'short', day: 'numeric', month: 'short' })} · ${fmtTime(e.created_at)}${d.staff ? ' · ' + t('hs_by', { name: d.staff }) : ''}`;
    const cq = c ? S.byId.get(c.id) : null;
    const moved = c && c.movedFrom;
    // b088: one grey box — who + the amount on the first line, then short rows
    const dueTxt = c ? (c.due > 0 ? t('hs_now_owes', { a: m(c.due) }) : c.due < 0 ? t('advance') + ' ' + m(-c.due) : t('no_dues_now')) : '';
    const cname = c ? c.name || (c.tag ? t('hs_quick_tag', { tag: c.tag }) : t('quick_baki')) : '';
    const amt = e.type === 'sale' ? `<b class="eb-amt green">${m(e.total)}</b>` : e.type === 'payment' ? `<b class="eb-amt blue">+${m(e.amount)}</b>`
      : e.type === 'return' ? `<b class="eb-amt">− ${m(e.amount)}</b>` : `<b class="eb-amt ${e.amount > 0 ? 'red' : 'green'}">${e.amount > 0 ? '+' : '− '}${m(Math.abs(e.amount))}</b>`;
    const who = d.cash ? `<div class="eb-who"><span class="av sm ht-cash">৳</span><span class="eb-wm"><b>${t('cash_sale')}</b><small class="muted">${t('hs_no_customer')}</small></span>${amt}</div>`
      : c ? `<div class="eb-who">${c.quick && !c.name ? '<span class="av sm anon q dashed">?</span>' : avatar(cq || { name: c.name }, 'av sm')}<span class="eb-wm"><b>${esc(cname)}</b><small class="${c.due > 0 ? 'plus' : 'minus'}">${c.quick && !c.name && c.tag ? esc(t('quick_baki')) + ' · ' : ''}${dueTxt}</small></span>${amt}</div>`
        : `<div class="eb-who"><span class="eb-wm"><b>${title}</b></span>${amt}</div>`;
    const back = d.returnable || [];
    const its = (e.items || []).map((it, i) => {
      const line = it.taka > 0 ? it.taka : Math.round(it.qty * it.price), ret = (Number(it.qty) || 0) - (back[i] == null ? it.qty : back[i]);
      return `<div class="ed-it eb-r"><span><b>${esc(itemName({ n: it.name, p: it.product_id }))}</b> <small class="muted">${it.taka > 0 ? t('hs_taka_line', { a: fmt(it.taka) }) + ' · ' : ''}${qtyFmt(it.qty)}${/^(pcs?|piece)$/i.test(it.unit || '') ? '' : unitShort(it.unit)} × ${fmt(it.price)}${ret > 0.0005 ? ` · <span class="ed-ret">${t('hs_n_returned', { n: qtyFmt(ret) })}</span>` : ''}</small></span><b>${m(line)}</b></div>`;
    }).join('');
    const gross = (e.items || []).reduce((sm, it) => sm + (it.taka > 0 ? it.taka : Math.round(it.qty * it.price)), 0);
    const row = (l, v, cls = '') => `<div class="sumrow eb-r ${cls}"><span>${l}</span><b>${v}</b></div>`;
    const bal = d.balance ? row(t('hs_balance'), `${m(d.balance.before)} → ${m(d.balance.after)}`, 'ed-bal') : '';
    let body = '';
    if (e.type === 'sale') {
      const due = (e.total || 0) - (e.paid || 0);
      body = `${its ? `<div class="ed-items eb-items">${its}</div>` : ''}
        ${e.discount > 0 || e.roundoff ? row(t('hs_items_total'), m(gross)) : ''}${e.discount > 0 ? row(t('discount'), '− ' + m(e.discount)) : ''}${e.roundoff ? row(t('rep_roundoff'), (e.roundoff > 0 ? '+' : '− ') + m(Math.abs(e.roundoff))) : ''}
        ${(e.discount > 0 || e.roundoff ? row(t('total'), m(e.total), 'ed-big') : '')}
        ${row(`${t('hs_paid_now')} · ${methodName(e.method)}`, m(d.cash ? e.total : e.paid))}
        ${d.cash || due <= 0 ? `<div class="ed-full">${t('hs_paid_full')} ✓</div>` : row(t('hs_added_baki'), m(due), 'ed-red')}
        ${d.returns.length ? d.returns.map((r) => `<button type="button" class="ed-rr eb-r${r.voided ? ' voided' : ''}" data-he="${esc(r.id)}"><span>${t('hs_return')} · ${fmtDate(r.at, { day: 'numeric', month: 'short' })} · ${esc(itemsShort(r.items.map((x) => ({ n: x.name, p: x.product_id }))))}</span><b>− ${m(r.amount)}</b></button>`).join('') : ''}`;
    } else if (e.type === 'payment') {
      body = `${row(t('hs_pay_method'), methodName(e.method))}${e.note && !e.note.startsWith('#') ? row(t('note'), esc(e.note)) : e.note === '#change' ? row(t('note'), t('note_change_kept')) : ''}${bal}`;
    } else if (e.type === 'return') {
      body = `${its ? `<div class="ed-items eb-items">${its}</div>` : ''}${e.refunded > 0 ? row(t('hs_cash_back'), m(e.refunded)) : ''}${(e.amount || 0) - (e.refunded || 0) > 0 ? row(t('hs_off_baki'), '− ' + m(e.amount - (e.refunded || 0)), 'ed-green') : ''}
        ${d.sale ? `<button type="button" class="linkish ed-link" data-he="${esc(d.sale.id)}">${t('hs_from_sale', { n: digits(d.sale.no || '') })} ›</button>` : ''}${bal}`;
    } else {
      body = `${noteText(e.note) && !String(e.note).startsWith('#') ? row(t('note'), esc(noteText(e.note))) : ''}${bal}`;
    }
    const links = c ? `<div class="eb-r eb-links">${c.quick && !c.name && can('customer.edit') ? `<button type="button" class="linkish" id="edName">${t('cs_pill_name')}</button>` : '<span></span>'}<button type="button" class="linkish" id="edKhata">${t('hs_open_khata')} ›</button></div>` : '';
    const vo = d.voice && !voided ? `<div class="ed-voice eb-r">${voiceBar(d.voice.id, d.voice.ms)}${can('customer.edit') ? `<button type="button" class="linkish ed-vdel" id="edVDel">${t('voice_del')}</button>` : ''}</div>` : '';
    const live = !voided && !moved;
    const hasRet = d.returns.some((r) => !r.voided);
    const canEdit = live && e.type === 'sale' && can('entry.void') && !hasRet;
    const canRet = live && e.type === 'sale' && can('entry.void') && back.some((q) => q > 0.0005);
    const banner = d.voided ? `<div class="ed-ban void">${t('hs_voided_ban', { time: fmtDateTime(d.voided.at), name: d.voided.by || '—' })}${d.voided.reason ? ` · ${esc(d.voided.reason)}` : ''}</div>`
      : d.replaced ? `<div class="ed-ban void">${t('hs_old_version', { time: fmtDateTime(d.replaced.at) })}${d.replaced.by ? ` <button type="button" class="linkish" data-he="${esc(d.replaced.by)}">${t('hs_see_current')} ›</button>` : ''}</div>` : '';
    const acts = [
      (e.type === 'sale' || e.type === 'payment') && can('receipt.print') ? `<button type="button" id="edPrint">${li(TX_PRINT, 20)}<span>${t('print')}</span></button>` : '',
      e.type === 'sale' || e.type === 'payment' ? `<button type="button" id="edShare">${li(TX_SHARE, 20)}<span>${t('share')}</span></button>` : '',
      canEdit ? `<button type="button" id="edEdit">${li(TX_EDIT, 20)}<span>${t('edit')}</span></button>` : '',
      canRet ? `<button type="button" id="edReturn">${li(TX_RET, 20)}<span>${t('hs_return_btn')}</span></button>` : ''].filter(Boolean);
    openDialog({
      sheet: 'up', wide: true,
      html: `<div class="sheet-body ed ed2">
        <span class="cs-grip" aria-hidden="true"></span>
        <div class="ed-top2"><div class="ed-tt"><div class="ed-top"><h2>${title}</h2>${txChip(d, tl, voided)}</div><div class="muted ed-when">${esc(when)}</div></div>${txX()}</div>
        ${banner}
        <div class="eb">${who}${vo}${body}${links}</div>
        ${voided ? '' : txFullRow()}
        ${acts.length ? `<div class="ed-acts eb-acts n${acts.length}">${acts.join('')}</div>` : ''}
        ${txHdHtml({ hidden: d.hidden, voided, moved })}
        ${moved ? `<p class="muted ed-note">${t('hs_moved_note')}</p>` : ''}
        ${d.edited ? `<div class="ed-foot muted">${t('hs_edited_by', { time: fmtDateTime(d.edited.at), name: d.edited.by || '—' })} · <button type="button" class="linkish" data-he="${esc(d.edited.prevId)}">${t('hs_see_earlier')}</button></div>` : ''}</div>`,
      onOpen(f) {
        $$('[data-he]', f).forEach((b) => (b.onclick = () => entrySheet(b.dataset.he)));
        const k = $('#edKhata'); if (k) k.onclick = () => { closeDialog(); if (c.quick && cq) quickDetails(cq); else { if (S.tab === 'history') S.custBackHist = true; showCustomer(c.id, false, false); } };
        const nm = $('#edName'); if (nm) nm.onclick = () => { if (cq) quickDetails(cq); };
        const vd = $('#edVDel'); if (vd) vd.onclick = () => deleteVoice(d.voice.id, () => entrySheet(id));
        const pr = $('#edPrint'); if (pr) pr.onclick = () => printEntry(e.id);
        const sh = $('#edShare'); if (sh) sh.onclick = async () => { const blob = await receiptImage(d); await shareImage(blob, `receipt-${d.no || e.id.slice(0, 6)}.png`, (c && c.phone) || '', false); };
        const ed = $('#edEdit'); if (ed) ed.onclick = () => editSaleFlow(d);
        const rt = $('#edReturn'); if (rt) rt.onclick = () => returnSheet(d);
        const fd = $('#txFullGo', f); if (fd) fd.onclick = () => { closeDialog(); txFull(e.id); };
        txHdWire(f, e.id); sheetSwipe(f);
        window.__flEntry = { id: e.id, no: d.no, kind: d.kind, due: c ? c.due : 0, balance: d.balance, returnable: d.returnable, voided }; // (tests)
      },
    });
  }
  // ---------- b088: the pieces the pop-ups share; the full "বিস্তারিত" screen ----------
  const TX_PRINT = '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>';
  const TX_SHARE = '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/>';
  const TX_EDIT = '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>';
  const TX_RET = '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>';
  const TX_INFO = '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>';
  const TX_CART = '<path d="M3 5h2l2 10h11l2-7H7"/><circle cx="9" cy="19" r="1.3"/><circle cx="17" cy="19" r="1.3"/>';
  const TX_DOWN = '<path d="M12 4v15M6 13l6 6 6-6"/>';
  const TX_MIC = '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>';
  const TX_USER = '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>';
  const TX_CAM = '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>';
  const TX_EYE = '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>'; // (shown on Home again: a house — no eye icons in the app)
  /** b088: a swipe down on the grip / the header closes the sheet (released early, it springs back). */
  function sheetSwipe(f) {
    const handles = [...f.querySelectorAll('.cs-grip, .cs2 .cs-who, .ed-top2')];
    let d = null;
    const move = (e) => {
      if (!d || e.pointerId !== d.id) return;
      const dy = Math.max(0, e.clientY - d.y);
      if (!d.on) { if (dy < 8) return; d.on = true; dlg.style.transition = 'none'; }
      dlg.style.translate = `0 ${dy}px`;
      d.pts.push([e.timeStamp, e.clientY]); if (d.pts.length > 5) d.pts.shift();
    };
    const up = (e) => {
      if (!d || (e && e.pointerId !== d.id)) return;
      const was = d; d = null;
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      if (!was.on) return;
      const dy = parseFloat(String(dlg.style.translate).split(' ')[1]) || 0;
      const a = was.pts[0], b = was.pts[was.pts.length - 1], v = (b[1] - a[1]) / Math.max(1, b[0] - a[0]);
      f.__swiped = Date.now();
      if (dy > Math.min(120, dlg.offsetHeight * 0.25) || v > 0.5) { closeDialog(); setTimeout(() => { dlg.style.translate = ''; dlg.style.transition = ''; }, 320); }
      else { dlg.style.transition = 'translate .18s ease-out'; dlg.style.translate = ''; setTimeout(() => { dlg.style.transition = ''; }, 200); }
    };
    for (const h of handles) h.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || e.target.closest('button, a, input, [data-vplay]')) return;
      d = { id: e.pointerId, y: e.clientY, on: false, pts: [[e.timeStamp, e.clientY]] };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    });
  }
  const txX = () => `<button type="button" class="sx-x" data-close aria-label="${t('close')}">${li('<path d="M6 6l12 12M18 6 6 18"/>', 20)}</button>`;
  const txFullRow = () => `<button type="button" class="tx-full" id="txFullGo"><span class="tx-fi">${li(TX_INFO, 22)}</span><span class="tx-ft"><b>${t('full_details')}</b><small>${t('full_details_sub')}</small></span><span class="tx-och" aria-hidden="true">›</span></button>`;
  /** "লুকান" / "হোমে দেখান" and "মুছুন" side by side (they work as in b087). */
  function txHdHtml({ hidden, voided, moved } = {}) {
    const h = voided ? '' : hidden ? `<button type="button" class="tx-hb" id="edShow">${li(TX_BOX, 20)}<span>${t('tx_show_home')}</span></button>` : `<button type="button" class="tx-hb" id="edHide">${li(TX_BOX, 20)}<span>${t('tx_hide_short')}</span></button>`;
    const dl = moved ? '' : `<button type="button" class="tx-hb del" id="edDel">${li(TX_BIN, 20)}<span>${t('tx_del_short')}</span></button>`;
    return h || dl ? `<div class="tx-hd${h && dl ? '' : ' one'}">${h}${dl}</div>` : '';
  }
  function txHdWire(root, id, after) {
    const th = $('#edHide', root); if (th) th.onclick = async () => { await txHideNow(id, true); if (after) after(); };
    const ts = $('#edShow', root); if (ts) ts.onclick = async () => { await txHideNow(id, false); if (after) after(); };
    const td = $('#edDel', root); if (td) td.onclick = () => txDeleteSheet(id);
  }
  /** The state chip: বাকি (red) / কিছু দিয়েছে (amber) / আদায় হয়েছে (green) / ক্যাশ / আদায় (blue) / ফেরত. */
  function txChip(d, tl, voided) {
    if (voided) return `<span class="htag void">${t('hs_tag_voided')}</span>`;
    const bk = tl && tl.bk;
    if (bk && bk.orig > 0 && (d.entry.type === 'sale' || d.entry.type === 'adjust')) {
      if (bk.left <= 0) return `<span class="htag st-paid">${t('st_paid')}</span>`;
      if (bk.left < bk.orig) return `<span class="htag st-part">${t('st_part')}</span>`;
      return `<span class="htag st-due">${t('st_due')}</span>`;
    }
    return hTag(d.kind, false);
  }
  const tlWhen = (at) => `${shortWhenG(at)}`;
  /** C) the full details screen: a page over the list (the list keeps its place); back / ‹ closes it. */
  async function txFull(id) {
    let d, tl;
    try { [d, tl] = await Promise.all([fl.call('svc.entryDetail', { id }), fl.call('svc.entryTimeline', { id })]); } catch (e) { toast(e.message, 'bad'); return; }
    const e = d.entry, c = d.customer, m = (v) => fmt(v || 0);
    const old = $('.txf-wrap'); if (old) old.remove();
    const quickC = c && c.quick && !c.name;
    const cq = c ? S.byId.get(c.id) : null;
    const noItems = !(e.items || []).length || e.type !== 'sale';
    const title = e.type === 'sale' ? t('fd_t_sale', { n: digits(d.no || '') }) : e.type === 'payment' ? t('fd_t_pay') : e.type === 'return' ? t('fd_t_return') : e.amount > 0 ? t('fd_t_baki') : t('fd_t_adjust');
    const cname = d.cash ? t('cash_sale') : c ? c.name || (c.tag ? t('hs_quick_tag', { tag: c.tag }) : t('quick_baki')) : '';
    const typeLine = d.cash ? t('tx_k_cash') : e.type === 'sale' ? (d.kind === 'cash' ? t('tx_k_cash') : t('tx_k_baki')) : e.type === 'payment' ? t('tx_k_received') : e.type === 'return' ? t('tx_k_return') : quickC ? t('cs_nameless_sub') : t(e.amount > 0 ? 'tx_k_baki_add' : 'tx_k_adjust');
    const sub = [typeLine, `${fmtDate(e.created_at, { weekday: 'short', day: 'numeric', month: 'short' })} · ${fmtTime(e.created_at)}`, d.no ? t('fd_no', { n: digits(d.no) }) : ''].filter(Boolean).join(' · ');
    const av = d.cash ? '<span class="av ht-cash">৳</span>' : quickC ? '<span class="av anon q dashed">?</span>' : avatar(cq || { name: cname }, 'av');
    const bk = tl.bk;
    const chip = txChip(d, tl, !!d.voided) + (d.hidden ? ` <span class="htag st-hid">${t('tx_hidden')}</span>` : '');
    // the three numbers
    let cols;
    if (e.type === 'sale') {
      const total = e.total || 0, left = bk ? bk.left : 0, paid = total - left;
      cols = [[t('fd_col_total'), m(total), ''], [t('fd_col_paid'), m(paid), 'green'], [t('fd_col_due'), m(left), left > 0 ? 'red' : '']];
    } else if (e.type === 'adjust' && e.amount > 0) {
      const left = bk ? bk.left : e.amount;
      cols = [[t('fd_col_given'), m(e.amount), ''], [t('fd_col_paid'), m(e.amount - left), 'green'], [t('fd_col_due'), m(left), left > 0 ? 'red' : '']];
    } else if (e.type === 'payment') {
      cols = [[t('fd_col_received'), '+' + m(e.amount), 'blue']].concat(d.balance ? [[t('hs_balance'), `${m(d.balance.before)} → ${m(d.balance.after)}`, 'wide']] : []);
    } else {
      cols = [[t('amount'), m(Math.abs(e.amount || 0)), '']].concat(d.balance ? [[t('hs_balance'), `${m(d.balance.before)} → ${m(d.balance.after)}`, 'wide']] : []);
    }
    const card = (h, body, cls = '') => `<section class="txf-card ${cls}">${h ? `<h3>${h}</h3>` : ''}${body}</section>`;
    const sum = card('', `<div class="txf-who">${av}<span class="txf-wm"><b>${esc(cname || '')}</b><small>${esc(sub)}</small></span><span class="txf-chips">${chip}</span></div>
      <div class="txf-cols">${cols.map(([l, v, k]) => `<span class="txf-col ${k}"><small>${l}</small><b>${amountsHidden() ? '•••' : v}</b></span>`).join('')}</div>
      ${c ? `<div class="txf-kl"><button type="button" class="linkish" id="txfKhata">${t('hs_open_khata')} ›</button></div>` : ''}`, 'txf-sum');
    // items (+ discount / extra lines)
    let items = '';
    if ((e.items || []).length) {
      const lines = e.items.map((it) => { const line = it.taka > 0 ? it.taka : Math.round(it.qty * it.price); return `<div class="txf-it"><span><b>${esc(itemName({ n: it.name, p: it.product_id }))}</b> <small>${qtyFmt(it.qty)}${/^(pcs?|piece)$/i.test(it.unit || '') ? '' : ' ' + unitShort(it.unit)} × ${fmt(it.price)}</small></span><b>${m(line)}</b></div>`; }).join('')
        + (e.discount > 0 ? `<div class="txf-it"><span>${t('discount')}</span><b>− ${m(e.discount)}</b></div>` : '') + (e.roundoff ? `<div class="txf-it"><span>${t('rep_roundoff')}</span><b>${e.roundoff > 0 ? '+' : '− '}${m(Math.abs(e.roundoff))}</b></div>` : '');
      items = card(t('fd_items_n', { n: digits(e.items.length) }), lines);
    }
    // voice + written note
    const noteTxt = quickC ? (c.tag || '') : e.note && !String(e.note).startsWith('#') ? noteText(e.note) : '';
    const voice = d.voice || noteTxt ? card(d.voice ? t('fd_voice') : t('note'), `${d.voice ? `<div class="txf-voice">${voiceBar(d.voice.id, d.voice.ms)}</div>${can('customer.edit') ? `<button type="button" class="linkish ed-vdel" id="txfVDel">${t('voice_del')}</button>` : ''}` : ''}${noteTxt ? `${d.voice ? `<h3 class="txf-h2">${t('note')}</h3>` : ''}<div class="txf-note">${esc(noteTxt)}</div>` : ''}`) : '';
    // the timeline
    const dl = (x) => (x.by ? ' · ' + t('hs_by', { name: x.by }) : '');
    const ev = (ic, cls, head, subl, right) => `<li class="txf-ev ${cls}"><span class="txf-ic">${li(ic, 16)}</span><span class="txf-et"><b>${head}</b><small>${subl}</small></span>${right ? `<b class="txf-er">${right}</b>` : ''}</li>`;
    const diffTxt = (df) => df.map((x) => x.k === 'price' ? t('tl_d_price', { name: itemName({ n: x.name, p: x.pid }), a: m(x.from), b: m(x.to) })
      : x.k === 'qty' ? t('tl_d_qty', { name: itemName({ n: x.name, p: x.pid }), a: qtyFmt(x.from), b: qtyFmt(x.to) }) : x.k === 'add' ? t('tl_d_add', { name: itemName({ n: x.name, p: x.pid }) })
        : x.k === 'remove' ? t('tl_d_remove', { name: itemName({ n: x.name, p: x.pid }) }) : x.k === 'discount' ? t('tl_d_discount', { a: m(x.from), b: m(x.to) }) : x.k === 'paid' ? t('tl_d_paid', { a: m(x.from), b: m(x.to) }) : t('tl_d_total', { a: m(x.from), b: m(x.to) })).join(', ');
    const evs = tl.events.map((x) => {
      if (x.type === 'made') {
        if (x.entryType === 'sale') return ev(TX_CART, x.kind === 'cash' ? 'green' : 'red', t(x.kind === 'cash' ? 'tl_sale_cash' : 'tl_sale_baki'), tlWhen(x.at) + (x.kind !== 'cash' && x.paid > 0 ? ' · ' + t('tl_paid_now', { a: m(x.paid), m: methodName(x.method) }) : '') + dl(x), m(x.amount));
        if (x.entryType === 'payment') return ev(TX_DOWN, 'blue', t('tl_pay'), tlWhen(x.at) + ' · ' + methodName(x.method) + dl(x), '+' + m(x.amount));
        if (x.entryType === 'return') return ev(TX_RET, 'navy', t('tl_return'), tlWhen(x.at) + dl(x), '− ' + m(x.amount));
        return ev(TX_CART, x.amount > 0 && e.amount > 0 ? 'red' : 'navy', t(e.amount > 0 ? 'tl_given' : 'tx_adjust'), tlWhen(x.at) + dl(x), m(x.amount));
      }
      if (x.type === 'pay') return ev(TX_DOWN, 'blue', t('tl_pay'), tlWhen(x.at) + ' · ' + methodName(x.method) + dl(x), '+' + m(x.amount));
      if (x.type === 'return') return ev(TX_RET, 'navy', t('tl_return'), tlWhen(x.at) + dl(x), '− ' + m(x.amount));
      if (x.type === 'edit') return ev(TX_EDIT, 'grey', x.diff.length ? `${t('tl_edit')}: ${esc(diffTxt(x.diff))}` : t('tl_edit'), tlWhen(x.at) + dl(x), '');
      if (x.type === 'voice') return ev(TX_MIC, 'amber', t('tl_voice'), tlWhen(x.at), '');
      if (x.type === 'name') return ev(TX_USER, 'grey', t('tl_name', { name: esc(x.name) }), tlWhen(x.at) + dl(x), '');
      if (x.type === 'photo') return ev(TX_CAM, 'grey', t('tl_photo'), tlWhen(x.at) + dl(x), '');
      if (x.type === 'hide') return ev(TX_BOX, 'grey', t('tl_hide'), tlWhen(x.at) + dl(x), '');
      if (x.type === 'show') return ev(TX_EYE, 'grey', t('tl_show'), tlWhen(x.at) + dl(x), '');
      return '';
    }).join('');
    const hist = card(e.type === 'sale' || (e.type === 'adjust' && e.amount > 0) ? t('fd_pay_hist') : t('fd_hist'), `<ol class="txf-tl">${evs}</ol>`);
    // info
    const infoRow = (l, v) => `<div class="txf-info"><span>${l}</span><b>${v}</b></div>`;
    const info = card(t('fd_info'), infoRow(t('fd_entered'), esc(tl.enteredBy.name || d.staff || '—') + (tl.enteredBy.role ? ` (${esc(t('role_' + tl.enteredBy.role))})` : ''))
      + infoRow(t('fd_shown'), d.hidden ? t('tx_hidden') : t('fd_yes'))
      + tl.notes.map((n) => `<div class="txf-info"><span>${t('fd_vnote')}</span><button type="button" class="linkish" data-fvn="${esc(n.id)}">${esc(n.title || t('vn_noname'))} ›</button></div>`).join('')
      + (d.no ? infoRow(t('fd_receipt'), '#' + digits(d.no)) : ''));
    // the bottom bar
    const live = !d.voided && !d.replaced && !(c && c.movedFrom);
    const left = bk ? bk.left : 0;
    const main = live && left > 0 && can('payment.create') ? `<button type="button" class="cs-full txf-main" id="txfPay">✓ ${bk.collected > 0 ? t('fd_got_rest', { a: fmt(left) }) : t('cs_full', { a: fmt(left) })}</button>` : '';
    const hasRet = (d.returns || []).some((r) => !r.voided), back = d.returnable || [];
    const canEdit = live && e.type === 'sale' && can('entry.void') && !hasRet && !noItems;
    const canRet = live && e.type === 'sale' && can('entry.void') && back.some((q) => q > 0.0005);
    const sb = (bid, ic, lab, cls = '') => `<button type="button" class="txf-b ${cls}" id="${bid}">${li(ic, 20)}<span>${lab}</span></button>`;
    const hideB = d.voided || d.replaced ? '' : d.hidden ? sb('edShow', TX_BOX, t('tx_show_home')) : sb('edHide', TX_BOX, t('tx_hide_short'));
    const delB = c && c.movedFrom ? '' : sb('edDel', TX_BIN, t('tx_del_short'), 'del');
    const firstTwo = e.type === 'sale' && !noItems ? [canEdit ? sb('txfEdit', TX_EDIT, t('edit')) : '', canRet ? sb('txfRet', TX_RET, t('hs_return_btn')) : '']
      : [(e.type === 'sale' || e.type === 'payment' || e.type === 'adjust') ? sb('txfShare', TX_SHARE, t('share')) : '', (e.type === 'sale' || e.type === 'payment') && can('receipt.print') ? sb('txfPrint', TX_PRINT, t('print')) : ''];
    const btns = [...firstTwo, hideB, delB].filter(Boolean);
    const w = document.createElement('div');
    w.className = 'txf-wrap'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-label', title); w.__id = e.id;
    w.innerHTML = `<header class="txf-h"><button type="button" class="txf-back" aria-label="${t('back')}">${li('<path d="M15 5l-7 7 7 7"/>', 24)}</button><h1>${title}</h1></header>
      <div class="txf-body">${sum}${items}${voice}${hist}${info}</div>
      <div class="txf-bar">${main}<div class="txf-btns n${btns.length}">${btns.join('')}</div></div>`;
    document.body.appendChild(w);
    document.documentElement.classList.add('txf-on');
    const close = () => { w.remove(); if (!$('.txf-wrap')) document.documentElement.classList.remove('txf-on'); vpStop(); };
    w.__close = close;
    const reopen = () => { if (w.isConnected) txFull(e.id); };
    $('.txf-back', w).onclick = () => { close(); if (PHONE) { try { history.back(); } catch (x) { /* */ } } };
    const pay = $('#txfPay', w); if (pay) pay.onclick = () => { pay.disabled = true; collectPay({ entryId: e.id, left, title: cname }, left).then(reopen).finally(() => { if (pay.isConnected) pay.disabled = false; }); };
    const eb = $('#txfEdit', w); if (eb) eb.onclick = () => { close(); editSaleFlow(d); };
    const rb = $('#txfRet', w); if (rb) rb.onclick = () => returnSheet(d);
    const shb = $('#txfShare', w); if (shb) shb.onclick = async () => { const blob = await receiptImage(d); await shareImage(blob, `receipt-${d.no || e.id.slice(0, 6)}.png`, (c && c.phone) || '', false); };
    const prb = $('#txfPrint', w); if (prb) prb.onclick = () => printEntry(e.id);
    $$('[data-fvn]', w).forEach((b) => (b.onclick = () => { close(); openNote(b.dataset.fvn); }));
    const kh = $('#txfKhata', w); if (kh) kh.onclick = () => { close(); if (c.quick && cq) quickDetails(cq); else { if (S.tab === 'history') S.custBackHist = true; showCustomer(c.id, false, false); } };
    const vdl = $('#txfVDel', w); if (vdl) vdl.onclick = () => deleteVoice(d.voice.id, reopen);
    txHdWire(w, e.id, reopen);
    backGuard();
    window.__flFull = { id: e.id, tl, d }; // (tests)
  }
  // ---------- b087: হোম থেকে লুকান (a flag: off Home only) · পুরোপুরি মুছুন (owner's PIN / fingerprint; 6 s undo) ----------
  const TX_BOX = '<rect x="3" y="4" width="18" height="5" rx="1.2"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/>';
  const TX_BIN = '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>';
  const TX_FP = '<path d="M12 11v3a8 8 0 0 1-1.5 4.7M8.5 13a3.5 3.5 0 0 1 7 0v1.5a11 11 0 0 1-.8 4M5.6 16.5A11 11 0 0 0 6 13a6 6 0 0 1 9.8-4.6M18 13.5V13a6 6 0 0 0-.4-2.1M4.5 9.5A9 9 0 0 1 19.6 8M7.5 5.2A9 9 0 0 1 16.5 5"/>';
  function txOptsHtml(d, voided, moved) {
    const row = (id, icon, title, sub, cls) => `<button type="button" class="tx-opt${cls ? ' ' + cls : ''}" id="${id}"><span class="tx-oi">${li(icon, 22)}</span><span class="tx-ot"><b>${title}</b><small>${sub}</small></span><span class="tx-och" aria-hidden="true">›</span></button>`;
    const hide = voided ? '' : d.hidden ? row('edShow', TX_BOX, t('tx_show_home'), t('tx_show_home_sub')) : row('edHide', TX_BOX, t('tx_hide_home'), t('tx_hide_home_sub'));
    const del = moved ? '' : row('edDel', TX_BIN, t('tx_delete'), t('tx_delete_sub'), 'del');
    return hide || del ? `<div class="tx-opts">${hide}${del}</div>` : '';
  }
  /** A dark bar above the bottom nav for 6 s: the text and an amber "ফেরত আনুন". */
  function actBar(text, onBack, ms = 6000, label) {
    $$('.act-bar').forEach((b) => b.remove());
    const bar = document.createElement('div'); bar.className = 'toast undo bkpay vn-hidebar act-bar';
    bar.innerHTML = `<span>${esc(text)}</span><button type="button" class="t-undo">${label || t('vn_bring_back')}</button>`;
    document.body.appendChild(bar);
    const nav = $('#nav'), nr = nav && nav.offsetParent !== null ? nav.getBoundingClientRect() : null;
    bar.style.bottom = Math.round(window.innerHeight - ((nr && nr.height ? nr.top : window.innerHeight) - 12)) + 'px';
    let done = false;
    bar.querySelector('button').onclick = () => { if (done) return; done = true; bar.remove(); onBack(); };
    setTimeout(() => bar.remove(), ms);
    if (ms !== 6000) bar.style.animation = `tin .2s var(--ease),tout .25s ease-in ${(ms - 250) / 1000}s forwards`;
    return bar;
  }
  function txAfter() {
    feedRefresh(); updateTodayStrip();
    if (S.tab === 'history') loadHistory(true);
    reloadCustomers().then(() => { if (S.tab === 'khata') renderKhata(); if (S.current) reloadDetail(); }).catch(() => {});
  }
  async function txHideNow(id, on, quiet) {
    try { await call('tx.hide', { entryId: id, hidden: on }, { quiet: true }); } catch (e) { toast(e.message, 'bad'); return; }
    if ($('#dlg').open) closeDialog();
    if (on) {
      const row = $(`#fdList [data-fid="${CSS.escape(id)}"]`);
      if (row && S.tab === 'counter') { row.style.height = row.offsetHeight + 'px'; void row.offsetHeight; row.classList.add('fd-gone'); await new Promise((r) => setTimeout(r, 280)); }
      actBar(t('tx_hidden_bar'), () => txHideNow(id, false, true));
    } else if (!quiet) toast(t('tx_shown_toast'));
    txAfter();
  }
  const txKind = (x) => (x.type === 'sale' ? t(x.kind === 'cash' ? 'tx_k_cash' : 'tx_k_baki') : x.type === 'payment' ? t('tx_k_received') : x.type === 'return' ? t('tx_k_return') : t(x.kind === 'baki' ? 'tx_k_baki_add' : 'tx_k_adjust'));
  const txWho = (x) => (x.cash ? t('cash_sale') : x.name ? x.name : x.tag ? t('hs_quick_tag', { tag: x.tag }) : t('quick_baki'));
  const txItems = (items) => (items || []).map(([n, q, u, pid]) => `${itemName({ n, p: pid })} ${qtyFmt(q)}${u && !/^(pcs?|piece)$/i.test(u) ? ' ' + unitText(u) : ''}`).join(', ');
  async function txDeleteSheet(id) {
    let pv;
    try { pv = await call('tx.deletePreview', { entryId: id }, { quiet: true }); } catch (e) { toast(e.message, 'bad'); return; }
    const x = pv.entry, m = (v) => fmt(v || 0);
    const c = !x.cash && x.name ? (S.customers || []).find((y) => y.name === x.name) : null;
    const av = x.cash ? '<span class="av sm ht-cash">৳</span>' : x.quick ? '<span class="av sm ht-quick">?</span>' : avatar(c || { name: x.name }, 'av sm');
    const when = fmtDate(x.at, { day: 'numeric', month: 'short' }) + ' ' + fmtTime(x.at);
    const eff = [];
    if (pv.sales) eff.push([pv.sales.today ? t('tx_eff_today') : t('tx_eff_day', { d: fmtDate(new Date(pv.sales.day + 'T00:00:00').getTime(), { day: 'numeric', month: 'short' }) }), `${m(pv.sales.before)} → <b>${m(pv.sales.after)}</b>`]);
    if (pv.due && pv.due.before !== pv.due.after) eff.push([t('tx_eff_due', { name: esc(txWho(x)) }), `${m(pv.due.before)} → <b>${m(pv.due.after)}</b>`]);
    if (pv.stock.length) {
      const back = pv.stock.filter((s) => s.qty > 0), out = pv.stock.filter((s) => s.qty < 0);
      const list = (a) => a.map((s) => `${esc(itemName({ n: s.name, p: s.id }))} ${qtyFmt(Math.abs(s.qty))}${s.unit && !/^(pcs?|piece)$/i.test(s.unit) ? ' ' + esc(unitText(s.unit)) : ''}`).join(', ');
      if (back.length) eff.push([t('tx_eff_stock'), `${list(back)} <b>${t('tx_eff_back')}</b>`]);
      if (out.length) eff.push([t('tx_eff_stock'), `${list(out)} <b>${t('tx_eff_out')}</b>`]);
    }
    const notes = pv.linked.map((l) => `<p class="txd-ln">${t(l.type === 'payment' ? 'tx_eff_pay' : l.type === 'return' ? 'tx_eff_ret' : 'tx_eff_other', { a: m(l.amount) })}</p>`).join('') + (pv.voice ? `<p class="txd-ln">${t('tx_eff_voice')}</p>` : '');
    openDialog({ sheet: 'up', html: `<div class="txd">
        <span class="txd-ic">${li(TX_BIN, 30)}</span>
        <h2>${t('tx_del_q')}</h2>
        <div class="txd-card">${av}<span class="txd-cm"><b>${esc(txWho(x))} · ${m(x.amount)}</b><small>${esc(txKind(x))} · ${esc(when)}</small></span></div>
        ${eff.length || notes ? `<div class="txd-eff"><b class="txd-eh">${t('tx_del_changes')}</b>${eff.map(([a, b]) => `<div class="txd-r"><span>${a}</span><span>${b}</span></div>`).join('')}${notes}</div>` : ''}
        <div class="txd-warn">${t('tx_del_warn')}</div>
        <button type="button" class="txd-yes" id="txdYes">${t('tx_del_yes')}</button>
        <button type="button" class="linkish txd-no" data-close>${t('tx_del_no')}</button></div>`,
      onOpen() { $('#txdYes').onclick = () => txVerify(id, x); window.__flTxPreview = pv; },
    });
  }
  /** The owner's fingerprint (owner only, when it is on), else the owner's PIN. Staff: "মালিকের অনুমতি লাগবে". */
  async function txVerify(id, x, opt) { // (opt, b091: { title, sub, need, run(args), after(r) } — the same check for a khata line)
    let who = { owner: false, wait: 0 }; try { who = await fl.call('tx.deleteWho'); } catch (e) { /* */ }
    let bio = { usable: false }; if (who.owner) { try { bio = await fl.call('bio.status'); } catch (e) { bio = { usable: false }; } }
    const useBio = who.owner && bio && bio.usable;
    const dg = (n) => (I18N.getLang() === 'bn' ? M.asciiToBnDigits(String(n)) : String(n));
    openDialog({ sheet: 'up', html: `<div class="txv">
        <h2>${opt && opt.title ? esc(opt.title) : t('tx_verify_t')}</h2>
        <p class="muted txv-sub">${opt ? esc(opt.sub || '') : `${esc(txWho(x))} · ${fmt(x.amount)} ${esc(txKind(x))}`}</p>
        ${opt && opt.need ? `<p class="txv-why">${esc(opt.need)}</p>` : ''}
        ${who.owner ? '' : `<p class="txv-need">${t('tx_need_owner')}</p>`}
        ${useBio ? `<button type="button" class="txv-fp" id="txvFp">${li(TX_FP, 40)}<b>${t('tx_fp')}</b></button>` : ''}
        <p class="txv-or">${t(useBio ? 'tx_or_pin' : 'tx_owner_pin')}</p>
        <div class="txv-dots" id="txvDots"></div>
        <div class="txv-err" id="txvErr" role="alert"></div>
        <div class="txv-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-k="${n}">${dg(n)}</button>`).join('')}<button type="button" data-k="ok" class="txv-ok" aria-label="${t('continue_btn')}">✓</button><button type="button" data-k="0">${dg(0)}</button><button type="button" data-k="del" aria-label="⌫">⌫</button></div>
        <button type="button" class="linkish txv-cancel" data-close>${t('cancel')}</button></div>`,
      onOpen(f) {
        let pin = '', busy = false, waitT = null;
        const dots = () => { const n = Math.max(4, pin.length); $('#txvDots', f).innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i < pin.length ? 'on' : ''}"></i>`).join(''); };
        const errMsg = (m) => { $('#txvErr', f).textContent = m || ''; };
        const lock = (ms) => {
          clearInterval(waitT); $$('.txv-pad button', f).forEach((b) => (b.disabled = true));
          const end = Date.now() + ms;
          const tick = () => { const s = Math.ceil((end - Date.now()) / 1000); if (s <= 0) { clearInterval(waitT); errMsg(''); $$('.txv-pad button', f).forEach((b) => (b.disabled = false)); return; } errMsg(t('tx_wait', { n: dg(s) })); };
          tick(); waitT = setInterval(tick, 500);
        };
        const done = async (args) => {
          busy = true;
          let r;
          try { r = opt && opt.run ? await opt.run(args) : await fl.call('tx.delete', { entryId: id, ...args }); }
          catch (e) {
            busy = false; pin = ''; dots();
            if (e.code === 'locked') { let w = 30000; try { w = (await fl.call('tx.deleteWho')).wait || w; } catch (x2) { /* */ } lock(w); }
            else if (e.code === 'bad_pin') { errMsg(t('tx_pin_wrong')); const d = $('#txvDots', f); d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake'); }
            else errMsg(e.message);
            return;
          }
          clearInterval(waitT); closeDialog();
          if (opt && opt.after) { opt.after(r); return; }
          { const fw = $('.txf-wrap'); if (fw && fw.__close) fw.__close(); } // (b088: the details screen of a deleted entry closes)
          actBar(t('tx_deleted_bar'), async () => { try { await call('tx.undoDelete', { token: r.token }, { quiet: true }); } catch (e) { toast(t('tx_undo_late'), 'bad'); } txAfter(); });
          txAfter();
        };
        const tryBio = async () => {
          if (busy) return;
          let r; try { r = await fl.call('bio.deleteTicket', { title: opt && opt.title ? opt.title : t('tx_verify_t'), subtitle: opt ? opt.sub || '' : `${txWho(x)} · ${fmt(x.amount)}`, negative: t('tx_pin_give') }); } catch (e) { r = { result: 'pin' }; }
          if (r && r.result === 'ok' && r.ticket) done({ ticket: r.ticket });
        };
        $$('.txv-pad [data-k]', f).forEach((b) => (b.onclick = () => {
          if (busy) return;
          const k = b.dataset.k; errMsg('');
          if (k === 'del') pin = pin.slice(0, -1); else if (k === 'ok') { if (pin.length >= 4) done({ pin }); return; } else if (pin.length < 8) pin += k;
          dots();
        }));
        const fp = $('#txvFp', f); if (fp) fp.onclick = tryBio;
        dots();
        if (who.wait > 0) lock(who.wait);
        else if (useBio) setTimeout(tryBio, 150); // (the fingerprint first; "PIN দিন" falls back to the keypad)
        f.__txvKeys = (e) => { if (!f.isConnected) return; if (/^\d$/.test(e.key)) { const b = $(`.txv-pad [data-k="${e.key}"]`, f); if (b) b.click(); } else if (e.key === 'Backspace') $('.txv-pad [data-k="del"]', f).click(); else if (e.key === 'Enter') $('.txv-pad [data-k="ok"]', f).click(); };
        document.addEventListener('keydown', f.__txvKeys);
      },
      onClose() { /* */ },
    });
  }
  /** Edit a sale in the Sell sheet; saving replaces it (the old one is kept as "edited"). */
  function editSaleFlow(d) {
    const e = d.entry;
    const cust = d.cash ? cashCustomer() : (S.byId.get(d.customer.id) || { id: d.customer.id, name: d.customer.name, due: d.customer.due });
    const prefill = (e.items || []).map((i) => ({ name: i.name, qty: i.qty, price: i.price, productId: i.product_id, taka: i.taka || undefined }));
    saleDialog(cust, prefill, { discount: e.discount || 0, paid: d.cash ? null : e.paid || 0, method: e.method, note: e.note, editOf: e.id, no: d.no });
  }
  function voidSheet(d) {
    const e = d.entry;
    openDialog({ sheet: PHONE ? 'up' : false,
      html: `<h2>${e.type === 'payment' ? t('pay_void_q') : t('hs_void_q')}</h2><p class="muted">${e.type === 'payment' ? t('pay_void_back') : t('hs_void_cant')}</p>${e.type === 'sale' ? `<p class="muted"><small>${t('hs_void_what')}</small></p>` : ''}
        <label>${t('reason')}<input name="reason" autocomplete="off" placeholder="${t('hs_reason_ph')}"></label>${foot(t('hs_void_yes'))}`,
      onOpen(f) { const b = f.querySelector('.dlg-foot button.primary'); if (b) b.classList.add('danger'); },
      async onSubmit(f) {
        await call('svc.voidEntry', { entryId: e.id, reason: f.reason.value.trim() || t('hs_void_default') }, { quiet: true });
        toast(t('voided'));
        setTimeout(() => entrySheet(e.id), 0);
      } });
  }
  /** Return: pick which items (and how many) came back. */
  function returnSheet(d) {
    const e = d.entry, back = d.returnable || [];
    const its = (e.items || []).map((it, i) => ({ i, it, max: back[i] || 0 })).filter((x) => x.max > 0.0005);
    const gross = (e.items || []).reduce((s, it) => s + (it.taka > 0 ? it.taka : Math.round(it.qty * it.price)), 0), factor = gross > 0 ? e.total / gross : 1;
    const due = d.customer ? d.customer.due : 0;
    openDialog({ sheet: 'up', wide: true,
      html: `<div class="sheet-body"><h2>${t('hs_return_title', { n: digits(d.no || '') })}</h2><p class="muted">${t('hs_return_hint')}</p>
        <div class="rt-list">${its.map((x) => `<div class="rt-row" data-l="${x.i}"><span class="rt-n"><b>${esc(itemName({ n: x.it.name, p: x.it.product_id }))}</b><small class="muted">${t('hs_can_return', { n: qtyFmt(x.max) })} · ${fmt(x.it.price)}</small></span>
          <span class="rt-q"><button type="button" class="ghost sm" data-d="-1">−</button><input inputmode="decimal" value="0" data-max="${x.max}" aria-label="${t('qty')}"><button type="button" class="ghost sm" data-d="1">+</button></span></div>`).join('')}</div>
        <div class="sumrow ed-big"><span>${t('hs_return_value')}</span><b id="rtVal">${fmt(0)}</b></div>
        ${d.cash ? `<p class="muted">${t('hs_cash_back_all')}</p>` : `<div class="seg rt-how"><button type="button" data-h="baki" class="${due > 0 ? 'on' : ''}">${t('hs_off_baki')}</button><button type="button" data-h="cash" class="${due > 0 ? '' : 'on'}">${t('hs_give_cash')}</button></div>`}
        ${foot(t('hs_save_return'))}</div>`,
      onOpen(f) {
        const calc = () => { let v = 0; $$('.rt-row', f).forEach((r) => { const q = M.toQty(r.querySelector('input').value) || 0, it = e.items[+r.dataset.l]; v += Math.round(q * it.price); }); $('#rtVal').textContent = fmt(Math.round(v * factor)); return v; };
        $$('.rt-row', f).forEach((r) => {
          const inp = r.querySelector('input'), max = Number(inp.dataset.max);
          r.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { const q = Math.max(0, Math.min(max, (M.toQty(inp.value) || 0) + Number(b.dataset.d))); inp.value = locDigits(Number(q.toFixed(3))); calc(); }));
          inp.addEventListener('input', calc);
        });
        $$('.rt-how [data-h]', f).forEach((b) => (b.onclick = () => $$('.rt-how [data-h]', f).forEach((x) => x.classList.toggle('on', x === b))));
      },
      async onSubmit(f) {
        const lines = $$('.rt-row', f).map((r) => ({ line: +r.dataset.l, qty: M.toQty(r.querySelector('input').value) || 0 })).filter((l) => l.qty > 0);
        if (!lines.length) fail(t('hs_pick_back'));
        for (const l of lines) if (l.qty > back[l.line] + 1e-9) fail(t('hs_too_many'));
        const cashBack = d.cash || !!f.querySelector('.rt-how [data-h=cash].on');
        const r = await call('svc.returnItems', { saleId: e.id, lines, refund: cashBack ? true : 0 }, { quiet: true });
        toast(cashBack ? t('hs_returned_cash', { a: fmt(r.refunded) }) : t('hs_returned_baki', { a: fmt(r.amount) }));
        setTimeout(() => entrySheet(e.id), 0);
      } });
  }
  /** The receipt as a picture, for WhatsApp / the share sheet. */
  async function receiptImage(d) {
    try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (er) { /* fine */ }
    const e = d.entry, shop = S.settings.shop || {}, items = e.type === 'sale' ? e.items || [] : [];
    const W = 1080, P = 56, ROW = 96, H = 520 + items.length * ROW + 420;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d');
    const F = (w, sz) => `${w} ${sz}px Inter, "Noto Sans Bengali", system-ui, sans-serif`;
    const cut = (s0, max) => { let s1 = String(s0 || ''); if (x.measureText(s1).width <= max) return s1; while (s1 && x.measureText(s1 + '…').width > max) s1 = s1.slice(0, -1); return s1 + '…'; };
    const right = (s, y, color, font) => { x.textAlign = 'right'; x.fillStyle = color; x.font = font; x.fillText(s, W - P, y); x.textAlign = 'left'; };
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#1E3A5F'; x.fillRect(0, 0, W, 230); x.fillStyle = '#F5A524'; x.fillRect(0, 226, W, 8);
    x.fillStyle = '#ffffff'; x.font = F(700, 58); x.fillText(cut(shop.name || (S.app.shop && S.app.shop.name) || 'FaceLedger', W - 2 * P), P, 112);
    x.font = F(500, 36); x.fillStyle = 'rgba(255,255,255,.82)'; if (shop.phone) x.fillText(String(shop.phone), P, 172);
    let y = 310;
    x.fillStyle = '#1E3A5F'; x.font = F(700, 46);
    x.fillText(e.type === 'sale' ? t('hs_sale_no', { n: digits(d.no || '') }) : t('hs_baki_received'), P, y);
    y += 52; x.fillStyle = '#6b7280'; x.font = F(500, 32); x.fillText(`${fmtDateTime(e.created_at)}`, P, y);
    if (d.customer) { y += 50; x.fillStyle = '#111827'; x.font = F(600, 34); x.fillText(cut(d.customer.name || t('quick_baki'), W - 2 * P), P, y); }
    y += 36; x.strokeStyle = '#e5e7eb'; x.lineWidth = 2; x.beginPath(); x.moveTo(P, y); x.lineTo(W - P, y); x.stroke();
    for (const it of items) {
      y += ROW;
      x.fillStyle = '#111827'; x.font = F(600, 34); x.fillText(cut(itemName({ n: it.name, p: it.product_id }), W - 2 * P - 260), P, y - 40);
      x.fillStyle = '#6b7280'; x.font = F(500, 28); x.fillText(`${qtyFmt(it.qty)}${it.unit ? ' ' + unitText(it.unit) : ''} × ${fmt(it.price)}`, P, y - 4);
      right(fmt(it.taka > 0 ? it.taka : Math.round(it.qty * it.price)), y - 24, '#111827', F(700, 34));
    }
    y += 40; x.strokeStyle = '#e5e7eb'; x.beginPath(); x.moveTo(P, y); x.lineTo(W - P, y); x.stroke();
    const line = (l, v, color = '#111827', big) => { y += big ? 70 : 56; x.fillStyle = '#374151'; x.font = F(600, big ? 38 : 32); x.fillText(l, P, y); right(v, y, color, F(big ? 800 : 700, big ? 46 : 34)); };
    if (e.type === 'sale') {
      if (e.discount > 0) line(t('discount'), '− ' + fmt(e.discount));
      line(t('total'), fmt(e.total), '#1E3A5F', true);
      line(`${t('hs_paid_now')} · ${methodName(e.method)}`, fmt(d.cash ? e.total : e.paid), '#1B7F3B');
      const due = d.cash ? 0 : e.total - e.paid;
      if (due > 0) line(t('hs_added_baki'), fmt(due), '#C62828');
    } else line(t('amount'), '+' + fmt(e.amount), '#1D4ED8', true);
    if (d.customer && d.customer.due > 0) line(t('total_due_word'), fmt(d.customer.due), '#C62828', true);
    x.fillStyle = '#9ca3af'; x.font = F(500, 26); x.fillText('FaceLedger', P, H - 28);
    const out = document.createElement('canvas'); out.width = W; out.height = Math.min(H, y + 110);
    out.getContext('2d').drawImage(cv, 0, 0);
    out.getContext('2d').fillStyle = '#9ca3af';
    return new Promise((res) => out.toBlob((b) => res(b), 'image/png'));
  }

  // ---------- running-balance statements (customer khata, supplier dena) ----------
  /** Period chips + share for a statement. per: { k: month|3m|all|custom, from, to } */
  function stmtRange(per) {
    const now = new Date();
    if (per.k === '3m') return [new Date(now.getFullYear(), now.getMonth() - 2, 1).getTime(), Date.now() + 60000];
    if (per.k === 'all') return [0, Date.now() + 60000];
    if (per.k === 'custom') return [per.from, per.to];
    return [new Date(now.getFullYear(), now.getMonth(), 1).getTime(), Date.now() + 60000];
  }
  function stmtTools(per, share) {
    return `<div class="kh-tools"><div class="hv-chips">${['month', '3m', 'all'].map((k) => `<button type="button" data-kp="${k}" class="hchip${per.k === k ? ' on' : ''}">${t('sk_' + k)}</button>`).join('')}
      <button type="button" data-kp="custom" class="hchip${per.k === 'custom' ? ' on' : ''}">${li(ICON_CAL, 16)}${per.k === 'custom' ? `<span>${esc(rangeText(per.from, per.to))}</span>` : ''}</button></div>
      ${share ? `<button type="button" class="ghost sm kh-share" data-kshare>${li('<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/>', 16)}<span>${t('share')}</span></button>` : ''}</div>`;
  }
  /** The table: Date · What · +/− · Balance, opening line first. */
  function stmtTable(st, what, openLabel) {
    const m = (v) => (amountsHidden() && !S.revealDetail ? '•••' : fmt(Math.abs(v)));
    const bal = (v) => `<span class="${v > 0 ? 'plus' : v < 0 ? 'minus' : ''}">${v < 0 ? '−' : ''}${m(v)}</span>`;
    const rows = st.rows.map((r) => `<tr class="${r.voided ? 'voided' : ''}" data-ke="${esc(r.id)}"><td class="kd">${fmtDate(r.at, { day: 'numeric', month: 'short' })}</td><td class="kw">${what(r)}</td>
      <td class="num kc ${r.voided ? '' : r.delta > 0 ? 'plus' : r.delta < 0 ? 'minus' : ''}">${r.voided ? '—' : (r.delta > 0 ? '+' : r.delta < 0 ? '−' : '') + m(r.delta)}</td><td class="num kb">${bal(r.balance)}</td></tr>`).join('');
    return `<table class="kh-tbl"><thead><tr><th>${t('col_date')}</th><th>${t('hs_what')}</th><th class="num">+/−</th><th class="num">${t('hs_balance')}</th></tr></thead><tbody>
      <tr class="kh-open"><td></td><td>${openLabel}</td><td></td><td class="num kb">${bal(st.opening)}</td></tr>${rows || `<tr class="kh-none"><td></td><td colspan="3" class="muted">${t('hs_empty')}</td></tr>`}</tbody></table>`;
  }
  /** Items with their small product photos (as the customer page always showed them). */
  const itemsPics = (items, n = 3) => (items || []).slice(0, n).map((i) => `<span class="hitem">${prodPic(prodOf({ product_id: i.p, name: i.n }), itemName(i), 'sm')}${esc(itemName(i))}</span>`).join(', ') + ((items || []).length > n ? '…' : '');
  const khWhat = (r) => {
    let w;
    if (r.type === 'sale') w = itemsPics(r.items, 3) || t('hs_sale_no', { n: digits(r.no || '') });
    else if (r.type === 'payment') w = t('hs_paid_m', { m: methodName(r.method) });
    else if (r.type === 'return') w = t('hs_return') + (r.items.length ? ' · ' + itemsPics(r.items, 2) : '');
    else w = r.note === '#change-back' ? t('tx_change_back') : r.note === 'Opening due' ? t('opening_due_note') : r.note === '#quick baki' ? t('hs_baki_added') : t('tx_adjust') + (r.note && !r.note.startsWith('#') ? ' · ' + esc(noteText(r.note)) : '');
    if (r.fromQuick) w += `<small class="muted kq">${esc(t('hs_quick_tag', { tag: r.quickTag || '' }))}</small>`;
    if (r.vid && !r.voided) w = `<span class="kw-v">${voiceCell(r.vid, r.vms)}</span>` + w; // (b081: its voice note, at the right)
    if (r.voided) w += ` <small class="htag void">${t('hs_tag_voided')}</small>`;
    // b073: each baki line says where it stands: "৳২০ বাকি · ৳৩০ আদায়" (tap → আদায়), or ✓ আদায় হয়েছে
    else if (r.bk && !amountsHidden()) w += r.bk.left > 0 ? `<small class="kh-bk"><span class="bk-due">${t('bk_left', { a: fmt(r.bk.left) })}</span>${r.bk.collected > 0 ? ' · ' + esc(t('bk_collected', { a: fmt(r.bk.collected) })) : ''} <span class="bk-tap">${t('bk_tap')} ›</span></small>` : `<small class="kh-bk"><span class="bk-done">✓ ${t('bk_done')}</span></small>`;
    return w;
  };
  /** The customer page's khata: filled in after the page is drawn. */
  async function loadKhataTable() {
    const hosts = $$('.kh-sec[data-kh]'); if (!hosts.length) return;
    const id = hosts[0].dataset.kh;
    if (hosts[0].classList.contains('kpg-sec')) return loadKhPage(hosts[0], id); // (b090)
    if (S.khFor !== id || !S.khPer) { S.khFor = id; S.khPer = { k: 'month' }; S.khVoid = false; }
    const [from, to] = stmtRange(S.khPer);
    let st;
    try { st = await fl.call('svc.khataStatement', { id, from, to, showVoided: S.khVoid }); } catch (e) { hosts.forEach((h) => { h.innerHTML = `<div class="err">${esc(e.message)}</div>`; }); return; }
    if (S.current !== id) return;
    const endsToday = to >= Date.now();
    const net = st.net, m = (v) => (amountsHidden() && !S.revealDetail ? '•••' : fmt(Math.abs(v)));
    const html = `<h4>${t('hs_khata_h')}</h4>${stmtTools(S.khPer, true)}
      <div class="kh-sum"><span>${t('hs_took')} <b class="plus">${m(st.took)}</b> · ${t('hs_paid')} <b class="minus">${m(st.paid)}</b>${st.returned > 0 ? ` · ${t('hs_return')} <b>${m(st.returned)}</b>` : ''}</span><span class="kh-net ${net > 0 ? 'plus' : net < 0 ? 'minus' : ''}">${net > 0 ? '+' : net < 0 ? '−' : ''}${m(net)}</span></div>
      <div class="kh-wrap">${stmtTable(st, khWhat, t('hs_opening'))}</div>
      ${st.closing > 0 && bigW(st.closing) ? `<div class="kh-words">${t('hs_closing_words')} ${bigW(st.closing)}</div>` : ''}
      ${endsToday && st.closing !== st.owes ? `<div class="err kh-check" data-kcheck="bad">${t('hs_check_bad')}</div>` : ''}
      <label class="check kh-void"><input type="checkbox" data-kvoid ${S.khVoid ? 'checked' : ''}> ${t('hs_show_voided')}</label>`;
    S.khHtml = html;
    hosts.forEach((h) => {
      h.innerHTML = html;
      $$('[data-kp]', h).forEach((b) => (b.onclick = () => { if (b.dataset.kp === 'custom') { histCalendar((a, z) => { S.khPer = { k: 'custom', from: a, to: z }; loadKhataTable(); }); return; } S.khPer = { k: b.dataset.kp }; loadKhataTable(); }));
      $$('[data-ke]', h).forEach((r) => (r.onclick = () => { const x = st.rows.find((y) => y.id === r.dataset.ke); if (x && !x.voided && collectFromRow({ ...x, customerId: id }, x.id)) return; entrySheet(r.dataset.ke); }));
      const sh = h.querySelector('[data-kshare]'); if (sh) sh.onclick = () => { const c = S.detail && S.detail.customer; if (c) shareKhataDialog(c, S.khPer.k === 'custom' ? 'month' : S.khPer.k); };
      const v = h.querySelector('[data-kvoid]'); if (v) v.onchange = () => { S.khVoid = v.checked; loadKhataTable(); };
      loadProdPhotos(h);
    });
    window.__flKhata = { id, opening: st.opening, closing: st.closing, owes: st.owes, rows: st.rows.length, took: st.took, paid: st.paid, last: st.rows.length ? st.rows[st.rows.length - 1].balance : st.opening }; // (tests)
  }
  /** A supplier's dena, the same way (bought +, paid −). */
  async function loadSupplierTable(s, ledger, voided, owed) {
    const h = $('#supKh'); if (!h) return;
    if (S.supFor !== s.id) { S.supFor = s.id; S.supPer = { k: 'all' }; }
    const [from, to] = stmtRange(S.supPer);
    let st;
    try { st = await fl.call('svc.supplierStatement', { id: s.id, from, to, showVoided: true }); } catch (e) { h.innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
    const what = (r) => (r.type === 'purchase' ? esc(itemsShort(r.items, 3)) || t('hs_bought') : t('hs_paid_m', { m: methodName(r.method) })) + (r.voided ? ` <small class="htag void">${t('hs_tag_voided')}</small>` : '');
    h.innerHTML = `<h4>${t('hs_dena_h')}</h4>${stmtTools(S.supPer, false)}
      <div class="kh-sum"><span>${t('hs_bought')} <b class="plus">${fmt(st.bought)}</b> · ${t('hs_paid')} <b class="minus">${fmt(st.paid)}</b></span><span class="kh-net ${st.net > 0 ? 'plus' : st.net < 0 ? 'minus' : ''}">${st.net > 0 ? '+' : st.net < 0 ? '−' : ''}${fmt(Math.abs(st.net))}</span></div>
      <div class="kh-wrap">${stmtTable(st, what, t('hs_opening_dena'))}</div>`;
    $$('[data-kp]', h).forEach((b) => (b.onclick = () => { if (b.dataset.kp === 'custom') { histCalendar((a, z) => { S.supPer = { k: 'custom', from: a, to: z }; supplierLedger(s.id); }); return; } S.supPer = { k: b.dataset.kp }; loadSupplierTable(s, ledger, voided, owed); }));
    $$('[data-ke]', h).forEach((r) => (r.onclick = () => supEntryDialog(s, ledger.find((x) => x.id === r.dataset.ke), voided.has(r.dataset.ke), owed)));
    window.__flDena = { closing: st.closing, owed: st.owed, rows: st.rows.length }; // (tests)
  }

  // ---------- Khata (who owes): credit tracking ----------
  S.khata = { sort: 'due', min: 0, q: '' };
  /** "আজ সকাল ১০:১২" / "গতকাল সকাল ১০:১২" / "২ দিন আগে" — '' for a missing or broken time (never "NaN") */
  function relWhen(ts) {
    if (!I18N.okTs(ts)) return '';
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const d = Math.max(0, Math.round((d0 - new Date(new Date(ts).setHours(0, 0, 0, 0))) / DAY));
    return d <= 1 ? relDay(ts) + ' ' + fmtTime(ts) : t('n_days_ago', { n: digits(d) });
  }
  /** "১৫ দিন আগে" / "আজ" / "গতকাল" for a day (no time) — '' when missing */
  function relDays(ts) {
    if (!I18N.okTs(ts)) return '';
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const d = Math.max(0, Math.round((d0 - new Date(new Date(ts).setHours(0, 0, 0, 0))) / DAY));
    return d === 0 ? t('today') : d === 1 ? t('yesterday') : t('n_days_ago', { n: digits(d) });
  }
  /** What a nameless baki was for: "চিনি ১ কেজি" (+N), or its note */
  function quickWhat(q) {
    if (!q) return '';
    if (q.first) return q.first + (q.qty ? ' ' + locDigits(Number(Number(q.qty).toFixed(3))) + (q.unit && !/^(pcs?|pieces?)$/i.test(q.unit) ? ' ' + unitText(q.unit) : '') : '') + (q.more ? ' +' + digits(q.more) : '');
    return q.note || '';
  }
  /** A nameless baki's two lines: the tag (or "নাম ছাড়া বাকি"), then "<when> · <what>" */
  const quickTitle = (c) => (c.notes || '').trim() || t('quick_baki');
  const quickSub = (c, q) => [relWhen(c.created_at) || relWhen(q && q.at), quickWhat(q)].filter(Boolean).join(' · ');
  // the green camera badge: their face is saved, the camera will know them
  const faceBadge = (c) => (c && c.faces > 0 ? `<i class="face-ok" title="${t('face_known')}" aria-label="${t('face_known')}">${li('<path d="M4 8h3l2-2.500h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.200"/>', 12)}</i>` : '');
  async function renderKhata() {
    const el = $('#v-khata'); if (!el) return;
    try { await reloadCustomers(); } catch (e) { /* keep what we have */ }
    let rep, anal, qinfo = {};
    const [kf, kt] = rangeFor('month');
    if (can('reports.view')) {
      try { rep = await call('svc.report', { from: kf, to: kt }); } catch (e) { return; }
      try { anal = await call('svc.analytics', { from: kf, to: kt }); } catch (e) { anal = null; }
    } else { // a cashier sees the খাতা too: the list and the pages, without the report panels
      let lp = {}; try { lp = await fl.call('svc.khataLastPay'); } catch (e) { lp = {}; }
      rep = { dueAging: null, debtors: Object.entries(lp).map(([id, at]) => ({ id, lastPayment: at })) }; anal = null;
    }
    try { qinfo = await fl.call('svc.quickInfo'); } catch (e) { qinfo = {}; }
    S.qinfo = qinfo;
    let qst = {}; try { qst = await fl.call('svc.quickStatus'); } catch (e) { qst = {}; } // b073: what is left / collected on each
    S.qstat = qst;
    const need = (S.customers || []).filter((c) => !c.quick && c.has_photo !== 0).map((c) => c.id).filter((id) => { const c = S.byId.get(id), ph = S.photos.get(id); return c && (!ph || ph.v !== c.updated_at); }).slice(0, 200);
    if (need.length) { try { const res = await fl.call('svc.photos', { ids: need }); for (const [id, v] of Object.entries(res)) S.photos.set(id, v); } catch (e) {} }
    if (!S.settingsOk) { try { await reloadSettings(); } catch (e) {} }
    const o = owingCounts();
    const quickList = S.customers.filter((c) => c.quick && c.due > 0).sort((a, b) => (b.created_at || (qinfo[b.id] || {}).at || 0) - (a.created_at || (qinfo[a.id] || {}).at || 0));
    const quickSum = quickList.reduce((a, c) => a + c.due, 0);
    // b073: nameless baki paid off in the last 30 days: folded at the bottom of the box ("শোধ হয়েছে (N) ›")
    const paidList = S.customers.filter((c) => c.quick && c.due <= 0 && qst[c.id] && qst[c.id].left === 0 && qst[c.id].lastAt && Date.now() - qst[c.id].lastAt < 30 * DAY)
      .sort((a, b) => qst[b.id].lastAt - qst[a.id].lastAt);
    const staleDays = Math.max(0, parseInt((S.settings && S.settings.counter && S.settings.counter.quickBakiStaleDays), 10) || 0);
    const staleN = staleDays ? quickList.filter((c) => { const at = c.created_at || (qinfo[c.id] || {}).at; return at && Date.now() - at > staleDays * DAY; }).length : 0;
    const nudgeOff = (() => { try { return localStorage.getItem('fl.quickNudgeOff') === toDateInput(Date.now()); } catch (e) { return false; } })();
    const ag = rep.dueAging;
    const aging = [['aging_0', 'd0', 'n0'], ['aging_30', 'd30', 'n30'], ['aging_60', 'd60', 'n60'], ['aging_90', 'd90', 'n90']];
    if (S.khata.quickOpen === undefined) S.khata.quickOpen = PHONE ? false : quickList.length <= 3; // (b101: one line on phones until tapped)
    if (PHONE) { if (!S.khata.kpInit) { S.khata.kpInit = true; S.khata.sort = ''; } if (!KP_SORTS.includes(S.khata.sort)) { let sv = ''; try { sv = localStorage.getItem('fl.khSort2') || ''; } catch (e) { sv = ''; } S.khata.sort = KP_SORTS.includes(sv) ? sv : 'due'; } } // (b101: বাকি বেশি first; the choice is remembered)
    if (PHONE) { try { S.remMap = (await fl.call('svc.remindMap')) || S.remMap; } catch (e) { /* the rows show no reminder */ } }
    else if (!['due', 'long', 'all'].includes(S.khata.sort)) S.khata.sort = 'due';
    const lastPay = Object.fromEntries(rep.debtors.map((d) => [d.id, d.lastPayment]));
    const sinceText = (ts) => relDays(ts);
    const canCall = PHONE;
    el.innerHTML = `<div class="khata">
      <div class="kh-hero"><div class="kh-hero-l"><span>${t('total_due_now')}</span><b>${amountsHidden() ? '•••' : fmt(o.total)}</b></div>
        <div class="kh-hero-n"><b>${t('n_people', { n: digits(o.named) })}</b>${o.quick ? `<span>+ ${t('n_nameless', { n: digits(o.quick) })}</span>` : ''}</div></div>
      <div class="kh-search"><span class="ks-ic" aria-hidden="true">${li('<circle cx="11" cy="11" r="6.500"/><path d="m20 20-4.200-4.200"/>', 20)}</span><input id="khSearch" type="search" placeholder="${t('kh_search_ph')}" autocomplete="off" inputmode="search" value="${esc(S.khata.q)}"><button type="button" class="micb sm hidden" id="khMic" aria-label="${t('voice_say_item')}">${MIC}</button></div>
      <div class="kh-sort" role="radiogroup">${[['due', t('kf_owing')], ['long', t('kf_long')], ['all', t('kf_all', { n: digits(S.customers.filter((c) => !c.quick).length) })]].map(([v, lab]) => `<button type="button" role="radio" class="kchip${S.khata.sort === v ? ' on' : ''}" data-ksort="${v}" aria-checked="${S.khata.sort === v}">${esc(lab)}</button>`).join('')}</div>
      ${S.khata.min || S.khata.today ? `<div class="kh-minnote">${[S.khata.today ? t('kh_today_on') : '', S.khata.min ? t('kh_min_on', { amt: fmt(S.khata.min) }) : ''].filter(Boolean).join(' · ')} <button type="button" class="linkish" id="khMinOff">${t('kh_min_off')}</button></div>` : ''}
      <div class="kh-list" id="khList"></div>
      ${quickList.length || paidList.length ? `<section class="kh-quick${S.khata.quickOpen ? ' open' : ''}" id="khQuick">
        <button type="button" class="kq-head" id="kqToggle" aria-expanded="${S.khata.quickOpen}"><span class="kq-ttl"><span>${t('quick_baki')} · ${t('n_nameless_short', { n: digits(quickList.length) })} · <b class="kq-sum">${amountsHidden() ? '•••' : fmt(quickSum)}</b>${staleN ? `<span class="kq-badge">${digits(staleN)}</span>` : ''}</span><small class="kq-sub">${t('kq_tap_sub2')}</small></span><span class="kq-chev" aria-hidden="true">▾</span></button>
        ${staleN && !nudgeOff ? `<div class="kq-nudge" id="kqNudge"><span>${t('quick_stale_nudge', { n: digits(staleN) })}</span><button type="button" class="kq-x" id="kqDismiss" aria-label="${t('dismiss')}">×</button></div>` : ''}
        <div class="kq-rows">${quickList.map((c) => { const st = qst[c.id]; const part = st && st.collected > 0 && st.left > 0; return `<div role="button" tabindex="0" class="kq-row" data-qsheet="${esc(c.id)}"><span class="av sm anon q">?</span><span class="kq-m"><b>${esc(quickTitle(c))}</b><small>${esc(part ? t('bk_part_left', { a: fmt(st.collected), b: fmt(st.left) }) : quickSub(c, qinfo[c.id]))}</small></span>${voiceCell(c.voice_ms ? c.id : '', c.voice_ms)}<span class="bk-r"><span class="bk-due kq-amt">${amountsHidden() ? '•••' : fmt(c.due)}</span></span></div>`; }).join('')}</div>
        ${paidList.length ? `<details class="kq-paid" id="kqPaid"><summary>${t('bk_settled_n', { n: digits(paidList.length) })} ›</summary>
          <div class="kq-rows">${paidList.map((c) => `<div role="button" tabindex="0" class="kq-row done" data-qdone="${esc(c.id)}"><span class="av sm anon q">?</span><span class="kq-m"><b>${esc(quickTitle(c))}</b><small>${esc(relWhen(qst[c.id].lastAt))}</small></span>${voiceCell(c.voice_ms ? c.id : '', c.voice_ms)}<span class="bk-r"><s class="bk-struck">${fmt(qst[c.id].orig)}</s><span class="bk-done">✓ ${t('bk_done')}</span></span></div>`).join('')}</div></details>` : ''}
      </section>` : ''}
      ${can('customer.create') ? `<button type="button" class="kh-new2 big outline" id="khNew">+ ${t('new_customer')}</button>` : ''}
      <p class="kh-legend">${li('<path d="M4 8h3l2-2.500h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.200"/>', 14)}<span>${t('kh_legend')}</span></p>
      ${ag ? `<section class="panel kh-aging"><div class="panel-h"><h3>${t('dues_by_age')}</h3></div><div class="scroll"><table><tbody>
        ${aging.map(([lbl, dk, nk]) => `<tr><td>${t(lbl)} <small class="muted">(${fmtNum(ag[nk])})</small></td><td class="num ${dk === 'd90' && ag[dk] ? 'plus' : ''}">${fmt(ag[dk], false)}</td></tr>`).join('')}
      </tbody></table></div></section>` : ''}
      ${anal && anal.slow && anal.slow.length ? `<section class="panel kh-slow"><div class="panel-h"><h3>${t('slow_payers')}</h3></div><div class="scroll"><table><thead><tr><th>${t('customer')}</th><th class="num">${t('days_since_pay')}</th><th class="num">${t('amount_due')}</th></tr></thead><tbody>
        ${anal.slow.map((c) => `<tr data-open="${esc(c.id)}" style="cursor:pointer"><td><div class="who">${avatar(S.byId.get(c.id) || c, 'av sm')}<span>${esc(c.name)}</span></div></td><td class="num ${c.days >= 60 ? 'minus' : ''}">${fmtNum(c.days)}</td><td class="num plus">${fmt(c.due, false)}</td></tr>`).join('')}
      </tbody></table></div></section>` : ''}
    </div>`;
    const drawList = () => {
      const box = $('#khList'); if (!box) return;
      if (PHONE) { khDrawPages(box, lastPay); return; } // (b090: the page list)
      const q = S.khata.q.trim();
      const all = S.khata.sort === 'all';
      const paidAt = (c) => lastPay[c.id] || c.last_paid || 0;
      const since = (c) => paidAt(c) || c.created_at || 0;
      let list = S.customers.filter((c) => !c.quick && (all || q || S.khata.today ? true : c.due > 0) && (!S.khata.min || c.due >= S.khata.min));
      if (S.khata.sort === 'long' && !q) list = list.filter((c) => c.due > 0 && Date.now() - since(c) >= 30 * DAY);
      if (S.khata.today) list = list.filter((c) => c.last_visit && sameDay(c.last_visit, Date.now()));
      const pq = q ? pageQ(q) : null;
      if (q) list = list.filter((c) => (pq && c.page_no === pq) || FLTextMatch.matchPerson(q, c.name, c.phone));
      list.sort((a, b) => S.khata.sort === 'long' ? since(a) - since(b) : (b.due || 0) - (a.due || 0) || (b.last_visit || 0) - (a.last_visit || 0) || a.name.localeCompare(b.name, 'bn'));
      if (pq) list = list.filter((c) => c.page_no === pq).concat(list.filter((c) => c.page_no !== pq)); // (b069: "২৭" finds page 27 first)
      // "টাকা দিয়েছে: আজ / গতকাল / N দিন আগে / কখনো না" (never "NaN")
      const second = (c) => t('kh_paid_when', { when: relDays(paidAt(c)) || t('never_word') });
      box.innerHTML = list.length ? list.map((c) => `<div class="kh-row" data-open="${esc(c.id)}" role="button" tabindex="0"><span class="avw">${avatar(c, 'av')}${faceBadge(c)}</span>
        <span class="kh-m"><b>${pageBadge(c)}${esc(c.name)}</b><small>${esc(second(c))}</small></span>
        <span class="kh-r">${c.due > 0 ? `<b class="kh-due pill">${fmtDue(c.due)}</b>` : `<b class="kh-clear pill">${t('no_baki')}</b>`}${c.due > 0 && overLimit(c) ? `<small class="kh-over">${t('over_limit_tag')}</small>` : ''}</span>
        ${canCall && c.phone ? `<button type="button" class="kh-call" data-kcall="${esc(c.id)}" aria-label="${t('call_word')}">${li(P_PHONE, 18)}</button>` : ''}</div>`).join('')
        : `<div class="empty"><span class="ico">${ICON_USER}</span>${t(S.khata.q || S.khata.min || S.khata.today ? 'no_matches' : S.khata.sort === 'long' ? 'kf_long_none' : 'khata_none')}</div>`;
      $$('[data-open]', box).forEach((b) => { b.onclick = (e) => { if (e.target.closest('[data-kcall]')) return; showCustomer(b.dataset.open, false, false); }; b.onkeydown = (e) => { if (e.key === 'Enter') b.click(); }; });
      $$('[data-kcall]', box).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); const c = S.byId.get(b.dataset.kcall); if (c) callCustomer(c); }));
    };
    if (PHONE) khPhoneLayout(el, o, drawList);
    S.khDraw = drawList;
    if (PHONE) rmTodayCard(); // b093: "আজ চাইতে হবে"
    drawList();
    $('#khSearch').addEventListener('input', (e) => { S.khata.q = e.target.value; drawList(); });
    speechReady().then((ok) => { const m = $('#khMic'); if (!ok || !m) return; m.classList.remove('hidden'); m.onclick = async () => { const said = await listenOnce(); if (said) { $('#khSearch').value = said; S.khata.q = said; drawList(); } }; });
    $$('[data-ksort]', el).forEach((b) => (b.onclick = () => { S.khata.sort = b.dataset.ksort; $$('[data-ksort]', el).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); }); drawList(); }));
    const mo = $('#khMinOff'); if (mo) mo.onclick = () => { S.khata.min = 0; S.khata.today = false; renderKhata(); };
    const kn = $('#khNew'); if (kn) kn.onclick = () => registerDialog(null, true, async () => { await reloadCustomers(); renderKhata(); });
    const kq = $('#khQuick');
    if (kq) {
      $('#kqToggle').onclick = () => { S.khata.quickOpen = !S.khata.quickOpen; kq.classList.toggle('open', S.khata.quickOpen); $('#kqToggle').setAttribute('aria-expanded', String(S.khata.quickOpen)); };
      $$('[data-qsheet]', kq).forEach((b) => (b.onclick = () => { const c = S.byId.get(b.dataset.qsheet); if (c) quickSheet(c); }));
      $$('[data-qdone]', kq).forEach((b) => (b.onclick = () => { const c = S.byId.get(b.dataset.qdone); if (c) quickDetails(c); }));
      const dz = $('#kqDismiss'); if (dz) dz.onclick = () => { try { localStorage.setItem('fl.quickNudgeOff', toDateInput(Date.now())); } catch (e) {} const n = $('#kqNudge'); if (n) n.remove(); };
    }
    $$('[data-open]', $('.kh-slow') || el).forEach((b) => { if (!b.closest('#khList')) b.onclick = () => showCustomer(b.dataset.open, false, false); });
    // the tools, in the header ⋮
    const csv = () => fl.call('file.saveText', { name: `faceledger-baki-${toDateInput(Date.now())}.csv`, content: toCsv([['name', 'phone', 'due', 'last_paid'], ...S.customers.filter((c) => c.due > 0).sort((a, b) => b.due - a.due).map((c) => [c.name || (c.notes || ''), c.phone, c.due / 100, lastPay[c.id] ? new Date(lastPay[c.id]).toISOString().slice(0, 10) : ''])]) });
    const minDue = () => openDialog({ html: `<h2>${t('kh_min_title')}</h2><label>${t('min_due')}<input name="min" inputmode="decimal" value="${S.khata.min ? M.toInputString(S.khata.min) : ''}" placeholder="${t('kh_min_ph')}"></label>${foot(t('kh_min_apply'))}`,
      onSubmit: (f) => { S.khata.min = M.toPaisa(f.min.value) || 0; renderKhata(); } });
    const smsAll = async () => {
      const min = S.khata.min || 100;
      const targets = await call('svc.smsBulkTargets', { minDue: min });
      if (!targets.length) { toast(t('no_matches')); return; }
      const rows = [];
      for (const x of targets.slice(0, 200)) { const pr = await fl.call('svc.smsPreview', { customerId: x.id }); rows.push({ ...x, phone: pr.phone, text: pr.text, parts: pr.parts }); }
      const parts = rows.reduce((a, r) => a + (r.parts || 1), 0);
      // first: how many, and what it costs
      openDialog({ html: `<h2>${t('sms_all_title')}</h2><p class="sms-all-sum">${t('sms_all_sum', { n: digits(rows.length), parts: digits(parts) })}</p><p class="muted">${t('sms_all_cost')}</p>${foot(t('sms_all_go'))}`,
        onSubmit: () => setTimeout(() => openDialog({ wide: true, html: `<h2>${t('reminders_list')}</h2><small class="muted">${t('reminder_offline')}</small><table><tbody>${rows.map((r) => `<tr><td>${esc(r.name)}<br><small class="muted">${fmtPhone(r.phone)}</small></td><td class="num plus">${fmt(r.due)}</td>
          <td style="white-space:nowrap"><a class="btnlink wa-btn" target="_blank" rel="noopener" data-remind="${esc(r.id)}" data-via="wa" href="${esc(waLink(r.phone, r.text))}">${waLogo()}<span>${t('wa_send')}</span></a> <a class="btnlink" data-remind="${esc(r.id)}" data-via="sms" href="${esc(smsLink(r.phone, r.text))}">${t('sms_send')}</a></td></tr>`).join('')}</tbody></table>
          <div class="dlg-foot"><button type="button" data-close>${t('close')}</button></div>` }), 0) });
    };
    setHeaderMenu([
      { label: t(S.khata.today ? 'kh_today_off' : 'kh_today_menu'), icon: '<circle cx="12" cy="8" r="3.500"/><path d="M5 20c1-4 4-6 7-6s6 2 7 6"/>', run: () => { S.khata.today = !S.khata.today; renderKhata(); } },
      { label: t('kh_min_menu'), icon: '<path d="M4 6h16M7 12h10M10 18h4"/>', run: minDue },
      ...(can('sms.send') ? [{ label: t('sms_all_menu'), icon: '<path d="M4 5h16v11H8l-4 3.500z"/>', run: smsAll }] : []),
      { label: t('kh_csv_menu'), icon: '<path d="M12 4v11M7.500 10.500 12 15l4.500-4.500M5 20h14"/>', run: csv },
      ...(PHONE ? [{ label: t('ks_title'), icon: KP_TAG_IC, run: () => { S.settingsTab = 'khrules'; S.settingsOpen = true; setTab('settings'); } }] : []),
    ]);
    if (S.khRestore != null) { const y = S.khRestore; S.khRestore = null; el.scrollTop = y; requestAnimationFrame(() => { el.scrollTop = y; }); }
  }
  // ================= b090: খাতা = the paper khata (page list · khata page · page turn · send page · new customer) =================
  const KP_SORTS = ['due', 'recent', 'name', 'page']; // (b101: বাকি বেশি first; পাতা last, and only while page numbers are shown)
  /** b101 খাতার নিয়ম: the small পাতা tag in the list; a new customer's page filled in by itself. */
  const khCfg = () => { const k = (S.settings && S.settings.khata) || {}; return { showPages: k.showPages !== 'false', autoPage: k.autoPage !== 'false' }; };
  const KP_TAG_IC = '<rect x="6" y="4" width="12" height="16" rx="1.500"/><path d="M9.500 4v16"/>';
  const KP_BELL = '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>';
  const KP_BOOK = '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>';
  document.addEventListener('click', (e) => { if (e.target.closest('#khFind') && S.tab === 'khata' && S.khFindRun) S.khFindRun(); });
  const kpNamed = () => (S.customers || []).filter((c) => !c.quick);
  const kpPaged = () => kpNamed().filter((c) => c.page_no).sort((a, b) => a.page_no - b.page_no);
  /** The lowest page nobody has, from `from` up. */
  function kpFreePage(from) { const used = new Set(kpNamed().map((c) => c.page_no).filter(Boolean)); let n = Math.max(1, from || (used.size ? Math.min(...used) : 1)); while (used.has(n)) n++; return n; } // (no `from`: the first gap after the lowest page in use)
  /** 📞: the phone's dialer with the number filled in; no number → "মোবাইল নম্বর নেই — যোগ করুন". */
  function khCall(c) {
    if (telLink(c.phone)) return callCustomer(c);
    openDialog({ sheet: 'up', html: `<div class="kp-ask"><h2>${t('kp_no_phone')}</h2><p class="muted">${esc(c.name || '')}</p>${can('customer.edit') ? `<button type="button" class="primary big" id="kpAddPhone">${t('kp_add_phone')}</button>` : ''}<button type="button" class="linkish" data-close>${t('cancel')}</button></div>`,
      onOpen() { const b = $('#kpAddPhone'); if (b) b.onclick = () => { closeDialog(); editDialog(S.byId.get(c.id) || c); }; } });
  }
  /** b101: the khata list on phones — the summary, one search box + "+ নতুন", the sort chips, the nameless baki in one line, then the names. */
  function khPhoneLayout(el, o, drawList) {
    const named = kpNamed(), owing = named.filter((c) => c.due > 0).length;
    const hn = $('.kh-hero-n', el);
    if (hn) hn.innerHTML = `<b>${t('kp_n_cust', { n: digits(named.length) })}</b><span>${t('kp_n_owe', { n: digits(owing) })}${o.quick ? ` · ${t('kp_n_noname', { n: digits(o.quick) })}` : ''}</span>`;
    const hero = $('.kh-hero', el), quick = $('#khQuick', el), list = $('#khList', el), search = $('.kh-search', el), sort = $('.kh-sort', el);
    el.firstElementChild.classList.add('kp');
    const find = document.createElement('div'); find.className = 'kp-find';
    hero.after(find);
    if (search) { find.appendChild(search); search.classList.remove('hidden'); const inp = $('#khSearch', search); if (inp) { inp.placeholder = t(window.innerWidth < 340 ? 'kp_find_ph_s' : 'kp_find_ph'); inp.setAttribute('aria-label', t('kp_find_ph')); } /* (b102: shorter under 340dp) */ }
    if (can('customer.create')) { const nb = document.createElement('button'); nb.type = 'button'; nb.className = 'kp-new2'; nb.id = 'kpNew'; nb.textContent = '+ ' + t('kp_new_short'); nb.onclick = () => newCustomerSheet(); find.appendChild(nb); }
    const cfg = khCfg();
    if (!cfg.showPages && S.khata.sort === 'page') S.khata.sort = 'due';
    if (sort) { find.after(sort); sort.innerHTML = KP_SORTS.filter((k) => k !== 'page' || cfg.showPages).map((k) => `<button type="button" role="radio" class="kchip${S.khata.sort === k ? ' on' : ''}" data-kps="${k}" aria-checked="${S.khata.sort === k}">${t('kp_sort_' + k)}</button>`).join('');
      $$('[data-kps]', sort).forEach((b) => (b.onclick = () => { S.khata.sort = b.dataset.kps; try { localStorage.setItem('fl.khSort2', S.khata.sort); } catch (e) { /* */ } $$('[data-kps]', sort).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); }); drawList(); })); }
    // the nameless baki: one dashed line ("নাম ছাড়া বাকি · ২টি — চাপ দিয়ে নাম যোগ করুন — ৳৫৩০ ›"); tap opens the list as before
    if (quick) {
      (sort || find).after(quick);
      const ql = S.customers.filter((c) => c.quick && c.due > 0), qs = ql.reduce((a, c) => a + c.due, 0);
      const kt = $('#kqToggle', quick);
      if (kt) kt.innerHTML = `<span class="kq-q" aria-hidden="true">?</span><span class="kq-ttl"><b>${t('cs_nameless_sub')} · ${t('n_nameless_short', { n: digits(ql.length) })}</b><small class="kq-sub">${t('kq_tap_name')}</small></span><span class="kq-amt">${amountsHidden() ? '•••' : fmt(qs)} <i>›</i></span>`;
    }
    if (list) list.classList.add('kp-list');
    const old = $('#khNew', el); if (old) old.remove();
    const lg = $('.kh-legend', el); if (lg) lg.remove();
    S.khFindRun = () => { const i = $('#khSearch'); if (i) i.focus(); };
  }
  /** "১২ দিন আগে" · "আজ নিয়েছে" · "আজ দিয়েছে" · "কিছু দেয়নি" */
  function kpLast(c, pa) {
    const now = Date.now();
    if (pa && sameDay(pa, now)) return t('kp_l_paid_today');
    if (c.last_tx && sameDay(c.last_tx, now)) return t('kp_l_took_today');
    if (pa) return relDays(pa);
    return t('kp_l_never');
  }
  const kpTag = (c) => (c.page_no && khCfg().showPages ? `<span class="kp-tag">${li(KP_TAG_IC, 11)}<span>${t('page_word')} ${locDigits(c.page_no)}</span></span>` : '');
  /** One customer in the khata list: avatar · name, (পাতা tag) last activity · amount (+ the reminder) · call. */
  function kpRowHtml(c, pa) {
    const v = c.due > 0 && S.remMap && S.remMap.c ? S.remMap.c[c.id] : null;
    const rem = v ? `<small class="kp-rem${v.missed ? ' miss' : ''}">${li(KP_BELL, 12)}<span>${esc(v.missed ? rmPillText(v) : `${rmShortDay(v.at)} ${rmShortTime(v.at).replace(/^\S+ (?=\S+টা$|\S+:\S+$)/, '')}`)}</span></small>` : ''; // (b101: "সোম ৯টা" — short, so the name side keeps its room)
    const amt = c.due > 0 ? `<strong class="kp-amt">${fmtDue(c.due)}</strong>` : c.due < 0 ? `<strong class="kp-adv">${t('advance')} ${fmtDue(-c.due)}</strong>` : `<span class="kp-clear2">${t('no_baki')}</span>`;
    return `<div class="kp-row kr2" data-open="${esc(c.id)}" role="button" tabindex="0"><span class="avw">${avatar(c, 'av')}${faceBadge(c)}</span>
      <span class="kp-m"><span class="kp-l1"><b>${esc(c.name)}</b></span><span class="kp-sub">${kpTag(c)}<span class="kp-when">${esc(kpLast(c, pa))}</span></span></span>
      <span class="kp-r">${amt}${rem}</span>
      <button type="button" class="kp-call" data-kcall="${esc(c.id)}" aria-label="${t('call_word')}">${li(P_PHONE, 18)}</button></div>`;
  }
  function khDrawPages(box, lastPay) {
    const q = (S.khata.q || '').trim(), sort = S.khata.sort;
    const paidAt = (c) => lastPay[c.id] || c.last_paid || 0;
    let list = kpNamed().filter((c) => !S.khata.min || c.due >= S.khata.min);
    if (S.khata.today) list = list.filter((c) => c.last_visit && sameDay(c.last_visit, Date.now()));
    const coll = new Intl.Collator((S.lang || I18N.getLang()) === 'bn' ? ['bn', 'en'] : ['en', 'bn'], { sensitivity: 'base', numeric: true });
    const byPage = (a, b) => (a.page_no || 1e9) - (b.page_no || 1e9) || coll.compare(a.name || '', b.name || '');
    const lastAct = (c) => Math.max(c.last_tx || 0, c.last_visit || 0, c.created_at || 0);
    if (sort === 'recent') list.sort((a, b) => lastAct(b) - lastAct(a));
    else if (sort === 'name') list.sort((a, b) => coll.compare(a.name || '', b.name || ''));
    else if (sort === 'page') list.sort(byPage);
    else list.sort((a, b) => (b.due || 0) - (a.due || 0) || lastAct(b) - lastAct(a));
    const row = (c) => kpRowHtml(c, paidAt(c));
    let html = '';
    if (q) {
      // b101: only digits → that page on top (a big card), then the name / phone matches; an unused number → "পাতা ১২ খালি — …"
      const num = /^[0-9০-৯]+$/.test(q) ? pageQ(q) : null;
      const hit = num ? kpNamed().find((c) => c.page_no === num) : null;
      const matches = list.filter((c) => c !== hit && FLTextMatch.matchPerson(q, c.name, c.phone));
      if (hit) html += `<button type="button" class="kp-hit" data-open="${esc(hit.id)}"><span class="kp-hit-pg"><small>${t('page_word')}</small><b>${locDigits(hit.page_no)}</b></span>
        <span class="kp-hit-m"><b>${esc(hit.name)}</b><small>${esc([hit.phone ? showPhone(hit.phone) : '', hit.area || ''].filter(Boolean).join(' · '))}</small></span>
        <span class="kp-hit-r">${hit.due > 0 ? `<strong>${fmtDue(hit.due)}</strong>` : `<span class="kp-clear2">${t('no_baki')}</span>`}<small>${t('kp_open_short')} ›</small></span></button>`;
      else if (num) html += `<div class="kp-hit empty"><span class="kp-hit-q">${t('kp_page_empty_q', { n: digits(num) })}</span>${can('customer.create') ? `<button type="button" class="kp-new2 sm" data-knew="${num}">+ ${t('kp_new_short')}</button>` : ''}</div>`;
      if (matches.length) html += (num ? `<div class="kp-mlabel">${t('kp_match_label')}</div>` : '') + matches.map(row).join('');
      if (!hit && !num && !matches.length) html = `<div class="empty"><span class="ico">${ICON_USER}</span>${t('no_matches')}</div>`;
      if (num || hit) html += `<p class="kp-snote">${t('kp_search_note')}</p>`;
    } else html = list.map(row).join('');
    box.innerHTML = html || `<div class="empty"><span class="ico">${ICON_USER}</span>${t(S.khata.min || S.khata.today ? 'no_matches' : 'khata_none')}</div>`;
    $$('[data-open]', box).forEach((b) => { b.onclick = (e) => { e.stopPropagation(); if (e.target.closest('[data-kcall]')) return; showCustomer(b.dataset.open, false, false); }; if (b.tagName !== 'BUTTON') b.onkeydown = (e) => { if (e.key === 'Enter') b.click(); }; });
    $$('[data-kcall]', box).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); const c = S.byId.get(b.dataset.kcall); if (c) khCall(c); }));
    $$('[data-knew]', box).forEach((b) => (b.onclick = () => newCustomerSheet(+b.dataset.knew)));
  }
  /** "২, ৩, ৪, ৭" → "২–৪, ৭" */
  const pageRanges = (ps) => { const out = []; for (let i = 0; i < ps.length; i++) { let j = i; while (j + 1 < ps.length && ps[j + 1] === ps[j] + 1) j++; out.push(j > i ? `${locDigits(ps[i])}–${locDigits(ps[j])}` : locDigits(ps[i])); i = j; } return out.join(', '); };
  /** b097 "সবাইকে নম্বর দিন": everyone without a page number gets the next free ones, by name or in the order they were added. */
  async function giveAllPages() {
    const none = kpNamed().filter((c) => !c.page_no); if (!none.length) return;
    let pages = []; try { pages = (await fl.call('svc.previewPages', { n: none.length })).pages; } catch (e) { toast(e.message, 'bad'); return; }
    const coll = new Intl.Collator((S.lang || I18N.getLang()) === 'bn' ? ['bn', 'en'] : ['en', 'bn'], { sensitivity: 'base', numeric: true });
    const orders = { name: none.slice().sort((a, b) => coll.compare(a.name || '', b.name || '')), added: none.slice().sort((a, b) => (a.created_at || 0) - (b.created_at || 0)) };
    let ord = 'name';
    const preview = () => orders[ord].slice(0, 4).map((c, i) => `<div class="ga-r"><b>${locDigits(pages[i])}</b><span>${esc(c.name)}</span></div>`).join('') + (none.length > 4 ? `<div class="ga-r muted"><b>…</b><span>${t('rm_n_more', { n: digits(none.length - 4) })}</span></div>` : '');
    openDialog({ sheet: 'up', html: `<div class="kn ga"><span class="cs-grip" aria-hidden="true"></span><div class="fs-head"><div class="fs-ht"><h2>${t('kp_give_all')}</h2><p class="muted">${t('kp_nopage_banner', { n: digits(none.length) })}</p></div>${txX()}</div>
      <p class="ga-q" id="gaQ"></p>
      <div class="lseg ga-ord" role="radiogroup"><button type="button" role="radio" data-ord="name" class="on" aria-checked="true">${t('kp_ord_name')}</button><button type="button" role="radio" data-ord="added" aria-checked="false">${t('kp_ord_added')}</button></div>
      <div class="ga-list" id="gaList">${preview()}</div><div class="err" id="gaErr" role="alert"></div>
      <button type="button" class="primary big" id="gaGo">${t('kp_give_go', { r: pageRanges(pages) })} ✓</button></div>`,
      onOpen(f) {
        const q = () => { $('#gaQ', f).innerHTML = t(ord === 'name' ? 'kp_give_q_name' : 'kp_give_q_added', { r: `<b>${pageRanges(pages)}</b>` }); $('#gaList', f).innerHTML = preview(); };
        $$('[data-ord]', f).forEach((b) => (b.onclick = () => { ord = b.dataset.ord; $$('[data-ord]', f).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); }); q(); }));
        q();
        $('#gaGo', f).onclick = async () => {
          const go = $('#gaGo', f); go.disabled = true;
          let r; try { r = await call('svc.assignPages', { ids: orders[ord].map((c) => c.id) }, { quiet: true }); } catch (e) { go.disabled = false; $('#gaErr', f).textContent = e.message; return; }
          closeDialog(); toast(t('kp_given_all', { n: digits(r.given.length) })); await reloadCustomers(); renderKhata(); if (S.ksRedraw) S.ksRedraw();
        };
        sheetSwipe(f);
      } });
  }
  /** F) "নতুন কাস্টমার": the next free page fills itself; ফোনবুক picks a number (Android's picker, no permission). */
  function newCustomerSheet(pageNo) {
    const pre = pageNo || (khCfg().autoPage ? kpFreePage(1) : ''); // (b101: the smallest free page, if খাতার নিয়ম says so)
    let wantPhoto = false;
    openDialog({ sheet: 'up', html: `<div class="kn"><span class="cs-grip" aria-hidden="true"></span><div class="fs-head"><div class="fs-ht"><h2>${t('new_customer')}</h2></div>${txX()}</div>
      ${CAN_CAM_SCAN && can('customer.face') ? `<div class="kn-top"><button type="button" class="kn-photo" id="knPhoto" aria-pressed="false"><span>${li('<path d="M4 8h3l2-2.500h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.200"/>', 26)}</span><small>${t('kn_photo')}</small></button></div>` : ''}
      <label><span>${t('name')}</span><input name="name" autocomplete="off" maxlength="120"></label>
      <label><span>${t('kn_mobile')}</span><span class="kn-ph"><input name="phone" inputmode="tel" autocomplete="off" maxlength="20"><button type="button" class="kn-book" id="knBook">${li(KP_BOOK, 18)}<span>${t('kn_phonebook')}</span></button></span></label>
      <label><span>${t('kn_area')}</span><input name="area" maxlength="40" autocomplete="off" placeholder="${t('kn_area_ph')}"></label>
      <label class="pg-field kn-pg"><span>${t('kp_page_field')}</span><input name="pageno" inputmode="numeric" autocomplete="off" maxlength="5" value="${pre ? locDigits(pre) : ''}"></label>
      <small class="pg-help">${t('kp_page_help')}</small>
      <div class="pg-box hidden" id="knHint" role="alert"></div>
      <button type="button" class="kn-old" id="knOld">${li(KP_BOOK, 18)}<span>${t('kn_old_q')}</span><b>${t('kn_old_add')} ›</b></button>
      <div class="err" id="knErr" role="alert"></div>
      <button type="button" class="primary big kn-go" id="knGo">${t('kn_open')} ✓</button></div>`,
      onOpen(f) {
        const er = $('#knErr', f);
        const pg = pageFieldWire(f.pageno, $('#knHint', f), {}); // (b101)
        const pageOk = () => pg.check();
        const ph = $('#knPhoto', f); if (ph) ph.onclick = () => { wantPhoto = !wantPhoto; ph.classList.toggle('on', wantPhoto); ph.setAttribute('aria-pressed', String(wantPhoto)); };
        $('#knBook', f).onclick = async () => {
          let r = null;
          try { r = window.__flPickContact ? await window.__flPickContact() : await fl.call('device.pickContact'); } catch (e) { toast(t('kn_book_none'), 'bad'); return; }
          if (!r || !r.phone) return;
          const n = FLPhone.normalizeBD(r.phone); f.phone.value = n ? '0' + n.replace(/^880/, '') : String(r.phone).replace(/[^\d+]/g, '');
          if (!f.name.value.trim() && r.name) f.name.value = r.name;
        };
        let busy = false;
        const create = async () => {
          er.textContent = '';
          if (!f.name.value.trim()) { er.textContent = t('name_needed'); f.name.focus(); return null; }
          if (!(await pageOk())) { f.pageno.focus(); return null; }
          if (busy) return null; busy = true;
          try { const r = await call('svc.createCustomer', { name: f.name.value.trim(), phone: f.phone.value.trim(), pageNo: f.pageno.value.trim() || null, area: f.area.value.trim(), swapPage: !!pg.swap }, { quiet: true }); await reloadCustomers(); return S.byId.get(r.id) || { id: r.id, name: f.name.value.trim() }; }
          catch (e) { er.textContent = e.message; return null; } finally { busy = false; }
        };
        const openPage = async (c) => { closeDialog(); await showCustomer(c.id, false, false); if (wantPhoto) addFaceDialog(S.byId.get(c.id) || c); };
        $('#knGo', f).onclick = async () => { const c = await create(); if (c) openPage(c); };
        $('#knOld', f).onclick = async () => { const c = await create(); if (c) { closeDialog(); openingSheet(c, () => openPage(c), true); } };
        sheetSwipe(f); setTimeout(() => f.name.focus(), 250);
      } });
  }
  /** "পুরোনো খাতা থেকে আনুন": the one opening line of a page (in the due, never in a day's sales). */
  async function openingSheet(c, after, fresh) {
    let cur = null; try { cur = await fl.call('svc.openingBalance', { customerId: c.id }); } catch (e) { cur = null; }
    const today = toDateInput(Date.now());
    openDialog({ sheet: 'up', html: `<div class="kn ko"><span class="cs-grip" aria-hidden="true"></span><div class="fs-head"><div class="fs-ht"><h2>${t('ko_title')}</h2><p class="muted">${t('ko_sub')}</p></div>${txX()}</div>
      <div class="grid2"><label><span>${t('ko_paper_page')}</span><input name="ppage" inputmode="numeric" maxlength="12" autocomplete="off" value="${esc(cur ? cur.paperPage : c.page_no ? locDigits(c.page_no) : '')}"></label>
        <label><span>${t('ko_amount')}</span><input name="amount" inputmode="decimal" autocomplete="off" class="ko-amt" value="${cur ? esc(M.toInputString(cur.amount)) : ''}" placeholder="৳"></label></div>
      <label><span>${t('ko_until')}</span><input type="date" name="at" max="${today}" value="${cur ? toDateInput(cur.at) : today}"></label>
      <label><span>${t('ko_note')}</span><input name="note" maxlength="120" autocomplete="off" value="${esc(cur ? cur.note : '')}" placeholder="${t('ko_note_ph')}"></label>
      <div class="ko-prev" id="koPrev"></div>
      <div class="err" id="koErr" role="alert"></div>
      <button type="button" class="primary big kn-go" id="koGo">${t(cur ? 'ko_save' : 'ko_start')} ✓</button></div>`,
      onOpen(f) {
        const prev = () => { const a = M.toPaisa(f.amount.value) || 0; const d = f.at.value ? new Date(f.at.value + 'T12:00:00').getTime() : Date.now();
          $('#koPrev', f).innerHTML = `<span class="kd">${digits(new Date(d).getDate())}</span><span class="kw"><b>${t('kp_opening')}</b><small class="kp-old">${t('kp_old_khata')}</small></span><b class="kb">${a > 0 ? fmt(a) : '—'}</b>`; };
        f.amount.addEventListener('input', prev); f.at.addEventListener('change', prev); prev();
        $('#koGo', f).onclick = async () => {
          const a = M.toPaisa(f.amount.value) || 0, er = $('#koErr', f); er.textContent = '';
          if (!(a > 0)) { er.textContent = t('ko_need_amount'); f.amount.focus(); return; }
          const at = f.at.value && f.at.value !== today ? new Date(f.at.value + 'T12:00:00').getTime() : Date.now();
          try { await call('svc.setOpeningBalance', { customerId: c.id, amount: a, at, paperPage: f.ppage.value.trim(), note: f.note.value.trim() }, { quiet: true }); } catch (e) { er.textContent = e.message; return; }
          closeDialog(); toast(t('saved')); await reloadCustomers();
          if (after) after(); else if (S.current === c.id) reloadDetail();
        };
        sheetSwipe(f); if (fresh) setTimeout(() => f.amount.focus(), 250);
      },
      onClose() { /* (a new customer whose sheet is closed without a balance still gets their page) */ } });
    if (fresh && after) { const dlgEl = $('#dlg'); const once = () => { dlgEl.removeEventListener('close', once); setTimeout(() => { if (S.current !== c.id && !dlgEl.open) after(); }, 50); }; dlgEl.addEventListener('close', once); }
  }
  // ---------- B) the khata page ----------
  const kpNeighbours = (c) => { const l = kpPaged(), i = l.findIndex((x) => x.id === c.id); return i < 0 ? { prev: null, next: null } : { prev: l[i - 1] || null, next: l[i + 1] || null }; };
  function khPageHtml(d, c) {
    const due = d.due, ro = S.app.licence.state === 'readonly';
    const nb = kpNeighbours(c);
    const sub = [c.phone ? fmtPhone(c.phone) : '', c.area ? esc(t('kp_village', { v: c.area })) : ''].filter(Boolean).join(' · ');
    const pno = c.page_no || (S.byId.get(c.id) || {}).page_no; // (b096: the পাতা badge whenever there is a page number)
    const pr = d.promise && due > 0 ? `<div class="promise kpg-prom ${d.promise.status}">🔔 <span class="pt">${d.promise.status === 'missed' ? t('kp_prom_was') : t('kp_prom')} <b>${sameDay(d.promise.at, Date.now()) ? t('today') + ', ' : ''}${esc(fmtDate(d.promise.at, sameDay(d.promise.at, Date.now()) ? { weekday: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' }))}</b>${d.promise.amount ? ' · ' + amt(d.promise.amount) : ''}</span>${can('payment.create') ? `<button type="button" class="linkish" data-act="promise">${t('kp_change')}</button>` : ''}</div>` : '';
    const shop = due < 0; // (the customer paid more than owed: the shop owes them — blue, never "−৳" in red)
    const ICO_CALL = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z"/></svg>';
    const ICO_BELL = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>';
    const ICO_WA = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"/><path d="M9 9.5c.5 2 2 3.5 4 4l1.2-1.2 2 1-1 1.7c-3 0-6.7-3.6-6.7-6.7l1.7-1 1 2z"/></svg>';
    const ICO_PRINT = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/></svg>'; // (b098: the reference's 🖨, drawn — no emoji in the app)
    const ICO_SHARE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/></svg>';
    return `<div class="kpg" id="kpg" data-kid="${esc(c.id)}">
      <div class="topfix" id="kpgHead"><div class="paper tb">
        <div class="ptop kpg-top"><div class="kpg-badge">${pno ? `<small>${t('page_word')}</small><b>${locDigits(pno)}</b>` : `<small>${t('page_word')}</small><b>—</b>`}</div>
          <div class="f kpg-who"><b>${esc(c.name)}</b>${sub ? `<small>${sub}</small>` : ''}</div>
          <div class="pbig kpg-due ${due > 0 ? 'owes' : shop ? 'shop' : 'clear'}" ${amountsHidden() ? `data-act="revealDue"` : ''}><small>${shop ? t('kp_shop_owes') : t('kp_total_due')}</small><b>${fmtDue(Math.abs(due), S.revealDetail)}</b></div></div>
        <div class="cact kpg-acts3"><button type="button" class="ca call kpg-call" data-act="kcall" aria-label="${t('call_big')}">${ICO_CALL}<span>${t('call_big')}</span></button><button type="button" class="ca rem kpg-rem" data-act="remind" aria-label="${t('kp_remind')}" ${due > 0 ? '' : 'disabled'}>${ICO_BELL}<span>${t('kp_remind')}</span></button><button type="button" class="ca wa2 kpg-wa" data-act="sharekhata" aria-label="WhatsApp">${ICO_WA}<span>WhatsApp</span></button></div>
        ${rmHeadLine(d, due) || pr}
      </div></div>
      <div class="scroll kpg-mid" id="kpgMid">
        <div class="paper kh-sec kpg-sec" data-kh="${esc(c.id)}">${S.khFor === c.id && S.khHtml ? S.khHtml : `<div class="hv-skel"><i></i><b></b></div>`}</div>
      ${nb.prev || nb.next ? `<div class="flip kpg-nav">${nb.prev ? `<button type="button" class="flipl" data-kpgo="${esc(nb.prev.id)}">‹ ${t('page_word')} ${locDigits(nb.prev.page_no)} · ${esc(nb.prev.name)}</button>` : '<span></span>'}${nb.next ? `<button type="button" class="flipl" data-kpgo="${esc(nb.next.id)}">${t('page_word')} ${locDigits(nb.next.page_no)} · ${esc(nb.next.name)} ›</button>` : '<span></span>'}</div>` : ''}
      </div>
      <div class="kpg-bar" id="kpgBar"><div class="kfoot kpg-main">${can('sale.create') ? `<button type="button" class="kb red kpg-give" data-act="sale" ${ro ? 'disabled' : ''}>+ ${t('kp_gave')}</button>` : ''}${can('payment.create') ? `<button type="button" class="kb green kpg-got" data-act="pay">✓ ${t('kp_got')}</button>` : ''}</div>
        <div class="ksub kpg-small"><button type="button" data-act="sharekhata">${ICO_SHARE}<span>${t('kp_send')}</span></button><button type="button" data-act="stmt">${ICO_PRINT}<span>${t('print')}</span></button>${can('customer.edit') ? `<button type="button" data-act="edit"><span>${t('kp_change')}</span></button>` : ''}</div></div>
    </div>`;
  }
  /** The page's table: তারিখ | বিবরণ | বাকি দিলাম | পেলাম | বাকি থাকল — oldest at the top; the last line is the due everywhere. */
  /** Item names, as text. */
  const kpItems = (items, n = 4) => esc((items || []).slice(0, n).map((i) => itemName(i)).join(', ')) + ((items || []).length > n ? '…' : ''); // (b097: names only — no pictures in the ledger)
  function kpWhat(r) {
    if (r.type === 'sale') return kpItems(r.items, 3) || t('hs_sale_no', { n: digits(r.no || '') });
    if (r.type === 'note') return r.nk === 'remind' ? `<span class="kpg-nt kpg-rmsent">${li(KP_BELL, 14)} ${esc(r.note)}</span>` : `<span class="kpg-nt">✎ ${esc(r.note)}</span>`;
    if (r.type === 'sale' && r.ao) { const nm = klPlain(r.items[0] ? r.items[0].n : ''); return nm ? esc(nm) : t('kp_gave'); }
    if (r.type === 'payment') return t('kp_paid_m', { m: methodName(r.method) }) + (r.note && !r.note.startsWith('#') && klPlain(r.note) ? ` <small class="muted kp-on">${esc(r.note)}</small>` : '');
    if (r.type === 'return') return t('hs_return') + (r.items.length ? ' · ' + esc(itemsShort(r.items, 2)) : '');
    if (r.note === 'Opening due' || String(r.note || '').startsWith('#opening')) { const x = String(r.note).split('|'); return `${t('kp_opening')} <i class="ob kp-old">${t('kp_old_khata')}</i>${x[2] ? `<small class="muted kp-on">${esc(x.slice(2).join('|'))}</small>` : ''}`; }
    if (r.note === '#change-back') return t('tx_change_back');
    if (r.note === '#quick baki') return t('hs_baki_added');
    return r.note && !r.note.startsWith('#') ? esc(noteText(r.note)) : t(r.amount > 0 ? 'hs_baki_added' : 'tx_adjust');
  }
  const kpIsOpening = (r) => r.type === 'adjust' && (r.note === 'Opening due' || String(r.note || '').startsWith('#opening'));
  /** One row's two money columns: [বাকি দিলাম, পেলাম] in paisa (0 = empty). */
  function kpCols(r, struck) { // (struck: a cut line still shows what it was, struck through)
    if (r.type === 'note') return [0, 0];
    if (r.voided && !(struck && r.cut)) return [0, 0];
    if (r.type === 'sale') return [r.total || 0, r.paid || 0];
    if (r.type === 'payment') return [0, r.amount || 0];
    if (r.type === 'return') return [0, Math.max(0, (r.amount || 0) - (r.refunded || 0))];
    if (kpIsOpening(r)) return [0, 0];
    return r.amount > 0 ? [r.amount, 0] : [0, -r.amount];
  }
  async function loadKhPage(host, id) {
    if (S.khFor !== id) { S.khFor = id; S.khVoid = false; S.khHtml = ''; }
    let st;
    try { st = await fl.call('svc.khataStatement', { id, from: 0, showVoided: kpShowCut(), notes: true, showCut: kpShowCut() }); } catch (e) { host.innerHTML = `<div class="err">${esc(e.message)}</div>`; return; } // (b096: ⋮ কাটা লাইন দেখান — cut and older বাতিল lines alike)
    if (S.current !== id || !host.isConnected) return;
    const hide = amountsHidden() && !S.revealDetail, m = (v) => (hide ? '•••' : fmt(Math.abs(v)));
    // b098: the reference ledger, 1:1 — a grid of rows (.lr: 38px | 1fr | 62px | 56px | 66px), month bands (.mon),
    // the opening line's "পুরোনো খাতা" (.ob), changed (.fixed), note (.nte), cut (.cutl), last (.last), overpaid (.owe)
    let month = '', body = '';
    st.rows.forEach((r, i) => {
      const mk = fmtDate(r.at, { month: 'long', year: 'numeric' });
      if (mk !== month) { month = mk; body += `<div class="mon kpg-mon">${esc(mk)}</div>`; }
      const [gave, got] = kpCols(r), last = i === st.rows.length - 1, note = r.type === 'note';
      const struck = r.voided || !!r.cut; // (a cut line, or an older বাতিল one: struck through)
      const [cg, cp] = struck ? kpCols({ ...r, cut: r.cut || true }, true) : [0, 0];
      const cur = gave || got, old = r.ed && r.ed.old != null && r.ed.old !== cur && !r.voided ? r.ed.old : null;
      const cell = (v, c) => (v ? (old != null ? `<s class="kpg-old">${m(old)}</s><br>` : '') + m(v) : c ? `<s>${m(c)}</s>` : '');
      const edTag = r.ed && !struck ? `<small class="fx kpg-ed">✎ ${t('kl_changed')} · ${esc(sameDay(r.ed.at, Date.now()) ? t('today') + ' ' + fmtTime(r.ed.at) : kpDay(r.ed.at))}${r.ed.by ? ' · ' + esc(r.ed.by) : ''}</small>` : '';
      const cw = r.cut || {}, cutTag = struck ? `<small class="fx red kpg-cutby">✂ ${t('kl_cut_done')}${cw.via ? ` · ${t('kl_role_owner')} · ${t(cw.via === 'bio' ? 'kl_via_bio' : 'kl_via_pin')}` : cw.by ? ' · ' + esc(cw.by) : ''}</small>` : '';
      const what = struck ? `<s class="kw-t">${klWhatText(r) || kpWhat(r)}</s>` : `<span class="kw-t">${kpWhat(r)}</span>`;
      const bal = note || struck ? '' : r.balance < 0 ? `${t('kp_shop_owes')} ${m(-r.balance)}` : m(r.balance);
      const cls = ['lr', struck ? 'cutl cut' : '', note ? 'nte kpg-note' : '', old != null ? 'fixed' : '', last ? 'last' : ''].filter(Boolean).join(' ');
      body += `<div class="${cls}" data-ke="${esc(r.id)}" role="button" tabindex="0"><div class="c1 kd">${digits(new Date(r.at).getDate())}</div>`
        + `<div class="c2 kw${note ? ' pn' : ''}">${r.vid && !r.voided ? `<span class="kw-v">${voiceCell(r.vid, r.vms)}</span>` : ''}${what}${struck ? cutTag : edTag}</div>`
        + `<div class="c3 kg">${note ? '' : cell(gave, cg)}</div><div class="c4 kp">${note ? '' : cell(got, cp)}</div>`
        + `<div class="c5 kb${r.balance < 0 && !struck && !note ? ' owe shop' : ''}">${bal}</div></div>`;
    });
    const html = `<div class="kpg-tbl kpg-led"><div class="lr lh"><div class="c1">${t('col_date')}</div><div class="c2">${t('kp_col_what')}</div><div class="c3">${t('kp_gave')}</div><div class="c4">${t('kp_col_got')}</div><div class="c5">${t('kp_col_left')}</div></div>
      ${body || `<div class="lr kh-none"><div class="c1"></div><div class="c2 mut">${t('kp_empty')}</div><div class="c3"></div><div class="c4"></div><div class="c5"></div></div>`}${kpNewHtml()}</div>
      ${st.closing !== st.owes ? `<div class="err kh-check" data-kcheck="bad">${t('hs_check_bad')}</div>` : ''}`;
    S.khHtml = html;
    const first = !host.querySelector('.kpg-tbl');
    host.innerHTML = html;
    // b091: a tap on a line opens its edit box (the "৳X বাকি" tag itself still takes money for that one line)
    $$('[data-ke]', host).forEach((r) => (r.onkeydown = (e) => { if (e.key === 'Enter') r.click(); }));
    $$('[data-ke]', host).forEach((r) => (r.onclick = (e) => {
      if (e.target.closest('[data-vplay]')) return;
      const x = st.rows.find((y) => y.id === r.dataset.ke); if (!x) return;
      if (kpIsOpening(x) && !x.voided && (can('due.adjust') || can('customer.create'))) { const c = S.byId.get(id); if (c) { openingSheet(c); return; } }
      lineSheet(x.id, { ...x, customerId: id });
    }));
    kpNewWire(host, id, st);
    loadProdPhotos(host);
    if (first || S.kpBottom) { S.kpBottom = false; kpCompact(false); kpToBottom(); } // (open at the newest line)
    window.__flKhata = { id, opening: 0, closing: st.closing, owes: st.owes, rows: st.rows.length, took: st.took, paid: st.paid, last: st.rows.length ? st.rows[st.rows.length - 1].balance : 0, lines: st.rows.map((r) => ({ id: r.id, cols: kpCols(r), balance: r.balance })) }; // (tests)
  }
  /** After the page is drawn: the header, its ⋮ menu, prev / next, the swipe. */
  function khPageWire(d) {
    const c = d.customer, pg = $('#kpg'); if (!pg || c.quick) return;
    const cp = $('#crumbPage'), pno = c.page_no || (S.byId.get(c.id) || {}).page_no;
    if (cp && pno) cp.innerHTML = `<span class="kpg-cp">${t('page_word')} ${locDigits(pno)}</span> <span class="kpg-cn">${esc(c.name)}</span>`; // (b098: as the reference — "পাতা ১২  করিম উদ্দিন")
    const ro = S.app.licence.state === 'readonly';
    const act = (a) => () => { const b = document.createElement('button'); b.dataset.act = a; b.hidden = true; pg.appendChild(b); b.click(); b.remove(); };
    kpLayout(true);
    setHeaderMenu([
      { label: t('kp_info'), icon: '<circle cx="12" cy="8" r="3.500"/><path d="M5 20c1-4 4-6 7-6s6 2 7 6"/>', run: () => customerInfoSheet(d) }, // b097: with "সাধারণত কেনেন"
      ...(can('customer.create') || can('due.adjust') ? [{ label: t('ko_title'), icon: KP_BOOK, run: act('kopening') }] : []),
      ...(can('customer.face') && !ro ? [{ label: t('add_face'), icon: '<path d="M4 8h3l2-2.500h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.200"/>', run: act('face') }] : []),
      ...(can('customer.edit') ? [{ label: t('baki_limit'), icon: '<path d="M4 6h16M7 12h10M10 18h4"/>', run: act('limit') }] : []),
      ...(can('entry.void') && !ro ? [{ label: t('return_refund'), icon: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>', run: act('return') }] : []),
      ...(can('due.adjust') ? [{ label: t('adjust_due'), icon: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', run: act('adjust') }] : []),
      { label: t('kl_history'), icon: '<path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="8.500"/>', run: () => lineHistorySheet(c) },
      { label: t(kpShowCut() ? 'kl_hide_cut' : 'kl_show_cut'), icon: '<circle cx="7" cy="7" r="2.500"/><circle cx="7" cy="17" r="2.500"/><path d="M9 8.500 20 17M9 15.500 20 7"/>', run: () => { try { localStorage.setItem('fl.kpCut', kpShowCut() ? '0' : '1'); } catch (e) { /* */ } S.kpBottom = false; khPageWire(d); loadKhataTable(); } },
      { label: t('cv_report'), icon: '<path d="M5 20V10M12 20V4M19 20v-7"/>', run: act('kreport') },
      ...(can('face.remove') && c.faces ? [{ label: t('remove_face'), icon: '<path d="M6 6l12 12M18 6 6 18"/>', run: act('rmface') }] : []),
      ...(can('customer.delete') ? [{ label: t('delete_customer'), icon: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', run: act('delete') }] : []),
    ]);
    const turn = async (id, dir) => {
      if (pg.__turning) return; pg.__turning = true;
      pg.classList.add(dir > 0 ? 'out-l' : 'out-r');
      await new Promise((r) => setTimeout(r, 170));
      S.kpTurn = dir; S.khScroll = S.khScroll || 0;
      const keep = S.khScroll; await showCustomer(id, false, false); S.khScroll = keep;
    };
    $$('[data-kpgo]', pg).forEach((b) => (b.onclick = () => { const nb = kpNeighbours(c); turn(b.dataset.kpgo, nb.next && nb.next.id === b.dataset.kpgo ? 1 : -1); }));
    if (S.kpTurn) { pg.classList.add(S.kpTurn > 0 ? 'in-r' : 'in-l'); S.kpTurn = 0; setTimeout(() => pg.classList.remove('in-r', 'in-l'), 260); }
    // C) swipe left / right: the next / previous page (a vertical scroll never turns a page)
    if (!pg.__sw) {
      pg.__sw = true;
      let s0 = null;
      pg.addEventListener('pointerdown', (e) => { if (e.button > 0 || e.target.closest('input, [data-vplay]')) { s0 = null; return; } s0 = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId }; });
      const end = (e) => {
        if (!s0 || e.pointerId !== s0.id) return; const dx = e.clientX - s0.x, dy = e.clientY - s0.y; s0 = null;
        if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
        const nb = kpNeighbours(c), to = dx < 0 ? nb.next : nb.prev;
        kpHintGone();
        if (to) { pg.__swiped = Date.now(); turn(to.id, dx < 0 ? 1 : -1); }
      };
      pg.addEventListener('pointerup', end);
      pg.addEventListener('pointercancel', () => { s0 = null; });
      pg.addEventListener('click', (e) => { if (pg.__swiped && Date.now() - pg.__swiped < 400) { e.stopPropagation(); e.preventDefault(); } }, true);
    }
    // the one-time hint
    const nb = kpNeighbours(c);
    let seen = true; try { seen = localStorage.getItem('fl.kpSwipeHint') === '1'; } catch (e) { seen = true; }
    if (!seen && nb.next && !$('#kpHint')) {
      try { localStorage.setItem('fl.kpSwipeHint', '1'); } catch (e) { /* */ }
      const h = document.createElement('div'); h.className = 'vnl-hint kp-hint'; h.id = 'kpHint'; h.textContent = t('kp_swipe_hint'); document.body.appendChild(h);
      setTimeout(kpHintGone, 4000);
    }
  }
  /**
   * b097: the page is one screen in three parts — the head (badge, name, total, কল · মনে করান · WhatsApp) and the
   * bottom bar stay put; only the ledger between them scrolls. html.kp-open while a khata page is on screen.
   */
  function kpLayout(on) {
    const H = document.documentElement;
    if (!on || !PHONE) { if (H.classList.contains('kp-open')) { H.classList.remove('kp-open'); if (S.app) vnFab(); } return; }
    const tb = $('.topbar'); H.style.setProperty('--kp-top', Math.round(tb ? tb.getBoundingClientRect().bottom : 56) + 'px');
    { // the bottom bar sits on the nav bar (and clear of the raised + button)
      const nav = $('#nav'), nr = nav && nav.offsetParent !== null ? nav.getBoundingClientRect() : null, fab = $('#nav .sellfab .ni'), fr = fab ? fab.getBoundingClientRect() : null;
      let edge = nr && nr.height ? nr.top : window.innerHeight; if (fr && fr.height && fr.top < edge) edge = Math.min(edge, fr.top - 4);
      H.style.setProperty('--kp-bot', Math.max(0, Math.round(window.innerHeight - edge)) + 'px');
    }
    const was = H.classList.contains('kp-open'); H.classList.add('kp-open');
    const mid = kpMid(), head = $('#kpgHead');
    if (mid && !mid.__kpw) {
      mid.__kpw = true; let last = mid.scrollTop, quiet = 0;
      mid.addEventListener('scroll', () => {
        if (mid.__last != null) { last = mid.__last; mid.__last = null; }
        if (Date.now() >= (mid.__quiet || 0)) mid.__stick = 0;
        const y = mid.scrollTop, dy = y - last; last = y;
        if (Date.now() < quiet || Date.now() < (mid.__quiet || 0)) return;
        const room = mid.scrollHeight - mid.clientHeight;
        if (dy < -6 && room > 60 && head && !head.classList.contains('mini')) { quiet = Date.now() + 260; kpCompact(true); }
        else if (dy > 0 && head && head.classList.contains('mini')) {
          const row = $('#kpgNew', mid), mb = mid.getBoundingClientRect().bottom;
          if (room - y < 4 || (row && row.getBoundingClientRect().bottom <= mb)) { quiet = Date.now() + 260; kpCompact(false); requestAnimationFrame(kpToBottom); }
        }
      }, { passive: true });
    }
    if (S.app) { if (!was) vnFab(); requestAnimationFrame(() => { if (H.classList.contains('kp-open')) vnFab(); }); } // (the voice-note button moves above the bottom bar, once the page has its size)
  }
  /** The head as one row: badge · name · total · three small icon buttons (while the ledger is scrolled). */
  function kpCompact(mini) { const h = $('#kpgHead'); if (h) h.classList.toggle('mini', !!mini); }
  window.addEventListener('resize', () => { if (document.documentElement.classList.contains('kp-open')) kpLayout(true); });
  /** ⋮ কাস্টমারের তথ্য: the details, and what they usually buy (b097: moved here from the page). */
  function customerInfoSheet(d) {
    const c = d.customer, pno = c.page_no || (S.byId.get(c.id) || {}).page_no;
    const row = (k, v) => (v ? `<div class="ci-r"><span>${k}</span><b>${v}</b></div>` : '');
    openDialog({ sheet: 'up', html: `<div class="kn ci"><span class="cs-grip" aria-hidden="true"></span><div class="fs-head"><div class="fs-ht"><h2>${t('kp_info')}</h2><p class="muted">${pno ? `${t('page_word')} ${locDigits(pno)} · ` : ''}${esc(c.name)}</p></div>${txX()}</div>
      <div class="ci-list">${row(t('kn_mobile'), c.phone ? esc(fmtPhone(c.phone)) : '')}${row(t('kn_area'), c.area ? esc(c.area) : '')}${row(t('kp_page_no'), pno ? locDigits(pno) : '')}${row(t('baki_limit'), c.credit_limit ? fmt(c.credit_limit) : '')}${row(t('kp_since'), c.created_at ? esc(fmtDate(c.created_at, { day: 'numeric', month: 'short', year: 'numeric' })) : '')}</div>
      <h4 class="ci-h">${t('usually_buys')}</h4>
      ${d.topItems && d.topItems.length ? `<div class="chips ci-usual">${d.topItems.map((i) => `<button type="button" data-ci-again data-name="${esc(i.name)}" data-price="${i.price}">${prodPic(prodOf(i), i.name, 'sm')}${esc(i.name)} · ${esc(fmtNum(i.qty))}</button>`).join('')}</div>` : `<p class="muted">${t('kp_usual_none')}</p>`}
      ${can('customer.edit') ? `<button type="button" class="outline big ci-edit" id="ciEdit">✎ ${t('kp_change')}</button>` : ''}</div>`,
      onOpen(f) {
        $$('[data-ci-again]', f).forEach((b) => (b.onclick = () => { if (!can('sale.create')) return; closeDialog(); saleDialog(S.byId.get(c.id) || c, [{ name: b.dataset.name, price: +b.dataset.price }]); }));
        const e = $('#ciEdit', f); if (e) e.onclick = () => { closeDialog(); editDialog(S.byId.get(c.id) || c); };
        loadProdPhotos(f); // (the small product photos)
        sheetSwipe(f);
      } });
  }
  function kpHintGone() { const h = $('#kpHint'); if (h) { h.classList.add('gone'); setTimeout(() => h.remove(), 250); } }

  // ---------- E) b091: write, correct and cut on the page itself ----------
  /** ⋮ "কাটা লাইন দেখান": on unless it was switched off. */
  const kpShowCut = () => { try { return localStorage.getItem('fl.kpCut') !== '0'; } catch (e) { return true; } };
  /**
   * The page's last row (b097): one compact line "＋ নতুন লাইন লিখুন…"; a tap opens it in place — today's date,
   * "কী নিল?" and the amount side by side, + বাকি দিলাম (chosen) · ✓ পেলাম · ✎ শুধু নোট, "বাকি থাকল হবে", লাইন লিখুন ✓.
   */
  function kpNewHtml() {
    const ro = S.app.licence.state === 'readonly', k = S.kpn || {}, day = digits(new Date().getDate());
    const chip = (kind, label, ok) => (ok ? `<button type="button" class="kpn-chip ${kind}${k.kind === kind ? ' on' : ''}" data-kn="${kind}">${label}</button>` : '');
    return `<div class="nl kpg-new${k.open ? ' open' : ''}" id="kpgNew" data-kind="${esc(k.kind || '')}">
      <button type="button" class="kpn-open" id="kpnOpen"><span class="c1 kpn-d">${day}</span><span class="kpn-t">＋ ${t('kp_write_new')}</span></button>
      <div class="kpn-form"><div class="nlr kpn-in"><div class="c1 kpn-d">${day}</div><input class="nin" id="kpnWhat" maxlength="120" autocomplete="off" enterkeyhint="next" value="${esc(k.what || '')}"><input class="nam" id="kpnAmt" inputmode="decimal" autocomplete="off" placeholder="৳" value="${esc(k.amt || '')}"></div>
        <div class="nseg kpn-chips">${chip('gave', '+ ' + t('kp_gave'), can('sale.create') && !ro)}${chip('got', '✓ ' + t('kp_col_got'), can('payment.create'))}${chip('note', '✎ ' + t('kl_note_chip'), true)}</div>
        <div class="nprev kpn-prev" id="kpnPrev"></div><div class="err" id="kpnErr" role="alert"></div>
        <button type="button" class="nsave kpn-go" id="kpnGo">${t('kl_write')} ✓</button></div></div>`;
  }
  const kpMid = () => $('#kpgMid');
  /** "৯ ডিসে." / "9 Dec." — short, so a tag stays on one line. */
  const kpDay = (ts) => { const d = new Date(ts); return `${locDigits(String(d.getDate()))} ${t('mon_s_' + (d.getMonth() + 1))}`; };
  /** The newest line and the new-line row in view, clear of the voice-note button (a scroll the app makes never folds the head). */
  function kpToBottom() {
    const m = kpMid(); if (!m) return;
    const go = () => {
      const row = $('#kpgNew', m); m.__quiet = Date.now() + 450;
      if (!row) { m.scrollTop = m.scrollHeight; m.__last = m.scrollTop; return; }
      const f = $('#vnFab'), fb = f && !f.classList.contains('hidden') && getComputedStyle(f).display !== 'none' ? [...f.querySelectorAll('#vnfBtn, #vnfPill, #vnfTab')].map((x) => x.getBoundingClientRect()).find((r) => r.height) : null;
      const fv = fb ? Math.round(fb.height) + 14 : 0; // (the round button's own height, not its box)
      const rb = row.getBoundingClientRect().bottom - m.getBoundingClientRect().top + m.scrollTop; // (the row's bottom inside the scroll)
      m.style.paddingBottom = Math.max(16, fv) + 'px';
      m.scrollTop = Math.max(0, Math.min(m.scrollHeight - m.clientHeight, rb + fv + 6 - m.clientHeight));
      m.__last = m.scrollTop;
    };
    go(); requestAnimationFrame(go);
    // the page settles for a moment (the head, the mic button, the table): stay on the newest line until the owner scrolls
    m.__stick = Date.now() + 1500; m.__go = go;
    if (!m.__ro && window.ResizeObserver) { m.__ro = new ResizeObserver(() => { if (Date.now() < (m.__stick || 0) && m.__go) requestAnimationFrame(() => m.__go && m.__go()); }); m.__ro.observe(m); const sec = $('.kpg-sec', m); if (sec) m.__ro.observe(sec); }
    setTimeout(() => { if (S.app && document.documentElement.classList.contains('kp-open')) vnFab(); if (Date.now() < (m.__stick || 0) + 50 && m.__go) m.__go(); }, 600); // (and the mic button settles just above the bar)
  }
  function kpNewWire(host, id, st) {
    const box = $('#kpgNew', host); if (!box) return;
    if (S.kpnFor !== id) { S.kpnFor = id; S.kpn = {}; }
    const what = $('#kpnWhat', box), amtIn = $('#kpnAmt', box), prev = $('#kpnPrev', box), er = $('#kpnErr', box), go = $('#kpnGo', box);
    const hide = amountsHidden() && !S.revealDetail;
    const firstKind = () => ($('.kpn-chip.gave', box) ? 'gave' : $('.kpn-chip.got', box) ? 'got' : 'note');
    const draw = () => {
      const k = S.kpn || {}; box.classList.toggle('open', !!k.open); box.dataset.kind = k.kind || '';
      $$('.kpn-chip', box).forEach((b) => b.classList.toggle('on', b.dataset.kn === k.kind));
      what.placeholder = t(k.kind === 'note' ? 'kl_note_ph' : 'kp_what_took'); what.maxLength = k.kind === 'note' ? 300 : 120;
      amtIn.classList.toggle('hidden', k.kind === 'note');
      const a = M.toPaisa(amtIn.value) || 0, after = st.closing + (k.kind === 'gave' ? a : k.kind === 'got' ? -a : 0);
      prev.innerHTML = k.kind && k.kind !== 'note' && a > 0 ? t('kl_left_will', { a: `<b class="${after < 0 ? 'shop' : ''}">${hide ? '•••' : after < 0 ? t('kp_shop_owes') + ' ' + fmt(-after) : fmt(after)}</b>` }) : '';
      prev.dataset.after = String(after);
    };
    const open = (kind, focus) => {
      S.kpn = { ...(S.kpn || {}), open: true, kind: kind || (S.kpn && S.kpn.kind) || firstKind() }; er.textContent = ''; draw();
      requestAnimationFrame(() => { kpToBottom(); if (focus) focus.focus({ preventScroll: true }); setTimeout(kpToBottom, 350); });
    };
    $('#kpnOpen', box).onclick = () => open(null, what);
    $$('.kpn-chip', box).forEach((b) => (b.onclick = () => open(b.dataset.kn, b.dataset.kn === 'note' || !what.value.trim() ? what : amtIn)));
    // back to one compact line when the row is left empty
    box.addEventListener('focusout', () => setTimeout(() => { if (!box.isConnected || box.contains(document.activeElement)) return; if (!what.value.trim() && !amtIn.value.trim() && S.kpn && S.kpn.open) { S.kpn = {}; er.textContent = ''; draw(); } }, 250));
    what.oninput = () => { S.kpn = { ...(S.kpn || {}), what: what.value }; };
    amtIn.oninput = () => { S.kpn = { ...(S.kpn || {}), amt: amtIn.value }; er.textContent = ''; draw(); };
    what.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); if ((S.kpn || {}).kind === 'note') go.click(); else amtIn.focus(); } };
    amtIn.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go.click(); } };
    let busy = false;
    const write = async (overLimit) => {
      const k = S.kpn || {}; if (busy || !k.kind) return; er.textContent = '';
      const a = M.toPaisa(amtIn.value) || 0, text = what.value.trim();
      if (k.kind === 'note' && !text) { er.textContent = t('kl_note_ph'); what.focus(); return; }
      if (k.kind !== 'note' && !(a > 0)) { er.textContent = t('kl_need_amount'); amtIn.focus(); return; }
      busy = true; go.disabled = true;
      if (k.kind === 'gave' && !overLimit) { // (the baki limit warns first, as it does when selling)
        let lim = null; try { lim = await fl.call('svc.checkLimit', { customerId: id, add: a }); } catch (e) { lim = null; }
        if (lim && lim.over > 0) { busy = false; go.disabled = false; limitSheet(document.body, lim, { cash: () => {}, anyway: () => write(true) }); const lc = $('.lim-wrap #limCash'); if (lc) lc.remove(); return; }
      }
      try { await call('svc.lineWrite', { customerId: id, kind: k.kind, amount: a, what: k.kind === 'gave' ? text || t('amount_sale') : text, overLimit: !!overLimit }, { quiet: true }); }
      catch (e) { busy = false; go.disabled = false; er.textContent = e.message; return; }
      busy = false; S.kpn = {}; S.kpBottom = true;
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      toast(t('kl_written')); await reloadCustomers(); if (S.current === id) reloadDetail();
    };
    go.onclick = () => write(false);
    draw();
  }
  /** A sale by amount with no words of its own carries a stock name: that is "no description". */
  const klPlain = (nm) => (nm && nm !== 'Sale by amount' && nm !== t('amount_sale') && nm !== 'টাকায় বিক্রি' ? nm : '');
  const klWhatText = (x) => { const d = document.createElement('div'); d.innerHTML = kpWhat(x); const sm = d.querySelector('small'); if (sm) sm.remove(); return d.textContent.replace(/^✎\s*/, '').trim(); };
  const klVia = (v) => (v === 'bio' ? t('kl_via_bio') : v === 'pin' ? t('kl_via_pin') : '');
  /** One change, as words: "টাকা: ৳৫০০ → ৳৪৫০ · বিবরণ: চাল → চাল ৫ কেজি". */
  function klChange(o, n) {
    const out = [], show = (f, v) => (f === 'amount' ? fmt(v || 0) : f === 'at' ? fmtDate(v, { day: 'numeric', month: 'short' }) : f === 'kind' ? t(v === 'gave' ? 'kp_gave' : 'kp_col_got') : klPlain(String(v || '')) || '—');
    for (const f of ['amount', 'what', 'at', 'kind']) if (n && n[f] !== undefined) out.push(`${t('kl_f_' + f)}: <s>${esc(show(f, o[f]))}</s> → <b>${esc(show(f, n[f]))}</b>`);
    return out.join(' · ');
  }
  /** Tap a line → its edit box: বিবরণ, টাকা, তারিখ, বাকি দিলাম / পেলাম, "✂ লাইন কাটুন", "ঠিক আছে ✓". */
  async function lineSheet(id, row) {
    let info; try { info = await fl.call('line.info', { id }); } catch (e) { toast(e.message, 'bad'); return; }
    const c = S.byId.get(info.customerId) || S.byId.get(row && row.customerId) || {};
    const today = toDateInput(Date.now()), shownWhat = info.note ? info.what : klPlain(info.what);
    const label = row ? klWhatText(row) : shownWhat;
    const any = info.can.what || info.can.amount || info.can.at || info.can.kind;
    const bk = row && row.bk && row.bk.left > 0 && !row.voided && can('payment.create');
    const hist = info.edits.length ? `<div class="kle-hist"><b>${t('kl_this_line')}</b>${info.edits.slice().reverse().map((x) => `<p>${klChange(x.o, x.n)}<small>${esc(fmtDate(x.at, { day: 'numeric', month: 'short' }))} ${esc(fmtTime(x.at))}${x.by ? ' · ' + esc(x.by) : ''}${x.via ? ' · ' + esc(klVia(x.via)) : ''}</small></p>`).join('')}</div>` : '';
    openDialog({ sheet: 'up', html: `<div class="kn kle" data-kid="${esc(id)}"><span class="cs-grip" aria-hidden="true"></span><div class="fs-head"><div class="fs-ht"><h2>${t('kl_edit_t')}</h2><p class="muted">${c.page_no ? `${t('page_word')} ${locDigits(c.page_no)} · ` : ''}${esc(c.name || '')}${info.by ? ' · ' + esc(info.by) : ''}</p></div>${txX()}</div>
      ${info.cut ? `<div class="kle-cutnote">✂ ${t('kl_is_cut')}</div>` : ''}
      <label><span>${t('kl_what')}</span><input name="what" maxlength="${info.note ? 300 : 120}" autocomplete="off" value="${esc(shownWhat)}" placeholder="${esc(info.note ? '' : label)}" ${info.can.what ? '' : 'disabled'}></label>
      <div class="grid2">${info.note ? '' : `<label><span>${t('kl_amount')}</span><input name="amount" inputmode="decimal" autocomplete="off" class="ko-amt" value="${esc(M.toInputString(info.amount))}" ${info.can.amount ? '' : 'disabled'}></label>`}
        <label><span>${t('kl_date')}</span><input type="date" name="at" max="${today}" value="${toDateInput(info.at)}" ${info.can.at ? '' : 'disabled'}></label></div>
      ${info.note ? '' : `<div class="kle-kind" role="group"><button type="button" class="gave${info.kind === 'gave' ? ' on' : ''}" data-klk="gave" ${info.can.kind ? '' : 'disabled'}>${t('kp_gave')}</button><button type="button" class="got${info.kind === 'got' ? ' on' : ''}" data-klk="got" ${info.can.kind ? '' : 'disabled'}>${t('kp_col_got')}</button></div>`}
      ${info.items && !info.cut ? `<p class="muted kle-hint">${t('kl_items_hint')}</p>` : ''}
      ${!info.cut && info.needPin ? `<p class="kle-pin">${li('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', 15)} ${t(info.cashier ? 'kl_pin_cashier' : 'kl_pin_edit')}</p>` : ''}
      ${hist}
      <div class="err" id="kleErr" role="alert"></div>
      ${info.cut ? '' : `<div class="kle-btns"><button type="button" class="kle-cut" id="kleCut">✂ ${t('kl_cut')}</button>${any ? `<button type="button" class="primary big kle-go" id="kleGo">${t('kl_ok')} ✓</button>` : ''}</div>`}
      <div class="kle-links">${bk ? `<button type="button" class="linkish" id="klePay">✓ ${t('kp_got')}</button>` : ''}${info.note ? '' : `<button type="button" class="linkish" id="kleMore">${t('kl_details')}</button>`}</div></div>`,
      onOpen(f) {
        let kind = info.kind;
        $$('[data-klk]', f).forEach((b) => (b.onclick = () => { kind = b.dataset.klk; $$('[data-klk]', f).forEach((x) => x.classList.toggle('on', x === b)); }));
        const sub = `${label || t('kl_note_tag')}${info.note ? '' : ' · ' + fmt(info.amount)}`;
        const after = async (msg) => { toast(msg); S.kpBottom = false; await reloadCustomers(); if (S.current === info.customerId) reloadDetail(); if (S.tab === 'counter' && typeof loadToday === 'function') { try { loadToday(); } catch (e) { /* */ } } };
        const more = $('#kleMore', f); if (more) more.onclick = () => { closeDialog(); entrySheet(id); };
        const pay = $('#klePay', f); if (pay) pay.onclick = () => { closeDialog(); collectFromRow({ ...row }, id); };
        const goBtn = $('#kleGo', f);
        if (goBtn) goBtn.onclick = async () => {
          const er = $('#kleErr', f); er.textContent = '';
          const p = { id };
          if (info.can.what && f.what.value.trim() !== shownWhat) p.what = f.what.value.trim();
          if (info.can.amount) { const a = M.toPaisa(f.amount.value) || 0; if (!(a > 0)) { er.textContent = t('kl_need_amount'); f.amount.focus(); return; } if (a !== info.amount) p.amount = a; }
          if (info.can.at && f.at.value && f.at.value !== toDateInput(info.at)) p.at = new Date(f.at.value + 'T12:00:00').getTime();
          if (info.can.kind && kind !== info.kind) p.kind = kind;
          if (info.note && p.what === '') { er.textContent = t('kl_note_ph'); f.what.focus(); return; }
          if (Object.keys(p).length === 1) { closeDialog(); return; }
          if (info.needPin) { txVerify(id, null, { title: t('kl_edit_t'), sub, need: t(info.cashier ? 'kl_pin_cashier' : 'kl_pin_edit'), run: (args) => fl.call('line.edit', { ...p, ...args }), after: () => after(t('kl_saved')) }); return; }
          try { await call('line.edit', p, { quiet: true }); } catch (e) { er.textContent = e.message; return; }
          closeDialog(); after(t('kl_saved'));
        };
        const cut = $('#kleCut', f);
        if (cut) cut.onclick = async () => {
          if (info.needPin) { txVerify(id, null, { title: '✂ ' + t('kl_cut'), sub, need: t(info.cashier ? 'kl_pin_cashier' : 'kl_pin_cut'), run: (args) => fl.call('line.cut', { id, ...args }), after: () => after(t('kl_cut_toast')) }); return; }
          // today's own line: no PIN — but a second tap, so a slip of the thumb cuts nothing
          if (!cut.classList.contains('sure')) { cut.classList.add('sure'); cut.textContent = '✂ ' + t('kl_cut_sure'); setTimeout(() => { if (cut.isConnected) { cut.classList.remove('sure'); cut.textContent = '✂ ' + t('kl_cut'); } }, 4000); return; }
          try { await call('line.cut', { id }, { quiet: true }); } catch (e) { $('#kleErr', f).textContent = e.message; return; }
          closeDialog(); after(t('kl_cut_toast'));
        };
        sheetSwipe(f);
        window.__flLine = info; // (tests)
      } });
  }
  /** ⋮ "বদলের ইতিহাস": every correction and cut on this page. */
  async function lineHistorySheet(c) {
    let list = []; try { list = await fl.call('svc.lineHistory', { customerId: c.id }); } catch (e) { toast(e.message, 'bad'); return; }
    const head = (h) => `${h.kind === 'note' ? '✎ ' + esc(h.what) : esc(klPlain(h.what) || t(h.kind === 'gave' ? 'kp_gave' : 'kp_col_got')) + ' · ' + fmt(h.amount)} <small class="muted">(${esc(fmtDate(h.lineAt, { day: 'numeric', month: 'short' }))})</small>`;
    openDialog({ sheet: 'up', html: `<div class="kn klh"><span class="cs-grip" aria-hidden="true"></span><div class="fs-head"><div class="fs-ht"><h2>${t('kl_history')}</h2><p class="muted">${c.page_no ? `${t('page_word')} ${locDigits(c.page_no)} · ` : ''}${esc(c.name)}</p></div>${txX()}</div>
      <div class="klh-list">${list.length ? list.map((h) => `<div class="klh-r ${h.act}"><b>${h.act === 'cut' ? '✂ ' + t('kl_cut_done') : '✎ ' + t('kl_changed')}</b><span>${head(h)}</span>${h.act === 'edit' ? `<span class="klh-c">${klChange(h.o, h.n)}</span>` : ''}<small>${esc(fmtDate(h.at, { day: 'numeric', month: 'short' }))} ${esc(fmtTime(h.at))}${h.by ? ' · ' + esc(h.by) : ''}${h.via ? ' · ' + esc(klVia(h.via)) : ''}</small></div>`).join('') : `<p class="muted klh-none">${t('kl_hist_none')}</p>`}</div></div>`,
      onOpen(f) { sheetSwipe(f); } });
  }
  // ---------- H / J) b093: মনে করান · বাকির রিমাইন্ডার · আজ চাইতে হবে ----------
  const RM_DEF = { on: 'true', morning: 'true', morningAt: '09:00', longOn: 'true', longDays: '15', overOn: 'true', overLimit: '300000', snooze: '60', template: '' };
  const rmCfg = () => ({ ...RM_DEF, ...((S.settings && S.settings.remind) || {}) });
  const rmHHMM = (s) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? [Math.min(23, +m[1]), Math.min(59, +m[2])] : [9, 0]; };
  /** The মনে করান message: {নাম} {দোকান} {বাকি} {পাতা} (English: {name} {shop} {due} {page}). */
  function rmFill(tpl, c, due) {
    const shop = (S.settings && S.settings.shop && S.settings.shop.name) || t('rm_our_shop');
    const tk = fmt(Math.max(0, due || 0), false).replace(/^৳\s*/, '');
    const page = c.page_no ? locDigits(c.page_no) : '—';
    return String(tpl || t('rm_tpl_default')).replace(/\{(নাম|name)\}/g, c.name || '').replace(/\{(দোকান|shop)\}/g, shop).replace(/\{(বাকি|due)\}/g, tk).replace(/\{(পাতা|page)\}/g, page)
      .replace(/\s*\((পাতা|page) —\)/g, '');
  }
  /** "শুক্রবার, ১২ ডিসে · সকাল ৯:০০" */
  const rmWhen = (ts) => `${sameDay(ts, Date.now()) ? t('today') : sameDay(ts, Date.now() + DAY) ? t('rm_tomorrow') : esc(fmtDate(ts, { weekday: 'long', day: 'numeric', month: 'short' }))} · ${esc(fmtTime(ts))}`;
  const rmAt = (day, hhmm) => { const [h, m] = rmHHMM(hhmm); const d = new Date(day); d.setHours(h, m, 0, 0); return d.getTime(); };
  /** The page's header line: who will be asked when (or the old promise line). */
  function rmHeadLine(d, due) {
    const r = d.reminder;
    if (!r || due <= 0) return '';
    const late = r.at < Date.now();
    return `<div class="promise kpg-prom ${late ? 'missed' : 'pending'} kpg-rmline">🔔 <span class="pt">${t(late ? 'rm_line_was' : 'rm_line')} <b>${rmWhen(r.at)}</b>${r.amount ? ' · ' + t('rm_said', { a: amt(r.amount) }) : ''}</span><button type="button" class="linkish" data-act="remind">${t('kp_change')}</button></div>`;
  }
  /** "বাকি আদায় মনে করান": the message (WhatsApp with the page picture / SMS / কল) and "আমাকে মনে করিয়ে দিন". */
  /**
   * o.entry (b100): a nameless baki's row — its own reminder, "এখনো বাকি" for that entry, no "কাস্টমারকে জানান".
   * o.after(res): when the sheet closes — res = { at, amount } (set), { removed: true }, or null (nothing changed).
   */
  async function remindSheet(c0, o = {}) {
    const E = o.entry || null, anon = !!E;
    const qc = anon ? S.byId.get(E.bk.customerId) || null : null;
    const c = anon ? qc || { id: E.bk.customerId, name: '' } : S.byId.get(c0.id) || c0;
    const rArgs = anon ? { entryId: E.id } : { customerId: c.id };
    let st = null, rem = null;
    try { [st, rem] = await Promise.all([anon ? null : fl.call('svc.khataStatement', { id: c.id, from: 0 }), fl.call('svc.openReminder', rArgs)]); } catch (e) { toast(e.message, 'bad'); return; }
    const due = anon ? E.bk.left : st.closing, cfg = rmCfg(), has = !anon && !!validMobile(c.phone), mine = can('settings.manage');
    let res = null;
    const base = new Date(); base.setHours(0, 0, 0, 0);
    const WD = [6, 0, 1, 2, 3, 4, 5]; // শনি … শুক্র (the Bangladeshi week)
    const nextWd = (w) => { const d = new Date(base); d.setDate(d.getDate() + (((w - d.getDay()) + 7) % 7 || 7)); return d.getTime(); };
    let pick = rem ? new Date(rem.at).setHours(0, 0, 0, 0) : base.getTime() + DAY, chip = rem ? 'date' : '1';
    let askLater = false;
    const time0 = rem ? `${String(new Date(rem.at).getHours()).padStart(2, '0')}:${String(new Date(rem.at).getMinutes()).padStart(2, '0')}` : '09:00'; // (b099: 9:00 AM unless one is set)
    // (b099) the time is a dropdown: every half hour, 6 AM – 10 PM, plus the set reminder's own time
    const tOpts = []; for (let m = 6 * 60; m <= 22 * 60; m += 30) tOpts.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
    if (!tOpts.includes(time0)) { tOpts.push(time0); tOpts.sort(); }
    const tLabel = (hm) => { const d = new Date(); const [h, m] = rmHHMM(hm); d.setHours(h, m, 0, 0); return fmtTime(d.getTime()); };
    const okText = (at, a) => t('rm_set_done', { w: `${esc(fmtDate(at, { weekday: 'short', day: 'numeric', month: 'short' }))} · ${esc(fmtTime(at))}${a ? ' · ' + fmt(a) : ''}` });
    // (b099) order: header → total → "Remind me" box → (green strip) → tell the customer
    openDialog({ sheet: 'up', html: `<div class="kn rms" data-kid="${esc(c.id)}"><span class="cs-grip" aria-hidden="true"></span>
      <div class="fs-head"><div class="fs-ht"><h2>${t('rm_title')}</h2><p class="muted">${anon ? esc([t('cs_nameless_sub'), I18N.okTs(E.at) ? relWhen(E.at) : ''].filter(Boolean).join(' · ')) : `${c.page_no ? `${t('page_word')} ${locDigits(c.page_no)} · ` : ''}${esc(c.name)}`}</p></div>${txX()}</div>
      <div class="rms-due"><span>${t(anon ? 'fd_col_due' : 'kp_total_due')}</span><b>${amt(Math.max(0, due))}</b></div>
      <div class="rms-later" id="rmsBox"><b class="rms-bt">${li(KP_BELL, 18)}<span>${t('rm_later_t')}</span></b>
        <div class="rms-chips" role="radiogroup">${[['1', t('rm_tomorrow')], ['3', t('rm_in3')], ['wd', t('rm_weekday')], ['date', t('rm_date')]].map(([k, l]) => `<button type="button" role="radio" class="kchip${chip === k ? ' on' : ''}" data-rmc="${k}" aria-checked="${chip === k}">${l}</button>`).join('')}</div>
        <div class="rms-wd hidden" id="rmsWd">${WD.map((w) => `<button type="button" class="kchip" data-wd="${w}">${esc(fmtDate(nextWd(w), { weekday: 'long' }))}</button>`).join('')}</div>
        <label class="rms-dl${chip === 'date' ? '' : ' hidden'}" id="rmsDateL"><span>${t('rm_date')}</span><input type="date" id="rmsDate" min="${toDateInput(Date.now())}" value="${toDateInput(pick)}"></label>
        <div class="rms-two"><label><span>${t('rm_time')}</span><select id="rmsTime">${tOpts.map((v) => `<option value="${v}"${v === time0 ? ' selected' : ''}>${esc(tLabel(v))}</option>`).join('')}</select></label>
          <label class="rms-said"><span>${t('rm_said_l')}</span><input id="rmsAmt" inputmode="decimal" autocomplete="off" placeholder="${t('rm_said_ph')}" value="${rem && rem.amount ? esc(M.toInputString(rem.amount)) : ''}"></label></div>
        <p class="rms-when" id="rmsWhen"></p><div class="err" id="rmsErr" role="alert"></div>
        <button type="button" class="rms-go" id="rmsGo">${t('rm_set')} ✓</button></div>
      <div class="rms-ok${rem ? '' : ' hidden'}" id="rmsOk" role="status"><span id="rmsOkT">${rem ? okText(rem.at, rem.amount) : ''}</span><button type="button" class="linkish" id="rmsDone">${t('rm_remove')}</button></div>
      ${anon ? `<div class="rms-anon"><p>${t('rm_anon_p')}</p>${qc && can('customer.edit') ? `<button type="button" class="linkish" id="rmsName">${t('rm_anon_add')}</button>` : ''}</div>` : `<div class="rms-tell"><div class="rms-th"><b>${t('rm_tell')}</b><small>${t('rm_opt')}</small></div>
        <textarea id="rmsText" rows="4" maxlength="700" aria-label="${t('rm_message')}">${esc(rmFill(cfg.template, c, due))}</textarea>
        ${mine ? `<button type="button" class="linkish rms-keep" id="rmsKeep">${t('rm_keep_tpl')}</button>` : ''}
        ${has ? '' : `<div class="rms-nophone"><span>${t('kp_no_phone')}</span>${can('customer.edit') ? `<button type="button" class="linkish" id="rmsPhone">${t('rm_add_phone')}</button>` : ''}</div>`}
        <div class="rms-ways"><button type="button" class="rms-wa" id="rmsWa" ${has ? '' : 'disabled'}>${waLogo()}<span>${t('rm_wa')}</span></button>
          <button type="button" class="rms-sms" id="rmsSms" ${has ? '' : 'disabled'}>${li(P_MSG, 20)}<span>SMS</span></button>
          <button type="button" class="rms-call" id="rmsCall" ${has ? '' : 'disabled'}>${li(P_PHONE, 20)}<span>${t('rm_call')}</span></button></div>
        <small class="muted rms-help">${t('rm_free')}</small></div>`}</div>`,
      onClose() { if (o.after) { try { o.after(res); } catch (e) { /* */ } } if (askLater) setTimeout(() => rmAskSheet(), 50); },
      onOpen(f) {
        const text = () => $('#rmsText', f).value.trim();
        const whenTs = () => rmAt(pick, $('#rmsTime', f).value || cfg.morningAt);
        const showWhen = () => { const w = whenTs(); $('#rmsWhen', f).innerHTML = w > Date.now() ? t('rm_will', { w: rmWhen(w) }) : `<span class="bad">${t('rm_past')}</span>`; };
        $$('[data-rmc]', f).forEach((b) => (b.onclick = () => {
          chip = b.dataset.rmc; $$('[data-rmc]', f).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
          $('#rmsWd', f).classList.toggle('hidden', chip !== 'wd'); $('#rmsDateL', f).classList.toggle('hidden', chip !== 'date');
          if (chip === '1' || chip === '3') pick = base.getTime() + +chip * DAY;
          if (chip === 'date') { $('#rmsDate', f).focus(); pick = new Date($('#rmsDate', f).value + 'T00:00:00').getTime() || pick; }
          showWhen();
        }));
        $$('[data-wd]', f).forEach((b) => (b.onclick = () => { pick = nextWd(+b.dataset.wd); $$('[data-wd]', f).forEach((x) => x.classList.toggle('on', x === b)); showWhen(); }));
        $('#rmsDate', f).onchange = () => { const v = new Date($('#rmsDate', f).value + 'T00:00:00').getTime(); if (v) pick = v; showWhen(); };
        $('#rmsTime', f).onchange = showWhen;
        showWhen();
        if (anon) { const nm = $('#rmsName', f); if (nm) nm.onclick = () => { closeDialog(); quickDetails(qc); }; }
        else {
        const sent = (via) => fl.call('svc.logReminderSent', { customerId: c.id, via, text: t('rm_sent_' + via) }).then(() => { if (S.current === c.id) reloadDetail(); }).catch(() => {});
        $('#rmsWa', f).onclick = async () => {
          const b = $('#rmsWa', f); b.disabled = true;
          try { const s2 = await fl.call('svc.khataStatement', { id: c.id, from: 0 }); const blob = await pageImage(s2, c, 'last5'); await shareImage(blob, `khata-${c.page_no ? 'p' + c.page_no + '-' : ''}reminder.png`, c.phone, true, text()); sent('wa'); }
          catch (e) { toast(e.message || String(e), 'bad'); }
          b.disabled = false;
        };
        $('#rmsSms', f).onclick = async () => {
          const n = FLPhone.normalizeBD(c.phone); if (!n) return;
          const url = `smsto:+${n}?body=${encodeURIComponent(text())}`;
          if (window.__flOpenUrl) window.__flOpenUrl(url); else { try { await fl.call('open.url', { url }); } catch (e) { toast(String(e.message || e).includes('no_app') ? t('no_app_for_link') : e.message, 'bad'); return; } }
          sent('sms');
        };
        $('#rmsCall', f).onclick = () => { khCall(c); sent('call'); };
        const ph = $('#rmsPhone', f); if (ph) ph.onclick = () => { closeDialog(); editDialog(c); };
        const keep = $('#rmsKeep', f);
        if (keep) keep.onclick = async () => {
          // keep the words, not this customer's numbers: put the {…} back
          let v = text(); const tk = fmt(Math.max(0, due), false).replace(/^৳\s*/, '');
          v = v.split(c.name).join('{নাম}').split(tk).join('{বাকি}'); if (c.page_no) v = v.split(`(${t('page_word')} ${locDigits(c.page_no)})`).join(`(${t('page_word')} {পাতা})`);
          const shop = S.settings.shop && S.settings.shop.name; if (shop) v = v.split(shop).join('{দোকান}');
          try { await call('svc.saveSettings', { key: 'remind', value: { template: v } }, { quiet: true }); await reloadSettings(); toast(t('rm_tpl_kept')); } catch (e) { toast(e.message, 'bad'); }
        };
        } // (b100: not for a nameless baki)
        const dn = $('#rmsDone', f);
        if (dn) dn.onclick = async () => { try { await call('svc.reminderDone', rArgs, { quiet: true }); } catch (e) { toast(e.message, 'bad'); return; } $('#rmsOk', f).classList.add('hidden'); toast(t('rm_dropped')); res = { removed: true }; rmAfter(c.id); }; // (b099: "Remove" in the strip; the sheet stays)
        $('#rmsGo', f).onclick = async () => {
          const er = $('#rmsErr', f); er.textContent = '';
          const at = whenTs(); if (!(at > Date.now())) { er.textContent = t('rm_past'); return; }
          const a = M.toPaisa($('#rmsAmt', f).value || '0') || 0;
          const go = $('#rmsGo', f); go.disabled = true;
          try { await call('svc.addReminder', { ...rArgs, at, amount: a }, { quiet: true }); } catch (e) { er.textContent = e.message; go.disabled = false; return; }
          go.disabled = false; res = { at, amount: a };
          // (b099) the sheet stays open: the green strip says what was set
          $('#rmsOkT', f).innerHTML = okText(at, a); $('#rmsOk', f).classList.remove('hidden');
          toast(t('rm_set_ok', { w: rmWhen(at) }));
          rmAfter(c.id);
          if (RM_DEVICE()) { try { const s2 = await fl.call('device.remindStatus'); if (s2 && !s2.notifications) askLater = true; } catch (e2) { /* */ } }
        };
        sheetSwipe(f);
      } });
  }
  async function rmAfter(id, ask) {
    refreshRemMap(); // (b100: the bells on Home and in History)
    await reloadCustomers(); if (S.current === id) reloadDetail();
    if (S.tab === 'khata') rmTodayCard();
    pushRemindPlan(0);
    if (ask && RM_DEVICE()) { try { const s = await fl.call('device.remindStatus'); if (s && !s.notifications) rmAskSheet(s); } catch (e) { /* */ } }
  }
  const RM_DEVICE = () => NATIVE || !!window.__flRemind;
  /** Notifications are off on this phone: say so, with the one button that fixes it. */
  function rmAskSheet() {
    openDialog({ sheet: 'up', html: `<div class="kn rmask"><span class="cs-grip" aria-hidden="true"></span><h2>${t('rm_ask_t')}</h2><p>${t('rm_ask_p')}</p><button type="button" class="primary big" id="rmAskGo">${t('rm_allow')}</button><button type="button" class="linkish" data-close>${t('rm_not_now')}</button></div>`,
      onOpen(f) { $('#rmAskGo', f).onclick = async () => { closeDialog(); try { const s = await fl.call('device.remindAsk'); if (s && !s.notifications) await fl.call('device.openSettings', { what: 'notifications' }); } catch (e) { /* */ } pushRemindPlan(0); }; } });
  }
  // ----- the plan for Android (texts written here, in the shop's language) -----
  let rmT = null;
  function pushRemindPlan(wait = 1500) {
    if (!RM_DEVICE() || !S.app || S.screen !== 'main' || S.app.locked) return;
    clearTimeout(rmT); rmT = setTimeout(rmPush, wait);
  }
  const rmReason = (w, short) => w.k === 'promise' ? (w.late ? t('rm_r_promise_late', { a: w.amount ? fmt(w.amount) : '' }) : t('rm_r_promise', { a: w.amount ? fmt(w.amount) : '' })).replace(/\s+·?\s*$/, '')
    : w.k === 'custom' ? t(w.late ? 'rm_r_custom_late' : 'rm_r_custom') : w.k === 'over' ? t('rm_r_over', { a: fmt(w.limit) }) : t(short ? 'rm_r_long_s' : (w.paidEver ? 'rm_r_long' : 'rm_r_long_never'), { n: digits(w.days) });
  const rmPg = (x) => (x.page ? `${t('page_word')} ${locDigits(x.page)} · ` : '');
  async function rmPush() {
    try {
      const lt = await fl.call('device.remindTakeLater'); // "পরে" pressed while the app was closed
      if (lt && lt.list && lt.list.length) await fl.call('svc.applySnoozes', { list: lt.list });
      const p = await fl.call('svc.reminderPlan');
      const tel = (ph) => { const n = FLPhone.normalizeBD(ph); return n ? '+' + n : ''; };
      const cfg = p.cfg;
      const plan = {
        on: !!p.on, snooze: cfg.snooze,
        labels: { channel: t('rm_channel'), channelHelp: t('rm_channel_help'), call: t('rm_n_call'), got: t('rm_n_got'), later: t('rm_n_later'), list: t('rm_n_list') },
        items: p.items.map((x) => (x.nameless ? { id: x.id, cid: x.cid, at: x.at, tel: '', // b100: a nameless baki
          title: t('rm_n_anon_t', { a: fmt(x.due) }),
          body: [t('cs_nameless_sub'), fmtDate(x.entryAt, { weekday: 'short', day: 'numeric', month: 'short' }), fmtTime(x.entryAt)].join(' · ') + (x.amount ? ' · ' + t('rm_said', { a: fmt(x.amount) }) : '') }
          : { id: x.id, cid: x.cid, at: x.at, tel: tel(x.phone),
          title: t(x.kind === 'promise' ? 'rm_n_promise_t' : 'rm_n_custom_t', { name: x.name }),
          body: `${rmPg(x)}${t('kp_total_due')} ${fmt(x.due)}${x.amount ? ' · ' + t('rm_said', { a: fmt(x.amount) }) : ''}` })),
        morning: { on: !!p.morning.on, at: p.morning.at,
          title: t('rm_n_morning_t', { n: digits(p.morning.count) }), body: t('rm_n_morning_b', { a: fmt(p.morning.total) }),
          lines: p.morning.list.map((x) => `${rmPg(x)}${x.name} — ${fmt(x.due)} · ${rmReason(x.why[0], true)}`), more: t('rm_n_more', { n: digits(Math.max(0, p.morning.count - 7)) }) },
        auto: p.auto.map((x) => { const w = x.why.find((y) => y.k === 'long') || x.why[0]; const msg = rmFill(cfg.template, { name: x.name, page_no: x.page }, x.due);
          return { cid: x.cid, tel: tel(x.phone), wa: x.phone ? waLink(x.phone, msg) : '', title: w.k === 'long' ? t('rm_n_long_t', { name: x.name, n: digits(w.days) }) : t('rm_n_over_t', { name: x.name, a: fmt(x.due) }), body: `${rmPg(x)}${t('kp_total_due')} ${fmt(x.due)}` }; }),
      };
      const s = await fl.call('device.remindPlan', plan);
      S.rmState = s || null;
    } catch (e) { /* older app or locked: the next start sends it */ }
  }
  // ----- "আজ চাইতে হবে" -----
  async function rmTodayCard() {
    if (!PHONE) return;
    const el = $('#v-khata'); if (!el || !$('.kh-hero', el)) return;
    let r; try { r = await fl.call('svc.todayAsk', {}); } catch (e) { return; }
    S.rmToday = r;
    let card = $('#kpToday', el);
    if (!r.rows.length) { if (card) card.remove(); return; }
    if (!card) { card = document.createElement('button'); card.type = 'button'; card.id = 'kpToday'; card.className = 'kp-today'; const q = $('#khQuick', el), h = $('.kh-hero', el); (h || q).after(card); }
    const names = r.rows.slice(0, 3).map((x) => esc(x.name)).join(', ') + (r.rows.length > 3 ? ` +${digits(r.rows.length - 3)}` : '');
    card.innerHTML = `<span class="kt-ic">${li(KP_BELL, 22)}</span><span class="kt-m"><b>${t('rm_today_t')} · ${t('rm_n_people', { n: digits(r.rows.length) })}</b><small>${names}</small></span><span class="kt-a">${fmtDue(r.total)}<i>›</i></span>`;
    card.onclick = () => rmTodayScreen();
  }
  async function rmTodayScreen() {
    let r; try { r = await fl.call('svc.todayAsk', {}); } catch (e) { toast(e.message, 'bad'); return; }
    S.rmToday = r;
    const row = (x) => `<div class="rt-row" data-rtc="${esc(x.id)}"><button type="button" class="rt-open" data-rto="${esc(x.id)}">${x.page ? `<span class="kp-pg"><small>${t('page_word')}</small><b>${locDigits(x.page)}</b></span>` : ''}<span class="rt-m"><b>${esc(x.name)}</b><span class="rt-why">${x.why.map((w) => `<i class="rtw ${w.k}">${esc(rmReason(w))}</i>`).join('')}</span></span><strong class="rt-due">${fmtDue(x.due)}</strong></button>
      <div class="rt-acts"><button type="button" class="rt-call" data-rtk="${esc(x.id)}" ${validMobile(x.phone) ? '' : 'disabled'}>${li(P_PHONE, 18)}<span>${t('call_big')}</span></button><button type="button" class="rt-rem" data-rtr="${esc(x.id)}">${li(KP_BELL, 18)}<span>${t('kp_remind')}</span></button>${x.rid ? `<button type="button" class="rt-done" data-rtd="${esc(x.id)}" aria-label="${t('rm_drop')}">✓</button>` : ''}</div></div>`;
    openDialog({ sheet: 'up', html: `<div class="kn rts"><span class="cs-grip" aria-hidden="true"></span><div class="fs-head"><div class="fs-ht"><h2>${t('rm_today_t')}</h2><p class="muted">${t('rm_n_people', { n: digits(r.rows.length) })} · ${t('rm_total', { a: fmtDue(r.total) })}</p></div>${txX()}</div>
      <div class="rt-list">${r.rows.length ? r.rows.map(row).join('') : `<p class="muted rt-none">${t('rm_today_none')}</p>`}</div></div>`,
      onOpen(f) {
        const cOf = (id) => S.byId.get(id) || r.rows.find((x) => x.id === id);
        $$('[data-rto]', f).forEach((b) => (b.onclick = () => { closeDialog(); setTab('khata'); showCustomer(b.dataset.rto, false, false); }));
        $$('[data-rtk]', f).forEach((b) => (b.onclick = () => { const c = cOf(b.dataset.rtk); khCall(c); fl.call('svc.logReminderSent', { customerId: c.id, via: 'call', text: t('rm_sent_call') }).catch(() => {}); }));
        $$('[data-rtr]', f).forEach((b) => (b.onclick = () => { const c = cOf(b.dataset.rtr); closeDialog(); remindSheet(c); }));
        $$('[data-rtd]', f).forEach((b) => (b.onclick = async () => { try { await call('svc.reminderDone', { customerId: b.dataset.rtd }, { quiet: true }); } catch (e) { toast(e.message, 'bad'); return; } closeDialog(); rmAfter(b.dataset.rtd); rmTodayScreen(); }));
        sheetSwipe(f);
      } });
  }
  /** Opened from a notification: "today", "pay:<id>", "cust:<id>". */
  function rmOpen(screen) {
    if (screen === 'today') { setTab('khata'); rmTodayScreen(); return true; }
    const m = /^(pay|cust):(.+)$/.exec(String(screen || ''));
    if (!m) return false;
    if (/^e:/.test(m[2])) { rmOpenEntry(m[2].slice(2)); return true; } // b100: a nameless baki's reminder → its sheet
    const c = S.byId.get(m[2]); if (!c) return true;
    setTab('khata'); showCustomer(c.id, false, false);
    if (m[1] === 'pay' && can('payment.create')) setTimeout(() => paymentDialog(c, c.due), 400);
    return true;
  }
  // ----- আরও → বাকির রিমাইন্ডার -----
  async function setRemind(body) {
    const cfg = rmCfg(), mine = can('settings.manage'), dis = mine ? '' : 'disabled';
    let st = null; if (RM_DEVICE()) { try { st = await fl.call('device.remindStatus'); } catch (e) { st = null; } }
    const ok = (b) => (b ? `<span class="rs-ok">✓</span>` : `<span class="rs-no">!</span>`);
    const sw = (id, on, title, sub) => `<label class="vnfs-row"><span class="vnfs-t"><b>${title}</b>${sub ? `<small class="muted">${sub}</small>` : ''}</span><input type="checkbox" role="switch" class="sw" id="${id}" ${on ? 'checked' : ''} ${dis}></label>`;
    const ex = (k) => `<span class="rs-ex">${esc(k)}</span>`;
    body.innerHTML = `<h2>${t('rm_set_t')}</h2><p class="muted">${t('rm_set_p')}</p>
      <form class="rmset" id="rmForm">
        <div class="look-sec">${sw('rmOn', cfg.on !== 'false', t('rm_s_on'), t('rm_s_on_sub'))}</div>
        <div class="look-sec">${sw('rmMorning', cfg.morning !== 'false', t('rm_s_morning'), t('rm_s_morning_sub'))}<label class="rs-inl"><span>${t('rm_time')}</span><input type="time" id="rmMorningAt" value="${esc(cfg.morningAt)}" ${dis}></label></div>
        <div class="look-sec">${sw('rmLong', cfg.longOn !== 'false', t('rm_s_long'), '')}<label class="rs-inl"><span>${t('rm_s_days')}</span><input id="rmLongDays" inputmode="numeric" maxlength="3" value="${esc(locDigits(cfg.longDays))}" ${dis}></label></div>
        <div class="look-sec">${sw('rmOver', cfg.overOn !== 'false', t('rm_s_over'), '')}<label class="rs-inl"><span>${t('rm_s_limit')}</span><input id="rmOverLimit" inputmode="decimal" value="${esc(M.toInputString(+cfg.overLimit || 0))}" ${dis}></label></div>
        <div class="look-sec"><b>${t('rm_s_snooze')}</b><div class="lseg" id="rmSnooze" role="radiogroup">${[['60', t('rm_sn_1h')], ['180', t('rm_sn_3h')], ['0', t('rm_sn_morning')]].map(([v, l]) => `<button type="button" role="radio" data-v="${v}" class="${String(cfg.snooze) === v ? 'on' : ''}" aria-checked="${String(cfg.snooze) === v}" ${dis}>${l}</button>`).join('')}</div></div>
        <div class="look-sec"><b>${t('rm_s_tpl')}</b><textarea id="rmTpl" rows="4" maxlength="700" ${dis}>${esc(cfg.template || t('rm_tpl_default'))}</textarea><small class="muted">${t('rm_s_tpl_keys')} ${['{নাম}', '{দোকান}', '{বাকি}', '{পাতা}'].map(ex).join(' ')}</small></div>
        ${mine ? `<div><button class="primary" id="rmSave">${t('save')}</button></div>` : `<p class="muted">${t('rm_owner_only')}</p>`}
      </form>
      ${RM_DEVICE() && st ? `<div class="look-sec rs-phone"><b>${t('rm_s_phone')}</b>
        <div class="rs-row">${ok(st.notifications)}<span>${t(st.notifications ? 'rm_st_notif_ok' : 'rm_st_notif_no')}</span>${st.notifications ? '' : `<button type="button" class="outline" data-rso="notifications">${t('rm_allow')}</button>`}</div>
        <div class="rs-row">${ok(st.exact)}<span>${t(st.exact ? 'rm_st_exact_ok' : 'rm_st_exact_no')}</span>${st.exact ? '' : `<button type="button" class="outline" data-rso="exact">${t('rm_allow')}</button>`}</div>
        <div class="rs-row">${ok(st.battery)}<span>${t(st.battery ? 'rm_st_batt_ok' : 'rm_st_batt_no')}</span>${st.battery ? '' : `<button type="button" class="outline" data-rso="battery">${t('rm_allow')}</button>`}</div>
        ${/xiaomi|redmi|poco|oppo|realme|oneplus|vivo|iqoo|huawei|honor|tecno|infinix|itel|samsung|asus/.test(st.maker || '') ? `<div class="rs-row rs-oem"><span class="rs-no">!</span><span>${t('rm_st_oem', { m: esc((st.maker || '').replace(/^./, (x) => x.toUpperCase())) })}</span><button type="button" class="outline" data-rso="autostart">${t('rm_open')}</button></div>` : ''}
        <button type="button" class="outline big rs-test" id="rmTest">${li(KP_BELL, 18)}<span>${t('rm_test')}</span></button><small class="muted" id="rmTestMsg"></small></div>` : `<p class="muted">${t('rm_phone_only')}</p>`}`;
    if (mine) {
      let snooze = String(cfg.snooze);
      $$('#rmSnooze [data-v]', body).forEach((b) => (b.onclick = () => { snooze = b.dataset.v; $$('#rmSnooze [data-v]', body).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); }); }));
      $('#rmForm', body).onsubmit = async (e) => {
        e.preventDefault();
        const days = parseInt(String($('#rmLongDays', body).value).replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)), 10);
        const value = { on: String($('#rmOn', body).checked), morning: String($('#rmMorning', body).checked), morningAt: /^\d{2}:\d{2}$/.test($('#rmMorningAt', body).value) ? $('#rmMorningAt', body).value : '09:00',
          longOn: String($('#rmLong', body).checked), longDays: String(Math.max(1, Math.min(365, days || 15))), overOn: String($('#rmOver', body).checked),
          overLimit: String(Math.max(0, M.toPaisa($('#rmOverLimit', body).value || '0') || 0)), snooze, template: $('#rmTpl', body).value.trim() || t('rm_tpl_default') };
        try { await call('svc.saveSettings', { key: 'remind', value }, { quiet: true }); await reloadSettings(); } catch (er) { toast(er.message, 'bad'); return; }
        toast(t('saved')); pushRemindPlan(0);
        if (value.on === 'true' && RM_DEVICE()) { try { await fl.call('device.remindAsk'); } catch (er) { /* */ } }
        setRemind(body);
      };
    }
    $$('[data-rso]', body).forEach((b) => (b.onclick = async () => { if (b.dataset.rso === 'battery') toast(t('rm_batt_hint')); try { if (b.dataset.rso === 'notifications') await fl.call('device.remindAsk'); await fl.call('device.openSettings', { what: b.dataset.rso }); } catch (e) { /* */ } }));
    const tb = $('#rmTest', body);
    if (tb) tb.onclick = async () => {
      try { await fl.call('device.remindAsk'); } catch (e) { /* */ }
      const shop = (S.settings.shop && S.settings.shop.name) || 'FaceLedger';
      try { await fl.call('device.remindTest', { id: 'test', cid: '', title: t('rm_test_t'), body: t('rm_test_b', { s: shop }), tel: '' }); $('#rmTestMsg', body).textContent = t('rm_test_sent'); } catch (e) { $('#rmTestMsg', body).textContent = e.message || String(e); }
    };
  }
  // (when the phone comes back to the app: the switches may have changed in Android's settings)
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.tab === 'settings' && S.settingsTab === 'remind') renderSettings(); });
  // ---------- D) "পাতা পাঠান": the page as a picture, in the same ruled look (nothing is uploaded) ----------
  async function pageImage(st, c, mode) {
    try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) { /* */ }
    const shop = S.settings.shop || {}, shopName = shop.name || (S.app.shop && S.app.shop.name) || 'FaceLedger';
    let rows = st.rows.filter((r) => !r.voided), carried = null;
    if (mode === 'month') { const a = new Date(); const m0 = new Date(a.getFullYear(), a.getMonth(), 1).getTime(); const before = rows.filter((r) => r.at < m0); rows = rows.filter((r) => r.at >= m0); if (before.length) carried = before[before.length - 1].balance; }
    else if (mode === 'last5') { if (rows.length > 5) { carried = rows[rows.length - 6].balance; rows = rows.slice(-5); } }
    const W = 1080, P = 40, ROW = 84, HEAD = 190, TH = 76, MON = 60, FOOT = 86;
    let months = 0, mk = ''; for (const r of rows) { const k = fmtDate(r.at, { month: 'long', year: 'numeric' }); if (k !== mk) { mk = k; months++; } }
    const H = P + HEAD + TH + (carried != null ? ROW : 0) + months * MON + Math.max(1, rows.length) * ROW + FOOT + P;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d');
    const F = (w, sz) => `${w} ${sz}px Inter, "Noto Sans Bengali", system-ui, sans-serif`;
    const cut = (s0, max) => { let s1 = String(s0 || ''); if (x.measureText(s1).width <= max) return s1; while (s1 && x.measureText(s1 + '…').width > max) s1 = s1.slice(0, -1); return s1 + '…'; };
    const plain = (h) => String(h).replace(/<small[^>]*>.*?<\/small>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    x.fillStyle = '#EEF2F6'; x.fillRect(0, 0, W, H);
    const L = P, R = W - P, T = P, B = H - P;
    x.fillStyle = '#FFFDF6'; x.strokeStyle = '#EFE6CF'; x.lineWidth = 3; x.beginPath(); x.roundRect(L, T, R - L, B - T, 28); x.fill(); x.stroke();
    // the top band
    let y = T;
    if (c.page_no) { x.fillStyle = '#1E3A5F'; x.beginPath(); x.roundRect(L + 28, y + 34, 112, 112, 20); x.fill(); x.fillStyle = 'rgba(255,255,255,.8)'; x.textAlign = 'center'; x.font = F(600, 24); x.fillText(t('page_word'), L + 84, y + 74); x.fillStyle = '#fff'; x.font = F(800, 46); x.fillText(locDigits(c.page_no), L + 84, y + 124); x.textAlign = 'left'; }
    const nx = L + (c.page_no ? 168 : 32);
    x.fillStyle = '#12263F'; x.font = F(800, 48); x.fillText(cut(c.name, 470), nx, y + 84);
    x.fillStyle = '#5B6879'; x.font = F(500, 28); x.fillText(cut([c.phone ? showPhone(c.phone) : '', c.area ? t('kp_village', { v: c.area }) : ''].filter(Boolean).join(' · '), 470), nx, y + 130);
    x.textAlign = 'right'; x.fillStyle = '#B3261E'; x.font = F(700, 26); x.fillText(t('kp_total_due'), R - 30, y + 70);
    x.fillStyle = '#C9342B'; x.font = F(800, 52); x.fillText(fmt(Math.max(0, st.closing)), R - 30, y + 128); x.textAlign = 'left';
    y += HEAD; x.fillStyle = '#1E3A5F'; x.fillRect(L, y - 4, R - L, 5);
    // columns
    const cD = L + 22, mX = L + 112, cW = L + 132, cG = R - 400, cP = R - 215, cB = R - 22, bX = R - 205;
    x.fillStyle = '#F5EEDC'; x.fillRect(L + 2, y + 1, R - L - 4, TH);
    x.fillStyle = '#5B6879'; x.font = F(700, 26);
    x.fillText(t('col_date'), cD, y + 48); x.fillText(t('kp_col_what'), cW, y + 48);
    x.textAlign = 'right'; x.fillText(t('kp_gave'), cG, y + 48); x.fillText(t('kp_col_got'), cP, y + 48); x.fillText(t('kp_col_left'), cB, y + 48); x.textAlign = 'left';
    y += TH;
    const line = (yy) => { x.strokeStyle = '#EFE6CF'; x.lineWidth = 2; x.beginPath(); x.moveTo(L + 2, yy); x.lineTo(R - 2, yy); x.stroke(); };
    const rowAt = (date, what, gave, got, bal, last) => {
      x.fillStyle = last ? '#FDECEC' : '#F6F1E4'; x.fillRect(bX, y + 1, R - bX - 2, ROW - 2);
      x.fillStyle = '#5B6879'; x.font = F(500, 30); x.fillText(date, cD + 8, y + 54);
      x.fillStyle = '#12263F'; x.font = F(500, 32); x.fillText(cut(what, cG - cW - 150), cW, y + 54);
      x.textAlign = 'right'; x.font = F(700, 32);
      if (gave) { x.fillStyle = '#C9342B'; x.fillText(fmt(gave), cG, y + 54); }
      if (got) { x.fillStyle = '#1A8A4A'; x.fillText(fmt(got), cP, y + 54); }
      x.fillStyle = last ? '#C9342B' : '#12263F'; x.font = F(800, 32); x.fillText((bal < 0 ? '−' : '') + fmt(Math.abs(bal)), cB, y + 54); x.textAlign = 'left';
      y += ROW; line(y);
    };
    if (carried != null) rowAt('', t('kp_carried'), 0, 0, carried, false);
    mk = '';
    rows.forEach((r, i) => {
      const k = fmtDate(r.at, { month: 'long', year: 'numeric' });
      if (k !== mk) { mk = k; x.fillStyle = '#F5EEDC'; x.fillRect(L + 2, y + 1, R - L - 4, MON - 2); x.fillStyle = '#12263F'; x.font = F(700, 28); x.fillText(k, cD, y + 40); y += MON; line(y); }
      const [gave, got] = kpCols(r);
      rowAt(digits(new Date(r.at).getDate()), plain(kpWhat(r)), gave, got, r.balance, i === rows.length - 1);
    });
    if (!rows.length) { x.fillStyle = '#9ca3af'; x.font = F(500, 30); x.fillText(t('kp_empty'), cW, y + 54); y += ROW; }
    x.strokeStyle = '#E7B3AE'; x.lineWidth = 3; x.beginPath(); x.moveTo(mX, T + HEAD + 2); x.lineTo(mX, y); x.stroke(); // the red margin line
    x.fillStyle = '#8A8F98'; x.font = F(500, 26); x.textAlign = 'center';
    x.fillText(cut(`${shopName} · FaceLedger · ${fmtDate(Date.now(), { day: 'numeric', month: 'long', year: 'numeric' })}`, R - L - 60), W / 2, B - 30); x.textAlign = 'left';
    return new Promise((res) => cv.toBlob((b) => res(b), 'image/png'));
  }
  async function pageSendSheet(c) {
    let st; try { st = await fl.call('svc.khataStatement', { id: c.id, from: 0 }); } catch (e) { toast(e.message, 'bad'); return; }
    let mode = 'all', blob = null, url = null;
    openDialog({ sheet: 'up', wide: true, html: `<div class="kps"><span class="cs-grip" aria-hidden="true"></span><div class="fs-head"><div class="fs-ht"><h2>${t('kp_send')}</h2><p class="muted">${c.page_no ? `${t('page_word')} ${locDigits(c.page_no)} · ` : ''}${esc(c.name)}</p></div>${txX()}</div>
      <div class="kps-prev" id="kpsPrev"><div class="muted">${t('loading')}…</div></div>
      <div class="kps-modes" role="radiogroup">${[['all', 'kps_all'], ['month', 'kps_month'], ['last5', 'kps_last5']].map(([k, l]) => `<button type="button" role="radio" class="kchip${k === mode ? ' on' : ''}" data-kpm="${k}">${t(l)}</button>`).join('')}</div>
      <div class="kps-btns"><button type="button" class="kps-wa" id="kpsWa">${waLogo()}<span>WhatsApp</span></button><button type="button" id="kpsOther">${t('kps_other')}</button><button type="button" id="kpsSave">${t('kps_save')}</button></div>
      <p class="muted kps-note">${t('kps_note')}</p></div>`,
      onOpen(f) {
        const draw = async () => { blob = await pageImage(st, c, mode); if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob); $('#kpsPrev', f).innerHTML = `<img src="${url}" alt="${esc(t('kp_send'))}">`;
          window.__flPageImg = { mode, size: blob.size, rows: st.rows.filter((r) => !r.voided).length, due: st.closing }; };
        $$('[data-kpm]', f).forEach((b) => (b.onclick = () => { mode = b.dataset.kpm; $$('[data-kpm]', f).forEach((x) => x.classList.toggle('on', x === b)); draw(); }));
        const name = () => `khata-${c.page_no ? 'p' + c.page_no + '-' : ''}${String(c.name || 'customer').replace(/[^\wঀ-৿-]+/g, '-').slice(0, 30)}.png`;
        $('#kpsWa', f).onclick = async () => { if (blob) await shareImage(blob, name(), c.phone, true); };
        $('#kpsOther', f).onclick = async () => { if (blob) await shareImage(blob, name(), '', false); };
        $('#kpsSave', f).onclick = () => { if (blob) { downloadBlob(blob, name()); toast(t('image_saved')); } };
        sheetSwipe(f); draw();
      },
      onClose() { if (url) URL.revokeObjectURL(url); } });
  }
  /** A nameless baki: amount, when, what was bought — আদায় নিন · + নাম দিন · মুখের ছবি যোগ */
  function quickSheet(c) {
    // b073: a nameless baki with money still owed opens the আদায় sheet (নাম যোগ / ছবি যোগ at its top)
    const qs = (S.qstat || {})[c.id];
    if (qs && qs.entryId && qs.entryLeft > 0) {
      const at = I18N.okTs(c.created_at) ? c.created_at : ((S.qinfo || {})[c.id] || {}).at;
      collectSheet({ entryId: qs.entryId, left: qs.entryLeft, title: quickTitle(c), sub: [t('cs_nameless_sub'), I18N.okTs(at) ? relWhen(at) : ''].filter(Boolean).join(' · '), quick: c, voice: c.voice_ms ? { id: c.id, ms: c.voice_ms } : null });
      return;
    }
    const q = (S.qinfo || {})[c.id] || {};
    const at = I18N.okTs(c.created_at) ? c.created_at : q.at;
    openDialog({ sheet: PHONE, html: `<div class="qs-top"><span class="av anon q">?</span><div><b>${esc(quickTitle(c))}</b><small class="muted">${esc(I18N.okTs(at) ? fmtDate(at, { day: 'numeric', month: 'long' }) + ' · ' + fmtTime(at) : '')}</small></div><b class="kq-amt">${fmtDue(c.due)}</b></div>
      ${q.items && q.items.length ? `<ul class="qs-items">${q.items.map((x) => `<li><span>${esc(x.name)}</span><b>${x.qty ? '× ' + esc(locDigits(Number(Number(x.qty).toFixed(3)))) : ''}</b></li>`).join('')}</ul>` : q.note ? `<p class="muted">${esc(q.note)}</p>` : ''}
      <div class="qs-acts">${can('payment.create') ? `<button type="button" class="primary big" id="qsPay">${t('receive')}</button>` : ''}<button type="button" class="big outline" id="qsName">${t('qs_add_name')}</button>${CAN_CAM_SCAN && can('customer.edit') ? `<button type="button" class="big outline" id="qsFace">${li('<path d="M4 8h3l2-2.500h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.200"/>', 20)}<span>${t('qs_add_face')}</span></button>` : ''}</div>
      <div class="dlg-foot"><button type="button" data-close>${t('close')}</button></div>`,
      onOpen() {
        const p0 = $('#qsPay'); if (p0) p0.onclick = () => { closeDialog(); paymentDialog(c, c.due); };
        $('#qsName').onclick = () => { closeDialog(); quickDetails(c); };
        const fc = $('#qsFace'); if (fc) fc.onclick = () => { closeDialog(); addFaceDialog(c); };
      } });
  }


  // ---------- reports ----------
  function rangeFor(preset) {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const today = d0.getTime();
    switch (preset) {
      case 'yesterday': return [today - DAY, today];
      case '7d': return [today - 6 * DAY, today + DAY];
      case 'month': return [new Date(d0.getFullYear(), d0.getMonth(), 1).getTime(), today + DAY];
      case 'last_month': return [new Date(d0.getFullYear(), d0.getMonth() - 1, 1).getTime(), new Date(d0.getFullYear(), d0.getMonth(), 1).getTime()];
      case 'custom': return [S.rep.from, S.rep.to];
      default: return [today, today + DAY];
    }
  }
  const toDateInput = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  async function renderReports() {
    const el = $('#v-reports');
    if (!S.rep.from) { const [a, b] = rangeFor('today'); S.rep.from = a; S.rep.to = b; }
    const [from, to] = rangeFor(S.rep.preset);
    S.rep.from = from; S.rep.to = to;
    let rep, stock, anal;
    try { rep = await call('svc.report', { from, to }); } catch (e) { return; }
    try { stock = await call('svc.stockReport'); } catch (e) { stock = null; }
    try { anal = hasFeature('analytics') ? await call('svc.analytics', { from, to }) : null; } catch (e) { anal = null; }
    S.rep.data = rep;
    if (!S.catalog) { try { S.catalog = await listProductsL(); } catch (e) {} }
    const needPh = [...new Set(((anal && anal.best) || []).map((x) => x.id))]
      .filter((id) => { const c = S.byId.get(id), ph = S.photos.get(id); return c && c.has_photo !== 0 && (!ph || ph.v !== c.updated_at); });
    if (needPh.length) { try { const res = await fl.call('svc.photos', { ids: needPh }); for (const [id, v] of Object.entries(res)) S.photos.set(id, v); } catch (e) {} }
    const T = rep.totals;
    const m = (p, sym = true) => (amountsHidden() ? '•••' : fmt(p, sym));
    const maxItem = Math.max(1, ...rep.items.map((i) => i.amount));
    const cashPart = Math.max(0, T.billed - T.credit), creditPart = T.credit, splitTotal = Math.max(1, T.billed);
    const presets = ['today', 'yesterday', '7d', 'month', 'custom'];
    const none = `<div class="rep-none">${t('rep_nothing')}</div>`;
    // the sales chart matches the period: one day -> by hour, a few weeks -> by day, longer -> by week
    const spanDays = Math.max(1, Math.round((to - from) / DAY));
    const salesTx = rep.transactions.filter((x) => x.type === 'sale' && !x.voided);
    const atTime = (d) => new Date(d + 'T00:00:00').getTime();
    let cs;
    if (spanDays <= 1) {
      const hrs = new Array(24).fill(0);
      for (const x of salesTx) hrs[new Date(x.at).getHours()] += x.total || 0;
      let lo = 23, hi = 0; hrs.forEach((v, h) => { if (v > 0) { lo = Math.min(lo, h); hi = Math.max(hi, h); } });
      if (hi < lo) { lo = 8; hi = 21; } else { lo = Math.min(lo, 8); hi = Math.max(hi, 20); }
      const bars = []; for (let h = lo; h <= hi; h++) bars.push({ v: hrs[h], lab: h % 3 === 0 ? digits(h) : '', tip: digits(h) + ':00' });
      cs = { title: t('sales_by_hour'), bars };
    } else if (spanDays <= 31) {
      cs = { title: t('sales_per_day'), bars: rep.days.map((d) => ({ v: d.billed, lab: fmtDate(atTime(d.day), { day: 'numeric' }), tip: fmtDate(atTime(d.day), { day: 'numeric', month: 'short' }) })) };
    } else {
      const wk = new Map();
      for (const d of rep.days) { const dt = new Date(atTime(d.day)); const w = new Date(dt); w.setDate(dt.getDate() - dt.getDay()); const k = w.getTime(); wk.set(k, (wk.get(k) || 0) + d.billed); }
      cs = { title: t('sales_per_week'), bars: [...wk.entries()].sort((a, b) => a[0] - b[0]).map(([k, v]) => ({ v, lab: fmtDate(k, { day: 'numeric', month: 'short' }), tip: fmtDate(k, { day: 'numeric', month: 'short' }) })) };
    }
    const maxBar = Math.max(1, ...cs.bars.map((b) => b.v)), peak = cs.bars.reduce((mi, b, i, a) => (b.v > a[mi].v ? i : mi), 0);
    const chart = cs.bars.length > 1 && cs.bars.some((b) => b.v > 0) ? `<section class="panel"><div class="panel-h"><h3>${esc(cs.title)}</h3></div>
        <div class="spd">${cs.bars.map((b, i) => `<div class="spd-b${i === peak && b.v > 0 ? ' best' : ''}" title="${esc(b.tip)} — ${fmt(b.v, false)}"><i style="height:${Math.max(2, Math.round((b.v / maxBar) * 100))}%"></i><span>${esc(b.lab)}</span></div>`).join('')}</div></section>` : '';
    const isToday = S.rep.preset === 'today';
    let dc = null; if (isToday && can('day.close')) { try { dc = await fl.call('svc.dayCash', {}); } catch (e) { dc = null; } }
    const profitLink = !hasFeature('profit') || !T.sales ? '' : (() => {
      // profit only from lines whose cost price is known; any line without one makes it partial
      const costed = T.costedRevenue > 0, partial = costed && T.uncostedRevenue > 0;
      if (!costed) return `<button type="button" class="rep-note rep-profit-link" id="repAddCost"><span>${t('add_cost_profit')}</span><i>›</i></button>`;
      const col = T.profit > 0 ? 'good' : T.profit < 0 ? 'bad' : '';
      return `<div class="rep-profit ${partial ? 'partial' : col}"${partial ? ' id="repAddCost" role="button" tabindex="0"' : ''}><span>${t('rep_profit')}${partial ? ` <i class="pt">${t('partial')}</i>` : ''}</span><b>${m(T.profit)}</b>${partial ? `<small>${t('add_cost_profit')}</small>` : ''}</div>`;
    })();
    const calIc = '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>';
    el.innerHTML = `<div class="rep-tools"><div class="rep-periods" role="tablist">${presets.map((p) => `<button data-p="${p}" class="${S.rep.preset === p ? 'on' : ''}"${p === 'custom' ? ` aria-label="${t('rep_custom')}"` : ''}>${p === 'custom' ? li(calIc, 18) : t('rep_' + p)}</button>`).join('')}</div>
        ${S.rep.preset === 'custom' ? `<div class="rep-custom"><input type="date" id="rFrom" value="${toDateInput(from)}"> – <input type="date" id="rTo" value="${toDateInput(to - DAY)}"></div>` : ''}</div>
      <section class="panel rep-sales"><div class="panel-h"><h3>${t('rep_total_sales')} · ${t('rep_' + S.rep.preset)}</h3></div>
        <div class="rep-sales-b"><div class="rep-salesbig">${m(T.billed)}<small>${t('rep_sales_n', { n: fmtNum(T.sales) })}</small></div>${bigW(T.billed)}
        <div class="rep-split"><i class="good" style="width:${Math.round((cashPart / splitTotal) * 100)}%"></i><i class="bad" style="width:${Math.round((creditPart / splitTotal) * 100)}%"></i></div>
        <div class="split-key"><span><b class="kdot good"></b>${t('cash')} ${m(cashPart, false)}</span><span><b class="kdot bad"></b>${t('baki')} ${m(creditPart, false)}</span></div></div></section>
      <div class="rep-tiles">
        <div class="rt good"><span>${t('cash_sales')}</span><b>${m(cashPart)}</b></div>
        <div class="rt bad"><span>${t('sold_on_credit')}</span><b>${m(T.credit)}</b></div>
        <div class="rt rcv"><span>${t('due_received')}</span><b>${m(T.payments)}</b></div>
        <div class="rt bad"><span>${t('total_due_now')}</span><b>${m(rep.outstanding)}</b><small>${t('owed_by_all_now')}</small></div>
      </div>
      ${profitLink}
      ${isToday && dc ? `<div class="rep-drawer"><div><span>${t('cd_should_be')}</span><b>${m(dc.closed ? dc.closed.expected : dc.expected)}</b></div><button type="button" class="big navy" id="repCloseDay">${t(dc.closed ? 'day_closed_short' : 'close_day')}</button></div>` : ''}
      ${T.voidedCount ? `<p class="muted"><small>${t('rep_voided', { n: T.voidedCount })}</small></p>` : ''}
      <section class="panel"><div class="panel-h"><h3>${t('rep_items')}</h3></div>${!rep.items.length ? none : `<div class="ri-list"><div class="ri ri-head"><span></span><span></span><span class="ri-q">${t('th_qty')}</span><span class="ri-a">${t('th_sales')}</span></div>${rep.items.map((i) => `<div class="ri"><span class="ri-th">${prodPic(prodOf(i), i.name, 'ri-pic')}</span><div class="ri-m"><b>${esc(i.name)}</b><div class="bar"><i style="width:${(i.amount / maxItem) * 100}%"></i></div></div><span class="ri-q">${fmtNum(i.qty)}${i.unit ? ' ' + esc(i.unit) : ''}</span><span class="ri-a">${fmt(i.amount, false)}</span></div>`).join('')}</div>`}</section>
      ${chart}
      <section class="panel"><div class="panel-h"><h3>${t('rep_expenses')}</h3>${can('payment.create') ? `<button class="exp-add" id="addExp">+ ${t('add_expense')}</button>` : ''}</div>${rep.expenses.length ? `<div class="scroll"><table><tbody>${rep.expenses.map((x) => `<tr><td>${esc(x.category || '—')}<br><small class="muted">${esc([x.note, x.staff].filter(Boolean).join(' · '))}</small></td><td><small class="muted">${fmtDate(x.at)}</small></td><td class="num">${fmt(x.amount, false)}</td>${can('entry.void') ? `<td><button class="x" data-delexp="${esc(x.id)}" title="${t('cancel_entry')}">✕</button></td>` : ''}</tr>`).join('')}</tbody></table></div>` : `<div class="rep-none">${t('no_expenses')}</div>`}</section>
      <section class="panel rep-cust"><div class="panel-h"><h3>${t('rep_customers_h')}</h3></div><div class="rep-cust-b"><div><b>${fmtNum(rep.visitors)}</b><span>${t('customers_recognised')}</span></div><div><b>${fmtNum(rep.newCustomers)}</b><span>${t('rep_new')}</span></div></div></section>
      <button type="button" class="rep-note" id="goHist"><span>${t('hs_all_tx')}</span><i>›</i></button>
      <button type="button" class="rep-note" id="goKhata"><span>${t('rep_khata_note')}</span><i>›</i></button>
      <details class="rep-more"><summary>${t('more_details')}</summary><div class="rep-grid">
        ${T.sales && rep.items.length && hasFeature('profit') ? `<section class="panel"><div class="panel-h"><h3>${t('rep_profit_by_product')}</h3></div><div class="scroll"><table><thead><tr><th>${t('product')}</th><th class="num">${t('rep_sold')}</th><th class="num">${t('rep_revenue')}</th><th class="num">${t('rep_profit')}</th></tr></thead><tbody>${[...rep.items].sort((a, b) => (b.cost > 0) - (a.cost > 0) || b.profit - a.profit).slice(0, 20).map((i) => `<tr><td>${esc(i.name)}</td><td class="num">${fmtNum(i.qty)}${i.unit ? ' ' + esc(i.unit) : ''}</td><td class="num">${fmt(i.amount, false)}</td><td class="num"${i.cost > 0 ? ` style="color:${i.profit > 0 ? 'var(--ok)' : i.profit < 0 ? 'var(--due)' : 'var(--ink)'};font-weight:600"` : ' style="color:var(--muted)" title="' + t('add_cost_profit') + '"'}>${i.cost > 0 ? fmt(i.profit, false) + (i.costed < i.amount ? '*' : '') : '—'}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
        ${anal && anal.totalVisits ? (() => {
          const maxH = Math.max(1, ...anal.footfallHour), maxD = Math.max(1, ...anal.footfallDay);
          const wk = [t('dow_sun'), t('dow_mon'), t('dow_tue'), t('dow_wed'), t('dow_thu'), t('dow_fri'), t('dow_sat')];
          const hourBars = anal.footfallHour.map((v, h) => `<div class="ffb" title="${h}:00 — ${v}"><i style="height:${Math.round((v / maxH) * 100)}%"></i><span>${h % 6 === 0 ? digits(h) : ''}</span></div>`).join('');
          const dayBars = anal.footfallDay.map((v, i) => `<div class="ffb" title="${wk[i]} — ${v}"><i style="height:${Math.round((v / maxD) * 100)}%"></i><span>${wk[i]}</span></div>`).join('');
          return `<section class="panel"><div class="panel-h"><h3>${t('customer_visits')}</h3><small class="muted">${t('total_visits')}: ${fmtNum(anal.totalVisits)}</small></div><div class="ffwrap"><div class="ffttl">${t('by_hour')}</div><div class="ffchart">${hourBars}</div><div class="ffttl">${t('by_day')}</div><div class="ffchart">${dayBars}</div></div></section>`;
        })() : ''}
        ${anal && anal.best.length ? `<section class="panel"><div class="panel-h"><h3>${t('best_customers')}</h3></div><div class="scroll"><table><thead><tr><th>${t('customer')}</th><th class="num">${t('rep_visits')}</th><th class="num">${t('rep_spend')}</th></tr></thead><tbody>${anal.best.map((c) => `<tr data-open="${esc(c.id)}" style="cursor:pointer"><td><div class="who">${avatar(S.byId.get(c.id) || c, 'av sm')}<span>${esc(c.name)}</span></div></td><td class="num">${fmtNum(c.visits)}</td><td class="num">${fmt(c.spend, false)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
        ${stock && (stock.lowStock.length || stock.expiringSoon.length) ? `<section class="panel"><div class="panel-h"><h3>${t('stock_alerts')}</h3><small class="muted">${t('stock_value')}: ${m(stock.stockValue, false)}</small></div><div class="scroll"><table><tbody>
          ${stock.lowStock.map((p) => `<tr data-prod="${esc(p.id)}" style="cursor:pointer"><td>${esc(p.name)} <span class="chip owes">${t('low')}</span></td><td class="num">${fmtNum(p.stock)}${p.unit ? ' ' + esc(p.unit) : ''}</td></tr>`).join('')}
          ${stock.expiringSoon.map((p) => `<tr data-prod="${esc(p.id)}" style="cursor:pointer"><td>${esc(p.name)} <span class="chip warn">${t('expiring')}</span></td><td class="num"><small class="muted">${fmtDate(p.expiry, { day: 'numeric', month: 'short' })}</small></td></tr>`).join('')}
        </tbody></table></div></section>` : ''}
        <section class="panel"><div class="panel-h"><h3>${t('rep_staff')}</h3></div><div class="scroll">${!rep.staff.length ? none : ''}<table class="${rep.staff.length ? '' : 'hidden'}"><thead><tr><th>${t('col_staff')}</th><th class="num">#</th><th class="num">${t('rep_billed')}</th><th class="num">${t('rep_collected')}</th></tr></thead><tbody>${rep.staff.map((s) => `<tr><td><div class="who">${staffImg(s)}<span>${esc(s.name)}</span></div></td><td class="num">${fmtNum(s.sales)}</td><td class="num">${fmt(s.billed, false)}</td><td class="num">${fmt(s.collected, false)}</td></tr>`).join('')}</tbody></table></div></section>
        <section class="panel"><div class="panel-h"><h3>${t('day_closings')}</h3></div>${rep.closings.length ? `<div class="scroll"><table><tbody>${rep.closings.map((c) => `<tr class="${c.reopened ? 'voided' : ''}"><td>${fmtDayKey(c.day, { weekday: 'short', day: 'numeric', month: 'short' })}<br><small class="muted">${t('cd_counted')} ${fmt(c.counted, false)} · ${t('cd_expected')} ${fmt(c.expected, false)}${c.by ? ' · ' + esc(c.by) : ''}${c.reopened ? ' · ' + t('cd_reopened') : ''}</small></td><td class="num ${c.diff < 0 ? 'plus' : c.diff > 0 ? 'warnc' : 'minus'}">${c.diff === 0 ? '✓' : (c.diff > 0 ? '+' : '−') + fmt(Math.abs(c.diff), false)}</td></tr>`).join('')}</tbody></table></div>` : `<div class="rep-none">${t('no_closings')}</div>`}</section>
        <section class="panel"><div class="panel-h"><h3>${t('cash_book')}</h3></div><div class="scroll"><table><tbody>
          <tr><td>${t('rep_from_sales')}</td><td class="num">${fmt(rep.cash.fromSales, false)}</td></tr>
          <tr><td>${t('rep_from_dues')}</td><td class="num">${fmt(rep.cash.fromDues, false)}</td></tr>
          <tr><td><b>${t('rep_cash_in')}</b></td><td class="num"><b>${fmt(rep.cash.in, false)}</b></td></tr>
          <tr><td>${t('rep_refunds')}</td><td class="num${rep.cash.refunds > 0 ? ' minus' : ''}">${rep.cash.refunds > 0 ? '− ' : ''}${fmt(rep.cash.refunds, false)}</td></tr>
          ${rep.cash.changeBack > 0 ? `<tr><td>${t('tx_change_back')}</td><td class="num minus">− ${fmt(rep.cash.changeBack, false)}</td></tr>` : ''}
          <tr><td>${t('rep_expenses_cash')}</td><td class="num${rep.cash.expenses > 0 ? ' minus' : ''}">${rep.cash.expenses > 0 ? '− ' : ''}${fmt(rep.cash.expenses, false)}</td></tr>
          <tr><td>${t('rep_sup_cash')}</td><td class="num${rep.cash.suppliers > 0 ? ' minus' : ''}">${rep.cash.suppliers > 0 ? '− ' : ''}${fmt(rep.cash.suppliers, false)}</td></tr>
          <tr><td><b>${t('rep_cash_net')}</b></td><td class="num"><b>${fmt(rep.cash.net, false)}</b></td></tr>
          <tr class="greyrow"><td>${t('rep_digital')}</td><td class="num">${fmt(rep.cash.digital, false)}</td></tr>
          <tr><td><b>${t('total_dena')}</b></td><td class="num plus"><b>${fmt(rep.dena, false)}</b></td></tr>
          ${T.discounts ? `<tr><td class="muted">${t('rep_discounts')}</td><td class="num muted">${fmt(T.discounts, false)}</td></tr>` : ''}
          ${T.returns ? `<tr><td class="muted">${t('rep_returns')}</td><td class="num muted">${fmt(T.returns, false)}</td></tr>` : ''}
          ${T.roundoff ? `<tr><td class="muted">${t('rep_roundoff')}</td><td class="num muted">${(T.roundoff > 0 ? '+' : '') + fmt(T.roundoff, false)}</td></tr>` : ''}
          ${T.sales && hasFeature('profit') ? (T.costedRevenue > 0
            ? `<tr><td class="muted">${t('rep_cogs')}${T.uncostedRevenue > 0 ? ` <i class="pt">${t('partial')}</i>` : ''}</td><td class="num muted">${fmt(T.cogs, false)}</td></tr><tr><td><b>${t('rep_profit')}</b>${T.uncostedRevenue > 0 ? ` <i class="pt">${t('partial')}</i>` : ''}</td><td class="num" style="color:${T.profit > 0 ? 'var(--ok)' : T.profit < 0 ? 'var(--due)' : 'var(--ink)'}"><b>${T.profit < 0 ? '−' : ''}${fmt(Math.abs(T.profit), false)}</b></td></tr>`
            : `<tr><td class="muted">${t('rep_cogs')}</td><td class="num muted">—</td></tr><tr><td><b>${t('rep_profit')}</b></td><td class="num muted"><b>—</b></td></tr>`) : ''}
        </tbody></table></div></section>
      </div></details>`;
    if (stock) $$('[data-prod]', el).forEach((r) => (r.onclick = () => { const p = stock.items.find((x) => x.id === r.dataset.prod); if (p && can('product.manage')) productDialog(p); }));
    const ae = $('#addExp'); if (ae) ae.onclick = expenseDialog;
    const rc = $('#repAddCost'); if (rc) rc.onclick = () => { if (!can('product.manage')) return; S.settingsTab = 'products'; S.settingsOpen = true; setTab('settings'); };
    $$('[data-open]', el).forEach((b) => (b.onclick = () => showCustomer(b.dataset.open, false, false)));
    $$('[data-delexp]', el).forEach((b) => (b.onclick = async () => { if (confirm(t('exp_delete_confirm'))) { await call('svc.deleteExpense', { id: b.dataset.delexp }); renderReports(); } }));
    $$('[data-p]', el).forEach((b) => (b.onclick = () => { S.rep.preset = b.dataset.p; renderReports(); }));
    $('#goKhata').onclick = () => setTab('khata');
    $('#goHist').onclick = () => { const map = { today: 'today', yesterday: 'yesterday', month: 'month' }; if (map[S.rep.preset]) openHistory({ range: map[S.rep.preset] }); else openHistory({ from, to }); };
    const rf = $('#rFrom'), rt = $('#rTo');
    if (rf) { const upd = () => { const a = new Date(rf.value + 'T00:00:00').getTime(), b = new Date(rt.value + 'T00:00:00').getTime() + DAY; if (b > a) { S.rep.from = a; S.rep.to = b; renderReports(); } }; rf.onchange = upd; rt.onchange = upd; }
    const rcd = $('#repCloseDay'); if (rcd) rcd.onclick = () => closeDayDialog();
    const repCsv = () => {
      const head = ['date', 'type', 'customer', 'bill', 'paid', 'amount', 'staff', 'cancelled', 'note'];
      const lines = rep.transactions.map((x) => [new Date(x.at).toISOString(), x.type, x.customer, x.total != null ? x.total / 100 : '', x.paid != null ? x.paid / 100 : '', x.amount != null ? x.amount / 100 : '', x.staff, x.voided ? 'yes' : '', x.note || '']);
      fl.call('file.saveText', { name: `faceledger-transactions-${toDateInput(from)}.csv`, content: toCsv([head, ...lines]), ext: 'csv' });
    };
    const repPrint = () => printHtml(Receipts.report({ rep, shop: S.settings.shop, title: `${t('nav_reports')}: ${fmtDate(from, { day: 'numeric', month: 'short', year: 'numeric' })} – ${fmtDate(to - 1, { day: 'numeric', month: 'short', year: 'numeric' })}`, t, fmt, fmtNum }), 'A4');
    const repShare = async () => {
      const txt = `${(S.settings.shop && S.settings.shop.name) || 'FaceLedger'} · ${t('rep_' + S.rep.preset)}\n${t('rep_total_sales')}: ${fmt(T.billed)}\n${t('cash_sales')}: ${fmt(cashPart)}\n${t('sold_on_credit')}: ${fmt(T.credit)}\n${t('due_received')}: ${fmt(T.payments)}\n${t('total_due_now')}: ${fmt(rep.outstanding)}`;
      try { if (navigator.share) await navigator.share({ text: txt }); else { await navigator.clipboard.writeText(txt); toast(t('copied')); } } catch (e) { /* cancelled */ }
    };
    setHeaderMenu([
      { label: t('share'), icon: '<circle cx="18" cy="5" r="2.500"/><circle cx="6" cy="12" r="2.500"/><circle cx="18" cy="19" r="2.500"/><path d="m8.200 10.800 7.600-4.400M8.200 13.200l7.600 4.400"/>', run: repShare },
      { label: t('rep_print'), icon: '<path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z"/>', run: repPrint },
      { label: t('file_download'), icon: '<path d="M12 4v11M7.500 10.500 12 15l4.500-4.500M5 20h14"/>', run: repCsv },
    ]);
    loadProdPhotos(el);
  }

  function toCsv(rows) { return rows.map((r) => r.map((v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n'); }

  // ---------- settings ----------
  function settingsTabs() {
    const tabs = [['account', 'set_account', isOnline()], ['see', 'set_see', true], ['look', 'set_look', true], ['about', 'set_about', true], ['help', 'help', true], ['history', 'hs_title', can('customer.view')], ['shop', 'set_shop_info', can('settings.manage')], ['voicenotes', 'vn_title', !!(VN.info && VN.info.allowed)], ['products', 'set_products', can('product.manage')], ['suppliers', 'set_suppliers', can('purchase.create') && hasFeature('inventory')], ['reorder', 'reorder_list', can('customer.view') && hasFeature('inventory')], ['cameras', 'set_cam_face', can('cameras.manage')], ['privacy', 'set_privacy', true], ['background', 'set_background', NATIVE && can('cameras.manage')], ['recordings', 'set_recordings', NATIVE && can('cameras.manage')],
      ['staff', 'set_staff', can('staff.manage')], ['sms', 'set_sms', can('settings.manage')], ['printer', 'set_printer', can('cameras.manage')], ['backup', 'set_backup', can('backup.manage')], ['summary', 'set_summary', true], ['remind', 'rm_set_t', can('customer.view')], ['khrules', 'ks_title', PHONE && can('customer.view')], ['activity', 'set_activity', can('settings.manage')]];
    return tabs.filter((x) => x[2]);
  }
  // thin outline icons for the settings menu (drawn in the text colour)
  const sIcon = (d) => `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const SET_ICON = {
    khrules: sIcon('<rect x="6" y="3.500" width="12" height="17" rx="1.500"/><path d="M9.500 3.500v17M12.500 8h3M12.500 12h3"/>'), // b101
    voicenotes: sIcon('<path d="M12 3.500a3 3 0 0 0-3 3V12a3 3 0 0 0 6 0V6.500a3 3 0 0 0-3-3z"/><path d="M6 11a6 6 0 0 0 12 0"/><path d="M12 17v3.500"/><path d="M9 20.500h6"/>'), // b083
    history: sIcon('<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3 4v4h4"/><path d="M12 7.5V12l3 2"/>'),
    customers: sIcon('<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.5-3 2.7-4.6 5.5-4.6S14 16 14.5 19"/><path d="M16 5.2a3.2 3.2 0 0 1 0 6.1M15.5 14.6c2.3.3 3.8 1.8 4.2 4.4"/>'),
    account: sIcon('<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.6-3.6 3.3-5.6 7-5.6s6.4 2 7 5.6"/>'),
    about: sIcon('<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.6v.1"/>'),
    help: sIcon('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.6 2.6 0 0 1 5 1c0 1.8-2.5 2.2-2.5 3.6"/><path d="M12 17.2v.1"/>'), // (b065: a question mark, not the ⓘ of অ্যাপের তথ্য)
    see: sIcon('<path d="M3 19 8.500 5h1L15 19"/><path d="M5.200 14h7.600"/><path d="M15.500 19l3-7.500h.5L22 19"/><path d="M16.500 16.500h4"/>'), // (b081: text size, not an eye)
    look: sIcon('<path d="M4 5h9"/><path d="M8.5 3v2c0 4-2 7-4.5 8.5"/><path d="M6 9c1 2 3 3.6 5.5 4.5"/><path d="M12.5 21l4-9.5 4 9.5"/><path d="M14 17.5h5"/>'),
    shop: sIcon('<path d="M4 9.5 5.2 4h13.6L20 9.5"/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5.5 12v8h13v-8"/><path d="M10 20v-4.5h4V20"/>'),
    products: sIcon('<path d="M12 3 4 7v10l8 4 8-4V7z"/><path d="m4 7 8 4 8-4"/><path d="M12 11v10"/><path d="m8 5 8 4"/>'),
    suppliers: sIcon('<path d="M2.5 6h11v10h-11z"/><path d="M13.5 9.5h4l3.5 3.5v3h-7.5"/><circle cx="7" cy="17.5" r="1.9"/><circle cx="17" cy="17.5" r="1.9"/>'),
    cameras: sIcon('<path d="M3.5 8h3.2l1.6-2.5h7.4L17.3 8h3.2v11h-17z"/><circle cx="12" cy="13.2" r="3.4"/>'),
    recognition: sIcon('<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8"/><path d="M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8"/><path d="M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16"/><path d="M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><path d="M9 10v.1"/><path d="M15 10v.1"/><path d="M9 14.5c.8.9 1.8 1.3 3 1.3s2.200-.4 3-1.300"/>'),
    privacy: sIcon('<path d="M12 3 5 5.8v5.7c0 4.300 2.900 7.500 7 9 4.100-1.500 7-4.700 7-9V5.800z"/><path d="m9.200 12 2 2 3.600-3.800"/>'),
    staff: sIcon('<circle cx="10" cy="7.3" r="3.2"/><path d="M4 19c.4-3.2 2.8-5 6-5 .5 0 1 .05 1.5.15"/><circle cx="17.3" cy="16.6" r="2.3"/><path d="M17.3 13.5v-1.1M17.3 20.7v-1.1M20.4 16.6h-1.1M15.3 16.6h-1.1M19.5 14.4l-.8.8M16 18l-.8.8M19.5 18.8l-.8-.8M16 15.2l-.8-.8"/>'),
    sms: sIcon('<path d="M4 5h16v11.5H9.500L5 20v-3.500H4z"/><path d="M8 9.500h8"/><path d="M8 12.700h5"/>'),
    printer: sIcon('<path d="M7 8.500V4h10v4.500"/><path d="M4 8.500h16v8h-3"/><path d="M7 16.500H4"/><path d="M7 13.500h10V20H7z"/>'),
    backup: sIcon('<path d="M7 18.500a4.300 4.300 0 0 1-.6-8.500 5.800 5.800 0 0 1 11.200 1.300 3.700 3.700 0 0 1-.4 7.200"/><path d="M12 19.500v-7"/><path d="m9 15 3-3 3 3"/>'),
    activity: sIcon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5.300l3.300 2"/>'),
    reorder: sIcon('<path d="M5 6h14"/><path d="M5 12h9"/><path d="M5 18h6"/><path d="M17 13v7"/><path d="m14 17 3 3 3-3"/>'),
    remind: sIcon('<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/><path d="M19.5 4.5 21 3M4.5 4.5 3 3"/>'), // b093
    summary: sIcon('<path d="M18 15.500A7 7 0 0 1 8.500 6a7 7 0 1 0 9.500 9.500z"/><path d="M15 4.500v2M14 5.500h2"/>'),
    background: sIcon('<path d="M12 4v8"/><path d="M7.2 6.800a7 7 0 1 0 9.600 0"/>'),
    recordings: sIcon('<path d="M3.500 7h11v10h-11z"/><path d="m14.500 10.500 6-3v9l-6-3"/>'),
  };
  async function renderSettings() {
    const tabs = settingsTabs();
    if (NATIVE) await refreshBio();
    const bioPage = S.settingsTab === 'fingerprint' && S.bio && S.bio.supported;
    if (S.settingsTab === 'recognition') { S.settingsTab = 'cameras'; S.camFaceJump = true; } // (one page now)
    if (!bioPage && !tabs.find((x) => x[0] === S.settingsTab)) S.settingsTab = 'about';
    const label = Object.fromEntries(tabs.map(([k, l]) => [k, l]));
    const attn = attnRows();
    // a red dot always says why, in one line under the row's name
    // every row says in one line what it is for; a red dot says why it wants attention instead
    const camN = ((S.app.local && S.app.local.cameras) || []).filter((c) => c.enabled).length;
 const subOf = (k) => k === 'voicenotes' ? (VN.info.unheard > 0 ? t('vn_card', { n: locDigits(String(VN.info.unheard)) }) : t('sub_voicenotes')) : k === 'cameras' ? (camN ? t('sub_cameras_on', { n: digits(camN) }) : t('sub_cameras_none')) : (I18N.dict.en['sub_' + k] ? t('sub_' + k) : '');
    const why = (k) => (attn.includes(k) ? `<small class="row-why">${k === 'cameras' ? subOf(k) : t({ shop: 'dot_shop', backup: 'dot_backup', background: 'dot_background' }[k] || 'dot_other')}</small>`
      : subOf(k) ? `<small class="row-sub">${esc(subOf(k))}</small>` : '');
    const btn = (k) => `<button data-st="${k}" class="${k === S.settingsTab ? 'on' : ''}"><span class="si">${SET_ICON[k] || SET_ICON.about}</span><span class="sl">${t(label[k])}${why(k)}</span>${k === 'reorder' && S.reorderN > 0 ? `<i class="row-count">${digits(S.reorderN)}</i>` : attn.includes(k) ? `<i class="row-dot" aria-label="${t('needs_attention')}"></i>` : ''}</button>`;
    // b080: every row sits in a group by what it is for (no long "আরও সেটিং" list at the end)
    const GROUPS = [['set_grp_shop', ['shop', 'voicenotes', 'products', 'suppliers', 'reorder']], ['set_grp_records', ['history', 'remind', 'khrules', 'summary', 'sms']],
      ['set_grp_people', ['staff', 'activity', 'account']], ['set_grp_devices', ['cameras', 'recordings', 'background', 'printer']],
      ['set_grp_data', ['backup', 'privacy']], ['set_grp_app', ['look', 'see', 'help', 'about']]];
    const grouped = new Set(GROUPS.flatMap(([, ks]) => ks));
    const navHtml = GROUPS.map(([gl, ks]) => { const present = ks.filter((k) => label[k]); return present.length ? `<div class="snav-h">${t(gl)}</div>${present.map(btn).join('')}` : ''; }).join('')
      + tabs.filter(([k]) => !grouped.has(k)).map(([k]) => btn(k)).join('');
    // for two weeks after this update: where the customer list went
    let movedAt = 0; try { movedAt = +localStorage.getItem('fl.custMovedAt') || 0; if (!movedAt) { movedAt = Date.now(); localStorage.setItem('fl.custMovedAt', String(movedAt)); } } catch (e) { movedAt = Date.now(); }
    let movedHid = false; try { movedHid = localStorage.getItem('fl.custMovedHide') === '1'; } catch (e) { /* */ }
    const strip = PHONE && !movedHid && Date.now() - movedAt < 14 * DAY ? `<div class="moved-strip" id="movedStrip" role="note">${li('<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.600v.1"/>', 16)}<span>${t('cust_moved')}</span><button type="button" class="ms-x" id="movedX" aria-label="${t('notice_dismiss')}">${li('<path d="M6 6l12 12M18 6 6 18"/>', 14)}</button></div>` : '';
    $('#v-settings').innerHTML = `<div class="settings ${S.settingsOpen ? 'open' : ''}"><nav class="panel snav">${navHtml}${strip}</nav><section class="panel sbody" id="sbody"></section></div>`;
    const mx = $('#movedX'); if (mx) mx.onclick = (e) => { e.stopPropagation(); try { localStorage.setItem('fl.custMovedHide', '1'); } catch (er) { /* */ } const ms = $('#movedStrip'); if (ms) ms.remove(); };
    $$('[data-st]').forEach((b) => (b.onclick = () => { if (attnRows().includes(b.dataset.st)) { attnOpened(b.dataset.st); renderBanners(); } if (b.dataset.st === 'customers') { S.custOpen = false; setTab(PHONE ? 'khata' : 'customers'); return; } if (b.dataset.st === 'help') { openHelp(); return; } if (b.dataset.st === 'history') { openHistory({ range: 'today' }); return; } if (b.dataset.st === 'voicenotes') { openNotes(); return; } S.settingsTab = b.dataset.st; S.settingsOpen = true; renderSettings(); backGuard(); }));
    const body = $('#sbody');
    // phones: an open sub-page names itself in the header, with a back arrow to the More list
    const subTitle = label[S.settingsTab] ? t(label[S.settingsTab]) : t('set_' + S.settingsTab);
    if (S.tab === 'settings') setCrumb(PHONE && S.settingsOpen ? subTitle : t('nav_more'), PHONE && S.settingsOpen ? () => { S.settingsOpen = false; renderSettings(); } : null);
    if (PHONE) {
      const bar = document.createElement('button');
      bar.className = 'backbtn sback';
      bar.innerHTML = `${ICON.back}<span>${t('nav_settings')}</span>`;
      bar.onclick = () => { S.settingsOpen = false; renderSettings(); };
      body.before(bar);
    }
    const fn = { remind: setRemind, khrules: setKhRules, see: setSee, look: setLook, reorder: setReorder, summary: setSummary, account: setAccount, about: setAbout, shop: setShop, products: setProducts, suppliers: setSuppliers, cameras: setCamFace, background: setBackground, recordings: setRecordings, recognition: setRecognition, privacy: setPrivacy, fingerprint: setFingerprint, staff: setStaff, sms: setSms, printer: setPrinter, backup: setBackup, activity: setActivity }[S.settingsTab];
    try { await fn(body); } catch (e) { body.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
  }
  // ---------- b101: আরও → খাতার নিয়ম (also the khata list's ⋮) ----------
  async function setKhRules(body) {
    const mine = can('settings.manage');
    const draw = async () => {
      const cfg = khCfg();
      let free = 1; try { free = (await fl.call('svc.freePage', { from: 1 })).pageNo; } catch (e) { /* */ }
      const none = kpNamed().filter((c) => !c.page_no).length;
      const sample = kpNamed().slice().sort((a, b) => (b.due || 0) - (a.due || 0)).slice(0, 4);
      const sw = (id, on, ic, title, sub) => `<label class="ks-row"><span class="ks-ic">${li(ic, 20)}</span><span class="ks-t"><b>${title}</b><small>${sub}</small></span><input type="checkbox" role="switch" class="sw" id="${id}" ${on ? 'checked' : ''} ${mine ? '' : 'disabled'}></label>`;
      body.innerHTML = `<h2>${t('ks_title')}</h2>
        <div class="ks-card">${sw('ksShow', cfg.showPages, KP_TAG_IC, t('ks_show'), t('ks_show_sub'))}${sw('ksAuto', cfg.autoPage, KP_BOOK, t('ks_auto'), t('ks_auto_sub', { n: digits(free) }))}</div>
        ${mine ? '' : `<p class="muted">${t('rm_owner_only')}</p>`}
        ${sample.length ? `<div class="ks-ph">${t(cfg.showPages ? 'ks_prev_on' : 'ks_prev_off')}</div><div class="ks-prev kp-list" aria-hidden="true">${sample.map((c) => kpRowHtml(c, c.last_paid || 0)).join('')}</div>` : ''}
        ${none && can('customer.edit') ? `<button type="button" class="outline big ks-give" id="ksGive">${li(KP_BOOK, 18)}<span>${t('ks_give_all')} (${digits(none)})</span></button>` : ''}`;
      const save = async (k, v) => { try { await call('svc.saveSettings', { key: 'khata', value: { [k]: String(v) } }, { quiet: true }); await reloadSettings(); } catch (e) { toast(e.message, 'bad'); } draw(); };
      $('#ksShow', body).onchange = (e) => save('showPages', e.target.checked);
      $('#ksAuto', body).onchange = (e) => save('autoPage', e.target.checked);
      const g = $('#ksGive', body); if (g) g.onclick = async () => { await giveAllPages(); };
    };
    S.ksRedraw = () => { if (S.tab === 'settings' && S.settingsTab === 'khrules' && $('#sbody')) draw(); };
    await draw();
  }
  // ---------- More > দেখতে সুবিধা: text size (with a live preview) and the sound after a save ----------
  function setSee(body) {
    const L = S.app.local, ts = L.textSize || 'm';
    const lseg = (id, cur, opts) => `<div class="lseg" id="${id}" role="radiogroup">${opts.map(([v, label, cls]) => `<button type="button" role="radio" data-v="${v}" aria-checked="${v === cur}" class="${v === cur ? 'on' : ''} ${cls || ''}">${label}</button>`).join('')}</div>`;
    body.innerHTML = `<h2>${t('set_see')}</h2>
      <div class="look-sec"><b>${t('see_size')}</b>${lseg('seeSize', ts, [['s', `<span class="ts-a s">অ</span>${t('size_s')}`], ['m', `<span class="ts-a m">অ</span>${t('size_m')}`], ['l', `<span class="ts-a l">অ</span>${t('size_l')}`]])}
        <div class="see-prev" aria-hidden="true"><div class="sp-row"><b>${t('todays_sales')}</b><b class="sp-big">${fmt(1234500)}</b></div><div class="sp-row"><span>রহিমা বেগম</span><span class="plus">${fmt(46500)} ${t('baki')}</span></div><button type="button" class="primary" tabindex="-1">${t('receive_baki')}</button></div></div>
      <div class="look-sec"><label class="check big-check"><input type="checkbox" id="seeSound" ${L.saveSound !== false ? 'checked' : ''}> <span><b>${t('see_sound')}</b><small class="muted">${t('see_sound_sub')}</small></span></label>
        <button type="button" id="seeTry" class="outline">${t('see_try')}</button></div>
      ${VN.info.allowed ? `<div class="look-sec vnfab-set"><label class="vnfs-row"><span class="vnfs-t"><b>${t('vn_fab_set')}</b><small class="muted">${t('vn_fab_set_sub')}</small></span><input type="checkbox" role="switch" class="sw" id="seeVnFab" ${L.vnFab !== false ? 'checked' : ''}></label></div><p class="vnfs-note">${t('vn_fab_off_note')}</p>` : ''}`;
    $$('#seeSize [data-v]', body).forEach((b) => (b.onclick = async () => { S.app.local = await fl.call('local.set', { textSize: b.dataset.v }); applyTheme(); setSee(body); }));
    $('#seeSound', body).onchange = async (e) => { S.app.local = await fl.call('local.set', { saveSound: e.target.checked }); };
    { const vf = $('#seeVnFab', body); if (vf) vf.onchange = async (e) => { S.app.local = await fl.call('local.set', { vnFab: e.target.checked }); VN.hidden = false; VN.tabTop = null; vnTabTipGone(); $$('.vn-hidebar').forEach((b) => b.remove()); vnFab(); }; } // b083
    $('#seeTry', body).onclick = () => { const was = S.app.local.saveSound; S.app.local.saveSound = true; saveFeedback(); S.app.local.saveSound = was; };
  }

  // ---------- More > Language & look: language, day / night / like the phone, phone-number digits ----------
  function setLook(body) {
    const L = S.app.local, theme = L.theme || 'auto';
    const seg = (id, cur, opts) => `<div class="lseg" id="${id}" role="radiogroup">${opts.map(([v, label, ic]) => `<button type="button" role="radio" data-v="${v}" aria-checked="${v === cur}" class="${v === cur ? 'on' : ''}">${ic || ''}<span>${label}</span></button>`).join('')}</div>`;
    const I = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    body.innerHTML = `<h2>${t('set_look')}</h2>
      <div class="look-sec"><b>${t('lang')}</b>${seg('lookLang', L.lang, [['bn', 'বাংলা'], ['en', 'English']])}</div>
      <div class="look-sec"><b>${t('theme')}</b>${seg('lookTheme', theme, [['light', t('theme_light'), I('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>')],
        ['dark', t('theme_dark'), I('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>')], ['auto', t('theme_auto'), I('<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18.5h2"/>')]])}
        <small class="muted">${t('theme_hint')}</small></div>
      ${L.lang === 'bn' ? `<div class="look-sec"><b>${t('phone_digits')}</b>${seg('lookDigits', L.phoneDigits === 'en' ? 'en' : 'auto', [['auto', '০১৭১১-২২৩৩৪৪'], ['en', '01711-223344']])}<small class="muted">${t('phone_digits_hint')}</small></div>` : ''}`;
    const wire = (id, fn) => $$(`#${id} [data-v]`, body).forEach((b) => (b.onclick = () => fn(b.dataset.v)));
    wire('lookLang', async (v) => { if (v !== L.lang) await fl.call('local.set', { lang: v, langChosen: true }); });
    wire('lookTheme', async (v) => { S.app.local = await fl.call('local.set', { theme: v }); applyTheme(); setLook(body); });
    wire('lookDigits', async (v) => { S.app.local = await fl.call('local.set', { phoneDigits: v }); setLook(body); });
  }

  // ---------- phone app: keep running in the background ----------
  async function setBackground(body) {
    const bg = { watch: true, notify: 'due', newFaces: true, ...(S.app.local.background || {}) };
    let st = null;
    try { st = await fl.call('device.status'); } catch (e) { /* not the Android app */ }
    const maker = (st && st.maker) || '';
    const makerName = /xiaomi|redmi|poco/.test(maker) ? 'Xiaomi' : /oppo|realme|oneplus/.test(maker) ? 'Oppo / Realme' : /vivo|iqoo/.test(maker) ? 'Vivo' : /samsung/.test(maker) ? 'Samsung'
      : /huawei|honor/.test(maker) ? 'Huawei / Honor' : /tecno|infinix|itel|transsion/.test(maker) ? 'Tecno / Infinix' : '';
    const row = (ok, title, sub, what) => `<div class="bg-row ${ok ? 'ok' : ''}"><span class="bg-ic">${ok ? '✓' : '!'}</span><div class="b"><b>${title}</b><small>${sub}</small></div>
      ${ok ? `<span class="chip clear">${t('bg_ok')}</span>` : `<button type="button" class="primary" data-bgopen="${what}">${t('bg_allow')}</button>`}</div>`;
    body.innerHTML = `<h2>${t('set_background')}</h2>
      <p class="muted" style="margin-top:-6px">${t('bg_intro')}</p>
      <div class="form">
        <label class="check"><input type="checkbox" id="bgWatch" ${bg.watch ? 'checked' : ''}> ${t('bg_watch')}</label>
        <label>${t('bg_notify')}<select id="bgNotify">
          <option value="due" ${bg.notify === 'due' ? 'selected' : ''}>${t('bg_notify_due')}</option>
          <option value="all" ${bg.notify === 'all' ? 'selected' : ''}>${t('bg_notify_all')}</option>
          <option value="off" ${bg.notify === 'off' ? 'selected' : ''}>${t('bg_notify_off')}</option></select></label>
        <label class="check"><input type="checkbox" id="bgNew" ${bg.newFaces ? 'checked' : ''}> ${t('bg_newfaces')}</label>
      </div>
      ${st ? `<h3 class="bg-h">${t('bg_android_h')} ${st.running ? `<span class="chip clear">${t('bg_running')}</span>` : ''}</h3>
        ${row(st.notifications, t('bg_r_notif'), t('bg_r_notif_s'), 'notifications')}
        ${row(st.battery, t('bg_r_battery'), t('bg_r_battery_s'), 'battery')}
        <div class="bg-row"><span class="bg-ic">${li('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.900 4.900l2.100 2.100M17 17l2.100 2.100M2 12h3M19 12h3M4.900 19.100 7 17M17 7l2.100-2.100"/>', 20)}</span><div class="b"><b>${t('bg_r_maker')}${makerName ? ' · ' + makerName : ''}</b><small>${t('bg_r_maker_s')}</small></div><button type="button" data-bgopen="autostart">${t('bg_open')}</button></div>
        <p class="muted" style="margin-top:10px"><small>${t('bg_note')}</small></p>` : ''}`;
    const save = async () => {
      await saveLocal({ background: { watch: $('#bgWatch').checked, notify: $('#bgNotify').value, newFaces: $('#bgNew').checked } });
      if (vision && vision.ready && keepWatching()) vision.start();
    };
    $('#bgWatch').onchange = save; $('#bgNotify').onchange = save; $('#bgNew').onchange = save;
    $$('[data-bgopen]', body).forEach((b) => (b.onclick = () => { if (b.dataset.bgopen === 'battery') toast(t('rm_batt_hint')); fl.call('device.openSettings', { what: b.dataset.bgopen }).catch(() => {}); }));
  }
  // coming back from Android's settings: show the new state
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.tab === 'settings' && S.settingsTab === 'background') renderSettings(); });

  // quiet: a save the app makes by itself (no "Saved" message the owner did not ask for)
  const saveLocal = async (patch, quiet) => { const t0 = performance.now(); S.app.local = await call('local.set', patch); if (window.__flTraceAdd) window.__flTraceAdd('saveLocal:' + Object.keys(patch).join(','), t0); if (!quiet) toast(t('saved')); };

  // FaceLedger Online: the owner logs this device out of the shop account
  function logoutAccountDialog() {
    const a = S.app;
    openDialog({
      html: `<h2>${t('acc_logout')}</h2><p>${t('acc_logout_body', { n: `<b>${fmtPhone((a.account || {}).phone)}</b>` })}</p>${foot(t('acc_logout'))}`,
      async onSubmit() { try { await call('account.logout', {}, { quiet: true }); } catch (err) { throw new Error(authMsg(err)); } S.auth = null; S.accProfile = null; await refreshState(); },
    });
  }
  // FaceLedger Online: edit the account details the server keeps (shop name, owner name, address, extra contact)
  function editProfileDialog() {
    const acc = S.app.account || {}, shopName = (S.app.shop || {}).name || '';
    openDialog({
      html: `<h2>${t('acc_edit')}</h2>
        <label>${t('ob_shop')}<input name="shopName" maxlength="120" autocomplete="organization" value="${esc(shopName)}"></label>
        <label>${t('ob_owner')}<input name="ownerName" maxlength="80" autocomplete="name" value="${esc(acc.ownerName || '')}"></label>
        <label>${t('acc_extra')}<input name="extraPhone" type="tel" inputmode="tel" maxlength="20" autocomplete="off" placeholder="${esc(t('acc_extra_ph'))}" value="${esc(acc.extraPhone || '')}"></label>
        <label>${t('acc_address')}<textarea name="address" maxlength="200" rows="3" placeholder="${esc(t('acc_address_ph'))}">${esc(acc.address || '')}</textarea></label>
        ${foot(t('acc_save'))}`,
      async onSubmit(f) {
        const er = (m) => { throw new Error(m); };
        $('.err', f).textContent = '';
        if (!f.shopName.value.trim()) er(t('ob_need_shop'));
        if (!f.ownerName.value.trim()) er(t('ob_need_owner'));
        let pr;
        try {
          pr = await call('account.saveProfile', { shopName: f.shopName.value, ownerName: f.ownerName.value, address: f.address.value, extraPhone: f.extraPhone.value }, { quiet: true });
        } catch (err) {
          if (err.code === 'not_supported' || err.status === 404) er(t('acc_save_unsupported'));
          if (!err.status) er(t('acc_save_offline'));
          er(authMsg(err));
        }
        S.accProfile = pr; S.accProfileAt = Date.now();
        toast(t('acc_saved'));
        if (S.tab === 'settings' && S.settingsTab === 'account') renderSettings(); // show the new values (route does not re-render an unchanged view)
      },
    });
  }
  async function setAccount(body) {
    const a = S.app, L = a.licence || {}, acc = a.account || {};
    const owner = !!(a.me && a.me.role === 'owner');
    const date = (ms) => fmtDate(ms, { day: 'numeric', month: 'long', year: 'numeric' });
    const line = (v) => (v ? esc(v) : '—');
    body.innerHTML = `<h2>${t('set_account')}</h2>
      <div class="kv">
        <div>${t('ob_shop')}</div><div><b>${line((a.shop || {}).name)}</b>${(a.shop || {}).code ? ' · ' + esc(a.shop.code) : ''}</div>
        <div>${t('ob_owner')}</div><div>${line(acc.ownerName)}</div>
        <div>${t('about_account')}</div><div>${line(fmtPhone(acc.phone))}</div>
        <div>${t('acc_extra')}</div><div>${acc.extraPhone ? `<a href="tel:${esc(acc.extraPhone)}">${esc(acc.extraPhone)}</a>` : '—'}</div>
        <div>${t('acc_address')}</div><div>${acc.address ? esc(acc.address) : '—'}</div>
      </div>
      ${L.daysLeft != null ? `<p class="acc-sub">${t('sub_pill', { n: digits(L.daysLeft) })}</p>` : ''}
      <p class="muted"><small>${t('acc_login_note', { n: `<a href="tel:${SUPPORT_TEL}"><b>${supportShown()}</b></a>` })}</small></p>
      ${owner ? '' : `<p class="muted">${t('acc_view_only')}</p>`}
      <div class="acc-btns">${owner ? `<button class="primary" id="acEdit">${t('acc_edit')}</button><button id="acPass">${t('cp_title')}</button>` : ''}
        <button id="acStaffOut">${t('logout')}</button><button class="danger" id="acLogout">${t('acc_logout')}</button></div>
      <p class="muted"><small>${t('online_data_note')}</small></p>`;
    if ($('#acEdit')) $('#acEdit').onclick = editProfileDialog;
    if ($('#acPass')) $('#acPass').onclick = changePasswordDialog;
    $('#acLogout').onclick = logoutAccountDialog;
    body.classList.add('acc-page');
    $('#acStaffOut').onclick = () => openDialog({ html: `<h2>${t('logout_q')}</h2>${foot(t('logout'))}`, onSubmit: async () => { await fl.call('auth.logout'); await refreshState(); } });
    // refresh from the server once (picks up a change made on another device or by support), then re-render
    if (owner && (!S.accProfile || Date.now() - (S.accProfileAt || 0) > 30000)) {
      fl.call('account.profile').then((pr) => {
        S.accProfile = pr; S.accProfileAt = Date.now();
        // app.state already carries the stored values (the handler saved them); re-render if still here
        if (S.tab === 'settings' && S.settingsTab === 'account' && !($('#dlg') && $('#dlg').open)) renderSettings();
      }).catch(() => {});
    }
  }

  function setAbout(body) {
    const a = S.app, L = a.licence || {}, s = a.sync || {};
    if (isOnline()) {
      const owner = !!(a.me && a.me.role === 'owner');
      const date = (ms) => fmtDate(ms, { day: 'numeric', month: 'long', year: 'numeric' });
      const checked = s.state === 'syncing' ? t('sync_syncing') : s.lastOk ? t('checkin_ok', { ago: ago(s.lastOk) }) : t('checkin_never');
      body.innerHTML = `<h2>${t('set_about')}</h2><div class="about-lockup">${lockupHtml('ab-lockup')}</div><div class="kv">
        ${L.onePlan ? '' : `<div>${t('about_plan')}</div><div><b>${t('plan_' + (L.tierName || 'basic'))}</b></div>`}
        <div>${t('about_valid')}</div><div><b>${L.validUntil ? date(L.validUntil) : '—'}</b> ${L.daysLeft != null && L.state === 'active' ? '(' + t('lic_days', { n: L.daysLeft }) + ')' : ''}</div>
        <div>${t('about_checkin')}</div><div id="abChecked">${esc(checked)}${s.error && s.state !== 'ok' && s.state !== 'syncing' ? `<br><small class="err">${esc(s.state === 'offline' ? t('checkin_offline') : s.error)}</small>` : ''}</div>
        <div>${t('about_version', { v: '' })}</div><div>${esc(a.version)}</div></div>
        <br><div class="actions"><button class="primary" id="syncNow">${t('sync_now')}</button>${NATIVE ? `<button id="abUpd">${t('check_updates')}</button>` : ''}</div>
        <p class="muted"><small>${t('acc_in_account', { a: t('set_account') })}</small></p>
        <div class="grid2"><label>${t('lang')}<select id="langSel"><option value="bn">বাংলা</option><option value="en">English</option></select></label>
        <label>${t('theme')}<select id="themeSel"><option value="light">${t('theme_light')}</option><option value="dark">${t('theme_dark')}</option><option value="auto">${t('theme_auto')}</option></select></label></div>`;
      $('#syncNow').onclick = async (e) => {
        e.target.disabled = true;
        const st = await fl.call('sync.now').catch(() => null);
        S.app = await fl.call('app.state');
        if (S.screen !== 'main' || !S.app.activated) { route(); return; } // the device was removed: back to the login screen
        toast(st && st.state === 'ok' ? t('checkin_done') : t('checkin_offline'), st && st.state === 'ok' ? undefined : 'bad');
        renderSyncPill(); renderBanners(); renderSettings();
      };
      if ($('#abUpd')) $('#abUpd').onclick = () => maybeCheckUpdate(true);
      $('#langSel').value = a.local.lang;
      $('#langSel').onchange = async (e) => { await fl.call('local.set', { lang: e.target.value }); };
      $('#themeSel').value = a.local.theme || 'auto';
      $('#themeSel').onchange = async (e) => { S.app.local = await fl.call('local.set', { theme: e.target.value }); applyTheme(); };
      return;
    }
    if (OFFLINE) {
      const L = a.licence || {};
      body.innerHTML = `<h2>${t('set_about')}</h2><div class="about-lockup">${lockupHtml('ab-lockup')}</div>${keyBox('ab')}<br><div class="kv">
        <div>${t('key_valid_until')}</div><div><b>${L.validUntil ? fmtDate(L.validUntil, { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}</b> ${L.daysLeft != null && L.state === 'active' ? '(' + t('lic_days', { n: L.daysLeft }) + ')' : ''}</div>
        ${L.tierName ? `<div>${t('about_plan')}</div><div><b>${t('plan_' + L.tierName)}</b>${L.trial ? ' · ' + t('trial') : ''}</div>` : ''}
        ${a.seller ? `<div>${t('seller_contact')}</div><div>${esc(a.seller.name || '')} ${esc(a.seller.phone || '')}</div>` : ''}
        <div>${t('about_version', { v: '' })}</div><div>${esc(a.version)}</div></div>
        <br><div class="actions"><button class="primary" id="abKey">${t('renew_key')}</button>${NATIVE ? `<button id="abUpd">${t('check_updates')}</button>` : ''}</div><p class="muted"><small>${t('licence_moved')}</small></p>
        <div class="grid2"><label>${t('lang')}<select id="langSel"><option value="bn">বাংলা</option><option value="en">English</option></select></label>
        <label>${t('theme')}<select id="themeSel"><option value="light">${t('theme_light')}</option><option value="dark">${t('theme_dark')}</option><option value="auto">${t('theme_auto')}</option></select></label></div>`;
      wireCopy('ab');
      $('#abKey').onclick = keyDialog;
      if ($('#abUpd')) $('#abUpd').onclick = () => maybeCheckUpdate(true);
      $('#langSel').value = a.local.lang;
      $('#langSel').onchange = async (e) => { await fl.call('local.set', { lang: e.target.value }); };
      $('#themeSel').value = a.local.theme || 'auto';
      $('#themeSel').onchange = async (e) => { S.app.local = await fl.call('local.set', { theme: e.target.value }); applyTheme(); };
      return;
    }
    body.innerHTML = `<h2>${t('set_about')}</h2><div class="about-lockup">${lockupHtml('ab-lockup')}</div><div class="kv">
      <div>${t('about_shop')}</div><div><b>${esc((a.shop || {}).name || '')}</b> · ${esc((a.shop || {}).code || '')}</div>
      <div>${t('about_valid')}</div><div>${L.validUntil ? fmtDate(L.validUntil, { day: 'numeric', month: 'long', year: 'numeric' }) : '—'} ${L.daysLeft != null ? '(' + t('lic_days', { n: L.daysLeft }) + ')' : ''}</div>
      ${OFFLINE && L.tierName ? `<div>${t('about_plan')}</div><div><b>${t('plan_' + L.tierName)}</b>${L.trial ? ' · ' + t('trial') : ''}</div>` : ''}
      <div>${t('sync_now')}</div><div>${$('#syncPill') ? esc($('#syncPill').textContent) : ''} ${s.error ? `<br><small class="err">${esc(s.error)}</small>` : ''}</div>
      <div>${t('pending')}</div><div>${fmtNum(s.pending || 0)}</div>
      ${a.smsUsage ? `<div>SMS</div><div>${t('sms_usage', { used: a.smsUsage.used, quota: a.smsUsage.quota })}</div>` : ''}
      <div>${t('about_version', { v: '' })}</div><div>${esc(a.version)}</div>
      </div><br><div class="actions"><button class="primary" id="syncNow">${t('sync_now')}</button>${WEB ? '<button id="installApp" class="hidden">' + t('install_app') + '</button>' : `<button id="openLogs">${t('open_logs')}</button>`}</div>
      <br><div class="grid2"><label>${t('lang')}<select id="langSel"><option value="bn">বাংলা</option><option value="en">English</option></select></label>
      <label>${t('theme')}<select id="themeSel"><option value="light">${t('theme_light')}</option><option value="dark">${t('theme_dark')}</option><option value="auto">${t('theme_auto')}</option></select></label></div>`;
    $('#langSel').value = a.local.lang;
    $('#langSel').onchange = async (e) => { await fl.call('local.set', { lang: e.target.value }); };
    $('#themeSel').value = a.local.theme || 'auto';
    $('#themeSel').onchange = async (e) => { S.app.local = await fl.call('local.set', { theme: e.target.value }); applyTheme(); };
    $('#syncNow').onclick = async () => { await call('sync.now'); S.app = await fl.call('app.state'); renderSettings(); };
    const ol = $('#openLogs'); if (ol) ol.onclick = () => fl.call('app.openLogs');
    const ia = $('#installApp');
    if (ia) fl.call('app.canInstall').then((ok) => { ia.classList.toggle('hidden', !ok); ia.onclick = () => fl.call('app.install').then(() => renderSettings()); });
  }

  // ---------- baki limit: per customer, shop default ----------
  function limitDialog(c) {
    const own = Number(c.credit_limit) || 0;
    openDialog({
      html: `<h2>${t('baki_limit')}</h2><div class="muted">${esc(c.name)}</div>
        <label>${t('baki_limit')}<input name="lim" inputmode="decimal" value="${own ? esc(M.toInputString(own)) : ''}" placeholder="${t('no_limit')}" autocomplete="off"></label>
        <small class="muted">${shopLimit() > 0 ? t('limit_hint_default', { a: fmt(shopLimit()) }) : t('limit_hint')}</small>${foot()}`,
      async onSubmit(f) {
        const v = f.lim.value.trim() ? M.toPaisa(f.lim.value) : 0;
        if (Number.isNaN(v) || v < 0) fail(t('bad_number'));
        await call('svc.updateCustomer', { id: c.id, creditLimit: v }, { quiet: true });
        toast(t('saved')); await reloadCustomers(); showCustomer(c.id, false, false);
      },
    });
  }
  function setShop(body) {
    const s0 = S.settings.shop, cr = S.settings.credit || {};
    const dl = Number(cr.defaultLimit) || 0, hb = cr.helperBlock === true || cr.helperBlock === 'true';
    body.innerHTML = `<h2>${t('set_shop')}</h2><form class="form" id="shopForm">
      <label>${t('shop_name')}<input name="name" value="${esc(s0.name)}"></label><label>${t('address')}<input name="address" value="${esc(s0.address)}"></label>
      <label>${t('phone')}<input name="phone" value="${esc(s0.phone)}"></label><label>${t('receipt_footer')}<input name="receiptFooter" value="${esc(s0.receiptFooter)}"></label>
      <div class="cam-cfg"><b>${t('baki_limit')}</b>
      <label>${t('shop_default_limit')}<input name="lim" inputmode="decimal" value="${dl ? esc(M.toInputString(dl)) : ''}" placeholder="${t('no_limit')}" autocomplete="off"></label>
      <small class="muted">${t('shop_limit_hint')}</small>
      <label class="check"><input type="checkbox" name="hb" ${hb ? 'checked' : ''}> ${t('helper_block')}</label></div>
      <div class="shop-save"><button class="primary" type="submit">${t('save')}</button></div></form>`;
    $('#shopForm').onsubmit = async (e) => {
      e.preventDefault(); const f = e.target; const v = f.lim.value.trim() ? M.toPaisa(f.lim.value) : 0;
      if (Number.isNaN(v) || v < 0) { toast(t('bad_number'), 'bad'); return; }
      await call('svc.saveSettings', { key: 'shop', value: { name: f.name.value, address: f.address.value, phone: f.phone.value, receiptFooter: f.receiptFooter.value } });
      S.settings = await call('svc.saveSettings', { key: 'credit', value: { defaultLimit: String(v), helperBlock: f.hb.checked ? 'true' : 'false' } });
      toast(t('saved'));
    };
  }


  // ---------- share khata as a picture (WhatsApp) ----------
  /**
   * A clean phone-width PNG: navy header with the shop's name and phone, "Khata of: …", the period, each
   * entry (date, short item list or "Paid (bKash)", +৳ red / −৳ green) and a big "Total due" in red.
   * Long khatas show the last 15 entries and "and N more". Drawn on the phone; nothing is uploaded.
   */
  async function khataImage(st, c) {
    try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) { /* fine */ }
    const shop = S.settings.shop || {};
    const W = 1080, P = 56, ROW = 92, all = st.rows.filter((e) => e.type !== 'void');
    const rows = all.slice(-15), more = all.length - rows.length;
    const opening = Number(st.opening) || 0;
    const H = 360 + 90 + (more ? 64 : 0) + (opening ? ROW : 0) + rows.length * ROW + 250;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d');
    const F = (w, sz) => `${w} ${sz}px Inter, "Noto Sans Bengali", system-ui, sans-serif`;
    const cut = (s0, max) => { let s1 = String(s0 || ''); if (x.measureText(s1).width <= max) return s1; while (s1 && x.measureText(s1 + '…').width > max) s1 = s1.slice(0, -1); return s1 + '…'; };
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
    // header
    x.fillStyle = '#1E3A5F'; x.fillRect(0, 0, W, 230);
    x.fillStyle = '#F5A524'; x.fillRect(0, 226, W, 8);
    x.fillStyle = '#ffffff'; x.font = F(700, 58); x.fillText(cut(shop.name || (S.app.shop && S.app.shop.name) || 'FaceLedger', W - 2 * P), P, 112);
    x.font = F(500, 36); x.fillStyle = 'rgba(255,255,255,.82)'; if (shop.phone) x.fillText(String(shop.phone), P, 172);
    let y = 310;
    x.fillStyle = '#1E3A5F'; x.font = F(700, 44); x.fillText(cut(t('khata_of', { name: c.name }), W - 2 * P), P, y);
    y += 56; x.fillStyle = '#6b7280'; x.font = F(500, 32);
    x.fillText(st.label, P, y);
    y += 46; x.strokeStyle = '#e5e7eb'; x.lineWidth = 2; x.beginPath(); x.moveTo(P, y); x.lineTo(W - P, y); x.stroke();
    if (opening) { // what was owed before this period
      y += ROW; x.fillStyle = '#374151'; x.font = F(600, 34); x.fillText(t('opening'), P, y - 26);
      x.textAlign = 'right'; x.fillStyle = opening > 0 ? '#C62828' : '#1B7F3B'; x.font = F(700, 36); x.fillText(fmt(Math.abs(opening)), W - P, y - 26); x.textAlign = 'left';
      x.strokeStyle = '#f1f2f4'; x.beginPath(); x.moveTo(P, y + 8); x.lineTo(W - P, y + 8); x.stroke();
    }
    if (more) { y += 52; x.fillStyle = '#9ca3af'; x.font = F(500, 30); x.fillText(t('and_n_more', { n: digits(more) }), P, y); y += 12; }
    for (const e of rows) {
      y += ROW;
      const d = dueDeltaUI(e);
      const what = e.type === 'sale' ? (e.items || []).map((i) => i.name).slice(0, 3).join(', ') + ((e.items || []).length > 3 ? '…' : '') + (e.paid > 0 ? ` · ${t('paid_word')} ${fmt(e.paid)}` : '')
        : e.type === 'payment' ? `${t('paid_word')} (${methodName(e.method)})` : e.type === 'return' ? t('tx_return') : t('tx_adjust');
      x.fillStyle = '#6b7280'; x.font = F(500, 30); x.fillText(fmtDate(e.created_at, { day: 'numeric', month: 'short' }), P, y - 26);
      x.fillStyle = '#111827'; x.font = F(500, 34); x.fillText(cut(what, W - 2 * P - 260), P + 170, y - 26);
      x.textAlign = 'right'; x.font = F(700, 36); x.fillStyle = d > 0 ? '#C62828' : d < 0 ? '#1B7F3B' : '#6b7280';
      x.fillText((d > 0 ? '+' : d < 0 ? '−' : '') + fmt(Math.abs(d)), W - P, y - 26); x.textAlign = 'left';
      x.strokeStyle = '#f1f2f4'; x.beginPath(); x.moveTo(P, y + 8); x.lineTo(W - P, y + 8); x.stroke();
    }
    if (!rows.length) { y += ROW; x.fillStyle = '#9ca3af'; x.font = F(500, 32); x.fillText(t('no_tx'), P, y - 26); }
    y += 70;
    x.fillStyle = '#FDECEA'; x.fillRect(P - 16, y, W - 2 * P + 32, 136);
    x.fillStyle = '#7f1d1d'; x.font = F(600, 36); x.fillText(t('total_due_word'), P + 8, y + 82);
    x.textAlign = 'right'; x.fillStyle = st.due > 0 ? '#C62828' : '#1B7F3B'; x.font = F(800, 64); x.fillText(fmt(Math.max(0, st.due)), W - P - 8, y + 90); x.textAlign = 'left';
    x.fillStyle = '#9ca3af'; x.font = F(500, 26); x.fillText('FaceLedger', P, H - 28);
    return new Promise((res) => cv.toBlob((b) => res(b), 'image/png'));
  }
  async function shareKhataDialog(c, preset = 'month') {
    const now = new Date();
    const ranges = {
      month: () => [new Date(now.getFullYear(), now.getMonth(), 1).getTime(), Date.now() + 60000],
      '3m': () => [new Date(now.getFullYear(), now.getMonth() - 2, 1).getTime(), Date.now() + 60000],
      all: () => [0, Date.now() + 60000],
    };
    let blob = null, url = null;
    openDialog({
      wide: true,
      html: `<h2>${t('share_khata')}</h2><div class="muted">${esc(c.name)}</div>
        <div class="seg sk-seg" role="tablist">${['month', '3m', 'all', 'custom'].map((k) => `<button type="button" data-r="${k}" class="${k === preset ? 'on' : ''}">${t('sk_' + k)}</button>`).join('')}</div>
        <div class="grid2 sk-custom hidden"><label>${t('from')}<input type="date" name="from"></label><label>${t('to')}<input type="date" name="to" value="${toDateInput(Date.now())}"></label></div>
        <div class="sk-prev" id="skPrev"><div class="muted">${t('loading')}…</div></div>
        <button type="button" class="wa-btn big" id="skWa">${waLogo()}<span>${t('share_on_wa')}</span></button>
        <button type="button" class="outline big" id="skOther">${t('share_another')}</button>
        <div class="dlg-foot"><span></span><button type="button" data-close>${t('close')}</button></div>`,
      onOpen(f) {
        let range = preset;
        const load = async () => {
          let a, b;
          if (range === 'custom') { if (!f.from.value) { $('#skPrev').innerHTML = `<div class="muted">${t('sk_pick_dates')}</div>`; return; } a = new Date(f.from.value + 'T00:00:00').getTime(); b = new Date((f.to.value || toDateInput(Date.now())) + 'T00:00:00').getTime() + DAY_MS; }
          else [a, b] = ranges[range]();
          let st;
          try { st = await call('svc.customerStatement', { id: c.id, from: a, to: b }, { quiet: true }); } catch (e) { $('#skPrev').innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
          const first = st.rows.length ? st.rows[0].created_at : a;
          st.label = range === 'all' ? `${fmtDate(first || Date.now(), { day: 'numeric', month: 'short', year: 'numeric' })} – ${fmtDate(Date.now(), { day: 'numeric', month: 'short', year: 'numeric' })}` : `${fmtDate(Math.max(a, 1), { day: 'numeric', month: 'short', year: 'numeric' })} – ${fmtDate(Math.min(b - 1, Date.now()), { day: 'numeric', month: 'short', year: 'numeric' })}`;
          st.due = st.closing;
          blob = await khataImage(st, c);
          if (url) URL.revokeObjectURL(url);
          url = URL.createObjectURL(blob);
          $('#skPrev').innerHTML = `<img src="${url}" alt="${esc(t('share_khata'))}">`;
          window.__flKhataImg = { rows: st.rows.length, due: st.due, label: st.label, size: blob.size }; // (tests)
        };
        $$('.sk-seg [data-r]', f).forEach((b) => (b.onclick = () => { range = b.dataset.r; $$('.sk-seg [data-r]', f).forEach((x) => x.classList.toggle('on', x === b)); f.querySelector('.sk-custom').classList.toggle('hidden', range !== 'custom'); load(); }));
        f.from.onchange = load; f.to.onchange = load;
        const name = () => `khata-${String(c.name || 'customer').replace(/[^\wঀ-৿-]+/g, '-').slice(0, 30)}.png`;
        $('#skWa').onclick = async () => { if (!blob) return; await shareImage(blob, name(), c.phone, true); };
        $('#skOther').onclick = async () => { if (!blob) return; await shareImage(blob, name(), '', false); };
        load();
      },
      onClose() { if (url) URL.revokeObjectURL(url); },
    });
  }
  /** Phone app: Android's share intent straight to WhatsApp (to that number when it has one), else the share sheet. */
  async function shareImage(blob, name, phone, whatsapp, text) { // (text, b093: the মনে করান message with the picture)
    const b64 = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.readAsDataURL(blob); });
    if (window.__flShareImage) { window.__flShareImage({ name, phone, whatsapp: !!whatsapp, text: text || '', size: blob.size }); return; } // (tests)
    if (NATIVE) {
      try { await fl.call('device.shareImage', { base64: b64, name, phone: whatsapp ? (FLPhone.normalizeBD(phone) || '') : '', whatsapp: !!whatsapp, text: text || '' }); return; } catch (e) { /* fall back below */ }
    }
    const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share(text ? { files: [file], text } : { files: [file] }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    downloadBlob(blob, name); toast(t('image_saved'));
  }

  // ---------- night summary notification (phone) ----------
  async function setSummary(body) {
    const cur = { on: true, time: '22:00', ...(S.app.local.summary || {}) };
    let n = null; try { n = await fl.call('svc.todayNumbers'); } catch (e) { n = null; } // (b102: today's real numbers in the preview)
    const nv = (k) => fmt((n && n[k]) || 0);
    body.innerHTML = `<h2>${t('set_summary')}</h2><p class="muted">${t('summary_hint')}</p>
      <form class="form cam-cfg" id="sumForm">
        <label class="check"><input type="checkbox" name="on" ${cur.on ? 'checked' : ''}> ${t('summary_on')}</label>
        <label>${t('summary_time')}<input type="time" name="time" value="${esc(cur.time)}"></label>
        <div class="ns-preview"><b>${t('ns_title')}</b><span id="nsPrev">${t('ns_sales')} ${nv('sales')} · ${t('ns_cash_in')} ${nv('cashIn')} · ${t('ns_baki_given')} ${nv('bakiGiven')} · ${t('ns_baki_collected')} ${nv('bakiCollected')}</span></div>
        ${NATIVE ? '' : `<small class="muted">${t('summary_phone_only')}</small>`}
        <div><button class="primary">${t('save')}</button></div></form>`;
    $('#sumForm').onsubmit = async (e) => {
      e.preventDefault(); const f = e.target;
      const v = { on: f.on.checked, time: /^\d{2}:\d{2}$/.test(f.time.value) ? f.time.value : '22:00' };
      S.app.local = await fl.call('local.set', { summary: v });
      await scheduleSummary(true);
      toast(t('saved'));
    };
  }
  async function scheduleSummary(ask) {
    if (!NATIVE) return;
    const v = { on: true, time: '22:00', ...(S.app.local.summary || {}) };
    const [h, m] = v.time.split(':').map(Number);
    try { await fl.call('device.scheduleSummary', { on: !!v.on, hour: h, minute: m, channel: t('ns_channel'), ask: !!ask }); } catch (e) { /* older app */ }
    pushDaySnapshot();
  }

  /** Home (phones): ONE small card under today's list while setting up is not finished; ✕ hides it. */
  function renderSetupCard() {
    const host = $('#setupCard'); if (!host) return;
    let off = false; try { off = localStorage.getItem('fl.setupCardOff') === '1'; } catch (e) { /* storage off */ }
    const left = PHONE && S.app.permissions && !S.app.locked && !off ? setupSteps().filter((x) => !x.done).length : 0;
    host.innerHTML = left ? `<div class="setup-card"><button type="button" class="sc-go" id="setupGo">${li('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9z"/><path d="m8.500 11 1.300 1.300L12 10"/><path d="M14 11.200h2"/><path d="m8.500 16 1.300 1.300L12 15"/><path d="M14 16.200h2"/>', 22)}<span>${t(left === 1 ? 'setup_card_1' : 'setup_card', { n: digits(left) })}</span><i>›</i></button><button type="button" class="sc-x" id="setupX" aria-label="${t('close')}">✕</button></div>` : '';
    if (!left) return;
    $('#setupGo').onclick = setupSheet;
    $('#setupX').onclick = () => { try { localStorage.setItem('fl.setupCardOff', '1'); } catch (e) {} host.innerHTML = ''; };
  }
  /**
   * Who owes the shop, counted ONE way everywhere: named customers with baki > 0 ("N জন") plus nameless
   * baki entries ("Mটি নাম ছাড়া") — nameless ones are never counted as people.
   */
  function owingCounts() {
    const owing = (S.customers || []).filter((c) => c.due > 0);
    const named = owing.filter((c) => !c.quick), quick = owing.filter((c) => c.quick);
    return { named: named.length, quick: quick.length, total: owing.reduce((a, c) => a + c.due, 0), quickSum: quick.reduce((a, c) => a + c.due, 0) };
  }
  const owingWho = (o) => [o.named ? t('n_people', { n: digits(o.named) }) : '', o.quick ? (o.named ? '+ ' : '') + t('n_nameless', { n: digits(o.quick) }) : ''].filter(Boolean).join(' ');
  /** Under the navy "বাকি আদায়": মোট পাওনা ৳X · N জন + Mটি নাম ছাড়া */
  function renderHomeOwe() {
    const el = $('#hbOwe'); if (!el) return;
    const o = owingCounts();
    const who = [o.named ? t('n_people', { n: digits(o.named) }) : '', o.quick ? (o.named ? '+ ' : '') + t('n_nameless_short', { n: digits(o.quick) }) : ''].filter(Boolean).join(' ');
    el.textContent = o.named || o.quick ? t('hb_joma_sub', { amt: amountsHidden() ? '•••' : fmt(o.total), who }) : t('hb_joma_none');
    // one line: a slightly smaller font rather than a wrap
    el.style.fontSize = '';
    requestAnimationFrame(() => { let fs = parseFloat(getComputedStyle(el).fontSize) || 14; let n = 0; while (el.scrollWidth > el.clientWidth + 1 && fs > 11 && n++ < 8) { fs -= 0.5; el.style.fontSize = fs + 'px'; } });
  }
  function renderHomeTip() {
    const host = $('#homeTip'); if (!host) return;
    host.innerHTML = '';
    // a brand-new shop with no products: now one of the "দোকান সাজানো" steps on phones
    if (can('product.manage') && !PHONE) {
      (S.catalogOk && S.catalog && S.catalog.length ? Promise.resolve(S.catalog) : fl.call('svc.listProducts', { includeArchived: true })).then((l) => {
        if (l.length || host.innerHTML) return;
        host.innerHTML = `<div class="home-tip prod-tip"><span class="ht-ic">${SET_ICON.products}</span><button type="button" class="ht-t" id="htProd"><b>${t('tip_products')}</b><small>${t('tip_products_sub')}</small></button></div>`;
        $('#htProd').onclick = () => starterDialog();
      }).catch(() => {});
    }
    if (!OFFLINE || !can('backup.manage')) return;
    fl.call('cloud.status').then((d) => {
      if (!d) return;
      // a fresh install (an empty shop): bring the old khata back — online or from a file
      let roff = false; try { roff = localStorage.getItem('fl.restoreTipOff') === '1'; } catch (e) {}
      if (d.empty && d.available && !roff && !host.innerHTML) {
        host.innerHTML = `<div class="home-tip"><span class="ht-ic">${SET_ICON.backup}</span><div class="ht-t"><b>${t('fresh_restore_q')}</b><small>${t('fresh_restore_sub')}</small>
          <span class="ht-acts"><button type="button" class="primary" id="htCloud">${t('cloud_restore_from')}</button><button type="button" id="htFile">${t('backup_restore_file')}</button></span></div><button type="button" class="kq-x" id="htX" aria-label="${t('dismiss')}">×</button></div>`;
        $('#htCloud').onclick = () => cloudRestoreFlow();
        $('#htFile').onclick = () => fl.call('backup.restore', {}).catch((e) => toast(e.message, 'bad'));
        $('#htX').onclick = () => { try { localStorage.setItem('fl.restoreTipOff', '1'); } catch (e) {} host.innerHTML = ''; };
        return;
      }
      if (!d.available || (d.signedIn && d.hasKey) || !d.tipDue) return;
      let off = false; try { off = localStorage.getItem('fl.cloudTipOff') === '1'; } catch (e) {}
      if (off) return;
      host.innerHTML = `<div class="home-tip"><span class="ht-ic">${SET_ICON.backup}</span><button type="button" class="ht-t" id="htGo"><b>${t('cloud_tip')}</b><small>${t('cloud_tip_sub')}</small></button><button type="button" class="kq-x" id="htX" aria-label="${t('dismiss')}">×</button></div>`;
      $('#htGo').onclick = () => { S.settingsTab = 'backup'; S.settingsOpen = true; setTab('settings'); };
      $('#htX').onclick = () => { try { localStorage.setItem('fl.cloudTipOff', '1'); } catch (e) {} host.innerHTML = ''; };
    }).catch(() => {});
  }
  // ---------- b071: anonymous usage + crash data — asked ONCE, OFF until হ্যাঁ ----------
  async function usageAsk() {
    if (!(NATIVE || window.__flCloudMock) || $('#usageCard')) return;
    let u = null; try { u = await fl.call('usage.get'); } catch (e) { return; }
    if (!u || u.asked) return;
    // never on top of the first-run tour or an open dialog: wait until they are closed
    const busy = () => document.querySelector('#tour') || (document.querySelector('#dlg') && document.querySelector('#dlg').open) || S.app.locked;
    if (busy()) { setTimeout(usageAsk, 1500); return; }
    if ($('#usageCard')) return;
    const el = document.createElement('div');
    el.className = 'usage-card'; el.id = 'usageCard'; el.setAttribute('role', 'dialog');
    el.innerHTML = `<p>${t('usage_q')}</p><div class="uc-btns"><button type="button" class="uc-yes" id="ucYes">${t('yes')}</button><button type="button" id="ucNo">${t('no')}</button></div>`;
    document.body.appendChild(el);
    const pick = async (on) => { el.remove(); try { await fl.call('usage.set', { on }); if (on) fl.call('usage.event', { name: 'app_open' }).catch(() => {}); } catch (e) { /* asked again next time */ } };
    $('#ucYes').onclick = () => pick(true);
    $('#ucNo').onclick = () => pick(false);
  }
  // camera_on: once per app session, when a camera picture starts (no picture, no count of anything)
  (function () {
    const md = navigator.mediaDevices; if (!md || !md.getUserMedia) return;
    const orig = md.getUserMedia.bind(md); let sent = false;
    md.getUserMedia = async (c) => { const st = await orig(c); if (!sent && c && c.video) { sent = true; fl.call('usage.event', { name: 'camera_on' }).catch(() => {}); } return st; };
  })();

  // ---------- b071: FaceLedger ক্লাউড — the online backup (b077: on FaceLedger's server, the shop's login), locked with the owner's backup password ----------
  /** The engine's online-backup codes, in the shopkeeper's words. */
  const cloudMsg = (e) => ({ offline: t('cloud_e_offline'), bad_password: t('cloud_e_password'), none: t('cloud_e_none'), damaged: t('cloud_e_damaged'),
    signin: t('cloud_e_signin'), cancel: t('cloud_e_cancel'), too_big: t('cloud_e_big'), unavailable: t('cloud_e_unavailable'), reauth: t('cloud_e_reauth'), nothing: t('cloud_e_nothing'), need_password: t('cloud_pw_ask'),
    too_many: t('cloud_e_too_many'), not_ready: t('cloud_e_not_ready') }[e && e.code] || t('cloud_e_failed'));
  async function cloudCall(name, args) {
    try { return await fl.call(name, args || {}); }
    catch (e) { toast(cloudMsg(e), 'bad'); throw e; }
  }
  async function cloudSection() {
    let d = null;
    try { d = await fl.call('cloud.status'); } catch (e) { d = null; }
    S.cloud = d;
    // b078: one line under the title, in every state: photos and videos never go online
    const head = `<div class="cl-h"><b>${t('cloud_title')}</b><span class="chip clear">${t('cloud_recommended')}</span></div><p class="muted cl-media" style="margin:0">${t('cloud_no_media')}</p>`;
    if (!d || !d.available) return `<div class="cam-cfg cloud-box" id="cloudBox">${head}<p class="muted" style="margin:0">${t(d && d.configured === false && NATIVE ? 'cloud_not_ready' : 'cloud_phone_only')}</p></div>`;
    if (!d.signedIn) return `<div class="cam-cfg cloud-box" id="cloudBox">${head}<p class="muted" style="margin:0">${t('cloud_hint')}</p>
      <div class="actions"><button class="primary" id="clSignIn">${t('cloud_signin')}</button><button id="clRestore">${t('cloud_restore')}</button></div></div>`;
    const o = d.options || {};
    const lastLine = d.last ? `<p class="minus cl-last" style="margin:0">${t('cloud_last', { when: relWhen(d.last) })} ✓ <small class="muted">${digits(fmtSize(d.bytes))}</small></p>` : `<p class="muted cl-last" style="margin:0">${t('cloud_never')}</p>`;
    return `<div class="cam-cfg cloud-box" id="cloudBox">${head}<div class="cl-acc">${esc(d.email || '')}</div>
      ${!d.hasKey ? `<p class="hint" style="margin:0">${t('cloud_need_pw')}</p><div class="actions"><button class="primary" id="clSetPw">${t('cloud_set_pw')}</button><button id="clRestore">${t('cloud_restore')}</button></div>`
        : `${d.error ? `<p class="err" style="margin:0">${esc(cloudMsg({ code: d.error }))}</p>` : ''}${lastLine}
      <label class="check"><input type="checkbox" id="clAuto" ${o.auto !== false ? 'checked' : ''}> ${t('cloud_auto')}</label>
      <label class="check"><input type="checkbox" id="clWifi" ${o.wifiOnly !== false ? 'checked' : ''}> ${t('cloud_wifi')}</label>
      <label class="check"><input type="checkbox" id="clRemember" ${o.remember !== false ? 'checked' : ''}> ${t('cloud_remember')}</label>
      <div class="actions"><button class="primary" id="clNow">${t('cloud_now')}</button><button id="clRestore">${t('cloud_restore')}</button></div>`}
      <details class="cl-more"><summary>${t('cloud_more')}</summary><div class="actions">
        <button class="danger ghost" id="clDelBackups">${t('cloud_delete_backups')}</button></div></details></div>`;
  }
  function wireCloud(rerender) {
    const on = (id, fn) => { const b = $(id); if (b) b.onclick = fn; };
    const busy = async (id, fn) => { const b = $(id); if (b) b.disabled = true; try { await fn(); } catch (e) { /* shown */ } finally { if (b && b.isConnected) b.disabled = false; } rerender(); };
    on('#clSignIn', () => busy('#clSignIn', async () => {
      await cloudCall('cloud.signIn');
      const d = await fl.call('cloud.status');
      if (!d.hasKey) cloudPasswordDialog(true, async (pw, remember) => { await cloudCall('cloud.setPassword', { password: pw, remember }); toast(t('cloud_done')); rerender(); });
    }));
    on('#clSetPw', () => cloudPasswordDialog(true, async (pw, remember) => { await cloudCall('cloud.setPassword', { password: pw, remember }); toast(t('cloud_done')); rerender(); }));
    on('#clNow', () => busy('#clNow', async () => {
      try { await fl.call('cloud.backupNow', {}); toast(t('cloud_done')); }
      catch (e) {
        if (e.code === 'need_password') { cloudPasswordDialog(false, async (pw) => { await cloudCall('cloud.backupNow', { password: pw }); toast(t('cloud_done')); rerender(); }, t('cloud_now')); return; }
        toast(cloudMsg(e), 'bad');
      }
    }));
    on('#clRestore', () => cloudRestoreFlow(rerender));
    for (const [id, k] of [['#clAuto', 'auto'], ['#clWifi', 'wifiOnly'], ['#clRemember', 'remember']]) { const c = $(id); if (c) c.onchange = () => call('cloud.options', { [k]: c.checked }); }
    on('#clDelBackups', async () => { if (!confirm(t('cloud_delete_backups_q'))) return; await busy('#clDelBackups', async () => { await cloudCall('cloud.deleteBackups'); toast(t('cloud_deleted')); }); });
    on('#clDelAccount', async () => {
      if (!confirm(t('cloud_delete_account_q'))) return;
      await busy('#clDelAccount', async () => {
        try { await fl.call('cloud.deleteAccount'); }
        catch (e) { if (e.code !== 'reauth') { toast(cloudMsg(e), 'bad'); return; } await cloudCall('cloud.signIn'); await cloudCall('cloud.deleteAccount'); }
        toast(t('cloud_account_deleted'));
      });
    });
    on('#clSignOut', () => busy('#clSignOut', () => cloudCall('cloud.signOut')));
  }
  /** The backup password: set once (typed twice, ≥ 6, with the warning and "remember on this phone"), or typed to open a backup. */
  function cloudPasswordDialog(twice, then, title) {
    openDialog({
      html: `<h2>${title || t('cloud_set_pw')}</h2>${twice ? `<p class="cl-warn">${t('cloud_pw_warn')}</p>` : `<p class="muted">${t('cloud_pw_restore')}</p>`}
        <label>${t('cloud_pw')}<input name="pw" type="password" autocomplete="${twice ? 'new-password' : 'current-password'}" minlength="6"></label>
        ${twice ? `<label>${t('cloud_pw2')}<input name="pw2" type="password" autocomplete="new-password"></label>
        <label class="check"><input type="checkbox" name="remember" checked> ${t('cloud_remember')}</label>` : ''}${foot(twice ? t('cloud_set_pw_go') : (title || t('cloud_restore')))}`,
      async onSubmit(f) {
        if (String(f.pw.value).length < 6) fail(t('cloud_pw_short'));
        if (twice && f.pw.value !== f.pw2.value) fail(t('cloud_pw_mismatch'));
        try { await then(f.pw.value, twice ? !!f.remember.checked : true); }
        catch (e) { fail(cloudMsg(e)); }
      },
    });
  }
  /** Restore: the shop's login (if needed) → the list (date, size) → the password → the existing restore. */
  async function cloudRestoreFlow(after) {
    let d = null; try { d = await fl.call('cloud.status'); } catch (e) { d = null; }
    if (!d || !d.available) { toast(cloudMsg({ code: 'unavailable' }), 'bad'); return; }
    if (!d.signedIn) { try { await cloudCall('cloud.signIn'); } catch (e) { return; } }
    let list = [];
    try { list = await fl.call('cloud.list'); } catch (e) { toast(cloudMsg(e), 'bad'); return; }
    openDialog({
      html: `<h2>${t('cloud_restore')}</h2><p class="muted">${t('cloud_restore_hint')}</p>
        <div class="sup-list">${list.map((b) => `<button type="button" class="sup-row cl-row" data-cid="${esc(b.id)}"><span class="sup-m"><b>${esc(fmtDateTime(b.at))}</b><small>${esc(digits(fmtSize(b.bytes)))}</small></span></button>`).join('')}</div>${foot(null)}`,
      onOpen(f) {
        $$('[data-cid]', f).forEach((b) => (b.onclick = () => {
          const it = list.find((x) => x.id === b.dataset.cid);
          if (!confirm(t('cloud_restore_confirm', { when: fmtDateTime(it.at) }))) return;
          cloudPasswordDialog(false, async (pw) => { await fl.call('cloud.restore', { id: it.id, password: pw }); if (after) after(); }, t('cloud_restore'));
        }));
      },
    });
  }

  async function setProducts(body) {
    let list = [];
    try { list = await listProductsL({ includeArchived: true }); } catch (e) { body.innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
    const margin = (p) => (p.price > 0 && p.cost > 0 ? Math.round(((p.price - p.cost) / p.price) * 100) : null);
    const groups = new Map();
    for (const p of list) { const k = p.category || t('uncategorised'); (groups.get(k) || groups.set(k, []).get(k)).push(p); }
    let needsN = 0; try { needsN = (await fl.call('svc.needsList')).length; } catch (e) { needsN = 0; }
    body.innerHTML = `<div class="prod-head"><h2>${t('set_products')}</h2><button class="primary" id="addProd">+ ${t('add_product')}</button></div>
      ${needsN ? `<button type="button" class="needs-chip" id="needsBtn">${t('needs_name_n', { n: digits(needsN) })} ›</button>` : ''}
      ${list.length ? '' : `<p class="muted">${t('products_hint')}</p>`}
      ${list.length ? `<div class="sbox psearch"><svg class="sbox-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><input id="pSearch" placeholder="${t('search_products')}" autocomplete="off" inputmode="search" aria-label="${t('search_products')}"></div>` : ''}
      ${!list.length ? `<div class="empty">${t('no_products_yet')}</div>` : [...groups.entries()].map(([cat, ps]) => `<section class="pgroup"><h3 class="pgroup-h">${esc(cat)} <span class="muted">${digits(ps.length)}</span></h3>
        <div class="pcards">${ps.map((p) => {
          const tracked = !!(S.stock && Object.prototype.hasOwnProperty.call(S.stock, p.id)), stk = tracked ? S.stock[p.id] : 0;
          // stock: none or below zero = red with a tag; at or under the re-order level = amber
          const st = !tracked ? '' : stk < 0 ? 'neg' : stk === 0 ? 'out' : p.reorder > 0 && stk * 1000 <= p.reorder ? 'low' : '';
          const tag = st === 'neg' ? t('check_stock') : st === 'out' ? t('out_of_stock') : st === 'low' ? t('low') : '';
          const sub = [p.unit ? unitText(p.unit) : '', p.barcode ? esc(p.barcode) : ''].filter(Boolean).join(' · ');
          const mg = margin(p);
          return `<div class="pcard${p.active === 0 ? ' archived' : ''}" data-id="${esc(p.id)}">
            <div class="pc-top">${prodPic(p, p.name, 'th44')}<div class="pc-name"><b>${esc(p.name)}</b>${pname2(p) ? `<small class="pc-alt" lang="${/[A-Za-z]/.test(pname2(p)) ? 'en' : 'bn'}">${esc(pname2(p))}</small>` : ''}${sub || p.active === 0 ? `<small class="muted">${sub}${p.active === 0 ? `${sub ? ' · ' : ''}${t('archived')}` : ''}</small>` : ''}</div>
              <button type="button" data-edit="${esc(p.id)}" class="ghost sm pc-edit">${t('edit')}</button></div>
            <div class="pc-vals">
              <div class="pv st-${st || 'ok'}"><span>${t('stock')}</span><b>${tracked ? fmtNum(stk) : '—'}</b>${tag ? `<i class="pv-tag">${tag}</i>` : ''}</div>
              <div class="pv"><span>${t('cost')}</span><b>${p.cost ? fmt(p.cost, false) : '—'}</b></div>
              <div class="pv"><span>${t('price')}</span><b>${p.price ? fmt(p.price, false) : '—'}</b></div>
              <div class="pv"><span>${t('margin')}</span><b>${mg != null ? digits(mg) + '%' : '—'}</b></div>
            </div></div>`; }).join('')}</div></section>`).join('')}`;
    $('#addProd').onclick = () => addProductsChooser();
    const nb = $('#needsBtn'); if (nb) nb.onclick = needsNameDialog;
    // search either name (Banglish too), the barcode or the category
    if ($('#pSearch')) $('#pSearch').addEventListener('input', (e) => {
      const q = e.target.value.trim(), dq = M.bnToAsciiDigits(q);
      body.querySelectorAll('.pcard').forEach((c) => {
        const p = list.find((x) => x.id === c.dataset.id);
        const hit = !q || (p && (TM.score(q, p._keys || TM.keysOf(p.name_en, p.name_bn)) > 0 || (p.barcode && /^\d{3,}$/.test(dq) && p.barcode.includes(dq)) || normTxt(p.category).includes(normTxt(q))));
        c.classList.toggle('hidden', !hit);
      });
      body.querySelectorAll('.pgroup').forEach((g) => g.classList.toggle('hidden', !g.querySelector('.pcard:not(.hidden)')));
    });
    loadProdPhotos(body);
    body.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => productDialog(list.find((p) => p.id === b.dataset.edit))));
  }

  /** A staff member's picture (or their initial), small; a tap shows it big. */
  const staffImg = (s) => (s && s.photo ? `<img class="pimg sm round" src="${s.photo}" alt="">` : `<span class="av sm initial">${esc(initials(s && s.name))}</span>`);
  // ---------- product pictures ----------
  S.prodPhotos = new Map(); // id -> { photo, v }
  const prodImg = (p, cls) => (p && p.pv ? `<img class="pimg ${cls || ''}" data-pphoto="${esc(p.id)}" data-pv="${p.pv}" alt="" ${S.prodPhotos.get(p.id) && S.prodPhotos.get(p.id).v === p.pv ? `src="${S.prodPhotos.get(p.id).photo}"` : ''}>` : '');
  /** The product a sold item belongs to (by its product, else by its name), for its picture. */
  // no photo (or a typed item that is not a product): a small square with the first letter, the photo's size
  // products: the first full cluster, vowel sign and all ("তী", "ডি", "চা", "ক্ষি"); customers keep one letter (initials)
  const firstLetter = (name) => {
    const str = String(name || '').normalize('NFC').replace(/^[^\p{L}\p{N}]+/u, '');
    if (!str) return '?';
    const ch = [...str]; let out = ch[0], i = 1;
    while (i < ch.length && (/[\p{M}\u200C\u200D]/u.test(ch[i]) || (/\u09CD$/.test(out) && /\p{L}/u.test(ch[i])))) out += ch[i++];
    return out.toUpperCase();
  };
  const prodPic = (p, name, cls) => (p && p.pv ? prodImg(p, cls) : `<span class="pph lt ${cls || ''}" style="background:${avColor((p && p.id) || name || '')}" aria-hidden="true">${esc(firstLetter(name || (p && p.name)))}</span>`);
  // a 40px first-letter tile (never an empty box) — used while a product photo loads, and for free-text lines
  const letterTile = (name, cls) => `<span class="pph lt ${cls || ''}" style="background:${avColor(name || '')}" aria-hidden="true">${esc(firstLetter(name))}</span>`;
  // show numbers in the shop's digits: Bangla digits in Bangla mode, for values the app fills in itself
  const locDigits = (v) => (I18N.getLang() === 'bn' ? M.asciiToBnDigits(String(v)) : String(v));
  // a friendly unit name under the quantity ("piece", "kg", …); unknown units are shown as typed
  const unitText = (u) => { const k = String(u || '').trim().toLowerCase(); const m = { pcs: 'unit_pcs', pc: 'unit_pcs', piece: 'unit_pcs', pieces: 'unit_pcs', kg: 'unit_kg', kgs: 'unit_kg' }; return m[k] ? t(m[k]) : u; };
  const prodOf = (i) => { const l = S.catalog || []; return (i.product_id && l.find((p) => p.id === i.product_id)) || l.find((p) => p.name.toLowerCase() === String(i.name || '').trim().toLowerCase()) || null; };
  // a tap on a product, staff or customer picture shows it big (not in the pickers, where a tap chooses the row)
  document.addEventListener('click', (e) => {
    let im = e.target.closest && e.target.closest('img.pimg:not(.qs), .pphoto-box img, img.av');
    if (im && im.classList.contains('av') && im.closest('.pick-row')) im = null;
    if (!im || !im.getAttribute('src')) return;
    e.preventDefault(); e.stopPropagation();
    let z = $('#zoomDlg');
    if (!z) { z = document.createElement('dialog'); z.id = 'zoomDlg'; z.innerHTML = '<img alt=""><button type="button" aria-label="close">✕</button>'; document.body.appendChild(z); z.addEventListener('click', () => z.close()); }
    z.querySelector('img').src = im.src;
    z.querySelector('button').setAttribute('aria-label', t('close'));
    if (!z.open) z.showModal();
  }, true);
  /** Fill in the product pictures under root (fetched once, then kept). */
  async function loadProdPhotos(root) {
    const imgs = $$('img[data-pphoto]', root || document).filter((i) => !i.getAttribute('src'));
    const ids = [...new Set(imgs.map((i) => i.dataset.pphoto))];
    if (!ids.length) return;
    try {
      for (let i = 0; i < ids.length; i += 60) {
        const res = await fl.call('svc.productPhotos', { ids: ids.slice(i, i + 60) });
        for (const [id, v] of Object.entries(res)) S.prodPhotos.set(id, v);
        for (const im of imgs) { const v = S.prodPhotos.get(im.dataset.pphoto); if (v && !im.getAttribute('src')) im.src = v.photo; }
      }
    } catch (e) {}
  }
  /** A picked or taken picture, made smaller (640 px, JPEG): quick to save, still clear when shown big. */
  async function smallPicture(file) {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
    const sc = Math.min(1, 640 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bmp.width * sc)); c.height = Math.max(1, Math.round(bmp.height * sc));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    if (bmp.close) bmp.close();
    let out = '';
    for (const q of [0.8, 0.65, 0.5, 0.35]) { out = c.toDataURL('image/jpeg', q); if (out.length <= 190000) break; }
    if (out.length > 190000) throw new Error(t('photo_too_big'));
    return out;
  }
  function productDialog(p, opts = {}) {
    const units = ['pcs', 'kg', 'g', 'litre', 'ml', 'dozen', 'box', 'packet', 'foot', 'metre'];
    const curStock = p ? (S.stock && S.stock[p.id]) || 0 : 0;
    const reorderQty = p && p.reorder ? p.reorder / 1000 : '';
    const canCam = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) || !!window.__flScanFrame;
    openDialog({
      html: `<h2>${p ? t('edit_product') : t('add_product')}</h2>
        ${canCam ? `<button type="button" class="pscan-card" id="psScan"><span class="psc-ic">${ICON.camera}</span><span class="psc-t"><b>${t('scan_product')}</b><small>${t('scan_product_sub')}</small></span></button>` : ''}
        <div class="ps-dupbar hidden" id="psDup"></div>
        <div class="ps-found hidden" id="psFound"><span class="ps-thumb" id="ppBox"></span>
          <div class="ps-fmeta"><b class="ps-fname" id="psFName"></b><span class="ps-knows hidden" id="psKnows">✓ ${t('cam_knows')}</span>
            ${canCam ? `<div class="ps-links"><button type="button" class="linkish" id="psRescan">${t('rescan')}</button></div>` : ''}</div>
          <div class="menu ps-menu"><button type="button" class="x" id="psMenuBtn" aria-label="${t('more_actions')}">⋮</button><div class="menu-list">
            ${canCam && CAN_SEE() ? `<button type="button" id="psMore">${t('add_more_photos')}</button>` : ''}
            <button type="button" id="ppCam">${t('change_photo')}</button><button type="button" id="ppGal">${t('photo_gallery')}</button>
            <button type="button" id="ppDel" class="danger-t">${t('photo_remove')}</button><button type="button" class="hidden" id="ptForget">${t('teach_forget')}</button></div></div></div>
        <input type="file" id="ppGalIn" accept="image/*" hidden><input type="file" id="ppCamIn" accept="image/*" capture="environment" hidden>
        <div class="hand-line"><span>${t('fill_by_hand')}</span><button type="button" class="linkish hidden" id="ppGal0">${t('photo_gallery')}</button></div>
        <label data-f="nameEn"><span class="lab-t">${t('name_en')}</span><input name="nameEn" lang="en" value="${p ? esc(p.name_en || '') : ''}" autocomplete="off" autocapitalize="words"></label>
        <label data-f="nameBn"><span class="lab-t">${t('name_bn')}</span><input name="nameBn" lang="bn" value="${p ? esc(p.name_bn || '') : ''}" autocomplete="off"></label>
        <div class="grid2"><label data-f="price"><span class="lab-t">${t('price')}</span><input name="price" inputmode="decimal" placeholder="0" value="${p && p.price ? esc(M.toInputString(p.price)) : ''}"></label>
        <label data-f="cost"><span class="lab-t">${t('cost')}</span><input name="cost" inputmode="decimal" placeholder="0" value="${p && p.cost ? esc(M.toInputString(p.cost)) : ''}"></label></div>
        <div class="grid2"><label data-f="unit"><span class="lab-t">${t('unit')}</span><input name="unit" list="unitList" value="${p ? esc(p.unit || '') : ''}" autocomplete="off"><datalist id="unitList">${units.map((u) => `<option value="${u}">`).join('')}</datalist></label>
        <label data-f="category"><span class="lab-t">${t('category')}</span><input name="category" value="${p ? esc(p.category || '') : ''}" autocomplete="off"></label></div>
        <div class="grid2"><label>${t('stock_on_hand')}<input name="stock" inputmode="decimal" value="${p ? esc(fmtNum(curStock)) : ''}" placeholder="0"></label>
        <label>${t('reorder_at')}<input name="reorder" inputmode="decimal" value="${esc(reorderQty)}" placeholder="0"></label></div>
        <label class="check sw-row"><input type="checkbox" name="loose" ${p && p.loose ? 'checked' : ''}><span><b>${t('sold_loose')}</b><small class="muted">${t('sold_loose_hint')}</small></span></label>
        <div class="grid2"><label>${t('supplier')}<select name="supplier"><option value="">${t('no_supplier')}</option>${p && p.supplier_id ? `<option value="${esc(p.supplier_id)}" selected>…</option>` : ''}</select></label>
        <label>${t('pack_size')}<input name="pack" inputmode="decimal" value="${p && p.pack ? esc(fmtNum(p.pack / 1000)) : ''}" placeholder="${t('optional')}"></label></div>
        <div class="grid2"><label data-f="barcode"><span class="lab-t">${t('barcode')}</span><input name="barcode" value="${p ? esc(p.barcode || '') : ''}" autocomplete="off" placeholder="${t('barcode_hint')}"></label>
        <label>${t('expiry_date')}<input name="expiry" type="date" value="${p && p.expiry ? toDateInput(p.expiry) : ''}"></label></div>
        ${p ? `<label class="check"><input type="checkbox" name="active" ${p.active !== 0 ? 'checked' : ''}> ${t('active_in_quicksell')}</label>` : ''}
        <div class="err"></div>
        <div class="dlg-foot">${p ? `<button type="button" class="danger ghost" id="delProd">${t('delete')}</button>` : '<span></span>'}<div><button type="button" class="ghost" data-close>${t('cancel')}</button><button class="primary">${t('save')}</button></div></div>`,
      onOpen(f) {
        // picture: undefined = unchanged, '' = removed, data URL = new
        f._photo = undefined;
        let curPhoto = '', scanned = false;
        const found = $('#psFound');
        const drawFound = () => {
          const src = f._photo !== undefined ? f._photo : curPhoto;
          const nm = [f.nameEn.value.trim(), f.nameBn.value.trim()]; const main = (I18N.getLang() === 'bn' ? nm[1] || nm[0] : nm[0] || nm[1]);
          $('#ppBox').innerHTML = src ? `<img src="${src}" alt="">` : `<span class="pph">${esc(firstLetter(main || '?'))}</span>`;
          $('#psFName').innerHTML = main ? esc(main) + (nm[0] && nm[1] ? `<small>${esc(main === nm[0] ? nm[1] : nm[0])}</small>` : '') : `<span class="ps-noname">${esc(t('ps_name_none_short'))}</span>`;
          found.classList.toggle('hidden', !(src || scanned));
          const sc = $('#psScan'); if (sc) sc.classList.toggle('hidden', !!(src || scanned)); // the scan card folds away once there is a result
          $('#ppDel').classList.toggle('hidden', !src);
          $('#ppGal0').classList.toggle('hidden', !!(src || scanned));
          const n = looksNow().length;
          $('#psKnows').classList.toggle('hidden', n < 4);
          $('#ptForget').classList.toggle('hidden', !n);
        };
        if (p && p.pv) fl.call('svc.productPhotos', { ids: [p.id] }).then((r) => { if (r[p.id]) { curPhoto = r[p.id].photo || ''; drawFound(); } }).catch(() => {});
        const menuEl = f.querySelector('.ps-menu'), closeMenu = () => menuEl.classList.remove('open');
        $('#psMenuBtn').onclick = (e) => { e.stopPropagation(); menuEl.classList.toggle('open'); };
        menuEl.querySelector('.menu-list').addEventListener('click', () => setTimeout(closeMenu, 0));
        f.addEventListener('click', (e) => { if (!e.target.closest('.ps-menu')) closeMenu(); });
        const gal = () => $('#ppGalIn').click();
        $('#ppGal').onclick = gal; $('#ppGal0').onclick = gal; $('#ppCam').onclick = () => $('#ppCamIn').click();
        $('#ppCamIn').onchange = async (e) => {
          const file = e.target.files && e.target.files[0]; e.target.value = '';
          if (!file) return;
          try { f._photo = await smallPicture(file); auto.delete('photo'); drawFound(); } catch (er) { toast(er.message || t('photo_failed'), 'bad'); }
        };
        $('#ppGalIn').onchange = async (e) => {
          const file = e.target.files && e.target.files[0]; e.target.value = '';
          if (!file) return;
          try { f._photo = await smallPicture(file); auto.delete('photo'); drawFound(); } catch (er) { toast(er.message || t('photo_failed'), 'bad'); }
        };
        $('#ppDel').onclick = () => { f._photo = ''; drawFound(); };
        // the product camera's looks: undefined = unchanged, a list = what to keep ([] = forget)
        f._looks = undefined;
        let stored = [];
        const looksNow = () => (f._looks !== undefined ? f._looks : stored);
        if (p && p.lk) fl.call('svc.productLooks', { ids: [p.id] }).then((r) => { stored = (r[0] && r[0].looks) || []; drawFound(); }).catch(() => {});
        const addLooks = (fresh) => { let all = looksNow(); for (const l of fresh || []) all = PM.addLook(all, l); f._looks = all; };
        $('#ptForget').onclick = () => { if (!confirm(t('teach_forget_confirm'))) return; f._looks = []; drawFound(); };

        // what the scan filled: green border + "auto" until the dokani changes it
        const auto = new Set();
        const lab = (k) => f.querySelector(`label[data-f="${k}"]`);
        const markAuto = (k, on) => {
          const l = lab(k); if (!l) return;
          if (on) auto.add(k); else auto.delete(k);
          l.classList.toggle('auto', on);
          let tag = l.querySelector('.auto-tag');
          if (on && !tag) { tag = document.createElement('span'); tag.className = 'auto-tag'; tag.textContent = t('auto_tag'); l.querySelector('.lab-t').appendChild(tag); }
          if (!on && tag) tag.remove();
          if (k === 'price' && !on) l.querySelector('.lab-t').firstChild.textContent = t('price');
        };
        for (const k of ['nameEn', 'nameBn', 'price', 'unit', 'category', 'barcode']) f[k].addEventListener('input', () => { markAuto(k, false); if (k.startsWith('name')) drawFound(); });
        f.cost.addEventListener('input', () => lab('cost').classList.toggle('need', !f.cost.value.trim() && scanned));
        const fill = (k, v) => {
          if (v == null || v === '' || v === 0) return;
          const inp = f[k];
          if (inp.value.trim() && !auto.has(k)) return; // never over what the dokani typed (or what the product already has)
          inp.value = v; markAuto(k, true);
        };
        const dupBar = $('#psDup');
        const apply = (R) => {
          if (R.choice === 'open' && R.existing) {
            const ex = (S.catalog || []).find((x) => x.id === R.existing.id) || R.existing;
            closeDialog(); setTimeout(() => productDialog(ex), 60); return;
          }
          if (!(R.nameEn || R.nameBn || R.size || R.mrp || R.photo || R.barcode || (R.looks && R.looks.length))) return; // nothing found: the form stays as it was
          scanned = true;
          fill('nameEn', R.nameEn);
          fill('nameBn', R.nameBn);
          fill('unit', R.size);
          fill('category', R.category);
          if (R.mrp) { const had = auto.has('price') || !f.price.value.trim(); fill('price', M.toInputString(R.mrp)); if (had) lab('price').querySelector('.lab-t').firstChild.textContent = t('price_from_mrp'); }
          if (R.barcode && !(R.existing && R.choice === 'anyway')) fill('barcode', R.barcode);
          dupBar.classList.toggle('hidden', !(R.existing && R.choice === 'anyway'));
          if (R.existing && R.choice === 'anyway') dupBar.textContent = t('barcode_kept_other', { name: R.existing.name });
          if (R.photo && (!(curPhoto || f._photo) || auto.has('photo'))) { f._photo = R.photo; auto.add('photo'); }
          if (R.looks && R.looks.length) addLooks(R.looks);
          if (!f.cost.value.trim()) { lab('cost').classList.add('need'); f.cost.placeholder = t('cost_type_buying'); }
          drawFound();
        };
        const runScan = async () => {
          const R = await scanProduct({ editId: p ? p.id : undefined });
          if (R && f.isConnected) apply(R);
        };
        if ($('#psScan')) $('#psScan').onclick = runScan;
        if ($('#psRescan')) $('#psRescan').onclick = runScan;
        if ($('#psMore')) $('#psMore').onclick = async () => {
          const R = await scanProduct({ mode: 'teach', editId: p ? p.id : undefined });
          if (R && f.isConnected && R.looks.length) { addLooks(R.looks); drawFound(); toast(t('teach_count', { n: looksNow().length })); }
        };
        drawFound();
        if (p) $('#delProd').onclick = async () => { if (!confirm(t('delete_product_confirm', { name: p.name }))) return; await call('svc.deleteProduct', { id: p.id }); closeDialog(); toast(t('deleted')); };
        if (opts.scan && $('#psScan')) setTimeout(() => { if (f.isConnected) runScan(); }, 350); // Products → +: straight to the camera
        fl.call('svc.listSuppliers').then((sups) => { const sel = f.supplier; if (!sel) return; const cur = p ? p.supplier_id || '' : ''; sel.innerHTML = `<option value="">${t('no_supplier')}</option>` + sups.filter((x) => x.active !== 0 || x.id === cur).map((x) => `<option value="${esc(x.id)}" ${x.id === cur ? 'selected' : ''}>${esc(x.name)}</option>`).join(''); }).catch(() => {});
        window.__flProdForm = { auto: () => [...auto] }; // (tests)
      },
      async onSubmit(f) {
        const nameEn = f.nameEn.value.trim(), nameBn = f.nameBn.value.trim();
        if (!nameEn && !nameBn) fail(t('name_one_required'));
        const payload = { id: p ? p.id : undefined, nameEn, nameBn,
          price: f.price.value.trim() ? M.toPaisa(f.price.value) : 0, cost: f.cost.value.trim() ? M.toPaisa(f.cost.value) : 0,
          unit: f.unit.value.trim(), category: f.category.value.trim(), barcode: f.barcode.value.trim(),
          reorder: f.reorder.value.trim() ? M.toQty(f.reorder.value) : 0,
          loose: f.loose.checked, supplierId: f.supplier.value, pack: f.pack.value.trim() ? M.toQty(f.pack.value) : 0,
          expiry: f.expiry.value ? new Date(f.expiry.value + 'T00:00:00').getTime() : 0 };
        if (p) payload.active = f.active.checked;
        if (f._photo !== undefined) { payload.photo = f._photo; S.prodPhotos.delete(payload.id || ''); }
        if (f._looks !== undefined) payload.looks = f._looks;
        const r = await call('svc.saveProduct', payload, { quiet: true });
        // help other shops: barcode -> names / size / MRP / category to the FaceLedger catalog (when the shop shares)
        if (payload.barcode) fl.call('catalog.share', { barcode: payload.barcode, nameEn, nameBn, size: payload.unit, mrp: payload.price, category: payload.category }).catch(() => {});
        // apply any change to the on-hand count as a stock correction
        const want = f.stock.value.trim() ? M.toQty(f.stock.value) : 0;
        if (f.stock.value.trim() && want !== curStock) { try { await call('svc.adjustStock', { productId: r.id, qty: want, note: t('stock_edit') }, { quiet: true }); } catch (e) {} }
        toast(t('saved'));
      },
    });
  }

  // ================= b040: adding products — only name + price needed =================
  const ADD_UNITS = ['pcs', 'kg', 'g', 'L', 'ml', 'packet', 'dozen'];
  const isBn = (s) => /[ঀ-৿]/.test(String(s || ''));
  const STARTER = window.FLStarter || { CATS: {}, LIST: [] };
  /** "a clear object filling the square": print, edges and colour — a floor or a wall is plain. */
  function isPackPicture(cv) {
    try {
      const n = 64, c = document.createElement('canvas'); c.width = c.height = n;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(cv, 0, 0, n, n);
      const d = g.getImageData(0, 0, n, n).data, L = new Float32Array(n * n);
      let sum = 0, sum2 = 0;
      for (let i = 0; i < n * n; i++) { const y = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; L[i] = y; sum += y; sum2 += y * y; }
      let grad = 0;
      for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x; grad += Math.abs(L[i + 1] - L[i - 1]) + Math.abs(L[i + n] - L[i - n]); }
      grad /= (n - 2) * (n - 2); const sd = Math.sqrt(Math.max(0, sum2 / (n * n) - (sum / (n * n)) ** 2));
      window.__flObj = { grad: +grad.toFixed(1), sd: +sd.toFixed(1) }; // (tests)
      return grad >= 14 && sd >= 28;
    } catch (e) { return true; }
  }
  /** "Already in your products: X" — Open it / Add anyway. Resolves 'open' | 'anyway' | null (cancelled). */
  async function dupCheck(host, names, barcode) {
    let dup = null;
    try { dup = await fl.call('svc.findDuplicate', { names, barcode }); } catch (e) { dup = null; }
    if (!dup) return { go: true };
    return new Promise((resolve) => {
      const box = document.createElement('div');
      box.className = 'dup-box';
      box.innerHTML = `<span>${esc(t('already_have', { name: pname(localizeProducts([{ ...dup }])[0]) }))}</span><div class="dup-acts"><button type="button" class="outline" data-d="open">${t('open_it')}</button><button type="button" data-d="anyway">${t('add_anyway')}</button></div>`;
      const old = host.querySelector('.dup-box'); if (old) old.remove();
      host.prepend(box);
      box.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { box.remove(); resolve(b.dataset.d === 'open' ? { open: dup } : { go: true, anyway: true }); }));
    });
  }

  // ---- 1) the chooser ----
  window.__flNewProduct = () => productDialog(null, { scan: true }); // the one-pack scan with the full form (also from Type name + price)
  function addProductsChooser() {
    let last = ''; try { last = localStorage.getItem('fl.addWay') || ''; } catch (e) { /* none */ }
    const card = (k, icon, cls) => `<button type="button" class="ach ${cls || ''}${last === k ? ' last' : ''}" data-way="${k}"><span class="ach-ic">${icon}</span><span class="ach-t"><b>${t('ach_' + k)}</b><small>${t('ach_' + k + '_sub')}</small></span>${last === k ? `<i class="ach-last">${t('ach_last')}</i>` : ''}</button>`;
    openDialog({
      sheet: 'up',
      html: `<div class="sheet-body ach-sheet"><h2>${t('ach_title')}</h2><div class="muted">${t('ach_sub')}</div>
        ${card('scan', ICON.camera, 'amber-card')}
        ${card('type', li('<path d="M4 7h16M4 12h10M4 17h7"/><path d="m15 15 2 2 4-4"/>', 26))}
        ${card('pick', li('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>', 26))}
        <p class="muted ach-note">${t('ach_note')}</p>
        <div class="dlg-foot"><span></span><button type="button" data-close>${t('cancel')}</button></div></div>`,
      onOpen() {
        $$('[data-way]').forEach((b) => (b.onclick = () => {
          const w = b.dataset.way; try { localStorage.setItem('fl.addWay', w); } catch (e) { /* storage off */ }
          if (w === 'scan') scanManyDialog(); else if (w === 'type') quickAddDialog(); else starterDialog();
        }));
      },
    });
  }

  // ---- 2) type name + price ----
  function quickAddDialog(opts = {}) {
    let unit = 'pcs', added = [], customUnit = '';
    try { unit = localStorage.getItem('fl.addUnit') || 'pcs'; } catch (e) { /* none */ }
    if (!ADD_UNITS.includes(unit)) { customUnit = unit; }
    const BN_U = { g: 'গ্রাম', L: 'লিটার', ml: 'মিলি', packet: 'প্যাকেট', dozen: 'ডজন' };
    const uLabel = (u) => (I18N.getLang() === 'bn' && BN_U[u] ? BN_U[u] : unitText(u));
    const unitChips = () => ADD_UNITS.map((u) => `<button type="button" data-u="${u}" class="${u === unit ? 'on' : ''}">${esc(uLabel(u))}</button>`).join('') + `<button type="button" data-u="+" class="${customUnit && unit === customUnit ? 'on' : ''}">${customUnit && unit === customUnit ? esc(customUnit) : '+ ' + t('qa_custom')}</button>`;
    openDialog({
      sheet: 'up', noFocus: true,
      html: `<div class="sheet-body qa-body"><div class="qa-h"><h2>${t('qa_title')}</h2><span class="qa-count hidden" id="qaCount"></span></div>
        <div id="qaHost"></div>
        <label class="qa-name"><span class="lab-t">${t('qa_name')}</span><input name="nm" autocomplete="off" autocapitalize="words" enterkeyhint="next" value="${esc(opts.name || '')}"></label>
        <button type="button" class="linkish qa-hint hidden" id="qaHint"></button>
        <label class="qa-other hidden" id="qaOther"><span class="lab-t" id="qaOtherL"></span><input name="other" autocomplete="off"></label>
        <div class="qa-row"><label class="qa-price"><span class="lab-t">${t('price')}</span><span class="prwrap"><span class="cur">৳</span><input name="price" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="0"></span></label>
          <div class="qa-unit"><span class="lab-t">${t('unit')}</span><div class="unit-chips" id="qaUnits">${unitChips()}</div></div></div>
        <button type="button" class="more-tgl" id="qaMoreT">${t('more_details')} <span>▸</span></button>
        <div class="qa-more hidden" id="qaMore">
          <div class="grid2"><label>${t('cost')}<input name="cost" inputmode="decimal" placeholder="${t('optional')}"></label><label>${t('stock_on_hand')}<input name="stock" inputmode="decimal" placeholder="${t('optional')}"></label></div>
          <div class="grid2"><label>${t('reorder_at')}<input name="reorder" inputmode="decimal" placeholder="${t('optional')}"></label><label>${t('barcode')}<input name="barcode" autocomplete="off" placeholder="${t('optional')}"></label></div>
          <div class="grid2"><label>${t('category')}<input name="category" autocomplete="off" list="qaCats"><datalist id="qaCats">${(PS_CATS()).map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label><label>${t('expiry_date')}<input name="expiry" type="date"></label></div>
          <label>${t('supplier')}<select name="supplier"><option value="">${t('no_supplier')}</option></select></label>
          <label class="check sw-row"><input type="checkbox" name="loose"><span><b>${t('sold_loose')}</b><small class="muted">${t('sold_loose_hint')}</small></span></label>
          <div class="qa-photo"><span class="ps-thumb" id="qaPh"></span><button type="button" class="linkish" id="qaCam">${t('change_photo')}</button><button type="button" class="linkish" id="qaGal">${t('photo_gallery')}</button>
            <input type="file" id="qaCamIn" accept="image/*" capture="environment" hidden><input type="file" id="qaGalIn" accept="image/*" hidden></div>
        </div>
        <div class="err" id="qaErr"></div>
        <div class="qa-btns"><button type="button" class="primary big" id="qaNext">${t('qa_save_next')} ↵</button><button type="button" class="outline big" id="qaClose">${t('qa_save_close')}</button></div>
        <button type="button" class="linkish qa-scan" id="qaScan">${ICON.camera}<span>${t('qa_scan_pack')}</span></button>
        <div class="qa-just hidden" id="qaJust"><div class="flab">${t('qa_just')}</div><div id="qaJustL"></div></div>
        <div class="dlg-foot"><span></span><button type="button" data-close>${t('close')}</button></div></div>`,
      onOpen(f) {
        const nm = f.nm, other = f.other, price = f.price, err = $('#qaErr');
        let photo = '', otherOpen = false;
        const nameScript = () => (isBn(nm.value) ? 'bn' : 'en');
        const hint = () => {
          const h = $('#qaHint'), v = nm.value.trim();
          h.classList.toggle('hidden', !v || otherOpen);
          if (v) h.innerHTML = t(nameScript() === 'bn' ? 'qa_hint_bn' : 'qa_hint_en');
          $('#qaOtherL').textContent = t(nameScript() === 'bn' ? 'name_en' : 'name_bn');
        };
        nm.addEventListener('input', () => { hint(); err.textContent = ''; const d = $('#qaHost .dup-box'); if (d) d.remove(); });
        $('#qaHint').onclick = () => { otherOpen = true; $('#qaOther').classList.remove('hidden'); hint(); other.focus(); };
        $('#qaUnits').addEventListener('click', (e) => {
          const b = e.target.closest('[data-u]'); if (!b) return;
          if (b.dataset.u === '+') { const v = (prompt(t('qa_custom_unit'), customUnit) || '').trim().slice(0, 16); if (!v) return; customUnit = v; unit = v; }
          else unit = b.dataset.u;
          try { localStorage.setItem('fl.addUnit', unit); } catch (er) { /* none */ }
          $('#qaUnits').innerHTML = unitChips();
        });
        $('#qaScan').onclick = () => { closeDialog(); setTimeout(() => productDialog(null, { scan: true }), 80); };
        $('#qaMoreT').onclick = () => { const m = $('#qaMore'); m.classList.toggle('hidden'); $('#qaMoreT span').textContent = m.classList.contains('hidden') ? '▸' : '▾'; };
        fl.call('svc.listSuppliers').then((ss) => { f.supplier.innerHTML = `<option value="">${t('no_supplier')}</option>` + ss.filter((x) => x.active !== 0).map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join(''); }).catch(() => {});
        const setPhoto = async (file) => { if (!file) return; try { photo = await smallPicture(file); $('#qaPh').innerHTML = `<img src="${photo}" alt="">`; } catch (e) { toast(e.message || t('photo_failed'), 'bad'); } };
        $('#qaCam').onclick = () => $('#qaCamIn').click(); $('#qaGal').onclick = () => $('#qaGalIn').click();
        $('#qaCamIn').onchange = (e) => { setPhoto(e.target.files[0]); e.target.value = ''; };
        $('#qaGalIn').onchange = (e) => { setPhoto(e.target.files[0]); e.target.value = ''; };
        const drawJust = () => {
          $('#qaCount').classList.toggle('hidden', !added.length); $('#qaCount').textContent = t('qa_n_added', { n: digits(added.length) });
          $('#qaJust').classList.toggle('hidden', !added.length);
          $('#qaJustL').innerHTML = added.slice(-5).reverse().map((a) => `<button type="button" class="qa-j" data-pid="${esc(a.id)}"><b>${esc(a.name)}</b><span>${fmt(a.price)}${a.unit ? ' /' + esc(unitText(a.unit)) : ''}</span><i>✎</i></button>`).join('');
        };
        $('#qaJustL').addEventListener('click', async (e) => {
          const b = e.target.closest('[data-pid]'); if (!b) return;
          S.catalog = await listProductsL().catch(() => S.catalog);
          const p = (S.catalog || []).find((x) => x.id === b.dataset.pid); if (p) productDialog(p);
        });
        let busy = false;
        const save = async (close) => {
          if (busy) return; busy = true;
          try {
            const name = nm.value.trim(), o = otherOpen ? other.value.trim() : '';
            const pr = M.toPaisa(price.value);
            if (!name) { err.textContent = t('qa_need_name'); nm.focus(); return; }
            if (!(pr > 0)) { err.textContent = t('qa_need_price'); price.focus(); return; }
            const nameEn = isBn(name) ? o : name, nameBn = isBn(name) ? name : o;
            const d = await dupCheck($('#qaHost'), [nameEn, nameBn], f.barcode.value.trim());
            if (d.open) { const p = localizeProducts([{ ...d.open }])[0]; closeDialog(); setTimeout(() => productDialog((S.catalog || []).find((x) => x.id === p.id) || p), 80); return; }
            if (!d.go) return;
            const payload = { nameEn, nameBn, price: pr, unit, cost: f.cost.value.trim() ? M.toPaisa(f.cost.value) : undefined,
              reorder: f.reorder.value.trim() ? M.toQty(f.reorder.value) : undefined, barcode: f.barcode.value.trim() || undefined, category: f.category.value.trim() || PS_GUESS(nameEn, nameBn) || undefined,
              expiry: f.expiry.value ? new Date(f.expiry.value + 'T00:00:00').getTime() : undefined, supplierId: f.supplier.value || undefined, loose: f.loose.checked || undefined, photo: photo || undefined };
            if (d.anyway) payload.id = 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); // a second product with the same name
            const r = await fl.call('svc.saveProduct', payload);
            if (payload.barcode) fl.call('catalog.share', { barcode: payload.barcode, nameEn, nameBn, size: unit, mrp: pr, category: payload.category }).catch(() => {});
            if (f.stock.value.trim()) { try { await fl.call('svc.adjustStock', { productId: r.id, qty: M.toQty(f.stock.value), note: t('stock_edit') }); } catch (e) { /* stock later */ } }
            added.push({ id: r.id, name, price: pr, unit });
            window.__flQuickAdded = added.length; // (tests)
            if (close) { toast(t('qa_saved_n', { n: digits(added.length) })); closeDialog(); refreshProductsPage(); return; }
            // ready for the next one: the form is cleared, the name box keeps the focus (and the keyboard)
            for (const k of ['nm', 'other', 'price', 'cost', 'stock', 'reorder', 'barcode', 'category', 'expiry']) f[k].value = '';
            f.loose.checked = false; f.supplier.value = ''; photo = ''; $('#qaPh').innerHTML = '';
            otherOpen = false; $('#qaOther').classList.add('hidden'); hint(); err.textContent = '';
            nm.focus(); drawJust();
            showSaved(name);
          } catch (e) { err.textContent = e.message || String(e); } finally { busy = false; }
        };
        const showSaved = (name) => { const h = $('#qaHost'); h.innerHTML = `<div class="qa-ok">✓ ${esc(t('qa_saved_one', { name }))}</div>`; clearTimeout(h._t); h._t = setTimeout(() => { if (h.querySelector('.qa-ok')) h.innerHTML = ''; }, 1800); };
        // the buttons must not take the focus (and the keyboard) away from the form
        for (const id of ['#qaNext', '#qaClose']) $(id).addEventListener('pointerdown', (e) => e.preventDefault());
        $('#qaNext').onclick = () => save(false); $('#qaClose').onclick = () => save(true);
        nm.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!price.value.trim()) price.focus(); else save(false); } });
        price.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(false); } });
        other.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); price.focus(); } });
        hint(); nm.focus(); setTimeout(() => { if (document.activeElement !== nm && !f.contains(document.activeElement)) nm.focus(); }, 60);
      },
      onClose() { refreshProductsPage(); },
    });
  }
  const PS_CATS = () => [...new Set(((window.FLProductScan && window.FLProductScan.CATEGORIES) || []).map((c) => (I18N.getLang() === 'bn' ? c.bn : c.en)))];
  const PS_GUESS = (en, bn) => { try { return window.FLProductScan.guessCategory(en, bn, I18N.getLang() === 'bn' ? 'bn' : 'en'); } catch (e) { return ''; } };
  const refreshProductsPage = () => { listProductsL().then((l) => { S.catalog = l; }).catch(() => {}); if (S.tab === 'settings' && S.settingsTab === 'products') renderSettings(); renderHomeTip(); };

  // ---- 3) pick common products ----
  async function starterDialog() {
    let mine = []; try { mine = await listProductsL({ includeArchived: true }); } catch (e) { mine = []; }
    const have = new Set(mine.flatMap((p) => [p.name_en, p.name_bn, p.name_key].filter(Boolean).map((x) => String(x).toLowerCase())));
    const rows = STARTER.LIST.map((x) => ({ ...x, keys: TM.keysOf(x.en, x.bn), on: false, price: '', usual: 0, added: have.has(x.en.toLowerCase()) || have.has(x.bn.toLowerCase()) }));
    const chips = [['all', t('sp_all')], ...[...new Set(STARTER.LIST.map((x) => x.cat))].map((k) => [k, (STARTER.CATS[k] || {}).chip ? STARTER.CATS[k].chip[I18N.getLang() === 'bn' ? 1 : 0] : k])];
    let cat = 'all', q = '';
    const bnL = I18N.getLang() === 'bn';
    openDialog({
      sheet: 'up', noFocus: true,
      html: `<div class="sheet-body sp-body"><h2>${t('sp_title')}</h2>
        <div class="sbox"><svg class="sbox-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><input id="spQ" placeholder="${t('sp_search')}" autocomplete="off" inputmode="search"></div>
        <div class="sp-chips" id="spChips">${chips.map(([k, l]) => `<button type="button" data-c="${k}" class="${k === 'all' ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>
        <div class="sp-list" id="spList"></div>
        <div class="err" id="spErr"></div>
        <div class="dlg-foot sp-foot"><button type="button" data-close>${t('cancel')}</button><button type="button" class="primary" id="spAdd" disabled>${t('sp_add_n', { n: digits(0) })}</button></div></div>`,
      onOpen(f) {
        const list = $('#spList');
        const rowHtml = (r) => `<div class="sp-row${r.on ? ' on' : ''}${r.added ? ' added' : ''}" data-i="${r.id}">
          <label class="sp-ck">${r.added ? `<span class="sp-added">✓</span>` : `<input type="checkbox" ${r.on ? 'checked' : ''} aria-label="${esc(r.en)}">`}</label>
          <span class="sp-nm"><b>${esc(bnL ? r.bn : r.en)}</b><small>${esc(bnL ? r.en : r.bn)}${r.loose ? ` · ${t('sp_per', { u: unitText(r.unit) })}` : ''}</small></span>
          ${r.added ? `<span class="sp-have">${t('sp_added')}</span>` : `<span class="sp-pr"><span class="prwrap"><span class="cur">৳</span><input class="spp" inputmode="decimal" placeholder="${t('price')}" value="${r.price ? esc(locDigits(r.price)) : ''}"></span>${r.usual ? `<small class="sp-usual">${t('sp_usual')}</small>` : ''}</span>`}</div>`;
        const shown = () => rows.filter((r) => (cat === 'all' || r.cat === cat) && (!q || TM.score(q, r.keys) > 0));
        const draw = () => { const l = shown(); list.innerHTML = l.length ? l.map(rowHtml).join('') : `<div class="empty">${t('no_matches')}</div>`; };
        const count = () => { const n = rows.filter((r) => r.on).length; const b = $('#spAdd'); b.textContent = t('sp_add_n', { n: digits(n) }); b.disabled = !n; window.__flStarterOn = n; };
        const byId = (id) => rows.find((r) => r.id === id);
        list.addEventListener('change', (e) => { const row = e.target.closest('.sp-row'); if (!row || e.target.type !== 'checkbox') return; const r = byId(row.dataset.i); r.on = e.target.checked; row.classList.toggle('on', r.on); if (r.on && !r.price) { const inp = row.querySelector('.spp'); if (inp) inp.focus(); } count(); });
        list.addEventListener('input', (e) => { if (!e.target.classList.contains('spp')) return; const row = e.target.closest('.sp-row'), r = byId(row.dataset.i); r.price = e.target.value; r.usual = 0; const u = row.querySelector('.sp-usual'); if (u) u.remove(); row.classList.remove('miss'); if (r.price && !r.on) { r.on = true; row.classList.add('on'); row.querySelector('input[type=checkbox]').checked = true; count(); } });
        // a tap on the name ticks it too
        list.addEventListener('click', (e) => { const nmEl = e.target.closest('.sp-nm'); if (!nmEl) return; const cb = nmEl.closest('.sp-row').querySelector('input[type=checkbox]'); if (cb) { cb.checked = !cb.checked; cb.dispatchEvent(new Event('change', { bubbles: true })); } });
        $('#spQ').addEventListener('input', (e) => { q = e.target.value.trim(); draw(); });
        $('#spChips').addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (!b) return; cat = b.dataset.c; $$('#spChips button').forEach((x) => x.classList.toggle('on', x === b)); draw(); });
        draw(); count();
        // the usual prices from the shared FaceLedger catalog (what shops confirmed); never invented
        fl.call('catalog.prices', { items: rows.filter((r) => !r.added).map((r) => ({ en: r.base, size: r.size })) }).then((pr) => {
          let n = 0;
          for (const r of rows) { const m = pr && pr[r.base.toLowerCase() + '|' + r.size.toLowerCase()]; if (m && !r.price) { r.price = M.toInputString(m); r.usual = m; n++; } }
          if (n && f.isConnected) draw();
        }).catch(() => {});
        $('#spAdd').onclick = async () => {
          const pick = rows.filter((r) => r.on);
          const miss = pick.filter((r) => !(M.toPaisa(r.price) > 0));
          if (miss.length) {
            $('#spErr').textContent = t('sp_need_price', { n: digits(miss.length) });
            cat = 'all'; q = ''; $('#spQ').value = ''; $$('#spChips button').forEach((x) => x.classList.toggle('on', x.dataset.c === 'all')); draw();
            for (const r of miss) { const el = list.querySelector(`.sp-row[data-i="${r.id}"]`); if (el) el.classList.add('miss'); }
            const first = list.querySelector('.sp-row.miss'); if (first) { first.scrollIntoView({ block: 'center' }); const i = first.querySelector('.spp'); if (i) i.focus(); }
            return;
          }
          const items = pick.map((r) => ({ nameEn: r.en, nameBn: r.bn, price: M.toPaisa(r.price), unit: r.unit, loose: r.loose, category: (STARTER.CATS[r.cat] || {})[bnL ? 'bn' : 'en'] }));
          $('#spAdd').disabled = true;
          try {
            const res = await call('svc.addProducts', { items }, { quiet: true });
            closeDialog();
            toast(t('sp_done', { n: digits(res.added.length) }));
            refreshProductsPage();
          } catch (e) { $('#spErr').textContent = e.message; $('#spAdd').disabled = false; }
        };
      },
    });
  }

  // ---- 4) scan many in a row ----
  function codeReader() {
    let det = null, reader = null, cv = null, cx = null;
    if ('BarcodeDetector' in window) { try { det = new window.BarcodeDetector(); } catch (e) { det = null; } }
    if (!det && window.ZXing) { const Z = window.ZXing, F = Z.BarcodeFormat, h = new Map(); h.set(Z.DecodeHintType.POSSIBLE_FORMATS, [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.ITF, F.QR_CODE]); reader = new Z.MultiFormatReader(); reader.setHints(h); cv = document.createElement('canvas'); cx = cv.getContext('2d', { willReadFrequently: true }); }
    return async (video) => {
      if (window.__flAddCode !== undefined) { const v = typeof window.__flAddCode === 'function' ? window.__flAddCode() : window.__flAddCode; return v || ''; }
      if (!video.videoWidth) return '';
      try {
        if (det) { const r = await det.detect(video); return r && r[0] && r[0].rawValue ? String(r[0].rawValue).trim() : ''; }
        if (reader) { const Z = window.ZXing, k = Math.min(1, 960 / video.videoWidth); cv.width = Math.round(video.videoWidth * k); cv.height = Math.round(video.videoHeight * k); cx.drawImage(video, 0, 0, cv.width, cv.height); const res = reader.decodeWithState(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(cv)))); return res && res.getText() ? String(res.getText()).trim() : ''; }
      } catch (e) { /* nothing readable */ }
      return '';
    };
  }
  async function scanManyDialog(o = {}) {
    if (!o.noCamera && !(await cameraReason())) return;
    let stream = null, stop = false, timer = null, last = { code: '', at: 0 };
    const added = [];
    let needs = []; try { needs = await fl.call('svc.needsList'); } catch (e) { needs = []; }
    const frames = new Map(); // needs-name id -> the full picture (read only when tapped)
    openDialog({
      sheet: 'up', noFocus: true,
      html: `<div class="sheet-body sm-body"><div class="smh"><h2>${t('sm_title')}</h2><button type="button" class="primary sm-done" id="smDone">${t('done')}</button></div>
        <div class="sm-cam${o.noCamera ? ' hidden' : ''}"><video playsinline muted poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" disablepictureinpicture></video><div class="sm-frame"></div><div class="sm-hint">${t('sm_hint')}</div></div>
        <div class="sell-bar hidden" id="smBar"></div>
        <div class="sm-count" id="smCount"></div>
        <button type="button" class="outline sm-shot${o.noCamera ? ' hidden' : ''}" id="smShot">${ICON.camera}<span>${t('sm_no_code')}</span></button>
        <div class="sm-list" id="smList"></div></div>`,
      onOpen(f) {
        const video = f.querySelector('video'), bar = $('#smBar'), read = codeReader();
        let barT = null;
        const showBar = (html, kind, undo) => { clearTimeout(barT); bar.className = 'sell-bar ' + kind; bar.innerHTML = `<span class="sb-msg">${html}</span>${undo ? `<button type="button" class="sb-undo">${t('undo')}</button>` : ''}`; if (undo) bar.querySelector('.sb-undo').onclick = () => { bar.classList.add('hidden'); undo(); }; barT = setTimeout(() => bar.classList.add('hidden'), 3000); };
        const draw = () => {
          $('#smCount').innerHTML = `<span class="ok">${t('sm_added', { n: digits(added.length) })}</span> · <span class="need">${t('sm_needs', { n: digits(needs.length) })}</span>`;
          $('#smList').innerHTML = needs.map((x) => `<button type="button" class="smr need" data-n="${esc(x.id)}">${x.photo ? `<img src="${x.photo}" alt="">` : '<span class="pph">?</span>'}<span><b>${esc(x.nameEn || x.nameBn || t('sm_needs_name'))}</b><small class="mono">${esc(x.barcode || t('sm_no_code_short'))}</small></span><i>›</i></button>`).join('')
            + added.slice().reverse().map((x) => `<div class="smr ok"><span class="pph">✓</span><span><b>${esc(x.name)}</b><small>${fmt(x.price)} · ${t('sm_found')}</small></span></div>`).join('');
          window.__flScanMany = { added: added.length, needs: needs.length }; // (tests)
        };
        const grab = () => { if (window.__flScanFrame) { const c = window.__flScanFrame(); if (c) return c; } if (!video.videoWidth) return null; const c = document.createElement('canvas'); const side = Math.min(video.videoWidth, video.videoHeight); c.width = c.height = Math.min(720, side); c.getContext('2d').drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, c.width, c.height); return c; };
        const buzz = () => { try { if (navigator.vibrate) navigator.vibrate(30); } catch (e) { /* none */ } };
        const toNeeds = async (code, extra = {}) => {
          const pic = grab(), ok = pic && isPackPicture(pic); // never a photo with no product in it
          const r = await fl.call('svc.needsAdd', { barcode: code, photo: ok ? productPhoto(pic) : '', ...extra });
          if (!r.dup) { needs = await fl.call('svc.needsList'); if (ok) frames.set(r.id, pic); }
          showBar(esc(t('sm_need_bar', { code: code || '—' })), 'gray'); draw();
        };
        const onCode = async (raw) => {
          const code = M.bnToAsciiDigits(raw);
          if (code === last.code && Date.now() - last.at < 2000) return; // the same pack still in view
          last = { code, at: Date.now() };
          let info = null; try { info = await fl.call('svc.barcodeInfo', { code }); } catch (e) { info = null; }
          if (info && info.product) { const p = localizeProducts([{ ...info.product }])[0]; showBar(esc(t('already_have', { name: p.name })), 'gray'); return; }
          let k = info && info.memory;
          if (!k || !(k.name_en || k.name_bn || k.name)) { try { k = await fl.call('catalog.lookup', { code }); } catch (e) { k = null; } }
          if (k && (k.name_en || k.name_bn || k.name) && k.price > 0) {
            const en = k.name_en || (!isBn(k.name) ? k.name : ''), bn = k.name_bn || (isBn(k.name) ? k.name : '');
            const pic = grab(), ph = pic && isPackPicture(pic) ? productPhoto(pic) : undefined;
            const res = await call('svc.addProducts', { items: [{ nameEn: en, nameBn: bn, price: k.price, unit: k.unit || 'pcs', category: k.category, barcode: code, photo: ph }] }, { quiet: true });
            if (!res.added.length) { showBar(esc(t('already_have', { name: en || bn })), 'gray'); return; }
            const item = { id: res.added[0], name: I18N.getLang() === 'bn' ? bn || en : en || bn, price: k.price };
            added.push(item); buzz(); draw();
            showBar(`✓ ${esc(t('sm_found_bar', { name: item.name, price: fmt(k.price) }))}`, 'ok', async () => { await fl.call('svc.deleteProduct', { id: item.id }); added.splice(added.indexOf(item), 1); draw(); });
          } else await toNeeds(code, k ? { nameEn: k.name_en || '', nameBn: k.name_bn || '', unit: k.unit || '', category: k.category || '' } : {});
        };
        const tick = async () => {
          if (stop) return;
          try { const c = await read(video); if (c && !stop) await onCode(c); } catch (e) { /* keep going */ }
          timer = setTimeout(tick, 150);
        };
        if (!o.noCamera) (async () => {
          try {
            if (!window.__flScanFrame && window.__flAddCode === undefined) { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); if (stop) { stream.getTracks().forEach((x) => x.stop()); return; } video.srcObject = stream; await video.play(); }
          } catch (e) { toast(t('scan_no_camera'), 'bad'); }
          S.scanPause = true; applyCameras(); tick();
        })();
        $('#smShot').onclick = async () => { const pic = grab(); if (!pic || !isPackPicture(pic)) { showBar(esc(t('ps_no_pack')), 'gray'); return; } await toNeeds(''); };
        $('#smList').addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (b) needsForm(b.dataset.n); });
        const needsForm = (id) => {
          const x = needs.find((n) => n.id === id); if (!x) return;
          const host = document.createElement('div'); host.className = 'lim-wrap';
          host.innerHTML = `<div class="lim-sheet nf"><h3>${t('nf_title')}</h3><div class="nf-top">${x.photo ? `<img src="${x.photo}" alt="">` : ''}<small class="mono">${esc(x.barcode || '')}</small></div>
            <div class="nf-chips" id="nfChips">${frames.get(id) || x.photo ? `<span class="muted">${t('nf_reading')}</span>` : ''}</div>
            <label><span class="lab-t">${t('qa_name')}</span><input id="nfName" autocomplete="off" value="${esc(x.nameEn || x.nameBn || '')}"></label>
            <label><span class="lab-t">${t('price')}</span><span class="prwrap"><span class="cur">৳</span><input id="nfPrice" inputmode="decimal" placeholder="0"></span></label>
            <div class="err" id="nfErr"></div>
            <button type="button" class="primary big" id="nfSave">${t('nf_save_next')}</button><button type="button" class="linkish" id="nfLater">${t('nf_later')}</button></div>`;
          f.appendChild(host);
          const close = () => host.remove();
          host.querySelector('#nfLater').onclick = close;
          host.addEventListener('click', (e) => { if (e.target === host) close(); });
          // the pack reader runs now (only for the item tapped), so scanning stays fast
          (async () => {
            const READ = window.FLPackReader, PS = window.FLProductScan;
            const chipsEl = host.querySelector('#nfChips');
            if (!READ || !READ.available() || !(frames.get(id) || x.photo)) { chipsEl.innerHTML = ''; return; }
            let cv = frames.get(id);
            if (!cv) { const img = new Image(); img.src = x.photo; await img.decode().catch(() => {}); cv = document.createElement('canvas'); cv.width = img.naturalWidth || 1; cv.height = img.naturalHeight || 1; cv.getContext('2d').drawImage(img, 0, 0); }
            let lines = [];
            let en = [], bn = [];
            try { en = await READ.lines(cv, 'eng'); } catch (e) { engNotReady(e); }
            try { bn = await READ.lines(cv, 'ben'); } catch (e) { /* none */ }
            lines = en.concat(bn);
            if (!host.isConnected) return;
            const c = PS.candidates(lines);
            const chips = [...(c.en || []), ...(c.bn || [])].slice(0, 8);
            chipsEl.innerHTML = chips.length ? chips.map((ch) => `<button type="button" class="nf-chip">${esc(ch.text)}</button>`).join('') : `<span class="muted">${t('nf_none')}</span>`;
            chipsEl.querySelectorAll('.nf-chip').forEach((b) => (b.onclick = () => { const i = host.querySelector('#nfName'); i.value = (i.value.trim() ? i.value.trim() + ' ' : '') + b.textContent; b.classList.add('on'); }));
            if (READ.rest) READ.rest();
          })();
          host.querySelector('#nfSave').onclick = async () => {
            const name = host.querySelector('#nfName').value.trim(), pr = M.toPaisa(host.querySelector('#nfPrice').value);
            if (!name) { host.querySelector('#nfErr').textContent = t('qa_need_name'); return; }
            if (!(pr > 0)) { host.querySelector('#nfErr').textContent = t('qa_need_price'); return; }
            const en = isBn(name) ? x.nameEn : name, bn = isBn(name) ? name : x.nameBn;
            try {
              const res = await call('svc.addProducts', { items: [{ nameEn: en, nameBn: bn, price: pr, unit: x.unit || 'pcs', category: x.category || PS_GUESS(en, bn), barcode: x.barcode || undefined, photo: x.photo || undefined }] }, { quiet: true });
              if (!res.added.length) { host.querySelector('#nfErr').textContent = t('already_have', { name }); return; }
              if (x.barcode) fl.call('catalog.share', { barcode: x.barcode, nameEn: en, nameBn: bn, size: x.unit, mrp: pr, category: x.category }).catch(() => {});
              await fl.call('svc.needsRemove', { id }); frames.delete(id);
              needs = await fl.call('svc.needsList'); added.push({ id: res.added[0], name, price: pr }); draw(); close();
              if (needs.length) needsForm(needs[0].id); // next one
            } catch (e) { host.querySelector('#nfErr').textContent = e.message; }
          };
          setTimeout(() => host.querySelector(x.nameEn || x.nameBn ? '#nfPrice' : '#nfName').focus(), 50);
        };
        f._needsForm = needsForm;
        $('#smDone').onclick = () => {
          if (!needs.length) { closeDialog(); return; }
          const host = document.createElement('div'); host.className = 'lim-wrap';
          host.innerHTML = `<div class="lim-sheet"><h3>${t('sm_left_q', { n: digits(needs.length) })}</h3><button type="button" class="primary big" id="smNow">${t('sm_finish_now')}</button><button type="button" class="outline big" id="smLater">${t('sm_later')}</button></div>`;
          f.appendChild(host);
          host.querySelector('#smNow').onclick = () => { host.remove(); needsForm(needs[0].id); };
          host.querySelector('#smLater').onclick = () => { host.remove(); closeDialog(); };
        };
        draw();
        window.__flScanManyNeeds = (id) => needsForm(id || (needs[0] && needs[0].id)); // (tests)
      },
      onClose() { stop = true; clearTimeout(timer); if (stream) stream.getTracks().forEach((x) => x.stop()); S.scanPause = false; applyCameras(); refreshProductsPage(); },
    });
  }
  /** Products → "Needs name": the packs scanned with an unknown barcode, named one by one. */
  async function needsNameDialog() {
    let needs = []; try { needs = await fl.call('svc.needsList'); } catch (e) { needs = []; }
    if (!needs.length) return;
    await scanManyDialog({ noCamera: true });
    setTimeout(() => window.__flScanManyNeeds && window.__flScanManyNeeds(), 300);
  }

  // ---------- sell by taka (loose goods) ----------
  /** "= 111 ml" / "= 0.25 kg": ml and g as whole numbers; a litre under 1 shown in ml. */
  function looseQtyText(q, unit) {
    const u = String(unit || '').trim().toLowerCase(), n = Number(q) || 0;
    const num = (v, d) => locDigits(String(Number(v.toFixed(d))));
    if (/^(l|ltr|litre|liter|লিটার)$/.test(u)) return n < 1 ? `${num(Math.round(n * 1000), 0)} ml` : `${num(n, 2)} L`;
    if (/^(ml|মিলি)$/.test(u)) return `${num(Math.round(n), 0)} ml`;
    if (/^(g|gm|gram|গ্রাম)$/.test(u)) return `${num(Math.round(n), 0)} g`;
    if (/^(kg|kgs|কেজি)$/.test(u)) return `${num(n, 3)} kg`;
    return `${num(n, 3)}${u ? ' ' + unitText(unit) : ''}`;
  }
  /** The last way each loose product was sold (by quantity / by taka, and the taka), remembered on this phone. */
  function looseMem(pid, mode, taka) {
    let all = {};
    try { all = JSON.parse(localStorage.getItem('fl.looseMode') || '{}') || {}; } catch (e) { all = {}; }
    if (mode === undefined) return all[pid] || null;
    all[pid] = { mode, taka: taka || (all[pid] && all[pid].taka) || 0 };
    try { localStorage.setItem('fl.looseMode', JSON.stringify(all)); } catch (e) { /* storage off */ }
    return all[pid];
  }
  /** "তেল 20" / "20 oil" / "তেল ২০" → { name: 'তেল', paisa: 2000 }; null when there is no amount. */
  function takaQuery(q) {
    const a = M.bnToAsciiDigits(String(q || '').trim()).replace(/[৳]/g, ' ').replace(/\s+/g, ' ').trim();
    let m = /^(.*?[^\d\s.].*?)\s+(\d{1,5}(?:\.\d{1,2})?)\s*(?:tk|taka|টাকা)?$/i.exec(a) || null, name, v;
    if (m) { name = m[1]; v = m[2]; } else { m = /^(\d{1,5}(?:\.\d{1,2})?)\s*(?:tk|taka|টাকা)?\s+(.*[^\d\s.].*)$/i.exec(a); if (m) { v = m[1]; name = m[2]; } }
    if (!m) return null;
    const paisa = Math.round(Number(v) * 100);
    return paisa > 0 && name.trim().length >= 2 ? { name: name.trim(), paisa } : null;
  }

  // ---------- baki limit ----------
  const shopLimit = () => Math.max(0, Number(((S.settings && S.settings.credit) || {}).defaultLimit) || 0);
  /** The customer's own limit, else the shop's default (paisa; 0 = no limit). */
  const limitOf = (c) => (c && Number(c.credit_limit) > 0 ? Number(c.credit_limit) : shopLimit());
  const overLimit = (c) => { const l = limitOf(c); return l > 0 && (c.due || 0) > l; };
  /** The "Over baki limit" sheet, drawn over the Sell sheet (the bill stays as it is underneath). */
  function limitSheet(f, lim, on) {
    const old = f.querySelector('.lim-wrap'); if (old) old.remove();
    const w = document.createElement('div');
    w.className = 'lim-wrap';
    w.innerHTML = `<div class="lim-sheet" role="alertdialog" aria-labelledby="limH"><h3 id="limH">${t('over_limit_title', { name: esc(lim.name || '') })}</h3>
      <div class="lim-rows"><div><span>${t('lim_owes')}</span><b>${fmt(lim.owes)}</b></div><div><span>${t('lim_this_sale')}</span><b class="plus">+${fmt(lim.add)}</b></div><div><span>${t('lim_limit')}</span><b>${fmt(lim.limit)}</b></div></div>
      <p class="lim-after">${t('lim_after', { after: fmt(lim.after), over: fmt(lim.over) })}</p>
      <button type="button" class="navy big" id="limCash">${t('take_cash')}</button>
      <button type="button" class="outline big" id="limAny" ${lim.blocked ? 'disabled' : ''}>${t('give_baki_anyway')}</button>
      ${lim.blocked ? `<small class="muted lim-block">${t('lim_owner_only')}</small>` : ''}
      <button type="button" class="linkish" id="limBack">${t('back')}</button></div>`;
    f.appendChild(w);
    const close = () => w.remove();
    w.querySelector('#limCash').onclick = () => { close(); on.cash(); };
    w.querySelector('#limAny').onclick = () => { if (lim.blocked) return; close(); on.anyway(); };
    w.querySelector('#limBack').onclick = close;
    w.addEventListener('click', (e) => { if (e.target === w) close(); });
  }

  // ================= b037: suppliers (dena), buy on credit, reorder list, close the day =================
  const PAY_METHODS = ['cash', 'bkash', 'nagad', 'rocket', 'bank'];
  const methodName = (m) => { const k = 'm_' + (m || 'cash'); const v = t(k); return v === k ? t('m_other') : v; };
  const DAY_MS = 86400000;
  const bdDay = (ts = Date.now()) => new Date(ts + 6 * 3600e3).toISOString().slice(0, 10);
  const dayStart = (day) => Date.parse(day + 'T00:00:00Z') - 6 * 3600e3;
  const fmtDayKey = (day, o = { day: 'numeric', month: 'short', year: 'numeric' }) => fmtDate(dayStart(day) + 12 * 3600e3, o);
  const unitShort = (u) => (u ? ' ' + esc(unitText(u)) : '');
  const qtyFmt = (q) => locDigits(Number(Number(q).toFixed(3)));
  // a row of method chips (Cash · bKash · Nagad · Rocket · Bank) with the choice in a hidden "method" input
  const methodPick = (sel = 'cash', name = 'method') => `<div class="mpick" role="radiogroup" aria-label="${t('method')}"><input type="hidden" name="${name}" value="${esc(sel)}">${PAY_METHODS.map((m) => `<button type="button" role="radio" aria-checked="${m === sel}" data-m="${m}" class="${m === sel ? 'on' : ''}">${t('m_' + m)}</button>`).join('')}</div>`;
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.mpick button[data-m]'); if (!b) return;
    const box = b.closest('.mpick'), inp = box.querySelector('input');
    box.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
    inp.value = b.dataset.m; inp.dispatchEvent(new Event('input', { bubbles: true }));
  });

  async function setSuppliers(body) {
    let list = [];
    try { list = await fl.call('svc.listSuppliers'); } catch (e) { body.innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
    const active = list.filter((s) => s.active !== 0);
    const total = active.reduce((s, x) => s + Math.max(0, x.owed), 0);
    body.innerHTML = `<div class="prod-head"><h2>${t('set_suppliers')}</h2>${can('product.manage') ? `<button class="primary" id="addSup">+ ${t('add_supplier')}</button>` : ''}</div>
      ${active.length ? `<div class="dena-total"><span>${t('total_dena')}</span><b class="${total > 0 ? 'plus' : ''}">${fmt(total)}</b></div>` : `<p class="muted">${t('suppliers_hint')}</p>`}
      ${!active.length ? `<div class="empty">${t('no_suppliers_yet')}</div>` : `<div class="sup-list">
        ${active.map((s) => `<button type="button" class="sup-row" data-sup="${esc(s.id)}"><span class="av sm">${esc(initials(s.name))}</span>
          <span class="sup-m"><b>${esc(s.name)}</b><small class="muted">${esc([s.visit, s.phone].filter(Boolean).join(' · ')) || '&nbsp;'}</small></span>
          <span class="sup-r">${s.owed > 0 ? `<b class="plus">${fmt(s.owed)}</b><small class="muted">${t('dena')}</small>` : `<small class="muted">${t('no_dena')}</small>`}</span><i class="chev">›</i></button>`).join('')}</div>`}`;
    const as = $('#addSup'); if (as) as.onclick = () => supplierDialog(null);
    body.querySelectorAll('[data-sup]').forEach((r) => (r.onclick = () => supplierLedger(r.dataset.sup)));
  }

  function supplierDialog(s, after) {
    openDialog({
      html: `<h2>${s ? t('edit_supplier') : t('add_supplier')}</h2>
        <label>${t('supplier_name')}<input name="name" value="${s ? esc(s.name) : ''}" autocomplete="off"></label>
        <label>${t('phone')}<input name="phone" inputmode="tel" value="${s ? esc(s.phone || '') : ''}" autocomplete="off" placeholder="01XXXXXXXXX"></label>
        <label>${t('visit_note')}<input name="visit" value="${s ? esc(s.visit || '') : ''}" autocomplete="off" placeholder="${t('visit_note_ph')}"></label>
        <label>${t('notes')}<input name="notes" value="${s ? esc(s.notes || '') : ''}" autocomplete="off"></label>
        <div class="err"></div>
        <div class="dlg-foot">${s ? `<button type="button" class="danger ghost" id="delSup">${t('delete')}</button>` : '<span></span>'}<div><button type="button" class="ghost" data-close>${t('cancel')}</button><button class="primary">${t('save')}</button></div></div>`,
      onOpen() {
        if (s) $('#delSup').onclick = async () => { if (!confirm(t('delete_supplier_confirm', { name: s.name }))) return; await call('svc.deleteSupplier', { id: s.id }); closeDialog(); toast(t('deleted')); refreshSupPage(); };
      },
      async onSubmit(f) {
        if (!f.name.value.trim()) fail(t('name_required'));
        const r = await call('svc.saveSupplier', { id: s ? s.id : undefined, name: f.name.value.trim(), phone: f.phone.value.trim(), visit: f.visit.value.trim(), notes: f.notes.value.trim() }, { quiet: true });
        toast(t('saved'));
        if (after) setTimeout(() => after(r.id), 60); else if (s) setTimeout(() => supplierLedger(s.id), 60); else refreshSupPage();
      },
    });
  }
  const refreshSupPage = () => { if (S.tab === 'settings' && ['suppliers', 'reorder'].includes(S.settingsTab)) renderSettings(); refreshReorderBadge(); };

  /** What one ledger row says: "Bought · 3 items · stock +25" / "Paid · bKash". */
  function supRowText(e) {
    if (e.type === 'purchase') {
      const n = (e.items || []).length, q = (e.items || []).reduce((s, i) => s + (Number(i.qty) || 0), 0);
      return { title: t('sup_bought', { n: digits(n), q: qtyFmt(q) }), sub: (e.items || []).map((i) => i.name).slice(0, 3).join(', ') + ((e.items || []).length > 3 ? '…' : ''), amt: e.total, sign: '+' };
    }
    if (e.type === 'payment') return { title: t('sup_paid', { m: methodName(e.method) }), sub: e.note || '', amt: e.amount, sign: '−' };
    if (e.type === 'return') return { title: t('tx_return'), sub: e.note || '', amt: e.amount, sign: '−' };
    return { title: t('tx_void'), sub: e.note || '', amt: null, sign: '' };
  }

  async function supplierLedger(id) {
    let d;
    try { d = await fl.call('svc.getSupplier', { id }); } catch (e) { toast(e.message, 'bad'); return; }
    const s = d.supplier, voided = new Set(d.voided || []);
    const owed = Math.max(0, d.owed);
    openDialog({
      wide: true, sheet: 'up',
      html: `<div class="sup-page sheet-body">
        <div class="sup-h">${can('product.manage') ? `<button type="button" class="linkish" id="editSup">${t('edit')}</button>` : ''}</div>
        <section class="dena-card"><div class="dc-top"><span class="dc-name">${esc(s.name)}</span>${s.phone ? `<span class="dc-ph">${esc(s.phone)}</span>` : ''}</div>
          <span class="dc-lab">${t('you_owe_dena')}</span><b class="dc-amt">${fmt(owed)}</b>
          ${d.nextDue && owed > 0 ? `<span class="dc-due${d.nextDue < Date.now() ? ' late' : ''}">${t('next_due', { date: fmtDate(d.nextDue, { day: 'numeric', month: 'short' }) })}</span>` : ''}
          ${s.visit || s.notes ? `<span class="dc-note">${esc(s.visit || s.notes)}</span>` : ''}</section>
        <div class="sup-btns">${can('purchase.create') ? `<button type="button" class="amber big" id="buyCr">+ ${t('buy_on_credit')}</button>` : ''}${can('payment.create') ? `<button type="button" class="outline big" id="paySup">${t('pay_supplier')}</button>` : ''}</div>
        <div class="info-box">${t('buy_info')}</div>
        <div class="sec sup-kh" id="supKh"><div class="hv-skel"><i></i><b></b></div></div>
        <div class="dlg-foot"><span></span><button type="button" data-close>${t('close')}</button></div></div>`,
      onOpen() {
        const es = $('#editSup'); if (es) es.onclick = () => supplierDialog(s);
        const b = $('#buyCr'); if (b) b.onclick = () => buyDialog(s);
        const p = $('#paySup'); if (p) p.onclick = () => paySupplierDialog(s, owed);
        loadSupplierTable(s, d.ledger, voided, owed);
      },
    });
  }

  /** One history row: what it was, and (for the owner / manager) Edit or Void, each with a confirmation. */
  function supEntryDialog(s, e, voided, owed) {
    if (!e) return;
    const x = supRowText(e);
    const items = e.type === 'purchase' ? `<table class="ledger"><tbody>${(e.items || []).map((i) => `<tr><td>${esc(i.name)}<br><small class="muted">${qtyFmt(i.qty)}${unitShort(i.unit)} × ${fmt(i.cost)}</small></td><td class="num">${fmt(Math.round(i.qty * i.cost))}</td></tr>`).join('')}</tbody></table>
      <div class="sumrow"><span>${t('total')}</span><b>${fmt(e.total)}</b></div><div class="sumrow"><span>${t('paid_now')}${e.paid ? ' · ' + methodName(e.method) : ''}</span><b>${fmt(e.paid || 0)}</b></div><div class="sumrow"><span>${t('added_to_dena')}</span><b class="plus">${fmt(e.total - (e.paid || 0))}</b></div>${e.due_at ? `<div class="sumrow"><span>${t('due_date')}</span><b>${fmtDate(e.due_at, { day: 'numeric', month: 'short', year: 'numeric' })}</b></div>` : ''}`
      : `<div class="sumrow"><span>${t('amount')}</span><b class="minus">${fmt(e.amount)}</b></div><div class="sumrow"><span>${t('method')}</span><b>${methodName(e.method)}</b></div>`;
    const canFix = !voided && can('entry.void') && (e.type === 'purchase' || e.type === 'payment');
    openDialog({
      html: `<h2>${esc(x.title)}</h2><div class="muted">${esc(s.name)} · ${fmtDate(e.created_at)}</div>
        ${voided ? `<div class="chip warn" style="margin:8px 0">${t('voided')}</div>` : ''}
        ${items}${e.note ? `<p class="muted">${esc(e.note)}</p>` : ''}
        <div class="err"></div>
        <div class="dlg-foot">${canFix ? `<button type="button" class="danger ghost" id="seVoid">${t('void')}</button>` : '<span></span>'}<div>${canFix ? `<button type="button" id="seEdit">${t('edit')}</button>` : ''}<button type="button" data-close>${t('close')}</button></div></div>`,
      onOpen() {
        if (!canFix) return;
        $('#seEdit').onclick = () => { if (!confirm(t('sup_edit_confirm'))) return; if (e.type === 'purchase') buyDialog(s, { edit: e }); else paySupplierDialog(s, owed + e.amount, e); };
        $('#seVoid').onclick = async () => {
          if (!confirm(e.type === 'purchase' ? t('sup_void_buy_confirm', { q: digits((e.items || []).length) }) : t('sup_void_pay_confirm'))) return;
          try { await call('svc.voidPurchase', { purchaseId: e.id, reason: t('voided') }, { quiet: true }); } catch (er) { $('.err').textContent = er.message; return; }
          toast(t('voided')); supplierLedger(s.id); refreshReorderBadge();
        };
      },
    });
  }

  function paySupplierDialog(s, owed, edit) {
    openDialog({
      html: `<h2>${t('pay_supplier')}</h2><div class="muted">${esc(s.name)} · ${t('you_owe_dena')} ${amt(Math.max(0, owed))}</div>
        <label>${t('amount')}<input name="amount" inputmode="decimal" value="${edit ? esc(M.toInputString(edit.amount)) : owed > 0 ? esc(M.toInputString(owed)) : ''}" autocomplete="off"></label>
        <div class="flab">${t('method')}</div>${methodPick(edit ? edit.method || 'cash' : 'cash')}
        <small class="muted mp-hint" id="mpHint"></small>
        <label>${t('note')}<input name="note" autocomplete="off" value="${edit ? esc(edit.note || '') : ''}"></label>
        <div class="sumrow"><span>${t('dena_after')}</span><b id="pAfter"></b></div>${foot(t('save'))}`,
      onOpen(f) {
        const upd = () => { const a = M.toPaisa(f.amount.value) || 0; $('#pAfter').textContent = fmt(Math.max(0, owed - a)); $('#mpHint').textContent = f.method.value === 'cash' ? t('cash_out_hint') : t('not_drawer_hint'); };
        f.addEventListener('input', upd); upd();
      },
      async onSubmit(f) {
        const amount = M.toPaisa(f.amount.value);
        if (!amount || amount <= 0) fail(t('bad_number'));
        if (edit) await call('svc.editPurchase', { purchaseId: edit.id, amount, note: f.note.value, method: f.method.value }, { quiet: true });
        else await call('svc.paySupplier', { supplierId: s.id, amount, note: f.note.value, method: f.method.value }, { quiet: true });
        toast(t('saved'));
        setTimeout(() => supplierLedger(s.id), 60);
      },
    });
  }

  /**
   * Buy on credit: pick products (search and quick picks, like Sell), qty and buying price each, an optional
   * due date and what was paid now (0 = all on credit). Stock goes up, cost prices become these buying
   * prices, and the unpaid part is added to the supplier's dena.
   */
  async function buyDialog(s, opts = {}) {
    if (!S.catalog) { try { S.catalog = await listProductsL(); } catch (e) { S.catalog = []; } }
    let picks = { top: [], stock: {} };
    try { picks = await fl.call('svc.sellPicks', { days: 30, limit: 12 }); } catch (e) { /* none */ }
    const byPid = (id) => (S.catalog || []).find((x) => x.id === id) || null;
    const edit = opts.edit || null;
    let lines = (edit ? edit.items : opts.items || []).map((i) => ({ pid: i.product_id || i.productId || '', name: i.name, qty: Number(i.qty) || 1, cost: i.cost != null ? i.cost : ((byPid(i.product_id || i.productId) || {}).cost || 0), unit: i.unit || ((byPid(i.product_id || i.productId) || {}).unit || '') }));
    let paidTouched = !!edit;
    openDialog({
      wide: true, sheet: 'up', noFocus: true,
      html: `<div class="buy-body sheet-body"><h2>${edit ? t('edit_purchase') : t('buy_on_credit')}</h2><div class="muted">${esc(s.name)}</div>
        <div class="sbox buy-s"><svg class="sbox-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><input id="bSearch" placeholder="${t('sell_search')}" autocomplete="off" inputmode="search" enterkeyhint="search"><button type="button" class="sclear hidden" id="bClear" aria-label="${t('clear')}">✕</button></div>
        <div id="bPick" class="pick-area"></div>
        <div class="buy-lines" id="bLines"></div>
        <div class="grid2"><label>${t('due_date')} <small class="muted">(${t('optional')})</small><input name="due" type="date" value="${edit && edit.due_at ? toDateInput(edit.due_at) : ''}"></label>
          <label>${t('paid_now')}<input name="paid" inputmode="decimal" placeholder="0" value="${edit && edit.paid ? esc(M.toInputString(edit.paid)) : ''}" autocomplete="off"></label></div>
        <small class="muted">${t('paid_now_hint')}</small>
        <div id="bMeth" class="${edit && edit.paid ? '' : 'hidden'}"><div class="flab">${t('paid_by')}</div>${methodPick(edit ? edit.method || 'cash' : 'cash')}</div>
        <div class="buy-sum"><div class="sumrow"><span>${t('total')}</span><b id="bTotal">${fmt(0)}</b></div>
          <div class="sumrow"><span>${t('added_to_dena')}</span><b id="bOwe" class="plus">${fmt(0)}</b></div></div>
        <div class="info-box">${t('buy_info')}</div>
        <label>${t('note')}<input name="note" autocomplete="off" value="${edit ? esc(edit.note || '') : ''}"></label>
        ${foot(t('save'))}</div>`,
      onOpen(f) {
        const inp = $('#bSearch'), area = $('#bPick'), box = $('#bLines'), clr = $('#bClear');
        const total = () => lines.reduce((t0, l) => t0 + M.lineTotal(l.qty, l.cost), 0);
        const recalc = () => {
          const tot = total();
          const paid = Math.min(tot, M.toPaisa(f.paid.value) || 0);
          $('#bTotal').textContent = fmt(tot); $('#bOwe').textContent = fmt(Math.max(0, tot - paid));
          $('#bMeth').classList.toggle('hidden', !(paid > 0));
        };
        const lineHtml = (l, i) => {
          const p = byPid(l.pid), stk = p && Object.prototype.hasOwnProperty.call(picks.stock, p.id) ? Number(picks.stock[p.id]) : null;
          return `<div class="bl" data-i="${i}"><div class="bl-top">${prodPic(p, l.name, 'qs th40')}<span class="bl-nm"><b>${esc(l.name)}</b><small class="muted">${stk != null ? t('stock_n', { n: qtyFmt(stk) }) + ' → ' + qtyFmt(stk + l.qty) : t('to_stock', { q: qtyFmt(l.qty) })}</small></span><button type="button" class="x bl-x" aria-label="${t('remove')}">✕</button></div>
            <div class="bl-row"><label class="bl-q">${t('qty')}<span class="ci-step"><button type="button" class="stp minus">−</button><input class="bq" inputmode="decimal" value="${qtyFmt(l.qty)}"><button type="button" class="stp plus">+</button></span></label>
            <label class="bl-c">${t('buying_price')}${l.unit ? `<small> /${esc(unitText(l.unit))}</small>` : ''}<span class="prwrap"><span class="cur">৳</span><input class="bc" inputmode="decimal" value="${l.cost ? esc(locDigits(M.toInputString(l.cost))) : ''}" placeholder="0">${l.unit ? `<small class="sfx">/${esc(unitText(l.unit))}</small>` : ''}</span></label>
            <b class="bl-lt">${fmt(M.lineTotal(l.qty, l.cost))}</b></div></div>`;
        };
        const stkLine = (r, l) => { const p = byPid(l.pid), stk = p && Object.prototype.hasOwnProperty.call(picks.stock, p.id) ? Number(picks.stock[p.id]) : null; const sm = r.querySelector('.bl-nm small'); if (sm) sm.textContent = stk != null ? t('stock_n', { n: qtyFmt(stk) }) + ' → ' + qtyFmt(stk + l.qty) : t('to_stock', { q: qtyFmt(l.qty) }); };
        const drawLines = () => { box.innerHTML = lines.length ? lines.map(lineHtml).join('') : `<div class="qp-hint">${t('buy_pick_hint')}</div>`; loadProdPhotos(box); recalc(); };
        const addP = (p) => {
          const ex = lines.find((l) => l.pid === p.id);
          if (ex) ex.qty = Number((ex.qty + 1).toFixed(3)); else lines.push({ pid: p.id, name: p.name, qty: 1, cost: p.cost || 0, unit: p.unit || '' });
          inp.value = ''; draw(); drawLines();
          const el = box.querySelector(`.bl[data-i="${lines.indexOf(ex || lines[lines.length - 1])}"]`); if (el) { el.classList.add('hl'); setTimeout(() => el.classList.remove('hl'), 900); el.scrollIntoView({ block: 'nearest' }); }
        };
        const pickList = () => {
          const all = (S.catalog || []).filter((p) => p.active !== 0);
          const mine = all.filter((p) => p.supplier_id === s.id);
          const top = (picks.top || []).map(byPid).filter(Boolean);
          const out = [];
          for (const p of [...mine, ...top, ...all]) { if (out.length >= 6) break; if (!out.includes(p)) out.push(p); }
          return out;
        };
        const draw = () => {
          const q = inp.value.trim(); clr.classList.toggle('hidden', !q);
          if (!q) {
            const list = pickList();
            area.className = 'pick-area picks';
            area.innerHTML = list.length ? `<div class="qp-grid">${list.map((p) => `<button type="button" class="qp" data-id="${esc(p.id)}">${prodPic(p, p.name, 'qs qp-img')}<span class="qp-nm">${esc(p.name)}</span><span class="qp-pr">${p.cost ? fmt(p.cost) : '—'}</span></button>`).join('')}</div>` : '';
          } else {
            const list = searchProducts(q, 5);
            area.className = 'pick-area results';
            area.innerHTML = list.map((p) => `<div class="rs" data-id="${esc(p.id)}" role="button" tabindex="0">${prodPic(p, p.name, 'qs th40')}<span class="rs-mid"><span class="rs-nm">${markMatch(p.name, q)}</span><span class="rs-sub"><b>${p.cost ? fmt(p.cost) : '—'}</b>${p.unit ? `<small>/${esc(unitText(p.unit))}</small>` : ''}</span></span><button type="button" class="rs-add" aria-label="${t('sell_add')}">+</button></div>`).join('')
              + `<button type="button" class="rs-new" id="bNew">${esc(t('sell_not_in_list', { name: q }))}</button>`;
          }
          loadProdPhotos(area);
        };
        area.addEventListener('pointerdown', (e) => { if (e.target.closest('.rs,.rs-new') && document.activeElement === inp) e.preventDefault(); });
        area.addEventListener('click', (e) => {
          const tile = e.target.closest('.qp,.rs'); if (tile) { const p = byPid(tile.dataset.id); if (p) addP(p); return; }
          if (e.target.closest('#bNew')) { const nm = inp.value.trim(); if (!nm) return; lines.push({ pid: '', name: nm, qty: 1, cost: 0, unit: '' }); inp.value = ''; draw(); drawLines(); const c = box.querySelector('.bl:last-child .bc'); if (c) c.focus(); }
        });
        inp.addEventListener('input', draw);
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const p = searchProducts(inp.value.trim(), 1)[0]; if (p) addP(p); } });
        clr.onclick = () => { inp.value = ''; draw(); inp.focus(); };
        box.addEventListener('click', (e) => {
          const r = e.target.closest('.bl'); if (!r) return; const l = lines[Number(r.dataset.i)]; if (!l) return;
          if (e.target.closest('.bl-x')) { lines.splice(Number(r.dataset.i), 1); drawLines(); return; }
          if (e.target.closest('.plus')) l.qty = Number((l.qty + 1).toFixed(3));
          else if (e.target.closest('.minus')) l.qty = Math.max(1, Number((l.qty - 1).toFixed(3)));
          else return;
          r.querySelector('.bq').value = qtyFmt(l.qty); r.querySelector('.bl-lt').textContent = fmt(M.lineTotal(l.qty, l.cost)); stkLine(r, l); recalc();
        });
        box.addEventListener('input', (e) => {
          const r = e.target.closest('.bl'); if (!r) return; const l = lines[Number(r.dataset.i)]; if (!l) return;
          if (e.target.classList.contains('bq')) { const q = M.toQty(e.target.value); if (q > 0) l.qty = q; }
          if (e.target.classList.contains('bc')) { const c = M.toPaisa(e.target.value); l.cost = Number.isNaN(c) ? 0 : c; }
          r.querySelector('.bl-lt').textContent = fmt(M.lineTotal(l.qty, l.cost)); stkLine(r, l); recalc();
        });
        f.paid.addEventListener('input', () => { paidTouched = true; recalc(); });
        draw(); drawLines();
        window.__flBuy = { lines: () => lines.map((l) => ({ ...l })) }; // (tests)
      },
      async onSubmit(f) {
        const its = lines.map((l) => ({ name: l.name, qty: l.qty, cost: l.cost, unit: l.unit || undefined, productId: l.pid || undefined }));
        if (!its.length) fail(t('need_item'));
        if (its.some((i) => !(i.qty > 0) || Number.isNaN(i.cost) || i.cost < 0)) fail(t('bad_number'));
        if (its.some((i) => !i.cost)) fail(t('need_buying_price'));
        const tot = its.reduce((a, i) => a + M.lineTotal(i.qty, i.cost), 0);
        const paid = f.paid.value.trim() === '' ? 0 : M.toPaisa(f.paid.value);
        if (Number.isNaN(paid) || paid < 0 || paid > tot) fail(t('paid_too_much'));
        const dueAt = f.due.value ? dayStart(f.due.value) + DAY_MS - 1 : 0;
        const a = { items: its, paid, note: f.note.value, method: f.method.value, dueAt };
        if (edit) await call('svc.editPurchase', { purchaseId: edit.id, ...a }, { quiet: true });
        else await call('svc.createPurchase', { supplierId: s.id, ...a }, { quiet: true });
        if (opts.markIds && opts.markIds.length) fl.call('svc.markOrdered', { ids: opts.markIds, on: false }).catch(() => {});
        S.catalog = await listProductsL().catch(() => S.catalog);
        toast(t('buy_saved', { n: digits(its.length) }));
        refreshReorderBadge();
        setTimeout(() => supplierLedger(s.id), 60);
      },
    });
  }

  // ---------- Reorder list ----------
  async function refreshReorderBadge() {
    try { const r = await fl.call('svc.reorderList'); S.reorderN = r.count; } catch (e) { S.reorderN = 0; }
    const b = $('#nav [data-tab="settings"]'); if (b) { let d = b.querySelector('.nav-dot'); if (S.reorderN > 0 && !d) { d = document.createElement('i'); d.className = 'nav-dot'; b.querySelector('.ni').appendChild(d); } if (!(S.reorderN > 0) && d) d.remove(); }
  }
  /** "Rahim Traders — order from Karim Store: ACI Salt 1kg × 20 pcs, …" in the app's language. */
  function orderText(g, items, qty) {
    const shop = (S.settings.shop && S.settings.shop.name) || (S.app.shop && S.app.shop.name) || 'FaceLedger';
    const list = items.map((i) => `${i.name} × ${qtyFmt(qty[i.id])}${i.unit ? ' ' + (/^(pcs|pc|piece)$/i.test(i.unit) ? (I18N.getLang() === 'bn' ? 'টি' : 'pcs') : unitText(i.unit)) : ''}`).join(', ');
    return t('order_msg', { sup: g.name || t('no_supplier'), shop, list });
  }
  async function setReorder(body) {
    let r;
    try { r = await call('svc.reorderList'); } catch (e) { body.innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
    S.reorderN = r.count;
    if (!S.catalog) { try { S.catalog = await listProductsL(); } catch (e) {} }
    const qty = S.reorderQty || (S.reorderQty = {});
    for (const g of r.groups) for (const i of g.items) { i.name = pname(i) || i.name; if (qty[i.id] == null) qty[i.id] = i.suggest; }
    body.innerHTML = `<h2>${t('reorder_list')}</h2><p class="muted">${t('reorder_hint')}</p>
      ${!r.groups.length ? `<div class="empty"><span class="ico">✓</span>${t('reorder_none')}</div>` : r.groups.map((g, gi) => `<section class="ro-g" data-g="${gi}">
        <div class="ro-h"><b>${esc(g.name || t('no_supplier'))}</b><small class="muted">${t('n_items', { n: digits(g.items.length) })}</small></div>
        ${g.items.map((i) => { const cls = i.stock <= 0 ? 'out' : 'low'; const step = i.pack > 0 ? i.pack : 1;
          return `<div class="ro-row" data-id="${esc(i.id)}" data-step="${step}">${prodPic((S.catalog || []).find((p) => p.id === i.id), i.name, 'qs th40')}<span class="ro-m"><b>${esc(i.name)}</b><span class="stk ${cls}">${t('n_left', { n: qtyFmt(i.stock) + (i.unit && !/^(pcs|pc|piece)$/i.test(i.unit) ? ' ' + unitText(i.unit) : '') })}</span>${i.sold14 > 0 ? `<small class="muted">${t('sold_14', { n: qtyFmt(i.sold14) })}</small>` : ''}</span>
            <span class="ci-step ro-step"><button type="button" class="stp minus" aria-label="−">−</button><span class="ro-q">${qtyFmt(qty[i.id])}</span><button type="button" class="stp plus" aria-label="+">+</button></span></div>`; }).join('')}
        <div class="ro-acts">${g.phone ? `<button type="button" class="wa-btn" data-wa="${gi}">${waLogo()}<span>${esc(t('send_to_wa', { name: g.name }))}</span></button>` : g.supplier_id ? `<small class="muted">${t('add_sup_phone')}</small>` : ''}
          <div class="ro-two"><button type="button" class="ghost" data-ord="${gi}">${t('mark_ordered')}</button>${can('purchase.create') ? `<button type="button" class="outline" data-recv="${gi}">${t('received')}</button>` : ''}</div></div></section>`).join('')}`;
    loadProdPhotos(body);
    body.querySelectorAll('.ro-row').forEach((row) => row.addEventListener('click', (e) => {
      const id = row.dataset.id, step = Number(row.dataset.step) || 1;
      if (e.target.closest('.plus')) qty[id] = Number((qty[id] + step).toFixed(3));
      else if (e.target.closest('.minus')) qty[id] = Math.max(step, Number((qty[id] - step).toFixed(3)));
      else return;
      row.querySelector('.ro-q').textContent = qtyFmt(qty[id]);
    }));
    body.querySelectorAll('[data-wa]').forEach((b) => (b.onclick = () => {
      const g = r.groups[Number(b.dataset.wa)];
      const link = waLink(g.phone, orderText(g, g.items, qty));
      if (!link) { toast(t('rm_bad_number'), 'bad'); return; }
      fl.call('open.url', { url: link }).catch(() => window.open(link, '_blank'));
    }));
    body.querySelectorAll('[data-ord]').forEach((b) => (b.onclick = async () => {
      const g = r.groups[Number(b.dataset.ord)];
      await call('svc.markOrdered', { ids: g.items.map((i) => i.id) });
      toast(t('marked_ordered')); setReorder(body); refreshReorderBadge();
    }));
    body.querySelectorAll('[data-recv]').forEach((b) => (b.onclick = async () => {
      const g = r.groups[Number(b.dataset.recv)];
      const items = g.items.map((i) => ({ productId: i.id, name: i.name, qty: qty[i.id], unit: i.unit }));
      const go = async (sid) => { const sups = await fl.call('svc.listSuppliers'); const sp = sups.find((x) => x.id === sid); if (sp) buyDialog(sp, { items, markIds: g.items.map((i) => i.id) }); };
      if (g.supplier_id) return go(g.supplier_id);
      pickSupplierDialog(go);
    }));
  }
  async function pickSupplierDialog(then) {
    const list = (await fl.call('svc.listSuppliers').catch(() => [])).filter((s) => s.active !== 0);
    openDialog({
      html: `<h2>${t('pick_supplier')}</h2><div class="sup-list">${list.map((s) => `<button type="button" class="sup-row" data-sid="${esc(s.id)}"><span class="av sm">${esc(initials(s.name))}</span><span class="sup-m"><b>${esc(s.name)}</b></span><i class="chev">›</i></button>`).join('') || `<div class="empty">${t('no_suppliers_yet')}</div>`}</div>
        ${can('product.manage') ? `<button type="button" class="linkish" id="psNew">+ ${t('add_supplier')}</button>` : ''}<div class="dlg-foot"><span></span><button type="button" data-close>${t('cancel')}</button></div>`,
      onOpen() {
        $$('[data-sid]').forEach((b) => (b.onclick = () => then(b.dataset.sid)));
        const n = $('#psNew'); if (n) n.onclick = () => supplierDialog(null, then);
      },
    });
  }

  // ---------- Close the day (দিন শেষের হিসাব) ----------
  /** The day close's "আজ Nটা বাকিতে নাম নেই": one card each; the open one offers likely customers (same area, most
   *  visits) and অন্য কেউ…; a tap moves that baki to the customer's page (svc.mergeQuick) and opens the next card. */
  function dayCloseQuick(f, qList) {
    let open = 0, audio = null;
    const title = (c) => [(c.notes || '').trim(), (c.area || '').trim()].filter(Boolean).join(' · ') || t('quick_baki');
    const sugg = (c) => {
      const named = (S.customers || []).filter((x) => !x.quick && x.name);
      const byVisits = (a, b) => (b.visits || 0) - (a.visits || 0) || (b.last_visit || 0) - (a.last_visit || 0);
      const same = c.area ? named.filter((x) => (x.area || '').trim() === c.area.trim()).sort(byVisits).slice(0, 3) : [];
      return same.length ? { label: t('cd_q_area_old', { area: c.area }), list: same } : { label: t('cd_q_often'), list: named.sort(byVisits).slice(0, 3) };
    };
    const card = (c, i) => {
      const isOpen = i === open, sg = isOpen ? sugg(c) : null;
      return `<div class="cdq-card${isOpen ? ' open' : ''}" data-qi="${i}">
        <div class="cdq-top" role="button" tabindex="0" aria-expanded="${isOpen}">${c.voice_ms ? `<button type="button" class="cdq-play" data-play="${esc(c.id)}" aria-label="${t('wq_voice_play')}">${li('<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/>', 18)}</button>` : '<span class="cdq-q" aria-hidden="true">?</span>'}
          <span class="cdq-m"><b>${esc(title(c))}</b><small>${esc(fmtTime(c.created_at))}${c.voice_ms ? ' · ' + t('cd_q_voice', { t: mmss(c.voice_ms) }) : ''}</small></span><b class="cdq-amt">${fmt(c.due)}</b></div>
        ${isOpen ? `<div class="cdq-pick"><small>${esc(sg.label)}</small><div class="cdq-chips">${sg.list.map((x) => `<button type="button" class="cdq-chip" data-to="${esc(x.id)}">${x.page_no ? `<b>${locDigits(x.page_no)}</b> · ` : ''}${esc(x.name)}</button>`).join('')}<button type="button" class="cdq-chip other" data-other="1">${t('cd_q_other')}</button></div></div>` : ''}
      </div>`;
    };
    const draw = () => {
      const box = $('#cdQList', f); if (!box) return;
      if (!qList.length) { ['#cdQ', '#cdQdiv', '#cdQleft'].forEach((x) => { const e = $(x, f); if (e) e.remove(); }); return; }
      $('#cdQh', f).textContent = t('cd_q_title', { n: locDigits(qList.length) });
      if (open >= qList.length) open = qList.length - 1;
      box.innerHTML = qList.map(card).join('');
      $$('.cdq-card', box).forEach((el) => {
        const i = +el.dataset.qi, c = qList[i];
        el.querySelector('.cdq-top').onclick = (e) => { if (e.target.closest('[data-play]')) return; open = i; draw(); };
        const pb = el.querySelector('[data-play]');
        if (pb) pb.onclick = async (e) => { e.stopPropagation(); try { const v = await fl.call('svc.quickVoice', { id: c.id }); if (v && v.voice) audio = playVoice(v.voice, audio); } catch (er) { /* */ } };
        $$('[data-to]', el).forEach((b) => (b.onclick = () => merge(i, b.dataset.to)));
        const ob = el.querySelector('[data-other]');
        if (ob) ob.onclick = () => whoPicker(f, { onPick: (x) => merge(i, x.id), onNew: (x) => merge(i, x.id) });
      });
    };
    const merge = async (i, toId) => {
      const c = qList[i]; if (!c) return;
      try { await call('svc.mergeQuick', { fromId: c.id, toId }, { quiet: true }); } catch (e) { toast(e.message, 'bad'); return; }
      const to = S.byId.get(toId);
      qList.splice(i, 1); open = Math.min(i, qList.length - 1);
      reloadCustomers().catch(() => {});
      draw();
      // b070: ফেরত নিন (6 s) puts the nameless baki back, with its entries, and its card where it was
      toastUndo(t('cd_q_moved', { name: (to && to.name) || '' }), async () => {
        try { await call('svc.unmergeQuick', { fromId: c.id }, { quiet: true }); } catch (e) { toast(e.message, 'bad'); return; }
        toast(t('undone'));
        await reloadCustomers().catch(() => {});
        if (!f.isConnected) return;
        if (!$('#cdQList', f)) { // (the section had gone with the last card: put it back)
          const at = $('.cd-sheet > .muted', f);
          if (at) at.insertAdjacentHTML('afterend', `<section class="cdq" id="cdQ"><h3 class="cdq-h" id="cdQh"></h3><small class="cdq-sub">${t('cd_q_sub')}</small><div class="cdq-list" id="cdQList"></div></section><hr class="cdq-div" id="cdQdiv">`);
          const ft = $('.dlg-foot', f); if (ft && !$('#cdQleft', f)) ft.insertAdjacentHTML('afterend', `<small class="cdq-left" id="cdQleft">${t('cd_q_left')}</small>`);
        }
        qList.splice(Math.min(i, qList.length), 0, c); open = Math.min(i, qList.length - 1);
        draw();
      }, 6000, f.closest('dialog') || f);
    };
    draw();
  }
  async function closeDayDialog(day) {
    let d;
    try { d = await call('svc.dayCash', { day: day || bdDay() }); } catch (e) { return; }
    const lines = (x) => [
      ['cd_opening', x.opening, '', 'open'], ['cd_cash_sales', x.cashSales, '+'], ['cd_baki_cash', x.bakiCash, '+'],
      ['cd_exp_cash', x.expensesCash, '−'], ['cd_sup_cash', x.supplierCash, '−'], ...(x.otherCash ? [['cd_other_cash', x.otherCash, '−']] : []),
    ];
    const calcHtml = (x, editOpen) => `<div class="cd-calc">${lines(x).map(([k, v, sg, kind]) => `<div class="cd-l${kind ? ' ' + kind : ''}"><span>${sg ? `<i class="sg">${sg}</i>` : ''}${t(k)}</span>${kind === 'open' && editOpen ? `<span class="prwrap cd-open"><span class="cur">৳</span><input id="cdOpen" inputmode="decimal" value="${x.opening ? esc(locDigits(M.toInputString(x.opening))) : ''}" placeholder="0" aria-label="${t('cd_opening')}"></span>` : `<b>${fmt(v)}</b>`}</div>`).join('')}
      <div class="cd-l total"><span><i class="sg">=</i>${t('cd_expected')}</span><b id="cdExp">${fmt(x.expected)}</b></div></div>
      <div class="cd-digital">${t('cd_digital', { a: fmt(x.digital) })}</div>`;
    if (d.closed) { // already closed: the record, and Reopen for the Owner
      const c = d.closed;
      openDialog({
        sheet: 'up',
        html: `<div class="cd-sheet sheet-body"><h2>${t('close_day')}</h2><div class="muted">${fmtDayKey(d.day, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
          <div class="cd-done">✓ ${t('cd_closed_by', { who: c.by || '—', time: fmtTime(c.at) })}</div>
          ${calcHtml(d)}
          <div class="cd-l big"><span>${t('cd_counted')}</span><b>${fmt(c.counted)}</b></div>
          ${diffHtml(c.diff)}${c.note ? `<p class="muted">${esc(c.note)}</p>` : ''}
          <div class="cd-dena"><span>${t('total_dena')}</span><b>${fmt(d.dena)}</b></div>
          <div class="err"></div><div class="dlg-foot">${can('day.reopen') ? `<button type="button" class="danger ghost" id="cdReopen">${t('cd_reopen')}</button>` : '<span></span>'}<button type="button" data-close>${t('close')}</button></div></div>`,
        onOpen() {
          const r = $('#cdReopen');
          if (r) r.onclick = async () => { if (!confirm(t('cd_reopen_confirm'))) return; await call('svc.reopenDay', { day: d.day }); toast(t('cd_reopened')); closeDayDialog(d.day); renderTodaySum(); };
        },
      });
      return;
    }
    let counted = '';
    // b069: today's nameless bakis, first — "still remember who? tap them" (never blocks closing the day)
    try { await reloadCustomers(); } catch (e) { /* the list as it is */ }
    const qList = (S.customers || []).filter((c) => c.quick && c.due > 0 && bdDay(c.created_at) === d.day).sort((a, b) => (a.created_at || 0) - (b.created_at || 0));
    openDialog({
      sheet: 'up', noFocus: true,
      html: `<div class="cd-sheet sheet-body"><h2>${t('close_day')}</h2><div class="muted">${fmtDayKey(d.day, { weekday: 'long', day: 'numeric', month: 'long' })}${d.reopened ? ` · <span class="chip warn">${t('cd_was_reopened')}</span>` : ''}</div>
        ${qList.length ? `<section class="cdq" id="cdQ"><h3 class="cdq-h" id="cdQh">${t('cd_q_title', { n: locDigits(qList.length) })}</h3><small class="cdq-sub">${t('cd_q_sub')}</small><div class="cdq-list" id="cdQList"></div></section><hr class="cdq-div" id="cdQdiv">` : ''}
        <div class="cd-sub">${t('cd_should_be')}</div>
        ${calcHtml(d, d.firstTime)}
        ${d.firstTime ? `<small class="muted">${t('cd_first_time')}</small>` : ''}
        <div class="cd-count"><span>${t('cd_count')}</span><output id="cdCount" class="cd-out empty">${fmt(0)}</output></div>
        <div class="keypad" id="cdPad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'del'].map((k) => `<button type="button" data-k="${k}" ${k === 'del' ? `aria-label="${t('delete')}"` : ''}>${k === 'del' ? '⌫' : esc(locDigits(k))}</button>`).join('')}</div>
        <div id="cdDiff"></div>
        <label class="cd-note hidden" id="cdNoteL">${t('cd_note')}<input name="note" autocomplete="off" placeholder="${t('optional')}"></label>
        <div class="cd-dena"><span>${t('total_dena')}</span><b>${fmt(d.dena)}</b></div>
        ${foot(t('cd_save'))}${qList.length ? `<small class="cdq-left" id="cdQleft">${t('cd_q_left')}</small>` : ''}</div>`,
      onOpen(f) {
        if (qList.length) dayCloseQuick(f, qList);
        const out = $('#cdCount');
        const opening = () => { const o = $('#cdOpen'); return o ? Math.max(0, M.toPaisa(o.value) || 0) : d.opening; };
        const expected = () => d.expected - d.opening + opening();
        const upd = () => {
          const v = counted === '' ? null : Number(counted) * 100;
          out.textContent = fmt(v || 0); out.classList.toggle('empty', v == null);
          $('#cdExp').textContent = fmt(expected());
          $('#cdDiff').innerHTML = v == null ? '' : diffHtml(v - expected());
          $('#cdNoteL').classList.toggle('hidden', v == null);
        };
        $('#cdPad').addEventListener('click', (e) => {
          const b = e.target.closest('[data-k]'); if (!b) return;
          const k = b.dataset.k;
          if (k === 'del') counted = counted.slice(0, -1);
          else if (counted.length < 9) counted = (counted + k).replace(/^0+(?=\d)/, '');
          upd();
        });
        // a hardware keyboard (or the tests) can type the count too
        f.addEventListener('keydown', (e) => { if (e.target.id === 'cdOpen' || e.target.name === 'note') return; if (/^\d$/.test(e.key)) { counted = (counted + e.key).replace(/^0+(?=\d)/, '').slice(0, 9); upd(); e.preventDefault(); } else if (e.key === 'Backspace') { counted = counted.slice(0, -1); upd(); e.preventDefault(); } });
        const o = $('#cdOpen'); if (o) o.addEventListener('input', upd);
        upd();
      },
      async onSubmit(f) {
        if (counted === '') fail(t('cd_count_first'));
        const o = $('#cdOpen');
        await call('svc.closeDay', { day: d.day, counted: Number(counted) * 100, note: f.note.value, opening: o ? Math.max(0, M.toPaisa(o.value) || 0) : undefined }, { quiet: true });
        toast(t('cd_saved'));
        renderTodaySum();
        // the night summary needs Android's yes for notifications: asked once, after the first closed day
        try { if (NATIVE && !localStorage.getItem('fl.notifAsked')) { localStorage.setItem('fl.notifAsked', '1'); scheduleSummary(true); } } catch (e) { /* storage off */ }
      },
    });
  }
  function diffHtml(diff) {
    if (diff === 0) return `<div class="cd-diff ok">${t('cd_match')}</div>`;
    if (diff < 0) return `<div class="cd-diff short">${t('cd_short', { a: fmt(-diff) })}</div>`;
    return `<div class="cd-diff extra">${t('cd_extra', { a: fmt(diff) })}</div>`;
  }

  // ---------- Wi-Fi / IP camera presets ----------
  // Most Wi-Fi cameras speak RTSP; phones running a webcam app serve MJPEG over HTTP. Each preset turns
  // "brand + IP + login" into the right address, so shopkeepers never have to type a stream URL.
  const camCred = (o) => (o.user || o.pass ? `${encodeURIComponent(o.user || '')}:${encodeURIComponent(o.pass || '')}@` : '');
  const CAM_PRESETS = {
    imou: { label: 'Imou / Dahua (camera or DVR)', user: 'admin', sub: true, dvr: true, url: (o) => `rtsp://${camCred(o)}${o.ip}:554/cam/realmonitor?channel=${o.channel || 1}&subtype=${o.sub ? 1 : 0}` },
    cpplus: { label: 'CP Plus (camera or DVR)', user: 'admin', sub: true, dvr: true, url: (o) => `rtsp://${camCred(o)}${o.ip}:554/cam/realmonitor?channel=${o.channel || 1}&subtype=${o.sub ? 1 : 0}` },
    hikvision: { label: 'Hikvision / Ezviz (camera or DVR)', user: 'admin', sub: true, dvr: true, url: (o) => `rtsp://${camCred(o)}${o.ip}:554/Streaming/Channels/${o.channel || 1}0${o.sub ? 2 : 1}` },
    tapo: { label: 'TP-Link Tapo', user: '', sub: true, url: (o) => `rtsp://${camCred(o)}${o.ip}:554/${o.sub ? 'stream2' : 'stream1'}` },
    reolink: { label: 'Reolink', user: 'admin', sub: true, url: (o) => `rtsp://${camCred(o)}${o.ip}:554/h264Preview_01_${o.sub ? 'sub' : 'main'}` },
    ipwebcam: { label: 'Phone: IP Webcam app', user: '', sub: false, url: (o) => `http://${camCred(o)}${o.ip}:8080/video` },
    droidcam: { label: 'Phone: DroidCam app', user: '', sub: false, noAuth: true, url: (o) => `http://${o.ip}:4747/video` },
    custom: { label: '', custom: true },
  };
  const camUrlFor = (c) => {
    const p = CAM_PRESETS[c.preset];
    if (!p || p.custom) return (c.url || '').trim();
    return c.ip ? p.url({ ...c, ip: String(c.ip).trim() }) : '';
  };
  window.FLCamPresets = { CAM_PRESETS, camUrlFor }; // used by the automated tests
  const isPhone = /Android|iPhone|iPad/i.test(navigator.userAgent);

  // A tiny fingerprint of what a camera sees (8x8 average hash): picks the right camera when several
  // on the Wi-Fi accept the same password.
  async function sceneHashOf(src) {
    try {
      let el = src;
      if (typeof src === 'string') { el = new Image(); el.src = src; await el.decode(); }
      const c = document.createElement('canvas'); c.width = 8; c.height = 8;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(el, 0, 0, 8, 8);
      const d = g.getImageData(0, 0, 8, 8).data, v = [];
      for (let i = 0; i < 256; i += 4) v.push(d[i] * 3 + d[i + 1] * 6 + d[i + 2]);
      const avg = v.reduce((a, b) => a + b, 0) / 64;
      let hex = '';
      for (let i = 0; i < 64; i += 4) hex += ((v[i] > avg) << 3 | (v[i + 1] > avg) << 2 | (v[i + 2] > avg) << 1 | (v[i + 3] > avg)).toString(16);
      return hex;
    } catch (e) { return ''; }
  }
  const hashDistance = (a, b) => { let n = 0; for (let i = 0; i < 16; i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { n += x & 1; x >>= 1; } } return n; };

  // Draw the watch zone on a picture from the camera: only that part is checked for faces.
  async function zoneDialog(cam, onDone) {
    let img = '';
    const view = vision && vision.views && vision.views.get(cam.id);
    if (view && view.width) { const c = document.createElement('canvas'); c.width = view.width; c.height = view.height; c.getContext('2d').drawImage(view.display, 0, 0); img = c.toDataURL('image/jpeg', 0.8); }
    else if (cam.kind === 'stream' && cam.url) { try { toast(t('cam_testing')); img = await fl.call('camera.test', { url: cam.url, bridgeId: cam.bridgeId }); } catch (e) { toast(t('zone_no_picture'), 'bad'); return; } }
    else { toast(t('zone_no_picture'), 'bad'); return; }
    let z = cam.zone ? { ...cam.zone } : null;
    openDialog({
      wide: true,
      html: `<h2>${t('zone_title')}</h2><p class="muted" style="margin-top:-4px">${t('zone_hint')}</p>
        <div class="zone-pic" id="zonePic"><img src="${img}" draggable="false"><div class="zone-box hidden" id="zoneBox"></div></div>
        <div class="dlg-foot"><button type="button" id="zoneAll">${t('zone_all')}</button><button type="button" data-close>${t('cancel')}</button><button type="button" class="primary" id="zoneSave">${t('save')}</button></div>`,
      onOpen() {
        const pic = $('#zonePic'), box = $('#zoneBox');
        const show = () => {
          if (!z) { box.classList.add('hidden'); return; }
          box.classList.remove('hidden');
          Object.assign(box.style, { left: z.x * 100 + '%', top: z.y * 100 + '%', width: z.w * 100 + '%', height: z.h * 100 + '%' });
        };
        const at = (e) => { const r = pic.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }; };
        let start = null;
        pic.addEventListener('pointerdown', (e) => { e.preventDefault(); pic.setPointerCapture(e.pointerId); start = at(e); z = { x: start.x, y: start.y, w: 0, h: 0 }; show(); });
        pic.addEventListener('pointermove', (e) => { if (!start) return; const p = at(e); z = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) }; show(); });
        pic.addEventListener('pointerup', () => { start = null; if (z && (z.w < 0.05 || z.h < 0.05)) z = null; show(); });
        show();
        $('#zoneAll').onclick = () => { z = null; show(); };
        $('#zoneSave').onclick = async () => {
          cam.zone = z ? { x: +z.x.toFixed(4), y: +z.y.toFixed(4), w: +z.w.toFixed(4), h: +z.h.toFixed(4) } : null;
          // a camera that is already saved gets its zone straight away
          const saved = (S.app.local.cameras || []).map((c) => (c.id === cam.id ? { ...c, zone: cam.zone } : c));
          if (saved.some((c) => c.id === cam.id)) { await saveLocal({ cameras: saved }); applyCameras(); }
          closeDialog(); toast(t(cam.zone ? 'zone_saved' : 'zone_cleared')); onDone();
        };
      },
    });
  }

  // ---------- find a Wi-Fi camera again when its address changed (power cut, router restart) ----------
  const camDown = new Map(), refindAt = new Map();
  let refinding = false;
  if (window.fl && window.fl.on) window.fl.on('cam-status', (id, st, detail) => {
    if (st === 'live') { camDown.delete(id); setTimeout(() => rememberScene(id), window.__flSceneAfterMs || 20000); hdWorked(id); }
    else if (st === 'error') { if (!camDown.has(id)) camDown.set(id, Date.now()); hdFailed(id, detail); }
  });
  if (window.fl && window.fl.on) window.fl.on('cam-info', (id, info) => streamInfo(id, info));

  // ---------- phone app: full-quality picture (the camera's main stream) ----------
  // Sharper on screen and faces twice as big for recognition. Turned on once for up to two cameras
  // (a phone decodes only a few HD videos at once); a camera that cannot send it falls back to the
  // lighter stream by itself.
  const MAX_HD = 2;
  function hdOnce() {
    if (!NATIVE || !S.app || S.app.local.hdReviewed || !can('cameras.manage')) return false;
    const cams = (S.app.local.cameras || []).map((c) => ({ ...c }));
    let hd = 0;
    for (const c of cams) {
      const pr = CAM_PRESETS[c.preset];
      if (c.kind !== 'stream' || !pr || !pr.sub || c.enabled === false) continue;
      if (hd < MAX_HD) { if (c.sub !== false) { c.sub = false; c.url = pr.url(c); c.hdAuto = true; } hd++; }
    }
    saveLocal({ cameras: cams, hdReviewed: true }, true);
    return true;
  }
  function hdWorked(id) {
    const c = (S.app && S.app.local.cameras || []).find((x) => x.id === id);
    if (c && c.hdAuto && !c.hdOk && c.sub === false) saveLocal({ cameras: S.app.local.cameras.map((x) => (x.id === id ? { ...x, hdOk: true } : x)) }, true);
  }
  function hdFailed(id, detail) {
    const c = (S.app && S.app.local.cameras || []).find((x) => x.id === id);
    const pr = c && CAM_PRESETS[c.preset];
    if (!c || !pr || !pr.sub || c.sub !== false || !can('cameras.manage')) return;
    // this phone cannot play the full-quality video (too big for its video chip), or this camera has no
    // full-quality stream at that address: back to the lighter stream. Not for a camera that is off,
    // unreachable or has a wrong password: that is not about quality, and it comes back by itself.
    const tooBig = detail === 'cam_err_decoder';
    if (!tooBig && !(detail === 'cam_err_path' && c.hdAuto && !c.hdOk)) return;
    const back = { ...c, sub: true, hdAuto: false, mainBad: tooBig || c.mainBad }; back.url = pr.url(back);
    saveLocal({ cameras: S.app.local.cameras.map((x) => (x.id === id ? back : x)) }, true);
    toast(`${c.name}: ${t(tooBig ? 'cam_res_too_big' : 'cam_hd_fallback')}`);
  }

  // ---------- streaming resolution ----------
  // A camera sends two fixed picture sizes: its full-quality stream (often 2K or 4K) and a light one
  // (often 640x360). The owner picks the largest size wanted; the app uses the stream that fits.
  const RES_CHOICES = ['auto', '2160', '1440', '1080', '720', 'low'];
  const resOf = (c) => c.res || (c.sub === false || NATIVE ? 'auto' : 'low');
  /** true: use the light stream. hdBefore: cameras earlier in the list already on full quality (auto). */
  function subFor(c, hdBefore) {
    const r = resOf(c);
    if (r === 'low') return true;
    if (c.mainBad) return true; // this phone could not play the full-quality stream
    if (r === 'auto') return NATIVE ? hdBefore >= MAX_HD : c.sub !== false;
    const cap = +r, m = c.mainRes;
    if (m && m.h) return Math.min(m.w, m.h) > cap * 1.1; // known: full quality only if it is not bigger than wanted
    return cap < 1080; // not known yet: try full quality for 1080p and up (corrected when the camera answers)
  }
  const resText = (i) => (i && i.width ? `${i.width}×${i.height}` + (i.fps ? ` · ${Math.round(i.fps)} ${t('cam_res_fps')}` : '') : '');
  /** What the camera really sends: remember the size of each of its streams; switch stream if needed. */
  function streamInfo(id, info) {
    if (!S.camInfo) S.camInfo = new Map();
    S.camInfo.set(id, info);
    const live = document.querySelector(`.cam-cfg .cinfo[data-id="${CSS.escape(id)}"]`);
    if (live) live.textContent = t('cam_res_now', { v: resText(info) });
    if (!S.app || !can('cameras.manage') || !info || !info.width) return;
    const cams = S.app.local.cameras || [];
    const c = cams.find((x) => x.id === id);
    const pr = c && CAM_PRESETS[c.preset];
    if (!c || !pr || !pr.sub) return;
    const key = c.sub === false ? 'mainRes' : 'subRes';
    const was = c[key] || {};
    const now = { w: info.width, h: info.height, fps: Math.round(info.fps || 0) };
    const changed = was.w !== now.w || was.h !== now.h || Math.abs((was.fps || 0) - now.fps) > 3;
    if (!changed) return;
    const next = { ...c, [key]: now };
    const hdBefore = cams.slice(0, cams.indexOf(c)).filter((x) => x.kind === 'stream' && x.sub === false && resOf(x) === 'auto').length;
    const sub = subFor(next, hdBefore);
    if (sub !== (c.sub !== false)) { next.sub = sub; next.url = pr.url(next); }
    saveLocal({ cameras: cams.map((x) => (x.id === id ? next : x)) }, true);
  }
  async function rememberScene(id) {
    if (!S.app || !can('cameras.manage')) return;
    // a quiet moment only: saving settings redraws the screen
    const quiet = window.__flSceneAfterMs ? 0 : 15000;
    if (quiet && vision && Date.now() - (vision.lastFaceAt || 0) < quiet) { setTimeout(() => rememberScene(id), 30000); return; }
    const c = (S.app.local.cameras || []).find((x) => x.id === id);
    const v = vision && vision.views && vision.views.get(id);
    if (!c || c.sceneHash || c.kind !== 'stream' || !v || !v.width) return;
    const h = await sceneHashOf(v.display);
    if (h) await saveLocal({ cameras: (S.app.local.cameras || []).map((x) => (x.id === id ? { ...x, sceneHash: h } : x)) }, true);
  }
  async function refindLost() {
    if (refinding || !S.app || S.screen !== 'main' || !can('cameras.manage')) return;
    const after = window.__flRefindAfterMs || 60000;
    for (const [id, since] of camDown) {
      if (Date.now() - since < after || Date.now() - (refindAt.get(id) || 0) < (window.__flRefindAfterMs ? 0 : 5 * 60000)) continue;
      const cams = S.app.local.cameras || [], c = cams.find((x) => x.id === id);
      const pr = c && CAM_PRESETS[c.preset];
      if (!c || !c.enabled || c.kind !== 'stream' || !c.ip || !pr || pr.custom || c.bridgeId) continue;
      refindAt.set(id, Date.now()); refinding = true;
      try {
        const r = await fl.call('camera.scan');
        const used = new Set(cams.filter((x) => x.id !== id && x.ip).map((x) => x.ip));
        const port = c.preset === 'ipwebcam' ? 8080 : c.preset === 'droidcam' ? 4747 : 554;
        const cand = ((r && r.found) || []).filter((h) => h.ip !== c.ip && !used.has(h.ip) && h.ports.some((p) => p === port || (port === 554 && p === 8554))).slice(0, 10);
        const ok = (await Promise.all(cand.map((h) => { const url = camUrlFor({ ...c, ip: h.ip }); return fl.call('camera.test', { url }).then((img) => ({ ip: h.ip, url, img }), () => null); }))).filter(Boolean);
        if (ok.length) {
          let best = ok[0];
          if (ok.length > 1 && c.sceneHash) {
            let bestD = 99;
            for (const o of ok) { const h = await sceneHashOf(o.img); const d = h ? hashDistance(h, c.sceneHash) : 99; if (d < bestD) { bestD = d; best = o; } }
          }
          const h = await sceneHashOf(best.img);
          await saveLocal({ cameras: (S.app.local.cameras || []).map((x) => (x.id === id ? { ...x, ip: best.ip, url: best.url, sceneHash: h || x.sceneHash } : x)) });
          camDown.delete(id); applyCameras();
          toast(t('cam_refound', { name: c.name, ip: best.ip }));
        }
      } catch (e) { /* try again later */ } finally { refinding = false; }
      break;
    }
  }
  setInterval(refindLost, 10000);
  window.__flRefind = refindLost; // tests

  // What a camera's sticker QR tells us: brand, serial number and the code that is its password.
  //   Imou / Dahua: {SN:...,DT:IPC-...,SC:L2ABCDEF,NC:...}   (SC = safety code)
  //   Ezviz / Hikvision: lines with the serial (9 digits) and a 6-letter verification code
  function parseCameraSticker(text) {
    const s = String(text || '').trim();
    const sc = s.match(/(?:^|[{,;\s])SC:([A-Za-z0-9]{4,16})/), sn = s.match(/(?:^|[{,;\s])SN:([A-Za-z0-9]{6,32})/);
    if (sc || (sn && /DT:/.test(s))) return { preset: 'imou', user: 'admin', pass: sc ? sc[1] : '', sn: sn ? sn[1] : '' };
    const parts = s.split(/[\r\n]+/).map((x) => x.trim()).filter(Boolean);
    if (/ezviz|hikvision|hik-connect/i.test(s) || (parts.length >= 3 && parts.some((x) => /^\d{9}$/.test(x)))) {
      const code = parts.find((x) => /^[A-Z]{6}$/.test(x));
      const serial = parts.find((x) => /^\d{9}$/.test(x));
      if (code || serial) return { preset: 'hikvision', user: 'admin', pass: code || '', sn: serial || '' };
    }
    return null;
  }
  window.FLCamSticker = { parseCameraSticker };

  // Scan the sticker, then find the camera on this Wi-Fi by trying its code on each camera found.
  // Returns the test picture when connected, else null (what was learnt is still filled in).
  async function stickerConnect(cam, fromPhoto) {
    let code;
    if (fromPhoto) {
      code = await scanFromPhoto();
      if (code === '') toast(t('cam_qr_photo_none'), 'bad');
    } else code = await camScan();
    if (!code) return null;
    const info = parseCameraSticker(code);
    if (!info) { toast(t('cam_qr_unknown'), 'bad'); return null; }
    cam.preset = info.preset; cam.user = info.user;
    if (info.pass) cam.pass = info.pass;
    if (!cam.pass) { toast(t('cam_qr_nopass'), 'bad'); return null; }
    let result = null;
    await new Promise((resolve) => openDialog({
      html: `<h2>${t('cam_qr_title')}</h2><div id="qrSteps"><p>✓ ${t('cam_qr_read', { brand: esc(CAM_PRESETS[cam.preset].label) })}</p><p id="qrNow" class="muted">${t('cam_searching')}</p></div>
        <div class="dlg-foot"><button type="button" data-close>${t('close')}</button></div>`,
      async onOpen() {
        const say = (h) => { const el = $('#qrNow'); if (el) el.innerHTML = h; };
        try {
          const r = await fl.call('camera.scan');
          const found = ((r && r.found) || []).filter((h) => h.ports.some((p) => p === 554 || p === 8554));
          // cameras of the sticker's brand first
          found.sort((a, b) => (b.guess === cam.preset) - (a.guess === cam.preset));
          const tryList = found.slice(0, 8);
          if (!tryList.length) { say(t('cam_qr_none')); return resolve(); }
          say(t('cam_qr_trying', { n: tryList.length }));
          const attempt = async (h) => { const url = camUrlFor({ ...cam, ip: h.ip }); const img = await fl.call('camera.test', { url, bridgeId: cam.bridgeId }); return { ip: h.ip, url, img }; };
          const okd = await new Promise((res) => { let left = tryList.length; tryList.forEach((h) => attempt(h).then(res, () => { if (--left === 0) res(null); })); });
          if (okd) { cam.ip = okd.ip; cam.url = okd.url; result = okd.img; cam.sceneHash = (await sceneHashOf(okd.img)) || ''; closeDialog(); toast(t('cam_qr_done', { ip: okd.ip })); }
          else say(t('cam_qr_failed'));
        } catch (e) { say(esc(e.message || String(e))); }
        resolve();
      },
    }));
    return result;
  }

  // Scan the shop's Wi-Fi for cameras and fill in the chosen camera's IP (and brand, when the ports give it away).
  function scanDialog(cam, onPick) {
    openDialog({
      html: `<h2>${t('cam_find_title')}</h2><p class="muted">${t('cam_find_hint')}</p><div id="scanRes"><div class="muted">${t('cam_searching')}</div></div>
        <div class="dlg-foot"><button type="button" data-close>${t('close')}</button></div>`,
      async onOpen() {
        let r;
        try { r = await fl.call('camera.scan'); } catch (e) { const el = $('#scanRes'); if (el) el.innerHTML = `<div class="err">${esc(e.message || String(e))}</div>`; return; }
        const el = $('#scanRes'); if (!el) return;
        const found = (r && r.found) || [];
        const kind = { imou: 'Imou / Dahua', rtsp: t('cam_guess_rtsp'), hikvision: 'Hikvision / Ezviz', ipwebcam: t('cam_guess_ipwebcam'), droidcam: 'DroidCam', http: t('cam_guess_http') };
        el.innerHTML = found.length ? `<table class="ledger"><tbody>${found.map((h, i) => `<tr><td><b>${esc(h.ip)}</b><br><small class="muted">${esc(kind[h.guess] || '')} · ${t('cam_ports')} ${h.ports.map(Number).join(', ')}</small></td>
            <td class="rowact"><button type="button" class="primary sm" data-pick="${i}">${t('cam_use')}</button></td></tr>`).join('')}</tbody></table>`
          : `<div class="empty">${t('cam_none_found')}</div>`;
        $$('[data-pick]', el).forEach((b) => (b.onclick = () => {
          const h = found[+b.dataset.pick];
          cam.ip = h.ip;
          if (['imou', 'hikvision', 'ipwebcam', 'droidcam'].includes(h.guess)) cam.preset = h.guess;
          else if (!CAM_PRESETS[cam.preset] || CAM_PRESETS[cam.preset].custom) cam.preset = 'imou';
          if (!cam.user && CAM_PRESETS[cam.preset]) cam.user = CAM_PRESETS[cam.preset].user;
          cam.url = camUrlFor(cam);
          closeDialog();
          onPick();
        }));
      },
    });
  }

  /** আরও › ক্যামেরা ও মুখ চেনা: the cameras, then how faces are recognised — one page */
  async function setCamFace(body) {
    body.innerHTML = '<div id="cfCams"></div><div id="cfReco" class="cf-reco"></div>';
    await setCameras($('#cfCams', body));
    if ($('#cfReco', body)) setRecognition($('#cfReco', body));
    if (S.camFaceJump) { S.camFaceJump = false; const r = $('#cfReco', body); if (r) r.scrollIntoView({ block: 'start' }); }
  }
  async function setCameras(body) {
    let devices = [];
    try {
      // a short camera request makes device names visible
      const st = await navigator.mediaDevices.getUserMedia({ video: true }).catch(() => null);
      devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
      if (st) st.getTracks().forEach((x) => x.stop());
    } catch (e) {}
    let bridgeList = [];
    try { bridgeList = await fl.call('bridge.list'); } catch (e) {}
    let helper = null; // who reads Wi-Fi cameras here: the app itself (desktop, Android) or the PC Camera Helper
    try { helper = await fl.call('camera.helper'); } catch (e) {}
    const canScan = !!(helper && helper.available);
    const local = S.app.local;
    let cams = JSON.parse(JSON.stringify(local.cameras || []));
    const bridgeOpts = (sel) => `<option value="">${t('bridge_choose')}</option>` + bridgeList.map((b) => `<option value="${esc(b.id)}" ${b.id === sel ? 'selected' : ''}>${esc(b.name)} — ${b.online ? t('bridge_online') : t('bridge_offline')}</option>`).join('');
    const draw = () => {
      body.innerHTML = `<h2>${t('set_cameras')}</h2><div id="camList">${cams.map((c, i) => `<div class="cam-cfg" data-i="${i}">
          <div class="head"><input class="cname" value="${esc(c.name)}" placeholder="${t('cam_name')}"><label class="check" style="display:flex;gap:6px;white-space:nowrap"><input type="checkbox" class="cen" ${c.enabled ? 'checked' : ''}> ${t('cam_enabled')}</label><button type="button" class="danger crm">${t('cam_remove')}</button></div>
          ${c.kind === 'webcam' ? `<label class="${NATIVE ? 'hidden' : ''}">${t('cam_device')}<select class="cdev"><option value="">${t(isPhone ? 'cam_lens_auto' : 'printer_default')}</option>${devices.map((d, j) => `<option value="${esc(d.deviceId)}" ${d.deviceId === c.deviceId ? 'selected' : ''}>${esc(d.label || 'Camera ' + (j + 1))}</option>`).join('')}</select></label>
               ${isPhone ? `<label>${t('cam_lens')}<select class="cface"><option value="environment" ${c.facing !== 'user' ? 'selected' : ''}>${t('cam_lens_back')}</option><option value="user" ${c.facing === 'user' ? 'selected' : ''}>${t('cam_lens_front')}</option></select></label>${NATIVE ? '' : `<small class="muted">${t('cam_lens_hint')}</small>`}` : ''}`
            : (() => {
              const pk = CAM_PRESETS[c.preset] ? c.preset : 'custom', pr = CAM_PRESETS[pk];
              return `${ONLINE_WEB ? `<label>${t('bridge')}<select class="cbr">${bridgeOpts(c.bridgeId)}</select></label>` : ''}
               <label>${t('cam_brand')}<select class="cpreset">${Object.entries(CAM_PRESETS).map(([k, p]) => `<option value="${k}" ${k === pk ? 'selected' : ''}>${k === 'custom' ? t('cam_other') : esc(p.label)}</option>`).join('')}</select></label>
               ${pr.custom ? `<label>${t('cam_url')}<input class="curl" value="${esc(c.url || '')}" placeholder="rtsp://" autocomplete="off"></label><small class="muted">${t('cam_url_hint')}</small>`
                 : `<label>${t('cam_ip')}<div class="paidrow"><input class="cip" value="${esc(c.ip || '')}" placeholder="192.168.1.20" inputmode="decimal" autocomplete="off">${canScan ? `<button type="button" class="cscan">${t('cam_find')}</button>` : ''}</div></label>
                 ${canScan && CAN_CAM_SCAN ? `<button type="button" class="cqr">${ICON.scan}<span>${t('cam_qr')}</span></button>` : ''}
                 ${canScan ? `<button type="button" class="cqr cqrp ico-btn">${ICON.image}<span>${t('cam_qr_photo')}</span></button>` : ''}
                 ${pr.noAuth ? '' : `<div class="grid2"><label>${t('cam_user')}<input class="cuser" value="${esc(c.user != null ? c.user : pr.user)}" autocomplete="off"></label><label>${t('cam_pass')}<input class="cpass" type="password" value="${esc(c.pass || '')}" autocomplete="new-password"></label></div>`}
                 ${pr.sub ? `<label>${t('cam_res')}<select class="cres">${RES_CHOICES.map((r) => `<option value="${r}" ${resOf(c) === r ? 'selected' : ''}>${t('cam_res_' + r)}</option>`).join('')}</select></label>
                   <small class="muted"><span class="cinfo" data-id="${esc(c.id)}">${S.camInfo && S.camInfo.get(c.id) ? t('cam_res_now', { v: resText(S.camInfo.get(c.id)) }) : ''}</span>
                   ${c.mainRes ? ' ' + t('cam_res_main', { v: resText({ width: c.mainRes.w, height: c.mainRes.h, fps: c.mainRes.fps }) }) : ''}${c.subRes ? ' ' + t('cam_res_sub', { v: resText({ width: c.subRes.w, height: c.subRes.h, fps: c.subRes.fps }) }) : ''}
                   ${c.mainBad ? ' ' + t('cam_res_too_big') + '.' : ''} ${t('cam_res_hint')}</small>` : ''}
                 ${pr.dvr ? `<div class="grid2 cdvr-row"><label>${t('cam_channel')}<input class="cch" type="text" inputmode="numeric" min="1" max="64" inputmode="numeric" value="${c.channel || 1}"></label><div style="align-self:end"><button type="button" class="cnextch">${t('cam_next_channel')}</button></div></div><small class="muted">${t('cam_channel_hint')}</small>` : ''}
                 <small class="muted">${t('cam_help_' + pk)}</small>`}
               <div class="grid2"><label>${t('cam_fps')}<input class="cfps" type="text" inputmode="numeric" min="1" max="10" value="${c.fps || 4}"></label><div style="align-self:end"><button type="button" class="ctest">${t('cam_test')}</button></div></div><div class="ctestres"></div>`;
            })()}
          <label>${t('cam_role')}<select class="crole"><option value="door" ${camRole(c) === 'door' ? 'selected' : ''}>${t('cam_role_door')}</option><option value="counter" ${camRole(c) === 'counter' ? 'selected' : ''}>${t('cam_role_counter')}</option></select><small class="muted" style="font-weight:400">${t('cam_role_hint')}</small></label>
          <div class="czone-row"><span>${c.zone ? `<b>${t('zone_on')}</b>` : t('zone_off')}</span><button type="button" class="czone">${t(c.zone ? 'zone_change' : 'zone_set')}</button></div>
        </div>`).join('')}</div>
        ${OFFLINE && helper && !helper.native && !helper.available ? `<div class="helper-box"><b>${t('helper_title')}</b><p class="muted" style="margin:4px 0 8px">${t('helper_body')}</p><button type="button" id="helperRecheck">${t('helper_check')}</button></div>` : ''}
        <div class="actions"><button id="addWeb">${t(isPhone ? 'cam_add_phone' : 'cam_add_webcam')}</button><button id="addStream">${t('cam_add_wifi')}</button><span style="flex:1"></span><button class="primary" id="camSave">${t('save')}</button></div>
        ${OFFLINE ? `<p class="muted" style="margin-top:14px">${t('cctv_offline_hint')}</p>` : `<h2 style="margin-top:26px">${t('bridges')}</h2>`}
        <div class="${OFFLINE ? 'hidden' : ''}">
        ${!WEB ? `<label class="check" style="display:flex;gap:8px;align-items:flex-start;margin-bottom:4px"><input type="checkbox" id="hostBridge" ${local.bridgeHost && local.bridgeHost.enabled ? 'checked' : ''}> <span>${t('bridge_host')}<br><small class="muted">${t('bridge_host_hint')}</small></span></label>` : ''}
        ${bridgeList.length ? `<table><tbody>${bridgeList.map((b) => `<tr><td><b>${esc(b.name)}</b><br><small class="muted">${esc(b.version || '')}</small></td><td><span class="chip ${b.online ? 'clear' : 'owes'}">${b.online ? t('bridge_online') : t('bridge_offline')}</span></td><td><button data-rmb="${esc(b.id)}" class="danger">${t('cam_remove')}</button></td></tr>`).join('')}</tbody></table>` : `<p class="muted">${t('bridge_none')}</p>`}
        <div class="actions" style="margin-top:10px"><button id="pairBridge">${t('bridge_pair')}</button></div></div>`;
      const read = () => $$('.cam-cfg', body).forEach((el) => {
        const c = cams[+el.dataset.i];
        c.name = $('.cname', el).value; c.enabled = $('.cen', el).checked;
        const ro = $('.crole', el); if (ro) c.role = ro.value;
        if (c.kind === 'webcam') { c.deviceId = $('.cdev', el).value; const f = $('.cface', el); if (f) c.facing = f.value; }
        else {
          const v = (sel) => { const x = $(sel, el); return x ? x.value : undefined; };
          c.preset = v('.cpreset') || 'custom';
          if (CAM_PRESETS[c.preset].custom) c.url = (v('.curl') || '').trim();
          else {
            c.ip = (v('.cip') || '').trim();
            if ($('.cuser', el)) { c.user = v('.cuser').trim(); c.pass = v('.cpass'); }
            const ch = $('.cch', el); if (ch) c.channel = Math.min(64, Math.max(1, Math.round(+ch.value || 1)));
            const rs = $('.cres', el);
            if (rs) {
              if (rs.value !== resOf(c)) { c.mainBad = false; c.hdAuto = rs.value === 'auto' && NATIVE; } // a new choice: try again
              c.res = rs.value;
              const i = cams.indexOf(c);
              c.sub = subFor(c, cams.slice(0, i).filter((x) => x.kind === 'stream' && x.sub === false && resOf(x) === 'auto').length);
            }
            c.url = camUrlFor(c);
          }
          c.fps = Math.max(1, Math.min(10, +v('.cfps') || 4));
          const br = $('.cbr', el); if (br) c.bridgeId = br.value;
        }
      });
      $$('.crm', body).forEach((b) => (b.onclick = () => { read(); cams.splice(+b.closest('.cam-cfg').dataset.i, 1); draw(); }));
      $$('.ctest', body).forEach((b) => (b.onclick = async () => {
        read();
        const el = b.closest('.cam-cfg'), res = $('.ctestres', el), c = cams[+el.dataset.i];
        if (ONLINE_WEB && !c.bridgeId) { res.innerHTML = `<small class="err">${t('bridge_needed')}</small>`; return; }
        res.innerHTML = `<small>${t('cam_testing')}</small>`;
        try { const img = await fl.call('camera.test', { url: c.url, bridgeId: c.bridgeId }); res.innerHTML = `<small class="minus">${t('cam_test_ok')}</small><br><img src="${img}">`; sceneHashOf(img).then((h) => { if (h) c.sceneHash = h; }); }
        catch (e) { const m = String(e.message || e); res.innerHTML = `<small class="err">${esc(/^[a-z_]+$/.test(m) ? t(m) : m)}</small>`; }
      }));
      $('#addWeb').onclick = () => { read(); cams.push({ id: crypto.randomUUID(), name: (isPhone ? t('cam_phone_name') : 'Camera') + ' ' + (cams.length + 1), kind: 'webcam', deviceId: isPhone ? '' : (devices[0] || {}).deviceId || '', facing: 'environment', enabled: true }); draw(); };
      $('#addStream').onclick = () => {
        read();
        const online = bridgeList.find((b) => b.online) || bridgeList[0];
        cams.push({ id: crypto.randomUUID(), name: t('cam_wifi_name') + ' ' + (cams.length + 1), kind: 'stream', preset: 'imou', ip: '', user: 'admin', pass: '', res: NATIVE ? 'auto' : 'low', sub: !NATIVE || cams.filter((x) => x.kind === 'stream' && x.sub === false).length >= MAX_HD, hdAuto: NATIVE, url: '', fps: 4, enabled: true, bridgeId: ONLINE_WEB && online ? online.id : '' });
        draw();
      };
      $$('.cpreset', body).forEach((sel) => (sel.onchange = () => {
        read();
        const c = cams[+sel.closest('.cam-cfg').dataset.i], p = CAM_PRESETS[sel.value];
        if (p && !p.custom && !c.user) c.user = p.user;
        if (p && !p.custom) c.url = camUrlFor(c);
        draw();
      }));
      $$('.cnextch', body).forEach((b) => (b.onclick = () => {
        read();
        const c = cams[+b.closest('.cam-cfg').dataset.i];
        if (cams.length >= 8) { toast(t('cam_max'), 'bad'); return; }
        const n = { ...c, id: crypto.randomUUID(), channel: (c.channel || 1) + 1, zone: null, sceneHash: '', mainRes: undefined, subRes: undefined, hdOk: false, mainBad: false };
        n.name = `${t('cam_wifi_name')} ${cams.length + 1} (${t('cam_channel')} ${n.channel})`;
        n.url = camUrlFor(n);
        cams.push(n); draw();
      }));
      $$('.czone', body).forEach((b) => (b.onclick = () => { read(); const c = cams[+b.closest('.cam-cfg').dataset.i]; zoneDialog(c, () => draw()); }));
      $$('.cqr', body).forEach((b) => (b.onclick = async () => {
        read();
        const el = b.closest('.cam-cfg'), c = cams[+el.dataset.i];
        const done = await stickerConnect(c, b.classList.contains('cqrp'));
        draw();
        if (done) { const res = $('.ctestres', $(`.cam-cfg[data-i="${cams.indexOf(c)}"]`)); if (res) res.innerHTML = `<small class="minus">${t('cam_test_ok')}</small><br><img src="${done}">`; }
      }));
      $$('.cscan', body).forEach((b) => (b.onclick = () => { read(); scanDialog(cams[+b.closest('.cam-cfg').dataset.i], () => draw()); }));
      const hr = $('#helperRecheck'); if (hr) hr.onclick = () => renderSettings();
      $('#camSave').onclick = async () => {
        read();
        if (ONLINE_WEB && cams.some((c) => c.kind === 'stream' && c.enabled && !c.bridgeId)) { toast(t('bridge_needed'), 'bad'); return; }
        const missing = cams.find((c) => c.kind === 'stream' && c.enabled && !c.url);
        if (missing) { toast(t('cam_need_ip', { name: missing.name }), 'bad'); return; }
        await saveLocal({ cameras: cams.slice(0, 8) }); applyCameras(); toast(t('saved'));
      };
      const hb = $('#hostBridge');
      if (hb) hb.onchange = async () => { await saveLocal({ bridgeHost: { enabled: hb.checked } }); setTimeout(() => renderSettings(), 2500); };
      $$('[data-rmb]', body).forEach((b) => (b.onclick = async () => {
        const br = bridgeList.find((x) => x.id === b.dataset.rmb);
        if (!confirm(t('bridge_remove_confirm', { name: br ? br.name : '' }))) return;
        await call('bridge.remove', { id: b.dataset.rmb });
        renderSettings();
      }));
      $('#pairBridge').onclick = async () => {
        const r = await call('bridge.pairCode');
        const pretty = r.code.slice(0, 4) + ' ' + r.code.slice(4);
        openDialog({ html: `<h2>${t('bridge_code_title')}</h2><p>${t('bridge_code_help')}</p><div style="font:700 40px ui-monospace,Consolas,monospace;letter-spacing:4px;text-align:center;background:var(--soft);border-radius:12px;padding:16px">${pretty}</div>
          <div class="dlg-foot"><button type="button" class="primary" data-close>${t('close')}</button></div>`, onClose: () => renderSettings() });
      };
    };
    draw();
  }

  function setRecognition(body) {
    const r = S.app.local.recognition;
    body.innerHTML = `<h2>${t('set_recognition')}</h2><div id="fmBox"></div><form class="form" id="recForm">
      <label>${t('rec_threshold')}: <span id="thv"></span><input type="range" name="threshold" min="0.35" max="0.65" step="0.01" value="${r.threshold}">
        <div style="display:flex;justify-content:space-between"><small>${t('rec_strict')}</small><small>${t('rec_loose')}</small></div><small class="muted" style="font-weight:400">${t('rec_threshold_hint')}</small></label>
      <label>${t('rec_mode')}<select name="mode"><option value="fast">${t('rec_fast')}</option><option value="accurate">${t('rec_accurate')}</option></select></label>
      <label>${t('rec_visit_gap')}<input name="gap" type="text" inputmode="numeric" min="1" max="1440" value="${r.visitGapMin}"></label>
      <label>${t('rec_pass_sec')}<input name="passSec" type="text" inputmode="numeric" min="2" max="600" value="${r.passSec || 10}"><small class="muted" style="font-weight:400">${t('rec_pass_hint')}</small></label>
      <label>${t('rec_summary_at')}<input name="summaryAt" type="time" value="${esc(r.summaryAt === 'off' ? '' : r.summaryAt || '21:00')}"><small class="muted" style="font-weight:400">${t('rec_summary_hint')}</small></label>
      ${(() => { const w = accuracy(7), m = accuracy(30); return `<div class="acc-box"><b>${t('acc_title')}</b><div>${t('acc_line', { days: 7, rec: w.rec, corr: w.corr, pct: w.pct == null ? '—' : w.pct + '%' })}</div><div>${t('acc_line', { days: 30, rec: m.rec, corr: m.corr, pct: m.pct == null ? '—' : m.pct + '%' })}</div><small class="muted">${t('acc_hint')}</small></div>`; })()}
      <label class="check"><input type="checkbox" name="sound" ${r.sound ? 'checked' : ''}> ${t('rec_sound')}</label>
      <label class="check"><input type="checkbox" name="learn" ${r.learn !== false ? 'checked' : ''}> ${t('rec_learn')}<small class="muted" style="display:block;font-weight:400">${t('rec_learn_hint')}</small></label>
      <label class="check"><input type="checkbox" name="greet" ${r.greet ? 'checked' : ''}> ${t('rec_greet')}</label>
      <label class="check"><input type="checkbox" name="greetDue" ${r.greetDue !== false ? 'checked' : ''}> ${t('rec_greet_due')}</label>
      <label class="check"><input type="checkbox" name="confirmSave" ${S.app.local.confirmAfterSave !== false ? 'checked' : ''}> ${t('set_confirm_save')}</label>
      <label class="check"><input type="checkbox" name="speakOut" ${S.app.local.speakAloud !== false ? 'checked' : ''}> ${t('set_speak_out')}</label>
      ${can('settings.manage') ? `<label>${t('high_due_setting')}<input name="highdue" inputmode="decimal" value="${highDueThreshold() ? esc(M.toInputString(highDueThreshold())) : ''}" placeholder="${t('high_due_off')}"></label>` : ''}
      ${can('settings.manage') ? `<label>${t('round_off_setting')}<select name="roundto">${[['0', t('round_off_none')], ['100', t('round_nearest', { n: '৳1' })], ['500', t('round_nearest', { n: '৳5' })], ['1000', t('round_nearest', { n: '৳10' })]].map(([v, l]) => `<option value="${v}" ${String((S.settings.counter || {}).roundTo || '0') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
      ${can('settings.manage') ? `<label>${t('quick_baki_stale_label')}<input name="qbstale" type="text" inputmode="numeric" min="0" max="365" value="${esc(String((S.settings.counter || {}).quickBakiStaleDays == null ? 7 : (S.settings.counter || {}).quickBakiStaleDays))}" placeholder="7"></label>` : ''}
      ${can('settings.manage') ? `<label>${t('set_areas')}<input name="areas" autocomplete="off" value="${esc(areaList().join(', '))}" placeholder="${t('set_areas_ph')}"><small class="muted" style="font-weight:400">${t('set_areas_hint')}</small></label>` : ''}
      ${can('settings.manage') && !(S.bio && S.bio.supported) ? `<label>${t('idle_lock')}<input name="idle" type="text" inputmode="numeric" min="0" max="240" value="${S.app.local.idleLockMin || 0}"></label>` : ''}
      <div><button class="primary">${t('save')}</button></div></form>`;
    faceMoveBox($('#fmBox'));
    const f = $('#recForm');
    f.mode.value = r.mode;
    const thv = () => { $('#thv').textContent = digits((+f.threshold.value).toFixed(2)); };
    f.threshold.oninput = thv; thv();
    f.onsubmit = async (e) => {
      e.preventDefault();
      const patch = { recognition: { ...r, threshold: +f.threshold.value, mode: f.mode.value, visitGapMin: Math.max(1, +f.gap.value || 2), gapReviewed: true, passSec: Math.max(2, Math.min(600, +f.passSec.value || 10)), summaryAt: f.summaryAt.value || 'off', sound: f.sound.checked, learn: f.learn.checked, engine: f.engine ? f.engine.value : r.engine, greet: f.greet.checked, greetDue: f.greetDue.checked } };
      if (f.idle) patch.idleLockMin = Math.max(0, +f.idle.value || 0);
      patch.confirmAfterSave = !!f.confirmSave.checked; patch.speakAloud = !!f.speakOut.checked;
      if (f.highdue || f.roundto || f.qbstale) {
        const value = {};
        if (f.areas) value.areas = String(f.areas.value || '').split(/[,،|\n]/).map((x) => x.trim()).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join('|').slice(0, 1000);
        if (f.highdue) value.highDue = String(String(f.highdue.value).trim() ? M.toPaisa(f.highdue.value) : 0);
        if (f.roundto) value.roundTo = String(f.roundto.value || '0');
        if (f.qbstale) value.quickBakiStaleDays = String(Math.max(0, Math.min(365, parseInt(f.qbstale.value, 10) || 0)));
        try { S.settings = await call('svc.saveSettings', { key: 'counter', value }, { quiet: true }); } catch (e) {}
      }
      await saveLocal(patch);
    };
  }

  /** Customers saved with the old face engine: who is still being moved to the phone engine. */
  async function faceMoveBox(host) {
    if (!host || !NATIVE || !vision || vision.kind !== 'sface') return;
    let st;
    try { st = await fl.call('svc.faceMoveStatus'); } catch (e) { return; }
    if (!st.waiting.length && !st.fromPhoto.length) return;
    const failed = !!vision.classicFailed;
    const row = (c) => `<div class="fm-row"><span>${esc(c.name || t('quick_baki'))}</span>${can('customer.face') ? `<button type="button" class="ghost sm" data-fmface="${esc(c.id)}">${t('add_face')}</button>` : ''}</div>`;
    host.innerHTML = `<div class="fm-box${failed && st.waiting.length ? ' bad' : ''}"><b>${t('fm_title')}</b>
      <p>${st.waiting.length ? t(failed ? (st.waiting.length === 1 ? 'fm_waiting_failed_one' : 'fm_waiting_failed') : 'fm_waiting', { n: digits(st.waiting.length) }) : ''} ${st.fromPhoto.length ? t('fm_from_photo', { n: digits(st.fromPhoto.length) }) : ''}</p>
      ${st.waiting.length ? `<details${failed ? ' open' : ''}><summary>${t('fm_see_who')}</summary>${st.waiting.map(row).join('')}</details>` : ''}</div>`;
    $$('[data-fmface]', host).forEach((b) => (b.onclick = () => { const c = S.byId.get(b.dataset.fmface); if (c) addFaceDialog(c); }));
    window.__flFaceMove = { waiting: st.waiting.length, fromPhoto: st.fromPhoto.length, failed }; // (tests)
  }

  /** Settings > Privacy & data > Fingerprint unlock (only on a phone with a fingerprint saved). */
  async function setFingerprint(body) {
    const st = S.bio || {}, me = S.app.me, owner = me.role === 'owner', canLock = can('settings.manage');
    const cur = Number(S.app.local.idleLockMin) || 0;
    const mins = [1, 2, 5, 10]; if (cur && !mins.includes(cur)) mins.push(cur);
    const sw = (id, on, dis) => `<label class="sw"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} ${dis ? 'disabled' : ''}><i></i></label>`;
    const row = (icon, title, sub, ctl) => `<div class="bio-row"><span class="bi">${icon}</span><div class="bt"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div>${ctl}</div>`;
    const I = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    body.innerHTML = `<h2>${t('bio_page')}</h2><p class="muted" style="margin-top:-6px">${esc(me.name)} (${t('role_' + me.role)}) · ${t('bio_this_phone')}</p>
      ${st.changed ? `<div class="bio-msg">${t('bio_changed')}</div>` : ''}
      <div class="bio-rows">
        ${st.allowed ? row(ICON_FP, t('bio_unlock'), t('bio_unlock_sub'), sw('bioOn', st.enabled)) : ''}
        ${row(I('<path d="M12 3 5 5.8v5.7c0 4.3 2.9 7.5 7 9 4.1-1.5 7-4.700 7-9V5.800z"/><path d="M12 9v4"/><path d="M12 16v.1"/>'), t('bio_ask'), t('bio_ask_sub'), sw('bioAsk', st.ask))}
        ${row(I('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'), t('bio_autolock'), '', `<select id="bioLock" ${canLock ? '' : 'disabled'}>${mins.sort((a, b) => a - b).map((m) => `<option value="${m}" ${m === cur ? 'selected' : ''}>${t('bio_after_min', { n: m })}</option>`).join('')}<option value="0" ${cur ? '' : 'selected'}>${t('bio_never')}</option></select>`)}
        ${owner ? row(I('<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.500c.4-3.300 2.800-5.200 6-5.200s5.600 1.900 6 5.200"/><path d="M15.500 5.600a3.200 3.200 0 0 1 0 5.800"/><path d="M17.500 14.700c2 .7 3.200 2.300 3.500 4.800"/>'), t('bio_staff'), t('bio_staff_sub'), sw('bioStaff', st.allowStaff)) : ''}
      </div>
      <div class="bio-note"><b>${t('bio_note1')}</b><small>${t('bio_note1_sub')}</small></div>
      <div class="bio-note"><b>${t('bio_note2')}</b><small>${t('bio_note2_sub')}</small></div>`;
    const again = async () => { await refreshBio(); if (S.settingsTab === 'fingerprint') renderSettings(); };
    const on = $('#bioOn');
    if (on) on.onchange = async () => {
      if (!on.checked) { await call('bio.disable'); toast(t('bio_off_done')); return again(); }
      on.checked = false; // stays off until the PIN and one fingerprint check both pass
      let res = null;
      await askPin(t('bio_unlock'), async (pin) => { res = await fl.call('bio.enable', { pin, ...bioTexts() }); });
      if (res && res.result === 'ok') toast(t('bio_on_done'));
      else if (res && res.result !== 'cancel' && res.result !== 'usePin') toast(t('bio_on_failed'), 'bad');
      again();
    };
    $('#bioAsk').onchange = async (e) => {
      const want = e.target.checked;
      if (!want && !(await sure())) { e.target.checked = true; return; } // switching the extra check off is itself a sensitive action
      await call('bio.setAsk', { on: want }); again();
    };
    const lk = $('#bioLock'); if (lk && canLock) lk.onchange = async () => { await saveLocal({ idleLockMin: Math.max(0, +lk.value || 0) }); setupIdleLock(); toast(t('saved')); };
    const stf = $('#bioStaff'); if (stf) stf.onchange = async () => { await call('bio.allowStaff', { on: stf.checked }); await refreshState(); again(); };
  }
  async function setPrivacy(body) {
    const retention = (S.settings && S.settings.privacy && S.settings.privacy.faceRetentionMonths) || '12';
    const canManage = can('settings.manage');
    const months = [['0', t('retention_off')], ['6', t('months_n', { n: 6 })], ['12', t('months_n', { n: 12 })], ['24', t('months_n', { n: 24 })]];
    const shareWire = () => { const sc = $('#shareCat'); if (sc) sc.onchange = async (e) => { try { S.settings = await call('svc.saveSettings', { key: 'catalog', value: { share: e.target.checked } }); toast(t('saved')); } catch (er) { e.target.checked = !e.target.checked; } }; };
    setTimeout(shareWire, 0);
    body.innerHTML = `<h2>${t('set_privacy')}</h2>
      ${S.bio && S.bio.supported ? `<button type="button" class="bio-link" id="bioOpen"><span class="bi">${ICON_FP}</span><span class="bl"><b>${t('bio_page')}</b><small>${t(S.bio.enabled ? 'bio_state_on' : 'bio_state_off')}</small></span><i>›</i></button>` : ''}
      <div class="form">
        <label class="check"><input type="checkbox" id="hideAmt" ${amountsHidden() ? 'checked' : ''}> ${t('hide_amounts')}</label>
        <small class="muted" style="margin-top:-6px">${t('hide_amounts_hint')}</small>
      </div>
      <div class="form" style="margin-top:14px"><label class="check share-cat"><input type="checkbox" id="shareCat" ${String((S.settings.catalog || {}).share) === 'false' ? '' : 'checked'} ${can('settings.manage') ? '' : 'disabled'}> <span><b>${t('share_catalog')}</b><small>${t('share_catalog_hint')}</small></span></label></div>
      ${statsCfg() ? `<div class="form" style="margin-top:14px">
        <label class="check"><input type="checkbox" id="statsOn" ${S.app.local.statsOff ? '' : 'checked'}> ${t('stats_toggle')}</label>
        <small class="muted" style="margin-top:-6px">${t('stats_toggle_hint')}</small>
      </div>` : ''}
      ${can('customer.delete') ? `<h3 style="margin-top:22px">${t('visit_history_h')}</h3>
      <div class="form"><p class="muted" style="margin:0" id="visitCountTx">${t('visit_history_hint')}</p>
        <div><button type="button" class="danger ghost" id="delAllVisits">${t('del_all_visits')}</button></div></div>` : ''}
      <h3 style="margin-top:22px">${t('retention_title')}</h3>
      <div class="form">
        <label>${t('retention_label')}<select id="ret" ${canManage ? '' : 'disabled'}>${months.map(([v, l]) => `<option value="${v}" ${v === retention ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <small class="muted" style="margin-top:-6px">${t('retention_hint')}</small>
        ${canManage ? `<div><button id="purgeNow">${t('purge_now')}</button></div>` : ''}
      </div>
      ${OFFLINE ? '<div id="vaultBox"></div>' : ''}
      ${OFFLINE ? `<h3 style="margin-top:22px">${t('usage_h')}</h3>
      <div class="form"><label class="check"><input type="checkbox" id="usageOn"> ${t('usage_toggle')}</label>
        <small class="muted" style="margin-top:-6px">${t('usage_hint')}</small></div>
      <div class="privacy-doc"><h3>${t('pv_h_phone')}</h3><p>${t('pv_phone')}</p>
        <h3>${t('pv_h_cloud')}</h3><p>${t('pv_cloud')}</p><p>${t('vn_backup_only')}</p>
        <h3>${t('pv_h_usage')}</h3><p>${t('pv_usage')}</p>
        <h3>${t('pv_h_delete')}</h3><p>${t('pv_delete')}</p></div>` : ''}
      <p class="muted" style="margin-top:18px"><small>${t('privacy_law_note')}</small></p>`;
    if (OFFLINE) fl.call('usage.get').then((u) => { const c = $('#usageOn'); if (!c) return; c.checked = u.consent === true; c.onchange = async () => { await fl.call('usage.set', { on: c.checked }); toast(t('saved')); }; }).catch(() => {});
    if (OFFLINE) renderVault();
    const bo = $('#bioOpen'); if (bo) bo.onclick = () => { S.settingsTab = 'fingerprint'; S.settingsOpen = true; renderSettings(); backGuard(); };
    const dav = $('#delAllVisits');
    if (dav) {
      fl.call('svc.visitCount').then((n) => { const el = $('#visitCountTx'); if (el) el.textContent = t('visit_history_count', { n }); }).catch(() => {});
      dav.onclick = async () => {
        const n = await fl.call('svc.visitCount');
        if (!n) { toast(t('del_visits_none')); return; }
        if (!confirm(t('del_all_visits_confirm', { n }))) return;
        const r = await call('svc.deleteVisits', { all: true });
        toast(t('del_visits_done', { n: r.deleted })); reloadCustomers(); renderSettings();
      };
    }
    $('#hideAmt').onchange = async (e) => { await saveLocal({ hideAmounts: e.target.checked }); };
    if ($('#statsOn')) $('#statsOn').onchange = async (e) => { await saveLocal({ statsOff: !e.target.checked }); if (e.target.checked) { localStorage.setItem('fl.statsNoticed', '1'); } };
    const ret = $('#ret');
    if (ret && canManage) ret.onchange = async () => { S.settings = await call('svc.saveSettings', { key: 'privacy', value: { faceRetentionMonths: ret.value } }); toast(t('saved')); };
    const pn = $('#purgeNow');
    if (pn) pn.onclick = async () => { if (!(await sure())) return; const r = await call('privacy.purgeNow'); toast(r.purged ? t('purged_toast', { n: r.purged }) : t('purged_none')); reloadCustomers(); reloadDetail(); };
  }

  async function renderVault() {
    const box = $('#vaultBox'); if (!box) return;
    let st; try { st = await fl.call('vault.status'); } catch (e) { return; }
    const owner = can('settings.manage');
    box.innerHTML = `<h3 style="margin-top:22px">${t('device_protection')}</h3>
      <p class="muted" style="margin-top:-4px">${t('vault_hint')}</p>
      ${!st.supported ? `<p class="muted">${t('vault_unsupported')}</p>`
        : st.protected ? `<p class="minus">✓ ${t('vault_on')}</p>${owner ? `<div class="actions"><button id="vChange">${t('vault_change')}</button><button class="danger" id="vOff">${t('vault_off')}</button></div>` : ''}`
        : `<div class="actions">${owner ? `<button class="primary" id="vOn">${t('vault_turn_on')}</button>` : `<span class="muted">${t('owner_only')}</span>`}</div>`}`;
    const on = $('#vOn'); if (on) on.onclick = vaultEnableDialog;
    const ch = $('#vChange'); if (ch) ch.onclick = vaultChangeDialog;
    const off = $('#vOff'); if (off) off.onclick = vaultDisableDialog;
  }
  function vaultEnableDialog() {
    openDialog({
      html: `<h2>${t('vault_turn_on')}</h2><p class="muted">${t('vault_set_hint')}</p>
        <label>${t('set_passcode')}<input type="password" name="p1" autocomplete="new-password"></label>
        <label>${t('confirm_passcode')}<input type="password" name="p2" autocomplete="new-password"></label>${foot(t('vault_turn_on'))}`,
      async onSubmit(f) {
        if (f.p1.value.trim().length < 4) fail(t('passcode_short'));
        if (f.p1.value !== f.p2.value) fail(t('passcodes_differ'));
        const r = await call('vault.enable', { passcode: f.p1.value }, { quiet: true });
        showRecoveryCode(r.recoveryCode);
        renderVault();
      },
    });
  }
  function showRecoveryCode(code) {
    openDialog({
      html: `<h2>${t('recovery_code')}</h2><p>${t('recovery_code_hint')}</p>
        <div class="keybox" style="font-size:20px;letter-spacing:2px;text-align:center;user-select:all">${esc(code)}</div>
        <div class="actions" style="margin-top:10px"><button type="button" id="cpRec">${t('copy')}</button></div>
        <label class="check"><input type="checkbox" name="saved"> ${t('recovery_saved')}</label>${foot(t('done'))}`,
      onOpen() { $('#cpRec').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(code); toast(t('copied')); }; },
      onSubmit(f) { if (!f.saved.checked) fail(t('recovery_confirm')); },
    });
  }
  function vaultChangeDialog() {
    openDialog({
      html: `<h2>${t('vault_change')}</h2>
        <label>${t('current_passcode')}<input type="password" name="cur" autocomplete="current-password"></label>
        <label>${t('new_passcode')}<input type="password" name="n1" autocomplete="new-password"></label>
        <label>${t('confirm_passcode')}<input type="password" name="n2" autocomplete="new-password"></label>${foot(t('save'))}`,
      async onSubmit(f) {
        if (f.n1.value.trim().length < 4) fail(t('passcode_short'));
        if (f.n1.value !== f.n2.value) fail(t('passcodes_differ'));
        await call('vault.changePasscode', { current: f.cur.value, next: f.n1.value }, { quiet: true });
        toast(t('saved'));
      },
    });
  }
  function vaultDisableDialog() {
    openDialog({
      html: `<h2>${t('vault_off')}</h2><p class="muted">${t('vault_off_hint')}</p>
        <label>${t('unlock_secret')}<input type="password" name="secret" autocomplete="current-password"></label>${foot(t('vault_off'))}`,
      async onSubmit(f) {
        await call('vault.disable', { secret: f.secret.value }, { quiet: true });
        toast(t('vault_off_done'));
        renderVault();
      },
    });
  }

  async function setStaff(body) {
    const list = await call('svc.listStaff');
    body.innerHTML = `<h2>${t('set_staff')}</h2><table><thead><tr><th>${t('staff_name')}</th><th>${t('role')}</th><th>${t('active')}</th><th></th></tr></thead><tbody>
      ${list.map((s) => `<tr><td><div class="who">${staffImg(s)}<span>${esc(s.name)}</span></div></td><td>${t('role_' + s.role)}</td><td>${s.active ? '✓' : '—'}</td><td><button data-sid="${esc(s.id)}">${t('edit')}</button></td></tr>`).join('')}</tbody></table><br>
      <button class="primary" id="addStaff">${t('staff_add')}</button>
      ${S.app && S.app.me && S.app.me.role === 'owner' ? `<div class="look-sec" style="margin-top:16px"><label class="check big-check"><input type="checkbox" id="vnStaffOn" ${VN.info.staffOn !== false ? 'checked' : ''}> <span><b>${t('vn_staff')}</b><small class="muted">${t('vn_staff_sub')}</small></span></label></div>` : ''}`;
    { const v = $('#vnStaffOn', body); if (v) v.onchange = async (e) => { try { await call('svc.saveSettings', { key: 'voicenotes', value: { staff: e.target.checked ? 'true' : 'false' } }, { quiet: true }); await vnInfo(); } catch (er) { toast(er.message, 'bad'); } }; } // b083
    const dialog = (s) => openDialog({
      html: `<h2>${t('staff_title')}</h2>
        <div class="pphoto"><div class="pphoto-box" id="spBox"><span class="pphoto-none">${t('photo_none')}</span></div>
          <div class="pphoto-btns"><button type="button" id="spCam" class="ico-btn">${ICON.camera}<span>${t('photo_take')}</span></button><button type="button" id="spGal" class="ico-btn">${ICON.image}<span>${t('photo_gallery')}</span></button><button type="button" class="ghost hidden" id="spDel">${t('photo_remove')}</button></div>
          <input type="file" id="spCamIn" accept="image/*" capture="user" hidden><input type="file" id="spGalIn" accept="image/*" hidden></div>
        <label>${t('staff_name')}<input name="name" value="${esc(s ? s.name : '')}"></label>
        <label>${t('role')}<select name="role"><option value="cashier">${t('role_cashier')}</option><option value="manager">${t('role_manager')}</option><option value="owner">${t('role_owner')}</option></select></label>
        <label>${s ? t('new_pin') : t('pin')}<input name="pin" type="password" inputmode="numeric" autocomplete="new-password"></label>
        ${s ? `<label class="check"><input type="checkbox" name="active" ${s.active ? 'checked' : ''}> ${t('active')}</label>` : ''}${foot()}`,
      onOpen(f) {
        f.role.value = s ? s.role : 'cashier';
        f._photo = undefined; // undefined = unchanged, '' = removed, data URL = new
        const show = (src) => { $('#spBox').innerHTML = src ? `<img src="${src}" alt="">` : `<span class="pphoto-none">${t('photo_none')}</span>`; $('#spDel').classList.toggle('hidden', !src); };
        if (s && s.photo) show(s.photo);
        const picked = async (inp) => {
          const file = inp.files && inp.files[0]; inp.value = '';
          if (!file) return;
          try { f._photo = await smallPicture(file); show(f._photo); } catch (e) { toast(e.message || t('photo_failed'), 'bad'); }
        };
        $('#spCam').onclick = () => $('#spCamIn').click();
        $('#spGal').onclick = () => $('#spGalIn').click();
        $('#spCamIn').onchange = (e) => picked(e.target);
        $('#spGalIn').onchange = (e) => picked(e.target);
        $('#spDel').onclick = () => { f._photo = ''; show(''); };
      },
      async onSubmit(f) {
        if (!f.name.value.trim()) fail(t('name_needed'));
        await call('svc.saveStaff', { id: s && s.id, name: f.name.value, role: f.role.value, pin: f.pin.value || undefined, active: f.active ? f.active.checked : true, ...(f._photo !== undefined ? { photo: f._photo } : {}) }, { quiet: true });
        toast(t('saved')); renderSettings();
      },
    });
    $$('[data-sid]', body).forEach((b) => (b.onclick = () => dialog(list.find((x) => x.id === b.dataset.sid))));
    $('#addStaff').onclick = () => dialog(null);
  }

  function setSms(body) {
    const s = S.settings.sms, u = S.app.smsUsage;
    const key = (tone, l) => (tone === 'normal' ? 'template_' + l : tone + '_' + l);
    let tone = s.tone || 'normal';
    body.innerHTML = `<h2>${t('set_sms')}</h2><form class="form" id="smsForm">
      ${u ? `<div class="banner info">${t('sms_usage', { used: u.used, quota: u.quota })}</div>` : ''}
      <p class="muted">${t('sms_tones_intro')}</p>
      <div class="rm-tones" role="radiogroup">${['soft', 'normal', 'urgent'].map((k) => `<button type="button" role="radio" class="chip rm-tone${k === tone ? ' on' : ''}" data-tone="${k}" aria-checked="${k === tone}">${t('rm_tone_' + k)}</button>`).join('')}</div>
      <label>${t('sms_template_bn')}<textarea name="bn" rows="3"></textarea></label><div class="sms-count" id="smsCntBn"></div>
      <label>${t('sms_template_en')}<textarea name="en" rows="3"></textarea></label><div class="sms-count" id="smsCntEn"></div>
      <small class="muted">${t('sms_vars')}</small>
      <label class="check"><input type="checkbox" name="deftone"> ${t('sms_default_tone')}</label>
      <label>${t('sms_default_lang')}<select name="lang"><option value="bn">বাংলা</option><option value="en">English</option></select></label>
      <div><button class="primary">${t('save')}</button></div></form>`;
    const f = $('#smsForm');
    f.lang.value = s.lang;
    const draft = { ...s };
    const example = (txt, l) => FLPhone.fillTemplate(txt, { name: l === 'bn' ? 'করিম' : 'Karim', honor: l === 'bn' ? 'ভাই' : '', due: M.format(170500, { lang: l, symbol: l === 'bn' ? '৳' : 'Tk' }), shop: (S.settings.shop && S.settings.shop.name) || 'জয়তুন স্টোর', phone: '' });
    const counts = () => { smsCounter($('#smsCntBn'), example(f.bn.value, 'bn')); smsCounter($('#smsCntEn'), example(f.en.value, 'en')); };
    const show = () => { f.bn.value = draft[key(tone, 'bn')] || ''; f.en.value = draft[key(tone, 'en')] || ''; f.deftone.checked = (draft.tone || 'normal') === tone; counts(); };
    f.bn.oninput = () => { draft[key(tone, 'bn')] = f.bn.value; counts(); };
    f.en.oninput = () => { draft[key(tone, 'en')] = f.en.value; counts(); };
    f.deftone.onchange = () => { if (f.deftone.checked) draft.tone = tone; };
    $$('.rm-tone', f).forEach((b) => (b.onclick = () => { tone = b.dataset.tone; $$('.rm-tone', f).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); }); show(); }));
    show();
    f.onsubmit = async (e) => {
      e.preventDefault();
      const value = { lang: f.lang.value, tone: draft.tone || 'normal' };
      for (const k of ['template_bn', 'template_en', 'soft_bn', 'soft_en', 'urgent_bn', 'urgent_en']) value[k] = draft[k];
      S.settings = await call('svc.saveSettings', { key: 'sms', value }); toast(t('saved'));
    };
  }

  async function setPrinter(body) {
    const p = S.app.local.printer;
    const printers = await fl.call('print.printers').catch(() => []);
    body.innerHTML = `<h2>${t('set_printer')}</h2><form class="form" id="prForm">
      <label class="${WEB ? 'hidden' : ''}">${t('printer')}<select name="dev"><option value="">${t('printer_default')}</option>${printers.map((x) => `<option value="${esc(x.name)}">${esc(x.name)}</option>`).join('')}</select></label>
      <label>${t('paper')}<select name="paper"><option value="80mm">80 mm</option><option value="58mm">58 mm</option><option value="A4">A4</option></select></label>
      <label class="check ${WEB ? 'hidden' : ''}"><input type="checkbox" name="silent" ${p.silent ? 'checked' : ''}> ${t('silent_print')}</label>
      <label class="check"><input type="checkbox" name="auto" ${p.autoPrint ? 'checked' : ''}> ${t('auto_print')}</label>
      <div><button class="primary">${t('save')}</button></div></form>
      <div class="rc-prev-box"><b>${t('rc_preview')}</b><small class="muted">${t('rc_preview_hint')}</small><div id="rcPrev" class="rc-prev"></div></div>`;
    const f = $('#prForm');
    f.dev.value = p.deviceName || ''; f.paper.value = p.paper || '80mm';
    // a sample of how a receipt prints (the last sale), drawn exactly as it goes to the printer: paper stays white
    const preview = async () => {
      const host = $('#rcPrev'); if (!host) return;
      const paper = f.paper.value === 'A4' ? '80mm' : f.paper.value;
      let data = null;
      try { const h = await fl.call('svc.history', { type: 'all', limit: 5, offset: 0 }); const last = h && h.rows && h.rows.find((r) => r.type === 'sale' && !r.voided); if (last) data = await fl.call('svc.getEntry', { id: last.id }); } catch (e) { data = null; }
      if (!data) { host.innerHTML = `<small class="muted">${t('rc_preview_none')}</small>`; return; }
      host.innerHTML = `<img class="receipt-paper rc-img${paper === '58mm' ? ' w58' : ''}" alt="" src="${await thermalReceipt(data, paper)}">`;
    };
    f.paper.onchange = preview; preview();
    f.onsubmit = async (e) => { e.preventDefault(); await saveLocal({ printer: { deviceName: f.dev.value, paper: f.paper.value, silent: f.silent.checked, autoPrint: f.auto.checked } }); };
  }

  async function setBackup(body) {
    const list = await call('backup.list');
    if (OFFLINE) S.backup = await fl.call('backup.status').catch(() => S.backup);
    const A = (OFFLINE && S.backup && S.backup.auto) || null;
    const autoHtml = !A ? '' : !A.supported ? `<p class="muted">${t('auto_unsupported')}</p>` : `<div class="cam-cfg"><b>${t('auto_backup')}</b>
      <p class="muted" style="margin:0">${t(NATIVE ? 'auto_backup_hint_phone' : 'auto_backup_hint')}</p>
      ${A.folder ? (A.permission === 'granted' ? `<p class="minus" style="margin:0">${t('auto_status', { folder: esc(A.folder) })}</p>` : `<p class="hint" style="margin:0">${t(NATIVE ? 'auto_paused_phone' : 'auto_paused')}</p>`) : ''}
      ${A.error ? `<p class="err" style="margin:0">${t('auto_failed', { err: esc(A.error) })}</p>` : ''}
      <div class="actions">${A.folder ? (A.permission === 'granted' ? `<button class="primary" id="aNow">${t('auto_now')}</button>` : `<button class="primary" id="aResume">${t('auto_resume')}</button>`) + `<button id="aChoose">${t('auto_change')}</button><button class="danger" id="aOff">${t('auto_off')}</button>` : `<button class="primary" id="aChoose">${t('auto_choose')}</button>`}</div></div>`;
    const cloudHtml = OFFLINE ? await cloudSection() : '';
    body.innerHTML = `<h2>${t('set_backup')}</h2>${cloudHtml}${OFFLINE ? `<h3 class="bk-file-h">${t('backup_file_title')}</h3>` : ''}<p>${OFFLINE ? t(NATIVE ? 'backup_offline_phone' : 'backup_offline') : WEB ? t('web_backup') : t('backup_auto')}</p>${OFFLINE && S.backup ? (() => { const last = Math.max(S.backup.lastExport || 0, (A && A.folder && A.last) || 0); /* b082: a file saved by hand or the folder's automatic copy, whichever is newest */ return `<p><b id="bkLast">${t('last_backup', { when: last ? fmtDate(last) : t('never') })}</b></p>`; })() : ''}
      ${autoHtml}
      ${OFFLINE && VN.info.allowed ? `<p class="vn-bk" id="vnBk">${li(VN_MIC, 16)}<span>${t('vn_backup_only')}<br><small class="muted" id="vnBkSize">${VN.info.total ? t('vn_size', { n: locDigits(String(VN.info.total)), size: '…' }) : ''}</small></span></p>` : ''}
      <div class="actions"><button class="${A ? '' : 'primary'}" id="bExp">${t('backup_export')}</button><button id="bImp">${t('backup_restore_file')}</button></div><br>
      <table><tbody>${list.map((b) => `<tr><td>${esc(b.name)}</td><td class="num">${fmtNum(Math.round(b.size / 1024))} KB</td><td><button data-b="${esc(b.name)}">${t('backup_restore')}</button></td></tr>`).join('')}</tbody></table>
      ${can('reports.view') ? `<div class="cam-cfg" style="margin-top:16px"><b>${t('export_data')}</b><p class="muted" style="margin:0">${t('export_hint')}</p>
        <div class="actions"><button id="xJson">${t('export_json')}</button><button id="xCustCsv">${t('export_customers_csv')}</button><button id="xTxCsv">${t('export_tx_csv')}</button></div></div>` : ''}`;
    wireCloud(() => { if (S.tab === 'settings' && S.settingsTab === 'backup') renderSettings(); });
    if ($('#vnBkSize') && VN.info.total) fl.call('vn.size').then((z) => { const e = $('#vnBkSize'); if (e) e.textContent = t('vn_size', { n: locDigits(String(z.notes || VN.info.total)), size: bytesText(z.bytes || 0) }); }).catch(() => {}); // b083
    $('#bExp').onclick = async () => { const p = await call('backup.export'); if (p) toast(t('saved')); if (OFFLINE) { S.backup = await fl.call('backup.status'); renderSettings(); renderBanners(); } };
    $('#bImp').onclick = async () => { if (await sure()) call('backup.restore', {}); };
    const on = (id, fn) => { const b = $(id); if (b) b.onclick = fn; };
    on('#aChoose', async () => { try { await fl.call('backup.auto.choose'); await refreshBackup(); if (S.backup.auto.folder) toast(t('auto_done', { folder: S.backup.auto.folder })); } catch (e) { if (!/abort/i.test((e && (e.name + e.message)) || '')) toast(e.message, 'bad'); } });
    on('#aNow', async () => { await call('backup.auto.run'); await refreshBackup(); toast(t('auto_done', { folder: S.backup.auto.folder })); });
    on('#aResume', async () => { await call('backup.auto.resume'); await refreshBackup(); });
    on('#aOff', async () => { await call('backup.auto.off'); await refreshBackup(); });
    $$('[data-b]', body).forEach((b) => (b.onclick = async () => { if (confirm(t('backup_restore_confirm', { name: b.dataset.b })) && (await sure())) call('backup.restore', { name: b.dataset.b }); }));
    const today = toDateInput(Date.now());
    const saveText = (name, content, ext) => fl.call('file.saveText', { name, content, ext });
    on('#xJson', async () => { if (!(await sure())) return; const d = await call('svc.exportData'); await saveText(`faceledger-export-${today}.json`, JSON.stringify(d, null, 2), 'json'); toast(t('saved')); });
    on('#xCustCsv', async () => { if (!(await sure())) return; const d = await call('svc.exportData'); const rows = [['name', 'phone', 'due', 'credit_limit', 'tags', 'last_visit'], ...d.customers.map((c) => [c.name, c.phone, c.due / 100, c.credit_limit / 100, c.tags, c.last_visit ? toDateInput(c.last_visit) : ''])]; await saveText(`faceledger-customers-${today}.csv`, toCsv(rows), 'csv'); toast(t('saved')); });
    on('#xTxCsv', async () => { if (!(await sure())) return; const d = await call('svc.exportData'); const nm = Object.fromEntries(d.customers.map((c) => [c.id, c.name])); const rows = [['date', 'customer', 'type', 'bill', 'paid', 'note'], ...d.entries.map((e) => [toDateInput(e.at), nm[e.customer_id] || '', e.type, (e.total || e.amount || 0) / 100, (e.paid || 0) / 100, e.note])]; await saveText(`faceledger-transactions-${today}.csv`, toCsv(rows), 'csv'); toast(t('saved')); });
  }

  async function setActivity(body) {
    const rows = await call('svc.auditLog', { limit: 300 });
    // one readable block per entry: money as money, a customer's name instead of an id, long text wrapped
    const MONEY = new Set(['total', 'paid', 'amount', 'due', 'discount', 'roundoff', 'refunded', 'price', 'cost', 'extra', 'limit']);
    // b087: hide / show again / delete / undo — one readable line each (what, how much, when; for a delete: the items, how it was allowed)
    const TXA = { 'entry.hide': 'act_tx_hide', 'entry.unhide': 'act_tx_unhide', 'entry.delete': 'act_tx_delete', 'entry.restore': 'act_tx_restore' };
    const txLine = (r) => {
      let o = {}; try { o = JSON.parse(r.detail || '{}'); } catch (e) { o = {}; }
      const bits = [`${esc(txWho(o))} · ${amt(o.amount || 0)} ${esc(txKind(o))} (${esc(fmtDate(o.at, { day: 'numeric', month: 'short' }) + ' ' + fmtTime(o.at))})`];
      if (r.action === 'entry.delete') {
        if (o.items && o.items.length) bits.push(esc(txItems(o.items)) + (o.more > 0 ? '…' : ''));
        if (o.linked && o.linked.length) bits.push(t('act_tx_linked', { a: o.linked.map(([k, a]) => `${amt(a)} ${esc(txKind({ type: k === 'received' ? 'payment' : k === 'return' ? 'return' : 'adjust', kind: k }))}`).join(', ') }));
        if (o.by) bits.push(t('act_tx_by', { name: esc(o.by) }));
        bits.push(t(o.via === 'bio' ? 'act_tx_via_bio' : 'act_tx_via_pin') + (o.approver && o.approver !== r.staff ? ' (' + esc(o.approver) + ')' : ''));
      }
      return `<div class="act act-tx${r.action === 'entry.delete' ? ' del' : ''}"><span class="act-line"><b>${t(TXA[r.action])}:</b> ${bits.join(' · ')}</span><small class="muted">${fmtDate(r.created_at)}${r.staff ? ' · ' + esc(r.staff) : ''}</small></div>`;
    };
    // b091: a line changed / cut / a note written on a khata page — with the old and the new values
    const LNA = { 'line.edit': 'act_line_edit', 'line.cut': 'act_line_cut', 'line.note': 'act_line_note', 'remind.sent': 'act_rm_sent', 'remind.set': 'act_rm_set', 'remind.done': 'act_rm_done', 'page.swap': 'act_page_swap' };
    const lnLine = (r) => {
      let o = {}; try { o = JSON.parse(r.detail || '{}'); } catch (e) { o = {}; }
      const bits = [esc(o.name || ((S.byId.get(r.target_id) || {}).name) || '')];
      if (r.action === 'remind.sent') bits.push(t('rm_via_' + (o.via || 'wa')) + (o.due ? ' · ' + t('kp_total_due') + ' ' + fmt(o.due) : ''));
      else if (r.action === 'remind.set') bits.push(rmWhen(o.at) + (o.amount ? ' · ' + t('rm_said', { a: fmt(o.amount) }) : ''));
      else if (r.action === 'remind.done') { /* (the name says it) */ }
      else if (r.action === 'page.swap') bits.push(t('act_page_swap_d', { n: locDigits(o.page), other: esc(o.other || ''), m: locDigits(o.otherPage) }));
      else if (r.action === 'line.note') bits.push('✎ ' + esc(o.text || ''));
      else {
        bits.push(o.type === 'note' ? '✎ ' + esc(o.what || t('kl_note_tag')) : `${fmt(o.amount || 0)} ${t(o.kind === 'gave' ? 'kp_gave' : 'kp_col_got')} (${esc(fmtDate(o.at, { day: 'numeric', month: 'short' }))})`);
        if (r.action === 'line.edit') bits.push(klChange(o.o || {}, o.n || {}));
        if (o.via) bits.push(t(o.via === 'bio' ? 'act_tx_via_bio' : 'act_tx_via_pin') + (o.approver && o.approver !== r.staff ? ' (' + esc(o.approver) + ')' : ''));
      }
      return `<div class="act act-tx${r.action === 'line.cut' ? ' del' : ''}"><span class="act-line"><b>${t(LNA[r.action])}:</b> ${bits.filter(Boolean).join(' · ')}</span><small class="muted">${fmtDate(r.created_at)}${r.staff ? ' · ' + esc(r.staff) : ''}</small></div>`;
    };
    // b102: every action and every detail in the shop's language — never a raw key ("sale create", "roundoff")
    const ACT_PRE = [['recording.', 'act_recording'], ['call.', 'act_call'], ['promise.cleared', 'act_promise_cleared'], ['cloud.', 'act_cloud']];
    const actName = (a) => { const k = 'act_' + String(a || '').replace(/\./g, '_'); if (I18N.has(k)) return t(k); const pre = ACT_PRE.find(([x]) => String(a || '').startsWith(x)); return t(pre ? pre[1] : 'act_other'); };
    const DL = { total: 'ad_total', paid: 'ad_paid', due: 'ad_due', discount: 'ad_discount', roundoff: 'ad_roundoff', refunded: 'ad_refunded', price: 'ad_price', cost: 'ad_cost', limit: 'ad_limit', extra: 'ad_extra', openingDue: 'ad_opening', expected: 'ad_expected', counted: 'ad_counted', diff: 'ad_diff', to: 'ad_stock_to', n: 'ad_count', count: 'ad_count' };
    const detail2 = (raw) => {
      let o; try { o = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return ''; }
      if (!o || typeof o !== 'object') return '';
      const out = [];
      for (const [k, v] of Object.entries(o)) {
        if (v == null || v === '' || typeof v === 'boolean' || typeof v === 'object') continue;
        if (/Id$/.test(k) || k === 'id') { const c = S.byId.get(v); if (c && c.name) out.push(esc(c.name)); continue; }
        if (k === 'amount' && typeof v === 'number') { out.push(amt(v)); continue; }
        if (typeof v === 'number' && !v && k !== 'counted') continue; // (b102: a zero discount / round-off / old baki says nothing)
        if (MONEY.has(k) && typeof v === 'number') { out.push(`${t(DL[k] || 'ad_amount')} ${amt(v)}`); continue; }
        if (k === 'name' || k === 'tag' || k === 'category' || k === 'note' || k === 'text') { out.push(esc(String(v).slice(0, 80))); continue; }
        if (k === 'phone') { out.push(esc(showPhone(String(v)))); continue; }
        if (k === 'page') { out.push(`${t('page_word')} ${locDigits(v)}`); continue; }
        if ((k === 'at' || k === 'until') && typeof v === 'number' && I18N.okTs(v)) { out.push(esc(fmtDate(v, { day: 'numeric', month: 'short' }) + ' ' + fmtTime(v))); continue; }
        if (DL[k] && typeof v === 'number') out.push(`${t(DL[k])} ${digits(v)}`);
        // (anything else — an internal field — is left out rather than shown in English)
      }
      return out.join(' · ');
    };
    body.innerHTML = `<h2>${t('set_activity')}</h2><div class="actlog">${rows.length ? '' : `<div class="rep-none">${t('rep_nothing')}</div>`}
      ${rows.map((r) => (TXA[r.action] ? txLine(r) : LNA[r.action] ? lnLine(r) : `<div class="act"><div class="act-h"><b>${esc(actName(r.action))}</b><small class="muted">${fmtDate(r.created_at)}</small></div><small class="muted">${[esc(r.staff || ''), detail2(r.detail)].filter(Boolean).join(' · ')}</small></div>`)).join('')}</div>`;
  }

  // ---------- start ----------
  window.addEventListener('error', (e) => console.error('[ui]', e.error || e.message));
  refreshState().catch((e) => { document.body.innerHTML = '<pre>' + esc(e.stack || e.message) + '</pre>'; });
  window.__fl = { S, rmOpen: (x) => rmOpen(x), renderBanners: () => renderBanners(), visitWhen, entry: (id) => entrySheet(id), full: (id) => txFull(id), help: () => openHelp(), markSeen: (id) => S.lastVisit.set(id, { visitId: null, at: Date.now() }), showReco: (id) => { const c = S.byId.get(id); if (c) showReco(c); }, get vision() { return vision; }, showCustomer: (id) => showCustomer(id, false, false), recognized: (id, cam) => onRecognized(id, cam, true), maybeSendStats, statsNotice, maybeCheckUpdate }; // for diagnostics/tests
})();
