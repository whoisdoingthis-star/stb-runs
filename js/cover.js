// Cover runs, step 1 (decision 0100): the numbers for a cover. Pure; no screens yet.
// A cover is someone other than the usual driver delivering a run, or some of its stops, on a day.

/** Papers on the covered lines: the sum of qty. */
export function coverPapers(lines = []) { return lines.reduce((n, l) => n + (Number(l.qty) || 0), 0); }

/** Stops on the covered lines: one per line (one tile per address). */
export const coverStops = (lines = []) => lines.length;

/**
 * Kilometres of the cover stretch, from the run's row in run_km ({ road_km, line_km }): road km, or line km if the map
 * didn't answer. A whole run takes the run's figure; part of a run takes its share by stops (the km table has no figure
 * per stretch). Returns null when there is no figure to go on.
 */
export function coverKm(kmRow, coveredStops, runStops) {
  if (!kmRow) return null;
  const whole = kmRow.road_km ?? kmRow.line_km;
  if (whole == null || !Number.isFinite(Number(whole))) return null;
  const share = !runStops || coveredStops >= runStops ? 1 : Math.max(0, coveredStops) / runStops;
  return Math.round(Number(whole) * share * 100) / 100;
}

/**
 * The cover's numbers for the stops chosen. runLines = every line on the run; chosenKeys = line_keys picked (null =
 * the whole run). Returns { part_run, papers, stops, km } ready for cover_runs.
 */
export function coverFigures(runLines = [], chosenKeys = null, kmRow = null) {
  const all = new Set(runLines.map((l) => l.line_key));
  const keys = chosenKeys ? new Set([...chosenKeys].filter((k) => all.has(k))) : all;
  const chosen = runLines.filter((l) => keys.has(l.line_key));
  return { part_run: chosen.length < runLines.length, papers: coverPapers(chosen), stops: chosen.length, km: coverKm(kmRow, chosen.length, runLines.length) };
}

/** What a cover needs before it is saved: the date, the run, and the original driver typed on the board (decision 0100). */
export function coverProblems(c = {}) {
  const out = [];
  if (!c.cover_date) out.push('Which day was it?');
  if (!String(c.route ?? '').trim()) out.push('Which run was covered?');
  if (!String(c.original_driver ?? '').trim()) out.push('Whose run was it?');
  if (c.load_mode && !['own', 'merge'].includes(c.load_mode)) out.push('Unknown way of loading the cover.');
  return out;
}

/** Names used before as original drivers, most used first: the pick-list on the board. */
export function driverPickList(covers = []) {
  const n = new Map();
  for (const c of covers) { const k = String(c.original_driver ?? '').trim(); if (k) n.set(k, (n.get(k) || 0) + 1); }
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k]) => k);
}
