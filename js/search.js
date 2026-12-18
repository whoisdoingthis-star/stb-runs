// One forgiving search for every box that finds an address or a note (UIUX-39 tip A5, decision 0108).
// Pure functions, no page or database: test/search.mjs.
//
//   makeMatcher('27 luplow rd')  -> (text) => 2 exact hit | 1 near hit | 0 no match
//   searchMatch(query, text)     -> true when it hits at all
//   rankHits(list, query, textOf) -> the hits, exact ones first, otherwise in list order
//
// Rules: case, punctuation and spacing are ignored; words may come in any order; rd/road, st/street, ave/avenue,
// pl/place, cres/crescent, dr/drive are one word; a word of five letters or more may be one letter wrong, missing or
// extra, or have two neighbouring letters swapped. Letters with macrons (ā ē ī ō ū) stay inside their word, so Māngere
// is one word, not "m" and "ngere". A plain substring hit always matches and always counts as exact.

const SAME = { rd: 'road', st: 'street', ave: 'avenue', pl: 'place', cres: 'crescent', dr: 'drive' };
const canon = (w) => SAME[w] || w;
// \p{L} keeps letters with macrons (and any other accented letter) whole; NFC so a typed ā and a pasted a + macron agree.
const words = (s) => String(s ?? '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
const LETTERS = /^\p{L}+$/u;

// True when a and b differ by at most one letter (wrong, extra or missing) or by two neighbouring letters swapped
// (ludolw for ludlow). Cheap: one pass, no table.
function oneOff(a, b) {
  const d = a.length - b.length;
  if (d > 1 || d < -1) return false;
  let i = 0; const n = Math.min(a.length, b.length);
  while (i < n && a[i] === b[i]) i++;
  if (i === n) return true;                                  // equal, or one is the other plus a letter at the end
  if (d === 0) return a.slice(i + 1) === b.slice(i + 1)     // one wrong letter
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));   // two neighbours swapped
  return d > 0 ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i);   // one extra or missing letter
}

export function makeMatcher(query) {
  const qs = words(query);
  if (!qs.length) return () => 2;
  const qc = qs.map(canon);
  const glued = qs.join('');
  return (text) => {
    const hw = words(text);
    if (!hw.length) return 0;
    const raw = hw.join(' '), cn = hw.map(canon).join(' '), packed = hw.join('');
    let near = false;
    for (let i = 0; i < qs.length; i++) {
      if (raw.includes(qs[i]) || cn.includes(qc[i])) continue;
      const q = qc[i];
      if (q.length >= 5 && LETTERS.test(q) && hw.some((t) => t.length >= 5 && LETTERS.test(t) && oneOff(q, canon(t)))) { near = true; continue; }
      return packed.includes(glued) ? 2 : 0;                 // "27luplau" or "mainst": spacing ignored
    }
    return near ? 1 : 2;
  };
}

export const searchMatch = (query, text) => makeMatcher(query)(text) > 0;

export function rankHits(list, query, textOf) {
  const m = makeMatcher(query), exact = [], near = [];
  for (const x of list) { const s = m(textOf(x)); if (s === 2) exact.push(x); else if (s === 1) near.push(x); }
  return exact.concat(near);
}
