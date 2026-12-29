// Client addresses: finding the real one behind the proxy, and the keys we
// use for limits and logs.
import { createHmac, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';

const V4_MAPPED = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i;

// The eight groups of a valid IPv6 address, as numbers.
function groups(ip) {
  const [head, tail] = ip.split('::');
  const parse = (part) => (part ? part.split(':') : []).flatMap((g) => {
    if (!g.includes('.')) return [Number.parseInt(g, 16)];
    const [a, b, c, d] = g.split('.').map(Number); // embedded IPv4 at the end
    return [a * 256 + b, c * 256 + d];
  });
  const left = parse(head);
  if (tail === undefined) return left;
  const right = parse(tail);
  return [...left, ...Array(8 - left.length - right.length).fill(0), ...right];
}

// One key per subscriber: an IPv4 address, or the /64 network of an IPv6
// address (one home or phone normally has a whole /64).
export function ipKey(ip) {
  const addr = String(ip ?? '').trim().replace(/%.*$/, ''); // no zone id
  const kind = isIP(addr);
  if (kind === 4) return addr;
  if (kind !== 6) return 'unknown';
  const g = groups(addr);
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) {
    return [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join('.'); // IPv4 written as IPv6
  }
  return `${g.slice(0, 4).map((x) => x.toString(16)).join(':')}::/64`;
}

// The /48 network around an IPv6 key from ipKey(); null for anything else.
export function widerKey(key) {
  return key.endsWith('::/64') ? `${key.split(':').slice(0, 3).join(':')}::/48` : null;
}

// Client IP, taking Cloudflare / nginx headers into account only when the
// request comes from a trusted proxy (by default: nginx on this machine).
export function clientIp(req, trustProxy) {
  const remote = (req.socket.remoteAddress ?? '').replace(V4_MAPPED, '$1');
  const fromLoopback = remote === '127.0.0.1' || remote === '::1';
  if (trustProxy === 'always' || (trustProxy === 'loopback' && fromLoopback)) {
    const header = (name) => {
      const value = req.headers[name];
      if (typeof value !== 'string') return null;
      const last = value.split(',').pop().trim();
      return isIP(last) ? last : null;
    };
    const cf = header('cf-connecting-ip');
    if (cf) return cf;
    const real = header('x-real-ip');
    if (real && real !== remote) return real;
    const forwarded = header('x-forwarded-for');
    if (forwarded) return forwarded;
  }
  return remote || 'unknown';
}

// Addresses never go into the logs. A short hash is enough to see that lines
// belong together; the key lives in memory only and changes every day, so a
// hash cannot be traced back or followed for longer than that.
export function createIpHasher() {
  let key = null;
  let day = -1;
  return (ip, now = Date.now()) => {
    const today = Math.floor(now / 86_400_000);
    if (today !== day) {
      day = today;
      key = randomBytes(32);
    }
    return createHmac('sha256', key).update(String(ip)).digest('hex').slice(0, 10);
  };
}

export const logIp = createIpHasher();

// What the logs say about the page a refused connection came from: only the
// host name, never an address.
export function logOrigin(origin) {
  if (typeof origin !== 'string') return 'none';
  let url;
  try {
    url = new URL(origin);
  } catch {
    return 'invalid';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'other';
  return isIP(url.hostname.replace(/^\[|\]$/g, '')) ? 'ip' : url.hostname;
}
