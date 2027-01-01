// Code that runs INSIDE every page, before the arcade starts. It only
// listens: messages from the server, frame times and socket closes end up in
// window.__sa for the harness. Must be self-contained (it is serialised).
// draw: false skips the WebGL draw calls (the game itself runs as usual).
export function installProbe({ draw }) {
  if (!draw) {
    const gl = window.WebGL2RenderingContext?.prototype;
    for (const fn of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) if (gl) gl[fn] = () => {};
  }
  const sa = {
    code: null, me: null, room: null, starts: 0, end: null, snap: null, snaps: 0, lastBin: null,
    go: false, lastMsgAt: 0, closes: [], errors: [], terrain: null, seen: {}, board: null,
    frames: 0, frameFrom: performance.now(), maxGap: 0,
  };
  window.__sa = sa;

  const onText = (msg) => {
    if (msg.you) sa.me = msg.you.id;
    if (msg.room) {
      sa.room = msg.room;
      sa.code = msg.room.code;
    }
    switch (msg.t) {
      case 'start':
        sa.starts++;
        sa.end = null;
        sa.snap = null;
        sa.snaps = 0;
        sa.lastBin = null;
        sa.go = false;
        sa.seen = {};
        break;
      case 'end': sa.end = { reason: msg.reason, results: msg.results }; break;
      case 'event': if (msg.e === 'go') sa.go = true; break;
      case 'error': sa.errors.push(msg.code ?? 'onbekend'); break;
      case 'snap':
        sa.snap = msg.state;
        sa.snaps++;
        if (msg.state?.terrain) sa.terrain = msg.state.terrain; // Knalkanon sends it only when it changed
        // Onthoud 'm: remember the cards that were face up.
        if (Array.isArray(msg.state?.view?.cards)) {
          msg.state.view.cards.forEach((sym, c) => { if (sym !== null) sa.seen[c] = sym; });
        }
        break;
      default: break;
    }
  };

  const Native = window.WebSocket;
  window.WebSocket = class extends Native {
    constructor(...args) {
      super(...args);
      this.addEventListener('message', (e) => {
        if (typeof e.data === 'string') {
          let msg = null;
          try { msg = JSON.parse(e.data); } catch { return; }
          if (msg.t !== 'pong') sa.lastMsgAt = performance.now();
          onText(msg);
        } else {
          sa.lastMsgAt = performance.now();
          sa.lastBin = e.data;
          sa.snaps++;
        }
      });
      this.addEventListener('close', (e) => sa.closes.push(e.code));
    }
  };

  let last = 0;
  const frame = (ts) => {
    requestAnimationFrame(frame);
    sa.frames++;
    if (last) sa.maxGap = Math.max(sa.maxGap, ts - last);
    last = ts;
  };
  requestAnimationFrame(frame);
  sa.fps = () => {
    const now = performance.now();
    const out = { fps: +((sa.frames * 1000) / (now - sa.frameFrom)).toFixed(1), langsteFrameMs: Math.round(sa.maxGap) };
    sa.frames = 0;
    sa.maxGap = 0;
    sa.frameFrom = now;
    return out;
  };

  // What the harness polls: small and serialisable.
  sa.status = () => {
    const s = sa.snap;
    return {
      starts: sa.starts, snaps: sa.snaps, stream: sa.lastBin !== null, go: sa.go, ended: sa.end !== null, reason: sa.end?.reason ?? null,
      result: !!s?.result, round: s?.round ?? null, moveNo: s?.moveNo ?? null, canvas: !!document.querySelector('.game-canvas'),
      state: sa.room?.state ?? null, game: sa.room?.game ?? null, players: sa.room?.players.length ?? 0,
      quiet: sa.lastMsgAt ? performance.now() - sa.lastMsgAt : 0,
    };
  };

  // Folder of the versioned assets, e.g. /v/<build>/ (same URLs = same module instances).
  sa.base = () => document.querySelector('script[type="module"]').src.replace(/public\/js\/hub\.js.*$/, '');

  // Logical game coordinates → screen, for the visible game canvas.
  sa.toScreen = (x, y, w, h) => {
    const r = document.querySelector('.game-canvas:not(.game-canvas--gl)').getBoundingClientRect();
    return { x: r.left + (x / w) * r.width, y: r.top + (y / h) * r.height };
  };

  // Knalkanon: try angles and powers with the game's own shell flight. The aim
  // point must lie on the canvas, because that is where a finger can go.
  sa.artillery = async () => {
    const s = sa.snap;
    if (!s || s.phase !== 'aim' || s.turn !== sa.me || !sa.terrain) return null;
    const { flyShell, muzzle, ART } = await import(`${sa.base()}shared/games/artillery.js`);
    const me = s.cannons.find((c) => c.id === sa.me);
    const foes = s.cannons.filter((c) => c.alive && c.id !== sa.me);
    let best = null;
    for (let angle = 10; angle <= 170; angle += 2) {
      for (let power = 20; power <= 100; power += 3) {
        const a = (angle * Math.PI) / 180;
        const px = me.x + Math.cos(a) * power * 2.2;
        const py = ART.HEIGHT - (me.y + 7) - Math.sin(a) * power * 2.2;
        if (px < 4 || px > ART.WIDTH - 4 || py < 4 || py > ART.HEIGHT - 4) continue;
        const m = muzzle(me.x, me.y, angle);
        const shot = flyShell(sa.terrain, m.x, m.y, angle, power, s.wind, foes);
        const d = shot.hit ? 0 : Math.min(...foes.map((c) => Math.hypot(c.x - shot.x, c.y - shot.y)));
        const self = Math.hypot(me.x - shot.x, me.y - shot.y);
        if (self > 45 && (!best || d < best.d)) best = { d, px, py };
      }
    }
    if (!best) return null;
    return { from: sa.toScreen(me.x, ART.HEIGHT - me.y - 7, ART.WIDTH, ART.HEIGHT), to: sa.toScreen(best.px, best.py, ART.WIDTH, ART.HEIGHT) };
  };

  // Turbo Kart GP: how far to push the stick sideways (-1..1) to follow the
  // middle of the road. Reads your kart from the snapshot; the layout is
  // documented at snapshot() in server/games/kartrace.js.
  sa.kart = async () => {
    if (!sa.lastBin) return null;
    const [{ ByteReader }, tracks] = await Promise.all([
      import(`${sa.base()}shared/binary.js`), import(`${sa.base()}shared/maps/kart-tracks.js`)]);
    const HEADER = 14;
    const PLAYER_BYTES = 67;
    const slot = sa.room.players.find((p) => p.id === sa.me)?.slot;
    const r = new ByteReader(sa.lastBin);
    r.pos = HEADER + 1;
    const track = tracks.KART_TRACKS[tracks.KART_TRACK_IDS[r.u8()]];
    r.pos = HEADER + 5 + 8;
    const n = r.u8();
    const from = r.pos;
    for (let i = 0; i < n; i++) {
      r.pos = from + i * PLAYER_BYTES;
      if (r.u8() !== slot) continue;
      r.pos += 3;
      const [x, y, hx, hy, v] = [r.f32(), r.f32(), r.f32(), r.f32(), r.f32()];
      r.pos = from + i * PLAYER_BYTES + 52;
      const seg = r.u16();
      const at = (seg + 4 + Math.round(Math.abs(v) / 40)) % track.count;
      const dx = track.px[at] - x;
      const dy = track.py[at] - y;
      const side = (hx * dy - hy * dx) / (Math.hypot(dx, dy) || 1);
      const ahead = hx * dx + hy * dy > 0;
      return ahead ? Math.max(-1, Math.min(1, side * 2.5)) : Math.sign(side) || 1;
    }
    return null;
  };
}
