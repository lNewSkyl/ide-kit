#!/bin/sh
set -e
cd "$(dirname "$0")/.."
rm -f rubymine-views.vsix
cp extension/icon-theme.base.json extension/rubymine-icon-theme.json
cp LICENSE THIRD_PARTY_NOTICES.md extension/
zip -qr rubymine-views.vsix extension.vsixmanifest '[Content_Types].xml' extension
echo "Built rubymine-views.vsix"
