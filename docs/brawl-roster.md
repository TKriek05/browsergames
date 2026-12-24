# Rammelrand: vechters maken

Elke vechter is data: één bestand in `shared/games/brawl-roster/` (hoe hij beweegt en slaat) en één in
`public/games/brawl/roster/` (hoe hij eruitziet). De motor (gedeelde fysica, server, bots, client) leest die data;
voor een nieuwe vechter hoef je dus geen motorcode aan te raken, zolang je binnen de eigenschappen en effecten
hieronder blijft.

Maximaal **16 vechters** (4 bits op de draad, `MAX_FIGHTERS`). De volgorde in `shared/games/brawl-roster/index.js`
is het nummer op de draad: **voeg nieuwe vechters altijd achteraan toe**, schuif nooit bestaande op.

## Stappenplan nieuwe vechter

1. **`shared/games/brawl-roster/<id>.js`**: kopieer een bestaande vechter die er het dichtst bij zit. `id` = de
   bestandsnaam (kleine letters, geen streepjes). Vul `name`, `line` (≤ 34 tekens, staat op de kiezerskaart), `stats`,
   `scale`, `moves` en eventueel `bot` in (formaat hieronder).
2. Zet hem **achteraan** in `ROSTER` in `shared/games/brawl-roster/index.js`.
3. **`public/games/brawl/roster/<id>.js`**: `{ id, body(m), striker(m), icon(ctx, d) }`, eventueel `colors`
   en `pose`. Zet hem in `CLIENT_ROSTER` in `public/games/brawl/roster/index.js`.
4. Eigen `fx` op een move (vonkjes bij de hitcircles)? Voeg die toe aan `MOVE_FX` in `public/games/brawl/scene-fx.js`.
5. Draai `npm test`. `test/brawl-roster.test.js` keurt je bestand (zie "Wat de test controleert"); andere Rammelrand-tests
   laten elke vechter elk podium halen en vanaf de rand terugkomen (bots).
6. Speel hem: `npm run dev`, Solo bij Rammelrand, en kijk of hij klopt (desktop én telefoon). Bekijk ook een potje met
   6 bots: `node tools/botclients.js --game brawl --clients 6 --fire --set mode=tijd,duration=120 --duration 70`.
   Balans: `node tools/brawl-balance.js --fighters <id>,wekker,ketel --games 10` (zie `docs/brawl-balans.md`).
7. Heeft hij iets bijzonders dat de speler moet weten (zweven, luchtdash, muursprong, hurken, opladen en bewaren)? Zet
   de regel daarvoor dan in `shared/controls.js` (kant-en-klare teksten onder "Besturingstekst" hieronder). Nu gebruikt geen
   enkele vechter dit, dus staat het er niet in; `test/controls-list.test.js` keurt een tekst af die niemand waarmaakt.
   **Geef H nooit een actie.**
8. De catalogustekst (`shared/catalog.js`, "Zes vechters …") en de kiezer moeten mee als er meer vechters komen. De
   kiezer (`PICK` in `public/games/brawl/view.js`) is nu één rij kaarten van 72 px op een canvas van 480 px: **past tot 6
   vechters** (462 px; 7 wordt 540 px). Vóór vechter 7 is de aangepaste kiezer nodig (kleinere kaarten, twee rijen boven
   de 8, tot 16 vechters): die staat klaar op branch `ai/b-groep2`, commit 5283eb9.

### Besturingstekst voor bijzondere eigenschappen

Te gebruiken bij de eerste vechter die het kan: een groep `Sommige vechters` in de entry `brawl` van `shared/controls.js`, na
"Aanvallen & combo's", met alleen de regels die een vechter in het roster echt gebruikt.

| Eigenschap | `keys` | `text` |
| --- | --- | --- |
| `glide` | `['Spatie']` | Vasthouden als je valt: zweven |
| `wallJump` | `['Spatie']` | Tegen een muur: muursprong |
| `airDash` | `[['A', 'A'], ['D', 'D']]` | In de lucht twee keer tikken: luchtdash |
| `climb` | `['A', 'D']` | Tegen een muur aan houden: klimmen |
| `crouch` | `['S', '↓']` | Op de grond vasthouden: hurken (kleiner doelwit) |
| `store` op een special | `[['K', 'Shift']]` | Speciaal opladen en met het schild de lading bewaren |

