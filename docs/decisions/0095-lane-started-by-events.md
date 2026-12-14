# 0095. Supabase starts the bridge's cloud lane when a job is ready

- **Date:** 2026-12-15
- **Status:** Accepted. Alf approved it with one change (a ceiling of 40 requests a day) and ruled go-live now, 15 Dec 2026 (note 1b9e0d01), under Mike's delegation (cce990ef).
- **Stated by:** Mike, 15 Dec 2026, in a Claude Code chat. He asked for an alternative to GitHub's timer, preferably event based. Offered this design, he said: "Yep build event trigger, have Alf review and consult, then Alf can decide on any changes or build". Number reserved from the registry ([0086](0086-alf-runs-point.md)).

## Context
The cloud lane ([0087](0087-cloud-lane-on-github-actions.md)) is meant to start from GitHub's hourly timer. On 14 and 15 Dec that timer went 13 hours without firing, so three jobs Mike had allowed sat queued all morning, until a session started the lane by hand. Each run also takes only one job, so three jobs needed three hand starts.

GitHub's timed schedules are best effort. Starting a workflow on request is reliable, which is what [0092](0092-fetch-triggered-by-supabase.md) already relies on for the run sheets. It uses `pg_net` to call the `refetch` function, which holds a GitHub token, with a key kept in the vault.

## Decision
1. **The lane is started by events in the database.** A trigger on `bridge_jobs` asks for one lane run when:
   - a lane job becomes ready, meaning it is queued, and allowed if it is tier 3; or
   - a lane job stops running while another is ready, so jobs follow one another without anyone starting them.
2. **A sweep catches anything the events miss.** `pg_cron` runs `bridge_lane_sweep()` every 15 minutes, and it starts the lane if a job is ready. That covers a lost request, 8 am after the quiet hours, a raised cap and an un-paused bridge.
3. **The runner still decides everything.**
   - `bridge_lane_ready()` copies the claim rules (paused, caps, tier 3 allowed, nothing already running in that lane) so that it doesn't send pointless requests. `bridge_claim_build` remains the only judge.
   - No request is sent from 1 am to 8 am NZ.
   - No new request is sent while an earlier one hasn't yet claimed a job, for up to 10 minutes.
   - At most 40 requests are sent a NZ day (Alf's change, 15 Dec), so a loop can't eat GitHub Actions minutes. Over it, the skip is logged and the sweep waits for the next day.
4. **The same pipe as 0092.** `bridge_lane_kick()` calls the `refetch` function with the vault key `run_sheet_cron_key`. The function has a new `kind: 'lane'`, which starts `cloud-lane.yml`, never forced, with the existing `GITHUB_DISPATCH_TOKEN`. No new secret.
5. **Every request is logged** in `bridge_lane_kicks`: why it was sent, for which job, the `pg_net` request id, and whether it was sent or skipped. Alf can see whether the lane was asked for and when.
6. **GitHub's hourly timer stays** as a last backup. Alf's 2-hour stuck-job rule ([0094](0094-lane-builders-merge-alf-keeps-lane-running.md)) is unchanged.

## Not chosen
- **Supabase Database Webhooks** (the dashboard feature): the same `pg_net` underneath, but they are set up by hand outside the schema, can't check readiness or quiet hours, and fire on every row change.
- **GitHub `repository_dispatch`:** it works the same way, but it would need a second event type in the workflow and a token with wider rights.
- **A self-hosted runner on the laptop:** the lane is meant to run with the laptop off ([0081](0081-cloud-lane-for-bridge-jobs.md)).
- **Raising GitHub's timer to every 15 minutes:** the timer is unreliable whatever its frequency.

## Costs
NZ$0. pg_net and pg_cron are on the free plan, and Actions minutes on a public repository are free. Runs that find nothing to do finish in about 20 seconds.

## Going live (Alf decides, a session does it)
1. Deploy the `refetch` function with its new `lane` branch. Verify JWT stays off, as in 0092.
2. Apply the "Bridge cloud lane, started by events" section of `sql/schema.sql` to the live database.
3. Check that `select public.bridge_lane_sweep();` returns `sent` or `nothing ready`, and that a GitHub run starts when a job is ready.

## Consequences
- A lane job starts within a minute of being allowed, and a queue of several jobs runs back to back without hand starts.
- Every job change now passes through the trigger. It never blocks the change, and its errors go to `bridge_lane_kicks`.
- The `refetch` function now serves three callers, so its token and vault key matter more. `GITHUB_DISPATCH_TOKEN` still reaches only stb-runs Actions.
