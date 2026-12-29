# Decisions

One short record per decision. Never deleted; a reversed decision gets a new record that supersedes it.

| # | Decision | Date | Status |
|---|---|---|---|
| 0001 | [Static web app, no build step](0001-static-web-app.md) | 2026-11-06 | Accepted |
| 0002 | [Read the PDF by text position and check every total](0002-parse-by-position.md) | 2026-11-06 | Accepted |
| 0003 | [One tile per address](0003-one-tile-per-address.md) | 2026-11-07 | Accepted |
| 0004 | [GPS per tap is for sequencing, not proof of delivery](0004-gps-for-sequencing.md) | 2026-11-07 | Accepted |
| 0005 | [Supabase for data, login and live updates](0005-supabase.md) | 2026-11-07 | Accepted |
| 0006 | [Evening fetch on GitHub Actions](0006-evening-fetch-github-actions.md) | 2026-11-08 | Accepted |
| 0007 | [Get Runs button via an Edge Function](0007-get-runs-edge-function.md) | 2026-11-08 | Accepted |
| 0008 | [Delivery photos for disputed complaints](0008-delivery-photos.md) | 2026-11-08 | Accepted |
| 0009 | [Docs as code](0009-docs-as-code.md) | 2026-11-08 | Accepted |
| 0010 | [Public repository, no secrets in it](0010-public-repository.md) | 2026-11-08 | Accepted (revisit for STB) |
| 0011 | [Known security shortcuts during the PoC](0011-known-security-shortcuts.md) | 2026-11-08 | Accepted (temporary) |
| 0012 | [Locations: groups, operating locations, service locations](0012-dispatch-location-model.md) | 2026-11-08 | Accepted |
| 0013 | [Roles enforced by the database; temporary passwords instead of email invites](0013-roles-enforced-by-database.md) | 2026-11-08 | Accepted (revisit for STB) |
| 0014 | [Adopt parts of the STB governance baseline v0.5](0014-governance-baseline.md) | 2026-11-09 | Accepted |
| 0015 | [Closing a paper run adds paper ticks, it doesn't mark the run done](0015-closing-paper-runs.md) | 2026-11-09 | Accepted |
| 0016 | [Opening animation: once a day, silent unless switched on](0016-opening-animation.md) | 2026-11-10 | Accepted (partly superseded by 0017, 0018) |
| 0017 | [Opening: a soft note and a twinkle for each stop](0017-opening-notes-per-stop.md) | 2026-11-10 | Accepted |
| 0018 | [Opening plays every time the app is opened, except on a run](0018-opening-every-open.md) | 2026-11-10 | Accepted |
| 0019 | [Driver Assistant: our own voice guidance, routed by OpenRouteService](0019-driver-assistant.md) | 2026-11-12 | Accepted |
| 0020 | [On Duty, My runs and a shift timeline with no gaps](0020-on-duty-and-shifts.md) | 2026-11-12 | Accepted |
| 0021 | [Stan in the app: the face of help and good news, used sparingly](0021-stan.md) | 2026-11-12 | Accepted |
| 0022 | [Stan on empty screens and in Dispatch](0022-stan-empty-screens.md) | 2026-11-12 | Accepted |
| 0023 | [Stan's own voice, made on the phone](0023-stan-voice.md) | 2026-11-12 | Accepted |
| 0024 | [Chat with Stan: an ideas register the family fills by talking to him](0024-chat-with-stan.md) | 2026-11-12 | Accepted |
| 0025 | [People's icons: pick a robot or upload a photo](0025-avatars.md) | 2026-11-13 | Accepted |
| 0026 | [A run on the map in Dispatch, and Ping](0026-run-map-and-ping.md) | 2026-11-13 | Accepted |
| 0027 | [A delivery report for any dates, to send as a PDF](0027-delivery-report.md) | 2026-11-13 | Accepted |
| 0028 | [Morning watch, proof on demand and first-day photos: what a run owner needs to see](0028-morning-watch.md) | 2026-11-13 | Accepted |
| 0029 | [The delivery report keeps the complaint and our record apart](0029-clearer-delivery-report.md) | 2026-11-14 | Accepted (changes the layout in [0027](0027-delivery-report.md)) |
| 0030 | [A photo's own time can stand as the delivery record](0030-photo-time-is-proof.md) | 2026-11-14 | Accepted |
| 0031 | [A dispatcher can keep their own order too](0031-own-order-for-dispatchers.md) | 2026-11-14 | Accepted (extends the own-order rule of 11 Nov 2026) |
| 0032 | [Stan's new look](0032-stan-new-look.md) | 2026-11-14 | Superseded the same day by [0033](0033-brand.md) (rounder head, one drawing for icon, opening and logo). Replaced the drawing in [0021](0021-stan.md); what Stan does is unchanged) |
| 0033 | [Stan is the face of Send The Boy: icon, opening and logo](0033-brand.md) | 2026-11-14 | Accepted (replaces the drawing in [0032](0032-stan-new-look.md), the opening in [0016](0016-opening-animation.md) and the yellow "STB Together" badge). His drawing and the icon superseded by [0084](0084-stans-official-look.md) on 29 Nov |
| 0034 | [Stan gets bored, and Stan's Paper Run](0034-stans-paper-run.md) | 2026-11-14 | Accepted |
| 0035 | [Insights: what the collected data says](0035-insights.md) | 2026-11-17 | Accepted (first part: the Dispatch page. Stan's "Did you know" cards for drivers follow.) |
| 0036 | [Stan's "Did you know…" cards for drivers](0036-stan-did-you-know.md) | 2026-11-17 | Accepted (the second part of [0035](0035-insights.md)) |
| 0037 | [An older tick asks before it's unticked](0037-ask-before-unticking.md) | 2026-11-18 | Accepted |
| 0038 | [Off duty automatically once all the day's runs are finished](0038-auto-off-duty.md) | 2026-11-18 | Accepted (adds to On Duty, [0020](0020-on-duty-and-shifts.md)) |
| 0039 | [The learned letterbox: only where real ticks agree](0039-learned-letterbox.md) | 2026-11-19 | Accepted (tightens the learned position used since [0019](0019-driver-assistant.md)) |
| 0040 | [Stan's day plan, and drivers and helpers](0040-day-plan.md) | 2026-11-19 | Accepted (stage 1). Stage 2, mixing parts of runs together, is not built. |
| 0041 | [The crew check when going on duty, and the notice board](0041-crew-check-and-notice-board.md) | 2026-11-19 | Accepted. Changes the "Who's with you?" step of [0040](0040-day-plan.md), released the same evening. |
| 0042 | [Spare papers, pinned rules, and the morning on the notice board](0042-spares-and-pinned-rules.md) | 2026-11-20 | Accepted |
| 0043 | [Stan's recorded voice](0043-stan-recorded-voice.md) | 2026-11-21 | Accepted for recording. Playing the lines on the phones is the next step and not done yet. |
| 0044 | [Your morning: Stan's end-of-shift summary](0044-end-of-shift-summary.md) | 2026-11-21 | Accepted |
| 0045 | [Kilometres: from the ticks, and from the odometer](0045-kilometres.md) | 2026-11-21 | Accepted |
| 0046 | [The route as delivered, traced on the map](0046-route-as-delivered.md) | 2026-11-21 | Accepted (steps 1 and 2). Step 3, pricing a different order, is not built. |
| 0047 | [Stan talks: his recorded voice in the app](0047-stan-talks.md) | 2026-11-21 | Accepted |
| 0048 | [Dispatch on a phone: sections along the bottom, pages as pills, tables as cards](0048-dispatch-on-a-phone.md) | 2026-11-21 | Accepted |
| 0049 | [The Runs page follows the morning](0049-runs-page-follows-the-morning.md) | 2026-11-21 | Accepted |
| 0050 | [On the run, Stan's plan line steps aside once the top card says ahead or behind](0050-plan-line-steps-aside.md) | 2026-11-21 | Accepted |
| 0051 | [Sounds on a run, a nudge at stops that aren't routine, and Stan over the phone's music](0051-run-sounds-and-music.md) | 2026-11-21 | Accepted |
| 0052 | [Stan walks the street along the top of a run](0052-walking-stan.md) | 2026-11-21 | Accepted |
| 0053 | [Clean mornings in a row, with one let-off a week, and the family's week](0053-clean-mornings.md) | 2026-11-21 | Accepted |
| 0054 | [Everyone's moves make their own order; the usual order changes only on purpose](0054-own-order-for-everyone.md) | 2026-11-21 | Accepted |
| 0055 | [Stan checks a run's addresses before it's driven](0055-stans-address-check.md) | 2026-11-21 | Accepted |
| 0056 | [The opening: Stan runs in with his satchel and jumps, "Stan-tastic!"](0056-opening-run-and-jump.md) | 2026-11-21 | Accepted |
| 0057 | [Duty hard lines: odometer before the first stop, the last delivery ends the shift, and no walking off a run](0057-duty-hard-lines.md) | 2026-11-22 | Accepted |
| 0058 | [Hardening the data: location on before a run, spares actually counted, damaged papers kept apart](0058-location-and-counted-spares.md) | 2026-11-22 | Accepted |
| 0059 | [What's new: Stan walks each person through changes, with why](0059-whats-new.md) | 2026-11-22 | Accepted |
| 0060 | [What's new goes back to the first live trial, and Stan reads it aloud](0060-whats-new-read-aloud.md) | 2026-11-22 | Accepted |
| 0061 | [Stan records his own new lines when a change is published](0061-stan-records-himself.md) | 2026-11-22 | Accepted |
| 0062 | [The design principles, said out loud](0062-design-principles.md) | 2026-11-22 | Accepted |
| 0063 | [Fix it twice: a miss changes the standard](0063-lessons-loop.md) | 2026-11-22 | Accepted |
| 0064 | [How Stan will optimise: time, learned from ticks, proven before used](0064-optimisation-approach.md) | 2026-11-23 | Accepted |
| 0065 | [Voice builds: asked for on a call, built by one Claude, reviewed by another](0065-voice-builds.md) | 2026-11-23 | Accepted |
| 0066 | [Stan's time model and report card: built, and it does not pass the gate](0066-predictor-report-card.md) | 2026-11-23 | Accepted |
| 0067 | [The gate tests the driving, and the driving doesn't pass either](0067-gate-on-the-driving.md) | 2026-11-23 | Accepted |
| 0068 | [An address that comes back lands in its usual place, and one letterbox keyed two ways can be one tile](0068-returning-addresses-and-one-letterbox.md) | 2026-11-23 | Accepted |
| 0069 | [Time between stops: the same legs, two drivers, side by side](0069-time-between-stops.md) | 2026-11-23 | Accepted |
| 0070 | [Voice-to-Laptop Bridge: any Claude session can see the laptop and hand it work](0070-laptop-bridge.md) | 2026-11-26 | Accepted |
| 0071 | [Ping from the driver screen](0071-ping-from-the-driver-screen.md) | 2026-11-28 | Superseded by 0072 |
| 0072 | [Where's everyone? Ping from the driver screen](0072-wheres-everyone.md) | 2026-11-28 | Accepted |
| 0073 | [Voice-to-Laptop Bridge, phase 3: chunked builds and caps](0073-bridge-chunked-builds-and-caps.md) | 2026-11-28 | Accepted |
| 0074 | [A returning address goes with its own street; Stan's costliest cards first](0074-own-street-first.md) | 2026-11-28 | Accepted |
| 0075 | [Four from the ideas book, each credited to whoever sent it](0075-from-the-ideas-book.md) | 2026-11-28 | Accepted |
| 0076 | [Voice-to-Laptop Bridge, phase 4: shared notes](0076-bridge-shared-notes.md) | 2026-11-28 | Accepted |
| 0077 | [Voice-to-Laptop Bridge, phase 5: tidy-up and weighting](0077-bridge-tidy-and-weighting.md) | 2026-11-28 | Accepted |
| 0078 | [Voice-to-Laptop Bridge, phase 6: backups and rollback](0078-bridge-backups-and-rollback.md) | 2026-11-28 | Accepted |
| 0079 | [Nightly backup of the whole database to Google Drive](0079-nightly-backup-to-drive.md) | 2026-11-28 | Accepted |
| 0080 | [Photos copied to Drive each night, and a size watch](0080-photo-copies-and-size-watch.md) | 2026-11-28 | Accepted |
| 0081 | [STB work runs in the cloud by default; the laptop bridge is for laptop-only work](0081-cloud-lane-for-bridge-jobs.md) | 2026-11-28 | Accepted |
| 0082 | [A brand-new address goes with its own street](0082-new-start-with-its-street.md) | 2026-11-30 | Accepted |
| 0083 | [Stan as a product for other run businesses: a design plan](0083-stan-as-a-product.md) | 2026-11-29 | Parked |
| 0084 | [Stan's official look: the round robot from the Fellowship asset suite](0084-stans-official-look.md) | 2026-11-29 | Accepted |
| 0085 | [Lisa's Claude on the bridge: two narrow tools](0085-lisas-claude-on-the-bridge.md) | 2026-11-29 | Accepted |
| 0086 | [Alf runs point: one number registry, and jobs Alf hands straight to a build](0086-alf-runs-point.md) | 2026-11-29 | Accepted |
| 0087 | [The bridge's cloud lane runs on GitHub Actions, and picks up Alf's jobs for Stan](0087-cloud-lane-on-github-actions.md) | 2026-11-29 | Accepted |
| 0088 | [Ollie's lane runs on the same GitHub runner; Simon's waits for a repository](0088-ollie-lane-on-the-cloud-runner.md) | 2026-11-29 | Accepted |
| 0089 | [Simon's lane runs on the same GitHub runner, in his new repository](0089-simon-lane-on-the-cloud-runner.md) | 2026-11-30 | Accepted |
| 0090 | [Build visibility: every session says on the bridge what it is building](0090-build-visibility.md) | 2026-12-05 | Accepted |
| 0091 | [Seasonal costumes: Stan dresses up with the Fellowship, starting with a Kiwi summer Christmas](0091-seasonal-costumes.md) | 2026-12-06 | Accepted |
| 0092 | [Run-sheet fetch triggered by Supabase, retried until it works, with alerts](0092-fetch-triggered-by-supabase.md) | 2026-12-11 | Accepted |
| 0093 | [Alf can sign off held voice builds on Mike's behalf](0093-alf-signs-off-voice-builds.md) | 2026-12-11 | Accepted |
| 0094 | [Lane builders can merge branches, and Alf keeps the cloud lane running](0094-lane-builders-merge-alf-keeps-lane-running.md) | 2026-12-15 | Accepted |
| 0095 | [Supabase starts the bridge's cloud lane when a job is ready](0095-lane-started-by-events.md) | 2026-12-15 | Accepted |
| 0098 | [The run header folds to one slim line, with Stan still walking, shown to Mike first](0098-run-header-folds-to-a-slim-line.md) | 2026-12-15 | Accepted |
| 0096 | [Simon's lane check runs his build as CommonJS](0096-simon-build-runs-as-commonjs.md) | 2026-12-15 | Accepted |
| 0103 | [Codex pictures of Stan on empty Runs screens, and a new home-screen icon](0103-codex-pictures-of-stan.md) | 2026-12-16 | Proposed (draft pull request for Mike) |
| 0104 | [Late magazines roll to the next day or go on a Special run](0104-late-magazines.md) | 2026-12-16 | Proposed (draft pull request for Mike) |
| 0105 | [A lane job can name a base branch, and the lane builds it on that branch](0105-lane-base-branch.md) | 2026-12-16 | Accepted. Its SQL files were corrected by [0109](0109-0105-sql-keeps-the-codex-rule.md) before anything was applied |
| 0106 | [Magazines aren't held to the morning deadline](0106-magazines-not-held-to-deadline.md) | 2026-12-16 | Accepted |
| 0099 | [Tapping a tile's photo shows the photos already taken](0099-tap-a-photo-to-see-it.md) | 2026-12-16 | Accepted |
| 0107 | [A correction can replace a catch-up tick made away from the address](0107-corrections-replace-a-catch-up-tick.md) | 2026-12-16 | Accepted |
| 0108 | [Five UI/UX standards adopted from the 39-tip review](0108-ux-39-tips-review.md) | 2026-12-17 | Accepted |
| 0109 | [The 0105 database files keep the live Codex rule](0109-0105-sql-keeps-the-codex-rule.md) | 2026-12-17 | Accepted |
| 0111 | [Closing a run remembers the drivers typed before](0111-closing-a-run-remembers-drivers.md) | 2026-12-22 | Accepted |
| 0113 | [Using another driver's order for a run](0113-use-another-drivers-order.md) | 2026-12-30 | Accepted |
| 0115 | [Phones keep only recent runs, and a tick is never dropped](0115-phones-keep-recent-runs.md) | 2026-12-30 | Accepted |
| 0116 | [A morning can be left out of Stan's analysis](0116-mornings-left-out-of-the-analysis.md) | 2026-12-30 | Accepted |
| 0065 | [Stan's School and Sandbox Stan: training that can't go out of date](0065-stans-school.md) | 2026-11-23 | Accepted |

Records are append-only: CI refuses a change to an existing record other than its Status line. To reverse a decision, write a new one that supersedes it.

New decision: reserve its number first with `select bridge_reserve_number('stb-decision', '<build>', '<title>', '<thread or branch>');` ([0086](0086-alf-runs-point.md)), then copy the latest file and add it to this table. Never take "the next number" from a note or the folder: parallel sessions do the same.
