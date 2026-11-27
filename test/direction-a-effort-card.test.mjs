import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import {
  findChromiumBinary,
  shouldRequireBrowser,
  runInHeadlessChromium,
  toRgb,
  toAlpha,
} from './helpers/chromium.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
globalThis.__agCodexEffortSliderDisableAutoBoot = true;
const effortCore = require(path.join(ROOT, 'vendor', 'effort-slider', 'effort-core.js'));
const upstreamClient = require(path.join(ROOT, 'vendor', 'effort-slider', 'upstream-client.js'));
const locales = require(path.join(ROOT, 'i18n-locales.js'));
const cdp = require(path.join(ROOT, 'cdp.js'));

function createCardMiniDom({ lang = 'zh-CN', storage = new Map(), href = 'https://app.local/c/1' } = {}) {
  const matchSimple = (el, sel) => {
    if (!el || el.nodeType !== 1) return false;
    let rem = sel.trim();
    if (!rem || rem === '*') return true;
    const nots = [];
    rem = rem.replace(/:not\(([^)]+)\)/g, (_, inner) => { nots.push(inner); return ''; });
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
    for (const neg of nots) {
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

  let activeElement = null;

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
      this._rect = { left: 40, top: 400, right: 200, bottom: 428, width: 160, height: 28 };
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
      if (nIdx < 0) this.childNodes.push(child); else this.childNodes.splice(nIdx, 0, child);
      if (child.nodeType === 1) {
        const eIdx = this.children.indexOf(ref);
        if (eIdx < 0) this.children.push(child); else this.children.splice(eIdx, 0, child);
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
    getBoundingClientRect() { return { ...this._rect }; }
    checkVisibility() { return !this.hidden && this.style.display !== 'none' && this.style.visibility !== 'hidden'; }
    setPointerCapture(pid) { this._capturedPid = pid; }
    releasePointerCapture(pid) { if (this._capturedPid === pid) this._capturedPid = null; }
    focus() { activeElement = this; }
    blur() { if (activeElement === this) activeElement = body; }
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
    click() { return this.dispatchEvent({ type: 'click', button: 0, bubbles: true, cancelable: true }); }
  }

  const winListeners = new Map();
  const doc = {
    documentElement: null,
    head: null,
    body: null,
    defaultView: null,
    hidden: false,
    get activeElement() { return activeElement || body; },
    _listeners: new Map(),
    _captureListeners: new Map(),
    createElement: (tag) => new MiniEl(tag),
    createElementNS: (_ns, tag) => new MiniEl(tag),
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
    constructor(cb) { this.cb = cb; this.disconnected = false; }
    observe() {}
    disconnect() { this.disconnected = true; }
    takeRecords() { return []; }
  }

  const win = {
    document: doc,
    localStorage,
    innerWidth: 1024,
    innerHeight: 768,
    location: { href },
    MutationObserver: FakeMO,
    __agCsLocales: locales,
    _listeners: winListeners,
    _captureListeners: new Map(),
    matchMedia: () => ({ matches: false }),
    addEventListener(t, fn, opts) {
      const cap = opts === true || Boolean(opts && opts.capture);
      const map = cap ? this._captureListeners : this._listeners;
      if (!map.has(t)) map.set(t, new Set());
      map.get(t).add(fn);
    },
    removeEventListener(t, fn, opts) {
      const cap = opts === true || Boolean(opts && opts.capture);
      const map = cap ? this._captureListeners : this._listeners;
      map.get(t)?.delete(fn);
    },
    dispatchEvent(ev) {
      for (const fn of [...(this._captureListeners.get(ev.type) || [])]) fn(ev);
      for (const fn of [...(this._listeners.get(ev.type) || [])]) fn(ev);
    },
    setTimeout,
    clearTimeout,
  };
  doc.defaultView = win;

  return { doc, win, html, head, body, MiniEl, storage };
}

function buildCardFixture(opts = {}) {
  const env = opts.env || createCardMiniDom(opts);
  const OPT = {
    orch: { label: 'Orchestrator (Opus 5.5)', modelId: 'orch', value: 10 },
    opusAuto: { label: 'Claude Opus 5.5 (Auto)', modelId: 'opus-auto', value: 20 },
    opusLow: { label: 'Claude Opus 5.5 (Low)', modelId: 'opus-low', value: 21 },
    opusMed: { label: 'Claude Opus 5.5 (Medium)', modelId: 'opus-med', value: 22 },
    opusHigh: { label: 'Claude Opus 5.5 (High)', modelId: 'opus-high', value: 23, isDefault: true },
    opusMax: { label: 'Claude Opus 5.5 (Max)', modelId: 'opus-max', value: 24 },
    neonOff: { label: 'Gemini 4 Neon (Off)', modelId: 'neon-off', value: 30 },
    neonMin: { label: 'Gemini 4 Neon (Minimal)', modelId: 'neon-min', value: 31 },
    neonLow: { label: 'Gemini 4 Neon (Low)', modelId: 'neon-low', value: 32 },
    neonMed: { label: 'Gemini 4 Neon (Medium)', modelId: 'neon-med', value: 33 },
    neonHigh: { label: 'Gemini 4 Neon (High)', modelId: 'neon-high', value: 34 },
    neonXHigh: { label: 'Gemini 4 Neon (XHigh)', modelId: 'neon-xh', value: 35 },
    noDefLow: { label: 'No Default Model (Low)', modelId: 'nd-low', value: 41 },
    noDefHigh: { label: 'No Default Model (High)', modelId: 'nd-high', value: 42 },
    fixedOnly: { label: 'Fixed Only Model', modelId: 'fixed-only', value: 50 },
    gptSingle: { label: 'GPT-OSS 120B (Medium)', modelId: 'gpt-single', value: 51 },
    orchAutoSingle: { label: 'Gemini Auto', modelId: 'orch-auto-single', value: 60 },
  };
  const effortIndex = new Map([
    ['Claude Opus 5.5', new Map([['auto', OPT.opusAuto], ['low', OPT.opusLow], ['medium', OPT.opusMed], ['high', OPT.opusHigh], ['max', OPT.opusMax]])],
    ['Gemini 4 Neon', new Map([['off', OPT.neonOff], ['minimal', OPT.neonMin], ['low', OPT.neonLow], ['medium', OPT.neonMed], ['high', OPT.neonHigh], ['xhigh', OPT.neonXHigh]])],
    ['No Default Model', new Map([['low', OPT.noDefLow], ['high', OPT.noDefHigh]])],
  ]);
  const groups = [
    { baseName: 'Gemini 4 Neon', defaultEffort: 'high' },
    { baseName: 'Claude Opus 5.5', defaultEffort: 'high' },
  ];
  const modelOptions = Object.values(OPT);
  const state = {
    selectedModel: opts.initialModel ? OPT[opts.initialModel] : OPT.opusHigh,
    conversationId: opts.conversationId || 'conv-1',
    isOpen: false,
    hasSetIsOpen: opts.hasSetIsOpen !== false,
    setIsOpenThrows: Boolean(opts.setIsOpenThrows),
    hasCommitFn: opts.hasCommitFn !== false,
    orchPlanners: opts.orchPlanners || [OPT.opusAuto, OPT.opusLow, OPT.opusMed, OPT.opusHigh, OPT.opusMax, OPT.orchAutoSingle],
    orchPickModel: OPT.opusHigh.value,
    commits: [],
    orchCommits: [],
    nativeTrigClicks: 0,
    setIsOpenCalls: [],
  };

  const orchPick = {
    get model() { return state.orchPickModel; },
    set model(v) { state.orchPickModel = v; },
    select(v) {
      state.orchCommits.push(v);
      state.orchPickModel = v === 0 ? OPT.opusHigh.value : v;
    },
  };

  const panel = new env.MiniEl('div', { 'data-testid': 'model-selector-panel', role: 'menu' });
  const listWrap = new env.MiniEl('div', { class: 'list-wrap' });
  const hostHeading = new env.MiniEl('div', { class: 'host-heading' }, 'Model');
  listWrap.appendChild(hostHeading);

  const mkRow = (base, eff) => {
    const r = new env.MiniEl('div', { role: 'menuitem' });
    r.appendChild(new env.MiniEl('span', { 'data-testid': 'model-selector-effort-group', 'data-model-base': base }, base));
    r.appendChild(new env.MiniEl('span', {}, eff));
    listWrap.appendChild(r);
    return r;
  };
  const neonRow = mkRow('Gemini 4 Neon', 'High');
  const opusRow = mkRow('Claude Opus 5.5', 'High');
  const fixedRow = new env.MiniEl('div', { role: 'menuitem', 'data-testid': 'model-selector-item', 'data-model-label': OPT.fixedOnly.label }, OPT.fixedOnly.label);
  fixedRow.addEventListener('click', () => {
    state.selectedModel = OPT.fixedOnly;
    setMenuOpen(false);
  });
  const orchRow = new env.MiniEl('div', { role: 'menuitem', 'data-testid': 'model-selector-orchestrator' }, 'Orchestrator');
  listWrap.appendChild(fixedRow);
  listWrap.appendChild(orchRow);
  panel.appendChild(listWrap);

  const setMenuOpen = (next) => {
    state.isOpen = Boolean(next);
    if (state.isOpen) {
      if (!panel.isConnected) env.body.appendChild(panel);
    } else if (panel.isConnected) {
      panel.remove();
    }
  };

  const makeFiber = () => {
    const popProps = {
      modelOptions,
      get selectedModel() { return state.selectedModel; },
      get open() { return state.isOpen; },
    };
    if (state.hasSetIsOpen) {
      popProps.setIsOpen = (next) => {
        state.setIsOpenCalls.push(Boolean(next));
        if (state.setIsOpenThrows) throw new Error('setIsOpen boom');
        setMenuOpen(next);
      };
    }
    if (state.hasCommitFn) {
      popProps.setSelectedModel = (o) => { state.selectedModel = o; setMenuOpen(false); };
    }
    return {
      memoizedProps: {
        value: {
          effortIndex,
          groups,
          modelOptions,
          get selectedModel() { return state.selectedModel; },
          orchestratorPlanners: state.orchPlanners,
          orchestratorPlannerIndex: effortIndex,
          orchestratorDefaultPlanner: OPT.opusHigh,
          orchestratorPick: orchPick,
        },
      },
      return: {
        memoizedProps: popProps,
        return: {
          memoizedProps: { get conversationId() { return state.conversationId; }, placement: 'top-start' },
          return: state.hasCommitFn ? {
            memoizedProps: {
              value: {
                setModelConfigByLabelForConversation(label, cid, keepOpen) {
                  state.commits.push({ label, cid, keepOpen });
                  const hit = modelOptions.find((o) => o.label === label);
                  if (hit) state.selectedModel = hit;
                },
              },
            },
            return: null,
          } : null,
        },
      },
    };
  };

  const trig = new env.MiniEl('button', { 'data-testid': 'model-selector-trigger' });
  const outer = new env.MiniEl('span', { class: 'min-w-0' }, 'Claude Opus 5.5');
  const effSpan = new env.MiniEl('span', { class: 'opacity-70' }, ' High');
  outer.appendChild(effSpan);
  trig.appendChild(outer);
  trig.addEventListener('click', () => {
    state.nativeTrigClicks += 1;
    setMenuOpen(!state.isOpen);
  });
  trig.__reactFiber$card = makeFiber();
  panel.__reactFiber$card = makeFiber();
  env.body.appendChild(trig);

  return { env, OPT, state, trig, panel, hostHeading, neonRow, opusRow, fixedRow, orchRow, setMenuOpen, makeFiber };
}

test('Trigger click/Enter/Space opens Effort Card; missing Fiber or commit fn fails open; Cmd+/ passes through; card internal exception falls back to host menu', () => {
  // 1) Click, Enter, Space open/toggle Effort Card instead of host menu
  const fx = buildCardFixture();
  const obs = upstreamClient.installAntigravityObserver({
    document: fx.env.doc,
    window: fx.env.win,
    MutationObserver: fx.env.win.MutationObserver,
  });

  fx.trig.click();
  assert.ok(fx.env.doc.querySelector('.ces-eff-card'), 'Click on trigger must open Effort Card');
  assert.equal(fx.state.nativeTrigClicks, 0, 'Host trigger click must be intercepted when card opens');
  assert.equal(fx.trig.getAttribute('data-ces-card-open'), '1');

  // Re-click trigger closes card and returns focus to trigger
  fx.trig.click();
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null, 'Re-clicking trigger must close card');
  assert.equal(fx.env.doc.activeElement, fx.trig);
  assert.equal(fx.trig.hasAttribute('data-ces-card-open'), false);

  // Enter opens card; Escape closes card and returns focus to trigger
  fx.trig.dispatchEvent({ type: 'keydown', key: 'Enter', bubbles: true, cancelable: true });
  assert.ok(fx.env.doc.querySelector('.ces-eff-card'), 'Enter on trigger must open Effort Card');
  fx.env.body.dispatchEvent({ type: 'keydown', key: 'Escape', bubbles: true, cancelable: true });
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null, 'Escape must close Effort Card');
  assert.equal(fx.env.doc.activeElement, fx.trig, 'Escape close must restore focus to trigger');

  // Space opens card; Cmd+/ (host shortcut) is NOT intercepted
  fx.trig.dispatchEvent({ type: 'keydown', key: ' ', bubbles: true, cancelable: true });
  assert.ok(fx.env.doc.querySelector('.ces-eff-card'), 'Space on trigger must open Effort Card');
  const cmdSlash = { type: 'keydown', key: '/', metaKey: true, bubbles: true, cancelable: true };
  fx.env.body.dispatchEvent(cmdSlash);
  assert.equal(cmdSlash.defaultPrevented, false, 'Host Cmd+/ shortcut must never be intercepted');
  // When host menu opens (e.g. via Cmd+/), card closes automatically on scan
  fx.setMenuOpen(true);
  obs.rescan();
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null, 'Opening host menu must close Effort Card');
  fx.setMenuOpen(false);
  obs.rescan();

  // 2) Fail-open when Fiber is missing -> host menu opens natively
  fx.trig.__reactFiber$card = null;
  fx.trig.click();
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null, 'Missing Fiber must fail open (no card)');
  assert.equal(fx.state.nativeTrigClicks, 1, 'Missing Fiber must let native trigger click open host menu');
  assert.equal(fx.state.isOpen, true);
  fx.setMenuOpen(false);
  obs.stop();

  // 3) Fail-open when no commit function is available -> host menu opens natively
  const fxNoCommit = buildCardFixture({ hasCommitFn: false });
  const obs2 = upstreamClient.installAntigravityObserver({
    document: fxNoCommit.env.doc,
    window: fxNoCommit.env.win,
    MutationObserver: fxNoCommit.env.win.MutationObserver,
  });
  fxNoCommit.trig.click();
  assert.equal(fxNoCommit.env.doc.querySelector('.ces-eff-card'), null, 'Missing commit function must fail open');
  assert.equal(fxNoCommit.state.nativeTrigClicks, 1);
  assert.equal(fxNoCommit.state.isOpen, true);
  obs2.stop();

  // 4) Internal exception inside card closes card and falls back to opening host menu
  const fxErr = buildCardFixture();
  const obs3 = upstreamClient.installAntigravityObserver({
    document: fxErr.env.doc,
    window: fxErr.env.win,
    MutationObserver: fxErr.env.win.MutationObserver,
  });
  fxErr.trig.click();
  const card = fxErr.env.doc.querySelector('.ces-eff-card');
  assert.ok(card);
  // Corrupt trackEl.style.setProperty to trigger an internal card exception during next render
  const track = card.querySelector('.ces-seg-group');
  track.style.setProperty = () => { throw new Error('simulated card render error'); };
  card.querySelectorAll('.ces-seg-btn')[0].click();
  assert.equal(fxErr.env.doc.querySelector('.ces-eff-card'), null, 'Internal card exception must close card');
  assert.equal(fxErr.state.isOpen, true, 'Internal card exception must fall back to opening host menu');
  obs3.stop();
});

