// Controls per game, shown as a structured list in the lobby and in the
// in-game "Besturing" overlay (public/js/controls-panel.js). Pure data: no DOM,
// no Node APIs. Every game has an entry. The group 'Controller' (device 'pad')
// is not written here: it comes from the button map in shared/gamepads.js and
// is added to every entry at the bottom of this file.
//
// Structure (keep it stable; test/controls-list.test.js checks it):
//
//   CONTROLS[gameId] = {
//     groups: [
//       {
//         title: 'Bewegen',          // short heading, Dutch, not empty
//         device: 'keys',            // optional: 'keys' (default) | 'mouse' | 'touch' ('pad' = added below)
//         rows: [
//           { keys: [['W', 'A', 'S', 'D'], ['↑', '←', '↓', '→']], text: 'Lopen' },
//         ],
//       },
//     ],
//     tips: ['…'],                   // optional: extra lines under the list
//     simple: true,                  // optional: click and choose, no flash the first time
//   }
//
// - `keys` is a list of alternatives (shown with "of" between them). An
//   alternative is one keycap label ('Spatie') or an array of keycaps that
//   belong together (['W', 'A', 'S', 'D'], ['1', '2', '3']). Labels as the
//   player sees them: 'Spatie', 'Shift', 'Enter', 'Esc', '←', 'PgUp',
//   mouse/touch words ('Klik', 'Klik vasthouden', 'Sleep', 'Muis',
//   'Joystick') and the on-screen button labels ('VUUR', 'SPRING').
// - The same alternative may not appear twice within one group: when a key
//   does something else in another situation, give it its own group
//   (e.g. 'In de lucht', 'Zoeker' / 'Verstopper').
// - Keep the text exact: read the client (meta.keys, touchButtons, the game's
//   own key and pointer handlers) when controls change. The test compares the
//   keyboard groups with the client's key map (USED / OWN_KEYS in
//   test/controls-list.test.js: update those too when a game gets new keys).
// - H opens and closes the overlay in every game: never give H a game action.

import { gamepadGroup } from './gamepads.js';

const MOVE = [['W', 'A', 'S', 'D'], ['↑', '←', '↓', '→']];
const ACTION = ['Spatie', 'J', 'Enter']; // BTN.A in the default key map
const SECOND = ['Shift', 'K']; // BTN.B in the default key map

// Board and card games: click on the board, or choose with the arrows.
const boardGame = (click, choose, enter, { esc = null, keys = [], mouse = [], tips } = {}) => ({
  simple: true,
  groups: [
    { title: 'Muis en touch', device: 'mouse', rows: [{ keys: ['Klik', 'Tik'], text: click }, ...mouse] },
    {
      title: 'Toetsenbord', rows: [
        ...(choose ? [{ keys: choose.keys ?? [['↑', '←', '↓', '→']], text: choose.text ?? choose }] : []),
        { keys: ['Enter', 'Spatie'], text: enter },
        ...(esc ? [{ keys: ['Esc'], text: esc }] : []),
        ...keys,
      ],
    },
  ],
  ...(tips ? { tips } : {}),
});
const SIDEWAYS = [['←', '→']];

