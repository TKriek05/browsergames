# CLAUDE.md – afspraken voor dit project

Timon's Arcade: multiplayer browsergames (2–6 spelers) met kamercodes. Eén Node.js-app serveert
`public/` en handelt WebSockets af op dezelfde poort.

## Commando's

- `npm run dev` – server met auto-restart (poort 3000)
- `npm test` – alle tests (`node --test "test/**/*.test.js"`)
- `node tools/botclients.js [--chaos] [--rooms N] [--duration S]` – stresstest tegen een draaiende server
- `node tools/botclients.js --pad --chaos` – elke nep-speler koppelt ook een nep-telefoon als controller
- `node tools/pad-browsercheck.js [--shots docs/img]` – Playwright: laptop + telefoon, speler beweegt met de telefoon
- `node tools/botclients.js --local 3 --pad --chaos` – splitscreen: elke nep-laptop is een scherm met 3 spelers (elk een nep-telefoon)
- `node tools/split-browsercheck.js [--shots docs/img] [--only id,id]` – Playwright: splitscreen, laptop + 2–3 telefoons (Kart, Rammelrand, Kermisknokkers, Tuimelrace), plus `reeks` (potjes na elkaar, herladen tijdens een spel) en `controllers` (`tools/split/scenarios.js`), `wegval`, `terrein`, `kijker` en `opnieuw` (`tools/split/comeback.js`)
- `node tools/gamepad-browsercheck.js [--shots docs/img] [--all] [--only id,id]` – Playwright: lobby en spellen met een nagebootste gamepad
- `node tools/brawl-balance.js [--games N] [--jobs 0] [--json f]` – Rammelrand-balans: bots headless tegen elkaar (zie `docs/brawl-balans.md`; alleen `tools/brawl/adapter.js` kent het roster)
- `node tools/duel-balance.js [--games N] [--level hard] [--matrix]` – Kermisknokkers-balans: winstpercentage per knokker (bots, headless)
- `node tools/tumble-courses.js [--seeds N] [--only id] [--where]` – Tuimelrace: slagingspercentage van de bots per baan
- `node tools/tumble-browsercheck.js [--courses a,b]` – Playwright: Tuimelrace, camera en first person (desktop + touch)
- `node tools/duel-browsercheck.js [--shots docs/img]` – Playwright: Kermisknokkers met een desktop- en een telefoonpagina
- `node tools/crypt-balance.js [--games N] [--bots hard] [--level zwaar] [--matrix]` – Krochtkruipers-balans: hoe vaak elke klasse de run haalt (twee bots, headless)
- `node tools/crypt-browsercheck.js [--shots docs/img]` – Playwright: Krochtkruipers met een desktop- en een telefoonpagina
- `node tools/stats-browsercheck.js` – Playwright: vangt de Umami-events op met een nep-Umami en toont ze
- `node tools/remote-browsercheck.js [--shots docs/img] [--a11y]` – Playwright: tv + telefoon als afstandsbediening in de lobby
- Browsercheck: Playwright staat globaal; start de server en open twee pages (zie README "Testen").

## Harde regels

- **Frontend:** vanilla JS met ES modules, HTML, CSS, Canvas. Geen framework, geen build-stap, geen bundler.
  Enige uitzondering: **three.js** voor 3D, vendored in `public/vendor/three/` (MIT, zie README daar); alleen
  `public/js/gl/renderer.js` importeert het.
- **Backend:** Node.js LTS, enige dependency `ws`. Geen Express/Socket.IO. Ook geen devDependencies.
- Geen database, geen accounts, geen cookies, geen externe CDN's/fonts/assets. Geen tracking, met één uitzondering:
  **cookieloze statistieken van de eigen Umami** (zie "Statistieken" hieronder), alleen als de server ervoor is ingesteld.
- Geen auteursrechtelijk materiaal: eigen namen, eigen pixel art (procedureel of eigen SVG), eigen WebAudio-geluiden.
- **Comments in het Engels, UI-teksten in het Nederlands.**
- Nooit `innerHTML` met (speler)data. Gebruik `h()` uit `public/js/core/ui.js` (textContent).
- CSP is strikt: geen inline `<script>`, geen `style="…"` in HTML. Dynamische stijl via `el.style.x = …`
  (CSSOM mag) of via data-attributen + CSS (zie `[data-color]` in `base.css`).
- Bestanden klein en gefocust (richtlijn: max. ± 500 regels; splits zodra een bestand twee taken krijgt). Tuning-waarden als constanten bovenaan het
  bestand of in `shared/constants.js`.

## Architectuur

