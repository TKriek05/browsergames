// Game loop: requestAnimationFrame with a fixed timestep for logic and an
// interpolation factor (alpha) for rendering. rAF stops in background tabs;
// when the tab comes back we skip the missed time instead of fast-forwarding.

const MAX_FRAME_S = 0.25;

// One requestAnimationFrame for several loops (splitscreen: all panes are
// updated and drawn one after the other in the same frame).
export function createTicker() {
  const fns = new Set();
  let raf = 0;
  function tick(ts) {
    raf = requestAnimationFrame(tick);
    for (const fn of fns) fn(ts);
  }
  return {
    add(fn) {
      fns.add(fn);
      if (!raf) raf = requestAnimationFrame(tick);
    },
    remove(fn) {
      fns.delete(fn);
      if (!fns.size && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    get size() {
      return fns.size;
    },
  };
}

// ticker: optional shared frame source (createTicker); without it the loop
// asks for its own animation frames.
export function createLoop({ step = 1 / 60, update, render, ticker = null }) {
  let acc = 0;
  let last = 0;
  let raf = 0;
  let running = false;

  function frame(ts) {
    if (!ticker) raf = requestAnimationFrame(frame);
    const now = ts / 1000;
    let dt = last ? now - last : 0;
    last = now;
    if (dt > MAX_FRAME_S) dt = step; // tab was hidden or the device hiccuped
    acc += dt;
    while (acc >= step) {
      update(step);
      acc -= step;
    }
    render(acc / step);
  }

  function onVisibility() {
    if (document.visibilityState === 'visible') {
      last = 0;
      acc = 0;
    }
  }

  return {
    start() {
      if (running) return;
      running = true;
      last = 0;
      acc = 0;
      document.addEventListener('visibilitychange', onVisibility);
      if (ticker) ticker.add(frame);
      else raf = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      if (ticker) ticker.remove(frame);
      else cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
    },
    get running() {
      return running;
    },
  };
}
