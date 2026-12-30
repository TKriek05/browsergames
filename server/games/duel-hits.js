// Kermisknokkers on the server: what touches whom, and what a hit does.
// Mixed into DuelGame.prototype.
//
// Melee hits are judged against where the attacker saw the other one
// (LagHistory, view time from the input's aim field); blocking, lying down
// and the special's own windows (armour, counter, can't be hit) use the
// defender's state now. Shots fly on the server only and are judged now.
import { DUEL, ACT, FIGHTERS, activeHit, blocks, chargeDamage, comboScale, isCrouch, isDowned } from '../../shared/games/duel.js';
import { hurt, launch, knockOut, blockHit, confirm, q } from '../../shared/physics/duel.js';

const LAUNCH_VX = 0.12;
const LAUNCH_VY = 0.3;
const KO_VX = 0.15;
const KO_VY = 0.34;
const SHOT_SPAWN_X = 0.7;
const FENCE_ZONE = 0.6; // this close to the fence counts as against it
const FENCE_PUSH = 1.5; // the attacker's slide back, × the hit's push

export const bodyHeight = (s) => (isCrouch(s.act) ? DUEL.CH : DUEL.H);

// Does a box (x0..x1, y0..y1) touch a body standing at (x, y) with height h?
export function touches(x0, x1, y0, y1, x, y, h) {
  const lo = Math.min(x0, x1);
  const hi = Math.max(x0, x1);
  return hi > x - DUEL.HW && lo < x + DUEL.HW && y1 > y && y0 < y + h;
}

