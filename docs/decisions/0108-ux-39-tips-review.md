# 0108. Five UI/UX standards adopted from the 39-tip review

- **Date:** 2026-12-17
- **Status:** Accepted
- **Stated by:** Mike, 17 Dec 2026 (the ask, bridge note eb2b8b07, "ask alf UIUX-39": check our builds against 39 UI/UX tips, rate each gap, recommend adopt, later or skip, and record the calls). Alf made the calls, reading `main` at 3baa8bb. Number reserved on the bridge.

## Context
Mike asked for STB (the driver app and dispatch) to be checked against 39 tips from four reels. The full table, with evidence from the code and each call, is in [UX review 2](../ux-review-39.md). Most tips are already met. Motion-for-its-own-sake tips are skipped: the app is used in the dark while driving, and reduced-motion users get none of it. Hold-to-confirm is skipped because the rule is confirm plus Undo, which is kinder one-handed.

## Decision
These five become build standards in the [design guide](../design.md):
1. **Forgiving search (A5):** every search matches words in any order, ignores case, punctuation and spacing, treats street-type short forms as the same word (rd/road, st/street, ave/avenue, pl/place, cres/crescent, dr/drive), and allows one wrong letter in words of five letters or more.
2. **Labels (B2):** every input has a visible label above it; the placeholder is only an example.
3. **Reasons for greyed-out buttons (B9):** a button that can't be pressed has its reason in words beside it. A `title` alone doesn't count, because a phone never shows it.
4. **Line length (B10):** paragraphs of reading matter are `max-width: 65ch` with line-height about 1.5 to 1.6; never tiles or tables.
5. **Field checks (A7), standard only:** a field with a rule is checked as it is filled or on leaving it, and always again on save. No retrofit of the odometer sheet.

"Later": B4, A4, C2, D5, D6. "Skip": C3, C4, C5, D1, D2, D3, D4, D7, D8, D9, D10.

## Consequences
- The standards change now (design guide, "Before adding a screen or feature").
- Retrofitting gaps 1 to 4 on the existing screens is a **separate small job** and waits for Mike's nod.
- The cloud lane checked the calls against the code: one detail is **not confirmed**. The two order fields on the Locations form already have labels, so the B2 gap is the policy form and the People add row. Alf's call (adopt) is unchanged. See the page.
- Nothing changes on the phones, so there is no What's new card and no version bump.
