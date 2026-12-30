// The controller on the phone (/pad): stick, look pad, trackpad and buttons,
// placed by pad-layout.js and fed into pad-sender.js. One instance per game;
// it re-places itself when the screen turns or the settings change.
//
// - Stick: the base floats to where the thumb lands in its zone; at rest it
//   waits low in the thumb corner.
// - Look (twin games): drag on the other half to look around (delta) or a
//   second floating stick to aim (stick). Dragging from the main button
//   (fire) looks/aims too, so you can fire and aim with one thumb.
// - Trackpad (pointer games): drag = arrow on the laptop (accelerated), tap =
//   click, long press = right click. Hold the main button and drag = drag.
// - Answer tiles (Quizkoorts): A–D, nothing else.
import { h } from './core/ui.js';
import { PAD_MODE } from '../../shared/binary.js';
import { BTN } from '../../shared/messages.js';
import { padLayout, labelSize } from './pad-layout.js';
import { dotText } from './core/dots.js';

// Dot label height per px of labelSize
// (a wider label shrinks to the max width in pad.css, so it always fits).
const DOT_HEIGHT = 1;

const DEAD = 0.15; // stick dead zone (fraction of the radius)
const TAP_MAX_MS = 900; // a touch shorter than this, without moving, is a click (before a long press)
const LONG_MS = 480; // a touch held this long, without moving, is a right click
const SLOP = 9; // px a tap may move
const SMOOTH = 0.5; // trackpad speed: how much the last move counts (uneven touch events)
// Dragging: phone px → delta units (the laptop scales them), per setting.
export const PAD_SPEEDS = Object.freeze({ S: 0.7, M: 1, L: 1.45 });

// Trackpad acceleration: slow moves are precise, fast moves cross the screen.
export function trackGain(pxPerMs) {
  return 1.1 + Math.min(2.6, Math.max(0, pxPerMs - 0.15) * 2.2);
}

