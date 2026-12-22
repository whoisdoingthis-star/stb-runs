# Runbook

## The runs aren't there in the morning
1. Open the app → **Get Runs** (date = today). Wait 3 minutes.
2. Still nothing: see what each try said, in Supabase: `select * from fetch_attempts where delivery_date = current_date order by at desc;` (Stan's 9:30pm notice quotes the latest). Then GitHub → **Actions → Fetch tomorrow's run sheets** → the latest run; the summary says what happened.
   - *No tries at all*: is the scheduler on? `select * from cron.job where jobname = 'run-sheet-fetch';` and `select * from cron.job_run_details order by start_time desc limit 5;` ([0092](decisions/0092-fetch-triggered-by-supabase.md)).
   - *Totals don't match*: the run is loaded anyway and Stan leaves the team a note (`loaded_with_mismatch` in `fetch_attempts`; [0112](decisions/0112-load-mismatches-with-a-note-from-2027.md)). Count at the depot. **Sheet checks** in the run's ⋯ menu shows which total is out.
   - *The sheet can't be read* (`check_by_hand`): the layout may have changed. Download the PDF from RouteSmart, **Manually upload runsheet**, read the warnings, and save anyway only if you're satisfied. Once the fifth run is saved, by hand or not, Stan stops trying at the next 15-minute check and, if Mike had already been told the runs were missing, posts an all-clear ([0110](decisions/0110-fetch-stops-when-five-runs-are-in-however-loaded.md)). To fetch again after a hand load, tap **Get Runs**.
   - *Putting 0112 in use*: apply `supabase/proposed-for-alf/0112-…` (it covers 0110's) **before** merging the code. Until it is applied, the first try is 19:05, only fetched runs count, and no mismatch note is posted.
   - *Sign-in failed*: check the RouteSmart password (see below). A screenshot is attached under **Artifacts**.
   - *Job didn't run at all*: GitHub pauses schedules after 60 days without activity; re-enable the workflow on the Actions page.
3. Fallback always works: download from RouteSmart, **Manually upload runsheet**.

## A change was phoned in after 7pm
**Get Runs** for that date. When the sheets land you get "Run 13: 2 details changed" or "No details changed"; **What changed** on the run card lists them. Ticks are kept.

## Get Runs shows an error
| Message | Fix |
|---|---|
| `GITHUB_DISPATCH_TOKEN is not set` | Add the token in Supabase → Edge Functions → Secrets ([setup](setup.md#4-get-runs-button)). |
| `GitHub refused the request (401/403)` | The token expired or lost access. Make a new one, replace the secret. |
| `Invalid JWT` | Turn off *Verify JWT with legacy secret* on the `refetch` function. |
| `This login is not on the family list` | Add them on the Users tab (or switch them back on). |
| Started, but nothing changed after 5 minutes | Look at the job in GitHub Actions (as above). |

## A phone shows an old version
Close the app fully and reopen (twice if needed). The bottom bar colour on Android is fixed at install: remove and re-add the icon to change it.

## Add a family member, change access, forgotten password
Dispatch dashboard → **Users** ([dispatch guide](dispatch-guide.md#users)). If the dashboard itself is unreachable, the same can be done in Supabase: Authentication → Users (login), and the `members` table (name, role, active).

## Locked out of dispatch
If no dispatcher can sign in: Supabase SQL editor → `update public.members set role = 'dispatcher', active = true where email ilike '<your email>';`

## Change a password or key
| What | Steps |
|---|---|
| RouteSmart password | Change it in RouteSmart, then GitHub **Settings → Secrets → Actions → `ROUTESMART_PASSWORD`** → update. |
| Supabase secret key | Supabase **Project Settings → API Keys** → create a new secret key, update GitHub secret `SUPABASE_SERVICE_ROLE_KEY`, run the fetch once (dry run) to test, then revoke the old key. |
| GitHub dispatch token | Regenerate in GitHub, update Supabase secret `GITHUB_DISPATCH_TOKEN`. |

## Change the database
Edit `sql/schema.sql` (re-runnable), run the new part in the Supabase SQL editor, update [data model](data-model.md), `npm run check`, commit. See [CONTRIBUTING](../CONTRIBUTING.md).

## Remove an accidental tick
Ticks are never changed from the app; normally Undo is the fix (the history keeps both). If a tap was a mistake that shouldn't be in the record at all (a test tap away from the address, whose GPS would skew the letterbox position), a dispatcher can delete it by hand, with the owner's say-so:
1. In the Supabase SQL editor, list that address's taps for the day (`tap_events` joined to `runs` on `run_id`, filtered by `address_key` and `delivery_date`).
2. Delete only the mistaken rows by `id`. The previous tick becomes the current one again.
3. Add a line to `dispatch_history` (entity `tap_events`, action `delete`, a note of what and why) so the Change log shows it.

Done once so far: 9 Nov 2026, an accidental untick and re-tick at Hulme 447 (Run 8), at Mike's request; Lisa's 5:23 am tick kept.

## Find a delivery photo
Supabase **Storage → delivery-photos → date → route**. The `photos` table lists who took each one, when and where.

## Stan's end-of-day email
The evening job (`.github/workflows/training-digest.yml`, [decision 0065](decisions/0065-stans-school.md)) is a dry run until it can send. To switch it on (Mike):
1. In Resend (the account Ollie uses), **Domains → Add domain**: a domain you own (for example a Zalense one), and add the DNS records it shows. Until a domain is verified, Resend only delivers to the account owner's own address.
2. **API Keys → Create**: "STB end-of-day email", sending access only.
3. In GitHub, **stb-runs → Settings → Secrets and variables → Actions → New repository secret**: `RESEND_API_KEY` (the key) and `EMAIL_FROM` (for example `Stan <stan@your-domain>`).
4. **Actions → Stan's end-of-day email → Run workflow**, with *Dry run* ticked first: it lists who would get which cards. Run it again without to send.

Nobody is ever sent the same card twice (`training_emails`). To send a card again to someone, delete that row in Supabase.

## A new driver can't go on duty
They need the New driver course in Stan's School and its four practice tasks in Sandbox Stan, signed in on that phone so it counts. Dispatch → People shows what's left. If they already know the job, untick **Needs training** there.

## Backups (Google Drive, every night)
The Supabase plan is free, so Supabase keeps no backups. Every night at 10 pm a Google Apps Script in Mike's Google account ("STB backup", the code is `tools/gdrive-backup.gs`) saves a full copy of the database, every table, into the Drive folder **STB backups** as `stb-YYYY-MM-DD.json.gz`: 30 nightly copies, plus the 1st of each month for a year ([decision 0079](decisions/0079-nightly-backup-to-drive.md)). Photos stay in Supabase Storage too, and each night the same script copies any photo it hasn't copied yet into **STB backups/photos** ([decision 0080](decisions/0080-photo-copies-and-size-watch.md)). **How full?** Dispatch shows a red banner at 70% of the free plan's database (500 MB) or photo storage (1 GB), saying what to do; any Claude session can check with `select * from stb_usage();`.
- **Is it running?** Ask any Claude session "when did the backup last run?" (`select device, last_seen from bridge_status() where device = 'gdrive-backup'`). A failed night also emails Mike (Apps Script does that).
- **Set it up again** (new Google account, lost script): a Claude session runs `select bridge_open_enrolment('gdrive-backup');` (first `update bridge_devices set secret_hash = '!' where device = 'gdrive-backup';` to forget the old secret), then paste the script into a new Apps Script project and press **Run** on `setup` within 30 minutes.
- **Restore:** give a Claude session the file and say what to bring back (one table, one run, everything). It reads the copy and writes the rows back with Mike in the chat (changing live records is Mike's call). The copy holds customer addresses and door codes: it stays in Mike's Drive.

## Where does a job run: cloud or laptop?
Cloud by default ([decision 0081](decisions/0081-cloud-lane-for-bridge-jobs.md), bridge decision B012): repository work, web checks, reading the database and anything through Drive, Gmail or Calendar runs in a cloud Claude session or a cloud scheduled task, so Mike's laptop can be off. Only work that needs the laptop itself (its own files or apps, the `sandbox` and `mods` folders, a site signed in only there) goes to the laptop through the bridge. App changes still go through voice builds. Ask Mike before disabling or moving any live job. Before working on anything shared, read the bridge notes and write a claim note; release it with a handover note.
- **Send a job to the cloud:** `select bridge_enqueue('cloud:web', 'what Mike asked, in his words');` (targets `cloud:stb-runs` and `cloud:web` run unattended; `cloud:google` and `cloud:planbench` are held for a chat session). The GitHub workflow **Bridge cloud lane** in stb-runs checks every hour at :41 (not 1 am to 8 am NZ) and also takes Stan's jobs from Alf; to run it now, press **Run workflow** on its page under Actions, or ask any Claude session to start it ([decision 0087](decisions/0087-cloud-lane-on-github-actions.md)). Work goes to a `bridge/<code>` branch as a draft pull request; the result is a bridge note. Jobs that need Claude stay queued until the repository has a Claude key (`CLAUDE_CODE_OAUTH_TOKEN`); pings run without one. The old scheduled task **STB bridge cloud lane** is paused. The same workflow takes **Ollie's** jobs from Alf, in the ollie repository, once the secret `OLLIE_REPO_TOKEN` is added; From [decision 0089](decisions/0089-simon-lane-on-the-cloud-runner.md) it also takes **Simon's** jobs, in the simon repository, with the same token (Simon's own SQL tests still run in his apply thread; his build is CommonJS, so the check gives his folder its own `package.json` with `"type": "commonjs"`, [decision 0096](decisions/0096-simon-build-runs-as-commonjs.md)).
- **Not pushed means held, never done** (16 Dec 2026, after job 1B25B4's push was refused in run 49751084565 and the job was still recorded as done): if the push of `bridge/<code>` fails, or the draft pull request can't be opened, the job ends **held**, quoting git's or GitHub's own error line (with any token taken out). The lane's GitHub token can't change workflow files, so a job whose own commits touch `.github/workflows/` is held **before** pushing, saying it must be pushed from an attended laptop session; for Stan's jobs the commits are saved with the run for 7 days as the artifact `bridge-<code>-patch` (apply with `git am`). Ollie's and Simon's repositories are private, so their commits are not saved there.
- **A job that builds on an earlier branch** ([decision 0105](decisions/0105-lane-base-branch.md)): give it a base branch (below). Before Claude starts, the lane fetches that branch and cuts `bridge/<code>` from it; a refused name, or a branch that isn't on the repository, ends the job held with the reason, and Claude never starts. The draft pull request still targets main and says what it was stacked on: merge the base first. Ollie's and Simon's checkouts keep no token, so there the lane uses the branches their checkout fetched a moment before.
- **Check it:** `select * from bridge_status() where device = 'cloud';` (last run, waiting jobs, today's use in `info`) and `select * from bridge_queue();`. A cloud job's result is a shared note under `cloud`.
- **Stop it:** `select bridge_pause(true);` stops both lanes (the running cloud job stops within a minute); `bridge_cancel(code)` stops one job. Change its daily limit with `bridge_cloud_caps(jobs, minutes)` (8 and 120 now).
- **A job needs the laptop after all:** the runner hands it back with `bridge_reroute(code, 'laptop', why)`; the laptop picks it up when it's on.

**Lisa's Claude on the bridge** ([decision 0085](decisions/0085-lisas-claude-on-the-bridge.md)): her Ollie connector reads and posts notes with its own key.
- **Connect (or reconnect) the connector:** a Claude session runs `select bridge_guest_open_enrolment('lisa', 30);`, then the Ollie connector calls `bridge_guest_enrol('lisa', '<its key>')` with the public key within 30 minutes. The key stays a connector secret; never put it in a note, the repository or a chat.
- **Cut her off:** `update bridge_guests set secret_hash = '!' where guest = 'lisa';` (reconnect as above).
- **Is it working?** `select last_used from bridge_guests where guest = 'lisa';`

## Numbers and Alf's jobs (decision 0086)
- **Before writing a decision or lesson:** `select bridge_reserve_number('stb-decision', 'stan', 'title', 'thread or branch');` (or `'stb-lesson'`). Use the number it gives, never one from a note. Dropped the work? `select bridge_number_mark('stb-decision', 87, 'abandoned');`. See them all: `select * from bridge_numbers_for('stb-decision');`. `npm run check` fails if two decision files share a number.
- **Start of every build session:** `select * from bridge_notes_for(array['alf','stan']);` then `select * from bridge_inbox('stan');`. To take a job: `select * from bridge_claim_build('stan', 'session');`, work on a branch ending in a draft PR, then `select bridge_build_finish('<job id>', 'done', 'what was done, PR link', null, '<branch>');` (or `'held'` with why). The result reaches Alf by itself.
- **Alf sends a job:** `select bridge_dispatch('stan', 'title', 'what to do', 2, 'plan item: note id or decision', array['stb-decision']);`. Tier 1 plan or check, tier 2 in-plan build to a draft PR, tier 3 waits for Mike. Risky words raise it to tier 3 by themselves.
- **What's new for sessions that dispatch jobs (16 Dec 2026, [decision 0105](decisions/0105-lane-base-branch.md)): a base branch.** When a job must carry on from an earlier job's unfinished work, add the branch as the last argument: `select bridge_dispatch('stan', 'Step two', 'what to do', 2, 'plan item', p_base_branch => 'bridge/AB12CD');` (the same `p_base_branch` works on `bridge_enqueue`). Use it only when the earlier branch isn't merged yet; once it is, leave it out and the job starts from main as usual. Names allowed: `bridge/<job code>`, `claude/<name>`, `voice-build/<request id>`; anything else is refused straight away. The pull request shows the earlier commits too until the base is merged, so merge in order. Live once Alf applies `supabase/proposed-for-alf/0105-lane-base-branch.sql`.
- **Mike says yes to a tier 3 job:** `select bridge_allow('<code>');`, only on Mike's own words. **Look back:** `select * from bridge_dispatch_audit(14);`. **Stop everything:** `select bridge_pause(true);`.

## The weekly Slack archive
A scheduled Claude task copies Slack channel messages into a Google Sheet every Sunday evening. What it does, its rules and what to do if it fails: [Slack archive](slack-archive.md).

## Known open items
- The end-of-day email needs a verified domain and a Resend key (above).
- Rotate the Supabase secret key: it was shown in a screenshot during setup (8 Nov 2026). Kept for the proof of concept by choice.
- Change the RouteSmart password: it was shared in a chat during setup (8 Nov 2026), and may be a shared login.
- Photos that fail to upload with no signal are only retried while the photo screen is open.
