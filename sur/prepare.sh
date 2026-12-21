#!/usr/bin/env bash
# Interface = exactly what web build produces, minus sw.js. Web source untouched.
set -euo pipefail; cd "$(dirname "$0")/.."
DST="$PWD/sur/dist/interface"; rm -rf "$DST"; mkdir -p "$DST"
npm ci --no-audit --no-fund
env -u GEMINI_API_KEY -u GOOGLE_GENAI_API_KEY -u API_KEY npx vite build --base=./
cp -R dist/. "$DST/"; find "$DST" -name '*.map' -delete
test -f "$DST/index.html"; test ! -e "$DST/sw.js"
echo "interface files: $(find "$DST" -type f | wc -l) bytes: $(du -sb "$DST" | cut -f1)"
