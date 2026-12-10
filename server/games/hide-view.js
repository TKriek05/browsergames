// Verstoppertje snapshots. Two views, built once per snapshot each:
//   view 0 (seeker, spectators): only public facts. Hidden players are NOT in
//     it in any form: no slot, colour or id next to a prop, no extra entries,
//     and always the same number of bytes.
//   view 1 (hiders, found players, everyone after the round): view 0 plus
//     the hider list (who is which prop).
//
// Body (little-endian):
//   u8 phase, u16 deciseconds left, u8 round, u8 rounds, u8 seeker slot, u32 seed
//   seeker: u16 x, u16 y, i16 yaw, i8 pitch, u16 ack
//   u8 n × player [u8 slot, u8 score, u8 flags, u8 spot (only once found, else 255)]
//   u8 S × prop [u8 id, u16 x, u16 y]   (S = PROPS_PER_SNAP, ids ascending)
//   view 1 only: u8 h × hider [u8 slot, u8 mode | type << 2, u8 spot, u16 ack, (roaming only: u16 x, u16 y)]
//     (a hider on a prop is where that prop is: its pose is in the prop list
//     whenever it moved, so it is not repeated here)
//
// The props: every snapshot carries exactly S poses: first those that moved
// in the last snapshots, then the next ones of a round-robin cursor over all
// props, so a client that missed a snapshot is complete again within
// count / S snapshots. Which props are in it depends only on public movement.
import { HD, HIDE_PHASE, HIDER_MODE, NO_SPOT } from '../../shared/games/hide.js';

export const PROPS_PER_SNAP = 8;
export const FRESH_SNAPS = 3; // a moved prop is sent in this many snapshots
export const VIEW = Object.freeze({ PUBLIC: 0, HIDERS: 1 });
export const PLAYER_FLAG = Object.freeze({ SEEKER: 1, FOUND: 2, BOT: 4, CONNECTED: 8 });

const q16 = (v) => Math.max(0, Math.min(0xffff, Math.round(v * HD.Q)));
const yaw16 = (a) => Math.round((Math.atan2(Math.sin(a), Math.cos(a)) / Math.PI) * 32767);

export class PropFeed {
  constructor() {
    this.sel = new Uint8Array(PROPS_PER_SNAP);
    this.n = 0;
    this.cursor = 0;
    this.fresh = new Uint8Array(0);
    this.mark = new Uint8Array(0);
  }

  reset(count) {
    this.fresh = new Uint8Array(count);
    this.mark = new Uint8Array(count);
    this.cursor = 0;
    this.n = 0;
  }

  moved(k) {
    this.fresh[k] = FRESH_SNAPS;
  }

  // Choose the props of the next snapshot (once per snapshot, for all views).
  select(count) {
    const { sel, fresh, mark } = this;
    const S = Math.min(PROPS_PER_SNAP, count);
    let n = 0;
    for (let lvl = FRESH_SNAPS; lvl > 0 && n < S; lvl--) {
      for (let i = 0; i < count && n < S; i++) {
        if (fresh[i] !== lvl || mark[i]) continue;
        sel[n++] = i;
        mark[i] = 1;
        fresh[i]--;
      }
    }
    for (let guard = 0; n < S && guard < count; guard++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % count;
      if (mark[i]) continue;
      sel[n++] = i;
      mark[i] = 1;
    }
    // Ascending ids: the order says nothing about why a prop is in it.
    for (let i = 1; i < n; i++) {
      const v = sel[i];
      let j = i - 1;
      while (j >= 0 && sel[j] > v) {
        sel[j + 1] = sel[j];
        j--;
      }
      sel[j + 1] = v;
    }
    for (let i = 0; i < n; i++) mark[sel[i]] = 0;
    this.n = n;
  }
}

export function writeSnapshot(w, g, view) {
  const left = Math.max(0, g.phaseEnd - g.time);
  w.u8(g.phase).u16(Math.min(0xffff, Math.ceil(left * 10))).u8(g.round + 1).u8(g.rounds);
  const s = g.seekerEnt;
  w.u8(s ? s.player.slot : 255).u32(g.seed);
  w.u16(s ? q16(s.x) : 0).u16(s ? q16(s.y) : 0).i16(s ? yaw16(s.yaw) : 0)
    .i8(s ? Math.round(s.pitch * 100) : 0).u16(s ? s.queue.ackSeq : 0);

  w.u8(g.ents.length);
  for (const e of g.ents) {
    const p = e.player;
    const found = e.mode === HIDER_MODE.FOUND;
    const flags = (e === s ? PLAYER_FLAG.SEEKER : 0) | (found ? PLAYER_FLAG.FOUND : 0)
      | (p.isBot ? PLAYER_FLAG.BOT : 0) | (p.isBot || p.connected ? PLAYER_FLAG.CONNECTED : 0);
    w.u8(p.slot).u8(Math.min(255, e.score)).u8(flags).u8(found ? e.spot : NO_SPOT);
  }

  const t = g.t;
  const f = g.feed;
  w.u8(f.n);
  for (let i = 0; i < f.n; i++) {
    const k = f.sel[i];
    w.u8(k).u16(q16(t.x[k])).u16(q16(t.y[k]));
  }

  if (view !== VIEW.HIDERS) return;
  let h = 0;
  for (const e of g.ents) if (e !== s) h++;
  w.u8(h);
  for (const e of g.ents) {
    if (e === s) continue;
    w.u8(e.player.slot).u8(e.mode | (e.type << 2)).u8(e.spot).u16(e.queue.ackSeq);
    if (e.mode === HIDER_MODE.ROAM) w.u16(q16(e.x)).u16(q16(e.y));
  }
}

// Who gets which view. Spectators get the public one (they could tell the seeker).
export function viewOf(g, player) {
  if (g.phase >= HIDE_PHASE.REVEAL) return VIEW.HIDERS;
  const e = g.ent(player.id);
  if (!e || e === g.seekerEnt) return VIEW.PUBLIC;
  return VIEW.HIDERS;
}
