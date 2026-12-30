// Virtual pointer on the laptop, driven by the phone's trackpad (games with
// PADS[id].mode 'pointer': board games, cards, aiming with the mouse).
//
// The phone sends movement (PAD_MODE.DELTA, phone px) and two buttons:
// BTN.A = left button (a tap on the trackpad, or the main button held for a
// drag), BTN.B = right button (a long press: a flag in Mijnenveger). We draw
// an arrow and dispatch synthetic pointer events, the way a mouse would:
//
// - only to elements inside the game area (`area`), never to the HUD, the
//   lobby or a dialog outside it, and never to a form field (no focus theft:
//   synthetic events never move the focus, and inputs are skipped anyway);
// - while the left button is down, every event goes to the element it went
//   down on (like pointer capture), so dragging off the canvas keeps working;
// - PAD_MODE.CANCEL, or no news for PAD_STALE_MS, lets go with pointercancel
//   (never pointerup/click): games must not act on pointercancel;
// - hover events (over/out/enter/leave) when the element under it changes;
// - pointerType 'mouse', one fixed pointerId. Games must not call
//   setPointerCapture for an untrusted event (it throws for this id).
import { BTN } from '../../shared/messages.js';
import { PAD_MODE } from '../../shared/binary.js';
import { PAD_STALE_MS } from '../../shared/constants.js';

export const VPOINTER_ID = 4242;
const NO_BUBBLE = new Set(['pointerenter', 'pointerleave']);
const GAIN = 1.6; // laptop CSS px per phone px (the phone already accelerates)
const IDLE_MS = 6000; // the arrow fades after this long without movement
// Never: form fields (and labels that click them), links, disabled controls,
// and anything marked data-pad="no" (host actions such as "Terug naar lobby":
// a leaked pairing token must not act for the whole room).
const SKIP = 'input, textarea, select, label, a, [contenteditable], :disabled, [aria-disabled="true"], [data-pad="no"]';