test('Effort Card segments match model committable tiers, drag-release commits once, Auto toggle remembers manual tier, Reset uses host default, and fixed/off/Orchestrator states render faithfully', () => {
  const fx = buildCardFixture({ initialModel: 'opusHigh' });
  const obs = upstreamClient.installAntigravityObserver({
    document: fx.env.doc,
    window: fx.env.win,
    MutationObserver: fx.env.win.MutationObserver,
  });

  // 1) Opus 5.5: supports auto + [low, medium, high, max] (4 segments, no auto/off/fixed in track)
  fx.trig.click();
  const card = fx.env.doc.querySelector('.ces-eff-card');
  const autoBtn = card.querySelector('[data-ces-part="card-auto"]');
  const resetBtn = card.querySelector('[data-ces-part="card-reset"]');
  const lvEl = card.querySelector('.ces-eff-lv');
  const hintEl = card.querySelector('.ces-eff-hint');
  const track = card.querySelector('.ces-seg-group');
  const thumb = card.querySelector('.ces-seg-thumb');

  assert.deepEqual(card.querySelectorAll('.ces-seg-btn').map((b) => b.textContent), ['低', '中', '高', '极高']);
  assert.equal(lvEl.textContent, '高');
  assert.equal(autoBtn.disabled, false);
  assert.equal(autoBtn.getAttribute('aria-pressed'), 'false');
  assert.equal(resetBtn.disabled, true, 'Already at host default (high) -> reset button must be disabled');
  assert.equal(hintEl.hidden, true, 'Hint row must be hidden when not needed');
  assert.equal(thumb.classList.contains('is-sweeping'), false, 'Opening card must not sweep');

  // 2) Drag across track: 0 commits during pointermove, 1 commit on pointerup, card stays open, sweeps once
  track._rect = { left: 10, top: 20, right: 238, bottom: 50, width: 228, height: 30 };
  fx.state.commits.length = 0;
  track.dispatchEvent({ type: 'pointerdown', button: 0, pointerId: 1, clientX: 150, bubbles: true });
  track.dispatchEvent({ type: 'pointermove', pointerId: 1, clientX: 90, bubbles: true });
  track.dispatchEvent({ type: 'pointermove', pointerId: 1, clientX: 35, bubbles: true });
  assert.equal(fx.state.commits.length, 0, 'Drag pointermove must perform 0 commits');
  assert.equal(track.classList.contains('is-dragging'), true);
  assert.equal(lvEl.textContent, '低', 'Drag preview must live-update title');
  track.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: 35, bubbles: true });
  assert.equal(track.classList.contains('is-dragging'), false);
  assert.equal(fx.state.commits.length, 1, 'Drag release must commit exactly once');
  assert.equal(fx.state.commits[0].label, 'Claude Opus 5.5 (Low)');
  assert.equal(thumb.classList.contains('is-sweeping'), true, 'Drag release tier change must sweep');
  assert.ok(fx.env.doc.querySelector('.ces-eff-card'), 'Drag release must keep card open');
  assert.equal(resetBtn.disabled, false, 'Moved away from host default -> reset button must enable');

  // 3) Reset button restores host default (High) in 1 commit and disables itself again
  fx.state.commits.length = 0;
  resetBtn.click();
  assert.equal(fx.state.commits.length, 1);
  assert.equal(fx.state.commits[0].label, 'Claude Opus 5.5 (High)');
  assert.equal(resetBtn.disabled, true, 'After reset to default, reset button must disable');

  // 4) Auto button enters auto (remembers previous manual tier = low), hides thumb, shows hint; second click restores remembered manual tier
  card.querySelectorAll('.ces-seg-btn')[0].click(); // switch to low
  assert.equal(fx.state.selectedModel.label, 'Claude Opus 5.5 (Low)');
  fx.state.commits.length = 0;
  autoBtn.click();
  assert.equal(fx.state.commits.length, 1);
  assert.equal(fx.state.commits[0].label, 'Claude Opus 5.5 (Auto)');
  assert.equal(autoBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(lvEl.textContent, '自动');
  assert.equal(thumb.hidden, true, 'Auto state must hide thumb');
  assert.equal(hintEl.hidden, false);
  assert.equal(hintEl.textContent, '由模型自己决定，点滑轨可改成手动');

  // Click ⚡ again -> returns to remembered manual tier ('low')
  fx.state.commits.length = 0;
  autoBtn.click();
  assert.equal(fx.state.commits.length, 1);
  assert.equal(fx.state.commits[0].label, 'Claude Opus 5.5 (Low)', 'Exiting Auto must return to remembered manual tier');
  assert.equal(autoBtn.getAttribute('aria-pressed'), 'false');
  assert.equal(thumb.hidden, false);
  assert.equal(hintEl.hidden, true);

  // Enter Auto again, then click segment on track -> exits Auto and selects clicked tier ('max')
  autoBtn.click();
  assert.equal(fx.state.selectedModel.label, 'Claude Opus 5.5 (Auto)');
  fx.state.commits.length = 0;
  card.querySelectorAll('.ces-seg-btn')[3].click();
  assert.equal(fx.state.commits.length, 1);
  assert.equal(fx.state.commits[0].label, 'Claude Opus 5.5 (Max)');
  assert.equal(autoBtn.getAttribute('aria-pressed'), 'false');
  assert.equal(thumb.hidden, false);

  // Enter Auto on fresh observer with NO remembered manual tier -> exiting Auto falls back to host default ('high')
  obs.stop();
  fx.state.selectedModel = fx.OPT.opusAuto;
  const obsFresh = upstreamClient.installAntigravityObserver({
    document: fx.env.doc,
    window: fx.env.win,
    MutationObserver: fx.env.win.MutationObserver,
  });
  fx.trig.click();
  const cFresh = fx.env.doc.querySelector('.ces-eff-card');
  fx.state.commits.length = 0;
  cFresh.querySelector('[data-ces-part="card-auto"]').click();
  assert.equal(fx.state.commits.length, 1);
  assert.equal(fx.state.commits[0].label, 'Claude Opus 5.5 (High)', 'Exiting Auto with no remembered tier must fall back to host default');

  // 5) Model with 5 committable tiers (minimal/low/medium/high/xhigh, plus off excluded from track) & no auto
  fx.state.selectedModel = fx.OPT.neonMin;
  obsFresh.rescan();
  assert.deepEqual(cFresh.querySelectorAll('.ces-seg-btn').map((b) => b.textContent), ['最低', '低', '中', '高', '超高']);
  assert.equal(cFresh.querySelector('.ces-eff-lv').textContent, '最低');
  assert.equal(cFresh.querySelector('[data-ces-part="card-auto"]').disabled, true);
  assert.equal(cFresh.querySelector('[data-ces-part="card-reset"]').disabled, false); // default is high

  // Out-of-track active tier (Off) shows "关闭" and hides thumb
  fx.state.selectedModel = fx.OPT.neonOff;
  obsFresh.rescan();
  assert.equal(cFresh.querySelector('.ces-eff-lv').textContent, '关闭');
  assert.equal(cFresh.querySelector('.ces-seg-thumb').hidden, true);
  assert.equal(cFresh.querySelector('.ces-eff-hint').hidden, true);

  // Model with no host default disables reset button
  fx.state.selectedModel = fx.OPT.noDefLow;
  obsFresh.rescan();
  assert.equal(cFresh.querySelector('[data-ces-part="card-reset"]').disabled, true, 'Missing host default must disable reset button');

  // 6) Fixed-only model shows 1 disabled "固定" segment + fixed hint; single-manual-tier (GPT-OSS 120B (Medium)) shows real tier ("中") selected
  fx.state.selectedModel = fx.OPT.fixedOnly;
  obsFresh.rescan();
  const fBtns = cFresh.querySelectorAll('.ces-seg-btn');
  assert.equal(fBtns.length, 1);
  assert.equal(fBtns[0].textContent, '固定');
  assert.equal(fBtns[0].disabled, true);
  assert.equal(cFresh.querySelector('.ces-eff-lv').textContent, '固定');
  assert.equal(cFresh.querySelector('.ces-eff-lv').getAttribute('data-fixed'), 'true');
  assert.equal(cFresh.querySelector('.ces-eff-hint').textContent, '这个模型的强度是固定的');
  assert.equal(cFresh.querySelector('.ces-seg-thumb').hidden, true);

  fx.state.selectedModel = fx.OPT.gptSingle;
  obsFresh.rescan();
  const sBtns = cFresh.querySelectorAll('.ces-seg-btn');
  assert.equal(sBtns.length, 1);
  assert.equal(sBtns[0].textContent, '中');
  assert.equal(sBtns[0].disabled, false);
  assert.equal(sBtns[0].getAttribute('aria-checked'), 'true');
  assert.equal(sBtns[0].getAttribute('data-active'), 'true');
  assert.equal(cFresh.querySelector('.ces-eff-lv').textContent, '中');
  assert.equal(cFresh.querySelector('.ces-eff-lv').hasAttribute('data-fixed'), false);
  assert.equal(cFresh.querySelector('.ces-eff-hint').hidden, true);
  assert.equal(cFresh.querySelector('.ces-seg-thumb').hidden, false);

  // 7) Orchestrator card (tunable -> shows "Orchestrator · Claude Opus 5.5" & uses orchPick.select; non-tunable -> disabled)
  fx.state.selectedModel = fx.OPT.orch;
  fx.state.orchPickModel = fx.OPT.opusMed.value;
  obsFresh.rescan();
  assert.equal(cFresh.querySelector('[data-ces-part="card-model-name"]').textContent, 'Orchestrator · Claude Opus 5.5');
  assert.deepEqual(cFresh.querySelectorAll('.ces-seg-btn').map((b) => b.textContent), ['低', '中', '高', '极高']);
  assert.equal(cFresh.querySelector('[data-ces-part="card-reset"]').disabled, false, 'Orchestrator default is High (orchDef)');
  fx.state.orchCommits.length = 0;
  cFresh.querySelector('[data-ces-part="card-reset"]').click();
  assert.deepEqual(fx.state.orchCommits, [0], 'Resetting Orchestrator to orchDef invokes orchPick.select(0)');

  // Non-tunable Orchestrator planner (Gemini Auto) disables group
  fx.state.orchPickModel = fx.OPT.orchAutoSingle.value;
  obsFresh.rescan();
  assert.equal(cFresh.querySelector('[data-ces-part="card-model-name"]').textContent, 'Orchestrator · Gemini Auto');
  assert.equal(cFresh.querySelector('.ces-seg-group').getAttribute('aria-disabled'), 'true');
  assert.equal(cFresh.querySelectorAll('.ces-seg-btn')[0].disabled, true);
  obsFresh.stop();
});