export const CONTROLS = {
  tictactoe: boardGame('Zetten', 'Vak kiezen', 'Zetten'),
  connect4: boardGame('Schijf laten vallen', { keys: SIDEWAYS, text: 'Kolom kiezen' }, 'Schijf laten vallen'),
  checkers: boardGame('Eerst je stuk, dan het doelveld', 'Veld kiezen', 'Stuk pakken en zetten', {
    esc: 'Stuk loslaten', tips: ['Kan je slag op twee manieren? Kies dan ook de tussenvelden.'],
  }),
  checkers4: boardGame('Eerst je stuk, dan het doelveld', 'Veld kiezen', 'Stuk pakken en zetten', {
    esc: 'Stuk loslaten', tips: ['Kan je slag op twee manieren? Kies dan ook de tussenvelden.'],
  }),
  reversi: boardGame('Steen leggen op een vak met een stip', 'Vak kiezen', 'Steen leggen'),
  chess: boardGame('Eerst je stuk, dan het doelveld', 'Veld kiezen', 'Stuk pakken en zetten', { esc: 'Stuk loslaten' }),
  ludo: boardGame('Gooien met de knop, daarna op je pion', { keys: SIDEWAYS, text: 'Pion kiezen' }, 'Gooien, en daarna je pion zetten', {
    keys: [{ keys: [['1', '2', '3', '4']], text: 'Pion meteen zetten' }],
  }),
  goose: boardGame('Gooien met de knop', null, 'Gooien'),
  battleship: boardGame('Schip plaatsen of oppakken; daarna schieten', 'Vak kiezen', 'Schip plaatsen of oppakken; daarna schieten', {
    keys: [{ keys: ['R'], text: 'Schip draaien' }],
  }),
  memory: boardGame('Kaart omdraaien', 'Kaart kiezen', 'Omdraaien'),
  pesten: boardGame('Kaart spelen, of op de stapel om te pakken', { keys: SIDEWAYS, text: 'Kaart kiezen (na de laatste: de stapel)' }, 'Kaart spelen', {
    esc: 'Gevraagde kleur annuleren',
  }),
  quiz: {
    simple: true,
    groups: [
      { title: 'Muis en touch', device: 'mouse', rows: [{ keys: ['Klik', 'Tik'], text: 'Antwoord kiezen' }] },
      { title: 'Toetsenbord', rows: [{ keys: [['1', '2', '3', '4'], ['A', 'B', 'C', 'D']], text: 'Antwoord A t/m D' }] },
    ],
  },
  ghosts: {
    groups: [
      { title: 'Bewegen', rows: [{ keys: MOVE, text: 'Lopen' }] },
      { title: 'Touch', device: 'touch', rows: [{ keys: ['Joystick'], text: 'Lopen' }] },
    ],
  },

  tag: {
    groups: [
      { title: 'Bewegen', rows: [{ keys: MOVE, text: 'Rennen' }] },
      { title: 'Touch', device: 'touch', rows: [{ keys: ['Joystick'], text: 'Rennen' }] },
    ],
    tips: [
      'Power-ups pak je door door een bol te rennen; ze werken meteen.',
      'Tikker: lange arm en vriesgolf. Lopers: schild en warp. Turbo is voor iedereen.',
    ],
  },

  duckshoot: {
    groups: [
      {
        title: 'Muis en touch', device: 'mouse', rows: [
          { keys: ['Muis'], text: 'Vizier bewegen' },
          { keys: ['Klik', 'Tik'], text: 'Schieten' },
          { keys: ['Rechtsklik'], text: 'Herladen' },
        ],
      },
      {
        title: 'Toetsenbord', rows: [
          { keys: MOVE, text: 'Vizier bewegen' },
          { keys: ACTION, text: 'Schieten' },
          { keys: ['R', 'Shift', 'K'], text: 'Herladen' },
        ],
      },
    ],
    tips: ['Is je geweer leeg, dan herlaad je vanzelf.'],
  },

  tanks: {
    groups: [
      {
        title: 'Rijden en schieten', rows: [
          { keys: MOVE, text: 'Rijden in die richting' },
          { keys: ACTION, text: 'Schieten' },
        ],
      },
      {
        title: 'Muis', device: 'mouse', rows: [
          { keys: ['Muis'], text: 'Mikken' },
          { keys: ['Klik'], text: 'Schieten' },
        ],
      },
      {
        title: 'Touch', device: 'touch', rows: [
          { keys: ['Joystick'], text: 'Rijden' },
          { keys: ['VUUR'], text: 'Schieten' },
        ],
      },
    ],
    tips: ['Zonder muis of rechter stick mikt je kanon op de dichtstbijzijnde tank voor je.', 'Kogels stuiteren tegen muren.'],
  },

  kartrace: {
    groups: [
      {
        title: 'Rijden', rows: [
          { keys: ['↑', 'W', 'Spatie', 'J', 'Enter'], text: 'Gas geven' },
          { keys: ['↓', 'S'], text: 'Remmen' },
          { keys: [['←', '→'], ['A', 'D']], text: 'Sturen' },
        ],
      },
      {
        title: 'Acties', rows: [
          { keys: SECOND, text: 'Driften: houd vast in de bocht voor een mini-turbo' },
          { keys: ['E', 'L'], text: 'Item gebruiken' },
        ],
      },
      { title: 'In de lucht', rows: [{ keys: SECOND, text: 'Trick bij een sprong' }] },
      {
        title: 'Touch', device: 'touch', rows: [
          { keys: ['Joystick'], text: 'Sturen' },
          { keys: ['GAS'], text: 'Gas geven' },
          { keys: ['DRIFT'], text: 'Driften (in de lucht: trick)' },
          { keys: ['ITEM'], text: 'Item gebruiken' },
        ],
      },
    ],
  },

  snake: {
    groups: [
      { title: 'Bewegen', rows: [{ keys: MOVE, text: 'Sturen' }] },
      { title: 'Touch', device: 'touch', rows: [{ keys: ['Joystick'], text: 'Sturen' }] },
    ],
  },

  paddle: {
    groups: [
      {
        title: 'Batje', rows: [
          { keys: [['←', '→'], ['A', 'D']], text: 'Schuiven als je onder of boven speelt' },
          { keys: [['↑', '↓'], ['W', 'S']], text: 'Schuiven als je links of rechts speelt' },
        ],
      },
      { title: 'Touch', device: 'touch', rows: [{ keys: ['Joystick'], text: 'Batje schuiven' }] },
    ],
  },

  breakout: {
    groups: [
      {
        title: 'Toetsenbord', rows: [
          { keys: [['←', '→'], ['A', 'D']], text: 'Batje schuiven' },
          { keys: ACTION, text: 'Bal afschieten' },
        ],
      },
      {
        title: 'Muis en touch', device: 'mouse', rows: [
          { keys: ['Muis', 'Vinger'], text: 'Het batje volgt je' },
          { keys: ['Klik', 'Tik'], text: 'Bal afschieten' },
        ],
      },
    ],
  },

  bomber: {
    groups: [
      {
        title: 'Spelen', rows: [
          { keys: MOVE, text: 'Lopen' },
          { keys: ACTION, text: 'Bom leggen' },
        ],
      },
      {
        title: 'Touch', device: 'touch', rows: [
          { keys: ['Joystick'], text: 'Lopen' },
          { keys: ['BOM'], text: 'Bom leggen' },
        ],
      },
    ],
  },

  blocks: {
    groups: [
      {
        title: 'Blokken', rows: [
          { keys: [['←', '→'], ['A', 'D']], text: 'Schuiven (vasthouden = blijven schuiven)' },
          { keys: ['↑', 'W', 'E', 'L'], text: 'Draaien met de klok mee' },
          { keys: ['Shift', 'K', 'Q'], text: 'Draaien tegen de klok in' },
          { keys: ['↓', 'S'], text: 'Sneller laten zakken' },
          { keys: ACTION, text: 'Meteen laten vallen' },
        ],
      },
      {
        title: 'Touch', device: 'touch', rows: [
          { keys: ['Joystick'], text: 'Opzij = schuiven, omhoog = draaien, omlaag = sneller' },
          { keys: ['DRAAI'], text: 'Draaien' },
          { keys: ['VAL'], text: 'Meteen laten vallen' },
        ],
      },
    ],
  },

  minigolf: {
    groups: [
      {
        title: 'Muis en touch', device: 'mouse', rows: [
          { keys: ['Sleep'], text: 'Trek terug: de bal gaat de andere kant op, verder trekken = harder' },
          { keys: ['Loslaten'], text: 'Slaan' },
        ],
      },
      {
        title: 'Toetsenbord', rows: [
          { keys: [['←', '→'], ['A', 'D']], text: 'Richten' },
          { keys: SECOND, text: 'Vasthouden bij het richten: fijner draaien' },
          { keys: [['↑', '↓'], ['W', 'S']], text: 'Kracht' },
          { keys: ACTION, text: 'Slaan' },
        ],
      },
    ],
  },

  invaders: {
    groups: [
      {
        title: 'Spelen', rows: [
          { keys: [['←', '→'], ['A', 'D']], text: 'Bewegen' },
          { keys: ACTION, text: 'Schieten' },
        ],
      },
      {
        title: 'Touch', device: 'touch', rows: [
          { keys: ['Joystick'], text: 'Bewegen' },
          { keys: ['VUUR'], text: 'Schieten' },
        ],
      },
    ],
  },

  rocks: {
    groups: [
      {
        title: 'Vliegen', rows: [
          { keys: [['←', '→'], ['A', 'D']], text: 'Draaien' },
          { keys: ['↑', 'W', 'Shift', 'K'], text: 'Gas geven' },
          { keys: ACTION, text: 'Schieten' },
        ],
      },
      {
        title: 'Touch', device: 'touch', rows: [
          { keys: ['Joystick'], text: 'Opzij = draaien, omhoog = gas' },
          { keys: ['GAS'], text: 'Gas geven' },
          { keys: ['VUUR'], text: 'Schieten' },
        ],
      },
    ],
    tips: ['Wie de rand uit vliegt, komt er aan de overkant weer in.'],
  },

  mines: {
    groups: [
      {
        title: 'Muis en touch', device: 'mouse', rows: [
          { keys: ['Klik', 'Tik'], text: 'Vak vegen' },
          { keys: ['Rechtsklik', 'Lang drukken'], text: 'Vlag zetten' },
        ],
      },
      {
        title: 'Toetsenbord', rows: [
          { keys: [['↑', '←', '↓', '→']], text: 'Vak kiezen' },
          { keys: ['Enter', 'Spatie'], text: 'Vak vegen' },
          { keys: ['F'], text: 'Vlag zetten' },
        ],
      },
    ],
  },

  paintball: {
    groups: [
      {
        title: 'Lopen en houding', rows: [
          { keys: [['W', 'S'], ['↑', '↓']], text: 'Vooruit en achteruit' },
          { keys: [['A', 'D']], text: 'Opzij stappen' },
          { keys: ['Spatie'], text: 'Springen (staat je ook meteen op)' },
          { keys: ['Shift'], text: 'Houding wisselen: staan, bukken, liggen' },
          { keys: ['C'], text: 'Bukken aan/uit' },
          { keys: ['Z'], text: 'Liggen aan/uit' },
        ],
      },
      {
        title: 'Kijken en schieten', rows: [
          { keys: [['←', '→'], ['Q', 'E']], text: 'Draaien' },
          { keys: [['T', 'G'], ['PgUp', 'PgDn']], text: 'Omhoog en omlaag kijken' },
          { keys: ['F', 'J', 'Enter'], text: 'Schieten' },
          { keys: ['R'], text: 'Herladen' },
        ],
      },
      {
        title: 'Muis', device: 'mouse', rows: [
          { keys: ['Muis'], text: 'Rondkijken (klik eerst op het veld)' },
          { keys: ['Klik'], text: 'Schieten' },
          { keys: ['Esc'], text: 'Eerste Esc laat de muis los, een tweede sluit deze lijst' },
        ],
      },
      {
        title: 'Touch', device: 'touch', rows: [
          { keys: ['Joystick'], text: 'Lopen' },
          { keys: ['Sleep'], text: 'Rechts op het scherm slepen: rondkijken' },
          { keys: ['VUUR'], text: 'Schieten' },
          { keys: ['SPRING'], text: 'Springen' },
          { keys: ['LAAD'], text: 'Herladen' },
          { keys: ['BUK'], text: 'Houding wisselen' },
        ],
      },
    ],
    tips: ['Opstaan lukt alleen als er boven je ruimte is.'],
  },

  penguins: {
    groups: [
      {
        title: 'Spelen', rows: [
          { keys: MOVE, text: 'Glijden' },
          { keys: ACTION, text: 'Duwen: een stoot vooruit' },
        ],
      },
      {
        title: 'Touch', device: 'touch', rows: [
          { keys: ['Joystick'], text: 'Glijden' },
          { keys: ['DUW'], text: 'Duwen' },
        ],
      },
    ],
    tips: ['Een power-up pak je door eroverheen te glijden.'],
  },

  artillery: {
    groups: [
      {
        title: 'Toetsenbord', rows: [
          { keys: [['←', '→']], text: 'Hoek van de loop' },
          { keys: [['↑', '↓']], text: 'Kracht' },
          { keys: [['A', 'D']], text: 'Rijden (kost brandstof)' },
          { keys: [['1', '2', '3']], text: 'Wapen kiezen' },
          { keys: ['Spatie', 'Enter'], text: 'Vuur' },
        ],
      },
      {
        title: 'Muis en touch', device: 'mouse', rows: [
          { keys: ['Sleep'], text: 'Vanaf je kanon slepen: richting en kracht' },
        ],
      },
    ],
    tips: ['Alles kan ook met de knoppen en schuifjes in het zijpaneel. Let op de wind.'],
  },

  fish: {
    groups: [
      {
        title: 'Zwemmen', rows: [
          { keys: MOVE, text: 'Zwemmen' },
          { keys: ACTION, text: 'Sprintje (hap)' },
        ],
      },
      {
        title: 'Muis', device: 'mouse', rows: [
          { keys: ['Muis'], text: 'Je vis zwemt naar de cursor' },
          { keys: ['Klik'], text: 'Sprintje (hap)' },
        ],
      },
      {
        title: 'Touch', device: 'touch', rows: [
          { keys: ['Joystick'], text: 'Zwemmen' },
          { keys: ['HAP'], text: 'Sprintje' },
        ],
      },
    ],
    tips: ['Power-ups pak je door ze op te eten.'],
  },

  kladder: {
    groups: [
      {
        title: 'Spelen', rows: [
          { keys: MOVE, text: 'Rollen' },
          { keys: ACTION, text: 'Spetterstoot (duw)' },
        ],
      },
      {
        title: 'Touch', device: 'touch', rows: [
          { keys: ['Joystick'], text: 'Rollen' },
          { keys: ['DUW'], text: 'Spetterstoot' },
        ],
      },
    ],
  },

  archery: {
    groups: [
      {
        title: 'Muis', device: 'mouse', rows: [
          { keys: ['Muis'], text: 'Richten' },
          { keys: ['Klik'], text: 'Ingedrukt houden = spannen, loslaten = schieten' },
        ],
      },
      {
        title: 'Toetsenbord', rows: [
          { keys: MOVE, text: 'Richten' },
          { keys: ['Spatie', 'Enter'], text: 'Vasthouden = spannen, loslaten = schieten' },
        ],
      },
      {
        title: 'Touch', device: 'touch', rows: [
          { keys: ['Vinger'], text: 'Houd je vinger op het scherm, richt en laat los' },
        ],
      },
    ],
    tips: ['Het vizier klopt bij volle trek zonder wind.'],
  },

  tumble: {
    groups: [
      {
        title: 'Rennen', rows: [
          { keys: MOVE, text: 'Rennen' },
          { keys: ACTION, text: 'Springen' },
          { keys: SECOND, text: 'Duwen' },
        ],
      },
      {
        title: 'Camera', rows: [
          { keys: [['Q', 'E']], text: 'Camera draaien' },
          { keys: ['V'], text: 'Door je eigen ogen kijken, en weer terug' },
          { keys: ['C'], text: 'Camera weer recht vooruit' },
        ],
      },
      {
        title: 'Muis en trackpad', device: 'mouse', rows: [
          { keys: ['Muis'], text: 'Je loper rent naar de cursor (rende je met toetsen, klik dan eerst)' },
          { keys: ['Klik'], text: 'Springen, of duwen als je op iemand vlakbij klikt' },
          { keys: ['Rechts slepen'], text: 'Camera draaien' },
        ],
      },
      {
        title: 'Muis, door je eigen ogen', device: 'mouse', rows: [
          { keys: ['Muis'], text: 'Rondkijken (klik eerst op het veld)' },
          { keys: ['Klik'], text: 'Springen' },
          { keys: ['Rechtsklik'], text: 'Duwen' },
          { keys: ['Esc'], text: 'Eerste Esc laat de muis los' },
        ],
      },
      {
        title: 'Touch', device: 'touch', rows: [
          { keys: ['Joystick'], text: 'Rennen' },
          { keys: ['Sleep'], text: 'Rechts op het scherm slepen: camera draaien' },
          { keys: ['SPRING'], text: 'Springen' },
          { keys: ['DUW'], text: 'Duwen' },
          { keys: ['OOG'], text: 'Door je eigen ogen kijken, en weer terug' },
          { keys: ['RECHT'], text: 'Camera weer recht vooruit' },
        ],
      },
    ],
    tips: ['Vooruit is altijd waar de camera heen kijkt. Een pijl bovenin wijst naar de finish als je de andere kant op kijkt.'],
  },

  hide: {
    groups: [
      {
        title: 'Lopen en kijken', rows: [
          { keys: [['W', 'S'], ['↑', '↓']], text: 'Vooruit en achteruit' },
          { keys: [['A', 'D']], text: 'Opzij stappen' },
          { keys: [['←', '→']], text: 'Draaien' },
          { keys: [['R', 'F'], ['PgUp', 'PgDn']], text: 'Omhoog en omlaag kijken' },
        ],
      },
      {
        title: 'Muis', device: 'mouse', rows: [
          { keys: ['Muis'], text: 'Rondkijken (klik op het veld, of sleep)' },
          { keys: ['Esc'], text: 'Eerste Esc laat de muis los, een tweede sluit deze lijst' },
        ],
      },
      {
        title: 'Zoeker', rows: [
          { keys: ['Klik', 'Spatie', 'Enter', 'J'], text: 'Voorwerp aantikken' },
          { keys: ['Shift'], text: 'Rennen' },
        ],
      },
      {
        title: 'Verstopper', rows: [
          { keys: [['Q', 'E'], 'X'], text: 'Andere vermomming' },
          { keys: ['1–9'], text: 'Vermomming kiezen' },
          { keys: ['Klik', 'Spatie', 'Enter', 'J'], text: 'Plek van een voorwerp innemen of verlaten' },
          { keys: ['Shift'], text: 'Wiebelen: levert een punt op, maar de zoeker ziet het' },
        ],
      },
      {
        title: 'Touch', device: 'touch', rows: [
          { keys: ['Joystick'], text: 'Lopen' },
          { keys: ['Sleep'], text: 'Rechts op het scherm slepen: rondkijken' },
          { keys: ['TIK'], text: 'Aantikken of plek innemen' },
          { keys: ['VORM'], text: 'Andere vermomming' },
          { keys: ['WIEBEL'], text: 'Wiebelen (zoeker: rennen)' },
        ],
      },
    ],
  },

  dogfight: {
    groups: [
      {
        title: 'Vliegen', rows: [
          { keys: [['W', 'S'], ['↑', '↓']], text: 'Neus omhoog en omlaag' },
          { keys: [['A', 'D'], ['←', '→']], text: 'Sturen' },
        ],
      },
      {
        title: 'Acties', rows: [
          { keys: ACTION, text: 'Schieten' },
          { keys: SECOND, text: 'Rol: ontwijkt kogels' },
          { keys: ['E', 'L', 'R'], text: 'Raket (als je een doel vast hebt)' },
        ],
      },
      {
        title: 'Muis en trackpad', device: 'mouse', rows: [
          { keys: ['Muis'], text: 'Cursor opzij = sturen, omhoog of omlaag = neus' },
          { keys: ['Klik'], text: 'Schieten' },
        ],
      },
      {
        title: 'Touch', device: 'touch', rows: [
          { keys: ['Joystick'], text: 'Sturen en neus' },
          { keys: ['VUUR'], text: 'Schieten' },
          { keys: ['ROL'], text: 'Rol' },
          { keys: ['RAKET'], text: 'Raket' },
        ],
      },
    ],
    tips: ['Er is geen gas: duiken geeft snelheid, klimmen kost snelheid.'],
  },

  brawl: {
    groups: [
      {
        title: 'Bewegen', rows: [
          { keys: [['A', 'D'], ['←', '→']], text: 'Lopen; twee keer tikken = rennen (dash)' },
          { keys: ['Spatie'], text: 'Springen (in de lucht nog eens)' },
          { keys: ['W', '↑'], text: 'Ook springen, tenzij je meteen een aanval erbij drukt' },
          { keys: ['S', '↓'], text: 'Door een plankje zakken; in de lucht: sneller vallen' },
        ],
      },
      {
        title: 'Aanvallen', rows: [
          { keys: ['J', 'Z', 'Enter'], text: 'Aanval: los 1-2-3, met een richting een tilt, in de lucht een luchtaanval' },
          { keys: ['I', 'V'], text: 'Smash in de richting die je vasthoudt; vasthouden = opladen' },
          { keys: ['K', 'X'], text: 'Speciaal: los, opzij, omhoog (je recovery) of omlaag' },
          { keys: ['L', 'C'], text: 'Grijpen; daarna een richting = gooien' },
          { keys: ['Shift'], text: 'Schild; met een richting rollen, omlaag ontwijken, in de lucht wegduiken' },
        ],
      },
      {
        title: "Aanvallen & combo's", rows: [
          { keys: [['J', 'J', 'J']], text: 'Jab-ketting: drie snelle stoten' },
          { keys: [['D', 'D', 'J']], text: 'Rennen en slaan: dash-aanval' },
          { keys: [['Shift', 'J']], text: 'Schild + aanval = grijpen' },
          { keys: [['↑', 'J']], text: 'Omhoog slaan: zet een luchtcombo op' },
          { keys: [['S', 'J']], text: 'Laag slaan; raakt hij, dan kun je er meteen een aanval achteraan doen' },
          { keys: [['J', 'Spatie']], text: 'Raak? Spring meteen verder (jump-cancel) en sla in de lucht door' },
          { keys: [['W', 'K']], text: 'Je weg terug naar het podium (daarna kun je even niets)' },
        ],
      },
      {
        title: 'Geraakt', rows: [
          { keys: [['←', '→', '↑', '↓']], text: 'Stuur bij terwijl je wegvliegt (DI): vlieg minder ver' },
          { keys: [['Shift']], text: 'Vlak voor je neerkomt: opvangen (tech) en meteen weer staan' },
          { keys: [['A', 'D']], text: 'Wild heen en weer als je vastgehouden wordt: sneller los' },
        ],
      },
      {
        title: 'Muis en trackpad', device: 'mouse', rows: [
          { keys: ['Klik'], text: 'Aanval naar de cursor' },
          { keys: ['Klik vasthouden'], text: 'Smash naar de cursor (opladen zolang je vasthoudt)' },
          { keys: ['⌥/Alt + klik'], text: 'Speciaal naar de cursor' },
          { keys: ['Shift + klik'], text: 'Grijpen' },
        ],
      },
      {
        title: 'Vechter kiezen', rows: [
          { keys: [['A', 'D'], ['←', '→']], text: 'Andere vechter' },
          { keys: ['Spatie', 'J', 'Z', 'Enter', 'Klik'], text: 'Klaar' },
        ],
      },
      {
        title: 'Touch', device: 'touch', rows: [
          { keys: ['Joystick'], text: 'Lopen en richten (de richting kiest de aanval)' },
          { keys: ['SPRING'], text: 'Springen' },
          { keys: ['SLA'], text: 'Aanval' },
          { keys: ['SMASH'], text: 'Smash, vasthouden = opladen' },
          { keys: ['TRUC'], text: 'Speciaal' },
          { keys: ['GRIJP'], text: 'Grijpen' },
          { keys: ['SCHILD'], text: 'Schild en ontwijken' },
        ],
      },
    ],
    tips: [
      'Hoe hoger je schade, hoe verder je vliegt. Dezelfde aanval steeds weer doet minder.',
      'Raak je iemand, dan kun je de meeste aanvallen meteen afbreken met een nieuwe aanval, een sprong of een dash.',
      'Training: oefen tegen bots die niet terugslaan, zonder tijd en zonder levens.',
      'Parcours: drie podia na elkaar met dezelfde vechter. Per podium krijgt de top drie 3, 2 en 1 punt; bij gelijke punten wint wie de meeste anderen eraf sloeg. Wie later instapt, eindigt onder wie alles meespeelde.',
    ],
  },
  duel: {
    groups: [
      {
        title: 'Bewegen', rows: [
          { keys: [['A', 'D'], ['←', '→']], text: 'Lopen (achteruit gaat iets langzamer)' },
          { keys: ['S', '↓'], text: 'Bukken' },
          { keys: ['Spatie', 'W', '↑'], text: 'Springen (met een richting: schuin)' },
        ],
      },
      {
        title: 'Klappen', rows: [
          { keys: ['J', 'Z', 'Enter'], text: 'Lichte klap: snel. Gebukt laag, in de sprong van boven' },
          { keys: ['K', 'X'], text: 'Zware klap: een trap. Gebukt een veeg die omver gooit' },
          { keys: ['L', 'C'], text: 'Speciale streek: elke knokker heeft een eigen' },
        ],
      },
      {
        title: 'Verdedigen', rows: [
          { keys: ['Shift'], text: 'Blokkeren (houdt geen lage klappen tegen)' },
          { keys: [['Shift', 'S']], text: 'Gebukt blokkeren (houdt geen sprongklappen tegen)' },
        ],
      },
      {
        title: "Combo's", rows: [
          { keys: [['J', 'K'], ['J', 'L']], text: 'Raakt een lichte klap? Druk meteen K of L erachteraan' },
          { keys: [['J', 'J']], text: 'Of nog een lichte klap, na de eerste' },
        ],
      },
      {
        title: 'Knokker kiezen', rows: [
          { keys: [['A', 'D', 'W', 'S'], ['←', '→', '↑', '↓']], text: 'Andere knokker' },
          { keys: ['J', 'Spatie', 'Klik'], text: 'Klaar' },
        ],
      },
      {
        title: 'Touch', device: 'touch', rows: [
          { keys: ['Tik'], text: 'Knokker kiezen; nog eens tikken (of op KLAAR) = klaar' },
          { keys: ['Joystick'], text: 'Lopen; omlaag bukken, omhoog springen' },
          { keys: ['LICHT'], text: 'Lichte klap' },
          { keys: ['ZWAAR'], text: 'Zware klap' },
          { keys: ['STREEK'], text: 'Speciale streek' },
          { keys: ['SPRING'], text: 'Springen' },
          { keys: ['BLOK'], text: 'Blokkeren (met de joystick omlaag: gebukt)' },
        ],
      },
    ],
    tips: [
      'Een ronde wint wie de levensbalk van de ander leegslaat, of wie het meeste leven over heeft als de tijd op is.',
      'De streken: Ringo gooit een ring, Kees stormt door klappen heen, Zwier draait omhoog en is dan onraakbaar, Mirella slaat een klap terug, Gerrit grijpt door je blok, Suus maakt je traag, Goos verschijnt achter je, Oma eet een oliebol tegen schade, Vonk schiet een vuurpijl in een boog en Henk laadt zijn hamer op (vol gaat hij door je blok).',
      'Liggen en opstaan: dan raakt niemand je. Een greep pakt je niet als je net geraakt wordt of een klap blokt.',
    ],
  },
  crypt: {
    groups: [
      {
        title: 'Lopen', rows: [
          { keys: MOVE, text: 'Lopen' },
          { keys: ['Spatie', 'Shift'], text: 'Ontwijken: een korte duik, even raakt niets je' },
        ],
      },
      {
        title: 'Vechten', rows: [
          { keys: ['J', 'Enter'], text: 'Aanvallen (vasthouden mag)' },
          { keys: ['Q', 'K'], text: 'Eerste vaardigheid van je klasse' },
          { keys: ['E', 'L'], text: 'Tweede vaardigheid van je klasse' },
        ],
      },
      {
        title: 'Muis', device: 'mouse', rows: [
          { keys: ['Muis'], text: 'Mikken' },
          { keys: ['Klik'], text: 'Aanvallen' },
          { keys: ['Rechterklik'], text: 'Eerste vaardigheid' },
        ],
      },
      {
        title: 'Touch', device: 'touch', rows: [
          { keys: ['Joystick'], text: 'Lopen; mikken gaat vanzelf' },
          { keys: ['AANVAL'], text: 'Aanvallen (vasthouden mag)' },
          { keys: ['KUNST 1'], text: 'Eerste vaardigheid' },
          { keys: ['KUNST 2'], text: 'Tweede vaardigheid' },
          { keys: ['DUIK'], text: 'Ontwijken' },
          { keys: ['Tik'], text: 'Klasse of verbetering kiezen' },
        ],
      },
    ],
    tips: [
      'Zonder muis of rechter stick mik je vanzelf op het dichtstbijzijnde monster.',
      'Ligt je maat neer? Ga er tweeënhalve seconde naast staan. Liggen jullie allebei, dan is de tocht voorbij.',
      'Een rode kring op de grond betekent: wegwezen. Hoe voller de kring, hoe sneller de klap komt.',
    ],
  },

};

for (const [id, entry] of Object.entries(CONTROLS)) {
  const group = gamepadGroup(id);
  if (group) entry.groups.push(group);
}

// The controls of one game, or null for an unknown id.
export function getControls(gameId) {
  return Object.hasOwn(CONTROLS, gameId) ? CONTROLS[gameId] : null;
}

// The keycap labels of one alternative ('Spatie' → ['Spatie']).
export function keycaps(alternative) {
  return Array.isArray(alternative) ? alternative : [alternative];
}

// A stable text for one alternative, to compare alternatives ('W+A+S+D').
export function altKey(alternative) {
  return keycaps(alternative).join('+');
}
