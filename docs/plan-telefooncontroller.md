# Plan: telefoon als controller

Status: **MVP gebouwd** (2026-12-29, stappen 1 t/m 4 hieronder). Doel: je speelt op de laptop, je telefoon
is de besturing. De laptop toont een QR-code, je scant hem en de telefoon stuurt **dezelfde speler** aan (zelfde plek,
naam en kleur).

**Besluiten van Timon** (alle aanbevelingen uit §5): toetsenbord en telefoon tegelijk, samengevoegd; een tweede telefoon
vervangt de eerste (melding op de laptop); de telefoon doet in de lobby niets ("kijk naar het scherm"; sinds fase M1 van `docs/plan-telefoon-beter.md` is hij daar een afstandsbediening); Quizkoorts is fase 2;
officieel alleen via https, lokaal werkt het zonder wake lock en met een melding bij `localhost`.

**Zo is het gebouwd** (afwijkingen van het ontwerp hieronder):

- Server: `server/pads.js` (`PadRegistry`: tokens en resume-tokens, sleutel sha256), `server/room-pad.js` (mixin op `Room`),
  routing in `server/rooms.js`. `PAD_OUT` gebruikt geen vaste buffer per speler maar een nieuwe kopie van 7 bytes per
  bericht: `ws` kan een buffer nog vasthouden na `send()`, dus hergebruik zou berichten in de wachtrij overschrijven.
- De telefoon stuurt **hooguit 40** toestanden per seconde (`PAD_SEND_MIN_MS` = 25 ms) in plaats van 60: de limiet per
  verbinding is 60 berichten/s en de hartslag en `PING` tellen mee.
- Laptop: `Input.setRemote` (`core/input.js`), koppelblok `public/js/pad-link.js`, HUD-overlay `public/js/pad-overlay.js`.
  Het koppelblok staat in de lobby onder de knop "📱 Telefoon als controller" (geel, gestreepte rand, "niet doorsturen").
- Telefoon: `public/pad.html`, `public/js/pad.js`, `public/js/pad-sender.js`, `public/css/pad.css`; knoppen uit
  `shared/pads.js` (ook de bron voor `touchButtons` van alle games). *(Sinds de uitbreiding van 2026-12-30 werkt elke
  game, zie hieronder.)*
- `/pad` krijgt een CSP zonder de Umami-host, ook als Umami aan staat.
- Controle: `test/pad.test.js`, `test/pads-layout.test.js`, `test/input-remote.test.js`, `node tools/botclients.js --pad --chaos`,
  `node tools/pad-browsercheck.js` (laptop- en telefoon-page, Turbo Kart GP en Tuimelrace). Screenshots in `docs/img/pad-*.png`.
- **Na de review** (2026-12-30): een geldige `resume` werkt ook tijdens een wachttijd van het adres (zoals een sessietoken
  bij `JOIN`) en de telefoon bewaart hem bij `JOIN_LIMITED`; eerst `joinBlocked`, dan pas het token gebruiken; na verversen
  blijft het vorige token nog 15 s geldig (max. 2 open per speler); het koppelblok sluit bij verlaten en bij spelstart;
  geen `PAD_OUT` naar een laptop die achterloopt (`backlogged`); een toeschouwer krijgt fase `watching`.
- **Bewuste keuze (L4):** ook legitieme mislukkingen tellen als verkeerde kamercode: een `resume` na de grace periode, of
  een token van een speler die net vertrok (koppelen en vertrekken tegelijk). Dat is het ontwerp ("elke mislukking"): de
  server kan die niet van raden onderscheiden zonder iets te verklappen. Het gaat om enkele pogingen tegen een ruime
  `missBurst`, en een geldige `resume` gaat sinds de review altijd voor.
- **Nog te doen op een echte telefoon** (kan niet headless): iPhone Safari en Android Chrome via https: koppelen met de
  camera, wake lock, trillen (alleen Android), liggend/staand, volledig scherm + liggend vastzetten (alleen Android),
  scherm uit en weer aan (resume), latency in Rammelrand en Turbo Kart GP op wifi.

## Uitbreiding: elke game, ergonomisch (2026-12-30)

Doel: de telefoon werkt in elke game, ook in de shooter, met een ergonomische knopindeling. Gebouwd op branch
`ai/pad2`:

