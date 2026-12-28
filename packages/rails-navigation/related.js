const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

const VIEW_EXT = /\.(slim|haml|erb|jbuilder|builder|rabl)$/;
const ACTION_RE = /^(\s*)def\s+([a-z_][a-z0-9_]*[!?]?)\s*(?:$|#|;)/;
const LANGUAGES = ['ruby', 'erb', 'html.erb', 'slim', 'haml'].map((language) => ({ scheme: 'file', language }));
let viewDeco;
let ctrlDeco;
const marks = new Map();

function folder(uri) {
  const f = vscode.workspace.getWorkspaceFolder(uri);
  return f && f.uri.fsPath;
}

function rel(root, file) {
  return path.relative(root, file).split(path.sep).join('/');
}

function exists(p) {
  try { return fs.statSync(p).isFile(); } catch { return false; }
}

function listDir(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isFile()).map((d) => d.name); } catch { return []; }
}

function viewName(file) {
  return path.basename(file).split('.')[0].replace(/\+.*$/, '');
}

function controllerOf(root, r) {
  const m = /^(?:app\/)?(?:public_api\/)?(.*\/)?controllers\/(.+)_controller\.rb$/.exec(r);
  if (!m) return null;
  return { key: m[2], viewsDir: path.join(root, 'app/views', m[2]) };
}

function viewsFor(root, r, action) {
  const c = controllerOf(root, r);
  if (!c) return [];
  return listDir(c.viewsDir).filter((n) => VIEW_EXT.test(n) && (!action || viewName(n) === action)).sort(sortViews).map((n) => path.join(c.viewsDir, n));
}

function sortViews(a, b) {
  const v = (n) => (n.includes('+v2') ? 0 : 1);
  return v(a) - v(b) || a.localeCompare(b);
}

function viewOwner(root, r) {
  const m = /^app\/views\/(.+)\/([^/]+)$/.exec(r);
  if (!m) return null;
  const action = path.basename(m[2]).startsWith('_') ? null : viewName(m[2]);
  const candidates = [path.join(root, 'app/controllers', `${m[1]}_controller.rb`), path.join(root, 'app/mailers', `${m[1]}.rb`)];
  const file = candidates.find(exists);
  return file ? { file, action, dir: path.join(root, 'app/views', m[1]) } : null;
}

function actionLine(file, action) {
  if (!action) return 0;
  try {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    const i = lines.findIndex((l) => { const m = ACTION_RE.exec(l); return m && m[2] === action; });
    return i < 0 ? 0 : i;
  } catch { return 0; }
}

function methodIndent(doc) {
  for (let i = 0; i < doc.lineCount; i += 1) {
    const m = /^(\s*)class\s/.exec(doc.lineAt(i).text);
    if (m) return m[1].length + 2;
  }
  return 2;
}

function enclosingAction(doc, line) {
  const ind = methodIndent(doc);
  for (let i = line; i >= 0; i -= 1) {
    const m = ACTION_RE.exec(doc.lineAt(i).text);
    if (m && m[1].length === ind) return m[2];
  }
  return null;
}

function publicActions(doc) {
  const ind = methodIndent(doc);
  const out = [];
  let hidden = false;
  for (let i = 0; i < doc.lineCount; i += 1) {
    const t = doc.lineAt(i).text;
    const v = /^(\s*)(private|protected)\s*$/.exec(t);
    if (v && v[1].length === ind) hidden = true;
    const m = ACTION_RE.exec(t);
    if (!hidden && m && m[1].length === ind) out.push({ line: i, name: m[2] });
  }
  return out;
}

const TEST_RE = /^(?:spec\/.+_spec|test\/.+_test)\.rb$/;

/** Rails makes a `test` folder unless the project chose RSpec. */
function usesMinitest(root) {
  return fs.existsSync(path.join(root, 'test')) && !fs.existsSync(path.join(root, 'spec'));
}

