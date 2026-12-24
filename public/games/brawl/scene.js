// Rammelrand in 3D: the set, the fighters, a camera that keeps everyone in
// view, and the effects. Game (x, y) → 3D (x, y + LIFT, 0). LIFT keeps the
// particle system's floor (y = 0) far below the shelf.
import { createRenderer3D } from '../../js/gl/renderer.js';
import { create, compose, multiply } from '../../js/gl/mat4.js';
import { createParticles3D } from '../../js/gl/particles.js';
import { ACT, FIGHTERS } from '../../../shared/games/brawl-fighters.js';
import { BLAST, HAZ, platX, platY, lampAt, stampAt, gushAt, windAt, trainAt } from '../../../shared/maps/brawl-stages.js';
import { BUFF, ITEM, ITEMS, hitCentre } from '../../../shared/games/brawl.js';
import { THEMES, buildSet, platMesh, lampMesh, stampMesh, gushMesh, trainMesh, curtainMesh } from './sets.js';
import { fighterBody, fighterStriker, glove, shoe, bubble, crescent, arrow, teamRing, itemMesh, bigHammer } from './models.js';
import { createPose, pose } from './poses.js';
import { createFx } from './scene-fx.js';
import { createShotDraw } from './scene-shots.js';
import { CLIENT_ROSTER } from './roster/index.js';

