const fs = require('fs');
const os = require('os');
const path = require('path');

function xmlDecode(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

function xmlEncode(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function listShelves(root) {
  const dir = path.join(root, '.idea/shelf');
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.xml')); } catch { return []; }
  const shelves = [];
  for (const f of files) {
    const xmlPath = path.join(dir, f);
    let xml;
    try { xml = fs.readFileSync(xmlPath, 'utf8'); } catch { continue; }
    const attr = (re) => { const m = xml.match(re); return m ? xmlDecode(m[1]) : null; };
    const patch = attr(/name="PATH" value="([^"]*)"/);
    if (!patch) continue;
    const patchPath = patch.replace('$PROJECT_DIR$', root);
    shelves.push({
      xmlPath,
      name: attr(/<changelist name="([^"]*)"/) || f.replace(/\.xml$/, ''),
      description: attr(/name="DESCRIPTION" value="([^"]*)"/) || '',
      date: Number(attr(/date="(\d+)"/) || 0),
      recycled: attr(/recycled="(\w+)"/) === 'true',
      deleted: attr(/deleted="(\w+)"/) === 'true',
      patchPath,
      binaries: [...xml.matchAll(/<binary>[\s\S]*?<\/binary>/g)].length,
    });
  }
  return shelves.sort((a, b) => b.date - a.date);
}

function stripPrefix(p) {
  if (!p || p === '/dev/null') return null;
  return p.replace(/^[ab]\//, '');
}

function parsePatch(text) {
  const lines = text.split('\n');
  const files = [];
  let cur = null;
  let i = 0;
  const start = () => {
    cur = { oldPath: null, newPath: null, baseRev: null, isNew: false, isDeleted: false, hunks: [] };
    files.push(cur);
  };
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith('Index: ')) {
      start();
      cur.indexPath = line.slice(7).trim();
      i++;
      continue;
    }
    if (line.startsWith('diff --git ')) {
      if (!cur || cur.oldPath || cur.hunks.length) start();
      i++;
      continue;
    }
    if (line.startsWith('new file mode')) { if (cur) cur.isNew = true; i++; continue; }
    if (line.startsWith('deleted file mode')) { if (cur) cur.isDeleted = true; i++; continue; }
    if (line.startsWith('--- ') && lines[i + 1] && lines[i + 1].startsWith('+++ ')) {
      if (!cur || cur.hunks.length) start();
      const [oldRaw, oldMeta = ''] = line.slice(4).split('\t');
      const [newRaw] = lines[i + 1].slice(4).split('\t');
      cur.oldPath = stripPrefix(oldRaw.trim());
      cur.newPath = stripPrefix(newRaw.trim());
      const rev = oldMeta.match(/revision ([0-9a-f]{7,40})/);
      if (rev) cur.baseRev = rev[1];
      if (!cur.oldPath) cur.isNew = true;
      if (!cur.newPath) cur.isDeleted = true;
      i += 2;
      continue;
    }
    const h = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (h && cur) {
      const hunk = { oldStart: Number(h[1]), oldCount: h[2] === undefined ? 1 : Number(h[2]), newStart: Number(h[3]), newCount: h[4] === undefined ? 1 : Number(h[4]), lines: [] };
      i++;
      let o = 0;
      let n = 0;
      while (i < lines.length && (o < hunk.oldCount || n < hunk.newCount || (lines[i] || '').startsWith('\\'))) {
        const l = lines[i];
        if (l.startsWith('\\')) { hunk.lines.push(l); i++; continue; }
        const c = l[0];
        if (c === ' ' || c === undefined) { o++; n++; hunk.lines.push(c === undefined ? ' ' : l); }
        else if (c === '-') { o++; hunk.lines.push(l); }
        else if (c === '+') { n++; hunk.lines.push(l); }
        else break;
        i++;
      }
      cur.hunks.push(hunk);
      continue;
    }
    i++;
  }
  for (const f of files) {
    f.path = f.newPath || f.oldPath || f.indexPath;
    if (!f.oldPath && !f.isNew) f.oldPath = f.path;
  }
  return files.filter((f) => f.path);
}

