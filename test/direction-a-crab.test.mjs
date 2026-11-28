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
const settingsPanel = require(path.join(ROOT, 'settings-panel.js'));
const locales = require(path.join(ROOT, 'i18n-locales.js'));
const rig = require(path.join(ROOT, 'dual-mascot-rig.js'));
const { createWorkbenchServer, DEFAULT_TOKENS } = require(path.join(ROOT, 'workbench', 'server.cjs'));

const CHROME_BIN = findChromiumBinary();
const REQUIRE_BROWSER = shouldRequireBrowser();

function createVmDomHarness(initialStorage = {}) {
  const store = new Map(Object.entries(initialStorage));
  const timers = new Set();
  let docRef = null;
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
      textContent: opts.textContent || '',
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
          beginPath() {},
          arc() {},
          fill() {},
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

  const conv = makeEl('div', { attrs: { 'data-testid': 'conversation-view', 'data-cascade-id': 'conv-crab-1' } });
  const vp = makeEl('div', { attrs: { 'data-testid': 'autoscroll-viewport' } });
  const ib = makeEl('div', { attrs: { 'data-testid': 'agent-input-box' } });
  const card = makeEl('div', { attrs: { class: 'surface-composer-card' } });
  ib.appendChild(card);
  conv.appendChild(vp);
  conv.appendChild(ib);
  body.appendChild(conv);

  const doc = {
    documentElement: html,
    head,
    body,
    hidden: false,
    visibilityState: 'visible',
    activeElement: body,
    hasFocus: () => true,
    createElement: (tag) => makeEl(tag),
    getElementById: (id) => html.querySelector(`[id="${id}"]`),
    querySelector: (sel) => html.querySelector(sel),
    querySelectorAll: (sel) => html.querySelectorAll(sel),
    addEventListener() {},
    removeEventListener() {},
  };
  docRef = doc;
  const sandbox = {
    document: doc,
    location: { pathname: '/conversation/conv-crab-1', href: 'http://127.0.0.1/' },
    navigator: { language: 'zh-CN', languages: ['zh-CN'] },
    devicePixelRatio: 1,
    innerWidth: 1280,
    innerHeight: 820,
    performance: { now: () => Date.now() },
    getComputedStyle: (el) => ({
      display: 'block',
      visibility: 'visible',
      position: 'relative',
      getPropertyValue: (k) => el?.style?.getPropertyValue?.(k) || '',
    }),
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: () => 0,
    cancelAnimationFrame() {},
    setTimeout: (fn, ms) => { const id = setTimeout(fn, ms); timers.add(id); return id; },
    clearTimeout: (id) => { timers.delete(id); clearTimeout(id); },
    setInterval: () => 0,
    clearInterval() {},
    MutationObserver: class { observe() {} disconnect() {} },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); },
    },
    addEventListener() {},
    removeEventListener() {},
    console,
    Math, Date, JSON, Map, Set, WeakMap, WeakSet, Array, Object, String, Number, Boolean, Promise, RegExp, Error, TypeError,
    Uint8Array, Uint32Array, Int32Array, Float32Array, Uint8ClampedArray, Intl, encodeURIComponent, parseInt, parseFloat, isFinite, isNaN,
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  doc.defaultView = sandbox;
  return { sandbox, doc, card, store, cleanup: () => { for (const id of timers) clearTimeout(id); timers.clear(); } };
}

