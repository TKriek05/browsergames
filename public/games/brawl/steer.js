// Rammelrand input: keys, stick, touch buttons and mouse/trackpad → one
// { ax, ay, buttons } per tick for the shared physics.
//
// Keyboard: Space jumps at once. W/↑ also jumps, but waits a moment: press an
// attack key with it and it is an up attack instead (↑+J up tilt, ↑+K up
// special, ↑+I up smash).
// Mouse/trackpad (left button only): click = attack towards the cursor, keep
// holding = smash towards the cursor (charging while held), ⌥/Alt+click =
// special towards the cursor, Shift+click = grab (Shift is the shield, and
// shield + attack grabs).
import { BTN } from '../../../shared/messages.js';
import { ACT, isAttack } from '../../../shared/games/brawl-fighters.js';

export const HOLD_TICKS = 6; // mouse button held longer than this: smash
export const JUMP_GRACE = 3; // ticks W/↑ waits for an attack key
const SMASH_STICK = 0.6;
const NEAR = 18; // px: a click this close to your fighter is a neutral attack
const ATTACKS = BTN.A | BTN.B | BTN.L | BTN.R;

export function createSteer() {
  const mouse = { x: 0, y: 0, down: false, held: 0, left: 0, dx: 0, dy: 0, prev: 0, special: false, lastAct: 0 };
  const ctl = { ax: 0, ay: 0, buttons: 0 };
  let upWait = 0; // ticks the W/↑ jump is still waiting
  let upWas = false; // W/↑ held last tick: only a new press starts the wait

  return {
    mouse,
    reset() {
      mouse.held = mouse.left = 0;
      mouse.down = false;
      upWait = 0;
      upWas = false;
    },
    // A left-button press on the game (not during the choice of fighter).
    press(alt) {
      mouse.down = true;
      mouse.held = 1;
      mouse.special = !!alt;
    },
    release() {
      mouse.down = false;
    },

    // inp: Input.sample(); upKey: W/↑ is down (held); keyboard: last source was the keyboard;
    // s: your predicted fighter state.
    steer(inp, upKey, keyboard, s) {
      let { ax, ay } = inp;
      let b = inp.buttons & (BTN.A | BTN.B | BTN.X | BTN.Y | BTN.L | BTN.R);
      // Right stick of a controller: a smash that way (held = charging).
      const rx = inp.rx ?? 0;
      const ry = inp.ry ?? 0;
      if (!keyboard && Math.hypot(rx, ry) > SMASH_STICK) {
        const up = Math.abs(ry) > Math.abs(rx);
        ax = up ? 0 : Math.sign(rx);
        ay = up ? Math.sign(ry) : 0;
        b |= BTN.R;
      }
      if (keyboard) {
        // Diagonals at full speed; W/↑ jumps unless an attack key comes with it.
        ax = Math.abs(ax) > 0.5 ? Math.sign(ax) : 0;
        ay = Math.abs(ay) > 0.5 ? Math.sign(ay) : 0;
        if (upKey && !upWas) upWait = JUMP_GRACE; // only on the press, not while held
        upWas = !!upKey;
        if (upWait > 0) {
          if (b & ATTACKS) upWait = 0; // an up attack instead (the stick stays up for its direction)
          else if (--upWait === 0) b |= BTN.X; // a tap shorter than the wait still jumps
        }
      }
      // Mouse: decide on release (attack) or after holding (smash); aim at the cursor.
      if (mouse.held > 0) {
        const long = mouse.held > HOLD_TICKS;
        if (mouse.down) mouse.held++;
        if (mouse.special) {
          if (mouse.held === 2) b |= BTN.B;
        } else if (long) {
          if (mouse.down) b |= BTN.R; // smash, charging while held
        } else if (!mouse.down) b |= BTN.A;
        if (!mouse.down) mouse.held = 0;
        mouse.left = 5;
      }
      if (mouse.left > 0) {
        if (isAttack(s.act) && s.t < 2 && s.act !== mouse.prev) mouse.left = 0;
        else if (mouse.held > 0 || --mouse.left > 0) {
          const near = mouse.dx * mouse.dx + mouse.dy * mouse.dy < NEAR * NEAR;
          const up = Math.abs(mouse.dy) > Math.abs(mouse.dx) * 1.1;
          if (!isAttack(s.act) || s.act === ACT.JAB1 || s.act === ACT.JAB2) {
            if (near && !(b & BTN.R)) {
              ax = 0;
              ay = 0;
            } else {
              ax = up ? 0 : Math.sign(mouse.dx) || s.face;
              ay = up ? Math.sign(mouse.dy) : 0;
            }
          }
        }
      }
      mouse.prev = s.act;
      ctl.ax = ax;
      ctl.ay = ay;
      ctl.buttons = b;
      return ctl;
    },
  };
}
