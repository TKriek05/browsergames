// Luchtgevecht: machine-gun bullets with lag compensation, and homing rockets.
//
// Bullets live in preallocated typed arrays (no allocations per shot). Each
// bullet keeps the shooter's view lag from the moment it was fired (fixed for
// its whole flight): it is tested against the targets as the shooter saw them
// (now - lag, from server/lagcomp.js), so you hit what you aimed at even with
// 100+ ms of ping. The history's w holds 1 while a plane was untouchable
// (rolling or spawn shield), so that is rewound too. New shots are kept in a small
// list until the next snapshot carries them to the clients.
import { DOG_RULES as R, bulletRange, muzzleOf, segDist2, writeShot, writeRocket } from '../../shared/games/dogfight.js';
import { DIR_X, DIR_Y, pitchCos, pitchSin, isRolling, CONE_STRIDE, WORLD, Z_MAX } from '../../shared/physics/dogfight.js';
import { SIM_TICK_RATE } from '../../shared/constants.js';

const CAPACITY = 160;
const PENDING = 31; // 5 bits on the wire; six planes fire far less between two snapshots
const MAX_ROCKETS = 7; // 3 bits on the wire; the cooldown is longer than a rocket's life, so one per plane
const ROCKET_TOP = Z_MAX + 40;
const SLOTS = 8;

export class ShotPool {
  constructor() {
    this.count = 0;
    this.owner = new Uint8Array(CAPACITY); // slot of the shooter
    this.x = new Float32Array(CAPACITY);
    this.y = new Float32Array(CAPACITY);
    this.z = new Float32Array(CAPACITY);
    this.h = new Uint16Array(CAPACITY);
    this.p = new Int8Array(CAPACITY);
    this.range = new Float32Array(CAPACITY);
    this.age = new Float32Array(CAPACITY);
    this.lag = new Float32Array(CAPACITY); // ms
    // Shots not sent yet: slot, x, y, z, h, p, tick.
    this.pending = 0;
    this.pSlot = new Uint8Array(PENDING);
    this.pX = new Float32Array(PENDING);
    this.pY = new Float32Array(PENDING);
    this.pZ = new Float32Array(PENDING);
    this.pH = new Uint16Array(PENDING);
    this.pP = new Int8Array(PENDING);
    this.pTick = new Uint32Array(PENDING);
    // Rewound targets for one (shooter, lag) pair, per target slot. Bullets of
    // one burst share their lag, so this is refilled only when it changes.
    this.seenX = new Float32Array(SLOTS);
    this.seenY = new Float32Array(SLOTS);
    this.seenZ = new Float32Array(SLOTS);
    this.seenSafe = new Uint8Array(SLOTS);
    this.seenOk = new Uint8Array(SLOTS);
    this.tmp = { x: 0, y: 0, z: 0, h: 0, p: 0, w: 0 };
  }

  clear() {
    this.count = 0;
    this.pending = 0;
  }

  fire(e, tick, cones) {
    if (this.count >= CAPACITY) return;
    const m = muzzleOf(e.s, this.tmp);
    const i = this.count++;
    this.owner[i] = e.player.slot;
    this.x[i] = m.x;
    this.y[i] = m.y;
    this.z[i] = m.z;
    this.h[i] = m.h;
    this.p[i] = m.p;
    this.range[i] = bulletRange(m.x, m.y, m.z, m.h, m.p, cones);
    this.age[i] = 0;
    this.lag[i] = e.lag;
    if (this.pending < PENDING) {
      const p = this.pending++;
      this.pSlot[p] = e.player.slot;
      this.pX[p] = m.x;
      this.pY[p] = m.y;
      this.pZ[p] = m.z;
      this.pH[p] = m.h;
      this.pP[p] = m.p;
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
      const flat = pitchCos(this.p[i]);
      const dx = DIR_X[this.h[i]] * flat;
      const dy = DIR_Y[this.h[i]] * flat;
      const dz = pitchSin(this.p[i]);
      const x0 = this.x[i] + dx * d0;
      const y0 = this.y[i] + dy * d0;
      const z0 = this.z[i] + dz * d0;
      const x1 = this.x[i] + dx * d1;
      const y1 = this.y[i] + dy * d1;
      const z1 = this.z[i] + dz * d1;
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
        const pz = ok ? this.seenZ[k] : t.s.z;
        if (segDist2(x0, y0, z0, x1, y1, z1, px, py, pz) <= r2) { hit = t; break; }
      }
      if (hit) onHit(hit, s);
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
        this.seenZ[k] = this.tmp.z;
        this.seenSafe[k] = this.tmp.w >= 0.5 ? 1 : 0;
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
    this.z[i] = this.z[j];
    this.h[i] = this.h[j];
    this.p[i] = this.p[j];
    this.range[i] = this.range[j];
    this.age[i] = this.age[j];
    this.lag[i] = this.lag[j];
  }

