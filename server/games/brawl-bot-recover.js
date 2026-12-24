// Rammelrand bots, over the edge: back to the nearest floor with whatever the
// fighter has (its stats and moves, never its name): jumps, wall jumps,
// climbing (by holding into the wall), an air dash, gliding, a side special
// that travels, an up special (aimed at the ledge when it teleports) and the
// air dodge, in an order that differs per try (hard bots vary it more).
import { BTN } from '../../shared/messages.js';
import { ACT, ONCE } from '../../shared/games/brawl-moves.js';
import { planFor, fighterOf } from './brawl-bot-moves.js';

export function nearestSolid(S, x) {
  let best = S.solids[0];
  let bestD = Infinity;
  for (const b of S.solids) {
    const d = x < b.x0 ? b.x0 - x : x > b.x1 ? x - b.x1 : 0;
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

function push(b, buttons, ticks = 2) {
  b.buttons = buttons;
  b.press = ticks;
}

export function recover(b, e, game) {
  const s = e.s;
  const S = game.stage;
  const rng = game.rng;
  const F = fighterOf(game, e);
  b.wait = Math.min(b.wait, 2);
  const f = nearestSolid(S, s.x);
  const toward = s.x < (f.x0 + f.x1) / 2 ? 1 : -1;
  if (s.y < f.b && s.x > f.x0 - 1.2 && s.x < f.x1 + 1.2) b.ax = -toward; // under the shelf: out first
  else b.ax = toward;
  const gap = s.x < f.x0 ? f.x0 - s.x : s.x > f.x1 ? s.x - f.x1 : 0;
  // Gliding: hold jump on the way down once the jumps are used up.
  if (F.glide > s.gl && s.jumps === 0 && s.vy < 0 && s.y > f.y - 2 && gap > 0.5 && (s.act === ACT.IDLE || s.act === ACT.FALL)) {
    push(b, BTN.X, 4);
    return;
  }
  if (s.act !== ACT.IDLE || s.vy > 3) return;
  if (s.y > 1.5 && gap < 5) return; // drifting is enough for now
  if (rng() > b.cfg.recover) return;
  if (s.wc !== 0 && s.wj < F.wallJump && s.y < f.y) {
    push(b, BTN.X); // off the wall
    return;
  }
  if (s.ad < F.airDash && gap > 3 && s.y > f.y - 2.5 && rng() < 0.6) {
    b.seq = 4; // double tap towards the stage
    b.seqDir = toward;
    return;
  }
  const plan = planFor(F);
  const late = rng() < 0.5 * b.cfg.recover; // save the double jump for later
  if (s.jumps > 0 && !(late && s.y > -1.5 && gap < 6)) push(b, BTN.X);
  else if (plan.sideTravel && !(s.once & ONCE.SIDE) && gap > 4 && s.y > -3 && rng() < 0.6) {
    b.ay = 0; // side special towards the stage
    push(b, BTN.B);
  } else if (!(s.once & ONCE.UP) && (s.y < 0.5 || gap > 6)) {
    b.ay = -1;
    b.ax *= 0.5; // still counts as "up", and turns towards the shelf
    push(b, BTN.B);
    if (plan.teleUp) {
      // Aim the teleport at a spot just over the edge (the stick counts when it goes).
      const tx = toward > 0 ? f.x0 + 1 : f.x1 - 1;
      const dx = tx - s.x;
      const dy = f.y + 1.2 - s.y;
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      b.aimAct = ACT.USPEC;
      b.aimX = dx / len;
      b.aimY = -dy / len;
    }
  } else if (s.jumps > 0) push(b, BTN.X);
  else if (!(s.once & ONCE.DODGE) && s.y < -1 && gap > 0.5) {
    b.ay = -0.7;
    push(b, BTN.Y);
  }
}
