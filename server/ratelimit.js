// Rate limiting: token buckets per connection and bookkeeping per IP address.
import { widerKey } from './ip.js';

// Classic token bucket: `rate` tokens per second, at most `burst` stored.
export class TokenBucket {
  constructor(rate, burst, now = Date.now()) {
    this.rate = rate;
    this.burst = burst;
    this.tokens = burst;
    this.last = now;
  }

  take(n = 1, now = Date.now()) {
    const elapsed = (now - this.last) / 1000;
    this.last = now;
    this.tokens = Math.min(this.burst, this.tokens + elapsed * this.rate);
    if (this.tokens < n) return false;
    this.tokens -= n;
    return true;
  }

  isFull(now = Date.now()) {
    return this.tokens + ((now - this.last) / 1000) * this.rate >= this.burst;
  }
}

// Per-connection limits (messages per second).
export const CONN_LIMITS = {
  messages: { rate: 60, burst: 100 }, // everything incl. realtime input at 30 Hz
  lobby: { rate: 8, burst: 16 }, // lobby actions (ready, settings, bots, ...)
  react: { rate: 1.5, burst: 4 }, // emoji reactions
  maxStrikes: 40, // invalid / over-limit messages before we hang up
  strikeDecayPerSec: 0.5, // strikes slowly cool down
};

export function createConnLimiter(now = Date.now()) {
  return {
    messages: new TokenBucket(CONN_LIMITS.messages.rate, CONN_LIMITS.messages.burst, now),
    lobby: new TokenBucket(CONN_LIMITS.lobby.rate, CONN_LIMITS.lobby.burst, now),
    react: new TokenBucket(CONN_LIMITS.react.rate, CONN_LIMITS.react.burst, now),
    strikes: 0,
    lastStrikeAt: 0,
  };
}

// Wrong room codes per address. Typing errors are fine; after a series of them
// every next one costs a longer wait. Reconnecting with a session token is
// never blocked (see RoomManager.join). After a restart every open page asks for
// its old room once, so a whole group behind one address has to fit.
export const JOIN_LIMITS = {
  spare: 10, // wrong codes in a row without a wait, on top of one per allowed connection
  perMinute: 2,
  wider: 5, // the /48 around an IPv6 address together gets this many times as much
  firstWaitMs: 10_000, // doubles every time …
  maxWaitMs: 15 * 60_000, // … up to this
  forgetMs: 60 * 60_000, // start again with a short wait after this long
};

// Per-IP limits: concurrent connections, connection attempts, rooms created,
// wrong room codes. The key is ipKey() (ip.js), not always a full address.
export class IpLimiter {
  constructor({ maxConnPerIp = 24, maxRoomsPerIp = 8, connectPerMinute = 60, roomsPerMinute = 12 } = {}) {
    this.maxConnPerIp = maxConnPerIp;
    this.maxRoomsPerIp = maxRoomsPerIp;
    this.connectPerMinute = connectPerMinute;
    this.roomsPerMinute = roomsPerMinute;
    this.missBurst = maxConnPerIp + JOIN_LIMITS.spare;
    this.ips = new Map();
  }

  _get(ip, now, missScale = 1) {
    let e = this.ips.get(ip);
    if (!e) {
      e = {
        conns: 0,
        rooms: 0,
        connectBucket: new TokenBucket(this.connectPerMinute / 60, this.connectPerMinute / 2, now),
        missBucket: new TokenBucket((JOIN_LIMITS.perMinute * missScale) / 60, this.missBurst * missScale, now),
        missWaits: 0, // waits so far
        joinBlockedUntil: 0,
        roomBucket: new TokenBucket(this.roomsPerMinute / 60, Math.ceil(this.roomsPerMinute / 3), now),
        lastSeen: now,
      };
      this.ips.set(ip, e);
    }
    e.lastSeen = now;
    return e;
  }

  // Returns null when allowed, otherwise a reason string.
  checkConnect(ip, now = Date.now()) {
    const e = this._get(ip, now);
    if (e.conns >= this.maxConnPerIp) return 'too many connections';
    if (!e.connectBucket.take(1, now)) return 'too many connection attempts';
    return null;
  }

  addConnection(ip) { this._get(ip, Date.now()).conns++; }
  removeConnection(ip) {
    const e = this.ips.get(ip);
    if (e) e.conns = Math.max(0, e.conns - 1);
  }

  checkCreateRoom(ip, now = Date.now()) {
    const e = this._get(ip, now);
    if (e.rooms >= this.maxRoomsPerIp) return 'too many rooms';
    if (!e.roomBucket.take(1, now)) return 'creating rooms too fast';
    return null;
  }

  joinBlocked(ip, now = Date.now()) {
    const until = (key) => this.ips.get(key)?.joinBlockedUntil ?? 0;
    return until(ip) > now || until(widerKey(ip)) > now;
  }

  joinMissed(ip, now = Date.now()) {
    this._countMiss(this._get(ip, now), now);
    const wider = widerKey(ip);
    if (wider) this._countMiss(this._get(wider, now, JOIN_LIMITS.wider), now);
  }

  _countMiss(e, now) {
    if (now - e.joinBlockedUntil > JOIN_LIMITS.forgetMs) e.missWaits = 0;
    if (e.missBucket.take(1, now)) return;
    e.joinBlockedUntil = now + Math.min(JOIN_LIMITS.maxWaitMs, JOIN_LIMITS.firstWaitMs * 2 ** e.missWaits);
    e.missWaits++;
  }

  addRoom(ip) { this._get(ip, Date.now()).rooms++; }
  removeRoom(ip) {
    const e = this.ips.get(ip);
    if (e) e.rooms = Math.max(0, e.rooms - 1);
  }

  // Forget IPs without connections or rooms that have been quiet for a while.
  sweep(now = Date.now(), idleMs = 10 * 60_000) {
    for (const [ip, e] of this.ips) {
      const waiting = !e.missBucket.isFull(now) || (e.missWaits > 0 && now - e.joinBlockedUntil <= JOIN_LIMITS.forgetMs);
      if (e.conns === 0 && e.rooms === 0 && !waiting && now - e.lastSeen > idleMs) this.ips.delete(ip);
    }
  }
}
