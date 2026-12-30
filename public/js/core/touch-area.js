// Games that also take taps on their canvas: on a touch screen the joystick
// layer lies over it, so they listen one level up. In splitscreen that is the
// pane, never the whole view: a click would reach the game of every player.
const TOUCH_LAYER = '.touch';

// The element around the canvas and its touch layer, of this player only.
export function touchArea(canvas) {
  return canvas.closest('.split__body') ?? canvas.closest('.view--game') ?? canvas;
}

// Panels, dialogs and buttons lie inside that area too: only a press on the
// canvas or on the touch layer is meant for the game.
export function isGameTap(target, canvas) {
  return target === canvas || !!target?.closest?.(TOUCH_LAYER);
}
