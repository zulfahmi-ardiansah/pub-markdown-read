# How to Set Up a mada Site

This guide explains how [mada](README.md) reads a folder: which files become pages, how folders become sections, and what you can put in the `mada.json` settings file. Each part is explained in plain words, with a small example.

**The key idea:** the folder *is* the site. You don't list pages anywhere. mada looks at your files and builds the sidebar from them, so adding a page means adding a file.

---

## The Big Picture

A mada site is made of a few kinds of things:

| Thing | What it is | Where it lives |
| --- | --- | --- |
| **Page** | One Markdown file, shown as one page in the sidebar. | `name.md` |
| **Translation** | The same page in another language, sitting next to the original. | `name.en.md` |
| **Section** | A folder that contains pages. It becomes a collapsible group in the sidebar. | any folder |
| **Front matter** | A few settings at the top of a page: its title, icon and position. | top of a `.md` file |
| **Folder settings** | A section's title, icon, position and contents. | `meta.json` in the folder |
| **Module** | A first-level folder with a sidebar of its own. | `"module": true` in its `meta.json` |
| **Site settings** | The site name, colours, languages and more. | `mada.json` in the root folder |

Here is a complete, working site:

```text
handbook/
├── mada.json
├── index.md
└── guides/
    ├── meta.json
    ├── install.md
    └── first-steps.md
```

`mada.json`:

```json
{ "name": "Handbook" }
```

`guides/meta.json`:

```json
{ "title": "Guides", "icon": "book-open" }
```

`guides/install.md`:

```markdown
---
title: Installing the App
icon: download
sidebarOrder: 1
---

Follow these steps to install the app on your computer.

## Download

Get the installer from the downloads page.
```

Run `mada handbook` and you get a site called "Handbook" with a home page and a "Guides" section holding two pages, "Installing the App" first.

---

## Five Rules to Remember

