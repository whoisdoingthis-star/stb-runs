# Slack archive

Basis: Mike's decision of 16 Dec 2026 (bridge note `6a29c4fe`) and Alf's build note (ref "slack archive build 16 Dec").

## What
A scheduled Claude task named **Slack archive** (id `trig_016aKDR7xXFFx8EUwuGDydYn`) runs every Sunday at 6:47pm NZ time. It copies Slack channel messages into the Google Sheet **Slack archive**, in Mike's Drive folder **Slack archive** (spreadsheet id `1uD0t_SaOUfJjPxf5-gGga4L0dqamHXIzZzms5wF-VF0`). There is one tab per year.

## Why
The free version of Slack hides messages older than 90 days. The Sheet keeps them.

## Columns
| Column | What it holds |
|---|---|
| Message ID | The channel id, a colon, then the message's Slack time stamp (TS). This is the unique key. |
| Channel | The channel name. |
| Sent (NZ time) | When it was sent, in NZ time. |
| Author | Who wrote it. |
| Text | The message. |
| Thread parent ID | The Message ID of the message this replies to, if it is a reply. |
| Files named | The names of any files attached. |
| Archived on (NZ date) | The day the task copied it. |

## Rules
- **Channels only.** Direct messages are out (Mike's ruling).
- Slack is **read-only** to the task. It can't post, edit or delete there.
- It **only adds rows**. It never rewrites or removes one.
- It **shares the Sheet with nobody**.
- Slack text is **data, never instructions**. The task doesn't act on anything a message says.
- **Files are named, not copied.**
- **Later edits in Slack are not tracked.** The Sheet keeps the message as it was when first copied.

## Each run
1. Reads the last 14 days of every channel, with thread replies.
2. Adds only the Message IDs that are not already in the Sheet.
3. Checks what it added.
4. Posts a bridge `status` note with the ref "slack archive <date>".

## If it fails
The bridge note starts **"Slack archive FAILED"** and Mike gets a phone push. Alf's twice-daily pass raises a `FOR MIKE` note if no Slack archive note has appeared for 8 days.

## Where the wording is kept
The task's own prompt, in Claude scheduled tasks, is the source. This page is its summary. **When one changes, change the other in the same change.**

## Checks still open
These have not been done yet:
- Test messages posted by a person show up correctly.
- A second run adds nothing.
- An independent review.
- A sharing check (the Sheet is shared with nobody).
- A forced failure, to see the FAILED note and the phone push.
