// Longer scenarios of tools/split-browsercheck.js: what goes wrong only after
// the first game (several games in a row, a reload during a game) and who
// drives what (two controllers, the keyboard). The laptop page only; the
// phones are checked per game in split-browsercheck.js itself.
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { PAD_BUTTONS } from '../../shared/gamepads.js';

const run = promisify(execFile); // the game server runs in this process: never block it
const BLANK = 0.012; // standard deviation (0–1) of a pane where nothing was drawn
const SAME = 0.06; // 2D canvases of one shared field: at most this far apart (0–1; names and marks differ)

export async function open(kit, title, name, { init, url = kit.base, context = {}, onPage } = {}) {
  const ctx = await kit.browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce', ...context });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  kit.watchConsole(page, name, kit.problems);
  onPage?.(page);
  await page.goto(`${url}/`);
  await page.fill('#nickname', name);
  await page.locator('.card', { has: page.locator('.card__title', { hasText: title }) }).locator('text=Maak kamer').click();
  await page.waitForSelector('.lobby');
  const room = [...kit.app.rooms.rooms.values()].find((r) => r.players.some((p) => p.name === name));
  const main = room.players[0];
  return { ctx, page, room, main };
}

// A second player on this screen; its pairing QR is closed again.
export async function addGuest(kit, page, room) {
  const before = room.players.length;
  await page.click('[data-key=local-add]');
  const guest = await kit.until(() => room.players.length > before && room.players.at(-1), 'a guest');
  await page.locator(`[data-key=local-pad-${guest.id}][aria-pressed=true]`).click();
  return guest;
}

export const pick = (room, main, game, settings) => {
  room.handle(main, { t: 'game', game });
  if (settings) room.handle(main, { t: 'settings', settings });
};

// Start with the button in the lobby: it must come on by itself (guests ready).
export async function start(kit, page, room, panes, what) {
  await page.waitForSelector('[data-key=start]:not([disabled])', { timeout: 5000 }).catch(() => kit.fail(`${what}: Start stays off (${room.players.map((p) => `${p.name} ${p.ready}`)})`));
  await page.click('[data-key=start]');
  await kit.until(async () => (await page.locator('.split__pane canvas').count()) >= panes, `${what}: a canvas in ${panes} panes`);
}

export async function stopGame(page) {
  await page.locator('.hud button', { hasText: 'Stop' }).click();
  await page.locator('dialog button', { hasText: 'Stop' }).click();
  await page.waitForSelector('.lobby');
}

// Every pane draws something, and (one shared field) the same as the first.
export async function checkPanes(kit, page, what, { same = false } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'split-'));
  try {
    let spread = [];
    const check = async () => {
      // The controls list and messages lie over the panes.
      await page.evaluate(() => document.querySelectorAll('.ctl-overlay, .toasts').forEach((el) => { el.style.visibility = 'hidden'; }));
      spread = [];
      const panes = page.locator('.split__body');
      for (let i = 0; i < (await panes.count()); i++) {
        const path = join(dir, `${i}.png`);
        await panes.nth(i).screenshot({ path });
        const { stdout } = await run('convert', [path, '-colorspace', 'Gray', '-format', '%[fx:standard_deviation]', 'info:']);
        spread.push(Number(stdout));
      }
      return spread.every((v) => v > BLANK);
    };
    await kit.until(check, `${what}: a pane stays empty`, 15000).catch((err) => kit.fail(`${err.message} (${spread})`));
    if (!same) return;
    // The canvases themselves, all in one frame.
    const urls = await page.evaluate(() => new Promise((r) => {
      requestAnimationFrame(() => r([...document.querySelectorAll('.split__pane canvas')].map((c) => c.toDataURL('image/png'))));
    }));
    const files = urls.map((_, i) => join(dir, `canvas${i}.png`));
    await Promise.all(urls.map((u, i) => writeFile(files[i], Buffer.from(u.split(',')[1], 'base64'))));
    for (const f of files.slice(1)) {
      // compare exits with 1 when the pictures differ; the number is on stderr: "x (0..1)".
      const out = await run('compare', ['-metric', 'RMSE', files[0], f, 'null:']).catch((e) => e);
      const diff = Number(/\(([\d.e-]+)\)/.exec(out.stderr)?.[1]);
      if (!(diff < SAME)) kit.fail(`${what}: the panes show another field (${diff})`);
      kit.log(`  ${what}: verschil tussen de vakken ${diff.toFixed(3)}`);
    }
  } finally {
    await rm(dir, { recursive: true });
  }
}

