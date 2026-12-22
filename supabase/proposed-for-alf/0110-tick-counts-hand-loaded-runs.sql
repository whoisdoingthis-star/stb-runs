-- SUPERSEDED by 0112-fetch-at-2027-and-mismatch-note.sql, which covers this change. Don't apply this file: it would
-- put the 19:05 start back.
-- PROPOSED FOR ALF, not applied. Decision 0110: the run-sheet fetch stops once all five runs are in, however they were loaded.
-- Same function as in sql/schema.sql (test/sql.mjs checks the two match).
--
-- DRY RUN: this file ends in ROLLBACK, so running it as it is checks that it applies and then changes nothing.
-- To apply it, change the last line from ROLLBACK to COMMIT. To undo it, run 0110-tick-counts-hand-loaded-runs-rollback.sql
-- the same way (it holds the definition as it was before).
--
-- After applying, check that this is true:
--   select pg_get_functiondef('public.run_sheet_tick()'::regprocedure) like '%source in (''auto'', ''upload'')%';

begin;

create or replace function public.run_sheet_tick() returns text
language plpgsql security definer set search_path = public, auth as $$
declare
  nz timestamp := now() at time zone 'Pacific/Auckland';
  h int := extract(hour from nz);
  d date;
  routes text[] := array['HOWICK06','HOWICK08','HOWICK10','HOWICK11','HOWICK13'];
  have int;
  last_word text;
begin
  if h >= 19 then d := nz::date + 1;          -- evening: tomorrow's runs (finalised in RouteSmart by 19:00)
  elsif h < 5 then d := nz::date;             -- small hours: today's runs, still worth getting
  else return 'outside 19:00-05:00 NZ';
  end if;
  if nz::time < time '19:05' and h = 19 then return 'waiting for 19:05'; end if;

  -- A route is in when a run exists for that route and day, however it got here: the evening fetch ('auto') or loaded by
  -- hand in the app ('upload'). Decision 0110.
  select count(distinct route) into have from runs where delivery_date = d and source in ('auto', 'upload') and route = any(routes);
  if have = array_length(routes, 1) then
    -- Landed after an alert: say so, once.
    if exists (select 1 from fetch_attempts where delivery_date = d and outcome = 'alert')
       and not exists (select 1 from fetch_attempts where delivery_date = d and outcome = 'all_clear') then
      insert into fetch_attempts (delivery_date, source, outcome, detail) values (d, 'tick', 'all_clear', 'all runs loaded');
      insert into notices (id, user_id, from_name, body, to_names, expires_at)
      values (gen_random_uuid(), (select u.id from auth.users u join members m on lower(m.email) = lower(u.email) where m.display_name = 'Mike' limit 1), 'Stan', format('All clear: the run sheets for %s are in (%s). No need to tap Get Runs.',
              to_char(d, 'Dy DD Mon'), to_char(nz, 'HH12:MIam')), array['Mike'], (d + 1)::timestamp at time zone 'Pacific/Auckland');
    end if;
    return format('%s: all %s runs loaded', d, have);
  end if;

  perform run_sheet_call(d, 'fetch');
  insert into fetch_attempts (delivery_date, source, outcome, detail) values (d, 'tick', 'dispatched', format('%s of 5 runs loaded', have));

  -- 21:30 or later and still not loaded: alert once (GitHub email + Stan's notice board), keep retrying.
  if (h > 21 or (h = 21 and extract(minute from nz) >= 30) or h < 5)
     and not exists (select 1 from fetch_attempts where delivery_date = d and outcome = 'alert') then
    select detail into last_word from fetch_attempts
      where delivery_date = d and source <> 'tick' order by at desc limit 1;
    last_word := coalesce(last_word, 'the fetch hasn''t managed to run at all');
    perform run_sheet_call(d, 'alert', last_word);
    insert into fetch_attempts (delivery_date, source, outcome, detail) values (d, 'tick', 'alert', last_word);
    insert into notices (id, user_id, from_name, body, to_names, expires_at)
    values (gen_random_uuid(), (select u.id from auth.users u join members m on lower(m.email) = lower(u.email) where m.display_name = 'Mike' limit 1), 'Stan', format('Heads up: I still haven''t got the run sheets for %s (%s of 5 runs in). Last thing I heard: %s. I''ll keep trying every 15 minutes until 5am. To do it now, tap Get Runs and pick %s.',
            to_char(d, 'Dy DD Mon'), have, last_word, to_char(d, 'DD Mon')), array['Mike'], (d + 1)::timestamp at time zone 'Pacific/Auckland');
  end if;
  return format('%s: %s of 5 loaded, fetch started', d, have);
end $$;

-- Server only (lesson L-015): a re-made function gets Supabase's default grants back, so revoke again.
revoke execute on function public.run_sheet_tick() from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.run_sheet_tick() from anon, authenticated;
  end if;
end $$;

rollback;   -- dry run: change this line to COMMIT to apply
