// Small helpers shared by the lobby parts (no DOM).

// First letter for a player's fiche (colour is never the only cue).
export const initial = (name) => (Array.from(String(name ?? '').trim())[0] ?? '?').toUpperCase();

// 'A', 'A en B', 'A, B en C'.
export function listNames(names) {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} en ${names[names.length - 1]}`;
}

// Headline of the result receipt from { rows: [{ name, rank }] }.
// Returns { text, winner } (winner = the one row to show a big fiche for).
export function receiptHeadline(rows) {
  if (!rows?.length) return { text: '', winner: null, tied: false };
  const tied = rows.length > 1 && rows.every((r) => r.rank === rows[0].rank);
  // Everyone the same place: a draw, or a co-op game won or lost together.
  if (tied) return { text: 'Allemaal op plek 1', winner: null, tied };
  const winners = rows.filter((r) => r.rank === 1);
  if (winners.length > 1) return { text: `${listNames(winners.map((w) => w.name))} winnen`, winner: null, tied };
  if (winners.length === 1) return { text: `${winners[0].name} wint`, winner: winners[0], tied };
  return { text: '', winner: null, tied };
}
