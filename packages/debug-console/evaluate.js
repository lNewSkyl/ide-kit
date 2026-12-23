const vscode = require('vscode');
const path = require('path');
const highlight = require('./highlight');
const { Evaluator, stopped, isRuby } = require('./evaluator');
const { expressionAt } = require('./values');

const VIEW = 'ideKit.evaluate';
const HELP = 'https://github.com/lNewSkyl/ide-kit#evaluate-expression';
const HISTORY = 30;
/** As large as the dialog of RubyMine opens. */
const SIZE = { width: 734, height: 883 };
/** The number VS Code knows a window of its own by. Extensions have no name for it. */
const OWN_WINDOW = -3;

let context;
let panel = null;
let opening = false;
/** What the window shows, so that it is all there again when the window is moved. */
let shown = { text: '', language: '', answer: null };
const evaluator = new Evaluator();
const post = (message) => panel && panel.webview.postMessage(message);

const history = () => context.workspaceState.get('evaluate.history', []);
function remember(text) {
  context.workspaceState.update('evaluate.history', [text, ...history().filter((x) => x !== text)].slice(0, HISTORY));
}

async function tokenize(text) {
  try {
    return await highlight.tokenize(text, highlight.scopeOf(shown.language));
  } catch {
    return null;
  }
}

/** The font and colors of the editor, for the code in the window. */
async function look() {
  const editor = vscode.workspace.getConfiguration('editor', { languageId: shown.language || undefined });
  const theme = highlight.currentTheme();
  const quoted = (await tokenize('"text"'))?.[0] ?? [];
  return {
    font: editor.get('fontFamily'), size: editor.get('fontSize'), weight: String(editor.get('fontWeight')), ligatures: editor.get('fontLigatures'), tab: editor.get('tabSize'),
    color: theme.fg, string: quoted.find((t) => t[0].includes('text'))?.[1] || '',
  };
}

const state = async () => ({ type: 'state', text: shown.text, tokens: await tokenize(shown.text), answer: shown.answer, history: history(), folded: context.globalState.get('evaluate.folded', false), look: await look() });

/** Code to begin with: what is selected, or else what the caret stands on. */
function chosen() {
  const editor = vscode.window.activeTextEditor;
  if (!editor) return '';
  const { document, selection } = editor;
  if (!selection.isEmpty) return document.getText(selection);
  return expressionAt(document.lineAt(selection.active.line).text, selection.active.character);
}

async function languageOf(at) {
  if (at && isRuby(at.session)) return 'ruby';
  return vscode.window.activeTextEditor?.document.languageId || shown.language || '';
}

/** Cursor has no size for a new window, but it can open an empty one. Its group is the one that was not there before. */
async function newWindow() {
  const groups = vscode.window.tabGroups, before = new Set(groups.all.map((g) => g.viewColumn));
  await vscode.commands.executeCommand('workbench.action.newEmptyEditorWindow');
  for (let i = 0; i < 20; i++) {
    const added = groups.all.find((g) => !before.has(g.viewColumn) && !g.tabs.length);
    if (added) return added.viewColumn;
    await new Promise((done) => setTimeout(done, 50));
  }
  return vscode.ViewColumn.Active;
}

/** With its window: only the editor closed would leave the window there, empty. */
async function close() {
  if (!panel) return;
  const tab = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === VIEW);
  if (!tab) return panel.dispose();
  await vscode.window.tabGroups.close(tab.group.tabs.length === 1 ? tab.group : tab);
}

/** A shortcut of one's own can bring its expression: `"args": { "expression": "self", "run": true }`. */
async function open(args) {
  const given = typeof args?.expression === 'string';
  const text = given ? args.expression : chosen() || shown.text || history()[0] || '';
  const language = await languageOf(await stopped());
  shown = { text, language, answer: text === shown.text ? shown.answer : null };
  if (panel) {
    panel.reveal(undefined, false);
    post({ ...(await state()), select: true });
    if (given && args.run) await evaluate(text);
    return;
  }
  if (opening) return;
  opening = true;
  try {
    const uri = vscode.Uri.from({ scheme: 'ide-kit-evaluate', path: '/Evaluate' });
    const all = await vscode.commands.getCommands(true);
    if (all.includes('workbench.action.enableCompactAuxiliaryWindow')) {
      const bounds = { ...SIZE, ...context.globalState.get('evaluate.bounds') };
      await vscode.commands.executeCommand('_workbench.openWith', uri, VIEW, [OWN_WINDOW, { auxiliary: { bounds, compact: true } }]);
    } else {
      const viewColumn = all.includes('workbench.action.newEmptyEditorWindow') ? await newWindow() : vscode.ViewColumn.Active;
      await vscode.commands.executeCommand('vscode.openWith', uri, VIEW, { viewColumn, preview: false });
    }
  } finally {
    opening = false;
  }
  if (given && args.run) await evaluate(text);
}

