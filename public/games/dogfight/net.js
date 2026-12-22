// Luchtgevecht: snapshot decoding (layout in server/games/dogfight.js).
import { DOG_FLAG, u16ToPos, u11ToSpeed, readShot, readRocket } from '../../../shared/games/dogfight.js';
import { SIM_TICK_RATE } from '../../../shared/constants.js';

const TICK_MS = 1000 / SIM_TICK_RATE;

// Returns { time, phase, endsAt, mode, planes: [...], shots: [...], rockets: [...], slow: { seed, islands, scores } | null }
// ack is the low byte of the last applied input (see expandAck).
// The clock only travels in the slow section: pass the previous endsAt to keep it.
export function decodeSnapshot(snap, endsAt = 0) {
  const r = snap.reader;
  const head = r.u8();
  const n = (head >> 4) & 7;
  const s = { time: snap.time, phase: head & 3, endsAt, mode: (head >> 2) & 3, planes: [], shots: [], rockets: [], slow: null };
  for (let i = 0; i < n; i++) {
    const flags = r.u8();
    const bot = (flags & DOG_FLAG.BOT) !== 0;
    const alive = (flags & DOG_FLAG.ALIVE) !== 0;
    const p = {
      slot: flags & 7, flags, ack: bot ? 0 : r.u8(), x: 0, y: 0, z: 0, h: 0, p: 0, gun: 0, v: 0, roll: 0, rdir: 0,
      alive,
      connected: (flags & DOG_FLAG.CONNECTED) !== 0,
      shield: (flags & DOG_FLAG.SHIELD) !== 0,
      rocketReady: (flags & DOG_FLAG.ROCKET) !== 0,
      bot,
      hp: 0, respawn: 0, lockTarget: -1, lockTicks: 0,
    };
    if (alive) {
      p.x = u16ToPos(r.u16());
      p.y = u16ToPos(r.u16());
      p.z = u16ToPos(r.u16());
      const hg = r.u16();
      p.h = hg & 4095;
      p.gun = (hg >> 12) & 7;
      const vh = r.u16();
      p.v = u11ToSpeed(vh & 2047);
      p.hp = (vh >> 11) & 15;
      p.p = r.i8();
      if (hg & 0x8000) {
        const lock = r.u8();
        p.lockTarget = (lock >> 5) - 1;
        p.lockTicks = lock & 31;
      }
      if (vh & 0x8000) {
        const rb = r.u8();
        p.roll = rb & 127;
        p.rdir = rb >> 7;
      }
    } else p.respawn = r.u8() / 10;
    s.planes.push(p);
  }
  const counts = r.u8();
  for (let i = counts & 31; i > 0; i--) {
    const sh = readShot(r);
    sh.t0 = snap.time - sh.back * TICK_MS;
    s.shots.push(sh);
  }
  for (let i = counts >> 5; i > 0; i--) s.rockets.push(readRocket(r));
  if (head & 0x80) {
    s.endsAt = snap.time + r.u16() * 100;
    const seed = r.u16();
    const islands = r.u8();
    const scores = [];
    for (let i = 0; i < n; i++) scores.push({ slot: s.planes[i].slot, kills: r.u8(), deaths: r.u8(), lives: r.u8() });
    s.slow = { seed, islands, scores };
  }
  return s;
}
