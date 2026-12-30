// Unified input: keyboard, gamepad, on-screen touch controls and a paired
// phone (setRemote, see docs/plan-telefooncontroller.md) produce one
// state object { ax, ay, buttons, aim, rx, ry } that games sample every fixed
// tick. rx/ry is the right stick (gamepad or phone, aiming); it is not sent as
// is. A phone that drags to look around (PAD_MODE.DELTA) adds up its movement
// for takeLook(), like mouse movement under pointer lock.
import { BTN } from '../../../shared/messages.js';
import { PAD_STALE_MS } from '../../../shared/constants.js';
import { PAD_MODE } from '../../../shared/binary.js';

// Radians per phone pixel when the phone drags to look around (Spetterveld,
// Verstoppertje). A bit more than a finger on the laptop's own screen: the
// phone's look pad is small.
export const PAD_LOOK_SENS = 0.0065;
const LOOK_MAX = 600; // px of phone look movement kept at most

// Default mapping (event.code = physical key, so it works on AZERTY too).
export const DEFAULT_KEYS = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  A: ['Space', 'KeyJ', 'Enter'],
  B: ['ShiftLeft', 'KeyK'],
  X: ['KeyL', 'KeyE'],
  Y: ['KeyQ'],
};

const DEADZONE = 0.18;

export class Input {
  constructor(keys = DEFAULT_KEYS) {
    this.keys = keys;
    this.down = new Set();
    this.tapped = new Set(); // keys pressed since the last sample (a quick tap between two ticks still counts)
    this.touch = { ax: 0, ay: 0, buttons: 0, tapped: 0 }; // tapped: also taps shorter than a tick
    // Phone controller: latest state, buttons that were on since the last
    // sample (a quick tap between two ticks still counts) and when it came.
    this.remote = { ax: 0, ay: 0, buttons: 0, tapped: 0, at: 0, rx: 0, ry: 0 };
    this.look = { x: 0, y: 0 }; // phone look movement (px) since the last takeLook()
    this._look = { x: 0, y: 0 };
    this.state = { ax: 0, ay: 0, buttons: 0, aim: 0, rx: 0, ry: 0 };
    this.lastSource = 'keyboard';

    this._keydown = (e) => {
      if (isTyping(e.target)) return;
      // Ctrl+C, Cmd+V …: a browser shortcut, never a game action.
      if (e.ctrlKey || e.metaKey) return;
      // Let Space/Enter activate a focused button (HUD, dialogs).
      if ((e.code === 'Space' || e.code === 'Enter') && e.target?.closest?.('button, a, dialog')) return;
      if (this._handles(e.code)) {
        e.preventDefault(); // no page scrolling with arrows/space while playing
        this.down.add(e.code);
        this.tapped.add(e.code);
        this.lastSource = 'keyboard';
      }
    };
    this._keyup = (e) => this.down.delete(e.code);
    this._blur = () => {
      this.down.clear();
      this.look.x = this.look.y = 0;
    };
    window.addEventListener('keydown', this._keydown);
    window.addEventListener('keyup', this._keyup);
    window.addEventListener('blur', this._blur);
  }

  _handles(code) {
    for (const list of Object.values(this.keys)) if (list.includes(code)) return true;
    return false;
  }

  // Is any key of this (possibly game-specific) action held?
  pressed(action) {
    return this._pressed(action);
  }

  _pressed(action) {
    const list = this.keys[action];
    if (!list) return false;
    for (let i = 0; i < list.length; i++) if (this.down.has(list[i]) || this.tapped.has(list[i])) return true;
    return false;
  }

  // Called by the touch controls.
  setTouch(ax, ay, buttons) {
    this.touch.ax = ax;
    this.touch.ay = ay;
    this.touch.buttons = buttons;
    this.touch.tapped |= buttons;
    this.lastSource = 'touch';
  }

  // Called with every state the paired phone sends (via the server). mode:
  // PAD_MODE.STICK = rx/ry is a right stick, DELTA = look movement in px.
  setRemote(ax, ay, buttons, mode = PAD_MODE.NONE, rx = 0, ry = 0) {
    const r = this.remote;
    r.ax = ax;
    r.ay = ay;
    r.buttons = buttons;
    r.tapped |= buttons;
    r.at = performance.now();
    r.rx = mode === PAD_MODE.STICK ? rx : 0;
    r.ry = mode === PAD_MODE.STICK ? ry : 0;
    if (mode === PAD_MODE.DELTA) {
      // Bounded: a hidden tab (no render) must not swing the camera round at once.
      this.look.x = Math.max(-LOOK_MAX, Math.min(LOOK_MAX, this.look.x + rx));
      this.look.y = Math.max(-LOOK_MAX, Math.min(LOOK_MAX, this.look.y + ry));
    } else this.look.x = this.look.y = 0;
    if (buttons || ax || ay || rx || ry) this.lastSource = 'phone';
  }