test('Model link opens host menu (setIsOpen & bypass click fallback), menu has heading + no segmented section, carry-over reopens card while fail-open does not, and blur/outside/conversation switch close card', () => {
  // 1) Normal path: model link -> setIsOpen(true), menu hides redundant host "Model" heading and has 0 .ces-ag-section
  const fx = buildCardFixture({ initialModel: 'opusMax' });
  const obs = upstreamClient.installAntigravityObserver({
    document: fx.env.doc,
    window: fx.env.win,
    MutationObserver: fx.env.win.MutationObserver,
  });

  fx.trig.click();
  const card = fx.env.doc.querySelector('.ces-eff-card');
  assert.ok(card);
  card.querySelector('.ces-eff-model-link').click();
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null);
  assert.equal(fx.state.isOpen, true);
  obs.rescan();
  assert.equal(fx.panel.querySelector('.ces-ag-section'), null, 'Host menu must not contain .ces-ag-section');
  assert.equal(fx.panel.querySelectorAll('.ces-seg-btn').length, 0, 'Host menu must contain 0 .ces-seg-btn');
  assert.equal(fx.panel.querySelector('.ces-menu-heading').textContent, '选择模型');
  assert.equal(fx.hostHeading.getAttribute('data-ag-ui-host-heading-hidden'), '1', 'Redundant host "Model" heading must be hidden');

  // 2) Click normal model row -> carry-over single commit + closes menu + reopens card with new model & effort
  fx.state.commits.length = 0;
  fx.neonRow.click();
  assert.equal(fx.state.commits.length, 1);
  assert.equal(fx.state.commits[0].label, 'Gemini 4 Neon (XHigh)');
  assert.equal(fx.state.isOpen, false);
  const reopened = fx.env.doc.querySelector('.ces-eff-card');
  assert.ok(reopened, 'Successful normal model switch must reopen Effort Card');
  assert.equal(reopened.querySelector('[data-ces-part="card-model-name"]').textContent, 'Gemini 4 Neon');
  assert.equal(reopened.querySelector('.ces-eff-lv').textContent, '超高');
  // Unmounting panel must restore hostHeading attribute
  obs.rescan();
  assert.equal(fx.hostHeading.hasAttribute('data-ag-ui-host-heading-hidden'), false);

  // 3) Fail-open native path (fixed-only row) must NOT reopen Effort Card
  reopened.querySelector('.ces-eff-model-link').click();
  obs.rescan();
  fx.fixedRow.click();
  assert.equal(fx.state.selectedModel, fx.OPT.fixedOnly);
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null, 'Fail-open native model click must NOT reopen Effort Card');

  // 4) Close on outside click (focus returns to trigger), window blur, and conversation switch
  fx.state.selectedModel = fx.OPT.opusHigh;
  fx.trig.click();
  assert.ok(fx.env.doc.querySelector('.ces-eff-card'));
  const outside = new fx.env.MiniEl('div', {}, 'outside');
  fx.env.body.appendChild(outside);
  outside.click();
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null, 'Outside click must close card');
  assert.equal(fx.env.doc.activeElement, fx.trig, 'Outside click close must restore focus to trigger');

  fx.trig.click();
  assert.ok(fx.env.doc.querySelector('.ces-eff-card'));
  fx.env.win.dispatchEvent({ type: 'blur' });
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null, 'Window blur must close card');

  fx.trig.click();
  assert.ok(fx.env.doc.querySelector('.ces-eff-card'));
  fx.state.conversationId = 'conv-2';
  obs.rescan();
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null, 'Conversation switch must close card');
  obs.stop();

  // 5) B4: Without setIsOpen, trigger does NOT intercept (Base UI pointerdown-only host runs natively)
  const fxNoOpen = buildCardFixture({ hasSetIsOpen: false });
  let pointerDownHostOpens = 0;
  fxNoOpen.trig.addEventListener('pointerdown', () => {
    pointerDownHostOpens += 1;
    fxNoOpen.setMenuOpen(true);
  });
  const obsNoOpen = upstreamClient.installAntigravityObserver({
    document: fxNoOpen.env.doc,
    window: fxNoOpen.env.win,
    MutationObserver: fxNoOpen.env.win.MutationObserver,
  });
  const pdNoOpen = { type: 'pointerdown', button: 0, bubbles: true, cancelable: true };
  fxNoOpen.trig.dispatchEvent(pdNoOpen);
  assert.equal(pdNoOpen.defaultPrevented, false, 'Without setIsOpen, pointerdown must not be prevented');
  assert.equal(pointerDownHostOpens, 1, 'Pointerdown-only host without setIsOpen must open natively');
  assert.equal(fxNoOpen.env.doc.querySelector('.ces-eff-card'), null, 'Without setIsOpen, Effort Card must not mount');
  assert.equal(fxNoOpen.state.isOpen, true);
  obsNoOpen.stop();

  // 6) Redlines: zero innerHTML in upstream-client.js & effort-core.js, style.css ASCII / 0 :has() / LF / 0 BOM / Ch1 < 450KB
  for (const rel of ['vendor/effort-slider/upstream-client.js', 'vendor/effort-slider/effort-core.js']) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.equal(/\.innerHTML\b/.test(src), false, `${rel} must contain zero .innerHTML usage`);
  }
  const ch1Bytes = Buffer.byteLength(cdp.buildInjectExpression(cdp.DEFAULT_CONFIG), 'utf8');
  assert.ok(ch1Bytes < 450_000, `Ch1 bundle must stay < 450,000 B, got ${ch1Bytes}`);
});

test('Chromium E2E: Effort Card dark/light computed styles, pointer drag-release single commit, Escape/outside focus restore, idle 0 rAF, and prefers-reduced-motion', async (t) => {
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

  const evalScript = `(async () => {
    window.__agCodexEffortSliderDisableAutoBoot = true;
    const style = document.createElement('style');
    style.textContent = ${JSON.stringify(css)};
    document.head.appendChild(style);

    const html = document.documentElement;
    html.setAttribute('data-ag-cs-style', '1');
    html.setAttribute('data-ag-cs-palette', 'obsidian');
    html.setAttribute('data-ag-cs-theme', 'dark');
    html.setAttribute('data-ag-cs-model-camp', 'claude');
    html.setAttribute('data-ag-cs-lang', 'zh-CN');

    (0, eval)(${JSON.stringify(effortCoreSrc)});
    (0, eval)(${JSON.stringify(upstreamClientSrc)});

    let rafCalls = 0;
    const origRaf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => { rafCalls += 1; return origRaf(cb); };

    const OPT = {
      opusAuto: { label: 'Claude Opus 5.5 (Auto)', modelId: 'opus-auto', value: 20 },
      opusLow: { label: 'Claude Opus 5.5 (Low)', modelId: 'opus-low', value: 21 },
      opusMed: { label: 'Claude Opus 5.5 (Medium)', modelId: 'opus-med', value: 22 },
      opusHigh: { label: 'Claude Opus 5.5 (High)', modelId: 'opus-high', value: 23, isDefault: true },
      opusMax: { label: 'Claude Opus 5.5 (Max)', modelId: 'opus-max', value: 24 },
    };
    const effortIndex = new Map([
      ['Claude Opus 5.5', new Map([['auto', OPT.opusAuto], ['low', OPT.opusLow], ['medium', OPT.opusMed], ['high', OPT.opusHigh], ['max', OPT.opusMax]])],
    ]);
    const modelOptions = Object.values(OPT);
    let selectedModel = OPT.opusHigh;
    const commits = [];

    const fiber = {
      memoizedProps: {
        value: {
          effortIndex,
          groups: [{ baseName: 'Claude Opus 5.5', defaultEffort: 'high' }],
          modelOptions,
          get selectedModel() { return selectedModel; },
        },
      },
      return: {
        memoizedProps: {
          modelOptions,
          get selectedModel() { return selectedModel; },
          open: false,
          setIsOpen() {},
          setSelectedModel(o) { selectedModel = o; },
        },
        return: {
          memoizedProps: { conversationId: 'conv-chrome', placement: 'top-start' },
          return: {
            memoizedProps: {
              value: {
                setModelConfigByLabelForConversation(label, cid, keepOpen) {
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

    const trig = document.createElement('button');
    trig.type = 'button';
    trig.setAttribute('data-testid', 'model-selector-trigger');
    trig.style.position = 'fixed';
    trig.style.left = '60px';
    trig.style.bottom = '60px';
    trig.style.height = '28px';
    trig.textContent = 'Claude Opus 5.5 High';
    trig.__reactFiber$c = fiber;
    document.body.appendChild(trig);

    const outside = document.createElement('div');
    outside.style.position = 'fixed';
    outside.style.top = '10px';
    outside.style.right = '10px';
    outside.style.width = '40px';
    outside.style.height = '40px';
    document.body.appendChild(outside);

    const obs = window.AntigravityCodexEffortSlider.installAntigravityObserver({ document, window });
    trig.click();

    const card = document.querySelector('.ces-eff-card');
    const lv = card.querySelector('.ces-eff-lv');
    const modelLink = card.querySelector('.ces-eff-model-link');
    const autoBtn = card.querySelector('[data-ces-part="card-auto"]');
    const track = card.querySelector('.ces-seg-group');
    const thumb = card.querySelector('.ces-seg-thumb');
    const segBtn = card.querySelector('.ces-seg-btn');

    const readThemeStyles = (theme) => {
      html.setAttribute('data-ag-cs-theme', theme);
      const csCard = getComputedStyle(card);
      const csLv = getComputedStyle(lv);
      const csLink = getComputedStyle(modelLink);
      const csIcon = getComputedStyle(autoBtn);
      const csSeg = getComputedStyle(segBtn);
      const csThumb = getComputedStyle(thumb);
      const cRect = card.getBoundingClientRect();
      const tRect = trig.getBoundingClientRect();
      return {
        width: Math.round(cRect.width),
        radius: csCard.borderTopLeftRadius,
        bg: csCard.backgroundColor,
        shadow: csCard.boxShadow,
        padding: csCard.padding,
        gap: csCard.rowGap,
        aboveTrigger: cRect.bottom <= tRect.top,
        lvFontSize: csLv.fontSize,
        lvFontWeight: csLv.fontWeight,
        lvColor: csLv.color,
        linkFontSize: csLink.fontSize,
        iconW: Math.round(parseFloat(csIcon.width)),
        iconH: Math.round(parseFloat(csIcon.height)),
        iconRadius: csIcon.borderTopLeftRadius,
        segHeight: Math.round(parseFloat(csSeg.height)),
        segFontSize: csSeg.fontSize,
        thumbBg: csThumb.backgroundColor,
        animName: csCard.animationName,
      };
    };

    const dark = readThemeStyles('dark');
    const light = readThemeStyles('light');
    html.setAttribute('data-ag-cs-theme', 'dark');

    await new Promise((r) => setTimeout(r, 100));
    const idleRafCount = rafCalls;

    // Real pointer drag from high (index 2) to low (index 0) -> 0 commits during move, 1 commit on pointerup
    const tr = track.getBoundingClientRect();
    const startX = tr.left + tr.width * 0.65;
    const midX = tr.left + tr.width * 0.35;
    const endX = tr.left + tr.width * 0.12;
    commits.length = 0;
    track.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerId: 1, clientX: startX, clientY: tr.top + 14 }));
    track.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: 1, clientX: midX, clientY: tr.top + 14 }));
    track.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: 1, clientX: endX, clientY: tr.top + 14 }));
    const commitsMidDrag = commits.length;
    track.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 1, clientX: endX, clientY: tr.top + 14 }));
    const commitsAfterDragUp = commits.slice();
    const lvAfterDrag = lv.textContent;

    // Outside click (pointerdown + mousedown + click sequence) closes card & restores focus to trigger
    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
    outside.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    outside.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    const closedByOutside = !document.querySelector('.ces-eff-card');
    const focusAfterOutside = document.activeElement === trig;

    // Reopen & Escape closes card & restores focus to trigger
    trig.click();
    document.querySelector('.ces-eff-card .ces-seg-btn').focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    const closedByEsc = !document.querySelector('.ces-eff-card');
    const focusAfterEsc = document.activeElement === trig;

    // Reopen for CDP prefers-reduced-motion check
    window.__cardTest = { trig, obs };

    return {
      dark,
      light,
      idleRafCount,
      commitsMidDrag,
      commitsAfterDragUp,
      lvAfterDrag,
      closedByOutside,
      focusAfterOutside,
      closedByEsc,
      focusAfterEsc,
    };
  })()`;

  const res = await runInHeadlessChromium(evalScript, chromeBin, {
    onCdp: async (send, evalVal) => {
      await send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
      });
      const reducedEval = await send('Runtime.evaluate', {
        expression: `(() => {
          window.__cardTest.trig.click();
          const card = document.querySelector('.ces-eff-card');
          const thumb = card.querySelector('.ces-seg-thumb');
          const btns = card.querySelectorAll('.ces-seg-btn');
          const cardAnim = getComputedStyle(card).animationName;
          const thumbTrans = getComputedStyle(thumb).transitionDuration;
          btns[3].click();
          const sweeping = thumb.classList.contains('is-sweeping');
          const shadow = getComputedStyle(thumb).boxShadow;
          return { cardAnim, thumbTrans, sweeping, shadow };
        })()`,
        returnByValue: true,
      });
      await send('Emulation.setEmulatedMedia', { features: [] });
      return { ...evalVal, reduced: reducedEval.result?.value };
    },
  });

  // Dark & light geometry + token checks
  assert.equal(res.dark.width, 248);
  assert.equal(res.dark.radius, '16px');
  assert.deepEqual(toRgb(res.dark.bg), [28, 28, 33], 'Dark card bg must use --ag-ui-surface-2 (#1C1C21)');
  assert.deepEqual(toRgb(res.light.bg), [255, 255, 255], 'Light card bg must use --ag-ui-surface-2 (#FFFFFF)');
  assert.ok(res.dark.shadow.includes('0.5'), `Dark card shadow must match --ag-ui-shadow-card, got ${res.dark.shadow}`);
  assert.ok(res.light.shadow.includes('0.14'), `Light card shadow must match --ag-ui-shadow-card, got ${res.light.shadow}`);
  assert.equal(res.dark.padding, '8px 10px 10px');
  assert.equal(res.dark.gap, '8px');
  assert.equal(res.dark.aboveTrigger, true, 'Card must anchor above model trigger');
  assert.equal(res.dark.lvFontSize, '14px');
  assert.equal(res.dark.lvFontWeight, '550');
  assert.deepEqual(toRgb(res.dark.lvColor), [224, 138, 95], 'Level title must use Claude dark --ag-ui-accent (#E08A5F)');
  assert.deepEqual(toRgb(res.light.lvColor), [194, 96, 58], 'Level title must use Claude light --ag-ui-accent (#C2603A)');
  assert.equal(res.dark.linkFontSize, '12px');
  assert.equal(res.dark.iconW, 24);
  assert.equal(res.dark.iconH, 24);
  assert.equal(res.dark.iconRadius, '7px');
  assert.equal(res.dark.segHeight, 26);
  assert.equal(res.dark.segFontSize, '12px');
  assert.equal(res.dark.animName, 'ces-card-in');
  assert.deepEqual(toRgb(res.light.thumbBg), [255, 255, 255]);
  assert.ok(Math.abs(toAlpha(res.dark.thumbBg) - 0.12) < 0.01);

  // Idle 0 rAF, drag single commit, focus restoration
  assert.equal(res.idleRafCount, 0, 'Effort Card must schedule 0 idle rAF calls');
  assert.equal(res.commitsMidDrag, 0, 'Pointer drag move must emit 0 commits');
  assert.equal(res.commitsAfterDragUp.length, 1, 'Pointer drag release must commit once');
  assert.equal(res.commitsAfterDragUp[0].label, 'Claude Opus 5.5 (Low)');
  assert.equal(res.lvAfterDrag, '低');
  assert.equal(res.closedByOutside, true);
  assert.equal(res.focusAfterOutside, true, 'Outside click close must restore focus to trigger');
  assert.equal(res.closedByEsc, true);
  assert.equal(res.focusAfterEsc, true, 'Escape close must restore focus to trigger');

  // Reduced motion
  assert.equal(res.reduced.cardAnim, 'none', 'prefers-reduced-motion must disable card pop-in animation');
  assert.equal(res.reduced.thumbTrans, '0s', 'prefers-reduced-motion must disable thumb transition');
  assert.equal(res.reduced.sweeping, false, 'prefers-reduced-motion must suppress sweep');
  assert.ok(res.reduced.shadow && res.reduced.shadow !== 'none', 'prefers-reduced-motion must preserve static glow');
});

