// Rammelrand (client side): your fighter is predicted with the shared physics
// (also riding platforms and being pushed by water and wind), the others are
// interpolated 100 ms back. Your blow shows at once; whether it hits is up to
// the server, which looks at what you saw (the view time rides in `aim`).
// Everything on the stage, and every attack, is drawn from the tick and the
// frame data. Input: see steer.js (keys, mouse/trackpad, touch).
import { BTN } from '../../../shared/messages.js';
import { INTERP_DELAY_MS } from '../../../shared/constants.js';
import { ACT, FIGHTERS, isAttack, isSmash } from '../../../shared/games/brawl-fighters.js';
import { BRAWL_STAGES, platY } from '../../../shared/maps/brawl-stages.js';
import { DT, EV, BR, NONE, createFighter, copyFighter, stepFighter } from '../../../shared/physics/brawl.js';
import { BRAWL, ITEM, readSnapshot, viewToAim } from '../../../shared/games/brawl.js';
import { createArcadeCore, ARCADE_PHASE } from '../common/arcade.js';
import { Predictor } from '../../js/core/predict.js';
import { isTouchDevice } from '../../js/core/input.js';
import { touchArea, isGameTap } from '../../js/core/touch-area.js';
import { local } from '../../js/core/storage.js';
import { rgb } from '../../js/gl/mesh.js';
import { drawText } from '../../js/core/hudtext.js';
import { createBrawlScene } from './scene.js';
import { drawHud, drawFallback, drawCombo, drawKnock, itemText, teamPlate } from './hud.js';
import { drawCourse, roundLabel } from './course-hud.js';
import { followHazards } from './stage-cam.js';
import { CARDS_UNTIL, DONE_HIT, TEAMS, pickHit, placeOther, comboTrack } from './view.js';
import { createSteer } from './steer.js';
import { createShotStore } from './shots.js';
import { CLIENT_ROSTER } from './roster/index.js';
import { PADS } from '../../../shared/pads.js';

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
    A: ['KeyJ', 'KeyZ', 'Enter'], // attack
    B: ['KeyK', 'KeyX'], // special
    X: ['Space'], // jump
    Y: ['ShiftLeft', 'ShiftRight'], // shield / dodge / tech
    L: ['KeyL', 'KeyC'], // grab
    R: ['KeyI', 'KeyV'], // smash
  },
  touchButtons: PADS.brawl.buttons,
};

const FEED_S = 5;
const TICK_MS = DT * 1000;

