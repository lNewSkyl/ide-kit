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
  const test = isTest(rel);
  const icon = icons.iconFile(rel, false);
  if (icon && !iconUris.has(icon)) iconUris.set(icon, vscode.Uri.file(icon));
  return { label: path.basename(rel), description: (dir === '.' ? '' : dir) + (test ? '\u200b' : ''), uri: vscode.Uri.file(path.join(root, rel)), rel, name: path.basename(rel).toLowerCase(), iconPath: icon ? iconUris.get(icon) : FILE };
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

const isTest = (rel) => /(^|\/)(spec|test)\/|^features\//.test(rel);

const starts = (label, k) => k === 0 || /[^A-Za-z0-9]/.test(label[k - 1]) || (/[A-Z]/.test(label[k]) && /[a-z0-9]/.test(label[k - 1]));

/** Whether the letters of `q` stand in `label` in that order, each next to the one before it or at the start of a word, from `at` on. */
function humps(label, q, at) {
  const name = label.toLowerCase();
  const failed = new Set();
  const from = (n, i) => {
    if (i === q.length) return true;
    if (n >= name.length || failed.has(n * 64 + i)) return false;
    if (name[n] === q[i] && from(n + 1, i + 1)) return true;
    for (let k = n + 1; k < name.length; k++) if (name[k] === q[i] && starts(label, k) && from(k + 1, i + 1)) return true;
    failed.add(n * 64 + i);
    return false;
  };
  return name[at] === q[0] && from(at + 1, 1);
}

/** How well a file fits what was typed; the lower, the better. -1: not at all. */
function rank(item, q) {
  const { name } = item;
  if (name.startsWith(q)) return 0;
  let i = 0;
  for (let n = 0; n < name.length && i < q.length; n++) if (name[n] === q[i]) i++;
  if (i === q.length) {
    if (q.length < 64) {
      if (humps(item.label, q, 0)) return 1;
      for (let n = 1; n < name.length; n++) if (starts(item.label, n) && humps(item.label, q, n)) return 2;
    }
    return name.includes(q) ? 3 : 4;
  }
  return item.rel.toLowerCase().includes(q) ? 5 : -1;
}

/**
 * The order of JetBrains IDEs: how well the name fits, then the alphabet. Files of one name: the open ones, the ones next to
 * the current file, code before tests, the ones closer to the root.
 */
function matchName(items, value, open) {
  const q = value.trim().toLowerCase().replace(/\s+/g, '');
  const here = open.length ? path.dirname(open[0]) : null;
  const opened = new Set(open);
  const out = [];
  for (const item of items) {
    const score = rank(item, q);
    if (score >= 0) out.push({ item, score, word: item.name.replace(/\.[^.]*$/, '') });
  }
  const last = (a, b, is) => is(a.item.rel) - is(b.item.rel);
  const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  out.sort((a, b) => a.score - b.score || compare(a.word, b.word) || last(a, b, (rel) => !opened.has(rel)) || last(a, b, (rel) => path.dirname(rel) !== here)
    || last(a, b, isTest) || last(a, b, (rel) => rel.split('/').length) || compare(a.item.rel, b.item.rel));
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
  qp.sortByLabel = false;
  const open = recentFiles(root);
  const recent = open.map((rel) => toItem(root, rel));
  let all = null;
  let activeAt = 0;
  let accepted = null;
  let soon;
  let shown = vscode.window.activeTextEditor && vscode.window.activeTextEditor.document.uri.toString();
  const refresh = () => {
    const q = qp.value && pathQuery(root, qp.value);
    if (!qp.value) qp.items = recent.length ? [{ label: 'Recent Files', kind: vscode.QuickPickItemKind.Separator }, ...recent] : [];
    else if (all) qp.items = q ? matchPath(all, q) : matchName(all, qp.value, open);
  };
  qp.onDidChangeValue(refresh);
  qp.onDidChangeActive((items) => {
    activeAt = Date.now();
    const item = items[0];
    clearTimeout(soon);
    if (!item || !item.uri || item.uri.toString() === shown) return;
    // While someone types, the first row changes twice: the editor filters the old rows, then the new ones come.
    soon = setTimeout(() => {
      shown = item.uri.toString();
      previewTabs.show(item.uri, () => show(item.uri, true));
    }, 40);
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
    clearTimeout(soon);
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

module.exports = { activate, matchName };
