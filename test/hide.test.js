// Verstoppertje: seeded decoy spots, deterministic movement, complete bot
// games, and above all: the seeker's view must not give away the hiders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import hide from '../server/games/hide.js';
import { PropFeed, PROPS_PER_SNAP, VIEW } from '../server/games/hide-view.js';
import { inKeepClear, HAUNT, wrapAngle, HD, HIDE_PHASE as PH, HIDER_MODE as MODE, NO_SPOT, PROP_TYPES, generateSpots, stepMover, pokeReach, blocked, rayProp } from '../shared/games/hide.js';
import { HIDE_MAPS } from '../shared/maps/hide-maps.js';
import { ByteWriter, ByteReader } from '../shared/binary.js';
import { createRng } from '../shared/rng.js';

const DT = HD.DT;
function fakeRoom(players) {
  const room = {
    clock: 0, events: [], results: null,
    gamePlayers: () => players,
    now: () => room.clock,
    emit: (e, data) => room.events.push({ e, ...data }),
    endGame(results) { room.results = results; },
  };
  return room;
}
const bot = (slot, level = 'normal') => ({ id: `b${slot}`, slot, name: `Bot${slot}`, color: slot, isBot: true, botLevel: level });
const human = (slot) => ({ id: `h${slot}`, slot, name: `Mens${slot}`, color: slot, isBot: false, connected: true });
const tick = (game, room, n = 1) => {
  for (let i = 0; i < n && !room.results; i++) {
    room.clock += DT * 1000;
    game.tick(DT);
  }
};
function snap(game, view) {
  game.beginSnapshot();
  const w = new ByteWriter(64);
  game.snapshot(w, view);
  return w.toBytes();
}
const ticksUntil = (game, room, phase) => {
  for (let i = 0; i < 30 * 600 && game.phase !== phase && !room.results; i++) tick(game, room);
};

// Decoder mirroring public/games/hide/client.js (kept small on purpose).
function decode(bytes) {
  const r = new ByteReader(bytes);
  const s = { phase: r.u8(), left: r.u16() / 10, round: r.u8(), rounds: r.u8(), seeker: r.u8(), seed: r.u32() };
  s.sx = r.u16();
  s.sy = r.u16();
  s.yaw = r.i16();
  s.pitch = r.i8();
  s.ack = r.u16();
  s.players = [];
  for (let n = r.u8(); n > 0; n--) s.players.push({ slot: r.u8(), score: r.u8(), flags: r.u8(), spot: r.u8() });
  s.props = [];
  for (let n = r.u8(); n > 0; n--) s.props.push({ id: r.u8(), x: r.u16(), y: r.u16() });
  s.hiders = null;
  if (r.remaining) {
    s.hiders = [];
    for (let n = r.u8(); n > 0; n--) {
      const h = { slot: r.u8(), mode: r.u8(), spot: r.u8(), ack: r.u16() };
      h.type = h.mode >> 2;
      h.mode &= 3;
      if (h.mode === MODE.ROAM) [h.x, h.y] = [r.u16(), r.u16()];
      s.hiders.push(h);
    }
  }
  assert.equal(r.remaining, 0);
  return s;
}

test('spots come from the seed: same seed same props, free of walls and doorways', () => {
  for (const map of Object.values(HIDE_MAPS)) {
    const a = generateSpots(map, 1234);
    assert.deepEqual(a, generateSpots(map, 1234));
    assert.notDeepEqual(a.x, generateSpots(map, 99).x);
    assert.ok(a.count >= 40 && a.count <= 250, `${map.key}: ${a.count} props`);
    for (let i = 0; i < a.count; i++) {
      assert.equal(a.x[i], Math.round(a.x[i] * HD.Q) / HD.Q);
      assert.equal(a.r[i], Math.fround(PROP_TYPES[a.type[i]].r));
      for (const b of map.solids) {
        const cx = Math.max(b.x0, Math.min(b.x1, a.x[i]));
        const cy = Math.max(b.y0, Math.min(b.y1, a.y[i]));
        assert.ok(Math.hypot(a.x[i] - cx, a.y[i] - cy) >= a.r[i], `${map.key}: prop ${i} in a ${b.kind}`);
      }
    }
  }
});

