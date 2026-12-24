const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

let context;
let hlPromise = null;
let grammarIndex = null;
const loadedScopes = new Set();
let themeKey = null;

function parsePlist(xml) {
  const re = /<(\/?)(dict|array|key|string|integer|real|true|false|data|date)(\s*\/)?>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<\/?plist[^>]*>/g;
  const unesc = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16))).replace(/&amp;/g, '&');
  const stack = [];
  let root;
  let key = null;
  let textStart = 0;
  const put = (v) => {
    const top = stack[stack.length - 1];
    if (!top) { root = v; return; }
    if (Array.isArray(top.v)) top.v.push(v);
    else { top.v[top.key] = v; top.key = null; }
  };
  let m;
  while ((m = re.exec(xml))) {
    const [, close, tag, selfClose] = m;
    if (!tag) continue;
    if (selfClose) {
      if (tag === 'true') put(true);
      else if (tag === 'false') put(false);
      else if (tag === 'string') put('');
      else if (tag === 'dict') put({});
      else if (tag === 'array') put([]);
      continue;
    }
    if (!close) {
      if (tag === 'dict' || tag === 'array') stack.push({ v: tag === 'dict' ? {} : [], key: null });
      textStart = re.lastIndex;
      continue;
    }
    const text = xml.slice(textStart, m.index);
    if (tag === 'dict' || tag === 'array') { const done = stack.pop(); put(done.v); }
    else if (tag === 'key') stack[stack.length - 1].key = unesc(text);
    else if (tag === 'string' || tag === 'data' || tag === 'date') put(unesc(text));
    else if (tag === 'integer') put(parseInt(text, 10));
    else if (tag === 'real') put(parseFloat(text));
    key = null;
  }
  return root;
}

function readGrammar(file) {
  if (/\.json$/i.test(file)) return readJson(file);
  return parsePlist(fs.readFileSync(file, 'utf8'));
}

function readJson(file) {
  const text = fs.readFileSync(file, 'utf8');
  try { return JSON.parse(text); } catch {}
  return JSON.parse(text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"'])\/\/.*$/gm, '$1').replace(/,(\s*[}\]])/g, '$1'));
}

function index() {
  if (grammarIndex) return grammarIndex;
  const byScope = new Map();
  const byLang = new Map();
  const injections = [];
  for (const ext of vscode.extensions.all) {
    const grammars = (ext.packageJSON.contributes && ext.packageJSON.contributes.grammars) || [];
    for (const g of grammars) {
      if (!g.scopeName || !g.path || !/\.(json|tmLanguage|plist)$/i.test(g.path)) continue;
      const file = path.join(ext.extensionPath, g.path);
      // As in the editor: an extension installed later replaces the grammar that came with it.
      byScope.set(g.scopeName, { file, injectTo: g.injectTo || [] });
      if (g.language) byLang.set(g.language, g.scopeName);
      if (g.injectTo && g.injectTo.length) injections.push({ scope: g.scopeName, injectTo: g.injectTo });
    }
  }
  grammarIndex = { byScope, byLang, injections };
  return grammarIndex;
}

function referencedScopes(grammar) {
  const out = new Set();
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    for (const [k, v] of Object.entries(o)) {
      if (k === 'include' && typeof v === 'string' && !v.startsWith('#') && !v.startsWith('$')) out.add(v.split('#')[0]);
      else walk(v);
    }
  };
  walk(grammar);
  return out;
}

async function highlighter() {
  if (!hlPromise) {
    hlPromise = (async () => {
      const media = path.join(context.extensionPath, 'media');
      const shiki = require(path.join(media, 'shiki.js'));
      const engine = await shiki.engine(media);
      return shiki.createHighlighterCore({ engine, themes: [], langs: [] });
    })();
  }
  return hlPromise;
}

async function loadScope(hl, scope, seen = new Set()) {
  if (loadedScopes.has(scope) || seen.has(scope)) return loadedScopes.has(scope);
  seen.add(scope);
  const { byScope, injections } = index();
  const entry = byScope.get(scope);
  if (!entry) return false;
  let grammar;
  try { grammar = readGrammar(entry.file); } catch { return false; }
  for (const dep of referencedScopes(grammar)) if (dep !== scope) await loadScope(hl, dep, seen);
  const reg = { ...grammar, name: scope, scopeName: scope };
  if (entry.injectTo.length) reg.injectTo = entry.injectTo;
  try { await hl.loadLanguage(reg); } catch { return false; }
  loadedScopes.add(scope);
  for (const inj of injections) if (inj.injectTo.includes(scope)) await loadScope(hl, inj.scope, seen);
  return true;
}

function themeFile(name) {
  for (const ext of vscode.extensions.all) {
    const themes = (ext.packageJSON.contributes && ext.packageJSON.contributes.themes) || [];
    const t = themes.find((x) => x.id === name || x.label === name);
    if (t) return path.join(ext.extensionPath, t.path);
  }
  return null;
}

