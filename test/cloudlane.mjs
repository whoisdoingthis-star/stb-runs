import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const here = dirname(fileURLToPath(import.meta.url));
const helper = resolve(here, '../tools/cloud-lane/commonjs-folder.sh');
import { classify, needsClaude, outcome, finishCall, quietNow, LANES, OTHER_REPOS, waitsFor, baseBranchProblem, prepareBranch } from '../tools/cloud-lane.mjs';
let failed = 0;
const t = (name, fn) => { try { fn(); console.log('✓', name); } catch (e) { failed++; console.log('✗', name, '\n ', e.message); } };
t('a ping needs no Claude and is answered straight away', () => {
  const ping = { job_type: 'ping', runs_on: 'cloud', target: 'cloud' };
  assert.equal(classify(ping).mode, 'ping'); assert.equal(needsClaude(ping), false);
  assert.deepEqual(outcome({ mode: 'ping' }), { status: 'done', summary: 'Pong from the cloud lane on GitHub Actions.' });
});
t('stb-runs and Stan’s own jobs run in the repository; web jobs read the web', () => {
  assert.equal(classify({ job_type: 'claude', runs_on: 'cloud', target: 'cloud:stb-runs' }).mode, 'repo');
  assert.equal(classify({ job_type: 'claude', runs_on: 'stan', target: 'build:stan' }).mode, 'repo');
  assert.equal(classify({ job_type: 'claude', runs_on: 'cloud', target: 'cloud:web' }).mode, 'web');
});
t('jobs the GitHub runner can’t reach are held with a reason, never guessed at', () => {
  for (const target of ['cloud:planbench', 'cloud:google', 'cloud:elsewhere']) {
    const c = classify({ job_type: 'claude', runs_on: 'cloud', target });
    assert.equal(c.mode, 'hold'); assert.ok(c.why.length > 10);
  }
  assert.equal(classify({ job_type: 'claude', runs_on: 'laptop', target: 'sandbox' }).mode, 'hold');
});
t('a finished repository job is done only when its checks passed, with the pull request link', () => {
  const ok = outcome({ mode: 'repo', claude: 'success', built: true, checks: 'success', summary: 'Did it.', pr: 'https://x/pr/9', lane: 'stan' });
  assert.equal(ok.status, 'done'); assert.match(ok.summary, /Did it\.[\s\S]*https:\/\/x\/pr\/9/);
  const bad = outcome({ mode: 'repo', claude: 'success', built: true, checks: 'failure', branch: 'bridge/ABC', lane: 'cloud' });
  assert.equal(bad.status, 'held'); assert.match(bad.held, /checks failed/); assert.match(bad.held, /bridge\/ABC/);
});
t('Claude’s own hold, a cancel, a timeout and an error each end the job the right way', () => {
  assert.equal(outcome({ mode: 'web', claude: 'success', holdText: 'Needs live records.' }).status, 'held');
  assert.equal(outcome({ mode: 'repo', claude: 'stopped' }).status, 'paused');
  assert.equal(outcome({ mode: 'web', claude: 'timeout', lane: 'cloud' }).status, 'timed_out');
  assert.equal(outcome({ mode: 'repo', claude: 'timeout', lane: 'stan' }).status, 'failed');
  assert.equal(outcome({ mode: 'web', claude: 'failed' }).status, 'failed');
  assert.equal(outcome({ mode: 'hold', presetWhy: 'Needs Google.' }).held, 'Needs Google.');
});
t('each lane finishes with its own bridge function, and the build lanes only get done, held or failed', () => {
  assert.equal(finishCall('cloud', 'j', { status: 'timed_out' }).fn, 'bridge_cloud_finish');
  assert.equal(finishCall('cloud', 'j', { status: 'timed_out' }).args.p_status, 'timed_out');
  const b = finishCall('stan', 'j', { status: 'paused', held: 'x' });
  assert.equal(b.fn, 'bridge_build_finish'); assert.equal(b.args.p_status, 'failed');
});
t('the lane sleeps while the runs are on, 1 am to 8 am NZ, summer or winter', () => {
  assert.equal(quietNow(new Date('2026-11-29T18:41:00Z')), true);    // 7:41 am NZDT
  assert.equal(quietNow(new Date('2026-11-29T19:41:00Z')), false);   // 8:41 am NZDT
  assert.equal(quietNow(new Date('2026-07-01T14:30:00Z')), true);    // 2:30 am NZST
});
t('Ollie’s and Simon’s jobs run in their own repositories, each with its own brief and checks (0088, 0089)', () => {
  const c = classify({ job_type: 'claude', runs_on: 'ollie', target: 'build:ollie' });
  assert.equal(c.mode, 'repo'); assert.equal(c.repo, 'whoisdoingthis-star/ollie');
  const s = classify({ job_type: 'claude', runs_on: 'simon', target: 'build:simon' });
  assert.equal(s.mode, 'repo'); assert.equal(s.repo, 'whoisdoingthis-star/simon');
  assert.deepEqual(LANES, ['cloud', 'stan', 'ollie', 'simon']);
  for (const lane of ['ollie', 'simon']) {
    assert.equal(OTHER_REPOS[lane].secret, 'OLLIE_REPO_TOKEN');
    assert.match(OTHER_REPOS[lane].brief, new RegExp(`runner-${lane}\\.md$`));
    assert.match(OTHER_REPOS[lane].check, new RegExp(`check-${lane}\\.sh$`));
  }
});
t('a lane waits, unclaimed, until the runner has the Claude key and that lane’s repository token', () => {
  assert.match(waitsFor('stan', { hasKey: false, hasRepo: {} }), /Claude key/);
  assert.equal(waitsFor('stan', { hasKey: true, hasRepo: {} }), '');
  assert.match(waitsFor('ollie', { hasKey: true, hasRepo: { ollie: false } }), /OLLIE_REPO_TOKEN/);
  assert.equal(waitsFor('ollie', { hasKey: true, hasRepo: { ollie: true } }), '');
  assert.match(waitsFor('simon', { hasKey: true, hasRepo: { simon: false } }), /OLLIE_REPO_TOKEN/);
});
t('Ollie’s lane finishes with the build lanes’ finish function', () => {
  assert.equal(finishCall('ollie', 'j', { status: 'done' }).fn, 'bridge_build_finish');
});
t('Simon’s CommonJS build runs inside an ES module package; ES module builds are unaffected (0096)', () => {
  const root = mkdtempSync(join(tmpdir(), 'lane-'));
  try {
    writeFileSync(join(root, 'package.json'), '{ "type": "module" }'); // like stb-runs
    const mk = (name, file) => { const d = join(root, name); mkdirSync(d); writeFileSync(join(d, 'build.js'), file); return d; };
    const cjs = mk('simon', "const fs = require('fs'); console.log('cjs ok');");
    const esm = mk('stan', "import fs from 'node:fs'; console.log('esm ok');");
    const run = (cwd, cmd, args) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    assert.throws(() => run(cjs, 'node', ['build.js']), /require is not defined/);
    run(cjs, 'bash', [helper]);
    assert.equal(run(cjs, 'node', ['build.js']).trim(), 'cjs ok');
    assert.equal(run(esm, 'node', ['build.js']).trim(), 'esm ok');
    assert.match(readFileSync(join(here, '..', 'tools/cloud-lane/check-simon.sh'), 'utf8'), /commonjs-folder\.sh/);
    assert.doesNotMatch(readFileSync(join(here, '..', 'tools/cloud-lane/check-ollie.sh'), 'utf8'), /commonjs-folder/);
    const own = mk('own', "console.log('x');"); writeFileSync(join(own, 'package.json'), '{ "type": "module" }');
    run(own, 'bash', [helper]); assert.equal(readFileSync(join(own, 'package.json'), 'utf8'), '{ "type": "module" }');
  } finally { rmSync(root, { recursive: true, force: true }); }
});
// ---- A base branch for a job, prepared by the lane (decision 0105) ----
const GOOD_BASES = ['bridge/AB12CD', 'bridge/1b25b4', 'claude/hub-step-2', 'claude/fix_the.thing-3', 'voice-build/0f8fad5b-d9cb-469f-a165-70867728950e'];
const BAD_BASES = ['main', 'origin/main', 'refs/heads/main', 'bridge/AB12C', 'bridge/AB12CDE', 'bridge/AB-2CD', 'bridge/../main', 'claude/..', 'claude/a..b',
  'claude/-x', 'claude/x-', 'claude/.hidden', 'claude/a b', ' claude/a', 'claude/a ', 'claude/a/b', 'claude/', 'claude/x.lock', 'claude/a@{1}', 'claude/a;rm -rf',
  'claude/a\nb', 'claude/a$(id)', '-bridge/AB12CD', 'Bridge/AB12CD', 'claude/' + 'a'.repeat(100), 'voice-build/123', 'voice-build/0F8FAD5B-D9CB-469F-A165-70867728950E',
  'voice-build/0f8fad5b-d9cb-469f-a165-70867728950e/x', 'feature/x', '   ', 'claude\\x', 'claude/ä'];
