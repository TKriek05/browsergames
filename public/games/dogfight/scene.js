// Luchtgevecht in 3D: a sunny archipelago with an animated sea, islands from
// the seed, clouds (some at flight level to hide in), the planes with a
// spinning propeller, wingtip contrails, tracers, rockets with smoke, damage
// smoke and fire, falling wrecks with a splash, and a banking chase camera.
// World mapping: game (x, y) → 3D (x, FLY_Y, y).
import { createRenderer3D } from '../../js/gl/renderer.js';
import { rgb, FLOATS_PER_VERTEX } from '../../js/gl/mesh.js';
import { create, compose } from '../../js/gl/mat4.js';
import { createParticles3D } from '../../js/gl/particles.js';
import { createRng } from '../../../shared/rng.js';
import { FLY_Y, WORLD, CENTER } from '../../../shared/physics/dogfight.js';
import { buildPlane, buildProp, buildPropDisc, buildRocket, buildIslands, buildFoam, buildCloud, PROP_X } from './models.js';
import { createSea } from './sea.js';

const PLANE_SCALE = 1.05;
const TRAIL_LEN = 46; // samples per wingtip
const TRAIL_EVERY = 1 / 30;
const MAX_TRACERS = 220;
const CLOUD_KINDS = 4;
const WRECK_GRAVITY = 26;
const CAM_BACK = 23;
const CAM_UP = 6.5;
const DARK = [0.25, 0.24, 0.23];

