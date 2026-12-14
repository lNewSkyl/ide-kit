const fs = require('fs');
const path = require('path');

const FILES = ['ide-kit-ui.css', 'ide-kit-ui.js'];
const TAGS = ['<link rel="stylesheet" href="./ide-kit-ui.css">', '<script src="./ide-kit-ui.js"></script>'];

function workbenchDir(appRoot) {
  return path.join(appRoot, 'out', 'vs', 'code', 'electron-sandbox', 'workbench');
}

function unpatch(dir) {
  const html = path.join(dir, 'workbench.html');
  if (!fs.existsSync(html)) return false;
  const text = fs.readFileSync(html, 'utf8');
  const next = text.split('\n').filter((l) => !TAGS.some((t) => l.includes(t))).join('\n');
  if (next !== text) fs.writeFileSync(html, next);
  for (const f of FILES) fs.rmSync(path.join(dir, f), { force: true });
  return next !== text;
}

module.exports = { FILES, TAGS, workbenchDir, unpatch };
