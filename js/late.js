// Late magazines (decision 0104, Mike 16 Dec 2026).
//
// A magazine that misses the morning cutoff (it isn't at the depot in time) is
// taken off that morning's runs and delivered one of two ways:
//   - next_day: it rolls to the next day and drops into the same run, at its
//     address's usual place (added to the tile if the address is on that day's
//     sheet, or as its own tile if it isn't);
//   - special:  later the same day, as a Special run of its own that can take
//     that magazine from any or all of the day's runs.
//
// The sheets themselves are never changed. A late item is a record (late_items)
// with a copy of the addresses it took off, and these functions lay it over the
// runs whenever they are opened, so a sheet loaded again later still gets it.

import { applySequence } from './sequence.js';

export const SPECIAL_PREFIX = 'SPECIAL';
export const isSpecialRoute = (route) => String(route || '').startsWith(SPECIAL_PREFIX);
/** "Special run" or "Special run 2". */
export const specialName = (route) => { const n = Number(String(route).slice(SPECIAL_PREFIX.length)) || 1; return n > 1 ? `Special run ${n}` : 'Special run'; };
/** The next free special route for a day: SPECIAL1, SPECIAL2… */
export function nextSpecialRoute(routesThatDay) {
  const used = new Set(routesThatDay.filter(isSpecialRoute));
  for (let i = 1; ; i++) if (!used.has(`${SPECIAL_PREFIX}${i}`)) return `${SPECIAL_PREFIX}${i}`;
}

/** Why a magazine is late: a reason code, like a couldn't-deliver reason (Mike, 16 Dec 2026). */
export const LATE_REASONS = {
  not_at_depot: 'Not at the depot',
  arrived_late: 'Came in after we left',
  short: 'Not enough copies',
  ran_out: 'Ran out',
  damaged: 'Damaged or wet',
  wrong: 'Wrong paper',
  other: 'Other',
};
/** What happens to a paper that wasn't delivered at a stop (Mike, 17 Dec 2026). */
export const MISS_ACTIONS = {
  leave: 'Leave it (not delivered)',
  special: 'Later today',
  next_day: 'Tomorrow',
  hand: 'Another driver today',
};

/** Daily papers always arrive with the run; everything else is a magazine that can be late. */
const PAPERS = new Set(['NZH', 'NZHR', 'SST', 'SSTR']);
export const isMagazine = (pub) => !!pub && !PAPERS.has(pub);

const partsOf = (l) => (Array.isArray(l.parts) && l.parts.length ? l.parts : [{ pub: l.pub, qty: l.qty }]);
const dayAfter = (iso) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
export const nextDay = dayAfter;
const shortDay = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const runName = (route) => (isSpecialRoute(route) ? specialName(route) : String(route).replace(/^[A-Z]+0?/, 'Run '));

/**
 * What could be marked late on a day: each magazine on the day's runs, with its copies and addresses per run.
 * `runs` = [{ run, lines }] for one delivery day. Items already late are left out of the counts.
 */
export function magazinesOn(runs, items = [], keys = null) {
  const out = {};
  for (const { run, lines } of runs) {
    if (isSpecialRoute(run.route)) continue;
    const taken = new Set(items.filter((x) => !x.cancelled_at && x.from_date === run.delivery_date).flatMap((x) => x.lines.filter((a) => a.route === run.route).map((a) => `${x.pub}|${a.address_key}`)));
    for (const l of lines) for (const p of partsOf(l)) {
      if (keys && !keys.has(l.address_key)) continue;
      if (!isMagazine(p.pub) || taken.has(`${p.pub}|${l.address_key}`) || p.late) continue;
      const m = (out[p.pub] ||= { pub: p.pub, copies: 0, stops: 0, byRoute: {} });
      const r = (m.byRoute[run.route] ||= { copies: 0, stops: 0 });
      m.copies += p.qty; m.stops += 1; r.copies += p.qty; r.stops += 1;
    }
  }
  return Object.values(out).sort((a, b) => a.pub.localeCompare(b.pub));
}

/**
 * A new late item: which magazine, from which runs, and where it goes.
 * `runs` = [{ run, lines }] for the day it missed. Keeps a copy of each address and its copies,
 * in the order the runs are listed and each run's sheet order.
 */
