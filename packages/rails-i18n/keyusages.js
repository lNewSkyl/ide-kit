const vscode = require('vscode');
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { rgPath } = require('./rg');
const { peer } = require('./peer');

const RUBY = ['rb', 'rake', 'ru', 'jbuilder', 'builder', 'axlsx', 'prawn', 'rabl', 'arb'];
const SCRIPTS = ['js', 'jsx', 'mjs', 'ts', 'tsx', 'vue', 'coffee'];
const EXCLUDE = ['db', 'tmp', 'log', 'node_modules', 'public', 'coverage', 'vendor', '.git', 'storage', 'config/locales', 'app/assets/builds'];
const PLURAL = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);
const DYNAMIC = /(?<![\w@$])(?:t|translate)(?:\s*\(\s*|[ \t]+)"([^"\n]*#\{[^"\n]*)"([^\n]*)/g;
const LIMIT = 2000;

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A file that is not open, with as much of a document as reading the calls needs. */
function readDocument(file) {
  const uri = vscode.Uri.file(file);
  const open = vscode.workspace.textDocuments.find((d) => d.uri.scheme === 'file' && d.uri.fsPath === file);
  if (open) return open;
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  const starts = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  const ext = path.extname(file).slice(1);
  return {
    uri,
    languageId: RUBY.includes(ext) ? 'ruby' : ext,
    getText: () => text,
    lineAt: (i) => ({ text: text.slice(starts[i], i + 1 < starts.length ? starts[i + 1] - 1 : text.length).replace(/\r$/, '') }),
    positionAt(offset) {
      let lo = 0;
      let hi = starts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (starts[mid] <= offset) lo = mid;
        else hi = mid - 1;
      }
      return new vscode.Position(lo, offset - starts[lo]);
    },
  };
}

function filesWith(root, pattern) {
  const args = ['-l', '-P', '--no-config', '--no-messages'];
  for (const ext of [...RUBY, 'haml', 'slim', 'erb', ...SCRIPTS]) args.push('-g', `*.${ext}`);
  for (const dir of EXCLUDE) args.push('-g', `!/${dir}/**`);
  args.push('-g', '!node_modules/**', '-e', pattern, '--', '.');
  return new Promise((resolve) => {
    cp.execFile(rgPath() || 'rg', args, { cwd: root, maxBuffer: 16 * 1024 * 1024 }, (err, stdout) => {
      resolve((stdout || '').split('\n').filter(Boolean).map((f) => path.join(root, f)));
    });
  });
}

/** The key under the cursor of a locale file: without the locale, with the place of its name. */
function keyAt(entries, position) {
  const entry = entries.find((e) => e.line === position.line);
  if (!entry || entry.path.length < 2) return null;
  const range = new vscode.Range(entry.line, entry.indent, entry.line, entry.indent + entry.key.length + (entry.quoted ? 2 : 0));
  return range.contains(position) ? { key: entry.path.slice(1).join('.'), range } : null;
}