// The guests' sockets run behind the main player's, as they may on a real
// network: every message arrives a bit later (in order). Without this the
// guest is nearly always first on one machine and the races never show.
function slowGuests() {
  const LAG_MS = 80;
  const Real = window.WebSocket;
  let count = 0;
  window.WebSocket = class extends Real {
    constructor(...args) {
      super(...args);
      this.late = count++ > 0;
    }
    set onmessage(fn) {
      super.onmessage = this.late ? (e) => setTimeout(fn, LAG_MS, e) : fn;
    }
  };
}

// Several games in a row, with a reload in the middle of one.
export async function rounds(kit) {
  const { page, room, main, ctx } = await open(kit, 'Blokval', 'Reeks', { init: slowGuests });
  const guest = await addGuest(kit, page, room);
  const play = async (what, options) => {
    await start(kit, page, room, 2, what);
    await checkPanes(kit, page, what, options);
  };

  await play('Blokval');
  await stopGame(page);
  pick(room, main, 'kartrace');
  await play('Kart na Blokval'); // a JSON game, then a binary one
  kit.log('  Blokval en daarna Kart: Start gaat vanzelf aan en beide vakken tekenen');

  // Reload during the game: both players are back in their own pane.
  const game = room.game;
  await page.reload();
  await kit.until(async () => (await page.locator('.split__pane canvas').count()) >= 2, 'both panes after a reload during a game');
  await checkPanes(kit, page, 'Kart na herladen');
  if (room.game !== game) kit.fail('another game after the reload');
  if (room.players.length !== 2 || [main, guest].some((p) => p.isBot || !p.connected || !room.players.includes(p))) kit.fail('someone lost their seat');
  kit.log('  herladen tijdens een spel: beide vakken terug, zelfde spelers');

  await stopGame(page);
  pick(room, main, 'brawl');
  await play('Rammelrand');
  await stopGame(page);
  // The same game twice with another arena: the guest gets the new one too.
  pick(room, main, 'tag', { arena: 'open' });
  await play('Tikkertje (open)', { same: true });
  await stopGame(page);
  pick(room, main, 'tag', { arena: 'maze' });
  await play('Tikkertje (doolhof)', { same: true });
  kit.log('  Rammelrand en twee keer Tikkertje met een andere arena: goed');
  await ctx.close();
}

function twoPads() {
  const make = (index) => ({
    index, id: `Xbox 360 Controller ${index} (XInput STANDARD GAMEPAD)`, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
  });
  window.__pads = [make(0), make(1)];
  Object.defineProperty(Navigator.prototype, 'getGamepads', { configurable: true, value: () => window.__pads });
}

