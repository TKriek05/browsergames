// Rammelrand in 3D: the set, the fighters, a camera that keeps everyone in
// view, and the effects. Game (x, y) → 3D (x, y + LIFT, 0). LIFT keeps the
// particle system's floor (y = 0) far below the shelf.
import { createRenderer3D } from '../../js/gl/renderer.js';
import { create, compose, multiply } from '../../js/gl/mat4.js';
import { createParticles3D } from '../../js/gl/particles.js';
import { ACT, FIGHTERS } from '../../../shared/games/brawl-fighters.js';
import { BLAST, HAZ, platX, platY, lampAt, stampAt, gushAt } from '../../../shared/maps/brawl-stages.js';
import { THEMES, buildSet, platMesh, lampMesh, stampMesh, gushMesh } from './sets.js';
import { fighterBody, fighterStriker, glove, shoe, bubble, crescent, arrow, teamRing, itemMesh } from './models.js';
import { createPose, pose } from './poses.js';

const LIFT = 40;
const TAU = Math.PI * 2;
const FOV = 0.6;
const TURN = 0.5; // fighters turn this much towards the camera
const VIEW = { MIN_W: 21, PAD_X: 5, PAD_Y: 4.2, BOTTOM: 3.4 }; // units around the fighters
const SPARK = ['#fff6d0', '#ffd45c', '#ff8a3c'];
const SIDES = [-1, 1];

