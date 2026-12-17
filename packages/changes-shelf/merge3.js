function splitText(text) {
  const s = text || '';
  const crlf = (s.match(/\r\n/g) || []).length;
  const lf = (s.match(/\n/g) || []).length;
  const eol = crlf && crlf * 2 >= lf ? '\r\n' : '\n';
  const lines = s.split(/\r?\n/);
  const finalNewline = lines.length > 1 && lines[lines.length - 1] === '';
  if (finalNewline || s === '') lines.pop();
  return { lines, eol, finalNewline };
}

function diff(a, b) {
  const n = a.length;
  const m = b.length;
  let start = 0;
  while (start < n && start < m && a[start] === b[start]) start++;
  let endA = n;
  let endB = m;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const A = a.slice(start, endA);
  const B = b.slice(start, endB);
  const N = A.length;
  const M = B.length;
  const hunks = [];
  if (!N && !M) return hunks;
  if (!N || !M) return [{ aStart: start, aEnd: endA, bStart: start, bEnd: endB }];
  const max = N + M;
  const off = max;
  const v = new Int32Array(2 * max + 2);
  const trace = [];
  let found = false;
  for (let d = 0; d <= max && !found; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < N && y < M && A[x] === B[y]) { x++; y++; }
      v[off + k] = x;
      if (x >= N && y >= M) { found = true; break; }
    }
  }
  const ops = [];
  let x = N;
  let y = M;
  for (let d = trace.length - 1; d >= 0; d--) {
    const vv = trace[d];
    const k = x - y;
    const prevK = k === -d || (k !== d && vv[off + k - 1] < vv[off + k + 1]) ? k + 1 : k - 1;
    const prevX = d === 0 ? 0 : vv[off + prevK];
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) { ops.push(['=', x - 1, y - 1]); x--; y--; }
    if (d > 0) {
      if (x === prevX) ops.push(['+', x, y - 1]);
      else ops.push(['-', x - 1, y]);
    }
    x = prevX;
    y = prevY;
  }
  ops.reverse();
  let cur = null;
  let ai = 0;
  let bi = 0;
  for (const op of ops) {
    if (op[0] === '=') {
      if (cur) { hunks.push(cur); cur = null; }
      ai = op[1] + 1;
      bi = op[2] + 1;
      continue;
    }
    if (!cur) cur = { aStart: ai, aEnd: ai, bStart: bi, bEnd: bi };
    if (op[0] === '-') { cur.aEnd = op[1] + 1; ai = op[1] + 1; }
    else { cur.bEnd = op[2] + 1; bi = op[2] + 1; }
  }
  if (cur) hunks.push(cur);
  return hunks.map((h) => ({ aStart: h.aStart + start, aEnd: h.aEnd + start, bStart: h.bStart + start, bEnd: h.bEnd + start }));
}

const delta = (h) => (h.bEnd - h.bStart) - (h.aEnd - h.aStart);
const same = (a, b) => a.length === b.length && a.every((l, i) => l === b[i]);

function merge3(baseText, oursText, theirsText) {
  const base = splitText(baseText).lines;
  const oursS = splitText(oursText);
  const theirsS = splitText(theirsText);
  const ours = oursS.lines;
  const theirs = theirsS.lines;
  const hA = diff(base, ours).map((h) => ({ ...h, side: 'ours' }));
  const hB = diff(base, theirs).map((h) => ({ ...h, side: 'theirs' }));
  const all = [...hA, ...hB].sort((p, q) => p.aStart - q.aStart || p.aEnd - q.aEnd);
  const groups = [];
  for (const h of all) {
    const g = groups[groups.length - 1];
    if (g && h.aStart <= g.end && (h.aStart < g.end || g.sides.has(h.side) === false)) {
      g.hunks.push(h);
      g.end = Math.max(g.end, h.aEnd);
      g.sides.add(h.side);
    } else groups.push({ start: h.aStart, end: h.aEnd, hunks: [h], sides: new Set([h.side]) });
  }
  const segments = [];
  let pos = 0;
  let dA = 0;
  let dB = 0;
  let id = 0;
  const equal = (from, to) => {
    if (to > from) segments.push({ kind: 'equal', lines: base.slice(from, to) });
  };
  for (const g of groups) {
    equal(pos, g.start);
    const inA = g.hunks.filter((h) => h.side === 'ours');
    const inB = g.hunks.filter((h) => h.side === 'theirs');
    const oStart = g.start + dA;
    const tStart = g.start + dB;
    const gdA = inA.reduce((s, h) => s + delta(h), 0);
    const gdB = inB.reduce((s, h) => s + delta(h), 0);
    const b = base.slice(g.start, g.end);
    const o = ours.slice(oStart, g.end + dA + gdA);
    const t = theirs.slice(tStart, g.end + dB + gdB);
    let type;
    if (!inB.length) type = 'ours';
    else if (!inA.length) type = 'theirs';
    else type = same(o, t) ? 'both' : 'conflict';
    segments.push({ kind: 'chunk', id: id++, type, base: b, ours: o, theirs: t });
    dA += gdA;
    dB += gdB;
    pos = g.end;
  }
  equal(pos, base.length);
  return { segments, eol: oursS.eol, finalNewline: oursS.finalNewline || (!ours.length && theirsS.finalNewline) };
}

function sideKind(base, side) {
  if (!base.length) return 'inserted';
  if (!side.length) return 'deleted';
  return 'modified';
}

module.exports = { splitText, diff, merge3, sideKind };
