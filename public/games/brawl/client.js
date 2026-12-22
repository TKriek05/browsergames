// Rammelrand (client side): your fighter is predicted with the shared physics
// (also riding platforms and being pushed by the water), the others are
// interpolated 100 ms back. Your blow shows at once; whether it hits is up to
// the server, which looks at what you saw (the view time rides in `aim`).
// Everything on the stage is drawn from the tick. Keyboard, gamepad, touch, or
// mouse/trackpad: click = hit towards the cursor, keep holding = heavy blow.
import { BTN } from '../../../shared/messages.js';
import { INTERP_DELAY_MS } from '../../../shared/constants.js';
import { ACT, FIGHTERS, isAttack, isCharge } from '../../../shared/games/brawl-fighters.js';
import { BRAWL_STAGES, platX, platY } from '../../../shared/maps/brawl-stages.js';
import { DT, EV, BR, NONE, createFighter, copyFighter, stepFighter } from '../../../shared/physics/brawl.js';
import { BRAWL, readSnapshot, viewToAim } from '../../../shared/games/brawl.js';
import { createArcadeCore, ARCADE_PHASE, lerp } from '../common/arcade.js';
import { Predictor } from '../../js/core/predict.js';
import { isTouchDevice } from '../../js/core/input.js';
import { local } from '../../js/core/storage.js';
import { rgb } from '../../js/gl/mesh.js';
import { drawText } from '../../js/core/hudtext.js';
import { createBrawlScene } from './scene.js';
import { drawHud, drawFallback, itemText, pickX, PICK } from './hud.js';

export const meta = {
  width: 480,
  height: 270,
  pixelated: false,
  gl: true,
  step: DT,
  keys: {
    up: ['ArrowUp', 'KeyW'],
    down: ['ArrowDown', 'KeyS'],
    left: ['ArrowLeft', 'KeyA'],
    right: ['ArrowRight', 'KeyD'],
    A: ['KeyJ', 'KeyZ', 'Enter'],
    B: ['KeyK', 'KeyX', 'KeyE'],
    X: ['Space'],
    Y: ['ShiftLeft', 'ShiftRight', 'KeyL', 'KeyC'],
  },
  touchButtons: [{ label: 'SLA', bit: BTN.A }, { label: 'SPRING', bit: BTN.X }, { label: 'ZWAAR', bit: BTN.B }, { label: 'SCHILD', bit: BTN.Y }],
};

const HOLD_TICKS = 6; // mouse button held longer than this: heavy blow
const FEED_S = 5;
const TICK_MS = DT * 1000;

