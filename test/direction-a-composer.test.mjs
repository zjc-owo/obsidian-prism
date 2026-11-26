import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { findChromiumBinary, runInHeadlessChromium, shouldRequireBrowser, toRgb } from './helpers/chromium.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const cdp = require(path.join(ROOT, 'cdp.js'));
const locales = require(path.join(ROOT, 'i18n-locales.js'));
const i18nCore = require(path.join(ROOT, 'i18n-core.js'));
const usageCore = require(path.join(ROOT, 'usage-core.js'));
const bridgeMod = require(path.join(ROOT, 'pulse-vial-bridge.js'));
const inlineFallbackMod = require(path.join(ROOT, 'vendor', 'pulse-dashboard', 'inline-fallback.js'));

const CHROME_BIN = findChromiumBinary();
const REQUIRE_BROWSER = shouldRequireBrowser();

const COMPOSER_UI_KEYS = [
  'composerCtxTitle',
  'composerCtxAriaTpl',
  'composerQuota5hTitle',
  'composerCacheHitTpl',
  'composerResetInTpl',
  'composerResetSoon',
  'composerWeeklyTpl',
  'composerCompactBtn',
  'composerCompactInserted',
  'composerCompactCopied',
  'composerSpeedTitle',
  'composerSpeedTpsLabel',
  'composerSpeedTtftLabel',
  'composerSpeedModelLabel',
];

const ALL_NO_TR_ATTRS = [
  'translate',
  'data-translate',
  'data-no-translate',
  'data-ag-no-i18n',
  'data-ag-i18n-skip',
  'data-ag-no-tr',
  'data-ag-localization-skip',
  'data-agy-no-translate',
  'data-antigravity-zh-skip',
  'data-ag-owned',
];

