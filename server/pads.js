// Phone as controller: the one-time pairing tokens and the resume tokens of
// paired phones. One registry per server, next to the RoomManager.
//
// Maps are keyed on sha256(token): a lookup leaks nothing through timing and a
// heap dump holds no usable token. Tokens are never logged.
import { randomBytes, createHash } from 'node:crypto';
import { PAD_TOKEN_TTL_MS, PAD_TOKEN_OVERLAP_MS } from '../shared/constants.js';

const hash = (token) => createHash('sha256').update(token).digest('base64url');

export const newPadToken = () => randomBytes(16).toString('base64url'); // 22 chars, 128 bit
export const newResumeToken = () => randomBytes(18).toString('base64url'); // 24 chars, like a seat token

export class PadRegistry {
  constructor({ maxTokens, ttlMs = PAD_TOKEN_TTL_MS, overlapMs = PAD_TOKEN_OVERLAP_MS }) {
    this.maxTokens = maxTokens;
    this.ttlMs = ttlMs;
    this.overlapMs = overlapMs;
    this.tokens = new Map(); // hash → { code, playerId, expiresAt }
    this.byPlayer = new Map(); // `${code}/${playerId}` → hashes of the open tokens, newest last (max 2)
    this.resumes = new Map(); // hash → { code, playerId }
  }

  get size() {
    return this.tokens.size;
  }

  // A fresh token for this player. The previous one keeps working for
  // overlapMs (someone who scanned just before the refresh), older ones stop.
  // Returns null when the server holds too many open tokens.
  issue(code, playerId, now = Date.now()) {
    const key = `${code}/${playerId}`;
    const open = [...(this.byPlayer.get(key) ?? [])];
    const prev = open.pop();
    for (const h of open) this.tokens.delete(h);
    const kept = prev && this.tokens.get(prev);
    if (kept) kept.expiresAt = Math.min(kept.expiresAt, now + this.overlapMs);
    if (this.tokens.size >= this.maxTokens) this.sweep(now);
    if (this.tokens.size >= this.maxTokens) {
      this._setOpen(key, kept && this.tokens.has(prev) ? [prev] : []);
      return null;
    }
    const token = newPadToken();
    const h = hash(token);
    this.tokens.set(h, { code, playerId, expiresAt: now + this.ttlMs });
    this._setOpen(key, kept && this.tokens.has(prev) ? [prev, h] : [h]);
    return token;
  }

  _setOpen(key, hashes) {
    if (hashes.length) this.byPlayer.set(key, hashes);
    else this.byPlayer.delete(key);
  }

  _forget(key, h) {
    const open = this.byPlayer.get(key);
    if (open) this._setOpen(key, open.filter((x) => x !== h));
  }

  // One use only: the token leaves the map before anything is checked, so a
  // failed attempt burns it too. Returns { code, playerId } or null.
  take(token, now = Date.now()) {
    const h = hash(token);
    const entry = this.tokens.get(h);
    if (!entry) return null;
    this.tokens.delete(h);
    this._forget(`${entry.code}/${entry.playerId}`, h);
    return entry.expiresAt > now ? { code: entry.code, playerId: entry.playerId } : null;
  }

  revokePlayer(code, playerId) {
    const key = `${code}/${playerId}`;
    for (const h of this.byPlayer.get(key) ?? []) this.tokens.delete(h);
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
        this._forget(`${e.code}/${e.playerId}`, h);
      }
    }
  }
}
