# 0103. Codex pictures of Stan on empty Runs screens, and a new home-screen icon

- **Date:** 2026-12-16
- **Status:** Proposed (draft pull request for Mike)
- **Stated by:** Mike, 16 Dec 2026, in the Alf project: "use your new superpowers to run a few updates to our fellowship, using codex to build. Implement them on their apps, i.e. have some fancy new imagery assets for Stan, and Simon where possible." Codex leads character art since Mike's bridge note 109dcde0 (16 Dec); Alf reviews Codex output himself (6b70e0de). Number reserved on the bridge, claim note ecce2549.

## Context
[0084](0084-stans-official-look.md) made the Fellowship suite's round Stan the official look, drew him in `js/stan.js` and left the 3D pictures out: 512 px crops from one sheet, with possible halos. It said they "can come in later for big, still spots". Codex job BDCF9B (16 Dec) drew new pictures from Stan's masters at full size, with no upscaling: a 2400×900 banner, three 1200×900 scenes with see-through backgrounds, a 1024 px icon and a 4 second idle loop. Alf checked them on navy and white and the icon at 48 px: on-model, clean edges. All the originals are kept in `assets/stan/codex/` with Codex's `NOTES.md`.

## Decision
- **Three empty Runs screens get a big picture of Stan** above the words, through `stanScene()` in `js/stan.js` (same contract as `stanSays`, so the bored-Stan game offer still works): **no runs yet** and **no runs for today or tomorrow** (Stan sitting with coffee and a folded map), **all done** (cheering by a chequered flag in a map pin), and **could not load runs while the phone is offline** (holding an unplugged cable; the red error line stays under it). Everywhere else he is still the drawn Stan, who can blink and talk.
- The phones load 600×450 WebP copies (`assets/stan/scenes/`, about 40 KB each), listed in `sw.js` so they show with no signal. Hidden with Stan switched off, like the drawn Stan.
- **Home-screen icon:** Codex's icon (Stan's head and map-pin antenna on navy, thin yellow ring) replaces Stan on yellow. `tools/make-icons.py` lays it on navy at every size; the maskable one shrinks it to 80% so round crops keep the ring. The icon still has no words (0033).
- **Not used in the app yet:** the banner and the idle loop (2 MB). They are for the hubs and a later sign-in screen if wanted.

## Consequences
- The scenes don't wear the Christmas costume ([0091](0091-seasonal-costumes.md)); the drawn Stan elsewhere still does until Boxing Day.
- People who installed the app keep the old icon until the phone refreshes it, as in 0084.
- If Mike prefers the old icon, revert only `icons/` and `tools/make-icons.py`; the scenes stand alone.
