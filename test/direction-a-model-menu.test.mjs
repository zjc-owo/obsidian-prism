import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  buildDisableTransitionsHelper,
  findChromiumBinary,
  shouldRequireBrowser,
  runInHeadlessChromium,
  toRgb,
  toAlpha,
} from './helpers/chromium.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const effortCore = require(path.join(ROOT, 'vendor', 'effort-slider', 'effort-core.js'));
const upstreamClient = require(path.join(ROOT, 'vendor', 'effort-slider', 'upstream-client.js'));
const locales = require(path.join(ROOT, 'i18n-locales.js'));
const cdp = require(path.join(ROOT, 'cdp.js'));

function createMiniDom({ lang = 'zh-CN', storage = new Map() } = {}) {
  const matchSimple = (el, sel) => {
    if (!el || el.nodeType !== 1) return false;
    let rem = sel.trim();
    if (!rem || rem === '*') return true;
    const notMatches = [];
    rem = rem.replace(/:not\(([^)]+)\)/g, (_, inner) => { notMatches.push(inner); return ''; });
    const tagM = rem.match(/^[a-zA-Z0-9_-]+/);
    if (tagM) {
      if (el.tagName !== tagM[0].toUpperCase()) return false;
      rem = rem.slice(tagM[0].length);
    }
    const idM = rem.match(/#([a-zA-Z0-9_-]+)/);
    if (idM) {
      if (el.id !== idM[1]) return false;
      rem = rem.replace(idM[0], '');
    }
    for (const cm of rem.matchAll(/\.([a-zA-Z0-9_-]+)/g)) {
      if (!el.classList.contains(cm[1])) return false;
    }
    for (const am of rem.matchAll(/\[([^\]=~^$*]+)(?:([~^$*]?)=["']?([^"'\]]*)["']?)?\]/g)) {
      const [, k, op, v] = am;
      if (!el.hasAttribute(k)) return false;
      const actual = el.getAttribute(k);
      if (op === '^') { if (!String(actual).startsWith(v)) return false; }
      else if (op === '') { if (actual !== v) return false; }
      else if (op === '~') { if (!String(actual).split(/\s+/).includes(v)) return false; }
    }
    for (const neg of notMatches) {
      if (el.matches(neg)) return false;
    }
    return true;
  };

  class MiniText {
    constructor(val) {
      this.nodeType = 3;
      this.nodeValue = String(val ?? '');
      this.parentNode = null;
      this.parentElement = null;
    }
    get textContent() { return this.nodeValue; }
    set textContent(v) { this.nodeValue = String(v ?? ''); }
    remove() {
      if (!this.parentElement) return;
      this.parentElement.childNodes = this.parentElement.childNodes.filter((n) => n !== this);
      this.parentElement = null;
      this.parentNode = null;
    }
  }

  class MiniEl {
    constructor(tag = 'div', attrs = {}, text = '') {
      this.nodeType = 1;
      this.tagName = tag.toUpperCase();
      this.attrs = new Map();
      this.children = [];
      this.childNodes = [];
      this.parentElement = null;
      this.parentNode = null;
      this.ownerDocument = doc;
      this.hidden = false;
      this.disabled = false;
      this._listeners = new Map();
      this._captureListeners = new Map();
      this.style = {
        _m: new Map(),
        setProperty(k, v) { this._m.set(k, String(v)); this[k] = String(v); },
        getPropertyValue(k) { return this._m.get(k) || ''; },
        removeProperty(k) { this._m.delete(k); delete this[k]; },
      };
      this.classList = {
        _s: new Set(),
        add: (...cs) => { cs.forEach((c) => c && this.classList._s.add(c)); this._syncCls(); },
        remove: (...cs) => { cs.forEach((c) => c && this.classList._s.delete(c)); this._syncCls(); },
        contains: (c) => this.classList._s.has(c),
        toggle: (c, f) => {
          const on = f === undefined ? !this.classList._s.has(c) : Boolean(f);
          if (on) this.classList._s.add(c); else this.classList._s.delete(c);
          this._syncCls();
          return on;
        },
      };
      for (const [k, v] of Object.entries(attrs)) {
        if (k === 'class') this.className = v;
        else this.setAttribute(k, v);
      }
      if (text) this.appendChild(new MiniText(text));
    }
    _syncCls() { this.attrs.set('class', [...this.classList._s].join(' ')); }
    get className() { return this.attrs.get('class') || ''; }
    set className(v) {
      this.classList._s.clear();
      String(v || '').split(/\s+/).filter(Boolean).forEach((c) => this.classList._s.add(c));
      this._syncCls();
    }
    get id() { return this.attrs.get('id') || ''; }
    set id(v) { this.setAttribute('id', v); }
    get isConnected() {
      let cur = this;
      while (cur) { if (cur === html) return true; cur = cur.parentElement; }
      return false;
    }
    get firstChild() { return this.childNodes[0] || null; }
    get firstElementChild() { return this.children[0] || null; }
    get nextElementSibling() {
      if (!this.parentElement) return null;
      const idx = this.parentElement.children.indexOf(this);
      return idx >= 0 ? this.parentElement.children[idx + 1] || null : null;
    }
    get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
    set textContent(v) {
      for (const n of this.childNodes) { n.parentElement = null; n.parentNode = null; }
      this.children = [];
      this.childNodes = [];
      const s = String(v ?? '');
      if (s) this.appendChild(new MiniText(s));
    }
    setAttribute(k, v) {
      const s = String(v);
      this.attrs.set(k, s);
      if (k === 'class') {
        this.classList._s.clear();
        s.split(/\s+/).filter(Boolean).forEach((c) => this.classList._s.add(c));
      }
      if (k === 'disabled') this.disabled = true;
    }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    hasAttribute(k) { return this.attrs.has(k); }
    removeAttribute(k) {
      this.attrs.delete(k);
      if (k === 'disabled') this.disabled = false;
    }
    appendChild(child) {
      if (child.parentElement) child.remove();
      child.parentElement = this;
      child.parentNode = this;
      this.childNodes.push(child);
      if (child.nodeType === 1) this.children.push(child);
      return child;
    }
    insertBefore(child, ref) {
      if (!ref) return this.appendChild(child);
      if (child.parentElement) child.remove();
      child.parentElement = this;
      child.parentNode = this;
      const nIdx = this.childNodes.indexOf(ref);
      if (nIdx < 0) this.childNodes.push(child);
      else this.childNodes.splice(nIdx, 0, child);
      if (child.nodeType === 1) {
        const eIdx = this.children.indexOf(ref);
        if (eIdx < 0) this.children.push(child);
        else this.children.splice(eIdx, 0, child);
      }
      return child;
    }
    removeChild(child) {
      if (child && child.parentElement === this) child.remove();
      return child;
    }
    remove() {
      if (!this.parentElement) return;
      this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
      this.parentElement.childNodes = this.parentElement.childNodes.filter((c) => c !== this);
      this.parentElement = null;
      this.parentNode = null;
    }
    contains(el) {
      let cur = el;
      while (cur) { if (cur === this) return true; cur = cur.parentElement; }
      return false;
    }
    matches(sel) {
      return sel.split(',').some((raw) => {
        const parts = raw.trim().split(/\s+/);
        const last = parts[parts.length - 1];
        if (!matchSimple(this, last)) return false;
        if (parts.length === 1) return true;
        let cur = this.parentElement;
        for (let i = parts.length - 2; i >= 0; i--) {
          while (cur && !matchSimple(cur, parts[i])) cur = cur.parentElement;
          if (!cur) return false;
          cur = cur.parentElement;
        }
        return true;
      });
    }
    closest(sel) {
      let cur = this;
      while (cur) { if (cur.nodeType === 1 && cur.matches(sel)) return cur; cur = cur.parentElement; }
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        for (const c of n.children) {
          if (c.matches(sel)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    addEventListener(type, fn, opts) {
      const cap = opts === true || Boolean(opts && opts.capture);
      const map = cap ? this._captureListeners : this._listeners;
      if (!map.has(type)) map.set(type, new Set());
      map.get(type).add(fn);
    }
    removeEventListener(type, fn, opts) {
      const cap = opts === true || Boolean(opts && opts.capture);
      const map = cap ? this._captureListeners : this._listeners;
      map.get(type)?.delete(fn);
    }
    dispatchEvent(ev) {
      const pathNodes = [];
      let cur = this;
      while (cur) { pathNodes.push(cur); cur = cur.parentElement; }
      pathNodes.push(doc);
      pathNodes.push(win);
      ev.target = ev.target || this;
      let stopped = false;
      let immStopped = false;
      let defaultPrevented = false;
      ev.stopPropagation = () => { stopped = true; };
      ev.stopImmediatePropagation = () => { stopped = true; immStopped = true; };
      ev.preventDefault = () => { defaultPrevented = true; };
      Object.defineProperty(ev, 'defaultPrevented', { get: () => defaultPrevented, configurable: true });
      for (let i = pathNodes.length - 1; i >= 0 && !stopped; i--) {
        const node = pathNodes[i];
        for (const fn of [...(node._captureListeners?.get(ev.type) || [])]) {
          if (immStopped) break;
          fn(ev);
        }
      }
      for (let i = 0; i < pathNodes.length && !stopped; i++) {
        const node = pathNodes[i];
        for (const fn of [...(node._listeners?.get(ev.type) || [])]) {
          if (immStopped) break;
          fn(ev);
        }
        if (!ev.bubbles) break;
      }
      return !defaultPrevented;
    }
    click() {
      return this.dispatchEvent({ type: 'click', bubbles: true });
    }
  }

  const doc = {
    documentElement: null,
    head: null,
    body: null,
    defaultView: null,
    _listeners: new Map(),
    _captureListeners: new Map(),
    createElement: (tag) => new MiniEl(tag),
    createTextNode: (t) => new MiniText(t),
    getElementById: (id) => doc.documentElement.querySelector(`#${id}`),
    querySelector: (s) => doc.documentElement.querySelector(s),
    querySelectorAll: (s) => doc.documentElement.querySelectorAll(s),
    addEventListener(type, fn, opts) {
      const cap = opts === true || Boolean(opts && opts.capture);
      const map = cap ? this._captureListeners : this._listeners;
      if (!map.has(type)) map.set(type, new Set());
      map.get(type).add(fn);
    },
    removeEventListener(type, fn, opts) {
      const cap = opts === true || Boolean(opts && opts.capture);
      const map = cap ? this._captureListeners : this._listeners;
      map.get(type)?.delete(fn);
    },
  };
  const html = new MiniEl('html', { 'data-ag-cs-lang': lang });
  const head = new MiniEl('head');
  const body = new MiniEl('body');
  html.appendChild(head);
  html.appendChild(body);
  doc.documentElement = html;
  doc.head = head;
  doc.body = body;

  const localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k),
  };

  class FakeMO {
    constructor(cb) { this.cb = cb; }
    observe() {}
    disconnect() {}
    takeRecords() { return []; }
  }

  const win = {
    document: doc,
    localStorage,
    MutationObserver: FakeMO,
    navigator: { language: lang },
    __agCsLocales: locales,
    _listeners: new Map(),
    _captureListeners: new Map(),
    addEventListener(type, fn, opts) {
      const cap = opts === true || Boolean(opts && opts.capture);
      const map = cap ? this._captureListeners : this._listeners;
      if (!map.has(type)) map.set(type, new Set());
      map.get(type).add(fn);
    },
    removeEventListener(type, fn, opts) {
      const cap = opts === true || Boolean(opts && opts.capture);
      const map = cap ? this._captureListeners : this._listeners;
      map.get(type)?.delete(fn);
    },
  };
  doc.defaultView = win;

  return { doc, html, head, body, win, storage, MiniEl };
}

test('5-level effort mapping covers auto, minimal/low, medium, high, xhigh/max, fixed-only, and out-of-range off/minimal/xhigh', () => {
  const zh = effortCore.resolveEffortStrings({ documentElement: { getAttribute: () => 'zh-CN' } }, { __agCsLocales: locales });
  assert.equal(zh.title, '推理等级');
  assert.equal(zh.auto, '自动');
  assert.equal(zh.low, '低');
  assert.equal(zh.medium, '中');
  assert.equal(zh.high, '高');
  assert.equal(zh.max, '极高');
  assert.equal(zh.fixed, '固定');
  assert.equal(zh.unsupported, '该模型不支持');

  // 1) Full 5-slot model: auto / low / medium / high / max
  const mFull = effortCore.mapEffortProfileTo5Slots({
    levels: [
      { effort: 'auto', label: 'Auto' },
      { effort: 'low', label: 'Low' },
      { effort: 'medium', label: 'Medium' },
      { effort: 'high', label: 'High' },
      { effort: 'max', label: 'Max' },
    ],
    currentEffort: 'auto',
    locked: false,
  }, zh);
  assert.equal(mFull.activeSlotId, 'auto');
  assert.equal(mFull.displayValue, '自动');
  assert.deepEqual(mFull.slots.map((s) => [s.id, s.targetEffort, s.disabled, s.active]), [
    ['auto', 'auto', false, true],
    ['low', 'low', false, false],
    ['medium', 'medium', false, false],
    ['high', 'high', false, false],
    ['max', 'max', false, false],
  ]);

  // 2) Model without auto, max slot maps to xhigh; displayValue shows real host tier (超高, not merged 极高)
  const mXHigh = effortCore.mapEffortProfileTo5Slots({
    levels: [
      { effort: 'low', label: 'Low' },
      { effort: 'medium', label: 'Medium' },
      { effort: 'high', label: 'High' },
      { effort: 'xhigh', label: 'Extra' },
    ],
    currentEffort: 'xhigh',
    locked: false,
  }, zh);
  assert.equal(mXHigh.activeSlotId, 'max');
  assert.equal(mXHigh.displayValue, '超高');
  assert.equal(mXHigh.slots[0].disabled, true);
  assert.equal(mXHigh.slots[0].title, '该模型不支持');
  assert.equal(mXHigh.slots[4].targetEffort, 'xhigh');
  assert.equal(mXHigh.slots[4].active, true);

  // 3) Model with BOTH xhigh and max -> max slot prefers max; active=xhigh falls outside 5 slots & displays localized 超高
  const mBothTop = effortCore.mapEffortProfileTo5Slots({
    levels: [
      { effort: 'low', label: 'Low' },
      { effort: 'medium', label: 'Medium' },
      { effort: 'high', label: 'High' },
      { effort: 'xhigh', label: 'Extra' },
      { effort: 'max', label: 'Max' },
    ],
    currentEffort: 'xhigh',
    currentLabel: 'Extra',
    locked: false,
  }, zh);
  assert.equal(mBothTop.slots[4].targetEffort, 'max', '极高 must prefer max over xhigh when both exist');
  assert.equal(mBothTop.activeSlotId, null, 'Out-of-5-slot active xhigh selects 0 segments');
  assert.equal(mBothTop.displayValue, '超高', 'Right value shows real localized xhigh tier');

  // 4) Model with minimal only (no low) -> low slot maps to minimal; displayValue shows real host tier (最低)
  const mMinOnly = effortCore.mapEffortProfileTo5Slots({
    levels: [
      { effort: 'minimal', label: 'Minimal' },
      { effort: 'medium', label: 'Medium' },
      { effort: 'high', label: 'High' },
    ],
    currentEffort: 'minimal',
    locked: false,
  }, zh);
  assert.equal(mMinOnly.activeSlotId, 'low');
  assert.equal(mMinOnly.displayValue, '最低');
  assert.equal(mMinOnly.slots[1].targetEffort, 'minimal');
  assert.equal(mMinOnly.slots[1].disabled, false);
  assert.equal(mMinOnly.slots[4].disabled, true);
  assert.equal(mMinOnly.slots[4].title, '该模型不支持');

  // 5) Model with BOTH minimal and low -> low slot maps to low; active=minimal selects 0 segments & displays localized 最低
  const mMinAndLow = effortCore.mapEffortProfileTo5Slots({
    levels: [
      { effort: 'minimal', label: 'Minimal' },
      { effort: 'low', label: 'Low' },
      { effort: 'medium', label: 'Medium' },
      { effort: 'high', label: 'High' },
    ],
    currentEffort: 'minimal',
    currentLabel: 'Minimal',
    locked: false,
  }, zh);
  assert.equal(mMinAndLow.slots[1].targetEffort, 'low');
  assert.equal(mMinAndLow.activeSlotId, null);
  assert.equal(mMinAndLow.displayValue, '最低');

  // 6) Host has off -> off NEVER appears in 5 segments; active=off selects 0 segments & displays localized 关闭
  const mOff = effortCore.mapEffortProfileTo5Slots({
    levels: [
      { effort: 'off', label: 'Off' },
      { effort: 'low', label: 'Low' },
      { effort: 'medium', label: 'Medium' },
      { effort: 'high', label: 'High' },
    ],
    currentEffort: 'off',
    currentLabel: 'Off',
    locked: false,
  }, zh);
  assert.equal(mOff.slots.length, 5);
  assert.equal(mOff.slots.some((s) => s.targetEffort === 'off' || s.id === 'off'), false);
  assert.equal(mOff.activeSlotId, null);
  assert.equal(mOff.displayValue, '关闭');

  // 7) Fixed-only model -> entire group disabled, 0 active, right displays 固定
  const mFixed = effortCore.mapEffortProfileTo5Slots({
    levels: [{ effort: 'fixed', label: 'Fixed' }],
    currentEffort: 'fixed',
    locked: true,
  }, zh);
  assert.equal(mFixed.groupDisabled, true);
  assert.equal(mFixed.activeSlotId, null);
  assert.equal(mFixed.displayValue, '固定');
  assert.ok(mFixed.slots.every((s) => s.disabled && !s.active && s.title === '该模型不支持'));
});

test('Segmented UI interaction: unsupported slots disabled, switching keeps menu open, effortMemory remembers across reopen, and Orchestrator uses same 5-level control', () => {
  const storage = new Map();
  const env = createMiniDom({ lang: 'zh-CN', storage });

  const OPT = {
    orch: { label: 'Orchestrator (Opus 5.5)', modelId: 'orchestrator-opus', value: 10 },
    neonLow: { label: 'Gemini 4 Neon (Low)', modelId: 'g4n-low', value: 21 },
    neonMed: { label: 'Gemini 4 Neon (Medium)', modelId: 'g4n-med', value: 22 },
    neonHigh: { label: 'Gemini 4 Neon (High)', modelId: 'g4n-high', value: 23 },
    neonXHigh: { label: 'Gemini 4 Neon (XHigh)', modelId: 'g4n-xh', value: 24 },
    opusAuto: { label: 'Claude Opus 5.5 (Auto)', modelId: 'opus-auto', value: 30 },
    opusLow: { label: 'Claude Opus 5.5 (Low)', modelId: 'opus-low', value: 31 },
    opusMed: { label: 'Claude Opus 5.5 (Medium)', modelId: 'opus-med', value: 32 },
    opusHigh: { label: 'Claude Opus 5.5 (High)', modelId: 'opus-high', value: 33 },
    opusMax: { label: 'Claude Opus 5.5 (Max)', modelId: 'opus-max', value: 34 },
  };
  const effortIndex = new Map([
    ['Gemini 4 Neon', new Map([['low', OPT.neonLow], ['medium', OPT.neonMed], ['high', OPT.neonHigh], ['xhigh', OPT.neonXHigh]])],
    ['Claude Opus 5.5', new Map([['auto', OPT.opusAuto], ['low', OPT.opusLow], ['medium', OPT.opusMed], ['high', OPT.opusHigh], ['max', OPT.opusMax]])],
  ]);
  const modelOptions = [OPT.orch, OPT.neonLow, OPT.neonMed, OPT.neonHigh, OPT.neonXHigh, OPT.opusAuto, OPT.opusLow, OPT.opusMed, OPT.opusHigh, OPT.opusMax];

  let selectedModel = OPT.neonMed;
  let openState = true;
  const commitCalls = [];
  const orchCalls = [];
  const orchPick = {
    model: OPT.opusHigh.value,
    select(v) {
      orchCalls.push(v);
      orchPick.model = v === 0 ? OPT.opusHigh.value : v;
    },
  };

  const makeFiber = () => ({
    memoizedProps: {
      value: {
        effortIndex,
        modelOptions,
        get selectedModel() { return selectedModel; },
        orchestratorPlanners: [OPT.opusAuto, OPT.opusLow, OPT.opusMed, OPT.opusHigh, OPT.opusMax],
        orchestratorPlannerIndex: effortIndex,
        orchestratorDefaultPlanner: OPT.opusHigh,
        orchestratorPick: orchPick,
      },
    },
    return: {
      memoizedProps: {
        modelOptions,
        get selectedModel() { return selectedModel; },
        open: true,
        setIsOpen(next) {
          openState = Boolean(next);
          if (openState) {
            if (!panel.isConnected) env.body.appendChild(panel);
          } else if (panel.isConnected) {
            panel.remove();
          }
        },
        setSelectedModel(opt) { selectedModel = opt; },
      },
      return: {
        memoizedProps: { conversationId: 'conv-1', placement: 'top-start' },
        return: {
          memoizedProps: {
            value: {
              setModelConfigByLabelForConversation(label, cid, keepOpen) {
                commitCalls.push({ label, cid, keepOpen });
                const hit = modelOptions.find((o) => o.label === label);
                if (hit) selectedModel = hit;
              },
            },
          },
          return: null,
        },
      },
    },
  });

  const trig = new env.MiniEl('button', { 'data-testid': 'model-selector-trigger', 'aria-expanded': 'true' });
  const outer = new env.MiniEl('span', { class: 'min-w-0' }, 'Gemini 4 Neon');
  const effSpan = new env.MiniEl('span', { class: 'opacity-70' }, ' Medium');
  outer.appendChild(effSpan);
  trig.appendChild(outer);
  trig.__reactFiber$test = makeFiber();
  env.body.appendChild(trig);

  const panel = new env.MiniEl('div', { 'data-testid': 'model-selector-panel', role: 'menu' });
  const orchRow = new env.MiniEl('div', { role: 'menuitem', 'data-testid': 'model-selector-orchestrator' }, 'Orchestrator');
  const neonRow = new env.MiniEl('div', { role: 'menuitem' });
  const neonG = new env.MiniEl('span', { 'data-testid': 'model-selector-effort-group', 'data-model-base': 'Gemini 4 Neon' }, 'Gemini 4 Neon');
  const neonS = new env.MiniEl('span', {}, 'Medium');
  neonRow.appendChild(neonG);
  neonRow.appendChild(neonS);
  const opusRow = new env.MiniEl('div', { role: 'menuitem' });
  const opusG = new env.MiniEl('span', { 'data-testid': 'model-selector-effort-group', 'data-model-base': 'Claude Opus 5.5' }, 'Claude Opus 5.5');
  const opusS = new env.MiniEl('span', {}, 'High');
  opusRow.appendChild(opusG);
  opusRow.appendChild(opusS);
  panel.appendChild(orchRow);
  panel.appendChild(neonRow);
  panel.appendChild(opusRow);
  panel.__reactFiber$test = makeFiber();
  env.body.appendChild(panel);

  // Verify 5+1 anti-translation attributes are stamped BEFORE DOM insertion
  const REQUIRED_NO_TR = [
    ['data-ag-i18n-skip', '1'],
    ['data-ag-no-tr', '1'],
    ['data-no-translate', '1'],
    ['data-translate', 'no'],
    ['translate', 'no'],
  ];
  let checkedHeadingPreInsert = false;
  const origInsertBefore = panel.insertBefore.bind(panel);
  panel.insertBefore = (node, ref) => {
    if (node.classList?.contains('ces-menu-heading')) {
      for (const [k, v] of REQUIRED_NO_TR) {
        assert.equal(node.getAttribute(k), v, `.ces-menu-heading must carry ${k}="${v}" before insertion`);
      }
      assert.equal(node.classList.contains('notranslate'), true);
      checkedHeadingPreInsert = true;
    }
    return origInsertBefore(node, ref);
  };

  let checkedCardPreInsert = false;
  const origBodyAppend = env.body.appendChild.bind(env.body);
  env.body.appendChild = (node) => {
    if (node && node.classList?.contains('ces-eff-card')) {
      for (const [k, v] of REQUIRED_NO_TR) {
        assert.equal(node.getAttribute(k), v, `.ces-eff-card must carry ${k}="${v}" before insertion`);
      }
      assert.equal(node.classList.contains('notranslate'), true);
      checkedCardPreInsert = true;
    }
    return origBodyAppend(node);
  };

  const obs = upstreamClient.installAntigravityObserver({
    document: env.doc,
    window: env.win,
    MutationObserver: env.win.MutationObserver,
  });
  assert.equal(checkedHeadingPreInsert, true, 'Menu heading must be mounted at TOP of panel via insertBefore with pre-insert 5+1 attrs');
  assert.equal(panel.firstElementChild.classList.contains('ces-menu-heading'), true, 'Model menu must show heading at TOP');
  assert.equal(panel.querySelector('.ces-ag-section'), null, 'Host model menu must NOT display segmented reasoning effort section');
  assert.equal(panel.querySelectorAll('.ces-seg-btn').length, 0, 'Host model menu must contain 0 segmented effort buttons');

  // Verify zero inline <style> injected
  assert.equal(env.doc.getElementById('ag-codex-effort-slider-styles'), null, 'Must not inject inline slider <style>');
  assert.equal(env.doc.getElementById('ag-prism-effort-slider-hide'), null, 'Must not inject #ag-prism-effort-slider-hide');

  // Close panel and open Effort Card on trigger click
  panel.remove();
  obs.rescan();
  trig.click();
  assert.equal(checkedCardPreInsert, true, 'Effort Card must carry 5+1 anti-translation attrs before DOM insertion');
  const card = env.doc.querySelector('.ces-eff-card');
  assert.ok(card, 'Clicking trigger must open Effort Card');
  assert.equal(card.getAttribute('role'), 'dialog');
  assert.equal(card.getAttribute('aria-label'), '推理强度');

  // Verify Gemini 4 Neon's exact committable tiers in card (low/medium/high/xhigh, no auto/off/fixed)
  const btns = card.querySelectorAll('.ces-seg-btn');
  const autoBtn = card.querySelector('[data-ces-part="card-auto"]');
  assert.equal(btns.length, 4);
  assert.deepEqual(btns.map((b) => b.textContent), ['低', '中', '高', '超高']);
  assert.equal(autoBtn.disabled, true);
  assert.equal(autoBtn.getAttribute('title'), '该模型不支持自动');
  assert.equal(btns[1].getAttribute('data-active'), 'true');
  assert.equal(btns[3].getAttribute('data-target-effort'), 'xhigh');
  assert.equal(card.querySelector('.ces-eff-lv').textContent, '中');

  // Clicking disabled Auto button does NOT commit and keeps card open
  autoBtn.click();
  assert.equal(commitCalls.length, 0);
  assert.ok(env.doc.querySelector('.ces-eff-card'));

  // Clicking "超高" commits Gemini 4 Neon (XHigh) immediately, keeps card open, and persists in effortMemory
  btns[3].click();
  assert.equal(commitCalls.length, 1);
  assert.equal(commitCalls[0].label, 'Gemini 4 Neon (XHigh)');
  assert.equal(commitCalls[0].keepOpen, false, 'Committing from Effort Card while host menu is closed must pass keepOpen=false');
  assert.ok(env.doc.querySelector('.ces-eff-card'), 'Switching effort must NOT close the Effort Card');
  assert.equal(card.querySelector('.ces-eff-lv').textContent, '超高');
  assert.equal(btns[3].getAttribute('data-active'), 'true');
  const savedMem = JSON.parse(storage.get('ag.prism.effortMemory.v1'));
  assert.equal(savedMem.models['Gemini 4 Neon'], 'xhigh');

  // Click model name link -> closes card and opens host model menu
  openState = false;
  card.querySelector('.ces-eff-model-link').click();
  assert.equal(env.doc.querySelector('.ces-eff-card'), null);
  assert.equal(openState, true, 'Model name link must open host menu via setIsOpen(true)');
  env.body.appendChild(panel);
  obs.rescan();

  // Switch to Orchestrator via panel row click (capture-phase intercept, menu stays open)
  orchRow.click();
  assert.equal(selectedModel, OPT.orch);
  assert.equal(openState, true, 'Switching to Orchestrator must keep menu open');
  assert.equal(panel.querySelector('[data-testid="orchestrator-effort-bar"]'), null, 'Must never mount retired crystal bar');

  // Close menu and open Orchestrator card: planner is Opus 5.5 (auto supported + low/medium/high/max, currently High)
  panel.remove();
  obs.rescan();
  trig.click();
  const orchCard = env.doc.querySelector('.ces-eff-card');
  assert.ok(orchCard);
  const orchBtns = orchCard.querySelectorAll('.ces-seg-btn');
  const orchAutoBtn = orchCard.querySelector('[data-ces-part="card-auto"]');
  assert.equal(orchAutoBtn.disabled, false, 'Orchestrator Opus planner supports Auto');
  assert.equal(orchCard.querySelector('[data-ces-part="card-model-name"]').textContent, 'Orchestrator · Claude Opus 5.5');
  assert.deepEqual(orchBtns.map((b) => b.textContent), ['低', '中', '高', '极高']);
  assert.equal(orchBtns[2].getAttribute('data-active'), 'true');
  assert.equal(orchCard.querySelector('.ces-eff-lv').textContent, '高');

  // Switch Orchestrator planner effort to 极高 -> commits via orchPick.select(OPT.opusMax.value)
  orchBtns[3].click();
  assert.deepEqual(orchCalls, [OPT.opusMax.value]);
  assert.ok(env.doc.querySelector('.ces-eff-card'));
  assert.equal(orchCard.querySelector('.ces-eff-lv').textContent, '极高');
  const savedMem2 = JSON.parse(storage.get('ag.prism.effortMemory.v1'));
  assert.equal(savedMem2.orch['Claude Opus 5.5'], 'max');

  // Close & reopen (new observer instance): switching back to Neon via host menu carries over / restores xhigh and reopens Effort Card!
  obs.stop();
  env.body.appendChild(panel);
  const obs2 = upstreamClient.installAntigravityObserver({
    document: env.doc,
    window: env.win,
    MutationObserver: env.win.MutationObserver,
  });
  neonRow.click();
  assert.equal(selectedModel.label, 'Gemini 4 Neon (XHigh)', 'effortMemory / carry-over must select Gemini 4 Neon (XHigh)');
  const reopenedCard = env.doc.querySelector('.ces-eff-card');
  assert.ok(reopenedCard, 'Switching normal model row must reopen Effort Card');
  assert.equal(reopenedCard.querySelector('.ces-eff-lv').textContent, '超高');

  // Live language switch zh-CN -> en updates card title, level, segment buttons, auto tooltip, and menu heading
  env.html.setAttribute('data-ag-cs-lang', 'en');
  obs2.rescan();
  assert.equal(reopenedCard.getAttribute('aria-label'), 'Reasoning effort');
  assert.equal(reopenedCard.querySelector('.ces-eff-lv').textContent, 'Extra high');
  assert.deepEqual(reopenedCard.querySelectorAll('.ces-seg-btn').map((b) => b.textContent), ['Low', 'Medium', 'High', 'Extra high']);
  assert.equal(reopenedCard.querySelector('[data-ces-part="card-auto"]').getAttribute('title'), 'Auto is not supported by this model');
  reopenedCard.querySelector('.ces-eff-model-link').click();
  obs2.rescan();
  assert.equal(panel.querySelector('.ces-menu-heading').textContent, 'Select model');
  obs2.stop();
});

