// Kermisknokkers: how each character looks. Same order as the roster
// (shared/games/duel-roster.js); a test checks the ids match.
// head(ctx, x, y, r, t): hair/hat on the head at (x, y).
// item(ctx, hx, hy, a, pose, t): something in the front hand (a = forearm angle).
// body(ctx, hipX, hipY, shX, shY, w, pose): extra on the torso (stripes, apron, skirt).
// behind(...): drawn behind the body (cape).
// Units are world units, y up, x forward (see rig.js).
import { shade } from './rig.js';

const TAU = Math.PI * 2;

function circle(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function skirt(ctx, hx, hy, w, color, len = 0.42) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(hx - w * 0.8, hy + 0.05);
  ctx.lineTo(hx + w * 0.8, hy + 0.05);
  ctx.lineTo(hx + w * 1.5, hy - len);
  ctx.lineTo(hx - w * 1.5, hy - len);
  ctx.closePath();
  ctx.fill();
}

const LOOKS = [
  {
    id: 'ringo', skin: '#f1c49a', top: '#d8333f', bottom: '#2f3b5c', shoe: '#2a2220', bulk: 0.2,
    body(ctx, hx, hy, sx, sy, w) {
      ctx.strokeStyle = '#fff4e6';
      ctx.lineWidth = 0.06;
      for (let i = 1; i <= 3; i++) {
        const f = i / 4;
        ctx.beginPath();
        ctx.moveTo(hx - w * 0.8 + (sx - w - hx + w * 0.8) * f, hy + (sy - hy) * f);
        ctx.lineTo(hx + w * 0.8 + (sx + w - hx - w * 0.8) * f, hy + (sy - hy) * f);
        ctx.stroke();
      }
    },
    head(ctx, x, y, r) {
      ctx.fillStyle = '#3b2f2a';
      ctx.beginPath();
      ctx.ellipse(x - 0.02, y + r * 0.55, r * 1.15, r * 0.45, -0.1, 0, TAU);
      ctx.fill();
      ctx.fillRect(x, y + r * 0.35, r * 1.3, r * 0.25);
    },
    item(ctx, x, y) {
      ctx.strokeStyle = '#ffd23e';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.arc(x + 0.08, y, 0.13, 0, TAU);
      ctx.stroke();
    },
  },
  {
    id: 'kees', skin: '#e8b48e', top: '#9aa4b1', bottom: '#5d6673', shoe: '#30343a', bulk: 0.27,
    body(ctx, hx, hy, sx, sy) {
      circle(ctx, (hx + sx) / 2 + 0.05, (hy + sy) / 2, 0.11, '#e14a2b');
      circle(ctx, (hx + sx) / 2 + 0.05, (hy + sy) / 2, 0.05, '#ffd23e');
    },
    head(ctx, x, y, r) {
      ctx.fillStyle = '#c9ced6';
      ctx.beginPath();
      ctx.arc(x, y + 0.02, r * 1.12, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = '#e14a2b';
      ctx.fillRect(x - r * 1.12, y - 0.01, r * 2.24, 0.06);
      ctx.fillStyle = 'rgba(160, 220, 255, 0.85)';
      ctx.fillRect(x + 0.02, y - 0.03, r * 0.95, 0.09);
    },
  },
  {
    id: 'zwier', skin: '#d9a679', top: '#1f8a5b', bottom: '#f1d36b', shoe: '#7a3b2a', bulk: 0.19,
    behind(ctx, hx, hy, sx, sy, pose, t) {
      const flap = Math.sin(t * 6) * 0.06 + (pose.spin ? 0.3 : 0);
      ctx.fillStyle = '#b3264a';
      ctx.beginPath();
      ctx.moveTo(sx - 0.12, sy);
      ctx.lineTo(sx + 0.05, sy);
      ctx.lineTo(hx - 0.25 - flap, hy - 0.2);
      ctx.lineTo(hx - 0.5 - flap, hy - 0.05);
      ctx.closePath();
      ctx.fill();
    },
    body(ctx, hx, hy, sx, sy) {
      ctx.fillStyle = '#f1d36b';
      for (let i = 0; i < 3; i++) circle(ctx, hx + (sx - hx) * (0.25 + i * 0.25) + 0.06, hy + (sy - hy) * (0.25 + i * 0.25), 0.03, '#f1d36b');
    },
    head(ctx, x, y, r) {
      ctx.fillStyle = '#1b1410';
      ctx.beginPath();
      ctx.arc(x - 0.02, y + 0.03, r * 1.02, Math.PI * 0.05, Math.PI * 1.05);
      ctx.fill();
      ctx.fillStyle = '#f1d36b';
      ctx.fillRect(x - r, y + r * 0.35, r * 2, 0.05);
    },
  },
  {
    id: 'mirella', skin: '#c98f6b', top: '#5b2a86', bottom: '#5b2a86', shoe: '#2b1a36', bulk: 0.21,
    body(ctx, hx, hy, sx, sy, w) {
      skirt(ctx, hx, hy, w, '#47206a', 0.55);
      ctx.fillStyle = '#ffd23e';
      for (let i = 0; i < 4; i++) circle(ctx, hx - w * 1.3 + i * w * 0.85, hy - 0.5, 0.03, '#ffd23e');
    },
    head(ctx, x, y, r) {
      ctx.fillStyle = '#d8333f';
      ctx.beginPath();
      ctx.arc(x, y + 0.02, r * 1.12, Math.PI * -0.05, Math.PI * 1.05);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x - r * 0.9, y);
      ctx.lineTo(x - r * 1.9, y - r * 1.4);
      ctx.lineTo(x - r * 0.4, y - r * 0.4);
      ctx.fill();
      circle(ctx, x + r * 0.7, y - r * 0.55, 0.04, '#ffd23e');
    },
    item(ctx, x, y, a, pose, t) {
      const glow = pose.glow ? 0.12 + Math.sin(t * 20) * 0.03 : 0;
      if (glow) circle(ctx, x + 0.12, y + 0.05, 0.16 + glow, 'rgba(170, 220, 255, 0.35)');
      circle(ctx, x + 0.12, y + 0.05, 0.12, 'rgba(190, 230, 255, 0.9)');
      circle(ctx, x + 0.08, y + 0.09, 0.035, '#ffffff');
    },
  },
  {
    id: 'gerrit', skin: '#efc29c', top: '#e0a321', bottom: '#2c5c8f', shoe: '#3a2a20', bulk: 0.23,
    body(ctx, hx, hy, sx, sy, w) {
      ctx.fillStyle = '#2c5c8f';
      ctx.fillRect(hx - w * 0.7, hy - 0.05, w * 1.4, (sy - hy) * 0.55);
      ctx.fillRect(hx - w * 0.6, hy, 0.05, sy - hy - 0.02);
      ctx.fillRect(hx + w * 0.5, hy, 0.05, sy - hy - 0.02);
    },
    head(ctx, x, y, r) {
      ctx.fillStyle = '#e14a2b';
      ctx.beginPath();
      ctx.arc(x, y + 0.03, r * 1.05, 0, Math.PI);
      ctx.fill();
      ctx.fillRect(x, y + 0.01, r * 1.4, 0.05);
    },
    item(ctx, x, y, a, pose) {
      // A grabber claw on a telescope arm (longer while it reaches).
      const len = pose.reach ?? 0;
      const ex = x + Math.sin(a) * len;
      const ey = y - Math.cos(a) * len;
      if (len > 0) {
        ctx.strokeStyle = '#8d96a3';
        ctx.lineWidth = 0.06;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }
      ctx.strokeStyle = '#c9ced6';
      ctx.lineWidth = 0.05;
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(a - Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0.1, 0.1);
      ctx.lineTo(0.18, 0.04);
      ctx.moveTo(0, 0);
      ctx.lineTo(0.1, -0.1);
      ctx.lineTo(0.18, -0.04);
      ctx.stroke();
      ctx.restore();
    },
  },
  {
    id: 'suus', skin: '#f6d0b4', top: '#ff8fc0', bottom: '#ff8fc0', shoe: '#c43c7d', bulk: 0.19,
    body(ctx, hx, hy, sx, sy, w) {
      skirt(ctx, hx, hy, w, '#ff6fae', 0.4);
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 3; i++) circle(ctx, hx - w + i * w, hy - 0.3, 0.035, '#ffffff');
    },
    head(ctx, x, y, r, t) {
      // Candy floss hair.
      const p = Math.sin(t * 3) * 0.01;
      ctx.fillStyle = '#ffc2df';
      for (const [dx, dy, rr] of [[-0.1, 0.12, 0.13], [0.03, 0.17, 0.14], [0.13, 0.1, 0.1], [-0.17, 0, 0.1]]) {
        ctx.beginPath();
        ctx.arc(x + dx, y + dy + p, rr, 0, TAU);
        ctx.fill();
      }
    },
    item(ctx, x, y) {
      ctx.strokeStyle = '#f5e6c8';
      ctx.lineWidth = 0.035;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 0.05, y + 0.25);
      ctx.stroke();
      circle(ctx, x + 0.06, y + 0.36, 0.13, '#ffc2df');
    },
  },
  {
    id: 'goos', skin: '#eac3a0', top: '#23232e', bottom: '#23232e', shoe: '#101014', bulk: 0.2,
    body(ctx, hx, hy, sx, sy) {
      ctx.fillStyle = '#f4f1ea';
      ctx.beginPath();
      ctx.moveTo(sx + 0.02, sy);
      ctx.lineTo(sx + 0.12, sy);
      ctx.lineTo((hx + sx) / 2 + 0.06, (hy + sy) / 2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#d8333f';
      ctx.fillRect(sx + 0.02, sy - 0.06, 0.1, 0.05);
      ctx.fillStyle = '#23232e';
      ctx.beginPath();
      ctx.moveTo(hx - 0.15, hy);
      ctx.lineTo(hx - 0.32, hy - 0.42);
      ctx.lineTo(hx - 0.05, hy - 0.05);
      ctx.fill();
    },
    head(ctx, x, y, r) {
      ctx.fillStyle = '#101014';
      ctx.fillRect(x - r * 1.3, y + r * 0.6, r * 2.6, 0.05);
      ctx.fillRect(x - r * 0.85, y + r * 0.6, r * 1.7, r * 1.9);
      ctx.fillStyle = '#d8333f';
      ctx.fillRect(x - r * 0.85, y + r * 0.75, r * 1.7, 0.05);
      ctx.strokeStyle = '#1d1b22';
      ctx.lineWidth = 0.02;
      ctx.beginPath();
      ctx.moveTo(x + 0.03, y - 0.06);
      ctx.quadraticCurveTo(x + 0.1, y - 0.02, x + 0.17, y - 0.07);
      ctx.stroke();
    },
    item(ctx, x, y, a) {
      ctx.strokeStyle = '#101014';
      ctx.lineWidth = 0.04;
      const ex = x + Math.sin(a) * 0.32;
      const ey = y - Math.cos(a) * 0.32;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      circle(ctx, ex, ey, 0.03, '#f4f1ea');
    },
  },
  {
    id: 'oma', skin: '#f0c9a8', top: '#6f8fb8', bottom: '#6f8fb8', shoe: '#4a3a30', bulk: 0.24,
    body(ctx, hx, hy, sx, sy, w) {
      skirt(ctx, hx, hy, w, '#58769c', 0.5);
      ctx.fillStyle = '#fbf6ec';
      ctx.fillRect(hx - w * 0.6, hy - 0.4, w * 1.2, (sy - hy) * 0.8 + 0.4);
    },
    head(ctx, x, y, r) {
      ctx.fillStyle = '#d9d6d2';
      ctx.beginPath();
      ctx.arc(x - 0.02, y + 0.03, r * 1.05, Math.PI * 0.1, Math.PI * 1.1);
      ctx.fill();
      circle(ctx, x - r * 0.9, y + r * 0.6, r * 0.55, '#d9d6d2');
      ctx.strokeStyle = '#2b2b33';
      ctx.lineWidth = 0.02;
      ctx.beginPath();
      ctx.arc(x + 0.09, y + 0.03, 0.045, 0, TAU);
      ctx.stroke();
    },
    item(ctx, x, y) {
      circle(ctx, x + 0.06, y + 0.03, 0.09, '#b8732f');
      circle(ctx, x + 0.04, y + 0.06, 0.03, '#f6e7c8');
    },
  },
  {
    id: 'vonk', skin: '#e9b78f', top: '#ff7a1a', bottom: '#ff7a1a', shoe: '#2a2a2a', bulk: 0.2,
    body(ctx, hx, hy, sx, sy, w) {
      ctx.fillStyle = '#ffd23e';
      ctx.fillRect(hx - w * 0.75, hy + (sy - hy) * 0.15, w * 1.5, 0.06);
    },
    head(ctx, x, y, r) {
      ctx.fillStyle = '#ffb627';
      ctx.beginPath();
      ctx.moveTo(x - r, y + r * 0.2);
      for (let i = 0; i <= 5; i++) {
        const a = Math.PI * (1 - i / 5);
        ctx.lineTo(x + Math.cos(a) * r * 1.0, y + Math.sin(a) * r * 1.0);
        ctx.lineTo(x + Math.cos(a - 0.3) * r * 1.6, y + Math.sin(a - 0.3) * r * 1.6 + 0.02);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#2a2a2a';
      ctx.fillRect(x - 0.02, y + 0.02, r * 1.1, 0.06);
    },
    item(ctx, x, y, a, pose) {
      if (!pose.rocket) return;
      ctx.fillStyle = '#d8333f';
      ctx.fillRect(x - 0.04, y, 0.08, 0.28);
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.moveTo(x - 0.05, y + 0.28);
      ctx.lineTo(x + 0.05, y + 0.28);
      ctx.lineTo(x, y + 0.38);
      ctx.fill();
    },
  },
  {
    id: 'henk', skin: '#e3a982', top: '#f4f1ea', bottom: '#3d2f28', shoe: '#1e1a18', bulk: 0.27,
    body(ctx, hx, hy, sx, sy, w) {
      ctx.fillStyle = '#d8333f';
      ctx.fillRect(hx - w * 0.75, hy + (sy - hy) * 0.5, w * 1.5, 0.08);
      ctx.fillRect(hx - w * 0.75, hy + (sy - hy) * 0.2, w * 1.5, 0.08);
    },
    head(ctx, x, y, r) {
      ctx.fillStyle = '#2a1d16';
      ctx.beginPath();
      ctx.ellipse(x + 0.09, y - 0.07, 0.1, 0.035, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x - 0.02, y + 0.04, r * 0.98, Math.PI * 0.3, Math.PI * 0.95);
      ctx.fill();
    },
    item(ctx, x, y, a) {
      // A big wooden mallet: handle along the forearm, head at its end.
      const ex = x + Math.sin(a) * 0.55;
      const ey = y - Math.cos(a) * 0.55;
      ctx.strokeStyle = '#a0703f';
      ctx.lineWidth = 0.06;
      ctx.beginPath();
      ctx.moveTo(x - Math.sin(a) * 0.08, y + Math.cos(a) * 0.08);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(a);
      ctx.fillStyle = '#7a4f2a';
      ctx.fillRect(-0.2, -0.12, 0.4, 0.24);
      ctx.fillStyle = '#5a3a1f';
      ctx.fillRect(-0.2, -0.12, 0.06, 0.24);
      ctx.fillRect(0.14, -0.12, 0.06, 0.24);
      ctx.restore();
    },
  },
];

for (const L of LOOKS) {
  L.dark = { top: shade(L.top, 0.72), bottom: shade(L.bottom, 0.72), shoe: shade(L.shoe, 0.72), skin: shade(L.skin, 0.8) };
}

export { LOOKS };
