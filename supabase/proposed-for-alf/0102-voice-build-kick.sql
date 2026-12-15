-- PROPOSED for Alf (decision 0102). NOT applied to the database. Re-runnable.
-- Voice builds start when queued: extends decision 0095's pipe (pg_net -> refetch -> GitHub) to voice-build.yml.
-- Uses the vault key run_sheet_cron_key and the refetch function's existing GITHUB_DISPATCH_TOKEN. No new secret.
-- Rule (mirrored and tested in tools/voice-kick.mjs): kick when a request is queued, or the sweep finds one older than
-- 15 minutes; never 1 am to 8 am NZ (decision 0065); never while a build is running or an earlier request is on its way;
-- at most 40 a NZ day.
-- To go live: deploy the refetch function (new kind 'voice'), run this file, then move it into sql/schema.sql.

create table if not exists public.bridge_voice_kicks (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  reason     text not null,          -- ready / sweep / trigger
  request_id uuid,                   -- the build_requests row that caused it
  net_id     bigint,                 -- pg_net request id, to look up net._http_response
  outcome    text not null           -- sent / skipped: ... / error: ...
);
alter table public.bridge_voice_kicks enable row level security;
create index if not exists bridge_voice_kicks_at_idx on public.bridge_voice_kicks (at desc);

create or replace function public.bridge_voice_kick(p_reason text, p_request uuid default null) returns text
language plpgsql security definer set search_path = public, vault, net as $$
declare
  h int := extract(hour from now() at time zone 'Pacific/Auckland');
  k text; rid bigint; last_sent timestamptz; last_started timestamptz;
begin
  if h >= 1 and h < 8 then
    insert into public.bridge_voice_kicks (reason, request_id, outcome) values (p_reason, p_request, 'skipped: quiet hours');
    return 'skipped: quiet hours';
  end if;
  if exists (select 1 from public.build_requests where status = 'running') then
    insert into public.bridge_voice_kicks (reason, request_id, outcome) values (p_reason, p_request, 'skipped: a build is running');
    return 'skipped: a build is running';
  end if;
  if (select count(*) from public.bridge_voice_kicks
       where outcome = 'sent' and at >= (date_trunc('day', now() at time zone 'Pacific/Auckland') at time zone 'Pacific/Auckland')) >= 40 then
    insert into public.bridge_voice_kicks (reason, request_id, outcome) values (p_reason, p_request, 'skipped: 40 a day reached');
    return 'skipped: 40 a day reached';
  end if;
  select max(at) into last_sent from public.bridge_voice_kicks where outcome = 'sent';
  select max(started_at) into last_started from public.build_requests;
  if last_sent is not null and last_sent > now() - interval '10 minutes' and coalesce(last_started, '-infinity') < last_sent then
    insert into public.bridge_voice_kicks (reason, request_id, outcome) values (p_reason, p_request, 'skipped: a run is already on its way');
    return 'skipped: a run is already on its way';
  end if;
  select decrypted_secret into k from vault.decrypted_secrets where name = 'run_sheet_cron_key';
  if k is null then
    insert into public.bridge_voice_kicks (reason, request_id, outcome) values (p_reason, p_request, 'error: vault secret run_sheet_cron_key is missing');
    return 'error: no key';
  end if;
  rid := net.http_post(
    url := 'https://oqeodnonztzesiingrnt.supabase.co/functions/v1/refetch',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', k),
    body := jsonb_build_object('kind', 'voice', 'reason', p_reason),
    timeout_milliseconds := 10000);
  insert into public.bridge_voice_kicks (reason, request_id, net_id, outcome) values (p_reason, p_request, rid, 'sent');
  return 'sent';
end $$;

-- The event: a voice build is queued. Never blocks the insert: errors are logged and the sweep tries again.
create or replace function public.bridge_voice_on_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    if new.status = 'queued' then perform public.bridge_voice_kick('ready', new.id); end if;
  exception when others then
    insert into public.bridge_voice_kicks (reason, request_id, outcome) values ('trigger', new.id, 'error: ' || left(sqlerrm, 200));
  end;
  return new;
end $$;
drop trigger if exists bridge_voice_on_insert on public.build_requests;
create trigger bridge_voice_on_insert after insert on public.build_requests
  for each row execute function public.bridge_voice_on_insert();

-- The sweep: any queued request that has waited 15 minutes (a lost request, the end of quiet hours, a run that ended).
create or replace function public.bridge_voice_sweep() returns text
language plpgsql security definer set search_path = public as $$
declare r uuid;
begin
  select id into r from public.build_requests where status = 'queued' and created_at < now() - interval '15 minutes' order by created_at limit 1;
  if r is null then return 'nothing waiting'; end if;
  return public.bridge_voice_kick('sweep', r);
end $$;

revoke execute on function public.bridge_voice_kick(text, uuid), public.bridge_voice_sweep(), public.bridge_voice_on_insert() from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.bridge_voice_kick(text, uuid), public.bridge_voice_sweep(), public.bridge_voice_on_insert() from anon, authenticated;
    revoke all on public.bridge_voice_kicks from anon, authenticated;
  end if;
end $$;

do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.unschedule('bridge-voice-sweep') where exists (select 1 from cron.job where jobname = 'bridge-voice-sweep');
    perform cron.schedule('bridge-voice-sweep', '*/15 * * * *', 'select public.bridge_voice_sweep()');
  end if;
end $$;
