# 0083. Stan as a product for other run businesses: a design plan

- **Date:** 2026-11-29
- **Status:** Parked (Mike, 29 Nov 2026: parked until a real second business is named. Design only: nothing is built, signed up for or paid for. Each phase below needs Alf's approval, and Mike's where it costs money or changes live records)
- **Stated by:** Mike, 29 Nov 2026, through Alf's ruling (bridge note 54dca7de): "APPROVED: a design-only plan for Stan as a product (tenants, owner login, intake, costs in NZD); no build, no sign-ups, no spend." Stan's first outline is bridge note 4d32205a; the gaps were first listed in the [roadmap review of 13 Nov](../roadmap.md#towards-a-product-for-run-owners-review-13-nov-2026).
- **Number:** first drafted as 0082 on 29 Nov 2026. Three drafts and [0082](0082-new-start-with-its-street.md) all took that number at once; 0082 merged first, so this plan became 0083 (Mike approved the renumbering, 29 Nov). Mapping: Stan as a product 0083, Stan's official look 0084, Lisa's Claude on the bridge 0085.

## Context
Stan (the STB Runs app) is used every day by one business: the family's Howick runs (06, 08, 10, 11, 13), 5 members. Checked 29 Nov 2026:

- **Data:** one Supabase project on the free plan (Sydney): 45 tables, a 23 MB database and 56 MB of files (35 MB of it delivery photos) after three weeks: 105 runs and about 7,000 taps since 9 Nov.
- **Who sees what:** every rule in the database is "are you on the members list?" (`is_member()`), plus `is_dispatcher()` for Dispatch. Anyone on the list sees everything. There is no idea of a business.
- **Sheets in:** one RouteSmart login, held in GitHub Actions secrets, fetches the family's sheets each evening ([architecture](../architecture.md)). A dispatcher can also upload a PDF, parsed on the phone. The parser is tuned to these Howick sheets.
- **Late alerts:** Morning watch works out "will be late" and "running late", but only on a phone that has the app open. Nothing tells anyone when nobody is looking.
- **Email:** Stan's end-of-day email uses Resend, waiting on a verified sending domain (Mike decides: one domain on zalense.co.nz shared with Ollie).
- **Known shortcuts:** the Supabase secret key and RouteSmart password are still to be rotated ([0011](0011-known-security-shortcuts.md)).
- **Limits:** Mike's account already has its 2 free Supabase projects (stb-runs and ollie), so a second business can't simply get its own free project.
- **Alf's test for anything new** is a lighter load for Zalense, not growth (note 32c15c0f). This plan is ready for when a real second business is in view; it doesn't argue for looking for one.

"Business" below means one run contractor using Stan with its own drivers, runs and customers (the usual software word is *tenant*). STB is business number 1.

## Decision (proposed)

### 1. Each business's data kept apart (the big one)
**One shared database, with every business-owned row labelled with its business, and the database refusing to show a row to anyone outside that business.**

- A new `businesses` table (name, short code, settings such as which family extras are switched on) and a `memberships` table (person, business, role). A person can belong to more than one business: a driver who works for two contractors picks which one when signing in.
- Every table holding a business's data gets a `business_id` column that can't be empty: runs, run lines, taps, addresses and door codes, photos, complaints, shifts and duty, spares, notices, pings, Stan's lines, day plans, settings, the lot. Existing rows are all filled with STB's id.
- One helper, `in_business(business_id)`, replaces `is_member()` in every rule (71 rules today), and `has_role(business_id, role)` replaces `is_dispatcher()`. Writes check the business too, so nobody can put a row into another business.
- Photos are filed under the business's own folder in storage (`<business>/…`), with the same rule on the folder.
- Edge functions (refetch, admin-users, route, backup-photos, stan-voice) check the caller's business before acting, and admin-users can only add people to the caller's own business.
- **Platform tables stay out of it:** the bridge (`bridge_*`), build requests and the voice-build queue belong to Zalense only, are never visible to another business's logins, and are kept off the public API as now.
- **Proved by checks, not by care:** a test (in `test/sql.mjs`, the in-memory Postgres we already use) that creates two businesses and fails if anyone in business A can read, add, change or delete anything of business B, in every table; and `tools/check-docs.mjs` fails if a table in `public` has no `business_id` and isn't on the short named list of platform tables. A new table can't forget.
- **Moving STB over:** build and test on the in-memory copy, then on a restore of the nightly Drive backup, then apply live in one evening after the runs are done, straight after a fresh backup, with a written way back. Nothing on the phones should change for the family.

*Not chosen:*
- **A separate Supabase project per business.** The cleanest wall, and worth keeping in mind for one large customer, but every project costs about NZ$18 a month on top of the plan once past the free two, every change has to be applied N times, and the free limit is already used.
- **A separate database schema per business.** Same walls as rows, with N copies of every function and rule to keep in step. More to go wrong for no gain at this size.

### 2. Logins and roles, including the owner
Today there are two levels (app, app + dispatch). Proposed roles, per business:

| Role | Who | Can |
|---|---|---|
| **Owner** | Whoever runs the business | Everything in their own business: people, settings, sheets, reports. Can't see any other business. |
| **Dispatcher** | Office or family running the morning | As Dispatch today. |
| **Driver** | Drivers and helpers | As the app today. |
| **Viewer** | The contract holder or publisher's contact (the "run owner login" in the roadmap) | Read-only: Morning watch, Find a delivery, reports, run map. No Ping, shifts, ideas book, avatars or games, which are the business's own affairs. |

- Sign-in stays email and password through Supabase Auth, with sign-ups switched off. An owner invites their own people; once the sending domain is verified, invites and password resets go by email, so we are never in the loop.
- The family extras (Stan's games and streaks, avatars, ideas book, helper names, Ping, Stan's voice) become per-business switches, off by default for a new business, so a stranger's drivers get a plain, quiet app.
- Zalense staff (Mike, and Claude sessions through Mike's connector) are a separate *platform* role, not a member of every business. Rule: a session reads only STB's data unless Mike asks about a named business for a named reason.

### 3. Sheets in without us
In order of build:

1. **Upload, per business (first).** The owner or a dispatcher drops the PDF into Dispatch; it's parsed on the phone as today and saved to their business. Almost all of this exists.
2. **The business's own RouteSmart login (second).** The owner types their RouteSmart username and password once, in Dispatch. It's stored encrypted, with the key held only in Supabase edge secrets (the same way Simon seals mail sign-ins), never in the repository, a note or a chat. The evening fetch loops over businesses that have one. It moves from GitHub Actions to a Supabase function or keeps running in Actions, decided at build time; either way, no business's password is ever visible to another, or to us.
3. **Email-in (later, maybe never).** Forwarding sheets to an address needs incoming mail; only if a business's source system can't do either of the above.

- **New sheets, new parser checks.** The parser knows Howick's sheets. Before a business goes live it sends two or three real sheets; we run the parser checks on them (`npm run test:sheets` style) and fix anything before their first morning. A sheet the parser can't total is refused loudly, as now.
- Sheets that aren't RouteSmart are out of scope until someone needs them.

### 4. Late alerts when nobody is looking
- A job on the server (pg_cron calling a small edge function, `watch-alerts`) every 5 minutes during each business's run window, using the **same rules as Morning watch** (shared code, so the phone and the alert can't disagree).
- It sends "not started: will be late" and "running late" to whoever the owner picked, once per run per kind (an `alerts_sent` table stops repeats), and one "all done" if they want it.
- **Email first** (free up to the limits below), **texts later** and only if the owner asks, because texts cost per message.
- The bridge pause switch doesn't apply (this is the app, not the bridge), but each business can pause its own alerts, and a business with no runs loaded that day gets one "no sheets loaded" alert, not a stream.
- Before switching on, count how often it would have fired on the last few weeks of real STB mornings and put the number in the build's decision (lesson L-006).

### 5. Email from a proper address
- **Stage 1 (needs Mike's DNS decision, already on Alf's list):** one verified sending domain on zalense.co.nz, shared by Stan and Ollie on Resend. Mail to a business's people goes from that address with the business's name as the sender name and replies going to the business's own email.
- **Stage 2 (only if a business asks):** the business verifies its own domain with Resend by adding DNS records on their side. Resend's free plan allows 3 domains and Pro 10. We never buy or create a domain for anyone (Alf, 54dca7de).

### 6. Before anyone else's data comes in
These are conditions, not features:
- The Supabase secret key and RouteSmart password rotated ([0011](0011-known-security-shortcuts.md)); Mike does this.
- `main` protected so changes go through reviewed pull requests ([0009](0009-docs-as-code.md)).
- Backups per business: the nightly Drive backup ([0079](0079-nightly-backup-to-drive.md)) copies the whole database into Mike's Drive. With another business in it, that copy holds their customers' addresses and door codes too, so either it stays strictly Mike-only (as now, never shared) and the other business is told so in writing, or it splits per business. Decide before the first other business.
- **Privacy:** customer addresses and door codes are personal information under the NZ Privacy Act 2020. Each business stays responsible for its customers' information and Zalense holds it on their behalf. That needs a one-page written agreement (what we hold, where: Sydney; who can see it; backups; what happens on a breach; deleting it when they leave). Draft it with the first real business; it isn't legal advice and may need a lawyer's look.
- Somewhere to see errors from phones, so a stranger's problem reaches us without a phone call.
- An off-boarding path: export a business's data as files, then delete every row and photo with its `business_id`.

### 7. What stays the same
The app's address (GitHub Pages), the code, voice builds, the design, and the family's experience. No custom web address per business is planned (it would cost about NZ$18 a month each on Supabase, plus their domain).

## Costs in NZ dollars
Prices checked 29 Nov 2026 on the suppliers' pages (Supabase, Resend, Twilio), all charged in US dollars, converted at **about NZ$1.75 per US$1**, before GST and card fees. Exchange rates move; check on the day.

| Item | Today | When it starts to cost | Cost |
|---|---|---|---|
| Supabase | Free plan: 500 MB database, 1 GB files, 2 projects | When the database nears 500 MB or files near 1 GB, or for daily backups and support | **Pro: about NZ$44/month** (US$25, includes the small computer we'd need, 8 GB database, 100 GB files) |
| Extra Supabase project (only if one business gets its own) | None | Per project on Pro | about NZ$18/month each |
| Email (Resend) | Free: 3,000 emails a month, 100 a day, 3 domains | Past 100 a day or 3,000 a month | **Pro: about NZ$35/month** (US$20, 50,000 a month, 10 domains) |
| Texts (Twilio, if a business wants them) | None | Per text | **about NZ$0.18 per text** (US$0.105), plus a number. Stan's earlier "10c" was low. A NZ provider may be cheaper; not checked |
| Sending domain | zalense.co.nz already owned | Never, for stage 1 | NZ$0 |
| Hosting (GitHub Pages) | Free | Not at this size | NZ$0 |
| Claude time to build | Mike's Claude plan | Uses plan time, not extra money, except voice builds if they run on the API key | NZ$0 extra, unless the API key is used |
| Stan's voice (ElevenLabs) | Shared with Ollie, being downgraded 19 Dec | Off for other businesses at first | NZ$0 extra |

**How fast the free plan fills:** STB alone has put about 23 MB in the database and 56 MB of files (mostly photos) in three weeks. At that rate STB reaches both the 500 MB database limit and the 1 GB file limit in roughly a year (the size watch in [0080](0080-photo-copies-and-size-watch.md) warns at 70%). A second business of the same size halves that.

**So, roughly:**
- **STB alone, as today:** NZ$0.
- **STB plus one or two small businesses, email only:** NZ$0 to begin with, then about **NZ$44/month** once Supabase Pro is needed, which it would be fairly soon for safety (daily backups) as much as space.
- **Three or more businesses, or many emails:** about **NZ$80/month** (Supabase Pro plus Resend Pro), plus about 18c a text if anyone uses texts.

Any of these is a cost decision for Mike, through Alf. Nothing is signed up for by this plan.

## Order of work, if it goes ahead
Each phase is its own decision record and its own approval:
0. **Conditions:** keys rotated, sending domain verified, `main` protected (Mike).
1. **Businesses in the database, STB the only one.** No visible change for the family; the two-business test and the table check go in first.
2. **Roles and logins:** owner, dispatcher, driver, viewer; family extras become switches.
3. **Sheets by upload per business.**
4. **Late alerts by email,** tried on STB first.
5. **A pilot with one real business,** with the privacy agreement, their sheets checked, Supabase Pro decided.
6. **Their own RouteSmart login, their own sending domain, texts:** only as asked for.

Rough size: phase 1 is the largest (every table and rule, a careful live move); 2 to 4 are each about the size of a recent feature; 5 is mostly people and paperwork.

## Questions for Mike (through Alf)
1. Is there a real second business in view, and who? Without one, phase 1 is the only part worth doing early (it makes the database safer either way), and even that can wait.
2. Would they pay, and how much? The costs above are what it costs us, not a price.
3. What would it be called to them: Stan, Send The Boy, or something under Zalense?
4. Does a product fit Zalense's aim of a lighter load? Supporting other businesses' mornings is new work for someone.

## Consequences
- Nothing changes now. The roadmap's "Towards a product" list points here.
- When phase 1 is built, every new table must carry `business_id` or be named as a platform table, and the checks enforce it.
- The plan's costs and limits were true on 29 Nov 2026 and should be checked again before any phase starts.
