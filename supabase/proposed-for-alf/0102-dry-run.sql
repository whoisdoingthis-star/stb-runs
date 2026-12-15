-- Dry run for 0102-voice-build-kick.sql. Everything happens inside one transaction and is rolled back, so nothing stays.
-- Run in the Supabase SQL editor (or psql). Read the results; the last line must say it rolled back.
-- Note: pg_net requests made inside a rolled-back transaction are not sent.
begin;

\i 0102-voice-build-kick.sql

-- 1. The functions and trigger exist, and the public key can't call them.
select proname from pg_proc where proname like 'bridge_voice_%' order by 1;
select has_function_privilege('anon', 'public.bridge_voice_kick(text, uuid)', 'execute') as anon_can_kick;   -- expect false

-- 2. Nothing waiting: the sweep does nothing.
select public.bridge_voice_sweep();   -- expect 'nothing waiting' (or 'skipped: ...' if old requests are queued)

-- 3. A queued request fires the trigger; see what it decided (sent, or skipped with why: quiet hours, a build running).
insert into public.build_requests (request) values ('Dry run of decision 0102: this row is rolled back.');
select reason, outcome from public.bridge_voice_kicks order by id desc limit 3;

-- 4. Is the sweep scheduled? (only visible after a real run; shown here for the record)
select jobname, schedule from cron.job where jobname like 'bridge-%sweep';

rollback;
select 'rolled back: nothing was changed' as result;