  // Snapshot: `pending` × writeShot (the count is in the snapshot itself).
  // Clears the pending list. ticksBack has 2 bits: a snapshot follows within 2 ticks.
  write(w, tick) {
    for (let i = 0; i < this.pending; i++) {
      writeShot(w, this.pSlot[i], this.pX[i], this.pY[i], this.pZ[i], this.pH[i], this.pP[i], Math.min(3, tick - this.pTick[i]));
    }
    this.pending = 0;
  }
}

// ---------------------------------------------------------------------------
// Rockets: few and slow, simulated on the server only and sent in the snapshot.
// ---------------------------------------------------------------------------
const TURN_COS = Math.cos(R.ROCKET_TURN / SIM_TICK_RATE);
const TURN_SIN = Math.sin(R.ROCKET_TURN / SIM_TICK_RATE);

export class RocketPool {
  constructor() {
    this.list = Array.from({ length: MAX_ROCKETS }, () => ({
      on: false, owner: null, target: null, x: 0, y: 0, z: 0, hx: 1, hy: 0, hz: 0, age: 0,
    }));
    this.count = 0;
  }

  clear() {
    for (const r of this.list) r.on = false;
    this.count = 0;
  }

  launch(owner, target) {
    let r = null;
    for (const q of this.list) if (!q.on) { r = q; break; }
    if (!r) return false;
    const s = owner.s;
    const flat = pitchCos(s.p);
    r.on = true;
    r.owner = owner;
    r.target = target;
    r.hx = DIR_X[s.h] * flat;
    r.hy = DIR_Y[s.h] * flat;
    r.hz = pitchSin(s.p);
    r.x = s.x + r.hx * 8;
    r.y = s.y + r.hy * 8;
    r.z = s.z + r.hz * 8;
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
  step(dt, cones, onBoom) {
    if (!this.count) return;
    for (const r of this.list) {
      if (!r.on) continue;
      r.age += dt;
      const t = r.target;
      // A roll or a respawn shakes the rocket off.
      if (t && (!t.alive || t.shield > 0 || isRolling(t.s))) r.target = null;
      if (r.target) steer(r, r.target.s);
      r.x += r.hx * R.ROCKET_SPEED * dt;
      r.y += r.hy * R.ROCKET_SPEED * dt;
      r.z += r.hz * R.ROCKET_SPEED * dt;
      let hit = null;
      if (r.target) {
        const dx = r.target.s.x - r.x;
        const dy = r.target.s.y - r.y;
        const dz = r.target.s.z - r.z;
        if (dx * dx + dy * dy + dz * dz < R.ROCKET_RADIUS * R.ROCKET_RADIUS) hit = r.target;
      }
      if (hit !== null || r.age > R.ROCKET_LIFE_S || outside(r) || inRock(r, cones)) {
        r.on = false;
        this.count--;
        onBoom(r, hit);
      }
    }
  }

  // Snapshot: `count` × writeRocket (the count is in the snapshot itself).
  write(w) {
    for (const r of this.list) {
      if (!r.on) continue;
      const pitch = Math.asin(r.hz < -1 ? -1 : r.hz > 1 ? 1 : r.hz);
      writeRocket(w, r.owner.player.slot, r.target ? r.target.player.slot : -1, r.x, r.y, r.z, Math.atan2(r.hy, r.hx), pitch);
    }
  }
}

// Turn the rocket's direction at most ROCKET_TURN towards the target.
function steer(r, to) {
  let dx = to.x - r.x;
  let dy = to.y - r.y;
  let dz = to.z - r.z;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
  dx /= d; dy /= d; dz /= d;
  const dot = dx * r.hx + dy * r.hy + dz * r.hz;
  if (dot >= TURN_COS) {
    r.hx = dx; r.hy = dy; r.hz = dz;
    return;
  }
  // The part of the wanted direction across the nose; straight behind: turn sideways.
  let ux = dx - r.hx * dot;
  let uy = dy - r.hy * dot;
  let uz = dz - r.hz * dot;
  let u = Math.sqrt(ux * ux + uy * uy + uz * uz);
  if (u < 1e-4) { ux = -r.hy; uy = r.hx; uz = 0; u = Math.sqrt(ux * ux + uy * uy) || 1; }
  r.hx = r.hx * TURN_COS + (ux / u) * TURN_SIN;
  r.hy = r.hy * TURN_COS + (uy / u) * TURN_SIN;
  r.hz = r.hz * TURN_COS + (uz / u) * TURN_SIN;
}

// In the sea, far above the ceiling or past the edge of the world (the wire cannot carry it there).
const outside = (r) => r.z <= 0 || r.z > ROCKET_TOP || r.x < 0 || r.y < 0 || r.x > WORLD || r.y > WORLD;

function inRock(r, cones) {
  for (let i = 0; i < cones.length; i += CONE_STRIDE) {
    const left = 1 - r.z / cones[i + 3];
    if (left <= 0) continue;
    const ox = r.x - cones[i];
    const oy = r.y - cones[i + 1];
    const rad = cones[i + 2] * left;
    if (ox * ox + oy * oy < rad * rad) return true;
  }
  return false;
}
