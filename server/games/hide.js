// Verstoppertje (server side). One seeker, the others hide as a prop among
// identical props (decoys). Rounds rotate so everyone seeks once (or twice).
//
// Fairness / no leaks to the seeker (see hide-view.js for the snapshot):
// - The props of a round come from a seed; a hider takes the place of one
//   prop (same type and pose), so the world never has an extra or missing
//   prop. In the hide phase the props never move and the seeker is blind.
// - Moving is visible (the deliberate trade-off): a hider may slide their
//   prop in the seek phase. "Haunting" moves and wobbles random props of ALL
//   kinds (hiders included, uniformly) with the same movement, so a moving
//   or never-moving prop is no proof either way.
// - Events never name a player: { e:'poke', k, r, s } and { e:'wob', k } carry
//   only a prop id. Points a hider earns in a round (surviving, taunting)
//   stay hidden until the reveal, so a score change cannot point at a prop.
// - The seeker bot gets only the public view (stepSeekBot(…, pub, …)).
// - Timing: taunts are queued and all wobbles of a tick go out together,
//   sorted by prop id, after the tick (never straight from a socket message).
// - Taunting is a deliberate trade-off (a point for roughly giving yourself
//   away), never a pointer: it also wobbles HAUNT.TAUNT_DECOYS random props.
// - Randomness: the round seed is public, so haunting and bots use secret
//   128-bit streams (hide-rng.js); `this.rng` only shuffles the seeker order.
// - Moving: a hider moves with the same shove as haunting (same duration,
//   speed, one step per tick), so a single move looks like a haunted one.
import { ArcadeGame } from './arcade.js';
import { HD, HIDE_PHASE as PH, HIDER_MODE as MODE, NO_SPOT, HIDE_SCORE as SC, HAUNT, PROP_TYPES, generateSpots, stepMover, pokeReach, nearestSpot, propFits, keepsGap } from '../../shared/games/hide.js';
import { HIDE_MAPS } from '../../shared/maps/hide-maps.js';
import { BTN } from '../../shared/messages.js';
import { PropFeed, writeSnapshot, viewOf } from './hide-view.js';
import { createNav } from './hide-nav.js';
import { createHideBot, resetBot, stepSeekBot, stepHiderBot, snapSpot } from './hide-bots.js';
import { secretRng } from './hide-rng.js';

const REVEAL_S = 6;
const END_HOLD_S = 5;
const POKE_JITTER_S = 0.15; // a poke may arrive this much before the cooldown is over (network jitter)
const TAKE_SLACK = 8; // the server may see a hider this far from where they saw themself

