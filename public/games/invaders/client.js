// Ruimtegolf (client side): your ship is predicted; the formation steps in
// the classic stutter rhythm (not smoothed), shots and bombs are interpolated.
import { INV, alienType, bunkerX, stepShip } from '../../../shared/games/invaders.js';
import { createArcadeCore, ARCADE_PHASE, lerp } from '../common/arcade.js';
import { Predictor } from '../../js/core/predict.js';
import { drawText } from '../../js/core/pixelfont.js';
import { createFx } from '../../js/core/fx.js';
import { createLayer } from '../../js/core/canvas.js';
import { PADS } from '../../../shared/pads.js';

export const meta = { width: 320, height: 180, pixelated: true, step: 1 / 30, touchButtons: PADS.invaders.buttons };

const SHADOW = '#0b0b1e';
const ALIEN_COLORS = ['#c86ad8', '#5ac8a8', '#8ad84a'];
const ALIENS = [
  [['....###....', '...#####...', '..#######..', '.##.###.##.', '.#########.', '...#...#...', '..#.###.#..', '.#.......#.'],
    ['....###....', '...#####...', '..#######..', '.##.###.##.', '.#########.', '..#.#.#.#..', '.#.......#.', '..#.....#..']],
  [['..#.....#..', '...#...#...', '..#######..', '.##.###.##.', '###########', '#.#######.#', '#.#.....#.#', '...##.##...'],
    ['..#.....#..', '#..#...#..#', '#.#######.#', '###.###.###', '###########', '.#########.', '..#.....#..', '.#.......#.']],
  [['...#####...', '.#########.', '###########', '###..#..###', '###########', '..##...##..', '.##.###.##.', '##.......##'],
    ['...#####...', '.#########.', '###########', '###..#..###', '###########', '...##.##...', '..##.#.##..', '...#...#...']],
];
const SHIP = ['.....#.....', '....###....', '....###....', '.#########.', '###########', '###########', '###.....###'];
const UFO = ['.....######.....', '...##########...', '..############..', '.##.##.##.##.##.', '################', '..###..##..###..', '...#........#...'];

function sprite(rows, color) {
  const { canvas, ctx } = createLayer(rows[0].length, rows.length);
  ctx.fillStyle = color;
  rows.forEach((row, y) => [...row].forEach((ch, x) => ch === '#' && ctx.fillRect(x, y, 1, 1)));
  return canvas;
}

function decode(r, time) {
  const s = { time, phase: r.u8(), endsAt: 0 };
  s.endsAt = time + r.f32() * 1000;
  s.wave = r.u8();
  s.wavesMax = r.u8();
  s.lives = r.u8();
  s.fx = r.f32();
  s.fy = r.f32();
  s.frame = r.u8();
  s.aliens = new Uint8Array(INV.cols * INV.rows);
  for (let b = 0; b < 7; b++) {
    const v = r.u8();
    for (let k = 0; k < 8; k++) if (b * 8 + k < s.aliens.length) s.aliens[b * 8 + k] = (v >> k) & 1;
  }
  s.ents = [];
  const n = r.u8();
  for (let i = 0; i < n; i++) {
    const e = { slot: r.u8(), flags: r.u8(), ack: r.u16(), p: r.f32() };
    const st = r.u8();
    e.alive = (st & 1) !== 0;
    e.inv = (st & 2) !== 0;
    e.score = r.u16();
    s.ents.push(e);
  }
  s.shots = [];
  const ns = r.u8();
  for (let i = 0; i < ns; i++) s.shots.push({ x: r.i16() / 4, y: r.i16() / 4, slot: r.u8() });
  s.bombs = [];
  const nb = r.u8();
  for (let i = 0; i < nb; i++) s.bombs.push({ x: r.i16() / 4, y: r.i16() / 4 });
  s.bunkers = [];
  for (let k = 0; k < INV.bunkers; k++) {
    const cells = new Uint8Array(INV.bunkerCols * INV.bunkerRows);
    for (let b = 0; b < 12; b++) {
      const v = r.u8();
      for (let j = 0; j < 8; j++) cells[b * 8 + j] = (v >> j) & 1;
    }
    s.bunkers.push(cells);
  }
  const ux = r.i16();
  s.ufo = ux === -32768 ? null : ux / 4;
  return s;
}