function splitText(text) {
  if (text === null || text === undefined) return { lines: [], eol: true };
  const eol = text.endsWith('\n');
  const lines = text.split('\n');
  if (eol) lines.pop();
  return { lines, eol };
}

function applyHunks(base, hunks) {
  const { lines: src, eol: srcEol } = splitText(base);
  const outLines = [];
  let pos = 0;
  let eol = srcEol;
  hunks.forEach((h, hi) => {
    const startIdx = h.oldCount === 0 ? h.oldStart : h.oldStart - 1;
    if (startIdx < pos) throw new Error(`hunk @@ -${h.oldStart} overlaps the previous one`);
    while (pos < startIdx) {
      if (pos >= src.length) throw new Error(`hunk @@ -${h.oldStart} is past the end of the base revision`);
      outLines.push(src[pos++]);
    }
    let prev = null;
    let newNoEol = false;
    for (const l of h.lines) {
      if (l.startsWith('\\')) {
        if (prev === '+' || prev === ' ') newNoEol = true;
        continue;
      }
      const kind = l[0];
      const body = l.slice(1);
      if (kind === ' ' || kind === '-') {
        if (src[pos] !== body) throw new Error(`hunk @@ -${h.oldStart} does not match the base revision`);
        pos++;
      }
      if (kind === ' ' || kind === '+') outLines.push(body);
      prev = kind;
    }
    if (hi === hunks.length - 1 && pos >= src.length) eol = !newNoEol;
  });
  while (pos < src.length) outLines.push(src[pos++]);
  if (!outLines.length) return '';
  return outLines.join('\n') + (eol ? '\n' : '');
}

function applyHunksFuzzy(text, hunks) {
  const { lines: src, eol: srcEol } = splitText(text);
  const outLines = [];
  let pos = 0;
  let eol = srcEol;
  let offset = 0;
  hunks.forEach((h, hi) => {
    const old = h.lines.filter((l) => l[0] === ' ' || l[0] === '-').map((l) => l.slice(1));
    const expected = Math.max(pos, (h.oldCount === 0 ? h.oldStart : h.oldStart - 1) + offset);
    const matchesAt = (at) => at >= pos && at + old.length <= src.length && old.every((l, k) => src[at + k] === l);
    let at = -1;
    for (let d = 0; d <= src.length; d++) {
      if (matchesAt(expected - d)) { at = expected - d; break; }
      if (matchesAt(expected + d)) { at = expected + d; break; }
      if (expected - d < pos && expected + d > src.length) break;
    }
    if (at < 0) throw new Error(`hunk @@ -${h.oldStart} does not fit the current file`);
    offset = at - (h.oldCount === 0 ? h.oldStart : h.oldStart - 1);
    while (pos < at) outLines.push(src[pos++]);
    let prev = null;
    let newNoEol = false;
    for (const l of h.lines) {
      if (l.startsWith('\\')) {
        if (prev === '+' || prev === ' ') newNoEol = true;
        continue;
      }
      if (l[0] === ' ' || l[0] === '-') pos++;
      if (l[0] === ' ' || l[0] === '+') outLines.push(l.slice(1));
      prev = l[0];
    }
    if (hi === hunks.length - 1 && pos >= src.length) eol = !newNoEol;
  });
  while (pos < src.length) outLines.push(src[pos++]);
  if (!outLines.length) return '';
  return outLines.join('\n') + (eol ? '\n' : '');
}

function shelfName(description, root) {
  const dir = path.join(root, '.idea/shelf');
  const base = description.replace(/[^A-Za-z0-9._\-\[\]()&]/g, '_').slice(0, 100) || 'Changes';
  let name = base;
  let n = 1;
  while (fs.existsSync(path.join(dir, name)) || fs.existsSync(path.join(dir, name.replace(/[^A-Za-z0-9._-]/g, '_') + '.xml'))) name = base + n++;
  return name;
}

