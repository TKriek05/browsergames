// What a real controller (Xbox, PlayStation, Nintendo, generic; standard
// mapping) does in each game of the catalog. One source for two things: the
// button map of public/js/core/gamepad.js (PadReader) and the group
// "Controller" in the controls list (shared/controls.js), so the list can
// never promise something else than what the buttons do. Pure data.
// (shared/pads.js is the *phone* as controller; docs/gamepad.md explains both.)
//
//   GAMEPADS[gameId] = { mode, look?, noStickY?, rows: [row] }
//
//   mode 'input'   through Input like the keyboard (real-time games)
//        'board'   direct selection on the board (public/games/board/kit.js):
//                  d-pad/stick moves the cursor, A = Enter, B = Escape; the
//                  right stick moves the virtual pointer, RT clicks with it
//        'direct'  the game reads ctx.gamepad itself (meta.input === false)
//        'answers' A/B/X/Y are the answers (Quizkoorts)
//   look: true     the right stick turns a camera: response curve + sensitivity
//   noStickY: true the left stick only steers sideways (d-pad keeps up/down)
//
//   row = { on: [button names], text, bit? | dir? | action? }
//     on: alternatives, names from PAD_BUTTONS or a stick ('Linker stick',
//         'Rechter stick', 'D-pad'; sticks only describe, they always work)
//     bit: BTN bit(s) while held · dir: 'up' | 'down' | 'left' | 'right'
//     action: a key action of meta.keys (Input.pressed) or a game's own name
//
// Start (menu) and Select (controls list) work in every game: COMMON_ROWS.
import { BTN } from './messages.js';

// Index in Gamepad.buttons (standard mapping).
export const PAD_BUTTONS = Object.freeze({
  A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, Select: 8, Start: 9, L3: 10, R3: 11,
  Up: 12, Down: 13, Left: 14, Right: 15,
});
export const PAD_AXES = Object.freeze(['Linker stick', 'Rechter stick', 'D-pad']);
export const GAMEPAD_MODES = Object.freeze(['input', 'board', 'direct', 'answers']);

const MOVE = ['Linker stick', 'D-pad'];
const row = (on, text, extra) => Object.freeze({ on: Object.freeze(Array.isArray(on) ? on : [on]), text, ...extra });
const press = (on, bit, text) => row(on, text, { bit });
const act = (on, action, text) => row(on, text, { action });
const move = (text) => row(MOVE, text);
const entry = (mode, rows, extra) => Object.freeze({ mode, rows: Object.freeze(rows), ...extra });
const input = (rows, extra) => entry('input', rows, extra);

const POINTER = row('Rechter stick', 'Pijltje bewegen (kan overal klikken)');
const POINTER_CLICK = act('RT', 'click', 'Klikken met het pijltje');
const PANEL = act(['LB', 'RB'], 'panel', 'Naar de knoppen naast het bord en terug');
const board = (rows) => entry('board', [...rows, PANEL, POINTER, POINTER_CLICK]);
const cursorBoard = (what, choose, cancel, extra = []) => board([
  move(what), act('A', 'ok', choose), ...(cancel ? [act('B', 'cancel', cancel)] : []), ...extra,
]);

export const COMMON_ROWS = Object.freeze([
  row('Start', 'Menu (het spel loopt door)'),
  row('Select', 'Deze lijst openen en sluiten'),
]);

