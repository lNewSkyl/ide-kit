const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

const CSS_TAG = '<link rel="stylesheet" href="./rubymine-ui.css">';
const JS_TAG = '<script src="./rubymine-ui.js"></script>';

function dir() {
  return path.join(vscode.env.appRoot, 'out', 'vs', 'code', 'electron-sandbox', 'workbench');
}

function apply(context) {
  const d = dir();
  const html = path.join(d, 'workbench.html');
  if (!fs.existsSync(html)) return false;
  let changed = false;
  for (const f of ['rubymine-ui.css', 'rubymine-ui.js']) {
    const src = fs.readFileSync(path.join(context.extensionPath, 'uipatch', f), 'utf8');
    const dst = path.join(d, f);
    if (!fs.existsSync(dst) || fs.readFileSync(dst, 'utf8') !== src) { fs.writeFileSync(dst, src); changed = true; }
  }
  let text = fs.readFileSync(html, 'utf8');
  const orig = text;
  if (!text.includes(CSS_TAG)) text = text.replace('</head>', `\t${CSS_TAG}\n\t</head>`);
  if (!text.includes(JS_TAG)) text = text.replace('</html>', `\t${JS_TAG}\n</html>`);
  if (text !== orig) { fs.writeFileSync(html, text); changed = true; }
  return changed;
}

function remove() {
  const d = dir();
  const html = path.join(d, 'workbench.html');
  const text = fs.readFileSync(html, 'utf8');
  fs.writeFileSync(html, text.split('\n').filter((l) => !l.includes(CSS_TAG) && !l.includes(JS_TAG)).join('\n'));
  for (const f of ['rubymine-ui.css', 'rubymine-ui.js']) fs.rmSync(path.join(d, f), { force: true });
}

const FLAGS = ['hideBreadcrumbsInViews', 'hideBreadcrumbsInRuby', 'panelActionsRow', 'popupsNearCursor', 'testRowHighlight', 'blameColors', 'hideRubyCodeLens'];

function activate(context) {
  context.subscriptions.push(
    vscode.commands.registerCommand('rubymineViews.uiPatch.apply', async () => {
      await context.globalState.update('rubymineViews.uiPatch.disabled', false);
      await vscode.workspace.getConfiguration('rubymineViews').update('uiPatch.enabled', true, vscode.ConfigurationTarget.Global);
      apply(context);
      vscode.commands.executeCommand('workbench.action.reloadWindow');
    }),
    vscode.commands.registerCommand('rubymineViews.uiPatch.remove', async () => {
      const ok = await vscode.window.showWarningMessage('Remove the RubyMine UI patch from Cursor?', { modal: true, detail: 'Green test rows, status bar layout, search tweaks, merge arrows and tab double-click go away after reload.' }, 'Remove');
      if (ok !== 'Remove') return;
      await context.globalState.update('rubymineViews.uiPatch.disabled', true);
      await vscode.workspace.getConfiguration('rubymineViews').update('uiPatch.enabled', false, vscode.ConfigurationTarget.Global);
      remove();
      vscode.commands.executeCommand('workbench.action.reloadWindow');
    }),
  );
  const flags = vscode.window.createStatusBarItem('rubymineViews.flags', vscode.StatusBarAlignment.Left, -20000);
  flags.name = 'RubyMine Views Flags';
  const syncFlags = () => {
    const cfg = vscode.workspace.getConfiguration('rubymineViews.ui');
    const on = FLAGS.filter((f) => cfg.get(f, true));
    flags.text = `rmflags:${on.join(',') || '-'}`;
    flags.show();
  };
  syncFlags();
  context.subscriptions.push(flags, vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('rubymineViews.ui')) syncFlags(); }));
  if (context.globalState.get('rubymineViews.uiPatch.disabled')) return;
  if (!vscode.workspace.getConfiguration('rubymineViews').get('uiPatch.enabled')) {
    if (context.globalState.get('rubymineViews.uiPatch.asked')) return;
    context.globalState.update('rubymineViews.uiPatch.asked', true);
    vscode.window.showInformationMessage(
      'RubyMine Views can patch the Cursor workbench (panel actions row, popup placement, green test rows, blame colors). It copies two files into the Cursor installation and Cursor may report it as corrupted. Enable it?',
      'Enable UI Patch', 'Not Now',
    ).then((a) => a === 'Enable UI Patch' && vscode.commands.executeCommand('rubymineViews.uiPatch.apply'));
    return;
  }
  let changed = false;
  try { changed = apply(context); } catch (e) {
    vscode.window.showWarningMessage(`RubyMine UI patch could not be applied: ${e.message}`);
    return;
  }
  if (changed) {
    vscode.window.showInformationMessage('RubyMine UI patch was (re)applied to Cursor. Reload the window to see it.', 'Reload Window').then((a) => a && vscode.commands.executeCommand('workbench.action.reloadWindow'));
  }
}

module.exports = { activate, apply };
