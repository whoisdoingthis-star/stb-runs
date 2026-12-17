// Forgiving search (decision 0108): one helper behind the run search, dispatch filters and "Find the address".
import assert from 'node:assert/strict';
import { matches, makeMatcher, searchBy } from '../js/match.js';

const yes = (t, q) => assert.ok(matches(t, q), `"${q}" should find "${t}"`);
const no = (t, q) => assert.ok(!matches(t, q), `"${q}" should not find "${t}"`);

// word order, case, punctuation, spacing
yes('27 Luplau Crescent', 'luplau 27');
yes('27 Luplau Crescent', 'CRESCENT 27');
yes('2/2A Kerry Place', '2 2a kerry');
yes('2/2A Kerry Place', '2/2a, KERRY!');
yes('15  Bruce McLaren Road', 'mc laren');
yes('anything', '');
no('27 Luplau Crescent', '28 luplau');
// substrings as before
yes('27 Luplau Crescent', 'lupl');
// short forms, both ways
yes('5 Smith Road', 'smith rd'); yes('5 Smith Rd', 'smith road');
yes('5 Smith Street', 'smith st'); yes('5 Smith St', 'smith street');
yes('5 Smith Avenue', 'smith ave'); yes('5 Smith Ave', 'smith avenue');
yes('5 Smith Place', 'smith pl'); yes('5 Smith Pl', 'smith place');
yes('5 Smith Crescent', 'smith cres'); yes('5 Smith Cres', 'smith crescent');
yes('5 Smith Drive', 'smith dr'); yes('5 Smith Dr', 'smith drive');
no('5 Smith Road', 'smith st');
// one wrong letter in a word of five or more: swapped, missing, extra, neighbours exchanged
yes('27 Luplau Crescent', 'luplou');
yes('27 Luplau Crescent', 'luplu');
yes('27 Luplau Crescent', 'luplaau');
yes('27 Luplau Crescent', 'lupalu');
yes('4 Kerry Place', 'kerri');
no('27 Luplau Crescent', 'luplxx');
// never in a short word
no('4 Kerr Place', 'kerz');
no('9 Pine Road', 'pone');
no('9 Pine Road', 'pime');
no('12 Rimu Street', 'rima');
// the list's own order is kept; ranking puts typed matches before typo matches
const lines = ['3 Luplou Close', '27 Luplau Crescent', '1 Luplau Place'];
assert.deepEqual(searchBy(lines, 'luplau', (x) => x), lines);
assert.deepEqual(searchBy(lines, 'luplau', (x) => x, { rank: true }), ['27 Luplau Crescent', '1 Luplau Place', '3 Luplou Close']);
assert.equal(makeMatcher('luplau')('27 Luplau Crescent'), 1);
assert.equal(makeMatcher('luplou')('27 Luplau Crescent'), 2);
// quick: a few hundred lines, many searches
const big = Array.from({ length: 600 }, (_, i) => `${i} Some Street Name ${i % 7} note about the stop`);
const t0 = Date.now(); for (let i = 0; i < 50; i++) searchBy(big, 'strete nam', (x) => x);
assert.ok(Date.now() - t0 < 1500);
console.log('match tests passed');
