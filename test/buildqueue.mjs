import assert from 'node:assert/strict';
import { outcome, quietNow, nzHour, alfNote } from '../tools/build-queue.mjs';
let failed = 0;
const t = (name, fn) => { try { fn(); console.log('✓', name); } catch (e) { failed++; console.log('✗', name, '\n ', e.message); } };
t('a voice build is published only when it was built, the checks passed and the reviewer said publish', () => {
  assert.equal(outcome({ built: true, checks: 'success', verdict: 'publish' }), 'done');
  assert.equal(outcome({ built: true, checks: 'success', verdict: 'hold' }), 'held');
  assert.equal(outcome({ built: true, checks: 'success', verdict: undefined }), 'held');
  assert.equal(outcome({ built: true, checks: 'failure', verdict: 'publish' }), 'failed');
  assert.equal(outcome({ built: false, checks: 'success', verdict: 'publish' }), 'failed');
});
t('a builder that stops for one of Mike’s exceptions is held, whatever else happened', () => assert.equal(outcome({ held: true, built: true, checks: 'success', verdict: 'publish' }), 'held'));
t('nothing is built or published while the runs are on, 1 am to 8 am New Zealand time, summer or winter', () => {
  assert.equal(nzHour(new Date('2026-11-22T18:30:00Z')), 7); assert.equal(quietNow(new Date('2026-11-22T18:30:00Z')), true);     // 7:30 am NZDT
  assert.equal(quietNow(new Date('2026-11-22T19:05:00Z')), false);                                                              // 8:05 am NZDT
  assert.equal(quietNow(new Date('2026-11-22T11:30:00Z')), false);                                                              // 12:30 am NZDT
  assert.equal(quietNow(new Date('2026-11-22T12:10:00Z')), true);                                                               // 1:10 am NZDT
  assert.equal(nzHour(new Date('2026-07-01T14:30:00Z')), 2); assert.equal(quietNow(new Date('2026-07-01T14:30:00Z')), true);     // 2:30 am NZST
});
t('a held voice build goes to Alf to sign off, with the reason, and a published one just says what it was (decision 0093)', () => {
  const held = alfNote({ id: 'r1', status: 'held', held_reason: 'Needs a cover record table.', run_url: 'https://x/run/1' });
  assert.match(held, /^FOR ALF: voice build held \(request r1\)\. Needs a cover record table\./);
  assert.match(held, /ALF SIGN-OFF/); assert.match(held, /Run: https:\/\/x\/run\/1$/);
  const failed_ = alfNote({ id: 'r2', status: 'failed', held_reason: 'Checks: failure.', branch: 'voice-build/r2' });
  assert.match(failed_, /^FOR ALF: voice build failed/); assert.doesNotMatch(failed_, /ALF SIGN-OFF/); assert.match(failed_, /Branch: voice-build\/r2\./);
  const done = alfNote({ id: 'r3', status: 'done', summary: 'Bold street names.' });
  assert.equal(done, 'Voice build published: Bold street names.');
  const long = alfNote({ id: 'r4', status: 'held', held_reason: 'x'.repeat(5000), run_url: 'https://x/run/4' });
  assert.ok(long.length <= 1000); assert.match(long, /ALF SIGN-OFF/); assert.match(long, /Run: https:\/\/x\/run\/4$/);
});
console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
