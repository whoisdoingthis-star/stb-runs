# 0086. Alf runs point: one number registry, and jobs Alf hands straight to a build

- **Date:** 2026-11-29
- **Status:** Accepted (Mike said yes 29 Nov 2026; applied live the same day as migration `bridge_registry_dispatch_0086`)
- **Stated by:** Mike, 29 Nov 2026, in the Stan Build project chat: "This is a key responsibility for Alf, ensuring all builds and updates are run through him to catch build sequence decision numbers are unique. Can you start working on creating some automation between builds so that Alf can start picking this up directly and running point on each build without me needing to be the carrier? As long as its in the plan, he can do some low risk planning, builds, and tweaks directly with Ollie, Stan and Simon. Anything iffy bring to me please."

## Context
Alf (a Claude, head of operations for the Zalense builds) approves work for Stan, Ollie and Simon through the shared bridge notes ([0076](0076-bridge-shared-notes.md)). Two things don't work yet:

1. **Numbers clash.** On 29 Nov three draft pull requests and `main` all used STB decision 0082, because each session read "next free is 0082" from a note and took it ([lesson L-019](../lessons.md)). Nothing reserved a number; a note only reported one.
2. **Mike is the carrier.** A build only reads Alf's notes when a session happens to start, and nothing starts one. So Mike passes messages between Alf and each build.

The cloud lane ([0081](0081-cloud-lane-for-bridge-jobs.md)) was meant to run hand-offs, but its scheduled task is blocked by its own safety check at the claim step; Stan has proposed moving it to GitHub Actions (bridge notes b361430e and 4e170655, waiting on Mike).

## Decision
1. **One number registry, in the bridge.** Every numbered thing a build writes (an STB decision, an STB lesson, a Simon D-number, a bridge B-number…) belongs to a *series*. A session reserves its number **before** writing anything, with `bridge_reserve_number(series, build, title, ref)`. The database locks the series while it hands one out, so two sessions can never get the same number. Numbers are never handed out twice, even when the work is dropped (`bridge_number_mark(series, n, 'abandoned')`). If a session sees a higher number in its repository than the registry knows, it passes it in and the registry jumps past it. Alf adds each build's series once, with the highest number already in use (`bridge_number_series_add`). It starts with `stb-decision` (0082 used on main; 0083 to 0085 the three renumbered drafts; 0086 this record) and `stb-lesson` (L-019 this one). A Supabase migration that goes with a decision is named after the decision's number, so it needs no series of its own.
2. **A check in the repository, too.** `npm run check` and GitHub's checks fail if two decision records share a number, so a clash that slips past the registry can't be merged.
3. **Alf dispatches; the build picks it up.** Alf calls `bridge_dispatch(build, title, request, tier, plan_ref, numbers)`. The job goes into the bridge queue in that build's own lane (`stan`, `ollie` or `simon`), with any numbers it needs already reserved, and a note tagged `alf` + the build appears by itself. A build sees its work two ways:
   - **its runner**, when it has one, claims the next job with `bridge_claim_build(build, runner)` (one at a time per build, inside the shared daily caps and the kill switch), checks `bridge_build_should_stop(job)` between steps, and ends with `bridge_build_finish(job, status, summary, …)`. The result becomes a note to Alf by itself;
   - **every session**, at its start, after `bridge_notes_for(array['alf','<build>'])`, reads `bridge_inbox('<build>')` and takes what is waiting the same way.
