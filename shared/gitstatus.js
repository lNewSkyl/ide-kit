const CONFLICT = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU']);

function parse(raw) {
  const parts = raw.split('\0');
  const res = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (!p) continue;
    const code = p.slice(0, 2);
    const file = p.slice(3);
    let oldPath;
    if (code[0] === 'R' || code[0] === 'C') oldPath = parts[++i];
    if (code === '!!') continue;
    let status = 'M';
    if (code === '??') status = '?';
    else if (CONFLICT.has(code)) status = 'C';
    else if (code[0] === 'R') status = 'R';
    else if (code[0] === 'A' || code[1] === 'A') status = 'A';
    else if (code[0] === 'D' || code[1] === 'D') status = 'D';
    res.push({ path: file, oldPath, status, code });
  }
  return res.sort((a, b) => a.path.localeCompare(b.path));
}

module.exports = { parse, CONFLICT };
