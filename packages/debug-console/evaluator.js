const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { errorText, rows, result, summary } = require('./values');

const PAGE = 100;
const LONGEST = 300000;
const STORE = '::DEBUGGER__.instance_variable_set(:@ide_kit_evaluate, ';
const HELD = '::DEBUGGER__.instance_variable_get(:@ide_kit_evaluate)';
/** rdbg answers with the exception itself when there is one, as if it were the value, and cuts everything at 180 characters.
 * So the outcome is kept in the debugger, and what the window needs is asked about it. The expression runs once. */
const keep = (code) => `begin; ${STORE}[true, begin; ${code}\nend]); rescue ::Exception; ${STORE}[false, $!]); end; nil`;
const base64 = (code) => `"${Buffer.from(code).toString('base64')}".unpack1("m").force_encoding("UTF-8")`;

const PAST_BREAKPOINTS = fs.readFileSync(path.join(__dirname, 'ruby/evaluate.rb'), 'utf8');

const isRuby = (session) => /^(rdbg|ruby_lsp|ide-kit-ruby)$/.test(session.type);

/** The frame chosen in the Call Stack, or the top one of the chosen thread. */
async function stopped() {
  const item = vscode.debug.activeStackItem;
  if (!item) return null;
  if (item.frameId !== undefined) return { session: item.session, frameId: item.frameId };
  try {
    const { stackFrames } = await item.session.customRequest('stackTrace', { threadId: item.threadId, startFrame: 0, levels: 1 });
    return stackFrames[0] ? { session: item.session, frameId: stackFrames[0].id } : null;
  } catch {
    return null;
  }
}

/** The names of the local variables in the chosen frame. */
async function localsAt({ session, frameId }) {
  const { scopes } = await session.customRequest('scopes', { frameId }), own = scopes.find((s) => s.presentationHint === 'locals') || scopes[0];
  if (!own?.variablesReference) return [];
  const { variables } = await session.customRequest('variables', { variablesReference: own.variablesReference });
  return variables.map((v) => v.name).filter((n) => /^[a-z_]\w*$/.test(n) && n !== 'self');
}

const ask = (at, expression) => at.session.customRequest('evaluate', { expression, frameId: at.frameId, context: 'repl' });

/** A text of any length out of rdbg: in pieces that it does not cut. */
async function rubyText(at, expression) {
  const text = `(${expression}).to_s.then { |s| s.encoding == ::Encoding::UTF_8 ? s.scrub : s.encode("UTF-8", invalid: :replace, undef: :replace) }[0, ${LONGEST}]`;
  const pieces = await ask(at, `[${text}].pack("m0").scan(/.{1,160}/)`);
  if (!pieces.indexedVariables) return '';
  const { variables } = await at.session.customRequest('variables', { variablesReference: pieces.variablesReference, filter: 'indexed', start: 0, count: pieces.indexedVariables });
  return Buffer.from(variables.map((v) => v.value.slice(1, -1)).join(''), 'base64').toString('utf8');
}

class Evaluator {
  constructor() {
    this.nodes = new Map();
    this.next = 1;
    this.kinds = new WeakMap();
  }

  add(row) {
    const id = this.next++;
    this.nodes.set(id, row);
    const { name, arrow, icon, type, value, string, expandable, inspect, group } = row;
    return { id, name, arrow, icon, type, value, string, expandable, inspect, group };
  }

  /** `{ row, children }`, `{ error }` or `{ idle: true }` when nothing is stopped. */
  async evaluate(code) {
    const at = await stopped();
    if (!at) return { idle: true };
    this.nodes.clear();
    let answer, ruby;
    try {
      ruby = isRuby(at.session) && (await this.kind(at));
      answer = ruby ? await this.ruby(at, code) : await ask(at, code);
    } catch (e) {
      return { error: errorText(e) };
    }
    if (answer.error) return answer;
    const row = { ...result(answer, ruby), at, ruby, path: ruby ? `${HELD}[1]` : null, evaluateName: ruby ? undefined : code };
    let children;
    if (row.expandable) {
      try { children = await this.load(row, 0); } catch {}
    }
    if (ruby && children && (row.list || row.hash) && row.inspect) row.value = summary(children.found, row.count, row.list);
    const shown = this.add(row);
    return { row: shown, children: children && this.show(children) };
  }

