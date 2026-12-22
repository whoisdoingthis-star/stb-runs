# 0111. Closing a run remembers the drivers typed before

- **Date:** 2026-12-22
- **Status:** Accepted
- **Stated by:** Mike, 22 Dec 2026, in the Alf project: "update the dispatch board so that when we manually close it off, and add a driver, it has that driver to select from in future". Number reserved on the bridge.

## Context
Close run… listed only the people with a login. Anyone else was typed under *Someone else…* every time, though the name was already saved on the run.

## Decision
- The Driver list is the people whose access is on, then every other name recorded as the driver of a past run (the latest 1,000), A to Z, then *Someone else…*.
- **The past runs are the list.** No new table, unlike `helper_names` and `spare_people`: names already typed appear straight away, nobody has to look after a second list, and correcting a run corrects the list.
- A typed name that matches one in the list, ignoring capitals and spaces, is saved as it is already spelt.
- Someone whose access is switched off doesn't come back through their old runs.

## Consequences
- To take a mistyped name off the list, reopen the runs closed with it and close them with the right name.
- Someone who stops driving stays in the list. If it gets long, show only the names from recent months.
- These names are for the record only: they have no login and don't appear in the day plan or on *Who's with you?*.
- If the past names can't be loaded, the list is the people with access, as before.