Een toets mag maar één keer in een groep staan: voeg `glide` en `wallJump` samen tot één regel als allebei voorkomen. Bij `glide`
hoort ook de touchregel SPRING van Rammelrand: "Springen; vasthouden als je valt = zweven (sommige vechters)" (alleen
daar, niet bij andere games met een SPRING-knop).

## Shared bestand

```js
import { ACT, ONCE, hb, mv } from '../brawl-moves.js';
const S = ACT;

export default {
  id: 'wekker',
  name: 'Wekker',
  line: 'Licht en snel, drie sprongen',
  stats: { weight: 84, run: 11.5, airJumps: 2, h: 1.9 },       // alleen wat afwijkt
  scale: { reach: 0.95, power: 0.88, slow: -1, heavy: 0, land: -1 },
  moves: {                                                       // eigen moves; de rest komt uit de normale set
    [S.NSPEC]: mv(26, [hb(6, 18, 0, 1.0, 1.55, 1.5, 3, 0, 80, { both: true, every: 4 })], { float: [4, 20], fx: 'ring' }),
    [S.SSPEC]: …, [S.USPEC]: …, [S.DSPEC]: …,                    // alle vier specials zijn verplicht
  },
  bot: { prefer: { [S.NSPEC]: 0.5 }, routes: { [S.DTILT]: [[S.FSMASH, 0]] } },  // optioneel
};
```

- **`scale`** schaalt de normale aanvallen (`NORMALS` in `brawl-moves.js`) die de vechter niet zelf geeft:
  `reach` (bereik, 0,6–1,6), `power` (schade/terugslag, 0,6–1,5), `slow` (ticks erbij of eraf, −3…3), `heavy` (zwaarder
  gevoel, −3…3), `land` (landingslag erbij, −4…6).
- **`moves`**: per actie-id een move (`mv(total, hits, extra)`, hitcircle `hb(f0, f1, x, y, r, dmg, kb, kg, ang, extra)`).
  Het formaat van frame data (vensters, cancels, `charge`, `float`, `armor`, `counter` …) staat bovenin
  `shared/games/brawl-moves.js`. Elke aanval mag je vervangen; specials (33–36) moet je zelf geven.
- **`bot`** (optioneel): `prefer` = bonus (±3) per move in de keuze van de bot; `routes` = extra combo-routes
  `{ [geraakt met]: [[volgende move, 0|1 = eerst springen], …] }` bovenop de standaardroutes.

Een vechter mag nooit motorcode nodig hebben: alles gaat via de eigenschappen en effecten hieronder. Mist er iets,
breid dan de motor uit (`shared/games/brawl-effects.js` als woordenlijst, plus de code die het uitvoert) en schrijf
er een test bij in `test/brawl-moves-motor.test.js` (voorspeld) of `test/brawl-effects.test.js` (server).

## Eigenschappen (`stats`)

Alles optioneel; standaardwaarden en grenzen in `STAT_DEFAULTS` en `STAT_RANGE` (`shared/games/brawl-effects.js`).

