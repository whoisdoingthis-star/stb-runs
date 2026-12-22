# 0092. Run-sheet fetch triggered by Supabase, retried until it works, with alerts

- **Date:** 2026-12-11
- **Status:** Accepted (Mike, voice, 11 Dec 2026: "whichever is more stable. But also, I'd like to get a notification if for any reason it doesn't work … or a retry. Just keep retrying.") Amended 22 Dec 2026 by [0112](0112-load-mismatches-with-a-note-from-2027.md): decision 1 (first try 20:27, at :12/:27/:42/:57), decision 2 (a totals mismatch is loaded with a note) and decision 6 (GitHub's backup not before 20:27).
- **Stated by:** Mike, 11 Dec 2026. Number reserved from the registry ([0086](0086-alf-runs-point.md)).

## Context
Lisa did Friday 11 Dec's run and Stan had no run sheets. The fetch itself was fine; it never ran. GitHub's own schedule was meant to start it 12 times an evening (every 15 minutes, 19:05 to 21:50 NZ). In December GitHub fired only one to three of those a night, often after 22:00 when the script deliberately does nothing. On 9 Dec none landed in time (Thursday's runs came in only because someone tapped Get Runs at 3:34am); on 10 Dec none fired at all. Nothing told anyone, because the alert was "the last attempt fails and GitHub emails you", and there was no last attempt. Lesson [L-021](../lessons.md).

## Decision
1. **Supabase's scheduler is the alarm clock.** `pg_cron` runs `run_sheet_tick()` at :05, :20, :35 and :50 every hour. It works out the NZ time itself (so daylight saving looks after itself) and acts only from 19:05 to 05:00: tomorrow's runs in the evening, today's runs after midnight.
2. **Keep retrying.** If the five runs aren't all in, it calls the `refetch` function (`pg_net`), which starts the same GitHub job with `scheduled=true`. Starting a job on request is reliable on GitHub; only its timed schedule isn't. A scheduled job is not forced: it skips if the runs are already in, and a sheet that isn't ready, a slow site or totals that don't add up are logged and tried again in 15 minutes, never a failed job. It stops trying once all five are in, or at 05:00.
3. **Tell Mike if it doesn't work.** At 21:30 (or the first try after it), if the runs still aren't in, once per delivery day:
   - Stan puts a notice on the board for Mike, with how many runs are in, the last thing the fetch said and "tap Get Runs" to do it now;
   - the **Run sheets alert** job starts and fails on purpose, so GitHub emails Mike ("Run failed: Run sheets for … aren't loaded yet").
   If they land later, Stan posts an all-clear on the board.
4. **Every attempt is recorded** in `fetch_attempts` (who started it, the outcome, what it said), so the alert can say why, and the history is there to look at (GIGO).
5. **The scheduler's calls prove themselves** with a key kept in Supabase's vault and checked inside the database (`run_sheet_cron_key_ok`), so it never leaves Supabase. Get Runs is unchanged: a signed-in family member, forced, replaces what's there and keeps ticks.
6. GitHub's own schedule stays as a backup only.

## Consequences
- `refetch` is deployed with *Verify JWT* off (the scheduler has no login); it checks every button call itself, as before.
- The alert email depends on GitHub's "failed workflow" emails being on for Mike's account (the dispatch token is his, so he is the job's actor). The notice board alert doesn't depend on anything outside Supabase. A proper email through Resend can follow once `RESEND_API_KEY` and `EMAIL_FROM` are set ([0065](0065-stans-school.md) is waiting on the same thing).
- Extra cost: none. pg_cron and pg_net are on the free plan; GitHub minutes on a public repository are free.
- How often it would have fired: since 25 Nov the runs were in by 21:30 on most nights; 9 and 10 Dec would have alerted.
