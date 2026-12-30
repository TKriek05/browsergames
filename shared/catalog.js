// Game catalog: display texts (Dutch) and host-configurable settings per game.
// Player limits come from constants.js so there is a single source of truth.
import { GAME_LIMITS } from './constants.js';

export const BOT_LEVEL_LABELS = { easy: 'Makkelijk', normal: 'Normaal', hard: 'Moeilijk' };

// Settings schema types:
//   select: { options: [{ value, label }], default }
//   toggle: { default: boolean }
const entries = [
  {
    id: 'tag',
    title: 'Neon Tikkertje',
    tagline: 'Tik elkaar af in een neon-arena, met power-ups. Wie het kortst de tikker is, wint.',
    kind: 'realtime',
    phase: 0,
    available: true,
    bots: true,
    controls: 'Pijltjes/WASD, gamepad of joystick',
    settings: [
      {
        key: 'duration',
        label: 'Speelduur',
        type: 'select',
        options: [
          { value: 60, label: '1 minuut' },
          { value: 90, label: '1,5 minuut' },
          { value: 120, label: '2 minuten' },
        ],
        default: 90,
      },
      {
        key: 'arena',
        label: 'Arena',
        type: 'select',
        options: [
          { value: 'pillars', label: 'Pilaren' },
          { value: 'maze', label: 'Doolhofje' },
          { value: 'open', label: 'Open veld' },
        ],
        default: 'pillars',
      },
      { key: 'powerups', label: 'Power-ups (turbo, schild, vriesgolf …)', type: 'toggle', default: true },
    ],
  },

  // --- Phase 1: board games -------------------------------------------------
  {
    id: 'tictactoe', title: 'Boter-kaas-en-eieren', tagline: 'Drie op een rij, de snelste klassieker.',
    kind: 'board', phase: 1, available: true, bots: true, controls: 'Klik of tik op een vak, of pijltjes + Enter',
  },
  {
    id: 'connect4', title: 'Vier op een rij', tagline: 'Laat schijven vallen en maak er vier op een rij.',
    kind: 'board', phase: 1, available: true, bots: true, controls: 'Klik of tik op een kolom, of pijltjes + Enter',
  },
  {
    id: 'checkers', title: 'Dammen', tagline: 'Nederlandse regels op een 10×10 bord.',
    kind: 'board', phase: 1, available: true, bots: true,
    controls: 'Klik je stuk en daarna het doelveld (bij twijfel ook de tussenvelden)',
  },
  {
    id: 'checkers4', title: 'Dammen voor 4', tagline: 'Dammen met z’n vieren op een kruisbord: slaan is verplicht, wie niet meer kan is af.',
    kind: 'board', phase: 7, available: true, bots: true,
    controls: 'Klik je stuk en daarna het doelveld (bij twijfel ook de tussenvelden), of pijltjes + Enter',
  },
  {
    id: 'reversi', title: 'Reversi', tagline: 'Sluit stenen in en draai ze om.',
    kind: 'board', phase: 1, available: true, bots: true, controls: 'Klik of tik op een vak met een stip, of pijltjes + Enter',
  },
  {
    id: 'chess', title: 'Schaken', tagline: 'Volledige regels, met bots in drie niveaus.',
    kind: 'board', phase: 1, available: true, bots: true, controls: 'Klik een stuk en daarna het doelveld, of pijltjes + Enter',
  },
  {
    id: 'ludo', title: 'Erger je niet!', tagline: 'Gooi, loop en sla elkaar terug naar start.',
    kind: 'board', phase: 1, available: true, bots: true, controls: 'Gooi met de knop of spatie, klik daarna een pion',
  },
  {
    id: 'goose', title: 'Ganzenbord', tagline: 'Het oer-Hollandse dobbelspel voor de hele groep.',
    kind: 'board', phase: 1, available: true, bots: true, controls: 'Gooi met de knop of spatie',
  },
  {
    id: 'battleship', title: 'Zeeslag', tagline: 'Verstop je vloot en jaag op die van de ander.',
    kind: 'board', phase: 1, available: true, bots: true, controls: 'Plaats je schepen, klik daarna op het water van de tegenstander',
    settings: [
      { key: 'touching', label: 'Schepen mogen elkaar raken', type: 'toggle', default: false },
      { key: 'extraShot', label: 'Nog een keer schieten bij raak', type: 'toggle', default: true },
    ],
  },

  // --- Phase 2-4 ----------------------------------------------------------------
  {
    id: 'duckshoot',
    title: 'Kwek Kwek Knal',
    tagline: 'Schiet eenden met z’n allen, samen of tegen elkaar.',
    kind: 'realtime',
    phase: 2,
    available: true,
    bots: true,
    controls: 'Muis of tik om te schieten, rechtsklik/R om te herladen. Toetsen: pijltjes + spatie',
    settings: [
      {
        key: 'mode',
        label: 'Spelvorm',
        type: 'select',
        options: [
          { value: 'versus', label: 'Tegen elkaar' },
          { value: 'coop', label: 'Samen (haal het quotum)' },
        ],
        default: 'versus',
      },
      {
        key: 'rounds',
        label: 'Rondes',
        type: 'select',
        options: [
          { value: 3, label: '3 rondes' },
          { value: 5, label: '5 rondes' },
          { value: 7, label: '7 rondes' },
        ],
        default: 5,
      },
    ],
  },
  {
    id: 'tanks',
    title: 'Tank Tumult',
    tagline: 'Tankgevechten in 3D met stuiterende kogels en kratten.',
    kind: 'realtime',
    phase: 3,
    available: true,
    bots: true,
    controls: 'Pijltjes/WASD rijden, muis mikken + klik of spatie schieten. Gamepad: rechter stick mikt',
    settings: [
      {
        key: 'mode',
        label: 'Spelvorm',
        type: 'select',
        options: [
          { value: 'deathmatch', label: 'Op tijd (meeste treffers)' },
          { value: 'rounds', label: 'Laatste tank (3 rondes winnen)' },
        ],
        default: 'deathmatch',
      },
      {
        key: 'duration',
        label: 'Speelduur (op tijd)',
        type: 'select',
        options: [
          { value: 120, label: '2 minuten' },
          { value: 180, label: '3 minuten' },
          { value: 300, label: '5 minuten' },
        ],
        default: 180,
      },
      {
        key: 'arena',
        label: 'Arena',
        type: 'select',
        options: [
          { value: 'kruispunt', label: 'Woestijnkamp' },
          { value: 'doolhof', label: 'Bosdoolhof' },
          { value: 'fort', label: 'Winterfort' },
        ],
        default: 'kruispunt',
      },
    ],
  },
  {
    id: 'kartrace',
    title: 'Turbo Kart GP',
    tagline: 'Kartracen in 3D met drift, sprongen, items en een Grand Prix.',
    kind: 'realtime',
    phase: 4,
    available: true,
    bots: true,
    controls: 'Pijltjes/WASD (omhoog = gas), Shift = driften (in de lucht: trick), E = item. Touch: stuur + knoppen',
    settings: [
      {
        key: 'track',
        label: 'Circuit',
        type: 'select',
        options: [
          { value: 'ring', label: 'Groene Vallei' },
          { value: 'park', label: 'Herfstbos' },
          { value: 'boulevard', label: 'Strandboulevard' },
          { value: 'alpine', label: 'Alpenpas (heuvels)' },
          { value: 'canyon', label: 'Rode Canyon (heuvels)' },
          { value: 'volcano', label: 'Vulkaaneiland (heuvels)' },
          { value: 'harbour', label: 'Havenstad (groot, brug + sprong)' },
          { value: 'jungle', label: 'Jungletempel (groot, waterval + touwbrug)' },
          { value: 'summit', label: 'Sneeuwtop (groot, over zichzelf heen)' },
          { value: 'clouds', label: 'Wolkenpaleis (groot, zonder vangrails!)' },
          { value: 'gp', label: 'Grand Prix: Klassiek (3 races)' },
          { value: 'gphills', label: 'Grand Prix: Heuvels (3 races)' },
          { value: 'gpgroot', label: 'Grand Prix: Groot (4 races)' },
        ],
        default: 'ring',
      },
      {
        key: 'laps',
        label: 'Rondes',
        type: 'select',
        options: [
          { value: 2, label: '2 rondes' },
          { value: 3, label: '3 rondes' },
          { value: 5, label: '5 rondes' },
        ],
        default: 3,
      },
      { key: 'items', label: 'Items', type: 'toggle', default: true },
    ],
  },

  // --- Extras -------------------------------------------------------------------
  {
    id: 'snake', title: 'Slangenstrijd', tagline: 'Battle royale met slangen: blijf het langst over.',
    kind: 'realtime', phase: 5, available: true, bots: true, controls: 'Pijltjes/WASD, gamepad of joystick',
    settings: [
      {
        key: 'rounds', label: 'Rondes', type: 'select',
        options: [{ value: 1, label: '1 ronde' }, { value: 3, label: '3 rondes' }, { value: 5, label: '5 rondes' }],
        default: 3,
      },
    ],
  },
  {
    id: 'paddle', title: 'Paddle Party', tagline: 'Pong met tot vier spelers: elke kant een batje.',
    kind: 'realtime', phase: 5, available: true, bots: true, controls: 'Onder/boven: links-rechts. Links/rechts: omhoog-omlaag',
    settings: [
      {
        key: 'lives', label: 'Levens', type: 'select',
        options: [{ value: 3, label: '3 levens' }, { value: 5, label: '5 levens' }, { value: 7, label: '7 levens' }],
        default: 5,
      },
    ],
  },
  {
    id: 'breakout', title: 'Stenenbreker', tagline: 'Samen de muur kapot kaatsen, drie levels.',
    kind: 'realtime', phase: 5, available: true, bots: true, controls: 'Pijltjes, muis of joystick. Spatie/klik = bal afschieten',
  },
  {
    id: 'bomber', title: 'Boemstad', tagline: 'Leg bommen, blaas muren op, blijf overeind. Vijf maps, in 3D.',
    kind: 'realtime', phase: 5, available: true, bots: true, controls: 'Pijltjes/WASD lopen, spatie of BOM om een bom te leggen',
    settings: [
      {
        key: 'map', label: 'Map', type: 'select',
        options: [
          { value: 'stad', label: 'Dorpsplein' },
          { value: 'park', label: 'Stadspark' },
          { value: 'haven', label: 'Haven' },
          { value: 'kasteel', label: 'Kasteel' },
          { value: 'winter', label: 'Winterdorp' },
          { value: 'wissel', label: 'Elke ronde een andere' },
        ],
        default: 'stad',
      },
      {
        key: 'wins', label: 'Winnen bij', type: 'select',
        options: [{ value: 1, label: '1 ronde' }, { value: 2, label: '2 rondes' }, { value: 3, label: '3 rondes' }],
        default: 2,
      },
    ],
  },
  {
    id: 'ghosts', title: 'Spookjesdoolhof', tagline: 'Eet stipjes en ontloop de spoken, samen.',
    kind: 'realtime', phase: 5, available: true, bots: true, controls: 'Pijltjes/WASD, gamepad of joystick',
  },
  {
    id: 'blocks', title: 'Blokval', tagline: 'Vallende blokken, versus met rommelrijen.',
    kind: 'realtime', phase: 5, available: true, bots: true,
    controls: 'Links/rechts, omhoog = draaien, omlaag = sneller, spatie = laten vallen',
  },
  {
    id: 'minigolf', title: 'Minigolf', tagline: 'Negen holes in een zonnig park, in 3D.',
    kind: 'realtime', phase: 5, available: true, bots: true, controls: 'Sleep terug en laat los om te slaan, of pijltjes + spatie',
    settings: [
      {
        key: 'holes', label: 'Aantal holes', type: 'select',
        options: [{ value: 3, label: '3 holes' }, { value: 6, label: '6 holes' }, { value: 9, label: '9 holes' }],
        default: 6,
      },
    ],
  },
  {
    id: 'memory', title: 'Onthoud ’m', tagline: 'Draai kaartjes om en vind de paren.',
    kind: 'board', phase: 5, available: true, bots: true, controls: 'Klik of tik op een kaart, of pijltjes + Enter',
    settings: [
      {
        key: 'size', label: 'Aantal kaarten', type: 'select',
        options: [{ value: 'klein', label: '16 (4×4)' }, { value: 'normaal', label: '24 (6×4)' }, { value: 'groot', label: '36 (6×6)' }],
        default: 'normaal',
      },
    ],
  },
  {
    id: 'mines', title: 'Mijnenveger', tagline: 'Samen tegelijk het veld veilig vegen.',
    kind: 'board', phase: 5, available: true, bots: true,
    controls: 'Klik = vegen, rechtsklik of lang drukken = vlag. Toetsen: pijltjes, Enter, F',
    settings: [
      {
        key: 'size', label: 'Veld', type: 'select',
        options: [{ value: 'klein', label: 'Klein (9×9, 10 mijnen)' }, { value: 'middel', label: 'Middel (16×12, 32 mijnen)' }, { value: 'groot', label: 'Groot (24×14, 62 mijnen)' }],
        default: 'middel',
      },
      {
        key: 'lives', label: 'Levens', type: 'select',
        options: [{ value: 1, label: '1 leven' }, { value: 3, label: '3 levens' }, { value: 5, label: '5 levens' }],
        default: 3,
      },
    ],
  },
  {
    id: 'invaders', title: 'Ruimtegolf', tagline: 'Houd de aanvallende golven samen tegen.',
    kind: 'realtime', phase: 5, available: true, bots: true, controls: 'Links/rechts bewegen, spatie of VUUR schieten',
    settings: [
      {
        key: 'waves', label: 'Golven', type: 'select',
        options: [{ value: 3, label: '3 golven' }, { value: 5, label: '5 golven' }, { value: 0, label: 'Eindeloos' }],
        default: 5,
      },
    ],
  },
  {
    id: 'rocks', title: 'Rotsregen', tagline: 'Schiet de ruimterotsen aan gruzelementen.',
    kind: 'realtime', phase: 5, available: true, bots: true, controls: 'Links/rechts draaien, omhoog = gas, spatie = vuur',
    settings: [
      {
        key: 'mode', label: 'Spelvorm', type: 'select',
        options: [{ value: 'coop', label: 'Samen' }, { value: 'versus', label: 'Tegen elkaar' }],
        default: 'coop',
      },
      {
        key: 'lives', label: 'Levens', type: 'select',
        options: [{ value: 1, label: '1 leven' }, { value: 3, label: '3 levens' }, { value: 5, label: '5 levens' }],
        default: 3,
      },
    ],
  },

  // --- Party update ---------------------------------------------------------------
  {
    id: 'paintball', title: 'Spetterveld', tagline: 'Paintball in 3D: klim op kisten, loop gebouwen in en spetter je vrienden onder de verf.',
    kind: 'realtime', phase: 6, available: true, bots: true,
    controls: 'Klik om te richten met de muis (ook omhoog/omlaag), WASD lopen, spatie springen, Shift bukken/liggen (C bukken, Z liggen), klik = schieten, R = herladen. Toetsen: pijltjes draaien, T/G omhoog/omlaag kijken, F schiet',
    settings: [
      {
        key: 'duration', label: 'Speelduur', type: 'select',
        options: [{ value: 120, label: '2 minuten' }, { value: 180, label: '3 minuten' }, { value: 300, label: '5 minuten' }],
        default: 180,
      },
      {
        key: 'arena', label: 'Veld', type: 'select',
        options: [
          { value: 'bouw', label: 'Bouwplaats (groot, met verdieping)' }, { value: 'western', label: 'Westernstad (groot, gebouwen)' },
          { value: 'kasteel', label: 'Kasteelruïne (groot, torens en muren)' },
          { value: 'haven', label: 'Containerhaven' }, { value: 'avond', label: 'Avondveld' }, { value: 'opblaas', label: 'Opblaasveld' },
          { value: 'bos', label: 'Bosveld' }, { value: 'erf', label: 'Boerenerf' },
        ],
        default: 'bouw',
      },
      { key: 'powerups', label: 'Power-ups (snelvuur, hagel, pantser …)', type: 'toggle', default: true },
    ],
  },
  {
    id: 'pesten', title: 'Pesten', tagline: 'Het kaartspel met pestkaarten: wie is als eerste door zijn kaarten heen?',
    kind: 'board', phase: 6, available: true, bots: true,
    controls: 'Klik een kaart om te spelen, of pak een kaart van de stapel. Toetsen: pijltjes + Enter',
    settings: [
      {
        key: 'hand', label: 'Kaarten per speler', type: 'select',
        options: [{ value: 7, label: '7 kaarten' }, { value: 5, label: '5 kaarten' }],
        default: 7,
      },
      { key: 'jokers', label: 'Met jokers (+5)', type: 'toggle', default: true },
    ],
  },
  {
    id: 'quiz', title: 'Quizkoorts', tagline: 'Een snelle kennisquiz: goed én snel antwoorden levert de meeste punten.',
    kind: 'quiz', phase: 6, available: true, bots: true,
    controls: 'Klik of tik op een antwoord, of druk op 1 t/m 4 (of A t/m D)',
    settings: [
      {
        key: 'count', label: 'Aantal vragen', type: 'select',
        options: [{ value: 10, label: '10 vragen' }, { value: 15, label: '15 vragen' }, { value: 20, label: '20 vragen' }],
        default: 10,
      },
      {
        key: 'time', label: 'Tijd per vraag', type: 'select',
        options: [{ value: 10, label: '10 seconden' }, { value: 15, label: '15 seconden' }, { value: 20, label: '20 seconden' }],
        default: 15,
      },
      {
        key: 'category', label: 'Onderwerp', type: 'select',
        options: [
          { value: 'alles', label: 'Van alles wat' },
          ...['Nederland', 'Aardrijkskunde', 'Geschiedenis', 'Natuur', 'Wetenschap', 'Sport & spel', 'Taal & cultuur', 'Eten & drinken', 'Techniek']
            .map((c) => ({ value: c, label: c })),
        ],
        default: 'alles',
      },
    ],
  },
  {
    id: 'penguins', title: 'Pinguïnbotsen', tagline: 'Glibber over een smeltende ijsschots en duw de rest het water in. In 3D.',
    kind: 'realtime', phase: 6, available: true, bots: true,
    controls: 'Pijltjes/WASD of joystick glijden, spatie of DUW om te botsen',
    settings: [
      {
        key: 'wins', label: 'Winnen bij', type: 'select',
        options: [{ value: 2, label: '2 rondes' }, { value: 3, label: '3 rondes' }, { value: 5, label: '5 rondes' }],
        default: 3,
      },
      { key: 'powerups', label: 'Power-ups (visje, ijzers, bokshandschoen …)', type: 'toggle', default: true },
    ],
  },
  {
    id: 'artillery', title: 'Knalkanon', tagline: 'Om de beurt schieten over de heuvels: let op de wind en blaas kraters.',
    kind: 'board', phase: 6, available: true, bots: true,
    controls: 'Sleep vanaf je kanon om te richten of gebruik ←/→ (hoek) en ↑/↓ (kracht). A/D rijden, 1-3 wapen, spatie = vuur',
    settings: [
      {
        key: 'rounds', label: 'Winnen bij', type: 'select',
        options: [{ value: 1, label: '1 ronde' }, { value: 2, label: '2 rondes' }, { value: 3, label: '3 rondes' }],
        default: 1,
      },
      {
        key: 'landscape', label: 'Landschap', type: 'select',
        options: [
          { value: 'mix', label: 'Afwisselend' }, { value: 'gras', label: 'Groene heuvels' },
          { value: 'woestijn', label: 'Woestijn' }, { value: 'sneeuw', label: 'Sneeuwbergen' },
        ],
        default: 'mix',
      },
    ],
  },
  {
    id: 'fish', title: 'Hapvis', tagline: 'Eet plankton en kleinere vissen, en zwem weg van de grote.',
    kind: 'realtime', phase: 6, available: true, bots: true,
    controls: 'Pijltjes/WASD, joystick of muis om te zwemmen, spatie of HAP voor een sprintje',
    settings: [
      {
        key: 'duration', label: 'Speelduur', type: 'select',
        options: [{ value: 120, label: '2 minuten' }, { value: 180, label: '3 minuten' }, { value: 300, label: '5 minuten' }],
        default: 180,
      },
      { key: 'powerups', label: 'Power-ups (turbo, stekels, magneet …)', type: 'toggle', default: true },
    ],
  },
  {
    id: 'kladder', title: 'Kladderkoning', tagline: 'Verfbattle: rol zoveel mogelijk van het doek in jouw kleur. Duw = spetter!',
    kind: 'realtime', phase: 7, available: true, bots: true,
    controls: 'Pijltjes/WASD of joystick om te rollen, spatie of DUW voor een spetterstoot',
    settings: [
      {
        key: 'duration', label: 'Speelduur', type: 'select',
        options: [{ value: 90, label: '1,5 minuut' }, { value: 120, label: '2 minuten' }, { value: 180, label: '3 minuten' }],
        default: 120,
      },
      {
        key: 'map', label: 'Doek', type: 'select',
        options: [{ value: 'atelier', label: 'Atelier' }, { value: 'open', label: 'Leeg doek' }, { value: 'doolhof', label: 'Doolhof' }],
        default: 'atelier',
      },
      { key: 'powerups', label: 'Power-ups (brede roller, turbo, verfbom)', type: 'toggle', default: true },
    ],
  },
  {
    id: 'archery', title: 'Raak de Roos', tagline: 'Boogschieten in 3D: let op de wind en de afstand, en schiet in de roos.',
    kind: 'realtime', phase: 7, available: true, bots: true,
    controls: 'Richt met de muis (of pijltjes), houd ingedrukt om te spannen en laat los om te schieten (of spatie)',
    settings: [
      {
        key: 'ends', label: 'Rondes', type: 'select',
        options: [{ value: 3, label: '3 rondes' }, { value: 5, label: '5 rondes' }, { value: 8, label: '8 rondes' }],
        default: 5,
      },
      {
        key: 'wind', label: 'Wind', type: 'select',
        options: [{ value: 'uit', label: 'Geen wind' }, { value: 'licht', label: 'Licht' }, { value: 'normaal', label: 'Normaal' }, { value: 'sterk', label: 'Sterk' }],
        default: 'normaal',
      },
      {
        key: 'moving', label: 'Bewegend doel', type: 'select',
        options: [{ value: 'uit', label: 'Nooit' }, { value: 'laatste', label: 'Laatste 2 rondes' }, { value: 'altijd', label: 'Altijd' }],
        default: 'laatste',
      },
    ],
  },
  {
    id: 'tumble', title: 'Tuimelrace', tagline: 'Hindernisbaan in 3D: ren, spring en duw je langs hamers, draaiende balken, gladde ijsvloeren en trampolines.',
    kind: 'realtime', phase: 9, available: true, bots: true,
    controls: 'Pijltjes/WASD rennen, spatie springen, Shift duwen, Q/E of slepen met de rechtermuisknop = camera draaien, V = door je eigen ogen. Muis: wijs waar je heen rent, klik = springen, klik op iemand vlakbij = duwen',
    settings: [
      {
        key: 'course', label: 'Banen', type: 'select',
        options: [
          { value: 'tour', label: 'Drie willekeurige na elkaar' },
          { value: 'alles', label: 'Alle banen na elkaar' },
          { value: 'fabriek', label: 'Speelgoedfabriek' },
          { value: 'kasteel', label: 'Kasteel Kantelburcht' },
          { value: 'wolken', label: 'Wolkenparcours' },
          { value: 'ijs', label: 'Glibbergletsjer' },
          { value: 'jungle', label: 'Junglerunie' },
          { value: 'ruimte', label: 'Sterrenstation' },
          { value: 'snoep', label: 'Snoepsprint' },
          { value: 'piraten', label: 'Piratenbaai' },
          { value: 'vulkaan', label: 'Lavakloof' },
          { value: 'daken', label: 'Dakenrace' },
          { value: 'kermis', label: 'Kermiskolder' },
          { value: 'woestijn', label: 'Zandstormwoestijn' },
          { value: 'koraal', label: 'Koraalkloof' },
          { value: 'klok', label: 'De Grote Klok' },
          { value: 'boeken', label: 'Boekenberg' },
          { value: 'polder', label: 'Poldermarathon' },
        ],
        default: 'tour',
      },
      {
        key: 'limit', label: 'Tijd per baan', type: 'select',
        options: [{ value: 90, label: '1,5 minuut' }, { value: 120, label: '2 minuten' }, { value: 180, label: '3 minuten' }],
        default: 120,
      },
    ],
  },
  {
    id: 'hide', title: 'Verstoppertje', tagline: 'Vermom je als stoel, plant of vaas tussen echte meubels. Eén zoeker, en iedereen zoekt een keer.',
    kind: 'realtime', phase: 9, available: true, bots: true,
    controls: 'WASD lopen, kijken met de muis (klik voor muisbesturing) of de pijltjes, R/F omhoog/omlaag. Zoeker: klik of spatie = aantikken, Shift = rennen. Verstopper: Q/E of 1-9 = vermomming, spatie = plek innemen, Shift = wiebelen',
    settings: [
      {
        key: 'map', label: 'Plek', type: 'select',
        options: [{ value: 'huis', label: 'Het huis' }, { value: 'tuin', label: 'De tuin' }],
        default: 'huis',
      },
      {
        key: 'time', label: 'Zoektijd', type: 'select',
        options: [{ value: 90, label: '1,5 minuut' }, { value: 120, label: '2 minuten' }, { value: 180, label: '3 minuten' }],
        default: 120,
      },
      {
        key: 'hide', label: 'Verstoptijd', type: 'select',
        options: [{ value: 15, label: '15 seconden' }, { value: 20, label: '20 seconden' }, { value: 30, label: '30 seconden' }],
        default: 20,
      },
      {
        key: 'cycles', label: 'Rondes', type: 'select',
        options: [{ value: 1, label: 'Iedereen één keer zoeker' }, { value: 2, label: 'Iedereen twee keer zoeker' }],
        default: 1,
      },
    ],
  },
  {
    id: 'dogfight', title: 'Luchtgevecht', tagline: 'Propellervliegtuigjes boven een eilandengroep: schiet de anderen uit de lucht.',
    kind: 'realtime', phase: 9, available: true, bots: true,
    controls: 'W/S of pijl omhoog/omlaag: neus op en neer, A/D of pijltjes sturen, spatie schieten, Shift rol, E raket. Muis/trackpad: stuur met de cursor (omhoog = klimmen), klik om te schieten',
    settings: [
      {
        key: 'mode', label: 'Spelvorm', type: 'select',
        options: [{ value: 'tijd', label: 'Op tijd (meeste neergehaald)' }, { value: 'kills', label: 'Eerste tot 10' }, { value: 'levens', label: '3 levens' }],
        default: 'tijd',
      },
      {
        key: 'duration', label: 'Speelduur', type: 'select',
        options: [{ value: 120, label: '2 minuten' }, { value: 180, label: '3 minuten' }, { value: 300, label: '5 minuten' }],
        default: 180,
      },
      {
        key: 'islands', label: 'Eilanden', type: 'select',
        options: [{ value: 'weinig', label: 'Weinig' }, { value: 'normaal', label: 'Normaal' }, { value: 'veel', label: 'Veel' }],
        default: 'normaal',
      },
    ],
  },
  {
    id: 'brawl', title: 'Rammelrand', tagline: 'Zes vechters van de rommelplank slaan elkaar eraf. Combo\'s, smashes, grijpen en gooien: hoe meer schade, hoe verder je vliegt.',
    kind: 'realtime', phase: 9, available: true, bots: true,
    controls: 'A/D of pijltjes lopen (2× tikken = sprinten), spatie springen (W/↑ ook), S door een plankje of snel vallen. J aanval (met richting: tilt, in de lucht: luchtaanval, 3× = combo), I smash (vasthouden = opladen), K speciale aanval (↑K = terug omhoog), L of Shift+J grijpen, daarna richting = gooien. Shift schild, met richting rollen, ↓ ontwijken, in de lucht uitwijken; vlak voor de grond = opvangen. Muis/trackpad: klik = aanval naar de cursor, vasthouden = smash, ⌥/Alt+klik = speciaal, Shift+klik = grijpen. H = lijst met alle aanvallen',
    settings: [
      {
        key: 'stage', label: 'Podium', type: 'select', showIf: { mode: ['levens', 'tijd', 'training'] },
        options: [
          { value: 'wissel', label: 'Verrassing' },
          { value: 'zolder', label: 'Zolderplank (hanglamp)' },
          { value: 'werkbank', label: 'Werkbank (stempels)' },
          { value: 'dakgoot', label: 'Dakgoot (regenwater)' },
          { value: 'vensterbank', label: 'Vensterbank (windvlagen)' },
          { value: 'speelkist', label: 'Speelgoedkist (opwindtrein)' },
        ],
        default: 'wissel',
      },
      {
        key: 'mode', label: 'Spelvorm', type: 'select',
        options: [
          { value: 'levens', label: 'Levens (laatste blijft over)' },
          { value: 'tijd', label: 'Op tijd (meeste punten)' },
          { value: 'parcours', label: 'Parcours (3 podia na elkaar)' },
          { value: 'training', label: 'Training (bots slaan niet terug)' },
        ],
        default: 'levens',
      },
      {
        key: 'course', label: 'Parcours', type: 'select', showIf: { mode: ['parcours'] },
        options: [
          { value: 'huiskamer', label: 'Huiskamer-trein (vensterbank, zolder, speelkist)' },
          { value: 'klusdag', label: 'Klusdag (werkbank, zolder, dakgoot)' },
          { value: 'noodweer', label: 'Noodweer (dakgoot, vensterbank, werkbank)' },
          { value: 'willekeurig', label: 'Willekeurig (3 verschillende podia)' },
        ],
        default: 'huiskamer',
      },
      {
        key: 'round', label: 'Per podium', type: 'select', showIf: { mode: ['parcours'] },
        options: [
          { value: 'levens1', label: '1 leven' }, { value: 'levens2', label: '2 levens' }, { value: 'levens3', label: '3 levens' },
          { value: 'tijd60', label: '1 minuut' }, { value: 'tijd90', label: '1,5 minuut' },
        ],
        default: 'levens2',
      },
      {
        key: 'lives', label: 'Levens', type: 'select', showIf: { mode: ['levens'] },
        options: [{ value: 2, label: '2 levens' }, { value: 3, label: '3 levens' }, { value: 5, label: '5 levens' }],
        default: 3,
      },
      {
        key: 'duration', label: 'Speelduur (op tijd)', type: 'select', showIf: { mode: ['tijd'] },
        options: [{ value: 120, label: '2 minuten' }, { value: 180, label: '3 minuten' }, { value: 300, label: '5 minuten' }],
        default: 180,
      },
      { key: 'teams', label: 'Teams (rood tegen blauw)', type: 'toggle', default: false, showIf: { mode: ['levens', 'tijd'] } },
      { key: 'items', label: 'Power-ups', type: 'toggle', default: true },
    ],
  },
  {
    id: 'duel', title: 'Kermisknokkers',
    tagline: 'Eén tegen één op het kermisplein. Tien knokkers, elk met een eigen streek. Sla de levensbalk leeg: wie twee rondes wint, wint.',
    kind: 'realtime', phase: 9, available: true, bots: true,
    controls: 'A/D of pijltjes lopen, S/↓ bukken, spatie of W/↑ springen. J lichte klap, K zware klap, L speciale streek, Shift blokkeren (gebukt: tegen lage klappen). H = lijst met alles',
    settings: [
      {
        key: 'wins', label: 'Potje', type: 'select',
        options: [{ value: 2, label: 'Beste van 3 rondes' }, { value: 3, label: 'Beste van 5 rondes' }],
        default: 2,
      },
      {
        key: 'time', label: 'Tijd per ronde', type: 'select',
        options: [{ value: 45, label: '45 seconden' }, { value: 60, label: '1 minuut' }, { value: 90, label: '1,5 minuut' }],
        default: 60,
      },
    ],
  },
  {
    id: 'crypt', title: 'Krochtkruipers',
    tagline: 'Samen een donkere krocht in. Zes klassen, golven monsters, na elke kamer een verbetering, en een baas aan het eind. Elke tocht is anders.',
    kind: 'realtime', phase: 9, available: true, bots: true,
    controls: 'WASD of pijltjes lopen, muis mikken, klik of J aanvallen. Q en E zijn je twee vaardigheden, spatie ontwijken. H = lijst met alles',
    settings: [
      {
        key: 'length', label: 'Tocht', type: 'select',
        options: [{ value: 'kort', label: 'Kort (5 kamers)' }, { value: 'normaal', label: 'Normaal (7 kamers)' }, { value: 'lang', label: 'Lang (10 kamers)' }],
        default: 'normaal',
      },
      {
        key: 'level', label: 'Moeilijkheid', type: 'select',
        options: [{ value: 'makkelijk', label: 'Makkelijk' }, { value: 'normaal', label: 'Normaal' }, { value: 'zwaar', label: 'Zwaar' }],
        default: 'normaal',
      },
    ],
  },
];

