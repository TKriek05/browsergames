// Luchtgevecht (server side): propeller planes over an archipelago. Planes
// fly with the shared deterministic physics (predicted by their owner),
// machine-gun bullets are judged with lag compensation, rockets lock on and
// home in. Modes: most kills in the time, first to KILL_GOAL, or 3 lives.
//
// Bandwidth: the snapshot carries the plane states quantized (u16 position,
// u16 heading index, u8 speed), new shots once as compact records, rockets
// and, once a second or when it changes, the scores and the map seed. The
// islands themselves are rebuilt from the seed on the client.
import { ArcadeGame } from './arcade.js';
import { LagHistory } from '../lagcomp.js';
import { ShotPool, RocketPool } from './dogfight-shots.js';
import { createDogBot, stepDogBot } from './dogfight-bots.js';
import { ARCADE_PHASE } from '../../shared/games/arcade.js';
import { BTN } from '../../shared/messages.js';
import { INPUT_CREDIT_MAX } from '../../shared/constants.js';
import {
  createPlaneState, stepPlane, isRolling, STEP, DIR_X, DIR_Y, PLANE,
} from '../../shared/physics/dogfight.js';
import {
  DOG_RULES as R, DOG_MODE, DOG_FLAG, ISLAND_COUNTS, makeIslands, obstaclesOf, spawnPoints,
  aimToViewTime, clearLine, speedToU8, modeOf,
} from '../../shared/games/dogfight.js';

// Tuning
const COUNTDOWN_S = 3;
const END_HOLD_S = 3.5;
const LATE_JOIN_S = 1.5;
const SLOW_EVERY = 20; // snapshots between two score/seed sections (1 s)
const SPAWN_CLEAR = 140; // a spawn this close to an enemy is avoided
const NOOP = () => {};

class DogfightGame extends ArcadeGame {
  constructor(room, settings) {
    super(room, settings, { countdown: COUNTDOWN_S, endHold: END_HOLD_S });
    this.mode = modeOf(settings.mode);
    this.duration = settings.duration ?? 180;
    this.seed = settings.mapSeed ?? Math.floor(this.rng() * 65536);
    this.islands = makeIslands(this.seed, ISLAND_COUNTS[settings.islands] ?? ISLAND_COUNTS.normaal);
    this.obstacles = obstaclesOf(this.islands);
    this.spawns = spawnPoints();
    this.history = new LagHistory({ frames: 16, capacity: 8 });
    this.shots = new ShotPool();
    this.rockets = new RocketPool();
    this.tickNo = 0;
    this.snaps = 0;
    this.scoresDirty = true;
    this.endsAt = Infinity;
    this.addPlayers();
  }

  createEntity(player) {
    const e = {
      s: createPlaneState(),
      alive: false, hp: R.HP, respawn: 0, shield: 0, lives: R.LIVES,
      kills: 0, deaths: 0, lastHitBy: null, lastHitAt: -Infinity,
      lag: 0, inAx: 0, inAy: 0, inBtn: 0, owed: 0, lockTarget: null, lockTicks: 0, rocketCd: 0,
      bot: createDogBot(),
    };
    if (this.phase === ARCADE_PHASE.PLAY) e.respawn = LATE_JOIN_S;
    else if (this.spawns) {
      e.player = player; // _place needs the slot
      this._place(e, this.spawns[this.ents.length % this.spawns.length]);
    }
    this.scoresDirty = true;
    return e;
  }

  onLeave(player) {
    const e = this.ent(player.id);
    if (e) {
      this.rockets.drop(e);
      for (const o of this.ents) if (o.lockTarget === e) { o.lockTarget = null; o.lockTicks = 0; }
      for (const o of this.ents) {
        if (o.lastHitBy === e) o.lastHitBy = null;
        if (o.bot.target === e) o.bot.target = null;
      }
    }
    super.onLeave(player);
    this.scoresDirty = true;
  }

  onStart() {
    this.endsAt = this.time + this.duration;
  }

  _place(e, sp) {
    const s = e.s;
    s.x = Math.round(sp.x * 32) / 32;
    s.y = Math.round(sp.y * 32) / 32;
    s.h = sp.h;
    s.v = PLANE.V_CRUISE;
    s.gun = 0;
    s.roll = 0;
    s.rdir = 0;
    e.alive = true;
    e.hp = R.HP;
    e.respawn = 0;
    e.shield = R.SPAWN_SHIELD_S;
    e.lastHitBy = null;
    e.lockTarget = null;
    e.lockTicks = 0;
    e.rocketCd = 2;
    e.owed = 0;
  }

  // The spawn farthest from every living enemy (and free of them).
  _respawn(e) {
    let best = this.spawns[0];
    let bestD = -1;
    for (const sp of this.spawns) {
      let d = Infinity;
      for (const o of this.ents) {
        if (o === e || !o.alive) continue;
        const dx = o.s.x - sp.x;
        const dy = o.s.y - sp.y;
        d = Math.min(d, Math.sqrt(dx * dx + dy * dy));
      }
      if (d > bestD) { bestD = d; best = sp; }
    }
    this._place(e, best);
    this.room.emit('spawn', { s: e.player.slot, far: bestD > SPAWN_CLEAR ? 1 : 0 });
  }

