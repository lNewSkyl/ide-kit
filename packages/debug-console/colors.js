const vscode = require('vscode');
const highlight = require('./highlight');

/** The colors of the code as the editor shows them: the grammar, then what the language server knows, then the brackets, then the Highlight extension. */

/** Ruby LSP leaves these names to the grammar. */
const RUBY_OWN = new Set(`__callee__ __dir__ __method__ abort alias_method ancestors append_features at_exit attr attr_accessor attr_reader attr_writer autoload autoload? binding block_given? caller caller_locations catch check_primary_source_safety class class_eval class_exec class_variable_defined? class_variable_get class_variable_set class_variables clone const_added const_defined? const_get const_missing const_set const_source_location constants define_method define_singleton_method dependencies deprecate_constant display dup enum_for env eql? eval eval_gemfile exec exit exit! extend extend_object extended fail fork format freeze frozen? gem gemfile gemspec gemspecs gets git git_source github global_variables group hash include include? included included_modules initialize initialize_clone inspect install_if instance_method instance_methods instance_of? instance_variable_defined? instance_variable_get instance_variable_set instance_variables is_a? iterator? itself kind_of? lambda load local_variables lockfile lockfile_path loop method method_added method_defined? method_missing method_removed method_undefined methods module_eval module_exec module_function name nil? object_id open p path platform platforms plugin pp prepend prepend_features prepended pretty_inspect pretty_print pretty_print_cycle print printf private private_class_method private_constant private_instance_methods private_method_defined? private_methods proc protected protected_instance_methods protected_method_defined? protected_methods public public_class_method public_constant public_instance_method public_instance_methods public_method public_method_defined? public_methods public_send putc puts raise rand readline readlines refine refinements remove_class_variable remove_const remove_instance_variable remove_method require require_relative respond_to? ruby2_keywords select send set_temporary_name set_trace_func singleton_class singleton_class? singleton_method singleton_methods sleep source spawn sprintf srand syscall system tap test then throw to_definition to_enum to_s trace_var trap undef_method undefined_instance_methods untrace_var using warn yield_self`.split(' '));
const RUBY_WORDS = new Set('__FILE__ __LINE__ __ENCODING__ alias and begin BEGIN break case defined? do else elsif end END ensure false for if in module next nil not or redo rescue retry return self super then true undef unless until when while yield def class it'.split(' '));

/** Where the editor takes a color from when no rule of the theme names the kind. */
const DEFAULTS = {
  comment: ['comment'], string: ['string'], keyword: ['keyword.control'], number: ['constant.numeric'], regexp: ['constant.regexp'], operator: ['keyword.operator'], namespace: ['entity.name.namespace'],
  type: ['entity.name.type', 'support.type'], struct: ['entity.name.type.struct'], class: ['entity.name.type.class', 'support.class'], interface: ['entity.name.type.interface'], enum: ['entity.name.type.enum'], typeParameter: ['entity.name.type.parameter'],
  function: ['entity.name.function', 'support.function'], method: ['entity.name.function.member', 'support.function'], macro: ['entity.name.function.preprocessor'], variable: ['variable.other.readwrite', 'entity.name.variable'], parameter: ['variable.parameter'],
  property: ['variable.other.property'], enumMember: ['variable.other.enummember'], event: ['variable.other.event'], decorator: ['entity.name.decorator', 'entity.name.function'],
  'variable.readonly': ['variable.other.constant'], 'property.readonly': ['variable.other.constant.property'], 'type.defaultLibrary': ['support.type'], 'class.defaultLibrary': ['support.class'], 'interface.defaultLibrary': ['support.class'],
  'variable.defaultLibrary': ['support.variable', 'support.other.variable'], 'variable.defaultLibrary.readonly': ['support.constant'], 'property.defaultLibrary': ['support.variable.property'], 'property.defaultLibrary.readonly': ['support.constant.property'], 'function.defaultLibrary': ['support.function'], 'method.defaultLibrary': ['support.function'],
};
const BRACKETS = { dark: ['#ffd700', '#da70d6', '#179fff'], light: ['#0431fa', '#319331', '#7b3814'] };

/** How well a selector such as `variable.readonly:ruby` fits, or -1. */
function fit(selector, { type, modifiers }, language) {
  const [rest, own] = selector.split(':'), [kind, ...wanted] = rest.split('.');
  if ((own && own !== language) || (kind !== '*' && kind !== type) || wanted.some((m) => !modifiers.includes(m))) return -1;
  return (own ? 10 : 0) + (kind === '*' ? 0 : 100) + wanted.length * 100;
}

