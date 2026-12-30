#!/usr/bin/env node
// Browser check for Krochtkruipers: two real pages (Playwright, Chromium) go
// into the crypt together. A desktop page makes the room and plays with
// keyboard and mouse, a phone page (touch, landscape) joins and plays with
// the on-screen buttons. Checks: both pick a class, walk, attack and hurt
// monsters, choose an upgrade and reach the next room; the boss room draws;
// no console errors or warnings. Starts its own server in this process.
//
//   node tools/crypt-browsercheck.js                   # check only
//   node tools/crypt-browsercheck.js --shots docs/img  # also save small screenshots
//
// Needs Playwright (global install is fine, it is no dependency of this repo).
import { execSync, execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startServer } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { createLogger } from '../server/log.js';
import { CLASSES } from '../shared/games/crypt.js';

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

// Until test() is true, or fail.
async function until(test, what, ms = 8000) {
  for (let t = 0; t < ms; t += 50) {
    if (test()) return;
    await sleep(50);
  }
  fail(what);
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
  await desk.locator('.card', { hasText: 'Krochtkruipers' }).locator('.card__open').click();
  await desk.waitForSelector('.lobby');
  const code = [...app.rooms.rooms.keys()][0];
  const room = app.rooms.rooms.get(code);

  const phoneCtx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const phone = await phoneCtx.newPage();
  watchConsole(phone, 'telefoon', problems);
  await phone.goto(`${base}/?room=${code}`);
  await phone.locator('input:visible').first().fill('Bram');
  await phone.locator('#view-message').locator('text=Doe mee').click();
  await phone.waitForSelector('.lobby [data-key=ready]');
  await phone.click('.lobby [data-key=ready]');
  await desk.click('text=Start spel');
  await until(() => room.game?.ents?.length === 2, 'the game did not start');
  const g = room.game;
  const anna = g.ents.find((e) => e.player.name === 'Anna');
  const bram = g.ents.find((e) => e.player.name === 'Bram');

  // --- Classes: Anna with the keys, Bram taps a card twice.
  const at = async (page, x, y) => {
    const c = await page.locator('canvas.game-canvas').boundingBox();
    return [c.x + (c.width * x) / 480, c.y + (c.height * y) / 270];
  };
  await sleep(1300);
  if (await phone.locator('.touch').isVisible()) fail('touch buttons visible over the cards');
  const warrior = CLASSES.findIndex((c) => c.id === 'beukelaar');
  for (let i = 0; i < 8 && anna.cls !== warrior; i++) {
    await desk.keyboard.press('ArrowRight', { delay: 60 });
    await sleep(150);
  }
  if (anna.cls !== warrior) fail('the arrow keys do not move over the classes');
  const card = await at(phone, 84, 180); // card 4: Schemerling
  await phone.touchscreen.tap(...card);
  await sleep(250);
  if (CLASSES[bram.cls].id !== 'schemerling') fail(`the tap picked ${CLASSES[bram.cls].id}`);
  await shot(desk, 'crypt-klassen.png', 640);
  await shot(phone, 'crypt-klassen-telefoon.png', 422);
  await phone.touchscreen.tap(...card);
  await desk.keyboard.press('KeyJ', { delay: 60 });
  await until(() => g.phase === 1, 'the run did not start', 6000);
  if (!anna.picked || !bram.picked) fail('not everyone picked');
  console.log(`- klassen: Anna ${CLASSES[anna.cls].name}, Bram ${CLASSES[bram.cls].name}`);

  // --- Fight. Nobody may drop dead during the check.
  const nurse = setInterval(() => { for (const e of g.ents) if (!e.down) e.hp = Math.max(e.hp, e.max * 0.6); }, 100);
  const zone = await phone.locator('.touch__zone').boundingBox();
  for (const el of await phone.locator('.touch__btn').all()) {
    const r = await el.boundingBox();
    if (Math.min(r.width, r.height) < 56) fail(`touch button too small: ${await el.textContent()} ${r.width}`);
    if (r.x < zone.x + zone.width) fail(`touch button over the joystick: ${await el.textContent()}`);
  }
  const from = { ax: anna.s.x, bx: bram.s.x };
  await desk.keyboard.down('KeyD');
  await phone.mouse.move(zone.x + 150, zone.y + 200);
  await phone.mouse.down();
  await phone.mouse.move(zone.x + 210, zone.y + 200, { steps: 4 });
  await sleep(1300);
  await desk.keyboard.up('KeyD');
  await phone.mouse.up();
  if (anna.s.x - from.ax < 60) fail('Anna did not walk with the keyboard');
  if (bram.s.x - from.bx < 60) fail('Bram did not walk with the joystick');
  // Anna follows the nearest monster with mouse and keys; Bram holds AANVAL.
  const btn = await phone.locator('.touch__btn', { hasText: 'AANVAL' }).boundingBox();
  await phone.mouse.move(btn.x + btn.width / 2, btn.y + btn.height / 2);
  await phone.mouse.down();
  const c0 = await at(desk, 0, 0);
  await desk.mouse.move(...(await at(desk, 300, 140)));
  await desk.mouse.down();
  let shotDone = false;
  for (let i = 0; i < 240 && g.phase === 1; i++) {
    const f = g.nearestFoe(anna.s.x, anna.s.y, 900) ?? g.foes.find((o) => o.on);
    const keys = f ? [Math.abs(f.x - anna.s.x) > 18 && (f.x > anna.s.x ? 'KeyD' : 'KeyA'), Math.abs(f.y - anna.s.y) > 18 && (f.y > anna.s.y ? 'KeyS' : 'KeyW')].filter(Boolean) : [];
    if (f) await desk.mouse.move(c0[0] + 640 + Math.sign(f.x - anna.s.x) * (100 + (i % 5)), c0[1] + 330 + Math.sign(f.y - anna.s.y) * 60);
    for (const k of keys) await desk.keyboard.down(k);
    await sleep(140);
    for (const k of keys) await desk.keyboard.up(k);
    if (i % 12 === 5) await desk.keyboard.press('KeyQ', { delay: 50 });
    if (i % 12 === 9) await desk.keyboard.press('KeyE', { delay: 50 });
    if (!shotDone && i > 6 && g.alive >= 5) {
      shotDone = true;
      await shot(desk, 'crypt-gevecht.png', 640);
      await shot(phone, 'crypt-gevecht-telefoon.png', 422);
    }
    if (i > 110) for (const o of g.foes) if (o.on) o.hp = Math.min(o.hp, 5); // long enough
  }
  await desk.mouse.up();
  await phone.mouse.up();
  console.log(`  schade: Anna ${Math.round(anna.dealt)}, Bram ${Math.round(bram.dealt)}`);
  if (!anna.dealt) fail('Anna hurt nobody');
  if (!bram.dealt) fail('Bram hurt nobody');

  // --- Upgrade: Anna clicks, Bram taps.
  await until(() => g.phase === 2, 'the room was not cleared', 60000);
  await sleep(1000);
  await shot(desk, 'crypt-verbetering.png', 640);
  await desk.mouse.click(...(await at(desk, 240, 120)));
  await phone.touchscreen.tap(...(await at(phone, 92, 120)));
  await until(() => anna.chosen && bram.chosen, 'the choice did not arrive');
  if (anna.ups.reduce((a, b) => a + b) !== 1 || bram.ups.reduce((a, b) => a + b) !== 1) fail('not exactly one upgrade each');
  await until(() => g.depth === 1 && g.phase === 1, 'room 2 did not start');
  console.log('- verbetering gekozen, kamer 2 begonnen');

  // --- Straight to the boss, for the picture.
  g.depth = g.rooms - 1;
  g.enterRoom();
  g.startCountdown(1);
  await until(() => g.phase === 1 && g.foes.some((f) => f.on && f.type === 5), 'no boss');
  await sleep(300);
  await desk.keyboard.down('KeyD');
  await sleep(1300);
  await desk.keyboard.up('KeyD');
  await until(() => g.zones.filter((z) => z.kind === 0 && z.t > 20).length > 1, 'the boss does nothing', 15000);
  await sleep(120);
  await shot(desk, 'crypt-baas.png', 640);
  await shot(phone, 'crypt-baas-telefoon.png', 422);
  clearInterval(nurse);
  for (const f of g.foes) if (f.on) g.hurtFoe(f, 1e6, anna);
  await desk.waitForSelector('.lobby', { timeout: 12000 });
  if (!(await desk.locator('text=de Kelderkoning is verslagen').count())) fail('no result in the lobby');
  console.log('- baas verslagen, uitslag in de lobby');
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
console.log(ok ? 'OK: laptop en telefoon spelen samen, geen consolefouten.' : 'NIET OK');
process.exit(ok ? 0 : 1);
