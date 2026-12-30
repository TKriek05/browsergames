// Kermisknokkers headless: two server bots play a whole match against each
// other, without network or server, faster than real time. Used by
// tools/duel-balance.js and test/duel-balance.test.js.
import duel from '../../server/games/duel.js';
import { FIGHTERS } from '../../shared/games/duel.js';
import { SIM_TICK_RATE } from '../../shared/constants.js';

const DT = 1 / SIM_TICK_RATE;
const MAX_TICKS = SIM_TICK_RATE * 60 * 12; // a safety net: no match lasts 12 minutes

// One match: fighter index a (slot 0) against b (slot 1). Returns
// { winner: 0 | 1 | -1, wins: [n, n], rounds, ticks, dealt: [n, n], events: { name: count } }.
export function playMatch(a, b, { seed = 1, level = 'hard', levels = null, wins = 2, time = 60 } = {}) {
  const players = [0, 1].map((slot) => ({
    id: `bot${slot}`, name: `Bot ${slot}`, slot, color: slot, isBot: true, connected: true,
    botLevel: levels ? levels[slot] : level, role: 'player',
  }));
  let result = null;
  let now = 0;
  const events = {};
  const room = {
    settings: {},
    gamePlayers: () => players,
    now: () => now,
    emit: (e) => { events[e] = (events[e] ?? 0) + 1; },
    sendTo() {},
    endGame: (r) => { result = r; },
  };
  const game = duel.create(room, { seed, wins, time });
  // Bots pick at random: set the fighters we want.
  game.ents[0].fighter = a;
  game.ents[1].fighter = b;
  game._placeAll();
  let ticks = 0;
  while (!result && ticks < MAX_TICKS) {
    now += DT * 1000;
    game.tick(DT);
    ticks++;
  }
  const [e0, e1] = game.ents;
  const winner = e0.wins > e1.wins ? 0 : e1.wins > e0.wins ? 1 : -1;
  return { winner, wins: [e0.wins, e1.wins], rounds: game.round, ticks, dealt: [e0.dealt, e1.dealt], events, done: !!result };
}

// Every fighter against every other one, `games` times per side.
export function roundRobin({ games = 2, seed = 1, level = 'hard', fighters = null } = {}) {
  const ids = fighters ?? FIGHTERS.map((_, i) => i);
  const stats = new Map(ids.map((i) => [i, { id: FIGHTERS[i].id, name: FIGHTERS[i].name, played: 0, won: 0, draws: 0, vs: {} }]));
  let n = 0;
  for (const a of ids) {
    for (const b of ids) {
      if (a === b) continue;
      for (let g = 0; g < games; g++) {
        const r = playMatch(a, b, { seed: seed * 1000 + n++, level });
        for (const [me, them, side] of [[a, b, 0], [b, a, 1]]) {
          const s = stats.get(me);
          s.played++;
          const vs = (s.vs[FIGHTERS[them].id] ??= { played: 0, won: 0 });
          vs.played++;
          if (r.winner === side) { s.won++; vs.won++; } else if (r.winner < 0) s.draws++;
        }
      }
    }
  }
  return [...stats.values()].map((s) => ({ ...s, rate: s.played ? s.won / s.played : 0 }));
}
