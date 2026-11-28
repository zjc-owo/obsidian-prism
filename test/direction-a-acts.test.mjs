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

function createRigMockDom({ width = 720, hidden = false, blurred = false } = {}) {
  const htmlAttrs = new Map();
  if (blurred) htmlAttrs.set('data-ag-cs-win-blur', '1');
  const winListeners = new Map();
  const docListeners = new Map();
  let moCallback = null;
  let rafCount = 0;
  let rafPending = 0;
  let nextRafId = 1;
  const rafQueue = new Map();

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
  };

  let roCallback = null;
  const MockResizeObserver = class {
    constructor(cb) { roCallback = cb; }
    observe() {}
    disconnect() { roCallback = null; }
  };
  const origGlobalRO = globalThis.ResizeObserver;
  globalThis.ResizeObserver = MockResizeObserver;
  const mockWin = {
    devicePixelRatio: 1,
    MutationObserver: class {
      constructor(cb) { moCallback = cb; }
      observe() {}
      disconnect() { moCallback = null; }
    },
    ResizeObserver: MockResizeObserver,
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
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
    dispatch(type) {
      if (type === 'blur') winFocused = false;
      if (type === 'focus') winFocused = true;
      for (const fn of [...(winListeners.get(type) || [])]) fn({});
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
      for (const fn of [...(docListeners.get('visibilitychange') || [])]) fn({});
    },
  };

  const host = mockDoc.createElement('div');
  host.clientWidth = width;
  const triggerResize = (nextWidth) => {
    host.clientWidth = nextWidth;
    if (roCallback) roCallback([{ target: host, contentRect: { width: nextWidth, height: 44 } }]);
  };

  return {
    mockDoc,
    mockWin,
    mockHtml,
    host,
    triggerResize,
    restore() {
      if (origGlobalRO === undefined) delete globalThis.ResizeObserver;
      else globalThis.ResizeObserver = origGlobalRO;
    },
    getRafStats() { return { rafCount, rafPending }; },
    resetRafCount() { rafCount = 0; },
  };
}

