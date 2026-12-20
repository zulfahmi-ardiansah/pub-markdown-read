# Troubleshooting, Runtime Notes, and Architecture

Use this guide to diagnose common errors, review operational boundaries, and inspect **mada**'s internal architecture and client-side dependencies. Return to [README.md](../README.md) for the quick start.

---

## Troubleshooting

### Installation and Startup

| Symptom or Error | Cause | Resolution |
| :--- | :--- | :--- |
| `Error: Cannot find module '...\node_modules\mada\bin\mada.js'` | Installed globally from a git URL (`github:...` or `git+https://...`) on npm 11, which deletes the temporary download folder. | Run `npm uninstall -g mada` and reinstall using the `.tar.gz` archive URL in [README.md](../README.md#quick-start). |
| `mada: port 3000 is already in use` | Another program or **mada** server is already listening on port 3000. | Pass `--port 3001`, set `"port": 3001` in `mada.json`, or stop the conflicting process. |
| `mada: no permission to use port 80` | Binding to ports below 1024 requires elevated privileges. | Run as administrator (`sudo` on Linux/macOS), or listen on a high port such as `8080` behind a reverse proxy. |
| Other devices cannot open the site | **mada** binds to `127.0.0.1` by default. | Start with `--host 0.0.0.0`, connect via the printed `Network:` URL, and allow the port in your firewall. |
| Page says `"this site is not served under that host name"` | The request carried an unrecognized `Host` header (HTTP 421), blocked to guard against DNS rebinding. | Pass `--allowed-host docs.example.com` for any legitimate reverse proxy or local DNS domain. |
| Page links from an AI assistant miss a path such as `/docs/` | A reverse proxy drops the path before forwarding, so **mada** cannot see it. | Set `"url": "https://example.com/docs/"` in `mada.json`, or have the proxy send `X-Forwarded-Prefix: /docs`. |

### Configuration and Content

| Symptom or Error | Cause | Resolution |
| :--- | :--- | :--- |
| Page says `"Could not load the configuration"` | `mada.json` contains invalid JSON syntax (such as trailing commas or single quotes). | Fix the file at the line and column shown below the error title, then reload. |
| A page is missing from the sidebar | The file lacks a `.md` extension, lies inside a `.` or `_` prefixed path or `node_modules`, or uses a language suffix omitted from `i18n.languages`. | Rename the file or folder, or add the language code to `mada.json`, then refresh. |

### Access Control and Static Builds

| Symptom or Error | Cause | Resolution |
| :--- | :--- | :--- |
| Forgotten password | **mada** stores only a one-way `scrypt` hash and cannot recover the original password. | Set a new password with `mada <folder> --password`. |
| Sign-in page reports too many wrong passwords | 10 failed login attempts came from the same IP address within 15 minutes. | Wait for the displayed cooldown to expire, or restart **mada** to clear the in-memory counter. |
| `mada: "password" in mada.json is not a hash made by mada` | The `password` value was edited by hand or corrupted, so **mada** refuses to start unprotected. | Run `mada <folder> --password` to write a valid hash, or `--remove-password` to clear it. |
| `mada: mada.json sets a password, but a static site cannot check one` | `mada build` was run on a password-protected folder. | Serve the folder live with `mada`, or pass `--no-password` to intentionally build an unprotected static copy. |
| `mada: ... is not empty and was not made by mada build` | The `--out` folder already holds files not created by **mada**. | Choose another `--out` folder, or empty that folder manually. |
| Built site displays a `file://` error | `dist/index.html` was opened directly from disk. | Serve the folder over HTTP on a static host or via a local server such as `npx serve dist`. |

---

## Runtime Notes

Keep these additional operational behaviors in mind alongside the primary boundaries listed in [README.md](../README.md#good-to-know):

- File edits trigger a **manual refresh notice** rather than forcing automatic reloads, so open tabs never lose reading position unexpectedly.
- Recursive folder watching for live reload works on **Windows, macOS, and Linux with Node.js 20 or newer**; unsupported environments print a startup notice and rely on manual browser refreshes.
- Detached background servers (`mada -d`) do **not persist across system reboots**; run **mada** under systemd, launchd, Windows Task Scheduler, or pm2 for permanent services.
- Front matter parsing supports **flat `key: value` lines** only; nested YAML blocks and multi-line lists are not supported.
- Built-in interface translations cover **Indonesian and English**; pages can be written in any language, while UI buttons and menus for other languages require custom `labels` in `mada.json`.
- Full-text search builds its **index on first use** by fetching all pages in the browser, which can cause a brief initial pause on sites with hundreds of pages.

---

## Architecture and Dependencies

**mada** separates zero-dependency HTTP serving on Node.js from client-side Markdown rendering in the browser.

### Request and Build Pipeline

| No | Stage | Process |
| :---: | :--- | :--- |
| 1 | **Read settings** | Loads `mada.json` on each request so configuration changes apply on the next reload. |
| 2 | **Scan folder** | Walks the directory, groups translations (`x.md` with `x.en.md`), reads front matter, and sorts the sidebar tree. |
| 3 | **Serve assets** | Serves the viewer from [serve/](../serve/), generates `config.json` and `docs.json`, streams pages and media with Brotli or gzip compression, caches the sidebar in memory, and watches for file edits. |
| 4 | **Render in browser** | Converts Markdown to sanitized HTML, rewrites internal links, builds the table of contents, and constructs the search index on first use. |
| 5 | **Build (optional)** | Writes the viewer, generated JSON files, `robots.txt`, and documentation files to a static directory via `mada build`. |

### Project Structure

```text
├── bin/
│   └── mada.js           CLI parser, HTTP server, and static site builder
├── lib/
│   ├── site.js           folder scanner, mada.json loader, and file access rules
│   ├── live.js           filesystem watcher and live-reload event stream
│   ├── cache.js          in-memory cache for settings, sidebar, and compressed responses
│   ├── mcp.js            Streamable HTTP MCP server for /mcp
│   ├── auth.js           scrypt hashing, session cookies, rate limiting, and sign-in page
│   └── background.js     detached process manager for -d, ps, and stop
├── serve/
│   ├── index.html        viewer shell and pinned CDN script tags
│   └── assets/           viewer styles (app.css), scripts (app.js, boot.js), and icon (favicon.svg)
├── docs/                 example café handbook in Indonesian and English
├── guides/               operational guides (cli, deployment, mcp, troubleshooting)
├── media/
│   └── preview.png       README preview screenshot
├── README.md             front-door overview and quick start
├── SCHEMA.md             authoring guide for pages, folders, and mada.json
└── package.json          package metadata, binary mapping, and npm scripts
```

### Browser Libraries

The Node.js server uses only built-in standard modules. The browser viewer loads exact-version, integrity-checked (SRI) scripts from the jsDelivr CDN and the Inter font from Google Fonts. Version pins live in [serve/index.html](../serve/index.html) and [serve/assets/app.js](../serve/assets/app.js) (`MERMAID_URL`, `MERMAID_ADDONS`, `KATEX`).

| Library | Purpose | License |
| :--- | :--- | :--- |
| [Alpine.js](https://alpinejs.dev) | Interactive sidebar, search modal, theme/font controls, and image lightbox | MIT |
| [markdown-it](https://github.com/markdown-it/markdown-it) | Markdown-to-HTML conversion | MIT |
| [DOMPurify](https://github.com/cure53/DOMPurify) | HTML sanitization stripping scripts, `<style>` blocks, and form fields | MPL-2.0 or Apache-2.0 |
| [MiniSearch](https://lucaong.github.io/minisearch/) | Client-side full-text search engine | MIT |
| [Lucide](https://lucide.dev) | Interface icons and front matter page/folder icons | ISC |
| [highlight.js](https://highlightjs.org) | Code block syntax highlighting | BSD-3-Clause |
| [Tailwind CSS](https://tailwindcss.com) | Viewer layout and styling (in-browser build) | MIT |
| [Mermaid](https://mermaid.js.org) | Diagram rendering (loaded only on pages with diagrams) | MIT |
| [KaTeX](https://katex.org) | LaTeX formula rendering (loaded only on pages with formulas) | MIT; fonts SIL OFL 1.1 |
| [Mermaid ELK layout](https://www.npmjs.com/package/@mermaid-js/layout-elk) | `elk` diagram add-on, bundling [elkjs](https://github.com/kieler/elkjs) | MIT; elkjs EPL-2.0 or GPL-3.0-or-later |
| [Mermaid tidy-tree layout](https://www.npmjs.com/package/@mermaid-js/layout-tidy-tree) | `tidy-tree` diagram add-on | MIT |
| [Mermaid ZenUML](https://www.npmjs.com/package/@mermaid-js/mermaid-zenuml) | `zenuml` diagram add-on | MIT |
| [Logos](https://icon-sets.iconify.design/logos/) (Iconify) | `logos` icon pack for Mermaid diagrams | CC0-1.0 |
| [Material Design Icons](https://pictogrammers.com/library/mdi/) (Iconify) | `mdi` icon pack for Mermaid diagrams | Apache-2.0 |
| [Inter](https://rsms.me/inter/) | Interface and reading typography | SIL OFL 1.1 |
