const vscode = require('vscode');
const path = require('path');
const highlight = require('./highlight');
const { colors } = require('./colors');
const { Evaluator, localsAt, stopped, isRuby } = require('./evaluator');
const { expressionAt } = require('./values');

const VIEW = 'ideKit.evaluate';
const SIDE_VIEW = 'ideKit.evaluateView';
const HELP = 'https://github.com/lNewSkyl/ide-kit#evaluate-expression';
const HISTORY = 30;
/** As large as the dialog of RubyMine opens. */
const SIZE = { width: 734, height: 883 };
/** The number VS Code knows a window of its own by. Extensions have no name for it. */
const OWN_WINDOW = -3;

let context;
let panel = null;
let opening = false;
/** The window is one of its own, and the person works in another window of the editor now. */
let apart = false;
let away = false;
let watch = null;
/** Whether the editor can keep a window of its own in front. Cursor cannot. */
let lifts = false;
/** It is a view of Run and Debug, as in Cursor, and not a window. */
let docked = false;
/** Resolved when it is known which of the two it is. */
let known;
/** The view was asked for, and did not just come with the side bar: only then it takes the focus. */
let wanted = false;
/** What the window shows, so that it is all there again when the window is moved. */
let shown = { text: '', language: '', answer: null };
const evaluator = new Evaluator();
const post = (message) => panel && panel.webview.postMessage(message);

const history = () => context.workspaceState.get('evaluate.history', []);
function remember(text) {
  context.workspaceState.update('evaluate.history', [text, ...history().filter((x) => x !== text)].slice(0, HISTORY));
}

/** Where the code of the window would stand: the file and the line the program is stopped at, and the local names there. */
let place = null;
async function source() {
  if (place) return place;
  // The editor shows the chosen frame by itself.
  const now = [vscode.window.activeTextEditor, ...vscode.window.visibleTextEditors].find((e) => e?.document.languageId === shown.language);
  // Nothing to stand on yet: look again with the next letter.
  if (!now) return {};
  const here = { document: now.document, line: now.selection.active.line };
  const names = stopped().then(async (at) => (at && isRuby(at.session) ? await localsAt(at) : undefined)).catch(() => undefined);
  // A program busy with long code answers nothing meanwhile. The colors do not wait for it.
  const late = {}, locals = await Promise.race([names, new Promise((done) => setTimeout(done, 250, late))]);
  if (locals === late) { names.then(() => restopped()); return here; }
  return (place = { ...here, locals });
}