test('unmount cleanup strips panel/row attrs when Fiber ctx becomes invalid while panel stays open', () => {
  const env = createMiniDom({ lang: 'zh-CN' });
  const OPT = {
    orch: { label: 'Orchestrator (Opus 5.5)', modelId: 'orch', value: 10 },
    neonMed: { label: 'Gemini 4 Neon (Medium)', modelId: 'neon-m', value: 20 },
    neonHigh: { label: 'Gemini 4 Neon (High)', modelId: 'neon-h', value: 21 },
  };
  const effIdx = new Map([
    ['Gemini 4 Neon', new Map([['medium', OPT.neonMed], ['high', OPT.neonHigh]])],
  ]);
  const selectorCtx = {
    effortIndex: effIdx,
    modelOptions: [OPT.orch, OPT.neonMed, OPT.neonHigh],
    selectedModel: OPT.neonHigh,
  };
  const panel = new env.MiniEl('div', { 'data-testid': 'model-selector-panel', role: 'menu' });
  const neonRow = new env.MiniEl('div', { role: 'menuitem' });
  neonRow.appendChild(new env.MiniEl('span', { 'data-testid': 'model-selector-effort-group', 'data-model-base': 'Gemini 4 Neon' }, 'Gemini 4 Neon'));
  neonRow.appendChild(new env.MiniEl('span', {}, 'High'));
  panel.appendChild(neonRow);
  panel.__reactFiber$test = { memoizedProps: { value: selectorCtx }, return: null };
  env.body.appendChild(panel);

  const obs = upstreamClient.installAntigravityObserver({
    document: env.doc,
    window: env.win,
    MutationObserver: env.win.MutationObserver,
  });
  assert.equal(env.html.getAttribute('data-ces-slider-ready'), '1');
  assert.equal(panel.classList.contains('ces-ag-panel-enhanced'), true);
  assert.equal(neonRow.getAttribute('data-ag-ui-effort-group-row'), '1');
  assert.equal(neonRow.getAttribute('data-ag-ui-model-row'), '1');
  assert.equal(neonRow.getAttribute('data-ces-model-selected'), 'true');

  // Panel remains open in DOM, but Fiber ctx becomes invalid (e.g. host re-render / schema shift)
  panel.__reactFiber$test = null;
  obs.rescan();

  assert.equal(env.html.hasAttribute('data-ces-slider-ready'), false, 'data-ces-slider-ready must clear when ctx invalid');
  assert.equal(panel.querySelector('.ces-ag-section'), null, '.ces-ag-section must unmount');
  assert.equal(panel.classList.contains('ces-ag-panel-enhanced'), false, 'ces-ag-panel-enhanced must clear');
  assert.equal(panel.hasAttribute('data-ces-orch-tunable'), false);
  assert.equal(neonRow.hasAttribute('data-ag-ui-effort-group-row'), false, 'data-ag-ui-effort-group-row must clear so host chevron returns');
  assert.equal(neonRow.hasAttribute('data-ag-ui-model-row'), false, 'data-ag-ui-model-row must clear');
  assert.equal(neonRow.hasAttribute('data-ces-model-selected'), false, 'data-ces-model-selected must clear so checkmark does not linger');
  obs.stop();
});

test('trigger presentation-layer effort label keeps host English text node intact across normal, Orchestrator, out-of-range, and language switch', () => {
  const env = createMiniDom({ lang: 'zh-CN' });
  const OPT = {
    orch: { label: 'Orchestrator (Opus 5.5)', modelId: 'orch', value: 10 },
    opusHigh: { label: 'Claude Opus 5.5 (High)', modelId: 'opus-h', value: 11 },
    opusMax: { label: 'Claude Opus 5.5 (Max)', modelId: 'opus-x', value: 12 },
    neonOff: { label: 'Gemini 4 Neon (Off)', modelId: 'neon-o', value: 20 },
    neonMin: { label: 'Gemini 4 Neon (Minimal)', modelId: 'neon-min', value: 19 },
    neonLow: { label: 'Gemini 4 Neon (Low)', modelId: 'neon-l', value: 21 },
    neonHigh: { label: 'Gemini 4 Neon (High)', modelId: 'neon-h', value: 22 },
    neonXHigh: { label: 'Gemini 4 Neon (XHigh)', modelId: 'neon-xh', value: 23 },
  };
  const effIdx = new Map([
    ['Claude Opus 5.5', new Map([['high', OPT.opusHigh], ['max', OPT.opusMax]])],
    ['Gemini 4 Neon', new Map([['off', OPT.neonOff], ['minimal', OPT.neonMin], ['low', OPT.neonLow], ['high', OPT.neonHigh], ['xhigh', OPT.neonXHigh]])],
  ]);
  let selectedModel = OPT.neonHigh;
  const orchPick = { model: OPT.opusHigh.value, select(v) { orchPick.model = v; } };
  const selectorCtx = {
    effortIndex: effIdx,
    modelOptions: Object.values(OPT),
    get selectedModel() { return selectedModel; },
    orchestratorPlanners: [OPT.opusHigh, OPT.opusMax, OPT.neonXHigh],
    orchestratorPlannerIndex: effIdx,
    orchestratorDefaultPlanner: OPT.opusHigh,
    orchestratorPick: orchPick,
  };
  const fiber = { memoizedProps: { value: selectorCtx }, return: null };

  const trig = new env.MiniEl('button', { 'data-testid': 'model-selector-trigger' });
  const outer = new env.MiniEl('span', { class: 'min-w-0' }, 'Gemini 4 Neon');
  const effSpan = new env.MiniEl('span', { class: 'opacity-70' }, ' High');
  outer.appendChild(effSpan);
  trig.appendChild(outer);
  trig.__reactFiber$test = fiber;
  env.body.appendChild(trig);

  const obs = upstreamClient.installAntigravityObserver({
    document: env.doc,
    window: env.win,
    MutationObserver: env.win.MutationObserver,
  });

  // 1) Normal model: English text node preserved, zh-CN localized attr stamped
  assert.equal(effSpan.textContent, ' High', 'Host text node must stay English (never overwritten with Chinese)');
  assert.equal(effSpan.getAttribute('data-ces-eff-label'), '高');
  assert.equal(effSpan.hasAttribute('data-ces-orch-eff-label'), false);

  // 2) Language switch zh-CN -> en -> ja updates presentation attr only
  env.html.setAttribute('data-ag-cs-lang', 'en');
  obs.rescan();
  assert.equal(effSpan.textContent, ' High');
  assert.equal(effSpan.getAttribute('data-ces-eff-label'), 'High');

  env.html.setAttribute('data-ag-cs-lang', 'ja');
  obs.rescan();
  assert.equal(effSpan.textContent, ' High');
  assert.equal(effSpan.getAttribute('data-ces-eff-label'), locales.getUiStrings('ja').effortHigh);

  // 3) Out-of-range ('off'), minimal, xhigh, and max on normal model use real card tier names (not merged 5-slot names)
  env.html.setAttribute('data-ag-cs-lang', 'zh-CN');
  selectedModel = OPT.neonOff;
  effSpan.textContent = ' Off';
  obs.rescan();
  assert.equal(effSpan.textContent, ' Off');
  assert.equal(effSpan.getAttribute('data-ces-eff-label'), '关闭');

  selectedModel = OPT.neonMin;
  effSpan.textContent = ' Minimal';
  obs.rescan();
  assert.equal(effSpan.getAttribute('data-ces-eff-label'), '最低');

  selectedModel = OPT.neonXHigh;
  effSpan.textContent = ' Extra';
  obs.rescan();
  assert.equal(effSpan.getAttribute('data-ces-eff-label'), '超高');
  env.html.setAttribute('data-ag-cs-lang', 'en');
  obs.rescan();
  assert.equal(effSpan.getAttribute('data-ces-eff-label'), 'Extra high');

  env.html.setAttribute('data-ag-cs-lang', 'zh-CN');
  selectedModel = OPT.opusMax;
  outer.firstChild.nodeValue = 'Claude Opus 5.5';
  effSpan.textContent = ' Max';
  obs.rescan();
  assert.equal(effSpan.getAttribute('data-ces-eff-label'), '极高');
  env.html.setAttribute('data-ag-cs-lang', 'en');
  obs.rescan();
  assert.equal(effSpan.getAttribute('data-ces-eff-label'), 'Max');

  // 4) Orchestrator with planner-name-only span (' Opus 5.5'): uses data-ces-orch-eff-label so planner name stays visible
  env.html.setAttribute('data-ag-cs-lang', 'zh-CN');
  selectedModel = OPT.orch;
  outer.firstChild.nodeValue = 'Orchestrator';
  effSpan.textContent = ' Opus 5.5';
  obs.rescan();
  assert.equal(effSpan.textContent, ' Opus 5.5');
  assert.equal(effSpan.hasAttribute('data-ces-eff-label'), false);
  assert.equal(effSpan.getAttribute('data-ces-orch-eff-label'), '高');

  // Orchestrator planner switches to XHigh -> 超高 / Extra high, then Max -> 极高 / Max
  orchPick.model = OPT.neonXHigh.value;
  effSpan.textContent = ' Neon';
  obs.rescan();
  assert.equal(effSpan.getAttribute('data-ces-orch-eff-label'), '超高');
  env.html.setAttribute('data-ag-cs-lang', 'en');
  obs.rescan();
  assert.equal(effSpan.getAttribute('data-ces-orch-eff-label'), 'Extra high');

  env.html.setAttribute('data-ag-cs-lang', 'zh-CN');
  effSpan.textContent = ' Opus 5.5';
  orchPick.model = OPT.opusMax.value;
  obs.rescan();
  assert.equal(effSpan.getAttribute('data-ces-orch-eff-label'), '极高');
  env.html.setAttribute('data-ag-cs-lang', 'en');
  obs.rescan();
  assert.equal(effSpan.getAttribute('data-ces-orch-eff-label'), 'Max');

  // 5) Orchestrator with pure-effort span (' Max'): uses data-ces-eff-label
  env.html.setAttribute('data-ag-cs-lang', 'zh-CN');
  effSpan.textContent = ' Max';
  obs.rescan();
  assert.equal(effSpan.getAttribute('data-ces-eff-label'), '极高');
  assert.equal(effSpan.hasAttribute('data-ces-orch-eff-label'), false);

  // 6) Orchestrator with unsplit planner+effort string (' Opus 5.5 Max'): leaves host text untouched (no duplicate suffix)
  effSpan.textContent = ' Opus 5.5 Max';
  obs.rescan();
  assert.equal(effSpan.hasAttribute('data-ces-eff-label'), false);
  assert.equal(effSpan.hasAttribute('data-ces-orch-eff-label'), false);

  // 7) Teardown clears presentation attributes cleanly
  effSpan.textContent = ' Opus 5.5';
  obs.rescan();
  assert.equal(effSpan.getAttribute('data-ces-orch-eff-label'), '极高');
  obs.stop();
  assert.equal(effSpan.hasAttribute('data-ces-eff-label'), false);
  assert.equal(effSpan.hasAttribute('data-ces-orch-eff-label'), false);
});

test('legacy effortMemory JSON (without auto) reads back and restores cleanly', () => {
  const legacyPayload = JSON.stringify({
    v: 1,
    models: { 'Gemini 4 Neon': 'high', 'Claude Opus 5.5': 'low' },
    orch: { 'Claude Opus 5.5': 'medium' },
  });
  const storage = new Map([['ag.prism.effortMemory.v1', legacyPayload]]);
  const env = createMiniDom({ lang: 'zh-CN', storage });
  const loaded = effortCore._loadEffMem(env.win);
  assert.equal(loaded.models.get('Gemini 4 Neon'), 'high');
  assert.equal(loaded.models.get('Claude Opus 5.5'), 'low');
  assert.equal(loaded.orch.get('Claude Opus 5.5'), 'medium');

  const OPT = {
    neonLow: { label: 'Gemini 4 Neon (Low)', modelId: 'neon-l', value: 1 },
    neonHigh: { label: 'Gemini 4 Neon (High)', modelId: 'neon-h', value: 2 },
    opusLow: { label: 'Claude Opus 5.5 (Low)', modelId: 'opus-l', value: 3 },
    opusHigh: { label: 'Claude Opus 5.5 (High)', modelId: 'opus-h', value: 4 },
  };
  const effIdx = new Map([
    ['Gemini 4 Neon', new Map([['low', OPT.neonLow], ['high', OPT.neonHigh]])],
    ['Claude Opus 5.5', new Map([['low', OPT.opusLow], ['high', OPT.opusHigh]])],
  ]);
  let selectedModel = OPT.opusHigh;
  const panel = new env.MiniEl('div', { 'data-testid': 'model-selector-panel', role: 'menu' });
  const neonRow = new env.MiniEl('div', { role: 'menuitem' });
  neonRow.appendChild(new env.MiniEl('span', { 'data-testid': 'model-selector-effort-group', 'data-model-base': 'Gemini 4 Neon' }, 'Gemini 4 Neon'));
  neonRow.appendChild(new env.MiniEl('span', {}, 'Low'));
  panel.appendChild(neonRow);
  panel.__reactFiber$test = {
    memoizedProps: {
      value: {
        effortIndex: effIdx,
        modelOptions: Object.values(OPT),
        get selectedModel() { return selectedModel; },
      },
    },
    return: {
      memoizedProps: {
        modelOptions: Object.values(OPT),
        get selectedModel() { return selectedModel; },
        open: true,
        setIsOpen() {},
        setSelectedModel(o) { selectedModel = o; },
      },
      return: null,
    },
  };
  env.body.appendChild(panel);

  const obs = upstreamClient.installAntigravityObserver({
    document: env.doc,
    window: env.win,
    MutationObserver: env.win.MutationObserver,
  });
  neonRow.click();
  assert.equal(selectedModel, OPT.neonHigh, 'Legacy effortMemory entry must restore Gemini 4 Neon -> High');
  obs.stop();
});

test('i18n covers all 8 languages + yue alias across i18n-locales.js, effort-core.js, and Ch1 CH1_RUNTIME_UI_KEYS', () => {
  const keys = ['effortTitle', 'effortAuto', 'effortLow', 'effortMedium', 'effortHigh', 'effortMax', 'effortFixed', 'effortUnsupported'];
  for (const k of keys) {
    assert.ok(Array.isArray(locales.UI_TABLE[k]), `UI_TABLE must define ${k}`);
    assert.equal(locales.UI_TABLE[k].length, 8, `UI_TABLE.${k} must cover all 8 languages`);
    assert.ok(locales.RUNTIME_UI_KEYS.includes(k), `RUNTIME_UI_KEYS must include ${k}`);
    assert.ok(cdp.buildInjectExpression({ ...cdp.DEFAULT_CONFIG, language: 'zh-CN' }, { bundleCachePath: '' }).includes(k), `Ch1 must ship ${k}`);
  }
  const zh = locales.getUiStrings('zh-CN');
  assert.deepEqual(
    [zh.effortTitle, zh.effortAuto, zh.effortLow, zh.effortMedium, zh.effortHigh, zh.effortMax, zh.effortFixed, zh.effortUnsupported],
    ['推理等级', '自动', '低', '中', '高', '极高', '固定', '该模型不支持']
  );
  const en = locales.getUiStrings('en');
  assert.deepEqual(
    [en.effortTitle, en.effortAuto, en.effortLow, en.effortMedium, en.effortHigh, en.effortMax, en.effortFixed, en.effortUnsupported],
    ['Reasoning effort', 'Auto', 'Low', 'Medium', 'High', 'Max', 'Fixed', 'Not supported by this model']
  );
  // All 8 locales + yue -> zh-CN return non-empty strings + Effort Card 10 new keys parity across i18n-locales.js & effort-core.js
  const cardKeys = [
    ['effortCardTitle', 'cardTitle'],
    ['effortSelectModel', 'selectModel'],
    ['effortAutoTooltip', 'autoTooltip'],
    ['effortAutoUnsupported', 'autoUnsupported'],
    ['effortResetDefault', 'resetDefault'],
    ['effortHintAuto', 'hintAuto'],
    ['effortHintFixed', 'hintFixed'],
    ['effortMinimal', 'minimal'],
    ['effortXHigh', 'xhigh'],
    ['effortOff', 'off'],
  ];
  for (const [k] of cardKeys) {
    assert.ok(Array.isArray(locales.UI_TABLE[k]), `UI_TABLE must define ${k}`);
    assert.equal(locales.UI_TABLE[k].length, 8, `UI_TABLE.${k} must cover all 8 languages`);
  }
  assert.deepEqual(
    [zh.effortCardTitle, zh.effortSelectModel, zh.effortMinimal, zh.effortXHigh, zh.effortOff, zh.effortResetDefault, zh.effortAutoUnsupported],
    ['推理强度', '选择模型', '最低', '超高', '关闭', '恢复默认', '该模型不支持自动']
  );
  assert.deepEqual(
    [en.effortCardTitle, en.effortSelectModel, en.effortMinimal, en.effortXHigh, en.effortOff, en.effortResetDefault, en.effortAutoUnsupported],
    ['Reasoning effort', 'Select model', 'Minimal', 'Extra high', 'Off', 'Reset to default', 'Auto is not supported by this model']
  );
  for (const lang of ['zh-CN', 'zh-TW', 'yue', 'en', 'ja', 'ko', 'es', 'fr', 'de']) {
    const res = effortCore.resolveEffortStrings(
      { documentElement: { getAttribute: () => lang } },
      { __agCsLocales: locales }
    );
    const fb = effortCore.resolveEffortStrings(
      { documentElement: { getAttribute: () => lang } },
      {}
    );
    const loc = locales.getUiStrings(lang === 'yue' ? 'zh-CN' : lang);
    for (const f of ['title', 'auto', 'low', 'medium', 'high', 'max', 'fixed', 'unsupported']) {
      assert.ok(typeof res[f] === 'string' && res[f].length > 0, `${lang}.${f} must be non-empty`);
    }
    for (const [uiKey, f] of cardKeys) {
      assert.ok(typeof res[f] === 'string' && res[f].length > 0, `${lang}.${f} must be non-empty`);
      assert.equal(res[f], loc[uiKey], `${lang}.${f} must match i18n-locales.js.${uiKey}`);
      assert.equal(fb[f], loc[uiKey], `${lang}.${f} fallback in effort-core.js must match i18n-locales.js.${uiKey}`);
    }
    if (lang === 'yue') {
      const yueLoc = locales.getUiStrings('yue');
      const zhLoc = locales.getUiStrings('zh-CN');
      for (const [uiKey, f] of cardKeys) {
        assert.equal(yueLoc[uiKey], zhLoc[uiKey], `yue i18n-locales.${uiKey} must alias zh-CN completely`);
        assert.equal(res[f], zhLoc[uiKey], `yue resolveEffortStrings.${f} must alias zh-CN completely`);
        assert.equal(fb[f], zhLoc[uiKey], `yue effort-core fallback.${f} must alias zh-CN completely`);
      }
      assert.equal(res.max, '极高');
      assert.equal(res.xhigh, '超高');
      assert.equal(res.cardTitle, '推理强度');
    }
  }
});

