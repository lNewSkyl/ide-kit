// vscode.js <staged extension folder>   turns a staged extension into its copy for the VS Code Marketplace
const fs = require('fs');
const path = require('path');

// A name is unique in the whole Marketplace, not per publisher. Other publishers have most of these, and its search does not show every one,
// so all of ours get a prefix there except the few that were published without it.
const TAKEN = ['changes-shelf', 'find-in-files', 'git-blame', 'git-branches', 'rails-i18n', 'rails-icons', 'rails-navigation', 'search-files', 'slim-haml', 'workbench-look'];
const nameOf = (name) => (TAKEN.includes(name) ? `ide-kit-${name}` : name);
const idOf = (id) => id.replace(/^ide-kit\.(.+)$/, (_, name) => `ide-kit.${nameOf(name)}`);

const dir = process.argv[2];
const edit = (file, change) => {
  const full = path.join(dir, file);
  if (fs.existsSync(full)) fs.writeFileSync(full, change(fs.readFileSync(full, 'utf8')));
};
const words = (s) => s
  .replace(/\bhabits to Cursor and VS Code\b/g, 'habits to VS Code')
  .replace(/ In Cursor it is a view in Run and Debug instead[^.]*\./g, '')
  .replace(/JetBrains s\.r\.o\. or Anysphere, Inc\./g, 'JetBrains s.r.o. or Microsoft Corporation.')
  .replace(/Cursor is a trademark of Anysphere, Inc\./g, 'Visual Studio Code is a trademark of Microsoft Corporation.')
  .replace(/The license of your editor may not allow that: Cursor's, for one[^.]*\.3[^.]*\.txt[^.]*\.app\)\./, 'The license of the editor may not allow that, so read it first.')
  .replace(/\blnewskyl\.claude-usage\)/g, 'lnewskyl.claude-usage-limits)');

edit('package.json', (text) => {
  const p = JSON.parse(words(text));
  // The Marketplace refuses this one as "suspicious content" and names no reason. Others got past that by dropping all keywords.
  if (p.name === 'find-in-files') delete p.keywords;
  p.name = nameOf(p.name);
  for (const key of ['extensionPack', 'extensionDependencies']) if (p[key]) p[key] = p[key].map(idOf);
  return JSON.stringify(p, null, 2) + '\n';
});
edit('README.md', (text) => words(text).replace(/`(ide-kit\.[\w-]+)`/g, (_, id) => `\`${idOf(id)}\``).replace(/https:\/\/open-vsx\.org\/extension\/([\w-]+)\/([\w.-]+)/g, (_, publisher, name) => `https://marketplace.visualstudio.com/items?itemName=${idOf(`${publisher}.${name}`)}`));
// Notes of old versions name the editor they were found in.
edit('CHANGELOG.md', (text) => words(text).replace(/(^- |[.:] )Cursor\b/gm, '$1The editor').replace(/\bCursor\b/g, 'the editor'));
edit('peer.js', (text) => text.replace('`${PUBLISHER}.${name}`', `\`\${PUBLISHER}.\${${JSON.stringify(TAKEN)}.includes(name) ? \`ide-kit-\${name}\` : name}\``));
