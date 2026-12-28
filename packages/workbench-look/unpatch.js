const fs = require('fs');
const path = require('path');

const FILES = ['ide-kit-ui.css', 'ide-kit-ui.js'];
/** A window that is reloaded takes a file it has seen from memory, so a changed file needs a new address. */
const tags = (version) => [`<link rel="stylesheet" href="./ide-kit-ui.css?v=${version}">`, `<script src="./ide-kit-ui.js?v=${version}"></script>`];
const OURS = /<(?:link|script)[^>]*"\.\/ide-kit-ui\.(?:css|js)(?:\?[^"]*)?"/;
/** The page without our lines. */
const without = (text) => text.split('\n').filter((l) => !OURS.test(l)).join('\n');

function workbenchDir(appRoot) {
  const dirs = ['electron-sandbox', 'electron-browser'].map((d) => path.join(appRoot, 'out', 'vs', 'code', d, 'workbench'));
  return dirs.find((d) => fs.existsSync(path.join(d, 'workbench.html'))) || dirs[0];
}

function unpatch(dir) {
  const html = path.join(dir, 'workbench.html');
  if (!fs.existsSync(html)) return false;
  const text = fs.readFileSync(html, 'utf8');
  const next = without(text);
  if (next !== text) fs.writeFileSync(html, next);
  for (const f of FILES) fs.rmSync(path.join(dir, f), { force: true });
  return next !== text;
}

module.exports = { FILES, tags, without, workbenchDir, unpatch };
