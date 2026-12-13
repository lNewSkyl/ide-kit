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
  const ed = vscode.window.activeTextEditor;
  const s = { before: openKeys(), mine: new Set(), disabled: false, restore: undefined, last: null, click: null };
  s.origin = ed ? { uri: ed.document.uri, sel: ed.selection, column: ed.viewColumn } : null;
  s.watch = vscode.window.onDidChangeTextEditorSelection((e) => {
    if (e.kind === vscode.TextEditorSelectionChangeKind.Mouse) s.click = { key: e.textEditor.document.uri.toString(), at: Date.now() };
  });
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
  s.last = key;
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

function clickedInto(s) {
  const hit = () => !!s.click && s.click.key === s.last && Date.now() - s.click.at < 600;
  if (!s.last) return Promise.resolve(false);
  if (hit()) return Promise.resolve(true);
  return new Promise((resolve) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (hit()) { clearInterval(timer); resolve(true); }
      else if (Date.now() - started > 400) { clearInterval(timer); resolve(false); }
    }, 25);
  });
}

async function end(keep) {
  const s = session;
  if (!s) return 'none';
  session = null;
  await s.ready;
  let result = keep ? 'accept' : 'back';
  if (!keep && await clickedInto(s)) {
    result = 'stay';
    s.mine.delete(s.last);
    try { await vscode.commands.executeCommand('workbench.action.keepEditor'); } catch {}
  }
  s.watch.dispose();
  if (keep) s.mine.delete(keep.toString());
  await closeMine(s, null);
  if (result === 'back' && s.last && s.origin) {
    try {
      const ed = await vscode.window.showTextDocument(s.origin.uri, { preview: false, viewColumn: s.origin.column, selection: s.origin.sel });
      ed.revealRange(s.origin.sel, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    } catch {}
  }
  if (s.disabled) await restoreLimit(s.restore === undefined ? null : s.restore);
  return result;
}

function activate(ctx) {
  context = ctx;
  const pending = ctx.globalState.get(PENDING);
  if (pending) restoreLimit(pending.value);
}

module.exports = { activate, show, end };
