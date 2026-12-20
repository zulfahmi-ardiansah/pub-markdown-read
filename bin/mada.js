#!/usr/bin/env node
/*
 * mada: serve a folder of Markdown as a documentation site, or build it into a static one.
 *
 *   mada [folder] [--port 3000] [--host 127.0.0.1] [--open] [--publish] [--password] [--detach]
 *   mada build [folder] [--out dist] [--publish]
 *   mada ps | mada stop [folder] [--all]
 *
 * The viewer (serve/) is served as is; config.json, docs.json and robots.txt are generated from the
 * folder, so new or renamed pages appear on reload. While serving, the folder is watched and open pages
 * are told when it changes (lib/live.js). Settings, the sidebar and compressed copies of text files are
 * kept in memory until their files change (lib/cache.js). Only Markdown and media files of
 * the folder are reachable (see isPublicFile in lib/site.js); hidden files never are.
 * Search engines are asked to stay away unless --publish (or "indexing": true) says otherwise.
 * With a password in mada.json, every request needs a signed-in session (lib/auth.js).
 * AI assistants can search and read the pages at /mcp, behind the same password (lib/mcp.js).
 * --detach starts the server as a separate process and returns; lib/background.js keeps track of it.
 * No dependencies: Node's own http, fs and path.
 */
'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const site = require('../lib/site');
const live = require('../lib/live');
const auth = require('../lib/auth');
const cache = require('../lib/cache');
const background = require('../lib/background');
const mcp = require('../lib/mcp');
const pkg = require('../package.json');

const VIEWER_DIR = path.join(__dirname, '..', 'serve');
const BUILD_MARK = '.mada-build';

const HELP = `mada ${pkg.version}: serve a folder of Markdown as a documentation site.

Usage
  mada [folder] [options]          serve the folder (default: the current folder)
  mada build [folder] [--out dir]  write a static site (default: ./dist)
  mada ps                          list the sites running in the background, with their CPU and RAM use
  mada stop [folder]               stop the background site of the folder (default: the
                                   current folder); --all stops every one

Options
  -p, --port <n>    port to listen on (default: 3000); overrides "port" in mada.json
      --host <h>    address to listen on (default: 127.0.0.1, this computer only;
                    use 0.0.0.0 to make it reachable from other devices)
      --allowed-host <name>
                    also answer requests made to this host name, such as docs.example.com
                    behind a reverse proxy (repeatable; localhost and IP addresses always work)
  -o, --open        open the site in the browser
  -d, --detach      run in the background and return to the prompt; stop it with
                    "mada stop [folder]" or by ending its process
      --out <dir>   output folder for "mada build"
      --all         with "mada stop": stop every site running in the background
      --publish     let search engines index the site (default: ask them not to)
      --password    ask for a password (typing is hidden) and require it to open the site;
                    its hash is saved in mada.json, so later runs stay protected
      --remove-password
                    remove the saved password from mada.json
      --no-password ignore the saved password for this run only (serve or build)
      --name <text> site name in the sidebar, the browser tab and the sign-in page;
                    overrides "name" in mada.json
      --favicon <path|url>
                    browser tab icon: an image in the folder or an https:// address;
                    overrides "favicon" in mada.json
      --sidebar-labels <title|filename>
                    sidebar text: page titles (default) or file and folder names;
                    overrides "sidebarLabels" in mada.json
      --mermaid-addons <list>
                    extra Mermaid features, comma-separated: elk, tidy-tree (layouts),
                    zenuml (diagram), logos, mdi (icon packs); each loads only on pages
                    that use it; overrides "mermaidAddons" in mada.json
      --nowrap-columns <list>
                    table columns that stay on one line, by header text, comma-separated
                    (case ignored); overrides "nowrapColumns" in mada.json
      --no-live-reload
                    don't offer open pages a refresh when files in the folder change;
                    overrides "liveReload" in mada.json
      --no-paragraph-subtitle
                    keep the first paragraph in the page instead of showing it under the
                    title; overrides "subtitleFromParagraph" in mada.json
  -h, --help        show this help
  -v, --version     show the version

Settings are read from mada.json in the folder (all optional). While serving, open pages
offer a refresh when files in the folder change. AI assistants can search the site over
MCP at /mcp on the same port.

Examples
  mada .                     serve the current folder on http://localhost:3000
  mada docs --port 80        serve ./docs on port 80
  mada docs -d               serve ./docs in the background; "mada stop docs" ends it
  mada build docs --out site write ./docs as a static site to ./site
  mada build docs --publish  build a site that search engines may index
  mada docs --password       ask for a password, then serve ./docs behind it
  mada docs --remove-password
                             remove the password, then serve ./docs openly
  mada . --sidebar-labels filename
                             serve, showing file and folder names in the sidebar
  mada docs --name "Team Handbook"
                             serve ./docs under the name "Team Handbook"
  mada docs --favicon img/icon.png
                             serve ./docs with ./docs/img/icon.png as the tab icon
  mada docs --mermaid-addons elk,logos
                             serve ./docs with ELK diagram layout and the logos icons`;

