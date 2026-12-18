-- PROPOSED FOR ALF, not applied. Undoes 0105-lane-base-branch.sql (decision 0105).
-- Puts bridge_enqueue and bridge_dispatch back as they were (10 and 8 arguments), and removes base_branch.
-- Removing the column forgets any base branch already set on a job; run it only with no such job waiting.
-- Merge a revert of the lane change first if jobs still name base branches (the lane treats a missing column as none).
--
-- DRY RUN: this file ends in ROLLBACK, so running it as it is checks that it applies and then changes nothing.
-- To apply it, change the last line from ROLLBACK to COMMIT.

begin;

drop function if exists public.bridge_enqueue(text,text,text,text,boolean,text,int,int,boolean,int,text);
drop function if exists public.bridge_dispatch(text,text,text,int,text,text[],text,int,text);

create or replace function public.bridge_enqueue(
  p_target text, p_request text, p_job_type text default 'claude', p_source text default 'chat',
  p_needs_allow boolean default false, p_requested_by text default 'Mike',
  p_max_minutes int default 45, p_max_turns int default 80,
  p_big boolean default false, p_estimate_minutes int default null)
returns text language plpgsql security definer set search_path = public as $$
declare j public.bridge_jobs; known jsonb; lane text := public.bridge__lane(p_target);
begin
  if p_job_type = 'claude' then
    if lane = 'cloud' then
      select info->'targets' into known from public.bridge_devices where device = 'cloud';
    else
      select info->'targets' into known from public.bridge_devices
       where device <> 'cloud' and info ? 'targets' order by last_seen desc nulls last limit 1;
    end if;
    if known is not null and not known ? p_target then
      raise exception 'Unknown target %. Known targets: %', p_target, known;
    end if;
  elsif p_job_type = 'codex' then
    if lane <> 'laptop' then raise exception 'Codex jobs run on the laptop only'; end if;
    select info->'codex_targets' into known from public.bridge_devices
     where device <> 'cloud' and info ? 'codex_targets' order by last_seen desc nulls last limit 1;
    if known is null then raise exception 'The laptop has not reported any Codex targets yet'; end if;
    if not known ? p_target then raise exception 'Unknown Codex target %. Known: %', p_target, known; end if;
  end if;
  if p_big and p_estimate_minutes is null then raise exception 'A big build needs p_estimate_minutes'; end if;
  insert into public.bridge_jobs (job_type, target, request, requested_by, source, status, max_minutes, max_turns, big, estimate_minutes, runs_on)
  values (p_job_type, p_target, p_request, p_requested_by, p_source,
          case when p_needs_allow or p_big then 'awaiting_allow' else 'queued' end,
          case when p_big then least(240, greatest(p_estimate_minutes, 1)) else p_max_minutes end,
          case when p_big then 300 else p_max_turns end, p_big, p_estimate_minutes, lane)
  returning * into j;
  insert into public.bridge_job_log (job_id, actor, event, detail)
  values (j.id, p_source, j.status, case when lane = 'cloud' then '[cloud] ' else '' end
          || case when p_job_type = 'codex' then '[codex] ' else '' end
          || case when p_big then 'big build, about ' || p_estimate_minutes || ' min: ' else '' end || left(p_request, 300));
  return j.code;
end $$;

create or replace function public.bridge_dispatch(p_build text, p_title text, p_request text, p_tier int, p_plan_ref text,
  p_numbers text[] default '{}', p_dispatched_by text default 'Alf', p_max_minutes int default 45)
returns text language plpgsql security definer set search_path = public as $$
declare b text := lower(trim(p_build)); t smallint; j public.bridge_jobs; nums jsonb := '[]'::jsonb; s text; lbl text; why text;
begin
  if b not in ('stan', 'ollie', 'simon') then raise exception 'Unknown build %: stan, ollie or simon', p_build; end if;
  if coalesce(trim(p_plan_ref), '') = '' then
    raise exception 'Every dispatch names the plan item it comes from (a decision note id, decision number or Mike''s message). Not in the plan means it goes to Mike first.';
  end if;
  if p_tier is null or p_tier not between 1 and 3 then raise exception 'p_tier is 1 (plan/check), 2 (in-plan build to a draft PR) or 3 (iffy: Mike)'; end if;
  t := greatest(p_tier, public.bridge__risk_tier(p_title || ' ' || p_request));
  if t > p_tier then why := 'raised to tier 3 by its wording'; end if;
  insert into public.bridge_jobs (job_type, target, request, requested_by, source, status, max_minutes, max_turns, runs_on,
                                  build, tier, dispatched_by, plan_ref, title)
  values ('claude', 'build:' || b, p_request, coalesce(p_dispatched_by, 'Alf'), 'chat',
          case when t = 3 then 'awaiting_allow' else 'queued' end, least(greatest(coalesce(p_max_minutes, 45), 1), 240), 80,
          b, b, t, coalesce(p_dispatched_by, 'Alf'), trim(p_plan_ref), left(trim(p_title), 200))
  returning * into j;
  foreach s in array coalesce(p_numbers, '{}') loop
    lbl := public.bridge_reserve_number(s, b, p_title, j.code);
    nums := nums || jsonb_build_object('series', lower(s), 'number', lbl);
  end loop;
  update public.bridge_jobs set numbers = nums where id = j.id;
  insert into public.bridge_job_log (job_id, actor, event, detail)
  values (j.id, lower(coalesce(p_dispatched_by, 'alf')), 'dispatched',
          'to ' || b || ', tier ' || t || coalesce(' (' || why || ')', '') || ', plan ' || trim(p_plan_ref)
          || case when nums <> '[]'::jsonb then ', numbers ' || (select string_agg(x->>'number', ', ') from jsonb_array_elements(nums) x) else '' end);
  perform public.bridge_note('status', array['alf', b, 'dispatch'],
    case when t = 3 then 'FOR MIKE: Alf wants ' || initcap(b) || ' to do "' || left(p_title, 200) || '" (job ' || j.code
                         || ', plan ' || left(trim(p_plan_ref), 80) || '). It is tier 3' || coalesce(', ' || why, '')
                         || ', so it waits for Mike''s Allow. Unanswered in 7 days means no.'
         else 'DISPATCH ' || j.code || ' to ' || initcap(b) || ' (tier ' || t || ', plan ' || left(trim(p_plan_ref), 80) || '): '
              || left(p_title, 200) || '. Pick up with select * from bridge_inbox(''' || b || ''').' end,
    'chat', coalesce(p_dispatched_by, 'Alf'), j.code, null, case when t = 3 then 7 else 3 end);
  return j.code || case when t = 3 then ' (tier 3: waits for Mike)' else ' (queued for ' || b || ', tier ' || t || ')' end
         || case when nums <> '[]'::jsonb then ', numbers ' || (select string_agg(x->>'number', ', ') from jsonb_array_elements(nums) x) else '' end;
end $$;

revoke all on function public.bridge_enqueue(text,text,text,text,boolean,text,int,int,boolean,int),
  public.bridge_dispatch(text,text,text,int,text,text[],text,int) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.bridge_enqueue(text,text,text,text,boolean,text,int,int,boolean,int),
      public.bridge_dispatch(text,text,text,int,text,text[],text,int) from anon, authenticated;
  end if;
end $$;

alter table public.bridge_jobs drop constraint if exists bridge_jobs_base_branch_check;
drop function if exists public.bridge__base_branch(text);
drop function if exists public.bridge__base_branch_ok(text);
alter table public.bridge_jobs drop column if exists base_branch;

rollback;   -- dry run: change this line to COMMIT to apply
