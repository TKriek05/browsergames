// Real controllers (Gamepad API): one shared layer for the games, the menus
// and the lobby. No game calls navigator.getGamepads itself.
//
// - `gamepads` (Gamepads) polls the browser, picks one controller (the one
//   you chose, otherwise the one that pressed a button last, otherwise the
//   first), applies the dead zone and keeps button presses, also taps shorter
//   than a tick.
// - PadReader turns that into game input with the map of the game
//   (shared/gamepads.js). Input owns one; games without Input get one as
//   ctx.gamepad.
// - capture(true): a menu has the controller (gamepad-nav.js). Readers then
//   see nothing, and a button that is still held afterwards only counts again
//   once it was let go (closing a menu with A must not fire).
//
// - setRemote(): the paired phone as a remote control in the lobby (kruis,
//   OK, Terug, Menu). It is one more controller, with its own index
//   (REMOTE_INDEX), so the menus need nothing new; it is never a real pad
//   (no settings, no vibration) and drops out after PAD_STALE_MS of silence.
//
// The Gamepad API needs a secure context: https or localhost (`supported`).
import { local } from './storage.js';
import { PAD_BUTTONS, DEFAULT_GAMEPAD, padKind, padLabel, PAD_KIND_NAMES } from '../../../shared/gamepads.js';
import { BTN } from '../../../shared/messages.js';
import { PAD_STALE_MS } from '../../../shared/constants.js';

export const DEADZONES = Object.freeze({ small: 0.1, normal: 0.18, large: 0.3 });
export const LOOK_SENS = Object.freeze({ low: 0.6, normal: 1, high: 1.5 });
const FULL = 0.95; // a worn stick does not reach 1: this counts as fully out
const TRIGGER_ON = 0.35; // an analogue trigger counts as pressed from here
const IDLE_MS = 20000; // no vibration this long after the last use
const DEFAULTS = Object.freeze({ dead: 'normal', sens: 'normal', rumble: true });
export const REMOTE_INDEX = -2; // the phone remote (real pads count from 0)
const REMOTE_DIR = 0.5; // a remote axis this far out = that direction of the cross
const DPAD = (1 << PAD_BUTTONS.Up) | (1 << PAD_BUTTONS.Down) | (1 << PAD_BUTTONS.Left) | (1 << PAD_BUTTONS.Right);

export const RUMBLE = Object.freeze({
  bump: { duration: 90, weakMagnitude: 0.45, strongMagnitude: 0.15 },
  hit: { duration: 160, weakMagnitude: 0.5, strongMagnitude: 0.6 },
  boom: { duration: 340, weakMagnitude: 0.7, strongMagnitude: 1 },
});

// Round dead zone: nothing inside it, then from 0 up to 1 (no jump at its edge).
// Writes into out.x / out.y.
export function deadzone(x, y, dead, out) {
  const m = Math.hypot(x, y);
  if (!(m > dead)) {
    out.x = out.y = 0;
    return out;
  }
  const k = Math.min(1, (m - dead) / (FULL - dead)) / m;
  out.x = x * k;
  out.y = y * k;
  return out;
}

const num = (v) => (Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);

export class Gamepads {
  // accept(index): which controllers this instance may use (splitscreen: one
  // per player on the screen); without it, any.
  constructor({ store = local, accept = null } = {}) {
    this.store = store;
    this.accept = accept;
    this.settings = readSettings(store);
    this.chosen = -1; // index the player picked, -1 = automatic
    this.index = -1; // controller in use
    this.connected = false;
    this.kind = 'generic';
    this.lx = this.ly = this.rx = this.ry = 0; // after the dead zone
    this.raw = 0; // buttons held (bit = index in the standard mapping), after blocking
    this.captured = false;
    this.usedAt = -Infinity; // last time a button or stick was used
    this._held = 0;
    this._block = 0;
    this._last = new Map(); // index → buttons held at the last poll
    this._centred = new Set(); // non-standard pads whose right stick was seen at rest
    this._sinks = new Set();
    this._listeners = new Set();
    this._known = '|';
    this._v = { x: 0, y: 0 };
    this._remote = null; // the phone remote as a fake Gamepad, see setRemote()
    this._remoteAt = 0;
  }

  // Is the controller in use the phone remote (not a real controller)?
  get remote() {
    return this.index === REMOTE_INDEX;
  }

  // The paired phone in the lobby: its buttons (BTN bits) and cross (ax/ay,
  // -1..1) as one more controller with the standard mapping.
  setRemote(buttons, ax, ay) {
    if (!this._remote) {
      this._remote = {
        index: REMOTE_INDEX, id: 'Telefoon', mapping: 'standard', connected: true, remote: true,
        axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      };
      // Its first packet is a press (the phone shows the remote only outside a
      // game), unlike a real pad that may be held while it connects.
      this._last.set(REMOTE_INDEX, 0);
    }
    const b = this._remote.buttons;
    const set = (name, on) => {
      b[PAD_BUTTONS[name]].pressed = on;
      b[PAD_BUTTONS[name]].value = on ? 1 : 0;
    };
    set('A', (buttons & BTN.A) !== 0);
    set('B', (buttons & BTN.B) !== 0);
    set('Start', (buttons & BTN.START) !== 0);
    set('Left', ax < -REMOTE_DIR);
    set('Right', ax > REMOTE_DIR);
    set('Up', ay < -REMOTE_DIR);
    set('Down', ay > REMOTE_DIR);
    this._remoteAt = performance.now();
    this.poll();
  }

