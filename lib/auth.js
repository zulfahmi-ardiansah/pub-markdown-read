/*
 * lib/auth.js: password protection for `mada`.
 *
 * `mada --password` stores a scrypt hash of the password in mada.json ("password"); the password itself is
 * never written anywhere. While serving, every request needs a session, except the login page and
 * robots.txt. Sections, in order:
 *   Hashing    scrypt with a random salt, parameters stored in the hash, constant-time comparison
 *   Sessions   random tokens in an HttpOnly cookie, kept in memory: a restart signs everyone out
 *   Gate       the login and logout routes, attempt limits, and the answer to requests without a session.
 *              Programs (lib/mcp.js) send the password in the X-Mada-Password header instead
 *   Login page a self-contained page: no scripts, no outside resources
 *
 * scrypt is built into Node, so mada keeps zero dependencies. The parameters follow OWASP's
 * recommendation (N=2^17, r=8, p=1): about 128 MB and a fraction of a second per check, which makes
 * guessing slow even for someone who has a copy of the hash.
 */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const site = require('./site');

/* ---------- Hashing ---------- */

const SCHEME = 'scrypt';
const COST_LOG2 = 17; // N = 2^17
const BLOCK_SIZE = 8; // r
const PARALLEL = 1; // p
const KEY_BYTES = 32;
const SALT_BYTES = 16;
const MIN_LENGTH = 8;
const MAX_LENGTH = 1024;

/* Memory scrypt needs for these parameters, with room to spare (Node's default cap is 32 MB). */
const maxmem = (log2N, r) => 256 * 2 ** log2N * r;

function scrypt(password, salt, log2N, r, p) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, KEY_BYTES, { N: 2 ** log2N, r, p, maxmem: maxmem(log2N, r) }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
}

/** "scrypt$17$8$1$<salt>$<key>", salt and key in base64url. */
async function hashPassword(password) {
  const salt = crypto.randomBytes(SALT_BYTES);
  const key = await scrypt(password, salt, COST_LOG2, BLOCK_SIZE, PARALLEL);
  return [SCHEME, COST_LOG2, BLOCK_SIZE, PARALLEL, salt.toString('base64url'), key.toString('base64url')].join('$');
}

/* The stored hash, split and bounds-checked; null when it is not one mada made. The bounds keep a hand-
   edited value from asking scrypt for gigabytes. */
function parseHash(value) {
  if (typeof value !== 'string') return null;
  const parts = value.split('$');
  if (parts.length !== 6 || parts[0] !== SCHEME) return null;
  const [log2N, r, p] = parts.slice(1, 4).map(Number);
  if (!(log2N >= 14 && log2N <= 20 && r >= 1 && r <= 16 && p >= 1 && p <= 4)) return null;
  const salt = Buffer.from(parts[4], 'base64url');
  const key = Buffer.from(parts[5], 'base64url');
  if (salt.length < 16 || key.length < 32) return null;
  return { log2N, r, p, salt, key };
}

const isHash = (value) => parseHash(value) !== null;

/** Whether `password` matches the stored hash. Compared in constant time. */
async function verifyPassword(password, stored) {
  const h = parseHash(stored);
  if (!h) return false;
  const key = await scrypt(password, h.salt, h.log2N, h.r, h.p);
  return key.length === h.key.length && crypto.timingSafeEqual(key, h.key);
}

/** Why a new password is not acceptable, or '' when it is. */
function passwordProblem(password) {
  if (password.length < MIN_LENGTH) return `the password must be at least ${MIN_LENGTH} characters.`;
  if (password.length > MAX_LENGTH) return `the password must be at most ${MAX_LENGTH} characters.`;
  return '';
}

/* ---------- Sessions and attempt limits ---------- */

const SESSION_MS = 12 * 60 * 60 * 1000; // signed in for 12 hours
const MAX_SESSIONS = 10000;
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 10; // wrong passwords per address per window
const MAX_CHECKS = 4; // password checks running at once; each one holds about 128 MB
const MAX_BODY = 4096;