function specFor(root, r) {
  if (TEST_RE.test(r)) return [];
  const base = r.replace(/\.rb$/, '');
  const out = [];
  const add = (p) => out.push(p);
  let m;
  if ((m = /^app\/(.+)$/.exec(base))) {
    add(m[1]);
    const c = /^controllers\/(.+)_controller$/.exec(m[1]);
    if (c) add(`requests/${c[1]}`), add(`integration/${c[1]}`);
  } else if (base.startsWith('lib/')) {
    add(base);
    add(base.slice(4));
  } else {
    add(base);
  }
  const files = (dir) => [...new Set(out)].map((p) => path.join(root, dir, `${p}_${dir}.rb`));
  return usesMinitest(root) ? [...files('test'), ...files('spec')] : [...files('spec'), ...files('test')];
}

function sourceFor(root, r) {
  const m = /^(spec|test)\/(.+)_\1\.rb$/.exec(r);
  if (!m) return [];
  const p = m[2];
  const out = [path.join(root, 'app', `${p}.rb`), path.join(root, `${p}.rb`), path.join(root, 'lib', `${p}.rb`)];
  const req = /^(?:requests|integration)\/(.+)$/.exec(p);
  if (req) out.push(path.join(root, 'app/controllers', `${req[1]}_controller.rb`));
  return [...new Set(out)];
}

function helperFor(root, key) {
  const h = path.join(root, 'app/helpers', `${key}_helper.rb`);
  return exists(h) ? [h] : [];
}

async function open(file, line = 0) {
  const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
  const ed = await vscode.window.showTextDocument(doc, { preview: false });
  if (line > 0) {
    const pos = new vscode.Position(line, doc.lineAt(line).firstNonWhitespaceCharacterIndex);
    ed.selection = new vscode.Selection(pos, pos);
    ed.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  }
}

async function pick(root, title, targets) {
  const uniq = [];
  const seen = new Set();
  for (const t of targets) {
    const k = `${t.file}:${t.line || 0}`;
    if (!seen.has(k) && exists(t.file)) { seen.add(k); uniq.push(t); }
  }
  if (!uniq.length) return false;
  if (uniq.length === 1) { await open(uniq[0].file, uniq[0].line); return true; }
  const items = [];
  let group = null;
  for (const t of uniq) {
    if (t.group !== group) { group = t.group; items.push({ label: group, kind: vscode.QuickPickItemKind.Separator }); }
    items.push({ label: path.basename(t.file), description: rel(root, path.dirname(t.file)), iconPath: vscode.ThemeIcon.File, resourceUri: vscode.Uri.file(t.file), t });
  }
  const sel = await vscode.window.showQuickPick(items, { title, matchOnDescription: true });
  if (sel && sel.t) await open(sel.t.file, sel.t.line);
  return true;
}

function relatedTargets(ed, line) {
  const root = folder(ed.document.uri);
  if (!root) return { root, targets: [] };
  const r = rel(root, ed.document.uri.fsPath);
  const targets = [];
  const c = controllerOf(root, r);
  if (c) {
    const action = enclosingAction(ed.document, line);
    if (action) viewsFor(root, r, action).forEach((file) => targets.push({ group: `Views of #${action}`, file }));
    viewsFor(root, r).forEach((file) => targets.push({ group: 'Views', file }));
    helperFor(root, c.key).forEach((file) => targets.push({ group: 'Helper', file }));
  }
  const v = viewOwner(root, r);
  if (v) {
    targets.push({ group: v.action ? `Action #${v.action}` : 'Controller', file: v.file, line: actionLine(v.file, v.action) });
    if (v.action) listDir(v.dir).filter((n) => VIEW_EXT.test(n) && viewName(n) === v.action && path.join(v.dir, n) !== ed.document.uri.fsPath).sort(sortViews).forEach((n) => targets.push({ group: 'Other Templates', file: path.join(v.dir, n) }));
    const key = rel(path.join(root, 'app/views'), v.dir);
    helperFor(root, key).forEach((file) => targets.push({ group: 'Helper', file }));
  }
  specFor(root, r).forEach((file) => targets.push({ group: 'Tests', file }));
  sourceFor(root, r).forEach((file) => targets.push({ group: 'Tested Class', file }));
  return { root, targets };
}

async function gotoRelated() {
  const ed = vscode.window.activeTextEditor;
  if (!ed) return;
  const { root, targets } = relatedTargets(ed, ed.selection.active.line);
  if (!(await pick(root, 'Choose Related File', targets))) vscode.window.setStatusBarMessage('No related files found', 3000);
}

