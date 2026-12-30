// On-screen controls for phones/tablets: a floating joystick on the left half
// and action buttons on the right. Feeds Input.setTouch(), or anything with a
// setTouch(ax, ay, buttons) method (the phone controller page, pad.js).
import { h } from './ui.js';
import { BTN } from '../../../shared/messages.js';
import { padLayout, labelSize } from '../pad-layout.js';

const STICK_RADIUS = 52; // px

// The buttons on an arc, exactly where the phone controller puts them
// (padLayout, tested for tap sizes and gaps): w × h = the touch layer in px.
export function arcPlaces(buttons, w, h) {
  return padLayout({ mode: 'stick', buttons }, { w, h }).buttons;
}

// buttons: [{ label: 'A', bit: BTN.A, main? }]; stickRadius in px; onPress(bit) after a button goes down.
// arc: place the buttons like the phone controller (PADS touch: 'arc') instead of a row from game.css.
export function createTouchControls(container, input, { buttons = [{ label: 'A', bit: BTN.A }], stickRadius = STICK_RADIUS, onPress = null, arc = false } = {}) {
  const root = h('div', { class: 'touch', 'aria-hidden': 'true' });
  const zone = h('div', { class: 'touch__zone' });
  const base = h('div', { class: 'touch__base' });
  const knob = h('div', { class: 'touch__knob' });
  base.append(knob);
  zone.append(base);
  const pad = h('div', { class: arc ? 'touch__buttons touch__buttons--arc' : 'touch__buttons' });
  root.append(zone, pad);
  container.append(root);

  let stickId = null;
  let origin = { x: 0, y: 0 };
  let ax = 0;
  let ay = 0;
  let pressed = 0;
  const push = () => input.setTouch(ax, ay, pressed);

  zone.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    stickId = e.pointerId;
    zone.setPointerCapture(e.pointerId);
    const rect = zone.getBoundingClientRect();
    origin = { x: e.clientX, y: e.clientY };
    base.style.left = `${e.clientX - rect.left}px`;
    base.style.top = `${e.clientY - rect.top}px`;
    base.classList.add('is-active');
    e.preventDefault();
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickId) return;
    let dx = e.clientX - origin.x;
    let dy = e.clientY - origin.y;
    const len = Math.hypot(dx, dy);
    if (len > stickRadius) {
      dx = (dx / len) * stickRadius;
      dy = (dy / len) * stickRadius;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    ax = dx / stickRadius;
    ay = dy / stickRadius;
    if (Math.hypot(ax, ay) < 0.15) ax = ay = 0;
    push();
  });
  const endStick = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    ax = ay = 0;
    knob.style.transform = '';
    base.classList.remove('is-active');
    push();
  };
  zone.addEventListener('pointerup', endStick);
  zone.addEventListener('pointercancel', endStick);

  const els = [];
  for (const b of buttons) {
    const btn = h('div', { class: b.main ? 'touch__btn touch__btn--main' : 'touch__btn' }, b.label);
    if (b.label.length > 4) btn.dataset.long = ''; // smaller letters: stay inside the circle
    const on = (e) => { pressed |= b.bit; btn.classList.add('is-down'); push(); onPress?.(b.bit); e.preventDefault(); };
    const off = () => { pressed &= ~b.bit; btn.classList.remove('is-down'); push(); };
    btn.addEventListener('pointerdown', on);
    btn.addEventListener('pointerup', off);
    btn.addEventListener('pointercancel', off);
    btn.addEventListener('pointerleave', off);
    pad.append(btn);
    els.push(btn);
  }

  let ro = null;
  if (arc) {
    const place = () => {
      const w = root.clientWidth;
      const hh = root.clientHeight;
      if (!w || !hh) return;
      for (const r of arcPlaces(buttons, w, hh)) {
        const btn = els[buttons.findIndex((b) => b.bit === r.bit)];
        if (!btn) continue;
        Object.assign(btn.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px`, fontSize: `${labelSize(r.label, r)}px` });
      }
    };
    place();
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(place);
      ro.observe(root);
    }
  }

  return {
    destroy() {
      ro?.disconnect();
      input.setTouch(0, 0, 0);
      root.remove();
    },
  };
}
