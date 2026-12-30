#!/usr/bin/env node
// Krochtkruipers balance tool: two server bots play whole runs with every
// pair of classes, headless, and the win rate per class comes out.
//
//   node tools/crypt-balance.js                            # 4 runs per pair, normal bots
//   node tools/crypt-balance.js --games 20 --bots hard --level zwaar --matrix
//
// Options: --games N, --seed S, --bots easy|normal|hard, --length kort|normaal|lang,
// --level makkelijk|normaal|zwaar, --matrix (win rate per pair).
// What counts as "not extreme" is checked by test/crypt-balance.test.js.
import { classTable } from './crypt/sim.js';
import { CLASSES } from '../shared/games/crypt.js';

const a = {};
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (!argv[i].startsWith('--')) continue;
  a[argv[i].slice(2)] = argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[++i] : true;
}
const opts = { games: Number(a.games ?? 4), seed: Number(a.seed ?? 1), bots: a.bots ?? 'normal', length: a.length ?? 'normaal', level: a.level ?? 'normaal' };
const t0 = Date.now();
const { rows, all } = classTable(opts);
const pct = (v) => `${Math.round(v * 100)}%`.padStart(5);
console.log(`Krochtkruipers: ${all.runs} runs, bots ${opts.bots}, ${opts.length}, ${opts.level} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
console.log(`gehaald ${pct(all.rate)}, gemiddeld ${Math.round(all.seconds)} s, meeste monsters tegelijk ${all.maxFoes}, vastgelopen ${all.stuck}\n`);
console.log('Klasse        gehaald  voortgang  aandeel schade  neer per run');
for (const r of [...rows].sort((x, y) => y.rate - x.rate)) {
  console.log(`${r.name.padEnd(14)}${pct(r.rate)}      ${pct(r.progress)}           ${pct(r.share)}          ${r.downs.toFixed(1).padStart(4)}`);
}
if (a.matrix) {
  console.log(`\nGehaald per paar:\n${''.padEnd(12)}${CLASSES.map((c) => c.name.slice(0, 7).padStart(8)).join('')}`);
  const all2 = rows.flatMap((r) => Object.values(r.vs));
  CLASSES.forEach((c, i) => {
    const cells = CLASSES.map((_, j) => all2.find((v) => v.a === Math.min(i, j) && v.b === Math.max(i, j)));
    console.log(c.name.padEnd(12) + cells.map((v) => pct(v.won / v.runs).padStart(8)).join(''));
  });
}
