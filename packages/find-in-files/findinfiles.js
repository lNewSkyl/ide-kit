const vscode = require('vscode');
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const previewTabs = require('./previewtabs');
const { rgPath } = require('./rg');

const EXCLUDE = ['.git', 'node_modules', 'log', 'tmp', 'coverage', 'js-coverage', '.bundle', 'vendor/bundle', 'vendor/cache', 'public/packs', 'public/packs-test', 'public/system', '*.lock'];
const MAX_RESULTS = 500;
const highlight = vscode.window.createTextEditorDecorationType({
  backgroundColor: new vscode.ThemeColor('editor.findMatchHighlightBackground'),
  borderColor: new vscode.ThemeColor('editor.findMatchBorder'),
  borderStyle: 'solid',
  borderWidth: '1px',
});

const state = { caseSensitive: false, wholeWord: false, regex: false, last: '' };

function toggleButton(key, icon, title) {
  return { key, iconPath: new vscode.ThemeIcon(icon), tooltip: `${title}${state[key] ? ' (on)' : ''}` };
}

function buttons() {
  return [toggleButton('caseSensitive', 'case-sensitive', 'Match Case'), toggleButton('wholeWord', 'whole-word', 'Words'), toggleButton('regex', 'regex', 'Regex')];
}

function title(scopeLabel) {
  const flags = [state.caseSensitive && 'Aa', state.wholeWord && 'W', state.regex && '.*'].filter(Boolean).join(' ');
  return `Find in ${scopeLabel}${flags ? '   [' + flags + ']' : ''}`;
}

function runSearch(root, scopeDir, query, onDone) {
  const rg = rgPath();
  if (!rg) {
    onDone([], 'ripgrep not found');
    return { kill() {} };
  }
  const args = ['--json', '--sort', 'path', '--max-columns', '400', '--max-columns-preview', '--max-count', '100'];
  if (!state.regex) args.push('--fixed-strings');
  if (state.wholeWord) args.push('--word-regexp');
  args.push(state.caseSensitive ? '--case-sensitive' : '--ignore-case');
  for (const g of EXCLUDE) args.push('--glob', '!' + g);
  args.push('--', query, scopeDir ? path.relative(root, scopeDir) || '.' : '.');
  const child = cp.spawn(rg, args, { cwd: root });
  const results = [];
  let buffer = '';
  let killed = false;
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
      if (results.length >= MAX_RESULTS) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      if (msg.type !== 'match' || !msg.data.path.text) continue;
      const text = msg.data.lines.text || '';
      for (const sub of msg.data.submatches) {
        if (results.length >= MAX_RESULTS) break;
        const before = Buffer.from(text).subarray(0, sub.start).toString();
        const matched = Buffer.from(text).subarray(sub.start, sub.end).toString();
        results.push({ file: msg.data.path.text.replace(/^\.\//, ''), line: msg.data.line_number - 1, col: before.length, len: matched.length, text: text.replace(/\r?\n$/, '') });
      }
    }
    if (results.length >= MAX_RESULTS && !killed) { killed = true; child.kill(); }
  });
  child.on('close', () => onDone(results, null, results.length >= MAX_RESULTS));
  child.on('error', (e) => onDone([], e.message));
  return { kill() { killed = true; child.kill(); } };
}

function ordered(results, first) {
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return results.slice().sort((a, b) => (b.file === first) - (a.file === first) || cmp(a.file, b.file) || a.line - b.line || a.col - b.col);
}

function toItem(root, r) {
  const trimmed = r.text.replace(/^\s+/, '');
  const shift = r.text.length - trimmed.length;
  const start = Math.max(0, r.col - shift);
  const label = trimmed.length > 160 ? trimmed.slice(0, 160) + '…' : trimmed;
  return {
    label,
    description: `${path.basename(r.file)} ${r.line + 1}${/(^|\/)(spec|test)\//.test(r.file) ? '\u200b' : ''}`,
    detail: undefined,
    alwaysShow: true,
    highlights: { label: [[start, Math.min(label.length, start + r.len)]] },
    result: r,
    uri: vscode.Uri.file(path.join(root, r.file)),
  };
}

