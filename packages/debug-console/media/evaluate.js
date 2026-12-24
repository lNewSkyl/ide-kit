const vscode = acquireVsCodeApi();
const $ = (id) => document.getElementById(id);
const code = $('code'), paint = $('paint'), tree = $('tree'), field = $('field'), scroll = $('scroll');
const RETURN = '⏎';
const HINTS = { wide: 'Use ⌥↓ and ⌥↑ to navigate through the history', folded: 'Use ⇧⌘⏎ to add to Watches' };
if (!/Mac/.test(navigator.platform)) { HINTS.wide = 'Use Alt+↓ and Alt+↑ to navigate through the history'; HINTS.folded = 'Use Ctrl+Shift+Enter to add to Watches'; }
const command = (e) => (/Mac/.test(navigator.platform) ? e.metaKey : e.ctrlKey);

const svg = (inside) => `<svg viewBox="0 0 16 16" aria-hidden="true">${inside}</svg>`;
const ICONS = {
  turn: '<path d="M6 4.2 10 8l-4 3.8"/>',
  result: '<g fill="currentColor" stroke="none"><path d="M.6 5h14.8v1.7H.6z"/><path d="M1 5.6h5.7v2.2a2.85 2.85 0 0 1-5.7 0zM9.3 5.6H15v2.2a2.85 2.85 0 0 1-5.7 0z"/></g>',
  plain: '<rect x="2.2" y="2.2" width="11.6" height="11.6" rx="1.6" fill="currentColor" stroke="none"/><path d="M6.7 6.2 8.4 5v6M6.8 11h3.2" stroke="var(--window)" stroke-width="1.4"/>',
  list: '<path d="M6.5 4h7M6.5 8h7M6.5 12h7M3 3.2v1.6M3 7.2v1.6M3 11.2v1.6"/>',
  object: '<path d="M5 3.4c-1.4 0-1.6.7-1.6 1.7v1.3C3.4 7.3 3 8 2 8c1 0 1.4.7 1.4 1.6v1.3c0 1 .2 1.7 1.6 1.7M11 3.4c1.4 0 1.6.7 1.6 1.7v1.3c0 .9.4 1.6 1.4 1.6-1 0-1.4.7-1.4 1.6v1.3c0 1-.2 1.7-1.6 1.7M6.4 10.4v.1M8 10.4v.1M9.6 10.4v.1"/>',
  bad: '<circle cx="8" cy="8" r="6.2" fill="currentColor" stroke="none"/><path d="M8 4.8v3.8M8 11.1v.1" stroke="var(--window)" stroke-width="1.6"/>',
  shrink: '<path d="M14 2 9.6 6.4M9.6 3v3.4H13M2 14l4.4-4.4M3 9.6h3.4V13"/>',
  grow: '<path d="M9.2 6.8 13.6 2.4M10.2 2.4h3.4v3.4M6.8 9.2l-4.4 4.4M2.4 10.2v3.4h3.4"/>',
};

let folded = false, tokens = null, drawn = '', past = [], at = -1, draft = '', busy = 0;

// The code: a plain text field over the same text in color.

const text = () => (folded ? code.value.replaceAll(RETURN, '\n') : code.value);
const flat = (lines) => lines.flatMap((line, i) => [...(i ? [['\n', '', 0]] : []), ...line]);

/** Until the colors of a new text come, it keeps those of the part that stayed. */
function guess(from, to) {
  if (!tokens) return [[to, '', 0]];
  let head = 0, tail = 0;
  const most = Math.min(from.length, to.length);
  while (head < most && from[head] === to[head]) head++;
  while (tail < most - head && from[from.length - 1 - tail] === to[to.length - 1 - tail]) tail++;
  const cut = (start, end) => {
    const out = [];
    let i = 0;
    for (const [t, color, style] of tokens) {
      const piece = t.slice(Math.max(0, start - i), Math.max(0, end - i));
      if (piece) out.push([piece, color, style]);
      i += t.length;
    }
    return out;
  };
  const before = cut(0, head), near = before.at(-1);
  return [...before, [to.slice(head, to.length - tail), near && /\w$/.test(near[0]) ? near[1] : '', 0], ...cut(from.length - tail, from.length)];
}

