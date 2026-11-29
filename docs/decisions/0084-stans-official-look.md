# 0084. Stan's official look: the round robot from the Fellowship asset suite

- **Date:** 2026-11-29
- **Status:** Accepted (pull request for Mike's review)
- **Stated by:** Mike, 29 Nov 2026, through Alf (bridge note 6d44aecb): a new official look for Stan, "round yellow body, 'Stan' on belly, map-pin antenna, cyan eyes, gold Z on back", replacing the egg head in [0033](0033-brand.md); the app should adopt it. Mike then said "Yes please" to starting the switch. Supersedes the drawing in 0033 (its rules on where Stan appears, the icon having no words, and the opening's length, sound and skip still stand).
- **Number:** first drafted as 0082 on 29 Nov 2026. Three drafts and [0082](0082-new-start-with-its-street.md) all took that number at once; 0082 merged first, so this record became 0084 (Mike approved the renumbering, 29 Nov). Mapping: Stan as a product 0083, Stan's official look 0084, Lisa's Claude on the bridge 0085.

## Context
Since 14 Nov Stan has been the egg-shaped head drawn in `js/stan.js` ([0033](0033-brand.md)). On 29 Nov Mike approved one look for each of the family's helpers (Alf, Simon, Stan, Ollie), made as a set: the *Fellowship asset suite* (claude.ai artifact HG1vBmb4w45ShNiSkhY9Pv, `stan/` folder). It holds 12 states of Stan as 3D pictures (PNG and WebP) and as SVG drawings, four head icons, the app icon, three animation samples and a `manifest.json` naming the states and their aliases (idle, success, paused, error, awaiting-approval). The rule from Alf: use these, don't make new art.

## Decision
- **One Stan, the suite's Stan.** `js/stan.js` now draws him from the suite's own SVG shapes and colours (round yellow body, dark belly signed **Stan**, dark screen face with cyan eyes, three-line grille, map-pin antenna, dark arms and legs with gold bands and cyan glowing ends). Nothing was redrawn: the shapes are copied, only split into parts so he can still move.
- **Same Stan behaviour as before.** Every screen still asks `stan({ pose })` for him. The poses map onto the suite's states: idle = neutral, wave = greeting (he still winks, as in 0033), point = pointing, hop = celebrating (arms up, happy eyes), bored = sleepy arms. He still blinks, bobs, lights his grille while he talks or guides (blue route, amber pointing, grey waiting), keeps still with "reduce motion", and Settings → Stan still hides him.
- **Small head** (the Assistant button, the idea button): the suite's head crop, the top of him with his face and antenna.
- **Logo:** the new Stan beside "Send The Boy" with the yellow swoosh, as before.
- **Opening:** the new Stan runs in with his satchel and jumps with his arm up, as in [0056](0056-opening-run-and-jump.md). His belly says **Stan** (the suite's look) instead of "Send The Boy".
- **Home-screen icon:** the suite's app icon, Stan on yellow, at every size (`tools/make-icons.py` sizes it). He sits inside the middle 80%, so round and squircle crops don't cut him.
- **The suite's files are kept in the repository** at `assets/stan/` (3D, SVG, icons, animations, manifest) for later use and for the Zalense hub. The phones don't download them: only the drawing in `js/stan.js` and the four icons are part of the app.
- **Not used yet:** the 3D pictures. They are crops from one generated sheet (512 px, possible edge halos, per the suite's notes), and the drawn Stan can blink, talk and wave where a picture can't. They can come in later for big, still spots if the family wants.

## Consequences
- Anyone who added the app to their home screen keeps the old icon until the phone refreshes it, or until they remove the app and add it again. The family guide says so.
- The suite's "Z on his back" only shows in the rear and working views, which the app doesn't use.
- The Paper Run game uses the new head as its sprite.
- The old egg drawing stays in the git history and in the suite's `stan-archive/` folder.
