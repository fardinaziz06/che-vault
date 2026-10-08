/**
 * scripts/test/support/appHarness.mjs
 * ─────────────────────────────────────────────────────────────────
 * Dependency-free harness that runs the REAL page modules (SearchPage,
 * VaultPage, AdminArchivePage, the router, services) in plain Node.
 *
 * Why it exists: the other suites assert on source text, which cannot
 * catch a page that throws while mounting. The Search blank screen was
 * exactly that (a null dereference before anything was drawn), so these
 * helpers execute the code instead of reading it.
 *
 * How it works
 *   1. The project's JS directories are copied to a temp directory (never
 *      `.git`, `.env` or `config/supabase.config.local.js`, so a test can
 *      never reach a real Supabase project).
 *   2. Only the network edge is swapped in the copy:
 *        - services/core/supabaseClient.js -> returns a scripted fake
 *          client (or null)
 *        - services/index.js               -> the real barrel, with the
 *          names a test scripts replaced by globalThis.__svc[name]
 *        - AppShellChrome / AdminLayout    -> inert stubs
 *        - the router's dynamic import     -> resolved inside the copy
 *   3. A small fake DOM/window (below) is installed on globalThis.
 *
 * Set CHE_VAULT_ROOT to point the same tests at another checkout (used
 * to prove the new tests fail against the pre-fix code).
 * ─────────────────────────────────────────────────────────────────
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(process.env.CHE_VAULT_ROOT || path.join(HERE, '..', '..', '..'));

export const ok = (data) => ({ success: true, data });
export const fail = (error) => ({ success: false, error });

// ───────────────────────── Fake DOM ─────────────────────────
class FakeEvent {
  constructor(type, init = {}) {
    this.type = type;
    this.bubbles = Boolean(init.bubbles);
    this.cancelable = true;
    this.defaultPrevented = false;
    this.target = null;
    this.currentTarget = null;
    this.key = init.key;
    this.detail = init.detail;
    this.button = init.button ?? 0;
    this.ctrlKey = Boolean(init.ctrlKey);
    this.metaKey = Boolean(init.metaKey);
    this.shiftKey = Boolean(init.shiftKey);
    this.altKey = Boolean(init.altKey);
    this._stopped = false;
  }
  preventDefault() { this.defaultPrevented = true; }
  stopPropagation() { this._stopped = true; }
  stopImmediatePropagation() { this._stopped = true; }
}

class FakeNode {
  constructor() {
    this.parentNode = null;
    this.childNodes = [];
    this._listeners = new Map();
  }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] ?? null; }
  get nextSibling() { const p = this.parentNode; return p ? p.childNodes[p.childNodes.indexOf(this) + 1] ?? null : null; }
  get previousSibling() { const p = this.parentNode; return p ? p.childNodes[p.childNodes.indexOf(this) - 1] ?? null : null; }
  get parentElement() { return this.parentNode instanceof FakeElement ? this.parentNode : null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n instanceof FakeDocument; }
  hasChildNodes() { return this.childNodes.length > 0; }
  appendChild(child) { return this.insertBefore(child, null); }
  insertBefore(child, ref) {
    if (child instanceof FakeFragment) { [...child.childNodes].forEach((c) => this.insertBefore(c, ref)); return child; }
    if (child.parentNode) child.parentNode.removeChild(child);
    const index = ref ? this.childNodes.indexOf(ref) : this.childNodes.length;
    if (index === -1) throw new Error('FakeDOM insertBefore: reference node is not a child');
    this.childNodes.splice(index, 0, child);
    child.parentNode = this;
    return child;
  }
  removeChild(child) {
    const index = this.childNodes.indexOf(child);
    if (index === -1) throw new Error('FakeDOM removeChild: node is not a child');
    this.childNodes.splice(index, 1);
    child.parentNode = null;
    return child;
  }
  replaceChild(next, prev) { this.insertBefore(next, prev); this.removeChild(prev); return prev; }
  contains(node) { for (let n = node; n; n = n.parentNode) if (n === this) return true; return false; }
  addEventListener(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, []);
    this._listeners.get(type).push(fn);
  }
  removeEventListener(type, fn) {
    const list = this._listeners.get(type);
    const i = list ? list.indexOf(fn) : -1;
    if (i >= 0) list.splice(i, 1);
  }
  dispatchEvent(event) {
    event.target = event.target || this;
    for (let node = this; node; node = node.parentNode) {
      event.currentTarget = node;
      for (const fn of [...(node._listeners.get(event.type) ?? [])]) fn.call(node, event);
      const inline = node[`on${event.type}`];
      if (typeof inline === 'function') inline.call(node, event);
      if (event._stopped || !event.bubbles) break;
    }
    return !event.defaultPrevented;
  }
}

class FakeText extends FakeNode {
  constructor(data) { super(); this.nodeType = 3; this.data = String(data); }
  get textContent() { return this.data; }
  set textContent(value) { this.data = String(value); }
}

class FakeFragment extends FakeNode {
  constructor() { super(); this.nodeType = 11; }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
}

const toKebab = (key) => String(key).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

function splitTop(selector, separator) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const ch of selector) {
    if (ch === '[' || ch === '(') depth += 1;
    if (ch === ']' || ch === ')') depth -= 1;
    if (ch === separator && depth === 0) { parts.push(current); current = ''; } else current += ch;
  }
  parts.push(current);
  return parts.map((p) => p.trim()).filter(Boolean);
}

function parseCompound(text) {
  const compound = { tag: null, id: null, classes: [], attrs: [] };
  const re = /([#.]?[A-Za-z0-9_-]+)|\[([^\]=~|^$*]+)(?:([~|^$*]?=)"?([^"\]]*)"?)?\]/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[1]) {
      if (m[1][0] === '#') compound.id = m[1].slice(1);
      else if (m[1][0] === '.') compound.classes.push(m[1].slice(1));
      else compound.tag = m[1].toLowerCase();
    } else if (m[2]) {
      compound.attrs.push({ name: m[2], op: m[3] || null, value: m[4] ?? null });
    }
  }
  return compound;
}

function parseComplex(selector) {
  const tokens = splitTop(selector.replace(/\s*>\s*/g, ' > '), ' ');
  const steps = [];
  let combinator = ' ';
  for (const token of tokens) {
    if (token === '>') { combinator = '>'; continue; }
    steps.push({ compound: parseCompound(token), combinator });
    combinator = ' ';
  }
  return steps;
}

