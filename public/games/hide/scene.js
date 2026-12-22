// Verstoppertje in 3D: the world (world.js), the props with their little
// animations (a wobble, a hop while sliding), marker rings under hiders
// (only drawn when this client may know them), the seeker figure and a
// puff of dust when a prop is poked. Cameras: first person (seeker), third
// person behind your own prop (hider) or an overview.
import { createRenderer3D } from '../../js/gl/renderer.js';
import { rgb } from '../../js/gl/mesh.js';
import { create, compose } from '../../js/gl/mat4.js';
import { createParticles3D } from '../../js/gl/particles.js';
import { HD, PROP_TYPES, yawOf, blocked } from '../../../shared/games/hide.js';
import { buildWorld, HIDE_THEMES } from './world.js';
import { buildProps, buildSeeker, buildRing } from './props.js';

const FOV = 1.1;
const WOBBLE_S = 0.9;
const CAM_BACK = 30;
const CAM_UP = 16;
const CAM_WALL = 1.5; // the third-person camera keeps this far from walls
const CAM_MIN_Y = 11; // … and above the low furniture
const WHITE = [1, 1, 1];

export function createHideScene(canvas, { map, reducedMotion }) {
  const r = createRenderer3D(canvas);
  if (!r) return null;
  const th = HIDE_THEMES[map.key];
  const span = Math.max(map.width, map.height);
  r.setColors({
    sky: th.sky,
    fog: th.fog,
    light: th.light,
    sun: { dir: [0.4, 0.75, 0.3], radius: 0.05, top: '#fffbe8', bottom: '#ffe9b0' },
    clouds: { count: 9, color: '#ffffff', shade: '#dfe6f0', seed: 5 },
    shadow: { span: span * 0.75, ahead: 0 },
  });
  const world = r.mesh(buildWorld(map));
  const props = buildProps().map((d) => r.mesh(d));
  const seeker = r.mesh(buildSeeker());
  const ring = r.mesh(buildRing());
  const particles = createParticles3D(300, { reducedMotion });
  const m = create();
  let time = 0;
  const eye = { on: false, x: 0, y: 0, h: 0, dx: 0, dy: 0, dh: 0, len: 0 }; // third person: camera and the line to its target
  const wob = new Map(); // prop id → time it started wobbling

  return {
    update(dt) {
      time += dt;
      particles.update(dt);
    },

    wobble(k) {
      wob.set(k, time);
    },

    clearRound() {
      wob.clear();
      particles.clear();
    },

    puff(x, y, h, found, color) {
      particles.burst(x, h * 0.6, y, found ? rgb(color) : [0.85, 0.8, 0.7], found ? 40 : 18,
        { speed: found ? 34 : 18, life: found ? 0.9 : 0.6, size: found ? 1.6 : 1.3, gravity: -30, up: 0.6 });
    },

    // cam: { mode: 'first' | 'third' | 'overview', x, y, yaw, pitch }
    begin(cam) {
      eye.on = cam.mode === 'third';
      if (cam.mode === 'first') {
        const cp = Math.cos(cam.pitch);
        r.camera(cam.x, HD.EYE, cam.y, cam.x + Math.cos(cam.yaw) * cp * 10, HD.EYE + Math.sin(cam.pitch) * 10, cam.y + Math.sin(cam.yaw) * cp * 10, FOV, 0.4, 900);
      } else if (cam.mode === 'third') {
        // Behind the target; with a wall in the way closer by and higher up.
        let back = CAM_BACK;
        const bx = (d) => cam.x - Math.cos(cam.yaw) * d;
        const by = (d) => cam.y - Math.sin(cam.yaw) * d;
        while (back > 1 && blocked(map, cam.x, cam.y, bx(back + CAM_WALL), by(back + CAM_WALL))) back -= 1;
        const up = Math.max(CAM_MIN_Y, CAM_UP + Math.sin(-cam.pitch) * 18) + (CAM_BACK - back) * 0.6;
        const aim = 6 + Math.sin(cam.pitch) * 6;
        r.camera(bx(back), up, by(back), cam.x, aim, cam.y, FOV, 0.4, 900);
        eye.x = bx(back);
        eye.y = by(back);
        eye.h = up;
        eye.dx = cam.x - eye.x;
        eye.dy = cam.y - eye.y;
        eye.dh = aim - up;
        eye.len = eye.dx * eye.dx + eye.dy * eye.dy;
      } else {
        const a = reducedMotion ? 0.7 : time * 0.05; // a slow turn around the map
        r.camera(map.width / 2 + Math.cos(a) * span * 0.55, span * 0.62, map.height / 2 + Math.sin(a) * span * 0.55, map.width / 2, 0, map.height / 2, 0.95, 1, 1200);
      }
      if (!r.begin()) return false;
      compose(m, 0, 0, 0);
      r.draw(world, m);
      return true;
    },

    // Third person: does this prop stand between the camera and its target?
    inTheWay(x, y, radius, h) {
      if (!eye.on || eye.len < 1) return false;
      const s = ((x - eye.x) * eye.dx + (y - eye.y) * eye.dy) / eye.len; // 0 = camera, 1 = target
      const reach = radius + 1.5;
      if (s > 0.9) return false;
      const at = Math.max(0, s);
      const ox = x - eye.x - eye.dx * at;
      const oy = y - eye.y - eye.dy * at;
      if (ox * ox + oy * oy > reach * reach) return false;
      const far = Math.min(1, at + reach / Math.sqrt(eye.len)); // the line goes down: lowest above the far edge
      return eye.h + eye.dh * far < h + 1;
    },

    // A prop of `type` at (x, y). hop: 0..1 how much it is sliding (bounces).
    // alpha < 1 for ghosts; flash > 0 lights it up (pointed at / can take).
    prop(k, type, x, y, yawStep, hop = 0, alpha = 1, flash = 0) {
      let roll = 0;
      let pitch = 0;
      let lift = 0;
      const w0 = k >= 0 ? wob.get(k) : undefined;
      if (w0 !== undefined) {
        const t = time - w0;
        if (t > WOBBLE_S) wob.delete(k);
        else {
          const fade = 1 - t / WOBBLE_S;
          roll = Math.sin(t * 30) * 0.22 * fade * (reducedMotion ? 0.4 : 1);
          lift = Math.abs(Math.sin(t * 15)) * 0.8 * fade;
        }
      }
      if (hop > 0) {
        lift += Math.abs(Math.sin(time * 18)) * 0.9 * hop;
        pitch = Math.sin(time * 18) * 0.06 * hop;
      }
      compose(m, x, lift, y, yawOf(yawStep), pitch, roll);
      r.draw(props[type], m, WHITE, alpha, flash);
    },

    ring(x, y, radius, color) {
      compose(m, x, 0, y, 0, 0, 0, radius);
      r.draw(ring, m, rgb(color));
    },

    seeker(x, y, yaw, color, walk) {
      const bob = reducedMotion ? 0 : Math.abs(Math.sin(walk)) * 0.5;
      compose(m, x, bob, y, -yaw);
      r.draw(seeker, m, rgb(color));
    },

    endWorld() {
      particles.draw(r, 1, false);
    },

    project(x, y, h, out) {
      return r.project(x, h, y, out);
    },

    destroy() {
      r.destroy();
    },
  };
}

export const propHeight = (type) => PROP_TYPES[type].h;
