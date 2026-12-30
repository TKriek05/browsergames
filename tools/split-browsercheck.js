#!/usr/bin/env node
// Browser check for splitscreen (docs/plan-splitscreen.md): one laptop page
// with 2–3 players on its screen, each with its own phone page (Playwright,
// Chromium). Per game:
//   - make a room, add players on this screen, pair a phone for each player
//     (the main player too), reload the laptop in the lobby: everyone is back
//   - start: one pane per player, each phone moves only its own player
//     (checked on the server), the pane of a guest can be closed (a bot takes over)
//   - no console errors or warnings, no token in an address
// And longer ones (tools/split/scenarios.js, comeback.js and touch.js):
//   reeks        Blokval, Kart (with a reload during the game), Rammelrand and twice Tikkertje with
//                another arena: Start comes on by itself, every pane draws the right game
//   controllers  two fake controllers and the keyboard: everyone drives only their own pane
//   wegval       (one player per page) connection lost while the game ends and the next one starts
//   terrein      Knalkanon still has its terrain after a reload
//   kijker       the main player watches, the last guest stops: the game stays on the screen
//   opnieuw      every connection gave up, "Opnieuw proberen": the guest is back or gone from the list
//   touch        laptop with a touch screen: a mouse click is of one pane only
//   tablet       player 1 hears that they need a phone too; focus with two pairing blocks
// Headless Chromium draws 3D in software: this checks that it works, not how fast.
//
//   node tools/split-browsercheck.js                     # everything (about 2 minutes)
//   node tools/split-browsercheck.js --only kartrace,reeks # some of them
//   node tools/split-browsercheck.js --shots docs/img    # also save small screenshots
//
// Needs Playwright (global install is fine). The pages open http://arcade.test:<port>
// (mapped to 127.0.0.1): on "localhost" the laptop shows a hint instead of a QR code.
import { execSync, execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startServer } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { createLogger } from '../server/log.js';
import { rounds, controllers } from './split/scenarios.js';
import { missed, terrain, watching, again } from './split/comeback.js';
import { touchLaptop, tablet } from './split/touch.js';

const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
const ONLY = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;
const PHONE = { width: 844, height: 390 };
const LAPTOP = { width: 1280, height: 720 };

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    const root = execSync('npm root -g').toString().trim();
    return import(pathToFileURL(join(root, 'playwright', 'index.mjs')).href);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (msg) => {
  throw new Error(msg);
};
const until = async (check, what, ms = 10000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await check();
    if (v) return v;
    await sleep(50);
  }
  return fail(`timeout: ${what}`);
};

const SETUP_NOISE = [/Cross-Origin-Opener-Policy header has been ignored/, /GL Driver Message/, /GPU stall due to ReadPixels/];

