# 0112. Run sheets load from 8:27pm, and a totals mismatch loads with a note for the team

- **Date:** 2026-12-22
- **Status:** Accepted
- **Stated by:** Mike, 22 Dec 2026, chat with Alf: "Add anyway, with a comment or note for the team", then "Have Stan load anyway, but let's update the timing to load at 8.27pm each evening." (bridge notes with ref ceced80a). Number 0112 reserved on the bridge for job 9057E6. Amends [0092](0092-fetch-triggered-by-supabase.md).

## Context
For Sat 19 Dec HOWICK13 was out by one paper (key report 40, sheet 39). The fetch refused it, was started 40 more times overnight, and it was loaded by hand at 2:57am. A run that is one paper out is far more use loaded, with someone counting at the depot, than not there.

## Decision
1. **A totals mismatch is loaded.** When every run is there, for the right day, and was read in full, a run whose totals don't match is saved like the others (`source = 'auto'`), with the parser's checks kept on the run (`runs.checks`). Scheduled and Get Runs fetches alike; the job ends OK.
2. **Still not loaded:** a sheet for the wrong day, a missing run, or a sheet that can't be read (a line the parser couldn't read, a delivery page it skipped, no total line, or no addresses). These are retried as before. (The builder's reading of "can't be read"; the totals check itself is unchanged.)
3. **Recorded** in `fetch_attempts` as `loaded_with_mismatch`, with the route, check label, report figure and sheet figure. The only other reader of `outcome`, `run_sheet_tick()`, looks just for `alert` and `all_clear`, so it is unaffected.
4. **A note for the whole team** (`notices.to_names` empty), from Stan, posted by the database when that row is written (trigger `run_sheet_mismatch_note`), so it works at any hour. For example: "HOWICK13 for Sat 19 Dec is loaded, but the totals are out: NZH report says 40, the sheet has 39. Check your count at the depot." The same run with the same figures on the same day is never noted twice, even after the note is taken down. A run whose figures change gets a new note.
5. **Timing.** First try 20:27 NZ, then every 15 minutes until 05:00 while runs are missing: `run_sheet_tick()` starts at 20:27 and pg_cron runs it at :12, :27, :42 and :57. The fetch script's own window is now 20:27 to 22:00, which holds GitHub's backup schedule to the same start. Get Runs works at any time.
6. **Unchanged:** the 21:30 alert (the first try after 21:30 is now 21:42), the all-clear, and 0110's rule that a hand-loaded run counts.

## Which points of 0092 this amends
- Decision 1: tries are at :12, :27, :42 and :57, from **20:27** (was :05, :20, :35, :50 from 19:05).
- Decision 2: totals that don't add up are **loaded with a note**, no longer retried.
- Decision 6: GitHub's own schedule stays a backup, and can't load before 20:27.
- It also replaces the rule from [0002](0002-parse-by-position.md) that a run which doesn't add up is never loaded automatically.

## Consequences
- A wrong total can now reach the phones. The note and the app's existing marks (run ⋯ menu → **Sheet checks**; Dispatch's sheet table and *Needs attention*) are how it is seen. No new screens.
- A manual upload still asks "Save anyway?".
- The database part is offered in `supabase/proposed-for-alf/0112-fetch-at-2027-and-mismatch-note.sql`, which covers 0110's file, with a rollback file. **Apply it before merging:** the old fetcher carries on as before with it in place, while the new fetcher without it would load a mismatch and leave no note.
- The GitHub workflow's cron (`5,20,35,50 6-8` UTC) was not changed (the builder can't edit workflow files). The script's window enforces 20:27; in winter only two of its tries (20:35, 20:50) now fall inside it, and Supabase's scheduler is the main trigger anyway.
