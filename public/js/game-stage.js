// Which game is on the screen, and in which host: the ordinary GameHost (one
// player) or the SplitHost (a pane per player of this screen). hub.js passes
// every START on to start(); the rest follows from who sits here.
const RESTORE_WAIT_MS = 4000; // after a reload during a game: wait this long for the other players on this screen

export class GameStage {
  // view: { isOpen(): is the game view shown?, open(): show it, wait(): "the others are coming" }
  constructor({ session, party, gameHost, splitHost, view }) {
    Object.assign(this, { session, party, gameHost, splitHost, view });
    this.n = 0; // number of the game that is mounted (START.n)
    party.onChange(() => this._split());
    splitHost.onEmpty = () => this._watch();
  }

  get active() {
    return this.gameHost.active || this.splitHost.active;
  }

  // The host that runs the game now (gamepad-nav asks it for the controller).
  get host() {
    return this.splitHost.active ? this.splitHost : this.gameHost;
  }

  start(msg) {
    if (this.active && this.view.isOpen()) {
      if (msg.n === this.n) return; // back in the game that is still on the screen
      // The end of that game and the start of this one were missed (connection
      // lost for a moment): another game, also when it is the same kind.
      this.unmount();
    }
    this.view.open();
    if (!this.party.restoring) return this._mount(msg);
    // Page reloaded during a game: the other players of this screen are on their
    // way back to their seats, wait for them (not for ever).
    this.view.wait();
    Promise.race([this.party.restored, new Promise((r) => setTimeout(r, RESTORE_WAIT_MS))]).then(() => {
      if (this.view.isOpen() && this.session.lastStart === msg && !this.active) this._mount(msg);
    });
  }

  unmount() {
    this.gameHost.unmount();
    this.splitHost.unmount();
  }

  _mount(msg) {
    this.n = msg.n;
    if (this.splitHost.wants()) this.splitHost.mount(msg);
    else this.gameHost.mount(msg);
  }

  // Someone of this screen came back later than that: split the screen after all.
  _split() {
    const { session, party, gameHost, splitHost } = this;
    if (!this.view.isOpen() || !gameHost.active || !session.lastStart || !splitHost.wants()) return;
    if (party.seatedSessions().some((s) => s.room.state !== 'playing')) return; // the game is just ending
    gameHost.unmount();
    this._mount(session.lastStart);
  }

  // The main player only watches and the last guest stopped: no panes left, so
  // it watches the rest of the game on the whole screen.
  _watch() {
    this.splitHost.unmount();
    if (this.view.isOpen() && this.session.lastStart) this._mount(this.session.lastStart); // no START: we left the room
  }
}
