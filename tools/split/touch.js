// Scenarios of tools/split-browsercheck.js for screens with touch.
import { open, pick, addGuest, start, stopGame } from './scenarios.js';

// A laptop with a touch screen, used with the mouse: a click in a pane is of
// that player alone, a click on a bar or panel of nobody.
export async function touchLaptop(kit) {
  const { page, room, main, ctx } = await open(kit, 'Rammelrand', 'Klik', { context: { hasTouch: true } });
  if (!(await page.evaluate(() => 'ontouchstart' in window))) kit.fail('this page is not a touch device');
  const guest = await addGuest(kit, page, room);
  pick(room, main, 'brawl', { stage: 'zolder' });
  await start(kit, page, room, 2, 'Rammelrand');
  const { game } = room;
  await kit.until(() => game.phase === 1, 'the fight', 20000);
  const active = new Set();
  const onInput = game.onInput.bind(game);
  game.onInput = (p, input) => {
    if (input.buttons) active.add(p.id);
    return onInput(p, input);
  };
  const clickAt = async (locator, position) => {
    active.clear();
    await locator.click({ position, delay: 60 });
    await kit.sleep(500);
    return [...active].join();
  };
  const panes = page.locator('.split__pane');
  for (const [i, p] of [main, guest].entries()) {
    const got = await clickAt(panes.nth(i).locator('.split__body'), { x: 200, y: 150 });
    if (got !== p.id) kit.fail(`a click in pane ${i + 1}: input of ${got || 'nobody'}, expected ${p.id}`);
  }
  const bar = await clickAt(page.locator('.hud__title'));
  const head = await clickAt(panes.nth(1).locator('.split__name'));
  if (bar || head) kit.fail(`a click on a bar attacks (${bar} ${head})`);
  await panes.nth(1).locator('.pad-toggle').click();
  const panel = await clickAt(panes.nth(1).locator('.pad-overlay h3'));
  if (panel) kit.fail(`a click on the phone panel attacks (${panel})`);
  kit.log('  laptop met touchscreen: een muisklik is alleen van het vak zelf, niet van een balk of paneel');
  await stopGame(page);
  await ctx.close();
}

// A tablet: player 1 hears that they need a phone too, until it is there. And
// with two pairing blocks open the focus stays on the one it was on.
export async function tablet(kit) {
  const tokens = []; // of the sockets in order: player 1's comes first
  const onPage = (p) => p.on('websocket', (ws) => {
    const mine = [];
    tokens.push(mine);
    ws.on('framereceived', (f) => typeof f.payload === 'string' && f.payload.includes('"t":"padToken"') && mine.push(JSON.parse(f.payload).token));
  });
  const { page, room, main, ctx } = await open(kit, 'Turbo Kart GP', 'Tablet', { context: { hasTouch: true, isMobile: true }, onPage });
  const notice = page.locator('.local__notice');
  if (await notice.count()) kit.fail('the notice without guests');
  const guest = await addGuest(kit, page, room);
  await notice.waitFor();
  pick(room, main, 'connect4');
  await kit.until(async () => !(await notice.count()), 'no notice with a board game');
  pick(room, main, 'kartrace');
  await notice.waitFor();
  await page.click('[data-key=local-main-pad]');
  await page.click(`[data-key=local-pad-${guest.id}]`);
  const hide = page.locator('.padlink [data-key^=pad-hide]');
  await kit.until(async () => (await hide.count()) === 2, 'two pairing blocks');
  for (const i of [1, 0]) {
    await hide.nth(i).focus();
    const key = await hide.nth(i).getAttribute('data-key');
    room.handle(main, { t: 'addBot' }); // the lobby is drawn again
    await kit.sleep(400);
    const now = await page.evaluate(() => document.activeElement?.dataset.key);
    if (now !== key) kit.fail(`the focus went from ${key} to ${now}`);
  }
  // Player 1 pairs a phone: the notice goes.
  const token = await kit.until(() => tokens[0]?.at(-1), 'the pairing token of player 1');
  const phoneCtx = await kit.browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  const phone = await phoneCtx.newPage();
  kit.watchConsole(phone, 'telefoon van Tablet', kit.problems);
  await phone.goto(`${kit.base}/pad#${token}`);
  await kit.until(async () => main.pad && !(await notice.count()), 'no notice with a phone');
  kit.log('  tablet: melding dat speler 1 een telefoon nodig heeft, tot die gekoppeld is; focus blijft op het eigen koppelblok');
  await phoneCtx.close();
  await ctx.close();
}
