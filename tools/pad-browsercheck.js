#!/usr/bin/env node
// Browser check for "phone as controller": a laptop page and a phone page in
// landscape with touch (Playwright, Chromium). Pairs the phone via the QR
// token and plays a bit of several kinds of game with it, checking on the
// server that it worked:
//   Turbo Kart GP  stick game: hold GAS, the kart drives
//   Kermisknokkers stick game: pick a fighter, hold and let go of BLOK
//   Spetterveld    twin: drag to look (the yaw changes) and fire (ammo drops)
//   Tuimelrace     twin: drag to turn the camera, the stick follows it, OOG
//   Vier op een rij trackpad: move the arrow to a column, tap = a move
//   Quizkoorts     answer buttons: the answer arrives
//   Mijnenveger    trackpad: tap opens a cell, long press places a flag
// Also: no console errors or warnings on either page, unpair from the HUD
// stops the phone page. Starts its own server in this process.
//
//   node tools/pad-browsercheck.js                   # all games
//   node tools/pad-browsercheck.js --only quiz,mines # some of them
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
import { BTN } from '../shared/messages.js';

const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
const ONLY = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;
const PHONE = { width: 844, height: 390 }; // a phone on its side (CSS px)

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
const until = async (check, what, ms = 8000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await check();
    if (v) return v;
    await sleep(50);
  }
  return fail(`timeout: ${what}`);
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

// The server side of the human player `name`: { room, player, game }.
function serverSide(app, name) {
  for (const room of app.rooms.rooms.values()) {
    const player = room.players.find((x) => x.name === name && !x.isBot);
    if (player) return { room, player, game: room.game };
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

// --- Touch on the phone (real touch events through CDP) -------------------------------
async function touchHelpers(phone) {
  const cdp = await phone.context().newCDPSession(phone);
  const fingers = new Map(); // id → { x, y }
  const send = (type) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: [...fingers].map(([id, p]) => ({ x: p.x, y: p.y, id, radiusX: 8, radiusY: 8, force: 1 })),
  });
  return {
    async down(id, x, y) {
      fingers.set(id, { x, y });
      await send('touchStart');
    },
    async move(id, x, y, steps = 1, stepMs = 16) {
      const from = fingers.get(id);
      for (let i = 1; i <= steps; i++) {
        fingers.set(id, { x: from.x + ((x - from.x) * i) / steps, y: from.y + ((y - from.y) * i) / steps });
        await send('touchMove');
        if (stepMs) await sleep(stepMs);
      }
    },
    async up(id) {
      const p = fingers.get(id);
      fingers.delete(id);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [...fingers].map(([i, q]) => ({ x: q.x, y: q.y, id: i })) });
      return p;
    },
    async tap(x, y, holdMs = 60) {
      await this.down(9, x, y);
      await sleep(holdMs);
      await this.up(9);
    },
  };
}

const center = (box) => [box.x + box.width / 2, box.y + box.height / 2];
async function boxOf(page, selector) {
  const b = await page.locator(selector).first().boundingBox();
  if (!b) fail(`${selector} not visible`);
  return b;
}

// Where the virtual arrow is on the laptop (CSS px).
async function arrowAt(laptop) {
  return laptop.evaluate(() => {
    const el = document.querySelector('.vpointer');
    if (!el || el.hidden) return null;
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(el.style.transform);
    return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
  });
}

// Drag slowly on the phone trackpad until the arrow is near (tx, ty).
async function steerArrow(laptop, phone, touch, tx, ty) {
  const pad = await boxOf(phone, '.pc__track');
  for (let round = 0; round < 12; round++) {
    const at = (await arrowAt(laptop)) ?? { x: NaN, y: NaN };
    const ex = tx - at.x;
    const ey = ty - at.y;
    if (Math.hypot(ex, ey) < 6) return;
    // Slow drags: the phone barely accelerates (gain ≈ 1.1), the laptop × 1.6.
    const k = Number.isNaN(ex) ? 0.05 : 1 / (1.1 * 1.6);
    const dx = Math.max(-pad.width * 0.4, Math.min(pad.width * 0.4, (Number.isNaN(ex) ? 4 : ex) * k));
    const dy = Math.max(-pad.height * 0.4, Math.min(pad.height * 0.4, (Number.isNaN(ey) ? 4 : ey) * k));
    const [cx, cy] = center(pad);
    await touch.down(1, cx - dx / 2, cy - dy / 2);
    await touch.move(1, cx + dx / 2, cy + dy / 2, Math.max(4, Math.ceil(Math.hypot(dx, dy) / 3)), 20);
    await touch.up(1);
    await sleep(120);
  }
  const at = await arrowAt(laptop);
  fail(`arrow did not reach ${tx},${ty} (at ${JSON.stringify(at)})`);
}

