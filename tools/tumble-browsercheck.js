#!/usr/bin/env node
// Browser check for Tuimelrace (Playwright, Chromium): a desktop page with
// keyboard and mouse and a phone page with touch. On a sample of the courses:
// the runner goes where the camera looks (Q/E, dragging with the right mouse
// button, dragging a finger), V and OOG switch to first person, a jump works
// there, holding push does not walk, the mouse is free again after V and after
// the finish, and there are no console errors or warnings. Starts its own server.
//
//   node tools/tumble-browsercheck.js                     # klok, koraal, polder
//   node tools/tumble-browsercheck.js --courses snoep,ijs # others ('alle' = all)
//   node tools/tumble-browsercheck.js --shots docs/img    # also save small screenshots
//
// The phone as a controller: node tools/pad-browsercheck.js --only tumble
import { execSync, execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startServer } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { createLogger } from '../server/log.js';
import { BIT, placeRunner } from '../shared/physics/tumble.js';
import { TUMBLE_COURSES } from '../shared/maps/tumble-courses.js';

const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);
const SHOTS = arg('--shots');
const wanted = arg('--courses') ?? 'klok,koraal,polder';
const COURSES = wanted === 'alle' ? TUMBLE_COURSES.map((c) => c.id) : wanted.split(',');
const AT_ONCE = Number(arg('--jobs') ?? 2); // courses at the same time (software WebGL is heavy)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (msg) => {
  throw new Error(msg);
};
const until = async (check, what, ms = 10000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(30)) {
    const v = await check();
    if (v) return v;
  }
  return fail(`timeout: ${what}`);
};

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    const root = execSync('npm root -g').toString().trim();
    return import(pathToFileURL(join(root, 'playwright', 'index.mjs')).href);
  }
}

