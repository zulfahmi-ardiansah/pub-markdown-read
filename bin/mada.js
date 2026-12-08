#!/usr/bin/env node
/*
 * mada: serve a folder of Markdown as a documentation site, or build it into a static one.
 *
 *   mada [folder] [--port 3000] [--host 127.0.0.1] [--open] [--publish]
 *   mada build [folder] [--out dist] [--publish]
 *
 * The viewer (serve/) is served as is; config.json, docs.json and robots.txt are generated from the
 * folder on every request, so new or renamed pages appear on reload. While serving, the folder is
 * watched and open pages are told when it changes (lib/live.js). Only Markdown and media files of
 * the folder are reachable (see isPublicFile in lib/site.js); hidden files never are.
 * Search engines are asked to stay away unless --publish (or "indexing": true) says otherwise.
 * No dependencies: Node's own http, fs and path.
 */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const site = require('../lib/site');
const live = require('../lib/live');
const pkg = require('../package.json');

const VIEWER_DIR = path.join(__dirname, '..', 'serve');
const BUILD_MARK = '.mada-build';

const HELP = `mada ${pkg.version}: serve a folder of Markdown as a documentation site.

Usage
  mada [folder] [options]          serve the folder (default: the current folder)
  mada build [folder] [--out dir]  write a static site (default: ./dist)

Options
  -p, --port <n>    port to listen on (default: 3000)
      --host <h>    address to listen on (default: 127.0.0.1, this computer only;
                    use 0.0.0.0 to make it reachable from other devices)
  -o, --open        open the site in the browser
      --out <dir>   output folder for "mada build"
      --publish     let search engines index the site (default: ask them not to)
      --sidebar-labels <title|filename>
                    sidebar text: page titles (default) or file and folder names;
                    overrides "sidebarLabels" in mada.json
  -h, --help        show this help
  -v, --version     show the version

Settings are read from mada.json in the folder (all optional). While serving, open pages
offer a refresh when files in the folder change.

Examples
  mada .                     serve the current folder on http://localhost:3000
  mada docs --port 80        serve ./docs on port 80
  mada build docs --out site write ./docs as a static site to ./site
  mada build docs --publish  build a site that search engines may index
  mada . --sidebar-labels filename
                             serve, showing file and folder names in the sidebar`;

/* ---------- Arguments ---------- */

