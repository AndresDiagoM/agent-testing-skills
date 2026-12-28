#!/usr/bin/env node
// suite-turns: one heavy command at a time on this computer, whoever started it.
//
//   node turn.mjs [--max-wait MIN] [--workers N] -- <command> [args...]
//   node turn.mjs wait [--max-wait MIN]
//   node turn.mjs status
//
// The turn is a named pipe (Windows), an abstract socket (Linux) or a socket behind a locked file (macOS).
// Only one process can have it and the system frees it when that process dies, so a killed run never blocks
// the next one. Waiters stay connected to the holder: the connection closing is what wakes them, no polling.
// Inside WSL the turn is the one of Windows, taken through the Windows node, because both share the RAM.
import { spawn, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { label, refusal } from './heavy.mjs';

const WIN = process.platform === 'win32';
const MAC = process.platform === 'darwin';
const EXIT_USAGE = 2;
const EXIT_BUSY = 75; // EX_TEMPFAIL: the command did not run
const EXIT_NOT_FOUND = 127;
const LOW_RAM_GB = 4;
const HEARTBEAT_MS = 5 * 60_000;
const RESERVE_MS = Number(process.env.SUITE_TURNS_RESERVE_MS) || 60_000;

const HELP = `Runs one heavy command at a time on this computer; the others wait for their turn.

  node turn.mjs [options] -- <command> [args...]   a test suite, build, type check or linter
  node turn.mjs wait [--max-wait MIN]              wait, and keep the turn a minute for the next command
                                                   in this folder: ... wait && git push
  node turn.mjs status                             who runs and who waits

  --max-wait MIN  give up after MIN minutes in the queue and exit 75 without running (default 30)
  --workers N     set VITEST_MAX_WORKERS=N for the command. It overrides the repo's own Vitest
                  config, so use it only where the repo sets no limit

Exit code: the command's own; 75 = still busy, not run; 2 = wrong usage, or a command that does
not take turns (see heavy.mjs); 127 = command not found.
A turn inside a turn runs at once. With CI set there is no queue.
SUITE_TURNS_NAME picks another queue; SUITE_TURNS_DIR moves the log (default ~/.suite-turns).`;

let say = (text) => process.stderr.write(`suite-turns: ${text}\n`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clock = (ms) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`;
};

const name = `suite-turns-${process.env.SUITE_TURNS_NAME || os.userInfo().username}`.replace(/[^\w.-]/g, '_');
const dir = process.env.SUITE_TURNS_DIR || path.join(os.homedir(), '.suite-turns');
const inDir = path.join(dir, `${name}.sock`);
// macOS takes at most 103 bytes for the path of a socket, and a longer one cannot be opened.
const socketFile = Buffer.byteLength(inDir) <= 103 ? inDir : `/tmp/suite-turns-${createHash('sha256').update(inDir).digest('hex').slice(0, 20)}.sock`;
const address = WIN ? `\\\\.\\pipe\\${name}` : MAC ? socketFile : `\0${name}`;
const currentFile = path.join(dir, `${name}.running.json`);

function parse(argv) {
  const opts = { maxWaitMs: 30 * 60_000, workers: null, command: [], action: 'run' };
  const number = (flag, text, min) => {
    const n = Number(text);
    if (!text || !Number.isFinite(n) || n < min) throw new Error(`${flag} needs a number of at least ${min}`);
    return n;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { opts.command = argv.slice(i + 1); break; }
    if (a === '--help' || a === '-h') return { ...opts, action: 'help' };
    if (a === 'status' && i === 0 && (argv.length === 1 || argv[1] === '--json')) return { ...opts, action: 'status', json: argv.length > 1 };
    if (a === 'wait' && i === 0) { opts.action = 'wait'; continue; }
    if (a === '--max-wait') opts.maxWaitMs = number(a, argv[++i]?.replace(/m(in)?$/, ''), 0) * 60_000; // 7 and 7m
    else if (a === '--workers') opts.workers = Math.floor(number(a, argv[++i], 1));
    else throw new Error(`unknown argument "${a}" (the command goes after --)`);
  }
  if (opts.action === 'wait') {
    if (opts.command.length || opts.workers) throw new Error('wait takes no command: write "wait && <command>"');
    return opts;
  }
  if (!opts.command.length) throw new Error('no command after --');
  const why = refusal(opts.command);
  if (why) throw new Error(`"${opts.command[0]}" not run: ${why}`);
  return opts;
}

// --- the turn -------------------------------------------------------------------------------------------

// macOS has no socket that goes away with its process. Opening a file with a lock does: the lock is the turn,
// and whoever has it may remove the socket that a dead holder left. False when another process has it.
function lockFile() {
  const [O_RDWR, O_NONBLOCK, O_EXLOCK, O_CREAT] = [0x2, 0x4, 0x20, 0x200];
  mkdirSync(dir, { recursive: true });
  try { openSync(`${inDir}.lock`, O_RDWR | O_CREAT | O_EXLOCK | O_NONBLOCK, 0o600); } catch (e) {
    if (e.code === 'EAGAIN' || e.code === 'EWOULDBLOCK') return false;
    throw e;
  }
  rmSync(socketFile, { force: true });
  return true;
}

// Resolves to the server when this process now has the turn, or to null when another one has it.
function tryTake() {
  return new Promise((resolve, reject) => {
    if (MAC && !lockFile()) return resolve(null);
    const server = net.createServer();
    server.once('error', (e) => (e.code === 'EADDRINUSE' ? resolve(null) : reject(e)));
    server.listen(address, () => resolve(server));
  });
}

// One JSON message per line.
function onLines(socket, handle) {
  let rest = '';
  socket.setEncoding('utf8');
  socket.on('data', (chunk) => {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop();
    for (const line of lines) {
      try { handle(JSON.parse(line)); } catch { /* not ours */ }
    }
  });
}

const inside = (a, b) => {
  const tidy = (p) => `${WIN ? p.toLowerCase() : p}/`.replaceAll('\\', '/').replace(/\/+$/, '/');
  return tidy(a).startsWith(tidy(b)) || tidy(b).startsWith(tidy(a));
};

// The holder's side: tell each waiter who has the turn and its place in the queue. The returned function
// starts a reservation: the turn goes to the first command that comes from that folder.
function serve(server, info) {
  const waiters = [];
  let reserved = null;
  const handOver = () => {
    const chosen = reserved && waiters.find((w) => inside(w.who.cwd, reserved));
    if (!chosen) return;
    waiters.sort((a, b) => (b === chosen) - (a === chosen));
    announce();
    setTimeout(() => process.exit(0), 100); // time for the places to arrive
  };
  const send = (socket, message) => socket.writable && socket.write(`${JSON.stringify(message)}\n`);
  const announce = () => waiters.forEach((w, i) => send(w.socket, { ...info, place: i + 1 }));
  server.on('error', () => {});
  server.on('connection', (socket) => {
    socket.on('error', () => {});
    onLines(socket, (message) => {
      if (message.ask === 'status') {
        socket.end(`${JSON.stringify({ ...info, waiting: waiters.map((w) => w.who) })}\n`);
      } else if (message.ask === 'wait') {
        const waiter = { socket, who: message };
        waiters.push(waiter);
        waiters.sort((a, b) => a.who.since - b.who.since);
        socket.on('close', () => { waiters.splice(waiters.indexOf(waiter), 1); announce(); });
        announce();
        handOver();
      }
    });
  });
  return (cwd) => { reserved = cwd; info.cmd = 'reserved for the next command'; announce(); handOver(); };
}

// Asks the holder who it is. Null when nobody answers.
function askStatus() {
  return new Promise((resolve) => {
    const socket = net.connect(address);
    const timer = setTimeout(() => { socket.destroy(); resolve(null); }, 3000);
    const done = (value) => { clearTimeout(timer); resolve(value); };
    socket.on('connect', () => socket.write('{"ask":"status"}\n'));
    socket.on('error', () => done(null));
    socket.on('close', () => done(null));
    onLines(socket, done);
  });
}

// Waits next to the holder until it ends or the deadline passes. Returns the last place in the queue.
function waitBeside(me, deadline, onNews) {
  return new Promise((resolve) => {
    const socket = net.connect(address);
    let place = 1;
    let connected = false;
    const timer = setTimeout(() => socket.destroy(), Math.max(0, deadline - Date.now()));
    socket.on('connect', () => { connected = true; socket.write(`${JSON.stringify({ ask: 'wait', ...me })}\n`); });
    socket.on('error', () => {});
    socket.on('close', () => { clearTimeout(timer); resolve({ place, connected }); });
    onLines(socket, (message) => { place = message.place ?? place; onNews(message); });
  });
}

async function takeTurn(me, maxWaitMs) {
  const deadline = me.since + maxWaitMs;
  let holder = null;
  let told = 0;
  const describe = (h) => `busy: "${h.cmd}" in ${h.cwd} (pid ${h.pid}, for ${clock(Date.now() - h.started)}), you are number ${h.place} in the queue`;
  const heartbeat = setInterval(() => say(holder ? describe(holder) : 'still waiting'), HEARTBEAT_MS);
  try {
    for (;;) {
      const server = await tryTake();
      if (server) return server;
      if (Date.now() >= deadline) return null;
      const { place, connected } = await waitBeside(me, deadline, (message) => {
        holder = message;
        if (told === message.pid) return;
        told = message.pid;
        say(`${describe(message)}. Waiting up to ${clock(deadline - Date.now())}, it starts by itself.`);
      });
      if (Date.now() >= deadline) continue; // one last try, then give up
      // The first in the queue tries at once and the others a little later, so that the order holds.
      await sleep(connected ? (place - 1) * 250 : 500);
    }
  } finally {
    clearInterval(heartbeat);
  }
}

// --- a turn that another process holds: for "wait", and for WSL --------------------------------------------

// The other side of holdElsewhere: queue, say on stdout when the turn is here, and keep it until stdin closes.
async function hold({ me, maxWaitMs }) {
  const tell = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
  let reserve = null;
  let kept = false;
  process.stdout.on('error', () => {});
  say = (text) => tell({ say: text });
  onLines(process.stdin, (message) => {
    if (!message.reserve || !reserve) return;
    kept = true;
    setTimeout(() => process.exit(0), message.reserve);
    reserve(me.cwd);
  });
  process.stdin.on('end', () => { if (!kept) process.exit(0); });
  const server = await takeTurn(me, maxWaitMs);
  if (!server) { tell({ busy: true }); return new Promise((r) => setTimeout(r, 100)); }
  const token = `${process.pid}:${Date.now()}`;
  reserve = serve(server, { pid: me.pid, cwd: me.cwd, cmd: me.cmd, started: Date.now(), token });
  tell({ token });
  return new Promise(() => {});
}

// Resolves to { token, release, reserve } with the turn, or to null when it stayed busy. The process stands in
// another folder: a reservation inside a worktree would keep Windows from removing it.
function holdElsewhere(me, maxWaitMs, node, script, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(node, [script, 'hold', Buffer.from(JSON.stringify({ me, maxWaitMs })).toString('base64')],
      { ...options, stdio: ['pipe', 'pipe', 'ignore'], detached: true, windowsHide: true });
    child.on('error', reject);
    child.on('exit', (code) => reject(new Error(`the process that holds the turn ended (${code})`)));
    child.stdin.on('error', () => {});
    onLines(child.stdout, (message) => {
      if (message.say) say(message.say);
      if (message.busy) resolve(null);
      if (message.token) {
        const letGo = () => { child.unref(); child.stdout.destroy(); };
        resolve({
          token: message.token,
          release: () => { child.stdin.end(); letGo(); },
          reserve: () => new Promise((r) => { child.stdin.end(`${JSON.stringify({ reserve: RESERVE_MS })}\n`, () => { letGo(); r(); }); }),
        });
      }
    });
  });
}

// Inside WSL: the node of Windows, and this script as Windows sees it. Null anywhere else.
function windowsNode() {
  if (process.platform !== 'linux' || process.env.SUITE_TURNS_WSL === 'off') return null;
  try { if (!/microsoft/i.test(readFileSync('/proc/version', 'utf8'))) return null; } catch { return null; }
  const homes = () => { try { return readdirSync('/mnt/c/Users').map((u) => `/mnt/c/Users/${u}`); } catch { return []; } };
  const node = [process.env.SUITE_TURNS_WINDOWS_NODE, ...(process.env.PATH ?? '').split(':').map((p) => `${p}/node.exe`), '/mnt/c/Program Files/nodejs/node.exe',
    ...homes().flatMap((home) => [`${home}/AppData/Roaming/fnm/aliases/default/node.exe`, `${home}/AppData/Local/Volta/bin/node.exe`])]
    .find((file) => { try { return file && statSync(file).isFile(); } catch { return false; } });
  if (!node) return null;
  const here = fileURLToPath(import.meta.url);
  const drive = /^\/mnt\/([a-z])\/(.*)$/.exec(here);
  if (!drive && !process.env.WSL_DISTRO_NAME) return null;
  return { node, script: drive ? `${drive[1]}:/${drive[2]}` : `//wsl.localhost/${process.env.WSL_DISTRO_NAME}${here}` };
}

// --- a run whose turn.mjs was killed but whose command goes on --------------------------------------------

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

// What still works of the run in the note. On Windows the direct child dies with turn.mjs, but what that
// child had started (cmd.exe > pnpm > vitest) goes on, and keeps the number of its dead parent.
function leftovers({ child, started }) {
  const ours = (time) => Math.abs(time - started) < 10_000; // else the number belongs to another process now
  if (MAC) {
    const text = execFileSync('ps', ['-o', 'lstart=', '-p', String(child)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'ignore'] });
    return ours(Date.parse(text.trim())) ? [child] : [];
  }
  if (!WIN) {
    try { return ours(statSync(`/proc/${child}`).ctimeMs) ? [child] : []; } catch { return []; }
  }
  const table = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    `Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate | Where-Object CreationDate |
     ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId) $([DateTimeOffset]::new($_.CreationDate).ToUnixTimeMilliseconds())" }`],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, maxBuffer: 2 ** 24 });
  const all = table.trim().split(/\r?\n/).map((line) => line.split(' ').map(Number));
  const top = all.find(([pid]) => pid === child);
  if (top && !ours(top[2])) return [];
  const found = new Set([child]);
  for (let before = 0; before !== found.size;) {
    before = found.size;
    for (const [pid, parent, time] of all) if (found.has(parent) && time >= started - 10_000) found.add(pid);
  }
  if (!top) found.delete(child);
  return [...found];
}

