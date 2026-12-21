const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { root, git, out, refreshScm, mergeResult, mergeTabs } = require('./gitutil');
const core = require('./shelfcore');

const SCHEME = 'rmshelf';
const MERGE_SCHEME = 'rmshelf-merge';
let provider;
let view;
let showRecycled = true;

function fmtDate(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function readFiles(shelf) {
  if (!shelf.files) {
    try { shelf.files = core.parsePatch(fs.readFileSync(shelf.patchPath, 'utf8')); } catch { shelf.files = []; }
  }
  return shelf.files;
}

async function findBase(shelf, f) {
  if (f.isNew) return null;
  if (f.base !== undefined) return f.base;
  const show = (rev) => out(['show', `${rev}:${f.oldPath}`]);
  if (f.baseRev) {
    try { f.base = { rev: f.baseRev, text: await show(f.baseRev) }; return f.base; } catch {}
  }
  const log = (await git(['log', '--all', '--format=%H %ct', '--', f.oldPath], { allowFail: true })).stdout;
  const revs = log.trim().split('\n').filter(Boolean).map((l) => l.split(' ')).map(([h, t]) => ({ h, d: Math.abs(Number(t) * 1000 - shelf.date) })).sort((a, b) => a.d - b.d).slice(0, 200);
  for (const { h } of revs) {
    try {
      const text = await show(h);
      core.applyHunks(text, f.hunks);
      f.base = { rev: h, text };
      return f.base;
    } catch {}
  }
  f.base = null;
  return null;
}

async function baseContent(shelf, f) {
  if (f.isNew) return null;
  const b = await findBase(shelf, f);
  if (b) return b.text;
  const p = path.join(root(), f.oldPath);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
}

async function shelvedContent(shelf, f) {
  if (f.isDeleted) return null;
  if (f.isNew) return core.applyHunks(null, f.hunks);
  const base = await baseContent(shelf, f);
  try { return core.applyHunks(base, f.hunks); } catch { return core.applyHunksFuzzy(base, f.hunks); }
}

class Provider {
  constructor() {
    this.emitter = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.emitter.event;
  }
  refresh() { this.emitter.fire(); }
  getTreeItem(node) { return node.item; }
  getChildren(node) {
    if (!root()) return [];
    if (!node) {
      const all = core.listShelves(root()).filter((s) => !s.deleted);
      const active = all.filter((s) => !s.recycled).map(shelfNode);
      const recycled = all.filter((s) => s.recycled);
      if (showRecycled && recycled.length) {
        const item = new vscode.TreeItem(`Recycled (${recycled.length})`, vscode.TreeItemCollapsibleState.Collapsed);
        item.iconPath = new vscode.ThemeIcon('history');
        item.contextValue = 'shelfRecycledGroup';
        active.push({ item, children: recycled.map(shelfNode) });
      }
      return active;
    }
    if (node.children) return node.children;
    if (node.shelf) return readFiles(node.shelf).map((f, i) => fileNode(node.shelf, f, i));
    return [];
  }
}

function shelfNode(shelf) {
  const files = readFiles(shelf);
  const item = new vscode.TreeItem(shelf.description || shelf.name, vscode.TreeItemCollapsibleState.Collapsed);
  item.description = `${files.length} file${files.length === 1 ? '' : 's'}  ${fmtDate(shelf.date)}`;
  item.tooltip = `${shelf.name}\n${fmtDate(shelf.date)}${shelf.binaries ? `\n${shelf.binaries} binary file(s) are not supported` : ''}`;
  item.iconPath = new vscode.ThemeIcon(shelf.recycled ? 'archive' : 'package');
  item.contextValue = shelf.recycled ? 'shelfRecycled' : 'shelf';
  return { item, shelf };
}

function fileNode(shelf, f, index) {
  const item = new vscode.TreeItem(path.basename(f.path), vscode.TreeItemCollapsibleState.None);
  const status = f.isNew ? 'A' : f.isDeleted ? 'D' : f.oldPath !== f.newPath && f.newPath ? 'R' : 'M';
  item.description = `${status}  ${path.dirname(f.path)}`;
  item.resourceUri = vscode.Uri.file(path.join(root(), f.path));
  item.contextValue = 'shelfFile';
  item.command = { command: 'ideKit.shelf.diff', title: 'Show Diff', arguments: [{ shelf, file: f, index }] };
  return { item, shelf, file: f, index };
}

function sideUri(shelf, index, side, f) {
  return vscode.Uri.from({ scheme: SCHEME, path: '/' + f.path, query: JSON.stringify({ xml: shelf.xmlPath, index, side }) });
}

const contentProvider = {
  async provideTextDocumentContent(uri) {
    const { xml, index, side, empty } = JSON.parse(uri.query);
    if (empty) return '';
    const shelf = core.listShelves(root()).find((s) => s.xmlPath === xml);
    if (!shelf) return '';
    const f = readFiles(shelf)[index];
    try {
      return (side === 'base' ? await baseContent(shelf, f) : await shelvedContent(shelf, f)) || '';
    } catch (e) {
      return `Could not build the shelved version: ${e.message}`;
    }
  },
};

function shelfLabel(shelf) {
  return shelf.description || shelf.name;
}

function diffParts({ shelf, file, index }) {
  return {
    left: sideUri(shelf, index, 'base', file),
    right: sideUri(shelf, index, 'shelf', file),
    title: `${path.basename(file.path)} (Shelf: ${shelfLabel(shelf)})`,
  };
}

async function showDiff(arg, opts = {}) {
  if (!arg || !arg.file) {
    const node = selected(arg);
    if (!node || !node.shelf) return;
    if (node.file) return showDiff({ shelf: node.shelf, file: node.file, index: node.index });
    return browseFiles(node.shelf);
  }
  const { left, right, title } = diffParts(arg);
  await require('./difftab').open(left, right, title, { preview: true, ...opts });
}

function selected(node) {
  if (node && node.shelf) return node;
  return view && view.selection[0];
}

function fileArgs(shelf) {
  return readFiles(shelf).map((file, index) => ({ shelf, file, index }));
}

function browseFiles(shelf) {
  const args = fileArgs(shelf);
  if (!args.length) return;
  if (args.length === 1) return showDiff(args[0]);
  const qp = vscode.window.createQuickPick();
  qp.title = `Show Diff: ${shelfLabel(shelf)}`;
  qp.placeholder = 'Move through the files to see their diffs';
  qp.items = args.map((arg) => ({ label: path.basename(arg.file.path), description: path.dirname(arg.file.path), arg }));
  qp.onDidChangeActive((a) => a[0] && showDiff(a[0].arg, { preserveFocus: true }));
  qp.onDidAccept(() => { const a = qp.activeItems[0]; qp.hide(); if (a) showDiff(a.arg); });
  qp.onDidHide(() => qp.dispose());
  qp.show();
}

async function pickFile(node, title) {
  node = selected(node);
  if (!node || !node.shelf) return null;
  if (node.file) return { shelf: node.shelf, file: node.file, index: node.index };
  const args = fileArgs(node.shelf);
  if (args.length <= 1) return args[0] || null;
  const picked = await vscode.window.showQuickPick(args.map((arg) => ({ label: path.basename(arg.file.path), description: path.dirname(arg.file.path), arg })), { title: `${title}: ${shelfLabel(node.shelf)}`, placeHolder: 'File' });
  return picked ? picked.arg : null;
}

async function diffInNewWindow(node) {
  const arg = await pickFile(node, 'Show Diff in a New Window');
  if (!arg) return;
  const { left, right, title } = diffParts(arg);
  await vscode.commands.executeCommand('vscode.diff', left, right, title, { preview: false });
  await vscode.commands.executeCommand('workbench.action.moveEditorToNewWindow');
}

async function compareWithLocal(node) {
  const arg = await pickFile(node, 'Compare with Local');
  if (!arg) return;
  const local = path.join(root(), arg.file.path);
  const left = sideUri(arg.shelf, arg.index, 'shelf', arg.file);
  const right = fs.existsSync(local) ? vscode.Uri.file(local) : vscode.Uri.from({ scheme: SCHEME, path: '/' + arg.file.path, query: JSON.stringify({ empty: true }) });
  await require('./difftab').open(left, right, `${path.basename(arg.file.path)} (Shelf ↔ Local)`, { preview: true });
}

function patchFiles(node) {
  node = selected(node);
  if (!node || !node.shelf) return null;
  return { node, files: node.file ? [node.file] : readFiles(node.shelf) };
}

async function createPatch(node) {
  const t = patchFiles(node);
  if (!t || !t.files.length) return;
  const name = (t.node.file ? path.basename(t.node.file.path) : shelfLabel(t.node.shelf)).replace(/[\\/:*?"<>|]/g, '_');
  const uri = await vscode.window.showSaveDialog({ title: 'Create Patch', defaultUri: vscode.Uri.file(path.join(root(), name + '.patch')), filters: { Patch: ['patch', 'diff'] } });
  if (!uri) return;
  fs.writeFileSync(uri.fsPath, core.gitPatch(t.files));
  const choice = await vscode.window.showInformationMessage(`Created ${path.basename(uri.fsPath)}`, 'Reveal in Finder');
  if (choice) vscode.commands.executeCommand('revealFileInOS', uri);
}

async function copyPatch(node) {
  const t = patchFiles(node);
  if (!t || !t.files.length) return;
  await vscode.env.clipboard.writeText(core.gitPatch(t.files));
  vscode.window.setStatusBarMessage(`$(check) Copied a patch of ${t.files.length} file(s)`, 3000);
}

async function importPatches() {
  const r = root();
  if (!r) return;
  const uris = await vscode.window.showOpenDialog({ title: 'Import Patches', openLabel: 'Import', canSelectMany: true, defaultUri: vscode.Uri.file(r), filters: { Patches: ['patch', 'diff'] } });
  if (!uris || !uris.length) return;
  const bad = [];
  let done = 0;
  for (const u of uris) {
    let text = '';
    try { text = fs.readFileSync(u.fsPath, 'utf8'); } catch {}
    if (!core.parsePatch(text).some((f) => f.hunks.length)) { bad.push(path.basename(u.fsPath)); continue; }
    core.writeShelf(r, path.basename(u.fsPath).replace(/\.(patch|diff)$/i, ''), text);
    done++;
  }
  provider.refresh();
  if (done) vscode.window.showInformationMessage(`Imported ${done} patch(es) to the Shelf.`);
  if (bad.length) vscode.window.showWarningMessage(`Not a patch with text changes: ${bad.join(', ')}`);
}

async function renameShelf(node) {
  node = selected(node);
  if (!node || !node.shelf || node.file) return;
  const old = shelfLabel(node.shelf);
  const name = await vscode.window.showInputBox({ title: 'Rename Shelf', value: old, validateInput: (v) => (v.trim() ? null : 'Enter a name') });
  if (!name || name.trim() === old) return;
  core.setDescription(node.shelf.xmlPath, name.trim());
  provider.refresh();
}

async function mergeFile(current, base, theirs) {
  const a = core.tmpFile(current);
  const b = core.tmpFile(base || '');
  const c = core.tmpFile(theirs);
  try {
    const r = await git(['merge-file', '-p', '-L', 'Local Changes', '-L', 'Base', '-L', 'Shelf', a, b, c], { allowFail: true });
    if (r.code < 0 || r.code > 127) throw new Error(r.stderr || 'git merge-file failed');
    return { text: r.stdout, conflicts: r.code };
  } finally {
    for (const p of [a, b, c]) fs.rmSync(p, { force: true });
  }
}

let mergeSeq = 0;
let loaded = Promise.resolve();
let pending = [];
let extContext;
const pendingEmitter = new vscode.EventEmitter();
const MARK = /^<{7} Local Changes$/m;

function storeFile() {
  const dir = extContext.storageUri || extContext.globalStorageUri;
  fs.mkdirSync(dir.fsPath, { recursive: true });
  return path.join(dir.fsPath, 'shelf-conflicts.json');
}

function savePending() {
  try {
    fs.writeFileSync(storeFile(), JSON.stringify(pending.map((c) => ({ path: c.f.path, xml: c.shelf.xmlPath, local: c.local, base: c.base, theirs: c.theirs, deleted: !!c.deleted }))));
  } catch {}
  pendingEmitter.fire();
}

function oursSide(text) {
  const out = [];
  let mode = 0;
  for (const line of text.split('\n')) {
    if (/^<{7}( |$)/.test(line)) { mode = 1; continue; }
    if (mode && /^={7}$/.test(line)) { mode = 2; continue; }
    if (mode && /^>{7}( |$)/.test(line)) { mode = 0; continue; }
    if (mode !== 2) out.push(line);
  }
  return out.join('\n');
}

async function loadPending() {
  const shelves = core.listShelves(root()).filter((s) => !s.deleted);
  const byXml = new Map(shelves.map((s) => [s.xmlPath, s]));
  try {
    const saved = JSON.parse(fs.readFileSync(storeFile(), 'utf8'));
    for (const c of saved) {
      const shelf = byXml.get(c.xml);
      if (!shelf) continue;
      const f = readFiles(shelf).find((x) => x.path === c.path);
      if (f) pending.push({ f, shelf, local: c.local, base: c.base, theirs: c.theirs, deleted: c.deleted, status: 'conflict' });
    }
  } catch {}
  const known = new Set(pending.map((c) => c.f.path));
  const changed = (await out(['status', '--porcelain=v1', '-z', '-uall'])).split('\0').filter((x) => x.length > 3).map((x) => x.slice(3));
  for (const rel of changed) {
    if (known.has(rel)) continue;
    const abs = path.join(root(), rel);
    let text;
    try { text = fs.readFileSync(abs, 'utf8'); } catch { continue; }
    if (!MARK.test(text)) continue;
    const candidates = shelves.slice().sort((a, b) => (a.recycled - b.recycled) || (b.date - a.date));
    for (const shelf of candidates) {
      const f = readFiles(shelf).find((x) => x.path === rel && !x.isDeleted);
      if (!f) continue;
      try {
        const base = f.isNew ? '' : await baseContent(shelf, f);
        const theirs = await shelvedContent(shelf, f);
        pending.push({ f, shelf, local: oursSide(text), base, theirs, status: 'conflict' });
        break;
      } catch {}
    }
  }
  pending = pending.filter(stillConflicted);
  savePending();
}

function getPending() {
  return pending.filter(stillConflicted);
}

async function openConflict(rel) {
  const c = pending.find((p) => p.f.path === rel);
  if (c) return openMerge(c);
}

async function onSaved(doc) {
  if (doc.uri.scheme !== 'file' || !pending.length) return;
  const conflicts = require('./conflicts');
  if (conflicts.isApplying(doc.uri.fsPath) || mergeTabs(doc.uri.fsPath).length) return;
  const c = pending.find((p) => path.join(root(), p.f.path) === doc.uri.fsPath);
  if (!c || stillConflicted(c)) return;
  markResolved(c.f.path);
  await refreshScm();
  await conflicts.next(`${path.basename(c.f.path)} resolved.`);
}

function textUri(f, side) {
  return vscode.Uri.from({ scheme: MERGE_SCHEME, path: '/' + f.path, query: `side=${side}&n=${++mergeSeq}` });
}

async function mergeText(uri) {
  await loaded;
  const rel = uri.path.slice(1);
  const side = new URLSearchParams(uri.query).get('side');
  const c = pending.find((p) => p.f.path === rel);
  if (!c) return '';
  return (side === 'base' ? c.base : side === 'local' ? c.local : c.theirs) || '';
}

function markResolved(rel) {
  pending = pending.filter((p) => p.f.path !== rel).filter(stillConflicted);
  savePending();
}

async function unshelveFile(shelf, f) {
  const r = root();
  const target = path.join(r, f.path);
  const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
  const write = (text) => { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, text); };
  const conflict = async (base, theirs, message) => {
    if (theirs === null) return { status: 'conflict', message, local: current, base, theirs };
    const m = await mergeFile(current, base || '', theirs);
    if (!m.conflicts) { write(m.text); return { status: 'ok' }; }
    write(m.text);
    return { status: 'conflict', local: current, base, theirs };
  };
  if (f.isNew) {
    const theirs = core.applyHunks(null, f.hunks);
    if (current === null) { write(theirs); return { status: 'ok' }; }
    if (current === theirs) return { status: 'ok' };
    return conflict('', theirs);
  }
  const found = await findBase(shelf, f);
  const base = found ? found.text : null;
  if (f.isDeleted) {
    if (current === null) return { status: 'ok' };
    if (base === null || current === base) { fs.rmSync(target); return { status: 'ok' }; }
    return { status: 'conflict', message: 'deleted in the shelf, changed locally', local: current, base, theirs: null, deleted: true };
  }
  let theirs;
  if (found) theirs = core.applyHunks(base, f.hunks);
  else {
    try { theirs = core.applyHunksFuzzy(current || '', f.hunks); } catch (e) { return { status: 'failed', message: 'no base revision found and ' + e.message }; }
    write(theirs);
    return { status: 'ok' };
  }
  if (f.oldPath && f.newPath && f.oldPath !== f.newPath) {
    const oldTarget = path.join(r, f.oldPath);
    if (fs.existsSync(oldTarget) && fs.readFileSync(oldTarget, 'utf8') === base) fs.rmSync(oldTarget);
  }
  if (current === null || current === base) { write(theirs); return { status: 'ok' }; }
  if (current === theirs) return { status: 'ok' };
  return conflict(base, theirs);
}

async function unshelve(node) {
  node = selected(node);
  if (!node || !node.shelf) return;
  const shelf = node.shelf;
  const files = node.file ? [node.file] : readFiles(shelf);
  const results = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Unshelving ${shelf.description || shelf.name}` }, async () => {
    const res = [];
    for (const f of files) {
      try { res.push({ f, shelf, ...(await unshelveFile(shelf, f)) }); } catch (e) { res.push({ f, shelf, status: 'failed', message: e.message }); }
    }
    return res;
  });
  await refreshScm();
  const conflicts = results.filter((r) => r.status === 'conflict');
  const failed = results.filter((r) => r.status === 'failed');
  if (!node.file && !failed.length) {
    core.setRecycled(shelf.xmlPath, true);
  }
  provider.refresh();
  pending = pending.filter((p) => !conflicts.some((c) => c.f.path === p.f.path)).concat(conflicts);
  savePending();
  if (failed.length) {
    vscode.window.showWarningMessage(`${failed.length} file(s) from "${shelf.description || shelf.name}" were not applied. The shelf is kept.`, { modal: true, detail: failed.map((r) => `${r.f.path}: ${r.message}`).join('\n') });
  }
  if (conflicts.length) return require('./conflicts').show(`${conflicts.length} file(s) from "${shelf.description || shelf.name}" conflict with your local changes.`);
  if (!failed.length) vscode.window.showInformationMessage(node.file ? `Unshelved ${path.basename(files[0].path)}` : `Unshelved ${results.length} file(s) from "${shelf.description || shelf.name}". The shelf moved to Recycled.`);
}

function stillConflicted(c) {
  const target = path.join(root(), c.f.path);
  if (c.deleted) return fs.existsSync(target) && fs.readFileSync(target, 'utf8') === c.local;
  if (!fs.existsSync(target)) return false;
  return MARK.test(fs.readFileSync(target, 'utf8'));
}


async function closeMergeTabs(fsPath) {
  const tabs = mergeTabs(fsPath);
  if (tabs.length) await vscode.window.tabGroups.close(tabs, true);
}

async function openMerge(c) {
  const target = vscode.Uri.file(path.join(root(), c.f.path));
  const name = c.shelf.description || c.shelf.name;
  if (require('./mergeview').enabled()) {
    return require('./mergeview').open({
      rel: c.f.path, base: c.base || '', ours: c.local || '', theirs: c.theirs || '',
      left: { title: 'Yours', desc: 'local changes' }, right: { title: 'Theirs', desc: `shelf: ${name}` },
      onApply: async (text) => {
        await require('./conflicts').writeThroughEditor(target.fsPath, text);
        markResolved(c.f.path);
        await refreshScm();
        await require('./conflicts').next(`${path.basename(c.f.path)} resolved.`);
      },
    });
  }
  const existing = mergeTabs(target.fsPath)[0];
  if (existing && existing.group.isActive) {
    await vscode.commands.executeCommand('workbench.action.openEditorAtIndex', existing.group.tabs.indexOf(existing));
    return;
  }
  await closeMergeTabs(target.fsPath);
  await vscode.commands.executeCommand('_open.mergeEditor', {
    base: textUri(c.f, 'base'),
    input1: { uri: textUri(c.f, 'local'), title: 'Yours', description: 'local changes', detail: path.basename(c.f.path) },
    input2: { uri: textUri(c.f, 'shelf'), title: 'Theirs', description: `shelf: ${name}`, detail: path.basename(c.f.path) },
    output: target,
  });
  await vscode.commands.executeCommand('merge.columnLayout').then(undefined, () => {});
}

function accept(c, side) {
  const target = path.join(root(), c.f.path);
  const text = side === 'local' ? c.local : c.theirs;
  if (text === null) fs.rmSync(target, { force: true });
  else { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, text); }
}

async function deleteShelf(node) {
  node = selected(node);
  if (!node || !node.shelf || node.file) return;
  const shelf = node.shelf;
  const choice = await vscode.window.showWarningMessage(`Delete shelf "${shelf.description || shelf.name}"?`, { modal: true, detail: 'The shelved changes will be removed permanently.' }, 'Delete');
  if (choice !== 'Delete') return;
  fs.rmSync(shelf.xmlPath, { force: true });
  fs.rmSync(path.dirname(shelf.patchPath), { recursive: true, force: true });
  provider.refresh();
}

function restoreShelf(node) {
  node = selected(node);
  if (!node || !node.shelf || !node.shelf.recycled) return;
  core.setRecycled(node.shelf.xmlPath, false);
  provider.refresh();
}

function parseStatus(raw) {
  const parts = raw.split('\0');
  const items = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p) continue;
    const code = p.slice(0, 2);
    const file = p.slice(3);
    if (code[0] === 'R' || code[0] === 'C') i++;
    if (code === '!!') continue;
    items.push({ code, file });
  }
  return items;
}

async function shelve() {
  const r = root();
  if (!r) return;
  const changes = parseStatus(await out(['status', '--porcelain=v1', '-z', '-uall', '--no-renames']));
  if (!changes.length) return vscode.window.showInformationMessage('No local changes to shelve.');
  const picked = await vscode.window.showQuickPick(changes.map((c) => ({ label: path.basename(c.file), description: `${c.code.trim() || 'M'}  ${path.dirname(c.file)}`, picked: true, change: c })), { canPickMany: true, title: 'Shelve Changes', placeHolder: 'Files to shelve' });
  if (!picked || !picked.length) return;
  const description = await vscode.window.showInputBox({ title: 'Shelve Changes', prompt: 'Comment', value: 'Changes' });
  if (!description) return;
  const rev = (await out(['rev-parse', 'HEAD'])).trim();
  const stamp = Date.now();
  const tracked = picked.filter((p) => p.change.code !== '??').map((p) => p.change.file);
  const untracked = picked.filter((p) => p.change.code === '??').map((p) => p.change.file);
  let diff = '';
  if (tracked.length) diff += await out(['diff', 'HEAD', '--no-color', '--no-ext-diff', '--no-renames', '--', ...tracked]);
  for (const f of untracked) diff += (await git(['diff', '--no-index', '--no-color', '--', '/dev/null', f], { allowFail: true })).stdout;
  const binary = [...diff.matchAll(/^Binary files .* and b\/(.*) differ$/gm)].map((m) => m[1]);
  if (binary.length) return vscode.window.showErrorMessage(`Binary files can't be shelved: ${binary.join(', ')}. Unselect them and try again.`);
  const patch = core.toIdeaPatch(diff, rev, stamp);
  for (const f of core.parsePatch(patch)) {
    const base = f.isNew ? null : await out(['show', `${rev}:${f.oldPath}`]).catch(() => null);
    const expected = f.isDeleted ? null : core.applyHunks(base, f.hunks);
    const target = path.join(r, f.path);
    const actual = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
    if (expected !== actual) return vscode.window.showErrorMessage(`Shelve aborted, nothing was changed: the patch for ${f.path} does not reproduce the file.`);
  }
  const saved = core.writeShelf(r, description, patch);
  const restore = picked.filter((p) => p.change.code !== '??' && !p.change.code.includes('A')).map((p) => p.change.file);
  const added = picked.filter((p) => p.change.code.includes('A')).map((p) => p.change.file);
  if (restore.length) await git(['restore', '--source=HEAD', '--staged', '--worktree', '--', ...restore]);
  if (added.length) await git(['rm', '-f', '--cached', '--quiet', '--', ...added]);
  for (const f of [...untracked, ...added]) fs.rmSync(path.join(r, f), { force: true });
  await refreshScm();
  provider.refresh();
  vscode.window.showInformationMessage(`Shelved ${picked.length} file(s) as "${description}" (${path.basename(saved.patchPath, '.patch')} in .idea/shelf).`);
}

function activate(context) {
  extContext = context;
  context.subscriptions.push(vscode.workspace.onDidSaveTextDocument(onSaved));
  provider = new Provider();
  view = vscode.window.createTreeView('ideKit.shelf', { treeDataProvider: provider, showCollapseAll: true });
  const r = root();
  const watcher = r && vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(r, '.idea/shelf/*.xml'));
  context.subscriptions.push(
    view,
    vscode.workspace.registerTextDocumentContentProvider(SCHEME, contentProvider),
    vscode.workspace.registerTextDocumentContentProvider(MERGE_SCHEME, { provideTextDocumentContent: mergeText }),
    vscode.commands.registerCommand('ideKit.shelf.resolveConflicts', () => require('./conflicts').show()),
    vscode.commands.registerCommand('ideKit.shelf.applyMerge', () => require('./conflicts').apply()),
    vscode.commands.registerCommand('ideKit.shelf.shelve', shelve),
    vscode.commands.registerCommand('ideKit.shelf.unshelve', unshelve),
    vscode.commands.registerCommand('ideKit.shelf.delete', deleteShelf),
    vscode.commands.registerCommand('ideKit.shelf.restore', restoreShelf),
    vscode.commands.registerCommand('ideKit.shelf.diff', showDiff),
    vscode.commands.registerCommand('ideKit.shelf.diffNewWindow', diffInNewWindow),
    vscode.commands.registerCommand('ideKit.shelf.compareLocal', compareWithLocal),
    vscode.commands.registerCommand('ideKit.shelf.createPatch', createPatch),
    vscode.commands.registerCommand('ideKit.shelf.copyPatch', copyPatch),
    vscode.commands.registerCommand('ideKit.shelf.importPatches', importPatches),
    vscode.commands.registerCommand('ideKit.shelf.rename', renameShelf),
    vscode.commands.registerCommand('ideKit.shelf.refresh', () => provider.refresh()),
    vscode.commands.registerCommand('ideKit.shelf.toggleRecycled', () => { showRecycled = !showRecycled; provider.refresh(); }),
  );
  if (watcher) context.subscriptions.push(watcher, watcher.onDidCreate(() => provider.refresh()), watcher.onDidChange(() => provider.refresh()), watcher.onDidDelete(() => provider.refresh()));
  const closeStale = async () => {
    const tabs = mergeTabs();
    if (!tabs.length) return;
    const live = new Set([...(await require('./conflicts').gitConflicts()).map((c) => c.path), ...pending.map((p) => p.f.path)]);
    const stale = tabs.filter((t) => !live.has(path.relative(root(), mergeResult(t).fsPath)));
    if (stale.length) vscode.window.tabGroups.close(stale, true).then(undefined, () => {});
  };
  if (r) loaded = loadPending().then(closeStale, () => {});
  context.subscriptions.push(pendingEmitter.event(closeStale));
}

module.exports = { activate, unshelveFile, shelve, findBase, getPending, openConflict, markResolved, onDidChangePending: pendingEmitter.event, acceptConflict: (rel, side) => { const c = pending.find((p) => p.f.path === rel); if (c) { accept(c, side); pending = pending.filter((p) => p !== c); savePending(); refreshScm(); } } };
