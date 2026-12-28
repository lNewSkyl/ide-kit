const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const previewTabs = require('./previewtabs');

const WORD = /[A-Za-z_][A-Za-z0-9_]*[?!]?/;
const GLOBS = ['*.rb', '*.rake', '*.slim', '*.haml', '*.erb', '*.jbuilder', '*.builder', '*.ru'];
const EXCLUDE = ['!db/**', '!tmp/**', '!log/**', '!node_modules/**', '!public/**', '!coverage/**', '!vendor/**', '!.git/**', '!.ruby-lsp/**', '!storage/**'];
const LIMIT = 2000;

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

function rg(root, pattern, paths = ['.']) {
  const args = ['--json', '-P', '--no-config', '--max-columns', '400', '--max-count', '200'];
  for (const g of [...GLOBS, ...EXCLUDE]) args.push('-g', g);
  args.push('-e', pattern, '--', ...paths);
  return new Promise((resolve) => {
    cp.execFile(rgPath(), args, { cwd: root, maxBuffer: 256 * 1024 * 1024 }, (err, stdout) => {
      const out = [];
      for (const line of (stdout || '').split('\n')) {
        if (!line.startsWith('{"type":"match"')) continue;
        const m = JSON.parse(line).data;
        const text = m.lines.text || '';
        for (const sub of m.submatches) {
          const before = Buffer.from(text).subarray(0, sub.start).toString();
          out.push({ file: path.join(root, m.path.text), line: m.line_number - 1, col: before.length, text: text.replace(/\r?\n$/, ''), before });
        }
      }
      resolve(out);
    });
  });
}

function namespaceAt(doc, line) {
  const chain = [];
  // Only what encloses the line: a class that ended above it has the same indent.
  const own = doc.lineAt(line).text;
  let indent = /^\s*(?:class|module)\s/.test(own) ? Infinity : /^\s*/.exec(own)[0].length;
  for (let i = line; i >= 0; i -= 1) {
    const m = /^(\s*)(?:class|module)\s+([A-Z][\w:]*)/.exec(doc.lineAt(i).text);
    if (m && m[1].length < indent) {
      indent = m[1].length;
      chain.unshift(...m[2].split('::'));
      if (indent === 0) break;
    }
  }
  return chain;
}

