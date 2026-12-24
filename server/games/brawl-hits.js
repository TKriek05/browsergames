// Rammelrand hits on the server: which attack touches whom (lag compensated:
// judged against where the attacker saw the others), and what a hit, a grab
// or a throw does. Mixed into BrawlGame.prototype.
//
// A hit: damage (charged, stale, hammer), the combo counter, the attacker's
// hit confirm (opens its cancels), knockback (rage, stale, armour, bubble wrap)
// bent by the victim's DI, and hitstun. A shield blocks attacks but not grabs;
// a counter strikes back; armour takes the damage but not the launch. Effects
// (luck, burn, command grabs, self buffs): brawl-effects.js.
import { ACT, isAttack, isThrow } from '../../shared/games/brawl-moves.js';
import { NONE, isSafe, launch, block, confirm, holdOn, grabbed, release, countered, q } from '../../shared/physics/brawl.js';
import { platX } from '../../shared/maps/brawl-stages.js';
import {
  BRAWL, BUFF, ITEMS, STALE_N, knockback, chargeDamage, stunTicks, rage, applyDI, staleFactor,
  circleHits, hitActive, hitFresh,
} from '../../shared/games/brawl.js';

export const MAX_HITS = 48; // hits waiting to be applied in one tick
const di = { ux: 0, uy: 0 };
const box = { w: 0, h: 0 };

