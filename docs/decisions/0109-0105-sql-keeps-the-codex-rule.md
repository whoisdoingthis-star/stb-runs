# 0109. The 0105 database files keep the live Codex rule

- **Date:** 2026-12-17
- **Status:** Accepted
- **Stated by:** Alf, 17 Dec 2026, in his review of the 0105 SQL before it was applied; Mike, 18 Dec 2026, in a Claude chat, choosing to record the correction as its own decision and merge it ("Yes, write the new decision and merge #19"). Number reserved on the bridge (ref stb-runs#19).

## Context
[0105](0105-lane-base-branch.md) added a base branch to lane jobs. Its database part, `supabase/proposed-for-alf/0105-lane-base-branch.sql`, re-creates `bridge_enqueue` from `sql/schema.sql`.

On 16 Dec 2026 Codex jobs were added straight to the database: the `codex` job type, a check that a codex job has a target, and a `codex` branch in `bridge_enqueue` that also tags the log line `[codex]`. The repository never recorded them. Applying the 0105 files as first written would have overwritten the Codex branch. Alf's review found it before anything was applied; nothing was applied.

## Decision
- `sql/schema.sql` and both 0105 files (`0105-lane-base-branch.sql` and its rollback) carry the database's own definitions, Codex rules included.
- `test/sql.mjs` fails if `bridge_enqueue` in the proposed files differs from the one in `sql/schema.sql`, and tests the Codex rules (lesson L-023).
- 0105 itself is unchanged apart from its Status line, which points here; decision records are append-only.
- The corrected 0105 SQL is still applied by the Alf door with Mike present, not from a cloud pass.

## Consequences
- The next database change built from `sql/schema.sql` keeps Codex jobs working.
- Changes made straight in the database must be written back into `sql/schema.sql` the same day, or the next proposed file can undo them.
- Nothing changes on the phones. Cost NZ$0.
