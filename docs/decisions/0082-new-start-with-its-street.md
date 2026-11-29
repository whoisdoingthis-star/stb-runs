# 0082. A brand-new address goes with its own street

- **Date:** 2026-11-30
- **Status:** Accepted
- **Stated by:** Mike, 30 Nov 2026, mid-run: a new delivery at 7 Masefield Street "appeared out of logical position" on Run 6 and he moved it by hand; he asked for Stan's sequence logic to be checked.

## Context
7 Masefield Street was a new start, in neither Mike's own order nor the usual order. An address new to both was placed right after the address before it on the sheet that the order knows ([0068](0068-returning-addresses-and-one-letterbox.md)). On the sheet it came after 59 Sale Street (and 59A Sale, also new), so it landed after 59 Sale, which Mike drives at another time, not with the rest of Masefield Street. [0074](0074-own-street-first.md) had fixed the same thing for addresses the usual order knows, but not for brand-new ones.

## Decision
An address new to both orders is placed, in this order of preference:
1. right after the sheet's previous known address, **if that is on its street** (as before);
2. else beside the house on its street (in the order being used) with the nearest number, keeping the block's direction;
3. else right after the sheet's previous known address (as before).

## Consequences
- Replayed on this morning's sheet and Mike's earlier order, 7 Masefield lands between 1B and 8 Masefield. Mike's own order already holds where he dragged it, so his drag stays.
- Addresses with no street in their key (old tests, demo data) behave exactly as before.
- Tests: `test/sequence.mjs` (the 7 Masefield case).