export function createGame() {
  let rumble; // vibration of a controller, for your own hits
  const predictor = new Predictor({
    create: () => ({ p: 160 }),
    copy: (d, s) => { d.p = s.p; },
    step: (s, inp) => stepShip(s, inp.ax, 1 / 30),
    smoothKeys: ['p'],
  });
  const core = createArcadeCore({ decode, predictor, toServer: (e, out) => { out.p = e.p; } });
  let ctx, input, sfx, fx, bg;
  let lastFrame = -1;
  let banner = null;
  const alienSprites = ALIENS.map((frames, t) => frames.map((rows) => sprite(rows, ALIEN_COLORS[t])));
  const ufoSprite = sprite(UFO, '#c8ccd8');
  const ships = new Map();
  const shipSprite = (hex) => {
    if (!ships.has(hex)) ships.set(hex, sprite(SHIP, hex));
    return ships.get(hex);
  };

  return {
    mount(view, net, c) {
      ctx = view.ctx;
      input = c.input;
      sfx = c.sfx;
      rumble = c.rumble;
      core.mount(net, c);
      fx = createFx({ reducedMotion: c.reducedMotion });
      bg = drawStars();
    },

    onSnapshot(snap) {
      const s = core.onSnapshot(snap);
      if (s.frame !== lastFrame && s.phase === ARCADE_PHASE.PLAY) sfx.play('beat');
      lastFrame = s.frame;
    },

    onEvent(msg) {
      const slot = core.mySlot();
      switch (msg.e) {
        case 'go': sfx.play('go'); banner = null; break;
        case 'wave': banner = null; break;
        case 'shoot': if (msg.s === slot) sfx.play('shoot'); break;
        case 'kill':
          sfx.play(msg.s === slot ? 'hit' : 'click');
          fx.burst(msg.x, msg.y, ALIEN_COLORS[alienType(msg.row)], 14, { speed: 50, life: 0.5 });
          break;
        case 'ufo': sfx.play('item'); break;
        case 'ufoHit':
          sfx.play('coin');
          fx.burst(msg.x, 17, '#ff4d6d', 24, { speed: 60, life: 0.7 });
          fx.text(String(msg.p), msg.x, 24, core.hex(msg.s), 1, 1.2);
          break;
        case 'shipHit':
          sfx.play('explode');
          fx.burst(msg.x, INV.shipY, core.hex(msg.s), 30, { speed: 70, life: 0.8 });
          fx.shake(msg.s === slot ? 6 : 3);
          if (msg.s === slot) rumble?.('boom');
          break;
        case 'roundEnd': banner = { text: `GOLF ${msg.wave} VERSLAGEN!`, color: '#8ad84a' }; sfx.play('win'); break;
        case 'end': banner = msg.win ? { text: 'AARDE GERED!', color: '#8ad84a' } : { text: 'GAME OVER', color: '#ff4d6d' }; sfx.play(msg.win ? 'win' : 'lose'); break;
        default: break;
      }
    },

    onReconnect() {
      core.reset();
    },

    update(dt) {
      fx.update(dt);
      core.beep();
      const inp = input.sample();
      const me = core.mine();
      if (core.latest?.phase === ARCADE_PHASE.PLAY && me?.alive && predictor.ready) core.send(inp.ax, 0, inp.buttons);
      else core.idle();
    },

    render(alpha) {
      ctx.save();
      ctx.translate(fx.shakeX(), fx.shakeY());
      ctx.drawImage(bg, 0, 0);
      const s = core.latest;
      const sample = core.sample();
      if (s) {
        const b = sample ? sample.b.state : s;
        for (let i = 0; i < b.aliens.length; i++) {
          if (!b.aliens[i]) continue;
          const row = Math.floor(i / INV.cols);
          const x = Math.round(b.fx + (i % INV.cols) * INV.dx);
          const y = Math.round(b.fy + row * INV.dy);
          ctx.drawImage(alienSprites[alienType(row)][b.frame], x, y);
        }
        b.bunkers.forEach((cells, k) => {
          const bx = bunkerX(k);
          ctx.fillStyle = '#8a8f98';
          for (let r = 0; r < INV.bunkerRows; r++) {
            for (let c = 0; c < INV.bunkerCols; c++) if (cells[r * INV.bunkerCols + c]) ctx.fillRect(bx + c * 2, INV.bunkerY + r * 2, 2, 2);
          }
        });
        if (b.ufo !== null) ctx.drawImage(ufoSprite, Math.round(b.ufo) - 8, 14);
      }
      if (s && sample) {
        const a = sample.a.state;
        for (const eb of sample.b.state.ents) {
          if (!eb.alive) continue;
          const ea = core.find(a.ents, eb.slot) ?? eb;
          const me = eb.slot === core.mySlot() && predictor.ready;
          const p = me ? predictor.get('p', alpha) : lerp(ea.p, eb.p, sample.t);
          if (eb.inv && Math.floor(performance.now() / 100) % 2) continue;
          ctx.drawImage(shipSprite(core.hex(eb.slot)), Math.round(p) - 5, INV.shipY - 3);
          if (me) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(Math.round(p), INV.shipY + 6, 1, 1);
          }
        }
        for (const shot of sample.b.state.shots) {
          ctx.fillStyle = core.hex(shot.slot);
          ctx.fillRect(Math.round(shot.x), Math.round(shot.y) - 2, 1, 4);
        }
        const zig = Math.floor(performance.now() / 80) % 2;
        for (const bomb of sample.b.state.bombs) {
          ctx.fillStyle = '#ffe14d';
          const x = Math.round(bomb.x);
          const y = Math.round(bomb.y);
          ctx.fillRect(x + (zig ? -1 : 1), y - 3, 1, 2);
          ctx.fillRect(x, y - 1, 1, 2);
          ctx.fillRect(x + (zig ? 1 : -1), y + 1, 1, 2);
        }
      }
      ctx.fillStyle = '#4a9a4a';
      ctx.fillRect(0, INV.shipY + 8, INV.width, 1);
      fx.drawParticles(ctx);
      if (s) this.hud(s);
      fx.drawTexts(ctx);
      ctx.restore();
    },

    hud(s) {
      drawText(ctx, s.wavesMax ? `GOLF ${s.wave}/${s.wavesMax}` : `GOLF ${s.wave}`, 4, 2, { color: '#ffffff', shadow: SHADOW });
      // Shared lives: one ship and a count (a row of ships ran into the scores).
      ctx.drawImage(shipSprite('#ff4d6d'), 70, 2);
      drawText(ctx, `×${s.lives}`, 84, 2, { color: '#ffffff', shadow: SHADOW });
      let x = 316;
      for (const e of [...s.ents].sort((p, q) => p.score - q.score)) {
        const w = drawText(ctx, String(e.score), x, 2, { color: '#ffffff', align: 'right', shadow: SHADOW });
        ctx.fillStyle = core.hex(e.slot);
        ctx.fillRect(x - w - 6, 3, 4, 4);
        x -= w + 12;
      }
      if (s.phase === ARCADE_PHASE.COUNTDOWN) {
        drawText(ctx, `GOLF ${s.wave}`, 160, 92, { color: '#ffe14d', scale: 3, align: 'center', shadow: '#2a3a6a' });
        drawText(ctx, 'HOUD ZE TEGEN! SPATIE = SCHIETEN', 160, 118, { color: '#ffffff', align: 'center', shadow: SHADOW });
      } else if (banner && s.phase !== ARCADE_PHASE.PLAY) {
        drawText(ctx, banner.text, 160, 92, { color: banner.color, scale: 2, align: 'center', shadow: SHADOW });
      } else if (core.mySlot() >= 0 && core.mine() && !core.mine().alive) {
        drawText(ctx, 'GERAAKT! JE KOMT TERUG...', 160, 120, { color: '#ff4d6d', align: 'center', shadow: SHADOW });
      }
    },

    unmount() {},
  };
}