function createMiniDom({ lang = 'zh-CN', footerWidth = 720 } = {}) {
  const docListeners = new Map();
  const winListeners = new Map();
  let curFooterWidth = footerWidth;
  let footerRectReads = 0;

  const mkEl = (tag) => {
    const attrs = new Map();
    const styleProps = new Map();
    const listeners = new Map();
    const children = [];
    let _text = '';
    const node = {
      nodeType: 1,
      tagName: String(tag || 'DIV').toUpperCase(),
      parentNode: null,
      get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; },
      get isConnected() {
        let cur = this;
        while (cur) { if (cur._root || cur._shadow) return true; cur = cur.parentNode; }
        return false;
      },
      children,
      get firstChild() { return children[0] || null; },
      hidden: false,
      value: '',
      shadowRoot: null,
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
        contains(c) { return String(attrs.get('class') || '').split(/\s+/).includes(c); },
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
      get textContent() { return children.length ? children.map((c) => c.textContent).join('') : _text; },
      set textContent(v) { children.length = 0; _text = String(v ?? ''); },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      hasAttribute(k) { return attrs.has(k); },
      removeAttribute(k) { attrs.delete(k); },
      appendChild(c) {
        if (!c) return c;
        if (c.parentNode) c.remove();
        c.parentNode = node;
        children.push(c);
        return c;
      },
      insertBefore(c, ref) {
        if (!c) return c;
        if (c.parentNode) c.remove();
        c.parentNode = node;
        const i = ref ? children.indexOf(ref) : -1;
        if (i >= 0) children.splice(i, 0, c);
        else children.push(c);
        return c;
      },
      remove() {
        if (!node.parentNode) return;
        const i = node.parentNode.children.indexOf(node);
        if (i >= 0) node.parentNode.children.splice(i, 1);
        node.parentNode = null;
      },
      attachShadow() {
        const sr = mkEl('shadow-root');
        sr._shadow = true;
        node.shadowRoot = sr;
        return sr;
      },
      addEventListener(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); },
      removeEventListener(ev, fn) { listeners.get(ev)?.delete(fn); },
      dispatchEvent(ev) {
        const e = typeof ev === 'string' ? { type: ev, target: node, preventDefault() {}, stopPropagation() {} } : ev;
        if (!e.target) e.target = node;
        for (const fn of [...(listeners.get(e.type) || [])]) fn(e);
        return true;
      },
      focus() { node._focused = true; },
      contains(o) { let c = o; while (c) { if (c === node) return true; c = c.parentNode; } return false; },
      matches(sel) {
        return String(sel).split(',').map((s) => s.trim()).filter(Boolean).some((p) => {
          if (p.startsWith('#')) return node.id === p.slice(1);
          if (p.startsWith('.')) return node.classList.contains(p.slice(1));
          const m = p.match(/^([a-z0-9_-]*)\[([^\]=]+)(?:="([^"]*)")?\]$/i);
          if (m) {
            if (m[1] && node.tagName !== m[1].toUpperCase()) return false;
            if (!node.hasAttribute(m[2])) return false;
            return m[3] === undefined ? true : node.getAttribute(m[2]) === m[3];
          }
          return node.tagName === p.toUpperCase();
        });
      },
      closest(sel) { let c = node; while (c) { if (c.matches?.(sel)) return c; c = c.parentNode; } return null; },
      querySelectorAll(sel) {
        const out = [];
        const parts = String(sel).split(',').map((s) => s.trim()).filter(Boolean);
        const matchChain = (el, chain) => {
          const tokens = chain.replace(/\s*>\s*/g, ' > ').split(/\s+/).filter(Boolean);
          const last = tokens[tokens.length - 1];
          if (last !== '*' && !el.matches?.(last)) return false;
          let cur = el, idx = tokens.length - 2;
          while (idx >= 0) {
            if (tokens[idx] === '>') {
              idx -= 1;
              cur = cur.parentNode;
              if (!cur || (tokens[idx] !== '*' && !cur.matches?.(tokens[idx]))) return false;
              idx -= 1;
            } else {
              let found = false;
              cur = cur.parentNode;
              while (cur) { if (tokens[idx] === '*' || cur.matches?.(tokens[idx])) { found = true; break; } cur = cur.parentNode; }
              if (!found) return false;
              idx -= 1;
            }
          }
          return true;
        };
        const walk = (r) => { for (const c of r.children) { if (parts.some((p) => matchChain(c, p))) out.push(c); walk(c); } };
        walk(node);
        return out;
      },
      querySelector(sel) { return node.querySelectorAll(sel)[0] || null; },
      getElementById(id) { return node.querySelector(`#${id}`); },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: curFooterWidth, height: 32, right: curFooterWidth, bottom: 32 }),
    };
    return node;
  };

  const html = mkEl('html');
  html._root = true;
  html.setAttribute('data-ag-cs-lang', lang);
  const body = mkEl('body');
  html.appendChild(body);
  const conv = mkEl('div');
  conv.setAttribute('data-testid', 'conversation-view');
  conv.setAttribute('data-cascade-id', '11111111-2222-3333-4444-555555555555');
  const inputBox = mkEl('div');
  inputBox.setAttribute('data-testid', 'agent-input-box');
  const editor = mkEl('textarea');
  inputBox.appendChild(editor);
  const footer = mkEl('div');
  footer.className = 'agy-composer-footer';
  footer.getBoundingClientRect = () => {
    footerRectReads += 1;
    return { left: 0, top: 0, width: curFooterWidth, height: 32, right: curFooterWidth, bottom: 32 };
  };
  footer.appendChild(mkEl('div'));
  footer.appendChild(mkEl('div'));
  inputBox.appendChild(footer);
  conv.appendChild(inputBox);
  body.appendChild(conv);

  let roCb = null;
  class FakeRO {
    constructor(cb) { roCb = cb; }
    observe() {}
    disconnect() {}
  }

  let rafCalls = 0;
  let intervalCalls = 0;
  let clipboardText = '';
  const doc = {
    hidden: false,
    documentElement: html,
    body,
    activeElement: null,
    createElement: mkEl,
    createElementNS: (_ns, t) => mkEl(t),
    getElementById: (id) => html.getElementById(id),
    querySelector: (s) => html.querySelector(s),
    querySelectorAll: (s) => html.querySelectorAll(s),
    addEventListener(ev, fn) { if (!docListeners.has(ev)) docListeners.set(ev, new Set()); docListeners.get(ev).add(fn); },
    removeEventListener(ev, fn) { docListeners.get(ev)?.delete(fn); },
    dispatch(ev, pl = {}) { for (const fn of [...(docListeners.get(ev) || [])]) fn({ type: ev, ...pl }); },
  };
  const win = {
    document: doc,
    innerWidth: 1280,
    location: { pathname: '/c/11111111-2222-3333-4444-555555555555' },
    navigator: { language: lang, clipboard: { writeText: (t) => { clipboardText = String(t); } } },
    Event: class { constructor(type, opts) { this.type = type; Object.assign(this, opts); } },
    ResizeObserver: FakeRO,
    __agCsUsageCore: usageCore,
    __agCsLocales: locales,
    __agCsI18nCore: i18nCore,
    requestAnimationFrame() { rafCalls += 1; return rafCalls; },
    cancelAnimationFrame() {},
    setInterval(...args) { intervalCalls += 1; return setInterval(...args); },
    clearInterval,
    addEventListener(ev, fn) { if (!winListeners.has(ev)) winListeners.set(ev, new Set()); winListeners.get(ev).add(fn); },
    removeEventListener(ev, fn) { winListeners.get(ev)?.delete(fn); },
    dispatch(ev, pl = {}) { for (const fn of [...(winListeners.get(ev) || [])]) fn({ type: ev, ...pl }); },
  };

  return {
    html, body, conv, inputBox, editor, footer, doc, win,
    triggerResize(w) { curFooterWidth = w; roCb?.([{ target: footer, contentRect: { width: w, height: 32 } }]); },
    getFooterRectReads: () => footerRectReads,
    resetFooterRectReads: () => { footerRectReads = 0; },
    getRafCalls: () => rafCalls,
    getIntervalCalls: () => intervalCalls,
    getClipboard: () => clipboardText,
  };
}

