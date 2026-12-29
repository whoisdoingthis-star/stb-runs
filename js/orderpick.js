// Using another driver's saved order for a run (Mike, 30 Dec 2026).
// Picking changes only what this phone shows: the other person's order and my own both stay as they are.
//
// What is remembered on the phone, per person signed in:
//   runs: { [run id]: { id, by, keys, at } }   the order picked for that run, as it was when picked, so tiles
//                                              don't jump mid-run if its owner moves something
//   keep: { [route]: id }                      "until I change it": that person's latest order, for each new run
//   id = the other person's user id, or USUAL for the usual order.

export const USUAL = 'usual';
export const PLAN = 'plan';   // the one order two drivers share a run on, from the day plan (decision 0114)
const KEEP_RUNS = 30;

export const emptyPicks = () => ({ runs: {}, keep: {} });

/** The name to show for a saved order: "Stan (proposed, loaded by …)" is just "Stan". */
export const ownerName = (o) => String(o?.by || '').replace(/\s*\(.*$/, '').trim() || 'Someone';
/** "Lisa’s order", or "Usual order". */
export const pickLabel = (o) => (o?.id === PLAN ? 'Shared order' : o?.id === USUAL ? 'Usual order' : `${ownerName(o)}’s order`);
/** The same, in the middle of a sentence. */
export const pickWords = (o) => (o?.id === PLAN ? 'the shared order' : o?.id === USUAL ? 'the usual order' : pickLabel(o));

/** Pick `order` for one run. `keep`: also for this route from now on; otherwise the next run is back to my own. */
export function setPick(saved, run, order, keep = false) {
  const runs = { ...saved.runs }; delete runs[run.id];
  runs[run.id] = { id: order.id, by: order.by, keys: order.keys, at: order.at };
  const kept = { ...saved.keep }; delete kept[run.route];
  if (keep) kept[run.route] = order.id;
  return { runs: Object.fromEntries(Object.entries(runs).slice(-KEEP_RUNS)), keep: kept };
}

/** The day plan's shared order for one run, read from the bottom for whoever starts there. Leaves any kept choice for the route alone. */
export function setShared(saved, run, order, fromBottom) {
  const next = setPick({ ...saved, keep: {} }, run, { id: PLAN, by: order?.by, keys: order?.keys || null });
  next.runs[run.id].flip = !!fromBottom;
  return { runs: next.runs, keep: saved.keep };
}

/** Back to my own (or the sheet's) order for one run, and stop keeping anyone else's for its route. */
export function clearPick(saved, run) {
  const runs = { ...saved.runs }; delete runs[run.id];
  const keep = { ...saved.keep }; delete keep[run.route];
  return { runs, keep };
}

/** Runs whose route is on "until I change it" and that haven't had their order set yet. */
export const waitingForKept = (saved, runs) => runs.filter((r) => !saved.runs[r.id] && saved.keep[r.route]);

/** Fill those in from `others` ({ route: [order] }). Returns { saved, missing: [run] } (missing = that order has gone). */
export function fillKept(saved, runs, others) {
  let out = saved; const missing = [];
  for (const r of waitingForKept(saved, runs)) {
    const o = (others[r.route] || []).find((x) => x.id === saved.keep[r.route]);
    if (o) out = setPick(out, r, o, true); else missing.push(r);
  }
  return { saved: out, missing };
}