test('Direction A Batch 6+Duo: dual default (crab+cat), legacy alias canonicalization, one-time migration, 3-option Settings UI, narrow cat-hide, and Ch1 budget (< 450,000 B, 0 cat assets)', () => {
  // 1. Default config & config.example.json use dual ('dual')
  assert.equal(cdp.DEFAULT_CONFIG.mascot, 'dual', 'DEFAULT_CONFIG.mascot must default to dual (crab + cat)');
  const exampleCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.example.json'), 'utf8'));
  assert.equal(exampleCfg.mascot, 'dual', 'config.example.json mascot must default to dual');

  // 2. B2: unified mascot parser parity across cdp, settings-panel import, dual-mascot-rig, and ui-runtime/localStorage
  for (const [raw, expected, strictValid] of [
    ['r:c1', 'r:c1', true],
    ['crab', 'dual', true],
    ['dual', 'dual', true],
    ['r:c1,k1', 'dual', true],
    ['r:k1,c1', 'dual', true],
    ['r:c1,k1,d0', 'dual', true],
    ['r:c2,k1', 'dual', true],
    ['minis', 'minis', true],
    ['quad', 'quad', true],
    ['quad-minis', 'quad-minis', true],
    ['r:c1,k1+m', 'minis', true],
    ['r:w1,d1,k1,c1', 'quad', true],
    ['off', 'off', true],
    ['r:c0', 'off', true],
    ['r:c0,k0,d0,w0', 'off', true],
    ['', 'off', false],
    ['r:cccc', 'dual', false],
    ['invalid', 'dual', false],
  ]) {
    assert.equal(cdp.validateConfigEntry('mascot', raw), strictValid, `cdp validator parity for "${raw}"`);
    assert.equal(rig.isValidMascotValue(raw), strictValid, `rig validator parity for "${raw}"`);
    const imp = settingsPanel.validateImportedConfigJson(JSON.stringify({ mascot: raw }));
    assert.equal(imp.ok, strictValid, `import validator parity for "${raw}"`);
    if (strictValid) assert.equal(imp.settings.mascot, expected, `import canonical mismatch for "${raw}"`);
    assert.equal(cdp.reconcileConfigAliases({ mascot: raw }).mascot, expected, `cdp reconcile mismatch for "${raw}"`);
    assert.equal(rig.normalizeMascotValue(raw), expected, `rig normalize mismatch for "${raw}"`);
  }
  assert.equal(rig.normalizeMascotValue(null), 'dual', 'null must fall back to dual');
  assert.equal(rig.normalizeMascotValue(undefined), 'dual', 'undefined must fall back to dual');
  assert.equal(rig.normalizeMascotValue(false), 'off', 'false must normalize to off');

  // 3. Ch1 main bundle < 450,000 B and contains zero cat sprite assets
  const ch1 = cdp.buildInjectExpression(cdp.DEFAULT_CONFIG, { bundleCachePath: '' });
  const ch1Bytes = Buffer.byteLength(ch1, 'utf8');
  assert.ok(ch1Bytes < 450_000, `Ch1 bundle (${ch1Bytes} B) must stay < 450,000 B`);
  assert.equal(ch1.includes('k.ears'), false, 'Ch1 must not bundle cat sprites');
  assert.equal(ch1.includes('CAT_PARTS'), false, 'Ch1 must not bundle CAT_PARTS');
  assert.equal(ch1.includes('Gemini Cat'), false, 'Ch1 must not bundle Gemini Cat');

  // 4. End-to-end VM runtime: legacy/malformed localStorage values normalize identically to cdp/rig
  for (const [savedRaw, expectedCfg, expectedActors] of [
    ['crab', 'dual', 2],
    ['dual', 'dual', 2],
    ['r:c1,k1', 'dual', 2],
    ['r:c1,k1,d0', 'dual', 2],
    ['r:cccc', 'dual', 2],
    ['r:c0', 'off', 0],
    ['', 'off', 0],
  ]) {
    const h = createVmDomHarness({ 'ag-prism:config': JSON.stringify({ mascot: savedRaw }) });
    try {
      const res = vm.runInNewContext(cdp.buildInjectExpression(cdp.DEFAULT_CONFIG, { bundleCachePath: '' }), h.sandbox);
      assert.equal(res.status, 'ok');
      vm.runInNewContext(cdp.buildMascotChannelExpression(cdp.DEFAULT_CONFIG), h.sandbox);
      assert.equal(h.sandbox.__agPrism.getState().cfg.mascot, expectedCfg, `runtime cfg.mascot mismatch for "${savedRaw}"`);
      const persisted = JSON.parse(h.store.get('ag-prism:config') || '{}');
      assert.equal(persisted.mascot, expectedCfg, `localStorage must silently persist "${expectedCfg}" for "${savedRaw}"`);
      const actors = h.card.querySelectorAll('.ag-v2-mascot-actor');
      assert.equal(actors.length, expectedActors, `mounted actor count mismatch for "${savedRaw}"`);
      if (expectedActors === 2) {
        assert.deepEqual(
          actors.map((a) => a.getAttribute('data-mascot-id')),
          ['cat', 'clawd'],
          'dual must mount both cat and clawd'
        );
      } else {
        assert.equal(h.doc.documentElement.hasAttribute('data-ag-cs-has-crab'), false, `"${savedRaw}" -> off must not stamp data-ag-cs-has-crab`);
      }
      h.sandbox.__agPrism.destroy();
    } finally {
      h.cleanup();
    }
  }

  // 4b. B1 upgrade regression: user who explicitly saved mascot:'off' under main@191aba2 (lastFileConfig.mascot='crab') must stay 'off' after upgrading to dual default and across reloads
  {
    const legacyFileSnap = { ...cdp.DEFAULT_CONFIG, mascot: 'crab' };
    const sharedStorage = {
      'ag-prism:config': JSON.stringify({ mascot: 'off' }),
      'ag-prism:lastFileConfig': JSON.stringify(legacyFileSnap),
    };
    for (let boot = 1; boot <= 2; boot++) {
      const h = createVmDomHarness(sharedStorage);
      try {
        const res = vm.runInNewContext(cdp.buildInjectExpression(cdp.DEFAULT_CONFIG, { bundleCachePath: '' }), h.sandbox);
        assert.equal(res.status, 'ok');
        vm.runInNewContext(cdp.buildMascotChannelExpression(cdp.DEFAULT_CONFIG), h.sandbox);
        assert.equal(h.sandbox.__agPrism.getState().cfg.mascot, 'off', `B1 boot #${boot}: explicitly saved mascot=off must survive upgrade`);
        assert.equal(JSON.parse(h.store.get('ag-prism:config')).mascot, 'off', `B1 boot #${boot}: persisted ag-prism:config must remain off`);
        assert.equal(h.doc.documentElement.hasAttribute('data-ag-cs-has-crab'), false, `B1 boot #${boot}: must not stamp has-crab`);
        assert.equal(h.card.querySelectorAll('.ag-v2-mascot-actor').length, 0, `B1 boot #${boot}: must mount 0 actors`);
        for (const [k, v] of h.store.entries()) sharedStorage[k] = v;
        h.sandbox.__agPrism.destroy();
      } finally {
        h.cleanup();
      }
    }
  }

  // 4c. One-time migration (ag-prism:mascotDuoRestored) & Batch 6 upgrade preservation
  // (a) lastFileConfig='r:c1', file='crab', local='off', no flag -> stays 'off' across reloads
  {
    const b6FileSnap = { ...cdp.DEFAULT_CONFIG, mascot: 'r:c1' };
    const incomingCrabFile = { ...cdp.DEFAULT_CONFIG, mascot: 'crab' };
    const sharedStorage = {
      'ag-prism:config': JSON.stringify({ mascot: 'off' }),
      'ag-prism:lastFileConfig': JSON.stringify(b6FileSnap),
    };
    for (let boot = 1; boot <= 2; boot++) {
      const h = createVmDomHarness(sharedStorage);
      try {
        vm.runInNewContext(cdp.buildInjectExpression(incomingCrabFile, { bundleCachePath: '' }), h.sandbox);
        vm.runInNewContext(cdp.buildMascotChannelExpression(incomingCrabFile), h.sandbox);
        assert.equal(h.sandbox.__agPrism.getState().cfg.mascot, 'off', `4c(a) boot #${boot}: Batch 6 lastFileConfig='r:c1' + file='crab' must keep local 'off'`);
        assert.equal(h.card.querySelectorAll('.ag-v2-mascot-actor').length, 0, `4c(a) boot #${boot}: must mount 0 actors`);
        for (const [k, v] of h.store.entries()) sharedStorage[k] = v;
        h.sandbox.__agPrism.destroy();
      } finally {
        h.cleanup();
      }
    }
  }
  // (b) lastFileConfig='r:c1', file='crab', local='r:c1', no flag -> migrates ONCE to 'dual', sets ag-prism:mascotDuoRestored='1', then user choosing 'r:c1' persists without re-migrating
  {
    const b6FileSnap = { ...cdp.DEFAULT_CONFIG, mascot: 'r:c1' };
    const incomingCrabFile = { ...cdp.DEFAULT_CONFIG, mascot: 'crab' };
    const sharedStorage = {
      'ag-prism:config': JSON.stringify({ mascot: 'r:c1' }),
      'ag-prism:lastFileConfig': JSON.stringify(b6FileSnap),
    };
    const h1 = createVmDomHarness(sharedStorage);
    try {
      vm.runInNewContext(cdp.buildInjectExpression(incomingCrabFile, { bundleCachePath: '' }), h1.sandbox);
      vm.runInNewContext(cdp.buildMascotChannelExpression(incomingCrabFile), h1.sandbox);
      assert.equal(h1.sandbox.__agPrism.getState().cfg.mascot, 'dual', '4c(b) boot #1: local r:c1 without flag must migrate to dual');
      assert.equal(h1.store.get('ag-prism:mascotDuoRestored'), '1', '4c(b) boot #1: must stamp ag-prism:mascotDuoRestored=1');
      assert.equal(JSON.parse(h1.store.get('ag-prism:config')).mascot, 'dual', '4c(b) boot #1: persisted config must become dual');
      assert.deepEqual(
        h1.card.querySelectorAll('.ag-v2-mascot-actor').map((a) => a.getAttribute('data-mascot-id')),
        ['cat', 'clawd'],
        '4c(b) boot #1: migrated dual must mount cat + clawd'
      );
      // User explicitly picks crab-only 'r:c1' in Settings
      h1.sandbox.__agPrism.saveSettingsBatch({ mascot: 'r:c1' });
      for (const [k, v] of h1.store.entries()) sharedStorage[k] = v;
      h1.sandbox.__agPrism.destroy();
    } finally {
      h1.cleanup();
    }
    const h2 = createVmDomHarness(sharedStorage);
    try {
      vm.runInNewContext(cdp.buildInjectExpression(incomingCrabFile, { bundleCachePath: '' }), h2.sandbox);
      vm.runInNewContext(cdp.buildMascotChannelExpression(incomingCrabFile), h2.sandbox);
      assert.equal(h2.sandbox.__agPrism.getState().cfg.mascot, 'r:c1', '4c(b) boot #2: explicit user r:c1 after migration must NOT re-migrate');
      assert.deepEqual(
        h2.card.querySelectorAll('.ag-v2-mascot-actor').map((a) => a.getAttribute('data-mascot-id')),
        ['clawd'],
        '4c(b) boot #2: r:c1 must mount strictly clawd'
      );
      h2.sandbox.__agPrism.destroy();
    } finally {
      h2.cleanup();
    }
  }
  // (c) With ag-prism:mascotDuoRestored='1', lastFileConfig='r:c1', file='crab', local='r:c1' -> stays 'r:c1' (no migration)
  {
    const b6FileSnap = { ...cdp.DEFAULT_CONFIG, mascot: 'r:c1' };
    const incomingCrabFile = { ...cdp.DEFAULT_CONFIG, mascot: 'crab' };
    const h = createVmDomHarness({
      'ag-prism:config': JSON.stringify({ mascot: 'r:c1' }),
      'ag-prism:lastFileConfig': JSON.stringify(b6FileSnap),
      'ag-prism:mascotDuoRestored': '1',
    });
    try {
      vm.runInNewContext(cdp.buildInjectExpression(incomingCrabFile, { bundleCachePath: '' }), h.sandbox);
      vm.runInNewContext(cdp.buildMascotChannelExpression(incomingCrabFile), h.sandbox);
      assert.equal(h.sandbox.__agPrism.getState().cfg.mascot, 'r:c1', '4c(c): flagged local r:c1 must NOT migrate');
      assert.deepEqual(
        h.card.querySelectorAll('.ag-v2-mascot-actor').map((a) => a.getAttribute('data-mascot-id')),
        ['clawd'],
        '4c(c): flagged r:c1 must mount strictly clawd'
      );
      h.sandbox.__agPrism.destroy();
    } finally {
      h.cleanup();
    }
  }
  // (d) Pure one-time migration without lastFileConfig: 'r:c1' migrates once, 'off'/'minis' untouched; post-upgrade config.json edit to 'r:c1' or 'off' still wins
  {
    const hMinis = createVmDomHarness({ 'ag-prism:config': JSON.stringify({ mascot: 'minis' }) });
    try {
      vm.runInNewContext(cdp.buildInjectExpression(cdp.DEFAULT_CONFIG, { bundleCachePath: '' }), hMinis.sandbox);
      assert.equal(hMinis.sandbox.__agPrism.getState().cfg.mascot, 'minis', '4c(d): non-r:c1 value minis must remain untouched');
      hMinis.sandbox.__agPrism.destroy();
    } finally {
      hMinis.cleanup();
    }
    const hFileEdit = createVmDomHarness({
      'ag-prism:config': JSON.stringify({ mascot: 'dual' }),
      'ag-prism:lastFileConfig': JSON.stringify({ ...cdp.DEFAULT_CONFIG, mascot: 'dual' }),
      'ag-prism:mascotDuoRestored': '1',
    });
    try {
      const editedFileCfg = { ...cdp.DEFAULT_CONFIG, mascot: 'r:c1' };
      vm.runInNewContext(cdp.buildInjectExpression(editedFileCfg, { bundleCachePath: '' }), hFileEdit.sandbox);
      assert.equal(hFileEdit.sandbox.__agPrism.getState().cfg.mascot, 'r:c1', '4c(d): post-upgrade genuine config.json edit to r:c1 must take effect');
      hFileEdit.sandbox.__agPrism.destroy();
    } finally {
      hFileEdit.cleanup();
    }
  }

  // 4d. Narrow-width unit check on dual-mascot-rig: cat hides below 380px while clawd stays, hysteresis holds at 388px, cat returns at >= 396px
  {
    let roCb = null;
    const prevRO = globalThis.ResizeObserver;
    const rafQueue = [];
    globalThis.ResizeObserver = class {
      constructor(cb) { roCb = cb; }
      observe() {}
      disconnect() {}
    };
    const hNarrow = createVmDomHarness();
    hNarrow.sandbox.requestAnimationFrame = (cb) => { rafQueue.push(cb); return rafQueue.length; };
    const hostEl = hNarrow.doc.createElement('div');
    let curW = 520;
    delete hostEl.clientWidth;
    Object.setPrototypeOf(hostEl, { get clientWidth() { return curW; } });
    hNarrow.card.appendChild(hostEl);
    try {
      const stageApi = rig.mountDualMascotStage(hostEl, { mascot: 'dual', camp: 'gemini', reducedMotion: true });
      const findActor = (id) => hostEl.querySelector(`[data-mascot-id="${id}"]`);
      const snapWide = stageApi.getLayoutSnapshot();
      assert.equal(snapWide.mascot, 'dual');
      assert.equal(snapWide.narrowCatHidden, false);
      assert.equal(findActor('cat').hasAttribute('data-ag-mascot-narrow-hide'), false);
      assert.equal(findActor('clawd').hasAttribute('data-ag-mascot-narrow-hide'), false);

      // Shrink to 340px (< 380px): cat hides, clawd moves into rightmost slot clear of scroll-to-bottom button (340/2 + 14 = 184)
      curW = 340;
      roCb([{ contentRect: { width: 340 } }]);
      while (rafQueue.length) rafQueue.shift()();
      const snapNarrow = stageApi.getLayoutSnapshot();
      assert.equal(snapNarrow.narrowCatHidden, true, 'stage < 380px must hide cat');
      assert.equal(findActor('cat').getAttribute('data-ag-mascot-narrow-hide'), '1');
      assert.equal(findActor('cat').style.display, 'none');
      assert.equal(findActor('clawd').hasAttribute('data-ag-mascot-narrow-hide'), false);
      assert.ok(snapNarrow.actors.find((a) => a.id === 'clawd').x > 340 / 2 + 14, 'clawd must stay strictly right of centered scroll-to-bottom button');

      // Hysteresis band (388px < 396px): cat stays hidden
      curW = 388;
      roCb([{ contentRect: { width: 388 } }]);
      while (rafQueue.length) rafQueue.shift()();
      assert.equal(stageApi.getLayoutSnapshot().narrowCatHidden, true, '388px inside hysteresis band must keep cat hidden');

      // Widen to 420px (>= 396px): cat returns visible, both strictly right of centered scroll-to-bottom button (420/2 + 14 = 224)
      curW = 420;
      roCb([{ contentRect: { width: 420 } }]);
      while (rafQueue.length) rafQueue.shift()();
      const snapRestored = stageApi.getLayoutSnapshot();
      assert.equal(snapRestored.narrowCatHidden, false, 'stage >= 396px must restore cat');
      assert.equal(findActor('cat').hasAttribute('data-ag-mascot-narrow-hide'), false);
      assert.equal(findActor('cat').style.display, '');
      for (const a of snapRestored.actors) {
        assert.ok(a.x > 420 / 2 + 14, `restored ${a.id} (x=${a.x}) must stay clear of centered scroll-to-bottom button (224)`);
      }
      stageApi.dispose();
    } finally {
      globalThis.ResizeObserver = prevRO;
      hNarrow.cleanup();
    }
  }

  // 5. Settings UI exposes strictly 3 options: Crab + Cat ('dual') / Crab only ('r:c1') / Off ('off'), zero quad/minis/stage controls
  assert.deepEqual([...settingsPanel.PRISM_SETTINGS_SCHEMA.mascot.allowed], ['dual', 'r:c1', 'off']);
  assert.equal(settingsPanel.SCENE_PRESETS.ultra.mascot, 'dual', 'ultra preset mascot must be dual');
  assert.equal(settingsPanel.SCENE_PRESETS.focus.mascot, 'off', 'focus preset mascot must remain off');
  assert.equal(settingsPanel.SCENE_PRESETS.eco.mascot, 'off', 'eco preset mascot must remain off');
  const h = createVmDomHarness();
  const prevDoc = globalThis.document;
  globalThis.document = h.doc;
  try {
    const dlg = h.doc.createElement('div');
    dlg.setAttribute('role', 'dialog');
    const panel = h.doc.createElement('div');
    panel.className = 'p-6';
    const anchor = h.doc.createElement('div');
    anchor.className = 'space-y-2';
    const h2 = h.doc.createElement('h2');
    h2.textContent = 'Appearance';
    anchor.appendChild(h2);
    panel.appendChild(anchor);
    dlg.appendChild(panel);
    h.doc.body.appendChild(dlg);

    const state = { ...settingsPanel.getDefaultSettingsPatch() };
    assert.equal(state.mascot, 'dual');
    settingsPanel.mountOrSyncSettingsSection({
      version: '1.0.8',
      lazyFold: false,
      getLang: () => 'zh-CN',
      uiText: (l) => locales.getUiStrings(l),
      formatSettingsSummary: () => 'summary',
      resolveSettingRowActiveValue: (k) => state[k],
      saveSetting: (k, v) => { state[k] = v; },
      saveSettingsBatch: (patch) => { Object.assign(state, patch); },
      getThoughtTranslateMode: () => state.thoughtTranslate,
      runGuardedMut: (fn) => fn(),
    });
    const row = panel.querySelector('[data-ag-cs-row="mascot"]');
    assert.ok(row, 'mascot row must render in Settings panel');
    const btns = row.querySelectorAll('button[data-ag-cs-key="mascot"]');
    assert.equal(btns.length, 3, 'mascot row must show strictly 3 buttons (螃蟹+猫 / 只螃蟹 / 关闭)');
    assert.deepEqual(btns.map((b) => b.getAttribute('data-ag-cs-val')), ['"dual"', '"r:c1"', '"off"']);
    assert.deepEqual(btns.map((b) => b.textContent), ['螃蟹+猫', '只螃蟹', '关闭']);
    assert.equal(locales.getUiStrings('en').optMascotDual, 'Crab + Cat');
    assert.equal(locales.getUiStrings('en').optMascotCrab, 'Crab only');
    assert.equal(locales.getUiStrings('en').optMascotOff, 'Off');
    assert.equal(row.querySelector('[data-ag-mascot-roster]'), null, 'multi-pet roster controls must not render');
    assert.equal(row.querySelector('[data-ag-mascot-stage-open]'), null, 'Casting Stage button must not render');
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
    h.cleanup();
  }

  // 6. Perf guard: findOpenModelMenus scopes queries to overlay/portal roots + model triggers, never scanning 3,000 unrelated [data-testid] / [aria-controls] nodes
  {
    const mgc = require(path.join(ROOT, 'model-glyph-crystal.js'));
    const hPerf = createVmDomHarness();
    try {
      const convView = hPerf.doc.querySelector('[data-testid="conversation-view"]');
      const vpEl = hPerf.doc.querySelector('[data-testid="autoscroll-viewport"]');
      const unrelatedSet = new Set();
      for (let i = 0; i < 3000; i++) {
        const msg = hPerf.doc.createElement('div');
        msg.setAttribute('data-testid', `message-turn-${i}`);
        if (i % 5 === 0) msg.setAttribute('aria-controls', `msg-detail-${i}`);
        if (i % 7 === 0) msg.setAttribute('aria-owns', `msg-own-${i}`);
        vpEl.appendChild(msg);
        unrelatedSet.add(msg);
      }

      const docSelectors = [];
      let convQsaCalls = 0;
      let unrelatedReturned = 0;
      const origDocQsa = hPerf.doc.querySelectorAll.bind(hPerf.doc);
      hPerf.doc.querySelectorAll = (sel) => {
        docSelectors.push(sel);
        const res = origDocQsa(sel);
        for (const n of res) if (unrelatedSet.has(n)) unrelatedReturned += 1;
        return res;
      };
      const origConvQsa = convView.querySelectorAll.bind(convView);
      convView.querySelectorAll = (sel) => {
        convQsaCalls += 1;
        return origConvQsa(sel);
      };

      const emptyRes = mgc.findOpenModelMenus(hPerf.doc, hPerf.sandbox);

      assert.equal(emptyRes.anyMenu, null);
      assert.equal(docSelectors.length, 1, `findOpenModelMenus must issue at most 1 document.querySelectorAll call when closed (got ${docSelectors.length})`);
      assert.equal(convQsaCalls, 0, 'findOpenModelMenus must never call querySelectorAll on conversation-view');
      assert.equal(unrelatedReturned, 0, 'findOpenModelMenus must never match any of the 3,000 unrelated data-testid/aria-controls nodes');
      assert.equal(
        docSelectors.some((s) => /(?:^|,)\s*\[(?:data-testid|aria-controls|aria-owns)\]\s*(?:,|$)/.test(s)),
        false,
        `findOpenModelMenus must not run document-wide [data-testid]/[aria-controls]/[aria-owns] queries (got: ${docSelectors.join(' | ')})`
      );

      // Portal container child of body with custom model-selector popup is still discovered without touching the 3,000 nodes
      const portal = hPerf.doc.createElement('div');
      portal.setAttribute('data-base-ui-portal', '');
      const sub = hPerf.doc.createElement('div');
      sub.setAttribute('data-testid', 'model-selector-custom-popup');
      portal.appendChild(sub);
      hPerf.doc.body.appendChild(portal);

      unrelatedReturned = 0;
      const openRes = mgc.findOpenModelMenus(hPerf.doc, hPerf.sandbox);
      assert.equal(openRes.anyMenu, sub, 'portal-mounted model-selector popup must still be detected');
      assert.equal(unrelatedReturned, 0, 'detecting portal model menu must still touch 0 of the 3,000 unrelated nodes');
    } finally {
      hPerf.cleanup();
    }
  }
});

