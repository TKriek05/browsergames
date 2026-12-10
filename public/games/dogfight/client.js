// Luchtgevecht (client side): your plane is predicted with the shared flight
// model, the others are interpolated 100 ms in the past. Bullets are not in
// the snapshot: each shot arrives once and is flown here with the same
// function as on the server (your own shots appear the moment you fire).
// Steer with the keys, a gamepad, touch, or the mouse/trackpad (the cursor's
// offset from the centre steers and sets the throttle, click to fire).
import { PLAYER_COLORS, INTERP_DELAY_MS } from '../../../shared/constants.js';
import { BTN } from '../../../shared/messages.js';
import { ByteWriter, encodeInput, quantizeAxis } from '../../../shared/binary.js';
import {
  PLANE, STEP, DIR_X, DIR_Y, HEADINGS, createPlaneState, copyPlaneState, stepPlane, headingDiff,
} from '../../../shared/physics/dogfight.js';
import {
  DOG_RULES, makeIslands, obstaclesOf, muzzleOf, bulletRange, bulletAt, viewTimeToAim,
} from '../../../shared/games/dogfight.js';
import { ARCADE_PHASE } from '../../../shared/games/arcade.js';
import { SnapshotBuffer, lerp } from '../../js/core/interp.js';
import { Predictor } from '../../js/core/predict.js';
import { rgb } from '../../js/gl/mesh.js';
import { decodeSnapshot } from './net.js';
import { createDogScene } from './scene.js';
import { createDogHud, createDogFallback } from './hud.js';
import { drawOverlay } from './overlay.js';

export const meta = {
  width: 480,
  height: 270,
  pixelated: false,
  gl: true,
  step: PLANE.DT,
  keys: {
    up: ['ArrowUp', 'KeyW'],
    down: ['ArrowDown', 'KeyS'],
    left: ['ArrowLeft', 'KeyA'],
    right: ['ArrowRight', 'KeyD'],
    A: ['Space', 'KeyJ', 'Enter'],
    B: ['ShiftLeft', 'ShiftRight', 'KeyK'],
    X: ['KeyE', 'KeyL', 'KeyR'],
  },
  touchButtons: [{ label: 'VUUR', bit: BTN.A }, { label: 'ROL', bit: BTN.B }, { label: 'RAKET', bit: BTN.X }],
};

const MAX_BULLETS = 200;
const MOUSE_X_RANGE = 0.26; // of the width: full stick this far from the centre
const MOUSE_Y_RANGE = 0.3;
const MOUSE_DEAD = 0.06;
const FEED_S = 5;
const TAU = Math.PI * 2;
const angleOf = (h) => (h / HEADINGS) * TAU;
const clamp1 = (v) => (v < -1 ? -1 : v > 1 ? 1 : v);

