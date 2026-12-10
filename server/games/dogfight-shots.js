// Luchtgevecht: machine-gun bullets with lag compensation, and homing rockets.
//
// Bullets live in preallocated typed arrays (no allocations per shot). Each
// bullet keeps the shooter's view lag from the moment it was fired (fixed for
// its whole flight): it is tested against the targets as the shooter saw them
// (now - lag, from server/lagcomp.js), so you hit what you aimed at even with
// 100+ ms of ping. The history's z holds 1 while a plane was untouchable
// (rolling or spawn shield), so that is rewound too. New shots are kept in a small
// list until the next snapshot carries them to the clients.
import { DOG_RULES as R, bulletRange, muzzleOf, segDist2 } from '../../shared/games/dogfight.js';
import { DIR_X, DIR_Y, isRolling } from '../../shared/physics/dogfight.js';

const CAPACITY = 160;
const PENDING = 64;
const MAX_ROCKETS = 12;
const SLOTS = 8;

export class ShotPool {
  constructor() {
    this.count = 0;
    this.owner = new Uint8Array(CAPACITY); // slot of the shooter
    this.x = new Float32Array(CAPACITY);
    this.y = new Float32Array(CAPACITY);
    this.h = new Uint16Array(CAPACITY);
    this.range = new Float32Array(CAPACITY);
    this.age = new Float32Array(CAPACITY);
    this.lag = new Float32Array(CAPACITY); // ms
    // Shots not sent yet: slot, x, y, h, tick.
    this.pending = 0;
    this.pSlot = new Uint8Array(PENDING);
    this.pX = new Float32Array(PENDING);
    this.pY = new Float32Array(PENDING);
    this.pH = new Uint16Array(PENDING);
    this.pTick = new Uint32Array(PENDING);
    // Rewound targets for one (shooter, lag) pair, per target slot. Bullets of
    // one burst share their lag, so this is refilled only when it changes.
    this.seenX = new Float32Array(SLOTS);
    this.seenY = new Float32Array(SLOTS);
    this.seenSafe = new Uint8Array(SLOTS);
    this.seenOk = new Uint8Array(SLOTS);
    this.tmp = { x: 0, y: 0, h: 0, z: 0 };
    this.p0 = { x: 0, y: 0 };
    this.p1 = { x: 0, y: 0 };
  }

  clear() {
    this.count = 0;
    this.pending = 0;
  }

  fire(e, tick, obstacles) {
    if (this.count >= CAPACITY) return;
    const m = muzzleOf(e.s, this.tmp);
    const i = this.count++;
    this.owner[i] = e.player.slot;
    this.x[i] = m.x;
    this.y[i] = m.y;
    this.h[i] = m.h;
    this.range[i] = bulletRange(m.x, m.y, m.h, obstacles);
    this.age[i] = 0;
    this.lag[i] = e.lag;
    if (this.pending < PENDING) {
      const p = this.pending++;
      this.pSlot[p] = e.player.slot;
      this.pX[p] = m.x;
      this.pY[p] = m.y;
      this.pH[p] = m.h;
      this.pTick[p] = tick;
    }
  }

  // Advance every bullet one tick and judge hits. onHit(target, shooterSlot).
  // A target counts as untouchable when it was rolling or shielded at the
  // rewound time (or, without history, now: isSafe(target)).
  step(dt, now, ents, history, onHit, isSafe) {
    if (!this.count) return;
    const r2 = R.HIT_RADIUS * R.HIT_RADIUS;
    let cacheOwner = -1;
    let cacheLag = -1;
    for (let i = this.count - 1; i >= 0; i--) {
      const a0 = this.age[i];
      const a1 = a0 + dt;
      this.age[i] = a1;
      const d0 = a0 * R.BULLET_SPEED;
      let d1 = a1 * R.BULLET_SPEED;
      const gone = d1 >= this.range[i] || a1 > R.BULLET_LIFE_S;
      if (d1 > this.range[i]) d1 = this.range[i];
      const h = this.h[i];
      const x0 = this.x[i] + DIR_X[h] * d0;
      const y0 = this.y[i] + DIR_Y[h] * d0;
      const x1 = this.x[i] + DIR_X[h] * d1;
      const y1 = this.y[i] + DIR_Y[h] * d1;
      const s = this.owner[i];
      if (s !== cacheOwner || this.lag[i] !== cacheLag) {
        cacheOwner = s;
        cacheLag = this.lag[i];
        this._rewind(s, history.clampTime(now - cacheLag, now), ents, history);
      }
      let hit = null;
      for (const t of ents) {
        if (!t.alive || t.player.slot === s) continue;
        const k = t.player.slot;
        // A brand-new target has no rewound position: use now.
        const ok = this.seenOk[k];
        if (ok ? this.seenSafe[k] : isSafe(t)) continue;
        const px = ok ? this.seenX[k] : t.s.x;
        const py = ok ? this.seenY[k] : t.s.y;
        if (segDist2(x0, y0, x1, y1, px, py) <= r2) { hit = t; break; }
      }
      if (hit) onHit(hit, s, x1, y1);
      if (hit || gone) this._remove(i);
    }
  }

