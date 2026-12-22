// Luchtgevecht: the 2D overlay of one frame (name tags, sight, lock-on,
// scores, radar, status, warnings and messages), drawn with the HUD helpers.
import { DOG_RULES, DOG_MODE } from '../../../shared/games/dogfight.js';
import { ARCADE_PHASE } from '../../../shared/games/arcade.js';
import { PLANE } from '../../../shared/physics/dogfight.js';
import { groundHeight } from './terrain.js';

// Reused every frame (no allocations while drawing).
const rowPool = Array.from({ length: 8 }, () => ({ slot: 0, name: '', color: '', alive: false, me: false, kills: 0, lives: 0 }));
const rows = [];
const SIGHT = 110; // the gun sight floats this far in front of the plane
const dotPool = Array.from({ length: 8 }, () => ({ x: 0, y: 0, z: 0, color: '' }));
const dots = [];
const byKills = (a, b) => b.kills - a.kills;
const byLives = (a, b) => b.lives - a.lives || b.kills - a.kills;

function project(g, x, y, z) {
  return g.scene ? g.scene.project(x, y, z, g.scratch) : g.flat.toScreen(x, y, g.scratch);
}

// Which way to steer for an enemy out of view, in screen axes (+y = down):
// sideways and up/down as seen along the nose; behind you points down.
const arrow = { x: 0, y: 0 };
export function arrowDir(from, to, out) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const hx = Math.cos(from.h);
  const hy = Math.sin(from.h);
  const cp = Math.cos(from.pitch);
  const sp = Math.sin(from.pitch);
  const flat = dx * hx + dy * hy;
  const ahead = flat * cp + dz * sp;
  const above = dz * cp - flat * sp;
  out.x = dy * hx - dx * hy;
  out.y = Math.max(0, -ahead) - above;
  return out;
}

// g: the game's view of the moment (see client.js: overlayState).
export function drawOverlay(g, shown, fs, now) {
  const { hud, scene, view, latest, scores, feed, islands, predictor, mouse, banner, playStart, hurt } = g;
  const { nameOf, hexOf } = g;
  const me = g.mySlot();
  const mine = g.myPlane();
  // Name tags and arrows to enemies off screen.
  for (const q of shown) {
    if (!q.p.alive || (q.me && q === fs)) continue;
    const p = project(g, q.x, q.y, q.z + 6);
    const onScreen = p && p.x > 0 && p.x < view.width && p.y > 0 && p.y < view.height;
    const locked = mine?.lockTarget === q.p.slot;
    if (onScreen) hud.label(p.x, p.y, nameOf(q.p.slot), hexOf(q.p.slot), q.p.hp, q.me, locked);
    else if (fs && scene) {
      const d = arrowDir(fs, q, arrow);
      hud.edgeArrow(d.x, d.y, hexOf(q.p.slot));
    }
  }
  const playing = latest.phase === ARCADE_PHASE.PLAY;
  if (mine?.alive && fs?.me && scene) {
    const flat = Math.cos(fs.pitch) * SIGHT;
    const sp = project(g, fs.x + Math.cos(fs.h) * flat, fs.y + Math.sin(fs.h) * flat, fs.z + Math.sin(fs.pitch) * SIGHT);
    if (sp) hud.sight(sp.x, sp.y);
    if (mine.lockTarget >= 0) {
      let tq = null;
      for (const q of shown) if (q.p.slot === mine.lockTarget) tq = q;
      const tp = tq && project(g, tq.x, tq.y, tq.z);
      if (tp) hud.lock(tp.x, tp.y, mine.lockTicks / DOG_RULES.LOCK_TICKS, mine.lockTicks >= DOG_RULES.LOCK_TICKS && mine.rocketReady);
    }
  }
  if (mouse.on && mine?.alive && playing) hud.mouse(mouse.x, mouse.y);

  // Scores.
  const lives = latest.mode === DOG_MODE.LIVES;
  rows.length = 0;
  for (const p of latest.planes) {
    if (rows.length === rowPool.length) break;
    const r = rowPool[rows.length];
    const sc = scores.get(p.slot);
    r.slot = p.slot; r.name = nameOf(p.slot); r.color = hexOf(p.slot); r.alive = p.alive; r.me = p.slot === me;
    r.kills = sc?.kills ?? 0; r.lives = sc?.lives ?? 0;
    rows.push(r);
  }
  rows.sort(lives ? byLives : byKills);
  hud.scoreboard(rows, lives);
  const left = Math.max(0, latest.endsAt - now) / 1000;
  if (playing) hud.timer(`${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`);
  const nowMs = performance.now();
  while (feed.length && feed[0].until < nowMs) feed.shift();
  hud.feed(feed);

  if (fs) {
    dots.length = 0;
    for (const q of shown) {
      if (!q.p.alive || q === fs || dots.length === dotPool.length) continue;
      const d = dotPool[dots.length];
      d.x = q.x; d.y = q.y; d.z = q.z; d.color = hexOf(q.p.slot);
      dots.push(d);
    }
    hud.radar(fs, fs.h, islands, dots);
    hud.altimeter(fs.z, groundHeight(islands, fs.x, fs.y), dots);
  }
  if (mine?.alive) {
    const s = predictor.state;
    hud.status({
      hp: mine.hp, v: predictor.ready ? s.v : mine.v,
      rollReady: s.roll === 0, rollFrac: 1 - s.roll / PLANE.ROLL_TICKS,
      rocketReady: mine.rocketReady,
    });
    // The warning blinks, or stays on when motion is reduced.
    if (g.iAmLocked() && (g.reducedMotion || Math.floor(nowMs / 250) % 2 === 0)) {
      let rocket = false;
      for (const r of latest.rockets) if (r.target === me) rocket = true;
      hud.warning(rocket ? 'RAKET OP JE STAART — ROL MET SHIFT' : 'ZE HEBBEN JE IN HET VIZIER');
    }
  }
  hud.hurt(hurt);

  if (latest.phase === ARCADE_PHASE.COUNTDOWN) {
    const sub = latest.mode === DOG_MODE.KILLS ? `EERSTE TOT ${DOG_RULES.KILL_GOAL}` : lives ? `${DOG_RULES.LIVES} LEVENS` : 'MEESTE NEERGEHAALD WINT';
    hud.center(String(Math.max(1, Math.ceil(left))), sub);
  } else if (latest.phase === ARCADE_PHASE.END) hud.center('EINDE!', '');
  else if (banner && nowMs < banner.until) hud.center(banner.text, banner.sub, banner.color);
  else if (mine && !mine.alive && playing) {
    const out = lives && (scores.get(me)?.lives ?? 1) <= 0;
    hud.center(out ? 'UITGESCHAKELD' : `TERUG IN ${Math.max(1, Math.ceil(mine.respawn))}`, out ? 'je kijkt mee tot het einde' : '', '#ff5a4d');
  } else if (me < 0) hud.center('', 'JE KIJKT MEE');
  if (playing && mine?.alive && nowMs - playStart < 9000) {
    hud.hint(mouse.on ? 'Cursor opzij = sturen · cursor omhoog/omlaag = neus op/neer · klik = vuur · Shift = rol · E = raket'
      : 'W/S neus op/neer · A/D sturen · spatie vuur · Shift rol · E raket (bij lock)', 'Duiken geeft snelheid, klimmen kost snelheid');
  }
}
