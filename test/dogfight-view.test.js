// Luchtgevecht: the parts of the client that must agree with the physics
// (scenery you can fly through) and the arrows to enemies off screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIslands } from '../public/games/dogfight/terrain.js';
import { arrowDir } from '../public/games/dogfight/overlay.js';
import { FLOATS_PER_VERTEX } from '../public/js/gl/mesh.js';
import { makeIslands, ISLAND_COUNTS, CONE_FIT } from '../shared/games/dogfight.js';
import { Z_MIN } from '../shared/physics/dogfight.js';

test('only mountains reach the flight band: palms, huts and lighthouses stay below it', () => {
  for (let seed = 100; seed < 160; seed++) {
    // Every kind of island on a few maps, then only double mountains: their
    // side peak is where a palm can stand high (map 129 has one).
    const islands = makeIslands(seed, ISLAND_COUNTS.veel).filter((i) => seed < 104 || i.kind === 2);
    const cones = islands.flatMap((i) => i.cones);
    const v = buildIslands(islands);
    for (let o = 0; o < v.length; o += FLOATS_PER_VERTEX) {
      const y = v[o + 1];
      if (y < Z_MIN) continue;
      // The drawn rock is 1/CONE_FIT wider than the physics, plus 3% noise.
      const rock = cones.some((c) => y <= c.peak * (1 - (Math.hypot(v[o] - c.x, v[o + 2] - c.y) * CONE_FIT) / c.r) * 1.03 + 0.01);
      assert.ok(rock, `seed ${seed}: something without collision at height ${y.toFixed(1)}`);
    }
  }
});

test('arrows to enemies off screen count the height, relative to the nose', () => {
  const me = { x: 0, y: 0, z: 60, h: 0, pitch: 0 };
  const dir = (from, x, y, z) => arrowDir(from, { x, y, z }, { x: 0, y: 0 });
  // Screen axes: +x right, +y down. Flying along +x, right is +y.
  let d = dir(me, 10, 0, 120);
  assert.ok(d.y < 0 && Math.abs(d.x) < 1e-9, 'above: up');
  d = dir(me, 10, 0, 15);
  assert.ok(d.y > 0 && Math.abs(d.x) < 1e-9, 'below: down');
  d = dir(me, 10, 50, 60);
  assert.ok(d.x > 0 && Math.abs(d.y) < 1e-9, 'level and to the right: right');
  d = dir(me, -80, 0, 60);
  assert.ok(d.y > 0, 'straight behind: down');
  // Nose 40 degrees up: an enemy level with us far ahead is now below the view.
  d = dir({ ...me, pitch: 0.7 }, 100, 0, 60);
  assert.ok(d.y > 0, 'relative to the nose');
});
