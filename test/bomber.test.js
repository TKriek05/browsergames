// Boemstad: arena, movement, explosions, items, bots, snapshot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import bomber from '../server/games/bomber.js';
import { BOMB_COLS, BOMB_ROWS, BT, SPAWNS, buildArena, stepWalker, centre, tileIndex, spiralOrder, isFixedWall } from '../shared/games/bomber.js';
import { BOMB_MAPS, BOMB_MAP_IDS } from '../shared/maps/bomber-arenas.js';
import { ARCADE_PHASE } from '../shared/games/arcade.js';
import { BTN } from '../shared/messages.js';
import { ByteWriter, ByteReader } from '../shared/binary.js';
import { createRng } from '../shared/rng.js';
import { SIM_TICK_RATE } from '../shared/constants.js';

const DT = 1 / SIM_TICK_RATE;
function fakeRoom(players) {
  const room = { clock: 0, events: [], results: null, gamePlayers: () => players, now: () => room.clock,
    emit: (e, d) => room.events.push({ e, ...d }), endGame(r) { room.results = r; } };
  return room;
}
const bot = (id, slot, level = 'normal') => ({ id, slot, name: `Bot${slot}`, color: slot, isBot: true, botLevel: level });
const human = (id, slot) => ({ id, slot, name: `Mens${slot}`, color: slot, isBot: false, connected: true });
function run(game, room, seconds) {
  for (let i = 0; i < seconds * SIM_TICK_RATE && !room.results; i++) game.tick(DT);
}

test('arena: walls around, pillars, free spawn corners, spiral covers the inside', () => {
  const tiles = buildArena(createRng(1));
  for (let x = 0; x < BOMB_COLS; x++) assert.equal(tiles[x], BT.WALL);
  assert.equal(tiles[tileIndex(2, 2)], BT.WALL, 'pillar');
  for (const [x, y] of SPAWNS) {
    assert.equal(tiles[tileIndex(x, y)], BT.FLOOR);
    assert.equal(tiles[tileIndex(x + 1, y)] === BT.BLOCK, false);
  }
  const spiral = spiralOrder();
  assert.equal(new Set(spiral.map(([x, y]) => `${x},${y}`)).size, spiral.length);
});

test('walking: blocked by walls, slides around corners, deterministic', () => {
  const tiles = buildArena(createRng(2), 'stad', 0);
  const bombs = new Uint8Array(BOMB_COLS * BOMB_ROWS);
  const s = { x: centre(1), y: centre(1), dir: 1, speed: 0 };
  for (let i = 0; i < 30; i++) stepWalker(s, -1, 0, DT, tiles, bombs);
  assert.ok(s.x >= 16 + 6.5 - 0.01, 'stopped by the border');
  // Slightly off the lane, moving down past a pillar: slide into the lane.
  const t = { x: centre(1) + 5, y: centre(1), dir: 1, speed: 0 };
  for (let i = 0; i < 20; i++) stepWalker(t, 0, 1, DT, tiles, bombs);
  assert.ok(t.y > centre(1) + 10, 'moved down');
  assert.ok(Math.abs(t.x - centre(1)) < 1, 'snapped to the lane');
  assert.equal(t.x, Math.fround(t.x));
});

test('a bomb blows up a house, reveals items and burns a player', () => {
  const a = human('p1', 0);
  const b = human('p2', 1);
  const room = fakeRoom([a, b]);
  const game = bomber.create(room, { wins: 2, seed: 3 });
  run(game, room, 3.05);
  assert.equal(game.phase, ARCADE_PHASE.PLAY);
  const ea = game.ents[0];
  // Clear the area, put a house two tiles right of player A with an item inside.
  const [sx, sy] = SPAWNS[0];
  const house = tileIndex(sx + 2, sy);
  game.tiles[house] = BT.BLOCK;
  game.hidden[house] = 1;
  game.onInput(a, { seq: 1, buttons: BTN.A, ax: 0, ay: 0, aim: 0 });
  run(game, room, 0.1);
  assert.equal(game.bombs.length, 1);
  run(game, room, 2.5);
  assert.ok(room.events.some((e) => e.e === 'boom'));
  assert.equal(game.tiles[house], BT.FLOOR, 'house destroyed');
  assert.equal(game.items[house], 1, 'item revealed');
  assert.equal(ea.alive, false, 'A stood still on the bomb');
});