  // The phone stopped being a remote (a game starts, the phone went away).
  clearRemote() {
    if (!this._remote) return;
    this._remote = null;
    this.poll();
  }

  // The browser has the API here (it is hidden outside https/localhost).
  get supported() {
    return typeof window !== 'undefined' && !!window.isSecureContext && typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function';
  }

  list() {
    if (!this.supported) return [];
    const out = [];
    for (const p of navigator.getGamepads()) if (p && p.connected !== false) out.push(p);
    return out;
  }

  get name() {
    return this.remote ? 'Telefoon' : PAD_KIND_NAMES[this.kind];
  }

  // Is the player using the controller right now (not mouse or keys)?
  usedWithin(ms) {
    return this.connected && performance.now() - this.usedAt < ms;
  }

  // Reads the controllers. Safe to call more than once per frame.
  poll() {
    let first = null;
    let newest = null;
    let chosen = null;
    let current = null;
    let ids = '|';
    if (this._remote && performance.now() - this._remoteAt > PAD_STALE_MS) this._remote = null; // the phone went quiet
    const real = this.supported ? navigator.getGamepads() : [];
    for (let i = 0; i <= real.length; i++) {
      const p = i < real.length ? real[i] : this._remote; // the phone remote last
      if (!p || p.connected === false || (this.accept && !this.accept(p.index))) continue;
      const held = heldMask(p);
      const went = held & ~(this._last.get(p.index) ?? held); // held on connect: no press
      this._last.set(p.index, held);
      ids += `${p.index}:${p.id}|`;
      first ??= p;
      if (went) newest = p;
      if (p.index === this.chosen) chosen = p;
      if (p.index === this.index) current = p;
      if (went) for (const s of this._sinks) s.pending.set(p.index, (s.pending.get(p.index) ?? 0) | went);
    }
    // The phone remote takes over with a press and keeps it until a real
    // controller presses something (also the one the player chose).
    const pad = newest?.remote || (current?.remote && !newest) ? newest ?? current : chosen ?? newest ?? current ?? first;
    const changed = ids !== this._known || (pad?.index ?? -1) !== this.index;
    if ((pad?.index ?? -1) !== this.index) this._block = 0;
    if (ids !== this._known) for (const i of [...this._last.keys()]) if (!ids.includes(`|${i}:`)) this._last.delete(i);
    this._known = ids;
    this.connected = !!pad;
    this.index = pad?.index ?? -1;
    if (!pad) {
      this.lx = this.ly = this.rx = this.ry = 0;
      this.raw = this._held = this._block = 0;
      this._centred.clear();
    } else this._read(pad);
    for (const s of this._sinks) {
      const p = s.pending.get(this.index) ?? 0;
      s.pending.clear();
      s.tapped |= p & ~this._block;
    }
    if (changed) {
      if (pad) this.kind = pad.remote ? 'generic' : padKind(pad.id);
      for (const fn of [...this._listeners]) fn(this);
    }
    return this;
  }

  _read(pad) {
    const dead = DEADZONES[this.settings.dead] ?? DEADZONES.normal;
    const held = this._last.get(pad.index) ?? 0;
    const v = this._v;
    deadzone(num(pad.axes[0]), num(pad.axes[1]), dead, v);
    this.lx = v.x;
    this.ly = v.y;
    let rx = num(pad.axes[2]);
    let ry = num(pad.axes[3]);
    if (pad.mapping !== 'standard') {
      // Unknown layout: axes 2/3 may be triggers that rest at -1. Only trust
      // them once they were seen at rest in the middle.
      if (Math.hypot(rx, ry) < 0.3) this._centred.add(pad.index);
      if (!this._centred.has(pad.index)) rx = ry = 0;
    }
    deadzone(rx, ry, dead, v);
    this.rx = v.x;
    this.ry = v.y;
    this._held = held;
    this._block &= held; // let go: counts again
    this.raw = held & ~this._block;
    if (this.raw || this.lx || this.ly || this.rx || this.ry) this.usedAt = performance.now();
  }

  // A menu takes the controller (true) or gives it back (false).
  capture(on) {
    if (on === this.captured) return;
    this.captured = on;
    if (!on) this.blockHeld();
  }

  // What is held now only counts again after it was let go.
  blockHeld() {
    this._block = this._held;
    this.raw = 0;
    for (const s of this._sinks) s.tapped = 0;
  }

  // Collects presses for one consumer: { tapped } (raw mask), cleared by it.
  sink() {
    const s = { tapped: 0, pending: new Map() };
    this._sinks.add(s);
    return s;
  }
  dropSink(s) {
    this._sinks.delete(s);
  }

