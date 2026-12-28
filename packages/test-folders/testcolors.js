const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { out } = require('./gitutil');
const { parse } = require('./gitstatus');
const { scopeOf, affects } = require('./testpath');

const GIT = { M: 'gitDecoration.modifiedResourceForeground', R: 'gitDecoration.renamedResourceForeground', A: 'gitDecoration.addedResourceForeground', D: 'gitDecoration.deletedResourceForeground', '?': 'gitDecoration.untrackedResourceForeground', C: 'gitDecoration.conflictingResourceForeground' };
const TEST = { M: 'ideKit.testModified', R: 'ideKit.testModified', A: 'ideKit.testAdded', D: 'ideKit.testDeleted', '?': 'ideKit.testUnversioned', C: 'ideKit.testConflict' };
const BADGE = { M: 'M', R: 'R', A: 'A', D: 'D', '?': 'U', C: '!' };
const TIP = { M: 'Modified', R: 'Renamed', A: 'Added', D: 'Deleted', '?': 'Unversioned', C: 'Conflict' };

const within = (dir, file) => file === dir || file.startsWith(dir + path.sep);
const real = (p) => { try { return fs.realpathSync(p); } catch (e) { return p; } };

function activate(context) {
  const emitter = new vscode.EventEmitter();
  let status = new Map();
  let ignored = new Set();
  let api;
  let opened = [];
  let native = vscode.workspace.getConfiguration('git').get('decorations.enabled');
  const PARENTS = 'ideKit.testFolders.changedFolders';
  let parents = vscode.workspace.getConfiguration().get(PARENTS);

  const isIgnored = (file) => {
    for (let p = file; ; p = path.dirname(p)) {
      if (ignored.has(p)) return true;
      if (p === path.dirname(p)) return false;
    }
  };
  const provider = {
    onDidChangeFileDecorations: emitter.event,
    provideFileDecoration(uri) {
      const folder = uri.scheme === 'file' && vscode.workspace.getWorkspaceFolder(uri);
      if (!folder || uri.fsPath === folder.uri.fsPath) return undefined;
      const hit = scopeOf(path.relative(folder.uri.fsPath, uri.fsPath).split(path.sep).join('/'));
      const st = status.get(uri.fsPath);
      if (st) {
        const test = hit && hit.color === 'custom1';
        const color = new vscode.ThemeColor(test ? TEST[st] : GIT[st]);
        // The built-in letters, when turned on, cover only the repositories the git extension has opened.
        const propagate = parents && st !== '?';
        return native && opened.some((dir) => within(dir, uri.fsPath)) ? { color, propagate } : { badge: BADGE[st], tooltip: TIP[st], color, propagate };
      }
      if (hit && hit.color === 'custom2') return { color: new vscode.ThemeColor('ideKit.excludedSources'), tooltip: hit.tooltip };
      if (isIgnored(uri.fsPath)) return { color: new vscode.ThemeColor('gitDecoration.ignoredResourceForeground'), tooltip: 'Ignored' };
      if (!hit) return undefined;
      return { color: new vscode.ThemeColor('ideKit.testSources'), tooltip: hit.tooltip };
    },
  };

  // Asked to forget everything, the editor asks again only about the files on screen. A closed folder gets its color
  // from the changed files inside, so they are named as well.
  const redraw = () => {
    emitter.fire(undefined);
    if (status.size) emitter.fire([...status.keys()].map((f) => vscode.Uri.file(f)));
  };

  // Every repository of the window, by the path the explorer uses: git resolves symlinks, the explorer does not.
  const repositories = async () => {
    const roots = new Map();
    for (const f of vscode.workspace.workspaceFolders || []) {
      if (f.uri.scheme !== 'file') continue;
      try {
        const up = (await out(['rev-parse', '--show-cdup'], { cwd: f.uri.fsPath })).trim();
        const dir = path.resolve(f.uri.fsPath, up);
        roots.set(real(dir), dir);
      } catch (e) {}
    }
    for (const r of api ? api.repositories : []) if (!roots.has(real(r.rootUri.fsPath))) roots.set(real(r.rootUri.fsPath), r.rootUri.fsPath);
    const known = new Set((api ? api.repositories : []).map((r) => real(r.rootUri.fsPath)));
    opened = [...roots].filter(([dir]) => known.has(dir)).map(([, dir]) => dir);
    return [...roots.values()].sort((a, b) => a.length - b.length);
  };
  const read = async () => {
    // A repository can make git run its own commands, so nothing is started in a folder the person does not trust yet.
    if (!vscode.workspace.isTrusted) return;
    const nextStatus = new Map();
    const nextIgnored = new Set();
    const repos = await repositories();
    await Promise.all(repos.map(async (dir) => {
      // A nested repository answers for its own files.
      const mine = (file) => !repos.some((other) => other.length > dir.length && within(dir, other) && within(other, file));
      const file = (p) => path.join(dir, p.replace(/\/$/, ''));
      const [changed, skipped] = await Promise.all([
        out(['status', '--porcelain=v1', '-z', '-uall'], { cwd: dir }).then(parse, () => null),
        out(['ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z'], { cwd: dir }).then((raw) => raw.split('\0').filter(Boolean), () => null),
      ]);
      // A failed read keeps what was known about this repository.
      if (changed) changed.forEach((f) => mine(file(f.path)) && nextStatus.set(file(f.path), f.status));
      else status.forEach((st, f) => within(dir, f) && mine(f) && nextStatus.set(f, st));
      if (skipped) skipped.forEach((p) => mine(file(p)) && nextIgnored.add(file(p)));
      else ignored.forEach((f) => within(dir, f) && mine(f) && nextIgnored.add(f));
    }));
    const touched = [
      ...[...new Set([...status.keys(), ...nextStatus.keys()])].filter((f) => status.get(f) !== nextStatus.get(f)),
      ...[...nextIgnored].filter((f) => !ignored.has(f)),
      ...[...ignored].filter((f) => !nextIgnored.has(f)),
    ];
    status = nextStatus;
    ignored = nextIgnored;
    if (touched.length) emitter.fire(touched.map((f) => vscode.Uri.file(f)));
  };

  let timer;
  let reading = false;
  let again = false;
  const reload = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (reading) { again = true; return; }
      reading = true;
      try { await read(); } catch (e) {}
      reading = false;
      if (again) { again = false; reload(); }
    }, 300);
  };
  context.subscriptions.push(
    vscode.window.registerFileDecorationProvider(provider),
    vscode.workspace.onDidChangeConfiguration((e) => {
      const git = e.affectsConfiguration('git.decorations.enabled');
      if (git) native = vscode.workspace.getConfiguration('git').get('decorations.enabled');
      const up = e.affectsConfiguration(PARENTS);
      if (up) parents = vscode.workspace.getConfiguration().get(PARENTS);
      if (git || up || affects(e)) redraw();
    }),
    vscode.workspace.onDidSaveTextDocument(reload),
    vscode.workspace.onDidChangeWorkspaceFolders(reload),
  );
  let hooked = false;
  const hookGit = () => {
    const git = !hooked && vscode.extensions.getExtension('vscode.git');
    if (!git) return;
    hooked = true;
    Promise.resolve(git.isActive ? git.exports : git.activate()).then((e) => {
      api = e.getAPI(1);
      const hook = (repo) => { context.subscriptions.push(repo.state.onDidChange(reload)); reload(); };
      api.repositories.forEach(hook);
      context.subscriptions.push(api.onDidOpenRepository(hook), api.onDidCloseRepository(reload));
    }, () => {});
  };
  // The git extension is off, and not even listed, until the folder is trusted.
  context.subscriptions.push(vscode.extensions.onDidChange(hookGit), vscode.workspace.onDidGrantWorkspaceTrust(() => { hookGit(); reload(); }));
  hookGit();
  reload();
  for (const ms of [1500, 5000, 12000]) setTimeout(redraw, ms);
}

module.exports = { activate };
