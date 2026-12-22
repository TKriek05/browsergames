// Rammelrand (server side): a platform brawl on the edge of a shelf. The
// fighters run the shared deterministic physics (predicted by their owner);
// here the server decides hits (lag compensated: judged against where the
// attacker saw the others), damage, knockback, shields, stage hazards,
// power-ups, lives and points.
//
// Bandwidth: platforms and hazards follow from the tick, damage and actions
// are a few bits per fighter, and lives, points, the timer and the choice of
// fighter are only sent once a second or when they change. See shared/games/brawl.js.
import { ArcadeGame } from './arcade.js';
import { LagHistory } from '../lagcomp.js';
import { BotEyes, createBrawlBot, stepBrawlBot } from './brawl-bots.js';
import { ARCADE_PHASE } from '../../shared/games/arcade.js';
import { ACT, FIGHTERS, isAttack } from '../../shared/games/brawl-fighters.js';
import { BRAWL_STAGES, HAZ, SPAWN_X, RESPAWN_Y, hazardHit, outOfBounds } from '../../shared/maps/brawl-stages.js';
import { EV, createFighter, placeFighter, stepFighter, launch, block, isSafe } from '../../shared/physics/brawl.js';
import {
  BRAWL, ITEM, ITEMS, knockback, chargeDamage, stunTicks, moveHits, aimToView, writeFighter,
} from '../../shared/games/brawl.js';

const SLOW_EVERY = 20; // snapshots between two slow sections (1 s)
const MAX_HITS = 48; // hits waiting to be applied in one tick
const NEW_ATTACK = EV.SWING | EV.SMASH | EV.POUND;
const NOOP = () => {};

class BrawlGame extends ArcadeGame {
  constructor(room, settings) {
    super(room, settings, { countdown: BRAWL.PICK_S, endHold: BRAWL.END_S });
    this.mode = settings.mode === 'tijd' ? BRAWL.MODE.TIME : BRAWL.MODE.LIVES;
    this.lives = Number.isInteger(settings.lives) ? Math.min(9, Math.max(1, settings.lives)) : 3;
    this.limit = this.mode === BRAWL.MODE.TIME ? Math.min(600, Math.max(30, Number(settings.duration) || 180)) : BRAWL.LIVES_LIMIT_S;
    this.teams = settings.teams === true;
    this.items = settings.items !== false;
    const pick = BRAWL_STAGES.findIndex((s) => s.id === settings.stage);
    this.stageNo = pick >= 0 ? pick : Math.floor(this.rng() * BRAWL_STAGES.length);
    this.stage = BRAWL_STAGES[this.stageNo];
    this.tickNo = 0; // = the tick in the snapshot header: the stage clock
    this.endsAt = Infinity;
    this.outs = 0;
    this.item = ITEM.NONE;
    this.itemPad = 0;
    this.itemAt = 0;
    this.history = new LagHistory({ frames: 16, capacity: 8 });
    this.eyes = new BotEyes(); // what bots know of the others
    this.hits = Array.from({ length: MAX_HITS }, () => ({ a: null, v: null, m: null, ch: 0 }));
    this.hitCount = 0;
    this.snaps = 0;
    this.slowDirty = true;
    this.slowNow = true;
    this.seen = { x: 0, y: 0, z: 0 };
    this.addPlayers();
  }

  createEntity(player) {
    const e = {
      player, s: createFighter(), fighter: this._freeFighter(), picked: false, team: this.teams ? this._smallTeam() : 0,
      alive: true, respawn: 0, pct: 0, safe: 0, strong: 0, armour: 0,
      lives: this.lives, kos: 0, falls: 0, out: 0,
      mask: 0, hazCool: 0, lastBy: null, lastAt: -Infinity, lag: 0,
      bot: createBrawlBot(player.botLevel),
    };
    if (this.phase === ARCADE_PHASE.PLAY && this.mode === BRAWL.MODE.LIVES) {
      // A late joiner gets no more lives than whoever has the fewest left.
      for (const o of this.ents) if (o.lives > 0) e.lives = Math.min(e.lives, o.lives);
    }
    this._place(e, this.ents.length, this.phase === ARCADE_PHASE.COUNTDOWN);
    this.slowDirty = true;
    return e;
  }

  // The fighter that is used the least so far (a random one of those).
  _freeFighter() {
    let best = 0;
    let bestN = Infinity;
    for (let i = 0; i < FIGHTERS.length; i++) {
      let n = this.rng() * 0.5;
      for (const o of this.ents) if (o.fighter === i) n++;
      if (n < bestN) {
        bestN = n;
        best = i;
      }
    }
    return best;
  }

  _smallTeam() {
    let d = 0;
    for (const o of this.ents) d += o.team === 1 ? 1 : -1;
    return d <= 0 ? 1 : 2;
  }

