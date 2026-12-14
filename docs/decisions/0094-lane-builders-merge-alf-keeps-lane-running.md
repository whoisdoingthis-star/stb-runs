# 0094. Lane builders can merge branches, and Alf keeps the cloud lane running

- **Date:** 2026-12-15
- **Status:** Accepted (Mike said yes on 15 Dec 2026 in a Claude Code chat; Alf approved, note 61d1f36b; merged in #12)
- **Stated by:** Mike, 15 Dec 2026. After three allowed jobs produced nothing, he was asked whether to add `git merge` to the Ollie and Simon builders and re-queue the jobs. He said: "Yes please, but incorporate Alf into this process, as its his remit to keep the show running". Number reserved from the registry ([0086](0086-alf-runs-point.md)).

## Context
On 15 Dec three jobs Mike had allowed at 9:30 am had sat queued for the whole morning. GitHub's hourly timer for the lane ([0087](0087-cloud-lane-on-github-actions.md)) had last fired at 10 pm the night before. The lane was then started by hand three times:

- **1A85C8** (Ollie, family money step 2) needed step 1 from `hub/10-family-money` first. Its builder had no `git merge`, so it stopped after a minute and changed nothing, yet the job was recorded as done.
- **560C4D** (Ollie, refresh draft PR #17 onto main) was held for the same reason.
- **AC9542** (Simon, Xero groundwork) was not claimed, because today's minutes cap was full. Each job books its whole 45 minutes, although the two above ran for one.

Neither builder could tell where to write its hold or summary, because the file paths were only in environment variables. Its tools cannot read those.

## Decision
1. **The Ollie and Simon builders may run `git merge`, `git show` and `git branch`.** The lane already fetches every branch (`fetch-depth: 0`), so a job can build on an earlier step's branch. They still have no push, no database key and no network git. The runner still pushes only `bridge/<code>` and opens a draft PR.
2. **The prompt names the hold and summary files**, so the builder never has to guess.
3. **Alf keeps the lane running.** This is his remit under [0086](0086-alf-runs-point.md), and the following are now part of his operations pass:
   - **Nothing built is not done.** A lane job that is recorded as done but has no branch or pull request is treated as held. Alf reads its summary and re-queues it, splits it, or rules on it.
   - **Held and failed lane jobs are his first stop.** He re-queues them with `requested_by = 'Alf'`, adding what the builder said was missing, or splits them as the builder suggests. Allows stay as in 0086: tier 3 still needs Mike's Allow.
   - **Stuck jobs.** A lane job still queued two hours after it was allowed is reported to Mike, with the reason: the daily cap, quiet hours, a paused bridge, or GitHub's timer not firing. Alf cannot start GitHub runs himself. A session with GitHub access can, as on 15 Dec.
   - **Changes to the lane itself** (its tool lists, briefs and checks) go to Alf first, as a `FOR ALF` note with the pull request. He reviews them against the plan and the hard stops, and Mike merges.
4. **Alf sets the daily caps from the work required** (Mike, 15 Dec: "Alf can decide based on work required"). He raises or lowers `bridge_caps` to fit the jobs actually queued and allowed, and posts a note saying why. On 15 Dec Mike's session raised the minutes cap from 300 to 360 for AC9542, and Alf decides from then on. Money is unchanged: the lane costs nothing extra (see Costs). If a cap would ever carry a cost, it goes back to Mike.

## Not chosen
- **Give the builders all of git:** a builder could rewrite history or reach the network. Merge, show and branch are enough to build on an earlier step.
- **Pre-merge earlier steps in the workflow:** this would need the workflow to know which branch each job builds on. The job's own words already say.
- **Let Alf start GitHub runs:** this would need a GitHub token in his routine. A Supabase-started fetch, as in [0092](0092-fetch-triggered-by-supabase.md), may come later for the lane.

## Costs
NZ$0. This uses the same Actions minutes and Claude subscription token as 0087.

## Consequences
- 1A85C8 and 560C4D can be re-queued and should now get past the merge. Alf decides how, and 560C4D is split as its builder suggested.
- A merge that conflicts is still the builder's to resolve or hold. The check scripts run on the result as before.
- The cap still counts booked minutes, not minutes used, so a few short failed jobs can fill a day. This is left for Mike to decide.
