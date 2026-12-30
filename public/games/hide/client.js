// Verstoppertje (client side). One seeker walks through the house in first
// person and pokes props; the others are props among identical decoys and
// see themselves from behind (third person). What a seeker's client gets
// never says which prop is a player (see server/games/hide-view.js); a
// hider's client also gets the hider list and draws rings and names.
//
// Controls: WASD (or ↑/↓ + A/D), look with the mouse (click: pointer lock;
// drag works too) or ←/→ and R/F. Seeker: click / space = poke, Shift = run.
// Hider: Q/E or 1-9 = disguise, space / click = take (or leave) a prop's
// place, Shift = wobble on purpose (a point, but the seeker sees it).
import { PLAYER_COLORS } from '../../../shared/constants.js';
import { BTN, C2S } from '../../../shared/messages.js';
import { ByteWriter, encodeInput, quantizeAxis } from '../../../shared/binary.js';
import { HD, HIDE_PHASE as PH, HIDER_MODE as MODE, NO_SPOT, PROP_TYPES, stepMover, rayProp, nearestSpot, wrapAngle } from '../../../shared/games/hide.js';
import { HIDE_MAPS } from '../../../shared/maps/hide-maps.js';
import { Predictor } from '../../js/core/predict.js';
import { SnapshotBuffer, lerp } from '../../js/core/interp.js';
import { isTouchDevice, PAD_LOOK_SENS } from '../../js/core/input.js';
import { createControls } from '../paintball/controls.js';
import { createHideScene } from './scene.js';
import { createHideHud, createFallback2D } from './hud.js';
import { decode, createTable } from './net.js';
import { drawOverlay, phaseBanner } from './overlay.js';

export { meta } from './meta.js';

const KEY_TURN = 2.4;
const KEY_TILT = 1.3;
const PAD_TURN = 3.2;
const LOOK_EVERY_MS = 150;
const BANNER_S = 2.2;
const MOUSE_HINT_S = 6; // how long the mouse hint may cover the other hints
const SECRET_TYPE_HOLD_MS = 600; // show our own disguise choice until the server has it

