// Rammelrand balance tool: which matches to play (the matrix), and playing
// them, on worker threads when asked. Match seeds follow from the base seed
// and the match itself, so a run is the same whatever --jobs is.
import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { fighters as rosterOf, stages as stagesOf, LEVELS } from './adapter.js';
import { runMatch, mixSeed } from './sim.js';
import { createRng } from '../../shared/rng.js';

const FFA_SIZE = 4;

// opts: { games, seed, level ('easy'|'normal'|'hard'|'mix'), ffa (lineups), fighters?: [id], stages?: [id],
//         mirror, lives, items }
export function buildPlan(opts) {
  const roster = rosterOf().filter((f) => !opts.fighters || opts.fighters.includes(f.id));
  const stages = stagesOf().filter((s) => !opts.stages || opts.stages.includes(s.id));
  const games = Math.max(1, opts.games ?? 4);
  const base = opts.seed >>> 0;
  const specs = [];
  const levelsFor = (n, seed) => {
    if (opts.level !== 'mix') return Array(n).fill(opts.level ?? 'hard');
    const rng = createRng(mixSeed(seed, 'levels'));
    return Array.from({ length: n }, () => LEVELS[Math.floor(rng() * LEVELS.length)]);
  };
  const add = (kind, fighters, stage, seed) => specs.push({
    kind, fighters, stage, seed, levels: levelsFor(fighters.length, seed), lives: opts.lives, items: opts.items,
  });
  for (let i = 0; i < roster.length; i++) {
    for (let j = opts.mirror ? i : i + 1; j < roster.length; j++) {
      for (const s of stages) {
        for (let g = 0; g < games; g++) {
          const a = roster[i].index;
          const b = roster[j].index;
          // Alternate sides: the spawn on the left and the right are not quite the same.
          add('duel', g % 2 ? [b, a] : [a, b], s.id, mixSeed(base, 'duel', a, b, s.id, g));
        }
      }
    }
  }
  // Free-for-alls: lineups from shuffled rosters, so every fighter shows up about as often.
  const size = Math.min(FFA_SIZE, roster.length);
  const rng = createRng(mixSeed(base, 'ffa'));
  const pool = [];
  for (let l = 0; l < (opts.ffa ?? 0) && size >= 3; l++) {
    if (pool.length < size) {
      const deck = roster.map((f) => f.index);
      for (let k = deck.length - 1; k > 0; k--) {
        const r = Math.floor(rng() * (k + 1));
        [deck[k], deck[r]] = [deck[r], deck[k]];
      }
      pool.push(...deck.filter((x) => !pool.includes(x)));
    }
    const lineup = pool.splice(0, size);
    for (const s of stages) {
      for (let g = 0; g < games; g++) {
        const order = lineup.map((_, k) => lineup[(k + g) % size]); // rotate the spawns
        add('ffa', order, s.id, mixSeed(base, 'ffa', l, s.id, g));
      }
    }
  }
  return specs;
}

const play = (spec) => ({ kind: spec.kind, ...runMatch(spec) });

// Plays all specs; onProgress(done, total). Returns the records in plan order.
export async function runPlan(specs, { jobs = 1, onProgress } = {}) {
  const n = Math.max(1, Math.min(jobs === 0 ? availableParallelism() : jobs, specs.length));
  const out = new Array(specs.length);
  let done = 0;
  if (n === 1) {
    for (let i = 0; i < specs.length; i++) {
      out[i] = play(specs[i]);
      onProgress?.(++done, specs.length);
    }
    return out;
  }
  let next = 0;
  await Promise.all(Array.from({ length: n }, () => new Promise((resolve, reject) => {
    const w = new Worker(new URL('./worker.js', import.meta.url));
    const feed = () => {
      if (next >= specs.length) {
        w.terminate().then(resolve);
        return;
      }
      const i = next++;
      w.postMessage({ i, spec: specs[i] });
    };
    w.on('message', ({ i, rec }) => {
      out[i] = rec;
      onProgress?.(++done, specs.length);
      feed();
    });
    w.on('error', reject);
    feed();
  })));
  return out;
}

export { play };
