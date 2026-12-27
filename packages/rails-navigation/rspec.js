const vscode = require('vscode');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

/**
 * Runs RSpec from the editor. Without the `ruby-lsp-rspec` gem Ruby LSP takes specs for Minitest: it draws a run button
 * that starts the wrong command. This one works in projects that do not have the gem.
 */
const GROUP = '(?:describe|context|feature|shared_examples|shared_examples_for|shared_context)';
const EXAMPLE = '(?:it|specify|example|scenario|its)';
const LINE = new RegExp(`^(\\s*)(?:RSpec\\.)?[fx]?(${GROUP}|${EXAMPLE})\\b(?![?!:=.])\\s*\\(?\\s*(.*?)\\s*\\)?\\s*(\\bdo\\b(?:\\s*\\|.*\\|)?|\\{.*)?(?:\\s+#.*|\\s*)$`);
const SPEC = /_spec\.rb$/;

const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const has = (lock, gem) => new RegExp(`^    ${gem} \\(`, 'm').test(lock);

/** RSpec is in the bundle, and Ruby LSP cannot run it. */
function isNeeded(root, bundleGemfile, lspRunsTests) {
  const lock = read(path.join(root, 'Gemfile.lock'));
  if (!has(lock, 'rspec-core') || lspRunsTests) return false;
  const own = bundleGemfile && path.resolve(root, bundleGemfile.replace('${workspaceFolder}', root));
  return ![lock, read(path.join(root, '.ruby-lsp/Gemfile.lock')), ...(own ? [read(`${own}.lock`)] : [])].some((l) => has(l, 'ruby-lsp-rspec'));
}

