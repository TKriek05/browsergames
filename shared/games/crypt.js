// Krochtkruipers: values both sides need. Classes, foes and upgrades are data
// here; what they do is decided on the server (server/games/crypt*.js).
// Times are in ticks (30 per second) unless a name ends in _S.

export const CRYPT = {
  DT: 1 / 30,
  PICK_S: 25, // choose a class before room 1
  READY_S: 2, // countdown when everybody chose, and before every next room
  LOOT_S: 20, // choose an upgrade
  LOOT_READY_S: 1.2,
  END_S: 4,
  MAX_FOES: 48, // fixed slots, a bitmask in the snapshot
  MAX_SHOTS: 120,
  MAX_ZONES: 24,
  MAX_HELPERS: 12,
  REVIVE_R: 26,
  REVIVE_T: 75, // ticks standing next to a downed friend
  REVIVE_HP: 0.4,
  ROOMS_PER_FLOOR: 3,
  HERO_R: 6,
  AUTO_AIM_R: 220,
};

export const LENGTHS = { kort: 5, normaal: 7, lang: 10 }; // rooms, the last one is the boss
export const LEVELS = {
  makkelijk: { hp: 0.8, dmg: 0.65, budget: 0.85 },
  normaal: { hp: 1, dmg: 1, budget: 1 },
  zwaar: { hp: 1.25, dmg: 1.3, budget: 1.2 },
};

// Player flags in the snapshot (1 and 2 = ArcadeGame.flags).
export const HERO_FLAG = { BOT: 1, CONNECTED: 2, PICKED: 4, DOWN: 8, CHOSEN: 16, WHIRL: 32, FURY: 64 };

export const FOE_STATE = { WALK: 0, WINDUP: 1, SPAWN: 2, FROZEN: 3, REST: 4 };
export const FOE_FLAG = { ROT: 1, ANGRY: 2 };
// r: body radius. reach: where the attack starts. wind/rest: ticks. cost: share of a wave.
export const FOES = [
  { id: 'rat', hp: 15, speed: 86, r: 5, dmg: 6, reach: 15, wind: 9, rest: 18, cost: 1 },
  { id: 'rammelaar', hp: 32, speed: 58, r: 6, dmg: 10, reach: 19, wind: 14, rest: 22, cost: 2 },
  { id: 'spuwer', hp: 24, speed: 42, r: 6, dmg: 9, reach: 150, wind: 16, rest: 55, cost: 2.5 },
  { id: 'zwelbuik', hp: 36, speed: 50, r: 8, dmg: 20, reach: 24, wind: 21, rest: 0, cost: 3, blast: 38 },
  { id: 'steenlomp', hp: 100, speed: 40, r: 10, dmg: 23, reach: 34, wind: 28, rest: 32, cost: 6, blast: 36 },
  { id: 'baas', hp: 2500, speed: 42, r: 17, dmg: 24, reach: 60, wind: 26, rest: 34, cost: 0, blast: 50 },
];
export const FOE = { RAT: 0, RAMMELAAR: 1, SPUWER: 2, ZWELBUIK: 3, STEENLOMP: 4, BAAS: 5 };

export const SHOT = { BONE: 0, SPARK: 1, FIREBALL: 2, CURSE: 3, THORN: 4, PELLET: 5, SPIT: 6, BOSS: 7, SEED: 8 };
export const ZONE = { SLAM: 0, HEAL: 1, HEART: 2, KEG: 3 };
export const HELPER = { KNEKEL: 0, PLANT: 1, DOLL: 2 };

// kind: bolt (one shot), spread (pellets) or arc (melee, half = half the angle in radians).
// cd1/cd2: cooldowns of the two skills.
export const CLASSES = [
  {
    id: 'knekelaar', name: 'Knekelaar', role: 'Oproeper', color: '#d9e4c8', hp: 95, speed: 96,
    line: 'Laat knekels voor je vechten en blaas ze daarna op.',
    basic: { kind: 'bolt', shot: SHOT.BONE, dmg: 10.5, cd: 13, speed: 215, range: 200 },
    skills: [
      { name: 'Verrijs', text: 'Twee knekels vechten met je mee', cd: 270 },
      { name: 'Knalbotten', text: 'Je knekels ontploffen', cd: 210 },
    ],
  },
  {
    id: 'vonkenaar', name: 'Vonkenaar', role: 'Tovenaar', color: '#ffb35c', hp: 82, speed: 100,
    line: 'Blijf op afstand en laat ze branden. Kan weinig hebben.',
    basic: { kind: 'bolt', shot: SHOT.SPARK, dmg: 11, cd: 11, speed: 265, range: 240 },
    skills: [
      { name: 'Vuurbol', text: 'Grote knal waar hij raakt', cd: 150 },
      { name: 'IJsgolf', text: 'Bevriest alles om je heen', cd: 300 },
    ],
  },
  {
    id: 'beukelaar', name: 'Beukelaar', role: 'Krijger', color: '#e8776a', hp: 145, speed: 104,
    line: 'Er middenin. Hoe bozer, hoe beter.',
    basic: { kind: 'arc', dmg: 15, cd: 13, range: 36, half: 1.15 },
    skills: [
      { name: 'Wervelslag', text: 'Draai rond en raak alles', cd: 210 },
      { name: 'Razernij', text: 'Sneller, en elke klap geneest', cd: 420 },
    ],
  },
  {
    id: 'schemerling', name: 'Schemerling', role: 'Duisterling', color: '#b48cf2', hp: 95, speed: 98,
    line: 'Vervloek ze, betaal met je eigen leven en haal het terug.',
    basic: { kind: 'bolt', shot: SHOT.CURSE, dmg: 5, rot: 10, cd: 13, speed: 200, range: 200 },
    skills: [
      { name: 'Bloedpact', text: 'Kost leven: een waaier van vloeken', cd: 180 },
      { name: 'Zielsteek', text: 'Vloeken knappen en genezen je', cd: 240 },
    ],
  },
  {
    id: 'mosmeester', name: 'Mosmeester', role: 'Natuurmens', color: '#86d47a', hp: 100, speed: 98,
    line: 'Houdt de groep op de been en plant hulp.',
    basic: { kind: 'bolt', shot: SHOT.THORN, dmg: 10, cd: 13, speed: 230, range: 200 },
    skills: [
      { name: 'Bloesemkring', text: 'Geneest jou en je maat in de kring', cd: 360 },
      { name: 'Doornplant', text: 'Een plant die zelf schiet', cd: 270 },
    ],
  },
  {
    id: 'kruitkop', name: 'Kruitkop', role: 'Vallenzetter', color: '#7fc4d9', hp: 98, speed: 98,
    line: 'Hagel van dichtbij, en een vat voor de rest.',
    basic: { kind: 'spread', shot: SHOT.PELLET, dmg: 4.6, cd: 20, speed: 250, range: 100, pellets: 5, half: 0.3 },
    skills: [
      { name: 'Kruitvat', text: 'Knalt na een seconde', cd: 210 },
      { name: 'Lokpop', text: 'Lokt monsters en knalt dan', cd: 390 },
    ],
  },
];