export function createDogScene(canvas, { reducedMotion }) {
  const r = createRenderer3D(canvas);
  if (!r) return null;
  r.setColors({
    sky: ['#3f8fd6', '#cfe7f5'],
    fog: ['#cfe7f5', 380, 1050],
    light: { dir: [-0.45, -1, -0.3], color: '#fff4dc', ambient: '#8aa6c4' },
    sun: { dir: [0.45, 0.55, 0.3], radius: 0.05, top: '#fffbe8', bottom: '#ffe9a8' },
    clouds: { count: 12, color: '#ffffff', shade: '#dce8f4', seed: 11, height: 0.2 },
    shadow: { span: 170, ahead: 0.35 },
  });

  const plane = r.mesh(buildPlane());
  const prop = r.mesh(buildProp());
  const disc = r.mesh(buildPropDisc());
  const rocket = r.mesh(buildRocket());
  const clouds = Array.from({ length: CLOUD_KINDS }, (_, i) => r.mesh(buildCloud(101 + i * 17)));
  const deep = r.mesh(buildDeep());
  let islandMesh = null;
  let foamMesh = null;
  let sea = null;
  let seaMesh = null;
  let cloudList = [];

  const fire = createParticles3D(700, { reducedMotion }); // muzzle flashes, fire, sparks
  const smoke = createParticles3D(1200, { reducedMotion }); // smoke, splashes, debris
  const TRACER_PTS = 4;
  const TRACER_GAP = 2.4; // world units between the points of a tracer's tail
  const tracerData = new Float32Array(MAX_TRACERS * TRACER_PTS * 8);
  let tracerCount = 0;
  const trails = Array.from({ length: 8 }, () => ({ pts: new Float32Array(TRAIL_LEN * 2 * 4), head: 0, n: 0, acc: 0 }));
  const trailData = new Float32Array(8 * (TRAIL_LEN - 1) * 2 * 12 * FLOATS_PER_VERTEX);
  let trailOut = 0; // floats written into trailData this frame
  // One white, upward-facing vertex of a contrail ribbon.
  function trailPut(x, y, z) {
    const d = trailData;
    let o = trailOut;
    d[o++] = x; d[o++] = y; d[o++] = z;
    d[o++] = 0; d[o++] = 1; d[o++] = 0;
    d[o++] = 1; d[o++] = 1; d[o++] = 1;
    d[o++] = 1; d[o++] = 0;
    trailOut = o;
  }
  function trailQuad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) {
    trailPut(ax, ay, az); trailPut(bx, by, bz); trailPut(cx, cy, cz);
    trailPut(ax, ay, az); trailPut(cx, cy, cz); trailPut(dx, dy, dz);
  }
  const trailMesh = r.mesh(new Float32Array(trailData.length));
  const wrecks = Array.from({ length: 8 }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, spin: 0, roll: 0, t: 0, color: DARK }));
  const m = create();
  const cam = { x: CENTER, y: 80, z: CENTER, tx: CENTER, ty: FLY_Y, tz: CENTER, ready: false, roll: 0, fov: 1.05, yaw: 0 };
  let time = 0;
  let shake = 0;

  // Model matrix from heading (cos, sin of the 2D heading), bank and pitch.
  function planeMatrix(out, x, y, z, hx, hz, bank, pitch, s) {
    // forward F, right Rt = (-hz, 0, hx); bank rotates up towards Rt; pitch raises F.
    const cb = Math.cos(bank), sb = Math.sin(bank);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const fx = hx * cp, fy = sp, fz = hz * cp;
    // up before bank: perpendicular to F in the vertical plane
    const ux0 = -hx * sp, uy0 = cp, uz0 = -hz * sp;
    const rx = -hz, rz = hx;
    const ux = ux0 * cb + rx * sb, uy = uy0 * cb, uz = uz0 * cb + rz * sb;
    // side = F × U
    const sx = fy * uz - fz * uy, sy = fz * ux - fx * uz, sz = fx * uy - fy * ux;
    out[0] = fx * s; out[1] = fy * s; out[2] = fz * s; out[3] = 0;
    out[4] = ux * s; out[5] = uy * s; out[6] = uz * s; out[7] = 0;
    out[8] = sx * s; out[9] = sy * s; out[10] = sz * s; out[11] = 0;
    out[12] = x; out[13] = y; out[14] = z; out[15] = 1;
    return out;
  }

  // Local point (lx, ly, lz) of the plane matrix in world space.
  const local = (mat, lx, ly, lz, out) => {
    out[0] = mat[12] + mat[0] * lx + mat[4] * ly + mat[8] * lz;
    out[1] = mat[13] + mat[1] * lx + mat[5] * ly + mat[9] * lz;
    out[2] = mat[14] + mat[2] * lx + mat[6] * ly + mat[10] * lz;
    return out;
  };
  const tip = [0, 0, 0];
  const pm = create();
  const spinM = create();

  function pushTrail(slot, mat, dt, strength) {
    const tr = trails[slot];
    tr.acc += dt;
    if (tr.acc < TRAIL_EVERY) return;
    tr.acc = 0;
    for (let side = 0; side < 2; side++) {
      local(mat, 0.6, 0.3, side ? 6 : -6, tip);
      const o = ((tr.head * 2) + side) * 4;
      tr.pts[o] = tip[0]; tr.pts[o + 1] = tip[1]; tr.pts[o + 2] = tip[2]; tr.pts[o + 3] = strength;
    }
    tr.head = (tr.head + 1) % TRAIL_LEN;
    tr.n = Math.min(TRAIL_LEN, tr.n + 1);
  }

  const scene = {
    r,
    fire,
    smoke,

    setIslands(islands) {
      if (islandMesh) { r.free(islandMesh); r.free(foamMesh); r.free(seaMesh); }
      islandMesh = r.mesh(buildIslands(islands));
      foamMesh = r.mesh(buildFoam(islands));
      sea = createSea(islands, { reducedMotion });
      seaMesh = r.mesh(sea.build(cam.x, cam.z, 0));
      // Clouds: high ones (shadows on the sea) and a few at flight level to hide in.
      const rng = createRng(islands.length * 7919 + (islands[0]?.seed ?? 1));
      cloudList = [];
      for (let i = 0; i < 26; i++) {
        const low = i < 6;
        cloudList.push({
          x: rng() * WORLD, z: rng() * WORLD,
          y: low ? FLY_Y - 2 + rng() * 6 : 78 + rng() * 50,
          kind: i % CLOUD_KINDS, s: low ? 0.9 + rng() * 0.5 : 1.2 + rng() * 1.3, yaw: rng() * 6.28, low,
        });
      }
    },

    shake(a) {
      if (!reducedMotion) shake = Math.max(shake, a);
    },

    update(dt) {
      time += dt;
      shake = Math.max(0, shake - dt * 10);
      fire.update(dt);
      smoke.update(dt);
      for (const w of wrecks) {
        if (!w.on) continue;
        w.t += dt;
        w.vy -= WRECK_GRAVITY * dt;
        w.x += w.vx * dt; w.y += w.vy * dt; w.z += w.vz * dt;
        w.yaw += w.spin * dt;
        w.roll += w.spin * 1.6 * dt;
        if (Math.random() < (reducedMotion ? 0.3 : 0.9)) {
          smoke.spawn(w.x, w.y, w.z, 0, 3, 0, 1.8, '#3b3836', 3.2, 0, 0.985);
          fire.spawn(w.x, w.y, w.z, 0, 1, 0, 0.35, '#ff8a2a', 2.2, 0, 0.95);
        }
        if (w.y < 0.5) {
          w.on = false;
          scene.splash(w.x, w.z, 1);
        }
      }
    },

    // follow: { x, y, hx, hy, bank, v } of the plane the camera chases.
    begin(follow, dt) {
      if (!islandMesh) return false;
      if (follow) {
        // The camera turns after the plane (a little lag shows the turn) but
        // always sits right behind it.
        const want = Math.atan2(follow.hy, follow.hx);
        if (!cam.ready) cam.yaw = want;
        let d = want - cam.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        cam.yaw += d * Math.min(1, dt * 6);
        const cx = Math.cos(cam.yaw);
        const cz = Math.sin(cam.yaw);
        cam.x = follow.x - cx * CAM_BACK;
        cam.z = follow.y - cz * CAM_BACK;
        cam.y = FLY_Y + CAM_UP;
        cam.tx = follow.x + cx * 30;
        cam.tz = follow.y + cz * 30;
        cam.ty = FLY_Y + 1;
        cam.roll += ((reducedMotion ? 0 : follow.bank * 0.35) - cam.roll) * Math.min(1, dt * 4);
        cam.fov += (1.0 + (follow.v - 34) * 0.0035 - cam.fov) * Math.min(1, dt * 3);
        cam.ready = true;
      } else {
        // Overview: a slow circle above the islands.
        const a = time * 0.05;
        cam.x = CENTER + Math.cos(a) * 520;
        cam.z = CENTER + Math.sin(a) * 520;
        cam.y = 230;
        cam.tx = CENTER; cam.ty = 0; cam.tz = CENTER;
        cam.roll = 0;
        cam.fov = 1.0;
        cam.ready = false;
      }
      const sx = shake ? (Math.random() - 0.5) * shake : 0;
      const sy = shake ? (Math.random() - 0.5) * shake : 0;
      r.camera(cam.x + sx, cam.y + sy, cam.z, cam.tx, cam.ty, cam.tz, cam.fov, 1, 1300, cam.roll);
      if (!r.begin()) return false;
      compose(m, 0, 0, 0);
      r.draw(deep, m);
      r.update(seaMesh, sea.build(cam.x, cam.z, time));
      r.draw(seaMesh, m);
      r.draw(islandMesh, m);
      for (const c of cloudList) {
        if (c.low) continue;
        compose(m, wrapNear(c.x + time * 2.5, cam.x), c.y, wrapNear(c.z + time * 1.2, cam.z), c.yaw, 0, 0, c.s);
        r.draw(clouds[c.kind], m);
      }
      return true;
    },

    // hx/hy: heading direction; bank (rad, + = right wing down); roll: extra spin of an evasive roll.
    // opts: { alpha, flash, v, dt, smokeLevel, alt } (reused by the caller, so not destructured with defaults).
    plane(slot, x, y, hx, hy, bank, pitch, color, opts) {
      const { alpha, flash, v, dt, smokeLevel, alt } = opts;
      const yy = FLY_Y + alt;
      planeMatrix(pm, x, yy, y, hx, hy, bank, pitch, PLANE_SCALE);
      r.draw(plane, pm, color, alpha, flash);
      // Propeller: spin around the model's x axis.
      const spin = time * 55 + slot;
      const c = Math.cos(spin), s = Math.sin(spin);
      for (let i = 0; i < 16; i++) spinM[i] = pm[i];
      for (let i = 0; i < 3; i++) {
        spinM[4 + i] = pm[4 + i] * c + pm[8 + i] * s;
        spinM[8 + i] = -pm[4 + i] * s + pm[8 + i] * c;
      }
      local(pm, PROP_X, 0.7, 0, tip);
      spinM[12] = tip[0]; spinM[13] = tip[1]; spinM[14] = tip[2];
      r.draw(prop, spinM);
      if (alpha >= 1) {
        // The blur disc sits at the propeller (its own mesh is offset by 0.7 up).
        spinM[12] = pm[12] + pm[0] * PROP_X; spinM[13] = pm[13] + pm[1] * PROP_X; spinM[14] = pm[14] + pm[2] * PROP_X;
        for (let i = 4; i < 11; i++) spinM[i] = pm[i];
        r.draw(disc, spinM, DARK, 0.22);
      }
      // Contrails: stronger when fast or turning hard.
      const strength = Math.min(1, Math.max(0, (v - 50) / 30) + Math.abs(bank) * 0.5);
      pushTrail(slot, pm, dt, 0.15 + strength * 0.6);
      // Damage: smoke (and fire when it is bad) from the engine.
      if (smokeLevel > 0 && dt > 0) {
        local(pm, 3.6, 0.8, 0, tip);
        const n = reducedMotion ? 0.3 : smokeLevel > 1 ? 1.6 : 0.8;
        if (Math.random() < n) smoke.spawn(tip[0], tip[1], tip[2], (Math.random() - 0.5) * 2, 2, (Math.random() - 0.5) * 2, 1.4, smokeLevel > 1 ? '#2d2a28' : '#77736d', 2.2, 0, 0.97);
        if (smokeLevel > 1 && Math.random() < 0.8) fire.spawn(tip[0], tip[1], tip[2], 0, 1, 0, 0.25, '#ff7a1a', 1.6, 0, 0.9);
      }
      return pm;
    },

    // Muzzle flash at both wing guns of the matrix from plane().
    // v: the plane's speed, so the flash stays at the guns.
    muzzle(mat, v) {
      const k = v / PLANE_SCALE;
      for (const z of [2.1, -2.1]) {
        local(mat, 3.3, 0.3, z, tip);
        fire.spawn(tip[0], tip[1], tip[2], mat[0] * k, mat[1] * k, mat[2] * k, 0.05, '#ffe680', 0.55, 0, 1);
      }
    },

    clearTrail(slot) {
      trails[slot].n = 0;
    },

    // Tracers: call tracer() per bullet between begin() and endFrame().
    tracer(x, y, dx, dy, color) {
      if (tracerCount >= MAX_TRACERS) return;
      for (let k = 0; k < TRACER_PTS; k++) {
        const o = (tracerCount * TRACER_PTS + k) * 8;
        tracerData[o] = x - dx * k * TRACER_GAP;
        tracerData[o + 1] = FLY_Y + 0.3;
        tracerData[o + 2] = y - dy * k * TRACER_GAP;
        tracerData[o + 3] = k === 0 ? 1 : color[0];
        tracerData[o + 4] = k === 0 ? 0.95 : color[1];
        tracerData[o + 5] = k === 0 ? 0.7 : color[2];
        tracerData[o + 6] = 1 - k * 0.22;
        tracerData[o + 7] = 1.9 - k * 0.3;
      }
      tracerCount++;
    },

    rocket(x, y, angle) {
      compose(m, x, FLY_Y, y, -angle);
      r.draw(rocket, m);
      if (Math.random() < (reducedMotion ? 0.4 : 1)) {
        smoke.spawn(x - Math.cos(angle) * 2, FLY_Y, y - Math.sin(angle) * 2, 0, 1, 0, 1.1, '#e6e2dc', 1.8, 0, 0.96);
        fire.spawn(x - Math.cos(angle) * 2, FLY_Y, y - Math.sin(angle) * 2, 0, 0, 0, 0.12, '#ffb347', 1.6, 0, 0.9);
      }
    },

    explosion(x, y, color, big = true) {
      const z = y;
      fire.burst(x, FLY_Y, z, '#ffd36b', big ? 40 : 18, { speed: big ? 26 : 16, life: 0.6, size: 3, gravity: 0, up: 1 });
      fire.burst(x, FLY_Y, z, '#ff6a1f', big ? 30 : 12, { speed: big ? 18 : 12, life: 0.9, size: 4, gravity: 0, up: 1 });
      smoke.burst(x, FLY_Y, z, '#4a4644', big ? 30 : 12, { speed: 9, life: 2.2, size: 5, gravity: 2, up: 1 });
      if (color) smoke.burst(x, FLY_Y, z, color, big ? 16 : 0, { speed: 22, life: 1.4, size: 1.4, gravity: -18, up: 0.8 });
      if (big) scene.shakeNear(x, y, 6);
    },

    shakeNear(x, y, a) {
      const d = Math.hypot(x - cam.tx, y - cam.tz);
      if (d < 140) scene.shake(a * (1 - d / 140));
    },

    sparks(x, y, color = '#ffd27a') {
      fire.burst(x, FLY_Y, y, color, 8, { speed: 20, life: 0.25, size: 1.2, gravity: 0, up: 1 });
      smoke.burst(x, FLY_Y, y, '#8c8782', 3, { speed: 5, life: 0.7, size: 2, gravity: 0, up: 1 });
    },

    splash(x, y, big = 0) {
      smoke.burst(x, 0.5, y, '#f2fbff', big ? 40 : 10, { speed: big ? 16 : 8, life: 1.1, size: 2.4, gravity: -22, up: 1.6 });
    },

    // A plane that went down: tumbles, smokes and falls into the sea.
    wreck(x, y, hx, hy, v, color) {
      const w = wrecks.find((q) => !q.on) ?? wrecks[0];
      Object.assign(w, { on: true, x, y: FLY_Y, z: y, vx: hx * v * 0.6, vy: 2, vz: hy * v * 0.6, yaw: Math.atan2(-hy, hx), spin: (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 2), roll: 0, t: 0, color });
    },

    // Particles, trails, tracers, flight-level clouds (see-through) and wrecks: after all planes.
    endFrame() {
      for (const w of wrecks) {
        if (!w.on) continue;
        compose(m, w.x, w.y, w.z, w.yaw, w.roll, -0.5 - w.t * 0.3, PLANE_SCALE);
        r.draw(plane, m, w.color);
      }
      // Contrails: tapering white ribbons (a vertical and a flat strip per segment).
      trailOut = 0;
      for (const tr of trails) {
        for (let i = 0; i < tr.n - 1; i++) {
          const ia = (tr.head - 1 - i + TRAIL_LEN) % TRAIL_LEN;
          const ib = (ia - 1 + TRAIL_LEN) % TRAIL_LEN;
          for (let side = 0; side < 2; side++) {
            const a = (ia * 2 + side) * 4;
            const b = (ib * 2 + side) * 4;
            const ax = tr.pts[a], ay = tr.pts[a + 1], az = tr.pts[a + 2];
            const bx = tr.pts[b], by = tr.pts[b + 1], bz = tr.pts[b + 2];
            const ex = ax - cam.x, ey = ay - cam.y, ez = az - cam.z;
            // Thin out close to the camera (your own trail streams past it).
            const near = Math.min(1, Math.max(0, (Math.sqrt(ex * ex + ey * ey + ez * ez) - 8) / 26));
            const wa = 0.32 * tr.pts[a + 3] * (1 - i / TRAIL_LEN) * near;
            const wb = 0.32 * tr.pts[b + 3] * (1 - (i + 1) / TRAIL_LEN) * near;
            if (wa < 0.01) continue;
            let px = bz - az, pz = -(bx - ax);
            const pl = Math.sqrt(px * px + pz * pz) || 1;
            px /= pl; pz /= pl;
            trailQuad(ax, ay - wa, az, bx, by - wb, bz, bx, by + wb, bz, ax, ay + wa, az);
            trailQuad(ax - px * wa, ay, az - pz * wa, ax + px * wa, ay, az + pz * wa, bx + px * wb, by, bz + pz * wb, bx - px * wb, by, bz - pz * wb);
          }
        }
      }
      trailData.fill(0, trailOut);
      r.update(trailMesh, trailData);
      compose(m, 0, 0, 0);
      r.draw(trailMesh, m, undefined, 0.55);
      smoke.draw(r, 1, false);
      fire.draw(r, 1, true);
      r.points(tracerData, tracerCount * TRACER_PTS, 1, true);
      tracerCount = 0;
      for (const c of cloudList) {
        if (!c.low) continue;
        const x = wrapNear(c.x + time * 2.5, cam.x);
        const z = wrapNear(c.z + time * 1.2, cam.z);
        // Fade the clouds you fly through, so the view never turns into a white wall.
        const d = Math.hypot(x - cam.x, z - cam.z);
        const a = 0.72 * Math.min(1, Math.max(0, (d - 30 * c.s) / 70));
        if (a < 0.04) continue;
        compose(m, x, c.y, z, c.yaw, 0, 0, c.s);
        r.draw(clouds[c.kind], m, undefined, a);
      }
    },

    project(x, y, h, out) {
      return r.project(x, FLY_Y + h, y, out);
    },

    destroy() {
      r.destroy();
    },
  };
  return scene;
}

// Clouds drift with the wind and wrap around the world, kept near the camera.
function wrapNear(v, c) {
  let d = (((v - c) % WORLD) + WORLD * 1.5) % WORLD - WORLD / 2;
  return c + d;
}

// A huge dark-blue plane below the wave grid, out to the fog.
function buildDeep() {
  const s = 4000;
  const c = rgb('#124a70');
  const n = [0, 1, 0];
  const v = [];
  const P = [[-s, -0.6, -s], [-s, -0.6, s], [s, -0.6, s], [-s, -0.6, -s], [s, -0.6, s], [s, -0.6, -s]];
  for (const p of P) v.push(p[0] + CENTER, p[1], p[2] + CENTER, ...n, ...c, 0, 0);
  return new Float32Array(v);
}
