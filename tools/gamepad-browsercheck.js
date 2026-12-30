#!/usr/bin/env node
// Browser check for real controllers: a laptop page with a fake controller
// (navigator.getGamepads is replaced), no mouse and no keyboard. Every game
// starts from the hub: focus the card, open the room, start, play, and use
// the menu. The server says whether it worked:
//   Turbo Kart GP   hold RT, the kart drives; vibration on request
//   Spetterveld     right stick turns you, RT fires (ammo drops), A jumps
//   Vier op een rij d-pad to a column, A drops a disc; LB to the side panel
//   Quizkoorts      X = answer C
//   Kermisknokkers  pick a fighter, LT blocks; button names of a PlayStation pad
//   Lobby           <select> with A/up/down/A, game grid, dialog with B, hot-plug
// Also: no console errors or warnings. Starts its own server in this process.
//
//   node tools/gamepad-browsercheck.js                       # everything, side by side
//   node tools/gamepad-browsercheck.js --only duel,lobby
//   node tools/gamepad-browsercheck.js --all                 # audit: every game of the catalog, does the server get
//                                                            # movement, buttons and moves from the controller?
//   node tools/gamepad-browsercheck.js --shots docs/img      # small screenshots too
//
// Needs Playwright (global install is fine, it is no dependency of this repo).
import { execSync, execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import { startServer } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { createLogger } from '../server/log.js';
import { BTN } from '../shared/messages.js';
import { PAD_BUTTONS, gamepadSpec } from '../shared/gamepads.js';
import { CATALOG } from '../shared/catalog.js';

const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
const ONLY = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;
const XBOX = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)';
const DUALSENSE = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    const root = execSync('npm root -g').toString().trim();
    return import(pathToFileURL(join(root, 'playwright', 'index.mjs')).href);
  }
}

const run = promisify(execFile); // not the sync one: the game server runs in this process
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (msg) => {
  throw new Error(msg);
};
const until = async (check, what, ms = 10000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await check();
    if (v) return v;
    await sleep(40);
  }
  return fail(`timeout: ${what}`);
};
const NOISE = [/GL Driver Message/, /GPU stall due to ReadPixels/]; // headless software WebGL

function fakePads() {
  const make = (index, id) => ({
    index, id, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    vibrationActuator: { playEffect: (type, o) => { window.__rumbles.push([type, o.duration]); return Promise.resolve('complete'); } },
  });
  window.__rumbles = [];
  window.__pads = [];
  window.__plug = (id) => {
    const p = make(window.__pads.length, id);
    window.__pads.push(p);
    window.dispatchEvent(new Event('gamepadconnected'));
  };
  window.__unplug = () => {
    window.__pads.length = 0;
    window.dispatchEvent(new Event('gamepaddisconnected'));
  };
  Object.defineProperty(Navigator.prototype, 'getGamepads', { configurable: true, value: () => [...window.__pads, null] });
}

// The controller in the player's hands.
function hands(page) {
  const set = (name, on) => page.evaluate(([i, v]) => {
    const b = window.__pads[0].buttons[i];
    b.pressed = v;
    b.value = v ? 1 : 0;
  }, [PAD_BUTTONS[name], on]);
  const frames = () => page.evaluate(() => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); }));
  const pad = {
    down: (name) => set(name, true),
    up: (name) => set(name, false),
    // Held for at least two frames: the browser only shows what is held at a
    // frame, and this machine may draw 3D slowly.
    async tap(name, ms = 70) {
      await set(name, true);
      await Promise.all([sleep(ms), frames()]);
      await set(name, false);
      await Promise.all([sleep(ms), frames()]);
    },
    stick: (i, x, y) => page.evaluate(([k, a, b]) => {
      window.__pads[0].axes[k] = a;
      window.__pads[0].axes[k + 1] = b;
    }, [i * 2, x, y]),
    focused: () => page.evaluate(() => {
      const el = document.activeElement;
      return el?.dataset.key || el?.getAttribute('aria-label') || el?.value || el?.textContent?.trim() || '';
    }),
    // Walks with the d-pad to a button (by where it is on the screen).
    async walkTo(selector, what = selector) {
      for (let i = 0; i < 90; i++) {
        const dir = await page.evaluate((sel) => {
          const to = document.querySelector(sel);
          if (!to) return null;
          const at = document.activeElement;
          if (at === to) return 'ok';
          const a = at.getBoundingClientRect();
          const b = to.getBoundingClientRect();
          if (b.top >= a.bottom - 4) return 'Down';
          if (b.bottom <= a.top + 4) return 'Up';
          return b.left > a.left ? 'Right' : 'Left';
        }, selector);
        if (dir === 'ok') return;
        if (!dir) fail(`${what}: not on the page`);
        await pad.tap(dir, 35);
      }
      fail(`could not walk to ${what} (at ${await pad.focused()})`);
    },
  };
  return pad;
}

