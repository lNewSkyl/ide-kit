const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { root, git, out, refreshScm, gitUri } = require('./gitutil');
const { shortcuts } = require('./keys');

let context;
let statusItem;
const SEP = vscode.QuickPickItemKind.Separator;

function favorites() {
  const own = context.workspaceState.get('ideKit.favoriteBranches');
  if (own) return new Set(own);
  const set = new Set();
  try {
    const xml = fs.readFileSync(path.join(root(), '.idea/workspace.xml'), 'utf8');
    const block = xml.match(/<favorite-branches>([\s\S]*?)<\/favorite-branches>/);
    if (block) for (const m of block[1].matchAll(/source="([^"]+)"/g)) set.add(m[1]);
  } catch {}
  return set;
}

async function setFavorite(name, on) {
  const set = favorites();
  if (on) set.add(name); else set.delete(name);
  await context.workspaceState.update('ideKit.favoriteBranches', [...set]);
}

async function current() {
  return (await out(['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
}

async function loadBranches() {
  const fmt = '%(refname)%09%(refname:short)%09%(upstream:short)%09%(upstream:track,nobracket)%09%(committerdate:relative)';
  const lines = (await out(['for-each-ref', '--sort=-committerdate', `--format=${fmt}`, 'refs/heads', 'refs/remotes'])).split('\n').filter(Boolean);
  const local = [];
  const remote = [];
  for (const l of lines) {
    const [ref, name, upstream, track, date] = l.split('\t');
    if (ref.endsWith('/HEAD')) continue;
    (ref.startsWith('refs/heads/') ? local : remote).push({ name, upstream, track, date, remote: ref.startsWith('refs/remotes/') });
  }
  const recent = [];
  const reflog = (await git(['reflog', '-n', '300', '--format=%gs'], { allowFail: true })).stdout.split('\n');
  for (const l of reflog) {
    const m = l.match(/^checkout: moving from (\S+) to (\S+)$/);
    if (m && !recent.includes(m[2]) && local.some((b) => b.name === m[2])) recent.push(m[2]);
    if (recent.length >= 5) break;
  }
  return { local, remote, recent };
}

function trackText(b) {
  if (!b.track || b.track === 'gone') return '';
  const ahead = (b.track.match(/ahead (\d+)/) || [])[1];
  const behind = (b.track.match(/behind (\d+)/) || [])[1];
  return [behind ? `$(arrow-small-down)${behind}` : '', ahead ? `$(arrow-small-up)${ahead}` : ''].filter(Boolean).join(' ');
}

const FETCH = { iconPath: new vscode.ThemeIcon('repo-fetch'), tooltip: 'Fetch All Remotes' };
const STAR_ON = { iconPath: new vscode.ThemeIcon('star-full'), tooltip: 'Remove from Favorites' };
const STAR_OFF = { iconPath: new vscode.ThemeIcon('star-empty'), tooltip: 'Add to Favorites' };

function branchItem(b, cur, favs) {
  const fav = favs.has(b.name);
  const isCur = b.name === cur;
  return {
    label: [`${isCur ? '$(tag)' : fav ? '$(star-full)' : '$(git-branch)'} ${b.name}`, trackText(b)].filter(Boolean).join('  '),
    description: [b.track === 'gone' ? 'gone' : '', b.upstream && !b.remote ? `→ ${b.upstream}` : '', b.date].filter(Boolean).join('   '),
    buttons: b.remote ? [] : [fav ? STAR_ON : STAR_OFF],
    branch: b,
  };
}

const BACK = Symbol('back');
const REOPEN_GUARD = 500;
let popup = null;
let dismissedAt = 0;

function track(input) {
  popup = input;
  input.onDidHide(() => {
    if (popup === input) popup = null;
    dismissedAt = Date.now();
  });
}

function toggleBranches() {
  if (popup) {
    popup.hide();
    return 'closed';
  }
  if (Date.now() - dismissedAt < REOPEN_GUARD) {
    dismissedAt = 0;
    return 'closed';
  }
  showBranches();
  return 'opened';
}

function pick(items, { title, placeholder, matchOnDescription, back, onActive } = {}) {
  return new Promise((resolve) => {
    const qp = vscode.window.createQuickPick();
    qp.title = title;
    qp.placeholder = placeholder;
    qp.matchOnDescription = !!matchOnDescription;
    qp.items = items;
    if (back) qp.buttons = [vscode.QuickInputButtons.Back];
    let result;
    track(qp);
    qp.onDidTriggerButton((b) => { if (b === vscode.QuickInputButtons.Back) { result = BACK; qp.hide(); } });
    if (onActive) qp.onDidChangeActive((a) => a[0] && onActive(a[0]));
    qp.onDidAccept(() => { result = qp.activeItems[0]; if (result) qp.hide(); });
    qp.onDidHide(() => { qp.dispose(); resolve(result); });
    qp.show();
  });
}

function ask({ title, prompt, value, validateInput, back, toggle }) {
  return new Promise((resolve) => {
    const ib = vscode.window.createInputBox();
    ib.title = title;
    ib.value = value || '';
    const render = () => {
      const buttons = back ? [vscode.QuickInputButtons.Back] : [];
      if (toggle) {
        buttons.push({ iconPath: new vscode.ThemeIcon(toggle.on ? 'pass-filled' : 'circle-large-outline'), tooltip: `${toggle.label}: ${toggle.on ? 'on' : 'off'}`, toggle: true });
        ib.prompt = `${prompt} · ${toggle.on ? toggle.onText : toggle.offText}`;
      } else ib.prompt = prompt;
      ib.buttons = buttons;
    };
    render();
    let result;
    track(ib);
    ib.onDidTriggerButton((b) => {
      if (b === vscode.QuickInputButtons.Back) { result = BACK; ib.hide(); }
      else if (b.toggle) { toggle.on = !toggle.on; render(); }
    });
    ib.onDidChangeValue((v) => { ib.validationMessage = validateInput ? validateInput(v) || undefined : undefined; });
    ib.onDidAccept(() => { if (validateInput && validateInput(ib.value)) return; result = ib.value; ib.hide(); });
    ib.onDidHide(() => { ib.dispose(); resolve(result); });
    ib.show();
  });
}

async function showBranches() {
  if (!root()) return;
  const qp = vscode.window.createQuickPick();
  track(qp);
  qp.placeholder = 'Search for branches and actions';
  qp.matchOnDescription = false;
  qp.sortByLabel = false;
  const fill = async () => {
    const cur = await current();
    const { local, remote, recent } = await loadBranches();
    const favs = favorites();
    const doing = await require('./gitops').conflicts().describe();
    qp.title = `Git Branches — ${doing || cur}`;
    const byName = new Map(local.map((b) => [b.name, b]));
    const localSorted = [...local].sort((a, b) => (b.name === cur) - (a.name === cur) || favs.has(b.name) - favs.has(a.name));
    const keys = shortcuts(context, ['ideKit.updateProject', 'ideKit.changes.focusMessage', 'ideKit.push']);
    const opItems = (await require('./gitops').conflicts().operationItems()).map((i) => ({ label: i.label, run: i.run }));
    qp.items = [
      ...opItems,
      ...(opItems.length ? [{ label: '', kind: SEP }] : []),
      { label: '$(arrow-down) Update Project…', description: keys['ideKit.updateProject'], action: 'update' },
      { label: '$(check) Commit…', description: keys['ideKit.changes.focusMessage'], action: 'commit' },
      { label: '$(arrow-up) Push…', description: keys['ideKit.push'], action: 'push' },
      { label: '', kind: SEP },
      { label: '$(add) New Branch…', action: 'new' },
      { label: '$(tag) Checkout Tag or Revision…', action: 'revision' },
      ...(recent.filter((n) => n !== cur).length ? [{ label: 'Recent', kind: SEP }, ...recent.filter((n) => n !== cur).map((n) => branchItem(byName.get(n), cur, favs))] : []),
      { label: 'Local', kind: SEP },
      ...localSorted.map((b) => branchItem(b, cur, favs)),
      { label: 'Remote', kind: SEP },
      ...remote.map((b) => branchItem(b, cur, favs)),
    ];
  };
  qp.buttons = [FETCH];
  qp.onDidTriggerButton(async (b) => {
    if (b !== FETCH) return;
    qp.busy = true;
    await run('Fetching all remotes', ['fetch', '--all', '--prune']);
    const value = qp.value;
    await fill();
    qp.value = value;
    qp.busy = false;
  });
  qp.busy = true;
  qp.show();
  try { await fill(); } catch (e) { vscode.window.showErrorMessage(e.message); qp.hide(); return; }
  qp.busy = false;
  qp.onDidTriggerItemButton(async (e) => {
    await setFavorite(e.item.branch.name, e.button === STAR_OFF);
    const value = qp.value;
    await fill();
    qp.value = value;
  });
  qp.onDidAccept(async () => {
    const item = qp.activeItems[0];
    if (!item) return;
    qp.hide();
    if (item.run) return item.run();
    if (item.action === 'new') return newBranch(await current(), showBranches);
    if (item.action === 'revision') return checkoutRevision(showBranches);
    if (item.action === 'update') return vscode.commands.executeCommand('ideKit.updateProject');
    if (item.action === 'commit') return vscode.commands.executeCommand('ideKit.changes.focusMessage');
    if (item.action === 'push') return pushCurrent();
    if (item.branch) return branchActions(item.branch, showBranches);
  });
  qp.onDidHide(() => qp.dispose());
}

async function run(title, args, { onLocalChanges } = {}) {
  return vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title }, async () => {
    try {
      for (const a of Array.isArray(args[0]) ? args : [args]) {
        try { await git(a); } catch (e) {
          if (a[0] !== 'fetch' || !/lock/i.test(e.message)) throw e;
          await new Promise((r) => setTimeout(r, 1500));
          await git(a);
        }
      }
      await refreshScm();
      updateStatus();
      return true;
    } catch (e) {
      await refreshScm();
      updateStatus();
      if (onLocalChanges && /would be overwritten|Please commit your changes or stash them/.test(e.message)) return onLocalChanges(e);
      if (/CONFLICT|conflict/.test(e.message)) {
        require('./gitops').conflicts().show(`${title} stopped on conflicts.`);
      } else {
        vscode.window.showErrorMessage(`${title} failed: ${e.message.split('\n').slice(0, 6).join(' ')}`);
      }
      return false;
    }
  });
}

async function checkout(target, extraArgs = []) {
  const ok = await run(`Checking out ${target}`, ['checkout', ...extraArgs, target], {
    onLocalChanges: async () => {
      const choice = await vscode.window.showWarningMessage(`Your local changes would be overwritten by checkout of ${target}.`, { modal: true, detail: 'Smart Checkout puts your changes aside, checks out the branch and puts them back.' }, 'Smart Checkout', 'Force Checkout');
      if (choice === 'Smart Checkout') {
        const stamp = new Date().toLocaleString();
        try { await git(['stash', 'push', '--include-untracked', '-m', `Uncommitted changes before Checkout at ${stamp}`]); } catch (e) { vscode.window.showErrorMessage(e.message); return false; }
        const done = await run(`Checking out ${target}`, ['checkout', ...extraArgs, target]);
        const popped = await run('Restoring local changes', ['stash', 'pop']);
        if (!popped) vscode.window.showWarningMessage('Your local changes conflict with the checked out branch. They are also kept in git stash until you drop it.');
        return done;
      }
      if (choice === 'Force Checkout') return run(`Checking out ${target}`, ['checkout', '--force', ...extraArgs, target]);
      return false;
    },
  });
  return ok;
}

let checkoutNewBranch = true;

async function newBranch(from, back) {
  const toggle = { label: 'Checkout branch', on: checkoutNewBranch, onText: 'Enter creates and checks it out', offText: 'Enter only creates it' };
  const name = await ask({ title: `Create New Branch from ${from}`, prompt: 'New branch name', back: !!back, toggle, validateInput: (v) => (/^[^\s~^:?*\[\\]+$/.test(v) && !/\.\.|\/$|\.lock$|^-/.test(v) ? null : 'Invalid branch name') });
  checkoutNewBranch = toggle.on;
  if (name === BACK) return back();
  if (!name) return;
  if (toggle.on) return checkout(from, ['-b', name]);
  return run(`Creating ${name}`, ['branch', name, from]);
}

async function checkoutRevision(back) {
  const rev = await ask({ title: 'Checkout Tag or Revision', prompt: 'Tag, commit hash or any revision', back: !!back });
  if (rev === BACK) return back();
  if (rev) return checkout(rev.trim());
}

async function pickFilesAndDiff(title, nameStatusArgs, leftRef, rightRef, back) {
  const r = root();
  const lines = (await out(nameStatusArgs)).split('\n').filter(Boolean);
  if (!lines.length) { vscode.window.showInformationMessage(`${title}: no differences`); return back && back(); }
  const items = lines.map((l) => {
    const parts = l.split('\t');
    const status = parts[0][0];
    const file = parts[parts.length - 1];
    const oldFile = parts.length > 2 ? parts[1] : file;
    return { label: `$(${status === 'A' ? 'diff-added' : status === 'D' ? 'diff-removed' : status === 'R' ? 'diff-renamed' : 'diff-modified'}) ${path.basename(file)}`, description: path.dirname(file), file, oldFile, status };
  });
  const open = async (item, preserveFocus) => {
    const left = await gitUri(path.join(r, item.oldFile), item.status === 'A' ? '' : leftRef);
    const right = rightRef === null ? vscode.Uri.file(path.join(r, item.file)) : await gitUri(path.join(r, item.file), rightRef);
    await require('./difftab').open(left, right, `${path.basename(item.file)} (${leftRef.slice(0, 12)} ↔ ${rightRef === null ? 'Working Tree' : rightRef.slice(0, 12)})`, { preview: true, preserveFocus });
  };
  const chosen = await pick(items, { title: `${title} — ${items.length} files`, matchOnDescription: true, back: !!back, onActive: (a) => open(a, true) });
  if (chosen === BACK) return back();
  if (chosen) return open(chosen, false);
}

async function compare(branch, cur, back) {
  const fmt = '%h%x09%s%x09%an%x09%ar';
  const theirs = (await out(['log', '--format=' + fmt, `${cur}..${branch}`, '-n', '300'])).split('\n').filter(Boolean);
  const ours = (await out(['log', '--format=' + fmt, `${branch}..${cur}`, '-n', '300'])).split('\n').filter(Boolean);
  const toItem = (l) => { const [h, s, a, d] = l.split('\t'); return { label: `$(git-commit) ${s}`, description: `${h}  ${a}, ${d}`, hash: h }; };
  const chosen = await pick([
    { label: `In ${branch} but not in ${cur} (${theirs.length})`, kind: SEP }, ...theirs.map(toItem),
    { label: `In ${cur} but not in ${branch} (${ours.length})`, kind: SEP }, ...ours.map(toItem),
  ], { title: `Compare ${branch} with ${cur}`, matchOnDescription: true, back: !!back });
  if (chosen === BACK) return back();
  if (chosen && chosen.hash) return pickFilesAndDiff(`Commit ${chosen.hash}`, ['diff-tree', '--no-commit-id', '--name-status', '-r', '-M', '--root', chosen.hash], `${chosen.hash}^`, chosen.hash, () => compare(branch, cur, back));
}

async function branchActions(b, back) {
  const cur = await current();
  const isCur = b.name === cur;
  const local = b.remote ? b.name.replace(/^[^/]+\//, '') : b.name;
  const self = () => branchActions(b, back);
  const items = [];
  const add = (label, fn) => items.push({ label, fn });
  if (!isCur) add('Checkout', () => (b.remote ? checkoutRemote(b.name, local) : checkout(b.name)));
  add(`New Branch from '${b.name}'…`, () => newBranch(b.name, self));
  if (!isCur) {
    add(`Checkout and Rebase onto '${cur}'`, async () => { if (await (b.remote ? checkoutRemote(b.name, local) : checkout(b.name))) await run(`Rebasing ${local} onto ${cur}`, ['rebase', cur]); });
    add(`Compare with '${cur}'`, () => compare(b.name, cur, self));
    add('Show Diff with Working Tree', () => pickFilesAndDiff(`${b.name} ↔ Working Tree`, ['diff', '--name-status', '-M', b.name], b.name, null, self));
    add(`Rebase '${cur}' onto '${b.name}'`, () => run(`Rebasing ${cur} onto ${b.name}`, ['rebase', b.name]));
    add(`Merge '${b.name}' into '${cur}'`, () => run(`Merging ${b.name} into ${cur}`, ['merge', b.name]));
  }
  if (b.remote) {
    add(`Pull into '${cur}' Using Rebase`, () => run(`Pulling ${b.name}`, [['fetch', b.name.split('/')[0], local], ['rebase', b.name]]));
    add(`Pull into '${cur}' Using Merge`, () => run(`Pulling ${b.name}`, [['fetch', b.name.split('/')[0], local], ['merge', '--no-edit', b.name]]));
  } else {
    if (isCur) add('Update', () => run(`Updating ${cur}`, [['fetch', b.upstream.split('/')[0]], ['rebase', b.upstream]]));
    else if (b.upstream) add('Update', () => run(`Updating ${b.name}`, ['fetch', b.upstream.split('/')[0], `${b.upstream.split('/').slice(1).join('/')}:${b.name}`]));
    add('Push…', () => push(b));
    add('Rename…', () => rename(b.name, self));
  }
  if (!isCur) add('Delete', () => (b.remote ? deleteRemote(b.name) : deleteLocal(b.name)));
  const chosen = await pick(items, { title: `${b.remote ? 'Remote' : 'Local'} branch ${b.name}`, back: !!back });
  if (chosen === BACK) return back();
  if (chosen) await chosen.fn();
}

async function checkoutRemote(remoteName, local) {
  const exists = (await git(['rev-parse', '--verify', '--quiet', `refs/heads/${local}`], { allowFail: true })).code === 0;
  if (exists) return checkout(local);
  return checkout(remoteName, ['-b', local, '--track']);
}

async function push(b) {
  return require('./pushview').show(b, run);
}

async function rename(name, back) {
  const next = await ask({ title: `Rename ${name}`, value: name, back: !!back });
  if (next === BACK) return back();
  if (next && next !== name) return run(`Renaming ${name}`, ['branch', '-m', name, next]);
}

async function mainRef() {
  const head = (await git(['symbolic-ref', '-q', '--short', 'refs/remotes/origin/HEAD'], { allowFail: true })).stdout.trim();
  if (head) return head;
  for (const r of ['origin/main', 'origin/master']) {
    if ((await git(['rev-parse', '--verify', '--quiet', r], { allowFail: true })).code === 0) return r;
  }
  return null;
}

async function mergedInto(name) {
  const main = await mainRef();
  const up = (await git(['rev-parse', '--abbrev-ref', `${name}@{u}`], { allowFail: true })).stdout.trim();
  for (const t of [main, up, 'HEAD'].filter(Boolean)) {
    if ((await git(['merge-base', '--is-ancestor', name, t], { allowFail: true })).code === 0) return t;
  }
  if (!main) return null;
  const base = (await git(['merge-base', main, name], { allowFail: true })).stdout.trim();
  if (!base) return null;
  const tmp = (await git(['commit-tree', `${name}^{tree}`, '-p', base, '-m', 'squash-check'], { allowFail: true })).stdout.trim();
  if (!tmp) return null;
  const cherry = (await git(['cherry', main, tmp], { allowFail: true })).stdout.trim();
  return cherry.startsWith('-') ? main : null;
}

async function deleteLocal(name) {
  const sha = (await out(['rev-parse', name])).trim();
  let target = await mergedInto(name);
  if (!target && (await mainRef())) {
    await git(['fetch', '--quiet', 'origin'], { allowFail: true });
    target = await mergedInto(name);
  }
  if (!target) {
    const main = await mainRef();
    const log = main ? (await git(['log', '--oneline', '-n', '15', `${main}..${name}`], { allowFail: true })).stdout.trim() : '';
    const force = await vscode.window.showWarningMessage(`${name} is not merged into ${main || 'HEAD'}.`, { modal: true, detail: `Its commits will be lost:\n${log}` }, 'Delete Anyway');
    if (!force) return;
  }
  const ok = await run(`Deleting ${name}`, ['branch', '-D', name]);
  refreshScm();
  if (!ok) return;
  const choice = await vscode.window.showInformationMessage(`Deleted branch ${name}`, 'Restore');
  if (choice === 'Restore') await run(`Restoring ${name}`, ['branch', name, sha]);
}

async function deleteRemote(name) {
  const [remote, ...rest] = name.split('/');
  const choice = await vscode.window.showWarningMessage(`Delete remote branch ${name}?`, { modal: true, detail: `This runs git push ${remote} --delete ${rest.join('/')}` }, 'Delete');
  if (choice === 'Delete') return run(`Deleting ${name}`, ['push', remote, '--delete', rest.join('/')]);
}

async function updateStatus() {
  if (!statusItem || !root()) return;
  try {
    const cur = await current();
    const doing = await require('./gitops').conflicts().describe();
    const track = doing ? '' : (await git(['for-each-ref', '--format=%(upstream:track,nobracket)', `refs/heads/${cur}`], { allowFail: true })).stdout.trim();
    statusItem.text = [`$(git-branch) ${doing || cur}`, trackText({ track })].filter(Boolean).join('  ');
    statusItem.show();
  } catch {
    statusItem.hide();
  }
}

function activate(ctx) {
  context = ctx;
  statusItem = vscode.window.createStatusBarItem('ideKit.branch', vscode.StatusBarAlignment.Left, 10000);
  statusItem.name = 'Git Branches (IDE Kit)';
  statusItem.command = 'ideKit.branches.toggle';
  statusItem.tooltip = 'Git Branches';
  statusItem.accessibilityInformation = { label: 'IDE Kit Branches', role: 'button' };
  const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(root() || '', '.git/{HEAD,packed-refs,refs/heads/**,refs/remotes/**}'));
  let timer;
  const soon = () => { clearTimeout(timer); timer = setTimeout(updateStatus, 300); };
  ctx.subscriptions.push(
    statusItem,
    watcher,
    watcher.onDidChange(soon),
    watcher.onDidCreate(soon),
    watcher.onDidDelete(soon),
    vscode.window.onDidChangeWindowState((w) => w.focused && soon()),
    vscode.commands.registerCommand('ideKit.branches', showBranches),
    vscode.commands.registerCommand('ideKit.branches.toggle', toggleBranches),
    vscode.commands.registerCommand('ideKit.push', pushCurrent),
  );
  updateStatus();
}

async function pushCurrent() {
  const cur = await current();
  const { local } = await loadBranches();
  const b = local.find((x) => x.name === cur);
  if (b) return push(b);
}

module.exports = { activate, pushCurrent, updateStatus };