export const hitMethods = {
  // Is this attack touching someone, where the attacker saw them?
  _swing(e, m, view) {
    const s = e.s;
    const t = s.t;
    if (m.counter && !s.hit) return; // a counter only strikes after it caught something
    let fresh = false;
    for (const h of m.hits) if (!h.throw && hitActive(h, t) && hitFresh(h, t)) fresh = true;
    if (fresh && t !== e.swT) e.mask = 0;
    e.swT = t;
    for (const h of m.hits) {
      if (h.throw || !hitActive(h, t)) continue;
      for (const o of this.ents) {
        if (o === e || !o.alive || (e.team && o.team === e.team)) continue;
        const bit = 1 << o.player.slot;
        if (e.mask & bit || !this.history.positionAt(o.player.slot + 1, view, this.seen)) continue;
        box.w = this.roster[o.fighter].w;
        box.h = this.seen.w; // the body's height then (crouching or not)
        if (this.seen.z > 0 || !circleHits(h, t, s.x, s.y, s.face, this.seen.x, this.seen.y, box)) continue;
        if (h.grab && Math.abs(this.seen.y - s.y) > 1.3) continue; // grabs only reach who stands about level
        if (this.hitCount >= MAX_HITS) return;
        e.mask |= bit;
        const q2 = this.hits[this.hitCount++];
        q2.a = e;
        q2.v = o;
        q2.h = h;
        q2.m = m;
        q2.ch = s.ch;
        q2.dir = h.both && this.seen.x !== s.x ? (this.seen.x > s.x ? 1 : -1) : s.face;
      }
    }
  },

  _hit(q2) {
    const { a, v, h, m, ch, dir } = q2;
    q2.a = q2.v = null;
    const VF = this.roster[v.fighter];
    if (!v.alive || !a.alive || v.safe > 0 || isSafe(v.s, VF) || v.buff === BUFF.STAR) return;
    if (a.s.act === ACT.HELD) return; // grabbed first, this tick (a blow that landed still trades)
    if (h.cmd) return this._cmdGrab(a, v, m);
    if (h.grab) return this._grab(a, v);
    const vm = isAttack(v.s.act) ? VF.moves[v.s.act] : null;
    if (vm && vm.counter && !v.s.hit && v.s.t >= vm.counter[0] && v.s.t < vm.counter[1]) {
      // Caught: the counter strikes back at once, a bit harder than the blow.
      countered(v.s, vm.counter[1] + 1);
      v.mask |= 1 << a.player.slot; // struck once: the strike's own circle may not hit the same one again
      v.swT = v.s.t;
      const c = vm.hits[0];
      this._damage(v, a, c, vm.act, 0, Math.max(c.dmg, h.dmg * 1.3), a.s.x > v.s.x ? 1 : -1);
      return;
    }
    let sp = chargeDamage(h.dmg, ch) * staleFactor(a.recent, m.act) * (a.buff === BUFF.HAMMER ? ITEMS.HAMMER_DMG : 1);
    if ((v.s.act === ACT.SHIELD || v.s.act === ACT.BLOCK) && !h.unblock) {
      block(v.s, dir, sp * 4 * (h.sh ?? 1));
      return;
    }
    const luck = m.luck ? this._luck(a, m) : null;
    if (luck) sp *= luck.mul ?? 1;
    this._damage(a, v, h, m.act, ch, sp, dir, luck);
  },

  // Damage, combo, knockback with DI, hitstun. luck: the outcome the server drew (or null).
  _damage(a, v, h, act, ch, dmg, dir, luck = null) {
    const comboOn = (v.s.act === ACT.HURT && v.s.stun > 0) || v.s.act === ACT.HELD || v.s.act === ACT.DOWN;
    const buffed = this._buffed(a, v);
    dmg *= buffed;
    v.combo = comboOn ? Math.min(255, v.combo + 1) : 1;
    v.pct = Math.min(BRAWL.MAX_PCT, v.pct + dmg);
    this._burn(a, v, luck?.burn ?? h.burn);
    v.lastBy = a;
    v.lastAt = this.time;
    const stale = staleFactor(a.recent, act);
    a.recent[a.recentAt] = act;
    a.recentAt = (a.recentAt + 1) % STALE_N;
    // Opens the cancels of the move that hit, not of one started since (more inputs per tick).
    if (a.s.act === act) confirm(a.s);
    const mult = rage(a.pct) * (0.7 + 0.3 * stale) * (a.buff === BUFF.HAMMER ? ITEMS.HAMMER_KB : 1) * buffed * (luck?.kb ?? 1);
    const VF = this.roster[v.fighter];
    let speed = knockback(h, v.pct, ch, VF.weight, mult);
    if (v.buff === BUFF.WRAP) speed *= ITEMS.WRAP_KB;
    const vm = isAttack(v.s.act) ? VF.moves[v.s.act] : null;
    if (vm && vm.armor && v.s.t >= vm.armor[0] && v.s.t < vm.armor[1] && speed < BRAWL.ARMOR_KB) return; // shrugged off
    this._letGo(v);
    if (luck?.stun) {
      launch(v.s, 0, 0, luck.stun); // a stun instead of a launch
      return;
    }
    this._launch(v, h.ux * dir, h.uy, speed);
  },

  _launch(v, ux, uy, speed) {
    const sp = Math.min(BRAWL.MAX_SPEED, speed);
    applyDI(ux, uy, v.inAx, v.inAy, di);
    launch(v.s, di.ux * sp, di.uy * sp, stunTicks(sp));
  },

  // A grab connects: the grabber holds, the other hangs.
  _grab(a, v) {
    if (v.s.act === ACT.HELD || a.s.act !== ACT.GRAB) return;
    // Grabbed out of hitstun: the combo goes on (the throw adds the hit); otherwise it starts fresh.
    const inCombo = (v.s.act === ACT.HURT && v.s.stun > 0) || v.s.act === ACT.DOWN;
    this._letGo(v);
    holdOn(a.s, Math.min(BRAWL.HOLD_MAX, BRAWL.HOLD_T + v.pct * BRAWL.HOLD_PCT));
    grabbed(v.s);
    confirm(a.s);
    if (!inCombo) v.combo = 0;
    a.holding = v;
    v.heldBy = a;
    v.lastBy = a;
    v.lastAt = this.time;
  },

  // Whoever v was holding, or was held by, is free.
  _letGo(v) {
    if (v.holding) {
      const o = v.holding;
      v.holding = null;
      v.cmd = null;
      o.heldBy = null;
      if (o.s.act === ACT.HELD) release(o.s, o.s.x > v.s.x ? 1 : -1);
    }
    if (v.heldBy) {
      const o = v.heldBy;
      v.heldBy = null;
      o.holding = null;
      if (o.cmd) o.cmd = null; // a command grab: the move just goes on
      else if (o.s.act === ACT.HOLD || isThrow(o.s.act)) release(o.s, o.s.x > v.s.x ? 1 : -1);
    }
  },

  // After the holder stepped: throw at the throw's tick, let go when the hold ran out.
  _holdStep(e) {
    const v = e.holding;
    if (!v) return;
    const s = e.s;
    const F = this.roster[e.fighter];
    if (e.cmd) {
      // A command grab: holds until its strike, or lets go when the move was broken off.
      const m = e.cmd;
      if (s.act === m.act && s.t < m.cmdHit.at) return;
      e.holding = null;
      e.cmd = null;
      v.heldBy = null;
      if (!v.alive) return;
      if (s.act !== m.act) {
        if (v.s.act === ACT.HELD) release(v.s, v.s.x > s.x ? 1 : -1);
        return;
      }
      this._damage(e, v, m.cmdHit, m.act, 0, m.cmdHit.dmg, s.face);
      return;
    }
    if (isThrow(s.act)) {
      const h = F.moves[s.act].hits[0];
      if (s.t < h.f0) return;
      e.holding = null;
      v.heldBy = null;
      if (!v.alive) return;
      const dmg = h.dmg * staleFactor(e.recent, s.act);
      const dir = s.face;
      v.s.x = q(s.x + dir * (h.x < 0 ? -1 : 1) * (F.w + this.roster[v.fighter].w + 0.2));
      this._outOfSolids(v, s);
      this._damage(e, v, h, s.act, 0, dmg, dir);
      return;
    }
    if (s.act !== ACT.HOLD) {
      e.holding = null;
      v.heldBy = null;
      if (v.s.act === ACT.HELD) release(v.s, v.s.x > s.x ? 1 : -1);
    }
  },

  // Someone put next to the holder (state h) may not end up inside a block (the holder
  // rides a lift that dips below the floor): against its side, on the holder's side.
  _outOfSolids(v, h) {
    const s = v.s;
    const F = this.roster[v.fighter];
    for (const b of this.stage.solids) {
      if (s.y >= b.y || s.y + F.h <= b.b || s.x + F.w <= b.x0 || s.x - F.w >= b.x1) continue;
      // Rounded away from the block, on the grid of the state: touching is no overlap.
      if (h.x <= b.x0) s.x = Math.floor((b.x0 - F.w) * 256) / 256;
      else if (h.x >= b.x1) s.x = Math.ceil((b.x1 + F.w) * 256) / 256;
      else s.y = Math.floor((b.b - F.h) * 256) / 256; // the holder hangs under it, a taller one sticks out
    }
  },

  // Is x still on floor or platform `plat` at tick k (as in the physics: half a body may stick out)?
  _onPlat(plat, x, w, k) {
    const { solids, plats } = this.stage;
    if (plat === NONE) return false;
    if (plat < solids.length) return x >= solids[plat].x0 - w * 0.5 && x <= solids[plat].x1 + w * 0.5;
    const p = plats[plat - solids.length];
    return Math.abs(x - platX(p, k)) <= p.hw + w * 0.5;
  },

  // The one held hangs in front of the holder.
  _placeHeld() {
    for (const e of this.ents) {
      const v = e.holding;
      if (!v || !v.alive || v.s.act !== ACT.HELD) continue;
      const s = e.s;
      v.s.x = q(s.x + s.face * (this.roster[e.fighter].w + this.roster[v.fighter].w + 0.15));
      v.s.y = s.y;
      v.s.vx = v.s.vy = 0;
      this._outOfSolids(v, s);
      v.s.plat = this._onPlat(s.plat, v.s.x, this.roster[v.fighter].w, s.k) ? s.plat : NONE;
      v.s.face = -s.face;
    }
  },

  // Mashing out of a grab: a press counts when it is new (a button that was up, or the
  // stick thrown to the other side), and at most one every MASH_GAP ticks: nobody, bot or
  // human, gets out in a handful of ticks.
  _mash(e, buttons, ax) {
    const side = ax > 0.5 ? 1 : ax < -0.5 ? -1 : 0;
    const fresh = (buttons & ~e.mashBtn & 63) !== 0 || (side !== 0 && side === -e.mashSide);
    e.mashBtn = buttons;
    if (side) e.mashSide = side;
    if (e.mashCool > 0) e.mashCool--;
    if (!fresh || e.mashCool > 0) return;
    e.mashCool = BRAWL.MASH_GAP;
    if (e.heldBy && e.heldBy.s.act === ACT.HOLD) e.heldBy.s.hold = Math.max(1, e.heldBy.s.hold - BRAWL.MASH);
  },
};
