// A small pool of worker threads for heavy bot thinking (chess, draughts,
// reversi…), so a long search never blocks the event loop / other rooms.
// Searches are shared fairly: one at a time per owner (the address that made
// the room), and the owner who waited longest goes first.
import { Worker } from 'node:worker_threads';

const WORKER_URL = new URL('./worker.js', import.meta.url);

const MAX_WAITING = 64; // more than this: the caller falls back to a simple move
// Thinking time by the number of other searches waiting. With an (almost)
// empty queue every bot keeps its full time.
const timeScaleFor = (waiting) => (waiting <= 1 ? 1 : waiting <= 4 ? 0.5 : 0.25);

export class AiPool {
  constructor(size, spawn = () => new Worker(WORKER_URL)) {
    this.size = size;
    this.spawn = spawn;
    this.workers = [];
    this.queue = [];
    this.nextId = 1;
    this.served = new Map(); // owner → turn number of its latest search
    this.turn = 0;
  }

  _spawn() {
    const w = this.spawn();
    w.unref(); // never keep the process alive on shutdown
    const slot = { worker: w, job: null };
    w.on('message', (msg) => {
      const job = slot.job;
      if (!job || job.id !== msg.id) return;
      clearTimeout(job.timer);
      slot.job = null;
      if (msg.error) job.reject(new Error(msg.error));
      else job.resolve(msg.move);
      this._drain();
    });
    w.on('error', (err) => this._fail(slot, err));
    w.on('exit', () => this._fail(slot, new Error('worker exited')));
    this.workers.push(slot);
    return slot;
  }

  // The worker is gone (or about to be): never give it another job.
  _fail(slot, err) {
    this.workers = this.workers.filter((s) => s !== slot);
    const job = slot.job;
    slot.job = null;
    if (job) {
      clearTimeout(job.timer);
      job.reject(err);
    }
    this._drain();
  }

  // job: { gameId, state, seat, level, owner?, isStale? } → Promise<move>
  // Resolves with null when the answer is no longer needed.
  run(job, timeoutMs) {
    return new Promise((resolve, reject) => {
      this._dropStale();
      if (this.queue.length >= MAX_WAITING) return reject(new Error('ai queue full'));
      const id = this.nextId++;
      this.queue.push({ ...job, owner: job.owner ?? `job ${id}`, id, resolve, reject, timeoutMs });
      this._drain();
    });
  }

  _dropStale() {
    this.queue = this.queue.filter((job) => {
      if (!job.isStale?.()) return true;
      job.resolve(null);
      return false;
    });
  }

  // The next search: its owner has none running and waited the longest.
  _next() {
    const busy = new Set(this.workers.map((s) => s.job?.owner));
    let best = null;
    for (const job of this.queue) {
      if (busy.has(job.owner)) continue;
      if (!best || (this.served.get(job.owner) ?? 0) < (this.served.get(best.owner) ?? 0)) best = job;
    }
    return best;
  }

  _drain() {
    this._dropStale();
    while (this.queue.length) {
      const job = this._next();
      if (!job) return;
      let slot = this.workers.find((s) => !s.job);
      if (!slot && this.workers.length < this.size) slot = this._spawn();
      if (!slot) return;
      this.queue.splice(this.queue.indexOf(job), 1);
      this._forgetServed();
      this.served.set(job.owner, ++this.turn);
      slot.job = job;
      // A runaway search is killed; the caller falls back to a simple move.
      job.timer = setTimeout(() => {
        slot.worker.terminate();
        this._fail(slot, new Error('ai timeout'));
      }, job.timeoutMs);
      const { id, gameId, state, seat, level } = job;
      slot.worker.postMessage({ id, gameId, state, seat, level, timeScale: timeScaleFor(this.queue.length) });
    }
  }

  // Only owners with a waiting or running search need to be remembered.
  _forgetServed() {
    const active = new Set([...this.queue, ...this.workers.map((s) => s.job)].map((job) => job?.owner));
    for (const owner of this.served.keys()) if (!active.has(owner)) this.served.delete(owner);
  }

  terminate() {
    const slots = this.workers;
    this.workers = [];
    this.queue = [];
    for (const s of slots) {
      clearTimeout(s.job?.timer);
      s.worker.terminate();
    }
  }
}
