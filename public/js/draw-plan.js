// The draw in the party lobby (random mode): a short run of game names on the
// lottery ticket that slows down and stops on the game the server drew. Pure,
// so it can be tested; the lobby only plays the plan back.

export const DRAW_MS = 1500;
const FIRST_GAP = 55;   // ms between the first names
const SLOW_DOWN = 0.14; // extra gap per elapsed ms: the run slows towards the end

// pool: ids to show; final: the id that was drawn; rng() in [0, 1).
// Returns [{ at, id }] sorted by time, starting at 0, ending exactly on
// `final` at or before `ms`. Never the same id twice in a row.
export function planDraw(pool, final, rng = Math.random, ms = DRAW_MS) {
  const others = [...new Set(pool)].filter((id) => id !== final);
  if (!others.length) return [{ at: 0, id: final }];
  const steps = [];
  let at = 0;
  let last = null;
  for (;;) {
    const next = at + FIRST_GAP + at * SLOW_DOWN;
    if (next > ms) break; // the drawn game gets the last slot
    const choices = others.length > 1 ? others.filter((id) => id !== last) : others;
    const id = choices[Math.floor(rng() * choices.length) % choices.length];
    if (id !== last) steps.push({ at, id }); // one game left: it just stays
    last = id;
    at = next;
  }
  steps.push({ at, id: final });
  return steps;
}

// Which step is showing at time t (ms since the start).
export function drawStepAt(plan, t) {
  let i = 0;
  while (i + 1 < plan.length && plan[i + 1].at <= t) i++;
  return plan[i];
}