function matchesCompound(el, c) {
  if (c.tag && el.localName !== c.tag) return false;
  if (c.id && el._attrs.get('id') !== c.id) return false;
  const classes = new Set((el._attrs.get('class') ?? '').split(/\s+/));
  if (!c.classes.every((name) => classes.has(name))) return false;
  return c.attrs.every(({ name, op, value }) => {
    if (!el._attrs.has(name)) return false;
    const actual = el._attrs.get(name);
    if (!op) return true;
    if (op === '=') return actual === value;
    if (op === '^=') return actual.startsWith(value);
    if (op === '$=') return actual.endsWith(value);
    if (op === '*=') return actual.includes(value);
    return false;
  });
}

function matchesSteps(el, steps, index = steps.length - 1) {
  if (!matchesCompound(el, steps[index].compound)) return false;
  if (index === 0) return true;
  if (steps[index].combinator === '>') {
    const parent = el.parentElement;
    return Boolean(parent) && matchesSteps(parent, steps, index - 1);
  }
  for (let p = el.parentElement; p; p = p.parentElement) if (matchesSteps(p, steps, index - 1)) return true;
  return false;
}

function* walkElements(root) {
  for (const child of root.childNodes) {
    if (child instanceof FakeElement) { yield child; yield* walkElements(child); }
  }
}

function selectAll(root, selector) {
  const alternatives = splitTop(selector, ',').map(parseComplex);
  return [...walkElements(root)].filter((el) => alternatives.some((steps) => matchesSteps(el, steps)));
}

function makeStyle() {
  const store = new Map();
  return new Proxy({}, {
    get(_t, prop) {
      if (prop === 'setProperty') return (k, v) => store.set(k, String(v));
      if (prop === 'removeProperty') return (k) => store.delete(k);
      if (prop === 'getPropertyValue') return (k) => store.get(k) ?? '';
      return typeof prop === 'string' ? (store.get(prop) ?? '') : undefined;
    },
    set(_t, prop, value) { store.set(String(prop), String(value)); return true; },
  });
}