test('B1: window capture intercepts sync & delayed triggers ahead of ancestor capture for pointer/mouse/click/Enter/Space, passes Cmd+/ and failed gates untouched', () => {
  const fx = buildCardFixture();
  const ancestorLog = [];
  const hostLog = [];
  const rootWrap = new fx.env.MiniEl('div', { id: 'root' });
  fx.trig.remove();
  rootWrap.appendChild(fx.trig);
  fx.env.body.appendChild(rootWrap);

  for (const evType of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'keydown', 'keyup']) {
    rootWrap.addEventListener(evType, (e) => ancestorLog.push(`${evType}:${e.key || ''}`), true);
    fx.trig.addEventListener(evType, (e) => hostLog.push(`${evType}:${e.key || ''}`), false);
  }

  const obs = upstreamClient.installAntigravityObserver({
    document: fx.env.doc,
    window: fx.env.win,
    MutationObserver: fx.env.win.MutationObserver,
  });

  // 1) Sync-mounted trigger: full pointer gesture swallowed at window capture -> 0 events reach ancestor capture or host
  const gesture = [
    { type: 'pointerdown', button: 0, bubbles: true, cancelable: true },
    { type: 'mousedown', button: 0, bubbles: true, cancelable: true },
    { type: 'pointerup', button: 0, bubbles: true, cancelable: true },
    { type: 'mouseup', button: 0, bubbles: true, cancelable: true },
    { type: 'click', button: 0, bubbles: true, cancelable: true },
  ];
  for (const ev of gesture) fx.trig.dispatchEvent(ev);
  assert.ok(fx.env.doc.querySelector('.ces-eff-card'), 'Sync trigger gesture must open Effort Card');
  assert.equal(gesture.every((e) => e.defaultPrevented), true, 'Every event in intercepted gesture must be defaultPrevented');
  assert.deepEqual(ancestorLog, [], 'Ancestor capture listeners must receive 0 events when gate passes');
  assert.deepEqual(hostLog, [], 'Host bubble listeners must receive 0 events when gate passes');

  // Re-trigger via pointerdown + click closes card without leaking any event
  for (const ev of [
    { type: 'pointerdown', button: 0, bubbles: true, cancelable: true },
    { type: 'click', button: 0, bubbles: true, cancelable: true },
  ]) fx.trig.dispatchEvent(ev);
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null);
  assert.deepEqual(ancestorLog, []);
  assert.deepEqual(hostLog, []);

  // 2) Delayed-mounted trigger (added AFTER observer boot, with NO rescan!) intercepted ahead of ancestor capture
  const delayedTrig = new fx.env.MiniEl('button', { 'data-testid': 'model-selector-trigger' });
  const delayedChild = new fx.env.MiniEl('span', { class: 'min-w-0' }, 'Claude Opus 5.5');
  delayedTrig.appendChild(delayedChild);
  delayedTrig.__reactFiber$card = fx.makeFiber();
  const delayedHostLog = [];
  for (const evType of ['pointerdown', 'click', 'keydown', 'keyup']) {
    delayedTrig.addEventListener(evType, (e) => delayedHostLog.push(evType), false);
  }
  fx.trig.remove();
  rootWrap.appendChild(delayedTrig);

  const dPd = { type: 'pointerdown', button: 0, bubbles: true, cancelable: true };
  const dCk = { type: 'click', button: 0, bubbles: true, cancelable: true };
  delayedChild.dispatchEvent(dPd);
  delayedChild.dispatchEvent(dCk);
  assert.ok(fx.env.doc.querySelector('.ces-eff-card'), 'Delayed-mounted trigger must open Effort Card without rescan');
  assert.equal(dPd.defaultPrevented, true);
  assert.equal(dCk.defaultPrevented, true);
  assert.deepEqual(ancestorLog, [], 'Delayed trigger must still beat ancestor capture listeners');
  assert.deepEqual(delayedHostLog, []);
  fx.env.body.dispatchEvent({ type: 'keydown', key: 'Escape', bubbles: true, cancelable: true });
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null);

  // 3) Enter & Space (keydown + keyup): both swallowed cleanly; Cmd+/ passes through untouched
  for (const key of ['Enter', ' ']) {
    const kd = { type: 'keydown', key, bubbles: true, cancelable: true };
    const ku = { type: 'keyup', key, bubbles: true, cancelable: true };
    delayedTrig.dispatchEvent(kd);
    assert.ok(fx.env.doc.querySelector('.ces-eff-card'), `${JSON.stringify(key)} keydown must open Effort Card`);
    // keyup may fire on the newly focused card button or on trigger
    const targetAfterFocus = fx.env.doc.activeElement || delayedTrig;
    targetAfterFocus.dispatchEvent(ku);
    assert.equal(kd.defaultPrevented, true);
    assert.equal(ku.defaultPrevented, true);
    assert.deepEqual(ancestorLog, []);
    assert.deepEqual(delayedHostLog, []);
    fx.env.body.dispatchEvent({ type: 'keydown', key: 'Escape', bubbles: true, cancelable: true });
    assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null);
  }

  let cmdSlashReachedRoot = 0;
  rootWrap.addEventListener('keydown', (e) => {
    if (e.metaKey && e.key === '/') cmdSlashReachedRoot += 1;
  }, false);
  const cmdSlash = { type: 'keydown', key: '/', metaKey: true, bubbles: true, cancelable: true };
  delayedTrig.dispatchEvent(cmdSlash);
  assert.equal(cmdSlash.defaultPrevented, false, 'Cmd+/ must not be prevented');
  assert.equal(cmdSlashReachedRoot, 1, 'Cmd+/ must reach host shortcut handler');

  // 4) Failed gate (Fiber removed): ZERO events prevented/stopped; ancestor capture & host receive everything
  delayedHostLog.length = 0;
  ancestorLog.length = 0;
  delayedTrig.__reactFiber$card = null;
  const failPd = { type: 'pointerdown', button: 0, bubbles: true, cancelable: true };
  const failCk = { type: 'click', button: 0, bubbles: true, cancelable: true };
  delayedTrig.dispatchEvent(failPd);
  delayedTrig.dispatchEvent(failCk);
  assert.equal(failPd.defaultPrevented, false);
  assert.equal(failCk.defaultPrevented, false);
  assert.deepEqual(delayedHostLog, ['pointerdown', 'click']);
  assert.equal(ancestorLog.filter((s) => s.startsWith('pointerdown:') || s.startsWith('click:')).length, 2);
  obs.stop();
});

test('B2: card creation error and first-frame render error fall back to setIsOpen(true) strictly once with host menu visible', () => {
  // 1) Throw during card DOM creation across full pointerdown..click gesture -> setIsOpen(true) called strictly ONCE
  const fxCreate = buildCardFixture();
  const obs1 = upstreamClient.installAntigravityObserver({
    document: fxCreate.env.doc,
    window: fxCreate.env.win,
    MutationObserver: fxCreate.env.win.MutationObserver,
  });
  const origCreate = fxCreate.env.doc.createElement;
  let createCalls = 0;
  fxCreate.env.doc.createElement = (tag) => {
    createCalls += 1;
    if (createCalls === 2) throw new Error('card creation boom');
    return origCreate(tag);
  };
  for (const ev of [
    { type: 'pointerdown', button: 0, bubbles: true, cancelable: true },
    { type: 'mousedown', button: 0, bubbles: true, cancelable: true },
    { type: 'pointerup', button: 0, bubbles: true, cancelable: true },
    { type: 'mouseup', button: 0, bubbles: true, cancelable: true },
    { type: 'click', button: 0, bubbles: true, cancelable: true },
  ]) {
    fxCreate.trig.dispatchEvent(ev);
  }
  assert.equal(fxCreate.env.doc.querySelector('.ces-eff-card'), null);
  assert.deepEqual(fxCreate.state.setIsOpenCalls, [true], 'Creation throw must invoke setIsOpen(true) strictly once');
  assert.equal(fxCreate.state.nativeTrigClicks, 0, 'Must never dispatch synthetic trigger click after setIsOpen fallback');
  assert.equal(fxCreate.state.isOpen, true);
  assert.equal(fxCreate.panel.isConnected, true, 'Host menu must be visible after fallback');
  obs1.stop();

  // 2) Throw during first-frame render inside _openEffortCard -> setIsOpen(true) called strictly ONCE
  const fxRender = buildCardFixture();
  const obs2 = upstreamClient.installAntigravityObserver({
    document: fxRender.env.doc,
    window: fxRender.env.win,
    MutationObserver: fxRender.env.win.MutationObserver,
  });
  const origCreate2 = fxRender.env.doc.createElement;
  fxRender.env.doc.createElement = (tag) => {
    const el = origCreate2(tag);
    const origSetAttr = el.setAttribute.bind(el);
    el.setAttribute = (k, v) => {
      if (k === 'data-ces-part' && v === 'seg-group') {
        el.style.setProperty = () => { throw new Error('first-frame render boom'); };
      }
      return origSetAttr(k, v);
    };
    return el;
  };
  fxRender.trig.dispatchEvent({ type: 'keydown', key: 'Enter', bubbles: true, cancelable: true });
  fxRender.trig.dispatchEvent({ type: 'keyup', key: 'Enter', bubbles: true, cancelable: true });
  assert.equal(fxRender.env.doc.querySelector('.ces-eff-card'), null);
  assert.deepEqual(fxRender.state.setIsOpenCalls, [true], 'First-frame render throw must invoke setIsOpen(true) strictly once');
  assert.equal(fxRender.state.nativeTrigClicks, 0);
  assert.equal(fxRender.state.isOpen, true);
  assert.equal(fxRender.panel.isConnected, true, 'Host menu must be visible after first-frame render fallback');
  obs2.stop();
});

