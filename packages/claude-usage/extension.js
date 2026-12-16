const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const line = require('./statusline');

const STAR = '✳';

function resetTime(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'number') return v < 1e12 ? v * 1000 : v;
  const n = Number(v);
  if (!Number.isNaN(n)) return n < 1e12 ? n * 1000 : n;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : t;
}

function left(ms) {
  if (ms <= 0) return '0m';
  const m = Math.ceil(ms / 60000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mm = m % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${mm}m`;
  return `${mm}m`;
}

function windowOf(limit, now) {
  if (!limit || typeof limit.used_percentage !== 'number') return null;
  const reset = resetTime(limit.resets_at);
  if (reset && reset <= now) return { pct: 0, reset: null, expired: true };
  return { pct: Math.max(0, Math.min(100, limit.used_percentage)), reset };
}

function read() {
  try {
    const stat = fs.statSync(line.DATA);
    const data = JSON.parse(fs.readFileSync(line.DATA, 'utf8'));
    return { limits: data.rate_limits || null, updated: stat.mtimeMs };
  } catch (e) {
    return null;
  }
}

const clock = (t) => new Date(t).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });

function activate(context) {
  const align = vscode.workspace.getConfiguration('ideKit.claudeUsage').get('alignment') === 'left' ? vscode.StatusBarAlignment.Left : vscode.StatusBarAlignment.Right;
  const item = vscode.window.createStatusBarItem('ideKit.claudeUsage', align, 1000);
  item.name = 'Claude Usage';

  const render = () => {
    const now = Date.now();
    if (!line.connected()) {
      item.text = `${STAR} Connect`;
      item.tooltip = 'Claude Usage is not connected to Claude Code yet. Click to connect.';
      item.command = 'ideKit.claudeUsage.setup';
      item.accessibilityInformation = { label: 'Claude usage: not connected' };
      item.show();
      return;
    }
    item.command = 'ideKit.claudeUsage.openUsage';
    const data = read();
    const five = data && data.limits && windowOf(data.limits.five_hour, now);
    const week = data && data.limits && windowOf(data.limits.seven_day, now);
    if (!five && !week) {
      item.text = `${STAR} —`;
      item.tooltip = 'Waiting for Claude Code. The numbers appear after Claude Code shows its status line once (start a Claude Code session).';
      item.accessibilityInformation = { label: 'Claude usage: waiting for Claude Code' };
      item.show();
      return;
    }
    const main = five || week;
    item.text = `${STAR} ${Math.round(main.pct)}%${main.reset ? ' • ' + left(main.reset - now) : ''}`;
    const md = new vscode.MarkdownString();
    const row = (title, w) => {
      if (!w) return `**${title}:** no data\n\n`;
      return `**${title}:** ${Math.round(w.pct)}% used` + (w.reset ? `, resets ${clock(w.reset)} (in ${left(w.reset - now)})` : w.expired ? ', reset since the last update' : '') + '\n\n';
    };
    md.appendMarkdown(row('5-hour limit', five));
    md.appendMarkdown(row('Weekly limit', week));
    md.appendMarkdown(`Updated ${left(now - data.updated)} ago from Claude Code. Click to open the usage page.`);
    item.tooltip = md;
    item.accessibilityInformation = { label: `Claude usage: 5h ${five ? Math.round(five.pct) : -1}%, 7d ${week ? Math.round(week.pct) : -1}%` };
    item.show();
  };

  let watcher = null;
  const watch = () => {
    if (watcher) return;
    try {
      fs.mkdirSync(line.DIR, { recursive: true });
      watcher = fs.watch(line.DIR, () => render());
    } catch (e) {
      watcher = null;
    }
  };

  context.subscriptions.push(
    item,
    { dispose: () => watcher && watcher.close() },
    vscode.commands.registerCommand('ideKit.claudeUsage.setup', async () => {
      let detail = `It sets "statusLine" in ${line.SETTINGS} to a small script that saves what Claude Code reports (usage limits and reset times) to ${line.DATA}. No login, no tokens. A copy of your settings is kept next to the script.`;
      let had = null;
      try { had = line.connected() ? null : (JSON.parse(fs.readFileSync(line.SETTINGS, 'utf8')).statusLine || null); } catch (e) {}
      if (had && had.command) detail += `\n\nYour current status line command keeps working: the script passes the input on to it.`;
      const ok = await vscode.window.showInformationMessage('Connect Claude Usage to Claude Code?', { modal: true, detail }, 'Connect');
      if (ok !== 'Connect') return;
      try {
        line.connect();
        watch();
        render();
        vscode.window.showInformationMessage('Claude Usage is connected. The numbers show up after the next Claude Code session draws its status line.');
      } catch (e) {
        vscode.window.showErrorMessage('Could not connect Claude Usage: ' + e.message);
      }
    }),
    vscode.commands.registerCommand('ideKit.claudeUsage.disconnect', () => {
      try {
        const done = line.disconnect();
        render();
        vscode.window.showInformationMessage(done ? 'Claude Usage is disconnected from Claude Code.' : 'Claude Usage was not connected.');
      } catch (e) {
        vscode.window.showErrorMessage('Could not disconnect Claude Usage: ' + e.message);
      }
    }),
    vscode.commands.registerCommand('ideKit.claudeUsage.openUsage', () => {
      vscode.env.openExternal(vscode.Uri.parse(vscode.workspace.getConfiguration('ideKit.claudeUsage').get('usagePage')));
    }),
  );
  watch();
  const timer = setInterval(render, 30000);
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
  render();
}

module.exports = { activate, deactivate() {} };
