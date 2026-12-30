# Plan: Krochtkruipers (game `crypt`)

Een co-op roguelike voor twee: samen een krocht in, kamer voor kamer, met een baas aan het eind. Goedgekeurd idee
(via een deellink). Dit is het plan voor de kleinste goede eerste versie; wat er uiteindelijk in zit staat onderaan.

## Genre-afbakening

- **Co-op, geen versus.** Twee spelers winnen of verliezen samen. Een bot mag de tweede plek vullen, de rest kijkt mee.
- **Eén run = één potje** (ongeveer 5 tot 15 minuten). Nieuwe run = nieuwe seed. Geen opslag, geen accounts, geen valuta.
- **Geen** inventaris, geen uitrusting met statistieken, geen open wereld, geen winkel. Groeien doe je alleen met een
  keuze uit drie verbeteringen na elke kamer.
- Verschil met Tank Tumult en Spetterveld: die zijn tegen elkaar. Hier zijn de tegenstanders tientallen monsters.
- Eigen namen, eigen vormen, eigen teksten. Niets verwijst naar een bestaande game.

## Spelverloop

1. **Klasse kiezen** in het aftellen (max. 25 s, korter als iedereen klaar is). Twee keer dezelfde klasse mag.
2. **Kamer**: 2 of 3 golven monsters. Alles dood = kamer schoon, wie neerlag staat weer op.
3. **Verbetering kiezen**: ieder krijgt een eigen aanbod van drie (max. 20 s, anders kiest de server).
4. Volgende kamer, elke drie kamers een nieuwe verdieping met een ander uiterlijk. De laatste kamer is de baas.
5. **Neer** = 0 leven. Je maat raapt je op door bij je te staan. Liggen jullie allebei, dan is de run voorbij.
6. Geen eindeloze kamers: na 2,5 minuut (baas: 4) dringt het duister op en kost elke seconde leven, steeds meer.

## Zes klassen

Iedereen: lopen, mikken, basisaanval (A), twee vaardigheden (B, X) en ontwijken (Y, kort onraakbaar).

| Klasse | Speelstijl | Basis | Vaardigheid 1 | Vaardigheid 2 |
| --- | --- | --- | --- | --- |
| Knekelaar | oproeper | botsplinter | Verrijs: twee knekels vechten mee | Knalbotten: je knekels ontploffen |
| Vonkenaar | tovenaar, afstand | vonken | Vuurbol: grote knal | IJsgolf: bevriest alles om je heen |
| Beukelaar | krijger, vlakbij | brede houw | Wervelslag | Razernij: sneller, en elke klap geneest |
| Schemerling | schade over tijd, zelfschade | vloekschicht | Bloedpact: kost leven, waaier van vloeken | Zielsteek: vloeken knappen en genezen jou |
| Mosmeester | genezer, planten | doornzaad | Bloesemkring: geneest jullie allebei | Doornplant: schiet zelf |
| Kruitkop | hagel en vallen | hagelschot | Kruitvat: grote knal na even wachten | Lokpop: lokt monsters en knalt |

## Hergebruik

- `ArcadeGame` (fases, `InputQueue`) en `createArcadeCore` + `Predictor`: eigen held voorspeld, al het andere geïnterpoleerd.
- `LagHistory` voor aanvallen die meteen raken (houw, wervelslag, golven): getest tegen wat de speler zag.
- Mikken zoals Tank Tumult: muis, rechterstick (gamepad of telefoon), en anders vanzelf op het dichtstbijzijnde monster.
- `ByteWriter`/`ByteReader`, `createFx`, `hudtext`, `PADS`, bestaande geluiden en muziekstijlen.
- Kiezen via `onAction` (`{ pick, ok }`), zoals Kermisknokkers.
- Nieuw: kamergenerator, monsters met een afstandsveld per speler (één keer zoeken voor alle monsters samen).

## Gedeeld en deterministisch

- `shared/maps/crypt-rooms.js`: kamer uit (runseed, kamernummer) met `createRng`. Client en server bouwen dezelfde kamer.
- `shared/physics/crypt.js`: lopen en ontwijken. Alleen `+ - * /`, `Math.sqrt` en afronden op 1/64; geen trig, geen toeval.
- Al het andere (monsters, schade, aanbod, bots) alleen op de server, met de rng van de server.

## Wire-formaat

Bestaande berichten blijven gelijk, dus **`PROTOCOL_VERSION` blijft 17**.

- **Invoer:** het gewone inputpakket. Het `aim`-veld (16 bits) draagt de mikrichting (10 bits) en de kijktijd in stappen
  van 6 ms (6 bits, modulo 384 ms). Zo kan de server terugspoelen zonder extra bericht.
- **Snapshot** (één buffer voor iedereen, er is geen geheime informatie):
  - kop: fase, resttijd, runseed, kamer, aantal kamers, golf, duister;
  - per speler ± 26 bytes: exacte loopstand, leven, klasse, cooldowns, vlaggen;
  - monsters: 48 vaste plekken, bitmasker van 6 bytes + 6 bytes per levend monster (soort, stand en plek in één u32);
  - projectielen 5 bytes, helpers en vloervlakken 6 à 7 bytes per stuk;
  - het aanbod en de gekozen verbeteringen alleen in de keuzefase.
- **Events** (JSON) alleen voor zeldzame dingen: knal, golf, neer, opgeraapt, gekozen. Nooit per klap.

## Niet in de eerste versie

Routekeuze tussen kamers, meerdere bazen, elitemonsters, vallen in de vloer, meer dan twee spelers, dagelijkse seed,
vrijspelen, schadegetallen per klap.

## Wat er in v1 zit (na het bouwen)

- Zes klassen, vijf gewone monstersoorten en de Kelderkoning, zestien verbeteringen, drie lengtes (5, 7 of 10 kamers) en drie
  moeilijkheden. `PROTOCOL_VERSION` is niet verhoogd: bestaande berichten zijn gelijk gebleven.
- Gemeten (bots, headless, hele runs): 29 tot 37 monsters tegelijk, gemiddeld ± 0,01 ms per tick (uitschieter 7,5 ms),
  snapshots gemiddeld ± 160 bytes en hoogstens 366 bytes.
- Balans met `tools/crypt-balance.js`, runs van 7 kamers, percentage gehaald:

| Klasse | makkelijk, bots easy (126 runs) | normaal, bots normal (252 runs) | zwaar, bots hard (168 runs) |
| --- | --- | --- | --- |
| Kruitkop | 98 % | 89 % | 46 % |
| Beukelaar | 98 % | 80 % | 30 % |
| Mosmeester | 100 % | 80 % | 30 % |
| Knekelaar | 90 % | 74 % | 20 % |
| Vonkenaar | 79 % | 74 % | 38 % |
| Schemerling | 88 % | 70 % | 25 % |
| Alle runs | 92 % | 78 % | 32 % |

Kruitkop is de sterkste klasse in handen van bots; bots mikken perfect op afstand, dus kijk bij echte spelers opnieuw.

![Een gevecht op de laptop](img/crypt-gevecht.png)
![Hetzelfde gevecht op de telefoon](img/crypt-gevecht-telefoon.png)
![De Kelderkoning](img/crypt-baas.png)