function draw(next) {
  const now = text();
  tokens = next ?? guess(drawn, now);
  drawn = now;
  paint.replaceChildren(...tokens.flatMap(([t, color, style]) => t.split('\n').flatMap((part, i) => {
    const out = [];
    if (i) {
      const line = document.createElement('span');
      line.className = 'break';
      line.textContent = folded ? RETURN : '\n';
      out.push(line);
    }
    if (part) {
      const span = document.createElement('span');
      span.textContent = part;
      if (color) span.style.color = color;
      if (style & 1) span.style.fontStyle = 'italic';
      if (style & 2) span.style.fontWeight = 'bold';
      out.push(span);
    }
    return out;
  })), document.createTextNode('\n'));
}

function changed() {
  if (folded && /[\r\n]/.test(code.value)) {
    const [a, b] = [code.selectionStart, code.selectionEnd];
    code.value = code.value.replace(/\r\n?|\n/g, RETURN);
    code.setSelectionRange(a, b);
  }
  draw();
  vscode.postMessage({ type: 'text', text: text() });
}

function put(value, select) {
  code.value = folded ? value.replace(/\r\n?|\n/g, RETURN) : value;
  if (select) code.select(); else code.setSelectionRange(code.value.length, code.value.length);
  changed();
}

/** Typed by us, but the text field can still undo it. */
function insert(value, from = code.selectionStart, to = code.selectionEnd) {
  code.focus();
  code.setSelectionRange(from, to);
  document.execCommand(value ? 'insertText' : 'delete', false, value);
}

function fold(value) {
  const now = text(), [a, b] = [code.selectionStart, code.selectionEnd];
  folded = value;
  document.body.classList.toggle('folded', folded);
  $('caption').textContent = folded ? 'Expression:' : 'Code fragment:';
  $('hint').textContent = $('hint').title = folded ? HINTS.folded : HINTS.wide;
  const name = folded ? 'Expand' : 'Collapse';
  Object.assign($('fold'), { innerHTML: svg(folded ? ICONS.grow : ICONS.shrink), title: `${name} the field` });
  $('fold').setAttribute('aria-label', `${name} the field`);
  code.value = folded ? now.replaceAll('\n', RETURN) : now;
  code.setSelectionRange(a, b);
  draw(tokens);
}

/** The height of the field with several lines, or 0 for the usual one. It gives way when the window is lower. */
function stretch(tall) {
  if (tall) field.style.setProperty('--tall', `${tall}px`); else field.style.removeProperty('--tall');
}

function look(l) {
  const set = (k, v) => document.body.style.setProperty(k, v);
  set('--code-font', l.font); set('--code-size', `${l.size}px`); set('--code-weight', l.weight); set('--code-tab', l.tab); set('--code-color', l.color);
  set('--code-features', l.ligatures === true ? '"liga" on, "calt" on' : typeof l.ligatures === 'string' && l.ligatures ? l.ligatures : '"liga" off, "calt" off');
  if (l.string) set('--string', l.string); else document.body.style.removeProperty('--string');
}

// Lists over the field: completion and history.

let pop = null;
function closePop() {
  pop?.box.remove();
  pop = null;
}
function choose(i) {
  if (!pop?.items) return;
  pop.on = (i + pop.items.length) % pop.items.length;
  pop.items.forEach((el, n) => el.classList.toggle('on', n === pop.on));
  pop.items[pop.on].scrollIntoView({ block: 'nearest' });
}
function place(box, x, y, above) {
  document.body.append(box);
  const { width, height } = box.getBoundingClientRect();
  box.style.left = `${Math.max(8, Math.min(x, innerWidth - width - 8))}px`;
  box.style.top = `${y + height > innerHeight - 8 && above - height > 8 ? above - height : Math.max(8, Math.min(y, innerHeight - height - 8))}px`;
}
function pick(kind, labels, take, x, y, above, width) {
  closePop();
  if (!labels.length) return;
  const box = document.createElement('div');
  box.className = 'pop pick';
  box.setAttribute('role', 'listbox');
  // In a low view it stays below the field instead of covering it.
  box.style.maxHeight = `${Math.max(56, Math.min(230, Math.max(innerHeight - y - 8, above - 8)))}px`;
  if (width) box.style.width = `${width}px`; else box.style.maxWidth = `${innerWidth - 24}px`;
  const items = labels.map((label, i) => {
    const el = document.createElement('div');
    el.className = 'item';
    el.setAttribute('role', 'option');
    const name = document.createElement('span');
    name.append(...label);
    el.append(name);
    el.onmousedown = (e) => { e.preventDefault(); const p = pop; closePop(); p.take(i); };
    return el;
  });
  box.append(...items);
  pop = { kind, box, items, take, on: 0 };
  place(box, x, y, above);
  choose(0);
}