async function evaluate(text) {
  shown.text = text;
  if (!text.trim()) return;
  remember(text);
  const run = (shown.run = {});
  const answer = await evaluator.evaluate(text);
  if (shown.run !== run) return;
  shown.answer = answer;
  post({ type: 'answer', answer, history: history() });
}

async function addToWatches(text) {
  if (!text.trim()) return;
  // The menu item of the Variables list does the same.
  await vscode.commands.executeCommand('debug.addToWatchExpressions', { variable: { evaluateName: text } });
  remember(text);
  post({ type: 'watched', history: history() });
}

async function receive(m) {
  switch (m.type) {
    case 'ready': return post({ ...(await state()), select: true });
    case 'text': shown.text = m.text; return post({ type: 'tokens', text: m.text, tokens: await tokenize(m.text) });
    case 'evaluate': return evaluate(m.text);
    case 'watch': return addToWatches(m.text);
    case 'children': return post({ type: 'children', id: m.id, start: m.start, answer: await evaluator.children(m.id, m.start) });
    case 'whole': return post({ type: 'whole', id: m.id, text: await evaluator.text(m.id) });
    case 'complete': return post({ type: 'completions', request: m.request, items: await evaluator.completions(m.text, m.line, m.column) });
    case 'folded': return context.globalState.update('evaluate.folded', m.folded);
    case 'bounds': return context.globalState.update('evaluate.bounds', m.bounds);
    case 'copy': return vscode.env.clipboard.writeText(m.id ? await evaluator.text(m.id) : m.text);
    case 'help': return vscode.env.openExternal(vscode.Uri.parse(HELP));
    case 'close': return close();
  }
}

function html(webview) {
  const media = (f) => webview.asWebviewUri(vscode.Uri.file(path.join(context.extensionPath, 'media', f)));
  const nonce = [...Array(4)].map(() => Math.random().toString(36).slice(2)).join('');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; font-src ${webview.cspSource}; script-src 'nonce-${nonce}'">
<link rel="stylesheet" href="${media('evaluate.css')}"><title>Evaluate</title></head>
<body data-vscode-context='{"preventDefaultContextMenuItems": false}'>
<label id="caption" for="code">Code fragment:</label>
<div id="field"><div id="scroll"><pre id="paint" aria-hidden="true"></pre><textarea id="code" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" wrap="off" rows="1"></textarea></div><button id="fold" type="button"></button><button id="recent" type="button" title="Show history" aria-label="Show history"><svg viewBox="0 0 16 16"><path d="M4 6.2 8 10l4-3.8"/></svg></button></div>
<div id="hint"></div>
<div id="answer">Result:</div>
<div id="tree" role="tree" tabindex="0" aria-labelledby="answer"></div>
<footer><button id="help" type="button" title="Help" aria-label="Help"><svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.4"/><path d="M6.2 6.3a1.8 1.8 0 1 1 2.7 1.6c-.6.35-.9.7-.9 1.4"/><path d="M8 11.4v.1"/></svg></button><span></span><button id="close" type="button">Close</button><button id="evaluate" type="button">Evaluate</button></footer>
<script nonce="${nonce}" src="${media('evaluate.js')}"></script></body></html>`;
}

const provider = {
  openCustomDocument: (uri) => ({ uri, dispose() {} }),
  async resolveCustomEditor(_document, view) {
    // Brought back by the editor when it starts: there is nothing to evaluate in yet.
    if (!opening && !panel && !vscode.debug.activeDebugSession) return view.dispose();
    panel = view;
    view.iconPath = new vscode.ThemeIcon('debug-alt');
    view.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.file(path.join(context.extensionPath, 'media'))] };
    view.webview.onDidReceiveMessage((m) => receive(m).catch((e) => vscode.window.showErrorMessage(`Evaluate: ${e.message}`)));
    view.onDidDispose(() => { if (panel === view) panel = null; });
    view.webview.html = html(view.webview);
  },
};

function activate(ctx) {
  context = ctx;
  highlight.activate(ctx);
  const relook = async () => panel && post({ type: 'look', look: await look(), tokens: await tokenize(shown.text) });
  ctx.subscriptions.push(
    vscode.commands.registerCommand('ideKit.debugConsole.evaluate', open),
    vscode.commands.registerCommand('ideKit.debugConsole.copyValue', async (at) => at && vscode.env.clipboard.writeText(await evaluator.text(at.id))),
    vscode.commands.registerCommand('ideKit.debugConsole.copyName', (at) => at && vscode.env.clipboard.writeText(evaluator.nodes.get(at.id)?.name ?? '')),
    vscode.window.registerCustomEditorProvider(VIEW, provider, { webviewOptions: { retainContextWhenHidden: true } }),
    // As the dialog does: it goes when the program ends.
    vscode.debug.onDidTerminateDebugSession(() => setTimeout(() => { if (!vscode.debug.activeDebugSession) close(); }, 200)),
    vscode.window.onDidChangeActiveColorTheme(() => setTimeout(relook, 100)),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('editor')) relook(); }),
  );
}

module.exports = { activate };
