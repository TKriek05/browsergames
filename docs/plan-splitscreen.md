# Plan: splitscreen met meerdere telefoons aan één apparaat

Status: **MVP gebouwd** (2026-12-30): raster met 2–4 spelers op één scherm, telefoon of controller per speler.
Fase 2 en 3 zijn nog ontwerp. Wat er gebouwd is en waar het afwijkt van het ontwerp: §7.

Wens van Timon: *"Ik zou graag met meerdere telefoons kunnen koppelen aan één apparaat, dat je bijvoorbeeld 2, 3 of 4
spelers hebt. Dat je splitscreen kan."*

Dus: één laptop, tv of tablet toont het spel, 2 tot 4 mensen zitten ervoor, elk met een eigen telefoon als controller
(of een gamepad, of speler 1 met het toetsenbord), en **elk is een eigen speler in de kamer**. Waar elke speler een eigen
camera heeft, wordt het scherm verdeeld. Andere mensen kunnen gewoon van buitenaf meedoen, zoals nu.

Dit plan bouwt voort op de telefoon als controller (`docs/plan-telefooncontroller.md`): daar is een telefoon een extra
invoerbron van **één** speler. Dat blijft zo; nieuw is dat één apparaat meerdere spelers kan zijn.

---

## 1. Kernvraag: hoe modelleer je 2–4 lokale spelers aan één apparaat?

### Wat er nu vastligt in de code

- **Server:** één verbinding = hoogstens één speler (`conn.room`, `conn.player`; `player.conn` is één socket).
  `reattach` sluit een oude socket van dezelfde speler. De gameloop stuurt per speler naar `p.conn` (`gameloop.js`),
  bij `viewOf` een eigen buffer per view; bordspellen krijgen `snapshot(player)` per ontvanger. `BIN.INPUT` heeft geen
  veld voor een stoel: de speler volgt uit de verbinding. De telefoon (`room-pad.js`) stuurt `PAD_OUT` naar
  `player.conn` van precies die ene speler.
- **Client:** `Session` kent één `me` en één zitplek-token (`sessionStorage 'seat'`). `GameHost` mount één game met één
  canvas, één `Input` (luistert naar het hele toetsenbord en alle gamepads) en één telefoonstaat. Elke game-client gaat
  uit van één eigen speler: `Predictor` voor die ene entiteit, camera erachter (Kart, Tank Tumult, Tuimelrace,
  Luchtgevecht, Spetterveld, Hapvis), HUD voor die ene speler.
- **Renderer:** `createRenderer3D(canvas)` maakt per canvas een eigen `THREE.WebGLRenderer` en rendert één camera per
  frame (`flush` in een microtask, `autoClear = false`). Geen viewports of scissor, maar ook geen singleton: twee
  renderers naast elkaar kan.

### De drie opties

**A) Eén laptopverbinding beheert meerdere lokale zitplekken.** De server ziet aparte spelers, maar ze delen één
`conn`. `BIN.INPUT` krijgt een stoelbyte, snapshots gaan één keer per verbinding.

- + Zuinig op de draad bij gedeelde snapshots; één socket.
- − Raakt de kern van de server: `conn.player` wordt een lijst, `reattach`/`detach`/kick/vacate/host-migratie,
  rate limits (één bucket van 60/s voor 4 spelers + 4 telefoons die doorsturen), `PAD_OUT`-routing, `viewOf`
  (Verstoppertje, Rammelrand, Tuimelrace sturen per speler een andere view: dan toch meerdere snapshots per socket, met
  een stoelveld erin). Elk van die plekken is nu getest op "één verbinding, één speler".
- − **Elke game-client** moet meerdere eigen spelers aankunnen: meerdere predictors, inputs, camera's en HUD's in één
  instantie. Dat is per game een herbouw (40 games).
- − Eén geheugen voor meerdere sessie-tokens: herladen en reconnect per stoel moeten opnieuw ontworpen.

**B) De laptop opent per lokale speler een eigen verbinding (eigen zitplek-token en naam) en draait per speler een eigen
game-instantie, naast elkaar op het scherm.**

- + De server blijft bijna gelijk: elke lokale speler is een gewone speler met een eigen socket, `InputQueue`, credits,
  rate limits, snapshot/view, reconnect-token en telefoonkoppeling. Alles wat nu getest is blijft gelden.
- + Game-clients blijven zoals ze zijn: een instantie heeft één `me`, één predictor, één camera. Splitscreen = meerdere
  `GameHost`-instanties in een raster.
- + De telefoon werkt ongewijzigd: elke lokale speler koppelt zijn eigen telefoon via zijn eigen verbinding;
  `PAD_OUT` komt binnen op de socket van die stoel en gaat naar de `Input` van die instantie.
- − N keer snapshots over dezelfde lijn (zie kosten hieronder: klein).
- − N keer client-werk: N predictors (goedkoop) en bij 3D N WebGL-contexten en N kopieën van de scène (duurder, §5).
- − Bij games met één gedeeld veld (Slangenstrijd, Rammelrand) toont een raster N keer hetzelfde veld: werkt, maar is
  niet mooi. Daarvoor komt in fase 2 een "gedeeld scherm" (§2).

**C) Telefoons zijn volwaardige spelers die zelf meedoen; de laptop is alleen een groot scherm (toeschouwer).**

- + Geen splitscreen nodig voor bordspellen en kaartspellen: elke telefoon kan een **privéscherm** zijn (je hand in
  Pesten, je vloot in Zeeslag).
- − **Niemand voorspelt de eigen beweging.** De telefoon tekent het spel niet, de laptop is toeschouwer: je ziet je
  kart pas na RTT + `INTERP_DELAY_MS` (100 ms) bewegen, thuis zo'n 130–200 ms. Voor Kart, Rammelrand en
  Kermisknokkers is dat te traag.
