#!/bin/sh
set -e
cd "$(dirname "$0")/.."
rm -f rubymine-views.vsix
cp extension/icon-theme.base.json extension/rubymine-icon-theme.json
zip -qr rubymine-views.vsix extension.vsixmanifest '[Content_Types].xml' extension
echo "Built rubymine-views.vsix"
