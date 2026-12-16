// The bridge's cloud lane, run by GitHub Actions (decision 0087). Used only by .github/workflows/cloud-lane.yml.
//   node tools/cloud-lane.mjs next          claim the next job (cloud lane, then Stan's lane); writes the job to $JOB_FILE
//   node tools/cloud-lane.mjs should-stop   prints "stop" if the job was cancelled or the kill switch is on
//   node tools/cloud-lane.mjs prepare       in the job's repository: cut bridge/<code> from main, or from the job's base branch (0105)
//   node tools/cloud-lane.mjs push          push bridge/<code>, or say in $PUSH_FILE why it wasn't (never "done" then)
//   node tools/cloud-lane.mjs pr-failed     the draft pull request couldn't be opened: say so in $PUSH_FILE
//   node tools/cloud-lane.mjs finish        record how it ended, with the bridge's own finish function
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Claude never gets them. The logs are public, so this prints only
// job codes, lanes and statuses: never the request, the summary or anything Claude wrote.

import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

/** Nothing runs while the paper runs are on, 1 am to 8 am NZ (as voice builds, 0065). Not imported from
 *  build-queue.mjs: that file runs its own command when loaded. */
export const nzHour = (now = new Date()) => Number(new Intl.DateTimeFormat('en-NZ', { timeZone: 'Pacific/Auckland', hour: 'numeric', hourCycle: 'h23' }).format(now));
export const quietNow = (now = new Date()) => { const h = nzHour(now); return h >= 1 && h < 8; };

const URL_ = (process.env.SUPABASE_URL || '').replace(/\/+$/, ''); const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const out = (k, v) => { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`); console.log(`${k}=${v}`); };
const rest = (path, init = {}) => fetch(`${URL_}/rest/v1/${path}`, { ...init, headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
const rpc = async (fn, args = {}) => { const r = await rest(`rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) }); if (!r.ok) throw new Error(`${fn}: ${r.status}`); return r.json(); };
const read = (f) => { try { return f ? fs.readFileSync(f, 'utf8').trim() : ''; } catch { return ''; } };

/** The lanes this runner serves, in the order it looks at them (Ollie 0088, Simon 0089). */
export const LANES = ['cloud', 'stan', 'ollie', 'simon'];

/** Lanes whose work lives in another repository: checked out next to stb-runs with that repository's own token
 *  (decision 0088). `secret` names the GitHub Actions secret holding a token for that repository only. */
export const OTHER_REPOS = {
  ollie: { repo: 'whoisdoingthis-star/ollie', dir: 'lane-repo', secret: 'OLLIE_REPO_TOKEN', brief: 'tools/cloud-lane/runner-ollie.md', check: 'tools/cloud-lane/check-ollie.sh' },
  // One fine-grained token reaches both private lane repositories (ollie and simon), and nothing else (0089).
  simon: { repo: 'whoisdoingthis-star/simon', dir: 'lane-repo', secret: 'OLLIE_REPO_TOKEN', brief: 'tools/cloud-lane/runner-simon.md', check: 'tools/cloud-lane/check-simon.sh' },
};

/**
 * What the runner does with a job. `mode` is how it runs: ping (no Claude), repo (in stb-runs, ending in a draft pull
 * request), web (reading the web only), or hold (finish it held at once, with `why`).
 */
