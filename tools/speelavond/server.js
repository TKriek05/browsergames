// Starts/stops the server child and collects its log lines per game.
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CHILD = fileURLToPath(new URL('./server-child.js', import.meta.url));
const START_MS = 15_000;
const MAX_LINES = 60;

// { url, alive(), take() → { regels, problemen, ticks, … }, stop() }
export async function startArcade() {
  const child = fork(CHILD, { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  let out = [];
  let err = [];
  let exit = null;
  const collect = (stream, add) => {
    let rest = '';
    stream.setEncoding('utf8').on('data', (text) => {
      const lines = (rest + text).split('\n');
      rest = lines.pop();
      for (const line of lines) if (line.trim()) add(line);
    });
  };
  collect(child.stdout, (l) => out.push(l));
  collect(child.stderr, (l) => err.push(l));
  child.on('exit', (code, signal) => { exit = signal ?? code ?? 0; });

  const reply = (key, ms) => new Promise((resolve, reject) => {
    const done = (fn, v) => {
      clearTimeout(timer);
      child.off('message', onMsg);
      child.off('exit', onExit);
      fn(v);
    };
    const onMsg = (m) => { if (m[key] !== undefined) done(resolve, m[key]); };
    const onExit = () => done(reject, new Error(`server gestopt (${exit}): ${err.slice(-5).join(' | ')}`));
    const timer = setTimeout(() => done(reject, new Error('server antwoordt niet')), ms);
    child.on('message', onMsg);
    child.on('exit', onExit);
  });

  const port = await reply('port', START_MS);
  return {
    url: `http://127.0.0.1:${port}`,
    alive: () => exit === null,
    // Log and tick time since the previous call.
    async take() {
      let s = null;
      if (exit === null) {
        const answer = reply('stats', 5000);
        child.send('stats');
        s = await answer.catch(() => null);
      }
      const log = {
        gestopt: exit,
        ticks: s?.ticks ?? 0,
        tickGemMs: s?.ticks ? +(s.totalMs / s.ticks).toFixed(3) : null,
        tickMaxMs: s ? +s.maxMs.toFixed(2) : null,
        stderr: err.slice(0, MAX_LINES),
        stdout: out.slice(0, MAX_LINES),
      };
      out = [];
      err = [];
      return log;
    },
    async stop() {
      if (exit !== null) return;
      const gone = new Promise((r) => child.once('exit', r));
      child.kill('SIGTERM');
      const force = setTimeout(() => child.kill('SIGKILL'), 3000);
      await gone;
      clearTimeout(force);
    },
  };
}
