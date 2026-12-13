const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

const RG_CANDIDATES = ['/opt/homebrew/bin/rg', '/usr/local/bin/rg', path.join(vscode.env.appRoot, 'node_modules/@cursor/ripgrep-darwin-arm64/bin/rg'), path.join(vscode.env.appRoot, 'node_modules/@vscode/ripgrep/bin/rg')];

function rgPath() {
  return RG_CANDIDATES.find((p) => fs.existsSync(p));
}

module.exports = { rgPath };
