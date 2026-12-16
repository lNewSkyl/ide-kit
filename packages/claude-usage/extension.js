const vscode = require('vscode');
const cp = require('child_process');
const os = require('os');
const path = require('path');

const STAR = '✳';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function parseReset(text, now) {
  if (!text) return null;
  const m = /(?:([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?\s+(?:at\s+)?)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i.exec(text);
  if (!m) return null;
  let h = Number(m[4]);
  const min = Number(m[5] || 0);
  if (m[6]) {
    if (m[6].toLowerCase() === 'pm' && h < 12) h += 12;
    if (m[6].toLowerCase() === 'am' && h === 12) h = 0;
  }
  const d = new Date(now);
  d.setSeconds(0, 0);
  d.setHours(h, min);
  if (m[1]) {
    const mon = MONTHS.indexOf(m[1].toLowerCase());
    if (mon < 0) return null;
    d.setMonth(mon, Number(m[2]));
    if (m[3]) d.setFullYear(Number(m[3]));
    else if (d.getTime() < now - 86400000) d.setFullYear(d.getFullYear() + 1);
  } else if (d.getTime() < now - 60000) {
    d.setDate(d.getDate() + 1);
  }
  return d.getTime();
}

function parseUsage(text, now) {
  const pick = (re) => {
    const m = re.exec(text);
    if (!m) return null;
    return { pct: Math.max(0, Math.min(100, Number(m[1]))), reset: parseReset(m[2], now) };
  };
  return {
    five: pick(/Current session:\s*([\d.]+)%\s*used(?:\s*[·•-]\s*resets\s+([^\n(]+))?/i),
    week: pick(/Current week \(all models\):\s*([\d.]+)%\s*used(?:\s*[·•-]\s*resets\s+([^\n(]+))?/i),
  };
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

const clock = (t) => new Date(t).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });

function searchPath() {
  const home = os.homedir();
  const extra = [
    path.join(home, '.local', 'bin'),
    path.join(home, '.claude', 'local'),
    path.join(home, '.npm-global', 'bin'),
    path.join(home, '.bun', 'bin'),
    path.join(home, '.volta', 'bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
  ];
  return [process.env.PATH || '', ...extra].join(path.delimiter);
}

function runUsage(claudePath) {
  return new Promise((resolve, reject) => {
    const args = ['-p', '/usage', '--output-format', 'json', '--no-session-persistence', '--strict-mcp-config'];
    cp.execFile(claudePath || 'claude', args, {
      cwd: os.homedir(),
      env: { ...process.env, PATH: searchPath() },
      timeout: 60000,
      maxBuffer: 4 * 1024 * 1024,
      shell: process.platform === 'win32',
      windowsHide: true,
    }, (err, stdout, stderr) => {
      if (err && err.code === 'ENOENT') return reject(Object.assign(new Error('Claude Code CLI not found'), { notFound: true }));
      const out = String(stdout || '');
      const i = out.indexOf('{');
      if (i >= 0) {
        try {
          const data = JSON.parse(out.slice(i, out.lastIndexOf('}') + 1));
          if (typeof data.result === 'string') return resolve(data.result);
        } catch (e) {}
      }
      reject(new Error((String(stderr || '').trim() || out.trim() || (err && err.message) || 'No output').split('\n')[0]));
    });
  });
}

function activate(context) {
  const cfg = () => vscode.workspace.getConfiguration('ideKit.claudeUsage');
  const align = cfg().get('alignment') === 'left' ? vscode.StatusBarAlignment.Left : vscode.StatusBarAlignment.Right;
  const item = vscode.window.createStatusBarItem('ideKit.claudeUsage', align, 1000);
  item.name = 'Claude Usage';
  item.command = 'ideKit.claudeUsage.refresh';

  let state = { five: null, week: null, updated: 0, error: null, notFound: false };
  let running = false;

  const render = () => {
    const now = Date.now();
    const live = (w) => (w && w.reset && w.reset <= now ? { pct: 0, reset: null, expired: true } : w);
    const five = live(state.five);
    const week = live(state.week);
    const md = new vscode.MarkdownString(undefined, true);
    md.isTrusted = { enabledCommands: ['ideKit.claudeUsage.refresh', 'ideKit.claudeUsage.openUsage', 'workbench.action.openSettings'] };
    if (!five && !week) {
      item.text = running ? `${STAR} $(sync~spin)` : `${STAR} —`;
      if (state.notFound) md.appendMarkdown('Claude Code CLI (`claude`) was not found. Install Claude Code or set its path in [settings](command:workbench.action.openSettings?%22ideKit.claudeUsage.claudePath%22).');
      else if (state.error) md.appendMarkdown('Could not read Claude usage: ' + state.error.replace(/[[\]`*_]/g, ''));
      else md.appendMarkdown('Reading Claude usage…');
      md.appendMarkdown('\n\n[Refresh](command:ideKit.claudeUsage.refresh)');
      item.tooltip = md;
      item.accessibilityInformation = { label: 'Claude usage: no data' };
      item.show();
      return;
    }
    const main = five || week;
    const display = cfg().get('display');
    if (display === 'iconOnly') item.text = STAR;
    else if (display === 'cakeDiagram') item.text = '$(pie-chart)';
    else item.text = `${STAR} ${Math.round(main.pct)}%${main.reset ? ' • ' + left(main.reset - now) : ''}`;
    const BAR_W = 220;
    const bar = (w) => {
      if (!w) return '';
      const color = w.pct >= 90 ? '#cc342d' : w.pct >= 75 ? '#c9822b' : '#3574f0';
      const fill = w.pct > 0 ? Math.max(4, Math.round((w.pct / 100) * BAR_W)) : 0;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${BAR_W}" height="4" viewBox="0 0 ${BAR_W} 4">${fill ? `<rect width="${fill}" height="4" rx="2" fill="${color}"/>` : ''}</svg>`;
      return `<img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" width="${BAR_W}" height="4" alt="${Math.round(w.pct)}%">`;
    };
    const line = (w) => (!w ? 'no data' : `${Math.round(w.pct)}% used` + (w.reset ? ` - Resets in ${left(w.reset - now)}` : w.expired ? ' - reset since the last update' : ''));
    const ago = now - state.updated < 60000 ? 'just now' : `${left(now - state.updated)} ago`;
    md.supportHtml = true;
    md.appendMarkdown(`${STAR} <span style="color:#589df6;">**Claude**</span>\n\n`);
    md.appendMarkdown(`**5-hour**<br>${line(five)}<br>${bar(five)}\n\n`);
    md.appendMarkdown(`**Weekly**<br>${line(week)}<br>${bar(week)}\n\n`);
    md.appendMarkdown('---\n\n');
    md.appendMarkdown(`Updated: ${ago}${state.error ? ' (last refresh failed)' : ''} · [Refresh](command:ideKit.claudeUsage.refresh) · [Usage page](command:ideKit.claudeUsage.openUsage)`);
    item.tooltip = md;
    item.accessibilityInformation = { label: `Claude usage: 5h ${five ? Math.round(five.pct) : -1}%, 7d ${week ? Math.round(week.pct) : -1}%, display ${display || 'percentageBar'}` };
    item.show();
  };

  const refresh = async () => {
    if (running) return;
    running = true;
    render();
    try {
      const text = await runUsage(cfg().get('claudePath'));
      const now = Date.now();
      const u = parseUsage(text, now);
      if (!u.five && !u.week) throw new Error(text.split('\n').find((l) => l.trim()) || 'No usage limits in the output');
      state = { five: u.five, week: u.week, updated: now, error: null, notFound: false };
    } catch (e) {
      state = { ...state, error: e.message, notFound: !!e.notFound };
    } finally {
      running = false;
      render();
    }
  };

  let timer = null;
  const schedule = () => {
    if (timer) clearInterval(timer);
    const minutes = Math.max(1, Number(cfg().get('refreshMinutes')) || 5);
    timer = setInterval(() => {
      if (vscode.window.state.focused) refresh();
      else render();
    }, minutes * 60000);
  };
  const tick = setInterval(render, 30000);

  context.subscriptions.push(
    item,
    { dispose: () => { clearInterval(timer); clearInterval(tick); } },
    vscode.commands.registerCommand('ideKit.claudeUsage.refresh', refresh),
    vscode.commands.registerCommand('ideKit.claudeUsage.chooseDisplay', async () => {
      const current = cfg().get('display') || 'percentageBar';
      const items = [
        { label: 'Percentage bar', value: 'percentageBar', description: '✳ 42% • 2h 9m with two bars' },
        { label: 'Icon only', value: 'iconOnly', description: '✳, numbers in the tooltip' },
        { label: 'Cake diagram', value: 'cakeDiagram', description: 'a pie of the 5-hour limit' },
      ].map((i) => ({ ...i, picked: i.value === current, label: (i.value === current ? '$(check) ' : '') + i.label }));
      const pick = await vscode.window.showQuickPick(items, { title: 'Claude Usage: Indicator Display' });
      if (pick) await cfg().update('display', pick.value, vscode.ConfigurationTarget.Global);
    }),
    vscode.commands.registerCommand('ideKit.claudeUsage.openUsage', () => {
      vscode.env.openExternal(vscode.Uri.parse(cfg().get('usagePage')));
    }),
    vscode.window.onDidChangeWindowState((s) => {
      const minutes = Math.max(1, Number(cfg().get('refreshMinutes')) || 5);
      if (s.focused && Date.now() - state.updated > minutes * 60000) refresh();
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('ideKit.claudeUsage.refreshMinutes')) schedule();
      if (e.affectsConfiguration('ideKit.claudeUsage.claudePath')) refresh();
      if (e.affectsConfiguration('ideKit.claudeUsage.display')) render();
    }),
  );
  schedule();
  refresh();
}

module.exports = { activate, deactivate() {}, parseUsage, parseReset };
