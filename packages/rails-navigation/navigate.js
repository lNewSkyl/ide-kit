const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');

const WORD = /[A-Za-z_][A-Za-z0-9_]*[?!]?/;
const VIEW_LANGS = ['slim', 'haml', 'erb', 'js-erb'];
const FIRST = 'scope|has_many|has_one|belongs_to|has_and_belongs_to_many|alias_method|define_method|alias_attribute|enum';
const LISTS = 'attr_reader|attr_accessor|attr_writer|delegate|helper_method|store_accessor|attribute';
const SEARCH = ['app', 'lib', 'config/initializers'];

let context;
let routes = null;
let routesLoading = null;
let structure = null;
const pending = new Set();

function rgPath() {
  const base = vscode.env.appRoot;
  const exe = process.platform === 'win32' ? 'rg.exe' : 'rg';
  const target = `${process.platform}-${process.arch}`;
  const candidates = [
    path.join(base, `node_modules/@cursor/ripgrep-${target}/bin/${exe}`),
    path.join(base, `node_modules/@vscode/ripgrep/bin/${exe}`),
    path.join(base, `node_modules.asar.unpacked/@vscode/ripgrep/bin/${exe}`),
    path.join(base, `node_modules.asar.unpacked/@vscode/ripgrep-universal/bin/${target}/${exe}`),
  ];
  return candidates.find((p) => fs.existsSync(p)) || 'rg';
}

