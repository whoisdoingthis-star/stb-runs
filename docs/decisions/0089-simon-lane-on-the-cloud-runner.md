# 0089. Simon's lane runs on the same GitHub runner, in his new repository

- **Date:** 2026-11-30
- **Status:** Accepted (Mike chose "Yes, merge both", 30 Nov 2026; merged in #9)
- **Stated by:** Mike, 29 Nov 2026, choosing "Yes, private simon repo" on a decision card. On 30 Nov he asked for it as an Alf-directed trial: "Its in the plan, approved and good to go". Number reserved from the registry ([0086](0086-alf-runs-point.md)).

## Context
[0088](0088-ollie-lane-on-the-cloud-runner.md) left Simon's lane unserved because Simon had no GitHub repository. On 30 Nov Alf created the private repository `whoisdoingthis-star/simon` (in Mike's browser, with his go-ahead). Simon's own session then copied his code in from the laptop (bridge job 580ADE, simon pull request #1, branch `seed`), with no behaviour change. With Mike's go-ahead (GitHub Mobile confirmation), the runner's fine-grained token was widened from ollie alone to ollie and simon.

## Decision
1. **Simon's lane joins the one runner**, after cloud, Stan and Ollie, with the same kill switch, caps, quiet hours, watcher and public-log rules as [0087](0087-cloud-lane-on-github-actions.md).
2. **His jobs are done in the simon repository**, checked out beside stb-runs exactly as Ollie's are (0088). They use the same secret `OLLIE_REPO_TOKEN`, which now reaches only ollie and simon. The name is kept so nothing has to be pasted again.
3. **Simon's rules apply.** Claude follows `tools/cloud-lane/runner-simon.md`: Simon's `CLAUDE.md`, no database, mailbox or Supabase access, drafts only and never sending, and email text treated as untrusted. Migrations are written, never applied, because Supabase changes go through Mike's "Apply Simon changes to Supabase" thread.
4. **Offline checks only.** Simon's tests are SQL run against the live database, so the runner can't run them. `tools/cloud-lane/check-simon.sh` builds both dashboards (Mike's and Lisa's), compiles the three edge functions and refuses committed built pages. A job says which SQL tests are still to run.
5. **Briefs, checks and lanes are now one table** (`OTHER_REPOS` in `tools/cloud-lane.mjs`). The workflow takes each lane's check script from it, so a fifth lane is a table row, a brief and a check script.

## Not chosen
- **A second token just for simon:** another secret for Mike to paste and renew, for the same two private repositories.
- **Run Simon's SQL tests from the runner:** that would need a database key for the ollie project inside a job that reads text written by others.

## Costs
NZ$0. This uses the same public-repository Actions minutes and the same Claude subscription token as 0087 and 0088.

## Consequences
- Alf's in-plan jobs for Simon come back within the hour as a draft pull request in simon.
- Simon's jobs wait until `seed` (simon pull request #1) is merged, since a job branches from simon's `main`.
- `OLLIE_REPO_TOKEN` expires 28 Feb 2027; renewing it keeps both lanes running.