  // ---------------------------------------------------------------------------
  // One PLAY tick
  // ---------------------------------------------------------------------------
  step(dt) {
    this.tickNo++;
    const now = this.room.now();
    for (const e of this.ents) {
      if (e.shield > 0) e.shield = Math.max(0, e.shield - dt);
      if (e.rocketCd > 0) e.rocketCd = Math.max(0, e.rocketCd - dt);
      if (!e.alive) {
        if (!e.player.isBot) this.eachInput(e, NOOP);
        if (this.mode === DOG_MODE.LIVES && e.lives <= 0) continue;
        e.respawn -= dt;
        if (e.respawn <= 0) this._respawn(e);
        continue;
      }
      if (e.player.isBot) {
        e.lag = 0;
        const b = stepDogBot(e, this, dt, this.rng);
        this._fly(e, b.ax, b.ay, b.buttons);
      } else {
        this._cur = e;
        this._now = now;
        if (this.eachInput(e, this._applyInput) === 0 && e.alive) {
          // No input this tick (packet late or lost): a plane never stops, so
          // it flies on with the last input. The next real input repays it
          // (see _applyInput), so a late client gains no extra steps.
          if (e.owed < INPUT_CREDIT_MAX) e.owed++;
          this._fly(e, e.inAx, e.inAy, e.inBtn & ~BTN.X);
        }
      }
    }

    // Record where everyone is now (for the shots of the next ticks).
    this.history.begin(now);
    for (const e of this.ents) if (e.alive) this.history.add(e.player.slot + 1, e.s.x, e.s.y, this._isSafe(e) ? 1 : 0);

    this.shots.step(dt, now, this.ents, this.history, this._onBullet, this._isSafe);
    this.rockets.step(dt, this.obstacles, this._onRocket);
    this._locks();
    this._checkEnd();
  }

  // One queued human input (a bound field, so the tick allocates no closures).
  _applyInput = (inp) => {
    const e = this._cur;
    if (!e.alive) return;
    const view = this.history.clampTime(aimToViewTime(inp.aim, this._now), this._now);
    e.lag = this._now - view;
    e.inAx = inp.ax;
    e.inAy = inp.ay;
    e.inBtn = inp.buttons;
    if (e.owed > 0) {
      // Already flown by a stand-in step: only a rocket press still counts.
      e.owed--;
      if (inp.buttons & BTN.X) this._rocket(e);
      return;
    }
    this._fly(e, inp.ax, inp.ay, inp.buttons);
  };

  // Rolling planes and fresh spawns cannot be hit by bullets.
  _isSafe = (e) => e.shield > 0 || isRolling(e.s);

  _fly(e, ax, ay, buttons) {
    const out = stepPlane(e.s, ax, ay, buttons, this.obstacles);
    if (out & STEP.FIRED) this.shots.fire(e, this.tickNo, this.obstacles);
    if (out & STEP.CRASH && e.shield <= 0) {
      const by = e.lastHitBy && this.time - e.lastHitAt < R.ASSIST_S ? e.lastHitBy : null;
      this._down(e, by, 'c');
      return;
    }
    if (buttons & BTN.X) this._rocket(e);
  }

  _rocket(e) {
    if (e.rocketCd > 0 || !e.lockTarget || e.lockTicks < R.LOCK_TICKS) return;
    if (this.rockets.launch(e, e.lockTarget)) {
      e.rocketCd = R.ROCKET_COOLDOWN_S;
      this.room.emit('rocket', { s: e.player.slot, t: e.lockTarget.player.slot });
      e.lockTicks = 0;
    }
  }

  _onBullet = (target, shooterSlot) => {
    let by = null;
    for (const o of this.ents) if (o.player.slot === shooterSlot) by = o;
    this._damage(target, by, R.BULLET_DAMAGE, 'g');
  };

  _onRocket = (r, hit) => {
    this.room.emit('rx', { x: Math.round(r.x), y: Math.round(r.y) });
    if (hit) this._damage(hit, r.owner, R.ROCKET_DAMAGE, 'r');
  };

  _damage(e, by, amount, how) {
    if (!e.alive || e.shield > 0) return;
    e.hp -= amount;
    if (by && by !== e) {
      e.lastHitBy = by;
      e.lastHitAt = this.time;
    }
    if (e.hp <= 0) this._down(e, by, how);
  }

  _down(e, by, how) {
    e.alive = false;
    e.hp = 0;
    e.deaths++;
    e.respawn = R.RESPAWN_S;
    if (this.mode === DOG_MODE.LIVES) e.lives = Math.max(0, e.lives - 1);
    if (by && by !== e && this.ents.includes(by)) by.kills++;
    e.lockTarget = null;
    e.lockTicks = 0;
    this.scoresDirty = true;
    this.room.emit('down', {
      s: e.player.slot, by: by && by !== e ? by.player.slot : -1, how,
      x: Math.round(e.s.x), y: Math.round(e.s.y), h: e.s.h,
    });
  }

