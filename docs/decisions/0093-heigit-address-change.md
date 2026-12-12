# 0093. The routing service moved to api.heigit.org

- **Date:** 2026-12-12
- **Status:** Accepted (built on Mike's behalf from his voice request of 11 Dec 2026; the bug was found by Claude during the Run 3 sequencing trial)
- **Stated by:** Mike, by voice, 11 Dec 2026. The voice builder cannot reach the bridge registry ([0086](0086-alf-runs-point.md)), so it took the next number in the folder; the bridge should record 0093.

## Context
HeiGIT shut off `api.openrouteservice.org` on 28 Sep 2026; it now answers HTTP 410 "Deprecated HeiGIT API URL". The `route` edge function ([0019](0019-driver-assistant.md)) still called it, so since late September Driver Assistant directions fell back to arrow-and-distance, address lookups failed, and the road-traced kilometres for runs ([0045](0045-kilometres.md)) could not be worked out.

## Decision
1. Change the base paths in `supabase/functions/route/index.ts`: geocoding is `https://api.heigit.org/pelias/v1/search`, directions are `https://api.heigit.org/openrouteservice/v2/directions/...`. Optimisation (`/vroom/v0`) is not used anywhere, so nothing changes there. `ORS_API_KEY` is unchanged.
2. **The function must be redeployed** in Supabase (editor, as in [setup](../setup.md)); until then nothing changes live.
3. **No `run_km` record is rewritten or deleted.** The builder has no database access, and Mike said not to touch them without him.

## Consequences
- Directions, address lookups and road kilometres work again once `route` is redeployed.
- A run whose estimate failed has either no `run_km` row (nothing was saved) or a row with `road_km` empty (straight line only, shown as "roughly"). The existing *Work out the rest* button fills both in, so nothing needs changing by hand. Mike decides whether to rework anything already stored.
- Not proven: the new addresses were not called from here (no key). The first directions request after redeploying is the test.