/* ---------- Arguments ---------- */

/* "1 page", "2 pages". */
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function fail(message) {
  console.error(`mada: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const opts = {
    command: 'serve', folder: '.', port: undefined, host: '127.0.0.1', open: false, out: 'dist',
    password: false, removePassword: false, noPassword: false, allowedHosts: [], detach: false, all: false,
  };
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
    // Options that are switched on by their name alone refuse a value, so a typo fails loudly.
    const flag = () => {
      if (value !== undefined) fail(`${arg} takes no value.`);
      return true;
    };
    switch (arg) {
      case '-h': case '--help': console.log(HELP); process.exit(0); break;
      case '-v': case '--version': console.log(pkg.version); process.exit(0); break;
      case '-p': case '--port': {
        const value = takeValue();
        opts.port = parsePort(value);
        if (opts.port === undefined) fail(`invalid port "${value}".`);
        break;
      }
      case '--host': opts.host = takeValue(); break;
      case '--allowed-host': opts.allowedHosts.push(takeValue().toLowerCase()); break;
      case '-o': case '--open': opts.open = flag(); break;
      case '-d': case '--detach': opts.detach = flag(); break;
      case '--all': opts.all = flag(); break;
      case '--out': opts.out = takeValue(); break;
      case '--publish': opts.overrides.indexing = flag(); break;
      case '--password':
        // Never a value on the command line, where shell history and the process list would keep it.
        if (value !== undefined) fail('--password takes no value; mada asks for the password instead.');
        opts.password = true;
        break;
      case '--remove-password': opts.removePassword = flag(); break;
      case '--no-password': opts.noPassword = flag(); break;
      case '--name': {
        const name = takeValue().trim();
        if (!name) fail('--name needs some text.');
        opts.overrides.name = name;
        opts.overrides.shortName = undefined; // it would hide the new name in the sidebar
        break;
      }
      case '--favicon': opts.overrides.favicon = takeValue(); break;
      case '--sidebar-labels': {
        const mode = takeValue();
        if (!site.SIDEBAR_LABELS.includes(mode)) fail(`--sidebar-labels must be ${site.SIDEBAR_LABELS.join(' or ')}.`);
        opts.overrides.sidebarLabels = mode;
        break;
      }
      case '--no-live-reload': opts.overrides.liveReload = !flag(); break;
      case '--no-paragraph-subtitle': opts.overrides.subtitleFromParagraph = !flag(); break;
      case '--mermaid-addons': {
        // An empty list ("") switches off add-ons named in mada.json for this run.
        const list = takeValue();
        opts.overrides.mermaidAddons = site.resolveMermaidAddons({ mermaidAddons: list }, (msg) => fail(`--mermaid-addons: ${msg}`));
        break;
      }
      case '--nowrap-columns': {
        // An empty list ("") switches off columns named in mada.json for this run.
        opts.overrides.nowrapColumns = site.resolveNowrapColumns({ nowrapColumns: takeValue() });
        break;
      }
      default:
        if (arg.startsWith('-')) fail(`unknown option ${arg}. See mada --help.`);
        positional.push(arg);
    }
  }
  if (['build', 'stop', 'ps'].includes(positional[0])) opts.command = positional.shift();
  if (opts.detach && opts.command !== 'serve') fail(`--detach runs a served site in the background; it does not apply to "mada ${opts.command}".`);
  if (opts.all && opts.command !== 'stop') fail('--all goes with "mada stop".');
  if (opts.command === 'ps' && positional.length) fail('"mada ps" takes no folder.');
  if ([opts.password, opts.removePassword, opts.noPassword].filter(Boolean).length > 1) {
    fail('use only one of --password, --remove-password and --no-password.');
  }
  if (opts.password && opts.command === 'build') {
    fail('--password protects a served site; a static site cannot check a password. See mada --help.');
  }
  // --no-password: this run behaves as if mada.json had no password.
  if (opts.noPassword) opts.overrides.password = undefined;
  if (positional.length > 1) fail(`expected one folder, got: ${positional.join(' ')}`);
  if (positional[0]) opts.folder = positional[0];

  return opts;
}

const DEFAULT_PORT = 3000;

/* A port given as a number or as digits in text; undefined when it is not one. 0 lets the system pick. */
function parsePort(value) {
  const port = /^\d+$/.test(String(value)) ? Number(value) : NaN;
  return port <= 65535 ? port : undefined;
}

/* The port to listen on: --port, then "port" in mada.json, then the default. */
function resolvePort(opts, settings) {
  if (opts.port !== undefined) return opts.port;
  const value = settings.port;
  if (value === undefined || value === null || value === '') return DEFAULT_PORT;
  const port = parsePort(value);
  if (port === undefined) fail(`invalid "port" in mada.json: ${JSON.stringify(value)}. Use a number from 0 to 65535.`);
  return port;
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
  let settings;
  try { settings = { ...site.loadSettings(root), ...overrides }; } catch (err) { fail(`${err.message} (in ${root})`); }
  if (settings.password !== undefined && !auth.isHash(settings.password)) fail(PASSWORD_NOT_HASH);
  checkFavicon(root, overrides.favicon);
  site.resolveMermaidAddons(settings, (msg) => console.warn(`mada: ${msg}`)); // a typo is reported now
  return settings;
}

/* --favicon names a file in the folder, like "favicon" in mada.json; a typo should fail now, not as a blank tab icon. */
function checkFavicon(root, value) {
  if (value === undefined) return;
  if (/^https:\/\//i.test(value)) return;
  if (/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(value)) fail('--favicon takes a path inside the folder or an https:// address.');
  if (!site.resolvePublicFile(root, value.replace(/^\.\//, ''))) fail(`--favicon: no file "${value}" in ${root}. The path is relative to the folder being served.`);
}

/*
 * Host names this server answers to. A web page can point its own domain at 127.0.0.1 (DNS rebinding) and
 * then read a local site through the visitor's browser; the request still says the page's domain in Host.
 * So only names that cannot belong to someone else are answered: localhost, IP addresses, this machine's
 * own name, and those given with --allowed-host.
 */
function hostChecker(allowedHosts) {
  const machine = os.hostname().toLowerCase();
  const allowed = new Set([...allowedHosts, machine, `${machine}.local`]);
  const reported = new Set();
  return (hostHeader) => {
    if (!hostHeader) return true; // HTTP/1.0 clients send none; browsers always do
    const host = String(hostHeader).toLowerCase();
    const name = host.startsWith('[') ? host.slice(1, host.indexOf(']')) : host.replace(/:\d*$/, '');
    if (name === 'localhost' || name.endsWith('.localhost') || net.isIP(name) || allowed.has(name)) return true;
    if (!reported.has(name) && reported.size < 20) {
      reported.add(name);
      console.warn(`mada: refused a request for the host name "${name}". If it is yours, add --allowed-host ${name}.`);
    }
    return false;
  };
}

const PASSWORD_NOT_HASH = '"password" in mada.json is not a hash made by mada. Set it with: mada <folder> --password';

/* ---------- Serve ---------- */

const BASE_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-cache', // always revalidate, so edits show up on reload
};
/* A protected site's responses may be kept by the reader's browser, never by a shared cache. */
const PROTECTED_CACHE = 'private, no-cache';
/* Files of the folder are data, never pages: an SVG or HTML-ish file opened directly cannot run script. */
const CONTENT_CSP = "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox";

/* Sends `body`, compressed when the reader accepts it and it is big enough to gain. `encoded` (a Map) keeps
   the compressed copies of a body that is sent again and again, such as docs.json. */
function send(req, res, status, body, headers, encoded) {
  let buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
  const out = { ...headers };
  if (cache.mayCompress(out['Content-Type'], buf.length)) {
    out.Vary = 'Accept-Encoding';
    const encoding = cache.pickEncoding(req);
    if (encoding) {
      let data = encoded && encoded.get(encoding);
      if (!data) {
        data = cache.compressSync(buf, encoding);
        if (encoded) encoded.set(encoding, data);
      }
      buf = data;
      out['Content-Encoding'] = encoding;
    }
  }
  res.writeHead(status, { ...out, 'Content-Length': buf.length });
  res.end(req.method === 'HEAD' ? undefined : buf);
}

function sendJson(req, res, data, headers) {
  send(req, res, 200, JSON.stringify(data), { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
}

const compressedFiles = cache.compressedFiles();

/* Whether the reader's copy, named by If-None-Match or dated by If-Modified-Since, is still current. */
function isFresh(req, etag, stat) {
  const match = req.headers['if-none-match'];
  if (match !== undefined) {
    const bare = (tag) => tag.trim().replace(/^W\//, '');
    return match === '*' || match.split(',').some((tag) => bare(tag) === bare(etag));
  }
  // Dates have whole seconds, so an edit within the same second as the reader's copy would go unseen; the
  // ETag above has no such gap, and browsers send it whenever the response had one.
  const since = req.headers['if-modified-since'];
  return Boolean(since) && Date.parse(since) >= Math.floor(stat.mtimeMs / 1000) * 1000;
}

function sendFile(req, res, file, type, headers) {
  fs.stat(file, (err, stat) => {
    const notFound = () => send(req, res, 404, 'Not found', { ...headers, 'Content-Type': 'text/plain; charset=utf-8' });
    if (err || !stat.isFile()) return notFound();
    const etag = `W/"${stat.size.toString(36)}-${stat.mtimeMs.toString(36)}"`;
    const out = { ...headers, 'Last-Modified': stat.mtime.toUTCString(), ETag: etag };
    const compress = cache.mayCompress(type, stat.size);
    if (compress) out.Vary = 'Accept-Encoding';
    if (isFresh(req, etag, stat)) {
      res.writeHead(304, out);
      return res.end();
    }
    out['Content-Type'] = type;
    const encoding = compress && cache.pickEncoding(req);
    if (encoding) {
      return compressedFiles.get(file, stat, encoding).then((data) => {
        res.writeHead(200, { ...out, 'Content-Encoding': encoding, 'Content-Length': data.length });
        res.end(req.method === 'HEAD' ? undefined : data);
      }, notFound); // gone between the stat and the read
    }
    res.writeHead(200, { ...out, 'Content-Length': stat.size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  });
}

/* Whether open pages are told about changes. The folder is watched either way, which keeps the sidebar fresh. */
function offersRefresh(settings, watcher) {
  return watcher.enabled && settings.liveReload !== false;
}

function createHandler(root, opts, watcher, sidebar, initialSettings) {
  const { overrides } = opts;
  const gate = auth.createGate();
  const hostAllowed = hostChecker(opts.allowedHosts);
  const assistants = mcp.createServer(root, sidebar, (settings) => settings.name || path.basename(root));
  const readSettings = cache.settingsReader(root);
  let lastGood = initialSettings; // the settings of the last mada.json that could be read
  let lastRead; // the parsed mada.json behind lastGood: the same object while the file is unchanged
  let vanished = false;
  return (req, res) => {
    const text = { ...BASE_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' };
    if (!hostAllowed(req.headers.host)) {
      return send(req, res, 421, 'mada: this site is not served under that host name. See --allowed-host in mada --help.', text);
    }
    const readOnly = req.method === 'GET' || req.method === 'HEAD';
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch (err) {
      return send(req, res, 400, 'Bad request', text);
    }

    // Settings are checked on every request (and parsed again only when mada.json changed), so edits apply
    // on reload. A broken file fails only config.json, so the viewer can show the error on its own screen;
    // everything else runs on the last settings that could be read. That keeps a password in force while
    // its file is being edited. The settings object stays the same while the file does, which is what
    // tells the sidebar cache it may keep its copy.
    let settings = lastGood;
    let settingsError = null;
    try {
      const read = readSettings(); // null when mada.json does not exist
      if (read === null && lastGood.password) {
        // mada.json is gone while a password is in force: an editor saving by delete-and-rename, or a
        // deletion. Keep the password until the file is back (or mada restarts), so the site never opens
        // by accident. To open a site, remove its password with --remove-password.
        if (!vanished) console.warn('mada: mada.json is gone; its password stays in force until the file is back or mada restarts.');
        vanished = true;
      } else {
        if (read !== lastRead) {
          lastRead = read;
          lastGood = { ...read, ...overrides };
        }
        settings = lastGood;
        vanished = false;
      }
    } catch (err) {
      settingsError = err.message;
    }
    // A password value mada cannot check locks the site rather than opening it.
    const hash = settings.password;
    if (hash !== undefined && !auth.isHash(hash)) return send(req, res, 500, `mada: ${PASSWORD_NOT_HASH}`, text);

    const headers = { ...BASE_HEADERS };
    if (hash) headers['Cache-Control'] = PROTECTED_CACHE;
    if (!site.isIndexed(settings)) headers['X-Robots-Tag'] = 'noindex, nofollow';

    if (pathname === '/robots.txt' && readOnly) return send(req, res, 200, site.robotsTxt(settings), { ...headers, ...text });
    if (pathname === mcp.MCP_PATH) {
      return assistants.handle(req, res, { settings, headers, authorize: hash && (() => gate.authorize(req, hash)) });
    }
    const branding = site.brandingPaths(settings); // the sign-in page shows the logo before sign-in
    if (hash && !branding.includes(pathname) && gate.intercept(req, res, pathname, { hash, settings, root, headers })) return;
    if (!readOnly) return send(req, res, 405, 'Method not allowed', { ...text, Allow: 'GET, HEAD' });
    if (settingsError && pathname === '/config.json') return send(req, res, 500, settingsError, text);

    if (pathname === '/' || pathname === '/index.html') {
      return sendFile(req, res, path.join(VIEWER_DIR, 'index.html'), site.VIEWER_TYPES['.html'], {
        ...headers,
        'Content-Security-Policy': "frame-ancestors 'none'", // the rest of the policy is in index.html
      });
    }
    if (pathname === '/config.json') {
      return sendJson(req, res, { ...site.viewerConfig(settings, root), liveReload: offersRefresh(settings, watcher) }, headers);
    }
    if (pathname === live.LIVE_PATH && offersRefresh(settings, watcher)) return watcher.connect(req, res, headers);
    if (pathname === '/docs.json') {
      const { body, encoded } = sidebar.get(settings);
      return send(req, res, 200, body, { ...headers, 'Content-Type': 'application/json; charset=utf-8' }, encoded);
    }

    if (pathname.startsWith('/assets/')) {
      const file = site.safeResolve(path.join(VIEWER_DIR, 'assets'), pathname.slice('/assets/'.length));
      const type = file && site.VIEWER_TYPES[path.extname(file).toLowerCase()];
      if (type) return sendFile(req, res, file, type, headers);
    }
    if (pathname.startsWith(`/${site.DOCS_PREFIX}`)) {
      const rel = pathname.slice(site.DOCS_PREFIX.length + 1);
      const offered = path.extname(rel).toLowerCase() in site.DOWNLOAD_TYPES;
      const download = offered && site.resolveDownload(root, rel, sidebar.get(settings).scan.downloads);
      if (download) {
        return sendFile(req, res, download, site.DOWNLOAD_TYPES[path.extname(download).toLowerCase()], {
          ...headers, 'Content-Disposition': 'attachment', 'Content-Security-Policy': CONTENT_CSP,
        });
      }
      const file = site.resolvePublicFile(root, rel, settings);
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
  const [cmd, args] = process.platform === 'win32' ? [background.system32('cmd.exe'), ['/c', 'start', '', url]]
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
  const listenPort = resolvePort(opts, settings);
  const publicUrl = site.resolveUrl(settings);
  if (publicUrl === null) fail(`invalid "url" in mada.json: ${JSON.stringify(settings.url)}. Use a full address such as "https://example.com/docs/".`);
  const watcher = live.watchFolder(root);
  const sidebar = cache.sidebarCache(root, watcher, (msg) => console.warn(`mada: ${msg}`));
  const { scan } = sidebar.get(settings); // also reads every page once, so the first readers wait less

  const server = http.createServer(createHandler(root, opts, watcher, sidebar, settings));
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') fail(`port ${listenPort} is already in use. Try --port ${listenPort + 1}.`);
    if (err.code === 'EACCES') fail(`no permission to use port ${listenPort}. Ports below 1024 usually need admin rights.`);
    fail(err.message);
  });
  // Started by --detach: the output goes to this log, and the starting mada waits for word that it listens.
  const backgroundLog = process.env[background.LOG_ENV];
  server.listen(listenPort, opts.host, () => {
    const port = server.address().port;
    const urls = urlsFor(opts.host, port);
    console.log(`\n  mada is serving ${root}${backgroundLog ? ' in the background' : ''}\n`);
    urls.forEach((u, i) => console.log(`  ${i === 0 ? 'Local:  ' : 'Network:'} ${u}`));
    console.log(`\n  ${count(scan.pageCount, 'page')}, ${count(scan.folderCount, 'folder')}, languages ${scan.langs.join(', ')}`);
    hiddenNote(scan.hiddenPages);
    if (!scan.pageCount) console.log('  No .md files found yet; add some and reload.');
    if (settings.liveReload === false) console.log('  Live reload is off: reload the page to see edits.');
    else console.log(watcher.enabled
      ? '  Watching for changes: open pages offer a refresh when files change.'
      : `  Not watching for changes (${watcher.reason}); reload the page to see edits.`);
    console.log(`  AI assistants can search it over MCP: ${publicUrl ? `${publicUrl}/` : urls[0]}mcp`);
    console.log(`  ${indexingNote(settings)}`);
    if (settings.password) {
      console.log('  Password protected: readers sign in first.');
      if (!LOOPBACK.has(opts.host)) {
        console.log('  Note: on plain HTTP the password crosses the network unencrypted. Use HTTPS (a reverse');
        console.log('  proxy) when the site is reachable from other machines.');
      }
    }
    if (opts.noPassword) console.log('  Not password protected this time: --no-password was given.');
    if (!backgroundLog) {
      console.log('  Press Ctrl+C to stop.\n');
      if (opts.open) openBrowser(urls[0]);
      return;
    }
    console.log(`\n  Running in the background as process ${process.pid}. Its output goes to:\n  ${backgroundLog}`);
    console.log(`  Stop it with: ${stopCommandFor(opts.folder)}   (mada ps lists every site in the background)\n`);
    runInBackground({ pid: process.pid, folder: root, host: opts.host, port, url: urls[0], log: backgroundLog, started: Date.now() });
  });
}

/* The stop command for a folder as it was typed, quoted when it has spaces. */
function stopCommandFor(folder) {
  if (folder === '.' || folder === './' || folder === '.\\') return 'mada stop';
  return `mada stop ${/[\s"']/.test(folder) ? `"${folder}"` : folder}`;
}

/* The server side of --detach, once it listens: leave a record for mada ps and mada stop, remove it on the
   way out, and tell the starting mada, which then returns to the prompt. */
function runInBackground(info) {
  background.register(info);
  process.on('exit', (code) => {
    background.unregister(info.pid);
    if (code === 0) background.forget(info); // the log is kept only when something went wrong
  });
  // mada stop and kill send SIGTERM; without a handler, Node would end before the 'exit' cleanup above.
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => process.exit(0));
  // The starting mada may have stopped waiting (a slow start); then there is no one left to tell.
  if (process.send && process.connected) {
    process.send({ ready: true, url: info.url }, () => { if (process.connected) process.disconnect(); });
  }
}

/*
 * --detach: starts this same command again as a separate process with its output in a log file, waits until
 * that server listens (or fails), shows what it printed, and returns. The new process is not tied to this
 * terminal, so closing the terminal leaves the site running.
 */
async function detach(opts) {
  resolveRoot(opts.folder); // a missing folder is reported here, before anything starts
  const log = background.newLogFile();
  const out = fs.openSync(log, 'w');
  // Options handled here are not repeated: the password was already saved, and the browser opens from here.
  const args = process.argv.slice(2).filter((a) => !DETACH_OWN.has(a));
  const child = spawn(process.execPath, [...process.execArgv, __filename, ...args], {
    cwd: process.cwd(),
    env: { ...process.env, [background.LOG_ENV]: log },
    detached: true,
    windowsHide: true,
    stdio: ['ignore', out, out, 'ipc'],
  });
  fs.closeSync(out);
  const outcome = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ slow: true }), 60000);
    const settle = (value) => { clearTimeout(timer); resolve(value); };
    child.once('message', (msg) => settle(msg));
    child.once('exit', (code) => settle({ exitCode: code }));
    child.once('error', (err) => settle({ error: err }));
    process.once('SIGINT', () => { child.kill(); settle({ exitCode: 130 }); });
  });
  const printed = () => { try { return fs.readFileSync(log, 'utf8'); } catch (err) { return ''; } };

  if (outcome.ready) {
    process.stdout.write(printed());
    if (opts.open) openBrowser(outcome.url);
  } else if (outcome.slow) {
    console.log(`\n  mada is still starting in the background (process ${child.pid}). Its output goes to:\n  ${log}\n`);
  } else {
    process.stderr.write(printed());
    fs.rmSync(log, { force: true });
    if (outcome.error) fail(`could not start in the background: ${outcome.error.message}`);
    process.exit(outcome.exitCode || 1);
  }
  if (child.connected) child.disconnect();
  child.unref();
}
const DETACH_OWN = new Set(['-d', '--detach', '-o', '--open', '--password', '--remove-password']);

