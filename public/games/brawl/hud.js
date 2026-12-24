// Rammelrand HUD: cards with damage and lives, the choice of fighter, banners,
// and the plain 2D view for browsers without WebGL 2.
import { drawText, measureText, roundRect } from '../../js/core/hudtext.js';
import { icon } from './icons.js';
import { ARCADE_PHASE } from '../common/arcade.js';
import { FIGHTERS, isAttack } from '../../../shared/games/brawl-fighters.js';
import { BRAWL, ITEM_NAMES, hitCentre } from '../../../shared/games/brawl.js';
import { CARDS_UNTIL, PICK, DONE, TEAMS, pickX } from './view.js';
import { HAZ, platX, platY, lampAt, stampAt, gushAt, windAt, trainAt } from '../../../shared/maps/brawl-stages.js';

export { icon };

const PAPER = '#f6ecd6';
const INK = '#2b2028';
const CARD = { W: 70, H: 31, GAP: 5 };

const BUFF_LABEL = ['', 'hamer', 'plastic', 'ster'];
const BUFF_HEX = ['', '#c4351f', '#2f7f9f', '#b8860b'];
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// Damage from calm to alarming.
function heat(pct) {
  if (pct < 40) return INK;
  if (pct < 80) return '#a65a10';
  if (pct < 130) return '#c4351f';
  return '#8d0f2c';
}

function stat(ctx, x, y, w, label, v, color) {
  drawText(ctx, label, x, y, { color: INK, scale: 0.62 });
  ctx.fillStyle = 'rgba(43, 32, 40, 0.18)';
  ctx.fillRect(x + 26, y + 2, w - 26, 3.4);
  ctx.fillStyle = color;
  ctx.fillRect(x + 26, y + 2, (w - 26) * Math.max(0.08, Math.min(1, v)), 3.4);
}

function drawPick(ctx, W, H, h) {
  const left = Math.max(0, Math.ceil(h.left));
  drawText(ctx, h.ready ? 'Wachten op de rest …' : 'Kies je vechter', W / 2, 26, { color: PAPER, scale: 2.1, align: 'center', shadow: INK });
  drawText(ctx, String(left), W - 14, 12, { color: PAPER, scale: 2.6, align: 'right', shadow: INK });
  FIGHTERS.forEach((f, i) => {
    const x = pickX(W, i);
    const on = i === h.pick;
    const y = PICK.Y - (on ? 4 : 0);
    ctx.fillStyle = on ? PAPER : 'rgba(246, 236, 214, 0.72)';
    roundRect(ctx, x, y, PICK.W, PICK.H, 4);
    ctx.fill();
    if (on) {
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = h.color;
      ctx.stroke();
    }
    icon(ctx, i, x + PICK.W / 2, y + 23, 1.3, on ? h.color : '#a89c8c');
    drawText(ctx, f.name, x + PICK.W / 2, y + 41, { color: INK, scale: 1.0, align: 'center' });
    wrap(ctx, f.line, x + PICK.W / 2, y + 53, PICK.W - 8);
    stat(ctx, x + 5, y + 73, PICK.W - 10, 'Snel', (f.run - 6.5) / 6, h.color);
    stat(ctx, x + 5, y + 82, PICK.W - 10, 'Kracht', (f.power - 0.7) / 0.5, h.color);
    stat(ctx, x + 5, y + 91, PICK.W - 10, 'Bereik', (f.reach - 0.75) / 0.53, h.color);
  });
  if (!h.ready) {
    ctx.fillStyle = h.color;
    roundRect(ctx, (W - DONE.W) / 2, DONE.Y, DONE.W, DONE.H, 5);
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = PAPER;
    ctx.stroke();
    drawText(ctx, 'Klaar', W / 2, DONE.Y + 6, { color: PAPER, scale: 1.5, align: 'center', shadow: INK });
  }
  const y = DONE.Y + DONE.H + 6;
  if (h.team) teamPlate(ctx, `Team ${TEAMS[h.team].name}`, W / 2, 50, h.team, 0.9);
  drawText(ctx, h.touch ? 'Tik op een kaart om te kiezen, daarna op Klaar' : 'A/D of klik = kiezen, spatie of de knop = klaar', W / 2, y, { color: PAPER, scale: 0.95, align: 'center', shadow: INK });
  if (!h.touch) drawText(ctx, 'J aanval  ·  I smash  ·  K speciaal  ·  L grijpen  ·  Shift schild  ·  H = alle aanvallen en combo\'s', W / 2, y + 13, { color: PAPER, scale: 0.76, align: 'center', shadow: INK });
}

