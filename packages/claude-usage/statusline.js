const fs = require('fs');
const os = require('os');
const path = require('path');

const DIR = path.join(os.homedir(), '.claude', 'ide-kit');
const SCRIPT = path.join(DIR, 'statusline.sh');
const DATA = path.join(DIR, 'usage.json');
const SETTINGS = path.join(os.homedir(), '.claude', 'settings.json');
const MARK = '# ide-kit claude-usage';

const quote = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

function script(prev) {
  const lines = [
    '#!/bin/sh',
    MARK,
    `d=${quote(DIR)}`,
    'mkdir -p "$d"',
    'input=$(cat)',
    't="$d/usage.json.$$"',
    'printf \'%s\' "$input" > "$t" && mv -f "$t" "$d/usage.json"',
  ];
  if (prev) lines.push(`printf '%s' "$input" | sh -c ${quote(prev)}`);
  return lines.join('\n') + '\n';
}

function readSettings() {
  if (!fs.existsSync(SETTINGS)) return {};
  return JSON.parse(fs.readFileSync(SETTINGS, 'utf8'));
}

function previousCommand() {
  if (!fs.existsSync(SCRIPT)) return null;
  const m = /^printf '%s' "\$input" \| sh -c '([\s\S]*)'$/m.exec(fs.readFileSync(SCRIPT, 'utf8'));
  return m ? m[1].replace(/'\\''/g, "'") : null;
}

function connected() {
  try {
    const s = readSettings().statusLine;
    return !!(s && s.command === SCRIPT);
  } catch (e) {
    return false;
  }
}

function connect() {
  const settings = readSettings();
  const current = settings.statusLine;
  let prev = null;
  if (current && current.command && current.command !== SCRIPT) prev = current.command;
  else if (current && current.command === SCRIPT) prev = previousCommand();
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(SCRIPT, script(prev), { mode: 0o755 });
  fs.chmodSync(SCRIPT, 0o755);
  if (fs.existsSync(SETTINGS)) fs.copyFileSync(SETTINGS, path.join(DIR, 'settings.backup.json'));
  settings.statusLine = { ...(current || {}), type: 'command', command: SCRIPT };
  fs.mkdirSync(path.dirname(SETTINGS), { recursive: true });
  fs.writeFileSync(SETTINGS, JSON.stringify(settings, null, 2) + '\n');
  return { prev };
}

function disconnect() {
  if (!fs.existsSync(SETTINGS)) return false;
  const settings = readSettings();
  const current = settings.statusLine;
  if (!current || current.command !== SCRIPT) return false;
  const prev = previousCommand();
  if (prev) settings.statusLine = { ...current, command: prev };
  else delete settings.statusLine;
  fs.writeFileSync(SETTINGS, JSON.stringify(settings, null, 2) + '\n');
  for (const f of [SCRIPT, DATA]) { try { fs.unlinkSync(f); } catch (e) {} }
  return true;
}

module.exports = { DIR, DATA, SCRIPT, SETTINGS, connected, connect, disconnect, script };
