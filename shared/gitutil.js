const vscode = require('vscode');
const cp = require('child_process');

function root() {
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  return folder ? folder.uri.fsPath : null;
}

function git(args, { cwd = root(), input, allowFail = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = cp.execFile('git', args, { cwd, maxBuffer: 512 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true', GIT_OPTIONAL_LOCKS: '0' } }, (err, stdout, stderr) => {
      if (err && !allowFail) {
        const e = new Error((stderr || stdout || err.message).trim());
        e.code = err.code;
        e.stdout = stdout;
        reject(e);
      } else resolve({ stdout, stderr, code: err ? err.code : 0 });
    });
    if (input !== undefined) child.stdin.end(input);
  });
}

async function out(args, opts) {
  return (await git(args, opts)).stdout;
}

function refreshScm() {
  return vscode.commands.executeCommand('git.refresh').then(undefined, () => {});
}

async function gitUri(fsPath, ref) {
  const ext = vscode.extensions.getExtension('vscode.git');
  const api = ext && (ext.isActive ? ext.exports : await ext.activate()).getAPI(1);
  return api.toGitUri(vscode.Uri.file(fsPath), ref);
}

function mergeResult(tab) {
  if (!tab) return null;
  if (tab.input instanceof vscode.TabInputTextMerge) return tab.input.result;
  if (tab.input instanceof vscode.TabInputText && /^Merging: /.test(tab.label)) return tab.input.uri;
  return null;
}

function mergeTabs(fsPath) {
  return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => { const r = mergeResult(t); return r && (!fsPath || r.fsPath === fsPath); });
}

module.exports = { root, git, out, refreshScm, gitUri, mergeResult, mergeTabs };