function watchConsole(page, label, problems) {
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    if (SETUP_NOISE.some((re) => re.test(m.text()))) return;
    problems.push(`${label} console ${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`${label} error: ${e.message}`));
}

async function shot(log, page, file, width) {
  if (!SHOTS) return;
  const path = join(SHOTS, file);
  await page.screenshot({ path });
  execFileSync('convert', [path, '-resize', `${width}x`, path]);
  try {
    execFileSync('pngquant', ['--force', '--skip-if-larger', '--output', path, '64', path]);
  } catch {
    /* keep the resized PNG */
  }
  log(`  screenshot ${path}`);
}

async function touchHelpers(phone) {
  const cdp = await phone.context().newCDPSession(phone);
  const fingers = new Map();
  const send = (type) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: [...fingers].map(([id, p]) => ({ x: p.x, y: p.y, id, radiusX: 8, radiusY: 8, force: 1 })),
  });
  return {
    async down(id, x, y) {
      fingers.set(id, { x, y });
      await send('touchStart');
    },
    async move(id, x, y, steps = 4) {
      const from = fingers.get(id);
      for (let i = 1; i <= steps; i++) {
        fingers.set(id, { x: from.x + ((x - from.x) * i) / steps, y: from.y + ((y - from.y) * i) / steps });
        await send('touchMove');
        await sleep(16);
      }
    },
    async up(id) {
      fingers.delete(id);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [...fingers].map(([i, q]) => ({ x: q.x, y: q.y, id: i })) });
    },
    async tap(x, y) {
      await this.down(9, x, y);
      await sleep(60);
      await this.up(9);
    },
  };
}

const center = (b) => [b.x + b.width / 2, b.y + b.height / 2];
async function boxOf(page, selector) {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) fail(`${selector} not visible`);
  return b;
}

// Where a player stands on the server (every game here has ent(id).s or _kart(id).s).
function posOf(room, id) {
  const g = room.game;
  const e = g?._kart?.(id) ?? g?.ent?.(id);
  return e?.s ? { x: e.s.x, y: e.s.y, z: e.s.z ?? 0 } : null;
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// How each game is moved with the phone: hold the main button, or push the stick.
const GAMES = [
  { id: 'kartrace', title: 'Turbo Kart GP', players: 3, countdown: 4500, move: 'main', min: 3 },
  { id: 'brawl', title: 'Rammelrand', players: 3, countdown: 6500, move: 'stick', min: 2 },
  { id: 'duel', title: 'Kermisknokkers', players: 2, countdown: 3500, move: 'stick', min: 2 },
  { id: 'tumble', title: 'Tuimelrace', players: 3, countdown: 4500, move: 'stick-up', min: 0.4 },
];

// stick: towards the middle of the field (a fighter at a wall cannot go further).
async function holdToMove(game, phone, touch, at) {
  if (game.move === 'main') {
    await touch.down(2, ...center(await boxOf(phone, '.pc__btn--main')));
    return () => touch.up(2);
  }
  const [x, y] = center(await boxOf(phone, '.pc__zone--stick'));
  await touch.down(1, x, y);
  const dx = game.move === 'stick-up' ? 0 : at && at.x > 0 ? -70 : 70;
  await touch.move(1, x + dx, game.move === 'stick-up' ? y - 70 : y);
  return () => touch.up(1);
}

async function checkGame({ browser, base, app, problems, log }, game) {
  log(`- ${game.title} met ${game.players} spelers op één scherm`);
  const laptopCtx = await browser.newContext({ viewport: LAPTOP });
  const laptop = await laptopCtx.newPage();
  watchConsole(laptop, 'laptop', problems);
  const padTokens = [];
  const localTokens = [];
  const urls = [];
  laptop.on('request', (r) => urls.push(r.url()));
  laptop.on('framenavigated', (f) => urls.push(f.url()));
  laptop.on('websocket', (ws) => ws.on('framereceived', (f) => {
    if (typeof f.payload !== 'string') return;
    if (f.payload.includes('"t":"padToken"')) padTokens.push(JSON.parse(f.payload).token);
    if (f.payload.includes('"t":"localToken"')) localTokens.push(JSON.parse(f.payload).token);
  }));
  const nextPadToken = async (before) => until(() => padTokens.length > before && padTokens[padTokens.length - 1], 'a pairing token');

  await laptop.goto(`${base}/`);
  await laptop.fill('#nickname', `Laptop${game.id.slice(0, 3)}`);
  await laptop.locator('.card', { has: laptop.locator('.card__title', { hasText: game.title }) }).locator('text=Maak kamer').click();
  await laptop.waitForSelector('.lobby');

  // The main player's phone, then the other players with theirs.
  const phones = [];
  const pairPhone = async (token) => {
    const ctx = await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    watchConsole(page, `telefoon ${phones.length + 1}`, problems);
    await page.goto(`${base}/pad#${token}`);
    await page.waitForSelector('.pad[data-screen="lobby"]');
    phones.push({ ctx, page });
  };
  let n = padTokens.length;
  await laptop.click('.lobby [data-key=pad]');
  await pairPhone(await nextPadToken(n));
  await laptop.waitForSelector('.padlink__status[data-state="on"]');
  for (let i = 1; i < game.players; i++) {
    n = padTokens.length;
    await laptop.click('[data-key=local-add]');
    await pairPhone(await nextPadToken(n));
    await until(async () => (await laptop.locator('.local__item', { hasText: 'Telefoon gekoppeld' }).count()) === i, `phone of player ${i + 1} paired`);
  }
  const room = [...app.rooms.rooms.values()].find((r) => r.players.some((p) => p.name === `Laptop${game.id.slice(0, 3)}`));
  const main = room.players.find((p) => !p.group && !p.isBot);
  const guests = room.players.filter((p) => p.group === main.id);
  if (guests.length !== game.players - 1) fail(`server: ${guests.length} guests`);
  if (game.id === 'kartrace') await shot(log, laptop, 'split-lobby.png', 640);

  // Reload the laptop in the lobby: the main player and the guests come back.
  await laptop.reload();
  await laptop.waitForSelector('.lobby');
  await until(async () => (await laptop.locator('.local__item').count()) === game.players - 1, 'guests back after a reload');
  if (room.players.filter((p) => p.group === main.id).map((p) => p.id).join() !== guests.map((p) => p.id).join()) fail('other guests after a reload');
  log('  na herladen: alle spelers terug op hun eigen plek');

  await until(() => room.players.filter((p) => p.group === main.id).every((p) => p.ready), 'guests follow the host: ready');
  if (game.id === 'brawl') room.settings.stage = 'zolder'; // a calm stage: no wind or train pushing fighters around
  await laptop.click('text=Start spel');
  await laptop.waitForSelector('.split');
  await until(async () => (await laptop.locator('.split__pane').count()) === game.players, `${game.players} panes`);
  await until(async () => (await laptop.locator('.split__pane canvas').count()) >= game.players, 'a canvas in every pane');
  for (const { page } of phones) await page.waitForSelector('.pad[data-screen="pad"]');
  const touches = [];
  for (const { page } of phones) touches.push(await touchHelpers(page));
  // Pick a fighter / confirm during the countdown where the game asks for it.
  if (game.id === 'duel' || game.id === 'brawl') {
    await sleep(800);
    for (let i = 0; i < phones.length; i++) await touches[i].tap(...center(await boxOf(phones[i].page, '.pc__btn--main')));
  }
  await sleep(game.countdown);
  const ids = [main.id, ...guests.map((g) => g.id)];

  // Each phone steers only its own player: the server sees input from that
  // player alone (others stay at zero) and that player moves.
  await until(() => room.game?.phase === 1, 'the game plays', 15000);
  const game0 = room.game;
  const active = new Set();
  const onInput = game0.onInput.bind(game0);
  game0.onInput = (player, input) => {
    if (input.ax || input.ay || input.buttons) active.add(player.id);
    return onInput(player, input);
  };
  for (let i = 0; i < phones.length; i++) {
    await until(() => room.game?.ent?.(ids[i])?.alive ?? true, `player ${i + 1} is back on the field`);
    const before = posOf(room, ids[i]);
    active.clear();
    const release = await holdToMove(game, phones[i].page, touches[i], before);
    let moved = 0;
    for (let t = 0; t < 2000 && moved < game.min * 3; t += 100) {
      await sleep(100);
      moved = Math.max(moved, dist(posOf(room, ids[i]), before));
    }
    if (i === 0) await shot(log, laptop, `split-${game.id}-${game.players}.png`, 640);
    const seen = [...active];
    await release();
    if (moved < game.min) fail(`phone ${i + 1}: player did not move (${moved.toFixed(2)}; input from ${seen.join(", ") || "nobody"}, ents ${JSON.stringify(room.game?.ents?.map((e) => [e.player.id, e.alive, e.picked, e.s.x]))})`);
    if (seen.join() !== ids[i]) fail(`phone ${i + 1}: input arrived for ${seen.join(', ') || 'nobody'}, expected ${ids[i]}`);
    log(`  telefoon ${i + 1}: alleen eigen speler kreeg invoer en bewoog ${moved.toFixed(1)}`);
    await sleep(game.settle ?? 400);
  }
  game0.onInput = onInput;
  const debugTimes = await laptop.locator('.split__debug').allTextContents();
  if (debugTimes.length) log(`  frametijd per vak (headless, software-3D): ${debugTimes.join(', ')}`);

  // A guest stops from its pane: a bot takes over, the pane goes.
  const last = laptop.locator('.split__pane').last();
  await last.locator('.split__leave').click();
  await laptop.locator('dialog button', { hasText: 'Stop' }).click();
  await until(async () => (await laptop.locator('.split__pane').count()) === game.players - 1, 'pane of the guest gone');
  await until(() => room.findById(ids[ids.length - 1])?.isBot, 'a bot took over the guest');
  log('  gast gestopt via ✕: bot neemt over, vak weg');

  for (const t of localTokens) if (urls.some((u) => u.includes(t))) fail('a local token in an address');
  if (await laptop.evaluate(() => location.search.includes('local'))) fail('local token in the address bar');

  await laptop.locator('.hud button', { hasText: 'Verlaat' }).click();
  await laptop.locator('dialog button', { hasText: 'Verlaat' }).click();
  await laptop.waitForSelector('#view-hub:not([hidden])');
  await until(() => !room.players.some((p) => !p.isBot && (p.id === main.id || p.group === main.id)), 'everyone on the screen left');
  for (const { ctx } of phones) await ctx.close();
  await laptopCtx.close();
}