export function makeLateItem({ fromDate, pub, mode, routes, runs, by, note = null, id = null, specialRoute = null, reason = null, keys = null, handTo = null }) {
  if (reason && !LATE_REASONS[reason]) throw new Error(`Unknown late reason: ${reason}`);
  if (!['next_day', 'special'].includes(mode)) throw new Error(`Unknown late mode: ${mode}`);
  const lines = [];
  for (const route of routes) {
    const d = runs.find((x) => x.run.route === route && x.run.delivery_date === fromDate);
    if (!d) continue;
    for (const l of d.lines) {
      if (keys && !keys.has(l.address_key)) continue;   // just some stops (e.g. not enough copies)
      const qty = partsOf(l).filter((p) => p.pub === pub && !p.late).reduce((t, p) => t + p.qty, 0);
      if (qty) lines.push({ route, address_key: l.address_key, street: l.street, number: l.number, side: l.side || null, seq: l.seq, block: l.block ?? 0, qty, note: l.note || null, only: partsOf(l).every((p) => p.pub === pub) });
    }
  }
  return {
    id, from_date: fromDate, pub, mode, routes: [...routes],
    to_date: mode === 'next_day' ? dayAfter(fromDate) : fromDate,
    special_route: mode === 'special' ? specialRoute : null,
    lines, note, reason, hand_to: mode === 'special' ? handTo : null, created_by: by, created_at: new Date().toISOString(), cancelled_at: null,
  };
}

/**
 * The lines of a Special run, in delivery order: the runs in the order picked, and within each
 * run its usual order (`seqs[route].keys`) or else its sheet order. One tile per address; an
 * address that is on two runs gets one tile with both copies.
 */
export function specialRunLines(item, runId, seqs = {}) {
  const byKey = new Map();
  const ordered = [];
  for (const route of item.routes) {
    const mine = item.lines.filter((l) => l.route === route).sort((a, b) => a.seq - b.seq);
    const keys = seqs[route]?.keys;
    for (const l of keys?.length ? applySequence(mine, keys) : mine) {
      const have = byKey.get(l.address_key);
      if (have) { have.qty += l.qty; have.parts[0].qty += l.qty; have.flags[0].text += ` and ${runName(route)}`; continue; }
      const row = {
        run_id: runId, line_key: l.address_key, seq: ordered.length + 1, block: ordered.length + 1,
        street: l.street, number: l.number, side: l.side, pub: item.pub, qty: l.qty, note: l.note,
        flags: [{ type: 'late', text: `Late ${item.pub} from ${runName(route)}` }],
        address_key: l.address_key, sources: [{ late: item.id, route, from_date: item.from_date }],
        parts: [{ pub: item.pub, qty: l.qty, lines: 1 }],
      };
      byKey.set(l.address_key, row); ordered.push(row);
    }
  }
  return ordered;
}

/** The summary a Special run is saved with (the same shape a sheet's has), and who it is for when it was handed to a driver. */
export function specialSummary(lines, pub = null, forDriver = null) {
  const byPub = {};
  for (const l of lines) for (const p of partsOf(l)) byPub[p.pub] = (byPub[p.pub] || 0) + p.qty;
  if (pub && !lines.length) byPub[pub] = 0;
  const copies = Object.values(byPub).reduce((t, n) => t + n, 0);
  return { byPub, lines: lines.length, copies, dockets: 0, streets: new Set(lines.map((l) => l.street)).size, multiPub: lines.filter((l) => partsOf(l).length > 1).length, sheetLines: lines.length, special: true, ...(forDriver ? { forDriver } : {}) };
}

/**
 * Adding to a Special run that is already out today (one run collects the day's late papers, Mike 16-17 Dec 2026).
 * An address already on it gets the paper added to its tile; a new one goes on the end.
 * Returns every line, and just the ones that changed or are new (to save).
 */
export function mergeIntoRun(existing, adds) {
  const out = existing.map((l) => ({ ...l, parts: partsOf(l).map((p) => ({ ...p })), flags: [...(l.flags || [])] }));
  let seq = Math.max(0, ...out.map((l) => l.seq || 0));
  const touched = new Set();
  for (const a of adds) {
    const have = out.find((l) => l.address_key === a.address_key);
    if (have) {
      for (const p of partsOf(a)) { const q = have.parts.find((x) => x.pub === p.pub); if (q) q.qty += p.qty; else have.parts.push({ ...p }); }
      have.flags.push(...(a.flags || [])); have.sources = [...(have.sources || []), ...(a.sources || [])]; refresh(have);
    } else { seq += 1; out.push({ ...a, run_id: existing[0]?.run_id ?? a.run_id, seq, block: seq }); }
    touched.add(a.address_key);
  }
  return { lines: out, changed: out.filter((l) => touched.has(l.address_key)) };
}

