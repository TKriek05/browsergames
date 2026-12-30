// Splitscreen: one-time tokens with which a device adds another player on the
// same screen (docs/plan-splitscreen.md). The main player asks for a token on
// its own connection; the page opens a second connection and joins with it.
//
// Same set-up as PadRegistry: keyed on sha256(token), one use, a short life,
// at most one open token per main player and a global cap. Never logged.
import { randomBytes, createHash } from 'node:crypto';
import { LOCAL_TOKEN_TTL_MS } from '../shared/constants.js';

const hash = (token) => createHash('sha256').update(token).digest('base64url');

export const newLocalToken = () => randomBytes(16).toString('base64url'); // 22 chars, 128 bit

export class LocalTokens {
  constructor({ maxTokens, ttlMs = LOCAL_TOKEN_TTL_MS }) {
    this.maxTokens = maxTokens;
    this.ttlMs = ttlMs;
    this.tokens = new Map(); // hash → { code, playerId, expiresAt }
    this.byPlayer = new Map(); // `${code}/${playerId}` → hash of the open token
  }

  get size() {
    return this.tokens.size;
  }

  // A fresh token for this main player; an older open one stops.
  // Returns null when the server holds too many open tokens.
  issue(code, playerId, now = Date.now()) {
    this.revokePlayer(code, playerId);
    if (this.tokens.size >= this.maxTokens) this.sweep(now);
    if (this.tokens.size >= this.maxTokens) return null;
    const token = newLocalToken();
    const h = hash(token);
    this.tokens.set(h, { code, playerId, expiresAt: now + this.ttlMs });
    this.byPlayer.set(`${code}/${playerId}`, h);
    return token;
  }

  // One use only: the token leaves the map before anything is checked.
  // Returns { code, playerId } or null.
  take(token, now = Date.now()) {
    const h = hash(token);
    const entry = this.tokens.get(h);
    if (!entry) return null;
    this.tokens.delete(h);
    const key = `${entry.code}/${entry.playerId}`;
    if (this.byPlayer.get(key) === h) this.byPlayer.delete(key);
    return entry.expiresAt > now ? { code: entry.code, playerId: entry.playerId } : null;
  }

  revokePlayer(code, playerId) {
    const key = `${code}/${playerId}`;
    const h = this.byPlayer.get(key);
    if (h) this.tokens.delete(h);
    this.byPlayer.delete(key);
  }

  revokeCode(code) {
    for (const [h, e] of this.tokens) {
      if (e.code !== code) continue;
      this.tokens.delete(h);
      this.byPlayer.delete(`${e.code}/${e.playerId}`);
    }
  }

  sweep(now = Date.now()) {
    for (const [h, e] of this.tokens) {
      if (e.expiresAt > now) continue;
      this.tokens.delete(h);
      const key = `${e.code}/${e.playerId}`;
      if (this.byPlayer.get(key) === h) this.byPlayer.delete(key);
    }
  }
}
