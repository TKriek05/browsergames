# Plan: beter op de telefoon

Status: **goedgekeurd** (1 januari 2027, alle acht aanbevelingen in §9 akkoord). **M1 gebouwd** (branch `ai/m1-afstand`,
zie §10 voor wat anders uitviel dan hieronder staat). De rest is nog plan.

Twee wensen van Timon:

1. **Elke game goed en makkelijk speelbaar op de telefoon zelf.** De telefoon is dan het scherm én de besturing (touch).
2. **Met de telefoon als controller de avond regelen.** De tv (of laptop aan de tv) toont het spel; met je telefoon kies
   je een game, zet je instellingen, voeg je bots toe en start je, zonder toetsenbord of muis.

Dit plan bouwt op `docs/plan-telefooncontroller.md` (PR #7 en #8), `docs/plan-splitscreen.md` (PR #16), de huisstijl
`docs/ontwerp-ui/README.md` (PR #19) en de speelavondtest op `ai/sp-samen`.

---

## 1. Huidige stand

### 1.1 Wat er al is

- **Touch in elke game.** Elke game met `Input` heeft touchknoppen uit `shared/pads.js`; Kart en Luchtgevecht zetten ze
  als boog in de duimhoek (`touch: 'arc'`). Bordspellen zijn tikken op het bord. Kermisknokkers en Krochtkruipers zijn
  met touch ontworpen (duimblok, inzoomen).
- **Telefoon als controller in elke game** (`/pad`): stick, tweede stick of kijkvlak, trackpad met pijltje, Quizkoorts-knoppen.
  In de lobby doet de telefoon **niets**: "In de lobby: kijk naar het scherm" (`public/js/pad.js`, besluit uit PR #7).
- **Controller in de lobby.** `public/js/gamepad-nav.js` verplaatst met een echte controller de focus door hub, lobby,
  dialogen en menu's, en drukt gewone knoppen in. Alles wat met het toetsenbord kan, kan daarmee ook.
- **Lobbyrechten** zitten op de server: `Room.handle(player, msg)` controleert `player.id === this.hostId` voor
  instellingen, bots, game wisselen, party-modus en start. `checkCanStart` staat gedeeld in `shared/lobbyrules.js`.

### 1.2 De speelavondtest staat niet op `main`

`ai/sp-samen` heeft 32 commits met telefoonreparaties en een testharnas (`tools/speelavond.js`, `tools/speelavond/`,
`test/phone-layout.test.js`, `test/artillery-panel.test.js`, `test/touch-hints.test.js`). De branch is afgetakt van
PR #2 (december) en **nooit gemerged**. Sindsdien kwamen PR #3 tot en met #19 binnen, waaronder een nieuwe Rammelrand,
de besturingslijst, Kermisknokkers, Krochtkruipers, 16 Tuimelrace-banen, splitscreen en de kaartjeskraam (die lobby,
uitslag, spelbalk en `board.css` opnieuw opbouwde). Samenvoegen geeft veel conflicten; zie §7, fase T1.

Gevolg: alles wat in de rapporten "opgelost" heet, is op `main` nog open, behalve wat PR #19 toevallig ook oploste (de
spelbalk en de uitslag zijn nieuw, dus A1–A3 uit de rapporten moeten opnieuw gemeten worden).

### 1.3 Per game: speelbaar op de telefoon als scherm

Bron: de speelavondrapporten van 23 december (`docs/speelavond/rapport-*.md` op `ai/sp-samen`), gemeten vóór de
reparaties, dus de stand van `main` voor zover PR #3–#19 er niets aan veranderde. **Ja** = een hele avond mee te spelen,
**half** = speelbaar maar hinderlijk, **nee** = iets blokkeert (knop onbereikbaar, bediening werkt niet). "Opnieuw meten"
= de game of het scherm eromheen is sindsdien zo veranderd dat de meting niet meer geldt.

Algemeen voor alle actiegames staand (A7): het veld is 390 × 219 px met teksten van 5 tot 7 px en de rest van het scherm
is leeg. Daarom staat staand bij vrijwel elke actiegame op **half**.

**Bord, kaart en quiz**

| Game | Liggend | Staand | Reden |
| --- | --- | --- | --- |
| Boter-kaas-en-eieren | half | ja | Liggend zakt het paneel onder het bord; bord ± 200 × 140 px |
| Vier op een rij | half | ja | Idem |
| Dammen | half | ja | Idem; vaknummers 5 px |
| Dammen voor 4 | nee | nee | Bij 4 spelers staan beurt en *Nog een potje* onder de rand; vakken 21–25 px |
| Reversi | half | ja | Bord liggend klein; randletters 6–8 px |
| Schaken | half | ja | Idem |
| Erger je niet! | nee | nee | *Gooi!* half onder de rand bij 4 spelers |
| Ganzenbord | nee | nee | *Gooi!* (de enige actie) onder de rand bij 4–6 spelers |
| Zeeslag | half | half | Vakken 17 (liggend) tot 24 px, een tik schiet meteen; *Klaar* liggend onder de rand |
| Onthoud ’m | half | nee bij 4+ | Paneel duwt *Nog een potje* weg; kaarten 29 px bij 36 stuks |
| Mijnenveger | nee | nee | Vakjes 17 px, paneel, lang drukken zet op Android twee keer een vlag |
| Pesten | nee | nee | Namen en aantallen 5–6 px, paneel, bord verspringt onder je vinger |
| Quizkoorts | ja | nee | Staand 390 × 219 px, antwoorden 7,7 px, knoppen 30 px hoog |

**Arcade**

| Game | Liggend | Staand | Reden |
| --- | --- | --- | --- |
| Slangenstrijd | ja | half | A7 |
| Paddle Party | ja | half | A7 |
| Stenenbreker | half | half | Uitleg zegt "tik" maar links tikken pakt de joystick; schieten = *START* |
| Boemstad | ja | half | HUD 6,9 px staand, uitleg noemt toetsen, brede naam door de score |
| Spookjesdoolhof | half | half | Namen na zes tekens afgekapt (iedereen heet "Speler") |
| Blokval | ja | half | Staand is je eigen bord 100 px breed |
| Minigolf | ja | half | HUD 6,9 px, uitleg "PIJLTJES + SPATIE" |
| Ruimtegolf | ja | half | A7 |
| Rotsregen | ja | half | Scorebalk krap bij 5 levens, wie af is verliest zijn kleur |
| Raak de Roos | half | half | Pijlscores 4–6 px, ook liggend |
| Knalkanon | nee | nee | Schuifbalkjes *Hoek*/*Kracht* springen één keer en staan dan stil; *Vuur!* onder de rand bij 6 spelers |

**Actie en 3D**

| Game | Liggend | Staand | Reden |
| --- | --- | --- | --- |
| Neon Tikkertje | ja | half | A7 |
| Kwek Kwek Knal | half | half | Doortikken aan het eind raakt een knop in de lobby (A2) |
| Tank Tumult | ja | half | A7 |
| Turbo Kart GP | ja | half | Knoppen lagen liggend over het beeld; sinds `touch: 'arc'` anders, opnieuw meten |
| Spetterveld | half | half | Knoppen over de munitie, uitleg "R = HERLADEN" |
| Pinguïnbotsen | ja | half | A7 |
| Hapvis | ja | half | A7 |
| Kladderkoning | ja | half | A7 |
| Tuimelrace | half | half | Uitleg met toetsen; via touch nooit tot de finish getest; camera en first person (PR #13) opnieuw meten |
| Verstoppertje | half | half | Uitleg "WASD = duwtje, Shift = wiebel", knoppen over het beeld |
| Luchtgevecht | half | half | Knoppen over de radar, uitleg met Shift en E; opnieuw meten (`touch: 'arc'`) |
| Rammelrand | opnieuw meten | half | In december blokkeerde een paneel *Ik ben klaar*; game en uitslag zijn sindsdien helemaal nieuw |
| Kermisknokkers | opnieuw meten | opnieuw meten | Niet in de speelavondtest; `tools/duel-browsercheck.js` test één telefoonpagina |
| Krochtkruipers | opnieuw meten | opnieuw meten | Niet in de speelavondtest; `tools/crypt-browsercheck.js` test één telefoonpagina |

**Nergens getest:** een echte telefoon. Alles hierboven is headless Chromium. Wat alleen Timon kan controleren staat in
`RAPPORT.md` op `ai/sp-samen` (Safari met adresbalk, twee duimen tegelijk, lang drukken, vloeiendheid van 3D).

### 1.4 De telefoon als controller: gaten

| Gat | Gevolg voor de tv-avond |
| --- | --- |
| Telefoon doet niets in de lobby | Game kiezen, instellingen, bots en start kan alleen op het scherm zelf: toetsenbord, muis of een echte controller |
| Geen *Klaar* of stemmen vanaf de telefoon | Elke speler moet naar het scherm lopen of het scherm moet het voor hem doen |
| Koppelen kan alleen als speler in een kamer | Op een tv zonder toetsenbord moet iemand eerst een kamer maken (hub) |
| Tijdens het spel geen *Terug naar lobby* op de telefoon | Bewust zo (`data-pad="no"`), maar op een tv mis je hem |
| Splitscreen-gasten kunnen alleen op het scherm worden toegevoegd | Idem |
| Focus op de tv is gemaakt voor een laptop op 60 cm | Een focusring van 3 px zie je op 3 meter slecht |

---

## 2. Deel 1: elke game speelbaar op de telefoon als scherm

### 2.1 Aanpak

1. **Meetlat eerst.** Het harnas van `ai/sp-samen` naar `main` halen en op alle 38 games draaien, met Kermisknokkers en
   Krochtkruipers erbij. Dan weten we wat PR #19 al oploste. De rapporten zijn het vertrekpunt, niet de waarheid.
2. **Reparaties opnieuw toepassen, niet mergen.** Per groep (bord, arcade, actie) de commits van `ai/sp-samen` als
   voorbeeld nemen en op de nieuwe lobby, spelbalk en `board.css` opnieuw maken. Cherry-picken waar het schoon gaat
   (Knalkanon-paneel, Mijnenveger lang drukken, Kladderkoning komma, namen in Spookjesdoolhof en Blokval, HUD-teksten).
3. **Staand spelen voor actiegames** (het grootste gat dat nog niemand bouwde): zie 2.2.
4. **Restpunten per game** die de rapporten als voorstel lieten liggen: zie 2.3.

### 2.2 Staand spelen: de "zakspel-indeling"

Staand is nu 60 % van het scherm leeg en liggen de knoppen over het veld. Voorstel, gekozen per soort game:

| Soort | Staand op een telefoon | Games |
| --- | --- | --- |
| **2D met vast veld** | Veld bovenaan op volle breedte, HUD-balk (namen, scores) direct eronder in gewone tekst, stick en knoppen in het vrije onderste deel. Niets meer over het veld. Zoals een zakspelcomputer. | Tikkertje, Slangenstrijd, Paddle Party, Stenenbreker, Spookjesdoolhof, Ruimtegolf, Rotsregen, Hapvis, Kladderkoning, Kwek Kwek Knal, Kermisknokkers, Krochtkruipers |
| **3D met vrije camera** | Canvas volgt de verhouding van het vrije deel (hoger beeld = ruimere verticale kijkhoek), knoppen eronder. De wereld en de server veranderen niet: alleen `r.camera()` en de HUD-ankers. | Kart, Tank Tumult, Boemstad, Minigolf, Pinguïnbotsen, Tuimelrace, Rammelrand, Raak de Roos |
| **Twin-stick 3D** | Zakspel-indeling werkt, maar liggend blijft beter (twee duimen, kijken). Eenmalige tip "Draai je telefoon" plus een knop *Volledig scherm* (Android zet dan liggend vast). | Spetterveld, Verstoppertje, Luchtgevecht |
| **Eigen staande indeling** | Al gebouwd op `ai/sp-samen`, opnieuw toepassen. | Quizkoorts, Pesten, Ganzenbord, Onthoud ’m, Mijnenveger, Zeeslag |
| **Blokval** | Eigen bord groot, tegenstanders als smalle strook eronder (voorstel uit het rapport). | Blokval |

Bouwstenen, zodat het niet 30 keer apart gebeurt:

- `public/js/core/phone-frame.js` (nieuw, puur en getest): rekent uit de schermmaat, `meta.width/height`, de stand en
  `PADS[id]` uit waar veld, HUD-balk en touchknoppen komen. `gamehost.js` gebruikt het; games merken er niets van behalve
  een andere `view`-maat. Alleen bij `pointer: coarse` (een laptop met aanraakscherm houdt de gewone indeling).
- `meta.phone` per client: `'frame'` (2D, zakspel), `'fill'` (3D, canvas volgt de verhouding), `'landscape'` (tip +
  volledig scherm) of `'own'` (de game regelt het zelf). Een test eist een waarde voor elke game, zoals `PADS`.
- **Minimale tekstgrootte:** `drawText` (`core/hudtext.js`) krijgt een ondergrens in CSS-pixels (9 px). Het harnas meldt
  nu al `canvastekst-klein`; daar komt een test bij met een nep-canvas die de kleinste tekst per game meet.
- Touchknoppen blijven uit `shared/pads.js` en `pad-layout.js` (ergonomie al getest); in de zakspel-indeling is de
  onderste helft het "telefoonvlak", dus `padLayout` kan zonder aanpassing worden hergebruikt met een kleinere hoogte.

### 2.3 Restpunten per game

| Game | Wat | Waarom |
| --- | --- | --- |
| Dammen, Dammen voor 4 | Tik net naast een schijf springt naar de dichtstbijzijnde speelbare schijf | Vakken 21–25 px zijn met een vinger te krap |
| Zeeslag | Op touch eerst richten (vak licht op), tweede tik = schieten | Een mistik kost een beurt |
| Pesten | Hand van meer dan ± 12 kaarten staand in twee rijen | Kaarten worden anders te smal |
| Tuimelrace | Touch-uitspeeltest in het harnas met een bot die de touchknoppen bedient | Nu nooit tot de finish via touch getest |
| Alle games | Uitleg in beeld noemt op touch de knoppen, niet de toetsen (`test/touch-hints.test.js` van `ai/sp-samen`) | 14+ games noemden toetsen |
| Alle games | Na het eindsignaal 600 ms geen tik doorlaten naar de lobby (`ai/sp-samen`, A2) | Doortikken raakte *Ik ben klaar* of een dialoog |

---

## 3. Deel 2: de telefoon regelt de avond

### 3.1 Twee lagen

Er zijn twee manieren, en ze vullen elkaar aan. Ik stel voor ze allebei te bouwen, in deze volgorde:

**A. Afstandsbediening** (klein, eerst). De telefoon toont in de lobby een kruis (omhoog/omlaag/links/rechts), *OK*,
*Terug* en *Menu*. Die gaan als gewone `PAD_IN`-knoppen naar de laptop, en `gamepad-nav.js` behandelt de telefoon als een
extra controller. De focus beweegt over de tv, *OK* drukt de knop in. Alles wat met een controller kan (lobby, dialogen,
party, uitslag, splitscreen-blok) werkt dan meteen, ook schermen die later komen. De rechten zijn vanzelf die van de
laptop: de server ziet een gewone klik van de laptop.

**B. Menu op de telefoon** (groter, daarna). De telefoon toont zelf de gamekiezer, de instellingen, de spelers en een
startknop, en stuurt opdrachten naar de server. Sneller dan 38 tegels met een kruis aflopen, en leesbaar in je hand in
plaats van op 3 meter. Vraagt wel nieuwe berichten en een rechtencheck (§3.4).

Waarom niet alleen A: 38 games met een kruis is traag en op de tv lees je instellingen slecht. Waarom niet alleen B:
A kost bijna niets, werkt ook voor dialogen en toekomstige schermen, en is de terugvaloptie als het menu iets niet kent.

### 3.2 Schermen op de telefoon (B)

De telefoon blijft een eigen lichte pagina (`/pad`), in de kaartjeskraam: groen hout, papier voor wat gekozen is, één
rode knop per scherm, fiches voor spelers, labels in puntjes. **Nooit de kamercode, nooit spelinhoud.**

| Scherm | Wie | Inhoud |
| --- | --- | --- |
| **Lobby (start)** | iedereen | Bovenaan je fiche en naam. Papieren kaartje met het gekozen spel (thumbnail uit `thumbs.js`, naam, aantal spelers). Host: knoppen *Ander spel*, *Instellingen*, *Spelers en bots*, *Modus*. Iedereen: *Afstandsbediening* (laag A), reacties. Vast onderaan de **startbalk** op papier: de reden uit `checkCanStart` en de rode knop: *Start* (host) of *Ik ben klaar* (gast). |
| **Gamekiezer** | host (in `free`); iedereen stemt in `vote` | Het spelrek van de hub: filters met aantallen (Past nu / Actie / Bord en kaart / Met z'n tweeën), wat bij het aantal spelers past eerst, de rest met stippelrand. Tik = kiezen (host) of stemmen (fiches van wie erop stemt). In `random`: de trekking met *Nog een keer trekken*. |
| **Instellingen** | host | Per game uit `settings` in `shared/catalog.js` (zelfde bron als de lobby, met `showIf`/`settingVisible`). Keuzerij = `.knoppenrij` met `aria-pressed`. Elke wijziging gaat meteen (zoals op de laptop), geen opslaan-knop. |
| **Spelers en bots** | host; gasten alleen zichzelf | Spelerrijen met fiche, klaar-status, telefoon-icoon. Host: *Bot erbij*, niveau per bot, bot weg, *Vul aan met bots*. Iedereen: eigen naam (toetsenbord van de telefoon!), kleur, *Speel mee* / *Kijk mee*. **Geen kick** (§3.4). |
| **Modus** | host | Vrij / Stemmen / Willekeurig / Toernooi met één zin uitleg (zoals de hub), pool aan/uit, lengte van het toernooi. |
| **Tijdens het spel** | iedereen | De knoppen zoals nu. Host: in het menu (⚙) *Terug naar de lobby*, met bevestiging. |
| **Na het spel** | iedereen | Terug op het lobbyscherm. Geen uitslag op de telefoon: die staat op de tv (bonnetje). |
| **Afstandsbediening** | iedereen (zie 3.3) | Kruis links, *OK* rood rechtsonder in de duimhoek, *Terug* en *Menu* erboven. Zelfde ergonomieregels als `pad-layout.js`. |

Bestanden: `public/js/pad-menu.js` (wisselt schermen, houdt de lobbystaat), `pad-games.js`, `pad-settings.js`,
`pad-players.js`, `pad-remote.js`, `public/css/pad-menu.css`. `pad.js` (328 regels) wordt niet groter dan een router.

### 3.3 Wat de tv toont

- **Afstandsbediening (A):** de gewone focus van `gamepad-nav.js`. Nieuw: een **tv-focus** die je op 3 meter ziet: bij
  `body.tv` een papieren ring van 6 px met 4 px afstand en de tegel 4 % groter (zonder beweging bij reduced motion).
  `body.tv` komt aan bij `?tv` in de URL, bij het tv-knopje op de hub (3.6) of zodra een telefoon in de lobby een
  richting stuurt. Bij welke telefoon de focus hoort: de fiche van die speler naast de focusring.
- **Menu (B):** de tv hoeft niets nieuws te tonen om te werken: elke wijziging komt via de gewone kamerstaat binnen en
  de lobby rendert opnieuw. Twee kleine toevoegingen:
  - Een toast op alle schermen bij een hostactie via de telefoon: "Timon koos Turbo Kart GP (telefoon)". Zo ziet de
    hele kamer wie wat deed; dat is ook het vangnet tegen misbruik (§5).
  - Optioneel (fase M4): terwijl de host door de gamekiezer bladert, toont alleen zijn eigen scherm een papieren strook
    "Timon kijkt naar: Boemstad" met de thumbnail. Voelt als samen kiezen, kost één klein bericht.
- De bestaande lobby wordt op `body.tv` groter: `--t-16` → 20 px basis, het spelrek 3 kolommen, de startbalk onderaan.
  Dat is CSS, geen nieuwe lobby.

### 3.4 Rechten: wie mag wat vanaf de telefoon

**Kern:** de telefoon doet een opdracht **namens zijn eigen speler**, en de server controleert precies wat hij ook bij de
laptop van die speler controleert. Rechten staan niet in het token; ze worden per opdracht afgeleid.

- **Hostopdrachten** (game, instellingen, party, trekking, bots, start, terug naar lobby) alleen als
  `conn.pad.player.id === room.hostId` **op het moment van de opdracht**. Wisselt de host (vertrek, time-out), dan
  verliest de oude host-telefoon zijn rechten meteen en krijgt de nieuwe host-telefoon ze. "Gekoppeld account" bestaat
  niet (geen accounts, harde regel); de gekoppelde telefoon van de host is dat account.
- **Splitscreen-gasten** zijn nooit host, dus hun telefoons nooit ook. Wel *Klaar* (volgt nu de hoofdspeler, zie
  `local-party.js`; hun telefoon toont *Klaar* dan niet), stemmen en reacties.
- **Laptopschakelaar** (aanbeveling, open vraag 1): in het koppelblok op de laptop "Deze telefoon mag de kamer bedienen",
  standaard aan voor de host. `player.padHost = false` weigert hostopdrachten van de telefoon. Uitzetten kan alleen op
  de laptop.
- **Nooit vanaf de telefoon:** kick, kamer verlaten namens de speler, een andere telefoon koppelen (`PAD_TOKEN`),
  splitscreen-tokens, host overdragen. Wie een uitgelekt token heeft, kan dus hooguit het spel wisselen of starten, en
  iedereen ziet de toast.
- **Afstandsbediening (A):** de telefoon klikt echte knoppen op de laptop, dus dezelfde blokkeerlijst als het pijltje:
  elementen met `data-pad="no"` slaat de nav over als de invoer van een telefoon komt. Die krijgen: *Verwijder* (kick)
  bij spelers, *Verlaat kamer*, *Telefoon als controller* / *Ontkoppel*, *Speler toevoegen* in het splitscreen-blok
  (tot fase M5) en het naamveld. Gebouwd: ook het logo in de bovenbalk (link naar `/`), het hele koppelblok en het hele
  splitscreen-blok, zie §10. Een test (zoals `test/pad-guards.test.js`) zoekt elke knop met `onKick`/`onLeave`.
  Staat `padHost` uit, dan gaat de nav van de telefoon alleen over eigen knoppen (*Klaar*, kleur, reacties).

### 3.5 Protocol

Nieuwe berichten (JSON, telefoonverbinding):

| Bericht | Richting | Velden | Validatie |
| --- | --- | --- | --- |
| `S2C.PAD_LOBBY` | server → telefoon | `{ host, padHost, game, settings, party: { mode, order, length, pool, draws }, players: [{ id, name, color, bot, level, ready, role, vote, group?, phone }], me, start: { ok, reason } }` | Alleen in de lobbyfase (`state === 'lobby'`), alleen aan gekoppelde telefoons, ontdubbeld zoals `padInfoAll` (JSON vergelijken), hooguit 5 per seconde per telefoon. Nooit `code`, tokens, resultaten of iets uit een game-instantie. |
| `C2S.PAD_CMD` | telefoon → server | `{ cmd, msg }` | `cmd` uit een vaste lijst `PAD_CMDS` (hieronder). `msg` gaat daarna door **het bestaande schema** van dat type (`parseClient({ t: cmd, ...msg })` in `server/protocol.js`), dus precies dezelfde validatie als van de laptop. Onbekende `cmd` = strike. |
| `S2C.PAD_NOTICE` | server → alle laptops in de kamer | `{ by, what, game? }` | Voor de toast "Timon koos … (telefoon)". `what` uit een vaste lijst, `by` = speler-id (de client zoekt de naam op). |
| `C2S.PAD_PEEK` / `S2C.PAD_PEEK` (fase M4) | host-telefoon → server → alleen `player.conn` van dezelfde speler | `{ game? }` | `gameId()`-schema; zelfde pad als `PAD_OUT` (meteen, alleen naar de eigen laptop). |

`PAD_CMDS` (whitelist): `ready`, `vote`, `name`, `color`, `role`, `react` (iedereen) en `game`, `settings`, `party`,
`draw`, `addBot`, `removeBot`, `botLevel`, `fillBots`, `start`, `toLobby` (host). **Niet:** `kick`, `leave`, `create`,
`join`, `padToken`, `padUnpair`, `localToken`, `localRemove`, `input`.

Aan de serverkant (`server/rooms.js`, tak `if (conn.pad)`): `PAD_CMD` → `room.padCommand(conn, msg)` in
`server/room-pad.js` → controleert `padHost` en de whitelist → roept het bestaande `Room.handle(player, inner, via)` aan.
`handle` krijgt daarvoor een derde parameter `via` (standaard `player.conn`), zodat een foutmelding als `NOT_HOST` naar
de telefoon gaat en niet naar de laptop. Verder verandert `handle` niet: één plek voor de regels.

`PAD_INFO` krijgt het veld `host` (de telefoon weet dan ook tijdens het spel of hij *Terug naar de lobby* mag tonen).

**Laag A heeft geen nieuw bericht nodig:** `PAD_IN` loopt in de lobby al door naar de laptop (`padInput` kijkt niet naar
de fase). Alleen de laptop moet er in de lobby iets mee doen: `Session` geeft `PAD_OUT` door aan een virtuele controller
in `core/gamepad.js` (`gamepads.setRemote(buttons, ax, ay)`), die `gamepad-nav.js` als gewone controller ziet. De
telefoon stuurt in de lobby `mode: STICK` met het kruis als knopbits (`BTN` heeft geen richtingen; de richting gaat als
`ax/ay` = ±1, zoals een d-pad in `gamepad-nav`).

### 3.6 Tv zonder toetsenbord: de eerste stap

Koppelen kan alleen als speler in een kamer. Op een tv zonder toetsenbord:

- De hub krijgt bovenaan (alleen als er geen aanraakscherm is) de knop **"Speel op dit scherm"**, die standaard de focus
  heeft. Eén *OK* van een tv-afstandsbediening (pijltjes + Enter), een controller of een muisklik maakt een party-kamer
  met naam "Tv" en zet `body.tv` aan.
- De lobby toont in tv-modus **het koppelblok meteen groot** (wit, "niet doorsturen") naast het gele kamerkaartje. Wie
  scant wordt de controller van de tv-speler, en dus de host.
- De naam "Tv" verander je vanaf de telefoon (scherm *Spelers*, eigen naam).
- Extra spelers op de bank: scannen het gele kamerkaartje en doen mee met hun eigen telefoon als scherm, of (fase M5)
  worden splitscreen-gasten op de tv: de host-telefoon vraagt "Speler op dit scherm erbij", de tv maakt de gast aan en
  toont diens koppel-QR. Dat gaat als `PAD_CMD { cmd: 'localAdd' }` → server → `S2C.PAD_ASK { what: 'localAdd' }` naar
  alleen de eigen laptop, die daarna het bestaande `LOCAL_TOKEN`-pad volgt. De server maakt zelf geen gasten aan.

---

## 4. Verborgen informatie

- `PAD_LOBBY` bevat alleen wat iedereen in de lobby al ziet (`publicState()` minus code en resultaten), en alleen in de
  lobbyfase. Zodra `start()` loopt, stopt hij; de telefoon valt terug op `PAD_INFO` (game, fase, naam, kleur, host).
- Instellingen van een game zijn publiek (iedereen ziet ze in de lobby), ook van Zeeslag en Verstoppertje.
- `PAD_PEEK` gaat alleen naar de eigen laptop.
- Tijdens het spel krijgt de telefoon niets nieuws. *Terug naar de lobby* is een opdracht, geen inhoud.
- Tests bewijzen het: in Verstoppertje en Zeeslag krijgt de telefoon tijdens een potje geen `PAD_LOBBY`, snapshot of event,
  en `PAD_LOBBY` bevat nooit `code`, `token`, `seat` of `results` (sleutels opsommen, niet alleen waarden).

## 5. Beveiliging

| Risico | Maatregel |
| --- | --- |
| Uitgelekt koppeltoken krijgt nu meer macht (hostacties) | Token ongewijzigd: 128 bit, 120 s, eenmalig, alleen na een klik op het scherm van die speler. Hostrechten alleen voor de telefoon van de huidige host, per opdracht afgeleid; `padHost` uit te zetten op de laptop; nooit kick/verlaten/koppelen; elke hostactie via een telefoon als toast op alle schermen. |
| Oude host-telefoon na hostwissel | Rechten worden per opdracht gecontroleerd (`player.id === room.hostId`), niet bij het koppelen. Test. |
| Telefoon omzeilt validatie | `PAD_CMD.msg` gaat door hetzelfde schema en dezelfde `Room.handle` als de laptop; alleen bekende velden worden gekopieerd. |
| Flooding via twee verbindingen | Lobbyopdrachten van laptop én telefoon van één speler delen één bucket (`player.lobbyLimiter`, zelfde waarden als `LOBBY_TYPES`: 8/s, burst 16). Zo levert een telefoon geen dubbele snelheid op. De telefoonverbinding houdt daarnaast zijn eigen 60/s en strikes. |
| Game wisselen in een lus (vervelend voor de kamer) | Bestaat al voor de laptop; de gedeelde bucket geldt ook. `PAD_LOBBY` naar telefoons hooguit 5/s, samengevoegd. |
| Afstandsbediening klikt een gevaarlijke knop | `data-pad="no"` op kick, verlaten, koppelen en het naamveld; test die het afdwingt. |
| Kamercode via de telefoon | Nooit in `PAD_LOBBY`, `PAD_INFO` of `PAD_NOTICE`. |
| Logs | `pad cmd { room, player, cmd }` alleen op debugniveau, nooit `msg` (kan een naam bevatten), nooit token of resume. Bestaande test op tokens in logs uitbreiden. |
| Umami | `/pad` blijft zonder Umami. Als Timon wil weten of het menu gebruikt wordt (open vraag 7), meldt de host-laptop een veld `via: telefoon|scherm` bij `game_gekozen`/`game_start`, via `stats.js` en `EVENTS`. |

## 6. PROTOCOL_VERSION

Nu 20. Elke fase die het wire-formaat verandert, verhoogt hem met één:

| Fase | Wijziging | Versie |
| --- | --- | --- |
| T1–T4 (deel 1) | Geen (alleen client en layout) | blijft |
| M1 (afstandsbediening) | Geen: `PAD_IN`/`PAD_OUT` blijven gelijk, alleen laptop en telefoonpagina doen er in de lobby iets mee. Een oude telefoonpagina ververst via de build-id (cache busting). | blijft (20) |
| M2 (menu op de telefoon) | `PAD_LOBBY`, `PAD_CMD`, `PAD_NOTICE`, `host` in `PAD_INFO` | +1 (21) |
| M4 / M5 | `PAD_PEEK`, `PAD_ASK` | +1 per fase, of samen met M2 als ze in dezelfde PR landen |

Andere branches verhogen hem ook; wie als tweede merget neemt het volgende nummer (zoals bij PR #7/#10). Een oude
telefoonpagina krijgt `VERSION_MISMATCH` en ververst zichzelf; dat werkt al.

## 7. Fasering

Twee sporen die los van elkaar kunnen lopen: **T** (telefoon als scherm) en **M** (telefoon als menu). Elke fase is één
PR, laat de site werkend achter en krijgt `pr-review`. Inschatting in bouwersessies van een halve dag (Opus-bouwer).

| Fase | PR | Inhoud | Hangt af van | Inschatting |
| --- | --- | --- | --- | --- |
| **T0** | Harnas naar `main` | `tools/speelavond/` en de drie tests van `ai/sp-samen` naar `main`, aangepast aan de kraamlobby; Kermisknokkers en Krochtkruipers erbij; een nieuwe meting als `docs/speelavond/RAPPORT.md`. De tabel in §1.3 wordt daarmee bijgewerkt. | — | 1–2 |
| **T1** | Reparaties bord, kaart en quiz | Paneel, liggend naast het bord, staande indelingen (Quizkoorts, Pesten, Ganzenbord, Onthoud ’m, Mijnenveger, Zeeslag), lang drukken, verspringend bord. Opnieuw toegepast op de nieuwe `board.css`. | T0 | 2–3 |
| **T2** | Reparaties arcade en actie | Knalkanon-paneel en schuifbalkjes, namen, HUD-teksten, uitleg op touch, touchknoppen naast het veld (liggend), doortikken na het einde. | T0 | 2 |
| **T3** | Zakspel-indeling | `phone-frame.js`, `meta.phone` voor elke game, tekstondergrens in `drawText`, 3D-canvas volgt de verhouding, tip + volledig scherm voor twin-stick. Per groep games een commit. | T2 | 4–6 |
| **T4** | Restpunten | Dammen-snap, Zeeslag richten + bevestigen, Pesten twee rijen, Blokval staand, Tuimelrace touch-uitspeeltest. | T1, T3 | 2 |
| **M1** | Afstandsbediening | Kruis/OK/Terug/Menu op de telefoon in de lobby; virtuele controller in `core/gamepad.js`; `gamepad-nav` accepteert hem; `data-pad="no"` op kick/verlaten/koppelen/naam; tv-focus en `body.tv`; "Speel op dit scherm" op de hub met het koppelblok groot in de lobby. | — | 2–3 |
| **M2** | Menu op de telefoon | `PAD_LOBBY`, `PAD_CMD`, `PAD_NOTICE`, `Room.handle(…, via)`, gedeelde lobbybucket, `padHost`-schakelaar; schermen lobby, gamekiezer, instellingen, spelers en bots, modus; *Terug naar de lobby* in het spelmenu voor de host. | M1 (deelt tv-modus en `data-pad`) | 5–7 |
| **M3** | Gasten op de telefoon | *Klaar*, stemmen en reacties voor niet-host-telefoons (staat al op de roadmap van fase 9). Klein, omdat M2 de berichten al heeft. | M2 | 1 |
| **M4** | Samen kiezen op de tv (optioneel) | `PAD_PEEK`: strook "Timon kijkt naar …" op het eigen scherm. | M2 | 1 |
| **M5** | Splitscreen vanaf de telefoon | "Speler op dit scherm erbij" via `PAD_ASK`, QR van de gast groot op de tv. | M2, splitscreen | 2 |

Volgorde als er één bouwer tegelijk loopt: T0 → M1 → T1 → M2 → T2 → T3 → M3 → T4 → M4/M5. M1 vroeg, omdat het
bijna niets kost en de tv-avond meteen mogelijk maakt. T en M raken elkaar alleen in `public/css/` en `gamehost.js`;
twee bouwers naast elkaar kan (max. 3 volgens de managerregels).

## 8. Teststrategie

**Unit (`node --test`)**

- `test/pad-menu.test.js`: whitelist (`kick`, `leave`, `padToken` geven een strike); hostopdracht van een gast-telefoon
  geeft `NOT_HOST` aan de telefoon en verandert niets; na hostwissel mag de oude host-telefoon niets meer en de nieuwe
  wel; `padHost = false` weigert; `msg` gaat door het echte schema (onbekend veld valt weg, fout type = `BAD_REQUEST`);
  gedeelde bucket (laptop + telefoon samen niet sneller dan de laptop alleen); fouten gaan naar `via`, niet naar de laptop.
- `PAD_LOBBY`: alleen in de lobby, geen `code`/`token`/`seat`/`results` (sleutels opsommen), ontdubbeld, hooguit 5/s;
  in Verstoppertje en Zeeslag tijdens een potje niets; splitscreen-gast ziet `host: false`.
- `PAD_NOTICE` komt bij alle laptops, niet bij telefoons.
- Virtuele controller: `gamepads.setRemote` + `gamepad-nav` in de nep-DOM (`test/fake-dom.js`): richting verplaatst de
  focus, *OK* klikt, `data-pad="no"` wordt overgeslagen bij invoer van een telefoon en niet bij een echte controller.
- `test/pad-guards.test.js` uitbreiden: elke lobbyknop met kick/verlaten/koppelen heeft `data-pad="no"`.
- Deel 1: `phone-frame.js` puur getest (elke game, tien formaten staand en liggend: veld en knoppen overlappen niet,
  knoppen ≥ 56 px); `meta.phone` voor elke game; kleinste canvastekst ≥ 9 px per game (nep-canvas); de tests van
  `ai/sp-samen` (`phone-layout`, `artillery-panel`, `touch-hints`).

**Botclients**

- `node tools/botclients.js --pad --menu --chaos`: de nep-telefoon van de host wisselt steeds van game en instellingen,
  voegt bots toe en start (zoals `--party`); nep-telefoons van gasten sturen opdrachten die ze niet mogen (moeten
  geweigerd worden zonder dat de kamer iets merkt) en rommel in `msg`.

**Playwright (twee of meer pages)**

- `tools/pad-menu-browsercheck.js` (nieuw): een **tv-page** (1920 × 1080, nooit muis of toetsenbord na de eerste klik op
  "Speel op dit scherm") en een **telefoon-page** (`--mobiel`). Koppelen, spel kiezen, een instelling wijzigen, een bot
  erbij, starten, spelen met de stick, *Terug naar de lobby*, een ander spel, alles vanaf de telefoon. Controleert op de
  tv de toast, het gekozen spel en de instellingen, en geen consolefouten. Tweede ronde met een gast-telefoon: stemmen en
  *Klaar*, en een hostopdracht die niet werkt. Screenshots naar `docs/img/pad-menu-*.png`.
- Afstandsbediening in dezelfde check: focus met het kruis door de lobby en een dialoog, kick is niet te bereiken.
- Deel 1: het speelavondharnas op `main` (alle 38 games, staand en liggend), `kijk --mobiel` per fase, en de bestaande
  `pad-`, `split-`, `gamepad-` en `stats-browsercheck`.
- **Echte apparaten** (alleen Timon): iPhone Safari en Android Chrome als menu voor een tv via https, een echte tv-browser
  of laptop op de tv op 3 meter (is de focus te zien?), zakspel-indeling in Kart en Slangenstrijd staand.

## 9. Open vragen voor Timon

1. **Mag de telefoon van de host de kamer bedienen, standaard aan?** Aanbeveling: ja, standaard aan, met een schakelaar
   op de laptop om het uit te zetten en een toast bij elke actie. Kick, verlaten en koppelen nooit vanaf de telefoon.
2. **Allebei bouwen: afstandsbediening (A) en menu op de telefoon (B)?** Aanbeveling: ja, A eerst (2–3 dagdelen, werkt
   meteen met elk scherm), B daarna. Alleen A is te traag voor 38 spellen; alleen B mist dialogen en nieuwe schermen.
3. **Mogen gasten vanaf hun telefoon *Klaar* zeggen, stemmen en reageren?** Aanbeveling: ja (M3). Het stond al op de
   roadmap en raakt geen hostrechten.
4. **Staand spelen: zakspel-indeling bouwen, of liggend blijven aanraden?** Aanbeveling: zakspel-indeling voor 2D en de
   3D-games met vrije camera; voor Spetterveld, Verstoppertje en Luchtgevecht liggend blijven aanraden met een knop
   *Volledig scherm*.
5. **`ai/sp-samen`: mergen of opnieuw toepassen?** Aanbeveling: opnieuw toepassen op `main` per groep (T0–T2) en de branch
   daarna laten staan als archief. Na PR #3–#19 is mergen meer werk dan opnieuw doen, en het harnas moet toch naar de
   nieuwe lobby.
6. **Tv-knop op de hub ("Speel op dit scherm") met de naam "Tv"?** Aanbeveling: ja; de naam verander je vanaf de telefoon.
7. **Wil je in Umami zien of games via de telefoon gekozen en gestart worden?** Aanbeveling: ja, één veld
   `via: telefoon|scherm` bij `game_gekozen` en `game_start`, gemeld door de host-laptop. `/pad` blijft zonder Umami.
8. **Splitscreen-gasten toevoegen vanaf de host-telefoon (M5)?** Aanbeveling: ja, maar als laatste; eerst zien of de
   tv-avond met M1–M3 al goed loopt.

## 10. Gebouwd: M1 (afstandsbediening)

![Telefoon als afstandsbediening](img/remote-telefoon.png) ![Liggend](img/remote-telefoon-liggend.png)

![Tv: focus met de fiche van de speler](img/remote-tv-focus.png)

Wat er staat, en waar het afwijkt van §3:

- **Telefoon** (`public/js/pad-remote.js`, `pad.js`, `css/pad.css`): in de lobby kruis, *Menu*, *Terug* en een rode *OK*
  in de duimhoek (staand een rij onder het kruis, liggend rechts; linkshandig spiegelt). Alle knoppen ≥ 64 px, *OK* 96 px,
  12 px ertussen. Het kruis gaat als `ax/ay` = ±1 met `PAD_MODE.STICK`, *OK*/*Terug*/*Menu* als `BTN.A`/`BTN.B`/`BTN.START`.
  Een heel korte tik op een pijl blijft 60 ms staan (de stick heeft geen tik-geheugen zoals knoppen). De instellingen
  (hand) zijn ook in de lobby te openen, met uitleg over de afstandsbediening. `PROTOCOL_VERSION` blijft 20.
- **Laptop** (`core/gamepad.js`): `gamepads.setRemote(buttons, ax, ay)` maakt van de telefoon een nep-controller met de
  standaardindeling en een eigen index (`REMOTE_INDEX` = -2). Hij valt weg na `PAD_STALE_MS` stilte, telt niet mee in
  `list()` (geen instellingenblok, nooit trillen) en splitscreen-vakken (`accept`) zien hem niet. Wie het laatst drukt
  (telefoon of echte controller) stuurt, ook als er een controller gekozen is.
- **Alleen buiten een spel en alleen de eigen telefoon** (`hub.js`): de laptop geeft `PAD_OUT` alleen aan de
  afstandsbediening als het spelscherm niet open is. Na een spel pas na 800 ms, en pas als de telefoon 600 ms niets heeft
  ingedrukt: wie na het laatste fluitsignaal nog op de vuurknop tikt (*OK* zit in dezelfde duimhoek), start niet per ongeluk
  een nieuw potje of zet zich niet op *Klaar*. Zodra de START binnenkomt is de afstandsbediening al uit, ook als de
  game-module nog laadt (de telefoon toont dan al spelknoppen); zolang de kamer niet in de lobby is, telt de telefoon niet
  als afstandsbediening. Een "alles los"-pakket (`CANCEL`, telefoon weg) maakt
  geen afstandsbediening aan.
  De telefoon van een splitscreen-gast hoort bij een eigen sessie en klikt nooit op dit scherm: een gast is nooit host.
- **`data-pad="no"`**: naast de lijst in §3.4 ook het logo in de bovenbalk (verlaat de pagina), *Delen* (de browser deelt
  alleen na een echte klik op het scherm), het hele koppelblok en het
  hele splitscreen-blok (tot M5). *Naam wijzigen* is wel bereikbaar, maar het naamveld in de dialoog niet (de telefoon heeft
  toch geen toetsenbord voor de tv; dat komt in M2). Krijgt een verboden element de focus op een andere manier (muis, een
  dialoog), dan drukt *OK* het niet in maar springt naar de hoofdknop. `test/pad-guards.test.js` dwingt het af.
  Dialogen: `dialog({ pad: false })`, of een dialoog die geopend wordt vanaf een `[data-pad="no"]`-element, krijgt zelf
  `data-pad="no"`: de telefoon kan hem alleen annuleren (*Terug*). Zo staan de bevestiging van een kick en van *Haal weg*
  (splitscreen). *Stop toernooi* en *Begin opnieuw* kan de telefoon wel bevestigen: dat is een hostactie van dezelfde
  speler, geen verwijdering of koppeling.
- **Tv-modus** (`public/js/tv-mode.js`, `css/tv.css`): `body.tv` bij `?tv`, na *Speel op dit scherm* of zodra de telefoon in
  de lobby een richting stuurt; onthouden per tabblad (sessionStorage), uit zodra je terug op de hub bent (verlaten,
  kamer dicht, gekickt). Het koppelblok
  opent alleen vanzelf in de kamer die *Speel op dit scherm* maakte, nooit als gast in een andere kamer. Raakt de telefoon daar
  ontkoppeld (*Stoppen*, te lang weg, ook tijdens een spel), dan komt de koppelcode in de lobby terug: de tv heeft geen
  toetsenbord. Een andere game kiezen werkt op de telefoon alleen de regel *Volgend spel* bij; de afstandsbediening blijft staan.
  Gaat de kamer dicht of wordt de tv eruit gezet, dan biedt de foutmelding *Nieuwe kamer op dit scherm* (weer een tv-kamer
  met koppelcode) in plaats van een gewone kamer (`public/js/error-actions.js`). Focusring 6 px met 4 px afstand, knop 4 % groter
  (niet bij reduced motion), buiten het spel een basis van 20 px. De fiche van de speler staat linksboven bij de focus en
  schuift mee met scrollen. **Niet gebouwd** uit §3.3: het spelrek in 3 kolommen en de startbalk vast onderaan; dat past
  beter bij M2, als de tv vooral meekijkt.
- **Speel op dit scherm** (hub, alleen zonder aanraakscherm): heeft bij het laden alleen met `?tv` de focus (afwijking van
  §3.3: op een gewone desktop zou Spatie om te scrollen meteen een kamer maken; een tweede OK tijdens het verbinden telt niet), maakt een party-kamer (vrij
  kiezen) met de speler "Tv" en opent in de lobby meteen het koppelblok (QR groter). Kiest niet meteen de gamekiezer:
  met het kruis is het spelrek sneller dan de kiezer in een dialoog.
- **Melding** op de laptop zodra de telefoon afstandsbediening wordt: "kruis = kiezen, OK = drukken, Terug = terug",
  één keer per paginalading (niet na elk spel opnieuw).
- **Server:** alleen een telefoonpakket met een knop of richting houdt een kamer actief (`lastActivity`); de hartslag van een
  telefoon die op tafel ligt niet, zodat een verlaten tv-kamer gewoon opgeruimd wordt. De besturingslijst telt de
  afstandsbediening niet als controller.
- **Bekende beperkingen:** de telefoon van een splitscreen-gast toont in de lobby ook de afstandsbediening, maar die doet
  niets (het scherm luistert alleen naar de hoofdspeler); de telefoon weet niet dat hij bij een gast hoort (hoort bij M5).
  Na een spel toont de telefoon de afstandsbediening zodra de kamer in de lobby is, ook als het scherm nog de uitslag toont;
  tot de lobby in beeld is doet hij dan niets.

Controle: `node tools/remote-browsercheck.js [--shots docs/img] [--a11y]` (tv 1920 × 1080 met alleen Enter voor de eerste
stap, telefoon staand en liggend, een gast om te kunnen kicken). Tests: `test/pad-remote.test.js`, nieuwe gevallen in
`test/gamepad.test.js`, `test/gamepad-nav.test.js` en `test/pad-guards.test.js`.