/** Undoing one late item on a Special run that carries others: take its copies off, and drop a tile left empty. */
export function takeOutOfRun(existing, item) {
  const update = []; const remove = [];
  for (const a of item.lines) {
    const l = existing.find((x) => x.address_key === a.address_key);
    if (!l) continue;
    const parts = partsOf(l).map((p) => (p.pub === item.pub ? { ...p, qty: p.qty - a.qty } : { ...p })).filter((p) => p.qty > 0);
    if (!parts.length) { remove.push(l.line_key); continue; }
    update.push(refresh({ ...l, parts, flags: (l.flags || []).filter((f) => !(f.type === 'late' && f.text.startsWith(`Late ${item.pub} `))) }));
  }
  return { update, remove };
}

/**
 * A stop where some of the papers were delivered and some weren't (Mike, 17 Dec 2026). `parts` are the tile's papers,
 * `delivered` the ones that went in the box. Every one that didn't needs a reason and what happens to it.
 * Returns what to record, or the first thing missing.
 */
export function partDelivery(parts, delivered, misses = {}) {
  const missed = parts.filter((p) => !delivered.has(p.pub));
  const qtyDelivered = parts.filter((p) => delivered.has(p.pub)).reduce((t, p) => t + p.qty, 0);
  for (const p of missed) {
    const m = misses[p.pub] || {};
    if (!m.reason || !LATE_REASONS[m.reason]) return { ok: false, need: `Why wasn’t the ${p.pub} delivered?`, pub: p.pub };
    if (!m.action || !MISS_ACTIONS[m.action]) return { ok: false, need: `What happens to the ${p.pub}?`, pub: p.pub };
    if (m.action === 'hand' && !m.to) return { ok: false, need: `Which driver takes the ${p.pub}?`, pub: p.pub };
  }
  if (!missed.length) return { ok: true, outcome: 'delivered', qtyDelivered, missed: [] };
  const reason = missed.map((p) => { const m = misses[p.pub]; return `${p.pub} not delivered: ${LATE_REASONS[m.reason].toLowerCase()}${m.action === 'leave' ? '' : m.action === 'hand' ? `, to ${m.to} today` : m.action === 'special' ? ', later today' : ', tomorrow'}`; }).join('; ');
  // Papers moved to later today, tomorrow or another driver leave this tile, so what is left on it was delivered in full;
  // only one left undelivered makes the stop short. The delivery time stays the time of the tick (Mike, 17 Dec 2026).
  const left = missed.some((p) => misses[p.pub].action === 'leave');
  return { ok: true, outcome: !qtyDelivered ? 'futile' : left ? 'short' : 'delivered', qtyDelivered, missed: missed.map((p) => ({ ...p, ...misses[p.pub] })), reason };
}

const live = (items) => (items || []).filter((x) => x && !x.cancelled_at);
const heldOn = (run, items) => (isSpecialRoute(run.route) ? [] : live(items).filter((x) => x.from_date === run.delivery_date && x.routes.includes(run.route)));
const rolledInto = (run, items) => (isSpecialRoute(run.route) ? [] : live(items).filter((x) => x.mode === 'next_day' && x.to_date === run.delivery_date && x.lines.some((l) => l.route === run.route)));
const whereTo = (x) => (x.mode === 'next_day' ? `tomorrow (${shortDay(x.to_date)})` : x.hand_to ? `to ${x.hand_to} today (${x.special_route ? specialName(x.special_route) : 'Special run'})` : `the ${x.special_route ? specialName(x.special_route) : 'Special run'} later today`);

/** A line's papers, quantity and "pub" text again after its parts changed. */
function refresh(l) {
  l.qty = l.parts.reduce((t, p) => t + p.qty, 0);
  l.pub = l.parts.map((p) => p.pub).join('+');
  return l;
}

/**
 * The run's tiles with late magazines laid over them. Never changes `lines`.
 * - Held: a magazine marked late on this run comes off its tiles, with a note saying where it went;
 *   a tile left with nothing on it is not shown.
 * - Rolled in: a magazine rolled from yesterday is added to the address's tile, or becomes its own
 *   tile placed with its street, so the usual order puts it in its place.
 */
