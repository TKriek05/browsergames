// Tuimelrace HUD (2D canvas over the 3D view) and the plain 2D fallback for
// browsers without WebGL 2 (top-down view of the course near you).
import { drawText, roundRect } from '../../js/core/hudtext.js';
import { ARCADE_PHASE } from '../common/arcade.js';
import { TB, HZ, boxOffset, hazardAngle, sinTurn, cosTurn } from '../../../shared/physics/tumble.js';
import { THEMES } from './models.js';

const SHADOW = '#1d1b2c';
const off = { x: 0, y: 0, z: 0 };

const clock = (s) => {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

// h: { L, C, me, mine, rows: [{ slot, name, color, pts, place, done }], myRank, runners, banner,
//      feed, left, cool, intro, now, turned (camera yaw, 0 = along the course) }
export function drawHud(ctx, W, H, h) {
  const { L, C } = h;
  // Course and timer.
  drawText(ctx, C.name.toUpperCase(), 8, 7, { color: '#ffffff', scale: 1.25, shadow: SHADOW });
  if (L.total > 1) drawText(ctx, `Baan ${L.num + 1} van ${L.total}`, 8, 22, { color: '#ffe8a8', shadow: SHADOW });
  if (L.phase === ARCADE_PHASE.PLAY) {
    drawText(ctx, clock(h.left), W - 8, 6, { color: h.left < 10 ? '#ff6b6b' : '#ffffff', scale: 1.8, align: 'right', shadow: SHADOW });
  }
  // Scoreboard.
  h.rows.forEach((r, i) => {
    const y = 38 + i * 11;
    ctx.fillStyle = 'rgba(29, 27, 44, 0.45)';
    roundRect(ctx, 6, y - 1, 104, 10, 5);
    ctx.fill();
    ctx.fillStyle = r.color;
    ctx.fillRect(10, y + 2, 4, 4);
    drawText(ctx, r.name.slice(0, 11), 17, y + 0.5, { color: r.slot === h.me ? '#ffe14d' : '#ffffff', scale: 0.8 });
    drawText(ctx, String(r.pts), 106, y + 0.5, { color: '#ffffff', scale: 0.8, align: 'right' });
    if (r.place) drawText(ctx, `${r.place}e`, 80, y + 0.5, { color: '#7dffa0', scale: 0.8, align: 'right' });
  });
  // Feed (finishes, pushes).
  h.feed.forEach((f, i) => drawText(ctx, f.text, W - 8, 28 + i * 11, { color: f.color, align: 'right', scale: 0.85, shadow: SHADOW }));

  const cx = W / 2;
  if (L.phase === ARCADE_PHASE.COUNTDOWN) {
    const n = Math.max(1, Math.ceil(h.left));
    drawText(ctx, String(n), cx, H / 2 - 46, { color: '#ffffff', scale: 5, align: 'center', shadow: SHADOW });
    drawText(ctx, 'Op je plaatsen …', cx, H / 2 + 2, { color: '#ffe14d', scale: 1.5, align: 'center', shadow: SHADOW });
    if (h.intro) {
      drawText(ctx, 'Pijltjes/WASD rennen · spatie springen · Shift duwen · Q/E camera draaien · V door je eigen ogen', cx, H - 30, { color: '#ffffff', scale: 0.9, align: 'center', shadow: SHADOW });
      drawText(ctx, 'Met de muis: wijs waar je heen rent, klik = springen, klik op iemand = duwen', cx, H - 18, { color: '#ffffff', scale: 0.8, align: 'center', shadow: SHADOW });
    }
  } else if (L.phase === ARCADE_PHASE.ROUND_END) {
    drawText(ctx, L.num + 1 < L.total ? 'BAAN KLAAR' : 'ALLE BANEN GEHAALD', cx, 70, { color: '#ffe14d', scale: 2.4, align: 'center', shadow: SHADOW });
  } else if (L.phase === ARCADE_PHASE.END) {
    drawText(ctx, 'EINDE!', cx, 70, { color: '#ffe14d', scale: 3, align: 'center', shadow: SHADOW });
  }
  if (h.banner && h.now < h.banner.until && L.phase === ARCADE_PHASE.PLAY) {
    drawText(ctx, h.banner.text, cx, H / 2 - 52, { color: h.banner.color, scale: 2.4, align: 'center', shadow: SHADOW });
    if (h.banner.sub) drawText(ctx, h.banner.sub, cx, H / 2 - 26, { color: '#ffffff', align: 'center', shadow: SHADOW });
  }

  if (Math.abs(h.turned) > 0.8 && !(h.mine && h.mine.done)) drawCompass(ctx, cx, 20, h.turned);

  // Your race: place, push readiness.
  if (h.mine && L.phase === ARCADE_PHASE.PLAY) {
    if (h.mine.done) {
      drawText(ctx, `Binnen als ${h.mine.place}e! Kijk hoe de rest het doet`, cx, H - 18, { color: '#ffffff', align: 'center', shadow: SHADOW });
    } else {
      drawText(ctx, `${h.myRank}e`, 10, H - 30, { color: '#ffe14d', scale: 2.4, shadow: SHADOW });
      drawText(ctx, `van ${h.runners}`, 14 + (h.myRank > 9 ? 40 : 28), H - 20, { color: '#ffffff', scale: 0.9, shadow: SHADOW });
      const k = 1 - h.cool / TB.PUSH_COOL;
      ctx.fillStyle = 'rgba(29, 27, 44, 0.55)';
      roundRect(ctx, cx - 34, H - 13, 68, 8, 4);
      ctx.fill();
      ctx.fillStyle = h.cool > 0 ? '#a4a0b8' : '#ffe14d';
      roundRect(ctx, cx - 34, H - 13, 68 * Math.max(0.1, k), 8, 4);
      ctx.fill();
      drawText(ctx, 'DUW', cx, H - 24, { color: h.cool > 0 ? '#c8c4d8' : '#ffffff', scale: 0.8, align: 'center', shadow: SHADOW });
    }
  } else if (h.me < 0 && L.phase === ARCADE_PHASE.PLAY) {
    drawText(ctx, 'JE KIJKT MEE', cx, H - 18, { color: '#ffffff', align: 'center', shadow: SHADOW });
  }
}

// The camera is turned away from the course: an arrow to where the finish is.
function drawCompass(ctx, x, y, turned) {
  ctx.fillStyle = 'rgba(29, 27, 44, 0.5)';
  roundRect(ctx, x - 40, y - 12, 80, 24, 12);
  ctx.fill();
  ctx.save();
  ctx.translate(x - 25, y);
  ctx.rotate(-turned);
  ctx.fillStyle = '#ffe14d';
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(6, 6);
  ctx.lineTo(0, 3);
  ctx.lineTo(-6, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  drawText(ctx, 'FINISH', x + 9, y - 4, { color: '#ffffff', scale: 0.85, align: 'center', shadow: SHADOW });
}

// Top-down fallback: the course around (fx, fy), obstacles at tick k.
export function drawFallback(ctx, W, H, C, k, fx, fy, runners) {
  const theme = THEMES[C.id] ?? THEMES.fabriek;
  const S = 7;
  const ox = W / 2 - fx * S;
  const oy = H * 0.62 + fy * S;
  ctx.fillStyle = theme.pitDeep;
  ctx.fillRect(0, 0, W, H);
  for (const b of C.boxes) {
    if (b.look === 'hidden') continue;
    boxOffset(b, k, off);
    const x = ox + (b.cx + off.x - b.hx) * S;
    const y = oy - (b.cy + off.y + b.hy) * S;
    if (y > H || y + b.hy * 2 * S < 0) continue;
    ctx.fillStyle = (theme.looks[b.look] ?? theme.looks.floor)[0];
    ctx.fillRect(x, y, b.hx * 2 * S, b.hy * 2 * S);
  }
  ctx.strokeStyle = '#22242c';
  ctx.lineWidth = 3;
  for (const h of C.hazards) {
    const u = hazardAngle(h, k);
    const hx = ox + h.cx * S;
    const hy = oy - h.cy * S;
    ctx.beginPath();
    if (h.type === HZ.SWEEP) {
      for (let a = 0; a < h.arms; a++) {
        const c = cosTurn(u + a / (2 * h.arms)) * h.L * S;
        const s = sinTurn(u + a / (2 * h.arms)) * h.L * S;
        ctx.moveTo(hx - c, hy + s);
        ctx.lineTo(hx + c, hy - s);
      }
    } else if (h.type === HZ.HAMMER) {
      ctx.arc(hx + h.L * sinTurn(u) * S, hy, h.r * S, 0, Math.PI * 2);
    } else {
      const c = cosTurn(u) * h.L * S;
      ctx.moveTo(hx - Math.abs(c), hy);
      ctx.lineTo(hx + Math.abs(c), hy);
    }
    ctx.stroke();
  }
  for (const r of runners) {
    ctx.beginPath();
    ctx.arc(ox + r.x * S, oy - r.y * S, TB.R * S * (1 + Math.max(0, r.z) * 0.08), 0, Math.PI * 2);
    ctx.fillStyle = r.color;
    ctx.fill();
  }
}
