// Tuimelrace (server side): a 3D obstacle race over one or more courses.
// Obstacles are pure functions of (course, seed, tick): the server never
// sends them. Each runner has its own course clock (s.k, one tick per applied
// input) so the owner's prediction meets the obstacles exactly as the server
// does; a runner whose inputs stall is moved on with empty input so its clock
// never lags more than MAX_BEHIND ticks.
// Server only: pushes (validated here: reach, direction, cooldown in the
// shared state), runners bumping into each other, finishing and points.
import { ArcadeGame } from './arcade.js';
import { ARCADE_PHASE } from '../../shared/games/arcade.js';
import { TB, EV, createRunner, placeRunner, stepRunner, stepInput, knock, quantize } from '../../shared/physics/tumble.js';
import { TUMBLE, TF, writeHeader, writeRunner, standings } from '../../shared/games/tumble.js';
import { TUMBLE_COURSES, buildCourse, courseIndex } from '../../shared/maps/tumble-courses.js';
import { createTumbleBot, stepTumbleBot, beginBotTick } from './tumble-bots.js';

const BUMP_DIST = TB.R * 2;

class TumbleGame extends ArcadeGame {
  constructor(room, settings) {
    super(room, settings, { countdown: 3, endHold: 5 });
    // The room already checks settings against the catalog; clamp here as well.
    const limit = Number(settings.limit);
    this.limit = Number.isFinite(limit) ? Math.min(TUMBLE.LIMIT_MAX_S, Math.max(TUMBLE.LIMIT_MIN_S, limit)) : TUMBLE.LIMIT_S;
    const ids = TUMBLE_COURSES.map((c) => c.id);
    const pick = typeof settings.course === 'string' ? settings.course : 'tour';
    if (pick === 'tour' || pick === 'alles') {
      // A random order: 'tour' plays TOUR_LENGTH different courses, 'alles' all of them.
      this.order = ids.slice();
      for (let i = this.order.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [this.order[i], this.order[j]] = [this.order[j], this.order[i]];
      }
      if (pick === 'tour') this.order.length = Math.min(this.order.length, TUMBLE.TOUR_LENGTH);
    } else this.order = [ids.includes(pick) ? pick : ids[0]];
    this.num = -1;
    this.course = null;
    this.tickNo = 0;
    this.endAt = 0;
    this.placed = 0;
    this.scoreTurn = 0;
    this.addPlayers();
    this._newCourse();
  }

  createEntity(player) {
    return { s: createRunner(player.slot), done: false, place: 0, pts: 0, finishes: 0, time: 0, pushes: 0, falls: 0, bot: createTumbleBot(player.botLevel) };
  }

  onJoin(player) {
    super.onJoin(player);
    const e = this.ent(player.id);
    if (this.course && e) placeRunner(e.s, this.course, 0, this.tickNo);
  }

  onBotTakeover(player) {
    const e = this.ent(player.id);
    if (e) e.bot = createTumbleBot(player.botLevel);
  }

  _newCourse() {
    this.num++;
    const seed = Math.floor(this.rng() * 65536);
    this.course = buildCourse(this.order[this.num], seed);
    this.tickNo = 0;
    this.placed = 0;
    this.endAt = this.limit;
    for (const e of this.ents) {
      e.done = false;
      e.place = 0;
      placeRunner(e.s, this.course, 0, 0);
      e.s.bits = 0;
      e.s.cool = 0;
      e.bot.next = 0;
      e.bot.best = -1e9;
    }
    this.startCountdown(this.num === 0 ? 3 : 3.5);
    this.room.emit('course', { i: courseIndex(this.course.id), n: this.num, of: this.order.length });
  }

  onStart() {
    this.tickNo = 0;
    for (const e of this.ents) e.s.k = 0;
  }

  step() {
    const C = this.course;
    this.tickNo++;
    beginBotTick();
    for (const e of this.ents) {
      if (e.done) {
        if (!e.player.isBot) this.eachInput(e, () => {});
        continue;
      }
      if (e.player.isBot) {
        const btn = stepTumbleBot(e, C, this.ents, this.rng);
        this._after(e, stepRunner(e.s, C, e.bot.wx, e.bot.wy, btn));
      } else {
        this.eachInput(e, (input) => {
          if (e.s.k < this.tickNo + 2) this._after(e, stepInput(e.s, C, input));
        });
        // Stalled (tab in the background, bad network): keep the clock up.
        for (let n = 0; n < 2 && e.s.k < this.tickNo - TUMBLE.MAX_BEHIND; n++) this._after(e, stepRunner(e.s, C, 0, 0, 0));
      }
    }
    this._bumps();
    this._finishLine();
    this._checkEnd();
  }

  // Events of one runner step: push hits, falls.
  _after(e, ev) {
    if (ev & EV.PUSH) this._push(e);
    if (ev & EV.RESPAWN) {
      e.falls++;
      this.room.emit('fall', { s: e.player.slot });
    }
  }