function caret() {
  const mark = document.createElement('span'), copy = paint.cloneNode();
  copy.removeAttribute('id');
  copy.style.cssText = `position:absolute;visibility:hidden;left:0;top:0;width:auto;min-width:0;min-height:0;${['fontFamily', 'fontSize', 'fontWeight', 'fontFeatureSettings', 'lineHeight', 'padding', 'tabSize', 'whiteSpace'].map((k) => `${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${getComputedStyle(paint)[k]}`).join(';')}`;
  const line = code.value.lastIndexOf('\n', code.selectionStart - 1) + 1, word = /[\p{L}\p{N}_]*$/u.exec(code.value.slice(line, code.selectionStart))[0].length;
  copy.textContent = code.value.slice(0, code.selectionStart - word);
  mark.textContent = '\u200b';
  copy.append(mark);
  scroll.append(copy);
  // The height of the mark says little: its character comes from another font.
  const { left } = mark.getBoundingClientRect(), height = parseFloat(getComputedStyle(paint).lineHeight), top = copy.getBoundingClientRect().top + 1 + (copy.textContent.split('\n').length - 1) * height;
  copy.remove();
  return { left, top, bottom: top + height };
}

let asked = 0, waiting, offers = null;
const wordBefore = () => /[\p{L}\p{N}_]*[?!]?$/u.exec(code.value.slice(0, code.selectionStart))[0];
function complete(now) {
  clearTimeout(waiting);
  waiting = setTimeout(() => {
    const before = text().slice(0, code.selectionStart).split('\n');
    offers = { request: ++asked, at: code.selectionStart };
    // Counted from one, as the debugger counts.
    vscode.postMessage({ type: 'complete', request: asked, text: text(), line: before.length, column: before.at(-1).length + 1 });
  }, now ? 0 : 120);
}
function offer(items) {
  const word = wordBefore(), low = word.toLowerCase(), seen = new Set();
  const own = items.map((x) => ({ ...x, name: x.text.replace(/^.*[^\p{L}\p{N}_?!=$@](?=[\p{L}_])/u, '') })).filter((x) => x.name && !/^[^\p{L}_$@]/u.test(x.name) && x.name.toLowerCase().startsWith(low) && !seen.has(x.name) && seen.add(x.name));
  own.sort((a, b) => Number(a.name.startsWith('__')) - Number(b.name.startsWith('__')) || Number(b.name.startsWith(word)) - Number(a.name.startsWith(word)) || (a.name < b.name ? -1 : 1));
  if (!own.length || (own.length === 1 && own[0].name === word)) return closePop();
  const { left, top, bottom } = caret();
  const labels = own.slice(0, 200).map((x) => { const b = document.createElement('b'); b.textContent = x.name.slice(0, word.length); return [b, x.name.slice(word.length)]; });
  pick('complete', labels, (i) => { insert(own[i].name, code.selectionStart - wordBefore().length, code.selectionStart); closePop(); clearTimeout(waiting); }, left - 12, bottom + 2, top - 2);
}

function showHistory() {
  if (pop?.kind === 'history') return closePop();
  const { left, bottom, top, width } = field.getBoundingClientRect();
  pick('history', past.map((x) => [x.trim().replace(/\s*\n\s*/g, ` ${RETURN} `)]), (i) => { put(past[i]); code.focus(); }, left, bottom + 2, top - 2, width);
}
function through(step) {
  if (!past.length) return;
  if (at === -1) draft = text();
  // The one in the field already is not a step.
  let next = at + step;
  if (at === -1 && past[0] === draft) next += step;
  next = Math.max(-1, Math.min(past.length - 1, next));
  if (next === at) return;
  at = next;
  put(at === -1 ? draft : past[at]);
}

// The result.

const element = (tag, className, content) => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (content !== undefined) el.textContent = content;
  return el;
};
const picture = (name) => { const el = element('span', `icon ${name}`); el.innerHTML = svg(ICONS[name]); return el; };