export function createBrawlScene(canvas, { reducedMotion: calm }) {
  const r = createRenderer3D(canvas);
  if (!r) return null;
  const fire = createParticles3D(calm ? 200 : 900, { reducedMotion: calm });
  const smoke = createParticles3D(calm ? 150 : 700, { reducedMotion: calm });
  const M = create();
  const B = create();
  const P = create();
  const bodies = FIGHTERS.map((f) => r.mesh(fighterBody(f.id)));
  const strikers = FIGHTERS.map((f) => r.mesh(fighterStriker(f.id)));
  const hand = r.mesh(glove());
  const foot = r.mesh(shoe());
  const ball = r.mesh(bubble());
  const slash = r.mesh(crescent());
  const mark = r.mesh(arrow());
  const band = r.mesh(teamRing());
  const items = [null, r.mesh(itemMesh(1)), r.mesh(itemMesh(2)), r.mesh(itemMesh(3))];
  const anims = Array.from({ length: 8 }, () => ({
    x: 0, y: 0, yaw: null, phase: 0, run: 0, spin: 0, vy: 0, vx: 0, flash: 0, stop: 0, air: false, seen: 0, pose: createPose(),
  }));
  const po = { act: 0, t: 0, move: null, run: 0, phase: 0, air: false, vy: 0, spin: 0, time: 0, calm };
  const hz = {};
  const cam = { x: 0, y: 3, d: 46, ready: false };
  const box = { x0: 0, x1: 0, y0: 0, y1: 0, n: 0 };
  let S = null;
  let theme = THEMES.zolder;
  let world = null;
  let plats = [];
  let hazard = null;
  let time = 0;
  let dt = 0;
  let last = performance.now();
  let shake = 0;
  let lastWarn = false;
  let lastHot = false;

  const put = (mesh, tint, alpha, flash) => r.draw(mesh, M, tint, alpha, flash);

  function limb(mesh, x, y, z, roll, s, tint, alpha, flash) {
    compose(P, x, y, z, 0, 0, roll, s);
    multiply(M, B, P);
    put(mesh, tint, alpha, flash);
  }

  const scene = {
    setStage(stage) {
      if (S === stage) return;
      if (world) r.free(world);
      for (const p of plats) r.free(p);
      if (hazard) r.free(hazard);
      S = stage;
      theme = THEMES[S.id];
      r.setColors({ sky: theme.sky, fog: theme.fog, light: theme.light, sun: theme.sun ?? null, clouds: theme.clouds ?? null, shadow: { span: 22, ahead: 0 } });
      world = r.mesh(buildSet(S));
      plats = S.plats.map((_, i) => r.mesh(platMesh(S, i)));
      const H = S.hazard;
      hazard = r.mesh(H.type === HAZ.LAMP ? lampMesh(H.L) : H.type === HAZ.STAMP ? stampMesh(H) : gushMesh(H));
      fire.clear();
      smoke.clear();
      cam.ready = false;
    },

    update(step) {
      fire.update(step);
      smoke.update(step);
      shake = Math.max(0, shake - step * 3.2);
      if (!S || calm) return;
      // The air of the place: dust in the light, or rain.
      if (S.id === 'dakgoot') {
        for (let i = 0; i < 5; i++) smoke.spawn(cam.x + (Math.random() - 0.5) * 44, LIFT + 19, -3 + Math.random() * 7, -4, -34, 0, 0.85, '#cfe6f5', 0.09, 0, 1);
      } else if (Math.random() < 0.25) {
        smoke.spawn(cam.x + (Math.random() - 0.5) * 30, LIFT + Math.random() * 11, -2 + Math.random() * 5, 0.3, -0.15, 0, 4, theme.dust, 0.07, 0, 1);
      }
    },

    // Start a frame. follow(x, y) for everyone who must be in view comes first.
    clearView() {
      box.n = 0;
    },
    follow(x, y) {
      const cx = Math.max(BLAST.L + 2, Math.min(BLAST.R - 2, x));
      const cy = Math.max(-7, Math.min(BLAST.T - 3, y));
      if (!box.n++) {
        box.x0 = box.x1 = cx;
        box.y0 = box.y1 = cy;
        return;
      }
      box.x0 = Math.min(box.x0, cx);
      box.x1 = Math.max(box.x1, cx);
      box.y0 = Math.min(box.y0, cy);
      box.y1 = Math.max(box.y1, cy);
    },

    begin(aspect) {
      const now = performance.now();
      dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      time += dt;
      if (!box.n) {
        box.x0 = -9;
        box.x1 = 9;
        box.y0 = 0;
        box.y1 = 5;
      }
      const w = Math.max(VIEW.MIN_W, box.x1 - box.x0 + VIEW.PAD_X * 2);
      const h = box.y1 - box.y0 + VIEW.PAD_Y + VIEW.BOTTOM;
      const d = Math.max(w / aspect, h) / 2 / Math.tan(FOV / 2);
      const x = ((box.x0 + box.x1) / 2) * 0.85;
      const y = (box.y0 - VIEW.BOTTOM + box.y1 + VIEW.PAD_Y) / 2;
      if (!cam.ready) {
        cam.x = x;
        cam.y = y;
        cam.d = d;
        cam.ready = true;
      } else {
        // Zoom out fast, come closer calmly.
        const k = 1 - Math.exp(-dt * 4.5);
        cam.x += (x - cam.x) * k;
        cam.y += (y - cam.y) * k;
        cam.d += (d - cam.d) * (1 - Math.exp(-dt * (d > cam.d ? 6 : 1.8)));
      }
      const sx = calm ? 0 : (Math.random() - 0.5) * shake;
      const sy = calm ? 0 : (Math.random() - 0.5) * shake;
      r.camera(cam.x * 0.9 + sx, cam.y + LIFT + cam.d * 0.11 + sy, cam.d, cam.x + sx, cam.y + LIFT + sy, 0, FOV, 1, 260);
      if (!r.begin()) return false;
      compose(M, 0, LIFT, 0);
      put(world);
      return true;
    },

    // Platforms, hazard and power-up at (fractional) stage tick k. Returns sounds to play.
    stage(k, item) {
      let sound = null;
      for (let i = 0; i < plats.length; i++) {
        const p = S.plats[i];
        compose(M, platX(p, k), platY(p, k) + LIFT, 0);
        put(plats[i]);
      }
      const H = S.hazard;
      if (H.type === HAZ.LAMP) {
        lampAt(H, k, hz);
        compose(M, H.x, H.y + LIFT, 0, 0, 0, hz.a * TAU);
        put(hazard);
      } else if (H.type === HAZ.STAMP) {
        let hot = false;
        let warn = false;
        for (let i = 0; i < H.xs.length; i++) {
          stampAt(H, i, k, hz);
          const j = hz.warn && !calm ? Math.sin(time * 70) * 0.06 : 0;
          compose(M, H.xs[i] + j, hz.y + LIFT, 0);
          put(hazard, undefined, 1, hz.warn ? 0.18 : 0);
          warn ||= hz.warn;
          if (hz.hot) {
            hot = true;
            if (!lastHot && hz.y < 1) {
              sound = 'thud';
              scene.shake(0.35);
              for (const s of SIDES) for (let n = 0; n < (calm ? 3 : 12); n++) smoke.spawn(H.xs[i] + s * H.hw, LIFT + 0.15, -1 + Math.random() * 2, s * (3 + Math.random() * 7), Math.random() * 2.5, 0, 0.6, theme.dust, 0.5, 0, 0.9);
            }
          }
        }
        if (warn && !lastWarn) sound = 'scrape';
        lastWarn = warn;
        lastHot = hot;
      } else {
        gushAt(H, k, hz);
        if (hz.on) {
          compose(M, hz.x, LIFT - 0.05, 0, hz.dir > 0 ? 0 : Math.PI);
          if (Math.abs(hz.x) < 13) put(hazard, undefined, 0.88);
          if (!calm) for (let i = 0; i < 3; i++) smoke.spawn(hz.x + hz.dir * 1.8, LIFT + 0.9, (Math.random() - 0.5) * 4, hz.dir * (6 + Math.random() * 6), 2 + Math.random() * 5, 0, 0.5, '#eefaff', 0.28, -20, 0.97);
        } else if (hz.warn && !calm) smoke.spawn(hz.x * 0.75, LIFT + 0.3, (Math.random() - 0.5) * 3, hz.dir * 4, 1 + Math.random() * 3, 0, 0.5, '#cfeaf5', 0.24, -14, 0.97);
        if (hz.warn && !lastWarn) sound = 'plop';
        if (hz.on && !lastHot) sound = 'splash';
        lastWarn = hz.warn;
        lastHot = hz.on;
      }
      if (item) {
        const p = S.pads[item.pad];
        compose(M, p.x, p.y + LIFT + 0.95 + (calm ? 0 : Math.sin(time * 3) * 0.12), 0, calm ? 0.5 : time * 1.6);
        put(items[item.kind]);
        if (!calm && Math.random() < 0.2) fire.spawn(p.x + (Math.random() - 0.5), p.y + LIFT + 0.4, 0.3, 0, 1.2, 0, 0.7, '#ffe9a8', 0.16, 0, 1);
      }
      return sound;
    },

    // o: { slot, x, y, face, act, t, fighter, color, teamColor (or null), air, safe, strong, armour, shield (0..1), mine, idle }
    fighter(o) {
      const F = FIGHTERS[o.fighter];
      const a = anims[o.slot];
      const step = dt || 1 / 60;
      const jump = Math.abs(o.x - a.x) > 5 || Math.abs(o.y - a.y) > 5 || time - a.seen > 0.3;
      a.seen = time;
      if (jump) {
        a.vx = a.vy = 0;
        a.stop = 0;
      } else {
        const k = Math.min(1, step * 14);
        a.vx += ((o.x - a.x) / step - a.vx) * k;
        a.vy += ((o.y - a.y) / step - a.vy) * k;
      }
      a.x = o.x;
      a.y = o.y;
      const speed = Math.abs(a.vx);
      a.run += ((o.air || speed < 0.8 ? 0 : Math.min(1, speed / F.run)) - a.run) * Math.min(1, step * 12);
      a.phase += speed * step * 1.5;
      a.spin = o.act === ACT.HURT ? a.spin + step * Math.min(16, 3 + speed * 0.6) * (a.vx > 0 ? -1 : 1) : 0;
      a.flash = Math.max(0, a.flash - step * 5);
      a.stop = Math.max(0, a.stop - step);
      const m = F.moves[o.act] ?? null;
      po.act = o.act;
      po.t = o.t;
      po.move = m;
      po.run = a.run;
      po.phase = a.phase;
      po.air = o.air;
      po.vy = a.vy;
      po.spin = a.spin;
      po.time = time + o.slot * 0.7;
      const p = pose(a.pose, po);
      const want = o.face > 0 ? -TURN : Math.PI + TURN;
      if (a.yaw === null || jump) a.yaw = want;
      a.yaw += (want - a.yaw) * Math.min(1, step * 16);

      // Body: leaning and tumbling turn around the middle.
      const mid = F.h * 0.45;
      const jx = a.stop > 0 && !calm ? Math.sin(time * 90) * 0.12 : 0; // the shudder of a hit
      const alpha = o.act === ACT.AIRDODGE ? 0.55 : o.safe ? (calm ? 0.6 : 0.55 + 0.25 * Math.sin(time * 16)) : 1;
      const flash = Math.max(a.flash, o.act >= ACT.CHARGE_S && o.act <= ACT.CHARGE_D ? (calm ? 0.15 : 0.12 + 0.12 * Math.sin(time * 26)) + o.t / 120 : 0);
      compose(P, 0, -mid, 0);
      const yaw = a.yaw + p.turn;
      compose(B, o.x + jx, o.y + LIFT + (mid + p.up) * p.squash, 0, yaw, p.tilt, p.lean);
      multiply(M, B, P);
      // Squash: along the body's own up axis, a bit wider in return.
      for (let i = 0; i < 3; i++) {
        M[i + 4] *= p.squash;
        M[i] *= 2 - p.squash;
      }
      put(bodies[o.fighter], o.color, alpha, flash);

      // Shoes stay under the body; gloves and what it hits with hang off it.
      const sw = Math.sin(a.phase) * p.legs;
      const rolled = o.act === ACT.HURT || o.act === ACT.ROLL || Math.abs(p.lean) > 0.8;
      for (const s of SIDES) {
        const f = o.air ? (s > 0 ? 0.28 : -0.2) * p.legs * 2 : sw * 0.45 * s;
        const up = o.air ? (s > 0 ? 0.24 : 0) : Math.max(0, Math.cos(a.phase) * s) * 0.24 * a.run;
        if (rolled) limb(foot, f, -mid + 0.02, s * 0.27, 0, 1, o.color, alpha, flash);
        else {
          const c = Math.cos(yaw);
          const n = Math.sin(yaw);
          compose(M, o.x + jx + c * f + n * s * 0.27, o.y + LIFT + up, -n * f + c * s * 0.27, yaw);
          put(foot, o.color, alpha, flash);
        }
      }
      const reach = 0.75 + F.reach * 0.3;
      const hx = 0.12 + Math.cos(p.arm) * p.len * reach;
      const hy = Math.sin(p.arm) * p.len * reach;
      const zh = p.trail > 0 ? 0.3 : F.w + 0.12;
      limb(hand, hx, hy, zh, 0, 1.1, o.color, alpha, flash);
      limb(hand, -0.05 + Math.cos(p.off) * p.offLen * 0.8, Math.sin(p.off) * p.offLen * 0.8, -F.w - 0.12, 0, 1.1, o.color, alpha, flash);
      const swing = m || (o.act >= ACT.CHARGE_S && o.act <= ACT.CHARGE_D);
      limb(strikers[o.fighter], hx, hy, zh, swing ? p.arm - 0.1 : 1.05 + p.arm * 0.4, (swing ? 1.12 : 0.85) * (0.6 + F.reach * 0.4), o.color, alpha, flash);

      // The trail of the blow around its hit circle.
      if (m && p.trail > 0.05) {
        for (let n = m.both ? 2 : 1; n > 0; n--) {
          const dir = n === 2 ? -o.face : o.face;
          const up = o.act === ACT.L_UP || o.act === ACT.H_UP || o.act === ACT.A_UP;
          const roll = up ? Math.PI / 2 : o.act === ACT.A_DOWN ? -Math.PI / 2 : o.act === ACT.L_DOWN || o.act === ACT.H_DOWN ? -0.35 : 0.1;
          const size = m.r * 1.35 * (0.8 + 0.3 * (1 - p.trail));
          compose(M, o.x + dir * m.x * 0.62, o.y + LIFT + m.y * (up ? 0.8 : 1), 0.75, dir > 0 ? 0 : Math.PI, 0, roll, size);
          put(slash, o.color, 0.75 * p.trail);
        }
      }
      if (o.act === ACT.SHIELD || o.act === ACT.BLOCK) {
        compose(M, o.x, o.y + LIFT + F.h * 0.48, 0, 0, 0, 0, F.h * (0.42 + 0.32 * o.shield));
        put(ball, o.color, o.act === ACT.BLOCK ? 0.6 : 0.34);
      }
      if (o.act === ACT.DIZZY) {
        for (let i = 0; i < 3; i++) {
          const q = (calm ? 0 : time * 5) + (i / 3) * TAU;
          compose(M, o.x + Math.cos(q) * 0.7, o.y + LIFT + F.h + 0.35, Math.sin(q) * 0.7, 0, 0, 0, 0.55);
          put(hand, o.color);
        }
      }
      if (o.mine) {
        compose(M, o.x, o.y + LIFT + F.h + 1.35 + (calm ? 0 : Math.sin(time * 4) * 0.08), 0);
        put(mark, o.teamColor ?? o.color, 1);
      }
      if (o.teamColor) {
        compose(M, o.x, o.y + LIFT + 0.04, 0);
        put(band, o.teamColor);
      }
      if (calm) return;
      if (o.strong && Math.random() < 0.35) fire.spawn(o.x + (Math.random() - 0.5) * 1.2, o.y + LIFT + Math.random() * F.h, 0.6, 0, 2.5, 0, 0.45, '#ff7a4d', 0.22, 0, 0.96);
      if (o.armour && Math.random() < 0.3) smoke.spawn(o.x + (Math.random() - 0.5) * 1.4, o.y + LIFT + Math.random() * F.h, 0.6, 0, 0.6, 0, 0.6, '#d9f4ff', 0.26, 0, 0.96);
      if (o.act === ACT.HURT && speed + Math.abs(a.vy) > 13) smoke.spawn(o.x, o.y + LIFT + 1, 0, 0, 0.4, 0, 0.55, '#f3ead8', 0.75, 0, 0.94);
      if (o.act === ACT.A_UP && Math.random() < 0.7) smoke.spawn(o.x, o.y + LIFT + 0.3, 0, (Math.random() - 0.5) * 2, -3, 0, 0.35, '#ffffff', 0.4, 0, 0.92);
    },

    // --- Effects
    shake(v) {
      if (!calm) shake = Math.min(1.6, Math.max(shake, v));
    },
    hit(slot, x, y, power, color) {
      const a = anims[slot];
      a.flash = 0.9;
      a.stop = Math.min(0.22, 0.05 + power * 0.008);
      const n = calm ? 5 : Math.round(8 + power * 1.8);
      for (let i = 0; i < n; i++) {
        const q = Math.random() * TAU;
        const v = (5 + Math.random() * 12) * (0.6 + power / 18);
        fire.spawn(x, y + LIFT + 1.1, 0.8, Math.cos(q) * v, Math.sin(q) * v, Math.random() * 3, 0.22 + Math.random() * 0.25, SPARK[i % 3], 0.2 + power * 0.018, -12, 0.9);
      }
      fire.spawn(x, y + LIFT + 1.1, 0.9, 0, 0, 0, 0.13, '#fff8e0', 1.4 + power * 0.16, 0, 1);
      for (let i = 0; i < (calm ? 2 : 6); i++) smoke.spawn(x, y + LIFT + 1, 0.4, (Math.random() - 0.5) * 12, Math.random() * 9, (Math.random() - 0.5) * 4, 0.9, color, 0.2, -26, 0.97);
      scene.shake(power * 0.045);
    },
    blocked(slot, x, y) {
      anims[slot].stop = 0.06;
      for (let i = 0; i < (calm ? 3 : 10); i++) fire.spawn(x, y + LIFT + 1, 1, (Math.random() - 0.5) * 14, (Math.random() - 0.3) * 10, 0, 0.25, '#e8fbff', 0.22, 0, 0.88);
    },
    dust(x, y, n = 6) {
      for (let i = 0; i < (calm ? 2 : n); i++) {
        const s = i % 2 ? 1 : -1;
        smoke.spawn(x + s * 0.3, y + LIFT + 0.12, 0.5, s * (1.5 + Math.random() * 3), Math.random() * 1.4, 0, 0.4, S?.id === 'dakgoot' ? '#e3f4fb' : theme.dust, 0.36, 0, 0.88);
      }
    },
    // Over the edge: a jet of confetti back into the picture.
    ko(x, y, color) {
      const ex = Math.max(BLAST.L + 1, Math.min(BLAST.R - 1, x));
      const ey = Math.max(-9, Math.min(BLAST.T - 1, y));
      const d = Math.hypot(ex, ey - 3) || 1;
      const ux = -ex / d;
      const uy = (3 - ey) / d;
      for (let i = 0; i < (calm ? 24 : 130); i++) {
        const v = 8 + Math.random() * 42;
        const s = (Math.random() - 0.5) * 9;
        const list = i % 3 ? fire : smoke;
        list.spawn(ex, ey + LIFT, 0, ux * v - uy * s, uy * v + ux * s, (Math.random() - 0.5) * 7, 0.5 + Math.random() * 0.7, i % 3 === 1 ? '#fff6d8' : color, 0.5 + Math.random() * 0.5, -6, 0.93);
      }
      scene.shake(1.3);
    },
    pick(x, y, kind) {
      const c = ['', '#d8a24a', '#ff6a5c', '#bfe6f5'][kind];
      fire.burst(x, y + LIFT + 1, 0.4, c, 26, { speed: 8, life: 0.6, size: 0.28, gravity: -4, up: 1 });
    },
    // Dead reckoning help for effects: where a fighter was drawn last.
    where(slot) {
      return anims[slot];
    },

    end() {
      smoke.draw(r, 1, false);
      fire.draw(r, 1, true);
    },
    project: (x, y, out) => r.project(x, y + LIFT, 0, out),
    ink: () => theme.ink,
    destroy: () => r.destroy(),
  };
  return scene;
}
