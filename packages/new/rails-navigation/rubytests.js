const vscode = require('vscode');

let busy = false;

const isTest = (uri) => /_(spec|test)\.rb$/.test(uri.fsPath);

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
  if (busy) return;
  const ext = vscode.extensions.getExtension('Shopify.ruby-lsp');
  if (!ext || !ext.isActive) return;
  busy = true;
  try {
    const ids = (await vscode.commands.executeCommand('vscode.testing.getControllersWithTests')) || [];
    if (!ids.includes('rubyTests')) {
      await vscode.commands.executeCommand('testing.refreshTests');
      await new Promise((r) => setTimeout(r, 500));
      await reattach();
    }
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