function makeClassList(el) {
  const read = () => new Set((el._attrs.get('class') ?? '').split(/\s+/).filter(Boolean));
  const write = (set) => { if (set.size) el._attrs.set('class', [...set].join(' ')); else el._attrs.delete('class'); };
  return {
    add: (...names) => { const s = read(); names.forEach((n) => s.add(n)); write(s); },
    remove: (...names) => { const s = read(); names.forEach((n) => s.delete(n)); write(s); },
    toggle: (name, force) => { const s = read(); const on = force ?? !s.has(name); if (on) s.add(name); else s.delete(name); write(s); return on; },
    contains: (name) => read().has(name),
    get length() { return read().size; },
    [Symbol.iterator]: () => read()[Symbol.iterator](),
  };
}

class FakeElement extends FakeNode {
  constructor(tagName, ownerDocument) {
    super();
    this.nodeType = 1;
    this.tagName = tagName.toUpperCase();
    this.localName = tagName.toLowerCase();
    this.ownerDocument = ownerDocument;
    this._attrs = new Map();
    this._value = undefined;
    this._innerHTML = null;
    this.onclick = null;
    this.style = makeStyle();
    this.classList = makeClassList(this);
    const el = this;
    this.dataset = new Proxy({}, {
      get: (_t, k) => (typeof k === 'string' ? el._attrs.get(`data-${toKebab(k)}`) : undefined),
      set: (_t, k, v) => { el._attrs.set(`data-${toKebab(k)}`, String(v)); return true; },
    });
  }
  get children() { return this.childNodes.filter((n) => n instanceof FakeElement); }
  get childElementCount() { return this.children.length; }
  get firstElementChild() { return this.children[0] ?? null; }
  get lastElementChild() { const c = this.children; return c[c.length - 1] ?? null; }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(value) {
    [...this.childNodes].forEach((c) => this.removeChild(c));
    this._innerHTML = null;
    if (value !== '' && value != null) this.appendChild(new FakeText(value));
  }
  get innerHTML() { return this._innerHTML ?? ''; }
  set innerHTML(html) { [...this.childNodes].forEach((c) => this.removeChild(c)); this._innerHTML = String(html); }
  insertAdjacentHTML() {}
  get options() { return this.childNodes.filter((n) => n instanceof FakeElement && n.localName === 'option'); }
  get value() {
    if (this.localName === 'select') {
      const match = this.options.find((o) => o.value === this._value);
      if (match) return match.value;
      return this._value === undefined ? (this.options[0]?.value ?? '') : '';
    }
    if (this.localName === 'option') return this._attrs.has('value') ? this._attrs.get('value') : this.textContent;
    return this._value ?? this._attrs.get('value') ?? '';
  }
  set value(v) { this._value = String(v); }
  get className() { return this._attrs.get('class') ?? ''; }
  set className(v) { this._attrs.set('class', String(v)); }
  get type() { return this._attrs.get('type') ?? (this.localName === 'button' ? 'submit' : 'text'); }
  set type(v) { this._attrs.set('type', String(v)); }
  setAttribute(name, value) { this._attrs.set(name, String(value)); }
  getAttribute(name) { return this._attrs.has(name) ? this._attrs.get(name) : null; }
  hasAttribute(name) { return this._attrs.has(name); }
  removeAttribute(name) { this._attrs.delete(name); }
  getAttributeNames() { return [...this._attrs.keys()]; }
  toggleAttribute(name, force) {
    const on = force ?? !this._attrs.has(name);
    if (on) this._attrs.set(name, ''); else this._attrs.delete(name);
    return on;
  }
  append(...nodes) { nodes.forEach((n) => this.appendChild(typeof n === 'string' ? new FakeText(n) : n)); }
  prepend(...nodes) { const first = this.firstChild; nodes.forEach((n) => this.insertBefore(typeof n === 'string' ? new FakeText(n) : n, first)); }
  before(...nodes) { nodes.forEach((n) => this.parentNode?.insertBefore(typeof n === 'string' ? new FakeText(n) : n, this)); }
  after(...nodes) { const next = this.nextSibling; nodes.forEach((n) => this.parentNode?.insertBefore(typeof n === 'string' ? new FakeText(n) : n, next)); }
  replaceWith(...nodes) { this.before(...nodes); this.remove(); }
  replaceChildren(...nodes) { [...this.childNodes].forEach((c) => this.removeChild(c)); this.append(...nodes); }
  remove(index) {
    if (this.localName === 'select' && index !== undefined) { const option = this.options[index]; if (option) this.removeChild(option); return; }
    if (this.parentNode) this.parentNode.removeChild(this);
  }
  matches(selector) { const alts = splitTop(selector, ',').map(parseComplex); return alts.some((steps) => matchesSteps(this, steps)); }
  closest(selector) { for (let el = this; el instanceof FakeElement; el = el.parentElement) if (el.matches(selector)) return el; return null; }
  querySelector(selector) { return selectAll(this, selector)[0] ?? null; }
  querySelectorAll(selector) { return selectAll(this, selector); }
  click() {
    const event = new FakeEvent('click', { bubbles: true });
    const proceed = this.dispatchEvent(event);
    if (proceed && this.localName === 'a' && this._attrs.has('href')) globalThis.window.location.assign(this._attrs.get('href'));
  }
  focus() {} blur() {} select() {} scrollIntoView() {}
  getBoundingClientRect() { return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  animate() { return { cancel() {}, finish() {}, finished: Promise.resolve(), onfinish: null }; }
  getContext() { return null; }
  cloneNode(deep) {
    const copy = new FakeElement(this.localName, this.ownerDocument);
    this._attrs.forEach((v, k) => copy._attrs.set(k, v));
    if (deep) this.childNodes.forEach((c) => copy.appendChild(c instanceof FakeElement ? c.cloneNode(true) : new FakeText(c.data)));
    return copy;
  }
}
for (const name of ['id', 'title', 'href', 'src', 'alt', 'name', 'placeholder', 'role', 'rel', 'target', 'lang']) {
  Object.defineProperty(FakeElement.prototype, name, {
    get() { return this._attrs.get(name) ?? ''; },
    set(v) { this._attrs.set(name, String(v)); },
    configurable: true,
  });
}
for (const name of ['hidden', 'disabled', 'checked', 'selected', 'required', 'readOnly']) {
  Object.defineProperty(FakeElement.prototype, name, {
    get() { return this._attrs.has(name.toLowerCase()); },
    set(v) { if (v) this._attrs.set(name.toLowerCase(), ''); else this._attrs.delete(name.toLowerCase()); },
    configurable: true,
  });
}
for (const name of ['offsetWidth', 'offsetHeight', 'clientWidth', 'clientHeight', 'scrollHeight', 'scrollTop']) {
  Object.defineProperty(FakeElement.prototype, name, { get() { return 0; }, set() {}, configurable: true });
}

class FakeDocument extends FakeNode {
  constructor() {
    super();
    this.nodeType = 9;
    this.documentElement = new FakeElement('html', this);
    this.head = new FakeElement('head', this);
    this.body = new FakeElement('body', this);
    this.appendChild(this.documentElement);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
    this.title = '';
    this.readyState = 'complete';
    this.cookie = '';
    this.hidden = false;
    this.visibilityState = 'visible';
  }
  get activeElement() { return this.body; }
  createElement(tag) { return new FakeElement(tag, this); }
  createElementNS(_ns, tag) { return this.createElement(tag); }
  createTextNode(text) { return new FakeText(text); }
  createDocumentFragment() { return new FakeFragment(); }
  getElementById(id) { return selectAll(this.documentElement, `#${id}`)[0] ?? null; }
  querySelector(selector) { return selectAll(this.documentElement, selector)[0] ?? null; }
  querySelectorAll(selector) { return selectAll(this.documentElement, selector); }
}

class FakeStorage {
  constructor() { this._map = new Map(); }
  getItem(k) { return this._map.has(k) ? this._map.get(k) : null; }
  setItem(k, v) { this._map.set(String(k), String(v)); }
  removeItem(k) { this._map.delete(k); }
  clear() { this._map.clear(); }
  key(i) { return [...this._map.keys()][i] ?? null; }
  get length() { return this._map.size; }
}

const cloneState = (state) => {
  try { return structuredClone(state); } catch { return JSON.parse(JSON.stringify(state ?? null)); }
};

function createWindow(url) {
  const document = new FakeDocument();
  const listeners = new Map();
  const nav = { assigned: [], reloads: 0, opened: [] };
  const location = {
    _url: new URL(url),
    get href() { return this._url.href; },
    set href(value) { nav.assigned.push(String(value)); },
    get pathname() { return this._url.pathname; },
    get search() { return this._url.search; },
    get hash() { return this._url.hash; },
    get origin() { return this._url.origin; },
    get host() { return this._url.host; },
    get hostname() { return this._url.hostname; },
    get protocol() { return this._url.protocol; },
    assign(value) { nav.assigned.push(String(value)); },
    replace(value) { nav.assigned.push(String(value)); },
    reload() { nav.reloads += 1; },
    toString() { return this._url.href; },
    _set(next) { this._url = new URL(next, this._url); },
  };
  const entries = [{ state: null, url: location.href }];
  let index = 0;
  const win = {
    document, location, __nav: nav,
    navigator: { userAgent: 'node-test', language: 'en-US', onLine: true },
    sessionStorage: new FakeStorage(),
    localStorage: new FakeStorage(),
    innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, scrollX: 0, scrollY: 0, pageYOffset: 0,
    scrollTo() {}, scroll() {},
    matchMedia: () => ({ matches: false, media: '', addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    requestAnimationFrame: (fn) => setTimeout(() => fn(Date.now()), 0),
    cancelAnimationFrame: (id) => clearTimeout(id),
    open: (...args) => { nav.opened.push(args); return null; },
    confirm: () => true,
    alert() {},
    setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask,
    IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} },
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
    removeEventListener(type, fn) { const list = listeners.get(type); const i = list ? list.indexOf(fn) : -1; if (i >= 0) list.splice(i, 1); },
    dispatchEvent(event) { event.target = event.target || win; (listeners.get(event.type) ?? []).slice().forEach((fn) => fn.call(win, event)); return !event.defaultPrevented; },
  };
  const go = (delta) => {
    const next = Math.min(Math.max(index + delta, 0), entries.length - 1);
    if (next === index) return;
    index = next;
    location._set(entries[index].url);
    queueMicrotask(() => win.dispatchEvent(new FakeEvent('popstate')));
  };
  win.history = {
    get state() { return entries[index].state; },
    get length() { return entries.length; },
    pushState(state, _title, next) { entries.splice(index + 1); if (next != null) location._set(next); entries.push({ state: cloneState(state), url: location.href }); index = entries.length - 1; },
    replaceState(state, _title, next) { if (next != null) location._set(next); entries[index] = { state: cloneState(state), url: location.href }; },
    back() { go(-1); }, forward() { go(1); }, go,
  };
  win.window = win; win.self = win; win.top = win; win.parent = win;
  document.defaultView = win;
  return win;
}

const GLOBAL_KEYS = ['window', 'document', 'navigator', 'location', 'history', 'sessionStorage', 'localStorage', 'Event', 'CustomEvent',
  'HTMLElement', 'Node', 'requestAnimationFrame', 'cancelAnimationFrame', 'matchMedia', 'getComputedStyle',
  'IntersectionObserver', 'ResizeObserver', 'MutationObserver'];

export function installDom(url) {
  const win = createWindow(url);
  const saved = new Map(GLOBAL_KEYS.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const define = (key, value) => Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  define('window', win); define('document', win.document); define('navigator', win.navigator);
  define('location', win.location); define('history', win.history);
  define('sessionStorage', win.sessionStorage); define('localStorage', win.localStorage);
  define('Event', FakeEvent);
  define('CustomEvent', class extends FakeEvent { constructor(type, init = {}) { super(type, init); this.detail = init.detail; } });
  define('HTMLElement', FakeElement); define('Node', FakeNode);
  ['requestAnimationFrame', 'cancelAnimationFrame', 'matchMedia', 'getComputedStyle', 'IntersectionObserver', 'ResizeObserver', 'MutationObserver']
    .forEach((key) => define(key, win[key]));
  return {
    window: win,
    document: win.document,
    restore() { for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; } },
  };
}

// ───────────────────── Project mirror + harness ─────────────────────
const COPY_DIRS = ['components', 'config', 'layouts', 'models', 'pages', 'services', 'utils'];
const NEVER_COPY = new Set(['supabase.config.local.js']);

/** Services whose barrel export is replaced by globalThis.__svc[name] (throws if a test forgot to script it). */
export const SCRIPTED_SERVICES = [
  'getCurrentUser', 'getMyClaimedStudent', 'getCategories', 'getFolderCatalog', 'getFullAcademicStructure',
  'getResources', 'getResourceFileUrl', 'getResourceCounts', 'getArchiveBatches', 'getArchiveTree',
  'searchArchiveResources', 'getStudents', 'getBatches', 'getClaimRequests', 'getStudentCount',
];

const SHELL_STUB = `const quiet = new Proxy({}, { get: (_t, prop) => (prop === 'then' ? undefined : () => undefined) });
export function ensureAppShellChrome() { return quiet; }
export function playContentEnterTransition() {}
export default ensureAppShellChrome;
`;
const ADMIN_LAYOUT_STUB = `export async function createAdminLayout() {
  const el = document.createElement('div');
  el.className = 'admin-layout-stub';
  const contentEl = document.createElement('div');
  contentEl.className = 'admin-content-stub';
  el.appendChild(contentEl);
  return { el, contentEl, user: { id: 'admin-1', role: 'admin' }, destroy() {} };
}
export default createAdminLayout;
`;

function exportedNames(source) {
  const names = new Set();
  for (const m of source.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z0-9_$]+)/g)) names.add(m[1]);
  for (const m of source.matchAll(/export\s*\{([^}]*)\}/g)) {
    m[1].split(',').map((s) => s.trim().split(/\s+as\s+/).pop()).filter(Boolean).forEach((n) => names.add(n));
  }
  return [...names];
}

