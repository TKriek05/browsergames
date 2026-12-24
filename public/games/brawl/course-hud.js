// Rammelrand "Parcours" HUD: the round tag during a round, and between rounds
// (and at the end) a card with the standings and a small sketch of the next stage.
import { drawText, roundRect } from '../../js/core/hudtext.js';
import { icon } from './icons.js';
import { ARCADE_PHASE } from '../common/arcade.js';
import { courseRanking } from '../../../shared/games/brawl-course.js';
import { BRAWL_STAGES, HAZ, platX, platY } from '../../../shared/maps/brawl-stages.js';

const PAPER = '#f6ecd6';
const INK = '#2b2028';
const SOFT = '#7a6a70';
export const HAZARD_NAME = { [HAZ.LAMP]: 'hanglamp', [HAZ.STAMP]: 'stempels', [HAZ.GUSH]: 'regenwater', [HAZ.WIND]: 'windvlagen', [HAZ.TRAIN]: 'opwindtrein' };
const SKY = { zolder: '#6b4a33', werkbank: '#8fa3a8', dakgoot: '#5f6f8c', vensterbank: '#9cc7e0', speelkist: '#7a5638' };
const WOOD = { zolder: '#d9a66b', werkbank: '#e2bd80', dakgoot: '#a9d4c2', vensterbank: '#fbf6ea', speelkist: '#e0ab70' };

export const roundLabel = (c) => `Podium ${c.round + 1} van ${c.plan.length}`;

// The standings: { rank, slot, name, color, fighter, pts, got (this round, or null) },
// best first and with the rank of the results (same courseRanking). totals: slot → row of
// the 'stand' event; while that is not in yet, equal points share a rank.
export function standings(cards, got, totals = null) {
  const totalsOf = (c) => totals?.get(c.slot) ?? { full: 0, pts: c.cpts ?? 0, kos: 0, falls: 0 };
  return courseRanking(cards, totalsOf).map(({ item: c, tot, rank }) => (
    { rank, slot: c.slot, name: c.name, color: c.color, fighter: c.fighter, pts: tot.pts, got: got?.get(c.slot) ?? null }));
}

// A flat sketch of a stage in a box (x, y top left, w × h).
function sketch(ctx, S, x, y, w, h) {
  ctx.fillStyle = SKY[S.id] ?? '#556';
  roundRect(ctx, x, y, w, h, 3);
  ctx.fill();
  const s = w / 30;
  const X = (v) => x + w / 2 + v * s;
  const Y = (v) => y + h * 0.7 - v * s;
  ctx.fillStyle = WOOD[S.id] ?? '#ccb';
  for (const b of S.solids) ctx.fillRect(X(b.x0), Y(b.y), (b.x1 - b.x0) * s, Math.min(h * 0.3 - 2, (b.y - b.b) * s));
  for (const p of S.plats) ctx.fillRect(X(platX(p, 0) - p.hw), Y(platY(p, 0)), p.hw * 2 * s, Math.max(2, 0.45 * s));
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = INK;
  roundRect(ctx, x, y, w, h, 3);
  ctx.stroke();
}

// h: the HUD state of hud.js plus { course: { round, plan, time } | null, got: Map(slot → points) | null, totals }.
export function drawCourse(ctx, W, H, h) {
  const c = h.course;
  if (!c) return;
  if (h.phase === ARCADE_PHASE.PLAY) {
    drawText(ctx, roundLabel(c), 8, 8, { color: PAPER, scale: 0.85, shadow: INK }); // top left: the middle is for banners
    return;
  }
  if (h.phase === ARCADE_PHASE.COUNTDOWN) {
    if (c.round > 0) drawText(ctx, roundLabel(c), W / 2, 22, { color: '#ffe3a1', scale: 1.2, align: 'center', shadow: INK });
    return;
  }
  if (h.killcam) return; // the deciding blow first
  const end = h.phase === ARCADE_PHASE.END;
  const rows = standings(h.cards, h.got, h.totals);
  const next = end ? null : BRAWL_STAGES[c.plan[c.round + 1]];
  const pw = next ? 330 : 220;
  const ph = Math.max(next ? 122 : 0, 34 + rows.length * 14 + 8);
  const px = h.touch ? 10 : (W - pw) / 2; // touch: keep clear of the buttons on the right
  const py = Math.max(30, (H - 44 - ph) / 2);
  ctx.fillStyle = PAPER;
  roundRect(ctx, px, py, pw, ph, 5);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  drawText(ctx, end ? 'Eindstand parcours' : `Tussenstand na podium ${c.round + 1} van ${c.plan.length}`, px + 10, py + 8, { color: INK, scale: 1.1 });
  const lw = next ? 190 : pw - 20;
  drawText(ctx, 'ronde', px + 10 + lw - 34, py + 22, { color: SOFT, scale: 0.6, align: 'right' });
  drawText(ctx, 'totaal', px + 10 + lw, py + 22, { color: SOFT, scale: 0.6, align: 'right' });
  rows.forEach((r, i) => {
    const y = py + 32 + i * 14;
    drawText(ctx, `${r.rank}.`, px + 10, y, { color: INK, scale: 0.85 });
    icon(ctx, r.fighter, px + 30, y + 5, 0.5, r.color);
    drawText(ctx, r.name.slice(0, 14), px + 40, y, { color: r.slot === h.me ? r.color : INK, scale: 0.85 });
    if (r.got !== null) drawText(ctx, `+${r.got}`, px + 10 + lw - 34, y, { color: r.got ? '#a65a10' : SOFT, scale: 0.85, align: 'right' });
    drawText(ctx, String(r.pts), px + 10 + lw, y, { color: INK, scale: 0.95, align: 'right' });
  });
  if (!next) return;
  const bx = px + lw + 26;
  const bw = pw - lw - 36;
  drawText(ctx, 'Volgende:', bx, py + 24, { color: SOFT, scale: 0.7 });
  drawText(ctx, next.name, bx, py + 34, { color: INK, scale: 1 });
  sketch(ctx, next, bx, py + 48, bw, Math.min(60, ph - 56));
  drawText(ctx, `met ${HAZARD_NAME[next.hazard.type] ?? 'gevaar'}`, bx, py + 50 + Math.min(60, ph - 56), { color: SOFT, scale: 0.7 });
}
