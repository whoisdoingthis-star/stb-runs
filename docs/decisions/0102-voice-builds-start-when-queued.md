# 0102. Voice builds start when queued

- **Date:** 2026-12-15
- **Status:** Proposed. Alf applies the SQL and deploys the function; nothing is live yet.
- **Stated by:** Alf, 15 Dec 2026, bridge job 9597E5 (plan item 450faa0b), after his ruling on the FOR ALF note about queued voice builds. Number reserved from the registry ([0086](0086-alf-runs-point.md)). It extends [0095](0095-lane-started-by-events.md).

## Context
`voice-build.yml` is meant to run every 10 minutes ([0065](0065-voice-builds.md)). GitHub's timed schedules are best effort: it ran only at 14 Dec 19:22 and 15 Dec 15:27 and 18:37 NZ, so voice builds 0946685a, 77fec50a and 2879d8be sat queued. Starting a workflow on request is reliable, and 0095 already does that for the cloud lane.

## Decision
1. **A new kind, `voice`.** `bridge_voice_kick()` calls the `refetch` function with the vault key `run_sheet_cron_key`, as `bridge_lane_kick()` does. The function starts `voice-build.yml`, never forced, with the existing `GITHUB_DISPATCH_TOKEN`. No new secret or permission.
2. **Two ways in.** A trigger on `build_requests` inserts (status queued) asks for a run at once. `pg_cron` runs `bridge_voice_sweep()` every 15 minutes and asks for one if any queued request is older than 15 minutes.
3. **Quiet hours kept.** No request is sent from 1 am to 8 am NZ ([0065](0065-voice-builds.md)); the workflow checks the hours again itself. The first sweep after 8 am picks up what waited.
4. **No double dispatch.** Nothing is sent while a request is `running`, nor for 10 minutes after one was sent unless a build has started since. The workflow's own `concurrency` group is the last guard. At most 40 a NZ day, as for the lane.
5. **Every request is logged** in `bridge_voice_kicks` (sent, or skipped with why). It is a separate table so voice requests don't use up the lane's 40 or its "already on its way" check.
6. **Written as a proposal.** The SQL is in `supabase/proposed-for-alf/0102-voice-build-kick.sql` with `0102-dry-run.sql`, which runs it in a transaction and rolls back. It was not run against the database. The timer in `voice-build.yml` stays as a backup.

## Not chosen
- **Reusing `bridge_lane_kicks`:** its caps and in-flight check would make voice and lane requests block each other.
- **Raising GitHub's timer rate:** unreliable at any rate.

## Consequences
- A voice build starts within a minute of being queued, outside quiet hours. NZ$0.
- The `refetch` function serves a fourth caller; its token and key matter slightly more.
- `tools/voice-kick.mjs` holds the same rule as the SQL so `test/voicekick.mjs` can test it. Both must change together.
- Not checked: the SQL was never run (no database access here), so the dry run is the first real test.