function loadThemeFile(file) {
  const t = readJson(file);
  let colors = {};
  let tokenColors = [];
  let semantic = {};
  if (t.include) {
    try { const parent = loadThemeFile(path.join(path.dirname(file), t.include)); colors = parent.colors; tokenColors = parent.tokenColors; semantic = parent.semantic; } catch {}
  }
  colors = { ...colors, ...(t.colors || {}) };
  if (Array.isArray(t.tokenColors)) tokenColors = [...tokenColors, ...t.tokenColors];
  semantic = { enabled: t.semanticHighlighting ?? semantic.enabled, rules: { ...semantic.rules, ...(t.semanticTokenColors || {}) } };
  return { colors, tokenColors, semantic, type: t.type };
}

const SHORTHAND = {
  comments: ['comment', 'punctuation.definition.comment'],
  strings: ['string'],
  keywords: ['keyword', 'keyword.control', 'storage.modifier', 'storage.type'],
  numbers: ['constant.numeric'],
  types: ['entity.name.type', 'entity.name.class', 'support.type', 'support.class'],
  functions: ['entity.name.function', 'support.function'],
  variables: ['variable', 'entity.name.variable'],
};

function customRules(block) {
  if (!block) return [];
  const rules = [];
  for (const [k, scopes] of Object.entries(SHORTHAND)) {
    const v = block[k];
    if (!v) continue;
    rules.push({ scope: scopes, settings: typeof v === 'string' ? { foreground: v } : v });
  }
  if (Array.isArray(block.textMateRules)) rules.push(...block.textMateRules);
  return rules;
}

/** The name of the theme in use, also when the editor follows the light and dark of the system. */
function themeName() {
  const { kind } = vscode.window.activeColorTheme, light = kind === vscode.ColorThemeKind.Light || kind === vscode.ColorThemeKind.HighContrastLight;
  const w = vscode.workspace.getConfiguration('workbench');
  return (vscode.workspace.getConfiguration('window').get('autoDetectColorScheme') && w.get(light ? 'preferredLightColorTheme' : 'preferredDarkColorTheme')) || w.get('colorTheme');
}

/** A setting with parts for single themes, `"[One Dark*][Monokai]": {}`: the common part first, then those for this theme. */
function forTheme(setting, name) {
  const fits = (key) => /^(\[[^\]]+\])+$/.test(key) && key.slice(1, -1).split('][').some((x) => new RegExp(`^${x.split('*').map((y) => y.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`).test(name));
  return [setting, ...Object.keys(setting).filter(fits).map((key) => setting[key])];
}

function currentTheme() {
  const name = themeName();
  const file = themeFile(name);
  let base = { colors: {}, tokenColors: [], semantic: {}, type: 'dark' };
  if (file) { try { base = loadThemeFile(file); } catch {} }
  const editor = vscode.workspace.getConfiguration('editor');
  const colors = Object.assign({}, base.colors, ...forTheme(vscode.workspace.getConfiguration('workbench').get('colorCustomizations') || {}, name));
  const tokenColors = [...base.tokenColors, ...forTheme(editor.get('tokenColorCustomizations') || {}, name).flatMap(customRules)];
  const own = forTheme(editor.get('semanticTokenColorCustomizations') || {}, name);
  const semantic = { enabled: own.map((x) => x.enabled).filter((x) => x !== undefined).at(-1) ?? !!base.semantic.enabled, rules: [base.semantic.rules || {}, ...own.map((x) => x.rules || {})] };
  const fg = colors['editor.foreground'] || '#bbbbbb';
  const bg = colors['editor.background'] || '#282c34';
  return { name: 'ide-kit-merge', type: base.type === 'light' ? 'light' : 'dark', colors, fg, bg, semantic, tokenColors: [{ settings: { foreground: fg, background: bg } }, ...tokenColors] };
}

async function scopeFor(uri) {
  let lang = null;
  try { lang = (await vscode.workspace.openTextDocument(uri)).languageId; } catch {}
  return lang ? scopeOf(lang) : null;
}

const scopeOf = (lang) => index().byLang.get(lang) || null;

/** Lines of `[text, color, style]`. With `scopes`, each piece also has the names the grammar gives it. */
async function tokenize(text, scope, { scopes = false } = {}) {
  const lines = text.split(/\r?\n/);
  if (!scope) return lines.map((l) => [[l, '', 0]]);
  const hl = await highlighter();
  const theme = currentTheme();
  const key = JSON.stringify(theme.tokenColors) + theme.fg;
  if (themeKey !== key) { await hl.loadTheme(theme); themeKey = key; }
  if (!(await loadScope(hl, scope))) return lines.map((l) => [[l, '', 0]]);
  try {
    const res = hl.codeToTokensBase(text, { lang: scope, theme: 'ide-kit-merge', includeExplanation: scopes && 'scopeName' });
    if (scopes) return res.map((line) => line.flatMap((t) => t.explanation.map((x) => [x.content, t.color || '', t.fontStyle || 0, x.scopes.map((y) => y.scopeName)])));
    return res.map((line) => line.map((t) => [t.content, t.color || '', t.fontStyle || 0]));
  } catch {
    return lines.map((l) => [[l, '', 0]]);
  }
}

function reset() {
  grammarIndex = null;
  themeKey = null;
}

function activate(ctx) {
  context = ctx;
  ctx.subscriptions.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration('workbench.colorTheme') || e.affectsConfiguration('editor.tokenColorCustomizations')) themeKey = null;
  }), vscode.extensions.onDidChange(reset));
}

module.exports = { activate, tokenize, scopeFor, scopeOf, currentTheme };
