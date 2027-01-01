// Plays one game from an empty party lobby to the results and into a second
// round, and writes down everything that goes wrong on the way.
import { mkdirSync, rmSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getGame } from '../../shared/catalog.js';
import { gameConfig, STALL_MS } from './config.js';
import { Client, cleanError } from './client.js';
import { Driver } from './drivers.js';
import { CONTROL_KINDS } from './audit.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const GO_MS = 12_000; // not every game sends 'go': then the countdown is over by now
const AFTER_MS = 45_000; // results and second round get at least this, however long the game took
const TURN_MS = 10_000; // somebody gets a turn within this time
const SETTLE_MS = 3_000; // play this long before looking around
const MESSAGE_KIND = { 'console-warning': 'waarschuwing' }; // the rest of the messages is 'fout'

class GameRun {
  constructor({ id, browsers, server, url, outDir, opts }) {
    this.id = id;
    this.game = getGame(id);
    this.cfg = { ...gameConfig(id) };
    if (this.game.kind === 'board' && !this.cfg.play) this.cfg.board = id === 'mines' ? 'samen' : 'beurt';
    this.browsers = browsers; // [phones that draw 3D, the others]
    this.server = server;
    this.url = url;
    this.opts = opts;
    this.dir = join(outDir, id);
    this.clients = [];
    this.drivers = [];
    this.phase = 'laden';
    this.t0 = Date.now();
    this.limitMs = (opts.timeout ?? this.cfg.timeout) * 1000;
    this.cancelled = false;
    this.report = {
      game: id, titel: this.game.title, datum: new Date().toISOString(), status: 'ok', blocker: null,
      spelers: { echt: 0, bots: 0 }, instellingen: {}, fasen: {}, metingen: {}, bevindingen: [], schermafbeeldingen: [],
    };
  }

  get host() {
    return this.clients[0];
  }

  left() {
    return this.limitMs - (Date.now() - this.t0);
  }

  // Time (s) from the start of this game until a phase was reached.
  reached(name) {
    this.report.fasen[name] = +((Date.now() - this.t0) / 1000).toFixed(1);
  }

  find(ernst, soort, wat, detail = '', extra = {}) {
    const old = this.report.bevindingen.find((b) => b.soort === soort && b.wat === wat && b.orientatie === extra.orientatie && b.fase === (extra.fase ?? this.phase));
    if (old) {
      old.aantal++;
      if (extra.fase && detail && !old.detail.split(', ').includes(detail)) old.detail += `, ${detail}`; // which phones
      return;
    }
    this.report.bevindingen.push({ ernst, soort, wat, detail, fase: this.phase, ...extra, aantal: 1 });
  }

  blocker(text) {
    this.report.status = 'blocker';
    this.report.blocker = this.report.blocker ?? text;
  }

  // Layout check + screenshot in both orientations; leaves the phone as it was.
  async look(client, name, prepare = null) {
    const before = client.landscape;
    const seen = {};
    for (const landscape of [false, true]) {
      const orientatie = landscape ? 'liggend' : 'staand';
      await client.rotate(landscape);
      await prepare?.(client);
      this.report.schermafbeeldingen.push(await client.shot(this.dir, `${name}-${orientatie}`));
      const { metingen, bevindingen } = await client.audit();
      this.report.metingen[`${name}-${orientatie}`] = metingen;
      for (const b of bevindingen) this.find(b.ernst, b.soort, b.wat, b.detail, { orientatie });
      seen[orientatie] = { hint: metingen.draaiHint, controls: bevindingen.filter((b) => b.ernst !== 'info' && CONTROL_KINDS.has(b.soort)).length };
    }
    await client.rotate(before);
    return seen;
  }

  // --- Phases ------------------------------------------------------------------
  async load() {
    const n = Math.min(this.game.max, this.opts.clients ?? this.game.max);
    const { scale, render } = this.opts;
    this.report.spelers.echt = n;
    this.report.spelers.bots = Math.max(0, this.game.min - n);
    this.clients = await Promise.all(Array.from({ length: n }, (_, i) => Client.open(this.browsers[i < render ? 0 : 1], this.url, i, { scale, draw: i < render })));
    for (const c of this.clients) {
      await c.page.locator('#nickname').fill(c.name);
      await c.page.locator('#nickname').blur();
    }
  }

  async makeRoom() {
    await this.host.tap(this.host.page.locator('#party-create'), 'Maak een kamer');
    await this.host.until((s) => s.state === 'lobby', 10_000, 'kamer maken');
    this.code = await this.host.page.evaluate(() => window.__sa.code);
    this.report.kamercode = this.code;
  }

