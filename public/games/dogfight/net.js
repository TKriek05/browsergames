// Luchtgevecht: snapshot decoding (layout in server/games/dogfight.js).
import { DOG_FLAG, u16ToPos, u8ToSpeed } from '../../../shared/games/dogfight.js';
import { SIM_TICK_RATE } from '../../../shared/constants.js';

const TICK_MS = 1000 / SIM_TICK_RATE;

// Returns { time, phase, endsAt, mode, planes: [...], shots: [...], rockets: [...], slow: { seed, islands, scores } | null }
export function decodeSnapshot(snap) {
  const r = snap.reader;
  const s = { time: snap.time, phase: r.u8(), endsAt: 0, mode: 0, planes: [], shots: [], rockets: [], slow: null };
  s.endsAt = snap.time + r.u16() * 100;
  s.mode = r.u8();
  const head = r.u8();
  const n = head & 0x7f;
  for (let i = 0; i < n; i++) {
    const flags = r.u8();
    const bot = (flags & DOG_FLAG.BOT) !== 0;
    const alive = (flags & DOG_FLAG.ALIVE) !== 0;
    const p = {
      slot: flags & 7, flags, ack: bot ? 0 : r.u16(), x: 0, y: 0, h: 0, gun: 0, v: 0, roll: 0, rdir: 0,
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
      const hg = r.u16();
      p.h = hg & 4095;
      p.gun = (hg >> 12) & 7;
      p.v = u8ToSpeed(r.u8());
      const rb = r.u8();
      p.roll = rb & 127;
      p.rdir = rb >> 7;
      p.hp = r.u8();
      if (hg & 0x8000) {
        const lock = r.u8();
        p.lockTarget = (lock >> 5) - 1;
        p.lockTicks = lock & 31;
      }
    } else p.respawn = r.u8() / 10;
    s.planes.push(p);
  }
  const ns = r.u8();
  for (let i = 0; i < ns; i++) {
    const a = r.u8();
    s.shots.push({ slot: a & 7, t0: snap.time - (a >> 3) * TICK_MS, x: u16ToPos(r.u16()), y: u16ToPos(r.u16()), h: r.u16() & 4095 });
  }
  const nr = r.u8();
  for (let i = 0; i < nr; i++) {
    const a = r.u8();
    s.rockets.push({ owner: a & 7, target: (a >> 3) - 1, x: u16ToPos(r.u16()), y: u16ToPos(r.u16()), a: (r.u8() / 256) * Math.PI * 2 });
  }
  if (head & 0x80) {
    const seed = r.u16();
    const islands = r.u8();
    const scores = [];
    for (let i = 0; i < n; i++) scores.push({ slot: s.planes[i].slot, kills: r.u8(), deaths: r.u8(), lives: r.u8() });
    s.slow = { seed, islands, scores };
  }
  return s;
}