test('movement is deterministic, on the 1/Q grid, and never enters a wall', () => {
  const map = HIDE_MAPS.huis;
  const t = generateSpots(map, 7);
  const rng = createRng(5);
  const inputs = Array.from({ length: 1500 }, () => [rng() * 2 - 1, rng() * 2 - 1]);
  const run = () => {
    const s = { x: 150, y: 70 };
    for (const [ax, ay] of inputs) {
      stepMover(s, ax, ay, HD.RUN_SPEED, DT, map, HD.SEEK_R, t, -1);
      assert.equal(s.x, Math.fround(s.x));
      for (const b of map.solids) assert.ok(!(s.x > b.x0 && s.x < b.x1 && s.y > b.y0 && s.y < b.y1), 'inside a solid');
    }
    return s;
  };
  assert.deepEqual(run(), run());
});

test('sight and pointing: walls block, a prop in front is hit', () => {
  const map = HIDE_MAPS.huis;
  assert.ok(!blocked(map, 60, 40, 160, 40), 'through the doorway (x = 120, y 30-48)');
  assert.ok(blocked(map, 60, 60, 160, 60));
  assert.ok(!blocked(map, 60, 60, 100, 70));
  const t = { count: 1, x: new Float32Array([60]), y: new Float32Array([60]), r: new Float32Array([3]), type: new Uint8Array([0]) };
  assert.equal(rayProp(t, map, 40, 60, HD.EYE, 0, -0.3, HD.POKE_RANGE), 0);
  assert.equal(rayProp(t, map, 40, 60, HD.EYE, Math.PI, 0, HD.POKE_RANGE), -1);
  assert.ok(pokeReach(t, map, 0, 40, 60, 0));
  assert.ok(!pokeReach(t, map, 0, 40, 60, Math.PI / 2));
  assert.ok(!pokeReach(t, map, 0, 10, 60, 0), 'too far');
});

test('the prop feed: always the same number, moved props first, every prop within count/S snapshots', () => {
  const f = new PropFeed();
  f.reset(49);
  const seen = new Set();
  for (let i = 0; i < Math.ceil(49 / PROPS_PER_SNAP); i++) {
    f.select(49);
    assert.equal(f.n, PROPS_PER_SNAP);
    for (let j = 0; j < f.n; j++) seen.add(f.sel[j]);
    for (let j = 1; j < f.n; j++) assert.ok(f.sel[j] > f.sel[j - 1], 'ascending ids');
  }
  assert.equal(seen.size, 49);
  f.moved(30);
  for (let i = 0; i < 3; i++) {
    f.select(49);
    assert.ok([...f.sel].includes(30));
  }
});

test('bot games run to the end on both maps; everyone seeks once', () => {
  for (const map of ['huis', 'tuin']) {
    const players = [bot(0, 'easy'), bot(1, 'normal'), bot(2, 'hard'), bot(3, 'hard'), bot(4, 'normal'), bot(5, 'easy')];
    const room = fakeRoom(players);
    const game = hide.create(room, { map, time: 90, hide: 15, seed: 3 });
    tick(game, room, 30 * 60 * 15);
    assert.ok(room.results, 'finished');
    assert.equal(room.events.filter((e) => e.e === 'round').length, 6);
    assert.equal(room.results.rows.length, 6);
    assert.ok(room.events.some((e) => e.e === 'poke'), 'the seeker bots poke');
    for (const row of room.results.rows) assert.ok(Number(row.values[0]) > 0);
  }
});

// Build a game with human hiders (no bot moves) and put them where we want.
function staged(spots, settings = {}) {
  const players = [human(0), human(1), human(2), human(3)];
  const room = fakeRoom(players);
  const game = hide.create(room, { map: 'huis', time: 120, hide: 15, seed: 42, ...settings });
  const hiders = game.ents.filter((e) => e !== game.seekerEnt);
  hiders.forEach((e, i) => game._settle(e, spots[i]));
  return { room, game, hiders };
}

