// Debugging of a whole Procfile: one session starts overmind or foreman, prints everything into the Debug Console and
// stops everything. Each Ruby process in it gets a session of its own underneath, so breakpoints work in all of them.
const vscode = require('vscode');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { StringDecoder } = require('string_decoder');
const servers = require('./servers');

const TYPE = 'procfile', PROCESS = 'ide-kit-ruby';
const PATIENCE = 10000;
// Overmind names the terminal window, and the Debug Console would show that as text.
const TITLE = /\x1b\]\d+;[^\x07\x1b]*(?:\x07|\x1b\\)/g;
// The Debug Console reads 38;5;n only when it stands alone. Otherwise the number of the color becomes italics or an underline.
const COLOR = /\x1b\[((?:\d+;)+)(38;5;\d+)m/g;
const PATH = /(^|[\s"'`(\[=]|\x1b\[[\d;]*m)(\/?(?:[\w.@+-]+\/)+[\w.@+-]+\.\w+)(?::(\d+))?/g;
const RESUMES = new Set(['continue', 'next', 'stepIn', 'stepOut', 'stepBack', 'reverseContinue', 'disconnect']);
const nap = (ms) => new Promise((done) => setTimeout(done, ms));

// $1 a pipe in our folder, $2 the shell, $3 the command. When the editor crashes, nobody reads the output any more. Overmind
// dies of that at its next line and leaves its processes running, so something in between reads on until the end.
const RUN = 'mkfifo "$1" && { { cat; exec cat >/dev/null; } <"$1" 2>/dev/null & exec "$2" -lic "$3" >"$1" 2>&1; }';

/** The debugger of one Ruby process, as it answers on its socket, without the stop inside itself where it waited for us. */
class RubyProcess {
  constructor(socket, onContinue) {
    this.onContinue = onContinue;
    this.sent = new vscode.EventEmitter();
    this.onDidSendMessage = this.sent.event;
    this.data = Buffer.alloc(0);
    this.socket = net.connect(socket);
    this.socket.on('data', (chunk) => this.read(chunk));
    this.socket.on('error', () => {});
    this.socket.on('close', () => { if (!this.over) this.sent.fire({ seq: 0, type: 'event', event: 'terminated' }); });
  }

  read(chunk) {
    this.data = Buffer.concat([this.data, chunk]);
    for (;;) {
      const end = this.data.indexOf('\r\n\r\n');
      if (end < 0) return;
      // A process that stopped before we came may put a few lines of text in front of the first message.
      const size = Number(/Content-Length: (\d+)$/.exec(this.data.toString('latin1', 0, end))?.[1] ?? 0);
      if (this.data.length < end + 4 + size) return;
      const text = this.data.toString('utf8', end + 4, end + 4 + size);
      this.data = this.data.subarray(end + 4 + size);
      if (!size) continue;
      const message = JSON.parse(text);
      if (message.event === 'stopped' && /\/lib\/debug\/session\.rb:/.test(message.body?.text)) continue;
      if (message.event === 'stopped') {
        // The text is the full path of the breakpoint, and it pushes the name of the process out of the Call Stack.
        if (message.body.reason === 'breakpoint') delete message.body.text, delete message.body.description;
        this.halt = message;
      }
      if (message.event === 'terminated') this.over = true;
      this.sent.fire(message);
    }
  }

  handleMessage(message) {
    if (RESUMES.has(message.command)) this.halt = undefined;
    if (message.command === 'continue') this.onContinue();
    const text = JSON.stringify(message);
    if (!this.socket.destroyed) this.socket.write(`Content-Length: ${Buffer.byteLength(text)}\r\n\r\n${text}`);
  }

  dispose() {
    this.over = true;
    this.socket.destroy();
    this.sent.dispose();
  }
}

/** The Debug Console opens a path only when it begins with / or ./ and has no plus sign, and Rails prints app/models/user.rb:12. */
class Links {
  constructor(root) {
    this.root = root;
    this.known = new Map();
  }

  file(name) {
    if (!this.root) return null;
    if (!this.known.has(name)) {
      if (this.known.size > 5000) this.known.clear();
      const found = (path.isAbsolute(name) ? [name] : [name, `app/views/${name}`]).find((one) => { try { return fs.statSync(path.join(path.isAbsolute(one) ? '/' : this.root, one)).isFile(); } catch { return false; } });
      this.known.set(name, found ?? null);
    }
    return this.known.get(name);
  }

  /** The text in pieces for the console: a line whose path it cannot open gets a link of its own at the right. */
  parts(text) {
    const parts = [];
    let plain = '';
    for (const line of text.split(/(?<=\n)/)) {
      let source;
      const shown = line.length > 2000 ? line : line.replace(PATH, (all, before, name, number) => {
        const file = !/^\.\.?\//.test(name) && this.file(name);
        if (!file) return all;
        if (/[^\w./-]/.test(file)) {
          source ??= { source: { name: path.basename(file), path: path.resolve(this.root, file) }, line: Number(number ?? 1), column: 1 };
          return all;
        }
        return path.isAbsolute(file) ? all : `${before}./${file}${number ? `:${number}` : ''}`;
      });
      if (!source) { plain += shown; continue; }
      if (plain) parts.push({ output: plain });
      parts.push({ output: shown, ...source });
      plain = '';
    }
    if (plain) parts.push({ output: plain });
    return parts;
  }
}

/** Folders of editors that crashed. */
function tidy() {
  for (const name of fs.readdirSync(os.tmpdir())) {
    const pid = /^ide-kit-(\d+)-\w{6}$/.exec(name)?.[1];
    if (!pid) continue;
    try { process.kill(Number(pid), 0); } catch (error) { if (error.code === 'ESRCH') fs.rmSync(path.join(os.tmpdir(), name), { recursive: true, force: true }); }
  }
}

/** Overmind that was killed leaves its socket, and the next one refuses to start because of it. */
function forget(socket) {
  return new Promise((done) => {
    const probe = net.connect(socket);
    probe.once('connect', () => { probe.destroy(); done(); });
    probe.once('error', (error) => (error.code === 'ECONNREFUSED' ? fs.rm(socket, { force: true }, () => done()) : done()));
  });
}

class Procfile {
  constructor(session) {
    this.session = session;
    this.sent = new vscode.EventEmitter();
    this.onDidSendMessage = this.sent.event;
    this.children = new Map();
    this.seq = 0;
  }

  send(message) { this.sent.fire({ seq: ++this.seq, ...message }); }
  event(event, body) { this.send({ type: 'event', event, body }); }
  print(output, category = 'stdout') { if (output) this.event('output', { category, output }); }

  async handleMessage(request) {
    const answer = (body, error) => this.send({ type: 'response', request_seq: request.seq, command: request.command, success: !error, message: error, body });
    switch (request.command) {
      case 'initialize': return answer({ supportsConfigurationDoneRequest: true, supportsTerminateRequest: true });
      case 'launch': answer(); this.event('initialized'); return this.start(request.arguments);
      case 'setBreakpoints': return answer({ breakpoints: (request.arguments.breakpoints ?? []).map(() => ({ verified: true })) });
      case 'threads': return answer({ threads: [] });
      case 'evaluate': return answer(undefined, 'Stop at a breakpoint to evaluate code');
      case 'terminate': answer(); return this.stop();
      case 'disconnect': await this.stop(true); return answer();
      default: return answer({});
    }
  }

  async start({ command, cwd, env, debug, noDebug }) {
    const all = { ...process.env, ...env };
    if (/\bovermind\b/.test(command) && cwd) await forget(path.join(cwd, '.overmind.sock'));
    if (this.stopping) return this.finish(0);
    tidy();
    this.dir = fs.mkdtempSync(path.join(os.tmpdir(), `ide-kit-${process.pid}-`));
    if (!noDebug) {
      // RUBYOPT is split at spaces, and the folder of the extension may have them.
      for (const file of ['procfile.rb', 'evaluate.rb']) fs.copyFileSync(path.join(__dirname, 'ruby', file), path.join(this.dir, file));
      Object.assign(all, {
        IDE_KIT_DEBUG_DIR: this.dir,
        IDE_KIT_DEBUG_NAMES: (debug ?? []).join(','),
        RUBY_DEBUG_LOG_LEVEL: all.RUBY_DEBUG_LOG_LEVEL ?? 'ERROR',
        RUBYOPT: `${all.RUBYOPT ?? ''} -r${this.dir}/procfile.rb`.trim()
      });
      this.timer = setInterval(() => this.look(), 200);
    }
    for (const [key, value] of Object.entries(all)) if (value === null) delete all[key];
    // The shell steps aside for a plain command, so that a signal reaches it.
    const line = /[;&|<>()`\n]|^\s*\w+=/.test(command) ? command : `exec ${command}`;
    this.child = spawn('/bin/sh', ['-c', RUN, 'ide-kit-procfile', path.join(this.dir, 'output'), process.env.SHELL || '/bin/sh', line], { cwd, env: all, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const stream of ['stdout', 'stderr']) {
      const text = new StringDecoder('utf8'), links = new Links(cwd);
      let rest = '', late;
      const show = (more, all) => {
        clearTimeout(late);
        const lines = rest + more, end = all ? lines.length : lines.lastIndexOf('\n') + 1;
        rest = lines.slice(end);
        for (const part of links.parts(lines.slice(0, end).replace(TITLE, '').replace(COLOR, (_, before, color) => `\x1b[${before.slice(0, -1)}m\x1b[${color}m`))) this.event('output', { category: stream, ...part });
        if (rest) late = setTimeout(show, 200, '', true);
      };
      this.child[stream].on('data', (chunk) => show(text.write(chunk)));
      this.child[stream].on('end', () => show('', true));
    }
    this.gone = new Promise((done) => {
      this.child.once('error', (error) => { this.print(`${error.message}\n`, 'stderr'); done(1); });
      // The last lines come through the pipe a moment later.
      this.child.once('exit', (code) => { this.child.once('close', () => done(code ?? 0)); setTimeout(() => done(code ?? 0), 1000); });
    });
    this.gone.then((code) => this.finish(code));
    if (this.child.pid) servers.add(this.child.pid, PATIENCE);
  }

  /** A new socket is a process that waits for its debugger, also after a restart of that process. */
  look() {
    let names = [];
    try { names = fs.readdirSync(this.dir).filter((name) => name.endsWith('.sock')); } catch { return; }
    for (const file of names) {
      const socket = path.join(this.dir, file), name = file.slice(0, -5);
      let mark;
      try { const { ino, birthtimeMs } = fs.statSync(socket); mark = `${ino} ${birthtimeMs}`; } catch { continue; }
      if (this.children.get(name)?.mark === mark) continue;
      this.children.set(name, { mark });
      vscode.debug.startDebugging(this.session.workspaceFolder, { type: PROCESS, name, request: 'launch', socket, internalConsoleOptions: 'neverOpen' }, {
        parentSession: this.session, lifecycleManagedByParent: true, consoleMode: vscode.DebugConsoleMode.MergeWithParent, suppressSaveBeforeStart: true
      });
    }
  }

  connect(session) {
    const process = new RubyProcess(session.configuration.socket, () => this.turn());
    const child = this.children.get(session.name);
    if (child) child.process = process;
    return process;
  }

  /** One process runs on and another one has been waiting at a breakpoint: tell again, or the editor stays with the first. */
  async turn() {
    await nap(250);
    const halted = [...this.children.values()].map((child) => child.process).filter((process) => process?.halt && !process.over);
    if (halted.length) halted[0].sent.fire(halted[0].halt);
  }

  adopt(session) {
    const child = this.children.get(session.name);
    if (child) child.session = session;
  }

  /** First politely: the processes run on from their breakpoints and finish as after Ctrl+C. */
  async stop(now) {
    if (this.ended) return;
    clearInterval(this.timer);
    if (!this.child) { this.stopping = true; return; }
    if (!this.stopping) {
      this.stopping = true;
      const sessions = [...this.children.values()].map((child) => child.session).filter(Boolean);
      await Promise.race([nap(1000), Promise.allSettled(sessions.map((session) => session.customRequest('disconnect', { terminateDebuggee: false })))]);
      this.child.kill('SIGTERM');
    } else if (now) {
      this.child.kill('SIGTERM');
    }
    const late = setTimeout(() => this.child.kill('SIGTERM'), PATIENCE);
    if (now) await Promise.race([this.gone, nap(PATIENCE + 1000)]);
    this.gone.then(() => clearTimeout(late));
  }

  finish(code) {
    if (this.ended) return;
    this.ended = true;
    clearInterval(this.timer);
    if (this.dir) fs.rm(this.dir, { recursive: true, force: true }, () => {});
    this.print(this.stopping ? 'Everything is stopped\n' : `The Procfile has ended with code ${code}\n`, 'console');
    this.event('exited', { exitCode: code });
    this.event('terminated');
  }

  dispose() {
    clearInterval(this.timer);
    this.sent.dispose();
  }
}

function activate(context) {
  if (process.platform === 'win32') return;
  const running = new Map();
  context.subscriptions.push(
    vscode.debug.registerDebugConfigurationProvider(TYPE, {
      resolveDebugConfiguration(folder, config) {
        if (!config.request) Object.assign(config, { name: 'Procfile', request: 'launch' });
        config.command ||= 'overmind start';
        config.cwd ||= folder?.uri.fsPath;
        config.internalConsoleOptions ||= 'openOnSessionStart';
        return config;
      }
    }),
    vscode.debug.registerDebugAdapterDescriptorFactory(TYPE, {
      createDebugAdapterDescriptor(session) {
        const adapter = new Procfile(session);
        running.set(session.id, adapter);
        return new vscode.DebugAdapterInlineImplementation(adapter);
      }
    }),
    vscode.debug.registerDebugAdapterDescriptorFactory(PROCESS, {
      createDebugAdapterDescriptor: (session) => new vscode.DebugAdapterInlineImplementation(running.get(session.parentSession.id).connect(session))
    }),
    vscode.debug.onDidStartDebugSession((session) => { if (session.type === PROCESS) running.get(session.parentSession?.id)?.adopt(session); }),
    vscode.debug.onDidTerminateDebugSession((session) => running.delete(session.id))
  );
}

module.exports = { activate, Links };