test('model-glyph-crystal renders a pure 6px dot (zero SVG, zero innerHTML, zero crystal bar) and preserves public API', () => {
  const src = fs.readFileSync(path.join(ROOT, 'model-glyph-crystal.js'), 'utf8');
  const env = createMiniDom({ lang: 'zh-CN' });
  const sb = {
    document: env.doc,
    window: env.win,
    globalThis: null,
    Map, Set, Array, Object, String, Boolean, RegExp,
  };
  sb.globalThis = sb;
  vm.runInNewContext(src, sb);

  const ctl = sb.__agPrismModelGlyphCrystal.createModelGlyphCrystalController({
    animatedIcons: null,
    isComposerRestyleEnabled: () => true,
    setAttrIfChanged: (el, k, v) => el.setAttribute(k, v),
  });

  const btn = new env.MiniEl('button', { 'data-testid': 'model-selector-trigger' }, 'Claude Opus 5.5 (High)');
  env.body.appendChild(btn);

  const info = ctl.syncModelGlyphOnButton(btn);
  assert.equal(info.brand, 'claude');
  assert.equal(info.camp, 'claude');
  assert.equal(info.mascotCamp, 'claude');
  assert.equal(info.tier, 'high');

  const dot = btn.querySelector('.ag-cs-model-glyph');
  assert.ok(dot, 'model-glyph-crystal keeps zero-child metadata node for ui-runtime contract');
  assert.equal(dot.childNodes.length, 0, 'Metadata glyph node must contain zero SVG or child nodes');
  const styleCss = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.ok(styleCss.includes('.ag-cs-model-glyph{display:none !important;}'), 'style.css must hide .ag-cs-model-glyph in trigger');
  assert.equal(dot.getAttribute('data-brand'), 'claude');
  assert.equal(dot.getAttribute('data-ag-i18n-skip'), '1');
  assert.equal(dot.classList.contains('notranslate'), true);
  assert.equal(ctl.readButtonLabelWithoutGlyph(btn), 'Claude Opus 5.5 (High)');
  assert.equal(ctl.normalizeModelEffortLabel('Gemini 4 Neon (极高)'), 'Gemini 4 Neon (xhigh)');

  // Panel sync sets overlay attrs without injecting panel-row-glyph or orchestrator-effort-bar
  const ov = new env.MiniEl('div', { class: 'agy-overlay' });
  const panel = new env.MiniEl('div', { 'data-testid': 'model-selector-panel' });
  const legacyBar = new env.MiniEl('div', { 'data-testid': 'orchestrator-effort-bar' });
  panel.appendChild(legacyBar);
  ov.appendChild(panel);
  env.body.appendChild(ov);

  ctl.syncModelSelectorPanel(info);
  assert.equal(env.html.getAttribute('data-ag-cs-model-menu'), '1');
  assert.equal(ov.getAttribute('data-ag-cs-model-overlay'), '1');
  assert.equal(panel.querySelector('[data-testid="orchestrator-effort-bar"]'), null, 'Must clean legacy orchestrator-effort-bar');
  assert.equal(panel.querySelector('.ag-cs-panel-row-glyph'), null, 'Must not inject panel-row-glyph');
  assert.equal(ctl.getActiveCrystalTrack(), null);

  // Retired ambientIntensity is silently ignored by reconcileConfigAliases
  const rec = cdp.reconcileConfigAliases({ palette: 'obsidian', ambientIntensity: '35' });
  assert.equal('ambientIntensity' in rec, false, 'reconcileConfigAliases must silently drop ambientIntensity');
  assert.equal('ambientIntensity' in cdp.DEFAULT_CONFIG, false);
  assert.equal('ambientIntensity' in cdp.VALIDATORS, false);
});

test('split-pane stale trigger labels and null ctx fall back to host text; teardown cleans data-ces-eff-src and data-ag-ui-model-list', () => {
  const env = createMiniDom({ lang: 'zh-CN' });
  const OPT = {
    orch: { label: 'Orchestrator (Opus 5.5)', modelId: 'orch', value: 10 },
    opusHigh: { label: 'Claude Opus 5.5 (High)', modelId: 'opus-h', value: 11 },
    opusMed: { label: 'Claude Opus 5.5 (Medium)', modelId: 'opus-m', value: 12 },
    neonLow: { label: 'Gemini 4 Neon (Low)', modelId: 'neon-l', value: 21 },
    neonHigh: { label: 'Gemini 4 Neon (High)', modelId: 'neon-h', value: 22 },
  };
  const effIdx = new Map([
    ['Claude Opus 5.5', new Map([['medium', OPT.opusMed], ['high', OPT.opusHigh]])],
    ['Gemini 4 Neon', new Map([['low', OPT.neonLow], ['high', OPT.neonHigh]])],
  ]);
  const makeCtx = (sel) => ({
    effortIndex: effIdx,
    modelOptions: Object.values(OPT),
    selectedModel: sel,
    orchestratorPlanners: [OPT.opusMed, OPT.opusHigh],
    orchestratorPlannerIndex: effIdx,
    orchestratorDefaultPlanner: OPT.opusHigh,
    orchestratorPick: { model: OPT.opusHigh.value, select() {} },
  });

  // Pane 1 (active trigger with aria-expanded="true")
  const trig1 = new env.MiniEl('button', { 'data-testid': 'model-selector-trigger', 'aria-expanded': 'true' });
  const outer1 = new env.MiniEl('span', { class: 'min-w-0' }, 'Gemini 4 Neon');
  const eff1 = new env.MiniEl('span', { class: 'opacity-70' }, ' High');
  outer1.appendChild(eff1);
  trig1.appendChild(outer1);
  trig1.__reactFiber$test = { memoizedProps: { value: makeCtx(OPT.neonHigh) }, return: null };

  // Pane 2 (inactive split pane with previously stamped normal effort label)
  const trig2 = new env.MiniEl('button', { 'data-testid': 'model-selector-trigger', 'aria-expanded': 'false' });
  const outer2 = new env.MiniEl('span', { class: 'min-w-0' }, 'Claude Opus 5.5');
  const eff2 = new env.MiniEl('span', {
    class: 'opacity-70',
    'data-ces-part': 'trigger-effort',
    'data-ces-eff-label': '中',
    'data-ces-eff-src': 'medium',
  }, ' Medium');
  outer2.appendChild(eff2);
  trig2.appendChild(outer2);

  // Pane 3 (inactive split pane with previously stamped Orchestrator effort label)
  const trig3 = new env.MiniEl('button', { 'data-testid': 'model-selector-trigger', 'aria-expanded': 'false' });
  const outer3 = new env.MiniEl('span', { class: 'min-w-0' }, 'Orchestrator');
  const eff3 = new env.MiniEl('span', {
    class: 'opacity-70',
    'data-ces-part': 'trigger-effort',
    'data-ces-orch-eff-label': '高',
    'data-ces-eff-src': 'opus 5.5',
  }, ' Opus 5.5');
  outer3.appendChild(eff3);
  trig3.appendChild(outer3);

  env.body.appendChild(trig1);
  env.body.appendChild(trig2);
  env.body.appendChild(trig3);

  const obs = upstreamClient.installAntigravityObserver({
    document: env.doc,
    window: env.win,
    MutationObserver: env.win.MutationObserver,
  });

  // Initial scan: active Pane 1 stamped with label + src; Pane 2 & 3 still match their src
  assert.equal(eff1.getAttribute('data-ces-eff-label'), '高');
  assert.equal(eff1.getAttribute('data-ces-eff-src'), 'high');
  assert.equal(eff2.getAttribute('data-ces-eff-label'), '中');
  assert.equal(eff3.getAttribute('data-ces-orch-eff-label'), '高');

  // Host mutates non-active Pane 2 & Pane 3 text while Pane 1 remains active
  eff2.textContent = ' Low';
  eff3.textContent = ' Neon';
  obs.rescan();

  assert.equal(eff2.hasAttribute('data-ces-eff-label'), false, 'Non-active pane stale data-ces-eff-label must be pruned when host text changes');
  assert.equal(eff2.hasAttribute('data-ces-eff-src'), false, 'Non-active pane data-ces-eff-src must be pruned');
  assert.equal(eff3.hasAttribute('data-ces-orch-eff-label'), false, 'Non-active Orchestrator pane stale data-ces-orch-eff-label must be pruned');
  assert.equal(eff3.hasAttribute('data-ces-eff-src'), false);
  // Active Pane 1 still valid
  assert.equal(eff1.getAttribute('data-ces-eff-label'), '高');
  assert.equal(eff1.getAttribute('data-ces-eff-src'), 'high');

  // When Fiber ctx becomes null, active trigger label must also be stripped immediately
  trig1.__reactFiber$test = null;
  obs.rescan();
  assert.equal(eff1.hasAttribute('data-ces-eff-label'), false, 'data-ces-eff-label must be cleared when ctx is null');
  assert.equal(eff1.hasAttribute('data-ces-eff-src'), false, 'data-ces-eff-src must be cleared when ctx is null');
  obs.stop();

  // Verify REMOVE_EXPRESSION and slider-coexist clean both new attributes and card attrs
  assert.ok(cdp.REMOVE_EXPRESSION.includes('data-ces-eff-src'), 'cdp REMOVE_EXPRESSION must clean data-ces-eff-src');
  assert.ok(cdp.REMOVE_EXPRESSION.includes('data-ag-ui-model-list'), 'cdp REMOVE_EXPRESSION must clean data-ag-ui-model-list');
  assert.ok(cdp.REMOVE_EXPRESSION.includes('data-ces-card-open'), 'cdp REMOVE_EXPRESSION must clean data-ces-card-open');
  assert.ok(cdp.REMOVE_EXPRESSION.includes('data-ag-ui-host-heading-hidden'), 'cdp REMOVE_EXPRESSION must clean data-ag-ui-host-heading-hidden');
  const coexistSrc = fs.readFileSync(path.join(ROOT, 'vendor/effort-slider/slider-coexist.js'), 'utf8');
  assert.ok(coexistSrc.includes('data-ces-eff-src'), 'slider-coexist clrTint must clean data-ces-eff-src');
  assert.ok(coexistSrc.includes('data-ag-ui-model-list'), 'slider-coexist clrTint must clean data-ag-ui-model-list');
  assert.ok(coexistSrc.includes('data-ces-card-open'), 'slider-coexist clrTint must clean data-ces-card-open');
  assert.ok(coexistSrc.includes('data-ag-ui-host-heading-hidden'), 'slider-coexist clrTint must clean data-ag-ui-host-heading-hidden');
});

test('panel list container marking distinguishes list-wrapper, extra footer wrapper, and flat rows directly under panel', () => {
  const OPT = {
    neonMed: { label: 'Gemini 4 Neon (Medium)', modelId: 'neon-m', value: 20 },
    neonHigh: { label: 'Gemini 4 Neon (High)', modelId: 'neon-h', value: 21 },
  };
  const makeFiber = () => ({
    memoizedProps: {
      value: {
        effortIndex: new Map([['Gemini 4 Neon', new Map([['medium', OPT.neonMed], ['high', OPT.neonHigh]])]]),
        modelOptions: [OPT.neonMed, OPT.neonHigh],
        selectedModel: OPT.neonHigh,
      },
    },
    return: null,
  });

  // Case 1 & 2: list container as firstElementChild + extra footer wrapper (e.g. quota bar)
  const env1 = createMiniDom({ lang: 'zh-CN' });
  const panel1 = new env1.MiniEl('div', { 'data-testid': 'model-selector-panel', role: 'menu' });
  const listWrap = new env1.MiniEl('div', { class: 'list-wrap' });
  const row1 = new env1.MiniEl('div', { role: 'menuitem' });
  row1.appendChild(new env1.MiniEl('span', { 'data-testid': 'model-selector-effort-group', 'data-model-base': 'Gemini 4 Neon' }, 'Gemini 4 Neon'));
  listWrap.appendChild(row1);
  const footerWrap = new env1.MiniEl('div', { class: 'quota-footer-wrap' }, 'Quota 42%');
  panel1.appendChild(listWrap);
  panel1.appendChild(footerWrap);
  panel1.__reactFiber$test = makeFiber();
  env1.body.appendChild(panel1);

  const obs1 = upstreamClient.installAntigravityObserver({
    document: env1.doc,
    window: env1.win,
    MutationObserver: env1.win.MutationObserver,
  });
  assert.equal(panel1.getAttribute('data-ag-ui-model-list'), 'host', 'Panel with list wrapper must be tagged data-ag-ui-model-list="host"');
  assert.equal(listWrap.getAttribute('data-ag-ui-model-list'), '1', 'Model list container must be tagged data-ag-ui-model-list="1"');
  assert.equal(footerWrap.hasAttribute('data-ag-ui-model-list'), false, 'Extra footer wrapper must NOT be tagged as model list');
  assert.equal(panel1.firstElementChild.classList.contains('ces-menu-heading'), true, 'Menu heading must sit at TOP of model menu');
  assert.equal(panel1.querySelector('.ces-ag-section'), null, 'Host model menu must not mount segmented effort section');
  assert.equal(panel1.firstElementChild.hasAttribute('data-ag-ui-model-list'), false, 'Menu heading must never be tagged as model list');

  // Unmount cleanup removes data-ag-ui-model-list from both panel and listWrap
  panel1.__reactFiber$test = null;
  obs1.rescan();
  assert.equal(panel1.hasAttribute('data-ag-ui-model-list'), false);
  assert.equal(listWrap.hasAttribute('data-ag-ui-model-list'), false);
  obs1.stop();

  // Case 3: Flat panel (rows mounted directly under panel, no list wrapper)
  const env2 = createMiniDom({ lang: 'zh-CN' });
  const panel2 = new env2.MiniEl('div', { 'data-testid': 'model-selector-panel', role: 'menu' });
  const flatRow = new env2.MiniEl('div', { role: 'menuitem' });
  flatRow.appendChild(new env2.MiniEl('span', { 'data-testid': 'model-selector-effort-group', 'data-model-base': 'Gemini 4 Neon' }, 'Gemini 4 Neon'));
  const flatFooter = new env2.MiniEl('div', { class: 'quota-footer-wrap' }, 'Quota 42%');
  panel2.appendChild(flatRow);
  panel2.appendChild(flatFooter);
  panel2.__reactFiber$test = makeFiber();
  env2.body.appendChild(panel2);

  const obs2 = upstreamClient.installAntigravityObserver({
    document: env2.doc,
    window: env2.win,
    MutationObserver: env2.win.MutationObserver,
  });
  assert.equal(panel2.hasAttribute('data-ag-ui-model-list'), false, 'Flat panel without list container must NOT set data-ag-ui-model-list');
  assert.equal(flatRow.hasAttribute('data-ag-ui-model-list'), false);
  assert.equal(flatFooter.hasAttribute('data-ag-ui-model-list'), false);
  obs2.stop();
});