1. **A page is a `.md` file.** Other files are ignored, except images and other media that pages show.
2. **`index.md` comes first.** In the root folder it is the home page. In any other folder it is the first page of that section.
3. **Translations sit next to the original.** `install.md` is the default language and `install.en.md` is English. See [Languages](#languages).
4. **Names starting with `.` or `_` are skipped.** Use it for drafts: a `_drafts/` folder is never shown. `node_modules` is skipped as well.
5. **Everything is optional.** A folder of plain `.md` files with no settings at all is a valid site.

---

## Pages

A page is any `.md` file. Its sidebar title is taken from the first of these that exists:

1. `sidebarTitle` in the front matter;
2. `pageTitle` in the front matter;
3. `title` in the front matter;
4. the first `# Heading` in the file;
5. the file name, tidied up: `02-first-steps.md` becomes "First Steps".

With `"sidebarLabels": "filename"` in `mada.json` (or `--sidebar-labels filename`), the sidebar skips these rules and shows the file name as it is, without `.md`: `02-first-steps.md` becomes "02-first-steps". The page itself still shows its own title at the top.

### Front matter

Front matter is an optional block of `key: value` lines between two `---` lines, at the very top of the file:

```markdown
---
# Metadata
title: Installing the App
description: How to install the app on Windows, macOS and Linux.
icon: download
tags: [setup, download, installer]
updated: 2026-12-19
lang: en

# Page
pageTitle: Install the App on Your Computer
pageSubtitle: It takes about five minutes.

# Sidebar
sidebarTitle: Install
sidebarOrder: 1
---
```

Every key is optional. Most pages need only `title` and `description`; the `page` and `sidebar` keys are for when one place should show something different.

| Key | What it does |
| --- | --- |
| `title` | The name of the page. Used for the page, the browser tab and the sidebar unless the keys below replace it. |
| `description` | What the page is about, in a sentence. Shown under the title unless `pageSubtitle` replaces it. |
| `icon` | The icon of the page, shown in the sidebar. See [Icons](#icons). |
| `tags` | Topics and search terms, on one line: `[setup, download]`. Used by the [search for AI assistants](guides/mcp.md), and for other tools. |
| `updated` | The date the content last changed, as `YYYY-MM-DD`. For other tools. |
| `lang` | The language the page is written in, as a code such as `id` or `en`. For other tools. |
| `pageTitle` | The large title at the top of the page. It replaces a `# Heading` on the first line, the browser tab uses it too, and the sidebar follows it unless `sidebarTitle` is set. |
| `pageSubtitle` | The text under the title. |
| `sidebarTitle` | A title for the sidebar only. Useful when the full title is long. |
| `sidebarIcon` | A different icon for the sidebar only. Rarely needed. |
| `sidebarOrder` | A number that sets the position in the sidebar. See [Ordering](#ordering). |

**For other tools** means mada does not show the key to readers. Its [search for AI assistants](guides/mcp.md) matches `tags` and passes on `tags` and `updated`. `tags`, `updated` and `lang` are there for tools that read the same files, such as an AI assistant that searches your documents (RAG), which can use them to filter and to prefer recent pages. In mada, the language of a page always comes from its file name, so keep `lang` the same as that. See [Languages](#languages).

When a key is missing or left empty, the next source in the row is used:

| Place | Taken from |
| --- | --- |
| Page title | `pageTitle`, `title`, the `# Heading` on the first line, the sidebar title |
| Text under the title | `pageSubtitle`, `description`, the paragraph right after a `# Heading` on the first line |
| Sidebar | `sidebarTitle`, `pageTitle`, `title`, the first `# Heading`, the file name |
| Browser tab | `pageTitle`, `title`, the first `# Heading`, the page title |

For example, this page keeps its number in the file but shows "Upload Log" on the page and in the sidebar:

```markdown
---
pageTitle: Upload Log
---

# 5.8 Upload Log
```

When the subtitle comes from the front matter, the first paragraph stays in the page as normal text. To keep it there on every page, even without a subtitle, set `"subtitleFromParagraph": false` in `mada.json` or run mada with `--no-paragraph-subtitle`.

**Writing values.** Values can be written with or without quotes, but write numbers without them. Only single `key: value` lines are read: nested values and lists spread over several lines are not supported.

**Comments** start with `#`, on a line of their own or after a value with a space before the `#`. Put a value that contains a space and `#` in quotes: `title: "Ticket #12"`.

**Older names** still work: `nav_title` for `sidebarTitle`, and `order` for `sidebarOrder`. If a page has both, the new name wins.

**Without front matter**, a page can still have a title and subtitle: a `# Heading` on the first line becomes the title, and the paragraph right after it becomes the subtitle.

```markdown
# Installing the App

How to install the app on Windows, macOS and Linux.

## Download
```

---

## Sections (Folders)

Every folder that contains at least one page becomes a section in the sidebar. Folders can be nested as deep as you like. Empty folders, and folders with only images, are not shown.

A section's title is the folder name, tidied up: `01-getting-started` becomes "Getting Started". To change that, add a `meta.json` file inside the folder:

```json
{
  "title": "Getting Started",
  "description": "First steps for new staff.",
  "icon": "rocket",
  "pages": ["install", "first-steps", "..."]
}
```

| Key | What it does |
| --- | --- |
| `title` | The section title: a plain string, or one title per language, such as `{ "id": "Memulai", "en": "Getting Started" }`. |
| `description` | What the section is about. For other tools; mada does not show it. |
| `icon` | An icon next to the title. See [Icons](#icons). |
| `order` | A number that sets the section's position among its neighbours. |
| `pages` | What the section shows, and in which order. See [Ordering](#ordering). |
| `entry` | The page that comes first, as a path inside the folder without `.md`. It may be a page that `pages` leaves out. |
| `module` | `true` gives the folder a sidebar of its own. See [Modules](#modules). |
| `download` | A file to offer while a module is open. See [Modules](#modules). |

`meta.json` is also the file Fumadocs reads, and `title`, `description`, `icon` and `pages` mean the same there. The older name `_folder.json` still works; where both exist, `meta.json` wins key by key.

**Instead of `meta.json`**, you can put a title, icon and position in the front matter of the folder's `index.md`, with a `folder` prefix. This keeps a section in a single file:

```markdown
---
title: Menu Overview
folderTitle: Menu
folderIcon: coffee
folderOrder: 2
---
```

If both exist, `meta.json` wins. The older names `folder_title`, `folder_icon` and `folder_order` still work.

With `"sidebarLabels": "filename"`, a section is labelled with its folder name exactly as it is, and the `title` from `meta.json` or `folderTitle` is ignored. Icons and order still apply.

### Compact sidebar

When every page sits in a folder of its own, next to its images, the sidebar gets a section for each page. With `"sidebarCompact": true` in `mada.json`:

- a folder that holds a single page is shown as that page;
- a folder with an `index.md` opens it from the section's own row, instead of listing it below;
- a folder whose `meta.json` names an `entry` does the same with that page. Modules keep their `entry` in the list.

---

## Modules

A large site can be split into modules. The sidebar then starts with a switcher: pick a module and the sidebar shows only its pages. Mark a folder as a module in its own `meta.json`:

```json
{
  "title": "Administration",
  "icon": "settings",
  "module": true,
  "entry": "0-introduction/overview",
  "download": "files/administration.docx",
  "pages": ["1-organisation", "2-master-data"]
}
```

- **Only folders directly inside the served folder can be modules.** Without `"module": true`, such a folder is an ordinary section. Fumadocs calls this key `root`, and mada reads that name too.
- **Opening a page opens its module**, so links work from anywhere. Search covers every module.
- **"General"** in the switcher holds the pages outside every module and lists all modules as sections. To change its name and icon, add a `meta.json` with `title` and `icon` to the served folder itself. It appears when at least one page is outside the modules.
- **`download`** adds a "Download module document" button at the top of every page of the module. The path starts at the served folder. Allowed types are PDF, DOCX, XLSX, PPTX, CSV and ZIP. The file may sit in a folder that `exclude` closes; only files named this way can be downloaded from there.

---

## Ordering

If the folder's `meta.json` has a `pages` list, the sidebar follows it: names of files (with or without `.md`) and folders, in the order you want.

- **What the list leaves out is hidden** from the sidebar, the search and the previous and next links. Its address still works, so this is not a way to keep a page secret. mada names the hidden pages when it starts.
- **`"..."`** stands for everything not listed, so nothing is hidden.
- **`index.md`** always comes first and need not be listed.

Without `pages`, a folder is sorted like this:

1. `index.md` always comes first.
2. Then everything with an order number (`sidebarOrder` for a page, `order` in `meta.json` for a section), from low to high.
3. Then everything without one, alphabetically. Numbers in names sort naturally, so `2-setup` comes before `10-advanced`.

A leading number in a name, like `01-` or `5.8-`, is removed from the displayed title, so you can also order by renaming files.

---

## Languages

A site can have one language or several. By default it has one: English.

To add languages, list them in `mada.json`:

```json
{
  "i18n": {
    "defaultLanguage": "id",
    "languages": ["id", "en"]
  }
}
```

Then write each page in the default language as `name.md`, and its translations as `name.<language>.md`:

```text
install.md        Indonesian (the default language)
install.en.md     English
```

| Key in `i18n` | Default | What it does |
| --- | --- | --- |
| `defaultLanguage` | `"en"` | The language of files without a suffix. It is also shown first. |
| `languages` | the default language only | Every language the site offers, as short codes such as `"en"`, `"id"` or `"de"`. |
| `enabled` | `true` | `false` turns translations off: only default-language files are shown, and the language switch disappears. |

**How readers see it:**

- The language switch is in **Preferences**, at the bottom of the sidebar. The first visit uses the browser's language when the site offers it, otherwise the default language.
- A page without a translation is shown in the default language, with a notice saying so.
- Section titles can be translated with a per-language `title` in `meta.json`, as shown in [Sections](#sections-folders).

The interface text (buttons, menus and messages) is built in for Indonesian (`id`) and English (`en`). Other languages get the English interface unless you translate it with [`labels`](#labels).

---

## The Settings File (`mada.json`)

`mada.json` sits in the root of the served folder. It is a JSON object, and every key in it is optional. Here is one that uses every key:

```json
{
  "name": "Team Handbook",
  "shortName": "Handbook",
  "version": "v2.1",
  "versionPosition": "beside",
  "logo": { "light": "img/logo.svg", "dark": "img/logo-white.svg" },
  "logoSize": 30,
  "showName": true,
  "favicon": "img/favicon.png",
  "color": { "light": "#005eb8", "dark": "#5aa7f5" },
  "shell": { "light": "#06244a", "dark": "#061630" },
  "fontSize": 15,
  "sidebarLabels": "title",
  "sidebarCompact": false,
  "exclude": ["raw-images"],
  "indexing": true,
  "mermaidAddons": ["elk", "logos"],
  "nowrapColumns": ["No", "Code", "Priority"],
  "liveReload": true,
  "port": 3000,
  "url": "https://example.com/docs/",
  "subtitleFromParagraph": true,
  "i18n": { "defaultLanguage": "id", "languages": ["id", "en"] },
  "labels": { "en": { "search": "Find" } }
}
```

| Key | Type | Default | What it does |
| --- | --- | --- | --- |
| `name` | text | the folder name | The site name, shown in the sidebar and the browser tab. Its first letter is used as the logo when there is no `logo`. The `--name` option overrides it for one run. |
| `shortName` | text | `name` | A shorter name for the sidebar only. The browser tab and the sign-in page keep `name`. Not used in a run with `--name`. |
| `version` | text | none | A short label with the site name, such as a version. |
| `versionPosition` | `"beside"` or `"below"` | `"beside"` | Whether `version` sits next to the name or on a line under it. Without a name next to the logo, it is always beside. |
| `logo` | path, or `light` and `dark` paths | none | An image shown in place of the letter tile. |
| `logoSize` | number | `30` | The height of the logo in the sidebar in pixels, from 16 to 64. A very wide logo is limited by its width instead. |
| `showName` | `true` or `false` | `true` without a logo, `false` with one | Whether the name is shown next to the logo. Set it to `false` when the logo already contains the name. |
| `favicon` | path | mada's icon | The small icon in the browser tab. SVG, PNG and ICO all work. The `--favicon` option overrides it for one run. |
| `color` | colour, or `light` and `dark` colours | blue | The accent colour of links, highlights and the active page. |
| `shell` | colour, or `light` and `dark` colours | navy | The colour of the frame around the page and behind the sidebar. |
| `fontSize` | number | `15` | The reading text size in pixels, from 12 to 24. Headings, tables and code follow it. Readers can still change it in Preferences. |
| `sidebarLabels` | `"title"` or `"filename"` | `"title"` | What the sidebar shows. `"title"` uses the page and section titles described in [Pages](#pages) and [Sections](#sections-folders). `"filename"` uses the file names (without `.md`) and folder names exactly as they are, which suits folders of reports or test results whose names already say what they are. The `--sidebar-labels` option overrides it for one run. |
| `sidebarCompact` | `true` or `false` | `false` | Shows a folder with one page as that page, and opens a section's `index.md` or `entry` from its own row. See [Compact sidebar](#compact-sidebar). |
| `exclude` | list of names | none | Files and folders that are neither shown nor served, and that `mada build` leaves out. A name such as `"raw-images"` matches at any depth; `"guides/old"` is one path. Letter case is ignored. |
| `indexing` | `true` or `false` | `false` | `true` lets search engines index the site. By default they are asked to leave it out. The `--publish` option does the same for one run. See [Search Engine Visibility](guides/deployment.md#search-engine-visibility). |
| `mermaidAddons` | list of names | none | Extra diagram features to allow: `elk`, `tidy-tree`, `zenuml`, `logos`, `mdi`. See [Diagram add-ons](#diagram-add-ons). The `--mermaid-addons` option overrides it for one run. |
| `nowrapColumns` | list of header texts | none | Table columns whose cells stay on one line, such as short codes, numbers and dates. A column is picked by its header text, case ignored, in every table of the site. A table that grows too wide scrolls sideways. On a site with two languages, list both headers: `["Code", "Kode"]`. The `--nowrap-columns` option overrides it for one run. |
| `liveReload` | `true` or `false` | `true` | Whether open pages offer a refresh when files in the folder change. With `false`, edits show when a page is reloaded, which suits a site that others are reading. Has no effect on `mada build`. The `--no-live-reload` option does the same for one run. |
| `port` | number from 0 to 65535 | `3000` | The port `mada` listens on. `0` picks a free one. A change takes effect the next time mada starts. Has no effect on `mada build`. The `--port` option overrides it for one run. |
| `url` | full web address | taken from the request | The address readers open, including any path. Set it when a reverse proxy serves the site under a path such as `/docs/`, so the links AI assistants receive over MCP include that path. It takes precedence over the `X-Forwarded-Prefix` header a proxy may send. Has no effect on `mada build`. See [Behind a Reverse Proxy](guides/mcp.md#behind-a-reverse-proxy). |
| `subtitleFromParagraph` | `true` or `false` | `true` | Whether a page without `pageSubtitle` or `description` shows the paragraph right after its `# Heading` as the subtitle. With `false`, that paragraph stays in the page and no subtitle is shown. The `--no-paragraph-subtitle` option does the same for one run. |
| `password` | text (a hash) | none | Set with `--password` and removed with `--remove-password`. mada stores a scrypt hash, never the password itself. Readers then sign in before they see the site. Don't write a password here by hand: mada refuses to start until the value is a hash it made. See [Password Protection](guides/deployment.md#password-protection). |
| `i18n` | object | English only | The site's languages. See [Languages](#languages). |
| `labels` | object | built in | Your own interface text. See [Labels](#labels). |

### Paths

`logo` and `favicon` paths are relative to the served folder, so `"img/logo.svg"` means `my-docs/img/logo.svg`. Full web addresses (`https://…`) also work.

### Colours

A colour can be one value for both themes, or a pair:

```json
"color": "#0f766e"
```

```json
"color": { "light": "#0f766e", "dark": "#2dd4bf" }
```

Use any CSS colour, such as `#0f766e` or `rgb(15 118 110)`. For the dark theme, pick a lighter shade so links stay readable on the dark background. `shell` should stay dark in both themes, because the sidebar text on it is light.

### Labels

`labels` replaces interface text, per language. Write the language code, then the texts to replace:

```json
"labels": {
  "en": { "search": "Find", "onThisPage": "Contents" },
  "id": { "search": "Telusuri" }
}
```

Anything you leave out keeps its built-in text. The most useful keys:

| Key | Built-in English text |
| --- | --- |
| `search` | Search and discover |
| `searchPlaceholder` | Search documentation… |
| `onThisPage` | On this page |
| `copyMarkdown` | Copy Markdown |
| `prev`, `next` | Previous Page, Next Page |
| `notFound` | Page not found |
| `backHome` | Back to home |
| `preferences` | Preferences |
| `readingTime` | {n} min read (`{n}` is replaced by the number) |
| `notTranslated` | This page is not available in {lang} yet. Showing the {fallback} version. |

The full list is the `LABELS` object near the top of [serve/assets/app.js](serve/assets/app.js).

---

## Icons

Icons come from [Lucide](https://lucide.dev/icons). Use the icon's name as shown on that site, in lowercase with dashes: `rocket`, `book-open`, `list-checks`, `circle-help`. The spelling used in code, such as `BookOpen`, works too.

An unknown name shows no icon. Nothing breaks, so check the spelling if an icon is missing.

---

## Writing Pages

Pages use standard Markdown, with a few extras.

### Links between pages

Link to other pages by their file, with a relative path. mada turns these into links that work in the site:

```markdown
See [Installing the App](install.md) or the [FAQ](../help/faq.md).
```

To link to a heading, add `#` and the heading's anchor. Anchors are the heading text in lowercase, with spaces and punctuation turned into dashes: `## First Steps` becomes `#first-steps`.

```markdown
Read [the download step](install.md#download).
```

Always link to the default-language file (`install.md`, not `install.en.md`). Readers stay in their own language automatically.

### Images

Write image paths relative to the page, like links:

```markdown
![Setup screen](img/setup.png)
```

Supported formats are PNG, JPEG, GIF, WebP, AVIF, SVG and ICO. PDF, MP4, WebM and MP3 files can be linked to as well.

### Callouts

Callouts are highlighted boxes, written like GitHub's:

```markdown
> [!NOTE]
> Useful information that readers should know.
```

| Type | Use it for |
| --- | --- |
| `[!NOTE]` | Background information. |
| `[!TIP]` | A better or faster way to do something. |
| `[!IMPORTANT]` | Something readers must not miss. |
| `[!WARNING]` | Something that can cause problems. |
| `[!CAUTION]` | Something dangerous or hard to undo. |

### Code

Fenced code blocks are highlighted when you name the language:

````markdown
```json
{ "name": "Handbook" }
```
````

Common languages such as `bash`, `json`, `yaml`, `js`, `ts`, `python`, `sql`, `html` and `css` are supported.

### Diagrams

A code block in the `mermaid` language is drawn as a diagram with [Mermaid](https://mermaid.js.org): flowcharts, sequence diagrams, timelines, entity-relationship diagrams and more.

````markdown
```mermaid
flowchart LR
    accTitle: Publishing a page
    write[Write the page] --> check{Looks right?}
    check -- No --> write
    check -- Yes --> publish([Publish])
```
````

| Good to know | Details |
| --- | --- |
| Look | Diagrams take the site's accent colour and font, and switch with the light and dark themes. |
| Enlarging | Readers click a diagram to open it in the lightbox, like an image. |
| `accTitle:` | Optional. Names the diagram for screen readers and becomes the caption in the lightbox. |
| Mistakes | A diagram that can't be drawn shows the reason and its code, so you can fix it. |
| Loading | Mermaid is downloaded only for pages with a diagram, about 1.7 MB the first time. Without internet access, the code is shown. |
| Links | Clickable nodes (`click`) are switched off. Use a normal Markdown link below the diagram. |
| Own settings | A diagram can set its own Mermaid options in a `---` header, such as `look: handDrawn`. They apply to that diagram only. |

#### Diagram add-ons

Some Mermaid features live in separate packages. They are off by default, because each one is an extra download. Turn on the ones you need with `mermaidAddons` in `mada.json`:

```json
"mermaidAddons": ["elk", "logos"]
```

| Add-on | What it adds | Download |
| --- | --- | --- |
| `elk` | The ELK layout, which arranges large or crowded flowcharts with fewer crossing lines. | about 0.5 MB |
| `tidy-tree` | The tidy-tree layout for mind maps, which spreads branches to both sides. | about 0.01 MB |
| `zenuml` | `zenuml` diagrams, a sequence diagram written like code. | about 0.6 MB |
| `logos` | Brand logos (`logos:aws`, `logos:postgresql` …) for architecture diagrams and icon shapes. | about 3 MB |
| `mdi` | Material Design Icons (`mdi:coffee`, `mdi:server` …). | about 0.55 MB |

An add-on is downloaded only when a page uses it, so turning one on costs nothing on pages that don't. A diagram asks for a layout in its header:

````markdown
```mermaid
---
config:
  layout: elk
---
flowchart TD
    order[Order] --> brew[Brew] --> serve[Serve]
```
````

Icons are written as `pack:name`. Browse the names at [icon-sets.iconify.design](https://icon-sets.iconify.design/):

````markdown
```mermaid
architecture-beta
    group cloud(logos:aws)[Cloud]
    service db(logos:postgresql)[Database] in cloud
```
````

When an add-on is off, a diagram that asks for its layout is drawn with the standard layout, a `zenuml` diagram shows "This diagram could not be drawn", and its icons show as question marks.

### Formulas

Formulas are written in LaTeX and drawn with [KaTeX](https://katex.org). Put a formula between single dollar signs to keep it in the sentence, or between double ones to give it its own line:

```markdown
The yield is $18 \times 2 = 36$ grams.

$$\text{Ratio} = \frac{\text{Yield}}{\text{Dose}}$$
```

| Good to know | Details |
| --- | --- |
| Where | In paragraphs, lists and table cells. In a table, write `\vert` instead of the bar character. |
| Prices | `$5` and `$10` in a sentence stay as they are. Write `\$` when a dollar sign is still read as a formula. |
| Spaces | No space right inside single dollar signs: `$x + y$`, not `$ x + y $`. |
| Mistakes | A formula that can't be read shows its source. Point at it to see the reason. |
| Loading | KaTeX is downloaded only for pages with a formula, about 0.1 MB the first time. Without internet access, the source is shown. |
| Support | KaTeX covers most of LaTeX's math; see [its list](https://katex.org/docs/support_table). |

### Other extras

| Extra | How to write it |
| --- | --- |
| Tables | Standard Markdown tables. Wide tables scroll sideways on small screens. |
| Collapsible blocks | `<details><summary>Question</summary>Answer</details>`, with blank lines around the answer if it contains Markdown. |
| Keyboard keys | `<kbd>Ctrl</kbd> + <kbd>K</kbd>` |
| Lists in tables | `<ul><li>One</li><li>Two</li></ul>` inside a cell. |

HTML is allowed, but it is cleaned before display: scripts, `<style>` blocks and form fields are removed.

---

## When Something Is Wrong

mada reports problems in the terminal or on the page:

| Message | What it means | How to fix it |
| --- | --- | --- |
| `mada: folder not found` | The folder given to mada doesn't exist. | Check the path. |
| `mada.json is not valid JSON` | A syntax error in the settings. The message gives the line and column. | Look for a trailing comma or single quotes. |
| `"password" in mada.json is not a hash made by mada` | `password` was typed by hand or damaged. mada won't start rather than serve the site unprotected. | Run `mada <folder> --password`. |
| `mada.json must contain a JSON object` | The file holds something else, such as a list. | Wrap the settings in `{ }`. |
| `Skipping invalid …/meta.json` | A folder's settings file is broken. The section still shows, with default settings. | Fix the JSON in that file. |
| "Could not load the configuration" (on the page) | The page couldn't read the site settings. The reason is shown below. | Fix `mada.json`. While mada is serving, the page then offers a refresh; otherwise reload it. |
| "This page is not available in … yet" (on the page) | The page has no translation for the reader's language. | Add `name.<language>.md`, or leave it: the default language is shown. |
| "Page not found" (on the page) | The address doesn't match any page. Similar pages are suggested. | Check the link. Pages that were renamed get a new address. |
| "This diagram could not be drawn" (on the page) | A `mermaid` block has a syntax error, or uses a diagram type whose add-on is off. The message gives the reason. | Fix the diagram code, or turn on the add-on in [`mermaidAddons`](#diagram-add-ons). [mermaid.live](https://mermaid.live) shows mistakes as you type. |
| `Unknown Mermaid add-on` | `mermaidAddons` or `--mermaid-addons` names an add-on mada doesn't have. | Use `elk`, `tidy-tree`, `zenuml`, `logos` or `mdi`. |

---

## Tips for Good Docs

- **Start every page with one sentence** saying what it covers. It becomes the subtitle by default and helps search.
- **Use `##` for main sections, then `###` and `####` below them.** These three levels appear in the "On this page" list.
- **Keep sections small.** About seven pages per section is easy to scan. Use sub-folders for more.
- **Give every page and section an icon**, or none at all. A sidebar where only some items have icons looks uneven.
- **Use `sidebarTitle` for long titles.** Keep the full title for the page and a short one for the sidebar.

A full example that uses every feature is in [docs/](docs/). Run `npm start` in this repository to see it.
