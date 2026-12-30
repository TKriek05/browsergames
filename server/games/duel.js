// Kermisknokkers (server side): a 1-on-1 fight on a flat fairground. Life
// bars, best of 3 (or 5) rounds, a round clock. Both fighters step with the
// shared physics (shared/physics/duel.js); hits, blocks, shots and the
// special effects are decided here (duel-hits.js). Bots: duel-bots.js.
//
// Fighters are chosen in the countdown before round 1 ({ pick, ok } via
// onAction, like Rammelrand) and stay the same for the whole match.
import { ArcadeGame } from './arcade.js';
import { ARCADE_PHASE } from '../../shared/games/arcade.js';
import { DUEL, ACT, DUEL_FLAG, FIGHTERS, aimToViewTime } from '../../shared/games/duel.js';
import { createFighter, placeFighter, stepFighter, cheer, q } from '../../shared/physics/duel.js';
import { BTN } from '../../shared/messages.js';
import { LagHistory } from '../lagcomp.js';
import { hitMethods, bodyHeight } from './duel-hits.js';
import { createDuelBot, stepDuelBot } from './duel-bots.js';

const WINS = [2, 3];
const TIMES = [45, 60, 90];
const STEPS_PER_TICK = 2; // at most this many inputs of one fighter per server tick

class DuelGame extends ArcadeGame {
  constructor(room, settings) {
    super(room, settings, { countdown: DUEL.PICK_S, endHold: DUEL.END_S });
    this.target = WINS.includes(settings.wins) ? settings.wins : 2;
    this.roundS = TIMES.includes(settings.time) ? settings.time : 60;
    this.round = 1;
    this.roundLeft = this.roundS;
    this.history = new LagHistory({ frames: 16, capacity: 4 });
    this.seen = { x: 0, y: 0, z: 0, w: 0 };
    this.pending = [0, 1].map(() => ({ a: null, v: null, h: null, dir: 1, dmg: 0, kind: 0 }));
    this.shots = [];
    this.shotId = 0;
    this._now = 0;
    this.addPlayers();
    this._placeAll();
  }

  createEntity(player) {
    const fighter = player.isBot ? Math.floor(this.rng() * FIGHTERS.length) : player.slot % FIGHTERS.length;
    return {
      s: createFighter(), fighter, picked: player.isBot, hp: FIGHTERS[fighter].hp, wins: 0, combo: 0, dealt: 0, lag: 0, n: 0, view: 0, stepped: false, hurtThisRound: false,
      bot: createDuelBot(player.botLevel),
    };
  }

  other(e) {
    for (const o of this.ents) if (o !== e) return o;
    return null;
  }

  onJoin(player) {
    super.onJoin(player);
    if (this.phase === ARCADE_PHASE.COUNTDOWN) this._placeAll();
  }

  onLeave(player) {
    super.onLeave(player);
    this.shots = this.shots.filter((p) => p.owner.player.id !== player.id);
    // Alone in a fight: the one who stayed wins.
    if (this.ents.length < 2 && this.phase !== ARCADE_PHASE.END) this.finish({ s: this.ents[0]?.player.slot ?? -1 });
  }

  onReconnect(player) {
    super.onReconnect(player);
    const e = this.ent(player.id);
    if (e) e.lag = 0;
  }

  onBotTakeover(player) {
    const e = this.ent(player.id);
    if (!e) return;
    e.bot = createDuelBot(player.botLevel);
    e.picked = true;
    this._checkReady();
  }

  // Everyone chose before round 1 (bots always have): shorten the countdown.
  _checkReady() {
    if (this.round !== 1 || this.phase !== ARCADE_PHASE.COUNTDOWN) return;
    for (const o of this.ents) if (!o.player.isBot && o.player.connected && !o.picked) return;
    this.phaseEnd = Math.min(this.phaseEnd, this.time + DUEL.READY_S);
  }

  // { pick: fighter, ok?: 1 }: choose your fighter before round 1; ok = final.
  onAction(player, data) {
    const e = this.ent(player.id);
    if (!e || e.picked || this.round !== 1 || this.phase !== ARCADE_PHASE.COUNTDOWN || !data || typeof data !== 'object') return;
    const n = data.pick;
    if (!Number.isInteger(n) || n < 0 || n >= FIGHTERS.length) return;
    if (e.fighter !== n) {
      e.fighter = n;
      e.hp = FIGHTERS[n].hp;
    }
    if (data.ok !== 1) return;
    e.picked = true;
    this._checkReady();
  }

