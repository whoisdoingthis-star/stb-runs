# 0106. Magazines aren't held to the morning deadline

- **Date:** 2026-12-16
- **Status:** Accepted
- **Stated by:** Mike, 16 Dec 2026, in the Alf project: "the runs are showing as late / past deadline because the deliveries this evening were mags, which are excluded". Number reserved on the bridge (ref mags-deadline).

## Context
On the evening of Wed 16 Dec, Lisa ticked the NHG magazines left over on that morning's Run 6, Run 11 and Run 13 (about 4:50 to 5:25 pm). The finish time used for the deadline ([0028](0028-morning-watch.md)) was the last tick of any kind on the run, so Morning watch showed those runs as done about 11 hours late, the notice board's "This morning" said the same, and Insights counted the magazine stops as late in DIFOT. The newspapers on those runs had gone out in the morning.

## Decision
- **Only newspapers are held to the deadline**: a stop counts when any part of its publication is the Herald or the Sunday Star-Times, retail or not (NZH, NZHR, SST, SSTR, and combinations such as NZH+NHG). Magazines on their own (TVG, LIS, MC, WD, NHG, WW, AWZ, NZG, YHG…) don't count.
- The database works this out: `public.is_newspaper_pub()` and three new `run_progress` columns, `deadline_lines`, `deadline_done` and `deadline_last_tick`. `js/rows.js` mirrors the test (`isNewspaperPub`) and gives `deadlineComplete` and `deadlineFinishedAt`.
- **Morning watch** (Dispatch) and **This morning** (notice board) judge a run on its newspapers: it is done when every newspaper stop is dealt with, at the last newspaper tick. Closing the run later in Dispatch doesn't move that time. Magazines still to go don't make it "running late".
- **Insights**: a magazine stop that was delivered counts as on time in DIFOT, and a morning is timed on its newspaper ticks.
- A run with no newspapers at all (none so far) is judged as before, on every stop.

## Consequences
- The run itself still moves to History only when every stop, magazines included, is dealt with or it's closed: nothing changes for drivers.
- The duty clock's automatic Off duty still uses the whole run.
- If another paper is added later, add its code to `is_newspaper_pub` and `isNewspaperPub` together.
