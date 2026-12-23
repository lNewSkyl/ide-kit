// vscode.js <staged extension folder>   turns a staged extension into its copy for the VS Code Marketplace
const fs = require('fs');
const path = require('path');

// A name is unique in the whole Marketplace, not per publisher. Other publishers have most of these, and its search does not show every one,
// so all of ours get a prefix there except the few that were published without it.
const TAKEN = ['changes-shelf', 'find-in-files', 'git-blame', 'git-branches', 'rails-i18n', 'rails-icons', 'rails-navigation', 'search-files', 'slim-haml'];
const nameOf = (name) => (TAKEN.includes(name) ? `ide-kit-${name}` : name);
const idOf = (id) => id.replace(/^ide-kit\.(.+)$/, (_, name) => `ide-kit.${nameOf(name)}`);

const dir = process.argv[2];
const edit = (file, change) => {
  const full = path.join(dir, file);
  if (fs.existsSync(full)) fs.writeFileSync(full, change(fs.readFileSync(full, 'utf8')));
};
const words = (s) => s
  .replace(/^The optional \[Workbench Look\].*\n\n?/m, '')
  .replace(/\bworkflow in Cursor\b/g, 'workflow in VS Code')
  .replace(/\bhabits to Cursor\b/g, 'habits to VS Code')
  .replace(/\bbuilt into Cursor\b/g, 'built into VS Code');

edit('package.json', (text) => {
  const p = JSON.parse(words(text));
  p.name = nameOf(p.name);
  for (const key of ['extensionPack', 'extensionDependencies']) if (p[key]) p[key] = p[key].map(idOf);
  return JSON.stringify(p, null, 2) + '\n';
});
edit('README.md', (text) => words(text).replace(/https:\/\/open-vsx\.org\/extension\/([\w-]+)\/([\w.-]+)/g, (_, publisher, name) => `https://marketplace.visualstudio.com/items?itemName=${idOf(`${publisher}.${name}`)}`));
edit('peer.js', (text) => text.replace('`${PUBLISHER}.${name}`', `\`\${PUBLISHER}.\${${JSON.stringify(TAKEN)}.includes(name) ? \`ide-kit-\${name}\` : name}\``));
