---
name: mada-docs
description: Prepare a Markdown folder to be a mada documentation site - front matter, meta.json folder settings, modules, order, excluded and downloadable files, mada.json. Use when setting up a folder for mada, migrating one from Fumadocs or another docs tool, or adding pages or modules to a mada site.
---

# Preparing a folder for mada

mada builds the site from the folder itself: files are pages, folders are sections. Prepare the folder so the sidebar comes out right with the fewest settings.

**The schema is `SCHEMA.md`**, at the root of this repository ([SCHEMA.md](../../../SCHEMA.md)). Read it before writing any key; this skill holds only the judgement the schema does not.

## Steps

### 1. Survey

Count the pages and folders, and list every *distinct shape* of front matter and folder settings, with how many files have each. Find which folders hold sources, raw screenshots or approval files, and what the set exports to (Word, PDF).

Done when every file belongs to a named shape, including the odd ones out.

### 2. Settle the decisions

Propose an answer for each of these from the survey, and ask the user only where the files do not settle it:

| Decision | Default |
| --- | --- |
| Modules or one sidebar | Modules when the first-level folders are separate products or manuals with many pages each; otherwise ordinary sections |
| Numbers in titles ("5.8 Upload Log") | `title` keeps the number, `pageTitle` drops it; the sidebar follows `pageTitle` |
| One folder per page, images beside it | `sidebarCompact: true` |
| Pages left out of the sidebar (cover, approval, preface) | Leave them out of `pages`; their address still opens |
| Files readers must not get (raw screenshots, sources) | `exclude`; leaving a file out of `pages` does not protect it |
| A document per module | `download` in the module's `meta.json`; its folder can stay in `exclude` |
| First paragraph as subtitle | Off (`subtitleFromParagraph: false`) when pages open with real body text and have no `pageSubtitle` |
| Old tool must still read the files | Ask. Moving fully to mada's keys is simpler; keeping both means keeping two schemas in step |

Also settle where to work. When the folder is not in git, **make a copy and check that it is complete before editing**, or get the user's explicit yes to editing without one.

### 3. Convert

More than about ten files: write a conversion script, run it on a copy, read the results for one file of each shape, then run it on the folder. The script must

- stop on a line it cannot read, so no value is dropped silently;
- leave a converted file unchanged on a second run;
- keep line endings and everything below the front matter byte for byte;
- print each value it had to guess, such as a document name that matches no file.

Report dropped keys to the user by name.

### 4. Check

```
node <this skill>/scripts/check.mjs <folder>
```

Then run `node bin/mada.js <folder>` from this repository on a free port (a globally installed `mada` can be older than the schema) and look at the site: one page per module, the sidebar order, a download. Request one excluded file by its address and confirm a 404.

Done when the check reports no errors, every warning is either fixed or explained to the user, and the hidden pages mada names at start are exactly the intended ones.

## Conventions

**Front matter** goes in commented groups, with only the keys the page needs:

```yaml
---
# Metadata
title: 5.8 Upload Log Document
description: How to open the upload log, filter it and read the reason a file failed.
icon: file-clock

# Page
pageTitle: Upload Log Document
pageSubtitle: History of uploaded files.
---
```

- `description` is for search and AI tools: a full sentence that names the subject. `pageSubtitle` is for readers: one short line. Write both only when they differ.
- `pageTitle` equal to `title`, and `sidebarTitle` equal to `pageTitle`, are noise: leave them out.
- `tags` and `updated` only with real values. Take `updated` from the last content change, never from the conversion date.
- One line per value. Lists go in `[a, b]`; nested keys are ignored without a message.

**`meta.json`** goes in every folder whose tidied name is not a good title, and in every module:

```json
{
  "title": "Administration",
  "description": "User guide for the administration module.",
  "icon": "settings",
  "module": true,
  "entry": "0-introduction/preface",
  "download": "00-documents/administration.docx",
  "pages": ["1-organisation", "2-master-data"]
}
```

- Order by number prefixes in names when they exist. Use `pages` to hide something or to break that order; add `"..."` unless hiding is the point, or new pages stay invisible.
- `download` starts at the served folder; `entry` and `pages` start at the folder itself.
- Icons all the way through a level, or none on it.

**Headings**: `##` for tasks or topics, `###` or `####` for the steps in them. All three appear in "On this page".

## Traps

- **Word or PDF export**: Quarto and Pandoc also read front matter. A top-level `title` in an included page can add a heading or replace the document title. When the folder is exported, export one module to a scratch folder and compare before touching the real documents.
- **Addresses come from paths**: renaming files or folders breaks shared links. Change titles in settings instead.
- **`GUIDE.md` is not `index.md`**: only `index.md` is a section's own page. `sidebarCompact` is what makes a folder with a lone `GUIDE.md` show as one page.
- **Settings read at start**: restart mada after upgrading it; a running one keeps its old code.
