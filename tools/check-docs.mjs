// Documentation checks (docs as code). See CONTRIBUTING.md.
//
//   node tools/check-docs.mjs                 static checks on the working tree
//   node tools/check-docs.mjs --diff A B      also: docs gate and version bump for commits A..B
//
// Exits 1 with a list of problems, so CI fails the change.
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const problems = [];
const fail = (m) => problems.push(m);
const git = (cmd) => execSync(`git ${cmd}`, { encoding: 'utf8' }).trim();
const tracked = git('ls-files').split('\n').filter(Boolean);

// 1. Every relative link in Markdown points at something that exists.
for (const f of tracked.filter((x) => x.endsWith('.md'))) {
  const text = fs.readFileSync(f, 'utf8');
  for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = m[1];
    if (/^(https?:|mailto:|#)/.test(target)) continue;
    const file = target.split('#')[0];
    const resolved = path.normalize(path.join(path.dirname(f), file));
    if (!fs.existsSync(resolved)) fail(`${f}: broken link to ${target}`);
  }
}

// 1b. Every decision record is in the index (lesson L-005: the index once stopped at 0019 while the records went on to 0047).
{
  const index = fs.readFileSync('docs/decisions/README.md', 'utf8');
  for (const f of fs.readdirSync('docs/decisions').filter((x) => /^\d{4}-.*\.md$/.test(x))) if (!index.includes(`(${f})`)) fail(`docs/decisions/README.md: ${f} is not in the index`);
}
// 1b2. Each decision number is used by one record only (lesson L-019: three drafts and main all took 0082 on 29 Nov).
//      Reserve the next number with bridge_reserve_number('stb-decision', ...) before writing a record (decision 0086).
{
  // Published before this check existed: records are never renamed, so this one pair stays (found 29 Nov 2026).
  const older = new Set(['0065-stans-school.md']);
  const seen = new Map();
  for (const f of fs.readdirSync('docs/decisions').filter((x) => /^\d{4}-.*\.md$/.test(x))) {
    const n = f.slice(0, 4);
    if (older.has(f)) continue;
    if (seen.has(n)) fail(`docs/decisions: ${seen.get(n)} and ${f} both use number ${n}. Reserve a new number with bridge_reserve_number('stb-decision', ...) and renumber the newer one (decision 0086).`);
    else seen.set(n, f);
  }
}
// 1c. Lessons are numbered once each and newest first (docs/lessons.md; decision 0063).
{
  const nums = [...fs.readFileSync('docs/lessons.md', 'utf8').matchAll(/^\| L-(\d{3}) \|/gm)].map((m) => Number(m[1]));
  if (!nums.length) fail('docs/lessons.md: no lessons found');
  nums.forEach((n, i) => { if (n !== nums.length - i) fail(`docs/lessons.md: lessons should run L-${String(nums.length).padStart(3, '0')} down to L-001 with none missing or repeated (found L-${String(n).padStart(3, '0')} in place ${i + 1})`); });
}

// 2. Every table in the schema is described in the data model page.
const schema = fs.readFileSync('sql/schema.sql', 'utf8');
const model = fs.readFileSync('docs/data-model.md', 'utf8');
const tables = [...schema.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]);
for (const t of new Set(tables)) if (!model.includes(`\`${t}\``)) fail(`docs/data-model.md: table \`${t}\` is not described`);

