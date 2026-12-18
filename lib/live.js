/*
 * lib/live.js: tells open pages that the served folder changed, so they can offer a refresh.
 *
 * The folder is watched with fs.watch (recursive). Changes are batched for a moment, then sent to every
 * open page as a Server-Sent Event on LIVE_PATH. Only changes that can alter the site count: Markdown and
 * media files, mada.json, meta.json, _folder.json, and folders themselves. Paths the scan skips (names starting
 * with "." or "_", node_modules) are ignored, so editor swap files and git activity stay quiet.
 * Used by `mada` only; `mada build` writes a static site with no server to ask.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const site = require('./site');

/* Absolute on the server; the viewer requests it relative to the page (see liveReload in app.js). */
const LIVE_PATH = '/__mada/events';
const BATCH_MS = 250; // an editor's save is often several events; send one message for them
const HEARTBEAT_MS = 25000; // keeps proxies and idle connections from closing the stream
const RETRY_MS = 3000; // how soon a page reconnects after the server stops and comes back

const SKIPPED = /^(?:[._]|node_modules$)/;

/* Whether a change at `rel` (relative to the root) can change what the site shows. */
function isRelevant(root, rel) {
  const parts = rel.split(/[\\/]/).filter(Boolean);
  if (!parts.length) return true;
  const name = parts[parts.length - 1];
  if (parts.slice(0, -1).some((p) => SKIPPED.test(p))) return false;
  if (site.FOLDER_FILES.includes(name)) return true;
  if (name === site.SETTINGS_FILE) return parts.length === 1;
  if (SKIPPED.test(name)) return false;
  if (path.extname(name).toLowerCase() in site.CONTENT_TYPES) return true;
  // A folder was added or renamed. A removed folder no longer exists to check; one without a dot in
  // its name still counts.
  try {
    return fs.statSync(path.join(root, rel)).isDirectory();
  } catch (err) {
    return !path.extname(name);
  }
}

/**
 * Starts watching `root`. Returns { enabled: true, connect(req, res, headers), onChange(listener) } or,
 * where the platform cannot watch a folder tree, { enabled: false, reason }. A listener hears each
 * relevant change at once, before the batched message reaches the pages, so a cache it clears is
 * already empty when a reader refreshes.
 */
function watchFolder(root) {
  let watcher;
  try {
    watcher = fs.watch(root, { recursive: true });
  } catch (err) {
    return { enabled: false, reason: err.message };
  }

  const pages = new Set(); // open event streams
  const listeners = [];
  const changed = new Set();
  let timer = null;

  const broadcast = (text) => { for (const res of pages) res.write(text); };
  const flush = () => {
    const files = [...changed].slice(0, 20);
    changed.clear();
    broadcast(`event: change\ndata: ${JSON.stringify({ files })}\n\n`);
  };

  watcher.on('change', (type, filename) => {
    const rel = filename ? String(filename) : '';
    if (rel && !isRelevant(root, rel)) return;
    for (const listener of listeners) listener();
    if (rel) changed.add(rel.split(path.sep).join('/'));
    clearTimeout(timer);
    timer = setTimeout(flush, BATCH_MS);
  });
  // The folder itself was removed or became unreadable: stop watching; the site keeps working.
  watcher.on('error', () => watcher.close());

  setInterval(() => broadcast(': ping\n\n'), HEARTBEAT_MS).unref();

  return {
    enabled: true,
    onChange(listener) { listeners.push(listener); },
    connect(req, res, headers) {
      res.writeHead(200, {
        ...headers,
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no', // nginx and similar proxies: pass events through at once
      });
      if (req.method === 'HEAD') return res.end();
      res.write(`retry: ${RETRY_MS}\n\n`);
      pages.add(res);
      req.on('close', () => pages.delete(res));
    },
  };
}

module.exports = { LIVE_PATH, watchFolder, isRelevant };
