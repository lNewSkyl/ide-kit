const vscode = require('vscode');
const cp = require('child_process');
const path = require('path');

const CONTEXT = 'ideKit.blame.annotated';
const SPACE = '\u00a0';
const NOBODY = /^0+$/;
/** Document URI -> { lines: [commit or null], timer, turn }. */
const shown = new Map();
let column;
let dates;

/** The last name, which is what JetBrains IDEs show in this column. */
function lastName(name) {
  const plain = name.replace(/<[^>]*>/g, ' ').trim() || name;
  const text = (/\s/.test(plain) ? plain : plain.replace(/@.*$/, '')).replace(/[._-]+/g, ' ').trim();
  const last = text.split(/\s+/).pop() || name || '?';
  return last[0].toUpperCase() + last.slice(1);
}

function parse(porcelain) {
  const commits = new Map();
  const lines = [];
  let commit;
  for (const row of porcelain.split('\n')) {
    if (row.startsWith('\t')) {
      lines.push(NOBODY.test(commit.sha) ? null : commit);
      continue;
    }
    const head = /^([0-9a-f]{40,64}) \d+ \d+/.exec(row);
    if (head) {
      if (!commits.has(head[1])) commits.set(head[1], { sha: head[1], author: '', time: 0, summary: '' });
      commit = commits.get(head[1]);
    } else if (row.startsWith('author ')) commit.author = row.slice(7);
    else if (row.startsWith('author-time ')) commit.time = Number(row.slice(12)) * 1000;
    else if (row.startsWith('summary ')) commit.summary = row.slice(8);
  }
  return lines;
}

/** Blames the text in the editor, so unsaved edits do not shift the column. */
function blame(doc) {
  const file = doc.uri.fsPath;
  return new Promise((resolve, reject) => {
    const args = ['blame', '--porcelain', '--encoding=UTF-8', '--contents', '-', '--', path.basename(file)];
    const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' };
    const child = cp.execFile('git', args, { cwd: path.dirname(file), maxBuffer: 256 * 1024 * 1024, env }, (err, stdout, stderr) => (err ? reject(new Error((stderr || err.message).trim())) : resolve(parse(stdout))));
    child.stdin.on('error', () => {});
    child.stdin.end(doc.getText());
  });
}

/** Dates look the way macOS writes them, not the way the editor's own language does. */
function dateFormat() {
  if (dates) return dates;
  let locale;
  if (process.platform === 'darwin') {
    try { locale = Intl.getCanonicalLocales(cp.execFileSync('/usr/bin/defaults', ['read', '-g', 'AppleLocale'], { encoding: 'utf8', timeout: 2000 }).trim().split('@')[0].replace(/_/g, '-'))[0]; } catch {}
  }
  dates = new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: '2-digit' });
  return dates;
}

/** Newest to oldest, as in JetBrains IDEs. */
const AGES = {
  dark: [[0x46, 0x4c, 0x43], [0x44, 0x43, 0x42], [0x41, 0x44, 0x4a], [0x48, 0x42, 0x48], [0x4c, 0x39, 0x3a]],
  light: [[0xea, 0xff, 0xe2], [0xd1, 0xd1, 0xd1], [0xd9, 0xe4, 0xf9], [0xff, 0xfb, 0xcf], [0xff, 0xbf, 0xc3]],
};

function shade(palette, part) {
  const at = part * (palette.length - 1);
  const i = Math.min(palette.length - 2, Math.floor(at));
  return `#${palette[i].map((v, n) => Math.round(v + (palette[i + 1][n] - v) * (at - i)).toString(16).padStart(2, '0')).join('')}`;
}

/** Commit -> its background. The place among the commits of the file decides, so a file nobody touched for years has colors too. */
function ages(lines) {
  const times = [...new Set(lines.filter(Boolean).map((c) => c.time))].sort((a, b) => b - a);
  const backgrounds = new Map(times.map((time, i) => {
    const part = times.length > 1 ? i / (times.length - 1) : 0;
    return [time, { dark: { before: { backgroundColor: shade(AGES.dark, part) } }, light: { before: { backgroundColor: shade(AGES.light, part) } } }];
  }));
  return (commit) => (commit && backgrounds.get(commit.time)) || {};
}

/** Text for every line. All of them are equally wide, and no wider than the longest name in the file needs. */
function labels(lines) {
  const texts = new Map();
  for (const c of lines) {
    if (c && !texts.has(c)) texts.set(c, `${dateFormat().format(c.time)} ${[...lastName(c.author)].slice(0, 20).join('')}`);
  }
  const width = Math.max(0, ...[...texts.values()].map((t) => [...t].length));
  return lines.map((c) => {
    const text = c ? texts.get(c) : '';
    return (text + ' '.repeat(width - [...text].length)).replace(/ /g, SPACE);
  });
}

