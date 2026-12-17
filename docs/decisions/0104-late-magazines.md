# 0104. Late magazines roll to the next day or go on a Special run

- **Date:** 2026-12-16 (asked for by Mike in the Alf project, 16 Dec 2026: "the ability to have mags delivered outside of the normal cutoff time")
- **Status:** Proposed (draft pull request for Mike)
- **Number:** reserved on the bridge (series `stb-decision`, thread "Add late mag deliveries to Stan").

## Context
Mike: magazines sometimes can't be delivered by the normal cutoff (they arrive after the run has to leave). "They can either be rolled to deliver the next day, in which case they drop into the next run in their appropriate place, or, we roll to deliver at some later point of the day, in which case they become a 'special run', and can include mags from all Runs that become their own run."

The run sheets come from RouteSmart and are replaced whole whenever a sheet is read again, so anything written onto a run's tiles would be lost on the next fetch.

## Decision
1. **A late item, not an edited sheet.** A dispatcher marks one magazine late for a delivery day, from the runs they pick. That is one row in `late_items` with a copy of every address and how many copies it took off. The sheets are never changed; the app lays the late items over the runs whenever they are opened (`js/late.js` `applyLate`) and over each run's counts on the Runs page and Items to collect (`adjustSummary`). A sheet loaded again later still gets them.
2. **What counts as a magazine:** every publication except the Herald and the Sunday Star-Times (and their retail copies, NZHR and SSTR). Those come with the run.
3. **On the morning it missed,** the magazine comes off its tiles, which get an orange **LATE MAG** note saying where it went ("WD is late: it goes tomorrow (Tue 15 Dec)"). A tile left with nothing on it is not shown and doesn't count toward the run.
4. **Next day** (`next_day`): the magazine drops into **the same run the next day**. Where the address is on that day's sheet, it is added to its tile, marked "held over from Mon 14 Dec". Where it isn't, it becomes its own tile, placed with its street, so the usual order (and each person's own order) puts it in its usual place, by the same rules as a new address ([0068](0068-returning-addresses-and-one-letterbox.md), [0074](0074-own-street-first.md), [0082](0082-new-start-with-its-street.md)). "Next day" is the calendar day after.
5. **Special run** (`special`): the magazine from any or all of the day's runs becomes **one run of its own** the same day, route `SPECIAL1` (then `SPECIAL2`…), shown as "Special run". It is a real run with real tiles, so ticking, photos, closing and the run screen all work as on any run. Its tiles are in the order the runs were picked, and within each run in that run's usual order (else the sheet's); an address on two runs is one tile. Each tile says which run it came from.
6. **A driver does it directly** (Mike, 16 Dec 2026, on the draft: "a driver needs to be able to do that directly, using a reason code like an undeliverable, but maybe its own button"). Anyone on the list can mark a magazine late, in their own login, with a **reason code**: *Not at the depot*, *Came in after we left*, *Not enough copies* or *Other*. It can be the whole run or **just one stop** (not enough copies). **Undo** is for the person who did it or a dispatcher (row-level security); everyone sees them. Undo puts the magazine back on the runs and removes the Special run, unless something on it has been ticked, in which case the run stays and is closed as usual.
7. **A Special run is not where an address lives**: the address register (`register_address`) skips `SPECIAL…` routes, so an address keeps only its real runs.
8. **Where:** on a run, its own **Late mag** button in the bottom bar (only on a run that has a magazine on it today), also in the ⋯ menu; on a stop, **Problem → Magazine late** (that stop first, or the whole run). On the Runs page, **Late mags…** by each day's heading (today and later) covers all the day's runs. Each shows the magazines with copies and stops per run, the reason codes, ticks for which runs, and two buttons: *Deliver tomorrow* and *Special run later today*, plus what has already been moved, with who did it and Undo.

9. **Part of a stop delivered** (Mike, 17 Dec 2026, from Run 10 at 16 Crescent Hills Court, NZH and TVG: "select the sub delivered, then enforce a reason for the other non delivered… an option to roll it to later time or next day, or even for another driver to complete that day, regardless of subscription type"). On a tile with more than one paper, **Problem → Pick what was delivered** replaces the "Delivered fewer than" number: the driver ticks the papers that went in, and each one that didn't must have a **reason** (the same codes, plus *Ran out*, *Damaged or wet*, *Wrong paper*) and **what happens to it**: *Leave it* (not delivered), *Later today* (Special run), *Tomorrow* (same run), or *Another driver today* (a Special run for that driver, who gets a note on the board). Any paper, the Herald included. Save waits until every one has both (`partDelivery`).
10. **The delivery time doesn't move.** The record keeps the time of the stop's tick (one millisecond after it), so a paper that didn't go in never changes when the stop was delivered or whether it was on time. A paper sent on leaves the tile, so what is left was delivered in full (outcome *delivered*, with the reason); only one left undelivered makes it *short*.
11. **One Special run collects the day's late papers**, per driver it's handed to: a later stop joins the Special run already out today (unclosed, same driver or none) instead of starting another (`mergeIntoRun`). Undoing one takes only its copies off (`takeOutOfRun`).

## Decisions made by the builder (for Mike to change if wrong)
Alf accepted the three main ones for version 1 on 18 Dec 2026, after Mike handed the call to him: one magazine at a time, the dispatch board shows the sheet's own counts, and an open run doesn't update live. We'll look at them again once drivers have used it.

- A paper held over from yesterday is only delivered or not at a stop; it isn't sent on again from the part-delivered sheet.
- One magazine at a time (WD and TVG late on the same day = two late items). Each can go a different way.
- A magazine rolled to tomorrow that is late again tomorrow is not offered again; tomorrow's own copies are.
- The dispatch board (Overview, Runs & sheets, Morning watch) shows the sheet's own counts; the late item changes the driver app, the Runs page and Items to collect. The Special run shows on the dispatch board like any other run.
- Phones pick up a new late item when they next open or refresh the run (not live while a run is open).

## Consequences
- Late magazines are delivered without retyping a sheet, and come off and on again cleanly with Undo.
- Insights and the day plan see a Special run as one more run that day.
- Needs the `late_items` table and the `register_address` change applied to Supabase (in `sql/schema.sql`).
