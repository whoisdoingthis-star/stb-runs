# 0096. The run header folds to one slim line, with Stan still walking

- **Date:** 2026-12-15 (asked for by Mike by voice, 12 Dec 2026, 7am; built on his behalf by the voice-build agent, decision [0065](0065-voice-builds.md))
- **Status:** Accepted

## Context
Mike: "Mike loves the header detail, but it takes screen space that belongs to the stop tiles." The header held the run name and date, GPS and sent status, the progress count, the order switch, Stan's walking strip ([0052](0052-walking-stan.md)) and Stan's suggestion cards ([0055](0055-stans-address-check.md)). He asked for it to collapse to one slim line such as "Run 3 · 12/69 · GPS ok · My order", open on a tap, fold itself back after a few seconds and when the driver scrolls or ticks, and fold Stan's cards into a small badge with a count. Guardrail (Mike): anything the driver must act on still shows in the slim line. Must keep (Mike, 7:02am): Stan's walking strip stays visible when folded, so he keeps walking and throwing a paper on every tick.

## Decision
1. **Folded is the normal state.** The run screen opens folded. The top row is back, the slim line, search, menu; Stan's strip sits directly under it, and the green progress bar under that. The strip is never hidden, folded or open.
2. **The slim line** reads `Run 3 · 12/69 · GPS ok · My order` (run, stops done of total, GPS, then the order in use when the run has a re-sequenced order). Tap it and the full header opens (name and date, status chips, items and finish time, the order switch, the run switch on joined runs, Stan's cards).
3. **It folds back** after 8 seconds with no touch on the header, when the page scrolls more than 30 px since it opened, and when a stop is ticked. The 8 seconds restart on each touch, and it waits while the search box is being typed in. Tapping the run name folds it by hand.
4. **Never hidden in the slim line** (shown in the warning colour, and the line wraps rather than cutting off): GPS off, weak, lost or poor (worse than ±100 m); ticks not yet sent ("3 to send"); and a driver who can't tick yet ("Go on duty first": not on duty, no start odometer, or location refused). The odometer, spares and location prompts, and the Off duty questions, are full-screen sheets that open over the run whatever the header is doing, so a fold can never hide them.
5. **Stan's suggestion cards** wait behind a small badge (🔎 and the count) on the slim line. Tapping the line or the badge opens the header and shows the cards. No suggestions, no badge. Stan still finds the same things and still ranks them the same; only where they sit has changed.
6. **Not remembered.** A new run screen always starts folded; there is no setting for it. The rules are plain functions in `js/runhead.js`, tested in `test/runhead.mjs`.

## Decisions made on Mike's behalf
- Eight seconds and 30 px are my picks for "a few seconds" and "when the driver scrolls" (long enough to read a card, short enough to get out of the way). Easy to change: `FOLD_AFTER_MS` and `FOLD_SCROLL_PX`.
- GPS counts as "poor" above ±100 m. "Still looking for GPS" is not an alert (nothing to do yet); off, lost or unsupported are.
- The header always starts folded, since Mike's reason is screen space for the tiles.
- The decision number was taken as the next free one (0096) because the bridge's number registry can't be reached from a voice build; if another branch has taken it, renumber this record.

## Consequences
- More tiles on screen on a phone. The cost is one extra tap to see the full header, the items count, the finish time or the order switch.
- Not seen in a browser: the build agent can't open the app. The layout, the wrap of the slim line at Mike's phone size, and the fold timing were checked only through the logic tests.
- A run that opens with Stan's cards waiting now shows them behind the badge, not above the stops, so a driver who never taps it sees them less. They are suggestions; the only change in what Stan finds is none.
