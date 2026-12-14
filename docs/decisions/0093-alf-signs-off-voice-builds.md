# 0093. Alf can sign off held voice builds on Mike's behalf

- **Date:** 2026-12-11
- **Status:** Accepted (Mike, 11 Dec 2026, in a Claude Code chat)
- **Stated by:** Mike, 11 Dec 2026. The first voice build to run (the cover-run feature, run #315) was held for a live database change and four open questions, with "Mike needs to answer those questions". Mike said: "Alf has remit to authorise though". Offered three scopes, he chose **everything Mike's exceptions cover** for the database. Asked separately about money, he chose: **money stays with Mike**. He also chose to have held builds **posted to Alf by themselves**.

## Context
Voice builds ([0065](0065-voice-builds.md)) stop for Mike's two exceptions: any change to live records or the live database, and spending beyond the caps already set. They also stop when the request leaves open a point that changes the outcome. Each hold waited for Mike, and only reached anyone if Mike looked in the queue or a call read it out.

Alf already runs point on builds ([0086](0086-alf-runs-point.md)). There, live records and money are tier 3, Mike only. Mike has now given Alf the database part of that remit for voice builds. Money stays with Mike.

## Decision
1. **Alf can sign off, on Mike's behalf, anything a voice build is held for:**
   - answering the open questions;
   - live database changes, including changing or deleting live records.

   **Still Mike's:** spending beyond the caps already set, new paid services, and new secrets or keys. Only Mike can add secrets and keys to GitHub or the services anyway.
2. **Held builds go to Alf by themselves.** When a voice build ends, the job posts a `result` note tagged `alf` + `stb`. A held or failed build starts with `FOR ALF:` and gives the reason. A published one says what was published. Nobody has to carry it.
3. **How Alf signs off:**
   - Alf posts his ruling as a `decision` note stated by Alf, tagged `alf` + `stb`, naming the request.
   - If the build needs a live database change, Alf (or a session Alf directs) applies it to the live database first.
   - Alf then queues the request again with `requested_by = 'Alf'`. The request keeps the original words and adds an `ALF SIGN-OFF` section giving the date, the ruling note's id, the answers, and the exact SQL already applied live.
4. **The builder treats an `ALF SIGN-OFF` section in a request from Alf as Mike's answer.**
   - It builds instead of holding, and copies the SQL Alf applied into `sql/schema.sql` and `docs/data-model.md`, as for any change run by hand.
   - Every decision it makes on those answers is recorded as made by Alf on Mike's behalf, citing this record.
   - It still holds for anything the sign-off does not cover.
5. **The reviewer accepts a `sql/schema.sql` change** only when the request is from Alf, the sign-off says that SQL was already applied live, and the diff is no more than that SQL. Anything else in the schema is still a hold.
6. **Mike can take it back** with a new decision. The ruling notes and the queue are the audit trail.

## Not chosen
- **Open questions only:** this would still leave every database change waiting for Mike. That is the hold Mike wanted Alf to clear.
- **Additive database changes only:** Mike chose the wider remit.
- **Letting Alf approve spending too:** Mike chose to keep money with himself.
- **Letting the builder apply the database change itself:** the agents still get no database key ([0065](0065-voice-builds.md), point 5). The live change is made by Alf's session, where it can be seen and checked.

## Consequences
- Holds for the database or an open question no longer wait for Mike, and they reach Alf without anyone passing them on.
- Alf can now change or delete live records for a voice build without Mike. That is a wider remit than tier 3 in [0086](0086-alf-runs-point.md), which still applies, unchanged, to jobs Alf dispatches on the bridge.
- As in 0086, the database can't tell who wrote a queue row or a note. A request marked `requested_by = 'Alf'` is trusted because only server-side sessions can add one. A bad sign-off is caught only by the audit, not prevented.
- The reviewer can't see the live database, so it trusts Alf's statement that the SQL was applied. If that is wrong, the published code expects a table that isn't there. The checks won't catch it; the next run will.
- The comment on `build_requests`, which tells a voice call what it may queue, now names Alf's sign-off. Comments live in the database, so the new wording must be applied live.
