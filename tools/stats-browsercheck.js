#!/usr/bin/env node
// Browser check for the statistics: a host, a guest and a phone play a short
// round while a fake Umami (a tiny server in this process, never the real one)
// serves /script.js and catches every event. Prints the events and checks the
// order (lobby → start → end), that nothing counts twice, that no name, room
// code or token is in them, and that without config nothing is loaded.
//
//   node tools/stats-browsercheck.js
//
// Needs Playwright (global install is fine, it is no dependency of this repo).
import { createServer } from 'node:http';
import { execSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startServer } from '../server/app.js';
import { loadConfig, umamiConfig } from '../server/config.js';
import { createLogger } from '../server/log.js';
import { SETTLE_MS } from '../public/js/core/stats.js';

const NAMES = ['Hostnaam', 'Gastnaam'];
const WEBSITE = '0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b';
// Same shape as the real tracker: window.umami.track(name, data) → POST /api/send.
const FAKE_SCRIPT = `(() => {
  const { origin } = new URL(document.currentScript.src);
  window.umami = { track: (name, data) => fetch(origin + '/api/send', { method: 'POST', body: JSON.stringify({ name, data }) }) };
})();`;

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    const root = execSync('npm root -g').toString().trim();
    return import(pathToFileURL(join(root, 'playwright', 'index.mjs')).href);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(check, what, ms = 10_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) {
    const v = await check();
    if (v) return v;
  }
  throw new Error(`timeout: ${what}`);
}

const events = []; // { who, name, data }
let scriptLoads = 0;
const fake = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.url === '/script.js') {
    scriptLoads++;
    return res.setHeader('Content-Type', 'text/javascript').end(FAKE_SCRIPT);
  }
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    events.push({ who: /Mobile/.test(req.headers['user-agent']) ? 'gast' : 'host', ...JSON.parse(body) });
    res.end('ok');
  });
});
await new Promise((r) => fake.listen(0, '127.0.0.1', r));

const { chromium, devices } = await loadPlaywright();
const log = createLogger('error');
const umami = umamiConfig(`http://127.0.0.1:${fake.address().port}`, WEBSITE);
const app = await startServer(loadConfig({ port: 0, host: '127.0.0.1', log, umami }));
const plain = await startServer(loadConfig({ port: 0, host: '127.0.0.1', log, umami: null }));
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP arcade.test 127.0.0.1'] });
const base = `http://arcade.test:${app.port}`;
const problems = [];
const check = (ok, what) => { if (!ok) problems.push(what); };
const named = (name, who = 'host') => events.filter((e) => e.name === name && e.who === who);
const NOISE = /Cross-Origin-Opener-Policy header has been ignored|GL Driver Message/;

async function open(options, label) {
  const page = await (await browser.newContext(options)).newPage();
  page.on('pageerror', (e) => problems.push(`${label}: ${e.message}`));
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type()) && !NOISE.test(m.text())) problems.push(`${label} console: ${m.text()}`);
  });
  return page;
}

try {
  const host = await open({ viewport: { width: 1280, height: 720 } }, 'host');
  let token = null;
  host.on('websocket', (ws) => ws.on('framereceived', (f) => {
    if (typeof f.payload === 'string' && f.payload.includes('"padToken"')) ({ token } = JSON.parse(f.payload));
  }));
  await host.goto(base);
  await host.fill('#nickname', NAMES[0]);
  await host.click('#party-free');
  await host.click('[data-key=pick-kartrace]');
  const room = await until(() => [...app.rooms.rooms.values()][0], 'the room');
  await host.click('[data-key^=addbot]');

  const guest = await open(devices['Pixel 5'], 'gast');
  await guest.goto(base);
  await guest.fill('#nickname', NAMES[1]);
  await guest.fill('#join-code', room.code);
  await guest.click('#join-form button');
  await until(() => room.players.length === 3, 'the guest');
  await until(() => named('lobby').length, 'the lobby event', SETTLE_MS + 5000);

  await host.click('.lobby [data-key=pad]');
  await until(() => token, 'a pairing token');
  const phone = await open(devices['Pixel 5 landscape'], 'telefoon');
  await phone.goto(`${base}/pad#${token}`);
  await until(() => named('pad_koppelen').length, 'pad_koppelen');

  for (const p of room.players) p.ready = true;
  room.markDirty();
  await host.click('text=Start spel');
  await until(() => named('game_start').length, 'game_start');
  room.players.find((p) => p.name === NAMES[1]).conn.close(1012, 'test'); // the guest drops for a moment
  await until(() => named('reconnect', 'gast').length, 'reconnect');
  await sleep(1000);
  room.endGame({ title: 'Test', columns: [], rows: [] });
  await until(() => named('game_end').length, 'game_end');
  await host.click('.lobby [data-key=pad-unpair]');
  await until(() => named('pad_ontkoppelen').length, 'pad_ontkoppelen');

  const lost = await open({ ...devices['Pixel 5'] }, 'verdwaald');
  await lost.goto(base);
  await lost.fill('#nickname', NAMES[1]);
  await lost.fill('#join-code', room.code === 'ABCD' ? 'ABCE' : 'ABCD');
  await lost.click('#join-form button');
  await until(() => named('fout', 'gast').length, 'fout');
  await sleep(SETTLE_MS + 500); // nothing more may follow

  const off = await open({}, 'zonder config');
  const loads = scriptLoads;
  await off.goto(`http://arcade.test:${plain.port}`);
  check(scriptLoads === loads && !(await off.evaluate(() => 'umami' in window)), 'Umami is loaded without config');

  const start = named('game_start')[0].data;
  check(start.game === 'kartrace' && start.players === 2 && start.bots === 1 && start.telefoons === 1 && !!start.kaart, 'game_start fields');
  for (const n of ['lobby', 'party_mode', 'game_gekozen', 'pad_koppelen', 'game_start', 'game_end', 'pad_ontkoppelen', 'apparaat']) {
    check(named(n).length === 1, `${n}: ${named(n).length}× from the host`);
  }
  const order = ['lobby', 'game_start', 'game_end'].map((n) => events.findIndex((e) => e.name === n));
  check(order[0] < order[1] && order[1] < order[2], 'order of the funnel');
  check(events.filter((e) => e.who === 'gast').every((e) => ['apparaat', 'reconnect', 'fout'].includes(e.name)), 'a guest reported the room');
  const text = JSON.stringify(events);
  for (const secret of [...NAMES, room.code, token, ...room.players.map((p) => p.token).filter(Boolean)]) {
    check(!text.includes(secret), 'a name, code or token is in the events');
  }
} catch (err) {
  problems.push(err.message);
} finally {
  await browser.close();
  await Promise.all([app.close(), plain.close()]);
  fake.close();
}
for (const e of events) console.log(`${e.who.padEnd(5)} ${e.name.padEnd(16)} ${JSON.stringify(e.data)}`);
for (const p of problems) console.error(`FOUT: ${p}`);
console.log(problems.length ? 'NIET OK' : 'OK: alle events komen één keer aan, zonder namen, codes of tokens.');
process.exit(problems.length ? 1 : 0);
