const vscode = require('vscode');

let lost = new Set();
let timer;

function diffPaths() {
  const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
  const input = tab && tab.input;
  if (input instanceof vscode.TabInputTextDiff) return input.modified.scheme === 'file' ? [input.modified.fsPath] : [];
  if (input && Array.isArray(input.textDiffs)) return input.textDiffs.filter((d) => d.modified.scheme === 'file').map((d) => d.modified.fsPath);
  return [];
}

function recompute() {
  vscode.scm.createSourceControl('ideKitChangeBars', 'IDE Kit').dispose();
}

function check() {
  const now = diffPaths();
  const left = [...lost].filter((p) => !now.includes(p));
  lost = new Set(now);
  const shown = (p) => vscode.window.visibleTextEditors.some((e) => e.viewColumn !== undefined && e.document.uri.scheme === 'file' && e.document.uri.fsPath === p);
  if (left.some(shown)) recompute();
}

function soon() {
  for (const p of diffPaths()) lost.add(p);
  clearTimeout(timer);
  timer = setTimeout(check, 60);
}

function activate(context) {
  soon();
  context.subscriptions.push(
    vscode.window.tabGroups.onDidChangeTabs(soon),
    vscode.window.tabGroups.onDidChangeTabGroups(soon),
    vscode.window.onDidChangeActiveTextEditor(soon),
    { dispose: () => clearTimeout(timer) },
  );
}

module.exports = { activate };
