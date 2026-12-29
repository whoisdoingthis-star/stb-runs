# 0115. Phones keep only recent runs, and a tick is never dropped

- **Date:** 2026-12-30
- **Status:** Accepted
- **Stated by:** Mike, 30 Dec 2026, during the run: "It looks like ticks aren't flowing through. Lisa said she's had to redo ticks". How it is fixed is Claude's call. Number reserved on the bridge.

## Context
A phone gives a web app about 5 MB. Every run opened was kept there with its ticks and never cleared. When a save failed the app ignored it, so new ticks were never queued for sending and went at the next refresh. The cause was worked out from the server's logs and the amount of data, not seen on Lisa's phone.

## Decision
- When the app opens, saved copies of runs more than three days old are cleared from the phone. The database has them all.
- If the phone still fills up, everything before today goes and the save is tried again.
- A run with a tick waiting to be sent is never cleared.
- If there is still no room, the tick is held while the app is open and counts as "to send".
- A send with no answer after 25 seconds no longer blocks later ones. Every tick has its own id, so sending twice is harmless.
- Demo mode clears nothing: there the phone has the only copy.

## Consequences
- Opening a run more than three days old needs signal.
- Ticks lost before this fix can't be recovered from the phone; they have to be entered again.
- Not built: telling dispatch when a driver on a run has stopped sending ticks.