  // Fill seen* with every target as shooter slot `s` saw it at `time`.
  _rewind(s, time, ents, history) {
    this.seenOk.fill(0);
    for (const t of ents) {
      if (t.player.slot === s || !t.alive) continue;
      const k = t.player.slot;
      if (history.positionAt(k + 1, time, this.tmp)) {
        this.seenX[k] = this.tmp.x;
        this.seenY[k] = this.tmp.y;
        this.seenSafe[k] = this.tmp.z >= 0.5 ? 1 : 0;
        this.seenOk[k] = 1;
      }
    }
  }

  _remove(i) {
    const j = --this.count;
    if (i === j) return;
    this.owner[i] = this.owner[j];
    this.x[i] = this.x[j];
    this.y[i] = this.y[j];
    this.h[i] = this.h[j];
    this.range[i] = this.range[j];
    this.age[i] = this.age[j];
    this.lag[i] = this.lag[j];
  }

  // Snapshot: u8 n × [u8 slot | ticksBack << 3, u16 x*32, u16 y*32, u16 h].
  // Clears the pending list.
  write(w, tick) {
    const n = Math.min(this.pending, 255);
    w.u8(n);
    for (let p = 0; p < n; p++) {
      const back = Math.min(31, tick - this.pTick[p]);
      w.u8(this.pSlot[p] | (back << 3));
      w.u16(Math.round(this.pX[p] * 32)).u16(Math.round(this.pY[p] * 32)).u16(this.pH[p]);
    }
    this.pending = 0;
  }
}

// ---------------------------------------------------------------------------
// Rockets: few and slow, simulated on the server only and sent in the snapshot.
// ---------------------------------------------------------------------------
export class RocketPool {
  constructor() {
    this.list = Array.from({ length: MAX_ROCKETS }, () => ({ on: false, owner: null, target: null, x: 0, y: 0, hx: 1, hy: 0, age: 0 }));
    this.count = 0;
  }

  clear() {
    for (const r of this.list) r.on = false;
    this.count = 0;
  }

  launch(owner, target) {
    const r = this.list.find((q) => !q.on);
    if (!r) return false;
    const s = owner.s;
    r.on = true;
    r.owner = owner;
    r.target = target;
    r.hx = DIR_X[s.h];
    r.hy = DIR_Y[s.h];
    r.x = s.x + r.hx * 8;
    r.y = s.y + r.hy * 8;
    r.age = 0;
    this.count++;
    return true;
  }

  // Forget a player that left.
  drop(ent) {
    for (const r of this.list) {
      if (!r.on) continue;
      if (r.target === ent) r.target = null;
      if (r.owner === ent) { r.on = false; this.count--; }
    }
  }

  // onBoom(rocket, hitEnt|null): the rocket explodes (it is switched off after).
  step(dt, obstacles, onBoom) {
    if (!this.count) return;
    const turn = R.ROCKET_TURN * dt;
    for (const r of this.list) {
      if (!r.on) continue;
      r.age += dt;
      const t = r.target;
      // A roll or a respawn shakes the rocket off.
      if (t && (!t.alive || t.shield > 0 || isRolling(t.s))) r.target = null;
      if (r.target) {
        const dx = r.target.s.x - r.x;
        const dy = r.target.s.y - r.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const cross = r.hx * dy - r.hy * dx;
        const dot = (r.hx * dx + r.hy * dy) / d;
        if (dot < 0.9995) {
          const a = cross >= 0 ? turn : -turn;
          const c = Math.cos(a);
          const s = Math.sin(a);
          const nx = r.hx * c - r.hy * s;
          r.hy = r.hx * s + r.hy * c;
          r.hx = nx;
        }
      }
      r.x += r.hx * R.ROCKET_SPEED * dt;
      r.y += r.hy * R.ROCKET_SPEED * dt;
      let hit = null;
      if (r.target) {
        const dx = r.target.s.x - r.x;
        const dy = r.target.s.y - r.y;
        if (dx * dx + dy * dy < R.ROCKET_RADIUS * R.ROCKET_RADIUS) hit = r.target;
      }
      let boom = hit !== null || r.age > R.ROCKET_LIFE_S;
      for (let i = 0; i < obstacles.length && !boom; i += 3) {
        const ox = r.x - obstacles[i];
        const oy = r.y - obstacles[i + 1];
        if (ox * ox + oy * oy < obstacles[i + 2] * obstacles[i + 2]) boom = true;
      }
      if (boom) {
        r.on = false;
        this.count--;
        onBoom(r, hit);
      }
    }
  }

  // Snapshot: u8 n × [u8 owner slot | (target slot + 1) << 3, u16 x*32, u16 y*32, u8 heading/16].
  write(w) {
    w.u8(this.count);
    for (const r of this.list) {
      if (!r.on) continue;
      const target = r.target ? r.target.player.slot + 1 : 0;
      w.u8(r.owner.player.slot | (target << 3));
      w.u16(Math.round(clampPos(r.x) * 32)).u16(Math.round(clampPos(r.y) * 32));
      const a = Math.atan2(r.hy, r.hx);
      w.u8(Math.round(((a < 0 ? a + Math.PI * 2 : a) / (Math.PI * 2)) * 256) & 255);
    }
  }
}

const clampPos = (v) => (v < 0 ? 0 : v > 2047 ? 2047 : v);