// Space above the Earth: stars, the moon, and the planet's curve with its
// blue atmosphere along the bottom (what the players are defending).
function drawStars() {
  const { canvas, ctx } = createLayer(INV.width, INV.height);
  const sky = ctx.createLinearGradient(0, INV.top, 0, INV.height);
  sky.addColorStop(0, '#04050e');
  sky.addColorStop(0.75, '#0a1030');
  sky.addColorStop(1, '#1a3a6a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, INV.width, INV.height);
  for (let i = 0; i < 90; i++) {
    const x = (i * 97) % INV.width;
    const y = INV.top + ((i * 53) % (INV.height - INV.top - 30));
    ctx.fillStyle = i % 5 ? '#3a3e5a' : '#d8dcf0';
    ctx.fillRect(x, y, 1, 1);
  }
  ctx.fillStyle = '#d8d4c8';
  ctx.beginPath();
  ctx.arc(284, 44, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b8b4a8';
  ctx.fillRect(280, 40, 3, 3);
  ctx.fillRect(286, 47, 2, 2);
  // Earth below the ships
  const earthY = INV.shipY + 9;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(INV.width / 2, earthY + 260, 360, 262, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#2a6ab8';
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = '#4a9a4a';
  for (const [x, rx] of [[50, 38], [160, 22], [255, 46]]) {
    ctx.beginPath();
    ctx.ellipse(x, earthY + 12, rx, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.fillRect(100, earthY + 4, 26, 2);
  ctx.fillRect(205, earthY + 6, 18, 2);
  ctx.restore();
  ctx.fillStyle = 'rgba(120, 180, 255, 0.35)'; // atmosphere
  ctx.fillRect(0, earthY - 1, INV.width, 1);
  ctx.fillStyle = '#10141e';
  ctx.fillRect(0, 0, INV.width, INV.top - 1);
  ctx.fillStyle = '#2a2e48';
  ctx.fillRect(0, INV.top - 1, INV.width, 1);
  return canvas;
}
