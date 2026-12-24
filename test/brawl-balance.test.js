// Smoke test of the Rammelrand balance tool (tools/brawl-balance.js): two
// fighters, one stage, two games, headless. Checks the plan, the records,
// determinism, the summary and the text report.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, runPlan } from '../tools/brawl/plan.js';
import { summarize, formatSummary } from '../tools/brawl/report.js';
import { fighters, stages, createMatch, instrument } from '../tools/brawl/adapter.js';
import { ACT } from '../shared/games/brawl-moves.js';
import { withProef } from './brawl-proef.js';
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

test('instrumenting keeps the motor effects: luck reaches the blow, snares and burning are counted', () => {
  const m = createMatch({ fighters: [0, 1], stage, seed: 3 });
  while (!m.playing()) m.stepTick();
  const { game } = m;
  game.roster = withProef();
  const [a, b] = m.ents;
  a.fighter = 7;
  const got = [];
  instrument(game, m.room, { damage: (...x) => got.push(['hit', ...x]), extra: (...x) => got.push(['extra', ...x]) });
  const h = game.roster[7].moves[ACT.DSPEC].hits[0];
  b.burnN = 0;
  game._damage(a, b, h, ACT.DSPEC, 0, 5, 1, { burn: [2, 1, 3], stun: 33 });
  assert.equal(b.s.stun, 33, 'the luck argument is passed on');
  game._burns();
  const snare = game.roster[7].moves[ACT.DTILT].shot;
  game._shotOn(a, b, game.roster[b.fighter], null, snare, { act: ACT.DTILT, kind: snare.k, ch: 0 }, 1);
  assert.deepEqual(got, [['hit', 0, 1, ACT.DSPEC, 5], ['extra', 0, 1, 3], ['hit', 0, 1, ACT.DTILT, 2]]);
});
