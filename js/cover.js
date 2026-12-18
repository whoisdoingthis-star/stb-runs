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

/**
 * Step 2 (decision 0100): everything the Cover a run form needs, in one place, so the screen only draws it.
 * form = { cover_date, route, original_driver, whole (true = whole run), keys (line_keys picked, for a part run), note };
 * runLines = the lines of the run for that route and day (empty if there is no sheet); kmRow = that run's run_km row.
 * Returns { problems, figures, lineKeys, row }: nothing may be saved while problems has anything in it. Load mode is
 * always 'own' here: combining into another run waits for Stan's sequencing.
 */
export function coverDraft(form = {}, runLines = [], kmRow = null) {
  const whole = form.whole !== false;
  const picked = whole ? null : [...(form.keys || [])];
  const figures = coverFigures(runLines, picked, kmRow);
  const problems = coverProblems({ ...form, load_mode: 'own' });
  if (String(form.route ?? '').trim() && !runLines.length) problems.push('Stan has no sheet for that run on that day.');
  if (!whole && runLines.length && !figures.stops) problems.push('Pick the stops that were covered.');
  const keys = new Set(picked || runLines.map((l) => l.line_key));
  const lineKeys = runLines.filter((l) => keys.has(l.line_key)).map((l) => l.line_key);
  const row = { cover_date: form.cover_date, route: String(form.route ?? '').trim(), original_driver: String(form.original_driver ?? '').trim(), load_mode: 'own',
    part_run: figures.part_run, papers: figures.papers, stops: figures.stops, km: figures.km, note: String(form.note ?? '').trim() || null };
  return { problems, figures, lineKeys, row };
}

/** What the board shows before saving, in plain words: "12 papers · 9 stops · about 4.5 km". */
export function coverSummaryText(f) {
  const n = (x, one, many) => `${x} ${x === 1 ? one : many}`;
  return [n(f.papers, 'paper', 'papers'), n(f.stops, 'stop', 'stops'), f.km == null ? 'km not known yet' : `about ${f.km} km`].join(' · ');
}

/** Names used before as original drivers, most used first: the pick-list on the board. */
export function driverPickList(covers = []) {
  const n = new Map();
  for (const c of covers) { const k = String(c.original_driver ?? '').trim(); if (k) n.set(k, (n.get(k) || 0) + 1); }
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k]) => k);
}
