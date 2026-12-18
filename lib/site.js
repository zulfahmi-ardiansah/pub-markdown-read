/*
 * lib/site.js: turns a folder of Markdown into what the viewer (serve/index.html) reads.
 * Used by `mada` (live server) and `mada build` (static site). Sections, in order:
 *   Settings   mada.json in the folder, and the config.json the viewer receives
 *   Scan       the sidebar tree (docs.json) built from the folder's files
 *   Files      which files of the folder may be served, their content types, safe path joining
 *   Robots     robots.txt; search engines are kept out unless indexing is turned on
 *
 * Folder  -> group in the sidebar. Settings from _folder.json or index.md front matter
 *            (folder_title, folder_icon, folder_order).
 * x.md    -> page in the default language.  x.en.md -> English version of the same page.
 *            With i18n disabled, files for other declared languages are ignored.
 * Order   -> index.md first, then `order`, then file/folder name (numeric-aware).
 * Names starting with "." or "_", and node_modules, are skipped.
 * Labels -> titles by default; "sidebarLabels": "filename" uses the raw file and folder names instead.
 */
'use strict';

const fs = require('fs');
const path = require('path');

/* ---------- Settings ---------- */

const SETTINGS_FILE = 'mada.json';
/* Where the viewer looks for the Markdown, relative to index.html; the server maps it to the folder. */
const DOCS_PREFIX = 'docs/';

/**
 * Reads the folder's mada.json. Every setting is optional, so a missing file means defaults.
 * Throws with a readable message when the file exists but is not valid JSON. The message names only
 * the file, not its location, because the server passes it on to the browser.
 */
function loadSettings(root) {
  const file = path.join(root, SETTINGS_FILE);
  if (!fs.existsSync(file)) return {};
  return parseSettings(fs.readFileSync(file, 'utf8'));
}

/** The settings in the text of a mada.json; throws like loadSettings when they are not a JSON object. */
function parseSettings(text) {
  let parsed;
  try {
    parsed = JSON.parse(text.replace(/^﻿/, ''));
  } catch (err) {
    throw new Error(`${SETTINGS_FILE} is not valid JSON: ${err.message}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${SETTINGS_FILE} must contain a JSON object.`);
  }
  return parsed;
}

/* Languages, resolved once so the scan and the viewer always agree. Without settings: English only. */
function resolveLanguages(settings) {
  const i18n = settings.i18n || {};
  const defaultLanguage = String(i18n.defaultLanguage || 'en');
  const listed = Array.isArray(i18n.languages) ? i18n.languages.map(String) : [];
  const declared = [defaultLanguage, ...listed.filter((l) => l !== defaultLanguage)];
  const enabled = i18n.enabled !== false && declared.length > 1;
  return { enabled, defaultLanguage, declared, active: enabled ? declared : [defaultLanguage] };
}