test('NO LEAK: the seeker snapshot is byte-identical whoever hides where', () => {
  const a = staged([3, 10, 20]);
  const b = staged([40, 7, 25]);
  assert.equal(a.game.seekerEnt.player.id, b.game.seekerEnt.player.id, 'same seed → same seeker');
  for (const phase of [PH.HIDE, PH.SEEK]) {
    ticksUntil(a.game, a.room, phase);
    ticksUntil(b.game, b.room, phase);
    tick(a.game, a.room, 25);
    tick(b.game, b.room, 25);
    for (let i = 0; i < 12; i++) {
      tick(a.game, a.room, 2);
      tick(b.game, b.room, 2);
      const sa = snap(a.game, VIEW.PUBLIC);
      const sb = snap(b.game, VIEW.PUBLIC);
      assert.deepEqual(sa, sb, `phase ${phase}: identical bytes`);
      const d = decode(sa);
      assert.equal(d.hiders, null, 'no hider section');
      for (const p of d.players) if (p.slot !== d.seeker) assert.equal(p.spot, NO_SPOT, 'no prop next to a hidden player');
    }
    // The hiders' own view does tell them (and it differs).
    assert.notDeepEqual(decode(snap(a.game, VIEW.HIDERS)).hiders.map((h) => h.spot), decode(snap(b.game, VIEW.HIDERS)).hiders.map((h) => h.spot));
  }
  // Events so far name no player and are the same in both games.
  const strip = (room) => room.events.map((e) => JSON.stringify(e));
  assert.deepEqual(strip(a.room), strip(b.room));
  for (const e of a.room.events) for (const v of Object.values(e)) assert.ok(!String(v).startsWith('h'), 'no player id in events');
});

test('NO LEAK: other rounds and roles give a seeker snapshot of the same size and layout', () => {
  const sizes = new Set();
  const players = [bot(0), bot(1), bot(2), bot(3), bot(4)];
  const room = fakeRoom(players);
  const game = hide.create(room, { map: 'tuin', time: 90, hide: 15, seed: 8 });
  const seekers = new Set();
  for (let i = 0; i < 30 * 60 * 12 && !room.results; i++) {
    tick(game, room);
    if (i % 3 || game.phase > PH.SEEK || !game.seekerEnt) continue;
    seekers.add(game.seekerEnt.player.id);
    const view = game.viewOf(game.seekerEnt.player);
    assert.equal(view, VIEW.PUBLIC);
    const bytes = snap(game, view);
    sizes.add(bytes.length);
    const d = decode(bytes);
    assert.equal(d.props.length, PROPS_PER_SNAP);
    assert.equal(d.hiders, null);
  }
  assert.equal(seekers.size, 5, 'every player sought');
  assert.deepEqual([...sizes], [10 + 9 + 1 + 5 * 4 + 1 + PROPS_PER_SNAP * 5]);
});

test('NO LEAK: a poke on a decoy and on a hider is answered in the same shape', () => {
  const { room, game, hiders } = staged([3, 10, 20]);
  ticksUntil(game, room, PH.SEEK);
  const s = game.seekerEnt;
  const t = game.t;
  const pokeAt = (k) => {
    s.x = t.x[k] - 8;
    s.y = t.y[k];
    s.pokeCd = 0;
    room.events.length = 0;
    game.onAction(s.player, { k, a: 0 });
    return room.events.find((e) => e.e === 'poke');
  };
  let decoy = 0;
  while (game.taken[decoy] || !pokeReach(t, game.map, decoy, t.x[decoy] - 8, t.y[decoy], 0)) decoy++;
  const left = game.phaseEnd;
  const miss = pokeAt(decoy);
  assert.ok(game.phaseEnd < left, 'a decoy costs time');
  const k = hiders[1].spot;
  if (!pokeReach(t, game.map, k, t.x[k] - 8, t.y[k], 0)) return; // staged spot against a wall: skip
  const hit = pokeAt(k);
  assert.deepEqual(Object.keys(miss).sort(), Object.keys(hit).sort());
  assert.equal(miss.r, 0);
  assert.equal(hit.r, 1);
  assert.equal(hiders[1].mode, MODE.FOUND);
  // Found = public: now (and only now) its prop is next to its slot.
  const d = decode(snap(game, VIEW.PUBLIC));
  assert.equal(d.players.find((p) => p.slot === hiders[1].player.slot).spot, k);
  assert.equal(game.viewOf(hiders[1].player), VIEW.HIDERS, 'a found player watches with the hiders');
});