export function createGame() {
  let net, session, input, sfx, view, scene, hud, flat, reducedMotion;
  let latest = null;
  let islands = null;
  let obstacles = new Float32Array(0);
  let seed = -1;
  let scores = new Map();
  let lastFlags = 0;
  let wasAlive = false;
  let lastCountdown = 0;
  let lastFrame = 0;
  let hurt = 0;
  let banner = null;
  let playStart = 0;
  let lockBeep = 0;
  let warnBeep = 0;
  let firedAt = 0;
  let myGunFlash = false; // set in update(), shown in the next render()
  const feed = [];
  const buffer = new SnapshotBuffer();
  const writer = new ByteWriter(16);
  const sendInput = { ax: 0, ay: 0, buttons: 0, aim: 0 };
  const serverState = createPlaneState();
  const mouse = { x: 0, y: 0, on: false, down: false };
  const banks = new Map(); // slot → smoothed bank (rad)
  const lastHp = new Map();
  const cleanups = [];
  const scratch = { x: 0, y: 0, depth: 0 };
  const mz = { x: 0, y: 0, h: 0 };
  const bp = { x: 0, y: 0 };
  // Per-frame scratch (render() allocates nothing): the planes as shown,
  // the camera target and the draw options.
  const shownPool = Array.from({ length: 8 }, () => ({ p: null, x: 0, y: 0, h: 0, roll: 0, rdir: 0, bank: 0, me: false }));
  const shown = [];
  const follow = { x: 0, y: 0, hx: 1, hy: 0, bank: 0, v: 0 };
  const planeOpts = { alpha: 1, flash: 0, v: 0, dt: 0, smokeLevel: 0, alt: 0 };
  let myBank = 0;
  // Client bullets: [x, y, h, range, t0 (server ms), slot, own (1 = render in the present)]
  const bullets = new Float64Array(MAX_BULLETS * 7);
  let bulletCount = 0;

  // What the overlay needs to read (getters: the values change while playing).
  const overlayState = {
    get hud() { return hud; }, get scene() { return scene; }, get flat() { return flat; }, get view() { return view; },
    get latest() { return latest; }, get scores() { return scores; }, get islands() { return islands; },
    get banner() { return banner; }, get playStart() { return playStart; }, get hurt() { return hurt; },
    get reducedMotion() { return reducedMotion; },
    feed, mouse, scratch,
    get predictor() { return predictor; },
    mySlot: () => mySlot(), myPlane: () => myPlane(), iAmLocked: () => iAmLocked(),
    nameOf: (s) => nameOf(s), hexOf: (s) => hexOf(s),
  };

  const predictor = new Predictor({
    create: () => createPlaneState(),
    copy: copyPlaneState,
    step: (s, inp) => { lastFlags = stepPlane(s, inp.ax, inp.ay, inp.buttons, obstacles); },
  });

  const mySlot = () => {
    const me = session.myPlayer;
    return me && me.role === 'player' ? me.slot : -1;
  };
  const playerBySlot = (slot) => {
    const players = session.room?.players;
    if (players) for (const p of players) if (p.slot === slot) return p;
    return null;
  };
  const nameOf = (slot) => playerBySlot(slot)?.name ?? '?';
  const hexOf = (slot) => PLAYER_COLORS[playerBySlot(slot)?.color ?? slot % PLAYER_COLORS.length].hex;
  const find = (list, slot) => {
    for (let i = 0; i < list.length; i++) if (list[i].slot === slot) return list[i];
    return null;
  };
  const myPlane = () => (latest ? find(latest.planes, mySlot()) : null);

  function addBullet(x, y, h, t0, slot, own) {
    if (bulletCount >= MAX_BULLETS) return;
    const o = bulletCount++ * 7;
    bullets[o] = x; bullets[o + 1] = y; bullets[o + 2] = h;
    bullets[o + 3] = bulletRange(x, y, h, obstacles);
    bullets[o + 4] = t0; bullets[o + 5] = slot; bullets[o + 6] = own ? 1 : 0;
  }

  function setSeed(s, count) {
    seed = s;
    islands = makeIslands(s, count);
    obstacles = obstaclesOf(islands);
    scene?.setIslands(islands);
  }

  function pushFeed(text, color) {
    feed.push({ text, color, until: performance.now() + FEED_S * 1000 });
    if (feed.length > 4) feed.shift();
  }

  // Where the camera and HUD look from: your plane, or someone to watch.
  function focusPlane() {
    const mine = myPlane();
    if (mine && mine.alive) return mine;
    const killer = banner?.by >= 0 ? find(latest.planes, banner.by) : null;
    if (killer?.alive) return killer;
    return latest?.planes.find((p) => p.alive) ?? null;
  }

  function steer(inp) {
    let ax = inp.ax;
    let ay = inp.ay;
    if (ax || ay) mouse.on = false; // keys, stick or touch take over
    else if (mouse.on) {
      const dx = (mouse.x - view.width / 2) / (view.width * MOUSE_X_RANGE);
      const dy = (mouse.y - view.height / 2) / (view.height * MOUSE_Y_RANGE);
      ax = Math.abs(dx) < MOUSE_DEAD ? 0 : clamp1(dx);
      ay = Math.abs(dy) < MOUSE_DEAD ? 0 : clamp1(dy);
    }
    sendInput.ax = quantizeAxis(ax);
    sendInput.ay = quantizeAxis(ay);
    sendInput.buttons = inp.buttons | (mouse.down ? BTN.A : 0);
    // The view time rides along in `aim`: the server rewinds our shots to it.
    sendInput.aim = viewTimeToAim(net.serverNow() - INTERP_DELAY_MS);
  }

  return {
    mount(v, netRef, ctx) {
      view = v;
      net = netRef;
      session = ctx.session;
      input = ctx.input;
      sfx = ctx.sfx;
      reducedMotion = ctx.reducedMotion;
      hud = createDogHud(view);
      scene = view.glCanvas ? createDogScene(view.glCanvas, { reducedMotion }) : null;
      if (!scene) {
        view.glCanvas?.remove();
        flat = createDogFallback(view);
      }
      const canvas = view.canvas;
      const move = (e) => {
        if (e.pointerType === 'touch') return;
        const p = view.toLogical(e.clientX, e.clientY);
        if (Math.hypot(p.x - mouse.x, p.y - mouse.y) > 2) mouse.on = true;
        mouse.x = p.x;
        mouse.y = p.y;
      };
      const down = (e) => {
        if (e.pointerType === 'touch' || e.button !== 0) return;
        const p = view.toLogical(e.clientX, e.clientY);
        mouse.x = p.x;
        mouse.y = p.y;
        mouse.on = true;
        mouse.down = true;
      };
      const up = () => { mouse.down = false; };
      const leave = () => { mouse.on = false; mouse.down = false; };
      const menu = (e) => e.preventDefault();
      canvas.addEventListener('pointermove', move);
      canvas.addEventListener('pointerdown', down);
      canvas.addEventListener('pointerleave', leave);
      window.addEventListener('pointerup', up);
      canvas.addEventListener('contextmenu', menu);
      cleanups.push(() => {
        canvas.removeEventListener('pointermove', move);
        canvas.removeEventListener('pointerdown', down);
        canvas.removeEventListener('pointerleave', leave);
        window.removeEventListener('pointerup', up);
        canvas.removeEventListener('contextmenu', menu);
      });
    },

    onSnapshot(snap) {
      const s = decodeSnapshot(snap);
      if (s.slow) {
        if (s.slow.seed !== seed) setSeed(s.slow.seed, s.slow.islands);
        scores = new Map(s.slow.scores.map((q) => [q.slot, q]));
      }
      if (latest && latest.phase !== ARCADE_PHASE.PLAY && s.phase === ARCADE_PHASE.PLAY) playStart = performance.now();
      latest = s;
      buffer.push(s.time, s);
      const me = mySlot();
      const mine = find(s.planes, me);
      // Hits: a plane's health went down.
      for (const p of s.planes) {
        const before = lastHp.get(p.slot);
        if (p.alive && before !== undefined && p.hp < before) {
          if (p.slot === me) {
            hurt = 1;
            scene?.shake(3);
            sfx.play('hit');
          } else {
            scene?.sparks(p.x, p.y);
            if (performance.now() - firedAt < 1200) sfx.play('marker');
          }
        }
        lastHp.set(p.slot, p.alive ? p.hp : DOG_RULES.HP);
      }
      if (mine && mine.alive && islands) {
        if (!wasAlive) predictor.reset();
        serverState.x = mine.x; serverState.y = mine.y; serverState.h = mine.h; serverState.v = mine.v;
        serverState.gun = mine.gun; serverState.roll = mine.roll; serverState.rdir = mine.rdir;
        predictor.reconcile(serverState, mine.ack);
      }
      wasAlive = !!mine?.alive;
      // New shots of the others (ours were already shown when we fired).
      for (const sh of s.shots) {
        if (sh.slot === me && wasAlive) continue;
        addBullet(sh.x, sh.y, sh.h, sh.t0, sh.slot, false);
      }
    },

    onEvent(msg) {
      const me = mySlot();
      switch (msg.e) {
        case 'go': sfx.play('go'); break;
        case 'down': {
          const p = latest ? find(latest.planes, msg.s) : null;
          const v = p?.v ?? PLANE.V_CRUISE;
          scene?.explosion(msg.x, msg.y, rgb(hexOf(msg.s)));
          scene?.wreck(msg.x, msg.y, DIR_X[msg.h], DIR_Y[msg.h], v, rgb(hexOf(msg.s)));
          scene?.clearTrail(msg.s);
          sfx.play('explode');
          const how = msg.how === 'c' ? 'is neergestort' : msg.how === 'r' ? 'is geraakt door een raket' : 'is neergeschoten';
          pushFeed(msg.by >= 0 ? `${nameOf(msg.by)} → ${nameOf(msg.s)}` : `${nameOf(msg.s)} ${how}`, hexOf(msg.by >= 0 ? msg.by : msg.s));
          if (msg.s === me) {
            const sub = msg.by >= 0 ? `door ${nameOf(msg.by)}` : msg.how === 'c' ? 'tegen de berg' : '';
            banner = { text: msg.how === 'c' ? 'NEERGESTORT!' : 'NEERGESCHOTEN!', sub, color: '#ff5a4d', until: performance.now() + 2200, by: msg.by };
            scene?.shake(8);
          } else if (msg.by === me) {
            banner = { text: 'NEERGEHAALD!', sub: nameOf(msg.s), color: '#7be08a', until: performance.now() + 1400, by: -1 };
          }
          break;
        }
        case 'rx': scene?.explosion(msg.x, msg.y, null, false); sfx.play('pop'); break;
        case 'rocket':
          sfx.play('rocket');
          if (msg.t === me) banner = { text: 'RAKET!', sub: 'rol weg met Shift', color: '#ff4d4d', until: performance.now() + 1500, by: -1 };
          break;
        case 'spawn':
          scene?.clearTrail(msg.s);
          if (msg.s === me) sfx.play('join');
          break;
        case 'end': sfx.play('win'); break;
        default: break;
      }
    },

    onReconnect() {
      predictor.reset();
      buffer.clear();
      wasAlive = false;
    },

    update(dt) {
      scene?.update(dt);
      hurt = Math.max(0, hurt - dt * 1.6);
      const inp = input.sample();
      const mine = myPlane();
      const playing = latest?.phase === ARCADE_PHASE.PLAY && mine?.alive && islands && predictor.ready;
      if (playing) {
        steer(inp);
        const seq = predictor.apply(sendInput);
        net.sendBinary(encodeInput(writer, seq, sendInput));
        const s = predictor.state;
        if (lastFlags & STEP.FIRED) {
          muzzleOf(s, mz);
          addBullet(mz.x, mz.y, mz.h, net.serverNow(), mySlot(), true);
          sfx.play('gunFar');
          firedAt = performance.now();
          myGunFlash = true;
        }
        if (lastFlags & STEP.ROLLED) sfx.play('spin');
        myBank += (sendInput.ax * 0.85 - myBank) * Math.min(1, dt * 6);
      } else {
        predictor.idle();
      }
      if (latest?.phase === ARCADE_PHASE.COUNTDOWN) {
        const left = Math.ceil((latest.endsAt - net.serverNow()) / 1000);
        if (left > 0 && left !== lastCountdown) sfx.play('countdown');
        lastCountdown = left;
      }
      // Lock tones: building lock ticks, a full lock beeps; being locked warns.
      lockBeep -= dt;
      warnBeep -= dt;
      if (mine?.alive && mine.lockTarget >= 0 && lockBeep <= 0) {
        const full = mine.lockTicks >= DOG_RULES.LOCK_TICKS;
        if (full || mine.lockTicks > 3) sfx.play(full && mine.rocketReady ? 'react' : 'click');
        lockBeep = full ? 0.35 : 0.2;
      }
      if (mine?.alive && iAmLocked() && warnBeep <= 0) {
        sfx.play('error');
        warnBeep = 0.5;
      }
    },

    render(alpha) {
      hud.clear();
      const frameNow = performance.now();
      const frameDt = lastFrame ? Math.min(0.1, (frameNow - lastFrame) / 1000) : 0;
      lastFrame = frameNow;
      if (!latest || !islands) {
        if (flat) view.ctx.clearRect(0, 0, view.width, view.height);
        hud.center('', 'Eilanden laden…');
        return;
      }
      const now = net.serverNow();
      const me = mySlot();
      const mine = myPlane();
      const sample = buffer.sample(now);
      const predicted = mine?.alive && predictor.ready;

      // Positions of every plane this frame.
      shown.length = 0;
      if (sample) {
        const a = sample.a.state;
        const b = sample.b.state;
        for (const pb of b.planes) {
          const fa = find(a.planes, pb.slot);
          const pa = fa && fa.alive ? fa : pb; // just respawned: no slide across the map
          let x, y, h, roll, rdir, bank;
          const isMe = pb.slot === me && predicted;
          if (isMe) {
            x = predictor.get('x', alpha);
            y = predictor.get('y', alpha);
            const ps = predictor.prev.h;
            h = angleOf(ps + headingDiff(ps, predictor.state.h) * alpha);
            roll = predictor.state.roll;
            rdir = predictor.state.rdir;
            bank = myBank;
          } else {
            x = lerp(pa.x, pb.x, sample.t);
            y = lerp(pa.y, pb.y, sample.t);
            const d = headingDiff(pa.h, pb.h);
            h = angleOf(pa.h + d * sample.t);
            roll = pb.roll;
            rdir = pb.rdir;
            const dtSnap = Math.max(0.03, (sample.b.time - sample.a.time) / 1000);
            const turn = (d / HEADINGS) * TAU / dtSnap; // rad/s
            const prev = banks.get(pb.slot) ?? 0;
            bank = prev + (clamp1(turn / 1.6) * 0.85 - prev) * Math.min(1, frameDt * 6);
            banks.set(pb.slot, bank);
          }
          const live = find(latest.planes, pb.slot) ?? pb;
          const q = shownPool[shown.length];
          q.p = live; q.x = x; q.y = y; q.h = h; q.roll = roll; q.rdir = rdir; q.bank = bank; q.me = pb.slot === me;
          shown.push(q);
        }
      }

      const focus = focusPlane();
      let fs = null;
      if (focus) for (const q of shown) if (q.p.slot === focus.slot) fs = q;
      if (scene) {
        const chase = fs && fs.p.alive;
        if (chase) {
          follow.x = fs.x; follow.y = fs.y; follow.hx = Math.cos(fs.h); follow.hy = Math.sin(fs.h);
          follow.bank = fs.bank; follow.v = fs.p.v;
        }
        if (!scene.begin(chase ? follow : null, frameDt)) return;
      } else {
        flat.begin(fs ? fs.x : 800, fs ? fs.y : 800, islands);
      }

      // Planes.
      const t = frameNow / 1000;
      for (const q of shown) {
        if (!q.p.alive) continue;
        const color = hexOf(q.p.slot);
        let bank = q.bank;
        const rollTicks = PLANE.ROLL_TICKS - q.roll;
        if (q.roll > PLANE.ROLL_TICKS - PLANE.ROLL_ACTIVE) bank += (q.rdir ? -1 : 1) * TAU * (rollTicks / PLANE.ROLL_ACTIVE);
        if (scene) {
          // Spawn shield: see-through, flickering unless motion is reduced.
          const alpha2 = q.p.shield ? (reducedMotion ? 0.55 : 0.45 + 0.25 * Math.sin(t * 18)) : 1;
          const smokeLevel = q.p.hp <= 2 ? 2 : q.p.hp <= 5 ? 1 : 0;
          const alt = (q.p.slot - 2.5) * 0.5 + (reducedMotion ? 0 : Math.sin(t * 1.3 + q.p.slot) * 0.5);
          planeOpts.alpha = alpha2; planeOpts.v = q.p.v; planeOpts.dt = frameDt;
          planeOpts.smokeLevel = smokeLevel; planeOpts.alt = alt;
          const mat = scene.plane(q.p.slot, q.x, q.y, Math.cos(q.h), Math.sin(q.h), bank, (PLANE.V_CRUISE - q.p.v) * 0.004, rgb(color), planeOpts);
          if (q.me && myGunFlash) scene.muzzle(mat, q.p.v);
          else if (!q.me && q.p.gun === PLANE.FIRE_TICKS - 1 && Math.random() < 0.5) scene.muzzle(mat, q.p.v);
        } else flat.plane(q.x, q.y, q.h, color);
      }
      myGunFlash = false;

      // Bullets (others' in the interpolated past, ours in the present).
      for (let i = bulletCount - 1; i >= 0; i--) {
        const o = i * 7;
        const age = ((bullets[o + 6] ? now : now - INTERP_DELAY_MS) - bullets[o + 4]) / 1000;
        if (age > DOG_RULES.BULLET_LIFE_S || !bulletAt(bullets[o], bullets[o + 1], bullets[o + 2], bullets[o + 3], Math.max(0, age), bp)) {
          if (age > 0) removeBullet(i);
          continue;
        }
        if (age < 0) continue;
        const h = bullets[o + 2];
        if (scene) scene.tracer(bp.x, bp.y, DIR_X[h], DIR_Y[h], rgb(hexOf(bullets[o + 5])));
        else flat.bullet(bp.x, bp.y);
      }
      // Rockets (one per owner at a time).
      if (sample) {
        for (const rb of sample.b.state.rockets) {
          let ra = null;
          for (const q of sample.a.state.rockets) if (q.owner === rb.owner) ra = q;
          const x = ra ? lerp(ra.x, rb.x, sample.t) : rb.x;
          const y = ra ? lerp(ra.y, rb.y, sample.t) : rb.y;
          const a = ra ? ra.a + angleDelta(ra.a, rb.a) * sample.t : rb.a;
          if (scene) scene.rocket(x, y, a);
          else flat.rocket(x, y);
        }
      }
      scene?.endFrame();

      drawOverlay(overlayState, shown, fs, now);
    },

    unmount() {
      for (const fn of cleanups) fn();
      scene?.destroy();
      buffer.clear();
    },
  };

  function removeBullet(i) {
    const last = --bulletCount;
    if (i === last) return;
    for (let k = 0; k < 7; k++) bullets[i * 7 + k] = bullets[last * 7 + k];
  }

  function iAmLocked() {
    const me = mySlot();
    if (!latest || me < 0) return false;
    for (const p of latest.planes) if (p.slot !== me && p.lockTarget === me && p.lockTicks > 10) return true;
    for (const r of latest.rockets) if (r.target === me) return true;
    return false;
  }

}

function angleDelta(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}