- − Botst met de kernregel van de telefooncontroller: **nooit spelinhoud naar de telefoon**. Een privéscherm is precies
  wel spelinhoud: dan heeft de telefoon een echte zitplek nodig met `snapshot(player)`, een eigen weergave per game
  en de beveiliging van een volwaardige client. Dat is een ander project ("telefoon als privéscherm").
- − Lag compensation en de camera van een 3D-game werken niet zonder een client die tekent.

### Kosten op een rij (4 lokale spelers)

| | A | B | C |
|---|---|---|---|
| Downlink laptop | 1× snapshot (meestal) | 4× snapshot: realtime 20 Hz × ±0,2–1 kB ≈ 16–80 kB/s, thuis geen probleem | 1× (laptop) + telefoons niets |
| Server-CPU | gelijk | gelijk: hetzelfde als 4 spelers op 4 apparaten (broadcast codeert één keer, `viewOf` per view) | gelijk |
| Anti-cheat | stoelbyte vertrouwen, nieuwe controles | **ongewijzigd** (eigen `InputQueue` per speler) | ongewijzigd, input rechtstreeks |
| Verborgen info | per stoel een view op één socket | per stoel een eigen view, maar alles op één scherm (§2) | telefoon als privéscherm mogelijk |
| Voorspelling | per stoel, in elke game nieuw | per instantie, **zoals nu** | geen |
| Werk server | groot | klein (groep, limieten) | middel |
| Werk games | alle 40 herbouwen | geen (raster); per game opt-in voor gedeeld scherm | per game een telefoonweergave |

### Aanbeveling: B, met een "lokale groep" op de server

Kies **B**: per lokale speler een eigen verbinding en een eigen game-instantie, gebundeld in een **lokale groep**
die de server kent.

1. **Veiligheid en netcode blijven zoals ze zijn.** Elke lokale speler gaat door dezelfde validatie, credits,
   `LagHistory`, rate limits en kamerlimiet als een speler op een ander apparaat. Er komt geen nieuw pad bij waarlangs
   input binnenkomt.
2. **Voorspelling klopt per speler**, want elke instantie voorspelt precies zijn eigen speler, met zijn eigen inputs.
3. **Nul wijzigingen in de 40 game-modules** voor de eerste versie: een game in een kleiner vak is gewoon dezelfde game.
4. De extra netwerkkosten zijn op een thuisnetwerk verwaarloosbaar; de echte kosten zitten in de GPU bij 3D, en die
   zijn begrensd door het raster (4 vakken van een kwart = ongeveer evenveel pixels als één volledig beeld, §5).
5. C bewaren we voor later, alleen voor beurtspellen met geheime info, als apart plan ("telefoon als privéscherm").

**Wat de groep toevoegt:** de server weet welke spelers bij elkaar horen (`player.group` = id van de hoofdspeler). Dat
is nodig voor: de lobby toont ze als één apparaat, de hoofdspeler kan een gast weghalen, weggaan van de hoofdspeler
haalt de gasten mee, een kick geldt voor het hele apparaat, en de limiet van 4 lokale spelers per apparaat.

---

## 2. Wat splitscreen per soort game betekent

Elke game krijgt in `shared/catalog.js` een veld `split` (een test dwingt het af voor elke game, zoals `PADS`):

| `split` | Betekenis | Weergave op de laptop |
|---|---|---|
| `'grid'` | Eigen camera of eigen veld per speler | Raster: één vak per lokale speler (§5) |
| `'shared'` | Eén gedeeld veld, alles in beeld | Fase 1: ook raster. Fase 2: één groot beeld met alle lokale spelers (zie onder) |
| `'turn'` | Beurtspel zonder geheime info | Eén bord groot; het vak van wie aan de beurt is staat voor (fase 2) |
| `false` | Geheime info per speler | Niet met 2+ lokale spelers van één groep op een zitplek (§2.3) |

### 2.1 Realtime 3D met een camera per speler → echte splitscreen (`grid`)

Turbo Kart GP, Spetterveld, Tank Tumult (camera volgt de eigen tank), Tuimelrace, Luchtgevecht, Minigolf (camera bij je
eigen bal), Raak de Roos (eigen boog; beurten, maar je kijkt door je eigen ogen).

- Fase 1: elke instantie heeft zijn eigen `glCanvas` en dus zijn eigen `WebGLRenderer`. Browsers staan zo'n 16
  WebGL-contexten per pagina toe; 4 is veilig. Kosten: N keer de meshes in GPU-geheugen (een kartbaan is tientallen MB,
  prima op een laptop) en N keer de draw calls. De pixels vallen mee: elk vak is kleiner, en `canvas.js` maakt de
  backing store op de CSS-grootte (`MAX_GL_PIXELS` geldt per canvas, dus in een raster ruim genoeg).
- Schaduwkaart van 2048² per renderer: in splitscreen naar 1024² (renderer-optie `shadowSize`), anders 4 × 16 MB.
- Fase 3 (alleen als het meten dat nodig maakt): één WebGL-context voor alle vakken met `setViewport`/`setScissor` in
  `renderer.js` en één gedeelde scène. Dat vraagt dat games hun scène delen tussen instanties: groot werk, dus pas als
  4-speler-Kart op een gewone laptop onder 50 fps zakt.
- Spetterveld en Tank Tumult: in een gedeeld scherm kun je bij de ander kijken waar hij staat ("screen-peeking"). Dat
  hoort bij couch-splitscreen sinds altijd; geen maatregel, wel een regel in de uitleg.

### 2.2 Realtime 2D met één gedeeld veld → geen splitscreen nodig (`shared`)

