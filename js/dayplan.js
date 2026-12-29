// Stan's day plan (decision 0040): who takes which runs, in what order, and when they need to start,
// worked out from how long each run has really taken and who is working.
// Pure: history and a crew list in, a plan out. Dispatch builds and sends it; the app shows each person theirs.
//
// A crew is one vehicle: a driver, with or without helpers. Helpers ride along, fold and bag on the way,
// and cover the passenger side, so a helped driver leaves the depot sooner (Mike, 19 Nov 2026).

import { metres } from './insights.js';

export const PREP_S_PER_PAPER = 16;  // a driver on their own folds and bags before leaving: about 30 min for Run 6's 112 papers (Mike, 19 Nov 2026)
export const LOAD_MIN = 5;           // loading the vehicle when a helper does the folding on the way
export const BUFFER_MIN = 10;        // aim to finish this long before the deadline
const KMH = 30;                      // for a hop between runs we have never timed
const NZ = 'Pacific/Auckland';
const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const shortRun = (r) => { const m = /(\d+)$/.exec(r || ''); return m ? `Run ${+m[1]}` : r || 'Run'; };
export const clockTime = (t) => new Intl.DateTimeFormat('en-NZ', { timeZone: NZ, hour: 'numeric', minute: '2-digit' }).format(new Date(t)).replace(/\s/g, ' ');

/**
 * What history says about each run. mornings: from insights.runMornings (each with route, date, ticks, durationMs,
 * drivers, bulk, first, last, list of ticks). Returns { routes: { ROUTE: { minutes, stops, mornings, bulk, byDriver, start, end } }, hops: { 'A>B': minutes } }
 */
export function runStats(mornings) {
  const routes = {}; const byRoute = new Map(); const byDay = new Map();
  for (const m of mornings) {
    if (!(m.ticks >= 5)) continue;
    if (!byRoute.has(m.route)) byRoute.set(m.route, []); byRoute.get(m.route).push(m);
    if (!byDay.has(m.date)) byDay.set(m.date, []); byDay.get(m.date).push(m);
  }
  const pt = (t) => (t && t.lat != null ? { lat: t.lat, lng: t.lng } : null);
  for (const [route, ms] of byRoute) {
    const who = new Map();
    for (const m of ms) { const counts = new Map(); for (const t of m.list) counts.set(t.user_name, (counts.get(t.user_name) || 0) + 1); const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]; if (top && top[1] > m.ticks / 2) { if (!who.has(top[0])) who.set(top[0], []); who.get(top[0]).push(m.durationMs / 60e3); } }
    const first = ms.map((m) => pt(m.list.find((t) => t.lat != null))).filter(Boolean); const last = ms.map((m) => pt([...m.list].reverse().find((t) => t.lat != null))).filter(Boolean);
    const mid = (ps) => (ps.length ? { lat: median(ps.map((p) => p.lat)), lng: median(ps.map((p) => p.lng)) } : null);
    routes[route] = { minutes: Math.round(median(ms.map((m) => m.durationMs / 60e3))), stops: Math.round(median(ms.map((m) => m.ticks))), mornings: ms.length, bulk: ms.filter((m) => m.bulk).length > ms.length / 2,
      byDriver: Object.fromEntries([...who.entries()].filter(([, v]) => v.length >= 3).map(([n, v]) => [n, { minutes: Math.round(median(v)), mornings: v.length }])), start: mid(first), end: mid(last) };
  }
  // hops we have actually driven: one run's last tick to the next run's first, same morning, under half an hour
  const gaps = new Map();
  for (const ms of byDay.values()) {
    const s = ms.filter((m) => !ms.some((o) => o !== m && o.first <= m.first && o.last >= m.last)).sort((a, b) => a.first - b.first);
    for (let i = 0; i < s.length - 1; i++) { const g = (s[i + 1].first - s[i].last) / 60e3; if (g > 0 && g < 30 && s[i].drivers.some((d) => s[i + 1].drivers.includes(d))) { const k = `${s[i].route}>${s[i + 1].route}`; if (!gaps.has(k)) gaps.set(k, []); gaps.get(k).push(g); } }
  }
  const hops = {}; for (const [k, v] of gaps) if (v.length >= 2) hops[k] = Math.round(median(v));
  // a run that is dropped off part-way through another (the village inside Run 10): it rides along, it doesn't add time
  for (const [route, ms] of byRoute) {
    const hosts = new Map();
    for (const m of ms) for (const o of byDay.get(m.date)) if (o !== m && o.first <= m.first && o.last >= m.last) hosts.set(o.route, (hosts.get(o.route) || 0) + 1);
    const top = [...hosts.entries()].sort((x, y) => y[1] - x[1])[0];
    if (top && top[1] >= 2 && top[1] * 2 > ms.length) routes[route].inside = top[0];
  }
  return { routes, hops };
}