function mirrorProject() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'che-vault-harness-'));
  for (const dir of COPY_DIRS) {
    const from = path.join(PROJECT_ROOT, dir);
    if (!fs.existsSync(from)) continue;
    fs.cpSync(from, path.join(tmp, dir), {
      recursive: true,
      filter: (src) => {
        const base = path.basename(src);
        if (NEVER_COPY.has(base)) return false;
        return fs.statSync(src).isDirectory() || /\.(m?js|json)$/.test(base);
      },
    });
  }
  fs.writeFileSync(path.join(tmp, 'package.json'), '{ "type": "module" }\n');
  const write = (rel, source) => { fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true }); fs.writeFileSync(path.join(tmp, rel), source); };

  // Supabase client edge: scripted fake client (or null => services report "not configured").
  const clientFile = path.join(tmp, 'services/core/supabaseClient.js');
  const clientSource = fs.readFileSync(clientFile, 'utf8');
  const stubLines = ['export async function getSupabaseClient() { return globalThis.__supabaseClient ?? null; }'];
  for (const name of exportedNames(clientSource)) {
    if (name !== 'getSupabaseClient') stubLines.push(`export const ${name} = () => null;`);
  }
  if (/export\s+default/.test(clientSource)) stubLines.push('export default getSupabaseClient;');
  write('services/core/supabaseClient.js', `${stubLines.join('\n')}\n`);

  // Barrel: real exports, with the scripted names replaced.
  fs.renameSync(path.join(tmp, 'services/index.js'), path.join(tmp, 'services/index.real.js'));
  const overrides = SCRIPTED_SERVICES.map((name) => `export const ${name} = (...args) => {
  const fn = globalThis.__svc?.${name};
  if (typeof fn !== 'function') throw new Error('services stub: ${name}() was not scripted for this test');
  return fn(...args);
};`);
  write('services/index.js', `export * from './index.real.js';\n${overrides.join('\n')}\n`);

  write('components/common/AppShellChrome.js', SHELL_STUB);
  write('layouts/AdminLayout.js', ADMIN_LAYOUT_STUB);

  // Router: resolve route.module inside the mirror instead of the site root.
  const routerFile = path.join(tmp, 'services/router.service.js');
  const router = fs.readFileSync(routerFile, 'utf8');
  if (!router.includes('await import(route.module)')) throw new Error('harness: the router dynamic import was not found');
  fs.writeFileSync(routerFile, router.replace('await import(route.module)', 'await import(globalThis.__projectUrl + route.module)'));
  return tmp;
}

