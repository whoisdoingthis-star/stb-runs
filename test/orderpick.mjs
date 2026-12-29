// Using another driver's saved order for a run (decision 0113).
import assert from 'node:assert/strict';
import { emptyPicks, setPick, clearPick, fillKept, waitingForKept, pickLabel, USUAL, setShared } from '../js/orderpick.js';
const t = (name, fn) => { fn(); console.log('✓', name); };
const run = (id) => ({ id, route: 'HOWICK06' });
const lisa = { id: 'u-lisa', by: 'Lisa', keys: ['b', 'a'], at: '2026-12-29' };
const zaph = { id: 'u-zaph', by: 'Zaph', keys: ['a', 'b'], at: '2026-12-29' };

t('a pick is for that run only, unless kept', () => {
  const s = setPick(emptyPicks(), run('wed'), lisa);
  assert.deepEqual(s.runs.wed.keys, ['b', 'a']);
  assert.equal(waitingForKept(s, [run('thu')]).length, 0);
  assert.equal(fillKept(s, [run('thu')], { HOWICK06: [lisa] }).saved.runs.thu, undefined);
});
t('a kept pick uses that person’s latest order on the next run, and the run under way doesn’t move', () => {
  const s = setPick(emptyPicks(), run('wed'), lisa, true);
  const newer = { ...lisa, keys: ['a', 'b'] };
  const r = fillKept(s, [run('wed'), run('thu')], { HOWICK06: [newer] });
  assert.deepEqual(r.saved.runs.wed.keys, ['b', 'a']);
  assert.deepEqual(r.saved.runs.thu.keys, ['a', 'b']);
  assert.equal(r.missing.length, 0);
});
t('going back to my order stops keeping theirs', () => {
  const s = clearPick(setPick(emptyPicks(), run('wed'), lisa, true), run('wed'));
  assert.deepEqual(s, emptyPicks());
});
t('picking someone for one run ends an earlier kept pick', () => {
  const s = setPick(setPick(emptyPicks(), run('wed'), lisa, true), run('wed'), zaph);
  assert.equal(s.runs.wed.by, 'Zaph'); assert.deepEqual(s.keep, {});
});
t('a kept order that has gone is reported, not guessed', () => {
  const s = setPick(emptyPicks(), run('wed'), lisa, true);
  assert.deepEqual(fillKept(s, [run('thu')], { HOWICK06: [zaph] }).missing.map((r) => r.id), ['thu']);
});
t('labels', () => {
  assert.equal(pickLabel(lisa), 'Lisa’s order');
  assert.equal(pickLabel({ id: USUAL, by: 'Mike' }), 'Usual order');
  assert.equal(pickLabel({ id: 'x', by: 'Stan (proposed, loaded by Claude for Mike)' }), 'Stan’s order');
});
t('a run shared from the day plan leaves a kept choice alone, and remembers which end', () => {
  const s = setShared(setPick(emptyPicks(), run('wed'), lisa, true), run('thu'), { by: 'Mike', keys: ['a', 'b'] }, true);
  assert.equal(s.keep.HOWICK06, 'u-lisa'); assert.equal(s.runs.thu.flip, true); assert.equal(pickLabel(s.runs.thu), 'Shared order');
});
