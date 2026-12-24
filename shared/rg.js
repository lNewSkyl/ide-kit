const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

/** The search program that comes with the editor. Editors keep it in different places; one installed by the user is the last resort. */
function rgPath() {
  const target = `${process.platform}-${process.arch}`;
  const exe = process.platform === 'win32' ? 'rg.exe' : 'rg';
  const own = [
    `node_modules/@cursor/ripgrep-${target}/bin/${exe}`,
    `node_modules/@vscode/ripgrep/bin/${exe}`,
    `node_modules.asar.unpacked/@vscode/ripgrep/bin/${exe}`,
    `node_modules.asar.unpacked/@vscode/ripgrep-universal/bin/${target}/${exe}`,
  ].map((p) => path.join(vscode.env.appRoot, p));
  const onPath = (process.env.PATH || '').split(path.delimiter).filter(Boolean).map((dir) => path.join(dir, exe));
  return [...own, '/opt/homebrew/bin/rg', '/usr/local/bin/rg', ...onPath].find((p) => fs.existsSync(p));
}

module.exports = { rgPath };