  _place(e, n, start) {
    const x = SPAWN_X[n % SPAWN_X.length];
    placeFighter(e.s, FIGHTERS[e.fighter], x, start ? 0 : RESPAWN_Y, x > 0 ? -1 : 1, this.tickNo);
    if (start) e.s.plat = x > 0 ? this.stage.solids.length - 1 : 0;
    e.alive = true;
    e.pct = 0;
    e.safe = start ? 0 : BRAWL.SAFE_T;
    e.strong = e.armour = e.mask = e.hazCool = 0;
    e.lastBy = null;
  }

  onLeave(player) {
    for (const o of this.ents) {
      if (o.lastBy?.player === player) o.lastBy = null;
      o.bot.target = null;
    }
    this.eyes.forget(player.slot);
    super.onLeave(player);
    this.slowDirty = true;
  }

  onReconnect(player) {
    super.onReconnect(player);
    this.slowDirty = true;
  }

  onBotTakeover(player) {
    const e = this.ent(player.id);
    if (e) e.bot = createBrawlBot(player.botLevel);
  }

  // { pick: fighter, ok?: 1 }: choose your fighter during the countdown.
  onAction(player, data) {
    const e = this.ent(player.id);
    if (!e || this.phase !== ARCADE_PHASE.COUNTDOWN || !data || typeof data !== 'object') return;
    const n = data.pick;
    if (!Number.isInteger(n) || n < 0 || n >= FIGHTERS.length) return;
    if (e.fighter !== n) {
      e.fighter = n;
      e.s.jumps = FIGHTERS[n].airJumps; // the fighter was already placed
      this.slowDirty = true;
    }
    if (data.ok !== 1) return;
    e.picked = true;
    for (const o of this.ents) if (!o.player.isBot && o.player.connected && !o.picked) return;
    if (this.phaseEnd > this.time + 3) {
      this.phaseEnd = this.time + 3;
      this.slowDirty = true;
    }
  }

  onStart() {
    this.endsAt = this.time + this.limit;
    this.itemAt = this.time + ITEMS.FIRST_S;
    for (const e of this.ents) e.s.k = this.tickNo;
  }

  tick(dt) {
    this.tickNo++;
    const before = this.phase;
    super.tick(dt);
    if (this.phase === ARCADE_PHASE.COUNTDOWN) for (const e of this.ents) e.s.k = this.tickNo;
    if (this.phase !== before) this.slowDirty = true;
  }

  // ---------------------------------------------------------------------------
  // One PLAY tick
  // ---------------------------------------------------------------------------
  step() {
    const now = this.room.now();
    this._now = now;
    for (const e of this.ents) {
      if (!e.alive) {
        if (!e.player.isBot) this.eachInput(e, NOOP);
        if (e.lives > 0 && --e.respawn <= 0) this._respawn(e);
        continue;
      }
      if (e.safe > 0) e.safe--;
      if (e.strong > 0) e.strong--;
      if (e.armour > 0) e.armour--;
      if (e.hazCool > 0) e.hazCool--;
      if (e.player.isBot) {
        const b = stepBrawlBot(e, this);
        this._step(e, b.ax, b.ay, b.buttons, now);
      } else {
        this._cur = e;
        this.eachInput(e, this._applyInput);
        // Stalled (hidden tab, bad network): the world does not wait.
        for (let n = 0; n < 2 && e.alive && e.s.k < this.tickNo - BRAWL.MAX_BEHIND; n++) this._step(e, 0, 0, 0, now);
      }
    }
    // All hits of this tick at once, so two fighters can trade blows.
    for (let i = 0; i < this.hitCount; i++) this._hit(this.hits[i]);
    this.hitCount = 0;

    this.history.begin(now);
    for (const e of this.ents) {
      if (e.alive) this.history.add(e.player.slot + 1, e.s.x, e.s.y, e.safe > 0 || isSafe(e.s) ? 1 : 0);
    }
    this.eyes.record(this.ents);
    this._items();
    this._checkEnd();
  }

  // One queued input of a human (a bound field: no closures per tick). Its
  // own clock may never run ahead of the server's.
  _applyInput = (inp) => {
    const e = this._cur;
    if (!e.alive || e.s.k >= this.tickNo + 2) return;
    this._step(e, inp.ax, inp.ay, inp.buttons, this.history.clampTime(aimToView(inp.aim, this._now), this._now));
  };

  _step(e, ax, ay, buttons, view) {
    if (!e.alive) return;
    const s = e.s;
    const F = FIGHTERS[e.fighter];
    const ev = stepFighter(s, this.stage, F, ax, ay, buttons);
    if (ev & NEW_ATTACK) {
      e.mask = 0;
      e.safe = 0; // attacking ends the protection after a fall
    }
    if (isAttack(s.act)) this._swing(e, F.moves[s.act], view);
    if (outOfBounds(s.x, s.y)) {
      this._fall(e);
      return;
    }
    if (e.hazCool === 0 && e.safe === 0 && this.stage.hazard.type !== HAZ.GUSH) this._hazard(e, F);
  }

