// Phone page (/pad) in the lobby: a remote control for the screen. Cross,
// OK (the one red button, in the thumb corner), Terug and Menu. They go out
// as a normal phone state (BIN.PAD_IN, PAD_MODE.STICK): the cross as ax/ay
// = ±1, OK = BTN.A, Terug = BTN.B, Menu = BTN.START. The laptop treats it as
// one more controller (gamepads.setRemote) and moves its own focus; the phone
// itself never sees the lobby. See docs/plan-telefoon-beter.md §3.1 (laag A).
import { BTN } from '../../shared/messages.js';
import { PAD_MODE } from '../../shared/binary.js';
import { h } from './core/ui.js';
import { icon } from './core/icons.js';

const KEY_TAP_MS = 120; // a key press (Enter/Space on a focused button) holds this long
const MIN_HOLD_MS = 60; // a very short tap on an arrow still reaches the laptop (axes have no tap memory)
const DIRS = {
  up: [0, -1, 'Omhoog'],
  left: [-1, 0, 'Naar links'],
  right: [1, 0, 'Naar rechts'],
  down: [0, 1, 'Omlaag'],
};

// area: element to fill. sender: createPadSender(). onPress(kind): haptics.
export function createPadRemote(area, sender, { hand = 'right', onPress = null } = {}) {
  let dir = null; // the arrow held now
  let dirAt = 0; // when it went down
  const timers = new Set();
  const held = new Map(); // pointerId → release()

  const later = (fn, ms = KEY_TAP_MS) => {
    const t = setTimeout(() => {
      timers.delete(t);
      fn();
    }, ms);
    timers.add(t);
  };

  function steer(name) {
    dir = name;
    dirAt = performance.now();
    const d = name ? DIRS[name] : [0, 0];
    sender.setStick(d[0], d[1]);
  }

  // Let go of an arrow, but not before it was held for one packet.
  function unsteer(name) {
    if (dir !== name) return;
    const left = MIN_HOLD_MS - (performance.now() - dirAt);
    const at = dirAt; // a new press of the same arrow in the meantime keeps it
    if (left > 0) later(() => dir === name && dirAt === at && steer(null), left);
    else steer(null);
  }

  // One button: down on pointerdown, up on pointerup; a key press is a short tap.
  function bind(el, down, up) {
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      e.preventDefault();
      el.setPointerCapture?.(e.pointerId);
      held.get(e.pointerId)?.();
      el.classList.add('is-down');
      down();
      onPress?.(el.getAttribute('data-kind'));
      held.set(e.pointerId, () => {
        held.delete(e.pointerId);
        el.classList.remove('is-down');
        up();
      });
    });
    const release = (e) => held.get(e.pointerId)?.();
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('lostpointercapture', release);
    el.addEventListener('click', (e) => {
      if (e.detail !== 0) return; // a real tap was handled by the pointer events
      el.classList.add('is-down');
      down();
      later(() => {
        el.classList.remove('is-down');
        up();
      });
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  const arrows = Object.entries(DIRS).map(([name, [, , label]]) => {
    const b = h('button', { type: 'button', class: 'remote__pijl', 'data-dir': name, 'data-kind': 'dir', 'aria-label': label }, icon('pijl'));
    bind(b, () => steer(name), () => unsteer(name));
    return b;
  });
  const button = (cls, bit, label, kind) => {
    const b = h('button', { type: 'button', class: `remote__knop ${cls}`, 'data-kind': kind }, label);
    bind(b, () => sender.press(bit), () => sender.release(bit));
    return b;
  };

  const root = h('section', { class: 'remote', 'data-hand': hand, 'aria-label': 'Afstandsbediening' },
    h('div', { class: 'remote__kruis', role: 'group', 'aria-label': 'Kruis: verplaats de keuze op het scherm' }, ...arrows,
      h('span', { class: 'remote__midden', 'aria-hidden': 'true' })),
    h('div', { class: 'remote__knoppen' },
      button('remote__menu', BTN.START, 'Menu', 'small'),
      button('remote__terug', BTN.B, 'Terug', 'small'),
      button('remote__ok', BTN.A, 'OK', 'main')));
  area.append(root);
  sender.setMode(PAD_MODE.STICK);

  return {
    root,
    destroy() {
      for (const t of timers) clearTimeout(t);
      timers.clear();
      held.clear();
      dir = null;
      sender.cancel(); // let go without acting
      sender.setStick(0, 0);
      sender.setMode(PAD_MODE.NONE);
      root.remove();
    },
  };
}
