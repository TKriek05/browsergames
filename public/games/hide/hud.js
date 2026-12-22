// Verstoppertje HUD on the 2D canvas above the 3D view: timer and round,
// role banner, the blindfold of the seeker, the disguise picker, scores,
// name tags and hints. Plus a top-down view when WebGL is missing.
import { drawText, measureText, roundRect } from '../../js/core/hudtext.js';
import { PROP_TYPES } from '../../../shared/games/hide.js';

const SHADOW = '#101418';
const PANEL = 'rgba(18,16,14,0.62)';

export function createHideHud(view) {
  const { ctx, width: W, height: H } = view;
  const text = (s, x, y, o) => drawText(ctx, s, x, y, { shadow: SHADOW, ...o });

  return {
    ctx,
    clear() {
      ctx.clearRect(0, 0, W, H);
    },

    top(phaseText, time, round) {
      text(`${phaseText} ${time}`, W / 2, 5, { color: '#ffffff', scale: 1.5, align: 'center' });
      text(round, W / 2, 21, { color: '#e8dcc0', align: 'center' });
    },

    // Seeker in the hide phase: eyes shut, counting.
    blind(left, total) {
      ctx.fillStyle = '#0c0a08';
      ctx.fillRect(0, 0, W, H);
      const k = total > 0 ? 1 - left / total : 1;
      ctx.fillStyle = '#2a2018';
      roundRect(ctx, W / 2 - 80, H / 2 + 26, 160, 6, 3);
      ctx.fill();
      ctx.fillStyle = '#f4d06a';
      roundRect(ctx, W / 2 - 80, H / 2 + 26, 160 * Math.max(0.03, k), 6, 3);
      ctx.fill();
      text('OGEN DICHT!', W / 2, H / 2 - 52, { color: '#f4d06a', scale: 2.4, align: 'center' });
      text(String(Math.max(1, Math.ceil(left))), W / 2, H / 2 - 22, { color: '#ffffff', scale: 3.2, align: 'center' });
      text('De anderen verstoppen zich als voorwerp. Zo meteen mag je zoeken.', W / 2, H / 2 + 40, { color: '#d8cdb8', align: 'center' });
    },

    crosshair(active) {
      const cx = W / 2;
      const cy = H / 2;
      ctx.save();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.beginPath();
      ctx.arc(cx, cy, active ? 6 : 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = active ? '#f4d06a' : '#ffffff';
      ctx.stroke();
      ctx.restore();
    },

    // The disguise picker for a roaming hider: all types, current one lit.
    // Kinds that do not exist in this round are dimmed.
    picker(type, kinds) {
      const n = PROP_TYPES.length;
      const cw = 37;
      const x0 = W / 2 - (n * cw) / 2;
      const y = H - 30;
      ctx.fillStyle = PANEL;
      roundRect(ctx, x0 - 4, y - 4, n * cw + 8, 24, 6);
      ctx.fill();
      for (let i = 0; i < n; i++) {
        const on = i === type;
        if (on) {
          ctx.fillStyle = '#f4d06a';
          roundRect(ctx, x0 + i * cw, y - 2, cw - 2, 20, 4);
          ctx.fill();
        }
        const name = PROP_TYPES[i].name.split(' ').pop();
        ctx.globalAlpha = kinds[i] || on ? 1 : 0.35;
        text(i < 9 ? String(i + 1) : '', x0 + i * cw + 3, y, { color: on ? '#201810' : '#bdb2a0', scale: 0.7 });
        drawText(ctx, name.length > 7 ? `${name.slice(0, 6)}.` : name, x0 + i * cw + cw / 2 - 1, y + 7, { color: on ? '#201810' : '#ffffff', scale: 0.8, align: 'center' });
      }
      ctx.globalAlpha = 1;
    },

    scoreboard(rows) {
      const x = W - 6;
      rows.forEach((r, i) => {
        const y = 6 + i * 11;
        const tag = r.seeker ? ' (zoekt)' : r.found ? ' (gevonden)' : '';
        const s = `${r.name.slice(0, 11)}${tag}  ${r.score}`;
        text(s, x, y, { color: r.me ? '#f4d06a' : r.found ? '#bdb2a0' : '#ffffff', align: 'right' });
        ctx.fillStyle = r.color;
        ctx.fillRect(x - measureText(s, 1, ctx) - 8, y + 1.5, 5, 5);
      });
    },

    label(x, y, s, color) {
      text(s, Math.round(x), Math.round(y), { color, align: 'center' });
    },

    center(big, sub = '', color = '#ffffff') {
      if (big) text(big, W / 2, H / 2 - 40, { color, scale: 2.4, align: 'center' });
      if (sub) text(sub, W / 2, H / 2 - 14, { color: '#ffffff', align: 'center' });
    },

    status(s, color = '#ffffff', line = 0) {
      text(s, 8, H - 46 + line * 12, { color });
    },

    hint(s, y = H - 58) {
      const w = measureText(s, 1, ctx) + 20;
      ctx.fillStyle = PANEL;
      roundRect(ctx, W / 2 - w / 2, y, w, 16, 8);
      ctx.fill();
      drawText(ctx, s, W / 2, y + 4, { color: '#ffffff', align: 'center' });
    },
  };
}

// Top-down fallback when WebGL is not available.
export function createFallback2D(view, map) {
  const { ctx, width: W, height: H } = view;
  const s = Math.min((W - 20) / map.width, (H - 50) / map.height);
  const ox = (W - map.width * s) / 2;
  const oy = 34 + (H - 40 - map.height * s) / 2;
  const P = (x, y) => [ox + x * s, oy + y * s];
  return {
    begin() {
      ctx.fillStyle = map.key === 'tuin' ? '#5f9a44' : '#8a6a4a';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = map.key === 'tuin' ? '#6aa94c' : '#c49a6a';
      ctx.fillRect(ox, oy, map.width * s, map.height * s);
      for (const b of map.solids) {
        ctx.fillStyle = b.h >= 14 ? '#4a3626' : '#7d5a3a';
        if (b.kind === 'hedge' || b.kind === 'lowhedge' || b.kind === 'tree') ctx.fillStyle = '#3f7f3a';
        if (b.kind === 'pond') ctx.fillStyle = '#3e8fc0';
        const [x, y] = P(b.x0, b.y0);
        ctx.fillRect(x, y, (b.x1 - b.x0) * s, (b.y1 - b.y0) * s);
      }
    },
    prop(type, x, y, flash) {
      const [px, py] = P(x, y);
      ctx.fillStyle = flash ? '#f4d06a' : '#efe4cc';
      ctx.beginPath();
      ctx.arc(px, py, Math.max(1.5, PROP_TYPES[type].r * s), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3a2a1c';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    },
    ring(x, y, color) {
      const [px, py] = P(x, y);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.stroke();
    },
    person(x, y, yaw, color) {
      const [px, py] = P(x, y);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(px + Math.cos(yaw) * 7, py + Math.sin(yaw) * 7);
      ctx.lineTo(px + Math.cos(yaw + 2.5) * 5, py + Math.sin(yaw + 2.5) * 5);
      ctx.lineTo(px + Math.cos(yaw - 2.5) * 5, py + Math.sin(yaw - 2.5) * 5);
      ctx.fill();
    },
  };
}