function node(row, depth) {
  const box = element('div', 'node'), line = element('div', 'row'), turn = element('span', 'turn');
  box.row = row;
  box.depth = depth;
  line.style.setProperty('--depth', depth);
  line.setAttribute('role', 'treeitem');
  line.setAttribute('aria-level', depth + 1);
  line.dataset.vscodeContext = JSON.stringify({ webviewSection: 'value', id: row.id, preventDefaultContextMenuItems: true });
  if (row.expandable) { turn.innerHTML = svg(ICONS.turn); line.setAttribute('aria-expanded', 'false'); }
  line.append(turn, row.icon ? picture(row.icon) : element('span', 'none'), element('span', 'name', row.name));
  if (!row.group) {
    line.append(row.arrow ? ' => ' : ' = ');
    if (row.type) line.append(element('span', 'type', `{${row.type}} `));
    line.append(element('span', row.string ? 'string' : '', row.value));
    if (row.inspect) line.append(element('span', 'link', '…Inspect'));
  }
  box.append(line);
  return box;
}
const message = (kind, words, depth = 0) => {
  const el = element('div', `message ${kind}`);
  el.style.paddingLeft = `${depth * 18}px`;
  if (kind === 'bad') el.append(picture('bad'));
  el.append(element('span', /\n/.test(words) ? 'lines' : '', words.trimEnd()));
  return el;
};

