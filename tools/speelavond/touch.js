// Real multi-touch through the DevTools protocol: the page gets trusted
// pointer events with pointerType 'touch', exactly like on a phone.
export class Touch {
  constructor(cdp) {
    this.cdp = cdp;
    this.points = new Map(); // name → { id, x, y, x0, y0 }
  }

  // Chrome accepts only small touch ids: take the lowest one not in use.
  _id() {
    const used = new Set([...this.points.values()].map((p) => p.id));
    let id = 1;
    while (used.has(id)) id++;
    return id;
  }

  _send(type, points) {
    return this.cdp.send('Input.dispatchTouchEvent', {
      type, touchPoints: points.map((p) => ({ id: p.id, x: p.x, y: p.y })),
    });
  }

  has(name) {
    return this.points.has(name);
  }

  async down(name, x, y) {
    this.points.set(name, { id: this._id(), x, y, x0: x, y0: y });
    await this._send('touchStart', [...this.points.values()]);
  }

  async move(name, x, y) {
    const p = this.points.get(name);
    if (!p) return;
    p.x = x;
    p.y = y;
    await this._send('touchMove', [...this.points.values()]);
  }

  // The protocol can only lift every finger at once: put the others straight
  // back where they first touched and move them to where they were.
  async up(name) {
    if (!this.points.delete(name)) return;
    await this._send('touchEnd', []);
    if (!this.points.size) return;
    const now = [...this.points.values()];
    for (const p of now) p.id = 0;
    for (const p of now) p.id = this._id();
    await this._send('touchStart', now.map((p) => ({ id: p.id, x: p.x0, y: p.y0 })));
    await this._send('touchMove', now);
  }

  async release() {
    this.points.clear();
    await this._send('touchEnd', []).catch(() => {}); // the page may be gone
  }

  async tap(x, y, ms = 40) {
    await this.down('tap', x, y);
    await new Promise((r) => setTimeout(r, ms));
    await this.up('tap');
  }
}
