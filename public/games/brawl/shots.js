// Rammelrand shots on the client: the records from the snapshots (state at the
// snapshot's tick), flown on with the shared flyShot to the tick being drawn.
// End records take one away; running out, walls and the blast zone end it here
// just like on the server. Pure (no DOM), so it can be tested.
import { createShot, copyShot, flyShot, shotOf } from '../../../shared/games/brawl-shots.js';

const MAX = 32;
const MAX_STEPS = 240; // further behind than this: not worth flying any more

export function createShotStore() {
  const pool = Array.from({ length: MAX }, () => ({ base: createShot(), cur: createShot(), t0: 0, tc: 0, on: false }));
  const spec = (roster, sh) => {
    const m = roster[sh.fighter]?.moves[sh.act];
    return m ? shotOf(m) : null;
  };
  const find = (id) => pool.find((p) => p.on && p.base.id === id);

  return {
    // L: a decoded snapshot ({ tick, shots, ended }).
    apply(L, roster) {
      for (const id of L.ended) {
        const p = find(id);
        if (p) p.on = false;
      }
      for (const sh of L.shots) {
        const P = spec(roster, sh);
        if (!P) continue;
        const p = find(sh.id) ?? pool.find((o) => !o.on);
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
