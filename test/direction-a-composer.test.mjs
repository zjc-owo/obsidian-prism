import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import {
  buildDisableTransitionsHelper,
  findChromiumBinary,
  runInHeadlessChromium,
  shouldRequireBrowser,
  toAlpha,
  toRgb,
} from './helpers/chromium.mjs';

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
  ['ctxTitle', 'composerCtxTitle'],
  ['ctxAriaTpl', 'composerCtxAriaTpl'],
  ['quota5hTitle', 'composerQuota5hTitle'],
  ['quotaWeeklyTitle', 'composerQuotaWeeklyTitle'],
  ['quotaLeftTpl', 'composerQuotaLeftTpl'],
  ['cacheHitTpl', 'composerCacheHitTpl'],
  ['resetInTpl', 'composerResetInTpl'],
  ['resetSoon', 'composerResetSoon'],
  ['weeklyTpl', 'composerWeeklyTpl'],
  ['subagentTpl', 'composerSubagentTpl'],
  ['subagentCountTpl', 'composerSubagentCountTpl'],
  ['compactBtn', 'composerCompactBtn'],
  ['refreshBtn', 'composerRefreshBtn'],
  ['compactInserted', 'composerCompactInserted'],
  ['compactCopied', 'composerCompactCopied'],
  ['speedTitle', 'composerSpeedTitle'],
  ['speedLatestLabel', 'composerSpeedLatestLabel'],
  ['speedAvgLabel', 'composerSpeedAvgLabel'],
  ['speedEffortLabel', 'composerSpeedEffortLabel'],
  ['speedTpsLabel', 'composerSpeedTpsLabel'],
  ['speedTtftLabel', 'composerSpeedTtftLabel'],
  ['speedModelLabel', 'composerSpeedModelLabel'],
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

function createMiniDom({ lang = 'zh-CN', footerWidth = 720, manualRaf = false } = {}) {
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
      get nextSibling() {
        if (!this.parentNode) return null;
        const i = this.parentNode.children.indexOf(this);
        return i >= 0 ? this.parentNode.children[i + 1] || null : null;
      },
      hidden: false,
      value: '',
      shadowRoot: null,
      get id() { return attrs.get('id') || ''; },
      set id(v) { if (v) attrs.set('id', String(v)); else attrs.delete(id); },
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
          const dotM = p.match(/^([a-z0-9_-]+)\.([a-z0-9_.-]+)$/i);
          if (dotM) {
            return node.tagName === dotM[1].toUpperCase() && dotM[2].split('.').every((c) => node.classList.contains(c));
          }
          const notM = p.match(/^([a-z0-9_-]*):not\(\.([a-z0-9_-]+)\)$/i);
          if (notM) {
            if (notM[1] && node.tagName !== notM[1].toUpperCase()) return false;
            return !node.classList.contains(notM[2]);
          }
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
  let rafSeq = 0;
  const rafQueue = new Map();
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
    requestAnimationFrame(fn) {
      rafCalls += 1;
      const id = ++rafSeq;
      rafQueue.set(id, fn);
      return id;
    },
    cancelAnimationFrame(id) { rafQueue.delete(id); },
    setInterval(...args) { intervalCalls += 1; return setInterval(...args); },
    clearInterval,
    addEventListener(ev, fn) { if (!winListeners.has(ev)) winListeners.set(ev, new Set()); winListeners.get(ev).add(fn); },
    removeEventListener(ev, fn) { winListeners.get(ev)?.delete(fn); },
    dispatch(ev, pl = {}) { for (const fn of [...(winListeners.get(ev) || [])]) fn({ type: ev, ...pl }); },
  };
  const flushRafs = () => {
    const batch = [...rafQueue.entries()];
    rafQueue.clear();
    for (const [, fn] of batch) fn(16);
  };

  return {
    html, body, conv, inputBox, editor, footer, doc, win,
    setFooterWidth(w) { curFooterWidth = w; },
    triggerResize(w) {
      curFooterWidth = w;
      roCb?.([{ target: footer, contentRect: { width: w, height: 32 } }]);
      if (!manualRaf) flushRafs();
    },
    flushRafs,
    getPendingRafCount: () => rafQueue.size,
    getFooterRectReads: () => footerRectReads,
    resetFooterRectReads: () => { footerRectReads = 0; },
    getRafCalls: () => rafCalls,
    resetRafCalls: () => { rafCalls = 0; },
    getIntervalCalls: () => intervalCalls,
    getClipboard: () => clipboardText,
  };
}

test('Direction A Batch 3 budgets, redlines, retired vial-core.js, and 8-language (+ yue) i18n drift guard across bridge & inline-fallback', () => {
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
    Buffer.byteLength(pvbSrc, 'utf8') <= 50_000,
    `pulse-vial-bridge.js must stay <= 50,000 B (Direction A card redesign, standalone external speed-card takeover CSS, and split-pane trigger scoping while Ch1 stays < 450,000 B), got ${Buffer.byteLength(pvbSrc, 'utf8')}`
  );
  assert.equal(/innerHTML|outerHTML|insertAdjacentHTML/.test(pvbSrc), false, 'pulse-vial-bridge.js must have 0 innerHTML');
  assert.equal(/innerHTML|outerHTML|insertAdjacentHTML/.test(fbSrc), false, 'inline-fallback.js must have 0 innerHTML');
  assert.equal(/\brequestAnimationFrame\b/.test(pvbSrc), false, 'pulse-vial-bridge.js must have 0 rAF');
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

  // B5: Strict i18n parity across all 8 languages + yue for i18n-locales.js, pulse-vial-bridge (with & without __agCsLocales), and inline-fallback FB_ROWS
  const ALL_LANGS = ['zh-CN', 'zh-TW', 'en', 'ja', 'ko', 'es', 'fr', 'de'];
  for (const lang of ALL_LANGS) {
    const ui = locales.getUiStrings(lang);
    const fakeDoc = { documentElement: { getAttribute: (k) => (k === 'data-ag-cs-lang' ? lang : null) } };
    const withLoc = bridgeMod.resolveComposerStrings(fakeDoc, { __agCsLocales: locales, __agCsI18nCore: i18nCore });
    const withoutLoc = bridgeMod.resolveComposerStrings(fakeDoc, { __agCsLocales: null, __agCsI18nCore: i18nCore });
    for (const [shortKey, uiKey] of COMPOSER_UI_KEYS) {
      assert.ok(typeof ui[uiKey] === 'string' && ui[uiKey].trim().length > 0, `i18n-locales.js must define ${uiKey} for ${lang}`);
      assert.equal(withLoc[shortKey], ui[uiKey], `bridge(with locales).${shortKey} must match i18n-locales.${uiKey} for ${lang}`);
      assert.equal(withoutLoc[shortKey], ui[uiKey], `bridge(fallback table).${shortKey} must match i18n-locales.${uiKey} for ${lang}`);
    }
    const fbRow = inlineFallbackMod.FB_ROWS[lang];
    assert.ok(Array.isArray(fbRow), `inline-fallback FB_ROWS must define ${lang}`);
    const fbWithLoc = inlineFallbackMod.resolveFbStrings(lang, { __agCsLocales: locales });
    const fbWithoutLoc = inlineFallbackMod.resolveFbStrings(lang, { __agCsLocales: null });
    for (let i = 0; i < inlineFallbackMod.FB_KEYS.length; i++) {
      const [fbShort, uiKey] = inlineFallbackMod.FB_KEYS[i];
      assert.equal(fbRow[i], ui[uiKey], `inline-fallback FB_ROWS[${lang}][${i}] (${fbShort}) must match i18n-locales.${uiKey}`);
      assert.equal(fbWithLoc[fbShort], ui[uiKey], `inline-fallback resolveFbStrings(with locales) ${lang}.${fbShort} mismatch`);
      assert.equal(fbWithoutLoc[fbShort], ui[uiKey], `inline-fallback resolveFbStrings(fallback) ${lang}.${fbShort} mismatch`);
    }
  }
  for (const alias of ['yue', 'zh', 'zh-Hans']) {
    for (const [, uiKey] of COMPOSER_UI_KEYS) {
      assert.equal(locales.getUiStrings(alias)[uiKey], locales.getUiStrings('zh-CN')[uiKey], `${alias}.${uiKey} must normalize to zh-CN`);
    }
  }
});