test('NO LEAK: a taunt looks like haunting and its points stay hidden until the reveal', () => {
  const { room, game, hiders } = staged([3, 10, 20]);
  ticksUntil(game, room, PH.SEEK);
  const before = decode(snap(game, VIEW.PUBLIC)).players.map((p) => p.score);
  room.events.length = 0;
  game.onAction(hiders[0].player, { w: 1 });
  assert.deepEqual(room.events, [], 'nothing straight from the socket message (timing would tell)');
  tick(game, room);
  const wobs = room.events.filter((e) => e.e === 'wob');
  assert.ok(wobs.some((e) => e.k === hiders[0].spot), 'sent with the haunting of the next tick');
  assert.ok(wobs.length >= 1 + HAUNT.TAUNT_DECOYS, 'a taunt never points at one prop alone');
  const ks = wobs.map((w) => w.k);
  assert.deepEqual(ks, [...ks].sort((a, b) => a - b), 'sorted, the hider is not first');
  for (const w of wobs) assert.deepEqual(Object.keys(w).sort(), ['e', 'k']);
  tick(game, room, 30 * 20);
  assert.deepEqual(decode(snap(game, VIEW.PUBLIC)).players.map((p) => p.score), before, 'no visible score change in the seek phase');
  ticksUntil(game, room, PH.REVEAL);
  assert.equal(game.viewOf(game.seekerEnt.player), VIEW.HIDERS);
  const after = decode(snap(game, VIEW.HIDERS));
  assert.ok(after.hiders, 'after the round everyone sees who was where');
  assert.ok(after.players.find((p) => p.slot === hiders[0].player.slot).score > after.players.find((p) => p.slot === hiders[1].player.slot).score);
});

test('haunting moves decoys and hiders alike; the hider moves with its prop', () => {
  const { room, game, hiders } = staged([3, 10, 20]);
  ticksUntil(game, room, PH.SEEK);
  const k = hiders[0].spot;
  game.push[k * 3] = 0.5;
  game.push[k * 3 + 1] = 1;
  game.push[k * 3 + 2] = 0;
  const x = game.t.x[k];
  tick(game, room, 10);
  assert.notEqual(game.t.x[k], x);
  assert.equal(hiders[0].x, game.t.x[k]);
  // Over a long time haunting picks props of every kind (no "never moves = hider").
  const picked = new Set();
  for (let i = 0; i < 2000; i++) {
    room.events.length = 0;
    game._haunt(DT * 30);
    game._flushWobs();
    for (const e of room.events) picked.add(e.k);
  }
  assert.ok(picked.has(hiders[1].spot) && picked.has(hiders[2].spot));
});

test('the seeker bot plays fair: same moves whoever hides where (until it finds someone)', () => {
  const run = (spots) => {
    const players = [bot(0, 'hard'), human(1), human(2), human(3)];
    const room = fakeRoom(players);
    const game = hide.create(room, { map: 'huis', time: 120, hide: 15, seed: 11 });
    if (!game.seekerEnt.player.isBot) return null;
    game.ents.filter((e) => e !== game.seekerEnt).forEach((e, i) => game._settle(e, spots[i]));
    const trace = [];
    for (let i = 0; i < 30 * 60 && game.phase !== PH.REVEAL; i++) {
      tick(game, room);
      if (room.events.some((e) => e.e === 'poke' && e.r === 1)) break;
      trace.push(game.seekerEnt.x, game.seekerEnt.y);
    }
    return trace;
  };
  const a = run([1, 2, 3]);
  if (!a) return;
  const b = run([30, 31, 32]);
  const n = Math.min(a.length, b.length);
  assert.ok(n > 300);
  assert.deepEqual(a.slice(0, n), b.slice(0, n));
});

test('spectators get the public view; the hide phase is blind and frozen', () => {
  const { room, game } = staged([3, 10, 20]);
  assert.equal(game.viewOf({ id: 'nobody' }), VIEW.PUBLIC);
  const props = Array.from(game.t.x);
  game.onInput(game.seekerEnt.player, { seq: 1, buttons: 0, ax: 1, ay: 0, aim: 0 });
  const sx = game.seekerEnt.x;
  tick(game, room, 30 * 5);
  assert.equal(game.seekerEnt.x, sx, 'the seeker cannot walk while counting');
  assert.deepEqual(Array.from(game.t.x), props, 'no prop moves in the hide phase');
});

