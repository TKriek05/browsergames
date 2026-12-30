#!/usr/bin/env node
// Kermisknokkers balance tool: server bots play every fighter against every
// other one (both sides), headless, and the win rate per fighter comes out.
//
//   node tools/duel-balance.js                       # 6 matches per pair and side, hard bots
//   node tools/duel-balance.js --games 20 --level normal
//   node tools/duel-balance.js --fighters ringo,henk --games 40 --matrix
//
// Options: --games N, --seed S, --level easy|normal|hard, --fighters a,b, --matrix (win rate per pair).
// What counts as "not extreme" is checked by test/duel-balance.test.js (BALANCE_RANGE).
import { roundRobin } from './duel/sim.js';
import { FIGHTERS } from '../shared/games/duel.js';

function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    a[key] = argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[++i] : true;
  }
  return a;
}

const a = parseArgs(process.argv.slice(2));
const games = a.games ? Number(a.games) : 6;
const level = typeof a.level === 'string' ? a.level : 'hard';
let fighters = null;
if (typeof a.fighters === 'string') {
  fighters = a.fighters.split(',').map((id) => {
    const i = FIGHTERS.findIndex((f) => f.id === id.trim());
    if (i < 0) throw new Error(`onbekend karakter '${id}' (kies uit ${FIGHTERS.map((f) => f.id).join(', ')})`);
    return i;
  });
}
const t0 = Date.now();
const rows = roundRobin({ games, seed: a.seed ? Number(a.seed) : 1, level, fighters }).sort((x, y) => y.rate - x.rate);
const pct = (v) => `${Math.round(v * 100)}%`.padStart(4);
console.log(`Kermisknokkers-balans: ${games} potjes per paar en kant, bots ${level} (${((Date.now() - t0) / 1000).toFixed(1)} s)\n`);
console.log('Karakter            winst  gespeeld  gelijk');
for (const r of rows) console.log(`${r.name.padEnd(20)}${pct(r.rate)}   ${String(r.played).padStart(6)}  ${String(r.draws).padStart(6)}`);
if (a.matrix) {
  const ids = rows.map((r) => r.id);
  console.log(`\nWinst van de rij tegen de kolom:\n${''.padEnd(9)}${ids.map((id) => id.slice(0, 6).padStart(7)).join('')}`);
  for (const r of rows) console.log(`${r.id.padEnd(9)}${ids.map((id) => (r.vs[id] ? pct(r.vs[id].won / r.vs[id].played).padStart(7) : '      -')).join('')}`);
}
