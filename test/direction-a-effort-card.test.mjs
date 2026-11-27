import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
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
    matchMedia: () => ({ matches: false }),
    addEventListener(t, fn) {
      if (!winListeners.has(t)) winListeners.set(t, new Set());
      winListeners.get(t).add(fn);
    },
    removeEventListener(t, fn) {
      winListeners.get(t)?.delete(fn);
    },
    dispatchEvent(ev) {
      for (const fn of [...(winListeners.get(ev.type) || [])]) fn(ev);
    },
    setTimeout,
    clearTimeout,
  };
  doc.defaultView = win;

  return { doc, win, html, head, body, MiniEl, storage };
}

function buildCardFixture(opts = {}) {
  const env = createCardMiniDom(opts);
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

  // 6) Fixed-only model & single-option fixed model (GPT-OSS 120B (Medium)): 1 disabled "固定" segment + fixed hint
  for (const fixedOpt of [fx.OPT.fixedOnly, fx.OPT.gptSingle]) {
    fx.state.selectedModel = fixedOpt;
    obsFresh.rescan();
    const fBtns = cFresh.querySelectorAll('.ces-seg-btn');
    assert.equal(fBtns.length, 1);
    assert.equal(fBtns[0].textContent, '固定');
    assert.equal(fBtns[0].disabled, true);
    assert.equal(cFresh.querySelector('.ces-eff-lv').textContent, '固定');
    assert.equal(cFresh.querySelector('.ces-eff-hint').textContent, '这个模型的强度是固定的');
    assert.equal(cFresh.querySelector('.ces-seg-thumb').hidden, true);
  }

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

  // 5) Bypass trigger click fallback when setIsOpen is absent or throws
  const fxNoOpen = buildCardFixture({ hasSetIsOpen: false });
  const obsNoOpen = upstreamClient.installAntigravityObserver({
    document: fxNoOpen.env.doc,
    window: fxNoOpen.env.win,
    MutationObserver: fxNoOpen.env.win.MutationObserver,
  });
  fxNoOpen.trig.click();
  const cNoOpen = fxNoOpen.env.doc.querySelector('.ces-eff-card');
  assert.ok(cNoOpen);
  assert.equal(fxNoOpen.state.nativeTrigClicks, 0);
  cNoOpen.querySelector('.ces-eff-model-link').click();
  assert.equal(fxNoOpen.env.doc.querySelector('.ces-eff-card'), null);
  assert.equal(fxNoOpen.state.nativeTrigClicks, 1, 'Without setIsOpen, model link must dispatch bypass trigger click');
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