  /** Newer versions of rdbg count the class of a hash as one of its entries. */
  async kind(at) {
    if (!this.kinds.has(at.session)) await ask(at, `::Kernel.eval(${base64(PAST_BREAKPOINTS)})`);
    if (!this.kinds.has(at.session)) this.kinds.set(at.session, { more: (await ask(at, '{}')).namedVariables || 0 });
    return this.kinds.get(at.session);
  }

  async ruby(at, code) {
    let done = await ask(at, keep(code));
    // It did not run at all: either the code is wrong, or it cannot stand inside other code. Alone it either works or says what is wrong in its own words.
    if (done.type === 'SyntaxError') done = await ask(at, keep(`::Kernel.eval(${base64(code)}, ::Kernel.binding, "evaluate", 1)`));
    if (done.type !== 'NilClass') return { error: done.result };
    if ((await ask(at, `${HELD}[0]`)).result === 'true') return ask(at, `${HELD}[1]`);
    return { error: await rubyText(at, `${HELD}[1].then { |e| ::SyntaxError === e ? e.message : "#{e.class}: #{e.message}" }`) };
  }

  async load(row, start) {
    const { at, ruby } = row, get = (more) => at.session.customRequest('variables', { variablesReference: row.ref, ...more });
    if (row.indexed > 0) {
      const { variables } = await get({ filter: 'indexed', start, count: Math.min(PAGE, row.indexed - start) });
      const found = rows(variables, row, ruby, start), left = row.indexed - start - PAGE;
      if (left <= 0 && !ruby && row.named > 0) found.push(...rows((await get({ filter: 'named' })).variables, row, ruby));
      return { parent: row, found, start, left: Math.max(0, left) };
    }
    if (!row.all) {
      row.all = rows((await get({})).variables, row, ruby);
      // A getter: opening it runs it, and the value is the only thing inside.
      if (row.lazy && row.all.length === 1) return { parent: row, instead: row.all[0], found: [], start: 0, left: 0 };
    }
    return { parent: row, found: row.all.slice(start, start + PAGE), start, left: Math.max(0, row.all.length - start - PAGE) };
  }

  show({ parent, instead, found, start, left }) {
    const own = (r) => this.add({ ...r, at: parent.at, ruby: parent.ruby });
    return { rows: found.map(own), ...(instead && { instead: own({ ...instead, name: parent.name }) }), next: start + PAGE, left };
  }

  async children(id, start) {
    const row = this.nodes.get(id);
    if (!row) return { error: 'This result is no longer there. Evaluate it again.' };
    try {
      return this.show(await this.load(row, start));
    } catch {
      return { error: 'The program has moved on since. Evaluate it again.' };
    }
  }

  /** The whole value as text. */
  async text(id) {
    const row = this.nodes.get(id);
    if (!row) return '';
    try {
      if (row.ruby && row.path) return await rubyText(row.at, row.string ? row.path : `${row.path}.inspect`);
      if (row.evaluateName) return String((await row.at.session.customRequest('evaluate', { expression: row.evaluateName, frameId: row.at.frameId, context: 'clipboard' })).result);
    } catch {}
    return row.value;
  }

  async completions(text, line, column) {
    const at = await stopped();
    if (!at) return [];
    try {
      const { targets } = await at.session.customRequest('completions', { frameId: at.frameId, text, line, column });
      return targets.slice(0, 1000).map((t) => ({ label: t.label, text: t.text ?? t.label, start: t.start, length: t.length, type: t.type }));
    } catch {
      return [];
    }
  }
}

module.exports = { Evaluator, localsAt, stopped, isRuby };