t('a job with no base branch is classified exactly as before (0105)', () => {
  assert.deepEqual(classify({ job_type: 'claude', runs_on: 'stan', target: 'build:stan', base_branch: null }), { mode: 'repo' });
  assert.deepEqual(classify({ job_type: 'claude', runs_on: 'stan', target: 'build:stan' }), { mode: 'repo' });   // before the column exists
  assert.deepEqual(classify({ job_type: 'claude', runs_on: 'stan', target: 'build:stan', base_branch: '' }), { mode: 'repo' });
});
t('a good base branch goes with a repository job', () => {
  for (const base of GOOD_BASES) {
    assert.equal(baseBranchProblem(base, 'ZZ9999'), '', base);
    assert.deepEqual(classify({ code: 'ZZ9999', job_type: 'claude', runs_on: 'stan', target: 'build:stan', base_branch: base }), { mode: 'repo', base });
  }
  assert.equal(classify({ code: 'ZZ9999', job_type: 'claude', runs_on: 'ollie', target: 'build:ollie', base_branch: 'bridge/AB12CD' }).repo, 'whoisdoingthis-star/ollie');
});
t('a bad base branch name holds the job with a plain reason, before Claude starts', () => {
  for (const base of BAD_BASES) {
    const c = classify({ code: 'ZZ9999', job_type: 'claude', runs_on: 'stan', target: 'build:stan', base_branch: base });
    assert.equal(c.mode, 'hold', JSON.stringify(base)); assert.match(c.why, /bridge\/<job code>, claude\/<name> or voice-build\/<id>/);
    assert.ok(!c.why.includes('\n'), 'the reason is one line');
  }
  assert.match(classify({ code: 'AB12CD', job_type: 'claude', runs_on: 'stan', target: 'build:stan', base_branch: 'bridge/ab12cd' }).why, /its own branch/);
  assert.match(classify({ code: 'ZZ9999', job_type: 'claude', runs_on: 'cloud', target: 'cloud:web', base_branch: 'bridge/AB12CD' }).why, /only repository jobs/);
  assert.equal(classify({ code: 'ZZ9999', job_type: 'claude', runs_on: 'cloud', target: 'cloud:google', base_branch: 'bridge/AB12CD' }).why.includes('Google'), true);   // the target's own reason wins
});
t('the job’s Claude still can’t fetch, check out or switch branches: only the lane does (0105)', () => {
  const wf = readFileSync(join(here, '..', '.github/workflows/cloud-lane.yml'), 'utf8').replace(/\r/g, '');
  const lists = [...wf.matchAll(/tools="([^"]*)"/g)].map((m) => m[1]);
  assert.equal(lists.length, 4);
  for (const l of lists) assert.doesNotMatch(l, /git (fetch|checkout|switch|pull|remote|push|reset|clone)/);
  assert.match(wf, /node "\$LANE_JS" prepare/); assert.match(wf, /steps\.ready\.outputs\.held != 'true'/);
  assert.match(wf, /rev-list --count "\$FROM\.\.HEAD"/); assert.match(wf, /--base main/); assert.match(wf, /Stacked on/);
  const uses = wf.split('\n').filter((l) => l.includes('steps.next.outputs.base'));
  assert.ok(uses.length >= 2 && uses.every((l) => /^\s+BASE_BRANCH: \$\{\{ steps\.next\.outputs\.base \}\}$/.test(l)), 'the base branch reaches scripts through env only');
});
{
  const root = mkdtempSync(join(tmpdir(), 'lane-git-'));
  const g = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'init.defaultBranch=main', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try {
    const origin = join(root, 'origin.git'); mkdirSync(origin); g(origin, 'init', '--bare', '-b', 'main');
    const seed = join(root, 'seed'); mkdirSync(seed); g(seed, 'init', '-b', 'main');
    writeFileSync(join(seed, 'a.txt'), 'main\n'); g(seed, 'add', '-A'); g(seed, 'commit', '-m', 'main'); g(seed, 'remote', 'add', 'origin', origin); g(seed, 'push', 'origin', 'main');
    g(seed, 'checkout', '-b', 'claude/step-one'); writeFileSync(join(seed, 'b.txt'), 'step one\n'); g(seed, 'add', '-A'); g(seed, 'commit', '-m', 'step one'); g(seed, 'push', 'origin', 'claude/step-one');
    const stepOne = g(seed, 'rev-parse', 'HEAD');
    const clone = (name) => { g(root, 'clone', '-q', origin, name); return join(root, name); };
    t('no base branch: bridge/<code> is cut from main, counted from origin/main, as before', () => {
      const w = clone('w1'); const r = prepareBranch({ cwd: w, code: 'AB12CD' });
      assert.deepEqual(r, { from: 'origin/main' });
      assert.equal(g(w, 'rev-parse', '--abbrev-ref', 'HEAD'), 'bridge/AB12CD');
      assert.equal(g(w, 'rev-parse', 'HEAD'), g(w, 'rev-parse', 'origin/main'));
    });
    t('a base branch on origin: bridge/<code> is cut from it, and built commits count from there', () => {
      const w = clone('w2'); const r = prepareBranch({ cwd: w, code: 'AB12CD', base: 'claude/step-one' });
      assert.deepEqual(r, { from: stepOne });
      assert.equal(g(w, 'rev-parse', '--abbrev-ref', 'HEAD'), 'bridge/AB12CD'); assert.equal(g(w, 'rev-parse', 'HEAD'), stepOne);
      assert.equal(readFileSync(join(w, 'b.txt'), 'utf8').replace(/\r/g, ''), 'step one\n');
      assert.equal(g(w, 'rev-list', '--count', `${r.from}..HEAD`), '0');   // nothing built yet, though it is ahead of main
      writeFileSync(join(w, 'c.txt'), 'step two\n'); g(w, 'add', '-A'); g(w, 'commit', '-m', 'step two');
      assert.equal(g(w, 'rev-list', '--count', `${r.from}..HEAD`), '1'); assert.equal(g(w, 'rev-list', '--count', 'origin/main..HEAD'), '2');
      assert.throws(() => g(w, 'config', '--get', 'branch.bridge/AB12CD.merge'), 'no tracking: the push names its branch itself');
    });
    t('a base branch pushed after the checkout is fetched by the lane', () => {
      const w = clone('w3');
      g(seed, 'checkout', '-b', 'bridge/EF34GH', 'main'); writeFileSync(join(seed, 'd.txt'), 'later\n'); g(seed, 'add', '-A'); g(seed, 'commit', '-m', 'later'); g(seed, 'push', 'origin', 'bridge/EF34GH');
      const r = prepareBranch({ cwd: w, code: 'AB12CD', base: 'bridge/EF34GH' });
      assert.equal(r.from, g(seed, 'rev-parse', 'HEAD')); assert.equal(g(w, 'rev-parse', 'HEAD'), r.from);
    });
    t('a base branch that isn’t on origin holds the job, and leaves the checkout alone', () => {
      const w = clone('w4'); const r = prepareBranch({ cwd: w, code: 'AB12CD', base: 'claude/not-there', repo: 'whoisdoingthis-star/stb-runs' });
      assert.match(r.held, /claude\/not-there isn't on whoisdoingthis-star\/stb-runs, so job AB12CD was not started/);
      assert.equal(g(w, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main'); assert.equal(g(w, 'branch', '--list', 'bridge/*'), '');
    });
    t('a bad name never reaches git, even if it got past the first check', () => {
      const w = clone('w5');
      for (const base of ['claude/..', '--upload-pack=touch x', 'claude/a b']) assert.match(prepareBranch({ cwd: w, code: 'AB12CD', base }).held, /won't use/);
      assert.match(prepareBranch({ cwd: w, code: '../x', base: '' }).held, /job code/);
      assert.equal(g(w, 'rev-parse', '--abbrev-ref', 'HEAD'), 'main');
    });
    t('Ollie’s and Simon’s checkouts keep no credentials: the lane uses the branches their checkout already fetched', () => {
      const w = clone('w6'); g(w, 'remote', 'set-url', 'origin', join(root, 'unreachable.git'));   // the fetch fails, as with no token
      assert.equal(prepareBranch({ cwd: w, code: 'AB12CD', base: 'claude/step-one' }).from, stepOne);
      const w2 = clone('w7'); g(w2, 'remote', 'set-url', 'origin', join(root, 'unreachable.git'));
      assert.match(prepareBranch({ cwd: w2, code: 'AB12CD', base: 'claude/never' }).held, /isn't on/);
    });
  } finally { rmSync(root, { recursive: true, force: true }); }
}
console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