function fill(box, { rows, next, left, error }) {
  const depth = box.depth + 1;
  let inside = box.querySelector(':scope > .inside');
  if (!inside) box.append(inside = element('div', 'inside'));
  inside.querySelector(':scope > .more')?.remove();
  if (error) return inside.append(message('bad', error, depth));
  inside.append(...rows.map((r) => node(r, depth)));
  if (left) {
    const more = element('div', 'node more'), line = element('div', 'row');
    line.style.setProperty('--depth', depth);
    line.append(element('span', 'turn'), element('span', 'none'), element('span', 'link', `Show ${Math.min(100, left)} more of ${left}`));
    more.append(line);
    more.load = () => vscode.postMessage({ type: 'children', id: box.row.id, start: next });
    inside.append(more);
  }
  if (!inside.children.length) inside.append(message('idle', 'Nothing inside', depth));
}
function toggle(box, open = !box.classList.contains('open')) {
  if (!box?.row?.expandable || open === box.classList.contains('open')) return;
  box.classList.toggle('open', open);
  box.firstChild.setAttribute('aria-expanded', open);
  const inside = box.querySelector(':scope > .inside');
  if (inside) inside.hidden = !open;
  else if (open) vscode.postMessage({ type: 'children', id: box.row.id, start: 0 });
}
const chosen = () => tree.querySelector('.row.on')?.parentElement;
function select(box, show) {
  tree.querySelector('.row.on')?.classList.remove('on');
  if (!box) return;
  box.firstChild.classList.add('on');
  if (show) box.firstChild.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
const find = (id) => [...tree.querySelectorAll('.node')].find((n) => n.row?.id === id);

function answer(a) {
  clearTimeout(busy);
  busy = 0;
  closePop();
  if (!a) return tree.replaceChildren();
  if (a.idle) return tree.replaceChildren(message('idle', 'The program is not stopped at a breakpoint.'));
  if (a.error) return tree.replaceChildren(message('bad', a.error));
  const root = node(a.row, 0);
  tree.replaceChildren(root);
  tree.scrollTo(0, 0);
  if (a.children) { root.classList.add('open'); root.firstChild.setAttribute('aria-expanded', 'true'); fill(root, a.children); }
  select(root);
}
function evaluate() {
  if (!text().trim()) return code.focus();
  closePop();
  clearTimeout(waiting);
  at = -1;
  clearTimeout(busy);
  busy = setTimeout(() => tree.replaceChildren(message('idle', 'Evaluating…')), 300);
  vscode.postMessage({ type: 'evaluate', text: text() });
}

function whole(id, words) {
  const link = find(id)?.querySelector('.link');
  if (!link) return;
  closePop();
  const box = element('div', 'pop whole', words), r = link.getBoundingClientRect();
  box.tabIndex = -1;
  pop = { kind: 'whole', box };
  place(box, r.left - 200, r.bottom + 2, r.top - 2);
  box.focus();
}

// Mouse and keys.

$('evaluate').onclick = evaluate;
if ($('close')) $('close').onclick = () => vscode.postMessage({ type: 'close' });
$('help').onclick = () => vscode.postMessage({ type: 'help' });
$('recent').onclick = showHistory;
$('fold').onclick = () => { closePop(); fold(!folded); code.focus(); vscode.postMessage({ type: 'folded', folded }); };
addEventListener('mousedown', (e) => { if (pop && !pop.box.contains(e.target) && !$('recent').contains(e.target)) closePop(); });
addEventListener('blur', () => { if (pop?.kind !== 'whole') closePop(); vscode.postMessage({ type: 'away', away: true }); });
addEventListener('focus', () => vscode.postMessage({ type: 'away', away: false }));
scroll.addEventListener('mousedown', (e) => { if (e.target === scroll || e.target === paint) { e.preventDefault(); code.focus(); } });

code.addEventListener('input', (e) => {
  at = -1;
  changed();
  const before = code.value.slice(0, code.selectionStart);
  if (/^insert(Text|CompositionText)$/.test(e.inputType) && /([\p{L}_]|\.|::|@|\$)$/u.test(before) || (pop?.kind === 'complete' && /[\p{L}\p{N}_.]$/u.test(before))) complete();
  else { clearTimeout(waiting); offers = null; closePop(); }
});
code.addEventListener('click', closePop);

function codeKey(e) {
  const list = pop?.items;
  if (e.isComposing) return false;
  if (list && !e.altKey && !command(e)) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') return choose(pop.on + (e.key === 'ArrowDown' ? 1 : -1)), true;
    if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') { const p = pop; closePop(); p.take(p.on); return true; }
  }
  if (e.key === 'Enter' && command(e) && e.shiftKey) return vscode.postMessage({ type: 'watch', text: text() }), true;
  if (e.key === 'Enter' && (command(e) || folded)) return evaluate(), true;
  if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) return closePop(), through(e.key === 'ArrowUp' ? 1 : -1), true;
  if (folded && e.key === 'ArrowDown' && !command(e) && !e.shiftKey) return showHistory(), true;
  if (e.key === ' ' && e.ctrlKey) return complete(true), true;
  if (e.key === 'Tab' && !e.shiftKey && !folded) return insert('  '), true;
  if (e.key === 'Enter') {
    // The next line begins where this one does.
    const line = code.value.slice(code.value.lastIndexOf('\n', code.selectionStart - 1) + 1, code.selectionStart);
    return insert(`\n${/^[ \t]*/.exec(line)[0]}`), true;
  }
  return false;
}
function treeKey(e) {
  const rows = [...tree.querySelectorAll('.node')].filter((n) => n.offsetParent), i = rows.indexOf(chosen()), box = rows[i];
  const go = (n) => (select(rows[Math.max(0, Math.min(rows.length - 1, n))], true), true);
  if (command(e)) {
    if (e.key === 'c' && box?.row && !String(getSelection())) return vscode.postMessage({ type: 'copy', id: box.row.id }), true;
    return false;
  }
  if (e.key === 'ArrowDown') return go(i + 1);
  if (e.key === 'ArrowUp') return go(i - 1);
  if (e.key === 'Home') return go(0);
  if (e.key === 'End') return go(rows.length - 1);
  if (e.key === 'ArrowRight') return box?.classList.contains('open') ? go(i + 1) : (toggle(box, true), true);
  if (e.key === 'ArrowLeft') return box?.classList.contains('open') ? (toggle(box, false), true) : (select(box?.parentElement.closest('.node') ?? box, true), true);
  if (e.key === 'Enter' || e.key === ' ') return box?.load ? box.load() : toggle(box), true;
  return false;
}
addEventListener('keydown', (e) => {
  let done = false;
  if (e.key === 'Escape') { if (pop) { closePop(); code.focus(); } else vscode.postMessage({ type: 'close' }); done = true; }
  else if (e.target === code) done = codeKey(e);
  else if (tree.contains(e.target)) done = treeKey(e);
  if (!done && e.key === 'Enter' && command(e)) { evaluate(); done = true; }
  // What is done here must not also run a shortcut of the editor.
  if (done) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);

tree.addEventListener('mousedown', (e) => {
  const box = e.target.closest('.node');
  if (!box || e.target.closest('.message')) return;
  select(box);
  if (e.button) return;
  if (box.load) return box.load();
  if (e.target.closest('.link')) return e.preventDefault(), e.stopPropagation(), vscode.postMessage({ type: 'whole', id: box.row.id });
  if (e.target.closest('.turn')) return toggle(box);
});
tree.addEventListener('dblclick', (e) => { if (!e.target.closest('.turn, .link')) toggle(e.target.closest('.node')); });

// The lower edge of the field: pulled down, one line becomes several; pushed up to one line, it folds again.
const grip = $('grip'), LOWEST = 36;
grip.addEventListener('mousedown', (e) => e.preventDefault());
grip.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  closePop();
  grip.setPointerCapture(e.pointerId);
  const off = field.getBoundingClientRect().bottom - e.clientY, before = folded;
  let moved = false;
  grip.onpointermove = (m) => {
    if (!moved && Math.abs(m.clientY - e.clientY) < 3) return;
    moved = true;
    const tall = Math.round(m.clientY + off - field.getBoundingClientRect().top);
    if (folded !== tall < LOWEST) fold(tall < LOWEST);
    if (!folded) stretch(tall);
  };
  grip.onlostpointercapture = () => {
    grip.onpointermove = grip.onlostpointercapture = null;
    if (!moved) return;
    if (!folded) { const tall = field.offsetHeight; stretch(tall); vscode.postMessage({ type: 'tall', tall }); }
    if (folded !== before) vscode.postMessage({ type: 'folded', folded });
  };
});
grip.addEventListener('dblclick', () => { if (!folded) { stretch(0); vscode.postMessage({ type: 'tall', tall: 0 }); } });

