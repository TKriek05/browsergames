# Timon's Arcade draaien op CloudPanel

Stappenplan om de arcade live te zetten als **Node.js-site in CloudPanel**, achter **Cloudflare**.
Reken op ± 30 minuten de eerste keer. Daarna is updaten één commando.

Het meeste werk doet [`deploy/cloudpanel-setup.sh`](../deploy/cloudpanel-setup.sh): Node controleren,
code ophalen, `.env` schrijven, `npm ci`, pm2 starten, opstarten na een reboot regelen en de
nginx-regels voor je klaarzetten.

## Hoe het in elkaar zit

```
Speler ──https/wss──▶ Cloudflare ──▶ nginx van CloudPanel (:443) ──▶ Node-app op 127.0.0.1:3000
                                         ├─ /      → bestanden + /healthz
                                         └─ /ws    → WebSocket (Upgrade-headers)
```

- De Node-app serveert zelf de website én de WebSockets op één poort.
- nginx (door CloudPanel beheerd) doet SSL en stuurt alles door naar de app.
- pm2 houdt de app draaiende en start hem opnieuw na een crash of reboot.
- Kamers staan in het geheugen van de app: **één instance**, geen cluster.

## Wat je nodig hebt

- Een VPS met **CloudPanel v2** (bijv. Hetzner), Ubuntu of Debian.
- Een domein in **Cloudflare**, bijvoorbeeld `games.kriekies.online`.
- Een manier om in te loggen op de server: SSH (Windows: PowerShell of Terminal, macOS/Linux:
  Terminal, telefoon/Chromebook: een app zoals Termius) of de webconsole van je VPS-provider.
- De code op GitHub: `TKriek05/browsergames` (zie [SETUP.md](SETUP.md)). Je hoeft de repo
  **niet** op je eigen computer te hebben: de server haalt hem zelf op.

In de voorbeelden: domein `games.kriekies.online`, site-user `tkriek-games`, App Port `3000`.
Vervang die door je eigen waarden.

---

## Stap 1 – DNS in Cloudflare

*Cloudflare → je domein → DNS → Add record*

| Type | Naam | Inhoud | Proxy |
|---|---|---|---|
| A | `games` | IP-adres van je VPS | **Proxied** (oranje wolk) |

Zet ook alvast: *SSL/TLS → Overview* op **Full** (in stap 6 gaat hij naar Full (strict)).

## Stap 2 – Node.js-site aanmaken in CloudPanel

**Via de interface:** *Sites → + Add Site → Create a Node.js Site*

| Veld | Waarde |
|---|---|
| Domain Name | `games.kriekies.online` |
| Node.js Version | 22 of nieuwer (LTS) |
| App Port | `3000` (moet uniek zijn op de server als je meer Node-sites hebt) |
| Site User | `tkriek-games` |
| Site User Password | een sterk wachtwoord (bewaar het in je wachtwoordmanager) |

**Of via de terminal** (als root op de server):

```bash
clpctl site:add:nodejs --domainName=games.kriekies.online --nodejsVersion=22 --appPort=3000 \
  --siteUser=tkriek-games --siteUserPassword='KIES-EEN-STERK-WACHTWOORD'
```

CloudPanel maakt de map `/home/tkriek-games/htdocs/games.kriekies.online` en een nginx-vhost
die doorstuurt naar poort 3000. De mapnaam is het domein dat je hier bij *Domain Name* invult:
kies je een ander domein, pas dan ook `REMOTE_DIR` in `deploy/deploy.sh`, `WorkingDirectory` in
`deploy/timons-arcade.service` en het pad in `deploy/logrotate.conf` aan.

## Stap 3 – Inloggen met een SSH-key (aanbevolen)

Inloggen met het site-user-wachtwoord werkt ook, maar een key is veiliger en sneller.
Sla deze stap over als je alleen de webconsole van je provider gebruikt.

Op je eigen computer:

```bash
ssh-keygen -t ed25519 -C "timon@laptop"          # alleen als je nog geen key hebt
ssh-copy-id tkriek-games@<IP-VAN-JE-VPS>          # vraagt één keer het site-user-wachtwoord
ssh tkriek-games@<IP-VAN-JE-VPS>                  # moet nu zonder wachtwoord lukken
```

Geen `ssh-copy-id` (Windows)? Plak de inhoud van `~/.ssh/id_ed25519.pub` in CloudPanel:
*Sites → games.kriekies.online → SSH/FTP → SSH Keys → Add Key*.

> Gebruik het **echte IP-adres** van je VPS. Cloudflare's proxy stuurt alleen websiteverkeer door,
> geen SSH.