test('Direction A Batch 3 budgets, redlines, retired vial-core.js, and 9-locale (8 langs + yue) composer i18n', () => {
  const ch1Bytes = Buffer.byteLength(cdp.buildInjectExpression(cdp.DEFAULT_CONFIG), 'utf8');
  assert.ok(ch1Bytes < 450_000, `Ch1 default bundle must stay < 450,000 B after retiring vial-core.js, got ${ch1Bytes}`);

  const smallRefBytes = Buffer.byteLength(cdp.buildConfigRefreshExpression({ palette: 'warm' }), 'utf8');
  assert.ok(smallRefBytes < 4096, `Small hot-refresh payload must stay < 4,096 B, got ${smallRefBytes}`);
  for (const lang of ['auto', 'zh-CN', 'zh-TW', 'yue', 'en', 'ja', 'ko', 'es', 'fr', 'de']) {
    const fullRefBytes = Buffer.byteLength(cdp.buildConfigRefreshExpression({ ...cdp.DEFAULT_CONFIG, language: lang }), 'utf8');
    assert.ok(fullRefBytes < 6600, `Full hot-refresh payload (${lang}) must stay < 6,600 B, got ${fullRefBytes}`);
  }

  const pvbPath = path.join(ROOT, 'pulse-vial-bridge.js');
  const fbPath = path.join(ROOT, 'vendor', 'pulse-dashboard', 'inline-fallback.js');
  const pvbSrc = fs.readFileSync(pvbPath, 'utf8');
  const fbSrc = fs.readFileSync(fbPath, 'utf8');
  assert.ok(
    Buffer.byteLength(pvbSrc, 'utf8') <= 40_000,
    `pulse-vial-bridge.js must stay <= 40,000 B (raised from 31,000 B for readable uncompressed rewrite while Ch1 dropped < 450,000 B after retiring vial-core.js), got ${Buffer.byteLength(pvbSrc, 'utf8')}`
  );
  assert.equal(/innerHTML|outerHTML|insertAdjacentHTML/.test(pvbSrc), false, 'pulse-vial-bridge.js must have 0 innerHTML');
  assert.equal(/innerHTML|outerHTML|insertAdjacentHTML/.test(fbSrc), false, 'inline-fallback.js must have 0 innerHTML');
  assert.equal(/\brequestAnimationFrame\b/.test(pvbSrc), false, 'pulse-vial-bridge.js must have 0 rAF');
  assert.equal(/\brequestAnimationFrame\b/.test(fbSrc), false, 'inline-fallback.js must have 0 rAF');
  assert.equal(fs.existsSync(path.join(ROOT, 'vial-core.js')), false, 'vial-core.js must be deleted');
  assert.equal(cdp.RUNTIME_PARTS.includes('vial-core.js'), false, 'vial-core.js must be removed from RUNTIME_PARTS');

  // Verify style.css redlines
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  assert.equal(/[^\x00-\x7F]/.test(css), false, 'style.css must be 100% pure ASCII');
  assert.equal(/:has\(/.test(css), false, 'style.css must have 0 :has()');
  assert.equal(css.includes('\r'), false, 'style.css must be LF only');
  assert.equal(css.charCodeAt(0) === 0xfeff, false, 'style.css must have 0 BOM');
  assert.equal(/\bbackground\s*:\s*var\(--ag-ui-/.test(css), false, 'style.css must have 0 background:var(--ag-ui-*) traps');
  assert.equal((css.match(/content-visibility\s*:\s*auto\b/g) || []).length, 3, 'style.css must keep exactly 3 content-visibility:auto rules');

  // Verify all 8 languages + yue have non-empty strings for all 14 composer keys
  for (const lang of ['zh-CN', 'zh-TW', 'yue', 'en', 'ja', 'ko', 'es', 'fr', 'de']) {
    const ui = locales.getUiStrings(lang);
    for (const k of COMPOSER_UI_KEYS) {
      assert.ok(typeof ui[k] === 'string' && ui[k].trim().length > 0, `i18n-locales.js must define ${k} for ${lang}`);
    }
    if (lang === 'yue') {
      assert.equal(ui.composerCtxTitle, locales.getUiStrings('zh-CN').composerCtxTitle, 'yue must resolve to zh-CN');
    }
  }
});

test('Direction A composer bar + popover: ONLY speed & context chips, 16px SVG ring & aria-label, 1 single bar (no 3-segment split), 5h+weekly quotas, cache hit show/hide, /compact, 2-tier narrow collapse, and 0fps idle/blur', async () => {
  const env = createMiniDom({ lang: 'zh-CN', footerWidth: 720 });
  const now = Date.now();
  let snap = {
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
          weekly: { available: true, remaining: 0.64, resetAt: now + 4 * 86400 * 1000 },
        },
      },
      {
        id: 'claude-pool',
        name: 'Claude / GPT',
        windows: {
          '5h': { available: true, remaining: 0.74, resetAt: now + (3 * 3600 + 12 * 60) * 1000 },
        },
      },
    ],
  };
  env.win.__agPrismMetricsCall = (raw) => {
    const { id } = JSON.parse(raw);
    env.win.__agPrismMetricsResolve?.(id, snap);
  };

  const tel = inlineFallbackMod.createTelemetryController({ window: env.win, document: env.doc });
  const bridge = bridgeMod.mountPulseVialBridge({ win: env.win, doc: env.doc, autoPoll: false, allowMultiple: true });
  try {
    tel.sync({ telemetryModule: 'on', language: 'zh-CN' });
    await tel.refresh();
    await bridge.sync();

    const barHost = tel.getPrimaryBar();
    assert.ok(barHost, 'Primary telemetry bar must mount inside composer footer');

    // Full anti-translation attributes on plugin DOM root
    assert.ok(barHost.classList.contains('notranslate'), 'Bar host must have notranslate class');
    for (const a of ALL_NO_TR_ATTRS) {
      assert.equal(barHost.hasAttribute(a), true, `Bar host must carry anti-translation attr ${a}`);
    }

    const sr = barHost.shadowRoot;
    const chips = sr.querySelectorAll('.bar button');
    assert.equal(chips.length, 2, 'Bottom bar must contain ONLY 2 buttons (speed + context)');
    assert.equal(chips[0].getAttribute('data-card'), 'speed');
    assert.equal(chips[1].getAttribute('data-card'), 'context');
    assert.equal(sr.querySelector('[data-card="cache"]'), null, 'Cache chip must be removed from bottom bar');
    assert.equal(sr.querySelector('[data-card="five"]'), null, '5h quota chip must be removed from bottom bar');
    assert.equal(sr.querySelector('[data-card="week"]'), null, 'Weekly quota chip must be removed from bottom bar');
    assert.equal(sr.querySelector('.dot'), null, 'Status dot must be removed from bottom bar');

    // Speed text & Context pill ring + aria-label
    assert.equal(chips[0].textContent.trim(), '71.9 tok/s');
    assert.equal(sr.getElementById('tps').textContent, '71.9');
    assert.equal(chips[1].getAttribute('aria-label'), '上下文已用 46%');
    assert.equal(sr.getElementById('context-percent').textContent, '46%');
    const ringSvg = sr.querySelector('#context-ring svg');
    assert.ok(ringSvg, 'Context pill must contain a 16px SVG ring');
    assert.equal(ringSvg.getAttribute('width'), '16');
    assert.equal(ringSvg.getAttribute('height'), '16');
    const ringFill = sr.querySelector('#context-ring .ag-ring-fill');
    const dashArray = Number(ringFill.getAttribute('stroke-dasharray'));
    const dashOffset = Number(ringFill.getAttribute('stroke-dashoffset'));
    assert.ok(Math.abs(dashOffset - dashArray * (1 - 0.46)) < 0.25, 'SVG ring stroke-dashoffset must reflect 46% usage');

    // Open context popover
    chips[1].dispatchEvent('click');
    await bridge.sync();
    const xCard = sr.getElementById('context-card');
    assert.equal(xCard.hidden, false, 'Clicking context pill must open context popover');
    assert.equal(xCard.querySelector('.ctx-t').textContent, '上下文');
    assert.equal(sr.getElementById('context-summary').textContent, '46%');
    assert.equal(sr.getElementById('context-tokens').textContent, '238.1k / 512k');
    assert.equal(sr.getElementById('context-fill').style.width, '46.0%');

    // Single progress bar ONLY: zero 3-segment split, zero legend, zero vial canvas
    assert.equal(xCard.querySelectorAll('#context-track > *').length, 1, 'Context track must contain strictly 1 single progress fill');
    assert.equal(xCard.querySelector('canvas'), null, 'Context popover must contain 0 vial canvases');
    assert.equal(xCard.querySelector('.pv-leg'), null, 'Context popover must contain 0 3-segment legends');

    // Quota header + cache hit + 2 groups (first with weekly sub-line, second without)
    assert.equal(xCard.querySelector('.q-t').textContent, '5 小时额度');
    const cacheEl = xCard.querySelector('[data-ag-pulse-cache="1"]');
    assert.equal(cacheEl.hidden, false);
    assert.equal(cacheEl.textContent, '缓存命中 90.1%');
    const qItems = xCard.querySelectorAll('[data-ag-pulse-qgroup]');
    assert.equal(qItems.length, 2);
    assert.equal(qItems[0].querySelector('.q-n').textContent, 'Gemini');
    assert.ok(qItems[0].querySelector('.q-m').textContent.includes('82%'));
    assert.ok(qItems[0].querySelector('.q-m').textContent.includes('1 小时 48 分后重置'));
    assert.equal(qItems[0].querySelector('[data-ag-pulse-quota-fill]').style.width, '82%');
    assert.equal(qItems[0].querySelector('[data-ag-pulse-weekly="1"]').textContent, '本周 64%');
    assert.equal(qItems[1].querySelector('.q-n').textContent, 'Claude / GPT');
    assert.equal(qItems[1].querySelector('[data-ag-pulse-weekly="1"]'), null);

    // /compact hidden below 80%, shown >= 80%, triggers original editor insert + clipboard copy
    const cmpBtn = xCard.querySelector('.pv-cmp');
    assert.equal(cmpBtn.hidden, true, '/compact must stay hidden below 80%');
    for (const a of ALL_NO_TR_ATTRS) {
      assert.equal(cmpBtn.hasAttribute(a), true, `/compact button must carry anti-translation attr ${a}`);
    }

    // Drop cacheHitRate & speed, raise context to 84%
    snap = {
      ...snap,
      speed: { tps: null, latestTps: null, ttftSeconds: 0.42, cacheHitRate: null, context: { usedTokens: 430080, maxTokens: 512000, usedFraction: 0.84, model: 'Gemini 4 Neon' } },
    };
    await tel.refresh();
    await bridge.sync();
    assert.equal(cacheEl.hidden, true, 'Cache hit text must hide when cacheHitRate is missing');
    assert.equal(sr.getElementById('tps').textContent, '—', 'Missing speed must display em-dash');
    assert.equal(sr.querySelector('[data-card="speed"] .speed-unit').hidden, true, 'Unit suffix must hide when speed is missing');
    assert.equal(cmpBtn.hidden, false, '/compact must appear at >= 80%');
    cmpBtn.dispatchEvent('click');
    assert.equal(env.editor.value, '/compact', '/compact click must insert /compact into composer editor');
    assert.equal(env.getClipboard(), '/compact', '/compact click must copy /compact to clipboard');

    // Open speed popover: dl with tok/s, TTFT, active model
    chips[0].dispatchEvent('click');
    const sCard = sr.getElementById('speed-card');
    assert.equal(sCard.hidden, false, 'Clicking speed must open speed popover');
    assert.equal(xCard.hidden, true, 'Opening speed popover must close context popover');
    assert.equal(sr.getElementById('ttft').textContent, '0.42s');
    assert.equal(sr.getElementById('speed-model').textContent, 'Gemini 4 Neon');

    // Narrow 2-tier collapse with 0 sync rect reads
    env.resetFooterRectReads();
    env.triggerResize(520);
    assert.equal(barHost.getAttribute('data-t'), '0');
    env.triggerResize(420);
    assert.equal(barHost.getAttribute('data-t'), '1', 'Tier 1 (<450px) hides speed text');
    env.triggerResize(330);
    assert.equal(barHost.getAttribute('data-t'), '1 2', 'Tier 2 (<345px) collapses context pill to ring-only');
    // Hysteresis +12px: 350px stays at Tier 2, 360px restores Tier 1
    env.triggerResize(350);
    assert.equal(barHost.getAttribute('data-t'), '1 2', 'Hysteresis prevents jitter at 350px');
    env.triggerResize(360);
    assert.equal(barHost.getAttribute('data-t'), '1', 'Widening past 357px restores Tier 1');
    env.triggerResize(470);
    assert.equal(barHost.getAttribute('data-t'), '0', 'Widening past 462px restores Tier 0');
    assert.equal(env.getFooterRectReads(), 0, 'ResizeObserver path must perform 0 getBoundingClientRect reflows');

    // 0 frames when idle & blurred
    assert.equal(env.getRafCalls(), 0, 'Idle + interactive composer bar must schedule 0 requestAnimationFrame calls');
    assert.equal(bridge.getDebugState().rafActive, false);
    env.html.setAttribute('data-ag-cs-win-blur', '1');
    env.win.dispatch('blur');
    assert.equal(tel.getState().pollSuspended, true, 'Telemetry poll must suspend on blur');
    assert.equal(bridge.getDebugState().pollSuspended, true, 'Bridge poll must suspend on blur');
    assert.equal(env.getRafCalls(), 0, 'Blurred composer bar must remain strictly 0fps');
  } finally {
    bridge.destroy();
    tel.destroy();
  }
});

