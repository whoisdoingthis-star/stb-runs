// Supabase Edge Function: starts the run-sheet fetch on GitHub.
//
// Two callers (decision 0092):
//   1. The "Get Runs" button. A signed-in family member asks for a fetch; this
//      checks they're on the family list, then starts the GitHub job, forced,
//      so it replaces what's there (ticks are kept).
//   2. Supabase's own scheduler (pg_cron -> run_sheet_tick()), every 15 minutes
//      in the evening until tomorrow's runs are in. It proves itself with the
//      x-cron-key header, which is checked against the database
//      (run_sheet_cron_key_ok), so the key never leaves Supabase. kind 'fetch'
//      starts a normal (not forced) fetch; kind 'alert' starts the
//      "Run sheets alert" job, which fails on purpose so GitHub emails Mike.
//   3. The bridge (decision 0095): bridge_lane_kick() sends kind 'lane', with the
//      same key, when a cloud-lane job is ready. That starts the "Bridge cloud
//      lane" workflow once.
//   4. Voice builds (decision 0102): bridge_voice_kick() sends kind 'voice', the same way, when a voice build is
//      queued or has waited 15 minutes. That starts the "Voice builds" workflow once.
//
// Deployed with "Verify JWT" off: the cron call has no login. Button calls are
// still checked below (a valid login that is on the family list).
//
// Needs one secret (Supabase -> Edge Functions -> Secrets):
//   GITHUB_DISPATCH_TOKEN  a fine-grained GitHub token for the stb-runs repo
//                          with "Actions: Read and write" and nothing else.

import { createClient } from 'jsr:@supabase/supabase-js@2';

const REPO = Deno.env.get('GITHUB_REPO') ?? 'whoisdoingthis-star/stb-runs';
const FETCH = 'fetch-run-sheets.yml';
const ALERT = 'fetch-alert.yml';
const LANE = 'cloud-lane.yml';
const VOICE = 'voice-build.yml';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const isDate = (d: unknown) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);

async function dispatch(workflow: string, inputs: Record<string, string>) {
  const token = Deno.env.get('GITHUB_DISPATCH_TOKEN');
  if (!token) return reply(500, { error: 'GITHUB_DISPATCH_TOKEN is not set in Supabase.' });
  const gh = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${workflow}/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'stb-runs-refetch',
    },
    body: JSON.stringify({ ref: 'main', inputs }),
  });
  if (gh.status !== 204) return reply(502, { error: `GitHub refused the request (${gh.status}). ${(await gh.text()).slice(0, 200)}` });
  return null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const body = await req.json().catch(() => ({}));

    // 2. Supabase's scheduler.
    const cronKey = req.headers.get('x-cron-key');
    if (cronKey) {
      const { data: ok } = await admin.rpc('run_sheet_cron_key_ok', { k: cronKey });
      if (ok !== true) return reply(403, { error: 'Bad cron key.' });
      // kind 'lane' (decision 0095): the bridge has a cloud-lane job ready, so start one lane run. Never forced: the
      // runner keeps its own quiet hours, caps and kill switch.
      if (body.kind === 'lane') {
        const failLane = await dispatch(LANE, { force: 'false' });
        return failLane ?? reply(200, { ok: true, kind: 'lane' });
      }
      // kind 'voice' (decision 0102): a voice build is queued, or one has waited 15 minutes. Starts "Voice builds" once,
      // never forced: the workflow keeps its own quiet hours (0065) and one-at-a-time rule.
      if (body.kind === 'voice') {
        const failVoice = await dispatch(VOICE, { force: 'false' });
        return failVoice ?? reply(200, { ok: true, kind: 'voice' });
      }
      if (!isDate(body.date)) return reply(400, { error: 'date is required.' });
      const fail = body.kind === 'alert'
        ? await dispatch(ALERT, { target_date: body.date, reason: String(body.reason ?? '').slice(0, 300) })
        : await dispatch(FETCH, { target_date: body.date, scheduled: 'true' });
      return fail ?? reply(200, { ok: true, kind: body.kind ?? 'fetch', date: body.date });
    }

    // 1. The Get Runs button.
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: { user }, error } = await admin.auth.getUser(jwt);
    if (error || !user) return reply(401, { error: 'Sign in first.' });
    const { data: member } = await admin.from('members').select('display_name').ilike('email', user.email ?? '').maybeSingle();
    if (!member) return reply(403, { error: 'This login is not on the family list.' });

    const date = body.date ?? '';
    if (date && !isDate(date)) return reply(400, { error: 'Date must look like 2026-11-09.' });
    const fail = await dispatch(FETCH, { target_date: date || '' });
    return fail ?? reply(200, { ok: true, by: member.display_name, date: date || 'tomorrow' });
  } catch (e) {
    return reply(500, { error: String(e) });
  }
});
