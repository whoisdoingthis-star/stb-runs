# 0113. Using another driver's order for a run

- **Date:** 2026-12-30
- **Status:** Accepted
- **Stated by:** Mike, 30 Dec 2026, by voice: "on the runs I can pick other drivers' sequences"; urgent, built straight away; "pick for that run only, but have that ability" (to keep it). Number reserved on the bridge.

## Context
Everyone has their own order for a run ([0054](0054-own-order-for-everyone.md)), but nobody could deliver in someone else's without moving every tile. The database already lets family members read each other's orders (`person_sequences`), so nothing changes there. Mike's reason: he and Lisa sometimes share a run (Run 6 that morning), and on the same order one can start at each end and they meet in the middle.

## Decision
- The order switch gets a third button, **Others…**. It lists everyone else with a saved order for that run, and the usual order for someone who has their own. It shows only when there is something to pick.
- **This run only** is the default. **Until I change it** opens that route in the person's latest order each day. "Have that ability" was read as this option.
- Every driver has it, not only Mike (Claude's call: it changes only the phone it's used on).
- The order is copied when picked, so tiles don't jump mid-run if its owner moves something.
- **Nobody's saved order changes.** Tiles can't be dragged, and Stan's address check has no *Move it*, while someone else's order is on.
- An address their order doesn't know goes where the usual order has it, as for your own.
- Run 8's fixed building layout is left out.

## Consequences
- The choice is kept on the phone (`js/orderpick.js`), not in the database: it doesn't follow a person to another phone, and dispatch doesn't see whose order was used. The held "Try a shorter order" build, which records the order driven, can add that.
- With no signal, the list is what the phone last saw.
