// Kermisknokkers HUD: life bars with names and round stars, the round
// clock, banners, and the character picker before round 1.
import { FIGHTERS } from '../../../shared/games/duel.js';
import { drawText, roundRect } from '../../js/core/hudtext.js';
import { drawPuppet } from './rig.js';
import { LOOKS } from './looks.js';
import { createPose, poseFor } from './poses.js';

const SHADOW = '#1a1020';
const BAR_W = 180;
const BAR_H = 10;
const BAR_Y = 12;

// Picker grid: 2 rows of 5 cards.
export const PICK = { cols: 5, w: 80, h: 76, gap: 6, top: 34 };
const gridLeft = (vw) => (vw - (PICK.cols * PICK.w + (PICK.cols - 1) * PICK.gap)) / 2;

export function pickHit(vw, x, y) {
  const left = gridLeft(vw);
  for (let i = 0; i < FIGHTERS.length; i++) {
    const cx = left + (i % PICK.cols) * (PICK.w + PICK.gap);
    const cy = PICK.top + Math.floor(i / PICK.cols) * (PICK.h + PICK.gap);
    if (x >= cx && x < cx + PICK.w && y >= cy && y < cy + PICK.h) return i;
  }
  return -1;
}

const pose = createPose();
const SHORT = FIGHTERS.map((F) => F.name.split(' ')[0]); // first name on the card
const idle = { act: 0, t: 0, ch: 0, vy: 0, y: 0, hit: 0 };

// The ready button under the cards.
export const READY_BTN = { w: 120, h: 20, y: 236 };
export function readyHit(vw, x, y) {
  const bx = (vw - READY_BTN.w) / 2;
  return x >= bx && x < bx + READY_BTN.w && y >= READY_BTN.y && y < READY_BTN.y + READY_BTN.h;
}

// The picker listens on the whole game view (touch), so panels, dialogs and
// buttons lie inside it: only a tap on the canvas or the joystick layer counts.
export function tapIsForPicker(target, canvas) {
  return target === canvas || !!target?.closest?.('.touch');
}

