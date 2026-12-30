// Small helpers shared by the lobby parts (no DOM).

// First letter for a player's fiche (colour is never the only cue).
export const initial = (name) => (Array.from(String(name ?? '').trim())[0] ?? '?').toUpperCase();