function silenceConsole() {
  const methods = ['log', 'info', 'warn', 'error', 'debug'];
  const original = {};
  const entries = [];
  const format = (a) => (a instanceof Error ? `${a.name}: ${a.message}` : String(a));
  for (const method of methods) {
    original[method] = console[method];
    console[method] = (...args) => { entries.push({ level: method, text: args.map(format).join(' ') }); };
  }
  return { entries, restore() { for (const method of methods) console[method] = original[method]; } };
}

/**
 * @param {{url?: string, services?: object, client?: object|null}} [options]
 */
export async function createHarness({ url = 'http://localhost:5500/pages/vault', services = {}, client = null } = {}) {
  const dom = installDom(url);
  const quiet = silenceConsole();
  const tmp = mirrorProject();
  globalThis.__projectUrl = pathToFileURL(tmp).href.replace(/\/$/, '');
  globalThis.__svc = { ...services };
  globalThis.__supabaseClient = client;
  const root = dom.document.createElement('div');
  root.setAttribute('id', 'library-app');
  dom.document.body.appendChild(root);
  return {
    window: dom.window, document: dom.document, root, tmp, log: quiet.entries,
    load: (rel) => import(pathToFileURL(path.join(tmp, rel)).href),
    setServices(next) { Object.assign(globalThis.__svc, next); },
    settle: (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms)),
    cleanup() {
      quiet.restore();
      dom.restore();
      delete globalThis.__svc; delete globalThis.__supabaseClient; delete globalThis.__projectUrl;
      fs.rmSync(tmp, { recursive: true, force: true });
    },
  };
}