  // Look movement of the phone (px; x right, y down) since the last call.
  // Returns the same (reused) object every call.
  takeLook() {
    const out = this._look;
    out.x = this.look.x;
    out.y = this.look.y;
    this.look.x = this.look.y = 0;
    return out;
  }

  // Sample all sources. Returns the same (reused) object every call.
  sample() {
    let ax = (this._pressed('right') ? 1 : 0) - (this._pressed('left') ? 1 : 0);
    let ay = (this._pressed('down') ? 1 : 0) - (this._pressed('up') ? 1 : 0);
    let buttons = 0;
    let rx = 0;
    let ry = 0;
    if (this._pressed('A')) buttons |= BTN.A;
    if (this._pressed('B')) buttons |= BTN.B;
    if (this._pressed('X')) buttons |= BTN.X;
    if (this._pressed('Y')) buttons |= BTN.Y;
    if (this._pressed('L')) buttons |= BTN.L; // only games that map keys to L/R (meta.keys)
    if (this._pressed('R')) buttons |= BTN.R;

    // Gamepad (first connected pad, standard mapping).
    // The Gamepad API needs a secure context (https or localhost).
    const pads = window.isSecureContext && navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      const gx = Math.abs(pad.axes[0] ?? 0) > DEADZONE ? pad.axes[0] : 0;
      const gy = Math.abs(pad.axes[1] ?? 0) > DEADZONE ? pad.axes[1] : 0;
      const b = pad.buttons;
      const dx = (b[15]?.pressed ? 1 : 0) - (b[14]?.pressed ? 1 : 0);
      const dy = (b[13]?.pressed ? 1 : 0) - (b[12]?.pressed ? 1 : 0);
      if (gx || gy || dx || dy) {
        ax = gx || dx;
        ay = gy || dy;
        this.lastSource = 'gamepad';
      }
      const sx = pad.axes[2] ?? 0;
      const sy = pad.axes[3] ?? 0;
      if (Math.hypot(sx, sy) > DEADZONE * 1.5) {
        rx = sx;
        ry = sy;
        this.lastSource = 'gamepad';
      }
      if (b[0]?.pressed) buttons |= BTN.A;
      if (b[1]?.pressed) buttons |= BTN.B;
      if (b[2]?.pressed) buttons |= BTN.X;
      if (b[3]?.pressed) buttons |= BTN.Y;
      if (b[4]?.pressed) buttons |= BTN.L;
      if (b[5]?.pressed) buttons |= BTN.R;
      if (b[9]?.pressed) buttons |= BTN.START;
      break;
    }

    if (this.touch.ax || this.touch.ay) {
      ax = this.touch.ax;
      ay = this.touch.ay;
    }
    buttons |= this.touch.buttons | this.touch.tapped;
    this.touch.tapped = 0;

    // Phone: buttons OR'd in, its stick wins when it is off centre. No news
    // for a while (phone gone without a goodbye): treat it as released.
    const r = this.remote;
    if (r.at && performance.now() - r.at > PAD_STALE_MS) {
      r.ax = r.ay = r.buttons = r.tapped = r.rx = r.ry = 0;
      r.at = 0;
      this.look.x = this.look.y = 0;
    }
    if (r.ax || r.ay) {
      ax = r.ax;
      ay = r.ay;
    }
    if (r.rx || r.ry) {
      rx = r.rx;
      ry = r.ry;
    }
    buttons |= r.buttons | r.tapped;
    r.tapped = 0;

    // Keep diagonal speed equal to straight speed.
    const len = Math.hypot(ax, ay);
    if (len > 1) {
      ax /= len;
      ay /= len;
    }
    this.tapped.clear();
    const s = this.state;
    s.ax = ax;
    s.ay = ay;
    s.buttons = buttons;
    s.rx = rx;
    s.ry = ry;
    if (ax || ay) s.aim = Math.atan2(ay, ax);
    return s;
  }

  destroy() {
    window.removeEventListener('keydown', this._keydown);
    window.removeEventListener('keyup', this._keyup);
    window.removeEventListener('blur', this._blur);
  }
}

function isTyping(el) {
  return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
}

export function isTouchDevice() {
  return window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window;
}