function ofScopes(theme, names) {
  for (const name of names) {
    const best = {}, most = {};
    for (const { scope, settings } of theme.tokenColors) {
      for (const one of (Array.isArray(scope) ? scope : (scope || '').split(',')).map((x) => x.trim())) {
        if (!one || (name !== one && !name.startsWith(`${one}.`))) continue;
        for (const k of ['foreground', 'fontStyle']) if (settings[k] !== undefined && one.length >= (most[k] ?? 0)) { best[k] = settings[k]; most[k] = one.length; }
      }
    }
    if (best.foreground || best.fontStyle !== undefined) return best;
  }
  return null;
}

/** The color and style of a kind of name: the most exact rule wins, the later one of two equal. */
function styleOf(theme, token, language, more) {
  const out = {}, score = {};
  const take = (points, style) => {
    if (points < 0 || !style) return;
    const s = typeof style === 'string' ? { foreground: style } : style;
    const marks = typeof s.fontStyle === 'string' ? { bold: s.fontStyle.includes('bold'), italic: s.fontStyle.includes('italic') } : { bold: s.bold, italic: s.italic };
    for (const [k, v] of Object.entries({ foreground: s.foreground, ...marks })) if (v !== undefined && points >= (score[k] ?? 0)) { out[k] = v; score[k] = points; }
  };
  for (const rules of theme.semantic.rules) for (const [selector, style] of Object.entries(rules)) take(fit(selector, token, language), style);
  const given = { ...out };
  for (const k of Object.keys(score)) delete score[k];
  for (const [selector, scopes] of [...Object.entries(DEFAULTS), ...more]) {
    const points = fit(selector, token, language);
    if (points >= 0) take(points, ofScopes(theme, scopes));
  }
  return { ...out, ...given };
}

/** What extensions say about the kinds of names of their languages. */
const moreScopes = () => vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes?.semanticTokenScopes || []).flatMap(({ language, scopes }) => Object.entries(scopes || {}).map(([k, v]) => [language ? `${k}:${language}` : k, v])));

let known = null;
/** The names in the file the program is stopped in, as its language server sees them. */
async function namesIn(document) {
  const key = `${document.uri}#${document.version}`;
  if (known?.key === key) return known.names;
  const legend = await vscode.commands.executeCommand('vscode.provideDocumentSemanticTokensLegend', document.uri);
  const tokens = legend && (await vscode.commands.executeCommand('vscode.provideDocumentSemanticTokens', document.uri));
  // A server that is still starting answers with nothing: ask again next time.
  if (!tokens?.data.length) return null;
  const names = new Map();
  for (let i = 0, line = 0, at = 0; i < tokens.data.length; i += 5) {
    const [down, right, length, type, bits] = tokens.data.slice(i, i + 5);
    at = down ? right : at + right;
    line += down;
    const row = document.lineAt(line).text, name = row.slice(at, at + length);
    if (!names.has(name)) names.set(name, []);
    names.get(name).push({ line, dotted: /\.\s*$/.test(row.slice(0, at)), type: legend.tokenTypes[type], modifiers: legend.tokenModifiers.filter((_, b) => bits & (1 << b)) });
  }
  known = { key, names };
  return names;
}

function nearest(names, name, line, fits) {
  let best = null;
  for (const t of names.get(name) || []) if (fits(t) && (!best || Math.abs(t.line - line) < Math.abs(best.line - line))) best = t;
  return best;
}

