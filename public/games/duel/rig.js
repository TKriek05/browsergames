// Kermisknokkers: a small vector puppet. One rig for every character; the
// look (colours, hat, skirt, held thing) comes from looks.js and the pose
// (angles per limb) from poses.js. Drawn in world units: origin at the feet,
// x forward (the way the fighter faces), y up.
//
// Angles are measured from straight down, positive = forward. A knee bends
// backwards (k), an elbow forwards (e).

const THIGH = 0.48;
const SHIN = 0.47;
const UPPER = 0.32;
const FORE = 0.3;
const TORSO = 0.55;
const HEAD_R = 0.17;
const LIMB = 0.15;

// Scratch points and limb results: drawing allocates nothing per frame.
const pt = { x: 0, y: 0 };
const knee = { x: 0, y: 0 };
const end = { x: 0, y: 0 };
const foot = { x: 0, y: 0 };
const backHand = { ex: 0, ey: 0 };
const frontHand = { ex: 0, ey: 0 };
function along(x, y, a, len, out = pt) {
  out.x = x + Math.sin(a) * len;
  out.y = y - Math.cos(a) * len;
  return out;
}

// Hip height that puts the lowest foot on the floor.
export function standHeight(pose) {
  let h = 0;
  for (let i = 0; i < 2; i++) {
    const a = pose.legs[i][0];
    h = Math.max(h, THIGH * Math.cos(a) + SHIN * Math.cos(a - pose.legs[i][1]));
  }
  return h;
}

// Draws a two-part limb; the end point goes into `out` ({ x, y } or { ex, ey }).
function limb(ctx, x, y, a1, l1, a2, l2, color, width, out) {
  const k = along(x, y, a1, l1, knee);
  const e = along(k.x, k.y, a2, l2, end);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(k.x, k.y);
  ctx.lineTo(e.x, e.y);
  ctx.stroke();
  if (out.ex !== undefined) {
    out.ex = e.x;
    out.ey = e.y;
  } else {
    out.x = e.x;
    out.y = e.y;
  }
  return out;
}

export function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${c(n >> 16)}, ${c((n >> 8) & 255)}, ${c(n & 255)})`;
}

// Draw a fighter. sx, sy: screen position of the feet; k: pixels per unit;
// face: 1 = right; pose from poses.js; look from looks.js; t: seconds (for idle motion).
export function drawPuppet(ctx, look, pose, sx, sy, k, face, t, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(sx, sy);
  ctx.scale(k * face, -k);
  if (pose.rot) {
    ctx.translate(0, 0.5);
    ctx.rotate(-pose.rot);
    ctx.translate(0, -0.5);
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const hipY = pose.hip ?? standHeight(pose);
  const hx = pose.dx ?? 0;
  const lean = pose.lean ?? 0;
  const shx = hx + Math.sin(lean) * TORSO;
  const shy = hipY + Math.cos(lean) * TORSO;
  const back = look.dark;

  // Back limbs first, a bit darker.
  const bl = pose.legs[0];
  const fl = pose.legs[1];
  const fa = pose.arms[0];
  const ba = pose.arms[1];
  limb(ctx, hx - 0.05, hipY, bl[0], THIGH, bl[0] - bl[1], SHIN, back.bottom, LIMB, foot);
  shoe(ctx, foot, back.shoe, bl[0] - bl[1]);
  const bh = limb(ctx, shx - 0.05, shy - 0.05, ba[0], UPPER, ba[0] + ba[1], FORE, back.top, LIMB * 0.85, backHand);
  hand(ctx, bh.ex, bh.ey, back.skin);
  look.behind?.(ctx, hx, hipY, shx, shy, pose, t);

  // Body.
  ctx.fillStyle = look.top;
  ctx.beginPath();
  const w = look.bulk;
  ctx.moveTo(hx - w * 0.8, hipY - 0.05);
  ctx.lineTo(hx + w * 0.8, hipY - 0.05);
  ctx.lineTo(shx + w, shy);
  ctx.lineTo(shx - w, shy);
  ctx.closePath();
  ctx.fill();
  look.body?.(ctx, hx, hipY, shx, shy, w, pose);

  // Head.
  const hdx = shx + Math.sin(lean) * (HEAD_R + 0.05);
  const hdy = shy + Math.cos(lean) * (HEAD_R + 0.05);
  ctx.fillStyle = look.skin;
  ctx.beginPath();
  ctx.arc(hdx, hdy, HEAD_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1d1b22';
  ctx.beginPath();
  ctx.arc(hdx + 0.08, hdy + 0.03, 0.025, 0, Math.PI * 2);
  ctx.fill();
  if (pose.hurt) {
    ctx.strokeStyle = '#1d1b22';
    ctx.lineWidth = 0.025;
    ctx.beginPath();
    ctx.moveTo(hdx + 0.05, hdy - 0.07);
    ctx.lineTo(hdx + 0.13, hdy - 0.05);
    ctx.stroke();
  }
  look.head(ctx, hdx, hdy, HEAD_R, t);

  // Front limbs.
  limb(ctx, hx + 0.05, hipY, fl[0], THIGH, fl[0] - fl[1], SHIN, look.bottom, LIMB, foot);
  shoe(ctx, foot, look.shoe, fl[0] - fl[1]);
  const fh = limb(ctx, shx + 0.05, shy - 0.05, fa[0], UPPER, fa[0] + fa[1], FORE, look.top, LIMB * 0.85, frontHand);
  hand(ctx, fh.ex, fh.ey, look.skin);
  if (pose.item !== false) look.item?.(ctx, fh.ex, fh.ey, fa[0] + fa[1], pose, t);
  ctx.restore();
}

function hand(ctx, x, y, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, 0.075, 0, Math.PI * 2);
  ctx.fill();
}

function shoe(ctx, p, color, a) {
  ctx.fillStyle = color;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(a);
  ctx.beginPath();
  ctx.ellipse(0.06, -0.02, 0.13, 0.06, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