// area: element to fill. spec: PADS entry. sender: createPadSender().
// opts: { hand, size, speed, onPress(kind) } – onPress for haptics.
export function createPadControls(area, spec, sender, { hand = 'right', size = 'M', speed = 'M', onPress = null } = {}) {
  const root = h('div', { class: 'pc', 'data-mode': spec.mode, 'data-hand': hand, 'aria-hidden': 'true' });
  area.append(root);
  const offs = [];
  const gain = PAD_SPEEDS[speed] ?? 1;
  const listen = (el, type, fn, opts) => {
    el.addEventListener(type, fn, opts);
    offs.push(() => el.removeEventListener(type, fn, opts));
  };
  const lookMode = spec.mode === 'twin' ? (spec.look === 'stick' ? PAD_MODE.STICK : PAD_MODE.DELTA) : spec.mode === 'pointer' ? PAD_MODE.DELTA : PAD_MODE.NONE;
  sender.setMode(lookMode);

  let layout = null;
  let parts = [];

  // --- Floating stick (left stick, and the aim stick of Tank Tumult) --------------
  function floatingStick(zoneRect, home, radius, knobR, onMove, cls) {
    const zone = h('div', { class: `pc__zone ${cls}` });
    const base = h('div', { class: 'pc__base' });
    const knob = h('div', { class: 'pc__knob' });
    base.append(knob);
    zone.append(base);
    place(zone, zoneRect);
    const size = radius * 2;
    base.style.width = base.style.height = `${size}px`;
    knob.style.width = knob.style.height = `${knobR * 2}px`;
    const rest = () => {
      base.style.left = `${home.x - zoneRect.x - radius}px`;
      base.style.top = `${home.y - zoneRect.y - radius}px`;
      knob.style.transform = '';
      base.classList.remove('is-active');
    };
    rest();
    let id = null;
    let ox = 0;
    let oy = 0;
    zone.addEventListener('pointerdown', (e) => {
      if (id !== null) return;
      id = e.pointerId;
      zone.setPointerCapture?.(id);
      const r = zone.getBoundingClientRect();
      // The base where the thumb lands, but entirely inside the zone.
      const cx = Math.min(r.width - radius, Math.max(radius, e.clientX - r.left));
      const cy = Math.min(r.height - radius, Math.max(radius, e.clientY - r.top));
      ox = r.left + cx;
      oy = r.top + cy;
      base.style.left = `${cx - radius}px`;
      base.style.top = `${cy - radius}px`;
      base.classList.add('is-active');
      move(e);
      e.preventDefault();
    });
    const move = (e) => {
      if (e.pointerId !== id) return;
      let dx = e.clientX - ox;
      let dy = e.clientY - oy;
      const len = Math.hypot(dx, dy);
      if (len > radius) {
        dx = (dx / len) * radius;
        dy = (dy / len) * radius;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      let x = dx / radius;
      let y = dy / radius;
      if (Math.hypot(x, y) < DEAD) x = y = 0;
      onMove(x, y);
    };
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      rest();
      onMove(0, 0);
    };
    zone.addEventListener('pointermove', move);
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    return zone;
  }

  // --- Look pad: drag = movement ---------------------------------------------------
  function lookPad(zoneRect) {
    const zone = h('div', { class: 'pc__zone pc__zone--look' }, h('span', { class: 'pc__hint' }, 'Sleep om te kijken'));
    place(zone, zoneRect);
    dragDelta(zone, (dx, dy) => sender.addDelta(dx * gain, dy * gain));
    return zone;
  }

  // Calls fn(dx, dy, e) for every move of one finger on el.
  function dragDelta(el, fn) {
    let id = null;
    let lx = 0;
    let ly = 0;
    el.addEventListener('pointerdown', (e) => {
      if (id !== null) return;
      id = e.pointerId;
      el.setPointerCapture?.(id);
      lx = e.clientX;
      ly = e.clientY;
      e.preventDefault();
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      fn(e.clientX - lx, e.clientY - ly, e);
      lx = e.clientX;
      ly = e.clientY;
    });
    const end = (e) => { if (e.pointerId === id) id = null; };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  // --- Trackpad ------------------------------------------------------------------
  function trackpad(r) {
    // A long press is the right button only where the game has one (Mijnenveger: flag).
    const hasRight = spec.buttons.some((b) => b.bit === BTN.B);
    const rightName = spec.buttons.find((b) => b.bit === BTN.B)?.label.toLowerCase();
    const pad = h('div', { class: 'pc__track' },
      h('span', { class: 'pc__hint' }, 'Sleep: pijltje', h('br'), 'Tik: klik',
        hasRight ? h('span', {}, h('br'), `Lang drukken: ${rightName}`) : null));
    place(pad, r);
    let id = null;
    let t0 = 0;
    let moved = 0;
    let lx = 0;
    let ly = 0;
    let lt = 0;
    let v = 0; // smoothed speed, px/ms
    let longTimer = 0;
    let used = false; // the long press already fired
    pad.addEventListener('pointerdown', (e) => {
      if (id !== null) return;
      id = e.pointerId;
      pad.setPointerCapture?.(id);
      t0 = performance.now();
      lt = e.timeStamp;
      v = 0;
      lx = e.clientX;
      ly = e.clientY;
      moved = 0;
      used = false;
      pad.classList.add('is-touch');
      clearTimeout(longTimer);
      if (hasRight) longTimer = setTimeout(() => {
        if (moved > SLOP) return;
        used = true;
        sender.tap(BTN.B); // right button
        onPress?.('long');
        flash(pad);
      }, LONG_MS);
      e.preventDefault();
    });
    pad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const now = e.timeStamp; // when it happened, not when we got to it
      const mx = e.clientX - lx;
      const my = e.clientY - ly;
      const dist = Math.hypot(mx, my);
      moved += dist;
      v += (dist / Math.max(4, now - lt) - v) * SMOOTH;
      const g = trackGain(v) * gain;
      sender.addDelta(mx * g, my * g);
      lx = e.clientX;
      ly = e.clientY;
      lt = now;
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      clearTimeout(longTimer);
      pad.classList.remove('is-touch');
      if (e.type === 'pointerup' && !used && moved <= SLOP && performance.now() - t0 < (hasRight ? LONG_MS : TAP_MAX_MS)) {
        sender.tap(BTN.A); // click
        onPress?.('tap');
        flash(pad);
      }
    };
    pad.addEventListener('pointerup', end);
    pad.addEventListener('pointercancel', end);
    offs.push(() => clearTimeout(longTimer));
    return pad;
  }

  function flash(el) {
    el.classList.remove('is-flash');
    void el.offsetWidth; // restart the animation
    el.classList.add('is-flash');
  }

  // --- Buttons -------------------------------------------------------------------
  function button(b) {
    const answer = b.kind === 'answer';
    // Labels in printer dots (the text stays for screen readers and tests);
    // the dot height follows labelSize, so every label still fits its button.
    const label = answer ? h('span', {}, b.label) : h('span', { class: 'pc__label' }, h('span', { class: 'visually-hidden' }, b.label), dotText(b.label, { cls: 'dots--vet' }));
    const el = h('div', { class: `pc__btn pc__btn--${b.kind}`, 'data-bit': String(b.bit) }, label);
    if (answer) el.dataset.answer = b.label;
    else {
      const size = labelSize(b.label, b);
      el.style.fontSize = `${size}px`;
      label.lastChild.style.height = `${Math.round(size * DOT_HEIGHT)}px`;
    }
    place(el, b);
    const aims = b.kind === 'main' && spec.mode === 'twin';
    let id = null;
    let ox = 0;
    let oy = 0;
    let lx = 0;
    let ly = 0;
    el.addEventListener('pointerdown', (e) => {
      if (id !== null) return;
      id = e.pointerId;
      el.setPointerCapture?.(id);
      ox = lx = e.clientX;
      oy = ly = e.clientY;
      el.classList.add('is-down');
      sender.press(b.bit);
      onPress?.(b.kind);
      e.preventDefault();
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id || !aims) return;
      if (lookMode === PAD_MODE.DELTA) sender.addDelta((e.clientX - lx) * gain, (e.clientY - ly) * gain);
      else {
        // Fire + aim: the offset from where the thumb went down is the aim stick.
        const r = layout.look.radius;
        let x = (e.clientX - ox) / r;
        let y = (e.clientY - oy) / r;
        const len = Math.hypot(x, y);
        if (len > 1) { x /= len; y /= len; }
        if (len > DEAD) sender.setRight(x, y);
      }
      lx = e.clientX;
      ly = e.clientY;
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      el.classList.remove('is-down');
      if (e.type === 'pointercancel') sender.cancel(b.bit); // not a release: no click on the laptop
      else sender.release(b.bit);
      if (aims && lookMode === PAD_MODE.STICK) sender.setRight(0, 0);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    return el;
  }

  function place(el, r) {
    el.style.left = `${r.x}px`;
    el.style.top = `${r.y}px`;
    el.style.width = `${r.w}px`;
    el.style.height = `${r.h}px`;
  }

  // --- Build / rebuild -----------------------------------------------------------
  function build() {
    const r = area.getBoundingClientRect();
    if (!r.width || !r.height) return;
    // Everything let go (cancelled: turning the phone mid-drag must not click).
    if (layout) sender.cancel();
    sender.setStick(0, 0);
    if (lookMode === PAD_MODE.STICK) sender.setRight(0, 0);
    for (const p of parts) p.remove();
    layout = padLayout(spec, { w: r.width, h: r.height, hand, size });
    root.dataset.orientation = layout.landscape ? 'landscape' : 'portrait';
    parts = [];
    const L = layout;
    if (L.look) {
      parts.push(L.look.kind === 'stick'
        ? floatingStick(L.look.zone, { x: L.look.zone.x + L.look.zone.w * 0.45, y: L.look.zone.y + L.look.zone.h * 0.4 }, L.look.radius, L.look.knob, (x, y) => sender.setRight(x, y), 'pc__zone--aim')
        : lookPad(L.look.zone));
    }
    if (L.stick) parts.push(floatingStick(L.stick.zone, L.stick.home, L.stick.radius, L.stick.knob, (x, y) => sender.setStick(x, y), 'pc__zone--stick'));
    if (L.trackpad) parts.push(trackpad(L.trackpad));
    for (const b of L.buttons) parts.push(button(b));
    root.append(...parts);
  }

  build();
  let raf = 0;
  const rebuild = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(build);
  };
  listen(window, 'resize', rebuild);
  listen(window, 'orientationchange', rebuild);
  listen(root, 'contextmenu', (e) => e.preventDefault());

  return {
    get layout() { return layout; },
    destroy() {
      cancelAnimationFrame(raf);
      for (const off of offs) off();
      sender.cancel();
      sender.setStick(0, 0);
      sender.setMode(PAD_MODE.NONE);
      root.remove();
    },
  };
}
