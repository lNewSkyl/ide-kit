// check.js   run after build.sh: compares the READMEs in the built files with what the extensions declare, and starts every extension on a stub of the editor
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const root = path.join(__dirname, '..');
const problems = [];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ide-kit-check-'));
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9 -]/g, '').replace(/ /g, '-');
const anchors = new Set([...readme.matchAll(/^#+ (.+)$/gm)].map((m) => slug(m[1])));

const unpack = (sub) => fs.readdirSync(path.join(root, sub)).filter((f) => f.endsWith('.vsix')).map((file) => {
  const dir = path.join(tmp, sub, file);
  fs.mkdirSync(dir, { recursive: true });
  cp.execFileSync('unzip', ['-q', path.join(root, sub, file), '-d', dir]);
  const text = (name) => { try { return fs.readFileSync(path.join(dir, 'extension', name), 'utf8'); } catch { return ''; } };
  return { file, store: sub === 'dist' ? 'open-vsx' : 'microsoft', dir: path.join(dir, 'extension'), text, pkg: JSON.parse(text('package.json')) };
});
const built = [...unpack('dist'), ...unpack('dist/vscode')];

const settingsOf = (p) => (p.contributes?.configuration?.properties) || {};
const known = new Set();
for (const { pkg } of built) {
  for (const x of pkg.contributes?.commands || []) known.add(x.command);
  for (const k of Object.keys(settingsOf(pkg))) known.add(k);
  for (const x of pkg.contributes?.colors || []) known.add(x.id);
}
const ids = { 'open-vsx': new Set(), microsoft: new Set() };
for (const b of built) ids[b.store].add(`${b.pkg.publisher}.${b.pkg.name}`);

for (const b of built) {
  const say = (what) => problems.push(`${b.store} ${b.file}: ${what}`);
  const text = b.text('README.md');
  const hidden = new Set((b.pkg.contributes?.menus?.commandPalette || []).filter((m) => m.when === 'false').map((m) => m.command));

  for (const m of text.matchAll(/`(ideKit\.[\w.]+)`/g)) if (!known.has(m[1])) say(`README names ${m[1]}, which does not exist`);
  for (const x of b.pkg.contributes?.commands || []) if (!hidden.has(x.command) && !text.includes(x.command)) say(`README does not list the command ${x.command}`);
  for (const k of Object.keys(settingsOf(b.pkg))) if (!text.includes(k)) say(`README does not list the setting ${k}`);
  for (const [, link] of text.matchAll(/(?:\]\(|src="|href=")([^)"]+)/g)) {
    const file = /^https:\/\/(?:raw\.githubusercontent\.com\/lNewSkyl\/ide-kit\/main|github\.com\/lNewSkyl\/ide-kit\/blob\/main)\/([^#]+)/.exec(link);
    const anchor = /^https:\/\/github\.com\/lNewSkyl\/ide-kit#(.+)/.exec(link);
    const own = /(?:itemName=|open-vsx\.org\/extension\/)(ide-kit)[./]([\w-]+)$/.exec(link);
    if (!/^https:/.test(link)) say(`a link that works only in the repository: ${link}`);
    if (file && !fs.existsSync(path.join(root, file[1]))) say(`no such file: ${link}`);
    if (anchor && anchor[1] !== 'readme' && !anchors.has(anchor[1])) say(`no such section: ${link}`);
    if (own && !ids[b.store].has(`${own[1]}.${own[2]}`)) say(`no such extension: ${link}`);
  }
  if (b.store === 'microsoft') {
    for (const name of ['package.json', 'README.md', 'CHANGELOG.md']) {
      const hit = /.*(?:\bCursor\b|\bGrok\b|Anysphere|open-vsx\.org).*/.exec(b.text(name).replace(/Run to Cursor/g, ''));
      if (hit) say(`${name} is for another editor: ${hit[0].trim().slice(0, 140)}`);
    }
  }
  if (!b.text('CHANGELOG.md').includes(`## ${b.pkg.version}`)) say(`CHANGELOG has no ${b.pkg.version}`);
}

for (const [, key, on] of readme.matchAll(/^\| `(ideKit\.ui\.\w+)` \| (on|off) \|/gm)) {
  const props = settingsOf(built.find((b) => b.pkg.name === 'workbench-look').pkg);
  if (props[key]?.default !== (on === 'on')) problems.push(`README: the default of ${key} is not ${on}`);
}
for (const k of JSON.parse(fs.readFileSync(path.join(root, 'docs/keybindings.json'), 'utf8'))) {
  const id = k.command.replace(/^-/, '');
  if (id.startsWith('ideKit.') && !known.has(id)) problems.push(`docs/keybindings.json: no command ${id}`);
}

// A stub that answers anything: enough to load an extension and see which commands it registers.
let registered;
const anything = () => new Proxy(function () {}, {
  get: (t, k) => {
    if (k === Symbol.toPrimitive) return () => '';
    if (k === Symbol.iterator) return function* () {};
    if (k === 'then') return undefined;
    if (k === 'length') return 0;
    if (!(k in t) || k === 'prototype') { if (k === 'prototype') return t.prototype; t[k] = anything(); }
    return t[k];
  },
  apply: () => anything(),
  construct: () => anything(),
});
const vscode = anything();
vscode.env.appRoot = tmp;
const project = path.join(tmp, 'project');
fs.mkdirSync(path.join(project, 'config/locales'), { recursive: true });
vscode.workspace.workspaceFolders = [{ name: 'project', index: 0, uri: { scheme: 'file', fsPath: project, path: project, toString: () => `file://${project}` } }];
vscode.workspace.textDocuments = [];
vscode.window.visibleTextEditors = [];
vscode.window.activeTextEditor = undefined;
vscode.extensions.getExtension = () => undefined;
vscode.commands.registerCommand = (id) => { registered.add(id); return { dispose() {} }; };
vscode.commands.getCommands = async () => [];
vscode.commands.executeCommand = async () => undefined;
vscode.commands.registerTextEditorCommand = vscode.commands.registerCommand;
const load = Module._load;
Module._load = function (name, ...rest) { return name === 'vscode' ? vscode : load.call(this, name, ...rest); };
process.on('unhandledRejection', (e) => problems.push(`an extension failed after start: ${e && e.stack}`));

(async () => {
  // Workbench Look looks for the editor's own files at start, so only its manifest is checked.
  for (const b of built.filter((x) => x.pkg.main && !x.pkg.name.endsWith('workbench-look'))) {
    registered = new Set();
    try {
      const memory = { get: (k, d) => d, update: async () => {}, keys: () => [] };
      await require(path.join(b.dir, b.pkg.main)).activate({ subscriptions: [], extensionPath: b.dir, extensionUri: anything(), extension: anything(), globalState: memory, workspaceState: memory, globalStorageUri: { fsPath: path.join(b.dir, 'storage') }, storageUri: undefined, asAbsolutePath: (p) => path.join(b.dir, p) });
    } catch (e) {
      problems.push(`${b.store} ${b.file}: does not start: ${e.stack.split('\n').slice(0, 3).join(' ')}`);
    }
    for (const x of b.pkg.contributes?.commands || []) if (!registered.has(x.command)) problems.push(`${b.store} ${b.file}: declares ${x.command} and does not register it`);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  if (problems.length) console.error(problems.join('\n'));
  else console.log(`Checked ${built.length} files`);
  process.exit(problems.length ? 1 : 0);
})();
