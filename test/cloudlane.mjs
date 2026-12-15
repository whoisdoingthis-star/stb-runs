import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const here = dirname(fileURLToPath(import.meta.url));
const helper = resolve(here, '../tools/cloud-lane/commonjs-folder.sh');
import { classify, needsClaude, outcome, finishCall, quietNow, LANES, OTHER_REPOS, waitsFor } from '../tools/cloud-lane.mjs';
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
console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
