# Controllers: echte gamepad en telefoon

Er zijn twee manieren om met een controller te spelen:

- **Echte controller** (Xbox, PlayStation, Nintendo, los merk) via USB of Bluetooth op de laptop. Code: `shared/gamepads.js`,
  `public/js/core/gamepad.js`, `public/js/gamepad-nav.js`, `public/js/gamepad-menu.js`.
- **Telefoon als controller** via een QR-code. Code: `shared/pads.js`, `public/js/pad*.js`. Plan:
  `docs/plan-telefooncontroller.md`.

`gamepad*` gaat dus altijd over de echte controller en `pad*` over de telefoon.

![Lobby met controller](img/gamepad-lobby.png) ![Menu in het spel](img/gamepad-menu.png)

## Vaste knoppen

| Knop | In een spel | In menu's, lobby en uitslag |
| --- | --- | --- |
| Linker stick / D-pad | Bewegen, of de cursor op een bord | Van knop naar knop |
| Rechter stick | Kijken of richten; bij bordspellen het pijltje | Scrollen |
| A | Hoofdactie, zetten | Kiezen |
| B | Tweede actie, stuk loslaten | Terug |
| X, Y, LB, RB, LT, RT | Per spel, zie de tabel | – |
| Start | Menu (het spel loopt door) | Naar de hoofdknop; nog eens = indrukken |
| Select | Besturingslijst (zoals H; het spel loopt door en blijft luisteren) | In de lobby: scrollt naar de besturing |

Bij alle bordspellen: LB of RB gaat naar de knoppen naast het bord en terug, de rechter stick beweegt een pijltje dat
overal kan klikken, RT klikt. Na afloop staat de focus op 'Nog een potje'.

Een keuzelijst: A opent, omhoog en omlaag kiest, A bevestigt, B zet terug. Een tekstveld waarin je typt houdt de focus, ook
als de stick een beetje scheef staat; alleen de D-pad haalt je eruit. Typen kan niet met een controller. Heb je nog geen
naam, dan staat er een voorstel klaar ('Speler 42').

Splitscreen: een controller die in de lobby aan een extra speler is gegeven, bestuurt in het spel alleen het vak van die speler
(ook het bord en de knoppen ernaast). Start en Select openen het menu en de besturingslijst van het hele scherm.

## Per spel

'Was' is de stand vóór deze ronde. 'Nu' is gecontroleerd met een nagebootste controller in een echte browser
(`node tools/gamepad-browsercheck.js --all`): starten vanuit de hub, spelen, menu openen, en de server ziet de invoer.
Kiezers, terug naar de lobby en een rematch gaan in elk spel via dezelfde code; die is getest bij Kart, Kermisknokkers en
Boter-kaas-en-eieren.

