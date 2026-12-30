// On-screen buttons per realtime game: the one source for the touch buttons
// in the game itself (`touchButtons: PADS.<id>.buttons` in its client.js)
// and for the phone controller page (/pad). Pure data.
//
//   PADS[gameId] = { buttons: [{ label, bit, main? }], phone?: false }
//   main: the main action, the biggest button in the compact five-button block.
//
// Every game here has a stick (joystick on the left). `phone: false` = the
// game needs more than stick + buttons (aiming, a second stick): the phone
// page then says "Dit spel speel je op het scherm" (phase 2 of the plan).
// Games without an entry (board games, Quizkoorts, Raak de Roos …) are
// played on the screen itself.
import { BTN } from './messages.js';

const b = (label, bit, extra) => Object.freeze({ label, bit, ...extra });
const pad = (buttons, extra = {}) => Object.freeze({ buttons: Object.freeze(buttons), ...extra });

export const PADS = Object.freeze({
  kartrace: pad([b('GAS', BTN.A), b('DRIFT', BTN.B), b('ITEM', BTN.X)]),
  bomber: pad([b('BOM', BTN.A)]),
  tag: pad([]), // joystick only
  tumble: pad([b('SPRING', BTN.A), b('DUW', BTN.B)]),
  penguins: pad([b('DUW', BTN.A)]),
  fish: pad([b('HAP', BTN.A)]),
  snake: pad([]),
  paddle: pad([]),
  blocks: pad([b('DRAAI', BTN.X), b('VAL', BTN.A)]),
  rocks: pad([b('VUUR', BTN.A), b('GAS', BTN.B)]),
  ghosts: pad([]),
  kladder: pad([b('DUW', BTN.A)]),
  brawl: pad([
    b('SLA', BTN.A), b('SPRING', BTN.X), b('SPECIAAL', BTN.B),
    b('SMASH', BTN.R), b('SCHILD', BTN.Y), b('GRIJP', BTN.L),
  ]),
  duel: pad([
    b('LICHT', BTN.A, { main: true }), b('ZWAAR', BTN.B), b('SPECIAAL', BTN.L),
    b('SPRING', BTN.X), b('BLOK', BTN.Y),
  ]),
  invaders: pad([b('VUUR', BTN.A)]),
  dogfight: pad([b('VUUR', BTN.A), b('ROL', BTN.B), b('RAKET', BTN.X)]),
  // Phase 2: aiming or a second stick.
  tanks: pad([b('VUUR', BTN.A)], { phone: false }),
  paintball: pad([b('BUK', BTN.Y), b('LAAD', BTN.B), b('SPRING', BTN.X), b('VUUR', BTN.A)], { phone: false }),
  hide: pad([b('VORM', BTN.X), b('WIEBEL', BTN.Y), b('TIK', BTN.A)], { phone: false }),
  breakout: pad([b('START', BTN.A)], { phone: false }),
});

// The layout for the phone, or null when this game is played on the screen.
export function phonePad(gameId) {
  const p = Object.hasOwn(PADS, gameId) ? PADS[gameId] : null;
  return p && p.phone !== false ? p : null;
}
