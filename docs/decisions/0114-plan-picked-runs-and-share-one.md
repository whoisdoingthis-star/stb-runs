# 0114. The day plan: pick the runs, and two drivers can share one

- **Date:** 2026-12-30
- **Status:** Accepted
- **Stated by:** Mike, 30 Dec 2026, by voice: "have the ability to pick the runs that you want to make a plan for, so for example, this morning is Lisa and I both doing run 6. And then having Stan do the plan based on that." On sharing: start "from opposite ends and work our way towards the middle". Number reserved on the bridge.

## Context
The day plan ([0040](0040-day-plan.md)) always covered every run loaded for the day and gave each run to one driver. With one run left and two drivers it failed. Two people sharing a run on their own orders cross over each other.

## Decision
- **Runs to plan for:** a tick per run. Finished runs start unticked. *Who* is Stan's choice, a driver, or two drivers sharing.
- **Sharing:** both follow one stop order. One reads it from the top, the other from the bottom. The order and who starts at the top can be chosen; otherwise it is the order of the driver who has done the run most, and they start at the top.
- **When there are more drivers than runs**, Stan suggests sharing. Three can't share a run; the plan says who has nothing to do.
- **Shared runs come last** for both drivers, so they are on it at the same time.
- **Time:** if one takes 50 minutes alone and the other 60, together they take about 27. Each folds for their own part.
- **On the phones** the shared order goes on by itself when the run is opened, unless that driver has already ticked a stop on it; then a card offers it. It uses the order picker ([0113](0113-use-another-drivers-order.md)), so nobody's own order changes. The order travels inside the plan: no database change.
- Run 8 keeps its fixed layout and can't be shared.

## Consequences
- The shared time is worked out, not measured. Mornings when a run was shared also look quicker in its history, which will make later plans for it optimistic. If sharing becomes common, those mornings should be left out of the run's usual time.
- The plan doesn't know which stops of a part-done run are already ticked: it plans the whole run.
- A plan made on a phone with no saved orders falls back to the sheet's order, and says so.
