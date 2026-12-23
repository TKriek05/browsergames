// Rammelrand: the parts of the client that are plain calculations (no DOM, no
// canvas), so they can be tested: the layout of the choice of fighter, where
// the others are shown, and the combo counter.
import { ACT, FIGHTERS } from '../../../shared/games/brawl-fighters.js';
import { lerp } from '../../js/core/interp.js';

export const PICK = { W: 72, H: 104, GAP: 6, Y: 62 };
export const DONE = { W: 116, H: 24, Y: 171 }; // the "Klaar" button under the cards
export const DONE_HIT = -2;
export const CARDS_UNTIL = 2.2; // seconds left in the countdown when the cards go away

export const pickX = (W, i) => (W - (PICK.W * FIGHTERS.length + PICK.GAP * (FIGHTERS.length - 1))) / 2 + i * (PICK.W + PICK.GAP);

// What is under a click or tap: a fighter (0..), DONE_HIT for the button, or -1.
// A card only ever chooses; confirming takes the button (or a key).
export function pickHit(W, x, y) {
  if (y >= DONE.Y - 3 && y <= DONE.Y + DONE.H + 4 && Math.abs(x - W / 2) <= DONE.W / 2 + 4) return DONE_HIT;
  if (y < PICK.Y - 6 || y > PICK.Y + PICK.H) return -1;
  for (let i = 0; i < FIGHTERS.length; i++) {
    const x0 = pickX(W, i);
    if (x >= x0 && x <= x0 + PICK.W) return i;
  }
  return -1;
}

export const TEAMS = [null, { name: 'Rood', hex: '#e0463c' }, { name: 'Blauw', hex: '#3f86e0' }];

// Another fighter between two snapshots, exactly where the server's history
// puts them at the view time your blow is judged at. Also on a moving platform:
// that one is drawn in your own present (you may be standing on it), so a rider
// can be a little beside its middle, but what you see is what you hit.
export function placeOther(q, ea, eb, t) {
  q.x = lerp(ea.x, eb.x, t);
  q.y = lerp(ea.y, eb.y, t);
  q.face = eb.face;
  q.act = eb.act;
  q.t = ea.act === eb.act && ea.t <= eb.t ? lerp(ea.t, eb.t, t) : eb.t;
}

export const COMBO_SHOW_S = 1.4; // the counter stays this long after the last hit

// The combo counter of one fighter, from what the snapshots say: the server
// counts hits in hitstun (e.combo), the damage is what came on since the combo
// began. f keeps { pct (last seen), combo, comboFrom, comboHits, comboDmg, comboShow }.
export function comboTrack(f, e, now) {
  const inCombo = e.alive && (e.act === ACT.HURT || e.act === ACT.HELD) && e.combo > 0;
  if (!inCombo) {
    f.combo = 0;
    return;
  }
  if (e.combo !== f.combo) {
    if (e.combo === 1 || f.combo === 0 || e.combo < f.combo) f.comboFrom = Math.min(f.pct, e.pct);
    f.combo = e.combo;
  }
  f.comboHits = e.combo;
  f.comboDmg = Math.max(0, e.pct - f.comboFrom);
  if (e.combo >= 2) f.comboShow = now + COMBO_SHOW_S;
}