// Splitscreen (docs/plan-splitscreen.md): what a game needs when several
// players share one screen. Every game must have an entry (test).
//   'grid'   own camera or own field per player: one pane per local player
//   'shared' one shared field (MVP: also a grid; later one big view)
//   'turn'   turn-based without secret information (MVP: grid)
//   false    secret information per player: cannot start with 2+ players of
//            one screen in a seat (they may watch)
export const SPLIT = Object.freeze({
  tag: 'shared', tictactoe: 'turn', connect4: 'turn', checkers: 'turn', checkers4: 'turn', reversi: 'turn',
  chess: 'turn', ludo: 'turn', goose: 'turn', battleship: false, duckshoot: 'shared', tanks: 'grid',
  kartrace: 'grid', snake: 'shared', paddle: 'shared', breakout: 'shared', bomber: 'shared', ghosts: 'shared',
  blocks: 'grid', minigolf: 'grid', memory: 'turn', mines: 'grid', invaders: 'shared', rocks: 'shared',
  paintball: 'grid', pesten: false, quiz: false, penguins: 'shared', artillery: 'turn', fish: 'grid',
  kladder: 'shared', archery: 'grid', tumble: 'grid', hide: false, dogfight: 'grid', brawl: 'shared',
  duel: 'shared', crypt: 'shared',
});

// Games tested in splitscreen for the MVP; the others start with a small note.
export const SPLIT_TESTED = Object.freeze([
  'kartrace', 'tumble', 'brawl', 'duel', 'crypt', 'bomber', 'snake', 'paddle', 'tag', 'penguins', 'fish', 'blocks',
]);

// Fill in limits + defaults so consumers can rely on every field existing.
export const CATALOG = Object.freeze(
  Object.fromEntries(
    entries.map((e) => {
      const limits = GAME_LIMITS[e.id];
      if (!limits) throw new Error(`Missing GAME_LIMITS entry for ${e.id}`);
      if (!Object.hasOwn(SPLIT, e.id)) throw new Error(`Missing SPLIT entry for ${e.id}`);
      return [
        e.id,
        Object.freeze({
          available: false,
          bots: false,
          spectators: true,
          controls: '',
          settings: [],
          ...e,
          min: limits.min,
          max: limits.max,
          split: SPLIT[e.id],
        }),
      ];
    }),
  ),
);

export const GAME_IDS = Object.keys(CATALOG);

export function getGame(id) {
  return Object.hasOwn(CATALOG, id) ? CATALOG[id] : null;
}