// 3. The changelog has somewhere to put the next change.
if (!/^## Unreleased/m.test(fs.readFileSync('CHANGELOG.md', 'utf8'))) fail('CHANGELOG.md: no "## Unreleased" section');

// 3b. Requirements: unique IDs, and every test named as evidence still exists.
{
  const req = fs.readFileSync('docs/requirements.md', 'utf8');
  const ids = [...req.matchAll(/^\| ((?:RB|STB)-\d{3}) \|/gm)].map((m) => m[1]);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  if (dup.length) fail(`docs/requirements.md: duplicate IDs ${[...new Set(dup)].join(', ')}`);
  for (const m of req.matchAll(/`(test\/[\w.-]+): ([^`]+)`/g)) {
    if (!fs.existsSync(m[1])) { fail(`docs/requirements.md: ${m[1]} does not exist`); continue; }
    if (!fs.readFileSync(m[1], 'utf8').includes(m[2])) fail(`docs/requirements.md: no test "${m[2]}" in ${m[1]}`);
  }
}

// 4. Nothing that looks like a secret is committed (the repository is public).
const SECRET = [
  [/sb_secret_[A-Za-z0-9_-]{10,}/, 'Supabase secret key'],
  [/github_pat_[A-Za-z0-9_]{20,}|ghp_[A-Za-z0-9]{30,}/, 'GitHub token'],
  [/eyJhbGciOi[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/, 'JWT (service role key?)'],
  [/(password|passwd|pwd)\s*[:=]\s*['"][^'"\s]{4,}['"]/i, 'password in code'],
];
for (const f of tracked) {
  if (/^(vendor|node_modules|icons)\//.test(f) || /\.(png|jpg|pdf|mjs\.map)$/.test(f) || f === 'package-lock.json') continue;
  let text; try { text = fs.readFileSync(f, 'utf8'); } catch { continue; }
  for (const [re, what] of SECRET) if (re.test(text)) fail(`${f}: looks like a ${what}`);
}

// 5. For a range of commits: docs move with code, and phones get a new version.
const di = process.argv.indexOf('--diff');
if (di > 0) {
  const [base, head] = process.argv.slice(di + 1, di + 3);
  const range = /^0+$/.test(base || '') ? head : `${base}..${head}`;
  const changed = git(/^0+$/.test(base || '') ? `show --name-only --format= ${head}` : `diff --name-only ${range}`).split('\n').filter(Boolean);
  const messages = git(/^0+$/.test(base || '') ? `log -1 --format=%B ${head}` : `log --format=%B ${range}`);
  // Decision records are append-only: only an existing record's Status line may change.
  if (!/^0+$/.test(base || '') && !messages.includes('[decision-fix]')) {
    const touched = git(`diff --name-status ${range} -- docs/decisions`).split('\n').filter(Boolean)
      .map((l) => l.split('\t')).filter(([st, f]) => /^[MD]/.test(st) && /\/\d{4}-/.test(f));
    for (const [st, f] of touched) {
      if (st.startsWith('D')) { fail(`${f}: decision records are never deleted; supersede it with a new one`); continue; }
      const lines = git(`diff -U0 ${range} -- ${f}`).split('\n').filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---)/.test(l));
      if (lines.some((l) => !/^[+-]\s*- \*\*Status:\*\*/.test(l))) fail(`${f}: an accepted decision was rewritten. Write a new record that supersedes it (only the Status line may change), or add [decision-fix] to the commit message for a typo.`);
    }
  }
  const code = changed.filter((f) => /^(js\/|sql\/|fetcher\/(?!node_modules)|supabase\/|\.github\/workflows\/)/.test(f) || ['index.html', 'styles.css', 'sw.js', 'config.js', 'manifest.webmanifest'].includes(f));
  const docs = changed.filter((f) => f.startsWith('docs/') || f === 'CHANGELOG.md' || f === 'README.md');
  if (code.length && !docs.length && !messages.includes('[no-docs]')) {
    fail(`Docs gate: code changed (${code.join(', ')}) but no docs/ page or CHANGELOG.md did. Update the docs, or add [no-docs] to the commit message if truly nothing needs saying.`);
  }
  const phone = changed.filter((f) => /^(js\/|vendor\/|icons\/)/.test(f) || ['index.html', 'styles.css', 'config.js', 'manifest.webmanifest'].includes(f));
  if (phone.length) {
    const diff = git(/^0+$/.test(base || '') ? `show ${head} -- sw.js` : `diff ${range} -- sw.js`);
    if (!/^\+const VERSION/m.test(diff)) fail(`Version bump: phone files changed (${phone.join(', ')}) but VERSION in sw.js did not. Phones would keep the old copy.`);
  }
  if (changed.includes('sql/schema.sql') && !changed.includes('docs/data-model.md')) fail('sql/schema.sql changed but docs/data-model.md did not.');
  // A fix is finished when it has changed the standard too (decision 0063): a commit that says it fixes something
  // adds a lesson, or says [no-lesson] because it is a one-off.
  const subjects = git(/^0+$/.test(base || '') ? `log -1 --format=%s ${head}` : `log --format=%s ${range}`).split('\n');
  const fixes = subjects.filter((s) => /^(fix(ed|es)?\b|hotfix\b)|\bfix(ed|es)?:/i.test(s.trim()));
  if (fixes.length && !changed.includes('docs/lessons.md') && !messages.includes('[no-lesson]')) {
    fail(`Lessons: ${fixes.length === 1 ? 'a commit says' : 'commits say'} it fixes something ("${fixes[0].slice(0, 60)}") but docs/lessons.md did not change. Add the lesson (what let it through, what changed in the standard), or add [no-lesson] to the commit message for a one-off.`);
  }
}

if (problems.length) {
  console.log(`✗ ${problems.length} documentation problem(s):\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  process.exit(1);
}
console.log(`✓ docs: links ok, ${new Set(tables).size} tables documented, changelog ready, no secrets${di > 0 ? ', docs and version moved with the code' : ''}`);