/** Minutes to get from one run to the next (or from the depot when `from` is null): timed if we have it, else by distance. */
export function hopMinutes(stats, from, to, depot = null) {
  if (from && stats.hops[`${from}>${to}`] != null) return stats.hops[`${from}>${to}`];
  const a = from ? stats.routes[from]?.end : depot; const b = stats.routes[to]?.start;
  if (!a || !b) return from ? 5 : 3;
  return Math.max(1, Math.round((metres(a, b) * 1.3) / 1000 / KMH * 60) + (from ? 2 : 1));
}

const perms = (xs) => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])));

/** The best order for one crew's runs: least driving between them, starting from the depot; ties go to the usual order. */
export function bestOrder(routes, stats, depot, usual = []) {
  if (!routes.length) return { order: [], travel: 0 };
  const rank = (r) => { const i = usual.indexOf(r); return i < 0 ? 99 : i; };
  let best = null;
  for (const p of perms(routes)) {
    let travel = 0; p.forEach((r, i) => { travel += hopMinutes(stats, i ? p[i - 1] : null, r, depot); });
    const tie = p.reduce((s, r, i) => s + Math.abs(rank(r) - i), 0);
    if (!best || travel < best.travel || (travel === best.travel && tie < best.tie)) best = { order: p, travel, tie };
  }
  return { order: best.order, travel: best.travel };
}

/** Rough minutes between two points on the road, for hops nobody has timed. */
const roughMinutes = (a, b, from) => (!a || !b ? (from ? 5 : 3) : Math.max(1, Math.round((metres(a, b) * 1.3) / 1000 / KMH * 60) + (from ? 2 : 1)));

/** Whose order two drivers share a run on: the one asked for, else that of the driver who has done it most, else the usual order, else the sheet's (null). */
export function shareOrder(orders, pair, stats, route, by = null) {
  const list = orders || [];
  if (by === SHEET) return null;
  const asked = by && list.find((o) => (o.usual ? USUAL_ORDER : o.by) === by); if (asked) return asked;
  const n = (d) => stats.routes[route]?.byDriver?.[d]?.mornings || 0;
  const own = pair.map((d) => list.find((o) => !o.usual && o.by === d)).filter(Boolean).sort((x, y) => n(y.by) - n(x.by));
  return own[0] || list.find((o) => o.usual) || null;
}
export const USUAL_ORDER = 'usual'; export const SHEET = 'sheet';
/** "Lisa’s order", "the usual order" or "the sheet’s order". */
export const orderWords = (o) => (!o ? 'the sheet’s order' : o.usual ? 'the usual order' : `${o.by}’s order`);

/**
 * The plan. runs: [{ route, stops?, who?, orderBy?, lead?, noShare? }] for the day · crews: [{ driver, helpers: [] }] · deadline: ms · depot: { lat, lng } | null
 * usual: the usual order of routes · orders: { route: [{ by, usual?, keys }] } saved stop orders, for runs two drivers share.
 *   who: the drivers a run is fixed to (one, or two who share it); empty = Stan decides. noShare: a run with a fixed layout.
 * Two drivers on a run (decision 0114) both follow ONE stop order: one starts at the top, the other at the bottom, and they
 * meet part-way. Shared runs come last for both, so they are on it at the same time.
 * Returns { crews: [...], assumptions: [...], idle: [names], orders: { route: { by, usual, keys } } }, each crew with its runs in
 * order and the times working back from the deadline: depotAt, firstPaperAt, each run's startAt and finishAt, finishAt.
 */
