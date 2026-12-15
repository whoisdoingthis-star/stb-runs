// The run screen's slim header line (decision 0098): what shows folded, what is never hidden, who has it.
import assert from 'node:assert/strict';
import { slimLine, slimText, scrolledAway, slimHeaderOn, FOLD_AFTER_MS, FOLD_SCROLL_PX, POOR_GPS_M, SLIM_HEADER_FOR } from '../js/runhead.js';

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
assert.equal(POOR_GPS_M, 100);
assert.equal(slimLine({ ...base, gps: { state: 'ok', acc: 100 } }).alert, false);   // exactly 100 m is not yet poor
const unsent = slimLine({ ...base, unsent: 3 });
assert.equal(unsent.alert, true); assert.match(slimText(unsent), /3 to send/);
const locked = slimLine({ ...base, locked: true });
assert.equal(locked.alert, true); assert.match(slimText(locked), /Go on duty first/);
assert.match(slimText(slimLine({ ...base, locked: { text: 'Odometer first' } })), /Odometer first/);
assert.equal(slimLine({ ...base, gps: { state: 'waiting' } }).alert, false);   // still looking: nothing to do yet

// An address check for the current or next stop shows in the line (lesson L-016); the others are only a count
const must = slimLine({ ...base, mustCheck: ['22 Marine Parade'], checks: 3 });
assert.equal(must.alert, true); assert.match(slimText(must), /Stan: check 22 Marine Parade/);
assert.equal(must.checks, 2);   // not counted twice
assert.match(slimText(slimLine({ ...base, mustCheck: ['A', 'B'], checks: 2 })), /Stan: check A \+1/);
assert.equal(slimLine({ ...base, mustCheck: ['A', 'B'], checks: 2 }).checks, 0);

// No re-sequenced order: no order word. Stan's other suggestions are a count, not text.
assert.equal(slimText(slimLine({ ...base, order: null })), 'Run 3 · 12/69 · GPS ok');
assert.equal(slimLine({ ...base, checks: 4 }).checks, 4);
assert.equal(slimLine({ ...base, checks: 4 }).alert, false);
assert.equal(slimLine({ ...base, checks: -1 }).checks, 0);

// Folding: 8 seconds, 30 px
assert.equal(FOLD_AFTER_MS, 8000);
assert.equal(FOLD_SCROLL_PX, 30);
assert.equal(scrolledAway(100, 100), false);
assert.equal(scrolledAway(120, 100), false);   // a nudge isn't a scroll
assert.equal(scrolledAway(300, 100), true);
assert.equal(scrolledAway(0, 300), true);

// Who has it: Mike only for now, and a phone's own choice wins either way
assert.deepEqual(SLIM_HEADER_FOR, ['mike']);
assert.equal(slimHeaderOn('Mike', null), true);
assert.equal(slimHeaderOn('mike smith', null), true);
assert.equal(slimHeaderOn('Lisa', null), false);
assert.equal(slimHeaderOn(undefined, null), false);
assert.equal(slimHeaderOn('Lisa', 'on'), true);
assert.equal(slimHeaderOn('Mike', 'off'), false);
console.log('runhead: ok');
