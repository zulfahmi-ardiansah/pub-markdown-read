/*
 * lib/site.js: turns a folder of Markdown into what the viewer (serve/index.html) reads.
 * Used by `mada` (live server) and `mada build` (static site). Sections, in order:
 *   Settings   mada.json in the folder, and the config.json the viewer receives
 *   Scan       the sidebar tree (docs.json) built from the folder's files
 *   Files      which files of the folder may be served, their content types, safe path joining
 *   Robots     robots.txt; search engines are kept out unless indexing is turned on
 *
 * Folder  -> group in the sidebar. Settings from meta.json (or the older _folder.json), or index.md front
 *            matter (folderTitle, folderIcon, folderOrder). "module": true makes a first-level folder a
 *            module, with a sidebar of its own.
 * x.md    -> page in the default language.  x.en.md -> English version of the same page.
 *            With i18n disabled, files for other declared languages are ignored.
 * Order   -> "pages" in meta.json, which also hides what it leaves out; otherwise index.md first, then
 *            `order`, then file/folder name (numeric-aware).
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

/**
 * The names in "exclude": files and folders that are neither shown nor served. A plain name matches at any
 * depth, one with a "/" is a path from the root. Case is ignored, because Windows and macOS file systems do.
 * Returns a test for a path relative to the root.
 */
function excluder(settings) {
  const value = settings.exclude;
  const list = Array.isArray(value) ? value : String(value || '').split(',');
  const clean = list.map((v) => String(v).trim().toLowerCase().replace(/^\.?\/+|\/+$/g, '')).filter(Boolean);
  const names = new Set(clean.filter((v) => !v.includes('/')));
  const paths = clean.filter((v) => v.includes('/'));
  return (relPath) => {
    const p = relPath.toLowerCase();
    return p.split('/').some((s) => names.has(s)) || paths.some((x) => p === x || p.startsWith(`${x}/`));
  };
}

/** Search engines may index the site only when asked: "indexing": true, or mada --publish. */
function isIndexed(settings) {
  return settings.indexing === true;
}

/**
 * "url": the address readers open, which a proxy that serves the site under a path such as /core/ does not
 * pass on. Returned without a trailing slash; '' when not set, null when it is not a plain web address.
 */
function resolveUrl(settings) {
  const value = settings.url;
  if (value === undefined || value === null || value === '') return '';
  let url;
  try { url = new URL(String(value).trim()); } catch (err) { return null; }
  if (!/^https?:$/.test(url.protocol) || url.search || url.hash || url.username || url.password) return null;
  return (url.origin + url.pathname).replace(/\/+$/, '');
}

/** The config.json the viewer receives: the folder's settings with paths and defaults filled in. */
function viewerConfig(settings, root) {
  const langs = resolveLanguages(settings);
  const logo = settings.logo && typeof settings.logo === 'object'
    ? { light: intoDocs(settings.logo.light), dark: intoDocs(settings.logo.dark) }
    : intoDocs(settings.logo);
  // The password hash stays on the server; the viewer only learns that the site is protected.
  // liveReload is added by the server; a static build has none to ask. The port and url only matter to the server.
  const { password, exclude, liveReload, port, url, ...shared } = settings;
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
    version: settings.version ? String(settings.version) : '',
    i18n: { enabled: langs.enabled, defaultLanguage: langs.defaultLanguage, languages: langs.declared },
  };
}

/* ---------- Scan ---------- */

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const SKIPPED = /^(?:[._]|node_modules$)/;

/* Keys read when the one on the right is missing or empty: icon is the general one, the rest are older
   names. Keep this list and parseFrontMatter in step with serve/assets/app.js. */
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
  const s = name.replace(/^\d+(?:\.\d+)*[-_.\s]+/, '').replace(/[-_]+/g, ' ').trim() || name;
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

/* Settings of a folder: meta.json, with the older _folder.json filling in what it leaves out. */
const FOLDER_FILES = ['meta.json', '_folder.json'];

function readFolderSettings(dirAbs, warn) {
  let merged = {};
  for (const name of FOLDER_FILES) {
    const file = path.join(dirAbs, name);
    if (!fs.existsSync(file)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('it must contain a JSON object');
      merged = { ...parsed, ...merged };
    } catch (err) {
      warn(`Skipping invalid ${file}: ${err.message}`);
    }
  }
  return merged;
}

/**
 * Sorts a folder's items by "pages" and splits off the ones it does not name. An entry is a file name
 * (with or without .md) or a folder name; "..." stands for everything not named. Other entries, such as
 * the separators and links Fumadocs allows, are ignored. The folder's own index.md always stays, first.
 */
