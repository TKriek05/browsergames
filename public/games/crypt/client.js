// Krochtkruipers (client side): your hero is predicted with the shared
// physics, everything else is interpolated. Aim with the mouse or the right
// stick; without them you aim at the nearest monster by yourself. Classes and
// upgrades are chosen on cards (keys, mouse, touch or phone).
import { BTN } from '../../../shared/messages.js';
import { INTERP_DELAY_MS } from '../../../shared/constants.js';
import { CRYPT, CLASSES, FOES, FOE, FOE_FLAG, FOE_STATE, HERO_FLAG as F, SHOT, UPGRADES, ZONE, packAim, unpackFoe } from '../../../shared/games/crypt.js';
import { buildRoom, isBossRoom, ROOM_W, ROOM_H } from '../../../shared/maps/crypt-rooms.js';
import { createRunner, copyRunner, stepRunner, clearLine, STATE_KEYS } from '../../../shared/physics/crypt.js';
import { PADS } from '../../../shared/pads.js';
import { createArcadeCore, ARCADE_PHASE } from '../common/arcade.js';
import { Predictor } from '../../js/core/predict.js';
import { createFx } from '../../js/core/fx.js';
import { local } from '../../js/core/storage.js';
import { isTouchDevice } from '../../js/core/input.js';
import { touchArea, isGameTap } from '../../js/core/touch-area.js';
import { createWorld } from './world.js';
import { drawHero, drawFoe, drawHelper, drawShot, drawZone } from './actors.js';
import { drawCards, cardHit, readyHit, drawPanel, drawProgress, drawBossBar, drawBanner, drawHint, drawPointer } from './hud.js';

export const meta = {
  width: 480,
  height: 270,
  pixelated: false,
  step: CRYPT.DT,
  keys: {
    up: ['ArrowUp', 'KeyW'],
    down: ['ArrowDown', 'KeyS'],
    left: ['ArrowLeft', 'KeyA'],
    right: ['ArrowRight', 'KeyD'],
    A: ['KeyJ', 'Enter'], // attack
    B: ['KeyQ', 'KeyK'], // first skill
    X: ['KeyE', 'KeyL'], // second skill
    Y: ['Space', 'ShiftLeft'], // dodge
  },
  touchButtons: PADS.crypt.buttons,
};

const MOUSE_IDLE_MS = 4000; // after this the keyboard aims by itself again
const CARD_LOCK_S = 0.6; // still clicking from the fight: no choice yet
const TOUCH_ZOOM = 1.25; // a phone is small: come closer
const HUD_TOP = 40; // the picture may scroll this far under the panels
const SOUND = ['throw', 'shoot', 'throw', 'marker', 'pop', 'gun'];
const SOUND_FAR = ['markerFar', 'markerFar', 'markerFar', 'markerFar', 'markerFar', 'gunFar'];
const BOOM = ['#ff9a3e', '#ff8a5a', '#e9ecd8', '#a0e1ff', '#c79bff']; // per kind of boom

// Does the mouse aim? Once it moved it keeps aiming, also when it rests with a button
// held or while Q/E fire a skill. Only an attack from the keyboard or a controller
// (no mouse button down) after MOUSE_IDLE_MS of rest hands aiming back to the auto-aim.
export function mouseAims(mouse, buttons, t) {
  if (mouse.left || mouse.right) return true;
  if (buttons & BTN.A && t - mouse.at >= MOUSE_IDLE_MS) mouse.on = false;
  return mouse.on;
}

