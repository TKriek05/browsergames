// Scenarios of tools/split-browsercheck.js about coming back into a running
// game: what a page shows after it missed something.
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { open, pick, addGuest, start } from './scenarios.js';

const run = promisify(execFile);
const SAME = 0.06; // two pictures of one field: at most this far apart (0–1)

// How far two canvases (data URLs) are apart, 0–1.
async function difference(a, b) {
  const dir = await mkdtemp(join(tmpdir(), 'split-'));
  try {
    const files = [join(dir, 'a.png'), join(dir, 'b.png')];
    await Promise.all([a, b].map((u, i) => writeFile(files[i], Buffer.from(u.split(',')[1], 'base64'))));
    // compare exits with 1 when the pictures differ; the number is on stderr: "x (0..1)".
    const out = await run('compare', ['-metric', 'RMSE', ...files, 'null:']).catch((e) => e);
    return Number(/\(([\d.e-]+)\)/.exec(out.stderr)?.[1]);
  } finally {
    await rm(dir, { recursive: true });
  }
}

const picture = (page, n = 0) => page.evaluate((i) => new Promise((r) => {
  requestAnimationFrame(() => r([...document.querySelectorAll('#view-game canvas')][i]?.toDataURL('image/png') ?? ''));
}), n);

// window.__cut(true): every socket closes and no new one opens, until __cut(false).
function breakable() {
  const Real = window.WebSocket;
  const all = new Set();
  let off = false;
  window.WebSocket = class extends Real {
    constructor(...args) {
      if (off) throw new Error('offline');
      super(...args);
      all.add(this);
    }
  };
  // Net gives up after 90 seconds: __late() makes it that much later.
  const now = performance.now.bind(performance);
  let shift = 0;
  performance.now = () => now() + shift;
  window.__late = () => { shift += 100000; };
  window.__cut = (v) => {
    off = v;
    if (v) for (const ws of all) ws.close();
  };
  localStorage.setItem('arcade:name', '"Wegvaller"');
}

// No splitscreen: a player loses the connection, the game ends, a new one
// starts, the player comes back and sees the new game.
export async function missed(kit) {
  const { page, room, main, ctx } = await open(kit, 'Neon Tikkertje', 'Gastheer');
  const ctx2 = await kit.browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
  await ctx2.addInitScript(breakable);
  const other = await ctx2.newPage();
  kit.watchConsole(other, 'wegvaller', kit.problems);
  await other.goto(`${kit.base}/?room=${room.code}`);
  const player = await kit.until(() => room.players.find((p) => p.name === 'Wegvaller'), 'the second player');
  const play = async (game, settings) => {
    pick(room, main, game, settings);
    room.handle(player, { t: 'ready', ready: true });
    room.handle(main, { t: 'start' });
    if (!room.game) kit.fail(`${game} did not start`);
    await page.waitForSelector('#view-game canvas');
  };
  const shows = async (what) => {
    await kit.until(async () => {
      const [a, b] = await Promise.all([picture(page), picture(other)]);
      return a && b && (await difference(a, b)) < SAME;
    }, `${what}: the player that came back sees another picture than the host`, 8000);
  };

  await play('tag', { arena: 'open' });
  await other.waitForSelector('#view-game canvas');
  await shows('Tikkertje');
  // The same game with another arena, and then another game.
  for (const [game, settings, what] of [['tag', { arena: 'maze' }, 'Tikkertje (doolhof)'], ['snake', undefined, 'Slangenstrijd']]) {
    await other.evaluate(() => window.__cut(true));
    await kit.until(() => !player.connected, 'the connection is gone');
    room.handle(main, { t: 'toLobby' });
    await page.waitForSelector('.lobby');
    await play(game, settings);
    await other.evaluate(() => window.__cut(false));
    await kit.until(() => player.connected, 'the player is back');
    await shows(what);
    kit.log(`  ${what}: einde en nieuwe start gemist, na terugkomen het nieuwe spel`);
  }
  await ctx2.close();
  await ctx.close();
}

