// The worker pool for strong bots: sharing, limits and recovery.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { AiPool } from '../server/ai/pool.js';
import { chooseMove, configureAi, shutdownAi } from '../server/ai/index.js';
import { ENGINES } from '../server/ai/engines.js';

// A pool with fake workers; the test decides when a search is done.
function fakePool(size) {
  const started = [];
  const pool = new AiPool(size, () => {
    const w = new EventEmitter();
    w.unref = () => {};
    w.terminate = () => { w.stopped = true; };
    w.postMessage = (msg) => started.push({ ...msg, worker: w });
    return w;
  });
  const run = (name, owner, extra = {}) => pool.run({ gameId: name, owner, ...extra }, 5000);
  const finish = (k) => started[k].worker.emit('message', { id: started[k].id, move: `move ${started[k].gameId}` });
  return { pool, started, run, finish, names: () => started.map((s) => s.gameId).join(' ') };
}

test('one search at a time per owner, also with free workers', async () => {
  const { pool, run, finish, names } = fakePool(3);
  const first = run('a1', 'a');
  run('a2', 'a');
  run('b1', 'b');
  assert.equal(names(), 'a1 b1');
  finish(0);
  assert.equal(await first, 'move a1');
  assert.equal(names(), 'a1 b1 a2');
  pool.terminate();
});

test('owners take turns: many games of one do not hold up another', () => {
  const { pool, run, finish, names } = fakePool(1);
  for (let i = 1; i <= 4; i++) run(`a${i}`, 'a');
  run('b1', 'b');
  for (let i = 0; i < 4; i++) finish(i);
  assert.equal(names(), 'a1 b1 a2 a3 a4');
  pool.terminate();
});

test('full thinking time on a quiet server, less when many are waiting', () => {
  const { pool, started, run, finish } = fakePool(1);
  run('g0', 'o0');
  for (let i = 1; i <= 8; i++) run(`g${i}`, `o${i}`);
  for (let i = 0; i < 8; i++) finish(i);
  assert.deepEqual(started.map((s) => s.timeScale), [1, 0.25, 0.25, 0.25, 0.5, 0.5, 0.5, 1, 1]);
  pool.terminate();
});

test('the queue is limited and forgets searches nobody needs', async () => {
  const { pool, run, finish, names } = fakePool(1);
  let over = false;
  run('now', 'x');
  const old = run('old', 'a', { isStale: () => over });
  for (let i = 0; i < 63; i++) run(`g${i}`, `o${i}`);
  await assert.rejects(run('extra', 'y'), /queue full/);
  over = true;
  run('fits', 'z');
  assert.equal(await old, null);
  finish(0);
  assert.equal(names(), 'now g0');
  pool.terminate();
});

test('a stopped worker never gets another search', async () => {
  const { pool, started, run } = fakePool(1);
  const slow = pool.run({ gameId: 'slow' }, 20);
  run('next', 'b');
  await assert.rejects(slow, /timeout/);
  assert.equal(started.length, 2);
  assert.ok(started[0].worker.stopped);
  assert.notEqual(started[1].worker, started[0].worker);
  started[0].worker.emit('exit');
  assert.equal(pool.workers.length, 1);
  pool.terminate();
});

test('failed searches are counted: at most one log line per interval', async (t) => {
  const lines = [];
  configureAi({ workers: 1, logIntervalMs: 50, log: { warn: (msg, data) => lines.push({ msg, data }) } });
  t.after(() => shutdownAi());
  const [light] = Object.keys(ENGINES).filter((id) => !ENGINES[id].worker);
  const [heavy] = Object.keys(ENGINES).filter((id) => ENGINES[id].worker);
  t.mock.method(ENGINES[light], 'pick', () => { throw new Error('test error'); });
  for (let i = 0; i < 3; i++) assert.equal(await chooseMove(light, {}, 0, 'easy'), null);
  assert.deepEqual(lines, [{ msg: 'bot search failed', data: { 'engine error': 1, example: `${light}: test error` } }]);

  t.mock.method(AiPool.prototype, 'run', () => Promise.reject(new Error('ai queue full')));
  assert.equal(await chooseMove(heavy, {}, 0, 'easy'), null);
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(lines.length, 2);
  assert.deepEqual(lines[1].data, { 'engine error': 2, 'ai queue full': 1, example: `${light}: test error` });
});
