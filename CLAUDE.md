# Notes for Claude (and any other AI assistant) working in this repository

Follow [CONTRIBUTING.md](CONTRIBUTING.md), and the design principles in [docs/decisions/0062-design-principles.md](docs/decisions/0062-design-principles.md). In short, every change you make must, in the same commit:

1. Update the matching page(s) in `docs/`. If anything on screen changed, update `docs/family-guide.md` in plain words.
2. Add a line to `CHANGELOG.md` under *Unreleased*.
3. Put database changes in `sql/schema.sql` (re-runnable) and describe them in `docs/data-model.md`.
4. Record new business rules (`docs/business-rules.md`, `docs/run8-village.md`) with the date and who stated them, and record design decisions in `docs/decisions/`.
5. Bump `VERSION` in `sw.js` when files the phones load change.
6. Add a *What's new* card to the top of `js/whatsnew.js` when the change alters what anyone sees, does or must follow: who it is for, what changed, and one line of why, in plain words. Stan shows it to each person when they next open the app.
7. When fixing something that came out wrong or wasn't what was meant, add a line to `docs/lessons.md` in the same commit (what let it through, what changed in the standard: a check first, then a rule, then a note), or put `[no-lesson]` in the commit message for a one-off. Read `docs/lessons.md` before starting work.
8. Run `npm run check` before committing and `npm run check:push` after committing. Do not push if either fails.

Never commit secrets, family email addresses, door codes or customer details: the repository is public.
When running SQL by hand in Supabase, apply the same SQL to `sql/schema.sql` before pushing.
Write for the family: they are not programmers. Mum reads the app in big text.

## Build visibility (Mike, 5 Dec 2026: read this before any build)

Applies to **every** session working on Alf's hub, Zalense Hub, Simon, Ollie or Stan (STB): Claude Code, chat, voice, laptop and cloud jobs, Mike's and Lisa's, and anything Alf directs. Mike's reason: with several sessions on different cadences (Lisa's too), nobody else can see work that isn't on the bridge, so builds get duplicated or land out of order. Keeping that under tight control is one of Alf's most important jobs. Bridge note `fcd47b7a`.

1. **Read first.** Start with `select * from bridge_notes_for(array['alf','<project>']);` on stb-runs (`oqeodnonztzesiingrnt`). Don't duplicate or get ahead of work another session has posted. If yours overlaps, post a `FOR MIKE:` note to Alf and wait.
2. **Post before every build iteration**, even a trial or test screen: a short `status` note tagged `alf` + the project (`simon`, `ollie` or `stb`) saying what is being built or tried, where (repo and branch, folder or artifact) and any numbers it uses (reserve them first with `bridge_reserve_number`). For example: `select bridge_note('status', array['alf','simon'], 'Building <what> on branch <branch>; uses D78', 'code', 'Claude (<session name>)', '<branch>');`
3. **Post when you stop**: a `result` note when it's done, or a handover note when you pause, saying where it is up to.

Lisa's Claude posts the same notes with `ollie_bridge_post` (tagged `lisa` + its topic). Alf watches all of them, checks sequence and overlap, and raises clashes with Mike as `FOR MIKE`.
