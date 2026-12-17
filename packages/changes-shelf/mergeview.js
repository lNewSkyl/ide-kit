const vscode = require('vscode');
const path = require('path');
const { merge3, splitText } = require('./merge3');
const highlight = require('./highlight');

let context;
const panels = new Map();

function editorConfig() {
  const ed = vscode.workspace.getConfiguration('editor');
  const fontSize = ed.get('fontSize') || 13;
  const lh = ed.get('lineHeight') || 0;
  const lineHeight = lh > 8 ? lh : lh > 0 ? Math.round(lh * fontSize) : Math.round(fontSize * 1.5);
  return { fontFamily: ed.get('fontFamily') || 'monospace', fontSize, lineHeight, tabSize: ed.get('tabSize') || 2 };
}

function html(webview, nonce) {
  const media = (f) => webview.asWebviewUri(vscode.Uri.file(path.join(context.extensionPath, 'media', f)));
  const codicon = webview.asWebviewUri(vscode.Uri.file(path.join(vscode.env.appRoot, 'out', 'media', 'codicon.ttf')));
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; font-src ${webview.cspSource}; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<link rel="stylesheet" href="${media('merge.css')}">
<style>@font-face{font-family:codicon;src:url(${codicon}) format('truetype')}</style>
</head><body>
<div id="toolbar">
  <button id="acceptLeft" class="tb"></button>
  <span class="grow"></span>
  <button id="prev" class="tb" title="Previous Change (Shift+F7)">Prev</button>
  <button id="next" class="tb" title="Next Change (F7)">Next</button>
  <button id="nonConflicting" class="tb">Apply Non-Conflicting</button>
  <button id="reset" class="tb">Reset</button>
  <span id="counter"></span>
  <span class="grow"></span>
  <button id="acceptRight" class="tb"></button>
</div>
<div id="heads"><div id="hLeft" class="head"></div><div class="hgap"></div><div id="hRes" class="head">Result</div><div class="hgap"></div><div id="hRight" class="head"></div></div>
<div id="main">
  <div id="left" class="pane"><div class="content"><div class="gut"></div><div class="code"></div></div></div>
  <div id="stripL" class="strip"><canvas></canvas><div class="acts"></div></div>
  <div id="result" class="pane"><div class="content"><div class="gut"></div><div class="code"></div><textarea spellcheck="false" autocomplete="off" autocapitalize="off" wrap="off"></textarea></div></div>
  <div id="stripR" class="strip"><canvas></canvas><div class="acts"></div></div>
  <div id="right" class="pane"><div class="content"><div class="gut"></div><div class="code"></div></div></div>
</div>
<div id="footer"><span id="info"></span><span class="grow"></span><button id="apply" class="primary">Apply</button><button id="abort" class="secondary">Abort</button></div>
<script nonce="${nonce}" src="${media('merge.js')}"></script>
</body></html>`;
}

async function open({ rel, base, ours, theirs, left, right, onApply }) {
  const key = rel;
  const existing = panels.get(key);
  if (existing) { existing.reveal(vscode.ViewColumn.Active); return; }
  const fileUri = vscode.Uri.file(path.join(vscode.workspace.workspaceFolders[0].uri.fsPath, rel));
  const model = merge3(base, ours, theirs);
  const panel = vscode.window.createWebviewPanel('ideKit.merge', `Merge: ${path.basename(rel)}`, vscode.ViewColumn.Active, {
    enableScripts: true,
    retainContextWhenHidden: true,
    localResourceRoots: [vscode.Uri.file(path.join(context.extensionPath, 'media')), vscode.Uri.file(path.join(vscode.env.appRoot, 'out', 'media'))],
  });
  panel.iconPath = new vscode.ThemeIcon('git-merge');
  panels.set(key, panel);
  let finished = false;
  panel.onDidDispose(() => panels.delete(key));
  const nonce = String(Math.random()).slice(2);
  const scopeP = highlight.scopeFor(fileUri);
  const finish = async (text) => {
    if (finished) return;
    finished = true;
    try {
      await onApply(text);
      panel.dispose();
    } catch (e) {
      finished = false;
      vscode.window.showErrorMessage(`Merge of ${rel} failed: ${e.message}`);
    }
  };
  panel.webview.onDidReceiveMessage(async (m) => {
    try {
      if (m.type === 'ready') {
        const scope = await scopeP;
        const theme = highlight.currentTheme();
        const [tOurs, tTheirs] = await Promise.all([highlight.tokenize(splitText(ours).lines.join('\n'), scope), highlight.tokenize(splitText(theirs).lines.join('\n'), scope)]);
        panel.webview.postMessage({
          type: 'init',
          file: rel,
          segments: model.segments,
          eol: model.eol,
          finalNewline: model.finalNewline,
          left: left.desc ? `${left.title} (${left.desc})` : left.title,
          right: right.desc ? `${right.title} (${right.desc})` : right.title,
          leftShort: left.title,
          rightShort: right.title,
          config: { ...editorConfig(), fg: theme.fg, bg: theme.bg },
          tokens: { ours: tOurs, theirs: tTheirs },
        });
      }
      if (m.type === 'tokenize') {
        const tokens = await highlight.tokenize(m.text, await scopeP);
        panel.webview.postMessage({ type: 'tokens', id: m.id, tokens });
      }
      if (m.type === 'apply') {
        if (m.unresolved) {
          const ok = await vscode.window.showWarningMessage(`${m.unresolved} change${m.unresolved === 1 ? ' is' : 's are'} not resolved in ${path.basename(rel)}.`, { modal: true, detail: 'The Result is saved as it is now. Unresolved changes keep the text shown in the Result.' }, 'Apply Anyway');
          if (!ok) return;
        }
        await finish(m.text);
      }
      if (m.type === 'acceptSide') {
        await finish(m.side === 'left' ? ours : theirs);
      }
      if (m.type === 'abort') {
        if (m.dirty) {
          const ok = await vscode.window.showWarningMessage(`Discard the merge of ${path.basename(rel)}?`, { modal: true, detail: 'The file stays as it is, with its conflicts.' }, 'Discard');
          if (!ok) return;
        }
        panel.dispose();
      }
    } catch (e) {
      vscode.window.showErrorMessage(e.message);
    }
  });
  panel.webview.html = html(panel.webview, nonce);
}

function enabled() {
  return vscode.workspace.getConfiguration('ideKit.changes').get('mergeEditor', 'ide-kit') === 'ide-kit';
}

function isOpen(rel) {
  return panels.has(rel);
}

function activate(ctx) {
  context = ctx;
  highlight.activate(ctx);
}

module.exports = { activate, open, enabled, isOpen };
