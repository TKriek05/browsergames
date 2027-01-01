// One phone: a browser context with a page, everything it complains about,
// and small helpers to look at it (screenshot, layout check).
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PORTRAIT, MAX_SHOT_BYTES, NOISE } from './config.js';
import { installProbe } from './page.js';
import { installBoard } from './board-page.js';
import { auditPage } from './audit.js';

const ACTION_MS = 10_000;
const TAP_MS = 5_000;
const LOAD_MS = 30_000;
const SHOT_QUALITY = [70, 50, 35, 20];

// One line from a Playwright error, with the end of its call log.
export function cleanError(err) {
  const lines = String(err?.message ?? err).replace(/\u001b\[\d+m/g, '').split('\n').map((l) => l.trim()).filter((l) => l && l !== 'Call log:');
  return [...new Set(lines.length > 5 ? [lines[0], ...lines.slice(-4)] : lines)].join(' · ').slice(0, 500);
}

export class Client {
  static async open(browser, url, index, { scale = 1, draw = true } = {}) {
    const c = new Client();
    c.index = index;
    c.name = `Speler${index + 1}`;
    c.landscape = false;
    c.draw = draw;
    c.context = await browser.newContext({
      viewport: PORTRAIT, screen: PORTRAIT, hasTouch: true, isMobile: true, deviceScaleFactor: scale, locale: 'nl-NL',
    });
    c.context.setDefaultTimeout(ACTION_MS);
    c.context.setDefaultNavigationTimeout(LOAD_MS); // several software-rendered pages start at once
    c.page = await c.context.newPage();
    c.messages = []; // { soort, tekst }
    c.ignored = 0;
    c._listen();
    await c.page.addInitScript(installProbe, { draw });
    await c.page.addInitScript(installBoard);
    c.cdp = await c.context.newCDPSession(c.page);
    await c.page.goto(url, { waitUntil: 'load' });
    return c;
  }

  _note(soort, tekst) {
    if (NOISE.some((re) => re.test(tekst))) this.ignored++;
    else this.messages.push({ soort, tekst: tekst.slice(0, 500) });
  }

  _listen() {
    const { page } = this;
    page.on('console', (m) => {
      const type = m.type();
      if (type !== 'error' && type !== 'warning' && type !== 'assert') return;
      const at = m.location();
      const where = at?.url ? ` (${at.url.replace(/^.*\/v\/[^/]+\//, '')}:${(at.lineNumber ?? 0) + 1})` : '';
      this._note(type === 'warning' ? 'console-warning' : 'console-error', m.text() + where);
    });
    page.on('pageerror', (err) => this._note('pageerror', String(err.stack ?? err)));
    page.on('crash', () => this._note('pageerror', 'de pagina is gecrasht'));
    page.on('requestfailed', (r) => {
      if (!this.closing) this._note('request-mislukt', `${r.method()} ${r.url()}: ${r.failure()?.errorText ?? '?'}`);
    });
    page.on('response', (r) => { if (r.status() >= 400) this._note('request-mislukt', `HTTP ${r.status()} ${r.url()}`); });
  }

  // Tap a button. When a real tap does not get through, that is a finding, but
  // the evening goes on with a click from code.
  async tap(locator, what) {
    try {
      await locator.tap({ timeout: TAP_MS });
    } catch (err) {
      await locator.evaluate((el) => el.click(), null, { timeout: TAP_MS });
      this.messages.push({ soort: 'tik-mislukt', tekst: `${what}: een tik kwam niet aan (${cleanError(err)})` });
    }
  }

  status() {
    return this.page.evaluate(() => window.__sa.status());
  }

  // Wait until check(status) holds.
  async until(check, ms, what) {
    const end = Date.now() + ms;
    let s = null;
    for (;;) {
      s = await this.status();
      if (check(s)) return s;
      if (Date.now() > end) throw new Error(`${this.name}: ${what} duurt langer dan ${Math.round(ms / 1000)} s`);
      await new Promise((r) => setTimeout(r, 150));
    }
  }

  async rotate(landscape) {
    if (this.landscape === landscape) return;
    this.landscape = landscape;
    await this.page.setViewportSize(landscape ? { width: PORTRAIT.height, height: PORTRAIT.width } : PORTRAIT);
    await new Promise((r) => setTimeout(r, 500)); // canvas and media queries settle
  }

  audit() {
    return this.page.evaluate(auditPage);
  }

  // JPEG in CSS pixels, with the quality lowered until it is small enough.
  async shot(dir, name) {
    let data = null;
    for (const quality of SHOT_QUALITY) {
      data = await this.page.screenshot({ type: 'jpeg', quality, scale: 'css' });
      if (data.length <= MAX_SHOT_BYTES) break;
    }
    const file = `${name}.jpg`;
    writeFileSync(join(dir, file), data);
    return file;
  }

  async close() {
    this.closing = true;
    await this.context.close().catch(() => {});
  }
}
