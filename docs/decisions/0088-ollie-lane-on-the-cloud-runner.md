# 0088. Ollie's lane runs on the same GitHub runner; Simon's waits for a repository

- **Date:** 2026-11-29
- **Status:** Accepted (Mike approved merging it, 29 Nov 2026, in Alf's project chat)
- **Stated by:** Mike, 29 Nov 2026, in Alf's project: "now on to the runners for Stan, Ollie and Simon so that Alf can run his automated processes and builds". Number reserved from the registry ([0086](0086-alf-runs-point.md)).

## Context
Alf hands work to Stan, Ollie and Simon through the bridge ([0086](0086-alf-runs-point.md)). Stan's lane already has a runner: the cloud lane on GitHub Actions ([0087](0087-cloud-lane-on-github-actions.md)), which claims with a plain call, lets Claude work with no database key, and records the result. Nothing claims Ollie's or Simon's jobs. A second runner design would mean two things to keep safe, so this reuses 0087.

Ollie's code is in the private **ollie** repository (her own Cloudflare Pages site). Simon (Inbox Triage) has **no GitHub repository**: his files live on Mike's laptop and in the project's shared files, and his back end is in the ollie Supabase project.

## Decision
1. **One runner, three lanes.** The cloud-lane workflow in stb-runs now looks at the cloud lane, then Stan's, then **Ollie's**, and takes at most one job a run, with the same kill switch, caps, quiet hours (1 am to 8 am NZ), watcher and public-log rules as 0087.
2. **Ollie's jobs are done in the ollie repository**, checked out beside stb-runs with a token that reaches **that repository only** (`OLLIE_REPO_TOKEN`, a fine-grained GitHub token: ollie, contents and pull requests, read and write). The token is never written to disk where Claude could read it, and Claude's own process never has it; the script uses it only to fetch, push the `bridge/<code>` branch and open a **draft** pull request in ollie. Cloudflare gives that branch its test link.
3. **Ollie's own rules apply.** Claude follows `tools/cloud-lane/runner-ollie.md`: ollie's `CLAUDE.md`, the genie rule, Lisa owns the design and *Make it live*; no database, workshop, Cloudflare or voice access. The runner checks the work itself with `tools/cloud-lane/check-ollie.sh` (her site build and tests).
4. **Ollie's jobs wait, unclaimed, until the token is added** (as every Claude job waits for the Claude key in 0087), so nothing is lost or held by mistake.
5. **Simon's lane is not served yet.** With no repository there is nothing for a runner to build in or open a pull request against, so Simon's jobs stay queued for a Simon chat session (`bridge_inbox('simon')`) until Mike decides where Simon's code should live.

## Not chosen
- **A workflow in the ollie repository itself:** it would need the bridge's server key and a Claude key copied into a second repository (two more places for the strongest key), and the private repository's Actions minutes are limited. Running from the public stb-runs costs no minutes and keeps the server key in one place.
- **A scheduled Claude session for Ollie's lane:** refused by its own safety check, exactly as the old cloud lane was ([L-020](../lessons.md)).
- **Holding Simon's jobs from the runner:** it would take them away from a Simon session that can do them.

## Costs
NZ$0. GitHub Actions minutes are free on the public stb-runs; Claude runs on the same subscription token as 0087 (`CLAUDE_CODE_OAUTH_TOKEN`, counted against Mike's Claude plan, not billed per use). An `ANTHROPIC_API_KEY` would be billed per use, so it is not the one to add.

## Consequences
- Alf's jobs for Ollie come back within the hour as a draft pull request with a test link, ready for Lisa.
- Mike adds one more secret to stb-runs (`OLLIE_REPO_TOKEN`), once.
- Simon's lane needs a decision on a repository before it can run unattended.