const LOGIN_PATH = '/__mada/login';
const LOGOUT_PATH = '/__mada/logout';

/* The cookie name carries the port, so two mada sites on one machine keep separate sign-ins. */
const cookieName = (req) => `mada_session_${req.socket.localPort}`;

function readCookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return '';
}

function cookie(req, value, maxAgeSeconds) {
  // Secure only over HTTPS (directly or behind a proxy that says so); on plain HTTP the browser would drop it.
  const https = req.socket.encrypted || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
  return `${cookieName(req)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${https ? '; Secure' : ''}`;
}

/* A POST from another site is refused, so no other page can sign a reader in or out. */
function sameOrigin(req) {
  // Browsers say where a request comes from in Sec-Fetch-Site; older ones only in Origin. mada's pages
  // send no referrer, which makes Origin "null" unless the request asks otherwise (the login page and
  // the viewer's sign-out do). A request with neither header is not from a browser page (curl, scripts).
  const fetchSite = req.headers['sec-fetch-site'];
  if (fetchSite) return fetchSite === 'same-origin' || fetchSite === 'none';
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch (err) {
    return false;
  }
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('too large'));
        req.destroy();
      } else {
        chunks.push(c);
      }
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/* Where programs put the site's password, as it is. */
const PASSWORD_HEADER = 'X-Mada-Password';

/* ---------- Gate ---------- */

/**
 * The gate in front of a password-protected site. intercept() answers the request itself and returns true
 * when it is a login or logout request, or when the reader is not signed in; it returns false when the
 * request may go on to the site.
 */
