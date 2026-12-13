const vscode = require('vscode');

const legend = new vscode.SemanticTokensLegend(['variable'], []);
const KEYWORDS = new Set(['if', 'unless', 'else', 'elsif', 'end', 'do', 'while', 'until', 'and', 'or', 'not', 'then', 'case', 'when', 'in', 'return', 'nil', 'true', 'false', 'self', 'yield', 'super', 'begin', 'rescue', 'ensure', 'def', 'class', 'module']);
const ASSIGN = /(?<![.@$:\w])([a-z_][A-Za-z0-9_]*)\s*(?:=(?![=~>])|\|\|=|&&=|\+=|-=)/g;
const IDENT = /(?<![.@$:\w])[a-z_][A-Za-z0-9_]*(?![\w?!(]|:(?!:))/g;

function maskStrings(text) {
  return text
    .replace(/'(?:\\.|[^'\\])*'/g, (s) => ' '.repeat(s.length))
    .replace(/"(?:\\.|[^"\\])*"/g, (s) => (s.includes('#{') ? s : ' '.repeat(s.length)));
}

function interpolations(line, row, out) {
  let i = line.indexOf('#{');
  while (i !== -1) {
    let depth = 1;
    let j = i + 2;
    while (j < line.length && depth > 0) {
      if (line[j] === '{') depth++;
      else if (line[j] === '}') depth--;
      j++;
    }
    out.push([row, i + 2, depth === 0 ? j - 1 : j]);
    i = line.indexOf('#{', j);
  }
}

