// Entry point for bot moves: light engines run inline, heavy ones in the
// worker pool. Always resolves; on errors/timeouts the caller gets null and
// falls back to a random legal move.
import { ENGINES } from './engines.js';
import { AiPool } from './pool.js';
import { createRefusalLog } from '../refusals.js';

// Extra time on top of an engine's own budget before we kill the worker.
const TIMEOUT_MARGIN_MS = 1500;
// Errors of the pool itself; anything else comes from an engine.
const POOL_ERRORS = new Set(['ai queue full', 'ai timeout', 'worker exited']);

let pool = null;
let workers = 2;
let failures = null; // counts failed searches: the bot then plays a random move

// Number of worker threads (config.aiWorkers) and the log, before the first search.
export function configureAi(options) {
  workers = options.workers;
  failures?.stop();
  failures = options.log ? createRefusalLog(options.log, options.logIntervalMs, { message: 'bot search failed', level: 'warn' }) : null;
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
  } catch (err) {
    const text = err?.message ?? String(err);
    if (POOL_ERRORS.has(text)) failures?.add(text);
    else failures?.add('engine error', `${gameId}: ${text}`);
    return null;
  }
}

export function shutdownAi() {
  failures?.stop();
  failures = null;
  pool?.terminate();
  pool = null;
}
