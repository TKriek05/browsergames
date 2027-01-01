// The "new room" button of an error message (room closed, kicked, not found).
// Pure: the hub wires the choice to an action.
//   'tv'   = the screen was a tv: a new room of "Speel op dit scherm", with its
//            pairing code (a tv has no keyboard to pick a game on the hub)
//   'game' = a new room for the game that was played
//   'hub'  = back to the game list
export function newRoomChoice({ tv = false, gameAvailable = false } = {}) {
  if (tv) return 'tv';
  return gameAvailable ? 'game' : 'hub';
}

export const NEW_ROOM_LABEL = { tv: 'Nieuwe kamer op dit scherm', game: 'Maak nieuwe kamer', hub: 'Maak nieuwe kamer' };
