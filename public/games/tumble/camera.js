// Tuimelrace camera: the player turns it round the runner (yaw), looks a bit
// up or down, and can switch to first person. Pure maths, no DOM and no 3D
// library (test/tumble-camera.test.js). Client only: the server never knows
// which way you look, it gets the direction you walk in the world.
//
// Game coordinates: x = right, y = forward along the course, z = up.
// yaw 0 looks along the course, yaw > 0 to the right.
export const CAM = {
  BACK: 11, // chase camera: distance behind …
  UP: 7.2, // … and height above the runner
  LOOK_Z: 1.4,
  AHEAD: 9, // it looks at a point this far in front of the runner
  FOV: 0.95,
  LIFT_MIN: -0.3, // chase camera lower / higher (radians round the runner)
  LIFT_MAX: 0.6,
  EYE: 1.62, // first person: eye height (the runner is 2 high)
  EYE_FOV: 1.2,
  EYE_PITCH: -0.2, // looks a little down, so you see the edge you jump from
  PITCH_MIN: -1.15,
  PITCH_MAX: 0.5,
  SWITCH_S: 0.28, // gliding between the two views
};

const TAU = Math.PI * 2;
export const wrap = (a) => a - Math.round(a / TAU) * TAU;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const mix = (a, b, t) => a + (b - a) * t;

export function createCamera({ reducedMotion = false } = {}) {
  const c = {
    yaw: 0,
    lift: 0, // chase camera
    pitch: CAM.EYE_PITCH, // first person
    first: false, // what the player chose
    blend: 0, // 0 = chase camera, 1 = first person

    turn(right, up) {
      c.yaw = wrap(c.yaw + right);
      if (c.first) c.pitch = clamp(c.pitch + up, CAM.PITCH_MIN, CAM.PITCH_MAX);
      else c.lift = clamp(c.lift - up, CAM.LIFT_MIN, CAM.LIFT_MAX);
    },

    // Straight ahead again.
    recenter() {
      c.yaw = 0;
      c.lift = 0;
      c.pitch = CAM.EYE_PITCH;
    },

    toggle() {
      c.first = !c.first;
      return c.first;
    },

    // allowed: first person needs a runner of your own that is still racing.
    update(dt, allowed) {
      const want = c.first && allowed ? 1 : 0;
      if (reducedMotion) c.blend = want;
      else c.blend = clamp(c.blend + (want ? dt : -dt) / CAM.SWITCH_S, 0, 1);
    },

    // Stick (ax right, ay down, as Input gives it) → the same in the world:
    // "up" is where the camera looks.
    toWorld(ax, ay, out) {
      const s = Math.sin(c.yaw);
      const k = Math.cos(c.yaw);
      out.ax = ax * k - ay * s;
      out.ay = ax * s + ay * k;
      return out;
    },

    // Position and target. (cx, cy, cz): the smoothed runner position the
    // chase camera hangs on; (ex, ey, ez): the runner itself, for the eyes.
    place(cx, cy, cz, ex, ey, ez, out) {
      const s = Math.sin(c.yaw);
      const k = Math.cos(c.yaw);
      // Looking along the course the camera stays near the middle of the path;
      // the further you turn it, the more it hangs on the runner itself.
      const mid = k > 0 ? k * k : 0;
      const el = Math.cos(c.lift);
      const eu = Math.sin(c.lift);
      const h = CAM.UP - CAM.LOOK_Z;
      const back = CAM.BACK * el - h * eu;
      const up = h * el + CAM.BACK * eu;
      out.x = cx * (1 - 0.45 * mid) - s * back;
      out.y = cy - k * back;
      out.z = cz + CAM.LOOK_Z + up;
      out.tx = cx * (1 - 0.25 * mid) + s * CAM.AHEAD;
      out.ty = cy + k * CAM.AHEAD;
      out.tz = cz + CAM.LOOK_Z;
      out.fov = CAM.FOV;
      if (c.blend > 0) {
        const t = c.blend * c.blend * (3 - 2 * c.blend);
        const flat = Math.cos(c.pitch) * 10;
        const z = ez + CAM.EYE;
        out.x = mix(out.x, ex, t);
        out.y = mix(out.y, ey, t);
        out.z = mix(out.z, z, t);
        out.tx = mix(out.tx, ex + s * flat, t);
        out.ty = mix(out.ty, ey + k * flat, t);
        out.tz = mix(out.tz, z + Math.sin(c.pitch) * 10, t);
        out.fov = mix(CAM.FOV, CAM.EYE_FOV, t);
      }
      return out;
    },
  };
  return c;
}
