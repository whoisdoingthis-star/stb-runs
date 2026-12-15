#!/usr/bin/env bash
# The checks for a bridge job done in the simon repository (decision 0089). Run from the simon checkout.
# Simon's own tests are SQL run against the live database, so they can't run here: these are the offline checks.
set -euo pipefail
# Simon's build is CommonJS but this checkout sits inside stb-runs (an ES module package): decision 0096.
bash "$(dirname "${BASH_SOURCE[0]}")/commonjs-folder.sh"
node dashboard/build.js
node dashboard/build.js --person lisa
for f in supabase/functions/*/index.ts; do npx -y esbuild "$f" --log-level=warning > /dev/null; done
# Generated pages stay out of git; a job must not commit them.
if git ls-files --error-unmatch dashboard/index.html dashboard/index-lisa.html >/dev/null 2>&1; then
  echo "Built dashboard pages are committed; they are generated files." >&2; exit 1
fi