/** Run `fn(harness)` against a fresh harness and always clean up. */
export async function withHarness(options, fn) {
  const harness = await createHarness(options);
  try { return await fn(harness); } finally { harness.cleanup(); }
}

// ───────────────────────── Fixtures ─────────────────────────
function makeArchiveTree(tag) {
  const week = tag === '1' ? 'Week 1' : 'Week A';
  const books = tag === '1' ? 'Thermo' : 'Kinetics';
  const system = (id, name) => ({ id: `${id}-${tag}`, parent_archive_folder_id: null, category_id: 'cat-lab', academic_year_id: null, semester_id: null, is_system_folder: true, name });
  return {
    folders: [
      system('af-labnotes', 'Lab Notes'), system('af-quiz', 'Quiz Notes'), system('af-reports', 'Lab Reports'),
      { id: `af-week-${tag}`, parent_archive_folder_id: `af-labnotes-${tag}`, category_id: 'cat-lab', academic_year_id: 'y1', semester_id: 's1', is_system_folder: false, name: week },
      { id: `af-books-${tag}`, parent_archive_folder_id: null, category_id: 'cat-books', academic_year_id: 'y1', semester_id: 's1', is_system_folder: false, name: books },
    ],
    resources: [
      { id: `ar-lab-${tag}`, archive_folder_id: `af-week-${tag}`, category_id: 'cat-lab', source_resource_id: `r-lab-${tag}`, title: `Lab note ${tag}`, storage_path: `a/lab-${tag}.pdf` },
      { id: `ar-bk-${tag}`, archive_folder_id: `af-books-${tag}`, category_id: 'cat-books', source_resource_id: `r-bk-${tag}`, title: `Thermo book ${tag}`, storage_path: `a/bk-${tag}.pdf` },
    ],
    sourceFolders: [], subjectContexts: [], warnings: [],
  };
}

