// HTTP handler: static files from public/ (and shared/ under /shared/),
// /healthz, correct MIME types, ETags, cache headers and gzip. No framework.
import { stat, readFile } from 'node:fs/promises';
import { join, normalize, sep, extname, basename } from 'node:path';
import { gzip } from 'node:zlib';
import { createHash, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { ROOT_DIR, parseUrl } from './config.js';
import { clip } from './refusals.js';
import { APP_VERSION, PROTOCOL_VERSION, WS_PATH } from '../shared/constants.js';

const PUBLIC_DIR = join(ROOT_DIR, 'public');
const SHARED_DIR = join(ROOT_DIR, 'shared');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

const MAX_CACHED_FILE = 512 * 1024;
const GZIP_MIN = 1024; // smaller text files are not worth compressing
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg', '.txt']);
const gzipAsync = promisify(gzip);
// Keep the whole site out of search engines. Sent on every response (pages,
// assets, errors), so crawlers must be allowed to fetch: no robots.txt block.
const ROBOTS_TAG = 'noindex, nofollow, noarchive';
const cache = new Map(); // path -> { mtimeMs, size, body, etag, gz? }

// Every asset lives under /v/<build>/public/… or /v/<build>/shared/… (the
// layout on disk): relative ES module imports inherit that prefix, so each
// file of a new build has a new URL (no stale modules mixed with fresh ones,
// whatever a browser or proxy cached), and every import that is right on
// disk is right as a URL too.
const VERSIONED = /^\/v\/([\w.-]{1,64})\/(public|shared)(\/.*)$/;

// Map a URL path to a file on disk, or null when it is not allowed.
function resolvePath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const v = VERSIONED.exec(decoded);
  if (v) decoded = v[2] === 'shared' ? `/shared${v[3]}` : v[3];
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  if (decoded.split('/').some((seg) => seg.startsWith('.'))) return null; // no dotfiles, no ..

  let base = PUBLIC_DIR;
  let rel = decoded;
  if (decoded.startsWith('/shared/')) {
    base = SHARED_DIR;
    rel = decoded.slice('/shared'.length);
  }
  if (rel.endsWith('/')) rel += 'index.html';
  const full = normalize(join(base, rel));
  if (!full.startsWith(base + sep)) return null;
  if (!Object.hasOwn(MIME, extname(full).toLowerCase())) return null;
  return full;
}

const escapeAttr = (text) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// The Umami script tag that replaces <!--umami--> in index.html, or nothing.
// External script only (no inline code), so the CSP stays strict. Search and
// hash are stripped from every URL Umami sends: ?room= holds the room code.
// Automatic page views are off: stats.js sends virtual ones ('/', '/lobby',
// '/spel/<id>') itself, so a page is never counted twice and the real URL
// never leaves the page.
export function umamiTag(config) {
  const u = config.umami;
  if (!u) return '';
  const attrs = {
    src: u.script,
    'data-website-id': u.websiteId,
    'data-auto-track': 'false',
    'data-do-not-track': 'true',
    'data-exclude-search': 'true',
    'data-exclude-hash': 'true',
  };
  return `<script defer ${Object.entries(attrs).map(([k, v]) => `${k}="${escapeAttr(v)}"`).join(' ')}></script>`;
}

// stats: false for pages without the Umami script (the phone controller page).
export function securityHeaders(req, config, { stats: withStats = true } = {}) {
  const host = req.headers.host ?? '';
  const wsSources = config.allowedOrigins.length
    ? config.allowedOrigins.map((o) => o.replace(/^http/, 'ws')).join(' ')
    : `ws://${host} wss://${host}`;
  // Only the one Umami host, and only when statistics are configured.
  const stats = config.umami && withStats ? ` ${config.umami.origin}` : '';
  return {
    'Content-Security-Policy': [
      "default-src 'self'",
      `script-src 'self'${stats}`,
      "style-src 'self'",
      "img-src 'self' data: blob:",
      `connect-src 'self' ${wsSources}${stats}`,
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  };
}

function isHealthToken(header, token) {
  if (!token || typeof header !== 'string') return false;
  const digest = (text) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(header), digest(`Bearer ${token}`));
}