export function buildPlan({ runs = [], crews = [], stats, deadline, depot = null, usual = [], orders = {} }) {
  const routes = runs.map((r) => r.route); const info = Object.fromEntries(runs.map((r) => [r.route, r]));
  const active = crews.filter((c) => c.driver);
  if (!active.length || !routes.length) return { crews: [], assumptions: [], unknown: [], idle: [], orders: {} };
  const unknown = routes.filter((r) => !stats.routes[r]);
  const fixed = (r) => [...new Set(info[r].who || [])].map((n) => active.findIndex((c) => c.driver === n)).filter((i) => i >= 0).slice(0, info[r].noShare ? 1 : 2);
  // runs dropped off inside another run go wherever their host goes, and add no time of their own (unless someone is put on them)
  const hostOf = (r) => { const x = stats.routes[r]?.inside; return x && routes.includes(x) && !fixed(r).length ? x : null; };
  const riders = routes.filter(hostOf); const main = routes.filter((r) => !hostOf(r));
  const minutesFor = (route, driver) => stats.routes[route]?.byDriver?.[driver]?.minutes ?? stats.routes[route]?.minutes ?? Math.round(((info[route]?.stops || 30) * 45) / 60);
  const stopsOf = (route) => info[route]?.stops || stats.routes[route]?.stops || 0;
  const n = active.length;
  // Who can do each run: one driver, or two sharing it when that was asked for or there are more drivers than runs.
  const singles = active.map((_, i) => [i]); const pairs = singles.flatMap(([i]) => singles.filter(([j]) => j > i).map(([j]) => [i, j]));
  const choices = main.map((r) => (fixed(r).length ? [fixed(r)] : [...singles, ...(n > main.length && !info[r].noShare ? pairs : [])]));

  /** Everything for one way of sharing the runs out, in minutes before the finish. */
  const lay = (pick) => {
    const shared = usualFirst(main.filter((r, i) => pick[i].length === 2), usual).map((route) => {
      const pair = pick[main.indexOf(route)].map((i) => active[i].driver);
      const order = shareOrder(orders[route], pair, stats, route, info[route].orderBy);
      const lead = pair.includes(info[route].lead) ? info[route].lead : pair.includes(order?.by) && !order.usual ? order.by : pair[0];
      const mins = 1 / pair.reduce((x, d) => x + 1 / Math.max(1, minutesFor(route, d)), 0);
      return { route, pair, order, lead, minutes: Math.max(1, Math.round(mins)), frac: Object.fromEntries(pair.map((d) => [d, mins / Math.max(1, minutesFor(route, d))])) };
    });
    const cs = active.map((c, i) => {
      const own = main.filter((r, k) => pick[k].length === 1 && pick[k][0] === i);
      const seq = [...bestOrder(own, stats, depot, usual).order.map((route) => ({ route, minutes: minutesFor(route, c.driver), frac: 1 })),
        ...shared.filter((x) => x.pair.includes(c.driver)).map((x) => ({ route: x.route, minutes: x.minutes, frac: x.frac[c.driver], share: x, end: x.lead === c.driver ? 'top' : 'bottom' }))];
      seq.forEach((x, k) => { const p = seq[k - 1];
        if (!p?.share && x.end !== 'bottom') { x.hop = hopMinutes(stats, p?.route || null, x.route, depot); return; }
        const at = (r) => stats.routes[r] || {}; const mid = (r) => { const { start: a, end: b } = at(r); return a && b ? { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 } : null; };
        x.hop = roughMinutes(p ? (p.share ? mid(p.route) : at(p.route).end) : depot, x.end === 'bottom' ? at(x.route).end : at(x.route).start, !!p); });
      // folding: their part of each run, and all of a run dropped off inside it (the one starting at the top takes that)
      const papers = seq.filter((x) => !stats.routes[x.route]?.bulk).reduce((t, x) => t + stopsOf(x.route) * x.frac, 0)
        + riders.filter((r) => !stats.routes[r]?.bulk && seq.some((x) => x.route === hostOf(r) && x.end !== 'bottom')).reduce((t, r) => t + stopsOf(r), 0);
      return { c, seq, t: 0, prep: !seq.length ? 0 : c.helpers?.length ? LOAD_MIN : Math.round((papers * PREP_S_PER_PAPER) / 60) };
    });
    const put = (k, x, t) => { x.finish = t; x.start = t + x.minutes; k.t = x.start + x.hop; };
    for (const s of [...shared].reverse()) { const ks = cs.filter((k) => s.pair.includes(k.c.driver)); const t = Math.max(...ks.map((k) => k.t)); for (const k of ks) put(k, k.seq.find((x) => x.share === s), t); }
    for (const k of cs) { for (const x of [...k.seq].reverse()) if (!x.share) put(k, x, k.t); k.travel = k.seq.reduce((a, x) => a + x.hop, 0); k.road = k.seq.reduce((a, x) => a + x.minutes, 0); k.shift = k.t + k.prep; }
    return { cs, shared, score: [cs.filter((k) => !k.seq.length).length, Math.max(...cs.map((k) => k.shift)), cs.reduce((a, k) => a + k.travel, 0), cs.reduce((a, k) => a + k.shift, 0)] };
  };
  // every way of sharing the runs out between the crews; keep the one that leaves nobody without a run and whose longest shift is shortest
  let best = null; const total = choices.reduce((a, c) => a * c.length, 1);
  for (let code = 0; code < total; code++) {
    let x = code; const pick = choices.map((c) => { const p = c[x % c.length]; x = Math.floor(x / c.length); return p; });
    const way = lay(pick); const d = best ? way.score.map((v, i) => v - best.score[i]).find((v) => v !== 0) : -1;
    if (d < 0) best = way;
  }
  const finish = deadline - BUFFER_MIN * 60e3; const ms = (m) => finish - m * 60e3;
  const out = best.cs.filter((k) => k.seq.length).map(({ c, seq, t, prep, road, travel, shift }) => {
    const list = seq.map((x) => ({ route: x.route, name: shortRun(x.route), startAt: ms(x.start), finishAt: ms(x.finish), minutes: x.minutes, hopMin: x.hop, stops: Math.round(stopsOf(x.route) * x.frac), own: !!stats.routes[x.route]?.byDriver?.[c.driver],
      ...(x.share ? { share: { with: x.share.pair.find((d) => d !== c.driver), end: x.end, order: orderWords(x.share.order) } } : {}) }));
    for (const r of riders) { const i = list.findIndex((x) => x.route === hostOf(r) && x.share?.end !== 'bottom'); if (i >= 0) list.splice(i + 1, 0, { route: r, name: shortRun(r), during: hostOf(r), duringName: shortRun(hostOf(r)), startAt: list[i].startAt, finishAt: list[i].finishAt, minutes: 0, hopMin: 0, stops: stopsOf(r), own: false }); }
    return { driver: c.driver, helpers: c.helpers || [], runs: list, prepMin: prep, roadMin: road, travelMin: travel, depotAt: ms(t + prep), leaveDepotAt: ms(t), firstPaperAt: list[0].startAt, finishAt: list[list.length - 1].finishAt, shiftMin: shift };
  });
  const idle = best.cs.filter((k) => !k.seq.length).map((k) => k.c.driver);
  const solo = out.filter((c) => !c.helpers.length);
  const assumptions = [
    `Aims to finish ${BUFFER_MIN} minutes before the deadline.`,
    'Run times are the middle of what each run has actually taken (the driver’s own mornings where there are three or more).',
    ...best.shared.map((s) => `${s.pair.join(' and ')} share ${shortRun(s.route)} on ${orderWords(s.order)}: ${s.lead} starts at the top, ${s.pair.find((d) => d !== s.lead)} at the bottom, and they meet part-way. The time is worked out from how long each takes to do the whole run on their own; two cars on one run hasn’t been measured yet.`),
    ...(solo.length ? [`${solo.map((c) => c.driver).join(' and ')} on their own: folding and bagging at the depot is taken as ${PREP_S_PER_PAPER} seconds a paper (Mike’s figure of about 30 minutes for Run 6), until there are enough labelled shifts to measure it.`] : []),
    ...(out.some((c) => c.helpers.length) ? [`With a helper folding on the way, ${LOAD_MIN} minutes is allowed at the depot to load. No time is taken off the run itself for the helper yet: that will be measured.`] : []),
    ...(riders.length ? [riders.map((r) => `${shortRun(r)} is dropped off part-way through ${shortRun(hostOf(r))}, as it usually is, so it adds no time of its own.`).join(' ')] : []),
    ...(unknown.length ? [`No history yet for ${unknown.map(shortRun).join(', ')}: guessed at 45 seconds a stop.`] : []),
    ...(idle.length ? [`There’s no run left for ${idle.join(' and ')}. Two drivers can share a run, not three.`] : []),
  ];
  return { crews: out, assumptions, unknown, idle, orders: Object.fromEntries(best.shared.map((s) => [s.route, s.order ? { by: s.order.by, usual: !!s.order.usual, keys: s.order.keys } : null])) };
}
const usualFirst = (rs, usual) => [...rs].sort((a, b) => (usual.indexOf(a) + 1 || 99) - (usual.indexOf(b) + 1 || 99));

