// What the phone controller does in each game of the catalog, and the
// on-screen buttons of the real-time games (`touchButtons: PADS.<id>.buttons`
// in their client.js). Pure data; every game in the catalog has an entry
// (test/pads-layout.test.js).
//
//   PADS[gameId] = { mode, buttons: [{ label, bit, main?, shoulder? }], look? }
//
//   mode 'stick'   joystick left, buttons right (through Input, like a gamepad)
//   mode 'twin'    joystick left + a second control on the right:
//                  look: 'delta' = drag to look around (like the mouse),
//                  look: 'stick' = a right stick to aim (like a gamepad)
//   mode 'pointer' trackpad: a virtual arrow on the laptop. Tap = click, long
//                  press = right click, hold the main button + drag = drag.
//                  BTN.A = left button, BTN.B = right button.
//   mode 'buttons' only big buttons; the game reads them in onPad (Quizkoorts)
//
//   touch: 'arc' = the on-screen buttons in the game use the phone's layout
//                  (public/js/pad-layout.js): main action in the thumb corner,
//                  the others smaller on an arc above it. Without it they are a
//                  row/block from game.css.
//   main: the main action, biggest and closest to the thumb (one per game).
//   shoulder: a button at the top edge, for the index finger.
//   label: at most 7 characters, so it fits in a small round button (tested).
// The phone never shows game content: only these labels.
import { BTN } from './messages.js';

const b = (label, bit, extra) => Object.freeze({ label, bit, ...extra });
const main = (label, bit) => b(label, bit, { main: true });
const shoulder = (label, bit) => b(label, bit, { shoulder: true });
const pad = (mode, buttons, extra = {}) => Object.freeze({ mode, buttons: Object.freeze(buttons), ...extra });
const stick = (buttons, extra) => pad('stick', buttons, extra);
const pointer = (buttons = [main('KLIK', BTN.A)]) => pad('pointer', buttons);

export const PAD_MODES = Object.freeze(['stick', 'twin', 'pointer', 'buttons']);

export const PADS = Object.freeze({
  // Stick + buttons.
  tag: stick([]), // joystick only
  kartrace: stick([main('GAS', BTN.A), b('DRIFT', BTN.B), b('ITEM', BTN.X)], { touch: 'arc' }),
  snake: stick([]),
  paddle: stick([]),
  breakout: stick([main('START', BTN.A)]),
  bomber: stick([main('BOM', BTN.A)]),
  ghosts: stick([]),
  blocks: stick([b('DRAAI', BTN.X, { main: true }), b('VAL', BTN.A)]),
  invaders: stick([main('VUUR', BTN.A)]),
  rocks: stick([main('VUUR', BTN.A), b('GAS', BTN.B)]),
  penguins: stick([main('DUW', BTN.A)]),
  fish: stick([main('HAP', BTN.A)]),
  kladder: stick([main('DUW', BTN.A)]),
  brawl: stick([
    main('SLA', BTN.A), b('SPRING', BTN.X), b('TRUC', BTN.B),
    shoulder('SMASH', BTN.R), b('SCHILD', BTN.Y), shoulder('GRIJP', BTN.L),
  ]),
  duel: stick([
    main('LICHT', BTN.A), b('ZWAAR', BTN.B), b('STREEK', BTN.L),
    b('SPRING', BTN.X), b('BLOK', BTN.Y),
  ]),
  dogfight: stick([main('VUUR', BTN.A), b('ROL', BTN.B), b('RAKET', BTN.X)], { touch: 'arc' }),

  // Stick + look around / aim.
  tanks: pad('twin', [main('VUUR', BTN.A)], { look: 'stick' }),
  crypt: pad('twin', [main('AANVAL', BTN.A), b('KUNST 1', BTN.B), b('KUNST 2', BTN.X), b('DUIK', BTN.Y)], { look: 'stick' }),
  paintball: pad('twin', [shoulder('BUK', BTN.Y), shoulder('LAAD', BTN.B), b('SPRING', BTN.X), main('VUUR', BTN.A)], { look: 'delta' }),
  // Main action last: touch buttons are a row (four: two rows), the last one in the thumb corner.
  // RECHT = camera straight ahead again (C).
  tumble: pad('twin', [b('OOG', BTN.X), b('RECHT', BTN.Y), b('DUW', BTN.B), main('SPRING', BTN.A)], { look: 'delta' }),
  hide: pad('twin', [b('VORM', BTN.X), b('WIEBEL', BTN.Y), main('TIK', BTN.A)], { look: 'delta' }),

  // Trackpad with a virtual arrow on the laptop (board games, cards, aiming).
  tictactoe: pointer(),
  connect4: pointer(),
  checkers: pointer(),
  checkers4: pointer(),
  reversi: pointer(),
  chess: pointer(),
  ludo: pointer(),
  goose: pointer(),
  battleship: pointer(), // rotating a ship: the button in the side panel
  memory: pointer(),
  mines: pointer([main('OPEN', BTN.A), b('VLAG', BTN.B)]),
  pesten: pointer(),
  artillery: pointer([main('RICHT', BTN.A)]),
  minigolf: pointer([main('SLAAN', BTN.A)]),
  archery: pointer([main('SPAN', BTN.A)]),
  duckshoot: pointer([main('SCHIET', BTN.A), b('LAAD', BTN.B)]),

  // Big answer buttons.
  quiz: pad('buttons', [b('A', BTN.A), b('B', BTN.B), b('C', BTN.X), b('D', BTN.Y)]),
});

// The phone layout of a game, or null for an unknown id.
export function phonePad(gameId) {
  return typeof gameId === 'string' && Object.hasOwn(PADS, gameId) ? PADS[gameId] : null;
}

// Quizkoorts: which answer (0..3) a button bit stands for.
export const ANSWER_BITS = Object.freeze([BTN.A, BTN.B, BTN.X, BTN.Y]);
