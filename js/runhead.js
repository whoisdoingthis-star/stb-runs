// The run screen's header folds to one slim line (decision 0096): what the line says, what must never be hidden in it,
// and when it folds itself back. Pure functions, so the rules are tested (test/runhead.mjs); js/app.js only wires them up.

export const FOLD_AFTER_MS = 8000;      // folds back after this long with no touch
export const FOLD_SCROLL_PX = 30;       // ...or when the page has scrolled this far since it opened
export const POOR_GPS_M = 100;          // a fix worse than this is "poor"

/**
 * The slim line. Anything the driver must act on is listed in `alerts` and always shown, folded or not.
 *   name      "Run 3" (or "Run 3 + 4")
 *   done, total   stops
 *   gps       { state: 'off'|'waiting'|'ok'|'denied'|'unsupported'|'error', acc }
 *   unsent    ticks not yet sent (live mode only)
 *   order     'My order' | 'Our order' | 'Sheet order' | null (null: this run has no re-sequenced order)
 *   locked    a driver who can't tick yet (not on duty, no odometer, location off)
 *   checks    how many suggestions Stan has waiting
 * Returns { parts: [{ text, alert? }], checks, alert } where `alert` is true if anything needs the driver.
 */
export function slimLine({ name, done = 0, total = 0, gps = {}, unsent = 0, order = null, locked = false, checks = 0 } = {}) {
  const parts = [{ text: name || 'Run' }, { text: `${done}/${total}` }];
  const g = gps.state;
  if (g === 'ok') parts.push(gps.acc > POOR_GPS_M ? { text: `GPS poor ±${Math.round(gps.acc)} m`, alert: true } : { text: 'GPS ok' });
  else if (g === 'waiting') parts.push({ text: 'GPS…' });
  else if (g === 'denied') parts.push({ text: 'GPS off', alert: true });
  else if (g === 'unsupported') parts.push({ text: 'No GPS', alert: true });
  else if (g === 'error') parts.push({ text: 'GPS lost', alert: true });
  if (unsent > 0) parts.push({ text: `${unsent} to send`, alert: true });
  if (locked) parts.push({ text: 'Go on duty first', alert: true });
  if (order) parts.push({ text: order });
  return { parts, checks: Math.max(0, checks | 0), alert: parts.some((p) => p.alert) };
}

/** Folded text, as a driver would read it: "Run 3 · 12/69 · GPS ok · My order". */
export const slimText = (s) => s.parts.map((p) => p.text).join(' · ');

/** Has the page scrolled far enough since the header opened that it should fold? */
export const scrolledAway = (nowY, openY) => Math.abs((nowY || 0) - (openY || 0)) > FOLD_SCROLL_PX;
