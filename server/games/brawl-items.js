// Rammelrand power-ups on the server: one at a time on a pad of the stage.
// Spawn rules: weighted by kind (healing weighs more the more damage the
// fighters have), never two stars in a row, and preferably on a pad where
// nobody stands. Tape heals, the hammer and bubble wrap and the star last a
// while, the bomb goes off when someone touches it or when its fuse runs out.
// Mixed into BrawlGame.prototype.
import { ACT, FIGHTERS } from '../../shared/games/brawl-fighters.js';
import { block, isSafe } from '../../shared/physics/brawl.js';
import { BUFF, ITEM, ITEMS } from '../../shared/games/brawl.js';

const BOMB_HIT = { kb: ITEMS.BOMB_KB, kg: ITEMS.BOMB_KG };
const FREE_R = 2.5; // a pad counts as taken when a fighter is this close

export const itemMethods = {
  _items() {
    for (const e of this.ents) {
      if (e.buffT > 0 && --e.buffT === 0) e.buff = BUFF.NONE;
    }
    if (!this.items || this.time < this.itemAt) return;
    if (this.item === ITEM.NONE) return this._spawnItem();
    const p = this.stage.pads[this.itemPad];
    this.itemLit = this.item === ITEM.BOMB && this.time >= this.itemEnd - ITEMS.BOMB_LIT_S;
    for (const e of this.ents) {
      if (!e.alive || e.s.act === ACT.HURT || e.s.act === ACT.HELD) continue;
      const dx = e.s.x - p.x;
      const dy = e.s.y - p.y;
      if (dx * dx > ITEMS.R * ITEMS.R || dy < -1.5 || dy > 1.2) continue;
      if (this.item === ITEM.BOMB) return this._boom(p, e);
      if (this.item === ITEM.TAPE) e.pct = Math.max(0, e.pct - ITEMS.TAPE_HEAL);
      else {
        e.buff = this.item === ITEM.HAMMER ? BUFF.HAMMER : this.item === ITEM.WRAP ? BUFF.WRAP : BUFF.STAR;
        e.buffT = this.item === ITEM.STAR ? ITEMS.STAR_T : ITEMS.BUFF_T;
      }
      this.room.emit('item', { s: e.player.slot, i: this.item });
      return this._clearItem();
    }
    if (this.time >= this.itemEnd) {
      if (this.item === ITEM.BOMB) return this._boom(p, null);
      this._clearItem();
    }
    return undefined;
  },

  _spawnItem() {
    let pct = 0;
    let n = 0;
    for (const e of this.ents) {
      if (!e.alive) continue;
      pct += e.pct;
      n++;
    }
    const heal = 1 + (n ? pct / n : 0) / 60;
    let total = 0;
    for (let k = 1; k < ITEMS.WEIGHT.length; k++) total += this._itemWeight(k, heal);
    let r = this.rng() * total;
    let kind = ITEM.TAPE;
    for (let k = 1; k < ITEMS.WEIGHT.length; k++) {
      r -= this._itemWeight(k, heal);
      if (r < 0) {
        kind = k;
        break;
      }
    }
    // A free pad (random among them), else any.
    const pads = this.stage.pads;
    let free = 0;
    for (let i = 0; i < pads.length; i++) if (this._padFree(pads[i])) free |= 1 << i;
    let pick = Math.floor(this.rng() * pads.length);
    if (free) while (!(free & (1 << pick))) pick = (pick + 1) % pads.length;
    this.item = kind;
    this.lastItem = kind;
    this.itemPad = pick;
    this.itemAt = this.time;
    this.itemLit = false;
    this.itemEnd = this.time + (kind === ITEM.BOMB ? ITEMS.BOMB_FUSE_S : ITEMS.STAY_S);
    return undefined;
  },

  _itemWeight(k, heal) {
    if (k === ITEM.STAR && this.lastItem === ITEM.STAR) return 0;
    return ITEMS.WEIGHT[k] * (k === ITEM.TAPE ? heal : 1);
  },

  _padFree(p) {
    for (const e of this.ents) {
      if (!e.alive) continue;
      const dx = e.s.x - p.x;
      const dy = e.s.y - p.y;
      if (dx * dx + dy * dy < FREE_R * FREE_R) return false;
    }
    return true;
  },

  // The bomb goes off: everyone close flies away from it (a shield holds).
  _boom(p, by) {
    const cy = p.y + 0.6;
    for (const e of this.ents) {
      if (!e.alive || e.safe > 0 || isSafe(e.s) || e.buff === BUFF.STAR) continue;
      const F = FIGHTERS[e.fighter];
      const dx = e.s.x - p.x;
      const dy = e.s.y + F.h * 0.5 - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 > ITEMS.BOMB_R * ITEMS.BOMB_R) continue;
      const d = Math.sqrt(d2) || 1;
      if (e.s.act === ACT.SHIELD || e.s.act === ACT.BLOCK) {
        block(e.s, dx >= 0 ? 1 : -1, ITEMS.BOMB_DMG * 4);
        continue;
      }
      e.pct = Math.min(255, e.pct + ITEMS.BOMB_DMG);
      e.combo = 1;
      if (by && by !== e) {
        e.lastBy = by;
        e.lastAt = this.time;
      }
      this._letGo(e);
      const ux = dx / d;
      const uy = Math.max(0.35, dy / d);
      const n = Math.sqrt(ux * ux + uy * uy);
      let speed = (BOMB_HIT.kb + BOMB_HIT.kg * e.pct) * (200 / (100 + F.weight));
      if (e.buff === BUFF.WRAP) speed *= ITEMS.WRAP_KB;
      this._launch(e, ux / n, uy / n, speed);
    }
    this.room.emit('boom', { x: Math.round(p.x * 10) / 10, y: Math.round(cy * 10) / 10 });
    this._clearItem();
  },

  _clearItem() {
    this.item = ITEM.NONE;
    this.itemLit = false;
    this.itemAt = this.time + ITEMS.EVERY_S;
  },
};
