#!/bin/sh
# Refreshes the profile graphs from this Mac and pushes it. Needs codeburn, node and git.
set -eu
export PATH="/opt/homebrew/bin:$PATH"
cd "$(dirname "$0")/.."
git pull --rebase --autostash -q origin main
node scripts/collect.mjs
node scripts/build.mjs
git add data/usage.json data/gemini.json README.md docs/index.html assets/companies assets/tabs assets/top-*.svg assets/weeks-*.svg
if git diff --cached --quiet; then echo "nothing changed"; exit 0; fi
git commit -q -m "Update profile graphs"
git push -q origin HEAD:main