test('a hider slides its prop in the seek phase (and only then); the prop is sent as moved', () => {
  const { room, game, hiders } = staged([3, 10, 20]);
  const e = hiders[0];
  const k = e.spot;
  let seq = 0;
  const push = () => game.onInput(e.player, { seq: ++seq, buttons: 0, ax: 1, ay: 0, aim: 0 });
  const x0 = game.t.x[k];
  for (let i = 0; i < 10; i++) {
    push();
    tick(game, room);
  }
  assert.equal(game.t.x[k], x0, 'frozen in the hide phase');
  ticksUntil(game, room, PH.SEEK);
  for (let i = 0; i < 20; i++) {
    push();
    tick(game, room);
  }
  assert.notEqual(game.t.x[k], x0);
  assert.equal(e.x, game.t.x[k]);
  game.beginSnapshot();
  assert.ok([...game.feed.sel].includes(k));
});

test('absurd angles cannot hang the server (wrapAngle is O(1))', () => {
  for (const a of [1e300, -1e300, 1e9, Infinity, NaN, 7, -7]) {
    const w = wrapAngle(a);
    assert.ok(w >= -Math.PI && w <= Math.PI, `${a} → ${w}`);
  }
  const { room, game } = staged([3, 10, 20]);
  ticksUntil(game, room, PH.SEEK);
  const left = game.phaseEnd;
  game.onAction(game.seekerEnt.player, { k: 0, a: 1e300 });
  assert.equal(game.phaseEnd, left, 'ignored');
});

test('a hider moves exactly like a haunting shove: same duration range, one step per tick', () => {
  const { room, game, hiders } = staged([3, 10, 20]);
  ticksUntil(game, room, PH.SEEK);
  const e = hiders[0];
  const k = e.spot;
  let seq = 0;
  const moves = [];
  let px = game.t.x[k];
  let py = game.t.y[k];
  for (let i = 0; i < 90; i++) {
    for (let j = 0; j < 3; j++) game.onInput(e.player, { seq: ++seq, buttons: 0, ax: 0.3, ay: 0.95, aim: 0 }); // flood inputs
    tick(game, room);
    const d = Math.hypot(game.t.x[k] - px, game.t.y[k] - py);
    assert.ok(d <= HD.PROP_SPEED * DT * 1.1, `never more than one step per tick (${d})`);
    moves.push(d > 1e-6);
    px = game.t.x[k];
    py = game.t.y[k];
  }
  const first = moves.indexOf(true);
  let run = 0;
  while (moves[first + run]) run++;
  assert.ok(run * DT <= HAUNT.SHIFT_S[1] + DT * 2 && run * DT >= HAUNT.SHIFT_S[0] - DT * 2, `shove of ${run} ticks`);
});

test('an AFK hider lands on a random free prop, not the nearest one to the spawn', () => {
  const spots = new Set();
  for (let seed = 1; seed <= 12; seed++) {
    const players = [human(0), human(1), human(2)];
    const room = fakeRoom(players);
    const game = hide.create(room, { map: 'huis', time: 90, hide: 15, seed });
    ticksUntil(game, room, PH.SEEK);
    for (const e of game.ents) if (e !== game.seekerEnt) spots.add(Math.hypot(game.t.x[e.spot] - game.map.hiderSpawn.x, game.t.y[e.spot] - game.map.hiderSpawn.y) > 40);
  }
  assert.ok(spots.has(true), 'some far from the spawn');
});

// --- Bugfix round: passages, walls, bots, pokes, leaving, taking a place -----------

test('the seeker is never pushed into a wall by props', () => {
  for (const map of Object.values(HIDE_MAPS)) {
    for (let seed = 1; seed <= 8; seed++) {
      const t = generateSpots(map, seed);
      const rng = createRng(seed);
      const s = { x: map.seekerSpawn.x, y: map.seekerSpawn.y };
      let a = 0;
      for (let i = 0; i < 3000; i++) {
        if (i % 20 === 0) a = rng() * Math.PI * 2;
        stepMover(s, Math.cos(a), Math.sin(a), HD.RUN_SPEED, DT, map, HD.SEEK_R, t, -1, HD.SEEK_PROP_R);
        for (const b of map.solids) {
          const d = Math.hypot(s.x - Math.max(b.x0, Math.min(b.x1, s.x)), s.y - Math.max(b.y0, Math.min(b.y1, s.y)));
          assert.ok(d > HD.SEEK_R - 0.1, `${map.key} seed ${seed}: ${d} from a ${b.kind}`);
        }
      }
    }
  }
});

