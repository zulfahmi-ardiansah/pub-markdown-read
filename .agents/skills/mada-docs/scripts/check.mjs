// Checks a folder prepared for mada. Reads only. Usage: node check.mjs <folder>
// Exit code 1 when there are errors.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] || '.');
const errors = [], warnings = [];
const PAGE = new Set(['title', 'description', 'icon', 'tags', 'updated', 'lang', 'pageTitle', 'pageSubtitle',
  'sidebarTitle', 'sidebarIcon', 'sidebarOrder', 'folderTitle', 'folderIcon', 'folderOrder',
  'nav_title', 'order', 'folder_title', 'folder_icon', 'folder_order']);
const FOLDER = new Set(['title', 'description', 'icon', 'order', 'pages', 'entry', 'module', 'root', 'download']);
const rel = (p) => path.relative(root, p).replace(/\\/g, '/') || '.';

function json(file) {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('must be a JSON object');
    return v;
  } catch (err) { errors.push(`${rel(file)}: ${err.message}`); return null; }
}

if (!fs.existsSync(root)) { console.error(`Folder not found: ${root}`); process.exit(1); }
const settingsFile = path.join(root, 'mada.json');
const settings = (fs.existsSync(settingsFile) && json(settingsFile)) || {};
const closed = (Array.isArray(settings.exclude) ? settings.exclude : [])
  .map((n) => String(n).replace(/\\/g, '/').replace(/^\.?\/+|\/+$/g, '').toLowerCase());
const skipped = (p) => {
  const r = rel(p).toLowerCase(), name = path.basename(r);
  return /^[._]/.test(name) || name === 'node_modules' || closed.some((c) => (c.includes('/') ? r === c : name === c));
};
const counts = { pages: 0, folders: 0, modules: 0 };

function page(file) {
  counts.pages++;
  const src = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const m = src.match(/^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if (!m) {
    if (/^---\n/.test(src)) warnings.push(`${rel(file)}: starts with --- but has no closing ---`);
    if (!/^ {0,3}# \S/m.test(src)) warnings.push(`${rel(file)}: no title and no # heading; the file name is shown`);
    return;
  }
  const meta = {};
  for (const line of m[1].split('\n')) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) { errors.push(`${rel(file)}: mada ignores this front matter line: ${line.trim().slice(0, 60)}`); continue; }
    if (kv[1] in meta) errors.push(`${rel(file)}: "${kv[1]}" appears twice`);
    meta[kv[1]] = kv[2].trim();
    if (!PAGE.has(kv[1])) warnings.push(`${rel(file)}: unknown key "${kv[1]}"`);
    if (/^[|>][+-]?$/.test(kv[2].trim())) errors.push(`${rel(file)}: "${kv[1]}" must be written on one line`);
  }
  if (!meta.title && !meta.pageTitle && !/^ {0,3}# \S/m.test(src.slice(m[0].length))) {
    warnings.push(`${rel(file)}: no title and no # heading; the file name is shown`);
  }
  if (meta.pageTitle && meta.pageTitle === meta.title) warnings.push(`${rel(file)}: pageTitle repeats title`);
  if (meta.updated && !/^["']?\d{4}-\d{2}-\d{2}\b/.test(meta.updated)) warnings.push(`${rel(file)}: "updated" is not YYYY-MM-DD`);
}

function folder(dir, meta, file) {
  const at = rel(file);
  for (const k of Object.keys(meta)) if (!FOLDER.has(k)) warnings.push(`${at}: unknown key "${k}"`);
  if (meta.module === true || meta.root === true) {
    if (path.dirname(dir) === root) counts.modules++;
    else errors.push(`${at}: only a first-level folder can be a module`);
  }
  const isPage = (name) => fs.existsSync(path.join(dir, name.replace(/\.md$/i, '') + '.md'));
  if (meta.entry && !isPage(String(meta.entry))) errors.push(`${at}: "entry" is not a page: ${meta.entry}`);
  if (meta.download && !fs.existsSync(path.join(root, String(meta.download)))) errors.push(`${at}: "download" not found: ${meta.download}`);
  if (meta.pages === undefined) return;
  if (!Array.isArray(meta.pages)) { errors.push(`${at}: "pages" must be a list`); return; }
  const seen = new Set();
  for (const p of meta.pages.map(String)) {
    if (p === '...') continue;
    if (seen.has(p)) warnings.push(`${at}: "${p}" is listed twice`);
    seen.add(p);
    if (!isPage(p) && !fs.existsSync(path.join(dir, p))) errors.push(`${at}: "pages" names something that does not exist: ${p}`);
  }
}

(function walk(dir) {
  for (const name of ['meta.json', '_folder.json']) {
    const file = path.join(dir, name);
    if (!fs.existsSync(file)) continue;
    counts.folders++;
    const meta = json(file);
    if (meta) folder(dir, meta, file);
  }
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (skipped(p)) continue;
    if (e.isDirectory()) walk(p);
    else if (/\.md$/i.test(e.name)) page(p);
  }
})(root);

const show = (label, list) => {
  if (!list.length) return;
  console.log(`\n${label} (${list.length})`);
  list.slice(0, 50).forEach((l) => console.log(`  ${l}`));
  if (list.length > 50) console.log(`  ... and ${list.length - 50} more`);
};
console.log(`${counts.pages} pages, ${counts.folders} folder settings, ${counts.modules} modules`);
show('Errors', errors);
show('Warnings', warnings);
if (!errors.length && !warnings.length) console.log('No problems found.');
process.exitCode = errors.length ? 1 : 0;
