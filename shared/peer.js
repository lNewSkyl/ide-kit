const vscode = require('vscode');

const PUBLISHER = 'ide-kit';

const installed = (name) => vscode.extensions.getExtension(`${PUBLISHER}.${name}`);

function peer(name) {
  const ext = installed(name);
  return ext && ext.isActive ? ext.exports : null;
}

module.exports = { peer, installed, PUBLISHER };