| Sleutel | Standaard | Betekenis |
| --- | --- | --- |
| `weight` | 100 | gewicht: terugslag × 200 / (100 + weight) |
| `run`, `air` | 9,8 / 9 | topsnelheid op de grond / in de lucht |
| `acc`, `airAcc` | 0,3 / 0,14 | hoe snel hij die haalt (deel van het verschil per tick) |
| `friction` | 0,78 | snelheid die blijft per tick bij stoppen (hoger = glijden, 0,99 = ijs) |
| `jump`, `jump2` | 18 / 17 | afzetsnelheid eerste sprong / luchtsprongen |
| `airJumps` | 1 | sprongen in de lucht (0–3) |
| `grav`, `fall`, `fastFall` | 1,5 / 21 / 30 | zwaartekracht per tick, valsnelheid, snel vallen |
| `w`, `h` | 0,6 / 2,1 | halve breedte en hoogte van het lijf (hurtbox) |
| `crouch` | 0 | 0 = kan niet hurken; anders de hoogte gehurkt (deel van `h`). S vasthouden op een vaste vloer |
| `dashMul`, `dashT`, `dashAgain` | 1,55 / 8 / false | dash-snelheid (× run), lengte, mag een dash op een dash volgen |
| `airDash`, `airDashV`, `airDashT` | 0 / 14 / 7 | luchtdashes per vlucht (dubbeltik in de lucht), snelheid, ticks; zonder zwaartekracht |
| `glide`, `glideFall` | 0 / 3,5 | ticks per vlucht zweven (Spatie vasthouden tijdens het vallen), valsnelheid dan |
| `wallJump`, `wallJumpV` | 0 / [12, 17] | muursprongen per vlucht (Spatie tegen een zijmuur), snelheid [weg, omhoog] |
| `climb`, `climbV` | 0 / 7 | ticks per vlucht klimmen (richting de muur vasthouden), klimsnelheid |

Alles wat "per vlucht" is, staat weer op nul zodra je landt of geraakt wordt.

## Effecten op een move

Naast de frame data uit `brawl-moves.js`. Tikken zijn ticks van de actie (30 per seconde). Alles staat ook in het
commentaar bovenin `shared/games/brawl-effects.js`.

| Sleutel | Waar beslist | Wat |
| --- | --- | --- |
| `shot { at, kind, … }` | server, client vliegt mee | een schot of geplaatst ding vertrekt op tick `at` (zie Schoten) |
| `store` | voorspeld | special met `charge`: schild tijdens het laden bewaart de lading; volgende keer gaat hij verder, vol = meteen weg |
| `rapid [a, b, n]` | voorspeld | knop vast op tick b = terug naar tick a, hoogstens n keer (meerslagsrij) |
| `reflect [a, b]` | server | schoten die je in dit venster raken vliegen terug en zijn van jou (`reflectR`, `reflectMul`) |
| `intang [a, b]` | voorspeld + server | niets raakt je in dit venster |
| `tele { at, d, v }` | voorspeld | teleport d eenheden langs de stick (geen stick = omhoog), daarna snelheid v; nooit in een vloer |
| `hook { at, x, y }` | voorspeld | kapstok plaatsen (vooruit/omhoog vanaf de voeten), één per vechter |
| `zip { at, v, r }` | voorspeld | naar je kapstok vliegen met snelheid v als hij binnen r ligt; de kapstok is dan op |
| `buff { at, kind, t, mul }` | `speed` voorspeld, rest server | zelfbuff voor t ticks: `speed` (lopen/vliegen × mul), `power` (jouw klappen × mul), `shield` (klappen op jou × mul) |
| `field { f0, f1, x, y, r, force }` | server | trekt (force < 0) of duwt (force > 0) anderen binnen r (magneet, windstoot) |
| `luck [{ w, mul, kb, burn, stun, fx }]` | server (eigen rng) | per treffer kiest de server één uitkomst (gewicht w): schade × mul, terugslag × kb, extra brand of verdoving |
| `cmdHit { at, dmg, kb, kg, ang }` | server | commandogreep: een hitcircle met `cmd` pakt door het schild heen, houdt vast en slaat op `at` |
| `counter [a, b]`, `armor [a, b]` | server | (bestond al) terugslaan / niet wegvliegen in het venster |

Extra's op een hitcircle: `burn: [keer, om de n ticks, schade]` (brandschade in de tijd), `unblock` (door het schild),
`cmd` (commandogreep, met `cmdHit` op de move).

Toeval zit nooit in `shared/`: de server trekt (`game.rng`) en vertelt de uitkomst (`luck`-event, de schade).

### Schoten (`shot`)

