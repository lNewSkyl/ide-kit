// What a debugger says about a value, turned into the rows of the result tree. No dependency on vscode, so it can be tested on its own.

const RUBY_FLAT = new Set(['NilClass', 'TrueClass', 'FalseClass', 'Integer', 'Float', 'Symbol']);
const RUBY_PLAIN = new Set(['Integer', 'Float', 'String']);
/** What rdbg adds to every value. The type is in the row already, and the length of a string is seen. */
const RUBY_EXTRA = /^#(class|length\w*|dump)$/;

const isHash = (v) => /(^|::)Hash$|HashWithIndifferentAccess$/.test(v.type || '') || (!/^#</.test(v.value) && /^\{/.test(v.value) && !v.indexed && v.named > 0);
const isList = (v) => v.indexed > 0 || v.type === 'Array';

/** One line: a value with line breaks would push the other rows away. */
const oneLine = (s) => String(s ?? '').replace(/\r?\n\s*/g, ' ');
/** So that the link to the whole value, which begins with the dots, stays in sight. */
const short = (s) => { const line = oneLine(s); return line.length > 90 ? line.slice(0, 80).trimEnd() : line; };

/** The path is Ruby code that gives this very value again without running the expression a second time. */
function rubyPath(parent, raw, position) {
  if (!parent || !parent.path) return null;
  if (raw.startsWith('@')) return `${parent.path}.instance_variable_get(:${raw})`;
  if (raw === '#encoding') return `${parent.path}.encoding`;
  if (raw === '#begin' || raw === '#end') return `${parent.path}.${raw.slice(1)}`;
  if (raw === '%ancestors') return `${parent.path}.ancestors[1..-1]`;
  if (parent.list) return `${parent.path}[${Number(raw)}]`;
  if (parent.hash) return `${parent.path}.to_a[${position}][1]`;
  return /^[a-z_]\w*$/i.test(raw) ? `${parent.path}[:${raw}]` : null;
}

function rubyRow(v, ruby, parent, position) {
  const raw = v.name ?? '';
  // Newer rdbg shows a string with line breaks as a sum of its lines.
  const said = String(v.value ?? ''), text = v.type === 'String' && /^"[^]*"$/.test(said) ? said.replace(/\\n" \+\s*"/g, '\\n') : said;
  const own = { value: text, type: v.type || '', indexed: v.indexedVariables || 0, named: v.namedVariables || 0 };
  const list = isList(own);
  const hash = !list && isHash(own);
  const plain = RUBY_PLAIN.has(own.type);
  const listed = parent && parent.hash && !raw.startsWith('@');
  const count = list ? own.indexed : hash ? Math.max(0, own.named - ruby.more) : undefined;
  let name = raw.replace(/^[#%]/, '');
  if (parent && parent.list && /^\d+$/.test(raw)) name = `[${raw}]`;
  else if (listed && /^".*"$/s.test(raw)) name = raw.slice(1, -1);
  // In a hash RubyMine marks only plain values and lists, and writes an arrow for the rest.
  const arrow = Boolean(listed && !plain && !list && !hash);
  const expandable = v.variablesReference > 0 && !RUBY_FLAT.has(own.type) && (list ? own.indexed > 0 : hash ? count > 0 : own.named !== 1 || /^(Class|Module)$/.test(own.type));
  return {
    name: oneLine(name), arrow, icon: arrow ? '' : plain || RUBY_FLAT.has(own.type) ? 'plain' : list || hash ? 'list' : 'object',
    type: plain ? '' : own.type + (count === undefined ? '' : `[${count}]`),
    value: short(own.value), string: own.type === 'String', expandable,
    // Lists and hashes are only hinted at in a row, everything else when it was cut.
    inspect: list || hash || own.value.length > 90 || /\.\.\.$/.test(own.value),
    ref: v.variablesReference || 0, indexed: own.indexed, count, list, hash, path: rubyPath(parent, raw, position),
  };
}

function plainRow(v) {
  const value = String(v.value ?? ''), type = v.type || '', string = /^(["'`]|[bruf]{1,2}["'])/.test(value) || /^str(ing)?$/i.test(type);
  const list = (v.indexedVariables || 0) > 0 || /^\(\d+\) \[/.test(value), group = v.variablesReference > 0 && !value;
  const scalar = !v.variablesReference;
  const count = list ? v.indexedVariables || Number(/^\((\d+)\)/.exec(value)?.[1]) : undefined;
  const shown = list ? value.replace(/^\(\d+\) /, '') : value;
  return {
    name: oneLine(v.name), arrow: false, icon: scalar || string ? 'plain' : list || /^(dict|list|tuple|set)$/i.test(type) ? 'list' : 'object',
    // Many debuggers begin the value with the type, and nobody needs it twice.
    type: scalar || string || !type || (type !== 'Object' && shown.startsWith(type)) ? '' : type + (count ? `[${count}]` : ''),
    value: short(shown), string, expandable: v.variablesReference > 0, group,
    inspect: value.length > 90 || /(\.\.\.|…)['"\])}]*$/.test(value) || /\n/.test(value),
    ref: v.variablesReference || 0, indexed: v.indexedVariables || 0, named: v.namedVariables || 0, list, hash: false, path: null,
    evaluateName: v.evaluateName, lazy: Boolean(v.presentationHint && v.presentationHint.lazy),
  };
}

/** The variables of an answer as rows. `from` is the number of the first one. For Ruby, `ruby.more` is how many things rdbg counts in a hash on top of its entries. */
function rows(variables, parent, ruby, from = 0) {
  if (!ruby) return variables.map((v) => plainRow(v));
  let position = from;
  return variables.filter((v) => !RUBY_EXTRA.test(v.name)).map((v) => rubyRow(v, ruby, parent, String(v.name).startsWith('@') ? 0 : position++));
}

const result = (answer, ruby) => {
  const v = { ...answer, name: 'result', value: answer.result };
  return { ...(ruby ? rubyRow(v, ruby) : plainRow(v)), name: 'result', arrow: false, icon: 'result' };
};

/** `{id: 37, title: Source audit, … 46 more}`: the first entries say more than a line cut in the middle. */
function summary(children, count, list) {
  const shown = [];
  let length = 0;
  for (const c of children) {
    const value = c.string ? c.value.replace(/^"|"$/g, '') : c.value;
    const text = `${list ? '' : `${c.name.replace(/^:/, '')}: `}${value.length > 40 ? `${value.slice(0, 40)}…` : value}`;
    if (shown.length && length + text.length > 76) break;
    shown.push(text);
    length += text.length + 2;
  }
  const rest = count - shown.length;
  const inside = shown.join(', ') + (rest > 0 ? `${shown.length ? ', ' : ''}… ${rest} more` : '');
  return list ? `[${inside}]` : `{${inside}}`;
}

/** The expression under the caret, up to the word it stands on: `@audit.owner|.name` gives `@audit.owner`. */
function expressionAt(line, column) {
  for (const m of line.matchAll(/(?:@{1,2}|\$)?[\p{L}_][\p{L}\p{N}_$]*[?!]?(?:(?:\?\.|&\.|\.|::)[\p{L}_$][\p{L}\p{N}_$]*[?!]?)*/gu)) {
    if (column < m.index || column > m.index + m[0].length) continue;
    const rest = m[0].slice(column - m.index);
    const text = m[0].slice(0, m[0].length - rest.length + /^[\p{L}\p{N}_$]*[?!]?/u.exec(rest)[0].length).replace(/[.:&?]+$/, (end) => (end === '?' ? end : ''));
    return /^(def|end|if|unless|else|elsif|do|then|class|module|return|while|until|begin|rescue|ensure|case|when|in|and|or|not|function|const|let|var|import|from|for|try|catch|switch|new|await|async|lambda|with|as|pass|raise|yield|throw)$/.test(text) ? '' : text;
  }
  return '';
}

/** Node.js names the error twice and adds where in the debugger it came up. */
const errorText = (e) => String((e && e.message) || e).replace(/^Uncaught (\w+) (?=\1\b)/, '').replace(/^Uncaught /, '').split(/\n\s+at /)[0];

module.exports = { errorText, rows, result, summary, expressionAt, oneLine };