export function decode(r, time) {
  const s = { time, phase: r.u8(), endsAt: time + r.f32() * 1000, seed: r.u32(), depth: r.u8(), rooms: r.u8(), wave: 0, waves: 0, dark: false, ents: [], foes: [], shots: [], helpers: [], zones: [] };
  const wv = r.u8();
  s.wave = wv >> 4;
  s.waves = wv & 15;
  s.dark = r.u8() === 1;
  const n = r.u8();
  for (let i = 0; i < n; i++) {
    const e = { slot: r.u8(), flags: r.u8(), ack: r.u16(), cls: Math.min(r.u8(), CLASSES.length - 1), hp: r.u16(), max: r.u16() };
    e.x = r.u16() / 64; e.y = r.u16() / 64; e.dx = r.i8(); e.dy = r.i8();
    e.dash = r.u8(); e.cd = r.u8(); e.cdMax = r.u8(); e.spd = r.u8(); e.prev = r.u8();
    e.aim = (r.u8() / 256) * Math.PI * 2; e.swing = r.u8(); e.cd1 = r.u8() / 255; e.cd2 = r.u8() / 255; e.revive = r.u8() / 255;
    e.offer = null;
    e.ups = null;
    s.ents.push(e);
  }
  const mask = [];
  for (let b = 0; b < CRYPT.MAX_FOES; b += 8) mask.push(r.u8());
  for (let slot = 0; slot < CRYPT.MAX_FOES; slot++) {
    if (!(mask[slot >> 3] & (1 << (slot & 7)))) continue;
    const f = unpackFoe(r.u32(), { key: 0, type: 0, state: 0, x: 0, y: 0, hp: 0, flags: 0 });
    f.type = Math.min(f.type, FOES.length - 1);
    f.hp = r.u8() / 255;
    f.flags = r.u8();
    f.key = slot * 4 + (f.flags >> 6);
    s.foes.push(f);
  }
  for (let i = r.u8(); i > 0; i--) {
    const id = r.u8();
    const v = r.u32();
    s.shots.push({ id, kind: v & 15, x: ((v >>> 4) & 16383) / 16, y: (v >>> 18) / 16 });
  }
  for (let i = r.u8(); i > 0; i--) {
    const id = r.u8();
    const k = r.u8();
    s.helpers.push({ id, kind: k & 15, slot: k >> 4, x: r.u16() / 16, y: r.u16() / 16, hp: r.u8() / 255 });
  }
  for (let i = r.u8(); i > 0; i--) s.zones.push({ id: r.u8(), kind: r.u8(), r: r.u8(), k: r.u8() / 255, x: r.u16() / 16, y: r.u16() / 16 });
  if (s.phase === ARCADE_PHASE.ROUND_END) {
    for (const e of s.ents) {
      e.offer = [r.u8(), r.u8(), r.u8()].filter((u) => u < UPGRADES.length);
      e.ups = [];
      for (let i = 0; i < 8; i++) {
        const v = r.u8();
        e.ups.push(v & 15, v >> 4);
      }
    }
  }
  return s;
}