test('every prop can be reached and poked: nothing blocks a doorway or the start', () => {
  const C = 2;
  const boxDist = (x, y, b) => Math.hypot(x - Math.max(b.x0, Math.min(b.x1, x)), y - Math.max(b.y0, Math.min(b.y1, y)));
  for (const map of Object.values(HIDE_MAPS)) {
    const w = map.width / C;
    const h = map.height / C;
    for (let seed = 1; seed <= 25; seed++) { // seed 8 used to lock the seeker out of half the house
      const t = generateSpots(map, seed);
      const free = (x, y) => {
        for (const b of map.solids) if (boxDist(x, y, b) < HD.SEEK_R) return false;
        for (let i = 0; i < t.count; i++) if (Math.hypot(t.x[i] - x, t.y[i] - y) < t.r[i] + HD.SEEK_PROP_R) return false;
        return true;
      };
      assert.ok(free(map.seekerSpawn.x, map.seekerSpawn.y), `${map.key} seed ${seed}: a prop on the start`);
      const start = Math.floor(map.seekerSpawn.y / C) * w + Math.floor(map.seekerSpawn.x / C);
      const seen = new Uint8Array(w * h);
      const todo = new Set(Array.from({ length: t.count }, (_, i) => i));
      const queue = [start];
      seen[start] = 1;
      while (queue.length && todo.size) {
        const c = queue.pop();
        const cx = c % w;
        const cy = (c - cx) / w;
        const x = cx * C + 1;
        const y = cy * C + 1;
        for (const i of todo) {
          const d = Math.hypot(t.x[i] - x, t.y[i] - y);
          if (d > 28) continue;
          const yaw = Math.atan2(t.y[i] - y, t.x[i] - x);
          const pitch = Math.atan2(PROP_TYPES[t.type[i]].h / 2 - HD.EYE, d);
          if (rayProp(t, map, x, y, HD.EYE, yaw, pitch, HD.POKE_RANGE) === i && pokeReach(t, map, i, x, y, yaw)) todo.delete(i);
        }
        for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
          const n = ny * w + nx;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen[n] || !free(nx * C + 1, ny * C + 1)) continue;
          seen[n] = 1;
          queue.push(n);
        }
      }
      assert.deepEqual([...todo], [], `${map.key} seed ${seed}: props out of reach`);
    }
  }
});

test('sliding props stay out of walls and doorways and keep a gap the seeker fits through', () => {
  assert.ok(HD.PROP_GAP - 0.05 > HD.SEEK_PROP_R * 2);
  for (const map of ['huis', 'tuin']) {
    let moved = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const { game } = staged([3, 10, 20], { map, seed });
      const t = game.t;
      const rng = createRng(seed);
      for (let i = 0; i < 600; i++) {
        const k = Math.floor(rng() * t.count);
        const a = rng() * Math.PI * 2;
        const x = t.x[k];
        const y = t.y[k];
        for (let j = 0; j < 20; j++) game._slide(k, Math.cos(a), Math.sin(a), DT);
        if (t.x[k] !== x || t.y[k] !== y) moved++;
        assert.ok(!inKeepClear(game.map, t.x[k], t.y[k], t.r[k]), 'in a doorway');
        for (const b of game.map.solids) {
          const d = Math.hypot(t.x[k] - Math.max(b.x0, Math.min(b.x1, t.x[k])), t.y[k] - Math.max(b.y0, Math.min(b.y1, t.y[k])));
          assert.ok(d > t.r[k] + HD.WALL_GAP - 0.1, `prop ${k} in a ${b.kind}`);
        }
        for (let o = 0; o < t.count; o++) {
          if (o === k) continue;
          const gap = Math.hypot(t.x[o] - t.x[k], t.y[o] - t.y[k]) - t.r[o] - t.r[k];
          assert.ok(gap > HD.SEEK_PROP_R * 2, `${map} seed ${seed}: gap ${gap} between ${k} and ${o}`);
        }
      }
    }
    assert.ok(moved > 30 * 600 * 0.6, `${map}: props still move (${moved})`);
  }
});

test('the seeker bot does not poke through walls and keeps looking when it saw everything', () => {
  const players = [bot(0, 'easy'), human(1), human(2)];
  const room = fakeRoom(players);
  const game = hide.create(room, { map: 'huis', time: 180, hide: 15, seed: 5 });
  while (!game.seekerEnt.player.isBot) game._newRound();
  ticksUntil(game, room, PH.SEEK);
  const s = game.seekerEnt;
  let refused = 0;
  const poke = game._poke.bind(game);
  game._poke = (e, k, yaw) => {
    const n = room.events.length;
    poke(e, k, yaw);
    if (room.events.length === n) refused++;
  };
  s.bot.skip.fill(1); // it passed over every prop
  s.bot.target = -1;
  const at = [s.x, s.y];
  tick(game, room, 30 * 8);
  assert.ok(Math.hypot(s.x - at[0], s.y - at[1]) > 5, 'walks on');
  tick(game, room, 30 * 60);
  assert.equal(refused, 0);
});