- **Wire:** `PROTOCOL_VERSION` 15 → 16. `PAD_IN`/`PAD_OUT` zijn 10 bytes: `[type][versie][seq][u16 knoppen][i8 ax][i8 ay]
  [u8 mode][i8 rx][i8 ry]`. `mode` 0 = geen tweede besturing, 1 = rechterstick (−1..1), 2 = beweging in telefoonpixels
  sinds het vorige pakket (−127..127). De server decodeert, klemt alles (onbekende knoppen en modes, −128, NaN) en codeert
  opnieuw. Veiligheid verder ongewijzigd: eenmalig token, alleen naar de laptop van dezelfde speler, seq, limieten, en
  de telefoon krijgt nog steeds alleen game-id, fase, naam en kleur.
- **Per soort game** (`shared/pads.js`, een test dwingt een entry voor elke game in de catalogus af):

| Soort | Games | Wat de telefoon doet |
|---|---|---|
| `stick` | Neon Tikkertje, Turbo Kart GP, Slangenstrijd, Paddle Party, Stenenbreker, Boemstad, Spookjesdoolhof, Blokval, Ruimtegolf, Rotsregen, Pinguïnbotsen, Hapvis, Kladderkoning, Rammelrand, Luchtgevecht | Zwevende stick links, knoppen rechts in een boog (Rammelrand: SMASH en GRIJP als schouderknoppen). |
| `twin` | Spetterveld, Verstoppertje, Tuimelrace (`look: 'delta'`), Tank Tumult (`look: 'stick'`) | Stick links; rechts slepen = rondkijken zoals met de muis, of een richtstick voor de koepel. Vanaf de vuurknop slepen kijkt/richt ook, dus vuren en richten met één duim. Spetterveld: BUK en LAAD als schouderknoppen. |
| `pointer` | Alle bordspellen, Zeeslag, Onthoud ’m, Pesten, Mijnenveger, Knalkanon, Minigolf, Raak de Roos, Kwek Kwek Knal | Trackpad met een virtueel pijltje in je eigen kleur op de laptop: slepen = bewegen, tik = klik, hoofdknop vasthouden + slepen = slepen (richten bij Knalkanon/Minigolf/Raak de Roos), lang drukken = rechterknop (Mijnenveger: vlag, Kwek Kwek Knal: herladen). Knoppen in het zijpaneel (dobbelsteen, draaien) klik je ook met het pijltje. |
| `buttons` | Quizkoorts | Vier grote knoppen A–D; de vraag staat alleen op het scherm. |

- **Verborgen info:** de telefoon toont nooit kaarten, een vloot of een vraag. Het pijltje werkt op de laptop, die toch al
  alles van zijn eigen speler ziet; de telefoon stuurt alleen bewegingen en knoppen.