export const hitMethods = {
  // Right after a step of fighter e: its special's moments (a shot leaves, a bite heals).
  _moments(e) {
    const s = e.s;
    if (s.act !== ACT.SPEC) return;
    const F = FIGHTERS[e.fighter];
    const sp = F.special;
    if (sp.kind === 'shot' && s.t === sp.s) this._spawnShot(e, sp.shot);
    else if (sp.kind === 'heal' && s.t === sp.s) {
      const before = e.hp;
      e.hp = Math.min(F.hp, e.hp + sp.heal);
      this.room.emit('heal', { s: e.player.slot, n: e.hp - before });
    }
  },

  // After both fighters stepped: does e's attack touch o where e saw o?
  // Fills pending hit slot i (applied together with the other one: trades are fair).
  _collect(i, e, o, view) {
    const p = this.pending[i];
    p.a = null;
    const s = e.s;
    if (!o || s.hit) return;
    const F = FIGHTERS[e.fighter];
    let h = activeHit(F, s.act, s.t);
    if (!h) return;
    if (s.act === ACT.SPEC && F.special.kind === 'charge') h = s.ch >= F.special.max ? F.special.hitFull : h;
    const seen = this.seen;
    if (!this.history.positionAt(o.player.slot + 1, view, seen)) {
      seen.x = o.s.x;
      seen.y = o.s.y;
      seen.w = bodyHeight(o.s);
    }
    const x0 = s.x + s.face * h.x0;
    const x1 = s.x + s.face * h.x1;
    if (!touches(x0, x1, s.y + h.y0, s.y + h.y1, seen.x, seen.y, seen.w)) return;
    // A claw only grabs who stands free: not in the air, not while hit or blocking a blow.
    if (h.unblock && F.special.kind === 'grab' && (o.s.y > 0 || o.s.vy > 0 || o.s.act === ACT.HURT || o.s.act === ACT.BSTUN || o.s.act === ACT.CBSTUN)) return;
    p.a = e;
    p.v = o;
    p.h = h;
    p.dir = s.face;
    p.dmg = s.act === ACT.SPEC && F.special.kind === 'charge' ? chargeDamage(F.special, s.ch) : h.dmg;
    p.kind = s.act === ACT.SPEC ? 2 : s.act === ACT.HP || s.act === ACT.CHP || s.act === ACT.JHP ? 1 : 0;
  },

  // Apply every collected hit. All were judged on the same moment, so two
  // blows that land together both count (a trade).
  _applyHits() {
    for (const p of this.pending) {
      if (!p.a) continue;
      const { a, v } = p;
      p.a = p.v = null;
      this._hit(a, v, p.h, p.dir, p.dmg, p.kind);
    }
  },

  // Can v not be hit right now (lying, getting up, or a special's window)?
  _safe(v) {
    const s = v.s;
    if (isDowned(s.act)) return true;
    if (s.act !== ACT.SPEC) return false;
    const inv = FIGHTERS[v.fighter].special.inv;
    return !!inv && s.t >= inv[0] && s.t < inv[1];
  },

  // a hits v with hitbox h, pushing in direction dir. kind: 0 light, 1 heavy,
  // 2 special (for the effects). Returns true when the blow was used up.
  _hit(a, v, h, dir, dmg, kind, shot = false) {
    if (this._safe(v)) return false;
    const vs = v.s;
    const VF = FIGHTERS[v.fighter];
    const vsp = VF.special;
    // Madame Mirella's crystal ball: a blow in the window comes straight back.
    if (vs.act === ACT.SPEC && vsp.kind === 'counter' && !vs.hit && vs.t >= vsp.win[0] && vs.t < vsp.win[1]) {
      confirm(vs);
      vs.t = vsp.win[1];
      if (!shot && a && this._safe(a)) {
        // The attacker cannot be hit right now (Zwier going up): the ball only stops the blow.
        confirm(a.s);
        this.room.emit('block', { s: v.player.slot, x: Math.round(vs.x * 10), y: Math.round((vs.y + 1.2) * 10) });
        return true;
      }
      if (!shot && a) this._damage(v, a, vsp.dmg, -dir, true, 0);
      this.room.emit('counter', { s: v.player.slot, x: Math.round(vs.x * 10) });
      return true;
    }
    if (a && !shot) confirm(a.s);
    if (!h.unblock && vs.face === -dir && blocks(vs.act, h.lvl)) {
      blockHit(vs, dir * h.push, h.bs);
      if (!shot) this._fencePush(a, v, dir, h.push);
      if (h.chip) {
        v.hp = Math.max(1, v.hp - h.chip);
        v.hurtThisRound = true;
      }
      this.room.emit('block', { s: v.player.slot, x: Math.round(vs.x * 10), y: Math.round((vs.y + 1.2) * 10) });
      return true;
    }
    const n = Math.max(1, Math.round(dmg * comboScale(v.combo)));
    // Kees's cannon run: the blow hurts, but he keeps going.
    if (vs.act === ACT.SPEC && vsp.armor && vs.t >= vsp.armor[0] && vs.t < vsp.armor[1]) {
      v.hp -= n;
      v.hurtThisRound = true;
      if (a) a.dealt += n;
      this.room.emit('hit', { s: v.player.slot, x: Math.round(vs.x * 10), y: Math.round((vs.y + 1.2) * 10), d: n, k: 3 });
      if (v.hp <= 0) knockOut(vs, dir * KO_VX, KO_VY);
      return true;
    }
    this._damage(a, v, n, dir, h.kd, h.hs, h.push, kind);
    if (!shot) this._fencePush(a, v, dir, h.push);
    if (h.slow) vs.sl = h.slow;
    return true;
  },

  // The one hit stands against the fence and cannot slide away: the
  // attacker slides back instead, so a corner never holds anyone forever.
  _fencePush(a, v, dir, push) {
    if (!a || a.s.y > 0 || a.s.act === ACT.SPEC) return;
    if (dir * v.s.x + FENCE_ZONE < q(DUEL.WALL - DUEL.HW)) return;
    a.s.vx = q(-dir * push * FENCE_PUSH);
  },

  _damage(a, v, n, dir, kd, hs, push = 0.15, kind = 2) {
    const vs = v.s;
    v.hp -= n;
    v.hurtThisRound = true;
    v.combo++;
    if (a) a.dealt += n;
    if (v.hp <= 0) knockOut(vs, dir * KO_VX, KO_VY);
    else if (kd || vs.y > 0 || vs.vy > 0) launch(vs, dir * LAUNCH_VX, LAUNCH_VY);
    else hurt(vs, dir * push, hs);
    this.room.emit('hit', { s: v.player.slot, x: Math.round(vs.x * 10), y: Math.round((vs.y + 1.2) * 10), d: n, k: kind, c: v.combo });
  },

  _spawnShot(e, def) {
    if (this.shots.length >= DUEL.MAX_SHOTS) return;
    for (const p of this.shots) if (p.owner === e) return;
    const s = e.s;
    this.shotId = (this.shotId + 1) & 255;
    this.shots.push({
      id: this.shotId, owner: e, kind: e.fighter, def,
      x: q(s.x + s.face * SHOT_SPAWN_X), y: q(def.y), vx: q(s.face * def.vx), vy: q(def.vy), life: def.life,
    });
    this.room.emit('shot', { s: e.player.slot, k: e.fighter });
  },

  // Shots fly, hit the other fighter, clash with each other, burst on the floor.
  _stepShots() {
    for (const p of this.shots) {
      const d = p.def;
      p.x = q(p.x + p.vx);
      p.vy = q(p.vy - d.grav);
      p.y = q(p.y + p.vy);
      p.life--;
    }
    // Two shots of different owners that meet cancel out.
    for (let i = 0; i < this.shots.length; i++) {
      for (let j = i + 1; j < this.shots.length; j++) {
        const a = this.shots[i];
        const b = this.shots[j];
        if (a.owner === b.owner || a.life <= 0 || b.life <= 0) continue;
        if (Math.abs(a.x - b.x) < a.def.w + b.def.w && Math.abs(a.y - b.y) < a.def.h + b.def.h) {
          a.life = b.life = 0;
          this.room.emit('clash', { x: Math.round(((a.x + b.x) / 2) * 10), y: Math.round(((a.y + b.y) / 2) * 10) });
        }
      }
    }
    for (const p of this.shots) {
      if (p.life <= 0) continue;
      const d = p.def;
      const v = this.other(p.owner);
      const dir = p.vx >= 0 ? 1 : -1;
      if (v && !this._safe(v) && touches(p.x - d.w, p.x + d.w, p.y - d.h, p.y + d.h, v.s.x, v.s.y, bodyHeight(v.s))) {
        if (d.area) this._burst(p, v, dir);
        else if (this._hit(p.owner, v, d, dir, d.dmg, 2, true)) p.life = 0;
        continue;
      }
      if (p.y <= 0 && d.grav > 0) this._burst(p, v, 0);
      else if (Math.abs(p.x) > DUEL.WALL) p.life = 0;
    }
    // Drop spent shots in place (no new array every tick).
    let n = 0;
    for (const p of this.shots) if (p.life > 0) this.shots[n++] = p;
    this.shots.length = n;
    // Whose shot still flies? They wait with their next one.
    for (const e of this.ents) e.s.sh = 0;
    for (const p of this.shots) p.owner.s.sh = 1;
  },

  // A firework bursts: everything within its radius is hit. dir = the flying
  // direction for a direct hit (a rocket from above may touch past the middle of
  // the body), 0 for a burst on the floor: then the blow comes from where it burst.
  _burst(p, v, dir) {
    const d = p.def;
    p.life = 0;
    this.room.emit('boom', { x: Math.round(p.x * 10), y: Math.round(Math.max(0, p.y) * 10), k: p.kind });
    if (!v) return;
    const dx = v.s.x - p.x;
    const dy = v.s.y + bodyHeight(v.s) / 2 - Math.max(0, p.y);
    if (dx * dx + dy * dy <= (d.area + DUEL.HW) * (d.area + DUEL.HW)) this._hit(p.owner, v, d, dir || (dx >= 0 ? 1 : -1), d.dmg, 2, true);
  },
};