export const GAMEPADS = Object.freeze({
  // --- Real-time games, through Input ---------------------------------------------------
  tag: input([move('Rennen')]),
  kartrace: input([
    row(MOVE, 'Sturen'),
    press(['A', 'RT'], BTN.A, 'Gas geven'),
    row(['LT'], 'Remmen', { dir: 'down' }),
    press(['B', 'RB'], BTN.B, 'Driften; in de lucht een trick'),
    press(['X', 'LB'], BTN.X, 'Item gebruiken'),
  ], { noStickY: true }),
  snake: input([move('Sturen')]),
  paddle: input([move('Batje schuiven')]),
  breakout: input([move('Batje schuiven'), press(['A', 'RT'], BTN.A, 'Bal afschieten')]),
  bomber: input([move('Lopen'), press(['A', 'RT'], BTN.A, 'Bom leggen')]),
  ghosts: input([move('Lopen')]),
  blocks: input([
    move('Opzij = schuiven, omhoog = draaien, omlaag = sneller'),
    press(['X', 'RB'], BTN.X, 'Draaien met de klok mee'),
    press(['B', 'LB'], BTN.B, 'Draaien tegen de klok in'),
    press('A', BTN.A, 'Meteen laten vallen'),
  ]),
  minigolf: input([
    row(MOVE, 'Opzij = richten, omhoog en omlaag = kracht'),
    row('Rechter stick', 'Meteen in die richting mikken'),
    press(['LT', 'LB'], BTN.B, 'Vasthouden: fijner draaien'),
    press(['A', 'RT'], BTN.A, 'Slaan'),
  ]),
  invaders: input([move('Bewegen'), press(['A', 'RT'], BTN.A, 'Schieten')]),
  rocks: input([
    move('Opzij = draaien, omhoog = gas'),
    press(['A', 'RB'], BTN.A, 'Schieten'),
    press(['B', 'RT'], BTN.B, 'Gas geven'),
  ]),
  penguins: input([move('Glijden'), press(['A', 'RT'], BTN.A, 'Duwen: een stoot vooruit')]),
  fish: input([move('Zwemmen'), press(['A', 'RT'], BTN.A, 'Sprintje (hap)')]),
  kladder: input([move('Rollen'), press(['A', 'RT'], BTN.A, 'Spetterstoot (duw)')]),
  tumble: input([move('Rennen'), press('A', BTN.A, 'Springen'), press(['B', 'X', 'RT'], BTN.B, 'Duwen')]),
  tanks: input([
    move('Rijden in die richting'),
    row('Rechter stick', 'Mikken'),
    press(['RT', 'A', 'RB'], BTN.A, 'Schieten'),
  ]),
  crypt: input([
    move('Lopen; klasse of verbetering kiezen'),
    row('Rechter stick', 'Mikken (zonder gaat het vanzelf)'),
    press(['A', 'RT'], BTN.A, 'Aanvallen, vasthouden mag; bij het kiezen: klaar'),
    press(['B', 'LB'], BTN.B, 'Eerste vaardigheid van je klasse'),
    press(['X', 'RB'], BTN.X, 'Tweede vaardigheid van je klasse'),
    press(['Y', 'LT'], BTN.Y, 'Ontwijken: een korte duik'),
  ]),
  paintball: input([
    move('Lopen'),
    row('Rechter stick', 'Rondkijken'),
    press(['RT', 'RB'], BTN.A, 'Schieten'),
    press('A', BTN.X, 'Springen'),
    press('X', BTN.B, 'Herladen'),
    press('B', BTN.R, 'Bukken aan/uit'),
    press('LB', BTN.L, 'Liggen aan/uit'),
    press('Y', BTN.Y, 'Houding wisselen: staan, bukken, liggen'),
  ], { look: true }),
  hide: input([
    move('Lopen'),
    row('Rechter stick', 'Rondkijken'),
    press(['A', 'RT'], BTN.A, 'Zoeker: voorwerp aantikken. Verstopper: plek innemen of verlaten'),
    act(['X', 'RB'], 'next', 'Verstopper: volgende vermomming'),
    act('LB', 'prev', 'Verstopper: vorige vermomming'),
    press(['Y', 'LT'], BTN.Y, 'Zoeker: rennen. Verstopper: wiebelen'),
  ], { look: true }),
  dogfight: input([
    move('Sturen; omhoog en omlaag = neus'),
    press(['RT', 'A'], BTN.A, 'Schieten'),
    press(['B', 'LB'], BTN.B, 'Rol: ontwijkt kogels'),
    press(['X', 'RB'], BTN.X, 'Raket (als je een doel vast hebt)'),
  ]),
  duckshoot: input([
    move('Vizier bewegen'),
    row('Rechter stick', 'Vizier fijn bijsturen'),
    press(['RT', 'A'], BTN.A, 'Schieten'),
    press(['X', 'B', 'LB'], BTN.B, 'Herladen'),
  ]),
  brawl: input([
    move('Lopen en richten; vechter kiezen'),
    press('A', BTN.A, 'Aanval; bij het kiezen: klaar'),
    press('B', BTN.B, 'Speciaal'),
    press('X', BTN.X, 'Springen'),
    press(['Y', 'LT', 'RT'], BTN.Y, 'Schild en ontwijken'),
    press('RB', BTN.R, 'Smash, vasthouden = opladen'),
    press('LB', BTN.L, 'Grijpen'),
    row('Rechter stick', 'Smash in die richting'),
  ]),
  duel: input([
    move('Lopen; omlaag bukken, omhoog springen; knokker kiezen'),
    press('A', BTN.A, 'Lichte klap; bij het kiezen: klaar'),
    press('B', BTN.B, 'Zware klap'),
    press(['LB', 'RB', 'RT'], BTN.L, 'Speciale streek'),
    press('X', BTN.X, 'Springen'),
    press(['Y', 'LT'], BTN.Y, 'Blokkeren (met omlaag: gebukt)'),
  ]),

  // --- Games that read ctx.gamepad themselves -------------------------------------------
  archery: entry('direct', [
    move('Richten'),
    row('Rechter stick', 'Fijn richten'),
    act(['A', 'RT'], 'draw', 'Vasthouden = spannen, loslaten = schieten'),
    act('B', 'lower', 'Boog laten zakken zonder te schieten'),
  ]),
  artillery: entry('direct', [
    move('Opzij = hoek van de loop, omhoog en omlaag = kracht'),
    act('LB', 'driveLeft', 'Naar links rijden (kost brandstof)'),
    act('RB', 'driveRight', 'Naar rechts rijden (kost brandstof)'),
    act('X', 'weapon', 'Volgend wapen'),
    act(['A', 'RT'], 'fire', 'Vuur'),
  ]),
  quiz: entry('answers', [
    act('A', 'answer0', 'Antwoord A'),
    act('B', 'answer1', 'Antwoord B'),
    act('X', 'answer2', 'Antwoord C'),
    act('Y', 'answer3', 'Antwoord D'),
  ]),

  // --- Board and card games: direct selection ---------------------------------------------
  tictactoe: cursorBoard('Vak kiezen', 'Zetten'),
  connect4: cursorBoard('Kolom kiezen', 'Schijf laten vallen'),
  checkers: cursorBoard('Veld kiezen', 'Stuk pakken en zetten', 'Stuk loslaten'),
  checkers4: cursorBoard('Veld kiezen', 'Stuk pakken en zetten', 'Stuk loslaten'),
  reversi: cursorBoard('Vak kiezen', 'Steen leggen'),
  chess: cursorBoard('Veld kiezen', 'Stuk pakken en zetten', 'Stuk loslaten'),
  ludo: cursorBoard('Pion kiezen', 'Gooien, en daarna je pion zetten'),
  goose: board([act('A', 'ok', 'Gooien')]),
  battleship: cursorBoard('Vak kiezen', 'Schip plaatsen of oppakken; daarna schieten', null, [act('X', 'alt', 'Schip draaien')]),
  memory: cursorBoard('Kaart kiezen', 'Omdraaien'),
  mines: cursorBoard('Vak kiezen', 'Vak vegen', null, [act('X', 'alt', 'Vlag zetten')]),
  pesten: cursorBoard('Kaart kiezen', 'Kaart spelen', 'Gevraagde kleur annuleren', [act('X', 'alt', 'Kaart pakken'), act('Y', 'alt2', 'Passen')]),
});

