// Rammelrand shots on the server: spawning them from a move's frame data, flying
// them (shared flyShot), deciding what they hit (shields, reflectors, counters,
// damage, mines going off, snares holding), and the records for the snapshot:
// a shot is sent when it appears or changes, and an end record when the server
// takes it away; every live shot goes along again in the slow section (once a
// second), and the clients make their list equal to that. Pegs (a fighter's own hook) show up as a shot too.
// Mixed into BrawlGame.prototype; initShots(game) sets up the pool.
//
// Shots are judged against where everyone is now (no rewind): they fly on
// their own, the attacker's view does not matter any more once they are out.
import { ACT, isAttack } from '../../shared/games/brawl-moves.js';
import { SHOT, PLACED, REFLECT } from '../../shared/games/brawl-effects.js';
import { createShot, flyShot, q64, writeShot, writeShotEnd, shotOf } from '../../shared/games/brawl-shots.js';
import { BR, isSafe, block, countered, launch } from '../../shared/physics/brawl.js';
import { BRAWL, BUFF } from '../../shared/games/brawl.js';

export const MAX_SHOTS = 24;
const MINE_BLAST = 1.8; // a mine reaches this many times its radius when it goes off

export function initShots(game) {
  game.shots = Array.from({ length: MAX_SHOTS }, () => ({ ...createShot(), owner: null, queued: false, sent: false }));
  game.shotId = 0;
  game.shotSend = []; // shots to (re)send in the next snapshot
  game.shotEnds = []; // ids the clients know that are gone
  game.shotOut = []; // this snapshot's records: shots, and -1 - id for an end
  game.shotAll = false; // everything again (someone (re)joined, or a slow section)
}

// The box of a body: feet at (x, y), half width w, height h. Does a circle touch it?
function touches(cx, cy, r, x, y, w, h) {
  const nx = cx < x - w ? x - w : cx > x + w ? x + w : cx;
  const ny = cy < y ? y : cy > y + h ? y + h : cy;
  const dx = nx - cx;
  const dy = ny - cy;
  return dx * dx + dy * dy <= r * r;
}

