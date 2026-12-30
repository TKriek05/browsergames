// Krochtkruipers: the monsters and the boss (mixin on CryptGame.prototype).
// Every monster walks to the nearest hero (straight when the way is clear,
// else along that hero's distance field), winds up where everybody can see
// it, strikes and rests.
import { CRYPT, FOES, FOE, FOE_STATE as ST, SHOT, ZONE, HELPER } from '../../shared/games/crypt.js';
import { ROOM_W, ROOM_H, COLS, TILE } from '../../shared/maps/crypt-rooms.js';
import { collide, clearLine } from '../../shared/physics/crypt.js';
import { followField } from './crypt-nav.js';

const SPAWN_T = 22;
const SPAWN_DIST = 120; // away from the heroes
const FEET = 7; // largest radius against walls (tiles are 16)
const LOOK_EVERY = 6; // ticks between two looks around, spread over the slots
const DOLL_PULL = 150;
const BOSS_ADDS = [0.66, 0.33];
// Which monsters show up from which room on, with a weight.
const MENU = [
  [FOE.RAT, 0, 5], [FOE.RAMMELAAR, 0, 4], [FOE.SPUWER, 1, 3], [FOE.ZWELBUIK, 2, 2], [FOE.STEENLOMP, 3, 1.6],
];
const dir = { x: 0, y: 0 };

