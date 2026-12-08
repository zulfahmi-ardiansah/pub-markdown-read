/*
 * lib/auth.js: password protection for `mada`.
 *
 * `mada --password` stores a scrypt hash of the password in mada.json ("password"); the password itself is
 * never written anywhere. While serving, every request needs a session, except the login page and
 * robots.txt. Sections, in order:
 *   Hashing    scrypt with a random salt, parameters stored in the hash, constant-time comparison
 *   Sessions   random tokens in an HttpOnly cookie, kept in memory: a restart signs everyone out
 *   Gate       the login and logout routes, attempt limits, and the answer to requests without a session
 *   Login page a self-contained page: no scripts, no outside resources
 *
 * scrypt is built into Node, so mada keeps zero dependencies. The parameters follow OWASP's
 * recommendation (N=2^17, r=8, p=1): about 128 MB and a fraction of a second per check, which makes
 * guessing slow even for someone who has a copy of the hash.
 */
'use strict';

const crypto = require('crypto');
const path = require('path');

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

/* ---------- Gate ---------- */

/**
 * The gate in front of a password-protected site. intercept() answers the request itself and returns true
 * when it is a login or logout request, or when the reader is not signed in; it returns false when the
 * request may go on to the site.
 */
function createGate() {
  const sessions = new Map(); // token -> { expires, hash }: a new password signs everyone out
  const fails = new Map(); // address -> { count, resetAt }
  let checking = 0;

  setInterval(() => {
    const now = Date.now();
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

  async function login(req, res, ctx) {
    const page = (status, error, extra = {}) => sendLogin(res, status, ctx, error, req.method, extra);
    if (!sameOrigin(req)) return page(403, 'wrong');
    const ip = req.socket.remoteAddress || '';
    const f = failState(ip);
    if (f && f.count >= MAX_FAILS) {
      const minutes = Math.ceil((f.resetAt - Date.now()) / 60000);
      return page(429, 'tooMany', { minutes, 'Retry-After': String(minutes * 60) });
    }
    if (checking >= MAX_CHECKS) return page(503, 'busy', { 'Retry-After': '5' });

    let password = '';
    try {
      password = new URLSearchParams(await readBody(req, MAX_BODY)).get('password') || '';
    } catch (err) {
      return page(413, 'wrong');
    }

    checking++;
    let ok = false;
    try {
      ok = password.length <= MAX_LENGTH && (await verifyPassword(password, ctx.hash));
    } finally {
      checking--;
    }
    if (!ok) {
      const state = failState(ip) || { count: 0, resetAt: Date.now() + FAIL_WINDOW_MS };
      state.count++;
      fails.set(ip, state);
      return page(401, 'wrong');
    }

    fails.delete(ip);
    if (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value); // the oldest
    const token = crypto.randomBytes(32).toString('base64url');
    sessions.set(token, { expires: Date.now() + SESSION_MS, hash: ctx.hash });
    // Relative, so a site behind a path prefix lands on its own home page. The browser keeps the #/page
    // part of the address across the redirect, so the reader returns to the page they asked for.
    res.writeHead(303, { ...ctx.headers, Location: '../', 'Set-Cookie': cookie(req, token, SESSION_MS / 1000) });
    res.end();
  }

  return {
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

/* ---------- Login page ---------- */

const TEXT = {
  en: {
    title: 'Sign in',
    intro: 'This site is protected. Enter the password to continue.',
    password: 'Password',
    submit: 'Continue',
    wrong: 'That password is not right. Try again.',
    tooMany: 'Too many wrong passwords. Try again in {n} min.',
    busy: 'The server is busy. Try again in a moment.',
  },
  id: {
    title: 'Masuk',
    intro: 'Situs ini dilindungi. Masukkan kata sandi untuk melanjutkan.',
    password: 'Kata sandi',
    submit: 'Lanjutkan',
    wrong: 'Kata sandi tidak tepat. Coba lagi.',
    tooMany: 'Terlalu banyak kata sandi yang salah. Coba lagi dalam {n} menit.',
    busy: 'Server sedang sibuk. Coba lagi sebentar lagi.',
  },
};

const LOGIN_CSP = "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/* A colour from mada.json, used only when it is a plain hex value, so nothing else reaches the CSS. */
function hexColor(value, theme, fallback) {
  const v = value && typeof value === 'object' ? value[theme] : value;
  return typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) ? v : fallback;
}

function sendLogin(res, status, ctx, error, method, extra = {}) {
  const { minutes, ...headers } = extra;
  const s = ctx.settings;
  const lang = (s.i18n && s.i18n.defaultLanguage) === 'id' ? 'id' : 'en';
  const t = TEXT[lang];
  const name = String(s.name || path.basename(ctx.root));
  const message = error ? t[error].replace('{n}', minutes || 1) : '';
  const html = `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${escapeHtml(t.title)} | ${escapeHtml(name)}</title>
<style>
:root {
  --shell: ${hexColor(s.shell, 'light', '#06244a')}; --accent: ${hexColor(s.color, 'light', '#005eb8')}; --on-accent: #fff;
  --sheet: #fff; --ink: #0f172a; --muted: #5b6b80; --line: #d5dde8; --danger: #b42318;
  color-scheme: light;
}
@media (prefers-color-scheme: dark) {
  :root {
    --shell: ${hexColor(s.shell, 'dark', '#061630')}; --accent: ${hexColor(s.color, 'dark', '#5aa7f5')}; --on-accent: #061630;
    --sheet: #0d1a2e; --ink: #eef2f7; --muted: #9aabc0; --line: #263850; --danger: #f97066;
    color-scheme: dark;
  }
}
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; background: var(--shell);
  font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--ink); }
main { width: 100%; max-width: 360px; padding: 32px; border-radius: 16px; background: var(--sheet);
  box-shadow: 0 1px 2px rgba(2, 6, 23, .25), 0 24px 48px -16px rgba(2, 6, 23, .5); }
.tile { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 10px;
  background: var(--accent); color: var(--on-accent); font-weight: 700; }
h1 { margin: 16px 0 4px; font-size: 20px; line-height: 1.25; }
p { margin: 0 0 24px; color: var(--muted); font-size: 14px; }
label { display: block; margin-bottom: 6px; font-size: 13px; font-weight: 600; }
input { width: 100%; height: 44px; padding: 0 12px; border: 1px solid var(--line); border-radius: 8px;
  background: transparent; color: inherit; font: inherit; }
input:focus-visible { outline: 2px solid var(--accent); outline-offset: -1px; }
button { width: 100%; height: 44px; margin-top: 16px; border: 0; border-radius: 8px; background: var(--accent);
  color: var(--on-accent); font: inherit; font-weight: 600; cursor: pointer; }
button:hover { opacity: .9; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.error { margin: 12px 0 0; color: var(--danger); font-size: 13px; }
</style>
</head>
<body>
<main>
  <div class="tile" aria-hidden="true">${escapeHtml(name.trim().charAt(0).toUpperCase() || '?')}</div>
  <h1>${escapeHtml(name)}</h1>
  <p>${escapeHtml(t.intro)}</p>
  <form method="post">
    <input type="text" name="username" value="${escapeHtml(name)}" autocomplete="username" hidden>
    <label for="password">${escapeHtml(t.password)}</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required autofocus${error ? ' aria-invalid="true" aria-describedby="error"' : ''}>
    ${message ? `<p class="error" id="error" role="alert">${escapeHtml(message)}</p>` : ''}
    <button type="submit">${escapeHtml(t.submit)}</button>
  </form>
</main>
</body>
</html>
`;
  const body = Buffer.from(html);
  res.writeHead(status, {
    ...ctx.headers,
    ...headers,
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': body.length,
    'Content-Security-Policy': LOGIN_CSP,
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'same-origin', // so the form's POST carries its real Origin (see sameOrigin)
  });
  res.end(method === 'HEAD' ? undefined : body);
}

module.exports = { hashPassword, verifyPassword, isHash, passwordProblem, createGate, LOGIN_PATH, LOGOUT_PATH };
