const vscode = require('vscode');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const collection = vscode.languages.createDiagnosticCollection('haml-lint');
const running = new Map();

function lint(root, document) {
  if (document.languageId !== 'haml' || document.uri.scheme !== 'file') return;
  const file = document.uri.fsPath;
  if (!file.startsWith(root + path.sep)) return;
  const key = document.uri.toString();
  if (running.has(key)) running.get(key).kill();
  const env = { ...process.env, PATH: [path.join(os.homedir(), '.rbenv/shims'), '/opt/homebrew/bin', '/usr/local/bin', process.env.PATH].join(':') };
  const child = cp.execFile('bundle', ['exec', 'haml-lint', '--reporter', 'json', path.relative(root, file)], { cwd: root, env, maxBuffer: 16 * 1024 * 1024 }, (err, stdout) => {
    running.delete(key);
    let report;
    try {
      report = JSON.parse(stdout);
    } catch (e) {
      return;
    }
    const list = [];
    for (const entry of report.files || []) {
      for (const offense of entry.offenses || []) {
        if (/^Couldn't process the file/.test(offense.message)) continue;
        const line = Math.max(0, ((offense.location && offense.location.line) || 1) - 1);
        if (line >= document.lineCount) continue;
        const text = document.lineAt(line);
        const range = new vscode.Range(line, text.firstNonWhitespaceCharacterIndex, line, text.text.length);
        const d = new vscode.Diagnostic(range, offense.message, offense.severity === 'error' ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning);
        d.source = 'haml-lint';
        d.code = offense.linter_name;
        list.push(d);
      }
    }
    collection.set(document.uri, list);
  });
  running.set(key, child);
}

function activate(context) {
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  if (!folder || !fs.existsSync(path.join(folder.uri.fsPath, '.haml-lint.yml'))) return;
  const root = folder.uri.fsPath;
  context.subscriptions.push(
    collection,
    vscode.workspace.onDidOpenTextDocument((d) => lint(root, d)),
    vscode.workspace.onDidSaveTextDocument((d) => lint(root, d)),
    vscode.workspace.onDidCloseTextDocument((d) => collection.delete(d.uri)),
  );
  vscode.workspace.textDocuments.forEach((d) => lint(root, d));
}

module.exports = { activate };
