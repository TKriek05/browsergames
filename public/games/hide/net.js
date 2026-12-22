// Verstoppertje client: snapshot decoding (layout: server/games/hide-view.js)
// and the local copy of the prop table (seeded, kept up to date by the
// prop poses in every snapshot).
import { HD, NO_SPOT, generateSpots, PROP_TYPES } from '../../../shared/games/hide.js';

export const PLAYER_FLAG = { SEEKER: 1, FOUND: 2, BOT: 4, CONNECTED: 8 };
const iq = (v) => v / HD.Q;
const i16ToYaw = (v) => (v / 32767) * Math.PI; // seeker angle

export function decode(r, time) {
  const s = { time, phase: r.u8(), endsAt: 0, round: 0, rounds: 0, seeker: 255, seed: 0 };
  s.endsAt = time + (r.u16() / 10) * 1000;
  s.round = r.u8();
  s.rounds = r.u8();
  s.seeker = r.u8();
  s.seed = r.u32();
  s.sx = iq(r.u16());
  s.sy = iq(r.u16());
  s.syaw = i16ToYaw(r.i16());
  s.spitch = r.i8() / 100;
  s.sack = r.u16();
  s.players = [];
  for (let n = r.u8(); n > 0; n--) {
    const p = { slot: r.u8(), score: r.u8(), flags: r.u8(), spot: r.u8() };
    p.found = (p.flags & PLAYER_FLAG.FOUND) !== 0;
    s.players.push(p);
  }
  const n = r.u8();
  s.props = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    s.props[i * 3] = r.u8();
    s.props[i * 3 + 1] = iq(r.u16());
    s.props[i * 3 + 2] = iq(r.u16());
  }
  s.hiders = null;
  if (r.remaining > 0) {
    s.hiders = [];
    for (let n = r.u8(); n > 0; n--) {
      const h = { slot: r.u8(), mode: 0, type: 0, spot: 0, ack: 0, x: 0, y: 0 };
      const mt = r.u8();
      h.mode = mt & 3;
      h.type = mt >> 2;
      h.spot = r.u8();
      h.ack = r.u16();
      if (h.mode === 0 /* ROAM */) {
        h.x = iq(r.u16());
        h.y = iq(r.u16());
      }
      s.hiders.push(h);
    }
  }
  return s;
}

// The props of the current round: generated from the seed, then moved by
// the poses in the snapshots. `sx/sy` are the smoothly shown positions.
export function createTable(map) {
  let t = null;
  let seed = -1;
  const kinds = new Uint8Array(PROP_TYPES.length); // which kinds of props exist in this round
  return {
    kinds,
    get t() { return t; },
    // Returns true when a new round (seed) started.
    sync(s) {
      let fresh = false;
      if (s.seed !== seed) {
        seed = s.seed;
        t = generateSpots(map, seed);
        t.sx = new Float32Array(t.x);
        t.sy = new Float32Array(t.y);
        t.hop = new Float32Array(t.count);
        t.found = new Uint8Array(t.count);
        kinds.fill(0);
        for (const k of t.type) kinds[k] = 1;
        fresh = true;
      }
      for (let i = 0; i < s.props.length; i += 3) {
        const k = s.props[i];
        if (k >= t.count) continue;
        t.x[k] = s.props[i + 1];
        t.y[k] = s.props[i + 2];
      }
      t.found.fill(0);
      for (const p of s.players) if (p.found && p.spot !== NO_SPOT && p.spot < t.count) t.found[p.spot] = 1;
      return fresh;
    },
    // Glide the shown positions towards the real ones; hop while moving.
    glide(dt) {
      if (!t) return;
      const k = Math.min(1, dt * 10);
      for (let i = 0; i < t.count; i++) {
        const dx = t.x[i] - t.sx[i];
        const dy = t.y[i] - t.sy[i];
        const moving = Math.abs(dx) + Math.abs(dy) > 0.02;
        t.sx[i] += dx * k;
        t.sy[i] += dy * k;
        t.hop[i] = Math.max(0, Math.min(1, t.hop[i] + (moving ? dt * 6 : -dt * 4)));
      }
    },
  };
}