async function tokenize(text) {
  try {
    return await colors(text, shown.language, await source());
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

const folded = () => (docked ? context.globalState.get('evaluate.view.folded', true) : context.globalState.get('evaluate.folded', false));
async function state() {
  const { text } = shown, tokens = await tokenize(text), style = await look();
  // Typed in the meantime.
  if (text !== shown.text) return state();
  return { type: 'state', text, tokens, answer: shown.answer, history: history(), folded: folded(), tall: context.globalState.get(docked ? 'evaluate.view.tall' : 'evaluate.tall', 0), look: style };
}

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

const isOurs = (tab) => tab?.input instanceof vscode.TabInputCustom && tab.input.viewType === VIEW;

/**
 * Keeps the window above the editor, as the dialog of RubyMine stays, but not above other programs.
 * Shown again without the focus, a window comes to the front. macOS says nothing when a click puts
 * the editor above it, so it is asked for again while the person works there.
 */
function raise() {
  if (!lifts || !panel || !apart || !away || !vscode.window.state.focused) return;
  const group = vscode.window.tabGroups.all.find((g) => g.viewColumn === panel.viewColumn);
  if (isOurs(group?.activeTab) && group.tabs.length === 1) panel.reveal(panel.viewColumn, true);
}
function left(now) {
  away = now;
  clearInterval(watch);
  watch = now && lifts && panel && apart ? setInterval(raise, 400) : null;
  raise();
}

/** With its window: only the editor closed would leave the window there, empty. */
async function close() {
  if (!panel) return;
  const tab = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find(isOurs);
  if (!tab) return panel.dispose();
  await vscode.window.tabGroups.close(tab.group.tabs.length === 1 ? tab.group : tab);
}

/** Opens the view wherever the person keeps it. */
async function show() {
  wanted = true;
  for (let i = 0; i < 20 && !panel?.visible; i++) {
    await vscode.commands.executeCommand(`${SIDE_VIEW}.focus`);
    if (!panel?.visible) await new Promise((done) => setTimeout(done, 50));
  }
}

/** A shortcut of one's own can bring its expression: `"args": { "expression": "self", "run": true }`. */
async function open(args) {
  await known;
  const given = typeof args?.expression === 'string';
  const text = given ? args.expression : chosen() || shown.text || history()[0] || '';
  const language = await languageOf(await stopped());
  // The same code again: what it gave stays, and so does an answer that is still on its way.
  shown = text === shown.text ? { ...shown, language } : { text, language, answer: null };
  place = null;
  if (opening) return;
  if (panel) {
    if (docked) await vscode.commands.executeCommand(`${SIDE_VIEW}.focus`); else panel.reveal(panel.viewColumn, false);
    post({ ...(await state()), select: true });
    if (given && args.run) await evaluate(text);
    return;
  }
  opening = true;
  apart = false;
  try {
    const uri = vscode.Uri.from({ scheme: 'ide-kit-evaluate', path: '/Evaluate' });
    if (lifts) {
      const bounds = { ...SIZE, ...context.globalState.get('evaluate.bounds') };
      await vscode.commands.executeCommand('_workbench.openWith', uri, VIEW, [OWN_WINDOW, { auxiliary: { bounds, compact: true } }]);
      apart = true;
    } else {
      // Cursor puts every new window behind the editor at once, so there it is a view.
      await show();
    }
    left(away);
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
    case 'ready': { const select = !docked || wanted; wanted = false; return post({ ...(await state()), select }); }
    case 'text': shown.text = m.text; return post({ type: 'tokens', text: m.text, tokens: await tokenize(m.text) });
    case 'evaluate': return evaluate(m.text);
    case 'watch': return addToWatches(m.text);
    case 'children': return post({ type: 'children', id: m.id, start: m.start, answer: await evaluator.children(m.id, m.start) });
    case 'whole': return post({ type: 'whole', id: m.id, text: await evaluator.text(m.id) });
    case 'complete': return post({ type: 'completions', request: m.request, items: await evaluator.completions(m.text, m.line, m.column) });
    case 'folded': return context.globalState.update(docked ? 'evaluate.view.folded' : 'evaluate.folded', m.folded);
    case 'bounds': return docked ? undefined : context.globalState.update('evaluate.bounds', m.bounds);
    case 'copy': return vscode.env.clipboard.writeText(m.id ? await evaluator.text(m.id) : m.text);
    case 'help': return vscode.env.openExternal(vscode.Uri.parse(HELP));
    case 'away': return left(m.away);
    case 'tall': return context.globalState.update(docked ? 'evaluate.view.tall' : 'evaluate.tall', m.tall);
    // Esc. The row of Run and Debug stays there with all that is in it.
    case 'close': return docked ? vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup') : close();
  }
}

function html(webview) {
  const media = (f) => webview.asWebviewUri(vscode.Uri.file(path.join(context.extensionPath, 'media', f)));
  const nonce = [...Array(4)].map(() => Math.random().toString(36).slice(2)).join('');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; font-src ${webview.cspSource}; script-src 'nonce-${nonce}'">
<link rel="stylesheet" href="${media('evaluate.css')}"><title>Evaluate</title></head>
<body${docked ? ' class="docked"' : ''} data-vscode-context='{"preventDefaultContextMenuItems": false}'>
<label id="caption" for="code">Code fragment:</label>
<div id="field"><div id="scroll"><pre id="paint" aria-hidden="true"></pre><textarea id="code" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" wrap="off" rows="1"></textarea></div><button id="fold" type="button"></button><button id="recent" type="button" title="Show history" aria-label="Show history"><svg viewBox="0 0 16 16"><path d="M4 6.2 8 10l4-3.8"/></svg></button><div id="grip" title="Drag to resize"></div></div>
<div id="hint"></div>
<div id="answer">Result:</div>
<div id="tree" role="tree" tabindex="0" aria-labelledby="answer"></div>
<footer><button id="help" type="button" title="Help" aria-label="Help"><svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.4"/><path d="M6.2 6.3a1.8 1.8 0 1 1 2.7 1.6c-.6.35-.9.7-.9 1.4"/><path d="M8 11.4v.1"/></svg></button><span></span>${docked ? '' : '<button id="close" type="button">Close</button>'}<button id="evaluate" type="button">Evaluate</button></footer>
<script nonce="${nonce}" src="${media('evaluate.js')}"></script></body></html>`;
}

function attach(view) {
  panel = view;
  view.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.file(path.join(context.extensionPath, 'media'))] };
  view.webview.onDidReceiveMessage((m) => receive(m).catch((e) => vscode.window.showErrorMessage(`Evaluate: ${e.message}`)));
  view.onDidDispose(() => { if (panel === view) { panel = null; left(false); } });
  view.webview.html = html(view.webview);
}

const provider = {
  openCustomDocument: (uri) => ({ uri, dispose() {} }),
  async resolveCustomEditor(_document, view) {
    // Brought back by the editor when it starts: there is nothing to evaluate in yet.
    if (docked || (!opening && !panel && !vscode.debug.activeDebugSession)) return view.dispose();
    if (!opening) apart = false; // Dragged somewhere else by hand.
    left(false);
    view.iconPath = new vscode.ThemeIcon('debug-alt');
    attach(view);
  },
};

/** Stopped somewhere else: the same names can be something else there. */
let moved;
async function restopped() {
  const at = await stopped().catch(() => null);
  if (!at) return;
  if (!shown.text) shown.language = await languageOf(at);
  if (panel) post({ type: 'tokens', text: shown.text, tokens: await tokenize(shown.text) });
}

function activate(ctx) {
  context = ctx;
  highlight.activate(ctx);
  known = vscode.commands.getCommands(true).then((all) => {
    lifts = all.includes('workbench.action.enableCompactAuxiliaryWindow');
    docked = !lifts;
    return vscode.commands.executeCommand('setContext', SIDE_VIEW, docked);
  });
  const relook = async () => panel && post({ type: 'look', look: await look(), tokens: await tokenize(shown.text) });
  ctx.subscriptions.push(
    vscode.commands.registerCommand('ideKit.debugConsole.evaluate', open),
    vscode.commands.registerCommand('ideKit.debugConsole.copyValue', async (at) => at && vscode.env.clipboard.writeText(await evaluator.text(at.id))),
    vscode.commands.registerCommand('ideKit.debugConsole.copyName', (at) => at && vscode.env.clipboard.writeText(evaluator.nodes.get(at.id)?.name ?? '')),
    vscode.window.registerWebviewViewProvider(SIDE_VIEW, { resolveWebviewView: attach }, { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.window.registerCustomEditorProvider(VIEW, provider, { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.debug.onDidTerminateDebugSession(() => setTimeout(() => {
      if (vscode.debug.activeDebugSession) return;
      // As the dialog does, the window goes when the program ends. The view stays, but its result has nothing behind it any more.
      if (!docked) return close();
      shown.answer = null;
      post({ type: 'answer', answer: null, history: history() });
    }, 200)),
    vscode.window.onDidChangeWindowState(raise),
    vscode.window.onDidChangeTextEditorSelection(raise),
    vscode.debug.onDidChangeActiveStackItem(raise),
    vscode.debug.onDidChangeActiveStackItem(() => { place = null; clearTimeout(moved); moved = setTimeout(restopped, 300); }),
    vscode.window.onDidChangeActiveColorTheme(() => setTimeout(relook, 100)),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('editor')) relook(); }),
  );
}

module.exports = { activate };