export function gamepadSpec(gameId) {
  return typeof gameId === 'string' && Object.hasOwn(GAMEPADS, gameId) ? GAMEPADS[gameId] : null;
}

// Input without a game-specific map (and tests): the plain layout.
export const DEFAULT_GAMEPAD = input([
  press('A', BTN.A, 'A'), press('B', BTN.B, 'B'), press('X', BTN.X, 'X'), press('Y', BTN.Y, 'Y'),
  press('LB', BTN.L, 'L'), press('RB', BTN.R, 'R'),
]);

// The group "Controller" of a game for the controls list, or null.
export function gamepadGroup(gameId) {
  const spec = gamepadSpec(gameId);
  if (!spec) return null;
  return { title: 'Controller', device: 'pad', rows: [...spec.rows, ...COMMON_ROWS].map((r) => ({ keys: [...r.on], text: r.text })) };
}

// --- Button names per kind of controller -------------------------------------------------------
export const PAD_KIND_NAMES = Object.freeze({ xbox: 'Xbox-controller', playstation: 'PlayStation-controller', nintendo: 'Nintendo-controller', generic: 'Controller' });

export function padKind(id = '') {
  if (/xbox|xinput|045e/i.test(id)) return 'xbox';
  if (/playstation|dualshock|dualsense|sony|054c|^wireless controller/i.test(id)) return 'playstation';
  if (/nintendo|joy-?con|pro controller|057e/i.test(id)) return 'nintendo';
  return 'generic';
}

// The standard mapping counts by *place* (0 = bottom), so on a Nintendo
// controller our A (bottom) is the button with a B on it.
const NAMES = Object.freeze({
  playstation: { A: ['✕', 'kruis'], B: ['○', 'rondje'], X: ['□', 'vierkant'], Y: ['△', 'driehoek'], LB: ['L1'], RB: ['R1'], LT: ['L2'], RT: ['R2'], Start: ['Options'], Select: ['Create', 'Create of Share'] },
  nintendo: { A: ['B'], B: ['A'], X: ['Y'], Y: ['X'], LB: ['L'], RB: ['R'], LT: ['ZL'], RT: ['ZR'], Start: ['+', 'plus'], Select: ['−', 'min'] },
});

// { text, spoken } of a button name for this kind of controller.
export function padLabel(name, kind = 'generic') {
  const n = NAMES[kind]?.[name];
  return n ? { text: n[0], spoken: n[1] ?? n[0] } : { text: name, spoken: name };
}