test('bots play full rounds and one of them wins the match', () => {
  const room = fakeRoom([bot('p1', 0, 'hard'), bot('p2', 1, 'easy')]);
  const game = bomber.create(room, { wins: 2, seed: 4 });
  run(game, room, 400);
  assert.ok(room.results, 'ended');
  assert.equal(Number(room.results.rows[0].values[0]), 2);
});

test('snapshot encoding has the documented layout', () => {
  const room = fakeRoom([bot('p1', 0), human('p2', 3)]);
  const game = bomber.create(room, { wins: 2, seed: 5 });
  run(game, room, 4);
  const w = new ByteWriter();
  game.snapshot(w);
  const r = new ByteReader(w.toBytes());
  assert.equal(r.u8(), ARCADE_PHASE.PLAY);
  r.f32(); r.u8(); r.u8(); r.u8();
  assert.equal(r.u8(), BOMB_MAP_IDS.indexOf('stad'), 'map');
  assert.equal(r.u8(), 2);
  r.pos += 2 * 18 + Math.ceil((BOMB_COLS * BOMB_ROWS) / 4);
  const nb = r.u8();
  r.pos += nb * 3;
  const nf = r.u8();
  r.pos += nf * 2;
  const ni = r.u8();
  assert.equal(r.remaining, ni * 3);
});

test('maps: well-formed layouts, open spawns, every open tile reachable, a map per round', () => {
  assert.ok(BOMB_MAP_IDS.length >= 5);
  for (const id of BOMB_MAP_IDS) {
    const { layout } = BOMB_MAPS[id];
    if (layout) {
      assert.equal(layout.length, BOMB_ROWS, id);
      for (const row of layout) {
        assert.equal(row.length, BOMB_COLS, `${id}: row ${row}`);
        assert.match(row, /^[#~T.,B]+$/, id);
      }
    }
    const tiles = buildArena(createRng(5), id, 0);
    for (const [x, y] of SPAWNS) {
      for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!isFixedWall(x + dx, y + dy, id)) continue;
        assert.ok(dx || dy, `${id}: spawn ${x},${y} is a wall`);
      }
      assert.equal(tiles[tileIndex(x, y)], BT.FLOOR, `${id}: spawn ${x},${y}`);
    }
    // Without blocks, every floor tile can be reached from the first spawn.
    const seen = new Set([tileIndex(...SPAWNS[0])]);
    const todo = [SPAWNS[0]];
    while (todo.length) {
      const [x, y] = todo.pop();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const i = tileIndex(x + dx, y + dy);
        if (tiles[i] === BT.WALL || seen.has(i)) continue;
        seen.add(i);
        todo.push([x + dx, y + dy]);
      }
    }
    const floors = tiles.filter((t) => t !== BT.WALL).length;
    assert.equal(seen.size, floors, `${id}: all open tiles connected`);
    const spiral = spiralOrder(id);
    assert.ok(spiral.every(([x, y]) => !isFixedWall(x, y, id)), `${id}: sudden death only drops on open tiles`);
  }
  // 'Every round another map'.
  const room = fakeRoom([human('p1', 0), human('p2', 1)]);
  const game = bomber.create(room, { wins: 3, seed: 4, map: 'wissel' });
  const maps = [game.mapId];
  for (let i = 0; i < 3; i++) {
    game._newRound();
    maps.push(game.mapId);
  }
  assert.equal(new Set(maps).size, 4, `four rounds, four maps (${maps})`);
  assert.deepEqual(room.events.filter((e) => e.e === 'round').map((e) => e.map), maps);
  const fixed = bomber.create(fakeRoom([human('p1', 0)]), { wins: 1, seed: 4, map: 'haven' });
  assert.equal(fixed.mapId, 'haven');
});

test('what is under the blocks does not follow from the arena', (t) => {
  const make = (seed) => bomber.create(fakeRoom([human('p1', 0), human('p2', 1)]), { wins: 2, seed });
  assert.deepEqual(make(3).hidden, make(3).hidden, 'a test seed gives the same items');
  t.mock.method(Math, 'random', () => 0.5); // the same public arena twice
  const [a, b] = [make(), make()];
  assert.deepEqual(a.tiles, b.tiles);
  assert.notDeepEqual(a.hidden, b.hidden);
});
