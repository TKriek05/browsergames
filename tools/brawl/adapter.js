// Rammelrand balance tool: the ONLY file that knows how the game module, the
// roster and the stages are laid out. When the roster moves (more fighters,
// other files, other names), fix this file and the rest keeps working.
//
// Everything the simulator needs:
//   fighters()            → [{ index, id, name, moves: [act, …] }]  (index = what the game picks with)
//   stages()              → [{ index, id, name }]
//   LEVELS                → bot levels
//   moveName(act)         → short readable name of an action id
//   createMatch(opts)     → { game, room, ents, playing(), ended(), results(), stepTick() }
//   readFighter(ent)      → plain numbers about one fighter (see below)
//   instrument(game, cb)  → calls cb.damage / cb.hazard / cb.ko while the game runs
//   world(game)           → { solids, outOfBounds(x, y) } for the sanity checks
import brawl from '../../server/games/brawl.js';
import { ACT, FIGHTERS, isAttack } from '../../shared/games/brawl-fighters.js';
import { BRAWL_STAGES, BLAST, outOfBounds } from '../../shared/maps/brawl-stages.js';
import { SHOT } from '../../shared/games/brawl-effects.js';
import { BRAWL } from '../../shared/games/brawl.js';
import { ARCADE_PHASE } from '../../shared/games/arcade.js';
import { NONE } from '../../shared/physics/brawl.js';

export const LEVELS = ['easy', 'normal', 'hard'];
export const TICK_S = 1 / 30;
export const RESPAWN_TICKS = BRAWL.RESPAWN_T;
export const CREDIT_S = BRAWL.CREDIT_S;
export const MAX_PLAYERS = 6;
// Actions in which a fighter may legitimately stay for a long time.
export const LONG_OK = new Set([ACT.IDLE, ACT.DASH, ACT.SHIELD, ACT.FALL]);
export const HELPLESS = ACT.FALL;
export const HELD = ACT.HELD;
const GRAB = ACT.GRAB;

const NAMES = Object.fromEntries(Object.entries(ACT).map(([k, v]) => [v, k.toLowerCase()]));
export const moveName = (act) => NAMES[act] ?? `act${act}`;
export const isAttackAct = isAttack;

export function fighters() {
  return FIGHTERS.map((F, index) => ({
    index,
    id: F.id ?? `f${index}`,
    name: F.name ?? F.id ?? `Vechter ${index}`,
    // POUND only exists for a fighter with a move that pounds (a dive that lands).
    moves: (F.moves ?? []).map((m, act) => (m ? act : -1))
      .filter((a) => a >= 0 && isAttack(a) && (a !== ACT.POUND || F.moves.some((m) => m?.pound))),
  }));
}

export function stages() {
  return BRAWL_STAGES.map((S, index) => ({ index, id: S.id, name: S.name ?? S.id }));
}

// A room that is only a clock and an inbox: no network.
function fakeRoom(players) {
  const room = {
    clock: 1_000_000, events: [], results: null,
    gamePlayers: () => players,
    now: () => room.clock,
    emit: (e, d) => room.events.push({ e, ...d }),
    endGame: (r) => { room.results = r; },
  };
  return room;
}

// opts: { fighters: [index…], levels: [level…], stage: id, seed, lives, items, mode, duration, teams, fullTime }
// fullTime (default true): the game cuts a match short 20 s after the first
// fighter is out when only bots are left; that would decide free-for-alls by
// the clock, so the simulator keeps the full time limit.
export function createMatch(opts) {
  const players = opts.fighters.map((_, slot) => ({
    id: `b${slot}`, slot, name: `Bot${slot}`, color: slot, isBot: true,
    botLevel: opts.levels?.[slot] ?? 'hard', connected: true,
  }));
  const room = fakeRoom(players);
  const settings = {
    stage: opts.stage, seed: opts.seed >>> 0, items: !!opts.items,
    lives: opts.lives ?? 3, mode: opts.mode ?? 'levens', teams: !!opts.teams,
  };
  if (opts.duration) settings.duration = opts.duration;
  const game = brawl.create(room, settings);
  // Choose the fighters the way a player does in the countdown, then skip the rest of it.
  game.ents.forEach((e, i) => game.onAction(e.player, { pick: opts.fighters[i] }));
  game.phaseEnd = game.time;
  let limitAt = null;
  const fullTime = opts.fullTime !== false;
  return {
    game, room, ents: game.ents,
    playing: () => game.phase === ARCADE_PHASE.PLAY,
    ended: () => game.phase === ARCADE_PHASE.END,
    // Seconds the match may take at most (lives limit or the time setting).
    limit: () => game.limit,
    stepTick() {
      room.clock += TICK_S * 1000;
      game.tick(TICK_S);
      if (game.phase === ARCADE_PHASE.PLAY) {
        if (limitAt === null) limitAt = game.endsAt;
        else if (fullTime && game.endsAt < limitAt) game.endsAt = limitAt;
      }
    },
    // Rows sorted by place: [{ slot, rank }].
    results() {
      const r = game.results();
      return r.rows.map((row) => ({ slot: players.findIndex((p) => p.id === row.id), rank: row.rank }));
    },
    playTime: () => game.time,
  };
}

