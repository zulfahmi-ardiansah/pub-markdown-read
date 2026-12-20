/*
 * lib/mcp.js: lets AI assistants search and read the site over MCP (Model Context Protocol), at /mcp on the
 * same port as the site. It only finds and returns text with its address; writing an answer is the
 * assistant's work. Sections, in order:
 *   Sections  pages split at their headings, the pieces a search returns
 *   Index     BM25 ranking over those pieces, per language
 *   Tools     search_docs and read_page
 *   Protocol  JSON-RPC over HTTP, one JSON answer per request and no sessions
 *
 * Only pages in docs.json are reachable, through the same checks as the site (resolvePublicFile), so
 * "exclude" and hidden files hold here too. Pages that "pages" hides can be read but are not searched.
 */
'use strict';

const fs = require('fs');
const auth = require('./auth');
const site = require('./site');
const pkg = require('../package.json');

const MCP_PATH = '/mcp';

/* ---------- Sections ---------- */

/* Heading text -> URL fragment, numbered when repeated. Keep in step with serve/assets/app.js. */
function slugify(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'section';
}
function makeSlugger() {
  const seen = Object.create(null);
  return (text) => {
    const base = slugify(text);
    const n = seen[base] || 0;
    seen[base] = n + 1;
    return n ? `${base}-${n}` : base;
  };
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' };

/* Markdown without link targets, tags and emphasis marks: what a reader sees, near enough to search. */
function plainText(src) {
  return src
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(amp|lt|gt|quot|nbsp);/g, (m, name) => ENTITIES[name])
    .replace(/[*`]/g, '');
}

/* A page's body split at # to ###, like the viewer's search, so every piece has an address of its own. */
function sectionize(body) {
  const slug = makeSlugger();
  const sections = [{ heading: '', h: '', lines: [] }];
  let inFence = false;
  let parent = '';
  for (const line of body.split('\n')) {
    if (/^\s{0,3}(```|~~~)/.test(line)) inFence = !inFence;
    const m = !inFence && line.match(/^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (m) {
      const text = plainText(m[2]).trim();
      const h = slug(text);
      const level = m[1].length;
      if (level === 1) {
        parent = '';
        sections.push({ heading: '', h: '', lines: [] });
        continue;
      }
      if (level <= 3) {
        if (level === 2) parent = text;
        sections.push({ heading: level === 3 && parent ? `${parent} > ${text}` : text, h, lines: [] });
        continue;
      }
    }
    sections[sections.length - 1].lines.push(line);
  }
  return sections
    .map(({ heading, h, lines }) => ({ heading, h, text: lines.join('\n').trim() }))
    .filter((s) => s.text || s.heading);
}