test('B3: runtime commit failure/throw (tier, Orchestrator, Auto, Reset) and Fiber getter throw on model link fail-open while legitimate no-ops stay silent', () => {
  // 1) Normal tier, Auto, Reset commit throws -> close card + open host menu once; clicking active tier is silent no-op
  const fx = buildCardFixture({ initialModel: 'opusHigh' });
  let shouldThrowCommit = false;
  let shouldThrowOrch = false;
  const origMakeFiber = fx.makeFiber;
  const makeThrowingFiber = () => {
    const root = origMakeFiber();
    const gmVal = root.return.return.return.memoizedProps.value;
    const origCommit = gmVal.setModelConfigByLabelForConversation;
    gmVal.setModelConfigByLabelForConversation = (label, cid, keepOpen) => {
      if (shouldThrowCommit) throw new Error('host commit failure');
      return origCommit(label, cid, keepOpen);
    };
    const origOrchSelect = root.memoizedProps.value.orchestratorPick.select;
    root.memoizedProps.value.orchestratorPick.select = (v) => {
      if (shouldThrowOrch) throw new Error('orch commit failure');
      return origOrchSelect(v);
    };
    return root;
  };
  fx.trig.__reactFiber$card = makeThrowingFiber();
  fx.panel.__reactFiber$card = makeThrowingFiber();

  const obs = upstreamClient.installAntigravityObserver({
    document: fx.env.doc,
    window: fx.env.win,
    MutationObserver: fx.env.win.MutationObserver,
  });

  // Legitimate no-op: clicking already-active High tier must NOT close card or call setIsOpen
  fx.trig.click();
  let card = fx.env.doc.querySelector('.ces-eff-card');
  assert.ok(card);
  shouldThrowCommit = true;
  card.querySelectorAll('.ces-seg-btn')[2].click(); // already High
  assert.ok(fx.env.doc.querySelector('.ces-eff-card'), 'Clicking current tier is a legitimate no-op and must keep card open');
  assert.deepEqual(fx.state.setIsOpenCalls, [], 'Legitimate no-op must not trigger fallback');

  // Normal tier commit failure -> closes card & opens host menu once
  card.querySelectorAll('.ces-seg-btn')[0].click(); // Low -> throws
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null, 'Normal tier commit failure must close card');
  assert.deepEqual(fx.state.setIsOpenCalls, [true]);
  assert.equal(fx.state.isOpen, true);
  fx.setMenuOpen(false);
  fx.state.setIsOpenCalls.length = 0;

  // Auto button commit failure -> closes card & opens host menu once
  fx.trig.click();
  card = fx.env.doc.querySelector('.ces-eff-card');
  card.querySelector('[data-ces-part="card-auto"]').click();
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null, 'Auto commit failure must close card');
  assert.deepEqual(fx.state.setIsOpenCalls, [true]);
  fx.setMenuOpen(false);
  fx.state.setIsOpenCalls.length = 0;

  // Reset button commit failure -> closes card & opens host menu once
  shouldThrowCommit = false;
  fx.state.selectedModel = fx.OPT.opusLow;
  fx.trig.click();
  card = fx.env.doc.querySelector('.ces-eff-card');
  shouldThrowCommit = true;
  card.querySelector('[data-ces-part="card-reset"]').click();
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null, 'Reset commit failure must close card');
  assert.deepEqual(fx.state.setIsOpenCalls, [true]);
  fx.setMenuOpen(false);
  fx.state.setIsOpenCalls.length = 0;

  // Orchestrator commit failure -> closes card & opens host menu once
  shouldThrowCommit = false;
  shouldThrowOrch = true;
  fx.state.selectedModel = fx.OPT.orch;
  fx.state.orchPickModel = fx.OPT.opusHigh.value;
  fx.trig.click();
  card = fx.env.doc.querySelector('.ces-eff-card');
  card.querySelectorAll('.ces-seg-btn')[0].click();
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null, 'Orchestrator commit failure must close card');
  assert.deepEqual(fx.state.setIsOpenCalls, [true]);
  fx.setMenuOpen(false);
  fx.state.setIsOpenCalls.length = 0;

  // 2) Clicking model link when Fiber memoizedProps getter throws -> closes card, calls cached setIsOpen(true), 0 uncaught error
  shouldThrowOrch = false;
  fx.state.selectedModel = fx.OPT.opusHigh;
  fx.trig.click();
  card = fx.env.doc.querySelector('.ces-eff-card');
  assert.ok(card);
  const brokenFiber = {
    get memoizedProps() { throw new Error('Fiber getter boom'); },
    return: null,
  };
  fx.trig.__reactFiber$card = brokenFiber;
  assert.doesNotThrow(() => {
    card.querySelector('.ces-eff-model-link').click();
  }, 'Model link click must swallow Fiber getter throw cleanly');
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null, 'Model link Fiber throw must still close card');
  assert.deepEqual(fx.state.setIsOpenCalls, [true], 'Model link Fiber throw must still open host menu via cached setIsOpen');
  assert.equal(fx.state.isOpen, true);
  obs.stop();
});

test('B5: missing effortIndex model fails open to host; single-manual-tier shows real tier selected; explicit fixed shows Fixed', () => {
  // 1) Unknown Model (High) missing from effortIndex & modelOptions -> NOT intercepted (fail-open to host)
  const fxUnk = buildCardFixture();
  fxUnk.state.selectedModel = { label: 'Unknown Model (High)', modelId: 'unknown-high', value: 999 };
  const obsUnk = upstreamClient.installAntigravityObserver({
    document: fxUnk.env.doc,
    window: fxUnk.env.win,
    MutationObserver: fxUnk.env.win.MutationObserver,
  });
  const pdUnk = { type: 'pointerdown', button: 0, bubbles: true, cancelable: true };
  fxUnk.trig.dispatchEvent(pdUnk);
  fxUnk.trig.click();
  assert.equal(pdUnk.defaultPrevented, false, 'Unknown model missing from effortIndex must not be intercepted');
  assert.equal(fxUnk.env.doc.querySelector('.ces-eff-card'), null, 'Unknown model must not open Effort Card');
  assert.equal(fxUnk.state.nativeTrigClicks, 1, 'Unknown model must hand off to host natively');
  assert.equal(fxUnk.state.isOpen, true);

  // Unlisted plain model (also missing from effortIndex & modelOptions) -> also fails open (NOT misclassified as fixed)
  fxUnk.setMenuOpen(false);
  fxUnk.state.selectedModel = { label: 'Unlisted Mystery Model', modelId: 'mystery', value: 998 };
  fxUnk.trig.click();
  assert.equal(fxUnk.env.doc.querySelector('.ces-eff-card'), null, 'Unlisted model must not be treated as fixed');
  assert.equal(fxUnk.state.nativeTrigClicks, 2);
  obsUnk.stop();

  // 2) Known single-manual-tier model (GPT-OSS 120B (Medium)) -> real tier title ("中"), 1 selected segment ("中"), no fixed hint
  const fxSingle = buildCardFixture({ initialModel: 'gptSingle' });
  const obsSingle = upstreamClient.installAntigravityObserver({
    document: fxSingle.env.doc,
    window: fxSingle.env.win,
    MutationObserver: fxSingle.env.win.MutationObserver,
  });
  fxSingle.trig.click();
  const singleCard = fxSingle.env.doc.querySelector('.ces-eff-card');
  assert.ok(singleCard, 'Known single-manual-tier model must open Effort Card');
  assert.equal(singleCard.querySelector('.ces-eff-lv').textContent, '中');
  assert.equal(singleCard.querySelector('.ces-eff-lv').hasAttribute('data-fixed'), false);
  const singleBtns = singleCard.querySelectorAll('.ces-seg-btn');
  assert.equal(singleBtns.length, 1);
  assert.equal(singleBtns[0].textContent, '中');
  assert.equal(singleBtns[0].getAttribute('data-ces-tier'), 'medium');
  assert.equal(singleBtns[0].getAttribute('aria-checked'), 'true');
  assert.equal(singleBtns[0].getAttribute('data-active'), 'true');
  assert.equal(singleBtns[0].disabled, false);
  assert.equal(singleCard.querySelector('.ces-seg-thumb').hidden, false);
  assert.equal(singleCard.querySelector('.ces-eff-hint').hidden, true);
  // Clicking the single active segment is a silent no-op (0 commits, 0 fallback)
  singleBtns[0].click();
  assert.equal(fxSingle.state.commits.length, 0);
  assert.deepEqual(fxSingle.state.setIsOpenCalls, []);
  assert.ok(fxSingle.env.doc.querySelector('.ces-eff-card'));
  obsSingle.stop();
});

test('B6: reopen waits for observable host panel close / animation end, opens strictly once, cancels on conv switch / host reopen / 1.5s timeout, and never reopens on native path', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });

  // 1) Closing animation in progress -> NO card; animation completes -> opens strictly ONCE
  const fx = buildCardFixture({ initialModel: 'opusMax' });
  let runningAnims = [];
  fx.panel.getAnimations = () => runningAnims;
  // Override setIsOpen to simulate async Base UI closing animation (data-ending-style + data-closed + running anim)
  let cardMountCount = 0;
  const origAppend = fx.env.body.appendChild.bind(fx.env.body);
  fx.env.body.appendChild = (ch) => {
    if (ch && ch.classList?.contains('ces-eff-card')) cardMountCount += 1;
    return origAppend(ch);
  };

  let closeBehavior = 'animate';
  const makeAnimFiber = () => {
    const f = fx.makeFiber();
    f.return.memoizedProps.setIsOpen = (next) => {
      fx.state.setIsOpenCalls.push(Boolean(next));
      fx.state.isOpen = Boolean(next);
      if (next) {
        fx.panel.hidden = false;
        fx.panel.removeAttribute('data-closed');
        fx.panel.removeAttribute('data-ending-style');
        fx.panel.setAttribute('data-state', 'open');
        runningAnims = [];
        if (!fx.panel.isConnected) fx.env.body.appendChild(fx.panel);
      } else if (closeBehavior === 'animate') {
        fx.panel.setAttribute('data-closed', '');
        fx.panel.setAttribute('data-ending-style', '');
        fx.panel.setAttribute('data-state', 'closing');
        runningAnims = [{ playState: 'running' }];
      } else if (closeBehavior === 'stuck') {
        // Panel never closes (to test 1.5s timeout)
      }
    };
    return f;
  };
  fx.trig.__reactFiber$card = makeAnimFiber();
  fx.panel.__reactFiber$card = makeAnimFiber();
  fx.env.body.appendChild(fx.panel);
  fx.state.isOpen = true;

  const obs = upstreamClient.installAntigravityObserver({
    document: fx.env.doc,
    window: fx.env.win,
    MutationObserver: fx.env.win.MutationObserver,
  });

  fx.neonRow.click();
  assert.equal(fx.state.commits.length, 1);
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null, 'Must NOT open card while closing animation is running');
  obs.rescan();
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null, 'Rescan during closing animation must still keep card closed');
  assert.equal(cardMountCount, 0);

  // Finish closing animation -> card opens strictly ONCE
  runningAnims = [];
  fx.panel.removeAttribute('data-ending-style');
  fx.panel.setAttribute('data-state', 'closed');
  fx.panel.dispatchEvent({ type: 'animationend', bubbles: true });
  obs.rescan();
  fx.panel.remove();
  obs.rescan();
  assert.equal(cardMountCount, 1, 'Card must reopen strictly ONCE after closing animation ends');
  const card = fx.env.doc.querySelector('.ces-eff-card');
  assert.ok(card);
  assert.equal(card.querySelector('[data-ces-part="card-model-name"]').textContent, 'Gemini 4 Neon');

  // 2) Cancel pending reopen on conversation switch during closing animation
  card.querySelector('.ces-eff-model-link').click();
  obs.rescan();
  cardMountCount = 0;
  fx.opusRow.click();
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null);
  fx.state.conversationId = 'conv-switched';
  obs.rescan();
  runningAnims = [];
  fx.panel.removeAttribute('data-ending-style');
  fx.panel.remove();
  obs.rescan();
  assert.equal(cardMountCount, 0, 'Conversation switch must cancel pending reopen');
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null);

  // 3) Cancel pending reopen when host reopens menu during closing animation
  fx.state.selectedModel = fx.OPT.opusMax;
  fx.panel.hidden = false;
  fx.panel.removeAttribute('data-closed');
  fx.panel.removeAttribute('data-ending-style');
  fx.panel.setAttribute('data-state', 'open');
  fx.env.body.appendChild(fx.panel);
  fx.state.isOpen = true;
  obs.rescan();
  fx.neonRow.click();
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null);
  // Host aborts closing and flips panel back open
  runningAnims = [];
  fx.panel.removeAttribute('data-closed');
  fx.panel.removeAttribute('data-ending-style');
  fx.panel.setAttribute('data-state', 'open');
  fx.state.isOpen = true;
  obs.rescan();
  // Later host closes panel -> must NOT reopen since request was cancelled
  fx.panel.remove();
  obs.rescan();
  assert.equal(cardMountCount, 0, 'Host reopening menu must cancel pending reopen');

  // 4) Cancel pending reopen after 1.5s timeout
  fx.state.selectedModel = fx.OPT.opusMax;
  closeBehavior = 'stuck';
  fx.env.body.appendChild(fx.panel);
  fx.state.isOpen = true;
  obs.rescan();
  fx.neonRow.click();
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null);
  t.mock.timers.tick(1600);
  fx.panel.remove();
  obs.rescan();
  assert.equal(cardMountCount, 0, 'Pending reopen must expire after 1.5s timeout');

  // 5) Fail-open native path (fixed-only row) must NOT reopen even after panel unmounts
  fx.env.body.appendChild(fx.panel);
  fx.state.isOpen = true;
  obs.rescan();
  fx.fixedRow.click();
  fx.panel.remove();
  obs.rescan();
  assert.equal(cardMountCount, 0, 'Native fail-open model click must never reopen card');
  obs.stop();
});

