// Entry point for bot moves: light engines run inline, heavy ones in the
// worker pool. Always resolves; on errors/timeouts the caller gets null and
// falls back to a random legal move.
import { ENGINES } from './engines.js';
import { AiPool } from './pool.js';

// Extra time on top of an engine's own budget before we kill the worker.
const TIMEOUT_MARGIN_MS = 1500;

let pool = null;
let workers = 2;

// Number of worker threads (config.aiWorkers), before the first search.
export function configureAi(options) {
  workers = options.workers;
}

export function hasEngine(gameId) {
  return Object.hasOwn(ENGINES, gameId);
}

// owner: who the search counts for (one at a time); isStale: the answer is no
// longer needed (game over, move taken back), so a waiting search is skipped.
export async function chooseMove(gameId, state, seat, level, { owner = null, isStale = null } = {}) {
  const engine = ENGINES[gameId];
  if (!engine) return null;
  try {
    if (!engine.worker) return engine.pick(state, seat, level, Math.random);
    pool ??= new AiPool(workers);
    return await pool.run({ gameId, state, seat, level, owner, isStale }, (engine.budgetMs?.[level] ?? 1000) + TIMEOUT_MARGIN_MS);
  } catch {
    return null;
  }
}

export function shutdownAi() {
  pool?.terminate();
  pool = null;
}
