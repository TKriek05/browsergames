// Splitscreen: how n panes share the screen (pure, see test/split-layout.test.js).
//
// Every candidate grid (columns × rows with room for n panes) is measured: a
// game keeps its aspect ratio (meta.width / meta.height), so the best grid is
// the one where each pane shows the largest game picture. With 2 players a
// wide 3D game on a wide screen can end up on top of each other, a square
// board game side by side. Three players use a 2×2 grid with one empty cell.
export const PANE_GAP = 8; // px between panes (CSS uses the same)
export const PANE_HEADER = 28; // px of the name bar above each pane's field

const CANDIDATES = {
  1: [[1, 1]],
  2: [[2, 1], [1, 2]],
  3: [[2, 2], [3, 1], [1, 3]],
  4: [[2, 2], [4, 1], [1, 4]],
};

// Picture size (px) of one game of aspect `aspect` in a cell of w × h.
function picture(w, h, aspect) {
  const cw = Math.max(0, w);
  const ch = Math.max(0, h - PANE_HEADER);
  const width = Math.min(cw, ch * aspect);
  return { width, height: width / aspect };
}

// → { cols, rows, cell: { w, h }, picture: { width, height } }
export function splitLayout(n, width, height, aspect = 16 / 9) {
  const count = Math.max(1, Math.min(4, n | 0));
  let best = null;
  for (const [cols, rows] of CANDIDATES[count]) {
    const w = (width - PANE_GAP * (cols - 1)) / cols;
    const h = (height - PANE_GAP * (rows - 1)) / rows;
    const pic = picture(w, h, aspect);
    const area = pic.width * pic.height;
    // Prefer the squarer grid when two are (nearly) equally good.
    if (!best || area > best.area * 1.02) best = { cols, rows, cell: { w, h }, picture: pic, area };
  }
  const { area, ...out } = best;
  return out;
}

// Rectangles of the panes inside the area (for tests and the debug view).
export function paneRects(n, width, height, aspect) {
  const { cols, rows, cell } = splitLayout(n, width, height, aspect);
  const out = [];
  for (let i = 0; i < Math.min(4, n); i++) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    if (r >= rows) break;
    out.push({ x: c * (cell.w + PANE_GAP), y: r * (cell.h + PANE_GAP), w: cell.w, h: cell.h });
  }
  return out;
}
