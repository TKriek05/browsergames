// Layout check of what is on the screen right now: bounding boxes of the
// buttons and texts in the DOM, plus the texts a game draws in its canvas.
// `auditPage` runs INSIDE the page (serialised, so self-contained) and
// returns { metingen, bevindingen: [{ ernst, soort, wat, detail }] }.
export async function auditPage() {
  const EDGE = 1.5; // px outside the screen that still counts as fine
  const SMALL_TARGET = 32; // px
  const SMALL_TEXT = 9; // px on the screen
  const OVERLAP = 0.12; // of the smaller box
  const MAX_PER_KIND = 8;
  // Not innerWidth: a phone zooms out when the page is too wide.
  const W = document.documentElement.clientWidth;
  const H = document.documentElement.clientHeight;
  const inGame = document.body.dataset.view === 'game';
  const all = [];
  const counts = {};
  const add = (ernst, soort, wat, detail) => {
    counts[soort] = (counts[soort] ?? 0) + 1;
    if (counts[soort] <= MAX_PER_KIND) all.push({ ernst, soort, wat, detail });
  };
  const box = (r) => `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)}`;
  const label = (el) => {
    const text = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30);
    const cls = typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/)[0]}` : '';
    return `${el.tagName.toLowerCase()}${cls}${text ? ` "${text}"` : ''}`;
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      && !el.closest('.visually-hidden, .skip-link, .toasts, .reaction-float');
  };
  // The part of an element that its scrolling/clipping parents let through.
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    let [l, t, rr, b] = [r.left, r.top, r.right, r.bottom];
    let scrolls = false;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const q = p.getBoundingClientRect();
      l = Math.max(l, q.left); t = Math.max(t, q.top); rr = Math.min(rr, q.right); b = Math.min(b, q.bottom);
      if (/auto|scroll/.test(s.overflowY + s.overflowX)) scrolls = true;
    }
    return { left: l, top: t, right: rr, bottom: b, width: Math.max(0, rr - l), height: Math.max(0, b - t), scrolls };
  };
  // Inside a sticky or fixed bar (the start bar of the lobby): what lies under
  // it outside a game comes free by scrolling, so that is no finding.
  const pinned = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) if (/sticky|fixed/.test(getComputedStyle(p).position)) return true;
    return false;
  };
  const scrollable = () => document.scrollingElement.scrollHeight > document.scrollingElement.clientHeight + 1;
  const underBar = [];
  const cross = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
    * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

  // --- Page scroll -------------------------------------------------------------
  const doc = document.scrollingElement;
  const sideways = doc.scrollWidth - doc.clientWidth;
  if (sideways > 1) add('fout', 'horizontale-overflow', 'pagina', `${sideways} px breder dan het scherm`);
  if (inGame && window.scrollY > 0) add('fout', 'bodyscroll', 'pagina', `${Math.round(window.scrollY)} px gescrold tijdens het spel`);

  // --- Buttons and texts in the DOM ----------------------------------------------
  const targets = [...document.querySelectorAll('button, a[href], input, select, .touch__btn')].filter(visible);
  const texts = [...document.querySelectorAll('.hud *, .board-layout__side *, .lobby *, .touch__btn')]
    .filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && visible(el));
  const hidden = [];
  const pushed = [];
  const tiny = [];
  for (const el of new Set([...targets, ...texts])) {
    const r = el.getBoundingClientRect();
    const s = shown(el);
    if (s.scrolls && s.height < r.height - EDGE) {
      // Only reachable by scrolling inside a panel: worth knowing during a game.
      if (inGame && targets.includes(el) && !el.matches('.reactions__btn')) {
        if (el.matches('.btn--primary')) add('waarschuwing', 'pas-na-scrollen', label(el), `${Math.round(s.height)} van ${Math.round(r.height)} px zichtbaar`);
        else hidden.push(label(el));
      }
      continue;
    }
    if (r.left < -EDGE || r.right > W + EDGE) {
      // A page that is too wide pushes everything out: one finding, not eighty.
      if (sideways > 1 && !inGame) pushed.push(label(el));
      else add('fout', 'buiten-beeld', label(el), `${box(r)}, scherm ${W}×${H}`);
    }
    if (inGame && r.left >= -EDGE && r.right <= W + EDGE && (r.top < -EDGE || r.bottom > H + EDGE)) add('fout', 'buiten-beeld', label(el), `${box(r)}, scherm ${W}×${H}`);
  }
  for (const el of texts) {
    if (getComputedStyle(el).overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1) {
      add('waarschuwing', 'tekst-afgekapt', label(el), `${el.scrollWidth} px tekst in ${el.clientWidth} px`);
      continue;
    }
    // Text that sticks out of its own button (a flex item that was squeezed).
    const range = document.createRange();
    range.selectNodeContents(el);
    const t = range.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (sideways > 1 && !inGame) continue; // already reported as pushed out
    if (t.right > W + EDGE && shown(el).width > 0) add('fout', 'buiten-beeld', `tekst van ${label(el)}`, `loopt tot ${Math.round(t.right)}, scherm ${W}`);
    else if (targets.includes(el) && (t.left < r.left - EDGE || t.right > r.right + EDGE)) add('waarschuwing', 'tekst-buiten-knop', label(el), `tekst ${box(t)}, knop ${box(r)}`);
  }
  for (const el of targets) {
    const r = shown(el);
    if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > H) continue;
    const full = el.getBoundingClientRect();
    if (Math.min(full.width, full.height) < SMALL_TARGET && el.type !== 'checkbox') tiny.push(`${label(el)} ${Math.round(full.width)}×${Math.round(full.height)}`);
    if (el.disabled) continue;
    // Lets every tap through on purpose (the controls list flashing open).
    if (el.closest('[inert]') || getComputedStyle(el).pointerEvents === 'none') continue;
    // What does a finger in the middle really hit?
    const x = (r.left + r.right) / 2;
    const y = (r.top + r.bottom) / 2;
    if (x < 0 || y < 0 || x > W || y > H) continue;
    const top = document.elementFromPoint(x, y);
    if (top && top !== el && !el.contains(top) && !top.contains(el)) {
      if (!inGame && pinned(top) && !pinned(el) && scrollable()) underBar.push(label(el));
      else add('fout', 'knop-bedekt', label(el), `onder ${label(top)}`);
    }
  }
  for (let i = 0; i < targets.length; i++) {
    for (let j = i + 1; j < targets.length; j++) {
      const [a, b] = [targets[i], targets[j]];
      if (a.contains(b) || b.contains(a)) continue;
      if (!inGame && pinned(a) !== pinned(b) && scrollable()) continue; // see underBar
      const [p, q] = [shown(a), shown(b)];
      const area = Math.min(p.width * p.height, q.width * q.height);
      if (area > 0 && cross(p, q) > area * OVERLAP) add('fout', 'overlap', `${label(a)} × ${label(b)}`, `${box(p)} en ${box(q)}`);
    }
  }

  const list = (names) => `${names.slice(0, 6).join(', ')}${names.length > 6 ? ', …' : ''}`;
  if (pushed.length) add('fout', 'buiten-beeld', `${pushed.length} elementen door de te brede pagina`, list(pushed));
  if (hidden.length) add('info', 'pas-na-scrollen', `${hidden.length} knoppen in het zijpaneel`, list(hidden));
  if (underBar.length) add('info', 'onder-vaste-balk', `${underBar.length} knoppen onder een vaste balk (vrij na scrollen)`, list(underBar));
  if (tiny.length) add('info', 'klein-tikdoel', `${tiny.length} knoppen kleiner dan ${SMALL_TARGET} px`, list(tiny));

  // Board games: whose turn it is (or who won) must be readable without scrolling.
  const status = document.querySelector('.bp__status');
  if (inGame && status) {
    const s = shown(status);
    if (s.height < status.getBoundingClientRect().height - EDGE) add('fout', 'status-buiten-beeld', 'beurt of uitslag', `${Math.round(s.height)} px zichtbaar`);
  }

  // Board games are played with taps: without touch-action two quick taps
  // (piece, square) become a double tap and the second one gets lost.
  const boardCanvas = document.querySelector('.board-layout__canvas .game-canvas');
  if (inGame && boardCanvas && getComputedStyle(boardCanvas).touchAction === 'auto') {
    add('fout', 'dubbeltik', 'bordcanvas', 'touch-action: auto, twee snelle tikken worden een dubbeltik (zoom)');
  }

  // --- The game canvas ---------------------------------------------------------------
  const metingen = { scherm: `${W}×${H}` };
  const canvas = document.querySelector('.game-canvas:not(.game-canvas--gl)');
  if (inGame && canvas) {
    const c = canvas.getBoundingClientRect();
    metingen.canvas = `${Math.round(c.width)}×${Math.round(c.height)}`;
    metingen.canvasDeel = +((c.width * c.height) / (W * H)).toFixed(2);
    if (c.left < -EDGE || c.right > W + EDGE || c.top < -EDGE || c.bottom > H + EDGE) add('fout', 'buiten-beeld', 'speelveld', box(c));
    const pads = [...document.querySelectorAll('.touch__btn')].filter(visible);
    let covered = 0;
    for (const el of pads) covered += cross(el.getBoundingClientRect(), c);
    metingen.touchKnoppen = pads.length;
    metingen.knoppenOverVeld = +(covered / (c.width * c.height)).toFixed(3);

    // Record the texts of the next few frames by listening on fillText.
    const drawn = new Map();
    const proto = CanvasRenderingContext2D.prototype;
    const original = proto.fillText;
    proto.fillText = function fillText(text, x, y, ...rest) {
      if (this.canvas === canvas && this.globalAlpha > 0.2 && String(text).trim()) {
        const m = this.getTransform();
        const t = this.measureText(text);
        const k = c.width / canvas.width;
        const put = (px, py) => ({ x: c.left + (m.a * px + m.c * py + m.e) * k, y: c.top + (m.b * px + m.d * py + m.f) * k });
        const p = put(x - t.actualBoundingBoxLeft, y - t.actualBoundingBoxAscent);
        const q = put(x + t.actualBoundingBoxRight, y + t.actualBoundingBoxDescent);
        const size = parseFloat(this.font.match(/([\d.]+)px/)?.[1] ?? '0') * Math.hypot(m.b, m.d) * k;
        drawn.set(String(text), {
          left: Math.min(p.x, q.x), right: Math.max(p.x, q.x), top: Math.min(p.y, q.y), bottom: Math.max(p.y, q.y), size,
          width: Math.abs(q.x - p.x), height: Math.abs(q.y - p.y),
        });
      }
      return original.call(this, text, x, y, ...rest);
    };
    for (let i = 0; i < 3; i++) await new Promise((r) => { requestAnimationFrame(r); setTimeout(r, 500); });
    proto.fillText = original;
    metingen.canvasTeksten = drawn.size;
    const small = [];
    for (const [text, r] of drawn) {
      const name = `canvastekst "${text.slice(0, 30)}"`;
      if (r.left < c.left - 2 || r.right > c.right + 2 || r.top < c.top - 2 || r.bottom > c.bottom + 2) add('waarschuwing', 'canvastekst-afgekapt', name, `${box(r)}, veld ${box(c)}`);
      if (r.size < SMALL_TEXT - 0.05) small.push({ text, size: r.size });
      const btn = pads.find((el) => cross(el.getBoundingClientRect(), r) > r.width * r.height * 0.25);
      if (btn) add('waarschuwing', 'knop-over-hud', `${label(btn)} over ${name}`, box(r));
    }
    if (small.length) {
      small.sort((a, b) => a.size - b.size);
      add('waarschuwing', 'canvastekst-klein', `${small.length} van ${drawn.size} teksten kleiner dan ${SMALL_TEXT} px`,
        small.slice(0, 4).map((s) => `"${s.text.slice(0, 20)}" ${s.size.toFixed(1)} px`).join(', '));
    }
  }
  for (const [soort, n] of Object.entries(counts)) if (n > MAX_PER_KIND) all.push({ ernst: 'info', soort, wat: `nog ${n - MAX_PER_KIND} keer`, detail: '' });
  metingen.draaiHint = !!document.querySelector('.game__rotate-hint')?.checkVisibility();
  return { metingen, bevindingen: all };
}

// Findings that say the touch controls get in the way in this orientation.
export const CONTROL_KINDS = new Set(['knop-bedekt', 'overlap', 'knop-over-hud']);
