// Rammelrand (server side): a platform brawl on the edge of a shelf. The
// fighters run the shared deterministic physics (predicted by their owner);
// here the server decides hits (lag compensated: judged against where the
// attacker saw the others, see brawl-hits.js), grabs and throws, damage,
// knockback with DI, stale moves, shields, stage hazards, power-ups
// (brawl-items.js), shots and placed things (brawl-shots.js), the effects only
// the server decides (brawl-effects.js), lives and points.
//
// Bandwidth: platforms and hazards follow from the tick, an attack follows
// from (action, tick) and the frame data, damage and the action are a few
// bytes per fighter, and lives, points, the timer and the choice of fighter
// are only sent once a second or when they change. See shared/games/brawl.js.
import { ArcadeGame } from './arcade.js';
import { LagHistory } from '../lagcomp.js';
import { BotEyes, createBrawlBot, stepBrawlBot } from './brawl-bots.js';
import { hitMethods, MAX_HITS } from './brawl-hits.js';
import { itemMethods } from './brawl-items.js';
import { shotMethods, initShots } from './brawl-shots.js';
import { effectMethods } from './brawl-effects.js';
import { courseMethods, createCourse } from './brawl-course.js';
import { ARCADE_PHASE } from '../../shared/games/arcade.js';
import { ACT, FIGHTERS, isAttack } from '../../shared/games/brawl-fighters.js';
import { BRAWL_STAGES, HAZ, SPAWN_X, RESPAWN_Y, hazardHit, outOfBounds } from '../../shared/maps/brawl-stages.js';
import { NEW_ATTACK, createFighter, placeFighter, stepFighter, block, isSafe } from '../../shared/physics/brawl.js';
import { BRAWL, BUFF, ITEM, STALE_N, knockback, aimToView, writeFighter } from '../../shared/games/brawl.js';

const SLOW_EVERY = 20; // snapshots between two slow sections (1 s)
const NOOP = () => {};
const MODES = { levens: BRAWL.MODE.LIVES, tijd: BRAWL.MODE.TIME, training: BRAWL.MODE.TRAINING };

class BrawlGame extends ArcadeGame {
  constructor(room, settings) {
    super(room, settings, { countdown: BRAWL.PICK_S, endHold: BRAWL.END_S });
    this.course = createCourse(settings, this.rng); // Parcours: three stages in a row (brawl-course.js)
    this.mode = this.course ? this.course.mode : MODES[settings.mode] ?? BRAWL.MODE.LIVES;
    this.training = this.mode === BRAWL.MODE.TRAINING;
    this.lives = this.course ? this.course.lives : Number.isInteger(settings.lives) ? Math.min(9, Math.max(1, settings.lives)) : 3;
    this.limit = this.course ? this.course.limit : this.mode === BRAWL.MODE.TIME ? Math.min(600, Math.max(30, Number(settings.duration) || 180))
      : this.training ? BRAWL.TRAINING_S : BRAWL.LIVES_LIMIT_S;
    this.teams = settings.teams === true && !this.training && !this.course;
    this.items = settings.items !== false;
    const pick = BRAWL_STAGES.findIndex((s) => s.id === settings.stage);
    this.stageNo = this.course ? this.course.plan[0] : pick >= 0 ? pick : Math.floor(this.rng() * BRAWL_STAGES.length);
    this.stage = BRAWL_STAGES[this.stageNo];
    this.tickNo = 0; // = the tick in the snapshot header: the stage clock
    this.endsAt = Infinity;
    this.outs = 0;
    this.item = ITEM.NONE;
    this.lastItem = ITEM.NONE;
    this.itemPad = 0;
    this.itemAt = 0;
    this.itemEnd = 0;
    this.itemLit = false;
    this.history = new LagHistory({ frames: 16, capacity: 8 });
    this.eyes = new BotEyes(); // what bots know of the others
    this.hits = Array.from({ length: MAX_HITS }, () => ({ a: null, v: null, h: null, m: null, ch: 0, dir: 1 }));
    this.hitCount = 0;
    this.snaps = 0;
    this.slowDirty = true;
    this.slowNow = true;
    this.seen = { x: 0, y: 0, z: 0, w: 0 };
    this.roster = FIGHTERS; // tests may swap in their own fighters
    initShots(this);
    this.addPlayers();
  }