/* An image written into the page as data would only fill the assistant's context. */
const withoutData = (src) => src.replace(/data:[a-z0-9.+/-]+[^\s)"'>]{100,}/gi, 'data:…');

/* ---------- Index ---------- */

const EDGE_PUNCT = /^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu;
const INNER_PUNCT = /[\p{P}\p{S}]+/u;

const wordsOf = (text) => text.toLowerCase().split(/[\s\p{Z}]+/u).map((w) => w.replace(EDGE_PUNCT, '')).filter(Boolean);
const partsOf = (word) => word.split(INNER_PUNCT).filter(Boolean);

/* A joined word, such as the code ADM-FT-01, is kept whole and also split into its parts. */
function tokens(text) {
  return wordsOf(text).flatMap((word) => {
    const parts = partsOf(word);
    return parts.length > 1 ? [word, ...parts] : parts;
  });
}

const K1 = 1.2;
const B = 0.75;
const PREFIX_WEIGHT = 0.5; // "pass" finding "password" counts less than the word itself
const PREFIX_MIN = 3;

/** BM25 over `docs`, each { fields: [[text, weight], …] }. search() returns [{ doc, score }], best first. */
function createIndex(docs) {
  const postings = new Map(); // term -> Map(doc number -> weighted count)
  const lengths = docs.map((doc, n) => {
    let length = 0;
    for (const [text, weight] of doc.fields) {
      for (const term of tokens(text)) {
        let found = postings.get(term);
        if (!found) postings.set(term, found = new Map());
        found.set(n, (found.get(n) || 0) + weight);
        length++;
      }
    }
    return length;
  });
  const average = lengths.reduce((a, b) => a + b, 0) / (docs.length || 1) || 1;
  const vocabulary = [...postings.keys()];
  // A bare number matches only itself, not every longer number that starts with it.
  const startingWith = (word) => (word.length < PREFIX_MIN || /^\d+$/.test(word) ? []
    : vocabulary.filter((term) => term !== word && term.startsWith(word)));

  return (query) => {
    // A joined word the site does not have is looked up by its parts.
    const words = new Set(wordsOf(query).flatMap((w) => (postings.has(w) || startingWith(w).length ? [w] : partsOf(w))));
    const scores = new Map(); // doc number -> { sum, matched }
    for (const word of words) {
      const best = new Map(); // doc number -> this word's score there
      for (const [term, weight] of [[word, 1], ...startingWith(word).map((t) => [t, PREFIX_WEIGHT])]) {
        const found = postings.get(term);
        if (!found) continue;
        const idf = Math.log(1 + (docs.length - found.size + 0.5) / (found.size + 0.5));
        for (const [n, count] of found) {
          const tf = (count * (K1 + 1)) / (count + K1 * (1 - B + (B * lengths[n]) / average));
          best.set(n, Math.max(best.get(n) || 0, weight * idf * tf));
        }
      }
      for (const [n, score] of best) {
        const s = scores.get(n) || { sum: 0, matched: 0 };
        s.sum += score;
        s.matched++;
        scores.set(n, s);
      }
    }
    // Questions come as sentences, so not every word has to match, but more of them is better.
    return [...scores]
      .map(([n, s]) => ({ doc: docs[n], score: s.sum * (0.5 + (0.5 * s.matched) / words.size) }))
      .sort((a, b) => b.score - a.score);
  };
}

/* ---------- Tools ---------- */

const DEFAULT_RESULTS = 5;
const MAX_RESULTS = 20;
const PER_PAGE = 3; // sections of one page among the results
const EXCERPT = 1500; // characters of a section in a search result
const PAGE_PART = 30000; // characters of a page in one read

/* Up to EXCERPT characters of a section, whole lines, around the line that matches the query best. */
function excerpt(text, query) {
  if (text.length <= EXCERPT) return text;
  const words = [...new Set(wordsOf(query))];
  const lines = text.split('\n');
  const hits = lines.map((line) => { const l = line.toLowerCase(); return words.filter((w) => l.includes(w)).length; });
  let from = hits.indexOf(Math.max(...hits));
  let to = from + 1;
  let size = lines[from].length;
  if (size > EXCERPT) return `${from ? '…\n' : ''}${lines[from].slice(0, EXCERPT)}…`;
  for (;;) {
    const before = from > 0 && size + lines[from - 1].length < EXCERPT;
    if (before) size += lines[--from].length + 1;
    const after = to < lines.length && size + lines[to].length < EXCERPT;
    if (after) size += lines[to++].length + 1;
    if (!before && !after) break;
  }
  return `${from ? '…\n' : ''}${lines.slice(from, to).join('\n')}${to < lines.length ? '\n…' : ''}`;
}

/* A request the assistant can correct; it receives the message as the tool's answer. */
class ToolError extends Error {}

/** The site as the tools see it. `sidebar` is lib/cache.js's, whose result changes when the folder does. */
function createLibrary(root, sidebar) {
  let built = null; // { from, pages, languages, indexes } for one state of the sidebar
  let files = new Map(); // file -> { stamp, page }: only changed files are read again

  function library(settings) {
    const from = sidebar.get(settings);
    if (built && built.from === from) return built;
    const pages = new Map(); // path in lower case -> { path, title, langs, crumbs, hidden }
    const add = (node, crumbs, hidden) => pages.set(node.path.toLowerCase(), { ...node, crumbs, hidden });
    const walk = (nodes, crumbs) => {
      for (const node of nodes) {
        if (!node.children) { add(node, crumbs, false); continue; }
        const inside = [...crumbs, node.title];
        if (node.page) add(node.page, inside, false);
        walk(node.children, inside);
      }
    };
    walk(from.scan.manifest.nav, []);
    for (const node of from.scan.manifest.hidden || []) add(node, [], true);
    built = { from, pages, languages: site.resolveLanguages(settings), indexes: new Map() };
    const before = files;
    files = new Map();
    for (const [file, entry] of before) if (fs.existsSync(file)) files.set(file, entry);
    return built;
  }

  const titleIn = (title, lang, fallback) => (typeof title === 'string' ? title : title[lang] || title[fallback] || Object.values(title)[0]);

  /* A page's text in `lang`, or in the language the site falls back to; null when it may not be served. */
  function read(lib, page, lang, settings) {
    const { defaultLanguage } = lib.languages;
    const used = [lang, defaultLanguage].find((l) => page.langs.includes(l)) || page.langs[0];
    const rel = `${page.path}${used === defaultLanguage ? '' : `.${used}`}.md`;
    const file = site.resolvePublicFile(root, rel, settings);
    if (!file) return null;
    const stat = fs.statSync(file);
    const stamp = `${stat.size}:${stat.mtimeMs}:${stat.ino}`;
    let entry = files.get(file);
    if (!entry || entry.stamp !== stamp) {
      const { meta, body } = site.parseFrontMatter(fs.readFileSync(file, 'utf8'));
      const clean = withoutData(body).trim();
      entry = { stamp, page: { meta, body: clean, sections: sectionize(clean) } };
      files.set(file, entry);
    }
    const { meta, body, sections } = entry.page;
    return {
      used,
      body,
      sections,
      title: String(meta.pageTitle || meta.title || titleIn(page.title, used, defaultLanguage)),
      crumbs: page.crumbs.map((c) => titleIn(c, used, defaultLanguage)),
      about: [meta.title, meta.description, meta.pageSubtitle].filter(Boolean).join(' '),
      updated: meta.updated === undefined ? '' : String(meta.updated),
      tags: meta.tags === undefined ? '' : String(meta.tags).replace(/^\[|\]$/g, ''),
    };
  }

  function indexFor(lib, lang, settings) {
    if (!lib.indexes.has(lang)) {
      const docs = [];
      for (const page of lib.pages.values()) {
        if (page.hidden) continue;
        let text;
        try { text = read(lib, page, lang, settings); } catch (err) { continue; } // deleted since the scan
        if (!text) continue;
        for (const section of text.sections) {
          const first = section === text.sections[0];
          docs.push({
            page, text, section,
            fields: [[text.title, 3], [section.heading, 2], [text.tags, 2], [text.crumbs.join(' '), 1], [first ? text.about : '', 1], [plainText(section.text), 1]],
          });
        }
      }
      lib.indexes.set(lang, createIndex(docs));
    }
    return lib.indexes.get(lang);
  }

  function languageOf(lib, value) {
    const { active, defaultLanguage } = lib.languages;
    if (value === undefined || value === null || value === '') return defaultLanguage;
    if (active.includes(value)) return value;
    throw new ToolError(`This site has no language "${value}". Available: ${active.join(', ')}.`);
  }

  /* The address a reader opens, as the viewer writes it. */
  function addressOf(lib, address, page, lang, h) {
    const path = page.path.split('/').map(encodeURIComponent).join('/');
    return `${address}/#/${lib.languages.enabled ? `${lang}/` : ''}${path}${h ? `?h=${encodeURIComponent(h)}` : ''}`;
  }

  const head = (text, heading, page, url) => [
    `# ${[...text.crumbs, text.title, heading].filter(Boolean).join(' > ')}`,
    `path: ${page.path}`,
    `url: ${url}`,
    text.updated && `updated: ${text.updated}`,
    text.tags && `tags: ${text.tags}`,
  ].filter(Boolean).join('\n');

  return {
    library,

    search_docs(args, { settings, address }) {
      const query = typeof args.query === 'string' ? args.query.trim().slice(0, 1000) : '';
      if (!query) throw new ToolError('"query" needs some text.');
      const lib = library(settings);
      const lang = languageOf(lib, args.language);
      const limit = Math.min(MAX_RESULTS, Math.max(1, Math.floor(Number(args.limit)) || DEFAULT_RESULTS));
      const perPage = new Map();
      const results = [];
      for (const { doc } of indexFor(lib, lang, settings)(query)) {
        const n = perPage.get(doc.page) || 0;
        if (n >= PER_PAGE) continue;
        perPage.set(doc.page, n + 1);
        const url = addressOf(lib, address, doc.page, lang, doc.section.h);
        results.push(`${head(doc.text, doc.section.heading, doc.page, url)}\n\n${excerpt(doc.section.text, query)}`);
        if (results.length >= limit) break;
      }
      if (!results.length) return `No results for "${query}". Try other words or synonyms; matching is by word, not by meaning.`;
      return results.join('\n\n---\n\n');
    },

    read_page(args, { settings, address }) {
      const asked = typeof args.path === 'string' ? args.path.trim().replace(/^\/+/, '').replace(/\.md$/i, '') : '';
      const lib = library(settings);
      const lang = languageOf(lib, args.language);
      const page = lib.pages.get(asked.toLowerCase());
      const text = page && read(lib, page, lang, settings);
      if (!text) throw new ToolError(`No page "${asked}". Use the "path" of a search_docs result.`);
      const offset = Math.max(0, Math.floor(Number(args.offset)) || 0);
      const part = text.body.slice(offset, offset + PAGE_PART);
      const next = offset + part.length;
      const more = next < text.body.length ? `\n\n[The page goes on. Read the rest with offset ${next}.]` : '';
      return `${head(text, '', page, addressOf(lib, address, page, lang, ''))}\n\n${part}${more}`;
    },
  };
}

function toolList(languages) {
  const language = {
    type: 'string', enum: languages.active,
    description: `Language of the pages (default: ${languages.defaultLanguage}).`,
  };
  const annotations = { readOnlyHint: true, openWorldHint: false };
  return [
    {
      name: 'search_docs',
      description: 'Search this documentation site. Returns the best matching sections with their text, page path and URL. '
        + 'Matching is by word, not by meaning: use key terms in the language of the documentation, and try synonyms when '
        + 'the results do not fit. Cite the url of what you use.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Key terms, a code or a question.' },
          limit: { type: 'integer', minimum: 1, maximum: MAX_RESULTS, description: `Number of results (default: ${DEFAULT_RESULTS}).` },
          language,
        },
        required: ['query'],
      },
      annotations,
    },
    {
      name: 'read_page',
      description: 'Read a whole page of this documentation site as Markdown, such as when a search result shows only part of it.',
      inputSchema: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'The "path" of a search_docs result.' },
          offset: { type: 'integer', minimum: 0, description: 'Where to continue a long page, as given at the end of the previous part.' },
          language,
        },
        required: ['path'],
      },
      annotations,
    },
  ];
}

