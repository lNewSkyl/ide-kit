#!/bin/sh
set -e
cd "$(dirname "$0")/.."
ROOT=$(pwd)
node scripts/readmes.js
rm -rf dist
mkdir -p dist/stage dist/vscode
for dir in packages/*/; do
  name=$(basename "$dir")
  stage="dist/stage/$name"
  mkdir -p "$stage/extension"
  rsync -a "$dir" "$stage/extension/"
  [ -f "$dir/extension.js" ] && cp shared/*.js "$stage/extension/"
  # Colors for code in a webview, only where one shows code: it is over half a megabyte.
  if grep -qs "require('./highlight')" "$dir"*.js; then
    mkdir -p "$stage/extension/media"
    cp shared/highlight/highlight.js "$stage/extension/"
    cp shared/highlight/shiki.js shared/highlight/onig.wasm "$stage/extension/media/"
  fi
  # With an extension of its own: a file without one has no content type in the package.
  cp LICENSE "$stage/extension/LICENSE.txt"
  cp THIRD_PARTY_NOTICES.md "$stage/extension/"
  [ -f "$dir/icon.png" ] || cp logo/icon.png "$stage/extension/icon.png"
  [ -f "$dir/icon-theme.base.json" ] && cp "$dir/icon-theme.base.json" "$stage/extension/ide-kit-icon-theme.json"
  node "$ROOT/scripts/manifest.js" "$stage/extension/package.json" "$stage"
  file=$(node -p "const p=require('$ROOT/$dir/package.json'); p.publisher+'.'+p.name+'-'+p.version+'.vsix'")
  (cd "$stage" && zip -qrX -D "$ROOT/dist/$file" extension.vsixmanifest '[Content_Types].xml' extension)
  echo "Built dist/$file"
  # Workbench Look changes the files of Cursor, so it has no place in the store of VS Code.
  [ "$name" = workbench-look ] && continue
  node "$ROOT/scripts/vscode.js" "$stage/extension"
  node "$ROOT/scripts/manifest.js" "$stage/extension/package.json" "$stage"
  (cd "$stage" && zip -qrX -D "$ROOT/dist/vscode/$file" extension.vsixmanifest '[Content_Types].xml' extension)
done
rm -rf dist/stage