Neon Tikkertje, Slangenstrijd, Paddle Party, Stenenbreker, Spookjesdoolhof, Ruimtegolf, Rotsregen, Kladderkoning,
Kermisknokkers, Krochtkruipers, Rammelrand (3D, maar met één gedeelde zoomende camera), Boemstad (3D, vaste camera boven
de arena), Pinguïnbotsen (3D, vaste camera), Kwek Kwek Knal (elk een eigen vizier op één veld).

Eigen camera, dus `grid`: **Hapvis** (camera volgt je vis), **Blokval** (elk een eigen put; kan later naast elkaar in
één beeld, maar fase 1 is raster).

- **Fase 1:** raster, net als 3D. Werkt meteen en elke speler ziet zijn eigen voorspelde poppetje. Op een tv met 2
  spelers is dat twee halve velden naast elkaar: prima. Met 4 is het klein maar speelbaar.
- **Fase 2, gedeeld scherm:** één instantie (de "kijker", van speler 1) tekent groot; de instanties van speler 2–4 draaien
  **zonder tekenen** (`update`, input, snapshots, voorspelling, maar `render` wordt overgeslagen). Zonder meer zou de
  kijker de andere lokale spelers 100 ms in het verleden tekenen (interpolatie), terwijl hun eigen invoer van dit moment
  is: dat voelt traag. Daarom een opt-in per game: `game.localPeer?(playerId)` geeft de voorspelde staat van die speler
  uit zijn eigen instantie, en de kijker tekent lokale spelers daar in plaats van uit de `SnapshotBuffer`. Games die het
  niet implementeren blijven in het raster.
  Eerste kandidaten: Rammelrand, Kermisknokkers, Slangenstrijd, Paddle Party, Boemstad (gedeelde camera, veel gespeeld).
- Kermisknokkers en Krochtkruipers hebben `max: 2`: met twee lokale spelers is het een klassiek 1-tegen-1 of co-op op
  de bank. Precies waar dit voor is.

### 2.3 Bordspellen, kaartspellen en quiz

- **Zonder geheime info (`turn`):** Boter-kaas-en-eieren, Vier op een rij, Dammen, Dammen voor 4, Reversi, Schaken,
  Erger je niet!, Ganzenbord, Onthoud 'm, Knalkanon. Fase 1: raster, elk een eigen bord (correct, wel dubbel). Fase 2:
  één groot bord: de instantie van wie aan de beurt is staat zichtbaar, de rest draait onzichtbaar; het telefoonpijltje
  van elke speler werkt in zijn eigen instantie (`pad-pointer.js` per instantie, met `stage` = het eigen vak) en is dus
  alleen zichtbaar als die speler aan de beurt is. Hook: `game.wantsFocus?()` (bijv. `myTurn`). Mijnenveger is
  gelijktijdig (`simultaneous`): blijft raster.
- **Met geheime info (`false`):** Zeeslag (vloot), Pesten (hand), Verstoppertje (wie waar zit), Quizkoorts (je gekozen
  antwoord is te zien tot de onthulling). Op één scherm ziet iedereen alles; de server kan daar niets aan doen, want
  hij stuurt elke stoel netjes zijn eigen view, maar alle views komen op hetzelfde scherm.
  - Fase 1: deze games kunnen niet starten met twee of meer spelers van dezelfde groep op een zitplek
    (`checkCanStart` → "Niet te spelen met meerdere spelers op één scherm"). Gasten mogen wel meekijken. In de
    party-modi willekeurig/toernooi slaat `drawGame` ze over zolang er een groep van 2+ meespeelt.
  - Quizkoorts kan in fase 2 wel: in splitscreen toont de laptop je gekozen antwoord niet (alleen "✓ beantwoord"),
    je ziet je keuze op je telefoon als ingedrukte knop. Dat is geen spelinhoud: de telefoon weet het al, hij heeft hem
    zelf verstuurd. De vraag blijft alleen op het grote scherm.
  - **Telefoon als privéscherm** (je hand van Pesten op je telefoon) breekt bewust de regel "nooit spelinhoud naar de
    telefoon" en is daarom geen onderdeel van dit plan. Apart ontwerp, met de telefoon als echte client van zijn stoel
    (optie C), alleen voor beurtspellen.

### 2.4 Eerlijk lijstje voor de eerste versie

| Versie | Games |
|---|---|
| **MVP (raster)** | Turbo Kart GP, Tuimelrace, Rammelrand, Kermisknokkers, Krochtkruipers, Boemstad, Slangenstrijd, Paddle Party, Neon Tikkertje, Pinguïnbotsen, Hapvis, Blokval. Officieel getest: Kart, Rammelrand, Kermisknokkers, Tuimelrace. |
| Fase 2 | Spetterveld, Tank Tumult, Luchtgevecht (3D met muis/twin-stick: kijken met een tweede stick op de telefoon, testen met 4 renderers); overige 2D-actie (Stenenbreker, Spookjesdoolhof, Ruimtegolf, Rotsregen, Kladderkoning, Kwek Kwek Knal); gedeeld scherm voor de `shared`-games; bordspellen met `turn`-weergave; Quizkoorts. |
| Later / apart plan | Zeeslag, Pesten, Verstoppertje (geheime info, privéscherm); Minigolf, Raak de Roos, Knalkanon (werken in raster, maar richten met het pijltje in een klein vak is lastig: eerst meten). |

Technisch werkt elke game in het raster; de lijst gaat over wat we testen en wat prettig speelt. Games die niet in de
MVP-lijst staan blijven gewoon startbaar zolang `split !== false`, met een kleine melding "nog niet getest in splitscreen".

---

## 3. Koppelen

### 3.1 Speler toevoegen

