const vscode = require('vscode');

const PUBLISHER = 'ide-kit';

function peer(name) {
  const ext = vscode.extensions.getExtension(`${PUBLISHER}.${name}`);
  return ext && ext.isActive ? ext.exports : null;
}

module.exports = { peer, PUBLISHER };