export function createGame() {
  let view, ctx, input, sfx, scene, net, reduced;
  let S = BRAWL_STAGES[0];
  let mode = BRAWL.MODE.LIVES;
  let endsAt = 0;
  let ready = false; // the first slow section (stage, fighters) has arrived
  let live = false;
  let evs = 0;
  let wasAlive = false;
  let drawK = -1;
  let lastFrame = 0;
  let banner = null;
  let pick = local.get('brawlFighter', -1);
  let picked = false;
  let pickSent = false;
  let steerPrev = 0;
  let lastHeavy = 0;
  const touch = isTouchDevice();
  const info = Array.from({ length: 8 }, () => ({ fighter: 0, team: 0, lives: 0, score: 0, pct: 0, act: 0, jolt: 0 }));
  const feed = [];
  const cards = [];
  const cleanups = [];
  const mouse = { x: 0, y: 0, down: false, held: 0, left: 0, dx: 0, dy: 0, prev: 0 };
  const ctl = { ax: 0, ay: 0, buttons: 0 };
  const lab = { x: 0, y: 0, depth: 0 };
  const shownPool = Array.from({ length: 6 }, () => ({
    slot: 0, x: 0, y: 0, face: 1, act: 0, t: 0, fighter: 0, color: null, hex: '', air: false, safe: false, strong: false, armour: false, shield: 1, mine: false,
  }));
  const shown = [];
  const hud = { cards, feed };

  const myFighter = () => FIGHTERS[info[Math.max(0, core.mySlot())].fighter];
  const predictor = new Predictor({
    create: createFighter,
    copy: copyFighter,
    step: (s, inp) => {
      const ev = stepFighter(s, S, myFighter(), inp.ax, inp.ay, inp.buttons);
      if (live) evs |= ev;
    },
  });
  const core = createArcadeCore({
    decode: (r) => r.decoded,
    predictor,
    toServer: (e, out) => copyFighter(out, e.full),
  });
  const now = () => performance.now() / 1000;
  const say = (text, sub, color, s = 1.7) => { banner = { text, sub, color, until: now() + s }; };
  const note = (text, color) => {
    feed.unshift({ text, color, at: now() });
    if (feed.length > 4) feed.length = 4;
  };

  // The once-a-second part: timer, stage, fighters, lives, points.
  function applySlow(L) {
    const s = L.slow;
    endsAt = L.time + s.left * 1000;
    mode = s.mode;
    if (BRAWL_STAGES[s.stage] && (S !== BRAWL_STAGES[s.stage] || !ready)) {
      S = BRAWL_STAGES[s.stage];
      scene?.setStage(S);
      core.reset();
    }
    for (const row of s.rows) Object.assign(info[row.slot], row);
    ready = true;
  }

  function sendPick(ok) {
    net.send('input', { data: { pick, ...(ok ? { ok: 1 } : {}) } });
    local.set('brawlFighter', pick);
    sfx.play(ok ? 'ready' : 'click');
    if (ok) picked = true;
  }

  // Before the start: choose with left/right, 1-4 or the mouse.
  function choose(inp) {
    const me = core.mySlot();
    if (me < 0 || !ready) return;
    if (!pickSent) {
      pickSent = true;
      if (pick >= 0 && pick < FIGHTERS.length && pick !== info[me].fighter) net.send('input', { data: { pick } });
      else pick = info[me].fighter;
    }
    const dir = inp.ax > 0.5 ? 1 : inp.ax < -0.5 ? -1 : 0;
    if (!picked && dir && dir !== steerPrev) {
      pick = (pick + dir + FIGHTERS.length) % FIGHTERS.length;
      sendPick(false);
    }
    steerPrev = dir;
    if (!picked && inp.buttons & (BTN.X | BTN.A)) sendPick(true);
  }
  function clickPick(x, y) {
    if (picked || y < PICK.Y - 6 || y > PICK.Y + PICK.H) return;
    for (let i = 0; i < FIGHTERS.length; i++) {
      const x0 = pickX(view.width, i);
      if (x < x0 || x > x0 + PICK.W) continue;
      const again = i === pick;
      pick = i;
      sendPick(again);
    }
  }

  // Keys, stick and mouse → one input.
  function steer(inp, upKey) {
    const s = predictor.state;
    let { ax, ay } = inp;
    let b = inp.buttons & (BTN.A | BTN.B | BTN.X | BTN.Y);
    if (input.lastSource === 'keyboard') {
      // Diagonals at full speed; up also jumps.
      ax = Math.abs(ax) > 0.5 ? Math.sign(ax) : 0;
      ay = Math.abs(ay) > 0.5 ? Math.sign(ay) : 0;
      if (upKey) b |= BTN.X;
    }
    if (mouse.held > 0) {
      const heavy = mouse.held > HOLD_TICKS;
      if (mouse.down) mouse.held++;
      if (mouse.down || !heavy) b |= heavy ? BTN.B : BTN.A;
      if (!mouse.down) mouse.held = 0;
      mouse.left = 5;
    }
    // Aim at the cursor until the blow has started.
    if (mouse.left > 0) {
      if ((isAttack(s.act) || isCharge(s.act)) && s.t < 2 && s.act !== mouse.prev) mouse.left = 0;
      else if (mouse.held > 0 || --mouse.left > 0) {
        const up = Math.abs(mouse.dy) > Math.abs(mouse.dx) * 1.1;
        if (!isAttack(s.act) && !isCharge(s.act)) {
          ax = up ? 0 : Math.sign(mouse.dx) || s.face;
          ay = up ? Math.sign(mouse.dy) : 0;
        }
      }
    }
    mouse.prev = s.act;
    ctl.ax = ax;
    ctl.ay = ay;
    ctl.buttons = b;
    return ctl;
  }

  function aimMouse() {
    if (!scene) {
      mouse.dx = mouse.x - (view.width / 2 + predictor.state.x * (view.width / 52));
      mouse.dy = mouse.y - (view.height * 0.66 - (predictor.state.y + 1) * (view.width / 52));
      return;
    }
    const p = scene.project(predictor.state.x, predictor.state.y + 1, lab);
    if (!p) return;
    mouse.dx = mouse.x - p.x;
    mouse.dy = mouse.y - p.y;
  }

  // Sounds and dust of your own (predicted) moves.
  function ownEvents(ev) {
    const s = predictor.state;
    if (ev & (EV.JUMP | EV.AIRJUMP | EV.HOP)) {
      sfx.play('jump');
      scene?.dust(s.x, s.y, ev & EV.JUMP ? 8 : 5);
    }
    if (ev & EV.LAND) scene?.dust(s.x, s.y, 6);
    if (ev & EV.POUND) {
      sfx.play('thud');
      scene?.dust(s.x, s.y, 18);
      scene?.shake(0.3);
    }
    if (ev & EV.SWING) sfx.play('markerFar');
    if (ev & (EV.SMASH | EV.DODGE)) sfx.play('throw');
    if (ev & EV.BREAK) sfx.play('zap');
  }

  // What changed for each fighter: hits, blocks, big swings of the others.
  function watch(L) {
    const me = core.mySlot();
    for (const e of L.ents) {
      const f = info[e.slot];
      if (e.alive) {
        const d = e.pct - f.pct;
        const seen = scene?.where(e.slot);
        const x = e.slot === me || !seen ? e.x : seen.x;
        const y = e.slot === me || !seen ? e.y : seen.y;
        if (d > 0 && f.alive) {
          const power = Math.min(22, d * 0.6 + (e.pct * d) / 90);
          scene?.hit(e.slot, x, y, power, rgb(core.hex(e.slot)));
          sfx.play(power > 11 ? 'pop' : 'bump');
          f.jolt = 0.5;
          if (e.slot === me) scene?.shake(0.25 + power * 0.03);
        }
        if (e.act === ACT.BLOCK && (f.act !== ACT.BLOCK || e.t < f.t)) {
          scene?.blocked(e.slot, x, y);
          sfx.play('putt');
        }
        if (e.slot !== me && e.act !== f.act) {
          if (e.act >= ACT.H_SIDE && e.act <= ACT.A_DOWN && now() - lastHeavy > 0.12) {
            sfx.play('throw');
            lastHeavy = now();
          }
          if (e.act === ACT.POUND) scene?.dust(e.x, e.y, 14);
          if (e.act === ACT.DIZZY) sfx.play('zap');
        }
      }
      f.pct = e.pct;
      f.act = e.act;
      f.t = e.t;
      f.alive = e.alive;
    }
  }

  const predicting = () => {
    const mine = core.mine();
    return !!(mine && mine.full && predictor.ready && ready);
  };

  // Everyone's place in this frame.
  function collect(alpha, k) {
    shown.length = 0;
    const L = core.latest;
    const sample = core.sample();
    if (!sample) return;
    const me = core.mySlot();
    const pred = predicting() && L.phase !== ARCADE_PHASE.COUNTDOWN;
    const A = sample.a.state;
    const B = sample.b.state;
    const kThen = lerp(A.tick, B.tick, sample.t);
    for (const eb of B.ents) {
      const cur = core.find(L.ents, eb.slot);
      if (!eb.alive || !cur) continue;
      const own = eb.slot === me && pred;
      if (eb.slot === me && !cur.alive) continue;
      let ea = core.find(A.ents, eb.slot);
      if (!ea || !ea.alive) ea = eb;
      const q = shownPool[shown.length];
      const s = predictor.state;
      q.slot = eb.slot;
      q.fighter = info[eb.slot].fighter;
      q.hex = core.hex(eb.slot);
      q.color = rgb(q.hex);
      q.mine = eb.slot === me;
      q.safe = cur.safe;
      q.strong = cur.strong;
      q.armour = cur.armour;
      if (own) {
        q.x = predictor.get('x', alpha);
        q.y = predictor.get('y', alpha);
        q.face = s.face;
        q.act = s.act;
        q.t = predictor.prev.act === s.act && predictor.prev.t < s.t ? predictor.prev.t + alpha : Math.max(0, s.t - 1 + alpha);
        q.air = s.plat === NONE;
        q.shield = s.shield / BR.SHIELD;
        // Riding: exactly on the platform as it is drawn.
        if (s.plat !== NONE && s.plat >= S.solids.length) q.y = platY(S.plats[s.plat - S.solids.length], k);
      } else {
        q.x = lerp(ea.x, eb.x, sample.t);
        q.y = lerp(ea.y, eb.y, sample.t);
        q.face = eb.face;
        q.act = eb.act;
        q.t = ea.act === eb.act && ea.t <= eb.t ? lerp(ea.t, eb.t, sample.t) : eb.t;
        q.air = eb.plat === NONE;
        q.shield = 0.8;
        // The platforms are drawn in your present: move their riders along.
        const p = eb.plat !== NONE && eb.plat >= S.solids.length ? S.plats[eb.plat - S.solids.length] : null;
        if (p?.P && ea.plat === eb.plat) {
          q.x += platX(p, k) - platX(p, kThen);
          q.y = platY(p, k);
        }
      }
      shown.push(q);
    }
  }

  // The stage clock for drawing: your own when you play, the server's otherwise.
  function stageTick(alpha, dt) {
    const L = core.latest;
    const want = predicting() && L.phase === ARCADE_PHASE.PLAY ? predictor.get('k', alpha) : L.tick + Math.min(8, (core.now() - L.time) / TICK_MS);
    if (drawK < 0 || Math.abs(want - drawK) > 25) drawK = want;
    else {
      drawK += dt / DT;
      drawK += (want - drawK) * Math.min(1, dt * 6);
    }
    return drawK;
  }

  return {
    mount(v, netRef, c) {
      view = v;
      ctx = v.ctx;
      net = netRef;
      input = c.input;
      sfx = c.sfx;
      reduced = c.reducedMotion;
      core.mount(net, c);
      scene = view.glCanvas ? createBrawlScene(view.glCanvas, { reducedMotion: reduced }) : null;
      if (scene) scene.setStage(S);
      else view.glCanvas?.remove();
      const canvas = view.canvas;
      const move = (e) => {
        const p = view.toLogical(e.clientX, e.clientY);
        mouse.x = p.x;
        mouse.y = p.y;
      };
      const down = (e) => {
        if (e.button !== 0) return;
        move(e);
        const L = core.latest;
        if (L?.phase === ARCADE_PHASE.COUNTDOWN) clickPick(mouse.x, mouse.y);
        else if (e.pointerType !== 'touch') {
          mouse.down = true;
          mouse.held = 1;
        }
      };
      const up = () => { mouse.down = false; };
      // On touch screens the joystick lies over the canvas: listen one level up.
      const area = touch ? view.canvas.closest('.view--game') ?? canvas : canvas;
      canvas.addEventListener('pointermove', move);
      area.addEventListener('pointerdown', down);
      window.addEventListener('pointerup', up);
      window.addEventListener('blur', up);
      cleanups.push(() => {
        canvas.removeEventListener('pointermove', move);
        area.removeEventListener('pointerdown', down);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('blur', up);
      });
    },

    onSnapshot(snap) {
      const L = readSnapshot(snap.reader, snap.tick, snap.time);
      if (L.slow) applySlow(L);
      L.endsAt = endsAt;
      if (!ready) return;
      const mine = core.find(L.ents, core.mySlot());
      const alive = !!mine?.full;
      if (alive && !wasAlive) core.reset(); // just (re)appeared: no sliding across the stage
      wasAlive = alive;
      if (mine) mine.alive = alive;
      core.onSnapshot({ reader: { decoded: L }, time: snap.time });
      watch(L);
    },

    onEvent(msg) {
      const me = core.mySlot();
      switch (msg.e) {
        case 'go':
          sfx.play('go');
          say('Vechten!', S.name, '#ffe3a1', 1.2);
          break;
        case 'ko': {
          const hex = core.hex(msg.s);
          scene?.ko(msg.x, msg.y, rgb(hex));
          sfx.play('explode');
          note(msg.by >= 0 ? `${core.name(msg.by)} slaat ${core.name(msg.s)} eraf` : `${core.name(msg.s)} valt eraf`, core.hex(msg.by >= 0 ? msg.by : msg.s));
          if (msg.s === me) say(msg.out ? 'Je ligt eruit' : 'Eraf!', msg.by >= 0 ? `door ${core.name(msg.by)}` : 'zelf gevallen', hex);
          else if (msg.by === me) say('Eraf geslagen!', core.name(msg.s), '#ffe3a1', 1.3);
          break;
        }
        case 'item': {
          const q = shown.find((o) => o.slot === msg.s);
          if (q) scene?.pick(q.x, q.y, msg.i);
          sfx.play(msg.s === me ? 'star' : 'item');
          if (msg.s === me) {
            const [name, what] = itemText(msg.i);
            say(name, what, '#ffe3a1', 1.5);
          }
          break;
        }
        case 'end': sfx.play('win'); break;
        default: break;
      }
    },

    onReconnect() {
      core.reset();
      wasAlive = false;
    },

    update(dt) {
      scene?.update(dt);
      core.beep();
      for (const f of info) f.jolt = Math.max(0, f.jolt - dt);
      const upKey = input.pressed('up'); // before sample(): that clears quick taps
      const inp = input.sample();
      const L = core.latest;
      if (!L) return;
      if (L.phase === ARCADE_PHASE.COUNTDOWN) choose(inp);
      if (L.phase === ARCADE_PHASE.PLAY && predicting()) {
        aimMouse();
        const c = steer(inp, upKey);
        evs = 0;
        live = true;
        core.send(c.ax, c.ay, c.buttons, viewToAim(core.now() - INTERP_DELAY_MS));
        live = false;
        if (evs) ownEvents(evs);
      } else {
        mouse.held = mouse.left = 0;
        core.idle();
      }
    },

    render(alpha) {
      const W = view.width;
      const H = view.height;
      ctx.clearRect(0, 0, W, H);
      const L = core.latest;
      if (!L || !ready) {
        drawText(ctx, 'Plank afstoffen …', W / 2, H / 2, { color: '#ffffff', align: 'center', shadow: '#2b2028' });
        return;
      }
      const t = now();
      const dt = Math.min(0.1, lastFrame ? t - lastFrame : 0);
      lastFrame = t;
      const k = stageTick(alpha, dt);
      collect(alpha, k);
      if (scene) {
        scene.clearView();
        for (const q of shown) scene.follow(q.x, q.y);
        if (!scene.begin(W / H)) return;
        const sound = scene.stage(k, L.item);
        if (sound) sfx.play(sound);
        for (const q of shown) scene.fighter(q);
        scene.end();
        const picking = L.phase === ARCADE_PHASE.COUNTDOWN && endsAt - core.now() > 2200 && core.mySlot() >= 0; // the cards are in front
        for (const q of shown) {
          if (picking || (q.mine && L.phase === ARCADE_PHASE.PLAY)) continue;
          const p = scene.project(q.x, q.y + FIGHTERS[q.fighter].h + 0.95, lab);
          if (p) drawText(ctx, core.name(q.slot), p.x, p.y, { color: q.hex, align: 'center', scale: 0.8, shadow: '#2b2028' });
        }
      } else drawFallback(ctx, W, H, S, k, shown, L.item);

      // HUD.
      cards.length = 0;
      for (const e of L.ents) {
        const f = info[e.slot];
        f.slot = e.slot;
        f.name = core.name(e.slot);
        f.color = core.hex(e.slot);
        f.strong = e.strong;
        f.armour = e.armour;
        cards.push(f);
      }
      while (feed.length && t - feed[feed.length - 1].at > FEED_S) feed.pop();
      const me = core.mySlot();
      hud.phase = L.phase;
      hud.left = Math.max(0, (endsAt - core.now()) / 1000);
      hud.mode = mode;
      hud.me = me;
      hud.mine = core.mine();
      hud.outOfIt = me >= 0 && mode === BRAWL.MODE.LIVES && info[me].lives <= 0;
      hud.color = me >= 0 ? core.hex(me) : '#ffffff';
      hud.pick = pick;
      hud.ready = picked;
      hud.touch = touch;
      hud.banner = banner;
      hud.now = t;
      hud.stage = S;
      drawHud(ctx, W, H, hud);
    },

    unmount() {
      for (const fn of cleanups) fn();
      cleanups.length = 0;
      scene?.destroy();
      core.reset();
    },
  };
}
