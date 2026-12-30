// Splitscreen grid (public/js/split-layout.js): the biggest picture, nothing overlaps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitLayout, paneRects, PANE_GAP } from '../public/js/split-layout.js';

const SCREENS = [[1920, 1040], [1280, 680], [1366, 700], [800, 1200], [3840, 2100], [1024, 700]];
const ASPECTS = [16 / 9, 4 / 3, 1, 3 / 4, 960 / 400];

test('2, 3 and 4 panes: every pane fits, no overlap, all inside the screen', () => {
  for (const [w, h] of SCREENS) {
    for (const aspect of ASPECTS) {
      for (const n of [1, 2, 3, 4]) {
        const rects = paneRects(n, w, h, aspect);
        assert.equal(rects.length, n, `${n} panes on ${w}×${h}`);
        for (const r of rects) {
          assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= w + 0.01 && r.y + r.h <= h + 0.01, `inside ${w}×${h}`);
        }
        for (let i = 0; i < n; i++) {
          for (let j = i + 1; j < n; j++) {
            const a = rects[i];
            const b = rects[j];
            const apart = a.x + a.w + PANE_GAP - 0.01 <= b.x || b.x + b.w + PANE_GAP - 0.01 <= a.x ||
              a.y + a.h + PANE_GAP - 0.01 <= b.y || b.y + b.h + PANE_GAP - 0.01 <= a.y;
            assert.ok(apart, `panes ${i} and ${j} overlap on ${w}×${h}`);
          }
        }
      }
    }
  }
});

test('the chosen grid gives the biggest picture', () => {
  // Wide racing game on a wide screen: two panes on top of each other is bigger.
  const kart = splitLayout(2, 1920, 1040, 960 / 400);
  assert.deepEqual([kart.cols, kart.rows], [1, 2]);
  // A square board side by side.
  const board = splitLayout(2, 1920, 1040, 1);
  assert.deepEqual([board.cols, board.rows], [2, 1]);
  // A tall tablet: on top of each other.
  const tablet = splitLayout(2, 800, 1200, 16 / 9);
  assert.deepEqual([tablet.cols, tablet.rows], [1, 2]);
  // Four on a tv: 2×2.
  const four = splitLayout(4, 1920, 1040, 16 / 9);
  assert.deepEqual([four.cols, four.rows], [2, 2]);
  // Three: 2×2 with one empty cell, unless a row is clearly bigger.
  const three = splitLayout(3, 1920, 1040, 16 / 9);
  assert.deepEqual([three.cols, three.rows], [2, 2]);
  for (const n of [2, 3, 4]) {
    for (const aspect of ASPECTS) {
      const best = splitLayout(n, 1366, 700, aspect).picture;
      for (let cols = 1; cols <= n; cols++) {
        const rows = Math.ceil(n / cols);
        const cw = (1366 - PANE_GAP * (cols - 1)) / cols;
        const ch = (700 - PANE_GAP * (rows - 1)) / rows - 28;
        const width = Math.min(cw, ch * aspect);
        if (n === 3 && cols === 2) continue;
        assert.ok(best.width >= width * 0.979, `${n} panes, aspect ${aspect.toFixed(2)}: ${cols}×${rows} would be bigger`);
      }
    }
  }
});
