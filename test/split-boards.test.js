// Splitscreen: two boards of one game on one page. What a board draws, points
// at or steps through comes from its own frame, never from module-wide state
// that the board next to it overwrites every frame.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { installFakeDom } from './fake-dom.js';
import { makeGame, human } from './board-helpers.js';
import { PAD_BUTTONS } from '../shared/gamepads.js';
import ludo from '../shared/rules/ludo.js';
import memory from '../shared/rules/memory.js';
import mines from '../shared/rules/mines.js';
import pesten from '../shared/rules/pesten.js';

const dom = installFakeDom();
test.after(() => dom.restore());

const noopCtx = () => new Proxy({}, {
  get: (t, k) => (k in t ? t[k] : () => ({ width: 10, addColorStop() {} })),
  set: (t, k, v) => { t[k] = v; return true; },
});
document.createElement = ((old) => (tag) => {
  const el = old(tag);
  if (tag === 'canvas') Object.assign(el, { style: {}, getContext: noopCtx });
  return el;
})(document.createElement);

const players = [human('p1', 0), human('p2', 1)];

async function board(id, player, state) {
  const { createGame, meta } = await import(`../public/games/${id}/client.js`);
  const canvas = document.createElement('canvas');
  const sent = [];
  const game = createGame();
  game.mount(
    { canvas, ctx: noopCtx(), width: meta.width, height: meta.height, toLogical: (x, y) => ({ x, y }) },
    { send: (t, m) => sent.push(m.data) },
    { session: { me: player.id, room: { players }, send() {} }, sfx: { play() {} }, side: document.createElement('aside'), keyboard: player === players[0], reducedMotion: true },
  );
  game.onSnapshot({ state });
  return {
    game,
    sent,
    draw: () => { game.update(1 / 60); game.render(1); },
    step: (dx, dy = 0) => game.onGamepad(0, { dx, dy }),
    a: () => game.onGamepad(1 << PAD_BUTTONS.A, { dx: 0, dy: 0 }),
    click: (x, y) => canvas.dispatchEvent(Object.assign(new Event('click'), { clientX: x, clientY: y })),
  };
}

test('Erger je niet!: the second pawn can be chosen, whichever pane draws last', async () => {
  for (const turn of [0, 1]) {
    const { game } = makeGame(ludo, players, { seed: 1 });
    const { seatIds } = game;
    game.state = { ...game.state, turn, phase: 'move', die: 3, pawns: game.state.pawns.map(() => [2, 10, -1, -1]) };
    const panes = [];
    for (const p of players) panes.push(await board('ludo', p, game.snapshot(p)));
    const mine = panes[players.findIndex((p) => p.id === seatIds[turn])];
    const draw = () => panes.forEach((b) => b.draw());
    draw();
    mine.a(); // shows the cursor
    draw();
    mine.step(1);
    draw();
    mine.a();
    assert.deepEqual(mine.sent, [{ type: 'move', move: { type: 'move', pawn: 1 } }], `turn of player ${turn + 1}`);
    assert.equal(panes.find((b) => b !== mine).sent.length, 0);
  }
});

// Two boards of another size: after the small one drew, the big one still has all its cells.
for (const [rules, big, small] of [
  [mines, { cols: 20, rows: 14 }, { cols: 8, rows: 6 }],
  [memory, { cols: 8, rows: 6 }, { cols: 4, rows: 3 }],
]) {
  test(`${rules.id}: a board keeps its own size`, async () => {
    const cells = ({ cols, rows }, s) => {
      const n = cols * rows;
      const view = { ...s.view, cols, rows };
      for (const [k, v] of Object.entries(view)) if (Array.isArray(v) && v.length === s.view.cols * s.view.rows) view[k] = Array.from({ length: n }, () => v[0]);
      return { ...s, view, legal: Array.from({ length: n }, (_, c) => ({ c })) };
    };
    const { game } = makeGame(rules, players, { seed: 1 });
    const me = players.find((p) => game.snapshot(p).toMove.includes(game.seatOf(p)));
    const s = game.snapshot(me);
    const a = await board(rules.id, me, cells(big, s));
    const b = await board(rules.id, me, cells(small, s));
    const draw = () => { a.draw(); b.draw(); };
    draw();
    assert.deepEqual(a.game.cursor, { col: big.cols / 2, row: big.rows / 2 }, 'starts in the middle');
    a.a();
    for (let i = 0; i < big.cols / 2 - 1; i++) { a.step(1); draw(); }
    for (let i = 0; i < big.rows / 2 - 1; i++) { a.step(0, 1); draw(); }
    a.a();
    const last = big.cols * big.rows - 1;
    assert.equal((a.sent[0]?.move ?? {}).c, last, 'the last cell with the cursor');
    draw();
    const size = a.game.spec;
    // The click on the middle of a cell of the big board, found with its own pick.
    let hit = null;
    for (let y = size.height; y > 0 && !hit; y -= 5) for (let x = size.width; x > 0 && !hit; x -= 5) if (size.pick(x, y, a.game.frame()) === last) hit = [x, y];
    assert.ok(hit, 'the last cell can be pointed at');
    b.draw();
    a.click(...hit);
    assert.equal(a.sent[1]?.move?.c, last, 'and with the pointer');
  });
}

test('pesten: a table keeps its own hand', async () => {
  const { game } = makeGame(pesten, players, { seed: 1 });
  const me = players.find((p) => game.snapshot(p).toMove.includes(game.seatOf(p)));
  const s = game.snapshot(me);
  const hand = s.view.hand;
  const a = await board('pesten', me, s);
  const b = await board('pesten', me, { ...s, view: { ...s.view, hand: hand.slice(0, 1) } });
  const cols = new Set();
  a.a();
  for (let i = 0; i <= hand.length; i++) {
    a.draw();
    b.draw();
    cols.add(a.game.cursor.col);
    a.step(1);
  }
  assert.equal(cols.size, hand.length + 1, 'every card and the pile');
});

// Module-wide variables that are the same for every instance, or only used within one call.
const SHARED_LETS = new Set(['board/kit.js instances', 'chess/pieces.js paths', 'paintball/world.js W', 'paintball/world.js H']);

test('no game keeps changing state in a module-wide variable, or looks beyond its own pane', () => {
  for (const e of readdirSync('public/games', { recursive: true })) {
    if (!e.endsWith('.js')) continue;
    const src = readFileSync(join('public/games', e), 'utf8');
    for (const [, name] of src.matchAll(/^(?:export )?(?:let|var) (\w+)/gm)) assert.ok(SHARED_LETS.has(`${e} ${name}`), `${e}: module-wide '${name}'`);
    assert.doesNotMatch(src, /get (cols|rows)\(\)/, `${e}: the grid of the cursor is a function of f`);
    assert.doesNotMatch(src, /closest\('\.view--game'\)/, `${e}: use touchArea()`);
  }
});