- **Pijltje (laptop):** `public/js/pad-pointer.js` stuurt synthetische `pointermove/down/up/cancel`, hover-events
  (`pointerover/out/enter/leave`), `click` en `contextmenu` alleen naar elementen binnen het spelgebied. Nooit naar
  invoervelden, labels, links, uitgeschakelde knoppen of `[data-pad="no"]`: hostacties binnen het spelgebied ("Terug naar
  lobby" in het zijpaneel van de bordspellen) krijgen dat attribuut, zodat een uitgelekt koppeltoken niet voor de hele
  kamer kan handelen. Het is een blokkeerlijst: een nieuwe hostknop in een game moet `data-pad="no"` krijgen (test).
  Synthetische events verplaatsen de focus niet. `setPointerCapture` alleen bij `e.isTrusted`.
- **Annuleren is geen loslaten:** `PAD_MODE.CANCEL` (3) op de draad, verstuurd als de telefoon op slot gaat of draait,
  een aanraking wordt geannuleerd of de indeling opnieuw wordt opgebouwd; ook de nulstaat van de server bij wegvallen is
  een cancel. Het pijltje stuurt dan `pointercancel` in plaats van `pointerup`/`click`, net als na `PAD_STALE_MS` zonder
  bericht. Games doen bij `pointercancel` niets: Raak de Roos laat de boog zakken zonder pijl, Knalkanon stopt met
  richten, Minigolf slaat alleen bij `pointerup` (test `test/pad-cancel.test.js`). Na een reset telt een nog ingedrukte
  knop pas weer als hij eerst los is geweest.
- **Laptop die achterloopt:** de server houdt het overgeslagen pakket samengevoegd vast (`mergePad`: bewegingen opgeteld,
  ingedrukte knoppen en een cancel blijven) en stuurt het met het volgende mee.
- **Ergonomie (telefoon):** `public/js/pad-layout.js` (puur, getest voor elke game op tien liggende formaten, ook met
  een vrije hoogte van maar 240 px, en drie staande, beide handen, drie groottes; op een laag scherm schuift een
  schouderknop langs de bovenrand naar binnen): tikdoelen ≥ 56 px, hoofdactie ≥ 72 px, ≥ 12 px tussenruimte, niets in het midden,
  hoofdactie in de duimhoek, schouderknoppen bovenaan. Instellingen (⚙): linkshandig (spiegelt alles) en knopgrootte, in
  `localStorage`. Indrukken: knop zakt in en kleurt, trillen waar het kan (Android), staand werkt met een draaihint.
- **Controle:** `node tools/pad-browsercheck.js` speelt Turbo Kart GP (GAS), Spetterveld (kijken + vuren), Vier op een rij
  (zet met het trackpad), Quizkoorts (antwoord B) en Mijnenveger (tik opent, lang drukken = vlag) en zet linkshandig aan;
  geen consolefouten. `botclients --pad --chaos` stuurt ook tweede-stick- en delta-pakketten (deels buiten bereik).

![Telefoon: Spetterveld](img/pad-telefoon-spetterveld.png) ![Telefoon: trackpad](img/pad-telefoon-trackpad.png)
![Telefoon: Quizkoorts](img/pad-telefoon-quiz.png) ![Telefoon: Mijnenveger, linkshandig](img/pad-telefoon-linkshandig.png)
![Laptop: virtueel pijltje in Vier op een rij](img/pad-laptop-bordspel.png)

**Nog te doen op een echte telefoon:** gevoeligheid van kijken (`PAD_LOOK_SENS`) en van het trackpad (versnelling,
`GAIN`) afstellen; of de knoppen op kleine telefoons (iPhone SE liggend) en grote (Pro Max) goed onder de duim liggen;
trillen (Android); iOS Safari: geen zoom bij dubbeltik/knijpen, geen tekstselectie bij lang drukken, de veilige randen
(notch) liggend.

![Telefoon: lobby](img/pad-telefoon-lobby.png) ![Telefoon: knoppen](img/pad-telefoon-knoppen.png)
![Laptop met gekoppelde telefoon](img/pad-laptop-spel.png)

---

Hieronder het oorspronkelijke ontwerp.

## 0. Kernbesluit: de telefoon is een invoerbron van de laptop

De telefoon is geen tweede speler en ook geen tweede verbinding die input in de `InputQueue` stopt. Hij is een
**extra invoerbron voor de laptop**, net als het toetsenbord, een gamepad of de touchknoppen:

```
telefoon --(PAD-staat, 7 B)--> server --(doorsturen, meteen)--> laptop
laptop: Input.sample() voegt de telefoon samen met toetsenbord/gamepad --> gewone INPUT met seq --> server
```

Waarom zo, en niet de server de telefoon-input in de `InputQueue` laten zetten:

- **Voorspelling blijft kloppen.** De laptop voorspelt de eigen entiteit met zijn eigen inputs (`Predictor`, seq/ack).
  Input die buiten de laptop om binnenkomt kent de laptop niet: elke snapshot zou corrigeren (rubberbanding).
- **Niets aan de anti-cheat verandert.** Eén `InputQueue`, dezelfde credits (`INPUT_CREDIT_MAX`), dezelfde
  validatie. De telefoon kan nooit meer inputs per tick opleveren dan het toetsenbord.
- **Alle games met `Input` krijgen het gratis**: de samenvoeging zit op één plek (`core/input.js`). Ook
  `input.pressed(...)`-acties via knopbits, het `tapped`-gedrag en eenmalige acties (schoten met kijktijd) blijven op
  de laptop gebouwd zoals nu.
- Kosten: één extra hop (zie §4, latency). Dat accepteren we voor de MVP.

## 1. Protocol

### 1.1 Koppelen met een eenmalig token

1. De laptop (een speler in een kamer) stuurt `C2S.PAD_TOKEN {}`. Valt onder `LOBBY_TYPES` (8/s, burst 16).
2. De server maakt `randomBytes(16).toString('base64url')` (22 tekens, 128 bit) en bewaart in een `PadRegistry`
   (nieuw, `server/pads.js`, één per server naast `RoomManager`):
   `sha256(token) → { code, playerId, expiresAt: now + 120 s }`. De map is gesleuteld op de **hash**: opzoeken lekt
   via timing niets, en een heapdump bevat geen bruikbare tokens.
   - Per speler maximaal **twee openstaande tokens**: na een nieuw verzoek blijft het vorige nog 15 s geldig (wie net voor het verversen scande), oudere vervallen. Een geslaagde koppeling sluit het andere open token. *(Gebouwd na review; eerst was het één token zonder overlap.)*
   - Totaal maximaal `MAX_ROOMS × 6 × 2` openstaande tokens; verlopen tokens ruimt `RoomManager.sweep()` op (elke seconde).
   - Alleen voor mensen (`!player.isBot`) met een geldige zitplek. Toeschouwers mogen ook (kan na een rolwissel nut hebben).
3. Antwoord: `S2C.PAD_TOKEN { token, ttl: 120 }`. De laptop zet in de QR:
   `https://<host>/pad#<token>`. **Geen kamercode in de link**, het token zit in het **fragment** (`#`): dat gaat nooit
   naar de server (geen access-logs, geen proxy-logs) en niet mee in `Referer`. Na 100 s vraagt de laptop zelf een
   nieuw token zolang de QR open staat (de QR ververst ongemerkt).
4. De telefoon opent `/pad`, leest het fragment, haalt het meteen weg (`history.replaceState`), verbindt, `hello`, en
   stuurt `C2S.PAD_PAIR { token }`.
5. De server haalt het token **uit de map vóór** hij iets controleert (eenmalig, ook bij een mislukte poging), en
   controleert: niet verlopen, kamer bestaat en is niet `closed`, speler bestaat nog en is geen bot.
   Gelukt: `conn.pad = { room, player }` (nooit `conn.room`/`conn.player`), `player.pad = conn`.
   Antwoord aan de telefoon `S2C.PAD_OK { resume, ... }` (zie 1.3), aan de laptop `S2C.PAD_STATE { connected: true }`.
6. Mislukt (onbekend, verlopen, al gebruikt, speler weg): altijd hetzelfde antwoord `ERR.PAD_EXPIRED`
   ("Deze koppelcode is verlopen. Toon de QR-code opnieuw op je scherm.") en het telt als een verkeerde kamercode
   (`ipLimiter.joinMissed(conn.ip)`); zit het adres in de wachttijd (`joinBlocked`), dan krijgt ook een goed token
   `ERR.JOIN_LIMITED`. Zo is er geen tweede raadkanaal naast de kamercodes.

### 1.2 Twee verbindingen voor één speler

- De **laptop blijft de speler** (`player.conn`). Alleen die mag lobby-acties en `INPUT` (JSON) sturen.
- De **telefoonverbinding** heeft `conn.pad` en geen `conn.player`. `RoomManager.handle` laat van een pad-verbinding
  alleen `PAD_PAIR`, `PAD_LEAVE` en `PING` door; al het andere geeft een `strike('pad')`. Daarmee kan een telefoon
  nooit van host wisselen, kicken, een naam zetten of in de lobby iets doen.
- Telefoon → server: binair `BIN.PAD_IN = 3`: `[u8 type][u8 versie][u8 seq][u16 knoppen][i8 ax][i8 ay]` (7 bytes).
  `seq` loopt per bericht op (wrap); oudere of gelijke seq wordt genegeerd. De telefoon stuurt bij elke wijziging,
  maximaal 60/s (samengevoegd per animation frame), en elke 500 ms dezelfde staat als hartslag.
- Server → laptop: binair `BIN.PAD_OUT = 4`, dezelfde 5 bytes inhoud, **meteen in de message-handler** doorgestuurd
  (niet in de tick), alleen naar `player.conn` van die ene speler. Is de laptop er even niet (`!player.connected`):
  weggooien.
- Laptop: `Input.setRemote(ax, ay, buttons)` als nieuwe bron naast `setTouch`. Knopbits die tussen twee samples kort
  aan waren tellen ook (`remoteTapped`, zelfde idee als `tapped`), zodat een snelle tik op SPRING niet wegvalt.
- **Toetsenbord en telefoon tegelijk: toegestaan, samengevoegd** (zoals toetsenbord + touch nu): knoppen OR, de stick
  van de telefoon wint als hij niet in het midden staat. Het is één persoon, dus "dubbel" levert niets op: er gaat
  nog steeds één input per tick naar de server.
- Rate limits: de telefoon heeft zijn eigen `createConnLimiter()` (60/s, strikes), telt mee in `maxConnPerIp` en
  `MAX_CONNECTIONS`, maar **niet** in de 6 personen van een kamer. Maximaal **één telefoon per speler**, dus hooguit 6
  per kamer.

### 1.3 Wat de telefoon terugkrijgt

Alleen wat de knoppenpagina nodig heeft, nooit spelinhoud:

- `S2C.PAD_OK { resume, game, phase, name, color }` bij koppelen en `S2C.PAD_INFO { game, phase, name, color }` bij
  elke wijziging (andere game in de party-lobby, start, einde, naam/kleur). `phase` = `lobby` | `playing` | `watching` (toeschouwer in een lopend spel).
- De knopindeling haalt de telefoon zelf uit `shared/pads.js` met de game-id (zie §3): de server stuurt geen layout.
- Geen snapshots, geen events, geen room-state, geen andere spelers, geen kamercode, geen seat-token. Daarmee kan
  Verstoppertje of Zeeslag niets verklappen via de telefoon. `PAD_INFO` gaat via een aparte methode
  (`room.padInfo(player)`) en nooit via `publicState()`.
- Trillen in de MVP: lokaal op de telefoon bij een knopdruk. Trillen bij een treffer (van de game) is fase 2.

### 1.4 Reconnect, wegvallen, ontkoppelen, weggaan

- `resume`: een tweede, eigen token (24 tekens, zoals het seat-token) voor de telefoon, in `sessionStorage` van de
  telefoon. Valt de telefoon weg (wifi, scherm uit), dan blijft de koppeling `RECONNECT_GRACE_MS` (60 s) staan en
  stuurt de server de laptop eerst een **nulstaat** (`PAD_OUT` met 0 knoppen) plus `PAD_STATE { connected: false }`,
  zodat er nooit een knop blijft hangen. Binnen 60 s: `PAD_PAIR { resume }` → zelfde koppeling. Daarna vervalt `resume`.
- Extra vangnet op de laptop: komt er 1,5 s geen `PAD_OUT` (hartslag is 500 ms), dan zet `Input` de telefoonstaat op 0.
- **Laptop herlaadt / valt weg:** de koppeling hangt aan de speler, niet aan de laptopverbinding. Na `reattach` krijgt
  de laptop `PAD_STATE` opnieuw (in `resync`). De telefoon toont zolang "Wachten op het scherm…".
- **Ontkoppelen:** laptop `C2S.PAD_UNPAIR` (knop "Telefoon ontkoppelen") of telefoon `C2S.PAD_LEAVE` (knop
  "Stoppen"). De server sluit de telefoon (`CLOSE.PAD_ENDED`, nieuw), wist `resume` en zet de laptopstaat op 0.
- **Nieuwe koppeling terwijl er al een telefoon is:** de nieuwe vervangt de oude (de oude krijgt `PAD_END` en sluit),
  de laptop toont "Andere telefoon gekoppeld". Zie open vraag 2.
- **Speler weg** (`vacate`: verlaten, grace verlopen, kick, bot neemt over) en **kamer dicht**: telefoon krijgt
  `PAD_END { reason }` en wordt gesloten, openstaande tokens van die speler vervallen. Bij een kick telt de barring
  van de laptop ook voor de telefoon niet apart: de telefoon heeft dan geen speler meer om te koppelen.

## 2. Security

| Risico | Maatregel |
|---|---|
| Token raden | 128 bit, 120 s geldig, eenmalig; elke mislukte `PAD_PAIR` telt als verkeerde kamercode (`joinMissed`, ook per /48), dus dezelfde oplopende wachttijd. |
| Kamercodes raden makkelijker maken | Geen kamercode in de link of het antwoord; foute en goede tokens geven tijdens een wachttijd hetzelfde antwoord; `PAD_PAIR` zit in dezelfde limiet als `JOIN`. |
| Token stelen (meekijken, foto van het scherm) | QR alleen na een klik, verdwijnt zodra er gekoppeld is, 120 s geldig, eenmalig. De laptop ziet altijd "📱 gekoppeld" met een ontkoppelknop. Schade is begrensd: een dief stuurt alleen die ene speler aan, ziet niets geheims en kan geen lobby-acties doen. |
| Replay | Token wordt bij de eerste poging verbruikt. `resume` werkt alleen voor een bestaande koppeling en vervalt bij ontkoppelen, vervanging of na 60 s zonder verbinding. `seq` in `PAD_IN` maakt oude berichten op dezelfde verbinding waardeloos. |
| Te veel controllers | Eén per speler (nieuwe vervangt oude), max. 6 per kamer, max. twee openstaande tokens per speler (korte overlap na verversen), globaal plafond op tokens. |
| Flooding | Eigen per-verbinding-bucket (60/s), strikes bij onbekende of verboden berichten, `PAD_TOKEN` in de lobby-bucket. Doorsturen is O(1) (een kopie van 7 bytes per bericht, zie boven) en wordt overgeslagen als de laptop achterloopt. |
| Origin | De telefoonpagina is dezelfde origin; de bestaande `originAllowed`-check in `ws.js` blijft gelden, niets erbij. |
| Token in logs | Nooit loggen (ook niet in debug). Alleen `pad paired/ended { room, player, ip: logIp() }`. Fragment komt niet in http-logs; `Referrer-Policy: same-origin` staat al. Test die de logregels opvangt en controleert dat het token er niet in staat. |
| Verborgen info | De telefoon krijgt alleen game-id, fase, eigen naam en kleur (§1.3). |
| Umami | Geen Umami op `/pad` in de MVP (geen script, geen events). |

## 3. Client

### 3.1 Aparte lichte pagina `/pad`

- `public/pad.html` + `public/js/pad.js` + `public/css/pad.css`. Eigen kleine pagina, niet de hub-bundel: geen
  three.js, geen games, geen muziek. Dezelfde strikte CSP (al via `securityHeaders`), geen inline script of style.
- `server/http.js`: `/pad` serveert `pad.html` met dezelfde `__BUILD__`-vervanging als `index.html` (cache busting
  werkt dan vanzelf), zonder `<!--umami-->`.
- `pad.js` gebruikt `core/net.js` (verbinden, hello, reconnect) maar niet `Session` (die gaat uit van een zitplek).
  DOM alleen via `h()`.
- Schermen: "Koppelen…" → knoppen (naam + kleur bovenin, zodat je ziet wie je bent) → "Wachten op het scherm…" /
  "In de lobby: kijk naar het scherm" → "Gestopt" met uitleg.

### 3.2 De juiste knoppen per game

- Nieuw: `shared/pads.js`, pure data: `PADS[gameId] = { stick: 'stick' | 'none', buttons: [{ label, bit }] }`.
  De `touchButtons` in `public/games/<id>/client.js` gaan hieruit lezen (`touchButtons: PADS.kartrace.buttons`), zodat
  er één bron is. Een test (zoals `controls-list.test.js`) controleert dat elke client met touchknoppen een entry heeft
  en dat ze gelijk zijn. Games zonder entry: de telefoon toont "Dit spel speel je op het scherm".
- De touchlogica uit `core/touch.js` herbruiken (joystick links, knoppen rechts), met een variant die naar
  `pad.js` stuurt in plaats van naar `Input`. Grotere knoppen dan in het spel zelf: het hele scherm is controller.
- `shared/controls.js` (groep `device: 'touch'`) toont op de telefoon onder een knop "Uitleg" dezelfde tekst als in het spel.
- **Bordspellen, Quizkoorts, Raak de Roos, Knalkanon** (`input: false` of `createBoardModule`): buiten de MVP. Daar
  klik je op het scherm; een telefoon als afstandsbediening voegt weinig toe. Quizkoorts is de uitzondering die het
  wel waard is (vier antwoordknoppen, fase 2): de laptop-client vertaalt A/B/X/Y naar een antwoord.

### 3.3 Liggend/staand, wake lock, haptics

- Indeling werkt in beide standen; liggend is de voorkeur (twee duimen). Staand: stick onder, knoppen erboven.
  `screen.orientation.lock('landscape')` alleen proberen na een fullscreen-tik (Android); iOS kan dat niet, daar een
  hint "Draai je telefoon".
- `navigator.wakeLock.request('screen')` na de eerste tik, opnieuw bij `visibilitychange`. Werkt alleen via https
  (productie); geen fout tonen als het niet kan.
- `navigator.vibrate(10)` bij een knopdruk, alleen als `prefers-reduced-motion` niet aan staat. iOS Safari kent
  `vibrate` niet: stil overslaan.
- Geen tekstselectie, geen zoom, geen pull-to-refresh (`touch-action: none`, `user-select: none`,
  `overscroll-behavior: none`), bevestiging voordat "Stoppen" de koppeling verbreekt.

### 3.4 Laptopkant

- Lobby: knop "📱 Telefoon als controller" naast de bestaande QR. **Duidelijk anders** dan de uitnodigings-QR
  (andere titel, tekst "Scan met je eigen telefoon, niet doorsturen"), anders scant een vriend de verkeerde.
- Tijdens het spel: HUD-knop 📱 in `gamehost.js` opent een overlay met de QR (zoals de besturingslijst; het spel
  loopt door). Na koppelen sluit hij vanzelf en staat er een klein "📱"-label in de HUD met ontkoppelen.
- Is de laptop zelf een touchapparaat en is er een telefoon gekoppeld: de touchknoppen op de laptop verbergen.
- Draait de laptop op `localhost`: de QR werkt niet op een telefoon. Toon dan "Open de arcade via het netwerkadres
  van deze computer" in plaats van een QR (geldt ook al voor de bestaande QR).

## 4. Games, latency en fasering

### Latency

- Toetsenbord: toets → wachten op de volgende vaste stap van de laptop (≤ 33 ms) → server.
- Telefoon: tik → server → laptop (+ ongeveer één RTT extra, thuis op wifi zo'n 20–60 ms) → zelfde vaste stap → server.
- Geen extra tick-vertraging: de server stuurt `PAD_IN` meteen door in de message-handler. `ws` zet `TCP_NODELAY`
  al. Op de telefoon samenvoegen per animation frame, niet vaker.
- De telefoon meet zijn RTT met de bestaande `PING`/`PONG` en toont een klein bolletje (groen/oranje/rood).
- Later (alleen als het in de praktijk te traag voelt): een directe WebRTC-datachannel tussen telefoon en laptop op
  hetzelfde netwerk, met de server alleen voor het koppelen. Buiten deze versie: meer code, CSP en lastig op iOS.

### Welke games

| Fase | Games | Waarom |
|---|---|---|
| MVP | Turbo Kart GP, Boemstad, Neon Tikkertje, Tuimelrace, Pinguïnbotsen, Hapvis, Slangenstrijd, Paddle Party, Blokval, Rotsregen, Spookjesdoolhof, Kladderkoning, Rammelrand, Luchtgevecht | Alleen stick + knoppen via `Input`; werkt vanzelf zodra `Input` de telefoon samenvoegt. Officieel testen: Kart, Boemstad, Tikkertje, Tuimelrace, Rammelrand. |
| Fase 2 | Quizkoorts (4 antwoordknoppen), Spetterveld, Tank Tumult, Verstoppertje (tweede stick om te kijken/richten als `rx/ry`), "Klaar"-knop in de lobby, trillen bij een treffer (server-hook per speler) | Vraagt een tweede stick of iets in de game zelf. |
| Buiten scope | Alle bordspellen, Pesten, Raak de Roos, Knalkanon, Minigolf, Kwek Kwek Knal, Stenenbreker (richten/slepen met muis of vinger op het scherm) | Je klikt of richt op het scherm zelf; een knoppenpad helpt niet. |

### MVP in stappen (elke stap een eigen commit)

1. **Protocol + server:** `PadRegistry`, nieuwe berichten en schema's, routing in `rooms.js`/`ws.js`, opruimen bij
   vacate/kick/close, `PROTOCOL_VERSION` 14 → 15. Tests (zie §5).
2. **Laptop:** `Input.setRemote` + vangnet, `S2C.PAD_OUT` in `Session`/`gamehost`, lobbyknop en HUD-overlay met QR.
3. **Telefoonpagina:** `/pad`, `shared/pads.js` (+ `touchButtons` daaruit), wake lock, trillen, staand/liggend.
4. **Controle:** `botclients.js --pad` (elke nep-speler krijgt een nep-telefoon) en `--chaos`, Playwright met een
   laptop-page en een `--mobiel`-page, echte telefoon (iPhone Safari + Android Chrome) via https.

## 5. Protocolversie, tests, docs, risico's en open vragen

**Wire-formaat:** `PROTOCOL_VERSION` 14 → 15. Nieuw: `C2S.PAD_TOKEN`, `C2S.PAD_PAIR { token? | resume? }`,
`C2S.PAD_UNPAIR`, `C2S.PAD_LEAVE`; `S2C.PAD_TOKEN`, `S2C.PAD_OK`, `S2C.PAD_INFO`, `S2C.PAD_STATE`, `S2C.PAD_END`;
`BIN.PAD_IN = 3` (C2S), `BIN.PAD_OUT = 4` (S2C); `ERR.PAD_EXPIRED`; `CLOSE.PAD_ENDED = 4006`. `parseBinary` accepteert
`PAD_IN` alleen (de route in `rooms.handleBinary` controleert dat het een pad-verbinding is, `INPUT` alleen van een speler).

**Tests** (`test/pad.test.js`, `test/pads-layout.test.js`, uitbreiding van `robustness.test.js`):
- token eenmalig, verlopen na 120 s, na verversen blijft het vorige token nog even geldig, plafond op aantal tokens;
- fout/verlopen/gebruikt token → zelfde antwoord, telt als `joinMissed`; tijdens wachttijd ook een goed token geweigerd;
- pad-verbinding mag geen lobby-actie of `INPUT` (strike), geen `JOIN`; laptop mag geen `PAD_IN`;
- `PAD_IN` komt alleen bij de laptop van dezelfde speler aan, nooit bij anderen; nulstaat bij wegvallen telefoon;
- laptop herlaadt → koppeling blijft; `resume` werkt binnen 60 s, niet na ontkoppelen of vervanging;
- tweede telefoon vervangt de eerste; telefoon dicht bij leave, kick, bot-overname en sluiten kamer;
- de telefoon krijgt geen snapshot, event of room-state (ook niet in Verstoppertje en Zeeslag);
- het token staat in geen enkele logregel;
- `Input` voegt telefoon + toetsenbord samen, korte tik telt, vangnet na 1,5 s (nep-DOM);
- `shared/pads.js` klopt met `touchButtons` van elke client.

**Docs:** sectie "Telefoon als controller" in `CLAUDE.md` (kernbesluit uit §0, berichten, regels: nooit spelinhoud
naar de telefoon, token nooit loggen), README "Testen" (twee pages, `--pad`), dit plan bijwerken naar "gebouwd".

**Risico's:**
- Extra latency door de hop via de laptop; in Rammelrand en Kart merkbaar op een trage verbinding. Meten in stap 4.
- Verwarring tussen de uitnodigings-QR en de controller-QR (iemand anders scant de jouwe). Tekst en vormgeving.
- iOS: geen `vibrate`, geen orientation lock, wake lock pas sinds iOS 16.4; scherm uit = verbinding weg (resume vangt het op).
- Een tabblad op de laptop op de achtergrond (timers geknepen) laat de telefoon haperen; de laptop is het scherm, dus meestal zichtbaar.
- Lokaal testen zonder https: geen wake lock, en de QR werkt niet via `localhost`.

**Open vragen voor Timon** (met aanbeveling):

1. **Toetsenbord en telefoon tegelijk, of alleen de telefoon zodra die gekoppeld is?** Aanbeveling: tegelijk,
   samengevoegd. Simpel, geen modus om te vergeten, en het levert geen voordeel op.
2. **Een tweede telefoon die koppelt: de oude vervangen of weigeren?** Aanbeveling: vervangen, met een melding op de
   laptop. Weigeren laat je vastzitten als je oude telefoon leeg is.
3. **Mag de telefoon in de lobby ook iets (Klaar, emoji-reacties)?** Aanbeveling: niet in de MVP; in fase 2 alleen
   "Klaar" en reacties, nooit host-acties.
4. **Quizkoorts als eerste niet-realtime game op de telefoon (fase 2)?** Aanbeveling: ja; vier grote knoppen op je
   telefoon terwijl de vraag op het grote scherm staat is precies waar dit voor is.
5. **Moet dit ook werken op een thuisnetwerk zonder https (laptop als server)?** Aanbeveling: alleen via de echte
   site (https) officieel ondersteunen; lokaal werkt het zonder wake lock, met een melding bij `localhost`.
