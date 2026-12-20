# Deployment, Security, and Access Control

**mada** is designed to run directly against working folders, so it enforces strict defaults for file exposure, host validation, search engine indexing, and optional password access. Return to [README.md](../README.md) for the overview, or see [cli.md](cli.md) for all command-line flags.

---

## File and Network Boundaries

When serving a folder, **mada** restricts which files and callers can reach the server through the following safeguards:

- Only Markdown files, supported media (images, PDF, audio, and video), and explicit module `download` files are served, while **entries listed in `exclude`** remain completely inaccessible.
- Hidden files such as `.env`, the `mada.json` settings file, `node_modules`, symlinks pointing outside the root folder, and Windows short names such as `PRIVAT~1` are **never exposed over HTTP**.
- Incoming requests are accepted only for `localhost`, IP addresses, and the machine's own host name to **prevent DNS rebinding attacks**, unless extra domains are explicitly registered with `--allowed-host`.
- The server listens on `127.0.0.1` by default, so **other devices on the network** can connect only after you pass `--host 0.0.0.0`.
- When password protection is active, **unauthenticated visitors** receive only the sign-in page, `robots.txt`, and the configured `logo` and `favicon`.
- All rendered Markdown HTML is **sanitized by DOMPurify** in the browser, stripping `<script>`, `<style>`, and form elements before display.

---

## Search Engine Visibility

By default, **mada** asks search engines to exclude the site from search results. It injects `<meta name="robots" content="noindex, nofollow">` into `index.html`, attaches an `X-Robots-Tag: noindex, nofollow` header to every live HTTP response, and serves a `robots.txt` that blocks crawlers from fetching raw Markdown files.

To allow search engines to index a public documentation site, pass `--publish` on the command line or set `"indexing": true` in `mada.json`:

```bash
mada . --publish
mada build docs --out dist --publish
```

The startup summary always reports whether indexing is allowed or disabled. Crawlers can still request the HTML shell so they can read the `noindex` directive. Because `noindex` does not restrict direct URL access, protect confidential documentation with a password, a VPN, or an authenticated reverse proxy.

---

## Password Protection

Run **mada** with `--password` to place a served folder behind a sign-in screen:

```bash
mada docs --password
```

```text
  Set a password for /home/you/docs

  New password:
  Repeat it:

  Password saved. /home/you/docs/mada.json keeps only a scrypt hash of it, never the password itself.
```

Typed characters remain hidden and the password must be at least 8 characters long. The `--password` flag intentionally accepts no inline value so secrets never leak into shell history or process listings. Every subsequent run of `mada docs` stays protected until you remove the password.

### Password Behavior

| Topic | Behavior |
| :--- | :--- |
| **Hash storage** | Writes a salted OWASP-recommended `scrypt` hash (`"password": "scrypt$17$8$1$..."`) into `mada.json`. The plaintext password is never stored and the hash is never sent to browsers. |
| **Sign-in sessions** | Sessions remain active for 12 hours per browser. Readers can sign out early using the button beside **Preferences** at the bottom of the sidebar. |
| **Brute-force throttling** | After 10 failed attempts from one IP address within 15 minutes, that address is blocked until the 15-minute window expires. Each verification also introduces a brief intentional delay. |
| **Updating or removing** | Re-run `mada docs --password` to rotate the password and invalidate all active sessions. Use `--remove-password` to delete the hash, or `--no-password` to serve or build openly for a single run. |
| **Pre-sign-in assets** | Unauthenticated visitors can load only the sign-in page, `robots.txt`, and the `logo` and `favicon` configured in `mada.json` so the sign-in page shows your branding. |
| **Atomic-save resilience** | If an editor temporarily deletes and recreates `mada.json` while saving, a running server keeps enforcing the active password until the file returns or the server restarts. |
| **Non-interactive setup** | When stdin is not a terminal, **mada** reads the first line as the password (`echo "$DOCS_PASSWORD" \| mada docs --password`). |

### Production Deployment Rules

Keep these operational constraints in mind whenever password protection is enabled:

- Place **mada** behind an **HTTPS reverse proxy** such as Caddy or nginx whenever the site is reachable beyond `127.0.0.1`, because plain HTTP transmits passwords and session cookies unencrypted. **mada** marks the cookie `Secure` automatically when the proxy sends `X-Forwarded-Proto: https`; pass `--allowed-host` when forwarding a custom domain.
- Static hosts cannot verify passwords, so **`mada build` refuses password-protected folders** and rejects `mada build --password`. Add `--no-password` only when you intentionally want an unprotected static export.
- If you commit `mada.json` to a public repository, choose a **long high-entropy passphrase** (four or more random words) because anyone holding the hash can attempt offline guessing.
- Password protection uses a **single shared password** with in-memory sessions rather than individual user accounts, so restarting **mada** signs everyone out.

For MCP password headers and AI provider privacy rules, see [mcp.md](mcp.md#authentication-and-privacy).
