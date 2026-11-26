import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const cdp = require(path.join(ROOT_DIR, 'cdp.js'));
const bridgeMod = require(path.join(ROOT_DIR, 'pulse-vial-bridge.js'));
const usageCore = require(path.join(ROOT_DIR, 'usage-core.js'));
const locales = require(path.join(ROOT_DIR, 'i18n-locales.js'));
const i18nCore = require(path.join(ROOT_DIR, 'i18n-core.js'));

function createMockNode(tagName, attrs = {}, docRef = null) {
  const listeners = new Map();
  const attrMap = new Map();
  const styleProps = new Map();
  const children = [];
  let _text = '';
  const node = {
    nodeType: 1,
    tagName: String(tagName || 'DIV').toUpperCase(),
    ownerDocument: docRef,
    parentNode: null,
    get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; },
    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur._isDocRoot || cur._isShadowRoot) return true;
        cur = cur.parentNode;
      }
      return false;
    },
    children,
    get firstChild() { return children[0] || null; },
    hidden: false,
    shadowRoot: null,
    value: '',
    get id() { return attrMap.get('id') || ''; },
    set id(v) { if (v) attrMap.set('id', String(v)); else attrMap.delete('id'); },
    get className() { return attrMap.get('class') || ''; },
    set className(v) { attrMap.set('class', String(v || '')); },
    classList: {
      add(...cs) {
        const cur = new Set(String(attrMap.get('class') || '').split(/\s+/).filter(Boolean));
        for (const c of cs) cur.add(c);
        attrMap.set('class', [...cur].join(' '));
      },
      remove(...cs) {
        const cur = new Set(String(attrMap.get('class') || '').split(/\s+/).filter(Boolean));
        for (const c of cs) cur.delete(c);
        attrMap.set('class', [...cur].join(' '));
      },
      contains(c) { return String(attrMap.get('class') || '').split(/\s+/).includes(c); },
    },
    style: {
      setProperty(k, v) { styleProps.set(k, String(v)); },
      getPropertyValue(k) { return styleProps.get(k) || ''; },
      removeProperty(k) { styleProps.delete(k); },
      get width() { return styleProps.get('width') || ''; },
      set width(v) { styleProps.set('width', String(v)); },
      get display() { return styleProps.get('display') || ''; },
      set display(v) { styleProps.set('display', String(v)); },
    },
    get textContent() {
      if (children.length === 0) return _text;
      return children.map((c) => c.textContent).join('');
    },
    set textContent(v) {
      children.length = 0;
      _text = String(v ?? '');
    },
    setAttribute(k, v) { attrMap.set(k, String(v)); },
    getAttribute(k) { return attrMap.has(k) ? attrMap.get(k) : null; },
    hasAttribute(k) { return attrMap.has(k); },
    removeAttribute(k) { attrMap.delete(k); },
    appendChild(child) {
      if (!child) return child;
      if (child.parentNode && child.parentNode !== node) child.remove?.();
      child.parentNode = node;
      children.push(child);
      return child;
    },
    insertBefore(child, ref) {
      if (!child) return child;
      if (child.parentNode) child.remove?.();
      child.parentNode = node;
      const idx = ref ? children.indexOf(ref) : -1;
      if (idx >= 0) children.splice(idx, 0, child);
      else children.push(child);
      return child;
    },
    remove() {
      if (!node.parentNode) return;
      const siblings = node.parentNode.children;
      const i = siblings.indexOf(node);
      if (i >= 0) siblings.splice(i, 1);
      node.parentNode = null;
    },
    addEventListener(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, new Set());
      listeners.get(ev).add(fn);
    },
    removeEventListener(ev, fn) { listeners.get(ev)?.delete(fn); },
    dispatchEvent(ev) {
      const e = typeof ev === 'string' ? { type: ev, target: node, preventDefault() {}, stopPropagation() {} } : ev;
      if (!e.target) e.target = node;
      for (const fn of [...(listeners.get(e.type) || [])]) fn(e);
      return true;
    },
    focus() { node._focused = true; },
    contains(other) {
      let cur = other;
      while (cur) { if (cur === node) return true; cur = cur.parentNode; }
      return false;
    },
    matches(sel) {
      return String(sel).split(',').map((s) => s.trim()).filter(Boolean).some((part) => {
        if (part.startsWith('#')) return node.id === part.slice(1);
        if (part.startsWith('.')) return node.classList.contains(part.slice(1));
        const m = part.match(/^([a-z0-9_-]*)\[([^\]=]+)(?:="([^"]*)")?\]$/i);
        if (m) {
          if (m[1] && node.tagName !== m[1].toUpperCase()) return false;
          if (!node.hasAttribute(m[2])) return false;
          return m[3] === undefined ? true : node.getAttribute(m[2]) === m[3];
        }
        return node.tagName === part.toUpperCase();
      });
    },
    closest(sel) {
      let cur = node;
      while (cur) { if (cur.matches?.(sel)) return cur; cur = cur.parentNode; }
      return null;
    },
    querySelectorAll(sel) {
      const out = [];
      const parts = String(sel).split(',').map((s) => s.trim()).filter(Boolean);
      const matchChain = (el, chain) => {
        const tokens = chain.replace(/\s*>\s*/g, ' > ').split(/\s+/).filter(Boolean);
        if (!el.matches?.(tokens[tokens.length - 1])) return false;
        let cur = el, idx = tokens.length - 2;
        while (idx >= 0) {
          if (tokens[idx] === '>') {
            idx -= 1;
            cur = cur.parentNode;
            if (!cur || !cur.matches?.(tokens[idx])) return false;
            idx -= 1;
          } else {
            let found = false;
            cur = cur.parentNode;
            while (cur) { if (cur.matches?.(tokens[idx])) { found = true; break; } cur = cur.parentNode; }
            if (!found) return false;
            idx -= 1;
          }
        }
        return true;
      };
      const walk = (root) => {
        for (const c of root.children) {
          if (parts.some((p) => matchChain(c, p))) out.push(c);
          walk(c);
        }
      };
      walk(node);
      return out;
    },
    querySelector(sel) { return node.querySelectorAll(sel)[0] || null; },
    getElementById(id) { return node.querySelector(`#${id}`); },
    getBoundingClientRect: () => ({ left: 820, top: 680, right: 1140, bottom: 720, width: 320, height: 40 }),
  };
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') node.textContent = v;
    else if (k === 'hidden') node.hidden = Boolean(v);
    else node.setAttribute(k, v);
  }
  return node;
}

