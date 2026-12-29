// The phone's storage filling up must never cost a tick (lesson L-025, decision 0115).
import assert from 'node:assert/strict';
const LIMIT = 4000; const box = new Map();
const used = () => [...box].reduce((n, [k, v]) => n + k.length + v.length, 0);
globalThis.localStorage = { get length() { return box.size; }, key: (i) => [...box.keys()][i], getItem: (k) => box.get(k) ?? null, removeItem: (k) => box.delete(k),
  setItem(k, v) { if (used() - (box.has(k) ? k.length + box.get(k).length : 0) + k.length + v.length > LIMIT) throw new Error('QuotaExceededError'); box.set(k, v); } };
const { LS, whenFull, clearOldRuns } = await import('../js/phonestore.js');
const t = (name, fn) => { fn(); console.log('✓', name); };
const fill = () => { box.clear(); for (let i = 1; i <= 9; i++) { LS.set(`stb.run.r${i}`, { run: { delivery_date: `2026-12-0${i}` }, x: 'y'.repeat(150) }); LS.set(`stb.events.r${i}`, 'z'.repeat(150)); } };
const ticks = (n) => Array.from({ length: n }, (_, i) => ({ id: `t${i}`, run_id: 'r9' }));

t('a full phone clears old runs, and the tick is saved', () => {
  fill(); whenFull(() => clearOldRuns('2026-12-09'));
  LS.set('stb.pending', ticks(30));
  assert.equal(JSON.parse(box.get('stb.pending')).length, 30);
  assert.ok(box.has('stb.run.r9') && box.has('stb.events.r9')); assert.ok(!box.has('stb.run.r1') && !box.has('stb.events.r1'));
});
t('a run with a tick still to send is never cleared', () => {
  fill(); LS.set('stb.pending', [{ id: 'a', run_id: 'r1' }]); clearOldRuns('2026-12-09');
  assert.ok(box.has('stb.run.r1') && box.has('stb.events.r1')); assert.ok(!box.has('stb.run.r2'));
});
t('if there is still no room, the ticks are held while the app is open, not dropped', () => {
  fill(); LS.set('stb.pending', ticks(500));
  assert.equal(LS.get('stb.pending', []).length, 500);
  LS.set('stb.pending', ticks(1)); assert.equal(LS.get('stb.pending', []).length, 1); assert.equal(JSON.parse(box.get('stb.pending')).length, 1);
});
