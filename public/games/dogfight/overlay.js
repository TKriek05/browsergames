// Luchtgevecht: the 2D overlay of one frame (name tags, sight, lock-on,
// scores, radar, status, warnings and messages), drawn with the HUD helpers.
import { DOG_RULES, DOG_MODE } from '../../../shared/games/dogfight.js';
import { ARCADE_PHASE } from '../../../shared/games/arcade.js';
import { PLANE } from '../../../shared/physics/dogfight.js';

// g: the game's view of the moment (see client.js: overlayState).
export function drawOverlay(g, shown, fs, now) {
  const { hud, scene, flat, view, latest, scores, feed, islands, predictor, mouse, banner, playStart, scratch, hurt } = g;
  const { nameOf, hexOf } = g;
  const me = g.mySlot();
  const mine = g.myPlane();
  const project = (x, y, h) => (scene ? scene.project(x, y, h, scratch) : flat.toScreen(x, y, scratch));
  // Name tags and arrows to enemies off screen.
  for (const q of shown) {
    if (!q.p.alive || (q.me && q === fs)) continue;
    const p = project(q.x, q.y, 6);
    const onScreen = p && p.x > 0 && p.x < view.width && p.y > 0 && p.y < view.height;
    const locked = mine?.lockTarget === q.p.slot;
    if (onScreen) hud.label(p.x, p.y, nameOf(q.p.slot), hexOf(q.p.slot), q.p.hp, q.me, locked);
    else if (fs && scene) {
      const dx = q.x - fs.x;
      const dy = q.y - fs.y;
      const fx = Math.cos(fs.h);
      const fy = Math.sin(fs.h);
      hud.edgeArrow(dx * -fy + dy * fx, -(dx * fx + dy * fy), hexOf(q.p.slot));
    }
  }
  const playing = latest.phase === ARCADE_PHASE.PLAY;
  if (mine?.alive && fs?.me && scene) {
    const sp = project(fs.x + Math.cos(fs.h) * 110, fs.y + Math.sin(fs.h) * 110, 0);
    if (sp) hud.sight(sp.x, sp.y);
    if (mine.lockTarget >= 0) {
      const tq = shown.find((q) => q.p.slot === mine.lockTarget);
      const tp = tq && project(tq.x, tq.y, 0);
      if (tp) hud.lock(tp.x, tp.y, mine.lockTicks / DOG_RULES.LOCK_TICKS, mine.lockTicks >= DOG_RULES.LOCK_TICKS && mine.rocketReady);
    }
  }
  if (mouse.on && mine?.alive && playing) hud.mouse(mouse.x, mouse.y);

  // Scores.
  const lives = latest.mode === DOG_MODE.LIVES;
  hud.scoreboard(
    latest.planes
      .map((p) => ({ slot: p.slot, name: nameOf(p.slot), color: hexOf(p.slot), alive: p.alive, me: p.slot === me, kills: scores.get(p.slot)?.kills ?? 0, lives: scores.get(p.slot)?.lives ?? 0 }))
      .sort((a, b) => (lives ? b.lives - a.lives : 0) || b.kills - a.kills),
    lives,
  );
  const left = Math.max(0, latest.endsAt - now) / 1000;
  if (playing) hud.timer(`${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`);
  const nowMs = performance.now();
  while (feed.length && feed[0].until < nowMs) feed.shift();
  hud.feed(feed);

  if (fs) {
    const planes = [];
    for (const q of shown) if (q.p.alive && q !== fs) planes.push({ x: q.x, y: q.y, color: hexOf(q.p.slot) });
    hud.radar(fs, fs.h, islands, planes);
  }
  if (mine?.alive) {
    const s = predictor.state;
    hud.status({
      hp: mine.hp, v: predictor.ready ? s.v : mine.v,
      rollReady: s.roll === 0, rollFrac: 1 - s.roll / PLANE.ROLL_TICKS,
      rocketReady: mine.rocketReady,
    });
    if (g.iAmLocked() && Math.floor(nowMs / 250) % 2 === 0) {
      hud.warning(latest.rockets.some((r) => r.target === me) ? 'RAKET OP JE STAART — ROL MET SHIFT' : 'JE WORDT INGEKLEMD');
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
    hud.hint(mouse.on ? 'Cursor stuurt · omhoog = gas · klik = vuur · Shift = rol · E = raket' : 'W/S gas · A/D sturen · spatie vuur · Shift rol · E raket (bij lock)');
  }
}
