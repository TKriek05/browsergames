// Verstoppertje: the HUD of one frame on top of the 3D view (names above
// hiders, timer, scores, and the hint that fits your role and phase).
import { HD, HIDE_PHASE as PH, HIDER_MODE as MODE, PROP_TYPES } from '../../../shared/games/hide.js';
import { PLAYER_FLAG } from './net.js';

const MOUSE_HINT = 'Klik om met de muis te kijken · Esc = muis los';
const scratch = { x: 0, y: 0, depth: 0 };
// Rounded up, like the countdown of the seeker: 0:00 only when it is over.
const clock = (left) => {
  const s = Math.ceil(left);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// o: { L, t, me, seeker, mine, left, labels, scene, aimTarget, takeTarget, myType, kinds, checked, banner, hex, nameOf, mouseHint, hintFirst }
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
    const aim = o.aimTarget;
    const known = aim >= 0 && t.found[aim];
    hud.crosshair(aim >= 0 && !known);
    hud.status(`Nog ${hidden} verstopt`, '#f4d06a');
    if (o.mouseHint && (o.hintFirst || aim < 0)) hud.hint(MOUSE_HINT);
    else if (known) hud.hint('Hier zat iemand: al gevonden');
    else if (aim >= 0) {
      const name = PROP_TYPES[t.type[aim]].name;
      hud.hint(o.checked[aim] ? `Deze ${name} heb je al geprobeerd` : `${o.mouseHint ? 'Spatie' : 'Klik of spatie'}: deze ${name} aantikken`);
    }
  } else if (mine && mine.mode === MODE.ROAM && L.phase === PH.HIDE) {
    hud.picker(o.myType, o.kinds);
    if (o.takeTarget >= 0) hud.hint(`Spatie: word deze ${PROP_TYPES[t.type[o.takeTarget]].name}`);
    else hud.hint(o.mouseHint ? MOUSE_HINT : o.kinds[o.myType] ? `Zoek een ${PROP_TYPES[o.myType].name} en ga ernaast staan` : `Er staat hier geen ${PROP_TYPES[o.myType].name}: kies iets anders (Q/E)`);
  } else if (mine && mine.mode === MODE.SET) {
    const what = PROP_TYPES[t.type[mine.spot]]?.name ?? '';
    if (L.phase === PH.HIDE) hud.hint(`Je bent een ${what}. Spatie = toch een andere plek`);
    else if (L.phase === PH.SEEK) {
      hud.status(`Je bent een ${what}: blijf stil staan`, '#9fe08a');
      hud.status('WASD = een duwtje, Shift = wiebel (+1). De zoeker ziet dat!', '#ffffff', 1);
    }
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
    if (seekerSlot === me) return { text: 'ZOEKEN!', sub: `Tik verdachte voorwerpen aan. Een nieuwe misser kost ${HD.MISS_PENALTY} s`, color: '#f4d06a' };
    if (me >= 0) return { text: 'STIL ZIJN!', sub: `${nameOf(seekerSlot)} komt eraan`, color: '#9fe08a' };
    return { text: '' };
  }
  return null;
}
