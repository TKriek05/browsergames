// Runtime configuration from environment variables (optionally a .env file).
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { APP_VERSION } from '../shared/constants.js';

export const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

// Node >= 20.12 can read .env files itself; no dotenv dependency needed.
const envFile = join(ROOT_DIR, '.env');
if (existsSync(envFile) && typeof process.loadEnvFile === 'function') process.loadEnvFile(envFile);

const env = process.env;

function int(value, fallback) {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function list(value) {
  return (value ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

// A hash of every file the browser can load (public/ and shared/): it
// changes exactly when the site changes, also after a plain `git pull`.
function contentHash() {
  const hash = createHash('sha1');
  const walk = (dir, rel) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name.startsWith('.')) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path, `${rel}/${entry.name}`);
      else if (entry.isFile()) hash.update(`${rel}/${entry.name}\0`).update(readFileSync(path));
    }
  };
  walk(join(ROOT_DIR, 'public'), 'public');
  walk(join(ROOT_DIR, 'shared'), 'shared');
  return hash.digest('hex').slice(0, 10);
}

// Build id for cache busting: every asset is served under /v/<build>/.
// The deploy script's .build-id (if any) is kept in front, so /healthz
// still shows which deploy is live.
function buildId() {
  if (env.BUILD_ID) return env.BUILD_ID;
  const file = join(ROOT_DIR, '.build-id');
  let prefix = APP_VERSION;
  if (existsSync(file)) {
    const id = readFileSync(file, 'utf8').trim();
    if (/^[\w.-]{1,40}$/.test(id)) prefix = id;
  }
  return `${prefix}-${contentHash()}`;
}

// URL.parse() needs Node 22.1; this works on every Node 22. null = invalid.
export function parseUrl(url, base) {
  try {
    return new URL(url, base);
  } catch {
    return null;
  }
}

// Cookieless Umami statistics: only when both UMAMI_URL and UMAMI_WEBSITE_ID
// are set and valid, otherwise null (no script, no CSP change). The URL may
// carry a path prefix; the script is <url>/script.js. Only https (browsers
// block an http script on an https page), except on this machine itself.
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

export function umamiConfig(rawUrl, rawId) {
  const url = (rawUrl ?? '').trim();
  const websiteId = (rawId ?? '').trim();
  if (!url || !websiteId) return null;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(websiteId)) return null;
  const parsed = parseUrl(url);
  if (!parsed || parsed.username || parsed.password) return null;
  const secure = parsed.protocol === 'https:' || (parsed.protocol === 'http:' && LOCAL_HOSTS.includes(parsed.hostname));
  if (!secure) return null;
  const base = parsed.origin + parsed.pathname.replace(/\/+$/, '');
  return { origin: parsed.origin, script: `${base}/script.js`, websiteId: websiteId.toLowerCase() };
}

// Why statistics are off although something was filled in, for one log line at
// startup; null = nothing to report. Names the variables, never their values.
export function umamiWarning(rawUrl, rawId) {
  const url = (rawUrl ?? '').trim();
  const websiteId = (rawId ?? '').trim();
  if (!url && !websiteId) return null;
  if (!websiteId) return 'Statistieken uit: UMAMI_URL is ingevuld, maar UMAMI_WEBSITE_ID niet';
  if (!url) return 'Statistieken uit: UMAMI_WEBSITE_ID is ingevuld, maar UMAMI_URL niet';
  if (!umamiConfig(url, websiteId)) return 'Statistieken uit: UMAMI_URL (https://…) of UMAMI_WEBSITE_ID (UUID) is ongeldig';
  return null;
}

export function loadConfig(overrides = {}) {
  return {
    port: int(env.PORT, 3000),
    // In production only nginx on the same machine may connect. Elsewhere all
    // interfaces, so a phone on the same wifi can join.
    host: env.HOST || (env.NODE_ENV === 'production' ? '127.0.0.1' : '0.0.0.0'),
    healthToken: env.HEALTH_TOKEN || '', // empty = /healthz never shows the numbers
    // Exact origins, e.g. "https://games.kriekies.online". Empty = same host only.
    allowedOrigins: list(env.ALLOWED_ORIGINS),
    maxRooms: int(env.MAX_ROOMS, 500),
    maxConnections: int(env.MAX_CONNECTIONS, 3000),
    maxConnPerIp: int(env.MAX_CONN_PER_IP, 24),
    maxRoomsPerIp: int(env.MAX_ROOMS_PER_IP, 8),
    connectsPerMinute: int(env.CONNECTS_PER_MINUTE, 60),
    roomsPerMinute: int(env.ROOMS_PER_MINUTE, 12),
    // Worker threads for strong board game bots. One on a (shared) server;
    // waiting searches take turns, see ai/pool.js.
    aiWorkers: Math.min(8, Math.max(1, int(env.AI_WORKERS, env.NODE_ENV === 'production' ? 1 : 2))),
    // 'loopback' = trust CF-Connecting-IP / X-Forwarded-For only when the
    // request comes from 127.0.0.1 (nginx on the same machine).
    trustProxy: ['always', 'never', 'loopback'].includes(env.TRUST_PROXY) ? env.TRUST_PROXY : 'loopback',
    logLevel: env.LOG_LEVEL || 'info',
    // { origin, script, websiteId } or null = no statistics at all.
    umami: umamiConfig(env.UMAMI_URL, env.UMAMI_WEBSITE_ID),
    umamiWarning: umamiWarning(env.UMAMI_URL, env.UMAMI_WEBSITE_ID),
    buildId: buildId(),
    // Long-lived caching of /v/<build>/ assets. Off in development: there the
    // build id is computed once at start, while public/ files keep changing.
    immutableAssets: env.NODE_ENV === 'production',
    // Timing overrides are only used by tests.
    timing: {},
    ...overrides,
  };
}
