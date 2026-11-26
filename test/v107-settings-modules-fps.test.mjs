import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');

function makeEventBus() {
  const map = new Map();
  return {
    add(type, fn) {
      if (!map.has(type)) map.set(type, new Set());
      map.get(type).add(fn);
    },
    remove(type, fn) {
      map.get(type)?.delete(fn);
    },
    dispatch(type, ev = {}) {
      for (const fn of [...(map.get(type) || [])]) fn(ev);
    },
  };
}

function makeFakeClock(initialNow = 1000) {
  let now = initialNow;
  let seq = 1;
  const timers = new Map();
  const rafs = new Map();
  return {
    get now() { return now; },
    set now(v) { now = v; },
    timers,
    rafs,
    performance: { now: () => now },
    setTimeout(fn, ms = 0) {
      const id = seq++;
      const delay = Math.max(0, Number(ms) || 0);
      timers.set(id, { fn, ms: delay, due: now + delay });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    requestAnimationFrame(fn) {
      const id = seq++;
      rafs.set(id, fn);
      return id;
    },
    cancelAnimationFrame(id) {
      rafs.delete(id);
    },
    flushRafs(stepMs = 16) {
      now += stepMs;
      const list = [...rafs.entries()];
      rafs.clear();
      for (const [, fn] of list) fn(now);
      return list.length;
    },
    advanceTimers(deltaMs) {
      const target = now + deltaMs;
      while (true) {
        let next = null;
        for (const [id, t] of timers.entries()) {
          if (t.due <= target && (!next || t.due < next.t.due)) next = { id, t };
        }
        if (!next) break;
        now = next.t.due;
        timers.delete(next.id);
        next.t.fn();
      }
      now = target;
    },
  };
}

function createMiniDom() {
  function matchesSimple(el, rawSel) {
    if (!el || el.nodeType !== 1) return false;
    const sel = rawSel.trim();
    if (!sel) return false;
    let rem = sel;
    const notMatch = rem.match(/:not\(\[([a-zA-Z0-9_-]+)="([^"]+)"\]\)/);
    if (notMatch) {
      if (el.getAttribute(notMatch[1]) === notMatch[2]) return false;
      rem = rem.replace(notMatch[0], '');
    }
    const idMatch = rem.match(/#([a-zA-Z0-9_-]+)/);
    if (idMatch) {
      if (el.id !== idMatch[1]) return false;
      rem = rem.replace(idMatch[0], '');
    }
    const tagMatch = rem.match(/^[a-zA-Z0-9-]+/);
    if (tagMatch) {
      if (el.tagName.toLowerCase() !== tagMatch[0].toLowerCase()) return false;
      rem = rem.slice(tagMatch[0].length);
    }
    for (const cm of rem.matchAll(/\.([a-zA-Z0-9_-]+)/g)) {
      if (!el.classList.contains(cm[1])) return false;
    }
    rem = rem.replace(/\.[a-zA-Z0-9_-]+/g, '');
    for (const am of rem.matchAll(/\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]/g)) {
      if (!el.hasAttribute(am[1])) return false;
      if (am[2] !== undefined && el.getAttribute(am[1]) !== am[2]) return false;
    }
    return true;
  }

  function matchesList(el, selList) {
    return String(selList || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .some((part) => {
        if (!/\s/.test(part)) return matchesSimple(el, part);
        const toks = part.split(/\s+/);
        if (!matchesSimple(el, toks[toks.length - 1])) return false;
        let cur = el.parentElement;
        let idx = toks.length - 2;
        while (idx >= 0 && cur) {
          if (matchesSimple(cur, toks[idx])) idx -= 1;
          cur = cur.parentElement;
        }
        return idx < 0;
      });
  }

  function makeEl(tag) {
    const attrs = new Map();
    const classes = new Set();
    const styleProps = new Map();
    const bus = makeEventBus();
    const el = {
      nodeType: 1,
      tagName: String(tag).toUpperCase(),
      children: [],
      childNodes: [],
      parentNode: null,
      parentElement: null,
      isConnected: true,
      _text: '',
      style: {
        setProperty(k, v) { styleProps.set(k, String(v)); },
        getPropertyValue(k) { return styleProps.get(k) || ''; },
        removeProperty(k) { styleProps.delete(k); },
        get color() { return styleProps.get('color') || ''; },
        set color(v) { if (v) styleProps.set('color', String(v)); else styleProps.delete('color'); },
        get opacity() { return styleProps.get('opacity') || ''; },
        set opacity(v) { if (v) styleProps.set('opacity', String(v)); else styleProps.delete('opacity'); },
        get fontWeight() { return styleProps.get('fontWeight') || ''; },
        set fontWeight(v) { if (v) styleProps.set('fontWeight', String(v)); else styleProps.delete('fontWeight'); },
      },
      classList: {
        add(...cs) {
          for (const c of cs) if (c) classes.add(c);
          attrs.set('class', [...classes].join(' '));
        },
        remove(...cs) {
          for (const c of cs) classes.delete(c);
          const s = [...classes].join(' ');
          if (s) attrs.set('class', s);
          else attrs.delete('class');
        },
        contains(c) { return classes.has(c); },
      },
      get id() { return attrs.get('id') || ''; },
      set id(v) { if (v) attrs.set('id', String(v)); else attrs.delete('id'); },
      get className() { return attrs.get('class') || ''; },
      set className(v) {
        classes.clear();
        for (const c of String(v || '').split(/\s+/).filter(Boolean)) classes.add(c);
        if (classes.size) attrs.set('class', [...classes].join(' '));
        else attrs.delete('class');
      },
      get textContent() {
        if (el.children.length === 0) return el._text;
        return el._text + el.children.map((c) => c.textContent).join('');
      },
      set textContent(v) {
        el._text = String(v ?? '');
        for (const c of el.children) {
          c.parentNode = null;
          c.parentElement = null;
          c.isConnected = false;
        }
        el.children = [];
        el.childNodes = [];
      },
      set innerHTML(v) {
        el._innerHTML = String(v || '');
        el.children = [];
        el.childNodes = [];
        const span = makeEl('svg');
        span._html = el._innerHTML;
        span.cloneNode = () => makeEl('svg');
        el.appendChild(span);
      },
      get firstChild() { return el.children[0] || null; },
      get firstElementChild() { return el.children[0] || null; },
      get nextElementSibling() {
        if (!el.parentElement) return null;
        const idx = el.parentElement.children.indexOf(el);
        return idx >= 0 ? el.parentElement.children[idx + 1] || null : null;
      },
      setAttribute(k, v) {
        attrs.set(k, String(v));
        if (k === 'class') el.className = v;
      },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      hasAttribute(k) { return attrs.has(k); },
      removeAttribute(k) {
        attrs.delete(k);
        if (k === 'class') classes.clear();
      },
      appendChild(child) {
        if (child.parentNode) child.remove();
        child.parentNode = el;
        child.parentElement = el;
        child.isConnected = el.isConnected;
        el.children.push(child);
        el.childNodes.push(child);
        return child;
      },
      insertBefore(child, ref) {
        const idx = ref ? el.children.indexOf(ref) : -1;
        if (idx < 0) return el.appendChild(child);
        if (child.parentNode) child.remove();
        child.parentNode = el;
        child.parentElement = el;
        child.isConnected = el.isConnected;
        el.children.splice(idx, 0, child);
        el.childNodes.splice(idx, 0, child);
        return child;
      },
      removeChild(child) {
        const idx = el.children.indexOf(child);
        if (idx >= 0) {
          el.children.splice(idx, 1);
          el.childNodes.splice(idx, 1);
          child.parentNode = null;
          child.parentElement = null;
          child.isConnected = false;
        }
        return child;
      },
      remove() {
        if (el.parentNode) el.parentNode.removeChild(el);
      },
      contains(other) {
        let cur = other;
        while (cur) {
          if (cur === el) return true;
          cur = cur.parentNode;
        }
        return false;
      },
      closest(sel) {
        let cur = el;
        while (cur) {
          if (matchesList(cur, sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelector(sel) {
        return el.querySelectorAll(sel)[0] || null;
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (node) => {
          for (const ch of node.children || []) {
            if (matchesList(ch, sel)) out.push(ch);
            walk(ch);
          }
        };
        walk(el);
        return out;
      },
      getElementById(id) {
        let found = null;
        const walk = (node) => {
          for (const ch of node.children || []) {
            if (!found && ch.id === id) found = ch;
            if (!found) walk(ch);
          }
        };
        walk(el);
        return found;
      },
      addEventListener: (t, fn) => bus.add(t, fn),
      removeEventListener: (t, fn) => bus.remove(t, fn),
      dispatch: (t, ev) => bus.dispatch(t, ev),
    };
    return el;
  }

  const html = makeEl('html');
  const head = makeEl('head');
  const body = makeEl('body');
  html.appendChild(head);
  html.appendChild(body);

  const docBus = makeEventBus();
  const doc = {
    hidden: false,
    documentElement: html,
    head,
    body,
    createElement: (tag) => makeEl(tag),
    getElementById: (id) => html.getElementById(id),
    querySelector: (sel) => html.querySelector(sel),
    querySelectorAll: (sel) => html.querySelectorAll(sel),
    addEventListener: (t, fn) => docBus.add(t, fn),
    removeEventListener: (t, fn) => docBus.remove(t, fn),
    dispatch: (t, ev) => docBus.dispatch(t, ev),
  };

  return { doc, html, head, body, makeEl };
}

// ── 1. model-glyph-crystal.js: #2a effortSliderModule='off' + #8b palette='host' ──
test('model-glyph-crystal (#2a & #8b): effortSliderModule="off" blocks/cleans orchestrator-effort-bar & crystal loop, and light palette="host" avoids alabaster warm tint', () => {
  const src = fs.readFileSync(path.join(ROOT, 'model-glyph-crystal.js'), 'utf8');
  const clock = makeFakeClock(1000);
  const { doc, html, body, makeEl } = createMiniDom();

  const panel = makeEl('div');
  panel.setAttribute('data-testid', 'model-selector-panel');
  const orchRow = makeEl('button');
  orchRow.setAttribute('role', 'menuitem');
  orchRow.setAttribute('data-selected', 'true');
  orchRow.textContent = 'Orchestrator';
  const geminiRow = makeEl('button');
  geminiRow.setAttribute('role', 'menuitem');
  geminiRow.textContent = 'Gemini 4 Carbon (High)';
  panel.appendChild(orchRow);
  panel.appendChild(geminiRow);
  body.appendChild(panel);

  const sb = {
    document: doc,
    performance: clock.performance,
    requestAnimationFrame: clock.requestAnimationFrame,
    cancelAnimationFrame: clock.cancelAnimationFrame,
    Map, Set, WeakMap, WeakSet, Array, Object, Math, Number, String, Boolean, RegExp,
  };
  sb.window = sb;
  sb.globalThis = sb;
  vm.runInNewContext(src, sb);

  let mountCount = 0;
  let disposeCount = 0;
  let stepCount = 0;
  let capturedGetState = null;
  let isDark = false;
  let cfgMode = 'auto';

  const ctl = sb.__agPrismModelGlyphCrystal.createModelGlyphCrystalController({
    animatedIcons: null,
    crystalPrismCore: {
      mountCrystalPrismBar(_cv, opts) {
        mountCount += 1;
        capturedGetState = opts.getState;
        return {
          setReduceMotion() {},
          setPointerClient() {},
          wake() {},
          step() { stepCount += 1; },
          isIdle: () => false,
          dispose() { disposeCount += 1; },
        };
      },
    },
    isDestroyed: () => false,
    isComposerRestyleEnabled: () => true,
    isZh: () => true,
    isDarkTheme: () => isDark,
    motionReduced: () => false,
    getMinFrameGapMs: () => 0,
    canMountRealCanvas: () => true,
    getLastPointerPos: () => ({ x: 50, y: 50 }),
    setAttrIfChanged: (el, k, v) => el.setAttribute(k, v),
    getCfg: () => ({ effortSliderModule: cfgMode }),
  });

  // 1a) Starting with html[data-ag-cs-effort-slider="off"] -> never mounts orchestrator-effort-bar, keeps model glyphs
  html.setAttribute('data-ag-cs-effort-slider', 'off');
  ctl.syncModelSelectorPanel({ isOrchestrator: true, brand: 'antigravity', tier: 'auto' });
  clock.flushRafs(16);
  assert.equal(panel.querySelector('[data-testid="orchestrator-effort-bar"]'), null, 'off attr must block orchestrator-effort-bar mount');
  assert.equal(mountCount, 0, 'off attr must mount 0 crystal instances');
  assert.equal(ctl.getActiveCrystalTrack(), null);
  assert.ok(panel.querySelectorAll('.ag-cs-panel-row-glyph').length >= 1, 'Model row brand glyphs must remain mounted');

  // 1b) getCfg().effortSliderModule === 'off' also blocks mount even when html attr is absent
  html.removeAttribute('data-ag-cs-effort-slider');
  cfgMode = 'off';
  ctl.syncModelSelectorPanel({ isOrchestrator: true, brand: 'antigravity', tier: 'auto' });
  clock.flushRafs(16);
  assert.equal(panel.querySelector('[data-testid="orchestrator-effort-bar"]'), null, 'getCfg().effortSliderModule="off" must block mount');
  assert.equal(mountCount, 0);

  // 1c) Enable -> mounts bar & crystal loop; verify #8b palette="host" vs "obsidian" vs "warm" in light mode
  cfgMode = 'auto';
  html.setAttribute('data-ag-cs-effort-slider', 'auto');
  html.setAttribute('data-ag-cs-accent', 'follow');
  html.setAttribute('data-ag-cs-light-preset', 'alabaster');
  ctl.syncModelSelectorPanel({ isOrchestrator: true, brand: 'antigravity', tier: 'auto' });
  clock.flushRafs(16);
  assert.ok(panel.querySelector('[data-testid="orchestrator-effort-bar"]'), 'auto mode must mount orchestrator-effort-bar');
  assert.equal(mountCount, 1);
  assert.ok(ctl.getActiveCrystalTrack(), 'Active crystal track must be exposed while Orchestrator bar is mounted');
  assert.equal(clock.rafs.size, 1, 'Crystal animation loop must be active while non-idle');

  isDark = false;
  html.setAttribute('data-ag-cs-palette', 'obsidian');
  assert.equal(capturedGetState().accentTone, 'warm', 'Light obsidian + alabaster must use warm crystal accent');
  html.setAttribute('data-ag-cs-palette', 'host');
  assert.equal(capturedGetState().accentTone, 'default', 'Light host + alabaster must stay default (never warm alabaster)');
  html.setAttribute('data-ag-cs-palette', 'warm');
  assert.equal(capturedGetState().accentTone, 'warm', 'Light warm palette must keep warm crystal accent');
  html.setAttribute('data-ag-cs-accent', 'cobalt');
  assert.equal(capturedGetState().accentTone, 'cobalt', 'Explicit accentTone must override palette');

  // 1d) Live switch auto -> off -> immediately removes existing bar, disposes crystal instance, cancels rAF
  const stepsBeforeOff = stepCount;
  html.setAttribute('data-ag-cs-effort-slider', 'off');
  ctl.syncModelSelectorPanel({ isOrchestrator: true, brand: 'antigravity', tier: 'auto' });
  assert.equal(panel.querySelector('[data-testid="orchestrator-effort-bar"]'), null, 'Live off must remove existing orchestrator-effort-bar immediately');
  assert.equal(panel.hasAttribute('data-ag-cs-orch-active'), false);
  assert.equal(disposeCount, 1, 'Live off must dispose crystal instance immediately');
  assert.equal(clock.rafs.size, 0, 'Live off must cancel pending crystal rAF');
  assert.equal(ctl.getActiveCrystalTrack(), null);
  ctl.setCrystalPointerClient(80, 80);
  clock.flushRafs(16);
  assert.equal(stepCount, stepsBeforeOff, 'Pointer updates after off must not step disposed crystal instance');

  // 1e) Re-enable off -> on restores bar & mounts fresh crystal instance
  html.setAttribute('data-ag-cs-effort-slider', 'on');
  ctl.syncModelSelectorPanel({ isOrchestrator: true, brand: 'antigravity', tier: 'auto' });
  clock.flushRafs(16);
  assert.ok(panel.querySelector('[data-testid="orchestrator-effort-bar"]'));
  assert.equal(mountCount, 2);
  ctl.teardownCrystalMount();
});

// ── 2. vendor/effort-slider/slider-coexist.js: #2b 'on' vs 'auto' + 'off' hide CSS ──
test('slider-coexist (#2b): "auto" yields to external slider, "on" forcefully mounts built-in over external, and "off" injects orchestrator-effort-bar hide rule', () => {
  const sliderMod = require(path.join(ROOT, 'vendor', 'effort-slider', 'slider-coexist.js'));
  const { doc, head, body, makeEl } = createMiniDom();

  const observers = [];
  class TrackingMO {
    constructor(cb) {
      this.cb = cb;
      this.disconnected = false;
      observers.push(this);
    }
    observe() {}
    disconnect() { this.disconnected = true; }
    takeRecords() { return []; }
  }

  let extStopCalls = 0;
  let extRescanCalls = 0;
  const extInst = {
    stop() { extStopCalls += 1; },
    rescan() { extRescanCalls += 1; },
  };
  const win = {
    document: doc,
    MutationObserver: TrackingMO,
    matchMedia: () => ({ matches: false }),
    __agCodexEffortSliderInstance: extInst,
  };

  // External style element without Prism owner attr
  const extStyle = makeEl('style');
  extStyle.id = 'ag-codex-effort-slider-styles';
  head.appendChild(extStyle);

  const ctl = sliderMod.createEffortSliderController({ window: win, document: doc });

  // 2a) mode='auto' yields politely to external instance
  const stAuto = ctl.sync({ effortSliderModule: 'auto' });
  assert.equal(stAuto.mode, 'auto');
  assert.equal(stAuto.yieldedToExternal, true);
  assert.equal(stAuto.mountedPrism, false);
  assert.equal(extStopCalls, 0, 'auto mode must NOT stop external instance');
  assert.equal(extRescanCalls, 1, 'auto mode should rescan external instance');
  assert.equal(observers.length, 0, 'auto yield must create 0 built-in MutationObservers');

  // 2b) mode='on' takes authoritative control, stops external instance, mounts built-in
  const stOn = ctl.sync({ effortSliderModule: 'on' });
  assert.equal(stOn.mode, 'on');
  assert.equal(stOn.mountedPrism, true, 'mode="on" must mount built-in slider even when external slider exists');
  assert.equal(stOn.yieldedToExternal, false, 'mode="on" must report yieldedToExternal=false');
  assert.equal(extStopCalls, 1, 'mode="on" must stop replaced external instance');
  assert.equal(win.__agCodexEffortSliderInstance.__prismOwned, true);
  assert.equal(doc.getElementById('ag-codex-effort-slider-styles')?.getAttribute('data-ag-prism-slider'), '1');
  assert.ok(observers.length >= 1);

  // 2c) mode='off' stops built-in and injects hide CSS covering orchestrator-effort-bar
  const stOff = ctl.sync({ effortSliderModule: 'off' });
  assert.equal(stOff.mode, 'off');
  assert.equal(stOff.mountedPrism, false);
  assert.equal(stOff.yieldedToExternal, false);
  assert.equal(win.__agCodexEffortSliderInstance, undefined);
  const hideStyle = doc.getElementById('ag-prism-effort-slider-hide');
  assert.ok(hideStyle, 'mode="off" must inject #ag-prism-effort-slider-hide');
  assert.ok(
    hideStyle.textContent.includes('[data-testid="orchestrator-effort-bar"]{display:none!important}'),
    'HIDE_CSS_TEXT must include [data-testid="orchestrator-effort-bar"]{display:none!important} fallback'
  );
  ctl.destroy();
  assert.equal(doc.getElementById('ag-prism-effort-slider-hide'), null);
});

// ── 3. vendor/omni-viewer/omni-client.js: #7c omniModule='off' disconnects rootAttrObserver & restores cleanly ──
test('omni-client (#7c): sync({ omniModule: "off" }) disconnects rootAttrObserver with 0 active observers, cleans root attrs, and restores on re-enable', () => {
  const omniMod = require(path.join(ROOT, 'vendor', 'omni-viewer', 'omni-client.js'));
  const { doc, html, head, body, makeEl } = createMiniDom();

  const activeObservers = new Set();
  let observerCreations = 0;
  class TrackingMO {
    constructor(cb) {
      this.cb = cb;
      this.target = null;
      observerCreations += 1;
    }
    observe(target, opts) {
      this.target = target;
      this.opts = opts;
      activeObservers.add(this);
    }
    disconnect() {
      activeObservers.delete(this);
    }
  }

  const winBus = makeEventBus();
  const win = {
    document: doc,
    MutationObserver: TrackingMO,
    addEventListener: (t, fn) => winBus.add(t, fn),
    removeEventListener: (t, fn) => winBus.remove(t, fn),
    location: { href: 'http://127.0.0.1/test', origin: 'http://127.0.0.1' },
  };
  doc.defaultView = win;
  doc.createTextNode = (t) => ({
    nodeType: 3,
    nodeValue: String(t ?? ''),
    get textContent() { return this.nodeValue; },
    parentNode: null,
    parentElement: null,
    remove() { if (this.parentNode) this.parentNode.removeChild(this); },
  });
  doc.createDocumentFragment = () => makeEl('#fragment');

  const client = omniMod.createOmniClient({ window: win, document: doc });

  // 5a) Cold start with omniModule='off' creates 0 observers (no rootAttrObserver, no domObserver)
  const stColdOff = client.sync({ omniModule: 'off' });
  assert.equal(stColdOff.enabled, false);
  assert.equal(stColdOff.mounted, false);
  assert.equal(observerCreations, 0, 'Cold omniModule="off" must NOT create rootAttrObserver');
  assert.equal(activeObservers.size, 0);

  // 5b) Turn on -> mounts rootAttrObserver (on html) + domObserver (on body) + style
  const stOn = client.sync({ omniModule: 'on', linkTarget: 'builtin' });
  assert.equal(stOn.enabled, true);
  assert.equal(stOn.mounted, true);
  assert.equal(html.getAttribute('data-ag-prism-omni'), 'on');
  assert.equal(html.getAttribute('data-ag-prism-link-target'), 'builtin');
  assert.ok(head.querySelector('#ag-prism-omni-css') || doc.getElementById('ag-prism-omni-css'));
  assert.equal(activeObservers.size, 2, 'Enabled omni must observe root attrs + DOM mutations');
  assert.ok([...activeObservers].some((o) => o.target === html), 'rootAttrObserver must observe <html> while enabled');

  // Simulate hover token attribute left on <html>
  html.setAttribute('data-ag-omni-hover-token', '1');

  // 5c) Turn off -> detachRuntime(true) disconnects BOTH domObserver & rootAttrObserver and clears root attrs
  const stOff = client.sync({ omniModule: 'off' });
  assert.equal(stOff.enabled, false);
  assert.equal(stOff.mounted, false);
  assert.equal(activeObservers.size, 0, 'omniModule="off" must disconnect rootAttrObserver & domObserver leaving 0 active observers');
  assert.equal(doc.getElementById('ag-prism-omni-css'), null, 'omniModule="off" must remove injected stylesheet');
  assert.equal(html.hasAttribute('data-ag-prism-omni'), false);
  assert.equal(html.hasAttribute('data-ag-prism-link-target'), false);
  assert.equal(html.hasAttribute('data-ag-omni-hover-token'), false);

  // 5d) Re-enable -> cleanly restores rootAttrObserver + domObserver + style + root attrs
  const stReOn = client.sync({ omniModule: 'on', linkTarget: 'external' });
  assert.equal(stReOn.enabled, true);
  assert.equal(stReOn.mounted, true);
  assert.equal(stReOn.linkTarget, 'external');
  assert.equal(activeObservers.size, 2, 'Re-enabling omniModule="on" must restore both observers cleanly');
  assert.ok([...activeObservers].some((o) => o.target === html));
  assert.equal(html.getAttribute('data-ag-prism-omni'), 'on');
  assert.equal(html.getAttribute('data-ag-prism-link-target'), 'external');

  client.destroy();
  assert.equal(activeObservers.size, 0);
});
