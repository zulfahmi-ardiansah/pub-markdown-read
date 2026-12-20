# mada: Markdown Folders as Documentation Sites

![Version](https://img.shields.io/badge/version-0.10.0-blue?style=flat-square) ![Language](https://img.shields.io/badge/language-JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black) ![Node](https://img.shields.io/badge/node-18%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white) ![Dependencies](https://img.shields.io/badge/dependencies-0-success?style=flat-square)

**mada** turns any folder of plain Markdown files into a documentation site with a sidebar, full-text search, light and dark themes, and multilingual support. As a **zero-dependency Node.js command**, it skips project scaffolding, build pipelines, and theme packages to deliver three workflows out of the box:

- Running `mada .` starts a **live documentation server** that notifies open browser tabs whenever files change.
- Running `mada build` generates a **self-contained static site** ready for GitHub Pages, Netlify, Cloudflare Pages, or nginx.
- Every live server exposes a **built-in MCP endpoint** at `/mcp` so AI assistants can search and read your docs locally without an API key.

![Example handbook served by mada](media/preview.png)

---

## Quick Start

Running **mada** requires **Node.js 18 or later** (tested on Node.js 24) from [nodejs.org](https://nodejs.org) and internet access for browser CDN assets.

1. **Install the global command** from the repository archive:
   ```bash
   npm install -g https://github.com/zulfahmi-ardiansah/pub-markdown-read/archive/refs/heads/master.tar.gz
   ```
   *(If you cloned this repository locally, run `npm start` from the root to preview the bundled handbook in [docs/](docs/) at `http://localhost:3000`.)*

2. **Create a folder and serve it**:
   ```bash
   mkdir my-docs
   echo "# Hello" > my-docs/index.md
   mada my-docs
   ```
   ```text
     mada is serving /home/you/my-docs

     Local:   http://localhost:3000/

     1 page, 0 folders, languages en
     Watching for changes: open pages offer a refresh when files change.
     AI assistants can search it over MCP: http://localhost:3000/mcp
     Search engines are asked not to index this site. Add --publish to allow it.
     Press Ctrl+C to stop.
   ```

Open the printed URL in your browser. As you add `.md` files or subfolders, open tabs show a non-intrusive **Refresh** notice without interrupting reading. Press <kbd>Ctrl</kbd> + <kbd>C</kbd> to stop.

---

## Core Capabilities

**mada** ships with navigation, rich Markdown rendering, reader preferences, security defaults, and AI search ready from the first run.

| Area | Capabilities |
| :--- | :--- |
| **Navigation** | Mirrors your folder tree in a collapsible sidebar with custom icons, breadcrumbs, and previous/next links. |
| **Full-Text Search** | Opens via <kbd>Ctrl</kbd> + <kbd>K</kbd> (or <kbd>⌘</kbd> + <kbd>K</kbd>) to search across all pages with highlighted matches. |
| **Reading Tools** | Includes a scroll-tracking table of contents, heading anchor links, estimated reading time, and a **Copy Markdown** button. |
| **Rich Markdown** | Renders tables, GitHub-style callouts (`> [!NOTE]`), highlighted code blocks, collapsible `<details>`, internal links, and an interactive image lightbox. |
| **Diagrams and Math** | Draws ` ```mermaid ` diagrams with [Mermaid](https://mermaid.js.org) (plus optional `elk`, `tidy-tree`, `zenuml`, `logos`, and `mdi` add-ons) and LaTeX formulas with [KaTeX](https://katex.org); see [SCHEMA.md](SCHEMA.md#diagrams). |
| **Multilingual Sites** | Pairs sibling translations (`setup.md` and `setup.en.md`) with a language switcher and automatic fallback notices. |
| **Reader Preferences** | Remembers light, dark, or system theme, reading font size, and sidebar collapse state, with a drawer layout on mobile. |
| **Live Reload** | Watches the served folder and prompts open browser tabs to refresh after file edits. |
| **Access and Privacy** | Sends `noindex, nofollow` by default, isolates hidden files, guards against DNS rebinding, and supports `scrypt` password protection via `--password`. |
| **AI Assistants (MCP)** | Serves a local Streamable HTTP [MCP](https://modelcontextprotocol.io) endpoint at `/mcp`; see [Connect AI Assistants (MCP)](#connect-ai-assistants-mcp). |

---

## Connect AI Assistants (MCP)

Every live **mada** server exposes a read-only Streamable HTTP [MCP](https://modelcontextprotocol.io) endpoint at `/mcp` on the same port. **mada** handles search and page retrieval locally, so no external AI service or API key is required.

Connect your assistant while **mada** is running:

```bash
# Claude Code
claude mcp add --transport http my-docs http://localhost:3000/mcp

# Antigravity CLI
agy mcp add my-docs http://localhost:3000/mcp
```

For password-protected sites, append `--header "X-Mada-Password: <password>"` (placed before the server name in `agy mcp add`). Connected clients receive two read-only tools: `search_docs` returns ranked excerpts with heading anchor links, and `read_page` returns full raw Markdown.

See [guides/mcp.md](guides/mcp.md) for manual `mcp_config.json` setup, search weighting tips, rate limits, and privacy guidance.

---

## Everyday Commands

The commands below cover the most common serving, background, static build, and password workflows:

```bash
mada .                          # serve the current folder on port 3000
mada docs --port 80             # serve ./docs on port 80
mada . --host 0.0.0.0 --open    # share on the local network and open a browser
mada docs -d                    # run ./docs in the background (stop with: mada stop docs)
mada build docs --out dist      # export ./docs as a static site in ./dist
mada build docs --publish       # build a static site open to search engines
mada docs --password            # protect ./docs with a scrypt-hashed password
```

See [guides/cli.md](guides/cli.md) for all 21 command-line flags, background mode (`mada ps`, `mada stop`), and static builds.

---

## Folder Structure

Each subfolder becomes a sidebar section and each Markdown file becomes a page. Configuration files (`mada.json` and `meta.json`) are completely optional:

```text
my-docs/
├── mada.json                 optional site settings
├── index.md                  home page (default language)
├── index.en.md               English translation
└── guides/
    ├── meta.json             optional section title, icon, and ordering
    ├── install.md
    └── install.en.md
```

A minimal `mada.json` sets the site title and available languages:

```json
{
  "name": "Team Handbook",
  "i18n": { "defaultLanguage": "id", "languages": ["id", "en"] }
}
```

See [SCHEMA.md](SCHEMA.md) for front matter, ordering, modules, translations, diagrams, and all `mada.json` options.

---

## Other Installation Options

Beyond the global `master` archive in [Quick Start](#quick-start), you can pin a specific release tag or install **mada** inside a project so teammates share one version.

| Target | Command |
| :--- | :--- |
| **Global (release tag)** | `npm install -g https://github.com/zulfahmi-ardiansah/pub-markdown-read/archive/refs/tags/v0.10.0.tar.gz` |
| **Project dev dependency** | `npm install --save-dev github:zulfahmi-ardiansah/pub-markdown-read` |

> [!WARNING]
> For global installs, use a `.tar.gz` archive URL rather than `github:...` or `git+https://...`. On npm 11, global git installs link `mada` to a temporary directory that npm deletes immediately, causing `Cannot find module ...\node_modules\mada\bin\mada.js`.

For offline installation (`npm link`, local folder, or `npm pack`), updating, and uninstalling, see [Offline Installation, Updates, and Removal](guides/cli.md#offline-installation-updates-and-removal).

---

## Documentation

Detailed authoring rules, operational references, and security guides live alongside this README:

| Guide | Covers |
| :--- | :--- |
| [SCHEMA.md](SCHEMA.md) | Front matter, folders, `meta.json`, modules, translations, diagrams, formulas, and all `mada.json` settings. |
| [guides/cli.md](guides/cli.md) | All 21 CLI flags, background mode (`-d`, `ps`, `stop`), static builds, offline installs, updates, and uninstall. |
| [guides/deployment.md](guides/deployment.md) | Served file boundaries, DNS rebinding protection, search engine indexing (`--publish`), password protection (`--password`), and HTTPS reverse proxies. |
| [guides/mcp.md](guides/mcp.md) | AI assistant setup for Claude Code and Antigravity, `mcp_config.json`, available tools, search behavior, authentication, and privacy. |
| [guides/troubleshooting.md](guides/troubleshooting.md) | Error fixes, runtime notes, request pipeline, project structure, and browser libraries with licenses. |

---

## Good to Know

Keep four architectural boundaries in mind before deploying **mada** in production or restricted networks:

- Readers need **active internet access** because the viewer loads its client-side libraries and fonts from external CDNs.
- The built-in server speaks **plain HTTP only**, so place it behind Caddy, nginx, or a static host whenever HTTPS is required.
- Static builds (`mada build`) **omit live reload and `/mcp`** because both features depend on the running Node.js server.
- Password protection uses a **single shared password** with in-memory sessions rather than user accounts, so restarting **mada** signs everyone out.

Additional runtime notes (directory watching, reboot persistence, flat front matter, UI languages, and search indexing) are documented in [Runtime Notes](guides/troubleshooting.md#runtime-notes).