test('M4 yue anti-drift: actual bridge & inline-fallback rendering entrypoints match zh-CN on all 4 new strings with central table AND fallback-only', async () => {
  const sampleSnap = {
    connection: 'live',
    speed: {
      tps: 74.0,
      latestTps: 61.1,
      ttftSeconds: 0.42,
      context: { usedTokens: 435200, maxTokens: 512000, usedFraction: 0.85, model: 'Gemini 4 Neon' },
    },
    groups: [
      { id: 'gemini', name: 'Gemini', windows: { '5h': { available: true, remaining: 0.8, resetAt: Date.now() + 3600e3 } } },
    ],
  };

  const renderInlineFallback = async (lang, withCentralTable) => {
    const env = createMiniDom({ lang, footerWidth: 720 });
    env.win.__agCsLocales = withCentralTable ? locales : null;
    env.win.__agCsI18nCore = withCentralTable ? i18nCore : null;
    const trig = env.doc.createElement('button');
    trig.setAttribute('data-testid', 'model-selector-trigger');
    trig.setAttribute('data-ces-eff-label', '高');
    env.footer.appendChild(trig);
    env.win.__agPrismMetricsCall = (raw) => {
      const { id } = JSON.parse(raw);
      env.win.__agPrismMetricsResolve?.(id, sampleSnap);
    };
    const tel = inlineFallbackMod.createTelemetryController({ window: env.win, document: env.doc });
    try {
      tel.sync({ telemetryModule: 'on', language: lang });
      await tel.refresh();
      const sr = tel.getPrimaryBar().shadowRoot;
      const xCard = sr.getElementById('context-card');
      const sCard = sr.getElementById('speed-card');
      return {
        refreshBtnTitle: xCard.querySelector('.ctx-ref-ico')?.getAttribute('title'),
        refreshBtnAria: xCard.querySelector('.ctx-ref-ico')?.getAttribute('aria-label'),
        speedLatestLabel: sCard.querySelector('.spd-lat')?.textContent,
        speedAvgLabel: sCard.querySelector('[data-fb-i18n="speedAvgLabel"]')?.textContent,
        speedEffortLabel: sCard.querySelector('[data-ag-pulse-effort-lbl="1"]')?.textContent,
        compactBtnTitle: xCard.querySelector('.ctx-cmp-ico')?.getAttribute('title'),
      };
    } finally {
      tel.destroy();
    }
  };

  const renderBridgeExternal = async (lang, withCentralTable) => {
    const env = createMiniDom({ lang, footerWidth: 720 });
    env.win.__agCsLocales = withCentralTable ? locales : null;
    env.win.__agCsI18nCore = withCentralTable ? i18nCore : null;
    const trig = env.doc.createElement('button');
    trig.setAttribute('data-testid', 'model-selector-trigger');
    trig.setAttribute('data-ces-eff-label', '高');
    env.footer.appendChild(trig);

    // Mount an external host so bridge itself builds and renders all UI nodes
    const ext = env.doc.createElement('div');
    ext.setAttribute('data-ag-pulse-bar', 'true');
    ext.setAttribute('data-scope', 'main');
    const sr = ext.attachShadow({ mode: 'open' });
    const bar = env.doc.createElement('div');
    bar.className = 'bar';
    const ctxCard = env.doc.createElement('section');
    ctxCard.id = 'context-card';
    const trk = env.doc.createElement('div');
    trk.id = 'context-track';
    const fl = env.doc.createElement('i');
    fl.id = 'context-fill';
    trk.appendChild(fl);
    ctxCard.appendChild(trk);
    const spdCard = env.doc.createElement('section');
    spdCard.id = 'speed-card';
    sr.appendChild(bar);
    sr.appendChild(ctxCard);
    sr.appendChild(spdCard);
    env.footer.appendChild(ext);

    env.win.agPulseHost = { getMetrics: async () => sampleSnap };
    const bridge = bridgeMod.mountPulseVialBridge({ win: env.win, doc: env.doc, autoPoll: false, allowMultiple: true });
    try {
      await bridge.sync();
      return {
        refreshBtnTitle: ctxCard.querySelector('.ctx-ref-ico')?.getAttribute('title'),
        refreshBtnAria: ctxCard.querySelector('.ctx-ref-ico')?.getAttribute('aria-label'),
        speedLatestLabel: spdCard.querySelector('.spd-lat')?.textContent,
        speedAvgLabel: spdCard.querySelector('dl.spd-dl [data-fb-i18n="speedAvgLabel"]')?.textContent,
        speedEffortLabel: spdCard.querySelector('dl.spd-dl [data-ag-pulse-effort-lbl="1"]')?.textContent,
        compactBtnTitle: ctxCard.querySelector('.ctx-cmp-ico')?.getAttribute('title'),
        compactBtnText: ctxCard.querySelector('.pv-cmp')?.textContent,
      };
    } finally {
      bridge.destroy();
    }
  };

  for (const withCentralTable of [true, false]) {
    const mode = withCentralTable ? 'central-table' : 'fallback-only';
    const fbZh = await renderInlineFallback('zh-CN', withCentralTable);
    const fbYue = await renderInlineFallback('yue', withCentralTable);
    assert.deepEqual(fbYue, fbZh, `inline-fallback (${mode}): yue rendered strings must match zh-CN`);
    assert.equal(fbYue.refreshBtnTitle, '刷新用量');
    assert.equal(fbYue.speedLatestLabel, '最近一轮');
    assert.equal(fbYue.speedAvgLabel, '平均速度');
    assert.equal(fbYue.speedEffortLabel, '推理强度');

    const brZh = await renderBridgeExternal('zh-CN', withCentralTable);
    const brYue = await renderBridgeExternal('yue', withCentralTable);
    assert.deepEqual(brYue, brZh, `pulse-vial-bridge (${mode}): yue rendered strings must match zh-CN`);
    assert.equal(brYue.refreshBtnTitle, '刷新用量');
    assert.equal(brYue.speedLatestLabel, '最近一轮');
    assert.equal(brYue.speedAvgLabel, '平均速度');
    assert.equal(brYue.speedEffortLabel, '推理强度');
    assert.equal(brYue.compactBtnText, '压缩上下文（/compact）');
  }
});

test('M2 split-pane effort isolation: inline-fallback never leaks model trigger effort across panes', async () => {
  const env = createMiniDom({ lang: 'zh-CN', footerWidth: 720 });
  // Pane A has a model trigger with "超高"
  const trigA = env.doc.createElement('button');
  trigA.setAttribute('data-testid', 'model-selector-trigger');
  trigA.setAttribute('data-ces-eff-label', '超高');
  env.footer.appendChild(trigA);

  // Pane B is a second split pane with NO model trigger
  const convB = env.doc.createElement('div');
  convB.setAttribute('data-testid', 'conversation-view');
  convB.setAttribute('data-cascade-id', '22222222-3333-4444-8555-666666666666');
  const boxB = env.doc.createElement('div');
  boxB.setAttribute('data-testid', 'agent-input-box');
  const footerB = env.doc.createElement('div');
  footerB.className = 'agy-composer-footer';
  footerB.appendChild(env.doc.createElement('div'));
  footerB.appendChild(env.doc.createElement('div'));
  boxB.appendChild(footerB);
  convB.appendChild(boxB);
  env.body.appendChild(convB);

  // Remove footer from Pane A so inline-fallback mounts into Pane B
  env.footer.remove();
  env.conv.appendChild(trigA);

  const snap = {
    connection: 'live',
    speed: { tps: 74.0, latestTps: 61.1, ttftSeconds: 0.42, context: { usedTokens: 100000, maxTokens: 512000, usedFraction: 0.2, model: 'Gemini 4 Neon' } },
  };
  env.win.__agPrismMetricsCall = (raw) => {
    const { id } = JSON.parse(raw);
    env.win.__agPrismMetricsResolve?.(id, snap);
  };

  const tel = inlineFallbackMod.createTelemetryController({ window: env.win, document: env.doc });
  try {
    tel.sync({ telemetryModule: 'on', language: 'zh-CN' });
    await tel.refresh();
    const sr = tel.getPrimaryBar().shadowRoot;
    assert.equal(sr.getElementById('speed-effort').hidden, true, 'Pane B without trigger must hide effort value (never leak Pane A "超高")');
    assert.equal(sr.querySelector('[data-ag-pulse-effort-lbl="1"]').hidden, true, 'Pane B without trigger must hide effort label');
    assert.equal(sr.getElementById('speed-effort').textContent, '');

    // Adding Pane B's own trigger displays Pane B's own effort ("低")
    const trigB = env.doc.createElement('button');
    trigB.setAttribute('data-testid', 'model-selector-trigger');
    trigB.setAttribute('data-ces-eff-label', '低');
    footerB.appendChild(trigB);
    await tel.refresh();
    assert.equal(sr.getElementById('speed-effort').hidden, false);
    assert.equal(sr.getElementById('speed-effort').textContent, '低');
  } finally {
    tel.destroy();
  }
});

