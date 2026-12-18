// Forgiving search (UIUX-39 tip A5): one matcher for every search box.
import assert from 'node:assert/strict';
import { makeMatcher, searchMatch, rankHits } from '../js/search.js';

const hit = (q, text) => searchMatch(q, text);

// Plain substring still matches, case and punctuation ignored
assert(hit('ludlow', '27 Ludlow Road'));
assert(hit('LUD', '27 ludlow road'));
assert(hit('27 lud', '27 Ludlow Road'));
assert(hit('o\u2019neil', "12 O'Neil Street"));        // punctuation on either side
assert(hit('', 'anything'), 'an empty box shows everything');
assert(!hit('zebra', '27 Ludlow Road'));

// Words in any order
assert(hit('road ludlow 27', '27 Ludlow Road'));
assert(!hit('road ludlow 28', '27 Ludlow Road'));

// Spacing ignored
assert(hit('27ludlow', '27 Ludlow Road'));
assert(hit('mainst', '3 Main Street'));

// Same-word pairs, both ways
for (const [a, b] of [['rd', 'road'], ['st', 'street'], ['ave', 'avenue'], ['pl', 'place'], ['cres', 'crescent'], ['dr', 'drive']]) {
  assert(hit(a, `Foo ${b}`), `${a} finds ${b}`);
  assert(hit(b, `Foo ${a}`), `${b} finds ${a}`);
}
assert(hit('luplau cres', '27 Luplau Crescent'));
assert(hit('luplau crescent', '27 Luplau Cres'));
assert(!hit('luplau rd', '27 Luplau Crescent'));

// One wrong, missing or extra letter in words of five letters or more
assert(hit('luplow', '27 Ludlow Road'), 'Luplow finds Ludlow');
assert(hit('ludlw', '27 Ludlow Road'), 'missing letter');
assert(hit('ludloww', '27 Ludlow Road'), 'extra letter');
assert(hit('27 luplow rd', '27 Ludlow Road'));
assert(!hit('lxplow', '27 Ludlow Road'), 'two wrong letters do not match');
assert(!hit('lxdlxw', '27 Ludlow Road'));

// Two neighbouring letters swapped (brought across from D7ECA8, Alf ruling 5c625569)
assert(hit('lupalu', '27 Luplau Crescent'), 'swapped neighbours');
assert(hit('ludolw', '27 Ludlow Road'));
assert(!hit('ulplua', '27 Luplau Crescent'), 'two swaps do not match');

// Letters with macrons stay inside their word (D7ECA8, ruling 5c625569)
assert(hit('māngere', '14 Māngere Road'));
assert(hit('mangere', '14 Māngere Road'), 'a plain a is one letter off a macron a');
assert(!hit('māngere', '5 Ngere Lane, Mt Eden'), 'the word is not split into "m" and "ngere" at the macron');
assert(hit('ma\u0304ngere', '14 Māngere Road'), 'a + combining macron is the same as ā');
assert(hit('tāmaki', '3 Tamaki Drive'), 'macron typed, none stored');

// The What's new card's example: a street on a real run
assert(hit('luplou', '27 Luplau Crescent'), 'Luplou finds Luplau');

// No false matches on short words (under five letters never slip)
assert(!hit('lane', '27 Lone Road'));
assert(!hit('rimu', '27 Rima Road'));
assert(!hit('main', '27 Mail Road'));
assert(!hit('12', '13 Ludlow Road'));
assert(!hit('27', '28 Ludlow Road'));
// ...and a long word does not slip against a short one
assert(!hit('plain', '3 Plan Street'));

// Exact before near
const m = makeMatcher('ludlow');
assert.equal(m('Ludlow Road'), 2);
assert.equal(m('Ludlaw Road'), 1);
assert.equal(m('Smith Road'), 0);
const list = [{ t: 'Ludlaw Road' }, { t: 'Ludlow Road' }, { t: 'Smith Road' }, { t: 'Ludlow Close' }];
assert.deepEqual(rankHits(list, 'ludlow', (x) => x.t).map((x) => x.t), ['Ludlow Road', 'Ludlow Close', 'Ludlaw Road']);
assert.deepEqual(rankHits(list, '', (x) => x.t).length, 4);

// Fast on a full run sheet: 20,000 lines in well under a second
const big = Array.from({ length: 20000 }, (_, i) => `${i} Ludlow Road standing order note`);
const t0 = Date.now(); rankHits(big, 'luplow rd', (x) => x); assert(Date.now() - t0 < 1500, 'search is fast');

console.log('search: ok');
