// The run screen's slim header line (decision 0096). RB-... rules: what shows folded, and what is never hidden.
import assert from 'node:assert/strict';
import { slimLine, slimText, scrolledAway, FOLD_AFTER_MS } from '../js/runhead.js';

const base = { name: 'Run 3', done: 12, total: 69, gps: { state: 'ok', acc: 8 }, unsent: 0, order: 'My order' };

// Mike's example, word for word
assert.equal(slimText(slimLine(base)), 'Run 3 · 12/69 · GPS ok · My order');
assert.equal(slimLine(base).alert, false);

// Nothing the driver must act on is ever hidden in the slim line
const lost = slimLine({ ...base, gps: { state: 'error' } });
assert.equal(lost.alert, true); assert.match(slimText(lost), /GPS lost/);
assert.match(slimText(slimLine({ ...base, gps: { state: 'denied' } })), /GPS off/);
const poor = slimLine({ ...base, gps: { state: 'ok', acc: 250 } });
assert.equal(poor.alert, true); assert.match(slimText(poor), /GPS poor ±250 m/);
const unsent = slimLine({ ...base, unsent: 3 });
assert.equal(unsent.alert, true); assert.match(slimText(unsent), /3 to send/);
const locked = slimLine({ ...base, locked: true });
assert.equal(locked.alert, true); assert.match(slimText(locked), /Go on duty first/);
assert.equal(slimLine({ ...base, gps: { state: 'waiting' } }).alert, false);   // still looking: nothing to do yet

// No re-sequenced order: no order word. Stan's suggestions are a count, not text.
assert.equal(slimText(slimLine({ ...base, order: null })), 'Run 3 · 12/69 · GPS ok');
assert.equal(slimLine({ ...base, checks: 4 }).checks, 4);
assert.equal(slimLine({ ...base, checks: -1 }).checks, 0);

// Folding
assert.ok(FOLD_AFTER_MS >= 5000 && FOLD_AFTER_MS <= 15000);
assert.equal(scrolledAway(100, 100), false);
assert.equal(scrolledAway(110, 100), false);   // a nudge isn't a scroll
assert.equal(scrolledAway(300, 100), true);
assert.equal(scrolledAway(0, 300), true);
console.log('runhead: ok');