const { chromium } = await loadPlaywright();
// Every scenario makes a room from this one address: more than a real one may.
const app = await startServer(loadConfig({ port: 0, host: '127.0.0.1', log: createLogger('warn'), maxRoomsPerIp: 60, roomsPerMinute: 600, connectsPerMinute: 600 }));
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP arcade.test 127.0.0.1'] });
const base = `http://arcade.test:${app.port}`;
const problems = [];
let ok = true;
const todo = [
  ...GAMES.map((game) => ({ id: game.id, run: (kit) => checkGame(kit, game) })),
  { id: 'reeks', run: rounds },
  { id: 'controllers', run: controllers },
  { id: 'wegval', run: missed },
  { id: 'terrein', run: terrain },
  { id: 'kijker', run: watching },
  { id: 'opnieuw', run: again },
  { id: 'touch', run: touchLaptop },
  { id: 'tablet', run: tablet },
].filter((t) => !ONLY || ONLY.includes(t.id));
// One at a time: three 3D panes in software WebGL need the whole machine, next
// to another page the players hardly move and the check fails for nothing.
try {
  for (const { id, run } of todo) {
    const log = (text) => console.log(`${id}: ${text}`);
    try {
      await run({ browser, base, app, problems, log, until, sleep, fail, watchConsole });
    } catch (err) {
      ok = false;
      console.error(`FOUT (${id}): ${err.message}`);
    }
  }
} finally {
  await browser.close();
  await app.close();
}
for (const p of problems) console.error(p);
if (problems.length) ok = false;
console.log(ok ? 'OK: splitscreen werkt, elke telefoon bestuurt zijn eigen vak, geen consolefouten.' : 'NIET OK');
process.exit(ok ? 0 : 1);
