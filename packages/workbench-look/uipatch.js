const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { FILES, TAGS, workbenchDir, unpatch } = require('./unpatch');

const [CSS_TAG, JS_TAG] = TAGS;
const LEGACY = ['rubymine-ui.css', 'rubymine-ui.js'];

function dir() {
  return workbenchDir(vscode.env.appRoot);
}

function apply(context) {
  const d = dir();
  const html = path.join(d, 'workbench.html');
  if (!fs.existsSync(html)) return false;
  let changed = false;
  for (const f of FILES) {
    const src = fs.readFileSync(path.join(context.extensionPath, 'uipatch', f), 'utf8');
    const dst = path.join(d, f);
    if (!fs.existsSync(dst) || fs.readFileSync(dst, 'utf8') !== src) { fs.writeFileSync(dst, src); changed = true; }
  }
  for (const f of LEGACY) {
    const p = path.join(d, f);
    if (fs.existsSync(p)) { fs.rmSync(p, { force: true }); changed = true; }
  }
  let text = fs.readFileSync(html, 'utf8');
  const orig = text;
  text = text.split('\n').filter((l) => !LEGACY.some((f) => l.includes(f))).join('\n');
  if (!text.includes(CSS_TAG)) text = text.replace('</head>', `\t${CSS_TAG}\n\t</head>`);
  if (!text.includes(JS_TAG)) text = text.replace('</html>', `\t${JS_TAG}\n</html>`);
  if (text !== orig) { fs.writeFileSync(html, text); changed = true; }
  return changed;
}

function remove() {
  unpatch(dir());
}

const FLAGS = ['hideBreadcrumbsInViews', 'hideBreadcrumbsInRuby', 'panelActionsRow', 'popupsNearCursor', 'testRowHighlight', 'blameColors', 'hideRubyCodeLens', 'closeChangePeekOnClickOutside', 'keepScrollAfterChangePeek', 'sidebarSeparator'];

function activate(context) {
  context.subscriptions.push(
    vscode.commands.registerCommand('ideKit.uiPatch.apply', async () => {
      await context.globalState.update('ideKit.uiPatch.disabled', false);
      await vscode.workspace.getConfiguration('ideKit').update('uiPatch.enabled', true, vscode.ConfigurationTarget.Global);
      apply(context);
      vscode.commands.executeCommand('workbench.action.reloadWindow');
    }),
    vscode.commands.registerCommand('ideKit.uiPatch.remove', async () => {
      const ok = await vscode.window.showWarningMessage('Remove the IDE Kit UI patch from Cursor?', { modal: true, detail: 'Green test rows, status bar layout, search tweaks, merge arrows and tab double-click go away after reload.' }, 'Remove');
      if (ok !== 'Remove') return;
      await context.globalState.update('ideKit.uiPatch.disabled', true);
      await vscode.workspace.getConfiguration('ideKit').update('uiPatch.enabled', false, vscode.ConfigurationTarget.Global);
      remove();
      vscode.commands.executeCommand('workbench.action.reloadWindow');
    }),
  );
  const flags = vscode.window.createStatusBarItem('ideKit.flags', vscode.StatusBarAlignment.Left, -20000);
  flags.name = 'IDE Kit Flags';
  const syncFlags = () => {
    const cfg = vscode.workspace.getConfiguration('ideKit.ui');
    const on = FLAGS.filter((f) => cfg.get(f, true));
    flags.text = `rmflags:${on.join(',') || '-'}`;
    flags.show();
  };
  syncFlags();
  const peek = { snap: null, auto: null, opened: 0 };
  const topOf = (ed) => (ed && ed.visibleRanges.length ? ed.visibleRanges[0].start.line : null);
  for (const [name, cmd] of [['peekOpened', 'ideKit.ui.peekOpened'], ['peekClosed', 'ideKit.ui.peekClosed']]) {
    const item = vscode.window.createStatusBarItem(`ideKit.${name}`, vscode.StatusBarAlignment.Left, -20001);
    item.name = `IDE Kit ${name}`;
    item.text = name;
    item.command = cmd;
    item.show();
    context.subscriptions.push(item);
  }
  context.subscriptions.push(
    vscode.commands.registerCommand('ideKit.ui.peekOpened', () => {
      const ed = vscode.window.activeTextEditor;
      peek.snap = ed ? { doc: ed.document, top: topOf(ed) } : null;
      peek.auto = null;
      peek.opened = Date.now();
    }),
    vscode.window.onDidChangeTextEditorVisibleRanges((e) => {
      if (!peek.snap || e.textEditor.document !== peek.snap.doc) return;
      if (Date.now() - peek.opened < 1500) peek.auto = topOf(e.textEditor);
      else peek.auto = -1;
    }),
    vscode.commands.registerCommand('ideKit.ui.peekClosed', () => {
      const snap = peek.snap;
      peek.snap = null;
      const ed = vscode.window.activeTextEditor;
      if (!snap || !ed || ed.document !== snap.doc || snap.top === null || peek.auto === null || peek.auto === -1) return;
      if (topOf(ed) === snap.top) return;
      const pos = new vscode.Position(snap.top, 0);
      ed.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.AtTop);
    }),
  );
  context.subscriptions.push(flags, vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('ideKit.ui')) syncFlags(); }));
  if (context.globalState.get('ideKit.uiPatch.disabled')) return;
  if (!vscode.workspace.getConfiguration('ideKit').get('uiPatch.enabled')) {
    if (context.globalState.get('ideKit.uiPatch.asked')) return;
    context.globalState.update('ideKit.uiPatch.asked', true);
    vscode.window.showInformationMessage(
      'IDE Kit can patch the Cursor workbench (panel actions row, popup placement, green test rows, blame colors). It copies two files into the Cursor installation, so Cursor may report it as corrupted, and Cursor\'s license (EULA section 1.3) does not allow modifying the software. Enable it at your own risk?',
      'Enable UI Patch', 'Not Now',
    ).then((a) => a === 'Enable UI Patch' && vscode.commands.executeCommand('ideKit.uiPatch.apply'));
    return;
  }
  let changed = false;
  try { changed = apply(context); } catch (e) {
    vscode.window.showWarningMessage(`IDE Kit UI patch could not be applied: ${e.message}`);
    return;
  }
  if (changed) {
    vscode.window.showInformationMessage('IDE Kit UI patch was (re)applied to Cursor. Reload the window to see it.', 'Reload Window').then((a) => a && vscode.commands.executeCommand('workbench.action.reloadWindow'));
  }
}

module.exports = { activate, apply };