test('JS row icon tagging marks real live-DOM trailing check/chevron spans robustly and cleans up on unmount', () => {
  const CHECK_D = 'M382-339.38L727.54-684.92q8.92-8.92 20.88-9.12t21.27,9.12T779-663.54t-9.31,21.38l-362.38,363Z';
  const CHEV_D = 'M517.85-480l-184-184L376-706.15L602.15-480L376-253.85L333.85-296l184-184Z';

  const env = createMiniDom({ lang: 'zh-CN' });
  const OPT = {
    orch: { label: 'Orchestrator (Opus 5.5)', modelId: 'orch', value: 10 },
    neonHigh: { label: 'Gemini 4 Neon (High)', modelId: 'neon-h', value: 21 },
    neonLow: { label: 'Gemini 4 Neon (Low)', modelId: 'neon-l', value: 20 },
    carbonHigh: { label: 'Gemini 4 Carbon (High)', modelId: 'carb-h', value: 31 },
    carbonMed: { label: 'Gemini 4 Carbon (Medium)', modelId: 'carb-m', value: 30 },
    opusHigh: { label: 'Claude Opus 5.5 (High)', modelId: 'opus-h', value: 41 },
    opusMed: { label: 'Claude Opus 5.5 (Medium)', modelId: 'opus-m', value: 40 },
  };
  const effIdx = new Map([
    ['Gemini 4 Neon', new Map([['low', OPT.neonLow], ['high', OPT.neonHigh]])],
    ['Gemini 4 Carbon', new Map([['medium', OPT.carbonMed], ['high', OPT.carbonHigh]])],
    ['Claude Opus 5.5', new Map([['medium', OPT.opusMed], ['high', OPT.opusHigh]])],
  ]);
  let selectedModel = OPT.neonHigh;
  const selectorCtx = {
    effortIndex: effIdx,
    modelOptions: Object.values(OPT),
    get selectedModel() { return selectedModel; },
    orchestratorPlanners: [OPT.opusMed, OPT.opusHigh],
    orchestratorPlannerIndex: effIdx,
    orchestratorDefaultPlanner: OPT.opusHigh,
    orchestratorPick: { model: OPT.opusHigh.value, select() {} },
  };

  const mkSvgSpan = (cls, pathD, { viewBox = '0 -960 960 960', svgClass = '', extraShapes = [] } = {}) => {
    const sp = new env.MiniEl('span', cls ? { class: cls } : {});
    const svgAttrs = { width: '14', height: '14', viewBox };
    if (svgClass) svgAttrs.class = svgClass;
    const svg = new env.MiniEl('svg', svgAttrs);
    if (pathD) svg.appendChild(new env.MiniEl('path', { d: pathD }));
    for (const sh of extraShapes) svg.appendChild(sh);
    sp.appendChild(svg);
    return sp;
  };
  const LOCK_MAT_D = 'M240-80q-33 0-56.5-23.5T160-160v-400q0-33 23.5-56.5T240-640h40v-80q0-83 58.5-141.5T480-920t141.5 58.5T680-720v80h40q33 0 56.5 23.5T800-560v400q0 33-23.5 56.5T720-80H240Zm240-200q33 0 56.5-23.5T560-360t-23.5-56.5T480-440t-56.5 23.5T400-360t23.5 56.5T480-280ZM360-640h240v-80q0-50-35-85t-85-35t-85 35t-35 85v80Z';
  const WARN_MAT_D = 'M40-120L480-880l440 760H40Zm440-120q17 0 28.5-11.5T520-280t-11.5-28.5T480-320t-28.5 11.5T440-280t11.5 28.5T480-240Zm-40-120h80v-200h-80v200Z';
  const EXT_MAT_D = 'M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h280v80H200v560h560v-280h80v280q0 33-23.5 56.5T760-120H200Zm188-212l-56-56 372-372H560v-80h280v280h-80v-144L388-332Z';

  const panel = new env.MiniEl('div', { 'data-testid': 'model-selector-panel', role: 'menu' });
  const listWrap = new env.MiniEl('div');

  // Row 0: Selected live effort-group row with real can-hover: spans + classless Material SVGs
  const neonRow = new env.MiniEl('div', { role: 'menuitem', 'aria-haspopup': 'menu', class: 'agy-overlay-item group' });
  const neonContent = new env.MiniEl('span', { class: 'flex items-center gap-1.5 min-w-0 flex-1 truncate' });
  neonContent.appendChild(new env.MiniEl('span', { 'data-testid': 'model-selector-effort-group', 'data-model-base': 'Gemini 4 Neon' }, 'Gemini 4 Neon'));
  neonContent.appendChild(new env.MiniEl('span', { class: 'shrink-0 opacity-70 text-sm' }, 'High'));
  const neonCheck = mkSvgSpan('ml-auto flex shrink-0 pl-1 can-hover:group-hover:hidden can-hover:group-data-[highlighted]:hidden can-hover:group-focus:hidden', CHECK_D);
  const neonChev = mkSvgSpan('flex shrink-0 pl-1 opacity-50 can-hover:hidden can-hover:group-hover:flex can-hover:group-data-[highlighted]:flex can-hover:group-focus:flex', CHEV_D);
  neonRow.appendChild(neonContent);
  neonRow.appendChild(neonCheck);
  neonRow.appendChild(neonChev);

  // Row 1: Unselected live effort-group row with 1 Material chevron span (alt single-subpath Material coord)
  const carbRow = new env.MiniEl('div', { role: 'menuitem', 'aria-haspopup': 'menu', class: 'agy-overlay-item group' });
  const carbContent = new env.MiniEl('span', { class: 'flex items-center gap-1.5' });
  carbContent.appendChild(new env.MiniEl('span', { 'data-testid': 'model-selector-effort-group', 'data-model-base': 'Gemini 4 Carbon' }, 'Gemini 4 Carbon'));
  carbContent.appendChild(new env.MiniEl('span', {}, 'High'));
  const carbChev = mkSvgSpan('', 'M525-480L340-665l42-42 226 227-226 227-42-42 185-185Z'); // Material single-subpath icon -> state inference tags chevron
  carbRow.appendChild(carbContent);
  carbRow.appendChild(carbChev);

  // Row 2: Selected Orchestrator row with 1 recognized check + 1 unrecognized span -> position assigns both
  const orchRow = new env.MiniEl('div', { role: 'menuitem', 'data-testid': 'model-selector-orchestrator', 'aria-haspopup': 'menu', class: 'agy-overlay-item group' });
  const orchContent = new env.MiniEl('span', { class: 'flex items-center gap-1.5' }, 'Orchestrator');
  const orchPosCheck = mkSvgSpan('', CHECK_D);
  const orchPosChev = mkSvgSpan('', 'M3 3 L4 4', { viewBox: '0 0 24 24' });
  orchRow.appendChild(orchContent);
  orchRow.appendChild(orchPosCheck);
  orchRow.appendChild(orchPosChev);

  // Row 3: Effort-group row with 2 unrecognized trailing spans (0 recognized) -> neither tagged (::after fallback)
  const opusRow = new env.MiniEl('div', { role: 'menuitem', 'aria-haspopup': 'menu', class: 'agy-overlay-item group' });
  const opusContent = new env.MiniEl('span', {});
  opusContent.appendChild(new env.MiniEl('span', { 'data-testid': 'model-selector-effort-group', 'data-model-base': 'Claude Opus 5.5' }, 'Claude Opus 5.5'));
  const opusUnkA = mkSvgSpan('', 'M1 1 L2 2', { viewBox: '0 0 24 24' });
  const opusUnkB = mkSvgSpan('', 'M7 7 L8 8', { viewBox: '0 0 24 24' });
  opusRow.appendChild(opusContent);
  opusRow.appendChild(opusUnkA);
  opusRow.appendChild(opusUnkB);

  // Row 4: Conflicting 2 trailing spans ([chevron, chevron]) -> neither tagged
  const conflictRow = new env.MiniEl('div', { role: 'menuitem', 'aria-haspopup': 'menu', class: 'agy-overlay-item group' });
  const conflictContent = new env.MiniEl('span', {});
  conflictContent.appendChild(new env.MiniEl('span', { 'data-testid': 'model-selector-effort-group', 'data-model-base': 'Gemini 4 Neon' }, 'Gemini 4 Neon'));
  const confA = mkSvgSpan('', CHEV_D);
  const confB = mkSvgSpan('', CHEV_D);
  conflictRow.appendChild(conflictContent);
  conflictRow.appendChild(confA);
  conflictRow.appendChild(confB);

  // Row 5: Unselected effort-group row with trailing lock / warning / external-link icons (must NEVER be hidden or dyed)
  const lockRow = new env.MiniEl('div', { role: 'menuitem', 'aria-haspopup': 'menu', class: 'agy-overlay-item group' });
  const lockContent = new env.MiniEl('span', {});
  lockContent.appendChild(new env.MiniEl('span', { 'data-testid': 'model-selector-effort-group', 'data-model-base': 'Gemini 4 Carbon' }, 'Gemini 4 Carbon'));
  const matLock = mkSvgSpan('flex shrink-0 pl-1 opacity-50', LOCK_MAT_D);
  lockRow.appendChild(lockContent);
  lockRow.appendChild(matLock);

  const warnRow = new env.MiniEl('div', { role: 'menuitem', 'aria-haspopup': 'menu', class: 'agy-overlay-item group' });
  const warnContent = new env.MiniEl('span', {});
  warnContent.appendChild(new env.MiniEl('span', { 'data-testid': 'model-selector-effort-group', 'data-model-base': 'Gemini 4 Carbon' }, 'Gemini 4 Carbon'));
  const lucideWarn = mkSvgSpan('flex shrink-0 pl-1', 'M12 9v4', {
    viewBox: '0 0 24 24',
    svgClass: 'lucide lucide-alert-triangle',
    extraShapes: [new env.MiniEl('path', { d: 'M12 17h.01' })],
  });
  warnRow.appendChild(warnContent);
  warnRow.appendChild(lucideWarn);

  const extLinkRow = new env.MiniEl('div', { role: 'menuitem', 'data-testid': 'model-selector-item', 'data-model-label': 'Gemini 4 Neon (High)', class: 'agy-overlay-item group' });
  const extContent = new env.MiniEl('span', {}, 'Gemini 4 Neon (High)');
  const matExt = mkSvgSpan('flex shrink-0 pl-1 opacity-50', EXT_MAT_D);
  extLinkRow.appendChild(extContent);
  extLinkRow.appendChild(matExt);

  const unknownSingleRow = new env.MiniEl('div', { role: 'menuitem', 'aria-haspopup': 'menu', class: 'agy-overlay-item group' });
  const unkContent = new env.MiniEl('span', {});
  unkContent.appendChild(new env.MiniEl('span', { 'data-testid': 'model-selector-effort-group', 'data-model-base': 'Gemini 4 Carbon' }, 'Gemini 4 Carbon'));
  const unkCustom = mkSvgSpan('', 'M0 0 L10 10', { viewBox: '0 0 24 24' }); // non-Material / non-Lucide single icon -> must NOT be tagged
  unknownSingleRow.appendChild(unkContent);
  unknownSingleRow.appendChild(unkCustom);

  // Compound lucide-check-* / lucide-circle-check* classes must classify as "other" (never misclassified as check)
  const lucideCompoundRow = new env.MiniEl('div', { role: 'menuitem', 'data-testid': 'model-selector-item', class: 'agy-overlay-item group' });
  lucideCompoundRow.appendChild(new env.MiniEl('span', {}, 'Gemini 4 Neon High'));
  const lucideCircleCheck = mkSvgSpan('flex shrink-0 pl-1', 'M22 11.08V12', { viewBox: '0 0 24 24', svgClass: 'lucide lucide-circle-check' });
  const lucideCheckCircle = mkSvgSpan('flex shrink-0 pl-1', 'M22 11.08V12', { viewBox: '0 0 24 24', svgClass: 'lucide lucide-check-circle' });
  const lucideCheckCheck = mkSvgSpan('flex shrink-0 pl-1', 'M18 6 7 17', { viewBox: '0 0 24 24', svgClass: 'lucide lucide-check-check' });
  const lucideCircleCheckBig = mkSvgSpan('flex shrink-0 pl-1', 'M21.8 10A10', { viewBox: '0 0 24 24', svgClass: 'lucide lucide-circle-check-big' });
  lucideCompoundRow.appendChild(lucideCircleCheck);
  lucideCompoundRow.appendChild(lucideCheckCircle);
  lucideCompoundRow.appendChild(lucideCheckCheck);
  lucideCompoundRow.appendChild(lucideCircleCheckBig);

  // L2 submenu with a direct <svg> chevron child (not wrapped in <span>)
  const l2Menu = new env.MiniEl('div', { role: 'menu' });
  const l2DirectSvgRow = new env.MiniEl('div', { role: 'menuitem', 'aria-haspopup': 'menu', 'data-model-base': 'Claude Opus 5.5' });
  l2DirectSvgRow.appendChild(new env.MiniEl('span', {}, 'Claude Opus 5.5'));
  const l2DirectChevSvg = new env.MiniEl('svg', { width: '14', height: '14', viewBox: '0 -960 960 960' });
  l2DirectChevSvg.appendChild(new env.MiniEl('path', { d: CHEV_D }));
  l2DirectSvgRow.appendChild(l2DirectChevSvg);
  l2Menu.appendChild(l2DirectSvgRow);

  listWrap.appendChild(neonRow);
  listWrap.appendChild(carbRow);
  listWrap.appendChild(orchRow);
  listWrap.appendChild(opusRow);
  listWrap.appendChild(conflictRow);
  listWrap.appendChild(lockRow);
  listWrap.appendChild(warnRow);
  listWrap.appendChild(extLinkRow);
  listWrap.appendChild(unknownSingleRow);
  listWrap.appendChild(lucideCompoundRow);
  panel.appendChild(listWrap);
  panel.__reactFiber$test = { memoizedProps: { value: selectorCtx }, return: null };
  env.body.appendChild(panel);
  env.body.appendChild(l2Menu);

  const obs = upstreamClient.installAntigravityObserver({
    document: env.doc,
    window: env.win,
    MutationObserver: env.win.MutationObserver,
  });

  // 1) Selected live effort-group row
  assert.equal(neonRow.getAttribute('data-ag-ui-row-check'), 'host');
  assert.equal(neonCheck.getAttribute('data-ag-ui-row-check'), '1');
  assert.equal(neonChev.getAttribute('data-ag-ui-row-chevron'), '1');

  // 2) Unselected effort-group row with 1 Material single-subpath icon -> state inference tags chevron
  assert.equal(carbRow.hasAttribute('data-ag-ui-row-check'), false);
  assert.equal(carbChev.getAttribute('data-ag-ui-row-chevron'), '1');

  // 3) Unselected effort-group row with 1 non-Material/non-Lucide icon -> NOT tagged
  assert.equal(unkCustom.hasAttribute('data-ag-ui-row-chevron'), false);
  assert.equal(unkCustom.hasAttribute('data-ag-ui-row-check'), false);

  // 4) Lock, warning, and external-link icons -> NEVER hidden or dyed accent
  assert.equal(matLock.hasAttribute('data-ag-ui-row-chevron'), false, 'Material lock must NOT be hidden as chevron');
  assert.equal(matLock.hasAttribute('data-ag-ui-row-check'), false, 'Material lock must NOT be dyed as check');
  assert.equal(lucideWarn.hasAttribute('data-ag-ui-row-chevron'), false, 'Lucide warning must NOT be hidden as chevron');
  assert.equal(lucideWarn.hasAttribute('data-ag-ui-row-check'), false, 'Lucide warning must NOT be dyed as check');
  assert.equal(matExt.hasAttribute('data-ag-ui-row-check'), false, 'Material external-link on selected single row must NOT be dyed as check');
  assert.equal(matExt.hasAttribute('data-ag-ui-row-chevron'), false, 'Material external-link must NOT be hidden as chevron');
  assert.equal(extLinkRow.hasAttribute('data-ag-ui-row-check'), false, 'Selected row with only external-link must fall back to ::after check');
  for (const [name, el] of [
    ['lucide-circle-check', lucideCircleCheck],
    ['lucide-check-circle', lucideCheckCircle],
    ['lucide-check-check', lucideCheckCheck],
    ['lucide-circle-check-big', lucideCircleCheckBig],
  ]) {
    assert.equal(el.hasAttribute('data-ag-ui-row-check'), false, `${name} must NOT be misclassified as row check`);
    assert.equal(el.hasAttribute('data-ag-ui-row-chevron'), false, `${name} must NOT be misclassified as row chevron`);
  }

  // 5) Orchestrator with 1 recognized check + 1 unrecognized span -> position assigns both when selected
  selectedModel = OPT.orch;
  obs.rescan();
  assert.equal(orchRow.getAttribute('data-ag-ui-row-check'), 'host');
  assert.equal(orchPosCheck.getAttribute('data-ag-ui-row-check'), '1');
  assert.equal(orchPosChev.getAttribute('data-ag-ui-row-chevron'), '1');

  // 6) L2 planner row whose chevron is a direct <svg> child -> tagged as data-ag-ui-row-chevron="1"
  assert.equal(l2DirectSvgRow.getAttribute('data-ces-orch-row'), '1');
  assert.equal(l2DirectChevSvg.getAttribute('data-ag-ui-row-chevron'), '1', 'L2 direct <svg> chevron child must be tagged');

  // 7) 2 unrecognized trailing spans (0 recognized) & conflicting spans -> neither tagged (::after fallback)
  selectedModel = OPT.opusHigh;
  obs.rescan();
  assert.equal(opusRow.hasAttribute('data-ag-ui-row-check'), false, '0-recognized 2-span row must leave ::after fallback active');
  assert.equal(opusUnkA.hasAttribute('data-ag-ui-row-check'), false);
  assert.equal(opusUnkB.hasAttribute('data-ag-ui-row-chevron'), false);
  assert.equal(conflictRow.hasAttribute('data-ag-ui-row-check'), false, 'Conflicting [chevron, chevron] must NOT be tagged');
  assert.equal(confA.hasAttribute('data-ag-ui-row-check'), false);
  assert.equal(confA.hasAttribute('data-ag-ui-row-chevron'), false);
  assert.equal(confB.hasAttribute('data-ag-ui-row-chevron'), false);

  // 8) Optimistic click on a host-check panel keeps data-ag-ui-row-check="host" before React commits (avoids 10px->34px padding jump)
  selectedModel = OPT.neonHigh;
  selectorCtx.setModelConfigByLabelForConversation = () => {}; // simulate async React commit (selectedModel hasn't updated yet)
  selectorCtx.setIsOpen = () => {}; // close callback required for B1 normal-row interception gate
  obs.rescan();
  assert.equal(neonRow.getAttribute('data-ag-ui-row-check'), 'host');
  carbContent.children[0].dispatchEvent({ type: 'click' });
  assert.equal(carbRow.getAttribute('data-ces-model-selected'), 'true');
  assert.equal(carbRow.getAttribute('data-ag-ui-row-check'), 'host', 'Optimistic selection on host-check panel must retain host check state to avoid 10px->34px padding jump');
  // Once React commits without rendering a host check span, rescan drops optimistic override and enables ::after fallback
  selectedModel = OPT.carbonHigh;
  obs.rescan();
  assert.equal(carbRow.hasAttribute('data-ag-ui-row-check'), false);

  // 9) Unmount (invalid ctx while panel stays open) clears all row check/chevron tags including L2 direct <svg>
  panel.__reactFiber$test = null;
  obs.rescan();
  assert.equal(neonRow.hasAttribute('data-ag-ui-row-check'), false);
  assert.equal(neonCheck.hasAttribute('data-ag-ui-row-check'), false);
  assert.equal(neonChev.hasAttribute('data-ag-ui-row-chevron'), false);
  assert.equal(carbChev.hasAttribute('data-ag-ui-row-chevron'), false);
  assert.equal(orchRow.hasAttribute('data-ag-ui-row-check'), false);
  assert.equal(orchPosCheck.hasAttribute('data-ag-ui-row-check'), false);
  assert.equal(orchPosChev.hasAttribute('data-ag-ui-row-chevron'), false);
  assert.equal(l2DirectChevSvg.hasAttribute('data-ag-ui-row-chevron'), false);
  obs.stop();

  // Cleanup registries in cdp.js & slider-coexist.js cover both new attrs
  assert.ok(cdp.REMOVE_EXPRESSION.includes('data-ag-ui-row-check'));
  assert.ok(cdp.REMOVE_EXPRESSION.includes('data-ag-ui-row-chevron'));
  const coexistSrc = fs.readFileSync(path.join(ROOT, 'vendor/effort-slider/slider-coexist.js'), 'utf8');
  assert.ok(coexistSrc.includes('data-ag-ui-row-check'));
  assert.ok(coexistSrc.includes('data-ag-ui-row-chevron'));
});