  async join() {
    await Promise.all(this.clients.slice(1).map(async (c) => {
      await c.page.locator('#join-code').fill(this.code);
      await c.tap(c.page.locator('#join-form button[type="submit"]'), 'Doe mee');
      await c.until((s) => s.state === 'lobby', 10_000, 'joinen met de code');
    }));
    await this.host.until((s) => s.players === this.clients.length, 10_000, 'iedereen in de lobby');
  }

  async lobby() {
    const { page } = this.host;
    const tile = page.locator(`[data-key="pick-${this.id}"]`);
    if (!(await tile.count())) await this.host.tap(page.locator('[data-key="panel-pick"]'), 'Kies een game');
    await this.host.tap(tile, 'game kiezen');
    for (const c of this.clients) await c.until((s) => s.game === this.id, 10_000, 'gekozen game zien');
    for (const [key, value] of Object.entries(this.cfg.settings)) {
      await page.locator(`#setting-${key}`).selectOption(String(value));
      await page.waitForFunction(([k, v]) => String(window.__sa.room.settings[k]) === v, [key, String(value)]);
    }
    this.report.instellingen = await page.evaluate(() => window.__sa.room.settings);
    for (let i = 0; i < this.report.spelers.bots; i++) {
      await this.host.tap(page.locator('[data-key^="addbot-"]').first(), '+ Bot');
      await this.host.until((s) => s.players === this.clients.length + i + 1, 5_000, 'bot toevoegen');
    }
    if (this.cfg.board) for (const c of this.clients) await c.page.evaluate((id) => window.__sa.prepareBoard(id), this.id);
    await this.look(this.host, 'lobby', (c) => c.page.evaluate(() => window.scrollTo(0, 0)));
  }

  async start(round) {
    await Promise.all(this.clients.slice(1).map((c) => c.tap(c.page.locator('[data-key="ready"]'), 'Ik ben klaar')));
    await this.host.page.waitForFunction(() => document.querySelector('[data-key="start"]')?.disabled === false);
    const at = Date.now();
    await this.host.tap(this.host.page.locator('[data-key="start"]'), 'Start spel');
    await Promise.all(this.clients.map((c) => c.until((s) => s.starts === round && s.canvas && s.snaps > 0, 30_000, 'spel laden')));
    this.report.fasen[`laadtijd ronde ${round}`] = +((Date.now() - at) / 1000).toFixed(1);
  }

  async play() {
    // Countdown: only the games that announce it.
    if (this.game.kind === 'realtime') await this.host.until((s) => s.go || s.ended, GO_MS, 'aftellen').catch(() => {});
    this.reached('aan het spelen');
    this.drivers = this.clients.map((c) => new Driver(c, this.cfg));
    for (const c of this.clients) await c.page.evaluate(() => window.__sa.fps()); // reset the counters
    for (const d of this.drivers) d.start();
    // Quick board games are over in seconds: look around right away there.
    if (this.game.kind === 'realtime') await sleep(SETTLE_MS);
    // A quiz starts with a title screen: look at a question.
    if (this.cfg.play === 'quiz') await this.host.page.waitForFunction(() => window.__sa.snap?.phase === 'ask', null, { timeout: GO_MS });
    const driver = this.drivers[0];
    for (const d of this.cfg.board || this.cfg.play === 'artillery' ? this.drivers : [driver]) await d.pause();
    // Knalkanon only shows its controls on the phone whose turn it is: look at that one.
    const watched = this.cfg.play === 'artillery' ? await this.whoseTurn('[data-key="fire"]') : this.host;
    if (!(await this.host.status()).ended) {
      const seen = await this.look(watched, 'spel');
      // Landscape when the game asks for it, or when it is the better way to hold the phone.
      const turn = seen.staand.hint || seen.staand.controls > seen.liggend.controls;
      this.report.orientatie = turn
        ? `liggend (oneven spelers), staand (even spelers): ${seen.staand.hint ? 'de client vraagt om te draaien' : 'minder overlap liggend'}`
        : 'staand';
      if (turn) for (const [i, c] of this.clients.entries()) if (i % 2 === 0) await this.turnPhone(i, c);
    }
    for (const d of this.drivers) if (d.paused) d.resume();
    await this.untilOver();
    await this.stopDrivers();
  }

  // The phone that shows `selector` first; the host when nobody does.
  async whoseTurn(selector) {
    for (const end = Date.now() + TURN_MS; Date.now() < end; await sleep(200)) {
      for (const c of this.clients) if (await c.page.locator(selector).count()) return c;
    }
    return this.host;
  }