## Stap 4 – Het setup-script draaien

Kies één route en blijf daarbij.

### Route A (aanbevolen): git op de server, zonder de repo op je computer

De server haalt de code zelf van GitHub. Je hebt lokaal niets nodig: geen git, geen kopie van de
repo, geen rsync.

**1. Log in op de server als site-user.** Kies wat je hebt:

- **SSH** vanaf Windows (PowerShell), macOS of Linux:
  `ssh tkriek-games@<IP-VAN-JE-VPS>` en typ het site-user-wachtwoord (of gebruik je key uit stap 3).
- **Termius** (of een andere SSH-app) op je telefoon of Chromebook: host = IP, user = `tkriek-games`.
- **Webconsole** van je VPS-provider (bij Hetzner: *Cloud Console → server → >_ Console*).
  Die logt in als `root`. Wissel daarna naar de site-user: `su - tkriek-games`.
  Het script weigert als root te draaien, dus die stap is nodig.

**2. Download het setup-script, lees het en draai het** (pas domein en poort aan):

```bash
curl -fsSLo ~/arcade-setup.sh https://raw.githubusercontent.com/TKriek05/browsergames/HEAD/deploy/cloudpanel-setup.sh
less ~/arcade-setup.sh
bash ~/arcade-setup.sh --domain games.kriekies.online --port 3000
```

Het script haalt daarna de rest van de code op met git. Dit is alleen voor de eerste keer: updaten doe je met
het script dat dan al op de server staat (zie *Dagelijks gebruik*).

- **Branch:** laat `--branch` weg. Het script pakt dan de *default branch* van de repo (zie
  *Settings → General* op GitHub). Zet je later `main` als default, dan volgt de server vanzelf bij
  de volgende update. Een andere branch testen kan met `--branch naam-van-branch`.
- **Publieke repo:** dit werkt meteen.
- **Privé-repo:** dan kan `raw.githubusercontent.com` het script niet leveren. Maak de repo tijdelijk
  publiek, of kopieer de inhoud van `deploy/cloudpanel-setup.sh` via GitHub naar
  `~/setup.sh` op de server (`nano ~/setup.sh`, plakken, opslaan) en draai
  `bash ~/setup.sh --domain games.kriekies.online --repo git@github.com:TKriek05/browsergames.git`.
  De eerste keer maakt het script een sleutel aan en toont hem. Zet die op GitHub (*repo →
  Settings → Deploy keys → Add deploy key*, alleen lezen) en draai het commando opnieuw.

**Heb je de repo wél lokaal?** Dan kan het ook in één keer vanaf je eigen computer:

```bash
ssh tkriek-games@<IP> 'bash -s -- --domain games.kriekies.online --port 3000' < deploy/cloudpanel-setup.sh
```

### Route B: code uploaden met rsync vanaf je computer

Handig als je vanaf je eigen computer wilt deployen zonder eerst te pushen. Je hebt rsync nodig
(Linux, macOS of WSL).

1. Zet bovenin [`deploy/deploy.sh`](../deploy/deploy.sh) je IP, site-user, pad en URL.
2. Code uploaden en daarna het setup-script zonder git:

```bash
./deploy/deploy.sh --no-tests
ssh tkriek-games@<IP> 'bash -s -- --domain games.kriekies.online --port 3000 --no-git' < deploy/cloudpanel-setup.sh
```

### Wat het script doet

1. Controleert Node.js (≥ 22). Installeert zo nodig nvm + Node voor de site-user.
2. Haalt de code op (route A) of controleert of hij er staat (route B).
3. Schrijft **`.env`** met je instellingen, alleen de eerste keer. Een update overschrijft hem nooit.
4. `npm ci --omit=dev` (alleen de dependency `ws`).
5. Start de app met **pm2** (`pm2 startOrReload`) en slaat de proceslijst op.
6. Zet een **`@reboot`-regel in de crontab** van de site-user. Dan start pm2 weer na een reboot,
   zonder root. De cron-interface van CloudPanel kan geen `@reboot`, dus het script doet dit via `crontab`.
7. Test `http://127.0.0.1:3000/healthz`.
8. Zet de nginx-regels met jouw domein klaar in `~/arcade-vhost-snippet.conf`.

Het script mag je altijd opnieuw draaien. De kopie in de site-map is meteen je update-commando.

## Stap 5 – De Vhost aanpassen (WebSockets)

*Sites → games.kriekies.online → Vhost*

