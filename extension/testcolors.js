const vscode = require('vscode');
const path = require('path');
const { root, out } = require('./gitutil');

const GIT = { M: 'gitDecoration.modifiedResourceForeground', R: 'gitDecoration.renamedResourceForeground', A: 'gitDecoration.addedResourceForeground', D: 'gitDecoration.deletedResourceForeground', '?': 'gitDecoration.untrackedResourceForeground', C: 'gitDecoration.conflictingResourceForeground' };
const TEST = { M: 'rubymineViews.testModified', R: 'rubymineViews.testModified', A: 'rubymineViews.testAdded', D: 'rubymineViews.testDeleted', '?': 'rubymineViews.testUnversioned', C: 'rubymineViews.testConflict' };
const BADGE = { M: 'M', R: 'R', A: 'A', D: 'D', '?': 'U', C: '!' };
const TIP = { M: 'Modified', R: 'Renamed', A: 'Added', D: 'Deleted', '?': 'Unversioned', C: 'Conflict' };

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

function activate(context) {
  const changes = require('./changes');
  const emitter = new vscode.EventEmitter();
  let status = new Map();
  let ignored = [];
  const provider = {
    onDidChangeFileDecorations: emitter.event,
    provideFileDecoration(uri) {
      const r = root();
      if (!r || uri.scheme !== 'file' || !uri.fsPath.startsWith(r + path.sep)) return undefined;
      const rel = path.relative(r, uri.fsPath).split(path.sep).join('/');
      const hit = scopeOf(rel);
      const st = status.get(rel);
      if (st) {
        const test = hit && hit.color === 'custom1';
        return { badge: BADGE[st], tooltip: TIP[st], color: new vscode.ThemeColor(test ? TEST[st] : GIT[st]), propagate: st !== '?' };
      }
      if (hit && hit.color === 'custom2') return { color: new vscode.ThemeColor('rubymineViews.excludedSources'), tooltip: hit.tooltip };
      if (ignored.some((p) => rel === p || rel.startsWith(p + '/'))) return { color: new vscode.ThemeColor('gitDecoration.ignoredResourceForeground'), tooltip: 'Ignored' };
      if (!hit) return undefined;
      return { color: new vscode.ThemeColor('rubymineViews.testSources'), tooltip: hit.tooltip };
    },
  };
  const loadIgnored = async () => {
    if (!root()) return;
    try {
      const raw = await out(['ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z']);
      const next = raw.split('\0').filter(Boolean).map((p) => p.replace(/\/$/, ''));
      const prev = new Set(ignored);
      const nextSet = new Set(next);
      const touched = [...next.filter((p) => !prev.has(p)), ...ignored.filter((p) => !nextSet.has(p))];
      ignored = next;
      if (touched.length) emitter.fire(touched.map((p) => vscode.Uri.file(path.join(root(), p))));
    } catch (e) {}
  };
  const update = (files) => {
    const next = new Map(files.map((f) => [f.path, f.status]));
    const touched = [...new Set([...status.keys(), ...next.keys()])].filter((p) => status.get(p) !== next.get(p));
    status = next;
    if (touched.length) emitter.fire(touched.map((p) => vscode.Uri.file(path.join(root(), p))));
    loadIgnored();
  };
  context.subscriptions.push(
    vscode.window.registerFileDecorationProvider(provider),
    changes.onDidChangeFiles(update),
    vscode.workspace.onDidChangeConfiguration((e) => e.affectsConfiguration('folder-path-color.folders') && emitter.fire(undefined)),
  );
  update(changes.getFiles());
  for (const ms of [1500, 5000, 12000]) setTimeout(() => emitter.fire(undefined), ms);
}

module.exports = { activate, isTestPath };
