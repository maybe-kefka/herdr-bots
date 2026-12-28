// Minimal dependency-free DOM and browser environment for executing the packaged
// offline Board bundle against a real isolated Board HTTP/SSE server in Node.

const SVG_NS = "http://www.w3.org/2000/svg";
const XHTML_NS = "http://www.w3.org/1999/xhtml";

function camelToData(name) {
  return `data-${name.replace(/[A-Z]/g, char => `-${char.toLowerCase()}`)}`;
}

function dataToCamel(name) {
  return name.slice(5).replace(/-([a-z])/g, (_, char) => char.toUpperCase());
}

class MiniEvent {
  constructor(type, init = {}) {
    this.type = String(type);
    this.bubbles = Boolean(init.bubbles);
    this.cancelable = Boolean(init.cancelable);
    this.composed = Boolean(init.composed);
    this.defaultPrevented = false;
    this._stopped = false;
    this._stoppedImmediate = false;
    this.target = null;
    this.currentTarget = null;
    this.timeStamp = Date.now();
    for (const key of Object.keys(init)) {
      if (key === "bubbles" || key === "cancelable" || key === "composed") continue;
      this[key] = init[key];
    }
  }
  preventDefault() {
    if (this.cancelable) this.defaultPrevented = true;
  }
  stopPropagation() { this._stopped = true; }
  stopImmediatePropagation() { this._stopped = true; this._stoppedImmediate = true; }
}

class MiniCustomEvent extends MiniEvent {
  constructor(type, init = {}) {
    super(type, init);
    this.detail = init.detail ?? null;
  }
}

class MiniStyle {
  constructor() {
    this._props = new Map();
    this._cssText = "";
  }
  setProperty(name, value) {
    this._props.set(name, String(value));
    this._cssText = "";
  }
  getPropertyValue(name) {
    return this._props.get(name) ?? "";
  }
  removeProperty(name) {
    const value = this._props.get(name) ?? "";
    this._props.delete(name);
    return value;
  }
  get cssText() {
    if (this._cssText) return this._cssText;
    return [...this._props].map(([key, value]) => `${key}: ${value}`).join("; ");
  }
  set cssText(value) {
    this._cssText = String(value ?? "");
    this._props.clear();
    for (const part of this._cssText.split(";")) {
      const index = part.indexOf(":");
      if (index < 0) continue;
      const key = part.slice(0, index).trim();
      const valueText = part.slice(index + 1).trim();
      if (key) this._props.set(key, valueText);
    }
  }
}

function styleProxy(style) {
  return new Proxy(style, {
    get(target, prop, receiver) {
      if (typeof prop === "symbol") return Reflect.get(target, prop, receiver);
      if (prop in target) return Reflect.get(target, prop, receiver);
      return target._props.get(prop) ?? "";
    },
    set(target, prop, value, receiver) {
      if (typeof prop === "symbol") return Reflect.set(target, prop, value, receiver);
      if (prop in target) return Reflect.set(target, prop, value, receiver);
      target._props.set(prop, value == null ? "" : String(value));
      return true;
    },
  });
}

function classListFor(element) {
  const read = () => String(element.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
  const write = list => element.setAttribute("class", list.join(" "));
  return {
    add(...names) {
      const list = read();
      for (const name of names) if (name && !list.includes(name)) list.push(name);
      write(list);
    },
    remove(...names) {
      write(read().filter(name => !names.includes(name)));
    },
    toggle(name, force) {
      const list = read();
      const has = list.includes(name);
      const next = force === undefined ? !has : Boolean(force);
      if (next && !has) list.push(name);
      if (!next && has) write(list.filter(entry => entry !== name));
      return next;
    },
    contains(name) { return read().includes(name); },
    replace(oldName, newName) {
      const list = read();
      const index = list.indexOf(oldName);
      if (index >= 0) { list[index] = newName; write(list); return true; }
      return false;
    },
    get length() { return read().length; },
    get value() { return read().join(" "); },
    [Symbol.iterator]() { return read()[Symbol.iterator](); },
  };
}

function datasetProxy(element) {
  return new Proxy({}, {
    get(_, prop) {
      if (typeof prop !== "string") return undefined;
      const value = element.getAttribute(camelToData(prop));
      return value === null ? undefined : value;
    },
    set(_, prop, value) {
      if (typeof prop === "string") element.setAttribute(camelToData(prop), String(value));
      return true;
    },
    has(_, prop) { return typeof prop === "string" && element.hasAttribute(camelToData(prop)); },
    deleteProperty(_, prop) {
      if (typeof prop === "string") element.removeAttribute(camelToData(prop));
      return true;
    },
    ownKeys() {
      return [...element._attributes.keys()].filter(name => name.startsWith("data-")).map(dataToCamel);
    },
    getOwnPropertyDescriptor(_, prop) {
      if (typeof prop === "string" && element.hasAttribute(camelToData(prop))) {
        return { value: element.getAttribute(camelToData(prop)), enumerable: true, configurable: true };
      }
      return undefined;
    },
  });
}

class MiniNode {
  constructor(nodeType, ownerDocument) {
    this.nodeType = nodeType;
    this.ownerDocument = ownerDocument;
    this.parentNode = null;
    this.childNodes = [];
    this._listeners = new Map();
  }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] ?? null; }
  get children() { return this.childNodes.filter(node => node.nodeType === 1); }
  get nextSibling() {
    if (!this.parentNode) return null;
    const index = this.parentNode.childNodes.indexOf(this);
    return index >= 0 ? this.parentNode.childNodes[index + 1] ?? null : null;
  }
  get previousSibling() {
    if (!this.parentNode) return null;
    const index = this.parentNode.childNodes.indexOf(this);
    return index > 0 ? this.parentNode.childNodes[index - 1] ?? null : null;
  }
  get parentWindow() { return this.ownerDocument?.defaultView ?? null; }
  appendChild(node) {
    return this.insertBefore(node, null);
  }
  insertBefore(node, reference) {
    if (!node) return node;
    if (node.nodeType === 11) {
      for (const child of [...node.childNodes]) this.insertBefore(child, reference);
      return node;
    }
    if (node.parentNode) node.parentNode.removeChild(node);
    node.parentNode = this;
    if (reference === null || reference === undefined) {
      this.childNodes.push(node);
    } else {
      const index = this.childNodes.indexOf(reference);
      if (index < 0) this.childNodes.push(node);
      else this.childNodes.splice(index, 0, node);
    }
    this.ownerDocument?._markMutation?.();
    return node;
  }
  removeChild(node) {
    const index = this.childNodes.indexOf(node);
    if (index < 0) return node;
    this.childNodes.splice(index, 1);
    node.parentNode = null;
    this.ownerDocument?._markMutation?.();
    return node;
  }
  replaceChild(next, old) {
    this.insertBefore(next, old);
    this.removeChild(old);
    return old;
  }
  remove() {
    if (this.parentNode) this.parentNode.removeChild(this);
  }
  append(...nodes) {
    for (const node of nodes) {
      if (typeof node === "string") this.appendChild(new MiniText(node, this.ownerDocument));
      else if (node) this.appendChild(node);
    }
  }
  prepend(...nodes) {
    const first = this.firstChild;
    for (const node of nodes) {
      if (typeof node === "string") this.insertBefore(new MiniText(node, this.ownerDocument), first);
      else if (node) this.insertBefore(node, first);
    }
  }
  replaceChildren(...nodes) {
    for (const child of [...this.childNodes]) this.removeChild(child);
    this.append(...nodes);
  }
  contains(node) {
    for (let current = node; current; current = current.parentNode) {
      if (current === this) return true;
    }
    return false;
  }
  addEventListener(type, listener, options) {
    if (typeof listener !== "function") return;
    const capture = typeof options === "boolean" ? options : Boolean(options?.capture);
    const key = String(type);
    const entries = this._listeners.get(key) ?? [];
    if (!entries.some(entry => entry.listener === listener && entry.capture === capture)) {
      entries.push({ listener, capture });
      this._listeners.set(key, entries);
    }
  }
  removeEventListener(type, listener, options) {
    const capture = typeof options === "boolean" ? options : Boolean(options?.capture);
    const entries = this._listeners.get(String(type));
    if (!entries) return;
    const next = entries.filter(entry => !(entry.listener === listener && entry.capture === capture));
    if (next.length) this._listeners.set(String(type), next);
    else this._listeners.delete(String(type));
  }
  dispatchEvent(event) {
    return dispatchEvent(this, event);
  }
  get textContent() {
    let out = "";
    for (const child of this.childNodes) out += child.textContent ?? "";
    return out;
  }
  set textContent(value) {
    for (const child of [...this.childNodes]) this.removeChild(child);
    const text = value == null ? "" : String(value);
    if (text) this.appendChild(new MiniText(text, this.ownerDocument));
  }
}

