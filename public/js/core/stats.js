// Anonymous statistics via the self-hosted, cookieless Umami (only loaded when
// the server is configured for it, see server/http.js umamiTag). Every call is
// a no-op without window.umami and never throws.
//
// Privacy: only the fields listed in EVENTS leave the page, and only as short
// ids, small whole numbers or yes/no. Never names, room codes, session tokens,
// chat or game content. Only the host reports a game, so each match counts once.

const EVENTS = {
  game_start: { game: 'id', players: 'count', bots: 'count', mode: 'id' },
  game_end: { game: 'id', players: 'count', duur: 'seconds', afgemaakt: 'yesno' },
  party_mode: { mode: 'id' },
};

const ID = /^[a-z][a-z0-9_-]{0,31}$/;
const MAX_SECONDS = 6 * 60 * 60;

function clean(kind, value) {
  switch (kind) {
    case 'id':
      return typeof value === 'string' && ID.test(value) ? value : undefined;
    case 'count':
      return Number.isInteger(value) && value >= 0 && value <= 16 ? value : undefined;
    case 'seconds':
      return Number.isFinite(value) && value >= 0 ? Math.min(MAX_SECONDS, Math.round(value)) : undefined;
    case 'yesno':
      return typeof value === 'boolean' ? (value ? 'ja' : 'nee') : undefined;
    default:
      return undefined;
  }
}

// Only the allowed fields of a known event, cleaned. null = unknown event.
export function payload(name, data) {
  const fields = Object.hasOwn(EVENTS, name) ? EVENTS[name] : null;
  if (!fields) return null;
  const out = {};
  for (const [key, kind] of Object.entries(fields)) {
    const value = clean(kind, data?.[key]);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

// Send one event. Returns true when it was handed to Umami.
export function track(name, data) {
  try {
    const umami = globalThis.umami;
    if (typeof umami?.track !== 'function') return false;
    const body = payload(name, data);
    if (!body) return false;
    umami.track(name, body);
    return true;
  } catch {
    return false;
  }
}

// --- Hooks for hub.js -----------------------------------------------------------
let running = null; // { game, players, at } of the game this page saw start

function seats(room) {
  let players = 0;
  let bots = 0;
  for (const p of room?.players ?? []) {
    if (p.role !== 'player') continue;
    if (p.bot) bots++;
    else players++;
  }
  return { players, bots };
}

// A game started (S2C.START). Not after a (re)join into a running game: then
// JOINED already said 'playing', while a fresh start arrives before the room
// update that says so.
export function gameStarted(session, start) {
  try {
    const room = session?.room;
    if (!session?.isHost || running || room?.state === 'playing') return;
    const { players, bots } = seats(room);
    running = { game: start?.game, players, at: performance.now() };
    track('game_start', { game: start?.game, players, bots, mode: room?.party?.mode });
  } catch {
    running = null;
  }
}

// A game ended (S2C.END). afgemaakt = played to the end, not stopped by the host.
export function gameEnded(session, end) {
  try {
    const game = running;
    running = null;
    if (!game || !session?.isHost) return;
    track('game_end', {
      game: game.game,
      players: game.players,
      duur: (performance.now() - game.at) / 1000,
      afgemaakt: end?.reason === 'finished',
    });
  } catch {
    running = null;
  }
}

// The host's party mode, once per room and on every change, counted per page
// load (a reload reports it again). The room code is only kept here to notice
// another room; it is never sent.
let lastMode = null;
let lastRoom = null;
export function partyMode(session) {
  try {
    const room = session?.room;
    if (room?.code !== lastRoom) {
      lastRoom = room?.code ?? null;
      lastMode = null;
      running = null;
    }
    // Back in the lobby without S2C.END (missed while reconnecting): forget the
    // game, or it would block the next game_start and give a wrong game_end.
    if (room?.state !== 'playing') running = null;
    const mode = room?.party?.mode ?? null;
    if (session?.isHost && mode && mode !== lastMode) track('party_mode', { mode });
    lastMode = mode;
  } catch {
    // statistics never break the page
  }
}