class HideGame extends ArcadeGame {
  constructor(room, settings) {
    super(room, settings, { countdown: 0, endHold: END_HOLD_S });
    this.map = HIDE_MAPS[settings.map] ?? HIDE_MAPS.huis;
    this.hideTime = settings.hide ?? 20;
    this.seekTime = settings.time ?? 120;
    this.walkNav = createNav(this.map, HD.SEEK_R);
    this.ghostNav = createNav(this.map, HD.GHOST_R);
    this.feed = new PropFeed();
    this.pos = { x: 0, y: 0 };
    this.seed = 0;
    this.t = generateSpots({ zones: [], solids: [] }, 0); // empty until the first round
    this.feed.reset(0);
    this.seekerEnt = null;
    this.srng = secretRng(settings.seed, 1); // round seeds, haunting
    this.brng = secretRng(settings.seed, 2); // bots, hider placement
    this.wobs = []; // prop ids that wobble this tick (sent sorted after the tick)
    this.restless = new Float32Array(HAUNT.RESTLESS * 2); // [prop, seconds to the next wobble]
    this.addPlayers();
    // Seeker order: a shuffled list of player ids, `cycles` times.
    const ids = this.ents.map((e) => e.player.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    const cycles = settings.cycles ?? 1;
    this.order = Array.from({ length: cycles }, () => ids).flat();
    this.rounds = Math.min(255, this.order.length);
    this.round = -1;
    this.ready = true;
    this._newRound();
  }

  createEntity() {
    return {
      x: 0, y: 0, yaw: 0, pitch: 0, type: 0, spot: NO_SPOT, mode: MODE.ROAM,
      score: 0, roundPts: 0, finds: 0, survived: 0, pokeCd: 0, tauntCd: 0, tauntReq: false, shoveCd: 0, taunts: 0,
      bot: null,
    };
  }

  get seeking() {
    return this.phase === PH.SEEK;
  }

  hideLeft() {
    return this.phase === PH.HIDE ? this.phaseEnd - this.time : 0;
  }

  onJoin(player) {
    super.onJoin(player);
    const e = this.ent(player.id);
    e.bot = createHideBot(this.ghostNav);
    if (!this.ready) return;
    // A late joiner hides; in the seek phase at once on a free prop (no prop appears).
    this.order.push(player.id);
    this.rounds = Math.min(255, this.order.length);
    this._startHider(e);
    if (this.phase !== PH.HIDE) this._settle(e, snapSpot(this));
  }

  onLeave(player) {
    const e = this.ent(player.id);
    if (e && e.spot !== NO_SPOT && e.mode !== MODE.FOUND) {
      this.taken[e.spot] = 0;
      this.owner[e.spot] = -1; // the prop stays where it is, as a decoy
    }
    super.onLeave(player);
    // Whoever left will not seek any more: the round counter must be right.
    this.order = this.order.filter((id, i) => i <= this.round || id !== player.id);
    this.rounds = Math.min(255, this.order.length);
    // Leaving (or being kicked) never earns anyone a bonus.
    if (e && e === this.seekerEnt && this.phase <= PH.SEEK) {
      this.seekerEnt = null;
      this._reveal(false, true);
    } else if (this.phase === PH.SEEK && this._hidersLeft() === 0) this._reveal(false, true);
  }

  onBotTakeover(player) {
    const e = this.ent(player.id);
    if (e) resetBot(e.bot);
  }

  // ---------------------------------------------------------------------------
  // Rounds
  // ---------------------------------------------------------------------------
  _newRound() {
    this.round++;
    let seekerId = null;
    while (this.round < this.order.length) {
      seekerId = this.order[this.round];
      if (this.ent(seekerId)) break;
      this.round++;
    }
    if (this.round >= this.order.length || this.ents.length < 2) {
      this.finish();
      return;
    }
    this.seed = Math.floor(this.srng() * 0xffffffff) >>> 0;
    this.t = generateSpots(this.map, this.seed);
    const n = this.t.count;
    this.taken = new Uint8Array(n);
    this.owner = new Int16Array(n).fill(-1); // SECRET: slot of the hider on each prop
    this.push = new Float32Array(n * 3); // haunting shifts: [seconds left, dir x, dir y]
    // Public facts for the seeker bot: what any seeker can see or remember.
    this.pub = { t: this.t, map: this.map, found: new Uint8Array(n), checked: new Uint8Array(n), motion: new Float32Array(n) };
    this.feed.reset(n);
    this.walkNav.markProps(this.t, HD.SEEK_PROP_R);
    this.seekerEnt = this.ent(seekerId);
    const sp = this.map.seekerSpawn;
    for (const e of this.ents) {
      e.roundPts = 0;
      e.pokeCd = 0;
      e.tauntCd = 0;
      resetBot(e.bot);
      if (e === this.seekerEnt) {
        e.mode = MODE.SET;
        e.spot = NO_SPOT;
        e.x = sp.x;
        e.y = sp.y;
        e.yaw = sp.yaw;
        e.pitch = 0;
      } else this._startHider(e);
    }
    for (let i = 0; i < HAUNT.RESTLESS; i++) {
      this.restless[i * 2] = Math.floor(this.srng() * n);
      this.restless[i * 2 + 1] = SC.TAUNT_COOLDOWN * (1 + this.srng() * 2);
    }
    this.surviveAcc = 0;
    this.phase = PH.HIDE;
    this.phaseEnd = this.time + this.hideTime;
    this.room.emit('round', { n: this.round + 1 });
  }

  _startHider(e) {
    const hs = this.map.hiderSpawn;
    e.mode = MODE.ROAM;
    e.spot = NO_SPOT;
    e.x = hs.x + (this.brng() - 0.5) * 16;
    e.y = hs.y + (this.brng() - 0.5) * 16;
    e.yaw = 0;
    e.type = this.t.count ? this.t.type[Math.floor(this.brng() * this.t.count)] : 0; // a kind that exists here
    e.taunts = 0;
  }

  _settle(e, k) {
    if (k < 0 || this.taken[k]) return false;
    this.taken[k] = 1;
    this.owner[k] = e.player.slot;
    e.spot = k;
    e.mode = MODE.SET;
    e.type = this.t.type[k];
    e.x = this.t.x[k];
    e.y = this.t.y[k];
    return true;
  }

  _unsettle(e) {
    this.taken[e.spot] = 0;
    this.owner[e.spot] = -1;
    e.spot = NO_SPOT;
    e.mode = MODE.ROAM;
  }

  _startSeek() {
    for (const e of this.ents) {
      if (e !== this.seekerEnt && e.mode === MODE.ROAM) this._settle(e, snapSpot(this));
    }
    this.phase = PH.SEEK;
    this.phaseEnd = this.time + this.seekTime;
    this.room.emit('seek');
    if (this._hidersLeft() === 0) this._reveal(false);
  }

  _hidersLeft() {
    let n = 0;
    for (const e of this.ents) if (e !== this.seekerEnt && e.mode === MODE.SET) n++;
    return n;
  }

  // End of a seek phase: bank the hidden points and show who was where.
  // `aborted`: someone left, so nobody gets the bonus for the end of the round.
  _reveal(allFound, aborted = false) {
    if (this.phase >= PH.REVEAL) return;
    const s = this.seekerEnt;
    const sought = this.phase === PH.SEEK && !aborted;
    if (allFound && s) s.roundPts += SC.ALL_FOUND;
    for (const e of this.ents) {
      if (sought && e !== s && e.mode === MODE.SET) {
        e.roundPts += SC.SURVIVE_END;
        e.survived++;
      }
      e.score += e.roundPts;
      e.roundPts = 0;
    }
    this.phase = PH.REVEAL;
    this.phaseEnd = this.time + REVEAL_S;
    this.room.emit('reveal', { all: allFound ? 1 : 0, gone: aborted ? 1 : 0 });
  }

  // ---------------------------------------------------------------------------
  // Simulation
  // ---------------------------------------------------------------------------
  tick(dt) {
    this.time += dt;
    for (const e of this.ents) {
      if (e.pokeCd > 0) e.pokeCd -= dt;
      if (e.tauntCd > 0) e.tauntCd -= dt;
      if (e.shoveCd > 0) e.shoveCd -= dt;
    }
    switch (this.phase) {
      case PH.HIDE:
        this._stepHide(dt);
        if (this.time >= this.phaseEnd) this._startSeek();
        return;
      case PH.SEEK:
        this._stepSeek(dt);
        this._flushWobs();
        return;
      case PH.REVEAL:
        this.drain();
        if (this.time >= this.phaseEnd) this._newRound();
        return;
      default:
        this.drain();
        if (this.time >= this.phaseEnd) this.room.endGame(this.results());
    }
  }

  _stepHide(dt) {
    for (const e of this.ents) {
      if (e === this.seekerEnt) {
        if (!e.player.isBot) this.eachInput(e, () => {}); // blind: no moving
        continue;
      }
      if (e.player.isBot) {
        const o = stepHiderBot(e.bot, e, this, this.ghostNav, e.player.botLevel, dt, this.brng);
        if (e.mode === MODE.ROAM) stepMover(e, o.ax, o.ay, HD.GHOST_SPEED, dt, this.map, HD.GHOST_R);
        if (o.settle) this._settle(e, nearestSpot(this.t, e.x, e.y, HD.SNAP_DIST, this.taken, e.type, true));
        continue;
      }
      this.eachInput(e, (inp) => {
        e.yaw = inp.aim;
        // Settled props stand still in the hide phase (nothing for the blind seeker to log).
        if (e.mode === MODE.ROAM) stepMover(e, inp.ax, inp.ay, HD.GHOST_SPEED, dt, this.map, HD.GHOST_R);
      });
    }
  }

  _stepSeek(dt) {
    const t = this.t;
    for (const e of this.ents) {
      if (e === this.seekerEnt) this._stepSeeker(e, dt);
      else if (e.mode !== MODE.SET) {
        if (!e.player.isBot) this.eachInput(e, () => {});
      } else if (e.player.isBot) {
        const o = stepHiderBot(e.bot, e, this, this.ghostNav, e.player.botLevel, dt, this.brng);
        if (o.taunt) e.tauntReq = true;
      } else {
        this.eachInput(e, (inp) => {
          e.yaw = inp.aim;
          if (inp.ax !== 0 || inp.ay !== 0) this._shove(e, inp.ax, inp.ay);
        });
      }
      if (e.tauntReq) {
        e.tauntReq = false;
        this._taunt(e);
      }
    }
    this._haunt(dt);
    for (let k = 0; k < t.count; k++) {
      const m = this.pub.motion;
      if (m[k] > 0) m[k] = Math.max(0, m[k] - dt * 0.05);
    }
    // Survival points: hidden until the reveal.
    this.surviveAcc += dt;
    if (this.surviveAcc >= SC.SURVIVE_EVERY) {
      this.surviveAcc -= SC.SURVIVE_EVERY;
      for (const e of this.ents) if (e !== this.seekerEnt && e.mode === MODE.SET) e.roundPts++;
    }
    if (this.time >= this.phaseEnd) this._reveal(false);
  }

  _stepSeeker(e, dt) {
    const move = (ax, ay, run) => stepMover(e, ax, ay, run ? HD.RUN_SPEED : HD.SEEK_SPEED, dt, this.map, HD.SEEK_R, this.t, -1, HD.SEEK_PROP_R);
    if (e.player.isBot) {
      const o = stepSeekBot(e.bot, e, this.pub, this.walkNav, e.player.botLevel, dt, this.brng);
      move(o.ax, o.ay, o.run);
      e.yaw = o.yaw;
      e.pitch = o.pitch;
      if (o.poke >= 0) this._poke(e, o.poke, e.yaw);
      return;
    }
    this.eachInput(e, (inp) => {
      e.yaw = inp.aim;
      move(inp.ax, inp.ay, (inp.buttons & BTN.Y) !== 0);
    });
  }

  // Prop k slides (a hider moving, or haunting). Keeps its owner in step.
  _slide(k, ax, ay, dt) {
    const t = this.t;
    const p = this.pos;
    p.x = t.x[k];
    p.y = t.y[k];
    stepMover(p, ax, ay, HD.PROP_SPEED, dt, this.map, t.r[k] + HD.WALL_GAP, t, k, t.r[k] + HD.PROP_GAP);
    if (p.x === t.x[k] && p.y === t.y[k]) return;
    // Never into a doorway or too close to another prop: the seeker must get through.
    if (!propFits(this.map, p.x, p.y, t.r[k]) || !keepsGap(t, k, p.x, p.y)) return;
    t.x[k] = p.x;
    t.y[k] = p.y;
    this.feed.moved(k);
    this.pub.motion[k] += dt;
    const slot = this.owner[k];
    if (slot < 0) return;
    for (const e of this.ents) {
      if (e.player.slot === slot) {
        e.x = p.x;
        e.y = p.y;
      }
    }
  }

  // Random props of every kind wobble or shift, hiders included (uniform pick).
  _haunt(dt) {
    const t = this.t;
    const n = t.count;
    const rng = this.srng;
    const pick = () => {
      for (let tries = 0; tries < 4; tries++) {
        const k = Math.floor(rng() * n);
        if (!this.pub.found[k]) return k;
      }
      return -1;
    };
    if (rng() < HAUNT.WOBBLES_PER_S * dt) {
      const k = pick();
      if (k >= 0) this.wobs.push(k);
    }
    if (rng() < HAUNT.SHIFTS_PER_S * dt) {
      const k = pick();
      if (k >= 0) this._push(k, rng() * Math.PI * 2);
    }
    // Restless props wobble in the rhythm of a taunting hider.
    for (let i = 0; i < HAUNT.RESTLESS; i++) {
      const k = this.restless[i * 2];
      this.restless[i * 2 + 1] -= dt;
      if (this.restless[i * 2 + 1] > 0) continue;
      this.restless[i * 2 + 1] = SC.TAUNT_COOLDOWN * (1 + rng() * 2);
      if (k < n && !this.pub.found[k]) this.wobs.push(k);
    }
    for (let k = 0; k < n; k++) {
      if (this.push[k * 3] <= 0) continue;
      this.push[k * 3] -= dt;
      this._slide(k, this.push[k * 3 + 1], this.push[k * 3 + 2], dt);
    }
  }

  // Start a shove of prop k at angle a (haunting and hiders alike).
  _push(k, a) {
    if (this.push[k * 3] > 0) return false;
    this.push[k * 3] = HAUNT.SHIFT_S[0] + this.srng() * (HAUNT.SHIFT_S[1] - HAUNT.SHIFT_S[0]);
    this.push[k * 3 + 1] = Math.cos(a);
    this.push[k * 3 + 2] = Math.sin(a);
    return true;
  }

  // A hider wants to move: one shove in that direction, then a rest.
  _shove(e, ax, ay) {
    if (e.shoveCd > 0 || e.spot === NO_SPOT) return;
    if (this._push(e.spot, Math.atan2(ay, ax))) e.shoveCd = HAUNT.SHIFT_S[1] + HAUNT.SHOVE_COOLDOWN;
  }

  _taunt(e) {
    if (!this.seeking || e.mode !== MODE.SET || e.tauntCd > 0) return;
    e.tauntCd = SC.TAUNT_COOLDOWN;
    e.roundPts += SC.TAUNT;
    e.taunts++;
    // A deliberate, documented trade-off: the hider chooses to give away roughly
    // where they are. It is never a 1-to-1 pointer: the same tick also wobbles
    // TAUNT_DECOYS other random props, and everything goes out sorted together.
    this.wobs.push(e.spot);
    const n = this.t.count;
    for (let i = 0, tries = 0; i < HAUNT.TAUNT_DECOYS && tries < 12; tries++) {
      const k = Math.floor(this.srng() * n);
      if (k === e.spot || this.pub.found[k] || this.wobs.includes(k)) continue;
      this.wobs.push(k);
      i++;
    }
  }

  // All wobbles of this tick, sorted, once (no duplicates).
  _flushWobs() {
    const w = this.wobs;
    if (!w.length) return;
    w.sort((a, b) => a - b);
    for (let i = 0; i < w.length; i++) if (i === 0 || w[i] !== w[i - 1]) this.room.emit('wob', { k: w[i] });
    w.length = 0;
  }

  // The seeker points at prop k. Same answer shape for a decoy and a hider.
  _poke(e, k, yaw) {
    if (!this.seeking || e.pokeCd > POKE_JITTER_S || this.pub.found[k]) return;
    if (!pokeReach(this.t, this.map, k, e.x, e.y, yaw)) return;
    e.pokeCd = HD.POKE_COOLDOWN;
    const again = this.pub.checked[k] === 1; // poked before: a second miss costs nothing
    this.pub.checked[k] = 1;
    const slot = this.owner[k];
    const h = slot >= 0 ? this.ents.find((o) => o.player.slot === slot && o.mode === MODE.SET) : null;
    if (h) {
      h.mode = MODE.FOUND;
      this.pub.found[k] = 1;
      e.roundPts += SC.FIND;
      e.finds++;
      this.room.emit('poke', { k, r: 1, s: 0 });
      if (this._hidersLeft() === 0) this._reveal(true);
    } else {
      const cost = again ? 0 : HD.MISS_PENALTY;
      this.phaseEnd -= cost;
      this.room.emit('poke', { k, r: 0, s: cost }); // s: seconds it cost (the client may have missed earlier pokes)
      if (this.time >= this.phaseEnd) this._reveal(false);
    }
  }

  _wantedSpot(e, k) {
    const t = this.t;
    if (Number.isInteger(k) && k >= 0 && k < t.count && !this.taken[k] && Math.hypot(t.x[k] - e.x, t.y[k] - e.y) <= HD.SNAP_DIST + TAKE_SLACK) return k;
    return nearestSpot(t, e.x, e.y, HD.SNAP_DIST, this.taken, e.type, true);
  }

  // JSON actions: seeker { k, a } = poke prop k looking at angle a;
  // hider { d: type } = disguise (roaming), { s: 1, k } = take prop k (the one
  // their screen lit up; else the nearest) or leave it (hide phase), { w: 1 } = wobble on purpose (taunt, seek phase).
  onAction(player, data) {
    const e = this.ent(player.id);
    if (!e || !data || typeof data !== 'object') return;
    if (e === this.seekerEnt) {
      if (Number.isInteger(data.k) && Number.isFinite(data.a) && Math.abs(data.a) <= 4 * Math.PI) this._poke(e, data.k, data.a);
      if (Number.isFinite(data.p)) e.pitch = Math.max(-HD.MAX_PITCH, Math.min(HD.MAX_PITCH, data.p));
      return;
    }
    if (Number.isInteger(data.d) && data.d >= 0 && data.d < PROP_TYPES.length && e.mode === MODE.ROAM) e.type = data.d;
    if (data.s === 1 && this.phase === PH.HIDE) {
      if (e.mode === MODE.SET) this._unsettle(e);
      else if (e.mode === MODE.ROAM) this._settle(e, this._wantedSpot(e, data.k));
    }
    if (data.w === 1) e.tauntReq = true; // handled in the next tick, with the haunting
  }

  // ---------------------------------------------------------------------------
  // Output
  // ---------------------------------------------------------------------------
  beginSnapshot() {
    this.feed.select(this.t.count);
  }

  viewOf(player) {
    return viewOf(this, player);
  }

  snapshot(w, view = 0) {
    writeSnapshot(w, this, view);
  }

  results() {
    const sorted = [...this.ents].sort((a, b) => b.score - a.score || b.finds - a.finds);
    const rows = this.rows(sorted, (e) => [e.score, e.finds, e.survived]);
    // Same points and finds = same place.
    sorted.forEach((e, i) => {
      if (i > 0 && e.score === sorted[i - 1].score && e.finds === sorted[i - 1].finds) rows[i].rank = rows[i - 1].rank;
    });
    return { title: 'Verstoppertje', columns: ['Punten', 'Gevonden', 'Overleefd'], rows };
  }
}

export default {
  id: 'hide',
  realtime: true,
  create: (room, settings) => new HideGame(room, settings),
};