`{ at, kind, x, y, vx, vy, grav, life, r, dmg, kb, kg, ang, max, bounces, bounceV, arm, stun, aim, chargeV, chargeDmg }`,
standaard in `SHOT_DEFAULTS`.

| `kind` | Gedrag |
| --- | --- |
| `line` | recht vooruit, tot `life` ticks of een muur |
| `arc` | met zwaartekracht `grav` (boog) |
| `bounce` | boog die `bounces` keer op een vloer stuitert (`bounceV` = vaste stuitersnelheid) |
| `mine` | valt op de vloer, wordt na `arm` ticks scherp, ontploft onder een ander (niet de eigenaar) |
| `snare` | als een mijn, maar houdt wie erin stapt `stun` ticks vast |
| `hook` | de kapstok van `hook`; geen schade, alleen voor de eigenaar |

- `max` (1–3): zoveel van deze move tegelijk per vechter; de oudste verdwijnt. Hoogstens 24 schoten in het spel.
- `aim: true`: de stick kiest de richting. `chargeV`/`chargeDmg`: extra snelheid en schade bij volle lading (een special
  met `charge` laadt zolang B vastzit).
- Schoten botsen alleen met vaste vloeren (niet met plankjes) en vliegen op 1/64 eenheid (`flyShot` in
  `shared/games/brawl-shots.js`, deterministisch). Schild houdt ze tegen, `reflect` kaatst ze terug, `counter` slaat terug.
- **Op de draad:** een schot gaat één keer mee als record van 12 bytes wanneer het ontstaat (en 2 bytes wanneer de server het
  weghaalt); beide kanten vliegen het daarna zelf. Eén keer per seconde (de langzame sectie, alleen tijdens het spelen) gaan
  alle levende schoten nog eens mee en trekt de client zijn lijst daarmee gelijk, dus een gemist record is binnen een seconde
  hersteld (ook voor een nieuwe toeschouwer). Dat kost 12 bytes per levend schot per seconde.
  Een schot verschijnt bij de schutter dus pas als het serverrecord binnen is (± ping), niet voorspeld.
- Is de eigenaar definitief af (geen levens meer), dan verdwijnt alles wat van hem rondvliegt of ligt.

## Client bestand

```js
import { lathe, bar, TAU, INK } from '../model-kit.js';

export default {
  id: 'wekker',
  body(m) { … },          // MeshBuilder: kijkt naar +x, voeten op y = 0, ± w breed en h hoog
  striker(m) { … },       // waarmee hij slaat (zit aan de arm)
  icon(ctx, d) { … },     // 2D-icoon; d = { dot, shape, color, INK, roundRect }, pen staat al goed
  colors: { shot: '#ffcc33' },  // optioneel: kleur van zijn schoten (anders de spelerkleur)
  pose(p, o) { … },       // optioneel: houding bijstellen na de standaardhouding (poses.js)
};
```

Gebruik eigen vormen en namen (geen bestaande personages). Modellen zijn low-poly met vertexkleuren; `color(…, { tint: 1 })`
krijgt de spelerkleur.

## Wat de test controleert

`test/brawl-roster-check.js` (gebruikt door `test/brawl-roster.test.js`):

- elk bestand staat in de index, id = bestandsnaam, hoogstens 16;
- alleen bekende sleutels (`stats`, `scale`, moves, hitcircles, schoten, geluk, `bot`), stats binnen `STAT_RANGE`;
- frame data sluit aan: vensters binnen `total` (≤ 63, 6 bits), f0 < f1, cancels/charge binnen de move, luchtaanvallen met
  landingslag, een worp laat één keer los, laden vóór de eerste treffer, schot na het laden;
- precies vier specials, en de up special brengt je terug (omhoog, teleport of kapstok);
- elke move komt uit de knoppen (`INPUT` in `server/games/brawl-bot-moves.js`) en de bot kent hem;
- er is een clientbestand met `body`, `striker` en `icon`.

Testvechters die elk effect gebruiken staan in `test/brawl-proef.js` (niet in het roster): goed om af te kijken.
