const vscode = require('vscode');
const annotate = require('./annotate');

async function selectInGitLog(arg) {
  const path = require('path');
  const { root, out, gitUri } = require('./gitutil');
  const editor = vscode.window.activeTextEditor;
  const uri = (arg && arg.uri) || (editor && editor.document.uri);
  const line = arg && arg.lineNumber ? arg.lineNumber : editor ? editor.selection.active.line + 1 : 1;
  const repoPath = root();
  if (!uri || !repoPath) return;
  let raw;
  try {
    raw = await out(['blame', '-L', `${line},${line}`, '--porcelain', '--', uri.fsPath]);
  } catch (e) {
    vscode.window.showWarningMessage(`Git blame failed: ${e.message}`);
    return;
  }
  const lines = raw.split('\n');
  const [sha, origLine] = lines[0].split(' ');
  if (!sha || /^0+$/.test(sha)) {
    vscode.window.showInformationMessage('This line is not committed yet.');
    return;
  }
  const field = (name) => { const l = lines.find((x) => x.startsWith(name + ' ')); return l ? l.slice(name.length + 1) : null; };
  const file = field('filename');
  const previous = field('previous');
  await vscode.commands.executeCommand('gitlens.showCommitInView', { ref: { refType: 'revision', repoPath, ref: sha, sha, name: sha.slice(0, 7) }, repoPath, preserveFocus: true });
  if (!file) return;
  let left;
  if (previous) {
    const i = previous.indexOf(' ');
    left = await gitUri(path.join(repoPath, previous.slice(i + 1)), previous.slice(0, i));
  } else {
    left = await gitUri(path.join(repoPath, file), '');
  }
  const right = await gitUri(path.join(repoPath, file), sha);
  const at = Math.max(0, Number(origLine || line) - 1);
  await require('./difftab').open(left, right, `${path.basename(file)} (${sha.slice(0, 7)})`, { selection: new vscode.Range(at, 0, at, 0), preview: true });
}

async function toggle(arg) {
  const active = vscode.window.activeTextEditor;
  const uri = (arg && arg.uri) || (active && active.document.uri);
  if (!uri) return;
  const editor = [active, ...vscode.window.visibleTextEditors].find((e) => e && e.document.uri.toString() === uri.toString());
  if (editor && (await annotate.close(editor.document))) return;
  if (!editor || uri.scheme !== 'file' || annotate.gitlensDraws()) {
    await vscode.commands.executeCommand('gitlens.toggleFileBlame', uri);
    return;
  }
  try {
    await annotate.open(editor);
  } catch (e) {
    vscode.window.showWarningMessage(`Git blame failed: ${e.message}`);
  }
}

function activate(context) {
  annotate.activate(context);
  context.subscriptions.push(
    vscode.commands.registerCommand('ideKit.annotateBlame', toggle),
    vscode.commands.registerCommand('ideKit.closeAnnotations', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || !(await annotate.close(editor.document))) await vscode.commands.executeCommand('gitlens.clearFileAnnotations');
    }),
    vscode.commands.registerCommand('ideKit.selectInGitLog', selectInGitLog),
  );
}

module.exports = { activate, deactivate() {} };
