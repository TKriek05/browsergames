// Krochtkruipers: everything that hurts or helps (mixin on
// CryptGame.prototype): basic attacks, the two skills per class, shots,
// zones on the floor, helpers, damage, healing and the upgrades.
import { CRYPT, CLASSES, UPGRADES, FOES, FOE, FOE_STATE as ST, SHOT, ZONE, HELPER } from '../../shared/games/crypt.js';
import { T } from '../../shared/maps/crypt-rooms.js';
import { RUN, collide, clearLine, tileAt } from '../../shared/physics/crypt.js';
import { followField } from './crypt-nav.js';

// Skill values.
const KNEKEL = { hp: 50, dmg: 11, every: 17, speed: 82, life: 720, max: 4, blast: 36, blastR: 40 };
const FIREBALL = { dmg: 36, r: 46, speed: 170, range: 230 };
const NOVA = { dmg: 16, r: 84, freeze: 54 };
const WHIRL = { t: 42, every: 6, dmg: 9, r: 40, armor: 0.5 }; // armor: share of the damage that still gets through
const FURY = { t: 165, rate: 1.5, speed: 1.2, heal: 3 };
const PACT = { cost: 7, n: 7, half: 0.55, dmg: 6, rot: 15 };
const REAP = { r: 115, mult: 1.3, heal: 0.2, cap: 38 };
const BLOOM = { r: 46, t: 150, heal: 5.5 };
const PLANT = { hp: 45, dmg: 9, every: 17, range: 150, life: 330, max: 2 };
const KEG = { dmg: 34, r: 50, fuse: 32, throw: 58 };
const DOLL = { hp: 60, life: 110, dmg: 26, r: 46, throw: 46 };
const HEART = { chance: 0.055, heal: 16, r: 8, life: 420 };
const ROT = { base: 5, share: 0.28 }; // per second
const THORNS = 12;
const CRIT = 2;
const AIM_HELP = 3; // extra px for hits of the heroes
const up = Object.fromEntries(UPGRADES.map((u, i) => [u.id, i]));
const seen = { x: 0, y: 0, z: 0 };
const dir = { x: 0, y: 0 };

