const fs = require('fs');
const path = require('path');
const { workbenchDir, unpatch } = require('./unpatch');

function appRoots() {
  const roots = [];
  const exe = process.execPath;
  const i = exe.indexOf('.app/Contents/');
  if (i >= 0) roots.push(path.join(exe.slice(0, i + 4), 'Contents', 'Resources', 'app'));
  roots.push(path.join(path.dirname(exe), 'resources', 'app'));
  // Only for a copy that Cursor itself installed: another editor must not take the patch out of Cursor.
  if (process.platform === 'darwin' && __dirname.includes(`${path.sep}.cursor${path.sep}`)) roots.push('/Applications/Cursor.app/Contents/Resources/app');
  return [...new Set(roots)];
}

function anotherVersionInstalled() {
  const here = path.basename(__dirname);
  const prefix = here.replace(/-\d+\.\d+\.\d+.*$/, '-');
  const parent = path.dirname(__dirname);
  let obsolete = {};
  try { obsolete = JSON.parse(fs.readFileSync(path.join(parent, '.obsolete'), 'utf8')); } catch (e) { obsolete = {}; }
  try {
    return fs.readdirSync(parent).some((d) => d !== here && d.startsWith(prefix) && !obsolete[d]);
  } catch (e) {
    return false;
  }
}

if (!anotherVersionInstalled()) {
  for (const root of appRoots()) {
    try { unpatch(workbenchDir(root)); } catch (e) { process.stderr.write(`IDE Kit: could not remove the UI patch from ${root}: ${e.message}\n`); }
  }
}