export function classify(job) {
  const c = classifyTarget(job);
  const base = job ? (job.base_branch ?? '') : '';   // ?? '': the lane still works before the column exists
  if (!base || c.mode === 'none' || c.mode === 'hold') return c;
  const bad = baseBranchProblem(base, job.code);
  if (bad) return { mode: 'hold', why: bad };
  if (c.mode !== 'repo') return { mode: 'hold', why: `The job names a base branch (${base}), but only repository jobs are built on a branch. Re-queue it without one.` };
  return { ...c, base };
}
function classifyTarget(job) {
  if (!job) return { mode: 'none' };
  if (job.job_type === 'ping') return { mode: 'ping' };
  if (job.runs_on === 'stan') return { mode: 'repo' };
  if (OTHER_REPOS[job.runs_on]) return { mode: 'repo', repo: OTHER_REPOS[job.runs_on].repo };
  if (job.runs_on !== 'cloud') return { mode: 'hold', why: `This runner serves the cloud, Stan, Ollie and Simon lanes, not "${job.runs_on}".` };
  switch (job.target) {
    case 'cloud:stb-runs': return { mode: 'repo' };
    case 'cloud:web': return { mode: 'web' };
    case 'cloud:planbench': return { mode: 'hold', why: 'The GitHub runner can only reach stb-runs. Do planbench jobs in a Claude chat session.' };
    case 'cloud:google': return { mode: 'hold', why: 'Google Drive, Docs, Sheets and Calendar need Mike’s connectors, which the GitHub runner doesn’t have. Do it in a Claude chat session.' };
    default: return { mode: 'hold', why: `Unknown cloud target "${job.target}".` };
  }
}
/**
 * A job may name a base branch (decision 0105): the lane, never the job's Claude, fetches it and cuts bridge/<code>
 * from it instead of from main. Only these shapes are accepted, and nothing else gets near git:
 *   bridge/<6 letters or digits>   an earlier bridge job's branch
 *   claude/<name>                  a Claude session's branch: letters and digits in groups joined by one . _ or -
 *   voice-build/<id>               a held voice build's branch (its request id, a lower-case uuid)
 * So "..", a leading "-", spaces, "refs/", "@{", slashes inside the name, ".lock" and anything over 100 characters fail.
 * The same rule is in sql/schema.sql (bridge__base_branch_ok).
 */
export const BASE_BRANCH_PATTERNS = [
  /^bridge\/[A-Za-z0-9]{6}$/,
  /^claude\/[A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*$/,
  /^voice-build\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
];
/** '' when the base branch is fine (or there is none), otherwise the plain reason the job is held. */
export function baseBranchProblem(base, code = '') {
  if (base === null || base === undefined || base === '') return '';
  const name = String(base);
  const shown = JSON.stringify(name.length > 60 ? name.slice(0, 60) + '…' : name);
  const ok = name.length <= 100 && !name.endsWith('.lock') && BASE_BRANCH_PATTERNS.some((re) => re.test(name));
  if (!ok) return `The job names a base branch the lane won't use: ${shown}. A base branch must be bridge/<job code>, claude/<name> or voice-build/<id>. Re-queue it with the right name, or with none to start from main.`;
  if (code && name.toLowerCase() === `bridge/${String(code).toLowerCase()}`) return `The job names its own branch (${name}) as its base branch. Re-queue it with the earlier job's branch, or with none.`;
  return '';
}

/** Only pings run without a Claude key; anything else stays queued (not claimed) until the key is in the repository. */
export const needsClaude = (job) => !!job && job.job_type !== 'ping';
/** A lane in another repository waits (unclaimed) until the runner has that repository's token. */
export const waitsFor = (lane, { hasKey, hasRepo }) => {
  if (!hasKey) return 'no Claude key in this repository\'s secrets yet';
  if (OTHER_REPOS[lane] && !hasRepo[lane]) return `no ${OTHER_REPOS[lane].secret} in this repository's secrets yet`;
  return '';
};

/** How a job ended. Returns the status for the bridge's finish function, and the summary or the reason it was held. */
export function outcome({ mode, presetWhy, holdText, claude, built, checks, summary, branch, pr, lane, pushHeld }) {
  if (mode === 'ping') return { status: 'done', summary: 'Pong from the cloud lane on GitHub Actions.' };
  if (mode === 'hold') return { status: 'held', held: presetWhy || 'Held by the runner.' };
  if (claude === 'stopped') return { status: 'paused', held: 'Stopped: the job was cancelled or the bridge was paused.' };   // a cancelled job stays cancelled in the bridge
  if (holdText) return { status: 'held', held: holdText.slice(0, 2000), summary: summary || null };
  const notPushed = pushHeld ? ` ${pushHeld}` : '';
  if (claude === 'timeout') return { status: lane === 'cloud' ? 'timed_out' : 'failed', held: ('Ran out of time before finishing.' + (branch ? ` Work so far is on ${branch}.` : '') + notPushed).slice(0, 2000) };
  if (claude !== 'success') return { status: 'failed', held: ('Claude did not finish (it stopped with an error).' + notPushed).slice(0, 2000) };
  // Work that isn't on GitHub isn't done (run 49751084565: the push was refused and the job was still recorded as done).
  if (mode === 'repo' && built && pushHeld) return { status: 'held', held: pushHeld.slice(0, 2000), summary: summary || null };
  if (mode === 'repo' && built && !branch && !pr) return { status: 'held', held: 'Work was built but the lane did not push it, so nothing is on GitHub. See the run log.', summary: summary || null };
  const where = [pr && `Draft pull request: ${pr}`, !pr && branch && `Branch: ${branch}`].filter(Boolean).join(' ');
  if (mode === 'repo' && built && checks !== 'success') return { status: 'held', held: 'The checks failed, so this needs a look before anything else.' + (where ? ' ' + where : ''), summary: summary || null };
  return { status: 'done', summary: ((summary || 'Done.').slice(0, 3400) + (where ? `\n\n${where}` : '')) };
}

const gitIn = (cwd) => (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }).trim();

