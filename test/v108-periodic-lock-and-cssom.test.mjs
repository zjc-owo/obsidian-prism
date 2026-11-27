import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const cdp = require(path.join(ROOT_DIR, 'cdp.js'));

function createDomSandbox({ pathname = '/conv-1' } = {}) {
  let nowMs = 20000;
  let nextTimerId = 1;
  let nextIntervalId = 1;
  let nextRafId = 1;
  const timers = new Map();
  const intervals = new Map();
  const rafs = new Map();
  const observers = new Set();
  const observedCalls = [];
  const docCap = new Map();
  const docBub = new Map();
  const winCap = new Map();
  const winBub = new Map();

  function splitSel(sel) {
    return String(sel || '').split(',').map((s) => s.trim()).filter(Boolean);
  }
  function matchCompound(el, part) {
    if (!el || el.nodeType !== 1 || !part) return false;
    let rest = part;
    const tagM = /^[a-zA-Z0-9_-]+/.exec(rest);
    if (tagM) {
      if (el.tagName !== tagM[0].toUpperCase()) return false;
      rest = rest.slice(tagM[0].length);
    }
    const toks = rest.match(/#[a-zA-Z0-9_-]+|\.[a-zA-Z0-9_-]+|\[[^\]]+\]/g) || [];
    if (toks.join('') !== rest) return false;
    for (const t of toks) {
      if (t[0] === '#') {
        if (el.id !== t.slice(1)) return false;
      } else if (t[0] === '.') {
        if (!el.classList.contains(t.slice(1))) return false;
      } else {
        const inner = t.slice(1, -1);
        const eq = inner.indexOf('=');
        if (eq === -1) {
          if (!el.hasAttribute(inner.trim())) return false;
        } else {
          let k = inner.slice(0, eq).trim();
          const want = inner.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
          if (k.endsWith('*')) {
            k = k.slice(0, -1);
            if (!(el.getAttribute(k) || '').includes(want)) return false;
          } else if (el.getAttribute(k) !== want) {
            return false;
          }
        }
      }
    }
    return true;
  }
  function matchSimple(el, sel) {
    const parts = String(sel || '').trim().split(/\s+/);
    if (!parts[0]) return false;
    if (!matchCompound(el, parts[parts.length - 1])) return false;
    let cur = el.parentElement;
    for (let i = parts.length - 2; i >= 0; i -= 1) {
      while (cur && !matchCompound(cur, parts[i])) cur = cur.parentElement;
      if (!cur) return false;
      cur = cur.parentElement;
    }
    return true;
  }
  function matches(el, sel) {
    return splitSel(sel).some((s) => matchSimple(el, s));
  }

  function createEvent(type, init = {}, target = null) {
    return {
      type,
      target,
      currentTarget: null,
      button: init.button ?? 0,
      pointerId: init.pointerId ?? 1,
      pointerType: init.pointerType ?? 'mouse',
      clientX: init.clientX ?? 0,
      clientY: init.clientY ?? 0,
      key: init.key ?? '',
      ctrlKey: Boolean(init.ctrlKey),
      metaKey: Boolean(init.metaKey),
      altKey: Boolean(init.altKey),
      shiftKey: Boolean(init.shiftKey),
      bubbles: init.bubbles !== false,
      cancelable: init.cancelable !== false,
      defaultPrevented: false,
      propagationStopped: false,
      immediatePropagationStopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this.propagationStopped = true; },
      stopImmediatePropagation() { this.propagationStopped = true; this.immediatePropagationStopped = true; },
    };
  }

  function createTextNode(text) {
    return {
      nodeType: 3,
      nodeValue: String(text ?? ''),
      parentNode: null,
      parentElement: null,
      get textContent() { return this.nodeValue; },
      set textContent(v) { this.nodeValue = String(v ?? ''); },
    };
  }

  function makeEl(tag, { id = '', className = '', attrs = {}, text = '', rect = null } = {}) {
    const attrMap = new Map(Object.entries(attrs));
    const classSet = new Set(String(className).split(/\s+/).filter(Boolean));
    const listeners = { capture: new Map(), bubble: new Map() };
    const children = [];
    const childNodes = [];
    const styleProps = {};
    const boxRect = rect || { left: 100, top: 100, right: 260, bottom: 132, width: 160, height: 32 };
    const node = {
      nodeType: 1,
      tagName: String(tag).toUpperCase(),
      id,
      type: '',
      hidden: false,
      disabled: attrMap.has('disabled'),
      children,
      childNodes,
      parentNode: null,
      parentElement: null,
      width: 640,
      height: 360,
      scrollTop: 0,
      scrollHeight: 0,
      clientHeight: 0,
      get isConnected() {
        let cur = this;
        while (cur) {
          if (cur === doc.documentElement) return true;
          cur = cur.parentNode;
        }
        return false;
      },
      style: {
        setProperty(k, v) { styleProps[k] = String(v); },
        getPropertyValue(k) { return styleProps[k] || ''; },
        removeProperty(k) { delete styleProps[k]; },
        get display() { return styleProps.display || ''; },
        set display(v) { styleProps.display = String(v); },
      },
      classList: {
        add: (...cs) => cs.forEach((c) => c && classSet.add(c)),
        remove: (...cs) => cs.forEach((c) => classSet.delete(c)),
        toggle: (c, f) => {
          const on = f === undefined ? !classSet.has(c) : Boolean(f);
          if (on) classSet.add(c); else classSet.delete(c);
          return on;
        },
        contains: (c) => classSet.has(c),
      },
      get className() { return Array.from(classSet).join(' '); },
      set className(v) {
        classSet.clear();
        String(v || '').split(/\s+/).filter(Boolean).forEach((c) => classSet.add(c));
      },
      get textContent() {
        return childNodes.map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent)).join('');
      },
      set textContent(v) {
        for (const c of childNodes) { c.parentNode = null; c.parentElement = null; }
        childNodes.length = 0;
        children.length = 0;
        const s = String(v ?? '');
        if (s) this.appendChild(createTextNode(s));
      },
      get firstChild() { return childNodes[0] || null; },
      get firstElementChild() { return children[0] || null; },
      get nextSibling() {
        if (!this.parentNode) return null;
        const list = this.parentNode.childNodes || [];
        const i = list.indexOf(this);
        return i >= 0 ? list[i + 1] || null : null;
      },
      appendChild(ch) {
        if (ch.parentNode && typeof ch.parentNode.removeChild === 'function') ch.parentNode.removeChild(ch);
        ch.parentNode = this;
        ch.parentElement = this;
        childNodes.push(ch);
        if (ch.nodeType === 1) children.push(ch);
        return ch;
      },
      insertBefore(ch, ref) {
        if (!ref) return this.appendChild(ch);
        if (ch.parentNode && typeof ch.parentNode.removeChild === 'function') ch.parentNode.removeChild(ch);
        ch.parentNode = this;
        ch.parentElement = this;
        const ci = childNodes.indexOf(ref);
        if (ci >= 0) childNodes.splice(ci, 0, ch); else childNodes.push(ch);
        if (ch.nodeType === 1) {
          const ei = children.indexOf(ref);
          if (ei >= 0) children.splice(ei, 0, ch); else children.push(ch);
        }
        return ch;
      },
      removeChild(ch) {
        const ci = childNodes.indexOf(ch);
        if (ci >= 0) childNodes.splice(ci, 1);
        const ei = children.indexOf(ch);
        if (ei >= 0) children.splice(ei, 1);
        ch.parentNode = null;
        ch.parentElement = null;
        return ch;
      },
      remove() { if (this.parentNode) this.parentNode.removeChild(this); },
      setAttribute(k, v) {
        const s = String(v);
        attrMap.set(k, s);
        if (k === 'id') this.id = s;
        if (k === 'class') this.className = s;
        if (k === 'disabled') this.disabled = true;
      },
      getAttribute(k) {
        if (k === 'id' && this.id) return this.id;
        return attrMap.has(k) ? attrMap.get(k) : null;
      },
      hasAttribute(k) {
        if (k === 'id' && this.id) return true;
        return attrMap.has(k);
      },
      removeAttribute(k) {
        attrMap.delete(k);
        if (k === 'id') this.id = '';
        if (k === 'disabled') this.disabled = false;
      },
      contains(other) {
        let cur = other;
        while (cur) { if (cur === this) return true; cur = cur.parentNode; }
        return false;
      },
      matches(sel) { return matches(this, sel); },
      closest(sel) {
        let cur = this;
        while (cur && cur.nodeType === 1) {
          if (matches(cur, sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (n) => {
          for (const ch of n.children) {
            if (matches(ch, sel)) out.push(ch);
            walk(ch);
          }
        };
        walk(this);
        return out;
      },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      getBoundingClientRect() { return boxRect; },
      focus() { doc.activeElement = this; },
      blur() { if (doc.activeElement === this) doc.activeElement = body; },
      cloneNode(deep) {
        const cp = makeEl(this.tagName, { id: this.id, className: this.className, attrs: Object.fromEntries(attrMap), rect: boxRect });
        if (deep) {
          for (const ch of childNodes) {
            cp.appendChild(ch.nodeType === 3 ? createTextNode(ch.nodeValue) : ch.cloneNode(true));
          }
        }
        return cp;
      },
      addEventListener(type, fn, opts) {
        const cap = typeof opts === 'boolean' ? opts : Boolean(opts && opts.capture);
        const m = cap ? listeners.capture : listeners.bubble;
        if (!m.has(type)) m.set(type, new Set());
        m.get(type).add(fn);
      },
      removeEventListener(type, fn, opts) {
        const cap = typeof opts === 'boolean' ? opts : Boolean(opts && opts.capture);
        const m = cap ? listeners.capture : listeners.bubble;
        m.get(type)?.delete(fn);
      },
      _getListeners(type, cap) {
        const m = cap ? listeners.capture : listeners.bubble;
        return Array.from(m.get(type) || []);
      },
      dispatchEvent(evObj) {
        const ev = evObj && evObj.type ? evObj : createEvent('click', {}, this);
        ev.target = this;
        const chain = [];
        let cur = this;
        while (cur) { chain.unshift(cur); cur = cur.parentNode || null; }
        for (const el of chain) {
          ev.currentTarget = el;
          for (const fn of el._getListeners(ev.type, true)) {
            fn.call(el, ev);
            if (ev.immediatePropagationStopped) return !ev.defaultPrevented;
          }
          if (ev.propagationStopped) return !ev.defaultPrevented;
        }
        for (let i = chain.length - 1; i >= 0; i -= 1) {
          const el = chain[i];
          ev.currentTarget = el;
          for (const fn of el._getListeners(ev.type, false)) {
            fn.call(el, ev);
            if (ev.immediatePropagationStopped) return !ev.defaultPrevented;
          }
          if (ev.propagationStopped || !ev.bubbles) break;
        }
        return !ev.defaultPrevented;
      },
    };
    if (text) node.appendChild(createTextNode(text));
    return node;
  }

  const html = makeEl('html', { attrs: { 'data-ag-cs-theme': 'dark', 'data-ag-cs-lang': 'zh-CN' } });
  const head = makeEl('head');
  const body = makeEl('body', { className: 'monaco-workbench' });
  html.appendChild(head);
  html.appendChild(body);

  const doc = {
    nodeType: 9,
    documentElement: html,
    head,
    body,
    readyState: 'complete',
    hidden: false,
    visibilityState: 'visible',
    activeElement: body,
    createElement: (t) => makeEl(t),
    createElementNS: (_ns, t) => makeEl(t),
    createTextNode: (t) => createTextNode(t),
    getElementById: (id) => (html.id === id ? html : html.querySelector('#' + id)),
    querySelector: (sel) => html.querySelector(sel),
    querySelectorAll: (sel) => html.querySelectorAll(sel),
    addEventListener(type, fn, opts) {
      const cap = typeof opts === 'boolean' ? opts : Boolean(opts && opts.capture);
      const m = cap ? docCap : docBub;
      if (!m.has(type)) m.set(type, new Set());
      m.get(type).add(fn);
    },
    removeEventListener(type, fn, opts) {
      const cap = typeof opts === 'boolean' ? opts : Boolean(opts && opts.capture);
      const m = cap ? docCap : docBub;
      m.get(type)?.delete(fn);
    },
    _getListeners(type, cap) {
      const m = cap ? docCap : docBub;
      return Array.from(m.get(type) || []);
    },
  };
  html.parentNode = doc;

  const countMap = (m) => {
    let n = 0;
    for (const s of m.values()) n += s.size;
    return n;
  };

  const fakeDate = Object.assign(function DateMock(...a) { return new Date(...a); }, { now: () => nowMs });
  const fakeSetTimeout = (fn, ms = 0) => {
    const id = nextTimerId++;
    timers.set(id, { id, fn, runAt: nowMs + Math.max(0, Number(ms) || 0) });
    return id;
  };
  const fakeClearTimeout = (id) => { timers.delete(id); };
  const fakeSetInterval = (fn, ms = 0) => {
    const id = nextIntervalId++;
    const step = Math.max(1, Number(ms) || 1);
    intervals.set(id, { id, fn, step, runAt: nowMs + step });
    return id;
  };
  const fakeClearInterval = (id) => { intervals.delete(id); };
  const fakeRaf = (fn) => {
    const id = nextRafId++;
    rafs.set(id, fn);
    return id;
  };
  const fakeCancelRaf = (id) => { rafs.delete(id); };

  function advanceTime(ms) {
    const target = nowMs + ms;
    while (true) {
      let best = null;
      let kind = '';
      for (const t of timers.values()) {
        if (t.runAt <= target && (!best || t.runAt < best.runAt)) { best = t; kind = 'timeout'; }
      }
      for (const it of intervals.values()) {
        if (it.runAt <= target && (!best || it.runAt < best.runAt)) { best = it; kind = 'interval'; }
      }
      if (!best) break;
      nowMs = best.runAt;
      if (kind === 'timeout') {
        timers.delete(best.id);
        best.fn();
      } else {
        best.runAt += best.step;
        best.fn();
      }
    }
    nowMs = target;
  }

  class MockMO {
    constructor(cb) { this._cb = cb; this._observed = []; }
    observe(target, opts) {
      const entry = { target, opts: opts || {} };
      this._observed.push(entry);
      observedCalls.push(entry);
      observers.add(this);
    }
    disconnect() { this._observed.length = 0; observers.delete(this); }
  }
  function triggerMutations(target, records) {
    for (const obs of Array.from(observers)) {
      if (obs._observed.some((e) => e.target === target)) obs._cb(records, obs);
    }
  }

  const storage = new Map();
  const win = {
    document: doc,
    location: { href: 'vscode-file://vscode-app/index.html', pathname },
    history: { pushState() {}, replaceState() {} },
    performance: { now: () => nowMs },
    navigator: { language: 'zh-CN' },
    devicePixelRatio: 1,
    innerWidth: 1280,
    innerHeight: 800,
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
    },
    getComputedStyle: () => ({ borderRadius: '8px', getPropertyValue: () => '' }),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    CSS: { supports: () => true },
    MutationObserver: MockMO,
    ResizeObserver: class { observe() {} disconnect() {} },
    KeyboardEvent: class { constructor(type, init = {}) { return createEvent(type, init); } },
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
    setInterval: fakeSetInterval,
    clearInterval: fakeClearInterval,
    requestAnimationFrame: fakeRaf,
    cancelAnimationFrame: fakeCancelRaf,
    addEventListener(type, fn, opts) {
      const cap = typeof opts === 'boolean' ? opts : Boolean(opts && opts.capture);
      const m = cap ? winCap : winBub;
      if (!m.has(type)) m.set(type, new Set());
      m.get(type).add(fn);
    },
    removeEventListener(type, fn, opts) {
      const cap = typeof opts === 'boolean' ? opts : Boolean(opts && opts.capture);
      const m = cap ? winCap : winBub;
      m.get(type)?.delete(fn);
    },
  };
  doc.defaultView = win;
  win.window = win;
  win.self = win;
  win.top = win;

  const sandbox = {
    window: win,
    self: win,
    top: win,
    document: doc,
    location: win.location,
    localStorage: win.localStorage,
    navigator: win.navigator,
    performance: win.performance,
    innerWidth: win.innerWidth,
    innerHeight: win.innerHeight,
    devicePixelRatio: 1,
    addEventListener: win.addEventListener.bind(win),
    removeEventListener: win.removeEventListener.bind(win),
    getComputedStyle: win.getComputedStyle,
    matchMedia: win.matchMedia,
    CSS: win.CSS,
    MutationObserver: MockMO,
    ResizeObserver: win.ResizeObserver,
    KeyboardEvent: win.KeyboardEvent,
    Date: fakeDate,
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
    setInterval: fakeSetInterval,
    clearInterval: fakeClearInterval,
    requestAnimationFrame: fakeRaf,
    cancelAnimationFrame: fakeCancelRaf,
    Float32Array, Uint16Array, Uint8Array, Uint8ClampedArray, Uint32Array, Int32Array,
    Map, Set, WeakMap, WeakSet, Array, Object, String, Number, Boolean, Math, JSON, RegExp, Error, TypeError, Function, Promise, Intl,
    encodeURIComponent, parseFloat, parseInt, isFinite, isNaN, console,
    atob: (b64) => Buffer.from(String(b64), 'base64').toString('binary'),
  };
  sandbox.globalThis = sandbox;
  win.globalThis = sandbox;
  vm.createContext(sandbox);

  return {
    sandbox,
    win,
    doc,
    html,
    body,
    makeEl,
    createTextNode,
    createEvent,
    advanceTime,
    triggerMutations,
    getObservedCalls: () => observedCalls.slice(),
    getCounts: () => ({
      docListeners: countMap(docCap) + countMap(docBub),
      winListeners: countMap(winCap) + countMap(winBub),
      activeTimers: timers.size,
      activeIntervals: intervals.size,
      activeObservers: observers.size,
    }),
  };
}

