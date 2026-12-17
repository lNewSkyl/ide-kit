(() => {
  const vscode = acquireVsCodeApi();
  const $ = (s, r = document) => r.querySelector(s);
  const P = { left: $('#left'), result: $('#result'), right: $('#right') };
  const ta = $('#result textarea');
  const ARROW_R = '';
  const ARROW_L = '';
  const CLOSE = '';
  let cfg;
  let LH = 20;
  let CH = 8;
  let segs = [];
  let eol = '\n';
  let finalNewline = true;
  let tokOurs = [];
  let tokTheirs = [];
  let resTokens = null;
  let resTokensText = null;
  const tokCache = new Map();
  let hist = [];
  let future = [];
  let lastTypeAt = 0;
  let cur = -1;
  let dirty = false;
  let reqId = 0;
  let syncing = null;
  let tokTimer = null;
  let initial = null;
  let init = null;
  let pendingText = '';

  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const isChunk = (s) => s.kind === 'chunk';
  const lenOf = (pane, s) => (pane === 'result' ? s.res.length : s.kind === 'equal' ? s.lines.length : pane === 'left' ? s.ours.length : s.theirs.length);
  const linesOf = (pane) => segs.flatMap((s) => (pane === 'result' ? s.res : s.kind === 'equal' ? s.lines : pane === 'left' ? s.ours : s.theirs));
  const resolved = (s) => !isChunk(s) || (s.os !== 'pending' && s.ts !== 'pending');
  const unresolved = () => segs.filter((s) => isChunk(s) && !resolved(s));
  const sideKind = (base, side) => (!base.length ? 'inserted' : !side.length ? 'deleted' : 'modified');

  function startOf(pane, seg) {
    let acc = 0;
    for (const s of segs) { if (s === seg) return acc; acc += lenOf(pane, s); }
    return acc;
  }

  function kindFor(pane, s) {
    if (!isChunk(s)) return null;
    if (pane === 'left') {
      if (s.os !== 'pending') return null;
      return s.type === 'conflict' ? 'conflict' : sideKind(s.base, s.ours);
    }
    if (pane === 'right') {
      if (s.ts !== 'pending') return null;
      return s.type === 'conflict' ? 'conflict' : sideKind(s.base, s.theirs);
    }
    if (resolved(s)) return null;
    if (s.type === 'conflict') return 'conflict';
    return sideKind(s.base, s.type === 'theirs' ? s.theirs : s.ours);
  }

  function tokensFor(pane, i, text) {
    if (pane === 'left') return tokOurs[i];
    if (pane === 'right') return tokTheirs[i];
    if (resTokens && resTokensText === currentText()) return resTokens[i];
    return tokCache.get(text);
  }

  function lineHtml(text, toks) {
    if (!toks || toks.map((t) => t[0]).join('') !== text) return esc(text) || ' ';
    let h = '';
    for (const [t, color, style] of toks) {
      let css = color ? `color:${color};` : '';
      if (style & 1) css += 'font-style:italic;';
      if (style & 2) css += 'font-weight:bold;';
      if (style & 4) css += 'text-decoration:underline;';
      h += css ? `<span style="${css}">${esc(t)}</span>` : esc(t);
    }
    return h || ' ';
  }

  function renderPane(pane) {
    const root = P[pane];
    const lines = linesOf(pane);
    const gut = $('.gut', root);
    const code = $('.code', root);
    const digits = String(Math.max(lines.length, 1)).length;
    const gw = Math.ceil(digits * CH + 16);
    gut.style.width = gw + 'px';
    gut.textContent = lines.map((_, i) => i + 1).join('\n');
    let maxLen = 0;
    for (const l of lines) maxLen = Math.max(maxLen, l.replace(/\t/g, ' '.repeat(cfg.tabSize)).length);
    const width = Math.ceil(maxLen * CH + 60);
    code.style.minWidth = width + 'px';
    let hls = '';
    let acc = 0;
    for (const s of segs) {
      const len = lenOf(pane, s);
      const k = kindFor(pane, s);
      if (k) hls += `<div class="hl k-${k}${len ? '' : ' zero'}${s === segs[cur] ? ' cur' : ''}" style="top:${acc * LH}px;height:${len * LH}px"></div>`;
      acc += len;
    }
    let body = '';
    for (let i = 0; i < lines.length; i++) body += `<div class="ln">${lineHtml(lines[i], tokensFor(pane, i, lines[i]))}</div>`;
    code.innerHTML = hls + `<div class="lines">${body}</div>`;
    const h = Math.max(lines.length, 1) * LH + LH * 4;
    $('.content', root).style.height = h + 'px';
    gut.style.height = h + 'px';
    if (pane === 'result') {
      ta.style.left = gw + 'px';
      ta.style.width = Math.max(width, root.clientWidth - gw) + 'px';
      ta.style.height = h + 'px';
    }
  }

  function renderAll() {
    renderPane('left');
    renderPane('result');
    renderPane('right');
    drawStrips();
    updateStatus();
  }

  function currentText() {
    return linesOf('result').join('\n');
  }

  function setTa() {
    const t = currentText();
    if (ta.value !== t) ta.value = t;
  }

  const COLORS = {
    conflict: ['rgba(190,64,64,.32)', 'rgba(220,80,80,.9)'],
    modified: ['rgba(64,116,180,.32)', 'rgba(90,140,210,.9)'],
    inserted: ['rgba(80,150,85,.30)', 'rgba(100,180,100,.9)'],
    deleted: ['rgba(140,140,140,.30)', 'rgba(170,170,170,.9)'],
  };

  function drawStrip(strip, from, to, side) {
    const canvas = $('canvas', strip);
    const acts = $('.acts', strip);
    const W = strip.clientWidth;
    const H = strip.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px';
      canvas.style.height = H + 'px';
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    let html = '';
    let a1 = 0;
    let a2 = 0;
    const st1 = P[from].scrollTop;
    const st2 = P[to].scrollTop;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const l1 = lenOf(from, s);
      const l2 = lenOf(to, s);
      const sidePane = side === 'left' ? from : to;
      const k = kindFor(sidePane, s);
      if (k && !resolved(s)) {
        const y1 = a1 * LH - st1;
        const y1b = y1 + l1 * LH;
        const y2 = a2 * LH - st2;
        const y2b = y2 + l2 * LH;
        if (!(Math.max(y1b, y2b) < -LH || Math.min(y1, y2) > H + LH)) {
          const [fill, line] = COLORS[k];
          ctx.beginPath();
          ctx.moveTo(0, y1);
          ctx.bezierCurveTo(W / 2, y1, W / 2, y2, W, y2);
          ctx.lineTo(W, y2b);
          ctx.bezierCurveTo(W / 2, y2b, W / 2, y1b, 0, y1b);
          ctx.closePath();
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.strokeStyle = line;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, y1);
          ctx.bezierCurveTo(W / 2, y1, W / 2, y2, W, y2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, y1b);
          ctx.bezierCurveTo(W / 2, y1b, W / 2, y2b, W, y2b);
          ctx.stroke();
          const ay = Math.round((side === 'left' ? y1 : y2) + 1);
          if (ay > -LH && ay < H) {
            if (side === 'left') {
              html += `<span class="act" data-i="${i}" data-side="left" data-a="apply" title="Accept (${esc(init.leftShort)})" style="left:3px;top:${ay}px">${ARROW_R}</span>`;
              html += `<span class="act" data-i="${i}" data-side="left" data-a="ignore" title="Ignore" style="left:22px;top:${ay}px">${CLOSE}</span>`;
            } else {
              html += `<span class="act" data-i="${i}" data-side="right" data-a="apply" title="Accept (${esc(init.rightShort)})" style="right:3px;top:${ay}px">${ARROW_L}</span>`;
              html += `<span class="act" data-i="${i}" data-side="right" data-a="ignore" title="Ignore" style="right:22px;top:${ay}px">${CLOSE}</span>`;
            }
          }
        }
      }
      a1 += l1;
      a2 += l2;
    }
    acts.innerHTML = html;
  }

  let drawQueued = false;
  function drawStrips() {
    if (drawQueued) return;
    drawQueued = true;
    requestAnimationFrame(() => {
      drawQueued = false;
      drawStrip($('#stripL'), 'left', 'result', 'left');
      drawStrip($('#stripR'), 'result', 'right', 'right');
    });
  }

  function updateStatus() {
    const un = unresolved();
    const conflicts = un.filter((s) => s.type === 'conflict');
    const allConflicts = segs.filter((s) => isChunk(s) && s.type === 'conflict').length;
    let counter;
    if (!un.length) counter = 'All changes processed';
    else if (cur >= 0 && segs[cur] && segs[cur].type === 'conflict' && !resolved(segs[cur])) counter = `Conflict ${conflicts.indexOf(segs[cur]) + 1} / ${conflicts.length}`;
    else counter = conflicts.length ? `${conflicts.length} conflict${conflicts.length === 1 ? '' : 's'}` : `${un.length} change${un.length === 1 ? '' : 's'}`;
    $('#counter').textContent = counter;
    const nonC = un.filter((s) => s.type !== 'conflict').length;
    $('#info').textContent = un.length ? `${un.length} change${un.length === 1 ? '' : 's'} left, ${conflicts.length} of ${allConflicts} conflict${allConflicts === 1 ? '' : 's'}` : 'All changes have been processed';
    $('#nonConflicting').disabled = !nonC;
    $('#prev').disabled = !un.length;
    $('#next').disabled = !un.length;
    $('#reset').disabled = !dirty;
  }

  function snapshot() {
    return JSON.stringify(segs.map((s) => ({ res: s.res, os: s.os, ts: s.ts })));
  }

  function restore(snap) {
    const data = JSON.parse(snap);
    data.forEach((d, i) => { segs[i].res = d.res; segs[i].os = d.os; segs[i].ts = d.ts; });
    setTa();
    renderAll();
    scheduleTokenize();
  }

  function remember() {
    hist.push(snapshot());
    if (hist.length > 300) hist.shift();
    future = [];
    dirty = true;
    lastTypeAt = 0;
  }

  function act(i, side, action) {
    const s = segs[i];
    if (!s || !isChunk(s)) return;
    remember();
    const key = side === 'left' ? 'os' : 'ts';
    const other = side === 'left' ? 'ts' : 'os';
    if (action === 'apply') {
      const lines = side === 'left' ? s.ours : s.theirs;
      s.res = s.type === 'conflict' && s[other] === 'applied' ? s.res.concat(lines) : lines.slice();
      s[key] = 'applied';
      if (s.type === 'both') s[other] = 'applied';
    } else {
      s[key] = 'ignored';
      if (s.type === 'both') s[other] = 'ignored';
    }
    cur = i;
    setTa();
    renderAll();
    scheduleTokenize();
  }

  function applyNonConflicting() {
    const list = unresolved().filter((s) => s.type !== 'conflict');
    if (!list.length) return;
    remember();
    for (const s of list) {
      if (s.type === 'theirs') { s.res = s.theirs.slice(); s.ts = 'applied'; }
      else { s.res = s.ours.slice(); s.os = 'applied'; if (s.type === 'both') s.ts = 'applied'; }
    }
    setTa();
    renderAll();
    scheduleTokenize();
  }

  function reset() {
    if (!initial) return;
    remember();
    restore(initial);
    dirty = false;
    updateStatus();
  }

  function go(dir) {
    const list = unresolved();
    if (!list.length) return;
    const curStart = cur >= 0 && segs[cur] ? startOf('result', segs[cur]) : dir > 0 ? -1 : Infinity;
    let target;
    if (dir > 0) target = list.find((s) => startOf('result', s) > curStart && s !== segs[cur]) || list[0];
    else target = [...list].reverse().find((s) => startOf('result', s) < curStart && s !== segs[cur]) || list[list.length - 1];
    cur = segs.indexOf(target);
    const y = startOf('result', target) * LH - P.result.clientHeight / 3;
    P.result.scrollTop = Math.max(0, y);
    sync('result');
    renderAll();
  }

  function mapScroll(from, to, top) {
    const L = top / LH;
    let a = 0;
    let b = 0;
    for (const s of segs) {
      const fl = lenOf(from, s);
      const tl = lenOf(to, s);
      if (!fl && L <= a) return b * LH;
      if (L < a + fl) return (b + ((L - a) / fl) * tl) * LH;
      a += fl;
      b += tl;
    }
    return (b + (L - a)) * LH;
  }

  function sync(from) {
    syncing = from;
    for (const p of ['left', 'result', 'right']) {
      if (p === from) continue;
      P[p].scrollTop = mapScroll(from, p, P[from].scrollTop);
    }
    drawStrips();
    requestAnimationFrame(() => { syncing = null; });
  }

  for (const p of ['left', 'result', 'right']) {
    P[p].addEventListener('scroll', () => {
      if (syncing && syncing !== p) { drawStrips(); return; }
      sync(p);
    });
  }

  function replaceResult(p, oldEnd, newLines) {
    const ranges = [];
    let acc = 0;
    for (const s of segs) { ranges.push([acc, acc + s.res.length]); acc += s.res.length; }
    let first = -1;
    if (oldEnd === p) {
      first = segs.findIndex((s, i) => isChunk(s) && ranges[i][0] === p && ranges[i][1] === p);
      if (first < 0) first = ranges.findIndex(([a, b]) => p >= a && p < b);
      if (first < 0) first = ranges.findIndex(([a, b]) => p === b);
      if (first < 0) first = segs.length - 1;
    } else first = ranges.findIndex(([a, b]) => p >= a && p < b);
    if (first < 0) first = segs.length - 1;
    let last = first;
    while (last < segs.length - 1 && ranges[last][1] < oldEnd) last++;
    const fs = segs[first];
    const before = fs.res.slice(0, p - ranges[first][0]);
    const ls = segs[last];
    const after = ls.res.slice(Math.max(0, oldEnd - ranges[last][0]));
    if (first === last) fs.res = before.concat(newLines, after);
    else {
      fs.res = before.concat(newLines, after);
      for (let k = first + 1; k <= last; k++) segs[k].res = [];
    }
  }

  function onEdit() {
    const newLines = ta.value.split('\n');
    const old = linesOf('result');
    let p = 0;
    while (p < old.length && p < newLines.length && old[p] === newLines[p]) p++;
    let s = 0;
    while (s < old.length - p && s < newLines.length - p && old[old.length - 1 - s] === newLines[newLines.length - 1 - s]) s++;
    if (p === old.length && p === newLines.length) return;
    replaceResult(p, old.length - s, newLines.slice(p, newLines.length - s));
    dirty = true;
    renderPane('result');
    drawStrips();
    updateStatus();
    scheduleTokenize();
    revealCaret();
  }

  ta.addEventListener('beforeinput', () => {
    const now = Date.now();
    if (now - lastTypeAt > 800) { hist.push(snapshot()); if (hist.length > 300) hist.shift(); future = []; }
    lastTypeAt = now;
  });
  ta.addEventListener('input', onEdit);

  function caretPos() {
    const v = ta.value.slice(0, ta.selectionEnd);
    const line = (v.match(/\n/g) || []).length;
    const col = v.length - (v.lastIndexOf('\n') + 1);
    const lineText = v.slice(v.lastIndexOf('\n') + 1);
    return { line, col: lineText.replace(/\t/g, ' '.repeat(cfg.tabSize)).length || col };
  }

  function revealCaret() {
    const { line, col } = caretPos();
    const pane = P.result;
    const gw = $('.gut', pane).offsetWidth;
    const y = line * LH;
    if (y < pane.scrollTop) pane.scrollTop = y;
    else if (y + LH > pane.scrollTop + pane.clientHeight) pane.scrollTop = y + LH - pane.clientHeight;
    const x = col * CH;
    const viewW = pane.clientWidth - gw;
    if (x < pane.scrollLeft) pane.scrollLeft = Math.max(0, x - 20);
    else if (x > pane.scrollLeft + viewW - 20) pane.scrollLeft = x - viewW + 40;
  }

  ta.addEventListener('keyup', (e) => { if (/^Arrow|^Page|^Home|^End/.test(e.key)) revealCaret(); });
  ta.addEventListener('click', () => {
    const { line } = caretPos();
    let acc = 0;
    for (let i = 0; i < segs.length; i++) {
      const len = segs[i].res.length;
      if (isChunk(segs[i]) && line >= acc && line < acc + Math.max(len, 1)) { if (cur !== i) { cur = i; renderAll(); } break; }
      acc += len;
    }
  });

  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      if (!e.shiftKey) document.execCommand('insertText', false, ' '.repeat(cfg.tabSize));
      return;
    }
    if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      const v = ta.value.slice(0, ta.selectionStart);
      const lineText = v.slice(v.lastIndexOf('\n') + 1);
      const indent = (lineText.match(/^[ \t]*/) || [''])[0];
      document.execCommand('insertText', false, '\n' + indent);
    }
  });

  function undo() {
    if (!hist.length) return;
    future.push(snapshot());
    restore(hist.pop());
    lastTypeAt = 0;
  }

  function redo() {
    if (!future.length) return;
    hist.push(snapshot());
    restore(future.pop());
    lastTypeAt = 0;
  }

  document.addEventListener('keydown', (e) => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && !e.altKey && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (e.key === 'F7') { e.preventDefault(); go(e.shiftKey ? -1 : 1); return; }
    if (mod && e.key === 'Enter') { e.preventDefault(); apply(); }
  }, true);

  function scheduleTokenize() {
    clearTimeout(tokTimer);
    tokTimer = setTimeout(() => {
      pendingText = currentText();
      vscode.postMessage({ type: 'tokenize', id: ++reqId, text: pendingText });
    }, 250);
  }

  function resultText() {
    const lines = linesOf('result');
    return lines.join(eol) + (finalNewline && lines.length ? eol : '');
  }

  function apply() {
    vscode.postMessage({ type: 'apply', text: resultText(), unresolved: unresolved().length });
  }

  document.addEventListener('click', (e) => {
    const a = e.target.closest('.act');
    if (!a) return;
    e.preventDefault();
    act(Number(a.dataset.i), a.dataset.side, a.dataset.a);
  });
  $('#prev').addEventListener('click', () => go(-1));
  $('#next').addEventListener('click', () => go(1));
  $('#nonConflicting').addEventListener('click', applyNonConflicting);
  $('#reset').addEventListener('click', reset);
  $('#apply').addEventListener('click', apply);
  $('#abort').addEventListener('click', () => vscode.postMessage({ type: 'abort', dirty }));
  $('#acceptLeft').addEventListener('click', () => vscode.postMessage({ type: 'acceptSide', side: 'left' }));
  $('#acceptRight').addEventListener('click', () => vscode.postMessage({ type: 'acceptSide', side: 'right' }));
  window.addEventListener('resize', () => { renderPane('result'); drawStrips(); });

  window.addEventListener('message', (ev) => {
    const m = ev.data;
    if (m.type === 'init') {
      init = m;
      cfg = m.config;
      LH = cfg.lineHeight;
      eol = m.eol;
      finalNewline = m.finalNewline;
      const font = `${cfg.fontSize}px ${cfg.fontFamily}`;
      const style = document.createElement('style');
      style.textContent = `.ln,.gut,#result textarea{font-family:${cfg.fontFamily};font-size:${cfg.fontSize}px;line-height:${LH}px;tab-size:${cfg.tabSize};font-variant-ligatures:none}.ln{height:${LH}px}.code{color:${cfg.fg}}#result textarea{caret-color:${cfg.fg}}`;
      document.head.appendChild(style);
      const c = document.createElement('canvas').getContext('2d');
      c.font = font;
      CH = c.measureText('0'.repeat(100)).width / 100 || 8;
      tokOurs = m.tokens.ours;
      tokTheirs = m.tokens.theirs;
      for (const list of [tokOurs, tokTheirs]) for (const t of list) tokCache.set(t.map((x) => x[0]).join(''), t);
      segs = m.segments.map((s) => (s.kind === 'equal'
        ? { kind: 'equal', lines: s.lines, res: s.lines.slice() }
        : { ...s, res: s.base.slice(), os: s.type === 'theirs' ? 'none' : 'pending', ts: s.type === 'ours' ? 'none' : 'pending' }));
      initial = snapshot();
      $('#hLeft').textContent = m.left;
      $('#hRight').textContent = m.right;
      $('#hRes').textContent = `Result — ${m.file}`;
      $('#acceptLeft').textContent = `Accept ${m.leftShort}`;
      $('#acceptRight').textContent = `Accept ${m.rightShort}`;
      setTa();
      renderAll();
      scheduleTokenize();
      go(1);
      ta.setSelectionRange(0, 0);
      ta.focus({ preventScroll: true });
    }
    if (m.type === 'tokens' && m.id === reqId) {
      resTokens = m.tokens;
      resTokensText = pendingText;
      for (const t of m.tokens) tokCache.set(t.map((x) => x[0]).join(''), t);
      renderPane('result');
    }
  });

  vscode.postMessage({ type: 'ready' });
})();
