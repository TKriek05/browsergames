// Rammelrand shots on the client: the records from the snapshots (state at the
// snapshot's tick), flown on with the shared flyShot to the tick being drawn.
// End records take one away; running out, walls and the blast zone end it here
// just like on the server. A snapshot with the slow section (in PLAY) holds every
// live shot: the list is made equal to it, so a missed record never lasts. Pure (no DOM), so it can be tested.
import { ARCADE_PHASE } from '../../../shared/games/arcade.js';
import { SHOT } from '../../../shared/games/brawl-effects.js';
import { createShot, copyShot, flyShot, shotOf } from '../../../shared/games/brawl-shots.js';

const MAX = 32;
const MAX_STEPS = 240; // further behind than this: not worth flying any more
const STALE = 30; // not drawn for this many ticks: take the record's place instead of flying there

export function createShotStore() {
  const pool = Array.from({ length: MAX }, () => ({ base: createShot(), cur: createShot(), t0: 0, tc: 0, on: false }));
  const spec = (roster, sh) => {
    const m = roster[sh.fighter]?.moves[sh.act];
    return m ? shotOf(m) : null;
  };
  const find = (id) => pool.find((p) => p.on && p.base.id === id);
  // Is sh (a record at `tick`) the shot p already flies? Then its life ran down just as far.
  const same = (p, sh, tick) => {
    const b = p.base;
    return b.act === sh.act && b.slot === sh.slot && b.fighter === sh.fighter
      && sh.life === (p.base.kind === SHOT.HOOK ? b.life : b.life - (tick - p.t0));
  };

  return {
    // L: a decoded snapshot ({ tick, phase, slow, shots, ended }).
    apply(L, roster) {
      for (const id of L.ended) {
        const p = find(id);
        if (p) p.on = false;
      }
      if (L.slow && L.phase === ARCADE_PHASE.PLAY) {
        for (const p of pool) if (p.on && !L.shots.some((sh) => sh.id === p.base.id)) p.on = false;
      }
      for (const sh of L.shots) {
        const P = spec(roster, sh);
        if (!P) continue;
        const old = find(sh.id);
        if (old && same(old, sh, L.tick)) {
          if (L.tick - old.tc <= STALE) continue; // flying well: leave it alone
          sh.age = old.base.age + L.tick - old.t0;
        }
        const p = old ?? pool.find((o) => !o.on);
        if (!p) continue;
        sh.kind = P.k;
        copyShot(p.base, sh);
        copyShot(p.cur, sh);
        p.t0 = p.tc = L.tick;
        p.on = true;
      }
    },

    // Every shot at tick k (fractional): fn(shot, frac) with the shot at floor(k).
    each(k, S, roster, fn) {
      const kt = Math.floor(k);
      for (const p of pool) {
        if (!p.on) continue;
        if (kt < p.tc) {
          copyShot(p.cur, p.base); // drawn further back than before: from the record again
          p.tc = p.t0;
        }
        if (kt - p.tc > MAX_STEPS) {
          p.on = false;
          continue;
        }
        const P = spec(roster, p.cur);
        while (p.tc < kt) {
          if (!flyShot(p.cur, P, S)) {
            p.on = false;
            break;
          }
          p.tc++;
        }
        if (p.on) fn(p.cur, kt >= p.t0 ? k - kt : 0, P);
      }
    },

    clear() {
      for (const p of pool) p.on = false;
    },
  };
}
