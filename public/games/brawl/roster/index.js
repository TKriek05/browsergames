// Rammelrand roster, client side: per fighter id its model, what it hits with,
// its icon and (optionally) colours and a pose tweak. One file per fighter;
// the shared roster (shared/games/brawl-roster/) decides the order.
import wekker from './wekker.js';
import kabouter from './kabouter.js';
import ketel from './ketel.js';
import bezem from './bezem.js';
import schaar from './schaar.js';
import gieter from './gieter.js';

export const CLIENT_ROSTER = Object.freeze(Object.fromEntries([wekker, kabouter, ketel, bezem, schaar, gieter].map((f) => [f.id, f])));
