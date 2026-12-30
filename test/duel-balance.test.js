// Kermisknokkers balance: server bots play every character against every
// other one (both sides, fixed seeds). No character may win extremely often
// or rarely. Wider check by hand: node tools/duel-balance.js --games 20 --matrix
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roundRobin } from '../tools/duel/sim.js';

const BALANCE_RANGE = [0.3, 0.7];
const GAMES = 20; // per pair and side = 360 per character; with 5 the noise alone was ±10 %

for (const level of ['hard', 'normal']) {
  test(`balance (${level} bots): every character wins between 30 % and 70 %`, () => {
    const rows = roundRobin({ games: GAMES, seed: 11, level });
    for (const r of rows) {
      assert.ok(r.rate >= BALANCE_RANGE[0] && r.rate <= BALANCE_RANGE[1], `${r.name}: ${Math.round(r.rate * 100)} %`);
    }
    // Draws are rare: a fight usually ends in a winner.
    const draws = rows.reduce((n, r) => n + r.draws, 0) / 2;
    const played = rows.reduce((n, r) => n + r.played, 0) / 2;
    assert.ok(draws / played < 0.05, `draws ${draws}/${played}`);
  });
}
