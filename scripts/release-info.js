const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const [what] = process.argv.slice(2);
const fail = (msg) => { console.error(msg); process.exit(1); };
if (!what) fail('Usage: release-info.js <package>-v<version> | <package>');

const m = /^(.+)-v(\d+\.\d+\.\d+)$/.exec(what);
const name = m ? m[1] : what;
const pkgFile = path.join(root, 'packages', name, 'package.json');
if (!fs.existsSync(pkgFile)) fail(`No package "${name}" in packages/`);
const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
if (m && m[2] !== pkg.version) fail(`Tag ${what} does not match ${name} ${pkg.version} in package.json`);

const version = pkg.version;
const tag = `${name}-v${version}`;
const changelog = path.join(root, 'packages', name, 'CHANGELOG.md');
const lines = fs.existsSync(changelog) ? fs.readFileSync(changelog, 'utf8').split('\n') : [];
const start = lines.findIndex((l) => l.startsWith(`## ${version} `) || l === `## ${version}`);
if (start < 0) fail(`CHANGELOG.md of ${name} has no entry for ${version}`);
const end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
const notes = lines.slice(start + 1, end < 0 ? undefined : end).join('\n').trim();

const out = { name, version, tag, title: `${pkg.displayName} ${version}`, vsix: `dist/${pkg.publisher}.${name}-${version}.vsix`, notes };
if (process.env.GITHUB_OUTPUT) {
  const delim = `EOF_${Date.now()}`;
  fs.appendFileSync(process.env.GITHUB_OUTPUT, ['name', 'version', 'tag', 'title', 'vsix'].map((k) => `${k}=${out[k]}`).join('\n') + `\nnotes<<${delim}\n${notes}\n${delim}\n`);
}
console.log(JSON.stringify(out, null, 2));
