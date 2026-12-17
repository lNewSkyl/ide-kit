#!/bin/sh
set -e
cd "$(dirname "$0")/.."
ROOT=$(pwd)
TMP=$(mktemp -d)
cp scripts/vendor/shiki-entry.mjs "$TMP/entry.mjs"
cd "$TMP"
npm init -y >/dev/null
npm install --silent --no-audit --no-fund shiki@4.6.1 esbuild@0.28.2
npx esbuild entry.mjs --bundle --platform=node --format=cjs --minify --legal-comments=none --outfile="$ROOT/packages/changes-shelf/media/shiki.js"
cp node_modules/shiki/dist/onig.wasm "$ROOT/packages/changes-shelf/media/onig.wasm"
rm -rf "$TMP"