// Upgrades; the index is the wire value. cls: only for that class. max: how often.
export const UPGRADES = [
  { id: 'huid', name: 'Taaie huid', text: '+20% leven', max: 3 },
  { id: 'scherp', name: 'Scherpe randen', text: '+15% schade', max: 4 },
  { id: 'vlug', name: 'Vlugge handen', text: '+12% aanvalstempo', max: 3 },
  { id: 'laars', name: 'Lichte laarzen', text: '+8% loopsnelheid', max: 2 },
  { id: 'kop', name: 'Koele kop', text: 'Vaardigheden 15% sneller terug', max: 3 },
  { id: 'dorst', name: 'Dorst', text: '3% van je schade geneest je', max: 2 },
  { id: 'ruim', name: 'Ruim gebaar', text: '+15% bereik van knallen en kringen', max: 2 },
  { id: 'geluk', name: 'Gelukstand', text: '+12% kans op dubbele schade', max: 3 },
  { id: 'adem', name: 'Tweede adem', text: 'Ontwijken 25% sneller terug', max: 2 },
  { id: 'stekel', name: 'Stekelvel', text: 'Wie jou slaat, krijgt 12 terug', max: 2 },
  { id: 'knekel', name: 'Volle grafkuil', text: 'Eén knekel extra per keer', max: 2, cls: 0 },
  { id: 'vonk', name: 'Doorslag', text: 'Vonken gaan door een monster heen', max: 2, cls: 1 },
  { id: 'wervel', name: 'Draaikolk', text: 'Wervelslag duurt langer', max: 2, cls: 2 },
  { id: 'vloek', name: 'Diepe vloek', text: '+30% vloekschade', max: 2, cls: 3 },
  { id: 'bloesem', name: 'Volle bloei', text: '+40% genezing, plant leeft langer', max: 2, cls: 4 },
  { id: 'hagel', name: 'Extra kruit', text: 'Twee hagels meer per schot', max: 2, cls: 5 },
];

// --- Aim field of the input packet ----------------------------------------------
// 16 bits: aim direction (10 bits) + view time in steps of 6 ms, modulo 384 ms
// (6 bits). input.aim travels as i16 = round(aim / PI * 32767), so a value
// from -32767 to 32767 survives exactly.
const DIRS = 1024;
const STEP_MS = 6;
const AGES = 64;

export function packAim(angle, viewTime) {
  const d = ((Math.round((angle / (Math.PI * 2)) * DIRS) % DIRS) + DIRS) % DIRS;
  const k = ((Math.floor(viewTime / STEP_MS) % AGES) + AGES) % AGES;
  return (Math.max(-32767, d * AGES + k - 32768) / 32767) * Math.PI;
}

// Writes { angle, view } into out; now = server time (ms).
export function unpackAim(aim, now, out) {
  const v = Math.max(0, Math.min(65535, Math.round((aim / Math.PI) * 32767) + 32768));
  out.angle = (Math.floor(v / AGES) / DIRS) * Math.PI * 2;
  const step = Math.floor(now / STEP_MS);
  const age = (((step - (v % AGES)) % AGES) + AGES) % AGES;
  out.view = now - age * STEP_MS;
  return out;
}

// --- Foe in one u32: type 3 bits, state 3, x 13 (1/8), y 12 (1/8) ------------------
export function packFoe(type, state, x, y) {
  const px = Math.max(0, Math.min(8191, Math.round(x * 8)));
  const py = Math.max(0, Math.min(4095, Math.round(y * 8)));
  return (type | (state << 3) | (px << 6) | (py << 19)) >>> 0;
}
export function unpackFoe(v, out) {
  out.type = v & 7;
  out.state = (v >>> 3) & 7;
  out.x = ((v >>> 6) & 8191) / 8;
  out.y = ((v >>> 19) & 4095) / 8;
  return out;
}
