// Rammelrand "Parcours": three stages in a row in one match. Pure rules shared
// by server and client: the courses, the round formats, points per round, the
// overall order and the course part of the slow snapshot section.
//
// Flow (server/games/brawl-course.js): pick fighters (first countdown only) →
// PLAY round 1 → ROUND_END (standings + the next stage) → the stage changes
// → short COUNTDOWN on the new stage → PLAY round 2 → … → END after round 3.
// Fighters stay the same for the whole course: no picking between rounds.
//
// Slow section, only when mode = COURSE (after u8 stage | mode << 3):
//   u16 round(2) | time(1) << 2 | plan[0](3) << 3 | plan[1](3) << 6 | plan[2](3) << 9
//   n × u8 course points so far (same order as the fighter rows)
import { BRAWL_STAGES, stageIndex } from '../maps/brawl-stages.js';

export const COURSE = {
  ROUNDS: 3,
  POINTS: [3, 2, 1], // 1st, 2nd, 3rd of a round; the rest get 0
  GAP_S: 6, // ROUND_END: standings and a look at the next stage
  READY_S: 4, // countdown on the new stage
  LIVES_LIMIT_S: 150, // a round on lives never takes longer
};

// Fixed courses (stage ids, in order) and the random one ('willekeurig').
export const COURSES = [
  { id: 'huiskamer', name: 'Huiskamer-trein', stages: ['vensterbank', 'zolder', 'speelkist'] },
  { id: 'klusdag', name: 'Klusdag', stages: ['werkbank', 'zolder', 'dakgoot'] },
  { id: 'noodweer', name: 'Noodweer', stages: ['dakgoot', 'vensterbank', 'werkbank'] },
  { id: 'willekeurig', name: 'Willekeurig', stages: null },
];

// Per round: short lives or a short time.
export const ROUND_FORMATS = {
  levens1: { lives: 1 }, levens2: { lives: 2 }, levens3: { lives: 3 },
  tijd60: { time: 60 }, tijd90: { time: 90 },
};

export const courseOf = (id) => COURSES.find((c) => c.id === id) ?? COURSES[0];
export const roundFormat = (id) => ROUND_FORMATS[id] ?? ROUND_FORMATS.levens2;
export const roundPoints = (place) => COURSE.POINTS[place] ?? 0;

// The stage indices of a course; random = three different stages from rng().
export function coursePlan(id, rng) {
  const c = courseOf(id);
  if (c.stages) return c.stages.map(stageIndex);
  const pool = BRAWL_STAGES.map((_, i) => i);
  const plan = [];
  for (let i = 0; i < COURSE.ROUNDS; i++) plan.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  return plan;
}

// Overall order: rounds played in full (a late joiner never ends above someone who
// played them all), points, then knock-offs, then the fewest falls.
// a, b: { full, pts, kos, falls } (course totals).
export const courseOrder = (a, b) => b.full - a.full || b.pts - a.pts || b.kos - a.kos || a.falls - b.falls;

// The standings, best first: [{ item, rank }], exactly equal totals share a rank.
// totalsOf(item) → { full, pts, kos, falls }. Both the results and the card use this.
export function courseRanking(items, totalsOf) {
  const rows = items.map((item) => ({ item, tot: totalsOf(item), rank: 0 })).sort((a, b) => courseOrder(a.tot, b.tot));
  rows.forEach((r, i) => { r.rank = i > 0 && courseOrder(rows[i - 1].tot, r.tot) === 0 ? rows[i - 1].rank : i + 1; });
  return rows;
}

export function writeCourse(w, round, time, plan, points) {
  w.u16(round | (time ? 4 : 0) | (plan[0] << 3) | (plan[1] << 6) | (plan[2] << 9));
  for (const p of points) w.u8(Math.max(0, Math.min(255, p)));
}

export function readCourse(r, n) {
  const a = r.u16();
  const c = { round: a & 3, time: (a & 4) !== 0, plan: [(a >> 3) & 7, (a >> 6) & 7, (a >> 9) & 7], points: [] };
  for (let i = 0; i < n; i++) c.points.push(r.u8());
  return c;
}
