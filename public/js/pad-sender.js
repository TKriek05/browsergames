// Phone controller: sends the controller state to the server (BIN.PAD_IN),
// which passes it on to the laptop of the same player. At most one packet per
// animation frame and per PAD_SEND_MIN_MS, plus a heartbeat with the same
// state every PAD_HEARTBEAT_MS (the laptop drops the state after PAD_STALE_MS).
// A button that went down and up between two packets is still sent once.
//
// Second control (shared/binary.js): a right stick (PAD_MODE.STICK) or a
// movement (PAD_MODE.DELTA: look around / trackpad). Movement adds up between
// packets and goes out once; what does not fit in one packet (±127) follows
// in the next one, so nothing is lost and nothing counts twice.
import { BIN } from '../../shared/messages.js';
import { PAD_HEARTBEAT_MS, PAD_SEND_MIN_MS } from '../../shared/constants.js';
import { ByteWriter, encodePad, PAD_MODE, PAD_DELTA_MAX } from '../../shared/binary.js';

export function createPadSender(net) {
  const writer = new ByteWriter(16);
  const out = { buttons: 0, ax: 0, ay: 0, mode: PAD_MODE.NONE, rx: 0, ry: 0 };
  let ax = 0;
  let ay = 0;
  let buttons = 0;
  let tapped = 0; // bits pressed since the last packet
  let mode = PAD_MODE.NONE;
  let rx = 0; // right stick (STICK)
  let ry = 0;
  let dx = 0; // movement not sent yet (DELTA)
  let dy = 0;
  let seq = 0;
  let lastSent = 0;
  let dirty = false;
  let frame = 0;
  let timer = 0;
  let active = false;
  let cancelNext = false; // the next packet says PAD_MODE.CANCEL

  const clampDelta = (v) => Math.max(-PAD_DELTA_MAX, Math.min(PAD_DELTA_MAX, Math.round(v)));

  function send() {
    const bits = buttons | tapped;
    tapped = 0;
    seq = (seq + 1) & 0xff;
    lastSent = performance.now();
    out.buttons = bits;
    out.ax = ax;
    out.ay = ay;
    out.mode = cancelNext ? PAD_MODE.CANCEL : mode;
    let more = false;
    if (cancelNext) {
      // Movement waits for the next packet; the cancel itself carries none.
      out.rx = out.ry = 0;
      cancelNext = false;
      more = Math.abs(dx) >= 1 || Math.abs(dy) >= 1;
    } else if (mode === PAD_MODE.DELTA) {
      out.rx = clampDelta(dx);
      out.ry = clampDelta(dy);
      dx -= out.rx;
      dy -= out.ry;
      more = Math.abs(dx) >= 1 || Math.abs(dy) >= 1;
    } else {
      out.rx = mode === PAD_MODE.STICK ? rx : 0;
      out.ry = mode === PAD_MODE.STICK ? ry : 0;
    }
    net.sendBinary(encodePad(writer, BIN.PAD_IN, seq, out));
    // A tap that is already released, or movement left over: another packet next frame.
    if (bits !== buttons || more) schedule();
  }

  function onFrame() {
    frame = 0;
    if (!dirty || !active) return;
    if (performance.now() - lastSent < PAD_SEND_MIN_MS) return schedule();
    dirty = false;
    send();
  }

  function schedule() {
    dirty = true;
    if (!frame) frame = requestAnimationFrame(onFrame);
  }

  const changed = () => active && schedule();

  return {
    get active() { return active; },
    // What the second control means for this game (PAD_MODE).
    setMode(m) {
      if (m === mode) return;
      mode = m;
      rx = ry = dx = dy = 0;
      changed();
    },
    setStick(nx, ny) {
      ax = nx;
      ay = ny;
      changed();
    },
    setRight(nx, ny) {
      rx = nx;
      ry = ny;
      changed();
    },
    addDelta(mx, my) {
      if (!active) return;
      dx += mx;
      dy += my;
      changed();
    },
    press(bit) {
      tapped |= bit & ~buttons;
      buttons |= bit;
      changed();
    },
    release(bit) {
      buttons &= ~bit;
      changed();
    },
    // Let go without acting (touch cancelled, layout rebuilt): the laptop
    // cancels a press of the virtual pointer instead of clicking.
    cancel(bit = 0xffff) {
      buttons &= ~bit;
      tapped &= ~bit;
      cancelNext = true;
      changed();
    },
    // Down for one packet only (a tap on the trackpad = click).
    tap(bit) {
      tapped |= bit;
      changed();
    },
    // The old signature (stick + all buttons at once), as Input.setTouch.
    setTouch(nx, ny, nb) {
      tapped |= nb & ~buttons;
      ax = nx;
      ay = ny;
      buttons = nb;
      changed();
    },
    start() {
      if (active) return;
      active = true; // seq keeps counting: the server drops anything not newer
      clearInterval(timer);
      timer = setInterval(() => active && net.isOpen && send(), PAD_HEARTBEAT_MS);
      send();
    },
    // Cancelled state once, then quiet (lobby, page hidden, stopped): locking
    // the phone in the middle of a drag must not click or shoot.
    stop() {
      if (!active) return;
      ax = ay = buttons = tapped = rx = ry = dx = dy = 0;
      cancelNext = true;
      if (net.isOpen) send();
      cancelNext = false;
      active = false;
      clearInterval(timer);
      timer = 0;
      cancelAnimationFrame(frame);
      frame = 0;
      dirty = false;
    },
  };
}