function className(r) {
  const p = r.replace(/\.rb$/, '').replace(/^app\/[^/]+\//, '').replace(/^(?:lib|public_api)\//, '');
  return p.split('/').map((s) => s.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('')).join('::');
}

async function createTest(root, r, file) {
  const choice = await vscode.window.showInformationMessage(`No test found for ${path.basename(r)}.`, 'Create Test');
  if (choice !== 'Create Test') return;
  const body = /_test\.rb$/.test(file)
    ? `# frozen_string_literal: true\n\nrequire 'test_helper'\n\nclass ${className(r)}Test < ActiveSupport::TestCase\nend\n`
    : `# frozen_string_literal: true\n\nrequire 'rails_helper'\n\nRSpec.describe ${className(r)} do\nend\n`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!exists(file)) fs.writeFileSync(file, body);
  await open(file, 4);
}

async function gotoTest() {
  const ed = vscode.window.activeTextEditor;
  if (!ed) return;
  const root = folder(ed.document.uri);
  if (!root) return;
  const r = rel(root, ed.document.uri.fsPath);
  if (TEST_RE.test(r)) {
    if (!(await pick(root, 'Choose Tested Class', sourceFor(root, r).map((file) => ({ group: 'Tested Class', file }))))) vscode.window.setStatusBarMessage('No tested class found', 3000);
    return;
  }
  let src = r;
  const v = viewOwner(root, r);
  if (v) src = rel(root, v.file);
  if (!/\.rb$/.test(src)) return;
  const specs = specFor(root, src);
  if (!(await pick(root, 'Choose Test', specs.map((file) => ({ group: 'Tests', file }))))) await createTest(root, src, specs[0]);
}

function decorate(ed) {
  if (!ed || ed.document.uri.scheme !== 'file') return;
  const root = folder(ed.document.uri);
  if (!root) return;
  const r = rel(root, ed.document.uri.fsPath);
  const views = [];
  const ctrls = [];
  const lines = new Map();
  if (controllerOf(root, r)) {
    const c = controllerOf(root, r);
    const names = new Set(listDir(c.viewsDir).filter((n) => VIEW_EXT.test(n)).map(viewName));
    for (const a of publicActions(ed.document)) {
      if (names.has(a.name)) {
        views.push({ range: new vscode.Range(a.line, 0, a.line, 0) });
        lines.set(a.line, { kind: 'view', action: a.name });
      }
    }
  } else {
    const v = viewOwner(root, r);
    if (v && v.action && actionLine(v.file, v.action) > 0) {
      ctrls.push({ range: new vscode.Range(0, 0, 0, 0) });
      lines.set(0, { kind: 'ctrl' });
    }
  }
  const key = ed.document.uri.toString();
  const same = marks.has(key) && JSON.stringify([...marks.get(key)]) === JSON.stringify([...lines]);
  marks.set(key, lines);
  if (!same) hintsChanged.fire();
  if (ed === vscode.window.activeTextEditor) vscode.commands.executeCommand('setContext', 'ideKit.related.lines', [...lines.keys()].map((l) => l + 1));
  const icons = clickableIcons();
  ed.setDecorations(viewDeco, icons ? views : []);
  ed.setDecorations(ctrlDeco, icons ? ctrls : []);
}

/** The editor tells nobody about a click on an icon next to the line numbers. Only Workbench Look passes it on. */
const clickableIcons = () => ['ide-kit.workbench-look', 'ide-kit.ide-kit-workbench-look'].some((id) => vscode.extensions.getExtension(id));

/** Without the icon there is an arrow at the end of the line. The editor does take Cmd+click on that. */
const hintsChanged = new vscode.EventEmitter();
const hints = {
  onDidChangeInlayHints: hintsChanged.event,
  provideInlayHints(doc, range) {
    if (clickableIcons()) return [];
    return [...(marks.get(doc.uri.toString()) || [])].filter(([line]) => line < doc.lineCount && line >= range.start.line && line <= range.end.line).map(([line, mark]) => {
      const part = new vscode.InlayHintLabelPart(mark.kind === 'view' ? '↗ view' : '↗ action');
      part.command = { title: 'Go to View or Action', command: 'ideKit.related.gutterClick', arguments: [{ lineNumber: line + 1 }] };
      const hint = new vscode.InlayHint(doc.lineAt(line).range.end, [part]);
      hint.paddingLeft = true;
      return hint;
    });
  },
};