export function createHttpHandler({ config, log, getStats }) {
  const startedAt = Date.now();
  // HTML also changes with the Umami config (same build, other .env): part of
  // its cache key and ETag.
  const htmlVariant = config.umami ? `-${createHash('sha1').update(`${config.umami.script} ${config.umami.websiteId}`).digest('hex').slice(0, 8)}` : '';

  async function serveFile(req, res, url) {
    const full = resolvePath(url.pathname);
    if (!full) return notFound(res);

    let info;
    try {
      info = await stat(full);
    } catch {
      return notFound(res);
    }
    if (!info.isFile()) return notFound(res);

    const ext = extname(full).toLowerCase();
    const isHtml = ext === '.html';
    const variant = isHtml ? htmlVariant : '';
    const key = full + variant;
    let entry = cache.get(key);
    if (!entry || entry.mtimeMs !== info.mtimeMs || entry.size !== info.size) {
      let body = await readFile(full);
      // Inject the build id so the page links its assets under /v/<build>/.
      // Same for the statistics script tag (empty without Umami config); a
      // function, because a string would expand `$&` and friends.
      if (isHtml) body = Buffer.from(body.toString('utf8').replaceAll('__BUILD__', config.buildId).replace('<!--umami-->', () => umamiTag(config)));
      entry = { mtimeMs: info.mtimeMs, size: info.size, body, etag: `W/"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}-${config.buildId}${variant}"` };
      if (info.size <= MAX_CACHED_FILE) cache.set(key, entry);
    }

    // HTML and anything outside the current build: always revalidate (cheap
    // 304s). Files under /v/<current build>/ never change: cache for a year.
    const v = VERSIONED.exec(url.pathname);
    const current = config.immutableAssets && ((v && v[1] === config.buildId) || url.searchParams.get('v') === config.buildId);
    res.setHeader('Content-Type', MIME[ext]);
    res.setHeader('Cache-Control', !isHtml && current ? 'public, max-age=31536000, immutable' : 'no-cache');
    res.setHeader('ETag', entry.etag);
    if (isHtml) for (const [k, v] of Object.entries(securityHeaders(req, config, { stats: basename(full) === 'index.html' }))) res.setHeader(k, v);

    const compressible = COMPRESSIBLE.has(ext) && entry.body.length >= GZIP_MIN;
    if (compressible) res.setHeader('Vary', 'Accept-Encoding');
    if (req.headers['if-none-match'] === entry.etag) {
      res.statusCode = 304;
      return res.end();
    }
    let body = entry.body;
    if (compressible && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
      // Compressed once per file version (async: the game loop keeps ticking).
      entry.gz ??= await gzipAsync(entry.body, { level: 9 });
      body = entry.gz;
      res.setHeader('Content-Encoding', 'gzip');
    }
    res.setHeader('Content-Length', body.length);
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  function notFound(res) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.end('Niet gevonden');
  }

  // Everyone: is it up, and which build. The numbers (rooms, players, tick
  // time) only with `Authorization: Bearer <HEALTH_TOKEN>`.
  function health(req, res) {
    const body = { status: 'ok', build: config.buildId };
    if (isHealthToken(req.headers.authorization, config.healthToken)) {
      Object.assign(body, {
        version: APP_VERSION,
        protocol: PROTOCOL_VERSION,
        uptimeS: Math.round((Date.now() - startedAt) / 1000),
        ...getStats(),
      });
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(req.method === 'HEAD' ? undefined : JSON.stringify(body));
  }

  return async function handle(req, res) {
    try {
      res.setHeader('X-Robots-Tag', ROBOTS_TAG);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.statusCode = 405;
        res.setHeader('Allow', 'GET, HEAD');
        return res.end();
      }
      const url = parseUrl(req.url, 'http://localhost');
      if (!url) {
        res.statusCode = 400;
        return res.end();
      }
      if (url.pathname === '/healthz') return health(req, res);
      if (url.pathname === WS_PATH) {
        res.statusCode = 426;
        return res.end('Upgrade Required');
      }
      // Phone controller page. The pairing token is in the fragment (#…):
      // the browser never sends it, so it is in no access log.
      if (url.pathname === '/pad') url.pathname = '/pad.html';
      await serveFile(req, res, url);
    } catch (err) {
      log.error('http error', { url: clip(req.url), err: clip(err.message, 300) });
      if (!res.headersSent) res.statusCode = 500;
      res.end();
    }
  };
}