/* mada ps: the sites running in the background. */
async function listBackground() {
  const running = await background.list();
  if (!running.length) return console.log('\n  No mada site is running in the background.\n');
  const usage = await background.usage(running.map((r) => r.pid));
  const rows = [['PROCESS', 'ADDRESS', 'UP', 'CPU', 'RAM', 'FOLDER'],
    ...running.map((r) => {
      const used = usage.get(r.pid);
      return [String(r.pid), r.url, uptime(Date.now() - r.started), used ? `${used.cpu.toFixed(1)}%` : '-',
        used ? `${Math.round(used.memory / 1048576)} MB` : '-', r.folder];
    })];
  const widths = rows[0].map((_, col) => Math.max(...rows.map((row) => row[col].length)));
  console.log('');
  for (const row of rows) console.log('  ' + row.map((cell, col) => (col < row.length - 1 ? cell.padEnd(widths[col]) : cell)).join('   '));
  console.log('');
}

/* "45s", "12m", "3h 5m", "2d 4h". */
function uptime(ms) {
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
}

/* mada stop [folder] [--all]: ends the folder's background sites, or every one. */
async function stopBackground(opts) {
  const running = await background.list();
  const root = path.resolve(opts.folder);
  const targets = opts.all ? running : running.filter((r) => background.sameFolder(r.folder, root));
  if (!targets.length) {
    if (opts.all) return console.log('\n  No mada site is running in the background.\n');
    fail(`no mada site is running in the background for ${root}. "mada ps" lists the ones that are.`);
  }
  console.log('');
  for (const r of targets) {
    await background.stop(r);
    console.log(`  Stopped ${r.url}  (${r.folder}, process ${r.pid})`);
  }
  console.log('');
}