  // A push: the closest runner in front within reach is knocked away.
  _push(e) {
    const s = e.s;
    let best = null;
    let bestD = TB.PUSH_REACH;
    for (const o of this.ents) {
      if (o === e || o.done) continue;
      const dx = o.s.x - s.x;
      const dy = o.s.y - s.y;
      const dz = o.s.z - s.z;
      if (dz > 1.6 || dz < -1.6) continue;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d >= bestD || d < 1e-6) continue;
      if ((dx * s.fx + dy * s.fy) / d < 0.35) continue; // not in front
      best = o;
      bestD = d;
    }
    if (!best) return;
    const dx = (best.s.x - s.x) / bestD;
    const dy = (best.s.y - s.y) / bestD;
    knock(best.s, dx, dy, TB.PUSH_SPEED, TB.PUSH_UP, TB.PUSH_STUN);
    e.pushes++;
    this.room.emit('push', { s: e.player.slot, to: best.player.slot });
  }

  // Runners do not walk through each other: push apart (server only).
  _bumps() {
    const list = this.ents;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.done) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.done) continue;
        const dz = a.s.z - b.s.z;
        if (dz > TB.H || dz < -TB.H) continue;
        const dx = b.s.x - a.s.x;
        const dy = b.s.y - a.s.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= BUMP_DIST * BUMP_DIST) continue;
        const d = Math.sqrt(d2);
        const nx = d > 1e-6 ? dx / d : 1;
        const ny = d > 1e-6 ? dy / d : 0;
        const push = (BUMP_DIST - d) / 2;
        a.s.x -= nx * push;
        a.s.y -= ny * push;
        b.s.x += nx * push;
        b.s.y += ny * push;
        quantize(a.s);
        quantize(b.s);
      }
    }
  }

  _finishLine() {
    const C = this.course;
    for (const e of this.ents) {
      if (e.done || e.s.y < C.finishY || e.s.z < TB.KILL_Z + 4) continue;
      e.done = true;
      e.place = ++this.placed;
      const pts = TUMBLE.POINTS[e.place - 1] ?? 1;
      e.pts += pts;
      e.finishes++;
      e.time += this.tickNo * TB.DT;
      // The first one in: the rest gets at most FINISH_WINDOW_S more.
      if (e.place === 1) this.endAt = Math.min(this.endAt, this.tickNo * TB.DT + TUMBLE.FINISH_WINDOW_S);
      this.room.emit('finish', { s: e.player.slot, p: e.place, pts, t: Math.round(this.tickNo * TB.DT * 10) });
    }
  }

  _checkEnd() {
    const t = this.tickNo * TB.DT;
    if (t < this.endAt) {
      for (let i = 0; i < this.ents.length; i++) if (!this.ents[i].done) return;
    }
    for (const e of this.ents) if (!e.done) e.time += this.limit; // did not finish: counts as the full limit
    this.endRound(TUMBLE.ROUND_END_S, { n: this.num });
  }

  nextRound() {
    if (this.num + 1 < this.order.length) this._newCourse();
    else this.finish();
  }

  // Snapshot per recipient (see GameLoop.sendSnapshot): your own runner carries its full state.
  viewOf(player) {
    return player;
  }

  // Phase, course and clock, one score entry (round robin), then the runners:
  // the recipient's own runner with its full state, the rest compact.
  snapshot(w, viewer = null) {
    const left = this.phase === ARCADE_PHASE.PLAY ? this.endAt - this.tickNo * TB.DT : this.phaseEnd - this.time;
    writeHeader(w, this.phase, left, courseIndex(this.course.id), this.num, this.order.length, this.course.seed, this.tickNo);
    const n = this.ents.length;
    const sc = n ? this.ents[this.scoreTurn++ % n] : null;
    w.u8(sc ? sc.player.slot : 255).u8(sc ? Math.min(255, sc.pts) : 0).u8(sc ? sc.place : 0);
    w.u8(n);
    for (const e of this.ents) {
      const flags = ArcadeGame.flags(e.player) | (e.done ? TF.DONE : 0);
      const mine = viewer && viewer.id === e.player.id && !e.player.isBot;
      writeRunner(w, e.player.slot, flags, e.s, mine ? e.queue.ackSeq : -1);
    }
  }

  results() {
    const sorted = standings(this.ents);
    return {
      title: 'Uitslag Tuimelrace',
      columns: ['Punten', 'Gefinisht', 'Geduwd', 'Gevallen'],
      rows: this.rows(sorted, (e) => [e.pts, `${e.finishes}/${this.order.length}`, e.pushes, e.falls]),
    };
  }
}

export default {
  id: 'tumble',
  realtime: true,
  create: (room, settings) => new TumbleGame(room, settings),
};
