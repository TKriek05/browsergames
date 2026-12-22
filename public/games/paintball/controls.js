// Spetterveld controls: mouse look via pointer lock (click the field; if the
// browser refuses, drag with the left button), touch look by dragging on the
// right half, and the mouse button to fire. Turning (left/right) and looking
// up/down are collected here and taken by the game with take() / takePitch().
const MOUSE_SENS = 0.0026; // rad per pixel
const TOUCH_SENS = 0.007;
const CLICK_SLOP = 8; // px: moving more than this with the button down is a drag

export function createControls(canvas, touch) {
  const c = {
    locked: false,
    lockFailed: false,
    mouseFire: false,
    clicks: 0, // clicks since takeClick(): also taps shorter than a tick; a drag to look around is not a click
    turn: 0,
    tilt: 0,
    // Turning since the last call (radians).
    take() {
      const t = c.turn;
      c.turn = 0;
      return t;
    },
    takeClick() {
      const n = c.clicks;
      c.clicks = 0;
      return n > 0;
    },
    // Looking up (> 0) or down since the last call (radians).
    takePitch() {
      const t = c.tilt;
      c.tilt = 0;
      return t;
    },
    destroy: null,
  };
  let lookId = null;
  let lookX = 0;
  let lookY = 0;
  let wasLocked = false;
  let dragged = -1; // pixels moved since the button went down (without pointer lock), -1 = not down
  // Right after Esc a browser refuses a new lock for a moment: that is no
  // reason to give up on it, the next click tries again.
  const failed = () => { if (!wasLocked) c.lockFailed = true; };
  const onClick = () => {
    if (touch || c.locked || c.lockFailed) return;
    try {
      const p = canvas.requestPointerLock?.();
      p?.catch?.(failed);
    } catch {
      failed();
    }
  };
  const onLockChange = () => {
    c.locked = document.pointerLockElement === canvas;
    if (c.locked) wasLocked = true;
    else c.mouseFire = false;
  };
  const onLockError = failed;
  const onMove = (e) => {
    if (c.locked || (c.lockFailed && e.buttons & 1 && e.pointerType === 'mouse')) {
      c.turn += e.movementX * MOUSE_SENS;
      c.tilt -= e.movementY * MOUSE_SENS;
      if (dragged >= 0) dragged += Math.abs(e.movementX) + Math.abs(e.movementY);
    }
  };
  const onDown = (e) => {
    if (e.pointerType === 'touch') {
      if (lookId === null) {
        lookId = e.pointerId;
        lookX = e.clientX;
        lookY = e.clientY;
      }
      return;
    }
    if (e.button !== 0 || (!c.locked && !c.lockFailed)) return;
    c.mouseFire = true;
    if (c.locked) c.clicks++;
    else dragged = 0;
  };
  const onTouchMove = (e) => {
    if (e.pointerId !== lookId) return;
    c.turn += (e.clientX - lookX) * TOUCH_SENS;
    c.tilt -= (e.clientY - lookY) * TOUCH_SENS;
    lookX = e.clientX;
    lookY = e.clientY;
  };
  const onUp = (e) => {
    if (e.pointerId === lookId) lookId = null;
    if (e.pointerType !== 'touch' && e.button === 0) {
      c.mouseFire = false;
      if (e.type === 'pointerup' && dragged >= 0 && dragged < CLICK_SLOP) c.clicks++;
      dragged = -1;
    }
  };
  const menu = (e) => e.preventDefault();
  canvas.addEventListener('click', onClick);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onTouchMove);
  canvas.addEventListener('contextmenu', menu);
  document.addEventListener('pointerlockchange', onLockChange);
  document.addEventListener('pointerlockerror', onLockError);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  c.destroy = () => {
    canvas.removeEventListener('click', onClick);
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('pointermove', onTouchMove);
    canvas.removeEventListener('contextmenu', menu);
    document.removeEventListener('pointerlockchange', onLockChange);
    document.removeEventListener('pointerlockerror', onLockError);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    if (document.pointerLockElement === canvas) document.exitPointerLock?.();
  };
  return c;
}