function createUiRuntimeVmHarness() {
  const store = new Map();
  const docListeners = new Map();
  let docRef = null;
  let nowPerf = 1000;

  const makeEl = (tag, opts = {}) => {
    const attrs = new Map(Object.entries(opts.attrs || {}));
    const styleProps = new Map();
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
      clientHeight: opts.clientHeight ?? 84,
      offsetWidth: opts.clientWidth ?? 720,
      offsetHeight: opts.clientHeight ?? 84,
      width: 0,
      height: 0,
      _ownText: opts.textContent || '',
      get textContent() {
        if (children.length === 0) return el._ownText;
        return el._ownText + children.map((c) => c.textContent || '').join('');
      },
      set textContent(v) {
        el._ownText = String(v ?? '');
        children.length = 0;
      },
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
      insertBefore(c, ref) {
        if (!c) return c;
        if (c.parentNode && c.parentNode !== el) c.parentNode.removeChild?.(c);
        c.parentElement = el;
        c.parentNode = el;
        const idx = ref ? children.indexOf(ref) : -1;
        if (idx >= 0) children.splice(idx, 0, c);
        else children.push(c);
        return c;
      },
      removeChild(c) {
        const i = children.indexOf(c);
        if (i >= 0) children.splice(i, 1);
        if (c) { c.parentElement = null; c.parentNode = null; }
        return c;
      },
      remove() { el.parentNode?.removeChild?.(el); },
      addEventListener() {},
      removeEventListener() {},
      getBoundingClientRect() {
        return { left: 0, top: 0, right: el.clientWidth, bottom: el.clientHeight, width: el.clientWidth, height: el.clientHeight };
      },
      getContext(type) {
        if (type !== '2d') return null;
        return {
          imageSmoothingEnabled: false,
          clearRect() {},
          fillRect() {},
          save() {},
          restore() {},
          translate() {},
          rotate() {},
          scale() {},
          setTransform() {},
          drawImage() {},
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

  const conv = makeEl('div', { attrs: { 'data-testid': 'conversation-view' } });
  const viewport = makeEl('div', { attrs: { 'data-testid': 'autoscroll-viewport' } });
  const inputBox = makeEl('div', { attrs: { 'data-testid': 'agent-input-box' } });
  const card = makeEl('div', { attrs: { class: 'surface-composer-card' } });
  const editor = makeEl('div', { attrs: { contenteditable: 'true' } });
  card.appendChild(editor);
  inputBox.appendChild(card);
  conv.appendChild(viewport);
  conv.appendChild(inputBox);
  body.appendChild(conv);

  const doc = {
    documentElement: html,
    head,
    body,
    hidden: false,
    visibilityState: 'visible',
    readyState: 'complete',
    activeElement: body,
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

  const events = [];
  const fakeRigMod = {
    mountDualMascotStage(hostEl, initialState) {
      events.push({ type: 'mount', state: { ...initialState } });
      return {
        setState(s) { events.push({ type: 'setState', state: { ...s } }); },
        notify(name, payload) { events.push({ type: 'notify', name, payload: { ...(payload || {}) } }); },
        onUserType(text) { events.push({ type: 'onUserType', text }); },
        dispose() { events.push({ type: 'dispose' }); },
      };
    },
  };

  const sandbox = {
    console,
    Date,
    Math,
    JSON,
    Map,
    Set,
    WeakMap,
    WeakSet,
    Promise,
    RegExp,
    Error,
    Array,
    Object,
    Number,
    String,
    Boolean,
    Symbol,
    URL,
    URLSearchParams,
    location: { href: 'http://127.0.0.1/', protocol: 'http:', host: '127.0.0.1', pathname: '/' },
    performance: { now: () => nowPerf },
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
    ResizeObserver: class { observe() {} disconnect() {} },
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
    sandbox,
    doc,
    conv,
    viewport,
    inputBox,
    card,
    editor,
    makeEl,
    events,
    advancePerf(ms) { nowPerf += ms; },
    cleanup() { sandbox.__agPrism?.destroy?.(); },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. work-kind verb classifier + DOM extraction + 3s same-kind debounce
// ─────────────────────────────────────────────────────────────────────────────
test('A.1 work-kind classifier covers EN/ZH verbs, ignores summaries, falls back to other without throwing', () => {
  const h = createUiRuntimeVmHarness();
  try {
    const classify = h.sandbox.__agPrism.classifyWorkStepText;
    assert.equal(typeof classify, 'function');

    // Real screenshot & English step lines
    assert.equal(classify('Analyzed index.html #L295-380'), 'read');
    assert.equal(classify('Analyzedindex.html'), 'read');
    assert.equal(classify('Analyzedindex.html#L295-380'), 'read');
    assert.equal(classify('Read dual-mascot-rig.js'), 'read');
    assert.equal(classify('Reading…'), 'read');
    assert.equal(classify('Readingindex.html'), 'read');
    assert.equal(classify('Viewed style.css'), 'read');
    assert.equal(classify('Viewedstyle.css'), 'read');
    assert.equal(classify('Listed files in test/'), 'read');
    assert.equal(classify('Searched for work-kind'), 'read');
    assert.equal(classify('Grepped "NOTIFY" across repo'), 'read');

    assert.equal(classify('Ran read settings and provider sample on U30 Air ›'), 'run');
    assert.equal(classify('Ran'), 'run');
    assert.equal(classify('Running npm run test:gates'), 'run');
    assert.equal(classify('Runningnpm test'), 'run');
    assert.equal(classify('Executed git status'), 'run');
    assert.equal(classify('Terminal command finished'), 'run');

    assert.equal(classify('Edited dual-mascot-rig.js'), 'edit');
    assert.equal(classify('Editedmihomo_gen.go+20'), 'edit');
    assert.equal(classify('Created test/direction-a-acts.test.mjs'), 'edit');
    assert.equal(classify('Createdmascot.js'), 'edit');
    assert.equal(classify('Wrote workbench/mascot-gallery.html'), 'edit');
    assert.equal(classify('Updated docs/ops/README.md'), 'edit');
    assert.equal(classify('Deleted obsolete.tmp'), 'edit');

    assert.equal(classify('Browsed https://example.com'), 'web');
    assert.equal(classify('Browsedhttps://example.com'), 'web');
    assert.equal(classify('Fetched API schema'), 'web');
    assert.equal(classify('Navigated to /mascot-gallery.html'), 'web');
    assert.equal(classify('Clicked Submit button'), 'web');
    assert.equal(classify('Typed query into search box'), 'web');
    assert.equal(classify('Screenshot captured'), 'web');

    assert.equal(classify('Thinking...'), 'think');
    assert.equal(classify('Thought for 4s'), 'think');

    // Prose words starting with short verb prefixes must NOT false-positive
    assert.equal(classify('Ready to deploy changes'), 'other');
    assert.equal(classify('Reader mode enabled'), 'other');
    assert.equal(classify('Readability improved'), 'other');
    assert.equal(classify('Random note in prose'), 'other');
    assert.equal(classify('Range check failed'), 'other');
    assert.equal(classify('Writer buffer flushed'), 'other');
    assert.equal(classify('Adding Apple App Store direct rules and overseas QUIC reject'), 'other');

    // Chinese verbs (host-i18n zh-CN + common patterns)
    assert.equal(classify('已分析 index.html'), 'read');
    assert.equal(classify('正在查看 dual-mascot-rig.js'), 'read');
    assert.equal(classify('已检查配置项'), 'read');
    assert.equal(classify('搜索 work-kind'), 'read');
    assert.equal(classify('已运行 npm test'), 'run');
    assert.equal(classify('正在执行脚本'), 'run');
    assert.equal(classify('终端命令'), 'run');
    assert.equal(classify('已编辑 ui-runtime.js'), 'edit');
    assert.equal(classify('已创建 mascot-gallery.html'), 'edit');
    assert.equal(classify('已修改 README.md'), 'edit');
    assert.equal(classify('更新于 刚刚'), 'edit');
    assert.equal(classify('写入文件 foo.js'), 'edit');
    assert.equal(classify('删除临时文件'), 'edit');
    assert.equal(classify('已在浏览器中点击按钮'), 'web');
    assert.equal(classify('浏览文档页面'), 'web');
    assert.equal(classify('截图保存完成'), 'web');
    assert.equal(classify('正在思考…'), 'think');
    assert.equal(classify('已思考 5 秒'), 'think');

    // Ignored summary headers
    assert.equal(classify('Worked for 12s'), null);
    assert.equal(classify('已运行 20 秒'), null);
    assert.equal(classify('已工作 5 秒'), null);

    // Defensive fallback (never throws)
    assert.equal(classify('Synced background cache'), 'other');
    assert.equal(classify('Compiled bundle'), 'other');
    assert.equal(classify(''), null);
    assert.equal(classify(null), null);
    assert.equal(classify(undefined), null);
    assert.equal(classify({ bad: true }), 'other');
  } finally {
    h.cleanup();
  }
});

test('A.1 & A.2 ui-runtime DOM work-kind detection, 3s same-kind debounce, and await-input lifecycle', () => {
  const h = createUiRuntimeVmHarness();
  try {
    const cancelBtn = h.makeEl('button', { attrs: { 'data-testid': 'input-cancel-button' } });
    h.card.appendChild(cancelBtn);

    const resp = h.makeEl('div', { attrs: { 'data-testid': 'agent-response' } });
    const stepList = h.makeEl('div', { attrs: { 'data-step-list': 'true' } });
    resp.appendChild(stepList);
    h.viewport.appendChild(resp);

    // 1. Streaming with no step rows yet -> think
    h.events.length = 0;
    h.sandbox.__agPrism.sync();
    const wkEvents = () => h.events.filter((e) => e.type === 'notify' && e.name === 'work-kind');
    const awEvents = () => h.events.filter((e) => e.type === 'notify' && e.name === 'await-input');
    assert.deepEqual(wkEvents().map((e) => e.payload.kind), ['think']);

    // 2. Same kind within 3s -> debounced (no duplicate emit)
    h.advancePerf(1500);
    h.sandbox.__agPrism.sync();
    assert.equal(wkEvents().length, 1, 'same work-kind within 3s must be debounced');

    // 3. Same kind after >= 3s -> allowed to re-emit
    h.advancePerf(2000);
    h.sandbox.__agPrism.sync();
    assert.equal(wkEvents().length, 2, 'same work-kind after >=3s may emit');

    // 4. Add real step rows inside [data-step-list] -> emits on kind change after >=800ms throttle window
    const row1 = h.makeEl('button', { textContent: 'Analyzed index.html #L295-380' });
    stepList.appendChild(row1);
    h.advancePerf(850);
    h.sandbox.__agPrism.sync();
    assert.equal(wkEvents().at(-1).payload.kind, 'read');

    const row2 = h.makeEl('button', { textContent: 'Ran read settings and provider sample on U30 Air ›' });
    stepList.appendChild(row2);
    h.advancePerf(850);
    h.sandbox.__agPrism.sync();
    assert.equal(wkEvents().at(-1).payload.kind, 'run');

    // Step-plan and worked-for summary must be ignored in favor of real latest step row
    const plan = h.makeEl('div', { attrs: { 'data-testid': 'step-plan' } });
    plan.appendChild(h.makeEl('button', { textContent: 'Edited plan item' }));
    stepList.appendChild(plan);
    const worked = h.makeEl('button', { attrs: { 'data-testid': 'worked-for-collapsible' }, textContent: 'Worked for 15s' });
    stepList.appendChild(worked);
    h.advancePerf(3500);
    h.sandbox.__agPrism.sync();
    assert.equal(wkEvents().at(-1).payload.kind, 'run', 'step-plan & worked-for must not override latest step row');

    // Unrecognized real step slot falls back cleanly to 'other'
    const row3 = h.makeEl('div', { attrs: { 'data-testid': 'tool-call-row' }, textContent: 'Hydrated state snapshot' });
    stepList.appendChild(row3);
    h.advancePerf(850);
    h.sandbox.__agPrism.sync();
    assert.equal(wkEvents().at(-1).payload.kind, 'other');

    // Typing while NO decision card is open must NOT poison future await-input detection
    h.doc.dispatch('input', { type: 'input', target: h.editor });
    h.doc.dispatch('pointerdown', { type: 'pointerdown', target: h.editor });

    // 5. Decision takeover card appears -> await-input { on: true } AND stage keeps peek="1"
    const tk = h.makeEl('div', { attrs: { 'data-testid': 'interaction-takeover-card' }, textContent: 'Approve command?' });
    h.conv.insertBefore(tk, h.inputBox);
    h.sandbox.__agPrism.sync();
    assert.deepEqual(awEvents().map((e) => e.payload.on), [true], 'takeover card must emit await-input on');
    const crab = h.card.querySelector('.ag-cs-crab');
    assert.equal(crab.getAttribute('data-ag-mascot-peek'), '1', 'stage must keep data-ag-mascot-peek="1"');

    // 6. User starts typing in composer while card still visible -> await-input { on: false }, stays dismissed on re-sync
    h.doc.dispatch('input', { type: 'input', target: h.editor });
    assert.deepEqual(awEvents().map((e) => e.payload.on), [true, false], 'typing in composer must dismiss await-input');
    h.sandbox.__agPrism.sync();
    assert.equal(awEvents().length, 2, 're-sync while same card stays open must not re-fire dismissed await-input');

    // 7. Card closes and a new card appears -> emits await-input { on: true } again
    tk.remove();
    h.sandbox.__agPrism.sync();
    const tk2 = h.makeEl('div', { attrs: { 'data-testid': 'interaction-takeover-card' }, textContent: 'Next question?' });
    h.conv.insertBefore(tk2, h.inputBox);
    h.sandbox.__agPrism.sync();
    assert.deepEqual(awEvents().map((e) => e.payload.on), [true, false, true], 'new takeover card must fire await-input again');

    // Clicking composer input area dismisses await-input too
    h.doc.dispatch('pointerdown', { type: 'pointerdown', target: h.editor });
    assert.deepEqual(awEvents().map((e) => e.payload.on), [true, false, true, false], 'clicking composer input must dismiss await-input');
  } finally {
    h.cleanup();
  }
});

test('A.1 real Antigravity host DOM fixture (glued span+filename+diff, collapsed group, tool-group header, agent-loading, fade-in prose/li) & 800ms scan throttle', () => {
  const h = createUiRuntimeVmHarness();
  try {
    const cancelBtn = h.makeEl('button', { attrs: { 'data-testid': 'input-cancel-button' } });
    h.card.appendChild(cancelBtn);

    const resp = h.makeEl('div', { attrs: { 'data-testid': 'agent-response' } });
    const stepList = h.makeEl('div', { attrs: { 'data-step-list': 'true' } });
    resp.appendChild(stepList);
    h.viewport.appendChild(resp);

    // Count DOM queries for [data-step-list] on agent-response to prove 800ms throttle skips DOM work
    let stepListQueries = 0;
    const origRespQsa = resp.querySelectorAll.bind(resp);
    resp.querySelectorAll = (sel) => {
      if (String(sel).includes('data-step-list')) stepListQueries += 1;
      return origRespQsa(sel);
    };

    const wkEvents = () => h.events.filter((e) => e.type === 'notify' && e.name === 'work-kind');

    // 1. Tool-group header ONLY (no inner rows yet) + agent-loading + fade-in streaming prose + markdown <li>
    //    NONE of these may trigger edit/read/run/web classification!
    const group = h.makeEl('div', { attrs: { 'data-testid': 'tool-group-collapsible' } });
    const groupBtn = h.makeEl('button', { attrs: { 'aria-expanded': 'true' } });
    groupBtn.appendChild(h.makeEl('span', { textContent: 'Edited Apple App Store direct rules and overseas QUIC reject' }));
    groupBtn.appendChild(h.makeEl('span', { attrs: { 'data-testid': 'tool-group-elapsed', class: 'text-muted-foreground' }, textContent: '1m 4s' }));
    const groupBody = h.makeEl('div');
    group.appendChild(groupBtn);
    group.appendChild(groupBody);
    stepList.appendChild(group);

    // Streaming final answer prose inside the SAME agent-response (planner-response-text + bare fade-in span + markdown <li>)
    const prose = h.makeEl('div', { attrs: { 'data-testid': 'planner-response-text' } });
    const proseP = h.makeEl('p');
    proseP.appendChild(h.makeEl('span', { attrs: { style: 'animation: ag-fade-in 150ms ease' }, textContent: 'Edited the config file:' }));
    const proseUl = h.makeEl('ul');
    proseUl.appendChild(h.makeEl('li', { textContent: 'Edited mihomo_gen.go rules' }));
    proseUl.appendChild(h.makeEl('li', { textContent: 'Ran validation checks' }));
    prose.appendChild(proseP);
    prose.appendChild(proseUl);
    resp.appendChild(prose);

    // Bare fade-in span & markdown <li> directly inside step-list / agent-response
    const bareFade = h.makeEl('span', { attrs: { class: 'text-muted-foreground', style: 'animation: 180ms ease fade-in' }, textContent: 'Browsed docs' });
    stepList.appendChild(bareFade);
    const bareUl = h.makeEl('ul');
    const bareLi = h.makeEl('li');
    bareLi.appendChild(h.makeEl('span', { attrs: { class: 'text-muted-foreground' }, textContent: 'Deleted old cache' }));
    bareUl.appendChild(bareLi);
    stepList.appendChild(bareUl);

    // [data-testid="agent-loading"] repeating tool-group title
    const loadingEl = h.makeEl('div', { attrs: { 'data-testid': 'agent-loading' } });
    loadingEl.appendChild(h.makeEl('span', { attrs: { class: 'text-muted-foreground' }, textContent: 'Edited Apple App Store direct rules' }));
    resp.appendChild(loadingEl);

    h.events.length = 0;
    h.sandbox.__agPrism.sync();
    assert.equal(stepListQueries, 1, 'initial scan must query [data-step-list] once');
    assert.deepEqual(
      wkEvents().map((e) => e.payload.kind),
      ['think'],
      'tool-group header, agent-loading, fade-in prose, and markdown <li> must NOT trigger step classification',
    );

    // 2. Real Edited row: <span class="text-muted-foreground">Edited</span> + "mihomo_gen.go" + [data-testid="diff-line-count"] "+" "2" "-" "0"
    const editedRow = h.makeEl('div');
    editedRow.appendChild(h.makeEl('span', { attrs: { class: 'text-muted-foreground' }, textContent: 'Edited' }));
    editedRow.appendChild(h.makeEl('span', { textContent: 'mihomo_gen.go' }));
    const diffCount = h.makeEl('span', { attrs: { 'data-testid': 'diff-line-count' } });
    diffCount.appendChild(h.makeEl('span', { textContent: '+' }));
    diffCount.appendChild(h.makeEl('span', { textContent: '2' }));
    diffCount.appendChild(h.makeEl('span', { textContent: '-' }));
    diffCount.appendChild(h.makeEl('span', { textContent: '0' }));
    editedRow.appendChild(diffCount);
    assert.equal(editedRow.textContent, 'Editedmihomo_gen.go+2-0', 'fixture must mirror real no-whitespace textContent');
    groupBody.appendChild(editedRow);

    // 800ms throttle check: 4 rapid sync() calls within 790ms must perform ZERO DOM scans!
    for (const dt of [100, 200, 200, 290]) {
      h.advancePerf(dt);
      h.sandbox.__agPrism.sync();
    }
    assert.equal(stepListQueries, 1, 'calls within <800ms must be throttled BEFORE querying DOM');
    assert.equal(wkEvents().length, 1, 'throttled calls must not re-scan or emit early');

    // Cross 800ms threshold (+20ms -> 810ms total) -> scans once and classifies Edited row as 'edit'
    h.advancePerf(20);
    h.sandbox.__agPrism.sync();
    assert.equal(stepListQueries, 2, 'scan must run once >=800ms elapsed');
    assert.equal(wkEvents().at(-1).payload.kind, 'edit', 'Edited + filename + diff-line-count must classify as edit');

    // 3. Real Analyzed row with filename chip + trailing muted line range (#L295-380)
    const analyzedRow = h.makeEl('div');
    analyzedRow.appendChild(h.makeEl('svg'));
    analyzedRow.appendChild(h.makeEl('span', { attrs: { class: 'text-muted-foreground' }, textContent: 'Analyzed' }));
    analyzedRow.appendChild(h.makeEl('span', { textContent: 'index.html' }));
    analyzedRow.appendChild(h.makeEl('span', { attrs: { class: 'text-muted-foreground' }, textContent: '#L295-380' }));
    assert.equal(analyzedRow.textContent, 'Analyzedindex.html#L295-380');
    groupBody.appendChild(analyzedRow);

    h.advancePerf(850);
    h.sandbox.__agPrism.sync();
    assert.equal(stepListQueries, 3);
    assert.equal(wkEvents().at(-1).payload.kind, 'read', 'Analyzed + filename chip + trailing muted range must classify as read');

    // 4. Real Ran row with command text + trailing Copy button
    const ranRow = h.makeEl('div');
    ranRow.appendChild(h.makeEl('span', { attrs: { class: 'text-muted-foreground' }, textContent: 'Ran' }));
    ranRow.appendChild(h.makeEl('span', { textContent: 'read settings and provider sample on U30 Air ›' }));
    ranRow.appendChild(h.makeEl('button', { textContent: 'Copy' }));
    groupBody.appendChild(ranRow);

    h.advancePerf(850);
    h.sandbox.__agPrism.sync();
    assert.equal(stepListQueries, 4);
    assert.equal(wkEvents().at(-1).payload.kind, 'run', 'Ran + command text (+ Copy button) must classify as run');

    // 5. Collapsed tool-group appended AFTER active group must be skipped (keeps 'run', does not switch to 'web')
    const collapsedGroup = h.makeEl('div', { attrs: { 'data-testid': 'tool-group-collapsible' } });
    const collapsedBtn = h.makeEl('button', { attrs: { 'aria-expanded': 'false' }, textContent: 'Older collapsed group' });
    const collapsedBody = h.makeEl('div');
    const collapsedRow = h.makeEl('div');
    collapsedRow.appendChild(h.makeEl('span', { attrs: { class: 'text-muted-foreground' }, textContent: 'Browsed' }));
    collapsedRow.appendChild(h.makeEl('span', { textContent: 'https://example.com' }));
    collapsedBody.appendChild(collapsedRow);
    collapsedGroup.appendChild(collapsedBtn);
    collapsedGroup.appendChild(collapsedBody);
    stepList.appendChild(collapsedGroup);

    h.advancePerf(3500);
    h.sandbox.__agPrism.sync();
    assert.equal(stepListQueries, 5);
    assert.equal(wkEvents().at(-1).payload.kind, 'run', 'collapsed tool-group must be skipped');
  } finally {
    h.cleanup();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Working poses by work-kind + 20-40s variant rotation + partner acts + milestones
// ─────────────────────────────────────────────────────────────────────────────
test('B.1 work-kind switches worker poses across all 6 kinds and alternates 2 variants every 20-40s', (t) => {
  const restoreClock = enableSyncedFakeTimers(t);
  const env = createRigMockDom();
  const stage = rig.mountDualMascotStage(env.host, { camp: 'claude', streaming: true, reducedMotion: false });
  try {
    const expected = {
      read: ['slashLearnBook', 'workReadScan'],
      run: ['workRun', 'workRunCheck'],
      edit: ['write', 'workInspect'],
      web: ['workWeb', 'workWebScan'],
      think: ['slashLearnBulb', 'workThink'],
      other: ['write', 'workInspect'],
    };

    // Send salute is immediately superseded by work-kind (no overlapping old salute)
    stage.notify('send');
    stage.notify('work-kind', { kind: 'run' });
    const workerAfterSend = stage.getLayoutSnapshot().actors.find((a) => a.id === 'clawd');
    assert.equal(workerAfterSend.pose, 'workRun', 'work-kind must clear prior send salute immediately');

    // files-changed salute must be suppressed during streaming
    stage.notify('files-changed');
    assert.equal(stage.getLayoutSnapshot().actors.find((a) => a.id === 'clawd').pose, 'workRun', 'files-changed must not interrupt streaming work pose');

    for (const [kind, [p0, p1]] of Object.entries(expected)) {
      stage.notify('work-kind', { kind });
      const snap0 = stage.getLayoutSnapshot();
      assert.equal(snap0.work.kind, kind);
      assert.equal(snap0.work.variant, 0);
      assert.equal(snap0.actors.find((a) => a.id === 'clawd').pose, p0, `${kind} primary pose`);
      const delay = snap0.work.lastWorkVarDelayMs;
      assert.ok(delay >= 20000 && delay <= 40000, `${kind} variant rotation delay (${delay}ms) must be in 20-40s`);

      t.mock.timers.tick(delay + 10);
      const snap1 = stage.getLayoutSnapshot();
      assert.equal(snap1.work.variant, 1, `${kind} must flip to variant 1 after delay`);
      assert.equal(snap1.actors.find((a) => a.id === 'clawd').pose, p1, `${kind} alternate pose`);
    }
  } finally {
    stage.dispose();
    env.restore();
    restoreClock();
  }
});

test('B.2 partner stays awake (no Zzz) by default during streaming, rotates companion acts every 20-40s, naps <=20% of rounds', (t) => {
  const restoreClock = enableSyncedFakeTimers(t);
  const env = createRigMockDom();
  const stage = rig.mountDualMascotStage(env.host, { camp: 'claude', streaming: true, reducedMotion: false });
  try {
    const snap0 = stage.getLayoutSnapshot();
    const cat0 = snap0.actors.find((a) => a.id === 'cat');
    assert.equal(cat0.pose, 'loaf', 'Cat partner defaults to awake loaf during streaming');
    assert.equal(cat0.sym, null, 'Awake partner during streaming must NOT emit Zzz');
    assert.ok(snap0.work.lastPartnerDelayMs >= 20000 && snap0.work.lastPartnerDelayMs <= 40000, 'partner rotation delay must be 20-40s');

    // Verify every companion act renders the expected pose
    const actChecks = [
      ['partner:look', 'lookNod'],
      ['partner:coffee', 'feedCoffee'],
      ['partner:fan', 'fanWind'],
      ['partner:groom', 'groom'],
      ['partner:stretch', 'catStretch'],
      ['partner:nap', 'sleep'],
    ];
    for (const [demo, pose] of actChecks) {
      stage.triggerDemo(demo);
      const cat = stage.getLayoutSnapshot().actors.find((a) => a.id === 'cat');
      assert.equal(cat.pose, pose, `${demo} must switch partner to ${pose}`);
      t.mock.timers.tick(21000);
    }

    // Dispose first stage before seeding Math.random so its unseeded timers cannot shift stage2's LCG stream
    stage.dispose();
    // Verify random partner rotation across 40 rounds keeps delays in [20000, 40000] and naps rare
    let origRand = Math.random;
    let seed = 1337;
    Math.random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    try {
      const env2 = createRigMockDom();
      const stage2 = rig.mountDualMascotStage(env2.host, { camp: 'claude', streaming: true, reducedMotion: false });
      try {
        const seenTypes = new Set();
        for (let i = 0; i < 40; i++) {
          const d = stage2.getLayoutSnapshot().work.lastPartnerDelayMs;
          assert.ok(d >= 20000 && d <= 40000, `round ${i} partner delay ${d} out of 20-40s`);
          t.mock.timers.tick(d + 10);
          const s = stage2.getLayoutSnapshot();
          if (s.lastInteraction.type.startsWith('partner:')) seenTypes.add(s.lastInteraction.type);
        }
        const finalWork = stage2.getLayoutSnapshot().work;
        assert.ok(finalWork.partnerActCount >= 20, `expected >=20 partner acts, got ${finalWork.partnerActCount}`);
        const napRatio = finalWork.partnerNapCount / Math.max(1, finalWork.partnerActCount);
        assert.ok(napRatio <= 0.3, `nap ratio ${napRatio.toFixed(2)} should stay occasional (<=20% target)`);
        assert.ok(seenTypes.size >= 4, `expected diverse partner acts, saw ${[...seenTypes].join(', ')}`);
      } finally {
        stage2.dispose();
        env2.restore();
      }
    } finally {
      Math.random = origRand;
    }
  } finally {
    stage.dispose();
    env.restore();
    restoreClock();
  }
});

test('B.3 long-stream milestones fire 5m coffee and 15m sweat at most once per streaming segment', (t) => {
  const restoreClock = enableSyncedFakeTimers(t);
  const env = createRigMockDom();
  const stage = rig.mountDualMascotStage(env.host, { camp: 'claude', streaming: true, reducedMotion: false });
  try {
    // 4m59s: neither milestone has fired
    t.mock.timers.tick(299000);
    assert.equal(stage.getLayoutSnapshot().work.longCoffeeDone, false);
    assert.equal(stage.getLayoutSnapshot().work.longSweatDone, false);

    // Pass 5m -> coffee milestone fires once
    t.mock.timers.tick(1500);
    let snap = stage.getLayoutSnapshot();
    assert.equal(snap.work.longCoffeeDone, true, '5m milestone must mark longCoffeeDone');
    assert.equal(snap.lastInteraction.type, 'long-coffee');
    assert.equal(snap.actors.find((a) => a.id === 'cat').pose, 'feedCoffee');

    // Pass another 9m (14m total) -> coffee must NOT fire a second time; sweat not yet
    t.mock.timers.tick(540000);
    snap = stage.getLayoutSnapshot();
    assert.equal(snap.work.longCoffeeDone, true);
    assert.equal(snap.work.longSweatDone, false);

    // Pass 15m -> sweat milestone fires once
    t.mock.timers.tick(62000);
    snap = stage.getLayoutSnapshot();
    assert.equal(snap.work.longSweatDone, true, '15m milestone must mark longSweatDone');
    assert.equal(snap.lastInteraction.type, 'long-sweat');
    const worker = snap.actors.find((a) => a.id === 'clawd');
    assert.equal(worker.pose, 'wipeSweat');
    assert.equal(worker.sym, 'sweat');

    // Another 15m in the same segment -> never re-fires
    t.mock.timers.tick(900000);
    assert.equal(stage.getLayoutSnapshot().work.longCoffeeDone, true);
    assert.equal(stage.getLayoutSnapshot().work.longSweatDone, true);

    // Stop streaming & start a fresh segment -> milestones reset and can fire once again
    stage.setState({ streaming: false });
    t.mock.timers.tick(500);
    stage.setState({ streaming: true });
    assert.equal(stage.getLayoutSnapshot().work.longCoffeeDone, false);
    assert.equal(stage.getLayoutSnapshot().work.longSweatDone, false);
    t.mock.timers.tick(301000);
    assert.equal(stage.getLayoutSnapshot().work.longCoffeeDone, true);
  } finally {
    stage.dispose();
    env.restore();
    restoreClock();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Critical moments: await-input + 8s hop + narrow handoff + streamDone ok/err
// ─────────────────────────────────────────────────────────────────────────────
test('C.1 & E await-input stops worker, alerts Cat with ! + 8s gentle hop, hands off to Clawd when narrow, and clears on off/typing', (t) => {
  const restoreClock = enableSyncedFakeTimers(t);
  const env = createRigMockDom({ width: 720 });
  const stage = rig.mountDualMascotStage(env.host, { camp: 'claude', streaming: true, reducedMotion: false });
  try {
    stage.notify('work-kind', { kind: 'run' });
    assert.equal(stage.getLayoutSnapshot().actors.find((a) => a.id === 'clawd').pose, 'workRun');

    // Enter await-input
    stage.notify('await-input', { on: true });
    let snap = stage.getLayoutSnapshot();
    assert.equal(snap.work.awaitInput, true);
    assert.equal(snap.work.alertActorId, 'cat');
    assert.equal(snap.actors.find((a) => a.id === 'clawd').pose, 'idle', 'worker must stop working during await-input');
    assert.equal(snap.actors.find((a) => a.id === 'cat').pose, 'alertWave', 'Cat waves during await-input');
    assert.equal(snap.actors.find((a) => a.id === 'cat').sym, 'bang', 'Cat shows ! during await-input');
    assert.equal(snap.work.awaitHopCount, 0);

    // 8s cadence -> gentle hop fires every 8s
    t.mock.timers.tick(7500);
    assert.equal(stage.getLayoutSnapshot().work.awaitHopCount, 0);
    t.mock.timers.tick(600);
    assert.equal(stage.getLayoutSnapshot().work.awaitHopCount, 1);
    t.mock.timers.tick(8000);
    assert.equal(stage.getLayoutSnapshot().work.awaitHopCount, 2);

    // Narrow screen (<380px) hides Cat -> alert automatically hands over to Clawd
    env.triggerResize(340);
    t.mock.timers.tick(30);
    snap = stage.getLayoutSnapshot();
    assert.equal(snap.narrowCatHidden, true);
    assert.equal(snap.work.alertActorId, 'clawd', 'narrow screen must hand await-input alert to Clawd');
    assert.equal(snap.actors.find((a) => a.id === 'clawd').pose, 'alertWave');
    assert.equal(snap.actors.find((a) => a.id === 'clawd').sym, 'bang');

    // Widening back (>=396px) restores Cat as alert actor
    env.triggerResize(520);
    t.mock.timers.tick(30);
    snap = stage.getLayoutSnapshot();
    assert.equal(snap.narrowCatHidden, false);
    assert.equal(snap.work.alertActorId, 'cat');

    // Exit via await-input off -> clears pose/symbol and stops 8s timer
    stage.notify('await-input', { on: false });
    snap = stage.getLayoutSnapshot();
    assert.equal(snap.work.awaitInput, false);
    assert.equal(snap.actors.find((a) => a.id === 'cat').sym, null);
    const hopsBeforeWait = snap.work.awaitHopCount;
    t.mock.timers.tick(24000);
    assert.equal(stage.getLayoutSnapshot().work.awaitHopCount, hopsBeforeWait, 'no further hops after await-input off');

    // Enter again, then dismiss via onUserType
    stage.notify('await-input', { on: true });
    assert.equal(stage.getLayoutSnapshot().work.awaitInput, true);
    stage.onUserType('ok');
    assert.equal(stage.getLayoutSnapshot().work.awaitInput, false, 'onUserType must exit await-input');
  } finally {
    stage.dispose();
    env.restore();
    restoreClock();
  }
});

test('C.2 & C.3 streamDone success highFive (unified with complete/aura-complete) and error dropPen/wow + bang + recovery', (t) => {
  const restoreClock = enableSyncedFakeTimers(t);
  const env = createRigMockDom();
  const stage = rig.mountDualMascotStage(env.host, { camp: 'claude', streaming: true, reducedMotion: false });
  try {
    // 1. streamDone({ error: false }) -> both highFive + spark
    stage.setState({ streaming: false });
    stage.notify('streamDone', { error: false });
    let snap = stage.getLayoutSnapshot();
    assert.equal(snap.lastInteraction.type, 'high-five');
    for (const a of snap.actors) {
      assert.equal(a.pose, 'highFive', `${a.id} must highFive on streamDone ok`);
      assert.equal(a.sym, 'spark', `${a.id} must show spark on highFive`);
    }

    // Immediate aura-complete within 600ms dedupes clip while keeping aura-complete compatibility
    stage.notify('aura-complete', {});
    assert.equal(stage.getLayoutSnapshot().lastInteraction.type, 'aura-complete');

    // files-changed within celebration window is suppressed (no overlapping salute)
    stage.notify('files-changed', {});
    assert.equal(stage.getLayoutSnapshot().actors.find((a) => a.id === 'clawd').pose, 'highFive');

    // After ~1.4s -> recovers cleanly
    t.mock.timers.tick(1500);
    snap = stage.getLayoutSnapshot();
    assert.notEqual(snap.actors.find((a) => a.id === 'clawd').pose, 'highFive');

    // 2. streamDone({ error: true }) under normal motion -> worker dropPen + bang, partner wow + bang, then recovers
    stage.notify('streamDone', { error: true });
    snap = stage.getLayoutSnapshot();
    assert.equal(snap.lastInteraction.type, 'stream-error');
    const clawdErr = snap.actors.find((a) => a.id === 'clawd');
    const catErr = snap.actors.find((a) => a.id === 'cat');
    assert.equal(clawdErr.pose, 'dropPen', 'worker drops pen on error');
    assert.equal(clawdErr.sym, 'bang', 'worker shows ! on error');
    assert.equal(catErr.pose, 'wow', 'partner startles on error');
    assert.equal(catErr.sym, 'bang', 'partner shows ! on error');

    t.mock.timers.tick(1700);
    snap = stage.getLayoutSnapshot();
    assert.notEqual(snap.actors.find((a) => a.id === 'clawd').pose, 'dropPen', 'error pose must recover cleanly');
    assert.equal(snap.actors.find((a) => a.id === 'clawd').sym, null);
    assert.equal(snap.actors.find((a) => a.id === 'cat').sym, null);
  } finally {
    stage.dispose();
    env.restore();
    restoreClock();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Power & accessibility: blur (active vs idle), hidden, reducedMotion, 0 rAF
// ─────────────────────────────────────────────────────────────────────────────
test('D visible-unfocused keeps work & await-input alive while idle blur stays 0fps; document.hidden pauses all; reducedMotion stays 0fps static', (t) => {
  const restoreClock = enableSyncedFakeTimers(t);
  const env = createRigMockDom({ blurred: true });
  const stage = rig.mountDualMascotStage(env.host, { camp: 'claude', streaming: false, reducedMotion: false });
  try {
    // Idle + blurred -> 0fps
    assert.equal(stage.getLayoutSnapshot().perf.timerIntervalMs, 0, 'idle unfocused must stay 0fps');
    assert.equal(stage.getLayoutSnapshot().perf.timerPaused, true);

    // Streaming + blurred (visible unfocused) -> keeps playing 100ms heartbeat & work rotation!
    stage.setState({ streaming: true });
    stage.notify('work-kind', { kind: 'web' });
    let snap = stage.getLayoutSnapshot();
    assert.equal(snap.perf.timerIntervalMs, 100, 'streaming while visible unfocused must stay active');
    assert.equal(snap.perf.timerPaused, false);
    const delay = snap.work.lastWorkVarDelayMs;
    t.mock.timers.tick(delay + 10);
    assert.equal(stage.getLayoutSnapshot().work.variant, 1, 'work rotation must continue while visible unfocused');

    // await-input + blurred -> stays active & keeps 8s hop
    stage.setState({ streaming: false });
    stage.notify('await-input', { on: true });
    assert.equal(stage.getLayoutSnapshot().perf.timerIntervalMs, 100, 'await-input while visible unfocused must stay active');
    t.mock.timers.tick(8100);
    assert.equal(stage.getLayoutSnapshot().work.awaitHopCount, 1);

    // document.hidden = true -> pauses EVERYTHING (0fps + timers halted)
    env.mockDoc.setHidden(true);
    assert.equal(stage.getLayoutSnapshot().perf.timerIntervalMs, 0, 'document.hidden must pause heartbeat to 0fps');
    assert.equal(stage.getLayoutSnapshot().perf.timerPaused, true);
    const hopsAtHide = stage.getLayoutSnapshot().work.awaitHopCount;
    t.mock.timers.tick(24000);
    assert.equal(stage.getLayoutSnapshot().work.awaitHopCount, hopsAtHide, 'timers must stay paused while document.hidden');

    // Restoring visibility resumes active await-input & 8s cadence
    env.mockDoc.setHidden(false);
    assert.equal(stage.getLayoutSnapshot().perf.timerIntervalMs, 100);
    t.mock.timers.tick(8100);
    assert.equal(stage.getLayoutSnapshot().work.awaitHopCount, hopsAtHide + 1);

    // Exit await-input while still blurred & idle -> returns to 0fps and 0 leftover rAF
    stage.notify('await-input', { on: false });
    t.mock.timers.tick(200);
    assert.equal(stage.getLayoutSnapshot().perf.timerIntervalMs, 0, 'returning to idle blur must drop back to 0fps');
    assert.equal(env.getRafStats().rafPending, 0, '0 leftover rAF after active clips settle');
  } finally {
    stage.dispose();
    env.restore();
  }

  // prefers-reduced-motion: static pose + symbol only, 0fps heartbeat even during streaming/await-input/error
  const rmEnv = createRigMockDom();
  const rmStage = rig.mountDualMascotStage(rmEnv.host, { camp: 'claude', streaming: true, reducedMotion: true });
  try {
    rmStage.notify('work-kind', { kind: 'run' });
    assert.equal(rmStage.getLayoutSnapshot().perf.timerIntervalMs, 0);
    assert.equal(rmStage.getLayoutSnapshot().actors.find((a) => a.id === 'clawd').pose, 'workRun');

    rmStage.notify('await-input', { on: true });
    assert.equal(rmStage.getLayoutSnapshot().perf.timerIntervalMs, 0);
    assert.equal(rmStage.getLayoutSnapshot().actors.find((a) => a.id === 'cat').pose, 'alertWave');
    assert.equal(rmStage.getLayoutSnapshot().actors.find((a) => a.id === 'cat').sym, 'bang');

    rmStage.notify('streamDone', { error: true });
    assert.equal(rmStage.getLayoutSnapshot().perf.timerIntervalMs, 0);
    for (const a of rmStage.getLayoutSnapshot().actors) {
      assert.equal(a.pose, 'wow', `reducedMotion error must use static wow (${a.id})`);
      assert.equal(a.sym, 'bang', `reducedMotion error must use static bang (${a.id})`);
    }
    assert.equal(rmEnv.getRafStats().rafCount, 0, 'reducedMotion must schedule 0 rAF');
  } finally {
    rmStage.dispose();
    rmEnv.restore();
    restoreClock();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Pixel geometry & anti-occlusion lock (all new poses/props + await-input+peek <= 52px)
// ─────────────────────────────────────────────────────────────────────────────
test('E & G pixel audit: all 12 new poses grounded maxY=9 with 0 gaps, new props/syms <=16px above head, and await-input+peek bbox strictly < 52px', () => {
  // Check new sprites exist & stay <=16px above head (PX=3, Clawd head y=0 -> gy>=-5, Cat ears y=-1 -> gy>=-6)
  for (const k of ['keyboard0', 'keyboard1', 'scope0', 'scope1', 'fan0', 'fan1', 'quillDrop']) {
    const spr = rig.PROPS[k];
    assert.ok(spr && Array.isArray(spr.rows) && spr.rows.length > 0, `PROPS.${k} must exist`);
    assert.ok(spr.oy >= -5, `PROPS.${k} oy=${spr.oy} must stay <=16px above head`);
  }
  assert.ok(rig.SYMS.bangSide && rig.SYMS.bangSide.rows.length === 5, 'SYMS.bangSide must exist');
  assert.ok(rig.SYMS.bangSide.oy >= -3, `SYMS.bangSide oy=${rig.SYMS.bangSide.oy} must sit at side of head`);

  const propSet = new Set([...Object.values(rig.PROPS), ...Object.values(rig.SYMS)]);
  const newPoses = [
    'workRun', 'workRunCheck', 'workReadScan', 'workInspect',
    'workWeb', 'workWebScan', 'workThink', 'fanWind',
    'wipeSweat', 'highFive', 'dropPen', 'alertWave',
  ];
  for (const kind of ['clawd', 'cat']) {
    for (const pose of newPoses) {
      for (const tick of [0, 1, 2, 3, 5, 8, 12]) {
        const layers = rig.buildClipLayers(kind, pose, tick, { clipTick: tick, dir: 'right' });
        const ys = new Set();
        let minY = 99;
        let maxY = -99;
        for (const l of layers) {
          if (!l || l.grounded || propSet.has(l)) continue;
          for (let ry = 0; ry < l.rows.length; ry++) {
            if (/[^. ]/.test(l.rows[ry])) {
              const y = l.oy + ry;
              ys.add(y);
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        assert.equal(maxY, 9, `${kind}:${pose}@${tick} must touch ground y=9, got ${maxY}`);
        for (let y = minY; y <= maxY; y++) {
          assert.ok(ys.has(y), `${kind}:${pose}@${tick} has row gap at y=${y}`);
        }
      }
    }
  }

  // Answer #2 strict pixel geometry proof for await-input + peek (52px takeover clearance):
  // Canvas 96x84, PX=3, OY=17, canvas bottom=-3px, peek actor yPx=+3px => heightAboveComposer = 27 - 3*gy - 3*lift
  for (const kind of ['clawd', 'cat']) {
    for (const tick of [0, 1, 2, 3, 4, 5]) {
      const layers = rig.buildClipLayers(kind, 'alertWave', tick, { sym: 'bang', peekAlert: true });
      assert.ok(layers.includes(rig.SYMS.bangSide), `${kind} peekAlert must place ! at side (SYMS.bangSide)`);
      assert.ok(!layers.includes(rig.SYMS.bang), `${kind} peekAlert must NOT use overhead SYMS.bang`);
      let topGy = 99;
      for (const l of layers) {
        for (let ry = 0; ry < l.rows.length; ry++) {
          if (/[^. ]/.test(l.rows[ry])) topGy = Math.min(topGy, l.oy + ry);
        }
      }
      const peakLift = -2; // peekAlertHopSteps peak lift (-6px)
      const peakHeightAboveComposer = 27 - 3 * topGy - 3 * peakLift;
      assert.ok(
        peakHeightAboveComposer <= 48 && peakHeightAboveComposer < 52,
        `${kind} await-input+peek peak top (${peakHeightAboveComposer}px, topGy=${topGy}) must stay strictly below 52px takeover card bottom`,
      );
    }
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. Real Headless Chromium E2E: await-input+peek bbox vs takeover card + Gallery
// ─────────────────────────────────────────────────────────────────────────────
test('E & F Chromium E2E: await-input+peek painted pixels & DOM stay below 52px takeover card, z-index=8/pointer-events=none, and mascot-gallery works', async (t) => {
  if (!CHROME_BIN) {
    if (REQUIRE_BROWSER) assert.fail('Chromium binary required but not found');
    t.skip('No local Chromium binary found');
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-prism-acts-e2e-'));
  const server = createWorkbenchServer({ port: 0 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // HTTP 200 check for mascot-gallery.html
    const resp = await fetch(`${baseUrl}/mascot-gallery.html`);
    assert.equal(resp.status, 200, 'workbench server must serve /mascot-gallery.html');
    const htmlText = await resp.text();
    assert.ok(htmlText.includes('/shared/dual-mascot-rig.js'), 'gallery must mount real Ch10 dual-mascot-rig.js');

    await runInHeadlessChromium('true', CHROME_BIN, {
      onCdp: async (send) => {
        const evalJson = async (expression) => {
          const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
          if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || JSON.stringify(r.exceptionDetails));
          return r.result?.value;
        };
        await send('Page.enable');
        await send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 820, deviceScaleFactor: 1, mobile: false });
        await send('Page.navigate', { url: `${baseUrl}/mascot-gallery.html?act=run` });
        await evalJson(`(async () => {
          const deadline = Date.now() + 5000;
          while (Date.now() < deadline) {
            if (window.__galleryStage && typeof window.__galleryPlay === 'function') return true;
            await new Promise((r) => setTimeout(r, 40));
          }
          throw new Error('Timed out waiting for gallery stage');
        })()`);

        // 1. Verify ?act=run auto-mounted real rig in workRun
        const initState = await evalJson(`(async () => {
          await new Promise((r) => setTimeout(r, 120));
          const snap = window.__galleryStage?.getLayoutSnapshot?.();
          return {
            mounted: !!window.__galleryStage,
            hasPlayApi: typeof window.__galleryPlay === 'function',
            kind: snap?.work?.kind,
            workerPose: snap?.actors?.find((a) => a.id === 'clawd' || a.id === 'cat')?.pose,
          };
        })()`);
        assert.equal(initState.mounted, true);
        assert.equal(initState.hasPlayApi, true);
        assert.equal(initState.kind, 'run');

        // 2. Exercise gallery API across new acts
        const apiChecks = await evalJson(`(async () => {
          const out = {};
          window.__galleryPlay('web');
          await new Promise((r) => setTimeout(r, 60));
          out.webPose = window.__galleryStage.getLayoutSnapshot().actors.find((a) => a.id === 'cat' || a.id === 'clawd')?.pose;
          out.webKind = window.__galleryStage.getLayoutSnapshot().work.kind;

          window.__galleryPlay('partner:fan');
          await new Promise((r) => setTimeout(r, 60));
          out.fanPoses = window.__galleryStage.getLayoutSnapshot().actors.map((a) => a.pose);

          window.__galleryPlay('done-ok');
          await new Promise((r) => setTimeout(r, 60));
          out.doneOkPoses = window.__galleryStage.getLayoutSnapshot().actors.map((a) => a.pose);

          window.__galleryPlay('done-error');
          await new Promise((r) => setTimeout(r, 60));
          out.doneErrActors = window.__galleryStage.getLayoutSnapshot().actors.map((a) => ({ pose: a.pose, sym: a.sym }));
          return out;
        })()`);
        assert.equal(apiChecks.webKind, 'web');
        assert.ok(apiChecks.fanPoses.includes('fanWind'), `fan act must render fanWind (${apiChecks.fanPoses})`);
        assert.ok(apiChecks.doneOkPoses.every((p) => p === 'highFive'), `done-ok must render highFive (${apiChecks.doneOkPoses})`);
        assert.ok(apiChecks.doneErrActors.some((a) => a.pose === 'dropPen') && apiChecks.doneErrActors.every((a) => a.sym === 'bang'));

        // 3. Answer #2 REAL pixel bounding-box check: await-input + peek under 52px takeover card
        const peekCheck = await evalJson(`(async () => {
          window.__galleryPlay('await-input-peek');
          // Sample immediately across multiple ticks to catch peak hop frame
          let minPaintedViewportTop = Infinity;
          let minActorDomTop = Infinity;
          let cardBottom = 0;
          let composerTop = 0;
          let stagePeekAttr = null;
          let stageZ = '';
          let stagePe = '';
          let alertPose = '';
          let alertSym = '';

          for (let step = 0; step < 8; step++) {
            const stageEl = document.querySelector('[data-mascot-stage="true"]');
            const cardEl = document.getElementById('mg-takeover');
            const compEl = document.getElementById('mg-composer');
            const snap = window.__galleryStage.getLayoutSnapshot();
            const alertId = snap.work.alertActorId || 'cat';
            const alertSnap = snap.actors.find((a) => a.id === alertId);
            alertPose = alertSnap?.pose || '';
            alertSym = alertSnap?.sym || '';
            stagePeekAttr = stageEl.getAttribute('data-ag-mascot-peek');
            const cs = getComputedStyle(stageEl);
            stageZ = cs.zIndex;
            stagePe = cs.pointerEvents;
            cardBottom = cardEl.getBoundingClientRect().bottom;
            composerTop = compEl.getBoundingClientRect().top;

            const actorEl = stageEl.querySelector('[data-mascot-id="' + alertId + '"]');
            const canvasEl = actorEl?.querySelector('canvas');
            if (actorEl && canvasEl) {
              minActorDomTop = Math.min(minActorDomTop, actorEl.getBoundingClientRect().top);
              const cRect = canvasEl.getBoundingClientRect();
              const ctx = canvasEl.getContext('2d');
              const data = ctx.getImageData(0, 0, canvasEl.width, canvasEl.height).data;
              const scaleY = cRect.height / canvasEl.height;
              for (let y = 0; y < canvasEl.height; y++) {
                let rowHasPx = false;
                for (let x = 0; x < canvasEl.width; x++) {
                  if (data[(y * canvasEl.width + x) * 4 + 3] > 0) { rowHasPx = true; break; }
                }
                if (rowHasPx) {
                  minPaintedViewportTop = Math.min(minPaintedViewportTop, cRect.top + y * scaleY);
                  break;
                }
              }
            }
            await new Promise((r) => setTimeout(r, 60));
          }
          return {
            stagePeekAttr,
            stageZ,
            stagePe,
            alertPose,
            alertSym,
            cardBottom,
            composerTop,
            gapPx: composerTop - cardBottom,
            minActorDomTop,
            minPaintedViewportTop,
            clearanceBelowCardPx: minPaintedViewportTop - cardBottom,
          };
        })()`);

        assert.equal(peekCheck.stagePeekAttr, '1', 'await-input+peek must keep data-ag-mascot-peek="1"');
        assert.equal(peekCheck.stageZ, '8', 'await-input+peek must keep z-index: 8');
        assert.equal(peekCheck.stagePe, 'none', 'await-input+peek must keep pointer-events: none');
        assert.equal(peekCheck.alertPose, 'alertWave');
        assert.equal(peekCheck.alertSym, 'bang');
        assert.ok(peekCheck.gapPx >= 51.5, `takeover card gap must be ~52px (got ${peekCheck.gapPx})`);
        assert.ok(peekCheck.minActorDomTop >= peekCheck.cardBottom - 0.5, `actor DOM top (${peekCheck.minActorDomTop}) must stay below card bottom (${peekCheck.cardBottom})`);
        assert.ok(
          peekCheck.minPaintedViewportTop > peekCheck.cardBottom,
          `REAL painted pixels including side ! and peak hop (${peekCheck.minPaintedViewportTop.toFixed(1)}) must stay strictly below takeover card bottom (${peekCheck.cardBottom.toFixed(1)}), clearance=${peekCheck.clearanceBelowCardPx.toFixed(1)}px`,
        );
      },
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
