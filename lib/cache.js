/*
 * lib/cache.js: keeps `mada` fast when many people read the site at once. Used by `mada` only; `mada build`
 * reads everything once. Sections, in order:
 *   Settings     mada.json, parsed again only when the file changes
 *   Sidebar      docs.json, rebuilt after a change in the folder. Front matter is read again only for files
 *                that changed, because opening a file is the slow part (about 1 ms each on Windows).
 *   Compression  Brotli or gzip copies of text responses, kept until their file changes
 *
 * A file counts as changed when its size, modified time or inode differ. Each cache checks that itself, so
 * an edit the folder watcher misses still shows on reload; the watcher only makes the sidebar notice sooner.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { promisify } = require('util');
const site = require('./site');

const stampOf = (stat) => `${stat.size}:${stat.mtimeMs}:${stat.ino}`;

/* ---------- Settings ---------- */

/**
 * Returns a function that reads mada.json: the same object while the file is unchanged, null when it does
 * not exist, and the same error again while it stays broken. It still looks at the file on every call, so
 * a new password applies on the next request.
 */
function settingsReader(root) {
  const file = path.join(root, site.SETTINGS_FILE);
  let stamp = null;
  let value = null;
  let error = null;
  const missing = (err) => err.code === 'ENOENT' || err.code === 'ENOTDIR';
  return () => {
    let stat;
    try {
      stat = fs.statSync(file);
    } catch (err) {
      if (!missing(err)) throw err;
      stamp = null;
      return null;
    }
    const next = stampOf(stat);
    if (next !== stamp) {
      let text;
      try {
        text = fs.readFileSync(file, 'utf8');
      } catch (err) {
        if (!missing(err)) throw err;
        stamp = null;
        return null;
      }
      stamp = next;
      try {
        value = site.parseSettings(text);
        error = null;
      } catch (err) {
        value = null;
        error = err;
      }
    }
    if (error) throw error;
    return value;
  };
}

/* ---------- Sidebar ---------- */

const MAX_AGE_WATCHED = 30 * 1000; // a safety net for changes the watcher misses (network drives, big checkouts)
const MAX_AGE_UNWATCHED = 1000; // with no watcher, rebuilt at most once a second, so edits still show on reload

/**
 * The sidebar (docs.json) for the given settings, rebuilt only when something may have changed: a change
 * event from `watcher` (lib/live.js), other settings, or age. get() returns { scan, body, encoded }:
 * buildManifest's result, the JSON bytes, and a Map for their compressed copies.
 */
function sidebarCache(root, watcher, warn) {
  const maxAge = watcher.enabled ? MAX_AGE_WATCHED : MAX_AGE_UNWATCHED;
  let current = null;
  let stale = true;
  let metas = new Map(); // file -> { stamp, meta }
  if (watcher.enabled) watcher.onChange(() => { stale = true; });

  function build(settings) {
    const seen = new Map();
    const readMeta = (file) => {
      const stamp = stampOf(fs.statSync(file));
      let entry = metas.get(file);
      if (!entry || entry.stamp !== stamp) entry = { stamp, meta: site.readMeta(file) };
      seen.set(file, entry);
      return entry.meta;
    };
    const scan = site.buildManifest(root, settings, warn, { readMeta });
    metas = seen; // forgets files that are gone
    const nav = JSON.stringify([scan.manifest.nav, scan.manifest.hidden]);
    // The viewer puts buildId into page addresses. Keeping it while the sidebar stays the same lets browsers
    // reuse the pages they have; they still ask the server whether each one changed (see sendFile).
    if (current && current.nav === nav) scan.manifest.buildId = current.scan.manifest.buildId;
    return { settings, scan, nav, body: Buffer.from(JSON.stringify(scan.manifest)), encoded: new Map(), builtAt: Date.now() };
  }

  return {
    get(settings) {
      if (stale || !current || current.settings !== settings || Date.now() - current.builtAt > maxAge) {
        stale = false; // a change reported after this point marks it stale again
        try {
          current = build(settings);
        } catch (err) {
          stale = true;
          throw err;
        }
      }
      return current;
    },
  };
}

/* ---------- Compression ---------- */

const MIN_SIZE = 1024; // smaller responses gain little
const MAX_SIZE = 4 * 1024 * 1024; // larger files are sent as they are
const CACHE_BYTES = 64 * 1024 * 1024; // compressed copies of files kept in memory, at most
const BROTLI_QUALITY = 5; // close to the best size at a fraction of the time of the maximum (11)

const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);
const brotliOptions = { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY } };

/** Whether responses of this Content-Type are worth compressing. */
function compressible(type) {
  return /^(?:text\/|application\/json|image\/svg\+xml)/.test(String(type || ''));
}

/** Whether a body or file of `size` bytes and `type` may be sent compressed, depending on the reader. */
function mayCompress(type, size) {
  return compressible(type) && size >= MIN_SIZE && size <= MAX_SIZE;
}

/** The encoding to send, from the request's Accept-Encoding: 'br', 'gzip' or null. */
function pickEncoding(req) {
  const accepted = new Map();
  for (const part of String(req.headers['accept-encoding'] || '').split(',')) {
    const [name, ...params] = part.trim().toLowerCase().split(';');
    const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    accepted.set(name, q ? Number(q.slice(2)) : 1);
  }
  if (accepted.get('br') > 0) return 'br';
  if (accepted.get('gzip') > 0) return 'gzip';
  return null;
}

function compressSync(buf, encoding) {
  return encoding === 'br' ? zlib.brotliCompressSync(buf, brotliOptions) : zlib.gzipSync(buf);
}

/**
 * Compressed copies of files, kept while the file's stamp is unchanged. Readers asking for the same file at
 * the same time share one compression. Past CACHE_BYTES the copies used least recently are dropped.
 */
function compressedFiles(limit = CACHE_BYTES) {
  const entries = new Map(); // `${encoding}:${file}` -> { stamp, size, data: Promise<Buffer> }
  let total = 0;
  const drop = (key) => {
    const entry = entries.get(key);
    if (!entry) return;
    total -= entry.size;
    entries.delete(key);
  };
  return {
    /** The bytes of `file` (as of `stat`) compressed with `encoding`, as a promise. */
    get(file, stat, encoding) {
      const key = `${encoding}:${file}`;
      const stamp = stampOf(stat);
      let entry = entries.get(key);
      if (entry && entry.stamp === stamp) {
        entries.delete(key); // move to the end: used most recently
        entries.set(key, entry);
        return entry.data;
      }
      drop(key);
      entry = { stamp, size: 0 };
      entry.data = fs.promises.readFile(file)
        .then((buf) => (encoding === 'br' ? brotli(buf, brotliOptions) : gzip(buf)))
        .then((out) => {
          if (entries.get(key) === entry) {
            entry.size = out.length;
            total += out.length;
            for (const k of entries.keys()) {
              if (total <= limit) break;
              drop(k);
            }
          }
          return out;
        });
      entry.data.catch(() => { if (entries.get(key) === entry) entries.delete(key); });
      entries.set(key, entry);
      return entry.data;
    },
  };
}

module.exports = {
  settingsReader,
  sidebarCache,
  compressible,
  mayCompress,
  pickEncoding,
  compressSync,
  compressedFiles,
};
