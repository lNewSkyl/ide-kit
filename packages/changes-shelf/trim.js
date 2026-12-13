const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { git } = require('./gitutil');

const SKIP = new Set(['markdown', 'diff', 'git-commit', 'plaintext']);

async function changedLines(doc) {
  const dir = path.dirname(doc.uri.fsPath);
  const top = await git(['rev-parse', '--show-toplevel'], { cwd: dir, allowFail: true });
  if (top.code !== 0) return null;
  const rel = path.relative(top.stdout.trim(), doc.uri.fsPath).split(path.sep).join('/');
  const head = await git(['show', `HEAD:${rel}`], { cwd: top.stdout.trim(), allowFail: true });
  if (head.code !== 0) return null;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rmtrim-'));
  try {
    const a = path.join(tmp, 'a');
    const b = path.join(tmp, 'b');
    fs.writeFileSync(a, head.stdout);
    fs.writeFileSync(b, doc.getText());
    const diff = await git(['diff', '--no-index', '--no-color', '--no-ext-diff', '-U0', a, b], { cwd: tmp, allowFail: true });
    const lines = new Set();
    for (const m of diff.stdout.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)) {
      const start = Number(m[1]);
      const count = m[2] === undefined ? 1 : Number(m[2]);
      for (let i = 0; i < count; i += 1) lines.add(start - 1 + i);
    }
    return lines;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function edits(doc, reason) {
  const dirty = [];
  for (let i = 0; i < doc.lineCount; i += 1) {
    const t = doc.lineAt(i).text;
    if (/[ \t]+$/.test(t)) dirty.push(i);
  }
  if (!dirty.length) return [];
  const changed = await changedLines(doc);
  const keep = new Set();
  if (reason !== vscode.TextDocumentSaveReason.Manual) {
    for (const ed of vscode.window.visibleTextEditors) {
      if (ed.document === doc) ed.selections.forEach((s) => keep.add(s.active.line));
    }
  }
  return dirty.filter((i) => (!changed || changed.has(i)) && !keep.has(i)).map((i) => {
    const t = doc.lineAt(i).text;
    const end = t.replace(/[ \t]+$/, '').length;
    return vscode.TextEdit.delete(new vscode.Range(i, end, i, t.length));
  });
}

function activate(context) {
  context.subscriptions.push(vscode.workspace.onWillSaveTextDocument((e) => {
    const doc = e.document;
    if (doc.uri.scheme !== 'file' || SKIP.has(doc.languageId)) return;
    e.waitUntil(edits(doc, e.reason).catch(() => []));
  }));
}

module.exports = { activate, changedLines };