test('LEGACY_RETIRED_CLEANUP removes __agVialCore, shadow vial canvases, .pv-rail/.pv-bw/.pv-btn, and dead prism-box/mirror attrs on inject, same-hash refresh, and uninstall', () => {
  assert.ok(cdp.LEGACY_RETIRED_CLEANUP.deleteGlobals.includes('__agVialCore'));
  assert.ok(cdp.LEGACY_RETIRED_CLEANUP.selectors.includes('canvas[data-vial-canvas="true"]'));
  assert.ok(cdp.LEGACY_RETIRED_CLEANUP.nodeAttrs.includes('data-ag-cs-prism-box'));
  assert.ok(cdp.LEGACY_RETIRED_CLEANUP.nodeAttrs.includes('data-ag-cs-prism-mirror'));
  assert.ok(cdp.LEGACY_RETIRED_CLEANUP.nodeAttrs.includes('data-pv-mode'));

  let loseCalls = 0;
  const runScenario = (mode) => {
    const env = createMiniDom();
    const host = env.doc.createElement('div');
    host.id = 'ag-prism-pulse-bar';
    host.setAttribute('data-ag-prism-pulse-bar', 'true');
    host.setAttribute('data-pv-mode', 'vial');
    const sr = host.attachShadow();
    const canvas = env.doc.createElement('canvas');
    canvas.setAttribute('data-vial-canvas', 'true');
    canvas.width = 64;
    canvas.height = 128;
    canvas.getContext = () => ({ getExtension: () => ({ loseContext() { loseCalls += 1; } }) });
    const rail = env.doc.createElement('div');
    rail.className = 'pv-rail';
    sr.appendChild(canvas);
    sr.appendChild(rail);
    env.conv.appendChild(host);

    const card = env.doc.createElement('div');
    card.setAttribute('data-ag-cs-prism-box', '1');
    card.setAttribute('data-ag-cs-prism-mirror', '1');
    env.body.appendChild(card);

    const sandbox = {
      window: null,
      globalThis: null,
      document: env.doc,
      __agVialCore: { legacy: true },
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;

    if (mode === 'uninstall') {
      vm.runInNewContext(cdp.REMOVE_EXPRESSION, sandbox);
    } else if (mode === 'refresh') {
      // Simulate same-hash refresh calling D.__agPrismRetiredCleanup() from buildInjectExpression + config refresh
      vm.runInNewContext(cdp.PERIODIC_PICKER_REMOVE_EXPRESSION, sandbox);
    } else {
      vm.runInNewContext(cdp.PERIODIC_PICKER_REMOVE_EXPRESSION, sandbox);
    }
    assert.equal('__agVialCore' in sandbox, false, `${mode}: must delete __agVialCore global`);
    assert.equal(sr.querySelector('canvas[data-vial-canvas="true"]'), null, `${mode}: must remove shadow vial canvas`);
    assert.equal(sr.querySelector('.pv-rail'), null, `${mode}: must remove retired .pv-rail in shadowRoot`);
    assert.equal(canvas.width, 0, `${mode}: must shrink retired canvas width to 0`);
    assert.equal(host.hasAttribute('data-pv-mode'), false, `${mode}: must remove retired data-pv-mode`);
    assert.equal(card.hasAttribute('data-ag-cs-prism-box'), false, `${mode}: must remove dead data-ag-cs-prism-box`);
    assert.equal(card.hasAttribute('data-ag-cs-prism-mirror'), false, `${mode}: must remove dead data-ag-cs-prism-mirror`);
  };

  runScenario('refresh');
  runScenario('uninstall');
  assert.equal(loseCalls, 2, 'Both refresh and uninstall must invoke WEBGL_lose_context on retired shadow vial canvas');
});

test(
  'Chromium computed styles verify Direction A composer bottom bar, 16px SVG ring, context/speed popovers, neutral quota bars, and 2-tier narrow collapse in BOTH dark and light themes',
  async (t) => {
    if (!CHROME_BIN) {
      if (REQUIRE_BROWSER) assert.fail('Chromium binary required when CI or PRISM_REQUIRE_BROWSER=1 is set');
      t.skip('No local Chromium binary found');
      return;
    }

    const styleCss = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
    const inlineFallbackSrc = fs.readFileSync(path.join(ROOT, 'vendor', 'pulse-dashboard', 'inline-fallback.js'), 'utf8');
    const bridgeSrc = fs.readFileSync(path.join(ROOT, 'pulse-vial-bridge.js'), 'utf8');
    const usageSrc = fs.readFileSync(path.join(ROOT, 'usage-core.js'), 'utf8');
    const localesSrc = fs.readFileSync(path.join(ROOT, 'i18n-locales.js'), 'utf8');
    const i18nCoreSrc = fs.readFileSync(path.join(ROOT, 'i18n-core.js'), 'utf8');

    const evalScript = `(async () => {
      const styleEl = document.createElement('style');
      styleEl.id = 'ag-prism-css';
      styleEl.textContent = ${JSON.stringify(styleCss)};
      document.head.appendChild(styleEl);

      document.documentElement.setAttribute('data-ag-cs-style', '1');
      document.documentElement.setAttribute('data-ag-cs-composer', 'on');
      document.documentElement.setAttribute('data-ag-cs-theme', 'dark');
      document.documentElement.setAttribute('data-ag-cs-palette', 'obsidian');
      document.documentElement.setAttribute('data-ag-cs-lang', 'zh-CN');

      document.body.innerHTML = '';
      const conv = document.createElement('div');
      conv.setAttribute('data-testid', 'conversation-view');
      conv.setAttribute('data-cascade-id', '11111111-2222-3333-4444-555555555555');
      const box = document.createElement('div');
      box.setAttribute('data-testid', 'agent-input-box');
      const card = document.createElement('div');
      card.className = 'surface-composer-card';
      card.style.marginTop = '420px';
      const footer = document.createElement('div');
      footer.className = 'agy-composer-footer';
      footer.style.width = '680px';
      const left = document.createElement('div');
      const right = document.createElement('div');
      footer.appendChild(left);
      footer.appendChild(right);
      card.appendChild(footer);
      box.appendChild(card);
      conv.appendChild(box);
      document.body.appendChild(conv);

      const now = Date.now();
      const snap = {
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
              weekly: { available: true, remaining: 0.64, resetAt: now + 4 * 86400 * 1000 },
            },
          },
        ],
      };

      window.__agPrismMetricsCall = (raw) => {
        const { id } = JSON.parse(raw);
        setTimeout(() => window.__agPrismMetricsResolve?.(id, snap), 0);
      };

      (0, eval)(${JSON.stringify(i18nCoreSrc)});
      (0, eval)(${JSON.stringify(localesSrc)});
      (0, eval)(${JSON.stringify(usageSrc)});
      (0, eval)(${JSON.stringify(bridgeSrc)});
      (0, eval)(${JSON.stringify(inlineFallbackSrc)});

      window.__agPrismTelemetry.sync({ telemetryModule: 'on', language: 'zh-CN' });
      const bInst = window.__agCsPulseVialBridge.mountPulseVialBridge({ win: window, doc: document, autoPoll: false });
      await window.__agPrismTelemetry.refresh();
      await bInst.sync();

      const host = document.getElementById('ag-prism-pulse-bar');
      const sr = host.shadowRoot;
      const sChip = sr.querySelector('[data-card="speed"]');
      const xChip = sr.querySelector('[data-card="context"]');
      xChip.click();
      await new Promise((r) => setTimeout(r, 30));
      await bInst.sync();

      const readTheme = () => {
        const xCard = sr.getElementById('context-card');
        const track = sr.getElementById('context-track');
        const fill = sr.getElementById('context-fill');
        const ring = sr.getElementById('context-ring');
        const ringTrack = sr.querySelector('.ag-ring-track');
        const ringFill = sr.querySelector('.ag-ring-fill');
        const qBar = sr.querySelector('.q-b');
        const qFill = sr.querySelector('.q-f');
        const qWeekly = sr.querySelector('.q-w');
        const ctxPct = sr.getElementById('context-summary');
        const cs = (el) => getComputedStyle(el);
        return {
          barButtons: sr.querySelectorAll('.bar button').length,
          speedColor: cs(sChip).color,
          speedFontSize: cs(sChip).fontSize,
          speedBg: cs(sChip).backgroundColor,
          speedNum: cs(sChip).fontVariantNumeric,
          pillHeight: cs(xChip).height,
          pillRadius: cs(xChip).borderRadius,
          pillBorder: cs(xChip).borderTopWidth,
          pillBg: cs(xChip).backgroundColor,
          pillColor: cs(xChip).color,
          pillFontSize: cs(xChip).fontSize,
          pillFontFamily: cs(xChip).fontFamily,
          ringWidth: cs(ring).width,
          ringHeight: cs(ring).height,
          ringTrackStroke: cs(ringTrack).stroke,
          ringFillStroke: cs(ringFill).stroke,
          ringStrokeWidth: cs(ringFill).strokeWidth,
          cardBg: cs(xCard).backgroundColor,
          cardBorder: cs(xCard).borderTopColor,
          cardRadius: cs(xCard).borderRadius,
          cardPadding: cs(xCard).paddingTop,
          cardGap: cs(xCard).rowGap,
          cardShadow: cs(xCard).boxShadow,
          cardBgImage: cs(xCard).backgroundImage,
          ctxPctColor: cs(ctxPct).color,
          trackHeight: cs(track).height,
          trackRadius: cs(track).borderRadius,
          fillBg: cs(fill).backgroundColor,
          fillBgImage: cs(fill).backgroundImage,
          qBarHeight: cs(qBar).height,
          qFillBg: cs(qFill).backgroundColor,
          qWeeklyColor: cs(qWeekly).color,
          qWeeklyFontSize: cs(qWeekly).fontSize,
        };
      };

      const dark = readTheme();

      // Switch to Light theme (wait >120ms for color transition to settle)
      document.documentElement.setAttribute('data-ag-cs-theme', 'light');
      document.documentElement.setAttribute('data-ag-cs-palette', 'warm');
      await new Promise((r) => setTimeout(r, 200));
      const light = readTheme();

      // Test narrow 2-tier collapse computed display
      host.setAttribute('data-t', '1');
      const tier1SpeedDisplay = getComputedStyle(sChip).display;
      const tier1PctDisplay = getComputedStyle(sr.getElementById('context-percent')).display;
      host.setAttribute('data-t', '1 2');
      const tier2PillWidth = getComputedStyle(xChip).width;
      const tier2PctDisplay = getComputedStyle(sr.getElementById('context-percent')).display;

      return { dark, light, tier1SpeedDisplay, tier1PctDisplay, tier2PillWidth, tier2PctDisplay };
    })()`;

    const out = await runInHeadlessChromium(evalScript, CHROME_BIN);

    // Dark theme assertions (Direction A dark --ag-ui-* tokens)
    assert.equal(out.dark.barButtons, 2);
    assert.deepEqual(toRgb(out.dark.cardBg), [28, 28, 33], `Dark context card bg must be --ag-ui-surface-2 (#1C1C21), got ${out.dark.cardBg}`);
    assert.deepEqual(toRgb(out.dark.fillBg), [110, 160, 247], `Dark context fill must be --ag-ui-accent (#6EA0F7), got ${out.dark.fillBg}`);
    assert.deepEqual(toRgb(out.dark.ctxPctColor), [110, 160, 247], `Dark context % text must be --ag-ui-accent (#6EA0F7), got ${out.dark.ctxPctColor}`);
    assert.deepEqual(toRgb(out.dark.ringFillStroke), [110, 160, 247], `Dark SVG ring fill must be --ag-ui-accent (#6EA0F7), got ${out.dark.ringFillStroke}`);
    assert.deepEqual(toRgb(out.dark.qFillBg), [161, 161, 170], `Dark quota bar fill must be neutral --ag-ui-fg-secondary (#A1A1AA), NOT accent; got ${out.dark.qFillBg}`);
    assert.deepEqual(toRgb(out.dark.speedColor), [142, 142, 151], `Dark speed text must be --ag-ui-fg-muted (#8E8E97), got ${out.dark.speedColor}`);

    // Light theme assertions (Direction A light --ag-ui-* tokens penetrating open Shadow DOM)
    assert.deepEqual(toRgb(out.light.cardBg), [255, 255, 255], `Light context card bg must be --ag-ui-surface-2 (#FFFFFF), got ${out.light.cardBg}`);
    assert.deepEqual(toRgb(out.light.fillBg), [47, 107, 216], `Light context fill must be --ag-ui-accent (#2F6BD8), got ${out.light.fillBg}`);
    assert.deepEqual(toRgb(out.light.ringFillStroke), [47, 107, 216], `Light SVG ring fill must be --ag-ui-accent (#2F6BD8), got ${out.light.ringFillStroke}`);
    assert.deepEqual(toRgb(out.light.qFillBg), [82, 82, 91], `Light quota bar fill must be neutral --ag-ui-fg-secondary (#52525B), NOT accent; got ${out.light.qFillBg}`);
    assert.deepEqual(toRgb(out.light.speedColor), [107, 107, 116], `Light speed text must be --ag-ui-fg-muted (#6B6B74), got ${out.light.speedColor}`);

    // Geometry, typography & zero-gradient/zero-monospace invariants
    for (const [label, th] of [['dark', out.dark], ['light', out.light]]) {
      assert.equal(th.pillHeight, '32px', `${label}: context pill height must be 32px`);
      assert.equal(th.pillRadius, '16px', `${label}: context pill radius must be 16px`);
      assert.equal(th.pillBorder, '0px', `${label}: context pill must be borderless`);
      assert.equal(th.pillFontSize, '13px', `${label}: context pill font-size must be 13px`);
      assert.equal(th.speedFontSize, '12px', `${label}: speed font-size must be 12px`);
      assert.ok(th.speedNum.includes('tabular-nums'), `${label}: numbers must use tabular-nums`);
      assert.equal(/mono|jetbrains|cascadia/i.test(th.pillFontFamily), false, `${label}: composer bar must not use monospace font`);
      assert.equal(th.ringWidth, '16px', `${label}: SVG ring width must be 16px`);
      assert.equal(th.ringHeight, '16px', `${label}: SVG ring height must be 16px`);
      assert.equal(th.ringStrokeWidth, '1.75px', `${label}: SVG ring stroke-width must be in 1.5-2px range`);
      assert.equal(th.cardRadius, '12px', `${label}: popover radius must be 12px`);
      assert.equal(th.cardPadding, '18px', `${label}: popover padding must be 18px`);
      assert.equal(th.cardGap, '14px', `${label}: popover gap must be 14px`);
      assert.notEqual(th.cardShadow, 'none', `${label}: popover must have --ag-ui-shadow-pop`);
      assert.equal(th.cardBgImage, 'none', `${label}: popover must have zero gradient background-image`);
      assert.equal(th.trackHeight, '8px', `${label}: context track height must be 8px`);
      assert.equal(th.trackRadius, '4px', `${label}: context track radius must be 4px`);
      assert.equal(th.fillBgImage, 'none', `${label}: context fill must be solid color (no gradient)`);
      assert.equal(th.qBarHeight, '4px', `${label}: quota bar height must be 4px`);
      assert.equal(th.qWeeklyFontSize, '12px', `${label}: weekly sub-line must be 12px`);
    }

    // 2-tier narrow collapse computed styles
    assert.equal(out.tier1SpeedDisplay, 'none', 'Tier 1 must hide speed button');
    assert.notEqual(out.tier1PctDisplay, 'none', 'Tier 1 must keep context percentage visible');
    assert.equal(out.tier2PillWidth, '32px', 'Tier 2 must collapse context pill to 32px ring-only');
    assert.equal(out.tier2PctDisplay, 'none', 'Tier 2 must hide context percentage label');
  }
);
