// Smoke test of the Rammelrand balance tool (tools/brawl-balance.js): two
// fighters, one stage, two games, headless. Checks the plan, the records,
// determinism, the summary and the text report.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, runPlan } from '../tools/brawl/plan.js';
import { summarize, formatSummary } from '../tools/brawl/report.js';
import { fighters, stages } from '../tools/brawl/adapter.js';
import { runMatch } from '../tools/brawl/sim.js';
import { parseArgs } from '../tools/brawl-balance.js';

const two = fighters().slice(0, 2).map((f) => f.id);
const stage = stages()[0].id;

test('the adapter finds the roster and the stages', () => {
  const list = fighters();
  assert.ok(list.length >= 2);
  for (const f of list) {
    assert.equal(typeof f.id, 'string');
    assert.ok(f.moves.length > 10, `${f.id} has moves`);
  }
  assert.ok(stages().length >= 1);
});

test('two fighters, two games: records, summary and report', async () => {
  const opts = parseArgs(['--fighters', two.join(','), '--stages', stage, '--games', '2', '--ffa', '0', '--seed', '5']);
  const specs = buildPlan(opts);
  assert.equal(specs.length, 2);
  assert.deepEqual(specs[1].fighters, [...specs[0].fighters].reverse(), 'sides alternate');
  const records = await runPlan(specs);
  for (const r of records) {
    assert.deepEqual(r.issues, []);
    assert.ok(r.winner === 0 || r.winner === 1);
    assert.ok(r.duration > 0 && r.duration < 420);
    const fell = r.per.reduce((n, p) => n + p.falls, 0);
    const kos = r.per.reduce((n, p) => n + p.kos, 0);
    const self = r.per.reduce((n, p) => n + p.selfFalls + p.hazardFalls, 0);
    assert.equal(fell, kos + self, 'every fall is a KO, a self-destruct or the stage');
    assert.ok(r.per.every((p) => p.dealt > 0 && p.taken > 0));
  }
  const sum = summarize(records, opts);
  assert.equal(sum.counted, 2);
  const [a, b] = sum.fighters.filter((f) => f.games);
  assert.equal(a.duelWin + b.duelWin, 100);
  assert.ok(a.moves.some((m) => m.uses > 0 && m.dmgPerHit > 0));
  const text = formatSummary(sum);
  assert.match(text, new RegExp(a.name));
  assert.match(text, /1v1-matrix/);
  assert.match(text, /Ongeldige toestanden: 0/);
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(sum)));
});

test('a match is the same for the same seed', () => {
  const spec = { fighters: [0, 1], stage, seed: 99, levels: ['hard', 'normal'] };
  const x = runMatch(spec);
  const y = runMatch(spec);
  assert.deepEqual(x, y);
});
