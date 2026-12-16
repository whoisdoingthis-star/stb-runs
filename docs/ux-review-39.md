# UX review 2: 39 tips checked against STB

- **Date:** 17 Dec 2026
- **Asked by:** Mike (bridge note eb2b8b07, "ask alf UIUX-39"): check our builds against 39 UI/UX tips from four reels, rate each gap, and say what to adopt.
- **Calls made by:** Alf, reading `main` at 3baa8bb. Recorded here by the cloud lane, which also checked each call against the code ([decision 0108](decisions/0108-ux-39-tips-review.md)).
- **Follows:** the first review, [UX review](ux-review.md) (8 Nov 2026).

## Method
1. List the 39 tips (A core, B forms and clarity, C interaction and laws, D polish).
2. For each, find out whether STB already does it, with evidence: a file and line, or a [design guide](design.md) section. Line numbers are as of 3baa8bb and will drift.
3. For each gap, rate **value** (what it saves a driver or the dispatcher), **effort** and **fit** (does it suit an app used in the dark, one-handed, while driving, by people who are not programmers).
4. Call it **Adopt** (becomes a build standard now), **Later** (look at when next working there), **Skip**, or **Done** / **n/a**.
5. For each Adopt, one line answering "what do I do with this information?" Motion for its own sake is skipped: the app is used in the dark while driving, and reduced-motion users get none of it.

Adopting means the standard goes into the [design guide](design.md) now. Changing the screens to meet gaps 1 to 4 is a separate small job that waits for Mike's nod.

## The 39 tips