1. Speler 1 is gewoon in de kamer (maken of joinen, zoals nu). In de lobby staat onder het koppelblok een nieuwe knop
   **"👥 Speler toevoegen op dit scherm"** (alleen als er plek is en het apparaat nog geen 4 lokale spelers heeft).
2. De laptop vraagt `C2S.LOCAL_TOKEN` op de verbinding van speler 1 → `S2C.LOCAL_TOKEN { token }` (eenmalig, 128 bit,
   30 s, alleen in het geheugen van de pagina; nooit in een QR of URL).
3. De laptop opent een tweede `Net` en stuurt `C2S.JOIN { code, name, local: token }`. De server checkt het token
   (hoort bij deze kamer, de hoofdspeler zit er nog, groep < 4, kamer niet vol) en maakt een gewone speler met
   `player.group = <id hoofdspeler>`. Mislukt → `ERR.LOCAL_EXPIRED`, telt **niet** als verkeerde kamercode (het adres zit
   al in de kamer; een vreemde heeft geen token), maar wel een strike.
4. Meteen daarna toont het vak van die speler een **eigen koppel-QR** (de bestaande `pad-link.js`, nu per vak) met
   "Speler 2: scan met je telefoon". Zo krijgt elke lokale speler zijn eigen telefoon; de bestaande regel "één telefoon
   per speler" blijft.
5. Zonder telefoon kan een lokale speler ook een **gamepad** gebruiken (§5): "Druk op een knop van je controller".

Namen: standaard "Speler 2", "Speler 3"… via het gewone `_uniqueName`. Naam en kleur wijzigen kan per vak (kleine
invoer in het vak, of op de telefoon later). Kleur via het bestaande `_freeColor`/`_cycleColor`.

### 3.2 Volgorde, host, invoer

- **Volgorde** = volgorde van toevoegen; de vakken staan in die volgorde (P1 linksboven). De server-slot (`slot`) blijft
  de gewone vrije plek.
- **Host:** de hoofdspeler kan host zijn, zoals nu; gasten nooit host. Bij host-migratie slaat de server gasten over;
  is er alleen nog één groep, dan blijft de hoofdspeler het. De laptop toont host-knoppen alleen voor speler 1. Een gast
  stuurt via zijn verbinding alleen `READY`, `NAME`, `COLOR`, `VOTE`, `LEAVE`, `PAD_*`, `INPUT`; host-acties weigert de
  server toch al voor niet-hosts.
- **Invoer per vak:** speler 1 = toetsenbord + muis + eigen telefoon (zoals nu). Speler 2–4 = alleen hun eigen telefoon
  of hun toegewezen gamepad. Het toetsenbord gaat **nooit** naar een gast (anders bestuurt één toets twee spelers).

### 3.3 Wegvallen, weggaan, ontkoppelen, bots

- **Telefoon van speler 3 valt weg:** zoals nu: nulstaat naar dat vak, resume binnen 60 s, het vak toont "📱 weg".
  De andere vakken merken niets.
- **Gast verlaat:** knop ✕ in zijn vak (bevestigen), of de telefoon drukt "Stoppen" en de speler bevestigt op het
  scherm. Server: gewone `vacate`; tijdens een spel neemt een bot de plek over (bestaand gedrag). Het raster herschikt.
- **Hoofdspeler verlaat:** alle gasten van zijn groep vertrekken mee (server, in `vacate`), met één bevestiging
  ("Iedereen op dit scherm verlaat de kamer").
- **Laptop herlaadt of wifi weg:** elke lokale verbinding reconnect met zijn eigen zitplek-token (zoals nu), binnen
  `RECONNECT_GRACE_MS`. `sessionStorage` krijgt naast `seat` een lijst `localSeats: [{ code, token }]`; na herladen
  opent de laptop die verbindingen opnieuw. Telefoons resumen zelf.
- **Kick:** host kickt een lokale speler → alleen die gast weg, maar geen `barred` (hetzelfde adres speelt nog mee:
  bestaande regel "zelfde huis"). Host kickt de hoofdspeler → de hele groep, en de barring geldt (niemand van dat adres
  meer in de kamer).
- **Bots erbij:** gewoon, de host vult met bots aan tot de game vol is. Bots horen nooit bij een groep.
- **Vol:** voegt iemand van buiten toe terwijl de kamer vol is, dan geldt de bestaande regel (bot wordt vervangen,
  anders toeschouwer). Een gast toevoegen in een volle kamer: knop uitgeschakeld met "De kamer is vol".

---

## 4. Protocol en server

### 4.1 Berichten (`PROTOCOL_VERSION` → 20)

- `C2S.LOCAL_TOKEN {}` → `S2C.LOCAL_TOKEN { token, ttl }`. In `LOBBY_TYPES`, alleen van een niet-gast, alleen in de
  lobby (MVP), alleen als er plek is.
- `C2S.JOIN` krijgt optioneel `local: string` (22 tekens base64url; schema in `server/protocol.js`).
- `C2S.LOCAL_REMOVE { id }`: de hoofdspeler haalt een gast van zijn groep weg (alleen eigen groep).
- `publicState()`: per speler `group` (id van de hoofdspeler of weg). Niets anders over het apparaat.
- `ERR.LOCAL_EXPIRED`, `ERR.LOCAL_FULL`.
- `catalog.split` is data, geen wire-formaat; `checkCanStart` krijgt de groepen erbij (`shared/lobbyrules.js`).
- **Geen wijziging** aan `BIN.INPUT`, snapshots, `PAD_IN`/`PAD_OUT` of de game-modules op de server.

### 4.2 Server-code

- `server/local.js` (nieuw, klein): `LocalTokens` (zelfde opzet als `PadRegistry`: sleutel = sha256, eenmalig, max. 1
  open per hoofdspeler, globaal plafond, sweep), en de groepsregels.