test('M1: focus restores on window refocus after blur, focuses current valid trigger on conversation switch, and stays on clicked outside focusable control', () => {
  const fx = buildCardFixture();
  const obs = upstreamClient.installAntigravityObserver({
    document: fx.env.doc,
    window: fx.env.win,
    MutationObserver: fx.env.win.MutationObserver,
  });

  // 1) Window blur closes card -> refocusing window restores focus to visible trigger
  fx.trig.click();
  const card1 = fx.env.doc.querySelector('.ces-eff-card');
  assert.ok(card1);
  card1.querySelector('.ces-seg-btn').focus();
  fx.env.win.dispatchEvent({ type: 'blur' });
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null);
  fx.env.body.focus();
  assert.notEqual(fx.env.doc.activeElement, fx.trig, 'Trigger should not be focused while window is blurred');
  fx.env.win.dispatchEvent({ type: 'focus' });
  assert.equal(fx.env.doc.activeElement, fx.trig, 'Window regain focus must restore focus to visible trigger');

  // Hidden trigger must NOT steal focus on window refocus
  fx.trig.click();
  fx.env.doc.querySelector('.ces-seg-btn').focus();
  fx.env.win.dispatchEvent({ type: 'blur' });
  fx.env.body.focus();
  fx.trig.hidden = true;
  fx.env.win.dispatchEvent({ type: 'focus' });
  assert.equal(fx.env.doc.activeElement, fx.env.body, 'Hidden trigger must not be focused on window refocus');
  fx.trig.hidden = false;

  // 2) Conversation switch closes card and focuses current valid trigger (even when DOM swaps to a new trigger)
  fx.trig.click();
  assert.ok(fx.env.doc.querySelector('.ces-eff-card'));
  const newTrig = new fx.env.MiniEl('button', { 'data-testid': 'model-selector-trigger' });
  newTrig.__reactFiber$card = fx.makeFiber();
  fx.state.conversationId = 'conv-new';
  fx.trig.hidden = true;
  fx.env.body.appendChild(newTrig);
  obs.rescan();
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null, 'Conversation switch must close card');
  assert.equal(fx.env.doc.activeElement, newTrig, 'Conversation switch must focus current valid visible trigger');
  newTrig.remove();
  fx.trig.hidden = false;

  // 3) Clicking outside focusable control closes card and leaves focus on that control (does NOT steal back to trigger)
  const extInput = new fx.env.MiniEl('input', { type: 'text' });
  const extBtn = new fx.env.MiniEl('button', {}, 'Send');
  const inertBox = new fx.env.MiniEl('div', {}, 'inert');
  fx.env.body.appendChild(extInput);
  fx.env.body.appendChild(extBtn);
  fx.env.body.appendChild(inertBox);

  // The composer can have focus before blur or acquire it before window refocus.
  for (const focusBeforeBlur of [true, false]) {
    fx.trig.click();
    const cardBtn = fx.env.doc.querySelector('.ces-seg-btn');
    (focusBeforeBlur ? extInput : cardBtn).focus();
    fx.env.win.dispatchEvent({ type: 'blur' });
    if (!focusBeforeBlur) extInput.focus();
    fx.env.win.dispatchEvent({ type: 'focus' });
    assert.equal(fx.env.doc.activeElement, extInput, 'Window refocus must leave composer focus intact');
  }
  fx.trig.click();
  extInput.focus();
  fx.env.win.dispatchEvent({ type: 'blur' });
  fx.env.body.focus();
  fx.env.win.dispatchEvent({ type: 'focus' });
  assert.equal(fx.env.doc.activeElement, fx.env.body, 'Without prior card focus, body focus must not restore to the trigger');

  for (const focusable of [extInput, extBtn]) {
    fx.trig.click();
    assert.ok(fx.env.doc.querySelector('.ces-eff-card'));
    focusable.dispatchEvent({ type: 'pointerdown', button: 0, bubbles: true, cancelable: true });
    focusable.focus();
    focusable.dispatchEvent({ type: 'click', button: 0, bubbles: true, cancelable: true });
    assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null);
    assert.equal(fx.env.doc.activeElement, focusable, `Clicking outside ${focusable.tagName} must leave focus on that control`);
  }

  // Clicking inert non-focusable outside element still restores focus to trigger
  fx.trig.click();
  assert.ok(fx.env.doc.querySelector('.ces-eff-card'));
  inertBox.dispatchEvent({ type: 'pointerdown', button: 0, bubbles: true, cancelable: true });
  fx.env.body.focus();
  inertBox.dispatchEvent({ type: 'click', button: 0, bubbles: true, cancelable: true });
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null);
  assert.equal(fx.env.doc.activeElement, fx.trig, 'Clicking inert outside element must restore focus to trigger');
  obs.stop();
});

test('M3: all 10 Effort Card i18n keys exist across 8 languages and resolve completely under yue (zh-CN alias)', () => {
  const newKeys = [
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
  const zhLoc = locales.getUiStrings('zh-CN');
  for (const alias of ['yue', 'yue-HK']) {
    const yueLoc = locales.getUiStrings(alias);
    const withLoc = effortCore.resolveEffortStrings({ documentElement: { getAttribute: () => alias } }, { __agCsLocales: locales });
    const withoutLoc = effortCore.resolveEffortStrings({ documentElement: { getAttribute: () => alias } }, {});
    for (const [uiKey, coreKey] of newKeys) {
      assert.ok(typeof zhLoc[uiKey] === 'string' && zhLoc[uiKey].length > 0, `zh-CN.${uiKey} must be non-empty`);
      assert.equal(yueLoc[uiKey], zhLoc[uiKey], `${alias} i18n-locales.${uiKey} must equal zh-CN`);
      assert.equal(withLoc[coreKey], zhLoc[uiKey], `${alias} resolveEffortStrings.${coreKey} must equal zh-CN`);
      assert.equal(withoutLoc[coreKey], zhLoc[uiKey], `${alias} fallback.${coreKey} must equal zh-CN`);
    }
  }
});

test('M2 Chromium E2E: real CDP Input.dispatchMouseEvent tap (1 commit), frame-1 out-of-bounds drag+release (1 commit, card stays open), and pointercancel (0 commits, snaps back)', async (t) => {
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

  const setupScript = `(() => {
    window.__agCodexEffortSliderDisableAutoBoot = true;
    const style = document.createElement('style');
    style.textContent = ${JSON.stringify(css)};
    document.head.appendChild(style);
    const html = document.documentElement;
    html.setAttribute('data-ag-cs-style', '1');
    html.setAttribute('data-ag-cs-palette', 'obsidian');
    html.setAttribute('data-ag-cs-theme', 'dark');
    html.setAttribute('data-ag-cs-model-camp', 'claude');
    html.setAttribute('data-ag-cs-lang', 'zh-CN');

    (0, eval)(${JSON.stringify(effortCoreSrc)});
    (0, eval)(${JSON.stringify(upstreamClientSrc)});

    const OPT = {
      opusAuto: { label: 'Claude Opus 5.5 (Auto)', modelId: 'opus-auto', value: 20 },
      opusLow: { label: 'Claude Opus 5.5 (Low)', modelId: 'opus-low', value: 21 },
      opusMed: { label: 'Claude Opus 5.5 (Medium)', modelId: 'opus-med', value: 22 },
      opusHigh: { label: 'Claude Opus 5.5 (High)', modelId: 'opus-high', value: 23, isDefault: true },
      opusMax: { label: 'Claude Opus 5.5 (Max)', modelId: 'opus-max', value: 24 },
    };
    const effortIndex = new Map([
      ['Claude Opus 5.5', new Map([['auto', OPT.opusAuto], ['low', OPT.opusLow], ['medium', OPT.opusMed], ['high', OPT.opusHigh], ['max', OPT.opusMax]])],
    ]);
    const modelOptions = Object.values(OPT);
    let selectedModel = OPT.opusHigh;
    const commits = [];
    let hostTrigPointerDowns = 0;

    const fiber = {
      memoizedProps: {
        value: {
          effortIndex,
          groups: [{ baseName: 'Claude Opus 5.5', defaultEffort: 'high' }],
          modelOptions,
          get selectedModel() { return selectedModel; },
        },
      },
      return: {
        memoizedProps: {
          modelOptions,
          get selectedModel() { return selectedModel; },
          open: false,
          setIsOpen() {},
          setSelectedModel(o) { selectedModel = o; },
        },
        return: {
          memoizedProps: { conversationId: 'conv-m2', placement: 'top-start' },
          return: {
            memoizedProps: {
              value: {
                setModelConfigByLabelForConversation(label, cid, keepOpen) {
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

    const trig = document.createElement('button');
    trig.type = 'button';
    trig.setAttribute('data-testid', 'model-selector-trigger');
    trig.style.cssText = 'position:fixed;left:120px;bottom:80px;height:28px;padding:0 12px;';
    trig.textContent = 'Claude Opus 5.5 High';
    trig.addEventListener('pointerdown', () => { hostTrigPointerDowns += 1; });
    trig.__reactFiber$m2 = fiber;
    document.body.appendChild(trig);

    window.AntigravityCodexEffortSlider.installAntigravityObserver({ document, window });
    window.__m2 = { commits, getSelected: () => selectedModel.label, getHostDowns: () => hostTrigPointerDowns };
    const tRect = trig.getBoundingClientRect();
    return { trigX: tRect.left + tRect.width / 2, trigY: tRect.top + tRect.height / 2 };
  })()`;

  const res = await runInHeadlessChromium(setupScript, chromeBin, {
    onCdp: async (send, pos) => {
      const ev = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, returnByValue: true });
        return r.result?.value;
      };

      // 1) Real CDP mouse click on trigger opens Effort Card with 0 host pointerdowns (also validates B1 in real Chrome!)
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pos.trigX, y: pos.trigY, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pos.trigX, y: pos.trigY, button: 'left', clickCount: 1 });

      const geom = await ev(`(() => {
        const card = document.querySelector('.ces-eff-card');
        const track = card && card.querySelector('.ces-seg-group');
        const btns = card ? [...card.querySelectorAll('.ces-seg-btn')] : [];
        const tr = track ? track.getBoundingClientRect() : null;
        const b0 = btns[0] ? btns[0].getBoundingClientRect() : null;
        return {
          opened: Boolean(card),
          hostDowns: window.__m2.getHostDowns(),
          track: tr ? { left: tr.left, top: tr.top, right: tr.right, bottom: tr.bottom, width: tr.width, height: tr.height } : null,
          b0: b0 ? { x: b0.left + b0.width / 2, y: b0.top + b0.height / 2 } : null,
        };
      })()`);

      // 2) Real CDP simple tap on segment 0 ("低") -> commits STRICTLY ONCE
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: geom.b0.x, y: geom.b0.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: geom.b0.x, y: geom.b0.y, button: 'left', clickCount: 1 });
      const afterTap = await ev(`({
        commits: window.__m2.commits.slice(),
        selected: window.__m2.getSelected(),
        lv: document.querySelector('.ces-eff-card .ces-eff-lv')?.textContent,
        cardOpen: Boolean(document.querySelector('.ces-eff-card')),
      })`);

      // 3) Frame-1 out-of-bounds drag: mousePressed on thumb/segment 0 -> FIRST mouseMoved far outside track & card -> mouseReleased outside
      await ev('window.__m2.commits.length = 0');
      const outX = geom.track.right + 180;
      const outY = Math.max(8, geom.track.top - 120);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: geom.b0.x, y: geom.b0.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: outX, y: outY, buttons: 1 });
      const midOutDrag = await ev(`({
        commits: window.__m2.commits.length,
        dragging: document.querySelector('.ces-eff-card .ces-seg-group')?.classList.contains('is-dragging'),
        lvPreview: document.querySelector('.ces-eff-card .ces-eff-lv')?.textContent,
      })`);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: outX, y: outY, button: 'left', clickCount: 1 });
      const afterOutDrag = await ev(`({
        commits: window.__m2.commits.slice(),
        selected: window.__m2.getSelected(),
        lv: document.querySelector('.ces-eff-card .ces-eff-lv')?.textContent,
        dragging: document.querySelector('.ces-eff-card .ces-seg-group')?.classList.contains('is-dragging'),
        cardOpen: Boolean(document.querySelector('.ces-eff-card')),
      })`);

      // 4) pointercancel mid-drag -> 0 commits, snaps back to Max ("极高")
      await ev('window.__m2.commits.length = 0');
      const startMaxX = geom.track.right - 14;
      const midTrackY = geom.track.top + geom.track.height / 2;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: startMaxX, y: midTrackY, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: geom.track.left + 14, y: midTrackY, buttons: 1 });
      const afterCancel = await ev(`(() => {
        const track = document.querySelector('.ces-eff-card .ces-seg-group');
        const lvBeforeCancel = document.querySelector('.ces-eff-card .ces-eff-lv')?.textContent;
        window.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, cancelable: true, pointerId: 1 }));
        return {
          lvBeforeCancel,
          commits: window.__m2.commits.length,
          selected: window.__m2.getSelected(),
          lvAfterCancel: document.querySelector('.ces-eff-card .ces-eff-lv')?.textContent,
          dragging: track?.classList.contains('is-dragging'),
          segI: track?.style.getPropertyValue('--ces-seg-i'),
          cardOpen: Boolean(document.querySelector('.ces-eff-card')),
        };
      })()`);

      return { geom, afterTap, midOutDrag, afterOutDrag, afterCancel };
    },
  });

  assert.equal(res.geom.opened, true, 'Real CDP mouse click on trigger must open Effort Card');
  assert.equal(res.geom.hostDowns, 0, 'Real CDP trigger click must not reach host pointerdown');

  // Tap commits strictly once
  assert.equal(res.afterTap.commits.length, 1, 'Real CDP tap must commit strictly once');
  assert.equal(res.afterTap.selected, 'Claude Opus 5.5 (Low)');
  assert.equal(res.afterTap.lv, '低');
  assert.equal(res.afterTap.cardOpen, true);

  // Frame-1 out-of-bounds drag commits strictly once on release and keeps card open
  assert.equal(res.midOutDrag.commits, 0, 'Frame-1 out-of-bounds pointermove must emit 0 commits');
  assert.equal(res.midOutDrag.dragging, true, 'Frame-1 out-of-bounds drag must enter is-dragging immediately');
  assert.equal(res.midOutDrag.lvPreview, '极高', 'Frame-1 out-of-bounds drag must live-preview clamped Max tier');
  assert.equal(res.afterOutDrag.commits.length, 1, 'Out-of-bounds drag release must commit strictly once');
  assert.equal(res.afterOutDrag.selected, 'Claude Opus 5.5 (Max)');
  assert.equal(res.afterOutDrag.lv, '极高');
  assert.equal(res.afterOutDrag.dragging, false);
  assert.equal(res.afterOutDrag.cardOpen, true, 'Releasing drag outside card bounds must keep card open');

  // pointercancel aborts drag with 0 commits and snaps back
  assert.equal(res.afterCancel.lvBeforeCancel, '低');
  assert.equal(res.afterCancel.commits, 0, 'pointercancel must emit 0 commits');
  assert.equal(res.afterCancel.selected, 'Claude Opus 5.5 (Max)');
  assert.equal(res.afterCancel.lvAfterCancel, '极高', 'pointercancel must restore title to active tier');
  assert.equal(res.afterCancel.dragging, false);
  assert.equal(res.afterCancel.segI, '3', 'pointercancel must snap thumb back to Max index (3)');
  assert.equal(res.afterCancel.cardOpen, true);
});