/* One line on whether search engines may index the site. */
function indexingNote(settings) {
  return site.isIndexed(settings)
    ? 'Search engines may index this site.'
    : 'Search engines are asked not to index this site. Add --publish to allow it.';
}

/* Pages that "pages" in a meta.json leaves out, so a new page someone forgot to list does not go unnoticed. */
function hiddenNote(hidden) {
  if (!hidden.length) return;
  console.log(`  ${count(hidden.length, 'page')} not listed in "pages", so not in the sidebar:`);
  for (const p of hidden.slice(0, 10)) console.log(`    ${p}`);
  if (hidden.length > 10) console.log(`    and ${hidden.length - 10} more`);
}

/* ---------- Build ---------- */

/* Copies the folder's public files (Markdown and media) into `dest`, skipping the output folder `out` and
   everything that isExcluded, the test for "exclude" in mada.json, matches. */
function copyContent(srcDir, destDir, rel, out, isExcluded) {
  let count = 0;
  for (const e of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const src = path.join(srcDir, e.name);
    const relPath = rel + e.name;
    if (src === out || isExcluded(relPath)) continue;
    if (e.isDirectory()) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      count += copyContent(src, path.join(destDir, e.name), `${relPath}/`, out, isExcluded);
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
  const settings = readSettingsOrExit(root, opts.overrides);
  // A static host serves every file to anyone who asks; it cannot check a password. Building would
  // silently hand out what the password was meant to guard, so it takes an explicit --no-password.
  if (settings.password) {
    fail('mada.json sets a password, but a static site cannot check one: anyone with the address could read every page.\n'
      + '  Serve the folder with mada instead, or add --no-password to build an unprotected copy.');
  }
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
  const { password, ...unprotected } = settings; // a static copy never has a password to sign out of
  fs.writeFileSync(path.join(out, 'config.json'), JSON.stringify(site.viewerConfig(unprotected, root), null, 2) + '\n');
  fs.writeFileSync(path.join(out, 'docs.json'), JSON.stringify(scan.manifest, null, 2) + '\n');
  fs.writeFileSync(path.join(out, 'robots.txt'), site.robotsTxt(settings));
  let files = copyContent(root, path.join(out, site.DOCS_PREFIX), '', out, site.excluder(settings));
  for (const rel of scan.downloads) {
    const file = site.resolveDownload(root, rel, scan.downloads);
    const dest = path.join(out, site.DOCS_PREFIX, rel);
    if (!file || fs.existsSync(dest)) continue;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(file, dest);
    files++;
  }
  fs.writeFileSync(path.join(out, BUILD_MARK), `Made by mada build. The whole folder is replaced on the next build.\n`);

  console.log(`\n  Built ${out}`);
  console.log(`  ${count(scan.pageCount, 'page')}, ${count(files, 'file')} copied, languages ${scan.langs.join(', ')}`);
  console.log(`  ${indexingNote(settings)}`);
  hiddenNote(scan.hiddenPages);
  if (opts.noPassword) console.log('  Not password protected: --no-password was given.');
  console.log('  Upload the folder to any static host; the site must be served over http(s), not opened as a file.\n');
}

/* ---------- Password ---------- */

/* Reads a line from the terminal without showing it. */
function askHidden(question) {
  return new Promise((resolve) => {
    const input = process.stdin;
    process.stdout.write(question);
    input.setRawMode(true);
    input.setEncoding('utf8');
    input.resume();
    let value = '';
    const finish = () => {
      input.setRawMode(false);
      input.pause();
      input.removeListener('data', onData);
      process.stdout.write('\n');
    };
    function onData(chunk) {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') { finish(); return resolve(value); }
        if (ch === '\u0003') { finish(); process.exit(130); } // Ctrl+C
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1); // Backspace
        else if (ch >= ' ') value += ch;
      }
    }
    input.on('data', onData);
  });
}

