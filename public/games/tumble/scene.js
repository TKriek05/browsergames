// Tuimelrace in 3D: the course (static world + everything that moves, drawn
// at a fractional course tick with the same shared functions the physics
// uses), the runners with a little animation, a chase camera and effects.
// Game (x, y, z) → 3D (x, z, -y).
import { createRenderer3D } from '../../js/gl/renderer.js';
import { rgb } from '../../js/gl/mesh.js';
import { create, compose } from '../../js/gl/mat4.js';
import { createParticles3D } from '../../js/gl/particles.js';
import { TB, HZ, boxOffset, boxTilt, hazardAngle } from '../../../shared/physics/tumble.js';
import { THEMES, buildWorld, boxMesh, beltStripes, riverRipples, hazardMesh, runnerBody, runnerFoot, runnerHand, ringMesh } from './models.js';

const TAU = Math.PI * 2;
const CAM_BACK = 11;
const CAM_UP = 7.2;
const CAM_AHEAD = 9;
const MODEL = 1.05; // runners look a touch bigger than their hitbox
const SIDES = [-1, 1];

export function createTumbleScene(canvas, { reducedMotion }) {
  const r = createRenderer3D(canvas);
  if (!r) return null;
  const particles = createParticles3D(reducedMotion ? 200 : 800, { reducedMotion });
  const m = create();
  const off = { x: 0, y: 0, z: 0 };
  const body = r.mesh(runnerBody());
  const foot = r.mesh(runnerFoot());
  const hand = r.mesh(runnerHand());
  const ring = r.mesh(ringMesh());
  const anims = new Map();
  const cam = { x: 0, y: 0, z: 0, ready: false };
  let world = null;
  let moving = []; // [{ b, mesh }]
  let belts = []; // [{ b, mesh }]
  let hazards = []; // [{ h, mesh }]
  let theme = THEMES.fabriek;
  let time = 0;
  let last = performance.now();
  let dtFrame = 0;
  let shake = 0;

  function freeCourse() {
    for (const list of [moving, belts, hazards]) for (const o of list) r.free(o.mesh);
    if (world) r.free(world);
    moving = [];
    belts = [];
    hazards = [];
    world = null;
  }

  const animOf = (slot) => {
    let a = anims.get(slot);
    if (!a) {
      a = { x: 0, y: 0, z: 0, yaw: 0, phase: 0, speed: 0, land: 0, air: false, spin: 0 };
      anims.set(slot, a);
    }
    return a;
  };

  return {
    r,

    setCourse(C) {
      freeCourse();
      theme = THEMES[C.id] ?? THEMES.fabriek;
      r.setColors({ sky: theme.sky, fog: theme.fog, light: theme.light, sun: theme.sun, clouds: theme.clouds, shadow: { span: 70, ahead: 18 } });
      world = r.mesh(buildWorld(C, theme));
      for (const b of C.boxes) {
        if (b.P) moving.push({ b, mesh: r.mesh(boxMesh(b, theme)) });
        if (b.cvy) belts.push({ b, mesh: r.mesh(beltStripes(b, theme.stripe)) });
        else if (b.cvx) belts.push({ b, mesh: r.mesh(riverRipples(b, theme.ripple)) });
      }
      for (const h of C.hazards) hazards.push({ h, mesh: r.mesh(hazardMesh(h, theme)) });
      cam.ready = false;
      anims.clear();
      particles.clear();
    },

    update(dt) {
      particles.update(dt);
      shake = Math.max(0, shake - dt * 8);
    },

    // Chase camera behind (x, y, z) (game coordinates), smoothed.
    begin(x, y, zIn) {
      const z = zIn < -2 ? -2 : zIn; // falling: the camera stays at course level
      const now = performance.now();
      dtFrame = Math.min(0.1, (now - last) / 1000);
      last = now;
      time += dtFrame;
      if (!cam.ready || Math.abs(cam.y - y) > 25 || Math.abs(cam.z - z) > 12) {
        cam.x = x;
        cam.y = y;
        cam.z = z;
        cam.ready = true;
      } else {
        const k = 1 - Math.exp(-dtFrame * 6);
        cam.x += (x - cam.x) * k;
        cam.y += (y - cam.y) * k;
        cam.z += (z - cam.z) * (1 - Math.exp(-dtFrame * 3));
      }
      const sx = shake && !reducedMotion ? (Math.random() - 0.5) * shake : 0;
      r.camera(cam.x * 0.55 + sx, cam.z + CAM_UP, -(cam.y - CAM_BACK), cam.x * 0.75, cam.z + 1.4, -(cam.y + CAM_AHEAD), 0.95, 0.5, 400);
      if (!r.begin()) return false;
      if (world) {
        compose(m, 0, 0, 0);
        r.draw(world, m);
      }
      return true;
    },

    // Everything that moves on the course at (fractional) tick k.
    course(k) {
      for (const { b, mesh } of moving) {
        boxOffset(b, k, off);
        const roll = b.tilt ? Math.atan(boxTilt(b, k)) : 0;
        compose(m, b.cx + off.x, b.z + off.z, -(b.cy + off.y), 0, 0, roll);
        r.draw(mesh, m);
      }
      for (const { b, mesh } of belts) {
        if (b.cvx) {
          const sx = (((k * TB.DT * b.cvx) % 2.4) + 2.4) % 2.4;
          compose(m, b.cx + sx - 1.2, b.z, -b.cy);
        } else {
          const shift = (((k * TB.DT * b.cvy) % 2) + 2) % 2;
          compose(m, b.cx, b.z, -(b.cy + shift - 1));
        }
        r.draw(mesh, m);
      }
      for (const { h, mesh } of hazards) {
        const a = hazardAngle(h, k) * TAU;
        if (h.type === HZ.SWEEP) compose(m, h.cx, h.z0, -h.cy, a);
        else compose(m, h.cx, h.cz, -h.cy, 0, 0, a);
        r.draw(mesh, m);
      }
    },

    // A runner. o: { vx, vy, air, stunned, done } (speeds may be estimated).
    runner(slot, x, y, z, fx, fy, color, o) {
      const a = animOf(slot);
      const dt = dtFrame || 1 / 60;
      const vx = o.vx ?? (x - a.x) / dt;
      const vy = o.vy ?? (y - a.y) / dt;
      if (Math.abs(x - a.x) > 6 || Math.abs(y - a.y) > 6) a.speed = 0;
      else a.speed += (Math.min(14, Math.hypot(vx, vy)) - a.speed) * Math.min(1, dt * 10);
      if (a.air && !o.air) a.land = 0.18;
      a.air = o.air;
      a.x = x;
      a.y = y;
      a.z = z;
      a.land = Math.max(0, a.land - dt);
      const want = Math.atan2(fy, fx);
      let d = want - a.yaw;
      d -= Math.round(d / TAU) * TAU;
      a.yaw += d * Math.min(1, dt * 14);
      a.phase += a.speed * dt * 1.7;
      const running = a.speed > 1 && !o.air;
      const bob = running && !reducedMotion ? Math.abs(Math.sin(a.phase)) * 0.14 : 0;
      const squash = a.land > 0 ? -0.1 : 0;
      let pitch = 0;
      let roll = -Math.min(0.28, a.speed / 40);
      if (o.stunned) {
        a.spin += dt * (reducedMotion ? 4 : 14);
        pitch = Math.sin(a.spin) * 0.6;
        roll = Math.cos(a.spin * 0.7) * 0.5;
      } else a.spin = 0;
      if (o.done && !reducedMotion) roll = 0.25 + Math.sin(time * 6 + slot) * 0.15; // cheering
      const gy = z + bob + squash;
      compose(m, x, gy, -y, a.yaw, pitch, roll, MODEL);
      r.draw(body, m, color);
      // Feet and hands swing with the run.
      const cy = Math.cos(a.yaw);
      const sy = Math.sin(a.yaw);
      const swing = running ? Math.sin(a.phase) * 0.35 : o.air ? 0.2 : 0;
      for (const side of SIDES) {
        const f = swing * side;
        const sxo = sy * side * 0.32;
        const szo = cy * side * 0.32;
        compose(m, x + cy * f + sxo, z + (running ? Math.max(0, -Math.sin(a.phase) * side) * 0.18 : 0), -y - sy * f + szo, a.yaw);
        r.draw(foot, m);
        const hx = cy * -f * 0.8 + sy * side * 0.92;
        const hz = -sy * -f * 0.8 + cy * side * 0.92;
        compose(m, x + hx, gy + (o.done ? 1.9 : 0.95), -y + hz);
        r.draw(hand, m, color);
      }
      if (o.stunned && !reducedMotion && Math.random() < 0.3) {
        particles.spawn(x + (Math.random() - 0.5), z + 2.5, -y + (Math.random() - 0.5), 0, 1.5, 0, 0.5, '#ffe14d', 0.25, 0, 0.95);
      }
      if (running && !reducedMotion && Math.random() < a.speed / 60) {
        particles.spawn(x, z + 0.1, -y, -vx * 0.05, 0.6, vy * 0.05, 0.4, '#e8e0d0', 0.3, -2, 0.9);
      }
    },

    // A ring on the ground (your own runner; brighter while a push is ready).
    marker(x, y, z, color, alpha) {
      compose(m, x, z + 0.02, -y);
      r.draw(ring, m, color, alpha);
    },

    dust(x, y, z, n = 10) {
      particles.burst(x, z + 0.2, -y, '#f2ead8', reducedMotion ? 3 : n, { speed: 4, life: 0.45, size: 0.45, gravity: -6, up: 0.3 });
    },

    hit(x, y, z) {
      particles.burst(x, z + 1.2, -y, '#ffe14d', reducedMotion ? 4 : 18, { speed: 8, life: 0.5, size: 0.4, gravity: -10, up: 0.8 });
      if (!reducedMotion) shake = Math.max(shake, 0.6);
    },

    push(x, y, z, fx, fy) {
      for (let i = 0; i < (reducedMotion ? 4 : 12); i++) {
        const s = 6 + Math.random() * 4;
        particles.spawn(x + fx * 0.9, z + 1.1, -(y + fy * 0.9), fx * s + (Math.random() - 0.5) * 3, Math.random() * 2, -(fy * s) + (Math.random() - 0.5) * 3, 0.3, '#ffffff', 0.35, 0, 0.85);
      }
    },

    splash(x, y, z) {
      const c = rgb(theme.pitDeep);
      particles.burst(x, Math.max(z, theme.pitZ), -y, c, reducedMotion ? 6 : 30, { speed: 10, life: 0.8, size: 0.6, gravity: -24, up: 1 });
    },

    confetti(x, y, z) {
      const cols = ['#ff6b6b', '#ffe066', '#69db7c', '#4dabf7', '#9775fa', '#ffffff'];
      for (let i = 0; i < (reducedMotion ? 10 : 60); i++) {
        particles.spawn(x + (Math.random() - 0.5) * 10, z + 6 + Math.random() * 3, -y + (Math.random() - 0.5) * 3,
          (Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 4, 1.6 + Math.random(), cols[i % cols.length], 0.35, -5, 0.97);
      }
    },

    end() {
      particles.draw(r, 1, false);
    },

    project(x, y, z, out) {
      return r.project(x, z, -y, out);
    },

    // Logical canvas point → game (x, y) on the plane at height z.
    groundPoint(px, py, z, out) {
      const p = r.groundPoint(px, py, z, out);
      if (!p) return null;
      out.y = -p.z;
      return out;
    },

    destroy() {
      freeCourse();
      r.destroy();
    },
  };
}
