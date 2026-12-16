# 0107. A correction can replace a catch-up tick made away from the address

- **Date:** 2026-12-16
- **Status:** Accepted
- **Stated by:** Mike, 16 Dec 2026, in the Alf project, answering whether to correct two late Herald ticks: "Correct the times", then "Check GPS tags for the late ticks and it should support them being closing off, rather than ticks at location late". Number reserved on the bridge (ref mags-deadline).

## Context
After [0106](0106-magazines-not-held-to-deadline.md), Run 6 and Run 13 of Wed 16 Dec still showed about 2 h 40 min late, each because of one Herald stop ticked at 8:41 and 8:42 am: 65 Picton Street (Run 6) and 31 Griggs Road (Run 13). Both ticks were made from the same spot, about 12.9 km and 9.5 km from those addresses (by their learned letterbox positions), a minute apart: the run being closed off afterwards, not a paper delivered late at the door.

Corrections ([0037](0037-ask-before-unticking.md)) add a record and never rewrite one. But a stop's state is its latest tick by time, so a correction could only ever move a time later, never earlier.

## Decision
- A dispatcher's correction record (`method = 'correction'`) can name the tap it **replaces** (`tap_events.replaces`). The replaced tap stays in `tap_events`, untouched; the view `tap_events_current` leaves it out, and everything that reads ticks (stop state, run progress and times, letterbox positions, the complaints register, Insights, the phones) reads that view.
- Only a dispatcher's correction can replace a tap (insert policy). Corrections are still added by hand, on a dispatcher's say-so, with the reason in `reason`.
- A catch-up tick is corrected only when its GPS shows it was made away from the address. If the GPS puts it at the door, the late time stands.
- **The two corrections made (16 Dec 2026, at Mike's request):** 65 Picton Street to 4:52:00 am, between its neighbours on the sheet (71 Picton Street 4:51:46 am, 39 Picton Street 4:52:16 am); 31 Griggs Road to 6:24:00 am, just before the first recorded tick on Run 13 (6:24:16 am), as it is the first stop on the sheet. Neither carries GPS. The original 8:41:02 and 8:42:16 am taps are kept and named in each correction's `reason`.

## Consequences
- Run 6 now finishes its papers at 5:38 am (on time) and Run 13 at 6:56 am (56 min late, a real finish).
- The 31 Griggs Road time is placed by the sheet order, not seen: Run 13's finish doesn't depend on it.
- To undo a correction, add another correction; never delete one.
