const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const REPO = 'https://github.com/lNewSkyl/ide-kit';
const RAW = 'https://raw.githubusercontent.com/lNewSkyl/ide-kit/main';
const DISCLAIMER = 'Not affiliated with JetBrains s.r.o. or Anysphere, Inc. JetBrains and RubyMine are trademarks of JetBrains s.r.o.; Cursor is a trademark of Anysphere, Inc.';

const KEYS = JSON.parse(fs.readFileSync(path.join(root, 'docs/keybindings.json'), 'utf8'));

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9 -]/g, '').replace(/ /g, '-');
const absolute = (md) => md
  .replace(/\]\(#/g, `](${REPO}#`)
  .replace(/(src|href)="(?!https?:)([^"#][^"]*)"/g, (m, attr, p) => `${attr}="${RAW}/${p}"`)
  .replace(/\]\((?!https?:|#)([^)]+)\)/g, (m, p) => `](${REPO}/blob/main/${p})`);

function sections(readme) {
  const out = {};
  const lines = readme.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = /^#{2,3} (.+)$/.exec(lines[i]);
    if (!m) continue;
    let j = i + 1;
    while (j < lines.length && !/^#{2,3} /.test(lines[j])) j++;
    out[slug(m[1])] = lines.slice(i + 1, j).join('\n').trim();
  }
  return out;
}

const THIRD = {
  'eamodio.gitlens': ['GitLens', 'blame, history and the git log that Git Blame opens'],
  'mhutchie.git-graph': ['Git Graph', 'the git log graph that Cmd+6 opens in the keymap'],
  'Shopify.ruby-lsp': ['Ruby LSP', 'Ruby language server: go to definition, diagnostics and test running'],
  'karunamurti.haml': ['Haml', 'Haml syntax highlighting'],
  'sianglim.slim': ['Slim', 'Slim syntax highlighting'],
};

const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');

function tables(pkg, body) {
  const c = pkg.contributes || {};
  const out = [];
  const hidden = new Set(((c.menus || {}).commandPalette || []).filter((m) => m.when === 'false').map((m) => m.command));
  const cmds = (c.commands || []).filter((x) => !hidden.has(x.command));
  if (cmds.length) {
    const keys = {};
    for (const k of c.keybindings || []) keys[k.command] = keys[k.command] || k.mac || k.key;
    out.push('## Commands', '', '| Command | ID |', '| --- | --- |');
    for (const x of cmds) out.push(`| ${cell((x.category ? x.category + ': ' : '') + x.title)} | \`${x.command}\` |`);
    out.push('');
  }
  const props = ((c.configuration || {}).properties) || {};
  if (Object.keys(props).length && !Object.keys(props).every((k) => body.includes(`\`${k}\``))) {
    out.push('## Settings', '', '| Setting | Default | Description |', '| --- | --- | --- |');
    for (const [k, v] of Object.entries(props)) out.push(`| \`${k}\` | \`${JSON.stringify(v.default)}\` | ${cell(v.description || v.markdownDescription || '')} |`);
    out.push('');
  }
  if ((c.colors || []).length) {
    out.push('## Theme colors', '', 'Override them under `workbench.colorCustomizations`.', '', '| Color | Description |', '| --- | --- |');
    for (const x of c.colors) out.push(`| \`${x.id}\` | ${cell(x.description)} |`);
    out.push('');
  }
  return out.join('\n');
}

/** The part of our keymap that is about this extension, ready to paste. Nothing binds these keys by itself. */
function shortcuts(pkg) {
  const own = new Set(((pkg.contributes || {}).commands || []).map((x) => x.command));
  const mine = KEYS.filter((k) => own.has(k.command)), keys = new Set(mine.map((k) => k.key));
  if (!mine.length) return '';
  const rows = KEYS.filter((k) => own.has(k.command) || (k.command.startsWith('-') && keys.has(k.key)));
  return ['## Shortcuts', '', 'The extension does not take keys from your editor. To get the JetBrains ones (macOS), run **Preferences: Open Keyboard Shortcuts (JSON)** and add:', '', '```json', rows.map((k) => `  ${JSON.stringify(k)}`).join(',\n').replace(/^/, '[\n') + '\n]', '```', ''].join('\n');
}

function packList(pkg, all) {
  const lines = ['## What it installs', ''];
  for (const id of pkg.extensionPack) {
    const name = id.split('.')[1];
    const own = id.startsWith('ide-kit.') && all[name];
    if (own) lines.push(`- [${own.displayName}](https://open-vsx.org/extension/ide-kit/${name}): ${own.description}`);
    else lines.push(THIRD[id] ? `- [${THIRD[id][0]}](https://open-vsx.org/extension/${id.replace('.', '/')}): ${THIRD[id][1]}` : `- \`${id}\``);
  }
  return lines.join('\n') + '\n';
}

function build() {
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const secs = sections(readme);
  const dirs = fs.readdirSync(path.join(root, 'packages')).filter((d) => fs.existsSync(path.join(root, 'packages', d, 'package.json')));
  const all = {};
  for (const d of dirs) all[d] = JSON.parse(fs.readFileSync(path.join(root, 'packages', d, 'package.json'), 'utf8'));
  const result = {};
  for (const d of dirs) {
    const pkg = all[d];
    const anchor = (pkg.homepage || '').split('#')[1] || '';
    const parts = [`# ${pkg.displayName}`, '', pkg.description, ''];
    if (pkg.extensionPack) {
      parts.push(packList(pkg, all));
      parts.push(`The extensions do not take keys from your editor. For the JetBrains shortcuts copy the [keymap](${REPO}#keymap).`, '');
      if (!pkg.extensionPack.includes('ide-kit.workbench-look')) parts.push(`The optional [Workbench Look](${REPO}#workbench-look) is not part of the pack: it modifies the installed files of the editor, so install it on its own if you want it.`, '');
    } else {
      const body = (secs[anchor] || '').split('\n').filter((l) => l.trim() !== `\`ide-kit.${d}\``).join('\n').trim();
      if (!body) throw new Error(`No README section for ${d} (#${anchor})`);
      parts.push('## Features', '', absolute(body), '');
      const t = tables(pkg, body);
      if (t) parts.push(t);
      parts.push(shortcuts(pkg));
    }
    parts.push(`Part of [IDE Kit](${REPO}#${anchor}), small extensions that bring JetBrains IDE habits to Cursor and VS Code. Full documentation, keymap and recommended settings are in the [main README](${REPO}#readme).`, '', DISCLAIMER, '');
    result[d] = parts.join('\n').replace(/\n{3,}/g, '\n\n');
  }
  return result;
}

const out = build();
const check = process.argv.includes('--check');
let stale = [];
for (const [d, text] of Object.entries(out)) {
  const file = path.join(root, 'packages', d, 'README.md');
  const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (current === text) continue;
  if (check) stale.push(d);
  else fs.writeFileSync(file, text);
}
if (check && stale.length) {
  console.error(`Package READMEs are out of date: ${stale.join(', ')}. Run node scripts/readmes.js`);
  process.exit(1);
}