| Spel | Was | Nu | Echte controller | Telefoon |
| --- | --- | --- | --- | --- |
| Neon Tikkertje | Spelen ja, menu nee | Ja | Linker stick/D-pad: rennen | stick |
| Boter-kaas-en-eieren | **Nee** | Ja | Linker stick/D-pad: vak kiezen; A: zetten | trackpad (KLIK) |
| Vier op een rij | **Nee** | Ja | Linker stick/D-pad: kolom kiezen; A: schijf laten vallen | trackpad (KLIK) |
| Dammen | **Nee** | Ja | Linker stick/D-pad: veld kiezen; A: stuk pakken en zetten; B: stuk loslaten | trackpad (KLIK) |
| Dammen voor 4 | **Nee** | Ja | Linker stick/D-pad: veld kiezen; A: stuk pakken en zetten; B: stuk loslaten | trackpad (KLIK) |
| Reversi | **Nee** | Ja | Linker stick/D-pad: vak kiezen; A: steen leggen | trackpad (KLIK) |
| Schaken | **Nee** | Ja | Linker stick/D-pad: veld kiezen; A: stuk pakken en zetten; B: stuk loslaten | trackpad (KLIK) |
| Erger je niet! | **Nee** | Ja | Linker stick/D-pad: pion kiezen; A: gooien, en daarna je pion zetten | trackpad (KLIK) |
| Ganzenbord | **Nee** | Ja | A: gooien | trackpad (KLIK) |
| Zeeslag | **Nee** | Ja | Linker stick/D-pad: vak kiezen; A: schip plaatsen of oppakken; daarna schieten; X: schip draaien | trackpad (KLIK) |
| Kwek Kwek Knal | Spelen ja, menu nee | Ja | Linker stick/D-pad: vizier bewegen; Rechter stick: vizier fijn bijsturen; RT/A: schieten; X/B/LB: herladen | trackpad (SCHIET, LAAD) |
| Tank Tumult | Spelen ja, menu nee | Ja | Linker stick/D-pad: rijden in die richting; Rechter stick: mikken; RT/A/RB: schieten | twee sticks (VUUR) |
| Turbo Kart GP | Spelen ja, menu nee | Ja | Linker stick/D-pad: sturen; A/RT: gas geven; LT: remmen; B/RB: driften; in de lucht een trick; X/LB: item gebruiken | stick (GAS, DRIFT, ITEM) |
| Slangenstrijd | Spelen ja, menu nee | Ja | Linker stick/D-pad: sturen | stick |
| Paddle Party | Spelen ja, menu nee | Ja | Linker stick/D-pad: batje schuiven | stick |
| Stenenbreker | Spelen ja, menu nee | Ja | Linker stick/D-pad: batje schuiven; A/RT: bal afschieten | stick (START) |
| Boemstad | Spelen ja, menu nee | Ja | Linker stick/D-pad: lopen; A/RT: bom leggen | stick (BOM) |
| Spookjesdoolhof | Spelen ja, menu nee | Ja | Linker stick/D-pad: lopen | stick |
| Blokval | Spelen ja, menu nee | Ja | Linker stick/D-pad: opzij = schuiven, omhoog = draaien, omlaag = sneller; X/RB: draaien met de klok mee; B/LB: draaien tegen de klok in; A: meteen laten vallen | stick (DRAAI, VAL) |
| Minigolf | Spelen ja, menu nee | Ja | Linker stick/D-pad: opzij = richten, omhoog en omlaag = kracht; Rechter stick: meteen in die richting mikken; LT/LB: vasthouden: fijner draaien; A/RT: slaan | trackpad (SLAAN) |
| Onthoud ’m | **Nee** | Ja | Linker stick/D-pad: kaart kiezen; A: omdraaien | trackpad (KLIK) |
| Mijnenveger | **Nee** | Ja | Linker stick/D-pad: vak kiezen; A: vak vegen; X: vlag zetten | trackpad (OPEN, VLAG) |
| Ruimtegolf | Spelen ja, menu nee | Ja | Linker stick/D-pad: bewegen; A/RT: schieten | stick (VUUR) |
| Rotsregen | Spelen ja, menu nee | Ja | Linker stick/D-pad: opzij = draaien, omhoog = gas; A/RB: schieten; B/RT: gas geven | stick (VUUR, GAS) |
| Spetterveld | Spelen ja, menu nee | Ja | Linker stick/D-pad: lopen; Rechter stick: rondkijken; RT/RB: schieten; A: springen; X: herladen; B: bukken aan/uit; LB: liggen aan/uit; Y: houding wisselen: staan, bukken, liggen | stick + kijkvlak (BUK, LAAD, SPRING, VUUR) |
| Pesten | **Nee** | Ja | Linker stick/D-pad: kaart kiezen; A: kaart spelen; B: gevraagde kleur annuleren; X: kaart pakken; Y: passen | trackpad (KLIK) |
| Quizkoorts | **Nee** | Ja | A: antwoord A; B: antwoord B; X: antwoord C; Y: antwoord D | antwoordknoppen (A, B, C, D) |
| Pinguïnbotsen | Spelen ja, menu nee | Ja | Linker stick/D-pad: glijden; A/RT: duwen: een stoot vooruit | stick (DUW) |
| Knalkanon | **Nee** | Ja | Linker stick/D-pad: opzij = hoek van de loop, omhoog en omlaag = kracht; LB: naar links rijden (kost brandstof); RB: naar rechts rijden (kost brandstof); X: volgend wapen; A/RT: vuur | trackpad (RICHT) |
| Hapvis | Spelen ja, menu nee | Ja | Linker stick/D-pad: zwemmen; A/RT: sprintje (hap) | stick (HAP) |
| Kladderkoning | Spelen ja, menu nee | Ja | Linker stick/D-pad: rollen; A/RT: spetterstoot (duw) | stick (DUW) |
| Raak de Roos | **Nee** | Ja | Linker stick/D-pad: richten; Rechter stick: fijn richten; A/RT: vasthouden = spannen, loslaten = schieten; B: boog laten zakken zonder te schieten | trackpad (SPAN) |
| Tuimelrace | Spelen ja, menu nee | Ja | Linker stick/D-pad: rennen; A: springen; B/X/RT: duwen | stick (SPRING, DUW) |
| Verstoppertje | Spelen ja, menu nee | Ja | Linker stick/D-pad: lopen; Rechter stick: rondkijken; A/RT: zoeker: voorwerp aantikken. Verstopper: plek innemen of verlaten; X/RB: verstopper: volgende vermomming; LB: verstopper: vorige vermomming; Y/LT: zoeker: rennen. Verstopper: wiebelen | stick + kijkvlak (VORM, WIEBEL, TIK) |
| Luchtgevecht | Spelen ja, menu nee | Ja | Linker stick/D-pad: sturen; omhoog en omlaag = neus; RT/A: schieten; B/LB: rol: ontwijkt kogels; X/RB: raket (als je een doel vast hebt) | stick (VUUR, ROL, RAKET) |
| Rammelrand | Spelen ja, menu nee | Ja | Linker stick/D-pad: lopen en richten; vechter kiezen; A: aanval; bij het kiezen: klaar; B: speciaal; X: springen; Y/LT/RT: schild en ontwijken; RB: smash, vasthouden = opladen; LB: grijpen; Rechter stick: smash in die richting | stick (SLA, SPRING, TRUC, SMASH, SCHILD, GRIJP) |
| Krochtkruipers | Nieuw via main; spelen ja, menu nee | Ja | Linker stick/D-pad: lopen; klasse of verbetering kiezen; Rechter stick: mikken (zonder gaat het vanzelf); A/RT: aanvallen, vasthouden mag; bij het kiezen: klaar; B/LB: eerste vaardigheid van je klasse; X/RB: tweede vaardigheid van je klasse; Y/LT: ontwijken: een korte duik | twee sticks (AANVAL, KUNST 1, KUNST 2, DUIK) |
| Kermisknokkers | Spelen ja, menu nee | Ja | Linker stick/D-pad: lopen; omlaag bukken, omhoog springen; knokker kiezen; A: lichte klap; bij het kiezen: klaar; B: zware klap; LB/RB/RT: speciale streek; X: springen; Y/LT: blokkeren (met omlaag: gebukt) | stick (LICHT, ZWAAR, STREEK, SPRING, BLOK) |