- `RoomManager.join`: met `local` → token checken vóór `addHuman`, dan `player.group` zetten. Een `JOIN` met `local` en
  een sessie-`token` (reconnect) gebruikt alleen het sessie-token.
- `Room.vacate`: hoofdspeler weg → gasten ook (`'group left'`). Host-migratie (`_migrateHost`) slaat gasten over.
  Kick → zie §3.3. `addHuman` weigert een gast als `group` al 4 heeft (`MAX_LOCAL_PER_GROUP = 4`).

### 4.3 Limieten en security

| Onderwerp | Besluit |
|---|---|
| Kamergrootte (6) | **Lokale spelers tellen volledig mee.** Elke lokale speler is een gewone speler in `players`; `MAX_PEOPLE_PER_ROOM` en `GAME_LIMITS.max` gelden ongewijzigd. Daarom kan de groep de kamerlimiet niet omzeilen. |
| Per apparaat | Max. 4 lokale spelers per groep (server-side). |
| Verbindingen per IP | 4 lokale spelers + 4 telefoons = 8 verbindingen per apparaat. `MAX_CONN_PER_IP` = 24 houdt twee volle apparaten plus wat gasten in één huis aan. Niet verhogen; wel in de README noemen. |
| Rate limits | Per verbinding, ongewijzigd (elke lokale speler heeft zijn eigen bucket van 60/s). `LOCAL_TOKEN` in de lobby-bucket. |
| Kamercodes raden | Een gast joint met de kamercode die de laptop al heeft; een fout token telt niet als verkeerde code maar is een strike. Joinen met een geldig token kan alleen wie al in de kamer zit (token komt van de verbinding van de hoofdspeler), dus geen nieuw raadkanaal. |
| Token | Alleen in het geheugen van de laptop-pagina, 30 s, eenmalig, nooit in een URL, QR of log (test zoals bij `pad.test.js`). |
| Misbruik "groep" | Een groep geeft geen extra rechten: gasten kunnen minder dan een gewone speler (nooit host). Het enige extra is dat de hoofdspeler zijn eigen gasten kan weghalen. |
| Verborgen info | De server stuurt elke stoel alleen zijn eigen view (ongewijzigd). Games met `split: false` starten niet met 2+ groepsleden op een zitplek. Telefoons krijgen nog steeds alleen `PAD_INFO`. |
| Umami | Eén nieuw veld `lokaal` (klein getal: aantal lokale spelers van de host) bij `gameStarted`; meldt alleen de host. Eerst in `EVENTS`, `test/stats.test.js` en `docs/statistieken.md`. Gasten-verbindingen melden niets (geen `reconnect`/`apparaat` dubbel: alleen de `Session` van speler 1 roept `stats.js` aan). |

### 4.4 Reconnect

Elke lokale verbinding heeft een eigen zitplek-token en reconnect zelfstandig (bestaande `Session`-logica). De server
houdt `player.group` vast zolang de zitplek bestaat. Valt de hoofdspeler weg en de gasten niet (kan bijna niet, zelfde
apparaat), dan blijft de groep staan tot de grace periode van de hoofdspeler verloopt; daarna vertrekken de gasten mee.

---

## 5. Client

### 5.1 Opbouw

- `public/js/local-party.js` (nieuw): `LocalParty` beheert de extra `Session`s (gasten) naast de bestaande `Session` van
  speler 1, bewaart `localSeats` in `sessionStorage`, opent/sluit gasten en geeft de lobby een lijst lokale spelers.
- `public/js/split-host.js` (nieuw): bij `start` maakt hij per lokale speler die een zitplek heeft een `GameHost` in een
  eigen vak. `GameHost` krijgt opties: `{ session, inputSources, audio: 'main' | 'mute', hud: 'compact' }`.
  Lokale spelers die meekijken (toeschouwer, bijv. bij Kermisknokkers met 3 lokaal) krijgen geen eigen vak; het vak van
  speler 1 laat het spel zien.
- `Input` krijgt bronnen: `new Input(keys, { keyboard: true, gamepad: 0 })` voor speler 1, `{ keyboard: false,
  gamepad: n }` voor gasten. Gamepads op volgorde van "druk op een knop" (Gamepad API `index`), niet op `getGamepads()`-
  plek. Telefoon via `setRemote` per instantie (komt al per verbinding binnen).
- Audit vooraf: module-brede staat in game-clients die tussen frames gebruikt wordt (bijv. `pesten/client.js` `lay`,
  `paintball/world.js` `W/H`, `crypt/hud.js` `rects` voor klikken, `dogfight/overlay.js`). Caches (`Map`) zijn veilig;
  layout- of klikdata per frame moet naar de instantie. Test: twee instanties van elke MVP-game naast elkaar mounten in
  de nep-DOM / Playwright zonder fouten.

### 5.2 Layout van de vakken

Het spelgebied (`stage`) wordt een CSS-grid; elk vak schaalt zijn canvas met de bestaande `fit()` (houdt de
beeldverhouding, dus balken waar nodig).

| Spelers | Liggend scherm (laptop/tv) | Staand (tablet) |
|---|---|---|
| 2 | Links/rechts. Voor 3D-games met brede camera (Kart, Luchtgevecht) **boven/onder** als het vak dan groter wordt: kies automatisch de indeling die het grootste canvas oplevert bij de `meta.width/height` van de game. | Boven/onder |
| 3 | 2×2 met het vierde vak als overzicht (gedeelde HUD: stand, tijd, minimap waar de game die heeft) of leeg in de huisstijl | 1 + 2 |
| 4 | 2×2 | 2×2 |

