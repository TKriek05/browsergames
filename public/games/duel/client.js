// Kermisknokkers (client side): your fighter is predicted with the shared
// physics, the other one is interpolated; hits, blocks, shots and rounds
// come from the server. 2D vector puppets on a fairground at dusk, with a
// camera that follows the fight. Picker before round 1 (keys, mouse, touch).
import { BTN } from '../../../shared/messages.js';
import { INTERP_DELAY_MS } from '../../../shared/constants.js';
import { DUEL, ACT, DUEL_FLAG, FIGHTERS, viewTimeToAim } from '../../../shared/games/duel.js';
import { createFighter, copyFighter, stepFighter, specialReady, STATE_KEYS } from '../../../shared/physics/duel.js';
import { PADS } from '../../../shared/pads.js';
import { createArcadeCore, ARCADE_PHASE } from '../common/arcade.js';
import { Predictor } from '../../js/core/predict.js';
import { createFx } from '../../js/core/fx.js';
import { local } from '../../js/core/storage.js';
import { isTouchDevice } from '../../js/core/input.js';
import { createStage, cameraTarget, FLOOR_Y } from './stage.js';
import { drawPuppet } from './rig.js';
import { LOOKS } from './looks.js';
import { createPose, poseFor } from './poses.js';
import { drawShot, shotTrail } from './shots.js';
import { drawPicker, pickHit, readyHit, tapIsForPicker, drawBars, drawBanner, drawHint } from './hud.js';

export const meta = {
  width: 480,
  height: 270,
  pixelated: false,
  step: DUEL.DT,
  keys: {
    up: ['ArrowUp', 'KeyW'],
    down: ['ArrowDown', 'KeyS'],
    left: ['ArrowLeft', 'KeyA'],
    right: ['ArrowRight', 'KeyD'],
    A: ['KeyJ', 'KeyZ', 'Enter'], // light
    B: ['KeyK', 'KeyX'], // heavy
    L: ['KeyL', 'KeyC'], // special
    X: ['Space'], // jump
    Y: ['ShiftLeft', 'ShiftRight'], // block
  },
  touchButtons: PADS.duel.buttons,
};

const S16 = 1 / 256;
export function decode(r, time) {
  const s = { time, phase: r.u8(), endsAt: 0, round: 0, target: 2, clock: 0, ents: [], shots: [] };
  s.endsAt = time + r.f32() * 1000;
  s.round = r.u8();
  s.target = r.u8();
  s.clock = r.f32();
  const n = r.u8();
  for (let i = 0; i < n; i++) {
    const e = { slot: r.u8(), flags: r.u8(), ack: r.u16(), fighter: r.u8(), wins: r.u8(), hp: r.u8(), combo: r.u8() };
    e.x = r.i16() * S16; e.y = r.i16() * S16; e.vx = r.i16() * S16; e.vy = r.i16() * S16;
    const af = r.u8();
    e.act = af & 127; e.face = af & 128 ? 1 : -1;
    e.t = r.u8(); e.stun = r.u8(); e.prev = r.u8(); e.hb = r.u8(); e.hbt = r.u8();
    e.hit = r.u8(); e.ch = r.u8(); e.sl = r.u8(); e.cd = r.u16(); e.once = r.u8();
    e.sh = 0;
    e.picked = (e.flags & DUEL_FLAG.PICKED) !== 0;
    e.fighter = Math.min(e.fighter, FIGHTERS.length - 1);
    s.ents.push(e);
  }
  const m = r.u8();
  for (let i = 0; i < m; i++) {
    const p = { id: r.u8(), slot: r.u8(), kind: r.u8(), x: r.i16() * S16, y: r.i16() * S16, vx: r.i16() * S16, vy: r.i16() * S16 };
    s.shots.push(p);
    for (const e of s.ents) if (e.slot === p.slot) e.sh = 1;
  }
  return s;
}

