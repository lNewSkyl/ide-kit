const vscode = require('vscode');
const { git, out, refreshScm } = require('./gitutil');

let running = false;

async function updateProject() {
  if (running) return;
  const conflicts = require('./gitops').conflicts();
  const op = await conflicts.operation();
  if (op) {
    vscode.window.showWarningMessage(`Can't update: ${await conflicts.describe()}. Finish or abort it first.`, 'Resolve…').then((c) => c && conflicts.show());
    return;
  }
  const branch = (await out(['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
  if (branch === 'HEAD') {
    vscode.window.showWarningMessage("Can't update: no current branch (detached HEAD).");
    return;
  }
  const upstream = (await git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], { allowFail: true })).stdout.trim();
  if (!upstream) {
    vscode.window.showWarningMessage(`Can't update: no tracked branch configured for '${branch}'.`);
    return;
  }
  running = true;
  try {
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Updating ${branch} from ${upstream}…` }, async () => {
      const before = (await out(['rev-parse', 'HEAD'])).trim();
      const remote = (await git(['config', `branch.${branch}.remote`], { allowFail: true })).stdout.trim() || upstream.split('/')[0];
      let res = await git(['fetch', remote], { allowFail: true });
      if (res.code !== 0 && /lock/i.test(res.stderr)) {
        await new Promise((r) => setTimeout(r, 1500));
        res = await git(['fetch', remote], { allowFail: true });
      }
      if (res.code === 0) res = await git(['rebase', '--autostash', upstream], { allowFail: true });
      await refreshScm();
      const text = `${res.stdout}\n${res.stderr}`;
      const left = await conflicts.gitConflicts();
      if (res.code !== 0 && (left.length || /CONFLICT/.test(text))) {
        conflicts.show(`Update of ${branch} stopped on conflicts.`);
        return;
      }
      if (res.code !== 0) {
        vscode.window.showErrorMessage(`Update failed: ${text.trim().split('\n').slice(0, 6).join(' ')}`);
        return;
      }
      if (left.length || /autostash resulted in conflicts/i.test(text)) {
        vscode.window.showWarningMessage('Project updated, but your local changes conflict with incoming ones. They are kept in the stash.', 'Resolve Conflicts…').then((c) => c && conflicts.show());
        return;
      }
      const after = (await out(['rev-parse', 'HEAD'])).trim();
      if (before === after) {
        vscode.window.setStatusBarMessage('$(check) All files are up-to-date', 5000);
        return;
      }
      const count = (await out(['rev-list', '--count', `${before}..${after}`])).trim();
      const files = (await out(['diff', '--name-only', before, after])).trim().split('\n').filter(Boolean).length;
      const choice = await vscode.window.showInformationMessage(`${count} commit${count === '1' ? '' : 's'} pulled, ${files} file${files === 1 ? '' : 's'} updated.`, 'View Commits');
      if (choice === 'View Commits') {
        const log = (await out(['log', '--format=%h  %an  %s', `${before}..${after}`, '-n', '200'])).trim().split('\n');
        vscode.window.showQuickPick(log, { title: `Updated ${branch}: ${before.slice(0, 7)}..${after.slice(0, 7)}` });
      }
    });
  } finally {
    running = false;
    require('./branches').updateStatus();
  }
}

function activate(context) {
  context.subscriptions.push(vscode.commands.registerCommand('ideKit.updateProject', updateProject));
}

module.exports = { activate };