function hamlRegions(lines) {
  const out = [];
  let filterIndent = -1;
  let filterRuby = false;
  let continuing = false;
  lines.forEach((line, row) => {
    const indent = line.search(/\S/);
    if (indent === -1) return;
    if (filterIndent >= 0 && indent > filterIndent) {
      if (filterRuby) out.push([row, 0, line.length]);
      else interpolations(line, row, out);
      return;
    }
    filterIndent = -1;
    if (continuing) {
      out.push([row, 0, line.length]);
      continuing = /[,(\[]\s*$/.test(line);
      return;
    }
    const filter = line.match(/^(\s*):(\w+)\s*$/);
    if (filter) {
      filterIndent = indent;
      filterRuby = filter[2] === 'ruby';
      return;
    }
    if (/^\s*-#/.test(line) || /^\s*\//.test(line)) return;
    const code = line.match(/^(\s*(?:-|==?|!=|&=|~))/);
    if (code) {
      out.push([row, code[1].length, line.length]);
      continuing = /[,(\[]\s*$/.test(line);
      return;
    }
    const tag = line.match(/^\s*(?:%[-\w:]+|[.#][-\w]+)(?:[.#][-\w]+)*/);
    if (tag && /^[{(\[=!&~]/.test(line.slice(tag[0].length))) {
      out.push([row, tag[0].length, line.length]);
      continuing = /[,(\[]\s*$/.test(line);
      return;
    }
    interpolations(line, row, out);
  });
  return out;
}

function slimRegions(lines) {
  const out = [];
  let filterIndent = -1;
  let filterRuby = false;
  let continuing = false;
  lines.forEach((line, row) => {
    const indent = line.search(/\S/);
    if (indent === -1) return;
    if (filterIndent >= 0 && indent > filterIndent) {
      if (filterRuby) out.push([row, 0, line.length]);
      else interpolations(line, row, out);
      return;
    }
    filterIndent = -1;
    if (continuing) {
      out.push([row, 0, line.length]);
      continuing = /[,\\]\s*$/.test(line);
      return;
    }
    const filter = line.match(/^(\s*)([a-z]+):\s*$/);
    if (filter) {
      filterIndent = indent;
      filterRuby = filter[2] === 'ruby';
      return;
    }
    if (/^\s*\//.test(line)) return;
    const code = line.match(/^(\s*(?:-|==?'?))/);
    if (code) {
      out.push([row, code[1].length, line.length]);
      continuing = /[,\\]\s*$/.test(line);
      return;
    }
    if (/^\s*[|']/.test(line)) {
      interpolations(line, row, out);
      return;
    }
    const tag = line.match(/^\s*(?:[a-z][\w:-]*|[.#][-\w]+)(?:[.#][-\w]+)*/);
    if (tag) {
      const rest = line.slice(tag[0].length);
      const output = rest.match(/^(.*?\s|)(==?'?)\s/);
      if (output && !/['"]$/.test(output[1].trim())) {
        out.push([row, tag[0].length + output[0].length, line.length]);
        continuing = /[,\\]\s*$/.test(line);
      }
      const attrs = output ? rest.slice(0, output[1].length) : rest;
      const attr = /[\w:-]+=(?!['"])(\S+)/g;
      let m;
      while ((m = attr.exec(attrs))) {
        const start = tag[0].length + m.index + m[0].length - m[1].length;
        out.push([row, start, start + m[1].length]);
      }
      if (!output) interpolations(line, row, out);
    }
  });
  return out;
}

function erbRegions(text) {
  const out = [];
  const re = /<%(?!#)(?:={1,2}|-)?([\s\S]*?)-?%>/g;
  let m;
  const lineStarts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') lineStarts.push(i + 1);
  const pos = (offset) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return [lo, offset - lineStarts[lo]];
  };
  while ((m = re.exec(text))) {
    const start = m.index + m[0].indexOf(m[1], 2);
    const end = start + m[1].length;
    const [r1, c1] = pos(start);
    const [r2, c2] = pos(end);
    for (let r = r1; r <= r2; r++) {
      const from = r === r1 ? c1 : 0;
      const to = r === r2 ? c2 : lineStarts[r + 1] - 1 - lineStarts[r];
      out.push([r, from, to]);
    }
  }
  return out;
}

function provide(document) {
  const text = document.getText();
  const lines = text.split(/\r?\n/);
  const lang = document.languageId;
  const regions = lang === 'haml' ? hamlRegions(lines) : lang === 'slim' ? slimRegions(lines) : erbRegions(text);
  const chunks = regions.map(([row, from, to]) => [row, from, maskStrings(lines[row].slice(from, to))]);
  const names = new Set();
  for (const [, , chunk] of chunks) {
    for (const m of chunk.matchAll(ASSIGN)) if (!KEYWORDS.has(m[1])) names.add(m[1]);
  }
  const builder = new vscode.SemanticTokensBuilder(legend);
  if (names.size === 0) return builder.build();
  const tokens = [];
  for (const [row, from, chunk] of chunks) {
    for (const m of chunk.matchAll(IDENT)) {
      if (names.has(m[0])) tokens.push([row, from + m.index, m[0].length]);
    }
  }
  tokens.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let last = [-1, -1];
  for (const [row, col, len] of tokens) {
    if (row === last[0] && col < last[1]) continue;
    builder.push(row, col, len, 0, 0);
    last = [row, col + len];
  }
  return builder.build();
}

async function selectInGitLog(arg) {
  const { root, out } = require('./gitutil');
  const editor = vscode.window.activeTextEditor;
  const uri = (arg && arg.uri) || (editor && editor.document.uri);
  const line = arg && arg.lineNumber ? arg.lineNumber : editor ? editor.selection.active.line + 1 : 1;
  const repoPath = root();
  if (!uri || !repoPath) return;
  let sha;
  try {
    const raw = await out(['blame', '-L', `${line},${line}`, '--porcelain', '--', uri.fsPath]);
    sha = raw.split(' ')[0];
  } catch (e) {
    vscode.window.showWarningMessage(`Git blame failed: ${e.message}`);
    return;
  }
  if (!sha || /^0+$/.test(sha)) {
    vscode.window.showInformationMessage('This line is not committed yet.');
    return;
  }
  await vscode.commands.executeCommand('gitlens.showInCommitGraph', { ref: { refType: 'revision', repoPath, ref: sha, sha, name: sha.slice(0, 7) } });
}

function activate(context) {
  require('./i18n').activate(context);
  require('./hamllint').activate(context);
  require('./symbols').activate(context);
  require('./findinfiles').activate(context);
  require('./branches').activate(context);
  require('./shelf').activate(context);
  require('./changes').activate(context);
  require('./conflicts').activate(context);
  require('./testcolors').activate(context);
  require('./rubytests').activate(context);
  require('./related').activate(context);
  require('./update').activate(context);
  require('./trim').activate(context);
  require('./usages').activate(context);
  require('./navigate').activate(context);
  require('./previewtabs').activate(context);
  require('./projecticons').activate(context);
  require('./uipatch').activate(context);
  require('./crumbs').activate(context);
  require('./gotofile').activate(context);
  context.subscriptions.push(
    vscode.commands.registerCommand('rubymineViews.annotateBlame', (arg) => vscode.commands.executeCommand('gitlens.toggleFileBlame', arg && arg.uri ? arg.uri : undefined)),
    vscode.commands.registerCommand('rubymineViews.closeAnnotations', () => vscode.commands.executeCommand('gitlens.clearFileAnnotations')),
    vscode.commands.registerCommand('rubymineViews.selectInGitLog', selectInGitLog),
  );
  const selector = ['haml', 'slim', 'js-erb'].map((language) => ({ language }));
  context.subscriptions.push(
    vscode.languages.registerDocumentSemanticTokensProvider(selector, { provideDocumentSemanticTokens: provide }, legend)
  );
}

module.exports = { activate, deactivate() {} };
