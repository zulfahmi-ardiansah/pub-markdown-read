# mada — Markdown Folders as Documentation Sites

![Version](https://img.shields.io/badge/version-0.9.0-blue?style=flat-square) ![Language](https://img.shields.io/badge/language-JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black) ![Node](https://img.shields.io/badge/node-18%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white) ![Dependencies](https://img.shields.io/badge/dependencies-0-success?style=flat-square)

**mada turns a folder of Markdown files into a documentation site.** Point it at a folder and you get a site with a sidebar, search, a table of contents, light and dark themes and support for two or more languages. Your files stay plain Markdown: each folder becomes a sidebar section and each file becomes a page.

Most documentation tools ask for a project setup, a build step, a theme and a config file before the first page appears. mada skips all of that. It is **a small Node.js command with zero dependencies**, and it works in two ways:

- **Serve**, with `mada .`, to publish a folder straight away. Edit a page and the open browser offers a refresh.
- **Build**, with `mada build`, to write a static site that any web host can serve.

See [Usage](#usage) to get started, or [SCHEMA.md](SCHEMA.md) to learn how pages, folders and `mada.json` work.

![The example handbook served by mada](media/preview.png)

---

## Built for Documentation

- **Navigation:** the sidebar mirrors your folders, with icons, collapsible sections, breadcrumbs and previous/next links at the end of every page.
- **Search:** press <kbd>Ctrl</kbd> + <kbd>K</kbd> to search the full text of every page. Matching words are highlighted in the results.
- **Reading:** a table of contents that follows your scroll position, a link on every heading, an estimated reading time and a button that copies the page as Markdown.
- **Markdown:** tables, GitHub-style callouts (`> [!NOTE]`), highlighted code, images, collapsible `<details>` blocks and links between pages.
- **Diagrams:** a ` ```mermaid ` code block becomes a [Mermaid](https://mermaid.js.org) diagram in the site's colours. It follows the theme and opens in the lightbox. Extra layouts (ELK, tidy tree), ZenUML and icon packs can be turned on when needed. See [SCHEMA.md](SCHEMA.md#diagrams).
- **Formulas:** LaTeX between `$…$` or `$$…$$` is drawn with [KaTeX](https://katex.org). See [SCHEMA.md](SCHEMA.md#formulas).
- **Images:** click an image to open it in a lightbox, then zoom with the buttons, the mouse wheel or <kbd>+</kbd> <kbd>-</kbd> <kbd>0</kbd>, and drag to look around.
- **Languages:** put a translation next to the original (`setup.md` and `setup.en.md`) and readers get a language switch. Pages without a translation fall back to the default language, with a notice.
- **Preferences:** readers choose a light, dark or system theme and a text size, and can collapse the sidebar. The choices are remembered.
- **Mobile:** the sidebar becomes a drawer, and every control has a touch-sized target.
- **Privacy:** search engines are asked to stay away unless you add `--publish`. See [Search Engines](#search-engines).
- **Live reload:** while mada serves a folder, open pages notice when a file changes and offer a refresh.
- **AI assistants:** Claude, Antigravity and other MCP clients can search and read the site at `/mcp`. See [AI Assistants (MCP)](#ai-assistants-mcp).
- **Password:** `--password` puts the site behind a password, storing only a scrypt hash of it. See [Password Protection](#password-protection).

### What mada serves

mada is meant to be pointed at a folder and left running, so it is strict about what it hands out:

- Only Markdown files and media (images, PDF, audio and video) from the folder are served, plus the documents a module names as its `download`. `exclude` in `mada.json` closes more.
- Hidden files such as `.env`, the `mada.json` settings file, `node_modules` and anything outside the folder are never served, however the URL is written. That includes a symlink pointing at one, and on Windows a short name such as `PRIVAT~1` for `.private`.
- It answers only to `localhost`, IP addresses and the computer's own name. A website that points its own domain at your computer (DNS rebinding) gets nothing. Add other names with `--allowed-host`.
- By default it listens on this computer only. Other devices can reach it only after you add `--host 0.0.0.0`.
- With a password set, a reader who hasn't signed in gets only the sign-in page and `robots.txt`.
- Page content is cleaned before it is shown. Scripts, style blocks and form fields in Markdown are removed.

---

## How It Works

| # | Step | What happens |
| --- | --- | --- |
| 1 | Read settings | `mada.json` in the folder is read on every request, so changes apply on the next reload. Every setting is optional. |
| 2 | Scan | The folder is walked. Files are grouped by page (`x.md` with `x.en.md`), their front matter is read, and the sidebar tree is sorted. |
| 3 | Serve | The viewer in [serve/](serve/) is sent as is. Its settings (`config.json`) and sidebar (`docs.json`) are generated from steps 1 and 2. Pages and images come straight from the folder. The folder is watched, and open pages are told when it changes. The sidebar is kept in memory until a file changes, and text is sent compressed (Brotli or gzip), so one mada serves a whole team. |
| 4 | Render | In the browser, the viewer turns the Markdown into HTML, cleans it, rewrites links between pages and builds the table of contents and the search index. |
| 5 | Build (optional) | `mada build` writes the same files into a folder, ready for static hosting. |

---

## Requirements

### Node.js

**Node.js 18 or later** is required. Version 24 is the one that was tested. Download it from [nodejs.org](https://nodejs.org). Nothing else needs installing: mada has no npm dependencies.

### Browser

Readers need a modern browser with internet access. The viewer loads its libraries (Alpine.js, markdown-it, DOMPurify, MiniSearch, Lucide icons, highlight.js and Tailwind) from the jsDelivr CDN, and the Inter font from Google Fonts. Mermaid and KaTeX come from the same CDN, only for pages that have a diagram or a formula. Each script is pinned to an exact version and checked with a hash. See [Libraries](#libraries) for what each one does and its license.

---

## Installation

1. **Get the code.** Clone or download this repository. There is nothing to install.
2. **Check that it works.** From the repository root, run:
   ```bash
   npm start
   ```
   This serves the example handbook in [docs/](docs/). Open http://localhost:3000 in your browser.

### Install the `mada` command

To use `mada` in any folder, install it globally from the public GitHub repository:

```bash
npm install -g https://github.com/zulfahmi-ardiansah/pub-markdown-read/archive/refs/heads/master.tar.gz
```

npm downloads the repository as an archive and installs the command under the name `mada`. Check it with `mada --version`.

| To install… | Run this |
| --- | --- |
| The latest version (`master` branch) | `npm install -g https://github.com/zulfahmi-ardiansah/pub-markdown-read/archive/refs/heads/master.tar.gz` |
| A released version | `npm install -g https://github.com/zulfahmi-ardiansah/pub-markdown-read/archive/refs/tags/v0.9.0.tar.gz` |
| A fixed commit | `npm install -g https://github.com/zulfahmi-ardiansah/pub-markdown-read/archive/<commit-sha>.tar.gz` |

> **Warning:** for a global install, use the archive address above, not `github:…` or `git+https://…`. With npm 11, a global install from a git address links `mada` to a temporary folder that npm deletes straight away, and `mada` then fails with `Cannot find module …\node_modules\mada\bin\mada.js`. Installing inside a project (below) is not affected.

> **Note:** npm doesn't update a GitHub install by itself. See [Update mada](#update-mada).

### Install it in a project

To keep the docs tool with a project, so teammates get the same version, install it as a development dependency:

```bash
npm install --save-dev github:zulfahmi-ardiansah/pub-markdown-read
```

Then run it with `npx mada docs`, or add scripts to your `package.json`:

```json
{
  "scripts": {
    "docs": "mada docs",
    "docs:build": "mada build docs --out dist"
  }
}
```

### Offline methods

| Method | Best for | Run this |
| --- | --- | --- |
| **Link the folder** | Working on mada itself | `npm link` (inside the mada folder) |
| **From a local folder** | A machine without access to GitHub | `npm install -g /path/to/pub-markdown-read` |
| **From a packed file** | Sharing a fixed version with no network access | `npm install -g /path/to/mada-0.9.0.tgz` |

**To make the packed file**, run `npm pack` from the repository root. It creates `mada-0.9.0.tgz`, about 107 kB, holding the command, the viewer, README.md and SCHEMA.md.

> **Note:** with `npm link`, every change you make to the mada folder applies at once. A packed file gives a fixed copy; install a new file to update it.

### Update mada

npm doesn't update a GitHub install by itself. To move to a newer version, check what you have, then run the update for the way you installed it.

**1. Check the installed version.**

```bash
mada --version
```

**2. See which versions exist.** Every release is a git tag, such as `v0.1.0`. List them with:

```bash
git ls-remote --tags https://github.com/zulfahmi-ardiansah/pub-markdown-read
```

**3. Update.**

| You installed it… | Update with |
| --- | --- |
| Globally, the latest version | `npm install -g https://github.com/zulfahmi-ardiansah/pub-markdown-read/archive/refs/heads/master.tar.gz` |
| Globally, a released version | `npm install -g https://github.com/zulfahmi-ardiansah/pub-markdown-read/archive/refs/tags/v0.9.0.tar.gz` (the new tag) |
| In a project | `npm install --save-dev github:zulfahmi-ardiansah/pub-markdown-read#v0.9.0` |
| With `npm link`, or from a local folder | `git pull` inside the mada folder |
| From a packed file | `npm install -g /path/to/mada-0.9.0.tgz` (the new file) |

Running the install command again replaces the old version; there is no need to uninstall first. Run `mada --version` afterwards to confirm.

> **Note:** in a project, the update changes `package.json` and `package-lock.json`. Commit both, so teammates get the new version with a plain `npm install`.

**To remove mada**, run `npm uninstall -g mada` (or `npm uninstall mada` inside a project).

---

## Usage

### Serve a folder

Make a folder with one page and serve it:

```bash
mkdir my-docs
echo "# Hello" > my-docs/index.md
mada my-docs
```

mada prints where the site is:

```text
  mada is serving /home/you/my-docs

  Local:   http://localhost:3000/

  1 page, 0 folders, languages en
  Watching for changes: open pages offer a refresh when files change.
  Search engines are asked not to index this site. Add --publish to allow it.
  Press Ctrl+C to stop.
```

Open the address in a browser. Add more `.md` files and folders, and the page shows a notice with a **Refresh** button; refresh, and they appear in the sidebar. The notice waits for you, so it never interrupts reading. Press <kbd>Ctrl</kbd> + <kbd>C</kbd> to stop.

### Run in the background

Add `-d` (or `--detach`) to start the site and get the prompt back, as with `docker run -d`. The site keeps running after you close the terminal:

```bash
mada docs -d          # start ./docs in the background
mada ps               # list the sites running in the background
mada stop docs        # stop the site of ./docs
mada stop             # inside the folder: stop the site of the current folder
mada stop --all       # stop every one
```

`mada docs -d` prints the same summary as a normal start, then the process number, where its output goes and how to stop it:

```text
  Running in the background as process 26224. Its output goes to:
  /home/you/.mada/run/mxelo4r7-631680.log
  Stop it with: mada stop docs   (mada ps lists every site in the background)
```

`mada ps` shows each one:

```text
  PROCESS   ADDRESS                  UP     FOLDER
  26224     http://localhost:3000/   2h 5m  /home/you/docs
```

Ending the process yourself also works: `kill 26224` on macOS and Linux, or `taskkill /F /PID 26224` on Windows. If the site cannot start, for example because the port is taken, `mada -d` shows the reason and exits with `1`, like a normal start.

mada keeps a small record of each background site, and its output, in `~/.mada/run`. A record is removed when its site stops. A background site does not start again after the computer restarts.

### Arguments

| Argument | Required | Default | Description |
| --- | --- | --- | --- |
| `[folder]` | no | `.` | The folder to serve or build. |
| `-p`, `--port <n>` | no | `3000` | The port to listen on. Overrides `port` in `mada.json`. |
| `--host <address>` | no | `127.0.0.1` | The address to listen on. `127.0.0.1` means this computer only; `0.0.0.0` makes the site reachable from other devices. |
| `--allowed-host <name>` | no | none | Also answer requests made to this host name, such as `docs.example.com` behind a reverse proxy. Repeat it for more names. `localhost`, IP addresses and the computer's own name always work. |
| `-o`, `--open` | no | off | Open the site in the default browser. |
| `-d`, `--detach` | no | off | Run the site in the background and return to the prompt. See [Run in the background](#run-in-the-background). |
| `--all` | no | off | With `mada stop`: stop every site running in the background. |
| `--out <dir>` | no | `dist` | The output folder for `mada build`. |
| `--password` | no | off | Ask for a password (typing is hidden), save its hash in `mada.json` and require it to open the site. Later runs stay protected. See [Password Protection](#password-protection). |
| `--remove-password` | no | off | Remove the saved password from `mada.json`. |
| `--no-password` | no | off | Ignore the saved password for this run only, when serving or building. |
| `--publish` | no | off | Let search engines index the site. Without it, they are asked not to. Works with `mada` and `mada build`. See [Search Engines](#search-engines). |
| `--name <text>` | no | the folder name | The site name in the sidebar, the browser tab and the sign-in page. Overrides `name` in `mada.json`. Quote a name with spaces: `--name "Team Handbook"`. |
| `--favicon <path>` | no | mada's icon | The browser tab icon: an image in the served folder (relative to it) or an `https://` address. Overrides `favicon` in `mada.json`. mada stops with a message if the file is not in the folder. |
| `--sidebar-labels <mode>` | no | `title` | `title` shows page and section titles in the sidebar; `filename` shows the file names (without `.md`) and folder names as they are. Overrides `sidebarLabels` in `mada.json`. |
| `--mermaid-addons <list>` | no | none | Extra diagram features, comma-separated: `elk`, `tidy-tree`, `zenuml`, `logos`, `mdi`. Each loads only on pages that use it. Overrides `mermaidAddons` in `mada.json`. See [Diagram add-ons](SCHEMA.md#diagram-add-ons). |
| `--nowrap-columns <list>` | no | none | Table columns that stay on one line, named by their header text, comma-separated, case ignored: `--nowrap-columns "No,Code,Priority"`. Overrides `nowrapColumns` in `mada.json`. |
| `--no-live-reload` | no | off | Don't show open pages the refresh notice when files change. Edits still appear when a page is reloaded. Overrides `liveReload` in `mada.json`. |
| `--no-paragraph-subtitle` | no | off | Keep a page's first paragraph in the page instead of showing it under the title. A subtitle from front matter still shows. Overrides `subtitleFromParagraph` in `mada.json`. |
| `-h`, `--help` | no | none | Show usage information. |
| `-v`, `--version` | no | none | Show the version. |

The command exits with `0` on success and `1` on any problem, such as a missing folder, an invalid port or a port that is already in use. The reason is printed.

### Examples

```bash
mada .                          # serve the current folder on port 3000
mada docs --port 80             # serve ./docs on port 80
mada . --host 0.0.0.0 --open    # share it on the local network and open the browser
mada docs -d                    # serve ./docs in the background; mada stop docs ends it
mada build docs --out site      # write ./docs as a static site to ./site
mada . --sidebar-labels filename  # label the sidebar with file and folder names
mada docs --name "Team Handbook"  # show the site as "Team Handbook"
mada docs --favicon img/icon.png  # use ./docs/img/icon.png as the tab icon
mada docs --mermaid-addons elk,logos  # allow the ELK layout and brand logos in diagrams
mada docs --nowrap-columns "No,Code"  # keep the No and Code columns of tables on one line
mada build docs --publish       # a static site that search engines may index
mada docs --password            # ask for a password, then serve ./docs behind it
mada docs --remove-password     # remove the password, then serve ./docs openly
```

### Build a static site

```bash
mada build docs --out dist
```

Upload the `dist` folder to any static host, such as GitHub Pages, Netlify, Cloudflare Pages or an nginx server. The site must be served over `http` or `https`; opening `index.html` by double-clicking it doesn't work, because browsers block loading local files.

### Your first real site

A typical folder looks like this:

```text
my-docs/
├── mada.json                 settings (optional)
├── index.md                  home page
├── index.en.md               its English version
└── guides/
    ├── meta.json             section title, icon and contents (optional)
    ├── install.md
    └── install.en.md
```

And a small `mada.json`:

```json
{
  "name": "Team Handbook",
  "i18n": { "defaultLanguage": "id", "languages": ["id", "en"] }
}
```

Everything about pages, folders, translations and settings is in [SCHEMA.md](SCHEMA.md).

---

## Settings Reference

All settings live in `mada.json` in the served folder, and all of them are optional.

| Setting | Default | Description |
| --- | --- | --- |
| `name` | the folder name | Site name in the sidebar and the browser tab. `--name` overrides it for one run. |
| `shortName` | `name` | A shorter name for the sidebar. The browser tab keeps `name`. |
| `logo` | none | Image shown instead of the letter tile. Can differ for light and dark themes. |
| `logoSize` | `30` | Height of the logo in the sidebar, in pixels, from 16 to 64. |
| `showName` | `true` without a logo | Show the name next to the logo. |
| `favicon` | mada's icon | Browser tab icon. `--favicon` overrides it for one run. |
| `color` | blue | Accent colour for links and highlights, for light and dark themes. |
| `shell` | navy | Colour of the frame around the page. |
| `fontSize` | `15` | Reading text size, from 12 to 24. |
| `sidebarLabels` | `"title"` | `"filename"` labels the sidebar with file and folder names instead of titles. |
| `sidebarCompact` | `false` | `true` shows a folder with one page as that page, and opens a section's `index.md` or `entry` from its own row. |
| `exclude` | none | Files and folders that are neither shown nor served. |
| `version` | none | A short label with the site name. |
| `versionPosition` | `"beside"` | Where the version sits: `"beside"` the name or `"below"` it. |
| `indexing` | `false` | `true` lets search engines index the site, like `--publish`. |
| `i18n` | English only | Languages and the default language. |
| `labels` | built in | Replace any interface text, per language. |
| `mermaidAddons` | none | Extra diagram features to allow: `elk`, `tidy-tree`, `zenuml`, `logos`, `mdi`. `--mermaid-addons` overrides it for one run. |
| `nowrapColumns` | none | Table columns that stay on one line, named by their header text. `--nowrap-columns` overrides it for one run. |
| `liveReload` | `true` | `false` hides the refresh notice that open pages show when files change, like `--no-live-reload`. |
| `port` | `3000` | The port `mada` listens on. `--port` overrides it for one run. |
| `subtitleFromParagraph` | `true` | `false` keeps a page's first paragraph in the page instead of showing it under the title, like `--no-paragraph-subtitle`. |
| `password` | none | Written by `--password`: a hash, never the password. Don't edit it by hand. |

Each setting is explained with examples in [SCHEMA.md](SCHEMA.md#the-settings-file-madajson).

---

## Output

**`mada [folder]`** writes nothing. Settings, the sidebar and `robots.txt` are generated in memory for each request, and your folder is never modified. With `-d`, mada writes only a small record and the site's output in `~/.mada/run`, outside your folder.

**`mada build`** writes a self-contained static site:

```text
dist/
├── index.html        the viewer
├── assets/           its CSS and JavaScript
├── config.json       settings, generated from mada.json
├── docs.json         the sidebar tree
├── robots.txt        rules for search engines
├── docs/             your pages and media (other files are not copied)
└── .mada-build       marks the folder as mada's
```

mada only replaces an output folder that is empty or that it made itself (the `.mada-build` marker), so it never deletes an unrelated folder.

---

## Search Engines

By default, mada asks search engines to leave the site out of their results. It:

- adds `<meta name="robots" content="noindex, nofollow">` to the page (`mada build` writes it into `index.html`);
- sends an `X-Robots-Tag: noindex, nofollow` header with every response while serving;
- serves a `robots.txt` that keeps crawlers away from the raw Markdown.

To let search engines index the site, add `--publish`:

```bash
mada . --publish
mada build docs --out dist --publish
```

`"indexing": true` in `mada.json` does the same for every run. The startup message always says which way the site is set.

The page itself stays reachable by crawlers on purpose: they must load it to see the noindex tag. This keeps a site out of search results, but it does not make it private. For private documents, set a password (see [Password Protection](#password-protection)), or put the site behind a VPN or a reverse proxy with access control.

## Password Protection

Put a site behind a password with `--password`:

```bash
mada docs --password
```

```text
  Set a password for /home/you/docs

  New password:
  Repeat it:

  Password saved. /home/you/docs/mada.json keeps only a scrypt hash of it, never the password itself.
```

What you type is not shown, and the password needs at least 8 characters. mada then starts serving, and every later `mada docs` stays protected too: readers see a sign-in page before anything else.

`--password` takes no value on purpose. `--password secret` would leave the password in your shell history and in the list of running processes. Only that page and `robots.txt` are served to a reader who hasn't signed in.

| Topic | How it works |
| --- | --- |
| Storage | `mada.json` gets a line such as `"password": "scrypt$17$8$1$…"`. That is a scrypt hash with a random salt, using the parameters OWASP recommends. The password itself is never stored, and the hash is never sent to the browser. |
| Signing in | A reader enters the password once and stays signed in for 12 hours in that browser. The sign-out button beside **Preferences**, at the foot of the sidebar, ends it sooner after asking to confirm. |
| Wrong guesses | After 10 wrong passwords from one address within 15 minutes, that address must wait until the 15 minutes are up. Each check also takes a fraction of a second on purpose, which slows guessing further. |
| Changing it | Run `mada docs --password` again. A running mada uses the new password on the next request and signs everyone out. |
| Removing it | Run `mada docs --remove-password`. To serve or build openly just once, keeping the password saved, use `--no-password`. |
| Before sign-in | Only the sign-in page, `robots.txt`, and the `logo` and `favicon` named in `mada.json` are served, so the sign-in page can show your branding. |
| If `mada.json` vanishes | While mada runs, the password stays in force until the file is back or mada restarts. Some editors save by deleting and recreating the file, and the site must not open in that moment. |
| Scripts | Without a terminal, mada reads the first line of its input: `echo "$DOCS_PASSWORD" \| mada docs --password`. |

**Use HTTPS beyond this computer.** Over plain HTTP, the password and the sign-in cookie cross the network unencrypted, and anyone on the same network can read them. On `127.0.0.1` this doesn't matter. When other machines can reach the site, put mada behind a reverse proxy with HTTPS, such as Caddy or nginx. mada marks the cookie `Secure` when the proxy reports HTTPS (`X-Forwarded-Proto: https`). If the proxy passes on the original host name, as Caddy does, start mada with `--allowed-host docs.example.com`.

**Static sites cannot be protected.** A static host hands every file to anyone who asks, so it has no way to check a password. `mada build` therefore refuses a folder with a password, and `mada build --password` is refused too. To build an unprotected copy on purpose, add `--no-password`.

**Committing `mada.json`.** The hash is built to be safe to store, but anyone who has it can try passwords against it offline. If `mada.json` goes into a public repository, use a long password, such as four or more random words.

---

## AI Assistants (MCP)

While mada serves a folder, AI assistants can search and read it over [MCP](https://modelcontextprotocol.io) at `/mcp`, on the same port as the site. mada finds the text and the assistant writes the answer, so mada itself needs no AI service or key.

Any MCP client that supports HTTP servers (Streamable HTTP) can connect. Use your site's address and port. If the site has no password, leave the header out; otherwise it holds the same password as the sign-in page.

**Claude Code**

```bash
claude mcp add --transport http my-docs http://localhost:3000/mcp --header "X-Mada-Password: <password>"
```

**Antigravity CLI**, where the options come before the name:

```bash
agy mcp add --header "X-Mada-Password: <password>" my-docs http://localhost:3000/mcp
```

**Antigravity**, by hand: add the site to `~/.gemini/config/mcp_config.json` for every project, or to `.agents/mcp_config.json` in one project's folder. The address goes in `serverUrl`:

```json
{
  "mcpServers": {
    "my-docs": {
      "serverUrl": "http://localhost:3000/mcp",
      "headers": { "X-Mada-Password": "<password>" }
    }
  }
}
```

Don't commit a project's `mcp_config.json` with a password in it.

| Tool | What it returns |
| --- | --- |
| `search_docs` | The sections that match best, each with its text, the page's path and a link to the heading. |
| `read_page` | A whole page as Markdown. Long pages come in parts. |

- **What it can reach:** the same pages as a reader of the site. Files in `exclude` stay closed. Pages that `pages` leaves out are not searched.
- **How it matches:** by word, not by meaning. `tags` and `description` in the front matter count too, so synonyms there help a page to be found.
- **Password:** wrong passwords count towards the same limit as the sign-in page. Your MCP client stores the password in its own settings. Over plain HTTP it crosses the network unencrypted, like a sign-in does, so use HTTPS beyond this computer. A password for `/mcp` can only use plain letters, digits and symbols (ASCII), because headers carry nothing else reliably.
- **Privacy:** the assistant sends the text it finds to its AI provider. Check that this is allowed for your documents.
- **Static sites:** `mada build` writes no `/mcp`, because it needs the server.

---

## Project Structure

```text
├── bin/
│   └── mada.js           the command: arguments, HTTP server and static build
├── lib/
│   ├── site.js           folder scan, mada.json settings and the rules for which files are served
│   ├── live.js           watches the folder and tells open pages when it changes
│   ├── cache.js          keeps settings, the sidebar and compressed files in memory until they change
│   ├── mcp.js            search and page reading for AI assistants, at /mcp
│   ├── auth.js           password hashing, sign-in sessions and the sign-in page
│   └── background.js     keeps track of sites started with -d, for mada ps and mada stop
├── serve/
│   ├── index.html        the viewer page
│   └── assets/           its CSS (app.css), JavaScript (app.js, boot.js) and icon (favicon.svg)
├── docs/                 example handbook for a fictional café, in Indonesian and English
├── media/
│   └── preview.png       the screenshot in this README
├── SCHEMA.md             how to write pages, folders and mada.json
└── package.json          version, the mada command and npm scripts
```

---

## Libraries

The server uses only what comes with Node.js. Everything below runs in the reader's browser. Nothing is copied into this repository: the scripts load from the jsDelivr CDN and the font from Google Fonts, each script pinned to an exact version and checked with a hash.

| Library | Used for | License |
| --- | --- | --- |
| [Alpine.js](https://alpinejs.dev) | Makes the viewer interactive: sidebar, search box, theme and text-size controls, lightbox. | MIT |
| [markdown-it](https://github.com/markdown-it/markdown-it) | Turns each page's Markdown into HTML. | MIT |
| [DOMPurify](https://github.com/cure53/DOMPurify) | Cleans that HTML before it is shown, removing scripts, `<style>` blocks and form fields. | MPL-2.0 or Apache-2.0 |
| [MiniSearch](https://lucaong.github.io/minisearch/) | Full-text search across every page. | MIT |
| [Lucide](https://lucide.dev) | Interface icons, and the page and folder icons set in front matter. | ISC |
| [highlight.js](https://highlightjs.org) | Syntax highlighting in code blocks. | BSD-3-Clause |
| [Tailwind CSS](https://tailwindcss.com) | Lays out and styles the viewer (its in-browser build). | MIT |
| [Mermaid](https://mermaid.js.org) | Draws ` ```mermaid ` diagrams. Loaded only for pages that have one. | MIT |
| [KaTeX](https://katex.org) | Draws LaTeX formulas, with its own fonts. Loaded only for pages that have one. | MIT; fonts SIL OFL 1.1 |
| [Mermaid ELK layout](https://www.npmjs.com/package/@mermaid-js/layout-elk) | The `elk` diagram add-on. It includes [elkjs](https://github.com/kieler/elkjs). | MIT; elkjs is EPL-2.0 or GPL-3.0-or-later |
| [Mermaid tidy-tree layout](https://www.npmjs.com/package/@mermaid-js/layout-tidy-tree) | The `tidy-tree` diagram add-on. | MIT |
| [Mermaid ZenUML](https://www.npmjs.com/package/@mermaid-js/mermaid-zenuml) | The `zenuml` diagram add-on. | MIT |
| [Logos](https://icon-sets.iconify.design/logos/) (Iconify) | The `logos` icon pack for diagrams. | CC0-1.0 |
| [Material Design Icons](https://pictogrammers.com/library/mdi/) (Iconify) | The `mdi` icon pack for diagrams. | Apache-2.0 |
| [Inter](https://rsms.me/inter/) | The font of the interface and the pages. | SIL OFL 1.1 |

The diagram add-ons load only when `mermaidAddons` turns them on and a page uses them.

The versions are pinned in [serve/index.html](serve/index.html), and those of Mermaid, its add-ons and KaTeX in [serve/assets/app.js](serve/assets/app.js) (`MERMAID_URL`, `MERMAID_ADDONS`, `KATEX`).

---

## Limitations

- **Readers need internet access.** The viewer loads its libraries and font from CDNs, so it doesn't work on a fully offline network.
- **Refresh is offered, not automatic.** When the folder changes, open pages show a notice and you choose when to refresh. A static site from `mada build` has no server to ask, so it shows no notice.
- **Live reload needs a folder watcher.** It works on Windows and macOS, and on Linux with Node.js 20 or newer. Where it is not available, mada says so at start and you refresh by hand.
- **Background sites don't come back after a restart.** `mada -d` is for a running session. To keep a site up across restarts, run `mada` as a service (systemd, launchd, a Windows scheduled task or a process manager such as pm2).
- **Plain HTTP only.** For HTTPS, put mada behind a reverse proxy such as Caddy or nginx, or use `mada build` with a static host.
- **One shared password.** There are no user accounts: everyone signs in with the same password. Sessions live in memory, so restarting mada signs everyone out.
- **Simple front matter.** Only `key: value` lines are read. Nested YAML and lists over several lines are not supported.
- **Two built-in interface languages.** The interface text exists in Indonesian and English. Pages can be in any language, but for others the buttons and menus stay in English unless you translate them with `labels`.
- **Search starts on first use.** The search index is built in the browser the first time someone searches, by loading every page. On sites with hundreds of pages, the first search takes a moment.

---

## Troubleshooting

### `Error: Cannot find module '…\node_modules\mada\bin\mada.js'`

**Cause:** mada was installed globally from a git address (`github:…` or `git+https://…`). npm 11 links the global `mada` to a temporary download folder and then deletes that folder, so the command points at nothing.

**Solution:** remove it and install from the archive address instead:

```bash
npm uninstall -g mada
npm install -g https://github.com/zulfahmi-ardiansah/pub-markdown-read/archive/refs/heads/master.tar.gz
```

### `mada: port 3000 is already in use`

**Cause:** another program, or another mada, is using the port.

**Solution:** choose another port with `--port 3001` or `"port": 3001` in `mada.json`, or stop the other program.

### `mada: no permission to use port 80`

**Cause:** ports below 1024 need administrator rights on most systems.

**Solution:** run the terminal as administrator (`sudo` on Linux and macOS), or use a port such as `8080` behind a reverse proxy.

### The page says "Could not load the configuration"

**Cause:** `mada.json` is not valid JSON. The message below the title shows where, for example `Expected double-quoted property name … (line 1 column 21)`.

**Solution:** fix the file at that position and reload. Common mistakes are a trailing comma and single quotes instead of double quotes.

### A page is missing from the sidebar

**Cause:** one of these:
- the file doesn't end in `.md`;
- its name, or the name of a folder above it, starts with `.` or `_`, or it is inside `node_modules`;
- it has a language suffix (`page.de.md`) for a language that isn't listed in `i18n.languages`.

**Solution:** rename the file, or add the language to `mada.json`, then refresh.

### Other devices can't open the site

**Cause:** mada listens on this computer only by default.

**Solution:** start it with `--host 0.0.0.0` and use the `Network:` address it prints. If it still fails, allow the port in the computer's firewall.

### The page says "this site is not served under that host name"

**Cause:** the address uses a host name mada doesn't know, so it refuses the request (status 421). This guards against DNS rebinding. The terminal names the refused host.

**Solution:** if the name is yours, for example a reverse proxy's `docs.example.com` or a name in your local DNS, start mada with `--allowed-host docs.example.com`.

### A built site shows only an error about `file://`

**Cause:** `index.html` was opened directly from the disk.

**Solution:** serve the folder over HTTP: upload it to a host, or run any static server inside it, for example `npx serve dist`.

### I forgot the password

**Cause:** mada keeps only a hash, so the password can't be recovered.

**Solution:** set a new one with `mada <folder> --password`. Anyone with access to the folder can do this, which is why the folder itself must stay private.

### The sign-in page says there were too many wrong passwords

**Cause:** 10 wrong passwords came from this address within 15 minutes.

**Solution:** wait until the time shown on the page has passed, or restart mada, which clears the count.

### `mada: "password" in mada.json is not a hash made by mada`

**Cause:** `password` in `mada.json` was typed by hand, or the hash was damaged. mada refuses to start, rather than serve the site unprotected.

**Solution:** run `mada <folder> --password` to set it properly, or `mada <folder> --remove-password`.

### `mada: mada.json sets a password, but a static site cannot check one`

**Cause:** `mada build` was run on a password-protected folder.

**Solution:** serve the folder with `mada` instead. To build an unprotected copy on purpose, add `--no-password`.

### `mada: … is not empty and was not made by mada build`

**Cause:** the `--out` folder already contains files that mada didn't create.

**Solution:** choose another output folder, or empty that one yourself if you are sure.