// --- Per game: what to do with the phone and how to see it worked -------------------
const GAMES = [
  {
    id: 'kartrace', title: 'Turbo Kart GP', countdown: 4500,
    async play({ app, name, phone, touch, laptop }) {
      const s0 = { ...serverSide(app, name).game._kart(serverSide(app, name).player.id).s };
      const [x, y] = center(await boxOf(phone, '.pc__btn--main'));
      await touch.down(2, x, y);
      let moved = 0;
      for (let t = 0; t < 2500; t += 100) {
        await sleep(100);
        const s = serverSide(app, name).game._kart(serverSide(app, name).player.id).s;
        moved = Math.max(moved, Math.hypot(s.x - s0.x, s.y - s0.y));
      }
      await shot(laptop, 'pad-laptop-spel.png', 640);
      await shot(phone, 'pad-telefoon-knoppen.png', 422);
      await touch.up(2);
      console.log(`  kart drove ${moved.toFixed(1)} units on GAS`);
      if (moved < 3) fail('the kart did not move with the phone');
      if (SHOTS) {
        await phone.setViewportSize({ width: 390, height: 844 });
        await sleep(300);
        await shot(phone, 'pad-telefoon-staand.png', 195);
        await phone.setViewportSize(PHONE);
        await sleep(300);
      }
    },
  },
  {
    id: 'duel', title: 'Kermisknokkers', countdown: 1200,
    async play({ app, name, phone, touch }) {
      const ent = () => { const s = serverSide(app, name); return s.game.ent(s.player.id); };
      // Picker on the laptop: the stick moves to the next card, LICHT confirms.
      const before = ent().fighter;
      const [zx, zy] = center(await boxOf(phone, '.pc__zone--stick'));
      await touch.down(1, zx, zy);
      await touch.move(1, zx + 70, zy, 4);
      await until(() => ent().fighter !== before, 'the stick picks another fighter');
      await touch.up(1);
      await sleep(200);
      const picked = ent().fighter;
      await touch.tap(...center(await boxOf(phone, '.pc__btn--main')));
      await until(() => ent().picked, 'LICHT confirms the fighter');
      await until(() => serverSide(app, name).game.phase === 1, 'the fight starts');
      if (ent().fighter !== picked) fail('another fighter than picked');
      // Hold BLOK; locking the phone (page hidden) lets go of it.
      const blok = phone.locator('.pc__btn', { hasText: 'BLOK' });
      await touch.down(2, ...center(await blok.boundingBox()));
      await until(() => (ent().s.prev & BTN.Y) !== 0, 'BLOK held');
      await phone.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await until(() => (ent().s.prev & BTN.Y) === 0, 'BLOK let go while the finger is still down');
      await touch.up(2);
      await phone.evaluate(() => {
        delete document.visibilityState;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      console.log('  picked a fighter and blocked with the phone');
    },
  },
  {
    id: 'crypt', title: 'Krochtkruipers', countdown: 1200,
    async play({ app, name, phone, touch }) {
      const ent = () => { const s = serverSide(app, name); return s.game.ent(s.player.id); };
      // Cards on the laptop: the stick moves to the next class, AANVAL confirms.
      const before = ent().cls;
      const [zx, zy] = center(await boxOf(phone, '.pc__zone--stick'));
      await touch.down(1, zx, zy);
      await touch.move(1, zx + 70, zy, 4);
      await until(() => ent().cls !== before, 'the stick picks another class');
      await touch.up(1);
      await sleep(200);
      const picked = ent().cls;
      await touch.tap(...center(await boxOf(phone, '.pc__btn--main')));
      await until(() => ent().picked, 'AANVAL confirms the class');
      await until(() => serverSide(app, name).game.phase === 1, 'the run starts');
      if (ent().cls !== picked) fail('another class than picked');
      // Walk with the left stick, aim down with the right one while attacking from the same thumb.
      const x0 = ent().s.x;
      await touch.down(1, zx, zy);
      await touch.move(1, zx + 70, zy, 4);
      await until(() => ent().s.x > x0 + 40, 'walking with the stick');
      await touch.up(1);
      const [fx, fy] = center(await boxOf(phone, '.pc__btn--main'));
      const swing = ent().swing;
      await touch.down(2, fx, fy);
      await touch.move(2, fx - 5, fy - 75, 6);
      await until(() => ent().swing !== swing, 'attacking');
      await until(() => Math.abs(ent().aim - Math.PI * 1.5) < 0.4, 'aiming up by dragging from AANVAL');
      await touch.up(2);
      ent().s.cd = 0;
      await touch.tap(...center(await phone.locator('.pc__btn', { hasText: 'DUIK' }).boundingBox()));
      await until(() => ent().s.cd > 0, 'DUIK dodges');
      console.log('  picked a class, walked, aimed, attacked and dodged with the phone');
    },
  },
  {
    id: 'paintball', title: 'Spetterveld', countdown: 4500,
    async play({ app, name, phone, touch, laptop }) {
      const ent = () => { const s = serverSide(app, name); return s.game.ent(s.player.id); };
      const yaw0 = ent().yaw;
      const look = await boxOf(phone, '.pc__zone--look');
      const [cx, cy] = center(look);
      await touch.down(1, cx - 60, cy);
      await touch.move(1, cx + 90, cy - 20, 12, 25);
      await touch.up(1);
      await sleep(400);
      const turned = Math.abs(((ent().yaw - yaw0 + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      console.log(`  looked around ${turned.toFixed(2)} rad by dragging`);
      if (turned < 0.3) fail('dragging on the phone did not turn the player');
      await until(() => serverSide(app, name).game.playing, 'the countdown is over', 10000);
      await sleep(300);
      // Bots shoot back: try again if we were splatted (a dead player cannot fire).
      let ammo0 = 0;
      for (let attempt = 0; attempt < 3; attempt++) {
        await until(() => ent().alive && ent().reload <= 0, 'alive and loaded', 10000);
        ammo0 = ent().ammo;
        const [fx, fy] = center(await boxOf(phone, '.pc__btn--main'));
        await touch.down(2, fx, fy);
        await touch.move(2, fx - 30, fy - 10, 6, 30); // fire + aim with the same thumb
        if (attempt === 0) {
          await shot(phone, 'pad-telefoon-spetterveld.png', 422);
          await shot(laptop, 'pad-laptop-spetterveld.png', 640);
        }
        await touch.up(2);
        await sleep(300);
        if (ent().ammo < ammo0) break;
      }
      console.log(`  ammo ${ammo0} → ${ent().ammo} after VUUR`);
      if (!(ent().ammo < ammo0)) fail('VUUR on the phone did not fire');
    },
  },
  {
    id: 'tumble', title: 'Tuimelrace', countdown: 4500,
    async play({ app, name, phone, touch, laptop }) {
      const s = () => { const x = serverSide(app, name); return x.game.ent(x.player.id).s; };
      await until(() => serverSide(app, name).game.phase === 1, 'the race starts');
      // Turn the camera a good quarter to the right, then push the stick up:
      // the runner goes to the right in the world.
      const [cx, cy] = center(await boxOf(phone, '.pc__zone--look'));
      await touch.down(1, cx - 90, cy - 60);
      await touch.move(1, cx + 130, cy - 60, 14, 25);
      await touch.up(1);
      await sleep(200);
      const x0 = s().x;
      const y0 = s().y;
      const [zx, zy] = center(await boxOf(phone, '.pc__zone--stick'));
      await touch.down(2, zx, zy);
      await touch.move(2, zx, zy - 70, 4);
      await until(() => s().x - x0 > 1.5, 'the stick follows the camera');
      await touch.up(2);
      if (Math.abs(s().y - y0) > 2.5) fail('the runner went along the course, not where the camera looks');
      await touch.tap(...center(await phone.locator('.pc__btn', { hasText: 'OOG' }).boundingBox()));
      await laptop.waitForSelector('canvas[data-view=first]');
      await sleep(500);
      await shot(phone, 'tuimelrace-pad.png', 422);
      await shot(laptop, 'tuimelrace-pad-laptop.png', 640);
      const air = until(() => s().z > 0.6 || s().vz > 3, 'SPRING jumps');
      await touch.tap(...center(await boxOf(phone, '.pc__btn--main')));
      await air;
      console.log('  turned the camera, ran that way, looked through the eyes and jumped');
    },
  },
  {
    id: 'connect4', title: 'Vier op een rij', countdown: 300,
    async play({ app, name, phone, touch, laptop }) {
      const side = () => serverSide(app, name);
      const mine = () => side().game.state.board.filter((c) => c === side().game.seatOf(side().player)).length;
      await until(() => side().game.state.turn === side().game.seatOf(side().player), 'my turn');
      const before = mine();
      const canvas = await boxOf(laptop, '.board-layout__canvas canvas');
      // Column 4 of 7, somewhere in the board.
      await steerArrow(laptop, phone, touch, canvas.x + canvas.width * 0.5, canvas.y + canvas.height * 0.5);
      await shot(laptop, 'pad-laptop-bordspel.png', 640);
      await shot(phone, 'pad-telefoon-trackpad.png', 422);
      const pad = await boxOf(phone, '.pc__track');
      await touch.tap(...center(pad));
      await until(() => mine() > before, 'a move from the phone');
      console.log('  a disc dropped with a tap on the trackpad');
    },
  },
  {
    id: 'quiz', title: 'Quizkoorts', countdown: 0,
    async play({ app, name, phone, touch, laptop }) {
      const side = () => serverSide(app, name);
      await until(() => side().game.phase === 'ask', 'the first question', 20000);
      await sleep(400);
      const [x, y] = center(await boxOf(phone, '.pc__btn--answer[data-answer="B"]'));
      await touch.tap(x, y);
      await until(() => side().game.entries.get(side().player.id)?.answer === 1, 'answer B on the server');
      await sleep(200);
      await shot(phone, 'pad-telefoon-quiz.png', 422);
      await shot(laptop, 'pad-laptop-quiz.png', 640);
      console.log('  answer B arrived');
    },
  },
  {
    id: 'mines', title: 'Mijnenveger', countdown: 300,
    async play({ app, name, phone, touch, laptop }) {
      const side = () => serverSide(app, name);
      const st = () => side().game.state;
      const canvas = await boxOf(laptop, '.board-layout__canvas canvas');
      await steerArrow(laptop, phone, touch, canvas.x + canvas.width * 0.5, canvas.y + canvas.height * 0.5);
      const pad = await boxOf(phone, '.pc__track');
      await touch.tap(...center(pad));
      await until(() => st().revealed.some((v) => v >= 0), 'a cell opened from the phone');
      console.log('  a tap opened cells');
      // Long press somewhere closed: a flag.
      for (let i = 0; i < 6; i++) {
        const flags = st().flags.filter((v) => v >= 0).length;
        await steerArrow(laptop, phone, touch, canvas.x + canvas.width * (0.1 + 0.15 * i), canvas.y + canvas.height * 0.1);
        await touch.down(9, ...center(pad));
        await sleep(650);
        await touch.up(9);
        await sleep(300);
        if (st().flags.filter((v) => v >= 0).length > flags) {
          console.log('  a long press placed a flag');
          await shot(phone, 'pad-telefoon-mijnen.png', 422);
          await leftHanded(phone);
          return;
        }
      }
      fail('long press did not place a flag');
    },
  },
];

// Settings: left-handed mirrors the controller and is remembered.
async function leftHanded(phone) {
  await phone.click('[aria-label="Instellingen en uitleg"]');
  await phone.click('.pad__settings >> text=Linkshandig');
  await phone.click('.pad__settings >> text=Groot');
  const pressed = await phone.locator('.pad__settings [aria-pressed="true"]').allTextContents();
  if (pressed.join() !== 'Linkshandig,Groot,Normaal') fail(`settings: ${pressed.join()}`);
  await shot(phone, 'pad-telefoon-instellingen.png', 422);
  await phone.click('.pad__settings >> text=Klaar');
  await phone.waitForSelector('.pc[data-hand="left"]');
  const pad = await boxOf(phone, '.pc__track');
  const main = await boxOf(phone, '.pc__btn--main');
  if (!(main.x < PHONE.width / 3 && pad.x > main.x)) fail('left-handed: the buttons are not on the left');
  const saved = await phone.evaluate(() => Object.keys(localStorage).filter((k) => k.endsWith('padSettings')).map((k) => localStorage.getItem(k)).join());
  if (!saved?.includes('left')) fail('left-handed is not remembered');
  await shot(phone, 'pad-telefoon-linkshandig.png', 422);
  console.log('  left-handed: mirrored and remembered');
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

  const phoneCtx = await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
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
  if (!serverSide(app, name)?.game) fail('no game on the server');
  await sleep(game.countdown);
  const touch = await touchHelpers(phone);
  await game.play({ app, name, phone, touch, laptop });

  // Unpair from the HUD: the phone page stops.
  await laptop.click('.pad-toggle');
  await laptop.click('#pad-overlay [data-key^=pad-unpair]');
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
  for (const game of GAMES) if (!ONLY || ONLY.includes(game.id)) await checkGame(browser, base, app, game, problems);
} catch (err) {
  ok = false;
  console.error(`FOUT: ${err.message}`);
} finally {
  await browser.close();
  await app.close();
}
for (const p of problems) console.error(p);
if (problems.length) ok = false;
console.log(ok ? 'OK: de telefoon bestuurt elke soort game, geen consolefouten.' : 'NIET OK');
process.exit(ok ? 0 : 1);
