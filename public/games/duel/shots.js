// Kermisknokkers: what the specials throw. kind = the thrower's fighter
// index (read by id): Ringo's ring, Suus's candy cloud, Vonk's rocket.
import { FIGHTERS } from '../../../shared/games/duel.js';

const TAU = Math.PI * 2;

export function drawShot(ctx, kind, sx, sy, K, dir, t) {
  ctx.save();
  ctx.translate(sx, sy);
  switch (FIGHTERS[kind]?.id) {
    case 'ringo': { // a spinning golden ring
      const squash = Math.abs(Math.cos(t * 14)) * 0.7 + 0.3;
      ctx.strokeStyle = '#ffd23e';
      ctx.lineWidth = K * 0.07;
      ctx.beginPath();
      ctx.ellipse(0, 0, K * 0.28 * squash, K * 0.28, 0, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 250, 220, 0.8)';
      ctx.lineWidth = K * 0.025;
      ctx.stroke();
      break;
    }
    case 'suus': { // a sticky candy-floss cloud
      ctx.fillStyle = 'rgba(255, 175, 215, 0.9)';
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + t * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * K * 0.25, Math.sin(a) * K * 0.18, K * 0.24, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255, 230, 242, 0.9)';
      ctx.beginPath();
      ctx.arc(-K * 0.06, -K * 0.06, K * 0.16, 0, TAU);
      ctx.fill();
      break;
    }
    case 'vonk': { // a rocket, nose along its flight
      ctx.scale(dir, 1);
      ctx.fillStyle = '#d8333f';
      ctx.fillRect(-K * 0.22, -K * 0.07, K * 0.36, K * 0.14);
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath();
      ctx.moveTo(K * 0.14, -K * 0.08);
      ctx.lineTo(K * 0.28, 0);
      ctx.lineTo(K * 0.14, K * 0.08);
      ctx.fill();
      ctx.fillStyle = '#7a3b2a';
      ctx.fillRect(-K * 0.42, -K * 0.015, K * 0.2, K * 0.03);
      break;
    }
    default:
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, K * 0.2, 0, TAU);
      ctx.fill();
  }
  ctx.restore();
}

// Sparks behind a rocket, sugar behind a cloud.
export function shotTrail(fx, kind, sx, sy, vx, reduced) {
  if (reduced) return;
  const id = FIGHTERS[kind]?.id;
  if (id === 'vonk') fx.spawn(sx - Math.sign(vx) * 8, sy, -vx * 40, 10, 0.3, Math.random() < 0.5 ? '#ffd23e' : '#ff7a1a', 1.8, 60);
  else if (id === 'suus' && Math.random() < 0.3) fx.spawn(sx, sy + 4, 0, 20, 0.4, '#ffd6ea', 1.6);
}