/* The new password: asked for twice on a terminal, or the first line of piped input (for scripts). */
async function readNewPassword() {
  let password;
  if (process.stdin.isTTY) {
    password = await askHidden('  New password: ');
    const problem = auth.passwordProblem(password);
    if (problem) fail(problem);
    if ((await askHidden('  Repeat it:    ')) !== password) fail('the passwords do not match. Nothing was changed.');
    return password;
  }
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  password = Buffer.concat(chunks).toString('utf8').split(/\r?\n/)[0];
  const problem = auth.passwordProblem(password);
  if (problem) fail(problem);
  return password;
}

/* mada.json text with "password" set to `hash`, or removed when `hash` is null. Edits only that key, so the
   rest of the file keeps its layout; falls back to rewriting the whole file if the edit would not parse. */
const PASSWORD_ENTRY = /"password"\s*:\s*"[^"\\]*"/;
function withPassword(source, settings, hash) {
  if (source !== null) {
    let text;
    if (hash === null) {
      // Take the entry out together with one neighbouring comma.
      text = source.replace(/,\s*"password"\s*:\s*"[^"\\]*"/, '');
      if (text === source) text = source.replace(/"password"\s*:\s*"[^"\\]*"\s*,?\s*/, '');
    } else if (PASSWORD_ENTRY.test(source)) {
      text = source.replace(PASSWORD_ENTRY, () => `"password": "${hash}"`);
    } else {
      const empty = /^\s*\{\s*\}\s*$/.test(source);
      text = source.replace('{', () => `{\n  "password": "${hash}"${empty ? '\n' : ','}`);
    }
    try {
      const parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
      if (hash === null ? parsed.password === undefined : parsed.password === hash) return text;
    } catch (err) {
      // fall through to a full rewrite
    }
  }
  const next = { ...settings };
  if (hash === null) delete next.password;
  else next.password = hash;
  return JSON.stringify(next, null, 2) + '\n';
}

