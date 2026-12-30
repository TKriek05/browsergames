#!/usr/bin/env node
// Browser check for Kermisknokkers: two real pages (Playwright, Chromium)
// play a duel. A desktop page makes the room and plays with the keyboard, a
// phone page (touch, landscape) joins with the link and plays with the
// on-screen buttons. Checks: both pick a fighter, the fight starts, both
// fighters move and take damage, no console errors or warnings. Starts its
// own server in this process.
//
//   node tools/duel-browsercheck.js                   # check only
//   node tools/duel-browsercheck.js --shots docs/img  # also save small screenshots
//
// Needs Playwright (global install is fine, it is no dependency of this repo).
import { execSync, execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startServer } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { createLogger } from '../server/log.js';

const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (msg) => {
  throw new Error(msg);
};

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    const root = execSync('npm root -g').toString().trim();
    return import(pathToFileURL(join(root, 'playwright', 'index.mjs')).href);
  }
}

const SETUP_NOISE = [/Cross-Origin-Opener-Policy header has been ignored/, /GL Driver Message/];
function watchConsole(page, label, problems) {
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    if (SETUP_NOISE.some((re) => re.test(m.text()))) return;
    problems.push(`${label} console ${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`${label} error: ${e.message}`));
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

const game = (app) => {
  for (const room of app.rooms.rooms.values()) if (room.game?.ents) return room.game;
  return null;
};

async function holdKeys(page, keys, ms) {
  for (const k of keys) await page.keyboard.down(k);
  await sleep(ms);
  for (const k of keys) await page.keyboard.up(k);
}

async function tap(page, label) {
  const btn = page.locator('.touch__btn', { hasText: label });
  const box = await btn.boundingBox();
  if (!box) fail(`touch button ${label} not found`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await sleep(60);
  await page.mouse.up();
}

const { chromium } = await loadPlaywright();
const app = await startServer(loadConfig({ port: 0, host: '127.0.0.1', log: createLogger('warn') }));
const browser = await chromium.launch();
const base = `http://localhost:${app.port}`;
const problems = [];
let ok = true;
try {
  const deskCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const desk = await deskCtx.newPage();
  watchConsole(desk, 'desktop', problems);
  await desk.goto(`${base}/`);
  await desk.fill('#nickname', 'Anna');
  await desk.locator('.card', { hasText: 'Kermisknokkers' }).locator('.card__open').click();
  await desk.waitForSelector('.lobby');
  const code = [...app.rooms.rooms.keys()][0];
  if (!code) fail('no room');
  console.log(`- kamer ${code}`);

  const phoneCtx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const phone = await phoneCtx.newPage();
  watchConsole(phone, 'telefoon', problems);
  await phone.goto(`${base}/?room=${code}`);
  await phone.locator('input:visible').first().fill('Bram');
  await phone.locator('#view-message').locator('text=Doe mee').click();
  await phone.waitForSelector('.lobby [data-key=ready]');
  await desk.evaluate(() => window.scrollTo(0, 0));
  await shot(desk, 'duel-lobby.png', 640);
  await phone.click('.lobby [data-key=ready]');
  await desk.click('text=Start spel');

  // Picker: desktop moves two cards on and confirms with J; the phone taps a card twice.
  await sleep(1200);
  await shot(desk, 'duel-kiezer.png', 640);
  await shot(phone, 'duel-kiezer-telefoon.png', 422);
  // The touch buttons lie over the cards: hidden while picking.
  if (await phone.locator('.touch').isVisible()) fail('touch buttons visible over the picker');
  await desk.keyboard.press('ArrowRight');
  await sleep(150);
  await desk.keyboard.press('ArrowRight');
  await sleep(150);
  await desk.keyboard.press('KeyJ');
  const canvas = await phone.locator('canvas.game-canvas').boundingBox();
  // Taps on a panel over the picker (its text, the close button) never reach the cards under it.
  const mine = () => game(app).ents.find((e) => e.player.name === 'Bram');
  const before = mine().fighter;
  for (const toggle of ['controls', 'pad']) {
    const panel = phone.locator(toggle === 'pad' ? '.pad-overlay' : '.ctl-overlay:not(.pad-overlay)');
    const button = phone.locator(`.hud [data-key=${toggle}]`);
    // The first-time flash of the controls lets taps through on purpose: close it and open the real panel.
    if (await panel.isVisible()) await button.tap();
    await button.tap();
    await panel.waitFor({ state: 'visible' });
    const r = await panel.boundingBox();
    for (const [fx, fy] of [[0.2, 0.5], [0.2, 0.5], [0.5, 0.7], [0.5, 0.7]]) await phone.touchscreen.tap(r.x + r.width * fx, r.y + r.height * fy);
    await sleep(150);
    if (mine().fighter !== before || mine().picked) fail(`a tap on the ${toggle} panel reached the picker`);
    await panel.locator('.ctl-overlay__close').tap();
    await sleep(150);
    if (mine().fighter !== before || mine().picked) fail(`closing the ${toggle} panel reached the picker`);
  }
  console.log('  tikken op de panelen raken de kiezer niet');
  // Card 10 (bottom right) in a 480 × 270 picture.
  const cx = canvas.x + canvas.width * ((480 / 2 + 2 * 86) / 480);
  const cy = canvas.y + canvas.height * ((34 + 82 + 38) / 270);
  await phone.mouse.click(cx, cy);
  await sleep(200);
  await phone.mouse.click(cx, cy);
  for (let i = 0; i < 40 && game(app)?.phase !== 1; i++) await sleep(250);
  const g = game(app);
  if (!g || g.phase !== 1) fail('the fight did not start');
  const [a, b] = g.ents;
  console.log(`  knokkers: ${a.player.name} = ${a.fighter}, ${b.player.name} = ${b.fighter}`);
  if (!a.picked || !b.picked) fail('not everyone picked');
  const x0 = [a.s.x, b.s.x];

  // Fight a bit: the desktop walks in and swings, the phone pushes the stick and hits buttons.
  const zone = await phone.locator('.touch__zone').boundingBox();
  // Button sizes: main action 72 px, the others at least 56 px, clear of the joystick.
  for (const el of await phone.locator('.touch__btn').all()) {
    const r = await el.boundingBox();
    const main = await el.evaluate((n) => n.classList.contains('touch__btn--main'));
    if (Math.min(r.width, r.height) < (main ? 72 : 56)) fail(`touch button too small: ${await el.textContent()} ${r.width}`);
    if (r.x < zone.x + zone.width) fail(`touch button over the joystick: ${await el.textContent()}`);
  }
  const fight = (async () => {
    for (let i = 0; i < 6; i++) {
      await holdKeys(desk, ['KeyD'], 350);
      await desk.keyboard.press('KeyJ');
      await sleep(120);
      await desk.keyboard.press('KeyK');
      await sleep(300);
    }
  })();
  let phoneWalk = 0;
  const touchFight = (async () => {
    // Stick to the right: the phone fighter (on the right) walks back, away from any push.
    if (!(await phone.locator('.touch').isVisible())) fail('touch buttons hidden during the fight');
    await phone.mouse.move(zone.x + zone.width * 0.35, zone.y + zone.height * 0.6);
    await phone.mouse.down();
    const before = b.s.x;
    await phone.mouse.move(zone.x + zone.width * 0.35 + 60, zone.y + zone.height * 0.6, { steps: 4 });
    await sleep(700);
    phoneWalk = b.s.x - before;
    await phone.mouse.up();
    for (const label of ['LICHT', 'ZWAAR', 'STREEK', 'LICHT', 'BLOK', 'SPRING']) {
      await tap(phone, label);
      await sleep(250);
    }
  })();
  await sleep(1500);
  await shot(desk, 'duel-gevecht.png', 640);
  await shot(phone, 'duel-gevecht-telefoon.png', 422);
  await Promise.all([fight, touchFight]);
  const moved = Math.abs(a.s.x - x0[0]);
  console.log(`  bewogen: desktop ${moved.toFixed(2)}, telefoon (joystick) ${phoneWalk.toFixed(2)}; schade gedaan: ${a.dealt} en ${b.dealt}`);
  if (moved < 0.5) fail('the desktop fighter did not move');
  if (phoneWalk < 0.5) fail('the phone fighter did not walk with the stick');
  if (a.dealt + b.dealt === 0) fail('nobody got hit');

  // Round 2: the banner RONDE 2 comes before the countdown (look at the screenshot).
  b.hp = 0;
  for (let i = 0; i < 60 && g.round !== 2; i++) await sleep(100);
  if (g.round !== 2) fail('round 2 did not start');
  await sleep(500);
  await shot(desk, 'duel-ronde.png', 640);
  await deskCtx.close();
  await phoneCtx.close();
} catch (err) {
  ok = false;
  console.error(`FOUT: ${err.message}`);
} finally {
  await browser.close();
  await app.close();
}
for (const p of problems) console.error(p);
if (problems.length) ok = false;
console.log(ok ? 'OK: twee pagina’s spelen een duel, geen consolefouten.' : 'NIET OK');
process.exit(ok ? 0 : 1);
