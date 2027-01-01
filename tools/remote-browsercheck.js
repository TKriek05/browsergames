#!/usr/bin/env node
// Browser check for the phone as remote control (docs/plan-telefoon-beter.md,
// phase M1): a tv page (1920 × 1080, no touch, only the keyboard of a tv
// remote for the first step), a phone page (portrait, touch) and a guest
// laptop. Checks:
//   - the hub shows "Speel op dit scherm" with the focus; Enter makes a room
//     "Tv" in tv mode with the pairing block open
//   - the paired phone shows the remote (cross, OK, Terug, Menu)
//   - the cross moves the focus on the tv, the chip of the player sits next
//     to it, and kick, leave and pairing are never reached
//   - OK presses the focused button (a bot joins), Terug closes a dialog, a
//     kick dialog opened at the screen cannot be confirmed from the phone,
//     Menu jumps to the start button and OK starts the game
//   - the phone switches to its game buttons, back in the lobby to the remote;
//     tapping on right after the game starts nothing; a phone that stops
//     brings the pairing code back on the tv; after a closed room the tv
//     makes a new tv room with its pairing code
//   - no console errors or warnings on any page
// Starts its own server in this process.
//
//   node tools/remote-browsercheck.js                  # check
//   node tools/remote-browsercheck.js --shots docs/img # also save screenshots
//   node tools/remote-browsercheck.js --a11y           # also axe-core on the tv lobby and the remote
//
// Needs Playwright (global install is fine). The pages open
// http://arcade.test:<port>, mapped to 127.0.0.1: on "localhost" the laptop
// shows a hint instead of a QR code.
import { execSync, execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startServer } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { createLogger } from '../server/log.js';

const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
const A11Y = args.includes('--a11y');
const TV = { width: 1920, height: 1080 };
const PHONE = { width: 390, height: 844 };
const SETUP_NOISE = [/Cross-Origin-Opener-Policy header has been ignored/, /GL Driver Message/];

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    const root = execSync('npm root -g').toString().trim();
    return import(pathToFileURL(join(root, 'playwright', 'index.mjs')).href);
  }
}

// axe-core (global @axe-core/playwright, only with --a11y): problems as text.
// skip: rules that are a deliberate choice of that page (the phone page blocks
// zooming: a pinch must not zoom the controller away).
async function axe(page, label, skip = []) {
  if (!A11Y) return [];
  const root = execSync('npm root -g').toString().trim();
  const { default: AxeBuilder } = await import(pathToFileURL(join(root, '@axe-core', 'playwright', 'dist', 'index.mjs')).href);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).disableRules(skip).analyze();
  console.log(`  axe ${label}: ${r.violations.length} soorten problemen`);
  return r.violations.map((v) => `${label} axe [${v.impact}] ${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')})`);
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

