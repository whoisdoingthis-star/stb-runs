#!/usr/bin/env bash
# The checks for a bridge job done in the ollie repository (decision 0088). Run from the ollie checkout.
# Ollie has no package.json: the checks are her site build and her own tests, exactly as her CLAUDE.md runs them.
set -euo pipefail
PUBLISH_HUB=1 bash build.sh
mkdir -p tests/.out
npx -y esbuild "functions/mcp/[[token]].js" --bundle --format=esm --outfile=tests/.out/mcp.mjs --log-level=warning
npx -y esbuild "functions/hub/api/[[route]].js" --bundle --format=esm --outfile=tests/.out/route.mjs --log-level=warning
for t in tests/*.test.mjs; do node "$t"; done
