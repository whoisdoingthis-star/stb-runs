# 0116. A morning can be left out of Stan's analysis

- **Date:** 2026-12-30
- **Status:** Accepted
- **Stated by:** Mike, 30 Dec 2026, by voice: "tag them as exceptions and for Stan to not incorporate that into his analysis", then "I would probably write the whole delivery today off from the analysis because there was a lot of stopping and starting while I was waiting for some of the fixes and new functions to be folded in". How it is done is Claude's call. Number reserved on the bridge.

## Context
On 30 Dec Run 6 was delivered around several fixes. Lisa's phone lost ticks ([0115](0115-phones-keep-recent-runs.md)), so Mike ticked 15 of her stops within about 35 seconds from one spot, 180 m to 1.3 km from the letterboxes. The times, the pace and who did what are not a fair picture of a morning. The real times aren't known, so correcting the ticks ([0107](0107-corrections-replace-a-catch-up-tick.md)) would mean making them up.

## Decision
- The `left_out_days` setting lists delivery days not to learn from: `{ "YYYY-MM-DD": { why, by, at } }`. First entry: 30 Dec 2026.
- Those days don't count in Insights (DIFOT, on time, run times, streets, proof strength, kilometres, time at stops, the report card), the Day plan's usual times, the Morning watch's usual times, Stan's tips, each driver's usual pace and trend, or clean mornings. A streak carries across the day.
- On the day itself the end-of-shift card still shows the outcome, without a pace, trend point, tick quality or streak.
- Insights says which days are left out and why.
- Nothing recorded is changed. The ticks, times and names stay, and a complaint about that day is still answered from them.
- Where the letterboxes are is still learned from that day. Stopping and starting doesn't move a letterbox, and ticks more than 30 m from the usual spot are already ignored ([0039](0039-learned-letterbox.md)).

## Consequences
- It works on the past as well: taking a day off the list brings it back in full.
- It is a whole day, for every run and driver that day. One run on its own can't be left out yet.
- There's no button: a dispatcher asks Claude to add or remove a day.
- If a complaint comes in about one of the 15 stops, its record shows Mike's later time and place, not Lisa's delivery.
