const vscode = require('vscode');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const LANGS = ['ruby', 'haml', 'slim', 'erb', 'js-erb'];
const LOCALE = 'en';
const CALL = /(?<![\w.:@$])(?:I18n\s*\.\s*)?(?:t|translate)(\s*\(\s*|\s+)(?::([A-Za-z_]\w*[?!]?)|(['"])([\w.\-/]+?)\3)/g;
const SKIP_GEM_FILES = /\/(generators|faker-|i18n-tasks-|web-console-)/;
const RESERVED = /^(true|false|yes|no|on|off|null|y|n|~)$/i;

let root = null;
let values = new Map();
let positions = new Map();
let prefixes = new Set();
let projectFiles = [];
let fileKeys = new Map();
let loaded = false;
let output = null;
const diagnostics = vscode.languages.createDiagnosticCollection('i18n');
const hideType = vscode.window.createTextEditorDecorationType({ textDecoration: 'none; display: none;' });
const foldType = vscode.window.createTextEditorDecorationType({});
const callCache = new Map();

function log(message) {
  if (!output) output = vscode.window.createOutputChannel('I18n (IDE Kit)');
  output.appendLine(message);
}

function yamlEntries(text) {
  const lines = text.split(/\r?\n/);
  const stack = [];
  const entries = [];
  let blockIndent = -1;
  lines.forEach((line, i) => {
    if (/^\s*(#|$)/.test(line)) return;
    const indent = line.search(/\S/);
    if (blockIndent >= 0) {
      if (indent > blockIndent) return;
      blockIndent = -1;
    }
    const m = line.match(/^(\s*)(?:(['"])(.+?)\2|([^\s#'"\-][^:]*?|-?[^\s:]+))\s*:(?:\s+(.*))?$/);
    if (!m) return;
    const key = m[3] !== undefined ? m[3] : m[4];
    const rest = (m[5] || '').trim();
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    stack.push({ indent, key });
    const hasValue = rest !== '' && !rest.startsWith('#') && !rest.startsWith('&');
    entries.push({ line: i, indent, path: stack.map((s) => s.key), key, quoted: m[3] !== undefined, hasValue, rest });
    if (/^[|>][-+0-9]*\s*(#.*)?$/.test(rest)) blockIndent = indent;
  });
  return entries;
}

function flatten(tree, prefix, out) {
  if (tree === null || typeof tree !== 'object' || Array.isArray(tree)) {
    out.set(prefix, tree);
    return;
  }
  const keys = Object.keys(tree);
  if (prefix && keys.length && keys.every((k) => ['zero', 'one', 'two', 'few', 'many', 'other'].includes(k))) {
    out.set(prefix, tree);
  }
  if (prefix) out.set(prefix + '\u0000', true);
  for (const k of keys) flatten(tree[k], prefix ? prefix + '.' + k : k, out);
}

function runRuby(script) {
  const env = { ...process.env, PATH: [path.join(os.homedir(), '.rbenv/shims'), path.join(os.homedir(), '.rbenv/bin'), '/opt/homebrew/bin', '/usr/local/bin', process.env.PATH].join(':') };
  const attempt = (cmd, args) => new Promise((resolve, reject) => {
    cp.execFile(cmd, args, { cwd: root, env, maxBuffer: 256 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr || err.message));
      else resolve(stdout);
    });
  });
  return attempt('bundle', ['exec', 'ruby', script]).catch((e) => {
    log('bundle exec failed, falling back to plain ruby: ' + e.message.split('\n')[0]);
    return attempt('ruby', [script]);
  });
}

async function load(context) {
  if (!root) return;
  try {
    const json = JSON.parse(await runRuby(context.asAbsolutePath('lib/dump_locales.rb')));
    const nextValues = new Map();
    const nextPositions = new Map();
    const nextPrefixes = new Set();
    const nextFileKeys = new Map();
    const add = (file, tree) => {
      const flat = new Map();
      flatten(tree, '', flat);
      for (const [k, v] of flat) {
        if (k.endsWith('\u0000')) nextPrefixes.add(k.slice(0, -1));
        else nextValues.set(k, { value: v, file });
      }
    };
    for (const [file, tree] of Object.entries(json.gems)) if (!SKIP_GEM_FILES.test(file)) add(file, tree);
    projectFiles = Object.keys(json.project);
    for (const [file, tree] of Object.entries(json.project)) {
      add(file, tree);
      const keys = new Set();
      for (const e of yamlEntries(fs.readFileSync(file, 'utf8'))) {
        const key = e.path.join('.');
        keys.add(key);
        if (!nextPositions.has(key) || path.basename(file) === LOCALE + '.yml') nextPositions.set(key, { file, line: e.line });
      }
      nextFileKeys.set(file, keys);
    }
    for (const [k, v] of nextValues) {
      const pos = nextPositions.get(k);
      if (pos && pos.file === v.file) v.line = pos.line;
    }
    values = nextValues;
    positions = nextPositions;
    fileKeys = nextFileKeys;
    prefixes = nextPrefixes;
    loaded = true;
    callCache.clear();
    log(`loaded ${values.size} keys from ${projectFiles.length} project files and ${Object.keys(json.gems).length} gems`);
    refreshAll();
  } catch (e) {
    log('failed to load translations: ' + e.message);
  }
}

function enclosingDef(document, line) {
  for (let i = line; i >= 0; i--) {
    const m = document.lineAt(i).text.match(/^\s*def\s+(?:self\.)?([A-Za-z_]\w*[?!]?)/);
    if (m) return m[1];
  }
  return null;
}

function lazyScope(document, line) {
  const rel = vscode.workspace.asRelativePath(document.uri, false);
  let m = rel.match(/^app\/views\/(.+)$/);
  if (m) {
    const parts = m[1].split('/');
    const base = parts.pop().split('.')[0].replace(/^_/, '');
    return [...parts, base].join('.');
  }
  m = rel.match(/^app\/(controllers|mailers)\/(.+)\.rb$/);
  if (m) {
    const scope = (m[1] === 'controllers' ? m[2].replace(/_controller$/, '') : m[2]).split('/').join('.');
    const action = enclosingDef(document, line);
    return action ? scope + '.' + action : scope;
  }
  return null;
}

function resolveKey(document, line, key) {
  if (!key.startsWith('.')) return key;
  const scope = lazyScope(document, line);
  return scope ? scope + key : null;
}

function callEnd(text, from) {
  let depth = 0;
  let quote = null;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') {
      depth--;
      if (depth === 0) return i + 1;
    } else if (c === '\n' && depth === 0) return i;
  }
  return -1;
}

function parseScope(expr, text, depth = 0) {
  expr = expr.trim();
  let m;
  if ((m = expr.match(/^(['"])([\w.]+)\1$/))) return m[2].split('.').filter(Boolean);
  if ((m = expr.match(/^:(\w+)$/))) return [m[1]];
  if ((m = expr.match(/^%[iw]\[([\w.\s]+)\]$/))) return m[1].trim().split(/[\s.]+/).filter(Boolean);
  if ((m = expr.match(/^\[(.*)\]$/))) {
    const items = m[1].split(',').map((x) => x.trim().match(/^(?::|(['"]))(\w+)\1$/));
    return items.every(Boolean) ? items.map((x) => x[2]) : null;
  }
  if (depth === 0 && /^[A-Z]\w*$/.test(expr)) {
    const def = text.match(new RegExp('^\\s*' + expr + '\\s*=\\s*(.+?)\\s*(?:\\.freeze)?\\s*$', 'm'));
    return def ? parseScope(def[1], text, 1) : null;
  }
  return null;
}

function topLevel(args) {
  let out = '';
  let depth = 0;
  let quote = null;
  for (let i = 0; i < args.length; i++) {
    const c = args[i];
    if (quote) {
      if (c === '\\') { out += depth ? '  ' : c + (args[i + 1] || ''); i++; continue; }
      if (c === quote) quote = null;
      out += depth ? ' ' : c;
      continue;
    }
    if (c === "'" || c === '"') { quote = c; out += depth ? ' ' : c; continue; }
    if (c === '(' || c === '{') depth++;
    out += depth ? ' ' : c;
    if ((c === ')' || c === '}') && depth > 0) depth--;
  }
  return out;
}

function findCalls(document) {
  const text = document.getText();
  const cached = callCache.get(document.uri.toString());
  if (cached && cached.version === document.version && cached.loaded === loaded && cached.text === text) return cached.calls;
  const calls = parseCalls(document);
  callCache.set(document.uri.toString(), { version: document.version, loaded, text, calls });
  return calls;
}

function parseCalls(document) {
  const text = document.getText();
  const calls = [];
  const rel = vscode.workspace.asRelativePath(document.uri, false);
  const bareAllowed = !/^\s*def\s+(?:self\.)?(?:t|translate)\b/m.test(text) && (document.languageId !== 'ruby' || /^app\/(views|controllers|helpers|mailers)\//.test(rel));
  for (const m of text.matchAll(CALL)) {
    if (!bareAllowed && !/^I18n/.test(m[0])) continue;
    const rawKey = m[2] || m[4];
    const start = document.positionAt(m.index);
    const keyStart = m.index + m[0].length - (m[2] ? m[2].length : m[4].length + 1);
    let end = m.index + m[0].length;
    if (m[1].includes('(')) {
      const close = callEnd(text, m.index + m[0].indexOf('('));
      if (close > 0) end = close;
    }
    const args = topLevel(text.slice(m.index + m[0].length, end));
    const scopeArg = args.match(/(?:\bscope:|:scope\s*=>)\s*(%[iw]\[[^\]]*\]|\[[^\]]*\]|['"][^'"]*['"]|:\w+|[A-Za-z_][\w:]*)/);
    let key;
    if (scopeArg) {
      const scope = parseScope(scopeArg[1], text);
      key = scope ? [...scope, rawKey.replace(/^\./, '')].join('.') : null;
    } else {
      key = resolveKey(document, start.line, rawKey);
    }
    const hasDefault = /(?:\bdefault:|:default\s*=>)/.test(args);
    if (key && !scopeArg && rawKey.startsWith('.') && /^app\/(controllers|mailers)\//.test(rel)) {
      const base = key.slice(0, key.length - rawKey.length);
      const fallback = base.includes('.') ? base.slice(0, base.lastIndexOf('.')) + rawKey : null;
      if (fallback && !values.has(LOCALE + '.' + key) && values.has(LOCALE + '.' + fallback)) key = fallback;
    }
    calls.push({
      hasDefault,
      range: new vscode.Range(start, document.positionAt(end)),
      keyRange: new vscode.Range(document.positionAt(keyStart), document.positionAt(keyStart + rawKey.length)),
      literalRange: new vscode.Range(document.positionAt(keyStart - 1), document.positionAt(keyStart + rawKey.length + (m[2] ? 0 : 1))),
      rawKey,
      key,
      full: key ? LOCALE + '.' + key : null,
    });
  }
  return calls;
}

function lookup(full) {
  return full ? values.get(full) : undefined;
}

function display(value) {
  if (value && typeof value === 'object') value = value.other !== undefined ? value.other : Object.values(value)[0];
  if (Array.isArray(value)) value = value.join(', ');
  let text = String(value === null || value === undefined ? '' : value).replace(/\s*\n\s*/g, ' ');
  if (text.length > 80) text = text.slice(0, 79) + '…';
  return '"' + text + '"';
}

function render(editor) {
  if (!LANGS.includes(editor.document.languageId)) return;
  const calls = findCalls(editor.document);
  const hide = [];
  const fold = [];
  for (const call of calls) {
    const found = lookup(call.full);
    if (!found) continue;
    const touched = editor.selections.some((s) => s.start.isBeforeOrEqual(call.range.end) && s.end.isAfterOrEqual(call.range.start));
    if (touched) continue;
    const range = call.range.isSingleLine ? call.range : call.literalRange;
    hide.push(range);
    fold.push({
      range,
      renderOptions: { before: { contentText: display(found.value), color: '#878e9b', backgroundColor: '#313741', textDecoration: 'none; border-radius: 3px; padding: 0 2px;' }, light: { before: { color: '#6c707e', backgroundColor: '#ebecf0' } } },
    });
  }
  editor.setDecorations(hideType, hide);
  editor.setDecorations(foldType, fold);
}

function diagnose(document) {
  if (!LANGS.includes(document.languageId) || !loaded) return;
  const list = [];
  for (const call of findCalls(document)) {
    if (!call.full || call.hasDefault || lookup(call.full) || prefixes.has(call.full)) continue;
    const d = new vscode.Diagnostic(call.keyRange, `Missing translation: ${call.full}`, vscode.DiagnosticSeverity.Warning);
    d.source = 'i18n';
    d.code = 'missing-translation';
    list.push(d);
  }
  diagnostics.set(document.uri, list);
}

function refreshAll() {
  for (const editor of vscode.window.visibleTextEditors) render(editor);
  for (const document of vscode.workspace.textDocuments) diagnose(document);
}

function callAt(document, position) {
  return findCalls(document).find((c) => c.range.contains(position));
}

function yamlKey(key) {
  return /^[A-Za-z_][\w-]*$/.test(key) && !RESERVED.test(key) ? key : JSON.stringify(key);
}

function yamlScalar(value) {
  const plain = /^[A-Za-z][^:#'"\n\[\]{}&*!|>%@`\\]*$/.test(value) && !/\s$/.test(value) && !RESERVED.test(value);
  return plain ? value : JSON.stringify(value);
}

function targetFile(parts) {
  let best = null;
  let bestDepth = -1;
  const preferred = path.join(root, 'config/locales', LOCALE + '.yml');
  for (const file of projectFiles) {
    if (!path.basename(file).endsWith(LOCALE + '.yml')) continue;
    let depth = 0;
    for (let i = 1; i <= parts.length; i++) {
      if (fileKeys.get(file)?.has(parts.slice(0, i).join('.'))) depth = i;
      else break;
    }
    if (depth > bestDepth || (depth === bestDepth && file === preferred)) {
      best = file;
      bestDepth = depth;
    }
  }
  return best || preferred;
}

function planInsert(text, parts, value) {
  const lines = text.split(/\r?\n/);
  const entries = yamlEntries(text);
  const byPath = new Map(entries.map((e) => [e.path.join('.'), e]));
  let depth = 0;
  for (let i = 1; i <= parts.length; i++) {
    if (byPath.has(parts.slice(0, i).join('.'))) depth = i;
    else break;
  }
  if (depth === parts.length) throw new Error(`${parts.join('.')} already exists`);
  const parent = depth ? byPath.get(parts.slice(0, depth).join('.')) : null;
  if (parent && parent.hasValue) throw new Error(`${parts.slice(0, depth).join('.')} is a string, it can't hold nested keys`);
  const children = entries.filter((e) => e.path.length === depth + 1 && parts.slice(0, depth).every((p, i) => e.path[i] === p));
  const childIndent = children.length ? children[0].indent : parent ? parent.indent + 2 : 0;
  const next = children.find((e) => e.key > parts[depth]);
  let line;
  if (next) line = next.line;
  else {
    const start = parent ? parent.line : -1;
    const limit = parent ? parent.indent : -1;
    line = start + 1;
    for (let i = start + 1; i < lines.length; i++) {
      if (/^\s*(#|$)/.test(lines[i])) continue;
      if (lines[i].search(/\S/) <= limit) break;
      line = i + 1;
    }
  }
  const out = [];
  for (let i = depth; i < parts.length; i++) {
    const pad = ' '.repeat(childIndent + 2 * (i - depth));
    out.push(pad + yamlKey(parts[i]) + ':' + (i === parts.length - 1 ? ' ' + yamlScalar(value) : ''));
  }
  return { line, lines: out };
}

async function writeTranslation(full, value) {
  const parts = full.split('.');
  const file = targetFile(parts);
  const document = await vscode.workspace.openTextDocument(file);
  const plan = planInsert(document.getText(), parts, value);
  const edit = new vscode.WorkspaceEdit();
  if (plan.line >= document.lineCount) {
    const last = document.lineAt(document.lineCount - 1);
    edit.insert(document.uri, last.range.end, (last.text === '' ? '' : '\n') + plan.lines.join('\n') + '\n');
  } else {
    edit.insert(document.uri, new vscode.Position(plan.line, 0), plan.lines.join('\n') + '\n');
  }
  await vscode.workspace.applyEdit(edit);
  await document.save();
  return { file, line: plan.line };
}

async function updateTranslation(full, value) {
  const pos = positions.get(full);
  if (!pos) throw new Error(`${full} is not defined in the project's locale files`);
  const document = await vscode.workspace.openTextDocument(pos.file);
  const text = document.lineAt(pos.line).text;
  const m = text.match(/^(\s*(?:(['"]).+?\2|[^\s#'"][^:]*?)\s*:)(.*)$/);
  if (!m || /^\s*[|>]/.test(m[3])) {
    await vscode.window.showTextDocument(document, { selection: new vscode.Range(pos.line, 0, pos.line, 0) });
    return;
  }
  const edit = new vscode.WorkspaceEdit();
  edit.replace(document.uri, new vscode.Range(pos.line, m[1].length, pos.line, text.length), ' ' + yamlScalar(value));
  await vscode.workspace.applyEdit(edit);
  await document.save();
}

function snake(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'text';
}

function stringAt(document, position) {
  const text = document.lineAt(position.line).text;
  for (const m of text.matchAll(/(['"])((?:\\.|(?!\1).)*)\1/g)) {
    if (m.index <= position.character && position.character <= m.index + m[0].length) {
      return new vscode.Range(position.line, m.index, position.line, m.index + m[0].length);
    }
  }
  return null;
}

function insideErbTag(document, position) {
  const before = document.getText(new vscode.Range(new vscode.Position(0, 0), position));
  return before.lastIndexOf('<%') > before.lastIndexOf('%>');
}

function replacementFor(document, range, quoted, call) {
  const lang = document.languageId;
  if (quoted) return call;
  if (lang === 'erb' || lang === 'js-erb') return insideErbTag(document, range.start) ? call : `<%= ${call} %>`;
  if (lang === 'haml' || lang === 'slim') {
    const line = document.lineAt(range.start.line).text;
    const before = line.slice(0, range.start.character);
    const after = line.slice(range.end.character);
    if (after.trim() === '') {
      if (before.trim() === '' || /^\s*\|\s*$/.test(before)) return { replaceFrom: before.search(/\S|$/), text: `= ${call}` };
      const tagLine = lang === 'haml'
        ? /^\s*(?:%[-\w:]+|[.#][-\w]+)(?:[.#][-\w]+)*(?:\{.*\}|\(.*\))?\s+$/
        : /^\s*(?:[a-z][\w:-]*|[.#][-\w]+)(?:[.#][-\w]+)*(?:\s+[\w:-]+=(?:'[^']*'|"[^"]*"|\S+))*\s+$/;
      if (tagLine.test(before)) return { replaceFrom: lang === 'haml' ? before.trimEnd().length : before.length, text: lang === 'haml' ? `= ${call}` : `= ${call}` };
    }
    return `#{${call}}`;
  }
  return call;
}

async function extract(editor) {
  const document = editor.document;
  let range = editor.selection.isEmpty ? stringAt(document, editor.selection.active) : editor.selection;
  if (!range || range.isEmpty) {
    vscode.window.showInformationMessage('Select the text to translate, or put the cursor on a string or on a t(...) call.');
    return;
  }
  const selected = document.getText(range);
  const quoted = /^(['"])[\s\S]*\1$/.test(selected);
  const value = quoted ? selected.slice(1, -1) : selected.trim();
  const scope = lazyScope(document, range.start.line);
  const key = await vscode.window.showInputBox({
    title: 'Create I18n translation',
    prompt: scope ? `Key (a leading dot means ${scope}.…)` : 'Full key, without the locale',
    value: scope ? '.' + snake(value) : snake(value),
    validateInput: (k) => (/^\.?[\w-]+(\.[\w-]+)*$/.test(k) ? null : 'Use letters, digits, _ and dots'),
  });
  if (!key) return;
  const full = LOCALE + '.' + resolveKey(document, range.start.line, key);
  const existing = lookup(full);
  let translation = value;
  if (existing) {
    const choice = await vscode.window.showQuickPick(['Use the existing translation', 'Cancel'], { title: `${full} already exists: ${display(existing.value)}` });
    if (choice !== 'Use the existing translation') return;
  } else {
    translation = await vscode.window.showInputBox({ title: `Translation for ${full}`, value });
    if (translation === undefined) return;
    await writeTranslation(full, translation);
  }
  const helper = document.languageId === 'ruby' && !/^app\/(controllers|views|helpers|mailers)\//.test(vscode.workspace.asRelativePath(document.uri, false)) ? 'I18n.t' : 't';
  const call = `${helper}('${key}')`;
  const replacement = replacementFor(document, range, quoted, call);
  await editor.edit((b) => {
    if (typeof replacement === 'string') b.replace(range, replacement);
    else b.replace(new vscode.Range(range.start.line, replacement.replaceFrom, range.end.line, range.end.character), replacement.text);
  });
  await load(extensionContext);
}

async function createOrEdit(editor, args) {
  const document = editor.document;
  const position = args && args.position ? new vscode.Position(args.position.line, args.position.character) : editor.selection.active;
  const call = editor.selection.isEmpty || (args && args.position) ? callAt(document, position) : null;
  if (!call) return extract(editor);
  if (!call.full) {
    vscode.window.showWarningMessage(`Can't resolve the relative key ${call.rawKey} in this file.`);
    return;
  }
  const existing = lookup(call.full);
  if (existing) return edit(editor, call);
  const value = await vscode.window.showInputBox({ title: `Translation for ${call.full}`, value: call.key.split('.').pop().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) });
  if (value === undefined) return;
  try {
    await writeTranslation(call.full, value);
    await load(extensionContext);
  } catch (e) {
    vscode.window.showErrorMessage(e.message);
  }
}

async function edit(editor, call) {
  call = call || callAt(editor.document, editor.selection.active);
  if (!call || !lookup(call.full)) {
    vscode.window.showInformationMessage('Put the cursor on a t(...) call with an existing translation.');
    return;
  }
  const existing = lookup(call.full);
  if (typeof existing.value !== 'string') {
    await openTranslation(call.full);
    return;
  }
  const value = await vscode.window.showInputBox({ title: `Edit ${call.full}`, value: existing.value });
  if (value === undefined || value === existing.value) return;
  try {
    await updateTranslation(call.full, value);
    await load(extensionContext);
  } catch (e) {
    vscode.window.showErrorMessage(e.message);
  }
}

async function openTranslation(full) {
  const found = lookup(full);
  const pos = positions.get(full);
  const file = pos ? pos.file : found && found.file;
  if (!file) return;
  const line = pos ? pos.line : 0;
  await vscode.window.showTextDocument(vscode.Uri.file(file), { selection: new vscode.Range(line, 0, line, 0) });
}

let extensionContext = null;

function activate(context) {
  extensionContext = context;
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  if (!folder || !fs.existsSync(path.join(folder.uri.fsPath, 'config/locales'))) return;
  root = folder.uri.fsPath;
  // The commands exist only here, so only here the menus offer them.
  vscode.commands.executeCommand('setContext', 'ideKit.i18n', true);
  const selector = LANGS.map((language) => ({ language, scheme: 'file' }));
  let timer = null;
  const reload = () => {
    clearTimeout(timer);
    timer = setTimeout(() => load(context), 500);
  };
  const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, 'config/locales/**/*.yml'));
  const renderTimers = new Map();
  const scheduleDiagnose = (document) => {
    const key = document.uri.toString();
    clearTimeout(renderTimers.get(key));
    renderTimers.set(key, setTimeout(() => diagnose(document), 300));
  };
  context.subscriptions.push(
    diagnostics,
    hideType,
    foldType,
    watcher,
    watcher.onDidChange(reload),
    watcher.onDidCreate(reload),
    watcher.onDidDelete(reload),
    vscode.window.onDidChangeVisibleTextEditors(() => vscode.window.visibleTextEditors.forEach(render)),
    vscode.window.onDidChangeTextEditorSelection((e) => render(e.textEditor)),
    vscode.workspace.onDidChangeTextDocument((e) => {
      vscode.window.visibleTextEditors.filter((ed) => ed.document === e.document).forEach(render);
      scheduleDiagnose(e.document);
    }),
    vscode.workspace.onDidOpenTextDocument(diagnose),
    vscode.workspace.onDidCloseTextDocument((d) => { diagnostics.delete(d.uri); callCache.delete(d.uri.toString()); }),
    vscode.languages.registerHoverProvider(selector, {
      provideHover(document, position) {
        const call = callAt(document, position);
        if (!call || !call.full) return null;
        const found = lookup(call.full);
        const md = new vscode.MarkdownString(undefined, true);
        md.isTrusted = true;
        md.appendMarkdown(`**${call.full}**\n\n`);
        if (found) {
          md.appendCodeblock(typeof found.value === 'string' ? found.value : JSON.stringify(found.value, null, 2), 'text');
          const pos = positions.get(call.full);
          const target = vscode.Uri.file(found.file).with({ fragment: `L${(pos ? pos.line : 0) + 1}` });
          md.appendMarkdown(`[${path.basename(found.file)}${pos ? ':' + (pos.line + 1) : ''}](${target})`);
        } else {
          const args = encodeURIComponent(JSON.stringify([{ position: { line: position.line, character: position.character } }]));
          md.appendMarkdown(`Missing translation. [Create…](command:ideKit.i18n.create?${args})`);
        }
        return new vscode.Hover(md, call.range);
      },
    }),
    vscode.languages.registerDefinitionProvider(selector, {
      provideDefinition(document, position) {
        const call = callAt(document, position);
        if (!call || !call.full) return null;
        const pos = positions.get(call.full);
        const found = lookup(call.full);
        if (pos) return new vscode.Location(vscode.Uri.file(pos.file), new vscode.Position(pos.line, 0));
        if (found) return new vscode.Location(vscode.Uri.file(found.file), new vscode.Position(0, 0));
        return null;
      },
    }),
    vscode.languages.registerCodeActionsProvider(selector, {
      provideCodeActions(document, range, ctx) {
        const actions = [];
        for (const d of ctx.diagnostics.filter((x) => x.code === 'missing-translation')) {
          const a = new vscode.CodeAction('Create I18n translation', vscode.CodeActionKind.QuickFix);
          a.diagnostics = [d];
          a.isPreferred = true;
          a.command = { command: 'ideKit.i18n.create', title: 'Create I18n translation', arguments: [{ position: { line: d.range.start.line, character: d.range.start.character } }] };
          actions.push(a);
        }
        const call = callAt(document, range.start);
        if (call && lookup(call.full)) {
          const a = new vscode.CodeAction('Edit I18n translation', vscode.CodeActionKind.RefactorRewrite);
          a.command = { command: 'ideKit.i18n.edit', title: 'Edit I18n translation' };
          actions.push(a);
        } else if (!call && (!range.isEmpty || stringAt(document, range.start))) {
          const a = new vscode.CodeAction('Extract to I18n translation', vscode.CodeActionKind.RefactorExtract);
          a.command = { command: 'ideKit.i18n.create', title: 'Extract to I18n translation' };
          actions.push(a);
        }
        return actions;
      },
    }, { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix, vscode.CodeActionKind.RefactorRewrite, vscode.CodeActionKind.RefactorExtract] }),
    vscode.commands.registerCommand('ideKit.i18n.create', (args) => {
      const editor = vscode.window.activeTextEditor;
      if (editor) return createOrEdit(editor, args).catch((e) => vscode.window.showErrorMessage(e.message));
    }),
    vscode.commands.registerCommand('ideKit.i18n.edit', () => {
      const editor = vscode.window.activeTextEditor;
      if (editor) return edit(editor).catch((e) => vscode.window.showErrorMessage(e.message));
    }),
    vscode.commands.registerCommand('ideKit.i18n.reload', () => load(context)),
    ...require('./keyusages').register(root, folder, { yamlEntries, parseCalls, resolveKey }),
  );
  load(context);
}

function setStore(json) {
  values = new Map();
  prefixes = new Set();
  const add = (file, tree) => {
    const flat = new Map();
    flatten(tree, '', flat);
    for (const [k, v] of flat) {
      if (k.endsWith('\u0000')) prefixes.add(k.slice(0, -1));
      else values.set(k, { value: v, file });
    }
  };
  for (const [file, tree] of Object.entries(json.gems)) if (!SKIP_GEM_FILES.test(file)) add(file, tree);
  for (const [file, tree] of Object.entries(json.project)) add(file, tree);
  loaded = true;
}

function status(call) {
  if (!call.full) return 'unresolved';
  if (lookup(call.full)) return 'found';
  if (call.hasDefault || prefixes.has(call.full)) return 'skipped';
  return 'missing';
}

module.exports = { activate, yamlEntries, yamlScalar, planInsert, _test: { setStore, findCalls, parseCalls, resolveKey, status, targetFile, setFiles: (r, files) => { root = r; projectFiles = files; fileKeys = new Map(files.map((f) => [f, new Set(yamlEntries(fs.readFileSync(f, 'utf8')).map((e) => e.path.join('.')))])); } } };