test('Chromium computed styles verify Direction A model menu, 5-level segmented control, 30px compact rows (0 gap) + 12px checkmark, and 28px button (dot hidden) in dark & light themes', async (t) => {
  const chromeBin = findChromiumBinary();
  if (!chromeBin) {
    const reason = 'No Chromium/Chrome/Edge binary found';
    if (shouldRequireBrowser()) assert.fail(`${reason}; refusing to skip under CI/PRISM_REQUIRE_BROWSER=1`);
    t.skip(reason);
    return;
  }

  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.equal(/\.mock-/.test(css), false, 'Production style.css must not contain any .mock-* class selectors');
  assert.equal(css.includes('.group-hover\\:hidden'), false, 'Production style.css must remove dead .group-hover\\:hidden rule');
  assert.equal(css.includes('lucide-check'), false, 'Production style.css must remove dead lucide-check rule');
  assert.equal(css.includes('lucide-chevron-right'), false, 'Production style.css must remove dead lucide-chevron-right rule');
  assert.equal(css.includes('svg[class*="chevron"]'), false, 'Production style.css must remove dead svg[class*="chevron"] rule');
  const hostCanHoverCss = [
    '.flex{display:flex;}',
    '.ml-auto{margin-left:auto;}',
    '.shrink-0{flex-shrink:0;}',
    '.pl-1{padding-left:4px;}',
    '.opacity-50{opacity:0.5;}',
    '.host-col-gap{display:flex;flex-direction:column;gap:4px;}',
    '.host-row-margin{margin-top:4px;margin-bottom:4px;}',
    '.host-group-heading{padding:8px 10px;margin:4px 0;}',
    '.can-hover\\:hidden{display:none;}',
    '.group:hover .can-hover\\:group-hover\\:hidden,.group[data-highlighted] .can-hover\\:group-data-\\[highlighted\\]\\:hidden,.group:focus .can-hover\\:group-focus\\:hidden{display:none;}',
    '.group:hover .can-hover\\:group-hover\\:flex,.group[data-highlighted] .can-hover\\:group-data-\\[highlighted\\]\\:flex,.group:focus .can-hover\\:group-focus\\:flex{display:flex;}',
  ].join('\n');
  const evalScript = `(() => {
    ${buildDisableTransitionsHelper('disableTransitions')}
    const hostStyle = document.createElement('style');
    hostStyle.textContent = ${JSON.stringify(hostCanHoverCss)};
    document.head.appendChild(hostStyle);
    const style = document.createElement('style');
    style.textContent = ${JSON.stringify(css)};
    document.head.appendChild(style);
    disableTransitions(document);

    const html = document.documentElement;
    html.setAttribute('data-ag-cs-style', '1');
    html.setAttribute('data-ag-cs-palette', 'obsidian');
    html.setAttribute('data-ag-cs-composer', 'on');
    html.setAttribute('data-ag-cs-model-menu', '1');
    html.setAttribute('data-ces-slider-ready', '1');

    const footer = document.createElement('div');
    footer.className = 'agy-composer-footer';
    const trig = document.createElement('button');
    trig.id = 'trig-normal';
    trig.setAttribute('data-testid', 'model-selector-trigger');
    const dot = document.createElement('span');
    dot.className = 'ag-cs-model-glyph';
    const outerSpan = document.createElement('span');
    outerSpan.className = 'min-w-0';
    outerSpan.appendChild(document.createTextNode('Claude Opus 5.5'));
    const subSpan = document.createElement('span');
    subSpan.className = 'opacity-70';
    subSpan.setAttribute('data-ces-part', 'trigger-effort');
    subSpan.setAttribute('data-ces-eff-label', '高');
    subSpan.textContent = ' High';
    outerSpan.appendChild(subSpan);
    trig.append(dot, outerSpan);

    const orchTrig = document.createElement('button');
    orchTrig.id = 'trig-orch';
    orchTrig.setAttribute('data-testid', 'model-selector-trigger');
    const orchOuter = document.createElement('span');
    orchOuter.className = 'min-w-0';
    orchOuter.appendChild(document.createTextNode('Orchestrator'));
    const orchSub = document.createElement('span');
    orchSub.className = 'opacity-70';
    orchSub.setAttribute('data-ces-part', 'trigger-effort');
    orchSub.setAttribute('data-ces-orch-eff-label', '高');
    orchSub.textContent = ' Opus 5.5';
    orchOuter.appendChild(orchSub);
    orchTrig.appendChild(orchOuter);

    footer.append(trig, orchTrig);
    document.body.appendChild(footer);

    const ov = document.createElement('div');
    ov.className = 'agy-overlay';
    ov.setAttribute('data-ag-cs-model-overlay', '1');
    const panel = document.createElement('div');
    panel.className = 'ces-ag-panel-enhanced host-col-gap';
    panel.setAttribute('role', 'menu');
    panel.setAttribute('data-testid', 'model-selector-panel');
    panel.setAttribute('data-ag-ui-model-list', 'host');
    panel.style.width = '316px';

    const sec = document.createElement('div');
    sec.className = 'ces-ag-section';
    const effRow = document.createElement('div');
    effRow.className = 'ces-ag-effort-row';
    const head = document.createElement('div');
    head.className = 'ces-ag-effort-head';
    const title = document.createElement('span');
    title.className = 'ces-ag-effort-title';
    title.textContent = '推理等级';
    const val = document.createElement('span');
    val.className = 'ces-ag-effort-value';
    val.textContent = '高';
    head.append(title, val);
    const group = document.createElement('div');
    group.className = 'ces-seg-group';
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('data-ces-active-slot', 'high');
    const thumb = document.createElement('span');
    thumb.className = 'ces-seg-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    group.appendChild(thumb);
    const labels = ['自动', '低', '中', '高', '极高'];
    const segBtns = labels.map((lb, idx) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ces-seg-btn';
      b.setAttribute('role', 'radio');
      b.textContent = lb;
      if (idx === 0) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); b.classList.add('is-disabled'); }
      if (idx === 3) { b.setAttribute('data-active', 'true'); b.setAttribute('aria-checked', 'true'); b.classList.add('is-active'); }
      else { b.setAttribute('aria-checked', 'false'); }
      group.appendChild(b);
      return b;
    });
    effRow.append(head, group);
    const sep = document.createElement('div');
    sep.setAttribute('role', 'separator');
    sec.append(effRow, sep);
    panel.appendChild(sec);

    const NS = 'http://www.w3.org/2000/svg';
    const mkSvgSpan = (cls, pathD) => {
      const sp = document.createElement('span');
      sp.className = cls;
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('width', '14');
      svg.setAttribute('height', '14');
      svg.setAttribute('viewBox', '0 -960 960 960');
      svg.setAttribute('fill', 'currentColor');
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', pathD);
      svg.appendChild(p);
      sp.appendChild(svg);
      return sp;
    };
    const CHECK_PATH = 'M382-339.38L727.54-684.92q8.92-8.92 20.88-9.12t21.27,9.12T779-663.54t-9.31,21.38l-362.38,363Z';
    const CHEV_PATH = 'M517.85-480l-184-184L376-706.15L602.15-480L376-253.85L333.85-296l184-184Z';

    const listWrap = document.createElement('div');
    listWrap.className = 'host-col-gap';
    listWrap.setAttribute('data-ag-ui-model-list', '1');
    const modelHeading = document.createElement('div');
    modelHeading.className = 'host-group-heading';
    modelHeading.textContent = 'Model';

    // 1) Selected live effort-group row (real can-hover: spans + classless Material SVGs)
    const rowSel = document.createElement('div');
    rowSel.setAttribute('role', 'menuitem');
    rowSel.setAttribute('aria-haspopup', 'menu');
    rowSel.className = 'agy-overlay-item group host-row-margin';
    rowSel.setAttribute('data-ag-ui-model-row', '1');
    rowSel.setAttribute('data-ag-ui-effort-group-row', '1');
    rowSel.setAttribute('data-ces-model-selected', 'true');
    rowSel.setAttribute('data-ag-ui-row-check', 'host');
    rowSel.style.display = 'flex';
    rowSel.style.alignItems = 'center';
    const rowMain = document.createElement('span');
    rowMain.style.flex = '1 1 0%';
    const rowTitle = document.createElement('span');
    rowTitle.setAttribute('data-testid', 'model-selector-effort-group');
    rowTitle.textContent = 'Claude Opus 5.5';
    const rowEff = document.createElement('span');
    rowEff.textContent = 'High';
    rowMain.append(rowTitle, rowEff);
    const selCheckSpan = mkSvgSpan('ml-auto flex shrink-0 pl-1 can-hover:group-hover:hidden can-hover:group-data-[highlighted]:hidden can-hover:group-focus:hidden', CHECK_PATH);
    selCheckSpan.setAttribute('data-ag-ui-row-check', '1');
    const selChevSpan = mkSvgSpan('flex shrink-0 pl-1 opacity-50 can-hover:hidden can-hover:group-hover:flex can-hover:group-data-[highlighted]:flex can-hover:group-focus:flex', CHEV_PATH);
    selChevSpan.setAttribute('data-ag-ui-row-chevron', '1');
    rowSel.append(rowMain, selCheckSpan, selChevSpan);

    // 2) Selected live Orchestrator row (exact live DOM: >span>span.shrink-0:first-child + model-selector-orchestrator-model + check + chevron)
    const orchRowSel = document.createElement('div');
    orchRowSel.setAttribute('role', 'menuitem');
    orchRowSel.setAttribute('aria-haspopup', 'menu');
    orchRowSel.className = 'agy-overlay-item group';
    orchRowSel.setAttribute('data-testid', 'model-selector-orchestrator');
    orchRowSel.setAttribute('data-ag-ui-model-row', '1');
    orchRowSel.setAttribute('data-ces-model-selected', 'true');
    orchRowSel.setAttribute('data-ag-ui-row-check', 'host');
    orchRowSel.style.display = 'flex';
    orchRowSel.style.alignItems = 'center';
    const orchWrap = document.createElement('span');
    orchWrap.className = 'flex items-center gap-1.5 min-w-0 flex-1 truncate';
    orchWrap.style.flex = '1 1 0%';
    const orchName = document.createElement('span');
    orchName.className = 'shrink-0 text-sm text-left';
    orchName.textContent = 'Orchestrator';
    const orchSubModel = document.createElement('span');
    orchSubModel.setAttribute('data-testid', 'model-selector-orchestrator-model');
    orchSubModel.className = 'min-w-0 truncate opacity-70 text-sm';
    orchSubModel.textContent = 'Gemini 4 Neon High';
    orchWrap.append(orchName, orchSubModel);
    const orchCheckSpan = mkSvgSpan('ml-auto flex shrink-0 pl-1 can-hover:group-hover:hidden can-hover:group-data-[highlighted]:hidden can-hover:group-focus:hidden', CHECK_PATH);
    orchCheckSpan.setAttribute('data-ag-ui-row-check', '1');
    const orchChevSpan = mkSvgSpan('flex shrink-0 pl-1 opacity-50 can-hover:hidden can-hover:group-hover:flex can-hover:group-data-[highlighted]:flex can-hover:group-focus:flex', CHEV_PATH);
    orchChevSpan.setAttribute('data-ag-ui-row-chevron', '1');
    orchRowSel.append(orchWrap, orchCheckSpan, orchChevSpan);

    // 2b) Selected single-model row (model-selector-item, NO effort-group-row) with host can-hover check span
    const singleSel = document.createElement('div');
    singleSel.setAttribute('role', 'menuitem');
    singleSel.setAttribute('data-testid', 'model-selector-item');
    singleSel.className = 'agy-overlay-item group';
    singleSel.setAttribute('data-ag-ui-model-row', '1');
    singleSel.setAttribute('data-ces-model-selected', 'true');
    singleSel.setAttribute('data-ag-ui-row-check', 'host');
    singleSel.style.display = 'flex';
    singleSel.style.alignItems = 'center';
    const singleName = document.createElement('span');
    singleName.style.flex = '1 1 0%';
    singleName.textContent = 'GPT-OSS 120B (Medium)';
    const singleCheckSpan = mkSvgSpan('ml-auto flex shrink-0 pl-1 can-hover:group-hover:hidden can-hover:group-data-[highlighted]:hidden can-hover:group-focus:hidden', CHECK_PATH);
    singleCheckSpan.setAttribute('data-ag-ui-row-check', '1');
    singleSel.append(singleName, singleCheckSpan);

    // 3) Unselected live effort-group row (chevron must be hidden)
    const rowIdle = document.createElement('div');
    rowIdle.setAttribute('role', 'menuitem');
    rowIdle.setAttribute('aria-haspopup', 'menu');
    rowIdle.className = 'agy-overlay-item group';
    rowIdle.setAttribute('data-ag-ui-model-row', '1');
    rowIdle.setAttribute('data-ag-ui-effort-group-row', '1');
    rowIdle.setAttribute('data-ces-model-selected', 'false');
    rowIdle.style.display = 'flex';
    rowIdle.style.alignItems = 'center';
    const idleName = document.createElement('span');
    idleName.style.flex = '1 1 0%';
    idleName.textContent = 'Gemini 4 Neon';
    const idleChevSpan = mkSvgSpan('flex shrink-0 pl-1 opacity-50', CHEV_PATH);
    idleChevSpan.setAttribute('data-ag-ui-row-chevron', '1');
    rowIdle.append(idleName, idleChevSpan);

    // 4) Fallback selected row WITHOUT host check span (must render ::after 14px accent checkmark)
    const rowFallback = document.createElement('div');
    rowFallback.setAttribute('role', 'menuitem');
    rowFallback.className = 'agy-overlay-item';
    rowFallback.setAttribute('data-ag-ui-model-row', '1');
    rowFallback.setAttribute('data-ces-model-selected', 'true');
    rowFallback.textContent = 'Legacy Single Model';

    listWrap.append(modelHeading, orchRowSel, rowSel, singleSel, rowIdle, rowFallback);
    panel.appendChild(listWrap);

    const footerSep = document.createElement('div');
    footerSep.setAttribute('role', 'separator');
    const usageRow = document.createElement('div');
    usageRow.className = 'agy-overlay-item host-row-margin';
    usageRow.setAttribute('role', 'menuitem');
    usageRow.textContent = 'View Usage';
    const footerWrap = document.createElement('div');
    footerWrap.className = 'quota-footer-wrap';
    footerWrap.textContent = 'Quota 42%';
    panel.append(footerSep, usageRow, footerWrap);

    ov.appendChild(panel);
    document.body.appendChild(ov);

    // Flat enhanced panel without a model-list wrapper (also verifies Base UI role="group" + role="presentation" heading)
    const flatPanel = document.createElement('div');
    flatPanel.className = 'ces-ag-panel-enhanced';
    flatPanel.setAttribute('role', 'menu');
    flatPanel.setAttribute('data-testid', 'model-selector-panel');
    flatPanel.style.width = '316px';
    const flatGroup = document.createElement('div');
    flatGroup.setAttribute('role', 'group');
    flatGroup.className = 'host-col-gap';
    const flatHeading = document.createElement('div');
    flatHeading.setAttribute('role', 'presentation');
    flatHeading.className = 'host-group-heading';
    flatHeading.textContent = 'Model';
    const flatRow = document.createElement('div');
    flatRow.setAttribute('role', 'menuitem');
    flatRow.setAttribute('data-ag-ui-model-row', '1');
    flatRow.className = 'host-row-margin';
    flatRow.textContent = 'Direct Row';
    const flatRow2 = document.createElement('div');
    flatRow2.setAttribute('role', 'menuitem');
    flatRow2.setAttribute('data-ag-ui-model-row', '1');
    flatRow2.className = 'host-row-margin';
    flatRow2.textContent = 'Direct Row 2';
    flatGroup.append(flatHeading, flatRow, flatRow2);
    flatPanel.appendChild(flatGroup);
    document.body.appendChild(flatPanel);

    // L2 planner row chevron check (both wrapped <span> and direct <svg> child)
    const l2Row = document.createElement('div');
    l2Row.setAttribute('data-ces-orch-row', '1');
    const l2Chev = mkSvgSpan('flex shrink-0 pl-1 opacity-50', CHEV_PATH);
    l2Chev.setAttribute('data-ag-ui-row-chevron', '1');
    l2Row.appendChild(l2Chev);
    document.body.appendChild(l2Row);

    const l2DirectRow = document.createElement('div');
    l2DirectRow.setAttribute('data-ces-orch-row', '1');
    const l2DirectLabel = document.createElement('span');
    l2DirectLabel.textContent = 'Gemini 4 Neon';
    const l2DirectSvg = document.createElementNS(NS, 'svg');
    l2DirectSvg.setAttribute('width', '14');
    l2DirectSvg.setAttribute('height', '14');
    l2DirectSvg.setAttribute('viewBox', '0 -960 960 960');
    l2DirectSvg.setAttribute('data-ag-ui-row-chevron', '1');
    const l2DirectPath = document.createElementNS(NS, 'path');
    l2DirectPath.setAttribute('d', CHEV_PATH);
    l2DirectSvg.appendChild(l2DirectPath);
    l2DirectRow.append(l2DirectLabel, l2DirectSvg);
    document.body.appendChild(l2DirectRow);

    // Per-pane camp accent probe (camp colors remain active for menus/popovers while trigger dot stays hidden)
    const pane = document.createElement('div');
    pane.setAttribute('data-ag-ui-camp', 'openai');
    const paneDot = document.createElement('span');
    paneDot.style.color = 'var(--ag-ui-accent)';
    pane.appendChild(paneDot);
    const campProbe = document.createElement('span');
    campProbe.style.color = 'var(--ag-ui-accent)';
    document.body.append(pane, campProbe);

    const snap = () => {
      const pCs = getComputedStyle(panel);
      const secCs = getComputedStyle(sec);
      const lwCs = getComputedStyle(listWrap);
      const fwCs = getComputedStyle(footerWrap);
      const fpCs = getComputedStyle(flatPanel);
      const ovCs = getComputedStyle(ov);
      const gCs = getComputedStyle(group);
      const thCs = getComputedStyle(thumb);
      const bAct = getComputedStyle(segBtns[3]);
      const bInact = getComputedStyle(segBtns[2]);
      const bDis = getComputedStyle(segBtns[0]);
      const rSel = getComputedStyle(rowSel);
      const rSelBefore = getComputedStyle(rowSel, '::before');
      const rSelAfter = getComputedStyle(rowSel, '::after');
      const rFbAfter = getComputedStyle(rowFallback, '::after');
      const tCs = getComputedStyle(trig);
      const subCs = getComputedStyle(subSpan);
      const subAfterCs = getComputedStyle(subSpan, '::after');
      const orchSubCs = getComputedStyle(orchSub);
      const orchSubAfterCs = getComputedStyle(orchSub, '::after');
      const dCs = getComputedStyle(dot);
      const dRect = dot.getBoundingClientRect();
      const pdCs = getComputedStyle(paneDot);
      const sepCs = getComputedStyle(sep);
      const footerSepCs = getComputedStyle(footerSep);
      const headingCs = getComputedStyle(modelHeading);
      const flatGroupCs = getComputedStyle(flatGroup);
      const flatHeadingCs = getComputedStyle(flatHeading);
      const usageCs = getComputedStyle(usageRow);
      const orchRowRect = orchRowSel.getBoundingClientRect();
      const rowSelRect = rowSel.getBoundingClientRect();
      const singleSelRect = singleSel.getBoundingClientRect();
      const flatRowRect = flatRow.getBoundingClientRect();
      const flatRow2Rect = flatRow2.getBoundingClientRect();
      const orchCheckRect = orchCheckSpan.getBoundingClientRect();
      const orchChevRect = orchChevSpan.getBoundingClientRect();
      // Simulate hover/highlighted state on selected effort-group row AND single-model row
      rowSel.setAttribute('data-highlighted', 'true');
      const hoverCheckDisplay = getComputedStyle(selCheckSpan).display;
      const hoverChevDisplay = getComputedStyle(selChevSpan).display;
      rowSel.removeAttribute('data-highlighted');
      singleSel.setAttribute('data-highlighted', 'true');
      const singleHoverCheckDisplay = getComputedStyle(singleCheckSpan).display;
      singleSel.removeAttribute('data-highlighted');
      const orchNameCs = getComputedStyle(orchName);
      const orchSubModelCs = getComputedStyle(orchSubModel);
      const rowTitleCs = getComputedStyle(rowTitle);
      const rowEffCs = getComputedStyle(rowEff);
      const selCheckSvgCs = getComputedStyle(selCheckSpan.querySelector('svg'));
      return {
        panel: {
          bg: pCs.backgroundColor,
          borderColor: pCs.borderTopColor,
          borderWidth: pCs.borderTopWidth,
          radius: pCs.borderTopLeftRadius,
          padding: pCs.paddingTop,
          rowGap: pCs.rowGap,
          shadow: pCs.boxShadow,
          backdrop: pCs.backdropFilter,
          display: pCs.display,
          flexDirection: pCs.flexDirection,
          maxHeight: pCs.maxHeight,
          overflowY: pCs.overflowY,
          secFlexShrink: secCs.flexShrink,
          listFlexGrow: lwCs.flexGrow,
          listOverflowY: lwCs.overflowY,
          listMinHeight: lwCs.minHeight,
          listRowGap: lwCs.rowGap,
          footerFlexGrow: fwCs.flexGrow,
          footerFlexShrink: fwCs.flexShrink,
          footerOverflowY: fwCs.overflowY,
          flatDisplay: fpCs.display,
          flatMaxHeight: fpCs.maxHeight,
          flatOverflowY: fpCs.overflowY,
          flatGroupRowGap: flatGroupCs.rowGap,
        },
        overlay: { bg: ovCs.backgroundColor, padding: ovCs.paddingTop, borderWidth: ovCs.borderTopWidth },
        heading: {
          paddingTop: headingCs.paddingTop,
          paddingBottom: headingCs.paddingBottom,
          marginTop: headingCs.marginTop,
          marginBottom: headingCs.marginBottom,
          flatPaddingTop: flatHeadingCs.paddingTop,
          flatPaddingBottom: flatHeadingCs.paddingBottom,
          flatMarginTop: flatHeadingCs.marginTop,
          flatMarginBottom: flatHeadingCs.marginBottom,
        },
        header: {
          headLineHeight: getComputedStyle(head).lineHeight,
          titleSize: getComputedStyle(title).fontSize,
          titleLineHeight: getComputedStyle(title).lineHeight,
          titleColor: getComputedStyle(title).color,
          valSize: getComputedStyle(val).fontSize,
          valWeight: getComputedStyle(val).fontWeight,
          valColor: getComputedStyle(val).color,
        },
        segGroup: {
          bg: gCs.backgroundColor,
          radius: gCs.borderTopLeftRadius,
          padding: gCs.paddingTop,
          gap: gCs.columnGap,
          cols: gCs.gridTemplateColumns.split(' ').length,
        },
        segThumb: { bg: thCs.backgroundColor, height: thCs.height, radius: thCs.borderTopLeftRadius, shadow: thCs.boxShadow, lv: thCs.getPropertyValue('--lv').trim() },
        segActive: { bg: bAct.backgroundColor, color: bAct.color, weight: bAct.fontWeight, height: bAct.height, radius: bAct.borderTopLeftRadius, fontSize: bAct.fontSize, shadow: bAct.boxShadow },
        segInactive: { bg: bInact.backgroundColor, color: bInact.color, height: bInact.height },
        segDisabled: { opacity: bDis.opacity, cursor: bDis.cursor },
        sep: { height: sepCs.height, bgImage: sepCs.backgroundImage, bg: sepCs.backgroundColor, marginTop: sepCs.marginTop, marginBottom: sepCs.marginBottom },
        footerSep: { height: footerSepCs.height, marginTop: footerSepCs.marginTop, marginBottom: footerSepCs.marginBottom },
        usageRow: {
          minHeight: usageCs.minHeight,
          paddingTop: usageCs.paddingTop,
          paddingBottom: usageCs.paddingBottom,
          paddingLeft: usageCs.paddingLeft,
          paddingRight: usageCs.paddingRight,
          marginTop: usageCs.marginTop,
          marginBottom: usageCs.marginBottom,
          offsetHeight: usageRow.offsetHeight,
        },
        rowSel: {
          minHeight: rSel.minHeight,
          paddingTop: rSel.paddingTop,
          paddingBottom: rSel.paddingBottom,
          paddingLeft: rSel.paddingLeft,
          paddingRight: rSel.paddingRight,
          marginTop: rSel.marginTop,
          marginBottom: rSel.marginBottom,
          offsetHeight: rowSel.offsetHeight,
          gapFromPrevRow: Math.round(rowSelRect.top - orchRowRect.bottom),
          gapToNextRow: Math.round(singleSelRect.top - rowSelRect.bottom),
          flatRowGap: Math.round(flatRow2Rect.top - flatRowRect.bottom),
          radius: rSel.borderTopLeftRadius,
          bg: rSel.backgroundColor,
          shadow: rSel.boxShadow,
          nameFontSize: rowTitleCs.fontSize,
          nameFontWeight: rowTitleCs.fontWeight,
          effFontSize: rowEffCs.fontSize,
          beforeContent: rSelBefore.content,
          afterContent: rSelAfter.content,
          checkDisplay: getComputedStyle(selCheckSpan).display,
          checkColor: getComputedStyle(selCheckSpan).color,
          checkSvgWidth: selCheckSvgCs.width,
          checkSvgHeight: selCheckSvgCs.height,
          chevDisplay: getComputedStyle(selChevSpan).display,
          hoverCheckDisplay,
          hoverChevDisplay,
          idleChevDisplay: getComputedStyle(idleChevSpan).display,
          l2ChevDisplayReady: getComputedStyle(l2Chev).display,
          l2DirectSvgDisplayReady: getComputedStyle(l2DirectSvg).display,
          singleHoverCheckDisplay,
        },
        rowFallback: {
          afterWidth: rFbAfter.width,
          afterHeight: rFbAfter.height,
          afterBg: rFbAfter.backgroundColor,
        },
        orchRowSel: {
          nameFontSize: orchNameCs.fontSize,
          nameFontWeight: orchNameCs.fontWeight,
          nameColor: orchNameCs.color,
          subModelFontSize: orchSubModelCs.fontSize,
          subModelFontWeight: orchSubModelCs.fontWeight,
          subModelColor: orchSubModelCs.color,
          checkDisplay: getComputedStyle(orchCheckSpan).display,
          checkColor: getComputedStyle(orchCheckSpan).color,
          chevDisplay: getComputedStyle(orchChevSpan).display,
          afterContent: getComputedStyle(orchRowSel, '::after').content,
          checkRight: orchCheckRect.right,
          chevLeft: orchChevRect.left,
        },
        trigger: {
          height: tCs.height,
          paddingLeft: tCs.paddingLeft,
          paddingRight: tCs.paddingRight,
          fontSize: tCs.fontSize,
          fontWeight: tCs.fontWeight,
          radius: tCs.borderTopLeftRadius,
          bg: tCs.backgroundColor,
          borderWidth: tCs.borderTopWidth,
          borderColor: tCs.borderTopColor,
          transitionDuration: tCs.transitionDuration,
          shadow: tCs.boxShadow,
          subColor: subCs.color,
          subFontSize: subCs.fontSize,
          subAfterContent: subAfterCs.content,
          subAfterFontSize: subAfterCs.fontSize,
          subAfterFontWeight: subAfterCs.fontWeight,
          orchSubFontSize: orchSubCs.fontSize,
          orchSubAfterContent: orchSubAfterCs.content,
        },
        dot: { display: dCs.display, rectWidth: dRect.width, rectHeight: dRect.height },
        paneAccentColor: pdCs.color,
      };
    };

    html.setAttribute('data-ag-cs-theme', 'dark');
    html.setAttribute('data-ag-cs-model-camp', 'claude');
    const darkClaude = snap();

    // Simulate unmount cleanup: remove slider-ready + row icon tags, verify host native behavior restores
    html.removeAttribute('data-ces-slider-ready');
    rowSel.setAttribute('data-highlighted', 'true');
    const unmountedIdleChevDisplay = getComputedStyle(idleChevSpan).display;
    const unmountedHoverCheckDisplay = getComputedStyle(selCheckSpan).display;
    const unmountedHoverChevDisplay = getComputedStyle(selChevSpan).display;
    const l2ChevDisplayUnready = getComputedStyle(l2Chev).display;
    rowSel.removeAttribute('data-highlighted');
    html.setAttribute('data-ces-slider-ready', '1');

    html.setAttribute('data-ag-cs-model-camp', 'gemini');
    const darkGeminiAccent = getComputedStyle(campProbe).color;

    html.setAttribute('data-ag-cs-theme', 'light');
    html.setAttribute('data-ag-cs-model-camp', 'claude');
    const lightClaude = snap();

    html.setAttribute('data-ag-cs-model-camp', 'deepseek');
    const lightDeepseekAccent = getComputedStyle(campProbe).color;

    return {
      darkClaude,
      darkGeminiAccent,
      lightClaude,
      lightDeepseekAccent,
      unmountedIdleChevDisplay,
      unmountedHoverCheckDisplay,
      unmountedHoverChevDisplay,
      l2ChevDisplayUnready,
    };
  })()`;

  const res = await runInHeadlessChromium(evalScript, chromeBin, {
    onCdp: async (send, evalVal) => {
      await send('DOM.enable');
      await send('Accessibility.enable');
      const doc = await send('DOM.getDocument', { depth: -1 });
      const getAxName = async (selector) => {
        const q = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
        const ax = await send('Accessibility.getPartialAXTree', { nodeId: q.nodeId, fetchRelatives: false });
        const btnNode = (ax.nodes || []).find((n) => n.role?.value === 'button') || (ax.nodes || [])[0];
        return btnNode?.name?.value || '';
      };
      const axNormalName = await getAxName('#trig-normal');
      const axOrchName = await getAxName('#trig-orch');
      return { ...evalVal, axNormalName, axOrchName };
    },
  });

  // Dark theme assertions
  const d = res.darkClaude;
  assert.deepEqual(toRgb(d.panel.bg), [28, 28, 33], 'Dark popover bg must be --ag-ui-surface-2 (#1C1C21)');
  assert.equal(d.panel.borderWidth, '1px');
  assert.equal(d.panel.radius, '12px');
  assert.equal(d.panel.padding, '6px');
  assert.equal(d.panel.rowGap, '0px', 'Model panel must clear vertical row-gap to 0');
  assert.equal(d.panel.backdrop, 'none');
  assert.equal(d.panel.display, 'flex');
  assert.equal(d.panel.flexDirection, 'column');
  assert.equal(d.panel.overflowY, 'hidden');
  assert.ok(d.panel.maxHeight && d.panel.maxHeight !== 'none', `Enhanced panel must have max-height cap, got ${d.panel.maxHeight}`);
  assert.equal(d.panel.secFlexShrink, '0', 'Segmented effort section must remain pinned at top');
  assert.equal(d.panel.listFlexGrow, '1', 'Marked data-ag-ui-model-list="1" container must grow to fill remaining height');
  assert.equal(d.panel.listOverflowY, 'auto', 'Marked model list container must scroll via overflow-y:auto');
  assert.equal(d.panel.listMinHeight, '0px');
  assert.equal(d.panel.listRowGap, '0px', 'Model list container must have 0 row-gap between rows');
  assert.equal(d.panel.footerFlexGrow, '0', 'Extra host footer wrapper must NOT be compressed or stretched as a list');
  assert.equal(d.panel.footerFlexShrink, '0');
  assert.equal(d.panel.footerOverflowY, 'visible', 'Extra host footer wrapper must NOT gain a scrollbar');
  assert.notEqual(d.panel.flatDisplay, 'flex', 'Flat panel without list container must NOT force flex column layout');
  assert.ok(d.panel.flatMaxHeight && d.panel.flatMaxHeight !== 'none', `Flat enhanced panel must retain max-height cap, got ${d.panel.flatMaxHeight}`);
  assert.equal(d.panel.flatOverflowY, 'auto', 'Flat enhanced panel must scroll as a whole via overflow-y:auto (never overflow:hidden)');
  assert.equal(d.panel.flatGroupRowGap, '0px', 'Host role="group" inside model menu must have 0 row-gap');
  assert.equal(d.heading.paddingTop, '4px', '"Model" group heading top padding must be 4px');
  assert.equal(d.heading.paddingBottom, '4px', '"Model" group heading bottom padding must be 4px');
  assert.equal(d.heading.marginTop, '0px');
  assert.equal(d.heading.marginBottom, '0px');
  assert.equal(d.heading.flatPaddingTop, '4px', 'Base UI role="presentation" group heading top padding must be 4px');
  assert.equal(d.heading.flatPaddingBottom, '4px', 'Base UI role="presentation" group heading bottom padding must be 4px');
  assert.equal(d.heading.flatMarginTop, '0px');
  assert.equal(d.heading.flatMarginBottom, '0px');
  assert.ok(d.panel.shadow.includes('rgba(0, 0, 0, 0.45)'), `Dark popover shadow must be neutral --ag-ui-shadow-pop, got ${d.panel.shadow}`);
  assert.equal(d.overlay.padding, '0px');
  assert.equal(d.overlay.borderWidth, '0px');
  assert.equal(d.header.headLineHeight, '15px');
  assert.equal(d.header.titleSize, '11px');
  assert.equal(d.header.titleLineHeight, '15px');
  assert.equal(d.header.valSize, '12px');
  assert.equal(d.header.valWeight, '500');
  assert.equal(d.segGroup.cols, 5);
  assert.equal(d.segGroup.radius, '8px');
  assert.equal(d.segGroup.padding, '2px');
  assert.equal(d.segGroup.gap, '2px');
  assert.equal(d.segActive.height, '24px');
  assert.equal(d.segActive.radius, '6px');
  assert.equal(d.segActive.fontSize, '11.5px');
  assert.equal(d.segActive.weight, '500');
  assert.equal(d.segActive.shadow, 'none');
  // Active button background is transparent (provided by independent .ces-seg-thumb)
  assert.equal(toAlpha(d.segActive.bg), 0, 'Active segment button must not paint its own background (provided by .ces-seg-thumb)');
  assert.equal(d.segThumb.height, '24px');
  assert.equal(d.segThumb.radius, '6px');
  assert.equal(d.segThumb.lv, '.67');
  assert.ok(toAlpha(d.segThumb.bg) > toAlpha(d.segGroup.bg), 'Active thumb must be visibly brighter than outer track in dark mode');
  assert.notEqual(d.segThumb.shadow, 'none', 'Active thumb must render 3-layer effort glow in dark mode');
  assert.equal(toAlpha(d.segInactive.bg), 0, 'Inactive segment must have transparent background');
  assert.equal(d.segDisabled.cursor, 'not-allowed');
  assert.equal(d.sep.height, '1px');
  assert.equal(d.sep.bgImage, 'none');
  assert.equal(d.sep.marginTop, '2px');
  assert.equal(d.sep.marginBottom, '3px');
  assert.equal(d.footerSep.height, '1px');
  assert.equal(d.footerSep.marginTop, '3px');
  assert.equal(d.footerSep.marginBottom, '3px');
  assert.equal(d.usageRow.minHeight, '30px', 'Host action row ("View Usage") must be 30px tall');
  assert.equal(d.usageRow.paddingTop, '3px');
  assert.equal(d.usageRow.paddingBottom, '3px');
  assert.equal(d.usageRow.paddingLeft, '10px');
  assert.equal(d.usageRow.paddingRight, '10px');
  assert.equal(d.usageRow.marginTop, '0px');
  assert.equal(d.usageRow.marginBottom, '0px');
  assert.equal(d.usageRow.offsetHeight, 30, `Host action row layout height must be 30px, got ${d.usageRow.offsetHeight}`);
  assert.equal(d.rowSel.minHeight, '30px');
  assert.equal(d.rowSel.paddingTop, '3px');
  assert.equal(d.rowSel.paddingBottom, '3px');
  assert.equal(d.rowSel.paddingLeft, '10px');
  assert.equal(d.rowSel.paddingRight, '10px');
  assert.equal(d.rowSel.marginTop, '0px');
  assert.equal(d.rowSel.marginBottom, '0px');
  assert.equal(d.rowSel.offsetHeight, 30, `Selected row layout height must be 30px, got ${d.rowSel.offsetHeight}`);
  assert.equal(d.rowSel.gapFromPrevRow, 0, `Adjacent model rows must have 0px vertical gap, got ${d.rowSel.gapFromPrevRow}px`);
  assert.equal(d.rowSel.gapToNextRow, 0, `Adjacent model rows must have 0px vertical gap, got ${d.rowSel.gapToNextRow}px`);
  assert.equal(d.rowSel.flatRowGap, 0, `Adjacent model rows in role="group" must have 0px vertical gap, got ${d.rowSel.flatRowGap}px`);
  assert.equal(d.rowSel.nameFontSize, '12px');
  assert.equal(d.rowSel.nameFontWeight, '500');
  assert.equal(d.rowSel.effFontSize, '11px');
  assert.equal(d.rowSel.radius, '8px');
  assert.equal(d.rowSel.shadow, 'none');
  assert.equal(d.rowSel.beforeContent, 'none', 'Direction A model row must suppress legacy glowing ::before bar');
  assert.equal(d.rowSel.afterContent, 'none', 'Selected row with host check span must NOT render duplicate ::after checkmark');
  assert.equal(d.rowSel.checkDisplay, 'flex', 'Selected effort-group host check span must be visible');
  assert.deepEqual(toRgb(d.rowSel.checkColor), [224, 138, 95], 'Selected effort-group host check must use Claude --ag-ui-accent (#E08A5F)');
  assert.equal(d.rowSel.checkSvgWidth, '12px', 'Host row checkmark SVG width must be 12px');
  assert.equal(d.rowSel.checkSvgHeight, '12px', 'Host row checkmark SVG height must be 12px');
  assert.equal(d.rowSel.chevDisplay, 'none', 'Selected effort-group chevron must be hidden while slider-ready=1');
  assert.equal(d.rowSel.hoverCheckDisplay, 'flex', 'Hovered/highlighted effort-group check must stay visible (overriding host can-hover:group-*-hidden)');
  assert.equal(d.rowSel.hoverChevDisplay, 'none', 'Hovered/highlighted effort-group chevron must remain hidden');
  assert.equal(d.rowSel.idleChevDisplay, 'none', 'Unselected effort-group row chevron must be hidden while slider-ready=1');
  assert.equal(d.rowSel.l2ChevDisplayReady, 'none', 'L2 planner chevron must hide while slider-ready=1');
  assert.equal(d.rowSel.l2DirectSvgDisplayReady, 'none', 'L2 planner direct <svg> chevron must hide while slider-ready=1');
  assert.equal(d.rowSel.singleHoverCheckDisplay, 'flex', 'Single-model selected row (model-selector-item) check must stay visible on hover/highlighted');
  assert.equal(d.rowFallback.afterWidth, '12px', 'Fallback selected row without host check span must render 12px ::after checkmark');
  assert.equal(d.rowFallback.afterHeight, '12px');
  assert.deepEqual(toRgb(d.rowFallback.afterBg), [224, 138, 95]);
  assert.equal(d.orchRowSel.nameFontSize, '12px', 'Live Orchestrator row title must be 12px (--ag-ui-fs-body)');
  assert.equal(d.orchRowSel.nameFontWeight, '500', 'Live Orchestrator row title must be font-weight 500');
  assert.deepEqual(toRgb(d.orchRowSel.nameColor), [237, 237, 239], 'Live Orchestrator row title must use --ag-ui-fg (#EDEDEF)');
  assert.equal(d.orchRowSel.subModelFontSize, '11px', 'Orchestrator sub-model label must use 11px (--ag-ui-fs-meta)');
  assert.equal(d.orchRowSel.subModelFontWeight, '400', 'Orchestrator sub-model label must stay weight 400');
  assert.deepEqual(toRgb(d.orchRowSel.subModelColor), [161, 161, 170], 'Orchestrator sub-model label must use --ag-ui-fg-secondary (#A1A1AA)');
  assert.equal(d.orchRowSel.afterContent, 'none', 'Selected Orchestrator with host check span must NOT render duplicate ::after checkmark');
  assert.equal(d.orchRowSel.checkDisplay, 'flex', 'Selected Orchestrator check must stay visible');
  assert.deepEqual(toRgb(d.orchRowSel.checkColor), [224, 138, 95]);
  assert.equal(d.orchRowSel.chevDisplay, 'flex', 'Selected Orchestrator > chevron must stay visible alongside check');
  assert.ok(
    d.orchRowSel.checkRight <= d.orchRowSel.chevLeft + 1,
    `Selected Orchestrator check (right=${d.orchRowSel.checkRight}) must sit to the left of > chevron (left=${d.orchRowSel.chevLeft}) matching host DOM order`
  );
  // After unmount (slider-ready removed): host native behavior restores
  assert.equal(res.unmountedIdleChevDisplay, 'flex', 'Unselected effort-group chevron must restore after unmount');
  assert.equal(res.unmountedHoverCheckDisplay, 'none', 'Host native can-hover swap hides check on highlight after unmount');
  assert.equal(res.unmountedHoverChevDisplay, 'flex', 'Host native can-hover swap shows chevron on highlight after unmount');
  assert.notEqual(res.l2ChevDisplayUnready, 'none', 'L2 planner chevron must restore after unmount');
  assert.equal(d.trigger.height, '28px');
  assert.equal(d.trigger.paddingLeft, '10px');
  assert.equal(d.trigger.paddingRight, '8px');
  assert.equal(d.trigger.fontSize, '12px');
  assert.equal(d.trigger.fontWeight, '500');
  assert.equal(d.trigger.transitionDuration, '0s', 'Shared disableTransitions helper must override !important trigger transitions');
  assert.equal(d.trigger.borderWidth, '1px');
  assert.equal(toAlpha(d.trigger.bg), 0, 'Model trigger button must have transparent background');
  assert.equal(d.trigger.shadow, 'none');
  assert.equal(d.trigger.subFontSize, '0px', 'Normal model trigger effort span raw text must be visually hidden via font-size:0');
  assert.ok(d.trigger.subAfterContent.includes(' \u00B7 高'), `Normal model trigger ::after must render " · 高", got ${d.trigger.subAfterContent}`);
  assert.equal(d.trigger.subAfterFontSize, '12px');
  assert.equal(d.trigger.subAfterFontWeight, '400');
  assert.equal(d.trigger.orchSubFontSize, '12px', 'Orchestrator planner-name span must stay visible at 12px');
  assert.ok(d.trigger.orchSubAfterContent.includes(' \u00B7 高'), `Orchestrator trigger ::after must append " · 高", got ${d.trigger.orchSubAfterContent}`);
  assert.equal(res.axNormalName, 'Claude Opus 5.5 High', `Trigger accessible name must NOT duplicate effort via ::after, got ${JSON.stringify(res.axNormalName)}`);
  assert.equal(res.axOrchName, 'Orchestrator Opus 5.5', `Orchestrator accessible name must NOT include ::after alt-empty text, got ${JSON.stringify(res.axOrchName)}`);
  assert.equal(d.dot.display, 'none', 'Trigger .ag-cs-model-glyph dot must not render in dark theme');
  assert.equal(d.dot.rectWidth, 0, 'Trigger .ag-cs-model-glyph dot must have 0 rendered width');
  assert.equal(d.dot.rectHeight, 0, 'Trigger .ag-cs-model-glyph dot must have 0 rendered height');
  assert.deepEqual(toRgb(res.darkGeminiAccent), [110, 160, 247], 'Dark Gemini --ag-ui-accent must stay #6EA0F7');
  assert.deepEqual(toRgb(d.paneAccentColor), [95, 185, 142], 'Dark per-pane OpenAI --ag-ui-accent must stay #5FB98E');

  // Light theme assertions
  const l = res.lightClaude;
  assert.deepEqual(toRgb(l.panel.bg), [255, 255, 255], 'Light popover bg must be --ag-ui-surface-2 (#FFFFFF)');
  assert.equal(l.panel.radius, '12px');
  assert.equal(l.panel.padding, '6px');
  assert.ok(l.panel.shadow.includes('rgba(0, 0, 0, 0.12)'), `Light popover shadow must be neutral --ag-ui-shadow-pop, got ${l.panel.shadow}`);
  assert.ok(toAlpha(l.segGroup.bg) > 0 && toAlpha(l.segGroup.bg) <= 0.06, `Light segmented track alpha should be ~0.04, got ${l.segGroup.bg}`);
  assert.equal(toAlpha(l.segActive.bg), 0, 'Light active segment button must stay transparent (provided by .ces-seg-thumb)');
  assert.deepEqual(toRgb(l.segThumb.bg), [255, 255, 255], 'Light active thumb background must be #FFFFFF');
  assert.notEqual(l.segThumb.shadow, 'none', 'Light active thumb must render attenuated 3-layer effort glow');
  assert.deepEqual(toRgb(l.rowSel.checkColor), [194, 96, 58], 'Light Claude selected row host check must be #C2603A');
  assert.deepEqual(toRgb(l.rowFallback.afterBg), [194, 96, 58], 'Light Claude fallback ::after check must be #C2603A');
  assert.equal(l.dot.display, 'none', 'Trigger .ag-cs-model-glyph dot must not render in light theme');
  assert.equal(l.dot.rectWidth, 0, 'Light trigger .ag-cs-model-glyph dot must have 0 rendered width');
  assert.equal(l.dot.rectHeight, 0, 'Light trigger .ag-cs-model-glyph dot must have 0 rendered height');
  assert.deepEqual(toRgb(res.lightDeepseekAccent), [79, 91, 213], 'Light DeepSeek --ag-ui-accent must stay #4F5BD5');
  assert.deepEqual(toRgb(l.paneAccentColor), [46, 139, 98], 'Light per-pane OpenAI --ag-ui-accent must stay #2E8B62');
});

