// A tiny stand-in for the DOM, just enough for h() and small UI components
// (public/js/controls-panel.js). Install with installFakeDom(); it returns
// a restore function.
class FakeNode extends EventTarget {
  constructor() {
    super();
    this.parentNode = null;
    this.childNodes = [];
  }
  replaceChildren(...nodes) {
    for (const c of this.childNodes) c.parentNode = null;
    this.childNodes = [];
    this.append(...nodes);
  }
  append(...nodes) {
    for (const n of nodes) {
      const node = typeof n === 'string' ? new FakeText(n) : n;
      node.parentNode = this;
      this.childNodes.push(node);
    }
  }
  contains(node) {
    for (let n = node; n; n = n.parentNode) if (n === this) return true;
    return false;
  }
  get textContent() {
    return this.childNodes.map((c) => c.textContent).join('');
  }
  set textContent(v) {
    this.childNodes = [new FakeText(String(v))];
  }
}

class FakeText extends FakeNode {
  constructor(text) {
    super();
    this.text = text;
  }
  get textContent() {
    return this.text;
  }
}

class FakeElement extends FakeNode {
  constructor(tag, doc) {
    super();
    this.tagName = tag.toUpperCase();
    this.doc = doc;
    this.attrs = new Map();
    this.dataset = {};
    this.className = '';
    this.tabIndex = -1;
    this.isContentEditable = false;
    const self = this;
    this.classList = {
      add: (c) => { if (!self.classList.contains(c)) self.className = `${self.className} ${c}`.trim(); },
      remove: (c) => { self.className = self.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
      contains: (c) => self.className.split(/\s+/).includes(c),
    };
  }
  setAttribute(k, v) {
    if (k === 'hidden') this.hidden = true;
    else if (k === 'class') this.className = String(v);
    else this.attrs.set(k, String(v));
  }
  getAttribute(k) {
    return this.attrs.has(k) ? this.attrs.get(k) : null;
  }
  focus() {
    this.doc.activeElement = this;
  }
  blur() {
    if (this.doc.activeElement === this) this.doc.activeElement = this.doc.body;
  }
  click() {
    this.dispatchEvent(new Event('click'));
  }
  remove() {
    const list = this.parentNode?.childNodes;
    const i = list ? list.indexOf(this) : -1;
    if (i >= 0) list.splice(i, 1);
    this.parentNode = null;
  }
  get children() {
    return this.childNodes.filter((c) => c instanceof FakeElement);
  }
  // Only plain tag names and .class selectors, comma separated.
  matches(selector) {
    return selector.split(',').map((s) => s.trim()).some((s) => (s.startsWith('.') ? this.classList.contains(s.slice(1)) : this.tagName === s.toUpperCase()));
  }
  closest(selector) {
    for (let n = this; n instanceof FakeElement; n = n.parentNode) if (n.matches(selector)) return n;
    return null;
  }
  // All descendants that match (same simple selectors as matches()).
  findAll(selector) {
    const out = [];
    const walk = (n) => {
      for (const c of n.childNodes) {
        if (c instanceof FakeElement) {
          if (c.matches(selector)) out.push(c);
          walk(c);
        }
      }
    };
    walk(this);
    return out;
  }
}

export function installFakeDom({ touch = false } = {}) {
  const store = new Map();
  const doc = new EventTarget();
  doc.createElement = (tag) => new FakeElement(tag, doc);
  doc.createElementNS = (ns, tag) => new FakeElement(tag, doc); // SVG icons and dot text
  doc.createTextNode = (text) => new FakeText(text);
  doc.body = new FakeElement('body', doc);
  doc.activeElement = doc.body;
  doc.pointerLockElement = null;
  const win = new EventTarget();
  win.matchMedia = (q) => ({ matches: touch && q.includes('coarse') });
  win.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const old = { document: globalThis.document, window: globalThis.window, Node: globalThis.Node };
  Object.assign(globalThis, { document: doc, window: win, Node: FakeNode });
  return {
    doc,
    win,
    store,
    // A keydown on window, with the given target (default: the body).
    key(props, target = doc.body) {
      const e = new Event('keydown', { cancelable: true });
      Object.defineProperty(e, 'target', { value: target });
      Object.assign(e, { key: '', code: '', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, repeat: false, ...props });
      win.dispatchEvent(e);
      return e;
    },
    restore() {
      Object.assign(globalThis, old);
    },
  };
}
