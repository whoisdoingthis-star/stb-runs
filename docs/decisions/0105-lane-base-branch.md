# 0105. A lane job can name a base branch, and the lane builds it on that branch

- **Date:** 2026-12-16
- **Status:** Accepted (Mike merged it on 17 Dec; the database part is in `supabase/proposed-for-alf/` for Alf to apply)
- **Stated by:** Mike, 16 Dec 2026, in a Claude chat, choosing option 1 of Alf's question in bridge note 2697ece2. Number reserved for this build in the registry ([0086](0086-alf-runs-point.md)).

## Context
The bridge's cloud lane ([0087](0087-cloud-lane-on-github-actions.md)) starts every repository job on a fresh branch `bridge/<code>`, cut from main. A job that has to carry on from an earlier job's unfinished branch can't get it: the job's own Claude is not allowed to fetch or switch branches, and in Stan's lane it can't merge either. Jobs 512C54, AD9169, E3AA64 and 543727 were all held for this reason.

[0094](0094-lane-builders-merge-alf-keeps-lane-running.md) let Ollie's and Simon's builders merge an earlier branch themselves, and set aside "pre-merge earlier steps in the workflow" because the workflow didn't know which branch a job builds on. This decision gives the job a place to say so.

## Decision
1. **A job can name a base branch.** `bridge_jobs.base_branch` (empty by default). Alf fills it with the last argument of `bridge_dispatch(..., p_base_branch => 'bridge/AB12CD')`, and a session with `bridge_enqueue(..., p_base_branch => ...)`. Every existing call works unchanged.
2. **Only three kinds of name are accepted:** `bridge/<6 letters or digits>` (an earlier bridge job), `claude/<name>` (a Claude session's branch: letters and digits, in groups joined by a single `.`, `_` or `-`) and `voice-build/<request id>`. So `..`, a leading `-`, spaces, `refs/`, extra slashes, `.lock` and long names are all refused. The database refuses them when the job is queued, and the lane checks the same rule again.
3. **The lane prepares the branch, not the job.** Before the job's Claude starts, the lane fetches the base branch from the job's own repository and cuts `bridge/<code>` from it. If the name is refused, the branch isn't on the repository, or a non-repository job names one, the job ends **held**, with a plain reason, and Claude never starts.
4. **Nothing changes for a job without one.** It is cut from main and counted from main, as before.
5. **The job's Claude gets no new permissions.** It still can't fetch, check out or switch branches. Only the lane's own steps do that.
6. **The draft pull request still targets main.** Its text says which branch it was stacked on, and that the base should be merged first. "Built" means commits since the branch was cut, not since main, and the docs check judges only those commits.
7. **Ollie's and Simon's lanes.** Their checkouts keep no credentials, so Claude can't find a token in the folder. The lane's fetch fails there, and it uses the copy of the branch that the checkout fetched a moment earlier (`fetch-depth: 0` brings every branch). If the branch isn't in that copy, the job is held.
8. **The lane keeps its own script apart.** The lane copies `tools/cloud-lane.mjs` out of the working folder before anything else. A base branch that changes it therefore can't change how the job is claimed, stopped or recorded.

## Not chosen
- **Let the job's Claude fetch and switch:** network git for an unattended builder, which [0094](0094-lane-builders-merge-alf-keeps-lane-running.md) ruled out.
- **Any branch name:** the name comes from a database row. Three tight shapes cover every case so far, and keep anything odd away from git.
- **Target the pull request at the base branch:** a merge into an unfinished branch is easy to miss. Main stays the only target, and the text says what to merge first.

## Costs
NZ$0. This uses the same runner and the same minutes.

## Going live (Alf decides, a session does it)
1. Mike merges the lane change. It works before the column exists, and treats a missing column as no base branch.
2. Alf applies `supabase/proposed-for-alf/0105-lane-base-branch.sql`. It ends in `ROLLBACK`, a dry run; change the last line to `COMMIT` to apply. To undo it, use `0105-lane-base-branch-rollback.sql`, which also ends in `ROLLBACK`.
3. Re-queue the held jobs (512C54, AD9169, E3AA64, 543727) with their base branches.

## Correction, 17 Dec 2026
The 0105 SQL files re-created `bridge_enqueue` from `sql/schema.sql`, which had no Codex support: Codex had been added straight to the database on 16 Dec 2026 (the `codex` job type, a check that a codex job has a target, and a `codex` branch in `bridge_enqueue` that also tags the log line `[codex]`) and the repository never recorded it. Applying the files as first written would have overwritten the Codex branch. Alf's review found it before anything was applied; nothing was applied. `sql/schema.sql` and both proposed files now carry the database's own definitions (lesson L-023).

## Consequences
- A chain of steps can run back to back. Each step's pull request shows the earlier steps' commits too, until those are merged, so they are merged in order.
- Not yet proven on a real GitHub run: the fetch in Stan's lane, the fallback in Ollie's and Simon's lanes, and whether a stacked branch whose base changed workflow files can be pushed by the lane at all. The lane's token can't change workflow files.
