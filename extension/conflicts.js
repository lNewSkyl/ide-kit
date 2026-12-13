const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { root, git, out, refreshScm, mergeResult, mergeTabs } = require('./gitutil');

const SCHEME = 'rmmerge';
const SHELF_SCHEME = 'rmshelf-merge';
const CODES = {
  UU: 'modified on both sides',
  AA: 'added on both sides',
  DU: 'deleted on the left, modified on the right',
  UD: 'modified on the left, deleted on the right',
  AU: 'added on the left only',
  UA: 'added on the right only',
  DD: 'deleted on both sides',
};
const OPS = { rebase: 'Rebase', merge: 'Merge', 'cherry-pick': 'Cherry-Pick', revert: 'Revert' };
const SEP = vscode.QuickPickItemKind.Separator;

let statusItem;
let syncNow = () => {};
let seq = 0;
let timer;
let qp;
const applying = new Set();

const shelf = () => require('./shelf');

async function gitDir() {
  return path.resolve(root(), (await out(['rev-parse', '--git-dir'])).trim());
}

async function operation() {
  if (!root()) return null;
  let d;
  try { d = await gitDir(); } catch { return null; }
  const has = (f) => fs.existsSync(path.join(d, f));
  if (has('rebase-merge') || has('rebase-apply')) return 'rebase';
  if (has('MERGE_HEAD')) return 'merge';
  if (has('CHERRY_PICK_HEAD')) return 'cherry-pick';
  if (has('REVERT_HEAD')) return 'revert';
  return null;
}

function parseConflicts(raw) {
  const parts = raw.split('\0');
  const res = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p) continue;
    const code = p.slice(0, 2);
    if (code[0] === 'R' || code[0] === 'C') { i++; continue; }
    if (CODES[code]) res.push({ path: p.slice(3), code });
  }
  return res.sort((a, b) => a.path.localeCompare(b.path));
}

async function gitConflicts() {
  if (!root()) return [];
  try { return parseConflicts(await out(['status', '--porcelain=v1', '-z', '--untracked-files=no'])); } catch { return []; }
}

const firstLine = (f) => { try { return fs.readFileSync(f, 'utf8').split('\n')[0].trim(); } catch { return ''; } };

async function short(ref) {
  const r = await git(['log', '-1', '--format=%h %s', ref, '--'], { allowFail: true });
  const s = r.code === 0 ? r.stdout.trim() : '';
  return s.length > 60 ? s.slice(0, 59) + '…' : s;
}