/* "1 page", "2 pages". */
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function fail(message) {
  console.error(`mada: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const opts = { command: 'serve', folder: '.', port: 3000, host: '127.0.0.1', open: false, out: 'dist' };
  // Settings given on the command line; they take precedence over the folder's mada.json.
  opts.overrides = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    let arg = argv[i];
    let value;
    const eq = arg.match(/^(--[^=]+)=(.*)$/);
    if (eq) { arg = eq[1]; value = eq[2]; }
    const takeValue = () => {
      if (value !== undefined) return value;
      const next = argv[++i];
      if (next === undefined || next.startsWith('-')) fail(`${arg} needs a value.`);
      return next;
    };
    switch (arg) {
      case '-h': case '--help': console.log(HELP); process.exit(0); break;
      case '-v': case '--version': console.log(pkg.version); process.exit(0); break;
      case '-p': case '--port': opts.port = takeValue(); break;
      case '--host': opts.host = takeValue(); break;
      case '-o': case '--open': opts.open = true; break;
      case '--out': opts.out = takeValue(); break;
      case '--publish': opts.overrides.indexing = true; break;
      case '--sidebar-labels': {
        const mode = takeValue();
        if (!site.SIDEBAR_LABELS.includes(mode)) fail(`--sidebar-labels must be ${site.SIDEBAR_LABELS.join(' or ')}.`);
        opts.overrides.sidebarLabels = mode;
        break;
      }
      default:
        if (arg.startsWith('-')) fail(`unknown option ${arg}. See mada --help.`);
        positional.push(arg);
    }
  }
  if (positional[0] === 'build') { opts.command = 'build'; positional.shift(); }
  if (positional.length > 1) fail(`expected one folder, got: ${positional.join(' ')}`);
  if (positional[0]) opts.folder = positional[0];

  const port = Number(opts.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) fail(`invalid port "${opts.port}".`);
  opts.port = port;
  return opts;
}

/* The folder to publish, checked once at start. */
function resolveRoot(folder) {
  const root = path.resolve(folder);
  let stat;
  try { stat = fs.statSync(root); } catch (err) { fail(`folder not found: ${root}`); }
  if (!stat.isDirectory()) fail(`not a folder: ${root}`);
  return root;
}

/* mada.json with the command-line settings applied on top. */
function readSettingsOrExit(root, overrides) {
  try { return { ...site.loadSettings(root), ...overrides }; } catch (err) { fail(`${err.message} (in ${root})`); }
}

/* ---------- Serve ---------- */

const BASE_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-cache', // always revalidate, so edits show up on reload
};
/* Files of the folder are data, never pages: an SVG or HTML-ish file opened directly cannot run script. */
const CONTENT_CSP = "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox";

function send(req, res, status, body, headers) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
  res.writeHead(status, { ...headers, 'Content-Length': buf.length });
  res.end(req.method === 'HEAD' ? undefined : buf);
}

function sendJson(req, res, data, headers) {
  send(req, res, 200, JSON.stringify(data), { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
}

function sendFile(req, res, file, type, headers) {
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) return send(req, res, 404, 'Not found', { ...headers, 'Content-Type': 'text/plain; charset=utf-8' });
    const modified = stat.mtime.toUTCString();
    const since = req.headers['if-modified-since'];
    if (since && Date.parse(since) >= Math.floor(stat.mtimeMs / 1000) * 1000) {
      res.writeHead(304, { ...headers, 'Last-Modified': modified });
      return res.end();
    }
    res.writeHead(200, { ...headers, 'Content-Type': type, 'Content-Length': stat.size, 'Last-Modified': modified });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
}

function createHandler(root, overrides, watcher) {
  return (req, res) => {
    const text = { ...BASE_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' };
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return send(req, res, 405, 'Method not allowed', { ...text, Allow: 'GET, HEAD' });
    }
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch (err) {
      return send(req, res, 400, 'Bad request', text);
    }

    // Settings are re-read on every request, so edits to mada.json apply on reload. A broken file fails
    // only config.json; everything else still loads, so the viewer can show the error on its own screen.
    let settings = { ...overrides };
    let settingsError = null;
    try {
      settings = { ...site.loadSettings(root), ...overrides };
    } catch (err) {
      settingsError = err.message;
    }
    if (settingsError && pathname === '/config.json') return send(req, res, 500, settingsError, text);
    const headers = { ...BASE_HEADERS };
    if (!site.isIndexed(settings)) headers['X-Robots-Tag'] = 'noindex, nofollow';

    if (pathname === '/' || pathname === '/index.html') {
      return sendFile(req, res, path.join(VIEWER_DIR, 'index.html'), site.VIEWER_TYPES['.html'], {
        ...headers,
        'Content-Security-Policy': "frame-ancestors 'none'", // the rest of the policy is in index.html
      });
    }
    if (pathname === '/config.json') {
      return sendJson(req, res, { ...site.viewerConfig(settings, root), liveReload: watcher.enabled }, headers);
    }
    if (pathname === live.LIVE_PATH && watcher.enabled) return watcher.connect(req, res, headers);
    if (pathname === '/docs.json') {
      const { manifest } = site.buildManifest(root, settings, (msg) => console.warn(`mada: ${msg}`));
      return sendJson(req, res, manifest, headers);
    }
    if (pathname === '/robots.txt') return send(req, res, 200, site.robotsTxt(settings), { ...headers, ...text });

    if (pathname.startsWith('/assets/')) {
      const file = site.safeResolve(path.join(VIEWER_DIR, 'assets'), pathname.slice('/assets/'.length));
      const type = file && site.VIEWER_TYPES[path.extname(file).toLowerCase()];
      if (type) return sendFile(req, res, file, type, headers);
    }
    if (pathname.startsWith(`/${site.DOCS_PREFIX}`)) {
      const rel = pathname.slice(site.DOCS_PREFIX.length + 1);
      const file = site.isPublicFile(rel) && site.safeResolve(root, rel);
      if (file) {
        const type = site.CONTENT_TYPES[path.extname(file).toLowerCase()];
        return sendFile(req, res, file, type, { ...headers, 'Content-Security-Policy': CONTENT_CSP });
      }
    }
    return send(req, res, 404, 'Not found', text);
  };
}

/* Addresses to print: localhost, plus this machine's network addresses when listening on all of them. */
function urlsFor(host, port) {
  const suffix = port === 80 ? '' : `:${port}`;
  const wildcard = host === '0.0.0.0' || host === '::';
  const local = wildcard || host === '127.0.0.1' || host === '::1' ? 'localhost' : host;
  const urls = [`http://${local.includes(':') ? `[${local}]` : local}${suffix}/`];
  if (wildcard) {
    for (const list of Object.values(os.networkInterfaces())) {
      for (const a of list || []) {
        if (a.family === 'IPv4' && !a.internal) urls.push(`http://${a.address}${suffix}/`);
      }
    }
  }
  return urls;
}

function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : process.platform === 'darwin' ? ['open', [url]]
    : ['xdg-open', [url]];
  try {
    spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  } catch (err) {
    // Opening the browser is a convenience; the URL is printed either way.
  }
}

