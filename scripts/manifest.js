const fs = require('fs');
const path = require('path');

const [pkgFile, out] = process.argv.slice(2);
const p = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const props = [['Microsoft.VisualStudio.Code.Engine', p.engines.vscode]];
props.push(['Microsoft.VisualStudio.Code.ExtensionDependencies', (p.extensionDependencies || []).join(',')]);
props.push(['Microsoft.VisualStudio.Code.ExtensionPack', (p.extensionPack || []).join(',')]);
props.push(['Microsoft.VisualStudio.Code.ExtensionKind', (p.extensionKind || ['workspace']).toString()]);
for (const x of ['LocalizedLanguages', 'EnabledApiProposals']) props.push([`Microsoft.VisualStudio.Code.${x}`, '']);
if (p.main) props.push(['Microsoft.VisualStudio.Code.ExecutesCode', 'true']);
if (p.repository) props.push(['Microsoft.VisualStudio.Services.Links.Source', p.repository.url], ['Microsoft.VisualStudio.Services.Links.Getstarted', p.repository.url]);
if (p.repository && /github\.com/.test(p.repository.url)) props.push(['Microsoft.VisualStudio.Services.Links.GitHub', p.repository.url]);
if (p.homepage) props.push(['Microsoft.VisualStudio.Services.Links.Learn', p.homepage]);
if (p.bugs && p.bugs.url) props.push(['Microsoft.VisualStudio.Services.Links.Support', p.bugs.url]);
// The store of VS Code answers with an internal error when what its own packager always writes is missing.
props.push(['Microsoft.VisualStudio.Services.GitHubFlavoredMarkdown', 'true'], ['Microsoft.VisualStudio.Services.Content.Pricing', 'Free']);
const dir = path.dirname(pkgFile);
const assets = [['Microsoft.VisualStudio.Code.Manifest', 'extension/package.json']];
if (fs.existsSync(path.join(dir, 'README.md'))) assets.push(['Microsoft.VisualStudio.Services.Content.Details', 'extension/README.md']);
if (fs.existsSync(path.join(dir, 'CHANGELOG.md'))) assets.push(['Microsoft.VisualStudio.Services.Content.Changelog', 'extension/CHANGELOG.md']);
if (p.icon) assets.push(['Microsoft.VisualStudio.Services.Icons.Default', 'extension/' + p.icon]);
if (fs.existsSync(path.join(dir, 'LICENSE.txt'))) assets.push(['Microsoft.VisualStudio.Services.Content.License', 'extension/LICENSE.txt']);
const xml = `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
  <Metadata>
    <Identity Language="en-US" Id="${esc(p.name)}" Version="${esc(p.version)}" Publisher="${esc(p.publisher)}"/>
    <DisplayName>${esc(p.displayName)}</DisplayName>
    <Description xml:space="preserve">${esc(p.description)}</Description>
    <Tags>${esc((p.keywords || []).join(','))}</Tags>
    <Categories>${esc((p.categories || []).join(','))}</Categories>
    <GalleryFlags>Public</GalleryFlags>
    <Properties>
${props.map(([k, v]) => `      <Property Id="${k}" Value="${esc(v)}"/>`).join('\n')}
    </Properties>
    <License>extension/LICENSE.txt</License>
    <Icon>extension/${esc(p.icon)}</Icon>
  </Metadata>
  <Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation>
  <Dependencies/>
  <Assets>
${assets.map(([t, f]) => `    <Asset Type="${t}" Path="${f}" Addressable="true"/>`).join('\n')}
  </Assets>
</PackageManifest>
`;
fs.writeFileSync(path.join(out, 'extension.vsixmanifest'), xml);
fs.writeFileSync(path.join(out, '[Content_Types].xml'), '<?xml version="1.0" encoding="utf-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension=".json" ContentType="application/json"/><Default Extension=".js" ContentType="application/javascript"/><Default Extension=".md" ContentType="text/markdown"/><Default Extension=".svg" ContentType="image/svg+xml"/><Default Extension=".rb" ContentType="text/plain"/><Default Extension=".vsixmanifest" ContentType="text/xml"/><Default Extension=".wasm" ContentType="application/wasm"/><Default Extension=".css" ContentType="text/css"/><Default Extension=".png" ContentType="image/png"/><Default Extension=".txt" ContentType="text/plain"/></Types>\n');
