/*
 * lib/background.js: mada servers started with --detach.
 *
 * Each one leaves a small record in ~/.mada/run, named by its process id, holding its folder and address,
 * so "mada ps" can list them and "mada stop" can end them. Its output goes to a log file beside the record.
 * A record is removed when its server stops; one left behind (the server was killed, or the computer
 * restarted) is dropped the next time the records are read. MADA_HOME moves the folder elsewhere.
 */
'use strict';

const { execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');

/* Set by the starting mada for the server it puts in the background: the path of the server's log. */
const LOG_ENV = 'MADA_BACKGROUND_LOG';

const runDir = () => path.join(process.env.MADA_HOME || path.join(os.homedir(), '.mada'), 'run');
const recordFile = (pid) => path.join(runDir(), `${pid}.json`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function removeFile(file) {
  try { fs.rmSync(file, { force: true }); } catch (err) { /* still open on Windows, or already gone */ }
}

/* A new, empty log file for a server about to start. */
function newLogFile() {
  fs.mkdirSync(runDir(), { recursive: true, mode: 0o700 });
  return path.join(runDir(), `${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}.log`);
}

/* Called by a background server once it listens: { pid, folder, host, port, url, log, started }. */
function register(info) {
  fs.mkdirSync(runDir(), { recursive: true, mode: 0o700 });
  fs.writeFileSync(recordFile(info.pid), JSON.stringify(info, null, 2) + '\n');
}

function unregister(pid) {
  removeFile(recordFile(pid));
}

/* The record and its log. */
function forget(info) {
  unregister(info.pid);
  if (info.log) removeFile(info.log);
}

function isAlive(pid) {
  try {
    process.kill(pid, 0); // signal 0 only asks whether the process exists
    return true;
  } catch (err) {
    return err.code === 'EPERM'; // it exists, but belongs to someone else
  }
}

/* Something accepts connections on the server's port. */
function listening(host, port) {
  const target = host === '0.0.0.0' ? '127.0.0.1' : host === '::' ? '::1' : host;
  return new Promise((resolve) => {
    const socket = net.connect({ host: target, port });
    const done = (ok) => { socket.destroy(); resolve(ok); };
    socket.setTimeout(1000, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

/*
 * The background servers still running, oldest first. A record counts only while its process lives, was
 * started since the computer last booted and its port still answers: after a restart or a kill, the
 * operating system may give the same process id to an unrelated program, which must never be stopped.
 */
async function list() {
  let names;
  try { names = fs.readdirSync(runDir()); } catch (err) { return []; }
  const bootedAt = Date.now() - os.uptime() * 1000;
  const running = [];
  for (const name of names.filter((n) => /^\d+\.json$/.test(n))) {
    let info;
    try {
      info = JSON.parse(fs.readFileSync(path.join(runDir(), name), 'utf8'));
    } catch (err) {
      removeFile(path.join(runDir(), name));
      continue;
    }
    const live = info.started > bootedAt && isAlive(info.pid) && (await listening(info.host, info.port));
    if (live) running.push(info);
    else forget(info);
  }
  return running.sort((a, b) => a.started - b.started);
}

/* ---------- CPU and memory ---------- */

const SAMPLE_MS = 500; // how long CPU use is measured
const TICK_MS = 10; // the unit of CPU time in /proc: 100 ticks a second on every common Linux

const run = (cmd, args) => new Promise((resolve) => {
  const env = { ...process.env, LC_ALL: 'C' }; // decimals with a point
  execFile(cmd, args, { timeout: 15000, windowsHide: true, env }, (err, stdout) => resolve(String(stdout || '')));
});

/* Linux: { cpuMs, memory } from /proc, or null when the process is gone. */
function readProc(pid) {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' '); // the name before it may hold spaces
    const rss = fs.readFileSync(`/proc/${pid}/status`, 'utf8').match(/^VmRSS:\s+(\d+) kB/m);
    return { cpuMs: (Number(fields[11]) + Number(fields[12])) * TICK_MS, memory: rss ? rss[1] * 1024 : 0 };
  } catch (err) {
    return null;
  }
}

/* A Windows program by its full path: by name alone, one in the current folder would run in its place. */
const system32 = (...parts) => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', ...parts);

/* Windows: one PowerShell reads every process twice; each line is "pid memory cpu-percent". */
const WINDOWS_USAGE = (pids) => `$ErrorActionPreference = 'SilentlyContinue'
$before = @{}; $clock = [Diagnostics.Stopwatch]::StartNew()
foreach ($p in Get-Process -Id ${pids.join(',')}) { $before[$p.Id] = @($p.TotalProcessorTime.Ticks, $clock.ElapsedTicks) }
Start-Sleep -Milliseconds ${SAMPLE_MS}
foreach ($p in Get-Process -Id ${pids.join(',')}) {
  $b = $before[$p.Id]; if ($null -eq $b -or $null -eq $p.TotalProcessorTime) { continue }
  $seconds = ($clock.ElapsedTicks - $b[1]) / [Diagnostics.Stopwatch]::Frequency
  $cpu = ($p.TotalProcessorTime.Ticks - $b[0]) / 100000 / $seconds
  [string]::Format([Globalization.CultureInfo]::InvariantCulture, '{0} {1} {2:0.00}', $p.Id, $p.WorkingSet64, $cpu)
}`;

/**
 * What each process uses now: a Map of pid -> { cpu, memory }, in percent of one core and in bytes.
 * A process that cannot be read is left out.
 */
async function usage(pids) {
  const found = new Map();
  if (!pids.length) return found;
  if (process.platform === 'linux') {
    const before = new Map(pids.map((pid) => [pid, { at: performance.now(), read: readProc(pid) }]));
    await sleep(SAMPLE_MS);
    for (const [pid, { at, read }] of before) {
      const now = readProc(pid);
      if (read && now) found.set(pid, { cpu: (100 * (now.cpuMs - read.cpuMs)) / (performance.now() - at), memory: now.memory });
    }
    return found;
  }
  const windows = process.platform === 'win32';
  const output = windows
    ? await run(system32('WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_USAGE(pids)])
    : await run('ps', ['-o', 'pid=,rss=,pcpu=', '-p', pids.join(',')]); // macOS: pcpu covers the last minute or so
  for (const line of output.split('\n')) {
    const [pid, memory, cpu] = line.trim().split(/\s+/).map(Number);
    if (pid && Number.isFinite(cpu)) found.set(pid, { cpu, memory: windows ? memory : memory * 1024 });
  }
  return found;
}

/* Ends a background server: asks it to stop, and after five seconds makes it. */
async function stop(info) {
  try { process.kill(info.pid, 'SIGTERM'); } catch (err) { if (err.code !== 'ESRCH') throw err; }
  for (let i = 0; i < 50 && isAlive(info.pid); i++) await sleep(100);
  if (isAlive(info.pid)) {
    try { process.kill(info.pid, 'SIGKILL'); } catch (err) { /* ended meanwhile */ }
    for (let i = 0; i < 20 && isAlive(info.pid); i++) await sleep(100);
  }
  forget(info);
}

/* The same folder, ignoring letter case where the file system does. */
function sameFolder(a, b) {
  const caseless = process.platform === 'win32' || process.platform === 'darwin';
  return caseless ? a.toLowerCase() === b.toLowerCase() : a === b;
}

module.exports = { LOG_ENV, newLogFile, register, unregister, forget, list, usage, stop, sameFolder, system32 };