function serve(opts) {
  const root = resolveRoot(opts.folder);
  const settings = readSettingsOrExit(root, opts.overrides);
  const scan = site.buildManifest(root, settings, (msg) => console.warn(`mada: ${msg}`));

  const watcher = live.watchFolder(root);
  const server = http.createServer(createHandler(root, opts.overrides, watcher));
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') fail(`port ${opts.port} is already in use. Try --port ${opts.port + 1}.`);
    if (err.code === 'EACCES') fail(`no permission to use port ${opts.port}. Ports below 1024 usually need admin rights.`);
    fail(err.message);
  });
  server.listen(opts.port, opts.host, () => {
    const port = server.address().port;
    const urls = urlsFor(opts.host, port);
    console.log(`\n  mada is serving ${root}\n`);
    urls.forEach((u, i) => console.log(`  ${i === 0 ? 'Local:  ' : 'Network:'} ${u}`));
    console.log(`\n  ${count(scan.pageCount, 'page')}, ${count(scan.folderCount, 'folder')}, languages ${scan.langs.join(', ')}`);
    if (!scan.pageCount) console.log('  No .md files found yet; add some and reload.');
    console.log(watcher.enabled
      ? '  Watching for changes: open pages offer a refresh when files change.'
      : `  Not watching for changes (${watcher.reason}); reload the page to see edits.`);
    console.log(`  ${indexingNote(settings)}`);
    console.log('  Press Ctrl+C to stop.\n');
    if (opts.open) openBrowser(urls[0]);
  });
}

/* One line on whether search engines may index the site. */
function indexingNote(settings) {
  return site.isIndexed(settings)
    ? 'Search engines may index this site.'
    : 'Search engines are asked not to index this site. Add --publish to allow it.';
}

/* ---------- Build ---------- */

/* Copies the folder's public files (Markdown and media) into `dest`, skipping `exclude` (the output). */
function copyContent(srcDir, destDir, rel, exclude) {
  let count = 0;
  for (const e of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const src = path.join(srcDir, e.name);
    const relPath = rel + e.name;
    if (src === exclude) continue;
    if (e.isDirectory()) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      count += copyContent(src, path.join(destDir, e.name), `${relPath}/`, exclude);
    } else if (e.isFile() && site.isPublicFile(relPath)) {
      fs.mkdirSync(destDir, { recursive: true });
      fs.copyFileSync(src, path.join(destDir, e.name));
      count++;
    }
  }
  return count;
}

function build(opts) {
  const root = resolveRoot(opts.folder);
  const out = path.resolve(opts.out);
  if (out === root || root.startsWith(out + path.sep)) fail('the output folder cannot be the docs folder or contain it.');

  // Only a folder this command made earlier (or an empty one) is replaced.
  if (fs.existsSync(out)) {
    const entries = fs.readdirSync(out);
    if (entries.length && !entries.includes(BUILD_MARK)) {
      fail(`${out} is not empty and was not made by mada build. Choose another --out folder.`);
    }
    fs.rmSync(out, { recursive: true, force: true });
  }

  const settings = readSettingsOrExit(root, opts.overrides);
  const scan = site.buildManifest(root, settings, (msg) => console.warn(`mada: ${msg}`));

  fs.mkdirSync(path.join(out, 'assets'), { recursive: true });
  // A static host sends no X-Robots-Tag, so the noindex goes into the page itself, where crawlers that
  // do not run scripts still see it. (The viewer adds the same tag at runtime; see applyConfig.)
  let html = fs.readFileSync(path.join(VIEWER_DIR, 'index.html'), 'utf8');
  if (!site.isIndexed(settings)) html = html.replace('<title>', '<meta name="robots" content="noindex, nofollow">\n<title>');
  fs.writeFileSync(path.join(out, 'index.html'), html);
  for (const name of fs.readdirSync(path.join(VIEWER_DIR, 'assets'))) {
    fs.copyFileSync(path.join(VIEWER_DIR, 'assets', name), path.join(out, 'assets', name));
  }
  fs.writeFileSync(path.join(out, 'config.json'), JSON.stringify(site.viewerConfig(settings, root), null, 2) + '\n');
  fs.writeFileSync(path.join(out, 'docs.json'), JSON.stringify(scan.manifest, null, 2) + '\n');
  fs.writeFileSync(path.join(out, 'robots.txt'), site.robotsTxt(settings));
  const files = copyContent(root, path.join(out, site.DOCS_PREFIX), '', out);
  fs.writeFileSync(path.join(out, BUILD_MARK), `Made by mada build. The whole folder is replaced on the next build.\n`);

  console.log(`\n  Built ${out}`);
  console.log(`  ${count(scan.pageCount, 'page')}, ${count(files, 'file')} copied, languages ${scan.langs.join(', ')}`);
  console.log(`  ${indexingNote(settings)}`);
  console.log('  Upload the folder to any static host; the site must be served over http(s), not opened as a file.\n');
}

/* ---------- Main ---------- */

const opts = parseArgs(process.argv.slice(2));
if (opts.command === 'build') build(opts);
else serve(opts);