function writeShelf(root, description, patchText) {
  const dir = path.join(root, '.idea/shelf');
  const name = shelfName(description, root);
  const first = !fs.existsSync(dir);
  fs.mkdirSync(path.join(dir, name), { recursive: true });
  // JetBrains IDEs keep the shelf out of Git with the .gitignore of a project they made. Without one it would show up among the changes.
  if (first && !fs.existsSync(path.join(root, '.idea/.gitignore'))) fs.writeFileSync(path.join(dir, '.gitignore'), '*\n');
  const patchPath = path.join(dir, name, 'shelved.patch');
  fs.writeFileSync(patchPath, patchText);
  const xmlPath = path.join(dir, name.replace(/[^A-Za-z0-9._-]/g, '_') + '.xml');
  fs.writeFileSync(xmlPath, `<changelist name="${xmlEncode(name)}" date="${Date.now()}" recycled="false">\n  <option name="PATH" value="$PROJECT_DIR$/.idea/shelf/${xmlEncode(name)}/shelved.patch" />\n  <option name="DESCRIPTION" value="${xmlEncode(description)}" />\n</changelist>`);
  return { name, xmlPath, patchPath };
}

function setDescription(xmlPath, description) {
  const xml = fs.readFileSync(xmlPath, 'utf8');
  const opt = `<option name="DESCRIPTION" value="${xmlEncode(description)}" />`;
  const next = /<option name="DESCRIPTION" value="[^"]*"\s*\/>/.test(xml) ? xml.replace(/<option name="DESCRIPTION" value="[^"]*"\s*\/>/, () => opt) : xml.replace(/<\/changelist>/, () => `  ${opt}\n</changelist>`);
  fs.writeFileSync(xmlPath, next);
}

function gitPatch(files) {
  let text = '';
  for (const f of files) {
    const oldPath = f.oldPath || f.path;
    text += `diff --git a/${oldPath} b/${f.path}\n`;
    if (f.isNew) text += 'new file mode 100644\n';
    if (f.isDeleted) text += 'deleted file mode 100644\n';
    text += `--- ${f.isNew ? '/dev/null' : 'a/' + oldPath}\n+++ ${f.isDeleted ? '/dev/null' : 'b/' + f.path}\n`;
    for (const h of f.hunks) text += `@@ -${h.oldStart},${h.oldCount} +${h.newStart},${h.newCount} @@\n${h.lines.join('\n')}\n`;
  }
  return text;
}

function setRecycled(xmlPath, recycled) {
  const xml = fs.readFileSync(xmlPath, 'utf8');
  const next = /recycled="\w+"/.test(xml) ? xml.replace(/recycled="\w+"/, `recycled="${recycled}"`) : xml.replace(/<changelist /, `<changelist recycled="${recycled}" `);
  fs.writeFileSync(xmlPath, next);
}

function toIdeaPatch(gitDiff, rev, stamp) {
  return gitDiff
    .split('\n')
    .map((l, i, all) => {
      if (l.startsWith('diff --git ')) {
        const m = l.match(/^diff --git a\/(.*) b\/(.*)$/);
        const p = m ? m[2] : '';
        return `Index: ${p}\n===================================================================\n${l}`;
      }
      if (l.startsWith('--- ') && all[i + 1] && all[i + 1].startsWith('+++ ')) return `${l}\t(revision ${rev})`;
      if (l.startsWith('+++ ') && all[i - 1] && all[i - 1].startsWith('--- ')) return `${l}\t(date ${stamp})`;
      if (/^index [0-9a-f]+\.\.[0-9a-f]+/.test(l)) return null;
      return l;
    })
    .filter((l) => l !== null)
    .join('\n');
}

function tmpFile(content) {
  const p = path.join(os.tmpdir(), `rm-shelf-${process.pid}-${Math.random().toString(36).slice(2)}`);
  fs.writeFileSync(p, content);
  return p;
}

/** "1 file", "3 files". */
const filesOf = (n, kind = '') => `${n} ${kind}file${n === 1 ? '' : 's'}`;

module.exports = { filesOf, listShelves, parsePatch, applyHunks, applyHunksFuzzy, writeShelf, setRecycled, setDescription, gitPatch, toIdeaPatch, tmpFile, splitText };
