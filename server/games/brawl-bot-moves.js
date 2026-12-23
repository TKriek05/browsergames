// Rammelrand bots: which button and stick give which move, which move reaches
// a target (straight from the frame data), and what may follow a hit (combo
// routes). Plain tables: picking a move is a handful of comparisons.
import { BTN } from '../../shared/messages.js';
import { ACT, FIGHTERS } from '../../shared/games/brawl-fighters.js';

// act → [button, stick x along facing (-1 back, 0, 1 forward), stick y (-1 up, 1 down)]
export const INPUT = {
  [ACT.JAB1]: [BTN.A, 0, 0], [ACT.FTILT]: [BTN.A, 1, 0], [ACT.UTILT]: [BTN.A, 0, -1], [ACT.DTILT]: [BTN.A, 0, 1],
  [ACT.FSMASH]: [BTN.R, 1, 0], [ACT.USMASH]: [BTN.R, 0, -1], [ACT.DSMASH]: [BTN.R, 0, 1],
  [ACT.NAIR]: [BTN.A, 0, 0], [ACT.FAIR]: [BTN.A, 1, 0], [ACT.BAIR]: [BTN.A, -1, 0], [ACT.UAIR]: [BTN.A, 0, -1], [ACT.DAIR]: [BTN.A, 0, 1],
  [ACT.NSPEC]: [BTN.B, 0, 0], [ACT.SSPEC]: [BTN.B, 1, 0], [ACT.USPEC]: [BTN.B, 0, -1], [ACT.DSPEC]: [BTN.B, 0, 1],
  [ACT.GRAB]: [BTN.L, 0, 0],
  [ACT.FTHROW]: [0, 1, 0], [ACT.BTHROW]: [0, -1, 0], [ACT.UTHROW]: [0, 0, -1], [ACT.DTHROW]: [0, 0, 1],
};
const GROUND = [ACT.JAB1, ACT.FTILT, ACT.UTILT, ACT.DTILT, ACT.FSMASH, ACT.USMASH, ACT.DSMASH, ACT.GRAB, ACT.NSPEC, ACT.SSPEC, ACT.DSPEC];
const AIR = [ACT.NAIR, ACT.FAIR, ACT.BAIR, ACT.UAIR, ACT.DAIR, ACT.NSPEC, ACT.SSPEC];
const KILL = new Set([ACT.FSMASH, ACT.USMASH, ACT.DSMASH, ACT.SSPEC, ACT.BAIR, ACT.FAIR, ACT.DSPEC]);
const STARTER = new Set([ACT.DTILT, ACT.UTILT, ACT.GRAB, ACT.NAIR, ACT.JAB1, ACT.UAIR]);

// What may follow a hit with this move: [act, needs a jump first].
export const ROUTES = {
  [ACT.JAB1]: [[ACT.JAB1, 0]], [ACT.JAB2]: [[ACT.JAB1, 0]],
  [ACT.DTILT]: [[ACT.FTILT, 0], [ACT.UTILT, 0], [ACT.GRAB, 0], [ACT.FSMASH, 0]],
  [ACT.UTILT]: [[ACT.UTILT, 0], [ACT.UAIR, 1]],
  [ACT.NAIR]: [[ACT.FTILT, 0], [ACT.JAB1, 0], [ACT.FAIR, 0]],
  [ACT.UAIR]: [[ACT.UAIR, 1], [ACT.USPEC, 0]],
  [ACT.FAIR]: [[ACT.FAIR, 0], [ACT.NAIR, 0]],
  [ACT.DASHATK]: [[ACT.UAIR, 1], [ACT.UTILT, 0]],
  [ACT.UTHROW]: [[ACT.UAIR, 1]],
  [ACT.DTHROW]: [[ACT.FAIR, 1], [ACT.NAIR, 1], [ACT.UTILT, 0]],
  [ACT.FTILT]: [[ACT.DASHATK, 0]],
};

// Per fighter: every pickable move with its reach box, sorted by first active tick.
export const PLANS = FIGHTERS.map((F) => ({
  ground: GROUND.map((a) => ({ act: a, m: F.moves[a] })).sort((x, y) => x.m.reach.start - y.m.reach.start),
  air: AIR.map((a) => ({ act: a, m: F.moves[a] })).sort((x, y) => x.m.reach.start - y.m.reach.start),
}));

// Does this move reach someone at (fx forward, dy up) relative to your feet?
// A little slack, more for slow moves (they move in the meantime).
export function reaches(m, fx, dy, F) {
  const r = m.reach;
  const slack = 0.25 + r.start * 0.04;
  return fx > r.x0 - F.w - slack && fx < r.x1 + F.w + slack && dy > r.y0 - 2 - slack && dy < r.y1 + slack;
}

// The best move against a target at (fx, dy): kill moves when they have a lot
// of damage, combo starters when they are fresh. Returns an act or -1.
export function pickMove(fi, air, fx, dy, pct, cfg, rng, F, once) {
  const list = air ? PLANS[fi].air : PLANS[fi].ground;
  let best = -1;
  let bestScore = -Infinity;
  for (const { act, m } of list) {
    if (act === ACT.SSPEC && once & 4) continue;
    if (!reaches(m, fx, dy, F)) continue;
    let score = rng() * 2 - m.reach.start * 0.25;
    if (KILL.has(act)) score += pct > 90 ? 2.5 * cfg.smash * 3 : -1 + cfg.smash;
    if (STARTER.has(act)) score += pct < 60 ? 1.2 * cfg.combo + 0.3 : 0;
    if (act === ACT.GRAB) score += cfg.grab * 4 - 0.8;
    if (act >= ACT.NSPEC && act <= ACT.DSPEC) score += cfg.special * 3 - 0.8;
    if (score > bestScore) {
      bestScore = score;
      best = act;
    }
  }
  return best;
}
