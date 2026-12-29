#!/usr/bin/env node
// Browser check for "phone as controller": a laptop page and a phone page
// (Playwright, Chromium). Pairs the phone via the QR token, presses buttons
// on the phone and checks on the server that the laptop's player moves.
// Also checks: no console errors or warnings on either page, unpair from the
// HUD stops the phone page. Starts its own server in this process.
//
//   node tools/pad-browsercheck.js                 # Turbo Kart GP + Tuimelrace
//   node tools/pad-browsercheck.js --shots docs/img  # also save small screenshots
//
// Needs Playwright (global install is fine, it is no dependency of this repo).
// The pages open http://arcade.test:<port>, mapped to 127.0.0.1: on
// "localhost" the laptop shows a hint instead of a QR code.
import { execSync, execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startServer } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { createLogger } from '../server/log.js';

const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
const GAMES = [
  { id: 'kartrace', title: 'Turbo Kart GP', press: 'GAS' },
  { id: 'tumble', title: 'Tuimelrace', stick: [0, -1] },
];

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

// Only seen in this test setup: COOP is ignored on plain http with a name
// other than localhost (production is https), and headless Chromium's
// software WebGL reports GPU stalls.
const SETUP_NOISE = [/Cross-Origin-Opener-Policy header has been ignored/, /GL Driver Message/];

function watchConsole(page, label, problems) {
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    if (SETUP_NOISE.some((re) => re.test(m.text()))) return;
    problems.push(`${label} console ${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`${label} error: ${e.message}`));
}

// The server-side state of a player's kart/runner (s.x, s.y).
function entityOf(app, name) {
  for (const room of app.rooms.rooms.values()) {
    const p = room.players.find((x) => x.name === name && !x.isBot);
    if (!p || !room.game) continue;
    const e = room.game._kart?.(p.id) ?? room.game.ent?.(p.id);
    if (e) return e.s;
  }
  return null;
}

async function shot(page, file, width) {
  if (!SHOTS) return;
  const path = join(SHOTS, file);
  await page.screenshot({ path });
  execFileSync('convert', [path, '-resize', `${width}x`, path]);
  try {
    execFileSync('pngquant', ['--force', '--skip-if-larger', '--output', path, '64', path]);
  } catch {
    /* pngquant missing or no gain: keep the resized PNG */
  }
  console.log(`  screenshot ${path}`);
}

async function checkGame(browser, base, app, game, problems) {
  console.log(`- ${game.title}`);
  const name = `Speler${game.id.slice(0, 3)}`;
  const laptopCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const laptop = await laptopCtx.newPage();
  watchConsole(laptop, 'laptop', problems);
  let token = null;
  laptop.on('websocket', (ws) => ws.on('framereceived', (f) => {
    if (typeof f.payload !== 'string' || !f.payload.includes('"padToken"')) return;
    token = JSON.parse(f.payload).token;
  }));
  await laptop.goto(`${base}/`);
  await laptop.fill('#nickname', name);
  await laptop.click(`[aria-label="${game.title} solo tegen bots"]`);
  await laptop.click('.lobby [data-key=pad]');
  await laptop.waitForSelector('canvas.qr--pad');
  for (let i = 0; i < 50 && !token; i++) await sleep(20);
  if (!token) fail('no pairing token on the laptop');

  const phoneCtx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const phone = await phoneCtx.newPage();
  watchConsole(phone, 'phone', problems);
  await phone.goto(`${base}/pad#${token}`);
  await phone.waitForSelector('.pad[data-screen="lobby"]');
  if ((await phone.evaluate(() => location.hash)) !== '') fail('the token stays in the address bar');
  await laptop.waitForSelector('.padlink__status[data-state="on"]');
  if (game.id === 'kartrace') {
    await shot(laptop, 'pad-lobby.png', 640);
    await shot(phone, 'pad-telefoon-lobby.png', 422);
  }

  await laptop.click('text=Start spel');
  await phone.waitForSelector('.pad[data-screen="pad"]');
  await laptop.waitForSelector('.pad-toggle[data-pad="on"]');
  await sleep(4500); // countdown
  const before = entityOf(app, name);
  if (!before) fail('player not found on the server');
  const x0 = before.x;
  const y0 = before.y;
  // Largest distance from the start while the phone holds the input (a
  // runner may fall off the course and respawn on the way).
  let moved = 0;
  const hold = async (ms) => {
    for (let t = 0; t < ms; t += 100) {
      await sleep(100);
      const s = entityOf(app, name);
      if (s) moved = Math.max(moved, Math.hypot(s.x - x0, s.y - y0));
    }
  };

  if (game.press) {
    const btn = phone.locator('.touch__btn', { hasText: game.press });
    const box = await btn.boundingBox();
    await phone.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await phone.mouse.down();
    await hold(2500);
    if (game.id === 'kartrace') {
      await shot(laptop, 'pad-laptop-spel.png', 640);
      await shot(phone, 'pad-telefoon-knoppen.png', 422);
    }
    await phone.mouse.up();
    if (game.id === 'kartrace' && SHOTS) {
      await phone.setViewportSize({ width: 390, height: 844 });
      await sleep(200);
      await shot(phone, 'pad-telefoon-staand.png', 195);
      await phone.setViewportSize({ width: 844, height: 390 });
    }
  } else {
    const zone = await phone.locator('.touch__zone').boundingBox();
    const cx = zone.x + zone.width * 0.35;
    const cy = zone.y + zone.height * 0.6;
    await phone.mouse.move(cx, cy);
    await phone.mouse.down();
    await phone.mouse.move(cx + game.stick[0] * 60, cy + game.stick[1] * 60, { steps: 5 });
    await hold(2500);
    await phone.mouse.up();
  }
  console.log(`  moved ${moved.toFixed(1)} units with the phone`);
  if (moved < 3) fail(`${game.title}: the player did not move with the phone`);

  // Unpair from the HUD: the phone page stops.
  await laptop.click('.pad-toggle');
  await laptop.click('#pad-overlay [data-key=pad-unpair]');
  await phone.waitForSelector('.pad[data-screen="stopped"]');
  await laptop.waitForSelector('.pad-toggle[data-pad="off"]');
  await laptopCtx.close();
  await phoneCtx.close();
}

const { chromium } = await loadPlaywright();
const app = await startServer(loadConfig({ port: 0, host: '127.0.0.1', log: createLogger('warn') }));
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP arcade.test 127.0.0.1'] });
const base = `http://arcade.test:${app.port}`;
const problems = [];
let ok = true;
try {
  for (const game of GAMES) await checkGame(browser, base, app, game, problems);
} catch (err) {
  ok = false;
  console.error(`FOUT: ${err.message}`);
} finally {
  await browser.close();
  await app.close();
}
for (const p of problems) console.error(p);
if (problems.length) ok = false;
console.log(ok ? 'OK: telefoon stuurt de speler aan, geen consolefouten.' : 'NIET OK');
process.exit(ok ? 0 : 1);
