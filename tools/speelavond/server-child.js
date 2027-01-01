// Runs the real arcade server in a child process on a free port and keeps
// tick statistics per second, so the harness can ask for them per game (IPC).
import { loadConfig } from '../../server/config.js';
import { startServer } from '../../server/app.js';

const POLL_MS = 1000;
const app = await startServer(loadConfig({
  port: 0,
  host: '127.0.0.1',
  // Everybody plays from one address here.
  maxConnPerIp: 500, maxRoomsPerIp: 100, connectsPerMinute: 5000, roomsPerMinute: 500,
}));

let stats = { ticks: 0, totalMs: 0, maxMs: 0 };
function collect() {
  for (const room of app.rooms.rooms.values()) {
    const s = room.takeTickStats();
    stats.ticks += s.count;
    stats.totalMs += s.totalMs;
    stats.maxMs = Math.max(stats.maxMs, s.maxMs);
  }
}
setInterval(collect, POLL_MS).unref();

process.on('message', (msg) => {
  if (msg !== 'stats') return;
  collect();
  process.send({ stats });
  stats = { ticks: 0, totalMs: 0, maxMs: 0 };
});
process.on('disconnect', () => process.exit(0)); // the harness is gone
process.on('uncaughtException', (err) => {
  console.error('uncaught exception', err.stack);
  process.exit(1);
});
process.on('unhandledRejection', (err) => console.error('unhandled rejection', err?.stack ?? err));
process.send({ port: app.port });
