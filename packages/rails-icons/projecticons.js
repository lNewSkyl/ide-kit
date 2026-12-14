const vscode = require('vscode');
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const STATE = 'ideKit.projectIcons';

const RULES = [
  [/(^|\/)spec\/.*_spec\.rb$/, 'testruby'],
  [/(^|\/)test\/.*_test\.rb$/, 'testruby'],
  [/(^|\/)(spec|test)\/(factories|support|fixtures)\/.*\.rb$/, 'testrubyfiles'],
  [/(^|\/)spec\/javascript\/.*\.[jt]sx?$/, 'testjsfiles'],
  [/(^|\/)db\/(\w+_)?migrate\/.*\.rb$/, 'railsdbfiles'],
  [/(^|\/)db\/seeds?\/.*\.rb$/, 'railsseedfiles'],
  [/(^|\/)db\/(\w+_)?schema\.rb$/, 'railsschema'],
  [/(^|\/)app\/[\w-]+\/concerns\/.*\.rb$/, 'railsconcernfiles'],
  [/(^|\/)app\/controllers\/.*_controller\.rb$/, 'railscontroller'],
  [/(^|\/)app\/controllers\/.*\.rb$/, 'railscontrollerfiles'],
  [/(^|\/)app\/helpers\/.*_helper\.rb$/, 'railshelper'],
  [/(^|\/)app\/mailers\/.*_mailer\.rb$/, 'railsmailer'],
  [/(^|\/)app\/mailers\/.*\.rb$/, 'railsmailerfiles'],
  [/(^|\/)app\/jobs\/.*_job\.rb$/, 'railsjob'],
  [/(^|\/)app\/channels\/.*_channel\.rb$/, 'railschannel'],
  [/(^|\/)app\/channels\/.*\.rb$/, 'railschannelfiles'],
  [/(^|\/)app\/.*_serializer\.rb$/, 'railsserializer'],
  [/(^|\/)app\/serializers\/.*\.rb$/, 'railsserializerfiles'],
  [/(^|\/)app\/.*_service\.rb$/, 'railsservice'],
  [/(^|\/)app\/services\/.*\.rb$/, 'railsservicefiles'],
  [/(^|\/)config\/locales\/(.*\/)?[a-z]{2}(-[A-Za-z]{2})?\.yml$/, 'i18nlang'],
  [/(^|\/)config\/locales\/.*\.yml$/, 'i18nlangfiles'],
  [/(^|\/)config\/(initializers|environments)\/.*\.rb$/, 'rails'],
  [/(^|\/)config\/[^/]+\.rb$/, 'rails'],
  [/(^|\/)config\/[^/]+\.ya?ml$/, 'preferencesfiles'],
  [/(^|\/)\.github\/workflows\/.*\.ya?ml$/, 'github'],
];

function iconFor(rel) {
  for (const [re, icon] of RULES) if (re.test(rel)) return icon;
  return null;
}

function listFiles(root) {
  return new Promise((resolve) => {
    cp.execFile('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, maxBuffer: 64 * 1024 * 1024 }, (err, out) => {
      if (err) return resolve(null);
      resolve(out.split('\n').filter(Boolean));
    });
  });
}

function build(files, base) {
  const groups = new Map();
  for (const rel of files) {
    const parts = rel.toLowerCase().split('/');
    const name = parts[parts.length - 1];
    if (base.fileNames[name]) continue;
    const icon = iconFor(rel);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push({ icon, parent: parts.length > 1 ? `${parts[parts.length - 2]}/${name}` : name });
  }
  const out = {};
  for (const [name, list] of groups) {
    if (!list.some((f) => f.icon)) continue;
    const icons = new Set(list.map((f) => f.icon));
    if (icons.size === 1) {
      out[name] = list[0].icon;
      continue;
    }
    const byParent = new Map();
    for (const f of list) {
      if (!byParent.has(f.parent)) byParent.set(f.parent, new Set());
      byParent.get(f.parent).add(f.icon);
    }
    for (const [key, set] of byParent) {
      const [icon] = set;
      if (set.size === 1 && icon) out[key] = icon;
    }
  }
  return out;
}

async function refresh(context) {
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  if (!folder) return;
  const root = folder.uri.fsPath;
  const files = await listFiles(root);
  if (!files) return;
  const dir = context.extensionPath;
  const base = JSON.parse(fs.readFileSync(path.join(dir, 'icon-theme.base.json'), 'utf8'));
  const projects = { ...(context.globalState.get(STATE) || {}) };
  projects[root] = build(files, base);
  for (const key of Object.keys(projects)) if (key !== root && !fs.existsSync(key)) delete projects[key];
  await context.globalState.update(STATE, projects);
  const names = {};
  for (const map of Object.values(projects)) Object.assign(names, map);
  base.fileNames = { ...names, ...base.fileNames };
  const target = path.join(dir, 'ide-kit-icon-theme.json');
  const text = JSON.stringify(base, null, 1);
  let current = '';
  try { current = fs.readFileSync(target, 'utf8'); } catch {}
  if (current === text) return;
  fs.writeFileSync(target, text);
  const active = vscode.workspace.getConfiguration('workbench').get('iconTheme');
  if (active !== 'ide-kit-icons') return;
  const pick = await vscode.window.showInformationMessage('IDE Kit file icons were updated for this project. Reload the window to see them.', 'Reload Window');
  if (pick) vscode.commands.executeCommand('workbench.action.reloadWindow');
}

async function offerTheme(context) {
  if (context.globalState.get('ideKit.icons.offered')) return;
  if (vscode.workspace.getConfiguration('workbench').get('iconTheme') === 'ide-kit-icons') return;
  await context.globalState.update('ideKit.icons.offered', true);
  const pick = await vscode.window.showInformationMessage('Use IDE Kit Rails File Icons as the file icon theme?', 'Use Rails Icons', 'Not Now');
  if (pick === 'Use Rails Icons') await vscode.workspace.getConfiguration('workbench').update('iconTheme', 'ide-kit-icons', vscode.ConfigurationTarget.Global);
}

function activate(context) {
  context.subscriptions.push(vscode.commands.registerCommand('ideKit.projectIcons.refresh', () => refresh(context)));
  setTimeout(() => refresh(context).catch(() => {}), 3000);
  offerTheme(context).catch(() => {});
}

module.exports = { activate, build, iconFor, RULES };
