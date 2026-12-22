// The evening fetch's rules, kept apart from the fetching so test/fetch.mjs can check them (decision 0112).

export const WINDOW = { from: 20 * 60 + 27, to: 22 * 60 };   // NZ minutes past midnight GitHub's own schedule acts in: 20:27 to 22:00
export const inWindow = (h, m) => h * 60 + m >= WINDOW.from && h * 60 + m < WINDOW.to;

/** Parser problems that mean a delivery list page wasn't read, so a total that's out can't be blamed on the report. */
const UNREAD_PAGE = /column headings not found|delivery list without a route|not a key report or delivery list/;

/** Could every line of this run be read, so that the only possible fault is totals that don't match? */
export function readable(r, problems = []) {
  return r.lines.length > 0 && r.unparsed.length === 0 && !problems.some((p) => UNREAD_PAGE.test(p))
    && !r.checks.some((c) => !c.ok && c.label === 'Total draw line found');
}

/**
 * Sort a parsed report's runs for delivery date `iso`. Throws (retry: true) for the wrong day or a missing run: nothing loads.
 *   good     totals match: load
 *   mismatch everything read, totals don't match: load, and say so
 *   unread   can't be read: don't load, try again
 */
export function sortRuns(parsed, routes, iso) {
  const have = new Set(parsed.routes.map((r) => r.route));
  const missing = routes.filter((rt) => !have.has(rt));
  const wrong = parsed.routes.find((r) => r.deliveryDate !== iso);
  if (wrong) throw Object.assign(new Error(`Sheet is for ${wrong.deliveryDate}, not ${iso} yet`), { retry: true });
  if (missing.length) throw Object.assign(new Error(`No delivery list for ${missing.join(', ')}`), { retry: true });
  const out = { good: [], mismatch: [], unread: [] };
  for (const r of parsed.routes) out[r.ok ? 'good' : readable(r, parsed.problems) ? 'mismatch' : 'unread'].push(r);
  return out;
}

/** "HOWICK13 (NZH: key report draw: report 40, sheet 39)", for fetch_attempts and the job log. */
export const describe = (runs) => runs.map((r) => {
  const failed = r.checks.filter((c) => !c.ok).map((c) => `${c.label}: report ${c.expected ?? 'none'}, sheet ${c.got}`);
  if (r.unparsed.length) failed.push(`${r.unparsed.length} line(s) couldn't be read`);
  return `${r.route} (${failed.join('; ') || "a page of the sheet couldn't be read"})`;
}).join(', ');