Nieuw spel of andere knoppen: pas de entry in `GAMEPADS` aan. De groep 'Controller' in de besturingslijst komt uit dezelfde
entry, dus die klopt vanzelf. `test/gamepad.test.js` eist een entry voor elk spel in de catalogus.

## Hoe het werkt

- `gamepads` (`core/gamepad.js`) is de enige plek die `navigator.getGamepads` leest. Hij kiest één controller: de gekozen
  controller, anders de laatst gebruikte. Hij past de dode zone toe en onthoudt korte tikken tussen twee ticks.
- `PadReader` vertaalt dat naar spelinvoer volgens `GAMEPADS`. `Input` heeft er zelf een; spellen zonder `Input`
  (Raak de Roos, Knalkanon, Quizkoorts) krijgen hem als `ctx.gamepad`. Bordspellen gaan via `onGamepad` in `board/kit.js`.
- `gamepad-nav.js` bepaalt elk beeld wie de controller heeft: dialoog, verbindingsmelding, spelmenu, zijpaneel, lobby of het
  spel. Een knop die je bij die wissel nog vasthoudt telt pas weer nadat je hem loslaat: A in het menu is dus geen schot.
- De navigatie verplaatst alleen de gewone focus en klikt gewone knoppen. Verborgen informatie blijft daardoor op de server,
  en het berichtformaat (`PROTOCOL_VERSION`) is niet veranderd.
