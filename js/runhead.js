// The run screen's header folds to one slim line (decision 0098): what the line says, what must never be hidden in it,
// and when it folds itself back. Pure functions, so the rules are tested (test/runhead.mjs); js/app.js only wires them up.

export const FOLD_AFTER_MS = 8000;      // folds back after this long with no touch (Alf for Mike, 15 Dec 2026: "a few seconds" = 8)
export const FOLD_SCROLL_PX = 30;       // ...or when the page has scrolled this far since it opened
export const POOR_GPS_M = 100;          // a fix worse than this is "poor". The app had no accuracy threshold of its own; this is the one place it is set.

// Who gets the slim header (decision 0098). Mike only, for now, so he sees it on his own phone first; he turns it on for the others after his look.
// Kept in code, not the database. A person can override it on their own phone in Settings ("Slim header": On / Off).
export const SLIM_HEADER_FOR = ['mike'];
const KEY = 'stb-slim-header';
/** name: the signed-in person's name. stored: what this phone has saved ('on' | 'off' | null). */
export const slimHeaderOn = (name, stored) => stored === 'on' ? true : stored === 'off' ? false : SLIM_HEADER_FOR.includes(String(name || '').trim().split(/\s+/)[0].toLowerCase());
export const slimHeaderPref = (name) => { let v = null; try { v = localStorage.getItem(KEY); } catch { /* private mode */ } return slimHeaderOn(name, v); };
export const setSlimHeader = (on) => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private mode */ } };

/**
 * The slim line. Anything the driver must act on is listed in `alerts` and always shown, folded or not.
 *   name      "Run 3" (or "Run 3 + 4")
 *   done, total   stops
 *   gps       { state: 'off'|'waiting'|'ok'|'denied'|'unsupported'|'error', acc }
 *   unsent    ticks not yet sent (live mode only)
 *   order     'My order' | 'Our order' | 'Sheet order' | null (null: this run has no re-sequenced order)
 *   locked    something the driver must do before ticking: { text } (off duty, odometer, location prompt), or false
 *   mustCheck Stan's address-check cards for the current or next stop: [address text]. They need an answer, so they show in orange.
 *   checks    how many suggestions Stan has waiting in all (the badge; those that must be acted on are not hidden behind it)
 * Returns { parts: [{ text, alert? }], checks, alert } where `alert` is true if anything needs the driver.
 */
export function slimLine({ name, done = 0, total = 0, gps = {}, unsent = 0, order = null, locked = false, mustCheck = [], checks = 0 } = {}) {
  const parts = [{ text: name || 'Run' }, { text: `${done}/${total}` }];
  const g = gps.state;
  if (g === 'ok') parts.push(gps.acc > POOR_GPS_M ? { text: `GPS poor ±${Math.round(gps.acc)} m`, alert: true } : { text: 'GPS ok' });
  else if (g === 'waiting') parts.push({ text: 'GPS…' });
  else if (g === 'denied') parts.push({ text: 'GPS off', alert: true });
  else if (g === 'unsupported') parts.push({ text: 'No GPS', alert: true });
  else if (g === 'error') parts.push({ text: 'GPS lost', alert: true });
  if (unsent > 0) parts.push({ text: `${unsent} to send`, alert: true });
  if (locked) parts.push({ text: (typeof locked === 'object' && locked.text) || 'Go on duty first', alert: true });
  if (mustCheck.length) parts.push({ text: `Stan: check ${mustCheck[0]}${mustCheck.length > 1 ? ` +${mustCheck.length - 1}` : ''}`, alert: true });
  if (order) parts.push({ text: order });
  // The badge counts the suggestions that are not already shown above, so nothing is counted twice.
  return { parts, checks: Math.max(0, (checks | 0) - mustCheck.length), alert: parts.some((p) => p.alert) };
}

/** Folded text, as a driver would read it: "Run 3 · 12/69 · GPS ok · My order". */
export const slimText = (s) => s.parts.map((p) => p.text).join(' · ');

/** Has the page scrolled far enough since the header opened that it should fold? */
export const scrolledAway = (nowY, openY) => Math.abs((nowY || 0) - (openY || 0)) > FOLD_SCROLL_PX;