export function createGame() {
  let rumble; // vibration of a controller, for your own hits
  let view, ctx, input, sfx, net, fx, world, reduced;
  let map = null;
  let roomKey = '';
  let cam = { x: 0, y: 0, set: false };
  let banner = null;
  let pick = local.get('cryptClass', -1);
  let done = false;
  let asked = false; // told the server about my remembered class
  let navPrev = 0;
  let okPrev = true;
  let cardsSince = 0; // when the cards came up (0 = not there)
  let myAim = 0;
  let localCd = 0;
  let rateUps = 0; // Vlugge handen: only for the timing of my own swing
  let hitSoundAt = 0;
  let myHp = 0;
  let touchLayer = null;
  let touchShown = true;
  let touchRoom = 0; // logical px at the right that the touch buttons cover
  const touch = isTouchDevice();
  const zoom = touch ? TOUCH_ZOOM : 1; // of the room, not of the HUD
  const mouse = { x: 0, y: 0, at: -1e9, on: false, left: false, right: false };
  const cleanups = [];
  const heroes = new Map(); // slot → { swing, last, x, y, moving, shown, rec }
  const foes = new Map(); // key → { hp, hit, x, y, left, walk, type, seen }
  const lamps = [];
  const cards = { mode: 'class', pick: 0, done: false, left: 0, color: '#fff', offer: [], ups: [], mate: null, watching: false, touch, time: 0 };
  const mate = { cls: 0, color: '', done: false };
  const now = () => performance.now() / 1000;

  const predictor = new Predictor({
    create: createRunner,
    copy: copyRunner,
    step: (s, inp) => { if (map) stepRunner(s, inp.ax, inp.ay, inp.buttons, map.tiles); },
  });
  const core = createArcadeCore({
    decode,
    predictor,
    toServer: (m, o) => { for (const k of STATE_KEYS) o[k] = m[k]; },
  });

  // Which cards are up: 'class', 'loot' or null.
  function cardMode() {
    const L = core.latest;
    if (!L) return null;
    if (L.phase === ARCADE_PHASE.ROUND_END) return 'loot';
    if (L.phase === ARCADE_PHASE.COUNTDOWN && L.depth === 0 && !L.ents.every((e) => e.flags & F.PICKED)) return 'class';
    return null;
  }
  const count = (mode) => (mode === 'class' ? CLASSES.length : core.mine()?.offer?.length ?? 0);

  function send(ok) {
    if (cardMode() === 'class') {
      net.send('input', { data: { pick, ...(ok ? { ok: 1 } : {}) } });
      local.set('cryptClass', pick);
      sfx.play(ok ? 'ready' : 'click');
      if (ok) done = true;
    } else if (ok) {
      net.send('input', { data: { pick } });
      sfx.play('coin');
      done = true;
    } else sfx.play('click');
  }

  // Keys, stick and phone on the cards.
  function choose(inp, mode) {
    const mine = core.mine();
    if (!mine) return;
    if (!cardsSince) {
      cardsSince = now();
      done = false;
      asked = false;
      okPrev = true;
      if (mode === 'loot') pick = Math.min(1, count(mode) - 1);
    }
    if (mode === 'class' && !asked) {
      asked = true;
      if (mode === 'class') pick = local.get('cryptClass', -1);
      if (mine.flags & F.PICKED || pick < 0 || pick >= CLASSES.length) pick = mine.cls;
      else if (pick !== mine.cls) send(false);
    }
    if (mine.flags & (mode === 'class' ? F.PICKED : F.CHOSEN)) {
      done = true;
      if (mode === 'class') pick = mine.cls;
    }
    const n = count(mode);
    if (done || !n) return;
    const dir = inp.ax > 0.5 ? 1 : inp.ax < -0.5 ? -1 : mode === 'class' && Math.abs(inp.ay) > 0.5 ? 3 : 0;
    if (dir && dir !== navPrev) {
      pick = (pick + dir + n) % n;
      send(false);
    }
    navPrev = dir;
    const ok = (inp.buttons & BTN.A) !== 0;
    if (ok && !okPrev && now() - cardsSince > CARD_LOCK_S) send(true);
    okPrev = ok;
  }

  function tapCards(x, y) {
    const mode = cardMode();
    if (!mode || done || !cardsSince || now() - cardsSince < CARD_LOCK_S || !core.mine()) return;
    if (mode === 'class' && readyHit(view.width, x, y)) {
      send(true);
      return;
    }
    const hit = cardHit(mode, count(mode), view.width, x, y);
    if (hit < 0) return;
    const again = hit === pick;
    pick = hit;
    send(mode === 'loot' || again);
  }

  function chooseAim(inp) {
    const s = predictor.state;
    if (Math.hypot(inp.rx, inp.ry) > 0.3) return Math.atan2(inp.ry, inp.rx);
    if (mouseAims(mouse, inp.buttons, performance.now())) return Math.atan2(mouse.y / zoom + cam.y - (s.y - 6), mouse.x / zoom + cam.x - s.x);
    let best = null;
    let bestD = CRYPT.AUTO_AIM_R;
    for (const f of core.latest.foes) {
      const d = Math.hypot(f.x - s.x, f.y - s.y) - FOES[f.type].r;
      if (d < bestD && clearLine(map.tiles, s.x, s.y, f.x, f.y)) { bestD = d; best = f; }
    }
    return best ? Math.atan2(best.y - s.y, best.x - s.x) : Math.atan2(s.dy, s.dx);
  }

  const heroOf = (slot) => {
    let h = heroes.get(slot);
    if (!h) heroes.set(slot, (h = { swing: 0, last: -1, x: 0, y: 0, moving: 0, shown: 1, rec: { cls: 0, aim: 0, moving: false, color: '', swing: 0, whirl: false, fury: false, dash: false, down: false, revive: 0 } }));
    return h;
  };

  // What changed since the last snapshot: hits, deaths, swings.
  function compare(L) {
    const t = now();
    let hits = 0;
    for (const f of L.foes) {
      let m = foes.get(f.key);
      if (!m) foes.set(f.key, (m = { hp: f.hp, hit: 0, x: f.x, y: f.y, left: false, walk: 0, type: f.type, seen: 0 }));
      if (f.hp < m.hp - 0.004 && !(f.flags & FOE_FLAG.ROT && m.hp - f.hp < 0.03)) {
        m.hit = 1;
        hits++;
        fx.burst(f.x, f.y - 8, '#ffe9c0', 4, { speed: 60, life: 0.25, size: 2 });
      }
      m.hp = f.hp;
      m.seen = L.time;
    }
    for (const [key, m] of foes) {
      if (m.seen === L.time) continue;
      foes.delete(key);
      if (L.phase !== ARCADE_PHASE.PLAY && L.phase !== ARCADE_PHASE.END && L.phase !== ARCADE_PHASE.ROUND_END) continue;
      hits++;
      fx.burst(m.x, m.y - 6, m.type === FOE.BAAS ? '#ffd23e' : '#cfc6b0', m.type === FOE.BAAS ? 60 : 11, { speed: m.type === FOE.BAAS ? 150 : 75, life: 0.5, size: 3 });
    }
    if (hits && t - hitSoundAt > 0.09) {
      hitSoundAt = t;
      sfx.play('thud');
    }
    const me = core.mySlot();
    for (const e of L.ents) {
      const h = heroOf(e.slot);
      // A real blow, not the slow drain of the dark.
      if (e.slot === me) {
        if (myHp - e.hp > e.max * 0.03) rumble?.('hit');
        myHp = e.hp;
      }
      if (h.last >= 0 && e.swing !== h.last && e.slot !== me) {
        h.swing = 1;
        sfx.play(SOUND_FAR[e.cls]);
      }
      h.last = e.swing;
      if (e.slot === me && e.ups) rateUps = e.ups[2];
    }
  }

  function setRoom(L) {
    const key = `${L.seed}:${L.depth}:${L.rooms}`;
    if (key === roomKey) return;
    roomKey = key;
    const boss = isBossRoom(L.depth, L.rooms);
    map = buildRoom(L.seed, L.depth, boss);
    world.setRoom(map, L.depth, boss);
    foes.clear();
    fx.clear();
    cam.set = false;
    core.buffer.clear();
    core.buffer.push(L.time, L);
    predictor.reset();
    const mine = core.mine();
    if (mine) predictor.reconcile(mine, mine.ack);
  }

  function follow(x, y) {
    // On touch screens the picture may slide on, so the buttons never cover you.
    const w = view.width / zoom;
    const h = view.height / zoom;
    const free = touchRoom / zoom;
    const top = HUD_TOP / zoom;
    const tx = Math.max(0, Math.min(ROOM_W - w + free, x - (w - free) / 2));
    const ty = Math.max(-top, Math.min(ROOM_H - h, y - (h + top) / 2));
    const k = cam.set && !reduced ? 0.14 : 1;
    cam.x += (tx - cam.x) * k;
    cam.y += (ty - cam.y) * k;
    cam.set = true;
  }

  const showTouch = (on) => {
    if (!touchLayer || touchShown === on) return;
    touchShown = on;
    touchLayer.style.visibility = on ? '' : 'hidden';
  };
  const measure = (buttons) => {
    const r = buttons.getBoundingClientRect();
    const c = view.canvas.getBoundingClientRect();
    touchRoom = !r.width || !c.width || r.top >= c.bottom || r.left >= c.right ? 0 : Math.min(view.width * 0.4, view.width - view.toLogical(r.left, r.top).x);
  };

  const sortByY = (a, b) => a.y - b.y;
  const draws = []; // everything that stands, back to front
  let drawN = 0;
  const addDraw = (kind, x, y, ref) => {
    const d = (draws[drawN] ??= { kind: 0, x: 0, y: 0, ref: null });
    drawN++;
    d.kind = kind;
    d.x = x;
    d.y = y;
    d.ref = ref;
  };
  const lamp = (x, y, r) => lamps.push(x, y, r);

  return {
    mount(v, netRef, c) {
      view = v;
      ctx = v.ctx;
      net = netRef;
      input = c.input;
      sfx = c.sfx;
      rumble = c.rumble;
      reduced = c.reducedMotion;
      fx = createFx({ smooth: true, reducedMotion: reduced, max: 320 });
      world = createWorld(view);
      core.mount(net, c);
      const { canvas } = view;
      canvas.classList.add('game-canvas--aim');
      const move = (e) => {
        if (e.pointerType === 'touch') return;
        const p = view.toLogical(e.clientX, e.clientY);
        mouse.x = p.x;
        mouse.y = p.y;
        mouse.at = performance.now();
        mouse.on = true;
      };
      const down = (e) => {
        move(e);
        if (cardMode()) {
          if (e.button !== 0 || !isGameTap(e.target, canvas)) return;
          const p = view.toLogical(e.clientX, e.clientY);
          tapCards(p.x, p.y);
        } else if (e.pointerType !== 'touch' && e.target === canvas) {
          if (e.button === 0) mouse.left = true;
          if (e.button === 2) mouse.right = true;
        }
      };
      const up = (e) => {
        if (e.button === 0 || e.type === 'pointercancel') mouse.left = false;
        if (e.button === 2 || e.type === 'pointercancel') mouse.right = false;
      };
      const blur = () => { mouse.left = mouse.right = false; };
      const menu = (e) => e.preventDefault();
      const area = touch ? touchArea(canvas) : canvas;
      const on = (el, type, fn) => {
        el.addEventListener(type, fn);
        cleanups.push(() => el.removeEventListener(type, fn));
      };
      on(canvas, 'pointermove', move);
      on(area, 'pointerdown', down);
      on(window, 'pointerup', up);
      on(window, 'pointercancel', up);
      on(window, 'blur', blur);
      on(canvas, 'contextmenu', menu);
      touchLayer = touch ? area.querySelector('.touch') : null;
      cleanups.push(() => showTouch(true));
      const buttons = touchLayer?.querySelector('.touch__buttons');
      if (buttons) {
        const ro = new ResizeObserver(() => measure(buttons));
        ro.observe(buttons);
        ro.observe(canvas);
        cleanups.push(() => ro.disconnect());
      }
    },

    onSnapshot(snap) {
      const L = core.onSnapshot(snap);
      setRoom(L);
      compare(L);
    },

    onEvent(msg) {
      const t = now();
      const me = core.mySlot();
      switch (msg.e) {
        case 'go': sfx.play('go'); break;
        case 'wave':
          if (msg.m > 1 && msg.n > 1) banner = { text: msg.n === msg.m ? 'LAATSTE GOLF' : `GOLF ${msg.n}`, sub: '', color: '#ffd23e', until: t + 1.1 };
          else if (msg.m === 1) banner = { text: 'DE KELDERKONING', sub: 'Blijf uit de rode kringen', color: '#d79bff', until: t + 2 };
          sfx.play('beat');
          break;
        case 'boom':
          fx.burst(msg.x, msg.y - 4, BOOM[msg.k] ?? BOOM[0], msg.k === 3 || msg.k === 4 ? 34 : 22, { speed: msg.r * 3.4, life: 0.42, size: 4, drag: 0.86 });
          if (msg.k !== 3 && msg.k !== 4) fx.shake(4);
          sfx.play(msg.k === 3 ? 'spin' : msg.k === 4 ? 'boost' : msg.k === 2 ? 'pop' : 'explode');
          break;
        case 'slam':
          fx.burst(msg.x, msg.y, '#b9b0a2', 18, { speed: msg.r * 2.6, life: 0.4, size: 3.4, drag: 0.86 });
          fx.shake(5);
          sfx.play('explode');
          break;
        case 'roar':
          banner = { text: 'HULP, KOM OP!', sub: 'De Kelderkoning roept zijn volk', color: '#ff5a4d', until: t + 1.5 };
          sfx.play('zap');
          break;
        case 'heart': if (msg.s === me) sfx.play('coin'); break;
        case 'down':
          banner = msg.s === me
            ? { text: 'JE LIGT NEER', sub: 'Je maat kan je oprapen', color: '#ff5a4d', until: t + 2 }
            : { text: `${core.name(msg.s).toUpperCase()} LIGT NEER`, sub: 'Ga ernaast staan om op te rapen', color: '#ff5a4d', until: t + 2 };
          sfx.play('lose');
          if (msg.s === me) rumble?.('boom');
          break;
        case 'up':
          banner = { text: msg.s === me ? 'WEER OP DE BEEN' : 'OPGERAAPT', sub: '', color: '#9dff8a', until: t + 1.2 };
          sfx.play('join');
          break;
        case 'dark':
          banner = { text: 'HET DUISTER DRINGT OP', sub: 'Maak het af, het kost nu leven', color: '#ff5a4d', until: t + 2.5 };
          sfx.play('zap');
          break;
        case 'roundEnd': sfx.play('star'); break;
        case 'end':
          banner = msg.won ? { text: 'DE KROCHT IS VRIJ!', sub: 'De Kelderkoning is verslagen', color: '#ffd23e', until: t + 6 } : { text: 'HET DUISTER WINT', sub: 'Volgende keer beter', color: '#ff5a4d', until: t + 6 };
          sfx.play(msg.won ? 'win' : 'lose');
          break;
        default: break;
      }
    },

    onReconnect() {
      core.reset();
      roomKey = '';
      cardsSince = 0;
    },

    update(dt) {
      fx.update(dt);
      const inp = input.sample();
      const L = core.latest;
      for (const h of heroes.values()) h.swing = Math.max(0, h.swing - dt * 6);
      for (const m of foes.values()) m.hit = Math.max(0, m.hit - dt * 7);
      localCd = Math.max(0, localCd - dt);
      if (!L || !map) return;
      const mode = cardMode();
      if (mode) {
        choose(inp, mode);
        core.idle();
        return;
      }
      cardsSince = 0;
      core.beep();
      const mine = core.mine();
      if (L.phase !== ARCADE_PHASE.PLAY || !mine || !predictor.ready) {
        core.idle();
        return;
      }
      myAim = chooseAim(inp);
      const buttons = inp.buttons | (mouse.left ? BTN.A : 0) | (mouse.right ? BTN.B : 0);
      core.send(inp.ax, inp.ay, buttons, packAim(myAim, core.now() - INTERP_DELAY_MS));
      if (buttons & BTN.A && localCd <= 0 && !(mine.flags & F.DOWN)) {
        const rate = (1 + 0.12 * rateUps) * (mine.flags & F.FURY ? 1.5 : 1);
        localCd = CLASSES[mine.cls].basic.cd / 30 / rate;
        heroOf(mine.slot).swing = 1;
        sfx.play(SOUND[mine.cls]);
      }
    },

    render(alpha) {
      const L = core.latest;
      const t = now();
      ctx.fillStyle = '#0d0c14';
      ctx.fillRect(0, 0, view.width, view.height);
      if (!L || !map) return;
      const me = core.mySlot();
      const sample = core.sample();
      const anim = reduced ? 0 : t;
      drawN = 0;
      lamps.length = 0;
      let mineX = 0;
      let mineY = 0;
      let n = 0;
      core.each(sample, 'ents', 'slot', (e, x, y) => {
        const h = heroOf(e.slot);
        if (e.slot === me && predictor.ready) {
          x = predictor.get('x', alpha);
          y = predictor.get('y', alpha);
        }
        const step = Math.hypot(x - h.x, y - h.y);
        h.moving = h.moving * 0.7 + (step > 0.15 && step < 30 ? 0.3 : 0);
        h.x = x;
        h.y = y;
        if (me < 0 || e.slot === me) { mineX += x; mineY += y; n++; }
        addDraw(0, x, y, e);
        lamp(x, y - 6, e.flags & F.DOWN ? 60 : 125);
      });
      if (n) follow(mineX / n, mineY / n);
      ctx.save();
      ctx.scale(zoom, zoom);
      ctx.translate(fx.shakeX() - cam.x, fx.shakeY() - cam.y);
      world.draw(ctx);
      world.flames(ctx, t, reduced);
      core.each(sample, 'zones', 'id', (z, x, y) => {
        drawZone(ctx, z.kind, x, y, z.r, z.k, anim);
        if (z.kind !== ZONE.HEART) lamp(x, y, z.r * 1.5);
      });
      core.each(sample, 'foes', 'key', (f, x, y) => {
        addDraw(1, x, y, f);
        if (f.type === FOE.BAAS) lamp(x, y - 20, 90); // his candles
      });
      core.each(sample, 'helpers', 'id', (h, x, y) => { addDraw(2, x, y, h); lamp(x, y, 55); });
      const list = draws.slice(0, drawN).sort(sortByY);
      for (const d of list) {
        if (d.kind === 0) this.hero(d, L, me, t);
        else if (d.kind === 1) this.foe(d, t);
        else drawHelper(ctx, d.ref.kind, d.x, d.y, d.ref.hp, core.hex(d.ref.slot), anim, d.ref.x < (sample.a.state.helpers.find((q) => q.id === d.ref.id)?.x ?? d.ref.x) - 0.1);
      }
      core.each(sample, 'shots', 'id', (p, x, y) => {
        const q = sample.a.state.shots.find((o) => o.id === p.id);
        const a = q && q !== p ? Math.atan2(p.y - q.y, p.x - q.x) : 0;
        if (q) drawShot(ctx, p.kind, x, y, a, anim);
        if (p.kind === SHOT.FIREBALL || p.kind === SHOT.BOSS) lamp(x, y, p.kind === SHOT.BOSS ? 26 : 60);
      });
      fx.drawParticles(ctx);
      ctx.restore();
      world.darkness(ctx, zoom, cam.x, cam.y, lamps, lamps.length, L.dark ? 1 : 0, t, reduced);
      this.hud(L, me, t);
    },

    hero(d, L, me, t) {
      const e = d.ref;
      const h = heroOf(e.slot);
      const o = h.rec;
      const mine = e.slot === me && predictor.ready;
      o.cls = e.cls;
      o.aim = mine && L.phase === ARCADE_PHASE.PLAY ? myAim : e.aim;
      o.moving = h.moving > 0.2;
      o.color = core.hex(e.slot);
      o.swing = h.swing;
      o.whirl = (e.flags & F.WHIRL) !== 0;
      o.fury = (e.flags & F.FURY) !== 0;
      o.dash = (mine ? predictor.state.dash : e.dash) > 0;
      o.down = (e.flags & F.DOWN) !== 0;
      o.revive = e.revive;
      drawHero(ctx, d.x, d.y, o, reduced ? 0 : t); // reduced motion: no shaking, spinning or pulsing
    },

    foe(d, t) {
      const f = d.ref;
      const m = foes.get(f.key);
      const o = m ?? { left: false, hit: 0, walk: 0 };
      if (m) {
        const dx = d.x - m.x;
        m.walk += Math.abs(dx) + Math.abs(d.y - m.y);
        if (Math.abs(dx) > 0.12) m.left = dx < 0;
        m.x = d.x;
        m.y = d.y;
      }
      foeRec.type = f.type;
      foeRec.state = f.state;
      foeRec.left = o.left;
      foeRec.hit = o.hit;
      foeRec.walk = o.walk;
      foeRec.rot = (f.flags & FOE_FLAG.ROT) !== 0;
      foeRec.angry = (f.flags & FOE_FLAG.ANGRY) !== 0;
      drawFoe(ctx, d.x, d.y, foeRec, reduced ? 0 : t);
      if (f.hp < 0.99 && f.type !== FOE.BAAS && f.state !== FOE_STATE.SPAWN) {
        const w = f.type === FOE.STEENLOMP ? 22 : 13;
        const y = d.y - (f.type === FOE.STEENLOMP ? 31 : 25);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.fillRect(d.x - w / 2, y, w, 2.6);
        ctx.fillStyle = '#ff6a5a';
        ctx.fillRect(d.x - w / 2 + 0.5, y + 0.5, (w - 1) * f.hp, 1.6);
      }
    },

    hud(L, me, t) {
      const mode = cardMode();
      showTouch(!mode || me < 0);
      view.canvas.classList.toggle('game-canvas--aim', !mode);
      const mine = core.mine();
      if (mode) {
        const other = L.ents.find((e) => e.slot !== me);
        const flag = mode === 'class' ? F.PICKED : F.CHOSEN;
        cards.mode = mode;
        cards.pick = pick;
        cards.done = done;
        cards.left = core.secondsLeft();
        cards.color = me >= 0 ? core.hex(me) : '#ffffff';
        cards.offer = mine?.offer ?? [];
        cards.ups = mine?.ups ?? [];
        cards.watching = !mine;
        cards.time = t;
        cards.mate = null;
        if (other) {
          mate.cls = other.cls;
          mate.color = core.hex(other.slot);
          mate.done = (other.flags & flag) !== 0;
          cards.mate = mate;
        }
        drawCards(ctx, view.width, view.height, cards);
        return;
      }
      let side = -1;
      for (let pass = 0; pass < 2; pass++) {
        for (const e of L.ents) {
          if ((pass === 0) !== (e.slot === me || (me < 0 && e === L.ents[0]))) continue;
          const h = heroOf(e.slot);
          h.shown = Math.max(e.hp / e.max, h.shown - 0.006);
          panel.name = core.name(e.slot);
          panel.color = core.hex(e.slot);
          panel.cls = e.cls;
          panel.hp = e.hp;
          panel.max = e.max;
          panel.cd1 = e.cd1;
          panel.cd2 = e.cd2;
          const s = e.slot === me && predictor.ready ? predictor.state : e;
          panel.dash = s.cdMax ? s.cd / s.cdMax : 0;
          panel.down = (e.flags & F.DOWN) !== 0;
          drawPanel(ctx, view.width, panel, side, h.shown, e.slot === me && !touch ? KEYS : null, touch ? 1.18 : 1);
          side = 1;
        }
      }
      drawProgress(ctx, view.width, L.depth, L.rooms, L.wave, L.waves, world.theme.name, L.foes.length);
      const boss = L.foes.find((f) => f.type === FOE.BAAS);
      if (boss) drawBossBar(ctx, view.width, boss.hp, touch ? 134 : 170);
      for (const e of L.ents) {
        if (e.slot === me || me < 0) continue;
        const h = heroOf(e.slot);
        drawPointer(ctx, view.width, view.height, (h.x - cam.x) * zoom, (h.y - cam.y) * zoom, core.hex(e.slot));
      }
      if (L.phase === ARCADE_PHASE.COUNTDOWN) {
        drawBanner(ctx, view.width, view.height, String(Math.max(1, Math.ceil(core.secondsLeft()))), `Kamer ${L.depth + 1} van ${L.rooms}: ${world.theme.name}`, '#ffffff');
      } else if (banner && t < banner.until) drawBanner(ctx, view.width, view.height, banner.text, banner.sub, banner.color);
      if (me < 0) drawHint(ctx, view.width, view.height, 'JE KIJKT MEE');
      else if (mine && mine.flags & F.DOWN && L.phase === ARCADE_PHASE.PLAY) drawHint(ctx, view.width, view.height, 'Je ligt neer. Wacht op je maat', '#ff8a7a');
      else if (mine && L.phase === ARCADE_PHASE.PLAY && (mouse.on || mouse.left || mouse.right)) crosshair(ctx, mouse.x, mouse.y, core.hex(me));
    },

    unmount() {
      for (const f of cleanups.splice(0)) f();
      core.reset();
      fx.clear();
      foes.clear();
      heroes.clear();
    },
  };
}

const KEYS = ['Q', 'E'];
const foeRec = { type: 0, state: 0, left: false, hit: 0, walk: 0, rot: false, angry: false };
const panel = { name: '', color: '', cls: 0, hp: 0, max: 1, cd1: 0, cd2: 0, dash: 0, down: false };

function crosshair(ctx, x, y, color) {
  for (const [w, c] of [[3, '#12101a'], [1.4, color]]) {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.moveTo(x - 9, y);
    ctx.lineTo(x - 3, y);
    ctx.moveTo(x + 3, y);
    ctx.lineTo(x + 9, y);
    ctx.moveTo(x, y - 9);
    ctx.lineTo(x, y - 3);
    ctx.moveTo(x, y + 3);
    ctx.lineTo(x, y + 9);
    ctx.stroke();
  }
}