test('Direction A Batch 6 (Chromium): crab-only, anti-occlusion scroll clearance, scroll-to-bottom seat, Effort Card z-order, narrow 480/360 shield & model triggers, and idle 0 rAF', async (t) => {
  if (!CHROME_BIN) {
    if (REQUIRE_BROWSER) {
      assert.fail('Headless Chromium binary is required (CI/PRISM_REQUIRE_BROWSER=1) but was not found');
    }
    t.skip('No local Chromium binary found');
    return;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-prism-crab-e2e-'));
  const tmpTokensPath = path.join(tmpDir, 'design-tokens.json');
  fs.writeFileSync(tmpTokensPath, JSON.stringify(DEFAULT_TOKENS, null, 2), 'utf8');
  const server = createWorkbenchServer({ tokensPath: tmpTokensPath, watch: false });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const evalJson = async (send, expr) => {
      const res = await send('Runtime.evaluate', {
        expression: expr,
        returnByValue: true,
        awaitPromise: true,
      });
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Chromium eval failed');
      }
      return res.result?.value;
    };

    const waitReady = async (send, url, width, height) => {
      await send('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await send('Page.navigate', { url });
      const ok = await evalJson(send, `(async () => {
        const deadline = Date.now() + 8000;
        while (Date.now() < deadline) {
          const stage = document.querySelector('.ag-cs-crab.ag-cs-dual-stage');
          const vp = document.querySelector('[data-testid="autoscroll-viewport"]');
          const sb = document.querySelector('.agy-scroll-bottom');
          if (
            document.documentElement.getAttribute('data-ag-cs-style') &&
            window.__agPrism &&
            stage &&
            stage.querySelector('.ag-v2-mascot-actor') &&
            vp &&
            vp.style.getPropertyValue('--ag-crab-clearance') &&
            sb &&
            sb.getAttribute('data-ag-cs-scroll-seat') === '1'
          ) {
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            return true;
          }
          await new Promise((r) => setTimeout(r, 40));
        }
        return false;
      })()`);
      assert.equal(ok, true, `Timed out waiting for Prism + crab + clearance on ${url}`);
    };

    await runInHeadlessChromium('true', CHROME_BIN, {
      launchTimeoutMs: 15000,
      requestTimeoutMs: 15000,
      onCdp: async (send) => {
        await send('Page.enable');

        // ── 1. Desktop Dark: crab-only, outer-edge geometry, scroll-to-bottom anti-occlusion & button seat ──
        await waitReady(send, `${baseUrl}/?prism=1&theme=dark`, 1280, 820);
        const darkRes = await evalJson(send, `(async () => {
          const vp = document.querySelector('[data-testid="autoscroll-viewport"]');
          vp.scrollTop = vp.scrollHeight;
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const stage = document.querySelector('.ag-cs-crab.ag-cs-dual-stage');
          const actors = Array.from(stage.querySelectorAll('.ag-v2-mascot-actor'));
          const card = document.querySelector('.surface-composer-card');
          const editable = document.getElementById('ag-composer-input');
          const footer = document.querySelector('.agy-composer-footer');
          const sb = document.querySelector('.agy-scroll-bottom');
          const turns = Array.from(vp.querySelectorAll('.ag-conv-column > *'));
          const lastMsg = turns[turns.length - 1];
          const r = (el) => {
            const b = el.getBoundingClientRect();
            return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height };
          };
          const sbCs = getComputedStyle(sb);
          const vpCs = getComputedStyle(vp);
          const rootCs = getComputedStyle(document.documentElement);
          // Test column-flex viewport layout too
          const prevDisp = vp.style.display;
          const prevDir = vp.style.flexDirection;
          vp.style.display = 'flex';
          vp.style.flexDirection = 'column';
          vp.scrollTop = vp.scrollHeight;
          await new Promise((r) => requestAnimationFrame(r));
          const lastMsgFlexBottom = lastMsg.getBoundingClientRect().bottom;
          vp.style.display = prevDisp;
          vp.style.flexDirection = prevDir;
          vp.scrollTop = vp.scrollHeight;
          return {
            cfgMascot: window.__agPrism.getState().cfg.mascot,
            actorIds: actors.map((a) => a.getAttribute('data-mascot-id')),
            stageRect: r(stage),
            actorRect: r(actors[0]),
            actorRects: actors.map((a) => ({ id: a.getAttribute('data-mascot-id'), ...r(a) })),
            cardRect: r(card),
            editableRect: r(editable),
            footerRect: r(footer),
            permRect: r(document.querySelector('[data-testid="permissions-selector-trigger"]')),
            sbRect: r(sb),
            lastMsgRect: r(lastMsg),
            lastMsgFlexBottom,
            clearanceVar: vp.style.getPropertyValue('--ag-crab-clearance'),
            vpPaddingBottom: vpCs.paddingBottom,
            vpScrollPaddingBottom: vpCs.scrollPaddingBottom,
            sbWidth: sbCs.width,
            sbHeight: sbCs.height,
            sbBorderWidth: sbCs.borderTopWidth,
            sbBg: sbCs.backgroundColor,
            sbBoxShadow: sbCs.boxShadow,
            sbBackdrop: sbCs.backdropFilter,
            surface2Token: rootCs.getPropertyValue('--ag-ui-surface-2').trim(),
          };
        })()`);

        assert.equal(darkRes.cfgMascot, 'dual', 'default desktop config must be dual');
        assert.deepEqual(darkRes.actorIds, ['cat', 'clawd'], 'default desktop must mount both cat and clawd');
        // Both mascots sit flush on top outer edge of composer card (0 overlap with composer input/footer/shield/scroll-bottom/prose)
        assert.ok(darkRes.stageRect.bottom <= darkRes.cardRect.top + 1, `mascot stage bottom (${darkRes.stageRect.bottom}) must stay <= card top (${darkRes.cardRect.top})`);
        for (const ar of darkRes.actorRects) {
          assert.ok(ar.bottom <= darkRes.cardRect.top + 1, `${ar.id} bottom (${ar.bottom}) must stay <= card top (${darkRes.cardRect.top})`);
          assert.ok(ar.bottom <= darkRes.editableRect.top, `${ar.id} must not cover composer editable text`);
          assert.ok(ar.bottom <= darkRes.footerRect.top, `${ar.id} must not cover composer footer`);
          assert.ok(ar.bottom <= darkRes.permRect.top, `${ar.id} must not cover permissions Turbo shield`);
          assert.ok(darkRes.lastMsgRect.bottom <= ar.top + 0.5, `last message bottom (${darkRes.lastMsgRect.bottom}) must be <= ${ar.id} top (${ar.top})`);
          assert.ok(darkRes.lastMsgFlexBottom <= ar.top + 0.5, `column-flex last message bottom (${darkRes.lastMsgFlexBottom}) must be <= ${ar.id} top (${ar.top})`);
          assert.ok(darkRes.sbRect.right < ar.left, `scroll-to-bottom right (${darkRes.sbRect.right}) must not overlap ${ar.id} left (${ar.left})`);
        }
        // Scrolled to bottom: last line sits cleanly above stage too (both block & column-flex viewport)
        assert.ok(darkRes.lastMsgRect.bottom <= darkRes.stageRect.top + 0.5, `last message bottom (${darkRes.lastMsgRect.bottom}) must be <= stage top (${darkRes.stageRect.top})`);
        assert.ok(darkRes.lastMsgFlexBottom <= darkRes.stageRect.top + 0.5, `column-flex last message bottom (${darkRes.lastMsgFlexBottom}) must be <= stage top (${darkRes.stageRect.top})`);
        assert.ok(parseFloat(darkRes.vpPaddingBottom) >= 47, `viewport padding-bottom (${darkRes.vpPaddingBottom}) must reserve tallest mascot (cat 47px) + 8px`);
        assert.equal(darkRes.vpPaddingBottom, darkRes.vpScrollPaddingBottom, 'scroll-padding-bottom must match padding-bottom');
        // Scroll-to-Bottom button: 28x28, Direction A styling, centered above composer, inside reserved zone, zero overlap with prose & mascots
        assert.equal(darkRes.sbWidth, '28px');
        assert.equal(darkRes.sbHeight, '28px');
        assert.equal(darkRes.sbBorderWidth, '1px');
        assert.equal(darkRes.sbBoxShadow, 'none');
        assert.equal(darkRes.sbBackdrop, 'none');
        const cardCenterX = (darkRes.cardRect.left + darkRes.cardRect.right) / 2;
        const sbCenterX = (darkRes.sbRect.left + darkRes.sbRect.right) / 2;
        assert.ok(Math.abs(sbCenterX - cardCenterX) <= 2, `scroll-to-bottom button center (${sbCenterX}) must align with composer center (${cardCenterX})`);
        assert.ok(darkRes.sbRect.bottom <= darkRes.cardRect.top - 6, `scroll-to-bottom bottom (${darkRes.sbRect.bottom}) must sit above composer card (${darkRes.cardRect.top})`);
        assert.ok(darkRes.lastMsgRect.bottom <= darkRes.sbRect.top + 0.5, `last message (${darkRes.lastMsgRect.bottom}) must not overlap scroll-to-bottom button (${darkRes.sbRect.top})`);
        assert.ok(darkRes.sbRect.right < darkRes.actorRect.left, `scroll-to-bottom right (${darkRes.sbRect.right}) must not overlap mascot left (${darkRes.actorRect.left})`);

        // ── 2. B4 & B5: Effort Card, Context Card, Speed Card, Host Model Menu, L2 Submenu, Permissions Menu (BOTH actors yield) ──
        const overlayRes = await evalJson(send, `(async () => {
          const stage = document.querySelector('.ag-cs-crab.ag-cs-dual-stage');
          const actors = Array.from(stage.querySelectorAll('.ag-v2-mascot-actor'));
          const actor = actors[0];
          const sb = document.querySelector('.agy-scroll-bottom');
          const readYield = () => ({
            stageZ: parseInt(getComputedStyle(stage).zIndex, 10),
            stagePe: getComputedStyle(stage).pointerEvents,
            actorPe: getComputedStyle(actor).pointerEvents,
            allActorPes: actors.map((a) => getComputedStyle(a).pointerEvents),
            sbOp: getComputedStyle(sb).opacity,
            sbPe: getComputedStyle(sb).pointerEvents,
          });
          const baseline = readYield();

          // 2a. Effort Card (.ces-eff-card)
          const modelTrig = document.querySelector('[data-testid="model-selector-trigger"]');
          modelTrig.click();
          await new Promise((r) => setTimeout(r, 120));
          await new Promise((r) => requestAnimationFrame(r));
          const card = document.querySelector('.ces-eff-card');
          const cardZ = card ? parseInt(getComputedStyle(card).zIndex, 10) : -1;
          const effYield = readYield();
          const openAttr = document.documentElement.getAttribute('data-ces-card-open');
          let hitInsideCard = false;
          if (card) {
            const sr = actor.getBoundingClientRect();
            const prevLeft = card.style.left, prevTop = card.style.top, prevBottom = card.style.bottom;
            card.style.bottom = 'auto';
            card.style.left = Math.round(sr.left - 20) + 'px';
            card.style.top = Math.round(sr.top - 20) + 'px';
            const hit = document.elementFromPoint(sr.left + sr.width / 2, sr.top + sr.height / 2);
            hitInsideCard = !!(hit && card.contains(hit));
            card.style.left = prevLeft;
            card.style.top = prevTop;
            card.style.bottom = prevBottom;
          }
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await new Promise((r) => setTimeout(r, 80));
          const afterEff = readYield();

          // 2b. Pulse Context Card & Speed Card (Shadow DOM)
          const pulseHost = document.querySelector('#ag-prism-pulse-bar,[data-ag-prism-pulse-bar],[data-ag-prism-fallback="1"]');
          const sr = pulseHost?.shadowRoot;
          const ctxBtn = sr?.querySelector('[data-card="context"]');
          const spdBtn = sr?.querySelector('[data-card="speed"]');
          ctxBtn?.click();
          await new Promise((r) => setTimeout(r, 80));
          await new Promise((r) => requestAnimationFrame(r));
          const ctxCardVis = !!(sr?.getElementById('context-card') && !sr.getElementById('context-card').hidden);
          const ctxYield = readYield();
          // Switch directly to Speed Card
          spdBtn?.click();
          await new Promise((r) => setTimeout(r, 80));
          await new Promise((r) => requestAnimationFrame(r));
          const spdCardVis = !!(sr?.getElementById('speed-card') && !sr.getElementById('speed-card').hidden);
          const spdYield = readYield();
          // Close Speed Card
          spdBtn?.click();
          await new Promise((r) => setTimeout(r, 80));
          await new Promise((r) => requestAnimationFrame(r));
          const afterPulse = readYield();

          // 2c. Host Model Menu & L2 Submenu (detected via real MutationObserver, no manual sync)
          const hostMdl = document.createElement('div');
          hostMdl.setAttribute('data-testid', 'model-selector-panel');
          document.body.appendChild(hostMdl);
          await new Promise((r) => setTimeout(r, 60));
          await new Promise((r) => requestAnimationFrame(r));
          const mdlYield = readYield();
          hostMdl.remove();
          await new Promise((r) => setTimeout(r, 60));
          const l2Sub = document.createElement('div');
          l2Sub.setAttribute('data-testid', 'context-menu-submenu-popup');
          l2Sub.setAttribute('data-ag-cs-orch-l2', '1');
          document.body.appendChild(l2Sub);
          await new Promise((r) => setTimeout(r, 60));
          await new Promise((r) => requestAnimationFrame(r));
          const l2Yield = readYield();
          l2Sub.remove();
          await new Promise((r) => setTimeout(r, 60));
          await new Promise((r) => requestAnimationFrame(r));
          const afterMdl = readYield();

          // 2d. Host Permissions Menu
          const permTrig = document.querySelector('[data-testid="permissions-selector-trigger"]');
          permTrig.click();
          await new Promise((r) => setTimeout(r, 80));
          const permMenu = document.querySelector('[data-testid="permissions-menu"]');
          const permMenuZ = permMenu ? parseInt(getComputedStyle(permMenu).zIndex, 10) : -1;
          const permYield = readYield();
          permTrig.click();
          await new Promise((r) => setTimeout(r, 60));

          return {
            baseline,
            hasEffortCard: !!card,
            openAttr,
            cardZ,
            effYield,
            hitInsideCard,
            afterEff,
            ctxCardVis,
            ctxYield,
            spdCardVis,
            spdYield,
            afterPulse,
            mdlYield,
            l2Yield,
            afterMdl,
            permMenuZ,
            permYield,
          };
        })()`);
        assert.equal(overlayRes.hasEffortCard, true, 'clicking model trigger must open Effort Card (.ces-eff-card)');
        assert.equal(overlayRes.openAttr, '1', 'html[data-ces-card-open="1"] must be set while Effort Card is open');
        assert.ok(overlayRes.effYield.stageZ < overlayRes.cardZ, `crab z-index (${overlayRes.effYield.stageZ}) must be strictly below Effort Card (${overlayRes.cardZ})`);
        assert.equal(overlayRes.effYield.actorPe, 'none', 'crab actor must yield pointer-events while Effort Card is open');
        assert.deepEqual(overlayRes.effYield.allActorPes, ['none', 'none'], 'both dual actors must yield pointer-events while Effort Card is open');
        assert.equal(overlayRes.effYield.sbOp, '0', 'B5: scroll-to-bottom button must hide while Effort Card is open');
        assert.equal(overlayRes.effYield.sbPe, 'none', 'B5: scroll-to-bottom button must disable pointer-events while Effort Card is open');
        assert.equal(overlayRes.hitInsideCard, true, 'Effort Card must win hit-testing over crab when overlapping');
        assert.equal(overlayRes.afterEff.sbOp, '1', 'B5: scroll-to-bottom button must restore after Effort Card closes');
        assert.deepEqual(overlayRes.afterEff.allActorPes, ['auto', 'auto'], 'both dual actors must restore pointer-events after Effort Card closes');

        assert.equal(overlayRes.ctxCardVis, true, 'Context card must open');
        assert.equal(overlayRes.ctxYield.stageZ, 8, 'B4: crab stage must drop to z-index 8 when Context Card opens');
        assert.equal(overlayRes.ctxYield.actorPe, 'none', 'B4: crab actor must yield pointer-events when Context Card opens');
        assert.deepEqual(overlayRes.ctxYield.allActorPes, ['none', 'none'], 'both dual actors must yield pointer-events when Context Card opens');
        assert.equal(overlayRes.ctxYield.sbOp, '0', 'B5: scroll-to-bottom button must hide when Context Card opens');
        assert.equal(overlayRes.ctxYield.sbPe, 'none', 'B5: scroll-to-bottom button must disable pointer-events when Context Card opens');

        assert.equal(overlayRes.spdCardVis, true, 'Speed card must open');
        assert.equal(overlayRes.spdYield.stageZ, 8, 'B4: crab stage must drop to z-index 8 when Speed Card opens');
        assert.equal(overlayRes.spdYield.actorPe, 'none', 'B4: crab actor must yield pointer-events when Speed Card opens');
        assert.deepEqual(overlayRes.spdYield.allActorPes, ['none', 'none'], 'both dual actors must yield pointer-events when Speed Card opens');
        assert.equal(overlayRes.spdYield.sbOp, '0', 'B5: scroll-to-bottom button must hide when Speed Card opens');
        assert.equal(overlayRes.spdYield.sbPe, 'none', 'B5: scroll-to-bottom button must disable pointer-events when Speed Card opens');
        assert.equal(overlayRes.afterPulse.sbOp, '1', 'B5: scroll-to-bottom button must restore after Speed Card closes');
        assert.equal(overlayRes.afterPulse.actorPe, 'auto', 'B4: crab actor must restore pointer-events after Speed Card closes');
        assert.deepEqual(overlayRes.afterPulse.allActorPes, ['auto', 'auto'], 'both dual actors must restore pointer-events after Speed Card closes');

        assert.equal(overlayRes.mdlYield.stageZ, 8, 'B4: crab must yield when host model menu opens');
        assert.equal(overlayRes.mdlYield.actorPe, 'none', 'B4: crab actor must yield when host model menu opens');
        assert.deepEqual(overlayRes.mdlYield.allActorPes, ['none', 'none'], 'both dual actors must yield when host model menu opens');
        assert.equal(overlayRes.mdlYield.sbOp, '0', 'B5: scroll-to-bottom button must hide when host model menu opens');
        assert.equal(overlayRes.l2Yield.stageZ, 8, 'B4: crab must yield when L2 model submenu opens');
        assert.equal(overlayRes.l2Yield.actorPe, 'none', 'B4: crab actor must yield when L2 model submenu opens');
        assert.deepEqual(overlayRes.l2Yield.allActorPes, ['none', 'none'], 'both dual actors must yield when L2 model submenu opens');
        assert.equal(overlayRes.l2Yield.sbOp, '0', 'B5: scroll-to-bottom button must hide when L2 model submenu opens');
        assert.equal(overlayRes.afterMdl.sbOp, '1', 'B5: scroll-to-bottom button must restore after model menu closes');
        assert.ok(overlayRes.permYield.stageZ < overlayRes.permMenuZ, `crab z-index (${overlayRes.permYield.stageZ}) must stay below host permissions menu (${overlayRes.permMenuZ})`);
        assert.equal(overlayRes.permYield.actorPe, 'none', 'B4: crab actor must yield pointer-events when host permissions menu opens');
        assert.deepEqual(overlayRes.permYield.allActorPes, ['none', 'none'], 'both dual actors must yield pointer-events when host permissions menu opens');

        // ── 3. B3, M1, M2, M3: Split pane (createElement, no innerHTML), mascot='off' with visible/hidden scroll button, and translate-only position recompute ──
        const splitAndOffRes = await evalJson(send, `(async () => {
          const origCv = document.querySelector('[data-testid="conversation-view"]');
          // M3: build second split pane via createElement (no innerHTML)
          const mkPane = (withScrollBtn) => {
            const cv2 = document.createElement('div');
            cv2.setAttribute('data-testid', 'conversation-view');
            cv2.style.cssText = 'position:relative;display:flex;flex-direction:column;height:260px;width:420px;overflow:hidden;';
            const vp2 = document.createElement('div');
            vp2.setAttribute('data-testid', 'autoscroll-viewport');
            vp2.style.cssText = 'flex:1 1 0%;min-height:0;overflow-y:auto;';
            const col2 = document.createElement('div');
            for (let i = 0; i < 12; i++) {
              const p = document.createElement('div');
              p.textContent = 'Split pane message line ' + i;
              p.style.cssText = 'height:28px;line-height:28px;';
              col2.appendChild(p);
            }
            vp2.appendChild(col2);
            cv2.appendChild(vp2);
            let sb2 = null;
            if (withScrollBtn) {
              sb2 = document.createElement('button');
              sb2.type = 'button';
              sb2.className = 'agy-scroll-bottom';
              sb2.setAttribute('aria-label', 'Scroll to Bottom');
              sb2.style.cssText = 'position:absolute;left:50%;bottom:112px;';
              cv2.appendChild(sb2);
            }
            const ib2 = document.createElement('div');
            ib2.setAttribute('data-testid', 'agent-input-box');
            ib2.style.cssText = 'flex-shrink:0;padding:6px 12px 10px;';
            const card2 = document.createElement('div');
            card2.className = 'surface-composer-card';
            card2.style.cssText = 'height:64px;';
            ib2.appendChild(card2);
            cv2.appendChild(ib2);
            return { cv2, vp2, col2, sb2 };
          };

          // 3a. Inactive split pane WITHOUT scroll button -> 0px padding
          const pNoBtn = mkPane(false);
          origCv.parentElement.appendChild(pNoBtn.cv2);
          window.__agPrism.sync();
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const secondAttrNoBtn = pNoBtn.cv2.getAttribute('data-ag-cs-crab-view');
          const secondPadNoBtn = getComputedStyle(pNoBtn.vp2).paddingBottom;
          pNoBtn.cv2.remove();

          // 3b. Inactive split pane WITH visible scroll button -> reserves >= 36px & zero prose overlap
          const pWithBtn = mkPane(true);
          origCv.parentElement.appendChild(pWithBtn.cv2);
          window.__agPrism.sync();
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          pWithBtn.vp2.scrollTop = pWithBtn.vp2.scrollHeight;
          await new Promise((r) => requestAnimationFrame(r));
          const secondPadWithBtn = getComputedStyle(pWithBtn.vp2).paddingBottom;
          const secondLastBottom = pWithBtn.col2.lastElementChild.getBoundingClientRect().bottom;
          const secondBtnTop = pWithBtn.sb2.getBoundingClientRect().top;
          pWithBtn.cv2.remove();

          // 3c. B3 + M1: Turn mascot off with visible scroll button -> reserves space so button does NOT occlude prose; then hide button -> display:none & 0px padding!
          const curCfg = window.__agPrism.getState().cfg;
          const vp = document.querySelector('[data-testid="autoscroll-viewport"]');
          const sb = document.querySelector('.agy-scroll-bottom');
          window.__agPrism.refreshConfig({ ...curCfg, mascot: 'off' });
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          vp.scrollTop = vp.scrollHeight;
          await new Promise((r) => requestAnimationFrame(r));
          const turns = Array.from(vp.querySelectorAll('.ag-conv-column > *'));
          const lastMsg = turns[turns.length - 1];
          const offHasCrab = document.documentElement.hasAttribute('data-ag-cs-has-crab');
          const offClrVar = vp.style.getPropertyValue('--ag-crab-clearance');
          const offVisPad = getComputedStyle(vp).paddingBottom;
          const offVisLastBottom = lastMsg.getBoundingClientRect().bottom;
          const offVisBtnTop = sb.getBoundingClientRect().top;

          // M1: host hides scroll button via [hidden] and .hidden -> must compute display:none and release clearance to 0px
          sb.hidden = true;
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const hiddenAttrDisp = getComputedStyle(sb).display;
          const offHiddenPad = getComputedStyle(vp).paddingBottom;
          sb.hidden = false;
          sb.classList.add('hidden');
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const hiddenClassDisp = getComputedStyle(sb).display;
          sb.classList.remove('hidden');
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const restoredDisp = getComputedStyle(sb).display;

          // Restore dual
          window.__agPrism.refreshConfig({ ...curCfg, mascot: 'dual' });
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

          // 3d. M2: composer card moves via CSS transform (same width/height) -> geometry recomputes via throttled rAF
          const compCard = document.querySelector('.surface-composer-card');
          const beforeBtnBottom = parseFloat(sb.style.getPropertyValue('--ag-scroll-btn-bottom'));
          const beforeClr = parseFloat(vp.style.getPropertyValue('--ag-crab-clearance'));
          compCard.style.transform = 'translateY(-36px)';
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
          const afterBtnBottom = parseFloat(sb.style.getPropertyValue('--ag-scroll-btn-bottom'));
          const afterClr = parseFloat(vp.style.getPropertyValue('--ag-crab-clearance'));
          const translatedSbBottom = sb.getBoundingClientRect().bottom;
          const translatedCardTop = compCard.getBoundingClientRect().top;
          compCard.style.transform = '';
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));

          return {
            secondAttrNoBtn,
            secondPadNoBtn,
            secondPadWithBtn,
            secondLastBottom,
            secondBtnTop,
            offHasCrab,
            offClrVar,
            offVisPad,
            offVisLastBottom,
            offVisBtnTop,
            hiddenAttrDisp,
            offHiddenPad,
            hiddenClassDisp,
            restoredDisp,
            beforeBtnBottom,
            afterBtnBottom,
            beforeClr,
            afterClr,
            translatedSbBottom,
            translatedCardTop,
          };
        })()`);
        assert.equal(splitAndOffRes.secondAttrNoBtn, '0', 'inactive split pane must be tagged data-ag-cs-crab-view="0"');
        assert.equal(splitAndOffRes.secondPadNoBtn, '0px', 'inactive split pane without crab or visible scroll button must reserve 0px');
        assert.ok(parseFloat(splitAndOffRes.secondPadWithBtn) >= 36, `B3: inactive split pane with visible scroll button must reserve >= 36px (got ${splitAndOffRes.secondPadWithBtn})`);
        assert.ok(splitAndOffRes.secondLastBottom <= splitAndOffRes.secondBtnTop + 0.5, `B3: split pane last message (${splitAndOffRes.secondLastBottom}) must sit above scroll button (${splitAndOffRes.secondBtnTop})`);

        assert.equal(splitAndOffRes.offHasCrab, false, 'mascot=off must clear data-ag-cs-has-crab');
        assert.equal(splitAndOffRes.offClrVar, '', 'mascot=off must clear --ag-crab-clearance');
        assert.ok(parseFloat(splitAndOffRes.offVisPad) >= 36, `B3: mascot=off with visible scroll button must reserve >= 36px (got ${splitAndOffRes.offVisPad})`);
        assert.ok(splitAndOffRes.offVisLastBottom <= splitAndOffRes.offVisBtnTop + 0.5, `B3: mascot=off last message (${splitAndOffRes.offVisLastBottom}) must not be occluded by scroll button (${splitAndOffRes.offVisBtnTop})`);

        assert.equal(splitAndOffRes.hiddenAttrDisp, 'none', 'M1: scroll button with [hidden] must have display:none');
        assert.equal(splitAndOffRes.offHiddenPad, '0px', 'B3+M1: mascot=off with hidden scroll button must reserve 0px');
        assert.equal(splitAndOffRes.hiddenClassDisp, 'none', 'M1: scroll button with .hidden must have display:none');
        assert.ok(splitAndOffRes.restoredDisp === 'flex' || splitAndOffRes.restoredDisp === 'inline-flex', `M1: visible scroll button must restore flex/inline-flex display (got ${splitAndOffRes.restoredDisp})`);

        assert.ok(splitAndOffRes.afterBtnBottom >= splitAndOffRes.beforeBtnBottom + 32, `M2: translating composer up 36px must lift --ag-scroll-btn-bottom (${splitAndOffRes.beforeBtnBottom} -> ${splitAndOffRes.afterBtnBottom})`);
        assert.ok(splitAndOffRes.afterClr >= splitAndOffRes.beforeClr + 32, `M2: translating composer up 36px must increase --ag-crab-clearance (${splitAndOffRes.beforeClr} -> ${splitAndOffRes.afterClr})`);
        assert.ok(splitAndOffRes.translatedSbBottom <= splitAndOffRes.translatedCardTop - 6, `M2: scroll button (${splitAndOffRes.translatedSbBottom}) must stay above translated composer card (${splitAndOffRes.translatedCardTop})`);

        // ── 4. Legacy crab alias -> dual & Light mode anti-occlusion ──
        await evalJson(send, `localStorage.clear()`);
        await waitReady(send, `${baseUrl}/?prism=1&theme=light&mascot=crab`, 1280, 820);
        const lightRes = await evalJson(send, `(async () => {
          const vp = document.querySelector('[data-testid="autoscroll-viewport"]');
          const stage = document.querySelector('.ag-cs-crab.ag-cs-dual-stage');
          const sb = document.querySelector('.agy-scroll-bottom');
          const snapGeom = () => {
            const actors = Array.from(stage.querySelectorAll('.ag-v2-mascot-actor'));
            const turns = Array.from(vp.querySelectorAll('.ag-conv-column > *'));
            const lastMsg = turns[turns.length - 1];
            const sbR = sb.getBoundingClientRect();
            const stR = stage.getBoundingClientRect();
            const lmR = lastMsg.getBoundingClientRect();
            const aKey = actors.map((a) => {
              const b = a.getBoundingClientRect();
              return [b.left, b.top, b.right, b.bottom].map((n) => Math.round(n * 2)).join(',');
            }).join('|');
            return [aKey, Math.round(lmR.bottom * 2), Math.round(stR.top * 2), Math.round(sbR.right * 2), Math.round(sbR.top * 2)].join(';');
          };
          const deadline = Date.now() + 1500;
          let prevKey = '';
          let stable = 0;
          while (Date.now() < deadline) {
            vp.scrollTop = vp.scrollHeight;
            await new Promise((r) => requestAnimationFrame(r));
            const runningAnims = typeof stage.getAnimations === 'function'
              ? stage.getAnimations({ subtree: true }).some((a) => a.playState === 'running')
              : false;
            const key = snapGeom();
            if (!runningAnims && key === prevKey) {
              stable += 1;
              if (stable >= 2) break;
            } else {
              prevKey = key;
              stable = 0;
            }
          }
          vp.scrollTop = vp.scrollHeight;
          const actors = Array.from(stage.querySelectorAll('.ag-v2-mascot-actor'));
          const turns = Array.from(vp.querySelectorAll('.ag-conv-column > *'));
          const lastMsg = turns[turns.length - 1];
          return {
            cfgMascot: window.__agPrism.getState().cfg.mascot,
            actorIds: actors.map((a) => a.getAttribute('data-mascot-id')),
            actorRects: actors.map((a) => {
              const b = a.getBoundingClientRect();
              return { id: a.getAttribute('data-mascot-id'), left: b.left, top: b.top, right: b.right, bottom: b.bottom };
            }),
            lastBottom: lastMsg.getBoundingClientRect().bottom,
            stageTop: stage.getBoundingClientRect().top,
            sbRect: { right: sb.getBoundingClientRect().right, top: sb.getBoundingClientRect().top },
            sbTop: sb.getBoundingClientRect().top,
            sbShadow: getComputedStyle(sb).boxShadow,
          };
        })()`);
        assert.equal(lightRes.cfgMascot, 'dual', 'legacy mascot=crab must normalize to dual in live Chromium');
        assert.deepEqual(lightRes.actorIds, ['cat', 'clawd'], 'legacy mascot=crab must mount both cat and clawd');
        for (const ar of lightRes.actorRects) {
          assert.ok(lightRes.lastBottom <= ar.top + 0.5, `light mode last message must sit above ${ar.id}`);
          assert.ok(lightRes.sbRect.right < ar.left, `light mode scroll-to-bottom must not overlap ${ar.id}`);
        }
        assert.ok(lightRes.lastBottom <= lightRes.stageTop + 0.5, 'light mode last message must sit above stage');
        assert.ok(lightRes.lastBottom <= lightRes.sbTop + 0.5, 'light mode last message must sit above scroll-to-bottom button');
        assert.equal(lightRes.sbShadow, 'none', 'light mode scroll-to-bottom must stay Direction A flat (no heavy shadow)');

        // ── 5. Narrow 480px & 360px: shield icon visible & clickable, model trigger clickable, zero occlusion, cat hides on narrow 360px & returns on widen ──
        for (const width of [480, 360]) {
          await waitReady(send, `${baseUrl}/?prism=1&theme=dark`, width, 820);
          const narrowRes = await evalJson(send, `(async () => {
            // Collapse sidebar & overview so conversation pane occupies narrow viewport
            const sbToggle = document.querySelector('[data-testid="sidebar-toggle"]');
            const sbPane = document.getElementById('ag-sidebar-pane');
            if (sbToggle && sbPane && sbPane.getAttribute('data-collapsed') !== 'true') sbToggle.click();
            const ovToggle = document.querySelector('[data-testid="toggle-overview-panel"]');
            const ovPane = document.getElementById('ag-overview-shell');
            if (ovToggle && ovPane && !ovPane.hidden && getComputedStyle(ovPane).display !== 'none') ovToggle.click();
            await new Promise((r) => setTimeout(r, 260));
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

            const vp = document.querySelector('[data-testid="autoscroll-viewport"]');
            vp.scrollTop = vp.scrollHeight;
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

            const footer = document.querySelector('.agy-composer-footer');
            const permBtn = document.querySelector('[data-testid="permissions-selector-trigger"]');
            const shieldWrap = permBtn.firstElementChild;
            const shieldSvg = permBtn.querySelector('svg');
            const permLabel = document.getElementById('ag-perm-trigger-label');
            const modelBtn = document.querySelector('[data-testid="model-selector-trigger"]');
            const stage = document.querySelector('.ag-cs-crab.ag-cs-dual-stage');
            const catEl = stage.querySelector('[data-mascot-id="cat"]');
            const clawdEl = stage.querySelector('[data-mascot-id="clawd"]');
            const visibleActors = Array.from(stage.querySelectorAll('.ag-v2-mascot-actor')).filter((a) => getComputedStyle(a).display !== 'none');
            const sb = document.querySelector('.agy-scroll-bottom');
            const turns = Array.from(vp.querySelectorAll('.ag-conv-column > *'));
            const lastMsg = turns[turns.length - 1];

            const r = (el) => {
              const b = el.getBoundingClientRect();
              return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height };
            };
            const permRect = r(permBtn);
            const shieldRect = r(shieldSvg);
            const hit = document.elementFromPoint(permRect.left + permRect.width / 2, permRect.top + permRect.height / 2);
            const shieldHittable = !!(hit && (hit === permBtn || permBtn.contains(hit)));
            permBtn.click();
            await new Promise((r) => setTimeout(r, 60));
            const permOpened = !!document.querySelector('[data-testid="permissions-menu"]') && permBtn.getAttribute('aria-expanded') === 'true';
            permBtn.click();

            return {
              footerTier: footer.getAttribute('data-t') || '',
              footerW: footer.getBoundingClientRect().width,
              stageW: stage.getBoundingClientRect().width,
              permRect,
              permOpacity: getComputedStyle(permBtn).opacity,
              shieldRect,
              shieldWrapOpacity: getComputedStyle(shieldWrap).opacity,
              permLabelDisplay: getComputedStyle(permLabel).display,
              shieldHittable,
              permOpened,
              modelRect: r(modelBtn),
              sbRect: r(sb),
              actorRect: r(clawdEl),
              visibleActorIds: visibleActors.map((a) => a.getAttribute('data-mascot-id')),
              visibleActorRects: visibleActors.map((a) => ({ id: a.getAttribute('data-mascot-id'), ...r(a) })),
              catDisplay: catEl ? getComputedStyle(catEl).display : 'missing',
              catNarrowAttr: catEl ? catEl.getAttribute('data-ag-mascot-narrow-hide') : null,
              clawdDisplay: clawdEl ? getComputedStyle(clawdEl).display : 'missing',
              stageRect: r(stage),
              lastMsgBottom: lastMsg.getBoundingClientRect().bottom,
              vpPadBottom: parseFloat(getComputedStyle(vp).paddingBottom),
            };
          })()`);

          assert.ok(narrowRes.footerTier.split(/\s+/).includes('2'), `${width}px footer must enter data-t~="2" (got "${narrowRes.footerTier}", w=${narrowRes.footerW})`);
          assert.ok(narrowRes.permRect.width >= 24 && narrowRes.permRect.height >= 24, `${width}px permissions button must stay clickable (${narrowRes.permRect.width}x${narrowRes.permRect.height})`);
          assert.equal(narrowRes.permOpacity, '1');
          assert.ok(narrowRes.shieldRect.width >= 10 && narrowRes.shieldRect.height >= 10, `${width}px shield SVG must stay visible (${narrowRes.shieldRect.width}x${narrowRes.shieldRect.height})`);
          assert.equal(narrowRes.shieldWrapOpacity, '1', `${width}px shield wrapper must stay opacity 1`);
          assert.equal(narrowRes.permLabelDisplay, 'none', `${width}px permissions label text must fold away`);
          assert.equal(narrowRes.shieldHittable, true, `${width}px permissions shield button must pass elementFromPoint hit-test`);
          assert.equal(narrowRes.permOpened, true, `${width}px clicking permissions shield button must open permissions menu`);
          assert.ok(narrowRes.modelRect.width >= 44 && narrowRes.modelRect.height >= 24, `${width}px model button must preserve clickable minimum pill (${narrowRes.modelRect.width}x${narrowRes.modelRect.height})`);
          assert.ok(narrowRes.lastMsgBottom <= narrowRes.stageRect.top + 0.5, `${width}px scrolled-to-bottom last message must stay above stage`);
          assert.equal(narrowRes.clawdDisplay, 'block', `${width}px clawd must stay visible`);
          if (width === 360) {
            assert.equal(narrowRes.catDisplay, 'none', `360px narrow stage (${narrowRes.stageW}px < 380px) must hide cat`);
            assert.equal(narrowRes.catNarrowAttr, '1', '360px hidden cat must stamp data-ag-mascot-narrow-hide="1"');
            assert.deepEqual(narrowRes.visibleActorIds, ['clawd'], '360px narrow pane must leave strictly clawd visible');
          } else {
            assert.notEqual(narrowRes.catDisplay, 'none', `480px stage (${narrowRes.stageW}px >= 396px) must show cat`);
            assert.deepEqual(narrowRes.visibleActorIds, ['cat', 'clawd'], '480px pane must keep both cat and clawd visible');
          }
          for (const ar of narrowRes.visibleActorRects) {
            assert.ok(narrowRes.lastMsgBottom <= ar.top + 0.5, `${width}px last message (${narrowRes.lastMsgBottom}) must stay above ${ar.id} (${ar.top})`);
            assert.ok(narrowRes.sbRect.right < ar.left, `${width}px scroll-to-bottom button (${narrowRes.sbRect.right}) must not overlap ${ar.id} (${ar.left})`);
            assert.ok(ar.bottom <= narrowRes.permRect.top, `${width}px ${ar.id} must not overlap Turbo shield`);
          }
        }

        // 5b. Live widen from 360px back to 520px: cat returns automatically, both clear of scroll button & prose, and clearance expands for cat
        await send('Emulation.setDeviceMetricsOverride', { width: 520, height: 820, deviceScaleFactor: 1, mobile: false });
        const widenRes = await evalJson(send, `(async () => {
          await new Promise((r) => setTimeout(r, 260));
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const vp = document.querySelector('[data-testid="autoscroll-viewport"]');
          vp.scrollTop = vp.scrollHeight;
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const stage = document.querySelector('.ag-cs-crab.ag-cs-dual-stage');
          const catEl = stage.querySelector('[data-mascot-id="cat"]');
          const clawdEl = stage.querySelector('[data-mascot-id="clawd"]');
          const sb = document.querySelector('.agy-scroll-bottom');
          const turns = Array.from(vp.querySelectorAll('.ag-conv-column > *'));
          const lastMsg = turns[turns.length - 1];
          const r = (el) => {
            const b = el.getBoundingClientRect();
            return { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
          };
          return {
            stageW: stage.getBoundingClientRect().width,
            catDisplay: getComputedStyle(catEl).display,
            catNarrowAttr: catEl.getAttribute('data-ag-mascot-narrow-hide'),
            catRect: r(catEl),
            clawdRect: r(clawdEl),
            sbRect: r(sb),
            lastMsgBottom: lastMsg.getBoundingClientRect().bottom,
            vpPadBottom: parseFloat(getComputedStyle(vp).paddingBottom),
          };
        })()`);
        assert.notEqual(widenRes.catDisplay, 'none', `widening back to 520px (stage ${widenRes.stageW}px) must restore cat`);
        assert.equal(widenRes.catNarrowAttr, null, 'restored cat must clear data-ag-mascot-narrow-hide');
        assert.ok(widenRes.sbRect.right < widenRes.catRect.left && widenRes.sbRect.right < widenRes.clawdRect.left, 'restored cat & clawd must both stay clear of scroll-to-bottom button');
        assert.ok(widenRes.lastMsgBottom <= widenRes.catRect.top + 0.5 && widenRes.lastMsgBottom <= widenRes.clawdRect.top + 0.5, 'restored cat & clawd must stay below scrolled-to-bottom prose');
        assert.ok(widenRes.vpPadBottom >= 47, `restored dual clearance (${widenRes.vpPadBottom}px) must cover cat height`);

        // ── 6. Idle 0 rAF (plus single coalesced ResizeObserver update) ──
        await waitReady(send, `${baseUrl}/?prism=1&theme=dark`, 1280, 820);
        const rafRes = await evalJson(send, `(async () => {
          // Wait for initial mount & entry animations to finish completely
          await new Promise((r) => setTimeout(r, 700));
          let rafCalls = 0;
          const origRaf = window.requestAnimationFrame.bind(window);
          window.requestAnimationFrame = (cb) => {
            rafCalls += 1;
            return origRaf(cb);
          };
          // Measure 500ms pure idle window
          await new Promise((r) => setTimeout(r, 500));
          const idleRafs = rafCalls;
          // Also verify unfocused idle window
          document.documentElement.setAttribute('data-ag-cs-win-blur', '1');
          window.dispatchEvent(new Event('blur'));
          await new Promise((r) => setTimeout(r, 400));
          const blurRafs = rafCalls - idleRafs;
          window.requestAnimationFrame = origRaf;
          return { idleRafs, blurRafs };
        })()`);
        assert.equal(rafRes.idleRafs, 0, `idle page must trigger 0 rAF over 500ms (got ${rafRes.idleRafs})`);
        assert.equal(rafRes.blurRafs, 0, `blurred/unfocused page must trigger 0 rAF over 400ms (got ${rafRes.blurRafs})`);

        // ── 7. Round 2 B1: L1 & L2 model menus retained in DOM when closed + aria-controls linkage + plain context-menu exclusion ──
        await waitReady(send, `${baseUrl}/?prism=1&theme=dark`, 1280, 820);
        const r2B1Res = await evalJson(send, `(async () => {
          const stage = document.querySelector('.ag-cs-crab.ag-cs-dual-stage');
          const actor = stage.querySelector('.ag-v2-mascot-actor');
          const sb = document.querySelector('.agy-scroll-bottom');
          const modelTrig = document.querySelector('[data-testid="model-selector-trigger"]');
          const stateStyle = document.createElement('style');
          stateStyle.textContent = '.block{display:block;}[data-state="closed"],[data-closed="true"],[data-closed=""]{display:none;}';
          document.head.appendChild(stateStyle);
          const snap = () => ({
            menuAttr: document.documentElement.getAttribute('data-ag-cs-model-menu'),
            stageZ: parseInt(getComputedStyle(stage).zIndex, 10),
            stagePe: getComputedStyle(stage).pointerEvents,
            actorPe: getComputedStyle(actor).pointerEvents,
            sbOp: getComputedStyle(sb).opacity,
            sbPe: getComputedStyle(sb).pointerEvents,
            sbVis: getComputedStyle(sb).visibility,
          });
          const waitFrames = () => new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), 60));

          // 7a. Plain context-menu-submenu-popup without model markers MUST NOT trigger model-menu yielding
          const plainSub = document.createElement('div');
          plainSub.setAttribute('data-testid', 'context-menu-submenu-popup');
          const plainItem = document.createElement('div');
          plainItem.setAttribute('role', 'menuitem');
          plainItem.textContent = 'Copy Path';
          plainSub.appendChild(plainItem);
          document.body.appendChild(plainSub);
          await waitFrames();
          const plainAuto = snap();
          window.__agPrism.sync();
          await waitFrames();
          const plainSynced = snap();
          plainSub.remove();
          await waitFrames();

          // 7b. L2 submenu retained in DOM: open -> close via hidden/aria-hidden/data-state=closed (display:none) -> recovers automatically & after sync -> reopen in-place
          const l2 = document.createElement('div');
          l2.setAttribute('data-testid', 'context-menu-submenu-popup');
          l2.setAttribute('data-ag-cs-orch-l2', '1');
          document.body.appendChild(l2);
          await waitFrames();
          const l2Open = snap();

          l2.hidden = true;
          l2.setAttribute('aria-hidden', 'true');
          l2.setAttribute('data-state', 'closed');
          await waitFrames();
          const l2ClosedAuto = snap();
          window.__agPrism.sync();
          await waitFrames();
          const l2ClosedSync = snap();

          // Reopen retained L2 node and test data-closed + inline display:none + visibility:hidden individually
          l2.hidden = false;
          l2.removeAttribute('aria-hidden');
          l2.setAttribute('data-state', 'open');
          await waitFrames();
          const l2Reopened = snap();

          l2.setAttribute('data-closed', '');
          await waitFrames();
          const l2DataClosed = snap();
          l2.removeAttribute('data-closed');
          await waitFrames();

          l2.style.visibility = 'hidden';
          await waitFrames();
          const l2VisHidden = snap();
          l2.remove();
          await waitFrames();

          // 7c. L1 model-selector-panel (real host list structure + class="block") retained in DOM when closed
          const l1Ov = document.createElement('div');
          l1Ov.className = 'agy-overlay';
          const l1 = document.createElement('div');
          l1.setAttribute('data-testid', 'model-selector-panel');
          l1.className = 'ces-ag-panel-enhanced block';
          l1.setAttribute('data-ag-ui-model-list', 'host');
          const l1List = document.createElement('div');
          const l1Item = document.createElement('div');
          l1Item.setAttribute('role', 'menuitem');
          l1Item.setAttribute('data-testid', 'model-selector-item');
          l1Item.textContent = 'Claude Opus 5.5';
          l1List.appendChild(l1Item);
          l1.appendChild(l1List);
          l1Ov.appendChild(l1);
          document.body.appendChild(l1Ov);
          await waitFrames();
          const l1OpenDisp = getComputedStyle(l1).display;
          const l1Open = snap();
          const l1OvOpenAttr = l1Ov.getAttribute('data-ag-cs-model-overlay');

          // Close L1 via [hidden] while keeping class="block" -> must be display:none
          l1.hidden = true;
          await waitFrames();
          const l1HiddenAttrDisp = getComputedStyle(l1).display;
          const l1HiddenAttrSnap = snap();
          l1.hidden = false;
          await waitFrames();

          // Close L1 via data-state="closed" + aria-hidden="true" (without [hidden], keeping class="block") -> must be display:none!
          l1.setAttribute('aria-hidden', 'true');
          l1.setAttribute('data-state', 'closed');
          await waitFrames();
          const l1ClosedDisp = getComputedStyle(l1).display;
          const l1ClosedAuto = snap();
          const l1OvClosedAttr = l1Ov.getAttribute('data-ag-cs-model-overlay');
          window.__agPrism.sync();
          await waitFrames();
          const l1ClosedSync = snap();

          // Reopen L1 (still class="block" -> must stay flex), then close via inline style display:none on retained node
          l1.removeAttribute('aria-hidden');
          l1.setAttribute('data-state', 'open');
          await waitFrames();
          const l1ReopenDisp = getComputedStyle(l1).display;
          const l1Reopen = snap();
          l1.style.display = 'none';
          await waitFrames();
          const l1StyleNoneDisp = getComputedStyle(l1).display;
          const l1StyleNone = snap();
          l1Ov.remove();
          await waitFrames();

          // 7d. Submenu linked strictly via model trigger aria-controls (no model-selector testid on popup)
          const ariaPopup = document.createElement('div');
          ariaPopup.id = 'ag-radix-model-sub-test';
          ariaPopup.setAttribute('data-testid', 'context-menu-submenu-popup');
          document.body.appendChild(ariaPopup);
          modelTrig.setAttribute('aria-controls', 'ag-radix-model-sub-test');
          await waitFrames();
          const ariaLinkedOpen = snap();
          ariaPopup.setAttribute('data-state', 'closed');
          await waitFrames();
          const ariaLinkedClosed = snap();
          modelTrig.removeAttribute('aria-controls');
          ariaPopup.remove();
          stateStyle.remove();
          await waitFrames();

          // 7e. 3,000 unrelated [data-testid] + [aria-controls] nodes in real Chromium DOM: 0 broad [data-testid]/[aria-controls] queries & < 10ms
          const bulkFrag = document.createDocumentFragment();
          const bulkHost = document.createElement('div');
          for (let i = 0; i < 3000; i++) {
            const d = document.createElement('div');
            d.setAttribute('data-testid', 'stream-turn-node-' + i);
            if ((i & 3) === 0) d.setAttribute('aria-controls', 'turn-panel-' + i);
            bulkHost.appendChild(d);
          }
          bulkFrag.appendChild(bulkHost);
          document.querySelector('[data-testid="autoscroll-viewport"]').appendChild(bulkFrag);
          const chrDocSelectors = [];
          let chrMatchedBulk = 0;
          const origChrQsa = document.querySelectorAll.bind(document);
          document.querySelectorAll = (sel) => {
            chrDocSelectors.push(sel);
            const list = origChrQsa(sel);
            for (let i = 0; i < list.length; i++) if (bulkHost.contains(list[i])) chrMatchedBulk += 1;
            return list;
          };
          const tBulk0 = performance.now();
          const chrBulkOpen = window.__agPrismModelGlyphCrystal.findOpenModelMenus(document, window);
          const chrBulkMs = performance.now() - tBulk0;
          document.querySelectorAll = origChrQsa;
          bulkHost.remove();

          return {
            plainAuto, plainSynced,
            l2Open, l2ClosedAuto, l2ClosedSync, l2Reopened, l2DataClosed, l2VisHidden,
            l1OpenDisp, l1Open, l1OvOpenAttr, l1HiddenAttrDisp, l1HiddenAttrSnap, l1ClosedDisp, l1ClosedAuto, l1OvClosedAttr, l1ClosedSync, l1ReopenDisp, l1Reopen, l1StyleNoneDisp, l1StyleNone,
            ariaLinkedOpen, ariaLinkedClosed,
            chrDocSelectors, chrMatchedBulk, chrBulkAny: !!chrBulkOpen.anyMenu, chrBulkMs,
          };
        })()`);

        const assertRecovered = (s, label) => {
          assert.equal(s.menuAttr, null, `${label}: data-ag-cs-model-menu must clear`);
          assert.equal(s.stageZ, 18, `${label}: crab stage z-index must restore to 18`);
          assert.equal(s.actorPe, 'auto', `${label}: crab actor pointer-events must restore to auto`);
          assert.equal(s.sbOp, '1', `${label}: scroll button opacity must restore to 1`);
          assert.equal(s.sbPe, 'auto', `${label}: scroll button pointer-events must restore to auto`);
          assert.equal(s.sbVis, 'visible', `${label}: scroll button visibility must restore to visible`);
        };
        const assertYielded = (s, label) => {
          assert.equal(s.menuAttr, '1', `${label}: data-ag-cs-model-menu must be "1"`);
          assert.equal(s.stageZ, 8, `${label}: crab stage z-index must drop to 8`);
          assert.equal(s.actorPe, 'none', `${label}: crab actor pointer-events must yield`);
          assert.equal(s.sbOp, '0', `${label}: scroll button opacity must drop to 0`);
          assert.equal(s.sbPe, 'none', `${label}: scroll button pointer-events must yield`);
          assert.equal(s.sbVis, 'hidden', `${label}: scroll button visibility must be hidden`);
        };

        assertRecovered(r2B1Res.plainAuto, 'B1 plain context-menu-submenu-popup (auto)');
        assertRecovered(r2B1Res.plainSynced, 'B1 plain context-menu-submenu-popup (manual sync)');
        assertYielded(r2B1Res.l2Open, 'B1 L2 open');
        assertRecovered(r2B1Res.l2ClosedAuto, 'B1 L2 closed but retained in DOM (MutationObserver)');
        assertRecovered(r2B1Res.l2ClosedSync, 'B1 L2 closed but retained in DOM (manual sync)');
        assertYielded(r2B1Res.l2Reopened, 'B1 retained L2 reopened in-place');
        assertRecovered(r2B1Res.l2DataClosed, 'B1 retained L2 closed via data-closed');
        assertRecovered(r2B1Res.l2VisHidden, 'B1 retained L2 closed via visibility:hidden');

        assert.equal(r2B1Res.l1OpenDisp, 'flex', 'B1/Patch2: open model-selector-panel with class="block" must compute display:flex !important');
        assertYielded(r2B1Res.l1Open, 'B1 L1 open');
        assert.equal(r2B1Res.l1OvOpenAttr, '1', 'B1 L1 open must stamp data-ag-cs-model-overlay');
        assert.equal(r2B1Res.l1HiddenAttrDisp, 'none', 'B1/Patch2: model-selector-panel with class="block" + [hidden] must compute display:none');
        assertRecovered(r2B1Res.l1HiddenAttrSnap, 'B1/Patch2 L1 with class="block" + [hidden]');
        assert.equal(r2B1Res.l1ClosedDisp, 'none', 'B1/Patch2: model-selector-panel with class="block" + data-state="closed" must compute display:none');
        assert.equal(r2B1Res.l1OvClosedAttr, null, 'B1 L1 closed must clear data-ag-cs-model-overlay');
        assertRecovered(r2B1Res.l1ClosedAuto, 'B1 L1 closed but retained in DOM (MutationObserver)');
        assertRecovered(r2B1Res.l1ClosedSync, 'B1 L1 closed but retained in DOM (manual sync)');
        assert.equal(r2B1Res.l1ReopenDisp, 'flex', 'B1/Patch2: reopened model-selector-panel with class="block" must compute display:flex');
        assertYielded(r2B1Res.l1Reopen, 'B1 retained L1 reopened in-place');
        assert.equal(r2B1Res.l1StyleNoneDisp, 'none', 'B1/Patch2: model-selector-panel with inline style display:none must compute display:none');
        assertRecovered(r2B1Res.l1StyleNone, 'B1 retained L1 closed via inline style display:none');

        assertYielded(r2B1Res.ariaLinkedOpen, 'B1 popup linked via model trigger aria-controls (open)');
        assertRecovered(r2B1Res.ariaLinkedClosed, 'B1 popup linked via model trigger aria-controls (closed in DOM)');
        assert.equal(r2B1Res.chrBulkAny, false);
        assert.equal(r2B1Res.chrMatchedBulk, 0, 'Patch1 Chromium: 0 of 3,000 unrelated data-testid nodes matched');
        assert.equal(r2B1Res.chrDocSelectors.length, 1, 'Patch1 Chromium: strictly 1 document.querySelectorAll call');
        assert.ok(r2B1Res.chrBulkMs < 15, `Patch1 Chromium: findOpenModelMenus with 3,000 data-testid nodes must finish < 15ms (got ${r2B1Res.chrBulkMs.toFixed(2)}ms)`);

        // ── 8. Round 2 M1: Scroll-to-bottom button leaves Tab order while yielding (Effort Card, Pulse Cards, Model Menu) & restores on close ──
        const focusAnchorReady = await evalJson(send, `(() => {
          const sb = document.querySelector('.agy-scroll-bottom');
          const anchor = document.createElement('button');
          anchor.id = 'ag-test-pre-sb-focus';
          anchor.type = 'button';
          anchor.textContent = 'Pre-SB';
          sb.parentElement.insertBefore(anchor, sb);
          anchor.focus();
          return document.activeElement === anchor;
        })()`);
        assert.equal(focusAnchorReady, true);

        const pressTabAndReadActive = async () => {
          await evalJson(send, `(() => { document.getElementById('ag-test-pre-sb-focus').focus(); })()`);
          await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
          await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
          return evalJson(send, `(() => {
            const sb = document.querySelector('.agy-scroll-bottom');
            const tabHitSb = document.activeElement === sb;
            sb.focus();
            const programmaticHitSb = document.activeElement === sb;
            return { tabHitSb, programmaticHitSb, sbVis: getComputedStyle(sb).visibility };
          })()`);
        };

        // Baseline: Tab reaches scroll-to-bottom button
        const baseTab = await pressTabAndReadActive();
        assert.equal(baseTab.sbVis, 'visible');
        assert.equal(baseTab.tabHitSb, true, 'M1 baseline: Tab must reach visible scroll-to-bottom button');

        // M1a: Effort Card open -> Tab skips scroll-to-bottom button; closing Effort Card restores Tab focusability
        await evalJson(send, `(async () => {
          document.querySelector('[data-testid="model-selector-trigger"]').click();
          await new Promise((r) => setTimeout(r, 100));
        })()`);
        const effCardOpenCheck = await evalJson(send, `document.documentElement.getAttribute('data-ces-card-open')`);
        assert.equal(effCardOpenCheck, '1', 'M1: Effort Card must be open before Tab test');
        const effTab = await pressTabAndReadActive();
        assert.equal(effTab.sbVis, 'hidden', 'M1: scroll button must be visibility:hidden while Effort Card is open');
        assert.equal(effTab.tabHitSb, false, 'M1: Tab must NOT focus scroll button while Effort Card is open');
        assert.equal(effTab.programmaticHitSb, false, 'M1: scroll button must not be focusable while Effort Card is open');
        await evalJson(send, `(async () => {
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await new Promise((r) => setTimeout(r, 80));
        })()`);
        const afterEffTab = await pressTabAndReadActive();
        assert.equal(afterEffTab.sbVis, 'visible', 'M1: scroll button visibility must restore after Effort Card closes');
        assert.equal(afterEffTab.tabHitSb, true, 'M1: Tab must focus scroll button again after Effort Card closes');

        // M1b: Pulse Context Card open -> Tab skips scroll-to-bottom button; closing restores Tab focusability
        await evalJson(send, `(async () => {
          const pulseHost = document.querySelector('#ag-prism-pulse-bar,[data-ag-prism-pulse-bar],[data-ag-prism-fallback="1"]');
          pulseHost?.shadowRoot?.querySelector('[data-card="context"]')?.click();
          await new Promise((r) => setTimeout(r, 80));
        })()`);
        const pulseTab = await pressTabAndReadActive();
        assert.equal(pulseTab.sbVis, 'hidden', 'M1: scroll button must be visibility:hidden while Context Card is open');
        assert.equal(pulseTab.tabHitSb, false, 'M1: Tab must NOT focus scroll button while Context Card is open');
        await evalJson(send, `(async () => {
          const pulseHost = document.querySelector('#ag-prism-pulse-bar,[data-ag-prism-pulse-bar],[data-ag-prism-fallback="1"]');
          pulseHost?.shadowRoot?.querySelector('[data-card="context"]')?.click();
          await new Promise((r) => setTimeout(r, 80));
          document.getElementById('ag-test-pre-sb-focus')?.remove();
        })()`);
        const afterPulseVis = await evalJson(send, `getComputedStyle(document.querySelector('.agy-scroll-bottom')).visibility`);
        assert.equal(afterPulseVis, 'visible', 'M1: scroll button visibility must restore after Context Card closes');

        // ── 9. Round 2 B2 & B3: Host inline style / hiding class parity & scroll button replacement when mascot='off' ──
        const r2B2B3Res = await evalJson(send, `(async () => {
          const curCfg = window.__agPrism.getState().cfg;
          const cv = document.querySelector('[data-testid="conversation-view"]');
          const vp = document.querySelector('[data-testid="autoscroll-viewport"]');
          const card = document.querySelector('.surface-composer-card');
          const turns = Array.from(vp.querySelectorAll('.ag-conv-column > *'));
          const lastMsg = turns[turns.length - 1];
          const waitFrames = () => new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), 60));

          window.__agPrism.refreshConfig({ ...curCfg, mascot: 'off' });
          await waitFrames();

          // B2a: Inline display:none + resize + scroll to bottom -> CSS must NOT force display:flex; 0px clearance; 0x0 rect (zero prose overlap)
          const sb = document.querySelector('.agy-scroll-bottom');
          sb.style.display = 'none';
          window.dispatchEvent(new Event('resize'));
          await waitFrames();
          vp.scrollTop = vp.scrollHeight;
          await new Promise((r) => requestAnimationFrame(r));
          const inlineNoneDisp = getComputedStyle(sb).display;
          const inlineNonePad = getComputedStyle(vp).paddingBottom;
          const inlineNoneSeat = sb.getAttribute('data-ag-cs-scroll-seat');
          const inlineNoneRect = sb.getBoundingClientRect();

          // Restore from inline display:none -> seats again & reserves >= 36px
          sb.style.display = '';
          await waitFrames();
          vp.scrollTop = vp.scrollHeight;
          await new Promise((r) => requestAnimationFrame(r));
          const afterInlineDisp = getComputedStyle(sb).display;
          const afterInlinePad = getComputedStyle(vp).paddingBottom;
          const afterInlineSeat = sb.getAttribute('data-ag-cs-scroll-seat');

          // B2b: Custom host hiding class (.ag-host-custom-hide { display: none }) -> respected, 0px clearance
          const hideStyle = document.createElement('style');
          hideStyle.textContent = '.ag-host-custom-hide{display:none;}';
          document.head.appendChild(hideStyle);
          sb.classList.add('ag-host-custom-hide');
          await waitFrames();
          const customClsDisp = getComputedStyle(sb).display;
          const customClsPad = getComputedStyle(vp).paddingBottom;
          sb.classList.remove('ag-host-custom-hide');
          hideStyle.remove();
          await waitFrames();

          // B3: mascot=off, remove scroll-to-bottom button, wait for layout sync, then insert an equivalent new node WITHOUT calling sync()
          const sbParent = sb.parentElement;
          const sbNext = sb.nextSibling;
          const sbClass = sb.className;
          sb.remove();
          await waitFrames();
          const removedPad = getComputedStyle(vp).paddingBottom;
          const removedClrAttr = cv.getAttribute('data-ag-cs-scroll-clr');

          const newSb = document.createElement('button');
          newSb.type = 'button';
          newSb.className = sbClass;
          newSb.setAttribute('aria-label', 'Scroll to Bottom');
          sbParent.insertBefore(newSb, sbNext);

          // Wait up to 250ms (no manual sync!) and verify seat + padding + non-occlusion
          await new Promise((r) => setTimeout(r, 120));
          await new Promise((r) => requestAnimationFrame(r));
          vp.scrollTop = vp.scrollHeight;
          await new Promise((r) => requestAnimationFrame(r));
          const remountSeat = newSb.getAttribute('data-ag-cs-scroll-seat');
          const remountPad = getComputedStyle(vp).paddingBottom;
          const remountSbRect = newSb.getBoundingClientRect();
          const remountLastBottom = lastMsg.getBoundingClientRect().bottom;
          const remountCardTop = card.getBoundingClientRect().top;

          // Verify 0 idle rAF after remount settles
          let postRemountRafs = 0;
          const origRaf = window.requestAnimationFrame.bind(window);
          window.requestAnimationFrame = (cb) => { postRemountRafs += 1; return origRaf(cb); };
          await new Promise((r) => setTimeout(r, 300));
          window.requestAnimationFrame = origRaf;

          return {
            inlineNoneDisp,
            inlineNonePad,
            inlineNoneSeat,
            inlineNoneRect: { width: inlineNoneRect.width, height: inlineNoneRect.height, top: inlineNoneRect.top, bottom: inlineNoneRect.bottom },
            afterInlineDisp,
            afterInlinePad,
            afterInlineSeat,
            customClsDisp,
            customClsPad,
            removedPad,
            removedClrAttr,
            remountSeat,
            remountPad,
            remountSbTop: remountSbRect.top,
            remountSbBottom: remountSbRect.bottom,
            remountLastBottom,
            remountCardTop,
            postRemountRafs,
          };
        })()`);

        assert.equal(r2B2B3Res.inlineNoneDisp, 'none', 'B2: inline display:none on scroll button must NOT be overridden to flex');
        assert.equal(r2B2B3Res.inlineNonePad, '0px', 'B2: inline display:none on scroll button must reserve 0px');
        assert.equal(r2B2B3Res.inlineNoneSeat, null, 'B2: hidden scroll button must not keep data-ag-cs-scroll-seat');
        assert.equal(r2B2B3Res.inlineNoneRect.height, 0, 'B2: hidden scroll button must have 0 height (zero intersection with prose)');
        assert.ok(r2B2B3Res.afterInlineDisp === 'flex' || r2B2B3Res.afterInlineDisp === 'inline-flex', `B2: clearing inline display:none must restore flex/inline-flex (got ${r2B2B3Res.afterInlineDisp})`);
        assert.equal(r2B2B3Res.afterInlineSeat, '1', 'B2: restored scroll button must regain scroll-seat');
        assert.ok(parseFloat(r2B2B3Res.afterInlinePad) >= 36, `B2: restored scroll button must reserve >= 36px (got ${r2B2B3Res.afterInlinePad})`);
        assert.equal(r2B2B3Res.customClsDisp, 'none', 'B2: custom host hiding class must hide scroll button');
        assert.equal(r2B2B3Res.customClsPad, '0px', 'B2: custom host hiding class must reserve 0px');

        assert.equal(r2B2B3Res.removedPad, '0px', 'B3: removing scroll button with mascot=off must drop clearance to 0px');
        assert.equal(r2B2B3Res.removedClrAttr, null, 'B3: removing scroll button must clear data-ag-cs-scroll-clr');
        assert.equal(r2B2B3Res.remountSeat, '1', 'B3: remounted scroll button with mascot=off must auto-acquire data-ag-cs-scroll-seat="1" without manual sync');
        assert.ok(parseFloat(r2B2B3Res.remountPad) >= 36, `B3: remounted scroll button with mascot=off must auto-reserve >= 36px (got ${r2B2B3Res.remountPad})`);
        assert.ok(r2B2B3Res.remountSbBottom <= r2B2B3Res.remountCardTop - 6, `B3: remounted scroll button (${r2B2B3Res.remountSbBottom}) must sit above composer card (${r2B2B3Res.remountCardTop})`);
        assert.ok(r2B2B3Res.remountLastBottom <= r2B2B3Res.remountSbTop + 0.5, `B3: scrolled-to-bottom last message (${r2B2B3Res.remountLastBottom}) must not overlap remounted scroll button (${r2B2B3Res.remountSbTop})`);
        assert.equal(r2B2B3Res.postRemountRafs, 0, `B3: remount geometry refresh must add 0 persistent rAF (got ${r2B2B3Res.postRemountRafs})`);
      },
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
