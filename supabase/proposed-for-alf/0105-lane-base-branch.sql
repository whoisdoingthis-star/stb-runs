-- PROPOSED FOR ALF, not applied. Decision 0105: a lane job can name a base branch.
-- Mike chose this on 16 Dec 2026 (option 1 of Alf's question in bridge note 2697ece2). Same SQL as the matching section
-- at the end of sql/schema.sql.
--
-- DRY RUN: this file ends in ROLLBACK, so running it as it is checks that it applies and then changes nothing.
-- To apply it, change the last line from ROLLBACK to COMMIT.
-- Order: merge the lane change first (it works with or without the column), then apply this. To undo it, run
-- 0105-lane-base-branch-rollback.sql the same way.
--
-- After applying, check (all should be true / 1):
--   select count(*) from pg_proc where proname = 'bridge_enqueue';     -- 1
--   select count(*) from pg_proc where proname = 'bridge_dispatch';    -- 1
--   select not has_function_privilege('anon', 'public.bridge_enqueue(text,text,text,text,boolean,text,int,int,boolean,int,text)', 'execute');
--   select not has_function_privilege('authenticated', 'public.bridge_dispatch(text,text,text,int,text,text[],text,int,text)', 'execute');

begin;

-- ---- A lane job can name a base branch (Mike, 16 Dec 2026, option 1 of Alf's question in bridge note 2697ece2;
-- docs/decisions/0105-lane-base-branch.md) ----
-- The lane cuts each job's branch bridge/<code> from main. A job that must build on an earlier job's unfinished branch
-- names it here, and the lane (never the job's Claude) fetches it and cuts bridge/<code> from it instead. Only
-- bridge/<6 letters or digits>, claude/<name> and voice-build/<request id> are accepted; the lane checks the same rule
-- again (tools/cloud-lane.mjs, BASE_BRANCH_PATTERNS) and holds the job before Claude starts if the branch isn't there.
-- bridge_claim_build and bridge_claim_cloud return whole rows, so they hand the lane base_branch with no change.
-- bridge_enqueue and bridge_dispatch gain p_base_branch as their LAST argument, default null, so every existing call,
-- by position or by name, works as before. The old signatures are dropped here each time (earlier sections of this file
-- re-create them on a re-run), so exactly one of each is left and no call is ambiguous.
alter table public.bridge_jobs add column if not exists base_branch text;

create or replace function public.bridge__base_branch_ok(p text)
returns boolean language sql immutable as $$
  select p is not null and char_length(p) <= 100 and p not like '%.lock'
     and p ~ '^(bridge/[A-Za-z0-9]{6}|claude/[A-Za-z0-9]+([._-][A-Za-z0-9]+)*|voice-build/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$';
$$;
alter table public.bridge_jobs drop constraint if exists bridge_jobs_base_branch_check;
alter table public.bridge_jobs add constraint bridge_jobs_base_branch_check
  check (base_branch is null or public.bridge__base_branch_ok(base_branch));

create or replace function public.bridge__base_branch(p text)
returns text language plpgsql immutable as $$
declare b text := nullif(trim(p), '');
begin
  if b is not null and not public.bridge__base_branch_ok(b) then
    raise exception 'Base branch "%" is not one the lane will use. Name bridge/<job code>, claude/<name> or voice-build/<id>, or leave it out to start from main.', left(b, 60);
  end if;
  return b;
end $$;

drop function if exists public.bridge_enqueue(text,text,text,text,boolean,text,int,int,boolean,int);
create or replace function public.bridge_enqueue(
  p_target text, p_request text, p_job_type text default 'claude', p_source text default 'chat',
  p_needs_allow boolean default false, p_requested_by text default 'Mike',
  p_max_minutes int default 45, p_max_turns int default 80,
  p_big boolean default false, p_estimate_minutes int default null,
  p_base_branch text default null)
returns text language plpgsql security definer set search_path = public as $$
declare j public.bridge_jobs; known jsonb; lane text := public.bridge__lane(p_target); base text := public.bridge__base_branch(p_base_branch);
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
  insert into public.bridge_jobs (job_type, target, request, requested_by, source, status, max_minutes, max_turns, big, estimate_minutes, runs_on, base_branch)
  values (p_job_type, p_target, p_request, p_requested_by, p_source,
          case when p_needs_allow or p_big then 'awaiting_allow' else 'queued' end,
          case when p_big then least(240, greatest(p_estimate_minutes, 1)) else p_max_minutes end,
          case when p_big then 300 else p_max_turns end, p_big, p_estimate_minutes, lane, base)
  returning * into j;
  insert into public.bridge_job_log (job_id, actor, event, detail)
  values (j.id, p_source, j.status, case when lane = 'cloud' then '[cloud] ' else '' end
          || case when p_job_type = 'codex' then '[codex] ' else '' end
          || case when p_big then 'big build, about ' || p_estimate_minutes || ' min: ' else '' end
          || coalesce('on ' || base || ': ', '') || left(p_request, 300));
  return j.code;
end $$;

drop function if exists public.bridge_dispatch(text,text,text,int,text,text[],text,int);
create or replace function public.bridge_dispatch(p_build text, p_title text, p_request text, p_tier int, p_plan_ref text,
  p_numbers text[] default '{}', p_dispatched_by text default 'Alf', p_max_minutes int default 45,
  p_base_branch text default null)
returns text language plpgsql security definer set search_path = public as $$
declare b text := lower(trim(p_build)); t smallint; j public.bridge_jobs; nums jsonb := '[]'::jsonb; s text; lbl text; why text;
        base text := public.bridge__base_branch(p_base_branch);
begin
  if b not in ('stan', 'ollie', 'simon') then raise exception 'Unknown build %: stan, ollie or simon', p_build; end if;
  if coalesce(trim(p_plan_ref), '') = '' then
    raise exception 'Every dispatch names the plan item it comes from (a decision note id, decision number or Mike''s message). Not in the plan means it goes to Mike first.';
  end if;
  if p_tier is null or p_tier not between 1 and 3 then raise exception 'p_tier is 1 (plan/check), 2 (in-plan build to a draft PR) or 3 (iffy: Mike)'; end if;
  t := greatest(p_tier, public.bridge__risk_tier(p_title || ' ' || p_request));
  if t > p_tier then why := 'raised to tier 3 by its wording'; end if;
  insert into public.bridge_jobs (job_type, target, request, requested_by, source, status, max_minutes, max_turns, runs_on,
                                  build, tier, dispatched_by, plan_ref, title, base_branch)
  values ('claude', 'build:' || b, p_request, coalesce(p_dispatched_by, 'Alf'), 'chat',
          case when t = 3 then 'awaiting_allow' else 'queued' end, least(greatest(coalesce(p_max_minutes, 45), 1), 240), 80,
          b, b, t, coalesce(p_dispatched_by, 'Alf'), trim(p_plan_ref), left(trim(p_title), 200), base)
  returning * into j;
  foreach s in array coalesce(p_numbers, '{}') loop
    lbl := public.bridge_reserve_number(s, b, p_title, j.code);
    nums := nums || jsonb_build_object('series', lower(s), 'number', lbl);
  end loop;
  update public.bridge_jobs set numbers = nums where id = j.id;
  insert into public.bridge_job_log (job_id, actor, event, detail)
  values (j.id, lower(coalesce(p_dispatched_by, 'alf')), 'dispatched',
          'to ' || b || ', tier ' || t || coalesce(' (' || why || ')', '') || ', plan ' || trim(p_plan_ref)
          || coalesce(', on ' || base, '')
          || case when nums <> '[]'::jsonb then ', numbers ' || (select string_agg(x->>'number', ', ') from jsonb_array_elements(nums) x) else '' end);
  perform public.bridge_note('status', array['alf', b, 'dispatch'],
    case when t = 3 then 'FOR MIKE: Alf wants ' || initcap(b) || ' to do "' || left(p_title, 200) || '" (job ' || j.code
                         || ', plan ' || left(trim(p_plan_ref), 80) || '). It is tier 3' || coalesce(', ' || why, '')
                         || ', so it waits for Mike''s Allow. Unanswered in 7 days means no.'
         else 'DISPATCH ' || j.code || ' to ' || initcap(b) || ' (tier ' || t || ', plan ' || left(trim(p_plan_ref), 80) || ')'
              || coalesce(', built on ' || base, '') || ': '
              || left(p_title, 200) || '. Pick up with select * from bridge_inbox(''' || b || ''').' end,
    'chat', coalesce(p_dispatched_by, 'Alf'), j.code, null, case when t = 3 then 7 else 3 end);
  return j.code || case when t = 3 then ' (tier 3: waits for Mike)' else ' (queued for ' || b || ', tier ' || t || ')' end
         || coalesce(', on ' || base, '')
         || case when nums <> '[]'::jsonb then ', numbers ' || (select string_agg(x->>'number', ', ') from jsonb_array_elements(nums) x) else '' end;
end $$;

-- Server only (lesson L-015): a dropped and re-made function gets Supabase's default grants back, so revoke again.
-- bridge__base_branch_ok stays callable: it is a pure check, and the table's constraint uses it on every write.
revoke all on function public.bridge__base_branch(text),
  public.bridge_enqueue(text,text,text,text,boolean,text,int,int,boolean,int,text),
  public.bridge_dispatch(text,text,text,int,text,text[],text,int,text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') and exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke execute on function public.bridge__base_branch(text),
      public.bridge_enqueue(text,text,text,text,boolean,text,int,int,boolean,int,text),
      public.bridge_dispatch(text,text,text,int,text,text[],text,int,text) from anon, authenticated;
  end if;
end $$;

rollback;   -- dry run: change this line to COMMIT to apply