/** The names of the files behind the mark. */
const hover = {
  provideHover(doc, pos) {
    const mark = (marks.get(doc.uri.toString()) || new Map()).get(pos.line);
    const root = mark && folder(doc.uri);
    if (!root) return undefined;
    const r = rel(root, doc.uri.fsPath);
    const v = mark.kind === 'ctrl' && viewOwner(root, r);
    const to = mark.kind === 'view' ? viewsFor(root, r, mark.action).map((file) => ({ file, line: 0, name: path.basename(file) })) : v ? [{ file: v.file, line: actionLine(v.file, v.action), name: `${path.basename(v.file)} #${v.action}` }] : [];
    if (!to.length) return undefined;
    const text = new vscode.MarkdownString(to.map((t) => `$(arrow-right) [${t.name.replace(/[\\[\]_*`]/g, '\\$&')}](command:ideKit.related.open?${encodeURIComponent(JSON.stringify([t.file, t.line]))})`).join('\n\n'), true);
    text.isTrusted = { enabledCommands: ['ideKit.related.open'] };
    return new vscode.Hover(text);
  },
};

/** `at` comes from the menu of the line numbers or from the arrow in the code. Without it the line is where Workbench Look has just clicked. */
async function gutterClick(at) {
  const ed = vscode.window.activeTextEditor;
  if (!ed) return;
  const line = at && at.lineNumber ? at.lineNumber - 1 : ed.selection.start.line;
  const pos = new vscode.Position(line, ed.document.lineAt(line).firstNonWhitespaceCharacterIndex);
  ed.selection = new vscode.Selection(pos, pos);
  const mark = (marks.get(ed.document.uri.toString()) || new Map()).get(line);
  if (!mark) return;
  const root = folder(ed.document.uri);
  const r = rel(root, ed.document.uri.fsPath);
  if (mark.kind === 'view') {
    await pick(root, `Views of #${mark.action}`, viewsFor(root, r, mark.action).map((file) => ({ group: `Views of #${mark.action}`, file })));
  } else {
    const v = viewOwner(root, r);
    if (v) await open(v.file, actionLine(v.file, v.action));
  }
}

function activate(context) {
  const icon = (n) => vscode.Uri.file(path.join(context.extensionPath, 'icons', n));
  viewDeco = vscode.window.createTextEditorDecorationType({ gutterIconPath: icon('rmrelated-view.svg'), gutterIconSize: '80%' });
  ctrlDeco = vscode.window.createTextEditorDecorationType({ gutterIconPath: icon('rmrelated-ctrl.svg'), gutterIconSize: '80%' });
  let timer;
  const refresh = () => { clearTimeout(timer); timer = setTimeout(() => vscode.window.visibleTextEditors.forEach(decorate), 200); };
  refresh();
  context.subscriptions.push(
    viewDeco,
    ctrlDeco,
    vscode.window.onDidChangeVisibleTextEditors(refresh),
    vscode.window.onDidChangeActiveTextEditor(refresh),
    vscode.languages.registerHoverProvider(LANGUAGES, hover),
    hintsChanged,
    vscode.languages.registerInlayHintsProvider(LANGUAGES, hints),
    vscode.extensions.onDidChange(() => { hintsChanged.fire(); refresh(); }),
    vscode.commands.registerCommand('ideKit.related.open', open),
    vscode.workspace.onDidSaveTextDocument(refresh),
    vscode.workspace.onDidChangeTextDocument((e) => { if (vscode.window.visibleTextEditors.some((ed) => ed.document === e.document)) refresh(); }),
    vscode.commands.registerCommand('ideKit.related.goto', gotoRelated),
    vscode.commands.registerCommand('ideKit.related.test', gotoTest),
    vscode.commands.registerCommand('ideKit.related.gutterClick', gutterClick),
  );
}

module.exports = { activate, publicActions, enclosingAction, relatedTargets, specFor, sourceFor, viewOwner, controllerOf, className };
