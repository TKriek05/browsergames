// Runs INSIDE the page, for board games. The board is a canvas, so there are
// no DOM elements to choose a move from. Instead we ask the game itself: its
// own pick(x, y) says what is under a point and onPick() what a tap there
// would do. We try that on a copy of the local state with a fake api, and
// return the screen points of taps that lead to a move. The harness then
// really taps those points. Nothing is sent from here.
export function installBoard() {
  const sa = window.__sa;
  const GRID = 64; // scan points per side
  const MAX_DEPTH = 4; // e.g. a multi-capture in draughts: piece, squares in between, end
  const FIRST_BUTTONS = ['ready', 'shuffle', 'promo-q']; // panel buttons that go before the board
  const FOOLS_MATE = [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']];

  // Catch the running client when the arcade mounts it.
  sa.prepareBoard = async (id) => {
    const mod = await import(`${sa.base()}public/games/${id}/client.js`);
    const proto = Object.getPrototypeOf(mod.createGame());
    if (proto === Object.prototype || proto.__saPatched) return;
    const mount = proto.mount;
    proto.__saPatched = true;
    proto.mount = function patched(...args) {
      sa.board = this;
      return mount.apply(this, args);
    };
  };

  const shuffle = (list) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };

  // Everything clickable: [{ target, x, y }], with the scan point nearest the middle.
  function scan(b, f) {
    const { width, height } = b.view; // the size in use: some boards have one for an upright phone
    const found = new Map();
    for (let i = 0; i < GRID; i++) {
      for (let j = 0; j < GRID; j++) {
        const x = ((i + 0.5) / GRID) * width;
        const y = ((j + 0.5) / GRID) * height;
        const target = b.spec.pick?.(x, y, f);
        if (target === null || target === undefined) continue;
        const key = JSON.stringify(target);
        if (!found.has(key)) found.set(key, { target, pts: [], sx: 0, sy: 0 });
        const e = found.get(key);
        e.pts.push([x, y]);
        e.sx += x;
        e.sy += y;
      }
    }
    return [...found.values()].map((e) => {
      const mx = e.sx / e.pts.length;
      const my = e.sy / e.pts.length;
      let best = e.pts[0];
      for (const p of e.pts) if (Math.hypot(p[0] - mx, p[1] - my) < Math.hypot(best[0] - mx, best[1] - my)) best = p;
      return { target: e.target, x: best[0], y: best[1] };
    });
  }

  // Depth-first: which taps lead to a move from this local state?
  function search(b, f, local, depth, order) {
    const base = { ...f, local };
    const before = JSON.stringify(local);
    for (const t of order(scan(b, base))) {
      const copy = structuredClone(local);
      let moved = false;
      const api = { move: () => { moved = true; }, send() {}, refresh() {}, local: copy, sfx: { play() {} } };
      b.spec.onPick(t.target, api, { ...f, local: copy });
      if (moved) return [t];
      if (depth < MAX_DEPTH && JSON.stringify(copy) !== before) {
        const rest = search(b, f, copy, depth + 1, order);
        if (rest) return [t, ...rest];
      }
    }
    return null;
  }

  // Good or quick choices for a few games; random otherwise.
  function chooser(b, f) {
    const id = b.spec.id;
    if (id === 'pesten') return (list) => shuffle(list).sort((p, q) => Number(p.target === 'deck') - Number(q.target === 'deck'));
    if (id === 'memory') {
      const { cards, open } = f.view;
      const known = (c) => sa.seen[c];
      const free = (c) => cards[c] === null;
      const score = ({ target: c }) => {
        if (!free(c)) return -1;
        if (open.length === 1) return known(c) !== undefined && known(c) === known(open[0]) ? 2 : known(c) === undefined ? 1 : 0;
        if (known(c) === undefined) return 1;
        return Object.keys(sa.seen).some((o) => Number(o) !== c && free(Number(o)) && known(o) === known(c)) ? 2 : 0;
      };
      return (list) => shuffle(list).sort((p, q) => score(q) - score(p));
    }
    if (id === 'chess') {
      // Both sides work towards the shortest mate; anything else is random.
      const step = FOOLS_MATE[f.snap.moveNo];
      const square = (n) => (Number(n[1]) - 1) * 16 + n.charCodeAt(0) - 97;
      if (step && f.legal.some((m) => m.from === step[0] && m.to === step[1])) {
        return (list) => list.filter((t) => t.target === square(f.local.sel === null ? step[0] : step[1]) || t.target === square(step[1]));
      }
    }
    return shuffle;
  }

  // Next action: null (not my turn), { done }, { button: data-key } or { taps: [{ x, y, covered }] }.
  sa.plan = () => {
    const b = sa.board;
    if (!b?.snap || !document.contains(b.view.canvas)) return null;
    const f = b.frame();
    if (f.snap.result) return { done: true };
    if (!f.myTurn) return null;
    const buttons = [...document.querySelectorAll('.bp__extra button[data-key]')].filter((el) => !el.disabled);
    for (const key of FIRST_BUTTONS) if (buttons.some((el) => el.dataset.key === key)) return { button: key };
    const path = search(b, f, structuredClone(b.local), 1, chooser(b, f));
    if (path) {
      return {
        taps: path.map((t) => {
          const p = sa.toScreen(t.x, t.y, b.view.width, b.view.height);
          const top = document.elementFromPoint(p.x, p.y);
          return { ...p, covered: top === b.view.canvas ? null : top ? `${top.tagName.toLowerCase()}.${top.className}` : 'buiten beeld' };
        }),
      };
    }
    const main = buttons.find((el) => el.classList.contains('btn--primary')) ?? buttons[0];
    return main ? { button: main.dataset.key } : null;
  };
}
