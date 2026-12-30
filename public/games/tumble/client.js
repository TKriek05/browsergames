// Tuimelrace (client side): your runner is predicted with the shared physics
// against the obstacles at your own course tick, so a platform carries you
// and a bar knocks you away the moment it happens; the others are
// interpolated. The course is rebuilt from (course, seed) in the snapshot and
// drawn at your predicted tick (or the server's course clock when you watch).
// Mouse/trackpad: the runner heads for the pointer, click = jump, click on
// someone close by = push. Touch: joystick + SPRING/DUW/OOG.
// The camera (camera.js) turns with Q/E, the right mouse button, a finger, the
// right stick or the phone's look pad; V switches to first person. The stick
// is relative to the camera: it is turned into a world direction here, before
// prediction and sending, so nothing changes for the server.
import { BTN } from '../../../shared/messages.js';
import { TB, EV, NONE, BIT, createRunner, stepInput, stepRunner } from '../../../shared/physics/tumble.js';
import { readHeader, readRunner } from '../../../shared/games/tumble.js';
import { TUMBLE_COURSES, buildCourse } from '../../../shared/maps/tumble-courses.js';
import { createArcadeCore, ARCADE_PHASE } from '../common/arcade.js';
import { Predictor } from '../../js/core/predict.js';
import { DEFAULT_KEYS, PAD_LOOK_SENS } from '../../js/core/input.js';
import { rgb } from '../../js/gl/mesh.js';
import { drawText } from '../../js/core/hudtext.js';
import { createTumbleScene } from './scene.js';
import { createCamera, wrap } from './camera.js';
import { createLook } from './look.js';
import { drawHud, drawFallback } from './hud.js';
import { PADS } from '../../../shared/pads.js';

export const meta = {
  width: 480,
  height: 270,
  pixelated: false,
  gl: true,
  step: TB.DT,
  keys: {
    ...DEFAULT_KEYS, B: ['ShiftLeft', 'ShiftRight', 'KeyK'],
    X: ['KeyV'], // first person on/off
    Y: ['KeyC'], // camera straight ahead
    turnLeft: ['KeyQ'], turnRight: ['KeyE'],
  },
  touchButtons: PADS.tumble.buttons,
};

const KEYS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'fx', 'fy', 'k', 'stun', 'cool', 'air', 'jb', 'plat', 'cp', 'bits', 'lane'];
const MOUSE_STOP = 0.9; // pointer this close to your runner: stand still
const CLICK_PUSH = 1.8; // a click this close to someone in reach pushes them
const FEED_S = 4;
const KEY_TURN = 2.4; // rad/s with Q/E
const STICK_TURN = 2.8; // rad/s, right stick
const STICK_TILT = 1.6;
const LAND_TICKS = 60; // look this far ahead for the landing spot
const PUSH_SHOW_S = 0.25;
const SHADOW = '#1d1b2c';

function decode(r, time) {
  if (r.decoded) return r.decoded; // already decoded in onSnapshot
  const s = readHeader(r, { time, endsAt: 0, ents: [] });
  s.endsAt = time + s.left * 1000;
  s.score = { slot: r.u8(), pts: r.u8(), place: r.u8() };
  const n = r.u8();
  for (let i = 0; i < n; i++) {
    const e = readRunner(r);
    e.lane = e.slot;
    e.alive = e.full; // only a full entry can be reconciled
    s.ents.push(e);
  }
  return s;
}

