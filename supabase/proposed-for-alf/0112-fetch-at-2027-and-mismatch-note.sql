-- PROPOSED FOR ALF, not applied. Decision 0112: the run-sheet fetch first tries at 20:27 NZ, and a run whose totals
-- don't match is loaded with a note for the team. Same text as sql/schema.sql (test/sql.mjs checks they match).
--
-- This file COVERS 0110's change (stop once all five runs are in, however loaded). Apply ONLY THIS ONE, not the 0110 files.
-- Apply it BEFORE the pull request is merged: the old fetcher carries on as before with it in place, while the new
-- fetcher without it would load a mismatch and leave no note. Best done between 05:00 and 19:00 NZ. Safe to run more than once.
--
-- DRY RUN: this file ends in ROLLBACK, so running it as it is checks that it applies and then changes nothing.
-- To apply it, change the last line from ROLLBACK to COMMIT. To undo it, run the -rollback file the same way.
--
-- After applying, check both are true:
--   select pg_get_functiondef('public.run_sheet_tick()'::regprocedure) like '%time ''20:27''%';
--   select schedule = '12,27,42,57 * * * *' from cron.job where jobname = 'run-sheet-fetch';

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
  if nz::time >= time '20:27' then d := nz::date + 1;   -- evening: tomorrow's runs, from 8:27pm (decision 0112)
  elsif h < 5 then d := nz::date;                       -- small hours: today's runs, still worth getting
  else return 'outside 20:27-05:00 NZ';
  end if;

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

-- A run whose totals don't match is loaded all the same (decision 0112, Mike, 22 Dec 2026): the fetch records
-- loaded_with_mismatch, and this leaves the whole team (to_names null) one note per day and set of mismatches.
create or replace function public.run_sheet_mismatch_note() returns trigger
language plpgsql security definer set search_path = public, auth as $$
declare
  day_name text := to_char(new.delivery_date, 'Dy FMDD Mon');
  until_then timestamptz := (new.delivery_date + 1)::timestamp at time zone 'Pacific/Auckland';
  who uuid;
  line text;
  body text := '';
  tail constant text := ' Check your count at the depot.';
begin
  select u.id into who from auth.users u join members m on lower(m.email) = lower(u.email) where m.display_name = 'Mike' limit 1;
  for line in
    select format('%s for %s is loaded, but the totals are out: %s.', r.route, day_name, string_agg(
             case
               when c.x->>'label' like '%: key report draw' then format('%s report says %s, the sheet has %s', split_part(c.x->>'label', ':', 1), c.x->>'expected', c.x->>'got')
               when c.x->>'label' like '%: delivery list total' then format('%s delivery list total says %s, the sheet has %s', split_part(c.x->>'label', ':', 1), c.x->>'expected', c.x->>'got')
               when c.x->>'label' like '%: not in any report total' then format('the sheet has %s %s, but no report total for it', c.x->>'got', split_part(c.x->>'label', ':', 1))
               when c.x->>'label' = 'Total draw' then format('total draw says %s, the sheet has %s', c.x->>'expected', c.x->>'got')
               else c.x->>'label'
             end, '; ' order by c.n))
    from runs r, jsonb_array_elements(r.checks) with ordinality c(x, n)
    where r.delivery_date = new.delivery_date and r.source = 'auto' and c.x->>'ok' = 'false'
      and r.route = any(array['HOWICK06','HOWICK08','HOWICK10','HOWICK11','HOWICK13'])
    group by r.route order by r.route
  loop
    -- Said already (even if the note has since been taken down): don't say it again.
    continue when exists (select 1 from notices n where n.from_name = 'Stan' and strpos(n.body, line) > 0);
    if body <> '' and char_length(body || ' ' || line || tail) > 500 then
      insert into notices (id, user_id, from_name, body, to_names, expires_at)
      values (gen_random_uuid(), who, 'Stan', body || tail, null, until_then);
      body := '';
    end if;
    body := case when body = '' then line else body || ' ' || line end;
  end loop;
  if body <> '' then
    insert into notices (id, user_id, from_name, body, to_names, expires_at)
    values (gen_random_uuid(), who, 'Stan', left(body || tail, 500), null, until_then);
  end if;
  return new;
exception when others then
  raise warning 'run_sheet_mismatch_note: %', sqlerrm;   -- the attempt is still recorded
  return new;
end $$;
revoke execute on function public.run_sheet_mismatch_note() from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.run_sheet_mismatch_note() from anon, authenticated;
  end if;
end $$;
drop trigger if exists run_sheet_mismatch_note on public.fetch_attempts;
create trigger run_sheet_mismatch_note after insert on public.fetch_attempts
  for each row when (new.outcome = 'loaded_with_mismatch') execute function public.run_sheet_mismatch_note();

do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.unschedule('run-sheet-fetch') where exists (select 1 from cron.job where jobname = 'run-sheet-fetch');
    perform cron.schedule('run-sheet-fetch', '12,27,42,57 * * * *', 'select public.run_sheet_tick()');
  end if;
end $$;

rollback;   -- dry run: change this line to COMMIT to apply
