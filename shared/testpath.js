const vscode = require('vscode');

function folders() {
  return (vscode.workspace.getConfiguration().get('folder-path-color.folders') || []).filter((f) => f && f.path && (f.color === 'custom1' || f.color === 'custom2'));
}

function scopeOf(rel) {
  return folders().find((f) => rel === f.path || rel.startsWith(f.path + '/'));
}

function isTestPath(rel) {
  const hit = scopeOf(rel);
  return !!hit && hit.color === 'custom1';
}

module.exports = { folders, scopeOf, isTestPath };
