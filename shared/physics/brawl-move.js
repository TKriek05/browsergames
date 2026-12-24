// Rammelrand physics, part two: moving and colliding with the stage (floors,
// one-way platforms that may move, walls). Part of the shared deterministic step.
import { ACT, ONCE } from '../games/brawl-moves.js';
import { platX, platY } from '../maps/brawl-stages.js';
import { BR, EV, NONE, setAct, landAction } from './brawl-act.js';

const DT = 1 / 30;
const WALL_T = 3; // ticks a wall touch counts for a wall jump

export function move(s, S, F, k0, ax) {
  const solids = S.solids;
  const plats = S.plats;
  const n = solids.length;
  const px = s.x;
  const py = s.y;
  // Standing: ride along, walk, and see whether there is still ground.
  if (s.plat !== NONE) {
    s.x += s.vx * DT;
    if (s.plat < n) {
      const b = solids[s.plat];
      s.y = b.y;
      if (s.x < b.x0 - F.w * 0.5 || s.x > b.x1 + F.w * 0.5) s.plat = NONE;
    } else {
      const p = plats[s.plat - n];
      const nx = platX(p, k0 + 1);
      s.x += nx - platX(p, k0);
      s.y = platY(p, k0 + 1);
      if (s.x < nx - p.hw - F.w * 0.5 || s.x > nx + p.hw + F.w * 0.5) s.plat = NONE;
    }
    if (s.plat === NONE) {
      s.vy = 0;
      if (s.act === ACT.DASH || s.act === ACT.SHIELD || s.act === ACT.LAND) setAct(s, ACT.IDLE);
    }
    return 0;
  }
  s.x += s.vx * DT;
  s.y += s.vy * DT;
  // One-way platforms: only from above, only when falling.
  if (s.drop === 0) {
    for (let i = 0; i < plats.length; i++) {
      const p = plats[i];
      const y1 = platY(p, k0 + 1);
      if (s.y > y1) continue;
      const y0 = platY(p, k0);
      if (py < y0 - 0.01 || s.vy > 0) continue;
      const d = s.x - platX(p, k0 + 1);
      if (d > p.hw + F.w * 0.5 || d < -p.hw - F.w * 0.5) continue;
      s.y = y1;
      return touch(s, F, n + i, ax);
    }
  }
  for (let i = 0; i < n; i++) {
    const b = solids[i];
    if (s.y >= b.y || s.y + F.h <= b.b) continue;
    if (s.x + F.w <= b.x0 || s.x - F.w >= b.x1) continue;
    if (py >= b.y - 0.01 && s.vy <= 0) {
      if (s.x < b.x0 - F.w * 0.5 || s.x > b.x1 + F.w * 0.5) continue; // slides past the corner
      s.y = b.y;
      return touch(s, F, i, ax);
    }
    if (py + F.h <= b.b + 0.01 && s.vy > 0) {
      s.y = b.b - F.h;
      s.vy = 0;
      continue;
    }
    // Against the side: push out, and hop up when you press into the edge.
    const left = px < (b.x0 + b.x1) / 2;
    s.x = left ? b.x0 - F.w : b.x1 + F.w;
    s.wc = left ? WALL_T : -WALL_T; // the wall is to the right when you are left of the block
    const into = left ? ax > 0.3 : ax < -0.3;
    if (s.act === ACT.HURT) s.vx *= -0.5;
    else if (s.vx > 0 === left) s.vx = 0;
    const stuck = s.act === ACT.HURT || s.act === ACT.DIZZY || s.act === ACT.HELD;
    // Climbing (for who can): holding into the wall goes up, a while per flight.
    if (into && s.act === ACT.IDLE && s.cl < F.climb) {
      s.cl++;
      if (s.vy < F.climbV) s.vy = F.climbV;
      s.fast = 0;
      continue;
    }
    if (into && !(s.once & ONCE.HOP) && s.vy < 6 && s.y > b.y - BR.LEDGE_REACH && !stuck) {
      s.once |= ONCE.HOP;
      s.vy = BR.LEDGE_HOP;
      s.fast = 0;
      if (s.act !== ACT.IDLE) setAct(s, ACT.IDLE);
      return EV.HOP;
    }
  }
  return 0;
}

function touch(s, F, i, ax) {
  s.plat = i;
  s.jumps = F.airJumps;
  s.once = s.ad = s.wj = s.gl = s.cl = s.wc = 0;
  s.fast = 0;
  s.coy = BR.COYOTE;
  const ev = landAction(s, F, ax);
  s.vy = 0;
  return EV.LAND | ev;
}

