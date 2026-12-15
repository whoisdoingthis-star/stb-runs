import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { voiceKick, quietNow } from '../tools/voice-kick.mjs';
let failed = 0;
const t = (name, fn) => { try { fn(); console.log('✓', name); } catch (e) { failed++; console.log('✗', name, '\n ', e.message); } };
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const noon = new Date('2026-12-15T23:00:00Z');   // 12 noon NZDT
const q = (mins, status = 'queued') => ({ status, created_at: new Date(noon - mins * 60000).toISOString() });
t('a newly queued voice request kicks straight away', () => assert.deepEqual(voiceKick({ event: 'insert', now: noon, requests: [q(0)] }), { kick: true, why: 'ready' }));
t('nothing queued, nothing sent', () => assert.equal(voiceKick({ event: 'sweep', now: noon, requests: [q(60, 'done'), q(5, 'held')] }).kick, false));
t('quiet hours (1 am to 8 am NZ) never kick, event or sweep, summer or winter (0065)', () => {
  const at1 = new Date('2026-12-15T12:10:00Z'), at7 = new Date('2026-12-15T18:30:00Z'), at8 = new Date('2026-12-15T19:05:00Z'), winter = new Date('2026-07-01T14:30:00Z');
  assert.equal(quietNow(at1), true);
  const old = (now) => [{ status: 'queued', created_at: new Date(now - 3600000).toISOString() }];
  for (const now of [at1, at7, winter]) for (const event of ['insert', 'sweep']) assert.equal(voiceKick({ event, now, requests: old(now) }).why, 'quiet hours');
  assert.equal(voiceKick({ event: 'sweep', now: at8, requests: old(at8) }).kick, true);   // the sweep after 8 am picks it up
});
t('nothing double-dispatches while a build is running', () => assert.equal(voiceKick({ event: 'insert', now: noon, requests: [q(0), q(20, 'running')] }).why, 'a build is running'));
t('nothing double-dispatches while an earlier request is on its way (10 minutes), then the sweep may try again', () => {
  const sent = new Date(noon - 4 * 60000);
  assert.equal(voiceKick({ event: 'insert', now: noon, requests: [q(1)], lastSentAt: sent }).why, 'a run is already on its way');
  assert.equal(voiceKick({ event: 'sweep', now: noon, requests: [q(30)], lastSentAt: sent }).why, 'a run is already on its way');
  assert.equal(voiceKick({ event: 'sweep', now: noon, requests: [q(30)], lastSentAt: new Date(noon - 11 * 60000) }).kick, true);
  assert.equal(voiceKick({ event: 'insert', now: noon, requests: [q(1)], lastSentAt: sent, lastStartedAt: new Date(noon - 2 * 60000) }).kick, true);   // it started, so another may follow
});
t('the sweep takes only requests that have waited 15 minutes: the three stuck on 15 Dec are picked up', () => {
  assert.equal(voiceKick({ event: 'sweep', now: noon, requests: [q(14)] }).why, 'nothing has waited 15 minutes');
  assert.deepEqual(voiceKick({ event: 'sweep', now: noon, requests: [q(16), q(600), q(900)] }), { kick: true, why: 'sweep' });
});
t('a loop cannot eat minutes: 40 requests a NZ day, as for the lane (0095)', () => assert.equal(voiceKick({ event: 'insert', now: noon, requests: [q(0)], sentToday: 40 }).why, '40 a day reached'));
t('the proposed SQL mirrors the rule: voice kind, quiet hours, 15-minute sweep, run in progress, no new secret', () => {
  const sql = read('../supabase/proposed-for-alf/0102-voice-build-kick.sql');
  for (const s of [/'kind', 'voice'/, /h >= 1 and h < 8/, /interval '15 minutes'/, /status = 'running'/, /run_sheet_cron_key/, /after insert on public\.build_requests/, /bridge-voice-sweep/, />= 40/]) assert.match(sql, s);
  assert.doesNotMatch(sql, /create\s+(extension|role)|create_secret/i);
});
t('the dry run rolls back and commits nothing', () => {
  const dry = read('../supabase/proposed-for-alf/0102-dry-run.sql');
  assert.match(dry, /^begin;/m); assert.match(dry, /^rollback;/m); assert.doesNotMatch(dry, /^commit;/im);
});
t('the refetch function starts voice-build.yml for kind voice, not forced, with the one existing token', () => {
  const fn = read('../supabase/functions/refetch/index.ts');
  assert.match(fn, /VOICE = 'voice-build\.yml'/);
  assert.match(fn, /body\.kind === 'voice'[\s\S]{0,300}dispatch\(VOICE, \{ force: 'false' \}\)/);
  assert.equal((fn.match(/Deno\.env\.get\('GITHUB_DISPATCH_TOKEN'\)/g) || []).length, 1);
});
if (failed) { console.log(`\n${failed} failed`); process.exit(1); }
console.log('\nAll voice kick tests passed');