/** "sharing with Lisa on Mike’s order: you start at the bottom" */
export const shareWords = (r, you = 'you') => (r.share ? `sharing with ${r.share.with} on ${r.share.order}: ${you} ${you === 'you' ? 'start' : 'starts'} at the ${r.share.end}` : '');

/** The plan in words, for the pop-up and for copying into a message. */
export function planText(plan, { date, deadline }) {
  const day = new Intl.DateTimeFormat('en-NZ', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
  return [`Plan for ${day} (deadline ${clockTime(deadline)})`, ...plan.crews.map((c) => `${c.driver}${c.helpers.length ? ` with ${c.helpers.join(' and ')}` : ' on their own'}: at the depot by ${clockTime(c.depotAt)}, first paper by ${clockTime(c.firstPaperAt)}. ${c.runs.map((r) => (r.during ? `${r.name} on the way through ${r.duringName}` : `${r.name} ${clockTime(r.startAt)}–${clockTime(r.finishAt)}${r.share ? ` (${shareWords(r, c.driver)})` : ''}`)).join(', ')}.`)].join('\n');
}

/** What one person needs to know from a saved plan: their crew, or null if they're not in it. */
export function myPart(saved, name) {
  const c = (saved?.crews || []).find((x) => x.driver === name || (x.helpers || []).includes(name));
  return c ? { ...c, role: c.driver === name ? 'driver' : 'helper' } : null;
}

/** How a run is going against its plan (decision 0049): where the plan says you'd be for the stops done so far.
 * Returns null when there is nothing to compare (no planned times, or nothing ticked yet). Within 3 minutes is "On plan". */
export const PACE_SAME_MIN = 3;
export function paceAgainstPlan(planRun, done, stops, now) {
  if (!planRun?.startAt || !planRun?.finishAt || !stops || !done) return null;
  const planned = planRun.startAt + (Math.min(done, stops) / stops) * (planRun.finishAt - planRun.startAt);
  const min = Math.round((now - planned) / 60000);
  if (Math.abs(min) <= PACE_SAME_MIN) return { min, late: false, text: 'On plan' };
  return { min, late: min > 0, text: `${Math.abs(min)} min ${min > 0 ? 'behind' : 'ahead'}` };
}