function draw(doc) {
  const state = shown.get(doc.uri.toString());
  const texts = state ? labels(state.lines) : [];
  const age = state && vscode.workspace.getConfiguration('ideKit.blame').get('colors', true) ? ages(state.lines) : () => ({});
  const marks = texts.slice(0, doc.lineCount).map((contentText, i) => ({ range: new vscode.Range(i, 0, i, 0), renderOptions: { before: { contentText }, ...age(state.lines[i]) } }));
  for (const editor of vscode.window.visibleTextEditors) if (editor.document === doc) editor.setDecorations(column, marks);
}

function tellMenus() {
  return vscode.commands.executeCommand('setContext', CONTEXT, [...shown.keys()]);
}

async function refresh(doc) {
  const state = shown.get(doc.uri.toString());
  if (!state) return;
  const turn = ++state.turn;
  let lines;
  try { lines = await blame(doc); } catch { return; }
  if (state.turn !== turn || shown.get(doc.uri.toString()) !== state) return;
  state.lines = lines;
  // Git does not count the empty line after the last line break.
  while (state.lines.length < doc.lineCount) state.lines.push(null);
  draw(doc);
}

/** GitLens keeps drawing the column for those who made it their own: colors by age, pictures or another text. */
function gitlensDraws() {
  const config = vscode.workspace.getConfiguration('gitlens.blame');
  const at = (key) => { const x = config.inspect(key) || {}; return x.workspaceFolderValue ?? x.workspaceValue ?? x.globalValue; };
  const format = at('format');
  return at('heatmap.enabled') === true || at('avatars') === true || (format !== undefined && !/^\$\{date\|\d+\} \$\{author\|\d+\}$/.test(format));
}

async function open(editor) {
  const doc = editor.document;
  const lines = await blame(doc);
  while (lines.length < doc.lineCount) lines.push(null);
  shown.set(doc.uri.toString(), { lines, turn: 0 });
  draw(doc);
  await tellMenus();
}

async function close(doc) {
  const state = shown.get(doc.uri.toString());
  if (!state) return false;
  clearTimeout(state.timer);
  shown.delete(doc.uri.toString());
  draw(doc);
  await tellMenus();
  return true;
}

/** Keeps the column straight while git is still thinking: new and touched lines have no author yet. */
function onEdit(e) {
  const state = shown.get(e.document.uri.toString());
  if (!state || !e.contentChanges.length) return;
  for (const c of [...e.contentChanges].sort((a, b) => b.rangeOffset - a.rangeOffset)) {
    const { start, end } = c.range;
    const added = c.text.split('\n').length;
    state.lines.splice(start.line, end.line - start.line + 1, ...Array(added).fill(null));
  }
  state.turn += 1;
  draw(e.document);
  clearTimeout(state.timer);
  state.timer = setTimeout(() => refresh(e.document), 400);
}

function hover(doc, position) {
  const state = shown.get(doc.uri.toString());
  const c = state && position.character === 0 && state.lines[position.line];
  if (!c) return null;
  const text = new vscode.MarkdownString();
  text.isTrusted = { enabledCommands: ['ideKit.selectInGitLog'] };
  text.appendText(c.summary);
  text.appendMarkdown('\n\n');
  text.appendText(`${c.author}, ${dateFormat().format(c.time)}`);
  text.appendMarkdown(`\n\n[${c.sha.slice(0, 8)}](command:ideKit.selectInGitLog?${encodeURIComponent(JSON.stringify([{ lineNumber: position.line + 1 }]))} "Select in Git Log")`);
  return new vscode.Hover(text, new vscode.Range(position.line, 0, position.line, 0));
}

function activate(context) {
  column = vscode.window.createTextEditorDecorationType({
    before: { color: new vscode.ThemeColor('gitlens.gutterForegroundColor'), fontStyle: 'normal', fontWeight: 'normal', height: '100%', margin: '0 1.5ch 0 0' },
    rangeBehavior: vscode.DecorationRangeBehavior.ClosedOpen,
  });
  context.subscriptions.push(
    column,
    vscode.workspace.onDidChangeTextDocument(onEdit),
    vscode.workspace.onDidSaveTextDocument((doc) => refresh(doc)),
    vscode.workspace.onDidCloseTextDocument((doc) => close(doc)),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('ideKit.blame.colors')) for (const doc of vscode.workspace.textDocuments) if (shown.has(doc.uri.toString())) draw(doc); }),
    vscode.window.onDidChangeActiveTextEditor((editor) => editor && refresh(editor.document)),
    vscode.window.onDidChangeVisibleTextEditors((editors) => { for (const doc of new Set(editors.map((e) => e.document))) if (shown.has(doc.uri.toString())) draw(doc); }),
    vscode.languages.registerHoverProvider({ scheme: 'file' }, { provideHover: hover }),
  );
}

module.exports = { activate, open, close, gitlensDraws, isOpen: (doc) => shown.has(doc.uri.toString()), lastName, parse, labels, ages };