// A name (or team) on a plate in the team's colour, top at y. The letter tells
// the teams apart without the colour.
export function teamPlate(ctx, text, x, y, team, scale = 0.8) {
  const w = measureText(text, scale, ctx) + 6;
  const hh = 8.5 * scale + 3;
  ctx.fillStyle = TEAMS[team].hex;
  roundRect(ctx, x - w / 2, y - 1.5, w, hh, 2);
  ctx.fill();
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = PAPER;
  ctx.stroke();
  drawText(ctx, text, x, y, { color: '#ffffff', align: 'center', scale });
}

function wrap(ctx, text, x, y, w) {
  const words = text.split(' ');
  let line = '';
  const lines = [];
  for (const word of words) {
    if (line && measureText(`${line} ${word}`, 0.74) > w) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  lines.push(line);
  lines.slice(0, 2).forEach((l, i) => drawText(ctx, l, x, y + i * 8, { color: '#5a4a50', scale: 0.74, align: 'center' }));
}

function lives(ctx, x, y, n, color) {
  if (n > 5) {
    drawText(ctx, `× ${n}`, x, y - 3, { color: INK, scale: 0.8 });
    return;
  }
  for (let i = 0; i < n; i++) {
    ctx.beginPath();
    ctx.arc(x + i * 6.4, y, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
}

// h: { phase, calm (reduced motion), team, left, mode, me, mine, color, pick, ready, touch, cards, banner, feed, now, stage }
export function drawHud(ctx, W, H, h) {
  const n = h.cards.length;
  const cw = Math.min(CARD.W, (W - 16 - (n - 1) * CARD.GAP) / n);
  const x0 = (W - n * cw - (n - 1) * CARD.GAP) / 2;
  const y = H - CARD.H - 6;
  h.cards.forEach((c, i) => {
    const x = x0 + i * (cw + CARD.GAP);
    const out = h.mode === BRAWL.MODE.LIVES && c.lives <= 0;
    const jolt = c.jolt > 0 && !h.calm ? Math.sin(c.jolt * 60) * c.jolt * 5 : 0;
    ctx.globalAlpha = out ? 0.45 : 1;
    ctx.fillStyle = PAPER;
    roundRect(ctx, x, y, cw, CARD.H, 3);
    ctx.fill();
    ctx.fillStyle = c.team ? TEAMS[c.team].hex : c.color;
    ctx.fillRect(x, y + CARD.H - 3, cw, 3);
    if (c.slot === h.me) {
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = c.color;
      roundRect(ctx, x, y, cw, CARD.H, 3);
      ctx.stroke();
    }
    icon(ctx, c.fighter, x + 10, y + 15, 0.8, c.color);
    drawText(ctx, c.name.slice(0, 11), x + 20, y + 2.5, { color: INK, scale: 0.72 });
    if (out) drawText(ctx, 'eraf', x + 20, y + 11, { color: INK, scale: 1.2 });
    else drawText(ctx, `${c.pct}%`, x + 20 + jolt, y + 9.5, { color: heat(c.pct), scale: 1.55 });
    if (h.mode === BRAWL.MODE.LIVES) lives(ctx, x + 22, y + 25, c.lives, c.color);
    else drawText(ctx, `${c.score > 0 ? '+' : ''}${c.score}`, x + cw - 4, y + 13, { color: INK, scale: 1.1, align: 'right' });
    if (c.buff) drawText(ctx, BUFF_LABEL[c.buff], x + cw - 4, y + 21, { color: BUFF_HEX[c.buff], scale: 0.62, align: 'right' });
    ctx.globalAlpha = 1;
  });

  const cx = W / 2;
  if (h.phase === ARCADE_PHASE.COUNTDOWN) {
    if (h.me >= 0 && h.left > CARDS_UNTIL && !h.noPick) drawPick(ctx, W, H, h);
    else {
      drawText(ctx, h.stage.name, cx, 40, { color: PAPER, scale: 2, align: 'center', shadow: INK });
      drawText(ctx, String(Math.max(1, Math.ceil(h.left))), cx, 74, { color: PAPER, scale: 5.5, align: 'center', shadow: INK });
    }
    return;
  }
  drawText(ctx, clock(Math.max(0, Math.ceil(h.left))), cx, 7, { color: h.left < 11 ? '#ffb09a' : PAPER, scale: 1.6, align: 'center', shadow: INK });
  h.feed.forEach((f, i) => drawText(ctx, f.text, W - 8, 8 + i * 11, { color: f.color, align: 'right', scale: 0.88, shadow: INK }));
  if (h.killcam) drawText(ctx, 'K.O.!', cx, 58, { color: '#ffe3a1', scale: 4.4, align: 'center', shadow: INK });
  else if (h.phase === ARCADE_PHASE.END && !h.course) drawText(ctx, 'Afgelopen!', cx, 72, { color: PAPER, scale: 3.4, align: 'center', shadow: INK });
  else if (h.phase !== ARCADE_PHASE.PLAY && h.course) return; // the course card (course-hud.js) is in front
  else if (h.banner && h.now < h.banner.until) {
    drawText(ctx, h.banner.text, cx, 44, { color: h.banner.color, scale: 2.2, align: 'center', shadow: INK });
    if (h.banner.sub) drawText(ctx, h.banner.sub, cx, 66, { color: PAPER, scale: 1, align: 'center', shadow: INK });
  } else if (h.me < 0) drawText(ctx, 'Je kijkt mee', cx, 26, { color: PAPER, align: 'center', shadow: INK });
  else if (h.mine && !h.mine.alive && h.outOfIt) drawText(ctx, 'Je ligt eraf. Kijk wie er overblijft', cx, 26, { color: PAPER, align: 'center', shadow: INK });
}

export const itemText = (i) => [ITEM_NAMES[i], ['', '35% schade weg', 'Je klappen slaan harder', 'Je vliegt minder ver', '', 'Even onraakbaar'][i]];

// The knockback arrow: which way a hard blow sends a fighter (vx, vy in world units, y up).
export function drawKnock(ctx, x, y, vx, vy, alpha, color) {
  const d = Math.hypot(vx, vy) || 1;
  const ux = vx / d;
  const uy = -vy / d;
  const len = Math.min(64, 22 + d * 1.2);
  const ex = x + ux * len;
  const ey = y + uy * len;
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(x + ux * 14, y + uy * 14);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(ex + ux * 9, ey + uy * 9);
  ctx.lineTo(ex - uy * 7, ey + ux * 7);
  ctx.lineTo(ex + uy * 7, ey - ux * 7);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
}

// The combo counter over a fighter: hits, and the damage of the whole combo.
export function drawCombo(ctx, x, y, hits, dmg, alpha, calm) {
  ctx.globalAlpha = alpha;
  const pop = calm ? 1 : 1 + Math.max(0, alpha - 0.85) * 1.2;
  drawText(ctx, `${hits} hits`, x, y - 10, { color: hits >= 5 ? '#ffb347' : '#ffe3a1', scale: 1.5 * pop, align: 'center', shadow: INK });
  drawText(ctx, `${Math.round(dmg)}%`, x, y + 4, { color: PAPER, scale: 0.95, align: 'center', shadow: INK });
  ctx.globalAlpha = 1;
}

// Flat side view without WebGL 2.
const hz = {};
const hc = { x: 0, y: 0 };
export function drawFallback(ctx, W, H, S, k, list, item, eachShot = null, slotHex = null) {
  const s = W / 52;
  const X = (x) => W / 2 + x * s;
  const Y = (y) => H * 0.66 - y * s;
  ctx.fillStyle = { zolder: '#6b4a33', werkbank: '#8fa3a8', dakgoot: '#5f6f8c', vensterbank: '#9cc7e0', speelkist: '#7a5638' }[S.id];
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = { zolder: '#b07a48', werkbank: '#d3ab6d', dakgoot: '#7fae9c', vensterbank: '#efe9dc', speelkist: '#c9925a' }[S.id];
  for (const b of S.solids) ctx.fillRect(X(b.x0), Y(b.y), (b.x1 - b.x0) * s, (b.y - b.b) * s);
  for (const p of S.plats) ctx.fillRect(X(platX(p, k) - p.hw), Y(platY(p, k)), p.hw * 2 * s, 0.5 * s);
  const Z = S.hazard;
  ctx.fillStyle = '#f2c14e';
  if (Z.type === HAZ.LAMP) {
    lampAt(Z, k, hz);
    ctx.beginPath();
    ctx.arc(X(hz.x), Y(hz.y), Z.r * s, 0, Math.PI * 2);
    ctx.fill();
  } else if (Z.type === HAZ.STAMP) {
    Z.xs.forEach((x, i) => {
      stampAt(Z, i, k, hz);
      ctx.fillStyle = hz.warn ? '#ff7a4d' : '#a33c2c';
      ctx.fillRect(X(x - Z.hw), Y(hz.y + Z.h), Z.hw * 2 * s, Z.h * s);
    });
  } else if (Z.type === HAZ.GUSH && gushAt(Z, k, hz).on) {
    ctx.fillStyle = '#cfeaf5';
    ctx.fillRect(X(hz.x - Z.hw), Y(Z.h), Z.hw * 2 * s, Z.h * s);
  } else if (Z.type === HAZ.TRAIN && trainAt(Z, k, hz).on) {
    ctx.fillStyle = '#c4351f';
    ctx.fillRect(X(hz.x - Z.hw), Y(Z.h), Z.hw * 2 * s, Z.h * s);
  } else if (Z.type === HAZ.WIND && windAt(Z, k, hz).on) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 8; i++) {
      const yy = H * 0.1 + i * H * 0.07;
      const xx = ((k * 9 * hz.dir + i * 61) % W + W) % W;
      ctx.beginPath();
      ctx.moveTo(xx, yy);
      ctx.lineTo(xx - hz.dir * 24, yy);
      ctx.stroke();
    }
  }
  if (item) {
    const p = S.pads[item.pad];
    ctx.fillStyle = '#fff1b8';
    ctx.fillRect(X(p.x) - 4, Y(p.y) - 10, 8, 8);
  }
  // Shots: dots in the owner's colour (eachShot(fn) calls fn(shot, frac, spec)).
  eachShot?.((sh, frac, P) => {
    ctx.fillStyle = slotHex?.(sh.slot) ?? '#ffffff';
    ctx.beginPath();
    ctx.arc(X(sh.x + sh.vx * frac / 30), Y(sh.y + sh.vy * frac / 30), Math.max(2, P.r * s), 0, Math.PI * 2);
    ctx.fill();
  });
  for (const f of list) {
    icon(ctx, f.fighter, X(f.x), Y(f.y + 1), 0.95, f.hex);
    if (f.team) teamPlate(ctx, TEAMS[f.team].name, X(f.x), Y(f.y) + 2, f.team, 0.6);
    if (isAttack(f.act)) {
      const m = FIGHTERS[f.fighter].moves[f.act];
      for (const c of m.hits) {
        if (c.throw || f.t < c.f0 || f.t >= c.f1) continue;
        hitCentre(c, f.t, hc);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(X(f.x + f.face * hc.x), Y(f.y + hc.y), c.r * s, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
}