export function applyLate(run, lines, items) {
  const held = heldOn(run, items);
  const rolled = rolledInto(run, items);
  if (!held.length && !rolled.length) return lines;
  let out = [];
  for (const src of lines) {
    const l = { ...src, parts: partsOf(src).map((p) => ({ ...p })), flags: [...(src.flags || [])] };
    const gone = held.filter((x) => l.parts.some((p) => p.pub === x.pub && !p.late) && x.lines.some((a) => a.route === run.route && a.address_key === l.address_key));
    if (gone.length) {
      l.parts = l.parts.filter((p) => p.late || !gone.some((x) => x.pub === p.pub));
      for (const x of gone) l.flags.push({ type: 'late', text: `${x.pub} is late: it goes ${whereTo(x)}` });
      if (!l.parts.length) continue;
      refresh(l);
    }
    out.push(l);
  }
  for (const x of rolled) {
    for (const a of x.lines.filter((y) => y.route === run.route)) {
      const part = { pub: x.pub, qty: a.qty, lines: 1, late: x.from_date };
      const text = `${x.pub} ×${a.qty} held over from ${shortDay(x.from_date)}`;
      const have = out.find((l) => l.address_key === a.address_key);
      if (have) { have.parts.push(part); have.flags.push({ type: 'late', text }); refresh(have); continue; }
      const tile = refresh({
        run_id: run.id, line_key: a.address_key, seq: 0, block: 0, street: a.street, number: a.number, side: a.side,
        note: a.note, address_key: a.address_key, sources: [{ late: x.id, route: a.route, from_date: x.from_date }],
        parts: [part], flags: [{ type: 'late', text }], pub: x.pub, qty: a.qty,
      });
      // With its street on the sheet (after the nearest lower house number), else at the end.
      const num = parseInt(String(a.number).split('/').pop(), 10);
      let at = -1;
      out.forEach((l, i) => { if (l.street === a.street && (at < 0 || !(parseInt(String(l.number).split('/').pop(), 10) > num))) at = i; });
      out = at < 0 ? [...out, tile] : [...out.slice(0, at + 1), tile, ...out.slice(at + 1)];
    }
  }
  return out;
}

/** A run's summary (copies by publication) with late magazines taken off or added on, for the runs list and Items to collect. */
export function adjustSummary(run, items) {
  const held = heldOn(run, items);
  const rolled = rolledInto(run, items);
  if (!held.length && !rolled.length) return run.summary;
  const s = { ...(run.summary || {}), byPub: { ...(run.summary?.byPub || {}) }, late: [] };
  for (const x of held) {
    const n = x.lines.filter((l) => l.route === run.route).reduce((t, l) => t + l.qty, 0);
    if (!n) continue;
    s.byPub[x.pub] = Math.max(0, (s.byPub[x.pub] || 0) - n); if (!s.byPub[x.pub]) delete s.byPub[x.pub];
    s.copies = Math.max(0, (s.copies || 0) - n);
    if (s.lines != null) s.lines = Math.max(0, s.lines - x.lines.filter((l) => l.route === run.route && l.only).length);   // tiles that had only the magazine aren't shown
    s.late.push({ pub: x.pub, qty: -n, mode: x.mode });
  }
  for (const x of rolled) {
    const n = x.lines.filter((l) => l.route === run.route).reduce((t, l) => t + l.qty, 0);
    if (!n) continue;
    s.byPub[x.pub] = (s.byPub[x.pub] || 0) + n;
    s.copies = (s.copies || 0) + n;
    s.late.push({ pub: x.pub, qty: n, mode: 'rolled', from: x.from_date });
  }
  return s;
}

/** Plain words for one late item, for the list of what's been moved. */
export function describeLate(x) {
  const copies = x.lines.reduce((t, l) => t + l.qty, 0);
  const from = x.routes.map(runName).join(', ');
  return `${x.pub}${x.reason && LATE_REASONS[x.reason] ? ` (${LATE_REASONS[x.reason].toLowerCase()})` : ''}: ${copies} cop${copies === 1 ? 'y' : 'ies'} to ${new Set(x.lines.map((l) => l.address_key)).size} addresses from ${from}, ${x.mode === 'next_day' ? `rolled to ${shortDay(x.to_date)}` : `on ${x.special_route ? specialName(x.special_route) : 'a Special run'} today${x.hand_to ? ` for ${x.hand_to}` : ''}`}`;
}