export function createGame() {
  let rumble; // vibration of a controller, for your own hits
  let net, input, sfx, session, view, scene, hud, flat, map, reduced, controls;
  let latest = null;
  let yaw = 0;
  let pitch = -0.15;
  let sentPitch = 0;
  let lookAt = 0;
  let ctl = 'none'; // what we send input for: 'seek' (walking), 'ghost' (roaming hider), 'shove' (push our prop), 'none'
  let ctlSpot = -1;
  let prevA = false;
  let prevY = false;
  let prevX = false;
  const prevKeys = new Map();
  let pokeCd = 0;
  let myType = 0;
  let myTypeAt = 0;
  let banner = null;
  let lastFrame = 0;
  let walk = 0;
  let lastRound = -1;
  let lastPhase = -1;
  let aimTarget = -1;
  let takeTarget = -1;
  const buffer = new SnapshotBuffer();
  const writer = new ByteWriter(16);
  const inp = { ax: 0, ay: 0, buttons: 0, aim: 0 };
  const server = { x: 0, y: 0 };
  let table = null;
  let hideTotal = 20;
  let taken = new Uint8Array(0);
  let checked = new Uint8Array(0); // props the seeker poked before (public)
  let hintFrom = 0;

  const predictor = new Predictor({
    create: () => ({ x: 0, y: 0 }),
    copy: (d, s) => { d.x = s.x; d.y = s.y; },
    step: (st, i) => stepFor(st, i),
    smoothKeys: ['x', 'y'],
  });
  function stepFor(st, i) {
    const t = table?.t;
    if (!t) return;
    if (ctl === 'seek') stepMover(st, i.ax, i.ay, i.buttons & BTN.Y ? HD.RUN_SPEED : HD.SEEK_SPEED, HD.DT, map, HD.SEEK_R, t, -1, HD.SEEK_PROP_R);
    else if (ctl === 'ghost') stepMover(st, i.ax, i.ay, HD.GHOST_SPEED, HD.DT, map, HD.GHOST_R);
    // 'shove': the server moves our prop like a haunting push; nothing to predict.
  }

  const mySlot = () => {
    const me = session?.myPlayer;
    return me && me.role === 'player' ? me.slot : -1;
  };
  const playerOf = (slot) => session?.room?.players.find((p) => p.slot === slot) ?? null;
  const hex = (slot) => PLAYER_COLORS[playerOf(slot)?.color ?? slot % PLAYER_COLORS.length].hex;
  const nameOf = (slot) => playerOf(slot)?.name ?? '?';
  const nowS = () => performance.now() / 1000;
  const myHider = () => latest?.hiders?.find((h) => h.slot === mySlot()) ?? null;
  const amSeeker = () => !!latest && latest.seeker === mySlot() && mySlot() >= 0;
  const secondsLeft = () => (latest ? Math.max(0, (latest.endsAt - net.serverNow()) / 1000) : 0);
  const say = (text, sub = '', color = '#ffffff', s = BANNER_S) => { banner = { text, sub, color, until: nowS() + s }; };

  // What do we control right now? Changing it restarts the prediction.
  function updateControl() {
    let next = 'none';
    let spot = -1;
    const h = myHider();
    if (latest && amSeeker() && latest.phase === PH.SEEK) next = 'seek';
    else if (h && h.mode === MODE.ROAM && latest.phase === PH.HIDE) next = 'ghost';
    else if (h && h.mode === MODE.SET && latest.phase === PH.SEEK) {
      next = 'shove';
      spot = h.spot;
    }
    if (next !== ctl || spot !== ctlSpot) {
      ctl = next;
      ctlSpot = spot;
      predictor.reset();
    }
  }

  function serverStateOf(s) {
    if (ctl === 'seek') {
      server.x = s.sx;
      server.y = s.sy;
      return s.sack;
    }
    const h = s.hiders?.find((q) => q.slot === mySlot());
    if (!h) return -1;
    const t = table.t;
    server.x = h.mode === MODE.ROAM || h.spot >= t.count ? h.x : t.x[h.spot];
    server.y = h.mode === MODE.ROAM || h.spot >= t.count ? h.y : t.y[h.spot];
    return h.ack;
  }

  function send(ax, ay, buttons) {
    inp.ax = quantizeAxis(ax);
    inp.ay = quantizeAxis(ay);
    inp.buttons = buttons;
    inp.aim = wrapAngle(yaw);
    const seq = predictor.apply(inp);
    net.sendBinary(encodeInput(writer, seq, inp));
  }

  function setType(type) {
    const h = myHider();
    if (!h || h.mode !== MODE.ROAM) return;
    myType = type;
    myTypeAt = performance.now();
    net.send(C2S.INPUT, { data: { d: myType } });
    sfx.play('click');
  }

  // The next / previous kind that exists in this round.
  function cycleType(dir) {
    const n = PROP_TYPES.length;
    let i = myType;
    do i = (i + dir + n) % n; while (!table.kinds[i] && i !== myType);
    setType(i);
  }

  // Space / click / TIK.
  function primary() {
    const h = myHider();
    if (amSeeker() && latest.phase === PH.SEEK) {
      if (pokeCd > 0) return;
      pokeCd = HD.POKE_COOLDOWN;
      if (aimTarget < 0) {
        sfx.play('click');
        say('', 'Niets binnen bereik: loop dichterbij', '#ffffff', 1.2);
        return;
      }
      if (table.t.found[aimTarget]) {
        sfx.play('click');
        return;
      }
      net.send(C2S.INPUT, { data: { k: aimTarget, a: Math.round(wrapAngle(yaw) * 1000) / 1000 } });
      sfx.play('thud');
      return;
    }
    if (h && latest.phase === PH.HIDE && h.mode !== MODE.FOUND) {
      if (h.mode === MODE.ROAM && takeTarget < 0) {
        sfx.play('error');
        say('', 'Geen voorwerp in de buurt', '#ffffff', 1.4);
        return;
      }
      net.send(C2S.INPUT, { data: h.mode === MODE.ROAM ? { s: 1, k: takeTarget } : { s: 1 } });
      sfx.play(h.mode === MODE.ROAM ? 'plop' : 'click');
    }
  }

  function edge(action) {
    const on = input.pressed(action);
    const was = prevKeys.get(action) ?? false;
    prevKeys.set(action, on);
    return on && !was;
  }

  return {
    mount(v, netRef, ctx) {
      view = v;
      net = netRef;
      input = ctx.input;
      sfx = ctx.sfx;
      rumble = ctx.rumble;
      session = ctx.session;
      reduced = ctx.reducedMotion;
      map = HIDE_MAPS[ctx.start.settings.map] ?? HIDE_MAPS.huis;
      hideTotal = ctx.start.settings.hide ?? 20;
      table = createTable(map);
      hud = createHideHud(view);
      scene = view.glCanvas ? createHideScene(view.glCanvas, { map, reducedMotion: reduced }) : null;
      if (!scene) {
        view.glCanvas?.remove();
        flat = createFallback2D(view, map);
      }
      view.canvas.style.touchAction = 'none';
      controls = createControls(view.canvas, isTouchDevice());
    },

    onSnapshot(snap) {
      const s = decode(snap.reader, snap.time);
      latest = s;
      buffer.push(s.time, s);
      if (table.sync(s)) {
        scene?.clearRound();
        taken = new Uint8Array(table.t.count);
        checked = new Uint8Array(table.t.count);
      }
      taken.fill(0);
      if (s.hiders) for (const h of s.hiders) if (h.spot !== NO_SPOT && h.spot < taken.length) taken[h.spot] = 1;
      if (s.round !== lastRound) {
        lastRound = s.round;
        const me = mySlot();
        if (s.seeker === me) {
          const sp = map.seekerSpawn;
          yaw = sp.yaw;
          pitch = -0.1;
        } else {
          yaw = Math.atan2(map.height / 2 - map.hiderSpawn.y, map.width / 2 - map.hiderSpawn.x);
          pitch = -0.25;
        }
      }
      const h = s.hiders?.find((q) => q.slot === mySlot());
      if (h && performance.now() - myTypeAt > SECRET_TYPE_HOLD_MS) myType = h.type;
      if (s.phase !== lastPhase) {
        const b = phaseBanner(s.phase, lastPhase, s.seeker, mySlot(), nameOf);
        if (b) {
          if (b.text) say(b.text, b.sub, b.color, b.s);
          sfx.play('go');
        }
        lastPhase = s.phase;
        hintFrom = nowS();
      }
      updateControl();
      if (ctl !== 'none') {
        const ack = serverStateOf(s);
        if (ack >= 0) predictor.reconcile(server, ack);
      }
    },

    onEvent(msg) {
      const t = table?.t;
      switch (msg.e) {
        case 'wob':
          if (t && msg.k < t.count) {
            scene?.wobble(msg.k);
            sfx.play('bump');
          }
          break;
        case 'poke': {
          if (!t || msg.k >= t.count) break;
          scene?.puff(t.sx[msg.k], t.sy[msg.k], PROP_TYPES[t.type[msg.k]].h, msg.r === 1, '#f4d06a');
          const me = mySlot();
          const mine = myHider();
          if (msg.r === 1) {
            sfx.play('coin');
            if (mine && mine.spot === msg.k) {
              say('GEVONDEN!', 'Je kijkt nu mee met de zoeker', '#ff8a6a', 3);
              sfx.play('lose');
              rumble?.('hit');
            } else if (latest?.seeker === me) say('GEVONDEN!', `+5 punten`, '#9fe08a', 1.6);
            else say('', 'Er is iemand gevonden!', '#ffffff', 1.6);
          } else {
            sfx.play('error');
            checked[msg.k] = 1;
            if (latest?.seeker === me) say('MIS!', `Gewoon een ${PROP_TYPES[t.type[msg.k]].name} · ${msg.s ? `-${msg.s} s` : 'al geprobeerd'}`, '#ff8a6a', 1.4);
          }
          break;
        }
        case 'reveal':
          sfx.play(msg.all ? 'win' : 'star');
          say(msg.all ? 'IEDEREEN GEVONDEN!' : msg.gone ? 'RONDE VOORBIJ' : 'TIJD OM!', 'Kijk waar iedereen zat', '#f4d06a', 4);
          break;
        case 'end':
          sfx.play('win');
          break;
        default:
          break;
      }
    },

    onReconnect() {
      buffer.clear();
      predictor.reset();
      lastPhase = -1;
    },

    update(dt) {
      scene?.update(dt);
      table?.glide(dt);
      pokeCd = Math.max(0, pokeCd - dt);
      if (!latest) return;
      // Game-specific keys first: sample() forgets taps shorter than a tick.
      const turn = (input.pressed('turnRight') ? 1 : 0) - (input.pressed('turnLeft') ? 1 : 0);
      const tilt = (input.pressed('lookUp') ? 1 : 0) - (input.pressed('lookDown') ? 1 : 0);
      if (edge('next')) cycleType(1);
      if (edge('prev')) cycleType(-1);
      for (let i = 0; i < 9; i++) if (edge(`type${i}`)) setType(i);
      // Looking around: mouse / touch (controls), arrows, R/F, right stick.
      const s = input.sample();
      const look = input.takeLook(); // phone look pad
      yaw = wrapAngle(yaw + controls.take() + look.x * PAD_LOOK_SENS);
      pitch = Math.max(-HD.MAX_PITCH, Math.min(HD.MAX_PITCH, pitch + controls.takePitch() - look.y * PAD_LOOK_SENS));
      yaw = wrapAngle(yaw + turn * KEY_TURN * dt + s.rx * PAD_TURN * dt);
      pitch = Math.max(-HD.MAX_PITCH, Math.min(HD.MAX_PITCH, pitch + tilt * KEY_TILT * dt - s.ry * KEY_TILT * dt));

      const a = (s.buttons & BTN.A) !== 0;
      if (controls.takeClick() || (a && !prevA)) primary();
      prevA = a;
      const h = myHider();
      const y = (s.buttons & BTN.Y) !== 0;
      if (y && !prevY && h && h.mode === MODE.SET && latest.phase === PH.SEEK) net.send(C2S.INPUT, { data: { w: 1 } });
      prevY = y;
      const x = (s.buttons & BTN.X) !== 0;
      if (x && !prevX) cycleType(1);
      prevX = x;

      // The seeker tells the others where they look (up/down).
      if (amSeeker() && Math.abs(pitch - sentPitch) > 0.05 && performance.now() - lookAt > LOOK_EVERY_MS) {
        net.send(C2S.INPUT, { data: { p: Math.round(pitch * 100) / 100 } });
        sentPitch = pitch;
        lookAt = performance.now();
      }

      if (ctl === 'none' || !predictor.ready) {
        predictor.idle();
        return;
      }
      // WASD relative to the camera.
      const fwd = -s.ay;
      const side = s.ax;
      const c = Math.cos(yaw);
      const sn = Math.sin(yaw);
      let wx = c * fwd - sn * side;
      let wy = sn * fwd + c * side;
      const len = Math.hypot(wx, wy);
      if (len > 1) {
        wx /= len;
        wy /= len;
      }
      send(wx, wy, s.buttons & BTN.Y);
    },

    render() {
      hud.clear();
      const frameNow = performance.now();
      const dt = lastFrame ? Math.min(0.1, (frameNow - lastFrame) / 1000) : 0;
      lastFrame = frameNow;
      const look = input.takeLook(); // phone look pad
      yaw = wrapAngle(yaw + controls.take() + look.x * PAD_LOOK_SENS);
      pitch = Math.max(-HD.MAX_PITCH, Math.min(HD.MAX_PITCH, pitch + controls.takePitch() - look.y * PAD_LOOK_SENS));
      const L = latest;
      const t = table?.t;
      if (!L || !t) {
        scene?.begin({ mode: 'overview' });
        scene?.endWorld();
        return;
      }
      const me = mySlot();
      const seeker = amSeeker();
      const mine = myHider();
      const left = secondsLeft();
      if (seeker && L.phase === PH.HIDE) {
        // Eyes shut: nothing of the world is drawn at all.
        hud.blind(left, hideTotal);
        return;
      }
      const sample = buffer.sample(net.serverNow());
      const sa = sample?.a.state ?? L;
      const sb = sample?.b.state ?? L;
      const st = sample?.t ?? 0;
      const sx = lerp(sa.sx, sb.sx, st);
      const sy = lerp(sa.sy, sb.sy, st);
      const syaw = sa.syaw + wrapAngle(sb.syaw - sa.syaw) * Math.min(1, st);
      const ready = ctl !== 'none' && predictor.ready;
      const px = ready ? predictor.get('x', 1) : ctl === 'seek' ? L.sx : mine?.x ?? sx;
      const py = ready ? predictor.get('y', 1) : ctl === 'seek' ? L.sy : mine?.y ?? sy;

      // Camera.
      let cam;
      if (L.phase === PH.END || (me < 0 && L.phase === PH.HIDE)) cam = { mode: 'overview' };
      else if (seeker) cam = { mode: 'first', x: px, y: py, yaw, pitch };
      else if (mine && mine.mode !== MODE.FOUND) {
        const ox = mine.mode === MODE.SET ? t.sx[mine.spot] : px;
        const oy = mine.mode === MODE.SET ? t.sy[mine.spot] : py;
        cam = { mode: 'third', x: ox, y: oy, yaw, pitch };
      } else if (L.seeker !== 255 && L.phase !== PH.HIDE) cam = { mode: 'third', x: sx, y: sy, yaw: syaw, pitch: -0.25 };
      else cam = { mode: 'overview' };

      // What the seeker points at; what a roaming hider could take.
      aimTarget = seeker && L.phase === PH.SEEK ? rayProp(t, map, px, py, HD.EYE, yaw, pitch, HD.POKE_RANGE) : -1;
      takeTarget = mine && mine.mode === MODE.ROAM && L.phase === PH.HIDE ? nearestSpot(t, px, py, HD.SNAP_DIST, taken, myType, true) : -1;

      const own = mine && mine.mode === MODE.SET ? mine.spot : -1;
      if (scene) {
        if (!scene.begin(cam)) return;
      } else flat.begin();

      // Props (our own sliding prop at its predicted place).
      for (let k = 0; k < t.count; k++) {
        const x = t.sx[k];
        const y = t.sy[k];
        const flash = k === aimTarget ? 0.32 : k === takeTarget ? 0.28 : 0;
        if (scene) scene.prop(k, t.type[k], x, y, t.yaw[k], reduced ? 0 : t.hop[k], k !== own && scene.inTheWay(x, y, t.r[k], PROP_TYPES[t.type[k]].h) ? 0.25 : 1, flash);
        else flat.prop(t.type[k], x, y, flash > 0);
      }
      // Found props: public, a ring in the colour of who was found.
      for (const p of L.players) {
        if (p.found && p.spot < t.count) (scene ?? flat).ring(t.sx[p.spot], t.sy[p.spot], t.r[p.spot] + 2.5, hex(p.slot));
      }
      // Hiders (only in the hiders' view): rings under props, ghosts while roaming.
      const labels = [];
      if (sb.hiders) {
        for (const h of sb.hiders) {
          const color = hex(h.slot);
          const isMe = h.slot === me;
          if (h.mode === MODE.ROAM) {
            const ha = sa.hiders?.find((q) => q.slot === h.slot) ?? h;
            const gx = isMe && ready ? px : lerp(ha.x, h.x, st);
            const gy = isMe && ready ? py : lerp(ha.y, h.y, st);
            const type = isMe ? myType : h.type;
            if (scene) {
              scene.prop(-1, type, gx, gy, 0, 0.5, 0.55);
              scene.ring(gx, gy, PROP_TYPES[type].r + 2, color);
            } else flat.ring(gx, gy, color);
            labels.push([gx, gy, PROP_TYPES[type].h + 3, isMe ? 'jij' : nameOf(h.slot), color]);
          } else if (h.spot < t.count && h.mode === MODE.SET) {
            const gx = t.sx[h.spot];
            const gy = t.sy[h.spot];
            (scene ?? flat).ring(gx, gy, t.r[h.spot] + 2, color);
            labels.push([gx, gy, PROP_TYPES[t.type[h.spot]].h + 3, isMe ? 'jij' : nameOf(h.slot), color]);
          }
        }
      }
      // The seeker figure (not for the seeker themself).
      if (!seeker && L.seeker !== 255 && L.phase !== PH.HIDE) {
        walk += Math.hypot(sb.sx - sa.sx, sb.sy - sa.sy) * dt * 0.8;
        if (scene) scene.seeker(sx, sy, syaw, hex(L.seeker), walk);
        else flat.person(sx, sy, syaw, hex(L.seeker));
        labels.push([sx, sy, 22, nameOf(L.seeker), hex(L.seeker)]);
      } else if (L.phase === PH.HIDE && !seeker && L.seeker !== 255 && scene) {
        scene.seeker(sx, sy, syaw, hex(L.seeker), 0); // counting by the wall
      }
      scene?.endWorld();

      // --- HUD ---
      drawOverlay(hud, {
        L, t, me, seeker, mine, left, labels, scene, aimTarget, takeTarget, myType, kinds: table.kinds, checked, banner,
        hex, nameOf, mouseHint: !controls.locked && !controls.lockFailed && !isTouchDevice(),
        hintFirst: nowS() - hintFrom < MOUSE_HINT_S,
      });
    },

    unmount() {
      controls?.destroy();
      scene?.destroy();
      buffer.clear();
    },
  };
}