// pick: my highlighted card; others: [{ fighter, color, picked }]; ready: I confirmed.
// touch: the hint on the button names a tap instead of keys.
export function drawPicker(ctx, vw, vh, { pick, ready, others, myColor, left, time, watching }, touch = false) {
  ctx.fillStyle = 'rgba(20, 12, 30, 0.82)';
  ctx.fillRect(0, 0, vw, vh);
  drawText(ctx, watching ? 'DE KNOKKERS KIEZEN …' : 'KIES JE KNOKKER', vw / 2, 8, { color: '#ffd23e', scale: 1.7, align: 'center', shadow: SHADOW });
  drawText(ctx, `${Math.ceil(left)}`, vw - 12, 8, { color: '#ffffff', scale: 1.7, align: 'right', shadow: SHADOW });
  const gl = gridLeft(vw);
  for (let i = 0; i < FIGHTERS.length; i++) {
    const F = FIGHTERS[i];
    const x = gl + (i % PICK.cols) * (PICK.w + PICK.gap);
    const y = PICK.top + Math.floor(i / PICK.cols) * (PICK.h + PICK.gap);
    const mine = !watching && i === pick;
    ctx.fillStyle = mine ? '#4a2f5e' : '#2e1f3a';
    roundRect(ctx, x, y, PICK.w, PICK.h, 6);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    roundRect(ctx, x, y, PICK.w, PICK.h, 6);
    ctx.clip();
    poseFor(pose, F, idle, mine ? time : 0, 0);
    drawPuppet(ctx, LOOKS[i], pose, x + PICK.w / 2, y + PICK.h - 16, 26, 1, mine ? time : 0);
    ctx.restore();
    drawText(ctx, SHORT[i], x + PICK.w / 2, y + PICK.h - 13, { color: '#ffffff', align: 'center', shadow: SHADOW });
    for (let n = 0; n < others.length; n++) {
      const o = others[n];
      if (o.fighter !== i) continue;
      ctx.strokeStyle = o.color;
      ctx.lineWidth = 2;
      ctx.setLineDash(o.picked ? [] : [4, 3]);
      roundRect(ctx, x + 3 + n * 2, y + 3 + n * 2, PICK.w - 6 - n * 4, PICK.h - 6 - n * 4, 5);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (mine) {
      ctx.strokeStyle = myColor;
      ctx.lineWidth = 3;
      roundRect(ctx, x, y, PICK.w, PICK.h, 6);
      ctx.stroke();
    }
  }
  const F = FIGHTERS[watching ? 0 : pick] ?? FIGHTERS[0];
  if (!watching) {
    drawText(ctx, `${F.name}: ${F.move}`, vw / 2, 200, { color: '#ffd23e', scale: 1.2, align: 'center', shadow: SHADOW });
    drawText(ctx, F.line, vw / 2, 216, { color: '#f3e8ff', align: 'center', shadow: SHADOW });
    const bx = (vw - READY_BTN.w) / 2;
    ctx.fillStyle = ready ? '#3a8f5b' : '#ffd23e';
    roundRect(ctx, bx, READY_BTN.y, READY_BTN.w, READY_BTN.h, 10);
    ctx.fill();
    drawText(ctx, ready ? 'KLAAR!' : touch ? 'TIK: KLAAR' : 'KLAAR (J / spatie)', vw / 2, READY_BTN.y + 5.5, { color: ready ? '#ffffff' : '#2a1830', align: 'center' });
  }
}

// One life bar. side -1 = left (empties towards the middle), 1 = right.
function bar(ctx, vw, side, hp, max, shown, name, fighter, color, wins, target) {
  const x = side < 0 ? 10 : vw - 10 - BAR_W;
  ctx.fillStyle = 'rgba(20, 12, 30, 0.75)';
  roundRect(ctx, x - 2, BAR_Y - 2, BAR_W + 4, BAR_H + 4, 4);
  ctx.fill();
  const k = Math.max(0, hp / max);
  const ks = Math.max(k, Math.min(1, shown / max));
  const fill = (f, c) => {
    const w = BAR_W * f;
    ctx.fillStyle = c;
    ctx.fillRect(side < 0 ? x + BAR_W - w : x, BAR_Y, w, BAR_H);
  };
  fill(ks, '#ff5a5a');
  fill(k, k > 0.3 ? '#ffd23e' : '#ff8a3e');
  ctx.fillStyle = color;
  ctx.fillRect(side < 0 ? x : x + BAR_W - 4, BAR_Y, 4, BAR_H);
  const tx = side < 0 ? x : x + BAR_W;
  const align = side < 0 ? 'left' : 'right';
  drawText(ctx, name, tx, BAR_Y + BAR_H + 4, { color, align, shadow: SHADOW });
  drawText(ctx, fighter, tx, BAR_Y + BAR_H + 15, { color: '#f3e8ff', align, scale: 0.8, shadow: SHADOW });
  for (let i = 0; i < target; i++) {
    const sx = side < 0 ? x + BAR_W - 6 - i * 12 : x + 6 + i * 12;
    star(ctx, sx, BAR_Y + BAR_H + 10, 4.2, i < wins ? '#ffd23e' : 'rgba(255, 255, 255, 0.25)');
  }
}

function star(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.fill();
}

// ents: [{ slot, fighter, hp, wins }], shown: the slow red part per slot.
export function drawBars(ctx, vw, L, core, shown) {
  L.ents.forEach((e, i) => {
    if (i > 1) return;
    const F = FIGHTERS[e.fighter];
    bar(ctx, vw, i === 0 ? -1 : 1, e.hp, F.hp, shown[e.slot] ?? e.hp, core.name(e.slot), F.name, core.hex(e.slot), e.wins, L.target);
  });
  // Round clock.
  const left = Math.ceil(L.clock);
  ctx.fillStyle = 'rgba(20, 12, 30, 0.8)';
  ctx.beginPath();
  ctx.arc(vw / 2, BAR_Y + 7, 14, 0, Math.PI * 2);
  ctx.fill();
  drawText(ctx, String(left), vw / 2, BAR_Y - 1, { color: left <= 10 ? '#ff8a3e' : '#ffffff', scale: 1.7, align: 'center' });
  drawText(ctx, `RONDE ${L.round}`, vw / 2, BAR_Y + 24, { color: '#f3e8ff', scale: 0.8, align: 'center', shadow: SHADOW });
}

// What stands in the middle of the picture: a running banner goes before the
// countdown (RONDE 2 first, then the last seconds). Returns a reused object or null.
const middle = { text: '', sub: '', color: '#ffffff' };
export function middleText(banner, t, counting, left, round) {
  if (banner && t < banner.until) return banner;
  if (!counting) return null;
  middle.text = String(Math.max(1, Math.ceil(left)));
  middle.sub = round === 1 ? 'Maak je klaar …' : `Ronde ${round}`;
  return middle;
}

export function drawBanner(ctx, vw, vh, text, sub, color) {
  drawText(ctx, text, vw / 2, vh / 2 - 46, { color, scale: 3, align: 'center', shadow: SHADOW });
  if (sub) drawText(ctx, sub, vw / 2, vh / 2 - 12, { color: '#ffffff', scale: 1.1, align: 'center', shadow: SHADOW });
}

export function drawHint(ctx, vw, vh, text) {
  drawText(ctx, text, vw / 2, vh - 16, { color: '#f3e8ff', align: 'center', shadow: SHADOW });
}