function createBridgeHarness({ hostId = 'ag-pulse-status-bar', lang = 'zh-CN', metrics = null, extraWin = {} } = {}) {
  const html = createMockNode('html', { 'data-ag-cs-lang': lang });
  html._isDocRoot = true;
  const body = createMockNode('body');
  html.appendChild(body);
  const conv = createMockNode('div', { 'data-testid': 'conversation-view', 'data-cascade-id': '11111111-2222-3333-4444-555555555555' });
  const editor = createMockNode('textarea', { 'data-testid': 'prompt-input' });
  conv.appendChild(editor);
  const barHost = createMockNode('div', { id: hostId, 'data-ag-pulse-bar': hostId === 'ag-pulse-status-bar' ? 'true' : '' });
  if (hostId === 'ag-prism-pulse-bar') barHost.setAttribute('data-ag-prism-pulse-bar', 'true');
  conv.appendChild(barHost);
  body.appendChild(conv);

  const sr = createMockNode('shadow-root');
  sr._isShadowRoot = true;
  const bar = createMockNode('div', { class: 'bar' });
  const sChip = createMockNode('button', { class: 'chip', 'data-card': 'speed' });
  const tpsSpan = createMockNode('span', { id: 'tps', text: '—' });
  const unitSpan = createMockNode('span', { class: 'speed-unit', text: ' tok/s', hidden: true });
  sChip.appendChild(tpsSpan);
  sChip.appendChild(unitSpan);
  const xChip = createMockNode('button', { class: 'chip', 'data-card': 'context' });
  const ringEl = createMockNode('span', { class: 'context-ring', id: 'context-ring' });
  const pctEl = createMockNode('span', { id: 'context-percent', text: '0%' });
  xChip.appendChild(ringEl);
  xChip.appendChild(pctEl);
  bar.appendChild(sChip);
  bar.appendChild(xChip);

  const sCard = createMockNode('section', { class: 'card', id: 'speed-card', hidden: true });
  const sHead = createMockNode('div', { class: 'heading' });
  sHead.appendChild(createMockNode('span', { 'data-fb-i18n': 'speedTitle', text: '生成速度' }));
  const sDl = createMockNode('dl');
  sDl.appendChild(createMockNode('dt', { 'data-fb-i18n': 'speedTpsLabel', text: '输出速度' }));
  sDl.appendChild(createMockNode('dd', { id: 'latest-rate', text: '—' }));
  sDl.appendChild(createMockNode('dt', { 'data-fb-i18n': 'speedTtftLabel', text: '首字延迟' }));
  sDl.appendChild(createMockNode('dd', { id: 'ttft', text: '—' }));
  sCard.appendChild(sHead);
  sCard.appendChild(sDl);

  const xCard = createMockNode('section', { class: 'card context-card', id: 'context-card', hidden: false });
  const track = createMockNode('div', { class: 'track', id: 'context-track' });
  const fill = createMockNode('i', { id: 'context-fill' });
  track.appendChild(fill);
  xCard.appendChild(track);

  sr.appendChild(bar);
  sr.appendChild(sCard);
  sr.appendChild(xCard);
  barHost.shadowRoot = sr;

  const docListeners = new Map();
  const winListeners = new Map();
  let clipboardText = '';
  const doc = {
    hidden: false,
    documentElement: html,
    body,
    activeElement: null,
    createElement: (tag) => createMockNode(tag, {}, doc),
    createElementNS: (_ns, tag) => createMockNode(tag, {}, doc),
    getElementById: (id) => html.getElementById(id),
    querySelector: (sel) => html.querySelector(sel),
    querySelectorAll: (sel) => html.querySelectorAll(sel),
    addEventListener(ev, fn) { if (!docListeners.has(ev)) docListeners.set(ev, new Set()); docListeners.get(ev).add(fn); },
    removeEventListener(ev, fn) { docListeners.get(ev)?.delete(fn); },
    dispatch(ev, payload = {}) { for (const fn of [...(docListeners.get(ev) || [])]) fn({ type: ev, ...payload }); },
  };
  let rafCount = 0;
  const win = {
    document: doc,
    innerWidth: 1280,
    location: { pathname: '/c/11111111-2222-3333-4444-555555555555' },
    navigator: { language: lang, clipboard: { writeText: (t) => { clipboardText = String(t); } } },
    Event: class { constructor(type, opts) { this.type = type; Object.assign(this, opts); } },
    __agCsUsageCore: usageCore,
    __agCsLocales: locales,
    __agCsI18nCore: i18nCore,
    agPulseHost: metrics ? { getMetrics: async () => (typeof metrics === 'function' ? metrics() : metrics) } : null,
    requestAnimationFrame() { rafCount += 1; return rafCount; },
    cancelAnimationFrame() {},
    addEventListener(ev, fn) { if (!winListeners.has(ev)) winListeners.set(ev, new Set()); winListeners.get(ev).add(fn); },
    removeEventListener(ev, fn) { winListeners.get(ev)?.delete(fn); },
    dispatch(ev, payload = {}) { for (const fn of [...(winListeners.get(ev) || [])]) fn({ type: ev, ...payload }); },
    ...extraWin,
  };
  return { html, body, conv, editor, barHost, sr, xChip, sChip, xCard, sCard, track, fill, ringEl, doc, win, getClipboard: () => clipboardText, getRafCount: () => rafCount };
}

