// Phone controller: sends the stick + button state to the server (BIN.PAD_IN),
// which passes it on to the laptop of the same player. At most one packet per
// animation frame and per PAD_SEND_MIN_MS, plus a heartbeat with the same
// state every PAD_HEARTBEAT_MS (the laptop drops the state after PAD_STALE_MS).
// A button that went down and up between two packets is still sent once.
import { BIN } from '../../shared/messages.js';
import { PAD_HEARTBEAT_MS, PAD_SEND_MIN_MS } from '../../shared/constants.js';
import { ByteWriter, encodePad } from '../../shared/binary.js';

export function createPadSender(net) {
  const writer = new ByteWriter(16);
  let ax = 0;
  let ay = 0;
  let buttons = 0;
  let tapped = 0; // bits pressed since the last packet
  let seq = 0;
  let lastSent = 0;
  let dirty = false;
  let frame = 0;
  let timer = 0;
  let active = false;

  function send() {
    const bits = buttons | tapped;
    tapped = 0;
    seq = (seq + 1) & 0xff;
    lastSent = performance.now();
    net.sendBinary(encodePad(writer, BIN.PAD_IN, seq, bits, ax, ay));
    // A tap that is already released: send the release in the next frame.
    if (bits !== buttons) schedule();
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

  return {
    // The same signature as Input.setTouch: createTouchControls feeds it.
    setTouch(nx, ny, nb) {
      tapped |= nb & ~buttons;
      ax = nx;
      ay = ny;
      buttons = nb;
      if (active) schedule();
    },
    start() {
      if (active) return;
      active = true; // seq keeps counting: the server drops anything not newer
      clearInterval(timer);
      timer = setInterval(() => active && net.isOpen && send(), PAD_HEARTBEAT_MS);
      send();
    },
    // Released state once, then quiet (lobby, page hidden, stopped).
    stop() {
      if (!active) return;
      ax = ay = buttons = tapped = 0;
      if (net.isOpen) send();
      active = false;
      clearInterval(timer);
      timer = 0;
      cancelAnimationFrame(frame);
      frame = 0;
      dirty = false;
    },
  };
}