export const powerMethods = {
  // Numbers of a hero from its class and upgrades.
  recompute(e) {
    const C = CLASSES[e.cls];
    const n = e.ups;
    const old = e.max;
    e.max = Math.round(C.hp * (1 + 0.2 * n[up.huid]));
    if (e.max > old && !e.down) e.hp += e.max - old;
    e.hp = Math.min(e.hp, e.max);
    e.dmg = 1 + 0.15 * n[up.scherp];
    e.rate = (1 + 0.12 * n[up.vlug]) * (e.fury > 0 ? FURY.rate : 1);
    e.cool = 1 / (1 + 0.176 * n[up.kop]);
    e.area = 1 + 0.15 * n[up.ruim];
    e.s.cdMax = Math.round(RUN.DASH_CD * 0.75 ** n[up.adem]);
    e.s.spd = e.down ? 0 : Math.round(C.speed * (1 + 0.08 * n[up.laars]) * (e.fury > 0 ? FURY.speed : 1));
  },

  // --- Damage and healing ----------------------------------------------------------------
  // kind 'rot' = damage over time: no double damage, no healing per hit.
  hurtFoe(f, dmg, e, kind = '') {
    if (!f.on) return;
    let d = dmg;
    if (e && kind !== 'rot' && e.ups[up.geluk] && this.rng() < 0.12 * e.ups[up.geluk]) d *= CRIT;
    d = Math.min(d, f.hp);
    f.hp -= d;
    if (e) {
      e.dealt += d;
      if (kind !== 'rot' && e.ups[up.dorst] && !e.down) this.heal(e, d * 0.03 * e.ups[up.dorst], null);
    }
    if (f.hp > 0.01) return;
    if (e) e.kills++;
    if (f.type !== FOE.BAAS && this.rng() < HEART.chance) this.addZone(ZONE.HEART, f.x, f.y, HEART.r, HEART.life);
    // A bloated one still goes off, a little weaker.
    if (f.type === FOE.ZWELBUIK && f.state === ST.WINDUP) {
      this.blastHeroes(f.x, f.y, FOES[f.type].blast * 0.8, f.dmg * 0.5);
      this.room.emit('boom', { x: Math.round(f.x), y: Math.round(f.y), r: Math.round(FOES[f.type].blast * 0.8), k: 1 });
    }
    this.dropFoe(f);
  },

  dropFoe(f) {
    if (!f.on) return;
    f.on = false;
    f.target = null;
    this.alive--;
  },

  stepRot(f) {
    const d = Math.min(f.rot, (ROT.base + f.rot * ROT.share) * CRYPT.DT);
    f.rot -= d;
    this.hurtFoe(f, d, f.rotBy, 'rot');
  },

  addRot(f, rot, e) {
    f.rot += rot * e.dmg * (1 + 0.3 * e.ups[up.vloek]);
    f.rotBy = e;
  },

  hurtTarget(t, dmg, f) {
    if (t.s) this.hurtHero(t, dmg, f);
    else t.hp -= dmg;
  },

  hurtHero(e, dmg, f = null, always = false) {
    if (e.down || (!always && e.s.dash > 0) || !this.playing) return;
    const d = e.whirl > 0 ? dmg * WHIRL.armor : dmg;
    e.hp -= d;
    e.taken += d;
    if (f && e.ups[up.stekel]) this.hurtFoe(f, THORNS * e.ups[up.stekel] * e.dmg, e);
    if (e.hp > 0) return;
    e.hp = 0;
    e.down = true;
    e.revive = 0;
    e.whirl = e.fury = 0;
    this.recompute(e);
    this.room.emit('down', { s: e.player.slot });
  },

  heal(e, n, by) {
    if (e.down) return;
    const d = Math.min(n, e.max - e.hp);
    e.hp += d;
    if (by) by.healed += d;
  },

  blastHeroes(x, y, r, dmg) {
    for (const e of this.ents) if (Math.hypot(e.s.x - x, e.s.y - y) < r + 3) this.hurtHero(e, dmg);
    for (const h of this.helpers) if (Math.hypot(h.x - x, h.y - y) < r + 3) h.hp -= dmg;
  },

  blastFoes(x, y, r, dmg, e) {
    for (const f of this.foes) if (f.on && Math.hypot(f.x - x, f.y - y) < r + FOES[f.type].r) this.hurtFoe(f, dmg, e);
  },

  // Where the attacker saw this monster (lag compensation).
  foeSeen(f, view) {
    if (!this.history.positionAt(f.slot * 4 + f.gen + 1, view, seen)) {
      seen.x = f.x;
      seen.y = f.y;
    }
    return seen;
  },

  // Monsters within r (and within `half` radians of the aim) as the hero saw them: fn(f).
  around(e, r, half, fn) {
    const { x, y } = e.s;
    for (const f of this.foes) {
      if (!f.on) continue;
      const p = this.foeSeen(f, e.view);
      const dx = p.x - x;
      const dy = p.y - y;
      const d = Math.hypot(dx, dy);
      const R = FOES[f.type].r;
      if (d > r + R + AIM_HELP) continue;
      if (half < Math.PI && d > R + 4) {
        let a = Math.abs(Math.atan2(dy, dx) - e.aim) % (Math.PI * 2);
        if (a > Math.PI) a = Math.PI * 2 - a;
        if (a > half + R / d) continue;
      }
      if (clearLine(this.map.tiles, x, y, p.x, p.y)) fn(f);
    }
  },

  // --- Heroes: attack and skills -----------------------------------------------------------
  basic(e) {
    const B = CLASSES[e.cls].basic;
    e.cdA = B.cd / e.rate;
    e.swing = (e.swing + 1) & 255;
    const dmg = B.dmg * e.dmg;
    if (B.kind === 'arc') {
      let hits = 0;
      this.around(e, B.range * e.area, B.half, (f) => {
        this.hurtFoe(f, dmg, e);
        hits++;
      });
      if (hits && e.fury > 0) this.heal(e, FURY.heal * Math.min(3, hits), e);
      return;
    }
    const n = B.kind === 'spread' ? B.pellets + 2 * e.ups[up.hagel] : 1;
    const half = B.half ? B.half * (1 + 0.15 * e.ups[up.hagel]) : 0;
    for (let i = 0; i < n; i++) {
      const a = e.aim + (n > 1 ? (i / (n - 1)) * 2 * half - half : 0);
      this.addShot({
        kind: B.shot, x: e.s.x, y: e.s.y, a, speed: B.speed, range: B.range, r: 2.5 + AIM_HELP, dmg, owner: e,
        rot: B.rot ?? 0, pierce: e.ups[up.vonk],
      });
    }
  },

  // Skill k (0 or 1). Returns false when there is nothing to do yet (no cooldown then).
  skill(e, k) {
    const { x, y } = e.s;
    const emit = (r, kind) => this.room.emit('boom', { x: Math.round(x), y: Math.round(y), r: Math.round(r), k: kind });
    switch (e.cls * 2 + k) {
      case 0: { // Verrijs
        const max = KNEKEL.max + e.ups[up.knekel];
        const mine = this.helpers.filter((h) => h.owner === e && h.kind === HELPER.KNEKEL);
        const n = 2 + e.ups[up.knekel];
        for (const h of mine.slice(0, Math.max(0, mine.length + n - max))) h.hp = 0; // the oldest crumble
        for (let i = 0; i < n; i++) this.addHelper(HELPER.KNEKEL, e, x + (i % 2 ? 12 : -12), y + 8 - 6 * i, KNEKEL.hp, KNEKEL.life);
        return true;
      }
      case 1: { // Knalbotten
        let n = 0;
        for (const h of this.helpers) {
          if (h.owner !== e || h.kind !== HELPER.KNEKEL || h.hp <= 0) continue;
          this.boomFoes(h.x, h.y, KNEKEL.blastR * e.area, KNEKEL.blast * e.dmg, e, 2);
          h.hp = 0;
          n++;
        }
        if (!n) this.boomFoes(x, y, KNEKEL.blastR * e.area, KNEKEL.blast * 0.7 * e.dmg, e, 2);
        return true;
      }
      case 2: // Vuurbol
        this.addShot({ kind: SHOT.FIREBALL, x, y, a: e.aim, speed: FIREBALL.speed, range: FIREBALL.range, r: 5 + AIM_HELP, dmg: 0, owner: e, boom: FIREBALL.dmg * e.dmg, boomR: FIREBALL.r * e.area });
        return true;
      case 3: // IJsgolf
        this.around(e, NOVA.r * e.area, Math.PI, (f) => {
          this.freeze(f, NOVA.freeze);
          this.hurtFoe(f, NOVA.dmg * e.dmg, e);
        });
        emit(NOVA.r * e.area, 3);
        return true;
      case 4: // Wervelslag
        e.whirl = Math.round(WHIRL.t * (1 + 0.4 * e.ups[up.wervel]));
        return true;
      case 5: // Razernij
        e.fury = FURY.t;
        this.recompute(e);
        return true;
      case 6: // Bloedpact (never kills yourself)
        e.hp = Math.max(1, e.hp - PACT.cost);
        for (let i = 0; i < PACT.n; i++) {
          this.addShot({ kind: SHOT.CURSE, x, y, a: e.aim + (i / (PACT.n - 1)) * 2 * PACT.half - PACT.half, speed: 210, range: 190, r: 3 + AIM_HELP, dmg: PACT.dmg * e.dmg, owner: e, rot: PACT.rot, pierce: 1 });
        }
        return true;
      case 7: { // Zielsteek
        let sum = 0;
        this.around(e, REAP.r * e.area, Math.PI, (f) => {
          if (f.rot <= 0) return;
          const d = Math.min(f.hp, f.rot * REAP.mult);
          sum += d;
          f.rot = 0;
          this.hurtFoe(f, d, e);
        });
        if (!sum) return false;
        this.heal(e, Math.min(REAP.cap, sum * REAP.heal), e);
        emit(REAP.r * e.area, 4);
        return true;
      }
      case 8: // Bloesemkring
        this.addZone(ZONE.HEAL, x, y, BLOOM.r * e.area, BLOOM.t, { owner: e });
        return true;
      case 9: { // Doornplant
        const mine = this.helpers.filter((h) => h.owner === e && h.kind === HELPER.PLANT);
        if (mine.length >= PLANT.max) mine[0].hp = 0;
        const p = this.landing(e, 30);
        this.addHelper(HELPER.PLANT, e, p.x, p.y, PLANT.hp, Math.round(PLANT.life * (1 + 0.4 * e.ups[up.bloesem])));
        return true;
      }
      case 10: { // Kruitvat
        const p = this.landing(e, KEG.throw);
        this.addZone(ZONE.KEG, p.x, p.y, KEG.r * e.area, KEG.fuse, { owner: e, dmg: KEG.dmg * e.dmg });
        return true;
      }
      default: { // Lokpop
        const p = this.landing(e, DOLL.throw);
        this.addHelper(HELPER.DOLL, e, p.x, p.y, DOLL.hp, DOLL.life);
        return true;
      }
    }
  },

  freeze(f, ticks) {
    f.froze = Math.max(f.froze, f.type === FOE.BAAS ? Math.round(ticks * 0.3) : ticks);
    // Its slam does not come any more.
    if (f.state === ST.WINDUP && f.type !== FOE.BAAS) {
      f.state = ST.WALK;
      for (const z of this.zones) if (z.foe === f) z.t = -1;
    }
  },

  boomFoes(x, y, r, dmg, e, k) {
    this.blastFoes(x, y, r, dmg, e);
    this.room.emit('boom', { x: Math.round(x), y: Math.round(y), r: Math.round(r), k });
  },

  // Where something thrown along the aim comes down: not in a wall or a pit.
  landing(e, dist) {
    const p = { x: e.s.x, y: e.s.y };
    const dx = Math.cos(e.aim);
    const dy = Math.sin(e.aim);
    for (let d = 6; d <= dist; d += 6) {
      const x = e.s.x + dx * d;
      const y = e.s.y + dy * d;
      const t = tileAt(this.map.tiles, x, y);
      if (t === T.WALL) break;
      if (t === T.FLOOR) {
        p.x = x;
        p.y = y;
      }
    }
    collide(p, this.map.tiles, 6);
    return p;
  },

  stepHero(e) {
    if (e.cdA > 0) e.cdA--;
    if (e.cd1 > 0) e.cd1--;
    if (e.cd2 > 0) e.cd2--;
    if (e.down) return;
    if (e.fury > 0 && --e.fury === 0) this.recompute(e);
    if (e.whirl > 0) {
      e.whirl--;
      if (e.whirl % WHIRL.every === 0) {
        this.around(e, WHIRL.r * e.area, Math.PI, (f) => {
          this.hurtFoe(f, WHIRL.dmg * e.dmg, e);
          if (e.fury > 0) this.heal(e, 0.5, e);
        });
      }
    }
    if (e.fire & 1 && e.cdA <= 0) this.basic(e);
    for (let k = 0; k < 2; k++) {
      const key = k ? 'cd2' : 'cd1';
      if (e.fire & (2 << k) && e[key] <= 0 && this.skill(e, k)) e[key] = Math.round(CLASSES[e.cls].skills[k].cd * e.cool);
    }
  },

  // --- Shots -------------------------------------------------------------------------------
  // o: { kind, x, y, a (angle), speed, range, r, dmg, owner?, rot?, pierce?, boom?, boomR? }; no owner = a monster's.
  addShot(o) {
    if (this.shots.length >= CRYPT.MAX_SHOTS) return;
    this.shotId = (this.shotId + 1) & 255;
    this.shots.push({
      id: this.shotId, kind: o.kind, x: o.x, y: o.y, vx: (Math.cos(o.a) * o.speed) / 30, vy: (Math.sin(o.a) * o.speed) / 30,
      life: Math.ceil((o.range / o.speed) * 30), r: o.r, dmg: o.dmg, owner: o.owner ?? null, rot: o.rot ?? 0,
      pierce: o.pierce ?? 0, boom: o.boom ?? 0, boomR: o.boomR ?? 0, hit: null,
    });
  },

  stepShots() {
    const { shots } = this;
    let n = 0;
    for (const p of shots) {
      p.x += p.vx;
      p.y += p.vy;
      let gone = --p.life <= 0 || tileAt(this.map.tiles, p.x, p.y) === T.WALL;
      if (!gone) gone = p.owner ? this.shotHitsFoe(p) : this.shotHitsHero(p);
      if (gone && p.boom) this.boomFoes(p.x, p.y, p.boomR, p.boom, p.owner, 0);
      if (!gone) shots[n++] = p;
    }
    shots.length = n;
  },

  shotHitsFoe(p) {
    for (const f of this.foes) {
      if (!f.on) continue;
      const r = FOES[f.type].r + p.r;
      const dx = f.x - p.x;
      const dy = f.y - p.y;
      if (dx * dx + dy * dy > r * r || p.hit?.includes(f.slot * 4 + f.gen)) continue;
      if (p.rot) this.addRot(f, p.rot, p.owner);
      if (p.dmg) this.hurtFoe(f, p.dmg, p.owner);
      if (p.pierce <= 0) return true;
      p.pierce--;
      (p.hit ??= []).push(f.slot * 4 + f.gen);
    }
    return false;
  },

  shotHitsHero(p) {
    for (const e of this.ents) {
      if (e.down || e.s.dash > 0 || Math.hypot(e.s.x - p.x, e.s.y - p.y) > CRYPT.HERO_R - 1 + p.r) continue;
      this.hurtHero(e, p.dmg);
      return true;
    }
    for (const h of this.helpers) {
      if (Math.hypot(h.x - p.x, h.y - p.y) > 6 + p.r) continue;
      h.hp -= p.dmg;
      return true;
    }
    return false;
  },

  // --- Zones on the floor --------------------------------------------------------------------
  addZone(kind, x, y, r, t, extra = {}) {
    if (this.zones.length >= CRYPT.MAX_ZONES) return;
    this.zoneId = (this.zoneId + 1) & 255;
    this.zones.push({ id: this.zoneId, kind, x, y, r, t, max: t, dmg: 0, owner: null, foe: null, gen: 0, ...extra });
  },

  stepZones() {
    const { zones } = this;
    let n = 0;
    for (const z of zones) {
      z.t--;
      let gone = z.t <= 0;
      if (z.kind === ZONE.SLAM) {
        if (z.foe && (!z.foe.on || z.foe.gen !== z.gen)) gone = true;
        else if (z.t === 0) this.blastHeroes(z.x, z.y, z.r, z.dmg);
        if (z.t === 0) this.room.emit('slam', { x: Math.round(z.x), y: Math.round(z.y), r: Math.round(z.r) });
      } else if (z.kind === ZONE.HEAL) {
        const k = 1 + 0.4 * z.owner.ups[up.bloesem];
        for (const e of this.ents) if (Math.hypot(e.s.x - z.x, e.s.y - z.y) < z.r + 4) this.heal(e, BLOOM.heal * k * CRYPT.DT, z.owner);
      } else if (z.kind === ZONE.HEART) {
        for (const e of this.ents) {
          if (e.down || e.hp >= e.max || Math.hypot(e.s.x - z.x, e.s.y - z.y) > 15) continue;
          this.heal(e, HEART.heal, null);
          this.room.emit('heart', { s: e.player.slot });
          gone = true;
          break;
        }
      } else if (z.t === 0) this.boomFoes(z.x, z.y, z.r, z.dmg, z.owner, 0);
      if (!gone) zones[n++] = z;
    }
    zones.length = n;
  },

  // --- Helpers ----------------------------------------------------------------------------------
  addHelper(kind, owner, x, y, hp, life) {
    if (this.helpers.length >= CRYPT.MAX_HELPERS) return;
    this.helperId = (this.helperId + 1) & 255;
    const h = { id: this.helperId, kind, owner, x, y, hp, max: hp, life, cd: 10, gone: false };
    collide(h, this.map.tiles, 6);
    this.helpers.push(h);
  },

  nearestFoe(x, y, range) {
    let best = null;
    let bestD = range;
    for (const f of this.foes) {
      if (!f.on) continue;
      const d = Math.hypot(f.x - x, f.y - y) - FOES[f.type].r;
      if (d < bestD && clearLine(this.map.tiles, x, y, f.x, f.y)) { bestD = d; best = f; }
    }
    return best;
  },

  stepHelpers() {
    const { helpers } = this;
    let n = 0;
    for (const h of helpers) {
      h.life--;
      if (h.cd > 0) h.cd--;
      if (h.hp <= 0 || h.life <= 0) {
        h.gone = true;
        if (h.kind === HELPER.DOLL) this.boomFoes(h.x, h.y, DOLL.r * h.owner.area, DOLL.dmg * h.owner.dmg, h.owner, 0);
        continue;
      }
      if (h.kind === HELPER.KNEKEL) this.stepKnekel(h);
      else if (h.kind === HELPER.PLANT && h.cd <= 0) {
        const f = this.nearestFoe(h.x, h.y, PLANT.range);
        if (f) {
          h.cd = PLANT.every;
          this.addShot({ kind: SHOT.SEED, x: h.x, y: h.y, a: Math.atan2(f.y - h.y, f.x - h.x), speed: 230, range: PLANT.range + 20, r: 5, dmg: PLANT.dmg * h.owner.dmg, owner: h.owner });
        }
      }
      helpers[n++] = h;
    }
    helpers.length = n;
  },

  stepKnekel(h) {
    if (h.cd % 5 === 0 || !h.foe?.on) h.foe = this.nearestFoe(h.x, h.y, 140);
    const f = h.foe;
    const o = h.owner.s;
    let dx;
    let dy;
    if (f) {
      dx = f.x - h.x;
      dy = f.y - h.y;
      if (Math.hypot(dx, dy) < FOES[f.type].r + 11) {
        if (h.cd <= 0) {
          h.cd = KNEKEL.every;
          this.hurtFoe(f, KNEKEL.dmg * h.owner.dmg, h.owner);
        }
        return;
      }
    } else {
      dx = o.x + (h.id % 2 ? 16 : -16) - h.x;
      dy = o.y + ((h.id >> 1) % 2 ? 14 : -14) - h.y;
      if (Math.hypot(dx, dy) < 6) return;
      if (!clearLine(this.map.tiles, h.x, h.y, o.x, o.y, true) && followField(h.owner.field, h.x, h.y, dir)) {
        dx = dir.x;
        dy = dir.y;
      }
    }
    const d = Math.hypot(dx, dy) || 1;
    h.x += (dx / d) * KNEKEL.speed * CRYPT.DT;
    h.y += (dy / d) * KNEKEL.speed * CRYPT.DT;
    collide(h, this.map.tiles, 5);
  },
};
