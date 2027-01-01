// How each client plays: small steps with real touches, repeated until the
// round is over. One Driver per client; pause() lifts every finger, so the
// harness can rotate the phone or look around in between.
import { Touch } from './touch.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

const STICK_PX = 50; // the arcade's joystick is at its limit at 52 px
const TAP_GAP_MS = 400; // longer than the double tap window of Chrome
const MOVE_WAIT_MS = 1500; // a tap on the board should lead to a move within this time

// Positions of everything a finger can use, measured in the page.
function measure() {
  const rect = (el) => {
    const r = el?.getBoundingClientRect();
    return r && r.width ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
  };
  return {
    canvas: rect(document.querySelector('.game-canvas:not(.game-canvas--gl)')),
    zone: rect(document.querySelector('.touch__zone')),
    buttons: [...document.querySelectorAll('.touch__btn')].map((el) => ({ label: el.textContent, ...rect(el) })),
    w: window.innerWidth,
    h: window.innerHeight,
  };
}

export class Driver {
  constructor(client, cfg) {
    this.client = client;
    this.page = client.page;
    this.cfg = cfg;
    this.touch = new Touch(client.cdp);
    this.stopped = false;
    this.paused = false;
    this.idle = Promise.resolve();
    this.ui = null;
    this.stats = { stappen: 0, zetten: 0, tikkenZonderZet: 0, bedekt: [], fouten: [] };
  }

  start() {
    this.idle = this._loop();
  }

  async _loop() {
    const step = this[`_${this.cfg.play ?? (this.cfg.board ? 'board' : 'stick')}`];
    while (!this.stopped && !this.paused) {
      try {
        this.ui = this.ui ?? await this.page.evaluate(measure);
        await step.call(this);
        this.stats.stappen++;
      } catch (err) {
        if (this.stopped) break;
        this.ui = null; // the page changed under our fingers: measure again
        const text = String(err.message).split('\n')[0];
        if (this.stats.fouten.length < 5 && !this.stats.fouten.includes(text)) this.stats.fouten.push(text);
        await sleep(300);
      }
    }
    await this.touch.release();
  }

  async pause() {
    this.paused = true;
    await this.idle;
    this.ui = null;
  }

  resume() {
    if (this.stopped) return;
    this.paused = false;
    this.start();
  }

  async stop() {
    this.stopped = true;
    await Promise.race([this.idle, sleep(4000)]);
  }

  // --- Joystick + touch buttons ---------------------------------------------------
  async _steer(dx, dy) {
    const { zone } = this.ui;
    if (!zone) return;
    const x = zone.x + zone.w * 0.4;
    const y = zone.y + zone.h * 0.7;
    if (!this.touch.has('stick')) await this.touch.down('stick', x, y);
    await this.touch.move('stick', x + dx * STICK_PX, y + dy * STICK_PX);
  }

  async _press(button, ms) {
    await this.touch.down('knop', button.x + button.w / 2, button.y + button.h / 2);
    await sleep(ms);
    await this.touch.up('knop');
  }

  async _hold() {
    for (const label of this.cfg.hold ?? []) {
      const b = this.ui.buttons.find((q) => q.label === label);
      if (b && !this.touch.has(label)) await this.touch.down(label, b.x + b.w / 2, b.y + b.h / 2);
    }
  }

  async _stick() {
    if (!this.ui.zone && !this.ui.canvas) return sleep(200);
    // Races: up the screen with a small error, otherwise nobody ever finishes.
    const a = this.cfg.forward ? -Math.PI / 2 + rnd(-0.5, 0.5) : rnd(0, Math.PI * 2);
    await this._steer(Math.cos(a), Math.sin(a));
    await this._hold();
    await sleep(rnd(150, 500));
    const free = this.ui.buttons.filter((b) => !this.cfg.hold?.includes(b.label));
    if (free.length) await this._press(pick(free), rnd(60, 250));
    if (this.cfg.look && Math.random() < 0.5) await this._look();
  }

  // First person: drag on the right half of the field to look around.
  async _look() {
    const { canvas: c, zone } = this.ui;
    const x = Math.max(c.x + c.w * 0.65, zone ? zone.x + zone.w + 20 : 0);
    const y = c.y + c.h * 0.35;
    const dx = rnd(-70, 70);
    await this.touch.down('kijk', x, y);
    for (let i = 1; i <= 4; i++) await this.touch.move('kijk', x + (dx * i) / 4, y);
    await this.touch.up('kijk');
  }