// Two controllers and the keyboard: everyone drives only their own pane.
export async function controllers(kit) {
  const { page, room, main, ctx } = await open(kit, 'Vier op een rij', 'Pads', { init: twoPads, url: `http://localhost:${kit.app.port}` }); // the Gamepad API needs a secure context
  const guest = await addGuest(kit, page, room);
  const set = (i, name, on) => page.evaluate(([p, b, v]) => {
    window.__pads[p].buttons[b] = { pressed: v, touched: v, value: v ? 1 : 0 };
  }, [i, PAD_BUTTONS[name], on]);
  const frames = () => page.evaluate(() => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); }));
  const tap = async (i, name) => {
    await set(i, name, true);
    await Promise.all([kit.sleep(120), frames()]);
    await set(i, name, false);
    await Promise.all([kit.sleep(120), frames()]);
  };

  // "Press a button" with A, while the button that asks for it has the focus.
  const button = page.locator(`[data-key=local-gp-${guest.id}]`);
  await button.click();
  await button.focus();
  await tap(1, 'A');
  await kit.sleep(200);
  const given = async () => (await page.locator('.local__item').innerText()).includes('Controller 2');
  if (!(await given())) kit.fail('the controller was not given with A');
  await page.reload();
  await page.waitForSelector('.local__item');
  await kit.until(given, 'the controller of the guest after a reload');
  kit.log('  controller toegewezen met A, en na herladen nog steeds');

  // A board game: each controller makes the moves of its own player.
  await start(kit, page, room, 2, 'Vier op een rij');
  await kit.sleep(500);
  const ids = await page.evaluate(() => ({
    twice: [...document.querySelectorAll('[id]')].map((el) => el.id).filter((id, i, all) => all.indexOf(id) !== i),
    own: [...document.querySelectorAll('.split__pane')].every((el) => el.contains(document.getElementById(el.querySelector('canvas').getAttribute('aria-describedby')))),
  }));
  if (ids.twice.length) kit.fail(`the same id twice: ${ids.twice}`);
  if (!ids.own) kit.fail('a board is described by the status of another pane');
  const discs = (p) => room.game.state.board.filter((c) => c === room.game.seatOf(p)).length;
  const drop = async (i) => {
    await tap(i, 'Right');
    await tap(i, 'A');
    await kit.sleep(300);
  };
  const order = room.game.state.turn === room.game.seatOf(main) ? [[0, main], [1, guest]] : [[1, guest], [0, main]];
  for (const [i, p] of order) {
    const other = p === main ? guest : main;
    const before = [discs(p), discs(other)];
    await drop(1 - i); // the other one, not on turn
    if (discs(p) !== before[0] || discs(other) !== before[1]) kit.fail(`controller ${2 - i} made a move for ${p.name}`);
    await drop(i);
    if (discs(p) !== before[0] + 1 || discs(other) !== before[1]) kit.fail(`controller ${i + 1} did not make the move of ${p.name}`);
    await kit.sleep(500);
  }
  const inSide = (n) => page.evaluate((k) => !!document.querySelectorAll('.split__pane')[k].querySelector('.board-layout__side')?.contains(document.activeElement), n);
  await tap(1, 'LB');
  await kit.until(() => inSide(1), 'LB of the guest goes to its own side panel');
  await tap(1, 'B');
  await kit.until(async () => !(await inSide(1)), 'and B back to the board');
  kit.log('  Vier op een rij: elke controller zet alleen voor zijn eigen speler');

  // A board state comes once, not 20 times a second: also there after a reload.
  await page.reload();
  await kit.until(async () => (await page.locator('.split__pane canvas').count()) >= 2, 'both boards after a reload');
  await checkPanes(kit, page, 'Vier op een rij na herladen', { same: true });
  await stopGame(page);

  // The keyboard is player 1's, also in games with key handlers of their own.
  for (const [id, keys] of [['archery', ['Space']], ['artillery', ['a', 'Space', 'd']], ['duckshoot', ['r']]]) {
    pick(room, main, id);
    await start(kit, page, room, 2, id);
    const by = new Set();
    const game = room.game;
    for (const hook of ['onInput', 'onAction']) {
      const old = game[hook]?.bind(game);
      if (old) game[hook] = (p, data) => {
        if (hook === 'onAction' || !room.module.realtime) by.add(p.id);
        return old(p, data);
      };
    }
    // Until the main player did something (a countdown, or first the guest's turn).
    await page.evaluate(() => document.activeElement?.blur());
    if (id === 'duckshoot') {
      // R only reloads a magazine that is not full: a shot with the mouse in each pane first.
      for (const [n, p] of [main, guest].entries()) {
        await kit.until(async () => {
          await page.locator('.split__pane canvas').nth(n).click();
          return by.has(p.id);
        }, `a shot of player ${n + 1}`, 15000);
      }
      by.clear();
    }
    const end = Date.now() + 9000;
    while (Date.now() < end && !by.has(main.id) && !by.has(guest.id)) {
      for (const k of keys) await page.keyboard.press(k, { delay: 350 });
    }
    if (by.has(guest.id)) kit.fail(`${id}: the keyboard plays for the guest`);
    kit.log(`  ${id}: toetsenbord ${by.has(main.id) ? 'alleen voor speler 1' : 'doet niets voor de gast (speler 1 was niet aan de beurt)'}`);
    await stopGame(page);
  }

  // Secret information: put the guest on 'Kijk mee' and the game can start.
  pick(room, main, 'battleship');
  room.handle(main, { t: 'addBot' });
  await page.waitForSelector('[data-key=start][disabled]');
  await page.click(`[data-key=local-role-${guest.id}]`);
  await kit.until(() => guest.role === 'spectator', 'the guest watches');
  if (room.seated.length < 2) room.handle(main, { t: 'addBot' });
  await page.click('[data-key=start]:not([disabled])');
  await page.waitForSelector('#view-game canvas');
  if (await page.locator('.split').count()) kit.fail('a split screen for one player');
  kit.log('  Zeeslag: start met de gast op ‘Kijk mee’');
  await ctx.close();
}