test('model-row carry-over resolves slots against all committable host tiers', () => {
  const neonTiers = ['off', 'low', 'medium', 'xhigh'];
  const cases = [
    // Description, source slot, committable tiers, remembered tier, host default, result.
    ['Opus Auto to Neon with remembered Off', 'auto', neonTiers, 'off', 'medium', 'off'],
    ['out-of-slot source to Neon with remembered Off', null, neonTiers, 'off', 'medium', 'off'],
    ['High can reach XHigh even when Max is available', 'high', ['low', 'xhigh', 'max'], null, null, 'xhigh'],
    ['stale High memory uses the host Medium default', 'auto', neonTiers, 'high', 'medium', 'medium'],
    ['stale High memory without a valid default uses nearest Medium', null, neonTiers, 'high', 'high', 'medium'],
    ['Low prefers Low when Minimal is also supported', 'low', ['minimal', 'low'], null, null, 'low'],
    ['Low prefers Minimal when Low is unavailable', 'low', ['off', 'minimal', 'medium'], null, null, 'minimal'],
    ['Low uses its rank when neither Low nor Minimal is available', 'low', ['off', 'medium', 'high'], null, null, 'medium'],
    ['Medium chooses higher on a tie even with lower memory', 'medium', ['high', 'off', 'low'], 'low', null, 'high'],
    ['Max prefers Max over XHigh', 'max', ['high', 'xhigh', 'max'], null, null, 'max'],
    ['Max maps to XHigh when it is the highest', 'max', ['xhigh'], null, null, 'xhigh'],
    ['Max maps to the highest tier below High', 'max', ['off', 'low', 'medium'], null, null, 'medium'],
    ['Auto takes precedence over both memory and default', 'auto', ['auto', 'low', 'high'], 'low', 'high', 'auto'],
    ['unsupported Auto uses a committable host Off default', 'auto', ['off', 'medium'], 'high', 'off', 'off'],
    ['fallback can use an explicit host Auto default', null, ['auto', 'medium'], null, 'auto', 'auto'],
    ['numeric approximation skips Off when only Auto also exists', 'low', ['off', 'auto'], null, null, null],
    ['Off is valid when it is the only committable tier', 'high', ['off'], null, null, 'off'],
    ['fixed-only defers to the native click', 'auto', ['fixed'], null, null, null],
  ];
  for (const [name, slot, tiers, remembered, hostDefault, expected] of cases) {
    assert.equal(upstreamClient.resolveCarryOverEffort(slot, new Set(tiers), remembered, hostDefault), expected, name);
  }
});

test('Codex model-row carry-over mapping, single commit + menu close, Orchestrator keep-open, fixed pass-through, and out-of-range fallback', () => {
  const storage = new Map();
  const env = createMiniDom({ lang: 'zh-CN', storage });

  const OPT = {
    orch: { label: 'Orchestrator (Opus 5.5)', modelId: 'orch', value: 10 },
    opusAuto: { label: 'Claude Opus 5.5 (Auto)', modelId: 'opus-auto', value: 20 },
    opusLow: { label: 'Claude Opus 5.5 (Low)', modelId: 'opus-low', value: 21 },
    opusMed: { label: 'Claude Opus 5.5 (Medium)', modelId: 'opus-med', value: 22 },
    opusHigh: { label: 'Claude Opus 5.5 (High)', modelId: 'opus-high', value: 23 },
    opusMax: { label: 'Claude Opus 5.5 (Max)', modelId: 'opus-max', value: 24 },
    neonOff: { label: 'Gemini 4 Neon (Off)', modelId: 'neon-off', value: 30 },
    neonLow: { label: 'Gemini 4 Neon (Low)', modelId: 'neon-low', value: 31 },
    neonMed: { label: 'Gemini 4 Neon (Medium)', modelId: 'neon-med', value: 32 },
    neonHigh: { label: 'Gemini 4 Neon (High)', modelId: 'neon-high', value: 33 },
    neonXHigh: { label: 'Gemini 4 Neon (XHigh)', modelId: 'neon-xh', value: 34 },
    flashMin: { label: 'Gemini 3.8 Flash (Minimal)', modelId: 'flash-min', value: 40 },
    flashMed: { label: 'Gemini 3.8 Flash (Medium)', modelId: 'flash-med', value: 41 },
    flashHigh: { label: 'Gemini 3.8 Flash (High)', modelId: 'flash-high', value: 42 },
    carbMed: { label: 'Gemini 4 Carbon (Medium)', modelId: 'carb-med', value: 50 },
    carbHigh: { label: 'Gemini 4 Carbon (High)', modelId: 'carb-high', value: 51 },
    pairLow: { label: 'Pair Model (Low)', modelId: 'pair-low', value: 60 },
    pairHigh: { label: 'Pair Model (High)', modelId: 'pair-high', value: 61 },
    lowMedLow: { label: 'LowMed Model (Low)', modelId: 'lm-low', value: 70 },
    lowMedMed: { label: 'LowMed Model (Medium)', modelId: 'lm-med', value: 71 },
    fixedOnly: { label: 'Fixed Only Model', modelId: 'fixed-only', value: 80 },
    sparseLow: { label: 'Sparse Model (Low)', modelId: 'sparse-low', value: 90 },
    sparseXHigh: { label: 'Sparse Model (XHigh)', modelId: 'sparse-xhigh', value: 91 },
    sparseMax: { label: 'Sparse Model (Max)', modelId: 'sparse-max', value: 92 },
    offOnly: { label: 'Off Only Model (Off)', modelId: 'off-only', value: 100 },
  };

  const effortIndex = new Map([
    ['Claude Opus 5.5', new Map([['auto', OPT.opusAuto], ['low', OPT.opusLow], ['medium', OPT.opusMed], ['high', OPT.opusHigh], ['max', OPT.opusMax]])],
    ['Gemini 4 Neon', new Map([['off', OPT.neonOff], ['low', OPT.neonLow], ['medium', OPT.neonMed], ['high', OPT.neonHigh], ['xhigh', OPT.neonXHigh]])],
    ['Gemini 3.8 Flash', new Map([['minimal', OPT.flashMin], ['medium', OPT.flashMed], ['high', OPT.flashHigh]])],
    ['Gemini 4 Carbon', new Map([['medium', OPT.carbMed], ['high', OPT.carbHigh]])],
    ['Pair Model', new Map([['low', OPT.pairLow], ['high', OPT.pairHigh]])],
    ['LowMed Model', new Map([['low', OPT.lowMedLow], ['medium', OPT.lowMedMed]])],
    ['Sparse Model', new Map([['low', OPT.sparseLow], ['xhigh', OPT.sparseXHigh], ['max', OPT.sparseMax]])],
    ['Off Only Model', new Map([['off', OPT.offOnly]])],
  ]);
  const modelOptions = Object.values(OPT);

  let selectedModel = OPT.opusMax;
  let openState = true;
  const setIsOpenCalls = [];
  const commitCalls = [];
  const orchPick = { model: OPT.opusHigh.value, select(v) { orchPick.model = v === 0 ? OPT.opusHigh.value : v; } };

  const makeFiber = () => ({
    memoizedProps: {
      value: {
        effortIndex,
        modelOptions,
        get selectedModel() { return selectedModel; },
        orchestratorPlanners: [OPT.opusAuto, OPT.opusLow, OPT.opusMed, OPT.opusHigh, OPT.opusMax],
        orchestratorPlannerIndex: effortIndex,
        orchestratorDefaultPlanner: OPT.opusHigh,
        orchestratorPick: orchPick,
      },
    },
    return: {
      memoizedProps: {
        modelOptions,
        get selectedModel() { return selectedModel; },
        get open() { return openState; },
        setIsOpen(next) { openState = Boolean(next); setIsOpenCalls.push(Boolean(next)); },
        setSelectedModel(opt) { selectedModel = opt; openState = false; },
      },
      return: {
        memoizedProps: { conversationId: 'conv-codex', placement: 'top-start' },
        return: {
          memoizedProps: {
            value: {
              setModelConfigByLabelForConversation(label, cid, keepOpen) {
                commitCalls.push({ label, cid, keepOpen });
                const hit = modelOptions.find((o) => o.label === label);
                if (hit) selectedModel = hit;
              },
            },
          },
          return: null,
        },
      },
    },
  });

  const panel = new env.MiniEl('div', { 'data-testid': 'model-selector-panel', role: 'menu' });
  const addGroupRow = (base, eff) => {
    const r = new env.MiniEl('div', { role: 'menuitem' });
    const g = new env.MiniEl('span', { 'data-testid': 'model-selector-effort-group', 'data-model-base': base }, base);
    const s = new env.MiniEl('span', {}, eff);
    r.appendChild(g);
    r.appendChild(s);
    panel.appendChild(r);
    return r;
  };
  const orchRow = new env.MiniEl('div', { role: 'menuitem', 'data-testid': 'model-selector-orchestrator' }, 'Orchestrator');
  panel.appendChild(orchRow);
  const opusRow = addGroupRow('Claude Opus 5.5', 'Max');
  const neonRow = addGroupRow('Gemini 4 Neon', 'High');
  const flashRow = addGroupRow('Gemini 3.8 Flash', 'Medium');
  const carbRow = addGroupRow('Gemini 4 Carbon', 'Medium');
  const pairRow = addGroupRow('Pair Model', 'High');
  const lowMedRow = addGroupRow('LowMed Model', 'Medium');
  const sparseRow = addGroupRow('Sparse Model', 'Max');
  const offOnlyRow = addGroupRow('Off Only Model', 'Off');
  const fixedRow = new env.MiniEl('div', { role: 'menuitem', 'data-testid': 'model-selector-item', 'data-model-label': 'Fixed Only Model' }, 'Fixed Only Model');
  let nativeFixedClicks = 0;
  fixedRow.addEventListener('click', () => {
    nativeFixedClicks += 1;
    selectedModel = OPT.fixedOnly;
    openState = false;
  });
  panel.appendChild(fixedRow);
  panel.__reactFiber$test = makeFiber();
  env.body.appendChild(panel);

  const obs = upstreamClient.installAntigravityObserver({
    document: env.doc,
    window: env.win,
    MutationObserver: env.win.MutationObserver,
  });

  // 1) Opus (Max) -> click Neon: carries over Max -> XHigh in 1 single commit, updates effortMemory, closes menu
  commitCalls.length = 0;
  setIsOpenCalls.length = 0;
  openState = true;
  neonRow.click();
  assert.equal(commitCalls.length, 1, 'Model row click must issue exactly 1 commit');
  assert.deepEqual(commitCalls[0], { label: 'Gemini 4 Neon (XHigh)', cid: 'conv-codex', keepOpen: false });
  assert.equal(openState, false, 'Clicking a normal model row must close the menu');
  assert.deepEqual(setIsOpenCalls, [false]);
  assert.equal(JSON.parse(storage.get('ag.prism.effortMemory.v1')).models['Gemini 4 Neon'], 'xhigh');

  // 2) Opus (Low) -> click Flash (no low, has minimal): carries over Low -> Minimal in 1 commit & closes
  openState = true;
  selectedModel = OPT.opusLow;
  obs.rescan();
  commitCalls.length = 0;
  flashRow.click();
  assert.equal(commitCalls.length, 1);
  assert.equal(commitCalls[0].label, 'Gemini 3.8 Flash (Minimal)');
  assert.equal(commitCalls[0].keepOpen, false);
  assert.equal(openState, false);

  // 3) Opus (Auto) -> click Neon (no auto, effortMemory has xhigh): falls back to effortMemory xhigh in 1 commit
  openState = true;
  selectedModel = OPT.opusAuto;
  obs.rescan();
  commitCalls.length = 0;
  neonRow.click();
  assert.equal(commitCalls.length, 1);
  assert.equal(commitCalls[0].label, 'Gemini 4 Neon (XHigh)');
  assert.equal(openState, false);

  // 4) Opus (Auto) -> click Carbon (no auto, no memory or host default): falls back to Medium in 1 commit
  openState = true;
  selectedModel = OPT.opusAuto;
  obs.rescan();
  commitCalls.length = 0;
  carbRow.click();
  assert.equal(commitCalls.length, 1);
  assert.equal(commitCalls[0].label, 'Gemini 4 Carbon (Medium)');
  assert.equal(openState, false);

  // 5) Carbon (Medium) -> click Pair Model ([low, high], no medium): ties go to High
  openState = true;
  selectedModel = OPT.carbMed;
  obs.rescan();
  commitCalls.length = 0;
  pairRow.click();
  assert.equal(commitCalls.length, 1);
  assert.equal(commitCalls[0].label, 'Pair Model (High)');
  assert.equal(openState, false);

  // 6) Carbon (High) -> click LowMed Model ([low, medium], no high): nearest supported tier (Medium) in 1 commit
  openState = true;
  selectedModel = OPT.carbHigh;
  obs.rescan();
  commitCalls.length = 0;
  lowMedRow.click();
  assert.equal(commitCalls.length, 1);
  assert.equal(commitCalls[0].label, 'LowMed Model (Medium)');
  assert.equal(openState, false);

  // High carries over to XHigh even when Max represents the top slot.
  openState = true;
  selectedModel = OPT.opusHigh;
  obs.rescan();
  commitCalls.length = 0;
  sparseRow.click();
  assert.deepEqual(commitCalls, [{ label: 'Sparse Model (XHigh)', cid: 'conv-codex', keepOpen: false }]);
  assert.equal(openState, false);
  assert.equal(JSON.parse(storage.get('ag.prism.effortMemory.v1')).models['Sparse Model'], 'xhigh');

  // An effort group with only Off still has a tier to commit.
  openState = true;
  obs.rescan();
  commitCalls.length = 0;
  offOnlyRow.click();
  assert.deepEqual(commitCalls, [{ label: 'Off Only Model (Off)', cid: 'conv-codex', keepOpen: false }]);
  assert.equal(openState, false);
  assert.equal(JSON.parse(storage.get('ag.prism.effortMemory.v1')).models['Off Only Model'], 'off');

  // 7) Neon (Off, out of 5 slots -> no active segment) -> click Opus: falls back to Opus effortMemory (max)
  openState = true;
  selectedModel = OPT.opusMax;
  obs.rescan(); // record Opus -> max in effortMemory
  selectedModel = OPT.neonOff;
  obs.rescan();
  assert.equal(panel.querySelector('.ces-ag-section'), null, 'Host model menu must not contain segmented effort section');
  assert.equal(panel.querySelector('.ces-seg-thumb'), null, 'Host model menu must not contain segmented thumb');
  commitCalls.length = 0;
  opusRow.click();
  assert.equal(commitCalls.length, 1);
  assert.equal(commitCalls[0].label, 'Claude Opus 5.5 (Max)');
  assert.equal(openState, false);

  // 8) Fixed-only model row passes straight through without hijacking (0 _commitAgOpt calls, native handler switches & closes)
  openState = true;
  commitCalls.length = 0;
  fixedRow.click();
  assert.equal(commitCalls.length, 0, 'Fixed-only model row must pass through to host directly');
  assert.equal(nativeFixedClicks, 1);
  assert.equal(selectedModel, OPT.fixedOnly);
  assert.equal(openState, false);

  // 9) Orchestrator row keeps menu OPEN (keepOpen=true, does NOT call setIsOpen(false)) so L2 submenu stays accessible
  openState = true;
  commitCalls.length = 0;
  setIsOpenCalls.length = 0;
  orchRow.click();
  assert.equal(commitCalls.length, 1);
  assert.equal(commitCalls[0].label, 'Orchestrator (Opus 5.5)');
  assert.equal(commitCalls[0].keepOpen, true, 'Orchestrator row click must preserve keepOpen=true');
  assert.equal(openState, true, 'Orchestrator row click must NOT close menu');
  assert.equal(setIsOpenCalls.includes(false), false);

  obs.stop();
});

