const vscode = require('vscode');

const KEY = 'ideKit.testFolders.folders';
const LEGACY = 'folder-path-color.folders';

function configured() {
  const cfg = vscode.workspace.getConfiguration();
  const own = cfg.inspect(KEY) || {};
  const explicit = [own.workspaceFolderValue, own.workspaceValue, own.globalValue].find((v) => v !== undefined);
  if (explicit === undefined) {
    const legacy = (cfg.get(LEGACY) || []).filter((f) => f && f.path && (f.color === 'custom1' || f.color === 'custom2'));
    if (legacy.length) return legacy;
  }
  return (cfg.get(KEY) || []).filter((f) => f && f.path).map((f) => ({ path: f.path.replace(/\/+$/, ''), color: f.kind === 'excluded' ? 'custom2' : 'custom1', tooltip: f.tooltip || (f.kind === 'excluded' ? 'Excluded' : 'Test sources') }));
}

function folders() {
  return configured();
}

function scopeOf(rel) {
  return folders().find((f) => rel === f.path || rel.startsWith(f.path + '/'));
}

function isTestPath(rel) {
  const hit = scopeOf(rel);
  return !!hit && hit.color === 'custom1';
}

function affects(e) {
  return e.affectsConfiguration(KEY) || e.affectsConfiguration(LEGACY);
}

module.exports = { folders, scopeOf, isTestPath, affects };
