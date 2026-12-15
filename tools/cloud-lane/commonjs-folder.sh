#!/usr/bin/env bash
# Makes the current folder run its .js files as CommonJS (decision 0096).
# The Simon checkout sits inside stb-runs, whose package.json says "type": "module", so Simon's
# CommonJS dashboard/build.js failed with "require is not defined". A package.json here is nearer, so it wins.
# A checkout that has its own package.json is left alone. The file is kept out of git so a job can't commit it.
set -euo pipefail
if [ ! -e package.json ]; then
  printf '{ "type": "commonjs" }\n' > package.json
  if [ -d .git ]; then
    mkdir -p .git/info
    grep -qx '/package.json' .git/info/exclude 2>/dev/null || echo '/package.json' >> .git/info/exclude
  fi
fi