function applyPages(items, pages) {
  const byName = new Map(items.map((i) => [i.sortName.toLowerCase(), i]));
  const named = [];
  let restAt = -1;
  for (const entry of pages.map(String)) {
    if (entry === '...') { restAt = named.length; continue; }
    const name = entry.replace(/^\.\//, '').toLowerCase();
    // "5.1-log-login/guide.md" names a page inside a folder; the folder is what is listed here.
    const item = byName.get(name) || byName.get(name.replace(/\.md$/, '')) || byName.get(name.split('/')[0]);
    if (item && !item.isIndex && !named.includes(item)) named.push(item);
  }
  const index = items.filter((i) => i.isIndex);
  const rest = items.filter((i) => !i.isIndex && !named.includes(i));
  if (restAt >= 0) return { shown: [...index, ...named.slice(0, restAt), ...rest, ...named.slice(restAt)], hidden: [] };
  return { shown: [...index, ...named], hidden: rest };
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
  const isExcluded = excluder(settings);
  const compact = settings.sidebarCompact === true;
  const allPages = new Map(); // path in lower case -> page node, hidden ones too
  const hiddenPages = [];
  const downloads = new Set();

  /* Every page under a sidebar node. */
  const pagesOf = (node) => [
    ...(node.children ? (node.page ? [node.page] : []) : [node]),
    ...(node.children || []).flatMap(pagesOf),
  ];

  /* The file a folder offers as a download, checked now so a wrong name is reported, not a dead button. */
  function downloadOf(folderSettings, where) {
    if (!folderSettings.download) return '';
    const rel = String(folderSettings.download).replace(/^\.?\/+/, '');
    if (!isDownload(rel) || !safeResolve(root, rel)) {
      warn(`The "download" of ${where} is not a file mada can offer: ${rel}`);
      return '';
    }
    downloads.add(rel);
    return rel;
  }

  function walk(dirAbs, relDir, folderSettings) {
    const entries = fs.readdirSync(dirAbs, { withFileTypes: true })
      .filter((e) => !SKIPPED.test(e.name) && !isExcluded(relDir + e.name));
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
      allPages.set(page.path.toLowerCase(), page);

      const isIndex = base.toLowerCase() === 'index';
      if (isIndex) indexFolderMeta = { meta: metas, langs: pageLangs };
      items.push({ node: page, sortName: base, order: primary.meta.sidebarOrder, isIndex, untitled: !pageLangs.some((l) => {
        const { meta, h1 } = metas[l];
        return meta.sidebarTitle || meta.pageTitle || meta.title || h1;
      }) });
      pageCount++;
    }

    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const childAbs = path.join(dirAbs, e.name);
      const childRel = `${relDir}${e.name}/`;
      const folderJson = readFolderSettings(childAbs, warn);
      const result = walk(childAbs, childRel, folderJson);
      if (!result.children.length) continue;

      // "module" is mada's name; "root" is what Fumadocs calls the same thing.
      let isModule = folderJson.module === true || (folderJson.module === undefined && folderJson.root === true);
      if (isModule && relDir) {
        warn(`"${childRel.slice(0, -1)}" cannot be a module: only folders directly inside the served folder can.`);
        isModule = false;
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
      const order = folderJson.order ?? fromIndex('folderOrder');
      if (isModule) {
        folder.module = true;
        const download = downloadOf(folderJson, folder.id);
        if (download) folder.download = download;
      }
      if (compact) {
        // index.md, or the page "entry" names, opens from the folder's own row instead of a row below it.
        // A module has no such row while it is open, so its entry stays in the list.
        if (result.hasIndex || (result.entered && !isModule)) folder.page = folder.children.shift();
        const only = folder.page && !folder.children.length ? folder.page
          : !folder.page && folder.children.length === 1 && !folder.children[0].children ? folder.children[0] : null;
        // A folder that holds one page is that page.
        if (only && !isModule) {
          if (byFileName || result.untitled || folderJson.title) only.title = folder.title;
          if (folder.icon && !only.icon) only.icon = folder.icon;
          items.push({ node: only, sortName: e.name, order, isIndex: false });
          continue;
        }
      }

      items.push({ node: folder, sortName: e.name, order, isIndex: false });
      folderCount++;
    }

    items.sort((a, b) => {
      if (a.isIndex !== b.isIndex) return a.isIndex ? -1 : 1;
      const ao = typeof a.order === 'number', bo = typeof b.order === 'number';
      if (ao && bo && a.order !== b.order) return a.order - b.order;
      if (ao !== bo) return ao ? -1 : 1;
      return collator.compare(a.sortName, b.sortName);
    });

    let shown = items;
    let hidden = [];
    if (Array.isArray(folderSettings.pages)) ({ shown, hidden } = applyPages(items, folderSettings.pages));
    const children = shown.map((i) => i.node);
    const hiddenHere = hidden.flatMap((i) => pagesOf(i.node));

    // "entry": the page that opens the folder. It leads the list, even when "pages" leaves it out.
    let entered = false;
    if (folderSettings.entry) {
      const entryPath = (relDir + String(folderSettings.entry).replace(/^\.\//, '').replace(/\.md$/i, '')).toLowerCase();
      const entry = allPages.get(entryPath);
      if (!entry) warn(`The "entry" of ${relDir || 'the site'} is not a page: ${folderSettings.entry}`);
      else if (hiddenHere.includes(entry) || children.includes(entry)) {
        if (children.includes(entry)) children.splice(children.indexOf(entry), 1);
        else hiddenHere.splice(hiddenHere.indexOf(entry), 1);
        children.unshift(entry);
        entered = true;
      } else warn(`The "entry" of ${relDir || 'the site'} is already listed inside one of its sections: ${folderSettings.entry}`);
    }
    hiddenPages.push(...hiddenHere);

    return {
      children,
      indexFolderMeta,
      entered,
      hasIndex: !entered && shown.length > 0 && shown[0].isIndex,
      untitled: shown.length === 1 && shown[0].untitled === true,
    };
  }

  const rootSettings = readFolderSettings(root, warn);
  const { children } = walk(root, '', rootSettings);
  return {
    manifest: {
      buildId: new Date().toISOString().replace(/\D/g, '').slice(0, 14),
      rootName: path.basename(root),
      // The name and icon of the pages outside every module, in the module switcher.
      ...(rootSettings.title ? { generalTitle: rootSettings.title } : {}),
      ...(rootSettings.icon ? { generalIcon: String(rootSettings.icon) } : {}),
      nav: children,
      // Pages "pages" leaves out: not in the sidebar or the search, but their address still works.
      ...(hiddenPages.length ? { hidden: hiddenPages } : {}),
    },
    pageCount,
    folderCount,
    hiddenPages: hiddenPages.map((p) => p.path),
    downloads,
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

/* Types a folder may offer with "download". They are sent as attachments, never opened in the page. */
const DOWNLOAD_TYPES = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.csv': 'text/csv; charset=utf-8',
  '.zip': 'application/zip',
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
  return isOpenPath(relPath) && Object.prototype.hasOwnProperty.call(CONTENT_TYPES, path.extname(relPath).toLowerCase());
}

function isOpenPath(relPath) {
  return !relPath.split('/').some((s) => !s || s === '..' || s.startsWith('.') || s.toLowerCase() === 'node_modules');
}

/** True when a folder may offer this path as its "download". */
function isDownload(relPath) {
  return isOpenPath(relPath) && Object.prototype.hasOwnProperty.call(DOWNLOAD_TYPES, path.extname(relPath).toLowerCase());
}

/**
 * The file behind a "download" path, or null. `downloads` is the set buildManifest returned: only a file
 * that a meta.json names is ever sent, which is why it may sit in a folder that "exclude" closes.
 */
function resolveDownload(root, relPath, downloads) {
  if (!downloads.has(relPath) || !isDownload(relPath)) return null;
  const file = safeResolve(root, relPath);
  if (!file) return null;
  const realRel = path.relative(realFolder(root), file).split(path.sep).join('/');
  return isDownload(realRel) ? file : null;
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
function resolvePublicFile(root, relPath, settings = {}) {
  const isExcluded = excluder(settings);
  if (!isPublicFile(relPath) || isExcluded(relPath)) return null;
  const file = safeResolve(root, relPath);
  if (!file) return null;
  let realRoot;
  try {
    realRoot = realFolder(root);
  } catch (err) {
    return null;
  }
  const realRel = path.relative(realRoot, file).split(path.sep).join('/');
  return isPublicFile(realRel) && !isExcluded(realRel) ? file : null;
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
  DOWNLOAD_TYPES,
  VIEWER_TYPES,
  FOLDER_FILES,
  SIDEBAR_LABELS,
  MERMAID_ADDONS,
  resolveMermaidAddons,
  resolveNowrapColumns,
  resolveUrl,
  loadSettings,
  parseSettings,
  parseFrontMatter,
  resolveLanguages,
  readMeta,
  isIndexed,
  viewerConfig,
  buildManifest,
  isPublicFile,
  safeResolve,
  resolvePublicFile,
  resolveDownload,
  excluder,
  brandingPaths,
  intoDocs,
  robotsTxt,
};
