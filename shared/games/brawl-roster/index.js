// Rammelrand roster: one file per fighter (same folder), in the order of the
// choice of fighter. The index on the wire is the place in this list (4 bits:
// at most 16). A new fighter: see docs/brawl-roster.md.
import { buildFighter } from '../brawl-build.js';
import wekker from './wekker.js';
import kabouter from './kabouter.js';
import ketel from './ketel.js';
import bezem from './bezem.js';
import schaar from './schaar.js';
import gieter from './gieter.js';

export const ROSTER = Object.freeze([wekker, kabouter, ketel, bezem, schaar, gieter]);
export const MAX_FIGHTERS = 16;
export const FIGHTERS = Object.freeze(ROSTER.map((def, i) => buildFighter(def, i)));