function symbolAt(doc, pos) {
  const range = doc.getWordRangeAtPosition(pos, WORD);
  if (!range) return null;
  const name = doc.getText(range);
  const text = doc.lineAt(pos.line).text;
  const before = text.slice(0, range.start.character);
  if (/^[A-Z]/.test(name)) {
    const decl = /^\s*(?:class|module)\s+([A-Z][\w:]*)$/.exec(before + name);
    const assigned = /^\s*$/.test(before) && /^\s*=(?![=~>])/.test(text.slice(range.end.character));
    if (assigned) return { kind: 'const', name, chain: [...namespaceAt(doc, pos.line), name], range, decl: true, file: doc.uri.fsPath };
    let chain;
    if (decl) {
      chain = namespaceAt(doc, pos.line);
    } else {
      const q = /((?:[A-Z]\w*::)*)$/.exec(before)[1];
      chain = [...q.split('::').filter(Boolean), name];
    }
    return { kind: 'const', name, chain, range, decl: !!decl };
  }
  const def = /^\s*(?:\w+\s+)?def\s+(self\.)?$/.exec(before);
  const dsl = /^\s*(scope|alias_method|alias_attribute|define_method|enum)\s*\(?\s*:$/.exec(before) || /^\s*(attr_reader|attr_writer|attr_accessor|delegate|store_accessor|attribute)\s*\(?\s*(?::\w+[?!]?\s*,\s*)*:$/.exec(before);
  const decl = !!def || !!dsl;
  const sym = { kind: 'method', name, range, decl };
  if (decl) {
    const chain = namespaceAt(doc, pos.line);
    sym.owner = chain[chain.length - 1];
    sym.file = doc.uri.fsPath;
    sym.classLevel = !!(def && def[1]) || !!(dsl && dsl[1] === 'scope');
  }
  return sym;
}

function constOk(hit, sym) {
  if (/^\s*(?:class|module)\s+$/.test(hit.before.replace(/(?:[A-Z]\w*::)*$/, ''))) return false;
  const q = /((?:[A-Z]\w*::)*)$/.exec(hit.before)[1].split('::').filter(Boolean);
  // The short form of a constant that is assigned in a class works only inside it.
  if (!q.length) return !sym.file || hit.file === sym.file;
  const want = [...q, sym.name];
  const chain = sym.chain;
  if (want.length > chain.length) return false;
  return want.every((p, i) => chain[chain.length - want.length + i] === p);
}

function methodOk(hit) {
  return !/(?:^|[^\w])def\s+(?:self\.)?$/.test(hit.before) && !/^\s*#/.test(hit.text);
}

async function methodScope(root, file, doc) {
  const rel = path.relative(root, file).split(path.sep).join('/');
  const m = /^app\/controllers\/(.+)_controller\.rb$/.exec(rel);
  if (!m || /^(application|concerns\/)/.test(m[1]) || !doc) return ['.'];
  const chain = namespaceAt(doc, 0);
  const klass = chain[chain.length - 1];
  const scope = [rel, `app/views/${m[1]}`, `spec/controllers/${m[1]}_controller_spec.rb`, `spec/requests/${m[1]}`, `spec/requests/${m[1]}_spec.rb`, `test/controllers/${m[1]}_controller_test.rb`, `test/integration/${m[1]}`, `test/integration/${m[1]}_test.rb`];
  if (klass) {
    const subs = await rg(root, `<\\s*(?:\\w+::)*${escape(klass)}\\b`, ['app/controllers']);
    for (const h of subs) {
      const r = path.relative(root, h.file).split(path.sep).join('/');
      scope.push(r);
      const s = /^app\/controllers\/(.+)_controller\.rb$/.exec(r);
      if (s) scope.push(`app/views/${s[1]}`, `spec/controllers/${s[1]}_controller_spec.rb`, `test/controllers/${s[1]}_controller_test.rb`);
    }
  }
  return [...new Set(scope)].filter((p) => fs.existsSync(path.join(root, p)));
}

async function find(root, sym, file, doc) {
  const n = escape(sym.name);
  const pattern = sym.kind === 'const' ? `(?<![\\w])${n}(?![\\w])` : `(?<![\\w@$])${n}(?![\\w?!])`;
  const paths = sym.kind === 'method' && file ? await methodScope(root, file, doc) : ['.'];
  const hits = (await rg(root, pattern, paths)).filter((h) => (sym.kind === 'const' ? constOk(h, sym) : methodOk(h)));
  if (sym.kind !== 'method' || !sym.owner) return hits;
  const files = [...new Set(hits.map((h) => h.file))];
  const mentions = sym.classLevel && files.length ? new Set((await rgFiles(root, `\\b${escape(sym.owner)}\\b`, files)).map((f) => path.resolve(root, f))) : new Set();
  const own = new Set(hits.filter((h) => h.file !== sym.file && DECL.test(h.before)).map((h) => h.file));
  return hits.filter((h) => ownerOk(h, sym, mentions, own));
}

const DECL = /^\s*(?:(?:\w+\s+)?def\s+(?:self\.)?|(?:scope|alias_method|alias_attribute|define_method|attr_reader|attr_writer|attr_accessor|delegate|store_accessor|attribute)\s*\(?\s*(?::\w+[?!]?\s*,\s*)*:)$/;
const described = new Map();

function describedClass(file) {
  if (!described.has(file)) {
    let name = null;
    try {
      const m = /^\s*(?:RSpec\.)?describe\s+((?:[A-Z]\w*::)*[A-Z]\w*)/m.exec(fs.readFileSync(file, 'utf8').slice(0, 4000));
      if (m) name = m[1].split('::').pop();
    } catch {}
    described.set(file, name);
  }
  return described.get(file);
}

function ownerOk(hit, sym, mentions, own) {
  if (hit.file === sym.file) return true;
  const before = hit.before;
  if (DECL.test(before)) return false;
  const recv = /([A-Z]\w*(?:::[A-Z]\w*)*|described_class)\s*&?\.\s*$/.exec(before) || /\b(?:allow|expect)\(\s*([A-Z]\w*(?:::[A-Z]\w*)*|described_class)\s*\)[^()]*\(\s*:$/.exec(before);
  if (recv) {
    const name = recv[1] === 'described_class' ? describedClass(hit.file) : recv[1].split('::').pop();
    return !name || name === sym.owner;
  }
  if (own.has(hit.file)) return false;
  if (/^\s*describe\s+['"][.#]/.test(before)) {
    const d = describedClass(hit.file);
    if (d) return d === sym.owner;
  }
  if (!sym.classLevel) return true;
  return mentions.has(hit.file);
}

function rgFiles(root, pattern, files) {
  return new Promise((resolve) => {
    const bin = rgPath();
    if (!bin) return resolve(files);
    cp.execFile(bin, ['-l', '-P', '--no-config', '-e', pattern, '--', ...files], { cwd: root, maxBuffer: 16 * 1024 * 1024 }, (err, out) => {
      resolve((out || '').split('\n').filter(Boolean));
    });
  });
}

function isTest(file) {
  return /(^|\/)(spec|test)\//.test(file);
}

async function open(hit, len) {
  const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(hit.file));
  const ed = await vscode.window.showTextDocument(doc, { preview: false });
  const a = new vscode.Position(hit.line, hit.col);
  ed.selection = new vscode.Selection(a, a.translate(0, len));
  ed.revealRange(new vscode.Range(a, a), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
}

const TEST_MARK = '\u200b';
const highlight = vscode.window.createTextEditorDecorationType({
  backgroundColor: new vscode.ThemeColor('editor.findMatchHighlightBackground'),
  borderColor: new vscode.ThemeColor('editor.findMatchBorder'),
  borderStyle: 'solid',
  borderWidth: '1px',
});

function header(doc, sym, rel) {
  if (sym.kind === 'const') {
    const kind = sym.file ? 'Constant' : sym.decl ? (/^\s*module\b/.test(doc.lineAt(sym.range.start.line).text) ? 'Module' : 'Class') : 'Class';
    return `${kind} ${sym.chain.join('::')}`;
  }
  if (!sym.decl) return `Method ${sym.name}`;
  const owner = namespaceAt(doc, sym.range.start.line).join('::');
  return `Method ${sym.name} (${owner ? owner + ' in ' : ''}${rel(doc.uri.fsPath)})`;
}

function usageItems(hits, root, len) {
  const rel = (f) => path.relative(root, f);
  const width = String(Math.max(...hits.map((h) => h.line + 1))).length;
  return hits.map((h) => {
    const code = h.text.replace(/^\s+/, '');
    const shift = h.text.length - code.length;
    const num = String(h.line + 1).padEnd(width + 3, ' ');
    const start = num.length + Math.max(0, h.col - shift);
    const text = num + (code.length > 200 ? code.slice(0, 200) + '…' : code);
    return {
      label: path.basename(h.file),
      description: text + (isTest(h.file) ? TEST_MARK : ''),
      iconPath: vscode.ThemeIcon.File,
      resourceUri: vscode.Uri.file(h.file),
      highlights: { description: [[start, Math.min(text.length, start + (h.len ?? len))]] },
      hit: h,
    };
  });
}

function pick(title, items, len, onCancel) {
  const origin = vscode.window.activeTextEditor;
  const back = origin ? { uri: origin.document.uri, sel: origin.selection } : null;
  const qp = vscode.window.createQuickPick();
  qp.title = title;
  qp.placeholder = 'Filter by text or file name';
  qp.matchOnDescription = true;
  qp.sortByLabel = false;
  qp.items = items;
  let accepted = false;
  let previewed = false;
  let activeAt = 0;
  const shownAt = Date.now();
  qp.onDidChangeActive(async (sel) => {
    activeAt = Date.now();
    const item = sel[0];
    if (!item || !item.hit || Date.now() - shownAt < 200) return;
    previewed = true;
    const a = new vscode.Position(item.hit.line, item.hit.col);
    try {
      const uri = vscode.Uri.file(item.hit.file);
      const start = new vscode.Position(item.hit.line, 0);
      const ed = await previewTabs.show(uri, () => vscode.window.showTextDocument(uri, { preview: true, preserveFocus: true, selection: new vscode.Selection(start, start) }));
      if (ed) {
        ed.setDecorations(highlight, len ? [new vscode.Range(a, a.translate(0, len))] : []);
        ed.revealRange(new vscode.Range(a, a), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
      }
    } catch {}
  });
  qp.onDidAccept(async () => {
    const item = qp.activeItems[0];
    if (!item || !item.hit) return;
    if (Date.now() - activeAt < 50 && Date.now() - shownAt > 200) {
      // The first click only previews. The editor reports the next click on the same row only when the row is not selected.
      qp.selectedItems = [];
      return;
    }
    accepted = vscode.Uri.file(item.hit.file);
    qp.hide();
    await open(item.hit, len);
  });
  let hidden = false;
  qp.onDidHide(async () => {
    if (hidden) return;
    hidden = true;
    qp.dispose();
    for (const e of vscode.window.visibleTextEditors) e.setDecorations(highlight, []);
    const how = await previewTabs.end(accepted || null);
    if (accepted || how === 'stay') return;
    if (onCancel) return onCancel();
    if (previewed && back && how === 'none') {
      const ed = await vscode.window.showTextDocument(back.uri, { preview: false, selection: back.sel });
      ed.revealRange(back.sel, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    }
  });
  qp.show();
}

async function showUsages(ready) {
  const ed = vscode.window.activeTextEditor;
  if (!ed) return;
  const folder = vscode.workspace.getWorkspaceFolder(ed.document.uri);
  if (!folder) return;
  const root = folder.uri.fsPath;
  const sym = symbolAt(ed.document, ed.selection.active);
  if (!sym) return;
  const here = (h) => h.file === ed.document.uri.fsPath && h.line === sym.range.start.line && h.col === sym.range.start.character;
  const hits = (await find(root, sym, ed.document.uri.fsPath, ed.document)).filter((h) => !here(h));
  if (ready && typeof ready.then === 'function') await ready;
  if (hits.length === 1) {
    await open(hits[0], sym.name.length);
    return;
  }
  if (!hits.length) {
    vscode.window.setStatusBarMessage(`No usages of ${sym.name} found`, 4000);
    return;
  }
  hits.sort((a, b) => isTest(a.file) - isTest(b.file) || a.file.localeCompare(b.file) || a.line - b.line);
  const rel = (f) => path.relative(root, f);
  pick(`${header(ed.document, sym, rel)}   ${hits.length} usage${hits.length === 1 ? '' : 's'}`, usageItems(hits.slice(0, LIMIT), root, sym.name.length), sym.name.length);
}

function lineOf(file, line, cache) {
  if (!cache.has(file)) {
    let lines = [];
    try { lines = fs.readFileSync(file, 'utf8').split('\n'); } catch {}
    cache.set(file, lines);
  }
  return cache.get(file)[line] || '';
}

function chainRoot(before) {
  let i = before.length;
  const skipWs = () => { while (i > 0 && /\s/.test(before[i - 1])) i--; };
  let root = null;
  for (;;) {
    skipWs();
    if (before[i - 1] !== '.') return root;
    i--;
    if (before[i - 1] === '&') i--;
    skipWs();
    if (before[i - 1] === ')') {
      let depth = 0;
      while (i > 0) {
        const ch = before[--i];
        if (ch === ')') depth++;
        else if (ch === '(' && --depth === 0) break;
      }
      if (depth) return root;
    }
    const m = /(@{0,2}[A-Za-z_][\w:]*[?!]?)$/.exec(before.slice(0, i));
    if (!m) return root;
    root = m[1];
    i -= m[1].length;
  }
}

function snake(w) {
  return w.replace(/::/g, '/').replace(/([a-z\d])([A-Z])/g, '$1_$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2').toLowerCase();
}

function receiverModel(doc, range) {
  const before = doc.lineAt(range.start.line).text.slice(0, range.start.character);
  const root = chainRoot(before);
  if (!root) {
    const rel = doc.uri.fsPath.split(path.sep).join('/');
    const m = /\/app\/models\/(.+)\.rb$/.exec(rel);
    return m && !m[1].startsWith('concerns/') ? m[1] : null;
  }
  if (/^[A-Z]/.test(root)) return snake(root);
  const name = root.replace(/^@+/, '').replace(/^current_/, '').replace(/[?!]$/, '');
  return require('./navigate').singular(name);
}

function preferred(root, hits, model) {
  if (!model) return [];
  const file = path.join(root, 'app/models', `${model}.rb`);
  let src = '';
  try { src = fs.readFileSync(file, 'utf8'); } catch { return []; }
  const mods = new Set([...src.matchAll(/^\s*(?:include|extend|prepend)\s+([\w:]+)/gm)].map((m) => m[1].split('::').pop()));
  const camel = (f) => path.basename(f, '.rb').split('_').map((p) => p[0].toUpperCase() + p.slice(1)).join('');
  return hits.filter((h) => h.file === file || (mods.has(camel(h.file)) && /\/concerns\//.test(h.file)));
}

function moved(origin) {
  const cur = vscode.window.activeTextEditor;
  return !!cur && (cur.document.uri.toString() !== origin.uri || cur.selection.active.line !== origin.line);
}

function landed(ed, range, ms) {
  const at = (sel) => !!sel && (sel.active.isEqual(range.start) || (sel.start.isEqual(range.start) && sel.end.isEqual(range.end)));
  return new Promise((resolve) => {
    let finished = false;
    const subs = [];
    const done = () => {
      if (finished) return;
      finished = true;
      subs.forEach((d) => d.dispose());
      clearTimeout(timer);
      setTimeout(resolve, 60);
    };
    subs.push(
      vscode.window.onDidChangeTextEditorSelection((e) => { if (e.textEditor === ed && at(e.selections[0])) done(); }),
      vscode.window.onDidChangeActiveTextEditor((e) => { if (e !== ed) done(); }),
    );
    const timer = setTimeout(done, ms);
    Promise.resolve(vscode.commands.executeCommand('vscode.executeDefinitionProvider', ed.document.uri, range.start))
      .catch(() => null)
      .then(() => setTimeout(done, 250));
  });
}

function settle(origin) {
  if (moved(origin)) return new Promise((r) => setTimeout(r, 60));
  return new Promise((resolve) => {
    const subs = [];
    const done = () => { subs.forEach((d) => d.dispose()); clearTimeout(timer); setTimeout(resolve, 60); };
    const check = () => { if (moved(origin)) done(); };
    subs.push(vscode.window.onDidChangeActiveTextEditor(check), vscode.window.onDidChangeTextEditorSelection(check));
    const timer = setTimeout(done, 1500);
  });
}

/** A key of a locale file. Rails I18n knows where it is used; one place the editor opens by itself. */
async function keyUsages(doc, pos, root) {
  const origin = { uri: doc.uri.toString(), line: pos.line };
  const links = ((await vscode.commands.executeCommand('vscode.executeDefinitionProvider', doc.uri, pos)) || []).filter((l) => l.targetUri && l.originSelectionRange);
  if (links.length < 2) return;
  const cache = new Map();
  const hits = links.map((l) => {
    const r = l.targetSelectionRange || l.targetRange;
    return { file: l.targetUri.fsPath, line: r.start.line, col: r.start.character, len: r.end.character - r.start.character, text: lineOf(l.targetUri.fsPath, r.start.line, cache) };
  });
  // The editor shows a list of its own or goes to the first place. Only the popup is needed.
  await new Promise((r) => setTimeout(r, 250));
  await vscode.commands.executeCommand('closeReferenceSearch').then(undefined, () => {});
  const back = async () => {
    if (!moved(origin)) return;
    const ed = await vscode.window.showTextDocument(doc.uri, { preview: false, selection: new vscode.Selection(pos, pos) });
    ed.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  };
  pick(`Translation ${doc.getText(links[0].originSelectionRange)}   ${hits.length} usages`, usageItems(hits, root, 0), 0, back);
}

async function cmdClick() {
  const ed = vscode.window.activeTextEditor;
  if (!ed) return;
  const doc = ed.document;
  const pos = ed.selection.active;
  const sym = doc.languageId === 'ruby' ? symbolAt(doc, pos) : null;
  if (sym && sym.decl) return showUsages(landed(ed, sym.range, 4000));
  const folder = vscode.workspace.getWorkspaceFolder(doc.uri);
  const root = folder ? folder.uri.fsPath : path.dirname(doc.uri.fsPath);
  if (/^config\/locales\/.*\.ya?ml$/.test(path.relative(root, doc.uri.fsPath).split(path.sep).join('/'))) return keyUsages(doc, pos, root);
  const range = doc.getWordRangeAtPosition(pos, WORD);
  if (!range) return;
  const origin = { uri: doc.uri.toString(), line: pos.line };
  const rel = await require('./navigate').relationTarget(doc, pos).catch(() => null);
  if (rel && rel.length === 1) {
    await settle(origin);
    const t = rel[0];
    const cur = vscode.window.activeTextEditor;
    if (!cur || cur.document.uri.fsPath !== t.uri.fsPath || cur.selection.active.line !== t.range.line) {
      await open({ file: t.uri.fsPath, line: t.range.line, col: t.range.character }, 0);
    }
    return;
  }
  const res = (await vscode.commands.executeCommand('vscode.executeDefinitionProvider', doc.uri, pos)) || [];
  const seen = new Set();
  const cache = new Map();
  const hits = [];
  for (const l of res) {
    const uri = l.targetUri || l.uri;
    const r = l.targetSelectionRange || l.targetRange || l.range;
    if (!uri || uri.scheme !== 'file' || !r) continue;
    const key = `${uri.fsPath}:${r.start.line}`;
    if (seen.has(key)) continue;
    seen.add(key);
    hits.push({ file: uri.fsPath, line: r.start.line, col: r.start.character, text: lineOf(uri.fsPath, r.start.line, cache) });
  }
  if (hits.length < 2) return;
  await settle(origin);
  const name = doc.getText(range);
  const best = preferred(root, hits, receiverModel(doc, range));
  if (best.length === 1) {
    await open(best[0], 0);
    return;
  }
  const back = async () => {
    if (!moved(origin)) return;
    const ed = await vscode.window.showTextDocument(doc.uri, { preview: false, selection: new vscode.Selection(pos, pos) });
    ed.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  };
  const rank = new Set(best);
  hits.sort((a, b) => rank.has(b) - rank.has(a) || isTest(a.file) - isTest(b.file) || a.file.localeCompare(b.file) || a.line - b.line);
  for (const h of hits) {
    const i = h.text.indexOf(name, Math.max(0, h.col - 1));
    if (i >= 0) h.col = i;
  }
  pick(`Choose Declaration of ${name}   ${hits.length} results`, usageItems(hits, root, name.length), 0, back);
}

/** The declaration that was clicked last. */
let clicked = null;
const spot = (uri, sym) => `${uri}:${sym.range.start.line}:${sym.range.start.character}`;
function onDeclaration(uri, sym) { clicked = { key: spot(uri, sym), at: Date.now() }; }

/**
 * Cmd+click on a declaration. The editor then goes to the references and waits for every extension that knows some,
 * and Ruby LSP reads every file of the project for them. Nobody else answers for implementations in Ruby, so the
 * default settings of this extension send the click here. Asked for on their own, implementations are not usages.
 */
async function provideImplementation(doc, pos, token) {
  const sym = symbolAt(doc, pos);
  if (!sym || !sym.decl || !clicked || clicked.key !== spot(doc.uri, sym) || Date.now() - clicked.at > 30000) return null;
  const found = await provideReferences(doc, pos, {}, token);
  if (!found || found.length) return found;
  vscode.window.setStatusBarMessage(`No usages of ${sym.name} found`, 4000);
  // The editor would say that there is no implementation.
  return [new vscode.Location(doc.uri, sym.range)];
}

/** Usages for the editor's own "Go to References". */
async function provideReferences(doc, pos, { includeDeclaration } = {}, token) {
  const folder = vscode.workspace.getWorkspaceFolder(doc.uri);
  const sym = folder && symbolAt(doc, pos);
  // Any other lower case word may be a local variable: a text search would find strangers.
  if (!sym || (!sym.decl && sym.kind !== 'const')) return null;
  const hits = await find(folder.uri.fsPath, sym, doc.uri.fsPath, doc);
  if (token && token.isCancellationRequested) return null;
  const here = (h) => sym.decl && h.file === doc.uri.fsPath && h.line === sym.range.start.line && h.col === sym.range.start.character;
  const found = hits.filter((h) => !here(h)).slice(0, LIMIT)
    .map((h) => new vscode.Location(vscode.Uri.file(h.file), new vscode.Range(h.line, h.col, h.line, h.col + sym.name.length)));
  return includeDeclaration && sym.decl ? [new vscode.Location(doc.uri, sym.range), ...found] : found;
}

function activate(context) {
  context.subscriptions.push(
    vscode.languages.registerReferenceProvider({ language: 'ruby', scheme: 'file' }, { provideReferences }),
    vscode.languages.registerImplementationProvider({ language: 'ruby', scheme: 'file' }, { provideImplementation }),
    highlight,
    vscode.commands.registerCommand('ideKit.usages', showUsages),
    vscode.commands.registerCommand('ideKit.cmdClick', cmdClick),
  );
}

module.exports = { activate, onDeclaration, receiverModel, chainRoot, symbolAt, find, constOk, namespaceAt, TEST_MARK };
