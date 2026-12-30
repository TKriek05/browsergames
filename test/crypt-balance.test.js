// Krochtkruipers balance: two bots play whole runs with every pair of
// classes (fixed seeds). No class may drag a team down or carry it.
// Wider check by hand: node tools/crypt-balance.js --games 20 --matrix
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classTable } from '../tools/crypt/sim.js';

const RANGE = 0.22; // win rate of a class against the average of all runs
const SHARE = [0.33, 0.67]; // share of the damage in its team

test('balance: every class wins about as often as the others and does its part', () => {
  const { rows, all } = classTable({ games: 8, seed: 21 });
  assert.equal(all.stuck, 0, 'a run never ended');
  assert.ok(all.rate > 0.5 && all.rate < 0.92, `normal bots win ${Math.round(all.rate * 100)} %`);
  for (const r of rows) {
    assert.ok(Math.abs(r.rate - all.rate) <= RANGE, `${r.name}: ${Math.round(r.rate * 100)} % against ${Math.round(all.rate * 100)} % on average`);
    assert.ok(r.share >= SHARE[0] && r.share <= SHARE[1], `${r.name}: ${Math.round(r.share * 100)} % of the damage`);
  }
});

test('balance: heavier is really heavier', () => {
  const easy = classTable({ games: 2, seed: 5, level: 'makkelijk' }).all.rate;
  const heavy = classTable({ games: 2, seed: 5, level: 'zwaar' }).all.rate;
  assert.ok(easy > heavy + 0.25, `makkelijk ${easy.toFixed(2)}, zwaar ${heavy.toFixed(2)}`);
});