test('pulse-vial-bridge stays <= 40,000 B (readable rewrite; Ch1 < 450,000 B post vial-core), avoids innerHTML, and supports browser UMD + CJS', () => {
  const filePath = path.join(ROOT_DIR, 'pulse-vial-bridge.js');
  const raw = fs.readFileSync(filePath, 'utf8');
  const byteSize = Buffer.byteLength(raw, 'utf8');
  assert.ok(
    byteSize <= 40000,
    `pulse-vial-bridge.js must stay <= 40,000 B (raised from 31,000 B for readable uncompressed rewrite while Ch1 dropped < 450,000 B after retiring vial-core.js), got ${byteSize}`
  );
  const ch1Bytes = Buffer.byteLength(cdp.buildInjectExpression(cdp.DEFAULT_CONFIG), 'utf8');
  assert.ok(ch1Bytes < 450000, `Default Ch1 must stay < 450,000 B after retiring vial-core.js in Batch 3, got ${ch1Bytes}`);
  assert.equal(/innerHTML|outerHTML|insertAdjacentHTML/.test(raw), false, 'pulse-vial-bridge.js must contain zero innerHTML calls');
  assert.equal(/\brequestAnimationFrame\b/.test(raw), false, 'pulse-vial-bridge.js must run zero requestAnimationFrame loops');
  assert.equal(/\bsetInterval\b/.test(raw), false, 'pulse-vial-bridge.js must run zero setInterval animations');

  // Verify UMD browser global registration
  const sandbox = { window: {}, globalThis: null };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(raw, sandbox);
  assert.equal(typeof sandbox.__agCsPulseVialBridge?.mountPulseVialBridge, 'function');
  assert.equal(typeof bridgeMod.mountPulseVialBridge, 'function');
  assert.equal(bridgeMod.detectCamp('Claude Opus 4.6'), 'claude');
  assert.equal(bridgeMod.detectCamp('GPT-5.2'), 'openai');
  assert.equal(bridgeMod.detectCamp('DeepSeek R2'), 'deepseek');
  assert.equal(bridgeMod.detectCamp('Gemini 4 Neon'), 'gemini');
  assert.equal(bridgeMod.formatTokens(238100), '238.1k');
  assert.equal(bridgeMod.formatTokens(512000), '512k');
  assert.equal(bridgeMod.formatResetDuration((1 * 3600 + 48 * 60) * 1000, 'zh-CN'), '1 小时 48 分');
});