let bounds = '', settled;
addEventListener('resize', () => {
  clearTimeout(settled);
  settled = setTimeout(() => {
    const now = { width: outerWidth, height: outerHeight };
    if (JSON.stringify(now) !== bounds && innerWidth > 200) vscode.postMessage({ type: 'bounds', bounds: now });
    bounds = JSON.stringify(now);
  }, 500);
});

let hinted;
addEventListener('message', ({ data: m }) => {
  if (m.type === 'state') {
    look(m.look);
    past = m.history;
    at = -1;
    code.value = '';
    fold(m.folded);
    stretch(m.tall);
    code.value = folded ? m.text.replace(/\r\n?|\n/g, RETURN) : m.text;
    draw(m.tokens && flat(m.tokens));
    answer(m.answer);
    if (m.select) { code.focus(); code.select(); }
  }
  if (m.type === 'look') { look(m.look); if (m.tokens) draw(flat(m.tokens)); }
  if (m.type === 'tokens' && m.tokens && m.text === text()) draw(flat(m.tokens));
  if (m.type === 'answer') { past = m.history; answer(m.answer); }
  if (m.type === 'children') {
    const box = find(m.id);
    if (box && m.answer.instead) { const own = node(m.answer.instead, box.depth); box.replaceWith(own); select(own); } else if (box) fill(box, m.answer);
  }
  if (m.type === 'whole') whole(m.id, m.text);
  if (m.type === 'completions' && offers?.request === m.request && offers.at === code.selectionStart && document.activeElement === code) offer(m.items);
  if (m.type === 'watched') {
    past = m.history;
    $('hint').textContent = 'Added to Watches';
    clearTimeout(hinted);
    hinted = setTimeout(() => { $('hint').textContent = folded ? HINTS.folded : HINTS.wide; }, 2000);
  }
});
vscode.postMessage({ type: 'ready' });
vscode.postMessage({ type: 'away', away: !document.hasFocus() });
