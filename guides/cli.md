# CLI Reference and Operations

**mada** operates as a zero-dependency Node.js command for live serving, detached background management, static site exports, and offline package installs. Return to [README.md](../README.md) for the quick start, or see [SCHEMA.md](../SCHEMA.md) for `mada.json` and Markdown authoring.

---

## Running in the Background

Pass `-d` (or `--detach`) to start a documentation server in the background and return control to the terminal. Background servers stay active after you close the terminal window.

```bash
mada docs -d          # start ./docs in the background
mada ps               # list active background sites
mada stop docs        # stop the server for ./docs
mada stop             # stop the server for the current directory
mada stop --all       # stop all background sites
```

Starting a detached server prints the normal startup summary followed by its process ID and log file path:

```text
  Running in the background as process 26224. Its output goes to:
  /home/you/.mada/run/mxelo4r7-631680.log
  Stop it with: mada stop docs   (mada ps lists every site in the background)
```

Running `mada ps` lists every active background instance:

```text
  PROCESS   ADDRESS                  UP      CPU    RAM     FOLDER
  26224     http://localhost:3000/   2h 5m   0.0%   58 MB   /home/you/docs
```

`CPU` is the current use as a share of one processor core, so it can exceed 100%. `RAM` is the physical memory the process holds. A `-` means the system did not let **mada** read the value.

You can also terminate a server directly using `kill <PID>` on macOS and Linux or `taskkill /F /PID <PID>` on Windows. Startup failures, such as an occupied port, print the error reason and exit with status `1`.

**mada** stores background process records and logs in `~/.mada/run` and removes each record when its server stops. Detached servers do not restart automatically after a system reboot; use systemd, launchd, Windows Task Scheduler, or pm2 for persistent services.

---

## Building a Static Site

Live serving with `mada [folder]` keeps configuration, the sidebar tree, and `robots.txt` in memory without modifying your source folder. To deploy to GitHub Pages, Netlify, Cloudflare Pages, or nginx, generate a static bundle with `mada build`:

```bash
mada build docs --out dist
```

The build writes a self-contained output directory:

```text
dist/
├── index.html        viewer entry page
├── assets/           viewer CSS and JavaScript
├── config.json       compiled settings from mada.json
├── docs.json         generated sidebar tree
├── robots.txt        search engine rules
├── docs/             copied Markdown pages and media
└── .mada-build       marker identifying a mada build directory
```

**mada** overwrites an output directory only if it is empty or contains a `.mada-build` marker, preventing accidental deletion of unrelated folders. Serve the built folder over `http://` or `https://`; opening `index.html` directly via `file://` fails because browsers block local file fetches.

---

## Command-Line Arguments