  _placeAll() {
    this.ents.forEach((e, i) => {
      const side = i === 0 ? -1 : 1;
      placeFighter(e.s, side * DUEL.START_X, -side);
      e.hp = FIGHTERS[e.fighter].hp;
      e.combo = 0;
      e.lag = 0;
      e.hurtThisRound = false;
    });
    this.shots = [];
    this.history.clear();
  }

  tick(dt) {
    this._now = this.room.now();
    super.tick(dt);
  }

  onStart() {
    this.roundLeft = this.roundS;
    for (const e of this.ents) e.bot.reset?.();
  }

  // One step of fighter e with this input; view = the time the attacker saw.
  _step(e, ax, ay, buttons, view) {
    const o = this.other(e);
    stepFighter(e.s, FIGHTERS[e.fighter], ax, ay, buttons, o ? o.s.x : e.s.x + e.s.face);
    e.view = view;
    e.stepped = true;
    this._moments(e);
  }

  // Up to STEPS_PER_TICK rounds: every fighter with an input steps, then the
  // hits of that round are collected and applied together (fair trades).
  // A second input in one tick only when inputs piled up, so catching up after
  // a hiccup can never swallow a whole startup at once.
  step(dt) {
    this.roundLeft -= dt;
    const now = this._now;
    for (const e of this.ents) {
      if (!e.player.isBot) e.queue.beginTick();
      e.n = 0;
    }
    for (let k = 0; k < STEPS_PER_TICK; k++) {
      let any = false;
      for (const e of this.ents) {
        e.stepped = false;
        if (e.player.isBot) {
          if (k > 0) continue;
          const b = stepDuelBot(e, this, this.rng);
          this._step(e, b.ax, b.ay, b.buttons, now);
        } else {
          if (k > 0 && e.queue.count === 0) continue;
          const inp = e.queue.next();
          if (inp) {
            e.n++;
            this._step(e, inp.ax, inp.ay, inp.buttons, this.history.clampTime(aimToViewTime(inp.aim, now), now));
          } else if (k === 0 && e.lag + 1 > DUEL.MAX_BEHIND) {
            // No inputs for a while (lag, a hidden tab): the fighter carries on holding its block,
            // and a charge that is still loading keeps loading (it stops by itself at max).
            this._step(e, 0, 0, e.s.prev & (chargingHeld(e) ? BTN.Y | BTN.L : BTN.Y), now);
            e.lag--;
          }
        }
        any = any || e.stepped;
      }
      if (!any) break;
      for (let i = 0; i < this.ents.length && i < 2; i++) {
        const e = this.ents[i];
        if (e.stepped) this._collect(i, e, this.other(e), e.view);
        else this.pending[i].a = null;
      }
      this._applyHits();
    }
    for (const e of this.ents) {
      if (e.player.isBot) continue;
      e.queue.endTick(e.n);
      e.lag = Math.max(0, e.lag + 1 - e.n);
    }
    this._stepShots();
    this._push();
    this._record(now);
    for (const e of this.ents) if (e.s.act !== ACT.HURT && e.s.act !== ACT.AIRHURT) e.combo = 0;
    this._checkRound();
  }

  // Bodies do not overlap (a jump over the other one's head does).
  _push() {
    if (this.ents.length < 2) return;
    const A = this.ents[0].s;
    const B = this.ents[1].s;
    const dx = B.x - A.x;
    const gap = DUEL.HW * 2 - Math.abs(dx);
    if (gap <= 0 || A.y >= B.y + bodyHeight(B) - 0.2 || B.y >= A.y + bodyHeight(A) - 0.2) return;
    if (A.act === ACT.KO || B.act === ACT.KO) return;
    const dir = dx > 0 ? 1 : dx < 0 ? -1 : A.face;
    const lim = q(DUEL.WALL - DUEL.HW);
    let ax = A.x - (dir * gap) / 2;
    let bx = B.x + (dir * gap) / 2;
    if (Math.abs(ax) > lim) {
      bx += (Math.abs(ax) - lim) * dir;
      ax = Math.sign(ax) * lim;
    }
    if (Math.abs(bx) > lim) {
      ax -= (Math.abs(bx) - lim) * dir;
      bx = Math.sign(bx) * lim;
    }
    A.x = q(ax);
    B.x = q(bx);
  }

  _record(now) {
    this.history.begin(now);
    for (const e of this.ents) this.history.add(e.player.slot + 1, e.s.x, e.s.y, 0, bodyHeight(e.s));
  }

