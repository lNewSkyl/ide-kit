const vscode = require('vscode');

async function selectInGitLog(arg) {
  const { root, out } = require('./gitutil');
  const editor = vscode.window.activeTextEditor;
  const uri = (arg && arg.uri) || (editor && editor.document.uri);
  const line = arg && arg.lineNumber ? arg.lineNumber : editor ? editor.selection.active.line + 1 : 1;
  const repoPath = root();
  if (!uri || !repoPath) return;
  let sha;
  try {
    const raw = await out(['blame', '-L', `${line},${line}`, '--porcelain', '--', uri.fsPath]);
    sha = raw.split(' ')[0];
  } catch (e) {
    vscode.window.showWarningMessage(`Git blame failed: ${e.message}`);
    return;
  }
  if (!sha || /^0+$/.test(sha)) {
    vscode.window.showInformationMessage('This line is not committed yet.');
    return;
  }
  await vscode.commands.executeCommand('gitlens.showCommitInView', { ref: { refType: 'revision', repoPath, ref: sha, sha, name: sha.slice(0, 7) }, repoPath });
}

function activate(context) {
  context.subscriptions.push(
    vscode.commands.registerCommand('ideKit.annotateBlame', (arg) => vscode.commands.executeCommand('gitlens.toggleFileBlame', arg && arg.uri ? arg.uri : undefined)),
    vscode.commands.registerCommand('ideKit.closeAnnotations', () => vscode.commands.executeCommand('gitlens.clearFileAnnotations')),
    vscode.commands.registerCommand('ideKit.selectInGitLog', selectInGitLog),
  );
}

module.exports = { activate, deactivate() {} };