test('pulse-vial-bridge renders single progress bar, 5h + weekly quotas, cache hit toggle, SVG ring, speed model row, and 0 rAF calls', async () => {
  const now = Date.now();
  let curMetrics = {
    connection: 'live',
    speed: {
      tps: 71.9,
      latestTps: 71.9,
      ttftSeconds: 0.42,
      cacheHitRate: 0.901,
      context: { usedTokens: 238100, maxTokens: 512000, usedFraction: 0.46, model: 'Gemini 4 Neon' },
    },
    groups: [
      {
        id: 'gemini-pool',
        name: 'Gemini',
        windows: {
          '5h': { available: true, remaining: 0.82, resetAt: now + (1 * 3600 + 48 * 60) * 1000 },
          weekly: { available: true, remaining: 0.64, resetAt: now + 3 * 86400 * 1000 },
        },
      },
      {
        id: 'claude-pool',
        name: 'Claude / GPT',
        windows: {
          '5h': { available: true, remaining: 0.74, resetAt: now + 3600 * 1000 },
        },
      },
    ],
  };

  const env = createBridgeHarness({ metrics: () => curMetrics });
  const inst = bridgeMod.mountPulseVialBridge({ win: env.win, doc: env.doc, autoPoll: false, allowMultiple: true });
  try {
    const dbg = await inst.sync();
    assert.equal(dbg.attached, true);
    assert.equal(dbg.rafActive, false);
    assert.equal(dbg.quotaGroups, 2);
    assert.equal(env.getRafCount(), 0, 'Bridge must never schedule rAF frames');

    // Bottom bar ring + aria-label + speed
    assert.equal(env.xChip.getAttribute('aria-label'), '上下文已用 46%');
    assert.ok(env.ringEl.querySelector('svg'), 'SVG ring must be rendered inside #context-ring');
    assert.equal(env.sr.getElementById('tps').textContent, '71.9');
    assert.equal(env.sr.querySelector('[data-card="speed"] .speed-unit').hidden, false);

    // Context popover: single bar, NO 3-segment split, NO vial canvas
    assert.equal(env.xCard.querySelector('canvas'), null);
    assert.equal(env.xCard.querySelector('[data-ag-pulse-ctx-pct]').textContent, '46%');
    assert.equal(env.xCard.querySelector('[data-ag-pulse-capacity]').textContent, '238.1k / 512k');
    assert.equal(env.fill.style.width, '46.0%');

    // Quotas + cache hit
    const cacheEl = env.xCard.querySelector('[data-ag-pulse-cache]');
    assert.equal(cacheEl.hidden, false);
    assert.equal(cacheEl.textContent, '缓存命中 90.1%');
    const qRows = env.xCard.querySelectorAll('[data-ag-pulse-qgroup]');
    assert.equal(qRows.length, 2);
    assert.ok(qRows[0].textContent.includes('82%'));
    assert.ok(qRows[0].textContent.includes('1 小时 48 分后重置'));
    assert.equal(qRows[0].querySelector('[data-ag-pulse-weekly]').textContent, '本周 64%');
    assert.equal(qRows[1].querySelector('[data-ag-pulse-weekly]'), null);

    // Speed card active model row injected on external bar
    assert.equal(env.sr.getElementById('speed-model').textContent, 'Gemini 4 Neon');
    assert.equal(env.sr.getElementById('ttft').textContent, '0.42s');
    assert.equal(env.sr.getElementById('latest-rate').textContent, '71.9 tok/s');

    // Compact button hidden below 80%, shown >= 80%, inserts /compact + copies to clipboard
    const cmpBtn = env.xCard.querySelector('.pv-cmp');
    assert.equal(cmpBtn.hidden, true);
    curMetrics = {
      ...curMetrics,
      speed: { ...curMetrics.speed, cacheHitRate: null, context: { usedTokens: 430080, maxTokens: 512000, usedFraction: 0.84, model: 'Gemini 4 Neon' } },
    };
    await inst.sync();
    assert.equal(cacheEl.hidden, true, 'Cache hit badge must hide when cacheHitRate is absent');
    assert.equal(cmpBtn.hidden, false, '/compact button must show when context >= 80%');
    cmpBtn.dispatchEvent('click');
    assert.equal(env.editor.value, '/compact');
    assert.equal(env.getClipboard(), '/compact');
  } finally {
    inst.destroy();
  }
  assert.equal(env.sr.querySelector('[data-ag-cs-pulse-style="1"]'), null, 'destroy() must remove injected style');
  assert.equal(env.sr.querySelector('[data-ag-cs-pulse-injected="1"]'), null, 'destroy() must remove injected DOM');
});

