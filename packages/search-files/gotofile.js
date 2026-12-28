const vscode = require('vscode');
const cp = require('child_process');
const path = require('path');
const previewTabs = require('./previewtabs');
const { rgPath } = require('./rg');
const icons = require('./icontheme');

function listFiles(root) {
  return new Promise((resolve) => {
    const rg = rgPath();
    if (!rg) return resolve([]);
    cp.execFile(rg, ['--files', '--hidden', '-g', '!.git'], { cwd: root, maxBuffer: 64 * 1024 * 1024 }, (err, out) => {
      resolve((out || '').split('\n').filter(Boolean).sort());
    });
  });
}

const FILE = new vscode.ThemeIcon('file');
const iconUris = new Map();

function toItem(root, rel) {
  const dir = path.dirname(rel);
  const test = /(^|\/)(spec|test)\//.test(rel);
  const icon = icons.iconFile(rel, false);
  if (icon && !iconUris.has(icon)) iconUris.set(icon, vscode.Uri.file(icon));
  return { label: path.basename(rel), description: (dir === '.' ? '' : dir) + (test ? '\u200b' : ''), uri: vscode.Uri.file(path.join(root, rel)), rel, iconPath: icon ? iconUris.get(icon) : FILE };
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

function pathQuery(root, value) {
  let q = value.trim().replace(/\\/g, '/');
  if (q.startsWith(root + '/')) q = q.slice(root.length + 1);
  q = q.replace(/^\.?\/+/, '').replace(/:\d+(:\d+)?$/, '');
  return q.includes('/') ? q.toLowerCase() : null;
}

function pathScore(rel, q) {
  const r = rel.toLowerCase();
  if (r === q) return 0;
  if (r.endsWith('/' + q)) return 1;
  const parts = q.split('/').filter(Boolean);
  const segs = r.split('/');
  const last = parts.pop();
  if (!segs[segs.length - 1].includes(last)) return -1;
  let i = 0;
  let skipped = 0;
  for (const part of parts) {
    while (i < segs.length - 1 && !segs[i].startsWith(part)) { i++; skipped++; }
    if (i >= segs.length - 1) return -1;
    i++;
  }
  return 2 + skipped + (segs[segs.length - 1] === last ? 0 : 1);
}

function matchPath(items, q) {
  const out = [];
  for (const item of items) {
    const score = pathScore(item.rel, q);
    if (score >= 0) out.push({ item, score });
  }
  out.sort((a, b) => a.score - b.score || a.item.rel.length - b.item.rel.length || (a.item.rel < b.item.rel ? -1 : 1));
  return out.slice(0, 300).map((x) => ({ ...x.item, alwaysShow: true }));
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
  icons.reset();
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
    const q = qp.value && pathQuery(root, qp.value);
    qp.sortByLabel = !q;
    if (!qp.value) qp.items = recent.length ? [{ label: 'Recent Files', kind: vscode.QuickPickItemKind.Separator }, ...recent] : [];
    else if (all) qp.items = q ? matchPath(all, q) : all;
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
    if (Date.now() - activeAt < 50) {
      // The first click only previews. The editor reports the next click on the same row only when the row is not selected.
      qp.selectedItems = [];
      return;
    }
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
  context.subscriptions.push(vscode.commands.registerCommand('ideKit.goToFile', goToFile));
}

module.exports = { activate };
