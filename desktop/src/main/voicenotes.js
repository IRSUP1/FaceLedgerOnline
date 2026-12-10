'use strict';
/*
 * b083: ভয়েস নোট — the shopkeeper's voice memos: a list (শোনা বাকি / সব, by day), one note (a title, what was
 * written from it, a হিসাব), and the sales / baki written from it.
 *
 * The audio itself is a file in the phone's private storage (the page keeps it; this table only names it).
 * Notes are never deleted by themselves. Who may record: the owner always; staff unless the owner turned
 * it off (আরও → কর্মী → "কর্মীরা ভয়েস নোট রাখতে পারবে").
 */
const crypto = require('node:crypto');
const TM = require('../shared/textmatch');

const ID_RE = /^[A-Za-z0-9_.:-]{1,64}$/;
const str = (v, n) => String(v == null ? '' : v).slice(0, n);
const bad = (m, code) => Object.assign(new Error(m), { code });

module.exports = {
  /** May the person signed in use voice notes? */
  voiceAllowed() {
    if (!this.session.can('voice_notes')) return false;
    const st = this.session.staff;
    if (st && st.role === 'owner') return true;
    const s = this.getSettings();
    return String((s.voicenotes || {}).staff) !== 'false';
  },
  requireVoice() {
    const st = this.session.require('voice_notes');
    if (!this.voiceAllowed()) throw bad('Your role is not allowed to do this', 'forbidden');
    return st;
  },
  vnRow(r) {
    if (!r) return null;
    return { id: r.id, createdAt: r.created_at, ms: r.duration_ms || 0, file: r.file || '', title: r.title || '', text: r.text || '',
      calc: Array.isArray(r.calc) ? r.calc : [], status: r.status || 'new', heardAt: r.heard_at || 0, linked: Array.isArray(r.linked_tx_ids) ? r.linked_tx_ids : [], by: r.by || '' };
  },
  vnOrThrow(id) {
    const r = this.db.getRow('voice_notes', String(id || ''));
    if (!r || r.deleted) throw bad('Note not found', 'not_found');
    return r;
  },
  /** The badge, the Home card and the backup line: how many are not listened to yet, and the newest one. */
  voiceNotesInfo() {
    const allowed = this.session.staff ? this.voiceAllowed() : false;
    const n = this.db.get("SELECT COUNT(*) n, MAX(created_at) last FROM voice_notes WHERE deleted = 0 AND (status IS NULL OR status = 'new')");
    const all = this.db.get('SELECT COUNT(*) n FROM voice_notes WHERE deleted = 0');
    const last = n.n ? this.db.get("SELECT created_at, duration_ms FROM voice_notes WHERE deleted = 0 AND (status IS NULL OR status = 'new') ORDER BY created_at DESC LIMIT 1") : null;
    return { allowed, unheard: n.n || 0, total: all.n || 0, lastAt: last ? last.created_at : 0, lastMs: last ? last.duration_ms || 0 : 0,
      staffOn: String((this.getSettings().voicenotes || {}).staff) !== 'false' };
  },
  /** filter: 'new' (শোনা বাকি) | 'all'; q searches the title and the written text. */
  listVoiceNotes({ filter, q } = {}) {
    this.requireVoice();
    let rows = this.db.all('SELECT * FROM voice_notes WHERE deleted = 0 ORDER BY created_at DESC').map((r) => this.vnRow(this.db.decode('voice_notes', r)));
    if (filter === 'new') rows = rows.filter((r) => r.status === 'new');
    const qq = String(q || '').trim();
    if (qq) {
      // Bangla, English or Banglish: "dal" finds "ডাল"
      const lat = (x) => String(TM.bnToLatin(String(x).toLowerCase())).toLowerCase().replace(/\s+/g, ' ');
      const n1 = TM.norm(qq), n2 = lat(qq);
      rows = rows.filter((r) => { const hay = `${r.title}\n${r.text}`; return TM.norm(hay).includes(n1) || lat(hay).includes(n2); });
    }
    return { notes: rows.map((r) => ({ ...r, calc: undefined, line: (r.text.split('\n').find((x) => x.trim()) || '').slice(0, 120) })), info: this.voiceNotesInfo() };
  },
  getVoiceNote({ id }) {
    this.requireVoice();
    const n = this.vnRow(this.vnOrThrow(id));
    // what was written from it (sales / baki): amount and kind, still standing or not
    n.tx = n.linked.map((eid) => {
      const e = this.db.getRow('entries', eid); if (!e) return null;
      const v = this.db.get("SELECT 1 x FROM entries WHERE type = 'void' AND ref_id = ? AND deleted = 0", eid);
      return { id: eid, total: e.total || e.amount || 0, paid: e.paid || 0, baki: Math.max(0, (e.total || 0) - (e.paid || 0)) > 0, voided: !!v };
    }).filter(Boolean);
    return n;
  },
  /** A finished recording (the page stored the audio as `file`). Same id twice: the length is updated. */
  createVoiceNote({ id, ms, file }) {
    const st = this.requireVoice();
    const vid = String(id || '');
    if (!ID_RE.test(vid)) throw bad('Bad id', 'invalid');
    const dur = Math.max(0, Math.min(11 * 60e3, Math.round(Number(ms) || 0)));
    const cur = this.db.getRow('voice_notes', vid);
    if (cur && !cur.deleted) { if (dur && dur !== cur.duration_ms) { this.save('voice_notes', { ...cur, duration_ms: dur }); this.changed('voice_notes'); } return this.vnRow(this.db.getRow('voice_notes', vid)); }
    const row = this.save('voice_notes', { id: vid, duration_ms: dur, file: str(file || vid, 200), title: '', text: '', calc: [], status: 'new', heard_at: null, linked_tx_ids: [], by: st.id });
    this.audit('voicenote.create', vid, { ms: dur });
    this.changed('voice_notes');
    return this.vnRow(row);
  },
  /** Title / text / হিসাব lines / status (auto-saved as the shopkeeper types). */
  updateVoiceNote({ id, title, text, calc, status }) {
    this.requireVoice();
    const r = this.vnOrThrow(id);
    const next = { ...r };
    if (title !== undefined) next.title = str(title, 120);
    if (text !== undefined) next.text = str(text, 8000);
    if (calc !== undefined) next.calc = (Array.isArray(calc) ? calc : []).slice(0, 30).map((x) => str(x, 200));
    if (status !== undefined) {
      if (!['new', 'heard', 'done'].includes(status)) throw bad('Bad status', 'invalid');
      next.status = status;
      if (status !== 'new' && !next.heard_at) next.heard_at = Date.now();
    }
    this.save('voice_notes', next);
    this.changed('voice_notes');
    return this.vnRow(this.db.getRow('voice_notes', r.id));
  },
  /** Played to 80 % or opened: it no longer counts as "নতুন" (a done note stays done). */
  markVoiceNoteHeard({ id }) {
    this.requireVoice();
    const r = this.vnOrThrow(id);
    if ((r.status || 'new') !== 'new') return this.vnRow(r);
    this.save('voice_notes', { ...r, status: 'heard', heard_at: Date.now() });
    this.changed('voice_notes');
    return this.vnRow(this.db.getRow('voice_notes', r.id));
  },
  /** মুছুন: hidden at once (the page offers an undo, then removes the audio). */
  deleteVoiceNote({ id }) {
    this.requireVoice();
    const r = this.vnOrThrow(id);
    this.save('voice_notes', { ...r, deleted: 1 });
    this.audit('voicenote.delete', r.id, {});
    this.changed('voice_notes');
    return { ok: true, file: r.file || r.id };
  },
  undeleteVoiceNote({ id }) {
    this.requireVoice();
    const r = this.db.getRow('voice_notes', String(id || ''));
    if (!r) throw bad('Note not found', 'not_found');
    this.save('voice_notes', { ...r, deleted: 0 });
    this.changed('voice_notes');
    return this.vnRow(this.db.getRow('voice_notes', r.id));
  },
  /** The audio names of deleted notes (the page removes those files when an undo is no longer possible). */
  deletedVoiceFiles() {
    this.requireVoice();
    return this.db.all('SELECT id, file FROM voice_notes WHERE deleted = 1').map((r) => r.file || r.id);
  },
  /** A sale / baki written from this note ("এই নোট থেকে লেখা"). */
  linkVoiceNote({ id, entryId }) {
    this.requireVoice();
    const r = this.vnOrThrow(id);
    const e = this.db.getRow('entries', String(entryId || ''));
    if (!e) throw bad('Entry not found', 'not_found');
    const linked = Array.isArray(r.linked_tx_ids) ? r.linked_tx_ids.slice() : [];
    if (!linked.includes(e.id)) linked.push(e.id);
    this.save('voice_notes', { ...r, linked_tx_ids: linked.slice(-40), status: r.status === 'new' ? 'heard' : r.status, heard_at: r.heard_at || Date.now() });
    this.changed('voice_notes');
    return this.getVoiceNote({ id: r.id });
  },
  newVoiceNoteId() { return 'vn_' + crypto.randomUUID().replace(/-/g, '').slice(0, 20); },
};