  // Is this attack touching someone, where the attacker saw them?
  _swing(e, m, view) {
    const s = e.s;
    if (s.t < m.start || s.t >= m.end) return;
    for (const o of this.ents) {
      if (o === e || !o.alive || (e.team && o.team === e.team)) continue;
      const bit = 1 << o.player.slot;
      if (e.mask & bit || !this.history.positionAt(o.player.slot + 1, view, this.seen)) continue;
      if (this.seen.z > 0 || !moveHits(m, s.x, s.y, s.face, this.seen.x, this.seen.y, FIGHTERS[o.fighter])) continue;
      if (this.hitCount >= MAX_HITS) return;
      e.mask |= bit;
      const h = this.hits[this.hitCount++];
      h.a = e;
      h.v = o;
      h.m = m;
      h.ch = s.ch;
    }
  }

  _hit(h) {
    const { a, v, m } = h;
    h.a = h.v = null;
    if (!v.alive || v.safe > 0 || isSafe(v.s)) return;
    const side = v.s.x - a.s.x;
    const dir = m.both && side !== 0 ? (side > 0 ? 1 : -1) : a.s.face;
    const dmg = chargeDamage(m.dmg, h.ch);
    if (v.s.act === ACT.SHIELD || v.s.act === ACT.BLOCK) {
      block(v.s, dir, dmg * 4);
      return;
    }
    v.pct = Math.min(BRAWL.MAX_PCT, v.pct + dmg);
    v.lastBy = a;
    v.lastAt = this.time;
    this._launch(v, m.ux * dir, m.uy, knockback(m, v.pct, h.ch, FIGHTERS[v.fighter].weight) * (a.strong > 0 ? ITEMS.SPRING_KB : 1));
  }

  _launch(v, ux, uy, speed) {
    const sp = Math.min(110, v.armour > 0 ? speed * ITEMS.WRAP_KB : speed);
    launch(v.s, ux * sp, uy * sp, stunTicks(sp));
  }

  _hazard(e, F) {
    const s = e.s;
    if (isSafe(s)) return;
    const dir = hazardHit(this.stage, s.k, s.x, s.y, F.w, F.h);
    if (!dir) return;
    const H = this.stage.hazard;
    e.hazCool = BRAWL.HAZARD_COOL;
    if (s.act === ACT.SHIELD || s.act === ACT.BLOCK) {
      block(s, dir, H.dmg * 4);
      return;
    }
    e.pct = Math.min(BRAWL.MAX_PCT, e.pct + H.dmg);
    this._launch(e, 0.77 * dir, 0.64, knockback(H, e.pct, 0, F.weight));
  }

  // Out of bounds: a life (or a point) lost.
  _fall(e) {
    const by = e.lastBy && e.lastBy !== e && this.time - e.lastAt < BRAWL.CREDIT_S ? e.lastBy : null;
    e.alive = false;
    e.falls++;
    if (this.mode === BRAWL.MODE.LIVES) e.lives--;
    if (e.lives <= 0) e.out = ++this.outs;
    e.respawn = BRAWL.RESPAWN_T;
    e.lastBy = null;
    if (by) by.kos++;
    this.slowDirty = true;
    this.room.emit('ko', { s: e.player.slot, by: by ? by.player.slot : -1, x: Math.round(e.s.x), y: Math.round(e.s.y), out: e.lives <= 0 ? 1 : 0 });
  }

  // Back above the spawn that is farthest from the others.
  _respawn(e) {
    let best = 0;
    let bestD = -1;
    for (let i = 0; i < 4; i++) {
      let d = Infinity;
      for (const o of this.ents) if (o !== e && o.alive) d = Math.min(d, Math.abs(o.s.x - SPAWN_X[i]));
      if (d > bestD) {
        bestD = d;
        best = i;
      }
    }
    this._place(e, best, false);
  }

  // --- Power-ups: one at a time, on a fixed spot of the stage.
  _items() {
    if (!this.items || this.time < this.itemAt) return;
    if (this.item === ITEM.NONE) {
      this.item = 1 + Math.floor(this.rng() * 3);
      this.itemPad = Math.floor(this.rng() * this.stage.pads.length);
      this.itemAt = this.time;
      this.itemEnd = this.time + ITEMS.STAY_S;
      return;
    }
    const p = this.stage.pads[this.itemPad];
    for (const e of this.ents) {
      if (!e.alive || e.s.act === ACT.HURT) continue;
      const dx = e.s.x - p.x;
      const dy = e.s.y - p.y;
      if (dx * dx > ITEMS.R * ITEMS.R || dy < -1.5 || dy > 1.2) continue;
      if (this.item === ITEM.TAPE) e.pct = Math.max(0, e.pct - ITEMS.TAPE_HEAL);
      else if (this.item === ITEM.SPRING) e.strong = ITEMS.BUFF_T;
      else e.armour = ITEMS.BUFF_T;
      this.room.emit('item', { s: e.player.slot, i: this.item });
      this._clearItem();
      return;
    }
    if (this.time >= this.itemEnd) this._clearItem();
  }

