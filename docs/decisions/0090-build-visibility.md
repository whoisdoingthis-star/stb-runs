# 0090. Build visibility: every session says on the bridge what it is building

- **Date:** 2026-12-05
- **Status:** Accepted (Mike, by voice, 5 Dec 2026; bridge notes `fcd47b7a` and `70fd236d`)
- **Stated by:** Mike, 5 Dec 2026. Number reserved from the registry ([0086](0086-alf-runs-point.md)).

## Context
On 5 Dec a Claude Code session was building on Simon while nothing about it was on the bridge. Mike's chat could only see Simon up to D71, so the two sides were out of step. [0086](0086-alf-runs-point.md) and Simon's claim rule covered numbers and shared folders, but not every build iteration, and not every project or session. Lisa's sessions now build too, on their own cadence.

## Decision
1. **Every session** working on Alf's hub, Zalense Hub, Simon, Ollie or Stan (Claude Code, chat, voice, laptop and cloud jobs, Mike's and Lisa's, and anything Alf directs) reads `bridge_notes_for(array['alf','<project>'])` before starting and doesn't duplicate or get ahead of posted work.
2. **Before every build iteration**, even a trial or test screen, it posts a short `status` note tagged `alf` + the project: what, where (repo and branch, folder or artifact) and any reserved numbers.
3. **When it stops** it posts a result or handover note.
4. **Alf** watches these notes, checks sequence and overlap, and raises clashes as `FOR MIKE`. Mike called this one of Alf's most important jobs.

## Consequences
- The rule is in `CLAUDE.md` in stb-runs, simon and ollie, so every Claude Code session picks it up when it starts. Sessions without a repository (chats, voice) follow the bridge note.
- More notes on the bridge. `status` notes expire after 3 days, so the bridge cleans itself.
- Nothing changes on the phones.
