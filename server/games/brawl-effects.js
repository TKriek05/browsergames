// Rammelrand effects only the server decides (see shared/games/brawl-effects.js
// for the data): pulling and pushing fields, burn damage over time, the luck
// of a blow (server rng, never shared), command grabs, and what self buffs do
// to blows (power, shield). Mixed into BrawlGame.prototype.
import { ACT, isAttack } from '../../shared/games/brawl-moves.js';
import { SELF } from '../../shared/games/brawl-effects.js';
import { NONE, isSafe, grabbed, confirm, q } from '../../shared/physics/brawl.js';
import { BRAWL, BUFF } from '../../shared/games/brawl.js';

const FIELD_MAX = 16; // a field never speeds anyone up beyond this (units/s)

export const effectMethods = {
  // Fields of moves that are out now pull or push the others (once per tick).
  _fields() {
    for (const e of this.ents) {
      if (!e.alive || !isAttack(e.s.act)) continue;
      const m = this.roster[e.fighter].moves[e.s.act];
      const f = m.field;
      if (!f || e.s.t < f.f0 || e.s.t >= f.f1) continue;
      const cx = e.s.x + e.s.face * (f.x ?? 0);
      const cy = e.s.y + (f.y ?? 1);
      for (const o of this.ents) {
        if (o === e || !o.alive || (e.team && o.team === e.team) || o.s.act === ACT.HELD) continue;
        const F = this.roster[o.fighter];
        if (o.safe > 0 || isSafe(o.s, F) || o.buff === BUFF.STAR) continue;
        const dx = o.s.x - cx;
        const dy = o.s.y + F.h * 0.5 - cy;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > f.r || d < 0.05) continue;
        const k = f.force * (1 - d / f.r);
        o.s.vx = q(nudge(o.s.vx, (dx / d) * k));
        if (o.s.plat === NONE) o.s.vy = q(nudge(o.s.vy, (dy / d) * k));
      }
    }
  },

  // Burning: a bit of damage every few ticks (no launch).
  _burns() {
    for (const e of this.ents) {
      if (!e.alive || e.burnN <= 0 || --e.burnT > 0) continue;
      e.pct = Math.min(BRAWL.MAX_PCT, e.pct + e.burnDmg);
      e.burnT = e.burnEvery;
      if (--e.burnN <= 0) e.burnBy = null;
      else if (e.burnBy) {
        e.lastBy = e.burnBy;
        e.lastAt = this.time;
      }
    }
  },

  _burn(a, v, b) {
    if (!b) return;
    v.burnN = Math.max(v.burnN, b[0]);
    v.burnEvery = b[1];
    v.burnT = b[1];
    v.burnDmg = b[2];
    v.burnBy = a;
  },

  // The luck of a blow: one of the move's outcomes, by weight (server rng).
  _luck(a, m) {
    let total = 0;
    for (const l of m.luck) total += l.w;
    let r = this.rng() * total;
    let pick = m.luck.length - 1;
    for (let i = 0; i < m.luck.length; i++) {
      r -= m.luck[i].w;
      if (r < 0) {
        pick = i;
        break;
      }
    }
    this.room.emit('luck', { s: a.player.slot, v: pick });
    return m.luck[pick];
  },

  // A command grab connects: through the shield, the other hangs in front until
  // the move's cmdHit tick (see _holdStep).
  _cmdGrab(a, v, m) {
    if (v.s.act === ACT.HELD || !m.cmdHit || a.holding) return;
    this._letGo(v);
    grabbed(v.s);
    confirm(a.s);
    a.holding = v;
    a.cmd = m;
    v.heldBy = a;
    v.lastBy = a;
    v.lastAt = this.time;
  },

  // Self buffs on a blow: the attacker's power, the victim's shield.
  _buffed(a, v) {
    let m = 1;
    if (a.s.bk === SELF.POWER) m *= this.roster[a.fighter].buffMul[SELF.POWER];
    if (v.s.bk === SELF.SHIELD) m *= this.roster[v.fighter].buffMul[SELF.SHIELD];
    return m;
  },

  // The height of a body now: smaller while crouching.
  _hurtH(e, F) {
    return e.s.act === ACT.CROUCH ? F.h * F.crouch : F.h;
  },
};

// Add to a speed, but never past FIELD_MAX that way (a launch flies on as it was).
function nudge(v, add) {
  const n = v + add;
  return (add > 0 && n > FIELD_MAX) || (add < 0 && n < -FIELD_MAX) ? (Math.abs(v) > FIELD_MAX ? v : add > 0 ? FIELD_MAX : -FIELD_MAX) : n;
}
