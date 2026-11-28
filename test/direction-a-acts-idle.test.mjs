import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import {
  findChromiumBinary,
  runInHeadlessChromium,
  shouldRequireBrowser,
} from './helpers/chromium.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const cdp = require(path.join(ROOT, 'cdp.js'));
const rig = require(path.join(ROOT, 'dual-mascot-rig.js'));
const { createWorkbenchServer } = require(path.join(ROOT, 'workbench', 'server.cjs'));

const CHROME_BIN = findChromiumBinary();
const REQUIRE_BROWSER = shouldRequireBrowser();

function enableSyncedFakeTimers(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const origPerfNow = performance.now.bind(performance);
  const baseEpoch = Date.now();
  performance.now = () => Date.now() - baseEpoch + 1000;
  return () => {
    performance.now = origPerfNow;
  };
}

function tickBy(t, totalMs, stepMs = 100) {
  let rem = totalMs;
  while (rem > 0) {
    const d = Math.min(stepMs, rem);
    t.mock.timers.tick(d);
    rem -= d;
  }
}

function createRigMockDom({ width = 720, hidden = false, blurred = false, rect = null } = {}) {
  const htmlAttrs = new Map();
  if (blurred) htmlAttrs.set('data-ag-cs-win-blur', '1');
  const winListeners = new Map();
  const docListeners = new Map();
  const htmlListeners = new Map();
  let moCallback = null;
  let rafCount = 0;
  let rafPending = 0;
  let nextRafId = 1;
  const rafQueue = new Map();
  let hostRectCalls = 0;
  let stageRect = rect || { left: 100, top: 400, right: 100 + width, bottom: 444, width, height: 44 };

  const makeEl = (tag, w = width) => {
    const attrs = new Map();
    const listeners = new Map();
    const children = [];
    const ctx = {
      imageSmoothingEnabled: false,
      setTransform() {},
      clearRect() {},
      save() {},
      restore() {},
      translate() {},
      scale() {},
      rotate() {},
      beginPath() {},
      rect() {},
      clip() {},
      fillRect() {},
      drawImage() {},
    };
    const proto = {
      get clientWidth() { return this._w; },
      set clientWidth(v) { this._w = v; },
    };
    const el = Object.assign(Object.create(proto), {
      nodeType: 1,
      tagName: String(tag || 'DIV').toUpperCase(),
      _w: w,
      width: 96,
      height: 84,
      className: '',
      dataset: {},
      style: { display: '', zIndex: '', transform: '', transition: '', cursor: '', opacity: '', pointerEvents: '' },
      children,
      parentElement: null,
      isConnected: true,
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      removeAttribute(k) { attrs.delete(k); },
      hasAttribute(k) { return attrs.has(k); },
      appendChild(c) {
        c.parentElement = el;
        children.push(c);
        return c;
      },
      removeChild(c) {
        const i = children.indexOf(c);
        if (i >= 0) children.splice(i, 1);
        c.parentElement = null;
        return c;
      },
      remove() { el.parentElement?.removeChild?.(el); },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
      dispatch(type, ev = {}) {
        for (const fn of [...(listeners.get(type) || [])]) fn({ type, ...ev });
      },
      getContext(type) { return type === '2d' ? ctx : null; },
      getBoundingClientRect() {
        return { left: 0, top: 0, right: el.clientWidth, bottom: 44, width: el.clientWidth, height: 44 };
      },
      focus() {},
    });
    return el;
  };

  let docHidden = !!hidden;
  let winFocused = !blurred;

  const mockHtml = {
    getAttribute(k) { return htmlAttrs.has(k) ? htmlAttrs.get(k) : null; },
    setAttribute(k, v) {
      htmlAttrs.set(k, String(v));
      if (moCallback) moCallback([{ type: 'attributes', attributeName: k }]);
    },
    removeAttribute(k) {
      htmlAttrs.delete(k);
      if (moCallback) moCallback([{ type: 'attributes', attributeName: k }]);
    },
    hasAttribute(k) { return htmlAttrs.has(k); },
    addEventListener(type, fn) {
      if (!htmlListeners.has(type)) htmlListeners.set(type, new Set());
      htmlListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { htmlListeners.get(type)?.delete(fn); },
    dispatch(type, ev = {}) {
      for (const fn of [...(htmlListeners.get(type) || [])]) fn({ type, ...ev });
    },
  };

  let roCallback = null;
  const MockResizeObserver = class {
    constructor(cb) { roCallback = cb; }
    observe() {}
    disconnect() { roCallback = null; }
  };
  const origGlobalRO = globalThis.ResizeObserver;
  globalThis.ResizeObserver = MockResizeObserver;

  const winListenerOpts = [];
  const mockWin = {
    devicePixelRatio: 1,
    getComputedStyle(el) {
      return {
        display: el?.style?.display || 'block',
        visibility: el?.style?.visibility || 'visible',
      };
    },
    MutationObserver: class {
      constructor(cb) { moCallback = cb; }
      observe() {}
      disconnect() { moCallback = null; }
    },
    ResizeObserver: MockResizeObserver,
    addEventListener(type, fn, opts) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
      winListenerOpts.push({ type, opts });
    },
    removeEventListener(type, fn) { winListeners.get(type)?.delete(fn); },
    requestAnimationFrame(fn) {
      rafCount += 1;
      rafPending += 1;
      const id = nextRafId++;
      rafQueue.set(id, fn);
      const t = setTimeout(() => {
        if (!rafQueue.has(id)) return;
        rafQueue.delete(id);
        rafPending = Math.max(0, rafPending - 1);
        fn(Date.now());
      }, 16);
      rafQueue.set(`t:${id}`, t);
      return id;
    },
    cancelAnimationFrame(id) {
      if (rafQueue.has(id)) {
        rafQueue.delete(id);
        rafPending = Math.max(0, rafPending - 1);
      }
      const t = rafQueue.get(`t:${id}`);
      if (t) {
        clearTimeout(t);
        rafQueue.delete(`t:${id}`);
      }
    },
    dispatch(type, ev = {}) {
      if (type === 'blur') winFocused = false;
      if (type === 'focus') winFocused = true;
      for (const fn of [...(winListeners.get(type) || [])]) fn({ type, ...ev });
    },
  };

  const mockDoc = {
    documentElement: mockHtml,
    defaultView: mockWin,
    get hidden() { return docHidden; },
    get visibilityState() { return docHidden ? 'hidden' : 'visible'; },
    hasFocus() { return winFocused; },
    createElement(tag) {
      const el = makeEl(tag, width);
      el.ownerDocument = mockDoc;
      return el;
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { docListeners.get(type)?.delete(fn); },
    setHidden(v) {
      docHidden = !!v;
      for (const fn of [...(docListeners.get('visibilitychange') || [])]) fn({ type: 'visibilitychange' });
    },
  };

  let scrollBtnEl = null;
  const convViewEl = {
    nodeType: 1,
    querySelector(sel) {
      if (scrollBtnEl && String(sel).includes('agy-scroll-bottom')) return scrollBtnEl;
      return null;
    },
  };

  const host = mockDoc.createElement('div');
  host.clientWidth = width;
  host.closest = (sel) => (String(sel).includes('conversation-view') ? convViewEl : null);
  host.getBoundingClientRect = () => {
    hostRectCalls += 1;
    return { ...stageRect };
  };

  const setScrollButton = (cfg) => {
    if (!cfg) { scrollBtnEl = null; return null; }
    const sbAttrs = new Map(Object.entries(cfg.attrs || {}));
    const sbClasses = new Set(cfg.classes || ['agy-scroll-bottom']);
    const sbRect = { left: 344, top: 360, right: 376, bottom: 392, width: 32, height: 32, ...(cfg.rect || {}) };
    scrollBtnEl = {
      nodeType: 1,
      isConnected: cfg.isConnected !== false,
      hidden: !!cfg.hidden,
      style: { display: cfg.display || 'flex', visibility: cfg.visibility || 'visible' },
      hasAttribute: (k) => sbAttrs.has(k),
      classList: { contains: (c) => sbClasses.has(c) },
      getBoundingClientRect: () => ({ ...sbRect }),
    };
    return scrollBtnEl;
  };

  const triggerResize = (nextWidth) => {
    host.clientWidth = nextWidth;
    stageRect = { ...stageRect, right: stageRect.left + nextWidth, width: nextWidth };
    if (roCallback) roCallback([{ target: host, contentRect: { width: nextWidth, height: 44 } }]);
  };

  return {
    mockDoc,
    mockWin,
    mockHtml,
    host,
    triggerResize,
    setScrollButton,
    setStageRect(r) { stageRect = { ...stageRect, ...r }; },
    getHostRectCalls() { return hostRectCalls; },
    resetHostRectCalls() { hostRectCalls = 0; },
    getWinListeners(type) { return winListeners.get(type)?.size || 0; },
    getWinListenerOpts(type) { return winListenerOpts.filter((x) => x.type === type); },
    restore() {
      if (origGlobalRO === undefined) delete globalThis.ResizeObserver;
      else globalThis.ResizeObserver = origGlobalRO;
    },
    getRafStats() { return { rafCount, rafPending }; },
    resetRafCount() { rafCount = 0; },
  };
}

function createSplitPaneUiRuntimeHarness() {
  const store = new Map();
  const docListeners = new Map();
  let docRef = null;

  const makeEl = (tag, opts = {}) => {
    const attrs = new Map(Object.entries(opts.attrs || {}));
    const styleProps = new Map();
    const listeners = new Map();
    const children = [];
    const el = {
      nodeType: 1,
      tagName: String(tag || 'DIV').toUpperCase(),
      get ownerDocument() { return docRef; },
      dataset: {},
      parentElement: null,
      parentNode: null,
      children,
      childNodes: children,
      hidden: false,
      isConnected: true,
      clientWidth: opts.clientWidth ?? 720,
      clientHeight: opts.clientHeight ?? 400,
      offsetWidth: opts.clientWidth ?? 720,
      offsetHeight: opts.clientHeight ?? 400,
      scrollHeight: opts.scrollHeight ?? 1200,
      scrollTop: opts.scrollTop ?? 800,
      width: 0,
      height: 0,
      _ownText: opts.textContent || '',
      get textContent() {
        return children.length === 0 ? el._ownText : el._ownText + children.map((c) => c.textContent || '').join('');
      },
      set textContent(v) { el._ownText = String(v ?? ''); children.length = 0; },
      get id() { return attrs.get('id') || ''; },
      set id(v) { if (v) attrs.set('id', String(v)); else attrs.delete('id'); },
      get className() { return attrs.get('class') || ''; },
      set className(v) { attrs.set('class', String(v || '')); },
      classList: {
        add(...cs) {
          const cur = new Set(String(attrs.get('class') || '').split(/\s+/).filter(Boolean));
          for (const c of cs) cur.add(c);
          attrs.set('class', [...cur].join(' '));
        },
        remove(...cs) {
          const cur = new Set(String(attrs.get('class') || '').split(/\s+/).filter(Boolean));
          for (const c of cs) cur.delete(c);
          attrs.set('class', [...cur].join(' '));
        },
        contains(c) { return String(attrs.get('class') || '').split(/\s+/).includes(c); },
      },
      style: {
        display: '',
        setProperty(k, v) { styleProps.set(k, String(v)); },
        getPropertyValue(k) { return styleProps.get(k) || ''; },
        removeProperty(k) { styleProps.delete(k); },
      },
      getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
      setAttribute: (k, v) => attrs.set(k, String(v)),
      hasAttribute: (k) => attrs.has(k),
      removeAttribute: (k) => attrs.delete(k),
      appendChild(c) {
        if (!c) return c;
        if (c.parentNode && c.parentNode !== el) c.parentNode.removeChild?.(c);
        c.parentElement = el;
        c.parentNode = el;
        children.push(c);
        return c;
      },
      removeChild(c) {
        const i = children.indexOf(c);
        if (i >= 0) children.splice(i, 1);
        if (c) { c.parentElement = null; c.parentNode = null; }
        return c;
      },
      remove() { el.parentNode?.removeChild?.(el); },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
      dispatch(type, ev = {}) {
        for (const fn of [...(listeners.get(type) || [])]) fn({ type, target: el, ...ev });
      },
      getBoundingClientRect() {
        return { left: 0, top: 0, right: el.clientWidth, bottom: el.clientHeight, width: el.clientWidth, height: el.clientHeight };
      },
      getContext(type) {
        if (type !== '2d') return null;
        return {
          imageSmoothingEnabled: false,
          clearRect() {}, fillRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, setTransform() {}, drawImage() {},
        };
      },
      matches(sel) {
        return String(sel).split(',').map((s) => s.trim()).filter(Boolean).some((part) => {
          const leaf = part.split(/\s+/).pop() || '';
          if (!leaf || leaf.includes(':')) return false;
          const stripped = leaf.replace(/\[[^\]]*\]/g, '');
          const tagM = stripped.match(/^([a-z0-9_-]+)/i);
          if (tagM && el.tagName !== tagM[1].toUpperCase()) return false;
          for (const im of stripped.matchAll(/#((?:\\.|[a-zA-Z0-9_-])+)/g)) {
            if (el.id !== im[1].replace(/\\/g, '')) return false;
          }
          for (const cls of stripped.matchAll(/\.((?:\\.|[a-zA-Z0-9_-])+)/g)) {
            if (!el.classList.contains(cls[1].replace(/\\/g, ''))) return false;
          }
          for (const am of leaf.matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/g)) {
            if (!attrs.has(am[1])) return false;
            if (am[2] !== undefined && attrs.get(am[1]) !== am[2]) return false;
          }
          return true;
        });
      },
      closest(sel) {
        for (let cur = el; cur; cur = cur.parentElement) if (cur.matches?.(sel)) return cur;
        return null;
      },
      contains(other) {
        for (let cur = other; cur; cur = cur.parentElement) if (cur === el) return true;
        return false;
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (n) => {
          for (const c of n.children || []) {
            if (c.matches?.(sel)) out.push(c);
            walk(c);
          }
        };
        walk(el);
        return out;
      },
      querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
    };
    return el;
  };

  const html = makeEl('html');
  const head = makeEl('head');
  const body = makeEl('body', { attrs: { class: 'dark' } });
  html.appendChild(head);
  html.appendChild(body);

  const makePane = (id) => {
    const conv = makeEl('div', { attrs: { 'data-testid': 'conversation-view', 'data-cascade-id': id } });
    const vp = makeEl('div', { attrs: { 'data-testid': 'autoscroll-viewport' }, clientHeight: 400, scrollHeight: 1200, scrollTop: 800 });
    const ib = makeEl('div', { attrs: { 'data-testid': 'agent-input-box' } });
    const card = makeEl('div', { attrs: { class: 'surface-composer-card' } });
    const editor = makeEl('div', { attrs: { contenteditable: 'true' } });
    card.appendChild(editor);
    ib.appendChild(card);
    conv.appendChild(vp);
    conv.appendChild(ib);
    body.appendChild(conv);
    return { conv, vp, ib, card, editor };
  };

  const pane1 = makePane('pane-1');
  const pane2 = makePane('pane-2');

  const doc = {
    documentElement: html,
    head,
    body,
    hidden: false,
    visibilityState: 'visible',
    readyState: 'complete',
    activeElement: pane1.editor,
    hasFocus: () => true,
    createElement: (tag) => makeEl(tag),
    getElementById: (id) => html.querySelector(`#${id}`),
    querySelector: (sel) => html.querySelector(sel),
    querySelectorAll: (sel) => html.querySelectorAll(sel),
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { docListeners.get(type)?.delete(fn); },
    dispatch(type, ev) {
      for (const fn of [...(docListeners.get(type) || [])]) fn(ev);
    },
  };
  docRef = doc;

  const fakeRigMod = {
    mountDualMascotStage() {
      return { setState() {}, notify() {}, onUserType() {}, syncPowerState() {}, dispose() {} };
    },
  };

  const sandbox = {
    console, Date, Math, JSON, Map, Set, WeakMap, WeakSet, Promise, RegExp, Error, Array, Object, Number, String, Boolean, Symbol, URL, URLSearchParams,
    location: { href: 'http://127.0.0.1/', protocol: 'http:', host: '127.0.0.1', pathname: '/' },
    performance: { now: () => 1000 },
    navigator: { language: 'zh-CN', userAgent: 'Mozilla/5.0 (Macintosh)' },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: (el) => ({
      display: el.style?.display || 'block',
      visibility: 'visible',
      opacity: '1',
      pointerEvents: 'auto',
      position: 'relative',
      zIndex: 'auto',
      paddingBottom: '0px',
      getPropertyValue: (k) => el.style?.getPropertyValue?.(k) || '',
    }),
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    HTMLElement: function HTMLElement() {},
    Element: function Element() {},
    Node: { ELEMENT_NODE: 1 },
    document: doc,
    addEventListener() {},
    removeEventListener() {},
    __agDualMascotRig: fakeRigMod,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  doc.defaultView = sandbox;

  const expr = cdp.buildInjectExpression({ ...cdp.DEFAULT_CONFIG, mascot: 'dual' }, { bundleCachePath: '' });
  const res = vm.runInNewContext(expr, sandbox);
  assert.equal(res.status, 'ok');

  return {
    sandbox, doc, pane1, pane2,
    getStage: () => html.querySelector('.ag-cs-crab'),
    cleanup() { sandbox.__agPrism?.destroy?.(); },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. A: All 5 new DUETS trigger + gating (both visible / idle / focused / !reducedMotion)
//    + weight (~40%), no consecutive repeats, >=60s cooldown, narrow screen skips duets
// ─────────────────────────────────────────────────────────────────────────────
test('A.1 all 5 new DUETS execute cleanly, stay inside patrol bounds, and never repeat consecutively or violate >=60s cooldown', (t) => {
  const restoreClock = enableSyncedFakeTimers(t);
  const env = createRigMockDom({ width: 720 });
  const stage = rig.mountDualMascotStage(env.host, { camp: 'gemini', streaming: false, reducedMotion: false });
  try {
    // 1. Trigger each of the 5 new duets explicitly and check phases + bounds
    // highFive: walk in -> highFive + spark -> return home
    stage.triggerDemo('duet:highFive');
    assert.equal(stage.getLayoutSnapshot().lastInteraction.type, 'duet:highFive');
    t.mock.timers.tick(500);
    let snap = stage.getLayoutSnapshot();
    assert.ok(snap.actors.every((a) => a.pose === 'highFive' && a.sym === 'spark'), 'highFive duet must reach highFive+spark');
    t.mock.timers.tick(1800);

    // chase: runs back & forth inside patrol range (25% left bound when scroll-to-bottom hidden), ends in pant + puff
    stage.triggerDemo('duet:chase');
    assert.equal(stage.getLayoutSnapshot().lastInteraction.type, 'duet:chase');
    const minPatrolX = Math.round(720 * 0.25);
    const maxPatrolX = 720 - 88;
    for (let step = 0; step < 27; step++) {
      t.mock.timers.tick(100);
      const s = stage.getLayoutSnapshot();
      for (const a of s.actors) {
        assert.ok(a.x >= minPatrolX && a.x <= maxPatrolX, `chase actor ${a.id} x=${a.x} must stay within [${minPatrolX}, ${maxPatrolX}]`);
      }
    }
    t.mock.timers.tick(150);
    snap = stage.getLayoutSnapshot();
    assert.ok(snap.actors.every((a) => a.pose === 'pant' && a.sym === 'puff'), 'chase must conclude with both panting (pant + puff)');
    t.mock.timers.tick(1200);

    // pokeClaw: cat reaches -> clawd snaps -> cat hops back with ! -> both happy
    stage.triggerDemo('duet:pokeClaw');
    snap = stage.getLayoutSnapshot();
    assert.equal(snap.actors.find((a) => a.id === 'cat').pose, 'pokeReach');
    t.mock.timers.tick(580);
    assert.equal(stage.getLayoutSnapshot().actors.find((a) => a.id === 'clawd').pose, 'clawSnap');
    t.mock.timers.tick(160);
    const catHop = stage.getLayoutSnapshot().actors.find((a) => a.id === 'cat');
    assert.equal(catHop.pose, 'pokeHop');
    assert.equal(catHop.sym, 'bang');
    t.mock.timers.tick(820);
    snap = stage.getLayoutSnapshot();
    assert.ok(snap.actors.every((a) => a.pose === 'happy'), 'pokeClaw must finish with both happy');
    t.mock.timers.tick(1100);

    // butterflyWatch: both track butterfly -> cat pounces -> tilt + happy
    stage.triggerDemo('duet:butterflyWatch');
    snap = stage.getLayoutSnapshot();
    assert.ok(snap.actors.every((a) => a.pose === 'bfWatch'), 'butterflyWatch starts with both tracking butterfly');
    t.mock.timers.tick(1850);
    assert.equal(stage.getLayoutSnapshot().actors.find((a) => a.id === 'cat').pose, 'bfPounce', 'cat must pounce at butterfly');
    t.mock.timers.tick(650);
    assert.equal(stage.getLayoutSnapshot().actors.find((a) => a.id === 'cat').pose, 'tilt', 'cat misses butterfly with tilt');
    t.mock.timers.tick(700);

    // yawnContagion: first yawns, 0.6-1.0s later second yawns
    stage.triggerDemo('duet:yawnContagion');
    snap = stage.getLayoutSnapshot();
    const initialYawners = snap.actors.filter((a) => a.pose === 'yawn').map((a) => a.id);
    assert.equal(initialYawners.length, 1, 'yawnContagion must start with exactly 1 actor yawning');
    t.mock.timers.tick(500);
    assert.equal(stage.getLayoutSnapshot().actors.filter((a) => a.pose === 'yawn').length, 1, 'second actor must NOT yawn before 0.6s');
    t.mock.timers.tick(550);
    assert.equal(stage.getLayoutSnapshot().actors.filter((a) => a.pose === 'yawn').length, 2, 'second actor must catch yawn within 0.6-1.0s');
    t.mock.timers.tick(1200);
  } finally {
    stage.dispose();
    env.restore();
    restoreClock();
  }
});

test('A.1b chaseBoundsX & chase displacement: 25% left bound when scroll-to-bottom hidden, button-right + 12px when visible, and real >=120px cumulative / >=100px span sprint', (t) => {
  const restoreClock = enableSyncedFakeTimers(t);
  const env = createRigMockDom({ width: 640, rect: { left: 100, top: 400, right: 740, bottom: 444, width: 640, height: 44 } });
  const stage = rig.mountDualMascotStage(env.host, { camp: 'gemini', streaming: false, reducedMotion: false });
  try {
    // 1. Scroll-to-bottom button absent/hidden -> minX = round(w * 0.25) = 160, maxX = 640 - 88 = 552
    let snap = stage.getLayoutSnapshot();
    assert.equal(snap.chaseBounds.scrollBtnVisible, false);
    assert.equal(snap.chaseBounds.minX, Math.round(640 * 0.25));
    assert.equal(snap.chaseBounds.maxX, 640 - 88);
    assert.ok(snap.chaseBounds.maxX - snap.chaseBounds.minX >= 220);

    // Run chase with button hidden -> track per-actor minX, maxX, and cumulative displacement
    const trackChase = (expectedMinX, expectedMaxX) => {
      stage.triggerDemo('resetIdle');
      const startSnap = stage.getLayoutSnapshot();
      const prev = new Map(startSnap.actors.map((a) => [a.id, a.x]));
      const lo = new Map(startSnap.actors.map((a) => [a.id, a.x]));
      const hi = new Map(startSnap.actors.map((a) => [a.id, a.x]));
      const cum = new Map(startSnap.actors.map((a) => [a.id, 0]));
      stage.triggerDemo('duet:chase');
      for (let i = 0; i < 36; i++) {
        t.mock.timers.tick(100);
        const s = stage.getLayoutSnapshot();
        for (const a of s.actors) {
          assert.ok(a.x >= expectedMinX && a.x <= expectedMaxX, `chase ${a.id} x=${a.x} must stay inside [${expectedMinX}, ${expectedMaxX}]`);
          cum.set(a.id, cum.get(a.id) + Math.abs(a.x - prev.get(a.id)));
          prev.set(a.id, a.x);
          lo.set(a.id, Math.min(lo.get(a.id), a.x));
          hi.set(a.id, Math.max(hi.get(a.id), a.x));
        }
      }
      const out = {};
      for (const id of prev.keys()) out[id] = { span: hi.get(id) - lo.get(id), cumulative: cum.get(id), minX: lo.get(id), maxX: hi.get(id) };
      t.mock.timers.tick(400);
      return out;
    };

    const hiddenStats = trackChase(Math.round(640 * 0.25), 640 - 88);
    for (const [id, st] of Object.entries(hiddenStats)) {
      assert.ok(st.span >= 100, `button-hidden chase ${id} visual span ${st.span}px must be >= 100px`);
      assert.ok(st.cumulative >= 120, `button-hidden chase ${id} cumulative displacement ${st.cumulative}px must be >= 120px`);
    }

    // 2. Scroll-to-bottom button visible (right=436 in viewport, stage.left=100 -> sbRight-stageLeft+12 = 348)
    env.setScrollButton({ rect: { left: 404, top: 360, right: 436, bottom: 392, width: 32, height: 32 } });
    snap = stage.getLayoutSnapshot();
    const expectedVisMinX = Math.ceil(436 - 100 + 12);
    assert.equal(snap.chaseBounds.scrollBtnVisible, true);
    assert.equal(snap.chaseBounds.minX, expectedVisMinX);
    assert.equal(snap.chaseBounds.maxX, 640 - 88);

    // Run chase with button visible on 720px stage (span >= 220px) -> strictly >= buttonRight + 12 & cumulative >= 120px
    env.triggerResize(720);
    env.setScrollButton({ rect: { left: 444, top: 360, right: 476, bottom: 392, width: 32, height: 32 } });
    const visMin720 = Math.ceil(476 - 100 + 12); // 388
    const visMax720 = 720 - 88; // 632 (span = 244 >= 220)
    assert.equal(stage.getLayoutSnapshot().chaseBounds.minX, visMin720);
    const visStats = trackChase(visMin720, visMax720);
    for (const [id, st] of Object.entries(visStats)) {
      assert.ok(st.minX >= visMin720, `button-visible chase ${id} minX=${st.minX} must stay >= ${visMin720}`);
      assert.ok(st.cumulative >= 120, `button-visible chase (span>=220) ${id} cumulative ${st.cumulative}px must be >= 120px`);
      assert.ok(st.span >= 100, `button-visible chase (span>=220) ${id} span ${st.span}px must be >= 100px`);
    }

    // 3. Hiding the scroll-to-bottom button (display:none or hidden) relaxes left bound back to 25%
    env.setScrollButton({ hidden: true, rect: { left: 444, top: 360, right: 476, bottom: 392, width: 32, height: 32 } });
    assert.equal(stage.getLayoutSnapshot().chaseBounds.scrollBtnVisible, false);
    assert.equal(stage.getLayoutSnapshot().chaseBounds.minX, Math.round(720 * 0.25));

    env.setScrollButton({ display: 'none', rect: { left: 444, top: 360, right: 476, bottom: 392, width: 32, height: 32 } });
    assert.equal(stage.getLayoutSnapshot().chaseBounds.scrollBtnVisible, false);
    assert.equal(stage.getLayoutSnapshot().chaseBounds.minX, Math.round(720 * 0.25));
  } finally {
    stage.dispose();
    env.restore();
    restoreClock();
  }
});

test('A.2 auto theater picks duets ~40% when both visible/idle/focused, enforces no-consecutive-repeat & >=60s cooldown on new duets, and skips duets when narrow/blurred/reducedMotion', (t) => {
  const restoreClock = enableSyncedFakeTimers(t);
  const origRand = Math.random;
  let seed = 424242;
  Math.random = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const env = createRigMockDom({ width: 720 });
  const stage = rig.mountDualMascotStage(env.host, { camp: 'gemini', streaming: false, reducedMotion: false });
  try {
    const newDuetSet = new Set(['highFive', 'chase', 'pokeClaw', 'butterflyWatch', 'yawnContagion']);
    const seenNew = new Set();
    const lastNewAt = new Map();
    let prevDuet = '';
    let prevAt = -1;
    let totalDuets = 0;

    // Simulate ~220 sample steps (<4.6s min theater interval) so every single duet firing is observed without skipping
    for (let i = 0; i < 220; i++) {
      // Keep awake via activity ping every ~20s without breaking theater cadence
      if (i % 5 === 0) stage.notify('activity');
      tickBy(t, 4200, 500);
      const snap = stage.getLayoutSnapshot();
      const li = snap.lastInteraction;
      if (li && typeof li.type === 'string' && li.type.startsWith('duet:') && li.at !== prevAt) {
        const name = li.type.slice(5);
        totalDuets += 1;
        assert.notEqual(name, prevDuet, `duet ${name} must NEVER repeat consecutively`);
        if (newDuetSet.has(name)) {
          seenNew.add(name);
          if (lastNewAt.has(name)) {
            const elapsed = li.at - lastNewAt.get(name);
            assert.ok(elapsed >= 59900, `new duet ${name} re-triggered too soon (${elapsed}ms < 60000ms)`);
          }
          lastNewAt.set(name, li.at);
        }
        prevDuet = name;
        prevAt = li.at;
      }
    }
    assert.ok(totalDuets >= 12, `expected substantial duet cadence (~40%), saw ${totalDuets} duets`);
    assert.equal(seenNew.size, 5, `all 5 new duets must be reachable via auto theater, saw: ${[...seenNew].join(', ')}`);

    // Narrow screen (<380px hides Cat) -> auto theater MUST NOT trigger duets, keeps solo daily
    env.triggerResize(340);
    t.mock.timers.tick(50);
    assert.equal(stage.getLayoutSnapshot().narrowCatHidden, true);
    const duetAtBeforeNarrow = stage.getLayoutSnapshot().lastInteraction.at;
    for (let i = 0; i < 12; i++) {
      stage.notify('activity');
      t.mock.timers.tick(7300);
      const li = stage.getLayoutSnapshot().lastInteraction;
      if (li.at !== duetAtBeforeNarrow) {
        assert.ok(!String(li.type).startsWith('duet:'), `narrow screen must NEVER run duet (got ${li.type})`);
      }
    }

    // Blurred window -> auto theater stops
    env.triggerResize(720);
    t.mock.timers.tick(50);
    env.mockWin.dispatch('blur');
    const atBlur = stage.getLayoutSnapshot().lastInteraction.at;
    t.mock.timers.tick(20000);
    assert.equal(stage.getLayoutSnapshot().lastInteraction.at, atBlur, 'blurred window must not run idle theater');

    // Reduced motion -> auto theater stops
    env.mockWin.dispatch('focus');
    stage.setState({ reducedMotion: true });
    const atRm = stage.getLayoutSnapshot().lastInteraction.at;
    t.mock.timers.tick(20000);
    assert.equal(stage.getLayoutSnapshot().lastInteraction.at, atRm, 'reducedMotion must not run idle theater');
  } finally {
    Math.random = origRand;
    stage.dispose();
    env.restore();
    restoreClock();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. A.6: cuddleDoze enter/exit, shared single Zzz, DOZE_TICK 400ms, solo fallback
// ─────────────────────────────────────────────────────────────────────────────
test('A.6 cuddleDoze snuggles both pets with ONE shared Zzz after yawn, widens heartbeat to 400ms, wakes with staggered stretch + return home, and falls back to solo doze when narrow/single', (t) => {
  const restoreClock = enableSyncedFakeTimers(t);
  const env = createRigMockDom({ width: 720 });
  const stage = rig.mountDualMascotStage(env.host, { camp: 'gemini', streaming: false, reducedMotion: false });
  try {
    const restSnap = stage.getLayoutSnapshot();
    const restGap = Math.abs(restSnap.actors[0].x - restSnap.actors[1].x);
    assert.ok(restGap >= 60, `rest gap should be ~66px (got ${restGap})`);

    // Let idle timeout trigger natural startDoze(false) (45s day / 30s night)
    tickBy(t, 45200, 500);
    let snap = stage.getLayoutSnapshot();
    assert.equal(snap.dozing, true, 'must enter dozing after idle timeout');
    assert.equal(snap.cuddleDozing, false, 'yawn plays before cuddling');

    // Wait for staggered yawns to finish -> pets snuggle together & widen to 400ms DOZE_TICK
    tickBy(t, 2500, 100);
    snap = stage.getLayoutSnapshot();
    assert.equal(snap.dozing, true);
    assert.equal(snap.cuddleDozing, true, 'both visible actors must cuddle after yawns');
    assert.equal(snap.perf.timerIntervalMs, 400, 'cuddleDoze must preserve 400ms DOZE_TICK');
    const cuddleGap = Math.abs(snap.actors[0].x - snap.actors[1].x);
    assert.ok(cuddleGap < restGap, `cuddle gap (${cuddleGap}) must be closer than rest gap (${restGap})`);
    assert.ok(cuddleGap >= 46 && cuddleGap <= 54, `cuddle gap (${cuddleGap}) must sit side-by-side without overlapping`);

    // Strictly ONE shared Zzz group (NOT two overlapping!) across multiple doze ticks
    for (let i = 0; i < 6; i++) {
      const s = stage.getLayoutSnapshot();
      const zActors = s.actors.filter((a) => a.sym && /dozeZ|sleepBubble/.test(a.sym));
      assert.ok(zActors.length <= 1, `cuddleDoze must emit at most ONE shared Zzz group, got ${zActors.length}`);
      if (zActors.length === 1) assert.equal(zActors[0].id, s.cuddleZzzId);
      t.mock.timers.tick(400);
    }

    // Wake up -> staggered stretch, then return to rest positions
    stage.notify('activity');
    snap = stage.getLayoutSnapshot();
    assert.equal(snap.dozing, false);
    assert.equal(snap.cuddleDozing, false);
    assert.equal(snap.perf.timerIntervalMs, 100);
    assert.ok(snap.actors.some((a) => a.pose === 'stretch'), 'first actor must stretch on wake');
    t.mock.timers.tick(250);
    assert.ok(stage.getLayoutSnapshot().actors.every((a) => a.pose === 'stretch'), 'second actor must stretch staggered on wake');
    t.mock.timers.tick(1400);
    const backSnap = stage.getLayoutSnapshot();
    const backGap = Math.abs(backSnap.actors[0].x - backSnap.actors[1].x);
    assert.ok(Math.abs(backGap - restGap) <= 2, `must return to rest positions after wake (gap=${backGap}, expected=${restGap})`);

    // Solo fallback when narrow screen hides Cat (<380px): stays solo doze (cuddleDozing=false)
    env.triggerResize(340);
    t.mock.timers.tick(50);
    stage.triggerDemo('doze');
    snap = stage.getLayoutSnapshot();
    assert.equal(snap.dozing, true);
    assert.equal(snap.cuddleDozing, false, 'single visible actor must NOT enter cuddleDoze');
    assert.equal(snap.perf.timerIntervalMs, 400);
  } finally {
    stage.dispose();
    env.restore();
    restoreClock();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. B.1: Typing reaction (both look down, idle partner nods once per >1.2s burst,
//    worker keeps per-key nod & ?/!, 1.5s reset, >200 chars -> idle partner readAlong)
// ─────────────────────────────────────────────────────────────────────────────
test('B.1 onUserType makes BOTH pets look down at composer, idle partner nods once per >1.2s burst, resets after 1.5s, and switches idle partner to readAlong on >200 chars', (t) => {
  const restoreClock = enableSyncedFakeTimers(t);
  const env = createRigMockDom({ width: 720 });
  // camp=claude => worker=clawd, idle partner=cat
  const stage = rig.mountDualMascotStage(env.host, { camp: 'claude', streaming: false, reducedMotion: false });
  try {
    // 1. First key in burst -> BOTH look down, BOTH nod (partner burstNodCount = 1)
    stage.onUserType('h');
    let snap = stage.getLayoutSnapshot();
    assert.equal(snap.gaze.typing, true);
    for (const a of snap.actors) {
      assert.ok(['downL', 'down', 'downR'].includes(a.eye), `${a.id} must look down at composer (got ${a.eye})`);
    }
    assert.equal(snap.actors.find((a) => a.id === 'clawd').nodActive, true, 'worker nods on key');
    assert.equal(snap.actors.find((a) => a.id === 'cat').nodActive, true, 'idle partner nods on start of typing burst');
    assert.equal(snap.actors.find((a) => a.id === 'cat').burstNodCount, 1);

    // 2. Subsequent keys within 1.2s (after 200ms nod ends) -> worker nods again, idle partner does NOT nod again!
    t.mock.timers.tick(250);
    stage.onUserType('he');
    snap = stage.getLayoutSnapshot();
    assert.equal(snap.actors.find((a) => a.id === 'clawd').nodActive, true, 'worker nods on every key');
    assert.equal(snap.actors.find((a) => a.id === 'cat').nodActive, false, 'idle partner must NOT nod on every key inside same burst');
    assert.equal(snap.actors.find((a) => a.id === 'cat').burstNodCount, 1);

    // 3. Pause > 1.2s (but < 1.5s) -> new burst starts, idle partner nods ONCE again!
    t.mock.timers.tick(1300);
    stage.onUserType('hel');
    snap = stage.getLayoutSnapshot();
    assert.equal(snap.actors.find((a) => a.id === 'cat').nodActive, true, 'new burst (>1.2s gap) triggers 1 partner nod');
    assert.equal(snap.actors.find((a) => a.id === 'cat').burstNodCount, 2);

    // 4. Long text (> 200 chars) -> idle partner switches to readAlong, worker stays normal
    t.mock.timers.tick(200);
    stage.onUserType('x'.repeat(210));
    snap = stage.getLayoutSnapshot();
    assert.equal(snap.actors.find((a) => a.id === 'cat').pose, 'readAlong', 'idle partner must switch to readAlong for >200 chars');
    assert.notEqual(snap.actors.find((a) => a.id === 'clawd').pose, 'readAlong');

    // 5. Worker keeps ? and ! reactions
    stage.onUserType('really?');
    assert.equal(stage.getLayoutSnapshot().actors.find((a) => a.id === 'clawd').pose, 'tilt');
    stage.onUserType('wow!');
    assert.equal(stage.getLayoutSnapshot().actors.find((a) => a.id === 'clawd').pose, 'wow');

    // 6. Stop typing for 1.5s -> eyes return straight & readAlong clears
    tickBy(t, 1600, 100);
    snap = stage.getLayoutSnapshot();
    assert.equal(snap.gaze.typing, false);
    for (const a of snap.actors) {
      assert.equal(a.eye, 'open', `${a.id} eyes must return straight after 1.5s (got ${a.eye})`);
      assert.notEqual(a.pose, 'readAlong');
    }
  } finally {
    stage.dispose();
    env.restore();
    restoreClock();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. B.2: Pointer gaze (buckets, >60px body turn, 120ms throttle, 0 layout reads,
//    0 redundant redraws, 4s reset, out-of-range reset, blur/hidden/doze/clip/drag skip, 0 rAF)
// ─────────────────────────────────────────────────────────────────────────────
test('B.2 pointer gaze buckets eyes & turns body >60px, uses 1 passive window pointermove throttled >=120ms, 0 layout reads during moves, 0 redundant redraws, resets after 4s or leave, and pauses on blur/hidden/doze/clip', (t) => {
  const restoreClock = enableSyncedFakeTimers(t);
  const env = createRigMockDom({ width: 720, rect: { left: 100, top: 400, right: 820, bottom: 444, width: 720, height: 44 } });
  const stage = rig.mountDualMascotStage(env.host, { camp: 'gemini', streaming: false, reducedMotion: false });
  try {
    // Strictly ONE passive window pointermove listener
    assert.equal(env.getWinListeners('pointermove'), 1, 'rig must register strictly ONE window pointermove listener');
    const pmOpts = env.getWinListenerOpts('pointermove');
    assert.equal(pmOpts[0]?.opts?.passive, true, 'window pointermove listener must be passive');

    // Reset counters AFTER mount (stage rect is already cached at mount!)
    env.resetHostRectCalls();
    env.resetRafCount();

    const snap0 = stage.getLayoutSnapshot();
    const clawdCx = 100 + snap0.actors.find((a) => a.id === 'clawd').worldCx; // ~708
    const catCx = 100 + snap0.actors.find((a) => a.id === 'cat').worldCx; // ~774
    const eyeY = 400 + 44 - 22; // 422

    // 1. Left & far (>60px left of both) -> openL + turnL
    env.mockWin.dispatch('pointermove', { clientX: clawdCx - 120, clientY: eyeY });
    let snap = stage.getLayoutSnapshot();
    assert.equal(env.getHostRectCalls(), 0, 'pointermove must perform 0 getBoundingClientRect calls using cached rect');
    assert.equal(env.getRafStats().rafCount, 0, 'pointer gaze must schedule 0 rAF');
    assert.equal(snap.gaze.active, true);
    for (const a of snap.actors) {
      assert.equal(a.eye, 'openL', `${a.id} must look left`);
      assert.equal(a.bodyTurn, 'turnL', `${a.id} must turn body left when pointer >60px left`);
    }

    // 2. Throttle check: another move 50ms later (<120ms) MUST be ignored!
    t.mock.timers.tick(50);
    env.mockWin.dispatch('pointermove', { clientX: catCx + 120, clientY: eyeY });
    assert.equal(stage.getLayoutSnapshot().actors[0].eye, 'openL', 'move within 120ms throttle window must be ignored');

    // 3. After >=120ms: move right (>60px right of both, within stage.right + 280) -> openR + turnR
    t.mock.timers.tick(80);
    env.mockWin.dispatch('pointermove', { clientX: catCx + 120, clientY: eyeY });
    snap = stage.getLayoutSnapshot();
    for (const a of snap.actors) {
      assert.equal(a.eye, 'openR', `${a.id} must look right`);
      assert.equal(a.bodyTurn, 'turnR', `${a.id} must turn body right when pointer >60px right`);
    }

    // 4. Same bucket move after >=120ms -> ZERO redundant canvas redraws!
    const drawsBeforeSameBucket = snap.perf.canvasDraws;
    t.mock.timers.tick(150);
    env.mockWin.dispatch('pointermove', { clientX: catCx + 124, clientY: eyeY + 2 });
    assert.equal(stage.getLayoutSnapshot().perf.canvasDraws, drawsBeforeSameBucket, 'unchanged direction bucket must perform 0 redraws');

    // 5. Up & Down buckets (upL / up / upR and downL / down / downR)
    t.mock.timers.tick(150);
    env.mockWin.dispatch('pointermove', { clientX: clawdCx, clientY: eyeY - 90 });
    snap = stage.getLayoutSnapshot();
    assert.equal(snap.actors.find((a) => a.id === 'clawd').eye, 'up');
    assert.equal(snap.actors.find((a) => a.id === 'cat').eye, 'upL');

    t.mock.timers.tick(150);
    env.mockWin.dispatch('pointermove', { clientX: catCx, clientY: eyeY + 90 });
    snap = stage.getLayoutSnapshot();
    assert.equal(snap.actors.find((a) => a.id === 'cat').eye, 'down');
    assert.equal(snap.actors.find((a) => a.id === 'clawd').eye, 'downR');

    // Still 0 layout reads across all those moves!
    assert.equal(env.getHostRectCalls(), 0, 'all pointermove events without resize/scroll must do 0 getBoundingClientRect reads');

    // 6. Resize invalidates cached rect ONCE on next handled move, then 0 again
    env.mockWin.dispatch('resize');
    t.mock.timers.tick(150);
    env.mockWin.dispatch('pointermove', { clientX: catCx, clientY: eyeY + 90 });
    assert.equal(env.getHostRectCalls(), 1, 'resize must refresh cached stage rect once on next move');
    t.mock.timers.tick(150);
    env.mockWin.dispatch('pointermove', { clientX: clawdCx, clientY: eyeY - 90 });
    assert.equal(env.getHostRectCalls(), 1, 'subsequent moves must stay at 0 new layout reads');

    // 7. 4s inactivity resets eyes & body straight
    t.mock.timers.tick(4100);
    snap = stage.getLayoutSnapshot();
    assert.equal(snap.gaze.active, false);
    for (const a of snap.actors) {
      assert.equal(a.eye, 'open');
      assert.equal(a.bodyTurn, null);
    }

    // 8. Out-of-range pointer (> ±280px horizontal or > ±160px vertical) resets
    stage.triggerDemo('resetIdle');
    t.mock.timers.tick(150);
    env.mockWin.dispatch('pointermove', { clientX: clawdCx - 120, clientY: eyeY });
    assert.equal(stage.getLayoutSnapshot().gaze.active, true);
    t.mock.timers.tick(150);
    env.mockWin.dispatch('pointermove', { clientX: 820 + 300, clientY: eyeY });
    assert.equal(stage.getLayoutSnapshot().gaze.active, false, 'pointer outside ±280px range must reset gaze');

    // 9. Blurred window & document.hidden do NOT follow
    env.mockWin.dispatch('blur');
    t.mock.timers.tick(150);
    env.mockWin.dispatch('pointermove', { clientX: clawdCx - 120, clientY: eyeY });
    assert.equal(stage.getLayoutSnapshot().gaze.active, false, 'blurred window must not follow pointer');
    env.mockWin.dispatch('focus');

    env.mockDoc.setHidden(true);
    t.mock.timers.tick(150);
    env.mockWin.dispatch('pointermove', { clientX: clawdCx - 120, clientY: eyeY });
    assert.equal(stage.getLayoutSnapshot().gaze.active, false, 'document.hidden must not follow pointer');
    env.mockDoc.setHidden(false);

    // 10. Dozing does NOT follow pointer (stage pointerenter wakes it)
    stage.triggerDemo('doze');
    t.mock.timers.tick(150);
    env.mockWin.dispatch('pointermove', { clientX: clawdCx - 120, clientY: eyeY });
    assert.equal(stage.getLayoutSnapshot().dozing, true);
    assert.equal(stage.getLayoutSnapshot().gaze.active, false, 'dozing must not follow pointer');
    env.host.dispatch('pointerenter');
    assert.equal(stage.getLayoutSnapshot().dozing, false, 'pointer approaching stage still wakes doze');

    // 11. Active clip/duet does NOT follow pointer
    stage.triggerDemo('duet:pokeClaw');
    t.mock.timers.tick(150);
    env.mockWin.dispatch('pointermove', { clientX: clawdCx - 120, clientY: eyeY });
    assert.equal(stage.getLayoutSnapshot().gaze.active, false, 'playing clip/duet must not follow pointer');

    // Idle 0 rAF check
    assert.equal(env.getRafStats().rafCount, 0, 'entire pointer gaze & idle flow must schedule 0 rAF');
  } finally {
    stage.dispose();
    assert.equal(env.getWinListeners('pointermove'), 0, 'dispose must remove window pointermove listener');
    env.restore();
    restoreClock();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. B.3: Send reaction (hop + upward look sendWatch ~0.9s, NO salute/lookNod,
//    work-kind interrupts worker immediately, pure minis r:+m keeps crabsWave)
// ─────────────────────────────────────────────────────────────────────────────
test('B.3 send plays hop + upward sendWatch (~0.9s) instead of salute/lookNod, work-kind interrupts worker immediately, and r:+m keeps crabsWave', (t) => {
  const restoreClock = enableSyncedFakeTimers(t);
  const env = createRigMockDom({ width: 720 });
  const stage = rig.mountDualMascotStage(env.host, { camp: 'claude', streaming: false, reducedMotion: false });
  try {
    stage.notify('send');
    let snap = stage.getLayoutSnapshot();
    assert.equal(snap.lastInteraction.type, 'send');
    for (const a of snap.actors) {
      assert.equal(a.pose, 'sendWatch', `${a.id} must play sendWatch on send (not salute/lookNod)`);
      assert.notEqual(a.pose, 'salute');
      assert.notEqual(a.pose, 'lookNod');
    }

    // Next tick holds sendWatch through in-place hop sequence (squash -> lifted sendWatch)
    t.mock.timers.tick(110);
    snap = stage.getLayoutSnapshot();
    assert.ok(snap.actors.every((a) => a.pose === 'sendWatch'));

    // After ~0.4s holding upward look, after ~0.95s returns to idle
    t.mock.timers.tick(350);
    assert.ok(stage.getLayoutSnapshot().actors.every((a) => a.pose === 'sendWatch'));
    t.mock.timers.tick(600);
    assert.ok(stage.getLayoutSnapshot().actors.every((a) => a.pose !== 'sendWatch'), 'sendWatch must finish after ~0.9s');

    // Streaming + work-kind immediately interrupts worker's sendWatch & hop sequence
    stage.setState({ streaming: true });
    stage.notify('send');
    assert.equal(stage.getLayoutSnapshot().actors.find((a) => a.id === 'clawd').pose, 'sendWatch');
    stage.notify('work-kind', { kind: 'web' });
    assert.equal(stage.getLayoutSnapshot().actors.find((a) => a.id === 'clawd').pose, 'workWeb', 'work-kind must interrupt sendWatch immediately');

    // Pure mini-crabs r:+m keeps crabsWave
    stage.setState({ streaming: false, mascot: 'r:+m' });
    stage.notify('send');
    snap = stage.getLayoutSnapshot();
    assert.equal(snap.actors.length, 0);
    t.mock.timers.tick(200);
    assert.ok(stage.getLayoutSnapshot().minis.some((m) => m.act === 'wave'), 'r:+m send must trigger crabsWave');
  } finally {
    stage.dispose();
    env.restore();
    restoreClock();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. C: Scroll-up translucency in ui-runtime (enter >48, hysteresis >24..48, exit <=24,
//    split-pane isolation, CSS rules & reduced-motion no transition, overlay stacking)
// ─────────────────────────────────────────────────────────────────────────────
test('C ui-runtime scroll-up translucency enforces >48px enter / <=24px exit hysteresis, isolates split panes, and CSS rules match spec', () => {
  const h = createSplitPaneUiRuntimeHarness();
  try {
    const stage = h.getStage();
    assert.ok(stage, 'mascot stage must mount in primary pane1');
    // Starts at bottom (scrollTop=800, scrollHeight=1200, clientHeight=400 -> dist=0)
    assert.equal(stage.getAttribute('data-ag-mascot-scrolled'), null, 'at bottom must not be scrolled');

    // Scroll up 40px (dist=40 <= 48) -> stays opaque
    h.pane1.vp.scrollTop = 760;
    h.pane1.vp.dispatch('scroll');
    assert.equal(stage.getAttribute('data-ag-mascot-scrolled'), null, 'dist=40 must stay opaque');

    // Scroll up 50px (dist=50 > 48) -> enters scrolled translucency
    h.pane1.vp.scrollTop = 750;
    h.pane1.vp.dispatch('scroll');
    assert.equal(stage.getAttribute('data-ag-mascot-scrolled'), '1', 'dist=50 (>48) must set data-ag-mascot-scrolled="1"');

    // Hysteresis: scroll back down to dist=30 (>24) -> MUST stay translucent
    h.pane1.vp.scrollTop = 770;
    h.pane1.vp.dispatch('scroll');
    assert.equal(stage.getAttribute('data-ag-mascot-scrolled'), '1', 'dist=30 must stay translucent due to 24px hysteresis');

    // Scroll down to dist=24 (<=24) -> exits translucency
    h.pane1.vp.scrollTop = 776;
    h.pane1.vp.dispatch('scroll');
    assert.equal(stage.getAttribute('data-ag-mascot-scrolled'), null, 'dist=24 (<=24) must clear data-ag-mascot-scrolled');

    // Split-pane isolation: scrolling pane2 up to dist=400 must NOT fade pane1's active mascot!
    h.pane2.vp.scrollTop = 400;
    h.pane2.vp.dispatch('scroll');
    assert.equal(stage.getAttribute('data-ag-mascot-scrolled'), null, 'scrolling inactive split pane2 must not affect pane1 mascot');

    // Switching active pane to pane2 (which IS scrolled up dist=400) immediately adopts pane2's state
    h.doc.activeElement = h.pane2.editor;
    h.doc.dispatch('pointerdown', { type: 'pointerdown', target: h.pane2.editor });
    h.sandbox.__agPrism.sync();
    assert.equal(h.getStage().getAttribute('data-ag-mascot-scrolled'), '1', 'switching to scrolled-up pane2 must set scrolled attr');

    // Switching back to pane1 (at dist=24 -> not scrolled) restores opaque immediately
    h.doc.activeElement = h.pane1.editor;
    h.doc.dispatch('pointerdown', { type: 'pointerdown', target: h.pane1.editor });
    h.sandbox.__agPrism.sync();
    assert.equal(h.getStage().getAttribute('data-ag-mascot-scrolled'), null, 'switching back to bottom-aligned pane1 must clear scrolled attr');

    // Static CSS checks: opacity .35, pointer-events none, 180ms transition, reduced-motion transition:none, 100% ASCII
    const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
    assert.ok(css.includes('transition:opacity 180ms ease'), 'stage must have 180ms opacity transition');
    assert.ok(css.includes('.ag-cs-crab[data-ag-mascot-scrolled="1"]{opacity:.35 !important;pointer-events:none !important;'), 'scrolled rule must apply opacity .35 and pointer-events none');
    const rmLine = css.split('\n').find((l) => l.startsWith('@media (prefers-reduced-motion:reduce)')) || '';
    assert.ok(rmLine.includes('.ag-cs-crab') && rmLine.includes('transition:none !important'), 'prefers-reduced-motion must disable opacity transition on .ag-cs-crab');
  } finally {
    h.cleanup();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. E & G: Pixel & geometry audit for all new eyes, symbols, and poses
// ─────────────────────────────────────────────────────────────────────────────
test('E & G pixel audit: downL/down/downR eyes, puff/bangLow syms <=16px above head, and all 7 new poses grounded maxY=9 with 0 row gaps', () => {
  // New eyes exist on both Clawd & Cat with pure pixel grammar
  for (const k of ['downL', 'down', 'downR', 'upL', 'up', 'upR']) {
    assert.ok(rig.CLAWD_PARTS.eyes[k]?.rows?.length === 2, `CLAWD_PARTS.eyes.${k} must exist`);
    assert.ok(rig.CAT_PARTS.eyes[k]?.rows?.length === 2, `CAT_PARTS.eyes.${k} must exist`);
    assert.equal(rig.CAT_PARTS.eyes[k].oy, rig.CLAWD_PARTS.eyes[k].oy + 1);
  }
  // New symbols stay <=16px above head (PX=3 => oy >= -5)
  assert.ok(rig.SYMS.puff && rig.SYMS.puff.oy >= -5, `SYMS.puff oy=${rig.SYMS.puff?.oy} must be <=16px above head`);
  assert.ok(rig.SYMS.bangLow && rig.SYMS.bangLow.oy >= -5, `SYMS.bangLow oy=${rig.SYMS.bangLow?.oy} must be <=16px above head`);

  const propSet = new Set([...Object.values(rig.PROPS), ...Object.values(rig.SYMS)]);
  const newPoses = ['pant', 'pokeReach', 'clawSnap', 'pokeHop', 'bfPounce', 'bfWatch', 'sendWatch'];
  for (const kind of ['clawd', 'cat']) {
    for (const pose of newPoses) {
      for (const tick of [0, 1, 2, 3, 5, 8, 12]) {
        const layers = rig.buildClipLayers(kind, pose, tick, { clipTick: tick, clipParam: tick % 4, dir: 'right', sym: pose === 'pokeHop' ? 'bang' : undefined });
        const ys = new Set();
        let minY = 99;
        let maxY = -99;
        let topAllY = 99;
        for (const l of layers) {
          if (!l || !Array.isArray(l.rows)) continue;
          for (let ry = 0; ry < l.rows.length; ry++) {
            if (/[^. ]/.test(l.rows[ry])) {
              const y = l.oy + ry;
              topAllY = Math.min(topAllY, y);
              if (!l.grounded && !propSet.has(l)) {
                ys.add(y);
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
              }
            }
          }
        }
        assert.equal(maxY, 9, `${kind}:${pose}@${tick} must touch ground y=9, got ${maxY}`);
        for (let y = minY; y <= maxY; y++) {
          assert.ok(ys.has(y), `${kind}:${pose}@${tick} has row gap at y=${y}`);
        }
        // Head top is y=0 (clawd) / y=-1 (cat); max 16px above head => heightAboveHead <= 16
        const headTop = kind === 'cat' ? -1 : 0;
        const aboveHeadPx = Math.max(0, (headTop - topAllY) * rig.PX);
        assert.ok(aboveHeadPx <= 16, `${kind}:${pose}@${tick} protrudes ${aboveHeadPx}px above head (> 16px, topGy=${topAllY})`);
      }
    }
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 8. Real Headless Chromium E2E: scroll-up translucency + overlay stacking +
//    reduced-motion + all 16 new mascot-gallery.html buttons & ?act= / __galleryPlay
// ─────────────────────────────────────────────────────────────────────────────
test('C, E & F Chromium E2E: scroll-up opacity .35 + pointer-events none + overlay z-index 8 stacking + reduced-motion instant switch + mascot-gallery new acts', async (t) => {
  if (!CHROME_BIN) {
    if (REQUIRE_BROWSER) assert.fail('Chromium binary required but not found');
    t.skip('No local Chromium binary found');
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-prism-idle-e2e-'));
  const server = createWorkbenchServer({ port: 0 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await runInHeadlessChromium('true', CHROME_BIN, {
      launchTimeoutMs: 15000,
      requestTimeoutMs: 15000,
      onCdp: async (send) => {
        const evalJson = async (expression) => {
          const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
          if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || JSON.stringify(r.exceptionDetails));
          return r.result?.value;
        };
        await send('Page.enable');
        await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 820, deviceScaleFactor: 1, mobile: false });

        // 1. Live workbench replica: scroll up -> opacity .35 + pointer-events none + overlay stacking + reduced-motion
        await send('Page.navigate', { url: `${baseUrl}/?prism=1&theme=dark` });
        await evalJson(`(async () => {
          const dl = Date.now() + 8000;
          while (Date.now() < dl) {
            const st = document.querySelector('.ag-cs-crab.ag-cs-dual-stage');
            const vp = document.querySelector('[data-testid="autoscroll-viewport"]');
            if (window.__agPrism && st && st.querySelector('.ag-v2-mascot-actor') && vp && vp.style.getPropertyValue('--ag-crab-clearance')) {
              await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
              return true;
            }
            await new Promise((r) => setTimeout(r, 40));
          }
          throw new Error('Timed out waiting for workbench replica');
        })()`);

        const scrollRes = await evalJson(`(async () => {
          const vp = document.querySelector('[data-testid="autoscroll-viewport"]');
          const st = document.querySelector('.ag-cs-crab.ag-cs-dual-stage');
          const act = st.querySelector('.ag-v2-mascot-actor');
          const waitForState = async (pred, timeoutMs = 1500) => {
            const dl = Date.now() + timeoutMs;
            while (Date.now() < dl) {
              const running = typeof st.getAnimations === 'function'
                ? st.getAnimations({ subtree: true }).some((a) => a.playState === 'running')
                : false;
              if (!running && pred()) return;
              await new Promise((r) => requestAnimationFrame(r));
            }
          };
          // Ensure at bottom
          vp.scrollTop = vp.scrollHeight;
          vp.dispatchEvent(new Event('scroll'));
          await waitForState(() =>
            st.getAttribute('data-ag-mascot-scrolled') === null &&
            getComputedStyle(st).opacity === '1' &&
            getComputedStyle(act).pointerEvents === 'auto'
          );
          const atBottom = {
            attr: st.getAttribute('data-ag-mascot-scrolled'),
            op: getComputedStyle(st).opacity,
            actPe: getComputedStyle(act).pointerEvents,
            trDur: getComputedStyle(st).transitionDuration,
          };

          // Scroll up well past 48px
          const maxScroll = Math.max(0, vp.scrollHeight - vp.clientHeight);
          vp.scrollTop = Math.max(0, maxScroll - 120);
          vp.dispatchEvent(new Event('scroll'));
          await waitForState(() =>
            st.getAttribute('data-ag-mascot-scrolled') === '1' &&
            getComputedStyle(st).opacity === '0.35' &&
            getComputedStyle(st).pointerEvents === 'none' &&
            getComputedStyle(act).pointerEvents === 'none'
          );
          const scrolledUp = {
            maxScroll,
            attr: st.getAttribute('data-ag-mascot-scrolled'),
            op: getComputedStyle(st).opacity,
            stagePe: getComputedStyle(st).pointerEvents,
            actPe: getComputedStyle(act).pointerEvents,
          };

          // Stack with Effort Card overlay -> z-index drops to 8 while opacity remains .35 & pointer-events none
          document.documentElement.setAttribute('data-ces-card-open', '1');
          await waitForState(() =>
            getComputedStyle(st).zIndex === '8' &&
            getComputedStyle(st).opacity === '0.35' &&
            getComputedStyle(act).pointerEvents === 'none'
          );
          const stacked = {
            attr: st.getAttribute('data-ag-mascot-scrolled'),
            op: getComputedStyle(st).opacity,
            z: getComputedStyle(st).zIndex,
            actPe: getComputedStyle(act).pointerEvents,
          };
          document.documentElement.removeAttribute('data-ces-card-open');

          // Scroll back to bottom -> restores opacity 1 and pointer-events auto
          vp.scrollTop = vp.scrollHeight;
          vp.dispatchEvent(new Event('scroll'));
          await waitForState(() =>
            st.getAttribute('data-ag-mascot-scrolled') === null &&
            getComputedStyle(st).opacity === '1' &&
            getComputedStyle(act).pointerEvents === 'auto'
          );
          const backBottom = {
            attr: st.getAttribute('data-ag-mascot-scrolled'),
            op: getComputedStyle(st).opacity,
            actPe: getComputedStyle(act).pointerEvents,
          };
          return { atBottom, scrolledUp, stacked, backBottom };
        })()`);

        assert.equal(scrollRes.atBottom.attr, null);
        assert.equal(scrollRes.atBottom.op, '1');
        assert.equal(scrollRes.atBottom.actPe, 'auto');
        assert.equal(scrollRes.atBottom.trDur, '0.18s');
        assert.ok(scrollRes.scrolledUp.maxScroll > 120, 'workbench conversation must be scrollable');
        assert.equal(scrollRes.scrolledUp.attr, '1');
        assert.equal(scrollRes.scrolledUp.op, '0.35');
        assert.equal(scrollRes.scrolledUp.stagePe, 'none');
        assert.equal(scrollRes.scrolledUp.actPe, 'none');
        assert.equal(scrollRes.stacked.attr, '1');
        assert.equal(scrollRes.stacked.op, '0.35');
        assert.equal(scrollRes.stacked.z, '8', 'overlay yield z-index 8 must stack cleanly with scrolled opacity .35');
        assert.equal(scrollRes.stacked.actPe, 'none');
        assert.equal(scrollRes.backBottom.attr, null);
        assert.equal(scrollRes.backBottom.op, '1');
        assert.equal(scrollRes.backBottom.actPe, 'auto');

        // Reduced motion disables opacity transition on stage
        await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
        const rmDur = await evalJson(`(async () => {
          const st = document.querySelector('.ag-cs-crab.ag-cs-dual-stage');
          const dl = Date.now() + 1500;
          while (Date.now() < dl) {
            const d = getComputedStyle(st).transitionDuration;
            if (d === '0s') return d;
            await new Promise((r) => requestAnimationFrame(r));
          }
          return getComputedStyle(st).transitionDuration;
        })()`);
        assert.equal(rmDur, '0s', 'prefers-reduced-motion must set stage transition-duration to 0s');
        await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });

        // 2. mascot-gallery.html: ?act=duet:pokeClaw + all 16 new buttons & __galleryPlay + real duet:chase displacement at width=640
        await send('Page.navigate', { url: `${baseUrl}/mascot-gallery.html?act=duet:pokeClaw&width=640` });
        await evalJson(`(async () => {
          const dl = Date.now() + 5000;
          while (Date.now() < dl) {
            if (window.__galleryStage && typeof window.__galleryPlay === 'function') return true;
            await new Promise((r) => setTimeout(r, 40));
          }
          throw new Error('Timed out waiting for gallery');
        })()`);

        const galleryRes = await evalJson(`(async () => {
          const expectedBtns = [
            'duet:highFive', 'duet:chase', 'duet:pokeClaw', 'duet:butterflyWatch', 'duet:yawnContagion',
            'doze:cuddle', 'doze:wake', 'user:typing', 'user:typing-long',
            'user:gaze-left', 'user:gaze-right', 'user:gaze-up', 'user:gaze-down',
            'user:send', 'scroll:up', 'scroll:bottom',
          ];
          const missing = expectedBtns.filter((id) => !document.querySelector('[data-gallery-act="' + id + '"]'));
          const initType = window.__galleryStage.getLayoutSnapshot().lastInteraction.type;

          const checks = {};
          window.__galleryPlay('duet:butterflyWatch');
          checks.bf = window.__galleryStage.getLayoutSnapshot().actors.every((a) => a.pose === 'bfWatch');

          window.__galleryPlay('doze:cuddle');
          checks.cuddle = window.__galleryStage.getLayoutSnapshot().cuddleDozing;

          window.__galleryPlay('doze:wake');
          checks.wake = !window.__galleryStage.getLayoutSnapshot().dozing;

          window.__galleryPlay('user:typing-long');
          checks.typingLong = window.__galleryStage.getLayoutSnapshot().actors.some((a) => a.pose === 'readAlong');

          window.__galleryPlay('user:gaze-left');
          checks.gazeLeft = window.__galleryStage.getLayoutSnapshot().actors.every((a) => a.eye === 'openL' && a.bodyTurn === 'turnL');

          window.__galleryPlay('user:send');
          checks.send = window.__galleryStage.getLayoutSnapshot().actors.every((a) => a.pose === 'sendWatch');

          window.__galleryPlay('scroll:up');
          const st = document.querySelector('.ag-cs-crab.ag-cs-dual-stage');
          checks.scrollUpAttr = st.getAttribute('data-ag-mascot-scrolled');
          window.__galleryPlay('scroll:bottom');
          checks.scrollBottomAttr = st.getAttribute('data-ag-mascot-scrolled');

          // Real duet:chase at width=640: verify real visual displacement >= 100px span & >= 120px cumulative inside bounds
          window.__galleryStage.triggerDemo('resetIdle');
          const chaseBounds = window.__galleryStage.getLayoutSnapshot().chaseBounds;
          const startActors = window.__galleryStage.getLayoutSnapshot().actors;
          const prev = new Map(startActors.map((a) => [a.id, a.x]));
          const lo = new Map(startActors.map((a) => [a.id, a.x]));
          const hi = new Map(startActors.map((a) => [a.id, a.x]));
          const cum = new Map(startActors.map((a) => [a.id, 0]));
          let outOfBounds = false;
          window.__galleryPlay('duet:chase');
          for (let i = 0; i < 24; i++) {
            await new Promise((r) => setTimeout(r, 110));
            const s = window.__galleryStage.getLayoutSnapshot();
            for (const a of s.actors) {
              if (a.x < chaseBounds.minX || a.x > chaseBounds.maxX) outOfBounds = true;
              cum.set(a.id, cum.get(a.id) + Math.abs(a.x - prev.get(a.id)));
              prev.set(a.id, a.x);
              lo.set(a.id, Math.min(lo.get(a.id), a.x));
              hi.set(a.id, Math.max(hi.get(a.id), a.x));
            }
          }
          const chaseStats = {};
          for (const id of prev.keys()) chaseStats[id] = { span: hi.get(id) - lo.get(id), cumulative: cum.get(id) };

          return { missing, initType, checks, chaseBounds, chaseStats, outOfBounds };
        })()`);

        assert.deepEqual(galleryRes.missing, [], `gallery missing buttons: ${galleryRes.missing.join(', ')}`);
        assert.equal(galleryRes.initType, 'duet:pokeClaw');
        assert.equal(galleryRes.checks.bf, true);
        assert.equal(galleryRes.checks.cuddle, true);
        assert.equal(galleryRes.checks.wake, true);
        assert.equal(galleryRes.checks.typingLong, true);
        assert.equal(galleryRes.checks.gazeLeft, true);
        assert.equal(galleryRes.checks.send, true);
        assert.equal(galleryRes.checks.scrollUpAttr, '1');
        assert.equal(galleryRes.checks.scrollBottomAttr, null);
        assert.equal(galleryRes.chaseBounds.scrollBtnVisible, false);
        assert.equal(galleryRes.outOfBounds, false, 'gallery chase must stay strictly within chaseBounds');
        for (const [id, cs] of Object.entries(galleryRes.chaseStats)) {
          assert.ok(cs.span >= 100, `gallery width=640 chase ${id} visual span ${cs.span}px must be >= 100px`);
          assert.ok(cs.cumulative >= 120, `gallery width=640 chase ${id} cumulative ${cs.cumulative}px must be >= 120px`);
        }
      },
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