/* --password and --remove-password: change the password saved in mada.json, before serving or building. */
async function savePassword(opts) {
  const root = resolveRoot(opts.folder);
  const file = path.join(root, site.SETTINGS_FILE);
  let settings;
  try { settings = site.loadSettings(root); } catch (err) { fail(`${err.message} (in ${root}). Fix it first.`); }
  const source = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;

  if (opts.removePassword) {
    if (settings.password === undefined) return console.log(`\n  ${root} has no saved password.`);
    fs.writeFileSync(file, withPassword(source, settings, null));
    console.log(`\n  Password removed from ${file}. The site opens without signing in.`);
    return;
  }

  console.log(`\n  Set a password for ${root}\n`);
  const hash = await auth.hashPassword(await readNewPassword());
  fs.writeFileSync(file, withPassword(source, settings, hash));
  console.log(`\n  Password saved. ${file} keeps only a scrypt hash of it, never the password itself.`);
  console.log('  Later runs stay protected until --remove-password. Another mada already serving this folder');
  console.log('  applies it on the next request and signs out everyone who signed in with an earlier password.');
}

/* ---------- Main ---------- */

const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.command === 'ps') return listBackground();
  if (opts.command === 'stop') return stopBackground(opts);
  if (opts.password || opts.removePassword) await savePassword(opts);
  if (opts.command === 'build') build(opts);
  else if (opts.detach) await detach(opts);
  else serve(opts);
}

main().catch((err) => fail(err.message));
