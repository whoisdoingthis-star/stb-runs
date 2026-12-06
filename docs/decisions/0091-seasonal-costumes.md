# 0091. Seasonal costumes: Stan dresses up with the Fellowship, starting with a Kiwi summer Christmas

- **Date:** 2026-12-06
- **Status:** Accepted (Mike, decision card in Alf's project, 6 Dec 2026: "Yes, wire in Kiwi summer look"; then "Can you roll them out now")
- **Stated by:** Mike, 6 Dec 2026. Number reserved from the registry ([0086](0086-alf-runs-point.md)).

## Context
Mike asked for the Fellowship (Alf, Simon, Stan and Ollie) to wear seasonal costumes, starting with Christmas, plus seasonal sayings. Christmas in New Zealand is summer, so he chose the "Kiwi summer Christmas" look from Alf's preview: a Santa cap, a pōhutukawa flower and one beach extra each (Stan's is jandals). Costumes sit on top of the official look ([0084](0084-stans-official-look.md)); nothing is redrawn.

## Decision
1. From **1 to 26 December, NZ time**, Stan wears a Santa cap over his map-pin antenna, a pōhutukawa flower and blue jandals, everywhere he is drawn (Runs page, cards, Assistant button, the opening, the logo, the game).
2. It goes away by itself after Boxing Day. On one phone, `localStorage fs-season = off` turns it off, and `= christmas` shows it out of season for testing. Settings → Stan off still hides Stan altogether.
3. Other seasons (New Year, Easter, Anzac poppy, Matariki, Halloween) are proposed in Alf's season calendar and need Mike's yes first.

## Consequences
- `js/stan.js` gains `stanSeason()` and the costume parts; nothing else changes about how Stan works.
- The home-screen icon is a picture file and stays as it is.
- A What's new card tells the family.
