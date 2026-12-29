// Bot engines per game. pick(state, seat, level, rng, timeScale) → move.
// timeScale < 1 shortens the thinking time (busy server); worker engines only.
// `worker: true` engines run in a worker thread (see pool.js).
import tictactoe from './tictactoe.js';
import connect4 from './connect4.js';
import reversi from './reversi.js';
import checkers from './checkers.js';
import checkers4 from './checkers4.js';
import chess from './chess.js';
import ludo from './ludo.js';
import battleship from './battleship.js';
import memory from './memory.js';
import mines from './mines.js';
import pesten from './pesten.js';

export const ENGINES = {
  tictactoe,
  connect4,
  reversi,
  checkers,
  checkers4,
  chess,
  ludo,
  battleship,
  memory,
  mines,
  pesten,
};