/**
 * Get the job's branch ready, in the job's repository (cwd), before its Claude starts (decision 0105).
 * No base branch: `git checkout -b bridge/<code>` from where the checkout is (main), exactly as before; counted from origin/main.
 * A base branch: fetch it from origin and cut bridge/<code> from it; counted from the commit it was cut at. The fetch uses
 * whatever credentials the checkout kept (Stan's lane keeps them; Ollie's and Simon's checkouts don't, so the fetch fails
 * there and the lane uses the copy their checkout fetched a moment before, with fetch-depth 0). Not there either: held.
 * Returns { from } to count built commits from, or { held } with the plain reason.
 */
export function prepareBranch({ cwd = '.', code, base = '', repo = '' }) {
  const git = gitIn(cwd);
  if (!/^[A-Za-z0-9]{6}$/.test(String(code || ''))) return { held: `The lane got a job code it can't use for a branch name.` };
  const mine = `bridge/${code}`;
  if (!base) { git('checkout', '-b', mine); return { from: 'origin/main' }; }
  const bad = baseBranchProblem(base, code);
  if (bad) return { held: bad };
  const ref = `refs/remotes/origin/${base}`;
  try { git('fetch', '--no-tags', 'origin', `+refs/heads/${base}:${ref}`); } catch { /* no credentials or no such branch: look below */ }
  let sha = '';
  try { sha = git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`); } catch { sha = ''; }
  if (!sha) return { held: `The base branch ${base} isn't on ${repo || 'the repository'}, so job ${code} was not started. Push that branch (or name the right one) and re-queue the job.` };
  git('checkout', '--no-track', '-b', mine, sha);
  return { from: sha };
}

/** The plain line from git's own error output that says what went wrong, with any credentials taken out. */
export function gitErrorLine(stderr) {
  const lines = String(stderr || '').replace(/https?:\/\/[^@\s/]*@/g, 'https://').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const line = lines.find((l) => /remote rejected|\[rejected\]/.test(l)) || lines.find((l) => /^(error|fatal|remote: error):?/i.test(l)) || lines[lines.length - 1] || 'no error text';
  return line.slice(0, 300);
}
const WORKFLOWS_HOLD = (code, what) => `${what} The lane can't change workflow files (.github/workflows/): its GitHub token isn't allowed to. Push job ${code}'s work from an attended laptop session instead.`;
/** Why a push failed, in plain words, quoting git's error line. */
export function pushProblem(stderr, code, branch) {
  const line = gitErrorLine(stderr);
  if (/workflows?\b.*permission|without `?workflows?`? permission/i.test(String(stderr))) return WORKFLOWS_HOLD(code, `GitHub refused the push of ${branch}: "${line}".`);
  return `The lane couldn't push ${branch}, so nothing is on GitHub: "${line}". Look at the run, then re-queue the job.`;
}
/** Files under .github/workflows/ that the job's own commits change (from where its branch was cut). */
export function workflowChanges(cwd, from) {
  const out = gitIn(cwd)('diff', '--name-only', `${from}..HEAD`, '--', '.github/workflows');
  return out ? out.split('\n').filter(Boolean) : [];
}
/**
 * Push bridge/<code> (decision 0087), but first look for changes to workflow files: GitHub refuses those from the lane,
 * so they are held before pushing, with the commits saved as a patch when `patchFile` is given.
 * Returns { branch, sha } or { held }.
 */
export function pushBranch({ cwd = '.', code, from = 'origin/main', remote = 'origin', patchFile = '' }) {
  const git = gitIn(cwd); const branch = `bridge/${code}`;
  const wf = workflowChanges(cwd, from);
  if (wf.length) {
    let saved = '';
    if (patchFile) { try { fs.writeFileSync(patchFile, git('format-patch', '--stdout', `${from}..HEAD`) + '\n'); saved = ` Its commits are saved with the GitHub run for 7 days, as bridge-${code}-patch (apply with git am).`; } catch { saved = ''; } }
    return { held: WORKFLOWS_HOLD(code, `This job changed ${wf.join(', ')}, so the lane didn't push it.${saved}`), patch: saved ? patchFile : '' };
  }
  try { execFileSync('git', ['push', remote, `HEAD:refs/heads/${branch}`], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }); }
  catch (e) { return { held: pushProblem(e.stderr || e.message, code, branch) }; }
  return { branch, sha: git('rev-parse', 'HEAD') };
}
/** The branch is pushed but the draft pull request couldn't be opened. */
export const prProblem = (stderr, branch) => `${branch} is pushed, but the lane couldn't open its draft pull request: "${gitErrorLine(stderr)}". Open it by hand from ${branch}.`;

