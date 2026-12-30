// Onthoud 'm: a grid of cards that flip in 3D-ish (horizontal squeeze),
// pairs get the finder's colour, the last mismatch stays visible until the
// next flip.
import { createBoardModule } from '../board/kit.js';
import { roundRect, easeOutCubic, clamp01, feltTable } from '../board/draw.js';
import { SYMBOLS, blitSymbol } from './symbols.js';

const W = 720;
const H = 540;
const GAP = 12;

// Where the cards lie, for this view (more boards can stand on one page).
function fit({ cols, rows }) {
  const maxW = (W - 60 - (cols - 1) * GAP) / cols;
  const maxH = (H - 60 - (rows - 1) * GAP) / rows;
  const ch = Math.min(maxH, maxW * 1.25);
  const cw = ch / 1.25;
  return { cols, rows, cw, ch, x0: (W - (cw * cols + GAP * (cols - 1))) / 2, y0: (H - (ch * rows + GAP * (rows - 1))) / 2 };
}

const cardRect = (layout, c) => {
  const col = c % layout.cols;
  const row = Math.floor(c / layout.cols);
  return { x: layout.x0 + col * (layout.cw + GAP), y: layout.y0 + row * (layout.ch + GAP) };
};

// Classic playing-card back: white edge, red lattice.
function drawBack(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  roundRect(ctx, x + 2, y + 3, w, h, 8);
  ctx.fill();
  roundRect(ctx, x, y, w, h, 8);
  ctx.fillStyle = '#fbf8f0';
  ctx.fill();
  const m = Math.max(4, w * 0.07);
  roundRect(ctx, x + m, y + m, w - m * 2, h - m * 2, 5);
  ctx.fillStyle = '#b8302a';
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = 'rgba(255, 220, 210, 0.35)';
  ctx.lineWidth = 1.5;
  for (let k = -h; k < w + h; k += 10) {
    ctx.beginPath();
    ctx.moveTo(x + k, y);
    ctx.lineTo(x + k - h, y + h);
    ctx.moveTo(x + k - h, y);
    ctx.lineTo(x + k, y + h);
    ctx.stroke();
  }
  ctx.restore();
}

function drawFace(ctx, x, y, w, h, sym, rim) {
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  roundRect(ctx, x + 2, y + 3, w, h, 8);
  ctx.fill();
  roundRect(ctx, x, y, w, h, 8);
  ctx.fillStyle = '#fbf8f0';
  ctx.fill();
  roundRect(ctx, x + 2, y + 2, w - 4, h - 4, 7);
  ctx.strokeStyle = rim;
  ctx.lineWidth = 4;
  ctx.stroke();
  blitSymbol(ctx, sym, x + w / 2, y + h / 2, Math.min(w, h) * 0.62);
}

export const { meta, createGame } = createBoardModule({
  id: 'memory',
  width: W,
  height: H,

  seatLabel: (seat, f) => `${f.view.scores[seat] ?? 0} ${f.view.scores[seat] === 1 ? 'paar' : 'paren'}`,

  cursor: {
    cols: (f) => f.view.cols,
    rows: (f) => f.view.rows,
    target: (col, row, f) => row * f.view.cols + col,
  },

  pick(x, y, f) {
    const layout = fit(f.view);
    for (let c = 0; c < layout.cols * layout.rows; c++) {
      const r = cardRect(layout, c);
      if (x >= r.x && x <= r.x + layout.cw && y >= r.y && y <= r.y + layout.ch) return c;
    }
    return null;
  },

  onPick(c, api, f) {
    if (f.myTurn && f.legal.some((m) => m.c === c)) api.move({ c });
  },

  // Cards that were visible before this move and are hidden now flip back.
  initLocal: () => ({ hideFrom: [], hideAt: 0 }),
  onChange(local, f) {
    const now = f.view.cards;
    const before = f.prev.cards;
    local.hideFrom = before ? before.map((s, c) => (s !== null && now[c] === null ? c : -1)).filter((c) => c >= 0) : [];
    local.hideAt = f.time;
  },

  describe(last, f) {
    const sym = SYMBOLS[last.info.sym]?.name ?? 'kaart';
    const tail = last.info.match === true ? ' Een paar!' : last.info.match === false ? ' Geen paar.' : '';
    return `${f.nameOf(last.seat)} draait een ${sym} om.${tail}`;
  },
  animMs: () => 260,
  sound: (last) => (last.info.match === true ? 'coin' : last.info.match === false ? 'error' : 'click'),
  turnText: (f) => (f.view.open.length === 1 ? 'Kies de tweede kaart!' : 'Jouw beurt: draai een kaart om.'),

  draw(ctx, f) {
    const v = f.view;
    const layout = fit(v);
    feltTable(ctx, 0, 0, W, H, '#1f6a45');
    const lastC = f.last?.info?.c;
    const hideT = f.reduced ? 1 : clamp01((f.time - f.local.hideAt) / 0.25);
    for (let c = 0; c < v.cards.length; c++) {
      const { x, y } = cardRect(layout, c);
      const w = layout.cw;
      const h = layout.ch;
      const sym = v.cards[c];
      // Flip: squeeze horizontally to 0 and open up again.
      let squeeze = 1;
      let showFace = sym !== null;
      if (c === lastC && f.anim < 1 && sym !== null) {
        const t = easeOutCubic(f.anim);
        squeeze = Math.abs(t * 2 - 1);
        showFace = t > 0.5;
      } else if (sym === null && f.local.hideFrom.includes(c) && hideT < 1) {
        squeeze = Math.abs(hideT * 2 - 1);
        showFace = hideT < 0.5;
      }
      ctx.save();
      ctx.translate(x + w / 2, y + h / 2);
      ctx.scale(Math.max(0.02, squeeze), 1);
      ctx.translate(-(x + w / 2), -(y + h / 2));
      const faceSym = sym ?? f.prev.cards?.[c] ?? null;
      if (showFace && faceSym !== null) {
        const owner = v.owner[c];
        const rim = owner >= 0 ? f.colorOf(owner) : v.shown.includes(c) ? '#d62839' : '#c8c2b4';
        if (owner >= 0) ctx.globalAlpha = 0.8;
        drawFace(ctx, x, y, w, h, faceSym, rim);
        ctx.globalAlpha = 1;
      } else {
        drawBack(ctx, x, y, w, h);
      }
      ctx.restore();

      const hovered = f.cursor ? f.cursor.row * layout.cols + f.cursor.col === c : f.hover === c;
      if (hovered && f.myTurn && v.owner[c] === -1 && sym === null) {
        roundRect(ctx, x - 3, y - 3, w + 6, h + 6, 10);
        ctx.strokeStyle = '#ffe14d';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }
  },
});
