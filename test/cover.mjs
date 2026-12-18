import assert from 'node:assert/strict';
import { coverPapers, coverStops, coverKm, coverFigures, coverProblems, driverPickList, coverDraft, coverSummaryText } from '../js/cover.js';
let failed = 0;
const t = (name, fn) => { try { fn(); console.log('✓', name); } catch (e) { failed++; console.log('✗', name, '\n ', e.message); } };
const lines = [{ line_key: 'a', qty: 2 }, { line_key: 'b', qty: 1 }, { line_key: 'c', qty: 3 }, { line_key: 'd', qty: 4 }];
t('papers are the sum of qty on the covered lines', () => { assert.equal(coverPapers(lines), 10); assert.equal(coverPapers([]), 0); assert.equal(coverPapers([{ qty: null }, { qty: '2' }]), 2); });
t('stops are the lines covered', () => assert.equal(coverStops(lines.slice(0, 3)), 3));
t('km uses road km, and line km when the map gave none', () => { assert.equal(coverKm({ road_km: 12.5, line_km: 9 }, 4, 4), 12.5); assert.equal(coverKm({ road_km: null, line_km: 9 }, 4, 4), 9); });
t('no km row, or no figure, gives no km', () => { assert.equal(coverKm(null, 4, 4), null); assert.equal(coverKm({ road_km: null, line_km: null }, 4, 4), null); });
t('part of a run takes its share of the km by stops', () => assert.equal(coverKm({ road_km: 12, line_km: 9 }, 1, 4), 3));
t('a whole run is not a part run', () => assert.deepEqual(coverFigures(lines, null, { road_km: 8, line_km: 6 }), { part_run: false, papers: 10, stops: 4, km: 8 }));
t('choosing every stop is a whole run', () => assert.equal(coverFigures(lines, ['a', 'b', 'c', 'd'], null).part_run, false));
t('choosing some stops is a part run with those stops’ papers', () => assert.deepEqual(coverFigures(lines, ['b', 'd'], { road_km: 10, line_km: 7 }), { part_run: true, papers: 5, stops: 2, km: 5 }));
t('stops not on the run are ignored', () => assert.deepEqual(coverFigures(lines, ['a', 'zzz'], null), { part_run: true, papers: 2, stops: 1, km: null }));
t('the date, run and original driver are required', () => {
  assert.equal(coverProblems({}).length, 3);
  assert.equal(coverProblems({ cover_date: '2026-12-16', route: 'R6', original_driver: '  ' }).length, 1);
  assert.deepEqual(coverProblems({ cover_date: '2026-12-16', route: 'R6', original_driver: 'Mike', load_mode: 'own' }), []);
  assert.equal(coverProblems({ cover_date: 'x', route: 'r', original_driver: 'm', load_mode: 'zip' }).length, 1);
});
t('the pick-list is names used before, most used first', () => assert.deepEqual(driverPickList([{ original_driver: 'Lisa' }, { original_driver: ' Mike ' }, { original_driver: 'Mike' }, { original_driver: '' }]), ['Mike', 'Lisa']));
const ok = { cover_date: '2026-12-18', route: 'R6', original_driver: 'Gagan' };
t('step 2: the form cannot save without a route or an original driver', () => {
  assert.ok(coverDraft({ ...ok, route: '' }, lines).problems.length);
  assert.ok(coverDraft({ ...ok, original_driver: ' ' }, lines).problems.includes('Whose run was it?'));
  assert.ok(coverDraft({ ...ok, cover_date: '' }, lines).problems.length);
  assert.deepEqual(coverDraft(ok, lines).problems, []);
});
t('step 2: no sheet for that run and day means no save', () => assert.ok(coverDraft(ok, []).problems.includes('Stan has no sheet for that run on that day.')));
t('step 2: a whole run shows every paper and stop, and saves as load mode own', () => {
  const d = coverDraft(ok, lines, { road_km: 8, line_km: 6 });
  assert.deepEqual(d.figures, coverFigures(lines, null, { road_km: 8, line_km: 6 }));
  assert.equal(d.row.load_mode, 'own'); assert.equal(d.row.part_run, false); assert.deepEqual(d.lineKeys, ['a', 'b', 'c', 'd']); assert.equal(d.row.papers, 10); assert.equal(d.row.km, 8);
});
t('step 2: a part run needs stops picked, and shows the totals for exactly those (same as cover.js)', () => {
  assert.ok(coverDraft({ ...ok, whole: false, keys: [] }, lines).problems.includes('Pick the stops that were covered.'));
  const d = coverDraft({ ...ok, whole: false, keys: ['b', 'd', 'zzz'] }, lines, { road_km: 10, line_km: 7 });
  assert.deepEqual(d.problems, []); assert.deepEqual(d.figures, coverFigures(lines, ['b', 'd'], { road_km: 10, line_km: 7 }));
  assert.deepEqual(d.lineKeys, ['b', 'd']); assert.equal(d.row.part_run, true); assert.equal(d.row.papers, 5); assert.equal(d.row.stops, 2); assert.equal(d.row.km, 5);
});
t('step 2: no km row leaves km empty (the lines carry no km of their own)', () => assert.equal(coverDraft(ok, lines, null).row.km, null));
t('step 2: the row is trimmed and the note is empty when blank', () => { const r = coverDraft({ ...ok, original_driver: '  Gagan ', note: ' ' }, lines).row; assert.equal(r.original_driver, 'Gagan'); assert.equal(r.note, null); });
t('step 2: the summary line says papers, stops and km', () => { assert.equal(coverSummaryText({ papers: 1, stops: 1, km: null }), '1 paper · 1 stop · km not known yet'); assert.equal(coverSummaryText({ papers: 10, stops: 4, km: 8 }), '10 papers · 4 stops · about 8 km'); });
if (failed) { console.log(failed, 'failed'); process.exit(1); }
