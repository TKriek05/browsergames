// Luchtgevecht: the bullets on the client. Each shot is known once (its start
// and direction) and flown here with the same function as on the server.
import { INTERP_DELAY_MS } from '../../../shared/constants.js';
import { DIR_X, DIR_Y, pitchCos, pitchSin } from '../../../shared/physics/dogfight.js';
import { DOG_RULES, bulletRange, bulletAt } from '../../../shared/games/dogfight.js';

const MAX_BULLETS = 200;
const F = 9; // x, y, z, h, p, range, t0 (server ms), slot, own (1 = shown in the present)
const FULL_RANGE = DOG_RULES.BULLET_SPEED * DOG_RULES.BULLET_LIFE_S;

export function createBullets() {
  const data = new Float64Array(MAX_BULLETS * F);
  const at = { x: 0, y: 0, z: 0 };
  let count = 0;

  function remove(i) {
    const last = --count;
    if (i !== last) data.copyWithin(i * F, last * F, (last + 1) * F);
  }

  return {
    // shot: { x, y, z, h, p }
    add(shot, cones, t0, slot, own) {
      if (count >= MAX_BULLETS) return;
      const o = count++ * F;
      data[o] = shot.x; data[o + 1] = shot.y; data[o + 2] = shot.z;
      data[o + 3] = shot.h; data[o + 4] = shot.p;
      data[o + 5] = bulletRange(shot.x, shot.y, shot.z, shot.h, shot.p, cones);
      data[o + 6] = t0; data[o + 7] = slot; data[o + 8] = own ? 1 : 0;
    },

    // Others' bullets fly in the interpolated past, ours in the present.
    draw(now, scene, flat, colorOf) {
      for (let i = count - 1; i >= 0; i--) {
        const o = i * F;
        const age = ((data[o + 8] ? now : now - INTERP_DELAY_MS) - data[o + 6]) / 1000;
        if (age < 0) continue;
        const h = data[o + 3];
        const p = data[o + 4];
        const range = data[o + 5];
        if (!bulletAt(data[o], data[o + 1], data[o + 2], h, p, range, age, at)) {
          // Stopped by the sea or a mountain: show where.
          if (range < FULL_RANGE && bulletAt(data[o], data[o + 1], data[o + 2], h, p, range, (range * 0.999) / DOG_RULES.BULLET_SPEED, at)) {
            scene?.impact(at.x, at.y, at.z);
          }
          remove(i);
          continue;
        }
        if (scene) scene.tracer(at.x, at.y, at.z, DIR_X[h] * pitchCos(p), DIR_Y[h] * pitchCos(p), pitchSin(p), colorOf(data[o + 7]));
        else flat.bullet(at.x, at.y);
      }
    },
  };
}