4. **Every dispatch names its plan item** (`plan_ref`: an approved decision note, a decision number, or Mike's own message). No plan item, no dispatch: it goes to Mike first. This is Mike's "as long as it's in the plan".
5. **Three risk tiers, checked by the database as well as by Alf:**
   - **Tier 1, plan or check:** read-only checks, reports, written plans and designs. Alf sends it; it runs.
   - **Tier 2, in-plan build or tweak:** a change on a branch ending in a **draft pull request**, with the build's own checks passing. Nothing merged, published, applied to the live database or paid for. Alf sends it; it runs. Going live stays where it is today (Mike merges, or Lisa says "make it live" for Ollie).
   - **Tier 3, iffy, Mike decides:** money or anything that could cost (credits included), live records or live database functions and schedules, secrets, keys and passwords, sign-ins and Google prompts, sending email or messages, deleting, merging or going live, new services or integrations, customer details, and anything not in the plan. The job waits for Mike's Allow (`bridge_allow(code)`, given only on Mike's own words in a chat), and a `FOR MIKE` note goes to Alf's list. **Unanswered in 7 days means no:** the job is cancelled.
   - **The database raises a job to tier 3 by itself** when its title or request uses words like those above, whatever tier Alf gave it. A false alarm costs Mike a tap; a miss could cost much more.
6. **The audit trail.** Every dispatch, claim, finish, Allow and cancel is a line in `bridge_job_log`; every dispatch and result is a note tagged `alf` + the build; `bridge_dispatch_audit(days)` lists what Alf sent, at which tier, from which plan item, with which numbers, whether Mike allowed it, and how it ended. Alf posts a weekly summary of it to Mike.
7. **The runners (step 2, each needs its own yes):**
   - **Stan:** the GitHub Actions runner Stan has already proposed for the cloud lane (note b361430e), extended to claim the `stan` lane too. It needs Mike's choice in note 4e170655 and is best done after the Supabase secret key is rotated.
   - **Ollie and Simon:** the same small workflow in their own repositories, built by their own sessions after Alf approves it.
   - **Until then:** every session picks up its inbox at the start, as above. Nothing is lost, it just waits for the next session.

## Not chosen
- **A note saying "next free is N"** (what we had): it reports a number but reserves nothing, so parallel sessions take the same one. That is how 0082 clashed four times.
- **One number series for every build:** each repository already has its own numbering; renumbering them all would break every link for no gain.
- **Letting Alf merge or publish in-plan builds:** Mike asked for low-risk work without him, and going live on the family's phones isn't low-risk. It can be widened later, by a new decision, once the audit shows how dispatched work goes.
- **Trusting Alf's tier alone:** Alf and every other session reach the database through the same connector, so the database can't tell who is calling. The wording check, the plan item, the caps, the kill switch and the audit are what keep it honest.

## How it was built (29 Nov 2026, on a branch)
1. `sql/schema.sql`: tables `bridge_number_series` and `bridge_numbers`; functions `bridge_number_series_add`, `bridge_reserve_number`, `bridge_number_mark`, `bridge_numbers_for`; `bridge_jobs` gets `build`, `tier`, `dispatched_by`, `plan_ref`, `title` and `numbers`, and lanes `stan`, `ollie`, `simon`; functions `bridge_dispatch`, `bridge_inbox`, `bridge_claim_build`, `bridge_build_should_stop`, `bridge_build_finish`, `bridge_dispatch_audit`; build results become notes to Alf. All server only (lesson L-015).
2. `tools/check-docs.mjs`: two decision records may not share a number.
3. `test/sql.mjs`: numbers never clash, jump past unreserved ones and are never re-issued; dispatch needs a plan item; jobs stay in their build's lane, one at a time; risky wording becomes tier 3 and waits for Mike; unanswered means no; the kill switch stops every lane; results reach Alf; the audit lists it all.
4. **Applied live on 29 Nov 2026** after Mike's yes, as migration `bridge_registry_dispatch_0086`. Straight after, none of the new functions could be called with the public key or by app users (checked as in L-015), and a dispatch, claim, finish and a tier 3 job were run on live inside a transaction that was rolled back.

## Consequences
- Decision and lesson numbers come from one place; a clash fails the checks before it can merge.
- Alf can hand in-plan, low-risk work straight to a build, and the build's result comes straight back to Alf. Mike sees only tier 3 items, on Alf's list, and the weekly audit.
- Builds without a runner still wait for their next session; the runners are step 2.
- Every dispatched job counts against the shared daily caps (20 jobs, 300 minutes), since it's one Claude plan.