test('Direction A composer bar + popover: speed & context chips, SVG ring, single bar, remaining quotas, subagent row, /compact, decoupled host/bar tiers, B1 resize coalescing, and 0fps idle/blur', async () => {
  const env = createMiniDom({ lang: 'zh-CN', footerWidth: 720 });
  const now = Date.now();
  let snap = {
    connection: 'live',
    speed: {
      tps: 71.9,
      latestTps: 71.9,
      ttftSeconds: 0.42,
      cacheHitRate: 0.901,
      taskUsage: { subagents: 6, own: { totalTokens: 1180000 }, delegated: { totalTokens: 440000 }, total: { totalTokens: 1620000 } },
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
          '5h': { available: true, remaining: 0.10, resetAt: now + (3 * 3600 + 12 * 60) * 1000 },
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
    assert.equal(sr.getElementById('tps').textContent, '71.9');
    assert.equal(sr.querySelector('[data-card="speed"] .speed-unit').textContent, 'tok/s');
    assert.equal(chips[1].getAttribute('aria-label'), '上下文已用 46%');
    assert.equal(sr.getElementById('context-percent').textContent, '46%');
    const ringSvg = sr.querySelector('#context-ring svg');
    assert.ok(ringSvg, 'Context pill must contain a 13px SVG ring');
    assert.equal(ringSvg.getAttribute('width'), '13');
    assert.equal(ringSvg.getAttribute('height'), '13');
    assert.equal(ringSvg.getAttribute('viewBox'), '0 0 13 13');
    const ringFill = sr.querySelector('#context-ring .ag-ring-fill');
    assert.equal(ringFill.getAttribute('cx'), '6.5');
    assert.equal(ringFill.getAttribute('cy'), '6.5');
    assert.equal(ringFill.getAttribute('r'), '5');
    const expectedRingC = 2 * Math.PI * 5;
    const dashArray = Number(ringFill.getAttribute('stroke-dasharray'));
    const dashOffset = Number(ringFill.getAttribute('stroke-dashoffset'));
    assert.ok(Math.abs(dashArray - expectedRingC) < 0.02, `SVG ring circumference must match 2*pi*5 (${expectedRingC.toFixed(2)}), got ${dashArray}`);
    assert.ok(Math.abs(dashOffset - expectedRingC * (1 - 0.46)) < 0.25, 'SVG ring stroke-dashoffset must reflect 46% usage');

    // Open context popover
    chips[1].dispatchEvent('click');
    await bridge.sync();
    const xCard = sr.getElementById('context-card');
    assert.equal(xCard.hidden, false, 'Clicking context pill must open context popover');
    assert.equal(xCard.querySelector('.ctx-t').textContent, '上下文');
    assert.equal(sr.getElementById('context-summary').textContent, '46%');
    assert.equal(sr.getElementById('context-tokens').textContent, '238.1k / 512k');
    assert.equal(sr.getElementById('context-fill').style.width, '46.0%');

    // C3: subagent usage row visible below progress bar (nothing added to bottom bar)
    const subRow = xCard.querySelector('[data-ag-pulse-subagents="1"]');
    assert.equal(subRow.hidden, false);
    assert.equal(subRow.textContent, '主会话 1.2M · 子代理(6) 440k');

    // Single progress bar ONLY: zero 3-segment split, zero legend, zero vial canvas
    assert.equal(xCard.querySelectorAll('#context-track > *').length, 1, 'Context track must contain strictly 1 single progress fill');
    assert.equal(xCard.querySelector('canvas'), null, 'Context popover must contain 0 vial canvases');
    assert.equal(xCard.querySelector('.pv-leg'), null, 'Context popover must contain 0 3-segment legends');

    // C1 + C2: Quota header + cache hit + remaining wording + low quota warn attr
    assert.equal(xCard.querySelector('.q-t').textContent, '5 小时额度');
    const cacheEl = xCard.querySelector('[data-ag-pulse-cache="1"]');
    assert.equal(cacheEl.hidden, false);
    assert.equal(cacheEl.textContent, '缓存命中 90.1%');
    const qItems = xCard.querySelectorAll('[data-ag-pulse-qgroup]');
    assert.equal(qItems.length, 2);
    assert.equal(qItems[0].querySelector('.q-n').textContent, 'Gemini');
    assert.ok(qItems[0].querySelector('.q-m').textContent.includes('剩 82% · 1 小时 48 分后重置'));
    assert.equal(qItems[0].querySelector('[data-ag-pulse-quota-fill]').style.width, '82%');
    assert.equal(qItems[0].hasAttribute('data-quota-low'), false);
    assert.equal(qItems[0].querySelector('[data-ag-pulse-weekly="1"]').textContent, '本周剩 64%');
    assert.equal(qItems[1].querySelector('.q-n').textContent, 'Claude / GPT');
    assert.equal(qItems[1].getAttribute('data-quota-low'), '1', '10% remaining (<= 15%) must stamp data-quota-low="1"');
    assert.equal(qItems[1].querySelector('[data-ag-pulse-weekly="1"]'), null);

    // Switch to English to verify exact C1 & C3 English strings
    env.html.setAttribute('data-ag-cs-lang', 'en');
    await bridge.sync();
    assert.equal(xCard.querySelector('[data-ag-pulse-subagents="1"]').textContent, 'Main 1.2M · Subagents(6) 440k');
    assert.ok(xCard.querySelectorAll('[data-ag-pulse-qgroup]')[0].querySelector('.q-m').textContent.includes('82% left · resets in 1h 48m'));
    assert.equal(xCard.querySelectorAll('[data-ag-pulse-qgroup]')[0].querySelector('[data-ag-pulse-weekly="1"]').textContent, 'Weekly 64% left');
    env.html.setAttribute('data-ag-cs-lang', 'zh-CN');

    // /compact full-width button hidden below 80%, top-row icon button always clickable; refresh icon triggers sync()
    const cmpBtn = xCard.querySelector('.pv-cmp');
    const cmpIcoBtn = xCard.querySelector('.ctx-cmp-ico');
    const refIcoBtn = xCard.querySelector('.ctx-ref-ico');
    assert.ok(cmpIcoBtn && refIcoBtn, 'Context popover top row must render left compact and right refresh icon buttons');
    assert.equal(cmpIcoBtn.hasAttribute('data-hot'), false, 'Compact icon button must not be highlighted below 80%');
    assert.equal(cmpBtn.hidden, true, 'Full-width /compact button must stay hidden below 80%');
    for (const a of ALL_NO_TR_ATTRS) {
      assert.equal(cmpBtn.hasAttribute(a), true, `/compact button must carry anti-translation attr ${a}`);
    }
    cmpIcoBtn.dispatchEvent('click');
    assert.equal(env.editor.value, '/compact', 'Top-row compact icon button must insert /compact even below 80%');
    assert.equal(env.getClipboard(), '/compact', 'Top-row compact icon button must copy /compact to clipboard');
    env.editor.value = '';

    // Refresh icon button calls sync() immediately
    let refreshHits = 0;
    const prevCall = env.win.__agPrismMetricsCall;
    env.win.__agPrismMetricsCall = (raw) => { refreshHits += 1; prevCall(raw); };
    refIcoBtn.dispatchEvent('click');
    await new Promise((r) => setTimeout(r, 15));
    assert.ok(refreshHits >= 1, 'Top-row refresh icon button must trigger metrics sync immediately');
    env.win.__agPrismMetricsCall = prevCall;

    // Drop cacheHitRate, speed & subagents, raise context to 84%
    snap = {
      ...snap,
      speed: {
        tps: null, latestTps: null, ttftSeconds: 0.42, cacheHitRate: null,
        taskUsage: { subagents: 0, own: { totalTokens: 430080 } },
        context: { usedTokens: 430080, maxTokens: 512000, usedFraction: 0.84, model: 'Gemini 4 Neon' },
      },
    };
    await tel.refresh();
    await bridge.sync();
    assert.equal(subRow.hidden, true, 'Subagent row must hide when subagents === 0');
    assert.equal(cacheEl.hidden, true, 'Cache hit text must hide when cacheHitRate is missing');
    assert.equal(sr.getElementById('tps').textContent, '—', 'Missing speed must display em-dash');
    assert.equal(sr.querySelector('[data-card="speed"] .speed-unit').hidden, true, 'Unit suffix must hide when speed is missing');
    assert.equal(cmpIcoBtn.getAttribute('data-hot'), '1', 'Top-row compact icon button must highlight at >= 80%');
    assert.equal(cmpBtn.hidden, false, 'Full-width /compact button must appear at >= 80%');
    const cardKids = [...xCard.children];
    assert.ok(
      cardKids.indexOf(sr.getElementById('context-track')) < cardKids.indexOf(cmpBtn) &&
        cardKids.indexOf(cmpBtn) < cardKids.indexOf(xCard.querySelector('.ctx-s')),
      'Full-width /compact button must sit below progress bar and above quota divider'
    );
    cmpBtn.dispatchEvent('click');
    assert.equal(env.editor.value, '/compact', '/compact click must insert /compact into composer editor');
    assert.equal(env.getClipboard(), '/compact', '/compact click must copy /compact to clipboard');

    // Open speed popover: centered latest-turn header + dl with average speed, TTFT, and optional reasoning effort
    snap = {
      ...snap,
      speed: { ...snap.speed, tps: 74.0, latestTps: 61.1, ttftSeconds: 0.42 },
    };
    await tel.refresh();
    chips[0].dispatchEvent('click');
    await bridge.sync();
    const sCard = sr.getElementById('speed-card');
    assert.equal(sCard.hidden, false, 'Clicking speed must open speed popover');
    assert.equal(xCard.hidden, true, 'Opening speed popover must close context popover');
    assert.equal(sr.getElementById('latest-rate').textContent, '61.1');
    assert.equal(sCard.querySelector('.spd-lat').textContent, '最近一轮');
    assert.equal(sr.getElementById('speed-model').textContent, 'Gemini 4 Neon');
    assert.equal(sr.getElementById('avg-rate').textContent, '74.0 tok/s');
    assert.equal(sr.getElementById('ttft').textContent, '0.42s');
    assert.equal(sr.getElementById('speed-effort').hidden, true, 'Effort row must hide when model trigger has no effort label');

    const trig = env.doc.createElement('button');
    trig.setAttribute('data-testid', 'model-selector-trigger');
    const effTag = env.doc.createElement('span');
    effTag.setAttribute('data-ces-eff-label', '超高');
    trig.appendChild(effTag);
    env.footer.appendChild(trig);
    await bridge.sync();
    assert.equal(sr.getElementById('speed-effort').hidden, false, 'Effort row must show when model trigger carries data-ces-eff-label');
    assert.equal(sr.getElementById('speed-effort').textContent, '超高');

    // A3 + 2b: Decoupled host toolbar tiers (main 5-tier footer data-t at 640/515/450/395/345) vs pulse bar tiers (data-ag-ui-tier at 450/345)
    env.resetFooterRectReads();
    env.triggerResize(680);
    assert.equal(env.footer.getAttribute('data-t'), '0', '680px: host toolbar full');
    assert.equal(barHost.getAttribute('data-ag-ui-tier'), '0', '680px: pulse bar full');

    env.triggerResize(560);
    assert.equal(env.footer.getAttribute('data-t'), '1', '560px (<640): host toolbar folds model label');
    assert.equal(barHost.getAttribute('data-ag-ui-tier'), '0', '560px (>=450): pulse bar keeps tok/s + pill');

    env.triggerResize(480);
    assert.equal(env.footer.getAttribute('data-t'), '1 2', '480px (<515): host toolbar folds permissions/side-question');
    assert.equal(barHost.getAttribute('data-ag-ui-tier'), '0', '480px (>=450): pulse bar keeps tok/s + pill');

    env.triggerResize(420);
    assert.equal(env.footer.getAttribute('data-t'), '1 2 3', '420px (<450): host toolbar reaches tier 3');
    assert.equal(barHost.getAttribute('data-ag-ui-tier'), '1', '420px (<450): pulse bar hides tok/s');

    env.triggerResize(370);
    assert.equal(env.footer.getAttribute('data-t'), '1 2 3 4', '370px (<395): host toolbar reaches tier 4');
    assert.equal(barHost.getAttribute('data-ag-ui-tier'), '1', '370px (>=345): pulse bar keeps context %');

    env.triggerResize(330);
    assert.equal(env.footer.getAttribute('data-t'), '1 2 3 4 5', '330px (<345): host toolbar reaches tier 5 for gap tightening');
    assert.equal(barHost.getAttribute('data-ag-ui-tier'), '1 2', '330px (<345): pulse bar collapses context pill to ring-only');

    // Hysteresis +12px: 350 stays Tier 2, 360 restores Tier 1, 470 restores Tier 0
    env.triggerResize(350);
    assert.equal(barHost.getAttribute('data-ag-ui-tier'), '1 2', 'Hysteresis prevents jitter at 350px');
    env.triggerResize(360);
    assert.equal(barHost.getAttribute('data-ag-ui-tier'), '1', 'Widening past 357px restores bar Tier 1');
    env.triggerResize(470);
    assert.equal(barHost.getAttribute('data-ag-ui-tier'), '0', 'Widening past 462px restores bar Tier 0');
    assert.equal(env.footer.getAttribute('data-t'), '1 2', 'Footer restores to data-t="1 2" at 470px (450+12=462)');
    env.triggerResize(530);
    assert.equal(env.footer.getAttribute('data-t'), '1', 'Widening past 527px restores footer Tier 1');
    env.triggerResize(660);
    assert.equal(env.footer.getAttribute('data-t'), '0', 'Widening past 652px restores footer Tier 0');
    assert.equal(env.getFooterRectReads(), 0, 'ResizeObserver path must perform 0 getBoundingClientRect reflows');

    // B1: Rapid window.resize storm coalesces to strictly 1 rAF & 1 rect read, then 0 rAF when idle/blurred
    env.resetFooterRectReads();
    env.resetRafCalls();
    env.setFooterWidth(400);
    for (let i = 0; i < 20; i++) env.win.dispatch('resize');
    assert.equal(env.getRafCalls(), 1, '20 rapid window.resize events must coalesce into strictly 1 single-shot rAF');
    assert.equal(env.getFooterRectReads(), 0, 'No sync layout read before coalesced rAF fires');
    env.flushRafs();
    assert.equal(env.getFooterRectReads(), 1, 'Coalesced rAF performs strictly 1 getBoundingClientRect read');
    assert.equal(barHost.getAttribute('data-ag-ui-tier'), '1');
    assert.equal(env.getPendingRafCount(), 0, 'Idle bar must NOT re-arm a rAF loop');

    env.resetRafCalls();
    assert.equal(bridge.getDebugState().rafActive, false);
    env.html.setAttribute('data-ag-cs-win-blur', '1');
    env.win.dispatch('blur');
    assert.equal(tel.getState().pollSuspended, true, 'Telemetry poll must suspend on blur');
    assert.equal(bridge.getDebugState().pollSuspended, true, 'Bridge poll must suspend on blur');
    assert.equal(env.getRafCalls(), 0, 'Blurred composer bar schedules 0 rAF calls');
  } finally {
    bridge.destroy();
    tel.destroy();
  }
});

test('B3 + B8: LEGACY_RETIRED_CLEANUP scopes short .pv-* selectors to pulse shadowRoots only (sparing document .pv-btn), and REMOVE_EXPRESSION cleans data-pv-crit & --pv-pct', () => {
  assert.ok(cdp.LEGACY_RETIRED_CLEANUP.deleteGlobals.includes('__agVialCore'));
  assert.equal(cdp.LEGACY_RETIRED_CLEANUP.selectors.includes('.pv-btn'), false, 'Document selectors must NOT match short .pv-btn class');
  assert.equal(cdp.LEGACY_RETIRED_CLEANUP.selectors.includes('.pv-rail'), false, 'Document selectors must NOT match short .pv-rail class');
  assert.ok(cdp.LEGACY_RETIRED_CLEANUP.shadowSelectors.includes('canvas[data-vial-canvas="true"]'));
  assert.ok(cdp.LEGACY_RETIRED_CLEANUP.shadowSelectors.includes('.pv-btn'));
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
    host.setAttribute('data-pv-crit', '1');
    host.setAttribute('data-ag-ui-tier', '1');
    host.style.setProperty('--pv-pct', '88.0%');
    const sr = host.attachShadow();
    const canvas = env.doc.createElement('canvas');
    canvas.setAttribute('data-vial-canvas', 'true');
    canvas.width = 64;
    canvas.height = 128;
    canvas.getContext = () => ({ getExtension: () => ({ loseContext() { loseCalls += 1; } }) });
    const rail = env.doc.createElement('div');
    rail.className = 'pv-rail';
    const shBtn = env.doc.createElement('button');
    shBtn.className = 'pv-btn';
    sr.appendChild(canvas);
    sr.appendChild(rail);
    sr.appendChild(shBtn);
    env.conv.appendChild(host);

    // Unrelated host/extension document button with short class .pv-btn and generic data-t must be SPARED
    const docPvBtn = env.doc.createElement('button');
    docPvBtn.className = 'pv-btn';
    docPvBtn.id = 'unrelated-host-pv-btn';
    docPvBtn.setAttribute('data-t', 'host-owned');
    env.body.appendChild(docPvBtn);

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
    } else {
      vm.runInNewContext(cdp.PERIODIC_PICKER_REMOVE_EXPRESSION, sandbox);
    }
    assert.equal('__agVialCore' in sandbox, false, `${mode}: must delete __agVialCore global`);
    assert.equal(sr.querySelector('canvas[data-vial-canvas="true"]'), null, `${mode}: must remove shadow vial canvas`);
    assert.equal(sr.querySelector('.pv-rail'), null, `${mode}: must remove retired .pv-rail in shadowRoot`);
    assert.equal(sr.querySelector('.pv-btn'), null, `${mode}: must remove retired .pv-btn in shadowRoot`);
    assert.ok(env.doc.getElementById('unrelated-host-pv-btn'), `${mode}: must NEVER delete document-level .pv-btn outside pulse shadowRoot`);
    assert.equal(canvas.width, 0, `${mode}: must shrink retired canvas width to 0`);
    assert.equal(host.hasAttribute('data-pv-mode'), false, `${mode}: must remove retired data-pv-mode`);
    assert.equal(card.hasAttribute('data-ag-cs-prism-box'), false, `${mode}: must remove dead data-ag-cs-prism-box`);
    assert.equal(card.hasAttribute('data-ag-cs-prism-mirror'), false, `${mode}: must remove dead data-ag-cs-prism-mirror`);
    if (mode === 'uninstall') {
      assert.equal(host.hasAttribute('data-pv-crit'), false, 'REMOVE_EXPRESSION must clean data-pv-crit');
      assert.equal(host.hasAttribute('data-ag-ui-tier'), false, 'REMOVE_EXPRESSION must clean data-ag-ui-tier');
      assert.equal(host.style.getPropertyValue('--pv-pct'), '', 'REMOVE_EXPRESSION must clean inline --pv-pct');
      assert.equal(docPvBtn.getAttribute('data-t'), 'host-owned', 'REMOVE_EXPRESSION must NOT strip generic data-t from unrelated host nodes');
    }
  };

  runScenario('refresh');
  runScenario('uninstall');
  assert.equal(loseCalls, 2, 'Both refresh and uninstall must invoke WEBGL_lose_context on retired shadow vial canvas');
});