test('B1 fail-open without close callback + normal close-reopen-switch flow, and B2 fallback order honors committable memory and defaults', () => {
  // --- Part 1 (B1): Fiber has model writer but NO setIsOpen -> 100% fail-open (native click runs once, 0 plugin commits) ---
  {
    const env = createMiniDom({ lang: 'zh-CN' });
    const OPT = {
      opusMax: { label: 'Claude Opus 5.5 (Max)', modelId: 'opus-max', value: 1 },
      opusLow: { label: 'Claude Opus 5.5 (Low)', modelId: 'opus-low', value: 2 },
      neonMed: { label: 'Gemini 4 Neon (Medium)', modelId: 'neon-med', value: 3 },
      neonXHigh: { label: 'Gemini 4 Neon (XHigh)', modelId: 'neon-xh', value: 4 },
    };
    const effortIndex = new Map([
      ['Claude Opus 5.5', new Map([['low', OPT.opusLow], ['max', OPT.opusMax]])],
      ['Gemini 4 Neon', new Map([['medium', OPT.neonMed], ['xhigh', OPT.neonXHigh]])],
    ]);
    let selectedModel = OPT.opusMax;
    const commitCalls = [];
    let nativeClicks = 0;
    let isOpen = true;

    const panel = new env.MiniEl('div', { 'data-testid': 'model-selector-panel', role: 'menu' });
    const neonRow = new env.MiniEl('div', { role: 'menuitem' });
    neonRow.appendChild(new env.MiniEl('span', { 'data-testid': 'model-selector-effort-group', 'data-model-base': 'Gemini 4 Neon' }, 'Gemini 4 Neon'));
    neonRow.appendChild(new env.MiniEl('span', {}, 'Medium'));
    neonRow.addEventListener('click', () => {
      nativeClicks += 1;
      selectedModel = OPT.neonMed;
      isOpen = false;
    });
    panel.appendChild(neonRow);
    // Deliberately omit setIsOpen on Fiber (only globalModelCtx writer exists)
    panel.__reactFiber$noClose = {
      memoizedProps: {
        value: {
          effortIndex,
          modelOptions: Object.values(OPT),
          get selectedModel() { return selectedModel; },
        },
      },
      return: {
        memoizedProps: { conversationId: 'conv-noclose', placement: 'top-start' },
        return: {
          memoizedProps: {
            value: {
              setModelConfigByLabelForConversation(label, cid, keepOpen) {
                commitCalls.push({ label, cid, keepOpen });
              },
            },
          },
          return: null,
        },
      },
    };
    env.body.appendChild(panel);

    const obs = upstreamClient.installAntigravityObserver({
      document: env.doc,
      window: env.win,
      MutationObserver: env.win.MutationObserver,
    });

    const puEv = { type: 'pointerup', bubbles: true };
    const muEv = { type: 'mouseup', bubbles: true };
    const ckEv = { type: 'click', bubbles: true };
    neonRow.firstElementChild.dispatchEvent(puEv);
    neonRow.firstElementChild.dispatchEvent(muEv);
    neonRow.firstElementChild.dispatchEvent(ckEv);

    assert.equal(commitCalls.length, 0, 'B1: without close callback, plugin must NOT commit');
    assert.equal(ckEv.defaultPrevented, false, 'B1: without close callback, click must NOT be prevented');
    assert.equal(nativeClicks, 1, 'B1: native click handler must run exactly once');
    assert.equal(isOpen, false, 'B1: native click closes menu cleanly');
    assert.equal(selectedModel, OPT.neonMed);
    obs.stop();
  }

  // --- Part 2 (B1): Normal close (unmount panel) -> reopen fresh panel -> switch another row & close ---
  {
    const storage = new Map();
    const env = createMiniDom({ lang: 'zh-CN', storage });
    const OPT = {
      opusMax: { label: 'Claude Opus 5.5 (Max)', modelId: 'opus-max', value: 1 },
      opusLow: { label: 'Claude Opus 5.5 (Low)', modelId: 'opus-low', value: 2 },
      neonMed: { label: 'Gemini 4 Neon (Medium)', modelId: 'neon-med', value: 3 },
      neonXHigh: { label: 'Gemini 4 Neon (XHigh)', modelId: 'neon-xh', value: 4 },
      carbMed: { label: 'Gemini 4 Carbon (Medium)', modelId: 'carb-med', value: 5 },
      carbHigh: { label: 'Gemini 4 Carbon (High)', modelId: 'carb-high', value: 6 },
    };
    const effortIndex = new Map([
      ['Claude Opus 5.5', new Map([['low', OPT.opusLow], ['max', OPT.opusMax]])],
      ['Gemini 4 Neon', new Map([['medium', OPT.neonMed], ['xhigh', OPT.neonXHigh]])],
      ['Gemini 4 Carbon', new Map([['medium', OPT.carbMed], ['high', OPT.carbHigh]])],
    ]);
    let selectedModel = OPT.opusMax;
    let isOpen = true;
    const commits = [];
    let currentPanel = null;

    const mountPanel = () => {
      if (currentPanel && currentPanel.parentNode) currentPanel.remove();
      const p = new env.MiniEl('div', { 'data-testid': 'model-selector-panel', role: 'menu' });
      const mkRow = (base, eff) => {
        const r = new env.MiniEl('div', { role: 'menuitem' });
        r.appendChild(new env.MiniEl('span', { 'data-testid': 'model-selector-effort-group', 'data-model-base': base }, base));
        r.appendChild(new env.MiniEl('span', {}, eff));
        p.appendChild(r);
        return r;
      };
      const rows = {
        opus: mkRow('Claude Opus 5.5', 'Max'),
        neon: mkRow('Gemini 4 Neon', 'Medium'),
        carb: mkRow('Gemini 4 Carbon', 'Medium'),
      };
      p.__reactFiber$reopen = {
        memoizedProps: {
          value: {
            effortIndex,
            modelOptions: Object.values(OPT),
            get selectedModel() { return selectedModel; },
          },
        },
        return: {
          memoizedProps: {
            modelOptions: Object.values(OPT),
            get selectedModel() { return selectedModel; },
            get open() { return isOpen; },
            setIsOpen(next) {
              isOpen = Boolean(next);
              if (!isOpen && currentPanel && currentPanel.parentNode) currentPanel.remove();
            },
            setSelectedModel(opt) { selectedModel = opt; isOpen = false; },
          },
          return: {
            memoizedProps: { conversationId: 'conv-reopen', placement: 'top-start' },
            return: {
              memoizedProps: {
                value: {
                  setModelConfigByLabelForConversation(label, cid, keepOpen) {
                    commits.push({ label, cid, keepOpen });
                    const hit = Object.values(OPT).find((o) => o.label === label);
                    if (hit) selectedModel = hit;
                  },
                },
              },
              return: null,
            },
          },
        },
      };
      currentPanel = p;
      isOpen = true;
      env.body.appendChild(p);
      return { panel: p, rows };
    };

    const p1 = mountPanel();
    const obs = upstreamClient.installAntigravityObserver({
      document: env.doc,
      window: env.win,
      MutationObserver: env.win.MutationObserver,
    });

    // Click Neon -> commits XHigh once, closes and removes panel 1
    p1.rows.neon.click();
    assert.equal(commits.length, 1);
    assert.deepEqual(commits[0], { label: 'Gemini 4 Neon (XHigh)', cid: 'conv-reopen', keepOpen: false });
    assert.equal(isOpen, false);
    assert.equal(p1.panel.isConnected, false, 'Panel 1 must actually unmount on close');
    obs.rescan();

    // Reopen fresh panel 2 -> click Carbon -> carries over Max(XHigh) -> High once & closes panel 2
    const p2 = mountPanel();
    obs.rescan();
    commits.length = 0;
    p2.rows.carb.click();
    assert.equal(commits.length, 1);
    assert.deepEqual(commits[0], { label: 'Gemini 4 Carbon (High)', cid: 'conv-reopen', keepOpen: false });
    assert.equal(isOpen, false);
    assert.equal(p2.panel.isConnected, false, 'Panel 2 must actually unmount on close');
    obs.stop();
  }

  // --- Part 3 (B2): Fallback order (1: committable memory -> 2: committable host default -> 3: nearest to Medium) ---
  {
    const seedMem = JSON.stringify({
      v: 1,
      models: {
        'Gemini 4 Neon': 'high',        // stale/unavailable in modelOptions!
        'Valid Mem Model': 'xhigh',     // valid non-off memory
        'Off Mem Model': 'off',         // valid Off memory
      },
      orch: {},
    });
    const storage = new Map([['ag.prism.effortMemory.v1', seedMem]]);
    const env = createMiniDom({ lang: 'zh-CN', storage });

    const OPT = {
      opusAuto: { label: 'Claude Opus 5.5 (Auto)', modelId: 'opus-auto', value: 10 },
      opusHigh: { label: 'Claude Opus 5.5 (High)', modelId: 'opus-high', value: 11 },
      srcOff: { label: 'Source Model (Off)', modelId: 'src-off', value: 12 },
      srcLow: { label: 'Source Model (Low)', modelId: 'src-low', value: 13 },
      srcHigh: { label: 'Source Model (High)', modelId: 'src-high', value: 14 },
      // B2 repro target: Neon supports off / low / medium / xhigh, and high is disabled/unavailable
      neonOff: { label: 'Gemini 4 Neon (Off)', modelId: 'neon-off', value: 20 },
      neonLow: { label: 'Gemini 4 Neon (Low)', modelId: 'neon-low', value: 21 },
      neonMed: { label: 'Gemini 4 Neon (Medium)', modelId: 'neon-med', value: 22 },
      neonHighDisabled: { label: 'Gemini 4 Neon (High)', modelId: 'neon-high', value: 23, disabled: true },
      neonXHigh: { label: 'Gemini 4 Neon (XHigh)', modelId: 'neon-xh', value: 24 },
      // Valid memory target (has off, low, medium, xhigh; memory=xhigh)
      vmOff: { label: 'Valid Mem Model (Off)', modelId: 'vm-off', value: 30 },
      vmLow: { label: 'Valid Mem Model (Low)', modelId: 'vm-low', value: 31 },
      vmMed: { label: 'Valid Mem Model (Medium)', modelId: 'vm-med', value: 32 },
      vmXHigh: { label: 'Valid Mem Model (XHigh)', modelId: 'vm-xh', value: 33 },
      // Off-in-memory target (has off, low, medium, high; memory=off)
      omOff: { label: 'Off Mem Model (Off)', modelId: 'om-off', value: 40 },
      omLow: { label: 'Off Mem Model (Low)', modelId: 'om-low', value: 41 },
      omMed: { label: 'Off Mem Model (Medium)', modelId: 'om-med', value: 42 },
      omHigh: { label: 'Off Mem Model (High)', modelId: 'om-high', value: 43 },
      // Host default unavailable target: off / minimal / high (no medium, no memory -> closest tier to Medium is high!)
      noDefOff: { label: 'No Default Model (Off)', modelId: 'nd-off', value: 50 },
      noDefMin: { label: 'No Default Model (Minimal)', modelId: 'nd-min', value: 51 },
      noDefHigh: { label: 'No Default Model (High)', modelId: 'nd-high', value: 52 },
      // Explicit group default target: off / low / high with groups defaultEffort='high'
      grpDefOff: { label: 'Group Def Model (Off)', modelId: 'gd-off', value: 60 },
      grpDefLow: { label: 'Group Def Model (Low)', modelId: 'gd-low', value: 61 },
      grpDefHigh: { label: 'Group Def Model (High)', modelId: 'gd-high', value: 62 },
    };

    const effortIndex = new Map([
      ['Claude Opus 5.5', new Map([['auto', OPT.opusAuto], ['high', OPT.opusHigh]])],
      ['Source Model', new Map([['off', OPT.srcOff], ['low', OPT.srcLow], ['high', OPT.srcHigh]])],
      ['Gemini 4 Neon', new Map([['off', OPT.neonOff], ['low', OPT.neonLow], ['medium', OPT.neonMed], ['high', OPT.neonHighDisabled], ['xhigh', OPT.neonXHigh]])],
      ['Valid Mem Model', new Map([['off', OPT.vmOff], ['low', OPT.vmLow], ['medium', OPT.vmMed], ['xhigh', OPT.vmXHigh]])],
      ['Off Mem Model', new Map([['off', OPT.omOff], ['low', OPT.omLow], ['medium', OPT.omMed], ['high', OPT.omHigh]])],
      ['No Default Model', new Map([['off', OPT.noDefOff], ['minimal', OPT.noDefMin], ['high', OPT.noDefHigh]])],
      ['Group Def Model', new Map([['off', OPT.grpDefOff], ['low', OPT.grpDefLow], ['high', OPT.grpDefHigh]])],
    ]);
    // Active committable options (note: neonHighDisabled is disabled so filtered out!)
    const modelOptions = Object.values(OPT);
    const groups = [{ baseName: 'Group Def Model', defaultEffort: 'high' }];

    let selectedModel = OPT.opusAuto;
    let openState = true;
    let failNextCommit = false;
    const commits = [];

    const panel = new env.MiniEl('div', { 'data-testid': 'model-selector-panel', role: 'menu' });
    const addRow = (base) => {
      const r = new env.MiniEl('div', { role: 'menuitem' });
      r.appendChild(new env.MiniEl('span', { 'data-testid': 'model-selector-effort-group', 'data-model-base': base }, base));
      r.appendChild(new env.MiniEl('span', {}, 'Medium'));
      panel.appendChild(r);
      return r;
    };
    const neonRow = addRow('Gemini 4 Neon');
    const vmRow = addRow('Valid Mem Model');
    const omRow = addRow('Off Mem Model');
    const noDefRow = addRow('No Default Model');
    const grpDefRow = addRow('Group Def Model');

    panel.__reactFiber$b2 = {
      memoizedProps: {
        value: {
          effortIndex,
          modelOptions,
          groups,
          get selectedModel() { return selectedModel; },
        },
      },
      return: {
        memoizedProps: {
          modelOptions,
          get selectedModel() { return selectedModel; },
          get open() { return openState; },
          setIsOpen(v) { openState = Boolean(v); },
          setSelectedModel(o) { selectedModel = o; openState = false; },
        },
        return: {
          memoizedProps: { conversationId: 'conv-b2', placement: 'top-start' },
          return: {
            memoizedProps: {
              value: {
                setModelConfigByLabelForConversation(label, cid, keepOpen) {
                  if (failNextCommit) throw new Error('commit failed');
                  commits.push({ label, cid, keepOpen });
                  const hit = modelOptions.find((o) => o.label === label);
                  if (hit) selectedModel = hit;
                },
              },
            },
            return: null,
          },
        },
      },
    };
    env.body.appendChild(panel);

    const obs = upstreamClient.installAntigravityObserver({
      document: env.doc,
      window: env.win,
      MutationObserver: env.win.MutationObserver,
    });

    // 1) Exact B2 repro: Opus(Auto) -> Neon (off/low/medium/xhigh, memory=high unavailable) => MUST pick Medium (never Off) and persist 'medium'
    commits.length = 0;
    openState = true;
    neonRow.click();
    assert.equal(commits.length, 1);
    assert.equal(commits[0].label, 'Gemini 4 Neon (Medium)', 'B2 repro: stale memory high must fall back to the nearest tier, Medium');
    assert.equal(openState, false);
    assert.equal(JSON.parse(storage.get('ag.prism.effortMemory.v1')).models['Gemini 4 Neon'], 'medium', 'effortMemory must record actually committed medium, never off');

    // 2) Valid non-off memory: Opus(Auto) -> Valid Mem Model (memory=xhigh valid) => picks XHigh
    selectedModel = OPT.opusAuto;
    obs.rescan();
    commits.length = 0;
    openState = true;
    vmRow.click();
    assert.equal(commits.length, 1);
    assert.equal(commits[0].label, 'Valid Mem Model (XHigh)', 'B2 step 1: valid non-off effortMemory must be used');
    assert.equal(openState, false);

    // 3) Valid Off memory takes precedence when Opus Auto cannot carry over.
    selectedModel = OPT.opusAuto;
    obs.rescan();
    commits.length = 0;
    openState = true;
    omRow.click();
    assert.equal(commits.length, 1);
    assert.equal(commits[0].label, 'Off Mem Model (Off)', 'B2: committable Off in effortMemory must be selected');
    assert.equal(JSON.parse(storage.get('ag.prism.effortMemory.v1')).models['Off Mem Model'], 'off');
    assert.equal(openState, false);

    // 4) No host default: Opus(Auto) -> No Default Model (off/minimal/high) => closest tier to Medium is High (dist 1 vs minimal dist 2)
    selectedModel = OPT.opusAuto;
    obs.rescan();
    commits.length = 0;
    openState = true;
    noDefRow.click();
    assert.equal(commits.length, 1);
    assert.equal(commits[0].label, 'No Default Model (High)', 'B2 step 3: when host default unavailable, must pick closest tier to Medium (High), never Off');
    assert.equal(openState, false);

    // 5) Explicit host group default ('high'): Opus(Auto) -> Group Def Model (off/low/high, defaultEffort='high') => picks High
    selectedModel = OPT.opusAuto;
    obs.rescan();
    commits.length = 0;
    openState = true;
    grpDefRow.click();
    assert.equal(commits.length, 1);
    assert.equal(commits[0].label, 'Group Def Model (High)', 'B2 step 2: committable host group default must be honored');
    assert.equal(openState, false);

    // 6) Start a fresh observer with the source outside the five slots and Neon memory stale again.
    const storage2 = new Map([['ag.prism.effortMemory.v1', JSON.stringify({
      v: 1,
      models: { 'Gemini 4 Neon': 'high', 'Valid Mem Model': 'xhigh', 'Off Mem Model': 'off' },
      orch: {},
    })]]);
    obs.stop();
    env.storage.clear();
    storage2.forEach((v, k) => env.storage.set(k, v));
    selectedModel = OPT.srcOff; // out of 5 slots!
    const obs2 = upstreamClient.installAntigravityObserver({
      document: env.doc,
      window: env.win,
      MutationObserver: env.win.MutationObserver,
    });
    assert.equal(panel.querySelector('.ces-ag-section'), null, 'Host model menu must not contain segmented effort section');
    assert.equal(panel.querySelector('.ces-seg-thumb'), null, 'Host model menu must not contain segmented thumb');

    // Out-of-5-slots -> Neon (stale high, has off/low/medium/xhigh) => Medium (never Off)
    commits.length = 0;
    openState = true;
    neonRow.click();
    assert.equal(commits.length, 1);
    assert.equal(commits[0].label, 'Gemini 4 Neon (Medium)', 'B2 out-of-5-slot source -> stale memory must fall back to Medium, never Off');
    assert.equal(openState, false);

    // Out-of-5-slots -> No Default Model (off/minimal/high) => High (never Off)
    selectedModel = OPT.srcOff;
    obs2.rescan();
    commits.length = 0;
    openState = true;
    noDefRow.click();
    assert.equal(commits.length, 1);
    assert.equal(commits[0].label, 'No Default Model (High)', 'B2 out-of-5-slot source -> unavailable default must pick closest tier to Medium (High), never Off');
    assert.equal(openState, false);

    selectedModel = OPT.srcOff;
    obs2.rescan();
    commits.length = 0;
    openState = true;
    omRow.click();
    assert.deepEqual(commits, [{ label: 'Off Mem Model (Off)', cid: 'conv-b2', keepOpen: false }]);
    assert.equal(openState, false);
    assert.equal(JSON.parse(storage.get('ag.prism.effortMemory.v1')).models['Off Mem Model'], 'off');

    // A committable group default can explicitly select Off.
    groups[0].defaultEffort = 'off';
    selectedModel = OPT.srcOff;
    obs2.rescan();
    commits.length = 0;
    openState = true;
    grpDefRow.click();
    assert.deepEqual(commits, [{ label: 'Group Def Model (Off)', cid: 'conv-b2', keepOpen: false }]);
    assert.equal(openState, false);
    assert.equal(JSON.parse(storage.get('ag.prism.effortMemory.v1')).models['Group Def Model'], 'off');

    // 7) Commit failure must NOT overwrite effortMemory
    selectedModel = OPT.srcOff;
    obs2.rescan();
    const memBeforeFail = env.storage.get('ag.prism.effortMemory.v1');
    failNextCommit = true;
    commits.length = 0;
    vmRow.click();
    assert.equal(commits.length, 0);
    assert.equal(env.storage.get('ag.prism.effortMemory.v1'), memBeforeFail, 'B2: failed commit must NOT overwrite effortMemory');

    obs2.stop();
  }
});