test('poking the same decoy twice costs time once; a slightly early poke still counts', () => {
  const { room, game } = staged([3, 10, 20]);
  ticksUntil(game, room, PH.SEEK);
  const s = game.seekerEnt;
  const t = game.t;
  let k = 0;
  while (game.taken[k] || !pokeReach(t, game.map, k, t.x[k] - 8, t.y[k], 0)) k++;
  s.x = t.x[k] - 8;
  s.y = t.y[k];
  const left = game.phaseEnd;
  game.onAction(s.player, { k, a: 0 });
  assert.equal(game.phaseEnd, left - HD.MISS_PENALTY);
  s.pokeCd = 0.1; // the client's cooldown is over, ours not quite (jitter)
  room.events.length = 0;
  game.onAction(s.player, { k, a: 0 });
  assert.equal(room.events.filter((e) => e.e === 'poke').length, 1, 'answered');
  assert.equal(game.phaseEnd, left - HD.MISS_PENALTY, 'no second penalty');
});

test('what the seeker can point at, the server accepts (props half behind a corner)', () => {
  for (const map of Object.values(HIDE_MAPS)) {
    const rng = createRng(3);
    let n = 0;
    let refused = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const t = generateSpots(map, seed);
      for (let j = 0; j < 1500; j++) {
        const s = { x: rng() * map.width, y: rng() * map.height };
        stepMover(s, 0, 0, 0, DT, map, HD.SEEK_R, t, -1, HD.SEEK_PROP_R);
        const yaw = (rng() * 2 - 1) * Math.PI;
        const k = rayProp(t, map, s.x, s.y, HD.EYE, yaw, -rng() * 0.9, HD.POKE_RANGE);
        if (k < 0) continue;
        n++;
        if (!pokeReach(t, map, k, s.x, s.y, yaw)) refused++;
      }
    }
    assert.ok(n > 3000 && refused <= n / 5000, `${map.key}: ${refused} of ${n} refused`);
  }
});

test('low furniture hides what is behind it from pointing', () => {
  const t = { count: 1, x: new Float32Array([25]), y: new Float32Array([0]), r: new Float32Array([2.2]), type: new Uint8Array([8]) };
  const low = { solids: [{ x0: 14, y0: -10, x1: 21, y1: 10, h: 10 }] };
  const pitch = Math.atan2(3 - HD.EYE, 25);
  assert.equal(rayProp(t, { solids: [] }, 0, 0, HD.EYE, 0, pitch, HD.POKE_RANGE), 0);
  assert.equal(rayProp(t, low, 0, 0, HD.EYE, 0, pitch, HD.POKE_RANGE), -1);
});

test('a seeker who leaves: no survival bonus, and the round counter stays right', () => {
  const { room, game, hiders } = staged([3, 10, 20]);
  ticksUntil(game, room, PH.SEEK);
  room.events.length = 0;
  game.onLeave(game.seekerEnt.player);
  assert.equal(game.phase, PH.REVEAL);
  assert.deepEqual(room.events, [{ e: 'reveal', all: 0, gone: 1 }]);
  for (const h of hiders) assert.deepEqual([h.score, h.survived], [0, 0]);
  const gone = hiders.find((h) => h.player.id === game.order[2]);
  game.onLeave(gone.player); // would seek in round 3
  assert.equal(game.rounds, 3);
  ticksUntil(game, room, PH.HIDE);
  assert.equal(game.round + 1, 2);
  ticksUntil(game, room, PH.REVEAL);
  tick(game, room, 30 * 7);
  assert.equal(game.phase, PH.HIDE);
  assert.equal(game.round + 1, 3, 'round 3 of 3, nothing skipped');
});

test('equal scores share a place', () => {
  const { game, hiders } = staged([3, 10, 20]);
  game.seekerEnt.score = 9;
  for (const h of hiders) h.score = 4;
  assert.deepEqual(game.results().rows.map((r) => r.rank), [1, 2, 2, 2]);
});

