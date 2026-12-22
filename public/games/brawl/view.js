// Rammelrand: the parts of the client that are plain calculations (no DOM, no
// canvas), so they can be tested: the layout of the choice of fighter and
// where the others are shown.
import { FIGHTERS } from '../../../shared/games/brawl-fighters.js';
import { lerp } from '../../js/core/interp.js';

export const PICK = { W: 96, H: 104, GAP: 8, Y: 62 };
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