class MiniText extends MiniNode {
  constructor(data, ownerDocument) {
    super(3, ownerDocument);
    this.data = String(data ?? "");
  }
  get nodeValue() { return this.data; }
  set nodeValue(value) { this.data = String(value ?? ""); }
  get textContent() { return this.data; }
  set textContent(value) { this.data = String(value ?? ""); }
  get length() { return this.data.length; }
}

class MiniComment extends MiniNode {
  constructor(data, ownerDocument) {
    super(8, ownerDocument);
    this.data = String(data ?? "");
  }
  get nodeValue() { return this.data; }
  set nodeValue(value) { this.data = String(value ?? ""); }
}

class MiniDocumentFragment extends MiniNode {
  constructor(ownerDocument) { super(11, ownerDocument); }
}

const liveElements = new Set();

function matchesCompound(element, compound) {
  if (!compound || compound === "*") return true;
  let rest = compound;
  const tagMatch = /^[A-Za-z][A-Za-z0-9-]*/.exec(rest);
  if (tagMatch) {
    if (element.localName !== tagMatch[0].toLowerCase()) return false;
    rest = rest.slice(tagMatch[0].length);
  }
  for (;;) {
    if (!rest) return true;
    if (rest[0] === "#") {
      const match = /^#([A-Za-z0-9_-]+)/.exec(rest);
      if (!match || element.id !== match[1]) return false;
      rest = rest.slice(match[0].length);
    } else if (rest[0] === ".") {
      const match = /^\.([A-Za-z0-9_-]+)/.exec(rest);
      if (!match || !element.classList.contains(match[1])) return false;
      rest = rest.slice(match[0].length);
    } else if (rest[0] === "[") {
      const match = /^\[([A-Za-z0-9_:.-]+)(?:(\*?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/.exec(rest);
      if (!match) return false;
      const name = match[1].toLowerCase();
      const op = match[2];
      const expected = match[3] ?? match[4] ?? match[5];
      if (!element.hasAttribute(name)) return false;
      if (op) {
        const actual = element.getAttribute(name);
        if (op === "=" && actual !== expected) return false;
        if (op === "*=" && !actual.includes(expected)) return false;
      }
      rest = rest.slice(match[0].length);
    } else {
      return false;
    }
  }
}

function splitSelectorParts(selector, delimiter) {
  const parts = [];
  let current = "";
  let depth = 0;
  let quote = null;
  for (const char of selector) {
    if (quote) {
      current += char;
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") { quote = char; current += char; continue; }
    if (char === "[") depth += 1;
    if (char === "]") depth = Math.max(0, depth - 1);
    const isDelimiter = delimiter === "comma" ? char === "," : /\s/.test(char);
    if (isDelimiter && depth === 0 && quote === null) {
      if (current) parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  if (current) parts.push(current);
  return parts;
}

function matchesSelector(element, selector) {
  const groups = splitSelectorParts(selector, "comma").map(part => part.trim()).filter(Boolean);
  for (const group of groups) {
    const parts = splitSelectorParts(group, "space").filter(Boolean);
    let index = parts.length - 1;
    if (!matchesCompound(element, parts[index])) continue;
    index -= 1;
    let current = element.parentElement;
    while (index >= 0) {
      if (!current) break;
      if (matchesCompound(current, parts[index])) index -= 1;
      current = current.parentElement;
    }
    if (index < 0) return true;
  }
  return false;
}

function walkElements(root, visit) {
  for (const child of root.childNodes) {
    if (child.nodeType === 1) {
      if (visit(child) === false) return false;
      if (walkElements(child, visit) === false) return false;
    }
  }
  return true;
}

class MiniElement extends MiniNode {
  constructor(tag, ownerDocument, namespaceURI = XHTML_NS) {
    super(1, ownerDocument);
    this.namespaceURI = namespaceURI;
    this.localName = String(tag).toLowerCase();
    this.tagName = String(tag).toUpperCase();
    this._attributes = new Map();
    this.style = styleProxy(new MiniStyle());
    this.classList = classListFor(this);
    this.dataset = datasetProxy(this);
    this._value = "";
    this._checked = false;
    this._selected = false;
    this.scrollTop = 0;
    this.scrollLeft = 0;
    this.scrollHeight = 0;
    this.scrollWidth = 0;
    this.clientWidth = 800;
    this.clientHeight = 600;
    this.offsetWidth = 0;
    this.offsetHeight = 0;
    this._rect = null;
    liveElements.add(this);
  }
  get id() { return this.getAttribute("id") ?? ""; }
  set id(value) { this.setAttribute("id", value); }
  get className() { return this.getAttribute("class") ?? ""; }
  set className(value) { this.setAttribute("class", value); }
  get title() { return this.getAttribute("title") ?? ""; }
  set title(value) { this.setAttribute("title", value); }
  get type() { return this.getAttribute("type") ?? ""; }
  set type(value) { this.setAttribute("type", value); }
  get placeholder() { return this.getAttribute("placeholder") ?? ""; }
  set placeholder(value) { this.setAttribute("placeholder", value); }
  get href() { return this.getAttribute("href") ?? ""; }
  set href(value) { this.setAttribute("href", value); }
  get src() { return this.getAttribute("src") ?? ""; }
  set src(value) { this.setAttribute("src", value); }
  get disabled() { return this.hasAttribute("disabled"); }
  set disabled(value) { if (value) this.setAttribute("disabled", ""); else this.removeAttribute("disabled"); }
  get contentEditable() { return this.getAttribute("contenteditable") ?? "inherit"; }
  set contentEditable(value) { this.setAttribute("contenteditable", value); }
  get value() { return this._value; }
  set value(value) { this._value = value == null ? "" : String(value); }
  get checked() { return this._checked; }
  set checked(value) { this._checked = Boolean(value); }
  get selected() { return this._selected; }
  set selected(value) { this._selected = Boolean(value); }
  get attributes() {
    return [...this._attributes].map(([name, value]) => ({ name, value }));
  }
  getAttribute(name) {
    const key = String(name).toLowerCase();
    return this._attributes.has(key) ? this._attributes.get(key) : null;
  }
  setAttribute(name, value) {
    const key = String(name).toLowerCase();
    this._attributes.set(key, String(value));
    if (key === "style") this.style.cssText = String(value);
  }
  removeAttribute(name) { this._attributes.delete(String(name).toLowerCase()); }
  hasAttribute(name) { return this._attributes.has(String(name).toLowerCase()); }
  getAttributeNames() { return [...this._attributes.keys()]; }
  querySelector(selector) {
    let found = null;
    walkElements(this, element => {
      if (matchesSelector(element, selector)) { found = element; return false; }
      return true;
    });
    return found;
  }
  querySelectorAll(selector) {
    const found = [];
    walkElements(this, element => {
      if (matchesSelector(element, selector)) found.push(element);
      return true;
    });
    return found;
  }
  matches(selector) { return matchesSelector(this, selector); }
  closest(selector) {
    for (let current = this; current && current.nodeType === 1; current = current.parentNode) {
      if (matchesSelector(current, selector)) return current;
    }
    return null;
  }
  getBoundingClientRect() {
    if (this._rect) return { ...this._rect };
    return {
      left: 0, top: 0, right: this.clientWidth, bottom: this.clientHeight,
      width: this.clientWidth, height: this.clientHeight, x: 0, y: 0,
    };
  }
  getContext() {
    const canvas = this;
    return {
      canvas,
      font: "13px monospace",
      textBaseline: "alphabetic",
      fillStyle: "#000",
      strokeStyle: "#000",
      lineWidth: 1,
      measureText(text) {
        const size = Number.parseFloat(/^(\d+(?:\.\d+)?)px/.exec(canvas._font ?? "13px")?.[1] ?? "13");
        const width = String(text).length * size * 0.6;
        return {
          width,
          actualBoundingBoxAscent: size * 0.8,
          actualBoundingBoxDescent: size * 0.2,
          fontBoundingBoxAscent: size * 0.8,
          fontBoundingBoxDescent: size * 0.2,
        };
      },
      fillRect() {},
      clearRect() {},
      strokeRect() {},
      fillText() {},
      strokeText() {},
      save() {},
      restore() {},
      scale() {},
      translate() {},
      transform() {},
      setTransform() {},
      beginPath() {},
      closePath() {},
      rect() {},
      clip() {},
      fill() {},
      stroke() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      drawImage() {},
      getImageData() { return { data: new Uint8ClampedArray(4), width: 1, height: 1 }; },
      putImageData() {},
      createLinearGradient() { return { addColorStop() {} }; },
    };
  }
  focus() {
    if (this.ownerDocument) this.ownerDocument.activeElement = this;
  }
  blur() {
    if (this.ownerDocument && this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = this.ownerDocument.body;
  }
  click() {
    const event = new MiniEvent("click", { bubbles: true, cancelable: true, clientX: 0, clientY: 0 });
    this.dispatchEvent(event);
  }
  scrollIntoView() {}
  get offsetParent() { return this.parentElement; }
}

class MiniHTMLDivElement extends MiniElement {}
class MiniHTMLSpanElement extends MiniElement {}
class MiniHTMLTextAreaElement extends MiniElement {}
class MiniHTMLInputElement extends MiniElement {}
class MiniHTMLButtonElement extends MiniElement {}
class MiniHTMLCanvasElement extends MiniElement {
  constructor(tag, ownerDocument, namespaceURI) {
    super(tag, ownerDocument, namespaceURI);
    this.width = 300;
    this.height = 150;
  }
}
class MiniHTMLAnchorElement extends MiniElement {}
class MiniHTMLStyleElement extends MiniElement {}
class MiniSVGElement extends MiniElement {}

class MiniDocument extends MiniNode {
  constructor() {
    super(9, null);
    this.ownerDocument = this;
    this.defaultView = null;
    this.documentElement = new MiniElement("html", this);
    this.head = new MiniElement("head", this);
    this.body = new MiniElement("body", this);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
    this.appendChild(this.documentElement);
    this.activeElement = this.body;
    this.readyState = "complete";
    this.fonts = { ready: Promise.resolve(), status: "loaded", addEventListener() {}, removeEventListener() {} };
    this._mutationObservers = new Set();
  }
  getElementById(id) {
    const target = String(id);
    let found = null;
    walkElements(this, element => {
      if (element.getAttribute("id") === target) { found = element; return false; }
      return true;
    });
    return found;
  }
  createElement(tag) {
    const name = String(tag).toLowerCase();
    const ElementClass = {
      div: MiniHTMLDivElement,
      span: MiniHTMLSpanElement,
      textarea: MiniHTMLTextAreaElement,
      input: MiniHTMLInputElement,
      button: MiniHTMLButtonElement,
      canvas: MiniHTMLCanvasElement,
      a: MiniHTMLAnchorElement,
      style: MiniHTMLStyleElement,
    }[name] ?? MiniElement;
    return new ElementClass(name, this, XHTML_NS);
  }
  createElementNS(namespaceURI, tag) {
    const name = String(tag);
    if (String(namespaceURI) === SVG_NS || /svg/i.test(String(namespaceURI))) {
      return new MiniSVGElement(name, this, String(namespaceURI || SVG_NS));
    }
    return new MiniElement(name, this, String(namespaceURI || XHTML_NS));
  }
  createTextNode(data) { return new MiniText(data, this); }
  createComment(data) { return new MiniComment(data, this); }
  createDocumentFragment() { return new MiniDocumentFragment(this); }
  querySelector(selector) {
    let found = null;
    walkElements(this, element => {
      if (matchesSelector(element, selector)) { found = element; return false; }
      return true;
    });
    return found;
  }
  querySelectorAll(selector) {
    const found = [];
    walkElements(this, element => {
      if (matchesSelector(element, selector)) found.push(element);
      return true;
    });
    return found;
  }
  getElementsByTagName(tag) {
    const name = String(tag).toLowerCase();
    const found = [];
    walkElements(this, element => {
      if (name === "*" || element.localName === name) found.push(element);
      return true;
    });
    return found;
  }
  getElementsByClassName(name) { return this.querySelectorAll(`.${name}`); }
  execCommand() { return false; }
  getSelection() { return null; }
  _markMutation() {
    for (const observer of this._mutationObservers ?? []) observer._notify();
  }
}

function listenerCapture(entry) { return entry.capture; }

function dispatchEvent(target, event) {
  if (!event || typeof event !== "object") throw new TypeError("event required");
  if (!event.target) event.target = target;
  const path = [];
  let node = target;
  while (node) {
    path.push(node);
    if (node === target.ownerDocument || node.nodeType === 9) {
      const view = node.defaultView ?? node.parentWindow;
      if (view) path.push(view);
      break;
    }
    node = node.parentNode ?? null;
  }
  const capturePath = [...path].reverse();
  const invoke = (current, phase) => {
    const entries = current?._listeners?.get(String(event.type));
    if (!entries) return;
    event.currentTarget = current;
    for (const entry of [...entries]) {
      if (event._stoppedImmediate) break;
      if (phase === "capture" && !entry.capture) continue;
      if (phase === "bubble" && entry.capture) continue;
      entry.listener.call(current, event);
    }
  };
  for (const current of capturePath) {
    if (event._stopped) break;
    if (current === target) break;
    invoke(current, "capture");
  }
  if (!event._stopped) {
    if (target?._listeners) {
      event.currentTarget = target;
      for (const phase of ["capture", "bubble"]) {
        const entries = target._listeners.get(String(event.type));
        if (!entries) continue;
        for (const entry of [...entries]) {
          if (event._stoppedImmediate) break;
          if (phase === "capture" && !entry.capture) continue;
          if (phase === "bubble" && entry.capture) continue;
          entry.listener.call(target, event);
        }
      }
    }
  }
  if (!event._stopped && event.bubbles) {
    for (const current of path.slice(1)) {
      if (event._stopped) break;
      if (current === target) continue;
      invoke(current, "bubble");
    }
  }
  event.currentTarget = null;
  return !event.defaultPrevented;
}

function trackedTimers() {
  const timeouts = new Set();
  const intervals = new Set();
  return {
    setTimeout(fn, ms, ...args) {
      const handle = setTimeout(() => { timeouts.delete(handle); fn(...args); }, ms);
      timeouts.add(handle);
      return handle;
    },
    clearTimeout(handle) { timeouts.delete(handle); clearTimeout(handle); },
    setInterval(fn, ms, ...args) {
      const handle = setInterval(fn, ms, ...args);
      intervals.add(handle);
      return handle;
    },
    clearInterval(handle) { intervals.delete(handle); clearInterval(handle); },
    clearAll() {
      for (const handle of timeouts) clearTimeout(handle);
      for (const handle of intervals) clearInterval(handle);
      timeouts.clear();
      intervals.clear();
    },
  };
}

class BrowserEventSource {
  constructor(url, env, staticHeaders) {
    this.url = String(url);
    this._env = env;
    this._headers = staticHeaders;
    this.readyState = 0;
    this.onopen = null;
    this.onerror = null;
    this.onmessage = null;
    this._listeners = new Map();
    this._closed = false;
    this._abort = null;
    this._start();
  }
  addEventListener(type, listener) {
    const key = String(type);
    const list = this._listeners.get(key) ?? [];
    if (!list.includes(listener)) list.push(listener);
    this._listeners.set(key, list);
  }
  removeEventListener(type, listener) {
    const list = this._listeners.get(String(type));
    if (!list) return;
    this._listeners.set(String(type), list.filter(entry => entry !== listener));
  }
  _emit(type, data) {
    const event = new MiniEvent(type, { data });
    this._env.sseEvents?.push({ type, data });
    if (type === "open" && typeof this.onopen === "function") this.onopen(event);
    if (type === "error" && typeof this.onerror === "function") this.onerror(event);
    if (type === "message" && typeof this.onmessage === "function") this.onmessage(event);
    for (const listener of [...(this._listeners.get(type) ?? [])]) listener.call(this, event);
  }
  async _run() {
    try {
      const response = await this._env.fetch(this.url, { headers: this._headers, signal: this._abort.signal });
      if (!response.ok || !response.body) throw new Error(`EventSource HTTP ${response.status}`);
      this.readyState = 1;
      this._emit("open", null);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let index;
        while ((index = buffer.indexOf("\n\n")) >= 0) {
          const block = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          let eventName = "message";
          const dataLines = [];
          for (const line of block.split(/\r?\n/)) {
            if (line.startsWith(":")) continue;
            if (line.startsWith("event:")) eventName = line.slice(6).trim();
            else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
          }
          if (!dataLines.length) continue;
          this._emit(eventName, dataLines.join("\n"));
        }
      }
    } catch {
      // connection error or abort
    }
    if (this._closed) return;
    this.readyState = 0;
    this._emit("error", null);
    this._env.scheduleReconnect(() => { if (!this._closed) this._start(); });
  }
  _start() {
    if (this._closed) return;
    this.readyState = 0;
    this._abort = new AbortController();
    void this._run();
  }
  close() {
    this._closed = true;
    this.readyState = 2;
    try { this._abort?.abort(); } catch { /* already aborted */ }
  }
}

function classTokensOf(element) {
  return String(element?.getAttribute?.("class") ?? "").split(/\s+/).filter(Boolean);
}

function parseCssLength(raw, vw) {
  const text = String(raw).replace(/\s+/g, "");
  let index = 0;
  const number = () => {
    const match = /^\d+(?:\.\d+)?/.exec(text.slice(index));
    if (!match) throw new Error(`unsupported css length ${text}`);
    index += match[0].length;
    const value = Number(match[0]);
    if (text.startsWith("vw", index)) { index += 2; return value * vw / 100; }
    if (text.startsWith("px", index)) { index += 2; return value; }
    return value;
  };
  const factor = () => {
    if (text[index] === "(") {
      index += 1;
      const value = expr();
      if (text[index] === ")") index += 1;
      return value;
    }
    if (text.startsWith("min(", index)) {
      index += 4;
      const args = [expr()];
      while (text[index] === ",") { index += 1; args.push(expr()); }
      if (text[index] === ")") index += 1;
      return Math.min(...args);
    }
    if (text.startsWith("calc(", index)) {
      index += 5;
      const value = expr();
      if (text[index] === ")") index += 1;
      return value;
    }
    return number();
  };
  const term = () => {
    let value = factor();
    for (;;) {
      if (text[index] === "*") { index += 1; value *= factor(); }
      else if (text[index] === "/") { index += 1; value /= factor(); }
      else return value;
    }
  };
  const expr = () => {
    let value = term();
    for (;;) {
      if (text[index] === "+") { index += 1; value += term(); }
      else if (text[index] === "-") { index += 1; value -= term(); }
      else return value;
    }
  };
  return expr();
}

function responsiveWidthToken(tokens, vw) {
  let base = null;
  let chosen = null;
  let chosenBound = -1;
  for (const token of tokens) {
    const match = /^(?:(max|min)-\[(\d+)px\]:)?w-(.+)$/.exec(token);
    if (!match) continue;
    const kind = match[1];
    const bound = Number(match[2]);
    const rawValue = match[3];
    let value = null;
    if (rawValue === "screen") value = vw;
    else if (rawValue.startsWith("[") && rawValue.endsWith("]")) {
      try { value = parseCssLength(rawValue.slice(1, -1), vw); } catch { value = null; }
    }
    if (value === null) continue;
    if (!kind) base = value;
    else if (kind === "max" && vw <= bound && bound >= chosenBound) { chosen = value; chosenBound = bound; }
    else if (kind === "min" && vw >= bound && bound >= chosenBound) { chosen = value; chosenBound = bound; }
  }
  return chosen ?? base;
}

function fixedOverlayBox(element, vw, vh) {
  const tokens = classTokensOf(element);
  if (!tokens.includes("fixed")) return null;
  let zIndex = 0;
  for (const token of tokens) {
    const match = /^z-\[(\d+)\]$/.exec(token) ?? /^z-(\d+)$/.exec(token);
    if (match) zIndex = Number(match[1]);
  }
  if (tokens.includes("inset-0")) {
    return { element, zIndex, left: 0, top: 0, right: vw, bottom: vh, width: vw, height: vh };
  }
  const width = responsiveWidthToken(tokens, vw);
  if (width === null) return null;
  const height = vh;
  if (tokens.includes("right-0")) {
    return { element, zIndex, left: vw - width, top: 0, right: vw, bottom: height, width, height };
  }
  return null;
}

function gridColumnWidth(element, vw, fallback) {
  const tokens = classTokensOf(element);
  let base = null;
  let chosen = null;
  let chosenBound = -1;
  for (const token of tokens) {
    const match = /^(?:(max|min)-\[(\d+)px\]:)?grid-cols-\[(\d+(?:\.\d+)?)px/.exec(token);
    if (!match) continue;
    const kind = match[1];
    const bound = Number(match[2]);
    const value = Number(match[3]);
    if (!kind) base = value;
    else if (kind === "max" && vw <= bound && bound >= chosenBound) { chosen = value; chosenBound = bound; }
    else if (kind === "min" && vw >= bound && bound >= chosenBound) { chosen = value; chosenBound = bound; }
  }
  return chosen ?? base ?? fallback;
}

function filesTreeGeometry(doc, vw, vh) {
  const section = doc.querySelector('section[aria-label="工作区文件树"]');
  if (!section) return null;
  if (vw <= 820) {
    return { section, tree: { left: 0, top: 0, right: vw, bottom: vh, width: vw, height: vh } };
  }
  const sidebar = doc.querySelector('aside[aria-label="导航与工作区"]');
  const root = sidebar?.parentElement ?? null;
  const sidebarWidth = gridColumnWidth(root, vw, 214);
  const treeWidth = gridColumnWidth(section.parentElement, vw, 320);
  const top = 150;
  return {
    section,
    tree: { left: sidebarWidth, top, right: sidebarWidth + treeWidth, bottom: vh, width: treeWidth, height: Math.max(0, vh - top) },
  };
}

export function createBrowserEnv({ baseUrl, token, appJs, html = "", storage: providedStorage, beforeRequest, viewportWidth = 1280, viewportHeight = 800 }) {
  const doc = new MiniDocument();
  const timers = trackedTimers();
  const sources = new Set();
  const storage = providedStorage ?? new Map();
  const requests = [];
  const localStorage = {
    get length() { return storage.size; },
    key(index) { return [...storage.keys()][index] ?? null; },
    getItem(key) { return storage.has(String(key)) ? storage.get(String(key)) : null; },
    setItem(key, value) { storage.set(String(key), String(value)); },
    removeItem(key) { storage.delete(String(key)); },
    clear() { storage.clear(); },
  };
  const sessionStorage = {
    getItem() { return null; }, setItem() {}, removeItem() {}, clear() {}, key() { return null; }, length: 0,
  };
  const resolvedBase = new URL(baseUrl);
  const historyStack = [{ state: null, url: "/" }];
  const location = {
    href: `${resolvedBase.origin}/`,
    origin: resolvedBase.origin,
    protocol: resolvedBase.protocol,
    host: resolvedBase.host,
    hostname: resolvedBase.hostname,
    port: resolvedBase.port,
    pathname: "/",
    search: "",
    hash: "",
    assign() {},
    reload() {},
    replace() {},
  };
  const changeHash = next => {
    const value = String(next ?? "");
    const hash = value.startsWith("#") ? value : `#${value}`;
    if (location.hash === hash) return;
    location.hash = hash;
    location.href = `${location.origin}${location.pathname}${location.search}${location.hash}`;
    windowObject.dispatchEvent(new MiniEvent("hashchange", { bubbles: false }));
  };
  const windowObject = {
    _listeners: new Map(),
    document: doc,
    localStorage,
    sessionStorage,
    navigator: {
      userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) MiniDom/1.0",
      language: "zh-CN",
      languages: ["zh-CN", "en"],
      platform: "Linux x86_64",
      maxTouchPoints: 0,
      clipboard: { writeText: async () => {} },
    },
    location,
    history: {
      length: 1,
      state: null,
      replaceState(state, _title, url) {
        historyStack.push({ state, url });
        if (typeof url === "string") {
          const parsed = new URL(url, resolvedBase.origin);
          location.pathname = parsed.pathname;
          location.search = parsed.search;
          location.hash = parsed.hash;
          location.href = parsed.href;
        }
      },
      pushState(state, _title, url) {
        historyStack.push({ state, url });
        if (typeof url === "string") {
          const parsed = new URL(url, resolvedBase.origin);
          location.pathname = parsed.pathname;
          location.search = parsed.search;
          location.hash = parsed.hash;
          location.href = parsed.href;
        }
      },
      back() {}, forward() {}, go() {},
    },
    innerWidth: viewportWidth,
    innerHeight: viewportHeight,
    outerWidth: viewportWidth,
    outerHeight: viewportHeight,
    devicePixelRatio: 1,
    isSecureContext: true,
    scrollX: 0,
    scrollY: 0,
    performance: { now: () => performance.now() },
    addEventListener: MiniNode.prototype.addEventListener,
    removeEventListener: MiniNode.prototype.removeEventListener,
    dispatchEvent(event) {
      return dispatchEvent(this, event);
    },
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    setInterval: timers.setInterval,
    clearInterval: timers.clearInterval,
    requestAnimationFrame(callback) {
      return timers.setTimeout(() => callback(performance.now()), 0);
    },
    cancelAnimationFrame(handle) { timers.clearTimeout(handle); },
    requestIdleCallback(callback) {
      return timers.setTimeout(() => callback({ didTimeout: false, timeRemaining: () => 50 }), 0);
    },
    cancelIdleCallback(handle) { timers.clearTimeout(handle); },
    getComputedStyle(element) {
      const read = name => element?.style?.getPropertyValue(name) ?? "";
      return {
        getPropertyValue(name) {
          if (name === "width") return read("width") || `${element?.clientWidth ?? 800}px`;
          if (name === "height") return read("height") || `${element?.clientHeight ?? 600}px`;
          if (name === "font-size") return read("font-size") || "13px";
          if (name === "font-family") return read("font-family") || "monospace";
          if (name === "line-height") return read("line-height") || "normal";
          return read(name);
        },
        width: `${element?.clientWidth ?? 800}px`,
        height: `${element?.clientHeight ?? 600}px`,
        fontSize: "13px",
        fontFamily: "monospace",
        lineHeight: "normal",
        backgroundColor: "transparent",
        color: "#000",
      };
    },
    matchMedia(query) {
      return {
        media: String(query),
        matches: false,
        onchange: null,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
      };
    },
    atob(value) { return Buffer.from(String(value), "base64").toString("binary"); },
    btoa(value) { return Buffer.from(String(value), "binary").toString("base64"); },
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    AbortController,
    AbortSignal,
    Headers,
    Blob,
  };
  windowObject.window = windowObject;
  windowObject.self = windowObject;
  windowObject.globalThis = windowObject;
  doc.defaultView = windowObject;

  const baseHeaders = { Authorization: `Bearer ${token}` };
  const env = {
    window: windowObject,
    document: doc,
    localStorage,
    location,
    requests,
    sseEvents: [],
    timers,
    storage,
    _reconnectDelay: 25,
  };
  const resolvedFetch = async (input, init = {}) => {
    const raw = typeof input === "string" ? input : String(input?.url ?? input);
    const url = new URL(raw, resolvedBase).toString();
    const headers = new Headers(init.headers ?? {});
    if (!headers.has("Authorization")) headers.set("Authorization", baseHeaders.Authorization);
    const method = String(init.method ?? "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      if (!headers.has("Origin")) headers.set("Origin", resolvedBase.origin);
      if (!headers.has("Sec-Fetch-Site")) headers.set("Sec-Fetch-Site", "same-origin");
    }
    let parsedBody = null;
    if (typeof init.body === "string") {
      try { parsedBody = JSON.parse(init.body); } catch { parsedBody = init.body; }
    }
    if (beforeRequest) await beforeRequest({ url, method, body: parsedBody });
    const response = await fetch(url, { ...init, headers });
    requests.push({
      method, url, body: parsedBody,
      headerRecord: Object.fromEntries(headers.entries()),
      status: response.status,
      etag: response.headers.get("etag"),
    });
    return response;
  };
  env.fetch = resolvedFetch;
  env.scheduleReconnect = callback => {
    timers.setTimeout(callback, env._reconnectDelay);
  };
  env.setReconnectDelay = ms => { env._reconnectDelay = Math.max(0, Number(ms) || 0); };
  env.dropConnections = () => {
    for (const source of [...sources]) {
      if (source._closed) continue;
      try { source._abort?.abort(); } catch { /* already aborted */ }
    }
  };

  class EnvEventSource extends BrowserEventSource {
    constructor(url) {
      super(url, env, baseHeaders);
      sources.add(this);
    }
    close() {
      super.close();
      sources.delete(this);
    }
  }
  env.EventSource = EnvEventSource;

  class MiniResizeObserver {
    constructor(callback) {
      this._callback = callback;
      this._targets = new Set();
    }
    observe(target) {
      this._targets.add(target);
      timers.setTimeout(() => {
        if (!this._targets.has(target)) return;
        this._callback([{ target, contentRect: target.getBoundingClientRect() }], this);
      }, 0);
    }
    unobserve(target) { this._targets.delete(target); }
    disconnect() { this._targets.clear(); }
  }
  class MiniMutationObserver {
    constructor(callback) { this._callback = callback; }
    observe() { doc._mutationObservers.add(this); }
    disconnect() { doc._mutationObservers.delete(this); }
    takeRecords() { return []; }
    _notify() {
      try { this._callback([], this); } catch { /* ignore */ }
    }
  }
  env.ResizeObserver = MiniResizeObserver;
  env.MutationObserver = MiniMutationObserver;

  const root = doc.createElement("div");
  root.setAttribute("id", "app-root");
  doc.body.appendChild(root);
  env.root = root;
  if (html) {
    // Keep index.html available for assertions; the app mounts into #app-root.
    env.html = html;
  }

  const globals = {
    window: windowObject,
    self: windowObject,
    document: doc,
    localStorage,
    sessionStorage,
    navigator: windowObject.navigator,
    location,
    history: windowObject.history,
    performance: windowObject.performance,
    EventSource: EnvEventSource,
    fetch: resolvedFetch,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    setInterval: timers.setInterval,
    clearInterval: timers.clearInterval,
    requestAnimationFrame: windowObject.requestAnimationFrame,
    cancelAnimationFrame: windowObject.cancelAnimationFrame,
    requestIdleCallback: windowObject.requestIdleCallback,
    cancelIdleCallback: windowObject.cancelIdleCallback,
    queueMicrotask,
    getComputedStyle: windowObject.getComputedStyle,
    matchMedia: windowObject.matchMedia,
    ResizeObserver: MiniResizeObserver,
    MutationObserver: MiniMutationObserver,
    Event: MiniEvent,
    CustomEvent: MiniCustomEvent,
    MouseEvent: MiniEvent,
    KeyboardEvent: MiniEvent,
    PointerEvent: MiniEvent,
    DragEvent: MiniEvent,
    Node: MiniNode,
    Text: MiniText,
    Element: MiniElement,
    HTMLElement: MiniElement,
    SVGElement: MiniSVGElement,
    HTMLDivElement: MiniHTMLDivElement,
    HTMLSpanElement: MiniHTMLSpanElement,
    HTMLTextAreaElement: MiniHTMLTextAreaElement,
    HTMLInputElement: MiniHTMLInputElement,
    HTMLButtonElement: MiniHTMLButtonElement,
    HTMLCanvasElement: MiniHTMLCanvasElement,
    HTMLAnchorElement: MiniHTMLAnchorElement,
    HTMLStyleElement: MiniHTMLStyleElement,
    Document: MiniDocument,
    DocumentFragment: MiniDocumentFragment,
    Image: class MiniImage extends MiniElement { constructor() { super("img", doc); } },
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    AbortController,
    AbortSignal,
    Headers,
    Blob,
    innerWidth: windowObject.innerWidth,
    innerHeight: windowObject.innerHeight,
    devicePixelRatio: windowObject.devicePixelRatio,
    atob: windowObject.atob,
    btoa: windowObject.btoa,
    console,
  };
  env.globals = globals;
  env.appJs = appJs;
  env.close = () => {
    for (const source of [...sources]) source.close();
    timers.clearAll();
    doc.defaultView = null;
    for (const element of liveElements) element._listeners?.clear?.();
    liveElements.clear();
  };
  env.dispatch = (target, event) => dispatchEvent(target, event);
  env.fire = (target, type, init = {}) => {
    const event = new MiniEvent(type, { bubbles: true, cancelable: true, ...init });
    return dispatchEvent(target, event);
  };
  env.click = element => {
    const event = new MiniEvent("click", { bubbles: true, cancelable: true, clientX: 0, clientY: 0, button: 0 });
    return dispatchEvent(element, event);
  };
  env.findAll = (rootNode, predicate) => {
    const result = [];
    walkElements(rootNode, element => {
      if (predicate(element)) result.push(element);
      return true;
    });
    return result;
  };
  env.findByAttribute = (name, value, rootNode = doc) => {
    const lower = String(name).toLowerCase();
    let found = null;
    const visit = node => {
      if (node.nodeType === 1) {
        if (value === undefined ? node.hasAttribute(lower) : node.getAttribute(lower) === value) {
          found = node;
          return false;
        }
      }
      for (const child of node.childNodes) {
        if (visit(child) === false) return false;
      }
      return true;
    };
    visit(rootNode);
    return found;
  };
  env.findByRole = (role, rootNode = doc) => env.findByAttribute("role", role, rootNode);
  env.findById = id => doc.getElementById(id);
  env.querySelector = selector => doc.querySelector(selector);
  env.queryAll = selector => doc.querySelectorAll(selector);
  // 最小布局/命中模型：解析渲染树中的固定遮罩与抽屉类名，再按文件树几何判断点击落点。
  const viewportMetrics = () => ({
    width: Number(windowObject.innerWidth) || 0,
    height: Number(windowObject.innerHeight) || 0,
  });
  env.overlays = () => {
    const { width, height } = viewportMetrics();
    const result = [];
    let order = 0;
    for (const element of doc.querySelectorAll("*")) {
      const box = fixedOverlayBox(element, width, height);
      if (!box) continue;
      result.push({ ...box, order });
      order += 1;
    }
    return result;
  };
  env.treeGeometry = () => {
    const { width, height } = viewportMetrics();
    return filesTreeGeometry(doc, width, height);
  };
  env.hitTestTreeRow = path => {
    const { width, height } = viewportMetrics();
    const geometry = filesTreeGeometry(doc, width, height);
    if (!geometry) return null;
    const rows = geometry.section.querySelectorAll("[data-fs-path]");
    const row = rows.find(element => element.getAttribute("data-fs-path") === String(path)) ?? null;
    if (!row) return null;
    const index = rows.indexOf(row);
    const treeElement = geometry.section.querySelector('[role="tree"]');
    const scrollTop = Number(treeElement?.scrollTop ?? 0);
    const x = geometry.tree.left + Math.min(120, Math.max(12, geometry.tree.width / 2));
    const y = geometry.tree.top + index * 28 + 14 - scrollTop;
    const point = { x, y };
    const blockers = env.overlays()
      .filter(box => point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom)
      .sort((left, right) => right.zIndex - left.zIndex || right.order - left.order);
    const blocker = blockers[0] ?? null;
    const rowPointInside = point.x >= geometry.tree.left && point.x <= geometry.tree.right
      && point.y >= geometry.tree.top && point.y <= geometry.tree.bottom;
    const target = blocker ? blocker.element : (row.querySelector('[role="treeitem"]') ?? row);
    return {
      row,
      point,
      tree: geometry.tree,
      rowPointInside,
      blocker,
      blocked: Boolean(blocker),
      target,
    };
  };
  env.elementFromPoint = (x, y) => {
    const { width, height } = viewportMetrics();
    const blockers = env.overlays()
      .map(box => ({ ...box, box: fixedOverlayBox(box.element, width, height) }))
      .filter(entry => entry.box && x >= entry.box.left && x <= entry.box.right && y >= entry.box.top && y <= entry.box.bottom)
      .sort((left, right) => right.zIndex - left.zIndex || right.order - left.order);
    if (blockers[0]) return blockers[0].element;
    const geometry = filesTreeGeometry(doc, width, height);
    if (!geometry) return null;
    const treeElement = geometry.section.querySelector('[role="tree"]');
    const scrollTop = Number(treeElement?.scrollTop ?? 0);
    const rows = geometry.section.querySelectorAll("[data-fs-path]");
    if (x < geometry.tree.left || x > geometry.tree.right || y < geometry.tree.top || y > geometry.tree.bottom) return null;
    const index = Math.floor((y - geometry.tree.top + scrollTop) / 28);
    const row = rows[index] ?? null;
    return row ? (row.querySelector('[role="treeitem"]') ?? row) : null;
  };
  env.clickTreeRow = path => {
    const hit = env.hitTestTreeRow(path);
    if (!hit) throw new Error(`tree row not found: ${path}`);
    env.click(hit.target);
    return hit;
  };
  return env;
}

export function mountApp(env) {
  // The vm sandbox must provide browser-like globals; run the packaged bundle in it.
  return import("node:vm").then(({ createContext, runInContext }) => {
    const sandbox = { ...env.globals };
    const context = createContext(sandbox);
    runInContext("globalThis.window = globalThis; globalThis.self = globalThis;", context);
    // Ensure window points at the context global so event listeners and timers share one object.
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    context.window = context;
    context.self = context;
    // Re-bind window methods onto the sandbox global used as `window`.
    context.document = env.document;
    context.localStorage = env.localStorage;
    context.navigator = env.globals.navigator;
    context.location = env.location;
    context.history = env.globals.history;
    context.EventSource = env.EventSource;
    context.fetch = env.fetch;
    context.addEventListener = env.window.addEventListener.bind(env.window);
    context.removeEventListener = env.window.removeEventListener.bind(env.window);
    context.dispatchEvent = env.window.dispatchEvent.bind(env.window);
    context.getComputedStyle = env.globals.getComputedStyle;
    context.matchMedia = env.globals.matchMedia;
    context.ResizeObserver = env.ResizeObserver;
    context.MutationObserver = env.MutationObserver;
    context.innerWidth = env.window.innerWidth;
    context.innerHeight = env.window.innerHeight;
    context.devicePixelRatio = 1;
    context.requestAnimationFrame = env.window.requestAnimationFrame;
    context.cancelAnimationFrame = env.window.cancelAnimationFrame;
    context.setTimeout = env.globals.setTimeout;
    context.clearTimeout = env.globals.clearTimeout;
    context.setInterval = env.globals.setInterval;
    context.clearInterval = env.globals.clearInterval;
    runInContext(env.appJs, context, { filename: "skills/herdr-bots/scripts/assets/board/app.js" });
    return context;
  });
}
