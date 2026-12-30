// Krochtkruipers headless: two server bots play a whole run, without network
// and faster than real time. Used by tools/crypt-balance.js and the tests.
import crypt from '../../server/games/crypt.js';
import { CLASSES } from '../../shared/games/crypt.js';
import { ByteWriter } from '../../shared/binary.js';
import { SIM_TICK_RATE } from '../../shared/constants.js';

const DT = 1 / SIM_TICK_RATE;
const MAX_TICKS = SIM_TICK_RATE * 60 * 60; // a safety net, far above the longest possible run

// classes: one index per bot (one or two bots). Returns
// { done, won, depth, rooms, seconds, heroes: [{ cls, dealt, taken, healed, downs }], maxFoes, tick: { avg, max } (ms), bytes: { avg, max } }.
export function playRun(classes, { seed = 1, bots = 'normal', length = 'normaal', level = 'normaal', onTick = null } = {}) {
  const players = classes.map((_, slot) => ({
    id: `bot${slot}`, name: `Bot ${slot}`, slot, color: slot, isBot: true, connected: true, botLevel: bots, role: 'player',
  }));
  let result = null;
  let now = 0;
  const downs = players.map(() => 0);
  const room = {
    settings: {},
    gamePlayers: () => players,
    now: () => now,
    emit: (e, d) => { if (e === 'down') downs[d.s]++; },
    sendTo() {},
    endGame: (r) => { result = r; },
  };
  const game = crypt.create(room, { seed, length, level });
  game.ents.forEach((e, i) => game.setClass(e, classes[i]));
  const w = new ByteWriter(2048);
  let ticks = 0;
  let ms = 0;
  let maxMs = 0;
  let maxFoes = 0;
  let bytes = 0;
  let maxBytes = 0;
  let snaps = 0;
  while (!result && ticks < MAX_TICKS) {
    now += DT * 1000;
    const t0 = performance.now();
    game.tick(DT);
    const t = performance.now() - t0;
    ms += t;
    maxMs = Math.max(maxMs, t);
    maxFoes = Math.max(maxFoes, game.alive);
    if (ticks % 3 !== 2) {
      w.reset();
      game.snapshot(w);
      snaps++;
      bytes += w.pos;
      maxBytes = Math.max(maxBytes, w.pos);
    }
    onTick?.(game, ticks);
    ticks++;
  }
  return {
    done: !!result, result, won: game.won, depth: game.depth, rooms: game.rooms, seconds: Math.round(ticks * DT),
    heroes: game.ents.map((e, i) => ({ cls: e.cls, dealt: e.dealt, taken: e.taken, healed: e.healed, downs: downs[i] })),
    maxFoes, tick: { avg: ms / ticks, max: maxMs }, bytes: { avg: bytes / snaps, max: maxBytes },
  };
}

// Every pair of classes (also twice the same), `games` runs each. Per class:
// win rate, average progress (0..1) and share of the damage.
export function classTable({ games = 4, seed = 1, bots = 'normal', length = 'normaal', level = 'normaal' } = {}) {
  const rows = CLASSES.map((C) => ({ id: C.id, name: C.name, runs: 0, won: 0, progress: 0, share: 0, downs: 0, vs: {} }));
  const all = { runs: 0, won: 0, stuck: 0, seconds: 0, maxFoes: 0 };
  let n = 0;
  for (let a = 0; a < CLASSES.length; a++) {
    for (let b = a; b < CLASSES.length; b++) {
      for (let g = 0; g < games; g++) {
        const r = playRun(g % 2 ? [b, a] : [a, b], { seed: seed * 100003 + n++, bots, length, level });
        all.runs++;
        all.won += r.won ? 1 : 0;
        all.stuck += r.done ? 0 : 1;
        all.seconds += r.seconds;
        all.maxFoes = Math.max(all.maxFoes, r.maxFoes);
        const total = r.heroes.reduce((s, h) => s + h.dealt, 0) || 1;
        for (const h of r.heroes) {
          const row = rows[h.cls];
          row.runs++;
          row.won += r.won ? 1 : 0;
          row.progress += r.won ? 1 : r.depth / r.rooms;
          row.share += h.dealt / total;
          row.downs += h.downs;
        }
        const key = `${a}-${b}`;
        const v = (rows[a].vs[key] ??= { a, b, runs: 0, won: 0 });
        v.runs++;
        v.won += r.won ? 1 : 0;
      }
    }
  }
  for (const r of rows) {
    r.rate = r.won / r.runs;
    r.progress /= r.runs;
    r.share /= r.runs;
    r.downs /= r.runs;
  }
  return { rows, all: { ...all, rate: all.won / all.runs, seconds: all.seconds / all.runs } };
}
