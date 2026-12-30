// Lobby rules shared by server (enforces) and client (explains why the start
// button is disabled). Works on the public room state the server broadcasts.
import { getGame } from './catalog.js';

export function seatedPlayers(room) {
  return room.players.filter((p) => p.role === 'player');
}

// Splitscreen: the largest number of seated players from one screen
// (a main player and its local guests, see server/room-local.js).
export function largestSeatedGroup(room) {
  const count = new Map();
  for (const p of seatedPlayers(room)) {
    if (p.bot) continue;
    const key = p.group ?? p.id;
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  let max = 0;
  for (const n of count.values()) if (n > max) max = n;
  return max;
}

export const SPLIT_SECRET_REASON = 'Dit spel heeft geheime informatie: niet te spelen met meerdere spelers op één scherm. Zet de extra spelers op ‘Kijk mee’ of kies een ander spel.';

export function checkCanStart(room) {
  const game = getGame(room.game);
  if (!game || !game.available) return { ok: false, reason: 'Dit spel is nog niet speelbaar.' };
  if (room.state !== 'lobby') return { ok: false, reason: 'Er loopt al een spel.' };
  if (room.party?.tournament?.done) return { ok: false, reason: 'Het toernooi is klaar. Begin een nieuw toernooi.' };

  const seated = seatedPlayers(room);
  if (seated.length < game.min) {
    return { ok: false, reason: `Minimaal ${game.min} spelers nodig. Voeg eventueel bots toe.` };
  }
  if (game.split === false && largestSeatedGroup(room) >= 2) return { ok: false, reason: SPLIT_SECRET_REASON };
  const waiting = seated.filter((p) => !p.bot && p.id !== room.hostId && p.connected && !p.ready);
  if (waiting.length === 1) return { ok: false, reason: `Wacht tot ${waiting[0].name} klaar is.` };
  if (waiting.length > 1) return { ok: false, reason: `Wacht tot iedereen klaar is (${waiting.length} nog niet).` };
  return { ok: true, reason: '' };
}