export function createGame() {
  let view, ctx, input, sfx, net, fx, stage, reduced;
  let camX = 0;
  let otherX = 0;
  let myFighter = 0;
  let banner = null;
  let lastRound = 0;
  let pick = local.get('duelFighter', -1);
  let picked = false;
  let pickSent = false;
  let navPrev = 0;
  let okPrev = true;
  const shown = {}; // slow red part of each life bar
  const pose = createPose();
  const cleanups = [];
  const touch = isTouchDevice();
  // Per-frame records, reused (render allocates nothing).
  const recs = [{ e: null, x: 0, y: 0, st: null }, { e: null, x: 0, y: 0, st: null }];
  const frame = { me: -1, alpha: 0, t: 0, n: 0 };
  const otherPool = [{ fighter: 0, color: '', picked: false }, { fighter: 0, color: '', picked: false }];
  const others = [];
  const pickView = { pick: 0, ready: false, others, myColor: '', left: 0, time: 0, watching: false };
  let touchLayer = null;
  let touchShown = true;
  let room = Infinity; // world units free right of the middle (touch buttons)
  const showTouch = (on) => {
    if (!touchLayer || touchShown === on) return;
    touchShown = on;
    touchLayer.style.visibility = on ? '' : 'hidden';
  };
  // Where the touch buttons begin; none, hidden or below the picture = all free.
  const measureRoom = (buttons) => {
    const r = buttons.getBoundingClientRect();
    const c = view.canvas.getBoundingClientRect();
    if (!r.width || !c.width || r.top >= c.bottom || r.left >= c.right) room = Infinity;
    else room = Math.max(1, (view.toLogical(r.left, r.top).x - view.width / 2) / stage.K - DUEL.HW - 0.2);
  };
  const setRec = (r, e, x, y, st) => {
    r.e = e;
    r.x = x;
    r.y = y;
    r.st = st;
  };
  const addFighter = (eb, x, y) => {
    if (frame.n >= 2) return;
    const mine = eb.slot === frame.me && predictor.ready && core.latest.phase !== ARCADE_PHASE.COUNTDOWN;
    setRec(recs[frame.n++], eb, mine ? predictor.get('x', frame.alpha) : x, mine ? predictor.get('y', frame.alpha) : y, mine ? predictor.state : eb);
  };
  const drawOneShot = (p, x, y) => {
    const sx = toScreenX(x);
    const sy = toScreenY(y);
    shotTrail(fx, p.kind, sx, sy, p.vx, reduced);
    drawShot(ctx, p.kind, sx, sy, stage.K, p.vx >= 0 ? 1 : -1, frame.t);
  };
  const predictor = new Predictor({
    create: createFighter,
    copy: copyFighter,
    step: (s, inp) => stepFighter(s, FIGHTERS[myFighter], inp.ax, inp.ay, inp.buttons, otherX),
  });
  const core = createArcadeCore({
    decode,
    predictor,
    toServer: (m, o) => { for (const k of STATE_KEYS) o[k] = m[k]; },
  });
  const now = () => performance.now() / 1000;
  const toScreenX = (x) => view.width / 2 + (x - camX) * stage.K;
  const toScreenY = (y) => FLOOR_Y - y * stage.K;

  const picking = () => {
    const L = core.latest;
    return !!L && L.phase === ARCADE_PHASE.COUNTDOWN && L.round === 1 && !L.ents.every((e) => e.picked);
  };

  function sendPick(ok) {
    net.send('input', { data: { pick, ...(ok ? { ok: 1 } : {}) } });
    local.set('duelFighter', pick);
    sfx.play(ok ? 'ready' : 'click');
    if (ok) picked = true;
  }

  // Keys and stick in the picker: left/right/up/down move, A or jump confirms.
  function choose(inp) {
    const mine = core.mine();
    if (!mine) return;
    if (!pickSent) {
      pickSent = true;
      if (!mine.picked && pick >= 0 && pick < FIGHTERS.length && pick !== mine.fighter) sendPick(false);
      else pick = mine.fighter;
    }
    // Confirmed on the server (also after a page reload): the choice is final.
    if (mine.picked) {
      picked = true;
      pick = mine.fighter;
    }
    if (picked) return;
    const dir = inp.ax > 0.5 ? 1 : inp.ax < -0.5 ? -1 : inp.ay > 0.5 ? 5 : inp.ay < -0.5 ? -5 : 0;
    if (dir && dir !== navPrev) {
      pick = (pick + dir + FIGHTERS.length) % FIGHTERS.length;
      sendPick(false);
    }
    navPrev = dir;
    const ok = (inp.buttons & (BTN.A | BTN.X)) !== 0;
    if (ok && !okPrev) sendPick(true);
    okPrev = ok;
  }

  function clickPick(x, y) {
    if (picked || !pickSent || !picking() || !core.mine()) return;
    if (readyHit(view.width, x, y)) return sendPick(true);
    const hit = pickHit(view.width, x, y);
    if (hit < 0) return;
    if (hit === pick) sendPick(true);
    else {
      pick = hit;
      sendPick(false);
    }
  }

  function burst(x10, y10, color, n, speed) {
    fx.burst(toScreenX(x10 / 10), toScreenY(y10 / 10), color, n, { speed, life: 0.4, size: 2.2, drag: 0.88 });
  }

  function drawFighter(e, x, y, st, t) {
    const F = FIGHTERS[e.fighter];
    poseFor(pose, F, st, t, x);
    const sx = toScreenX(x);
    const sy = toScreenY(y);
    // Shadow on the floor.
    ctx.fillStyle = 'rgba(30, 18, 24, 0.35)';
    ctx.beginPath();
    ctx.ellipse(sx, FLOOR_Y + 1, stage.K * (0.5 - Math.min(0.25, y * 0.08)), 3, 0, 0, Math.PI * 2);
    ctx.fill();
    drawPuppet(ctx, LOOKS[e.fighter], pose, sx, sy, stage.K, st.face, t, pose.alpha);
    // A small marker in the player's colour above the head.
    ctx.fillStyle = core.hex(e.slot);
    const my = sy - stage.K * 2.15 - (st.act === ACT.DOWN ? -stage.K * 1.3 : 0);
    ctx.beginPath();
    ctx.moveTo(sx - 4, my);
    ctx.lineTo(sx + 4, my);
    ctx.lineTo(sx, my + 5);
    ctx.fill();
    if (st.sl > 0) {
      ctx.fillStyle = 'rgba(255, 170, 210, 0.55)';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(sx + (i - 1) * 7, sy - 3 + Math.sin(t * 4 + i) * 1.5, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  return {
    mount(v, netRef, c) {
      view = v;
      ctx = v.ctx;
      net = netRef;
      input = c.input;
      sfx = c.sfx;
      reduced = c.reducedMotion;
      fx = createFx({ smooth: true, reducedMotion: reduced });
      stage = createStage(view);
      core.mount(net, c);
      const down = (e) => {
        if (e.button !== 0 || !picking() || !tapIsForPicker(e.target, view.canvas)) return;
        const p = view.toLogical(e.clientX, e.clientY);
        clickPick(p.x, p.y);
      };
      // On touch screens the joystick lies over the canvas: listen one level up.
      const area = touch ? view.canvas.closest('.view--game') ?? view.canvas : view.canvas;
      area.addEventListener('pointerdown', down);
      cleanups.push(() => area.removeEventListener('pointerdown', down));
      // The touch buttons lie over the cards: hide them while picking (a tap is then only a card).
      touchLayer = touch ? area.querySelector('.touch') : null;
      cleanups.push(() => showTouch(true));
      const buttons = touchLayer?.querySelector('.touch__buttons');
      if (buttons) {
        const ro = new ResizeObserver(() => measureRoom(buttons));
        ro.observe(buttons);
        ro.observe(view.canvas);
        cleanups.push(() => ro.disconnect());
      }
    },

    onSnapshot(snap) {
      core.onSnapshot(snap);
      const L = core.latest;
      const me = core.mySlot();
      for (const e of L.ents) {
        if (e.slot === me) myFighter = e.fighter;
        else otherX = e.x;
      }
      if (L.round !== lastRound) {
        lastRound = L.round;
        core.reset();
        for (const e of L.ents) shown[e.slot] = e.hp;
      }
    },

    onEvent(msg) {
      const me = core.mySlot();
      const t = now();
      switch (msg.e) {
        case 'go':
          sfx.play('go');
          banner = { text: 'KNOKKEN!', sub: '', color: '#ffd23e', until: t + 1 };
          break;
        case 'round':
          banner = { text: `RONDE ${msg.r}`, sub: '', color: '#ffffff', until: t + 1.6 };
          break;
        case 'hit': {
          const heavy = msg.k >= 1;
          burst(msg.x, msg.y, msg.k === 3 ? '#c9ced6' : heavy ? '#ffb627' : '#fff4c2', heavy ? 14 : 8, heavy ? 90 : 60);
          fx.text(String(msg.d), toScreenX(msg.x / 10), toScreenY(msg.y / 10) - 12, msg.s === me ? '#ff8a8a' : '#ffe14d', 1.1);
          if (msg.c >= 2) fx.text(`${msg.c} KLAPPEN`, toScreenX(msg.x / 10), toScreenY(msg.y / 10) - 26, '#ffffff', 0.9, 1.1);
          sfx.play(heavy ? 'thud' : 'hit');
          if (heavy) fx.shake(4);
          break;
        }
        case 'block':
          burst(msg.x, msg.y, '#bfe6ff', 6, 50);
          sfx.play('putt');
          break;
        case 'counter':
          sfx.play('zap');
          fx.burst(toScreenX(msg.x / 10), toScreenY(1.4), '#aee0ff', 18, { speed: 80, life: 0.5, size: 2.5 });
          if (msg.s === me) banner = { text: 'GEZIEN!', sub: 'Je glazen bol slaat terug', color: '#aee0ff', until: t + 1.1 };
          break;
        case 'heal':
          sfx.play('coin');
          if (msg.s === me) banner = { text: `+${msg.n}`, sub: 'Lekker, een oliebol', color: '#9dff8a', until: t + 1 };
          break;
        case 'shot':
          sfx.play(FIGHTERS[msg.k]?.special.shot?.grav > 0 ? 'rocket' : 'throw');
          break;
        case 'boom':
          sfx.play('explode');
          burst(msg.x, msg.y, '#ffb627', 22, 110);
          burst(msg.x, msg.y, '#ff5a5a', 10, 70);
          fx.shake(5);
          break;
        case 'clash':
          sfx.play('pop');
          burst(msg.x, msg.y, '#ffffff', 10, 70);
          break;
        case 'roundEnd': {
          const ko = msg.ko === 1;
          const who = msg.s >= 0 ? core.name(msg.s) : '';
          const text = ko ? 'KNOCK-OUT!' : msg.s >= 0 ? 'TIJD!' : 'GELIJK!';
          const sub = msg.s < 0 ? 'Niemand krijgt de ronde' : msg.s === me ? `Jij wint de ronde${msg.p ? ' zonder een tik!' : ''}` : `${who} wint de ronde`;
          banner = { text, sub, color: msg.s >= 0 ? core.hex(msg.s) : '#ffffff', until: t + 2.8 };
          sfx.play(ko ? 'explode' : 'countdown');
          if (ko) fx.shake(7);
          break;
        }
        case 'end': {
          const text = msg.s < 0 ? 'GELIJKSPEL!' : msg.s === me ? 'JIJ WINT!' : `${core.name(msg.s).toUpperCase()} WINT!`;
          banner = { text, sub: '', color: msg.s >= 0 ? core.hex(msg.s) : '#ffffff', until: t + 4 };
          sfx.play(msg.s === me ? 'win' : me >= 0 ? 'lose' : 'win');
          break;
        }
        default:
          break;
      }
    },

    onReconnect() {
      core.reset();
      pickSent = false;
    },

    update(dt) {
      fx.update(dt);
      core.beep();
      const L = core.latest;
      const inp = input.sample();
      if (!L) return;
      for (const e of L.ents) shown[e.slot] = Math.max(e.hp, (shown[e.slot] ?? e.hp) - dt * 25);
      if (picking()) {
        choose(inp);
        core.idle();
        return;
      }
      if (L.phase === ARCADE_PHASE.PLAY && core.mine() && predictor.ready) {
        core.send(inp.ax, inp.ay, inp.buttons, viewTimeToAim(core.now() - INTERP_DELAY_MS));
      } else core.idle();
    },

    render(alpha) {
      const L = core.latest;
      const t = now();
      ctx.clearRect(0, 0, view.width, view.height);
      if (!L) {
        stage.draw(ctx, 0);
        return;
      }
      const me = core.mySlot();
      const sample = core.sample();
      frame.me = me;
      frame.alpha = alpha;
      frame.t = t;
      frame.n = 0;
      core.each(sample, 'ents', 'slot', addFighter);
      if (!frame.n) for (const e of L.ents) if (frame.n < 2) setRec(recs[frame.n++], e, e.x, e.y, e);
      // Camera: the middle of the two fighters, within the fences.
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < frame.n; i++) {
        lo = Math.min(lo, recs[i].x);
        hi = Math.max(hi, recs[i].x);
      }
      const target = frame.n ? cameraTarget(lo, hi, stage.camRange, room) : 0;
      camX += (target - camX) * Math.min(1, reduced ? 1 : 0.15);
      const shakeX = fx.shakeX();
      const shakeY = fx.shakeY();
      ctx.save();
      ctx.translate(shakeX, shakeY);
      stage.draw(ctx, camX);
      // Draw the one being hit first, so the attacker stays on top.
      const first = frame.n === 2 && recs[0].st.act >= ACT.LP && recs[1].st.act < ACT.LP ? 1 : 0;
      for (let i = 0; i < frame.n; i++) {
        const r = recs[(i + first) % frame.n];
        drawFighter(r.e, r.x, r.y, r.st, t);
      }
      core.each(sample, 'shots', 'id', drawOneShot);
      fx.drawParticles(ctx);
      fx.drawTexts(ctx);
      ctx.restore();

      // --- HUD
      showTouch(!picking() || me < 0);
      if (picking()) {
        others.length = 0;
        for (const e of L.ents) {
          if (e.slot === me || others.length >= otherPool.length) continue;
          const o = otherPool[others.length];
          o.fighter = e.fighter;
          o.color = core.hex(e.slot);
          o.picked = e.picked;
          others.push(o);
        }
        pickView.pick = Math.max(0, pick);
        pickView.ready = picked;
        pickView.myColor = me >= 0 ? core.hex(me) : '#ffffff';
        pickView.left = core.secondsLeft();
        pickView.time = t;
        pickView.watching = me < 0;
        drawPicker(ctx, view.width, view.height, pickView, touch);
        return;
      }
      drawBars(ctx, view.width, L, core, shown);
      const left = core.secondsLeft();
      if (L.phase === ARCADE_PHASE.COUNTDOWN) {
        drawBanner(ctx, view.width, view.height, String(Math.max(1, Math.ceil(left))), L.round === 1 ? 'Maak je klaar …' : `Ronde ${L.round}`, '#ffffff');
      } else if (banner && t < banner.until) {
        drawBanner(ctx, view.width, view.height, banner.text, banner.sub, banner.color);
      }
      if (me < 0) drawHint(ctx, view.width, view.height, 'JE KIJKT MEE');
      else if (L.phase === ARCADE_PHASE.PLAY && predictor.ready && !specialReady(predictor.state)) {
        const F = FIGHTERS[myFighter];
        const k = 1 - predictor.state.cd / F.special.cd;
        ctx.fillStyle = 'rgba(20, 12, 30, 0.6)';
        ctx.fillRect(view.width / 2 - 30, view.height - 9, 60, 4);
        ctx.fillStyle = predictor.state.cd > 0 ? '#ffd23e' : '#a58a4a'; // dim: cooled down, but the own shot still flies
        ctx.fillRect(view.width / 2 - 30, view.height - 9, 60 * k, 4);
      }
    },

    unmount() {
      for (const f of cleanups.splice(0)) f();
      core.reset();
      fx.clear();
    },
  };
}
