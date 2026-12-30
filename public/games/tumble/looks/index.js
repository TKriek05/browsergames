// Tuimelrace: the look of every course with its own file (the first six
// courses live in themes.js, models.js and scenery.js). A look file exports:
//   theme     sky, fog, light, looks (floor colours: [top, side]), bars (obstacle
//             colours), stripe/ripple (belt and current colour), noPillar (looks
//             that float: no pillar underneath)
//   boxes     { look: (m, g) => … } details on a box, on top of the plain box;
//             g = { b, ox, oy, oz, w, d, th, top, side, rnd } (3D, oy = the top)
//   hazards   { look: (m, h, col, theme) => … } the whole moving part, local
//             space with the pivot at the origin
//   scenery   (m, C, theme, rnd) => … everything around the course
import * as snoep from './snoep.js';
import * as piraten from './piraten.js';
import * as vulkaan from './vulkaan.js';
import * as daken from './daken.js';
import * as kermis from './kermis.js';
import * as woestijn from './woestijn.js';
import * as koraal from './koraal.js';
import * as klok from './klok.js';
import * as boeken from './boeken.js';
import * as polder from './polder.js';

export const LOOKS = {
  snoep,
  piraten,
  vulkaan,
  daken,
  kermis,
  woestijn,
  koraal,
  klok,
  boeken,
  polder,
};