  createEntity(player) {
    const e = {
      player, s: createFighter(), fighter: this._freeFighter(), picked: false, team: this.teams ? this._smallTeam() : 0,
      alive: true, respawn: 0, pct: 0, safe: 0, buff: BUFF.NONE, buffT: 0,
      lives: this.lives, kos: 0, falls: 0, out: 0,
      mask: 0, swT: -1, hazCool: 0, lastBy: null, lastAt: -Infinity,
      combo: 0, recent: new Uint8Array(STALE_N), recentAt: 0,
      holding: null, heldBy: null, cmd: null, inAx: 0, inAy: 0, mashSide: 0, mashBtn: 0, mashCool: 0,
      burnN: 0, burnT: 0, burnEvery: 0, burnDmg: 0, burnBy: null, peg: null,
      bot: createBrawlBot(player.botLevel, this.training),
    };
    if (this.course) this.courseJoin(e);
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
    for (let i = 0; i < this.roster.length; i++) {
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
    placeFighter(e.s, this.roster[e.fighter], x, start ? 0 : RESPAWN_Y, x > 0 ? -1 : 1, this.tickNo);
    if (start) e.s.plat = x > 0 ? this.stage.solids.length - 1 : 0;
    e.alive = true;
    e.pct = 0;
    e.safe = start ? 0 : BRAWL.SAFE_T;
    e.buff = BUFF.NONE;
    e.buffT = e.mask = e.hazCool = e.combo = e.burnN = 0;
    e.recent.fill(0);
    e.lastBy = e.burnBy = null;
  }

  onLeave(player) {
    const gone = this.ent(player.id);
    if (gone) {
      this._letGo(gone);
      this._dropShots(gone);
    }
    for (const o of this.ents) {
      if (o.lastBy?.player === player) o.lastBy = null;
      if (o.burnBy?.player === player) o.burnBy = null;
      o.bot.target = null;
    }
    this.eyes.forget(player.slot);
    super.onLeave(player);
    this.slowDirty = true;
  }

  onReconnect(player) {
    super.onReconnect(player);
    this.slowDirty = true;
    this.shotAll = true; // their client lost every shot
  }

  onJoin(player) {
    super.onJoin(player);
    this.shotAll = true;
  }

  onBotTakeover(player) {
    const e = this.ent(player.id);
    if (e) e.bot = createBrawlBot(player.botLevel, this.training);
  }

  // { pick: fighter, ok?: 1 }: choose your fighter during the countdown.
  onAction(player, data) {
    const e = this.ent(player.id);
    if (!e || this.phase !== ARCADE_PHASE.COUNTDOWN || !data || typeof data !== 'object') return;
    if (this.course?.round > 0) return; // the same fighters for the whole course
    const n = data.pick;
    if (!Number.isInteger(n) || n < 0 || n >= this.roster.length) return;
    if (e.fighter !== n) {
      e.fighter = n;
      e.s.jumps = this.roster[n].airJumps; // the fighter was already placed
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
    this.itemAt = this.time + 6;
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
    for (const e of this.ents) if (e.holding) this._holdStep(e);
    this._placeHeld();
    this._stepShots();
    this._fields();
    this._burns();

    this.history.begin(now);
    for (const e of this.ents) {
      if (!e.alive) continue;
      const F = this.roster[e.fighter];
      this.history.add(e.player.slot + 1, e.s.x, e.s.y, e.safe > 0 || isSafe(e.s, F) || e.buff === BUFF.STAR ? 1 : 0, this._hurtH(e, F));
    }
    this.eyes.record(this.ents, this.roster);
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
    const F = this.roster[e.fighter];
    e.inAx = ax;
    e.inAy = ay;
    if (s.act === ACT.HELD) this._mash(e, buttons, ax);
    const ev = stepFighter(s, this.stage, F, ax, ay, buttons);
    if (ev & NEW_ATTACK) {
      e.mask = 0;
      e.swT = -1;
      e.safe = 0; // attacking ends the protection after a fall
    }
    if (isAttack(s.act)) this._swing(e, F.moves[s.act], view);
    this._shotsOf(e, F);
    if (e.holding) this._holdStep(e);
    if (outOfBounds(s.x, s.y)) {
      this._fall(e);
      return;
    }
    const H = this.stage.hazard.type;
    if (e.hazCool === 0 && e.safe === 0 && H !== HAZ.GUSH && H !== HAZ.WIND) this._hazard(e, F);
  }

  _hazard(e, F) {
    const s = e.s;
    if (isSafe(s, F) || e.buff === BUFF.STAR || s.act === ACT.HELD) return;
    const dir = hazardHit(this.stage, s.k, s.x, s.y, F.w, F.h);
    if (!dir) return;
    const H = this.stage.hazard;
    e.hazCool = BRAWL.HAZARD_COOL;
    if (s.act === ACT.SHIELD || s.act === ACT.BLOCK) {
      block(s, dir, H.dmg * 4);
      return;
    }
    e.pct = Math.min(BRAWL.MAX_PCT, e.pct + H.dmg);
    e.combo = 1;
    this._letGo(e);
    this._launch(e, 0.77 * dir, 0.64, knockback({ kb: H.base, kg: H.grow }, e.pct, 0, F.weight));
  }

  // Out of bounds: a life (or a point) lost.
  _fall(e) {
    const by = e.lastBy && e.lastBy !== e && this.time - e.lastAt < BRAWL.CREDIT_S ? e.lastBy : null;
    this._letGo(e);
    e.alive = false;
    e.falls++;
    if (this.mode === BRAWL.MODE.LIVES) e.lives--;
    if (e.lives <= 0) {
      e.out = ++this.outs;
      this._dropShots(e); // out for good: no mine or shot of theirs scores any more
    }
    e.respawn = BRAWL.RESPAWN_T;
    e.lastBy = null;
    if (by) by.kos++;
    this.slowDirty = true;
    const fin = this.mode === BRAWL.MODE.LIVES && e.lives <= 0 && this._decided() ? 1 : 0;
    this.room.emit('ko', { s: e.player.slot, by: by ? by.player.slot : -1, x: Math.round(e.s.x), y: Math.round(e.s.y), out: e.lives <= 0 ? 1 : 0, fin });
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

  // Lives: at most one fighter (or one team) left.
  _decided() {
    let left = 0;
    let teams = 0;
    for (const e of this.ents) {
      if (e.lives <= 0) continue;
      left++;
      teams |= e.team;
    }
    return left <= 1 || (this.teams && teams !== 3);
  }

  _checkEnd() {
    if (this.time >= this.endsAt) return this._over();
    if (this.mode !== BRAWL.MODE.LIVES) return undefined;
    if (this._decided()) return this._over();
    let human = false;
    for (const e of this.ents) if (e.lives > 0 && !e.player.isBot) human = true;
    if (!human && this.outs && this.endsAt > this.time + BRAWL.BOTS_ONLY_S) {
      this.endsAt = this.time + BRAWL.BOTS_ONLY_S;
      this.slowDirty = true;
    }
    return undefined;
  }

  // The match (or, on a course, this round) is over.
  _over() {
    return this.course ? this.courseRoundOver() : this.finish();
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
    // Every live shot along once a second: whoever missed a record (a slow connection, a new
    // spectator, a sleeping tab) is right again. Only in PLAY: the server's shots stand still after it.
    if (this.slowNow && this.phase === ARCADE_PHASE.PLAY) this.shotAll = true;
    this.beginShots();
    if (this.course && this.slowNow) this.courseStand();
  }

  snapshot(w, viewer = null) {
    const slow = this.slowNow;
    const n = Math.min(7, this.ents.length);
    const shots = this.shotRecords();
    w.u8(this.phase | (slow ? 4 : 0) | (this.item ? 8 : 0) | (n << 4) | (shots ? 128 : 0));
    if (this.item) w.u8(this.item | (this.itemPad << 3) | (this.itemLit ? 64 : 0));
    for (let i = 0; i < n; i++) {
      const e = this.ents[i];
      writeFighter(w, e, this.tickNo, e.player === viewer ? e.queue.ackSeq : -1);
    }
    if (shots) this.writeShots(w, shots);
    if (!slow) return;
    const left = this.phase === ARCADE_PHASE.PLAY ? this.endsAt - this.time : this.phaseEnd - this.time;
    w.u16(Math.min(65535, Math.max(0, Math.round(left * 10)))).u8(this.stageNo | ((this.course ? BRAWL.MODE.COURSE : this.mode) << 3));
    for (let i = 0; i < n; i++) {
      const e = this.ents[i];
      w.u8(e.player.slot | (e.team << 3)).u8(e.fighter | (Math.min(15, Math.max(0, e.lives)) << 4));
      w.i8(Math.max(-127, Math.min(127, this._score(e))));
    }
    if (this.course) this.writeCourseSlow(w, n);
  }

  // Lives: points = others knocked off. Time and training: minus your own falls.
  _score(e) {
    return this.mode === BRAWL.MODE.LIVES ? e.kos : e.kos - e.falls;
  }

  _order = (a, b) => {
    if (this.mode !== BRAWL.MODE.LIVES) return b.kos - b.falls - (a.kos - a.falls) || b.kos - a.kos || a.pct - b.pct;
    return b.lives - a.lives || b.out - a.out || a.pct - b.pct || b.kos - a.kos;
  };

  results() {
    if (this.course) return this.courseResults();
    const time = this.mode !== BRAWL.MODE.LIVES;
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
      ...(this.teams ? [e.team === 1 ? 'Rood' : 'Blauw'] : []), this.roster[e.fighter].name, ...(time ? [this._score(e)] : [Math.max(0, e.lives)]), e.kos, e.falls,
    ]);
    if (ranks) rows.forEach((r, i) => { r.rank = ranks[i]; });
    return {
      title: this.training ? 'Training Rammelrand' : 'Uitslag Rammelrand',
      columns: [...(this.teams ? ['Team'] : []), 'Vechter', time ? 'Punten' : 'Levens', 'Eraf geslagen', 'Gevallen'],
      rows,
      ...(this.training ? { practice: true } : {}), // no tournament win or points for practice
    };
  }
}
Object.assign(BrawlGame.prototype, hitMethods, itemMethods, shotMethods, effectMethods, courseMethods);

export default {
  id: 'brawl',
  realtime: true,
  create: (room, settings) => new BrawlGame(room, settings),
};
