import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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
const usageCore = require(path.join(ROOT, 'usage-core.js'));
const homeStudioPanel = require(path.join(ROOT, 'home-studio-panel.js'));

const CHROME_BIN = findChromiumBinary();
const REQUIRE_BROWSER = shouldRequireBrowser();
const ALL_LANGS = ['zh-CN', 'zh-TW', 'en', 'ja', 'ko', 'es', 'fr', 'de'];

const ALL_NO_TR_ATTRS = [
  ['translate', 'no'],
  ['data-translate', 'no'],
  ['data-no-translate', 'true'],
  ['data-ag-localization-skip', 'true'],
  ['data-agy-no-translate', 'true'],
  ['data-antigravity-zh-skip', '1'],
  ['data-ag-i18n-skip', '1'],
  ['data-ag-no-tr', '1'],
  ['data-ag-no-i18n', ''],
];

function createMiniStudioDom(lang = 'zh-CN') {
  const mkNode = (tag, ns = '') => {
    const attrs = new Map();
    const listeners = new Map();
    const styleProps = new Map();
    const style = new Proxy(
      {
        setProperty(k, v) { styleProps.set(k, String(v)); },
        getPropertyValue(k) { return styleProps.get(k) || ''; },
        removeProperty(k) { styleProps.delete(k); },
      },
      {
        get(t, p) { return p in t ? t[p] : typeof p === 'string' ? styleProps.get(p) || '' : undefined; },
        set(t, p, v) { if (typeof p === 'string') styleProps.set(p, String(v)); return true; },
      }
    );
    let _text = '';
    const node = {
      nodeType: 1,
      tagName: String(tag || 'DIV').toUpperCase(),
      namespaceURI: ns,
      children: [],
      parentElement: null,
      style,
      disabled: false,
      value: '',
      isConnected: false,
      _nonEmptyInnerHtmlWrites: [],
      _clearCount: 0,
      get id() { return attrs.get('id') || ''; },
      set id(v) { attrs.set('id', String(v)); },
      get className() { return attrs.get('class') || ''; },
      set className(v) { attrs.set('class', String(v || '')); },
      get title() { return attrs.get('title') || ''; },
      set title(v) { attrs.set('title', String(v || '')); },
      get firstChild() { return node.children[0] || null; },
      get firstElementChild() { return node.children[0] || null; },
      get childElementCount() { return node.children.length; },
      get textContent() { return node.children.length ? node.children.map((c) => c.textContent).join('') : _text; },
      set textContent(v) { node.children.length = 0; _text = String(v ?? ''); },
      get innerHTML() { return ''; },
      set innerHTML(v) {
        if (v !== '') node._nonEmptyInnerHtmlWrites.push(String(v));
        node._clearCount += 1;
        for (const c of node.children) { c.parentElement = null; c.isConnected = false; }
        node.children.length = 0;
        _text = '';
      },
      get previousSibling() {
        if (!node.parentElement) return null;
        const i = node.parentElement.children.indexOf(node);
        return i > 0 ? node.parentElement.children[i - 1] : null;
      },
      get nextSibling() {
        if (!node.parentElement) return null;
        const i = node.parentElement.children.indexOf(node);
        return i >= 0 ? node.parentElement.children[i + 1] || null : null;
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      removeAttribute(k) { attrs.delete(k); },
      appendChild(c) {
        if (!c) return c;
        if (c._isFrag) {
          for (const item of c.children.splice(0)) node.appendChild(item);
          return c;
        }
        c.parentElement = node;
        const markConn = (el, conn) => { el.isConnected = conn; for (const ch of el.children) markConn(ch, conn); };
        markConn(c, node.isConnected || node.tagName === 'HTML');
        node.children.push(c);
        return c;
      },
      insertBefore(c, ref) {
        if (!ref) return node.appendChild(c);
        const i = node.children.indexOf(ref);
        if (i < 0) return node.appendChild(c);
        c.parentElement = node;
        const markConn = (el, conn) => { el.isConnected = conn; for (const ch of el.children) markConn(ch, conn); };
        markConn(c, node.isConnected || node.tagName === 'HTML');
        node.children.splice(i, 0, c);
        return c;
      },
      removeChild(c) {
        const i = node.children.indexOf(c);
        if (i >= 0) node.children.splice(i, 1);
        c.parentElement = null;
        c.isConnected = false;
        return c;
      },
      addEventListener(ev, fn) {
        if (!listeners.has(ev)) listeners.set(ev, []);
        listeners.get(ev).push(fn);
      },
      dispatch(ev, payload = {}) {
        for (const fn of listeners.get(ev) || []) fn({ target: node, ...payload });
      },
      click() { node.dispatch('click'); },
      contains(target) {
        if (target === node) return true;
        return node.children.some((c) => c.contains(target));
      },
      closest(sel) {
        let cur = node;
        while (cur) {
          if (matchesSimple(cur, sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (el) => {
          for (const c of el.children) {
            if (matchesSimple(c, sel)) out.push(c);
            walk(c);
          }
        };
        walk(node);
        return out;
      },
      querySelector(sel) { return node.querySelectorAll(sel)[0] || null; },
    };
    return node;
  };

  function matchesSimple(el, sel) {
    const parts = sel.trim().split(/\s+/);
    if (parts.length > 1) {
      if (!matchesToken(el, parts[parts.length - 1])) return false;
      let cur = el.parentElement;
      for (let i = parts.length - 2; i >= 0; i--) {
        while (cur && !matchesToken(cur, parts[i])) cur = cur.parentElement;
        if (!cur) return false;
        cur = cur.parentElement;
      }
      return true;
    }
    return matchesToken(el, parts[0]);
  }

  function matchesToken(el, tok) {
    let rest = tok;
    const tagM = rest.match(/^[a-zA-Z0-9-]+/);
    if (tagM) {
      if (el.tagName !== tagM[0].toUpperCase()) return false;
      rest = rest.slice(tagM[0].length);
    }
    while (rest.length > 0) {
      if (rest[0] === '#') {
        const m = rest.match(/^#([a-zA-Z0-9_-]+)/);
        if (!m || el.id !== m[1]) return false;
        rest = rest.slice(m[0].length);
      } else if (rest[0] === '.') {
        const m = rest.match(/^\.([a-zA-Z0-9_-]+)/);
        if (!m || !el.className.split(/\s+/).includes(m[1])) return false;
        rest = rest.slice(m[0].length);
      } else if (rest[0] === '[') {
        const m = rest.match(/^\[([^=\]]+)(?:="([^"]*)")?\]/);
        if (!m) return false;
        const val = el.getAttribute(m[1]);
        if (m[2] === undefined ? val === null : val !== m[2]) return false;
        rest = rest.slice(m[0].length);
      } else {
        return false;
      }
    }
    return true;
  }

  const html = mkNode('html');
  html.isConnected = true;
  html.setAttribute('data-ag-cs-lang', lang);
  const head = mkNode('head');
  const body = mkNode('body');
  const home = mkNode('div');
  home.className = 'agy-home';
  const greeting = mkNode('div');
  greeting.setAttribute('data-testid', 'home-greeting');
  home.appendChild(greeting);
  body.appendChild(home);
  html.appendChild(head);
  html.appendChild(body);

  const doc = {
    documentElement: html,
    head,
    body,
    title: 'obsidian-prism',
    activeElement: null,
    createElement: (t) => mkNode(t),
    createElementNS: (ns, t) => mkNode(t, ns),
    createDocumentFragment: () => {
      const f = mkNode('#fragment');
      f._isFrag = true;
      return f;
    },
    getElementById: (id) => html.querySelector(`#${id}`),
    querySelector: (s) => html.querySelector(s),
    querySelectorAll: (s) => html.querySelectorAll(s),
  };
  return { html, head, body, home, doc };
}

test('Direction A Home: 52-week Sunday-aligned heatmap grid, future dates excluded, and 5 usage tiers (0..4)', () => {
  assert.equal(usageCore.HOME_HEAT_WEEKS, 52);
  assert.equal(usageCore.HOME_HEAT_TIERS, 4);

  // 1) Saturday end -> exact 52 * 7 = 364 cells, Sunday aligned
  const sat = new Date(2026, 10, 14, 12, 0, 0); // Saturday
  const satGrid = usageCore.homeHeatGrid({}, sat);
  assert.equal(satGrid.cells.length, 52 * 7, 'Saturday end must yield exact 52 * 7 = 364 cells');
  assert.equal(satGrid.weeks, 52);
  const firstSat = satGrid.cells[0].date.split('-').map(Number);
  assert.equal(new Date(firstSat[0], firstSat[1] - 1, firstSat[2]).getDay(), 0, 'First cell must be Sunday');
  assert.equal(satGrid.cells[satGrid.cells.length - 1].date, '2026-11-14');

  // 2) Mid-week (Wednesday) -> 51*7 + 4 = 361 cells; future Thu/Fri/Sat must NOT exist even if present in input map
  const wed = new Date(2026, 10, 25, 12, 0, 0); // Wednesday (getDay() = 3)
  const wedGrid = usageCore.homeHeatGrid(
    {
      '2026-11-25': 1000,
      '2026-11-26': 999999, // future Thursday
      '2026-11-27': 999999, // future Friday
      '2026-11-28': 999999, // future Saturday
    },
    wed
  );
  assert.equal(wedGrid.cells.length, 51 * 7 + 4, 'Wednesday end must have 51*7 + 4 = 361 cells (3 future slots omitted)');
  assert.equal(Math.ceil(wedGrid.cells.length / 7), 52, 'Total week columns must remain 52');
  assert.equal(wedGrid.cells[wedGrid.cells.length - 1].date, '2026-11-25');
  assert.equal(wedGrid.cells.some((c) => c.date > '2026-11-25'), false, 'Future dates must never appear in grid');
  assert.equal(wedGrid.peak, 1000, 'Future dates must not pollute peak');

  // 3) Usage threshold tiering (0, 25%, 50%, 75%, 100%)
  const tierGrid = usageCore.homeHeatGrid(
    {
      '2026-11-20': 0,
      '2026-11-21': 250,  // 25% -> tier 1
      '2026-11-22': 251,  // 25.1% -> tier 2
      '2026-11-23': 500,  // 50% -> tier 2
      '2026-11-24': 750,  // 75% -> tier 3
      '2026-11-25': 1000, // 100% -> tier 4
    },
    wed
  );
  const byDate = Object.fromEntries(tierGrid.cells.map((c) => [c.date, c]));
  assert.equal(byDate['2026-11-19'].tier, 0);
  assert.equal(byDate['2026-11-20'].tier, 0);
  assert.equal(byDate['2026-11-21'].tier, 1);
  assert.equal(byDate['2026-11-22'].tier, 2);
  assert.equal(byDate['2026-11-23'].tier, 2);
  assert.equal(byDate['2026-11-24'].tier, 3);
  assert.equal(byDate['2026-11-25'].tier, 4);
  assert.equal(usageCore.homeHeatTier(0, 1000), 0);
  assert.equal(usageCore.homeHeatTier(1, 1000), 1);
  assert.equal(usageCore.homeHeatTier(751, 1000), 4);
});

test('Direction A Home: streak calculation covers cross-month, cross-year, leap-year, today-no-record grace, gaps, and empty', () => {
  // 1) Cross-month (Jan 30, Jan 31, Feb 1, Feb 2)
  assert.deepEqual(
    usageCore.computeHomeStreaks({ '2026-01-30': 100, '2026-01-31': 200, '2026-02-01': 300, '2026-02-02': 400 }, new Date(2026, 1, 2)),
    { current: 4, longest: 4 }
  );

  // 2) Cross-year (Dec 30, Dec 31 -> Jan 1, Jan 2)
  assert.deepEqual(
    usageCore.computeHomeStreaks({ '2025-12-30': 10, '2025-12-31': 20, '2026-01-01': 30, '2026-01-02': 40 }, new Date(2026, 0, 2)),
    { current: 4, longest: 4 }
  );

  // 3) Leap year (2024-02-28, 2024-02-29, 2024-03-01)
  assert.deepEqual(
    usageCore.computeHomeStreaks({ '2024-02-28': 10, '2024-02-29': 20, '2024-03-01': 30 }, new Date(2024, 2, 1)),
    { current: 3, longest: 3 }
  );

  // 4) Today has no record (grace fallback to yesterday keeps active streak alive)
  assert.deepEqual(
    usageCore.computeHomeStreaks(
      { '2026-11-24': 100, '2026-11-25': 200, '2026-11-26': 300, '2026-11-27': 0 },
      new Date(2026, 10, 27)
    ),
    { current: 3, longest: 3 }
  );

  // 5) Gap (断档): both today and yesterday empty -> current resets to 0, longest preserved
  assert.deepEqual(
    usageCore.computeHomeStreaks(
      { '2026-11-10': 10, '2026-11-11': 10, '2026-11-12': 10, '2026-11-13': 10, '2026-11-14': 10 },
      new Date(2026, 10, 27)
    ),
    { current: 0, longest: 5 }
  );

  // 6) Mid-history gap: earlier 5-day streak, gap, then 2-day current streak
  assert.deepEqual(
    usageCore.computeHomeStreaks(
      {
        '2026-11-10': 5, '2026-11-11': 5, '2026-11-12': 5, '2026-11-13': 5, '2026-11-14': 5,
        '2026-11-26': 10, '2026-11-27': 20,
        '2026-11-28': 999, // future date must be ignored
      },
      new Date(2026, 10, 27)
    ),
    { current: 2, longest: 5 }
  );

  // 7) Empty
  assert.deepEqual(usageCore.computeHomeStreaks({}, new Date(2026, 10, 27)), { current: 0, longest: 0 });
});

test('Direction A Home: 8-language + yue i18n parity between i18n-locales.js and home-studio-panel fallback table', () => {
  for (const lang of ALL_LANGS) {
    const ui = locales.getUiStrings(lang);
    const withCentral = homeStudioPanel.resolveHomeStrings(lang, ui);
    const fallbackOnly = homeStudioPanel.resolveHomeStrings(lang, {});
    for (let i = 0; i < homeStudioPanel.HOME_I18N_KEYS.length; i++) {
      const k = homeStudioPanel.HOME_I18N_KEYS[i];
      assert.ok(typeof ui[k] === 'string' && ui[k].trim().length > 0, `i18n-locales.js must define ${k} for ${lang}`);
      assert.equal(withCentral[k], ui[k], `resolveHomeStrings(with locales) ${lang}.${k} mismatch`);
      assert.equal(fallbackOnly[k], ui[k], `resolveHomeStrings(fallback) ${lang}.${k} mismatch`);
      assert.equal(homeStudioPanel.HOME_I18N_ROWS[lang][i], ui[k], `HOME_I18N_ROWS[${lang}][${i}] (${k}) mismatch`);
    }
    assert.equal(withCentral.homeHeatMonths.split(',').length, 12, `${lang} must define 12 month labels`);
    assert.equal(withCentral.homeHeatWeekdays.split(',').length, 7, `${lang} must define 7 weekday labels`);
  }
  for (const alias of ['yue', 'zh', 'zh-Hans']) {
    const uiAlias = locales.getUiStrings(alias);
    const uiZhCn = locales.getUiStrings('zh-CN');
    const fbAlias = homeStudioPanel.resolveHomeStrings(alias, {});
    const fbZhCn = homeStudioPanel.resolveHomeStrings('zh-CN', {});
    for (const k of homeStudioPanel.HOME_I18N_KEYS) {
      assert.equal(uiAlias[k], uiZhCn[k], `${alias}.${k} must normalize to zh-CN in i18n-locales.js`);
      assert.equal(fbAlias[k], fbZhCn[k], `${alias}.${k} must normalize to zh-CN in home-studio-panel.js`);
    }
  }
});

test('Direction A Home: 3-view switching, 52-week heatmap labels, anti-translation attrs, zero non-empty innerHTML, and data-only redraw with 0 idle rAF', async () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevLs = globalThis.localStorage;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;

  const { doc, home } = createMiniStudioDom('zh-CN');
  const now = new Date();
  const dayAgo = (n) => usageCore.homeDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
  const lsData = new Map([
    [
      'test:dir-a-home',
      JSON.stringify({
        'conv-main': {
          cascadeId: 'conv-main',
          subagent: false,
          workspace: 'obsidian-prism',
          calls: 12,
          days: {
            [dayAgo(2)]: { calls: 3, input: 10000, output: 2000, cacheRead: 8000, cacheWrite: 0, total: 20000, hours: new Array(24).fill(0), models: { 'Gemini 4 Carbon (High)': { input: 10000, output: 2000, cacheRead: 8000, cacheWrite: 0, total: 20000, calls: 3 } } },
            [dayAgo(1)]: { calls: 4, input: 20000, output: 4000, cacheRead: 16000, cacheWrite: 0, total: 40000, hours: new Array(24).fill(0), models: { 'Gemini 4 Carbon (High)': { input: 20000, output: 4000, cacheRead: 16000, cacheWrite: 0, total: 40000, calls: 4 } } },
            [dayAgo(0)]: { calls: 5, input: 30000, output: 6000, cacheRead: 24000, cacheWrite: 0, total: 60000, hours: new Array(24).fill(0), models: { 'Gemini 4 Carbon (High)': { input: 30000, output: 6000, cacheRead: 24000, cacheWrite: 0, total: 60000, calls: 5 }, 'Claude Opus 5.5 (High)': { input: 5000, output: 1000, cacheRead: 4000, cacheWrite: 0, total: 10000, calls: 1 } } },
          },
        },
        'conv-sub': {
          cascadeId: 'conv-sub',
          subagent: true,
          parentId: 'conv-main',
          workspace: 'obsidian-prism',
          calls: 2,
          days: {
            [dayAgo(0)]: { calls: 2, input: 10000, output: 2000, cacheRead: 8000, cacheWrite: 0, total: 20000, hours: new Array(24).fill(0), models: { 'Gemini 4 Carbon (High)': { input: 10000, output: 2000, cacheRead: 8000, cacheWrite: 0, total: 20000, calls: 2 } } },
          },
        },
      }),
    ],
  ]);

  const rafQueue = [];
  let rafCount = 0;
  globalThis.localStorage = { getItem: (k) => lsData.get(k) ?? null, setItem: (k, v) => lsData.set(k, String(v)), removeItem: (k) => lsData.delete(k) };
  globalThis.requestAnimationFrame = (cb) => { rafCount += 1; rafQueue.push(cb); return rafCount; };
  globalThis.cancelAnimationFrame = () => {};
  globalThis.document = doc;
  globalThis.window = {
    document: doc,
    location: { href: 'vscode-file://vscode-app/index.html' },
    agPulseHost: {
      getMetrics: async () => ({
        connection: 'live',
        groups: [
          { id: 'gemini', name: 'Gemini', windows: { '5h': { remaining: 0.12, resetAt: Date.now() + 3600e3 }, weekly: { remaining: 0.85 } } },
          { id: 'claude', name: 'Claude / GPT', windows: { '5h': { remaining: 0.92, resetAt: Date.now() + 7200e3 }, weekly: { remaining: 0.44 } } },
        ],
      }),
    },
  };

  try {
    const ctl = homeStudioPanel.createHomeStudioPanelController({
      usageCore,
      storageUsageCacheKey: 'test:dir-a-home',
      isDestroyed: () => false,
      getHomeLayout: () => 'studio',
      getLang: () => 'zh-CN',
      uiText: (l) => locales.getUiStrings(l),
      getDisplayName: () => 'Dev',
      ensureHooks: () => null,
      canMountRealCanvas: () => true,
      setAttrIfChanged: (el, k, v) => el?.setAttribute?.(k, v),
      runGuardedMut: (fn) => fn(),
    });

    ctl.renderHomePanel(true);

    // 0 idle rAF on Overview render
    assert.equal(rafCount, 0, 'Overview render must trigger 0 requestAnimationFrame calls');

    const seat = home.querySelector('.ag-cs-home-panel-seat');
    const panel = home.querySelector('.ag-cs-home-panel');
    assert.ok(seat && panel);
    assert.equal(panel._nonEmptyInnerHtmlWrites.length, 0, 'Must never write non-empty innerHTML');
    for (const [k, v] of ALL_NO_TR_ATTRS) {
      assert.equal(seat.getAttribute(k), v, `panelSeat must carry anti-translation attr ${k}="${v}"`);
    }

    // Overview Hero Row (3 tiles) & Second Row (4 tiles)
    const heroTiles = panel.querySelectorAll('.ag-cs-home-hero .ag-cs-home-stat');
    const subTiles = panel.querySelectorAll('.ag-cs-home-row .ag-cs-home-stat');
    assert.equal(heroTiles.length, 3, 'Hero row must have 3 tiles (tokens, cache, model)');
    assert.equal(subTiles.length, 4, 'Second row must have 4 tiles (sessions, calls, days, streak)');
    assert.ok(panel.querySelector('[data-stat="tokens"] .ag-cs-home-split-main'), 'Tokens tile must render split main bar');
    assert.ok(panel.querySelector('[data-stat="tokens"] .ag-cs-home-split-sub'), 'Tokens tile must render split sub bar');
    assert.equal(panel.querySelector('[data-stat="model"] .ag-cs-home-stat-value')?.textContent, 'Gemini 4 Carbon');
    assert.equal(panel.querySelector('[data-stat="model"] .ag-cs-home-stat-sub')?.textContent, 'High');
    assert.equal(panel.querySelector('[data-stat="streak"] .ag-cs-home-stat-value')?.textContent, '3 天');
    assert.equal(panel.querySelector('[data-stat="streak"] .ag-cs-home-stat-sub')?.textContent, '最长 3 天');

    // 52-week heatmap: cells, month labels, Mon/Wed/Fri weekday labels, legend (5 squares), no future dates
    const heatCells = panel.querySelectorAll('.ag-cs-home-heat .ag-cs-home-heat-cell');
    const expectedCells = 51 * 7 + now.getDay() + 1;
    assert.equal(heatCells.length, expectedCells, 'Heatmap must draw exact Sunday-aligned 52-week cells up to today (no future dates)');
    const todayKey = usageCore.homeDayKey(now);
    assert.equal(heatCells[heatCells.length - 1].getAttribute('data-date'), todayKey);
    assert.equal(heatCells.some((c) => c.getAttribute('data-date') > todayKey), false);
    const months = panel.querySelectorAll('.ag-cs-home-hm-m');
    assert.ok(months.length >= 11 && months.length <= 13, `Expected 11..13 month labels, got ${months.length}`);
    assert.ok(months.every((m) => /^\d{1,2}月$/.test(m.textContent)), 'zh-CN month labels must be N月');
    const wdLabels = panel.querySelectorAll('.ag-cs-home-hm-d').map((n) => n.textContent);
    assert.deepEqual(wdLabels, ['', '一', '', '三', '', '五', ''], 'Weekday column must label Mon/Wed/Fri as 一/三/五');
    const legendCells = panel.querySelectorAll('.ag-cs-home-heat-legend .ag-cs-home-heat-cell');
    assert.equal(legendCells.length, 5, 'Legend must show 5 intensity squares (0..4)');
    assert.deepEqual(legendCells.map((c) => c.getAttribute('data-level')), ['0', '1', '2', '3', '4']);
    assert.ok(panel.querySelector('.ag-cs-home-heat-title')?.textContent.includes('过去 52 周'));
    assert.ok(panel.querySelector('.ag-cs-home-heat-title')?.textContent.includes('3 天有记录'));

    // Footer row: funBook + local-note on same container
    const foot = panel.querySelector('.ag-cs-home-foot');
    assert.ok(foot && foot.querySelector('.ag-cs-home-fun') && foot.querySelector('.ag-cs-home-local-note'));

    // Data-only redraw guard: repeated renderHomePanel() with unchanged data does 0 rebuilds
    const clearsAfterOverview = panel._clearCount;
    ctl.renderHomePanel();
    ctl.renderHomePanel();
    assert.equal(panel._clearCount, clearsAfterOverview, 'Unchanged data must perform 0 panel redraws');

    // Switch to Models view
    panel.querySelector('[data-tab="models"]').click();
    assert.equal(panel.querySelector('[data-tab="models"]').getAttribute('aria-pressed'), 'true');
    const modelRows = panel.querySelectorAll('.ag-cs-home-model');
    assert.equal(modelRows.length, 2, 'Models tab must render 2 model rows');
    assert.equal(panel.querySelectorAll('.ag-cs-home-model-fill').length, 2, 'Each model row must include a thin progress fill');
    assert.ok(panel.querySelector('.ag-cs-home-foot .ag-cs-home-local-note'), 'Models tab must render local-scope note in footer');
    // Flush the single one-shot chart-axis rAF, then verify idle triggers 0 additional rAFs
    while (rafQueue.length) rafQueue.shift()();
    const rafsAfterModels = rafCount;
    ctl.renderHomePanel();
    assert.equal(rafCount, rafsAfterModels, 'Idle Models view must trigger 0 extra rAFs');

    // Switch to Quotas view & load live quotas
    panel.querySelector('[data-tab="quotas"]').click();
    await ctl.refreshLiveTelemetrySnapshot(true);
    const qCards = panel.querySelectorAll('.ag-cs-quota-card');
    assert.equal(qCards.length, 2, 'Quotas tab must render 2 quota cards');
    const lowWins = panel.querySelectorAll('.ag-cs-quota-win[data-quota-low="1"]');
    assert.equal(lowWins.length, 1, 'Only <= 15% quota window (12%) must stamp data-quota-low="1"');
    assert.ok(qCards[0].textContent.includes('剩 12%'), 'Quotas view must use remaining wording matching context card');
    assert.ok(qCards[0].textContent.includes('本周剩 85%'), 'Quotas view must render weekly remaining wording');
    assert.equal(panel.querySelector('.ag-cs-home-local-note'), null, 'Quotas tab must not render local-scope note');

    // Switch back to Overview
    panel.querySelector('[data-tab="overview"]').click();
    assert.equal(panel.querySelector('[data-tab="overview"]').getAttribute('aria-pressed'), 'true');
    assert.ok(panel.querySelector('.ag-cs-home-heat'));
    ctl.dispose();
  } finally {
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevLs === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevLs;
    if (prevRaf === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = prevRaf;
    if (prevCancelRaf === undefined) delete globalThis.cancelAnimationFrame; else globalThis.cancelAnimationFrame = prevCancelRaf;
  }
});

test('Direction A Home: style.css redlines, Ch1 < 450,000 B, and zero new innerHTML', () => {
  const cssBuf = fs.readFileSync(path.join(ROOT, 'style.css'));
  assert.equal(cssBuf[0] === 0xef && cssBuf[1] === 0xbb && cssBuf[2] === 0xbf, false, 'style.css must have 0 BOM');
  const css = cssBuf.toString('utf8');
  assert.equal(css.includes('\r'), false, 'style.css must use LF only');
  assert.equal(/[^\x00-\x7F]/.test(css), false, 'style.css must be 100% pure ASCII');
  assert.equal(/:has\(/.test(css), false, 'style.css must have 0 :has()');
  assert.equal((css.match(/content-visibility\s*:\s*auto\b/g) || []).length, 3, 'style.css must retain exact 3 content-visibility:auto rules');
  assert.equal(/\bbackground\s*:\s*var\(--ag-ui-/.test(css), false, 'style.css must have 0 background:var(--ag-ui-*) shorthand traps');

  const hspSrc = fs.readFileSync(path.join(ROOT, 'home-studio-panel.js'), 'utf8');
  assert.equal(hspSrc.includes('\r'), false, 'home-studio-panel.js must use LF only');
  assert.equal(/outerHTML|insertAdjacentHTML/.test(hspSrc), false, 'home-studio-panel.js must not use outerHTML/insertAdjacentHTML');
  const innerHtmlMatches = hspSrc.match(/\.innerHTML\s*=/g) || [];
  assert.equal(innerHtmlMatches.length, 1, 'Only legacy panel.innerHTML = "" clear (for P2-3 instrumentation) may exist');
  assert.equal(hspSrc.includes("panel.innerHTML = '';"), true);

  for (const lang of ['auto', 'zh-CN', 'zh-TW', 'en', 'ja', 'ko', 'es', 'fr', 'de']) {
    const bytes = Buffer.byteLength(cdp.buildInjectExpression({ ...cdp.DEFAULT_CONFIG, language: lang }, { bundleCachePath: '' }), 'utf8');
    assert.ok(bytes < 450_000, `Ch1 (${lang}) must be < 450,000 B, got ${bytes} B`);
  }
});

test('Direction A Home (Chromium): dark/light computed styles, camp accents, narrow 2-column & internal heatmap scroll, quota warn, and 0 idle rAF', async (t) => {
  if (!CHROME_BIN) {
    if (REQUIRE_BROWSER) assert.fail('Chromium binary required in CI / PRISM_REQUIRE_BROWSER=1');
    t.skip('No local Chromium binary found');
    return;
  }

  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  const usageSrc = fs.readFileSync(path.join(ROOT, 'usage-core.js'), 'utf8');
  const localesSrc = fs.readFileSync(path.join(ROOT, 'i18n-locales.js'), 'utf8');
  const panelSrc = fs.readFileSync(path.join(ROOT, 'home-studio-panel.js'), 'utf8');

  const evalScript = `(async () => {
    ${buildDisableTransitionsHelper('disableTransitions')}
    const styleEl = document.createElement('style');
    styleEl.textContent = ${JSON.stringify(css)};
    document.head.appendChild(styleEl);

    const html = document.documentElement;
    html.setAttribute('data-ag-cs-style', '1');
    html.setAttribute('data-ag-cs-home', 'studio');
    html.setAttribute('data-ag-cs-model-camp', 'gemini');
    document.body.style.margin = '0';
    document.body.style.padding = '16px';

    // Load real modules in browser global scope
    (0, eval)(${JSON.stringify(usageSrc)});
    (0, eval)(${JSON.stringify(localesSrc)});
    (0, eval)(${JSON.stringify(panelSrc)});

    const home = document.createElement('div');
    home.className = 'agy-home';
    const stage = document.createElement('div');
    stage.style.width = '680px';
    stage.style.maxWidth = '100%';
    stage.style.margin = '0 auto';
    const greeting = document.createElement('div');
    greeting.setAttribute('data-testid', 'home-greeting');
    const h1 = document.createElement('h1');
    h1.textContent = '接下来做什么？';
    greeting.appendChild(h1);
    stage.appendChild(greeting);
    home.appendChild(stage);
    document.body.appendChild(home);

    const uc = window.__agCsUsageCore;
    const loc = window.__agCsLocales;
    const hsp = window.__agPrismHomeStudioPanel;

    const today = new Date();
    const dKey = (n) => uc.homeDayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - n));
    const days = {};
    const amounts = [100000, 75000, 50000, 25000, 80000, 30000, 60000, 40000, 90000, 20000, 55000, 70000];
    for (let i = 0; i < amounts.length; i++) {
      const t = amounts[i];
      days[dKey(i)] = {
        calls: 10, input: t * 0.2, output: t * 0.08, cacheRead: t * 0.72, cacheWrite: 0, total: t,
        hours: new Array(24).fill(0),
        models: {
          'Gemini 4 Carbon (High)': { input: t * 0.16, output: t * 0.06, cacheRead: t * 0.58, cacheWrite: 0, total: t * 0.8, calls: 8 },
          'Claude Opus 5.5 (High)': { input: t * 0.04, output: t * 0.02, cacheRead: t * 0.14, cacheWrite: 0, total: t * 0.2, calls: 2 },
        },
      };
    }
    const nowSec = Math.floor(Date.now() / 1000);
    const seedRecords = [
      { id: 'main1', mode: 'full', record: { cascadeId: 'main1', stepCount: 120, lastModifiedSec: nowSec, gmCount: 120, subagent: false, workspace: 'obsidian-prism', calls: 120, days } },
      { id: 'sub1', mode: 'full', record: { cascadeId: 'sub1', stepCount: 15, lastModifiedSec: nowSec, gmCount: 15, subagent: true, parentId: 'main1', workspace: 'obsidian-prism', calls: 15, days: { [dKey(0)]: { calls: 15, input: 15000, output: 5000, cacheRead: 60000, cacheWrite: 0, total: 80000, hours: new Array(24).fill(0), models: { 'Gemini 4 Carbon (High)': { input: 15000, output: 5000, cacheRead: 60000, cacheWrite: 0, total: 80000, calls: 15 } } } } } },
    ];
    window.__agPrismUsageBridge = {
      isOnline: () => true,
      listSummaries: async () => ({
        ok: true,
        scopeKey: 'local',
        summaries: [
          { id: 'main1', stepCount: 120, lastModifiedSec: nowSec, workspace: 'obsidian-prism' },
          { id: 'sub1', stepCount: 15, lastModifiedSec: nowSec, subagent: true, parentId: 'main1', workspace: 'obsidian-prism' },
        ],
        records: seedRecords,
      }),
      fetchBatch: async () => ({ ok: true, scopeKey: 'local', records: seedRecords }),
    };

    window.agPulseHost = {
      getMetrics: async () => ({
        connection: 'live',
        groups: [
          { id: 'gemini', name: 'Gemini', windows: { '5h': { remaining: 0.10, resetAt: Date.now() + 6480e3 }, weekly: { remaining: 0.64 } } },
          { id: 'claude', name: 'Claude / GPT', windows: { '5h': { remaining: 0.92, resetAt: Date.now() + 6540e3 }, weekly: { remaining: 0.85 } } },
        ],
      }),
    };

    const ctl = hsp.createHomeStudioPanelController({
      usageCore: uc,
      storageUsageCacheKey: 'test:chrome-home',
      isDestroyed: () => false,
      getHomeLayout: () => 'studio',
      getLang: () => 'zh-CN',
      uiText: (l) => loc.getUiStrings(l),
      getDisplayName: () => '',
      ensureHooks: () => ({ store: { getState: () => ({ trajectorySummaries: { summaries: {} } }) }, svc: {} }),
      canMountRealCanvas: () => true,
      setAttrIfChanged: (el, k, v) => el.setAttribute(k, v),
      runGuardedMut: (fn) => fn(),
    });

    await ctl.refreshUsageRollup(true);
    // Track rAF calls while idle (after initial hydration render settles)
    let idleRafCalls = 0;
    const origRaf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => { idleRafCalls += 1; return origRaf(cb); };

    ctl.renderHomePanel();
    await new Promise((r) => setTimeout(r, 120));
    const idleRafAfterOverview = idleRafCalls;
    const runningAnims = document.getAnimations ? document.getAnimations().filter((a) => a.playState === 'running').length : 0;

    disableTransitions(document);

    const snap = () => {
      const panel = document.querySelector('.ag-cs-home-panel');
      const tabActive = panel.querySelector('.ag-cs-home-tab[data-active]');
      const wsSel = panel.querySelector('.ag-cs-home-ws-select');
      const tokTile = panel.querySelector('.ag-cs-home-stat[data-stat="tokens"]');
      const tokVal = tokTile.querySelector('.ag-cs-home-stat-value');
      const cacheVal = panel.querySelector('.ag-cs-home-stat[data-stat="cache"] .ag-cs-home-stat-value');
      const splitMain = panel.querySelector('.ag-cs-home-split-main');
      const c0 = panel.querySelector('.ag-cs-home-heat-legend .ag-cs-home-heat-cell[data-level="0"]');
      const c1 = panel.querySelector('.ag-cs-home-heat-legend .ag-cs-home-heat-cell[data-level="1"]');
      const c2 = panel.querySelector('.ag-cs-home-heat-legend .ag-cs-home-heat-cell[data-level="2"]');
      const c3 = panel.querySelector('.ag-cs-home-heat-legend .ag-cs-home-heat-cell[data-level="3"]');
      const c4 = panel.querySelector('.ag-cs-home-heat-legend .ag-cs-home-heat-cell[data-level="4"]');
      const heatCell = panel.querySelector('.ag-cs-home-heat .ag-cs-home-heat-cell');
      const cs = (el) => getComputedStyle(el);
      return {
        panelBg: cs(panel).backgroundColor,
        panelRadius: cs(panel).borderRadius,
        panelPad: cs(panel).paddingTop,
        panelGap: cs(panel).rowGap,
        panelShadow: cs(panel).boxShadow,
        panelBgImg: cs(panel).backgroundImage,
        tabActiveBg: cs(tabActive).backgroundColor,
        tabActiveShadow: cs(tabActive).boxShadow,
        tabActiveH: cs(tabActive).height,
        tabActiveFs: cs(tabActive).fontSize,
        wsH: cs(wsSel).height,
        wsRadius: cs(wsSel).borderRadius,
        wsBorder: cs(wsSel).borderTopWidth,
        tokBorder: cs(tokTile).borderTopWidth,
        tokRadius: cs(tokTile).borderRadius,
        tokColor: cs(tokVal).color,
        tokFs: cs(tokVal).fontSize,
        tokFw: cs(tokVal).fontWeight,
        cacheFs: cs(cacheVal).fontSize,
        cacheFw: cs(cacheVal).fontWeight,
        splitBg: cs(splitMain).backgroundColor,
        cellW: cs(heatCell).width,
        cellH: cs(heatCell).height,
        cellRadius: cs(heatCell).borderRadius,
        lv0: cs(c0).backgroundColor,
        lv1: cs(c1).backgroundColor,
        lv2: cs(c2).backgroundColor,
        lv3: cs(c3).backgroundColor,
        lv4: cs(c4).backgroundColor,
      };
    };

    const darkGemini = snap();

    // Switch camp to claude -> accent & heat tier 4 follow camp
    html.setAttribute('data-ag-cs-model-camp', 'claude');
    const darkClaude = snap();

    // Switch to light theme (gemini)
    html.setAttribute('data-ag-cs-model-camp', 'gemini');
    html.setAttribute('data-ag-cs-theme', 'light');
    const lightGemini = snap();

    // Narrow layout test (400px container -> 2-col hero with tokens spanning full row, 2-col second row, internal heatmap scroll, 0 page horizontal overflow)
    html.removeAttribute('data-ag-cs-theme');
    stage.style.width = '400px';
    void stage.offsetHeight;
    const heroRects = [...document.querySelectorAll('.ag-cs-home-hero .ag-cs-home-stat')].map((el) => el.getBoundingClientRect());
    const rowRects = [...document.querySelectorAll('.ag-cs-home-row .ag-cs-home-stat')].map((el) => el.getBoundingClientRect());
    const heatWrap = document.querySelector('.ag-cs-home-heat-wrap');
    const narrow = {
      tokWidth: heroRects[0].width,
      cacheWidth: heroRects[1].width,
      modelWidth: heroRects[2].width,
      cacheTop: heroRects[1].top,
      modelTop: heroRects[2].top,
      tokBottom: heroRects[0].bottom,
      row0Top: rowRects[0].top,
      row1Top: rowRects[1].top,
      row2Top: rowRects[2].top,
      row3Top: rowRects[3].top,
      heatScrollable: heatWrap.scrollWidth > heatWrap.clientWidth,
      pageNoHScroll: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    };

    // M1 narrow tooltip clamping (320px container scrolled to far right, hover leftmost & rightmost visible cells)
    stage.style.width = '320px';
    void stage.offsetHeight;
    const waitFrame = () => new Promise((r) => origRaf(() => origRaf(r)));
    heatWrap.scrollLeft = heatWrap.scrollWidth;
    await waitFrame();
    const wrapRect320 = heatWrap.getBoundingClientRect();
    const allCells320 = [...document.querySelectorAll('.ag-cs-home-heat .ag-cs-home-heat-cell')];
    const visCells320 = allCells320.filter((c) => {
      const r = c.getBoundingClientRect();
      return r.left >= wrapRect320.left + 0.5 && r.right <= wrapRect320.right - 0.5;
    });
    const leftmostCell = visCells320.reduce((best, c) => (!best || c.getBoundingClientRect().left < best.getBoundingClientRect().left ? c : best), null);
    const rightmostCell = visCells320.reduce((best, c) => (!best || c.getBoundingClientRect().right > best.getBoundingClientRect().right ? c : best), null);
    const heatTip = document.querySelector('.ag-cs-home-heat-hint');
    leftmostCell.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    await waitFrame();
    const tipLeftRect = heatTip.getBoundingClientRect();
    const tipLeftShown = heatTip.getAttribute('data-shown');
    rightmostCell.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    await waitFrame();
    const tipRightRect = heatTip.getBoundingClientRect();
    const tipRightShown = heatTip.getAttribute('data-shown');
    heatWrap.scrollLeft = Math.max(0, heatWrap.scrollLeft - 40);
    heatWrap.dispatchEvent(new Event('scroll'));
    const tipAfterScroll = heatTip.getAttribute('data-shown');
    const narrowTip = {
      wrapLeft: wrapRect320.left,
      wrapRight: wrapRect320.right,
      wrapWidth: wrapRect320.width,
      tipLeftShown,
      tipLeft: tipLeftRect.left,
      tipLeftRight: tipLeftRect.right,
      tipLeftWidth: tipLeftRect.width,
      tipRightShown,
      tipRightLeft: tipRightRect.left,
      tipRight: tipRightRect.right,
      tipRightWidth: tipRightRect.width,
      tipAfterScroll,
    };

    // Restore wide width and verify Models + Quotas computed styles
    stage.style.width = '680px';
    document.querySelector('[data-tab="models"]').click();
    const mRow = document.querySelector('.ag-cs-home-model');
    const mName = document.querySelector('.ag-cs-home-model-name');
    const mShare = document.querySelector('.ag-cs-home-model-share');
    const mBar = document.querySelector('.ag-cs-home-model-bar');
    const modelsSnap = {
      rowMinH: getComputedStyle(mRow).minHeight,
      nameFs: getComputedStyle(mName).fontSize,
      nameFw: getComputedStyle(mName).fontWeight,
      shareFs: getComputedStyle(mShare).fontSize,
      barH: getComputedStyle(mBar).height,
    };

    document.querySelector('[data-tab="quotas"]').click();
    await ctl.refreshLiveTelemetrySnapshot(true);
    const qLowVal = document.querySelector('.ag-cs-quota-win[data-quota-low="1"] .ag-cs-quota-win-val');
    const qLowFill = document.querySelector('.ag-cs-quota-win[data-quota-low="1"] .ag-cs-qbar-solid');
    const qNormFill = document.querySelector('.ag-cs-quota-win:not([data-quota-low]) .ag-cs-qbar-solid');
    const quotasSnap = {
      lowValColor: getComputedStyle(qLowVal).color,
      lowFillBg: getComputedStyle(qLowFill).backgroundColor,
      normFillBg: getComputedStyle(qNormFill).backgroundColor,
    };

    ctl.dispose();
    return { idleRafAfterOverview, runningAnims, darkGemini, darkClaude, lightGemini, narrow, narrowTip, modelsSnap, quotasSnap };
  })()`;

  const res = await runInHeadlessChromium(evalScript, CHROME_BIN);

  // Idle 0 rAF & 0 running animations
  assert.equal(res.idleRafAfterOverview, 0, 'Overview tab must schedule 0 rAF when idle');
  assert.equal(res.runningAnims, 0, 'Loaded Overview tab must have 0 running CSS animations');

  // Dark Gemini styles
  assert.deepEqual(toRgb(res.darkGemini.panelBg), [23, 23, 27], 'Dark outer card bg must be --ag-ui-surface-1 (#17171B)');
  assert.equal(res.darkGemini.panelRadius, '16px');
  assert.equal(res.darkGemini.panelPad, '12px');
  assert.equal(res.darkGemini.panelGap, '12px');
  assert.equal(res.darkGemini.panelShadow, 'none');
  assert.equal(res.darkGemini.panelBgImg, 'none');
  assert.deepEqual(toRgb(res.darkGemini.tabActiveBg), [255, 255, 255]);
  assert.ok(Math.abs(toAlpha(res.darkGemini.tabActiveBg) - 0.13) < 0.02, `Dark active tab thumb alpha must be ~0.13, got ${res.darkGemini.tabActiveBg}`);
  assert.equal(res.darkGemini.tabActiveShadow, 'none', 'Active segmented tab must have zero glow/shadow');
  assert.equal(res.darkGemini.tabActiveH, '24px');
  assert.equal(res.darkGemini.tabActiveFs, '12px');
  assert.equal(res.darkGemini.wsH, '28px');
  assert.equal(res.darkGemini.wsRadius, '8px');
  assert.equal(res.darkGemini.wsBorder, '1px');
  assert.equal(res.darkGemini.tokBorder, '0px', 'Stat tiles must have no border');
  assert.equal(res.darkGemini.tokRadius, '10px');
  assert.deepEqual(toRgb(res.darkGemini.tokColor), [110, 160, 247], 'Dark Gemini token value must use #6EA0F7 accent');
  assert.equal(res.darkGemini.tokFs, '18px');
  assert.equal(res.darkGemini.tokFw, '550');
  assert.equal(res.darkGemini.cacheFs, '15px');
  assert.equal(res.darkGemini.cacheFw, '550');
  assert.equal(res.darkGemini.cellW, '9px');
  assert.equal(res.darkGemini.cellH, '9px');
  assert.equal(res.darkGemini.cellRadius, '2px');

  // Heatmap 5-tier alpha progression & camp color tracking
  assert.ok(toAlpha(res.darkGemini.lv0) < 0.10, `Tier 0 alpha should be ~6%, got ${res.darkGemini.lv0}`);
  assert.ok(toAlpha(res.darkGemini.lv1) < toAlpha(res.darkGemini.lv2));
  assert.ok(toAlpha(res.darkGemini.lv2) < toAlpha(res.darkGemini.lv3));
  assert.ok(toAlpha(res.darkGemini.lv3) < toAlpha(res.darkGemini.lv4));
  assert.deepEqual(toRgb(res.darkGemini.lv4), [110, 160, 247], 'Gemini tier 4 must match #6EA0F7');
  assert.deepEqual(toRgb(res.darkClaude.lv4), [224, 138, 95], 'Claude tier 4 must follow camp accent #E08A5F');
  assert.deepEqual(toRgb(res.darkClaude.tokColor), [224, 138, 95], 'Claude token total must follow camp accent #E08A5F');

  // Light Gemini styles
  assert.deepEqual(toRgb(res.lightGemini.panelBg), [255, 255, 255], 'Light outer card bg must be #FFFFFF');
  assert.deepEqual(toRgb(res.lightGemini.tabActiveBg), [255, 255, 255], 'Light active tab thumb must be #FFFFFF');
  assert.equal(toAlpha(res.lightGemini.tabActiveBg), 1);
  assert.deepEqual(toRgb(res.lightGemini.tokColor), [47, 107, 216], 'Light Gemini token total must be #2F6BD8');
  assert.deepEqual(toRgb(res.lightGemini.lv4), [47, 107, 216], 'Light Gemini tier 4 must be #2F6BD8');

  // Narrow width layout
  assert.ok(res.narrow.tokWidth > res.narrow.cacheWidth * 1.7, 'Tokens tile must span full row (2 cols) at narrow width');
  assert.ok(Math.abs(res.narrow.cacheTop - res.narrow.modelTop) <= 1, 'Cache & Model must share row 2 at narrow width');
  assert.ok(res.narrow.cacheTop >= res.narrow.tokBottom - 1, 'Cache & Model must sit below Tokens tile at narrow width');
  assert.ok(Math.abs(res.narrow.row0Top - res.narrow.row1Top) <= 1, 'Second row tiles 1 & 2 must be on line 1');
  assert.ok(Math.abs(res.narrow.row2Top - res.narrow.row3Top) <= 1, 'Second row tiles 3 & 4 must be on line 2');
  assert.ok(res.narrow.row2Top > res.narrow.row0Top + 20, 'Second row must wrap into 2 columns');
  assert.equal(res.narrow.heatScrollable, true, 'Heatmap must scroll internally at 400px narrow width');
  assert.equal(res.narrow.pageNoHScroll, true, 'Page must have zero horizontal scrollbar at narrow width');

  // M1: Narrow 320px scrolled heatmap tooltip must stay fully inside the visible scroll viewport
  assert.equal(res.narrowTip.tipLeftShown, 'true', 'Leftmost visible cell hover must show tooltip');
  assert.ok(res.narrowTip.tipLeftWidth >= 70, `Tooltip should have full width, got ${res.narrowTip.tipLeftWidth}`);
  assert.ok(
    res.narrowTip.tipLeft >= res.narrowTip.wrapLeft - 0.5,
    `Leftmost cell tooltip must not clip past left scroll viewport (${res.narrowTip.tipLeft} < ${res.narrowTip.wrapLeft})`
  );
  assert.ok(
    res.narrowTip.tipLeftRight <= res.narrowTip.wrapRight + 0.5,
    `Leftmost cell tooltip must not clip past right scroll viewport (${res.narrowTip.tipLeftRight} > ${res.narrowTip.wrapRight})`
  );
  assert.equal(res.narrowTip.tipRightShown, 'true', 'Rightmost visible cell hover must show tooltip');
  assert.ok(
    res.narrowTip.tipRightLeft >= res.narrowTip.wrapLeft - 0.5 && res.narrowTip.tipRight <= res.narrowTip.wrapRight + 0.5,
    `Rightmost cell tooltip must stay inside scroll viewport ([${res.narrowTip.tipRightLeft}, ${res.narrowTip.tipRight}] vs [${res.narrowTip.wrapLeft}, ${res.narrowTip.wrapRight}])`
  );
  assert.equal(res.narrowTip.tipAfterScroll, null, 'Scrolling heatmap wrap must hide stale tooltip');

  // Models & Quotas views
  assert.equal(res.modelsSnap.rowMinH, '30px');
  assert.equal(res.modelsSnap.nameFs, '12px');
  assert.equal(res.modelsSnap.nameFw, '500');
  assert.equal(res.modelsSnap.shareFs, '11px');
  assert.equal(res.modelsSnap.barH, '3px');
  assert.deepEqual(toRgb(res.quotasSnap.lowValColor), [226, 163, 54], '<=15% quota text must use dark --ag-ui-warn (#E2A336)');
  assert.deepEqual(toRgb(res.quotasSnap.lowFillBg), [226, 163, 54], '<=15% quota bar fill must use dark --ag-ui-warn (#E2A336)');
  assert.deepEqual(toRgb(res.quotasSnap.normFillBg), [161, 161, 170], '>15% quota bar fill must use neutral --ag-ui-fg-secondary (#A1A1AA)');
});

function withMockedClock(initialMs, fn) {
  const RealDate = globalThis.Date;
  let nowMs = initialMs;
  class MockDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(nowMs);
      else super(...args);
    }
    static now() { return nowMs; }
    static parse(s) { return RealDate.parse(s); }
    static UTC(...args) { return RealDate.UTC(...args); }
  }
  globalThis.Date = MockDate;
  const setNow = (d) => { nowMs = d instanceof RealDate ? d.getTime() : Number(d); };
  const restore = () => { globalThis.Date = RealDate; };
  try {
    const out = fn({ setNow, RealDate });
    if (out && typeof out.then === 'function') return out.finally(restore);
    restore();
    return out;
  } catch (err) {
    restore();
    throw err;
  }
}

test('Direction A Home (B3): streaks are bounded strictly to the visible 52-week heatmap window', () => {
  const mkDay = (tokens = 1000) => ({
    calls: 1, input: tokens, output: 0, cacheRead: 0, cacheWrite: 0, total: tokens,
    hours: new Array(24).fill(0), models: { 'Gemini 4 Carbon': { input: tokens, output: 0, cacheRead: 0, cacheWrite: 0, total: tokens, calls: 1 } },
  });

  // 1) History earlier than 52-week window (20-day streak in Jan 2025) must NOT count toward longestStreak
  const wed = new Date(2026, 10, 25, 12, 0, 0); // Wednesday -> visible window starts Sunday 2025-11-30 (361 cells)
  const earlyAndRecent = {};
  for (let d = 1; d <= 20; d++) earlyAndRecent[`2025-01-${String(d).padStart(2, '0')}`] = mkDay(5000);
  earlyAndRecent['2026-11-23'] = mkDay(2000);
  earlyAndRecent['2026-11-24'] = mkDay(2000);
  earlyAndRecent['2026-11-25'] = mkDay(2000);
  const resEarly = usageCore.aggregateUsageRollup(
    [{ cascadeId: 'early-hist', subagent: false, calls: 23, days: earlyAndRecent }],
    'all',
    0.07,
    'zh-CN',
    wed
  );
  assert.equal(resEarly.grid.cells.length, 361);
  assert.equal(resEarly.currentStreak, 3);
  assert.equal(resEarly.longestStreak, 3, '20-day streak before visible 52-week window must be excluded');

  // 2) Continuous 400-day history: longestStreak and currentStreak must equal visible window cell count
  const days400 = {};
  for (let i = 0; i < 400; i++) {
    const dt = new Date(wed.getFullYear(), wed.getMonth(), wed.getDate() - i);
    days400[usageCore.homeDayKey(dt)] = mkDay(1000);
  }
  const res400Wed = usageCore.aggregateUsageRollup(
    [{ cascadeId: 'streak-400', subagent: false, calls: 400, days: days400 }],
    'all',
    0.07,
    'zh-CN',
    wed
  );
  assert.equal(res400Wed.grid.cells.length, 361);
  assert.equal(res400Wed.currentStreak, res400Wed.grid.cells.length, '400-day continuous history currentStreak must cap at visible window length (361)');
  assert.equal(res400Wed.longestStreak, res400Wed.grid.cells.length, '400-day continuous history longestStreak must cap at visible window length (361)');

  // 3) Saturday end (364 cells) with 400 continuous days -> longestStreak === 364
  const sat = new Date(2026, 10, 14, 12, 0, 0);
  const days400Sat = {};
  for (let i = 0; i < 400; i++) {
    const dt = new Date(sat.getFullYear(), sat.getMonth(), sat.getDate() - i);
    days400Sat[usageCore.homeDayKey(dt)] = mkDay(1000);
  }
  const res400Sat = usageCore.aggregateUsageRollup(
    [{ cascadeId: 'streak-400-sat', subagent: false, calls: 400, days: days400Sat }],
    'all',
    0.07,
    'zh-CN',
    sat
  );
  assert.equal(res400Sat.grid.cells.length, 364);
  assert.equal(res400Sat.longestStreak, 364);
  assert.equal(res400Sat.currentStreak, 364);
});

test('Direction A Home (B1): heatmap renderKey tracks daily distribution swaps via refreshUsageRollup(true) without renderHomePanel(true)', async () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevLs = globalThis.localStorage;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;

  await withMockedClock(new Date(2026, 10, 27, 12, 0, 0).getTime(), async () => {
    const { doc, home } = createMiniStudioDom('zh-CN');
    const lsData = new Map();
    const mkDay = (total) => ({
      calls: 2, input: total * 0.5, output: total * 0.1, cacheRead: total * 0.4, cacheWrite: 0, total,
      hours: new Array(24).fill(0),
      models: { 'Gemini 4 Carbon': { input: total * 0.5, output: total * 0.1, cacheRead: total * 0.4, cacheWrite: 0, total, calls: 2 } },
    });

    let rev = 1;
    let dayMap = { '2026-11-22': mkDay(30000), '2026-11-23': mkDay(80000) };
    const buildRec = () => ({
      cascadeId: 'swap-1',
      stepCount: 10 + rev,
      lastModifiedSec: 1795665600 + rev * 10,
      gmCount: 10 + rev,
      subagent: false,
      workspace: 'obsidian-prism',
      calls: 4,
      days: dayMap,
    });

    globalThis.localStorage = { getItem: (k) => lsData.get(k) ?? null, setItem: (k, v) => lsData.set(k, String(v)), removeItem: (k) => lsData.delete(k) };
    globalThis.requestAnimationFrame = () => 1;
    globalThis.cancelAnimationFrame = () => {};
    globalThis.document = doc;
    globalThis.window = {
      document: doc,
      location: { href: 'vscode-file://vscode-app/index.html' },
      __agPrismUsageBridge: {
        isOnline: () => true,
        listSummaries: async () => ({
          ok: true,
          scopeKey: 'local',
          summaries: [{ id: 'swap-1', stepCount: 10 + rev, lastModifiedSec: 1795665600 + rev * 10, workspace: 'obsidian-prism' }],
          records: [],
        }),
        fetchBatch: async () => ({
          ok: true,
          scopeKey: 'local',
          records: [{ id: 'swap-1', mode: 'full', record: buildRec() }],
        }),
      },
    };

    try {
      const ctl = homeStudioPanel.createHomeStudioPanelController({
        usageCore,
        storageUsageCacheKey: 'test:b1-swap',
        isDestroyed: () => false,
        getHomeLayout: () => 'studio',
        getLang: () => 'zh-CN',
        uiText: (l) => locales.getUiStrings(l),
        getDisplayName: () => 'Dev',
        ensureHooks: () => ({ store: { getState: () => ({ trajectorySummaries: { summaries: {} } }) }, svc: {} }),
        canMountRealCanvas: () => true,
        setAttrIfChanged: (el, k, v) => el?.setAttribute?.(k, v),
        runGuardedMut: (fn) => fn(),
      });

      await ctl.refreshUsageRollup(true);
      const cell = (dt) => home.querySelector(`.ag-cs-home-heat-cell[data-date="${dt}"]`);
      const fmt = usageCore.formatCompactTokens;
      assert.equal(cell('2026-11-22').getAttribute('data-level'), '2');
      assert.ok(cell('2026-11-22').getAttribute('data-tip').includes(fmt(30000)));
      assert.equal(cell('2026-11-23').getAttribute('data-level'), '4');
      assert.ok(cell('2026-11-23').getAttribute('data-tip').includes(fmt(80000)));

      // Swap Nov 22 (30k) <-> Nov 23 (80k): total, peak, activeDays, streaks all stay identical!
      rev += 1;
      dayMap = { '2026-11-22': mkDay(80000), '2026-11-23': mkDay(30000) };
      await ctl.refreshUsageRollup(true);

      assert.equal(cell('2026-11-22').getAttribute('data-level'), '4', 'Nov 22 must immediately update to tier 4 after refreshUsageRollup(true)');
      assert.ok(cell('2026-11-22').getAttribute('data-tip').includes(fmt(80000)), 'Nov 22 tooltip must immediately update to 80k');
      assert.equal(cell('2026-11-23').getAttribute('data-level'), '2', 'Nov 23 must immediately update to tier 2 after refreshUsageRollup(true)');
      assert.ok(cell('2026-11-23').getAttribute('data-tip').includes(fmt(30000)), 'Nov 23 tooltip must immediately update to 30k');

      // Same-tier distribution change (25k vs 35k with 80k peak -> both tier 2) must also redraw tooltips
      rev += 1;
      dayMap = { '2026-11-21': mkDay(25000), '2026-11-22': mkDay(80000), '2026-11-23': mkDay(35000) };
      await ctl.refreshUsageRollup(true);
      assert.ok(cell('2026-11-21').getAttribute('data-tip').includes(fmt(25000)));
      assert.ok(cell('2026-11-23').getAttribute('data-tip').includes(fmt(35000)));
      rev += 1;
      dayMap = { '2026-11-21': mkDay(35000), '2026-11-22': mkDay(80000), '2026-11-23': mkDay(25000) };
      await ctl.refreshUsageRollup(true);
      assert.ok(cell('2026-11-21').getAttribute('data-tip').includes(fmt(35000)));
      assert.ok(cell('2026-11-23').getAttribute('data-tip').includes(fmt(25000)));

      // Unchanged data still skips redundant redraws
      const panel = home.querySelector('.ag-cs-home-panel');
      const clears = panel._clearCount;
      ctl.renderHomePanel();
      assert.equal(panel._clearCount, clears, 'Unchanged daily distribution must perform 0 redraws');
      ctl.dispose();
    } finally {
      if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
      if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
      if (prevLs === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevLs;
      if (prevRaf === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = prevRaf;
      if (prevCancelRaf === undefined) delete globalThis.cancelAnimationFrame; else globalThis.cancelAnimationFrame = prevCancelRaf;
    }
  });
});

test('Direction A Home (B2): midnight rollover updates last heatmap cell and streak without timers or idle rAF', async () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevLs = globalThis.localStorage;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;
  const prevSetInterval = globalThis.setInterval;

  await withMockedClock(new Date(2026, 10, 27, 23, 59, 0).getTime(), async ({ setNow, RealDate }) => {
    const { doc, home } = createMiniStudioDom('zh-CN');
    const mkDay = (total) => ({
      calls: 2, input: total * 0.5, output: total * 0.1, cacheRead: total * 0.4, cacheWrite: 0, total,
      hours: new Array(24).fill(0),
      models: { 'Gemini 4 Carbon': { input: total * 0.5, output: total * 0.1, cacheRead: total * 0.4, cacheWrite: 0, total, calls: 2 } },
    });
    const stableRec = {
      cascadeId: 'mid-1',
      stepCount: 4,
      lastModifiedSec: Math.floor(new RealDate(2026, 10, 26, 18, 0, 0).getTime() / 1000),
      gmCount: 4,
      subagent: false,
      workspace: 'obsidian-prism',
      calls: 4,
      days: {
        '2026-11-25': mkDay(40000),
        '2026-11-26': mkDay(60000),
      },
    };
    const lsData = new Map([['test:b2-midnight', JSON.stringify({ 'mid-1': stableRec })]]);
    let rafCount = 0;
    let intervalCount = 0;

    globalThis.localStorage = { getItem: (k) => lsData.get(k) ?? null, setItem: (k, v) => lsData.set(k, String(v)), removeItem: (k) => lsData.delete(k) };
    globalThis.requestAnimationFrame = () => { rafCount += 1; return rafCount; };
    globalThis.cancelAnimationFrame = () => {};
    globalThis.setInterval = (...args) => { intervalCount += 1; return prevSetInterval(...args); };
    globalThis.document = doc;
    globalThis.window = {
      document: doc,
      location: { href: 'vscode-file://vscode-app/index.html' },
      __agPrismUsageBridge: {
        isOnline: () => true,
        listSummaries: async () => ({
          ok: true,
          scopeKey: 'local',
          summaries: [{ id: 'mid-1', stepCount: 4, lastModifiedSec: stableRec.lastModifiedSec, workspace: 'obsidian-prism' }],
          records: [],
        }),
        fetchBatch: async () => ({ ok: true, scopeKey: 'local', records: [{ id: 'mid-1', mode: 'full', record: stableRec }] }),
      },
    };

    try {
      const ctl = homeStudioPanel.createHomeStudioPanelController({
        usageCore,
        storageUsageCacheKey: 'test:b2-midnight',
        isDestroyed: () => false,
        getHomeLayout: () => 'studio',
        getLang: () => 'zh-CN',
        uiText: (l) => locales.getUiStrings(l),
        getDisplayName: () => 'Dev',
        ensureHooks: () => ({ store: { getState: () => ({ trajectorySummaries: { summaries: {} } }) }, svc: {} }),
        canMountRealCanvas: () => true,
        setAttrIfChanged: (el, k, v) => el?.setAttribute?.(k, v),
        runGuardedMut: (fn) => fn(),
      });

      const lastCellDate = () => {
        const cells = home.querySelectorAll('.ag-cs-home-heat .ag-cs-home-heat-cell');
        return cells[cells.length - 1]?.getAttribute('data-date') || '';
      };

      // 2026-11-27 23:59 -> yesterday (11-26) grace keeps active streak at 2 days
      await ctl.refreshUsageRollup(true);
      assert.equal(lastCellDate(), '2026-11-27');
      assert.equal(home.querySelector('[data-stat="streak"] .ag-cs-home-stat-value')?.textContent, '2 天');
      assert.equal(home.querySelector('[data-stat="streak"] .ag-cs-home-stat-sub')?.textContent, '最长 2 天');
      assert.equal(rafCount, 0);
      assert.equal(intervalCount, 0);

      // Cross midnight -> 2026-11-28 00:01, records completely unchanged
      setNow(new RealDate(2026, 10, 28, 0, 1, 0));
      await ctl.refreshUsageRollup(true);
      ctl.renderHomePanel(true);
      assert.equal(lastCellDate(), '2026-11-28', 'Last heatmap cell must advance to 2026-11-28 after midnight');
      assert.equal(home.querySelector('[data-stat="streak"] .ag-cs-home-stat-value')?.textContent, '0 天', 'Active streak must reset to 0 after grace day passes');
      assert.equal(home.querySelector('[data-stat="streak"] .ag-cs-home-stat-sub')?.textContent, '最长 2 天', 'Longest streak must be preserved');

      // Within 60s fetch cooldown across another midnight (23:59:45 -> 00:00:15, 30s elapsed), non-force refresh still updates day
      setNow(new RealDate(2026, 10, 28, 23, 59, 45));
      await ctl.refreshUsageRollup(true);
      assert.equal(lastCellDate(), '2026-11-28');
      setNow(new RealDate(2026, 10, 29, 0, 0, 15));
      await ctl.refreshUsageRollup(false);
      assert.equal(lastCellDate(), '2026-11-29', 'Non-force refresh within cooldown must still redraw when local day changes');

      // Remount path across midnight (parkPanelSeat -> renderHomePanel)
      setNow(new RealDate(2026, 10, 30, 0, 1, 0));
      ctl.parkPanelSeat();
      ctl.renderHomePanel();
      assert.equal(lastCellDate(), '2026-11-30', 'Remounting panel after midnight must update last heatmap cell');
      assert.equal(rafCount, 0, 'Midnight updates must keep 0 idle rAF');
      assert.equal(intervalCount, 0, 'Midnight updates must not introduce polling timers');
      ctl.dispose();

      // No-hooks path with preloaded local cache across midnight (both normal & forced refreshUsageRollup)
      setNow(new RealDate(2026, 10, 27, 23, 59, 0));
      const { doc: nhDoc, home: nhHome } = createMiniStudioDom('zh-CN');
      const nhLsData = new Map([['test:b2-no-hooks', JSON.stringify({ 'mid-1': stableRec })]]);
      globalThis.localStorage = { getItem: (k) => nhLsData.get(k) ?? null, setItem: (k, v) => nhLsData.set(k, String(v)), removeItem: (k) => nhLsData.delete(k) };
      globalThis.document = nhDoc;
      globalThis.window = { document: nhDoc, location: { href: 'vscode-file://vscode-app/index.html' } };
      const nhLastCellDate = () => {
        const cells = nhHome.querySelectorAll('.ag-cs-home-heat .ag-cs-home-heat-cell');
        return cells[cells.length - 1]?.getAttribute('data-date') || '';
      };

      const nhCtl = homeStudioPanel.createHomeStudioPanelController({
        usageCore,
        storageUsageCacheKey: 'test:b2-no-hooks',
        isDestroyed: () => false,
        getHomeLayout: () => 'studio',
        getLang: () => 'zh-CN',
        uiText: (l) => locales.getUiStrings(l),
        getDisplayName: () => 'Dev',
        ensureHooks: () => null,
        canMountRealCanvas: () => true,
        setAttrIfChanged: (el, k, v) => el?.setAttribute?.(k, v),
        runGuardedMut: (fn) => fn(),
      });

      nhCtl.renderHomePanel(true);
      assert.equal(nhLastCellDate(), '2026-11-27');
      assert.equal(nhHome.querySelector('[data-stat="streak"] .ag-cs-home-stat-value')?.textContent, '2 天');

      // Normal refresh after midnight (2026-11-27 23:59 -> 2026-11-28 00:01) with ensureHooks() === null
      setNow(new RealDate(2026, 10, 28, 0, 1, 0));
      await nhCtl.refreshUsageRollup(false);
      assert.equal(nhLastCellDate(), '2026-11-28', 'No-hooks normal refresh after midnight must advance last heatmap cell to 2026-11-28');
      assert.equal(nhHome.querySelector('[data-stat="streak"] .ag-cs-home-stat-value')?.textContent, '0 天', 'No-hooks normal refresh after midnight must update streak');
      assert.equal(nhHome.querySelector('[data-stat="streak"] .ag-cs-home-stat-sub')?.textContent, '最长 2 天');

      // Same-day no-hooks refresh must perform 0 redraws
      const nhPanel = nhHome.querySelector('.ag-cs-home-panel');
      const nhClears = nhPanel._clearCount;
      await nhCtl.refreshUsageRollup(false);
      await nhCtl.refreshUsageRollup(true);
      assert.equal(nhPanel._clearCount, nhClears, 'Same-day no-hooks refresh must not redraw redundantly');

      // Forced refresh after another midnight (2026-11-28 -> 2026-11-29 00:01) with ensureHooks() === null
      setNow(new RealDate(2026, 10, 29, 0, 1, 0));
      await nhCtl.refreshUsageRollup(true);
      assert.equal(nhLastCellDate(), '2026-11-29', 'No-hooks forced refresh after midnight must advance last heatmap cell to 2026-11-29');
      assert.equal(rafCount, 0, 'No-hooks midnight updates must keep 0 idle rAF');
      assert.equal(intervalCount, 0, 'No-hooks midnight updates must not add timers');
      nhCtl.dispose();
    } finally {
      if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
      if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
      if (prevLs === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevLs;
      if (prevRaf === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = prevRaf;
      if (prevCancelRaf === undefined) delete globalThis.cancelAnimationFrame; else globalThis.cancelAnimationFrame = prevCancelRaf;
      globalThis.setInterval = prevSetInterval;
    }
  });
});

test('Direction A Home (M2): quota warn threshold checks raw remaining <= 0.15 before rounding (15.0% warns, 15.4% does not)', async () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevLs = globalThis.localStorage;
  const prevRaf = globalThis.requestAnimationFrame;

  const { doc, home } = createMiniStudioDom('zh-CN');
  globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  globalThis.requestAnimationFrame = () => 1;
  globalThis.document = doc;
  globalThis.window = {
    document: doc,
    location: { href: 'vscode-file://vscode-app/index.html' },
    agPulseHost: {
      getMetrics: async () => ({
        connection: 'live',
        groups: [
          { id: 'gemini', name: 'Gemini', windows: { '5h': { remaining: 0.15, resetAt: Date.now() + 3600e3 }, weekly: { remaining: 0.154 } } },
          { id: 'claude', name: 'Claude / GPT', windows: { '5h': { remaining: 0.154, resetAt: Date.now() + 3600e3 }, weekly: { remaining: 0.15 } } },
        ],
      }),
    },
  };

  try {
    const ctl = homeStudioPanel.createHomeStudioPanelController({
      usageCore,
      storageUsageCacheKey: 'test:m2-quota-boundary',
      isDestroyed: () => false,
      getHomeLayout: () => 'studio',
      getLang: () => 'zh-CN',
      uiText: (l) => locales.getUiStrings(l),
      getDisplayName: () => 'Dev',
      ensureHooks: () => null,
      canMountRealCanvas: () => true,
      setAttrIfChanged: (el, k, v) => el?.setAttribute?.(k, v),
      runGuardedMut: (fn) => fn(),
    });

    ctl.renderHomePanel(true);
    home.querySelector('[data-tab="quotas"]').click();
    await ctl.refreshLiveTelemetrySnapshot(true);

    const cards = home.querySelectorAll('.ag-cs-quota-card');
    assert.equal(cards.length, 2);

    // Card 0: primary 5h = 0.15 (warns, displays 15%), secondary weekly = 0.154 (does NOT warn, displays 15%)
    const gPri = cards[0].querySelector('.ag-cs-quota-win[data-window="5h"]');
    const gSec = cards[0].querySelector('.ag-cs-quota-win[data-window="weekly"]');
    assert.equal(gPri.getAttribute('data-quota-low'), '1', 'Primary window at 15.0% (0.15) must warn');
    assert.equal(gPri.getAttribute('data-warn'), '2');
    assert.ok(gPri.textContent.includes('剩 15%'), 'Primary 15.0% display text must round to 15%');
    assert.equal(gSec.getAttribute('data-quota-low'), null, 'Secondary window at 15.4% (0.154) must NOT warn');
    assert.equal(gSec.getAttribute('data-warn'), null);
    assert.ok(gSec.textContent.includes('本周剩 15%'), 'Secondary 15.4% display text must still round to 15%');

    // Card 1: primary 5h = 0.154 (does NOT warn, displays 15%), secondary weekly = 0.15 (warns, displays 15%)
    const cPri = cards[1].querySelector('.ag-cs-quota-win[data-window="5h"]');
    const cSec = cards[1].querySelector('.ag-cs-quota-win[data-window="weekly"]');
    assert.equal(cPri.getAttribute('data-quota-low'), null, 'Primary window at 15.4% (0.154) must NOT warn');
    assert.equal(cPri.getAttribute('data-warn'), null);
    assert.ok(cPri.textContent.includes('剩 15%'), 'Primary 15.4% display text must still round to 15%');
    assert.equal(cSec.getAttribute('data-quota-low'), '1', 'Secondary window at 15.0% (0.15) must warn');
    assert.equal(cSec.getAttribute('data-warn'), '2');
    assert.ok(cSec.textContent.includes('本周剩 15%'), 'Secondary 15.0% display text must round to 15%');

    ctl.dispose();
  } finally {
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevLs === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevLs;
    if (prevRaf === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = prevRaf;
  }
});

test('Direction A Home (M3): tokens subline shows localized Main 100% / Subagent 0% when subagents are 0, keeping local-only on cache & footer', async () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevLs = globalThis.localStorage;
  const prevRaf = globalThis.requestAnimationFrame;

  const todayKey = usageCore.homeDayKey(new Date());
  const rec = {
    'main-only': {
      cascadeId: 'main-only',
      subagent: false,
      workspace: 'obsidian-prism',
      calls: 3,
      days: {
        [todayKey]: {
          calls: 3, input: 10000, output: 2000, cacheRead: 8000, cacheWrite: 0, total: 20000,
          hours: new Array(24).fill(0),
          models: { 'Gemini 4 Carbon': { input: 10000, output: 2000, cacheRead: 8000, cacheWrite: 0, total: 20000, calls: 3 } },
        },
      },
    },
  };

  try {
    for (const lang of [...ALL_LANGS, 'yue']) {
      for (const useFallbackOnly of [false, true]) {
        const { doc, home } = createMiniStudioDom(lang);
        const lsData = new Map([['test:m3-sub0', JSON.stringify(rec)]]);
        globalThis.localStorage = { getItem: (k) => lsData.get(k) ?? null, setItem: (k, v) => lsData.set(k, String(v)), removeItem: (k) => lsData.delete(k) };
        globalThis.requestAnimationFrame = () => 1;
        globalThis.document = doc;
        globalThis.window = { document: doc, location: { href: 'vscode-file://vscode-app/index.html' } };

        const ui = locales.getUiStrings(lang);
        const ctl = homeStudioPanel.createHomeStudioPanelController({
          usageCore,
          storageUsageCacheKey: 'test:m3-sub0',
          isDestroyed: () => false,
          getHomeLayout: () => 'studio',
          getLang: () => lang,
          uiText: (l) => (useFallbackOnly ? {} : locales.getUiStrings(l)),
          getDisplayName: () => 'Dev',
          ensureHooks: () => null,
          canMountRealCanvas: () => true,
          setAttrIfChanged: (el, k, v) => el?.setAttribute?.(k, v),
          runGuardedMut: (fn) => fn(),
        });

        ctl.renderHomePanel(true);
        const tokSub = home.querySelector('[data-stat="tokens"] .ag-cs-home-stat-sub');
        const cacheSub = home.querySelector('[data-stat="cache"] .ag-cs-home-stat-sub');
        const localNote = home.querySelector('.ag-cs-home-local-note');
        assert.ok(tokSub, `Tokens subline must render (${lang}, fb=${useFallbackOnly})`);
        assert.equal(tokSub.textContent, ui.swarmSplitSub(100, 0), `Tokens subline must render localized 100%/0% split (${lang}, fb=${useFallbackOnly})`);
        assert.notEqual(tokSub.textContent, ui.homeLocalOnlyTag, `Tokens subline must not show local-only tag (${lang})`);
        assert.equal(cacheSub.textContent, ui.homeLocalOnlyTag, `Cache tile must retain local-only tag (${lang})`);
        assert.equal(localNote.textContent, ui.homeLocalScopeNote, `Footer must retain local-scope note (${lang})`);
        ctl.dispose();
      }
    }

    // Zero-token state must also NOT stamp local-only tag onto tokens subline
    const { doc: zDoc, home: zHome } = createMiniStudioDom('zh-CN');
    globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    globalThis.document = zDoc;
    globalThis.window = { document: zDoc, location: { href: 'vscode-file://vscode-app/index.html' } };
    const zCtl = homeStudioPanel.createHomeStudioPanelController({
      usageCore,
      storageUsageCacheKey: 'test:m3-zero',
      isDestroyed: () => false,
      getHomeLayout: () => 'studio',
      getLang: () => 'zh-CN',
      uiText: (l) => locales.getUiStrings(l),
      getDisplayName: () => 'Dev',
      ensureHooks: () => null,
      canMountRealCanvas: () => true,
      setAttrIfChanged: (el, k, v) => el?.setAttribute?.(k, v),
      runGuardedMut: (fn) => fn(),
    });
    await zCtl.refreshUsageRollup(true);
    assert.equal(zHome.querySelector('[data-stat="tokens"] .ag-cs-home-stat-sub'), null, '0-token state must not display local-only tag on tokens tile');
    assert.equal(zHome.querySelector('[data-stat="cache"] .ag-cs-home-stat-sub')?.textContent, '仅本地');
    zCtl.dispose();
  } finally {
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevLs === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevLs;
    if (prevRaf === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = prevRaf;
  }
});

test('Direction A Home (M1 MiniDOM): scrolled narrow heatmap tooltip clamps within scroll viewport bounds', () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevLs = globalThis.localStorage;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;

  const { doc, home } = createMiniStudioDom('zh-CN');
  const todayKey = usageCore.homeDayKey(new Date());
  const lsData = new Map([
    [
      'test:m1-minidom',
      JSON.stringify({
        'c1': {
          cascadeId: 'c1',
          subagent: false,
          calls: 2,
          days: { [todayKey]: { calls: 2, input: 10000, output: 2000, cacheRead: 8000, cacheWrite: 0, total: 20000, hours: new Array(24).fill(0), models: {} } },
        },
      }),
    ],
  ]);

  globalThis.localStorage = { getItem: (k) => lsData.get(k) ?? null, setItem: (k, v) => lsData.set(k, String(v)), removeItem: (k) => lsData.delete(k) };
  globalThis.requestAnimationFrame = (cb) => { cb(); return 1; };
  globalThis.cancelAnimationFrame = () => {};
  globalThis.document = doc;
  globalThis.window = { document: doc, location: { href: 'vscode-file://vscode-app/index.html' } };

  try {
    const ctl = homeStudioPanel.createHomeStudioPanelController({
      usageCore,
      storageUsageCacheKey: 'test:m1-minidom',
      isDestroyed: () => false,
      getHomeLayout: () => 'studio',
      getLang: () => 'zh-CN',
      uiText: (l) => locales.getUiStrings(l),
      getDisplayName: () => 'Dev',
      ensureHooks: () => null,
      canMountRealCanvas: () => true,
      setAttrIfChanged: (el, k, v) => el?.setAttribute?.(k, v),
      runGuardedMut: (fn) => fn(),
    });

    ctl.renderHomePanel(true);
    const wrap = home.querySelector('.ag-cs-home-heat-wrap');
    const heat = home.querySelector('.ag-cs-home-heat');
    const tip = home.querySelector('.ag-cs-home-heat-hint');
    const cells = heat.querySelectorAll('.ag-cs-home-heat-cell');

    // Simulate 320px container scrolled to far right: wrap viewport is [13..307] (width 294), heat starts at -263 (width 570)
    wrap.clientWidth = 294;
    wrap.clientLeft = 0;
    wrap.scrollLeft = 296;
    wrap.getBoundingClientRect = () => ({ left: 13, right: 307, width: 294, top: 100, bottom: 190, height: 90 });
    heat.clientWidth = 570;
    heat.clientHeight = 75;
    heat.getBoundingClientRect = () => ({ left: -263, right: 307, width: 570, top: 114, bottom: 189, height: 75 });
    tip.offsetWidth = 118;
    tip.offsetHeight = 23;

    // Hover leftmost visible cell at cL = 286 (unclamped left would be 231.5 -> 44.5px clipped off left!)
    const targetCell = cells[cells.length - 1];
    targetCell.offsetLeft = 286;
    targetCell.offsetTop = 0;
    targetCell.offsetWidth = 9;
    targetCell.offsetHeight = 9;
    heat.dispatch('mouseover', { target: targetCell });

    assert.equal(tip.getAttribute('data-shown'), 'true');
    const m = /^translate3d\((-?\d+)px,(-?\d+)px,0\)$/.exec(tip.style.transform);
    assert.ok(m, `Expected translate3d transform, got ${tip.style.transform}`);
    const left = Number(m[1]);
    // Grid-local visible range is [13 - (-263), 307 - (-263)] = [276, 570]
    assert.ok(left >= 276, `Clamped left (${left}) must be >= visible viewport left (276)`);
    assert.ok(left + 118 <= 570, `Clamped right (${left + 118}) must be <= visible viewport right (570)`);

    // Programmatic scroll event at unchanged scrollLeft does NOT clobber hover; actual scroll hides tooltip
    wrap.dispatch('scroll');
    assert.equal(tip.getAttribute('data-shown'), 'true', 'Unchanged scrollLeft event must not clobber active tooltip');
    wrap.scrollLeft = 240;
    wrap.dispatch('scroll');
    assert.equal(tip.getAttribute('data-shown'), null, 'Scroll event with changed scrollLeft must hide heatmap tooltip');
    ctl.dispose();
  } finally {
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevLs === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevLs;
    if (prevRaf === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = prevRaf;
    if (prevCancelRaf === undefined) delete globalThis.cancelAnimationFrame; else globalThis.cancelAnimationFrame = prevCancelRaf;
  }
});
