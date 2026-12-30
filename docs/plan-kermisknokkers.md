# Plan: Kermisknokkers (game `duel`)

Een 1-tegen-1 vechtgame op een kermisplein. Goedgekeurd idee uit het brein ("vechtgame met ongeveer 10 karakters en
eenvoudige besturing"). Dit document is het plan voor de eerste versie; wat er uiteindelijk in zit staat onderaan.

## Genre-afbakening

| | Rammelrand (`brawl`) | Kermisknokkers (`duel`) |
| --- | --- | --- |
| Spelers | 2–6, iedereen tegen iedereen | precies 2, de rest kijkt mee |
| Podium | platforms, randen, gevaren | één vlak plein met een hek links en rechts |
| Winnen | eraf slaan, levens of punten | levensbalk op nul (KO) of meeste leven als de tijd op is |
| Potje | één ronde | beste van 3 rondes (instelbaar: beste van 5) |
| Aanvallen | tilts, smashes, luchtaanvallen per richting, grijpen | licht, zwaar, gebukt, in de sprong, één speciale aanval |
| Verdedigen | schild, ontwijken, tech | blokkeren (staand of gebukt) |

Geen uitslaan, geen procenten, geen platformranden, geen invoerreeksen (kwartcirkels e.d.): elke speciale aanval zit
onder één knop.

## Hergebruik

De Rammelrand-motor (`shared/physics/brawl*.js`) gaat uit van platforms (`plat`, vallen door plankjes), terugslag die
groeit met schade, recovery, luchtsprongen, schild en grijpen. Een duel heeft daar niets aan, en de motor ombouwen zou
Rammelrand raken. Daarom een **eigen kleine motor** (± 300 regels gedeeld), met hergebruik van de generieke bouwstenen:

- `server/games/arcade.js` (`ArcadeGame`): fases COUNTDOWN/PLAY/ROUND_END/END, `InputQueue` per speler, `eachInput`.
- `public/games/common/arcade.js` (`createArcadeCore`) + `Predictor`: eigen vechter voorspeld, de ander geïnterpoleerd.
- `server/lagcomp.js` (`LagHistory`): treffers tegen de plek waar de aanvaller de ander zag; kijktijd in het `aim`-veld
  van de input (zelfde truc als Luchtgevecht/Rammelrand, eigen kopie van de 6 regels).
- Het idee van Rammelrand om een vechter als **data** te beschrijven (frame data + schaling), maar veel kleiner.
- `core/hudtext.js`, `createFx`, `sfx`, muziekstijl `carnival`.

## Motor

- Wereld in zijaanzicht: x van −9 tot 9 (hekken), vloer y = 0. 30 Hz, posities en snelheden op 1/256 (`q()`), alleen
  `+ - * /` en `Math.fround`; geen toeval in `shared/`.
- **Voorspeld** (gedeeld, `shared/physics/duel.js`): lopen, springen, bukken, blokkeren, aanvallen starten en aflopen,
  invoerbuffer, cancels na een treffer, de speciale beweging (stormloop, opstijger, teleport, opladen).
  De richting waarin je kijkt volgt de tegenstander (`ox` = diens x: op de server de echte, in de voorspelling de laatste
  snapshot).
- **Server beslist**: treffers (hitbox × hurtbox, met lag compensation), blokkeren (hoog/laag), schade, hitstun,
  knockdown, projectielen, genezen, vertragen, tegenaanval, pantser, duwen (lijven overlappen niet), rondes.
  De uitkomst gaat de staat in (`hurt`, `blockHit`, `confirm`), zodat de voorspelling daarna weer klopt.
- Aanvallen: één basisset (licht, zwaar, gebukt licht, gebukt zwaar = laag + knockdown, sprong licht, sprong zwaar =
  hoog) die per karakter geschaald wordt (`reach`, `power`, `speed`), plus één eigen speciale aanval.
- Blokkeren: Shift vasthouden (knop BLOK). Staand blok houdt alles behalve lage aanvallen tegen, gebukt blok alles behalve
  sprongaanvallen (hoog). Een paar speciale aanvallen gaan door het blok heen of doen een beetje schade erdoorheen.
- Combo's: na een treffer of blok mag een lichte aanval meteen overgaan in een zware of de speciale aanval. Schade in
  een combo neemt af (−10 % per treffer, minimaal 50 %).

## De tien karakters (allemaal kermisfiguren, eigen ontwerp)

| id | Naam | Speciaal (L / C) | Unieke eigenschap |
| --- | --- | --- | --- |
| `ringo` | Ringo Ringwerper | werpring | recht, snel projectiel |
| `kees` | Kees Kanonskogel | kanonsprong | stormloop met pantser: raakt hem iets, dan loopt hij door |
| `zwier` | Zwier Zweefmolen | draaimolen | stijgt op, onkwetsbaar bij de start (tegen springers) |
| `mirella` | Madame Mirella | glazen bol | tegenaanval: wie haar dan raakt, krijgt het terug |
| `gerrit` | Gerrit Grijper | grijpklauw | lange greep die door het blok heen gaat |
| `suus` | Suus Suikerspin | plakwolk | traag projectiel dat de ander 3 s vertraagt |
| `goos` | Goos Goochelaar | verdwijntruc | teleport achter de tegenstander |
| `oma` | Oma Oliebol | oliebol eten | geneest zichzelf (lange afkoeltijd, te onderbreken) |
| `vonk` | Vonk Vuurpijl | vuurpijl | boog over je heen, ontploft op de grond (gebied) |
| `henk` | Henk Hamer | hamerslag | vasthouden = opladen; vol geladen gaat hij door het blok |

Daarnaast verschillen ze in snelheid, sprong, bereik, kracht en leven (90–110).

## Spelers en meekijken

`GAME_LIMITS.duel = { min: 2, max: 2 }`. Het kamermodel maakt van iedereen boven de 2 vanzelf een toeschouwer; een
vrije plek vult de host met een bot. Een wachtrij-toernooi past niet in de huidige plekkenlogica (plekken wisselen
tijdens een spel) en is voor later. In een party-lobby met meer mensen kijken de laatste binnenkomers mee (`_fitSeats`);
wie er speelt kiest de host met de gewone rolknoppen.

## Wire-formaat

Geen wijziging aan bestaande berichten, dus **`PROTOCOL_VERSION` blijft gelijk** (een nieuwe game krijgt zijn eigen
snapshot-body; oude clients kennen de game niet en laden via de cache-buster de nieuwe pagina).

- Input: de gewone `INPUT` (knoppen, stick, `aim` = kijktijd).
- Karakter kiezen: JSON-actie `{ pick, ok? }` in het eerste aftellen (zoals Rammelrand).
- Snapshot-body (20 Hz):
  `u8 phase, f32 left, u8 round, u8 n × [u8 slot, u8 flags, u16 ack, u8 fighter, u8 wins, u8 hp,
  i16 x, y, vx, vy (×256, exact), u8 act|face, u8 t, u8 stun, u8 prev, u8 hb, u8 hbt, u8 hit, u8 ch, u8 sl, u16 cd,
  u8 combo]`, daarna `u8 m × [u8 id, u8 slot, u8 kind, i16 x, y, vx, vy]` projectielen. Ongeveer 70 bytes.

## Eerste versie: wel

- 10 karakters, één podium (kermisplein, 2D-vectorstijl op schermresolutie), kiezer in het eerste aftellen.
- Beste van 3/5, rondetijd 45/60/90 s, bots op 3 niveaus.
- Volledige integratie: catalogus, `GAME_LIMITS`, thumbnail, muziek, besturingslijst, touchknoppen, telefoon.
- Balanstool `tools/duel-balance.js` + test die extreme winstpercentages afkeurt.

## Eerste versie: niet

- Wachtrij-toernooi binnen één kamer, meer podia, grepen voor iedereen, supermeter, invoerreeksen, 3D.

## Resultaat eerste versie

Gebouwd zoals hierboven, met deze keuzes onderweg:

- Toetsen: J/Z/Enter licht, K/X zwaar, L/C speciaal, spatie (of W/↑) springen, Shift blokkeren, S/↓ bukken.
  Touch en telefoon: LICHT, ZWAAR, SPECIAAL, SPRING, BLOK plus de joystick (omlaag bukken, omhoog springen).
- Snapshot ± 83 bytes (94 met een projectiel in de lucht), 20 Hz.
- Een greep pakt niemand die net geraakt wordt of een klap blokt (anders kon Gerrit iemand op laten staan en meteen weer
  grijpen); liggen en opstaan zijn onraakbaar.
- `PROTOCOL_VERSION` is niet verhoogd: geen bestaand bericht is veranderd.

### Balans

`node tools/duel-balance.js --games 10 --level <niveau>` (bots tegen elkaar, elk paar 10× per kant = 180 potjes per
knokker). Winstpercentages na het bijstellen:

| Knokker | makkelijk | normaal | moeilijk |
| --- | --- | --- | --- |
| Ringo Ringwerper | 45 % | 49 % | 44 % |
| Kees Kanonskogel | 52 % | 59 % | 55 % |
| Zwier Zweefmolen | 53 % | 44 % | 49 % |
| Madame Mirella | 47 % | 43 % | 55 % |
| Gerrit Grijper | 62 % | 54 % | 56 % |
| Suus Suikerspin | 47 % | 53 % | 48 % |
| Goos Goochelaar | 43 % | 40 % | 48 % |
| Oma Oliebol | 49 % | 54 % | 51 % |
| Vonk Vuurpijl | 39 % | 46 % | 47 % |
| Henk Hamer | 63 % | 57 % | 47 % |

Wat er onderweg is bijgesteld: Gerrit (eerst 94 %: greep trager, korter, minder schade, langere afkoeltijd, geen greep
op wie geraakt wordt of blokt), Mirella (eerst 86 %: korter venster, minder schade), Kees (stormloop korter), Henk
(sneller opladen), projectielen iets sterker, en de bots leerden een greep te ontwijken in plaats van te blokken, niet in
een glazen bol te slaan en als schutter afstand te houden. Bots zijn geen mensen: de echte toets is spelen.
`test/duel-balance.test.js` keurt alles buiten 30–70 % af (hard en normaal, vaste seeds).

### Beelden

Gemaakt met `node tools/duel-browsercheck.js --shots docs/img` (desktop met toetsenbord, telefoon liggend met touch).

![Kiezer op desktop](img/duel-kiezer.png)
![Gevecht op desktop](img/duel-gevecht.png)
![Gevecht op de telefoon](img/duel-gevecht-telefoon.png)