| Tip | STB status, with evidence | Call | Value / effort / fit | What do I do with this? |
|---|---|---|---|---|
| **A1** Main action visible while scrolling | Bottom bar `.actionbar`, fixed (`styles.css` 407; `js/app.js` 1838) | Done | | |
| **A2** One primary button per screen | One menu: [design guide](design.md) principle 4 | Done | | |
| **A3** Full total shown upfront | The day plan puts stops and time first | n/a | | |
| **A4** Show the result as settings change | Settings already apply at once | Later | | |
| **A5** Forgiving search | Run search and dispatch filters are a plain substring match (`js/app.js` 1802, 2434; `js/dispatch.js` 557, 1312). The "Find the address" sheet matches words in any order (`js/app.js` 2276) but not typos | **Adopt** | high / small / good | A driver in the dark mistypes "Luplou" and sees nothing. Make every search match words in any order, ignore case, punctuation and spacing, treat rd/road, st/street, ave/avenue, pl/place, cres/crescent, dr/drive as one word, and allow one wrong letter in words of five letters or more |
| **A6** Icons carry labels on key actions | Bar buttons carry words; icon-only buttons need an `aria-label` ([design guide](design.md), Icons) | Done | | |
| **A7** Check each field as it is filled | The odometer sheet checks and says the fix (`js/app.js` 836 to 837). Other forms check on save only | **Adopt** (standard only) | medium / none now / good | When building a form, check a field with a rule as it is filled or on leaving it, and again on save. No retrofit: the odometer sheet is fine as it is |
| **A8** Address autocomplete | "Find the address" suggests from the sheet's own lines (`js/app.js` 2276) | Done | | |
| **A9** Smart defaults | Night by default, Just me, and the like ([design guide](design.md), Themes) | Done | | |
| **A10** Recently viewed items | Not a pattern this job has | n/a | | |
| **B1** Main button in the same spot | Bottom bar, same place on every run screen | Done | | |
| **B2** Labels above inputs | Mostly labelled (`field()`, `js/dispatch.js` 1459, used by the Locations forms including the two order fields, 1471 to 1479). Placeholder-only: the policy form under Locations (details, from and to times, km/h, lat, lng, `js/dispatch.js` 1555 to 1568) and the People add row (name, email, temporary password, 1633 to 1636) | **Adopt** | medium / small / good | A placeholder vanishes when you type, so someone filling in the form forgets what a box was. Give every input a visible label above it; the placeholder is only an example |
| **B3** Errors say how to fix it | Odometer sheet: "Enter the number on the odometer first.", "That's lower than this morning's N. Check the number." (`js/app.js` 836 to 837) | Done | | |
| **B4** Keep scroll position on return to a list | `route()` always scrolls to the top (`js/app.js` 225). The run screen is covered by the NEXT tile and Next ↓ | Later | | Look at the dispatch lists after an edit when next working there |
| **B5** Progress on long tasks | Buttons read "Saving…" (`js/app.js` 1598) and, in dispatch, "Working it out…" (`js/dispatch.js` 820) | Done | | |
| **B6** Obvious selected states | `aria-pressed` segments (`styles.css` 118), solid DONE tiles | Done | | |
| **B7** Risky actions kept apart | Destructive rows last and red, confirm and Undo ([design guide](design.md), Sheet) | Done | | |
| **B8** Empty states teach | Stan scenes on empty Runs screens (`stanScene`, `js/app.js` 1219 to 1315) | Done | | |
| **B9** A greyed-out button says why | Mostly explained (the helper picker's hint, `js/app.js` 985). Not explained: "Save N runs" at zero shows only "Nothing selected" (`js/app.js` 1594 to 1596), and the setups button's reason is a `title` only (`js/app.js` 1143), which a phone never shows | **Adopt** | medium / small / good | A driver who can't press a button doesn't know whether it's broken. Put the reason in words beside any button that can't be pressed; a `title` alone doesn't count |
| **B10** Readable line length | No 65ch limit on reading pages (`learn/`, long paragraphs in dispatch on a laptop). Body line-height is 1.4 (`styles.css` 47) | **Adopt** | low to medium / tiny / good | Long lines are tiring. Set paragraphs of reading matter to `max-width: 65ch` and line-height about 1.5 to 1.6; never tiles or tables |
| **C1** Pulse to confirm an action registered | Vibration, sound and the green tile on a tick (`js/app.js` 2132 to 2133) | Done | | |
| **C2** Expand the same element into detail | Not now | Later | | |
| **C3** Crossfade icons on a state change | Motion for its own sake | Skip | | |
| **C4** Bounce at list ends | The phone already does it | Skip | | |
| **C5** Mask reveals | Motion for its own sake | Skip | | |
| **C6** Dim the rest to stage the focus | Sheets (`styles.css` 219) | Done | | |
| **C7** Fitts: big, close targets | 44, 48 and 56 px targets, thumb-reach bar ([design guide](design.md), Spacing and targets) | Done | | |
| **C8** Hick: fewer choices | One menu (principle 4) | Done | | |
| **C9** Doherty: respond in under 400 ms | A tick is pushed to the screen state and drawn at once, then sent after (`js/app.js` 2115 to 2139: `S.events.push`, `render()`; `addEvents` is not awaited) | Done | | |
| **D1** Toggle squash | Motion for its own sake | Skip | | |
| **D2** Hold to confirm risky actions | STB's rule is confirm plus Undo, which is kinder one-handed than a hold | Skip | | |
| **D3** Magnetic button | Motion for its own sake | Skip | | |
| **D4** Tab pill glides | Motion for its own sake | Skip | | |
| **D5** Skeleton morphs into content | A skeleton while runs load is worth looking at; the morph is not | Later | | |
| **D6** Button becomes its progress bar | Not now | Later | | |
| **D7** Menu opens from the tap point | Motion for its own sake | Skip | | |
| **D8** Search icon grows into the bar | Motion for its own sake | Skip | | |
| **D9** Tilt on swiped cards | Motion for its own sake | Skip | | |
| **D10** Liquid fill on like | Motion for its own sake | Skip | | |

## Alf's calls checked against the code
Checked on the branch built from `main` (3baa8bb). Every call stands except these corrections of fact; none changes a call.

| Alf's call | What the code says | Status |
|---|---|---|
| B2: the two order fields on Locations have placeholders only | They are inside `field('Stop number', …)` and `field('Order', …)` (`js/dispatch.js` 1473, 1479), so they have labels. The gap is the policy form (note, from and to times, km/h, lat, lng) and the People add row | **Not confirmed** for the order fields. The call (adopt) stands for the rest |
| B5: "Working it out…" | Only in dispatch (`js/dispatch.js` 820, 875, 905, 980), not the driver app | Evidence narrowed, call stands |
| B9: "Save N runs" at zero is not explained | At zero it reads "Nothing selected" (`js/app.js` 1596), which says what is missing but not what to do | Confirmed, with that detail |
| B10: no 65ch limit | None found in `styles.css` or `learn/learn.css` (body line-height is 1.4) | Confirmed |
| A5: plain substring match | Confirmed at the four places named. The "Find the address" sheet already matches words in any order | Confirmed |
| C9: tick shows at once, sent after | Confirmed in `tapMany` | Confirmed |
| Other "done" calls (A1, B1, A2, C8, A6, A8, A9, B3, B6, B7, B8, C1, C6, C7) | Found where Alf pointed, except that screens were not opened in a browser | Confirmed from the code only |

Not seen in a browser: nothing was run; this is a reading of the code.

## What happens next
- The five standards are in the [design guide](design.md) from today.
- Retrofitting gaps 1 to 4 (search, labels, reasons beside greyed buttons, line length) is a separate small job and waits for Mike's nod.
- "Later" items are looked at when next working in that area.