async function waitForLeftover(deadline) {
  let note;
  try { note = JSON.parse(readFileSync(currentFile, 'utf8')); } catch { return true; }
  for (let told = false; ; told = true) {
    let pids = [];
    try { pids = leftovers(note); } catch { /* cannot look: do not block on it */ }
    if (!pids.length) return true;
    if (!told) say(`the run before was cut off, but its command still works (pid ${pids.join(', ')}, in ${note.cwd}). Waiting for it to end.`);
    while (pids.some(alive)) {
      if (Date.now() >= deadline) return false;
      await sleep(1000);
    }
  }
}

// --- the command ----------------------------------------------------------------------------------------

function findOnPath(command) {
  const extensions = (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean);
  const names = path.extname(command) ? [command, ...extensions.map((e) => command + e)] : extensions.map((e) => command + e);
  const folders = /[\\/]/.test(command) ? [''] : (process.env.PATH || '').split(path.delimiter).filter(Boolean);
  for (const folder of folders) {
    for (const file of names) {
      const full = path.resolve(folder, file);
      if (existsSync(full) && statSync(full).isFile()) return full;
    }
  }
  return null;
}

// pnpm, npx and the like are .cmd files on Windows and only cmd.exe runs those. Same quoting as cross-spawn.
const META = /([()\][%!^"`<>&|;, *?])/g;
function cmdLine(file, args) {
  const twice = /node_modules[\\/]\.bin[\\/][^\\/]+\.cmd$/i.test(file);
  const quote = (arg) => {
    let text = arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, '$1$1');
    text = `"${text}"`.replace(META, '^$1');
    return twice ? text.replace(META, '^$1') : text;
  };
  return `"${[file.replace(META, '^$1'), ...args.map(quote)].join(' ')}"`;
}

function start(command, env) {
  const options = { stdio: 'inherit', env };
  const [file, ...args] = command;
  if (!WIN) return spawn(file, args, options);
  const full = findOnPath(file);
  if (!full) return null;
  if (!/\.(cmd|bat)$/i.test(full)) return spawn(full, args, options);
  return spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', cmdLine(full, args)], { ...options, windowsVerbatimArguments: true });
}

function run(command, env, onStart) {
  return new Promise((resolve) => {
    const child = start(command, env);
    if (!child) { say(`command not found: ${command[0]}`); return resolve(EXIT_NOT_FOUND); }
    child.on('error', (e) => { say(`could not start ${command[0]}: ${e.message}`); resolve(e.code === 'ENOENT' ? EXIT_NOT_FOUND : 1); });
    child.on('spawn', () => onStart(child.pid));
    child.on('exit', (code, signal) => resolve(code ?? 128 + (os.constants.signals[signal] ?? 0)));
    process.on('SIGINT', () => {}); // the terminal sends it to the command too
    for (const signal of ['SIGTERM', 'SIGHUP']) process.on(signal, () => child.kill(signal));
  });
}

// --- main -----------------------------------------------------------------------------------------------

const quietly = (action) => { try { action(); } catch { /* the log is only a convenience */ } };

async function main() {
  const argv = process.argv.slice(2);
  if (argv[0] === 'hold') return hold(JSON.parse(Buffer.from(argv[1], 'base64').toString()));
  let opts;
  try { opts = parse(argv); } catch (e) { say(`${e.message}. See --help.`); return EXIT_USAGE; }
  if (opts.action === 'help') { console.log(HELP); return 0; }

  const windows = windowsNode();
  // Its own variables do not cross from WSL to Windows unless WSLENV names them.
  const across = { cwd: '/mnt/c', env: { ...process.env, WSLENV: `${process.env.WSLENV ?? ''}:SUITE_TURNS_NAME:SUITE_TURNS_RESERVE_MS` } };
  const status = () => {
    if (!windows) return askStatus();
    try { return JSON.parse(execFileSync(windows.node, [windows.script, 'status', '--json'], { ...across, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10_000 })); } catch { return null; }
  };
  if (opts.action === 'status') {
    const h = await status();
    if (opts.json) { console.log(JSON.stringify(h)); return 0; }
    if (!h) { console.log('free: nothing heavy is running through suite-turns'); return 0; }
    console.log(`running: "${h.cmd}" in ${h.cwd} (pid ${h.pid}, for ${clock(Date.now() - h.started)})`);
    h.waiting.forEach((w, i) => console.log(`waiting ${i + 1}: "${w.cmd}" in ${w.cwd} (pid ${w.pid}, for ${clock(Date.now() - w.since)})`));
    return 0;
  }

  const env = { ...process.env };
  if (opts.workers) env.VITEST_MAX_WORKERS = String(opts.workers);
  const now = () => (opts.action === 'wait' ? 0 : run(opts.command, env, () => {}));
  if (process.env.CI) return now();
  if (process.env.SUITE_TURNS_HELD && (await status())?.token === process.env.SUITE_TURNS_HELD) return now();

  const me = { pid: process.pid, cwd: process.cwd(), cmd: opts.action === 'wait' ? 'wait' : label(opts.command), since: Date.now() };
  const here = async () => {
    const server = await takeTurn(me, opts.maxWaitMs);
    if (!server) return null;
    const token = `${process.pid}:${Date.now()}`;
    serve(server, { pid: me.pid, cwd: me.cwd, cmd: me.cmd, started: Date.now(), token });
    return { token, release: () => server.close() };
  };
  let turn;
  try {
    if (windows) {
      turn = await holdElsewhere(me, opts.maxWaitMs, windows.node, windows.script, across).catch((e) => {
        say(`the turn of Windows cannot be reached from here (${e.code ?? e.message}): using the one of this Linux`);
        return opts.action === 'wait' ? holdElsewhere(me, opts.maxWaitMs, process.execPath, fileURLToPath(import.meta.url), { cwd: os.homedir() }) : here();
      });
    } else if (opts.action === 'wait') turn = await holdElsewhere(me, opts.maxWaitMs, process.execPath, fileURLToPath(import.meta.url), { cwd: os.homedir() });
    else turn = await here();
  } catch (e) {
    say(`no queue here (${e.code ?? e.message}): running without a turn`);
    return now();
  }
  const gaveUp = () => { say(`gave up after ${clock(Date.now() - me.since)}: still busy, nothing was run (exit ${EXIT_BUSY})`); return EXIT_BUSY; };
  if (!turn) return gaveUp();
  if (!(await waitForLeftover(me.since + opts.maxWaitMs))) return gaveUp();

  const begun = Date.now();
  const waited = begun - me.since;
  if (waited > 2000) say(`your turn, after ${clock(waited)}`);
  if (opts.action === 'wait') { await turn.reserve(); return 0; }
  const freeGb = os.freemem() / 2 ** 30;
  if (freeGb < LOW_RAM_GB) say(`only ${freeGb.toFixed(1)} GB of RAM free: close dev servers and watchers that you started and no longer need`);
  const code = await run(opts.command, { ...env, SUITE_TURNS_HELD: turn.token }, (child) => quietly(() => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(currentFile, JSON.stringify({ child, started: Date.now(), cwd: me.cwd }));
  }));
  const ran = Date.now() - begun;
  quietly(() => rmSync(currentFile, { force: true }));
  turn.release();
  quietly(() => appendFileSync(path.join(dir, 'log.jsonl'), `${JSON.stringify({
    at: new Date(begun).toISOString(), cwd: me.cwd, cmd: me.cmd, waited_s: Math.round(waited / 1000), ran_s: Math.round(ran / 1000), exit: code, free_gb: Number(freeGb.toFixed(1)),
  })}\n`));
  say(`exit ${code}, waited ${clock(waited)}, ran ${clock(ran)}`);
  return code;
}

process.exit(await main());