// Knalkanon sends its terrain once: it is there in every pane after a reload.
export async function terrain(kit) {
  const { page, room, ctx } = await open(kit, 'Knalkanon', 'Terrein');
  await addGuest(kit, page, room);
  await start(kit, page, room, 2, 'Knalkanon');
  const game = room.game;
  game.wind = 0; // no drifting clouds or a turn that ends between two pictures
  game.tick = () => {};
  const near = async (url, n) => {
    const now = await picture(page, n);
    return now && (await difference(url, now)) < SAME;
  };
  await kit.sleep(1000);
  const before = [await picture(page, 0), await picture(page, 1)];
  for (let round = 1; round <= 3; round++) {
    await page.reload();
    await kit.until(async () => (await page.locator('.split__pane canvas').count()) >= 2, 'both panes after a reload');
    for (const n of [0, 1]) await kit.until(() => near(before[n], n), `Knalkanon after reload ${round}: pane ${n + 1} looks different (no terrain?)`, 6000);
  }
  kit.log('  Knalkanon: na drie keer herladen staat het terrein er in beide vakken');
  await ctx.close();
}

// The main player only watches; its guest stops with ✕: the main player goes on watching.
export async function watching(kit) {
  const { page, room, main, ctx } = await open(kit, 'Knalkanon', 'Kijker');
  const guest = await addGuest(kit, page, room);
  room.handle(main, { t: 'role', role: 'spectator' });
  room.handle(main, { t: 'addBot' });
  room.handle(main, { t: 'addBot' });
  await start(kit, page, room, 1, 'Knalkanon');
  await kit.sleep(800);
  const before = await picture(page);
  await page.locator('.split__leave').click();
  await page.locator('dialog button', { hasText: 'Stop' }).click();
  await kit.until(() => guest.isBot, 'a bot took over the guest');
  await page.waitForSelector('#view-game .game__stage canvas');
  if (await page.locator('.split').count()) kit.fail('an empty split screen');
  if ((await page.locator('#view-game .hud').count()) !== 1) kit.fail('not one HUD bar');
  await kit.until(async () => (await difference(before, await picture(page))) < 0.15, 'the watcher sees the same landscape');
  if (!room.game) kit.fail('the game stopped');
  kit.log('  meekijkende hoofdspeler: laatste gast stopt, het spel blijft in beeld');
  await ctx.close();
}

// The connection is gone so long that every socket of the screen gave up:
// "Opnieuw proberen" brings the guest back too, or removes it when its seat is gone.
export async function again(kit) {
  const { page, room, main, ctx } = await open(kit, 'Neon Tikkertje', 'Opnieuw', { init: breakable });
  const guest = await addGuest(kit, page, room);
  const giveUp = async () => {
    await page.evaluate(() => window.__cut(true));
    await kit.until(() => !room.players.some((p) => p.connected), 'every connection is gone');
    await kit.sleep(100);
    await page.evaluate(() => window.__late());
    await page.waitForSelector('#conn-overlay button', { timeout: 15000 });
    await kit.sleep(3000); // the guest's own socket gives up as well
  };
  const retry = async () => {
    await page.evaluate(() => window.__cut(false));
    await page.locator('#conn-overlay button', { hasText: 'Opnieuw proberen' }).click();
    await page.waitForSelector('#conn-overlay', { state: 'hidden' });
  };
  await giveUp();
  await retry();
  await kit.until(() => main.connected && guest.connected, 'the main player and the guest are back');
  if ((await page.locator('.local__item').count()) !== 1) kit.fail('the guest is not in the list');
  kit.log('  opnieuw proberen: hoofdspeler en gast terug op hun plek');

  await giveUp();
  room.vacate(main, 'timeout'); // the grace period is over: the guest's seat goes along
  await retry();
  await kit.until(() => room.players.filter((p) => p.connected).length === 1, 'the main player is back');
  await kit.until(async () => (await page.locator('.local__item').count()) === 0, 'the guest without a seat leaves the list');
  await addGuest(kit, page, room);
  kit.log('  plek verlopen: gast netjes uit de lijst, en er kan een nieuwe bij');
  await ctx.close();
}
