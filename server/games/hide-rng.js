// Secret randomness, for every game with hidden information (Verstoppertje,
// the board and card games, Quizkoorts, Knalkanon, Raak de Roos, the items under
// the blocks in Boemstad). The 32-bit generator in shared/rng.js is only for
// things everyone may know.
//
// Verstoppertje: the round seed is public (in every snapshot), so everything a seeker must NOT be able to replay (haunting,
// where bots and AFK hiders end up) uses its own sfc32 stream with 128 bits
// of state, seeded from crypto. Tests pass settings.seed: then every stream
// is derived from it and the game is deterministic.
import { randomBytes } from 'node:crypto';
import { createRng } from '../../shared/rng.js';

function sfc32(a, b, c, d) {
  return function rng() {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

// stream: a small number so streams from one test seed differ.
export function secretRng(testSeed, stream) {
  let w;
  if (Number.isInteger(testSeed)) {
    const m = createRng((testSeed ^ Math.imul(stream + 1, 0x9e3779b9)) >>> 0);
    w = [0, 1, 2, 3].map(() => Math.floor(m() * 4294967296));
  } else {
    const b = randomBytes(16);
    w = [b.readUInt32LE(0), b.readUInt32LE(4), b.readUInt32LE(8), b.readUInt32LE(12)];
  }
  const rng = sfc32(w[0], w[1], w[2], w[3]);
  for (let i = 0; i < 12; i++) rng(); // mix the state
  return rng;
}
