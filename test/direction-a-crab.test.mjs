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

test('Direction A Batch 6: crab-only default, legacy crab+cat silent migration, 2-option Settings UI, and Ch1 budget (< 450,000 B, 0 cat assets)', () => {
  // 1. Default config & config.example.json use single crab ('r:c1')
  assert.equal(cdp.DEFAULT_CONFIG.mascot, 'r:c1', 'DEFAULT_CONFIG.mascot must default to single crab r:c1');
  const exampleCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.example.json'), 'utf8'));
  assert.equal(exampleCfg.mascot, 'r:c1', 'config.example.json mascot must default to r:c1');

  // 2. B2: unified mascot parser parity across cdp, settings-panel import, dual-mascot-rig, and ui-runtime/localStorage
  for (const [raw, expected, strictValid] of [
    ['r:c1', 'r:c1', true],
    ['crab', 'r:c1', true],
    ['dual', 'r:c1', true],
    ['r:c1,k1', 'r:c1', true],
    ['r:k1,c1', 'r:c1', true],
    ['r:c1,k1,d0', 'r:c1', true],
    ['r:c2,k1', 'r:c1', true],
    ['off', 'off', true],
    ['r:c0', 'off', true],
    ['r:c0,k0,d0,w0', 'off', true],
    ['', 'off', false],
    ['r:cccc', 'r:c1', false],
    ['invalid', 'r:c1', false],
  ]) {
    assert.equal(cdp.validateConfigEntry('mascot', raw), strictValid, `cdp validator parity for "${raw}"`);
    assert.equal(rig.isValidMascotValue(raw), strictValid, `rig validator parity for "${raw}"`);
    const imp = settingsPanel.validateImportedConfigJson(JSON.stringify({ mascot: raw }));
    assert.equal(imp.ok, strictValid, `import validator parity for "${raw}"`);
    if (strictValid) assert.equal(imp.settings.mascot, expected, `import canonical mismatch for "${raw}"`);
    assert.equal(cdp.reconcileConfigAliases({ mascot: raw }).mascot, expected, `cdp reconcile mismatch for "${raw}"`);
    assert.equal(rig.normalizeMascotValue(raw), expected, `rig normalize mismatch for "${raw}"`);
  }

  // 3. Ch1 main bundle < 450,000 B and contains zero cat sprite assets
  const ch1 = cdp.buildInjectExpression(cdp.DEFAULT_CONFIG, { bundleCachePath: '' });
  const ch1Bytes = Buffer.byteLength(ch1, 'utf8');
  assert.ok(ch1Bytes < 450_000, `Ch1 bundle (${ch1Bytes} B) must stay < 450,000 B`);
  assert.equal(ch1.includes('k.ears'), false, 'Ch1 must not bundle cat sprites');
  assert.equal(ch1.includes('CAT_PARTS'), false, 'Ch1 must not bundle CAT_PARTS');
  assert.equal(ch1.includes('Gemini Cat'), false, 'Ch1 must not bundle Gemini Cat');

  // 4. End-to-end VM runtime: legacy/malformed localStorage values migrate identically to cdp/rig
  for (const [savedRaw, expectedCfg, expectedActors] of [
    ['crab', 'r:c1', 1],
    ['dual', 'r:c1', 1],
    ['r:c1,k1', 'r:c1', 1],
    ['r:c1,k1,d0', 'r:c1', 1],
    ['r:cccc', 'r:c1', 1],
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
      if (expectedActors === 1) {
        assert.equal(actors[0].getAttribute('data-mascot-id'), 'clawd', 'sole mounted actor must be clawd');
        assert.equal(h.card.querySelector('[data-mascot-id="cat"]'), null, 'cat actor must never mount');
      } else {
        assert.equal(h.doc.documentElement.hasAttribute('data-ag-cs-has-crab'), false, `"${savedRaw}" -> off must not stamp data-ag-cs-has-crab`);
      }
      h.sandbox.__agPrism.destroy();
    } finally {
      h.cleanup();
    }
  }

  // 4b. B1 upgrade regression: user who explicitly saved mascot:'off' under main@191aba2 (lastFileConfig.mascot='crab') must stay 'off' after upgrading to r:c1 default and across reloads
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

  // 5. Settings UI exposes strictly 2 options: Crab ('r:c1') / Off ('off'), zero cat/dual/quad/stage controls
  assert.deepEqual([...settingsPanel.PRISM_SETTINGS_SCHEMA.mascot.allowed], ['r:c1', 'off']);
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
    assert.equal(state.mascot, 'r:c1');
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
    assert.equal(btns.length, 2, 'mascot row must show strictly 2 buttons (螃蟹 / 关闭)');
    assert.deepEqual(btns.map((b) => b.getAttribute('data-ag-cs-val')), ['"r:c1"', '"off"']);
    assert.equal(row.querySelector('[data-ag-mascot-roster]'), null, 'multi-pet roster controls must not render');
    assert.equal(row.querySelector('[data-ag-mascot-stage-open]'), null, 'Casting Stage button must not render');
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
    h.cleanup();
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
            cardRect: r(card),
            editableRect: r(editable),
            footerRect: r(footer),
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

        assert.equal(darkRes.cfgMascot, 'r:c1', 'default desktop config must be r:c1');
        assert.deepEqual(darkRes.actorIds, ['clawd'], 'default desktop must mount strictly clawd (no cat)');
        // Crab sits flush on top outer edge of composer card (0 overlap with composer input/footer)
        assert.ok(darkRes.stageRect.bottom <= darkRes.cardRect.top + 1, `crab stage bottom (${darkRes.stageRect.bottom}) must stay <= card top (${darkRes.cardRect.top})`);
        assert.ok(darkRes.actorRect.bottom <= darkRes.cardRect.top + 1, `crab actor bottom (${darkRes.actorRect.bottom}) must stay <= card top (${darkRes.cardRect.top})`);
        assert.ok(darkRes.actorRect.bottom <= darkRes.editableRect.top, 'crab must not cover composer editable text');
        assert.ok(darkRes.actorRect.bottom <= darkRes.footerRect.top, 'crab must not cover composer footer');
        // Scrolled to bottom: last line sits cleanly above crab (both block & column-flex viewport)
        assert.ok(darkRes.lastMsgRect.bottom <= darkRes.stageRect.top + 0.5, `last message bottom (${darkRes.lastMsgRect.bottom}) must be <= crab stage top (${darkRes.stageRect.top})`);
        assert.ok(darkRes.lastMsgRect.bottom <= darkRes.actorRect.top + 0.5, `last message bottom (${darkRes.lastMsgRect.bottom}) must be <= crab actor top (${darkRes.actorRect.top})`);
        assert.ok(darkRes.lastMsgFlexBottom <= darkRes.stageRect.top + 0.5, `column-flex last message bottom (${darkRes.lastMsgFlexBottom}) must be <= crab stage top (${darkRes.stageRect.top})`);
        assert.ok(parseFloat(darkRes.vpPaddingBottom) >= 44, `viewport padding-bottom (${darkRes.vpPaddingBottom}) must reserve crab height + 8px`);
        assert.equal(darkRes.vpPaddingBottom, darkRes.vpScrollPaddingBottom, 'scroll-padding-bottom must match padding-bottom');
        // Scroll-to-Bottom button: 28x28, Direction A styling, centered above composer, inside reserved zone, zero overlap with prose & crab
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
        assert.ok(darkRes.sbRect.right < darkRes.actorRect.left, `scroll-to-bottom right (${darkRes.sbRect.right}) must not overlap crab left (${darkRes.actorRect.left})`);

        // ── 2. B4 & B5: Effort Card, Context Card, Speed Card, Host Model Menu, L2 Submenu, Permissions Menu ──
        const overlayRes = await evalJson(send, `(async () => {
          const stage = document.querySelector('.ag-cs-crab.ag-cs-dual-stage');
          const actor = stage.querySelector('.ag-v2-mascot-actor');
          const sb = document.querySelector('.agy-scroll-bottom');
          const readYield = () => ({
            stageZ: parseInt(getComputedStyle(stage).zIndex, 10),
            stagePe: getComputedStyle(stage).pointerEvents,
            actorPe: getComputedStyle(actor).pointerEvents,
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
        assert.equal(overlayRes.effYield.sbOp, '0', 'B5: scroll-to-bottom button must hide while Effort Card is open');
        assert.equal(overlayRes.effYield.sbPe, 'none', 'B5: scroll-to-bottom button must disable pointer-events while Effort Card is open');
        assert.equal(overlayRes.hitInsideCard, true, 'Effort Card must win hit-testing over crab when overlapping');
        assert.equal(overlayRes.afterEff.sbOp, '1', 'B5: scroll-to-bottom button must restore after Effort Card closes');

        assert.equal(overlayRes.ctxCardVis, true, 'Context card must open');
        assert.equal(overlayRes.ctxYield.stageZ, 8, 'B4: crab stage must drop to z-index 8 when Context Card opens');
        assert.equal(overlayRes.ctxYield.actorPe, 'none', 'B4: crab actor must yield pointer-events when Context Card opens');
        assert.equal(overlayRes.ctxYield.sbOp, '0', 'B5: scroll-to-bottom button must hide when Context Card opens');
        assert.equal(overlayRes.ctxYield.sbPe, 'none', 'B5: scroll-to-bottom button must disable pointer-events when Context Card opens');

        assert.equal(overlayRes.spdCardVis, true, 'Speed card must open');
        assert.equal(overlayRes.spdYield.stageZ, 8, 'B4: crab stage must drop to z-index 8 when Speed Card opens');
        assert.equal(overlayRes.spdYield.actorPe, 'none', 'B4: crab actor must yield pointer-events when Speed Card opens');
        assert.equal(overlayRes.spdYield.sbOp, '0', 'B5: scroll-to-bottom button must hide when Speed Card opens');
        assert.equal(overlayRes.spdYield.sbPe, 'none', 'B5: scroll-to-bottom button must disable pointer-events when Speed Card opens');
        assert.equal(overlayRes.afterPulse.sbOp, '1', 'B5: scroll-to-bottom button must restore after Speed Card closes');
        assert.equal(overlayRes.afterPulse.actorPe, 'auto', 'B4: crab actor must restore pointer-events after Speed Card closes');

        assert.equal(overlayRes.mdlYield.stageZ, 8, 'B4: crab must yield when host model menu opens');
        assert.equal(overlayRes.mdlYield.actorPe, 'none', 'B4: crab actor must yield when host model menu opens');
        assert.equal(overlayRes.mdlYield.sbOp, '0', 'B5: scroll-to-bottom button must hide when host model menu opens');
        assert.equal(overlayRes.l2Yield.stageZ, 8, 'B4: crab must yield when L2 model submenu opens');
        assert.equal(overlayRes.l2Yield.actorPe, 'none', 'B4: crab actor must yield when L2 model submenu opens');
        assert.equal(overlayRes.l2Yield.sbOp, '0', 'B5: scroll-to-bottom button must hide when L2 model submenu opens');
        assert.equal(overlayRes.afterMdl.sbOp, '1', 'B5: scroll-to-bottom button must restore after model menu closes');
        assert.ok(overlayRes.permYield.stageZ < overlayRes.permMenuZ, `crab z-index (${overlayRes.permYield.stageZ}) must stay below host permissions menu (${overlayRes.permMenuZ})`);
        assert.equal(overlayRes.permYield.actorPe, 'none', 'B4: crab actor must yield pointer-events when host permissions menu opens');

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

          // Restore crab
          window.__agPrism.refreshConfig({ ...curCfg, mascot: 'r:c1' });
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

        // ── 4. Legacy crab+cat config migration & Light mode anti-occlusion ──
        await waitReady(send, `${baseUrl}/?prism=1&theme=light&mascot=crab`, 1280, 820);
        const lightRes = await evalJson(send, `(async () => {
          const vp = document.querySelector('[data-testid="autoscroll-viewport"]');
          vp.scrollTop = vp.scrollHeight;
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const stage = document.querySelector('.ag-cs-crab.ag-cs-dual-stage');
          const actors = Array.from(stage.querySelectorAll('.ag-v2-mascot-actor'));
          const turns = Array.from(vp.querySelectorAll('.ag-conv-column > *'));
          const lastMsg = turns[turns.length - 1];
          const sb = document.querySelector('.agy-scroll-bottom');
          return {
            cfgMascot: window.__agPrism.getState().cfg.mascot,
            actorIds: actors.map((a) => a.getAttribute('data-mascot-id')),
            lastBottom: lastMsg.getBoundingClientRect().bottom,
            stageTop: stage.getBoundingClientRect().top,
            sbTop: sb.getBoundingClientRect().top,
            sbShadow: getComputedStyle(sb).boxShadow,
          };
        })()`);
        assert.equal(lightRes.cfgMascot, 'r:c1', 'legacy mascot=crab must migrate to r:c1 in live Chromium');
        assert.deepEqual(lightRes.actorIds, ['clawd'], 'legacy mascot=crab must mount strictly clawd');
        assert.ok(lightRes.lastBottom <= lightRes.stageTop + 0.5, 'light mode last message must sit above crab');
        assert.ok(lightRes.lastBottom <= lightRes.sbTop + 0.5, 'light mode last message must sit above scroll-to-bottom button');
        assert.equal(lightRes.sbShadow, 'none', 'light mode scroll-to-bottom must stay Direction A flat (no heavy shadow)');

        // ── 5. Narrow 480px & 360px: shield icon visible & clickable, model trigger clickable, zero occlusion ──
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
            const actor = stage.querySelector('.ag-v2-mascot-actor');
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
              permRect,
              permOpacity: getComputedStyle(permBtn).opacity,
              shieldRect,
              shieldWrapOpacity: getComputedStyle(shieldWrap).opacity,
              permLabelDisplay: getComputedStyle(permLabel).display,
              shieldHittable,
              permOpened,
              modelRect: r(modelBtn),
              sbRect: r(sb),
              actorRect: r(actor),
              stageRect: r(stage),
              lastMsgBottom: lastMsg.getBoundingClientRect().bottom,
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
          assert.ok(narrowRes.lastMsgBottom <= narrowRes.stageRect.top + 0.5, `${width}px scrolled-to-bottom last message must stay above crab`);
          assert.ok(narrowRes.sbRect.right < narrowRes.actorRect.left, `${width}px scroll-to-bottom button (${narrowRes.sbRect.right}) must not overlap crab (${narrowRes.actorRect.left})`);
        }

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
      },
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