  // Lock-on: the enemy closest to the nose inside the cone, in range and in sight.
  _locks() {
    for (const e of this.ents) {
      if (!e.alive) { e.lockTarget = null; e.lockTicks = 0; continue; }
      const s = e.s;
      const hx = DIR_X[s.h];
      const hy = DIR_Y[s.h];
      let best = null;
      let bestCos = R.LOCK_COS;
      for (const o of this.ents) {
        if (o === e || !o.alive || o.shield > 0) continue;
        const dx = o.s.x - s.x;
        const dy = o.s.y - s.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > R.LOCK_RANGE * R.LOCK_RANGE || d2 < 1) continue;
        const c = (dx * hx + dy * hy) / Math.sqrt(d2);
        if (c > bestCos && clearLine(s.x, s.y, o.s.x, o.s.y, this.obstacles)) { bestCos = c; best = o; }
      }
      if (best && best === e.lockTarget) e.lockTicks = Math.min(R.LOCK_TICKS, e.lockTicks + 1);
      else {
        e.lockTarget = best;
        e.lockTicks = best ? 1 : 0;
      }
    }
  }

  _checkEnd() {
    if (this.time >= this.endsAt) return this.finish();
    if (this.mode === DOG_MODE.KILLS) {
      for (const e of this.ents) if (e.kills >= R.KILL_GOAL) return this.finish();
    } else if (this.mode === DOG_MODE.LIVES && this.ents.length > 1) {
      let left = 0;
      for (const e of this.ents) if (e.alive || e.lives > 0) left++;
      if (left <= 1) this.finish();
    }
  }

  // ---------------------------------------------------------------------------
  // Snapshot + results
  // ---------------------------------------------------------------------------
  // Body (after the 14-byte header), decoded in public/games/dogfight/net.js:
  // u8 phase, u16 seconds left × 10, u8 mode, u8 n | 0x80 when the slow section follows,
  // n × [u8 slot | flags, (humans:) u16 ack,
  //      alive: u16 x*32, u16 y*32, u16 heading | gun << 12 | 0x8000 when a lock byte follows,
  //             u8 speed, u8 roll | rdir << 7, u8 hp, (lock:) u8 (target+1) << 5 | ticks
  //      down:  u8 respawn × 10]
  // shots (ShotPool.write), rockets (RocketPool.write)
  // slow: u16 seed, u8 island count, n × [u8 kills, u8 deaths, u8 lives]
  snapshot(w) {
    const playing = this.phase === ARCADE_PHASE.PLAY;
    const left = playing ? this.endsAt - this.time : this.phaseEnd - this.time;
    w.u8(this.phase).u16(Math.min(65535, Math.max(0, Math.ceil(left * 10)))).u8(this.mode);
    const slow = this.scoresDirty || this.snaps % SLOW_EVERY === 0;
    this.snaps++;
    const n = this.ents.length;
    w.u8(n | (slow ? 0x80 : 0));
    for (const e of this.ents) {
      const p = e.player;
      const s = e.s;
      const flags = p.slot | (e.alive ? DOG_FLAG.ALIVE : 0) | (p.isBot || p.connected ? DOG_FLAG.CONNECTED : 0)
        | (e.shield > 0 ? DOG_FLAG.SHIELD : 0) | (e.rocketCd <= 0 ? DOG_FLAG.ROCKET : 0) | (p.isBot ? DOG_FLAG.BOT : 0);
      w.u8(flags);
      if (!p.isBot) w.u16(e.queue.ackSeq);
      if (!e.alive) {
        w.u8(Math.min(255, Math.ceil(Math.max(0, e.respawn) * 10)));
        continue;
      }
      const lock = e.lockTarget ? ((e.lockTarget.player.slot + 1) << 5) | Math.min(31, e.lockTicks) : 0;
      w.u16(Math.round(s.x * 32)).u16(Math.round(s.y * 32)).u16(s.h | (s.gun << 12) | (lock ? 0x8000 : 0));
      w.u8(speedToU8(s.v)).u8(s.roll | (s.rdir << 7)).u8(Math.max(0, e.hp));
      if (lock) w.u8(lock);
    }
    this.shots.write(w, this.tickNo);
    this.rockets.write(w);
    if (slow) {
      this.scoresDirty = false;
      w.u16(this.seed).u8(this.islands.length);
      for (const e of this.ents) w.u8(Math.min(255, e.kills)).u8(Math.min(255, e.deaths)).u8(e.lives);
    }
  }

  results() {
    const lives = this.mode === DOG_MODE.LIVES;
    const sorted = [...this.ents].sort((a, b) => (lives ? b.lives - a.lives : 0) || b.kills - a.kills || a.deaths - b.deaths);
    return {
      title: 'Uitslag Luchtgevecht',
      columns: lives ? ['Levens', 'Neergehaald', 'Neergestort'] : ['Neergehaald', 'Neergestort'],
      rows: this.rows(sorted, (e) => (lives ? [e.lives, e.kills, e.deaths] : [e.kills, e.deaths])),
    };
  }
}

export default {
  id: 'dogfight',
  realtime: true,
  create: (room, settings) => new DogfightGame(room, settings),
};