export function makeLibraryFixture() {
  const resource = (id, title, over = {}) => ({
    id, title, description: '', subject_name: 'General', category_name: 'Books', category_slug: 'books',
    folder_name: 'Week 1', folder_id: null, semester_id: 's1', upload_date: '2026-09-01T00:00:00Z',
    storage_path: `files/${id}.pdf`, file_type: 'pdf', file_size: 2048, file_name: `${id}.pdf`, is_archive: false, ...over,
  });
  return {
    categories: [
      { id: 'cat-books', slug: 'books', name: 'Books', description: 'Reference books', display_order: 1 },
      { id: 'cat-lab', slug: 'lab', name: 'Lab', description: 'Lab material', display_order: 2 },
    ],
    structure: [{ id: 'y1', year_number: 1, semesters: [
      { id: 's1', semester_number: 1, semester_type: 'odd' },
      { id: 's2', semester_number: 2, semester_type: 'even' },
    ] }],
    folderCatalog: [],
    resources: [
      resource('r1', 'Thermodynamics Notes', { subject_name: 'Thermodynamics', upload_date: '2026-09-03T00:00:00Z' }),
      resource('r2', 'Fluid Mechanics Slides', { subject_name: 'Fluid Mechanics', category_name: 'Lab', category_slug: 'lab', upload_date: '2026-09-02T00:00:00Z' }),
      resource('r3', 'Reaction Kinetics Past Paper', { subject_name: 'Kinetics', semester_id: 's2', upload_date: '2026-09-01T00:00:00Z' }),
    ],
    archiveBatches: [{ id: 'b1', name: 'Batch 2019' }, { id: 'b2', name: 'Batch 2020' }],
    archiveTrees: { b1: makeArchiveTree('1'), b2: makeArchiveTree('2') },
  };
}