- Trillen: `ctx.rumble('bump' | 'hit' | 'boom')`, alleen als jij geraakt wordt of botst. Uit bij `prefers-reduced-motion`,
  met de schakelaar in lobby en menu, of als je de controller 20 seconden niet hebt gebruikt.

## Instellingen

In de lobby verschijnt onder de besturing een blok zodra er een controller is: welke controller, kijksnelheid, dode zone en
trillen. Ze worden bewaard in de browser. Trek je de controller eruit, dan laat het spel alles los; er komt een melding en
na aansluiten speel je verder.

## Beperkingen

- De Gamepad API werkt alleen via **https of localhost**. Open je de arcade via een kaal netwerkadres, dan staat dat in de
  besturingslijst.
- De browser toont een controller pas nadat je er een knop op hebt ingedrukt.
- Volledig scherm, uitnodiging kopiëren en het aanzetten van geluid vragen in sommige browsers een echte klik of toets.
- Eén controller per browservenster. Twee spelers met twee controllers op één laptop kan niet; de tweede speler gebruikt een
  eigen apparaat.
- Knoppen worden op plek gelezen. Bij Nintendo-controllers zitten A en B (en X en Y) omgekeerd; de lijst toont de letter die op
  die plek staat, als de browser de controller herkent.
- Een controller zonder standaardindeling kan verwisselde knoppen hebben. De rechter stick doet daar pas mee nadat hij een keer
  in het midden stond, zodat triggers die op -1 rusten je niet laten ronddraaien.

## Telefoon: wat is er bijgewerkt

- Labels passen in de ronde knoppen (`labelSize` in `pad-layout.js`, maximaal 7 tekens). SPECIAAL heet nu TRUC (Rammelrand)
  en STREEK (Kermisknokkers); HERLAAD heet LAAD, ONTWIJK heet DUIK (Krochtkruipers). Ook de knoppen op het scherm zelf zijn aangepast.
- Staand rust de stick boven de knoppen in plaats van eronder (viel op bij Kermisknokkers en Rammelrand).
- De tekst 'Sleep om te kijken' valt niet meer onder LAAD.
- Het trackpad rekent met het tijdstip van de aanraking en middelt de snelheid, dus het pijltje schiet minder uit.
- Nieuwe instelling 'Pijltje en kijken': rustig, normaal of snel.

### Voorstellen (niet gebouwd)

1. **Trillen op de telefoon bij een treffer.** Vraagt een nieuw bericht naar de telefoon, dus een hogere `PROTOCOL_VERSION`.
   iPhones ondersteunen trillen in de browser niet.
2. **Bordspellen met een D-pad op de telefoon** naast het trackpad: één tik is één vak. De cursor in `board/kit.js` kan dat al.
3. ~~**Lobby bedienen met de telefoon**~~ Gebouwd als afstandsbediening (fase M1 in `docs/plan-telefoon-beter.md`): de
   telefoon is in de lobby een extra controller (`gamepads.setRemote`) voor dezelfde navigatie. Een eigen menu op de telefoon
   volgt in fase M2.
4. **Joystick op een vaste plek** als instelling, voor wie de zwevende stick kwijtraakt.

## Alleen met echte apparaten te controleren

- Xbox- en PlayStation-controller via USB én Bluetooth: herkenning, knopnamen, trillen (Chrome/Edge; Firefox en Safari
  verschillen per versie).
- Een versleten of los merk controller: is de dode zone 'Normaal' genoeg?
- Kijksnelheid in Spetterveld en Verstoppertje op gevoel.
- Telefoon: trackpadgevoeligheid, en of de knoppen onder je duim goed liggen (iPhone en Android).

## Testen

```bash
node --test test/gamepad.test.js test/gamepad-nav.test.js test/gamepad-games.test.js
node tools/gamepad-browsercheck.js                    # lobby, Kart, Spetterveld, bordspel, Quizkoorts, Kermisknokkers
node tools/gamepad-browsercheck.js --all --only chess,ludo   # audit; zonder --only alle spellen
node tools/pad-browsercheck.js                        # de telefoon
```
