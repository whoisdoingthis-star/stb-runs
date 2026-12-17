# Architecture

```mermaid
flowchart LR
  RS[RouteSmart Optimize] -- PDF report --> F[Evening fetch<br/>GitHub Actions]
  F -- runs, addresses, PDF --> DB[(Supabase<br/>Postgres + Storage)]
  P[Phones<br/>web app on GitHub Pages] -- sign in, read runs,<br/>taps, photos --> DB
  DB -- live updates --> P
  P -- Get Runs --> EF[Edge Function<br/>refetch] -- start job --> F
  P -- manual PDF upload<br/>parsed on the phone --> DB
```

## Pieces
| Piece | Where | What it does |
|---|---|---|
| Web app | `index.html`, `js/`, hosted on GitHub Pages | Everything the family sees. Static files, no build step. Works offline once opened (`sw.js`). |
| Parser | `js/parser.js` | Reads the PDF by text position (pdf.js), builds one tile per address, checks totals, matches Key Report items (a continuation page takes its route from the number printed at its foot, which is never read as a row). The same code runs on the phone and in the fetcher. |
| Forgiving search | `js/match.js` | One pure matcher behind every search box: run search, "Find the address" sheet, and the Dispatch complaints and address filters. Words in any order; case, punctuation and spacing ignored; rd/road, st/street, ave/avenue, pl/place, cres/crescent, dr/drive the same; one wrong letter allowed in words of five letters or more. The list's own order is kept, except "Find the address", which puts exact matches before typo matches. Tests: `test/match.mjs`. Decision 0108 (on another branch, not in main yet). |
| Evening fetch | `fetcher/fetch-run-sheets.mjs`, `.github/workflows/fetch-run-sheets.yml` | Started by Supabase's scheduler (`run_sheet_tick()`, [0092](decisions/0092-fetch-triggered-by-supabase.md)) every 15 minutes from 19:05 to 05:00 NZ until all five runs are in; GitHub's own schedule is a backup. Signs in to RouteSmart in a hidden browser, requests the report, parses and checks it, saves each run, stores the PDF, and records the outcome in `fetch_attempts`. |
| Fetch watch | `run_sheet_tick()` (pg_cron), `.github/workflows/fetch-alert.yml` | At 21:30 NZ, if the runs still aren't in: a notice to Mike on Stan's board and a deliberately failing "Run sheets alert" job, so GitHub emails him. All-clear notice if they land later. |
| Dispatch dashboard | `js/dispatch.js` (`#/dispatch`, short address `/dispatch/`), maps from OpenStreetMap via Leaflet (`vendor/leaflet`) | Address register, locations, policies, users. Loaded only when opened, so drivers' phones never download it. |
| User admin | `supabase/functions/admin-users/index.ts` | Dispatcher-only: create logins with a temporary password, set passwords, change access, switch people off and on. |
| Get Runs | `supabase/functions/refetch/index.ts` | Checks the caller is a family member, then starts the evening-fetch job for the chosen date (forced, so it replaces what's there). Also takes the scheduler's calls (`x-cron-key`, checked in the database) to start a normal fetch or the alert job. |
| Database | Supabase project `stb-runs` (Sydney), `sql/schema.sql` | Runs, addresses, taps, custom orders, door codes, photos. Row-level security limits everything to the members list. See [data model](data-model.md). |
| Live updates | Supabase Realtime | Taps, order changes and replaced sheets reach every open phone within a second or two. |

## Key behaviours
- **Replacing a sheet** (re-fetch or re-upload of the same route and day): the old addresses are read, the new ones written, then the run row is updated last with the list of changes. Phones watching the run reload when the row changes, so the new addresses are already there. Ticks are kept because they attach to the address, not the sheet line.
- **Offline**: taps queue on the phone (local storage) and send when there's signal. GPS is attached when a fix arrives (within 15 s).
- **App updates**: the service worker always checks the server first (bypassing the phone's 10-minute cache) and reloads the app when a new version takes over (not in the middle of a run: it offers a Reload button).
- **Demo mode**: with an empty `config.js` the app runs with no server; everything stays on the phone. Used for testing and the demo artifact.

## Secrets (never in the repository)
| Secret | Lives in | Used by |
|---|---|---|
| `ROUTESMART_USERNAME`, `ROUTESMART_PASSWORD` | GitHub Actions secrets | Evening fetch |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | GitHub Actions secrets | Evening fetch (writes runs) |
| `GITHUB_DISPATCH_TOKEN` | Supabase Edge Function secrets | Get Runs (fine-grained token: stb-runs only, Actions read/write) |
| Publishable key | `config.js` (public by design) | The app; the database rules are what protect the data |