// makeScene: the tests pass a stand-in (no WebGL there).
export function createGame({ makeScene = createTumbleScene } = {}) {
  let rumble; // vibration of a controller, for your own hits
  let view, ctx, input, sfx, scene, reduced, look;
  let camera = createCamera();
  let prevButtons = 0;
  let lastFrame = 0;
  let pushedAt = -1e9;
  let course = null;
  let courseKey = '';
  let live = false;
  let evs = 0;
  let banner = null;
  let intro = true;
  const feed = [];
  const scores = new Map(); // slot → { pts, place }
  const cleanups = [];
  // keys: you run with keys or a stick, so moving the mouse (to turn the
  // camera) must not make the runner chase it; a left click hands it back.
  const mouse = { x: 0, y: 0, inside: false, active: false, click: false, keys: false };
  const gp = { x: 0, y: 0, z: 0 };
  const lab = { x: 0, y: 0, depth: 0 };
  const rows = [];
  const rowPool = Array.from({ length: 6 }, () => ({ slot: 0, name: '', color: '', pts: 0, place: 0 }));
  const fallbackList = [];
  const ro = { vx: 0, vy: 0, air: false, stunned: false, done: false, view: null, push: 0 };
  const own = { speed: 0, air: false, stunned: false };
  const land = { x: 0, y: 0, z: 0, on: false };
  const ahead = createRunner();
  const ctl = { ax: 0, ay: 0, buttons: 0 };
  const predictor = new Predictor({
    create: () => createRunner(),
    copy: (d, s) => { for (const k of KEYS) d[k] = s[k]; },
    step: (s, inp) => {
      const ev = stepInput(s, course, inp);
      if (live) evs |= ev;
    },
    smoothKeys: ['x', 'y', 'z'],
  });
  const core = createArcadeCore({
    decode,
    predictor,
    toServer: (m, o) => { for (const k of KEYS) o[k] = m[k]; },
  });
  const now = () => performance.now() / 1000;
  const say = (text, sub, color, s = 1.6) => { banner = { text, sub, color, until: now() + s }; };
  const note = (text, color) => {
    feed.unshift({ text, color, at: now() });
    if (feed.length > 4) feed.length = 4;
  };
  const scoreOf = (slot) => {
    let v = scores.get(slot);
    if (!v) scores.set(slot, (v = { pts: 0, place: 0 }));
    return v;
  };

  // Course tick for drawing when you are not predicting (watching, finished).
  function courseTick(L) {
    if (L.phase !== ARCADE_PHASE.PLAY) return L.tick;
    return Math.max(0, L.tick + (core.now() - L.time) / (TB.DT * 1000));
  }

  function ensureCourse(L) {
    const key = `${L.course}:${L.seed}`;
    if (key === courseKey) return;
    courseKey = key;
    course = buildCourse(TUMBLE_COURSES[L.course].id, L.seed);
    scene?.setCourse(course);
    camera.recenter();
    land.on = false;
    core.reset();
    for (const v of scores.values()) v.place = 0;
  }

  function predicting() {
    const mine = core.mine();
    return !!(mine && mine.full && !mine.done && predictor.ready && course);
  }

  // Own events from the prediction (sounds, effects, banners).
  function ownEvents(ev, before) {
    const s = predictor.state;
    if (ev & EV.JUMP) {
      sfx.play('jump');
      scene?.dust(s.x, s.y, s.z, 6);
    }
    if (ev & EV.LAND) scene?.dust(s.x, s.y, s.z, 10);
    if (ev & EV.BOUNCE) {
      sfx.play('ready');
      scene?.dust(s.x, s.y, s.z, 8);
    }
    if (ev & EV.PUSH) {
      sfx.play('throw');
      pushedAt = now();
      scene?.push(s.x, s.y, s.z, s.fx, s.fy);
    }
    if (ev & EV.HIT) {
      sfx.play('bump');
      scene?.hit(s.x, s.y, s.z);
    }
    if (ev & EV.CHECKPOINT) {
      sfx.play('coin');
      say('CHECKPOINT!', 'Val je, dan begin je hier weer', '#7dd3ff', 1.4);
    }
    if (ev & EV.RESPAWN) {
      sfx.play('fall');
      camera.recenter(); // you stand facing the course again
      scene?.splash(before.x, before.y, before.z);
      say('OEPS!', 'Terug naar het laatste checkpoint', '#ff9ad5', 1.4);
    }
  }
  const before = { x: 0, y: 0, z: 0 };

  // First person needs WebGL and a runner that is still racing.
  const firstPerson = () => camera.first && !!scene && predicting() && core.latest.phase !== ARCADE_PHASE.END;

  // Done looking round (chase camera, finished, watching, game over): give the
  // mouse back. Checked every tick, because a browser may grant the lock late.
  // Not in the short gap at a new course, when the prediction starts over.
  function freeMouse(L) {
    const mine = core.mine();
    if (!camera.first || !mine || mine.done || L.phase === ARCADE_PHASE.END) look.release();
  }

  // Buttons for the camera: V / OOG = first person, C = straight ahead.
  function cameraButtons(buttons) {
    const pressed = buttons & ~prevButtons;
    prevButtons = buttons;
    if (!scene) return;
    // Finished or watching: first person does not show, so V / OOG does nothing (and says nothing).
    if (pressed & BTN.X && predicting()) {
      const first = camera.toggle();
      view.canvas.dataset.view = first ? 'first' : 'chase'; // for the browser checks
      mouse.active = false;
      say(first ? 'DOOR JE EIGEN OGEN' : 'CAMERA ACHTER JE', null, '#ffe14d', 0.9);
    }
    if (pressed & BTN.Y) camera.recenter();
  }

  // Turning the camera, every frame (smoother than the 30 Hz ticks).
  function turnCamera(dt) {
    const m = look.take();
    const p = input.takeLook(); // phone look pad
    if (!scene) return; // the 2D view does not turn, so the stick may not either
    const s = input.state;
    const keys = (input.pressed('turnRight') ? 1 : 0) - (input.pressed('turnLeft') ? 1 : 0);
    camera.turn(
      m.x + p.x * PAD_LOOK_SENS + (keys * KEY_TURN + s.rx * STICK_TURN) * dt,
      m.y - p.y * PAD_LOOK_SENS - s.ry * STICK_TILT * dt,
    );
    camera.update(dt, predicting());
  }

  // Where the jump you are in comes down, if it comes down on something.
  function findLanding(c) {
    land.on = false;
    const s = predictor.state;
    if (!firstPerson() || s.plat !== NONE || s.stun > 0) return;
    for (const k of KEYS) ahead[k] = s[k];
    for (let i = 0; i < LAND_TICKS; i++) {
      const ev = stepRunner(ahead, course, c.ax, -c.ay, 0);
      if (ev & (EV.RESPAWN | EV.HIT)) return;
      if (ahead.plat === NONE && !(ev & EV.BOUNCE)) continue;
      land.on = true;
      land.x = ahead.x;
      land.y = ahead.y;
      land.z = ahead.z;
      return;
    }
  }

  function steer(inp, mine) {
    camera.toWorld(inp.ax, inp.ay, ctl); // the stick is relative to the camera
    let { ax, ay } = ctl;
    let buttons = inp.buttons & (BTN.A | BTN.B);
    if (ax || ay) {
      mouse.active = false;
      mouse.keys = true;
    }
    const s = predictor.state;
    if (firstPerson()) {
      const click = look.takeClicks();
      if (click.jump) buttons |= BTN.A;
      if (click.push) buttons |= BTN.B;
      // Standing still, a push goes where you look: only on the tick that
      // pushes (cool counts down first), or holding the button would walk.
      const pushes = buttons & BTN.B && !(s.bits & BIT.PREV_B) && s.cool <= 1;
      if (pushes && !ax && !ay) camera.toWorld(0, -0.3, ctl);
      else {
        ctl.ax = ax;
        ctl.ay = ay;
      }
      ctl.buttons = buttons;
      mouse.click = false;
      return ctl;
    }
    if (mouse.active && scene && scene.groundPoint(mouse.x, mouse.y, s.z, gp)) {
      const dx = gp.x - s.x;
      const dy = gp.y - s.y;
      const d = Math.hypot(dx, dy);
      if (mouse.inside && !ax && !ay && d > MOUSE_STOP) {
        const k = Math.min(1, (d - MOUSE_STOP * 0.5) / 1.5);
        ax = (dx / d) * k;
        ay = -(dy / d) * k;
      }
      if (mouse.click) {
        // Click on someone close by = push them, anywhere else = jump.
        let target = null;
        for (const e of core.latest.ents) {
          if (e.slot === mine.slot || e.done) continue;
          const near = Math.hypot(e.x - gp.x, e.y - gp.y) < CLICK_PUSH;
          const reach = Math.hypot(e.x - s.x, e.y - s.y) < TB.PUSH_REACH + 0.6;
          if (near && reach && Math.abs(e.z - s.z) < 1.6) target = e;
        }
        if (target) {
          const tx = target.x - s.x;
          const ty = target.y - s.y;
          const td = Math.hypot(tx, ty) || 1;
          ax = tx / td;
          ay = -ty / td;
          buttons |= BTN.B;
        } else buttons |= BTN.A;
      }
    } else if (mouse.click) buttons |= BTN.A;
    mouse.click = false;
    ctl.ax = ax;
    ctl.ay = ay;
    ctl.buttons = buttons;
    return ctl;
  }

  return {
    mount(v, net, c) {
      view = v;
      ctx = v.ctx;
      input = c.input;
      sfx = c.sfx;
      rumble = c.rumble;
      reduced = c.reducedMotion;
      core.mount(net, c);
      scene = view.glCanvas ? makeScene(view.glCanvas, { reducedMotion: reduced }) : null;
      if (!scene) view.glCanvas?.remove();
      const canvas = view.canvas;
      camera = createCamera({ reducedMotion: reduced });
      look = createLook(canvas, { firstPerson });
      cleanups.push(() => look.destroy());
      const move = (e) => {
        // While the right button turns the camera, the runner keeps its course.
        if (e.pointerType === 'touch' || look.dragging || firstPerson()) return;
        const p = view.toLogical(e.clientX, e.clientY);
        mouse.x = p.x;
        mouse.y = p.y;
        mouse.inside = true;
        mouse.active = !mouse.keys;
      };
      const down = (e) => {
        if (e.button !== 0 || firstPerson() || look.tapped) return;
        mouse.keys = false;
        move(e);
        mouse.click = true;
      };
      const leave = () => { mouse.inside = false; };
      canvas.addEventListener('pointermove', move);
      canvas.addEventListener('mousedown', down); // see look.js: also while the right button is held
      canvas.addEventListener('pointerleave', leave);
      cleanups.push(() => {
        canvas.removeEventListener('pointermove', move);
        canvas.removeEventListener('mousedown', down);
        canvas.removeEventListener('pointerleave', leave);
      });
    },

    onSnapshot(snap) {
      const L = decode(snap.reader, snap.time);
      ensureCourse(L);
      // Hand the decoded state to the core (it reconciles your runner).
      core.onSnapshot({ reader: { decoded: L }, time: snap.time });
      if (L.score.slot !== 255) {
        const v = scoreOf(L.score.slot);
        v.pts = L.score.pts;
        v.place = L.score.place;
      }
    },

    onEvent(msg) {
      const me = core.mySlot();
      switch (msg.e) {
        case 'course':
          intro = msg.n === 0;
          banner = null;
          feed.length = 0;
          break;
        case 'go':
          sfx.play('go');
          intro = false;
          break;
        case 'finish': {
          const v = scoreOf(msg.s);
          v.pts += msg.pts;
          v.place = msg.p;
          const e = core.latest && core.find(core.latest.ents, msg.s);
          if (e) scene?.confetti(e.x, course ? course.finishY : e.y, e.z);
          if (msg.s === me) {
            sfx.play('star');
            say(`${msg.p}E!`, `Binnen in ${(msg.t / 10).toFixed(1)} s: +${msg.pts} punten`, '#ffe14d', 3);
          } else {
            sfx.play('coin');
            note(`${core.name(msg.s)} is binnen (${msg.p}e)`, core.hex(msg.s));
          }
          break;
        }
        case 'push':
          if (msg.to === me) {
            sfx.play('hit');
            rumble?.('hit');
            say('GEDUWD!', `door ${core.name(msg.s)}`, core.hex(msg.s), 1.2);
          } else if (msg.s === me) sfx.play('thud');
          else note(`${core.name(msg.s)} duwt ${core.name(msg.to)}`, core.hex(msg.s));
          break;
        case 'fall':
          if (msg.s !== me) {
            const e = core.latest && core.find(core.latest.ents, msg.s);
            if (e) scene?.splash(e.x, e.y, e.z);
          }
          break;
        case 'roundEnd': sfx.play('countdown'); break;
        case 'end': sfx.play('win'); break;
        default: break;
      }
    },

    onReconnect() {
      core.reset();
    },

    update(dt) {
      scene?.update(dt);
      core.beep();
      const L = core.latest;
      const inp = input.sample();
      cameraButtons(inp.buttons);
      if (L) freeMouse(L);
      if (L && L.phase === ARCADE_PHASE.PLAY && predicting()) {
        const mine = core.mine();
        const c = steer(inp, mine);
        before.x = predictor.state.x;
        before.y = predictor.state.y;
        before.z = predictor.state.z;
        evs = 0;
        live = true;
        core.send(c.ax, c.ay, c.buttons);
        live = false;
        if (evs) ownEvents(evs, before);
        findLanding(c);
      } else {
        mouse.click = false;
        look.takeClicks();
        land.on = false;
        core.idle();
      }
    },

    render(alpha) {
      const W = view.width;
      const H = view.height;
      ctx.clearRect(0, 0, W, H);
      const frame = now();
      turnCamera(Math.min(0.25, frame - lastFrame)); // also right at a few frames per second
      lastFrame = frame;
      const L = core.latest;
      if (!L || !course) {
        drawText(ctx, 'Baan laden …', W / 2, H / 2, { color: '#ffffff', align: 'center', shadow: SHADOW });
        return;
      }
      const me = core.mySlot();
      const mine = core.mine();
      const pred = predicting();
      const k = pred ? predictor.get('k', alpha) : courseTick(L);
      const sample = core.sample();
      // Focus: you, or (when watching / finished) the runner in front.
      let fx = 0;
      let fy = 0;
      let fz = 0;
      if (pred) {
        fx = predictor.get('x', alpha);
        fy = predictor.get('y', alpha);
        fz = predictor.get('z', alpha);
      } else {
        let best = null;
        for (const e of L.ents) if (!e.done && (!best || e.y > best.y)) best = e;
        const f = (mine && !mine.done ? mine : best) ?? mine ?? L.ents[0];
        if (f) {
          fx = f.x;
          fy = f.y;
          fz = f.z;
        }
      }
      fallbackList.length = 0;
      if (scene) {
        const s = predictor.state;
        own.speed = pred ? Math.hypot(s.vx, s.vy) : 0;
        own.air = pred && s.plat === NONE;
        own.stunned = pred && s.stun > 0;
        if (!scene.begin(fx, fy, fz, camera, own)) return;
        scene.course(k);
      }
      core.each(sample, 'ents', 'slot', (eb, x, y, z) => {
        const isMe = eb.slot === me && pred;
        const s = predictor.state;
        const px = isMe ? fx : x;
        const py = isMe ? fy : y;
        const pz = isMe ? fz : z;
        const color = core.hex(eb.slot);
        if (scene) {
          ro.vx = isMe ? s.vx : undefined;
          ro.vy = isMe ? s.vy : undefined;
          ro.air = isMe ? s.plat === NONE : eb.airborne;
          ro.stunned = isMe ? s.stun > 0 : eb.stunned;
          ro.done = eb.done;
          ro.view = isMe && camera.blend > 0.6 ? camera : null;
          ro.push = isMe ? Math.max(0, 1 - (now() - pushedAt) / PUSH_SHOW_S) : 0;
          scene.runner(eb.slot, px, py, pz, isMe ? s.fx : eb.fx, isMe ? s.fy : eb.fy, rgb(color), ro);
          if (isMe) scene.marker(px, py, pz, rgb(color), s.cool > 0 ? 0.25 : 0.7);
        } else fallbackList.push({ x: px, y: py, z: pz, color });
      });
      if (scene && land.on && camera.blend > 0.6) scene.landing(land.x, land.y, land.z, rgb('#ffffff'));
      if (scene) scene.end();
      else drawFallback(ctx, W, H, course, k, fx, fy, fallbackList);

      // Names over the others.
      if (scene) {
        for (const e of L.ents) {
          if (e.slot === me) continue;
          const p = scene.project(e.x, e.y, e.z + 2.9, lab);
          if (p && p.depth < 60) drawText(ctx, core.name(e.slot), p.x, p.y, { color: core.hex(e.slot), align: 'center', scale: 0.8, shadow: SHADOW });
        }
      }

      // Scoreboard rows and your place in the race.
      rows.length = 0;
      let rank = 1;
      for (const e of L.ents) {
        const v = scoreOf(e.slot);
        const row = rowPool[rows.length] ?? {};
        row.slot = e.slot;
        row.name = core.name(e.slot);
        row.color = core.hex(e.slot);
        row.pts = v.pts;
        row.place = e.done ? v.place : 0;
        rows.push(row);
        if (mine && e !== mine && !mine.done) {
          if (e.done) rank++;
          else if (e.y > (pred ? fy : mine.y)) rank++;
        }
      }
      rows.sort((a, b) => b.pts - a.pts);
      const t = now();
      while (feed.length && t - feed[feed.length - 1].at > FEED_S) feed.pop();
      drawHud(ctx, W, H, {
        L, C: course, me, mine: mine ? { done: mine.done, place: scoreOf(me).place } : null, rows,
        myRank: rank, runners: L.ents.length, banner, feed, left: core.secondsLeft(),
        cool: pred ? predictor.state.cool : 0, intro, now: t,
        turned: pred && scene ? wrap(camera.yaw) : 0,
      });
    },

    unmount() {
      for (const fn of cleanups) fn();
      cleanups.length = 0;
      scene?.destroy();
      core.reset();
    },
  };
}