test('Chromium E2E: sliding glow thumb across 5 slots, --lv dark/light glow, user-only one-shot sweep, 0 idle rAF, reduced-motion, keyboard skip, carry-over single commit, Orchestrator keep-open, and out-of-range/fixed states', async (t) => {
  const chromeBin = findChromiumBinary();
  if (!chromeBin) {
    const reason = 'No Chromium/Chrome/Edge binary found';
    if (shouldRequireBrowser()) assert.fail(`${reason}; refusing to skip under CI/PRISM_REQUIRE_BROWSER=1`);
    t.skip(reason);
    return;
  }

  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  const effortCoreSrc = fs.readFileSync(path.join(ROOT, 'vendor', 'effort-slider', 'effort-core.js'), 'utf8');
  const upstreamClientSrc = fs.readFileSync(path.join(ROOT, 'vendor', 'effort-slider', 'upstream-client.js'), 'utf8');

  // Static CSS gates on new sliding-thumb & sweep rules: zero infinite, valid minifyCss output
  const segLines = css.split('\n').filter((l) => l.includes('ces-seg-'));
  assert.ok(segLines.length >= 10, 'style.css must define sliding thumb and sweep rules');
  assert.equal(segLines.some((l) => /\binfinite\b/i.test(l)), false, 'New segmented thumb/sweep CSS must contain zero infinite animations');
  const minCss = cdp.minifyCss(css);
  assert.ok(minCss.includes('calc((100% - 12px) / 5)'), 'minifyCss must preserve calc spaces for thumb width');
  assert.ok(minCss.includes('calc((100% - 4px - (var(--ces-seg-n,1) - 1) * 2px) / var(--ces-seg-n,1))'), 'minifyCss must preserve dynamic card thumb width calc spaces');
  assert.ok(minCss.includes('translateX(calc(var(--ces-seg-i,0) * (100% + 2px)))'), 'minifyCss must preserve calc spaces for thumb translateX');
  assert.ok(minCss.includes('@keyframes ces-seg-sweep{'), 'minifyCss must preserve @keyframes ces-seg-sweep');
  assert.ok(minCss.includes('@keyframes ces-card-in{'), 'minifyCss must preserve @keyframes ces-card-in');

  const evalScript = `(async () => {
    window.__agCodexEffortSliderDisableAutoBoot = true;
    const style = document.createElement('style');
    style.textContent = ${JSON.stringify(css)};
    document.head.appendChild(style);

    const html = document.documentElement;
    html.setAttribute('data-ag-cs-style', '1');
    html.setAttribute('data-ag-cs-palette', 'obsidian');
    html.setAttribute('data-ag-cs-theme', 'dark');
    html.setAttribute('data-ag-cs-model-camp', 'gemini');
    html.setAttribute('data-ag-cs-lang', 'zh-CN');

    // Load real effort-core.js and upstream-client.js in browser context
    (0, eval)(${JSON.stringify(effortCoreSrc)});
    (0, eval)(${JSON.stringify(upstreamClientSrc)});

    // Instrument rAF to verify 0 idle rAF calls
    let rafCalls = 0;
    const origRaf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => { rafCalls += 1; return origRaf(cb); };

    const OPT = {
      orch: { label: 'Orchestrator (Opus 5.5)', modelId: 'orch', value: 10 },
      opusAuto: { label: 'Claude Opus 5.5 (Auto)', modelId: 'opus-auto', value: 20 },
      opusLow: { label: 'Claude Opus 5.5 (Low)', modelId: 'opus-low', value: 21 },
      opusMed: { label: 'Claude Opus 5.5 (Medium)', modelId: 'opus-med', value: 22 },
      opusHigh: { label: 'Claude Opus 5.5 (High)', modelId: 'opus-high', value: 23 },
      opusMax: { label: 'Claude Opus 5.5 (Max)', modelId: 'opus-max', value: 24 },
      neonOff: { label: 'Gemini 4 Neon (Off)', modelId: 'neon-off', value: 30 },
      neonLow: { label: 'Gemini 4 Neon (Low)', modelId: 'neon-low', value: 31 },
      neonMed: { label: 'Gemini 4 Neon (Medium)', modelId: 'neon-med', value: 32 },
      neonHigh: { label: 'Gemini 4 Neon (High)', modelId: 'neon-high', value: 33 },
      neonXHigh: { label: 'Gemini 4 Neon (XHigh)', modelId: 'neon-xh', value: 34 },
      skipLow: { label: 'Skip Model (Low)', modelId: 'skip-low', value: 40 },
      skipHigh: { label: 'Skip Model (High)', modelId: 'skip-high', value: 41 },
      skipMax: { label: 'Skip Model (Max)', modelId: 'skip-max', value: 42 },
      fixedOnly: { label: 'Fixed Only Model', modelId: 'fixed-only', value: 50 },
    };
    const effortIndex = new Map([
      ['Claude Opus 5.5', new Map([['auto', OPT.opusAuto], ['low', OPT.opusLow], ['medium', OPT.opusMed], ['high', OPT.opusHigh], ['max', OPT.opusMax]])],
      ['Gemini 4 Neon', new Map([['off', OPT.neonOff], ['low', OPT.neonLow], ['medium', OPT.neonMed], ['high', OPT.neonHigh], ['xhigh', OPT.neonXHigh]])],
      ['Skip Model', new Map([['low', OPT.skipLow], ['high', OPT.skipHigh], ['max', OPT.skipMax]])],
    ]);
    const modelOptions = Object.values(OPT);

    let selectedModel = OPT.opusHigh;
    let openState = false;
    const commitCalls = [];
    const orchPick = { model: OPT.opusHigh.value, select(v) { orchPick.model = v === 0 ? OPT.opusHigh.value : v; } };

    const ov = document.createElement('div');
    ov.className = 'agy-overlay';
    ov.setAttribute('data-ag-cs-model-overlay', '1');
    const panel = document.createElement('div');
    panel.setAttribute('data-testid', 'model-selector-panel');
    panel.setAttribute('role', 'menu');
    panel.style.width = '316px';
    const listWrap = document.createElement('div');
    const orchRow = document.createElement('div');
    orchRow.setAttribute('role', 'menuitem');
    orchRow.setAttribute('data-testid', 'model-selector-orchestrator');
    orchRow.textContent = 'Orchestrator';
    const mkRow = (base, eff) => {
      const r = document.createElement('div');
      r.setAttribute('role', 'menuitem');
      const g = document.createElement('span');
      g.setAttribute('data-testid', 'model-selector-effort-group');
      g.setAttribute('data-model-base', base);
      g.textContent = base;
      const s = document.createElement('span');
      s.textContent = eff;
      r.append(g, s);
      return r;
    };
    const opusRow = mkRow('Claude Opus 5.5', 'High');
    const neonRow = mkRow('Gemini 4 Neon', 'High');
    listWrap.append(orchRow, opusRow, neonRow);
    panel.appendChild(listWrap);
    ov.appendChild(panel);

    const setMenuMounted = (next) => {
      openState = Boolean(next);
      if (openState) {
        if (!ov.isConnected) document.body.appendChild(ov);
      } else if (ov.isConnected) {
        ov.remove();
      }
    };

    const makeFiber = () => ({
      memoizedProps: {
        value: {
          effortIndex,
          modelOptions,
          get selectedModel() { return selectedModel; },
          orchestratorPlanners: [OPT.opusAuto, OPT.opusLow, OPT.opusMed, OPT.opusHigh, OPT.opusMax],
          orchestratorPlannerIndex: effortIndex,
          orchestratorDefaultPlanner: OPT.opusHigh,
          orchestratorPick: orchPick,
        },
      },
      return: {
        memoizedProps: {
          modelOptions,
          get selectedModel() { return selectedModel; },
          get open() { return openState; },
          setIsOpen(next) { setMenuMounted(next); },
          setSelectedModel(opt) { selectedModel = opt; setMenuMounted(false); },
        },
        return: {
          memoizedProps: { conversationId: 'conv-e2e', placement: 'top-start' },
          return: {
            memoizedProps: {
              value: {
                setModelConfigByLabelForConversation(label, cid, keepOpen) {
                  commitCalls.push({ label, cid, keepOpen });
                  const hit = modelOptions.find((o) => o.label === label);
                  if (hit) selectedModel = hit;
                },
              },
            },
            return: null,
          },
        },
      },
    });
    panel.__reactFiber$e2e = makeFiber();

    const trig = document.createElement('button');
    trig.type = 'button';
    trig.setAttribute('data-testid', 'model-selector-trigger');
    trig.style.position = 'fixed';
    trig.style.left = '48px';
    trig.style.bottom = '48px';
    trig.style.height = '28px';
    trig.textContent = 'Claude Opus 5.5 High';
    trig.__reactFiber$e2e = makeFiber();
    document.body.appendChild(trig);

    const obs = window.AntigravityCodexEffortSlider.installAntigravityObserver({
      document,
      window,
    });

    // Click trigger to open Effort Card (host menu stays closed)
    trig.click();
    const card = document.querySelector('.ces-eff-card');
    const group = card.querySelector('.ces-seg-group');
    const thumb = card.querySelector('.ces-seg-thumb');
    const getBtns = () => [...card.querySelectorAll('.ces-seg-btn')];
    const lvEl = card.querySelector('.ces-eff-lv');

    // 1) Initial mount: direct position at slot 2 (high of [low,medium,high,max]), no sweep, idle 0 rAF
    const btns = getBtns();
    const openSweeping = thumb.classList.contains('is-sweeping');
    const openThumbLeft = thumb.getBoundingClientRect().left;
    const openBtn2Left = btns[2].getBoundingClientRect().left;
    const openRole = group.getAttribute('role');
    const openBtnRoles = btns.map((b) => b.getAttribute('role'));

    await new Promise((r) => setTimeout(r, 120));
    const idleRafCount = rafCalls;

    // 2) External host sync must NOT sweep
    selectedModel = OPT.opusMed;
    obs.rescan();
    const extSyncSweeping = thumb.classList.contains('is-sweeping');

    // 3) User click triggers one-shot sweep (iteration 1) and animationend removes class
    const animEndPromise = new Promise((resolve) => {
      const t = setTimeout(() => resolve({ timedOut: true }), 1800);
      thumb.addEventListener('animationend', (ev) => {
        clearTimeout(t);
        resolve({ timedOut: false, animationName: ev.animationName, pseudoElement: ev.pseudoElement });
      }, { once: true });
    });
    btns[3].click(); // switch to Max (index 3)
    const afterClickSweeping = thumb.classList.contains('is-sweeping');
    const sweepAfterCs = getComputedStyle(thumb, '::after');
    const sweepAnimMeta = {
      name: sweepAfterCs.animationName,
      duration: sweepAfterCs.animationDuration,
      iter: sweepAfterCs.animationIterationCount,
    };
    const animEndRes = await animEndPromise;
    const afterEndSweeping = thumb.classList.contains('is-sweeping');
    const rafAfterSweep = rafCalls;

    // 3b) M1: Mid-sweep external host sync must clear sweep immediately (does NOT ride to new slot)
    selectedModel = OPT.opusMed;
    obs.rescan();
    btns[3].click(); // start 700ms sweep on Max
    const m1ExtStarted = thumb.classList.contains('is-sweeping');
    await new Promise((r) => setTimeout(r, 80));
    selectedModel = OPT.opusLow;
    obs.rescan();
    const m1ExtAfterSync = {
      sweeping: thumb.classList.contains('is-sweeping'),
      animName: getComputedStyle(thumb, '::after').animationName,
      tier: group.getAttribute('data-ces-active-tier'),
    };

    // 3c) M1: Hiding card mid-sweep without unmounting triggers animationcancel and clears sweep; unhiding does NOT replay
    await new Promise((r) => setTimeout(r, 40));
    btns[3].click();
    const m1HideStarted = thumb.classList.contains('is-sweeping');
    const expectedHideAnim = thumb.getAttribute('data-ces-sweep') === 'b' ? 'ces-seg-sweep-b' : 'ces-seg-sweep';
    await new Promise((r) => setTimeout(r, 80));
    const cancelFiredPromise = new Promise((resolve) => {
      const t = setTimeout(() => resolve(false), 600);
      const onCancel = (ev) => {
        if (ev.animationName && ev.animationName !== expectedHideAnim) return;
        thumb.removeEventListener('animationcancel', onCancel);
        clearTimeout(t);
        resolve(true);
      };
      thumb.addEventListener('animationcancel', onCancel);
    });
    card.style.display = 'none';
    const m1CancelFired = await cancelFiredPromise;
    const m1WhileHiddenSweeping = thumb.classList.contains('is-sweeping');
    card.style.display = '';
    await new Promise((r) => setTimeout(r, 60));
    const m1AfterUnhide = {
      sweeping: thumb.classList.contains('is-sweeping'),
      animName: getComputedStyle(thumb, '::after').animationName,
    };

    // 3d) M1: External model switch mid-sweep clears sweep cleanly; subsequent click sweeps fresh
    selectedModel = OPT.neonMed;
    obs.rescan();
    getBtns()[3].click(); // Neon -> XHigh, sweep starts
    const m1OrchStarted = thumb.classList.contains('is-sweeping');
    await new Promise((r) => setTimeout(r, 80));
    selectedModel = OPT.orch;
    obs.rescan();
    const m1AfterOrch = {
      sweeping: thumb.classList.contains('is-sweeping'),
      animName: getComputedStyle(thumb, '::after').animationName,
    };
    getBtns()[1].click(); // Orchestrator Opus -> Medium
    const m1FreshClickSweeping = thumb.classList.contains('is-sweeping');
    selectedModel = OPT.opusMed;
    obs.rescan();

    // 4) Measure thumb position & --lv & boxShadow across all 4 Opus track tiers (dark & light)
    const snapStyle = document.createElement('style');
    snapStyle.textContent = '.ces-seg-thumb{transition:none !important;}';
    document.head.appendChild(snapStyle);
    const tierIds = ['low', 'medium', 'high', 'max'];
    const tierOpts = [OPT.opusLow, OPT.opusMed, OPT.opusHigh, OPT.opusMax];
    const measureSlots = (theme, camp) => {
      html.setAttribute('data-ag-cs-theme', theme);
      html.setAttribute('data-ag-cs-model-camp', camp);
      return tierIds.map((id, idx) => {
        selectedModel = tierOpts[idx];
        obs.rescan();
        const curBtns = getBtns();
        const tRect = thumb.getBoundingClientRect();
        const bRect = curBtns[idx].getBoundingClientRect();
        const cs = getComputedStyle(thumb);
        return {
          id,
          leftDiff: Math.abs(tRect.left - bRect.left),
          widthDiff: Math.abs(tRect.width - bRect.width),
          height: Math.round(tRect.height),
          lv: Number(cs.getPropertyValue('--lv').trim()),
          bg: cs.backgroundColor,
          shadow: cs.boxShadow,
        };
      });
    };
    const darkSlots = measureSlots('dark', 'gemini');
    const lightSlots = measureSlots('light', 'gemini');
    snapStyle.remove();
    html.setAttribute('data-ag-cs-theme', 'dark');

    // 5) Keyboard arrows navigate dynamic committable tiers (Skip Model: low / high / max) & move focus
    selectedModel = OPT.skipLow;
    obs.rescan();
    getBtns()[0].focus();
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    const afterRightTier = group.getAttribute('data-ces-active-tier');
    const afterRightFocus = document.activeElement?.getAttribute('data-ces-tier');
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    const afterLeftTier = group.getAttribute('data-ces-active-tier');
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    const afterEndTier = group.getAttribute('data-ces-active-tier');
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
    const afterHomeTier = group.getAttribute('data-ces-active-tier');

    // 6) Model link opens host menu (no .ces-ag-section); clicking Neon carries over Max -> XHigh in 1 commit, closes menu & reopens card; Orchestrator keeps menu open
    selectedModel = OPT.opusMax;
    obs.rescan();
    card.querySelector('.ces-eff-model-link').click();
    obs.rescan();
    const menuHasSegSection = Boolean(panel.querySelector('.ces-ag-section'));
    const menuHasHeading = Boolean(panel.querySelector('.ces-menu-heading'));
    commitCalls.length = 0;
    neonRow.click();
    const reopenedCard = document.querySelector('.ces-eff-card');
    const afterModelClick = {
      commits: commitCalls.slice(),
      openState,
      selectedLabel: selectedModel.label,
      cardReopened: Boolean(reopenedCard),
      reopenedLv: reopenedCard?.querySelector('.ces-eff-lv')?.textContent || '',
    };

    reopenedCard.querySelector('.ces-eff-model-link').click();
    obs.rescan();
    commitCalls.length = 0;
    orchRow.click();
    const afterOrchClick = {
      commits: commitCalls.slice(),
      openState,
      selectedLabel: selectedModel.label,
    };

    // 7) Close menu and reopen card for out-of-track (Off) & fixed-only states
    setMenuMounted(false);
    obs.rescan();
    selectedModel = OPT.neonOff;
    trig.click();
    const c2 = document.querySelector('.ces-eff-card');
    const g2 = c2.querySelector('.ces-seg-group');
    const t2 = c2.querySelector('.ces-seg-thumb');
    const lv2 = c2.querySelector('.ces-eff-lv');
    const offState = {
      thumbHidden: t2.hidden,
      thumbDisplay: getComputedStyle(t2).display,
      valText: lv2.textContent,
      checkedCount: [...c2.querySelectorAll('.ces-seg-btn')].filter((b) => b.getAttribute('aria-checked') === 'true').length,
    };

    selectedModel = OPT.fixedOnly;
    obs.rescan();
    const fixedBtns = [...c2.querySelectorAll('.ces-seg-btn')];
    const fixedState = {
      groupDisabled: g2.getAttribute('aria-disabled'),
      groupLocked: g2.getAttribute('data-ces-locked'),
      btnCount: fixedBtns.length,
      btnText: fixedBtns[0]?.textContent || '',
      allBtnsDisabled: fixedBtns.every((b) => b.disabled && b.getAttribute('aria-disabled') === 'true'),
      thumbHidden: t2.hidden,
      thumbDisplay: getComputedStyle(t2).display,
      valText: lv2.textContent,
      hintText: c2.querySelector('.ces-eff-hint').textContent,
    };

    // Prepare for CDP prefers-reduced-motion check
    selectedModel = OPT.opusMed;
    obs.rescan();
    window.__testCtx = { group: g2, thumb: t2, btns: [...c2.querySelectorAll('.ces-seg-btn')] };

    return {
      openSweeping,
      openLeftDiff: Math.abs(openThumbLeft - openBtn2Left),
      openRole,
      openBtnRoles,
      idleRafCount,
      extSyncSweeping,
      afterClickSweeping,
      sweepAnimMeta,
      animEndRes,
      afterEndSweeping,
      rafAfterSweep,
      m1: {
        extStarted: m1ExtStarted,
        extAfterSync: m1ExtAfterSync,
        hideStarted: m1HideStarted,
        cancelFired: m1CancelFired,
        whileHiddenSweeping: m1WhileHiddenSweeping,
        afterUnhide: m1AfterUnhide,
        orchStarted: m1OrchStarted,
        afterOrch: m1AfterOrch,
        freshClickSweeping: m1FreshClickSweeping,
      },
      darkSlots,
      lightSlots,
      kbd: { afterRightTier, afterRightFocus, afterLeftTier, afterEndTier, afterHomeTier },
      menuHasSegSection,
      menuHasHeading,
      afterModelClick,
      afterOrchClick,
      offState,
      fixedState,
    };
  })()`;

  const res = await runInHeadlessChromium(evalScript, chromeBin, {
    onCdp: async (send, evalVal) => {
      await send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
      });
      const reducedEval = await send('Runtime.evaluate', {
        expression: `(() => {
          const { thumb, btns } = window.__testCtx;
          const beforeCs = getComputedStyle(thumb);
          const transitionDuration = beforeCs.transitionDuration;
          btns[2].click();
          const sweepingAfterClick = thumb.classList.contains('is-sweeping');
          const afterAnim = getComputedStyle(thumb, '::after').animationName;
          const staticGlowShadow = getComputedStyle(thumb).boxShadow;
          const leftDiff = Math.abs(thumb.getBoundingClientRect().left - btns[2].getBoundingClientRect().left);
          return { transitionDuration, sweepingAfterClick, afterAnim, staticGlowShadow, leftDiff };
        })()`,
        returnByValue: true,
      });
      await send('Emulation.setEmulatedMedia', { features: [] });
      return { ...evalVal, reducedMotion: reducedEval.result?.value };
    },
  });

  // 1) Initial open position & ARIA radiogroup
  assert.equal(res.openSweeping, false, 'Opening card must NOT trigger sweep');
  assert.ok(res.openLeftDiff <= 1, `Opening card must place thumb directly at active tier on frame 1 (diff=${res.openLeftDiff}px)`);
  assert.equal(res.openRole, 'radiogroup');
  assert.deepEqual(res.openBtnRoles, ['radio', 'radio', 'radio', 'radio']);
  assert.equal(res.idleRafCount, 0, 'Idle Effort Card must schedule 0 rAF calls');

  // 2) External sync & user-initiated one-shot sweep
  assert.equal(res.extSyncSweeping, false, 'External host sync must NOT trigger sweep');
  assert.equal(res.afterClickSweeping, true, 'User click must add is-sweeping class');
  assert.equal(res.sweepAnimMeta.name, 'ces-seg-sweep');
  assert.equal(res.sweepAnimMeta.duration, '0.7s');
  assert.equal(res.sweepAnimMeta.iter, '1');
  assert.equal(res.animEndRes.timedOut, false, 'Sweep animationend must fire in Chromium');
  assert.equal(res.afterEndSweeping, false, 'is-sweeping class must be removed on animationend');
  assert.equal(res.rafAfterSweep, 0, 'Sweep must use pure CSS with 0 JS rAF calls');

  // 2b) M1: Mid-sweep external sync, hide/unhide animationcancel, and mid-sweep model switch
  assert.equal(res.m1.extStarted, true);
  assert.equal(res.m1.extAfterSync.tier, 'low');
  assert.equal(res.m1.extAfterSync.sweeping, false, 'M1: external sync mid-sweep must immediately clear is-sweeping');
  assert.equal(res.m1.extAfterSync.animName, 'none', 'M1: external sync mid-sweep must not carry sweep animation to new slot');

  assert.equal(res.m1.hideStarted, true);
  assert.equal(res.m1.cancelFired, true, 'M1: hiding card mid-sweep must trigger animationcancel in Chromium');
  assert.equal(res.m1.whileHiddenSweeping, false, 'M1: animationcancel must clear is-sweeping');
  assert.equal(res.m1.afterUnhide.sweeping, false, 'M1: unhiding card must NOT replay cleared sweep');
  assert.equal(res.m1.afterUnhide.animName, 'none', 'M1: unhiding card must have animationName none');

  assert.equal(res.m1.orchStarted, true);
  assert.equal(res.m1.afterOrch.sweeping, false, 'M1: switching to Orchestrator mid-sweep must leave 0 sweep residue');
  assert.equal(res.m1.afterOrch.animName, 'none', 'M1: Orchestrator switch mid-sweep must clear sweep animation');
  assert.equal(res.m1.freshClickSweeping, true, 'M1: subsequent user click must still trigger a fresh sweep');

  // 3) All 4 Opus track tier positions, --lv = idx/(n-1), and monotonic dark/light glow alphas
  const expectedLvs = [0, 0.33, 0.67, 1];
  const extractLayerAlphas = (shadowStr) => {
    const matches = [...String(shadowStr).matchAll(/\/\s*([\d.]+)\)/g)].map((m) => Number(m[1]));
    return matches;
  };
  for (let i = 0; i < 4; i++) {
    const ds = res.darkSlots[i];
    const ls = res.lightSlots[i];
    assert.ok(ds.leftDiff <= 1, `Dark thumb left must match button ${ds.id} within 1px (got ${ds.leftDiff})`);
    assert.ok(ds.widthDiff <= 1, `Dark thumb width must match button ${ds.id} within 1px (got ${ds.widthDiff})`);
    assert.equal(ds.height, 26);
    assert.equal(ds.lv, expectedLvs[i], `Dark --lv for ${ds.id} must be ${expectedLvs[i]}`);
    assert.equal(ls.lv, expectedLvs[i], `Light --lv for ${ls.id} must be ${expectedLvs[i]}`);
    assert.deepEqual(toRgb(ls.bg), [255, 255, 255], 'Light thumb background must be #fff');
    assert.ok(Math.abs(toAlpha(ds.bg) - 0.12) < 0.01, `Dark thumb background must be rgba(255,255,255,.12), got ${ds.bg}`);

    const dAlphas = extractLayerAlphas(ds.shadow);
    const lAlphas = extractLayerAlphas(ls.shadow);
    assert.equal(dAlphas.length, 2, `Dark shadow for ${ds.id} must have 2 color-mix accent layers, got ${ds.shadow}`);
    assert.equal(lAlphas.length, 2, `Light shadow for ${ls.id} must have 2 color-mix accent layers, got ${ls.shadow}`);
    assert.ok(Math.abs(lAlphas[0] / dAlphas[0] - 0.6) < 0.03, `Light layer 2 alpha must be ~0.6x dark (${lAlphas[0]} vs ${dAlphas[0]})`);
    assert.ok(Math.abs(lAlphas[1] / dAlphas[1] - 0.6) < 0.03, `Light layer 3 alpha must be ~0.6x dark (${lAlphas[1]} vs ${dAlphas[1]})`);
    if (i > 0) {
      const prevD = extractLayerAlphas(res.darkSlots[i - 1].shadow);
      const prevL = extractLayerAlphas(res.lightSlots[i - 1].shadow);
      assert.ok(dAlphas[0] > prevD[0] && dAlphas[1] > prevD[1], `Dark glow alpha must increase from tier ${i - 1} to ${i}`);
      assert.ok(lAlphas[0] > prevL[0] && lAlphas[1] > prevL[1], `Light glow alpha must increase from tier ${i - 1} to ${i}`);
    }
  }

  // 4) prefers-reduced-motion: no transition, no sweep, static glow preserved
  assert.equal(res.reducedMotion.transitionDuration, '0s', 'prefers-reduced-motion must disable thumb transition');
  assert.equal(res.reducedMotion.sweepingAfterClick, false, 'prefers-reduced-motion must not trigger sweep class');
  assert.equal(res.reducedMotion.afterAnim, 'none', 'prefers-reduced-motion must disable sweep animation');
  assert.ok(res.reducedMotion.leftDiff <= 1, 'prefers-reduced-motion must snap thumb directly into target slot');
  assert.ok(res.reducedMotion.staticGlowShadow && res.reducedMotion.staticGlowShadow !== 'none', 'prefers-reduced-motion must preserve static glow');

  // 5) Keyboard arrows navigate dynamic committable tiers & move focus
  assert.equal(res.kbd.afterRightTier, 'high', 'ArrowRight must step from low to high');
  assert.equal(res.kbd.afterRightFocus, 'high', 'ArrowRight must move focus to newly active radio button');
  assert.equal(res.kbd.afterLeftTier, 'low', 'ArrowLeft must step back to low');
  assert.equal(res.kbd.afterEndTier, 'max', 'End must jump to last tier');
  assert.equal(res.kbd.afterHomeTier, 'low', 'Home must jump to first tier');

  // 6) Host menu has no segmented section; carry-over single commit + close + card reopen; Orchestrator stays open
  assert.equal(res.menuHasSegSection, false, 'Host model menu must not mount segmented effort section');
  assert.equal(res.menuHasHeading, true, 'Host model menu must mount .ces-menu-heading');
  assert.equal(res.afterModelClick.commits.length, 1, 'Model row click must commit exactly once');
  assert.equal(res.afterModelClick.commits[0].label, 'Gemini 4 Neon (XHigh)');
  assert.equal(res.afterModelClick.commits[0].keepOpen, false);
  assert.equal(res.afterModelClick.openState, false, 'Normal model click must close menu');
  assert.equal(res.afterModelClick.cardReopened, true, 'Normal model click must reopen Effort Card');
  assert.equal(res.afterModelClick.reopenedLv, '超高', 'Reopened card must display carried-over tier');
  assert.equal(res.afterOrchClick.commits.length, 1);
  assert.equal(res.afterOrchClick.commits[0].label, 'Orchestrator (Opus 5.5)');
  assert.equal(res.afterOrchClick.commits[0].keepOpen, true);
  assert.equal(res.afterOrchClick.openState, true, 'Orchestrator click must keep menu open');

  // 7) Out-of-track (Off) and fixed-only states in card
  assert.equal(res.offState.thumbHidden, true);
  assert.equal(res.offState.thumbDisplay, 'none', 'Out-of-track tier (Off) must hide thumb');
  assert.equal(res.offState.valText, '关闭');
  assert.equal(res.offState.checkedCount, 0);

  assert.equal(res.fixedState.groupDisabled, 'true');
  assert.equal(res.fixedState.groupLocked, 'true');
  assert.equal(res.fixedState.btnCount, 1);
  assert.equal(res.fixedState.btnText, '固定');
  assert.equal(res.fixedState.allBtnsDisabled, true, 'Fixed-only model must disable single Fixed button');
  assert.equal(res.fixedState.thumbHidden, true);
  assert.equal(res.fixedState.thumbDisplay, 'none', 'Fixed-only model must hide thumb');
  assert.equal(res.fixedState.valText, '固定');
  assert.equal(res.fixedState.hintText, '这个模型的强度是固定的');
});