test(
  'Chromium computed styles verify Direction A dark/light tokens, M3 transparent-base gradient, C1 248px quota wrap, C2 warn/crit colors, A3 narrow collapse, and B1 external inline-widget.cjs speed/context non-duplication on BOTH CSS paths',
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
    const inlineWidgetRaw = fs.readFileSync(path.join(ROOT, 'vendor', 'pulse-dashboard', 'compat', 'inline-widget.cjs'), 'utf8');
    const iwCssMatch = inlineWidgetRaw.match(/setMarkup\(root,`<style>\$\{theme\.shadowCss\(\)\}([\s\S]*?)<\/style>/);
    assert.ok(iwCssMatch, 'Must locate real inline-widget.cjs shadow stylesheet');
    const realInlineWidgetCss = `:host{--pulse-scheme:dark;--pulse-card:#1a1a1f;--pulse-border:rgba(255,255,255,.1);--pulse-separator:rgba(255,255,255,.08);--pulse-foreground:#f0f0f0;--pulse-muted:#888;--pulse-accent:#6ea0f7;--pulse-emphasis:#6ea0f7;--pulse-track:rgba(255,255,255,.08);--pulse-control:rgba(255,255,255,.06);--pulse-hover:rgba(255,255,255,.08);--pulse-shadow:rgba(0,0,0,.4);--pulse-background:#111;--pulse-warning:#e2a336;--pulse-danger:#e06c65;--pulse-label:#ccc;}` + iwCssMatch[1];

    const evalScript = `(async () => {
      ${buildDisableTransitionsHelper('disableTransitions')}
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
      footer.appendChild(document.createElement('div'));
      footer.appendChild(document.createElement('div'));
      card.appendChild(footer);
      box.appendChild(card);
      conv.appendChild(box);
      document.body.appendChild(conv);

      const now = Date.now();
      let snap = {
        connection: 'live',
        speed: {
          tps: 71.9, latestTps: 71.9, ttftSeconds: 0.42, cacheHitRate: 0.901,
          taskUsage: { subagents: 6, own: { totalTokens: 1180000 }, delegated: { totalTokens: 440000 }, total: { totalTokens: 1620000 } },
          context: { usedTokens: 238100, maxTokens: 512000, usedFraction: 0.46, model: 'Gemini 4 Neon' },
        },
        groups: [
          {
            id: 'gemini-pool', name: 'Gemini',
            windows: {
              '5h': { available: true, remaining: 0.82, resetAt: now + (1 * 3600 + 48 * 60) * 1000 },
              weekly: { available: true, remaining: 0.64, resetAt: now + 4 * 86400 * 1000 },
            },
          },
          {
            id: 'claude-pool', name: 'Claude / GPT',
            windows: {
              '5h': { available: true, remaining: 0.10, resetAt: now + (3 * 3600 + 12 * 60) * 1000 },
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
      disableTransitions(document, sr);
      const sChip = sr.querySelector('[data-card="speed"]');
      const xChip = sr.querySelector('[data-card="context"]');
      xChip.click();
      await new Promise((r) => setTimeout(r, 30));
      await bInst.sync();

      const readTheme = () => {
        disableTransitions(document, sr);
        const xCard = sr.getElementById('context-card');
        const sCard = sr.getElementById('speed-card');
        const track = sr.getElementById('context-track');
        const fill = sr.getElementById('context-fill');
        const ring = sr.getElementById('context-ring');
        const ringFill = sr.querySelector('.ag-ring-fill');
        const pillPct = sr.getElementById('context-percent');
        const ctxPct = sr.getElementById('context-summary');
        const ctxHead = xCard.querySelector('.ctx-h');
        const cmpIco = xCard.querySelector('.ctx-cmp-ico');
        const refIco = xCard.querySelector('.ctx-ref-ico');
        const ctxSubline = xCard.querySelector('.ctx-subline');
        const ctxTok = sr.getElementById('context-tokens');
        const subRow = sr.querySelector('[data-ag-pulse-subagents="1"]');
        const qTitle = xCard.querySelector('.q-t');
        const qCache = xCard.querySelector('.q-c');
        const cmpBtn = xCard.querySelector('.pv-cmp');
        const spdHead = sCard.querySelector('.spd-h');
        const spdBig = sCard.querySelector('.spd-big');
        const spdSub = sCard.querySelector('.spd-sub');
        const qRows = sr.querySelectorAll('[data-ag-pulse-qgroup]');
        const cs = (el) => getComputedStyle(el);
        return {
          barButtons: sr.querySelectorAll('.bar button').length,
          speedColor: cs(sChip).color,
          speedTransitionDuration: cs(sChip).transitionDuration,
          speedFontSize: cs(sChip).fontSize,
          speedNum: cs(sChip).fontVariantNumeric,
          pillHeight: cs(xChip).height,
          pillRadius: cs(xChip).borderRadius,
          pillPaddingLeft: cs(xChip).paddingLeft,
          pillPaddingRight: cs(xChip).paddingRight,
          pillBorder: cs(xChip).borderTopWidth,
          pillFontSize: cs(xChip).fontSize,
          pillFontWeight: cs(xChip).fontWeight,
          pillFontFamily: cs(xChip).fontFamily,
          pillPctColor: cs(pillPct).color,
          ringWidth: cs(ring).width,
          ringHeight: cs(ring).height,
          ringFillStroke: cs(ringFill).stroke,
          ringStrokeWidth: cs(ringFill).strokeWidth,
          cardWidth: cs(xCard).width,
          cardBg: cs(xCard).backgroundColor,
          cardRadius: cs(xCard).borderRadius,
          cardPaddingTop: cs(xCard).paddingTop,
          cardPaddingLeft: cs(xCard).paddingLeft,
          cardPaddingBottom: cs(xCard).paddingBottom,
          cardGap: cs(xCard).rowGap,
          cardShadow: cs(xCard).boxShadow,
          cardBgImage: cs(xCard).backgroundImage,
          ctxHeadDisplay: cs(ctxHead).display,
          ctxHeadCols: cs(ctxHead).gridTemplateColumns,
          cmpIcoWidth: cs(cmpIco).width,
          cmpIcoHeight: cs(cmpIco).height,
          cmpIcoRadius: cs(cmpIco).borderRadius,
          cmpIcoColor: cs(cmpIco).color,
          cmpIcoBg: cs(cmpIco).backgroundColor,
          refIcoWidth: cs(refIco).width,
          ctxPctFontSize: cs(ctxPct).fontSize,
          ctxPctFontWeight: cs(ctxPct).fontWeight,
          ctxPctColor: cs(ctxPct).color,
          ctxSublineFontSize: cs(ctxSubline).fontSize,
          ctxTokensFontSize: cs(ctxTok).fontSize,
          trackHeight: cs(track).height,
          trackRadius: cs(track).borderRadius,
          fillBg: cs(fill).backgroundColor,
          fillBgImage: cs(fill).backgroundImage,
          fillShadow: cs(fill).boxShadow,
          subFontSize: cs(subRow).fontSize,
          subColor: cs(subRow).color,
          subTextAlign: cs(subRow).textAlign,
          qTitleFontSize: cs(qTitle).fontSize,
          qTitleFontWeight: cs(qTitle).fontWeight,
          qTitleColor: cs(qTitle).color,
          qCacheFontSize: cs(qCache).fontSize,
          qCacheColor: cs(qCache).color,
          qRowFontSize: cs(qRows[0].querySelector('.q-rh')).fontSize,
          qNameFontWeight: cs(qRows[0].querySelector('.q-n')).fontWeight,
          qItemGap: cs(qRows[0]).rowGap,
          qBarHeight: cs(qRows[0].querySelector('.q-b')).height,
          qNormFillBg: cs(qRows[0].querySelector('.q-f')).backgroundColor,
          qNormMetaColor: cs(qRows[0].querySelector('.q-m')).color,
          qLowFillBg: cs(qRows[1].querySelector('.q-f')).backgroundColor,
          qLowMetaColor: cs(qRows[1].querySelector('.q-m')).color,
          qLowRowScrollW: qRows[1].querySelector('.q-rh').scrollWidth,
          qLowRowClientW: qRows[1].querySelector('.q-rh').clientWidth,
          qLowMetaScrollW: qRows[1].querySelector('.q-m').scrollWidth,
          qLowMetaClientW: qRows[1].querySelector('.q-m').clientWidth,
          qLowMetaFontSize: cs(qRows[1].querySelector('.q-m')).fontSize,
          qLowMetaOverflow: cs(qRows[1].querySelector('.q-m')).textOverflow,
          qLowNameTop: Math.round(qRows[1].querySelector('.q-n').getBoundingClientRect().top),
          qLowMetaTop: Math.round(qRows[1].querySelector('.q-m').getBoundingClientRect().top),
          qWeeklyFontSize: cs(qRows[0].querySelector('.q-w')).fontSize,
          cmpHeight: cs(cmpBtn).height,
          cmpRadius: cs(cmpBtn).borderRadius,
          cmpFontSize: cs(cmpBtn).fontSize,
          cmpFontWeight: cs(cmpBtn).fontWeight,
          cmpColor: cs(cmpBtn).color,
          cmpBg: cs(cmpBtn).backgroundColor,
          spdHeadDisplay: cs(spdHead).display,
          spdHeadButtons: spdHead.querySelectorAll('button').length,
          spdBigFontSize: cs(spdBig).fontSize,
          spdBigFontWeight: cs(spdBig).fontWeight,
          spdSubFontSize: cs(spdSub).fontSize,
          speedDlFontSize: cs(sCard.querySelector('dl')).fontSize,
        };
      };

      const dark = readTheme();

      // C2: Warn state (82%) in dark
      snap = { ...snap, speed: { ...snap.speed, context: { ...snap.speed.context, usedTokens: 419840, usedFraction: 0.82 } } };
      await window.__agPrismTelemetry.refresh();
      await bInst.sync();
      const darkWarn = readTheme();

      // C2: Critical state (88%) in dark
      snap = { ...snap, speed: { ...snap.speed, context: { ...snap.speed.context, usedTokens: 450560, usedFraction: 0.88 } } };
      await window.__agPrismTelemetry.refresh();
      await bInst.sync();
      const darkCrit = readTheme();

      // Switch to Light theme (check normal, warn, crit)
      document.documentElement.setAttribute('data-ag-cs-theme', 'light');
      document.documentElement.setAttribute('data-ag-cs-palette', 'warm');
      snap = { ...snap, speed: { ...snap.speed, context: { ...snap.speed.context, usedTokens: 238100, usedFraction: 0.46 } } };
      await window.__agPrismTelemetry.refresh();
      await bInst.sync();
      const light = readTheme();

      snap = { ...snap, speed: { ...snap.speed, context: { ...snap.speed.context, usedTokens: 419840, usedFraction: 0.82 } } };
      await window.__agPrismTelemetry.refresh();
      await bInst.sync();
      const lightWarn = readTheme();

      snap = { ...snap, speed: { ...snap.speed, context: { ...snap.speed.context, usedTokens: 450560, usedFraction: 0.88 } } };
      await window.__agPrismTelemetry.refresh();
      await bInst.sync();
      const lightCrit = readTheme();

      // A3: Narrow 2-tier pulse bar collapse via data-ag-ui-tier
      host.setAttribute('data-ag-ui-tier', '1');
      const tier1SpeedDisplay = getComputedStyle(sChip).display;
      const tier1PctDisplay = getComputedStyle(sr.getElementById('context-percent')).display;
      host.setAttribute('data-ag-ui-tier', '1 2');
      const tier2PillWidth = getComputedStyle(xChip).width;
      const tier2PillMinWidth = getComputedStyle(xChip).minWidth;
      const tier2PillHeight = getComputedStyle(xChip).height;
      const tier2PctDisplay = getComputedStyle(sr.getElementById('context-percent')).display;

      // B1 + M3 + C1: External Pulse Dashboard (REAL inline-widget.cjs CSS + DOM) non-duplication check on BOTH CSS paths
      bInst.destroy();
      window.__agPrismTelemetry.destroy();
      document.documentElement.setAttribute('data-ag-cs-theme', 'dark');
      const extTrig = document.createElement('button');
      extTrig.setAttribute('data-testid', 'model-selector-trigger');
      extTrig.setAttribute('data-ces-eff-label', '超高');
      footer.appendChild(extTrig);

      const extSnap = {
        ...snap,
        speed: {
          ...snap.speed,
          tps: 74.0,
          latestTps: 61.1,
          ttftSeconds: 0.42,
          context: { usedTokens: 238100, maxTokens: 512000, usedFraction: 0.46, model: 'Gemini 4 Neon' },
        },
      };
      window.agPulseHost = { getMetrics: async () => extSnap };

      const runExternalHostPath = async (withFallbackCss) => {
        const savedTel = window.__agPrismTelemetry;
        if (!withFallbackCss) window.__agPrismTelemetry = undefined;
        const extHost = document.createElement('div');
        extHost.setAttribute('data-ag-pulse-bar', 'true');
        extHost.setAttribute('data-scope', 'main');
        const extSr = extHost.attachShadow({ mode: 'open' });
        const extStyle = document.createElement('style');
        extStyle.textContent = ${JSON.stringify(realInlineWidgetCss)};
        extSr.appendChild(extStyle);

        // Real inline-widget.cjs bar + context-card + speed-card DOM structure
        const extBar = document.createElement('div');
        extBar.className = 'bar';
        const extSpd = document.createElement('button');
        extSpd.className = 'chip';
        extSpd.setAttribute('data-card', 'speed');
        const catSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        catSvg.setAttribute('class', 'cat-badge');
        const extTps = document.createElement('strong');
        extTps.id = 'tps';
        extTps.textContent = '74.0';
        const extUnit = document.createElement('span');
        extUnit.textContent = 'tok/s';
        extSpd.append(catSvg, extTps, extUnit);
        const extCtx = document.createElement('button');
        extCtx.className = 'chip';
        extCtx.setAttribute('data-card', 'context');
        const extRing = document.createElement('span');
        extRing.id = 'context-ring';
        extRing.className = 'context-ring';
        const extPct = document.createElement('strong');
        extPct.id = 'context-percent';
        extPct.textContent = '46%';
        extCtx.append(extRing, extPct);
        extBar.append(extSpd, extCtx);
        extSr.appendChild(extBar);

        const extSpdCard = document.createElement('section');
        extSpdCard.id = 'speed-card';
        extSpdCard.className = 'card';
        const spdHero = document.createElement('div');
        spdHero.className = 'heading speed-hero';
        const spdHeroMain = document.createElement('div');
        spdHeroMain.className = 'speed-hero-main';
        const spdHeroRate = document.createElement('div');
        spdHeroRate.className = 'speed-hero-rate';
        const lr = document.createElement('strong');
        lr.id = 'latest-rate';
        lr.textContent = '61.1';
        const lu = document.createElement('span');
        lu.id = 'latest-unit';
        lu.className = 'speed-unit';
        lu.textContent = 'tok/s';
        spdHeroRate.append(lr, lu);
        spdHeroMain.append(spdHeroRate);
        const trail = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        trail.id = 'speed-trail';
        trail.setAttribute('class', 'dashboard-speed-trail');
        const stToggle = document.createElement('div');
        stToggle.className = 'style-toggle';
        spdHero.append(spdHeroMain, trail, stToggle);
        const scopeNote = document.createElement('div');
        scopeNote.className = 'scope-note';
        scopeNote.textContent = 'Subagent stats';
        const statsDl = document.createElement('dl');
        statsDl.className = 'stats-grid speed-stats';
        const mkStat = (lbl, id, val, unitId, unitTxt) => {
          const cell = document.createElement('div');
          const dt = document.createElement('dt');
          dt.textContent = lbl;
          const dd = document.createElement('dd');
          const st = document.createElement('strong');
          st.id = id;
          st.textContent = val;
          const un = document.createElement('span');
          un.className = 'speed-unit';
          un.id = unitId;
          un.textContent = unitTxt;
          dd.append(st, un);
          cell.append(dt, dd);
          return cell;
        };
        const c1 = mkStat('Session avg', 'session-rate', '74.0', 'session-unit', ' tok/s');
        const c2 = mkStat('TTFT', 'ttft', '0.42s', 'ttft-unit', '');
        c2.id = 'ttft-cell';
        const c3 = mkStat('Peak', 'peak-rate', '99.2', 'peak-unit', ' tok/s');
        statsDl.append(c1, c2, c3);
        const spdMeta = document.createElement('div');
        spdMeta.className = 'speed-meta';
        spdMeta.id = 'speed-meta';
        spdMeta.textContent = '12.4s · 918 tok';
        const spdFoot = document.createElement('div');
        spdFoot.className = 'speed-foot';
        spdFoot.id = 'speed-foot';
        spdFoot.textContent = '4 samples';
        extSpdCard.append(spdHero, scopeNote, statsDl, spdMeta, spdFoot);
        extSr.appendChild(extSpdCard);

        const extCard = document.createElement('section');
        extCard.id = 'context-card';
        extCard.className = 'card context-card';
        const hero = document.createElement('div');
        hero.className = 'heading context-hero';
        const heroRow = document.createElement('div');
        heroRow.className = 'context-hero-row';
        const trk = document.createElement('div');
        trk.id = 'context-track';
        trk.className = 'track';
        const fl = document.createElement('i');
        fl.id = 'context-fill';
        trk.appendChild(fl);
        const qbh = document.createElement('div');
        qbh.className = 'quota-bar-head';
        const qd = document.createElement('div');
        qd.className = 'quota-details';
        const fSec = document.createElement('section');
        fSec.id = 'five-quota-section';
        const wSec = document.createElement('section');
        wSec.id = 'week-quota-section';
        qd.append(fSec, wSec);
        const sib = document.createElement('div');
        sib.id = 'quota-siblings';
        extCard.append(hero, heroRow, trk, qbh, qd, sib);
        extSr.appendChild(extCard);
        footer.appendChild(extHost);

        const extBridge = window.__agCsPulseVialBridge.mountPulseVialBridge({ win: window, doc: document, autoPoll: false, allowMultiple: true });
        await extBridge.sync();
        disableTransitions(document, extSr);

        const injSpdH = extSpdCard.querySelector('.spd-h');
        const injSpdDl = extSpdCard.querySelector('dl.spd-dl');
        const qLowRow = extCard.querySelectorAll('[data-ag-pulse-qgroup]')[1];
        const qLowM = qLowRow.querySelector('.q-m');
        const qLowN = qLowRow.querySelector('.q-n');
        const res = {
          nativeHeroDisplay: getComputedStyle(hero).display,
          nativeHeroRowDisplay: getComputedStyle(heroRow).display,
          nativeQuotaHeadDisplay: getComputedStyle(qbh).display,
          nativeQuotaDetailsDisplay: getComputedStyle(qd).display,
          nativeCatBadgeDisplay: getComputedStyle(catSvg).display,
          injectedHeadDisplay: getComputedStyle(extCard.querySelector('.ctx-h')).display,
          trackDisplay: getComputedStyle(trk).display,
          injectedSubDisplay: getComputedStyle(extCard.querySelector('.ctx-sub')).display,
          injectedQuotaDisplay: getComputedStyle(extCard.querySelector('.q-sec')).display,
          extCardWidth: getComputedStyle(extCard).width,
          extFillBg: getComputedStyle(fl).backgroundColor,
          extFillBgImage: getComputedStyle(fl).backgroundImage,
          extFillShadow: getComputedStyle(fl).boxShadow,
          extQLowMetaScrollW: qLowM.scrollWidth,
          extQLowMetaClientW: qLowM.clientWidth,
          extQLowMetaFontSize: getComputedStyle(qLowM).fontSize,
          extQLowMetaOverflow: getComputedStyle(qLowM).textOverflow,
          extQLowNameTop: Math.round(qLowN.getBoundingClientRect().top),
          extQLowMetaTop: Math.round(qLowM.getBoundingClientRect().top),
          // B1 speed card checks
          extSpdCardWidth: getComputedStyle(extSpdCard).width,
          legacySpdHeroDisplay: getComputedStyle(spdHero).display,
          legacyScopeNoteDisplay: getComputedStyle(scopeNote).display,
          legacyStatsGridDisplay: getComputedStyle(statsDl).display,
          legacySpdMetaDisplay: getComputedStyle(spdMeta).display,
          legacySpdFootDisplay: getComputedStyle(spdFoot).display,
          legacySessionRateRectW: Math.round(extSr.getElementById('session-rate').getBoundingClientRect().width),
          legacyPeakRateRectW: Math.round(extSr.getElementById('peak-rate').getBoundingClientRect().width),
          hostNodesIntact: Boolean(
            extSr.getElementById('session-rate') &&
            extSr.getElementById('ttft') &&
            extSr.getElementById('peak-rate') &&
            extSr.getElementById('speed-meta') &&
            extSr.getElementById('speed-foot')
          ),
          visibleSpeedChildren: [...extSpdCard.children].filter((c) => getComputedStyle(c).display !== 'none').map((c) => c.className),
          injSpdHDisplay: getComputedStyle(injSpdH).display,
          injSpdDlDisplay: getComputedStyle(injSpdDl).display,
          injSpdDlCols: getComputedStyle(injSpdDl).gridTemplateColumns.split(' ').length,
          injSpdRateText: extSpdCard.querySelector('.spd-rate')?.textContent,
          injSpdAvgText: injSpdDl.querySelector('.spd-avg')?.textContent,
          injSpdTtftText: injSpdDl.querySelector('.spd-ttft')?.textContent,
          injSpdEffText: injSpdDl.querySelector('.spd-eff')?.textContent,
        };
        extBridge.destroy();
        extHost.remove();
        window.__agPrismTelemetry = savedTel;
        return res;
      };

      const extVis = await runExternalHostPath(true);
      const extVisBridgeOnly = await runExternalHostPath(false);

      return { dark, darkWarn, darkCrit, light, lightWarn, lightCrit, tier1SpeedDisplay, tier1PctDisplay, tier2PillWidth, tier2PillMinWidth, tier2PillHeight, tier2PctDisplay, extVis, extVisBridgeOnly };
    })()`;

    const out = await runInHeadlessChromium(evalScript, CHROME_BIN);

    // M3 helper: verify transparent backgroundColor (not flattening gradient) + state-colored linear-gradient + soft glow
    const assertTransparentGradient = (th, expectedRgb, label) => {
      assert.equal(toAlpha(th.fillBg), 0, `${label}: #context-fill background-color must be transparent (alpha 0), got ${th.fillBg}`);
      assert.ok(th.fillBgImage.includes('linear-gradient('), `${label}: #context-fill must paint linear-gradient, got ${th.fillBgImage}`);
      const rgbToken = `rgb(${expectedRgb.join(', ')})`;
      assert.ok(
        th.fillBgImage.includes(rgbToken),
        `${label}: #context-fill gradient must carry state color ${rgbToken}, got ${th.fillBgImage}`
      );
      assert.notEqual(th.fillShadow, 'none', `${label}: #context-fill must preserve state-colored soft glow`);
    };

    // Dark normal assertions
    assert.equal(out.dark.barButtons, 2);
    assert.deepEqual(toRgb(out.dark.cardBg), [28, 28, 33]);
    assertTransparentGradient(out.dark, [110, 160, 247], 'Dark normal');
    assert.deepEqual(toRgb(out.dark.ctxPctColor), [110, 160, 247]);
    assert.deepEqual(toRgb(out.dark.ringFillStroke), [110, 160, 247]);
    assert.deepEqual(toRgb(out.dark.qNormFillBg), [161, 161, 170], 'Normal quota bar stays neutral --ag-ui-fg-secondary');
    assert.deepEqual(toRgb(out.dark.qLowFillBg), [226, 163, 54], 'Low quota (<=15%) bar uses dark --ag-ui-warn (#E2A336)');
    assert.deepEqual(toRgb(out.dark.qLowMetaColor), [226, 163, 54], 'Low quota (<=15%) right text uses dark --ag-ui-warn (#E2A336)');
    assert.deepEqual(toRgb(out.dark.speedColor), [142, 142, 151]);
    assert.equal(out.dark.speedTransitionDuration, '0s');
    assert.equal(out.dark.subFontSize, '11px');
    assert.deepEqual(toRgb(out.dark.subColor), [142, 142, 151]);

    // C1: Long quota row in 248px card wraps cleanly without ellipsis truncation or font shrinkage
    for (const [label, th] of [['dark', out.dark], ['light', out.light]]) {
      assert.ok(th.qLowMetaScrollW <= th.qLowMetaClientW, `${label}: long quota meta must not overflow horizontally (${th.qLowMetaScrollW} <= ${th.qLowMetaClientW})`);
      assert.ok(th.qLowRowScrollW <= th.qLowRowClientW, `${label}: long quota row must not overflow horizontally (${th.qLowRowScrollW} <= ${th.qLowRowClientW})`);
      assert.equal(th.qLowMetaFontSize, '12px', `${label}: long quota meta must keep 12px font size`);
      assert.notEqual(th.qLowMetaOverflow, 'ellipsis', `${label}: long quota meta must NOT truncate with ellipsis`);
      assert.ok(th.qLowMetaTop > th.qLowNameTop, `${label}: long quota meta must wrap onto line 2 below quota name (${th.qLowMetaTop} > ${th.qLowNameTop})`);
    }

    // C2 + M3: Dark warn (82%) & critical (88%)
    assert.deepEqual(toRgb(out.darkWarn.ringFillStroke), [226, 163, 54], 'Dark warn ring uses --ag-ui-warn (#E2A336)');
    assert.deepEqual(toRgb(out.darkWarn.pillPctColor), [226, 163, 54], 'Dark warn pill % uses --ag-ui-warn (#E2A336)');
    assert.deepEqual(toRgb(out.darkWarn.ctxPctColor), [226, 163, 54], 'Dark warn title % uses --ag-ui-warn (#E2A336)');
    assertTransparentGradient(out.darkWarn, [226, 163, 54], 'Dark warn');
    assert.deepEqual(toRgb(out.darkWarn.cmpIcoColor), [226, 163, 54], 'Dark warn compact icon uses --ag-ui-warn');
    assert.notEqual(out.darkWarn.cmpIcoBg, 'rgba(0, 0, 0, 0)', 'Dark warn compact icon gains 14% state tint bg');
    assert.deepEqual(toRgb(out.darkWarn.cmpColor), [226, 163, 54], 'Dark warn full-width compact button uses --ag-ui-warn');

    assert.deepEqual(toRgb(out.darkCrit.ringFillStroke), [224, 108, 101], 'Dark crit ring uses --ag-ui-danger (#E06C65)');
    assert.deepEqual(toRgb(out.darkCrit.pillPctColor), [224, 108, 101], 'Dark crit pill % uses --ag-ui-danger (#E06C65)');
    assert.deepEqual(toRgb(out.darkCrit.ctxPctColor), [224, 108, 101], 'Dark crit title % uses --ag-ui-danger (#E06C65)');
    assertTransparentGradient(out.darkCrit, [224, 108, 101], 'Dark crit');
    assert.deepEqual(toRgb(out.darkCrit.cmpIcoColor), [224, 108, 101], 'Dark crit compact icon uses --ag-ui-danger');
    assert.deepEqual(toRgb(out.darkCrit.cmpColor), [224, 108, 101], 'Dark crit full-width compact button uses --ag-ui-danger');

    // Light normal, warn & critical
    assert.deepEqual(toRgb(out.light.cardBg), [255, 255, 255]);
    assertTransparentGradient(out.light, [47, 107, 216], 'Light normal');
    assert.deepEqual(toRgb(out.light.ringFillStroke), [47, 107, 216]);
    assert.deepEqual(toRgb(out.light.qNormFillBg), [82, 82, 91]);
    assert.deepEqual(toRgb(out.light.qLowFillBg), [168, 98, 0], 'Light low quota (<=15%) bar uses --ag-ui-warn (#A86200)');
    assert.deepEqual(toRgb(out.light.qLowMetaColor), [168, 98, 0], 'Light low quota (<=15%) text uses --ag-ui-warn (#A86200)');
    assert.deepEqual(toRgb(out.light.speedColor), [107, 107, 116]);
    assert.equal(out.light.speedTransitionDuration, '0s');

    assert.deepEqual(toRgb(out.lightWarn.ringFillStroke), [168, 98, 0], 'Light warn ring uses --ag-ui-warn (#A86200)');
    assert.deepEqual(toRgb(out.lightWarn.pillPctColor), [168, 98, 0], 'Light warn pill % uses --ag-ui-warn (#A86200)');
    assert.deepEqual(toRgb(out.lightWarn.ctxPctColor), [168, 98, 0], 'Light warn title % uses --ag-ui-warn (#A86200)');
    assertTransparentGradient(out.lightWarn, [168, 98, 0], 'Light warn');

    assert.deepEqual(toRgb(out.lightCrit.ringFillStroke), [201, 59, 59], 'Light crit ring uses --ag-ui-danger (#C93B3B)');
    assert.deepEqual(toRgb(out.lightCrit.pillPctColor), [201, 59, 59], 'Light crit pill % uses --ag-ui-danger (#C93B3B)');
    assert.deepEqual(toRgb(out.lightCrit.ctxPctColor), [201, 59, 59], 'Light crit title % uses --ag-ui-danger (#C93B3B)');
    assertTransparentGradient(out.lightCrit, [201, 59, 59], 'Light crit');

    // Geometry, typography & zero-gradient/zero-monospace invariants
    for (const [label, th] of [['dark', out.dark], ['light', out.light]]) {
      assert.equal(th.pillHeight, '26px', `${label}: context pill height must be 26px`);
      assert.equal(th.pillRadius, '13px', `${label}: context pill radius must be 13px`);
      assert.equal(th.pillPaddingLeft, '6px', `${label}: context pill left padding must be 6px`);
      assert.equal(th.pillPaddingRight, '8px', `${label}: context pill right padding must be 8px`);
      assert.equal(th.pillBorder, '0px', `${label}: context pill must be borderless`);
      assert.equal(th.pillFontSize, '12px', `${label}: context pill font-size must be 12px (--ag-ui-fs-body)`);
      assert.equal(th.pillFontWeight, '500', `${label}: context pill font-weight must be 500`);
      assert.equal(th.speedFontSize, '11px', `${label}: speed font-size must be 11px (--ag-ui-fs-meta)`);
      assert.ok(th.speedNum.includes('tabular-nums'), `${label}: numbers must use tabular-nums`);
      assert.equal(/mono|jetbrains|cascadia/i.test(th.pillFontFamily), false, `${label}: composer bar must not use monospace font`);
      assert.ok(th.pillFontFamily.includes('Google Sans Flex'), `${label}: font-family must lead with Google Sans Flex`);
      assert.equal(th.ringWidth, '13px', `${label}: SVG ring width must be 13px`);
      assert.equal(th.ringHeight, '13px', `${label}: SVG ring height must be 13px`);
      assert.equal(th.ringStrokeWidth, '1.6px', `${label}: SVG ring stroke-width must be 1.6px`);
      assert.equal(th.cardWidth, '248px', `${label}: popover width must be 248px`);
      assert.equal(th.cardRadius, '16px', `${label}: popover radius must be 16px (--ag-ui-r-xl)`);
      assert.equal(th.cardPaddingTop, '8px', `${label}: popover top padding must be 8px`);
      assert.equal(th.cardPaddingLeft, '10px', `${label}: popover side padding must be 10px`);
      assert.equal(th.cardPaddingBottom, '10px', `${label}: popover bottom padding must be 10px`);
      assert.equal(th.cardGap, '8px', `${label}: popover gap must be 8px`);
      assert.ok(
        th.cardShadow.includes(label === 'dark' ? 'rgba(0, 0, 0, 0.5)' : 'rgba(0, 0, 0, 0.14)'),
        `${label}: popover must use --ag-ui-shadow-card, got ${th.cardShadow}`
      );
      assert.equal(th.cardBgImage, 'none', `${label}: popover must have zero gradient background-image`);
      assert.equal(th.ctxHeadDisplay, 'grid', `${label}: context top row must be a 3-column grid`);
      assert.equal(th.ctxHeadCols.split(' ').length, 3, `${label}: context top row must have 3 grid columns (24px 1fr 24px)`);
      assert.ok(th.ctxHeadCols.startsWith('24px ') && th.ctxHeadCols.endsWith(' 24px'), `${label}: context top row side columns must be 24px, got ${th.ctxHeadCols}`);
      assert.equal(th.cmpIcoWidth, '24px', `${label}: compact icon button width must be 24px`);
      assert.equal(th.cmpIcoHeight, '24px', `${label}: compact icon button height must be 24px`);
      assert.equal(th.cmpIcoRadius, '7px', `${label}: compact icon button radius must be 7px`);
      assert.equal(th.refIcoWidth, '24px', `${label}: refresh icon button width must be 24px`);
      assert.equal(th.ctxPctFontSize, '14px', `${label}: centered context percentage must be 14px`);
      assert.equal(th.ctxPctFontWeight, '550', `${label}: centered context percentage weight must be 550`);
      assert.equal(th.ctxSublineFontSize, '12px', `${label}: context subline must be 12px`);
      assert.equal(th.ctxTokensFontSize, '12px', `${label}: context tokens must be 12px (--ag-ui-fs-body)`);
      assert.equal(th.trackHeight, '8px', `${label}: context track height must be 8px`);
      assert.equal(th.trackRadius, '999px', `${label}: context track must be pill-rounded (999px)`);
      assert.ok(th.fillBgImage.includes('linear-gradient'), `${label}: context fill must use --mc linear gradient`);
      assert.notEqual(th.fillShadow, 'none', `${label}: context fill must carry soft glow`);
      assert.equal(th.subFontSize, '11px', `${label}: subagent row must be 11px (--ag-ui-fs-meta)`);
      assert.equal(th.subTextAlign, 'center', `${label}: subagent row must be centered`);
      assert.equal(th.qTitleFontSize, '11px', `${label}: quota section header must be 11px muted`);
      assert.equal(th.qTitleFontWeight, '400', `${label}: quota section header weight must be 400`);
      assert.deepEqual(toRgb(th.qTitleColor), toRgb(th.qCacheColor), `${label}: quota section title and cache hit must share muted color`);
      assert.equal(th.qCacheFontSize, '11px', `${label}: cache hit meta must be 11px (--ag-ui-fs-meta)`);
      assert.equal(th.qRowFontSize, '12px', `${label}: quota row must be 12px (--ag-ui-fs-body)`);
      assert.equal(th.qNameFontWeight, '500', `${label}: quota row name weight must be 500`);
      assert.equal(th.qItemGap, '4px', `${label}: quota item inner gap must be 4px`);
      assert.equal(th.qBarHeight, '3px', `${label}: quota bar height must be 3px`);
      assert.equal(th.qWeeklyFontSize, '11px', `${label}: weekly sub-line must be 11px (--ag-ui-fs-meta)`);
      assert.equal(th.cmpHeight, '26px', `${label}: full-width compact button height must be 26px`);
      assert.equal(th.cmpRadius, '8px', `${label}: full-width compact button radius must be 8px`);
      assert.equal(th.cmpFontSize, '12px', `${label}: compact button must be 12px (--ag-ui-fs-body)`);
      assert.equal(th.cmpFontWeight, '500', `${label}: compact button weight must be 500`);
      assert.equal(th.spdHeadDisplay, 'grid', `${label}: speed top row must be a 3-column grid`);
      assert.equal(th.spdHeadButtons, 0, `${label}: speed top row must have 0 side buttons`);
      assert.equal(th.spdBigFontSize, '14px', `${label}: speed big rate must be 14px`);
      assert.equal(th.spdBigFontWeight, '550', `${label}: speed big rate weight must be 550`);
      assert.equal(th.spdSubFontSize, '12px', `${label}: speed subline must be 12px`);
      assert.equal(th.speedDlFontSize, '12px', `${label}: speed dl must be 12px (--ag-ui-fs-body)`);
    }

    // A3: 2-tier narrow collapse computed styles
    assert.equal(out.tier1SpeedDisplay, 'none', 'Bar Tier 1 must hide speed button');
    assert.notEqual(out.tier1PctDisplay, 'none', 'Bar Tier 1 must keep context percentage visible');
    assert.equal(out.tier2PillWidth, '26px', 'Bar Tier 2 must collapse context pill to 26px ring-only');
    assert.equal(out.tier2PillMinWidth, '26px', 'Bar Tier 2 must set min-width 26px against flex shrinkage');
    assert.equal(out.tier2PillHeight, '26px', 'Bar Tier 2 collapsed pill must stay 26x26');
    assert.equal(out.tier2PctDisplay, 'none', 'Bar Tier 2 must hide context percentage label');

    // B1 + M3 + C1: External inline-widget.cjs non-duplication computed styles on BOTH CSS paths (with inline-fallback AND bridge-only)
    for (const [mode, ev] of [['with-inline-fallback', out.extVis], ['bridge-only', out.extVisBridgeOnly]]) {
      assert.equal(ev.nativeHeroDisplay, 'none', `${mode}: External .context-hero must be hidden`);
      assert.equal(ev.nativeHeroRowDisplay, 'none', `${mode}: External .context-hero-row must be hidden`);
      assert.equal(ev.nativeQuotaHeadDisplay, 'none', `${mode}: External .quota-bar-head must be hidden`);
      assert.equal(ev.nativeQuotaDetailsDisplay, 'none', `${mode}: External .quota-details must be hidden`);
      assert.equal(ev.nativeCatBadgeDisplay, 'none', `${mode}: External speed chip .cat-badge must be hidden`);
      assert.notEqual(ev.injectedHeadDisplay, 'none', `${mode}: Injected .ctx-h must be visible`);
      assert.notEqual(ev.trackDisplay, 'none', `${mode}: Shared #context-track must be visible`);
      assert.notEqual(ev.injectedSubDisplay, 'none', `${mode}: Injected .ctx-sub must be visible`);
      assert.notEqual(ev.injectedQuotaDisplay, 'none', `${mode}: Injected .q-sec must be visible`);
      assert.equal(ev.extCardWidth, '248px', `${mode}: External #context-card must adopt Direction A 248px card width`);
      assert.equal(toAlpha(ev.extFillBg), 0, `${mode}: External #context-fill background-color must be transparent`);
      assert.ok(ev.extFillBgImage.includes('linear-gradient('), `${mode}: External #context-fill must paint linear-gradient`);
      assert.notEqual(ev.extFillShadow, 'none', `${mode}: External #context-fill must preserve glow`);
      assert.ok(ev.extQLowMetaScrollW <= ev.extQLowMetaClientW, `${mode}: External long quota row must not overflow (${ev.extQLowMetaScrollW} <= ${ev.extQLowMetaClientW})`);
      assert.equal(ev.extQLowMetaFontSize, '12px', `${mode}: External long quota meta must keep 12px`);
      assert.notEqual(ev.extQLowMetaOverflow, 'ellipsis', `${mode}: External long quota meta must not truncate`);
      assert.ok(ev.extQLowMetaTop > ev.extQLowNameTop, `${mode}: External long quota meta must wrap to line 2`);
      // B1 speed card: legacy 3-col stats-grid / hero / meta / foot / scope-note ALL hidden while kept in DOM; ONLY .spd-h & 2-col dl.spd-dl visible!
      assert.equal(ev.extSpdCardWidth, '248px', `${mode}: External #speed-card must adopt 248px width`);
      assert.equal(ev.hostNodesIntact, true, `${mode}: External host speed nodes (#session-rate/#ttft/#peak-rate/#speed-meta/#speed-foot) must remain in DOM`);
      assert.equal(ev.legacySpdHeroDisplay, 'none', `${mode}: Legacy .heading.speed-hero must be hidden`);
      assert.equal(ev.legacyScopeNoteDisplay, 'none', `${mode}: Legacy .scope-note must be hidden`);
      assert.equal(ev.legacyStatsGridDisplay, 'none', `${mode}: Legacy 3-col dl.stats-grid.speed-stats must be hidden`);
      assert.equal(ev.legacySpdMetaDisplay, 'none', `${mode}: Legacy #speed-meta must be hidden`);
      assert.equal(ev.legacySpdFootDisplay, 'none', `${mode}: Legacy #speed-foot must be hidden`);
      assert.equal(ev.legacySessionRateRectW, 0, `${mode}: Legacy #session-rate must have 0 rendered width`);
      assert.equal(ev.legacyPeakRateRectW, 0, `${mode}: Legacy #peak-rate must have 0 rendered width`);
      assert.deepEqual(ev.visibleSpeedChildren, ['spd-h notranslate', 'spd-dl notranslate'], `${mode}: ONLY .spd-h and dl.spd-dl may be visible inside external #speed-card`);
      assert.equal(ev.injSpdHDisplay, 'grid', `${mode}: Injected .spd-h must be display:grid`);
      assert.equal(ev.injSpdDlDisplay, 'grid', `${mode}: Injected dl.spd-dl must be display:grid`);
      assert.equal(ev.injSpdDlCols, 2, `${mode}: Injected dl.spd-dl must have strictly 2 columns`);
      assert.equal(ev.injSpdRateText, '61.1', `${mode}: External speed big rate must show 61.1`);
      assert.equal(ev.injSpdAvgText, '74.0 tok/s', `${mode}: External speed dl must show 74.0 tok/s`);
      assert.equal(ev.injSpdTtftText, '0.42s', `${mode}: External speed dl must show 0.42s`);
      assert.equal(ev.injSpdEffText, '超高', `${mode}: External speed dl must show local pane effort 超高`);
    }
  }
);

test(
  'Chromium regression: clampCard converges without MutationObserver microtask loop at left:0 (shift required) and left:400 (no shift)',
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
      styleEl.textContent = ${JSON.stringify(styleCss)};
      document.head.appendChild(styleEl);
      document.documentElement.setAttribute('data-ag-cs-style', '1');
      document.documentElement.setAttribute('data-ag-cs-composer', 'on');
      document.documentElement.setAttribute('data-ag-cs-theme', 'dark');
      document.documentElement.setAttribute('data-ag-cs-lang', 'zh-CN');

      (0, eval)(${JSON.stringify(i18nCoreSrc)});
      (0, eval)(${JSON.stringify(localesSrc)});
      (0, eval)(${JSON.stringify(usageSrc)});
      (0, eval)(${JSON.stringify(bridgeSrc)});
      (0, eval)(${JSON.stringify(inlineFallbackSrc)});

      const snap = {
        connection: 'live',
        speed: { tps: 71.9, latestTps: 71.9, ttftSeconds: 0.42, context: { usedTokens: 238100, maxTokens: 512000, usedFraction: 0.46, model: 'Gemini 4 Neon' } },
        groups: [{ id: 'gemini', name: 'Gemini', windows: { '5h': { available: true, remaining: 0.82, resetAt: Date.now() + 3600e3 } } }],
      };
      window.__agPrismMetricsCall = (raw) => {
        const { id } = JSON.parse(raw);
        setTimeout(() => window.__agPrismMetricsResolve?.(id, snap), 0);
      };

      const runCase = async (leftPx, boxW = 320) => {
        document.body.innerHTML = '';
        const conv = document.createElement('div');
        conv.setAttribute('data-testid', 'conversation-view');
        conv.setAttribute('data-cascade-id', '11111111-2222-3333-4444-555555555555');
        const box = document.createElement('div');
        box.setAttribute('data-testid', 'agent-input-box');
        box.style.cssText = 'position:fixed;top:420px;left:' + leftPx + 'px;width:' + boxW + 'px;';
        const footer = document.createElement('div');
        footer.className = 'agy-composer-footer';
        footer.style.cssText = 'display:flex;align-items:center;justify-content:flex-start;width:' + boxW + 'px;';
        const leftSlot = document.createElement('div');
        leftSlot.style.cssText = 'width:40px;height:32px;flex:0 0 auto;';
        const rightSlot = document.createElement('div');
        rightSlot.style.cssText = 'width:40px;height:32px;flex:0 0 auto;';
        footer.append(leftSlot, rightSlot);
        box.appendChild(footer);
        conv.appendChild(box);
        document.body.appendChild(conv);

        window.__agPrismTelemetry.sync({ telemetryModule: 'on', language: 'zh-CN' });
        const bridge = window.__agCsPulseVialBridge.mountPulseVialBridge({ win: window, doc: document, autoPoll: false, allowMultiple: true });
        await window.__agPrismTelemetry.refresh();
        await bridge.sync();

        const host = document.getElementById('ag-prism-pulse-bar');
        const sr = host.shadowRoot;
        const xCard = sr.getElementById('context-card');
        const xChip = sr.querySelector('[data-card="context"]');
        let styleMutations = 0;
        const obs = new MutationObserver((recs) => {
          for (const r of recs) if (r.attributeName === 'style') styleMutations += 1;
        });
        obs.observe(xCard, { attributes: true, attributeFilter: ['style'] });

        xChip.click();
        await bridge.sync();
        await new Promise((r) => setTimeout(r, 120));
        await bridge.sync();
        await new Promise((r) => setTimeout(r, 80));

        const rect = xCard.getBoundingClientRect();
        const res = {
          styleMutations,
          pvCx: xCard.style.getPropertyValue('--pv-cx').trim(),
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          vw: window.innerWidth,
          cardOpen: !xCard.hidden,
        };
        obs.disconnect();
        bridge.destroy();
        window.__agPrismTelemetry.destroy();
        return res;
      };

      const shifted = await runCase(0, 220);
      const control = await runCase(400, 320);
      return { shifted, control };
    })()`;

    const out = await runInHeadlessChromium(evalScript, CHROME_BIN);

    // left:0 case must shift cleanly into viewport and converge with <= 2 style mutations (no infinite loop!)
    assert.equal(out.shifted.cardOpen, true);
    assert.ok(out.shifted.styleMutations >= 1 && out.shifted.styleMutations <= 2, `Expected 1..2 style mutations at left:0, got ${out.shifted.styleMutations}`);
    assert.ok(parseFloat(out.shifted.pvCx) > 0, `Expected positive --pv-cx shift at left:0, got "${out.shifted.pvCx}"`);
    assert.ok(out.shifted.left >= 11, `Clamped card left (${out.shifted.left}) must stay inside viewport (>= 12px)`);
    assert.ok(out.shifted.right <= out.shifted.vw - 11, `Clamped card right (${out.shifted.right}) must stay inside viewport (vw=${out.shifted.vw})`);

    // left:400 control case needs zero shift -> 0 style mutations & empty --pv-cx
    assert.equal(out.control.cardOpen, true);
    assert.equal(out.control.styleMutations, 0, `Control left:400 needing no shift must cause 0 style mutations, got ${out.control.styleMutations}`);
    assert.equal(out.control.pvCx, '', `Control left:400 must not set --pv-cx, got "${out.control.pvCx}"`);
    assert.ok(out.control.left >= 12 && out.control.right <= out.control.vw - 12);
  }
);
