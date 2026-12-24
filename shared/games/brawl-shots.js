// Rammelrand shots and placed things (mines, snares, pegs): how they fly and
// how they go over the wire. A shot is sent once, when it appears (or changes:
// reflected), as a record of its state at the snapshot's tick; after that the
// server and every client fly it themselves with flyShot, tick by tick. Its
// state lives on 1/64, so both sides fly exactly the same path. The server
// alone decides what it hits; then (or when it is taken away) it sends an end
// record. Once a second (the slow section, in PLAY) every live shot is sent again,
// so a client that missed a record is right again. Running out of life, a wall or the blast zone end it on both sides.
//
// Record: u8 id, u8 slot(3) | fighter(4) << 3 | end << 7   (end: nothing follows)
//         u8 act(6) | bounces left(2) << 6, u8 life, u8 charge(5) | rest << 5,
//         x(12) y(12) on 1/64 (3 bytes), i16 vx, i16 vy on 1/64     = 12 bytes
// The move (fighter, act) gives everything else: kind, size, damage (brawl-effects.js).
import { SHOT, PLACED } from './brawl-effects.js';
import { BLAST } from '../maps/brawl-stages.js';

const DT = 1 / 30;
const X0 = -32;
const Y0 = -20;
const PLACED_GRAV = 1.5;
export const q64 = (v) => Math.fround(Math.round(v * 64) / 64) + 0;
const u12 = (v) => (v < 0 ? 0 : v > 4095 ? 4095 : v);

// The shot spec of a move: its shot, or the peg of a move that places one.
export const shotOf = (m) => m.shot ?? m.peg;

export function createShot() {
  return { id: 0, slot: 0, fighter: 0, act: 0, kind: 0, x: 0, y: 0, vx: 0, vy: 0, life: 0, bounces: 0, ch: 0, rest: 0, age: 0, on: false };
}
export function copyShot(d, s) {
  d.id = s.id; d.slot = s.slot; d.fighter = s.fighter; d.act = s.act; d.kind = s.kind;
  d.x = s.x; d.y = s.y; d.vx = s.vx; d.vy = s.vy; d.life = s.life; d.bounces = s.bounces; d.ch = s.ch; d.rest = s.rest;
  d.age = s.age; d.on = s.on;
}

// Is (x, y) inside a solid block of the stage? Returns the block or null.
function inSolid(S, x, y) {
  for (const b of S.solids) if (x > b.x0 && x < b.x1 && y < b.y && y > b.b) return b;
  return null;
}

// One tick of flight. P: the move's shot spec (with defaults). Returns false
// when the shot is over (the caller takes it away).
export function flyShot(e, P, S) {
  e.age++;
  if (e.kind === SHOT.HOOK) return true; // a peg stays until the server takes it away
  if (e.life <= 0) return false;
  e.life--;
  if (e.rest) return true;
  const px = e.x;
  const py = e.y;
  const grav = PLACED(e.kind) ? P.grav || PLACED_GRAV : e.kind === SHOT.LINE ? 0 : P.grav;
  e.vy = q64(e.vy - grav);
  e.x = q64(e.x + e.vx * DT);
  e.y = q64(e.y + e.vy * DT);
  if (e.x < BLAST.L || e.x > BLAST.R || e.y < BLAST.B || e.y > BLAST.T) return false;
  const b = inSolid(S, e.x, e.y);
  if (!b && !(PLACED(e.kind) && e.vy <= 0 && onStill(e, S, py))) return true;
  const fromAbove = b && py >= b.y - 0.001 && e.vy <= 0 && px > b.x0 && px < b.x1;
  if (PLACED(e.kind)) {
    if (b && !fromAbove) return false; // into a wall
    e.y = b ? b.y : e.y;
    e.vx = e.vy = 0;
    e.rest = 1;
    return true;
  }
  if (e.kind === SHOT.BOUNCE && fromAbove && e.bounces > 0) {
    e.bounces--;
    e.y = b.y;
    e.vy = q64(P.bounceV ?? -e.vy * 0.75);
    return true;
  }
  return false;
}

// A placed thing falling onto a platform that stands still. Sets e.y to its top.
function onStill(e, S, py) {
  for (const p of S.plats) {
    if (p.P !== 0 || e.y > p.y || py < p.y - 0.001) continue;
    if (e.x < p.x - p.hw || e.x > p.x + p.hw) continue;
    e.y = p.y;
    return true;
  }
  return false;
}

export function writeShot(w, e) {
  w.u8(e.id).u8(e.slot | (e.fighter << 3));
  w.u8(e.act | (e.bounces << 6)).u8(e.life).u8(e.ch | (e.rest << 5));
  const x = u12(Math.round((e.x - X0) * 64));
  const y = u12(Math.round((e.y - Y0) * 64));
  w.u8(x & 255).u8((x >> 8) | ((y & 15) << 4)).u8(y >> 4);
  w.i16(Math.round(e.vx * 64)).i16(Math.round(e.vy * 64));
}
export const writeShotEnd = (w, id) => w.u8(id).u8(0x80);

// A record into out (a shot); returns false for an end record (only out.id is set).
export function readShot(r, out) {
  out.id = r.u8();
  const a = r.u8();
  if (a & 0x80) return false;
  out.slot = a & 7;
  out.fighter = (a >> 3) & 15;
  const b = r.u8();
  out.act = b & 63;
  out.bounces = b >> 6;
  out.life = r.u8();
  const c = r.u8();
  out.ch = c & 31;
  out.rest = c >> 5 & 1;
  const b0 = r.u8();
  const b1 = r.u8();
  out.x = (b0 | ((b1 & 15) << 8)) / 64 + X0;
  out.y = ((b1 >> 4) | (r.u8() << 4)) / 64 + Y0;
  out.vx = r.i16() / 64;
  out.vy = r.i16() / 64;
  out.age = 0;
  out.on = true;
  return true;
}