function createGate() {
  const sessions = new Map(); // token -> { expires, hash }: a new password signs everyone out
  const fails = new Map(); // address -> { count, resetAt }
  const accepted = new Map(); // keyed digest of a password sent in a header -> { expires, hash }
  const digestKey = crypto.randomBytes(32);
  let checking = 0;

  setInterval(() => {
    const now = Date.now();
    for (const [k, a] of accepted) if (a.expires <= now) accepted.delete(k);
    for (const [k, s] of sessions) if (s.expires <= now) sessions.delete(k);
    for (const [k, f] of fails) if (f.resetAt <= now) fails.delete(k);
  }, 60 * 1000).unref();

  const sessionOf = (req, hash) => {
    const token = readCookie(req, cookieName(req));
    const s = token && sessions.get(token);
    if (!s) return '';
    if (s.expires <= Date.now() || s.hash !== hash) {
      sessions.delete(token);
      return '';
    }
    return token;
  };

  const failState = (ip) => {
    const f = fails.get(ip);
    if (f && f.resetAt > Date.now()) return f;
    fails.delete(ip);
    return null;
  };

  /* Checks a password within the attempt limits: { ok: true }, or { status, reason, minutes }. */
  async function check(ip, readPassword, hash) {
    const f = failState(ip);
    if (f && f.count >= MAX_FAILS) {
      return { status: 429, reason: 'tooMany', minutes: Math.ceil((f.resetAt - Date.now()) / 60000) };
    }
    if (checking >= MAX_CHECKS) return { status: 503, reason: 'busy' };

    let password = '';
    try {
      password = await readPassword();
    } catch (err) {
      return { status: 413, reason: 'wrong' };
    }

    checking++;
    let ok = false;
    try {
      ok = password.length <= MAX_LENGTH && (await verifyPassword(password, hash));
    } finally {
      checking--;
    }
    if (!ok) {
      const state = failState(ip) || { count: 0, resetAt: Date.now() + FAIL_WINDOW_MS };
      state.count++;
      fails.set(ip, state);
      return { status: 401, reason: 'wrong' };
    }
    fails.delete(ip);
    return { ok: true };
  }

  const retryAfter = ({ reason, minutes }) => (reason === 'tooMany' ? { 'Retry-After': String(minutes * 60) }
    : reason === 'busy' ? { 'Retry-After': '5' } : {});

  async function login(req, res, ctx) {
    const page = (status, error, extra = {}) => sendLogin(res, status, ctx, error, req.method, extra);
    if (!sameOrigin(req)) return page(403, 'wrong');
    const ip = req.socket.remoteAddress || '';
    const fromForm = async () => new URLSearchParams(await readBody(req, MAX_BODY)).get('password') || '';
    const result = await check(ip, fromForm, ctx.hash);
    if (!result.ok) {
      const { minutes } = result;
      return page(result.status, result.reason, { ...(minutes ? { minutes } : {}), ...retryAfter(result) });
    }

    if (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value); // the oldest
    const token = crypto.randomBytes(32).toString('base64url');
    sessions.set(token, { expires: Date.now() + SESSION_MS, hash: ctx.hash });
    // Relative, so a site behind a path prefix lands on its own home page. The browser keeps the #/page
    // part of the address across the redirect, so the reader returns to the page they asked for.
    res.writeHead(303, { ...ctx.headers, Location: '../', 'Set-Cookie': cookie(req, token, SESSION_MS / 1000) });
    res.end();
  }

  return {
    /**
     * For programs, which cannot fill in the form: checks the password in PASSWORD_HEADER. Returns
     * null when it is right, otherwise { status, message, headers }. A right one is remembered as a keyed
     * digest, because the slow check cannot run on every request.
     */
    async authorize(req, hash) {
      const password = String(req.headers[PASSWORD_HEADER.toLowerCase()] || '').trim();
      if (!password) {
        return { status: 401, message: `This site has a password. Send it in the ${PASSWORD_HEADER} header.`, headers: {} };
      }
      const digest = crypto.createHmac('sha256', digestKey).update(password).digest('base64url');
      const known = accepted.get(digest);
      if (known && known.hash === hash && known.expires > Date.now()) return null;
      const result = await check(req.socket.remoteAddress || '', () => password, hash);
      if (result.ok) {
        accepted.set(digest, { expires: Date.now() + SESSION_MS, hash });
        return null;
      }
      const message = result.reason === 'tooMany' ? `Too many wrong passwords. Try again in ${result.minutes} min.`
        : result.reason === 'busy' ? 'The server is busy. Try again in a moment.' : 'That password is not right.';
      return { status: result.status, message, headers: retryAfter(result) };
    },

    intercept(req, res, pathname, ctx) {
      const token = sessionOf(req, ctx.hash);

      if (pathname === LOGIN_PATH) {
        if (req.method === 'POST') {
          login(req, res, ctx).catch(() => sendLogin(res, 500, ctx, 'busy', req.method));
          return true;
        }
        if (token) {
          res.writeHead(303, { ...ctx.headers, Location: '../' });
          res.end();
          return true;
        }
        sendLogin(res, 200, ctx, '', req.method);
        return true;
      }

      if (pathname === LOGOUT_PATH) {
        if (req.method !== 'POST' || !sameOrigin(req)) {
          res.writeHead(405, { ...ctx.headers, Allow: 'POST' });
          res.end();
          return true;
        }
        if (token) sessions.delete(token);
        res.writeHead(204, { ...ctx.headers, 'Set-Cookie': cookie(req, '', 0) });
        res.end();
        return true;
      }

      if (token) return false;

      // Not signed in: the page itself goes to the login form; anything else (the viewer's own requests
      // for settings and pages) gets 401, which makes the viewer reload into the form.
      if (pathname === '/' || pathname === '/index.html') {
        res.writeHead(303, { ...ctx.headers, Location: LOGIN_PATH.slice(1) });
      } else {
        res.writeHead(401, { ...ctx.headers, 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end(req.method === 'HEAD' || res.statusCode === 303 ? undefined : 'Sign in required');
      return true;
    },
  };
}

/* ---------- Login page ----------
   A compact card centred on the frame, built from the viewer's own tokens and sizes (serve/assets/app.css):
   the shell gradient, the sheet's corners and shadow, the sidebar's logo tile, and a root of 94% with rem sizes.
   It shares the viewer's stored theme (mdserve.theme), so a choice made on one page holds on the other. */

const TEXT = {
  en: {
    servedWith: 'Served by',
    title: 'Sign in',
    hint: 'No password? Contact the site owner.',
    capsLock: 'Caps Lock is on.',
    password: 'Password',
    show: 'Show password',
    hide: 'Hide password',
    toDark: 'Switch to dark theme',
    toLight: 'Switch to light theme',
    submit: 'Sign in',
    wrong: 'That password is not right. Try again.',
    tooMany: 'Too many wrong passwords. Try again in {n} min.',
    busy: 'The server is busy. Try again in a moment.',
  },
  id: {
    servedWith: 'Disajikan dengan',
    title: 'Masuk',
    hint: 'Belum punya kata sandi? Hubungi pengelola.',
    capsLock: 'Caps Lock sedang aktif.',
    password: 'Kata sandi',
    show: 'Tampilkan kata sandi',
    hide: 'Sembunyikan kata sandi',
    toDark: 'Beralih ke tema gelap',
    toLight: 'Beralih ke tema terang',
    submit: 'Masuk',
    wrong: 'Kata sandi tidak tepat. Coba lagi.',
    tooMany: 'Terlalu banyak kata sandi yang salah. Coba lagi dalam {n} menit.',
    busy: 'Server sedang sibuk. Coba lagi sebentar lagi.',
  },
};

/* The page runs two small scripts (theme, show-password), allowed by a fresh nonce per response. */
const loginCsp = (nonce) => [
  "default-src 'none'",
  `script-src 'nonce-${nonce}'`,
  "style-src 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' data: https:",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
].join('; ');

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/* A colour from mada.json, used only when it is a plain hex value, so nothing else reaches the CSS. */
function hexColor(value, theme) {
  const v = value && typeof value === 'object' ? value[theme] : value;
  return typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : '';
}

/* An image path from mada.json as the sign-in page (at __mada/login) must write it. */
function fromLogin(value) {
  const v = site.intoDocs(value);
  if (typeof v !== 'string' || !v) return '';
  return v.startsWith(site.DOCS_PREFIX) ? `../${v}` : v;
}

const PROJECT_URL = 'https://github.com/zulfahmi-ardiansah/pub-markdown-read'; // the link in the sign-in page's footer

/* mada's own tab icon, inline because the gate keeps assets/ closed until sign-in. */
const DEFAULT_ICON = 'data:image/svg+xml;base64,' + fs.readFileSync(path.join(__dirname, '..', 'serve', 'assets', 'favicon.svg')).toString('base64');

/* Lucide icons (ISC licence), inline because the page loads no icon library. */
const svg = (cls, size, body) => `<svg class="${cls}" width="${size}" height="${size}" style="width:${size / 16}rem;height:${size / 16}rem" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const ICON_LOCK = svg('lead', 16, '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>');
const ICON_EYE = svg('eye', 16, '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>');
const ICON_EYE_OFF = svg('eye-off', 16, '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>');
const ICON_ALERT = svg('alert', 16, '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>');
const ICON_MOON = svg('moon', 16, '<path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/>');
const ICON_SUN = svg('sun', 16, '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>');

/* The tokens of serve/assets/app.css that this page uses. Keep them in step with that file. */
const LOGIN_CSS = `
:root {
  --shell: var(--shell-light, #06244a);
  --shell-top: color-mix(in srgb, var(--shell), #1373d6 42%);
  --shell-bottom: color-mix(in srgb, var(--shell), #000 18%);
  --shell-fg: #c3d3ea;
  --shell-muted: #abbcd6;
  --shell-primary: #1373d6;
  --sheet: #ffffff;
  --accent: var(--accent-light, #005eb8);
  --fg: #2a3a55;
  --fg-strong: #0a2a52;
  --muted: #47607f;
  --border: #dce5f0;
  --surface: #f7f9fc;
  --danger: #b42318;
  --warning: #a15c00;
  color-scheme: light;
}
.dark {
  --shell: var(--shell-dark, #061630);
  --shell-top: var(--shell);
  --shell-bottom: var(--shell);
  --shell-fg: #a9bad6;
  --shell-muted: #7f93b5;
  --shell-primary: #1a73d1;
  --sheet: #081b3a;
  --accent: var(--accent-dark, #5aa7f5);
  --fg: #d3def0;
  --fg-strong: #e8eef8;
  --muted: #9db0cf;
  --border: #223e6b;
  --surface: #0b2043;
  --danger: #ff8a80;
  --warning: #f5b84a;
  color-scheme: dark;
}
html { font-size: 94%; }
* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0 1rem;
  background-color: var(--shell);
  background-image: linear-gradient(200deg, var(--shell-top) 0%, var(--shell) 55%, var(--shell-bottom) 100%);
  background-attachment: fixed;
  color: var(--fg);
  font-family: Inter, ui-sans-serif, system-ui, sans-serif;
  font-size: 0.875rem;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}

/* The brand and the card, centred in the space above the footer. */
.stage {
  flex: 1; width: 100%;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 1.75rem; padding: 3rem 0 2rem;
}

/* Brand: the sidebar's logo tile, larger, with the site name under it. */
.mark { display: flex; flex-direction: column; align-items: center; gap: 0.875rem; text-align: center; }
.tile {
  display: grid; place-items: center; flex: none; width: 3.25rem; height: 3.25rem; border-radius: 0.875rem;
  background: var(--shell-primary); color: #fff; font-size: 1.375rem; font-weight: 700;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .25), 0 8px 20px -8px rgba(2, 6, 23, .6);
}
.logo { display: block; height: 3.25rem; width: auto; max-width: 14rem; object-fit: contain; }
.name { font-size: 1.125rem; font-weight: 600; line-height: 1.75rem; letter-spacing: -0.025em; color: #fff; }

/* Card: the viewer's sheet, at the size of the form. */
.card {
  width: 100%; max-width: 24rem;
  padding: 2rem;
  border-radius: 1rem;
  background: var(--sheet);
  box-shadow: 0 1px 2px rgba(2, 6, 23, .25), 0 24px 48px -16px rgba(2, 6, 23, .5), 0 0 0 1px rgba(255, 255, 255, .06);
}
.sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}

/* Theme switch: in the page's corner, on the frame. */
.theme {
  position: fixed; top: 1rem; right: 1rem;
  display: grid; place-items: center; width: 2.25rem; height: 2.25rem;
  border: 0; border-radius: 0.5rem; background: transparent; color: var(--shell-muted); cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease;
}
.theme:hover { background: rgba(255, 255, 255, .08); color: #fff; }
.dark .theme .moon, :root:not(.dark) .theme .sun { display: none; }

/* Footer: pinned to the foot of the page, with mada's mark. */
.foot {
  display: flex; align-items: center; gap: 0.375rem;
  margin: 0; padding: 1.25rem 0 1.5rem;
  font-size: 0.75rem; color: var(--shell-muted);
}
.foot img { width: 0.875rem; height: 0.875rem; }
.foot a { display: inline-flex; align-items: center; gap: .35rem; border-radius: 4px; font-weight: 600; color: var(--shell-fg); text-decoration: none; }
.foot a:hover { text-decoration: underline; text-underline-offset: 3px; }
.foot a:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }

/* Type follows the viewer: text-sm (0.875rem / 1.25rem) for controls, 0.8125rem for secondary lines, medium buttons. */
label { display: block; margin-bottom: 0.5rem; font-size: 0.875rem; font-weight: 500; line-height: 1.25rem; color: var(--fg-strong); }
.field { position: relative; }
.lead { position: absolute; left: 0.875rem; top: 0.875rem; color: var(--muted); pointer-events: none; }
input[type=password], input[type=text] {
  width: 100%; height: 2.75rem; padding: 0 2.75rem 0 2.5rem;
  border: 1px solid var(--border); border-radius: 0.5rem; background: transparent;
  color: var(--fg-strong); font: inherit;
  transition: border-color 150ms ease, box-shadow 150ms ease;
}
input:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent); }
input[aria-invalid=true] { border-color: var(--danger); }
.reveal {
  position: absolute; right: 0.375rem; top: 0.375rem; display: grid; place-items: center; width: 2rem; height: 2rem;
  border: 0; border-radius: 0.375rem; background: transparent; color: var(--muted); cursor: pointer;
}
.reveal:hover { background: var(--surface); color: var(--fg-strong); }
.reveal[aria-pressed=true] .eye, .reveal[aria-pressed=false] .eye-off { display: none; }
.error {
  display: flex; gap: 0.5rem; align-items: flex-start; margin: 0.75rem 0 0; padding: 0.5rem 0.75rem;
  border-radius: 0.5rem; background: color-mix(in srgb, var(--danger) 10%, transparent);
  color: var(--danger); font-size: 0.8125rem; line-height: 1.25rem;
}
.error svg, .caps svg { flex: none; margin-top: 0.125rem; }
.caps { display: flex; gap: 0.375rem; align-items: flex-start; margin: 0.5rem 0 0; color: var(--warning); font-size: 0.8125rem; line-height: 1.25rem; }
.caps[hidden] { display: none; }
.submit {
  width: 100%; height: 2.75rem; margin-top: 1.25rem; border: 0; border-radius: 0.5rem;
  background: var(--accent); color: var(--sheet); font: inherit; font-weight: 500; line-height: 1.25rem; cursor: pointer;
  transition: opacity 150ms ease;
}
.submit:hover { opacity: .9; }
.hint { margin: 1rem 0 0; text-align: center; font-size: 0.8125rem; line-height: 1.25rem; color: var(--muted); }
:where(button, input):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
input:focus-visible { outline: none; }

@media (max-width: 479px) {
  .card { padding: 1.5rem 1.25rem; }
  .stage { padding-top: 4rem; }
}
@media (prefers-reduced-motion: reduce) {
  * { transition: none !important; }
}
`;

function sendLogin(res, status, ctx, error, method, extra = {}) {
  const { minutes, ...headers } = extra;
  const s = ctx.settings;
  const lang = (s.i18n && s.i18n.defaultLanguage) === 'id' ? 'id' : 'en';
  const t = TEXT[lang];
  const name = String(s.name || path.basename(ctx.root));
  const message = error ? t[error].replace('{n}', minutes || 1) : '';
  const nonce = crypto.randomBytes(16).toString('base64');

  // The same logo rules as the viewer's sidebar, which also sits on the dark frame.
  const logo = s.logo && typeof s.logo === 'object' ? fromLogin(s.logo.dark || s.logo.light) : fromLogin(s.logo);
  const showName = s.showName !== undefined ? !!s.showName : !logo;
  const mark = logo
    ? `<img class="logo" src="${escapeHtml(logo)}" alt="${showName ? '' : escapeHtml(name)}">`
    : `<span class="tile" aria-hidden="true">${escapeHtml(name.trim().charAt(0).toUpperCase() || '?')}</span>`;
  const favicon = fromLogin(s.favicon);
  // mada.json colours, as the viewer applies them (see applyConfig in app.js).
  const colors = [
    ['--accent-light', hexColor(s.color, 'light')], ['--accent-dark', hexColor(s.color, 'dark')],
    ['--shell-light', hexColor(s.shell, 'light')], ['--shell-dark', hexColor(s.shell, 'dark')],
  ].filter(([, v]) => v).map(([k, v]) => `${k}: ${v};`).join(' ');

  const html = `<!DOCTYPE html>
<html lang="${lang}"${colors ? ` style="${colors}"` : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${escapeHtml(t.title)} | ${escapeHtml(name)}</title>
<script nonce="${nonce}">
  // Before the first paint: the theme the reader chose in the viewer, else the system setting.
  (function () {
    var stored = null;
    try { stored = localStorage.getItem('mdserve.theme'); } catch (e) {}
    var light = stored ? stored === 'light' : window.matchMedia('(prefers-color-scheme: light)').matches;
    document.documentElement.classList.toggle('dark', !light);
  })();
</script>
<link rel="icon" href="${escapeHtml(favicon || DEFAULT_ICON)}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>${LOGIN_CSS}</style>
</head>
<body>
<button type="button" class="theme" id="theme" data-to-dark="${escapeHtml(t.toDark)}" data-to-light="${escapeHtml(t.toLight)}" hidden>${ICON_MOON}${ICON_SUN}</button>
<div class="stage">
<div class="mark">
  ${mark}
  ${showName ? `<span class="name">${escapeHtml(name)}</span>` : ''}
</div>
<main class="card">
  <form method="post">
    <h1 class="sr-only">${escapeHtml(t.title)}</h1>
    <input type="text" name="username" value="${escapeHtml(name)}" autocomplete="username" hidden>
    <label for="password">${escapeHtml(t.password)}</label>
    <div class="field">
      ${ICON_LOCK}
      <input id="password" name="password" type="password" autocomplete="current-password" required autofocus${error ? ' aria-invalid="true" aria-describedby="error"' : ''}>
      <button type="button" class="reveal" id="reveal" aria-pressed="false" aria-label="${escapeHtml(t.show)}" title="${escapeHtml(t.show)}"
              data-show="${escapeHtml(t.show)}" data-hide="${escapeHtml(t.hide)}" hidden>${ICON_EYE}${ICON_EYE_OFF}</button>
    </div>
    <p class="caps" id="caps" aria-live="polite" hidden>${ICON_ALERT}<span>${escapeHtml(t.capsLock)}</span></p>
    ${message ? `<p class="error" id="error" role="alert">${ICON_ALERT}<span>${escapeHtml(message)}</span></p>` : ''}
    <button type="submit" class="submit">${escapeHtml(t.submit)}</button>
    <p class="hint">${escapeHtml(t.hint)}</p>
  </form>
</main>
</div>
<footer class="foot">${escapeHtml(t.servedWith)} <a href="${PROJECT_URL}" target="_blank" rel="noopener noreferrer"><img src="${DEFAULT_ICON}" alt="">mada</a></footer>
<script nonce="${nonce}">
(function () {
  // Both buttons need this script, so they stay hidden without it; the form works either way.
  var root = document.documentElement;
  var theme = document.getElementById('theme');
  var label = function () {
    theme.title = root.classList.contains('dark') ? theme.dataset.toLight : theme.dataset.toDark;
    theme.setAttribute('aria-label', theme.title);
  };
  theme.hidden = false;
  label();
  theme.addEventListener('click', function () {
    var dark = !root.classList.contains('dark');
    root.classList.toggle('dark', dark);
    try { localStorage.setItem('mdserve.theme', dark ? 'dark' : 'light'); } catch (e) {}
    label();
  });

  var input = document.getElementById('password');
  var reveal = document.getElementById('reveal');
  reveal.hidden = false;
  reveal.addEventListener('click', function () {
    var show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    reveal.setAttribute('aria-pressed', String(show));
    reveal.title = show ? reveal.dataset.hide : reveal.dataset.show;
    reveal.setAttribute('aria-label', reveal.title);
    input.focus();
  });

  // A note under the field while Caps Lock is on, the usual cause of a password that "should" work.
  var caps = document.getElementById('caps');
  var checkCaps = function (e) { if (e.getModifierState) caps.hidden = !e.getModifierState('CapsLock'); };
  input.addEventListener('keydown', checkCaps);
  input.addEventListener('keyup', checkCaps);
  input.addEventListener('blur', function () { caps.hidden = true; });
})();
</script>
</body>
</html>
`;
  const body = Buffer.from(html);
  res.writeHead(status, {
    ...ctx.headers,
    ...headers,
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': body.length,
    'Content-Security-Policy': loginCsp(nonce),
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'same-origin', // so the form's POST carries its real Origin (see sameOrigin)
  });
  res.end(method === 'HEAD' ? undefined : body);
}

module.exports = { hashPassword, verifyPassword, isHash, passwordProblem, createGate, sameOrigin, readBody, LOGIN_PATH, LOGOUT_PATH };