const COMMENT = { ruby: /^\s*#/, haml: /^\s*-#/, slim: /^\s*\/(?!!)/, erb: /^\s*<%#/ };
const isComment = (document, line) => (COMMENT[document.languageId] || /^\s*\/\//).test(document.lineAt(line).text);

/**
 * Where a key is used. `parseCalls` and `resolveKey` know how Rails reads a key: `.title` in a view, `scope:` and the rest.
 * Calls that build the key or its scope while the code runs are only listed when nothing names the key itself.
 */
async function find(root, key, { parseCalls, resolveKey }) {
  const keys = [key];
  const last = key.slice(key.lastIndexOf('.') + 1);
  if (PLURAL.has(last) && key.includes('.')) keys.push(key.slice(0, key.lastIndexOf('.')));
  const hits = new Map();
  const maybe = [];
  const add = (file, start, length) => hits.set(`${file}:${start.line}:${start.character}`, { file, range: new vscode.Range(start.line, start.character, start.line, start.character + length) });

  const names = keys.map((k) => escape(k.slice(k.lastIndexOf('.') + 1))).join('|');
  for (const file of await filesWith(root, `[.:'"](?:${names})(?![\\w.])`)) {
    const document = readDocument(file);
    if (!document) continue;
    if (!SCRIPTS.includes(document.languageId) && !SCRIPTS.includes(path.extname(file).slice(1))) {
      for (const call of parseCalls(document)) {
        if (isComment(document, call.keyRange.start.line)) continue;
        if (keys.includes(call.key)) add(file, call.keyRange.start, call.rawKey.length);
        // `scope: i18n_scope`: which one it is, only the running code knows.
        else if (!call.key && keys.some((k) => k.endsWith(`.${call.rawKey.replace(/^\./, '')}`))) maybe.push([file, call.keyRange.start, call.rawKey.length]);
      }
    }
    // A key written out in full is one wherever it stands. With two parts it can also be `table.column`, so there the call has to be next to it.
    const text = document.getText();
    for (const k of keys) {
      const parts = k.split('.').length;
      if (parts < 2) continue;
      for (const m of text.matchAll(new RegExp(`${parts > 2 ? '' : '(?<![\\w@$])(?:t|translate)\\s*\\(?\\s*'}(['"])${escape(k)}\\1`, 'g'))) {
        const start = document.positionAt(m.index + m[0].length - k.length - 1);
        if (!isComment(document, start.line)) add(file, start, k.length);
      }
    }
  }
  if (!hits.size) {
    for (const m of maybe) add(...m);
    for (const file of await filesWith(root, '\\b(?:t|translate)[ (]+"[^"]*#\\{')) {
      const document = readDocument(file);
      if (!document) continue;
      for (const m of document.getText().matchAll(DYNAMIC)) {
        if (/\bscope:|:scope\b/.test(m[2])) continue;
        const start = document.positionAt(m.index + m[0].indexOf('"') + 1);
        const full = resolveKey(document, start.line, m[1]);
        const fixed = full && full.split(/#\{[^}]*\}/);
        if (!fixed || !fixed.some((s) => /\w{3}/.test(s)) || isComment(document, start.line)) continue;
        const like = new RegExp(`^${fixed.map(escape).join('[\\w.-]+')}$`);
        if (keys.some((k) => like.test(k))) add(file, start, m[1].length);
      }
    }
  }
  const test = (f) => /^(spec|test|features)\//.test(path.relative(root, f));
  return [...hits.values()].sort((a, b) => test(a.file) - test(b.file) || a.file.localeCompare(b.file) || a.range.start.line - b.range.start.line).slice(0, LIMIT);
}

let ask = async () => null;

function register(root, folder, rails) {
  let entries = { uri: null, version: -1, list: [] };
  let recent = null;
  const at = (document, position) => {
    if (entries.uri !== document.uri.toString() || entries.version !== document.version) entries = { uri: document.uri.toString(), version: document.version, list: rails.yamlEntries(document.getText()) };
    return keyAt(entries.list, position);
  };
  const usages = (key) => {
    // The editor asks while the pointer moves with Cmd held and again on the click.
    if (!recent || recent.key !== key || Date.now() - recent.at > 5000) recent = { key, at: Date.now(), found: find(root, key, rails) };
    return recent.found;
  };
  // With Workbench Look the click also asks Rails Navigation for its popup. The editor's own list would then open on top of it.
  const popup = async (document, position) => {
    await new Promise((r) => setTimeout(r, 40));
    const navigation = peer('rails-navigation');
    return !!(navigation && navigation.popupAt && navigation.popupAt(document, position));
  };
  ask = async (document, position) => {
    const on = at(document, position);
    return on && { range: on.range, hits: await usages(on.key) };
  };
  const selector = { scheme: 'file', pattern: new vscode.RelativePattern(folder, 'config/locales/**/*.{yml,yaml}') };
  return [
    vscode.languages.registerDefinitionProvider(selector, {
      async provideDefinition(document, position) {
        const on = at(document, position);
        if (!on) return null;
        const [found, own] = await Promise.all([usages(on.key), popup(document, position)]);
        if (own && found.length > 1) return [{ originSelectionRange: on.range, targetUri: document.uri, targetRange: on.range, targetSelectionRange: on.range }];
        return found.map((h) => ({ originSelectionRange: on.range, targetUri: vscode.Uri.file(h.file), targetRange: h.range, targetSelectionRange: h.range }));
      },
    }),
    vscode.languages.registerReferenceProvider(selector, {
      async provideReferences(document, position) {
        const on = at(document, position);
        if (!on) return null;
        const [found, own] = await Promise.all([usages(on.key), popup(document, position)]);
        return own && found.length > 1 ? [new vscode.Location(document.uri, on.range)] : found.map((h) => new vscode.Location(vscode.Uri.file(h.file), h.range));
      },
    }),
  ];
}

module.exports = { register, find, keyAt, usagesAt: (document, position) => ask(document, position) };