const problems = [];
function watchConsole(page, label) {
  page.on('console', (m) => {
    // Headless Chromium's software WebGL reports GPU stalls.
    if ((m.type() === 'error' || m.type() === 'warning') && !/GL Driver Message/.test(m.text())) problems.push(`${label} console ${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`${label} error: ${e.message}`));
}

async function shot(page, file, width) {
  if (!SHOTS) return;
  const path = join(SHOTS, `${file}.webp`);
  const png = await page.screenshot();
  execFileSync('convert', ['png:-', '-resize', `${width}x`, '-quality', '72', path], { input: png });
  console.log(`  screenshot ${path}`);
}

// A solo game on this course; returns its page and the runner on the server.
async function start(browser, app, base, id, touch) {
  const ctx = await browser.newContext(touch
    ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }
    : { viewport: { width: 800, height: 500 } });
  const page = await ctx.newPage();
  const name = `${touch ? 'Tel' : 'Pc'}${id}`;
  watchConsole(page, name);
  await page.goto(`${base}/`);
  await page.fill('#nickname', name);
  await page.click('[aria-label="Tuimelrace solo tegen bots"]');
  await page.selectOption('#setting-course', id);
  await page.click('text=Start spel');
  const game = await until(() => [...app.rooms.rooms.values()].find((r) => r.players.some((p) => p.name === name))?.game, 'a game');
  await until(() => game.phase === 1, 'the race starts');
  game._checkEnd = () => {}; // the bots are quick: do not end the race during the checks
  if (game.course.id !== id) fail(`course ${game.course.id} instead of ${id}`);
  const e = game.ents.find((x) => x.player.name === name);
  for (const o of game.ents) if (o !== e) o.done = true; // bots out of the way: no shoving during the checks
  // Back to a checkpoint (its middle), standing still.
  const place = async (cp) => {
    placeRunner(e.s, game.course, cp, game.tickNo);
    e.s.x = game.course.checkpoints[cp].x;
    await sleep(700);
    return { x: e.s.x, y: e.s.y };
  };
  return { ctx, page, e, place };
}

async function desktop(browser, app, base, id) {
  const { ctx, page, e, place } = await start(browser, app, base, id, false);
  const hold = async (key, ms) => {
    await page.keyboard.down(key);
    await sleep(ms);
    await page.keyboard.up(key);
  };
  // Q: turn left (more than a quarter), forward is now to the left.
  let from = await place(0);
  await hold('KeyQ', 700);
  await page.keyboard.down('KeyW');
  await until(() => e.s.x < from.x - 1.5, `${id}: forward follows the camera (Q)`);
  await page.keyboard.up('KeyW');
  if (Math.abs(e.s.y - from.y) > 3) fail(`${id}: ran along the course instead of where the camera looks`);
  // C: straight ahead again.
  await page.keyboard.press('KeyC');
  from = await place(0);
  await page.keyboard.down('KeyW');
  await until(() => e.s.y > from.y + 1.5, `${id}: straight ahead after C`);
  await page.keyboard.up('KeyW');
  // Drag with the right mouse button: to the right.
  from = await place(1);
  await page.mouse.move(300, 300);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(560, 300, { steps: 8 });
  await page.mouse.up({ button: 'right' });
  await sleep(150);
  await page.keyboard.down('KeyW');
  await until(() => e.s.x > from.x + 1.5, `${id}: forward follows the camera (dragging)`);
  await page.keyboard.up('KeyW');
  await place(1);
  await shot(page, `tuimelrace-${id}-gedraaid`, 480);
  await page.keyboard.press('KeyC');
  await sleep(200);
  await shot(page, `tuimelrace-${id}`, 480);
  // First person: a jump forward, then back to the chase camera.
  await page.keyboard.press('KeyV');
  await page.waitForSelector('canvas[data-view=first]');
  await place(1);
  await page.keyboard.down('KeyW');
  await page.keyboard.down('Space');
  await until(() => e.s.vz > 2 || e.s.z > e.s.cp + 0.5, `${id}: jumping in first person`);
  await shot(page, `tuimelrace-${id}-ogen`, 480);
  await page.keyboard.up('Space');
  await page.keyboard.up('KeyW');
  // The mouse looks once it is caught; Esc and V give it back.
  await page.mouse.click(400, 300);
  await until(() => page.evaluate(() => document.pointerLockElement !== null), `${id}: a click catches the mouse`);
  await page.keyboard.press('KeyV');
  await page.waitForSelector('canvas[data-view=chase]');
  const free = () => page.evaluate(() => document.pointerLockElement === null);
  await until(free, `${id}: the mouse is free again`);
  // Holding push while standing still in first person: the runner stays put.
  await page.keyboard.press('KeyV');
  await page.waitForSelector('canvas[data-view=first]');
  await place(0);
  await page.keyboard.down('ShiftLeft');
  await sleep(500); // the push itself lunges a little
  const { bits } = e.s;
  const cruise = Math.hypot(e.s.vx, e.s.vy);
  await page.keyboard.up('ShiftLeft');
  if (!(bits & BIT.PREV_B)) fail(`${id}: Shift did not arrive`);
  if (cruise > 1) fail(`${id}: holding push makes the runner walk (${cruise.toFixed(1)}/s)`);
  // Finishing gives the mouse back by itself.
  await sleep(1300); // Chrome refuses a new lock right after the last one ended
  await page.mouse.click(400, 300);
  await until(async () => !(await free()), `${id}: a click catches the mouse again`);
  e.done = true;
  await until(free, `${id}: the mouse is free after the finish`);
  await ctx.close();
}

async function phone(browser, app, base, id) {
  const { ctx, page, e, place } = await start(browser, app, base, id, true);
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([n, x, y]) => ({ id: n, x, y })) });
  const swipe = async (n, x0, y0, x1, y1) => {
    await touch('touchStart', [[n, x0, y0]]);
    for (let i = 1; i <= 8; i++) {
      await touch('touchMove', [[n, x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8]]);
      await sleep(20);
    }
  };
  const from = await place(0);
  await swipe(1, 560, 150, 740, 150);
  await touch('touchEnd', []);
  await sleep(150);
  if (Math.abs(e.s.x - from.x) > 0.5 || e.s.z > 0.2) fail(`${id}: turning the camera moved the runner`);
  await swipe(2, 170, 280, 170, 210); // the joystick up
  await until(() => e.s.x > from.x + 1.5, `${id}: the joystick follows the camera`);
  await touch('touchEnd', []);
  await page.locator('.touch__btn', { hasText: 'OOG' }).tap();
  await page.waitForSelector('canvas[data-view=first]');
  await place(1);
  await shot(page, `tuimelrace-${id}-telefoon`, 422);
  const jump = until(() => e.s.vz > 2, `${id}: SPRING jumps`);
  await page.locator('.touch__btn', { hasText: 'SPRING' }).tap();
  await jump;
  await ctx.close();
}

const { chromium } = await loadPlaywright();
const app = await startServer(loadConfig({ port: 0, host: '127.0.0.1', log: createLogger('error') }));
const browser = await chromium.launch();
const base = `http://localhost:${app.port}`;
let ok = true;
const queue = COURSES.slice();
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (let id = queue.shift(); id; id = queue.shift()) {
    try {
      await desktop(browser, app, base, id);
      await phone(browser, app, base, id);
      console.log(`- ${id}: toetsenbord, muis en touch in orde`);
    } catch (err) {
      ok = false;
      console.error(`FOUT: ${err.message}`);
    }
  }
}));
await browser.close();
await app.close();
for (const p of problems) console.error(p);
if (problems.length) ok = false;
console.log(ok ? 'OK: camera en first person werken, geen consolefouten.' : 'NIET OK');
process.exit(ok ? 0 : 1);
