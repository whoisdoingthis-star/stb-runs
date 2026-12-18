// Data layer. Two backends with the same shape:
//  - SupabaseStore: shared runs, live ticks, family logins.
//  - LocalStore: demo mode, everything stays on this phone.
// Both keep a local copy of open runs and a queue of taps not yet sent,
// so the app keeps working with no signal.

import { lineRows, runRow, changeRecord, keptTicks, withDeadlineCounts } from './rows.js';
import { seqTarget } from './sequence.js';
import { applyLate, adjustSummary, specialRunLines, specialSummary, mergeIntoRun, takeOutOfRun } from './late.js';

const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};

export const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16); }));
const shortId = () => uuid().replace(/-/g, '').slice(0, 10);

/** A random id for this phone/browser, kept forever. Used to tell helpers apart. */
export function deviceId() {
  let id = LS.get('stb.device', null);
  if (!id) { id = uuid(); LS.set('stb.device', id); }
  return id;
}

export function deviceLabel() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/.test(ua)) return 'iOS';
  if (/Android/.test(ua)) return 'Android';
  return 'Other';
}

/** Latest event per line wins. */
export function statusFrom(events) {
  const s = {};
  for (const e of events) {
    const k = `${e.run_id}::${e.line_key}`;
    const cur = s[k];
    if (!cur || e.device_time > cur.device_time || (e.device_time === cur.device_time && (e.server_time || '') > (cur.server_time || ''))) s[k] = e;
  }
  return s;
}