  _checkRound() {
    if (this.ents.length < 2) return;
    const a = this.ents[0];
    const b = this.ents[1];
    const ko = a.hp <= 0 || b.hp <= 0;
    if (!ko && this.roundLeft > 0) return;
    let winner = null;
    if (a.hp <= 0 && b.hp > 0) winner = b;
    else if (b.hp <= 0 && a.hp > 0) winner = a;
    else if (!ko) {
      const ra = a.hp / FIGHTERS[a.fighter].hp;
      const rb = b.hp / FIGHTERS[b.fighter].hp;
      if (ra !== rb) winner = ra > rb ? a : b;
    }
    if (winner) {
      winner.wins++;
      cheer(winner.s);
    }
    this.shots = [];
    // Healing back to full does not make it perfect: any damage this round counts.
    const perfect = winner && !winner.hurtThisRound;
    this.endRound(DUEL.ROUND_END_S, { s: winner ? winner.player.slot : -1, ko: ko ? 1 : 0, p: perfect ? 1 : 0 });
  }

  // During the round end both fall and land; no inputs.
  roundEndStep() {
    for (const e of this.ents) {
      const o = this.other(e);
      stepFighter(e.s, FIGHTERS[e.fighter], 0, 0, 0, o ? o.s.x : e.s.x);
    }
    this._push();
  }

  nextRound() {
    const rounds = this.target * 2 + 1; // draws can make a match longer, never endless
    if (this.ents.length < 2 || this.ents.some((e) => e.wins >= this.target) || this.round >= rounds) {
      const sorted = [...this.ents].sort((x, y) => y.wins - x.wins);
      const tie = sorted.length > 1 && sorted[0].wins === sorted[1].wins;
      this.finish({ s: tie || !sorted[0] ? -1 : sorted[0].player.slot });
      return;
    }
    this.round++;
    this._placeAll();
    this.roundLeft = this.roundS; // the clock shows the new round already during its countdown
    this.startCountdown(DUEL.READY_S);
    this.room.emit('round', { r: this.round });
  }

  // Body: u8 phase, f32 left, u8 round, u8 target, f32 round clock,
  //   u8 n × [u8 slot, u8 flags, u16 ack, u8 fighter, u8 wins, u8 hp, u8 combo,
  //           i16 x, y, vx, vy (×256), u8 act | face << 7, u8 t, u8 stun, u8 prev, u8 hb, u8 hbt,
  //           u8 hit, u8 ch, u8 sl, u16 cd, u8 once]
  //   (s.sh is not sent: it follows from the shots below)
  //   u8 m × [u8 id, u8 slot, u8 kind, i16 x, y, vx, vy (×256)]
  snapshot(w) {
    this.writePhase(w);
    w.u8(this.round).u8(this.target).f32(Math.max(0, this.roundLeft));
    w.u8(this.ents.length);
    for (const e of this.ents) {
      const s = e.s;
      w.u8(e.player.slot).u8(ArcadeGame.flags(e.player) | (e.picked ? DUEL_FLAG.PICKED : 0)).u16(e.queue.ackSeq);
      w.u8(e.fighter).u8(Math.min(255, e.wins)).u8(Math.max(0, Math.min(255, e.hp))).u8(Math.min(255, e.combo));
      w.i16(Math.round(s.x * 256)).i16(Math.round(s.y * 256)).i16(Math.round(s.vx * 256)).i16(Math.round(s.vy * 256));
      w.u8(s.act | (s.face > 0 ? 128 : 0)).u8(s.t).u8(s.stun).u8(s.prev).u8(s.hb).u8(s.hbt);
      w.u8(s.hit).u8(s.ch).u8(s.sl).u16(s.cd).u8(s.once);
    }
    w.u8(this.shots.length);
    for (const p of this.shots) {
      w.u8(p.id).u8(p.owner.player.slot).u8(p.kind);
      w.i16(Math.round(p.x * 256)).i16(Math.round(p.y * 256)).i16(Math.round(p.vx * 256)).i16(Math.round(p.vy * 256));
    }
  }

  results() {
    const sorted = [...this.ents].sort((a, b) => b.wins - a.wins || b.dealt - a.dealt);
    const rows = this.rows(sorted, (e) => [e.wins, FIGHTERS[e.fighter].name, e.dealt]);
    if (rows.length > 1 && sorted[0].wins === sorted[1].wins) rows[1].rank = 1;
    return { title: 'Uitslag Kermisknokkers', columns: ['Rondes', 'Karakter', 'Schade gedaan'], rows };
  }
}

Object.assign(DuelGame.prototype, hitMethods);

export { DuelGame };

// Henk loading his blow: s.t stays 0 while BTN.L is held (see stepFighter).
function chargingHeld(e) {
  const s = e.s;
  return s.act === ACT.SPEC && s.t === 0 && FIGHTERS[e.fighter].special.kind === 'charge';
}

export default {
  id: 'duel',
  realtime: true,
  create: (room, settings) => new DuelGame(room, settings),
};