function browserCardFixtureSource() {
  const scripts = ['effort-core.js', 'upstream-client.js', 'slider-coexist.js'].map((name) => (
    `(0, eval)(${JSON.stringify(fs.readFileSync(path.join(ROOT, 'vendor', 'effort-slider', name), 'utf8'))});`
  ));
  return `
    window.__agCodexEffortSliderDisableAutoBoot = true;
    document.documentElement.setAttribute('data-ag-cs-lang', 'zh-CN');
    ${scripts.join('\n')}
    const buildCardFixture = ${buildCardFixture.toString()};
    const env = {
      body: document.body,
      MiniEl: function (tag, attrs = {}, text = '') {
        const el = document.createElement(tag);
        for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
        el.textContent = text;
        return el;
      },
    };
  `;
}

test('Trigger ownership stays latched through real CDP mouse and Space holds, focus changes, and Fiber recovery', async (t) => {
  const chrome = findChromiumBinary();
  if (!chrome) {
    if (shouldRequireBrowser()) assert.fail('Chromium required for trigger gesture coverage');
    return t.skip('No Chromium/Chrome/Edge binary found');
  }

  await runInHeadlessChromium(`(() => {
    ${browserCardFixtureSource()}
    const fx = buildCardFixture({ env });
    const fiber = fx.trig.__reactFiber$card;
    const hostEvents = [];
    const docKeyUps = [];
    const card = () => document.querySelector('.ces-eff-card');
    fx.trig.style.cssText = 'position:fixed;left:120px;bottom:80px;height:28px';
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'keydown', 'keyup', 'pointercancel']) {
      fx.trig.addEventListener(type, (ev) => {
        hostEvents.push(ev.type);
      });
    }
    document.addEventListener('keyup', (ev) => docKeyUps.push(ev.target.className), true);
    window.AntigravityCodexEffortSlider.installAntigravityObserver({ document, window });
    window.fixture = { ...fx, fiber, hostEvents, docKeyUps, card };
    const rect = fx.trig.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  })()`, chrome, {
    onCdp: async (send, point) => {
      async function evaluate(expression) {
        const out = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        assert.ok(!out.exceptionDetails, out.exceptionDetails?.exception?.description);
        return out.result.value;
      }
      const mouse = (type) => send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
      const space = (type, autoRepeat = false) => send('Input.dispatchKeyEvent', {
        type, code: 'Space', key: ' ', windowsVirtualKeyCode: 32, autoRepeat,
        ...(type === 'keyDown' && { text: ' ' }),
      });

      await mouse('mousePressed');
      assert.equal(await evaluate('!!fixture.card()'), true);
      await delay(1120);
      await mouse('mouseReleased');
      assert.equal(await evaluate('!!fixture.card()'), true, 'Long mouse release must not toggle the card a second time');
      assert.deepEqual(await evaluate('fixture.hostEvents'), []);
      await mouse('mousePressed');
      await mouse('mouseReleased');
      assert.equal(await evaluate('!!fixture.card()'), false);

      await evaluate('fixture.trig.focus()');
      await space('keyDown');
      assert.equal(await evaluate('document.activeElement.classList.contains("ces-seg-btn")'), true);
      await evaluate('fixture.firstCard = fixture.card(); true');
      await delay(1120);
      await space('keyDown', true);
      await space('keyUp');
      assert.equal(await evaluate('fixture.card() === fixture.firstCard'), true, 'Auto-repeat and keyup must preserve the same card');
      assert.deepEqual(await evaluate('fixture.docKeyUps'), [], 'Space release must be swallowed before the focused segment');
      assert.deepEqual(await evaluate('fixture.state.commits'), []);
      await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });

      // Ownership stays native even though Fiber becomes readable in the middle of the press.
      await evaluate('fixture.hostEvents.length = 0; fixture.trig.__reactFiber$card = null; true');
      await mouse('mousePressed');
      await evaluate('fixture.trig.__reactFiber$card = fixture.fiber; true');
      await mouse('mouseReleased');
      assert.deepEqual(await evaluate('fixture.hostEvents'), ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']);
      assert.equal(await evaluate('fixture.state.isOpen && !fixture.card()'), true);
      await evaluate('fixture.setMenuOpen(false); fixture.hostEvents.length = 0; fixture.trig.focus(); fixture.trig.__reactFiber$card = null; true');
      await space('keyDown');
      await evaluate('fixture.trig.__reactFiber$card = fixture.fiber; true');
      await space('keyUp');
      assert.deepEqual(await evaluate('fixture.hostEvents'), ['keydown', 'keyup', 'click']);
      assert.equal(await evaluate('fixture.state.isOpen && !fixture.card()'), true);

      // A plugin-owned pointercancel can target a different node than the trigger.
      assert.equal(await evaluate(`(() => {
        fixture.setMenuOpen(false);
        const down = new PointerEvent('pointerdown', { pointerId: 17, bubbles: true, cancelable: true });
        fixture.trig.dispatchEvent(down);
        const cancel = new PointerEvent('pointercancel', { pointerId: 17, bubbles: true, cancelable: true });
        document.body.dispatchEvent(cancel);
        return down.defaultPrevented && cancel.defaultPrevented && !!fixture.card();
      })()`), true);
      assert.equal(await evaluate('fixture.trig.click(); !fixture.card()'), true, 'A later standalone click must activate normally after cancel');

      const replay = await evaluate(`(() => {
        fixture.hostEvents.length = 0;
        fixture.state.nativeTrigClicks = 0;
        fixture.state.setIsOpenThrows = true;
        fixture.trig.click();
        fixture.card().querySelector('.ces-eff-model-link').click();
        return {
          events: fixture.hostEvents, nativeClicks: fixture.state.nativeTrigClicks,
          calls: fixture.state.setIsOpenCalls, open: fixture.state.isOpen && fixture.panel.isConnected, card: !!fixture.card(),
        };
      })()`);
      assert.deepEqual(replay, {
        events: ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'],
        nativeClicks: 1, calls: [true], open: true, card: false,
      });
    },
  });
});

test('Built-in controller observes pending close on the positioning wrapper and shares its animation gate with the trigger', async (t) => {
  const chrome = findChromiumBinary();
  if (!chrome) {
    if (shouldRequireBrowser()) assert.fail('Chromium required for built-in controller coverage');
    return t.skip('No Chromium/Chrome/Edge binary found');
  }

  const controllerCases = `(async () => {
    ${browserCardFixtureSource()}
    const result = new Map();
    const card = () => document.querySelector('.ces-eff-card');
    const waitForCard = () => new Promise((resolve) => {
      const observer = new MutationObserver(() => {
        if (card()) finish(true);
      });
      const timer = setTimeout(() => finish(!!card()), 300);
      const finish = (value) => { observer.disconnect(); clearTimeout(timer); resolve(value); };
      observer.observe(document.body, { childList: true, subtree: true });
    });
    const closeCases = {
      panelHidden: ({ panel }) => { panel.hidden = true; },
      overlayHidden: ({ overlay }) => { overlay.hidden = true; },
      overlayClosed: ({ overlay }) => overlay.setAttribute('data-closed', ''),
      overlayDisplay: ({ overlay }) => { overlay.style.display = 'none'; },
      overlayVisibility: ({ overlay }) => { overlay.style.visibility = 'hidden'; },
      overlayRemoved: ({ overlay }) => overlay.remove(),
    };
    async function withController(run) {
      const fx = buildCardFixture({ env, initialModel: 'opusLow' });
      const overlay = document.createElement('div');
      overlay.className = 'agy-overlay';
      overlay.setAttribute('data-side', 'top');
      overlay.appendChild(fx.panel);
      document.body.appendChild(overlay);
      const input = document.createElement('input');
      document.body.appendChild(input);
      fx.state.isOpen = true;
      const close = (next) => {
        fx.state.setIsOpenCalls.push(next);
        fx.state.isOpen = next;
      };
      fx.trig.__reactFiber$card.return.memoizedProps.setIsOpen = close;
      fx.panel.__reactFiber$card.return.memoizedProps.setIsOpen = close;
      const ctl = window.__agPrismEffortSlider.createEffortSliderController({ document, window });
      ctl.sync({ effortSliderModule: 'on' });
      let mounts = 0;
      const observer = new MutationObserver((records) => {
        for (const record of records) {
          for (const node of record.addedNodes) {
            if (node.classList?.contains('ces-eff-card')) mounts += 1;
          }
        }
      });
      observer.observe(document.body, { childList: true });
      try {
        return await run({ ...fx, overlay, input, ctl, getMounts: () => mounts });
      } finally {
        observer.disconnect();
        ctl.destroy();
        document.body.replaceChildren();
      }
    }
    for (const [name, close] of Object.entries(closeCases)) {
      result.set(name, await withController(async (fx) => {
        fx.neonRow.click();
        // Drain the row commit mutations so the wrapper mutation alone must schedule a scan.
        await new Promise((resolve) => setTimeout(resolve, 80));
        const before = { card: !!card(), scans: fx.ctl.getState().perfStats.executedScans };
        const ready = waitForCard();
        close(fx);
        const reopened = await ready;
        await new Promise((resolve) => setTimeout(resolve, 60));
        return {
          cardDuringWait: before.card, reopened, mounts: fx.getMounts(),
          model: card()?.querySelector('[data-ces-part="card-model-name"]').textContent,
          commits: fx.state.commits.map(({ label }) => label),
          scanned: fx.ctl.getState().perfStats.executedScans > before.scans,
        };
      }));
    }

    result.set('animation', await withController(async (fx) => {
      fx.neonRow.click();
      let playState = 'running';
      fx.panel.getAnimations = () => [{ playState }];
      fx.panel.setAttribute('data-closed', '');
      fx.panel.setAttribute('data-ending-style', '');
      const enter = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true });
      let nativeDowns = 0;
      fx.trig.addEventListener('keydown', () => { nativeDowns += 1; });
      fx.trig.dispatchEvent(enter);
      fx.trig.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true }));
      fx.panel.dispatchEvent(new Event('transitionend', { bubbles: true }));
      const cardWhileRunning = !!card();
      const ready = waitForCard();
      playState = 'finished';
      fx.panel.dispatchEvent(new Event('transitionend', { bubbles: true }));
      return { cardWhileRunning, nativeDowns, prevented: enter.defaultPrevented, reopened: await ready };
    }));

    const cancels = {
      outsideClick: ({ input }) => input.click(),
      outsidePointer: ({ input }) => input.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })),
      outsideFocus: ({ input }) => input.focus(),
      escape: ({ trig }) => trig.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    };
    for (const [name, cancel] of Object.entries(cancels)) {
      result.set(name, await withController(async (fx) => {
        fx.trig.focus();
        fx.neonRow.click();
        cancel(fx);
        const ready = waitForCard();
        fx.overlay.hidden = true;
        return { reopened: await ready, commits: fx.state.commits.length };
      }));
    }
    return Object.fromEntries(result);
  })()`;
  const cases = await runInHeadlessChromium('true', chrome, {
    onCdp: async (send) => {
      await send('Emulation.setFocusEmulationEnabled', { enabled: true });
      const out = await send('Runtime.evaluate', {
        expression: controllerCases, returnByValue: true, awaitPromise: true,
      });
      assert.ok(!out.exceptionDetails, out.exceptionDetails?.exception?.description);
      return out.result.value;
    },
  });

  for (const name of ['panelHidden', 'overlayHidden', 'overlayClosed', 'overlayDisplay', 'overlayVisibility', 'overlayRemoved']) {
    assert.deepEqual(cases[name], {
      cardDuringWait: false, reopened: true, mounts: 1, model: 'Gemini 4 Neon',
      commits: ['Gemini 4 Neon (Low)'], scanned: true,
    }, name);
  }
  assert.deepEqual(cases.animation, { cardWhileRunning: false, nativeDowns: 1, prevented: false, reopened: true });
  for (const name of ['outsideClick', 'outsidePointer', 'outsideFocus', 'escape']) {
    assert.deepEqual(cases[name], { reopened: false, commits: 1 }, name);
  }
});