export const foeMethods = {
  createFoes() {
    this.foes = Array.from({ length: CRYPT.MAX_FOES }, (_, slot) => ({
      slot, gen: 0, on: false, type: 0, x: 0, y: 0, hp: 0, max: 1, dmg: 0, state: ST.WALK, t: 0, target: null,
      direct: false, froze: 0, rot: 0, rotBy: null, turn: 0, adds: 0, hitBy: 0,
    }));
    this.alive = 0;
  },

  addFoe(type, x, y) {
    const f = this.foes.find((o) => !o.on);
    if (!f) return null;
    const F = FOES[type];
    f.on = true;
    f.gen = (f.gen + 1) & 3;
    f.type = type;
    f.x = x;
    f.y = y;
    const team = this.team;
    f.max = Math.round(F.hp * this.level.hp * (type === FOE.BAAS ? (0.55 + 0.45 * (team - 1)) * (0.62 + this.rooms * 0.055) : 1 + this.depth * 0.16));
    f.hp = f.max;
    f.dmg = F.dmg * this.level.dmg * (1 + Math.min(this.depth, 9) * 0.08);
    f.state = ST.SPAWN;
    f.t = SPAWN_T;
    f.target = null;
    f.froze = f.rot = f.turn = f.adds = 0;
    f.rotBy = null;
    this.alive++;
    return f;
  },

  spawnWave() {
    this.wave++;
    if (this.boss) {
      this.addFoe(FOE.BAAS, ROOM_W * 0.72, ROOM_H / 2);
      this.waveSize = 1;
    } else {
      let budget = (16 + this.depth * 4.3 + this.wave * 3) * this.level.budget * (this.team > 1 ? 1 : 0.6);
      const menu = MENU.filter(([, from]) => this.depth >= from);
      const total = menu.reduce((n, m) => n + m[2], 0);
      while (budget > 0) {
        let r = this.rng() * total;
        let type = FOE.RAT;
        for (const [t, , w] of menu) if ((r -= w) <= 0) { type = t; break; }
        if (FOES[type].cost > budget + 1) type = FOE.RAT;
        budget -= FOES[type].cost;
        if (!this.spawnSomewhere(type)) break;
      }
      this.waveSize = this.alive;
    }
    this.room.emit('wave', { n: this.wave, m: this.waves });
  },

  spawnSomewhere(type) {
    const floor = this.map.floor;
    let x = 0;
    let y = 0;
    for (let n = 0; n < 24; n++) {
      const i = floor[Math.floor(this.rng() * floor.length)];
      x = ((i % COLS) + 0.5) * TILE;
      y = (Math.floor(i / COLS) + 0.5) * TILE;
      if (this.ents.every((e) => Math.hypot(e.s.x - x, e.s.y - y) > SPAWN_DIST)) break;
    }
    return this.addFoe(type, x, y);
  },

  // The hero or helper a monster hunts: the nearest, but a decoy goes first.
  pickTarget(f) {
    let best = null;
    let bestD = Infinity;
    for (const e of this.ents) {
      if (e.down) continue;
      const d = Math.hypot(e.s.x - f.x, e.s.y - f.y);
      if (d < bestD) { bestD = d; best = e; }
    }
    for (const h of this.helpers) {
      let d = Math.hypot(h.x - f.x, h.y - f.y);
      if (h.kind === HELPER.DOLL && d < DOLL_PULL && f.type !== FOE.BAAS) d *= 0.1; // the boss is not that easily fooled
      else if (d > 90) continue;
      if (d < bestD && clearLine(this.map.tiles, f.x, f.y, h.x, h.y, true)) { bestD = d; best = h; }
    }
    f.target = best;
  },

  stepFoes() {
    const { foes } = this;
    for (const f of foes) {
      if (!f.on) continue;
      if (f.rot > 0) this.stepRot(f);
      if (!f.on) continue;
      if (f.froze > 0) {
        f.froze--;
        continue;
      }
      if ((this.ticks + f.slot) % LOOK_EVERY === 0 || !f.target || f.target.gone || f.target.down) {
        this.pickTarget(f);
        const p = f.target && (f.target.s ?? f.target);
        f.direct = !!p && this.wideLine(f, p);
      }
      if (f.type === FOE.BAAS) this.stepBoss(f);
      else this.stepFoe(f);
    }
    this.separate();
  },

  // Clear for a body, not just for a point.
  wideLine(f, p) {
    const dx = p.x - f.x;
    const dy = p.y - f.y;
    const d = Math.hypot(dx, dy) || 1;
    const ox = (-dy / d) * 6;
    const oy = (dx / d) * 6;
    const { tiles } = this.map;
    return clearLine(tiles, f.x + ox, f.y + oy, p.x + ox, p.y + oy, true) && clearLine(tiles, f.x - ox, f.y - oy, p.x - ox, p.y - oy, true);
  },

  walk(f, tx, ty, speed) {
    let dx = tx - f.x;
    let dy = ty - f.y;
    if (!f.direct && f.target?.field && followField(f.target.field, f.x, f.y, dir)) {
      dx = dir.x;
      dy = dir.y;
    }
    const d = Math.hypot(dx, dy);
    if (d < 0.5) return;
    f.x += (dx / d) * speed * CRYPT.DT;
    f.y += (dy / d) * speed * CRYPT.DT;
  },

  stepFoe(f) {
    const F = FOES[f.type];
    if (f.state === ST.SPAWN || f.state === ST.REST) {
      if (--f.t <= 0) f.state = ST.WALK;
      if (f.state === ST.SPAWN || f.type !== FOE.SPUWER) return;
    }
    const tgt = f.target;
    if (!tgt) return;
    const p = tgt.s ?? tgt;
    const d = Math.hypot(p.x - f.x, p.y - f.y);
    if (f.state === ST.WINDUP) {
      if (--f.t <= 0) this.strike(f, F, p, d);
      return;
    }
    if (f.type === FOE.SPUWER) {
      // Keeps its distance, also while it rests.
      const sees = clearLine(this.map.tiles, f.x, f.y, p.x, p.y);
      if (f.state === ST.WALK && sees && d < F.reach) {
        this.windUp(f, F);
        return;
      }
      if (!sees || d > 115) this.walk(f, p.x, p.y, F.speed);
      else if (d < 80) {
        f.x -= ((p.x - f.x) / (d || 1)) * F.speed * CRYPT.DT;
        f.y -= ((p.y - f.y) / (d || 1)) * F.speed * CRYPT.DT;
      }
      return;
    }
    if (f.state !== ST.WALK) return;
    if (d < F.reach && f.direct) {
      this.windUp(f, F);
      if (f.type === FOE.STEENLOMP) this.addZone(ZONE.SLAM, f.x + (p.x - f.x) * 0.8, f.y + (p.y - f.y) * 0.8, F.blast, F.wind, { dmg: f.dmg, foe: f, gen: f.gen });
      return;
    }
    this.walk(f, p.x, p.y, F.speed);
  },

  windUp(f, F, ticks = F.wind) {
    f.state = ST.WINDUP;
    f.t = ticks;
  },

  strike(f, F, p, d) {
    f.state = ST.REST;
    f.t = F.rest;
    if (f.type === FOE.RAT || f.type === FOE.RAMMELAAR) {
      if (d < F.reach + 5) this.hurtTarget(f.target, f.dmg, f);
    } else if (f.type === FOE.SPUWER) {
      const a = Math.atan2(p.y - f.y, p.x - f.x);
      this.addShot({ kind: SHOT.SPIT, x: f.x, y: f.y, a, speed: 135, range: 270, r: 3.5, dmg: f.dmg });
    } else if (f.type === FOE.ZWELBUIK) {
      this.blastHeroes(f.x, f.y, F.blast, f.dmg);
      this.room.emit('boom', { x: Math.round(f.x), y: Math.round(f.y), r: F.blast, k: 1 });
      this.dropFoe(f);
    }
  },

  // --- Boss: walks, then one of three attacks in turn ---------------------------------
  stepBoss(f) {
    const F = FOES[f.type];
    const angry = f.hp < f.max * 0.5;
    if (f.adds < BOSS_ADDS.length && f.hp < f.max * BOSS_ADDS[f.adds]) {
      f.adds++;
      const n = this.team > 1 ? 6 : 3;
      for (let i = 0; i < n; i++) this.spawnSomewhere(i % 3 === 2 ? FOE.RAMMELAAR : FOE.RAT);
      this.room.emit('roar');
    }
    if (f.state === ST.SPAWN) {
      if (--f.t <= 0) f.state = ST.WALK;
      return;
    }
    const p = f.target && (f.target.s ?? f.target);
    if (!p) return;
    if (f.state === ST.REST) {
      if (--f.t <= 0) f.state = ST.WALK;
      else {
        this.walk(f, p.x, p.y, F.speed * (angry ? 1.35 : 1));
        return;
      }
    }
    if (f.state === ST.WALK) {
      const kind = f.turn % 3;
      this.windUp(f, F, kind === 0 ? F.wind + 4 : F.wind);
      if (kind === 0) {
        for (const e of this.ents) if (!e.down) this.addZone(ZONE.SLAM, e.s.x, e.s.y, F.blast * (angry ? 1.15 : 1), F.wind + 4, { dmg: f.dmg, foe: f, gen: f.gen });
        this.addZone(ZONE.SLAM, f.x, f.y, F.blast, F.wind + 4, { dmg: f.dmg, foe: f, gen: f.gen });
      }
      return;
    }
    if (--f.t > 0) return;
    const kind = f.turn % 3;
    f.turn++;
    f.state = ST.REST;
    f.t = angry ? Math.round(F.rest * 0.6) : F.rest;
    const aim = Math.atan2(p.y - f.y, p.x - f.x);
    const shoot = (a, speed) => this.addShot({ kind: SHOT.BOSS, x: f.x, y: f.y, a, speed, range: 420, r: 4.5, dmg: f.dmg * 0.55 });
    if (kind === 1) {
      const n = angry ? 18 : 13;
      const from = this.rng() * Math.PI;
      for (let i = 0; i < n; i++) shoot(from + (i / n) * Math.PI * 2, 95);
    } else if (kind === 2) {
      for (let i = -2; i <= 2; i++) shoot(aim + i * 0.2, 150);
      if (angry) for (let i = -1; i <= 1; i++) shoot(aim + i * 0.32 + 0.1, 105);
    }
  },

  // Bodies push each other apart; the heavy ones hardly move.
  separate() {
    const { foes } = this;
    for (let i = 0; i < foes.length; i++) {
      const a = foes[i];
      if (!a.on) continue;
      const ra = FOES[a.type].r;
      for (let j = i + 1; j < foes.length; j++) {
        const b = foes[j];
        if (!b.on) continue;
        const min = (ra + FOES[b.type].r) * 0.95;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (dx > min || dx < -min || dy > min || dy < -min) continue;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d >= min) continue;
        const ux = d > 0.01 ? dx / d : i % 2 ? 1 : -1;
        const uy = d > 0.01 ? dy / d : 0.3;
        const rb = FOES[b.type].r;
        const k = (min - d) * 0.5;
        const wa = (rb * rb) / (ra * ra + rb * rb);
        a.x -= ux * k * wa * 2;
        a.y -= uy * k * wa * 2;
        b.x += ux * k * (1 - wa) * 2;
        b.y += uy * k * (1 - wa) * 2;
      }
      collide(a, this.map.tiles, Math.min(ra, FEET));
    }
  },
};