/* ---------- Protocol ---------- */

const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']; // newest first
const MAX_BODY = 64 * 1024;
const MAX_BATCH = 20;

const errorReply = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

/**
 * The site's address for page links, without a trailing slash: "url" in mada.json, else what the request
 * shows. A proxy that drops a path such as /core/ can name it in X-Forwarded-Prefix; a value that is not a
 * plain path is ignored.
 */
function siteAddress(req, settings) {
  const url = site.resolveUrl(settings);
  if (url) return url;
  const forwarded = (name) => String(req.headers[name] || '').split(',')[0].trim();
  const https = req.socket.encrypted || forwarded('x-forwarded-proto') === 'https';
  const prefix = forwarded('x-forwarded-prefix').replace(/\/+$/, '');
  return `${https ? 'https' : 'http'}://${req.headers.host || 'localhost'}${/^(?:\/[\w.~%-]+)+$/.test(prefix) ? prefix : ''}`;
}

/** Answers /mcp. `ctx` holds the settings, the response headers and, on a protected site, authorize(). */
function createServer(root, sidebar, name) {
  const tools = createLibrary(root, sidebar);

  /* The reply to one message, or null for a notification. */
  function answer(msg, ctx) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') return errorReply(null, -32600, 'Invalid request');
    if (msg.id === undefined || typeof msg.method !== 'string') return null; // a notification, or a reply to us
    const params = msg.params && typeof msg.params === 'object' ? msg.params : {};
    const reply = (result) => ({ jsonrpc: '2.0', id: msg.id, result });
    switch (msg.method) {
      case 'initialize':
        return reply({
          protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0],
          capabilities: { tools: {} },
          serverInfo: { name: 'mada', version: pkg.version },
          instructions: `The documentation site "${name(ctx.settings)}". Search it with search_docs, read whole pages with read_page, `
            + 'and cite the url of the pages an answer is based on.',
        });
      case 'ping': return reply({});
      case 'tools/list': return reply({ tools: toolList(tools.library(ctx.settings).languages) });
      case 'tools/call': {
        if (!['search_docs', 'read_page'].includes(params.name)) return errorReply(msg.id, -32602, `Unknown tool: ${params.name}`);
        const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
        try {
          return reply({ content: [{ type: 'text', text: tools[params.name](args, ctx) }] });
        } catch (err) {
          if (!(err instanceof ToolError)) throw err;
          return reply({ content: [{ type: 'text', text: err.message }], isError: true });
        }
      }
      default: return errorReply(msg.id, -32601, `Unknown method: ${msg.method}`);
    }
  }

  async function handle(req, res, ctx) {
    const send = (status, body, extra = {}) => {
      const data = body === null ? '' : JSON.stringify(body);
      res.writeHead(status, {
        ...ctx.headers, 'Cache-Control': 'no-store', ...(data ? { 'Content-Type': 'application/json' } : {}),
        'Content-Length': Buffer.byteLength(data), ...extra,
      });
      res.end(data);
    };
    // Another site's page must not reach this one through its reader's browser.
    if (!auth.sameOrigin(req)) return send(403, errorReply(null, -32000, 'Requests from other sites are refused'));
    if (ctx.authorize) {
      const denied = await ctx.authorize();
      if (denied) return send(denied.status, errorReply(null, -32000, denied.message), denied.headers);
    }
    // GET would open a stream for messages from the server; mada has none to send.
    if (req.method !== 'POST') return send(405, errorReply(null, -32000, 'Use POST'), { Allow: 'POST' });

    let message;
    try {
      message = JSON.parse(await auth.readBody(req, MAX_BODY));
    } catch (err) {
      return send(400, errorReply(null, -32700, 'The body is not valid JSON, or too large'));
    }
    const context = { settings: ctx.settings, address: siteAddress(req, ctx.settings) };
    const safely = (msg) => {
      try {
        return answer(msg, context);
      } catch (err) {
        console.warn(`mada: an MCP request failed: ${err.message}`);
        return errorReply(msg.id, -32603, 'Internal error'); // the message could name files on this computer
      }
    };
    if (!Array.isArray(message)) {
      const reply = safely(message);
      return reply ? send(200, reply) : send(202, null);
    }
    if (!message.length || message.length > MAX_BATCH) return send(400, errorReply(null, -32600, 'Invalid batch'));
    const replies = message.map(safely).filter(Boolean);
    return replies.length ? send(200, replies) : send(202, null);
  }

  return {
    handle(req, res, ctx) {
      handle(req, res, ctx).catch((err) => {
        console.warn(`mada: an MCP request failed: ${err.message}`);
        if (!res.headersSent) res.writeHead(500, ctx.headers);
        res.end();
      });
    },
  };
}

module.exports = { MCP_PATH, createServer };
