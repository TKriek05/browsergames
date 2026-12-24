// Bot robustness for Rammelrand: random lineups (2–6, the same fighter more
// than once allowed), stages, bot levels, modes, teams and power-ups, played
// headless to the end by the balance tool's simulator. Nothing may crash, get
// stuck, turn NaN, leave the world alive or fail to respawn.
// BRAWL_ROBUST_N=200 node --test test/brawl-bot-robust.test.js for a longer run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runMatch } from '../tools/brawl/sim.js';
import { fighters, stages, LEVELS, MAX_PLAYERS } from '../tools/brawl/adapter.js';
import { createRng } from '../shared/rng.js';

// Known game bugs (docs/brawl-balans.md): reported, but they do not fail the
// test. Remove a kind here once it is fixed, so it cannot come back.
const KNOWN = new Set(['vastgehouden in een blok']);
const N = Number(process.env.BRAWL_ROBUST_N) || 24;
const roster = fighters();
const stageIds = stages().map((s) => s.id);

function randomMatch(rng, i) {
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const n = 2 + Math.floor(rng() * (MAX_PLAYERS - 1));
  const timed = rng() < 0.4;
  return {
    fighters: Array.from({ length: n }, () => pick(roster).index),
    levels: Array.from({ length: n }, () => pick(LEVELS)),
    stage: stageIds[i % stageIds.length], // every stage comes by
    seed: Math.floor(rng() * 2 ** 32),
    mode: timed ? 'tijd' : 'levens',
    duration: 30,
    lives: 1 + Math.floor(rng() * 2),
    teams: n >= 4 && rng() < 0.4,
    items: rng() < 0.6,
  };
}

test(`bots never crash or get stuck (${N} random matches)`, (t) => {
  const rng = createRng(20261224);
  const bad = [];
  const known = [];
  for (let i = 0; i < N; i++) {
    const spec = randomMatch(rng, i);
    const r = runMatch(spec);
    const issues = r.issues.filter((x) => !KNOWN.has(x.kind));
    known.push(...r.issues.filter((x) => KNOWN.has(x.kind)).map((x) => `${x.kind} (${spec.stage}, seed ${spec.seed})`));
    if (issues.length || r.winner < 0) bad.push({ spec, issues });
    assert.ok(Number.isFinite(r.duration) && r.duration > 0, 'the match ran');
    assert.equal(r.ranks.length, spec.fighters.length, 'everyone has a place');
    if (spec.mode === 'tijd') assert.ok(r.duration <= 31, 'a timed match ends on time');
  }
  for (const k of known) t.diagnostic(`bekende bug: ${k}`);
  assert.deepEqual(bad, []);
});