function escape(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

let gems = null;

function gemPaths(root) {
  const lock = path.join(root, 'Gemfile.lock');
  let mtime = 0;
  try { mtime = fs.statSync(lock).mtimeMs; } catch { return Promise.resolve([]); }
  if (gems && gems.mtime === mtime) return Promise.resolve(gems.paths);
  const env = { ...process.env, PATH: [path.join(os.homedir(), '.rbenv/shims'), path.join(os.homedir(), '.rbenv/bin'), '/opt/homebrew/bin', '/usr/local/bin', process.env.PATH].join(':') };
  return new Promise((resolve) => {
    cp.execFile('bundle', ['list', '--paths'], { cwd: root, env, timeout: 30000 }, (err, stdout) => {
      const paths = (stdout || '').split('\n').map((l) => l.trim()).filter((l) => l && fs.existsSync(l));
      gems = { mtime, paths };
      resolve(paths);
    });
  });
}

function rg(root, pattern, paths) {
  const dirs = paths.filter((p) => fs.existsSync(path.isAbsolute(p) ? p : path.join(root, p)));
  if (!dirs.length) return Promise.resolve([]);
  const args = ['--json', '-P', '--no-config', '--max-columns', '400', '-g', '*.rb', '-g', '*.rake', '-e', pattern, '--', ...dirs];
  return new Promise((resolve) => {
    cp.execFile(rgPath(), args, { cwd: root, maxBuffer: 64 * 1024 * 1024 }, (err, stdout) => {
      const out = [];
      for (const line of (stdout || '').split('\n')) {
        if (!line.startsWith('{"type":"match"')) continue;
        const m = JSON.parse(line).data;
        const text = m.lines.text || '';
        const sub = m.submatches[0];
        out.push({ file: path.isAbsolute(m.path.text) ? m.path.text : path.join(root, m.path.text), line: m.line_number - 1, col: Buffer.from(text).subarray(0, sub.start).toString().length, text });
      }
      resolve(out);
    });
  });
}

function loc(file, line, col = 0) {
  return new vscode.Location(vscode.Uri.file(file), new vscode.Position(line, col));
}

function underscore(s) {
  return s.replace(/([a-z\d])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2').toLowerCase();
}

function plural(s) {
  if (/(s|x|z|ch|sh)$/.test(s)) return `${s}es`;
  if (/[^aeiou]y$/.test(s)) return `${s.slice(0, -1)}ies`;
  return `${s}s`;
}

function inString(before) {
  const clean = before.replace(/\\./g, '');
  return ((clean.match(/'/g) || []).length % 2 === 1) || ((clean.match(/"/g) || []).length % 2 === 1);
}

function routesKey(root) {
  const files = [path.join(root, 'config/routes.rb')];
  const dir = path.join(root, 'config/routes');
  const walk = (d) => { try { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.rb')) files.push(p); } } catch {} };
  walk(dir);
  return String(Math.max(...files.map((f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } })));
}

function parseRoutes(text) {
  const named = {};
  const byPath = {};
  for (const line of text.split('\n')) {
    const m = /^\s*(\S+)?\s+(GET|POST|PATCH|PUT|DELETE|[A-Z|]+)\s+(\/\S*)\s+([\w/]+)#(\w+)/.exec(line);
    if (!m) continue;
    const route = { verb: m[2], controller: m[4], action: m[5] };
    (byPath[m[3]] = byPath[m[3]] || []).push(route);
    if (!m[1]) continue;
    (named[m[1]] = named[m[1]] || new Set()).add(m[3]);
  }
  const map = {};
  for (const [name, paths] of Object.entries(named)) {
    map[name] = [...paths].flatMap((p) => byPath[p]);
  }
  return map;
}

function loadRoutes(root) {
  if (routes) return Promise.resolve(routes);
  if (routesLoading) return routesLoading;
  const key = routesKey(root);
  const cache = path.join(context.globalStorageUri.fsPath, 'routes.json');
  try {
    const c = JSON.parse(fs.readFileSync(cache, 'utf8'));
    if (c.root === root && c.key === key) { routes = c.map; return Promise.resolve(routes); }
  } catch {}
  const env = { ...process.env, DISABLE_SPRING: '1', PGGSSENCMODE: 'disable', PATH: [path.join(os.homedir(), '.rbenv/shims'), path.join(os.homedir(), '.rbenv/bin'), '/opt/homebrew/bin', '/usr/local/bin', process.env.PATH].join(':') };
  routesLoading = new Promise((resolve) => {
    cp.execFile('bin/rails', ['routes'], { cwd: root, env, maxBuffer: 64 * 1024 * 1024, timeout: 120000 }, (err, stdout) => {
      routesLoading = null;
      if (err && !stdout) return resolve({});
      routes = parseRoutes(stdout);
      try {
        fs.mkdirSync(path.dirname(cache), { recursive: true });
        fs.writeFileSync(cache, JSON.stringify({ root, key, map: routes }));
      } catch {}
      resolve(routes);
    });
  });
  return routesLoading;
}

function actionLine(file, action) {
  try {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    const re = new RegExp(`^\\s*def\\s+${escape(action)}\\b`);
    const i = lines.findIndex((l) => re.test(l));
    return i < 0 ? 0 : i;
  } catch { return 0; }
}

async function routeTarget(root, name) {
  const map = await loadRoutes(root);
  const list = map[name];
  if (!list || !list.length) return null;
  const pick = list.find((r) => r.verb === 'GET') || list[0];
  const file = path.join(root, 'app/controllers', `${pick.controller}_controller.rb`);
  if (!fs.existsSync(file)) return null;
  return [loc(file, actionLine(file, pick.action))];
}

function partialTarget(root, doc, line, col) {
  const text = doc.lineAt(line).text;
  if (!/\brender\b/.test(text)) return null;
  const re = /(['"])([\w/.-]+)\1/g;
  let m;
  while ((m = re.exec(text))) {
    if (col < m.index || col > m.index + m[0].length) continue;
    const ref = m[2];
    const dir = ref.includes('/') ? path.join(root, 'app/views', path.dirname(ref)) : path.dirname(doc.uri.fsPath);
    const base = `_${path.basename(ref)}`;
    let files = [];
    try { files = fs.readdirSync(dir).filter((f) => f.split('.')[0].replace(/\+.*$/, '') === base); } catch {}
    if (!files.length) return null;
    const v2 = /\+v2/.test(doc.uri.fsPath);
    files.sort((a, b) => (v2 ? (b.includes('+v2') - a.includes('+v2')) : (a.includes('+v2') - b.includes('+v2'))));
    return [loc(path.join(dir, files[0]), 0)];
  }
  return null;
}

function loadStructure(root) {
  const file = path.join(root, 'db/structure.sql');
  let mtime = 0;
  try { mtime = fs.statSync(file).mtimeMs; } catch { return null; }
  if (structure && structure.mtime === mtime) return structure;
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const tables = [];
  let cur = null;
  lines.forEach((l, i) => {
    const t = /^CREATE TABLE (?:\w+\.)?(\w+) \(/.exec(l);
    if (t) { cur = { name: t[1], start: i, cols: {} }; tables.push(cur); return; }
    if (cur && /^\);/.test(l)) { cur = null; return; }
    const c = cur && /^\s+"?(\w+)"?\s/.exec(l);
    if (c) cur.cols[c[1]] = i;
  });
  structure = { mtime, file, tables };
  return structure;
}

function columnTarget(root, name, model) {
  const s = loadStructure(root);
  if (!s) return null;
  const col = name.replace(/[?!=]$/, '');
  const tables = model ? s.tables.filter((t) => t.name === plural(model) || t.name === model) : s.tables;
  const hits = tables.filter((t) => t.cols[col] !== undefined).map((t) => loc(s.file, t.cols[col], 4));
  return hits.length ? hits.slice(0, 30) : null;
}

async function constTarget(root, name, qual) {
  const hits = await rg(root, `^\\s*(?:(?:class|module)\\s+(?:[A-Z]\\w*::)*${escape(name)}\\b|${escape(name)}\\s*=[^=~])`, SEARCH);
  if (!hits.length) return null;
  const want = underscore(name);
  const score = (h) => {
    let s = 0;
    if (path.basename(h.file, '.rb') === want) s += 4;
    const rel = path.relative(root, h.file).replace(/^app\/(?:models|controllers)\/concerns\//, '').replace(/^(?:app\/[^/]+|lib|public_api)\//, '');
    if (rel === [...qual, name].map(underscore).join('/') + '.rb') s += 8;
    if (qual.length && h.file.includes(`/${qual.map(underscore).join('/')}/`)) s += 2;
    if (/^\s*(class|module)/.test(h.text)) s += 1;
    return -s;
  };
  hits.sort((a, b) => score(a) - score(b));
  const best = hits.filter((h) => score(h) === score(hits[0]));
  return best.map((h) => loc(h.file, h.line, h.col));
}

async function methodTarget(root, doc, name, recv) {
  const n = escape(name);
  const pattern = `^\\s*def\\s+(?:self\\.)?${n}(?![\\w?!=])|^\\s*(?:${FIRST})\\s*\\(?\\s*[:'"]${n}(?![\\w?!=])|^\\s*(?:${LISTS})\\s*\\(?\\s*(?:[:'"]\\w+[?!]?['"]?\\s*,\\s*)*[:'"]${n}(?![\\w?!=])`;
  const hits = await rg(root, pattern, SEARCH);
  const model = recv ? recv.replace(/^@+/, '').replace(/^current_/, '').replace(/[?!]$/, '') : null;
  if (!hits.length) {
    const col = columnTarget(root, name, model);
    if (col) return col;
    const ext = await rg(root, `^\\s*def\\s+(?:self\\.)?${n}(?![\\w?!=])`, await gemPaths(root));
    return ext.length ? ext.slice(0, 20).map((h) => loc(h.file, h.line, h.col)) : null;
  }
  const rel = (f) => path.relative(root, f).split(path.sep).join('/');
  const viewRel = rel(doc.uri.fsPath);
  const viewCtrl = (/^app\/views\/(.+)\/[^/]+$/.exec(viewRel) || [])[1];
  const score = (h) => {
    const r = rel(h.file);
    let s = 0;
    if (model) {
      if (r === `app/models/${model}.rb` || r.endsWith(`/models/${model}.rb`)) s += 8;
      else if (r.includes(`/${model}/`) || path.basename(r, '.rb').startsWith(`${model}_`)) s += 4;
      if (r.startsWith('app/models/')) s += 1;
    } else {
      if (viewCtrl && r === `app/controllers/${viewCtrl}_controller.rb`) s += 6;
      if (r.startsWith('app/helpers/')) s += 4;
      if (r.startsWith('app/controllers/')) s += 2;
    }
    return -s;
  };
  hits.sort((a, b) => score(a) - score(b));
  if (model && score(hits[0]) === 0) {
    const col = columnTarget(root, name, model);
    if (col) return col;
  }
  const best = hits.filter((h) => score(h) === score(hits[0]));
  return best.slice(0, 30).map((h) => loc(h.file, h.line, h.col));
}

const FACTORY_DIRS = ['spec/factories', 'test/factories', 'spec/support'];

const CALLS = 'create|build|build_stubbed|attributes_for|create_list|build_list|create_pair|build_pair|build_stubbed_list|attributes_for_list';

async function factoryTarget(root, doc, line, range, name) {
  const prev = [];
  for (let i = Math.max(0, line - 3); i < line; i += 1) prev.push(doc.lineAt(i).text);
  const ctx = [...prev, doc.lineAt(line).text.slice(0, range.start.character)].join(' ');
  const n = escape(name);
  const isFactory = new RegExp(`\\b(?:${CALLS})\\s*\\(?\\s*:$`).test(ctx) || /\b(?:factory|parent):\s*\[?\s*:$/.test(ctx) || /^\s*association\s+:$/.test(ctx);
  if (isFactory) {
    const hits = await rg(root, `^\\s*factory\\s+[:'"]?${n}\\b`, FACTORY_DIRS);
    return hits.length ? hits.map((h) => loc(h.file, h.line, h.col)) : null;
  }
  let call = null;
  for (const m of ctx.matchAll(new RegExp(`\\b(?:${CALLS})\\s*\\(?\\s*:(\\w+)`, 'g'))) call = m;
  const inFactory = /\/(spec|test)\/factories\//.test(doc.uri.fsPath) && /^\s*(?:traits_for|association|factory)\b/.test(doc.lineAt(line).text);
  if (!call && !inFactory) return null;
  const traits = await rg(root, `^\\s*trait\\s+[:'"]?${n}\\b`, FACTORY_DIRS);
  if (!traits.length) return null;
  if (call) {
    const home = await rg(root, `^\\s*factory\\s+[:'"]?${escape(call[1])}\\b`, FACTORY_DIRS);
    const files = new Set(home.map((h) => h.file));
    const mine = traits.filter((t) => files.has(t.file));
    if (mine.length) return mine.map((h) => loc(h.file, h.line, h.col));
  }
  return traits.map((h) => loc(h.file, h.line, h.col));
}

const RELATION = /^\s*(has_many|has_one|belongs_to|has_and_belongs_to_many)\s*\(?\s*:(\w+)/;

function singular(w) {
  const irregular = { people: 'person', men: 'man', women: 'woman', children: 'child', data: 'datum', criteria: 'criterion' };
  if (irregular[w]) return irregular[w];
  if (/ies$/.test(w)) return w.slice(0, -3) + 'y';
  if (/(ss|sh|ch|x|z|us)es$/.test(w)) return w.slice(0, -2);
  if (/ss$/.test(w)) return w;
  if (/s$/.test(w)) return w.slice(0, -1);
  return w;
}

function camel(w) {
  return w.split('_').filter(Boolean).map((p) => p[0].toUpperCase() + p.slice(1)).join('');
}

function relationClass(doc, line) {
  const m = RELATION.exec(doc.lineAt(line).text);
  if (!m) return null;
  let text = doc.lineAt(line).text;
  for (let i = line + 1; i < Math.min(doc.lineCount, line + 4) && /,\s*$/.test(text); i += 1) text += ' ' + doc.lineAt(i).text;
  const cls = /class_name\s*(?::|=>)\s*['"]:{0,2}([\w:]+)['"]/.exec(text);
  if (cls) return cls[1];
  const n = /^(has_many|has_and_belongs_to_many)$/.test(m[1]) ? singular(m[2]) : m[2];
  return camel(n);
}

function relationAt(doc, pos) {
  const text = doc.lineAt(pos.line).text;
  const m = RELATION.exec(text);
  const cls = /class_name\s*(?::|=>)\s*['"]:{0,2}([\w:]+)['"]/.exec(text);
  if (cls) {
    const start = cls.index + cls[0].indexOf(cls[1]);
    if (pos.character >= start && pos.character <= start + cls[1].length) return { kind: 'class', name: cls[1] };
  }
  if (m) {
    const start = m[0].length - m[2].length - 1;
    if (pos.character >= start && pos.character <= m[0].length) return { kind: 'class', name: relationClass(doc, pos.line) };
  }
  const opt = /\b(through|source)\s*:\s*:(\w+)/g;
  for (let o; (o = opt.exec(text));) {
    const start = o.index + o[0].length - o[2].length - 1;
    if (pos.character < start || pos.character > o.index + o[0].length) continue;
    for (let i = 0; i < doc.lineCount; i += 1) {
      const r = RELATION.exec(doc.lineAt(i).text);
      if (r && (r[2] === o[2] || (o[1] === 'source' && singular(r[2]) === o[2]))) return { kind: 'line', line: i, col: doc.lineAt(i).text.indexOf(':' + r[2]) + 1 };
    }
  }
  return null;
}

async function relationTarget(doc, pos) {
  if (doc.languageId !== 'ruby') return null;
  const rel = relationAt(doc, pos);
  if (!rel) return null;
  if (rel.kind === 'line') return [loc(doc.uri.fsPath, rel.line, rel.col)];
  const folder = vscode.workspace.getWorkspaceFolder(doc.uri);
  if (!folder || !rel.name) return null;
  const parts = rel.name.split('::');
  const name = parts.pop();
  return constTarget(folder.uri.fsPath, name, parts);
}

async function resolve(doc, pos) {
  const folder = vscode.workspace.getWorkspaceFolder(doc.uri);
  if (!folder) return null;
  const root = folder.uri.fsPath;
  const partial = partialTarget(root, doc, pos.line, pos.character);
  if (partial) return partial;
  const range = doc.getWordRangeAtPosition(pos, WORD);
  if (!range) return null;
  const name = doc.getText(range);
  const text = doc.lineAt(pos.line).text;
  const before = text.slice(0, range.start.character);
  if (inString(before) || /^\s*def\s+(?:self\.)?$/.test(before) || /^\s*(?:class|module)\s+(?:[A-Z]\w*::)*$/.test(before)) return null;
  if (before.endsWith(':') && !before.endsWith('::')) {
    const f = await factoryTarget(root, doc, pos.line, range, name);
    if (f) return f;
  }
  const route = /^(\w+)_(?:path|url)$/.exec(name);
  if (route) return routeTarget(root, route[1]);
  if (/^[A-Z]/.test(name)) {
    const qual = (/((?:[A-Z]\w*::)*)$/.exec(before)[1] || '').split('::').filter(Boolean);
    return constTarget(root, name, qual);
  }
  if (/[@$]$/.test(before)) return null;
  const recv = (/([@\w]+[?!]?)\s*&?\.\s*$/.exec(before) || [])[1];
  if (recv && /^[A-Z]/.test(recv)) return methodTarget(root, doc, name, underscore(recv));
  return methodTarget(root, doc, name, recv);
}

const HELPER = 'let_it_be|let|subject|def';

/**
 * A helper of RSpec used in the same file. Ruby LSP knows `let` only with the ruby-lsp-rspec gem, and without an answer
 * the search used to go on through every gem. Blocks are told by indentation: a helper counts only inside its own block.
 */
function helperTarget(doc, pos) {
  if (!/_spec\.rb$/.test(doc.uri.fsPath)) return null;
  const range = doc.getWordRangeAtPosition(pos, WORD);
  if (!range) return null;
  const name = doc.getText(range);
  const text = doc.lineAt(pos.line).text;
  const before = text.slice(0, range.start.character);
  if (!/^[a-z_]/.test(name) || /[.:@$\w]$/.test(before.replace(/\bself\.$/, '').replace(/\.\.$/, '')) || /^:(?!:)/.test(text.slice(range.end.character))) return null;
  if (inString(before) && !/#\{[^}]*$/.test(before)) return null;
  const declared = new RegExp(`^(\\s*)(?:(?:${HELPER})!?[ (]\\s*(?:self\\.)?[:'"]?)(?=${escape(name)}(?![\\w?!=]))`);
  const depth = (i) => { const t = doc.lineAt(i).text; return /^\s*(#|$)/.test(t) ? Infinity : /^\s*/.exec(t)[0].length; };
  const around = [];
  for (let i = pos.line, edge = depth(pos.line); i >= 0 && edge > 0; i -= 1) {
    const d = depth(i);
    if (d < edge) { around.push(i); edge = d; }
  }
  // From the innermost block outwards. The last helper of a block wins, as it does in RSpec.
  for (const head of around) {
    const outer = depth(head);
    let inner = Infinity;
    let found = null;
    for (let i = head + 1; i < doc.lineCount; i += 1) {
      const d = depth(i);
      if (d === Infinity) continue;
      if (d <= outer) break;
      inner = Math.min(inner, d);
      const m = d === inner && declared.exec(doc.lineAt(i).text);
      if (m) found = loc(doc.uri.fsPath, i, m[0].length);
    }
    if (found) return [found];
  }
  return null;
}

async function provideDefinition(doc, pos) {
  if (doc.uri.scheme !== 'file') return null;
  if (doc.languageId === 'ruby') {
    try {
      const rel = await relationTarget(doc, pos);
      if (rel) return rel;
    } catch {}
    const helper = helperTarget(doc, pos);
    if (helper) return helper;
    const usages = require('./usages');
    const sym = usages.symbolAt(doc, pos);
    if (sym && sym.decl) usages.onDeclaration(doc.uri, sym);
    if (sym && sym.decl) return [{ originSelectionRange: sym.range, targetUri: doc.uri, targetRange: sym.range, targetSelectionRange: sym.range }];
    const key = `${doc.uri}:${pos.line}:${pos.character}`;
    if (pending.has(key)) return null;
    pending.add(key);
    let others;
    try { others = await vscode.commands.executeCommand('vscode.executeDefinitionProvider', doc.uri, pos); } finally { pending.delete(key); }
    if (others && others.length) return null;
  }
  try { return await resolve(doc, pos); } catch { return null; }
}

function activate(ctx) {
  context = ctx;
  const selector = [...VIEW_LANGS, 'ruby'].map((language) => ({ language, scheme: 'file' }));
  ctx.subscriptions.push(vscode.languages.registerDefinitionProvider(selector, { provideDefinition }));
  setTimeout(() => {
    const f = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
    if (f && fs.existsSync(path.join(f.uri.fsPath, 'config/routes.rb'))) loadRoutes(f.uri.fsPath);
  }, 30000);
}

module.exports = { helperTarget, singular, relationTarget, activate, resolve, parseRoutes, loadRoutes, _set: (c) => { context = c; } };
