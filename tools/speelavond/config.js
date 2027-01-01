// Per game: the shortest settings that still play a complete game, how the
// harness plays it, and how long that may take.

export const PORTRAIT = { width: 390, height: 844 };
export const LANDSCAPE = { width: 844, height: 390 };
export const DEFAULT_TIMEOUT_S = 120;
export const MAX_SHOT_BYTES = 60_000;
export const STALL_MS = 40_000; // no message from the server for this long while playing = stuck

// play:     driver in drivers.js ('stick' = joystick + touch buttons)
// settings: chosen by the host in the lobby
// hold:     touch buttons (labels) that stay pressed
// forward:  the stick points mostly up the screen (a race)
// timeout:  seconds for the whole game including the lobby
export const GAMES = {
  tag: { settings: { duration: 60 } },
  duckshoot: { play: 'tap', settings: { rounds: 3 }, timeout: 240 },
  tanks: { settings: { duration: 120 }, timeout: 210 },
  kartrace: { play: 'kart', settings: { track: 'ring', laps: 2 }, hold: ['GAS'], timeout: 300 },
  snake: { settings: { rounds: 1 }, timeout: 210 },
  paddle: { settings: { lives: 3 }, timeout: 240 },
  breakout: { timeout: 420 },
  bomber: { settings: { wins: 1 }, timeout: 240 },
  ghosts: { timeout: 420 },
  blocks: { timeout: 240 },
  minigolf: { play: 'drag', settings: { holes: 3 }, timeout: 360 },
  invaders: { settings: { waves: 3 }, timeout: 300 },
  rocks: { settings: { lives: 1 }, timeout: 240 },
  paintball: { look: true, settings: { duration: 120 }, timeout: 210 },
  penguins: { settings: { wins: 2 }, timeout: 300 },
  fish: { settings: { duration: 120 }, timeout: 210 },
  kladder: { settings: { duration: 90 }, timeout: 180 },
  tumble: { forward: true, settings: { course: 'fabriek', limit: 90 }, timeout: 210 },
  // Everybody seeks once: six rounds of at most 15 + 90 + 6 s.
  hide: { look: true, settings: { time: 90, hide: 15 }, timeout: 840 },
  dogfight: { settings: { duration: 120 }, timeout: 210 },
  brawl: { settings: { mode: 'tijd', duration: 120 }, timeout: 210 },
  // 1-on-1, first to 2 rounds of 45 s (a draw gives nobody a round); the fighter pick times out by itself.
  duel: { settings: { wins: 2, time: 45 }, timeout: 420 },
  // Co-op for two: the shortest run. Class and upgrade picks time out by themselves.
  crypt: { settings: { length: 'kort', level: 'makkelijk' }, timeout: 600 },
  quiz: { play: 'quiz', settings: { count: 10, time: 10 }, timeout: 210 },
  archery: { play: 'bow', settings: { ends: 3 }, timeout: 210 },
  artillery: { play: 'artillery', settings: { rounds: 1 }, timeout: 300 },
  // Board games: taps on the board, see board-page.js
  memory: { settings: { size: 'klein' } },
  mines: { settings: { size: 'klein' } },
  pesten: { settings: { hand: 5 }, timeout: 240 },
  checkers: { timeout: 300 },
  checkers4: { timeout: 420 },
  ludo: { timeout: 600 },
  goose: { timeout: 240 },
  reversi: { timeout: 180 },
  battleship: { timeout: 240 },
};

export const gameConfig = (id) => ({ timeout: DEFAULT_TIMEOUT_S, settings: {}, ...GAMES[id] });

// Console noise of a headless browser that draws WebGL in software: counted
// in the report (`genegeerd`), but not a finding about the game.
export const NOISE = [
  /GPU stall due to ReadPixels/i,
  /software WebGL/i,
  /AudioContext was not allowed to start/i,
];