- **Server-authoritative.** Clients sturen alleen input; server valideert alles (snelheid, zetten, scores).
- `shared/` bevat pure modules (geen DOM, geen Node-API's) die client én server importeren.
  De server serveert `shared/` onder `/shared/`. Imports vanuit `public/` gebruiken paden die op schijf
  kloppen, bijv. `../../../shared/x.js` vanuit `public/js/core/`; nooit absolute paden.
- **Cache busting:** de pagina laadt alles onder `/v/<build>/public/…` en `/v/<build>/shared/…` (spiegel van de
  schijf), dus elke relatieve import erft de build-versie. `buildId` = (`.build-id` +) een hash van de inhoud van
  `public/` en `shared/`. In productie (`NODE_ENV=production`) zijn die URLs een jaar cachebaar, in dev `no-cache`.
  Een verouderde pagina ververst zichzelf in de hub/lobby (`session 'outdated'`), tijdens een spel via een knop.
- **Protocol** (`shared/messages.js`): JSON `{ t, v, … }`; binair `[u8 type][u8 version]…`.
  Wijzig je het wire-formaat → verhoog `PROTOCOL_VERSION` in `shared/constants.js`.
- **Validatie** (`server/protocol.js`): elk C2S-type heeft een schema; alleen bekende velden worden
  gekopieerd. Nieuw berichttype = schema toevoegen (en eventueel aan `LOBBY_TYPES`).
- **Kamercodes en limieten:** een code blijft 4 letters (besluit december 2026: bestaande links, QR-codes en het
  invoerveld blijven werken). Raden wordt geremd in `server/ratelimit.js` (`JOIN_LIMITS`): na een reeks verkeerde codes
  wacht een adres steeds langer, en dan is het antwoord voor goede en foute codes gelijk; terugkomen met een sessietoken kan
  altijd. Alle limieten gebruiken `ipKey()` (`server/ip.js`, IPv6 per /64) en logs alleen `logIp()`, nooit een adres.
  Verkeerde codes tellen ook per /48 (`widerKey()`, 5 keer zo ruim). Bekend restrisico: de limieten voor verbindingen en
  kamers gelden alleen per /64, daarboven alleen de totalen van de server (`MAX_CONNECTIONS`, `MAX_ROOMS`), en netwerken
  groter dan een /48 tellen niet samen.
  Een kick weert dat adres 5 minuten uit de kamer, behalve als er nog iemand van hetzelfde adres meedoet (zelfde huis).
- **Realtime games:** 30 Hz simulatie, 20 Hz binaire snapshots, input via `InputQueue`
  (credits, geen speedhacks). Client: `Predictor` voor eigen entiteit, `SnapshotBuffer` (100 ms) voor de rest.
  Gedeelde fysica moet deterministisch zijn: alleen `+ - * /` en `Math.sqrt`, resultaat door `Math.fround`
  (zelfde precisie als de float32 in de snapshot). Geen `Math.random` in gedeelde fysica.
- **Bordspellen:** `realtime: false`, 10 Hz tick voor timers/bots, `snapshot(player)` per ontvanger
  (verborgen info!), `dirty = true` om een snapshot te pushen. Regels als pure modules in `shared/rules/`
  met `node --test`-tests. Zware AI (minimax) via `worker_threads` of strikt tijdsbudget.
- **Bots** draaien altijd op de server (`player.isBot`, `player.botLevel`: easy/normal/hard).
- **Eenmalige acties in realtime games** (een schot): JSON `{ t:'input', data }` → `onAction(player, data)`.
  Schoten dragen hun kijktijd mee (`serverNow() - INTERP_DELAY_MS`); de server spoelt terug met
  `server/lagcomp.js` (max. `MAX_REWIND_MS`).
- **Vangnet per kamer:** een fout in een game (`create`, `tick`, snapshot, invoer, `onLeave` en de andere hooks, botzet, `dispose`, sweep) gaat naar
  `room.fail()`: loggen, alleen dat spel stoppen, kamer terug naar de lobby. Nieuwe timers of promises in een game-module
  moeten hun fouten daar ook heen sturen. Een kick tijdens een spel laat een bot de plek overnemen; bots kicken kan alleen in
  de lobby. `test/robustness.test.js` laat per game in elke fase iedereen vertrekken.
- **Resultaten** voor de lobby: `{ title, columns, rows: [{ id, name, color, rank, values }] }`.
- **Arcade-basis (fase 5):** `server/games/arcade.js` (`ArcadeGame`: fases COUNTDOWN/PLAY/ROUND_END/END,
  `eachInput`, `endRound`, `finish`, `rows`) + client `public/games/common/arcade.js` (`createArcadeCore`).
- **Zware bot-berekeningen in realtime games** (Minigolf): als generator met een tijdsbudget per tick,
  nooit in één keer in `tick()`.

## Statistieken (Umami)

- Alleen met `UMAMI_URL` én `UMAMI_WEBSITE_ID` in `.env` (`umamiConfig` in `server/config.js`, ongeldig = uit; alleen
  `https:`, `http:` mag alleen voor localhost/127.0.0.1/[::1]). Zonder beide: geen script, geen CSP-wijziging, geen
  verzending (dev en tests dus nooit). Half ingevuld of afgewezen: één waarschuwing bij het starten (`umamiWarning`), nooit met de waarde erin.
- `server/http.js` vervangt `<!--umami-->` in `index.html` door één extern `<script defer>` (`umamiTag`) met
  `data-website-id`, `data-auto-track="false"`, `data-do-not-track`, `data-exclude-search` en `data-exclude-hash` (de URL bevat
  `?room=<code>`: die mag nooit mee). Alleen die ene Umami-origin komt in `script-src` en `connect-src`. De HTML-ETag
  en cache-sleutel hangen ook van de Umami-config af.
- **Paginaweergaven zijn virtueel** en komen alleen uit `stats.js` (`pageview`/`page`): `/` per paginalading, `/lobby` en
  `/spel/<id>` (titel = spelnaam uit de catalogus) van de host, één keer per kamer/potje. Automatisch tellen staat uit, anders
  telt het script ook zelf (dubbel, en met de echte URL). Sends voordat het `defer`-script geladen is wachten erop (max. 20).
- Events alleen via `public/js/core/stats.js` (aangeroepen in `hub.js`). Lijst van events en velden, en hoe je ze in Umami
  bekijkt: `docs/statistieken.md`. `payload()` controleert elk veld tegen `EVENTS`: een waarde uit een vaste lijst
  (catalogus-id, foutcode), een klein geheel getal of `ja`/`nee`; al het andere valt weg. Doet niets zonder
  `window.umami` en gooit nooit.
- Alles over de kamer meldt **alleen de host** (`roomChanged`, `gameStarted`, `gameEnded`), zodat niets dubbel telt. `lobby`,
  `party_mode` en `game_gekozen` wachten tot ze `SETTLE_MS` stilstaan of het spel start (volgorde funnel: lobby → start →
  einde). Per paginalading: herlaadt de host, dan tellen lobby en modus opnieuw. `reconnect`, `fout` en `apparaat` meldt elke
  speler over zijn eigen pagina.
- Het aantal gekoppelde telefoons is `phones` in `publicState()`: alleen een getal, niet van wie.
- **Nooit** namen, kamercodes, sessietokens, chat of spelinhoud meesturen; van de instellingen alleen `kaart` en `variant`. Nieuw
  event of veld = eerst in `EVENTS` in `stats.js`, in `test/stats.test.js` en in `docs/statistieken.md`.
- Controle: `node tools/stats-browsercheck.js` (nep-Umami, host + gast + telefoon).

## Telefoon als controller

- **Kernbesluit:** de telefoon is een extra invoerbron van de laptop, geen tweede speler. Telefoon →
  `BIN.PAD_IN` (10 B: seq u8, knoppen u16, ax/ay i8, mode u8, rx/ry i8) → server decodeert, klemt elke waarde en codeert
  opnieuw (in de message-handler, niet in de tick) als `BIN.PAD_OUT` naar `player.conn` van dezelfde speler; loopt die
  achter, dan houdt de server het pakket samengevoegd vast (`mergePad`) tot het volgende. `mode` (`PAD_MODE` in
  `shared/binary.js`): `STICK` = rx/ry is een rechterstick, `DELTA` = rx/ry is een beweging in pixels sinds het vorige pakket
  (kijken of trackpad; wat niet in ±127 past volgt in het volgende pakket, een herhaald pakket beweegt nooit twee keer),
  `CANCEL` = loslaten zonder actie (telefoon op slot of gedraaid, aanraking geannuleerd, nieuwe indeling, telefoon weg).
  Op de laptop kiest `gamehost.js` per game (`phonePad(id).mode`):
  - `stick`/`twin` → `Input.setRemote` voegt het samen met toetsenbord/gamepad/touch (knoppen OR, stick van de telefoon
    wint buiten het midden, korte tik telt, na `PAD_STALE_MS` zonder bericht alles los). Rechterstick → `state.rx/ry` (zoals
    een gamepad: Tank Tumult en Krochtkruipers richten zo); kijkbeweging → `input.takeLook()` × `PAD_LOOK_SENS` (Spetterveld, Verstoppertje).
    Daarna gewoon één `INPUT` per tick: voorspelling en `InputQueue` blijven gelijk.
  - `pointer` → virtueel pijltje (`public/js/pad-pointer.js`): BTN.A = linkerknop, BTN.B = rechterknop (`contextmenu`).
    Synthetische pointer-events alleen naar elementen **binnen het spelgebied** (`stage`), nooit naar invoervelden, labels,
    links, uitgeschakelde knoppen of `[data-pad="no"]` (hostacties zoals "Terug naar lobby"), met
    "capture" naar het element waar de knop omlaag ging, en hover-events als het doel verandert. Een nieuwe hostknop binnen
    het spelgebied krijgt `data-pad="no"` (test `test/pad-guards.test.js`). Een game roept `setPointerCapture` alleen aan
    als `e.isTrusted` (anders gooit hij voor de nep-id). Bij `CANCEL` of na `PAD_STALE_MS` stilte stuurt het pijltje
    `pointercancel` in plaats van `pointerup`/`click`; **een game doet bij `pointercancel` nooit een actie** (geen pijl,
    slag of schot; test `test/pad-cancel.test.js`).
  - `buttons` → `game.onPad(state)` (Quizkoorts: A–D, `ANSWER_BITS`).
- Koppelen: laptop `C2S.PAD_TOKEN` → eenmalig token (128 bit, 120 s; na verversen blijft het vorige nog `PAD_TOKEN_OVERLAP_MS` geldig, max. 2 open per speler, een geslaagde koppeling sluit het andere) in `PadRegistry`
  (`server/pads.js`, sleutel = sha256). QR = `https://<host>/pad#<token>`: het token staat in het fragment, nooit
  een kamercode. Telefoon `C2S.PAD_PAIR { token | resume }`; elke mislukking geeft `ERR.PAD_EXPIRED` en telt als verkeerde
  kamercode (`joinMissed`), tijdens een wachttijd ook voor een goed token `JOIN_LIMITED` (eerst die controle, dan pas het
  token gebruiken). Een geldige `resume` werkt altijd, ook tijdens een wachttijd. Bekend: ook een legitieme mislukking
  (resume na de grace periode, race koppelen/vertrekken) telt als verkeerde code; bewust, zie het plan.
- Kamerkant in `server/room-pad.js` (mixin): `conn.pad = { room, player }` (nooit `conn.room/player`), `player.pad`.
  Een telefoonverbinding mag alleen `PAD_PAIR`, `PAD_LEAVE`, `PING` en `PAD_IN`; al het andere is een strike. Een tweede
  telefoon vervangt de eerste (`PAD_STATE { replaced }`). Wegvallen = nulstaat naar de laptop en `resume` binnen
  `RECONNECT_GRACE_MS`; opruimen bij verlaten, kick, bot-overname, ontkoppelen en kamer dicht.
- **Nooit spelinhoud naar de telefoon:** alleen `PAD_OK`/`PAD_INFO { game, phase, name, color }` (via `padInfo`, niet
  `publicState`). Geen snapshots, events, room-state of kamercode. **Token en resume nooit loggen** (test in `test/pad.test.js`).
- Telefoonpagina `/pad` (`public/pad.html`, `js/pad.js`, `js/pad-sender.js`, `js/pad-controls.js`, `js/pad-layout.js`,
  `css/pad.css`): eigen lichte pagina, geen Umami (ook niet in de CSP), hergebruikt `core/net.js`. **Elke game uit de
  catalogus heeft een entry in `PADS` (`shared/pads.js`)**: `mode` `stick` | `twin` (+ `look: 'delta' | 'stick'`) | `pointer` |
  `buttons`, knoppen met `main` (één per game) en `shoulder`. Ook de bron voor `touchButtons` van de games; met `touch: 'arc'`
  (Kart, Luchtgevecht) zet `core/touch.js` de touchknoppen in het spel precies als de telefoon (`padLayout`, test `test/touch-arc.test.js`). Nieuwe game =
  entry in `PADS` (test `test/pads-layout.test.js` dwingt het af).
- Ergonomie (`pad-layout.js`, puur, test `test/pad-ergonomics.test.js`): liggend zwevende stick links-onder, hoofdactie het
  grootst in de duimhoek rechtsonder, de rest kleiner in een boog erboven, schouderknoppen bovenaan, niets in het midden
  (38–62 % van de breedte), tikdoelen ≥ 56 px (hoofdactie ≥ 72), ≥ 12 px ertussen; linkshandig spiegelt, drie knopgroottes
  (`local 'padSettings'`, ook de snelheid van pijltje en kijken). Labels max. 7 tekens, `labelSize` maakt ze passend. Twin: slepen rechts = kijken/richten, ook vanaf de vuurknop. Trackpad: slepen (versneld) = pijltje,
  tik = klik, lang drukken = rechterknop (alleen als de game BTN.B heeft), hoofdknop vasthouden + slepen = slepen.
- **Afstandsbediening in de lobby** (fase M1, `docs/plan-telefoon-beter.md` §10): de telefoon toont buiten een spel kruis/OK/
  Terug/Menu (`public/js/pad-remote.js`) en stuurt gewone `PAD_IN`. `hub.js` geeft `PAD_OUT` buiten het spelscherm aan
  `gamepads.setRemote` (alleen de eigen sessie, nooit een splitscreen-gast) en `gamepad-nav.js` ziet een extra controller.
  **Die komt nooit bij `[data-pad="no"]`**: kick, verlaten, koppelen, namen, splitscreen-blok, logo (test `test/pad-guards.test.js`).
  Nieuwe knop die de kamer verlaat, iemand weghaalt of koppelt = `data-pad="no"`, de bevestigingsdialoog ervan `dialog({ pad: false })`. Tv-modus (`body.tv`, `tv-mode.js`, `tv.css`).
- Laptop: koppelblok in `public/js/pad-link.js` (wit met inkt-stippelrand, "niet doorsturen" met rode streep, anders dan het gele kamerkaartje met de uitnodigings-QR), HUD-knop
  met telefoonicoon in `public/js/pad-overlay.js`; bij `localhost` een melding in plaats van een QR.
- Controle: `node tools/botclients.js --pad --chaos` en `node tools/pad-browsercheck.js` (Kart, Kermisknokkers, Krochtkruipers, Spetterveld, Tuimelrace, Vier op een rij,
  Quizkoorts, Mijnenveger, linkshandig).

## Echte controller (Gamepad API)

- Uitleg, tabel per spel en beperkingen: `docs/gamepad.md`. `gamepad*`-bestanden = echte controller, `pad*` = telefoon.
- **Elke game heeft een entry in `GAMEPADS` (`shared/gamepads.js`)**: `mode` `input` | `board` | `direct` | `answers` en `rows`
  (knoppen + tekst + `bit`/`dir`/`action`). De groep 'Controller' in de besturingslijst komt uit dezelfde entry; schrijf die
  nooit los in `controls.js`. Start (menu) en Select (besturingslijst) zijn van het systeem, geef ze geen spelactie.
- Alleen `public/js/core/gamepad.js` leest `navigator.getGamepads` (getest). Games gebruiken `Input` (rechter stick =
  `state.rx/ry`), of `ctx.gamepad` (`PadReader`: `pressed(actie)` en `went(knop)` vóór `sample()`).
- `gamepad-nav.js` geeft de controller per beeld aan dialoog, menu, zijpaneel, lobby of spel (`capture`); knoppen die bij de
  wissel nog ingedrukt zijn tellen pas na loslaten. Hij verplaatst de gewone focus en klikt gewone knoppen, dus een nieuw
  scherm werkt vanzelf met echte `button`s; `data-back="click|focus"` zegt wat B doet, `data-key` houdt de focus na een render.
- Trillen met `ctx.rumble?.('bump'|'hit'|'boom')`, alleen bij een treffer of botsing van de speler zelf.
- Bordspellen: `onPadAlt(button, api, f)` (X/Y) en `padPanel(f)` (wanneer de focus naar het zijpaneel gaat) in de kit-spec.

## Splitscreen (meer spelers op één scherm)

- Plan en besluiten: `docs/plan-splitscreen.md` (MVP gebouwd). **Elke speler op het scherm is een gewone speler** met een
  eigen verbinding, zitplek-token, `InputQueue`, rate limits en telefoon; er is geen nieuw invoerpad. De server kent alleen
  de groep: `player.group` = id van de hoofdspeler (alleen bij gasten, `group` in `publicState()`).
- Server: `server/local.js` (`LocalTokens`: eenmalig, 30 s, sha256, één open per hoofdspeler, nooit loggen) en
  `server/room-local.js` (mixin). `C2S.LOCAL_TOKEN` (alleen hoofdspeler, alleen lobby, plek vrij, < `MAX_LOCAL_PER_GROUP`)
  → tweede verbinding `JOIN { code, name, local }` (een sessie-`token` wint). Fout token = strike + `LOCAL_EXPIRED`, nooit
  `joinMissed`. Gasten zijn nooit host; hoofdspeler weg (vertrek, time-out, kick) = gasten mee (`vacate` geeft hun
  verbindingen terug); kick van een gast weert het adres niet. `C2S.LOCAL_REMOVE { id }` = eigen gast weghalen.
- Catalogus: **elke game heeft `split`** (`SPLIT` in `shared/catalog.js`: `grid` | `shared` | `turn` | `false`; test
  `test/catalog-split.test.js`), `SPLIT_TESTED` = de MVP-lijst. `split: false` (geheime info) start niet met 2+ van één scherm
  op een plek (`largestSeatedGroup` in `checkCanStart`) en `drawGame`/stemmen slaan die games over (`shared` in `headcount`).
- Client: `public/js/local-party.js` (`LocalParty`: extra `Session`s met `seatKey: null`, `localSeats` in sessionStorage
  voor herladen, gasten volgen 'klaar' van de hoofdspeler, controller per gast met "druk op een knop"), `local-lobby.js`
  (lobbyblok), `split-host.js` (één HUD-balk, raster uit `split-layout.js` (puur, getest), vakken met kleur/naam/📱/✕,
  één `createTicker()` voor alle loops, de muziek hoort bij het scherm en niet bij een vak, `sfx.setShared` ontdubbelt geluiden). Elk vak is een
  gewone `GameHost` met `pane: { keyboard, focusGame, pads, ticker, header }`: **het toetsenbord gaat nooit naar een gast**;
  `Input(keys, spec, { keyboard, pads })`, `Gamepads({ accept })`. Een game met eigen toetshandlers registreert die alleen
  als `ctx.keyboard` waar is (test `test/split-keyboard.test.js`).
- **De sockets van één scherm lopen niet gelijk.** De START van de hoofdspeler mount alle vakken; een gast kan dan nog in het
  vorige potje zitten. START draagt daarom een potjesnummer `n` en `GameHost` neemt alleen snapshots en events aan als
  `session.inGame(start)`. Vakken krijgen altijd de START (instellingen) van de hoofdspeler; 'klaar' en rol van gasten komen
  uit de kamerstaat van de hoofdspeler.
- **Welk potje er staat** beslist `public/js/game-stage.js` (getest), ook zonder splitscreen: START met hetzelfde `n` = terug in
  het lopende spel, een ander `n` = einde en start gemist, dus opnieuw mounten. Na herladen tijdens een spel wacht hij op
  `party.restored` (max. 4 s); zonder vakken (hoofdspeler kijkt mee, laatste gast stopt) komt het gewone scherm terug.
- Laat een JSON-snapshot iets weg dat niet veranderd is (terrein van Knalkanon), geef de state dan een `rev`: `fullSnap` in
  `session.js` vult het aan uit de vorige snapshot met dezelfde `rev`, zodat een later gemount vak alles heeft.
- Controllers: elk vak heeft een eigen `createGamepadNav({ pane })` met de controllers van die speler (bord en zijpaneel); de
  nav van de pagina doet alleen menu, dialogen en lobby. Tijdens "druk op een knop" (`waitingPad`) negeert hij die druk.
- **Game-clients blijven per instantie:** geen module-brede staat die per frame of tussen frames per speler verschilt
  (layout, klikvlakken, camera) en geen vaste DOM-id's; caches en scratch binnen één aanroep mogen. Twee instanties staan
  naast elkaar op één pagina. Luisteren naast het canvas (touchlaag) gaat via `touchArea`/`isGameTap` (`core/touch-area.js`),
  nooit op `.view--game`; `cursor.cols`/`rows` van een bordspel zijn een getal of een functie van `f`
  (`test/split-boards.test.js`).
- Geen touchknoppen per vak: op een tablet meldt de lobby dat speler 1 ook een telefoon of controller nodig heeft (`needsPad`).
- Alleen de `Session` van de pagina zelf meldt statistieken (`lokaal` bij `game_start`); gasten melden niets.

## Party-lobby

- Een kamer is niet vast aan één game: de host wisselt in de lobby met `C2S.GAME`. `Room.selectGame` zet
  `gameId/meta/module/settings` (instellingen per game onthouden in `settingsByGame`) en `_fitSeats` past de plekken
  aan: bots gaan eerst naar de bank (`benched`, komen terug bij een grotere game), daarna kijken de laatste joiners mee.
- `room.party = { mode: 'free'|'vote'|'random'|'tournament', order: 'random'|'host'|'vote', length, pool, draws, tournament }`,
  pure regels in `shared/party.js` (`gameFits`, `drawGame`, `voteWinner`, `scoreGame`, `champions`); het party-gedrag
  van de kamer staat in `server/room-party.js` (mixin op `Room.prototype`). Willekeurig: na elke **afgemaakte** game trekt
  de server een nieuwe (`drawNext`, `draws++` = roulette in de lobby). Toernooi: winst (rank 1) telt, plaatspunten
  (n-1 … 0) beslissen bij gelijke stand; afgebroken games tellen niet.
- Stemmen: iedereen (geen bots) stuurt `C2S.VOTE { game? }` (zonder game = stem intrekken); `player.vote` staat in de
  publieke room-state. In `vote`-modus (of toernooi met `order: 'vote'`) kiest `_applyVotes` meteen de leider en negeert de
  server `GAME`/`DRAW` van de host; in `free` zijn stemmen advies. Bij willekeurige trekkingen wordt niet gestemd. Stemmen
  worden gewist bij `start()`.
- `room.autoReturn` (party-modus ≠ free): bordspellen gaan na één potje zelf terug naar de lobby (geen rematch).
- CREATE zonder `game` = party-lobby (`mode` optioneel). Client: `public/js/party.js` (gamekaart, roulette, gamekiezer,
  pool, toernooistand) naast `public/js/lobby.js`.
- `node tools/botclients.js --party --clients 2` wisselt steeds van game: goede rooktest voor alle game-modules
  (`--vote --clients 3` doet hetzelfde via stemmen).

## Bordspellen (fase 1)

- Regels: `shared/rules/<id>.js`, puur en onveranderlijk (`apply` geeft een nieuwe state terug).
  `info` uit `apply` is publiek; alles wat geheim is (Zeeslag-vloot) alleen via `view(state, seat)`.
- Dobbelstenen en ander toeval alleen via de `rng` die de server meegeeft (tests gebruiken een vaste rng).
  Spellen met geheime informatie krijgen `secretRng()` (`server/games/hide-rng.js`), nooit `createRng()`: die is te klein om
  iets geheim te houden. Tests zetten `settings.seed`.
- Schaken: `shared/chess/position.js` (0x88, make/unmake). Perft-tests nooit laten verslechteren.
- Bots: `server/ai/<id>.js` → `pick(state, seat, level, rng, timeScale)`; `worker: true` = draait in `server/ai/pool.js`:
  `AI_WORKERS` threads (1 in productie), één zoekopdracht tegelijk per adres, om de beurt, en alleen bij een wachtrij een
  kortere denktijd (`timeScale`).
  Bots mogen alleen zien wat hun seat mag zien (gebruik `rules.view`).
- Client: `createBoardModule(spec)` uit `public/games/board/kit.js`; houd lokale UI-state in `f.local`.
- `simultaneous: true` in de regels = iedereen tegelijk (geen beurten, bv. Mijnenveger); `botPace` = seconden per botzet.
- Dammen voor 4: `shared/rules/checkers4.js` (kruisbord, arm per stoel via `state.arms`, wie niet kan zetten is af en zijn
  stukken gaan van het bord, `ranking` in het resultaat); bot = max-n met tijdsbudget in `server/ai/checkers4.js`.
  De client draait het bord zodat je eigen arm onderaan ligt (`toView`/`fromView`).
- Merknamen vermijden: "Erger je niet!" i.p.v. het merk mens-erger-je-niet, "Reversi" i.p.v. Othello.

## 3D (three.js)

- `public/js/gl/`: `mesh.js` (low-poly MeshBuilder, vertexkleuren, emissive, tint), `renderer.js` (three.js achter een
  kleine immediate-mode API: `mesh`, `update`, `begin`, `draw`, `points`, `clearDepth`, `camera`, `project`,
  `groundPoint`, `setColors`), `mat4.js`, `particles.js`. Games gebruiken nooit rechtstreeks three.js.
- De renderer hergebruikt gepoolde three.js-objecten en rendert het frame in een microtask na `render()`.
  Echte schaduwen van de zon (`r.shadows === true`: geen geschilderde blob-schaduwen meer); het schaduwgebied volgt de
  camera, eventueel handmatig via `setColors({ shadow: { span, ahead } })`.
- Overlay (bv. eigen wapen in first person): `r.clearDepth()`, alles daarna komt over de wereld.
- Vlakken die samenvallen geven z-fighting: leg de grond eromheen een fractie lager (zie Tank Tumult/Boemstad).
- WebGL 2 is nodig (three.js); zonder geeft `createRenderer3D` `null`.
- `meta.gl = true`: `view.glCanvas` (WebGL, lage resolutie, pixelated) met `view.canvas` als 2D-HUD erboven.
- Spelwereld is 2D (x, y) → 3D (x, 0, y). Fysica blijft 2D en deterministisch in `shared/physics/`.
- Geen WebGL 2? `createRenderer3D` geeft `null`: val terug op een eenvoudige 2D-weergave.
- Lucht: `setColors({ sky, fog, light, sun: { …, retro? }, clouds })`. Zon is standaard gewoon; `retro: true` = synthwave-strepen.

## Stijl per game

- Elke game heeft een eigen sfeer die bij het spel past; neon alleen waar het in de naam zit (Neon Tikkertje).
  Voorbeelden: Turbo Kart GP = zonnige circuits per thema (`theme` in `shared/maps/kart-tracks.js`),
  Tank Tumult = legerterreinen per arena (`public/games/tanks/theme.js`), bordspellen = hout/vilt/papier/karton.
- Bordspellen: gebruik de oppervlakken uit `public/games/board/draw.js` (`woodTable`, `woodSquare`, `boardFrame`,
  `feltTable`, `dropShadow`) in plaats van een donkere achtergrond met glow.
- De site zelf (hub, lobby, zijpaneel, overlays, /pad) houdt de huisstijl "de kaartjeskraam" (`docs/ontwerp-ui/`): tokens in `base.css`, iconen uit `core/icons.js`, puntjestekst uit `core/dots.js`, papier = klasse `papier`, rood alleen voor de ene actie. Geen emoji als icoon.
- **Pixel of scherp:** pixel-art alleen waar het de stijl is (Neon Tikkertje, Kwek Kwek Knal, Ruimtegolf).
  Alle andere games gebruiken `meta.pixelated: false`: 3D op schermresolutie met anti-aliasing, 2D met
  vectorvormen, `drawText` uit `core/hudtext.js` (gewone letter, zelfde aanroep als de pixelfont),
  `createSharpLayer(view, draw)` voor vaste achtergronden en `createFx({ smooth: true })`.
- 3D-deeltjes: `particles.draw(r, scale, additive)`; additief alleen voor vuur/vonken, rook en stof normaal.

## Nieuwe games (fase 6)

- **Spetterveld** (`paintball`): first person in 3D. Een veld is een level `{ width, height, spawns, pads, solids }`
  met blokken/cilinders `{ z0, z1 }` (`shared/maps/paintball-arenas.js` klassiek, `paintball-levels.js` groot, bouwstenen
  in `paintball-build.js`: `stairs`, `building` met deuren/ramen/verdiepingen/trapgat, `merlons`, `mirrorPoint`).
  Beweging gedeeld (`shared/physics/paintball.js`): zwaartekracht, springen (BTN.X), traptreden tot `STEP`, plafonds,
  houding `stance` (staan/bukken/liggen: lager, trager; BTN.Y = Shift wisselt rond, BTN.R = C bukken, BTN.L = Z liggen;
  opstaan alleen met ruimte boven je; `s.prev` voor de toggles, alles in één u8 `body` in de snapshot);
  3D-stralen (`raycast`, `rayPlayer`, `lineOfSight`). Camera = `r.camera()` op ooghoogte met pitch; de eigen marker
  wordt na `r.clearDepth()` getekend. Schoten als JSON-actie `{ a, p, t, x, y, z }` met lag compensation in 3D (`LagHistory`
  heeft z); de server vertrouwt het meegestuurde oog tot `MAX_SHOT_OFFSET` en nooit door een muur heen. `{ p }` = kijkhoek
  voor de anderen. Bots: navigatiegraaf over alle hoogtes (`server/games/paintball-nav.js`, cellen van 4, lopen/springen/
  afspringen, afstandsvelden gecachet per doel). Test: elke vloer, spawn en pad bereikbaar; bots halen elke pad.
  Game-specifieke toetsen via `meta.keys` (→ `new Input(meta.keys)`, extra acties met `input.pressed('turnLeft')`).
  Stijl: verf als geometrie (`public/games/paintball/splat.js`, in brokken van 24 per mesh, alleen de nieuwste wordt
  herbouwd), verfvlekken op spelers per treffer, velden `haven`/`avond` in `world-extra.js`. Power-ups op de `pads`
  van elk veld (`server/games/paintball-powers.js`); sprint zit als `boost` in de gedeelde runner-status.
- **Quizkoorts** (`quiz`): eigen server-module (`realtime: false`); de vragenbank staat alleen op de server
  (`server/games/quiz-questions.js`), het goede antwoord gaat pas mee bij de onthulling. Catalogus-soort `kind: 'quiz'`.
- **Knalkanon** (`artillery`): beurtspel met eigen server-module; het terrein (720 hoogtes) gaat alleen in de
  snapshot als het veranderd is (`sentRev` per speler, reset bij reconnect).
- **Pinguïnbotsen** (`penguins`) en **Hapvis** (`fish`): voorspelde eigen beweging, botsen/opeten alleen op de server.
  Hapvis-plankton staat op vaste plekken uit de seed; de snapshot stuurt alleen een bitmasker.
  Pinguïnbotsen-botsingen in `server/games/penguins-collide.js`: paden in sub-stappen (niemand glijdt door een ander),
  daarna ontwarren; wie niet botst eindigt exact waar de voorspelling hem zet. Een dash-duw geeft `stun` (gedeelde
  status, voorspeld). Power-ups in `server/games/penguins-powers.js` (turbo/ijzers gedeeld, zwaar/handschoen server).
  Hapvis-power-ups (instelling `powerups`): `server/games/fish-powers.js`; turbo zit als `boost` in de gedeelde
  visstatus (voorspeld), stekels/magneet/dubbel zijn servertimers (u8 ds in de snapshot).
- Boemstad-maps: tekst-layouts in `shared/maps/bomber-arenas.js` (`#` muur, `~` water, `T` boom/toren, `.` open,
  `,` altijd vrij, `B` blok); het uiterlijk per map in `public/games/bomber/themes.js`. Een test controleert dat
  spawns vrij zijn en alle open vakjes bereikbaar. Map-index staat in de snapshot (`wissel` = elke ronde een andere).
- **Kladderkoning** (`kladder`): verfgrid 60 × 40 alleen op de server; elke snapshot draagt de wijzigingen van de laatste
  3 ticks plus één volledige strook (8 stroken, RLE), zodat een client die snapshots mist binnen 8 snapshots weer klopt.
  De client tekent de verf als bolletjes per cel op een eigen laag die alleen bij wijzigingen opnieuw wordt getekend.
- **Raak de Roos** (`archery`): eigen server-module (`realtime: false`, zoals Knalkanon) met een 3D-client (`meta.gl`,
  `input: false`, eigen muis/toets/touch-besturing). Pijlvlucht in `shared/games/archery.js` (`flyArrow`, `solveAim`); de
  client stuurt `{ yaw, pitch, draw, t }`, de server vliegt en scoort. Het vizier is ingesteld op volle trek zonder wind.
- **Verstoppertje** (`hide`): realtime, 3D. De voorwerpen van een ronde komen uit een seed (`generateSpots` in
  `shared/games/hide.js`, kaarten in `shared/maps/hide-maps.js`); een verstopper neemt de plek van één voorwerp in (zelfde
  soort en houding), dus er komt nooit een voorwerp bij of ontbreekt er een. **Niets mag de zoeker verklappen wie waar zit:**
  per view een eigen snapshot (`viewOf`: 0 = publiek voor zoeker en toeschouwers, altijd even groot; 1 = verstoppers en
  gevonden spelers, plus iedereen na de ronde), voorwerpen als vaste aantal `[id, x, y]` per snapshot (bewogen eerst, daarna
  een ronddraaiende cursor, id's oplopend), events alleen met een voorwerp-id (`poke`, `wob`), punten van verstoppers pas
  zichtbaar bij de onthulling, de zoekerbot krijgt alleen de publieke view (`pub`). In de verstopfase staan voorwerpen stil
  en ziet de zoeker niets. Bewegen is zichtbaar (bewuste afweging), maar een verstopper beweegt met precies dezelfde duw als
  "spoken" (willekeurige voorwerpen wiebelen/schuiven, verstoppers inbegrepen; een paar rusteloze voorwerpen wiebelen in het
  ritme van een taunt). Een taunt verklapt bewust ongeveer waar je zit (afweging van de speler, levert een punt op), maar wijst
  nooit één voorwerp aan: dezelfde tick wiebelen `HAUNT.TAUNT_DECOYS` willekeurige andere voorwerpen mee. Taunts en wiebels gaan pas na de tick en gesorteerd de deur uit (timing!). De rondeseed is publiek,
  dus spoken en bots gebruiken een geheime 128-bit rng (`server/games/hide-rng.js`); `settings.seed` maakt tests deterministisch. Voorwerpen staan en
  schuiven nooit in `keepClear` (doorgangen, startplek van de zoeker; nieuwe kaart = die vakken invullen) en houden `PROP_GAP`
  onderling, zodat de zoeker (`SEEK_PROP_R` tegen voorwerpen) overal bij kan: een test controleert dat elk voorwerp aan te
  tikken is. Muren gaan in `stepMover` als laatste. Hetzelfde voorwerp nog eens missen kost geen tijd. Tests in `test/hide.test.js` bewijzen o.a. dat de zoeker-snapshot byte-gelijk is bij andere plekken.
- **Luchtgevecht** (`dogfight`): vliegen in echt 3D (x, y, hoogte `z`; getekend op (x, z, y)). Gedeelde fysica
  `shared/physics/dogfight.js`: koers `h` als index 0..4095 in een richtingstabel (letterlijke cos/sin, geen trig), neusstand
  `p` als geheel getal ±120 in dezelfde tabel (`pitchCos`/`pitchSin`, 1 stap = 4 koersstappen); x/y/z en snelheid op 1/32,
  dus exact op de draad. De stick geeft een gewenste neusstand, loslaten = langzaam vlak. Geen gas: snelheid komt uit hoogte
  (zwaartekracht langs de neus tegen weerstand naar kruissnelheid). Zee (`Z_MIN`) en plafond (`Z_MAX`) zijn zachte grenzen.
  Bergen zijn kegels (`isl.cones` → `conesOf`, vlakke array van `CONE_STRIDE`): `pushOut` in de fysica, `rayCones` voor
  kogels, zicht en lock. Het getekende terrein (`public/games/dogfight/terrain.js`) komt uit dezelfde kegels; al het andere
  op een eiland blijft onder `Z_MIN`. Eilanden uit een 16-bit seed (`makeIslands`, geen trig); klok, seed en scores gaan 1×/s
  mee (en bij een faseovergang). Kogels nooit in de snapshot: elk schot één keer als record van 8 bytes (`writeShot`), beide
  kanten vliegen het met `bulletAt`. De kijktijd reist mee in het `aim`-veld van de input (`viewTimeToAim`); de server test
  kogels tegen de teruggespoelde doelen (`dogfight-shots.js`; `LagHistory` bewaart z en in `w` of het doel onraakbaar was).
- **Rammelrand** (`brawl`): platform-vechtgame in zijaanzicht (x opzij, y omhoog; 3D-client met vaste, zoomende camera).
  Podia, bewegende plankjes en gevaren (lamp, stempels, regenwater, wind, trein) in `shared/maps/brawl-stages.js` als pure
  functie van de podiumtick k = de tick in de snapshotkop, dus gratis. **Moveset als frame data:** actie-id's en de normale
  aanvallen in `shared/games/brawl-moves.js` (formaat bovenin: `hits` met venster f0–f1, eventueel bewegende cirkel x1/y1,
  `both`, `every` voor multi-hit; `cancel`/`jc`/`dc` = cancel-vensters die alleen na een treffer gelden, `iasa`, `land`,
  `charge`, `helpless`, `once`, `dive`, `armor`, `counter`, `fx`). **Eén bestand per vechter** in `shared/games/brawl-roster/<id>.js`
  (stats, schaling `reach`/`power`/`slow`/`heavy`/`land`, eigen moves en specials, optioneel `bot`), opgebouwd door
  `brawl-build.js`; eigenschappen (zweven, muursprong, luchtdash, hurken …) en effecten (schoten/mijnen/valstrikken/kapstok,
  reflector, teleport, zelfbuff, veld, brand, geluk, commandogreep) als data in `brawl-effects.js`. Formaat en stappenplan:
  `docs/brawl-roster.md`. Schoten en geplaatste dingen: `shared/games/brawl-shots.js` (`flyShot`; records van 12 B, één
  keer bij ontstaan, 2 B als de server er een weghaalt, beide kanten vliegen; 1×/s in de
  langzame sectie alle levende, de client trekt zijn lijst gelijk) en `server/games/brawl-shots.js` (raken, `reflect`, max. 24); de client houdt ze bij in `public/games/brawl/shots.js`. Knoppen: A aanval, R smash, B speciaal,
  L grijpen, Y schild/ontwijken/tech, X springen; aanval kiezen gebeurt in `startAction` (`shared/physics/brawl-act.js`) uit
  richting + lucht/grond, met inputbuffer, dash (dubbeltik) en jab-ketting. Fysica in `shared/physics/brawl.js` (stand op
  1/256, exact over de lijn, eigen klok `s.k` per vechter zoals Tuimelrace, `MAX_BEHIND` 10). Alleen bewegen en acties zijn
  voorspeld; treffers, schade, terugslag (`knockback`: (kb + kg·%)·lading·gewicht, DI ±15°, rage, stale moves over de laatste
  9 treffers), hitstun, combo-teller, grijpen/gooien, items en gevaar-treffers beslist de server (`server/games/brawl-hits.js`,
  `brawl-items.js`); die schrijft de uitkomst in de staat (`launch`/`block`/`confirm` voor de cancels/`grabbed`/`release`).
  Treffers gaan via `LagHistory` met de kijktijd in `aim`; alle treffers van een tick tegelijk (ruilen kan).
  Snapshot per ontvanger (`viewOf`): anderen 7 bytes (+1 combo-byte in hitstun), jijzelf volledig; actie 6 bits, tick 6 bits;
  timer, levens, punten, modus en gekozen vechter 1×/s of bij wijziging. Vechter kiezen in het aftellen met `{ pick, ok }`.
  Bots (`server/games/brawl-bots.js` + `brawl-bot-moves.js`: welke input welke move geeft, combo-routes, plannen per vechter)
  kennen de anderen alleen via `BotEyes`, nooit via `o.s`; in training (`mode: 'training'`) staan ze als oefenpop. Client:
  invoer in `steer.js` (W/↑ wacht 3 ticks op een aanvalstoets, muis: klik/vasthouden/Alt/Shift), houdingen per actie in
  `poses.js`, effecten in `scene-fx.js`, comboteller in `view.js` (`comboTrack`). Anderen worden getekend waar de server ze
  beoordeelt (`placeOther`). Nieuwe vechter: zie `docs/brawl-roster.md` (shared + client roster-bestand, achteraan in de index; max. 16 op de
  draad: 4 bits; bots leiden hun plan af uit de data); nieuw podium: `BRAWL_STAGES` + set in `sets.js`/`sets-extra.js`
  (vaste vloeren + plankjes ≤ 7, max. 8 podia). Een test laat elke vechter elk podium halen en vanaf de rand terugkomen.
  **Parcours** (`mode: 'parcours'`, `BRAWL.MODE.COURSE` = 3 op de draad): drie podia na elkaar in één potje. Regels puur in
  `shared/games/brawl-course.js` (vaste reeksen `COURSES` + `willekeurig` = 3 verschillende uit de seed, `ROUND_FORMATS`
  korte levens of tijd per podium, punten 3/2/1/0, totaal: hele rondes gespeeld → punten → eraf
  geslagen → minst gevallen; `courseRanking` voor uitslag én kaart, de kaart krijgt de totalen via event `stand`), serververloop als mixin in
  `server/games/brawl-course.js`: ronde beslist → `ROUND_END` (tussenstand + schets van het volgende podium, event `roundEnd`
  met de rondepunten) → `nextRound` wisselt het podium, ruimt alle schoten/mijnen/kapstokken op (`_dropShots`; de client leegt zijn
  schotenlijst bij een nieuw podium) en zet iedereen op de start → kort `COUNTDOWN` → `PLAY`; na ronde 3 `END`.
  **Vechters blijven het hele parcours dezelfde** (kiezen alleen in het eerste aftellen). Intern speelt een ronde gewoon als
  LIVES of TIME (`this.mode`), `this.course` geeft het parcours aan; geen teams. Snapshot: alleen in de slow-sectie u16 (ronde,
  tijd-vlag, 3 podia) + n × u8 parcourspunten. Client: kaart in `public/games/brawl/course-hud.js`. Lobby-instellingen kunnen
  `showIf: { key: [waarden] }` hebben (`settingVisible` in `shared/settings.js`).
- **Kermisknokkers** (`duel`): 1-tegen-1 vechtgame in 2D (vectorpoppetjes, `meta.pixelated: false`), plan in
  `docs/plan-kermisknokkers.md`. Bewust een **eigen kleine motor**, los van Rammelrand (die is gebouwd op platforms,
  procenten en terugslag): gedeelde fysica `shared/physics/duel.js` (lopen, springen, bukken, blokken, aanvallen, buffer,
  cancels na een treffer, de beweging van een special; stand op 1/256, exact over de lijn), waarden/acties/basisaanvallen
  in `shared/games/duel.js`, **het roster als data** in `shared/games/duel-roster.js` (10 knokkers, volgorde = nummer op de
  draad, alleen achteraan toevoegen; per knokker `stats` en één `special` van een soort uit `SPECIAL_KINDS`: shot, rush,
  rise, counter, grab, tele, heal, charge). Iedereen dezelfde knoppen: A licht, B zwaar, L speciaal, X springen (stick
  omhoog ook), Y blokkeren; gebukt = laag (CLP/CHP), in de sprong = hoog (JLP/JHP). Staand blok houdt geen lage klap
  tegen, gebukt geen hoge. De server (`server/games/duel.js` + `duel-hits.js`) beslist treffers (lag compensation met
  `LagHistory`, kijktijd in `aim`), blokken, combo-schaling, knockdowns, projectielen, genezen, vertragen, tegenaanval,
  pantser en duwen (lijven overlappen niet), en schrijft de uitkomst in de staat (`hurt`/`launch`/`blockHit`/`confirm`).
  Per stapronde (hoogstens 2 inputs per vechter per tick) stappen eerst beide vechters, dan worden alle treffers samen
  toegepast (eerlijk ruilen). Staat de verdediger tegen het hek, dan schuift de aanvaller terug (geen eindeloze hoekcombo).
  Eén eigen projectiel tegelijk: zolang het vliegt (`s.sh`, niet op de draad, de client leidt het af uit de projectielen)
  start een schietstreek niet (`specialReady`).
  Duwen zit bewust niet in de voorspelling (de server verdeelt de overlap; tegen de ander aan lopen geeft een kleine,
  gladgestreken correctie); al het andere eigen bewegen is exact voorspeld (getest).
  `GAME_LIMITS.duel = { min: 2, max: 2 }`: de rest kijkt mee. Kiezen in het aftellen van ronde 1 (`{ pick, ok }`), daarna
  vast. Beste van 3/5 (`wins`), rondetijd (`time`); tijd op = meeste leven (in procenten) wint, gelijk = niemand.
  Bots (`server/games/duel-bots.js`) zien de ander met een reactievertraging per niveau en gebruiken elke special op een
  eigen manier. **Balans:** `test/duel-balance.test.js` eist 30–70 % winst per knokker (bots hard én normaal); verander je
  een knokker, draai dan `node tools/duel-balance.js --games 10` op alle niveaus. Client: `rig.js` (poppetje), `looks.js`
  (uiterlijk per knokker, zelfde volgorde als het roster, getest), `poses.js`, `stage.js` (kermisplein, twee lagen met
  parallax), `hud.js` (balken, klok, kiezer), `shots.js`. Touch: vijf knoppen als laag blok (3 onder, 2 erboven;
  `main` in `shared/pads.js` = 72 px in de duimhoek, de rest 60 px, CSS in `game.css`); `cameraTarget` kijkt dan verder langs
  het rechterhek, zodat de knokker daar naast de knoppen staat. De kiezer verwerkt alleen tikken op canvas of touchlaag.
- **Krochtkruipers** (`crypt`): co-op roguelike voor twee in 2D (vector, `meta.pixelated: false`), plan in
  `docs/plan-krochtkruipers.md`. `GAME_LIMITS.crypt = { min: 2, max: 2 }`. Een run = `rooms` kamers (`LENGTHS`), de laatste is de
  baas; fases van `ArcadeGame`: COUNTDOWN (klasse kiezen voor kamer 1) → PLAY → ROUND_END (verbetering kiezen) → …
  Kiezen via `onAction` (`{ pick, ok? }`), de fase bepaalt wat het betekent. Kamers in `shared/maps/crypt-rooms.js`: puur uit
  (runseed, kamernummer), alles bereikbaar (test); tegel `PIT` houdt voeten tegen, geen schoten. Lopen en ontwijken in
  `shared/physics/crypt.js` (1/64, exact op de draad en dus exact voorspeld); `spd`, `cdMax` zet de server. **Klassen, monsters
  en verbeteringen zijn data** in `shared/games/crypt.js` (index = waarde op de draad: alleen achteraan toevoegen; max. 8
  monstersoorten, 16 schotsoorten, 16 verbeteringen); de waarden van de vaardigheden staan bovenin `server/games/crypt-powers.js`.
  Mikrichting (10 bits) en kijktijd (6 bits, stappen van 6 ms) delen het `aim`-veld (`packAim`/`unpackAim`); alleen aanvallen
  die meteen raken gaan via `LagHistory`. Monsters (`crypt-foes.js`): 48 vaste plekken, bitmasker + 6 bytes per levend monster,
  `slot * 4 + gen` als sleutel; ze lopen recht als de weg vrij is en anders over één afstandsveld per held (`crypt-nav.js`).
  Raakflitsen en sterfgevallen leidt de client af uit twee snapshots; events alleen voor knallen, golven, neer/op.
  Na 150 s (baas 240 s) dringt het duister op, zodat geen kamer eeuwig duurt (test). Samen winnen of verliezen: iedereen rang 1.
  **Balans:** `test/crypt-balance.test.js` eist per klasse hoogstens 22 procentpunt afwijking van het gemiddelde; verander je een
  klasse of monster, draai dan `node tools/crypt-balance.js --games 12 --matrix`. Client: `world.js` (kamerlaag, licht),
  `actors.js` (alle tekeningen), `hud.js` (panelen, kaarten); op touch zoomt de kamer in en schuift het beeld naast de knoppen.
- Pesten: `shared/rules/pesten.js` + `server/ai/pesten.js`; kaarten als vectorvormen in `public/games/pesten/cards.js`.
- **Tuimelrace** (`tumble`): 3D-hindernisbaan. Banen in `shared/maps/tumble-courses.js` (`buildCourse(id, seed)`: dozen
  met beweging/kanteling/lopende band en gevaren veger/molen/hamer, periodes in hele ticks), fysica in
  `shared/physics/tumble.js`. Alles wat beweegt is een pure functie van (baan, seed, tick k); hoeken via `sinTurn`
  (eigen polynoom, geen `Math.sin`). Elke loper heeft een eigen baanklok `s.k` in de voorspelde staat (+1 per toegepaste
  input), zodat voorspelling en server dezelfde obstakelstand zien; loopt die klok meer dan `MAX_BEHIND` achter, dan
  stapt de server met lege input bij. Staat is gekwantiseerd (1/256) en gaat exact over de lijn. Snapshot per
  ontvanger (`viewOf(player)` geeft de speler zelf, zie `gameloop.js`): alleen je eigen loper met volledige staat, geen obstakels.
  Bots (`server/games/tumble-bots.js`) simuleren een paar kandidaat-inputs vooruit, max. 3 beslissingen per tick.
  Test: elke baan is te halen (bot), spawns nooit in een obstakel, obstakels periodiek.
  Zestien banen: zes in `tumble-courses.js` + `tumble-courses-extra.js`, de rest elk in een eigen bestand
  `shared/maps/tumble/<id>.js` met het uiterlijk (thema, details, decor) in `public/games/tumble/looks/<id>.js` (formaat bovenin
  `looks/index.js`, bouwstenen in `looks/parts.js`). Vol: baan-index 4 bits, en `num` + `total - 1` elk 4 bits in de snapshotkop;
  een zeventiende baan vraagt een ander formaat. Een bewegende doos hoger dan een opstapje (`dodgem`, `cow`) duwt je opzij zonder
  klap; `cvy > 0` = band vooruit. Na een nieuwe of gewijzigde baan: `node tools/tumble-courses.js --only <id> --where`
  (slagingspercentage per botniveau en waar ze vallen). Doos-eigenschappen `ice` (weinig grip, `TB.ICE_ACCEL`),
  `bounce` (trampoline: lanceert met die snelheid, `EV.BOUNCE`; springen erbij = `BOUNCE_BOOST`), `cvx` (stroming opzij)
  en per baan `C.g` (zwaartekracht, Sterrenstation). Baan-index zit in de bovenste 4 bits van de fase-byte (max. 16 banen);
  `course: 'tour'` = 3 willekeurige verschillende banen, `'alles'` = allemaal. Thema's in `public/games/tumble/themes.js`,
  decor in `scenery.js`. Bots zien een stuit als landing (simulatie stopt bij `EV.BOUNCE`).
  **Camera** (alleen client): `camera.js` (puur, getest) draait om de loper (`yaw`) en gaat over in first person (`blend`);
  de stick is relatief aan de camera en wordt met `toWorld` een wereldrichting vóór voorspelling en verzenden, dus de server
  weet nergens van. `look.js`: rechtermuisknop slepen, in first person pointer lock, op touch slepen buiten de joystick;
  daarnaast Q/E, rechterstick en het kijkvlak van de telefoon (`twin`, `look: 'delta'`). BTN.X (V/OOG) = first person, BTN.Y (C) =
  recht vooruit; ook na een val of een nieuwe baan staat hij recht. In first person: alleen handen en voeten, een ring waar
  je sprong neerkomt (`findLanding` met de gedeelde fysica); reduced motion = geen overgang, wiebel of kanteling.
  Zonder WebGL 2 (2D-terugval) staat camera draaien en first person uit; bij de finish, `END` en terug naar de achtervolgcamera
  komt de muis vrij (`freeMouse`). `test/tumble-client.test.js` draait de echte client tegen de servermodule met een nep-scène.
  Controle: `node tools/tumble-browsercheck.js [--courses a,b|alle] [--shots map]`.

## Turbo Kart GP

- Banen: data in `shared/maps/kart-track-defs.js` (klassiek) en `kart-track-defs-big.js` (groot), opgebouwd in
  `kart-tracks.js`: spline met breedte per punt, hoogteprofiel `heights`, vangrails per kant `walls` (stapprofiel,
  `-1` = geen vangrail: je kunt eraf vallen), schansen `ramps: [[fractie, lanceersnelheid]]` en gaten `gaps`.
  Regels (getest): delen die dicht bij elkaar komen zijn gescheiden door vangrails of genoeg hoogte (kruisen via een
  brug mag), geen bocht krapper dan de vangrails, start/finish vlak op hoogte 0, helling ≤ `MAX_SLOPE` (behalve de
  val net na een schans, `JUMP_ZONE`), een gat heeft een schans vlak ervoor. Grand Prix = `KART_CUPS` (`gp`, `gphills`, `gpgroot`).
- `trackQuery(track, x, y, out, hint)` zoekt alleen rond het segment waar de kart was (`s.seg`), zodat een baan zichzelf
  kan kruisen. Geeft de échte afstand tot de middenlijn (`lateral`, richting `ox/oy`), hoogte `h`, `slope`, `half`,
  `wall` (die kant) en `gap`. Kart-status heeft `z/vz` (sprong), `seg`, `fall` (vallen → respawn) en `trick`.
- Botsingen tussen karts: `server/games/kartrace-collide.js` (paden in sub-stappen, impuls langs de contactlijn, superster
  is zwaar, andere hoogte = geen botsing). Wie niet botst eindigt exact waar zijn voorspelling hem zet; de client duwt
  de eigen kart alleen visueel los van een andere tot de server corrigeert.
- 3D: `road.js` (asfalt per breedte, vangrails alleen waar ze zijn, dek + pijlers waar de weg boven de grond ligt,
  schansen), `world.js` (terrein volgt de láágste weg in de buurt: de bovenste wordt een brug; kloof onder stukken zonder
  vangrail, water onder gaten; `floating` = wolkenzee), `scenery-themes.js` (haven, tempel, skidorp, wolkenkastelen).
- Items staan in `server/games/kartrace-items.js`. Raakdetectie langs het hele pad dat een kart die tick reed
  (`k.px/k.py` → nu), zodat snelle karts of meerdere inputs per tick niet over olie heen springen. Olie is pas
  actief voor de eigenaar als die ervan weg is. Turbo ×3 → ×2 → ×1 zit in de gedeelde fysica (voorspeld).
- 3D: alles op wegdek-hoogte (`groundAt`), kart kantelt mee (`climb`); taluds en berm op heuvelbanen in `world.js`.
- Input onthoudt korte tikken tussen twee ticks (`Input.tapped`), zodat een snelle spatie niet wegvalt.
- Neon Tikkertje power-ups: definities in `shared/games/tag-powers.js` (rol `it`/`run`/`any`, id = index = wire-waarde),
  serverlogica in `server/games/tag-powers.js` (bollen, effecten, bots). Turbo/traag (`boost`/`slow`) zitten in de gedeelde
  fysica zodat de voorspelling klopt; schild en lange arm alleen op de server (vlaggen in de snapshot).

## Game-module interface

Server (`server/games/<id>.js`, registreren in `server/games/index.js`):
`{ id, realtime, create(room, settings) }` → instance met `onJoin`, `onLeave`, `onReconnect?`,
`onBotTakeover?`, `onInput(player, msg)`, `tick(dt)`, `snapshot(writerOrPlayer)`, `dispose?`.
Realtime met verborgen info: `viewOf(player)` → view-sleutel; de gameloop roept één keer `beginSnapshot?()` aan en bouwt
per view één buffer met `snapshot(writer, view)` (zie Verstoppertje).

Client (`public/games/<id>/client.js`): `export const meta = { width, height, pixelated, step, touchButtons }`
en `createGame()` → `mount(view, net, ctx)`, `onSnapshot(snap)`, `onEvent?`, `onRoom?`, `onReconnect?`,
`update?(dt)`, `render(alpha)`, `unmount()`.

Nieuwe game: limiet in `GAME_LIMITS`, catalogus-entry (`available: true`) in `shared/catalog.js`,
thumbnail in `public/js/thumbs.js`, muziektrack in `GAME_MUSIC` (`public/js/core/music-tracks.js`), server- en
clientmodule, tests, en entries in `PADS`, `GAMEPADS` en `shared/controls.js`.

## Besturing (lijst per game)

- `shared/controls.js`: per game-id `{ groups: [{ title, device?, rows: [{ keys, text }] }], tips? }` (formaat bovenin
  het bestand). Elke game heeft een entry; `simple: true` (bord- en kaartspellen) = niet vanzelf openflitsen. De groep 'Controller' komt uit `gamepadGroup(id)`.
- `public/js/controls-panel.js` toont dezelfde lijst als blok in de lobby (`controlsBlock`) en als overlay tijdens het
  spel (`createControlsOverlay`, gemount door `gamehost.js`): HUD-knop "Besturing", H opent/sluit, Esc sluit, het spel
  loopt door. Geen `?`: dat is Shift, en Shift is in veel games een actie. **Geef H nooit een spelactie.** Is de muis gevangen
  (pointer lock), dan laat de eerste Esc de muis los en sluit pas de tweede de lijst. Na sluiten gaat de focus terug naar het
  spel (anders slikt de knop Spatie/Enter). De eerste keer per game flitst hij 6 s open (`local 'controlsSeen'`) en laat
  dan alle klikken en tikken door (`pointer-events: none`). Op touch compact in de rechterhelft, boven de touchknoppen;
  de touch-groep alleen op touch-apparaten.
- Eigen keydown-handlers in een game (zonder `Input`): negeer Spatie/Enter op een knop (`closest('button, a, dialog')`),
  zoals `core/input.js`, anders start een HUD-knop met toetsenbordfocus een spelactie.
- Verander je de besturing van een game (`meta.keys`, `touchButtons`, eigen toets- of muishandlers)? Werk de entry bij.
  `test/controls-list.test.js` controleert de structuur, dat genoemde touchknoppen in de client bestaan en dat de
  toetsenbordregels kloppen met `meta.keys`/`DEFAULT_KEYS` (welke acties een game gebruikt staat in `USED`, eigen
  toetsen in `OWN_KEYS`). Het gedrag van het paneel staat in `test/controls-panel.test.js` (nep-DOM: `test/fake-dom.js`).

## Muziek

- Procedureel via WebAudio: `music-song.js` (puur, getest), `music-tracks.js` (klanken + stijlen + track per game),
  `music.js` (stemmen + planner). `gamehost.js` start de track bij mount en stopt hem bij unmount.
- Muziek loopt via de master van `audio.js` (🔊 dempt alles) en heeft een eigen schakelaar (🎵, `local 'music'`).
- Nooit een AudioContext maken zonder gebaar van de gebruiker: `audioOut()` geeft `null` tot audio mag.
- Muziek blijft onder de effecten (RMS ± 0,01–0,02 op de master); bordspellen rustiger dan actiegames.

## Kwaliteit

- Na elke wijziging: `npm test`. Bij netcode-wijzigingen ook `botclients.js --chaos`.
- Browser: geen console-errors/warnings in Chrome, Firefox, Safari (ook iOS). Enige uitzondering: de netwerkfout die de
  browser zelf logt als een adblocker het Umami-script of `/api/send` blokkeert (of Umami daar geen CORS geeft).
  Toetsenbord moet overal werken, focus zichtbaar, `prefers-reduced-motion` respecteren (geen shake, minder deeltjes).
- Performance: geen allocaties in hot loops, pools voor deeltjes/kogels, offscreen canvas voor vaste lagen.
  Server logt elke minuut de tick-duur.
- Werk fase voor fase en commit per fase met een duidelijke boodschap.

## Roadmap

0. Fundament + lobby + Neon Tikkertje ✅
1. Bordspellen: boter-kaas-en-eieren, vier op een rij, dammen, reversi, schaken, Erger je niet!, ganzenbord, zeeslag ✅
2. Kwek Kwek Knal (eenden schieten, lag compensation) ✅
3. Tank Tumult (tanks in 3D) ✅
4. Turbo Kart GP (3D-kartrace) ✅
5. Extra's: Slangenstrijd, Paddle Party, Stenenbreker, Boemstad (3D), Spookjesdoolhof, Blokval, Minigolf (3D),
   Onthoud 'm, Mijnenveger, Ruimtegolf, Rotsregen ✅
6. Party-update: party-lobby (vrije keuze, willekeurig, toernooi), Spetterveld (3D-shooter), Pesten, Quizkoorts,
   Pinguïnbotsen (3D), Knalkanon, Hapvis ✅
7. Uitbreidingen: cache buster, Boemstad-maps, power-ups (Hapvis, Pinguïnbotsen, Spetterveld), nieuwe stijl
   Spetterveld, Kladderkoning (verfbattle), Raak de Roos (3D-boogschieten), Dammen voor 4 ✅
8. Grote update: kart-botsingen, banen v2 met schansen/bruggen/afgronden en 4 grote banen, Spetterveld in echt 3D
   (springen, trappen, gebouwen, 3 grote velden, pitch), reviewronde langs alle games ✅
9. Telefoon als controller: QR koppelen, `/pad`, realtime games met stick + knoppen ✅; elke game (tweede stick/kijkvlak,
   trackpad met virtueel pijltje, quizknoppen), ergonomische indeling, linkshandig en knopgrootte ✅. Nog: Klaar in de
   lobby, trillen bij een treffer
10. Kermisknokkers (1-tegen-1 vechtgame, 10 knokkers) ✅. Later: wachtrij-toernooi in één kamer, meer podia, grepen voor iedereen
11. Krochtkruipers (co-op roguelike voor twee, 6 klassen) ✅. Later: routekeuze, meer bazen, elitemonsters, meer spelers
12. Splitscreen: 2–4 spelers op één scherm, elk met een eigen telefoon of controller (MVP: raster) ✅. Later: gedeeld scherm
    voor gedeelde-veld-games, beurt-weergave voor bordspellen, Quizkoorts, gasten tijdens een spel
