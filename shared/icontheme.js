const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

let cache = null;

function themeFile() {
  const id = vscode.workspace.getConfiguration('workbench').get('iconTheme');
  for (const ext of vscode.extensions.all) {
    const themes = (ext.packageJSON.contributes && ext.packageJSON.contributes.iconThemes) || [];
    const t = themes.find((x) => x.id === id);
    if (t) return path.join(ext.extensionPath, t.path);
  }
  return null;
}

function load() {
  if (cache) return cache;
  const empty = { iconDefinitions: {}, fileNames: {}, fileExtensions: {}, folderNames: {} };
  try {
    const file = themeFile();
    cache = { th: { ...empty, ...JSON.parse(fs.readFileSync(file, 'utf8')) }, dir: path.dirname(file) };
  } catch {
    cache = { th: empty, dir: null };
  }
  return cache;
}

function reset() {
  cache = null;
}

function themeDir() {
  return load().dir;
}

function iconFile(rel, folder) {
  const { th, dir } = load();
  if (!dir) return null;
  let id;
  if (folder) id = th.folderNames[rel] || th.folderNames[path.basename(rel)] || th.folder;
  else {
    const base = path.basename(rel).toLowerCase();
    id = th.fileNames[base];
    if (!id) {
      const parts = base.split('.');
      for (let i = 1; i < parts.length && !id; i++) id = th.fileExtensions[parts.slice(i).join('.')];
    }
    id = id || th.file;
  }
  const def = th.iconDefinitions[id];
  return def && def.iconPath ? path.join(dir, def.iconPath) : null;
}

module.exports = { iconFile, themeDir, reset };
