#!/usr/bin/env node
// Tuimelrace: how well do the bots get round each course? Headless, no server.
//
//   node tools/tumble-courses.js [--seeds 40] [--only klok,polder] [--limit 120]
//
// Per course: length, checkpoints, and per bot level the share that finishes
// alone within the limit, the median time and the falls per run.
import { TUMBLE_COURSES, buildCourse } from '../shared/maps/tumble-courses.js';
import { createRunner, placeRunner, stepRunner, EV } from '../shared/physics/tumble.js';
import { createTumbleBot, stepTumbleBot, beginBotTick } from '../server/games/tumble-bots.js';
import { createRng } from '../shared/rng.js';

const arg = (name, def) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : def);
const SEEDS = Number(arg('--seeds', 40));
const LIMIT = Number(arg('--limit', 120));
const ONLY = arg('--only', '').split(',').filter(Boolean);

function run(C, level, seed, limit) {
  const e = { s: createRunner(seed % 6), bot: createTumbleBot(level), done: false };
  placeRunner(e.s, C, 0, 0);
  const rng = createRng(seed * 31 + 7);
  const falls = [];
  let hits = 0;
  let t = 0;
  for (; t < limit * 30 && e.s.y < C.finishY; t++) {
    beginBotTick();
    const y = e.s.y;
    const btn = stepTumbleBot(e, C, [e], rng);
    const ev = stepRunner(e.s, C, e.bot.wx, e.bot.wy, btn);
    if (ev & EV.RESPAWN) falls.push(Math.round(y / 10) * 10);
    if (ev & EV.HIT) hits++;
  }
  return { ok: e.s.y >= C.finishY, t: t / 30, falls, hits, y: e.s.y };
}

for (const { id, name } of TUMBLE_COURSES) {
  if (ONLY.length && !ONLY.includes(id)) continue;
  const C0 = buildCourse(id, 1);
  let line = `${name.padEnd(22)} ${String(Math.round(C0.finishY)).padStart(4)} m  ${C0.checkpoints.length} cp`;
  const where = {};
  for (const level of ['easy', 'normal', 'hard']) {
    const runs = Array.from({ length: SEEDS }, (_, i) => run(buildCourse(id, (i * 7919 + 1) & 0xffff), level, i, LIMIT));
    const times = runs.filter((r) => r.ok).map((r) => r.t).sort((a, b) => a - b);
    const falls = runs.reduce((n, r) => n + r.falls.length, 0) / SEEDS;
    for (const r of runs) {
      for (const y of r.falls) where[y] = (where[y] ?? 0) + 1;
      if (!r.ok) where[`vast@${Math.round(r.y)}`] = (where[`vast@${Math.round(r.y)}`] ?? 0) + 1;
    }
    line += ` | ${level} ${Math.round((times.length / SEEDS) * 100)}% ${(times[times.length >> 1] ?? 0).toFixed(0)} s, ${falls.toFixed(1)}x`;
  }
  console.log(line);
  if (process.argv.includes('--where')) {
    console.log('   ', Object.entries(where).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([y, n]) => `${y}: ${n}`).join('  '));
  }
}
