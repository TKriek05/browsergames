// Counts things that can happen very often (refused connections and rooms,
// failed bot searches) and writes at most one log line per minute about them:
// the first one right away, the rest as a summary.
const INTERVAL_MS = 60_000;
const MAX_TEXT = 100;

export const clip = (text, max = MAX_TEXT) => (text.length > max ? `${text.slice(0, max)}…` : text);

export function createRefusalLog(log, intervalMs = INTERVAL_MS, { message = 'refused', level = 'info' } = {}) {
  let counts = {};
  let example = null;
  let timer = null;

  const write = () => {
    log[level](message, { ...counts, ...(example === null ? {} : { example }) });
    counts = {};
    example = null;
    timer = setTimeout(() => {
      timer = null;
      if (Object.keys(counts).length) write();
    }, intervalMs);
    timer.unref();
  };

  return {
    // reason: one of our own fixed texts. detail: may come from the client.
    add(reason, detail = null) {
      counts[reason] = (counts[reason] ?? 0) + 1;
      if (detail !== null && example === null) example = clip(String(detail));
      if (!timer) write();
    },
    stop() {
      clearTimeout(timer);
      timer = null;
    },
  };
}