// area: the element the pointer may act in. root: where the arrow lives.
// doc/win: injectable for tests.
export function createVirtualPointer(area, { root = area, color = 0, doc = document, win = window } = {}) {
  const arrow = doc.createElement('div');
  arrow.className = 'vpointer';
  arrow.setAttribute('aria-hidden', 'true');
  arrow.dataset.color = String(color);
  arrow.hidden = true;
  root.append(arrow);

  let x = 0;
  let y = 0;
  let placed = false;
  let prev = 0; // buttons of the last state
  let down = null; // element the left button went down on
  let movedAt = 0;
  let idleTimer = 0;
  let staleTimer = 0; // no state from the phone for a while: let go (like Input)
  let hover = null; // element the arrow is over (for pointerover/leave)
  let blocked = 0; // after a reset: buttons that count again only once seen released

  const PE = win.PointerEvent ?? win.MouseEvent;
  const ME = win.MouseEvent;

  function bounds() {
    return area.getBoundingClientRect();
  }

  function place() {
    if (placed) return;
    const r = bounds();
    x = r.left + r.width / 2;
    y = r.top + r.height / 2;
    placed = true;
  }

  function draw() {
    arrow.hidden = false;
    arrow.classList.remove('is-idle');
    arrow.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    movedAt = win.performance?.now?.() ?? Date.now();
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => arrow.classList.add('is-idle'), IDLE_MS);
  }

  // The element under the arrow, if the pointer may touch it.
  function targetAt() {
    const el = doc.elementFromPoint(x, y);
    if (!el || el === arrow || !area.contains(el)) return null;
    if (el.closest?.(SKIP)) return null;
    return el;
  }

  // The element under the arrow changed: out/leave the old one, over/enter the new one.
  function hoverTo(el) {
    if (el === hover) return;
    const old = hover;
    hover = el;
    if (old) {
      fire(old, 'pointerout', -1, heldMask());
      fire(old, 'pointerleave', -1, heldMask());
    }
    if (el) {
      fire(el, 'pointerover', -1, heldMask());
      fire(el, 'pointerenter', -1, heldMask());
    }
  }

  function fire(el, type, button, buttons, dx = 0, dy = 0) {
    if (!el) return;
    const init = {
      bubbles: !NO_BUBBLE.has(type), cancelable: true, composed: true, view: win,
      clientX: x, clientY: y, screenX: x, screenY: y, movementX: dx, movementY: dy,
      button, buttons, pointerId: VPOINTER_ID, pointerType: 'mouse', isPrimary: true, width: 1, height: 1,
    };
    const Ctor = type.startsWith('pointer') ? PE : ME;
    el.dispatchEvent(new Ctor(type, init));
  }

  function heldMask() {
    return (prev & BTN.A ? 1 : 0) | (prev & BTN.B ? 2 : 0);
  }

  function move(dx, dy) {
    place();
    const r = bounds();
    const nx = Math.min(r.right - 1, Math.max(r.left, x + dx * GAIN));
    const ny = Math.min(r.bottom - 1, Math.max(r.top, y + dy * GAIN));
    const mx = nx - x;
    const my = ny - y;
    x = nx;
    y = ny;
    draw();
    // While a button is down the element it went down on keeps everything
    // (capture); otherwise enter/leave like a mouse, so hover effects end.
    if (!down) hoverTo(targetAt());
    fire(down ?? hover, 'pointermove', -1, heldMask(), mx, my);
  }

  function pressLeft() {
    place();
    draw();
    down = targetAt();
    hoverTo(down);
    fire(down, 'pointerdown', 0, 1 | (prev & BTN.B ? 2 : 0));
  }

  // click = false: the phone is gone, cancel instead of release (Minigolf
  // must not take a shot nobody meant).
  function releaseLeft(click = true) {
    const el = down;
    down = null;
    if (!el) return;
    fire(el, click ? 'pointerup' : 'pointercancel', 0, prev & BTN.B ? 2 : 0);
    // A click only where it went down (like a real mouse), and only if it is still there.
    const over = targetAt();
    if (click && over && (over === el || el.contains?.(over))) fire(el, 'click', 0, 0);
    if (click) hoverTo(over);
  }

  function pressRight() {
    place();
    draw();
    const el = targetAt();
    fire(el, 'pointerdown', 2, 2 | (prev & BTN.A ? 1 : 0));
    fire(el, 'contextmenu', 2, 2);
    fire(el, 'pointerup', 2, prev & BTN.A ? 1 : 0);
  }

  return {
    get x() { return x; },
    get y() { return y; },
    get pressed() { return down !== null; },
    element: arrow,

    // A state from the phone (Session 'pad' event).
    feed(p) {
      clearTimeout(staleTimer);
      if (p.mode === PAD_MODE.CANCEL) this.reset();
      if (p.buttons) staleTimer = setTimeout(() => this.reset(), PAD_STALE_MS);
      if (p.mode === PAD_MODE.DELTA && (p.rx || p.ry)) move(p.rx, p.ry);
      blocked &= p.buttons; // a button that was let go counts again
      const now = p.buttons & (BTN.A | BTN.B) & ~blocked;
      const went = now & ~prev;
      const left = prev & ~now;
      if (went & BTN.A) pressLeft();
      if (went & BTN.B) pressRight();
      prev = now;
      if (left & BTN.A) releaseLeft();
    },

    // Phone gone, cancelled or unpaired: let go without a click. A button
    // that is still held after this (wifi hiccup) only counts again once it
    // has been released, so it never presses a second time.
    reset() {
      clearTimeout(staleTimer);
      if (down) {
        prev &= ~BTN.A;
        releaseLeft(false);
      }
      blocked = BTN.A | BTN.B;
      prev = 0;
      hoverTo(null); // hover effects (the floating disc) end
      arrow.hidden = true;
    },

    idleFor() {
      return (win.performance?.now?.() ?? Date.now()) - movedAt;
    },

    destroy() {
      this.reset();
      clearTimeout(idleTimer);
      arrow.remove();
    },
  };
}
