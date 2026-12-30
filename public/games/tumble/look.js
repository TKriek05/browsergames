// Tuimelrace: turning the camera with the mouse or a finger.
// - Chase camera: drag with the right (or middle) mouse button. The left
//   button and moving the mouse stay what they were: running and jumping.
// - First person: click the field to catch the mouse (pointer lock), then
//   just look; left = jump, right = push. If the browser refuses the lock,
//   drag to look and click to jump.
// - Touch: drag anywhere outside the joystick and the buttons.
// The game takes the movement with take() and the clicks with takeClicks().
const MOUSE_SENS = 0.0028; // rad per px
const DRAG_SENS = 0.006;
const TOUCH_SENS = 0.0075;
const CLICK_SLOP = 8; // px: moving further with the button down is a drag

export function createLook(canvas, { firstPerson }) {
  const moved = { x: 0, y: 0 };
  const taken = { x: 0, y: 0 };
  const clicks = { jump: false, push: false };
  const out = { jump: false, push: false };
  let finger = null; // pointer id of the finger that turns the camera
  let button = -1; // mouse button that drags
  let dist = 0;
  let lx = 0;
  let ly = 0;
  let lastTouch = -1e9; // ms
  let refused = false;
  let everLocked = false;

  const look = {
    get locked() { return document.pointerLockElement === canvas; },
    get dragging() { return button >= 0; },
    // Just touched: the browser also sends mouse events for a tap; ignore those.
    get tapped() { return performance.now() - lastTouch < 800; },
    // Radians since the last call: x to the right, y up.
    take() {
      taken.x = moved.x;
      taken.y = moved.y;
      moved.x = moved.y = 0;
      return taken;
    },
    takeClicks() {
      out.jump = clicks.jump;
      out.push = clicks.push;
      clicks.jump = clicks.push = false;
      return out;
    },
    // Give the mouse back (chase camera, finished, game over).
    release() {
      if (look.locked) document.exitPointerLock?.();
    },
  };

  // Right after Esc a browser refuses a new lock for a moment; only a refusal
  // before the first lock means it will never work here.
  const onRefused = () => { if (!everLocked) refused = true; };
  const onLock = () => { if (look.locked) everLocked = true; };
  function lock() {
    if (!canvas.requestPointerLock) {
      refused = true;
      return;
    }
    try {
      canvas.requestPointerLock()?.catch?.(onRefused);
    } catch {
      onRefused();
    }
  }

  // Mouse: mouse events, because a second button pressed while one is held
  // (jump while you drag the camera) gives no pointerdown.
  const onMouseDown = (e) => {
    if (look.tapped) return;
    if (look.locked) {
      if (e.button === 0) clicks.jump = true;
      else if (e.button === 2) clicks.push = true;
      return;
    }
    const first = firstPerson();
    if (first && e.button === 0 && !refused) {
      lock();
      return;
    }
    if (button >= 0 || (!first && e.button === 0)) return;
    button = e.button;
    dist = 0;
    lx = e.clientX;
    ly = e.clientY;
    if (e.button === 1) e.preventDefault(); // no autoscroll
  };
  const drag = (e, k) => {
    const dx = e.clientX - lx;
    const dy = e.clientY - ly;
    lx = e.clientX;
    ly = e.clientY;
    dist += Math.abs(dx) + Math.abs(dy);
    moved.x += dx * k;
    moved.y -= dy * k;
  };
  const onMouseMove = (e) => {
    if (look.locked) {
      moved.x += (e.movementX || 0) * MOUSE_SENS;
      moved.y -= (e.movementY || 0) * MOUSE_SENS;
    } else if (button >= 0) {
      if (e.buttons) drag(e, DRAG_SENS);
      else button = -1; // let go outside the window
    }
  };
  const onMouseUp = (e) => {
    if (e.button !== button) return;
    // Without pointer lock a short click in first person still acts.
    if (firstPerson() && dist < CLICK_SLOP) {
      if (button === 0) clicks.jump = true;
      else if (button === 2) clicks.push = true;
    }
    button = -1;
  };
  const onDown = (e) => {
    if (e.pointerType !== 'touch' || finger !== null) return;
    finger = e.pointerId;
    lx = e.clientX;
    ly = e.clientY;
  };
  const onMove = (e) => { if (e.pointerId === finger) drag(e, TOUCH_SENS); };
  const onUp = (e) => {
    if (e.pointerType === 'touch') lastTouch = performance.now();
    if (e.pointerId === finger) finger = null;
  };
  const onMenu = (e) => e.preventDefault();

  const { style } = canvas;
  const touchAction = style.touchAction;
  style.touchAction = 'none';
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('contextmenu', onMenu);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  document.addEventListener('pointerlockchange', onLock);
  document.addEventListener('pointerlockerror', onRefused);

  look.destroy = () => {
    look.release();
    style.touchAction = touchAction;
    canvas.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mouseup', onMouseUp);
    canvas.removeEventListener('pointerdown', onDown);
    canvas.removeEventListener('contextmenu', onMenu);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    document.removeEventListener('pointerlockchange', onLock);
    document.removeEventListener('pointerlockerror', onRefused);
  };
  return look;
}
