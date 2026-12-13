const vscode = require('vscode');

const PENDING = 'rubymineViews.previewTabs.limitRestore';
let context = null;
let session = null;

function tabUri(tab) {
  const input = tab.input;
  if (!input) return null;
  return input.uri || input.modified || null;
}

function openKeys() {
  const keys = new Set();
  for (const group of vscode.window.tabGroups.all) {
    for (const tab of group.tabs) {
      const uri = tabUri(tab);
      if (uri) keys.add(uri.toString());
    }
  }
  return keys;
}

function editorConfig() {
  return vscode.workspace.getConfiguration('workbench.editor');
}

function begin() {
  if (session) return session.ready;
  const s = { before: openKeys(), mine: new Set(), disabled: false, restore: undefined };
  session = s;
  s.ready = (async () => {
    const cfg = editorConfig();
    if (cfg.get('limit.enabled')) {
      s.disabled = true;
      s.restore = cfg.inspect('limit.enabled').globalValue;
      if (context) await context.globalState.update(PENDING, { value: s.restore === undefined ? null : s.restore });
      await cfg.update('limit.enabled', false, vscode.ConfigurationTarget.Global);
    }
    return s;
  })();
  return s.ready;
}

async function closeMine(s, keep) {
  const tabs = [];
  for (const group of vscode.window.tabGroups.all) {
    for (const tab of group.tabs) {
      const uri = tabUri(tab);
      if (!uri) continue;
      const key = uri.toString();
      if (key !== keep && s.mine.has(key) && !tab.isDirty) tabs.push(tab);
    }
  }
  for (const tab of tabs) s.mine.delete(tabUri(tab).toString());
  if (tabs.length) {
    try { await vscode.window.tabGroups.close(tabs, true); } catch {}
  }
}

async function show(uri, open) {
  const s = await begin();
  const key = uri.toString();
  if (!s.before.has(key)) s.mine.add(key);
  let result;
  try { result = await open(); } catch {}
  if (session === s) await closeMine(s, key);
  return result;
}

async function restoreLimit(value) {
  await editorConfig().update('limit.enabled', value === null ? undefined : value, vscode.ConfigurationTarget.Global);
  if (context) await context.globalState.update(PENDING, undefined);
}

async function end(keep) {
  const s = session;
  if (!s) return;
  session = null;
  await s.ready;
  if (keep) s.mine.delete(keep.toString());
  await closeMine(s, null);
  if (s.disabled) await restoreLimit(s.restore === undefined ? null : s.restore);
}

function activate(ctx) {
  context = ctx;
  const pending = ctx.globalState.get(PENDING);
  if (pending) restoreLimit(pending.value);
}

module.exports = { activate, show, end };
