const vscode = require('vscode');
const path = require('path');

const SEP = ' › ';
let item;
let timer;
let seq = 0;
let cache = { key: '', symbols: [] };
let current = [];

function symbolRange(s) {
  return s.range || (s.location && s.location.range);
}

function chain(symbols, pos) {
  const out = [];
  let list = symbols;
  while (list && list.length) {
    const s = list.find((x) => {
      const r = symbolRange(x);
      return r && r.contains(pos);
    });
    if (!s) break;
    out.push(s);
    list = s.children;
  }
  return out;
}

async function symbolsFor(doc) {
  const key = doc.uri.toString() + '@' + doc.version;
  if (cache.key === key) return cache.symbols;
  let symbols = [];
  try {
    symbols = (await vscode.commands.executeCommand('vscode.executeDocumentSymbolProvider', doc.uri)) || [];
  } catch (e) {}
  cache = { key, symbols };
  return symbols;
}

function pathSegments(uri) {
  const folder = vscode.workspace.getWorkspaceFolder(uri);
  if (!folder) return [{ label: path.basename(uri.fsPath), kind: 'file', uri }];
  const rel = path.relative(folder.uri.fsPath, uri.fsPath).split(path.sep);
  const segs = [{ label: folder.name, kind: 'folder', uri: folder.uri }];
  let acc = folder.uri.fsPath;
  rel.forEach((part, i) => {
    acc = path.join(acc, part);
    segs.push({ label: part, kind: i === rel.length - 1 ? 'file' : 'folder', uri: vscode.Uri.file(acc) });
  });
  return segs;
}

async function update() {
  const editor = vscode.window.activeTextEditor;
  const my = ++seq;
  if (!editor || editor.document.uri.scheme !== 'file') {
    if (!editor) return;
    item.hide();
    return;
  }
  const doc = editor.document;
  const segs = pathSegments(doc.uri);
  const symbols = await symbolsFor(doc);
  if (my !== seq) return;
  for (const s of chain(symbols, editor.selection.active)) {
    segs.push({ label: s.name, kind: 'symbol', uri: doc.uri, range: s.selectionRange || symbolRange(s) });
  }
  current = segs;
  item.text = segs.map((s) => s.label.replace(/\$\(/g, '$​(')).join(SEP);
  item.tooltip = segs.map((s) => s.label).join(SEP);
  item.show();
}

function schedule(delay) {
  clearTimeout(timer);
  timer = setTimeout(update, delay);
}

async function pick() {
  const icons = { folder: '$(folder)', file: '$(file)', symbol: '$(symbol-method)' };
  const chosen = await vscode.window.showQuickPick(
    current.map((s, i) => ({ label: `${icons[s.kind]} ${s.label}`, seg: s })).reverse(),
    { title: 'Navigate to', placeHolder: 'Navigate to' }
  );
  if (!chosen) return;
  const s = chosen.seg;
  if (s.kind === 'symbol') {
    const editor = await vscode.window.showTextDocument(s.uri, { selection: new vscode.Range(s.range.start, s.range.start) });
    editor.revealRange(s.range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  } else {
    await vscode.commands.executeCommand('revealInExplorer', s.uri);
  }
}

function activate(context) {
  item = vscode.window.createStatusBarItem('rubymineViews.crumbs', vscode.StatusBarAlignment.Left, -10000);
  item.name = 'Navigation Bar';
  item.command = 'rubymineViews.crumbs.pick';
  context.subscriptions.push(
    item,
    vscode.commands.registerCommand('rubymineViews.crumbs.pick', pick),
    vscode.window.onDidChangeActiveTextEditor(() => schedule(0)),
    vscode.window.onDidChangeTextEditorSelection(() => schedule(120)),
    vscode.workspace.onDidChangeTextDocument((e) => {
      const ed = vscode.window.activeTextEditor;
      if (ed && e.document === ed.document) schedule(600);
    })
  );
  schedule(0);
  setTimeout(() => { cache.key = ''; schedule(0); }, 8000);
}

module.exports = { activate };