// Real touch on the phone (CDP), held like a finger.
async function touchPress(phone) {
  const cdp = await phone.context().newCDPSession(phone);
  return async (selector, holdMs = 90) => {
    const b = await phone.locator(selector).first().boundingBox();
    if (!b) fail(`${selector} not visible on the phone`);
    const p = { x: b.x + b.width / 2, y: b.y + b.height / 2, id: 1, radiusX: 8, radiusY: 8, force: 1 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
    await sleep(holdMs);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(140); // the laptop polls each frame
  };
}

// What has the focus on the tv: its key, and whether it is out of the phone's reach.
const focusOf = (tv) => tv.evaluate(() => {
  const el = document.activeElement;
  return {
    key: el?.dataset?.key || el?.id || `${el?.tagName?.toLowerCase()}.${el?.className ?? ''}`,
    text: el?.textContent?.trim().slice(0, 40) ?? '',
    offLimits: !!el?.closest?.('[data-pad="no"]'),
    chip: !document.querySelector('.tv-chip')?.hidden,
  };
});

function serverRoom(app, name) {
  for (const room of app.rooms.rooms.values()) if (room.players.some((p) => p.name === name && !p.isBot)) return room;
  return null;
}

async function run(browser, base, app, problems) {
  // --- Tv: the hub, one Enter ------------------------------------------------------
  const tvCtx = await browser.newContext({ viewport: TV });
  const tv = await tvCtx.newPage();
  watchConsole(tv, 'tv', problems);
  let token = null;
  tv.on('websocket', (ws) => ws.on('framereceived', (f) => {
    if (typeof f.payload === 'string' && f.payload.includes('"padToken"')) token = JSON.parse(f.payload).token;
  }));
  // A desktop: the button is there, but without focus (Space would make a room).
  await tv.goto(`${base}/`);
  await tv.waitForSelector('#hub-tv:not([hidden])');
  if ((await tv.evaluate(() => document.activeElement?.id)) === 'tv-start') fail('"Speel op dit scherm" has the focus on a desktop');
  // A tv (?tv): one OK starts.
  await tv.goto(`${base}/?tv`);
  await tv.waitForSelector('#hub-tv:not([hidden])');
  if ((await tv.evaluate(() => document.activeElement?.id)) !== 'tv-start') fail('"Speel op dit scherm" does not have the focus with ?tv');
  await shot(tv, 'remote-hub.png', 960);
  await tv.keyboard.press('Enter');
  await tv.waitForSelector('.lobby');
  if (!(await tv.evaluate(() => document.body.classList.contains('tv')))) fail('no tv mode after "Speel op dit scherm"');
  await tv.waitForSelector('canvas.qr--pad');
  await until(() => token, 'a pairing token on the tv');
  const room = await until(() => serverRoom(app, 'Tv'), 'a room with the player "Tv"');
  console.log(`- tv: room made as "Tv", pairing block open (${room.party.mode})`);
  await shot(tv, 'remote-tv-koppelen.png', 960);

  // --- A guest laptop: so there is someone to kick --------------------------------
  const guestCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const guest = await guestCtx.newPage();
  watchConsole(guest, 'gast', problems);
  await guest.goto(`${base}/?room=${room.code}`);
  await guest.fill('#invite-name', 'Gast');
  await guest.click('.invite button[type=submit]');
  await guest.waitForSelector('.lobby');
  await tv.waitForSelector('[data-key^="kick-"]');

  // --- Phone: pair, the remote appears ----------------------------------------------
  const phoneCtx = await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const phone = await phoneCtx.newPage();
  watchConsole(phone, 'telefoon', problems);
  await phone.goto(`${base}/pad#${token}`);
  await phone.waitForSelector('.pad[data-screen="lobby"] .remote');
  await tv.waitForSelector('.padlink__status[data-state="on"]');
  const press = await touchPress(phone);
  console.log('- telefoon: gekoppeld, afstandsbediening in beeld');
  await shot(phone, 'remote-telefoon.png', 195);
  // Every button fits, ≥ 56 px (OK ≥ 72), portrait and landscape, also left-handed.
  const fits = async (label) => {
    const boxes = await phone.$$eval('.remote button', (els) => els.map((e) => {
      const r = e.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height, ok: e.classList.contains('remote__ok') };
    }));
    const vp = phone.viewportSize();
    for (const b of boxes) {
      if (b.x < 0 || b.y < 0 || b.x + b.w > vp.width || b.y + b.h > vp.height) fail(`${label}: a remote button is off screen`);
      if (Math.min(b.w, b.h) < (b.ok ? 72 : 56)) fail(`${label}: a remote button is ${Math.min(b.w, b.h)} px`);
    }
  };
  await fits('staand');
  await phone.setViewportSize({ width: PHONE.height, height: PHONE.width });
  await sleep(200);
  await fits('liggend');
  await shot(phone, 'remote-telefoon-liggend.png', 422);
  await phone.evaluate(() => localStorage.setItem(Object.keys(localStorage).find((k) => k.endsWith('padSettings')) ?? 'padSettings', '{}'));
  await phone.click('[aria-label="Instellingen en uitleg"]');
  await phone.click('.pad__settings >> text=Linkshandig');
  await phone.click('.pad__settings >> text=Klaar');
  await phone.waitForSelector('.remote[data-hand="left"]');
  await fits('liggend, linkshandig');
  const ok = await phone.locator('.remote__ok').boundingBox();
  if (ok.x > PHONE.height / 2) fail('left-handed: OK is not on the left');
  await phone.setViewportSize(PHONE);
  await sleep(200);
  await fits('staand, linkshandig');
  console.log('- knoppen passen staand en liggend, ook linkshandig');

  // --- The cross walks the lobby and never reaches kick, leave or pairing ----------
  await press('.remote__ok'); // first OK: the focus lands on the main button
  const first = await focusOf(tv);
  if (first.key === 'BODY' || first.offLimits) fail(`first OK: focus on ${first.key} (${first.text})`);
  console.log(`- eerste OK: focus op ${first.key || first.text}`);
  const seen = new Set();
  const pattern = ['up', 'up', 'up', 'left', 'left', 'down', 'down', 'down', 'down', 'down', 'left', 'up', 'up', 'up', 'up', 'up', 'up', 'right', 'down', 'down', 'down', 'down', 'down', 'down', 'down', 'right', 'right', 'up', 'up'];
  for (const dir of pattern) {
    await press(`.remote__pijl[data-dir="${dir}"]`);
    const f = await focusOf(tv);
    seen.add(f.key);
    if (f.offLimits) fail(`the phone reached ${f.key} (${f.text}), which is out of its reach`);
  }
  if (seen.size < 6) fail(`the cross only reached ${[...seen].join(', ')}`);
  if (!(await focusOf(tv)).chip) fail('no chip of the player next to the focus');
  console.log(`- kruis: ${seen.size} knoppen bereikt, nooit verwijderen/verlaten/koppelen (${[...seen].slice(0, 8).join(', ')}…)`);
  if (!(await tv.evaluate(() => document.body.dataset.input === 'gamepad'))) fail('no gamepad focus ring on the tv');
  await shot(tv, 'remote-tv-focus.png', 960);
  problems.push(...await axe(tv, 'tv-lobby'), ...await axe(phone, 'telefoon', ['meta-viewport']));

  // --- OK presses: a bot joins ------------------------------------------------------
  await tv.evaluate(() => document.querySelector('[data-key^="addbot-"]')?.focus());
  const bots = room.players.filter((p) => p.isBot).length;
  await press('.remote__ok');
  await until(() => room.players.filter((p) => p.isBot).length > bots, 'a bot added with OK on the phone');
  console.log('- OK: bot erbij');

  // --- A dialog: OK opens, Terug closes ---------------------------------------------
  await tv.evaluate(() => document.querySelector('[data-key="rename"]')?.focus());
  await press('.remote__ok');
  await tv.waitForSelector('dialog[open]');
  // The dialog puts the focus in the name field itself; the phone cannot go back there.
  await press('.remote__pijl[data-dir="down"]');
  await press('.remote__pijl[data-dir="up"]');
  await press('.remote__pijl[data-dir="up"]');
  const inDialog = await focusOf(tv);
  if (inDialog.offLimits) fail('the name field in the dialog is reachable from the phone');
  await press('.remote__terug');
  await until(async () => !(await tv.$('dialog[open]')), 'Terug closes the dialog');
  console.log('- Terug: dialoog dicht');

  // --- The kick dialog, opened at the screen: the phone can only cancel ------------
  const people = room.players.filter((p) => !p.isBot).length;
  await tv.click('[data-key^="kick-"]');
  await tv.waitForSelector('dialog[open][data-pad="no"]');
  await press('.remote__ok');
  await press('.remote__pijl[data-dir="right"]');
  await press('.remote__ok');
  await new Promise((r) => setTimeout(r, 300));
  if (room.players.filter((p) => !p.isBot).length !== people) fail('the phone confirmed a kick');
  await press('.remote__terug');
  await until(async () => !(await tv.$('dialog[open]')), 'Terug cancels the kick dialog');
  console.log('- kick-dialoog: telefoon kan alleen annuleren');

  // --- The guest gets ready, Menu + OK starts ---------------------------------------
  await guest.click('[data-key="ready"]');
  await tv.waitForSelector('[data-key="start"]:not([disabled])');
  await press('.remote__menu');
  if ((await focusOf(tv)).key !== 'start') fail('Menu does not jump to the start button');
  await press('.remote__ok');
  await phone.waitForSelector('.pad[data-screen="pad"], .pad[data-screen="screen-only"]', { timeout: 8000 });
  if (room.state === 'lobby') fail('the game did not start');
  console.log(`- Menu + OK: ${room.gameId} gestart, telefoon toont spelknoppen`);
  await shot(phone, 'remote-telefoon-spel.png', 195);

  // --- Back in the lobby: the remote again ------------------------------------------
  room.endGame(null, 'aborted'); // as "Terug naar de lobby" of the host
  await phone.waitForSelector('.pad[data-screen="lobby"] .remote', { timeout: 8000 }).catch(() => fail('back in the lobby: no remote on the phone'));
  console.log('- terug in de lobby: afstandsbediening weer in beeld');
  // Still tapping the fire button (same corner as OK) as the game ends: nothing
  // starts; after a quiet moment the remote works again.
  await tv.waitForSelector('.lobby');
  for (let i = 0; i < 5; i++) await press('.remote__ok');
  await sleep(300);
  if (room.state !== 'lobby') fail('tapping on after the game started a new one');
  await sleep(700);
  const before = (await focusOf(tv)).key;
  await press('.remote__ok');
  await press('.remote__pijl[data-dir="down"]');
  await until(async () => (await focusOf(tv)).key !== before, 'the remote works again after a quiet moment');
  if (room.state !== 'lobby') fail('the first OK after the pause did more than focus');
  console.log('- doortikken na een potje: niets gestart, daarna werkt de afstandsbediening weer');

  // --- The phone stops: the tv (no keyboard) shows its pairing code again ----------
  await phone.click('button:text-is("Stoppen")');
  await phone.click('dialog[open] button:text-is("Stoppen")');
  await tv.waitForSelector('canvas.qr--pad', { timeout: 8000 }).catch(() => fail('after "Stoppen" the tv shows no pairing code'));
  console.log('- telefoon gestopt: koppelcode weer op de tv');

  // --- The phone goes during a game: back in the lobby the code is there again -------
  const phone2 = await phoneCtx.newPage();
  watchConsole(phone2, 'telefoon 2', problems);
  await sleep(300); // the open block has asked for a new token (captured in 'token')
  await phone2.goto(`${base}/pad#${token}`);
  await phone2.waitForSelector('.pad[data-screen="lobby"] .remote');
  await tv.waitForSelector('canvas.qr--pad', { state: 'detached', timeout: 8000 });
  if (await guest.isVisible('[data-key="ready"][aria-pressed="false"]')) await guest.click('[data-key="ready"]');
  await sleep(300);
  room.start();
  if (room.state !== 'playing') fail('the second game did not start');
  await phone2.waitForSelector('.pad[data-screen="pad"], .pad[data-screen="screen-only"]', { timeout: 8000 });
  await phone2.click('button:text-is("Stoppen")');
  await phone2.click('dialog[open] button:text-is("Stoppen")');
  room.endGame(null, 'aborted');
  await tv.waitForSelector('canvas.qr--pad', { timeout: 8000 }).catch(() => fail('after a phone left during a game the tv shows no pairing code'));
  console.log('- telefoon weg tijdens een spel: koppelcode terug in de lobby');

  // --- The room closes: the tv makes a new tv room, with its pairing code ----------
  app.rooms.closeRoom(room, 'inactive');
  await tv.waitForSelector('.message__actions .btn--primary:text-is("Nieuwe kamer op dit scherm")', { timeout: 8000 })
    .catch(() => fail('after a closed room the tv offers no new tv room'));
  await tv.click('.message__actions .btn--primary');
  await tv.waitForSelector('canvas.qr--pad', { timeout: 8000 }).catch(() => fail('the new room on the tv has no pairing code'));
  if (!(await tv.evaluate(() => document.body.classList.contains('tv')))) fail('the new room on the tv is not in tv mode');
  console.log('- kamer dicht: nieuwe tv-kamer met koppelcode');

  // --- Mobile hub: no "Speel op dit scherm" -----------------------------------------
  const mobile = await phoneCtx.newPage();
  watchConsole(mobile, 'mobiel', problems);
  await mobile.goto(`${base}/`);
  await mobile.waitForSelector('#hub-tv', { state: 'attached' });
  if (await mobile.isVisible('#hub-tv')) fail('the tv button shows on a touch screen');
  console.log('- mobiel: geen tv-knop op de hub');

  await Promise.all([tvCtx.close(), guestCtx.close(), phoneCtx.close()]);
}

const { chromium } = await loadPlaywright();
const app = await startServer(loadConfig({ port: 0, host: '127.0.0.1', log: createLogger('warn') }));
const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP arcade.test 127.0.0.1'] });
const base = `http://arcade.test:${app.port}`;
const problems = [];
let ok = true;
try {
  await run(browser, base, app, problems);
} catch (err) {
  ok = false;
  console.error(`FOUT: ${err.message}`);
} finally {
  await browser.close();
  await app.close();
}
for (const p of problems) console.error(p);
if (problems.length) ok = false;
console.log(ok ? 'OK: de telefoon is een afstandsbediening voor de tv, geen consolefouten.' : 'NIET OK');
process.exit(ok ? 0 : 1);
