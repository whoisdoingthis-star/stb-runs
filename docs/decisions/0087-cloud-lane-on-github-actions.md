# 0087. The bridge's cloud lane runs on GitHub Actions, and picks up Alf's jobs for Stan

- **Date:** 2026-11-29
- **Status:** Accepted (Mike chose "Yes, move it" on a decision card, 29 Nov 2026)
- **Stated by:** Mike, 29 Nov 2026, choosing "Yes, move it" for Stan's proposal (bridge notes 590cb238, b361430e, and the FOR MIKE note 4e170655): move the cloud lane to GitHub Actions, pause the scheduled task *STB bridge cloud lane*, and cancel the queued test ping A1B529. Number reserved from the registry ([0086](0086-alf-runs-point.md)).

## Context
The cloud lane ([0081](0081-cloud-lane-for-bridge-jobs.md)) ran as a cloud scheduled task that started a fresh Claude session three times a day. From 28 Nov every run was refused at its first write, `bridge_claim_cloud()`: the session's own safety check judged an unattended run writing to a live database as unwanted, before the call reached Supabase. Rewording the task's instructions twice didn't help, and repository allow rules aren't applied in a two-repository project. So ping A1B529 waited from 28 Nov and the lane did nothing ([lesson L-020](../lessons.md)).

Alf's dispatch ([0086](0086-alf-runs-point.md)) also needs a runner for Stan's lane, so jobs Alf hands to Stan don't wait for the next chat.

Voice builds ([0065](0065-voice-builds.md)) already run Claude from GitHub Actions: the claim and finish are plain calls from a small script, and Claude only works in the middle, with no database key.

## Decision
1. **The cloud lane runs from a GitHub Actions workflow** (`.github/workflows/cloud-lane.yml`, script `tools/cloud-lane.mjs`, instructions for Claude in `tools/cloud-lane/runner.md`). Each run:
   1. **claims** one job with a plain call to the bridge's own function: `bridge_claim_cloud()` for the cloud lane, then `bridge_claim_build('stan', 'github')` for Stan's lane. No AI is involved, so nothing can refuse it. The kill switch, one-at-a-time and the daily caps work exactly as before, because they live in those functions;
   2. **runs Claude** with the job and a narrow list of tools: for `cloud:stb-runs` and Stan's jobs, the repository (read, edit, run the checks, commit) on a `bridge/<code>` branch; for `cloud:web`, reading the web only. Claude gets **no database key**, can't push, and has no Google, mail or messaging. A watcher asks the bridge every minute and stops Claude if the job is cancelled or the bridge is paused; the job's own minute limit is a hard stop;
   3. **runs the checks itself**, pushes any work to `bridge/<code>` and opens a **draft** pull request (never merged, never `main`);
   4. **records the result** with the bridge's own finish function (`bridge_cloud_finish` or `bridge_build_finish`), so the result note appears by itself (to Alf, for Stan's jobs).
2. **Pings need no Claude:** a ping is answered "Pong from the cloud lane on GitHub Actions." straight from the script.
3. **What the GitHub runner can't do, it holds with a reason, not a guess:** `cloud:google` (needs Mike's Google connectors) and `cloud:planbench` (another repository) are held, saying to do them in a chat session. Claude holds a job itself when it needs live records, a secret, money, sending, merging or anything unclear.
4. **When it runs:** every hour at 41 minutes past, except 1 am to 8 am NZ while the paper runs are on (as voice builds). An hour with nothing waiting is a couple of database reads and no Claude at all, so it costs nothing; that is why it can check hourly instead of three times a day. **On demand:** *Run workflow* on the *Bridge cloud lane* page under Actions in stb-runs, or any Claude session with GitHub access starts it. *(Hourly made by Claude on Mike's behalf: Mike asked for "less frequent checks" to save his Claude usage, and an empty check no longer uses any.)*
5. **The scheduled task *STB bridge cloud lane* is paused** (29 Nov, Mike's OK), not deleted, so it can be switched back on. Ping A1B529 was cancelled.
6. **Public logs:** the repository is public, so the workflow prints only job codes, lanes and statuses: never the request, Claude's output or a secret. The job and Claude's output stay on the runner (in an ignored `bridge-job/` folder) and go back to the bridge.
7. **Costs:** GitHub Actions minutes are free on a public repository. Claude runs only when a job needs it, on the same Claude key the voice builds use, within the bridge's daily caps (cloud lane 8 jobs and 120 minutes, both lanes 20 jobs and 300 minutes).

## Waiting on Mike
- **The Claude key.** The repository has no Claude key in its secrets yet (`CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY`; the voice builds wait on the same one). Until it's added, pings and holds run, and every job that needs Claude **stays queued**, unclaimed, so nothing is lost. Adding a key is a secret and a sign-in, so it is Mike's: a FOR MIKE note went to Alf. Best done after the Supabase secret key is rotated (the workflow uses `SUPABASE_SERVICE_ROLE_KEY`, as the voice builds do).

## Not chosen
- **Keep the scheduled task and reword it again:** tried twice; the refusal is about an unattended session writing to a live database, which no wording changes.
- **A new database function for the runner:** not needed. The existing claim and finish functions already allow the server key, and Mike asked for no change to live bridge functions.
- **Give Claude the database key** so it could check in and record its own steps: the key would sit in the same process as text written by others. The script does the database calls; Claude never sees the key. So there are no step checkpoints; a job that runs out of time is recorded as timed out with its work kept on its branch.
- **A GitHub job with a Claude key was "not chosen" in 0081** because of cost per run and public logs. Now an empty check costs nothing, a job uses the same Claude plan either way, and the logs print nothing from the job.

## How it was built (29 Nov 2026)
- `tools/cloud-lane.mjs` (claim, should-stop, finish) and `test/cloudlane.mjs` (pings, which jobs run where, holds, how each ending is recorded, which finish function each lane uses).
- `.github/workflows/cloud-lane.yml`, `tools/cloud-lane/runner.md`, `docs/runbook.md`.
- No database change.
- Tested end to end on live from this branch (29 Nov, a temporary trigger, since removed): ping 18A6B0 was claimed and recorded done ("Pong from the cloud lane on GitHub Actions.") within a second; a `cloud:google` test job, 2D3A5C, was claimed and held with its reason, and its result note appeared under `cloud`. The public log showed only codes, lanes and statuses. A first run found the script loading `build-queue.mjs`, which ran the voice builds' own command; fixed before the test. **Not proven yet:** a job that runs Claude, since the repository has no Claude key.

## Consequences
- The cloud lane works again, without the laptop and without a chat session, and Alf's jobs for Stan are picked up within the hour.
- Jobs that need Claude wait until Mike adds the key; pings and holds already run.
- Google and planbench jobs no longer run unattended; they are held for a chat session.