  _clearItem() {
    this.item = ITEM.NONE;
    this.itemAt = this.time + ITEMS.EVERY_S;
  }

  _checkEnd() {
    if (this.time >= this.endsAt) return this.finish();
    if (this.mode !== BRAWL.MODE.LIVES) return undefined;
    let left = 0;
    let teams = 0;
    let human = false;
    for (const e of this.ents) {
      if (e.lives <= 0) continue;
      left++;
      teams |= e.team;
      if (!e.player.isBot) human = true;
    }
    if (left <= 1 || (this.teams && teams !== 3)) return this.finish();
    if (!human && this.outs && this.endsAt > this.time + BRAWL.BOTS_ONLY_S) {
      this.endsAt = this.time + BRAWL.BOTS_ONLY_S;
      this.slowDirty = true;
    }
    return undefined;
  }

  // ---------------------------------------------------------------------------
  // Snapshot + results
  // ---------------------------------------------------------------------------
  // A living human gets their own full state; bots, spectators and the fallen share one.
  viewOf(player) {
    const e = player.isBot ? null : this.ent(player.id);
    return e && e.alive ? player : null;
  }

  beginSnapshot() {
    this.slowNow = this.slowDirty || this.snaps % SLOW_EVERY === 0;
    this.slowDirty = false;
    this.snaps++;
  }

  snapshot(w, viewer = null) {
    const slow = this.slowNow;
    const n = this.ents.length;
    w.u8(this.phase | (slow ? 4 : 0) | (this.item ? 8 : 0) | (n << 4));
    if (this.item) w.u8(this.item | (this.itemPad << 4));
    for (const e of this.ents) writeFighter(w, e, this.tickNo, e.player === viewer ? e.queue.ackSeq : -1);
    if (!slow) return;
    const left = this.phase === ARCADE_PHASE.PLAY ? this.endsAt - this.time : this.phaseEnd - this.time;
    w.u16(Math.min(65535, Math.max(0, Math.round(left * 10)))).u8(this.stageNo | (this.mode << 2));
    for (const e of this.ents) {
      w.u8(e.player.slot | (e.fighter << 3) | (e.team << 5)).u8(Math.max(0, e.lives));
      w.i8(Math.max(-127, Math.min(127, this._score(e))));
    }
  }

  // Lives: points = others knocked off. Time: minus your own falls.
  _score(e) {
    return this.mode === BRAWL.MODE.TIME ? e.kos - e.falls : e.kos;
  }

  _order = (a, b) => {
    if (this.mode === BRAWL.MODE.TIME) return b.kos - b.falls - (a.kos - a.falls) || b.kos - a.kos || a.pct - b.pct;
    return b.lives - a.lives || b.out - a.out || a.pct - b.pct || b.kos - a.kos;
  };

  results() {
    const time = this.mode === BRAWL.MODE.TIME;
    const sorted = [...this.ents].sort(this._order);
    let ranks = null;
    if (this.teams) {
      // The team with the most lives (or points) left; a tie goes to the best fighter's team.
      const total = [0, 0, 0];
      for (const e of this.ents) total[e.team] += time ? this._score(e) : e.lives;
      const win = total[1] === total[2] ? sorted[0]?.team : total[1] > total[2] ? 1 : 2;
      sorted.sort((a, b) => (b.team === win) - (a.team === win));
      const size = sorted.filter((e) => e.team === win).length;
      ranks = sorted.map((e) => (e.team === win ? 1 : size + 1));
    }
    const rows = this.rows(sorted, (e) => [
      ...(this.teams ? [e.team === 1 ? 'Rood' : 'Blauw'] : []), FIGHTERS[e.fighter].name, ...(time ? [this._score(e)] : [Math.max(0, e.lives)]), e.kos, e.falls,
    ]);
    if (ranks) rows.forEach((r, i) => { r.rank = ranks[i]; });
    return {
      title: 'Uitslag Rammelrand',
      columns: [...(this.teams ? ['Team'] : []), 'Vechter', time ? 'Punten' : 'Levens', 'Eraf geslagen', 'Gevallen'],
      rows,
    };
  }
}

export default {
  id: 'brawl',
  realtime: true,
  create: (room, settings) => new BrawlGame(room, settings),
};
