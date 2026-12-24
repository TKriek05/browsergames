#!/usr/bin/env node
// Rammelrand balance tool: lets server bots play every fighter against every
// other on every stage, headless and faster than real time (no network, no
// server), and reports win rates, damage per move, kills, self-destructs,
// match length, unused moves and states that should never happen.
//
//   node tools/brawl-balance.js                         # all fighters, all stages, 4 games per pair and stage
//   node tools/brawl-balance.js --games 10 --jobs 0     # 10 per pair, on all CPU cores
//   node tools/brawl-balance.js --fighters wekker,ketel --stages zolder --games 20
//   node tools/brawl-balance.js --ffa 6 --level mix     # 6 free-for-all lineups of 4, bot levels mixed
//   node tools/brawl-balance.js --json out.json         # also write everything as JSON (--json - = JSON on stdout only)
//
// Options: --games N, --seed S, --level easy|normal|hard|mix (default hard), --ffa N (default 3),
// --fighters a,b, --stages a,b, --mirror (also X vs X), --lives N (default 3), --items,
// --jobs N (0 = all cores), --no-moves (leave out the per-move tables), --quiet (no progress).
// The game itself lives behind tools/brawl/adapter.js: only that file knows the roster.
import { writeFileSync } from 'node:fs';
import { buildPlan, runPlan } from './brawl/plan.js';
import { summarize, formatSummary } from './brawl/report.js';
import { fighters, stages, LEVELS } from './brawl/adapter.js';

export function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const val = argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[++i] : true;
    a[key] = val;
  }
  const list = (v) => (typeof v === 'string' ? v.split(',').map((x) => x.trim()).filter(Boolean) : undefined);
  const num = (v, d) => (v === undefined || v === true ? d : Number(v));
  return {
    games: num(a.games, 4), seed: num(a.seed, 1), level: typeof a.level === 'string' ? a.level : 'hard',
    ffa: num(a.ffa, 3), fighters: list(a.fighters), stages: list(a.stages), mirror: !!a.mirror,
    lives: num(a.lives, 3), items: !!a.items, jobs: num(a.jobs, 1), json: a.json, moves: !a['no-moves'], quiet: !!a.quiet,
  };
}

function check(opts) {
  const ids = new Set(fighters().map((f) => f.id));
  const st = new Set(stages().map((s) => s.id));
  for (const f of opts.fighters ?? []) if (!ids.has(f)) throw new Error(`onbekende vechter '${f}' (kies uit ${[...ids].join(', ')})`);
  for (const s of opts.stages ?? []) if (!st.has(s)) throw new Error(`onbekend podium '${s}' (kies uit ${[...st].join(', ')})`);
  if (opts.level !== 'mix' && !LEVELS.includes(opts.level)) throw new Error(`onbekend niveau '${opts.level}'`);
  if (!Number.isInteger(opts.games) || opts.games < 1) throw new Error('--games moet een heel getal ≥ 1 zijn');
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  check(opts);
  const specs = buildPlan(opts);
  const jsonOnly = opts.json === '-';
  const t0 = Date.now();
  const progress = opts.quiet || jsonOnly || !process.stderr.isTTY ? undefined : (d, n) => {
    if (d === n || d % 10 === 0) process.stderr.write(`\r${d}/${n} potjes`);
    if (d === n) process.stderr.write('\n');
  };
  const records = await runPlan(specs, { jobs: opts.jobs, onProgress: progress });
  const sum = summarize(records, {
    games: opts.games, seed: opts.seed, level: opts.level, ffa: opts.ffa, lives: opts.lives, items: opts.items,
    fighters: opts.fighters ?? null, stages: opts.stages ?? null, seconds: Math.round((Date.now() - t0) / 100) / 10,
  });
  if (jsonOnly) process.stdout.write(`${JSON.stringify({ summary: sum, records }, null, 1)}\n`);
  else {
    process.stdout.write(`${formatSummary(sum, { moves: opts.moves })}\n`);
    if (typeof opts.json === 'string') writeFileSync(opts.json, `${JSON.stringify({ summary: sum, records }, null, 1)}\n`);
    if (!opts.quiet) process.stderr.write(`klaar in ${sum.options.seconds} s\n`);
  }
  return sum;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then((sum) => {
    process.exitCode = sum.crashed || sum.issues.some((x) => x.kind === 'crash' || x.kind === 'NaN') ? 1 : 0;
  }, (err) => {
    process.stderr.write(`brawl-balance: ${err.message}\n`);
    process.exitCode = 2;
  });
}
