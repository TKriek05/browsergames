# Timon's Arcade

Multiplayer browsergames voor **2 t/m 6 spelers** met een simpele kamercode.
Eén Node.js-app serveert de frontend én de WebSockets. Geen framework, geen
build-stap, geen database, geen accounts, geen cookies. Alleen anonieme, cookieloze statistieken via de eigen
Umami als je die instelt (standaard uit).

- **Frontend:** vanilla JavaScript (ES modules), HTML, CSS, Canvas; 3D met [three.js](https://threejs.org) (lokaal meegeleverd, geen CDN)
- **Backend:** Node.js (LTS, ≥ 22) met precies één dependency: [`ws`](https://github.com/websockets/ws)
- **Status:** 38 spellen (bordspellen, kaartspel, quiz, realtime arcade en elf games in 3D), allemaal met bots,
  plus een **party-lobby**: de host kiest de games, iedereen stemt, de arcade kiest, of je speelt een toernooi.

> **Nieuw hier of code nog niet op GitHub?** Volg eerst [docs/SETUP.md](docs/SETUP.md):
> repo vullen, branches, automatische tests en de weg van repo naar server.

---

## Lokaal draaien

```bash
npm install
npm run dev        # herstart automatisch bij wijzigingen in server/ en shared/
# of: npm start
```

Open <http://localhost:3000>.

### Testen met meerdere spelers

1. **Twee tabbladen:** maak in tab 1 een kamer, kopieer de link en open die in tab 2.
   Elk tabblad is een aparte speler (de sessie staat in `sessionStorage`).
   Tip: gebruik een tweede browser of een privévenster als je de bijnaam apart wilt houden.
2. **Telefoon op hetzelfde wifi-netwerk:** zoek het IP van je pc (`ip a` / `ipconfig`)
   en open `http://192.168.x.x:3000`. Scan de QR-code in de lobby.
3. **Solo:** klik op *Solo* bij een game: je krijgt een kamer vol bots.
   Of maak een **party-lobby** (knoppen bovenaan de startpagina) en vul hem met bots.
4. **Reconnect testen:** ververs een tabblad tijdens het spel → je komt terug op je plek.
   Sluit een tabblad → na 60 s neemt een bot je plek over.

### Automatische tests

```bash
npm test                                   # node --test: regels (o.a. schaak-perft), protocol, server-integratie
npm run bots                               # 6 nep-clients, 1 kamer, 20 s (server moet draaien)
node tools/botclients.js --chaos           # + wegvallen/terugkomen, host vertrekt, rommel sturen, kamer overvol
node tools/botclients.js --rooms 8 --duration 60
node tools/botclients.js --party --clients 2 --duration 120   # party-lobby: wisselt steeds van game (rooktest voor álle games)
node tools/botclients.js --vote --clients 3 --duration 60     # stem-lobby: iedereen stemt, de stemmen wisselen de game
node tools/botclients.js --pad --chaos                         # elke nep-speler koppelt een nep-telefoon als controller
node tools/pad-browsercheck.js --shots docs/img                # Playwright: laptop + telefoon, zeven games met de telefoon
node tools/duel-browsercheck.js --shots docs/img               # Playwright: Kermisknokkers met twee pagina's (desktop + mobiel)
node tools/tumble-browsercheck.js --courses klok,polder        # Playwright: Tuimelrace, camera draaien en first person (desktop + touch)
node tools/tumble-courses.js --seeds 40                        # Tuimelrace: hoe goed halen de bots elke baan (headless)
node tools/duel-balance.js --games 10 --level hard             # Kermisknokkers: winstpercentage per knokker (bots)
node tools/crypt-browsercheck.js --shots docs/img              # Playwright: Krochtkruipers met twee pagina's (desktop + mobiel)
node tools/crypt-balance.js --games 10 --matrix                # Krochtkruipers: hoe vaak elke klasse de run haalt (bots)
```

### Telefoon als controller testen

Je speelt op de laptop en je telefoon is de besturing (zie [docs/plan-telefooncontroller.md](docs/plan-telefooncontroller.md)).

1. Open de arcade op de laptop **niet via `localhost`**: een telefoon kan dat adres niet bereiken (de laptop toont
   dan een melding in plaats van de QR-code). Gebruik het netwerkadres van de computer, of in productie de https-site.
   Alleen via https houdt de telefoon het scherm aan (wake lock).
2. Klik in de lobby of tijdens het spel (HUD-knop 📱) op **Telefoon als controller** en scan de gele QR-code met je
   eigen telefoon. De code werkt één keer en ververst zichzelf; de gewone QR-code is de uitnodiging voor vrienden.
3. Op de telefoon verschijnt de besturing zodra het spel loopt, in elke game: stick + knoppen, rechts slepen om te kijken
   of richten (Spetterveld, Verstoppertje, Tank Tumult, Krochtkruipers), een trackpad met een pijltje op de laptop (bordspellen, kaarten,
   Mijnenveger, Minigolf …) of vier antwoordknoppen (Quizkoorts). Onder ⚙: linkshandig en knopgrootte. Toetsenbord en
   telefoon werken tegelijk.
4. Automatisch: `node tools/pad-browsercheck.js` start een eigen server en opent een laptop-page en een liggende
   telefoon-page met touch (Turbo Kart GP, Spetterveld, Vier op een rij, Quizkoorts, Mijnenveger). Playwright staat
   globaal, het is geen dependency van deze repo.

![Telefoon als controller: de knoppen van Turbo Kart GP](docs/img/pad-telefoon-knoppen.png)

### Splitscreen: meer spelers op één scherm

Met 2 tot 4 mensen voor één laptop of tv, elk met een eigen telefoon of controller (zie
[docs/plan-splitscreen.md](docs/plan-splitscreen.md)). Elke speler is een gewone speler in de kamer met een eigen
verbinding; het scherm wordt verdeeld in vakken.

1. Maak of join een kamer zoals altijd. In de lobby staat **Spelers op dit scherm** met de knop
   **👥 Speler toevoegen op dit scherm** (alleen in de lobby, max. 4 per scherm; ze tellen mee in de 6 van de kamer).
2. Elke nieuwe speler krijgt meteen een eigen gele koppel-QR: scan met de telefoon van die speler. Of klik
   **🎮 Controller** en druk op een knop van de controller voor die speler. Het toetsenbord blijft van speler 1.
   Op een tablet zijn er in splitscreen geen touchknoppen: de lobby meldt dan dat speler 1 ook een telefoon of controller nodig heeft.
3. Start: elk vak heeft een gekleurde rand met naam en kleur, een eigen 📱 en (voor extra spelers) ✕ om te stoppen.
   Herladen in de lobby of tijdens het spel brengt iedereen terug op zijn plek.
4. Spellen met geheime informatie (Zeeslag, Pesten, Verstoppertje, Quizkoorts) starten niet met twee of meer spelers van
   één scherm op een plek; meekijken mag (knop **Kijk mee** per speler). Bij willekeurig en toernooi worden ze dan overgeslagen.
5. Automatisch: `node tools/split-browsercheck.js [--shots docs/img]` (laptop-page + 2–3 telefoon-pages: Kart, Rammelrand,
   Kermisknokkers, Tuimelrace; `reeks` = potjes na elkaar en herladen tijdens een spel, `controllers` = twee nagebootste
   controllers en het toetsenbord, `touch` en `tablet` = schermen met touch) en `node tools/botclients.js --local 3 --pad --chaos`. Met `?split-debug` in de URL toont elk
   vak zijn frametijd.

Per scherm: 4 spelers + 4 telefoons = 8 verbindingen; `MAX_CONN_PER_IP` (24) houdt twee volle schermen plus gasten in
één huis aan.

![Splitscreen: Turbo Kart GP met drie spelers op één scherm](docs/img/split-kartrace-3.png)

Veel kamers vanaf één IP? Start de server dan met ruimere limieten:
`MAX_CONN_PER_IP=500 MAX_ROOMS_PER_IP=100 ROOMS_PER_MINUTE=500 CONNECTS_PER_MINUTE=2000 npm start`.

---

## Party-lobby

Een kamer zit niet vast aan één game. In de lobby kiest de host de volgende game uit een raster met
alle spellen (spellen die niet bij het aantal spelers passen staan grijs). Iedereen kan met **Stem op een game**
laten weten wat hij wil spelen; de stemmen staan als gekleurde stipjes op de kaarten. Er zijn vier party-modi:

| Modus | Hoe het werkt |
|-------|---------------|
| **Vrije keuze** | De host kiest elke keer zelf de game (of drukt op *Verras ons*). De stemmen zijn een advies. |
| **Stemmen** | De game met de meeste stemmen wordt meteen gekozen. Gelijke stand: de huidige game blijft, anders wint de game die als eerste een stem kreeg. Games met te weinig plekken tellen niet. Na elke start begint het stemmen opnieuw. |
| **Willekeurig** | Na elke game trekt de arcade een nieuwe game (met een korte roulette), uit de games die de host heeft aangevinkt en die bij de groep passen. |
| **Toernooi** | Een reeks van 3, 5, 7 of 10 games. Elke gewonnen game telt; bij gelijke stand beslissen de plaatspunten. De volgende game kiest de host, het toeval (zonder herhalingen) of de stemmen. |

- Bots die bij een kleinere game niet passen, gaan **op de bank** en komen terug bij een grotere game.
- Wie geen plek heeft, kijkt mee en krijgt de eerstvolgende vrije plek.
- Bordspellen gaan in een party vanzelf terug naar de lobby na één potje; instellingen per game worden onthouden.
- Maak een party-lobby met de knoppen **Party-lobby**, **Stemmen**, **Willekeurig** of **Toernooi** bovenaan de startpagina.
  *Maak kamer* bij een game kan ook: daarna kun je in de lobby gewoon van game wisselen.

## Muziek en geluid

Elke game heeft eigen achtergrondmuziek, live gemaakt met WebAudio (geen audiobestanden). Een stijl per soort game
(synthwave, chiptune, fanfare, race, jazz voor de bordspellen, folk, spooky, onderwater, quiz-funk, …) plus een eigen
melodie per game: de melodie wordt uit de game-id berekend en is dus elke keer hetzelfde.
In het spel zet 🎵 de muziek aan/uit (onthouden in de browser); 🔊 dempt alles.

- `public/js/core/music-song.js`: pure songgenerator (akkoorden, bas, arpeggio, drums, melodie uit een motief).
- `public/js/core/music-tracks.js`: klanken, stijlen en de track per game (`GAME_MUSIC`).
- `public/js/core/music.js`: synth-stemmen en een look-ahead-planner; volgt de mute van `audio.js`.

## Spellen

| Spel | Spelers | Bijzonderheden |
|---|---|---|
| Neon Tikkertje | 2-6 | Realtime (30 Hz), prediction + interpolatie, 3 arena's, power-ups: turbo (iedereen), lange arm en vriesgolf (tikker), schild en warp (lopers) |
| Boter-kaas-en-eieren | 2 | Perfecte bot op "moeilijk" |
| Vier op een rij | 2 | Schijven vallen door het bord, alpha-beta-bot |
| Reversi | 2 | Automatisch passen, omdraai-animatie |
| Dammen | 2 | 10×10, Nederlandse regels: verplicht meeste slaan, vliegende dam, Turkse slag |
| Dammen voor 4 | 2-4 | Dammen op een kruisbord (14 × 14 zonder hoeken): 12 stukken per speler, slaan is verplicht (elke tegenstander), meeste slag gaat voor, vliegende dammen; wie niet meer kan is af |
| Schaken | 2 | Volledige regels, perft-getest, engine in een worker thread |
| Erger je niet! | 2-4 | Geïnspireerd op mens-erger-je-niet, eigen naam |
| Ganzenbord | 2-6 | Klassieke vakjes: ganzen, brug, herberg, put, doolhof, gevangenis, dood |
| Zeeslag | 2 | Verborgen vloot per speler, slimme bot met kansenkaart |
| Turbo Kart GP | 1-6 | 3D-racer met achtervolgcamera, drift + mini-turbo, boost-pads, 9 items (turbo, turbo ×3, stuiterbal, olievlek, schild, raket, bom, bliksem, superster), 10 circuits: 3 vlakke (Groene Vallei, Herfstbos, Strandboulevard), 3 met hoogteverschil (Alpenpas, Rode Canyon, Vulkaaneiland) en 4 grote (Havenstad met brug en sprong over het water, Jungletempel met waterval-sprong en touwbrug, Sneeuwtop die over zichzelf heen loopt, Wolkenpaleis zonder vangrails), of een Grand Prix (Klassiek / Heuvels / Groot) met punten; springschansen met tricks (drift-knop in de lucht = boost bij de landing), van de baan vallen, echte botsingen tussen karts; motor met versnellingen, piepende banden en grasgeluid |
| Tank Tumult | 2-6 | 3D (three.js, echte schaduwen), stuiterende kogels, kapotschietbare kratten, power-ups, op tijd of laatste tank |
| Kwek Kwek Knal | 1-6 | Eenden schieten met muis, touch of toetsen. Lag compensation: de server spoelt terug naar wat jij zag. Tegen elkaar of samen (quotum per ronde) |
| Boemstad | 2-6 | **3D.** Bommen leggen, power-ups, kettingreacties; na 90 s krimpt het veld. Vijf maps (Dorpsplein, Stadspark, Haven, Kasteel, Winterdorp) of elke ronde een andere. Eerst N rondes |
| Minigolf | 1-6 | **3D.** Negen holes in een zonnig park (zand, water, bumpers, heuvel), iedereen tegelijk. Sleep terug en laat los, of pijltjes + spatie |
| Slangenstrijd | 2-6 | Battle royale met slangen, laatste die overblijft wint de ronde |
| Paddle Party | 2-4 | Pong met een batje aan elke kant, levens per speler |
| Stenenbreker | 1-4 | Samen de muur kapot kaatsen, power-up capsules, drie levels |
| Ruimtegolf | 1-6 | Samen de golven aanvallers tegenhouden, gedeelde levens |
| Rotsregen | 1-6 | Ruimteschip met wrap-around; samen of tegen elkaar |
| Blokval | 2-6 | Vallende blokken versus: rijen wegspelen stuurt rommelrijen naar de anderen |
| Spookjesdoolhof | 1-4 | Samen stipjes eten en spoken ontwijken, krachtpillen maken ze bang |
| Onthoud 'm | 2-6 | Memory: kaartjes omdraaien en paren zoeken (16, 24 of 36 kaarten) |
| Mijnenveger | 1-6 | Samen tegelijk hetzelfde veld vegen, gedeelde levens |
| Spetterveld | 2-6 | **3D first-person shooter** (paintball): muis via pointer lock (ook omhoog/omlaag kijken) + WASD, springen, bukken en liggen (Shift), trappen, kisten om op te klimmen en gebouwen met verdiepingen; lag compensation in 3D; 8 velden: 3 grote met hoogte (Bouwplaats, Westernstad, Kasteelruïne) en 5 klassieke (containerhaven, avondveld onder schijnwerpers, opblaasbunkers, bos, boerenerf); verf blijft overal plakken (muren, vloeren, plafonds, spelers), power-ups op 4 pads (snelvuur, hagel, pantser, sprint, camouflage); bots navigeren over alle verdiepingen |
| Pesten | 2-6 | Het Nederlandse kaartspel: 2 en joker (stapelen), 7 blijft kleven, 8 wacht, aas keert, boer vraagt een kleur |
| Quizkoorts | 1-6 | Kennisquiz in een tv-studio: 186 eigen vragen in 9 onderwerpen, snel én goed = meeste punten |
| Pinguïnbotsen | 2-6 | **3D.** Glibberen en duwen op een smeltende ijsschots; laatste pinguïn op het ijs wint de ronde; een duw verdooft even; power-ups (visje, ijzers, zwaargewicht, bokshandschoen, schokgolf) instelbaar |
| Knalkanon | 2-6 | Artillerie om de beurt: hoek, kracht, wind, drie wapens en kraters in het landschap |
| Hapvis | 1-6 | Onder water: eet plankton en kleinere vissen, vlucht voor grotere; punten gaan nooit omlaag; power-ups (turbo, stekels, magneet, ×2, groeien) instelbaar |
| Kladderkoning | 1-6 | Verfbattle in een schildersatelier: rol zoveel mogelijk van het doek in jouw kleur; een duw spettert je verf over een ander; drie doeken, power-ups (brede roller, turbo, verfbom) |
| Raak de Roos | 1-6 | **3D.** Boogschieten: richt met het vizier, span de boog (houd vast) en laat los; zwaartekracht, wind (vlaggen), afstand 18 → 70 m, eventueel een bewegend doel. 3 pijlen per ronde, hoogste totaal wint |
| Tuimelrace | 2-6 | **3D.** Hindernisbaan: rennen, springen en duwen langs draaiende balken, molens, hamers, wiebel- en schuifvloeren, lopende banden en gaten. Zestien banen, van de korte Snoepsprint tot de Poldermarathon (fabriek, kasteel, wolken, gletsjer, jungle, ruimte, snoep, piraten, lava, daken, kermis, woestijn, onder water, klokkentoren, bibliotheek, polder): drie willekeurige na elkaar, alle zestien of één los; camera zelf draaien (Q/E, rechts slepen, vinger of telefoon) of door je eigen ogen kijken (V / OOG); punten per finishplek, vallen = terug naar het checkpoint |
| Verstoppertje | 3-6 | **3D.** Eén zoeker, de rest neemt de plek in van een voorwerp (stoel, plant, vaas, kist, lamp …) tussen identieke voorwerpen in het huis of de tuin. De zoeker telt blind, loopt daarna in first person rond en tikt verdachte voorwerpen aan (mis kost 5 s, hetzelfde voorwerp nog eens niet). Wie beweegt, valt op; het huis "spookt" ook (willekeurige voorwerpen wiebelen of schuiven, verstoppers inbegrepen). Iedereen zoekt een keer; gevonden spelers kijken mee |
| Luchtgevecht | 2-6 | **3D.** Propellervliegtuigjes boven een eilandengroep uit een seed: W/S neus op en neer, A/D sturen, spatie vuur, Shift ontwijkrol, E raket met lock-on (of stuur met de muis/trackpad: cursor omhoog = klimmen, klik = vuur). Klimmen kost snelheid, duiken geeft snelheid; vlieg om de bergen heen of eroverheen. Hoogtemeter links, radar met ▲/▼ voor hoger en lager. Op tijd, eerste tot 10 of 3 levens |
| Rammelrand | 2-6 | **3D.** Platform-vechtgame op het randje van een plank: hoe meer schade, hoe verder je vliegt. Zes vechters (Wekker, Kabouter, Fluitketel, Bezem, Schaar, Gieter) met elk een eigen moveset: jab 1-2-3, tilts, laadbare smashes, vijf luchtaanvallen, vier specials (omhoog = recovery), grijpen en gooien, schild, rollen en wegduiken. Combo's met cancels, comboteller, DI, tech en stale moves. Vijf podia met een eigen gevaar (lamp, stempels, regenwater, windvlagen, opwindtrein), items (hamer, bom, plakband, bubbeltjesplastic, ster), teams, op levens, op tijd of als training tegen bots die niet terugslaan. Of een **Parcours**: drie podia na elkaar in één potje (Huiskamer-trein, Klusdag, Noodweer of willekeurig), punten per podium (3/2/1) met een tussenstand, en je houdt dezelfde vechter. Hele besturing met H |
| Kermisknokkers | 2 | **2D.** Eén tegen één op een kermisplein bij schemer: levensbalken, beste van 3 (of 5) rondes, rondetijd 45/60/90 s, geen randen en geen uitslaan. Tien knokkers met dezelfde simpele besturing (lopen, springen, bukken, licht, zwaar, blokkeren) en elk één eigen streek onder één knop: Ringo (werpring), Kees (stormloop met pantser), Zwier (opstijger, onraakbaar bij de start), Mirella (tegenaanval), Gerrit (grijpklauw door het blok), Suus (plakwolk: je wordt traag), Goos (teleport achter je), Oma (oliebol: geneest), Vonk (vuurpijl in een boog, ontploft) en Henk (laadbare hamer, vol door het blok). Laag/hoog blokkeren, combo's (licht → zwaar of speciaal), extra mensen kijken mee. Speelbaar met de telefoon als controller. Zie [docs/plan-kermisknokkers.md](docs/plan-kermisknokkers.md) |
| Krochtkruipers | 2 | **2D, samen.** Co-op tocht door een donkere krocht: kamers uit een seed (elke tocht anders), golven monsters, na elke kamer kiest ieder een verbetering, en in de laatste kamer wacht de Kelderkoning. Zes klassen met een eigen aanval en twee vaardigheden: Knekelaar (roept knekels op), Vonkenaar (vuur en ijs op afstand), Beukelaar (vlakbij, razernij), Schemerling (vloeken, betaalt met eigen leven), Mosmeester (geneest, plant hulp) en Kruitkop (hagel, vaten, lokpop). Lig je neer, dan raapt je maat je op. Kort, normaal of lang (5, 7 of 10 kamers), drie moeilijkheden |

Bij alle bordspellen: beurtindicator, zet-animaties, **zet terugnemen alleen als de ander akkoord gaat**
(tegen een bot mag het meteen), **nog een potje** (wie begint wisselt), score over alle potjes in de lobby,
toeschouwers, snelle reacties en volledige bediening met het toetsenbord (pijltjes + Enter, spatie om te gooien).

## Projectstructuur

```
server/            http (statische bestanden + /healthz) en WebSocket, kamers, protocol, rate limiting
  games/           server-kant per game (arcade.js = basis voor de kleinere realtime games)
  ai/              bots voor de bordspellen (zware zoekers in worker threads)
  lagcomp.js       terugspoelen voor schoten (lag compensation)
shared/            code die client én server gebruiken (pure ES modules; party.js = party-regels en toernooipunten)
  physics/ maps/ rules/  fysica, levels als data, bordspelregels
public/            alles wat de browser krijgt
  js/core/         net, session, input, touch, audio, music, storage, loop, canvas, interp, predict, qr, ui, pixelfont, fx
  js/gl/           3D voor de games: renderer op three.js (schaduwen, mist, lucht), mesh, mat4, particles
  vendor/three/    three.js 0.186.1 (MIT), geminificeerd; zie README daar
  js/lobby.js      gedeelde lobby
  js/party.js      party-deel van de lobby: gamekiezer, stemmen, roulette, party-modus, toernooistand
  js/hub.js        startpagina + wisselen tussen hub/lobby/spel
  games/<id>/      client-kant per game (common/arcade.js = gedeelde client-basis)
tools/botclients.js  stresstest
tools/brawl-balance.js  Rammelrand: bots headless tegen elkaar (balans, zie docs/brawl-balans.md)
docs/brawl-roster.md  Rammelrand: een vechter toevoegen (één databestand in shared/, één in public/)
tools/duel-balance.js  Kermisknokkers: bots headless tegen elkaar, winstpercentage per knokker (--matrix per paar)
tools/duel-browsercheck.js  Kermisknokkers: Playwright, laptop (toetsenbord) + telefoon (touch) spelen een duel
tools/crypt-balance.js  Krochtkruipers: twee bots spelen hele runs met elk paar klassen
tools/crypt-browsercheck.js  Krochtkruipers: Playwright, laptop + telefoon (touch) spelen samen
deploy/            deploy.sh, pm2-config, nginx-snippet, systemd-voorbeeld
test/              node --test
```

## Hoe het werkt (kort)

- **Server-authoritative:** de server bepaalt de spelstaat. Clients sturen alleen *input*.
- **Kamers** leven in het geheugen. 4-letterige code (geen I, L, O), max. 6 personen.
  Extra mensen worden toeschouwer. Lege plekken vul je met bots (makkelijk/normaal/moeilijk).
- **Reconnect:** elke speler krijgt een sessietoken. Binnen 60 s terugkomen = zelfde plek.
- **Host-migratie:** vertrekt de host, dan wordt de volgende speler host.
- **Protocol:** JSON (`{ t, v, … }`) voor lobby en bordspellen, compacte binaire berichten voor
  snelle games (input 10 bytes, snapshots ~180 bytes voor 6 spelers). Games met verborgen info of een eigen
  volledige staat per speler maken een snapshot per view (`viewOf`), met één gedeelde buffer per view.
- **Tickrates:** simulatie 30 Hz, snapshots 20 Hz, andere spelers 100 ms geïnterpoleerd.
  Je eigen figuur wordt voorspeld met exact dezelfde fysicacode (`shared/physics/`) en
  gecorrigeerd zodra de server antwoordt (prediction + reconciliation).
- **Heartbeat:** WebSocket-ping elke 25 s (Cloudflare sluit stille verbindingen na ± 100 s),
  plus een app-ping elke 2 s voor de latency-indicator.
- **Beveiliging:** origin-check, `maxPayload` 16 KB, schema-validatie van elk bericht,
  rate limits per verbinding en per IP (IPv6: per /64), oplopende wachttijd na veel verkeerde kamercodes (ook per /48),
  een gekickte speler kan 5 minuten niet terug in die kamer, bijnamen opgeschoond en alleen als tekst getoond,
  strikte CSP (geen inline scripts/styles).
- **Statistieken (optioneel):** met `UMAMI_URL` en `UMAMI_WEBSITE_ID` laadt de pagina het script van de eigen
  [Umami](https://umami.is) (cookieloos, respecteert Do Not Track, zonder `?room=` en `#` in de URL). Alleen die host
  komt erbij in de CSP. Naast paginaweergaven gaan er anonieme events mee: lobbygrootte, party-modus, gekozen en gestarte
  games, gekoppelde telefoons, reconnects en foutcodes. Nooit namen, kamercodes, tokens, chat of spelinhoud
  (`public/js/core/stats.js`, getest in `test/stats.test.js`). Lijst en uitleg: [docs/statistieken.md](docs/statistieken.md).

### Een bordspel toevoegen

1. Regels als pure module in `shared/rules/<id>.js` (interface bovenin `shared/rules/tictactoe.js`):
   `setup`, `toMove`, `legalMoves`, `apply` (muteert niets), `result`, `view` (verborgen info!).
2. Tests in `test/` met bekende stellingen.
3. Registreer de module in `BOARD_RULES` in `server/games/index.js`. De adapter `server/games/board.js`
   regelt beurten, validatie, bots, terugnemen, rematch en score.
4. Optioneel een bot in `server/ai/<id>.js` (en in `server/ai/engines.js`); `worker: true` voor zware zoekers.
   Zonder engine doet een bot een willekeurige geldige zet.
5. Client: `public/games/<id>/client.js` met `createBoardModule({ draw, pick, onPick, … })` uit
   `public/games/board/kit.js`.

### Een game toevoegen

1. Limiet in `shared/constants.js` (`GAME_LIMITS`) en tekst + instellingen in `shared/catalog.js` (`available: true`).
2. Server: `server/games/<id>.js` met `create(room, settings)` → `onJoin`, `onLeave`, `onInput`, `tick`, `snapshot`
   (zie de uitleg bovenin `server/games/index.js`) en registreer hem daar.
3. Client: `public/games/<id>/client.js` met `meta` en `createGame()` → `mount`, `onSnapshot`, `render`, `unmount`
   (zie `public/js/core/gamehost.js`).
4. Kleine realtime game? Erf van `ArcadeGame` (`server/games/arcade.js`: aftellen → spelen → ronde-einde → einde)
   en gebruik `createArcadeCore` (`public/games/common/arcade.js`) op de client. Wil je 3D: `meta.gl = true`
   en de engine in `public/js/gl/` (zie Boemstad of Minigolf als voorbeeld).

---

## Deployen: Node.js-site in CloudPanel achter Cloudflare

Het volledige stappenplan staat in **[docs/CLOUDPANEL.md](docs/CLOUDPANEL.md)**. In het kort:

1. **Cloudflare:** A-record `games` → VPS-IP (oranje wolk), SSL/TLS op *Full*.
2. **CloudPanel:** *Add Site → Create a Node.js Site* (Node 22+, App Port `3000`, site-user `tkriek-games`).
3. **Inloggen** als site-user: SSH (`ssh tkriek-games@<IP>`), een app als Termius, of de webconsole
   van je VPS + `su - tkriek-games`. De repo hoeft niet op je eigen computer te staan.
4. **Setup-script** op de server. Het regelt Node, code, `.env`, `npm ci`, pm2 en herstart na een reboot:
   ```bash
   curl -fsSLo ~/arcade-setup.sh https://raw.githubusercontent.com/TKriek05/browsergames/HEAD/deploy/cloudpanel-setup.sh
   less ~/arcade-setup.sh    # eerst even lezen
   bash ~/arcade-setup.sh --domain games.kriekies.online --port 3000
   ```
5. **Vhost:** vervang `location /` door `~/arcade-vhost-snippet.conf` (het script zet hem klaar).
6. **SSL:** Let's Encrypt in CloudPanel, daarna Cloudflare op *Full (strict)*.
7. **Beveiliging:** *Allow traffic from Cloudflare only*; Rocket Loader, Email Obfuscation en Web Analytics uit.

**Updaten:** het setup-script draaien dat al op de server staat
(`bash ~/htdocs/games.kriekies.online/deploy/cloudpanel-setup.sh --domain games.kriekies.online`), of `./deploy/deploy.sh`
(rsync vanaf je computer). Spelers met een oude pagina zien *"Er is een nieuwe versie – Ververs"*.
Let op: kamers staan in het geheugen. **Een deploy of herstart beëindigt lopende potjes.**

**Logs:** `pm2 logs timons-arcade`. Elke minuut logt de server de tick-duur (`tick stats`) als er
gespeeld wordt; boven 10 ms wordt het een waarschuwing. In de logs staan geen IP-adressen, alleen een code die
elke dag wisselt. Logrotatie (14 dagen): [`deploy/logrotate.conf`](deploy/logrotate.conf), zie CLOUDPANEL.md.

**Zoekmachines:** de site is *noindex*. Elke response heeft `X-Robots-Tag: noindex, nofollow, noarchive`
en de pagina een robots-meta-tag. Bewust geen `robots.txt`-blokkade, anders zien crawlers de noindex niet.

Liever systemd zonder pm2? Zie het voorbeeld in [`deploy/timons-arcade.service`](deploy/timons-arcade.service).

### Omgevingsvariabelen

| Variabele | Standaard | Uitleg |
|---|---|---|
| `PORT` | `3000` | Poort van de app (= App Port in CloudPanel) |
| `HOST` | `127.0.0.1` (productie), `0.0.0.0` | Productie = `NODE_ENV=production`: alleen bereikbaar via nginx |
| `HEALTH_TOKEN` | *(leeg)* | Geheim waarmee `/healthz` ook kamers, spelers en tickduur toont; zonder token alleen status en build |
| `ALLOWED_ORIGINS` | *(leeg)* | Komma-gescheiden, bijv. `https://games.kriekies.online`. Leeg = alleen dezelfde host |
| `MAX_ROOMS` | `500` | Max. kamers tegelijk |
| `LOG_LEVEL` | `info` | `error`, `warn`, `info`, `debug` |
| `MAX_CONN_PER_IP` | `24` | Gelijktijdige verbindingen per IP |
| `MAX_ROOMS_PER_IP` | `8` | Open kamers per IP |
| `AI_WORKERS` | `1` (productie), `2` | Rekenthreads voor sterke bots in bordspellen |
| `UMAMI_URL` | *(leeg)* | Eigen Umami, bijv. `https://stats.kriekies.online`. Alleen samen met `UMAMI_WEBSITE_ID` |
| `UMAMI_WEBSITE_ID` | *(leeg)* | Website-id (UUID) uit Umami. Beide leeg = geen statistieken |
| `TRUST_PROXY` | `loopback` | `CF-Connecting-IP`/`X-Forwarded-For` alleen vertrouwen als het verzoek van 127.0.0.1 komt |

Op de server staan ze in `.env` (gemaakt door het setup-script, niet in git). Zie ook
[`.env.example`](.env.example). Lokaal kun je ook een `.env` maken; Node leest die zelf in.

---

## Troubleshooting

**WebSocket verbindt niet** (overlay blijft op "Opnieuw verbinden…")
- Browserconsole: `403` bij `/ws` → `ALLOWED_ORIGINS` klopt niet (exact, met `https://`, zonder `/` aan het eind).
- `404` bij `/ws` → de `location = /ws`-regels staan niet in de Vhost of er is een tikfout.
- Cloudflare *Network → WebSockets* moet aan staan.
- `429` → te veel verbindingen vanaf één IP (bijv. een klas op school achter één IP): verhoog `MAX_CONN_PER_IP`.

**502 Bad Gateway**
- De app draait niet: `pm2 status`, `pm2 logs timons-arcade`.
- Poort klopt niet: `PORT` in `ecosystem.config.cjs` moet gelijk zijn aan de App Port in CloudPanel.
- `HOST=127.0.0.1` en nginx proxyt naar `localhost` dat naar `::1` (IPv6) resolvet → gebruik `127.0.0.1` in de Vhost.

**Verbinding valt na ± 100 seconden weg**
- Cloudflare sluit stille WebSockets na ± 100 s. De server pingt elke 25 s; gebeurt het toch,
  controleer dan `proxy_read_timeout` in de `/ws`-location en of er geen tweede proxy tussen zit.

**Mixed content / `ws://` geblokkeerd**
- De client kiest automatisch `wss://` op een https-pagina. Zie je toch `ws://`-fouten, dan wordt de pagina
  via http geserveerd: zet in Cloudflare *Always Use HTTPS* aan en controleer de SSL-modus (Full strict).

**"Er is een nieuwe versie" blijft komen / oude bestanden**
- Er staat nog een `expires max`-blok voor `.js`/`.css` in de Vhost: verwijder het (zie stap 5).
- Cloudflare *Browser Cache TTL* op *Respect Existing Headers* zetten en eventueel *Purge Everything*.

**Console-errors over Content-Security-Policy**
- Rocket Loader, Email Obfuscation of Cloudflare Web Analytics injecteren scripts. Zet ze uit (stap 2).

**Spelers komen van hetzelfde IP en worden geweigerd**
- Verhoog `MAX_CONN_PER_IP` / `MAX_ROOMS_PER_IP` in `ecosystem.config.cjs` en deploy opnieuw.

**nginx-logs tonen IP-adressen van Cloudflare**
- De app vertrouwt `CF-Connecting-IP` alleen van nginx op dezelfde machine. De nginx-snippet neemt die header alleen
  over van Cloudflare zelf (`set_real_ip_from`). Beperk daarnaast poort 80/443 in de CloudPanel-firewall
  (of Hetzner Cloud Firewall) tot de [Cloudflare IP-ranges](https://www.cloudflare.com/ips/).

---

## Afspraken

Zie [`CLAUDE.md`](CLAUDE.md) voor code-conventies. Kort: comments in het Engels, UI-teksten in het Nederlands,
geen externe CDN's of assets, geen auteursrechtelijk materiaal (eigen namen, eigen pixel art, eigen geluiden).
