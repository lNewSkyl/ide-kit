const vscode = require('vscode');

const SLIM_TAG = /^([a-zA-Z][\w:-]*)?((?:[.#][\w-]+)*)(?=[\s=(\[{:\/>]|$)/;
const HAML_TAG = /^(?:%([\w:-]+))?((?:[.#][\w-]+)*)(?=[\s=({\[\/<>&!~]|$)/;
const SLIM_SKIP = /^(-|=|==|\||'|\/|!|doctype\b|javascript:|css:|ruby:|markdown:|plain:)/;

function parseTag(lang, text) {
  if (lang === 'slim') {
    if (SLIM_SKIP.test(text)) return null;
    const m = text.match(SLIM_TAG);
    if (!m || (!m[1] && !m[2])) return null;
    return build(m[1] || 'div', m[2], text);
  }
  if (!/^[%.#]/.test(text)) return null;
  const m = text.match(HAML_TAG);
  if (!m || (!m[1] && !m[2])) return null;
  return build(m[1] || 'div', m[2], text);
}

function build(tag, shorthand, text) {
  let id = (shorthand.match(/#([\w-]+)/) || [])[1];
  if (!id) id = (text.match(/\bid\s*[=:]\s*['"]([\w-]+)['"]/) || text.match(/\bid:\s*['"]([\w-]+)['"]/) || [])[1];
  const classes = (shorthand.match(/\.[\w-]+/g) || []).join('');
  return { name: id ? `${tag}#${id}` : tag, detail: classes };
}

function provide(document) {
  const lang = document.languageId;
  const roots = [];
  const stack = [];
  const lines = document.lineCount;
  let filterIndent = null;
  let continued = false;
  let depth = 0;
  for (let i = 0; i < lines; i++) {
    const raw = document.lineAt(i).text;
    if (!raw.trim()) continue;
    const wasContinued = continued || depth > 0;
    const bare = raw.replace(/(['"])(?:\\.|(?!\1).)*\1/g, '""');
    depth = Math.max(0, depth + (bare.match(/[(\[{]/g) || []).length - (bare.match(/[)\]}]/g) || []).length);
    continued = /[,\\|]\s*$/.test(raw) && !/\bdo\s*(\|[^|]*\|)?\s*$/.test(raw);
    if (wasContinued) {
      for (const s of stack) s.last = i;
      continue;
    }
    const indent = raw.search(/\S/);
    if (filterIndent !== null) {
      if (indent > filterIndent) {
        for (const s of stack) s.last = i;
        continue;
      }
      filterIndent = null;
    }
    const text = raw.slice(indent);
    if (/^[\w-]*:\s*$/.test(text) || /^:\w+/.test(text)) filterIndent = indent;
    while (stack.length && stack[stack.length - 1].indent >= indent) {
      const done = stack.pop();
      done.symbol.range = new vscode.Range(done.symbol.range.start, document.lineAt(done.last).range.end);
    }
    for (const s of stack) s.last = i;
    const tag = parseTag(lang, text);
    if (!tag) continue;
    const line = document.lineAt(i).range;
    const symbol = new vscode.DocumentSymbol(tag.name, tag.detail, vscode.SymbolKind.Field, line, new vscode.Range(i, indent, i, raw.length));
    (stack.length ? stack[stack.length - 1].symbol.children : roots).push(symbol);
    stack.push({ indent, symbol, last: i });
  }
  while (stack.length) {
    const done = stack.pop();
    done.symbol.range = new vscode.Range(done.symbol.range.start, document.lineAt(done.last).range.end);
  }
  return roots;
}

function activate(context) {
  context.subscriptions.push(
    vscode.languages.registerDocumentSymbolProvider([{ language: 'slim' }, { language: 'haml' }], { provideDocumentSymbols: provide }, { label: 'Tags' }),
  );
}

module.exports = { activate, provide };
