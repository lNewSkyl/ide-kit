const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

const MAC = { ctrl: '⌃', alt: '⌥', shift: '⇧', cmd: '⌘' };
const OTHER = { ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', cmd: process.platform === 'win32' ? 'Win' : 'Super' };
const NAMES = { up: '↑', down: '↓', left: '←', right: '→', enter: '⏎', escape: 'Esc', backspace: '⌫', delete: '⌦', tab: 'Tab', space: 'Space' };

/** Comments and commas before a closing bracket, which the editor allows in its own files. */
const plain = (text) => text.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, s) => s ?? '').replace(/("(?:\\.|[^"\\])*")|,(?=\s*[\]}])/g, (_, s) => s ?? '');

function pressed(key) {
  const parts = key.toLowerCase().replace(/\+\+$/, '+plus').split('+');
  const last = parts.pop(), signs = process.platform === 'darwin' ? MAC : OTHER;
  const held = Object.keys(signs).filter((k) => parts.includes(k) || (k === 'cmd' && (parts.includes('meta') || parts.includes('win'))));
  const name = last === 'plus' ? '+' : NAMES[last] ?? last.toUpperCase();
  return [...held.map((k) => signs[k]), name].join(process.platform === 'darwin' ? '' : '+');
}

/** The shortcuts people gave to our commands. No extension can ask the editor for them, so their own file is read. */
function shortcuts(context, commands) {
  let own;
  try {
    own = JSON.parse(plain(fs.readFileSync(path.join(context.globalStorageUri.fsPath, '../../keybindings.json'), 'utf8')));
  } catch {}
  if (!Array.isArray(own)) return {};
  const list = own.filter((b) => typeof b?.key === 'string' && typeof b.command === 'string' && b.command[0] !== '-');
  // The last one for a key wins.
  const wins = (b, i) => !list.slice(i + 1).some((x) => x.key === b.key && x.command !== b.command && (!x.when || x.when === b.when));
  return Object.fromEntries(commands.map((command) => {
    const found = list.filter((b, i) => b.command === command && wins(b, i)).at(-1);
    return [command, found && found.key.split(' ').map(pressed).join(' ')];
  }));
}

module.exports = { shortcuts, plain, pressed };