  // fn(gamepads) when a controller comes, goes or another one takes over.
  onChange(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  choose(index) {
    this.chosen = index;
    this.poll();
  }

  set(key, value) {
    this.settings = readSettings(null, { ...this.settings, [key]: value });
    this.store.set('gamepad', this.settings);
    for (const fn of [...this._listeners]) fn(this);
  }

  // Vibration for a hit or a bump of the player. Quiet when the player is not
  // using the controller, switched it off or asked for reduced motion.
  rumble(kind) {
    const effect = RUMBLE[kind];
    if (!effect || this.remote || !this.settings.rumble || !this.usedWithin(IDLE_MS)) return false;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    const pad = this.list().find((p) => p.index === this.index);
    const motor = pad?.vibrationActuator;
    if (typeof motor?.playEffect !== 'function') return false;
    try {
      motor.playEffect('dual-rumble', effect)?.catch?.(() => {});
    } catch {
      return false; // this controller cannot
    }
    return true;
  }
}

function heldMask(pad) {
  let m = 0;
  const n = Math.min(17, pad.buttons.length);
  for (let i = 0; i < n; i++) {
    const b = pad.buttons[i];
    if (b && (b.pressed || b.value > TRIGGER_ON)) m |= 1 << i;
  }
  return m;
}

function readSettings(store, value = store?.get('gamepad', null)) {
  const v = value && typeof value === 'object' ? value : {};
  return {
    dead: Object.hasOwn(DEADZONES, v.dead) ? v.dead : DEFAULTS.dead,
    sens: Object.hasOwn(LOOK_SENS, v.sens) ? v.sens : DEFAULTS.sens,
    rumble: typeof v.rumble === 'boolean' ? v.rumble : DEFAULTS.rumble,
  };
}

export const gamepads = new Gamepads();

const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

// The controller as input of one game: { ax, ay, buttons, rx, ry } plus
// named actions, with the map from shared/gamepads.js.
export class PadReader {
  constructor(spec = DEFAULT_GAMEPAD, pads = gamepads) {
    this.pads = pads;
    this.spec = spec ?? DEFAULT_GAMEPAD;
    this.sink = pads.sink();
    this.state = { ax: 0, ay: 0, buttons: 0, rx: 0, ry: 0, active: false };
    this.binds = [];
    this.actions = new Map(); // name → raw mask
    for (const r of this.spec.rows) {
      let mask = 0;
      for (const name of r.on) if (PAD_BUTTONS[name] !== undefined) mask |= 1 << PAD_BUTTONS[name];
      if (r.bit) this.binds.push({ mask, bit: r.bit, dir: null });
      if (r.dir) this.binds.push({ mask, bit: 0, dir: DIRS[r.dir] });
      if (r.action) this.actions.set(r.action, mask);
    }
    pads.poll();
    pads.blockHeld(); // the A that started the game is no shot
  }

  // Held, or tapped since the last sample().
  pressed(action) {
    const mask = this.actions.get(action);
    if (!mask || this.pads.captured) return false;
    return ((this.pads.raw | this.sink.tapped) & mask) !== 0;
  }

  // Raw buttons that went down since the last sample() (call it before).
  went(name) {
    return !this.pads.captured && (this.sink.tapped & (1 << PAD_BUTTONS[name])) !== 0;
  }

  poll() {
    this.pads.poll();
  }

  // The name of a button on this controller ('A' or '✕').
  label(name) {
    return padLabel(name, this.pads.kind).text;
  }

  // Returns the same (reused) object every call.
  sample() {
    const p = this.pads;
    p.poll();
    const s = this.state;
    s.ax = s.ay = s.buttons = s.rx = s.ry = 0;
    s.active = false;
    const raw = p.raw | this.sink.tapped;
    this.sink.tapped = 0;
    if (!p.connected || p.captured) return s;
    s.ax = p.lx;
    s.ay = this.spec.noStickY ? 0 : p.ly;
    if (raw & DPAD) {
      const bit = (n) => (raw >> PAD_BUTTONS[n]) & 1;
      s.ax = bit('Right') - bit('Left') || s.ax;
      s.ay = bit('Down') - bit('Up') || s.ay;
    }
    for (const b of this.binds) {
      if (!(raw & b.mask)) continue;
      s.buttons |= b.bit;
      if (b.dir) {
        s.ax = b.dir[0] || s.ax;
        s.ay = b.dir[1] || s.ay;
      }
    }
    if (this.spec.look) {
      // Fine near the middle, fast at the edge, times the player's setting.
      const k = Math.hypot(p.rx, p.ry) * (LOOK_SENS[p.settings.sens] ?? 1);
      s.rx = p.rx * k;
      s.ry = p.ry * k;
    } else {
      s.rx = p.rx;
      s.ry = p.ry;
    }
    s.active = !!(raw || s.ax || s.ay || s.rx || s.ry);
    return s;
  }

  destroy() {
    this.pads.dropSink(this.sink);
  }
}
