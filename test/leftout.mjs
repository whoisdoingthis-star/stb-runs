import assert from 'node:assert/strict';
import { leftOutDays, learnFrom, leftOutBetween } from '../js/leftout.js';
import { buildInsights, runMornings } from '../js/insights.js';
import { buildShiftSummary, paceText } from '../js/shiftsummary.js';
import { crewMornings, personDays, streak } from '../js/streaks.js';
let failed = 0;
const t = (name, fn) => { try { fn(); console.log('✓', name); } catch (e) { failed++; console.log('✗', name, '\n ', e.message); } };
const DAYS = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']; const BAD = '2026-12-30';
const S = { [BAD]: { why: 'fixes going in', by: 'Mike' } };
const runs = []; const ticks = []; const lines = [];
const lay = (d, total, off = 0) => { const id = `r${d}`; runs.push({ id, route: 'HOWICK06', delivery_date: d });
  for (let i = 0; i < 30; i++) { lines.push({ run_id: id, line_key: `L${i}` }); ticks.push({ run_id: id, line_key: `L${i}`, address_key: `H|A ROAD|${i}`, done: true, user_name: 'Lisa', device_time: new Date(Date.parse(`${d}T04:00:00+13:00`) + (i * total * 60e3) / 29).toISOString(), lat: -36.9 + i * 0.0005 + off, lng: 174.93, accuracy_m: 8 }); } };
DAYS.forEach((d) => lay(d, 60)); lay(BAD, 170, 0.005);   // a stop-start morning, past the deadline, ticked away from the letterboxes

t('no list, or a broken one, leaves nothing out', () => { for (const x of [null, undefined, [], 'x', { nope: {} }]) { assert.equal(leftOutDays(x).size, 0); assert.equal(learnFrom(runs, x).length, 5); } });
t('a listed day is left out, and can be kept for its own card', () => { assert.equal(learnFrom(runs, S).length, 4); assert.equal(learnFrom(runs, S, BAD).length, 5); });
t('the days between two dates are named with why', () => { assert.deepEqual(leftOutBetween(S, '2026-12-01', '2026-12-31'), [{ date: BAD, why: 'fixes going in' }]); assert.deepEqual(leftOutBetween(S, '2026-12-01', '2026-12-29'), []); });
t('Insights with the day left out are the same as if it had never been run', () => {
  const span = { from: DAYS[0], to: BAD };
  const without = buildInsights({ runs: learnFrom(runs, S), ticks, lines, ...span });
  const never = buildInsights({ runs: runs.slice(0, 4), ticks: ticks.filter((x) => x.run_id !== `r${BAD}`), lines: lines.filter((x) => x.run_id !== `r${BAD}`), ...span });
  assert.deepEqual(without.metrics, never.metrics); assert.deepEqual(without.findings, never.findings);
  assert.notDeepEqual(buildInsights({ runs, ticks, lines, ...span }).metrics, never.metrics);
});
t('a complaint about that morning still finds its proof', () => {
  const c = [{ address_key: 'H|A ROAD|3', number: '3', street: 'A ROAD', route: 'HOWICK06', reported_on: BAD, happened_on: BAD, description: 'Missed' }];
  const f = (rs) => JSON.stringify(buildInsights({ runs: rs, ticks, lines, complaints: c, from: DAYS[0], to: BAD }).findings.filter((x) => /complaint/i.test(x.area + x.title)));
  assert.match(f(learnFrom(runs, S)), /1/); assert.equal(f(learnFrom(runs, S)).includes('no record'), f(runs).includes('no record'));
});
t('the next morning is compared with a usual that doesn’t include it', () => {
  const N = '2026-12-31'; const r0 = runs.length; const t0 = ticks.length; const l0 = lines.length; lay(N, 60);
  const sum = buildShiftSummary({ name: 'Lisa', date: N, runs: learnFrom(runs, S, N), ticks }); runs.length = r0; ticks.length = t0; lines.length = l0;
  assert.equal(sum.pace.usualMin, 60); assert.ok(!sum.trend.some((x) => x.date === BAD));
});
t('on the day itself the card shows the outcome, but no pace, trend point or tick quality', () => {
  const sum = buildShiftSummary({ name: 'Lisa', date: BAD, leftOut: true, runs: learnFrom(runs, S, BAD), ticks });
  assert.equal(sum.outcome.onTime, false); assert.equal(sum.pace.word, 'none'); assert.match(paceText(sum.pace), /left out/); assert.equal(sum.quality.atPct, null); assert.ok(!sum.trend.some((x) => x.date === BAD));
  assert.deepEqual(sum.say, ['sum.late']);
});
t('a streak carries across a left-out day', () => {
  const st = (rs) => streak(personDays(crewMornings({ runs: rs, ticks }), 'Lisa'));
  assert.equal(st(learnFrom(runs, S)).count, 4); assert.equal(st(learnFrom(runs, S)).last.date, DAYS[3]); assert.equal(st(runs).last.clean, false);
});
t('the records themselves are untouched', () => assert.equal(runMornings(runs, ticks).find((m) => m.date === BAD).ticks, 30));
console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