export function createGame() {
  let rumble; // vibration of a controller, for your own hits
  let view, ctx, input, sfx, scene, net, reduced;
  let S = BRAWL_STAGES[0];
  let mode = BRAWL.MODE.LIVES; // the rules of this round (a course plays on lives or on time)
  let course = null; // Parcours: { round, time, plan, points } from the slow section
  let got = null; // Parcours: points per slot in the round that just ended
  let totals = null; // Parcours: course totals per slot (the 'stand' event), for the card's order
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
  let killcam = 0;
  const touch = isTouchDevice();
  const info = Array.from({ length: 8 }, () => ({ fighter: 0, team: 0, lives: 0, score: 0, pct: 0, act: 0, jolt: 0, combo: 0, comboFrom: 0, comboShow: 0, comboHits: 0, comboDmg: 0, buff: 0, alive: false, t: 0 }));
  const feed = [];
  const cards = [];
  const cleanups = [];
  const steerer = createSteer();
  const mouse = steerer.mouse;
  const lab = { x: 0, y: 0, depth: 0 };
  const shownPool = Array.from({ length: 6 }, () => ({
    slot: 0, x: 0, y: 0, face: 1, act: 0, t: 0, fighter: 0, color: null, hex: '', team: 0, teamColor: null, air: false, safe: false, buff: 0, shield: 1, mine: false, ch: 0, ll: 0, vx: 0,
  }));
  const shown = [];
  const hud = { cards, feed };
  const shots = createShotStore();
  const slotTint = []; // per slot: the colour of its shots (again after every slow section)
  const drawShot = (sh, frac, P) => scene.shot(sh, frac, P, tintOf(sh));
  const tintOf = (sh) => slotTint[sh.slot] ?? (slotTint[sh.slot] = rgb(CLIENT_ROSTER[FIGHTERS[sh.fighter]?.id]?.colors?.shot ?? core.hex(sh.slot)));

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
    course = s.course ?? null;
    mode = course ? (course.time ? BRAWL.MODE.TIME : BRAWL.MODE.LIVES) : s.mode;
    if (BRAWL_STAGES[s.stage] && (S !== BRAWL_STAGES[s.stage] || !ready)) {
      S = BRAWL_STAGES[s.stage];
      scene?.setStage(S);
      shots.clear(); // Parcours: nothing of the last stage flies on here
      for (const f of info) f.comboShow = f.comboHits = 0; // nor its combo counters
      core.reset();
    }
    s.rows.forEach((row, i) => {
      Object.assign(info[row.slot], row);
      info[row.slot].cpts = course ? course.points[i] : 0;
    });
    slotTint.length = 0;
    ready = true;
  }

  function sendPick(ok) {
    net.send('input', { data: { pick, ...(ok ? { ok: 1 } : {}) } });
    local.set('brawlFighter', pick);
    sfx.play(ok ? 'ready' : 'click');
    if (ok) picked = true;
  }

  // Before the start: choose with left/right or the mouse.
  function choose(inp) {
    const me = core.mySlot();
    if (me < 0 || !ready || course?.round > 0) return; // a course keeps its fighters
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
  const cardsUp = () => core.latest?.phase === ARCADE_PHASE.COUNTDOWN && core.mySlot() >= 0 && !(course?.round > 0) && endsAt - core.now() > CARDS_UNTIL * 1000;
  function clickPick(x, y) {
    if (picked || !pickSent || !cardsUp()) return;
    const hit = pickHit(view.width, x, y);
    if (hit === DONE_HIT) sendPick(true);
    else if (hit >= 0 && hit !== pick) {
      pick = hit;
      sendPick(false);
    }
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
    if (ev & EV.DASH) scene?.dust(s.x, s.y, 7);
    if (ev & EV.POUND) {
      sfx.play('thud');
      scene?.dust(s.x, s.y, 18);
      scene?.shake(0.3);
    }
    if (ev & EV.TECH) {
      sfx.play('putt');
      scene?.tech(s.x, s.y);
    }
    if (ev & EV.SWING) sfx.play('markerFar');
    if (ev & (EV.SMASH | EV.DODGE | EV.THROW)) sfx.play('throw');
    if (ev & EV.SPECIAL) sfx.play('zap');
    if (ev & EV.GRAB) sfx.play('click');
    if (ev & EV.BREAK) sfx.play('zap');
  }

  // What changed for each fighter: hits, blocks, big swings of the others.
  function watch(L) {
    const me = core.mySlot();
    const t = now();
    for (const e of L.ents) {
      const f = info[e.slot];
      if (e.alive) {
        const d = e.pct - f.pct;
        const seen = scene?.where(e.slot);
        const x = e.slot === me || !seen ? e.x : seen.x;
        const y = e.slot === me || !seen ? e.y : seen.y;
        if (d > 0 && f.alive) {
          const power = Math.min(22, d * 0.6 + (e.pct * d) / 90);
          scene?.hit(e.slot, x, y, power, rgb(core.hex(e.slot)), attackerOf(L, e));
          sfx.play(power > 11 ? 'pop' : 'bump');
          f.jolt = 0.5;
          if (e.slot === me) {
            scene?.shake(0.25 + power * 0.03);
            rumble?.(power > 11 ? 'hit' : 'bump');
          }
        }
        if (e.act === ACT.BLOCK && (f.act !== ACT.BLOCK || e.t < f.t)) {
          scene?.blocked(e.slot, x, y);
          sfx.play('putt');
        }
        if (e.slot !== me && e.act !== f.act) {
          if ((isSmash(e.act) || (e.act >= ACT.NSPEC && e.act <= ACT.DSPEC)) && t - lastHeavy > 0.12) {
            sfx.play('throw');
            lastHeavy = t;
          }
          if (e.act === ACT.POUND || e.act === ACT.DOWN) scene?.dust(e.x, e.y, 14);
          if (e.act === ACT.TECH) scene?.tech(e.x, e.y);
          if (e.act === ACT.DIZZY) sfx.play('zap');
        }
      }
      comboTrack(f, e, t);
      f.pct = e.pct;
      f.act = e.act;
      f.t = e.t;
      f.buff = e.buff;
      f.alive = e.alive;
    }
  }

  // Who probably landed that blow: the nearest one in an attack (only for the effect).
  function attackerOf(L, v) {
    let best = -1;
    let bestD = 6;
    for (const o of L.ents) {
      if (o === v || !o.alive || !isAttack(o.act)) continue;
      const d = Math.abs(o.x - v.x) + Math.abs(o.y - v.y);
      if (d < bestD) {
        bestD = d;
        best = o.slot;
      }
    }
    return best;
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
      q.team = info[eb.slot].team;
      q.teamColor = q.team ? rgb(TEAMS[q.team].hex) : null;
      q.mine = eb.slot === me;
      q.safe = cur.safe;
      q.buff = cur.buff;
      if (own) {
        q.x = predictor.get('x', alpha);
        q.y = predictor.get('y', alpha);
        q.face = s.face;
        q.act = s.act;
        q.t = predictor.prev.act === s.act && predictor.prev.t < s.t ? predictor.prev.t + alpha : Math.max(0, s.t - 1 + alpha);
        q.air = s.plat === NONE;
        q.shield = s.shield / BR.SHIELD;
        q.ch = s.ch / BR.CHARGE_MAX;
        q.hitConfirm = s.hit > 0;
        q.ll = s.ll;
        q.vx = s.vx;
        // Riding: exactly on the platform as it is drawn.
        if (s.plat !== NONE && s.plat >= S.solids.length) q.y = platY(S.plats[s.plat - S.solids.length], k);
      } else {
        placeOther(q, ea, eb, sample.t);
        q.air = eb.plat === NONE;
        q.shield = 0.8;
        // Charging is not on the wire: a smash standing still on its charge tick glows.
        const m = isSmash(q.act) ? FIGHTERS[q.fighter].moves[q.act] : null;
        q.ch = m && Math.round(q.t) === m.charge ? 0.6 : 0;
        q.ll = 6;
        q.vx = 0;
        q.hitConfirm = false;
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

  // "3 hits · 34%" over whoever is in a combo (and a moment after it ends).
  function comboLabels(t) {
    for (const q of shown) {
      const f = info[q.slot];
      const kb = q.act === ACT.HURT ? scene.knock(q.slot) : null;
      if (kb) {
        const c = scene.project(q.x, q.y + FIGHTERS[q.fighter].h * 0.5, lab);
        if (c) drawKnock(ctx, c.x, c.y, kb.vx, kb.vy, Math.min(1, kb.kbT * 3), q.hex);
      }
      if (t > f.comboShow || f.comboHits < 2) continue;
      const p = scene.project(q.x, q.y + FIGHTERS[q.fighter].h + 2.4, lab);
      if (p) drawCombo(ctx, p.x, p.y, f.comboHits, f.comboDmg, Math.min(1, (f.comboShow - t) * 2.5), reduced);
    }
  }

  return {
    mount(v, netRef, c) {
      view = v;
      ctx = v.ctx;
      net = netRef;
      input = c.input;
      sfx = c.sfx;
      rumble = c.rumble;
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
        if (e.button !== 0 || !isGameTap(e.target, canvas)) return;
        move(e);
        const L = core.latest;
        if (L?.phase === ARCADE_PHASE.COUNTDOWN) clickPick(mouse.x, mouse.y);
        else if (e.pointerType !== 'touch') steerer.press(e.altKey);
      };
      const up = () => steerer.release();
      // On touch screens the joystick lies over the canvas: listen one level up.
      const area = touch ? touchArea(canvas) : canvas;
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
      shots.apply(L, FIGHTERS);
      watch(L);
    },

    onEvent(msg) {
      const me = core.mySlot();
      switch (msg.e) {
        case 'go':
          sfx.play('go');
          got = totals = null;
          say('Vechten!', me >= 0 && info[me].team ? `Team ${TEAMS[info[me].team].name}` : course ? `${S.name} · ${roundLabel(course)}` : S.name, '#ffe3a1', 1.2);
          break;
        case 'roundEnd': // Parcours: a stage is done
          got = new Map((msg.rows ?? []).map((r) => [r.s, r.p]));
          sfx.play('win');
          break;
        case 'stand': // Parcours: the totals behind the card, once a second while it is up
          totals = new Map(msg.rows.map((r) => [r.s, r]));
          got = new Map(msg.rows.map((r) => [r.s, r.p]));
          break;
        case 'ko': {
          const hex = core.hex(msg.s);
          scene?.ko(msg.x, msg.y, rgb(hex));
          if (msg.fin) {
            scene?.killcam(msg.x, msg.y); // the deciding blow: slow motion (just a flash with reduced motion)
            killcam = now() + 1.6;
          }
          sfx.play('explode');
          note(msg.by >= 0 ? `${core.name(msg.by)} slaat ${core.name(msg.s)} eraf` : `${core.name(msg.s)} valt eraf`, core.hex(msg.by >= 0 ? msg.by : msg.s));
          if (msg.s === me) rumble?.('boom');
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
        case 'boom':
          scene?.boom(msg.x, msg.y, msg.s === 1);
          sfx.play('explode');
          break;
        case 'reflect': sfx.play('putt'); break;
        case 'luck': if (msg.v > 0) note(`${core.name(msg.s)}: geluksslag!`, core.hex(msg.s)); break;
        case 'end':
          if (msg.rows) got = new Map(msg.rows.map((r) => [r.s, r.p]));
          sfx.play('win');
          break;
        default: break;
      }
    },

    onReconnect() {
      core.reset();
      shots.clear();
      wasAlive = false;
    },

    update(dt) {
      scene?.update(dt);
      core.beep();
      for (const f of info) f.jolt = Math.max(0, f.jolt - dt);
      const upKey = input.pressed('up'); // held, or tapped since the last sample (steer.js finds the press)
      const inp = input.sample();
      const L = core.latest;
      if (!L) return;
      if (L.phase === ARCADE_PHASE.COUNTDOWN) choose(inp);
      if (L.phase === ARCADE_PHASE.PLAY && predicting()) {
        aimMouse();
        const c = steerer.steer(inp, upKey, input.lastSource === 'keyboard', predictor.state);
        evs = 0;
        live = true;
        core.send(c.ax, c.ay, c.buttons, viewToAim(core.now() - INTERP_DELAY_MS));
        live = false;
        if (evs) ownEvents(evs);
      } else {
        steerer.reset();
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
        if (shown.length) followHazards(scene, S, k);
        if (!scene.begin(W / H)) return;
        const sound = scene.stage(k, L.item);
        if (sound) sfx.play(sound);
        for (const q of shown) scene.fighter(q);
        shots.each(k, S, FIGHTERS, drawShot);
        scene.end();
        const fl = scene.flash();
        if (fl > 0) {
          ctx.fillStyle = `rgba(255, 250, 236, ${Math.min(0.7, fl)})`;
          ctx.fillRect(0, 0, W, H);
        }
        const picking = cardsUp(); // the cards are in front
        for (const q of shown) {
          if (picking || (q.mine && L.phase === ARCADE_PHASE.PLAY)) continue;
          const p = scene.project(q.x, q.y + FIGHTERS[q.fighter].h + 0.95, lab);
          if (!p) continue;
          if (q.team) teamPlate(ctx, `${TEAMS[q.team].name[0]} · ${core.name(q.slot)}`, p.x, p.y, q.team);
          else drawText(ctx, core.name(q.slot), p.x, p.y, { color: q.hex, align: 'center', scale: 0.8, shadow: '#2b2028' });
        }
      } else drawFallback(ctx, W, H, S, k, shown, L.item, (fn) => shots.each(k, S, FIGHTERS, fn), (slot) => core.hex(slot));

      // HUD.
      cards.length = 0;
      for (const e of L.ents) {
        const f = info[e.slot];
        f.slot = e.slot;
        f.name = core.name(e.slot);
        f.color = core.hex(e.slot);
        f.buff = e.buff;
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
      hud.calm = reduced;
      hud.team = me >= 0 ? info[me].team : 0;
      hud.pick = pick;
      hud.ready = picked;
      hud.touch = touch;
      hud.banner = banner;
      hud.now = t;
      hud.stage = S;
      hud.killcam = t < killcam;
      hud.course = course;
      hud.got = got;
      hud.totals = totals;
      hud.noPick = course?.round > 0;
      drawHud(ctx, W, H, hud);
      drawCourse(ctx, W, H, hud);
      if (scene && !cardsUp()) comboLabels(t);
    },

    unmount() {
      killcam = 0;
      shots.clear();
      for (const fn of cleanups) fn();
      cleanups.length = 0;
      scene?.destroy();
      core.reset();
    },
  };
}