1. Toon de klaargezette regels op de server: `cat ~/arcade-vhost-snippet.conf`.
2. Vervang in de Vhost-editor het bestaande blok `location / { … }` door die inhoud.
3. Staat er een blok voor statische bestanden, zoiets als
   `location ~* ^.+\.(css|js|jpg|…)$ { … expires max; … }`? **Verwijder dat.**
   Onze bestanden staan in `public/`, niet in de site-root, en `expires max` zou nieuwe versies
   blokkeren.
4. *Save*. CloudPanel controleert de nginx-syntax en zet de oude versie terug als er iets mis is.
   Geeft hij een fout over `gzip`? Dan staat gzip al in de globale instellingen: haal de
   `gzip…`-regels uit de snippet.

5. **Controleer meteen of de site nog opent**, ook op je telefoon via 4G. De snippet laat nginx het
   echte bezoekersadres gebruiken (`set_real_ip_from` + `real_ip_header`). Twee dingen kunnen dan botsen:
   - *`"real_ip_header" directive is duplicate`*: er staat al zo'n regel in de Vhost. Houd één
     `real_ip_header CF-Connecting-IP;` over.
   - *Overal 403*: "Allow traffic from Cloudflare only" (stap 7) kijkt dan mogelijk naar het
     bezoekersadres in plaats van naar Cloudflare. Haal de regels `set_real_ip_from` en `real_ip_header`
     weg en vervang in beide `location`-blokken `CF-Connecting-IP $remote_addr` door
     `CF-Connecting-IP $http_cf_connecting_ip`. De bescherming zit dan alleen in stap 7: laat die aan staan.

De snippet regelt: `/ws` met `Upgrade`/`Connection`-headers en lange timeouts, gzip,
security headers + CSP (zonder dubbele headers van Node), `X-Robots-Tag: noindex` en geen extra
caching.

## Stap 6 – SSL

1. CloudPanel: *Sites → games.kriekies.online → SSL/TLS → Actions → New Let's Encrypt Certificate*.
   Dit lukt terwijl Cloudflare op **Full** staat (stap 1).
2. Daarna Cloudflare *SSL/TLS → Overview* op **Full (strict)**.
3. Cloudflare *SSL/TLS → Edge Certificates*: **Always Use HTTPS** aan.

Alternatief voor stap 1: een *Cloudflare Origin Certificate* (15 jaar geldig) maken en in CloudPanel
importeren via *Import Certificate*.

## Stap 7 – Beveiliging en Cloudflare-instellingen

In **CloudPanel**:

