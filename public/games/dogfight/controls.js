// Luchtgevecht: steering with the mouse or trackpad. The cursor's offset from
// the centre is the stick: sideways turns, up and down moves the nose. Click
// (or tap the trackpad) fires; no other mouse button is needed.
const X_RANGE = 0.26; // of the width: full stick this far from the centre
const Y_RANGE = 0.32;
const DEAD = 0.06;

const axis = (v) => (Math.abs(v) < DEAD ? 0 : v < -1 ? -1 : v > 1 ? 1 : v);

export function createMouseStick(view) {
  const canvas = view.canvas;
  const mouse = {
    x: 0, y: 0, on: false, down: false,
    get ax() { return axis((mouse.x - view.width / 2) / (view.width * X_RANGE)); },
    get ay() { return axis((mouse.y - view.height / 2) / (view.height * Y_RANGE)); },
    destroy() {
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerdown', press);
      canvas.removeEventListener('pointerleave', leave);
      window.removeEventListener('pointerup', release);
      canvas.removeEventListener('contextmenu', menu);
    },
  };
  const move = (e) => {
    if (e.pointerType === 'touch') return;
    const p = view.toLogical(e.clientX, e.clientY);
    if (Math.hypot(p.x - mouse.x, p.y - mouse.y) > 2) mouse.on = true;
    mouse.x = p.x;
    mouse.y = p.y;
  };
  const press = (e) => {
    if (e.pointerType === 'touch' || e.button !== 0) return;
    move(e);
    mouse.on = true;
    mouse.down = true;
  };
  const release = () => { mouse.down = false; };
  const leave = () => { mouse.on = false; mouse.down = false; };
  const menu = (e) => e.preventDefault();
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerdown', press);
  canvas.addEventListener('pointerleave', leave);
  window.addEventListener('pointerup', release);
  canvas.addEventListener('contextmenu', menu);
  return mouse;
}
