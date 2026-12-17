// Forgiving search (decision 0108, UX tip: forgiving search), one helper for every search box in the app.
// Words in any order; case, punctuation and spacing ignored; rd/road, st/street, ave/avenue, pl/place, cres/crescent
// and dr/drive count as the same word; one wrong letter (swapped, missing or extra) is allowed in words of five
// letters or more, never in shorter ones. Pure: no page, no clock.

const SHORT = { rd: 'road', st: 'street', ave: 'avenue', pl: 'place', cres: 'crescent', dr: 'drive' };

const words = (s) => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);

// True when a and b differ by exactly one letter: swapped for another, missing, extra, or two neighbours exchanged.
function oneOff(a, b) {
  if (a === b) return false;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0;
  while (i < la && i < lb && a[i] === b[i]) i++;
  if (la === lb) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true;
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  return la > lb ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i);
}

// makeMatcher('27 luplou cres') returns test(text): 0 = no match, 1 = every word found as typed (or as its short form),
// 2 = found only with a typo forgiven. Build it once per search, then test each line.
export function makeMatcher(query) {
  const qw = words(query);
  const squashedQ = qw.join('');
  return (text) => {
    if (!qw.length) return 1;
    const tw = words(text);
    const canon = tw.map((w) => SHORT[w] || w);
    const hay = ` ${tw.join(' ')} ${canon.join(' ')} `;
    let fuzzy = false;
    for (const w of qw) {
      const variants = SHORT[w] ? [w, SHORT[w]] : [w];
      if (variants.some((v) => hay.includes(v))) continue;
      if (w.length >= 5 && tw.some((t, i) => (t.length >= 5 && oneOff(w, t)) || (canon[i].length >= 5 && oneOff(w, canon[i])))) { fuzzy = true; continue; }
      return squashedQ.length > 2 && tw.join('').includes(squashedQ) ? 1 : 0; // "mc laren" for "McLaren"
    }
    return fuzzy ? 2 : 1;
  };
}

export const matches = (text, query) => makeMatcher(query)(text) > 0;

// Items that match, in their own order, or (rank: true) typed matches first, then typo matches.
export function searchBy(items, query, textOf, { rank = false } = {}) {
  const test = makeMatcher(query);
  const hits = [];
  for (const it of items) { const m = test(textOf(it)); if (m) hits.push([m, it]); }
  if (rank) hits.sort((a, b) => a[0] - b[0]); // stable: ties keep the list's order
  return hits.map((x) => x[1]);
}