All arguments are optional. **mada** exits with `0` on success and `1` on errors such as a missing folder, invalid port, or port conflict. Settings in `mada.json` act as defaults and are documented in [SCHEMA.md](../SCHEMA.md#the-settings-file-madajson).

| Argument | Default | Description |
| :--- | :---: | :--- |
| `[folder]` | `.` | Target folder to serve or build. |
| `-p`, `--port <n>` | `3000` | Port to listen on. Overrides `port` in `mada.json`. |
| `--host <address>` | `127.0.0.1` | Bind address. Pass `0.0.0.0` to allow access from other devices on the network. |
| `--allowed-host <name>` | none | Extra host name to accept, such as `docs.example.com` behind a reverse proxy. Repeatable. |
| `-o`, `--open` | off | Open the served site in the default browser. |
| `-d`, `--detach` | off | Run the server in the background and return to the prompt. |
| `--all` | off | Used with `mada stop` to terminate every running background site. |
| `--out <dir>` | `dist` | Output directory for `mada build`. |
| `--password` | off | Prompt for a password (hidden input), store its `scrypt` hash in `mada.json`, and protect the site. |
| `--remove-password` | off | Remove the saved password hash from `mada.json`. |
| `--no-password` | off | Ignore the saved password for the current serve or build run only. |
| `--publish` | off | Allow search engines to index the site. Applies to both `mada` and `mada build`. |
| `--name <text>` | folder name | Site name shown in the sidebar, browser tab, and sign-in page. Overrides `name` in `mada.json`. |
| `--favicon <path>` | mada icon | Browser tab icon path relative to the served folder, or an `https://` URL. Overrides `favicon` in `mada.json`. |
| `--sidebar-labels <mode>` | `title` | Use `title` for page/section titles or `filename` for raw file and folder names. Overrides `sidebarLabels` in `mada.json`. |
| `--mermaid-addons <list>` | none | Comma-separated diagram add-ons: `elk`, `tidy-tree`, `zenuml`, `logos`, `mdi`. Overrides `mermaidAddons` in `mada.json`. |
| `--nowrap-columns <list>` | none | Comma-separated table header names (case-insensitive) kept on one line. Overrides `nowrapColumns` in `mada.json`. |
| `--no-live-reload` | off | Hide the file-change refresh notice in open tabs. Overrides `liveReload` in `mada.json`. |
| `--no-paragraph-subtitle` | off | Keep the first paragraph in the body instead of showing it under the title. Overrides `subtitleFromParagraph` in `mada.json`. |
| `-h`, `--help` | none | Display usage information. |
| `-v`, `--version` | none | Display the installed version. |

### Command Examples

```bash
mada .                                # serve the current folder on port 3000
mada docs --port 80                   # serve ./docs on port 80
mada . --host 0.0.0.0 --open          # share on the local network and open a browser
mada docs -d                          # run ./docs in the background
mada build docs --out site            # build ./docs into ./site
mada . --sidebar-labels filename      # label the sidebar with file and folder names
mada docs --name "Team Handbook"      # override the site title
mada docs --favicon img/icon.png      # set a custom tab icon from the docs folder
mada docs --mermaid-addons elk,logos  # enable ELK layout and brand logos in Mermaid
mada docs --nowrap-columns "No,Code"  # keep No and Code table columns on one line
mada build docs --publish             # build a static site open to search engines
mada docs --password                  # set a password and serve ./docs behind it
mada docs --remove-password           # clear the password and serve openly
```

---

## Offline Installation, Updates, and Removal

### Offline Installation Methods

For local development or air-gapped environments without GitHub access, choose one of the following installation methods:

| Method | Best For | Command |
| :--- | :--- | :--- |
| **Linked workspace** | Contributing to **mada** so local edits apply immediately | `npm link` (from the repository root) |
| **Local directory** | Machines without internet access to GitHub | `npm install -g /path/to/pub-markdown-read` |
| **Packed tarball** | Distributing a fixed snapshot across offline machines | `npm install -g /path/to/mada-0.10.0.tgz` |

Run `npm pack` from the repository root to create `mada-0.10.0.tgz` (roughly 119 kB), bundling the CLI, viewer assets, `README.md`, `SCHEMA.md`, and these guides.

### Updating and Removing mada

npm does not automatically update packages installed from GitHub URLs. Re-running the install command overwrites the existing version directly without uninstalling first:

1. **Check your installed version** with `mada --version`.
2. **List available release tags** on GitHub:
   ```bash
   git ls-remote --tags https://github.com/zulfahmi-ardiansah/pub-markdown-read
   ```
3. **Run the update command** matching your installation method:

| Installation Method | Update Command |
| :--- | :--- |
| Global (latest `master`) | `npm install -g https://github.com/zulfahmi-ardiansah/pub-markdown-read/archive/refs/heads/master.tar.gz` |
| Global (release tag) | `npm install -g https://github.com/zulfahmi-ardiansah/pub-markdown-read/archive/refs/tags/v0.10.0.tar.gz` |
| Project dev dependency | `npm install --save-dev github:zulfahmi-ardiansah/pub-markdown-read#v0.10.0` |
| `npm link` or local folder | `git pull` inside the **mada** repository folder |
| Packed tarball | `npm install -g /path/to/mada-0.10.0.tgz` (with the newer archive) |

Confirm the upgrade with `mada --version`. Inside a project, commit both `package.json` and `package-lock.json` so teammates receive the new version on their next `npm install`.

To uninstall **mada**, run `npm uninstall -g mada` (global) or `npm uninstall mada` (project).
