// The evening fetch's rules (decision 0112): when it may run, and what it loads.
import assert from 'assert';
import { inWindow, sortRuns, describe } from '../fetcher/rules.mjs';
const t = (n, f) => { try { f(); console.log('✓', n); } catch (e) { console.log('✗', n, e.message); process.exitCode = 1; } };

const nz = (utc) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Pacific/Auckland', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(utc)).map((x) => [x.type, x.value])); return inWindow(Number(p.hour), Number(p.minute)); };
t('0112 summer (NZDT): 20:26 is too early, 20:27 is in', () => { assert.equal(nz('2027-01-12T07:26:00Z'), false); assert.equal(nz('2027-01-12T07:27:00Z'), true); });
t('0112 winter (NZST): 20:26 is too early, 20:27 is in', () => { assert.equal(nz('2027-07-13T08:26:00Z'), false); assert.equal(nz('2027-07-13T08:27:00Z'), true); });
t('0112 GitHub’s own schedule stops at 22:00', () => { assert.equal(inWindow(21, 59), true); assert.equal(inWindow(22, 0), false); assert.equal(inWindow(0, 12), false); });

const routes = ['HOWICK06', 'HOWICK13'];
const run = (route, over = {}) => ({ route, deliveryDate: '2026-12-19', lines: [{}], unparsed: [], checks: [{ label: 'Total draw', expected: 1, got: 1, ok: true }], ok: true, ...over });
const short = { ok: false, checks: [{ label: 'NZH: key report draw', expected: 40, got: 39, ok: false }] };
const sort = (rs, problems = []) => sortRuns({ routes: rs, problems }, routes, '2026-12-19');
t('0112 a run whose totals are out is loaded, with route, check and both figures recorded', () => {
  const s = sort([run('HOWICK06'), run('HOWICK13', short)]);
  assert.deepEqual([s.good.length, s.mismatch.length, s.unread.length], [1, 1, 0]);
  assert.equal(describe(s.mismatch), 'HOWICK13 (NZH: key report draw: report 40, sheet 39)');
});
t('0112 the wrong day is still refused', () => assert.throws(() => sort([run('HOWICK06'), run('HOWICK13', { deliveryDate: '2026-12-18' })]), (e) => e.retry && /not 2026-12-19/.test(e.message)));
t('0112 a missing run is still refused', () => assert.throws(() => sort([run('HOWICK06', short)]), (e) => e.retry && /No delivery list for HOWICK13/.test(e.message)));
t('0112 a sheet that can’t be read is still not loaded', () => {
  for (const over of [{ ...short, unparsed: [{}] }, { ...short, lines: [] }, { ok: false, checks: [{ label: 'Total draw line found', expected: 'present', got: 'missing', ok: false }] }]) {
    assert.equal(sort([run('HOWICK06'), run('HOWICK13', over)]).unread.length, 1);
  }
  assert.equal(sort([run('HOWICK06'), run('HOWICK13', short)], ['Page 3: column headings not found']).unread.length, 1);
  assert.equal(sort([run('HOWICK06'), run('HOWICK13', short)], ['Key report for HOWICK08 has no delivery list pages.']).mismatch.length, 1);
});
