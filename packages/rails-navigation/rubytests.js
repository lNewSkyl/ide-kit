const vscode = require('vscode');

// Ruby LSP can miss the first request for its tests. A project where it has none is not asked again and again.
const TRIES = 3;
let asked = 0;
let busy = false;

const isTest = (uri) => /_(spec|test)\.rb$/.test(uri.fsPath);

async function found() {
  const ids = await vscode.commands.executeCommand('vscode.testing.getControllersWithTests');
  return (ids || []).includes('rubyTests');
}

/** The run icons of an open file appear when its editor is opened again. */
async function reattach() {
  for (const ed of vscode.window.visibleTextEditors) {
    if (!isTest(ed.document.uri) || !ed.viewColumn) continue;
    const group = vscode.window.tabGroups.all.find((g) => g.viewColumn === ed.viewColumn);
    const other = group && group.tabs.find((t) => t.input instanceof vscode.TabInputText && t.input.uri.toString() !== ed.document.uri.toString());
    if (!other) continue;
    const { selection, viewColumn, document } = ed;
    await vscode.window.showTextDocument(other.input.uri, { viewColumn, preserveFocus: true, preview: false });
    await vscode.window.showTextDocument(document, { viewColumn, preserveFocus: true, preview: false, selection });
  }
}

async function ensure() {
  if (busy || asked >= TRIES) return;
  // Then the specs are run by this extension, see rspec.js.
  if ((vscode.workspace.getConfiguration('rubyLsp').get('featureFlags') || {}).fullTestDiscovery === false) return;
  const ext = vscode.extensions.getExtension('Shopify.ruby-lsp');
  if (!ext || !ext.isActive) return;
  busy = true;
  try {
    if (await found()) { asked = TRIES; return; }
    asked += 1;
    await vscode.commands.executeCommand('testing.refreshTests');
    await new Promise((r) => setTimeout(r, 500));
    // Shows the neighbor tab for a moment, so only once and only when there is something to draw.
    if (await found()) { asked = TRIES; await reattach(); }
  } catch {
  } finally {
    busy = false;
  }
}

function activate(context) {
  let tries = 0;
  const timer = setInterval(() => {
    tries += 1;
    const ext = vscode.extensions.getExtension('Shopify.ruby-lsp');
    if (!ext || tries > 200) return clearInterval(timer);
    if (ext.isActive) { clearInterval(timer); ensure(); }
  }, 3000);
  context.subscriptions.push(
    { dispose: () => clearInterval(timer) },
    vscode.window.onDidChangeActiveTextEditor((ed) => { if (ed && isTest(ed.document.uri)) ensure(); }),
  );
}

module.exports = { activate };
