// Phone as controller: the one-time pairing tokens and the resume tokens of
// paired phones. One registry per server, next to the RoomManager.
//
// Maps are keyed on sha256(token): a lookup leaks nothing through timing and a
// heap dump holds no usable token. Tokens are never logged.
import { randomBytes, createHash } from 'node:crypto';
import { PAD_TOKEN_TTL_MS } from '../shared/constants.js';

const hash = (token) => createHash('sha256').update(token).digest('base64url');

export const newPadToken = () => randomBytes(16).toString('base64url'); // 22 chars, 128 bit
export const newResumeToken = () => randomBytes(18).toString('base64url'); // 24 chars, like a seat token

export class PadRegistry {
  constructor({ maxTokens, ttlMs = PAD_TOKEN_TTL_MS }) {
    this.maxTokens = maxTokens;
    this.ttlMs = ttlMs;
    this.tokens = new Map(); // hash → { code, playerId, expiresAt }
    this.byPlayer = new Map(); // `${code}/${playerId}` → hash of the one open token
    this.resumes = new Map(); // hash → { code, playerId }
  }

  get size() {
    return this.tokens.size;
  }

  // A fresh token for this player; the previous one stops working.
  // Returns null when the server holds too many open tokens.
  issue(code, playerId, now = Date.now()) {
    this.revokePlayer(code, playerId);
    if (this.tokens.size >= this.maxTokens) this.sweep(now);
    if (this.tokens.size >= this.maxTokens) return null;
    const token = newPadToken();
    const h = hash(token);
    this.tokens.set(h, { code, playerId, expiresAt: now + this.ttlMs });
    this.byPlayer.set(`${code}/${playerId}`, h);
    return token;
  }

  // One use only: the token leaves the map before anything is checked, so a
  // failed attempt burns it too. Returns { code, playerId } or null.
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

  // Resume tokens: valid as long as the pairing exists (the room drops them).
  addResume(code, playerId) {
    const token = newResumeToken();
    const h = hash(token);
    this.resumes.set(h, { code, playerId });
    return { token, hash: h };
  }

  findResume(token) {
    return this.resumes.get(hash(token)) ?? null;
  }

  dropResume(h) {
    if (h) this.resumes.delete(h);
  }

  isResume(token, h) {
    return hash(token) === h;
  }

  sweep(now = Date.now()) {
    for (const [h, e] of this.tokens) {
      if (e.expiresAt <= now) {
        this.tokens.delete(h);
        const key = `${e.code}/${e.playerId}`;
        if (this.byPlayer.get(key) === h) this.byPlayer.delete(key);
      }
    }
  }
}
