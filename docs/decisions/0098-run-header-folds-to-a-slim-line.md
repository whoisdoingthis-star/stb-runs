# 0098. The run header folds to one slim line, with Stan still walking, shown to Mike first

- **Date:** 2026-12-15 (asked for by Mike by voice, 12 Dec 2026, 7am; built on his behalf by the voice-build agent, decision [0065](0065-voice-builds.md); signed off by Alf on Mike's behalf, decision [0093](0093-alf-signs-off-voice-builds.md), under Mike's approval order v2, bridge note c4fc1163, re-queue of held build 8a16bd62)
- **Status:** Accepted
- **Number:** reserved on the bridge (series `stb-decision`, ref 8a16bd62). An earlier attempt of this build used 0096; that number belongs to [Simon's lane check](0096-simon-build-runs-as-commonjs.md), so this record is 0098.

## Context
Mike: "Mike loves the header detail, but it takes screen space that belongs to the stop tiles." The header held the run name and date, GPS and sent status, the progress count, the order switch, Stan's walking strip ([0052](0052-walking-stan.md)) and Stan's suggestion cards ([0055](0055-stans-address-check.md)). He asked for it to collapse to one slim line such as "Run 3 · 12/69 · GPS ok · My order", open on a tap, fold itself back after a few seconds and when the driver scrolls or ticks, and fold Stan's cards into a small badge with a count. Guardrail (Mike): anything the driver must act on still shows in the slim line. Must keep (Mike, 7:02am): Stan's walking strip stays visible when folded, so he keeps walking and throwing a paper on every tick.

## Decision
1. **Folded is the normal state, for people the "Slim header" setting is on for.** The run screen opens folded. The top row is back, the slim line, search, menu; Stan's strip sits directly under it, and the green progress bar under that. The strip is never hidden, folded or open. For everyone else the header is exactly as it was.
2. **The slim line** reads `Run 3 · 12/69 · GPS ok · My order` (run, stops done of total, GPS, then the order in use when the run has a re-sequenced order). Tap it and the full header opens (name and date, status chips, items and finish time, the order switch, the run switch on joined runs, Stan's cards). The run switch may stay hidden until then.
3. **It folds back** after 8 seconds with no touch on the header, when the page scrolls 30 px or more since it opened, and when a stop is ticked. The 8 seconds restart on each touch, and it waits while the search box is being typed in. Tapping the run name folds it by hand.
4. **Never hidden in the slim line** (shown in the warning colour, and the line wraps rather than cutting off): GPS off, lost, unsupported or poor; ticks not yet sent ("3 to send"); a driver who can't tick yet ("Go on duty first", "Odometer first" or "Location is off"); and **an address-check card from Stan for the current or next stop** ("Stan: check 22 Marine Parade"), because it needs an answer before the driver gets there ([L-016](../lessons.md): Stan never hides what he found). The odometer, spares and location prompts and the Off duty questions are full-screen sheets that open over the run whatever the header is doing.
5. **Other suggestion cards** wait behind a small badge (🔎 and the count of the rest). Tapping the line or the badge opens the header and shows the cards. Stan still finds and ranks the same things.
6. **A per-driver setting, Mike only to begin with.** Nobody has seen this on a phone and it is the screen drivers use at 3am, so it ships behind a "Slim header" setting: on for Mike, off for everyone else. The on-list of people is in code (`SLIM_HEADER_FOR` in `js/runhead.js`, matched on first name), so it needs no database change; each phone can override it in ⚙ Settings → Slim header (On / Off). Mike looks on his own phone first and then turns it on for the others (add them to the list, or have them switch it on). That first look is the screen check; it is not a reason to hold.
7. **Not remembered between runs.** A new run screen always starts folded (when the setting is on). The rules are plain functions in `js/runhead.js`, tested in `test/runhead.mjs`.

## Decisions made on Mike's behalf
Alf signed these off on Mike's behalf (decision 0093, order c4fc1163):
- **8 seconds and 30 px** are "a few seconds" and "when the driver scrolls". Easy to change: `FOLD_AFTER_MS`, `FOLD_SCROLL_PX`. Always start folded.
- **GPS "poor" is worse than ±100 m.** The app had no accuracy threshold of its own, so 100 m is set once, as `POOR_GPS_M`. "Still looking for GPS" is not an alert; off, lost or unsupported are.
- **Must-act:** an address-check card for the current or next stop shows in orange in the slim line; any warning chip does too. The run switch may stay hidden until tapped.
- **Slim header setting, Mike only, kept in code**, with a device toggle to override it (point 6).

Made by the builder, on Alf's answers: the wording of "Odometer first" and "Location is off" for the cases of "Go on duty first"; "the next stop" means the first two stops not yet ticked, and Stan's cards only appear before a run is under way, so in practice these are the first two stops.

## Consequences
- Mike sees more tiles on screen on his phone; the cost is one extra tap to see the full header, the items count, the finish time or the order switch.
- Nobody else sees any change until Mike turns it on for them.
- **Not seen in a browser:** the build agent can't open the app. The layout, the wrap of the slim line at Mike's phone size and the fold timing were checked only through the logic tests. Mike's own phone is the first look.
- A card for a stop further on is behind the badge, so a driver who never taps it sees it less. They are suggestions; Stan finds the same things as before.
