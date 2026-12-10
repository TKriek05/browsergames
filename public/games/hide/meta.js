// Verstoppertje: canvas size, touch buttons and the key map (see client.js).
import { BTN } from '../../../shared/messages.js';
import { HD } from '../../../shared/games/hide.js';

export const meta = {
  width: 480,
  height: 270,
  pixelated: false,
  gl: true,
  step: HD.DT,
  touchButtons: [{ label: 'VORM', bit: BTN.X }, { label: 'WIEBEL', bit: BTN.Y }, { label: 'TIK', bit: BTN.A }],
  keys: {
    up: ['KeyW', 'ArrowUp'],
    down: ['KeyS', 'ArrowDown'],
    left: ['KeyA'],
    right: ['KeyD'],
    A: ['Space', 'Enter', 'KeyJ'],
    X: ['KeyX'],
    Y: ['ShiftLeft', 'ShiftRight'],
    turnLeft: ['ArrowLeft'],
    turnRight: ['ArrowRight'],
    lookUp: ['KeyR', 'PageUp'],
    lookDown: ['KeyF', 'PageDown'],
    prev: ['KeyQ'],
    next: ['KeyE'],
    ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`type${i}`, [`Digit${i + 1}`, `Numpad${i + 1}`]])),
  },
};