test('pulse-vial-bridge merges fallback __agPrismMetricsBridge groups, suspends polling on blur/off, and switches across all 8 languages + yue', async () => {
  const env = createBridgeHarness({
    lang: 'en',
    metrics: { speed: { tps: 52.0, context: { usedFraction: 0.35, usedTokens: 179200, maxTokens: 512000, model: 'Claude Opus 4.6' } }, groups: [] },
    extraWin: {
      __agPrismMetricsBridge: {
        getMetrics: async () => ({
          groups: [{ id: 'claude-pool', name: 'Claude / GPT', windows: { '5h': { available: true, remaining: 0.9, resetAt: Date.now() + 7200 * 1000 } } }],
          speed: { cacheHitRate: 0.88 },
        }),
      },
    },
  });
  const inst = bridgeMod.mountPulseVialBridge({ win: env.win, doc: env.doc, pollIntervalMs: 500, allowMultiple: true });
  try {
    const d = await inst.sync();
    assert.equal(d.quotaGroups, 1, 'Bridge must merge groups from __agPrismMetricsBridge when agPulseHost returns empty groups');
    assert.equal(d.pollSuspended, false);

    // Blur suspends polling
    env.html.setAttribute('data-ag-cs-win-blur', '1');
    env.win.dispatch('blur');
    assert.equal(inst.getDebugState().pollSuspended, true);

    // Focus resumes polling
    env.html.removeAttribute('data-ag-cs-win-blur');
    env.win.dispatch('focus');
    assert.equal(inst.getDebugState().pollSuspended, false);

    // Live 8-language + yue resolution
    for (const [lang, expectedTitle] of [
      ['zh-CN', '上下文'],
      ['zh-TW', '上下文'],
      ['yue', '上下文'],
      ['en', 'Context'],
      ['ja', 'コンテキスト'],
      ['ko', '컨텍스트'],
      ['es', 'Contexto'],
      ['fr', 'Contexte'],
      ['de', 'Kontext'],
    ]) {
      env.html.setAttribute('data-ag-cs-lang', lang);
      await inst.sync();
      assert.equal(env.xCard.querySelector('.ctx-t').textContent, expectedTitle, `Expected localized context title for ${lang}`);
    }
  } finally {
    inst.destroy();
  }
});
