// A debugger leaves the server it started running when the editor closes or crashes, often stopped at a breakpoint and still holding its port.
// A small process outside the editor waits for the editor to go away and stops the server then.
const vscode = require('vscode');
const { execFile, spawn } = require('child_process');

const SETTING = 'ideKit.debugConsole.stopServersOnExit';
// $1 the extension host, $2 the server, $3 how many quarters of a second it may take to end by itself. The time of birth tells a process from a later one with the same number.
const WATCH = `
born() { ps -o lstart= -p "$1" 2>/dev/null; }
me=$(born "$2"); [ -n "$me" ] || exit 0
while kill -0 "$1" 2>/dev/null; do kill -0 "$2" 2>/dev/null || exit 0; sleep 1; done
[ "$(born "$2")" = "$me" ] || exit 0
family=$(ps -axo pid=,ppid= | awk -v root="$2" '{ up[$1] = $2 } END { for (p in up) { q = p; for (i = 0; i < 64 && q > 1; i++) { if (q == root) { print p; break } q = up[q] } } }')
births=$(for p in $family; do echo "$p $(born "$p")"; done)
left() { echo "$births" | while read -r p b; do [ -n "$b" ] && [ "$(born "$p" | sed 's/^ *//;s/ *$//')" = "$b" ] && echo "$p"; done; }
kill -TERM "$2" 2>/dev/null
i=0; while [ "$i" -lt "\${3:-12}" ] && kill -0 "$2" 2>/dev/null; do sleep 0.25; i=$((i + 1)); done
rest=$(left); [ -n "$rest" ] || exit 0
kill -TERM $rest 2>/dev/null; sleep 1
rest=$(left); [ -n "$rest" ] && kill -KILL $rest 2>/dev/null
exit 0`;

// Server number -> its watcher (none while the setting is off) and the time it gets to end by itself.
const servers = new Map();
const enabled = () => vscode.workspace.getConfiguration().get(SETTING, true);
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

function watch(pid, patience) {
  const child = spawn('/bin/sh', ['-c', WATCH, 'ide-kit-stop-server', String(process.pid), String(pid), String(Math.round(patience / 250))], { detached: true, stdio: 'ignore', cwd: '/' });
  child.on('error', () => {});
  child.unref();
  return child;
}

function add(pid, patience = 3000) {
  for (const old of servers.keys()) if (!alive(old)) servers.delete(old);
  if (!servers.has(pid)) servers.set(pid, { patience, watcher: enabled() ? watch(pid, patience) : null });
}

const list = (args) => new Promise((done) => execFile('ps', args, { maxBuffer: 64 << 20 }, (error, out) => done(error ? '' : out)));

// Everything started from this window: by its extensions or in its terminals.
async function descendants() {
  const up = new Map((await list(['-axo', 'pid=,ppid='])).split('\n').map((line) => line.trim().split(/\s+/).map(Number)));
  const terminals = await Promise.all(vscode.window.terminals.map((t) => Promise.race([t.processId, new Promise((done) => setTimeout(done, 500))])));
  const roots = new Set([process.pid, ...terminals.filter(Boolean)]);
  const ours = new Set();
  for (const pid of up.keys()) {
    for (let p = up.get(pid), i = 0; p > 1 && i < 64; p = up.get(p), i++) if (roots.has(p)) { ours.add(pid); break; }
  }
  return { up, ours };
}

// Ruby's debugger does not tell the number of its process. It marks the environment instead.
async function rubies() {
  const { up, ours } = await descendants();
  if (!ours.size) return [];
  const marked = new Set((await list(['eww', '-o', 'pid=,command=', '-p', [...ours].join(',')])).split('\n').filter((line) => /\sRUBY_DEBUG_OPEN=/.test(line)).map((line) => parseInt(line, 10)));
  return [...marked].filter((pid) => !marked.has(up.get(pid)));
}

function activate(context) {
  if (process.platform === 'win32') return;
  const launched = (session) => session.configuration.request === 'launch';
  context.subscriptions.push(
    vscode.debug.onDidStartDebugSession(async (session) => {
      if (launched(session) && /^(rdbg|ruby)/i.test(session.type)) for (const pid of await rubies()) add(pid);
    }),
    vscode.debug.registerDebugAdapterTrackerFactory('*', {
      createDebugAdapterTracker: (session) => launched(session) ? {
        async onDidSendMessage(m) {
          const pid = m.type === 'event' && m.event === 'process' && m.body?.startMethod !== 'attach' && m.body?.systemProcessId;
          if (pid && (await descendants()).ours.has(pid)) add(pid);
        }
      } : undefined
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (!e.affectsConfiguration(SETTING)) return;
      const on = enabled();
      for (const [pid, server] of servers) {
        if (!alive(pid)) servers.delete(pid);
        else if (on && !server.watcher) server.watcher = watch(pid, server.patience);
        else if (!on && server.watcher) { server.watcher.kill(); server.watcher = null; }
      }
    })
  );
}

module.exports = { activate, add, WATCH };