test('style.css: zero -webkit-mask:var(--_m0) / background:var(--_x0), CSSOM-safe masks, 0 :has(), 0 non-ASCII & Ch1 9-lang < 549,500 B', () => {
  const css = fs.readFileSync(path.join(ROOT_DIR, 'style.css'), 'utf8');
  assert.equal(css.includes('-webkit-mask:var(--_m0)'), false, 'must not contain CSSOM-dropped -webkit-mask:var(--_m0)');
  assert.equal(css.includes('--_m0'), false, 'must remove obsolete --_m0 token');
  assert.equal(css.includes('background:var(--_x0)'), false, 'must not contain background:var(--_x0) shorthand');
  assert.equal(css.includes('background-color:var(--_x0)'), true, 'input-cancel-button must use background-color:var(--_x0)');
  const safeMasks = css.match(/mask:linear-gradient\(#000 0 0\) content-box exclude,linear-gradient\(#000 0 0\);/g) || [];
  assert.equal(
    safeMasks.length,
    1,
    'remaining 1 border mask must use CSSOM round-trip safe mask syntax (5 removed vs main: 2 slider/crystal + 2 dead prism-mirror/prism-box + 1 scroll-bottom rainbow border mask)'
  );
  assert.equal(/:has\(/.test(css), false, 'style.css must have 0 :has()');
  assert.equal(/[^\x00-\x7F]/.test(css), false, 'style.css must be 100% ASCII');

  const langs = ['auto', 'zh-CN', 'zh-TW', 'en', 'ja', 'ko', 'es', 'fr', 'de'];
  for (const lang of langs) {
    const expr = cdp.buildInjectExpression({ ...cdp.DEFAULT_CONFIG, language: lang }, { bundleCachePath: '' });
    const bytes = Buffer.byteLength(expr, 'utf8');
    assert.ok(bytes < 549500, `Channel 1 (${lang}) must be strictly < 549,500 B, got ${bytes}`);
    if (lang === 'auto') {
      assert.ok(bytes < 547500, `Channel 1 (auto) must keep >= 2 KB headroom under 549,500 B (< 547,500 B), got ${bytes}`);
    }
  }
});

test('model-glyph-crystal & ui-runtime: readButtonLabelWithoutGlyph skips glyph/running suffix; locked/session-switch never misfires Hero D fiber pulse while unlocked same-session switch still fires', () => {
  const env = createDomSandbox({ pathname: '/conv-a' });
  const glyphSrc = fs.readFileSync(path.join(ROOT_DIR, 'model-glyph-crystal.js'), 'utf8');
  vm.runInContext(glyphSrc, env.sandbox);
  const mgc = env.sandbox.__agPrismModelGlyphCrystal;
  assert.ok(mgc && typeof mgc.readButtonLabelWithoutGlyph === 'function');

  // 1) Visible text ignores .ag-cs-model-glyph and running aria-label suffix
  const btn = env.makeEl('button', {
    attrs: {
      'data-testid': 'model-selector-trigger',
      'aria-label': 'Gemini 4 Carbon (High)',
    },
  });
  const glyphSpan = env.makeEl('span', { className: 'ag-cs-model-glyph', text: 'G' });
  const labelSpan = env.makeEl('span', { text: 'Gemini 4 Carbon (High)' });
  btn.appendChild(glyphSpan);
  btn.appendChild(labelSpan);

  const sigIdle = mgc.readButtonLabelWithoutGlyph(btn);
  assert.equal(sigIdle, 'Gemini 4 Carbon (High)');

  btn.setAttribute('aria-label', 'Gemini 4 Carbon (High), model cannot be changed while agent is running');
  assert.equal(mgc.readButtonLabelWithoutGlyph(btn), sigIdle, 'running aria-label must not mutate visible signature');

  // 2) Empty visible text falls back to data-model-label first, then stripped aria-label
  const emptyBtn = env.makeEl('button', {
    attrs: {
      'data-model-label': 'Gemini 4 Neon (Medium)',
      'aria-label': 'Gemini 4 Neon (Medium), model cannot be changed while running',
    },
  });
  assert.equal(mgc.readButtonLabelWithoutGlyph(emptyBtn), 'Gemini 4 Neon (Medium)');
  emptyBtn.removeAttribute('data-model-label');
  assert.equal(mgc.readButtonLabelWithoutGlyph(emptyBtn), 'Gemini 4 Neon (Medium)');

  // 3) Full ui-runtime syncComposers Hero D guard test
  const runtimeEnv = createDomSandbox({ pathname: '/conv-1' });
  const convView = runtimeEnv.makeEl('div', { attrs: { 'data-testid': 'conversation-view' } });
  const inputBox = runtimeEnv.makeEl('div', { attrs: { 'data-testid': 'agent-input-box' } });
  const card = runtimeEnv.makeEl('div', { className: 'surface-composer-card' });
  const trigger = runtimeEnv.makeEl('button', {
    attrs: { 'data-testid': 'model-selector-trigger', 'aria-label': 'Gemini 4 Carbon (High)' },
    text: 'Gemini 4 Carbon (High)',
  });
  card.appendChild(trigger);
  inputBox.appendChild(card);
  convView.appendChild(inputBox);
  runtimeEnv.body.appendChild(convView);

  const injectExpr = cdp.buildInjectExpression({ lang: 'zh-CN', motionLevel: 'ultra' });
  const res = vm.runInContext(injectExpr, runtimeEnv.sandbox);
  assert.equal(res.status, 'ok');
  assert.equal(card.hasAttribute('data-ag-cs-fiber-camp'), false, 'initial mount must not fire fiber pulse');

  // Adding running aria-label + disabled (turn start / end) must NOT misfire fiber pulse
  trigger.setAttribute('disabled', '');
  trigger.setAttribute('aria-label', 'Gemini 4 Carbon (High), model cannot be changed while agent is running');
  runtimeEnv.win.__agClaudeStyle.sync();
  assert.equal(card.hasAttribute('data-ag-cs-fiber-camp'), false, 'locked aria-label must not fire fiber pulse');

  // Even if label changes while locked, fiber pulse must be blocked
  trigger.textContent = 'Claude Opus 4.6 Thinking';
  runtimeEnv.win.__agClaudeStyle.sync();
  assert.equal(card.hasAttribute('data-ag-cs-fiber-camp'), false, 'locked trigger must block Hero D fiber pulse');

  // Unlock back to idle (same label)
  trigger.removeAttribute('disabled');
  trigger.setAttribute('aria-label', 'Claude Opus 4.6 Thinking');
  runtimeEnv.win.__agClaudeStyle.sync();
  assert.equal(card.hasAttribute('data-ag-cs-fiber-camp'), false);

  // Switching conversation (pathname change) with a different model must NOT misfire fiber pulse
  runtimeEnv.win.location.pathname = '/conv-2';
  trigger.textContent = 'Gemini 4 Neon (High)';
  runtimeEnv.win.__agClaudeStyle.sync();
  assert.equal(card.hasAttribute('data-ag-cs-fiber-camp'), false, 'session switch must not misfire Hero D fiber pulse');

  // Same session, unlocked, switching model MUST fire Hero D fiber pulse normally
  trigger.textContent = 'Claude Opus 4.6 Thinking';
  runtimeEnv.win.__agClaudeStyle.sync();
  assert.equal(card.getAttribute('data-ag-cs-fiber-camp'), 'claude', 'unlocked same-session model switch must fire Hero D fiber pulse');

  vm.runInContext(cdp.REMOVE_EXPRESSION, runtimeEnv.sandbox);
});

test('ui-runtime binds pointermove on window in capture+passive mode, binds pointerleave on documentElement, and REMOVE_EXPRESSION unbinds both symmetrically', () => {
  const env = createDomSandbox({ pathname: '/conv-pointer-cap' });
  const winCapMove = [];
  const winRemovedMove = [];
  const origWinAdd = env.win.addEventListener.bind(env.win);
  const origWinRem = env.win.removeEventListener.bind(env.win);
  env.win.addEventListener = (type, fn, opts) => {
    if (type === 'pointermove') {
      winCapMove.push({
        fn,
        capture: typeof opts === 'boolean' ? opts : Boolean(opts && opts.capture),
        passive: Boolean(opts && typeof opts === 'object' && opts.passive),
      });
    }
    return origWinAdd(type, fn, opts);
  };
  env.win.removeEventListener = (type, fn, opts) => {
    if (type === 'pointermove') {
      winRemovedMove.push({
        fn,
        capture: typeof opts === 'boolean' ? opts : Boolean(opts && opts.capture),
        passive: Boolean(opts && typeof opts === 'object' && opts.passive),
      });
    }
    return origWinRem(type, fn, opts);
  };
  env.sandbox.addEventListener = env.win.addEventListener;
  env.sandbox.removeEventListener = env.win.removeEventListener;

  const rootAddedLeave = [];
  const rootRemovedLeave = [];
  const origRootAdd = env.html.addEventListener.bind(env.html);
  const origRootRem = env.html.removeEventListener.bind(env.html);
  env.html.addEventListener = (type, fn, opts) => {
    if (type === 'pointerleave') rootAddedLeave.push({ fn, passive: Boolean(opts && opts.passive) });
    return origRootAdd(type, fn, opts);
  };
  env.html.removeEventListener = (type, fn, opts) => {
    if (type === 'pointerleave') rootRemovedLeave.push({ fn, passive: Boolean(opts && opts.passive) });
    return origRootRem(type, fn, opts);
  };

  const injectExpr = cdp.buildInjectExpression({
    ...cdp.DEFAULT_CONFIG,
    lang: 'zh-CN',
    motionLevel: 'ultra',
    mascot: 'off',
    homeLayout: 'off',
  });
  const res = vm.runInContext(injectExpr, env.sandbox);
  assert.equal(res.status, 'ok');

  assert.ok(winCapMove.length >= 1, 'ui-runtime must register pointermove on window');
  assert.ok(
    winCapMove.some((e) => e.capture === true && e.passive === true),
    'ui-runtime must bind pointermove on window in capture + passive mode'
  );
  assert.ok(rootAddedLeave.length >= 1, 'ui-runtime must register pointerleave on documentElement');
  assert.ok(
    rootAddedLeave.every((e) => e.passive === true),
    'documentElement pointerleave listener must be passive'
  );

  vm.runInContext(cdp.REMOVE_EXPRESSION, env.sandbox);
  for (const added of winCapMove) {
    assert.ok(
      winRemovedMove.some((r) => r.fn === added.fn && r.capture === added.capture),
      'REMOVE_EXPRESSION must symmetrically unbind window capture pointermove listener'
    );
  }
  for (const added of rootAddedLeave) {
    assert.ok(
      rootRemovedLeave.some((r) => r.fn === added.fn),
      'REMOVE_EXPRESSION must symmetrically unbind documentElement pointerleave listener'
    );
  }
});
