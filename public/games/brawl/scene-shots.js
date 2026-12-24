// Rammelrand shots in 3D: a ball for what flies, a mine, a snare and a peg for
// what is placed. Tinted with the owner's colour (or the fighter's own shot
// colour from roster/<id>.js). Used by scene.js.
import { MeshBuilder } from '../../js/gl/mesh.js';
import { compose } from '../../js/gl/mat4.js';
import { SHOT } from '../../../shared/games/brawl-effects.js';
import { bar } from './model-kit.js';

const DT = 1 / 30;
const TAU = Math.PI * 2;

function meshes(r) {
  const ball = new MeshBuilder().color('#ffffff', { tint: 1, emissive: 0.6 }).sphere(0, 0, 0, 1, 10, 7);
  const mine = new MeshBuilder();
  mine.color('#3a3438').cylinder(0, 0, 0, 0.55, 0.22, 12);
  mine.color('#ffffff', { tint: 1, emissive: 0.4 }).cylinder(0, 0.22, 0, 0.3, 0.08, 10);
  mine.color('#ff5a3c', { emissive: 1 }).sphere(0, 0.34, 0, 0.11, 6, 4);
  const snare = new MeshBuilder();
  snare.color('#8a96a0');
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    const b = ((i + 1) / 10) * TAU;
    bar(snare, [Math.cos(a) * 0.6, 0.05, Math.sin(a) * 0.6], [Math.cos(b) * 0.6, 0.05, Math.sin(b) * 0.6], 0.06, 4);
    snare.color('#ffffff', { tint: 1 }).cone(Math.cos(a) * 0.6, 0.05, Math.sin(a) * 0.6, 0.08, 0.3, 4).color('#8a96a0');
  }
  const peg = new MeshBuilder();
  bar(peg.color('#8d6a44'), [0, -0.6, 0], [0, 0.1, 0], 0.08, 6);
  bar(peg.color('#ffffff', { tint: 1 }), [0, 0.1, 0], [0.35, 0.35, 0], 0.07, 6);
  peg.color('#ffffff', { tint: 1, emissive: 0.5 }).sphere(0.38, 0.38, 0, 0.12, 6, 4);
  return [ball, mine, snare, peg].map((m) => r.mesh(m.build()));
}

export function createShotDraw(r, M, LIFT, calm) {
  const [ball, mine, snare, peg] = meshes(r);
  return {
    // sh: the shot at its tick, frac: how far into the next tick, P: its spec,
    // tint: the colour, time: seconds (for blinking).
    draw(sh, frac, P, tint, time) {
      const x = sh.x + sh.vx * DT * frac;
      const y = sh.y + sh.vy * DT * frac + LIFT;
      if (sh.kind === SHOT.MINE) {
        compose(M, x, y, 0);
        r.draw(mine, M, tint, 1, sh.age >= P.arm && !calm ? 0.25 + 0.25 * Math.sin(time * 14) : 0);
      } else if (sh.kind === SHOT.SNARE) {
        compose(M, x, y, 0, 0, 0, 0, 1);
        r.draw(snare, M, tint, 1, 0);
      } else if (sh.kind === SHOT.HOOK) {
        compose(M, x, y, 0);
        r.draw(peg, M, tint, 1, 0);
      } else {
        const s = P.r * (1 + 0.35 * (sh.ch / 30));
        compose(M, x, y, 0, 0, 0, 0, s);
        r.draw(ball, M, tint, 0.95, calm ? 0.2 : 0.2 + 0.15 * Math.sin(time * 20));
      }
    },
  };
}
