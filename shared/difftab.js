const vscode = require('vscode');

let last = null;

function keyOf(input) {
  return input instanceof vscode.TabInputTextDiff ? `${input.original}|${input.modified}` : null;
}

function find(key) {
  for (const group of vscode.window.tabGroups.all) {
    for (const tab of group.tabs) if (keyOf(tab.input) === key) return tab;
  }
  return null;
}

function enabled() {
  return vscode.workspace.getConfiguration('ideKit.diff').get('singleTab', true) !== false;
}

async function open(left, right, title, opts = {}) {
  const key = `${left}|${right}`;
  if (!enabled()) {
    last = null;
    return vscode.commands.executeCommand('vscode.diff', left, right, title, opts);
  }
  let old = last && last !== key ? find(last) : null;
  if (old && (old.isPinned || old.isDirty)) old = null;
  const o = { ...opts, preview: false };
  if (old && o.viewColumn === undefined) o.viewColumn = old.group.viewColumn;
  const result = await vscode.commands.executeCommand('vscode.diff', left, right, title, o);
  if (old) {
    const again = find(last);
    if (again && !again.isDirty && !again.isPinned) {
      try { await vscode.window.tabGroups.close(again, true); } catch {}
    }
  }
  last = key;
  return result;
}

module.exports = { open };