export const shotMethods = {
  // After a fighter stepped: a shot leaves at its move's tick; its peg shows.
  _shotsOf(e, F) {
    const s = e.s;
    if (isAttack(s.act)) {
      const m = F.moves[s.act];
      if (m.shot && s.t === m.shot.at) this._spawnShot(e, m);
    }
    const peg = e.peg;
    if (s.hk && (!peg || !peg.on || peg.x !== q64(s.hx) || peg.y !== q64(s.hy))) {
      if (peg && peg.on) this._endShot(peg);
      e.peg = this._newShot(e, F, this._pegAct(F), SHOT.HOOK, s.hx, s.hy, 0, 0, 255, 0, 0);
    } else if (!s.hk && peg) {
      if (peg.on && peg.owner === e) this._endShot(peg);
      e.peg = null;
    }
  },

  _pegAct(F) {
    for (let a = ACT.POUND; a < F.moves.length; a++) if (F.moves[a]?.hook) return a;
    return ACT.DSPEC;
  },

  _spawnShot(e, m) {
    const P = m.shot;
    const s = e.s;
    let n = 0;
    let oldest = null;
    for (const sh of this.shots) {
      if (!sh.on || sh.owner !== e || sh.act !== m.act) continue;
      n++;
      if (!oldest || sh.age > oldest.age) oldest = sh;
    }
    if (n >= P.max && oldest) this._endShot(oldest);
    const c = s.ch / BR.CHARGE_MAX;
    let vx = P.vx * (1 + P.chargeV * c);
    let vy = P.vy * (1 + P.chargeV * c);
    if (P.aim) {
      // The stick picks the direction; the speed stays.
      const dx = e.inAx;
      const dy = -e.inAy;
      const len = Math.sqrt(dx * dx + dy * dy);
      const sp = Math.sqrt(vx * vx + vy * vy);
      if (len > 0.3) {
        vx = (dx / len) * sp;
        vy = (dy / len) * sp;
      } else vx *= s.face;
    } else vx *= s.face;
    this._newShot(e, this.roster[e.fighter], m.act, P.k, s.x + s.face * P.x, s.y + P.y, vx, vy, P.life, P.bounces, s.ch);
  },

  _newShot(e, F, act, kind, x, y, vx, vy, life, bounces, ch) {
    const sh = this.shots.find((o) => !o.on);
    if (!sh) return null;
    this.shotId = (this.shotId + 1) & 255;
    sh.id = this.shotId;
    sh.slot = e.player.slot;
    sh.fighter = e.fighter;
    sh.act = act;
    sh.kind = kind;
    sh.x = q64(x);
    sh.y = q64(y);
    sh.vx = q64(vx);
    sh.vy = q64(vy);
    sh.life = Math.min(255, life);
    sh.bounces = Math.min(3, bounces);
    sh.ch = Math.min(31, ch);
    sh.rest = 0;
    sh.age = 0;
    sh.on = true;
    sh.owner = e;
    sh.sent = false;
    this._sendShot(sh);
    return sh;
  },

  _sendShot(sh) {
    if (sh.queued) return;
    sh.queued = true;
    this.shotSend.push(sh);
  },

  // Taken away by the server (a hit, a reflector, too many): the clients hear of it.
  _endShot(sh) {
    if (!sh.on) return;
    sh.on = false;
    if (sh.sent) this.shotEnds.push(sh.id);
  },

  // Someone left: their shots and peg go too.
  _dropShots(e) {
    for (const sh of this.shots) if (sh.on && sh.owner === e) this._endShot(sh);
    e.peg = null;
  },

  // Once per PLAY tick, after the fighters moved.
  _stepShots() {
    for (const sh of this.shots) {
      if (!sh.on) continue;
      const P = shotOf(this.roster[sh.fighter].moves[sh.act]);
      if (!flyShot(sh, P, this.stage)) {
        sh.on = false; // ran out or hit a wall: the clients see that themselves
        continue;
      }
      if (sh.kind === SHOT.HOOK || (PLACED(sh.kind) && sh.age < P.arm)) continue;
      this._shotHits(sh, P);
    }
  },

  _shotHits(sh, P) {
    const a = sh.owner;
    for (const o of this.ents) {
      if (o === a || !o.alive || (a.team && o.team === a.team) || o.s.act === ACT.HELD) continue;
      const F = this.roster[o.fighter];
      if (o.safe > 0 || isSafe(o.s, F) || o.buff === BUFF.STAR) continue;
      if (!touches(sh.x, sh.y, P.r, o.s.x, o.s.y, F.w, this._hurtH(o, F))) continue;
      const vm = isAttack(o.s.act) ? F.moves[o.s.act] : null;
      if (vm && vm.reflect && o.s.t >= vm.reflect[0] && o.s.t < vm.reflect[1] && !PLACED(sh.kind)) return this._reflect(sh, o, vm);
      this._endShot(sh);
      if (sh.kind === SHOT.MINE) return this._mine(sh, P);
      const dir = sh.vx !== 0 ? (sh.vx > 0 ? 1 : -1) : o.s.x >= sh.x ? 1 : -1;
      return this._shotOn(a, o, F, vm, P, sh, dir);
    }
    return undefined;
  },

  // What a shot does to o: blocked, countered, held (snare) or a hit.
  _shotOn(a, o, F, vm, P, sh, dir) {
    const dmg = P.dmg * (1 + P.chargeDmg * (sh.ch / BR.CHARGE_MAX));
    if (o.s.act === ACT.SHIELD || o.s.act === ACT.BLOCK) return block(o.s, dir, dmg * 4);
    if (vm && vm.counter && !o.s.hit && o.s.t >= vm.counter[0] && o.s.t < vm.counter[1]) return countered(o.s, vm.counter[1] + 1);
    if (sh.kind === SHOT.SNARE) {
      o.pct = Math.min(BRAWL.MAX_PCT, o.pct + dmg);
      o.lastBy = a;
      o.lastAt = this.time;
      this._letGo(o);
      launch(o.s, 0, 0, P.stun);
      return undefined;
    }
    return this._damage(a, o, P, sh.act, 0, dmg, dir);
  },

  _mine(sh, P) {
    const a = sh.owner;
    const reach = P.r * MINE_BLAST;
    for (const o of this.ents) {
      if (o === a || !o.alive || (a.team && o.team === a.team) || o.s.act === ACT.HELD) continue;
      const F = this.roster[o.fighter];
      if (o.safe > 0 || isSafe(o.s, F) || o.buff === BUFF.STAR) continue;
      if (!touches(sh.x, sh.y, reach, o.s.x, o.s.y, F.w, this._hurtH(o, F))) continue;
      const vm = isAttack(o.s.act) ? F.moves[o.s.act] : null;
      this._shotOn(a, o, F, vm, P, sh, o.s.x >= sh.x ? 1 : -1);
    }
    this.room.emit('boom', { x: Math.round(sh.x * 10) / 10, y: Math.round(sh.y * 10) / 10, s: 1 });
  },

  // A reflector caught it: it flies back, faster, and belongs to o now.
  _reflect(sh, o, vm) {
    const mul = vm.reflectMul ?? REFLECT.MUL;
    sh.owner = o;
    sh.slot = o.player.slot;
    sh.vx = q64(-sh.vx * mul);
    sh.vy = q64(sh.vy * mul);
    if (sh.sent) this.shotEnds.push(sh.id); // the old one is gone, a new one comes
    this.shotId = (this.shotId + 1) & 255;
    sh.id = this.shotId;
    sh.sent = false;
    this._sendShot(sh);
    this.room.emit('reflect', { s: o.player.slot });
  },

  // --- Snapshot -----------------------------------------------------------------------
  beginShots() {
    const out = this.shotOut;
    out.length = 0;
    for (const id of this.shotEnds) out.push(-1 - id);
    this.shotEnds.length = 0;
    const list = this.shotAll ? this.shots : this.shotSend;
    for (const sh of list) {
      if (sh.on && !out.includes(sh)) out.push(sh);
    }
    for (const sh of this.shotSend) sh.queued = false;
    this.shotSend.length = 0;
    this.shotAll = false;
    for (const r of out) if (typeof r !== 'number') r.sent = true;
  },

  // How many records writeShots writes now (0: no shot section).
  shotRecords() {
    let n = 0;
    for (const r of this.shotOut) if (typeof r === 'number' || r.on) n++;
    return Math.min(255, n);
  },

  writeShots(w, n) {
    w.u8(n);
    for (const r of this.shotOut) {
      if (n <= 0) break;
      if (typeof r === 'number') writeShotEnd(w, -1 - r);
      else if (r.on) writeShot(w, r);
      else continue;
      n--;
    }
  },
};
