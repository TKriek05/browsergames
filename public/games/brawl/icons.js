// Rammelrand fighter icons: small 2D drawings for the cards and the picker.
// Each fighter draws its own (roster/<id>.js → icon); this sets up the pen.
import { roundRect } from '../../js/core/hudtext.js';
import { FIGHTERS } from '../../../shared/games/brawl-fighters.js';
import { CLIENT_ROSTER } from './roster/index.js';

const INK = '#2b2028';

// Small drawing of fighter i (order of FIGHTERS), centred at (x, y), about 20 units high at s = 1.
export function icon(ctx, i, x, y, s, color) {
  const f = CLIENT_ROSTER[FIGHTERS[i]?.id];
  if (!f) return;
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
  f.icon(ctx, { dot, shape, color, INK, roundRect });
  ctx.restore();
}
