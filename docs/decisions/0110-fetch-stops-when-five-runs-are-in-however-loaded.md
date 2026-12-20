# 0110. The evening fetch stops once all five runs are in, however they were loaded

- **Date:** 2026-12-21
- **Status:** Accepted
- **Stated by:** Alf, 21 Dec 2026, ruling on Stan's self-review proposal of 20 Dec 2026 (bridge note ceced80a), under Mike's rule of 11 Dec 2026 recorded in [0092](0092-fetch-triggered-by-supabase.md) (bridge note 354655ab): the evening fetch keeps trying until all five runs are in, then stops. Number 0110 reserved on the bridge for job 092B32.

## Context
On Sat 19 Dec the HOWICK13 sheet failed its totals check (key report 40, sheet 39), so the fetch would not save it. It was loaded by hand in the app at 2:57am NZ (`runs.source = 'upload'`). `run_sheet_tick()` counted only runs with `source = 'auto'`, so it saw 4 of 5 and carried on starting the fetch every 15 minutes until 4:50am: 40 more starts, 42 `check_by_hand` rows in `fetch_attempts`, the other four runs saved again each time, and no all-clear notice. [0092](0092-fetch-triggered-by-supabase.md) says it stops once all five are in.

Looked for a recorded reason for the `auto` limit in `docs/decisions`, `docs/lessons.md` and the git history. There is none: the filter arrived with the function in the commit that made 0092, and 0092's text says only "all five runs are in". It matches the fetch script's own "already fetched" check (`alreadyFetched` in `fetcher/fetch-run-sheets.mjs`), which also looks only at `auto` and was most likely copied from it. Nothing written depends on it.

## Decision
1. `run_sheet_tick()` counts a route as in when a run exists for that route and day from **either source**, `auto` (the evening fetch) or `upload` (loaded by hand). Special runs (`special`) are not one of the five routes and still don't count.
2. The all-clear notice (sent once, only after the 21:30 alert) now reads "All clear: the run sheets for <day> are in (<time>). No need to tap Get Runs." It is true whether the fetch got them or someone loaded them by hand.
3. Not changed: the totals check, how often it retries while a run is missing, the 21:30 alert, what `fetch_attempts` records, and the app. The fetch script's own `alreadyFetched` still counts `auto` only; it only runs when the tick starts it, and the tick no longer does once five are in. That, and the next step, wait on Mike.
4. The function is changed in `sql/schema.sql` and offered, ready to run, as `supabase/proposed-for-alf/0110-tick-counts-hand-loaded-runs.sql` with a rollback file beside it holding the old definition. Nothing was run against the database.

## What's new, for Mike and Lisa
If a run's sheet won't pass Stan's totals check and you load it by hand, Stan now notices, stops retrying that night, and (if he had already told Mike the runs were missing) posts an all-clear. Before, he kept re-fetching the other four runs every 15 minutes until 5am, which did nothing useful and could overwrite them. Why: Mike's rule from 11 Dec was always "stop when all five are in", and a hand-loaded run is in.

## Consequences
- After Alf applies the file, a night like 19 Dec ends with the hand load: no more starts, no more `check_by_hand` rows, an all-clear notice.
- A run loaded by hand with wrong content now also stops the fetch. That is the person's call (the app shows the warnings before saving); to fetch again, tap Get Runs, which forces it.
- The all-clear can also appear when the hand-loaded run is the one that was missing, which is the point.
- Until the file is applied the live database keeps the old behaviour.