test('a hider gets the prop their screen lit up, if it is free and close; the first disguise exists here', () => {
  const { game, hiders } = staged([3, 10, 20]);
  const e = hiders[0];
  const t = game.t;
  game._unsettle(e);
  const near = (k) => Array.from({ length: t.count }, (_, i) => i).filter((i) => !game.taken[i] && i !== k && Math.hypot(t.x[i] - t.x[k], t.y[i] - t.y[k]) < 13);
  let k = 0;
  while (game.taken[k] || !near(k).length) k++;
  const other = near(k)[0];
  e.x = t.x[k];
  e.y = t.y[k];
  e.type = t.type[k];
  game.onAction(e.player, { s: 1, k: other });
  assert.equal(e.spot, other);
  game.onAction(e.player, { s: 1 });
  const taken = hiders[1].spot;
  game.onAction(e.player, { s: 1, k: taken });
  assert.notEqual(e.spot, taken, 'never two players in one prop');
  for (let i = 0; i < 40; i++) {
    game._startHider(e);
    assert.ok(t.type.includes(e.type));
  }
});

test('the poke event tells what the miss cost, in the same shape for decoys and hiders', () => {
  const { room, game, hiders } = staged([3, 10, 20]);
  ticksUntil(game, room, PH.SEEK);
  const s = game.seekerEnt;
  const t = game.t;
  const poke = (k) => {
    room.events.length = 0;
    for (let a = 0; a < 6.3 && !room.events.length; a += 0.2) {
      s.x = t.x[k] - Math.cos(a) * 9;
      s.y = t.y[k] - Math.sin(a) * 9;
      s.pokeCd = 0;
      game.onAction(s.player, { k, a });
    }
    return room.events[0];
  };
  let k = 0;
  while (game.taken[k]) k++;
  assert.deepEqual(poke(k), { e: 'poke', k, r: 0, s: HD.MISS_PENALTY });
  assert.deepEqual(poke(k), { e: 'poke', k, r: 0, s: 0 }, 'again: free, and it says so');
  assert.deepEqual(poke(hiders[0].spot), { e: 'poke', k: hiders[0].spot, r: 1, s: 0 });
});

test('the last hidden player leaves: the round ends, without a bonus for finding everyone', () => {
  const { room, game, hiders } = staged([3, 10, 20]);
  ticksUntil(game, room, PH.SEEK);
  const s = game.seekerEnt;
  for (const h of hiders.slice(0, 2)) {
    for (let a = 0; a < 6.3 && h.mode === MODE.SET; a += 0.2) {
      s.x = h.x - Math.cos(a) * 9;
      s.y = h.y - Math.sin(a) * 9;
      s.pokeCd = 0;
      game.onAction(s.player, { k: h.spot, a });
    }
    assert.equal(h.mode, MODE.FOUND);
  }
  assert.equal(game.phase, PH.SEEK);
  room.events.length = 0;
  game.onLeave(hiders[2].player);
  assert.equal(game.phase, PH.REVEAL);
  assert.deepEqual(room.events, [{ e: 'reveal', all: 0, gone: 1 }]);
  assert.equal(s.score, 10, 'two finds, no bonus');
  ticksUntil(game, room, PH.HIDE);
  assert.equal(game.phase, PH.HIDE, 'the game goes on');
});

test('a late joiner never lands on a prop that was poked, and the seeker bot finds them', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const players = [bot(0, 'hard'), human(1), human(2)];
    const room = fakeRoom(players);
    const game = hide.create(room, { map: 'huis', time: 180, hide: 15, seed });
    while (!game.seekerEnt.player.isBot) game._newRound();
    ticksUntil(game, room, PH.SEEK);
    // Everything was poked, except the hiders' props and three others.
    const open = [];
    for (let i = 0; i < game.t.count; i++) {
      if (game.taken[i]) continue;
      if (open.length < 3) open.push(i);
      else game.pub.checked[i] = 1;
    }
    const late = human(4);
    game.onJoin(late);
    const e = game.ent(late.id);
    assert.ok(open.includes(e.spot), `seed ${seed}: on prop ${e.spot}`);
    for (let i = 0; i < 30 * 150 && game.phase === PH.SEEK && e.mode !== MODE.FOUND; i++) tick(game, room);
    assert.equal(e.mode, MODE.FOUND, `seed ${seed}: found`);
  }
});
