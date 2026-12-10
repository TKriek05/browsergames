// Verstoppertje: the HUD of one frame on top of the 3D view (names above
// hiders, timer, scores, and the hint that fits your role and phase).
import { HD, HIDE_PHASE as PH, HIDER_MODE as MODE, PROP_TYPES } from '../../../shared/games/hide.js';
import { PLAYER_FLAG } from './net.js';

const scratch = { x: 0, y: 0, depth: 0 };
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// o: { L, t, me, seeker, mine, left, labels, scene, aimTarget, takeTarget, myType, banner, hex, nameOf, mouseHint }
export function drawOverlay(hud, o) {
  const { L, t, me, seeker, mine, hex, nameOf } = o;
  if (o.scene) {
    for (const [x, y, hh, name, color] of o.labels) {
      const p = o.scene.project(x, y, hh, scratch);
      if (p && p.depth < 260) hud.label(p.x, p.y, name, color);
    }
  }
  const phaseName = L.phase === PH.HIDE ? 'Verstoppen' : L.phase === PH.SEEK ? 'Zoeken' : '';
  if (phaseName) hud.top(phaseName, clock(o.left), `Ronde ${L.round} van ${L.rounds} · ${nameOf(L.seeker)} zoekt`);
  hud.scoreboard([...L.players].sort((p, q) => q.score - p.score).map((p) => ({
    name: nameOf(p.slot), color: hex(p.slot), score: p.score, me: p.slot === me,
    seeker: (p.flags & PLAYER_FLAG.SEEKER) !== 0, found: p.found,
  })));
  const hidden = L.players.filter((p) => !(p.flags & PLAYER_FLAG.SEEKER) && !p.found).length;
  if (seeker && L.phase === PH.SEEK) {
    hud.crosshair(o.aimTarget >= 0);
    hud.status(`Nog ${hidden} verstopt`, '#f4d06a');
    if (o.mouseHint) hud.hint('Klik om met de muis te kijken · Esc = muis los');
    else if (o.aimTarget >= 0) hud.hint(`Klik of spatie: deze ${PROP_TYPES[t.type[o.aimTarget]].name} aantikken (mis = -${HD.MISS_PENALTY} s)`);
  } else if (mine && mine.mode === MODE.ROAM && L.phase === PH.HIDE) {
    hud.picker(o.myType);
    hud.hint(o.takeTarget >= 0 ? `Spatie: word deze ${PROP_TYPES[t.type[o.takeTarget]].name}` : `Zoek een ${PROP_TYPES[o.myType].name} en ga ernaast staan`);
  } else if (mine && mine.mode === MODE.SET) {
    const what = PROP_TYPES[t.type[mine.spot]]?.name ?? '';
    if (L.phase === PH.HIDE) hud.hint(`Je bent een ${what}. Spatie = toch een andere plek`);
    else hud.status(`Je bent een ${what} · stil = onzichtbaar · WASD = een duwtje (de zoeker ziet het) · Shift = wiebel +1`, '#9fe08a');
  } else if (mine && mine.mode === MODE.FOUND && L.phase === PH.SEEK) hud.status('Gevonden · je kijkt mee', '#ff8a6a');
  else if (me < 0) hud.status('Je kijkt mee', '#ffffff');

  const b = o.banner;
  if (b && performance.now() / 1000 < b.until) hud.center(b.text, b.sub, b.color);
  else if (L.phase === PH.END) hud.center('EINDE!', 'De uitslag komt eraan');
}

// The banner for a phase change (null = none; text '' = only the sound).
export function phaseBanner(phase, last, seekerSlot, me, nameOf) {
  if (phase === PH.HIDE) {
    if (seekerSlot === me) return { text: 'JIJ ZOEKT!', sub: 'Ogen dicht en tellen…', color: '#f4d06a', s: 2.5 };
    if (me >= 0) return { text: 'VERSTOP JE!', sub: 'Kies een vermomming (Q/E) en neem de plek in van zo\'n voorwerp', color: '#9fe08a', s: 3.2 };
    return { text: '' };
  }
  if (phase === PH.SEEK && last === PH.HIDE) {
    if (seekerSlot === me) return { text: 'ZOEKEN!', sub: 'Tik voorwerpen aan die verdacht zijn', color: '#f4d06a' };
    if (me >= 0) return { text: 'STIL ZIJN!', sub: `${nameOf(seekerSlot)} komt eraan`, color: '#9fe08a' };
    return { text: '' };
  }
  return null;
}