  async turnPhone(i, client) {
    const d = this.drivers[i];
    const playing = !d.paused;
    if (playing) await d.pause();
    await client.rotate(true);
    if (playing) d.resume();
  }

  async untilOver() {
    let quietSince = Date.now();
    let lastSnaps = -1;
    for (;;) {
      const s = await this.host.status();
      if (s.ended || s.result) {
        if (s.reason && s.reason !== 'finished') this.find('fout', 'afgebroken', `het spel eindigde met '${s.reason}'`);
        return;
      }
      if (s.snaps !== lastSnaps) {
        lastSnaps = s.snaps;
        quietSince = Date.now();
      }
      if (Date.now() - quietSince > STALL_MS) throw new Error(`geen enkele update van de server in ${STALL_MS / 1000} s`);
      if (this.server && !this.server.alive()) throw new Error('de server is gestopt');
      await sleep(400);
    }
  }

  async stopDrivers() {
    await Promise.all(this.drivers.map((d) => d.stop()));
  }

  async results() {
    if (this.cfg.board) {
      await this.look(this.host, 'uitslag');
      return;
    }
    for (const c of this.clients) await c.until((s) => s.ended && s.state === 'lobby', 10_000, 'terug in de lobby');
    this.report.uitslag = await this.host.page.evaluate(() => (window.__sa.end.results?.rows ?? []).map((r) => [r.rank, r.name, ...r.values].join(' · ')));
    const table = this.host.page.locator('.lobby__uitslag');
    if (!(await table.count())) this.find('fout', 'geen-uitslag', 'geen uitslag in de lobby na het spel');
    await this.look(this.host, 'uitslag', () => table.scrollIntoViewIfNeeded().catch(() => {}));
  }

  async again() {
    if (this.cfg.board) {
      const { round } = await this.host.status();
      await Promise.all(this.clients.map((c) => c.tap(c.page.locator('[data-key="rematch"]'), 'Nog een potje')));
      await Promise.all(this.clients.map((c) => c.until((s) => s.round === round + 1 && !s.result, 15_000, 'tweede potje')));
      return;
    }
    await this.start(2);
    // Really running: a game with binary snapshots keeps sending them. (Raak de
    // Roos and Quizkoorts only send one when something changes.)
    for (const c of this.clients) {
      const { snaps, stream } = await c.status();
      if (stream) await c.until((s) => s.snaps > snaps + 5, 10_000, 'tweede ronde loopt');
    }
  }

  // Did not finish in time, but it was still running: stop it like a host
  // would and still check that a second round starts.
  async cutShort() {
    await this.stopDrivers();
    this.phase = 'nog een keer';
    await this.host.rotate(false);
    await this.host.tap(this.host.page.locator('.hud__btn--text', { hasText: 'Stop' }), 'Stop');
    await this.host.tap(this.host.page.locator('dialog button', { hasText: 'Stop spel' }), 'Stop spel');
    await this.host.until((s) => s.state === 'lobby', 10_000, 'spel stoppen');
    await this.start(2);
    this.reached('tweede ronde (na Stop)');
  }

