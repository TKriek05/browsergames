// Luchtgevecht HUD on the transparent 2D canvas above the 3D view: scores,
// timer, health, speed, roll and rocket status, lock-on reticle, warnings,
// name tags, a radar and the kill feed. Plus a simple top-down view for
// devices without WebGL 2.
import { drawText, roundRect } from '../../js/core/hudtext.js';
import { DOG_RULES } from '../../../shared/games/dogfight.js';
import { PLANE, CENTER, ARENA_R, WORLD, Z_MIN, Z_MAX } from '../../../shared/physics/dogfight.js';

const SHADOW = '#10263a';
const PANEL = 'rgba(12,32,52,0.55)';
const RADAR_R = 30;
const RADAR_RANGE = 520;
const LEVEL_BAND = 12; // this close in height counts as level on the radar
const ALT_TOP = 96; // altimeter: top edge and length
const ALT_LEN = 118;

export function createDogHud(view) {
  const { ctx, width: W, height: H } = view;

  const bar = (x, y, w, h, frac, color) => {
    roundRect(ctx, x, y, w, h, h / 2);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fill();
    if (frac <= 0) return;
    roundRect(ctx, x, y, Math.max(h, w * Math.min(1, frac)), h, h / 2);
    ctx.fillStyle = color;
    ctx.fill();
  };

  return {
    clear() {
      ctx.clearRect(0, 0, W, H);
    },

    label(x, y, name, color, hp, me, locked) {
      const px = Math.round(x);
      const py = Math.round(y);
      drawText(ctx, me ? 'JIJ' : name.slice(0, 10), px, py - 12, { color: me ? '#ffffff' : color, align: 'center', shadow: SHADOW });
      if (me) return;
      bar(px - 10, py - 3, 20, 2.6, hp / DOG_RULES.HP, hp <= 3 ? '#ff5a4d' : '#7be08a');
      if (locked) {
        ctx.strokeStyle = '#ff3b3b';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(px - 12, py - 16, 24, 20);
      }
    },

    // Arrow on the screen edge towards an enemy that is out of view.
    edgeArrow(dx, dy, color) {
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const k = Math.min((W / 2 - 14) / Math.abs(ux || 1e-6), (H / 2 - 14) / Math.abs(uy || 1e-6));
      const x = W / 2 + ux * k;
      const y = H / 2 + uy * k;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(uy, ux));
      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(-4, -4);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-4, 4);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 1;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    },

    // Lock-on box around the target: closes in while the lock builds.
    lock(x, y, frac, full) {
      const s = 22 - frac * 10;
      ctx.save();
      ctx.strokeStyle = full ? '#ff3b3b' : '#ffd23e';
      ctx.lineWidth = full ? 1.8 : 1.2;
      ctx.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.moveTo(x + sx * s, y + sy * (s - 5));
        ctx.lineTo(x + sx * s, y + sy * s);
        ctx.lineTo(x + sx * (s - 5), y + sy * s);
      }
      ctx.stroke();
      if (full) drawText(ctx, 'LOCK — E', x, y + s + 2, { color: '#ff3b3b', align: 'center', shadow: SHADOW });
      ctx.restore();
    },

    // Gun sight in front of your plane.
    sight(x, y) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.moveTo(x - 10, y); ctx.lineTo(x - 7, y);
      ctx.moveTo(x + 7, y); ctx.lineTo(x + 10, y);
      ctx.moveTo(x, y + 7); ctx.lineTo(x, y + 10);
      ctx.stroke();
      ctx.restore();
    },

    // Mouse steering: a ring in the middle and the cursor offset.
    mouse(mx, my) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, 8, 0, Math.PI * 2);
      ctx.moveTo(W / 2, H / 2);
      ctx.lineTo(mx, my);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(mx, my, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    },

    scoreboard(rows, lives) {
      let y = 4;
      for (const p of rows) {
        ctx.fillStyle = PANEL;
        roundRect(ctx, W - 100, y - 2, 98, 11, 3);
        ctx.fill();
        ctx.fillStyle = p.color;
        roundRect(ctx, W - 97, y, 6, 7, 1.5);
        ctx.fill();
        drawText(ctx, p.name.slice(0, 9), W - 89, y, { color: p.alive ? '#ffffff' : '#9fb3c4' });
        const txt = lives ? `${'♥'.repeat(p.lives)} ${p.kills}` : String(p.kills);
        drawText(ctx, txt, W - 6, y, { color: p.me ? '#ffe14d' : '#ffffff', align: 'right' });
        y += 12;
      }
    },

    timer(text) {
      drawText(ctx, text, W / 2, 4, { color: '#ffffff', scale: 1.8, align: 'center', shadow: SHADOW });
    },

    // Bottom-left: health, speed, roll and rocket.
    status({ hp, v, rollReady, rollFrac, rocketReady }) {
      const x = 8;
      const y = H - 32;
      ctx.fillStyle = PANEL;
      roundRect(ctx, x - 4, y - 4, 108, 32, 4);
      ctx.fill();
      drawText(ctx, 'ROMP', x, y, { color: '#cfe3f2' });
      bar(x + 35, y + 2, 65, 4, hp / DOG_RULES.HP, hp <= 3 ? '#ff5a4d' : hp <= 5 ? '#ffb347' : '#7be08a');
      drawText(ctx, 'VAART', x, y + 9, { color: '#cfe3f2' });
      bar(x + 35, y + 11, 65, 4, (v - PLANE.V_MIN + 4) / (PLANE.V_MAX - PLANE.V_MIN + 4), v > PLANE.V_CRUISE + 6 ? '#ffd23e' : v < PLANE.V_MIN + 6 ? '#ff9a5a' : '#8fd3ff');
      drawText(ctx, rollReady ? 'ROL ✓' : 'ROL', x, y + 18, { color: rollReady ? '#ffffff' : '#7d93a6' });
      if (!rollReady) bar(x + 22, y + 20, 26, 3, rollFrac, '#c9d6e2');
      drawText(ctx, rocketReady ? 'RAKET ✓' : 'RAKET', x + 54, y + 18, { color: rocketReady ? '#ffd23e' : '#7d93a6' });
    },

    // Altimeter (left): sea at the bottom, ceiling at the top, the ground
    // under you in brown, the other planes as coloured ticks.
    altimeter(z, ground, planes) {
      const x = 12;
      const yOf = (alt) => ALT_TOP + ALT_LEN * (1 - Math.max(0, Math.min(1, alt / Z_MAX)));
      ctx.fillStyle = PANEL;
      roundRect(ctx, x - 8, ALT_TOP - 14, 38, ALT_LEN + 22, 4);
      ctx.fill();
      drawText(ctx, 'HOOGTE', x - 5, ALT_TOP - 12, { color: '#cfe3f2', scale: 0.75 });
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(x, ALT_TOP, 5, ALT_LEN);
      ctx.fillStyle = '#2f86b8';
      ctx.fillRect(x, yOf(Z_MIN), 5, ALT_TOP + ALT_LEN - yOf(Z_MIN));
      if (ground > 2) {
        ctx.fillStyle = '#a08a5c';
        ctx.fillRect(x, yOf(ground), 5, ALT_TOP + ALT_LEN - yOf(ground));
      }
      for (const q of planes) {
        ctx.fillStyle = q.color;
        ctx.fillRect(x - 3, yOf(q.z) - 0.8, 11, 1.6);
      }
      const y = yOf(z);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(x + 5, y);
      ctx.lineTo(x + 10, y - 3.5);
      ctx.lineTo(x + 10, y + 3.5);
      ctx.closePath();
      ctx.fill();
      drawText(ctx, String(Math.round(z)), x + 12, y - 4, { color: z - ground < 20 ? '#ff9a5a' : '#ffffff' });
    },

    // Radar (bottom right): heading up, islands and planes around you.
    radar(me, heading, islands, planes) {
      const cx = W - RADAR_R - 8;
      const cy = H - RADAR_R - 8;
      ctx.save();
      ctx.fillStyle = 'rgba(10,40,60,0.6)';
      ctx.beginPath();
      ctx.arc(cx, cy, RADAR_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(160,220,255,0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, RADAR_R, 0, Math.PI * 2);
      ctx.clip();
      // Rotate so your heading points up.
      const rot = -Math.PI / 2 - heading;
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      const k = RADAR_R / RADAR_RANGE;
      const toR = (x, y, out) => {
        const dx = (x - me.x) * k;
        const dy = (y - me.y) * k;
        out[0] = cx + dx * c - dy * s;
        out[1] = cy + dx * s + dy * c;
        return out;
      };
      const p = [0, 0];
      // Arena edge.
      toR(CENTER, CENTER, p);
      ctx.strokeStyle = 'rgba(255,120,120,0.5)';
      ctx.beginPath();
      ctx.arc(p[0], p[1], ARENA_R * k, 0, Math.PI * 2);
      ctx.stroke();
      for (const isl of islands) {
        toR(isl.x, isl.y, p);
        ctx.fillStyle = '#d9c48a';
        ctx.beginPath();
        ctx.arc(p[0], p[1], Math.max(1, isl.r * k), 0, Math.PI * 2);
        ctx.fill();
        // The rock at your own height: what you would fly into right now.
        for (const cone of isl.cones) {
          const cut = cone.r * (1 - me.z / cone.peak);
          if (cut <= 0) continue;
          toR(cone.x, cone.y, p);
          ctx.fillStyle = '#6b5f4c';
          ctx.beginPath();
          ctx.arc(p[0], p[1], Math.max(1, cut * k), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      for (const q of planes) {
        toR(q.x, q.y, p);
        ctx.fillStyle = q.color;
        // ▲ above you, ▼ below you, a square at your height.
        const dz = q.z - me.z;
        if (Math.abs(dz) < LEVEL_BAND) ctx.fillRect(p[0] - 1.6, p[1] - 1.6, 3.2, 3.2);
        else {
          const t = dz > 0 ? -1 : 1;
          ctx.beginPath();
          ctx.moveTo(p[0], p[1] + 2.8 * t);
          ctx.lineTo(p[0] - 2.6, p[1] - 1.8 * t);
          ctx.lineTo(p[0] + 2.6, p[1] - 1.8 * t);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 3.5);
      ctx.lineTo(cx + 2.5, cy + 2.5);
      ctx.lineTo(cx - 2.5, cy + 2.5);
      ctx.closePath();
      ctx.fill();
    },

    feed(lines) {
      let y = 4;
      for (const l of lines) {
        drawText(ctx, l.text, 6, y, { color: l.color, shadow: SHADOW });
        y += 10;
      }
    },

    warning(text) {
      drawText(ctx, text, W / 2, 30, { color: '#ff4d4d', scale: 1.4, align: 'center', shadow: '#2a0000' });
    },

    hint(text, sub) {
      drawText(ctx, text, W / 2, H - 58, { color: '#ffffff', align: 'center', shadow: SHADOW });
      drawText(ctx, sub, W / 2, H - 47, { color: '#ffe14d', align: 'center', shadow: SHADOW });
    },

    center(text, sub = '', color = '#ffe14d') {
      drawText(ctx, text, W / 2, H / 2 - 30, { color, scale: 2.6, align: 'center', shadow: SHADOW });
      if (sub) drawText(ctx, sub, W / 2, H / 2 - 4, { color: '#ffffff', align: 'center', shadow: SHADOW });
    },

    // Red edge when you are hit.
    hurt(a) {
      if (a <= 0) return;
      const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.62);
      g.addColorStop(0, 'rgba(255,40,30,0)');
      g.addColorStop(1, `rgba(255,40,30,${(0.45 * a).toFixed(3)})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    },
  };
}

// Top-down fallback without WebGL 2: sea, islands (dark = rock at your height)
// and planes around you; higher planes are drawn larger.
export function createDogFallback(view) {
  const { ctx, width: W, height: H } = view;
  const scale = 0.32;
  let cx = CENTER;
  let cy = CENTER;
  let cz = 0;
  const sx = (x) => W / 2 + (x - cx) * scale;
  const sy = (y) => H / 2 + (y - cy) * scale;
  return {
    begin(focusX, focusY, focusZ, islands) {
      cz = focusZ;
      cx = focusX;
      cy = focusY;
      ctx.fillStyle = '#1f6fa0';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.beginPath();
      ctx.arc(sx(CENTER), sy(CENTER), ARENA_R * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeRect(sx(0), sy(0), WORLD * scale, WORLD * scale);
      for (const isl of islands) {
        ctx.fillStyle = '#d9c48a';
        ctx.beginPath();
        ctx.arc(sx(isl.x), sy(isl.y), isl.r * scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#5f9445';
        ctx.beginPath();
        ctx.arc(sx(isl.x), sy(isl.y), isl.r * 0.8 * scale, 0, Math.PI * 2);
        ctx.fill();
        for (const cone of isl.cones) {
          const cut = cone.r * (1 - focusZ / cone.peak);
          if (cut <= 0) continue;
          ctx.fillStyle = '#5a5244';
          ctx.beginPath();
          ctx.arc(sx(cone.x), sy(cone.y), cut * scale, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
    plane(x, y, z, angle, color) {
      const k = Math.max(0.5, Math.min(1.7, 1 + (z - cz) / 150));
      ctx.save();
      ctx.translate(sx(x), sy(y));
      ctx.rotate(angle);
      ctx.scale(k, k);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(-4, -5);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-4, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    },
    bullet(x, y) {
      ctx.fillStyle = '#ffe680';
      ctx.fillRect(sx(x) - 1, sy(y) - 1, 2, 2);
    },
    rocket(x, y) {
      ctx.fillStyle = '#ff5a3a';
      ctx.fillRect(sx(x) - 2, sy(y) - 2, 4, 4);
    },
    toScreen(x, y, out) {
      out.x = sx(x);
      out.y = sy(y) - 6;
      return out;
    },
  };
}
