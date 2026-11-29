# 0085. Lisa's Claude on the bridge: two narrow tools

- **Date:** 2026-11-29
- **Status:** Accepted (built and live 29 Nov 2026; waiting for the Ollie connector to enrol its key)
- **Stated by:** Mike, 29 Nov 2026, by voice to Alf: "Lisa is on her own Claude now. Make sure her Claude is connected and can read from the bridge too, so her builds flow through Alf like Simon, Stan and Ollie." Then, choosing from Alf's options (bridge note 710838d5): Lisa's Claude joins through her existing Ollie connector with two narrow tools only, read notes for lisa, alf and ollie, and post a note always tagged lisa plus her chosen topic with stated_by Lisa; no other tables, no retire or allow, no Stan or mail data; Stan owns one security-definer pair in stb-runs, checked by its own key held only as an edge or connector secret; cost NZ$0.
- **Number:** first drafted as 0082 on 29 Nov 2026. Three drafts and [0082](0082-new-start-with-its-street.md) all took that number at once; 0082 merged first, so this record became 0085 (Mike approved the renumbering, 29 Nov). Mapping: Stan as a product 0083, Stan's official look 0084, Lisa's Claude on the bridge 0085. The live Supabase migration was already applied as `bridge_lisa_guest_tools_0082` and keeps that name: it belongs to this record, 0085, not to 0082.

## Context
The shared notes ([0076](0076-bridge-shared-notes.md)) live in the stb-runs database and are server only: every Claude session that reads them has full access to the database. Lisa's own Claude has none of that, and shouldn't: her only link is the Ollie hub connector, which belongs to the Ollie build. Simon, Stan and Ollie all take direction from Alf through the notes; Lisa's builds need the same route, without seeing Stan's runs, Simon's mail or anything else.

## Decision
1. **Two tools, callable with the public key and the connector's own key:**
   - `bridge_lisa_notes(key, topics, limit)`: live notes under `lisa`, `alf` or `ollie` (optionally narrowed to some of those; asking for any other topic never widens it), newest decisions and facts first, up to 100.
   - `bridge_lisa_note(key, topic, body, kind, ref)`: a note tagged `lisa` plus one lower-case topic she picks, always `stated_by` Lisa, kind `fact`, `status` or `result`. Never a decision: decisions come from Mike or Alf. At most 30 a day.
2. **No Stan or mail data, both ways.** A note that also carries `stan`, `stb`, `simon`, `inbox-triage`, `mail`, `timesheets`, `sandbox`, `mods` or `cloud` is left out of what she reads, even if it is tagged `alf`, and she can't post under those topics (nor `claim` or `bridge`). This is the reading of "no Stan or mail data" applied to the notes themselves: much of Alf's traffic is with Stan and Simon. Alf can ask to widen it.
3. **The key never touches the bridge.** `bridge_guests` holds only a bcrypt hash per guest (`lisa`, stated by Lisa). The Ollie connector makes its own long key, keeps it as its secret, and enrols it once with `bridge_guest_enrol('lisa', key)` inside a window a Claude session opens with `bridge_guest_open_enrolment('lisa')`, the same pattern as the backup device ([0079](0079-nightly-backup-to-drive.md)). A wrong key reads nothing and posts nothing. To revoke: set her `secret_hash` back to `'!'`.
4. **Nothing else.** No other table, no retire, flag, allow, queue or pause, and no change to any existing bridge function. Family logins (`authenticated`) can call none of it; the public key can call only the two tools and the one-shot enrol (lesson L-015).
5. **Cost:** NZ$0. Two database functions on the existing free plan.

## Consequences
- Ollie's connector adds two tools that call these functions; that side is Ollie's.
- Alf sees Lisa's notes under `alf` only if she tags `alf`; everything she posts is under `lisa` too.
- Tests: `test/sql.mjs` ("lisa: …"). Tested on the live database inside a transaction that was rolled back before going live.