test('Live polish #1: trigger data-ces-eff-label / data-ces-orch-eff-label matches Effort Card real tier names (xhigh -> 超高/Extra high, max -> 极高/Max, minimal -> 最低/Minimal, off -> 关闭/Off)', () => {
  const fx = buildCardFixture({ initialModel: 'neonXHigh' });
  const effSpan = fx.trig.querySelector('span.opacity-70');
  const outer = fx.trig.querySelector('span.min-w-0');
  outer.firstChild.nodeValue = 'Gemini 4 Neon';
  effSpan.textContent = ' Extra';

  const obs = upstreamClient.installAntigravityObserver({
    document: fx.env.doc,
    window: fx.env.win,
    MutationObserver: fx.env.win.MutationObserver,
  });

  // 1) xhigh -> 超高 (zh-CN) / Extra high (en) on BOTH trigger and card
  assert.equal(effSpan.getAttribute('data-ces-eff-label'), '超高');
  fx.trig.click();
  const card = fx.env.doc.querySelector('.ces-eff-card');
  assert.ok(card);
  assert.equal(card.querySelector('.ces-eff-lv').textContent, '超高');

  fx.env.html.setAttribute('data-ag-cs-lang', 'en');
  obs.rescan();
  assert.equal(effSpan.getAttribute('data-ces-eff-label'), 'Extra high');
  assert.equal(card.querySelector('.ces-eff-lv').textContent, 'Extra high');

  // 2) Switch to Claude Opus 5.5 (Max) -> 极高 (zh-CN) / Max (en) on BOTH trigger and card
  fx.state.selectedModel = fx.OPT.opusMax;
  outer.firstChild.nodeValue = 'Claude Opus 5.5';
  effSpan.textContent = ' Max';
  fx.env.html.setAttribute('data-ag-cs-lang', 'zh-CN');
  obs.rescan();
  assert.equal(effSpan.getAttribute('data-ces-eff-label'), '极高');
  assert.equal(card.querySelector('.ces-eff-lv').textContent, '极高');

  fx.env.html.setAttribute('data-ag-cs-lang', 'en');
  obs.rescan();
  assert.equal(effSpan.getAttribute('data-ces-eff-label'), 'Max');
  assert.equal(card.querySelector('.ces-eff-lv').textContent, 'Max');

  // 3) Switch directly from Max (极高) back to XHigh (超高) -> card title and trigger MUST both update to 超高
  fx.env.html.setAttribute('data-ag-cs-lang', 'zh-CN');
  obs.rescan();
  assert.equal(card.querySelector('.ces-eff-lv').textContent, '极高');
  fx.state.selectedModel = fx.OPT.neonXHigh;
  outer.firstChild.nodeValue = 'Gemini 4 Neon';
  effSpan.textContent = ' Extra';
  obs.rescan();
  assert.equal(effSpan.getAttribute('data-ces-eff-label'), '超高');
  assert.equal(card.querySelector('.ces-eff-lv').textContent, '超高', 'Switching max -> xhigh must update card title from 极高 to 超高');

  // 4) Minimal / Off / Auto / Low / Medium / High all match card tier table
  const cases = [
    ['neonMin', ' Minimal', '最低', 'Minimal'],
    ['neonLow', ' Low', '低', 'Low'],
    ['neonMed', ' Medium', '中', 'Medium'],
    ['neonHigh', ' High', '高', 'High'],
    ['neonOff', ' Off', '关闭', 'Off'],
    ['opusAuto', ' Auto', '自动', 'Auto'],
  ];
  for (const [key, rawTxt, zhExp, enExp] of cases) {
    fx.state.selectedModel = fx.OPT[key];
    effSpan.textContent = rawTxt;
    fx.env.html.setAttribute('data-ag-cs-lang', 'zh-CN');
    obs.rescan();
    assert.equal(effSpan.getAttribute('data-ces-eff-label'), zhExp, `${key} zh-CN trigger label`);
    assert.equal(card.querySelector('.ces-eff-lv').textContent, zhExp, `${key} zh-CN card title`);
    fx.env.html.setAttribute('data-ag-cs-lang', 'en');
    obs.rescan();
    assert.equal(effSpan.getAttribute('data-ces-eff-label'), enExp, `${key} en trigger label`);
    assert.equal(card.querySelector('.ces-eff-lv').textContent, enExp, `${key} en card title`);
  }

  // 5) Orchestrator planner XHigh vs Max uses real tier names on data-ces-orch-eff-label
  fx.state.orchPlanners.push(fx.OPT.neonXHigh);
  fx.state.selectedModel = fx.OPT.orch;
  fx.state.orchPickModel = fx.OPT.neonXHigh.value;
  outer.firstChild.nodeValue = 'Orchestrator';
  effSpan.textContent = ' Neon';
  fx.env.html.setAttribute('data-ag-cs-lang', 'zh-CN');
  obs.rescan();
  assert.equal(effSpan.getAttribute('data-ces-orch-eff-label'), '超高');
  assert.equal(card.querySelector('.ces-eff-lv').textContent, '超高');
  fx.env.html.setAttribute('data-ag-cs-lang', 'en');
  obs.rescan();
  assert.equal(effSpan.getAttribute('data-ces-orch-eff-label'), 'Extra high');

  fx.state.orchPickModel = fx.OPT.opusMax.value;
  effSpan.textContent = ' Opus 5.5';
  fx.env.html.setAttribute('data-ag-cs-lang', 'zh-CN');
  obs.rescan();
  assert.equal(effSpan.getAttribute('data-ces-orch-eff-label'), '极高');
  fx.env.html.setAttribute('data-ag-cs-lang', 'en');
  obs.rescan();
  assert.equal(effSpan.getAttribute('data-ces-orch-eff-label'), 'Max');
  obs.stop();
});

test('Live polish #2: opening Effort Card hides only this trigger tooltip (pre-existing & late-mounted), preserves other tooltips, and restores cleanly on close', async (t) => {
  // 1) Unit test: data-tooltip-id & wrapper tooltip hiding + selective isolation + cleanup
  const fx = buildCardFixture();
  fx.trig.setAttribute('data-tooltip-id', 'model-selector-tip');
  const trigTip = new fx.env.MiniEl('div', { id: 'model-selector-tip', role: 'tooltip', class: 'react-tooltip' }, '选择模型 ⌘/');
  const otherTip = new fx.env.MiniEl('div', { id: 'send-btn-tip', role: 'tooltip', class: 'react-tooltip' }, '发送');
  fx.env.body.appendChild(trigTip);
  fx.env.body.appendChild(otherTip);

  const obs = upstreamClient.installAntigravityObserver({
    document: fx.env.doc,
    window: fx.env.win,
    MutationObserver: fx.env.win.MutationObserver,
  });

  assert.equal(fx.env.html.hasAttribute('data-ces-card-open'), false);
  assert.equal(trigTip.hasAttribute('data-ces-card-hide-tip'), false);
  assert.equal(otherTip.hasAttribute('data-ces-card-hide-tip'), false);

  fx.trig.click();
  assert.ok(fx.env.doc.querySelector('.ces-eff-card'));
  assert.equal(fx.env.html.getAttribute('data-ces-card-open'), '1', 'html must carry data-ces-card-open="1" while card is open');
  assert.equal(trigTip.getAttribute('data-ces-card-hide-tip'), '1', 'Trigger tooltip must be marked hidden while card is open');
  assert.equal(otherTip.hasAttribute('data-ces-card-hide-tip'), false, 'Unrelated tooltips must NEVER be hidden');

  // Late-mounted tooltip replacement (e.g. react-tooltip remounts node while card stays open)
  trigTip.remove();
  const lateTip = new fx.env.MiniEl('div', { id: 'model-selector-tip', role: 'tooltip', class: 'react-tooltip' }, '选择模型 ⌘/');
  fx.env.body.appendChild(lateTip);
  obs.rescan();
  assert.equal(lateTip.getAttribute('data-ces-card-hide-tip'), '1', 'Late-mounted trigger tooltip must also be hidden');
  assert.equal(otherTip.hasAttribute('data-ces-card-hide-tip'), false);

  // Closing card restores html and tooltip cleanly
  fx.env.body.dispatchEvent({ type: 'keydown', key: 'Escape', bubbles: true, cancelable: true });
  assert.equal(fx.env.doc.querySelector('.ces-eff-card'), null);
  assert.equal(fx.env.html.hasAttribute('data-ces-card-open'), false);
  assert.equal(lateTip.hasAttribute('data-ces-card-hide-tip'), false, 'Closing card must restore trigger tooltip');
  assert.equal(otherTip.hasAttribute('data-ces-card-hide-tip'), false);
  obs.stop();

  // 2) Real Chromium E2E with slider-coexist controller + real style.css computed styles
  const chromeBin = findChromiumBinary();
  if (!chromeBin) {
    const reason = 'No Chromium/Chrome/Edge binary found';
    if (shouldRequireBrowser()) assert.fail(`${reason}; refusing to skip under CI/PRISM_REQUIRE_BROWSER=1`);
    return;
  }

  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  const effortCoreSrc = fs.readFileSync(path.join(ROOT, 'vendor', 'effort-slider', 'effort-core.js'), 'utf8');
  const upstreamClientSrc = fs.readFileSync(path.join(ROOT, 'vendor', 'effort-slider', 'upstream-client.js'), 'utf8');
  const coexistSrc = fs.readFileSync(path.join(ROOT, 'vendor', 'effort-slider', 'slider-coexist.js'), 'utf8');

  const script = `(async () => {
    window.__agCodexEffortSliderDisableAutoBoot = true;
    const style = document.createElement('style');
    style.textContent = ${JSON.stringify(css)};
    document.head.appendChild(style);
    document.documentElement.setAttribute('data-ag-cs-style', '1');
    document.documentElement.setAttribute('data-ag-cs-theme', 'dark');
    document.documentElement.setAttribute('data-ag-cs-lang', 'zh-CN');
    (0, eval)(${JSON.stringify(effortCoreSrc)});
    (0, eval)(${JSON.stringify(upstreamClientSrc)});
    (0, eval)(${JSON.stringify(coexistSrc)});

    const OPT = {
      neonHigh: { label: 'Gemini 4 Neon (High)', modelId: 'n-high', value: 1 },
      neonXHigh: { label: 'Gemini 4 Neon (XHigh)', modelId: 'n-xh', value: 2 },
    };
    const effortIndex = new Map([['Gemini 4 Neon', new Map([['high', OPT.neonHigh], ['xhigh', OPT.neonXHigh]])]]);
    let selectedModel = OPT.neonXHigh;
    const fiber = {
      memoizedProps: { value: { effortIndex, modelOptions: Object.values(OPT), get selectedModel() { return selectedModel; } } },
      return: {
        memoizedProps: { modelOptions: Object.values(OPT), get selectedModel() { return selectedModel; }, open: false, setIsOpen() {}, setSelectedModel(o) { selectedModel = o; } },
        return: {
          memoizedProps: { conversationId: 'conv-tip', placement: 'top-start' },
          return: { memoizedProps: { value: { setModelConfigByLabelForConversation() {} } }, return: null },
        },
      },
    };

    const trig = document.createElement('button');
    trig.type = 'button';
    trig.setAttribute('data-testid', 'model-selector-trigger');
    trig.setAttribute('data-tooltip-id', 'base-ui-:model-tip:');
    trig.style.cssText = 'position:fixed;left:80px;bottom:60px;height:28px;';
    const sp = document.createElement('span');
    sp.className = 'min-w-0';
    sp.appendChild(document.createTextNode('Gemini 4 Neon'));
    const eff = document.createElement('span');
    eff.className = 'opacity-70';
    eff.textContent = ' Extra';
    sp.appendChild(eff);
    trig.appendChild(sp);
    trig.__reactFiber$tip = fiber;
    document.body.appendChild(trig);

    const otherTip = document.createElement('div');
    otherTip.id = 'other-button-tip';
    otherTip.setAttribute('role', 'tooltip');
    otherTip.style.cssText = 'position:fixed;left:240px;bottom:96px;z-index:9999;display:block;opacity:1;visibility:visible;';
    otherTip.textContent = '其他提示';
    document.body.appendChild(otherTip);

    const ctl = window.__agPrismEffortSlider.createEffortSliderController({ document, window });
    ctl.sync({ effortSliderModule: 'on' });

    const trigLabelZh = eff.getAttribute('data-ces-eff-label');

    // Open card first, THEN dynamically mount the host tooltip (worst-case hover race with z-index:9999)
    trig.click();
    const cardOpenAttr = document.documentElement.getAttribute('data-ces-card-open');

    const trigTip = document.createElement('div');
    trigTip.id = 'base-ui-:model-tip:';
    trigTip.setAttribute('role', 'tooltip');
    trigTip.className = 'react-tooltip';
    trigTip.style.cssText = 'position:fixed;left:80px;bottom:96px;z-index:9999;display:block;opacity:1;visibility:visible;';
    trigTip.textContent = '选择模型 ⌘/';
    document.body.appendChild(trigTip);

    // Wait microtask + one animation frame (must hide immediately via throttled MO fast path without 120ms delay)
    await new Promise((r) => setTimeout(r, 20));
    const whileOpen = {
      trigTipDisplay: getComputedStyle(trigTip).display,
      trigTipHiddenAttr: trigTip.getAttribute('data-ces-card-hide-tip'),
      otherTipDisplay: getComputedStyle(otherTip).display,
      otherTipHiddenAttr: otherTip.getAttribute('data-ces-card-hide-tip'),
    };

    // Close card -> trigger tooltip must become visible again immediately
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    const afterClose = {
      cardOpenAttr: document.documentElement.getAttribute('data-ces-card-open'),
      trigTipDisplay: getComputedStyle(trigTip).display,
      trigTipHiddenAttr: trigTip.getAttribute('data-ces-card-hide-tip'),
      otherTipDisplay: getComputedStyle(otherTip).display,
    };

    ctl.destroy();
    return { trigLabelZh, cardOpenAttr, whileOpen, afterClose };
  })()`;

  const res = await runInHeadlessChromium(script, chromeBin);
  assert.equal(res.trigLabelZh, '超高', 'Real Chromium trigger label for xhigh must be 超高');
  assert.equal(res.cardOpenAttr, '1');
  assert.equal(res.whileOpen.trigTipHiddenAttr, '1');
  assert.equal(res.whileOpen.trigTipDisplay, 'none', 'Host trigger tooltip must have computed display:none while card is open');
  assert.equal(res.whileOpen.otherTipHiddenAttr, null);
  assert.equal(res.whileOpen.otherTipDisplay, 'block', 'Unrelated tooltip must stay visible while card is open');
  assert.equal(res.afterClose.cardOpenAttr, null);
  assert.equal(res.afterClose.trigTipHiddenAttr, null);
  assert.equal(res.afterClose.trigTipDisplay, 'block', 'Trigger tooltip must recover immediately after card closes');
  assert.equal(res.afterClose.otherTipDisplay, 'block');
});
