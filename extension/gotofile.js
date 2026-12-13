const vscode = require('vscode');
const cp = require('child_process');
const path = require('path');
const previewTabs = require('./previewtabs');
const { rgPath } = require('./findinfiles');

function listFiles(root) {
  return new Promise((resolve) => {
    const rg = rgPath();
    if (!rg) return resolve([]);
    cp.execFile(rg, ['--files', '--hidden', '-g', '!.git'], { cwd: root, maxBuffer: 64 * 1024 * 1024 }, (err, out) => {
      resolve((out || '').split('\n').filter(Boolean).sort());
    });
  });
}

function toItem(root, rel) {
  const dir = path.dirname(rel);
  const test = /(^|\/)(spec|test)\//.test(rel);
  return { label: path.basename(rel), description: (dir === '.' ? '' : dir) + (test ? '\u200b' : ''), uri: vscode.Uri.file(path.join(root, rel)) };
}

function recentFiles(root) {
  const seen = new Set();
  const out = [];
  const push = (uri) => {
    if (!uri || uri.scheme !== 'file' || !uri.fsPath.startsWith(root + path.sep)) return;
    const rel = path.relative(root, uri.fsPath);
    if (seen.has(rel)) return;
    seen.add(rel);
    out.push(rel);
  };
  const editor = vscode.window.activeTextEditor;
  if (editor) push(editor.document.uri);
  for (const group of vscode.window.tabGroups.all) {
    for (const tab of group.tabs) push(tab.input && tab.input.uri);
  }
  return out;
}

async function show(uri, preview) {
  try {
    await vscode.commands.executeCommand('vscode.open', uri, { preview, preserveFocus: preview });
  } catch (e) {}
}

async function goToFile() {
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  if (!folder) return;
  const root = folder.uri.fsPath;
  const qp = vscode.window.createQuickPick();
  qp.title = 'Search Files';
  qp.placeholder = 'Type file name';
  qp.matchOnDescription = true;
  qp.sortByLabel = true;
  const recent = recentFiles(root).map((rel) => toItem(root, rel));
  let all = null;
  let activeAt = 0;
  let accepted = null;
  let shown = vscode.window.activeTextEditor && vscode.window.activeTextEditor.document.uri.toString();
  const refresh = () => {
    if (!qp.value) qp.items = recent.length ? [{ label: 'Recent Files', kind: vscode.QuickPickItemKind.Separator }, ...recent] : [];
    else if (all) qp.items = all;
  };
  qp.onDidChangeValue(refresh);
  qp.onDidChangeActive((items) => {
    activeAt = Date.now();
    const item = items[0];
    if (!item || !item.uri || item.uri.toString() === shown) return;
    shown = item.uri.toString();
    previewTabs.show(item.uri, () => show(item.uri, true));
  });
  qp.onDidAccept(async () => {
    const item = qp.activeItems[0];
    if (!item || !item.uri) return;
    if (Date.now() - activeAt < 50) return;
    accepted = item.uri;
    qp.hide();
    await show(item.uri, false);
  });
  qp.onDidHide(() => {
    qp.dispose();
    previewTabs.end(accepted);
  });
  refresh();
  qp.busy = true;
  qp.show();
  const files = await listFiles(root);
  all = files.map((rel) => toItem(root, rel));
  qp.busy = false;
  refresh();
}

function activate(context) {
  context.subscriptions.push(vscode.commands.registerCommand('rubymineViews.goToFile', goToFile));
}

module.exports = { activate };