class Base {
  constructor() { this.listeners = new Set(); }
  onSync(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emitSync() { for (const fn of this.listeners) fn(this.pendingCount()); }
  pending() { return LS.get('stb.pending', []); }
  pendingCount() { return this.pending().length + Object.keys(this.pendingSeqs()).length + this.pendingDuty().length + this.pendingIdeas().length; }
  cacheRun(id, data) { LS.set(`stb.run.${id}`, data); }
  cachedRun(id) { return LS.get(`stb.run.${id}`, null); }
  cacheEvents(id, evs) { LS.set(`stb.events.${id}`, evs); }
  cachedEvents(id) { return LS.get(`stb.events.${id}`, []); }
  withPending(runIds, events) {
    const ids = new Set(events.map((e) => e.id));
    return events.concat(this.pending().filter((e) => runIds.includes(e.run_id) && !ids.has(e.id)));
  }
  /**
   * Record a tap: saved on the phone straight away, sent when there is signal.
   * `hold` keeps it back briefly while GPS catches up (see patchEvent); a held
   * tap older than HOLD_MS is sent anyway, so a closed app never loses one.
   */
  addEvent(e, hold = false) {
    const row = hold ? { ...e, _hold: Date.now() } : e;
    LS.set('stb.pending', [...this.pending(), row]);
    this.cacheEvents(e.run_id, [...this.cachedEvents(e.run_id), e]);
    this.emitSync();
    this.flush();
  }
  addEvents(list, hold = false) {
    if (!list.length) return;
    const rows = hold ? list.map((e) => ({ ...e, _hold: Date.now() })) : list;
    LS.set('stb.pending', [...this.pending(), ...rows]);
    const byRun = {};
    for (const e of list) (byRun[e.run_id] ||= []).push(e);
    for (const [run, evs] of Object.entries(byRun)) this.cacheEvents(run, [...this.cachedEvents(run), ...evs]);
    this.emitSync();
    this.flush();
  }
  patchEvents(ids, patch) {
    const set = new Set(ids);
    const runs = new Set(this.pending().filter((e) => set.has(e.id)).map((e) => e.run_id));
    for (const run of runs) this.cacheEvents(run, this.cachedEvents(run).map((e) => (set.has(e.id) ? { ...e, ...patch } : e)));
    LS.set('stb.pending', this.pending().map((e) => {
      if (!set.has(e.id)) return e;
      const { _hold, ...rest } = { ...e, ...patch };
      void _hold;
      return rest;
    }));
    this.flush();
  }
  // ---- door / access codes per route section (kept behind the login) ----
  cachedCodes(route) { return LS.get(`stb.codes.${route}`, {}); }
  patchEvent(id, patch) {
    const p = this.pending().find((e) => e.id === id);
    if (p) this.cacheEvents(p.run_id, this.cachedEvents(p.run_id).map((e) => (e.id === id ? { ...e, ...patch } : e)));
    LS.set('stb.pending', this.pending().map((e) => {
      if (e.id !== id) return e;
      const { _hold, ...rest } = { ...e, ...patch };
      void _hold;
      return rest;
    }));
    this.flush();
  }
  // ---- custom route order (see sequence.js) ----
  cachedSeq(route) { return LS.get(`stb.seq.${route}`, null); }
  cacheSeq(route, v) { if (v) LS.set(`stb.seq.${route}`, v); else LS.del(`stb.seq.${route}`); }
  pendingSeqs() { return LS.get('stb.seqpending', {}); }
  /** keys = ordered address keys, or null to go back to sheet order. */
  /** Drivers' drags make their own order; a dispatcher's change the usual order everyone sees (Mike, 11 Nov 2026). */
  /** Everyone's drags make their own order, dispatchers included (Mike, 21 Nov 2026; decision 0054). It was: a dispatcher's changed the usual order. */
  get personalOrders() { return !!this.me; }
  /** A dispatcher's deliberate step: this order becomes the usual one, for everyone who hasn't made their own. */
  async makeUsualOrder(route, keys, by) { LS.set(`stb.seqshared.${route}`, { keys, by, at: new Date().toISOString(), mine: false }); }
  sharedSequence(route) { return LS.get(`stb.seqshared.${route}`, null); }
  /** opts.own: save as this person's own order (a dispatcher who chose to keep their own, decision 0031). */
  saveSequence(route, keys, by, opts = {}) {
    const v = keys ? { keys, by, at: new Date().toISOString(), mine: this.personalOrders || !!opts.own } : null;
    this.cacheSeq(route, v);
    LS.set('stb.seqpending', { ...this.pendingSeqs(), [route]: v });
    this.flush();
  }
  /** A dispatcher drops their own order and goes back to the usual one. The usual order is untouched. */
  dropOwnOrder(route) {
    const shared = this.sharedSequence(route);
    this.cacheSeq(route, shared);
    LS.set('stb.seqpending', { ...this.pendingSeqs(), [route]: this.personalOrders ? null : { dropOwn: true } });
    this.flush();
    return shared;
  }
  /** The last usual order this person saved for a route (from the history), or null. */
  async myLastOrder() { return null; }
  // ---- On Duty (decision 0020): my own duty changes, kept on the phone, sent when there is signal ----
  pendingDuty() { return LS.get('stb.dutypending', []); }
  /** My duty changes from the last 36 hours, oldest first. */
  myDuty() {
    const since = Date.now() - 36 * 3600e3;
    return LS.get('stb.duty', []).filter((e) => Date.parse(e.device_time) > since);
  }
  addDuty(state, extra = {}) {
    const ev = { id: uuid(), user_name: this.me?.name || 'Me', state, source: 'tap', device_time: new Date().toISOString(), ...extra };
    for (const k of Object.keys(ev)) if (ev[k] === undefined || ev[k] === null) delete ev[k];
    LS.set('stb.duty', [...this.myDuty(), ev]);
    LS.set('stb.dutypending', [...this.pendingDuty(), ev]);
    this.flush();
    return ev;
  }
  // ---- Chat with Stan (decision 0024): what I've told Stan, kept on the phone, sent when there's signal ----
  pendingIdeas() { return LS.get('stb.ideaspending', []); }
  myIdeas() { return LS.get('stb.ideas', []); }
  addIdea(text, extra = {}) {
    const ev = { id: uuid(), user_name: this.me?.name || 'Me', text: String(text).slice(0, 2000), device_time: new Date().toISOString(), ...extra };
    LS.set('stb.ideas', [...this.myIdeas(), ev].slice(-50));
    LS.set('stb.ideaspending', [...this.pendingIdeas(), ev]);
    this.flush();
    return ev;
  }
  sendable() {
    const now = Date.now();
    return this.pending().filter((e) => !e._hold || now - e._hold > HOLD_MS).map((e) => {
      const out = {};
      for (const k of EVENT_COLUMNS) if (e[k] !== undefined) out[k] = e[k];
      return out;
    });
  }
  // Stan's day plan (decision 0040). Kept on this phone: all there is in demo mode, and what the shared store falls back to with no signal.
  async loadDayPlans() { const today = nzDay(); return LS.get('stb.dayplans', []).filter((p) => p.delivery_date >= today).sort((a, b) => (a.delivery_date < b.delivery_date ? -1 : 1)); }
  async saveDayPlan(date, plan, note) {
    const row = { delivery_date: date, plan, note: note || null, updated_by: this.me?.name || 'Me', updated_at: new Date().toISOString() };
    LS.set('stb.dayplans', [...LS.get('stb.dayplans', []).filter((p) => p.delivery_date !== date), row]); return row;
  }
  async crewList() { return LS.get('stb.crew', []); }
  /** A helper with no login ("Other…" on Who's with you?): kept so they're a button next time. */
  async addHelperName(name) { const list = LS.get('stb.crew', []); if (!list.some((c) => c.name.toLowerCase() === name.toLowerCase())) LS.set('stb.crew', [...list, { name, crew: 'helper', extra: true }]); }
  // The notice board (decision 0041). Demo mode keeps notes on this phone.
  async loadNotices() { return { notices: LS.get('stb.notices', []), seen: LS.get('stb.noticeseen', []) }; }
  async addNotice({ body, to_names, expires_at, pinned }) {
    const n = { id: uuid(), from_name: this.me?.name || 'Me', body, to_names: to_names?.length ? to_names : null, created_at: new Date().toISOString(), expires_at: pinned ? null : expires_at || null, pinned: !!pinned };
    LS.set('stb.notices', [...LS.get('stb.notices', []), n]); return n;
  }
  async markNoticesSeen(ids) { const me = this.me?.name || 'Me'; const have = LS.get('stb.noticeseen', []); LS.set('stb.noticeseen', [...have, ...ids.filter((id) => !have.some((s) => s.notice_id === id && s.user_name === me)).map((id) => ({ notice_id: id, user_name: me, seen_at: new Date().toISOString() }))]); }
  async removeNotice(id) { LS.set('stb.notices', LS.get('stb.notices', []).map((n) => (n.id === id ? { ...n, removed_at: new Date().toISOString(), removed_by: this.me?.name || 'Me' } : n))); }
  // Stan's Paper Run (decision 0034): my own games are kept on the phone; the shared store adds the family's.
  myScores() { return LS.get('stb.scores', []); }
  async saveScore(row) { const r = { user_name: this.me?.name || 'Me', ...row, device_time: new Date().toISOString() }; LS.set('stb.scores', [...this.myScores(), r].sort((a, b) => b.score - a.score).slice(0, 20)); return r; }
  async loadScores() { return this.myScores(); }
  // Stan's recorded lines (decision 0047). Demo mode has none, unless a test hands some in.
  async loadStanLines() { return globalThis.__stbStanLines || []; }
  stanClipUrl(key, stamp) { return globalThis.__stbStanClipUrl ? globalThis.__stbStanClipUrl(key, stamp) : null; }
  // Kilometres on a run (decision 0045). Demo mode has no mapping service; tests can hand one in.
  async routeThrough(points) { return globalThis.__stbFakeThrough ? globalThis.__stbFakeThrough(points) : null; }
  async loadRunKm(ids) { const all = LS.get('stb.runkm', {}); return ids.map((id) => all[id]).filter(Boolean); }
  async saveRunKm(row) { const { trace, ...small } = row; LS.set('stb.runkm', { ...LS.get('stb.runkm', {}), [row.run_id]: small }); }   // the traced line is big: it lives in the database, not on the phone
  // Cover runs, step 2 (decision 0100). Demo mode keeps covers on this phone.
  async loadCovers() { return LS.get('stb.covers', []); }
  async saveCover(row, runId, lineKeys = []) {
    const c = { id: uuid(), ...row, run_id: runId || null, created_by: null, created_at: new Date().toISOString() };
    LS.set('stb.covers', [c, ...LS.get('stb.covers', [])].slice(0, 200));
    return c;
  }
  // Spare papers (decision 0042). Kept on this phone; the shared store sends them on.
  async saveSpares(row) { const r = { id: uuid(), user_name: this.me?.name || 'Me', ...row }; LS.set('stb.spares', [...LS.get('stb.spares', []), r].slice(-60)); return r; }
  async loadSpares() { return LS.get('stb.spares', []); }
  async sparePeople() { return LS.get('stb.sparepeople', []); }
  async addSparePerson(name) { const list = LS.get('stb.sparepeople', []); if (!list.some((n) => n.toLowerCase() === name.toLowerCase())) LS.set('stb.sparepeople', [...list, name]); }
  /** What's new (decision 0059): the cards this person has tapped through. */
  async updatesSeen() { return LS.get('stb.updateseen', []); }
  async markUpdatesSeen(ids) { LS.set('stb.updateseen', [...new Set([...LS.get('stb.updateseen', []), ...ids])]); }
  /** My latest duty change as the server has it (a helper is put off duty there when their driver finishes). Demo: nothing to learn. */
  async myServerDuty() { return null; }
  /** Take on a duty change the server made for me, without sending it back. */
  adoptDuty(ev) { LS.set('stb.duty', [...this.myDuty(), { id: ev.id, user_name: ev.user_name, state: ev.state, source: ev.source || 'auto', device_time: ev.device_time }]); }
  /** Late magazines (decision 0104) laid over loaded runs: held ones off, rolled-in ones on. The cached sheet is never changed. */
  withLate(out, items) { return out.map((o) => ({ run: { ...o.run, summary: adjustSummary(o.run, items) }, lines: applyLate(o.run, o.lines, items) })); }
  /** Late items that touch these delivery days (as the day missed or the day delivered). */
  lateOn(items, dates) { const ds = new Set(dates); return items.filter((x) => !x.cancelled_at && (ds.has(x.from_date) || ds.has(x.to_date))); }
}

const HOLD_MS = 10000;
export const IDEA_COLUMNS = ['id', 'user_name', 'text', 'topic', 'screen', 'app_version', 'device_time'];
const nzDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' }).format(new Date());
export const DUTY_COLUMNS = ['id', 'user_name', 'state', 'run_id', 'source', 'device_time', 'lat', 'lng', 'accuracy_m', 'helpers', 'driver', 'handover_to', 'reason'];
export const EVENT_COLUMNS = ['id', 'run_id', 'line_key', 'address_key', 'route', 'done', 'user_name', 'device_time', 'lat', 'lng', 'accuracy_m', 'fix_age_ms', 'device', 'outcome', 'reason', 'qty_delivered', 'method'];

// ---------------------------------------------------------------------------

export class LocalStore extends Base {
  get personalOrders() { return false; } // demo mode: one person
  mode = 'demo';
  async init() { return this; }
  async session() { return { id: 'demo', name: 'Me', email: '' }; }
  async signIn() { return this.session(); }
  async signOut() {}
  runs() { return LS.get('stb.demo.runs', []); }
  async listRuns() {
    const late = await this.loadLate();
    return this.runs().map((r) => ({ ...r, summary: adjustSummary(r, late) })).map((r) => {
      const st = statusFrom(this.cachedEvents(r.id));
      r.done = Object.values(st).filter((e) => e.done).length;
      r.lastTick = Object.values(st).filter((e) => e.done).map((e) => e.device_time).sort().pop() || null;
      r.notDelivered = Object.values(st).filter((e) => e.done && e.outcome === 'futile').length;
      return r;
    }).sort((a, b) => (b.delivery_date + b.route < a.delivery_date + a.route ? -1 : 1));
  }
  async findRun(route, date) { return this.runs().find((r) => r.route === route && r.delivery_date === date) || null; }
  async saveRun(r, filename, replaceId) {
    const runs = this.runs();
    const id = replaceId || shortId();
    const prev = replaceId ? this.cachedRun(replaceId) : null;
    const now = new Date().toISOString();
    const row = { id, ...runRow(r, filename), source: 'upload', created_at: prev?.run.created_at || now, updated_at: now,
      last_changes: prev ? changeRecord(prev.lines, lineRows(id, r)) : null };
    this.lastChanges = row.last_changes;
    LS.set('stb.demo.runs', [...runs.filter((x) => x.id !== id), row]);
    this.cacheRun(id, { run: row, lines: lineRows(id, r) });
    this.bc()?.postMessage({ type: 'run', run: row });
    return id;
  }
  async refetch() { throw new Error('Re-fetch needs the shared (Supabase) version of the app.'); }
  watchRuns(cb) {
    const bc = this.bc();
    if (!bc) return () => {};
    const h = ({ data: m }) => { if (m.type === 'run') cb(m.run); };
    bc.addEventListener('message', h);
    return () => bc.removeEventListener('message', h);
  }
  async loadRuns(ids) {
    const out = [];
    for (const id of ids) { const c = this.cachedRun(id); if (c) out.push(c); }
    return this.withLate(out, await this.loadLate(out.map((o) => o.run.delivery_date)));
  }
  async loadLate(dates) { const all = LS.get('stb.late', []); return dates ? this.lateOn(all, dates) : all.filter((x) => !x.cancelled_at); }
  /** Mark a magazine late (decision 0104). A special one also makes its Special run, with its tiles. */
  async saveLate(item, { seqs = {}, appendTo = null } = {}) {
    const x = { ...item, id: item.id || uuid() };
    if (x.mode === 'special' && appendTo && this.cachedRun(appendTo)) {
      const cur = this.cachedRun(appendTo); const m = mergeIntoRun(cur.lines, specialRunLines(x, appendTo, seqs));
      const run = { ...cur.run, summary: specialSummary(m.lines, null, cur.run.summary?.forDriver), updated_at: new Date().toISOString() };
      this.cacheRun(appendTo, { run, lines: m.lines }); LS.set('stb.demo.runs', this.runs().map((r) => (r.id === appendTo ? run : r)));
      x.special_run_id = appendTo; x.special_route = run.route;
      this.bc()?.postMessage({ type: 'run', run });
    } else if (x.mode === 'special') {
      const id = shortId(); const lines = specialRunLines(x, id, seqs);
      const now = new Date().toISOString();
      const row = { id, route: x.special_route, delivery_date: x.from_date, weekday_name: null, summary: specialSummary(lines, x.pub, x.hand_to), checks: [], warnings: [], key_report: null, source: 'special', created_at: now, updated_at: now, last_changes: null };
      LS.set('stb.demo.runs', [...this.runs(), row]);
      this.cacheRun(id, { run: row, lines });
      x.special_run_id = id;
      this.bc()?.postMessage({ type: 'run', run: row });
    }
    LS.set('stb.late', [...LS.get('stb.late', []), x]);
    return x;
  }
  /** Undo a late item. Its Special run goes too, unless something on it has been ticked. */
  async cancelLate(id) {
    const all = LS.get('stb.late', []); const x = all.find((y) => y.id === id); if (!x) return { kept: false };
    let kept = false;
    const shared = x.special_run_id && all.some((y) => y.id !== id && !y.cancelled_at && y.special_run_id === x.special_run_id);
    if (x.special_run_id && shared) {
      const cur = this.cachedRun(x.special_run_id);
      if (cur) { const t = takeOutOfRun(cur.lines, x); const lines = cur.lines.filter((l) => !t.remove.includes(l.line_key)).map((l) => t.update.find((u) => u.line_key === l.line_key) || l); this.cacheRun(x.special_run_id, { run: { ...cur.run, summary: specialSummary(lines, null, cur.run.summary?.forDriver) }, lines }); }
    } else if (x.special_run_id) {
      if (this.cachedEvents(x.special_run_id).length) kept = true;
      else { LS.set('stb.demo.runs', this.runs().filter((r) => r.id !== x.special_run_id)); LS.del(`stb.run.${x.special_run_id}`); }
    }
    LS.set('stb.late', all.map((y) => (y.id === id ? { ...y, cancelled_at: new Date().toISOString(), cancelled_by: this.me?.name || 'Me' } : y)));
    return { kept };
  }
  async loadEvents(ids) { return ids.flatMap((id) => this.cachedEvents(id)); }
  async loadSequences(routes) { return Object.fromEntries(routes.map((r) => [r, this.cachedSeq(r)])); }
  // Demo mode has nowhere to send to: once GPS is attached, a tap is final.
  async flush() {
    const sent = new Set(this.sendable().map((e) => e.id));
    LS.set('stb.pending', this.pending().filter((e) => !sent.has(e.id)));
    LS.set('stb.seqpending', {});
    LS.set('stb.dutypending', []);
    LS.set('stb.ideaspending', []);
    this.emitSync();
  }
  async loadRunMap() { return { lines: [], status: [], dests: {}, order: null }; }
  async ping() { throw new Error('Ping needs the shared database.'); }
  async getPing() { return null; }
  onPing() { return () => {}; }
  async answerPing() {}
  async loadAvatars() { return LS.get('stb.avatars', {}); }
  async setAvatar(kind, value) { const m = { ...LS.get('stb.avatars', {}), [this.me?.name || 'Me']: { kind, value } }; LS.set('stb.avatars', m); return m; }
  async loadIdeas() { return this.myIdeas().map((e) => ({ status: 'new', ...e })); }
  async reviewIdea() { /* demo mode: nothing to review */ }
  async loadDuty() { return this.myDuty(); }
  /** Who was with whom: the on-duty events that carry helpers or a driver. Demo mode only has this phone's. */
  async loadCrewEvents() { return this.myDuty().filter((e) => Array.isArray(e.helpers) || e.driver).map((e) => ({ ...e, user_name: e.user_name || this.me?.name || 'Me' })); }
  async getSetting(key) { return LS.get(`stb.setting.${key}`, null); }
  /** Rows for Stan's "Did you know" cards (decision 0036): the runs and ticks on this phone. */
  async loadCardRows() { const runs = this.runs().map((r) => ({ id: r.id, route: r.route, delivery_date: r.delivery_date })); return { runs, ticks: keptTicks(runs.flatMap((r) => this.cachedEvents(r.id))), complaints: [] }; }
  async setSetting(key, value) { LS.set(`stb.setting.${key}`, value); }
  // Named route setups (Zaph's idea; decision 0075) and notes on tiles (Lisa's idea): this phone only in demo mode.
  async loadSetups() { return LS.get('stb.setups', []); }
  async saveSetup(name, routes) { const all = LS.get('stb.setups', []).filter((x) => x.name.toLowerCase() !== name.toLowerCase()); all.push({ id: uuid(), name, routes, created_by: this.me?.name || 'Me' }); LS.set('stb.setups', all); return all; }
  async dropSetup(id) { const all = LS.get('stb.setups', []).filter((x) => x.id !== id); LS.set('stb.setups', all); return all; }
  async loadTileNotes() { return LS.get('stb.tilenotes', {}); }
  async saveTileNote(key, note) { const all = LS.get('stb.tilenotes', {}); if (note) all[key] = { note, updated_by: this.me?.name || 'Me', updated_at: new Date().toISOString() }; else delete all[key]; LS.set('stb.tilenotes', all); return all; }
  // Demo mode: tabs on the same device talk to each other, so a second tab
  // behaves like a second driver (handy for trying out working a run together).
  bc() { if (!this._bc && 'BroadcastChannel' in window) this._bc = new BroadcastChannel('stb-demo'); return this._bc; }
  addEvent(e, hold) { super.addEvent(e, hold); this.bc()?.postMessage({ type: 'tap', ev: e }); }
  addEvents(list, hold) { super.addEvents(list, hold); for (const e of list) this.bc()?.postMessage({ type: 'tap', ev: e }); }
  async loadAccessCodes(route) { return this.cachedCodes(route); }
  async saveAccessCodes(route, codes) { LS.set(`stb.codes.${route}`, codes); }
  // Demo mode keeps a note that a photo was taken (the photo itself stays on the phone).
  async savePhoto(blob, meta) { LS.set('stb.demo.photos', [...LS.get('stb.demo.photos', []), { ...meta, taken_at: new Date().toISOString() }]); return null; }
  async photoUrls() { return {}; } // demo mode keeps no photo files
  async loadPhotos(ids) { return LS.get('stb.demo.photos', []).filter((p) => ids.includes(p.run_id)); }
  async loadDestinations(keys) { return globalThis.__stbFakeDest ? globalThis.__stbFakeDest(keys) : {}; }
  // Demo mode has no routing; tests can hand in a route with window.__stbFakeRoute.
  async route(from, to) { return globalThis.__stbFakeRoute ? globalThis.__stbFakeRoute(from, to) : null; }
  async geocode() { return null; }
  async loadWatch(routes) { const all = LS.get('stb.watch', {}); return Object.fromEntries(routes.map((r) => [r, all[r] || []])); }
  async setWatch(route, addressKey, on) {
    const all = LS.get('stb.watch', {});
    const set = new Set(all[route] || []);
    if (on) set.add(addressKey); else set.delete(addressKey);
    all[route] = [...set]; LS.set('stb.watch', all);
  }
  saveSequence(route, keys, by) { super.saveSequence(route, keys, by); this.bc()?.postMessage({ type: 'seq', route, v: this.cachedSeq(route) }); }
  subscribe(ids, me, on) {
    const bc = this.bc();
    if (!bc) return () => {};
    const dev = deviceId() + Math.random().toString(36).slice(2, 6); // each tab counts as its own screen
    const others = new Map();
    const emitPresence = () => {
      const now = Date.now();
      for (const [k, v] of others) if (now - v.at > 15000) others.delete(k);
      on.presence?.([...others.values()].map((v) => v.name));
    };
    const hello = () => bc.postMessage({ type: 'here', dev, ids, name: 'Another screen' });
    const handler = ({ data: m }) => {
      if (m.type === 'tap' && ids.includes(m.ev.run_id)) on.event?.(m.ev);
      else if (m.type === 'run' && ids.includes(m.run.id)) on.runChanged?.(m.run);
      else if (m.type === 'seq') on.seq?.(m.route, m.v);
      else if (m.type === 'here' && m.dev !== dev && m.ids.some((i) => ids.includes(i))) {
        const isNew = !others.has(m.dev);
        others.set(m.dev, { name: m.name, at: Date.now() });
        if (isNew) hello();
        emitPresence();
      } else if (m.type === 'bye') { others.delete(m.dev); emitPresence(); }
    };
    bc.addEventListener('message', handler);
    hello();
    const t = setInterval(() => { hello(); emitPresence(); }, 5000);
    return () => { clearInterval(t); bc.postMessage({ type: 'bye', dev }); bc.removeEventListener('message', handler); };
  }
}

// ---------------------------------------------------------------------------

export class SupabaseStore extends Base {
  mode = 'shared';
  constructor(createClient, url, key) {
    super();
    this.sb = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } });
    this.me = null;
    this.flushing = false;
    window.addEventListener('online', () => this.flush());
    setInterval(() => this.flush(), 20000);
  }
  async init() { return this; }
  async session() {
    const { data } = await this.sb.auth.getSession();
    const user = data.session?.user;
    if (!user) return null;
    if (!this.me || this.me.id !== user.id) {
      let name = LS.get(`stb.name.${user.id}`, null);
      let res = null;
      let role = LS.get(`stb.role.${user.id}`, 'driver');
      try {
        res = await this.sb.from('members').select('display_name, role').ilike('email', user.email).maybeSingle();
        // Before the dispatch part of the schema is applied there is no role column: carry on as a driver.
        if (res.error && /role/.test(res.error.message)) res = await this.sb.from('members').select('display_name').ilike('email', user.email).maybeSingle();
      } catch { /* offline */ }
      if (res && !res.error) {
        if (!res.data) throw new Error('This login is not on the family list, or its access has been switched off.');
        name = res.data.display_name;
        role = res.data.role || 'driver';
        LS.set(`stb.name.${user.id}`, name);
        LS.set(`stb.role.${user.id}`, role);
      }
      this.me = { id: user.id, email: user.email, name: name || user.email.split('@')[0], role };
    }
    return this.me;
  }
  async changePassword(password) {
    const { error } = await this.sb.auth.updateUser({ password });
    if (error) throw new Error(error.message);
  }
  async signIn(email, password) {
    const { error } = await this.sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Email or password is wrong.' : error.message);
    return this.session();
  }
  async signOut() { await this.sb.auth.signOut(); this.me = null; }

  async listRuns() {
    const { data, error } = await this.sb.from('runs')
      .select('id, route, delivery_date, weekday_name, summary, created_at, updated_at, source, last_changes, key_report, driver, closed_at, close_method')
      .order('delivery_date', { ascending: false }).order('route').limit(60);
    if (error) { const c = LS.get('stb.runlist', []); if (c.length) return c; throw error; }
    const late = await this.loadLate();
    data.forEach((r) => { r.summary = adjustSummary(r, late); });
    const ids = data.map((r) => r.id);
    if (ids.length) {
      const { data: st } = await this.sb.from('run_progress').select('run_id, done, not_delivered, last_tick, ticked_by, deadline_lines, deadline_done, deadline_last_tick').in('run_id', ids);
      const by = Object.fromEntries((st || []).map((x) => [x.run_id, x]));
      data.forEach((r) => { r.done = by[r.id]?.done || 0; r.notDelivered = by[r.id]?.not_delivered || 0; r.lastTick = by[r.id]?.last_tick || null; r.tickedBy = by[r.id]?.ticked_by || ''; withDeadlineCounts(r, by[r.id]); });
    }
    LS.set('stb.runlist', data);
    return data;
  }
  async findRun(route, date) {
    const { data } = await this.sb.from('runs').select('id, route, delivery_date').eq('route', route).eq('delivery_date', date).maybeSingle();
    return data || null;
  }
  async saveRun(r, filename, replaceId) {
    let id = replaceId;
    if (replaceId) {
      // Swap the addresses first, then touch the run row last: phones watching
      // the run reload when the row changes, so the new addresses are already in.
      const { data: oldLines } = await this.sb.from('run_lines').select('line_key, address_key, street, number, pub, qty, note, parts').eq('run_id', replaceId);
      const rows = lineRows(id, r);
      const { error: delErr } = await this.sb.from('run_lines').delete().eq('run_id', replaceId);
      if (delErr) throw delErr;
      const { error: lErr } = await this.sb.from('run_lines').insert(rows);
      if (lErr) throw lErr;
      this.lastChanges = changeRecord(oldLines || [], rows);
      const { error } = await this.sb.from('runs').update({ ...runRow(r, filename), source: 'upload', last_changes: this.lastChanges, updated_at: new Date().toISOString() }).eq('id', replaceId);
      if (error) throw error;
      return id;
    }
    this.lastChanges = null;
    const { data, error } = await this.sb.from('runs').insert({ ...runRow(r, filename), source: 'upload' }).select('id').single();
    if (error) throw error;
    id = data.id;
    const { error: lErr } = await this.sb.from('run_lines').insert(lineRows(id, r));
    if (lErr) throw lErr;
    return id;
  }
  /** Ask the server to re-fetch a date's sheets from RouteSmart (shared mode only). */
  async refetch(date) {
    const { data, error } = await this.sb.functions.invoke('refetch', { body: { date } });
    if (error) {
      let msg = error.message;
      try { const b = await error.context.json(); if (b?.error) msg = b.error; } catch { /* keep message */ }
      throw new Error(msg);
    }
    return data;
  }
  /** Call back whenever any run is added or its sheet replaced (for the runs list). */
  watchRuns(cb) {
    const ch = this.sb.channel('runs-list')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'runs' }, (p) => cb(p.new || p.old))
      .subscribe();
    return () => { this.sb.removeChannel(ch); };
  }
  async loadRuns(ids) {
    try {
      const [{ data: runs, error: e1 }, { data: lines, error: e2 }] = await Promise.all([
        this.sb.from('runs').select('*').in('id', ids),
        this.sb.from('run_lines').select('*').in('run_id', ids).order('seq'),
      ]);
      if (e1 || e2) throw e1 || e2;
      const out = runs.map((run) => ({ run, lines: lines.filter((l) => l.run_id === run.id) }));
      out.forEach((o) => this.cacheRun(o.run.id, o));
      const got = ids.map((id) => out.find((o) => o.run.id === id)).filter(Boolean);
      return this.withLate(got, await this.loadLate(got.map((o) => o.run.delivery_date)));
    } catch (e) {
      const cached = ids.map((id) => this.cachedRun(id)).filter(Boolean);
      if (cached.length) return this.withLate(cached, this.lateOn(LS.get('stb.late', []), cached.map((o) => o.run.delivery_date)));
      throw e;
    }
  }
  /** Late magazines (decision 0104): live items for these days, or the last fortnight's when no days are given. Kept on the phone for no signal. */
  async loadLate(dates) {
    try {
      let q = this.sb.from('late_items').select('*').is('cancelled_at', null);
      if (dates?.length) { const ds = [...new Set(dates)].join(','); q = q.or(`from_date.in.(${ds}),to_date.in.(${ds})`); } else q = q.gte('to_date', new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10));
      const { data, error } = await q.order('created_at');
      if (error) throw error;
      const keep = new Map(LS.get('stb.late', []).map((x) => [x.id, x]));
      for (const x of data) keep.set(x.id, x);
      LS.set('stb.late', [...keep.values()].filter((x) => x.to_date >= new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10)));
      return data;
    } catch {
      const all = LS.get('stb.late', []);
      return dates ? this.lateOn(all, dates) : all.filter((x) => !x.cancelled_at);
    }
  }
  /** Mark a magazine late (decision 0104; dispatchers). A special one also makes its Special run, with its tiles. */
  async saveLate(item, { seqs = {}, appendTo = null } = {}) {
    const x = { ...item };
    delete x.id;
    if (x.mode === 'special' && appendTo) {
      // One Special run collects the day's late papers: add to the one already out.
      const [{ data: run, error: e1 }, { data: cur, error: e2 }] = await Promise.all([this.sb.from('runs').select('id, route, summary').eq('id', appendTo).single(), this.sb.from('run_lines').select('*').eq('run_id', appendTo)]);
      if (e1 || e2) throw e1 || e2;
      const m = mergeIntoRun(cur, specialRunLines(x, appendTo, seqs));
      const { error: uErr } = await this.sb.from('run_lines').upsert(m.changed, { onConflict: 'run_id,line_key' });
      if (uErr) throw uErr;
      await this.sb.from('runs').update({ summary: specialSummary(m.lines, null, run.summary?.forDriver), updated_at: new Date().toISOString() }).eq('id', appendTo);
      x.special_run_id = appendTo; x.special_route = run.route;
    } else if (x.mode === 'special') {
      const { data: run, error } = await this.sb.from('runs').insert({ route: x.special_route, delivery_date: x.from_date, summary: {}, checks: [], warnings: [], source: 'special', source_filename: `Late ${x.pub}` }).select('id').single();
      if (error) throw error;
      const lines = specialRunLines(x, run.id, seqs);
      const { error: lErr } = await this.sb.from('run_lines').insert(lines);
      if (lErr) { await this.sb.from('runs').delete().eq('id', run.id); throw lErr; }
      x.special_run_id = run.id;
      const { error: sErr } = await this.sb.from('runs').update({ summary: specialSummary(lines, x.pub, x.hand_to), updated_at: new Date().toISOString() }).eq('id', run.id);
      if (sErr) throw sErr;
    }
    const { data, error } = await this.sb.from('late_items').insert({ from_date: x.from_date, to_date: x.to_date, pub: x.pub, mode: x.mode, routes: x.routes, lines: x.lines, special_route: x.special_route, special_run_id: x.special_run_id || null, note: x.note, reason: x.reason || null, hand_to: x.hand_to || null, created_by: this.me?.name || x.created_by }).select('*').single();
    if (error) { if (x.special_run_id && !appendTo) await this.sb.from('runs').delete().eq('id', x.special_run_id); throw error; }
    return data;
  }
  /** Undo a late item. Its Special run goes too, unless something on it has been ticked (then it stays, and says so). */
  async cancelLate(id) {
    const { data: x, error } = await this.sb.from('late_items').update({ cancelled_at: new Date().toISOString(), cancelled_by: this.me?.name || null }).eq('id', id).select('*').single();
    if (error) throw error;
    let kept = false;
    const { count: others } = x.special_run_id ? await this.sb.from('late_items').select('id', { count: 'exact', head: true }).eq('special_run_id', x.special_run_id).is('cancelled_at', null) : { count: 0 };
    if (x.special_run_id && others) {
      // The Special run carries other late papers too: take just this one's copies off it.
      const { data: cur } = await this.sb.from('run_lines').select('*').eq('run_id', x.special_run_id);
      const t = takeOutOfRun(cur || [], x);
      if (t.remove.length) await this.sb.from('run_lines').delete().eq('run_id', x.special_run_id).in('line_key', t.remove);
      if (t.update.length) await this.sb.from('run_lines').upsert(t.update, { onConflict: 'run_id,line_key' });
      const { data: left } = await this.sb.from('run_lines').select('*').eq('run_id', x.special_run_id);
      const { data: run } = await this.sb.from('runs').select('summary').eq('id', x.special_run_id).single();
      await this.sb.from('runs').update({ summary: specialSummary(left || [], null, run?.summary?.forDriver), updated_at: new Date().toISOString() }).eq('id', x.special_run_id);
    } else if (x.special_run_id) {
      const { count } = await this.sb.from('tap_events').select('id', { count: 'exact', head: true }).eq('run_id', x.special_run_id);
      if (count) kept = true; else { const { error: dErr } = await this.sb.from('runs').delete().eq('id', x.special_run_id); if (dErr) kept = true; }
    }
    LS.set('stb.late', LS.get('stb.late', []).map((y) => (y.id === id ? x : y)));
    return { kept };
  }
  async loadEvents(ids) {
    try {
      const { data, error } = await this.sb.from('tap_events_current')
        .select('id, run_id, line_key, done, outcome, reason, qty_delivered, user_name, device_time, server_time, accuracy_m')
        .in('run_id', ids).order('device_time');
      if (error) throw error;
      ids.forEach((id) => this.cacheEvents(id, data.filter((e) => e.run_id === id)));
      return this.withPending(ids, data);
    } catch {
      return this.withPending(ids, ids.flatMap((id) => this.cachedEvents(id)));
    }
  }
  async loadSequences(routes) {
    try {
      const { data, error } = await this.sb.from('route_sequences').select('route, address_keys, updated_by, updated_at').in('route', routes);
      if (error) throw error;
      // A driver's own orders (person_sequences); none yet, or the table not there yet, = the usual order.
      let mine = [];
      {
        const res = await this.sb.from('person_sequences').select('route, address_keys, updated_by, updated_at').eq('user_id', this.me.id).in('route', routes);
        if (!res.error) mine = res.data;
      }
      const pending = this.pendingSeqs();
      const out = {};
      for (const r of routes) {
        const row = data.find((d) => d.route === r);
        const shared = row ? { keys: row.address_keys, by: row.updated_by, at: row.updated_at } : null;
        LS.set(`stb.seqshared.${r}`, shared);
        if (r in pending) { out[r] = pending[r]?.dropOwn ? shared : pending[r] ?? (this.personalOrders ? shared : null); continue; } // our unsent change wins
        const m = mine.find((d) => d.route === r);
        out[r] = m ? { keys: m.address_keys, by: m.updated_by, at: m.updated_at, mine: true } : shared;
        this.cacheSeq(r, out[r]);
      }
      return out;
    } catch {
      return Object.fromEntries(routes.map((r) => [r, this.cachedSeq(r)]));
    }
  }
  /** Upload a delivery photo and record it against the address. Returns the stored path. */
  async savePhoto(blob, meta) {
    const safe = String(meta.address_key || 'x').replace(/[^A-Za-z0-9]+/g, '-');
    const path = `${meta.date}/${meta.route}/${safe}-${Date.now()}.jpg`;
    const { error: upErr } = await this.sb.storage.from('delivery-photos').upload(path, blob, { contentType: 'image/jpeg' });
    if (upErr) throw upErr;
    const { error } = await this.sb.from('photos').insert({
      run_id: meta.run_id, route: meta.route, line_key: meta.line_key, address_key: meta.address_key, path,
      taken_at: meta.taken_at || new Date().toISOString(), lat: meta.lat ?? null, lng: meta.lng ?? null, user_name: meta.user_name,
      ...(meta.added_later ? { added_later: true } : {}),
    });
    if (error) throw error;
    return path;
  }
  /** Short-lived links to stored photos, so they can be looked at again. Returns { path: url }. */
  async photoUrls(paths) {
    if (!paths.length) return {};
    try {
      const { data } = await this.sb.storage.from('delivery-photos').createSignedUrls(paths, 3600);
      return Object.fromEntries((data || []).filter((u) => u.signedUrl).map((u) => [u.path, u.signedUrl]));
    } catch { return {}; }
  }
  async loadPhotos(ids) {
    try {
      const { data, error } = await this.sb.from('photos').select('run_id, line_key, address_key, taken_at, user_name, path, added_later').in('run_id', ids);
      if (error) throw error;
      return data;
    } catch { return []; }
  }
  /** Driver Assistant: a driving route (ORS GeoJSON) from { lat, lng } to { lat, lng }, or null.
   *  Goes through the `route` server function (the ORS key stays secret). If routing isn't set
   *  up or fails, it rests for 10 minutes and the Assistant points at the stop instead. */
  async route(from, to) {
    if (Date.now() < (this.routeRestUntil || 0)) return null;
    const { data, error } = await this.sb.functions.invoke('route', { body: { from: [from.lng, from.lat], to: [to.lng, to.lat] } });
    if (error || !data?.features) { this.routeRestUntil = Date.now() + 10 * 60 * 1000; return null; }
    return data;
  }
  /** Where an address is ({ lat, lng }), looked up once and remembered on this phone. */
  async geocode(text) {
    const cache = LS.get('stb.geocode', {});
    if (text in cache) return cache[text];
    if (Date.now() < (this.routeRestUntil || 0)) return null;
    const { data, error } = await this.sb.functions.invoke('route', { body: { geocode: text } });
    if (error) {
      if (error.context?.status === 404) { cache[text] = null; LS.set('stb.geocode', cache); } // not found: don't ask again
      else this.routeRestUntil = Date.now() + 10 * 60 * 1000;
      return null;
    }
    cache[text] = data?.lat != null ? { lat: data.lat, lng: data.lng } : null;
    LS.set('stb.geocode', cache);
    return cache[text];
  }
  /** Where Google Maps should go for each address: the Dispatch stop, else the learned letterbox. */
  async loadDestinations(keys) {
    const cached = LS.get('stb.dest', {});
    try {
      const out = {};
      for (let i = 0; i < keys.length; i += 150) {
        const { data, error } = await this.sb.from('address_destinations').select('address_key, lat, lng, source, stop_name').in('address_key', keys.slice(i, i + 150));
        if (error) throw error;
        for (const d of data) if (d.lat != null) out[d.address_key] = d;
      }
      for (const k of keys) if (!(k in out)) delete cached[k]; // no point any more (a learned one can be withdrawn): don't keep the old one for offline
      LS.set('stb.dest', { ...cached, ...out });
      return out;
    } catch { return Object.fromEntries(keys.filter((k) => cached[k]).map((k) => [k, cached[k]])); }
  }
  /** Addresses where the family wants a photo every delivery (e.g. after a disputed complaint). */
  async loadWatch(routes) {
    try {
      const { data, error } = await this.sb.from('photo_watch').select('route, address_key').in('route', routes);
      if (error) throw error;
      const out = Object.fromEntries(routes.map((r) => [r, []]));
      for (const w of data) (out[w.route] ||= []).push(w.address_key);
      LS.set('stb.watch', out);
      return out;
    } catch { const all = LS.get('stb.watch', {}); return Object.fromEntries(routes.map((r) => [r, all[r] || []])); }
  }
  async setWatch(route, addressKey, on, by) {
    const q = on
      ? this.sb.from('photo_watch').upsert({ route, address_key: addressKey, added_by: by })
      : this.sb.from('photo_watch').delete().eq('route', route).eq('address_key', addressKey);
    const { error } = await q;
    if (error) throw error;
  }
  async loadAccessCodes(route) {
    try {
      const { data, error } = await this.sb.from('access_codes').select('section_id, code').eq('route', route);
      if (error) throw error;
      const codes = Object.fromEntries(data.map((r) => [r.section_id, r.code]));
      LS.set(`stb.codes.${route}`, codes);
      return codes;
    } catch { return this.cachedCodes(route); }
  }
  async saveAccessCodes(route, codes, by) {
    const rows = Object.entries(codes).map(([section_id, code]) => ({ route, section_id, code: code || '', updated_by: by, updated_at: new Date().toISOString() }));
    const { error } = await this.sb.from('access_codes').upsert(rows, { onConflict: 'route,section_id' });
    if (error) throw error;
    LS.set(`stb.codes.${route}`, codes);
  }
  async flushIdeas() {
    const batch = this.pendingIdeas().map((e) => Object.fromEntries(IDEA_COLUMNS.filter((k) => e[k] !== undefined).map((k) => [k, e[k]])));
    if (!batch.length) return;
    const { error } = await this.sb.from('ideas').upsert(batch, { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw error;
    const sent = new Set(batch.map((e) => e.id));
    LS.set('stb.ideaspending', this.pendingIdeas().filter((e) => !sent.has(e.id)));
  }
  // ---- A run on the map, and Ping (decision 0026) ----
  async loadRunMap(runId, route) {
    const [l, s, q] = await Promise.all([
      this.sb.from('run_lines').select('line_key, address_key, number, street, seq').eq('run_id', runId),
      this.sb.from('line_status').select('line_key, done, outcome, user_name, device_time, lat, lng').eq('run_id', runId),
      this.sb.from('route_sequences').select('address_keys').eq('route', route).maybeSingle(),
    ]);
    if (l.error) throw l.error;
    const keys = [...new Set(l.data.map((x) => x.address_key))];
    const dests = {};
    for (let i = 0; i < keys.length; i += 150) {
      const d = await this.sb.from('address_destinations').select('address_key, lat, lng').in('address_key', keys.slice(i, i + 150));
      for (const x of d.data || []) dests[x.address_key] = x;
    }
    return { lines: l.data, status: s.data || [], dests, order: q.data?.address_keys || null };
  }
  async ping(name, by) {
    const { data, error } = await this.sb.from('pings').insert({ target_name: name, asked_by: by }).select('id').single();
    if (error) throw error;
    return data.id;
  }
  async getPing(id) { const { data } = await this.sb.from('pings').select('*').eq('id', id).maybeSingle(); return data; }
  /** Hear pings meant for me while the app is open. Returns a function that stops listening. */
  onPing(name, cb) {
    const ch = this.sb.channel(`pings:${name}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'pings', filter: `target_name=eq.${name}` }, (p) => cb(p.new))
      .subscribe();
    return () => { this.sb.removeChannel(ch); };
  }
  async answerPing(id, patch) { await this.sb.from('pings').update({ ...patch, answered_at: new Date().toISOString() }).eq('id', id); }
  async saveScore(row) {
    const r = await super.saveScore(row);
    const { error } = await this.sb.from('game_scores').insert(r);
    if (error) throw error;
    return r;
  }
  /** Rows for Stan's "Did you know" cards (decision 0036): the last `days` of runs, their ticks, and the complaints list. */
  async loadCardRows(days = 14) {
    const from = new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' }).format(new Date(Date.now() - days * 864e5));
    const must = (r) => { if (r.error) throw r.error; return r.data; };
    const runs = must(await this.sb.from('runs').select('id, route, delivery_date').gte('delivery_date', from).order('delivery_date').limit(500));
    const ids = runs.map((r) => r.id); const ticks = [];
    for (let i = 0; i < ids.length; i += 20) {
      for (let page = 0; ; page += 1000) {
        const rows = must(await this.sb.from('tap_events_current').select('run_id, line_key, address_key, done, outcome, method, user_name, device_time, lat, lng, accuracy_m').in('run_id', ids.slice(i, i + 20)).order('device_time').range(page, page + 999));
        ticks.push(...rows); if (rows.length < 1000) break;
      }
    }
    let complaints = [];
    try { complaints = must(await this.sb.from('complaint_register').select('address_key, route, reported_on, happened_on').gte('reported_on', from).limit(500)); } catch { /* cards about complaints wait */ }
    return { runs, ticks: keptTicks(ticks), complaints };
  }
  /** The family's scores, best first; just my own when there's no signal. */
  async loadScores() {
    try {
      const { data, error } = await this.sb.from('game_scores').select('user_name, score, streets, delivered, best_streak').order('score', { ascending: false }).limit(300);
      if (error) throw error;
      return [...data, ...this.myScores()];
    } catch { return this.myScores(); }
  }
  /** Everyone's icons by name (decision 0025); the last loaded copy when offline. */
  async loadAvatars() {
    try {
      const { data, error } = await this.sb.from('avatars').select('user_name, kind, value');
      if (error) throw error;
      const m = Object.fromEntries(data.map((a) => [a.user_name, { kind: a.kind, value: a.value }]));
      LS.set('stb.avatars', m); return m;
    } catch { return LS.get('stb.avatars', {}); }
  }
  async setAvatar(kind, value) {
    const { error } = await this.sb.from('avatars').upsert({ user_id: this.me.id, user_name: this.me.name, kind, value, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
    if (error) throw error;
    const m = { ...LS.get('stb.avatars', {}), [this.me.name]: { kind, value } }; LS.set('stb.avatars', m); return m;
  }
  /** Everyone's ideas, newest first (Dispatch). */
  async loadIdeas() {
    const { data, error } = await this.sb.from('ideas').select('*').order('device_time', { ascending: false }).limit(200);
    if (error) throw error;
    return data;
  }
  async reviewIdea(id, patch, by) {
    const { error } = await this.sb.from('ideas').update({ ...patch, updated_by: by, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
  }
  async flushDuty() {
    const batch = this.pendingDuty().map((e) => Object.fromEntries(DUTY_COLUMNS.filter((k) => e[k] !== undefined).map((k) => [k, e[k]])));
    if (!batch.length) return;
    const { error } = await this.sb.from('duty_events').upsert(batch, { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw error;
    const sent = new Set(batch.map((e) => e.id));
    LS.set('stb.dutypending', this.pendingDuty().filter((e) => !sent.has(e.id)));
  }
  /** Day plans from today on (decision 0040); the last ones fetched when there's no signal. */
  async loadDayPlans() {
    try {
      const { data, error } = await this.sb.from('day_plans').select('delivery_date, plan, note, updated_by, updated_at').gte('delivery_date', nzDay()).order('delivery_date').limit(3);
      if (error) throw error;
      LS.set('stb.dayplans', data); return data;
    } catch { return super.loadDayPlans(); }
  }
  async saveDayPlan(date, plan, note) {
    const row = { delivery_date: date, plan, note: note || null, updated_by: this.me?.name || null, updated_at: new Date().toISOString() };
    const { error } = await this.sb.from('day_plans').upsert(row);
    if (error) throw error;
    return row;
  }
  /** Who drives and who helps: [{ name, crew: 'driver' | 'helper' }], people whose access is on. */
  async crewList() {
    try {
      const { data, error } = await this.sb.from('members').select('display_name, crew, active');
      if (error) throw error;
      const list = data.filter((m) => m.active !== false).map((m) => ({ name: m.display_name, crew: m.crew || 'driver' }));
      try { const x = await this.sb.from('helper_names').select('name').order('name'); for (const r of x.data || []) if (!list.some((c) => c.name.toLowerCase() === r.name.toLowerCase())) list.push({ name: r.name, crew: 'helper', extra: true }); } catch { /* the list of logins is enough */ }
      LS.set('stb.crew', list); return list;
    } catch { return super.crewList(); }
  }
  async addHelperName(name) {
    await super.addHelperName(name);
    try { await this.sb.from('helper_names').upsert({ name, added_by: this.me?.name || null }, { onConflict: 'name', ignoreDuplicates: true }); } catch { /* it is on this phone; the duty record carries the name anyway */ }
  }
  /** Live notes and who has seen them; what this phone last fetched when there's no signal. Sends any Got its still waiting. */
  async loadNotices() {
    try {
      const waiting = LS.get('stb.noticeseenpending', []);
      if (waiting.length) { const { error } = await this.sb.from('notice_seen').upsert(waiting.map((id) => ({ notice_id: id, user_name: this.me.name })), { onConflict: 'notice_id,user_name', ignoreDuplicates: true }); if (!error) LS.set('stb.noticeseenpending', []); }
      const a = await this.sb.from('notices').select('id, from_name, body, to_names, created_at, expires_at, removed_at, pinned').is('removed_at', null).order('created_at', { ascending: false }).limit(50);
      if (a.error) throw a.error;
      const ids = a.data.map((n) => n.id);
      const b = ids.length ? await this.sb.from('notice_seen').select('notice_id, user_name, seen_at').in('notice_id', ids) : { data: [] };
      if (b.error) throw b.error;
      const seen = [...b.data, ...LS.get('stb.noticeseenpending', []).map((id) => ({ notice_id: id, user_name: this.me.name }))];
      LS.set('stb.notices', a.data); LS.set('stb.noticeseen', seen);
      return { notices: a.data, seen };
    } catch { return super.loadNotices(); }
  }
  async addNotice({ body, to_names, expires_at, pinned }) {
    const n = { id: uuid(), from_name: this.me.name, body, to_names: to_names?.length ? to_names : null, expires_at: pinned ? null : expires_at || null, pinned: !!pinned };
    const { error } = await this.sb.from('notices').insert(n);
    if (error) throw error;
    return n;
  }
  async markNoticesSeen(ids) {
    await super.markNoticesSeen(ids);   // so it never pops up twice on this phone, signal or not
    try { const { error } = await this.sb.from('notice_seen').upsert(ids.map((id) => ({ notice_id: id, user_name: this.me.name })), { onConflict: 'notice_id,user_name', ignoreDuplicates: true }); if (error) throw error; }
    catch { LS.set('stb.noticeseenpending', [...new Set([...LS.get('stb.noticeseenpending', []), ...ids])]); }
  }
  /** Which of Stan's lines have been recorded, and when (so a re-recording is fetched again). */
  async loadStanLines() { const { data, error } = await this.sb.from('stan_lines').select('key, recorded_at'); if (error) throw error; return data; }
  stanClipUrl(key, stamp) { return `${this.sb.storage.from('stan-voice').getPublicUrl(`${key}.mp3`).data.publicUrl}?v=${encodeURIComponent(stamp)}`; }
  /** Driving metres through a list of points, from the mapping service. Its failures never touch the co-driver's routing. */
  async routeThrough(points) {
    const { data, error } = await this.sb.functions.invoke('route', { body: { through: points.map((p) => [p.lng, p.lat]) } });
    return error || typeof data?.metres !== 'number' ? null : { metres: data.metres, line: data.line || null };
  }
  /** Covers so far, newest first (the pick-list of original drivers comes from these). */
  async loadCovers() {
    try { const { data, error } = await this.sb.from('cover_runs').select('id, cover_date, route, original_driver, part_run, papers, stops, km').order('created_at', { ascending: false }).limit(200); if (error) throw error; LS.set('stb.covers', data); return data; }
    catch { return super.loadCovers(); }
  }
  /** Writes one cover_runs row (load mode own), then marks the run and its covered lines with it. Members only, through the table's own rules (is_member). */
  async saveCover(row, runId, lineKeys = []) {
    const c = { id: uuid(), ...row, run_id: runId || null };
    const { error } = await this.sb.from('cover_runs').insert(c);
    if (error) throw error;
    try {
      if (runId) {
        const r1 = await this.sb.from('runs').update({ cover_id: c.id }).eq('id', runId); if (r1.error) throw r1.error;
        for (let i = 0; i < lineKeys.length; i += 100) { const r2 = await this.sb.from('run_lines').update({ cover_id: c.id }).eq('run_id', runId).in('line_key', lineKeys.slice(i, i + 100)); if (r2.error) throw r2.error; }
      }
    } catch (e) { try { await this.sb.from('cover_runs').delete().eq('id', c.id); } catch { /* nothing more to do from here */ } throw e; }
    return c;
  }
  async loadRunKm(ids) {
    try { if (!ids.length) return []; const { data, error } = await this.sb.from('run_km').select('run_id, line_km, road_km, points').in('run_id', ids); if (error) throw error; return data; }
    catch { return super.loadRunKm(ids); }
  }
  async saveRunKm(row) {
    await super.saveRunKm(row);
    try { await this.sb.from('run_km').upsert({ ...row, computed_by: this.me?.name || null, computed_at: new Date().toISOString() }); } catch { /* it's on this phone; someone will work it out again */ }
  }
  /** Spare counts are kept on the phone first, then sent; anything not sent yet goes with the next one. */
  async saveSpares(row) {
    const r = await super.saveSpares(row);
    LS.set('stb.sparespending', [...LS.get('stb.sparespending', []), r]);
    await this.flushSpares();
    return r;
  }
  async flushSpares() {
    const waiting = LS.get('stb.sparespending', []); if (!waiting.length) return;
    try { const { error } = await this.sb.from('spare_counts').upsert(waiting, { onConflict: 'id', ignoreDuplicates: true }); if (!error) LS.set('stb.sparespending', []); } catch { /* next time */ }
  }
  /** Everyone's spare counts for the last fortnight; this phone's own when there's no signal. */
  async loadSpares() {
    try {
      await this.flushSpares();
      const from = new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' }).format(new Date(Date.now() - 14 * 864e5));
      const { data, error } = await this.sb.from('spare_counts').select('id, delivery_date, user_name, moment, counts, damaged, given, odometer_km, device_time').gte('delivery_date', from).order('device_time').limit(500);
      if (error) throw error;
      return data;
    } catch { return super.loadSpares(); }
  }
  async sparePeople() {
    try { const { data, error } = await this.sb.from('spare_people').select('name').order('name'); if (error) throw error; const list = data.map((r) => r.name); LS.set('stb.sparepeople', list); return list; }
    catch { return super.sparePeople(); }
  }
  async addSparePerson(name) {
    await super.addSparePerson(name);
    try { await this.sb.from('spare_people').upsert({ name, added_by: this.me?.name || null }, { onConflict: 'name', ignoreDuplicates: true }); } catch { /* on this phone; the count carries the name anyway */ }
  }
  async removeNotice(id) {
    const { error } = await this.sb.from('notices').update({ removed_at: new Date().toISOString(), removed_by: this.me.name }).eq('id', id);
    if (error) throw error;
  }
  /** Everyone's duty changes between two times (for Dispatch), or mine today if the table isn't there yet. */
  /** Everyone's on-duty answers for the last few weeks (who drove, who helped), for the end-of-shift summary. */
  async loadCrewEvents(days = 28) {
    const mine = this.myDuty().filter((e) => Array.isArray(e.helpers) || e.driver).map((e) => ({ ...e, user_name: e.user_name || this.me?.name }));
    try {
      const from = new Date(Date.now() - days * 864e5).toISOString();
      const { data, error } = await this.sb.from('duty_events').select('id, user_name, state, device_time, helpers, driver').eq('state', 'on_duty').gte('device_time', from).order('device_time').limit(1000);
      if (error) throw error;
      const ids = new Set(data.map((e) => e.id));
      return [...data.filter((e) => Array.isArray(e.helpers) || e.driver), ...mine.filter((e) => !ids.has(e.id))];   // with anything of mine not sent yet
    } catch { return mine; }
  }
  async updatesSeen() {
    const mine = await super.updatesSeen();
    try {
      const waiting = LS.get('stb.updateseenpending', []);
      if (waiting.length) { const { error } = await this.sb.from('update_seen').upsert(waiting.map((id) => ({ update_id: id, user_name: this.me.name })), { onConflict: 'update_id,user_name', ignoreDuplicates: true }); if (!error) LS.set('stb.updateseenpending', []); }
      const { data, error } = await this.sb.from('update_seen').select('update_id').eq('user_name', this.me.name).limit(500);
      if (error) throw error;
      const all = [...new Set([...mine, ...data.map((r) => r.update_id)])]; LS.set('stb.updateseen', all); return all;   // seen on another phone counts
    } catch { return mine; }
  }
  async markUpdatesSeen(ids) {
    await super.markUpdatesSeen(ids);   // so it never pops up twice on this phone, signal or not
    try { const { error } = await this.sb.from('update_seen').upsert(ids.map((id) => ({ update_id: id, user_name: this.me.name })), { onConflict: 'update_id,user_name', ignoreDuplicates: true }); if (error) throw error; }
    catch { LS.set('stb.updateseenpending', [...new Set([...LS.get('stb.updateseenpending', []), ...ids])]); }
  }
  async myServerDuty() {
    const { data, error } = await this.sb.from('duty_events').select('id, user_name, state, source, device_time').eq('user_name', this.me.name).gte('device_time', new Date(Date.now() - 20 * 3600e3).toISOString()).order('device_time', { ascending: false }).limit(1);
    if (error) throw error;
    return data?.[0] || null;
  }
  async loadDuty(from, to) {
    try {
      let q = this.sb.from('duty_events').select('*').order('device_time');
      if (from) q = q.gte('device_time', from);
      if (to) q = q.lt('device_time', to);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    } catch { return this.myDuty(); }
  }
  async getSetting(key) {
    try {
      const { data, error } = await this.sb.from('app_settings').select('value').eq('key', key).maybeSingle();
      if (error) throw error;
      if (data) LS.set(`stb.setting.${key}`, data.value);
      return data ? data.value : null;
    } catch { return LS.get(`stb.setting.${key}`, null); }
  }
  async setSetting(key, value, by) {
    const { error } = await this.sb.from('app_settings').upsert({ key, value, updated_by: by, updated_at: new Date().toISOString() });
    if (error) throw error;
    LS.set(`stb.setting.${key}`, value);
  }
  // Named route setups (Zaph's idea, 17 Nov 2026; decision 0075): shared with the family, anyone can add one.
  async loadSetups() {
    try { const { data, error } = await this.sb.from('route_setups').select('id, name, routes, created_by').order('name'); if (error) throw error; LS.set('stb.setups', data); return data; }
    catch { return LS.get('stb.setups', []); }
  }
  async saveSetup(name, routes) {
    const { error } = await this.sb.from('route_setups').upsert({ name, routes, created_by: this.me.name }, { onConflict: 'name' }); if (error) throw error;
    return this.loadSetups();
  }
  async dropSetup(id) { const { error } = await this.sb.from('route_setups').delete().eq('id', id); if (error) throw error; return this.loadSetups(); }
  // Notes on tiles (Lisa's idea, 19 Nov 2026; decision 0075): one family note per address, shown on its tile.
  async loadTileNotes(keys) {
    try {
      const out = {};
      for (let i = 0; i < keys.length; i += 150) {
        const { data, error } = await this.sb.from('tile_notes').select('address_key, note, updated_by, updated_at').in('address_key', keys.slice(i, i + 150)); if (error) throw error;
        for (const x of data) out[x.address_key] = x;
      }
      LS.set('stb.tilenotes', { ...LS.get('stb.tilenotes', {}), ...out }); return out;
    } catch { return LS.get('stb.tilenotes', {}); }
  }
  async saveTileNote(key, note) {
    const q = note ? this.sb.from('tile_notes').upsert({ address_key: key, note, updated_by: this.me.name, updated_at: new Date().toISOString() }) : this.sb.from('tile_notes').delete().eq('address_key', key);
    const { error } = await q; if (error) throw error;
    return this.loadTileNotes([key]);
  }

  async makeUsualOrder(route, keys, by) {
    const at = new Date().toISOString();
    const { error } = await this.sb.from('route_sequences').upsert({ route, address_keys: keys, updated_by: by, updated_at: at }, { onConflict: 'route' });
    if (error) throw error;
    LS.set(`stb.seqshared.${route}`, { keys, by, at, mine: false });
  }
  async myLastOrder(route) {
    try {
      const { data, error } = await this.sb.from('route_sequence_history').select('address_keys, changed_at').eq('route', route).eq('updated_by', this.me.name).not('address_keys', 'is', null).order('changed_at', { ascending: false }).limit(1);
      if (error || !data?.length) return null;
      return { keys: data[0].address_keys, at: data[0].changed_at };
    } catch { return null; }
  }
  async flushSeqs() {
    for (const [route, v] of Object.entries(this.pendingSeqs())) {
      // A driver's order goes to their own row; if that can't be saved it waits on the phone
      // (never falls back to changing the usual order).
      const { own, drop } = seqTarget(v, this.personalOrders);
      const { error } = own
        ? (!drop ? await this.sb.from('person_sequences').upsert({ route, user_id: this.me.id, address_keys: v.keys, updated_by: v.by, updated_at: v.at }, { onConflict: 'route,user_id' })
          : await this.sb.from('person_sequences').delete().eq('route', route).eq('user_id', this.me.id))
        : (!drop ? await this.sb.from('route_sequences').upsert({ route, address_keys: v.keys, updated_by: v.by, updated_at: v.at }, { onConflict: 'route' })
          : await this.sb.from('route_sequences').delete().eq('route', route));
      if (error) return;
      const rest = this.pendingSeqs();
      if (rest[route] === v || JSON.stringify(rest[route]) === JSON.stringify(v)) { delete rest[route]; LS.set('stb.seqpending', rest); }
    }
  }
  async flush() {
    if (this.flushing || !navigator.onLine) return;
    this.flushing = true;
    try { await this.flushSeqs(); } catch { /* offline */ }
    try { await this.flushDuty(); } catch { /* offline */ }
    try { await this.flushIdeas(); } catch { /* offline */ }
    this.flushing = false;
    const batch = this.sendable();
    if (!batch.length) { this.emitSync(); return; }
    this.flushing = true;
    try {
      const { error } = await this.sb.from('tap_events').upsert(batch, { onConflict: 'id', ignoreDuplicates: true });
      if (!error) {
        const sent = new Set(batch.map((e) => e.id));
        LS.set('stb.pending', this.pending().filter((e) => !sent.has(e.id)));
      }
    } catch { /* still offline; try again later */ }
    this.flushing = false;
    this.emitSync();
  }
  /**
   * Live updates while a run is open:
   *  on.event(tap)          another phone ticked/unticked something
   *  on.presence([names])   who else has this run open right now
   *  on.seq(route, order)   someone changed the delivery order
   */
  subscribe(ids, me, on) {
    const dev = deviceId();
    const channels = [];
    const present = new Map(); // run id -> names
    const emitPresence = () => {
      const names = new Set();
      for (const list of present.values()) list.forEach((n) => names.add(n));
      on.presence?.([...names]);
    };
    for (const id of ids) {
      const ch = this.sb.channel(`run:${id}`, { config: { presence: { key: dev } } });
      ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tap_events', filter: `run_id=eq.${id}` }, (p) => on.event?.(p.new))
        .on('presence', { event: 'sync' }, () => {
          const st = ch.presenceState();
          present.set(id, Object.entries(st).filter(([k]) => k !== dev).flatMap(([, metas]) => metas.slice(0, 1).map((m) => m.name)));
          emitPresence();
        })
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') ch.track({ name: me.name, at: new Date().toISOString() });
          if (status === 'SUBSCRIBED' && channels.subscribedOnce) on.reconnect?.();
          if (status === 'SUBSCRIBED') channels.subscribedOnce = true;
        });
      channels.push(ch);
    }
    // A run's sheet was replaced (manual reload or re-fetch): tell the open run view.
    const runsCh = this.sb.channel(`runs:${ids.join(',')}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'runs', filter: `id=in.(${ids.join(',')})` }, (p) => on.runChanged?.(p.new))
      .subscribe();
    channels.push(runsCh);
    const routes = on.routes || [];
    if (routes.length) {
      const seqCh = this.sb.channel(`seq:${routes.join(',')}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'route_sequences' }, (p) => {
          const row = p.eventType === 'DELETE' ? p.old : p.new;
          if (!row || !routes.includes(row.route)) return;
          if (row.route in this.pendingSeqs()) return; // our own unsent change wins
          const v = p.eventType === 'DELETE' ? null : { keys: row.address_keys, by: row.updated_by, at: row.updated_at };
          LS.set(`stb.seqshared.${row.route}`, v);
          if (this.cachedSeq(row.route)?.mine) return; // a driver with their own order keeps it
          this.cacheSeq(row.route, v);
          on.seq?.(row.route, v);
        })
        .subscribe();
      channels.push(seqCh);
    }
    return () => { channels.forEach((c) => this.sb.removeChannel(c)); };
  }
}