- Elk vak heeft een gekleurde rand in de spelerkleur en een naamlabel linksboven (`[data-color]`, geen inline style).
- **HUD per speler:** de game tekent zijn eigen HUD al in zijn eigen canvas (`view.canvas`), dus die schaalt mee. De
  HUD-knoppen van `gamehost.js` (🔊, ⛶, Besturing, Verlaten) komen **één keer** voor het hele scherm, bovenaan; per vak
  alleen een klein 📱-label (koppelstatus) en ✕ (verlaten).
- Volledig scherm (⛶) geldt voor het hele raster: op een tv is dat de normale stand.

### 5.3 Geluid en muziek

- **Muziek één keer:** alleen de `GameHost` van speler 1 start de track (`audio: 'main'`).
- **Effecten:** elke instantie speelt de geluiden van zijn eigen speler (eigen schot, eigen treffer), maar gedeelde
  wereldgeluiden zouden N keer klinken. Simpele oplossing in `audio.js`: hetzelfde geluid binnen 40 ms van een andere
  instantie wordt één keer gespeeld (ontdubbelen op naam + tijd). Geen aanpassing per game nodig.
- Master-volume in splitscreen iets lager (meer bronnen tegelijk).

### 5.4 Performance-budget

- Doel: 60 fps met 2 spelers en ≥ 45 fps met 4 spelers in Turbo Kart GP op een gewone laptop met geïntegreerde GPU
  (bijv. Intel Iris Xe). 2D-games zijn geen probleem.
- Maatregelen in splitscreen: schaduwkaart 1024², deeltjes ×0,5, devicePixelRatio per vak max. 1,5, en de
  vaste-stap-logica (`update`) gewoon per instantie (CPU is klein vergeleken met het tekenen).
- **Eén requestAnimationFrame** voor alle instanties (`split-host.js` roept de loops na elkaar aan), niet vier losse.
- Meten: een `?split-debug` toont per vak de frametijd. In de testomgeving (headless Chromium met software-rendering)
  is 3D veel trager: daar meten we alleen dat het werkt (geen fouten, elk vak tekent), niet de framerate. Echte meting
  op Timons laptop en een tv-browser/Chromecast-tab.
- Wordt het te zwaar: automatisch terug naar lagere resolutie per vak (dynamische schaal op de gemeten frametijd), en
  pas daarna fase 3 (één context met viewports).

### 5.5 Toegankelijkheid

- Elk vak heeft `role="region"` en `aria-label="Speler 2, Lisa"`; de kleur staat er ook als woord bij (bestaande
  `PLAYER_COLORS[].name`).
- Toetsenbordfocus blijft bij speler 1; gasten hebben geen toetsenbord, dus geen focusvallen.
- `prefers-reduced-motion`: geen schudden per vak (al zo in de games) en de raster-herschikking zonder animatie.
- Contrast van naamlabels en randen op elke spelerkleur getest; tekst in een klein vak niet onder 14 px (de HUD-tekst
  in `hudtext.js` schaalt met het canvas: bij 4 vakken controleren of hij leesbaar blijft, anders een minimumschaal).

---

## 6. Fasering, tests, risico's en open vragen

### 6.1 Fasering

**MVP (fase 1): raster met 2–4 lokale spelers, telefoons per vak.** Elke stap een eigen commit.

1. **Server:** `LocalTokens`, `JOIN { local }`, `player.group`, gasten mee bij vertrek van de hoofdspeler, kick en
   host-migratie, `LOCAL_REMOVE`, limiet 4 per groep, `catalog.split` + `checkCanStart`, `PROTOCOL_VERSION` 19. Tests.
2. **Client-basis:** `LocalParty` (extra sessies, herladen), `Input`-bronnen, audit en reparatie van module-brede
   staat in de MVP-games, `audio.js` ontdubbelen, muziek één keer.
3. **Splitscreen:** `split-host.js` (raster, één rAF, één HUD-balk, vakken met kleur en naam), koppel-QR per vak,
   lobby-UI "Speler toevoegen" en de lijst lokale spelers.
4. **Controle:** botclients en Playwright (zie 6.2), meten op een echte laptop met Kart en Rammelrand met 2 en 4
   telefoons.

**Fase 2:** gedeeld scherm (`localPeer`) voor Rammelrand, Kermisknokkers, Slangenstrijd, Paddle Party, Boemstad;
`turn`-weergave voor bordspellen; Quizkoorts zonder zichtbaar antwoord; de overige games testen; gasten toevoegen
tijdens een spel (instromen als toeschouwer).

**Fase 3 (alleen als nodig):** één WebGL-context met viewports in `renderer.js`; telefoon als privéscherm (apart plan).

### 6.2 Tests

- `test/local.test.js`: token eenmalig, 30 s, alleen voor de eigen kamer; fout token → `LOCAL_EXPIRED` + strike, geen
  `joinMissed`; groep max. 4; kamer van 6 vol → gast geweigerd; gast nooit host (ook na migratie); hoofdspeler weg →
  gasten weg; kick hoofdspeler → hele groep + barring, kick gast → geen barring; reconnect van een gast met zijn
  zitplek-token houdt `group`; token staat in geen logregel.
- `test/lobbyrules.test.js`: `split: false` + 2 groepsleden op een zitplek → kan niet starten; als toeschouwer wel.
- `test/catalog-split.test.js`: elke game heeft `split`.
- `test/split-layout.test.js` (puur): indeling voor 2/3/4 vakken op verschillende schermformaten kiest het grootste
  canvas en laat niets overlappen.
- `test/robustness.test.js`: een groep van 3 vertrekt in elke fase van elke game.
- `tools/botclients.js --local 3 --pad --chaos`: elke nep-laptop opent 3 lokale verbindingen met elk een nep-telefoon;
  gasten vertrekken en komen terug, de hoofdspeler verlaat midden in een spel.