const LIFT = 40;
const TAU = Math.PI * 2;
const FOV = 0.6;
const TURN = 0.5; // fighters turn this much towards the camera
const VIEW = { MIN_W: 21, PAD_X: 5, PAD_Y: 4.2, BOTTOM: 3.4 }; // units around the fighters
const ITEM_HEX = ['', '#d8a24a', '#c4351f', '#bfe6f5', '#3a3438', '#ffd45c'];
// Which way the trail of a blow curls: up, down or along.
const UP_ACTS = new Set([ACT.UTILT, ACT.USMASH, ACT.UAIR, ACT.USPEC, ACT.UTHROW]);
const DOWN_ACTS = new Set([ACT.DAIR, ACT.DSPEC, ACT.DTHROW, ACT.POUND]);
const KILLCAM_S = 1.4;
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
  const ownPose = FIGHTERS.map((f) => CLIENT_ROSTER[f.id].pose ?? null); // a fighter's own touch on its poses
  const hand = r.mesh(glove());
  const foot = r.mesh(shoe());
  const ball = r.mesh(bubble());
  const slash = r.mesh(crescent());
  const mark = r.mesh(arrow());
  const band = r.mesh(teamRing());
  const items = [null, 1, 2, 3, 4, 5].map((k) => (k ? r.mesh(itemMesh(k)) : null));
  const hammer = r.mesh(bigHammer());
  const anims = Array.from({ length: 8 }, () => ({
    x: 0, y: 0, yaw: null, phase: 0, run: 0, spin: 0, vy: 0, vx: 0, flash: 0, stop: 0, air: false, seen: 0, pose: createPose(),
    held: 0, kick: 0, kbT: 0,
  }));
  const po = { act: 0, t: 0, move: null, run: 0, phase: 0, air: false, vy: 0, vx: 0, spin: 0, time: 0, calm, ch: 0, ll: 6 };
  const hc = { x: 0, y: 0 };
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
  let lastWarn = false;
  let curtain = null;
  let sway = 0; // the curtain in the wind
  const kill = { t: 0, x: 0, y: 0 }; // the deciding blow: the camera goes there for a moment
  const fx = createFx(fire, smoke, LIFT, calm, () => (S?.id === 'dakgoot' ? '#e3f4fb' : theme.dust));
  const shotDraw = createShotDraw(r, M, LIFT, calm);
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
      if (curtain) r.free(curtain);
      curtain = null;
      S = stage;
      theme = THEMES[S.id];
      r.setColors({ sky: theme.sky, fog: theme.fog, light: theme.light, sun: theme.sun ?? null, clouds: theme.clouds ?? null, shadow: { span: 22, ahead: 0 } });
      world = r.mesh(buildSet(S));
      plats = S.plats.map((_, i) => r.mesh(platMesh(S, i)));
      const H = S.hazard;
      hazard = H.type === HAZ.WIND ? null : r.mesh(
        H.type === HAZ.LAMP ? lampMesh(H.L) : H.type === HAZ.STAMP ? stampMesh(H) : H.type === HAZ.TRAIN ? trainMesh(H) : gushMesh(H),
      );
      if (H.type === HAZ.WIND) curtain = r.mesh(curtainMesh());
      kill.t = 0;
      fire.clear();
      smoke.clear();
      cam.ready = false;
    },

    update(step) {
      // The deciding blow: the particles slow down with it.
      const slow = kill.t > 0 && !calm ? 0.35 : 1;
      kill.t = Math.max(0, kill.t - step);
      fire.update(step * slow);
      smoke.update(step * slow);
      fx.update(step);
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
      if (kill.t > 0 && !calm) {
        // Kill-cam: close in on where it happened.
        const u = Math.min(1, (KILLCAM_S - kill.t) * 3) * Math.min(1, kill.t * 2);
        const kx = Math.max(BLAST.L + 8, Math.min(BLAST.R - 8, kill.x));
        const ky = Math.max(-4, Math.min(BLAST.T - 6, kill.y));
        cam.x += (kx - cam.x) * u * 0.2;
        cam.y += (ky - cam.y) * u * 0.2;
        cam.d += (Math.max(16, d * 0.55) - cam.d) * u * 0.2;
      } else if (!cam.ready) {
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
      const sx = calm ? 0 : (Math.random() - 0.5) * fx.shake;
      const sy = calm ? 0 : (Math.random() - 0.5) * fx.shake;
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
      } else if (H.type === HAZ.WIND) {
        windAt(H, k, hz);
        sway += ((hz.on ? hz.dir * 0.16 : hz.warn ? hz.dir * 0.04 : 0) - sway) * Math.min(1, dt * 3);
        const flap = calm ? 0 : Math.sin(time * 9) * 0.05 * Math.abs(sway) * 2;
        compose(M, -19.6, 21 + LIFT, -4.4, 0, 0, -sway - flap);
        put(curtain);
        if (hz.on && !calm) fx.wind(cam.x, hz.dir);
        if (hz.warn && !lastWarn) sound = 'scrape';
        if (hz.on && !lastHot) sound = 'splash';
        lastWarn = hz.warn;
        lastHot = hz.on;
      } else if (H.type === HAZ.TRAIN) {
        trainAt(H, k, hz);
        const x = hz.on ? hz.x - hz.dir * H.hw : -hz.dir * (H.from + 3);
        if (hz.on || hz.warn) {
          const j = hz.warn && !calm ? Math.sin(time * 50) * 0.03 : 0;
          compose(M, x + j, LIFT + 0.02, 0, hz.dir > 0 ? 0 : Math.PI);
          put(hazard, undefined, 1, hz.warn ? 0.15 : 0);
          if (hz.on && !calm && Math.random() < 0.5) smoke.spawn(x + hz.dir * H.hw * 0.6, LIFT + H.h + 0.5, 0, -hz.dir * 2, 2, 0, 0.7, '#f1ece4', 0.3, 0, 0.95);
        }
        if (hz.warn && !lastWarn) sound = 'scrape';
        if (hz.on && !lastHot) sound = 'thud';
        lastWarn = hz.warn;
        lastHot = hz.on;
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
        const bomb = item.kind === ITEM.BOMB;
        const y = p.y + LIFT + (bomb ? 0.5 : 0.95 + (calm ? 0 : Math.sin(time * 3) * 0.12));
        const j = item.lit && !calm ? Math.sin(time * 60) * 0.05 : 0;
        compose(M, p.x + j, y, 0, bomb || calm ? 0.5 : time * 1.6);
        put(items[item.kind], undefined, 1, item.lit ? (calm ? 0.35 : 0.25 + 0.25 * Math.sin(time * 20)) : 0); // calm: lit, but no blinking
        if (bomb) fx.fuse(p.x + 0.15, y - LIFT + 0.85);
        else if (!calm && Math.random() < 0.2) fire.spawn(p.x + (Math.random() - 0.5), p.y + LIFT + 0.4, 0.3, 0, 1.2, 0, 0.7, '#ffe9a8', 0.16, 0, 1);
      }
      return sound;
    },

    // o: { slot, x, y, face, act, t, fighter, color, teamColor (or null), air, safe, buff, shield (0..1), mine, ch (0..1), ll, vx }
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
      // Hit-stop: the pose stays where it was for a moment (the place does not).
      if (a.stop <= 0) a.held = o.t;
      a.stop = Math.max(0, a.stop - step);
      a.kbT = Math.max(0, a.kbT - step);
      const m = F.moves[o.act] ?? null;
      po.act = o.act;
      po.t = a.stop > 0 && !calm ? Math.min(a.held, o.t) : o.t;
      po.ch = o.ch;
      po.ll = o.ll;
      po.vx = o.vx;
      po.move = m;
      po.run = a.run;
      po.phase = a.phase;
      po.air = o.air;
      po.vy = a.vy;
      po.spin = a.spin;
      po.time = time + o.slot * 0.7;
      const p = pose(a.pose, po);
      ownPose[o.fighter]?.(p, po);
      const want = o.face > 0 ? -TURN : Math.PI + TURN;
      if (a.yaw === null || jump) a.yaw = want;
      a.yaw += (want - a.yaw) * Math.min(1, step * 16);

      // Body: leaning and tumbling turn around the middle.
      const mid = F.h * 0.45;
      const jx = a.stop > 0 && !calm ? Math.sin(time * 90) * 0.12 : 0; // the shudder of a hit
      const alpha = o.act === ACT.AIRDODGE ? 0.55 : o.safe ? (calm ? 0.6 : 0.55 + 0.25 * Math.sin(time * 16)) : 1;
      const charge = p.charge > 0 ? (calm ? 0.15 : 0.12 + 0.12 * Math.sin(time * 26)) + p.charge * 0.3 : 0;
      const flash = Math.max(a.flash, charge, o.buff === BUFF.STAR ? 0.2 + (calm ? 0 : 0.15 * Math.sin(time * 18)) : 0);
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
      const rolled = o.act === ACT.HURT || o.act === ACT.ROLL || o.act === ACT.DOWN || Math.abs(p.lean) > 0.8 || p.kick > 0;
      for (const s of SIDES) {
        const f = (o.air ? (s > 0 ? 0.28 : -0.2) * p.legs * 2 : sw * 0.45 * s) + (s > 0 ? p.kick * 0.55 : 0);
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
      const swing = !!m;
      const tool = o.buff === BUFF.HAMMER ? hammer : strikers[o.fighter];
      limb(tool, hx, hy, zh, swing ? p.arm - 0.1 : 1.05 + p.arm * 0.4, (swing ? 1.12 : 0.85) * (0.6 + F.reach * 0.4), o.color, alpha, flash);

      // The trail of the blow around each hit circle that is out now, and the move's own effect.
      if (m && (p.trail > 0.05 || m.fx)) {
        const tt = po.t;
        const up = UP_ACTS.has(o.act);
        const down = DOWN_ACTS.has(o.act);
        for (const c of m.hits) {
          if (c.throw || tt < c.f0 - 0.5 || tt >= c.f1 + 1) continue;
          if (m.counter && c.f0 > m.counter[1] && !o.hitConfirm) continue;
          hitCentre(c, Math.max(c.f0, tt), hc);
          for (let n = c.both ? 2 : 1; n > 0; n--) {
            const dir = n === 2 ? -o.face : o.face;
            const moving = c.x1 !== undefined || c.y1 !== undefined;
            const back = o.act === ACT.BAIR || o.act === ACT.BTHROW;
            let roll = up ? Math.PI / 2 : down ? -Math.PI / 2 : o.act === ACT.DTILT || o.act === ACT.DSMASH ? -0.35 : 0.1;
            if (moving) roll = Math.atan2((c.y1 ?? c.y) - c.y, Math.abs((c.x1 ?? c.x) - c.x) + 1e-3);
            const size = c.r * 1.35 * (0.8 + 0.3 * (1 - p.trail));
            const wx = o.x + dir * hc.x;
            const wy = o.y + hc.y;
            if (p.trail > 0.05) {
              compose(M, o.x + dir * hc.x * 0.8, o.y + LIFT + hc.y, 0.75, (dir > 0) !== back ? 0 : Math.PI, 0, roll, size);
              put(slash, o.color, 0.75 * p.trail);
            }
            if (m.fx && tt >= c.f0) fx.move(m.fx, wx, wy, c.r, dir);
          }
        }
      }
      if (o.act === ACT.HOLD || o.act === ACT.GRAB) a.kick = 0;
      if (o.buff === BUFF.WRAP) {
        compose(M, o.x, o.y + LIFT + F.h * 0.48, 0, 0, 0, 0, F.h * 0.62);
        put(ball, '#d9f4ff', 0.22);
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
      if (o.buff === BUFF.STAR) fx.star(o.x, o.y, F.h);
      if (calm) return;
      if (m?.armor && po.t >= m.armor[0] && po.t < m.armor[1] && Math.random() < 0.4) smoke.spawn(o.x + (Math.random() - 0.5) * 1.4, o.y + LIFT + Math.random() * F.h, 0.6, 0, 0.6, 0, 0.6, '#f4f8fb', 0.26, 0, 0.96);
      if (o.act === ACT.HURT && speed + Math.abs(a.vy) > 13) fx.trail(o.x, o.y, o.color);
      if (o.act === ACT.USPEC && Math.random() < 0.7) smoke.spawn(o.x, o.y + LIFT + 0.3, 0, (Math.random() - 0.5) * 2, -3, 0, 0.35, '#ffffff', 0.4, 0, 0.92);
    },

    // A shot or placed thing (see scene-shots.js), with a little trail when it flies.
    shot(sh, frac, P, tint) {
      shotDraw.draw(sh, frac, P, tint, time);
      if (!calm && (sh.vx || sh.vy) && Math.random() < 0.5) smoke.spawn(sh.x, sh.y + LIFT, 0, 0, 0, 0, 0.25, '#ffffff', P.r * 0.8, 0, 0.9);
    },

    // --- Effects
    shake(v) {
      if (!calm) fx.shake = Math.min(1.6, Math.max(fx.shake, v));
    },
    // A blow landed on slot (by `by`, -1 = unknown): flash, sparks, and hit-stop for both.
    hit(slot, x, y, power, color, by = -1) {
      const a = anims[slot];
      a.flash = 0.9;
      a.stop = Math.min(0.22, 0.05 + power * 0.008);
      a.kbT = power > 6 ? 0.45 : 0;
      if (by >= 0) anims[by].stop = a.stop * 0.8;
      fx.hit(x, y, power, color);
      scene.shake(power * 0.045);
    },
    blocked(slot, x, y) {
      anims[slot].stop = 0.06;
      fx.blocked(x, y);
    },
    dust: (x, y, n) => fx.dust(x, y, n),
    tech: (x, y) => fx.tech(x, y),
    ko(x, y, color) {
      fx.ko(x, y, color);
      scene.shake(1.3);
    },
    boom(x, y, small = false) {
      fx.boom(x, y, small ? 1.6 : ITEMS.BOMB_R);
      scene.shake(small ? 0.6 : 1.1);
    },
    // The deciding blow: slow motion and a close-up (only a flash with reduced motion).
    killcam(x, y) {
      kill.t = KILLCAM_S;
      kill.x = x;
      kill.y = y;
      fx.flash = calm ? 0.3 : 0.7;
    },
    pick(x, y, kind) {
      fx.pick(x, y, ITEM_HEX[kind] ?? '#ffe9a8');
    },
    // A fighter flying from a hard blow: which way (for the knockback arrow), or null.
    knock(slot) {
      const a = anims[slot];
      return a.kbT > 0 && Math.hypot(a.vx, a.vy) > 4 ? a : null;
    },
    flash: () => fx.flash,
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