async function shot(page, file, width = 640) {
  if (!SHOTS) return;
  const path = join(SHOTS, file);
  await page.screenshot({ path });
  await run('convert', [path, '-resize', `${width}x`, path]);
  try {
    await run('pngquant', ['--force', '--skip-if-larger', '--output', path, '64', path]);
  } catch {
    /* pngquant missing or no gain: keep the resized PNG */
  }
}

const GAMES = [
  {
    id: 'kartrace', title: 'Turbo Kart GP',
    async play({ side, pad, page, log }) {
      const kart = () => side().game._kart(side().player.id).s;
      const s0 = { x: kart().x, y: kart().y };
      await pad.down('RT');
      await until(() => Math.hypot(kart().x - s0.x, kart().y - s0.y) > 3, 'the kart drives on RT');
      await shot(page, 'gamepad-kart.png');
      await pad.up('RT');
      log('RT drives the kart');
      // Menu: the game goes on, but gets nothing from the controller.
      await pad.tap('Start');
      await page.waitForSelector('.gp-menu:not([hidden])');
      if ((await pad.focused()) !== 'gpm-resume') fail(`menu focus: ${await pad.focused()}`);
      await shot(page, 'gamepad-menu.png');
      await pad.walkTo('[data-key="gpm-leave"]');
      await pad.tap('B');
      await page.waitForSelector('.gp-menu', { state: 'hidden' });
      await pad.tap('Select');
      await page.waitForSelector('#controls-overlay:not([hidden])');
      if ((await page.locator('#controls-overlay .ctl__title').first().textContent()) !== 'Controller') fail('the controller group is not first');
      await pad.tap('Select');
      await page.waitForSelector('#controls-overlay', { state: 'hidden' });
      log('Start = menu, Select = controls list');
      // Back to the lobby through the menu and the dialog.
      await pad.tap('Start');
      await pad.walkTo('[data-key="gpm-lobby"]');
      await pad.tap('A');
      await page.waitForSelector('dialog[open]');
      await pad.walkTo('dialog .btn--primary');
      await pad.tap('A');
      await page.waitForSelector('.lobby');
      log('back to the lobby with the controller');
    },
  },
  {
    id: 'paintball', title: 'Spetterveld',
    async play({ side, pad, page, log }) {
      const ent = () => side().game.ent(side().player.id);
      const yaw0 = ent().yaw;
      const turnedBy = () => Math.abs(((ent().yaw - yaw0 + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      await pad.stick(1, 1, 0);
      await until(() => turnedBy() > 0.4, 'the right stick turns you');
      await pad.stick(1, 0, 0);
      const turned = turnedBy();
      await until(() => side().game.playing, 'the countdown is over', 15000);
      let shotFired = false;
      for (let i = 0; i < 4 && !shotFired; i++) {
        await until(() => ent().alive && ent().reload <= 0, 'alive and loaded');
        const ammo = ent().ammo;
        await pad.tap('RT', 150);
        await sleep(150);
        shotFired = ent().ammo < ammo;
        if (i === 0) await shot(page, 'gamepad-spetterveld.png');
      }
      if (!shotFired) fail('RT did not fire');
      let jumped = false;
      for (let i = 0; i < 4 && !jumped; i++) {
        await until(() => ent().alive, 'alive');
        await pad.down('A');
        for (let t = 0; t < 12 && !jumped; t++) {
          await sleep(30);
          jumped = !ent().s.ground;
        }
        await pad.up('A');
        await sleep(100);
      }
      if (!jumped) fail('A did not jump');
      log(`looked around ${turned.toFixed(1)} rad, fired with RT, jumped with A`);
    },
  },
  {
    id: 'connect4', title: 'Vier op een rij',
    async play({ side, pad, page, log }) {
      const mine = () => side().game.state.board.filter((c) => c === side().game.seatOf(side().player)).length;
      const myTurn = () => side().game.state.turn === side().game.seatOf(side().player);
      await until(myTurn, 'my turn');
      await sleep(300);
      await pad.tap('Right');
      await pad.tap('Left');
      await shot(page, 'gamepad-bordspel.png');
      await pad.tap('A');
      await until(() => mine() === 1, 'a disc with A');
      // The right stick moves the arrow, RT clicks with it.
      await until(myTurn, 'my turn again', 15000);
      await sleep(900);
      await pad.stick(1, 0.6, 0.2);
      await sleep(250);
      await pad.stick(1, 0, 0);
      await page.waitForSelector('.vpointer:not([hidden])');
      await pad.tap('RT');
      await until(() => mine() === 2, 'a disc with the arrow');
      await pad.tap('LB');
      await until(() => page.evaluate(() => !!document.activeElement.closest('.board-layout__side')), 'LB goes to the side panel');
      await pad.tap('B');
      await until(() => page.evaluate(() => document.activeElement.tagName === 'CANVAS'), 'B goes back to the board');
      log('a disc with the cursor, one with the arrow, side panel and back');
    },
  },
  {
    id: 'quiz', title: 'Quizkoorts',
    async play({ side, pad, page, log }) {
      await until(() => side().game.phase === 'ask', 'the first question', 20000);
      await sleep(300);
      await pad.tap('X');
      await until(() => side().game.entries.get(side().player.id)?.answer === 2, 'X = answer C');
      await shot(page, 'gamepad-quiz.png');
      log('X answered C');
    },
  },
  {
    id: 'duel', title: 'Kermisknokkers', pad: DUALSENSE,
    async play({ side, pad, page, log }) {
      const ent = () => side().game.ent(side().player.id);
      await sleep(800);
      if (ent().picked) fail('the press that started the game also confirmed a fighter');
      const before = ent().fighter;
      await pad.tap('Right', 120);
      await until(() => ent().fighter !== before, 'the d-pad picks another fighter');
      await shot(page, 'gamepad-kiezer.png');
      await pad.tap('A', 120);
      await until(() => ent().picked, 'A confirms the fighter');
      await until(() => side().game.phase === 1, 'the fight starts', 15000);
      await pad.down('LT');
      await until(() => (ent().s.prev & BTN.Y) !== 0, 'LT blocks');
      // Unplugged while holding: everything lets go.
      await page.evaluate(() => window.__unplug());
      await until(() => (ent().s.prev & BTN.Y) === 0, 'unplugged: the block ends');
      await page.evaluate((id) => window.__plug(id), DUALSENSE);
      await page.waitForSelector('#controls-overlay', { state: 'hidden' }); // the first-time flash is over
      await pad.tap('Select');
      await page.waitForSelector('#controls-overlay:not([hidden])');
      const names = await page.locator('#controls-overlay [data-device="pad"] .ctl__key').allTextContents();
      if (!names.some((n) => n.includes('✕')) || names.includes('A')) fail(`PlayStation names: ${names.join(' ')}`);
      await shot(page, 'gamepad-besturing-playstation.png');
      log('picked and blocked, unplugging lets go, ✕ ○ □ △ in the list');
      await until(async () => (await page.evaluate(() => window.__rumbles.length)) > 0, 'vibration when hit', 25000);
      log('vibrates when hit');
    },
  },
  {
    id: 'tictactoe', name: 'lobby', title: 'Boter-kaas-en-eieren', lobbyOnly: true,
    async play({ side, pad, page, log }) {
      const room = () => side().room;
      const bots = () => room().players.filter((p) => p.isBot);
      const lvl = () => page.evaluate(() => document.querySelector('[data-key^="lvl-"]')?.dataset.key);
      await pad.walkTo(`[data-key="${await lvl()}"]`, 'the bot level');
      const level = bots()[0].botLevel;
      await pad.tap('A');
      await pad.tap('Down');
      await pad.tap('B');
      await sleep(150);
      if (bots()[0].botLevel !== level) fail('B did not cancel the select');
      await pad.tap('A');
      await pad.tap('Down');
      await pad.tap('A');
      await until(() => bots()[0].botLevel !== level, 'a select changed with the controller');
      await shot(page, 'gamepad-lobby.png');
      log('changed a <select>, B cancels');
      // Pick another game in the grid, B closes it.
      await pad.walkTo('[data-key="panel-pick"]');
      await pad.tap('A');
      await page.waitForSelector('#game-grid');
      await pad.walkTo('[data-key="pick-reversi"]');
      await shot(page, 'gamepad-gamekiezer.png');
      await pad.tap('A');
      await until(() => room().gameId === 'reversi', 'another game picked');
      await pad.tap('B');
      await page.waitForSelector('#game-grid', { state: 'detached' });
      log('picked a game in the grid, B closes it');
      // A dialog with a text field: a stick does not steal the focus while typing.
      await pad.walkTo('[data-key="rename"]');
      await pad.tap('A');
      await page.waitForSelector('dialog[open] input');
      await page.focus('dialog input');
      await pad.stick(0, 0, 1);
      await sleep(200);
      await pad.stick(0, 0, 0);
      if (!(await page.evaluate(() => document.activeElement.tagName === 'INPUT'))) fail('the stick stole the focus of a text field');
      await pad.tap('Down');
      if (await page.evaluate(() => document.activeElement.tagName === 'INPUT')) fail('the d-pad does not leave the text field');
      await pad.tap('B');
      await page.waitForSelector('dialog', { state: 'detached' });
      // Board game to the end and a rematch, all with the controller.
      await pad.walkTo('[data-key="panel-pick"]');
      await pad.tap('A');
      await pad.walkTo('[data-key="pick-tictactoe"]');
      await pad.tap('A');
      await until(() => room().gameId === 'tictactoe', 'tictactoe again');
      await pad.tap('Start');
      await pad.tap('Start');
      await until(() => side().game, 'Start (twice) starts the game');
      const g = () => side().game;
      const dirs = ['Right', 'Down', 'Right', 'Down', 'Left', 'Right', 'Up'];
      for (let i = 0; i < 60 && !g().over; i++) {
        await pad.tap('A', 40);
        await pad.tap(dirs[i % dirs.length], 40);
        await sleep(120);
      }
      await until(() => g().over, 'the game ends');
      await until(async () => (await pad.focused()) === 'rematch', 'the focus goes to "Nog een potje"');
      await shot(page, 'gamepad-uitslag.png');
      await pad.tap('A');
      await until(() => !g().over, 'a rematch', 15000);
      log('played a board game to the end and asked a rematch');
    },
  },
];

// --all: play a little with everything and look at what the server receives.
function audit(meta) {
  const spec = gamepadSpec(meta.id);
  return {
    id: meta.id, title: meta.title, audit: true,
    async play({ side, pad, page, log }) {
      const { game, player } = side();
      const got = { move: false, bits: 0, actions: new Set() };
      for (const fn of ['onInput', 'onAction']) {
        const orig = game[fn];
        if (!orig) continue;
        game[fn] = function hook(p, d, ...rest) {
          if (p === player && d) {
            if (d.buttons === undefined) got.actions.add(d.type ?? Object.keys(d).join('+'));
            else {
              if (d.ax || d.ay) got.move = true;
              got.bits |= d.buttons;
            }
          }
          return orig.call(this, p, d, ...rest);
        };
      }
      let want = 0;
      for (const r of spec.rows) want |= r.bit ?? 0;
      const own = () => [...got.actions].filter((a) => !['p', 'aim', 'pick', 'pick+ok'].includes(a)).length > 0;
      const buttonsOf = spec.rows.filter((r) => r.bit || r.action).flatMap((r) => r.on.filter((n) => PAD_BUTTONS[n] !== undefined).slice(0, 1));
      const done = () => (spec.mode === 'input' && !own() ? got.move && (got.bits & want) === want : own());
      const dirs = [[1, 0], [0, -1], [-1, 0], [0, 1]];
      const end = Date.now() + (meta.id === 'hide' ? 32000 : 18000); // Verstoppertje starts with your eyes closed
      for (let i = 0; Date.now() < end && !done(); i++) {
        if (spec.mode === 'input' || spec.mode === 'direct') {
          await pad.stick(0, ...dirs[i % 4]);
          await sleep(120);
          await pad.stick(0, 0, 0);
          await pad.tap(buttonsOf[i % Math.max(1, buttonsOf.length)] ?? 'A', meta.id === 'archery' ? 900 : 60);
        } else if (meta.id.startsWith('checkers')) {
          if (!i && meta.id === 'checkers4') await pad.tap('Left', 40);
          // Down the column until a piece of your own can step up and right.
          for (const k of ['Down', 'A', 'Up', 'Right', 'A', 'Left', 'Down']) await pad.tap(k, 40);
        } else if (meta.id === 'reversi') {
          for (const k of ['Right', 'Up', 'A']) await pad.tap(k, 40);
        } else {
          await pad.tap(['Right', 'Down', 'Left', 'Up'][Math.floor(Math.random() * 4)], 40);
          await pad.tap(meta.id === 'pesten' && i % 3 === 2 ? 'X' : 'A', 40);
        }
      }
      const seen = [got.move ? 'stick' : '', got.bits ? `knoppen 0x${got.bits.toString(16)}/0x${want.toString(16)}` : '', got.actions.size ? `acties ${[...got.actions].join(', ')}` : ''].filter(Boolean).join(', ');
      if (!done()) fail(`the server only got: ${seen || 'nothing'}`);
      log(seen);
      await pad.tap('Start');
      await page.waitForSelector('.gp-menu:not([hidden])');
    },
  };
}

async function check(browser, base, app, game, problems) {
  const lines = [];
  const log = (s) => lines.push(`  ${s}`);
  const label = game.name ?? game.id;
  const name = `P ${label}`.slice(0, 12); // unique: this is how we find the room
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  page.on('console', (m) => {
    if ((m.type() === 'error' || m.type() === 'warning') && !NOISE.some((re) => re.test(m.text()))) problems.push(`${label} console ${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`${label} error: ${e.message}`));
  const pad = hands(page);
  try {
    await page.addInitScript(fakePads);
    await page.addInitScript((n) => localStorage.setItem('arcade:name', JSON.stringify(n)), name);
    await page.goto(`${base}/`);
    await page.evaluate((id) => window.__plug(id), game.pad ?? XBOX);
    await page.waitForSelector('.toast--ok');
    const card = `[aria-label="${game.title} solo tegen bots"]`;
    await pad.walkTo(card, 'the game card');
    await pad.tap('A');
    await page.waitForSelector('.lobby');
    await until(async () => (await pad.focused()) === 'start', 'the focus is on "Start spel" in the lobby');
    const side = () => {
      for (const room of app.rooms.rooms.values()) {
        const player = room.players.find((x) => x.name === name && !x.isBot);
        if (player) return { room, player, game: room.game };
      }
      return {};
    };
    if (!game.lobbyOnly) {
      await pad.tap('A');
      await page.waitForSelector('.view--game canvas');
      await until(() => side().game, 'the game runs');
      if (game.id === 'kartrace') await sleep(4300); // countdown
    }
    await game.play({ side, pad, page, log });
  } catch (err) {
    problems.push(`${label}: ${err.message}`);
    if (process.env.DEBUG_SHOT) await page.screenshot({ path: join(process.env.DEBUG_SHOT, `fout-${label}.png`) });
  }
  console.log([`- ${label}`, ...lines].join('\n'));
  await ctx.close();
}

const { chromium } = await loadPlaywright();
const t0 = Date.now();
const app = await startServer(loadConfig({ port: 0, host: '127.0.0.1', log: createLogger('warn'), ...(args.includes('--all') ? { maxRoomsPerIp: 60, roomsPerMinute: 600, connectsPerMinute: 600 } : {}) }));
const browser = await chromium.launch();
const problems = [];
const list = args.includes('--all') ? Object.values(CATALOG).filter((g) => g.available).map(audit) : GAMES;
const todo = list.filter((g) => !ONLY || ONLY.includes(g.name ?? g.id));
// Two at a time: software WebGL in more pages at once would starve each other.
const workers = Array.from({ length: args.includes('--all') ? 3 : 2 }, async () => {
  while (todo.length) await check(browser, `http://localhost:${app.port}`, app, todo.shift(), problems);
});
await Promise.all(workers);
await browser.close();
await app.close();
for (const p of problems) console.error(p);
console.log(`${Math.round((Date.now() - t0) / 1000)} s`);
console.log(problems.length ? 'NIET OK' : 'OK: menu, lobby en spellen werken met een controller, geen consolefouten.');
process.exit(problems.length ? 1 : 0);