/** The names of Ruby code as Ruby LSP would mark them. `locals`: name to `variable` or `parameter`. */
function rubyNames(text, isCode, locals) {
  const now = new Map(locals), later = [], found = [], silent = new Set();
  const learn = (part, offset, type, quiet) => { for (const m of part.matchAll(/(?<![\w@$:.])[a-z_]\w*(?!\w|:)/g)) { later.push([offset + m.index, m[0], type]); if (quiet) silent.add(offset + m.index); } };
  // Parameters are declared without a color of their own.
  for (const m of text.matchAll(/(?:\{|\bdo\b)\s*\|([^|]*)\|/g)) if (isCode(m.index)) learn(m[1], m.index + m[0].length - 1 - m[1].length, 'parameter', true);
  for (const m of text.matchAll(/(?:->\s*|\bdef\s+(?:self\.)?\w+[?!=]?)\(([^)]*)\)/g)) if (isCode(m.index)) { learn(m[1].replace(/=[^,]*/g, (x) => ' '.repeat(x.length)), m.index + m[0].length - 1 - m[1].length, 'parameter', true); for (const k of m[1].matchAll(/([a-z_]\w*):/g)) later.push([m.index, k[1], 'parameter']); }
  const targets = new Set();
  for (const m of text.matchAll(/(?<=^|[;\n{(]|\bdo\b)([ \t]*)((?:\*?[a-z_]\w*\s*,\s*)+\*?[a-z_]\w*)[ \t]*=(?![=~>])/g)) { const o = m.index + m[1].length; learn(m[2], o, 'variable'); for (const n of m[2].matchAll(/[a-z_]\w*/g)) targets.add(o + n.index); }
  for (const m of text.matchAll(/(?:\brescue\b[^\n;]*=>\s*|\bfor\s+)([a-z_]\w*)/g)) { const o = m.index + m[0].length - m[1].length; later.push([o, m[1], 'variable']); targets.add(o); }
  later.sort((a, b) => a[0] - b[0]);
  let next = 0;
  for (const m of text.matchAll(/(?<![\p{L}\p{N}_@$])[a-z_][\p{L}\p{N}_]*(?:[?!](?![=~]))?/gu)) {
    const at = m.index, name = m[0], end = at + name.length;
    while (next < later.length && later[next][0] <= at) { const [, n, type] = later[next++]; if (!(type === 'variable' && now.has(n))) now.set(n, type); }
    if (!isCode(at) || silent.has(at)) continue;
    const before = text.slice(0, at), after = text.slice(end);
    if (/(?:(?<!\.)\.|&\.|::)\s*$/.test(before) || /(?:^|[^:]):$/.test(before) || /\b(?:def|alias|undef)\s+(?:self\.)?$/.test(before) || /^:(?!:)/.test(after)) continue;
    if (name === 'self') { found.push({ at, end, type: 'variable', modifiers: ['defaultLibrary'] }); continue; }
    if (RUBY_WORDS.has(name)) continue;
    const local = now.get(name);
    if (targets.has(at)) { found.push({ at, end, type: local || 'variable', modifiers: [] }); continue; }
    if (/^\s*(?:\|\||&&|\*\*|<<|>>|[-+*/%|&^])?=(?![=~>])/.test(after)) {
      if (local === 'parameter') found.push({ at, end, type: 'parameter', modifiers: [] });
      else now.set(name, 'variable');
    } else if (local && !/^\(/.test(after)) found.push({ at, end, type: /_\d/.test(name) ? 'parameter' : local, modifiers: [] });
    else if (/^_[1-9]$/.test(name)) found.push({ at, end, type: 'parameter', modifiers: [] });
    else if (!/^\(/.test(after) && !RUBY_OWN.has(name)) found.push({ at, end, type: 'method', modifiers: [] });
  }
  return found;
}

/** Names of the other languages: the same as the nearest one of that name in the file. */
function sameNames(text, isCode, names, line) {
  const found = [];
  for (const m of text.matchAll(/[\p{L}\p{N}_$]+/gu)) {
    if (!isCode(m.index)) continue;
    const dotted = /(?<!\.)\.\s*$/.test(text.slice(0, m.index)), token = nearest(names, m[0], line, (t) => t.dotted === dotted);
    if (token) found.push({ at: m.index, end: m.index + m[0].length, ...token });
  }
  return found;
}

/** The Highlight extension colors by patterns of its own, over everything else. */
function patterns(text, language, file) {
  if (!vscode.extensions.getExtension('fabiospampinato.vscode-highlight')) return [];
  const config = vscode.workspace.getConfiguration('highlight'), found = [];
  for (const [source, rule] of Object.entries(config.get('regexes') || {})) {
    try {
      const flags = rule.regexFlags || config.get('regexFlags') || 'gi';
      if (rule.filterLanguageRegex && !new RegExp(rule.filterLanguageRegex, 'i').test(language)) continue;
      if (rule.filterFileRegex && !new RegExp(rule.filterFileRegex, 'i').test(file)) continue;
      for (const m of text.matchAll(new RegExp(source, flags.includes('g') ? flags : `${flags}g`))) {
        let at = m.index;
        (m.length > 1 ? m.slice(1) : [m[0]]).forEach((part, i) => {
          const d = rule.decorations?.[i], end = at + (part?.length || 0);
          if (d && end > at) found.push({ at, end, color: d.color, bold: d.fontWeight && /bold|[6-9]00/.test(d.fontWeight), italic: d.fontStyle && d.fontStyle === 'italic' });
          at = end;
        });
      }
    } catch {}
  }
  return found;
}

function brackets(text, isCode, theme, apart) {
  const colors = [1, 2, 3, 4, 5, 6].map((n, i) => theme.colors[`editorBracketHighlight.foreground${n}`] ?? BRACKETS[theme.type][i]).filter((c) => c && !/^#(?:.{3}0|.{6}00)$/.test(c));
  if (!colors.length) return [];
  const found = [], open = [], level = (own) => (apart ? open.filter((x) => x === own) : open).length;
  for (const m of text.matchAll(/[()[\]{}]/g)) {
    if (!isCode(m.index)) continue;
    const close = ')]}'.indexOf(m[0]), own = close < 0 ? m[0] : '([{'[close];
    if (close >= 0 && open.at(-1) === own) open.pop();
    else if (close >= 0) { found.push({ at: m.index, end: m.index + 1, color: theme.colors['editorBracketHighlight.unexpectedBracket.foreground'] || '#ff1212cc' }); continue; }
    found.push({ at: m.index, end: m.index + 1, color: colors[level(own) % colors.length] });
    if (close < 0) open.push(own);
  }
  return found;
}

/** `source`: the document the program is stopped in, `line` in it, and `locals`, the names the debugger knows there. */
async function colors(text, language, source = {}) {
  const lines = await highlight.tokenize(text, highlight.scopeOf(language), { scopes: true });
  if (!lines.some((l) => l.some((t) => t[3]))) return lines;
  const theme = highlight.currentTheme(), editor = vscode.workspace.getConfiguration('editor', { languageId: language });
  const pieces = [];
  let at = 0;
  text.split(/\r?\n/).forEach((row, i) => {
    let own = at;
    for (const [content, color, style, scopes] of lines[i] || []) { pieces.push({ at: own, end: own + content.length, color, style, scopes }); own += content.length; }
    at += row.length + (text[at + row.length] === '\r' ? 2 : 1);
  });
  const plain = (scopes) => {
    const last = (re) => scopes.findLastIndex((s) => re.test(s));
    return last(/^(?:string|comment|constant\.language\.symbol|constant\.other\.symbol)/) <= last(/embedded|interpolation|template\.expression/);
  };
  const isCode = (i) => plain(pieces.find((p) => i >= p.at && i < p.end)?.scopes || []);

  const over = [];
  const wish = editor.get('semanticHighlighting.enabled');
  if (source.document?.languageId === language && (wish === true || (wish !== false && theme.semantic.enabled))) {
    const names = await namesIn(source.document).catch(() => null);
    // Without its answer the editor has no such colors either.
    if (names) {
      const kind = (name) => nearest(names, name, source.line, (t) => !t.dotted && /^(?:variable|parameter)$/.test(t.type))?.type;
      const locals = new Map((source.locals || [...names.keys()].filter(kind)).map((n) => [n, kind(n) || 'variable']));
      const more = moreScopes(), styles = new Map();
      for (const t of language === 'ruby' ? rubyNames(text, isCode, locals) : sameNames(text, isCode, names, source.line)) {
        const key = [t.type, ...t.modifiers].join('.');
        if (!styles.has(key)) styles.set(key, styleOf(theme, t, language, more));
        const s = styles.get(key);
        over.push({ at: t.at, end: t.end, color: s.foreground, bold: s.bold, italic: s.italic });
      }
    }
  }
  if (editor.get('bracketPairColorization.enabled')) over.push(...brackets(text, isCode, theme, editor.get('bracketPairColorization.independentColorPoolPerBracketType')));
  over.push(...patterns(text, language, source.document?.uri.fsPath || ''));
  if (!over.length) return lines.map((l) => l.map((t) => t.slice(0, 3)));

  // One entry for every character, and then the equal neighbours together again.
  const paint = new Array(text.length).fill(null);
  for (const p of pieces) for (let i = p.at; i < p.end; i++) paint[i] = [p.color, p.style];
  for (const o of over) for (let i = o.at; i < o.end && paint[i]; i++) {
    let [color, style] = paint[i];
    if (o.italic !== undefined) style = o.italic ? style | 1 : style & ~1;
    if (o.bold !== undefined) style = o.bold ? style | 2 : style & ~2;
    paint[i] = [o.color || color, style];
  }
  at = 0;
  return text.split(/\r?\n/).map((row) => {
    const out = [];
    for (let i = 0; i < row.length; i++) {
      const [color, style] = paint[at + i] || ['', 0], last = out.at(-1);
      if (last && last[1] === color && last[2] === style) last[0] += row[i]; else out.push([row[i], color, style]);
    }
    at += row.length + (text[at + row.length] === '\r' ? 2 : 1);
    return out;
  });
}

module.exports = { colors, rubyNames, styleOf };
