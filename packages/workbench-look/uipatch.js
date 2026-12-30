const vscode = require('vscode');
const { installed } = require('./peer');
const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const { FILES, tags, without, workbenchDir, unpatch } = require('./unpatch');

const EDITOR = vscode.env.appName || 'the editor';
const LEGACY = ['rubymine-ui.css', 'rubymine-ui.js'];

function dir() {
  return workbenchDir(vscode.env.appRoot);
}

function apply(context) {
  const d = dir();
  const html = path.join(d, 'workbench.html');
  if (!fs.existsSync(html)) return false;
  let changed = false;
  const hash = createHash('sha256');
  for (const f of FILES) {
    const src = fs.readFileSync(path.join(context.extensionPath, 'uipatch', f), 'utf8');
    hash.update(src);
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
  const [css, js] = tags(hash.digest('hex').slice(0, 12));
  if (!text.includes(css) || !text.includes(js)) text = without(text).replace('</head>', `\t${css}\n\t</head>`).replace('</html>', `\t${js}\n</html>`);
  if (text !== orig) { fs.writeFileSync(html, text); changed = true; }
  return changed;
}

function remove() {
  unpatch(dir());
}

const FLAGS = ['hideBreadcrumbsInViews', 'hideBreadcrumbsInRuby', 'panelActionsRow', 'popupsNearCursor', 'testRowHighlight', 'blameColors', 'hideRubyCodeLens', 'closeChangePeekOnClickOutside', 'sidebarSeparator', 'diffRuler', 'terminalTabsOnTop', 'claudeUsageBars', 'branchesInTitleBar', 'selectionOverDiff'];

/** Sets one setting of the editor while `on`, and takes it back after. A choice someone has made stays. */
function own(context, mark, on, section, key, value) {
  const config = vscode.workspace.getConfiguration(section);
  const chosen = (config.inspect(key) || {}).globalValue;
  if (on && chosen === undefined && !context.globalState.get(mark)) {
    context.globalState.update(mark, true);
    config.update(key, value, vscode.ConfigurationTarget.Global);
  } else if (!on && context.globalState.get(mark)) {
    context.globalState.update(mark, undefined);
    if (chosen === value) config.update(key, undefined, vscode.ConfigurationTarget.Global);
  }
}

/** What the editor would show a second time: its list of terminals next to the tabs on top, its list of declarations over the popup of Rails Navigation. */
function ownOnly(context) {
  const kit = vscode.workspace.getConfiguration('ideKit');
  const on = kit.get('uiPatch.enabled') && !context.globalState.get('ideKit.uiPatch.disabled');
  own(context, 'ideKit.terminalTabs.listOff', on && kit.get('ui.terminalTabsOnTop', true) && kit.get('ui.panelActionsRow', true), 'terminal.integrated', 'tabs.enabled', false);
  own(context, 'ideKit.declarations.listOff', on && !!installed('rails-navigation'), 'editor', 'gotoLocation.multipleDefinitions', 'goto');
}

function terminalTabs(context) {
  const data = vscode.window.createStatusBarItem('ideKit.terms', vscode.StatusBarAlignment.Left, -20002);
  data.name = 'IDE Kit Terminals';
  const items = [];
  const item = (id, command, i) => {
    const it = vscode.window.createStatusBarItem(id, vscode.StatusBarAlignment.Left, -20003);
    it.name = 'IDE Kit Terminal';
    it.text = id;
    it.command = { command, title: id, arguments: [i] };
    it.show();
    return it;
  };
  const sync = () => {
    const ts = vscode.window.terminals;
    const seen = {};
    const names = ts.map((t) => {
      const base = t.name || 'Terminal';
      seen[base] = (seen[base] || 0) + 1;
      return seen[base] > 1 ? `${base} (${seen[base]})` : base;
    });
    data.text = 'rmterms:' + encodeURIComponent(JSON.stringify({ a: ts.indexOf(vscode.window.activeTerminal), n: names }));
    data.show();
    while (items.length < ts.length) {
      const i = items.length;
      items.push([item(`ideKit.termShow${i}`, 'ideKit.ui.terminalShow', i), item(`ideKit.termKill${i}`, 'ideKit.ui.terminalKill', i)]);
    }
  };
  const timer = setInterval(sync, 2000);
  context.subscriptions.push(
    data,
    { dispose: () => { clearInterval(timer); items.flat().forEach((i) => i.dispose()); } },
    vscode.commands.registerCommand('ideKit.ui.terminalShow', (i) => { const t = vscode.window.terminals[i]; if (t) t.show(false); setTimeout(sync, 50); }),
    vscode.commands.registerCommand('ideKit.ui.terminalKill', (i) => { const t = vscode.window.terminals[i]; if (t) t.dispose(); }),
    vscode.window.onDidOpenTerminal(sync),
    vscode.window.onDidCloseTerminal(sync),
    vscode.window.onDidChangeActiveTerminal(sync),
    vscode.window.onDidChangeTerminalState(sync),
  );
  sync();
  ownOnly(context);
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('ideKit')) ownOnly(context); }));
}

function activate(context) {
  context.subscriptions.push(
    vscode.commands.registerCommand('ideKit.uiPatch.apply', async () => {
      await context.globalState.update('ideKit.uiPatch.disabled', false);
      await vscode.workspace.getConfiguration('ideKit').update('uiPatch.enabled', true, vscode.ConfigurationTarget.Global);
      apply(context);
      vscode.commands.executeCommand('workbench.action.reloadWindow');
    }),
    vscode.commands.registerCommand('ideKit.uiPatch.remove', async () => {
      const ok = await vscode.window.showWarningMessage(`Remove the IDE Kit UI patch from ${EDITOR}?`, { modal: true, detail: 'Green test rows, status bar layout, search tweaks, merge arrows and tab double-click go away after reload.' }, 'Remove');
      if (ok !== 'Remove') return;
      await context.globalState.update('ideKit.uiPatch.disabled', true);
      ownOnly(context);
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

  context.subscriptions.push(flags, vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('ideKit.ui')) syncFlags(); }));
  terminalTabs(context);
  if (context.globalState.get('ideKit.uiPatch.disabled')) return;
  if (!vscode.workspace.getConfiguration('ideKit').get('uiPatch.enabled')) {
    if (context.globalState.get('ideKit.uiPatch.asked')) return;
    context.globalState.update('ideKit.uiPatch.asked', true);
    vscode.window.showInformationMessage(
      `IDE Kit can patch the workbench of ${EDITOR} (panel actions row, popup placement, green test rows, blame colors). It copies two files into the installation, so ${EDITOR} may report it as corrupted, and the license of the editor may not allow modifying it${/cursor|grok/i.test(EDITOR) ? ' (here it does not: EULA section 1.3)' : ''}. Enable it at your own risk?`,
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
    vscode.window.showInformationMessage(`IDE Kit UI patch was (re)applied to ${EDITOR}. Reload the window to see it.`, 'Reload Window').then((a) => a && vscode.commands.executeCommand('workbench.action.reloadWindow'));
  }
}

module.exports = { activate, apply };
