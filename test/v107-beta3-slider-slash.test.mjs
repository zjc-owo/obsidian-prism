import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');

globalThis.__agCodexEffortSliderDisableAutoBoot = true;
const ctxMenuMod = require(path.join(ROOT, 'context-menu-btw.js'));
const upstreamLib = require(path.join(ROOT, 'vendor', 'effort-slider', 'upstream-client.js'));
const sliderCoexist = require(path.join(ROOT, 'vendor', 'effort-slider', 'slider-coexist.js'));
const mgcMod = require(path.join(ROOT, 'model-glyph-crystal.js'));
const cdp = require(path.join(ROOT, 'cdp.js'));

// ── Lightweight Deterministic DOM Harness ───────────────────────────────────
function matchesSingle(el, rawSel) {
  if (!el || el.nodeType !== 1) return false;
  const sel = rawSel.trim();
  if (!sel) return false;
  const descParts = sel.match(/(?:"[^"]*"|[^\s])+/g) || [];
  if (descParts.length > 1) {
    if (!matchesSingle(el, descParts[descParts.length - 1])) return false;
    let cur = el.parentElement;
    for (let i = descParts.length - 2; i >= 0; i--) {
      while (cur && !matchesSingle(cur, descParts[i])) cur = cur.parentElement;
      if (!cur) return false;
      cur = cur.parentElement;
    }
    return true;
  }
  let rem = sel;
  for (const nm of rem.matchAll(/:not\(\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]\)/g)) {
    if (nm[2] !== undefined) { if (el.getAttribute(nm[1]) === nm[2]) return false; }
    else if (el.hasAttribute(nm[1])) return false;
  }
  let prevRem;
  do {
    prevRem = rem;
    rem = rem.replace(/:not\(\[[a-zA-Z0-9_-]+(?:="[^"]*")?\]\)/g, '');
  } while (rem !== prevRem);
  const tagM = rem.match(/^[a-zA-Z0-9-]+/);
  if (tagM) {
    if (el.tagName.toLowerCase() !== tagM[0].toLowerCase()) return false;
    rem = rem.slice(tagM[0].length);
  }
  const idM = rem.match(/#([a-zA-Z0-9_\\.-]+)/);
  if (idM) {
    if (el.id !== idM[1].replace(/\\/g, '')) return false;
    rem = rem.replace(idM[0], '');
  }
  for (const cm of rem.matchAll(/\.([a-zA-Z0-9_-]+)/g)) {
    if (!el.classList.contains(cm[1])) return false;
  }
  rem = rem.replace(/\.[a-zA-Z0-9_-]+/g, '');
  for (const am of rem.matchAll(/\[([a-zA-Z0-9_-]+)(?:(\^?=)"([^"]*)")?\]/g)) {
    if (!el.hasAttribute(am[1])) return false;
    if (am[3] !== undefined) {
      const val = el.getAttribute(am[1]) || '';
      if (am[2] === '^=') { if (!val.startsWith(am[3])) return false; }
      else if (val !== am[3]) return false;
    }
  }
  return true;
}

function matchesAny(el, selList) {
  for (const part of String(selList || '').split(',')) {
    if (part.trim() && matchesSingle(el, part.trim())) return true;
  }
  return false;
}

function createDomEnv(opts = {}) {
  let fakeNow = opts.startNow || 1000;
  let rafSeq = 0;
  let timerSeq = 0;
  const rafs = new Map();
  const timers = new Map();
  const winListeners = new Map();
  const winCaptureListeners = new Map();
  const docListeners = new Map();
  const winDispatched = [];
  const observers = [];

  function makeEl(tag, init = {}) {
    const attrs = new Map();
    const classes = new Set();
    const styleProps = new Map();
    const listeners = { capture: new Map(), bubble: new Map() };
    const children = [];
    let _text = init.text || '';
    let _rect = { left: 0, top: 0, width: 220, height: 28, right: 220, bottom: 28, ...(init.rect || {}) };
    const el = {
      nodeType: 1,
      tagName: String(tag || 'div').toUpperCase(),
      parentElement: null,
      parentNode: null,
      children,
      childNodes: children,
      isConnected: false,
      disabled: Boolean(init.disabled),
      value: init.value || '',
      _rectReads: 0,
      _offsetWidthReads: 0,
      _qsCalls: 0,
      _qsaCalls: 0,
      _styleSets: [],
      _dispatched: [],
      _clientWidth: init.clientWidth,
      _clientHeight: init.clientHeight,
      get _rect() { return _rect; },
      set _rect(v) { _rect = { ..._rect, ...v }; },
      get offsetWidth() { el._offsetWidthReads += 1; return el._clientWidth !== undefined ? el._clientWidth : _rect.width; },
      get clientWidth() { return el._clientWidth !== undefined ? el._clientWidth : _rect.width; },
      get clientHeight() { return el._clientHeight !== undefined ? el._clientHeight : _rect.height; },
      get offsetLeft() { return _rect.left; },
      style: {
        display: '',
        width: '',
        left: '',
        transform: '',
        opacity: '',
        color: '',
        background: '',
        fontWeight: '',
        animationDuration: '',
        animationDelay: '',
        setProperty(k, v) {
          styleProps.set(k, String(v));
          el._styleSets.push({ k, v: String(v) });
          this[k] = String(v);
        },
        getPropertyValue(k) { return styleProps.get(k) || ''; },
        removeProperty(k) { styleProps.delete(k); delete this[k]; },
      },
      classList: {
        add(...cs) { cs.forEach((c) => c && classes.add(c)); attrs.set('class', [...classes].join(' ')); },
        remove(...cs) { cs.forEach((c) => classes.delete(c)); attrs.set('class', [...classes].join(' ')); },
        contains: (c) => classes.has(c),
        toggle(c, force) {
          const on = force === undefined ? !classes.has(c) : Boolean(force);
          if (on) classes.add(c); else classes.delete(c);
          attrs.set('class', [...classes].join(' '));
          return on;
        },
      },
      get id() { return attrs.get('id') || ''; },
      set id(v) { if (v) attrs.set('id', String(v)); else attrs.delete('id'); },
      get className() { return [...classes].join(' '); },
      set className(v) {
        classes.clear();
        String(v || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
        if (classes.size) attrs.set('class', [...classes].join(' '));
        else attrs.delete('class');
      },
      get firstChild() { return children[0] || null; },
      get firstElementChild() { return children[0] || null; },
      get nextSibling() {
        if (!el.parentElement) return null;
        const idx = el.parentElement.children.indexOf(el);
        return idx >= 0 ? el.parentElement.children[idx + 1] || null : null;
      },
      get nextElementSibling() { return el.nextSibling; },
      get textContent() {
        if (children.length && !_text) return children.map((c) => c.textContent).join('');
        return _text;
      },
      set textContent(v) {
        children.length = 0;
        _text = String(v ?? '');
      },
      get innerHTML() { return el._innerHTML || ''; },
      set innerHTML(v) {
        el._innerHTML = String(v || '');
        if (!v) { children.length = 0; _text = ''; }
      },
      setAttribute(k, v) { attrs.set(k, String(v)); if (k === 'class') el.className = String(v); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      hasAttribute(k) { return attrs.has(k); },
      removeAttribute(k) { attrs.delete(k); if (k === 'class') el.className = ''; },
      appendChild(ch) {
        if (ch.parentElement) ch.parentElement.removeChild(ch);
        ch.parentElement = ch.parentNode = el;
        children.push(ch);
        const mark = (n, val) => { n.isConnected = val; for (const c of n.children || []) mark(c, val); };
        if (el.isConnected) mark(ch, true);
        return ch;
      },
      insertBefore(ch, ref) {
        if (!ref) return el.appendChild(ch);
        if (ch.parentElement) ch.parentElement.removeChild(ch);
        ch.parentElement = ch.parentNode = el;
        const idx = children.indexOf(ref);
        if (idx >= 0) children.splice(idx, 0, ch); else children.push(ch);
        const mark = (n, val) => { n.isConnected = val; for (const c of n.children || []) mark(c, val); };
        if (el.isConnected) mark(ch, true);
        return ch;
      },
      removeChild(ch) {
        const idx = children.indexOf(ch);
        if (idx >= 0) children.splice(idx, 1);
        ch.parentElement = ch.parentNode = null;
        const mark = (n) => { n.isConnected = false; for (const c of n.children || []) mark(c); };
        mark(ch);
        return ch;
      },
      remove() { if (el.parentElement) el.parentElement.removeChild(el); else el.isConnected = false; },
      contains(other) {
        let cur = other;
        while (cur) { if (cur === el) return true; cur = cur.parentElement; }
        return false;
      },
      closest(sel) {
        let cur = el;
        while (cur) { if (matchesAny(cur, sel)) return cur; cur = cur.parentElement; }
        return null;
      },
      querySelectorAll(sel) {
        el._qsaCalls += 1;
        const out = [];
        const walk = (n) => { for (const c of n.children) { if (matchesAny(c, sel)) out.push(c); walk(c); } };
        walk(el);
        return out;
      },
      querySelector(sel) { el._qsCalls += 1; return el.querySelectorAll(sel)[0] || null; },
      getBoundingClientRect() { el._rectReads += 1; return { ..._rect }; },
      addEventListener(type, fn, cap) {
        const b = cap === true || cap?.capture ? listeners.capture : listeners.bubble;
        if (!b.has(type)) b.set(type, []);
        b.get(type).push(fn);
      },
      removeEventListener(type, fn, cap) {
        const b = cap === true || cap?.capture ? listeners.capture : listeners.bubble;
        const arr = b.get(type);
        if (!arr) return;
        const idx = arr.indexOf(fn);
        if (idx >= 0) arr.splice(idx, 1);
      },
      dispatchEvent(ev) {
        el._dispatched.push(ev);
        ev.target = ev.target || el;
        ev.preventDefault = ev.preventDefault || (() => { ev.defaultPrevented = true; });
        ev.stopPropagation = ev.stopPropagation || (() => { ev._stopped = true; });
        ev.stopImmediatePropagation = ev.stopImmediatePropagation || (() => { ev._stopped = ev._imm = true; });
        for (const fn of [...(winCaptureListeners.get(ev.type) || [])]) {
          if (ev._imm) break;
          fn(ev);
        }
        if (!ev._stopped) {
          for (const fn of [...(docListeners.get(ev.type + ':cap') || [])]) {
            if (ev._imm) break;
            fn(ev);
          }
        }
        if (!ev._stopped) {
          for (const fn of [...(listeners.capture.get(ev.type) || [])]) {
            if (ev._imm) break;
            fn(ev);
          }
        }
        if (!ev._stopped) {
          for (const fn of [...(listeners.bubble.get(ev.type) || [])]) {
            if (ev._imm) break;
            fn(ev);
          }
        }
        return !ev.defaultPrevented;
      },
      click() { el.dispatchEvent({ type: 'click' }); },
      focus() { el._focused = (el._focused || 0) + 1; },
      blur() {},
    };
    if (init.id) el.id = init.id;
    if (init.className) el.className = init.className;
    if (init.attrs) for (const [k, v] of Object.entries(init.attrs)) el.setAttribute(k, v);
    return el;
  }

  const html = makeEl('html', { attrs: { 'data-ag-cs-theme': 'dark', 'data-ag-cs-lang': 'zh-CN', 'data-ag-cs-motion': 'ultra' } });
  html.isConnected = true;
  const head = makeEl('head');
  const body = makeEl('body');
  html.appendChild(head);
  html.appendChild(body);

  class FakeMO {
    constructor(cb) { this.cb = cb; this.disconnected = false; observers.push(this); }
    observe() {}
    disconnect() { this.disconnected = true; }
    takeRecords() { return []; }
    trigger(recs) { if (!this.disconnected) this.cb(recs, this); }
  }

  let execCommandHandler = opts.execCommand || (() => false);
  const execCalls = [];
  const doc = {
    hidden: false,
    documentElement: html,
    head,
    body,
    createElement: (tag) => makeEl(tag),
    createElementNS: (_ns, tag) => makeEl(tag),
    getElementById: (id) => html.querySelector(`#${id}`),
    querySelector: (sel) => html.querySelector(sel),
    querySelectorAll: (sel) => html.querySelectorAll(sel),
    addEventListener(t, fn, opt) {
      const k = (opt === true || opt?.capture) ? `${t}:cap` : t;
      if (!docListeners.has(k)) docListeners.set(k, []);
      docListeners.get(k).push(fn);
    },
    removeEventListener(t, fn, opt) {
      const k = (opt === true || opt?.capture) ? `${t}:cap` : t;
      const a = docListeners.get(k);
      if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); }
    },
    getSelection: () => ({ isCollapsed: true, toString: () => '', removeAllRanges() {}, addRange() {} }),
    createRange: () => ({ selectNodeContents() {}, collapse() {} }),
    execCommand(cmd, ui, val) { execCalls.push({ cmd, ui, val }); return execCommandHandler(cmd, val); },
  };

  const win = {
    document: doc,
    location: { pathname: '/c/test-conv-beta3' },
    navigator: { language: 'zh-CN' },
    performance: { now: () => fakeNow },
    MutationObserver: FakeMO,
    Event: class FakeEvent { constructor(t) { this.type = t; } },
    CustomEvent: class FakeCustomEvent { constructor(t, o) { this.type = t; this.detail = o?.detail; } },
    getComputedStyle: () => ({ backgroundColor: 'rgb(14, 14, 18)' }),
    matchMedia: () => ({ matches: false }),
    setTimeout: opts.virtualTimers
      ? (cb, ms = 0) => {
          const id = ++timerSeq;
          timers.set(id, { cb, dueAt: fakeNow + Math.max(0, Number(ms) || 0), delay: Number(ms) || 0 });
          return id;
        }
      : setTimeout,
    clearTimeout: opts.virtualTimers ? (id) => { timers.delete(id); } : clearTimeout,
    requestAnimationFrame(cb) {
      const id = ++rafSeq;
      rafs.set(id, cb);
      return id;
    },
    cancelAnimationFrame(id) {
      rafs.delete(id);
    },
    addEventListener(t, fn, opt) {
      const b = (opt === true || opt?.capture) ? winCaptureListeners : winListeners;
      if (!b.has(t)) b.set(t, []);
      b.get(t).push(fn);
    },
    removeEventListener(t, fn, opt) {
      const b = (opt === true || opt?.capture) ? winCaptureListeners : winListeners;
      const a = b.get(t);
      if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); }
    },
    dispatchEvent(ev) {
      winDispatched.push(ev?.type || '');
      for (const fn of [...(winListeners.get(ev?.type) || [])]) fn(ev);
      return true;
    },
  };

  function flushRafs(dtMs = 16.67) {
    fakeNow += dtMs;
    const batch = [...rafs.entries()];
    rafs.clear();
    for (const [, cb] of batch) cb(fakeNow);
    return batch.length;
  }

  function flushTimers(dtMs = 0) {
    fakeNow += dtMs;
    let fired = 0;
    for (const [id, rec] of [...timers.entries()]) {
      if (rec.dueAt <= fakeNow) {
        timers.delete(id);
        rec.cb();
        fired += 1;
      }
    }
    return fired;
  }

  return {
    html, head, body, doc, win, makeEl, rafs, timers, observers, winDispatched, execCalls,
    setExecCommandHandler(fn) { execCommandHandler = fn; },
    getNow: () => fakeNow,
    advanceNow(ms) { fakeNow += ms; },
    flushRafs,
    flushTimers,
  };
}

// ── Test 1: Lexical async execCommand('insertText') single-path guard ───────
test('1. context-menu-btw: Lexical async execCommand("insertText") returning true writes /compact, /plan, /learn, /grill-me exactly once (zero double-write)', async () => {
  const env = createDomEnv();
  const box = env.makeEl('div', { attrs: { 'data-testid': 'agent-input-box' } });
  const ed = env.makeEl('div', { attrs: { contenteditable: 'true' }, text: '' });
  const sendBtn = env.makeEl('button', { attrs: { 'data-testid': 'input-send-button' } });
  let sendClicks = 0;
  sendBtn.addEventListener('click', () => { sendClicks += 1; });
  box.appendChild(ed);
  box.appendChild(sendBtn);
  env.body.appendChild(box);

  // Simulate real Lexical controlled contenteditable:
  // execCommand('insertText', false, text) returns true immediately,
  // while DOM textContent is asynchronously updated in a microtask!
  env.setExecCommandHandler((cmd, val) => {
    if (cmd !== 'insertText') return false;
    queueMicrotask(() => {
      ed.textContent = String(ed.textContent || '') + String(val);
    });
    return true;
  });

  const ctl = ctxMenuMod.createContextMenuController({
    doc: env.doc, win: env.win, nav: env.win.navigator, loc: env.win.location, stepDelayMs: 5,
  });

  const cases = [
    ['/compact', '', '/compact'],
    ['/plan', 'Refactor OAuth token refresh', '/plan\nRefactor OAuth token refresh'],
    ['/learn', 'Cache trackRect during drag', '/learn\nCache trackRect during drag'],
    ['/grill-me', 'Choose storage layout', '/grill-me\nChoose storage layout'],
  ];

  for (const [cmd, sel, expected] of cases) {
    ed.textContent = '';
    ed._dispatched.length = 0;
    const beforeClicks = sendClicks;
    const res = await ctl.triggerSlashCommand(cmd, sel);
    assert.equal(res.ok, true, `${cmd} must succeed`);
    assert.equal(res.command, cmd);
    assert.equal(ed.textContent, expected, `${cmd} must write once without doubling (got ${JSON.stringify(ed.textContent)})`);
    assert.equal(
      ed._dispatched.filter((e) => e.type === 'input').length,
      0,
      `${cmd} must NOT dispatch synthetic InputEvent when execCommand returned true`
    );
    assert.equal(sendClicks, beforeClicks + 1, `${cmd} must click send button once`);
  }

  // Fallback path when execCommand returns false or throws: still writes textContent + dispatches InputEvent
  env.setExecCommandHandler(() => { throw new Error('execCommand blocked'); });
  ed.textContent = '';
  ed._dispatched.length = 0;
  const fbRes = await ctl.triggerSlashCommand('/compact', '');
  assert.equal(fbRes.ok, true);
  assert.equal(ed.textContent, '/compact');
  assert.equal(ed._dispatched.filter((e) => e.type === 'input').length, 1, 'fallback path must dispatch InputEvent');

  ctl.destroy();
});

// ── Test 2: Pre-submit duplicate slash prefix guard ─────────────────────────
test('2. context-menu-btw: pre-submit duplicate slash guard aborts /compact/compact & /plan /plan without sending, while allowing valid quoted multiline text', async () => {
  const env = createDomEnv();
  const box = env.makeEl('div', { attrs: { 'data-testid': 'agent-input-box' } });
  const ed = env.makeEl('div', { attrs: { contenteditable: 'true' }, text: '' });
  const sendBtn = env.makeEl('button', { attrs: { 'data-testid': 'input-send-button' } });
  let sendClicks = 0;
  sendBtn.addEventListener('click', () => { sendClicks += 1; });
  box.appendChild(ed);
  box.appendChild(sendBtn);
  env.body.appendChild(box);

  const ctl = ctxMenuMod.createContextMenuController({
    doc: env.doc, win: env.win, nav: env.win.navigator, loc: env.win.location, stepDelayMs: 5,
  });

  // Simulate broken host duplicating the inserted command into /compact/compact
  env.setExecCommandHandler((cmd, val) => {
    if (cmd !== 'insertText') return false;
    ed.textContent = String(ed.textContent || '') + String(val) + String(val);
    return true;
  });
  const dup1 = await ctl.triggerSlashCommand('/compact', '');
  assert.equal(dup1.ok, false);
  assert.equal(dup1.reason, 'duplicate-command');
  assert.equal(sendClicks, 0, 'duplicate /compact/compact must NEVER click send');
  assert.equal(ed._dispatched.some((e) => e.type === 'keydown' && e.key === 'Enter'), false);

  // Space-separated duplicate /plan /plan is also blocked
  ed.textContent = '';
  env.setExecCommandHandler((cmd, val) => {
    if (cmd !== 'insertText') return false;
    ed.textContent = val === '/plan' ? '/plan /plan' : ed.textContent + val;
    return true;
  });
  const dup2 = await ctl.triggerSlashCommand('/plan', 'some quote');
  assert.equal(dup2.ok, false);
  assert.equal(dup2.reason, 'duplicate-command');
  assert.equal(sendClicks, 0, 'duplicate /plan /plan must NEVER click send');

  // Valid multiline quote starting with /plan on line 2 must NOT be falsely blocked
  ed.textContent = '';
  env.setExecCommandHandler((cmd, val) => {
    if (cmd !== 'insertText') return false;
    ed.textContent = String(ed.textContent || '') + String(val);
    return true;
  });
  const validRes = await ctl.triggerSlashCommand('/plan', '/plan details on second line');
  assert.equal(validRes.ok, true);
  assert.equal(sendClicks, 1);

  ctl.destroy();
});

// ── Test 3: Direction A 5-level segmented control zero reflow, zero rAF, zero container double-write ──
test('3. upstream-client (Direction A): 5-level segmented control commits on click/key with 0 offsetWidth reflows, 0 rAF, and no container double-write', () => {
  const env = createDomEnv();
  const rowEl = env.makeEl('div', { className: 'ces-ag-effort-row' });
  const valEl = env.makeEl('span', { className: 'ces-ag-effort-value' });
  const container = env.makeEl('div', { className: 'ces-inline' });
  rowEl.appendChild(valEl);
  rowEl.appendChild(container);
  env.body.appendChild(rowEl);

  let official = 'low';
  const commits = [];
  const mount = upstreamLib.mountCodexEffortSlider({
    container,
    row: rowEl,
    valueElement: valEl,
    document: env.doc,
    window: env.win,
    seat: {
      isClaude: false,
      locked: false,
      effortLevels: [
        { effort: 'low', label: 'Low' },
        { effort: 'medium', label: 'Medium' },
        { effort: 'high', label: 'High' },
        { effort: 'xhigh', label: 'Extra' },
      ],
      get currentEffort() { return official; },
      selectEffort(item) {
        const eff = typeof item === 'string' ? item : item.effort;
        commits.push(eff);
        official = eff;
      },
    },
  });

  const root = container.querySelector('.ces-root');
  const btns = container.querySelectorAll('.ces-seg-btn');
  assert.equal(btns.length, 5, 'Must render exactly 5 segmented buttons');
  valEl._offsetWidthReads = 0;

  // Container must NOT be double-written with data-energy / --ces-energy / data-theme
  assert.equal(container.hasAttribute('data-energy'), false, 'container must not be double-written with data-energy');
  assert.equal(container.hasAttribute('data-theme'), false, 'container must not be double-written with data-theme');
  assert.equal(container.style.getPropertyValue('--ces-energy'), '', 'container must not be double-written with --ces-energy');

  // Clicking slot 4 (xhigh) commits once immediately with 0 offsetWidth reflows & 0 rAFs, displaying real tier 超高
  btns[4].dispatchEvent({ type: 'click', button: 0 });
  assert.deepEqual(commits, ['xhigh']);
  assert.equal(valEl.textContent, '超高');
  assert.equal(valEl._offsetWidthReads, 0, 'tier switch must trigger 0 synchronous offsetWidth forced reflows');
  assert.equal(env.rafs.size, 0, 'Direction A segmented control must schedule 0 rAFs');

  // Clicking disabled Auto slot triggers 0 commits
  btns[0].dispatchEvent({ type: 'click', button: 0 });
  assert.deepEqual(commits, ['xhigh'], 'Disabled slot click must trigger 0 commits');

  // Keyboard Home jumps to first enabled slot (低 -> low)
  root.dispatchEvent({ type: 'keydown', key: 'Home' });
  assert.deepEqual(commits, ['xhigh', 'low']);
  assert.equal(valEl.textContent, '低');

  mount.unmount();
});

// ── Test 4: Zero mount resize storm + clean single commit on segmented click ──
test('4. upstream-client: mounting emits 0 global window resize events; clicking segmented button commits once and syncs menu row label', () => {
  const env = createDomEnv();
  const optLow = { label: 'Gemini 4 Carbon (Low)', modelId: 'c-low', value: 1 };
  const optMed = { label: 'Gemini 4 Carbon (Medium)', modelId: 'c-med', value: 2 };
  const optHigh = { label: 'Gemini 4 Carbon (High)', modelId: 'c-high', value: 3 };
  let selected = optLow;
  let commitCalls = 0;

  const trig = env.makeEl('button', { attrs: { 'data-testid': 'model-selector-trigger' }, text: 'Gemini 4 Carbon Low' });
  env.body.appendChild(trig);

  const panel = env.makeEl('div', { attrs: { 'data-testid': 'model-selector-panel' } });
  const listWrap = env.makeEl('div');
  const rowItem = env.makeEl('div', { attrs: { role: 'menuitem' } });
  const grpSpan = env.makeEl('span', { attrs: { 'data-testid': 'model-selector-effort-group', 'data-model-base': 'Gemini 4 Carbon' }, text: 'Gemini 4 Carbon' });
  const effSpan = env.makeEl('span', { text: 'Low' });
  rowItem.appendChild(grpSpan);
  rowItem.appendChild(effSpan);
  listWrap.appendChild(rowItem);
  panel.appendChild(listWrap);
  env.body.appendChild(panel);

  const providerVal = {
    effortIndex: new Map([['Gemini 4 Carbon', new Map([['low', optLow], ['medium', optMed], ['high', optHigh]])]]),
    modelOptions: [optLow, optMed, optHigh],
    get selectedModel() { return selected; },
    setIsOpen() {},
    setModelConfigByLabelForConversation(lbl) {
      commitCalls += 1;
      selected = [optLow, optMed, optHigh].find((o) => o.label === lbl) || selected;
    },
  };
  let cur = { memoizedProps: { value: providerVal }, return: null };
  for (let i = 0; i < 120; i++) {
    const parent = cur;
    cur = { memoizedProps: {}, return: parent };
  }
  panel.__reactFiber$beta3 = cur;
  trig.__reactFiber$beta3 = cur;

  env.winDispatched.length = 0;
  const inst = upstreamLib.installCodexEffortSlider({
    document: env.doc,
    window: env.win,
    skipGenericMenuObserver: true,
  });

  // 1) Mounting MUST emit ZERO global window resize events, and host menu must NOT mount .ces-ag-section
  assert.equal(
    env.winDispatched.filter((t) => t === 'resize').length,
    0,
    'Mounting effort menu heading must NEVER dispatch global window resize event'
  );
  assert.equal(panel.querySelector('.ces-ag-section'), null, 'Host model menu must NOT mount .ces-ag-section');
  assert.ok(panel.querySelector('.ces-menu-heading'), 'Host model menu must mount .ces-menu-heading');

  // 2) Close panel, click trigger to open Effort Card -> still 0 resize events, 3 committable tiers
  panel.remove();
  inst.rescan();
  trig.dispatchEvent({ type: 'click', button: 0, bubbles: true, cancelable: true });
  assert.equal(
    env.winDispatched.filter((t) => t === 'resize').length,
    0,
    'Opening Effort Card must NEVER dispatch global window resize event'
  );
  const card = env.doc.querySelector('.ces-eff-card');
  assert.ok(card, 'Effort Card must mount on trigger click');
  const btns = card.querySelectorAll('.ces-seg-btn');
  const lvEl = card.querySelector('.ces-eff-lv');
  assert.equal(btns.length, 3);
  assert.ok(lvEl);

  // Clicking High segment (index 2) commits once; when menu reopens, row effort label syncs to High
  btns[2].dispatchEvent({ type: 'click', button: 0 });
  assert.equal(commitCalls, 1, 'Segmented click must commit once');
  assert.equal(selected, optHigh);
  assert.equal(lvEl.textContent, '高');
  env.body.appendChild(panel);
  inst.rescan();
  assert.equal(effSpan.textContent, 'High', 'Heavy _syncAgDom must sync menu row effort label on commit');

  inst.stop();
});

// ── Test 5: Direction A zero Claude dither canvas & 0fps idle guarantee ──
test('5. upstream-client (Direction A): Claude models render neutral 5-level segmented UI with 0 canvas elements, 0 rAFs, and 0 idle timers', () => {
  const env = createDomEnv({ virtualTimers: true });
  let canvasCount = 0;
  const origCreateEl = env.doc.createElement;
  env.doc.createElement = (tag) => {
    if (String(tag).toLowerCase() === 'canvas') canvasCount += 1;
    return origCreateEl(tag);
  };

  let curEffort = 'high';
  let seatSub = null;
  const container = env.makeEl('div', { className: 'ces-inline' });
  env.body.appendChild(container);
  const mount = upstreamLib.mountCodexEffortSlider({
    container,
    document: env.doc,
    window: env.win,
    seat: {
      isClaude: true,
      theme: 'claude',
      locked: false,
      effortLevels: [
        { effort: 'low', label: 'Low' },
        { effort: 'medium', label: 'Medium' },
        { effort: 'high', label: 'High' },
      ],
      get currentEffort() { return curEffort; },
      selectEffort(item) { curEffort = typeof item === 'string' ? item : item.effort; },
      subscribe(fn) { seatSub = fn; return () => { seatSub = null; }; },
    },
  });

  assert.equal(canvasCount, 0, 'Direction A must create 0 canvas elements for Claude');
  assert.equal(env.rafs.size, 0, 'Direction A must schedule 0 rAF loops');
  assert.equal(env.timers.size, 0, 'Direction A must schedule 0 idle timers');
  assert.equal(container.querySelectorAll('.ces-seg-btn').length, 5);

  curEffort = 'medium';
  seatSub?.();
  assert.equal(container.querySelector('.ces-root').getAttribute('data-ces-active-slot'), 'medium');
  assert.equal(env.rafs.size, 0);
  assert.equal(env.timers.size, 0);

  mount.unmount();
  assert.equal(env.rafs.size, 0);
  assert.equal(env.timers.size, 0);
});

// ── Test 6: slider-coexist anti-self-MO + Direction A model-glyph-crystal 0 rAF + Channel 1 budget ──
test('6. slider-coexist skips self-injected glyphs/owned nodes in open menu, model-glyph-crystal schedules 0 rAFs, and Channel 1 stays < 685,000 B', () => {
  const env = createDomEnv();
  const panel = env.makeEl('div', { attrs: { 'data-testid': 'model-selector-panel' } });
  const row = env.makeEl('div', { attrs: { role: 'menuitem' } });
  const grp = env.makeEl('span', { attrs: { 'data-testid': 'model-selector-effort-group', 'data-model-base': 'Gemini 4 Carbon' }, text: 'Gemini 4 Carbon' });
  row.appendChild(grp);
  panel.appendChild(row);
  env.body.appendChild(panel);

  const ctl = sliderCoexist.createEffortSliderController({ window: env.win, document: env.doc });
  ctl.sync({ effortSliderModule: 'on' });
  const mo = env.observers[0];
  const baseScans = ctl.getState().perfStats.executedScans;

  // 1) Self-injected .ag-cs-panel-row-glyph & [data-ag-owned="1"] inserted into open menu row -> 0 rescans
  const glyph = env.makeEl('span', { className: 'ag-cs-model-glyph ag-cs-panel-row-glyph', attrs: { 'data-ag-owned': '1' } });
  const ownedBar = env.makeEl('div', { attrs: { 'data-ag-owned': '1' } });
  const cesSec = env.makeEl('div', { className: 'ces-ag-section' });
  const unrelatedDiv = env.makeEl('div');
  env.body.appendChild(unrelatedDiv);

  for (let i = 0; i < 20; i++) {
    mo.trigger([{ type: 'childList', target: row, addedNodes: [glyph], removedNodes: [] }]);
    mo.trigger([{ type: 'childList', target: panel, addedNodes: [ownedBar], removedNodes: [] }]);
    mo.trigger([{ type: 'childList', target: panel, addedNodes: [cesSec], removedNodes: [] }]);
    mo.trigger([{ type: 'childList', target: unrelatedDiv, addedNodes: [], removedNodes: [] }]);
  }
  assert.equal(ctl.getState().perfStats.executedScans, baseScans, 'Self-injected glyphs, ces-ag-section & unrelated nodes must trigger 0 rescans while menu is open');

  // Genuine submenu [role="menu"] insertion MUST still trigger immediate scan
  const subMenu = env.makeEl('div', { attrs: { role: 'menu' } });
  mo.trigger([{ type: 'childList', target: env.body, addedNodes: [subMenu], removedNodes: [] }]);
  assert.equal(ctl.getState().perfStats.executedScans, baseScans + 1, 'Genuine submenu insertion must still trigger scan');
  ctl.destroy();

  // 2) Direction A model-glyph-crystal schedules 0 rAFs and mounts 0 crystal tracks
  const mgcEnv = createDomEnv();
  const mPanel = mgcEnv.makeEl('div', { attrs: { 'data-testid': 'model-selector-panel', 'data-ces-orch-tunable': 'true' } });
  const orchRow = mgcEnv.makeEl('div', { attrs: { role: 'menuitem', 'data-testid': 'model-selector-orchestrator', 'data-ces-model-selected': 'true' }, text: 'Orchestrator' });
  mPanel.appendChild(orchRow);
  mgcEnv.body.appendChild(mPanel);

  const prevDoc = globalThis.document;
  const prevPerf = globalThis.performance;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCaf = globalThis.cancelAnimationFrame;
  globalThis.document = mgcEnv.doc;
  globalThis.performance = mgcEnv.win.performance;
  globalThis.requestAnimationFrame = mgcEnv.win.requestAnimationFrame;
  globalThis.cancelAnimationFrame = mgcEnv.win.cancelAnimationFrame;
  try {
    const mCtl = mgcMod.createModelGlyphCrystalController({
      animatedIcons: null,
      crystalPrismCore: null,
      isDestroyed: () => false,
      isComposerRestyleEnabled: () => true,
      isZh: () => true,
      isDarkTheme: () => true,
      motionReduced: () => false,
      getMinFrameGapMs: () => 0,
      canMountRealCanvas: () => true,
      getLastPointerPos: () => ({ x: 110, y: 110 }),
      setAttrIfChanged: (el, k, v) => el.setAttribute(k, v),
    });
    mCtl.syncModelSelectorPanel({ brand: 'antigravity', tier: 'auto', isOrchestrator: true });
    mCtl.setCrystalPointerClient(112, 112);
    assert.equal(mgcEnv.rafs.size, 0, 'Direction A model-glyph-crystal must schedule 0 rAFs');
    assert.equal(mCtl.getActiveCrystalTrack(), null);
    mCtl.teardownCrystalMount();
  } finally {
    globalThis.document = prevDoc;
    globalThis.performance = prevPerf;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCaf;
  }

  // 3) Channel 1 bundle stays strictly < 685,000 B & parses cleanly
  const expr = cdp.buildInjectExpression(cdp.DEFAULT_CONFIG);
  const bytes = Buffer.byteLength(expr, 'utf8');
  assert.ok(bytes < 685000, `Channel 1 bundle must stay < 685,000 B, got ${bytes} B`);
  assert.doesNotThrow(() => new vm.Script(expr), 'Channel 1 bundle must parse cleanly');
});

// ── Test 7: P1-2 Orchestrator L2 planner switch syncs brand color, 5-level control & __agPrism.sync() ──
test('7. upstream-client (P1-2): Orchestrator L2 planner switch triggers __agPrism.sync() and switches 5-level control cleanly for non-tunable planner', () => {
  const env = createDomEnv();
  let prismSyncCalls = 0;
  env.win.__agPrism = { sync() { prismSyncCalls += 1; } };

  const neonLow = { label: 'Gemini 4 Neon (Low)', modelId: 'n-low', value: 11 };
  const neonHigh = { label: 'Gemini 4 Neon (High)', modelId: 'n-high', value: 12 };
  const opusLow = { label: 'Claude Opus 5.5 (Low)', modelId: 'c-low', value: 21 };
  const opusHigh = { label: 'Claude Opus 5.5 (High)', modelId: 'c-high', value: 22 };
  const autoSingle = { label: 'Gemini Auto', modelId: 'g-auto', value: 31 };
  const orchOpt = { label: 'Orchestrator', modelId: 'orch', value: 100 };
  const planners = [neonLow, neonHigh, opusLow, opusHigh, autoSingle];
  const plannerIdx = new Map([
    ['gemini-4-neon', new Map([['low', neonLow], ['high', neonHigh]])],
    ['claude-opus-5-5', new Map([['low', opusLow], ['high', opusHigh]])],
  ]);

  let selectedModel = orchOpt;
  const selectorCtx = {
    effortIndex: plannerIdx,
    modelOptions: [...planners, orchOpt],
    get selectedModel() { return selectedModel; },
    setIsOpen() {},
    orchestratorPlanners: planners,
    orchestratorPlannerIndex: plannerIdx,
    orchestratorDefaultPlanner: neonHigh,
    orchestratorPick: {
      model: neonHigh.value,
      select(v) { this.model = v; },
    },
    setModelConfigByLabelForConversation(lbl) {
      selectedModel = [orchOpt, ...planners].find((o) => o.label === lbl) || selectedModel;
    },
  };

  const trigger = env.makeEl('button', { attrs: { 'data-testid': 'model-selector-trigger' } });
  const trigSpan = env.makeEl('span', { className: 'min-w-0', text: 'Orchestrator' });
  trigger.appendChild(trigSpan);
  env.body.appendChild(trigger);

  const panel = env.makeEl('div', { attrs: { 'data-testid': 'model-selector-panel' } });
  const listWrap = env.makeEl('div');
  const orchRow = env.makeEl('div', { attrs: { role: 'menuitem', 'data-testid': 'model-selector-orchestrator' }, text: 'Orchestrator' });
  listWrap.appendChild(orchRow);
  panel.appendChild(listWrap);
  env.body.appendChild(panel);
  panel.__reactFiber$p12 = { memoizedProps: { value: selectorCtx }, return: null };
  trigger.__reactFiber$p12 = { memoizedProps: { value: selectorCtx }, return: null };

  const inst = upstreamLib.installAntigravityObserver({ document: env.doc, window: env.win, MutationObserver: env.win.MutationObserver });
  assert.equal(panel.querySelector('.ces-ag-section'), null, 'host model menu must not mount segmented effort section');
  assert.equal(trigger.getAttribute('data-ces-orch-b'), 'gemini');
  assert.equal(panel.getAttribute('data-ces-orch-tunable'), 'true');

  // Mount L2 submenu with Claude planner and non-tunable Gemini Auto planner
  const subOverlay = env.makeEl('div', { className: 'agy-overlay' });
  const subMenu = env.makeEl('div', { attrs: { role: 'menu' } });
  const subNeon = env.makeEl('div', { attrs: { role: 'menuitemradio' }, text: 'Gemini 4 Neon High' });
  const subClaude = env.makeEl('div', { attrs: { role: 'menuitemradio' }, text: 'Claude Opus 5.5 High' });
  const subAuto = env.makeEl('div', { attrs: { role: 'menuitemradio' }, text: 'Gemini Auto' });
  subMenu.appendChild(subNeon);
  subMenu.appendChild(subClaude);
  subMenu.appendChild(subAuto);
  subOverlay.appendChild(subMenu);
  env.body.appendChild(subOverlay);
  inst.rescan();

  // 1) Switch Orchestrator planner from Gemini -> Claude while staying in Orchestrator mode (a.need === false)
  const syncBeforeClaude = prismSyncCalls;
  subMenu.dispatchEvent({ type: 'click', target: subClaude });
  assert.equal(trigger.getAttribute('data-ces-orch-b'), 'claude', 'Trigger brand attr must switch to claude immediately');
  assert.equal(panel.getAttribute('data-ces-orch-tunable'), 'true');
  assert.ok(prismSyncCalls > syncBeforeClaude, 'onCk must invoke win.__agPrism.sync() to refresh trigger badge');

  // 2) Adjusting effort via Effort Card (keyboard Home) must also invoke win.__agPrism.sync()
  panel.remove();
  subOverlay.remove();
  inst.rescan();
  trigger.dispatchEvent({ type: 'click', button: 0, bubbles: true, cancelable: true });
  const orchCard = env.doc.querySelector('.ces-eff-card');
  assert.ok(orchCard, 'Orchestrator Effort Card must open on trigger click');
  const syncBeforeEff = prismSyncCalls;
  const sliderRoot = orchCard.querySelector('.ces-root');
  sliderRoot.dispatchEvent({ type: 'keydown', key: 'Home' });
  assert.ok(prismSyncCalls > syncBeforeEff, 'Effort Card commit must invoke win.__agPrism.sync()');

  // 3) Reopen L2 submenu and switch back from tunable Claude planner to non-tunable single-tier Gemini Auto planner
  env.body.appendChild(panel);
  env.body.appendChild(subOverlay);
  inst.rescan();
  const syncBeforeAuto = prismSyncCalls;
  subMenu.dispatchEvent({ type: 'click', target: subAuto });
  assert.equal(panel.hasAttribute('data-ces-orch-tunable'), false, 'data-ces-orch-tunable must be removed for non-tunable planner');
  assert.equal(panel.hasAttribute('data-ag-cs-orch-active'), false, 'retired data-ag-cs-orch-active must not be set');
  assert.ok(prismSyncCalls > syncBeforeAuto, 'switching to Auto planner must invoke win.__agPrism.sync()');

  // Opening Effort Card for non-tunable Gemini Auto planner shows locked state cleanly
  panel.remove();
  subOverlay.remove();
  inst.rescan();
  trigger.dispatchEvent({ type: 'click', button: 0, bubbles: true, cancelable: true });
  const autoCard = env.doc.querySelector('.ces-eff-card');
  assert.ok(autoCard);
  const autoTrack = autoCard.querySelector('.ces-root');
  assert.equal(autoTrack.getAttribute('data-ces-locked'), 'true');
  assert.equal(autoTrack.getAttribute('aria-disabled'), 'true');
  assert.equal(autoCard.querySelector('.ces-eff-lv').textContent, '自动');

  inst.stop();
});

// ── Test 8: P1-3 slider-coexist MDL_SEL, P1-5 ui-runtime title scan, Direction A click immunity to scale(.965) ──
test('8. P2-1/P1-3/P1-5 regressions: 5-level button clicks are unaffected by scale(.965) & blur; slider-coexist accepts fallback trigger & context-menu-submenu-popup; ui-runtime triggers title scan on flags.s/g/o', () => {
  // (a) Direction A segmented clicks do not rely on track geometry or drag state under scale(.965)
  const env = createDomEnv();
  const container = env.makeEl('div', { className: 'ces-inline' });
  env.body.appendChild(container);
  const picked = [];
  const mount = upstreamLib.mountCodexEffortSlider({
    container,
    document: env.doc,
    window: env.win,
    seat: {
      isClaude: false,
      locked: false,
      effortLevels: [
        { effort: 'low', label: 'Low' },
        { effort: 'high', label: 'High' },
      ],
      currentEffort: 'low',
      selectEffort(it) { picked.push(it.effort); },
    },
  });
  const btns = container.querySelectorAll('.ces-seg-btn');
  btns[3].dispatchEvent({ type: 'click', button: 0 });
  assert.deepEqual(picked, ['high'], 'Segmented button click commits directly regardless of overlay transform');
  mount.unmount();

  // (b) P1-3: slider-coexist MDL_SEL covers fallback button[aria-label^="Select model"] & [data-testid="context-menu-submenu-popup"]
  const cEnv = createDomEnv();
  const fbTrig = cEnv.makeEl('button', { attrs: { 'aria-label': 'Select model: Claude' }, text: 'Claude Opus 4.6 (Medium)' });
  cEnv.body.appendChild(fbTrig);
  const ctl = sliderCoexist.createEffortSliderController({ window: cEnv.win, document: cEnv.doc });
  ctl.sync({ effortSliderModule: 'on' });
  const mo = cEnv.observers[0];
  const baseScans = ctl.getState().perfStats.executedScans;

  // characterData mutation on text node inside fallback Select model button must NOT be dropped
  const fakeTextNode = { nodeType: 3, parentElement: fbTrig };
  mo.trigger([{ type: 'characterData', target: fakeTextNode, addedNodes: [], removedNodes: [] }]);
  assert.equal(ctl.getState().perfStats.executedScans, baseScans + 1, 'Fallback Select model trigger characterData mutation must pass touchesModel');

  // Open model menu, then insert portal submenu with ONLY data-testid="context-menu-submenu-popup" (no role="menu" / .agy-overlay)
  const mPanel = cEnv.makeEl('div', { attrs: { 'data-testid': 'model-selector-panel' } });
  cEnv.body.appendChild(mPanel);
  mo.trigger([{ type: 'childList', target: cEnv.body, addedNodes: [mPanel], removedNodes: [] }]);
  const scansAfterPanel = ctl.getState().perfStats.executedScans;

  const subPopup = cEnv.makeEl('div', { attrs: { 'data-testid': 'context-menu-submenu-popup' } });
  mo.trigger([{ type: 'childList', target: cEnv.body, addedNodes: [subPopup], removedNodes: [] }]);
  assert.equal(ctl.getState().perfStats.executedScans, scansAfterPanel + 1, 'context-menu-submenu-popup without role="menu" must trigger immediate scan');
  ctl.destroy();

  // (c) P1-5: ui-runtime.js triggers W.__agPrismThought?.scan?.() on sidebar/history/overlay flags (flags.s || flags.g || flags.o) when getTranslateTitles() is active
  const uiSrc = fs.readFileSync(path.join(ROOT, 'ui-runtime.js'), 'utf8');
  assert.match(
    uiSrc,
    /\(\(flags\.s\s*\|\|\s*flags\.g\s*\|\|\s*flags\.o\)\s*&&\s*W\.__agPrismThought\?\.getTranslateTitles\?\.\(\)\)/,
    'ui-runtime.js must trigger thought title scan incrementally on flags.s || flags.g || flags.o when getTranslateTitles() is enabled'
  );
});

// ── Test 9: Antigravity v2.34 Lexical typeahead-item-* slash menu (no listbox, bare label, inner onClickCapture target) ──
test('9. context-menu-btw: matches Antigravity v2.34 typeahead-item-* options with bare menu-option-label, skips category/planner, and clicks inner label/row', async () => {
  const env = createDomEnv();
  const box = env.makeEl('div', { attrs: { 'data-testid': 'agent-input-box' } });
  const ed = env.makeEl('div', { attrs: { contenteditable: 'true' } });
  const sendBtn = env.makeEl('button', { attrs: { 'data-testid': 'input-send-button' } });
  let sendClicks = 0;
  sendBtn.addEventListener('click', () => { sendClicks += 1; });
  box.appendChild(ed);
  box.appendChild(sendBtn);
  env.body.appendChild(box);

  // Portal container WITHOUT [role="listbox"] or [data-testid="slash-command-menu"] (exact v2.34 structure)
  const portal = env.makeEl('div', { className: 'agy-overlay' });
  env.body.appendChild(portal);

  const selectedCommands = [];
  const mountTypeaheadMenu = (items) => {
    portal.children.length = 0;
    items.forEach((it, idx) => {
      const opt = env.makeEl('div', { attrs: { id: `typeahead-item-${idx}`, role: 'option', 'aria-selected': idx === 0 ? 'true' : 'false' } });
      const row = env.makeEl('div', {
        attrs: it.category ? { 'data-testid': 'menu-category-row', 'aria-disabled': 'true' } : {},
        className: 'flex w-full cursor-pointer',
      });
      const lbl = env.makeEl('span', { attrs: { 'data-testid': 'menu-option-label' }, text: it.label });
      const desc = env.makeEl('span', { attrs: { 'data-testid': 'menu-option-description' }, text: it.desc || '' });
      // Host attaches React onClickCapture on inner row (clicking outer opt alone never hits it!)
      lbl.addEventListener('click', () => {
        if (!it.category) {
          selectedCommands.push(it.label);
          ed.textContent = `[SLASH_CHIP:${it.label}] `;
          portal.children.length = 0;
        }
      });
      row.appendChild(lbl);
      row.appendChild(desc);
      opt.appendChild(row);
      portal.appendChild(opt);
    });
  };

  env.setExecCommandHandler((cmd, val) => {
    if (cmd !== 'insertText') return false;
    Promise.resolve().then(() => {
      ed.textContent = (ed.textContent || '') + String(val);
      if (val === '/compact') {
        mountTypeaheadMenu([
          { label: 'Commands', category: true },
          { label: 'compact', desc: 'Compact conversation context' },
        ]);
      } else if (val === '/plan') {
        mountTypeaheadMenu([
          { label: 'planner', desc: 'Distractor' },
          { label: 'plan', desc: 'Create step-by-step plan' },
        ]);
      }
    });
    return true;
  });

  const ctl = ctxMenuMod.createContextMenuController({
    doc: env.doc, win: env.win, nav: env.win.navigator, loc: env.win.location, stepDelayMs: 5,
  });

  const cRes = await ctl.triggerSlashCommand('/compact', '');
  assert.deepEqual(cRes, { ok: true, command: '/compact', pickedFromMenu: true, hasQuote: false, submitMethod: 'click-send-button' });
  assert.deepEqual(selectedCommands, ['compact']);
  assert.equal(ed.textContent, '[SLASH_CHIP:compact] ');
  assert.equal(sendClicks, 1);

  ed.textContent = '';
  const pRes = await ctl.triggerSlashCommand('/plan', 'Need architecture review');
  assert.deepEqual(pRes, { ok: true, command: '/plan', pickedFromMenu: true, hasQuote: true, submitMethod: 'click-send-button' });
  assert.deepEqual(selectedCommands, ['compact', 'plan']);
  assert.equal(ed.textContent, '[SLASH_CHIP:plan] \nNeed architecture review');
  assert.equal(sendClicks, 2);

  ctl.destroy();
});

// ── Test 10: Issue #31 anti-flicker & first-frame anti-translation regression ──
test('10. upstream-client (Issue #31): _mntSec stamps 5+1 no-translate attrs before DOM insertion, bilingual synonyms (Medium <-> 中) never trigger rise flicker, real tier change updates with bounded <=22% rise & overflow-y:clip margin', () => {
  const REQUIRED_NO_TR_ATTRS = [
    ['data-ag-i18n-skip', '1'],
    ['data-ag-no-tr', '1'],
    ['data-no-translate', '1'],
    ['data-translate', 'no'],
    ['translate', 'no'],
  ];
  const assertNoTrComplete = (el, name) => {
    assert.ok(el, `${name} must exist`);
    for (const [k, v] of REQUIRED_NO_TR_ATTRS) {
      assert.equal(el.getAttribute(k), v, `${name} must carry ${k}="${v}" on first frame`);
    }
    assert.equal(el.classList.contains('notranslate'), true, `${name} must carry class "notranslate" on first frame`);
  };

  // (a) Verify _mntSec stamps full 5+1 anti-translation attributes synchronously BEFORE inserting into panel (without slider-coexist)
  const env = createDomEnv({ virtualTimers: true });
  const optLow = { label: 'Gemini 4 Hydrogen (Low)', modelId: 'h-low', value: 1 };
  const optMed = { label: 'Gemini 4 Hydrogen (Medium)', modelId: 'h-med', value: 2 };
  const optHigh = { label: 'Gemini 4 Hydrogen (High)', modelId: 'h-high', value: 3 };
  let selected = optMed;

  const panel = env.makeEl('div', { attrs: { 'data-testid': 'model-selector-panel' } });
  const listWrap = env.makeEl('div');
  const rowItem = env.makeEl('div', { attrs: { role: 'menuitem' } });
  const grpSpan = env.makeEl('span', {
    attrs: { 'data-testid': 'model-selector-effort-group', 'data-model-base': 'Gemini 4 Hydrogen' },
    text: 'Gemini 4 Hydrogen',
  });
  const effSpan = env.makeEl('span', { text: '中' });
  rowItem.appendChild(grpSpan);
  rowItem.appendChild(effSpan);
  listWrap.appendChild(rowItem);
  panel.appendChild(listWrap);
  const viewUsageRow = env.makeEl('div', { text: '查看用量明细' });
  panel.appendChild(viewUsageRow);
  env.body.appendChild(panel);

  const selectorCtx = {
    effortIndex: new Map([['Gemini 4 Hydrogen', new Map([['low', optLow], ['medium', optMed], ['high', optHigh]])]]),
    modelOptions: [optLow, optMed, optHigh],
    get selectedModel() { return selected; },
    setIsOpen() {},
    setModelConfigByLabelForConversation(lbl) {
      selected = [optLow, optMed, optHigh].find((o) => o.label === lbl) || selected;
    },
  };
  const trig = env.makeEl('button', { attrs: { 'data-testid': 'model-selector-trigger' }, text: 'Gemini 4 Hydrogen Medium' });
  env.body.appendChild(trig);
  panel.__reactFiber$issue31 = { memoizedProps: { value: selectorCtx }, return: null };
  trig.__reactFiber$issue31 = { memoizedProps: { value: selectorCtx }, return: null };

  // Intercept insertBefore to assert first-frame attributes exist BEFORE external i18n MutationObserver can react
  let insertedHeadingOk = false;
  const origInsertBefore = panel.insertBefore.bind(panel);
  panel.insertBefore = (node, ref) => {
    if (node.classList.contains('ces-menu-heading')) {
      assertNoTrComplete(node, '.ces-menu-heading (pre-insert)');
      insertedHeadingOk = true;
    }
    return origInsertBefore(node, ref);
  };

  let insertedCardOk = false;
  const origAppendChild = env.body.appendChild.bind(env.body);
  env.body.appendChild = (node) => {
    if (node && node.classList && node.classList.contains('ces-eff-card')) {
      assertNoTrComplete(node, '.ces-eff-card (pre-insert)');
      assertNoTrComplete(node.querySelector('.ces-eff-top'), '.ces-eff-top (pre-insert)');
      assertNoTrComplete(node.querySelector('.ces-eff-lv'), '.ces-eff-lv (pre-insert)');
      assertNoTrComplete(node.querySelector('.ces-eff-model-link'), '.ces-eff-model-link (pre-insert)');
      assertNoTrComplete(node.querySelector('.ces-seg-group'), '.ces-seg-group (pre-insert)');
      assertNoTrComplete(node.querySelector('.ces-seg-btn'), '.ces-seg-btn (pre-insert)');
      insertedCardOk = true;
    }
    return origAppendChild(node);
  };

  const agObs = upstreamLib.installAntigravityObserver({
    document: env.doc,
    window: env.win,
    MutationObserver: env.win.MutationObserver,
  });
  assert.equal(insertedHeadingOk, true, '_mntSec must stamp 5+1 anti-translation attributes on .ces-menu-heading synchronously before DOM insertion');
  assert.equal(panel.firstElementChild.classList.contains('ces-menu-heading'), true, 'Direction A mounts menu heading at the top of model-selector-panel');
  assert.equal(panel.querySelector('.ces-ag-section'), null, 'Host model menu must not mount .ces-ag-section');

  panel.remove();
  agObs.rescan();
  trig.dispatchEvent({ type: 'click', button: 0, bubbles: true, cancelable: true });
  assert.equal(insertedCardOk, true, 'Effort Card must stamp 5+1 anti-translation attributes synchronously before DOM insertion');
  assert.equal(env.doc.getElementById('ag-codex-effort-slider-styles'), null, 'Direction A injects 0 inline <style id="ag-codex-effort-slider-styles"> tags');
  const styleCss = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.ok(styleCss.includes('.ces-seg-group') && styleCss.includes('.ces-seg-btn') && styleCss.includes('.ces-eff-card'), 'Direction A card & segmented styles live in style.css');

  agObs.stop();

  // (b) Bilingual synonym oscillation (Medium <-> 中 <-> 中等 <-> Medium) must NEVER cause ping-pong overwrites or legacy rise animation
  const mEnv = createDomEnv({ virtualTimers: true });
  mEnv.html.setAttribute('data-ag-cs-lang', 'en');
  const rowEl = mEnv.makeEl('div', { className: 'ces-ag-effort-row' });
  const valEl = mEnv.makeEl('span', { className: 'ces-ag-effort-value' });
  const container = mEnv.makeEl('div', { className: 'ces-inline' });
  rowEl.appendChild(valEl);
  rowEl.appendChild(container);
  mEnv.body.appendChild(rowEl);

  let seatLabelMed = 'Medium';
  let seatLabelHigh = 'High';
  let curEffort = 'medium';
  let seatLevelsUseEmptyKey = false;
  const mount = upstreamLib.mountCodexEffortSlider({
    container,
    row: rowEl,
    valueElement: valEl,
    document: mEnv.doc,
    window: mEnv.win,
    seat: {
      isClaude: false,
      locked: false,
      get effortLevels() {
        return [
          { effort: seatLevelsUseEmptyKey ? '' : 'low', label: 'Low' },
          { effort: seatLevelsUseEmptyKey ? '' : 'medium', label: seatLabelMed },
          { effort: seatLevelsUseEmptyKey ? '' : 'high', label: seatLabelHigh },
        ];
      },
      get currentEffort() { return curEffort; },
      selectEffort() {},
    },
  });

  assert.equal(valEl.textContent, 'Medium');
  assert.equal(valEl.classList.contains('ces-text-rise'), false);

  // Alternate seat label & external DOM text between bilingual equivalents: Medium <-> 中 <-> 中等 <-> Medium
  for (const [nextSeatLbl, domRewrite] of [
    ['中', '中'],
    ['Medium', '中'],
    ['中等', '中等'],
    ['Medium', 'Medium'],
    ['（中）', '（中）'],
    ['Medium', '中'],
  ]) {
    seatLabelMed = nextSeatLbl;
    valEl.textContent = domRewrite;
    mount.refresh();
    mEnv.flushRafs(16);
    assert.equal(valEl.textContent, domRewrite, `Bilingual synonym "${nextSeatLbl}" must not overwrite external translation`);
    assert.equal(valEl.classList.contains('ces-text-rise'), false, `Bilingual synonym "${nextSeatLbl}" must not add ces-text-rise`);
    assert.equal(valEl.classList.contains('is-claude-changing'), false, `Bilingual synonym "${nextSeatLbl}" must not add is-claude-changing`);
  }

  // (c) Real tier change (Medium -> High) updates text cleanly without glow/rise flicker
  seatLevelsUseEmptyKey = false;
  seatLabelMed = 'Medium';
  seatLabelHigh = 'High';
  curEffort = 'high';
  mount.refresh();
  assert.equal(valEl.textContent, 'High', 'Real tier change Medium -> High must update value text');
  assert.equal(valEl.classList.contains('ces-text-rise'), false, 'Direction A must not play legacy rise animation');

  // Repeated refreshes at High (including High <-> 高 synonym) preserve external text cleanly
  seatLabelHigh = '高';
  valEl.textContent = '高';
  mount.refresh();
  assert.equal(valEl.textContent, '高');
  seatLabelHigh = 'High';
  mount.refresh();
  assert.equal(valEl.textContent, '高');

  mount.unmount();
  assert.equal(valEl.__cesLastLabel, undefined);
  assert.equal(valEl.__cesLastKey, undefined);
});

// ── Test 11: Red-team #255 P1 #6 (Adaptive + fixed locked key) & P1 #7 (markNoTranslate idempotence + pre-insert 5+1 on segmented buttons) ──
test('11. Red-team #255 P1 #6/#7: Adaptive <-> 自适应 zero-flicker, Medium -> Adaptive / GPT-OSS 120B (sE="fixed") never stalls, markNoTranslate is idempotent (0 redundant setAttribute), and Direction A buttons carry 5+1 pre-insert', () => {
  const REQUIRED_NO_TR_ATTRS = [
    ['data-ag-i18n-skip', '1'],
    ['data-ag-no-tr', '1'],
    ['data-no-translate', '1'],
    ['data-translate', 'no'],
    ['translate', 'no'],
  ];

  // (a) slider-coexist EFF_MAP & EFF_LABELS map Adaptive / 自适应 / 自適應 cleanly
  for (const raw of ['Claude Sonnet (Adaptive)', 'Claude Sonnet (自适应)', 'Claude Sonnet (自適應)']) {
    const parsed = sliderCoexist.parseLocalizedModelLabel(raw);
    assert.equal(parsed.effort, 'adaptive', `${raw} must map to effort="adaptive"`);
    assert.equal(parsed.effortLabel, 'Adaptive', `${raw} must map to effortLabel="Adaptive"`);
    assert.equal(parsed.canonicalLabel, 'Claude Sonnet (Adaptive)');
  }

  // (b) Adaptive <-> 自适应 <-> 自適應 zero-flicker, Medium -> Adaptive (even with fallback effort="medium"), and Medium -> GPT-OSS 120B (locked single-tier)
  const mEnv = createDomEnv({ virtualTimers: true });
  mEnv.html.setAttribute('data-ag-cs-lang', 'en');
  const rowEl = mEnv.makeEl('div', { className: 'ces-ag-effort-row' });
  const valEl = mEnv.makeEl('span', { className: 'ces-ag-effort-value' });
  const container = mEnv.makeEl('div', { className: 'ces-inline' });
  rowEl.appendChild(valEl);
  rowEl.appendChild(container);
  mEnv.body.appendChild(rowEl);

  let curLevels = [
    { effort: 'low', label: 'Low' },
    { effort: 'medium', label: 'Medium' },
    { effort: 'high', label: 'High' },
  ];
  let curEffort = 'medium';
  let curLocked = false;
  const mount = upstreamLib.mountCodexEffortSlider({
    container,
    row: rowEl,
    valueElement: valEl,
    document: mEnv.doc,
    window: mEnv.win,
    seat: {
      isClaude: false,
      get locked() { return curLocked; },
      get effortLevels() { return curLevels; },
      get currentEffort() { return curEffort; },
      selectEffort() {},
    },
  });
  assert.equal(valEl.textContent, 'Medium');

  // Switch Medium -> Adaptive (even if seat reports fallback effort="medium") -> MUST NOT stall on "Medium"
  curLevels = [
    { effort: 'medium', label: 'Adaptive' },
    { effort: 'high', label: 'High' },
  ];
  curEffort = 'medium';
  mount.refresh();
  assert.equal(valEl.textContent, 'Adaptive', 'Medium -> Adaptive must update value text even when seat effort falls back to "medium"');

  // Bilingual Adaptive <-> 自适应 <-> 自適應 oscillation -> 0 ping-pong overwrites
  for (const [seatLbl, domTxt] of [
    ['自适应', '自适应'],
    ['Adaptive', '自适应'],
    ['自適應', '自適應'],
    ['Adaptive', 'Adaptive'],
  ]) {
    curLevels = [{ effort: 'adaptive', label: seatLbl }, { effort: 'high', label: 'High' }];
    curEffort = 'adaptive';
    valEl.textContent = domTxt;
    mount.refresh();
    mEnv.flushRafs(16);
    assert.equal(valEl.textContent, domTxt, `Adaptive synonym "${seatLbl}" must preserve localized DOM text`);
  }

  // Switch back to Medium, then switch to unparenthesized single-tier locked model GPT-OSS 120B (sE="fixed")
  curLevels = [{ effort: 'low', label: 'Low' }, { effort: 'medium', label: 'Medium' }];
  curEffort = 'medium';
  curLocked = false;
  mount.refresh();
  assert.equal(valEl.textContent, 'Medium');

  const gptOssSingle = { label: 'GPT-OSS 120B', modelId: 'gpt-oss-120b', value: 901 };
  const gptProf = upstreamLib.resolveModelEffortProfile(
    { effortIndex: new Map(), modelOptions: [gptOssSingle], selectedModel: gptOssSingle },
    gptOssSingle,
    null,
    null,
    mEnv.doc,
    mEnv.win
  );
  assert.equal(gptProf.locked, true);
  assert.equal(gptProf.currentEffort, 'fixed', 'Unparenthesized single-tier locked model must use sE="fixed" instead of "medium"');
  assert.equal(gptProf.levels[0].effort, 'fixed');

  curLevels = gptProf.levels;
  curEffort = gptProf.currentEffort;
  curLocked = gptProf.locked;
  mount.refresh();
  assert.equal(valEl.textContent, gptProf.currentLabel, 'Medium -> GPT-OSS 120B must update value text to Fixed/固定 (no "medium" key collision)');

  // Also switch Medium -> unknown unmapped label "Turbo" (even with effort="medium") -> !_sameEffTxt updates cleanly
  curLevels = [{ effort: 'medium', label: 'Medium' }];
  curEffort = 'medium';
  curLocked = false;
  mount.refresh();
  assert.equal(valEl.textContent, 'Medium');
  curLevels = [{ effort: 'medium', label: 'Turbo' }];
  curEffort = 'medium';
  mount.refresh();
  assert.equal(valEl.textContent, 'Turbo', 'Medium -> unknown label must still update text via !_sameEffTxt guard');
  mount.unmount();

  // (c) P1 #7: markNoTranslate idempotence — 0 redundant setAttribute / classList.add on already-marked nodes, incremental fill on partial nodes
  const nEnv = createDomEnv();
  const node = nEnv.makeEl('div', { className: 'ces-ag-effort-row' });
  let setAttrCount = 0;
  let clsAddCount = 0;
  const origSetAttr = node.setAttribute.bind(node);
  const origClsAdd = node.classList.add.bind(node.classList);
  node.setAttribute = (k, v) => { setAttrCount += 1; return origSetAttr(k, v); };
  node.classList.add = (...cs) => { clsAddCount += 1; return origClsAdd(...cs); };

  upstreamLib.markNoTranslate(node);
  assert.ok(setAttrCount >= 5, 'First markNoTranslate call stamps all anti-translation attributes');
  assert.equal(clsAddCount, 1);

  const afterFirstSet = setAttrCount;
  const afterFirstCls = clsAddCount;
  for (let i = 0; i < 10; i++) upstreamLib.markNoTranslate(node);
  assert.equal(setAttrCount, afterFirstSet, 'Repeated markNoTranslate calls must short-circuit with 0 setAttribute calls');
  assert.equal(clsAddCount, afterFirstCls, 'Repeated markNoTranslate calls must short-circuit with 0 classList.add calls');

  // Partial node (has 2 of 8 attrs + notranslate): only missing attrs are written
  const partialNode = nEnv.makeEl('span', { className: 'notranslate', attrs: { 'data-ag-i18n-skip': '1', translate: 'no' } });
  const writtenKeys = [];
  const origPSet = partialNode.setAttribute.bind(partialNode);
  partialNode.setAttribute = (k, v) => { writtenKeys.push(k); return origPSet(k, v); };
  upstreamLib.markNoTranslate(partialNode);
  assert.equal(writtenKeys.includes('data-ag-i18n-skip'), false, 'markNoTranslate must not rewrite already-equal data-ag-i18n-skip');
  assert.equal(writtenKeys.includes('translate'), false, 'markNoTranslate must not rewrite already-equal translate');
  assert.equal(writtenKeys.includes('data-antigravity-zh-skip'), true, 'markNoTranslate must fill missing attributes');

  // (d) P1 #7: Direction A segmented root & 5 buttons carry 5+1 anti-translation attributes BEFORE DOM insertion, and retired orchestrator-effort-bar is never mounted
  const segEnv = createDomEnv();
  const segHost = segEnv.makeEl('div', { className: 'ces-inline' });
  segEnv.body.appendChild(segHost);
  let checkedSegPreInsert = false;
  const origSegAppend = segHost.appendChild.bind(segHost);
  segHost.appendChild = (ch) => {
    if (ch.classList?.contains('ces-seg-group')) {
      for (const target of [ch, ...ch.querySelectorAll('.ces-seg-btn')]) {
        for (const [k, v] of REQUIRED_NO_TR_ATTRS) {
          assert.equal(target.getAttribute(k), v, `ces-seg node must carry ${k}="${v}" before insertion`);
        }
        assert.equal(target.classList.contains('notranslate'), true, 'ces-seg node must carry notranslate before insertion');
      }
      checkedSegPreInsert = true;
    }
    return origSegAppend(ch);
  };
  const segMount = upstreamLib.mountCodexEffortSlider({
    container: segHost,
    document: segEnv.doc,
    window: segEnv.win,
    seat: { effortLevels: [{ effort: 'low', label: 'Low' }, { effort: 'high', label: 'High' }], currentEffort: 'low', selectEffort() {} },
  });
  assert.equal(checkedSegPreInsert, true, 'ces-seg-group & buttons pre-insert 5+1 check must run');
  segMount.unmount();

  const mgcEnv = createDomEnv();
  const prevDoc = globalThis.document;
  globalThis.document = mgcEnv.doc;
  try {
    const panel = mgcEnv.makeEl('div', { attrs: { 'data-testid': 'model-selector-panel' } });
    const orchItem = mgcEnv.makeEl('div', { attrs: { role: 'menuitem', 'data-testid': 'model-selector-orchestrator', 'data-selected': 'true' }, text: 'Orchestrator' });
    panel.appendChild(orchItem);
    mgcEnv.body.appendChild(panel);
    const mCtl = mgcMod.createModelGlyphCrystalController({
      animatedIcons: null,
      crystalPrismCore: null,
      isDestroyed: () => false,
      isComposerRestyleEnabled: () => true,
      isZh: () => true,
      isDarkTheme: () => true,
      motionReduced: () => false,
      getMinFrameGapMs: () => 0,
      canMountRealCanvas: () => false,
      getLastPointerPos: () => null,
      setAttrIfChanged: (el, k, v) => el.setAttribute(k, v),
    });
    mCtl.syncModelSelectorPanel({ brand: 'antigravity', tier: 'auto', isOrchestrator: true });
    assert.equal(panel.querySelector('[data-testid="orchestrator-effort-bar"]'), null, 'Retired orchestrator-effort-bar must never mount in Direction A');
    mCtl.teardownCrystalMount();
  } finally {
    globalThis.document = prevDoc;
  }
});
