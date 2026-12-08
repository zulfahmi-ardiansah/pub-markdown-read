/*
 * lib/background.js: mada servers started with --detach.
 *
 * Each one leaves a small record in ~/.mada/run, named by its process id, holding its folder and address,
 * so "mada ps" can list them and "mada stop" can end them. Its output goes to a log file beside the record.
 * A record is removed when its server stops; one left behind (the server was killed, or the computer
 * restarted) is dropped the next time the records are read. MADA_HOME moves the folder elsewhere.
 */
'use strict';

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

module.exports = { LOG_ENV, newLogFile, register, unregister, forget, list, stop, sameFolder };
