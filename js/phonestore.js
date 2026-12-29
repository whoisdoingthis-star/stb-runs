// What the app keeps on the phone (localStorage), and what happens when the phone's allowance (about 5 MB) is full.
// 30 Dec 2026: every run ever opened stayed on the phone, Lisa's filled up mid-run, and her new ticks could no longer be
// saved: they were never sent and vanished at the next refresh (lesson L-025, decision 0115).

const mem = new Map();   // what the phone refused to save even after clearing out: kept while the app is open
let makeRoom = null;

export const LS = {
  get(k, d) {
    if (mem.has(k)) return JSON.parse(mem.get(k));
    try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; }
  },
  set(k, v) {
    const s = JSON.stringify(v);
    if (s === undefined) return;
    try { localStorage.setItem(k, s); mem.delete(k); return; } catch { /* full or blocked: clear out and try again */ }
    try { makeRoom?.(); } catch { /* nothing to clear */ }
    try { localStorage.setItem(k, s); mem.delete(k); } catch { mem.set(k, s); }
  },
  del(k) { mem.delete(k); try { localStorage.removeItem(k); } catch { /* ignore */ } },
};

/** What to do when the phone is full. Only the live app sets this: in demo mode the runs on the phone are the only copy. */
export const whenFull = (fn) => { makeRoom = fn; };

/**
 * Clear saved copies of runs older than `since` (yyyy-mm-dd); the database has them all. A run with a tick still waiting
 * to be sent is always kept. Returns how many entries went.
 */
export function clearOldRuns(since) {
  const keys = [];
  for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
  const keep = new Set(LS.get('stb.pending', []).map((e) => e.run_id));
  for (const k of keys) if (k?.startsWith('stb.run.')) { const day = LS.get(k, null)?.run?.delivery_date; if (day && day >= since) keep.add(k.slice(8)); }
  let gone = 0;
  for (const k of keys) {
    const id = k?.startsWith('stb.run.') ? k.slice(8) : k?.startsWith('stb.events.') ? k.slice(11) : null;
    if (id && !keep.has(id)) { LS.del(k); gone += 1; }
  }
  return gone;
}