export function readFighter(e) {
  const s = e.s;
  return {
    slot: e.player.slot, fighter: e.fighter, alive: e.alive, lives: e.lives, kos: e.kos, falls: e.falls,
    pct: e.pct, act: s.act, t: s.t, x: s.x, y: s.y, vx: s.vx, vy: s.vy, onGround: s.plat !== NONE,
    respawn: e.respawn,
  };
}

// Which edge of the world someone left by: 'bottom', 'top' or 'side'.
export function fallSide(x, y) {
  if (y < BLAST.B + 0.5) return 'bottom';
  if (y > BLAST.T - 0.5) return 'top';
  return 'side';
}

export function world(game) {
  return { solids: game.stage.solids, outOfBounds };
}

// Hooks into the running game, per instance (the module itself stays untouched).
// cb.damage(attacker, victim, act, dmg)   every hit, grab-throw and counter that did damage
// cb.extra(attacker, victim, dmg)       burning (attacker -1 = unknown): damage that is not a hit of its own
// cb.grab(attacker, victim, act)        a grab caught someone (no damage: the throw does that)
// cb.hazard(victim, dmg)                  the stage hurt someone
// cb.bomb(victim, dmg)                    the bomb power-up hurt someone
// cb.ko(victimSlot, bySlot, side)         someone fell out (bySlot -1 = nobody's point, side: fallSide)
// Attackers and victims are passed as slots.
export function instrument(game, room, cb) {
  const dmgFn = game._damage;
  game._damage = function damage(a, v, h, act, ...rest) {
    const before = v.pct;
    const r = dmgFn.call(this, a, v, h, act, ...rest);
    if (v.pct !== before) cb.damage?.(a.player.slot, v.player.slot, act, v.pct - before);
    return r;
  };
  // A snare does its damage without _damage (it holds, no launch).
  const shotFn = game._shotOn;
  game._shotOn = function shotOn(a, o, F, vm, P, sh, dir) {
    const before = o.pct;
    const r = shotFn.call(this, a, o, F, vm, P, sh, dir);
    if (sh.kind === SHOT.SNARE && o.pct !== before) cb.damage?.(a.player.slot, o.player.slot, sh.act, o.pct - before);
    return r;
  };
  const burnFn = game._burns;
  game._burns = function burns() {
    const before = this.ents.map((e) => [e.pct, e.burnBy]);
    burnFn.call(this);
    this.ents.forEach((e, i) => {
      const [pct, by] = before[i];
      if (e.pct !== pct) cb.extra?.(by ? by.player.slot : -1, e.player.slot, e.pct - pct);
    });
  };
  const grabFn = game._grab;
  game._grab = function grab(a, v) {
    const r = grabFn.call(this, a, v);
    if (a.holding === v) cb.grab?.(a.player.slot, v.player.slot, GRAB);
    return r;
  };
  const hazFn = game._hazard;
  game._hazard = function hazard(e, F) {
    const before = e.pct;
    const r = hazFn.call(this, e, F);
    if (e.pct !== before) cb.hazard?.(e.player.slot, e.pct - before);
    return r;
  };
  const boomFn = game._boom;
  if (boomFn) {
    game._boom = function boom(p, by) {
      const before = this.ents.map((e) => e.pct);
      const r = boomFn.call(this, p, by);
      this.ents.forEach((e, i) => { if (e.pct > before[i]) cb.bomb?.(e.player.slot, e.pct - before[i]); });
      return r;
    };
  }
  const emit = room.emit;
  room.emit = (e, d) => {
    if (e === 'ko') cb.ko?.(d.s, d.by, fallSide(d.x, d.y));
    return emit(e, d);
  };
}
