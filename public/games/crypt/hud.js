// Krochtkruipers HUD: life and skills of both heroes, room progress, the
// boss bar, banners, and the cards to choose from (class, upgrade).
import { CLASSES, UPGRADES } from '../../../shared/games/crypt.js';
import { drawText, roundRect, measureText } from '../../js/core/hudtext.js';
import { drawHero } from './actors.js';

const SHADOW = '#12101a';
const PANEL = 'rgba(16, 14, 24, 0.72)';

// --- Cards ------------------------------------------------------------------------------
// mode 'class': 3 × 2, mode 'loot': up to three next to each other.
const GRID = {
  class: { cols: 3, w: 148, h: 92, gap: 8, top: 34 },
  loot: { cols: 3, w: 138, h: 96, gap: 10, top: 78 },
};
const rects = [];
export function cardRects(mode, n, vw) {
  const G = GRID[mode];
  const cols = Math.min(G.cols, Math.max(1, n));
  const left = (vw - cols * G.w - (cols - 1) * G.gap) / 2;
  rects.length = n;
  for (let i = 0; i < n; i++) {
    const r = (rects[i] ??= { x: 0, y: 0, w: G.w, h: G.h });
    r.x = left + (i % cols) * (G.w + G.gap);
    r.y = G.top + Math.floor(i / cols) * (G.h + G.gap);
    r.w = G.w;
    r.h = G.h;
  }
  return rects;
}
export function cardHit(mode, n, vw, x, y) {
  return cardRects(mode, n, vw).findIndex((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
}

// The ready button under the class cards.
export const READY_BTN = { w: 130, h: 22, y: 240 };
export function readyHit(vw, x, y) {
  const bx = (vw - READY_BTN.w) / 2;
  return x >= bx && x < bx + READY_BTN.w && y >= READY_BTN.y && y < READY_BTN.y + READY_BTN.h;
}

// Panels, dialogs and buttons lie inside the game view: only a tap on the
// canvas or on the joystick layer is meant for the cards.
export function tapIsForCards(target, canvas) {
  return target === canvas || !!target?.closest?.('.touch');
}

// Splits a text over lines of at most `width`.
const wrapped = new Map();
function wrap(text, width, scale) {
  const key = `${text}|${width}|${scale}`;
  let lines = wrapped.get(key);
  if (lines) return lines;
  lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && measureText(next, scale) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  lines.push(line);
  wrapped.set(key, lines);
  return lines;
}
function textBlock(ctx, text, x, y, width, { scale = 0.9, color = '#e8e2f0', align = 'left' } = {}) {
  const lines = wrap(text, width, scale);
  for (const l of lines) {
    drawText(ctx, l, x, y, { color, scale, align });
    y += 10.5 * scale;
  }
  return y;
}

const preview = { cls: 0, aim: 0.3, moving: false, color: '#fff', swing: 0, whirl: false, fury: false, dash: false, down: false, revive: 0 };

function card(ctx, r, on, color, done) {
  ctx.fillStyle = on ? '#3d3557' : '#262236';
  roundRect(ctx, r.x, r.y, r.w, r.h, 6);
  ctx.fill();
  ctx.strokeStyle = on ? color : '#4a4463';
  ctx.lineWidth = on ? 2.5 : 1;
  if (on && done) ctx.strokeStyle = '#9dff8a';
  ctx.stroke();
}

// v: { mode, pick, done, left, color, offer, ups, mate: { cls, color, done } | null, watching, touch, time }
export function drawCards(ctx, vw, vh, v) {
  ctx.fillStyle = 'rgba(12, 10, 20, 0.86)';
  ctx.fillRect(0, 0, vw, vh);
  const cls = v.mode === 'class';
  const title = v.watching ? (cls ? 'ZE KIEZEN EEN KLASSE …' : 'ZE KIEZEN EEN VERBETERING …') : cls ? 'KIES JE KLASSE' : 'KIES EEN VERBETERING';
  drawText(ctx, title, vw / 2, cls ? 9 : 42, { color: '#ffd23e', scale: 1.7, align: 'center', shadow: SHADOW });
  drawText(ctx, String(Math.ceil(v.left)), vw - 14, 9, { color: '#ffffff', scale: 1.7, align: 'right', shadow: SHADOW });
  const n = cls ? CLASSES.length : v.watching ? 0 : v.offer.length;
  const list = cardRects(v.mode, n, vw);
  for (let i = 0; i < n; i++) {
    const r = list[i];
    const on = !v.watching && i === v.pick;
    card(ctx, r, on, v.color, v.done);
    if (cls) classCard(ctx, r, i, on, v);
    else upgradeCard(ctx, r, UPGRADES[v.offer[i]], v.ups[v.offer[i]]);
    if (v.mate && cls && v.mate.cls === i) {
      ctx.strokeStyle = v.mate.color;
      ctx.lineWidth = 1.6;
      ctx.setLineDash(v.mate.done ? [] : [4, 3]);
      roundRect(ctx, r.x + 3.5, r.y + 3.5, r.w - 7, r.h - 7, 4);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  if (v.watching) return;
  if (cls) {
    ctx.fillStyle = v.done ? '#3a8f5b' : '#ffd23e';
    roundRect(ctx, (vw - READY_BTN.w) / 2, READY_BTN.y, READY_BTN.w, READY_BTN.h, 10);
    ctx.fill();
    drawText(ctx, v.done ? 'KLAAR!' : v.touch ? 'TIK: KLAAR' : 'KLAAR (J / Enter)', vw / 2, READY_BTN.y + 6.5, { color: v.done ? '#ffffff' : '#241a30', align: 'center' });
  } else {
    const hint = v.done ? (v.mate && !v.mate.done ? 'Je maat kiest nog …' : 'Op naar de volgende kamer') : v.touch ? 'Tik op een kaart' : 'Klik, of pijltjes en J';
    drawText(ctx, hint, vw / 2, 190, { color: '#e8e2f0', scale: 1.1, align: 'center', shadow: SHADOW });
  }
}

function classCard(ctx, r, i, on, v) {
  const C = CLASSES[i];
  preview.cls = i;
  preview.color = on ? v.color : '#4a4463';
  preview.moving = on;
  ctx.save();
  ctx.translate(r.x + 22, r.y + 38);
  ctx.scale(1.15, 1.15);
  drawHero(ctx, 0, 0, preview, on ? v.time : 0);
  ctx.restore();
  drawText(ctx, C.name, r.x + 42, r.y + 7, { color: C.color, scale: 1.2 });
  drawText(ctx, C.role, r.x + 42, r.y + 19, { color: '#a9a2bd', scale: 0.8 });
  textBlock(ctx, C.line, r.x + 42, r.y + 29, r.w - 48, { scale: 0.78 });
  C.skills.forEach((s, k) => {
    drawText(ctx, `${k + 1}`, r.x + 8, r.y + 60 + k * 14, { color: '#ffd23e', scale: 0.9 });
    drawText(ctx, s.name, r.x + 17, r.y + 57 + k * 15, { color: '#ffffff', scale: 0.78 });
    drawText(ctx, s.text, r.x + 17, r.y + 64 + k * 15, { color: '#a9a2bd', scale: 0.68 });
  });
}

function upgradeCard(ctx, r, U, have) {
  const own = U.cls !== undefined;
  const color = own ? CLASSES[U.cls].color : '#ffffff';
  const cx = r.x + r.w / 2;
  drawText(ctx, own ? CLASSES[U.cls].name : 'Voor iedereen', cx, r.y + 9, { color: own ? color : '#a9a2bd', scale: 0.8, align: 'center' });
  drawText(ctx, U.name, cx, r.y + 24, { color, scale: 1.3, align: 'center' });
  textBlock(ctx, U.text, cx, r.y + 44, r.w - 18, { scale: 0.95, align: 'center' });
  // How often you have it.
  for (let i = 0; i < U.max; i++) {
    ctx.fillStyle = i < have ? '#ffd23e' : 'rgba(255, 255, 255, 0.2)';
    ctx.beginPath();
    ctx.arc(cx + (i - (U.max - 1) / 2) * 10, r.y + r.h - 12, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

// --- During the game ----------------------------------------------------------------------
// h: { name, color, cls, hp, max, cd1, cd2 (0..1 left), dash (0..1 left), down }. side -1 left, 1 right.
export function drawPanel(ctx, vw, h, side, shown, keys, scale = 1) {
  const w = 132;
  ctx.save();
  ctx.scale(scale, scale);
  const x = side < 0 ? 6 : vw / scale - 6 - w;
  const C = CLASSES[h.cls];
  ctx.fillStyle = PANEL;
  roundRect(ctx, x, 5, w, 42, 6);
  ctx.fill();
  ctx.fillStyle = h.color;
  ctx.fillRect(x, 11, 2.5, 30);
  drawText(ctx, h.name, x + 8, 8, { color: h.color, scale: 0.95 });
  drawText(ctx, C.name, x + w - 6, 9, { color: '#a9a2bd', scale: 0.75, align: 'right' });
  const k = h.hp / h.max;
  const bw = w - 14;
  ctx.fillStyle = '#0c0a14';
  ctx.fillRect(x + 8, 19, bw, 9);
  ctx.fillStyle = '#ff8a7a';
  ctx.fillRect(x + 8, 19, bw * Math.max(k, Math.min(1, shown)), 9);
  ctx.fillStyle = k > 0.35 ? '#5fc46a' : '#ff5a4d';
  ctx.fillRect(x + 8, 19, bw * k, 9);
  drawText(ctx, h.down ? 'NEER' : `${h.hp} / ${h.max}`, x + 8 + bw / 2, 20, { color: '#ffffff', scale: 0.8, align: 'center', shadow: SHADOW });
  const names = [C.skills[0].name, C.skills[1].name, 'Duik'];
  const left = [h.cd1, h.cd2, h.dash];
  let sx = x + 8;
  for (let i = 0; i < 3; i++) {
    const sw = i < 2 ? 47 : 20;
    ctx.fillStyle = '#0c0a14';
    ctx.fillRect(sx, 32, sw, 10);
    ctx.fillStyle = left[i] > 0 ? '#575070' : '#8a6a1e';
    ctx.fillRect(sx, 32, sw * (1 - left[i]), 10);
    const label = keys && i < 2 ? `${keys[i]} ${names[i]}` : names[i];
    drawText(ctx, label, sx + sw / 2, 33.6, { color: left[i] > 0 ? '#c9c2d8' : '#fff0b8', scale: 0.62, align: 'center' });
    sx += sw + 2;
  }
  ctx.restore();
}

export function drawProgress(ctx, vw, depth, rooms, wave, waves, theme, alive) {
  const gap = Math.min(14, 120 / rooms);
  for (let i = 0; i < rooms; i++) {
    const x = vw / 2 + (i - (rooms - 1) / 2) * gap;
    ctx.fillStyle = i < depth ? '#ffd23e' : i === depth ? '#ffffff' : 'rgba(255, 255, 255, 0.28)';
    ctx.beginPath();
    if (i === rooms - 1) {
      ctx.moveTo(x - 4.5, 13.5); ctx.lineTo(x - 4.5, 7); ctx.lineTo(x - 2, 10); ctx.lineTo(x, 6); ctx.lineTo(x + 2, 10); ctx.lineTo(x + 4.5, 7); ctx.lineTo(x + 4.5, 13.5);
    } else ctx.arc(x, 10, i === depth ? 3.6 : 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  const line = waves > 1 ? `Golf ${Math.max(1, wave)} van ${waves}, nog ${alive}` : theme;
  drawText(ctx, line, vw / 2, 18, { color: '#d8d2e4', scale: 0.85, align: 'center', shadow: SHADOW });
}

export function drawBossBar(ctx, vw, k, w) {
  const x = (vw - w) / 2;
  ctx.fillStyle = PANEL;
  roundRect(ctx, x - 3, 28, w + 6, 13, 4);
  ctx.fill();
  ctx.fillStyle = k > 0.5 ? '#b04ad8' : '#ff4d5a';
  ctx.fillRect(x, 31, w * k, 7);
  drawText(ctx, 'DE KELDERKONING', vw / 2, 30.8, { color: '#ffffff', scale: 0.75, align: 'center', shadow: SHADOW });
}

export function drawBanner(ctx, vw, vh, text, sub, color) {
  drawText(ctx, text, vw / 2, vh / 2 - 44, { color, scale: 2.8, align: 'center', shadow: SHADOW });
  if (sub) drawText(ctx, sub, vw / 2, vh / 2 - 13, { color: '#ffffff', scale: 1.1, align: 'center', shadow: SHADOW });
}

export function drawHint(ctx, vw, vh, text, color = '#e8e2f0') {
  drawText(ctx, text, vw / 2, vh - 18, { color, scale: 1.05, align: 'center', shadow: SHADOW });
}

// Points to a friend outside the picture.
export function drawPointer(ctx, vw, vh, x, y, color) {
  const px = Math.max(14, Math.min(vw - 14, x));
  const py = Math.max(56, Math.min(vh - 14, y));
  if (Math.abs(px - x) < 1 && Math.abs(py - y) < 1) return;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(Math.atan2(y - py, x - px));
  ctx.fillStyle = color;
  ctx.strokeStyle = SHADOW;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(8, 0);
  ctx.lineTo(-5, -6);
  ctx.lineTo(-2, 0);
  ctx.lineTo(-5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