async function refName(ref) {
  const r = await git(['name-rev', '--name-only', '--no-undefined', '--exclude=refs/tags/*', ref], { allowFail: true });
  return r.code === 0 ? r.stdout.trim().replace(/^remotes\//, '') : '';
}

async function branchName() {
  return (await git(['symbolic-ref', '--short', '-q', 'HEAD'], { allowFail: true })).stdout.trim();
}

async function rebaseInfo() {
  const d = await gitDir();
  const sub = fs.existsSync(path.join(d, 'rebase-merge')) ? 'rebase-merge' : 'rebase-apply';
  const onto = firstLine(path.join(d, sub, 'onto'));
  const branch = firstLine(path.join(d, sub, 'head-name')).replace(/^refs\/heads\//, '');
  return { onto, branch };
}

async function sides(op) {
  const head = (await branchName()) || 'HEAD';
  if (op === 'merge') {
    const m = firstLine(path.join(await gitDir(), 'MERGE_MSG')).match(/^Merge (?:remote-tracking )?branch '([^']+)'/);
    const theirs = m ? m[1] : (await refName('MERGE_HEAD')) || (await short('MERGE_HEAD'));
    return { left: { title: 'Yours', desc: head }, right: { title: 'Theirs', desc: theirs } };
  }
  if (op === 'rebase') {
    const { onto, branch } = await rebaseInfo();
    const ontoName = (onto && (await refName(onto))) || onto.slice(0, 8);
    return { left: { title: 'Upstream', desc: ontoName || 'rebasing onto' }, right: { title: 'Your commit', desc: [branch, await short('REBASE_HEAD')].filter(Boolean).join(' · ') } };
  }
  if (op === 'cherry-pick') return { left: { title: 'Yours', desc: head }, right: { title: 'Cherry-picked', desc: await short('CHERRY_PICK_HEAD') } };
  if (op === 'revert') return { left: { title: 'Yours', desc: head }, right: { title: 'Reverted', desc: await short('REVERT_HEAD') } };
  return { left: { title: 'Yours', desc: head }, right: { title: 'Theirs', desc: 'stashed changes' } };
}

const label = (s) => (s.desc ? `${s.title} (${s.desc})` : s.title);

const provider = {
  async provideTextDocumentContent(uri) {
    const stage = new URLSearchParams(uri.query).get('stage');
    const r = await git(['show', `:${stage}:${uri.path.slice(1)}`], { allowFail: true });
    return r.code === 0 ? r.stdout : '';
  },
};

const stageUri = (rel, stage) => vscode.Uri.from({ scheme: SCHEME, path: '/' + rel, query: `stage=${stage}&n=${++seq}` });

async function closeMergeTabs(fsPath) {
  const tabs = mergeTabs(fsPath);
  if (tabs.length) await vscode.window.tabGroups.close(tabs, true);
}

async function focusExisting(fsPath) {
  const tab = mergeTabs(fsPath)[0];
  if (!tab) return false;
  if (!tab.group.isActive) { await closeMergeTabs(fsPath); return false; }
  await vscode.commands.executeCommand('workbench.action.openEditorAtIndex', tab.group.tabs.indexOf(tab));
  return true;
}

async function stagesOf(rel) {
  const raw = await out(['ls-files', '-u', '-z', '--', rel]);
  return new Set(raw.split('\0').filter(Boolean).map((l) => l.split('\t')[0].split(' ')[2]));
}

async function isBinary(rel) {
  for (const stage of ['2', '3']) {
    const r = await git(['show', `:${stage}:${rel}`], { allowFail: true });
    if (r.code === 0 && r.stdout.includes('\u0000')) return true;
  }
  return false;
}

async function acceptGit(c, side) {
  await closeMergeTabs(path.join(root(), c.path));
  const stages = await stagesOf(c.path);
  const stage = side === 'left' ? '2' : '3';
  if (stages.has(stage)) {
    await git(['checkout', side === 'left' ? '--ours' : '--theirs', '--', c.path]);
    await git(['add', '--', c.path]);
  } else {
    const r = await git(['rm', '--quiet', '--', c.path], { allowFail: true });
    if (r.code !== 0) await git(['rm', '--quiet', '-f', '--', c.path]);
  }
}

async function chooseSide(c, why) {
  const s = await sides(await operation());
  const left = `Accept ${label(s.left)}`;
  const right = `Accept ${label(s.right)}`;
  const choice = await vscode.window.showWarningMessage(`${c.path}: ${why}`, { modal: true, detail: 'This file can\'t be merged line by line. Choose the version to keep.' }, left, right);
  if (!choice) return;
  await acceptGit(c, choice === left ? 'left' : 'right');
  await refreshScm();
  await next(`${path.basename(c.path)} resolved.`);
}

async function openGit(rel) {
  const c = (await gitConflicts()).find((x) => x.path === rel);
  if (!c) { vscode.window.showInformationMessage(`${rel} has no unresolved conflicts.`); return; }
  if (c.code !== 'UU' && c.code !== 'AA') return chooseSide(c, CODES[c.code]);
  if (await isBinary(rel)) return chooseSide(c, 'binary file');
  const target = vscode.Uri.file(path.join(root(), rel));
  if (await focusExisting(target.fsPath)) return;
  const s = await sides(await operation());
  await vscode.commands.executeCommand('_open.mergeEditor', {
    base: stageUri(rel, 1),
    input1: { uri: stageUri(rel, 2), title: s.left.title, description: s.left.desc, detail: path.basename(rel) },
    input2: { uri: stageUri(rel, 3), title: s.right.title, description: s.right.desc, detail: path.basename(rel) },
    output: target,
  });
  await vscode.commands.executeCommand('merge.columnLayout').then(undefined, () => {});
}

async function openAny(rel) {
  if (shelf().getPending().some((c) => c.f.path === rel)) return shelf().openConflict(rel);
  return openGit(rel);
}

async function apply() {
  const own = await ownMergeTab();
  if (!own) return;
  const { result, group } = own;
  if (!group.isActive) {
    const names = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'];
    const name = names[(group.viewColumn || 1) - 1];
    if (name) await vscode.commands.executeCommand(`workbench.action.focus${name}EditorGroup`);
  }
  const rel = path.relative(root(), result.fsPath);
  const fromShelf = shelf().getPending().some((c) => c.f.path === rel);
  applying.add(result.fsPath);
  let res;
  try {
    res = await vscode.commands.executeCommand('mergeEditor.acceptMerge');
  } finally {
    setTimeout(() => applying.delete(result.fsPath), 3000);
  }
  if (!res || !res.successful) return;
  if (fromShelf) shelf().markResolved(rel);
  else if ((await gitConflicts()).some((c) => c.path === rel)) await git(['add', '--', rel]);
  await refreshScm();
  await next(`${path.basename(rel)} resolved.`);
}

async function ownMergeTab() {
  if (!root()) return null;
  const groups = [vscode.window.tabGroups.activeTabGroup, ...vscode.window.tabGroups.all];
  let live;
  for (const group of groups) {
    const result = mergeResult(group.activeTab);
    if (!result) continue;
    live = live || new Set([...(await gitConflicts()).map((c) => c.path), ...shelf().getPending().map((c) => c.f.path)]);
    if (live.has(path.relative(root(), result.fsPath))) return { result, group };
  }
  return null;
}

async function next(info) {
  update();
  const [g, s] = [await gitConflicts(), shelf().getPending()];
  if (g.length || s.length) return show(info);
  return done(info);
}

async function done(info) {
  const op = await operation();
  const prefix = info ? `${info} ` : '';
  if (op === 'merge') {
    const a = await vscode.window.showInformationMessage(`${prefix}All merge conflicts are resolved.`, 'Commit Merge', 'Edit Message…');
    if (a === 'Commit Merge') await continueOp();
    else if (a) await vscode.commands.executeCommand('rubymineViews.changes.focusMessage');
    return;
  }
  if (op) {
    const go = `Continue ${OPS[op]}`;
    const a = await vscode.window.showInformationMessage(`${prefix}All conflicts are resolved.`, go, `Abort ${OPS[op]}`);
    if (a === go) await continueOp();
    else if (a) await abortOp();
    return;
  }
  vscode.window.showInformationMessage(`${prefix}All conflicts are resolved.`);
}

async function show(info) {
  const [g0, s0] = [await gitConflicts(), shelf().getPending()];
  if (!g0.length && !s0.length) return done(info);
  const op = await operation();
  const s = await sides(op);
  if (qp) qp.dispose();
  const self = vscode.window.createQuickPick();
  qp = self;
  self.title = info ? `Conflicts — ${info}` : 'Conflicts';
  self.placeholder = 'Click a file to merge it.  ← / → keep one side for the whole file';
  self.ignoreFocusOut = true;
  self.matchOnDescription = true;
  const LEFT = { iconPath: new vscode.ThemeIcon('arrow-left'), tooltip: `Accept ${label(s.left)}` };
  const RIGHT = { iconPath: new vscode.ThemeIcon('arrow-right'), tooltip: `Accept ${label(s.right)}` };
  const SH_LEFT = { iconPath: new vscode.ThemeIcon('arrow-left'), tooltip: 'Accept Yours (keep the local file)' };
  const SH_RIGHT = { iconPath: new vscode.ThemeIcon('arrow-right'), tooltip: 'Accept Theirs (take the shelved file)' };
  const fill = async () => {
    const gl = await gitConflicts();
    const sl = shelf().getPending();
    const items = [];
    if (gl.length) {
      items.push({ label: `${op ? OPS[op] + ': ' : ''}${label(s.left)}  ←  →  ${label(s.right)}`, kind: SEP });
      for (const c of gl) items.push({ label: path.basename(c.path), description: path.dirname(c.path) === '.' ? '' : path.dirname(c.path), detail: CODES[c.code], buttons: [LEFT, RIGHT], git: c });
    }
    if (sl.length) {
      items.push({ label: 'Unshelve: Yours (local changes)  ←  →  Theirs (shelf)', kind: SEP });
      for (const c of sl) items.push({ label: path.basename(c.f.path), description: path.dirname(c.f.path) === '.' ? '' : path.dirname(c.f.path), detail: c.deleted ? 'deleted in the shelf, changed locally' : `shelf: ${c.shelf.description || c.shelf.name}`, buttons: [SH_LEFT, SH_RIGHT], shelf: c });
    }
    return items;
  };
  self.items = await fill();
  self.onDidTriggerItemButton(async (e) => {
    const it = e.item;
    try {
      if (it.git) await acceptGit(it.git, e.button === LEFT ? 'left' : 'right');
      else if (it.shelf) shelf().acceptConflict(it.shelf.f.path, e.button === SH_LEFT ? 'local' : 'shelf');
    } catch (err) {
      vscode.window.showErrorMessage(err.message);
    }
    await refreshScm();
    update();
    const items = await fill();
    if (!items.some((i) => i.git || i.shelf)) { self.hide(); return done(`${it.label} resolved.`); }
    self.items = items;
  });
  self.onDidAccept(async () => {
    const it = self.activeItems[0];
    if (!it || (!it.git && !it.shelf)) return;
    self.hide();
    if (it.git) return openGit(it.git.path);
    if (it.shelf.deleted) {
      const choice = await vscode.window.showWarningMessage(`${it.shelf.f.path} is deleted in the shelf and changed locally.`, { modal: true }, 'Delete File', 'Keep Local Changes');
      if (!choice) return;
      shelf().acceptConflict(it.shelf.f.path, choice === 'Delete File' ? 'shelf' : 'local');
      return next(`${it.label} resolved.`);
    }
    return shelf().openConflict(it.shelf.f.path);
  });
  self.onDidHide(() => { self.dispose(); if (qp === self) qp = undefined; });
  self.show();
}

async function closeStaleTabs() {
  const live = new Set([...(await gitConflicts()).map((c) => c.path), ...shelf().getPending().map((c) => c.f.path)]);
  const tabs = mergeTabs().filter((t) => !live.has(path.relative(root(), mergeResult(t).fsPath)));
  if (tabs.length) await vscode.window.tabGroups.close(tabs, true);
}

async function continueOp() {
  const op = await operation();
  if (!op) return;
  if ((await gitConflicts()).length) return show(`Resolve the conflicts before continuing the ${op}.`);
  const args = { rebase: ['rebase', '--continue'], merge: ['commit', '--no-edit', '--cleanup=strip'], 'cherry-pick': ['cherry-pick', '--continue'], revert: ['revert', '--continue'] }[op];
  let error;
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Continuing ${OPS[op]}` }, async () => {
    try { await git(args); } catch (e) { error = e; }
  });
  await refreshScm();
  update();
  require('./branches').updateStatus();
  const now = await operation();
  if ((await gitConflicts()).length) return show(`${OPS[op]} stopped on conflicts.`);
  if (error) {
    if (now === 'rebase' && /No changes|nothing to commit|empty/i.test(error.message)) {
      const a = await vscode.window.showWarningMessage('After resolving, this commit has no changes left.', { modal: true, detail: error.message.split('\n').slice(0, 4).join('\n') }, 'Skip Commit');
      if (a) { await git(['rebase', '--skip'], { allowFail: true }); await refreshScm(); update(); require('./branches').updateStatus(); if ((await gitConflicts()).length) return show('Rebase stopped on conflicts.'); }
      return;
    }
    if (now === 'cherry-pick' && /empty/i.test(error.message)) {
      const a = await vscode.window.showWarningMessage('The cherry-picked commit is empty after resolving.', { modal: true }, 'Skip Commit');
      if (a) { await git(['cherry-pick', '--skip'], { allowFail: true }); await refreshScm(); update(); }
      return;
    }
    vscode.window.showErrorMessage(`${OPS[op]} failed: ${error.message.split('\n').slice(0, 6).join(' ')}`);
    return;
  }
  if (!now) vscode.window.showInformationMessage(`${OPS[op]} finished.`);
}

async function abortOp() {
  const op = await operation();
  if (!op) return;
  const a = await vscode.window.showWarningMessage(`Abort ${OPS[op]}?`, { modal: true, detail: `The ${op} stops and the branch goes back to where it was before it. Conflict resolutions made so far are discarded.` }, `Abort ${OPS[op]}`);
  if (!a) return;
  try { await git([op, '--abort']); } catch (e) { vscode.window.showErrorMessage(e.message); }
  await closeStaleTabs();
  await refreshScm();
  update();
  require('./branches').updateStatus();
}

async function operationMenu() {
  const op = await operation();
  const n = (await gitConflicts()).length + shelf().getPending().length;
  const items = [];
  if (n) items.push({ label: `$(git-merge) Resolve Conflicts… (${n})`, run: () => show() });
  if (op) {
    items.push({ label: `$(debug-continue) Continue ${OPS[op]}`, run: continueOp });
    items.push({ label: `$(debug-stop) Abort ${OPS[op]}`, run: abortOp });
  }
  if (!items.length) return vscode.window.showInformationMessage('No conflicts and no merge or rebase in progress.');
  const pickd = await vscode.window.showQuickPick(items, { title: op ? `${OPS[op]} in progress` : 'Conflicts' });
  if (pickd) await pickd.run();
}

async function operationItems() {
  const op = await operation();
  const n = (await gitConflicts()).length;
  const items = [];
  if (n) items.push({ label: `$(git-merge) Resolve Conflicts… (${n})`, run: () => show() });
  if (op) {
    items.push({ label: `$(debug-continue) Continue ${OPS[op]}`, run: continueOp });
    items.push({ label: `$(debug-stop) Abort ${OPS[op]}`, run: abortOp });
  }
  return items;
}

async function describe() {
  const op = await operation();
  if (op === 'rebase') {
    const { branch } = await rebaseInfo();
    return `Rebasing ${branch || 'HEAD'}`;
  }
  if (op === 'merge') return `Merging into ${(await branchName()) || 'HEAD'}`;
  if (op) return `${OPS[op]} in ${(await branchName()) || 'HEAD'}`;
  return null;
}

async function mergeMessage() {
  if ((await operation()) !== 'merge') return null;
  try {
    return fs.readFileSync(path.join(await gitDir(), 'MERGE_MSG'), 'utf8').split('\n').filter((l) => !l.startsWith('#')).join('\n').trim();
  } catch { return null; }
}

function update() {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    if (!statusItem) return;
    const n = (await gitConflicts()).length + shelf().getPending().length;
    const op = await operation();
    vscode.commands.executeCommand('setContext', 'rubymineViews.gitOperation', op || '');
    if (n) {
      statusItem.text = `$(git-merge) ${n} conflict${n === 1 ? '' : 's'}`;
      statusItem.tooltip = 'Resolve Conflicts…';
      statusItem.command = 'rubymineViews.conflicts.show';
      statusItem.show();
    } else if (op) {
      statusItem.text = `$(debug-pause) ${OPS[op]} in progress`;
      statusItem.tooltip = `Continue or abort the ${op}`;
      statusItem.command = 'rubymineViews.conflicts.operation';
      statusItem.show();
    } else statusItem.hide();
    require('./branches').updateStatus();
    syncNow();
  }, 250);
}

function activate(context) {
  statusItem = vscode.window.createStatusBarItem('rubymineViews.conflicts', vscode.StatusBarAlignment.Left, 9000);
  statusItem.name = 'Conflicts';
  statusItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
  context.subscriptions.push(
    statusItem,
    vscode.workspace.registerTextDocumentContentProvider(SCHEME, provider),
    vscode.commands.registerCommand('rubymineViews.conflicts.show', () => show()),
    vscode.commands.registerCommand('rubymineViews.conflicts.apply', apply),
    vscode.commands.registerCommand('rubymineViews.conflicts.operation', operationMenu),
    vscode.commands.registerCommand('rubymineViews.conflicts.continue', continueOp),
    vscode.commands.registerCommand('rubymineViews.conflicts.abort', abortOp),
  );
  const syncActive = async () => {
    vscode.commands.executeCommand('setContext', 'rubymineViews.ownMerge', !!(await ownMergeTab()));
  };
  syncNow = syncActive;
  syncActive();
  context.subscriptions.push(vscode.window.tabGroups.onDidChangeTabs(syncActive), vscode.window.tabGroups.onDidChangeTabGroups(syncActive));
  if (shelf().onDidChangePending) context.subscriptions.push(shelf().onDidChangePending(update));
  if (root()) {
    const w = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(root(), '.git/{index,HEAD,MERGE_HEAD,REBASE_HEAD,CHERRY_PICK_HEAD,REVERT_HEAD,rebase-merge,rebase-merge/*,rebase-apply,rebase-apply/*}'));
    context.subscriptions.push(w, w.onDidChange(update), w.onDidCreate(update), w.onDidDelete(update));
  }
  const ext = vscode.extensions.getExtension('vscode.git');
  if (ext) {
    Promise.resolve(ext.isActive ? ext.exports : ext.activate()).then((e) => {
      const api = e.getAPI(1);
      const hook = (repo) => context.subscriptions.push(repo.state.onDidChange(update));
      api.repositories.forEach(hook);
      context.subscriptions.push(api.onDidOpenRepository(hook));
    }, () => {});
  }
  update();
}

module.exports = { activate, show, next, apply, openGit, openAny, operation, operationItems, describe, mergeMessage, continueOp, gitConflicts, isApplying: (p) => applying.has(p), parseConflicts, OPS };