  // --- The whole evening -----------------------------------------------------------
  async step(phase, fn, reachedAs = null) {
    if (this.cancelled) throw new Error('afgebroken');
    this.phase = phase;
    let timer = null;
    const over = phase === 'uitslag' || phase === 'nog een keer';
    const left = Math.max(over ? AFTER_MS : 1, this.left());
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error('de tijd voor dit spel is op'), { late: true })), left);
    });
    const work = fn();
    work.catch(() => {}); // when the time is up its later errors no longer matter
    try {
      await Promise.race([work, late]);
    } finally {
      clearTimeout(timer);
    }
    if (reachedAs) this.reached(reachedAs);
  }

  async run() {
    mkdirSync(this.dir, { recursive: true });
    // Only our own files of the previous run.
    for (const f of readdirSync(this.dir)) if (/^(lobby|spel|uitslag|vast)(-(staand|liggend))?\.jpg$/.test(f)) rmSync(join(this.dir, f));
    await this.server?.take(); // forget what came before this game
    try {
      await this.step('laden', () => this.load(), 'pagina geladen');
      await this.step('kamer maken', () => this.makeRoom(), 'kamer');
      await this.step('joinen', () => this.join(), 'iedereen binnen');
      await this.step('lobby', () => this.lobby(), 'lobby klaar');
      await this.step('starten', () => this.start(1), 'spel geladen');
      await this.step('spelen', () => this.play(), 'spel afgelopen');
      await this.step('uitslag', () => this.results(), 'uitslag bekeken');
      await this.step('nog een keer', () => this.again(), 'tweede ronde');
    } catch (err) {
      await this.failed(err);
    }
    await this.wrapUp();
    return this.report;
  }

  async failed(err) {
    const { phase } = this;
    const why = cleanError(err);
    const guard = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), sleep(ms).then(() => null)]);
    const shot = this.host ? await guard(this.host.shot(this.dir, 'vast'), 8000) : null;
    if (shot) this.report.schermafbeeldingen.push(shot);
    const s = this.host ? await guard(this.host.status(), 3000) : null;
    if (err.late && phase === 'spelen' && s && !s.ended && !s.result && s.quiet < 5000) {
      this.report.status = 'niet-uitgespeeld';
      this.find('waarschuwing', 'niet-uitgespeeld', `na ${this.limitMs / 1000} s liep het spel nog`, 'de server stuurde nog updates; geef meer tijd met --timeout');
      if (!(await guard(this.cutShort().then(() => true), 60_000))) this.blocker(`blocker: vastgelopen bij fase nog een keer (na Stop)`);
      return;
    }
    this.blocker(`blocker: vastgelopen bij fase ${phase}`);
    this.find('blocker', 'vastgelopen', `bij fase ${phase}`, why);
  }

  async wrapUp() {
    this.cancelled = true;
    const guard = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), sleep(ms).then(() => null)]);
    await guard(this.stopDrivers(), 5000);
    this.report.clients = [];
    for (const c of this.clients) {
      const probe = await guard(c.page.evaluate(() => ({ ...window.__sa.fps(), closes: window.__sa.closes, errors: window.__sa.errors })), 3000);
      const d = this.drivers[c.index];
      this.report.clients.push({
        naam: c.name, tekent3D: c.draw, orientatie: c.landscape ? 'liggend' : 'staand', fps: probe?.fps ?? null, langsteFrameMs: probe?.langsteFrameMs ?? null,
        ...(d ? { stappen: d.stats.stappen, zetten: d.stats.zetten, tikkenZonderZet: d.stats.tikkenZonderZet, bedieningsfouten: d.stats.fouten } : {}),
        meldingen: c.messages, genegeerd: c.ignored,
      });
      const who = { fase: 'hele spel' };
      for (const m of c.messages) this.find(MESSAGE_KIND[m.soort] ?? 'fout', m.soort, m.tekst, c.name, who);
      for (const code of probe?.closes ?? []) this.find('fout', 'verbinding-weg', `WebSocket gesloten (${code})`, c.name, who);
      for (const code of probe?.errors ?? []) this.find('waarschuwing', 'servermelding', `server antwoordde met ${code}`, c.name, who);
      for (const b of d?.stats.bedekt ?? []) this.find('fout', 'bord-bedekt', `tik op het bord: ${b}`, c.name, who);
      if (d && d.stats.tikkenZonderZet > Math.max(3, d.stats.zetten * 0.2)) {
        this.find('waarschuwing', 'tikken-zonder-zet', `${c.name}: ${d.stats.tikkenZonderZet} tikken deden niets (${d.stats.zetten} zetten)`, '', who);
      }
    }
    if (this.server) {
      const log = await this.server.take();
      this.report.server = log;
      for (const line of log.stderr) this.find(/ ERROR|exception|rejection/i.test(line) ? 'fout' : 'waarschuwing', 'serverlog', line.replace(/^\S+Z /, ''), '', { fase: 'hele spel' });
      if (log.gestopt !== null) this.blocker('blocker: de server is gestopt');
      if (log.tickMaxMs > 10) this.find('info', 'tickduur', `langste tick ${log.tickMaxMs} ms (gemiddeld ${log.tickGemMs} ms)`, 'gemeten terwijl de browsers op dezelfde machine draaien', { fase: 'hele spel' });
    }
    await guard(Promise.all(this.clients.map((c) => c.close())), 10_000);
    this.report.duurS = +((Date.now() - this.t0) / 1000).toFixed(1);
    const order = { blocker: 0, fout: 1, waarschuwing: 2, info: 3 };
    this.report.bevindingen.sort((a, b) => order[a.ernst] - order[b.ernst]);
    writeFileSync(join(this.dir, 'resultaat.json'), `${JSON.stringify(this.report, null, 2)}\n`);
  }
}

export const playGame = (options) => new GameRun(options).run();