- `tools/split-browsercheck.js` (Playwright): laptop-page + 3 telefoon-pages (`--mobiel`), speler toevoegen, koppelen,
  Kart en Rammelrand starten, elke telefoon beweegt zijn eigen vak; screenshots in `docs/img/split-*.png`; geen
  console-fouten.

### 6.3 Risico's

- **3D-prestaties met 4 renderers** op zwakke laptops of een tv-browser. Mitigatie: budget en dynamische resolutie
  (§5.4), MVP met de lichtste 3D-games eerst meten, fase 3 achter de hand.
- **Module-brede staat** in game-clients die twee instanties door elkaar haalt (klikvlakken, layout). Mitigatie: audit
  plus een test die twee instanties mount.
- **Gamepads** worden door browsers pas na een knopdruk getoond en de volgorde verschilt per browser; daarom koppelen
  met "druk op een knop".
- **Verwarring tussen QR's** (uitnodiging, eigen telefoon, telefoon van speler 3): elk koppelblok staat in het vak van
  die speler met zijn naam en kleur.
- **Latency via de laptop** blijft zoals bij de telefooncontroller (één extra hop); met vier telefoons op één wifi
  mogelijk iets meer jitter. Meten in stap 4.
- **Screen-peeking** in shooters is inherent aan splitscreen; geheime-info-games zijn daarom geblokkeerd.

### 6.4 Open vragen voor Timon (met aanbeveling)

1. **Tellen lokale spelers mee in de 6 personen van een kamer?** Aanbeveling: **ja, volledig**. Het zijn echte
   spelers met een eigen plek; anders kan een groep de limiet omzeilen en passen games met `max: 6` niet meer.
2. **Wat doen we met games met geheime info (Zeeslag, Pesten, Verstoppertje) als er 2+ spelers op één scherm zitten?**
   Aanbeveling: **niet startbaar** met 2+ groepsleden op een zitplek (wel meekijken), en ze overslaan bij willekeurig en
   toernooi. Alternatief "toestaan met waarschuwing" maakt de spellen kapot zonder dat iemand het bedoelt.
3. **Gedeelde-veld-games: in de MVP ook in het raster, of wachten tot het gedeelde scherm klaar is?** Aanbeveling:
   **raster in de MVP**. Werkt meteen voor alle games, met eerlijke voorspelling; het gedeelde scherm is een
   verbetering per game in fase 2.
4. **Mogen gasten ook met een gamepad spelen, niet alleen met een telefoon?** Aanbeveling: **ja**. Kost weinig
   (`Input` kent gamepads al) en voor splitscreen op een tv zijn controllers vaak al in huis.
5. **Gasten toevoegen alleen in de lobby, of ook tijdens een spel?** Aanbeveling: **alleen in de lobby** voor de MVP
   (zoals de koppel-QR van de telefooncontroller). Instromen tijdens een spel als toeschouwer komt in fase 2.

---

## 7. Gebouwd (MVP, december 2026)

Timon keurde alle aanbevelingen uit §6.4 goed: lokale spelers tellen volledig mee in de 6; `split: false` start niet met
2+ groepsleden op een zitplek (wel meekijken) en wordt overgeslagen bij willekeurig/toernooi (en bij stemmen); raster
ook voor de games met één gedeeld veld; gasten mogen een gamepad gebruiken; gasten toevoegen alleen in de lobby.

| Stap | Wat | Waar |
|---|---|---|
| 1 Server | `LocalTokens`, `JOIN { local }`, `player.group`, gasten mee bij vertrek/time-out/kick van de hoofdspeler, nooit host, `LOCAL_REMOVE`, max. 4 per scherm, `catalog.split` + `checkCanStart`, `drawGame({ shared })`, `PROTOCOL_VERSION` 20 | `server/local.js`, `server/room-local.js`, `rooms.js`, `room.js`, `shared/catalog.js`, `shared/lobbyrules.js`, `shared/party.js` |
| 2 Client-basis | `LocalParty` (extra sessies, `localSeats`, 'klaar' volgt de hoofdspeler, controller per gast), `Input`-bronnen, `Gamepads({ accept })`, `createTicker`, geluid ontdubbelen, muziek één keer, unieke id's koppelblok/📱 | `public/js/local-party.js`, `core/session.js`, `core/input.js`, `core/gamepad.js`, `core/loop.js`, `core/audio.js`, `core/gamehost.js` |
| 3 Splitscreen | `SplitHost`: één HUD-balk, raster (`split-layout.js`), vakken met rand in spelerkleur, naam + kleur als woord, 📱 en ✕ per vak, `?split-debug`; lobbyblok "Spelers op dit scherm" | `public/js/split-host.js`, `split-layout.js`, `local-lobby.js`, `css/split.css` |
| 4 Controle | `botclients.js --local N`, `tools/split-browsercheck.js`, screenshots `docs/img/split-*.png` | `tools/` |

**Afwijkingen en keuzes tijdens het bouwen**

- `PROTOCOL_VERSION` werd 20 (main stond al op 19).
- Alleen gasten hebben `group` in de room-state; de hoofdspeler herken je aan gasten met zijn id.
- Gasten volgen 'klaar' van de hoofdspeler (host = altijd klaar). Zo hoeft niemand per vak op Klaar te drukken.
- Een gast maakt geen eigen toast/statistiek; alleen de `Session` van de pagina meldt iets aan `stats.js` (`lokaal` bij `game_start`).
- Een fout local-token geeft dezelfde `LOCAL_EXPIRED` of de kamercode nu bestaat of niet (geen raadkanaal), en telt als strike.
- Een gast vraagt bij reconnect en herladen alleen zijn eigen plek terug (`JOIN { token, seat: true }`): bestaat die niet
  meer (grace periode voorbij), dan `SEAT_GONE` en nooit een nieuwe speler zonder groep. Na herladen komen de gasten in
  volgorde terug, met hun controller (`pad` in `localSeats`).
