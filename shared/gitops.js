const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { root, git, out, refreshScm } = require('./gitutil');
const { peer } = require('./peer');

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

const CONTINUE = { rebase: ['rebase', '--continue'], merge: ['commit', '--no-edit', '--cleanup=strip'], 'cherry-pick': ['cherry-pick', '--continue'], revert: ['revert', '--continue'] };

async function show(message) {
  const open = await vscode.window.showWarningMessage(message || 'Resolve the conflicts in Source Control.', 'Open Source Control');
  if (open) vscode.commands.executeCommand('workbench.view.scm');
}

async function runOp(args, title) {
  try { await git(args); } catch (e) { vscode.window.showErrorMessage(`${title} failed: ${e.message.split('\n').slice(0, 6).join(' ')}`); }
  await refreshScm();
}

async function operationItems() {
  const op = await operation();
  const n = (await gitConflicts()).length;
  const items = [];
  if (n) items.push({ label: `$(git-merge) Resolve Conflicts… (${n})`, run: () => show() });
  if (op) {
    items.push({ label: `$(debug-continue) Continue ${OPS[op]}`, run: async () => ((await gitConflicts()).length ? show(`Resolve the conflicts before continuing the ${op}.`) : runOp(CONTINUE[op], `Continue ${OPS[op]}`)) });
    items.push({ label: `$(debug-stop) Abort ${OPS[op]}`, run: async () => { if (await vscode.window.showWarningMessage(`Abort ${OPS[op]}?`, { modal: true }, `Abort ${OPS[op]}`)) await runOp([op, '--abort'], `Abort ${OPS[op]}`); } });
  }
  return items;
}

const fallback = { OPS, operation, gitConflicts, describe, operationItems, show };

function conflicts() {
  const changes = peer('changes-shelf');
  return (changes && changes.conflicts) || fallback;
}

module.exports = { CODES, OPS, gitDir, operation, parseConflicts, gitConflicts, firstLine, short, refName, branchName, rebaseInfo, describe, conflicts };
