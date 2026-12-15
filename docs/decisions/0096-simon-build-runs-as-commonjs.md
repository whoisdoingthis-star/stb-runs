# 0096. Simon's lane check runs his build as CommonJS

- **Date:** 2026-12-15
- **Status:** Accepted. Alf ruled on it, note 56abc270 (15 Dec 2026), under [0094](0094-lane-builders-merge-alf-keeps-lane-running.md) (Alf reviews lane changes).
- **Stated by:** Alf, 15 Dec 2026, bridge job 3F2AF8 (a re-run of E13DB6, which held only for lack of a number). Number reserved from the registry ([0086](0086-alf-runs-point.md)).

## Context
The Simon lane ([0089](0089-simon-lane-on-the-cloud-runner.md)) checks out Simon's repository into `lane-repo`, inside stb-runs. stb-runs' `package.json` says `"type": "module"`, so Node ran Simon's CommonJS `dashboard/build.js` as an ES module and it failed with "require is not defined". Simon job AC9542 (draft PR simon#3) was held for this.

## Decision
`tools/cloud-lane/check-simon.sh` first runs `tools/cloud-lane/commonjs-folder.sh`. That writes `{ "type": "commonjs" }` as `package.json` in the Simon checkout, which Node finds before stb-runs' one. If the checkout already has a `package.json`, it is left alone. The file is added to the checkout's `.git/info/exclude`, so it can't be committed.

## Not chosen
- Running node with a flag (`--experimental-default-type`): it varies by Node version.
- Renaming Simon's build to `.cjs`: that changes Simon's repository, and his own tooling expects `build.js`.
- Changing stb-runs' `package.json`: it would break the Stan checks.

## Consequences
The Ollie and Stan checks are untouched. No change to tool permissions, tokens or caps. `test/cloudlane.mjs` shows that a CommonJS build fails inside an ES module folder and passes after the helper, that an ES module build is unaffected, and that a checkout's own `package.json` is kept.
