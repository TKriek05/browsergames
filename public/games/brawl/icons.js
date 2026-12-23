// Rammelrand fighter icons: small 2D drawings for the cards and the picker.
import { roundRect } from '../../js/core/hudtext.js';

const INK = '#2b2028';

// Small drawing of fighter i (order of FIGHTERS), centred at (x, y), about 20 units high at s = 1.
export function icon(ctx, i, x, y, s, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = INK;
  ctx.fillStyle = color;
  const dot = (cx, cy, r, fill) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };
  const shape = (pts, fill) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    pts.forEach(([px, py], n) => (n ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };
  if (i === 0) {
    dot(-5, -6, 3.4, '#e8c566');
    dot(5, -6, 3.4, '#e8c566');
    dot(0, 1, 8, color);
    dot(0, 1, 5.8, '#fff4d8');
    ctx.beginPath();
    ctx.moveTo(0, -2.6);
    ctx.lineTo(0, 1);
    ctx.lineTo(3, 2.4);
    ctx.stroke();
  } else if (i === 1) {
    shape([[-6, 10], [6, 10], [4, 1], [-4, 1]], color);
    dot(0, -1, 4.6, '#f0b894');
    shape([[-4, 0], [4, 0], [0, 8]], '#f6f3ea');
    shape([[-5.6, -3], [5.6, -3], [-1, -13]], color);
  } else if (i === 2) {
    ctx.beginPath();
    ctx.arc(0, -3, 7, Math.PI, 0);
    ctx.stroke();
    shape([[6, 1], [12, -5], [10, -7], [5, -2]], color);
    ctx.fillStyle = color;
    roundRect(ctx, -8, -4, 16, 13, 5);
    ctx.fill();
    ctx.stroke();
    dot(0, -5, 1.6, INK);
  } else if (i === 3) {
    ctx.fillStyle = '#c48a4f';
    ctx.fillRect(-1.2, -13, 2.4, 13);
    ctx.strokeRect(-1.2, -13, 2.4, 13);
    shape([[-7, 10], [7, 10], [4, 2], [-4, 2]], '#e3bd62');
    shape([[-4.5, 3], [4.5, 3], [3.5, -3], [-3.5, -3]], color);
  } else if (i === 4) {
    // Open scissors: two blades up, two loops as legs.
    for (const s of [-1, 1]) shape([[s * 0.6, -1], [s * 5.5, -13], [s * 2.6, -1.4]], '#cfd6dc');
    for (const s of [-1, 1]) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(s * 4, 6, 3.4, 5.4, s * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    dot(0, -1, 2.8, '#e8c566');
  } else {
    // Watering can: drum, long spout with a rose, handle at the back.
    ctx.beginPath();
    ctx.arc(-7.5, 1, 5, -1.9, 1.6);
    ctx.stroke();
    shape([[3, 1], [11, -10], [13, -8], [5, 6]], color);
    shape([[10, -11], [15, -7], [13, -5.5], [8.5, -9]], '#9fb0ba');
    shape([[-7, 10], [7, 10], [8, -4], [-8, -4]], color);
    shape([[-8, -4], [8, -4], [6, -7], [-6, -7]], '#9fb0ba');
    dot(-1, 2, 1.6, INK);
    dot(3, 2, 1.6, INK);
  }
  ctx.restore();
}
