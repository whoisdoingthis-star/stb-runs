# 0100. Cover runs, step 1: the record and the sums

- **Date:** 2026-12-16
- **Status:** Accepted. Alf's rulings dcd4f26c and 85097cb5 (15 Dec 2026) on Mike's cover-run request of 11 Dec 2026 (fb68f98e).
- **Stated by:** Mike (the request), Alf (the sign-off below). Number reserved from the registry ([0086](0086-alf-runs-point.md)); built by bridge job EDEABA, a re-run of D62AD3.

## Context
Sometimes someone other than a run's usual driver delivers it, or part of it. Mike wants those covers recorded, with how many papers, stops and kilometres they were. Mike applied the database part on 15 Dec 2026 as migration `cover_runs_0100` (bridge note e1081bf1). This step brings `sql/schema.sql` and the docs into line with it and adds the sums. There are no screens: the board screen and its *What's new* walk-through are step 2.

## Decision (Alf's sign-off, dcd4f26c)
1. **Original driver** is typed on the board and required. The board offers a pick-list of names used before (`driverPickList`).
2. **Part runs** are chosen by stop: the covered stops are picked one by one.
3. **Papers** = the sum of `qty` on the covered lines.
4. **Km** = the road km of the cover stretch from `run_km`, or the line km if the map gave no road figure.
5. **Step 1 loads a cover as its own run** (`load_mode = 'own'`).
6. **Combined into another run** (`'merge'`) waits for Stan's sequencing. It will add the cover's stops as one block where the driver puts it, at the end by default. The column accepts `'merge'` already; nothing uses it yet.

## Decided in the build (Stan's, for Mike to overrule)
- **Stops** = the number of covered lines (one tile per address), the same count the run uses.
- **Part-run km:** `run_km` holds one figure per whole run, not per stretch. A part run takes its share of the run's figure by stops (covered stops ÷ run stops). A whole run takes the figure as it is. It is an estimate; a measured stretch can replace it later without changing the table.
- No figure to go on (no `run_km` row): `km` is left empty, never guessed.

## Not chosen
- Working part-run km from the ticks between the first and last covered stop: needs the ticks and the map for every cover; too much for step 1, and ticks aren't there for a run not yet delivered.

## Step 2: the board screen (built by bridge job 322D62, 18 Dec 2026; request by Alf, basis dcd4f26c)
A **🔁 Cover a run** button on the Runs page opens a sheet: day (today to start), run (the routes Stan has), original driver (typed; names used before suggested), whole run or part of the run (stops ticked one by one). It shows papers, stops and km from `js/cover.js` before saving, and cannot save without the day, run and original driver (or with a part run that has no stops, or a run with no sheet that day). Saving writes one `cover_runs` row with `load_mode = 'own'`, then sets `cover_id` on the run and on the covered lines, through the app's own data layer and the tables' rules (`is_member`). No SQL was run and the schema is unchanged. If marking the run fails, the new cover row is taken back so nothing is half saved. The second load mode shows as "coming with Stan sequencing" and cannot be picked.
- **Km fallback (the step 1 review):** dcd4f26c says km comes from `run_km`, else line km. `run_km` already gives road km, else its `line_km`. No table holds a km per line or per stop (`run_lines` has none), so there is nothing further to fall back on: with no `run_km` row, km stays empty. Covered by `test/cover.mjs`.
- **For Mike to overrule:** the button sits on the Runs page for every signed-in person, not only drivers; a run with several covers keeps the latest on its `runs.cover_id`, while each line keeps its own; a cover can only be written for a run Stan has a sheet for (so the lines can be marked), and the pick-list of runs is those among the 60 latest.
- Not seen: the screen was not opened in a browser or at phone size in Night and big text (no browser in the job).

## Consequences
`cover_runs` and the `cover_id` columns on `runs` and `run_lines` are in `sql/schema.sql` exactly as live (re-runnable) and in [the data model](../data-model.md). `js/cover.js` holds the sums and `test/cover.mjs` tests them as part of `npm run check`. Step 1 changed nothing on screen; step 2 adds the screen and its *What's new* card.