- *Sites → games.kriekies.online → Security* → **Allow traffic from Cloudflare only** aan. Dan kan niemand
  Cloudflare omzeilen door je server-IP direct aan te spreken. Let op: bij sommige CloudPanel-versies
  geldt dit alleen voor poort 443, niet voor 80 ([issue #671](https://github.com/cloudpanel-io/cloudpanel-ce/issues/671)).
  Omdat http toch naar https doorverwijst is dat geen groot risico, maar goed om te weten.
- *Admin → Security*: zet het CloudPanel-beheer (poort 8443) open voor alleen je eigen IP,
  of gebruik Basic Auth.

In **Cloudflare**:

| Waar | Instelling | Waarom |
|---|---|---|
| Network | **WebSockets aan** | Staat standaard aan; zonder werkt multiplayer niet |
| Speed → Optimization | **Rocket Loader uit** | Breekt ES modules |
| Scrape Shield | **Email Address Obfuscation uit** | Voegt een script toe dat de CSP blokkeert |
| Analytics → Web Analytics | automatisch injecteren **uit** | Zelfde reden; statistieken komen alleen van de eigen Umami |
| Caching → Configuration | Browser Cache TTL: **Respect Existing Headers** | De app bepaalt zelf wat gecachet wordt |

## Stap 8 – Testen

```bash
curl -s https://games.kriekies.online/healthz        # {"status":"ok",…}
curl -sI https://games.kriekies.online | grep -i robots   # x-robots-tag: noindex, nofollow, noarchive
```

1. Open `https://games.kriekies.online`, kies een bijnaam en klik **Maak kamer**.
2. Open de link op je telefoon (4G, niet je wifi) en doe mee.
3. Start een potje en ververs één keer de pagina: je moet terugkomen op je plek.
4. Open de browserconsole (F12): geen rode fouten.

---

## Dagelijks gebruik

| Wat | Commando (als site-user op de server, tenzij anders vermeld) |
|---|---|
| Updaten, route A | `bash ~/htdocs/games.kriekies.online/deploy/cloudpanel-setup.sh --domain games.kriekies.online` |
| Updaten, route B | `./deploy/deploy.sh` (op je eigen computer) |
| Status | `pm2 status` |
| Live logs | `pm2 logs timons-arcade` |
| Laatste fouten | `tail -n 100 ~/htdocs/games.kriekies.online/logs/error.log` |
| Herstarten | `pm2 reload timons-arcade` |
| Instellingen wijzigen | `nano ~/htdocs/games.kriekies.online/.env`, daarna `pm2 reload timons-arcade` |
| CPU/geheugen live | `pm2 monit` |

Een update of herstart beëindigt lopende potjes, want kamers staan in het geheugen. Spelers zien
"De server wordt herstart" en daarna "Kamer niet gevonden". Deploy dus als er niet gespeeld wordt:
met `HEALTH_TOKEN` in `.env` laat dit (op de server) het aantal kamers en spelers zien:

```bash
cd ~/htdocs/games.kriekies.online
sed -n 's/^HEALTH_TOKEN=/Authorization: Bearer /p' .env | curl -s -H @- http://127.0.0.1:3000/healthz
```

Zonder token toont `/healthz` alleen `status` en `build`. Dat is genoeg voor `deploy.sh` en voor een
statuspagina die op `"status":"ok"` controleert. Een token maak je met `openssl rand -hex 24`.

## pm2 bijwerken

pm2 staat vast op één versie (`PM2_VERSION` in `deploy/cloudpanel-setup.sh` en `deploy/deploy.sh`), zodat een
nieuwe installatie nooit zomaar een andere versie krijgt. Het setup-script waarschuwt als de server een andere
versie heeft, maar verandert die niet zelf. Bijwerken doe je bewust:

1. Kijk welke versies er zijn (`npm view pm2 version`) en lees de release notes.
2. Zet de nieuwe versie in beide scripts en commit dat.
3. Op de server, als er niet gespeeld wordt: `npm install -g pm2@<versie> && pm2 update && pm2 save`.

## Logs en bewaartermijn

- De app schrijft **geen IP-adressen** in zijn logs, alleen een korte code per adres. De sleutel daarvan staat
  alleen in het geheugen en wisselt elke dag (en bij elke herstart), dus een code is niet terug te rekenen.
- Geweigerde verbindingen (verkeerde herkomst, te veel per adres) staan samen in hooguit één regel per minuut: `refused`.
- Bewaar logs maximaal **14 dagen**. pm2 ruimt zelf niets op; installeer daarvoor één keer (als root)
  [`deploy/logrotate.conf`](../deploy/logrotate.conf), met je eigen site-user en domein erin:

  ```bash
  cp /home/tkriek-games/htdocs/games.kriekies.online/deploy/logrotate.conf /etc/logrotate.d/timons-arcade
  nano /etc/logrotate.d/timons-arcade                 # pad en gebruiker controleren
  logrotate --debug /etc/logrotate.d/timons-arcade    # laat zien wat hij zou doen
  ```

  `maxsize 50M` telt op het moment dat logrotate draait, normaal één keer per dag.
- nginx houdt een eigen access-log bij, mét IP-adressen. Kijk in CloudPanel (*Sites → Logs*) en in
  `/etc/logrotate.d/` hoe lang die blijft staan.

**Backups:** de app heeft geen database. Het enige dat alleen op de server staat is `.env`.
Bewaar die waarden in je wachtwoordmanager.

## Instellingen (`.env`)

Het script maakt dit bestand. Alle opties staan in [`.env.example`](../.env.example).

```ini
PORT=3000                                  # = App Port in CloudPanel
HOST=127.0.0.1                             # alleen bereikbaar via nginx
ALLOWED_ORIGINS=https://games.kriekies.online   # exact, zonder / aan het eind
MAX_ROOMS=500
LOG_LEVEL=info
TRUST_PROXY=loopback                       # CF-Connecting-IP alleen via nginx vertrouwen
MAX_CONN_PER_IP=24                         # verhogen voor een klas achter één IP
MAX_ROOMS_PER_IP=8
# HEALTH_TOKEN=…                          # optioneel: cijfers in /healthz
# UMAMI_URL=https://stats.kriekies.online  # optioneel: statistieken, samen met:
# UMAMI_WEBSITE_ID=…                       # website-id (UUID) uit Umami
```

Poort wijzigen? Pas zowel `PORT` in `.env` aan als de **App Port** in CloudPanel
(*Sites → games.kriekies.online → Settings*), en reload.

## Statistieken (Umami, optioneel)

De app kan cookieloze statistieken naar de eigen Umami sturen. Standaard staat dat uit.

1. Maak in Umami (*Settings → Websites → Add website*) een site aan, domein `games.kriekies.online`.
2. Kopieer de **Website ID** (een UUID) en zet in `.env`:
   ```ini
   UMAMI_URL=https://stats.kriekies.online
   UMAMI_WEBSITE_ID=<website-id>
   ```
3. `pm2 reload timons-arcade`: de app leest `.env` zelf in bij het starten, dus dit is genoeg. Draai je hem met het
   systemd-voorbeeld in plaats van pm2, dan `systemctl restart timons-arcade` (als root).
4. Controleer: `curl -sI https://games.kriekies.online | grep -i content-security` toont de Umami-host in `script-src`
   en `connect-src`, en de pagina bevat `<script defer src="https://stats.kriekies.online/script.js" …>`.

Wat er gaat: paginaweergaven zonder `?room=` en `#`, en de events `game_start`, `game_end` en `party_mode` (alleen
game-id, aantallen, duur, ja/nee). Browsers met Do Not Track sturen niets. Umami zelf moet CORS toestaan voor
`/api/send` (standaard: `Access-Control-Allow-Origin: *`). Ontbreekt één van de twee variabelen of is een waarde
ongeldig, dan staat het hele script uit en zet de app bij het starten één regel `Statistieken uit: …` in
`logs/error.log` (zonder de waarde).

Blokkeert een adblocker het script, dan werkt de site gewoon door. De browser zet dan wel zelf een melding in de
console (`net::ERR_BLOCKED_BY_CLIENT`); dat is niet te voorkomen en geen fout van de app.

## Niet in zoekmachines (noindex)

De site staat standaard **niet** in Google en andere zoekmachines:

- Elke response van de app (pagina's, bestanden, fouten, `/healthz`) heeft de header
  `X-Robots-Tag: noindex, nofollow, noarchive`. De nginx-snippet zet dezelfde header, zodat ook
  nginx' eigen foutpagina's (502) hem hebben.
- `index.html` heeft ook `<meta name="robots" content="noindex, nofollow, noarchive">`.

Er is bewust **geen** `robots.txt` met `Disallow: /`. Een zoekmachine die een pagina niet mag
ophalen, ziet de noindex ook niet, en kan de URL dan toch tonen (zonder beschrijving). Staat de site
al in Google? Dan verdwijnt hij na de volgende crawl. Sneller: *Google Search Console → Verwijderingen*.

Wil je later wél gevonden worden? Haal de header weg in `server/http.js` (`ROBOTS_TAG`), in de
Vhost (`X-Robots-Tag`) en de meta-tag in `public/index.html`.

## Als het niet werkt

| Symptoom | Oorzaak en oplossing |
|---|---|
| **502 Bad Gateway** | App draait niet of op een andere poort: `pm2 status`, `pm2 logs timons-arcade`, vergelijk `PORT` in `.env` met de App Port |
| Blijft hangen op "Opnieuw verbinden…" | `/ws`-blok ontbreekt in de Vhost (stap 5) of WebSockets staan uit in Cloudflare |
| WebSocket geeft **403** | `ALLOWED_ORIGINS` klopt niet: exact `https://games.kriekies.online` |
| WebSocket geeft **429** | Te veel verbindingen vanaf één IP: verhoog `MAX_CONN_PER_IP` |
| Na een reboot is de site weg | `crontab -l` moet de `@reboot`-regel tonen; kijk in `~/.arcade-boot.log`. Handmatig: `pm2 resurrect` |
| `npm: command not found` via SSH | nvm wordt niet geladen: draai het setup-script opnieuw; dat laadt nvm zelf |
| Oude versie blijft zichtbaar | `expires max`-blok in de Vhost verwijderen, in Cloudflare *Purge Everything* |
| Rode CSP-fouten in de console | Rocket Loader / Email Obfuscation / Web Analytics uitzetten (stap 7) |

Meer oplossingen: [README → Troubleshooting](../README.md#troubleshooting).

## Checklist

- [ ] DNS-record `games` → VPS-IP, oranje wolk
- [ ] Node.js-site in CloudPanel, App Port 3000
- [ ] Inloggen als site-user werkt (SSH, Termius of webconsole + `su - tkriek-games`)
- [ ] Setup-script gedraaid (stap 4): health check groen
- [ ] Vhost: `location /` vervangen, `/ws` erin, statische-bestanden-blok weg
- [ ] Let's Encrypt-certificaat, Cloudflare op Full (strict), Always Use HTTPS
- [ ] Allow traffic from Cloudflare only aan; CloudPanel-beheer afgeschermd
- [ ] Rocket Loader, Email Obfuscation en Web Analytics-injectie uit
- [ ] Getest met twee apparaten, pagina verversen tijdens een potje werkt