/* A relative logo or favicon path in mada.json points into the folder, which the viewer sees under docs/. */
function intoDocs(value) {
  if (!value || typeof value !== 'string') return value;
  return /^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(value) ? value : DOCS_PREFIX + value.replace(/^\.\//, '');
}

/* Mermaid add-ons a site may switch on with "mermaidAddons". The viewer knows how to load each one
   (MERMAID_ADDONS in serve/assets/app.js); keep the two lists in step. */
const MERMAID_ADDONS = ['elk', 'tidy-tree', 'zenuml', 'logos', 'mdi'];

/**
 * The Mermaid add-ons named in settings: an array or a comma-separated string, case ignored, without repeats.
 * Unknown names are reported through `warn` and left out.
 */
function resolveMermaidAddons(settings, warn = () => {}) {
  const value = settings.mermaidAddons;
  if (value === undefined || value === null || value === '') return [];
  const list = Array.isArray(value) ? value : String(value).split(',');
  const names = [...new Set(list.map((v) => String(v).trim().toLowerCase()).filter(Boolean))];
  const unknown = names.filter((n) => !MERMAID_ADDONS.includes(n));
  if (unknown.length) {
    warn(`Unknown Mermaid add-on ${unknown.map((n) => `"${n}"`).join(', ')}; available: ${MERMAID_ADDONS.join(', ')}.`);
  }
  return names.filter((n) => MERMAID_ADDONS.includes(n));
}

/**
 * Table column headers whose cells never wrap ("nowrapColumns"): an array or a comma-separated string,
 * trimmed, without repeats. The viewer compares them with each header's text, case ignored.
 */
function resolveNowrapColumns(settings) {
  const value = settings.nowrapColumns;
  if (value === undefined || value === null || value === '') return [];
  const list = Array.isArray(value) ? value : String(value).split(',');
  return [...new Set(list.map((v) => String(v).trim()).filter(Boolean))];
}

/** Search engines may index the site only when asked: "indexing": true, or mada --publish. */
function isIndexed(settings) {
  return settings.indexing === true;
}

/** The config.json the viewer receives: the folder's settings with paths and defaults filled in. */
function viewerConfig(settings, root) {
  const langs = resolveLanguages(settings);
  const logo = settings.logo && typeof settings.logo === 'object'
    ? { light: intoDocs(settings.logo.light), dark: intoDocs(settings.logo.dark) }
    : intoDocs(settings.logo);
  // The password hash stays on the server; the viewer only learns that the site is protected.
  const { password, ...shared } = settings;
  return {
    ...shared,
    protected: password !== undefined,
    name: settings.name || path.basename(root),
    logo,
    favicon: intoDocs(settings.favicon),
    docsRoot: DOCS_PREFIX,
    indexing: isIndexed(settings),
    mermaidAddons: resolveMermaidAddons(settings),
    nowrapColumns: resolveNowrapColumns(settings),
    subtitleFromParagraph: settings.subtitleFromParagraph !== false,
    i18n: { enabled: langs.enabled, defaultLanguage: langs.defaultLanguage, languages: langs.declared },
  };
}

/* ---------- Scan ---------- */

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const SKIPPED = /^(?:[._]|node_modules$)/;

/* Older front matter names, still read when the new one is missing or empty. Keep this list and
   parseFrontMatter in step with serve/assets/app.js. */
const OLDER_KEYS = {
  nav_title: 'sidebarTitle',
  icon: 'sidebarIcon',
  order: 'sidebarOrder',
  folder_title: 'folderTitle',
  folder_icon: 'folderIcon',
  folder_order: 'folderOrder',
};

function parseFrontMatter(src) {
  src = src.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const m = src.match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if (!m) return { meta: {}, body: src };
  const meta = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    let v = kv[2].trim();
    const quoted = v.match(/^(['"])(.*?)\1(?:\s+#.*)?$/);
    if (!quoted) v = v.replace(/(?:^|\s+)#.*$/, ''); // a comment after the value
    if (quoted) v = quoted[2];
    else if (/^-?\d+(\.\d+)?$/.test(v)) v = Number(v);
    else if (v === 'true' || v === 'false') v = v === 'true';
    meta[kv[1]] = v;
  }
  for (const [older, key] of Object.entries(OLDER_KEYS)) {
    if ((meta[key] === undefined || meta[key] === '') && meta[older] !== undefined) meta[key] = meta[older];
  }
  return { meta, body: src.slice(m[0].length) };
}

function firstH1(body) {
  let inFence = false;
  for (const line of body.split('\n')) {
    if (/^\s{0,3}(```|~~~)/.test(line)) inFence = !inFence;
    if (inFence) continue;
    const m = line.match(/^ {0,3}#\s+(.*?)\s*#*\s*$/);
    if (m) return m[1].replace(/[*_`]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim();
  }
  return '';
}

function prettyName(name) {
  const s = name.replace(/^\d+[-_.\s]+/, '').replace(/[-_]+/g, ' ').trim() || name;
  return s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
}

/* A title is stored as a plain string when every language shares it. */
function compactTitle(byLang) {
  const values = [...new Set(Object.values(byLang))];
  return values.length === 1 ? values[0] : byLang;
}

function readMeta(file) {
  const { meta, body } = parseFrontMatter(fs.readFileSync(file, 'utf8'));
  return { meta, h1: firstH1(body) };
}

/* Where sidebar labels come from: "title" (front matter, heading, _folder.json) or "filename". */
const SIDEBAR_LABELS = ['title', 'filename'];

/** The sidebar label mode from settings; an unknown value is reported and treated as "title". */
function resolveSidebarLabels(settings, warn) {
  const value = settings.sidebarLabels;
  if (value === undefined || value === null || value === '') return 'title';
  if (SIDEBAR_LABELS.includes(value)) return value;
  warn(`Unknown sidebarLabels "${value}"; use "title" or "filename". Using "title".`);
  return 'title';
}

/**
 * Scans the folder and returns the docs.json the viewer reads, plus counts for the console.
 * Problems with one folder's _folder.json are reported through `warn` and do not stop the scan.
 * `options.readMeta(file)` replaces the reading of each page's front matter; the server passes one
 * that remembers files which have not changed (lib/cache.js).
 */
function buildManifest(root, settings, warn = () => {}, { readMeta: readPageMeta = readMeta } = {}) {
  // "filename": the sidebar shows file names (without .md) and folder names exactly as they are.
  const byFileName = resolveSidebarLabels(settings, warn) === 'filename';
  const langs = resolveLanguages(settings);
  const defaultLang = langs.defaultLanguage;
  // Suffixes of every declared language are recognised, so x.en.md is never mistaken for a page
  // named "x.en" when i18n is switched off; files of inactive languages are skipped below.
  const otherLangs = langs.declared.filter((l) => l !== defaultLang);
  const langSuffix = otherLangs.length
    ? new RegExp(`^(.+)\\.(${otherLangs.map((l) => l.replace(/[^a-z-]/gi, '')).join('|')})\\.md$`, 'i')
    : null;
  let pageCount = 0;
  let folderCount = 0;

  function walk(dirAbs, relDir) {
    const entries = fs.readdirSync(dirAbs, { withFileTypes: true }).filter((e) => !SKIPPED.test(e.name));
    const items = [];

    // Group files by page: x.md + x.en.md -> one page.
    const groups = new Map();
    for (const e of entries) {
      if (!e.isFile() || !/\.md$/i.test(e.name)) continue;
      let base = e.name.replace(/\.md$/i, '');
      let lang = defaultLang;
      const m = langSuffix && e.name.match(langSuffix);
      if (m) { base = m[1]; lang = m[2].toLowerCase(); }
      if (!langs.active.includes(lang)) continue;
      if (!groups.has(base)) groups.set(base, {});
      groups.get(base)[lang] = path.join(dirAbs, e.name);
    }

    let indexFolderMeta = null;
    for (const [base, files] of groups) {
      const pageLangs = langs.active.filter((l) => files[l]);
      const metas = {};
      for (const l of pageLangs) metas[l] = readPageMeta(files[l]);
      const primary = metas[defaultLang] || metas[pageLangs[0]];

      const titles = {};
      for (const l of pageLangs) {
        const { meta, h1 } = metas[l];
        titles[l] = byFileName ? base : String(meta.sidebarTitle || meta.pageTitle || meta.title || h1 || prettyName(base));
      }
      const page = { title: compactTitle(titles), path: relDir + base };
      if (primary.meta.sidebarIcon) page.icon = String(primary.meta.sidebarIcon);
      page.langs = pageLangs;

      const isIndex = base.toLowerCase() === 'index';
      if (isIndex) indexFolderMeta = { meta: metas, langs: pageLangs };
      items.push({ node: page, sortName: base, order: primary.meta.sidebarOrder, isIndex });
      pageCount++;
    }

    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const childAbs = path.join(dirAbs, e.name);
      const childRel = `${relDir}${e.name}/`;
      const result = walk(childAbs, childRel);
      if (!result.children.length) continue;

      let folderJson = {};
      const folderJsonPath = path.join(childAbs, '_folder.json');
      if (fs.existsSync(folderJsonPath)) {
        try {
          folderJson = JSON.parse(fs.readFileSync(folderJsonPath, 'utf8').replace(/^﻿/, ''));
        } catch (err) {
          warn(`Skipping invalid ${folderJsonPath}: ${err.message}`);
        }
      }
      const idx = result.indexFolderMeta;
      const fromIndex = (key) => {
        if (!idx) return undefined;
        const def = idx.meta[defaultLang] || idx.meta[idx.langs[0]];
        return def.meta[key];
      };

      let title = byFileName ? e.name : folderJson.title;
      if (!title && idx) {
        const byLang = {};
        for (const l of idx.langs) if (idx.meta[l].meta.folderTitle) byLang[l] = String(idx.meta[l].meta.folderTitle);
        if (Object.keys(byLang).length) title = compactTitle(byLang);
      }
      const folder = { title: title || prettyName(e.name), id: childRel.replace(/\/$/, '') };
      const folderIcon = folderJson.icon || fromIndex('folderIcon');
      if (folderIcon) folder.icon = String(folderIcon);
      folder.children = result.children;

      items.push({ node: folder, sortName: e.name, order: folderJson.order ?? fromIndex('folderOrder'), isIndex: false });
      folderCount++;
    }

    items.sort((a, b) => {
      if (a.isIndex !== b.isIndex) return a.isIndex ? -1 : 1;
      const ao = typeof a.order === 'number', bo = typeof b.order === 'number';
      if (ao && bo && a.order !== b.order) return a.order - b.order;
      if (ao !== bo) return ao ? -1 : 1;
      return collator.compare(a.sortName, b.sortName);
    });

    return { children: items.map((i) => i.node), indexFolderMeta };
  }

  const { children } = walk(root, '');
  return {
    manifest: {
      buildId: new Date().toISOString().replace(/\D/g, '').slice(0, 14),
      rootName: path.basename(root),
      nav: children,
    },
    pageCount,
    folderCount,
    langs: langs.active,
  };
}

/* ---------- Files ---------- */

/* Only these files of the folder are ever served or copied: the pages and the media they embed. */
const CONTENT_TYPES = {
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
};

/* The viewer's own files. */
const VIEWER_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};

/** True when a path inside the folder may be served: an allowed type, no hidden or node_modules segment.
 * node_modules is matched in any letter case, because Windows and macOS file systems ignore case. */
function isPublicFile(relPath) {
  const segments = relPath.split('/');
  if (segments.some((s) => !s || s === '..' || s.startsWith('.') || s.toLowerCase() === 'node_modules')) return false;
  return Object.prototype.hasOwnProperty.call(CONTENT_TYPES, path.extname(relPath).toLowerCase());
}

/**
 * Resolves a URL path (already decoded, "/" separated) inside `base`, or returns null when it would
 * leave it: "..", backslashes, drive letters and NUL are refused, and symlinks are followed and checked.
 * The native realpath also turns Windows short names (PRIVAT~1) into the names on disk.
 */
function safeResolve(base, relPath) {
  if (/[\\\0:]/.test(relPath)) return null;
  const segments = relPath.split('/');
  if (segments.some((s) => s === '..' || s === '.')) return null;
  const target = path.resolve(base, ...segments.filter(Boolean));
  let realBase, realTarget;
  try {
    realBase = realFolder(base);
    realTarget = fs.realpathSync.native(target);
  } catch (err) {
    return null; // missing file
  }
  return realTarget === realBase || realTarget.startsWith(realBase + path.sep) ? realTarget : null;
}

/* The real path of a folder files are served from, resolved once: it costs as much as resolving the file
   (a quarter of a millisecond on Windows) and does not change while mada runs. If the folder is moved or a
   symlink to it is pointed elsewhere, its files are refused, never served from the new place. */
const realFolders = new Map();
function realFolder(dir) {
  let real = realFolders.get(dir);
  if (real === undefined) {
    real = fs.realpathSync.native(dir);
    realFolders.set(dir, real);
  }
  return real;
}

/**
 * The file of the folder that a URL path names, or null when it must not be served. The rules apply twice:
 * to the path as asked for, and to the file it really is. The second check stops a symlink, a Windows
 * short name (PRIVAT~1 for .private) or another letter case from reaching a hidden file.
 */
function resolvePublicFile(root, relPath) {
  if (!isPublicFile(relPath)) return null;
  const file = safeResolve(root, relPath);
  if (!file) return null;
  let realRoot;
  try {
    realRoot = realFolder(root);
  } catch (err) {
    return null;
  }
  const realRel = path.relative(realRoot, file).split(path.sep).join('/');
  return isPublicFile(realRel) ? file : null;
}

/** URL paths of the logo and favicon named in mada.json, which the sign-in page may show before sign-in. */
function brandingPaths(settings) {
  const logo = settings.logo && typeof settings.logo === 'object' ? [settings.logo.light, settings.logo.dark] : [settings.logo];
  return [...logo, settings.favicon]
    .map(intoDocs)
    .filter((v) => typeof v === 'string' && v.startsWith(DOCS_PREFIX))
    .map((v) => `/${v}`);
}

/* ---------- Robots ---------- */

/** robots.txt for the site. Unless indexing is on, it keeps crawlers away from the raw Markdown and docs.json;
 * index.html stays crawlable on purpose, so crawlers can see the noindex the viewer adds. */
function robotsTxt(settings) {
  if (isIndexed(settings)) return 'User-agent: *\nAllow: /\n';
  return `User-agent: *\nDisallow: /${DOCS_PREFIX}\nDisallow: /docs.json\n`;
}

module.exports = {
  SETTINGS_FILE,
  DOCS_PREFIX,
  CONTENT_TYPES,
  VIEWER_TYPES,
  SIDEBAR_LABELS,
  MERMAID_ADDONS,
  resolveMermaidAddons,
  resolveNowrapColumns,
  loadSettings,
  parseSettings,
  readMeta,
  isIndexed,
  viewerConfig,
  buildManifest,
  isPublicFile,
  safeResolve,
  resolvePublicFile,
  brandingPaths,
  intoDocs,
  robotsTxt,
};