export function healthyServices(fx, overrides = {}) {
  return {
    getCurrentUser: async () => ({ id: 'user-1', app_metadata: { role: 'admin' } }),
    getMyClaimedStudent: async () => ok(null),
    getCategories: async () => ok(fx.categories),
    getFolderCatalog: async () => ok(fx.folderCatalog),
    getFullAcademicStructure: async () => ok(fx.structure),
    getResources: async () => ok(fx.resources),
    getResourceFileUrl: async (storagePath) => (storagePath ? `https://signed.example/${storagePath}` : null),
    getResourceCounts: async () => ok({ byCategory: {}, archive: 0 }),
    getArchiveBatches: async () => ok(fx.archiveBatches),
    getArchiveTree: async (batchId) => ok(fx.archiveTrees[batchId]),
    searchArchiveResources: async () => ok([]),
    ...overrides,
  };
}

// ───────────────────────── Drivers + runner ─────────────────────────
export const textOf = (el) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** Mounts the real VaultPage and exposes click/inspect helpers for the Archive flows. */
export async function createVaultDriver(h) {
  const mod = await h.load('pages/vault/VaultPage.js');
  const page = new mod.VaultPage();
  await page.mount(h.root);
  await h.settle();
  const driver = {
    page, module: mod,
    cards: () => h.root.querySelectorAll('.vault-folder-card .vault-folder-card-name, .resources-category-card .resources-category-card-name').map(textOf),
    nav: () => h.root.querySelectorAll('.resources-nav-row button, .resources-hub > button').map((b) => ({ label: textOf(b), hidden: b.hidden })),
    visibleNav: () => driver.nav().filter((b) => !b.hidden).map((b) => b.label),
    heading: () => textOf(h.root.querySelector('.resources-detail-header h2, .resources-hub-header h2')),
    view: () => h.window.history.state?.views?.vault ?? null,
    async clickCard(name) {
      const card = h.root.querySelectorAll('.vault-folder-card, .resources-category-card')
        .find((c) => textOf(c.querySelector('.vault-folder-card-name, .resources-category-card-name')) === name);
      if (!card) throw new Error(`card not found: "${name}". Cards: ${JSON.stringify(driver.cards())}`);
      card.click();
      await h.settle();
    },
    async clickFirstCard() {
      const card = h.root.querySelectorAll('.vault-folder-card, .resources-category-card')[0];
      if (!card) throw new Error('no card to click');
      card.click();
      await h.settle();
    },
    async clickNav(label) {
      const button = h.root.querySelectorAll('.resources-nav-row button, .resources-hub > button').find((b) => textOf(b) === label && !b.hidden);
      if (!button) throw new Error(`nav button not visible: "${label}". Have: ${JSON.stringify(driver.nav())}`);
      button.click();
      await h.settle();
    },
  };
  return driver;
}

export function createRunner(name) {
  const lines = [];
  let failures = 0;
  return {
    async test(title, fn) {
      try { await fn(); lines.push(`  ✓ ${title}`); } catch (error) {
        failures += 1;
        lines.push(`  ✗ ${title}\n      ${String(error?.stack ?? error).split('\n').slice(0, 7).join('\n      ')}`);
      }
    },
    finish() {
      process.stdout.write(`\n${name}\n${lines.join('\n')}\n`);
      if (failures) { process.stdout.write(`\n${name}: FAIL (${failures} failing)\n`); process.exitCode = 1; return; }
      process.stdout.write(`\n${name}: PASS (${lines.length} checks)\n`);
    },
  };
}