async function preview(item) {
  if (!item || !item.result) return;
  const { line, col, len } = item.result;
  const range = new vscode.Range(line, col, line, col + len);
  try {
    const editor = await previewTabs.show(item.uri, () => vscode.window.showTextDocument(item.uri, { preview: true, preserveFocus: true, selection: new vscode.Range(line, 0, line, 0) }));
    if (!editor) return;
    editor.setDecorations(highlight, [range]);
    editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  } catch {}
}

function clearHighlights() {
  for (const e of vscode.window.visibleTextEditors) e.setDecorations(highlight, []);
}

async function findInFiles(resource) {
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  if (!folder) return;
  const root = folder.uri.fsPath;
  let scopeDir = null;
  if (resource instanceof vscode.Uri) {
    try { scopeDir = fs.statSync(resource.fsPath).isDirectory() ? resource.fsPath : null; } catch {}
  }
  const scopeLabel = scopeDir ? path.relative(root, scopeDir) || 'Project' : 'Project';
  const origin = vscode.window.activeTextEditor;
  const selected = origin && !origin.selection.isEmpty && origin.selection.isSingleLine ? origin.document.getText(origin.selection) : '';

  let accepted = null;
  const qp = vscode.window.createQuickPick();
  qp.matchOnDescription = false;
  qp.matchOnDetail = false;
  qp.sortByLabel = false;
  qp.keepScrollPosition = true;
  qp.ignoreFocusOut = false;
  qp.placeholder = 'Text to find';
  qp.title = title(scopeLabel);
  qp.buttons = buttons();
  qp.value = selected || state.last;

  let search = null;
  let timer = null;
  let activeAt = 0;
  const run = () => {
    if (search) search.kill();
    const query = qp.value;
    state.last = query;
    if (!query) {
      qp.items = [];
      qp.busy = false;
      return;
    }
    qp.busy = true;
    search = runSearch(root, scopeDir, query, (results, error, capped) => {
      if (query !== qp.value) return;
      qp.busy = false;
      if (error) {
        qp.items = [{ label: error, alwaysShow: true }];
        return;
      }
      const files = new Set(results.map((r) => r.file)).size;
      qp.title = `${title(scopeLabel)}   ${capped ? MAX_RESULTS + '+' : results.length} matches in ${files}${capped ? '+' : ''} files`;
      const first = origin && origin.document.uri.scheme === 'file' ? path.relative(root, origin.document.uri.fsPath) : null;
      qp.items = ordered(results, first).map((r) => toItem(root, r));
    });
  };
  qp.onDidChangeValue(() => {
    clearTimeout(timer);
    timer = setTimeout(run, 150);
  });
  qp.onDidChangeActive((items) => {
    activeAt = Date.now();
    preview(items[0]);
  });
  qp.onDidTriggerButton((b) => {
    state[b.key] = !state[b.key];
    qp.buttons = buttons();
    qp.title = title(scopeLabel);
    run();
  });
  qp.onDidAccept(async () => {
    const item = qp.activeItems[0];
    if (!item || !item.result) return;
    if (Date.now() - activeAt < 50) {
      // The first click only previews. The editor reports the next click on the same row only when the row is not selected.
      qp.selectedItems = [];
      return;
    }
    accepted = item.uri;
    qp.hide();
    const { line, col, len } = item.result;
    const range = new vscode.Range(line, col, line, col + len);
    const editor = await vscode.window.showTextDocument(item.uri, { preview: false, selection: range });
    editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  });
  qp.onDidHide(() => {
    if (search) search.kill();
    clearHighlights();
    qp.dispose();
    previewTabs.end(accepted);
  });
  qp.show();
  if (qp.value) run();
}

function activate(context) {
  context.subscriptions.push(
    highlight,
    vscode.commands.registerCommand('ideKit.findInFiles', findInFiles)
  );
}

module.exports = { activate };