- Een gekickte gast wordt geweerd als niemand van zijn adres meer meespeelt (een doorgegeven token van elders), een gast op
  hetzelfde apparaat dus niet. Local-tokens van een gesloten kamer worden ingetrokken (`revokeCode`).
- Audit module-brede staat in de 12 MVP-games: niets gevonden dat twee instanties mengt (caches en scratch binnen één
  aanroep). Kermisknokkers, Rammelrand en Krochtkruipers luisteren via `touchArea()` alleen binnen hun eigen
  vak (zie de derde review). Bekend klein punt: een paar games laten op `window`-`pointerup` hun muisknop los (alleen merkbaar bij muis + touch tegelijk).
- Budget per vak (§5.4): schaduwkaart 1024² en 3D-resolutie max. 1,5 × devicePixelRatio. Deeltjes ×0,5 en dynamische
  resolutie zijn **niet** gebouwd: eerst meten op een echte laptop.
- Bij 3 spelers blijft het vierde vak leeg (geen overzichtsvak).
- De pane-kop is 28 px; tekst in de HUD van een klein vak schaalt met het canvas (niet apart begrensd).

**Na de risico-review (PR #16)**

- 'Klaar' van gasten volgt de kamerstaat van de hoofdspeler, zodat Start na elk potje vanzelf aangaat.
- START heeft een potjesnummer `n`; een vak neemt alleen snapshots en events van dat potje aan (`session.inGame`), en
  krijgt altijd de instellingen uit de START van de hoofdspeler.
- Herladen tijdens een spel: de pagina wacht maximaal 4 s op de gasten; komt iemand later terug, dan komt zijn vak er alsnog bij.
- Elke controller bestuurt zijn eigen vak, ook de cursor en het zijpaneel van bordspellen. Er is maar één focus op de
  pagina: staan twee spelers tegelijk in hun zijpaneel, dan pakt wie het laatst drukt de focus.
- Toewijzen met A werkt, de toewijzing blijft bewaard, en per gast is er een knop 'Kijk mee' / 'Speel mee'.
- Het toetsenbord gaat ook in games met eigen toetshandlers alleen naar speler 1 (`ctx.keyboard`).

**Na de tweede risico-review (PR #16)**

- Einde en nieuwe START gemist tijdens een wegval: `game-stage.js` mount het nieuwe potje (ook zonder splitscreen).
- Knalkanon houdt zijn terrein na herladen: `Session` bewaart een volledige snapshot (`fullSnap`).
- Kijkt de hoofdspeler mee en stopt de laatste gast, dan gaat het potje verder op het gewone scherm.
- 'Opnieuw proberen' brengt ook de gasten terug; is hun plek verlopen, dan gaan ze uit de lijst. ✕ werkt ook zonder verbinding.
- Toevoegen stopt met een melding als de verbinding wegvalt of er 10 s geen antwoord komt. Was JOIN al verwerkt, dan houdt de
  server die plek nog tot het einde van de grace periode (60 s) bezet.
- De muziek hoort bij het scherm, en elk bordvak heeft een eigen status-id.

**Na de derde risico-review (PR #16)**

- Laptop met touchscreen: een muisklik geldt alleen voor het eigen vak, en niet als hij op een balk of paneel valt
  (`touchArea` en `isGameTap` in `public/js/core/touch-area.js`; Rammelrand, Kermisknokkers en Krochtkruipers).
- Bordspellen: het raster van de cursor komt uit het eigen frame (`cursor.cols`/`rows` = getal of functie van `f`). Erger je
  niet!, Onthoud 'm, Mijnenveger en Pesten hadden module-brede staat. `test/split-boards.test.js` bewaakt dit.
- Tablet: zolang speler 1 geen telefoon of vrije controller heeft, staat er een melding met koppelknop in de lobby, bij
  spellen met een stick en als de volgende game nog niet vaststaat. Het blokkeert Start niet: er kan een toetsenbord aan zitten.
- Koppelblokken hebben eigen focussleutels (`pad-open-<n>`, `pad-hide-<n>`, `pad-unpair-<n>`).

**Gemeten (headless Chromium met software-3D, dus alleen werking)**

- `node tools/split-browsercheck.js`: Kart (3), Rammelrand (3), Kermisknokkers (2), Tuimelrace (3): toevoegen, koppelen,
  herladen in de lobby (iedereen terug op dezelfde plek), starten, elke telefoon geeft invoer voor alleen zijn eigen speler
  en die beweegt (gecontroleerd op de server), ✕ van een gast laat een bot overnemen, verlaten neemt het hele scherm mee,
  geen consolefouten, geen token in een adres.
- `botclients.js --local 3 --pad --chaos` (2 schermen × 3 spelers, elk een nep-telefoon): geen mislukte toevoegingen,
  reconnects of onverwachte sluitingen; gasten die tijdens een spel terug willen krijgen `LOCAL_FULL` (zoals bedoeld).
  Downlink per verbinding ≈ 2,6 kB/s in Neon Tikkertje.

**Alleen op een echte laptop/tv/telefoon te meten**

- Framerate met 2 en 4 vakken in Turbo Kart GP en Tuimelrace (doel 60 / ≥ 45 fps op Intel Iris Xe), met `?split-debug`.
- GPU-geheugen met 4 renderers, gedrag in een tv-browser of Chromecast-tab.
- Latency en jitter met 3–4 telefoons op één wifi.
- Controllers: volgorde en "druk op een knop" in Chrome, Firefox en Safari; trillen per controller.
- Leesbaarheid van de HUD in een vak van een kwart scherm op een tv op afstand.
