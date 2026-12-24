const vscode = require('vscode');
const evaluate = require('./evaluate');
const servers = require('./servers');
const procfile = require('./procfile');
let busy = false;
async function toTop() {
  await vscode.commands.executeCommand('workbench.panel.repl.view.focus');
  await vscode.commands.executeCommand('widgetNavigation.focusPrevious');
  await vscode.commands.executeCommand('list.focusFirst');
}
async function toBottom() {
  if (busy) return;
  busy = true;
  try {
    const cfg = vscode.workspace.getConfiguration('debug.console');
    const original = cfg.inspect('wordWrap').globalValue;
    const current = cfg.get('wordWrap');
    await cfg.update('wordWrap', !current, vscode.ConfigurationTarget.Global);
    await vscode.workspace.getConfiguration('debug.console').update('wordWrap', original, vscode.ConfigurationTarget.Global);
  } finally {
    busy = false;
  }
}
function activate(context) {
  evaluate.activate(context);
  servers.activate(context);
  procfile.activate(context);
  context.subscriptions.push(
    vscode.commands.registerCommand('ideKit.debugConsole.scrollTop', toTop),
    vscode.commands.registerCommand('ideKit.debugConsole.scrollBottom', toBottom)
  );
}
module.exports = { activate, deactivate() {} };