  async _kart() {
    await this._hold();
    const side = await this.page.evaluate(() => window.__sa.kart());
    await this._steer(side ?? 0, 0);
    const item = this.ui.buttons.find((b) => b.label === 'ITEM');
    if (item && Math.random() < 0.04) await this._press(item, 80);
    await sleep(60);
  }

  // --- Directly on the field --------------------------------------------------------
  async _tap() {
    const c = this.ui.canvas;
    await this.touch.tap(c.x + c.w * rnd(0.05, 0.95), c.y + c.h * rnd(0.05, 0.75));
    await sleep(rnd(250, 600));
  }

  // Minigolf: a slingshot in a random direction.
  async _drag() {
    const c = this.ui.canvas;
    const x = c.x + c.w / 2;
    const y = c.y + c.h / 2;
    const a = rnd(0, Math.PI * 2);
    const r = Math.min(c.w, c.h) * rnd(0.12, 0.42);
    await this.touch.down('sleep', x, y);
    for (let i = 1; i <= 4; i++) {
      await this.touch.move('sleep', x + (Math.cos(a) * r * i) / 4, y + (Math.sin(a) * r * i) / 4);
      await sleep(30);
    }
    await this.touch.up('sleep');
    await sleep(rnd(500, 900));
  }

  // Raak de Roos: press to draw the bow, aim, let go.
  async _bow() {
    const c = this.ui.canvas;
    const x = c.x + c.w / 2;
    const y = Math.min(this.ui.h - 4, c.y + c.h * 0.7);
    await this.touch.down('boog', x, y);
    for (let i = 0; i < 5; i++) {
      await sleep(190);
      await this.touch.move('boog', x + rnd(-6, 6), y + rnd(-6, 6));
    }
    await this.touch.up('boog');
    await sleep(rnd(500, 900));
  }

  async _quiz() {
    const asking = await this.page.evaluate(() => window.__sa.snap?.phase === 'ask' && window.__sa.snap.mine < 0);
    if (asking) {
      const c = this.ui.canvas;
      // The four tiles, as fractions of the field: 960 × 540, or 540 × 960 upright.
      if (c.h > c.w) await this.touch.tap(c.x + c.w * 0.5, c.y + c.h * pick([0.392, 0.5, 0.608, 0.717]));
      else await this.touch.tap(c.x + c.w * pick([0.29, 0.71]), c.y + c.h * pick([0.535, 0.698]));
      this.stats.zetten++;
    }
    await sleep(rnd(300, 900));
  }

  async _artillery() {
    const aim = await this.page.evaluate(() => window.__sa.artillery());
    if (!aim) return sleep(400);
    await this.touch.down('richt', aim.from.x, aim.from.y);
    await this.touch.move('richt', (aim.from.x + aim.to.x) / 2, (aim.from.y + aim.to.y) / 2);
    await this.touch.move('richt', aim.to.x, aim.to.y);
    await this.touch.up('richt');
    await this.page.locator('[data-key="fire"]').tap({ timeout: 3000 });
    this.stats.zetten++;
    await sleep(500);
  }

  // --- Board games ------------------------------------------------------------------
  async _board() {
    const plan = await this.page.evaluate(() => window.__sa.plan());
    if (!plan || plan.done) return sleep(120);
    const before = await this.page.evaluate(() => window.__sa.snaps);
    if (plan.button) {
      await this.page.locator(`.bp__extra [data-key="${plan.button}"]`).tap({ timeout: 3000 });
      if (plan.button === 'shuffle') return undefined; // local only: no move yet
    } else {
      for (const [i, t] of plan.taps.entries()) {
        if (t.covered && this.stats.bedekt.length < 5) this.stats.bedekt.push(`${Math.round(t.x)},${Math.round(t.y)} onder ${t.covered}`);
        // A person needs a moment between piece and square. Quicker taps also
        // turn into a double tap (zoom) on a canvas without touch-action.
        if (i > 0) await sleep(TAP_GAP_MS);
        await this.touch.tap(t.x, t.y);
      }
    }
    const moved = await this.page.waitForFunction((n) => window.__sa.snaps > n, before, { timeout: MOVE_WAIT_MS, polling: 50 })
      .then(() => true, () => false);
    if (moved) this.stats.zetten++;
    else this.stats.tikkenZonderZet++;
    // Everybody at once (Mijnenveger): leave the others some room.
    return this.cfg.board === 'samen' ? sleep(rnd(400, 900)) : undefined;
  }
}