function nameOf(rest, kind) {
  const text = /^(['"])(.*?)\1/.exec(rest);
  if (text) return text[2];
  return rest.replace(/,?\s*(?:type:|:\w+).*$/, '').trim() || kind;
}

/** Groups and examples of a file, one inside the other as their indents say. */
function parse(text) {
  const top = [];
  const open = [];
  text.split('\n').forEach((line, i) => {
    const m = LINE.exec(line);
    if (!m || (!m[4] && !/^['"]/.test(m[3]))) return;
    const indent = m[1].length;
    while (open.length && open[open.length - 1].indent >= indent) open.pop();
    const node = { line: i, end: line.length, name: nameOf(m[3], m[2]), group: new RegExp(`^${GROUP}$`).test(m[2]), indent, children: [] };
    (open.length ? open[open.length - 1].children : top).push(node);
    if (node.group) open.push(node);
  });
  return top;
}

const quote = (s) => `'${s.replace(/'/g, "'\\''")}'`;

/** `spec/a_spec.rb:3:9` for lines of one file, just the file when all of it is wanted. */
function targets(root, items) {
  const files = new Map();
  for (const item of items) {
    const file = path.relative(root, item.uri.fsPath);
    if (!files.has(file)) files.set(file, []);
    files.get(file).push(item.range && item.parent ? item.range.start.line + 1 : 0);
  }
  return [...files].map(([file, lines]) => (lines.includes(0) ? file : `${file}:${lines.join(':')}`));
}

/** The results of examples by file and line. A shared example runs many times on one line, and one failure is enough. */
function results(root, json) {
  const out = new Map();
  for (const e of json.examples || []) {
    const key = `${path.resolve(root, e.file_path)}:${e.line_number - 1}`;
    const was = out.get(key) || { ms: 0, failures: [], skipped: true };
    was.ms += (e.run_time || 0) * 1000;
    if (e.status !== 'pending') was.skipped = false;
    if (e.status === 'failed') {
      const ex = e.exception || {};
      const at = (ex.backtrace || []).map((l) => /^(.+?):(\d+)/.exec(l)).find((m) => m && path.resolve(root, m[1]) === path.resolve(root, e.file_path));
      was.failures.push({ message: `${e.full_description}\n\n${ex.message || ''}`.trim(), line: at ? Number(at[2]) - 1 : e.line_number - 1 });
    }
    out.set(key, was);
  }
  return out;
}

let controller;

function sync(doc) {
  if (!controller || doc.uri.scheme !== 'file' || !SPEC.test(doc.uri.fsPath)) return;
  const folder = vscode.workspace.getWorkspaceFolder(doc.uri);
  if (!folder || !on(folder)) return;
  const id = doc.uri.toString();
  const file = controller.items.get(id) || controller.createTestItem(id, vscode.workspace.asRelativePath(doc.uri, false), doc.uri);
  const item = (n) => {
    const t = controller.createTestItem(`${id}:${n.line}`, n.name, doc.uri);
    t.range = new vscode.Range(n.line, n.indent, n.line, n.end);
    t.children.replace(n.children.map(item));
    return t;
  };
  file.children.replace(parse(doc.getText()).map(item));
  controller.items.add(file);
}

function on(folder) {
  const lsp = vscode.extensions.getExtension('Shopify.ruby-lsp');
  const config = vscode.workspace.getConfiguration('rubyLsp', folder.uri);
  // With its full discovery Ruby LSP puts a run button on the same lines, and one click would start both.
  return isNeeded(folder.uri.fsPath, config.get('bundleGemfile'), Boolean(lsp) && (config.get('featureFlags') || {}).fullTestDiscovery !== false);
}

const leaves = (item, out = []) => {
  if (!item.children.size) out.push(item);
  item.children.forEach((c) => leaves(c, out));
  return out;
};

function chosen(request) {
  const items = [];
  if (request.include) items.push(...request.include);
  else controller.items.forEach((i) => items.push(i));
  return items;
}

function byFolder(items) {
  const out = new Map();
  for (const i of items) {
    const f = vscode.workspace.getWorkspaceFolder(i.uri);
    if (!f) continue;
    if (!out.has(f)) out.set(f, []);
    out.get(f).push(i);
  }
  return out;
}

async function run(request, token) {
  const test = controller.createTestRun(request);
  for (const [folder, items] of byFolder(chosen(request))) {
    const root = folder.uri.fsPath;
    const list = items.flatMap((i) => leaves(i)).filter((i) => !(request.exclude || []).includes(i));
    list.forEach((i) => test.started(i));
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ide-kit-rspec-')), 'out.json');
    const command = `bundle exec rspec ${targets(root, items).map(quote).join(' ')} --format documentation --format json --out ${quote(file)}`;
    test.appendOutput(`${command}\r\n\r\n`);
    // The same shell a terminal has: that is where version managers of Ruby are set up.
    const child = cp.spawn(process.env.SHELL || '/bin/sh', ['-ilc', command], { cwd: root, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const stop = token.onCancellationRequested(() => { try { process.kill(-child.pid, 'SIGINT'); } catch { /* It has just ended by itself. */ } });
    let said = '';
    const say = (d) => { const s = d.toString(); said = (said + s).slice(-4000); test.appendOutput(s.replace(/\r?\n/g, '\r\n')); };
    child.stdout.on('data', say);
    child.stderr.on('data', say);
    await new Promise((done) => { child.on('close', done); child.on('error', (e) => { say(e.message); done(); }); });
    stop.dispose();
    let found;
    try { found = results(root, JSON.parse(read(file))); } catch { found = undefined; }
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
    for (const i of list) {
      const r = found && found.get(`${i.uri.fsPath}:${i.range ? i.range.start.line : -1}`);
      if (token.isCancellationRequested || (!r && found && found.size)) test.skipped(i);
      else if (!r) test.errored(i, new vscode.TestMessage(said.trim() || 'RSpec did not start'));
      else if (r.failures.length) test.failed(i, r.failures.map((f) => { const m = new vscode.TestMessage(f.message); m.location = new vscode.Location(i.uri, new vscode.Position(f.line, 0)); return m; }), r.ms);
      else if (r.skipped) test.skipped(i);
      else test.passed(i, r.ms);
    }
  }
  test.end();
}

async function debug(request) {
  for (const [folder, items] of byFolder(chosen(request))) {
    await vscode.debug.startDebugging(folder, { type: 'ruby_lsp', name: 'RSpec', request: 'launch', program: `bundle exec rspec ${targets(folder.uri.fsPath, items).map(quote).join(' ')}` });
  }
}

function activate(context) {
  if (!(vscode.workspace.workspaceFolders || []).some(on)) return;
  controller = vscode.tests.createTestController('ideKitRspec', 'RSpec');
  controller.createRunProfile('Run', vscode.TestRunProfileKind.Run, run, true);
  if (vscode.extensions.getExtension('Shopify.ruby-lsp')) controller.createRunProfile('Debug', vscode.TestRunProfileKind.Debug, debug, true);
  let timer;
  vscode.workspace.textDocuments.forEach(sync);
  context.subscriptions.push(
    controller,
    vscode.workspace.onDidOpenTextDocument(sync),
    vscode.workspace.onDidChangeTextDocument((e) => { clearTimeout(timer); timer = setTimeout(() => sync(e.document), 400); }),
    vscode.workspace.onDidDeleteFiles((e) => e.files.forEach((f) => controller.items.delete(f.toString()))),
  );
}

module.exports = { activate, isNeeded, parse, results, targets };