/** The finish call for a job's lane: the cloud lane and the build lanes each have their own (0081, 0086). */
export function finishCall(lane, id, o, branch, sha) {
  const args = { p_job: id, p_status: o.status, p_summary: o.summary || null, p_held_reason: o.held || null, p_branch: branch || null, p_commit_sha: sha || null };
  if (lane === 'cloud') return { fn: 'bridge_cloud_finish', args };
  const status = ['done', 'held', 'failed'].includes(o.status) ? o.status : 'failed';   // the build lanes take only these three
  return { fn: 'bridge_build_finish', args: { ...args, p_status: status } };
}

const cmd = process.argv[2];
if (cmd === 'next') {
  if (!URL_ || !KEY) { console.log('No Supabase details here, so nothing to do.'); out('has', 'false'); process.exit(0); }
  if (quietNow() && process.env.FORCE !== 'true') { console.log('The runs are on (1 am to 8 am NZ). Jobs wait until 8 am.'); out('has', 'false'); process.exit(0); }
  const hasKey = process.env.HAS_AGENT_KEY === 'true';
  const hasRepo = { ollie: process.env.HAS_OLLIE_REPO === 'true', simon: process.env.HAS_OLLIE_REPO === 'true' };
  for (const lane of LANES) {
    const waiting = await (await rest(`bridge_jobs?select=id,code,job_type,target,runs_on&status=eq.queued&runs_on=eq.${lane}&order=created_at.asc&limit=1`)).json();
    const next = Array.isArray(waiting) ? waiting[0] : null;
    if (!next) { console.log(`${lane}: nothing waiting.`); continue; }
    const missing = needsClaude(next) && classify(next).mode !== 'hold' ? waitsFor(lane, { hasKey, hasRepo }) : '';
    if (missing) { console.log(`${lane}: job ${next.code} waits: ${missing}.`); continue; }
    const got = lane === 'cloud' ? await rpc('bridge_claim_cloud') : await rpc('bridge_claim_build', { p_build: lane, p_runner: 'github' });
    const job = Array.isArray(got) ? got[0] : null;
    if (!job) { console.log(`${lane}: nothing claimed (paused, a job already running, or today's limit reached).`); continue; }
    let c = classify(job);
    const gap = needsClaude(job) && c.mode !== 'hold' ? waitsFor(lane, { hasKey, hasRepo }) : '';
    if (gap) c = { mode: 'hold', why: `The runner has ${gap}.` };
    if (process.env.JOB_FILE) fs.writeFileSync(process.env.JOB_FILE, `# Bridge job ${job.code}\n\n- Lane: ${lane}\n- Target: ${job.target}\n${job.title ? `- Title: ${job.title}\n` : ''}${job.plan_ref ? `- Plan item: ${job.plan_ref}\n` : ''}${job.tier ? `- Tier: ${job.tier}\n` : ''}${c.base ? `- Base branch: ${c.base} (the lane has already cut your branch from it; don't fetch or switch branches)\n` : ''}${(job.numbers || []).length ? `- Numbers reserved for it: ${job.numbers.map((n) => n.number).join(', ')}\n` : ''}- Requested by: ${job.requested_by || 'Mike'}\n\n## The request\n\n${job.request || ''}\n`);
    if (c.why && process.env.HOLD_FILE) fs.writeFileSync(process.env.HOLD_FILE, c.why);
    out('has', 'true'); out('id', job.id); out('code', job.code); out('lane', lane); out('mode', c.mode); out('base', c.base || '');
    const other = OTHER_REPOS[lane];
    out('repo', other ? other.repo : ''); out('dir', other ? other.dir : '.'); out('brief', other ? other.brief : 'tools/cloud-lane/runner.md'); out('check', other ? other.check : '');
    out('minutes', Math.max(1, Math.min(240, job.max_minutes || 45))); out('turns', Math.max(5, Math.min(300, job.max_turns || 80)));
    process.exit(0);
  }
  out('has', 'false');
} else if (cmd === 'prepare') {
  // Run in the job's repository by the workflow's "Get ready" step. BASE_BRANCH has already passed the check in `next`.
  const r = prepareBranch({ code: process.env.CODE, base: process.env.BASE_BRANCH || '', repo: process.env.REPO_NAME || 'stb-runs' });
  if (r.held) {
    if (process.env.HOLD_FILE) fs.writeFileSync(process.env.HOLD_FILE, r.held);
    console.log(`Job ${process.env.CODE}: held before starting (base branch).`); out('held', 'true');
  } else { out('held', 'false'); out('from', r.from); }
} else if (cmd === 'push') {
  // Run in the job's repository by "Keep it on a branch". PUSH_REMOTE carries the token for Ollie's and Simon's repositories.
  const r = pushBranch({ code: process.env.CODE, from: process.env.FROM || 'origin/main', remote: process.env.PUSH_REMOTE || 'origin', patchFile: process.env.PATCH_FILE || '' });
  if (r.held) { if (process.env.PUSH_FILE) fs.writeFileSync(process.env.PUSH_FILE, r.held); console.log(`Job ${process.env.CODE}: not pushed, held.`); out('pushed', 'false'); if (r.patch) out('patch', fs.realpathSync(r.patch)); }
  else { out('pushed', 'true'); out('name', r.branch); out('sha', r.sha); }
} else if (cmd === 'pr-failed') {
  if (process.env.PUSH_FILE) fs.writeFileSync(process.env.PUSH_FILE, prProblem(read(process.env.PR_ERR), `bridge/${process.env.CODE}`));
  console.log(`Job ${process.env.CODE}: the draft pull request wasn't opened, held.`);
} else if (cmd === 'should-stop') {
  const id = process.env.JOB_ID; if (!id || !URL_ || !KEY) process.exit(0);
  try {
    const s = await rpc(process.env.LANE === 'cloud' ? 'bridge_cloud_should_stop' : 'bridge_build_should_stop', { p_job: id });
    if (s) console.log('stop');
  } catch { /* can't reach the bridge: carry on, the time limit still holds */ }
} else if (cmd === 'finish') {
  const id = process.env.JOB_ID; if (!id || !URL_ || !KEY) process.exit(0);
  let summary = '';
  try { summary = String(JSON.parse(read(process.env.CLAUDE_OUT) || '{}').result || ''); } catch { summary = ''; }
  summary = read(process.env.SUMMARY_FILE) || summary;
  const holdFromNext = process.env.MODE === 'hold' ? read(process.env.HOLD_FILE) : '';
  const o = outcome({
    mode: process.env.MODE, presetWhy: holdFromNext, holdText: process.env.MODE === 'hold' ? '' : read(process.env.HOLD_FILE),
    claude: process.env.CLAUDE_RESULT, built: process.env.BUILT === 'true', checks: process.env.CHECKS,
    summary, branch: process.env.BRANCH, pr: process.env.PR_URL, lane: process.env.LANE, pushHeld: read(process.env.PUSH_FILE),
  });
  const { fn, args } = finishCall(process.env.LANE, id, o, process.env.BRANCH, process.env.COMMIT_SHA);
  let ok = false; try { ok = await rpc(fn, args); } catch (e) { console.log(`Couldn't record it: ${e.message}`); }
  console.log(`Job ${process.env.CODE || id}: ${args.p_status}${ok ? '' : ' (not recorded)'}`);
  if (!ok) process.exit(1);
}
