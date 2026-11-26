import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cdp = require(path.join(ROOT, 'cdp.js'));

function relLum(hex) {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const [r, g, b] = [0, 2, 4]
    .map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const l1 = relLum(hexA);
  const l2 = relLum(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extractTokenBlock(css) {
  const start = css.indexOf('/* Direction A: Native Blend UI design tokens');
  assert.ok(start >= 0, 'style.css must contain Direction A token section');
  const end = css.indexOf('&[data-ag-cs-corners="sharp"]', start);
  assert.ok(end > start, 'Direction A token section must sit before corners/business rules');
  return css.slice(start, end);
}

test('style.css Direction A --ag-ui-* tokens cover dark/light dual selectors, host color-mix, 5 model camps (global + pane), WCAG contrast, and CSSOM hygiene', () => {
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');

  // 1) Global style.css hygiene gates
  assert.equal(css.charCodeAt(0) === 0xfeff, false, 'style.css must have 0 UTF-8 BOM');
  assert.equal(css.includes('\r\n'), false, 'style.css must use LF line endings only');
  assert.equal(/[^\x00-\x7F]/.test(css), false, 'style.css must remain 100% pure ASCII');
  assert.equal(/:has\(/.test(css), false, 'style.css must contain 0 :has() selectors');
  assert.equal(css.includes('-webkit-mask:var(--_m0)'), false, 'style.css must not contain CSSOM-dropped -webkit-mask');
  assert.equal(css.includes('background:var(--_x0)'), false, 'style.css must not contain background:var(--_x0) CSSOM trap');
  assert.equal(/\bbackground\s*:\s*var\(--ag-ui-/.test(css), false, 'Direction A rules must not use background:var(--ag-ui-*) shorthand trap');

  let braceDepth = 0;
  for (const ch of css) {
    if (ch === '{') braceDepth++;
    else if (ch === '}') braceDepth--;
    assert.ok(braceDepth >= 0, 'style.css braces must never underflow');
  }
  assert.equal(braceDepth, 0, 'style.css braces must be balanced');

  const block = extractTokenBlock(css);

  // 2) Required dark default tokens
  const requiredTokens = [
    '--ag-ui-bg:#0E0E11;',
    '--ag-ui-surface-1:#17171B;',
    '--ag-ui-surface-2:#1C1C21;',
    '--ag-ui-border:rgba(255,255,255,.08);',
    '--ag-ui-border-strong:rgba(255,255,255,.14);',
    '--ag-ui-hover:rgba(255,255,255,.06);',
    '--ag-ui-fg:#EDEDEF;',
    '--ag-ui-fg-secondary:#A1A1AA;',
    '--ag-ui-fg-muted:#8E8E97;',
    '--ag-ui-accent:#6EA0F7;',
    '--ag-ui-accent-soft:color-mix(in srgb,var(--ag-ui-accent) 12%,transparent);',
    '--ag-ui-accent-border:color-mix(in srgb,var(--ag-ui-accent) 32%,transparent);',
    '--ag-ui-accent-fg:#0E0E11;',
    "--ag-ui-font-sans:'Inter','PingFang SC','Segoe UI Variable','Noto Sans SC',-apple-system,system-ui,sans-serif;",
    '--ag-ui-font-num:tabular-nums;',
    '--ag-ui-r-sm:8px;',
    '--ag-ui-r-md:12px;',
    '--ag-ui-r-lg:14px;',
    '--ag-ui-shadow-pop:0 12px 32px rgba(0,0,0,.45);',
    '& .ag-ui-tabular{font-variant-numeric:tabular-nums;}',
  ];
  for (const tok of requiredTokens) {
    assert.ok(block.includes(tok), `Direction A dark block must define ${tok}`);
  }

  // 3) Light dual selector tokens
  const lightDualHeader = '&[data-ag-cs-theme="light"],&>body:is(.theme-light,.light-theme,.light){';
  const lightStart = block.indexOf(lightDualHeader);
  assert.ok(lightStart >= 0, 'Direction A must define light tokens on dual selector');
  const lightEnd = block.indexOf('}', lightStart);
  const lightBlock = block.slice(lightStart, lightEnd + 1);
  for (const tok of [
    '--ag-ui-bg:#F7F7F8;',
    '--ag-ui-surface-1:#FFFFFF;',
    '--ag-ui-surface-2:#FFFFFF;',
    '--ag-ui-border:rgba(0,0,0,.08);',
    '--ag-ui-border-strong:rgba(0,0,0,.14);',
    '--ag-ui-hover:rgba(0,0,0,.04);',
    '--ag-ui-fg:#18181B;',
    '--ag-ui-fg-secondary:#52525B;',
    '--ag-ui-fg-muted:#6B6B74;',
    '--ag-ui-accent:#2F6BD8;',
    '--ag-ui-accent-soft:color-mix(in srgb,var(--ag-ui-accent) 12%,transparent);',
    '--ag-ui-accent-border:color-mix(in srgb,var(--ag-ui-accent) 32%,transparent);',
    '--ag-ui-accent-fg:#FFFFFF;',
    '--ag-ui-shadow-pop:0 12px 32px rgba(0,0,0,.12);',
  ]) {
    assert.ok(lightBlock.includes(tok), `Direction A light block must define ${tok}`);
  }

  // 4) palette="host" color-mix derivation in dark & light
  assert.ok(
    block.includes('&[data-ag-cs-palette="host"],&[data-ag-cs-palette="host"]>body{'),
    'Direction A must derive dark tokens for palette="host"'
  );
  assert.ok(
    block.includes('&[data-ag-cs-palette="host"][data-ag-cs-theme="light"],&[data-ag-cs-palette="host"]>body:is(.theme-light,.light-theme,.light){'),
    'Direction A must derive light tokens for palette="host" on dual selector'
  );
  for (const hostVar of ['var(--background,#0E0E11)', 'var(--card,#17171B)', 'var(--foreground,#EDEDEF)', 'var(--background,#F7F7F8)', 'var(--card,#FFFFFF)', 'var(--foreground,#18181B)']) {
    assert.ok(block.includes(hostVar), `palette="host" must reference host variable with fallback: ${hostVar}`);
  }

  // 5) All 5 model camps for both global html[data-ag-cs-model-camp] and per-pane [data-ag-cs-pane-camp], dark & light
  const darkCamps = {
    gemini: '#6EA0F7',
    antigravity: '#6EA0F7',
    claude: '#E08A5F',
    openai: '#5FB98E',
    deepseek: '#8B96F8',
  };
  const lightCamps = {
    gemini: '#2F6BD8',
    antigravity: '#2F6BD8',
    claude: '#C2603A',
    openai: '#2E8B62',
    deepseek: '#4F5BD5',
  };

  for (const [camp, hex] of Object.entries(darkCamps)) {
    assert.ok(
      new RegExp(`&\\[data-ag-cs-model-camp="${camp}"\\][^{]*\\{[^}]*--ag-ui-accent:${hex};`).test(block),
      `Global dark accent for ${camp} must be ${hex}`
    );
    assert.ok(
      new RegExp(`& \\[data-ag-cs-pane-camp="${camp}"\\][^{]*\\{[^}]*--ag-ui-accent:${hex};`).test(block),
      `Per-pane dark accent for ${camp} must be ${hex}`
    );
  }
  for (const [camp, hex] of Object.entries(lightCamps)) {
    assert.ok(
      new RegExp(`&\\[data-ag-cs-theme="light"\\]\\[data-ag-cs-model-camp="${camp}"\\][^{]*\\{[^}]*--ag-ui-accent:${hex};`).test(block),
      `Global light (html attr) accent for ${camp} must be ${hex}`
    );
    assert.ok(
      new RegExp(`&\\[data-ag-cs-model-camp="${camp}"\\]>body:is\\(\\.theme-light,\\.light-theme,\\.light\\)[^{]*\\{[^}]*--ag-ui-accent:${hex};`).test(block),
      `Global light (body class) accent for ${camp} must be ${hex}`
    );
    const paneLightStart = block.lastIndexOf(lightDualHeader);
    assert.ok(paneLightStart > lightStart, 'Direction A must define light per-pane camp accents on dual selector');
    const paneLightBlock = block.slice(paneLightStart);
    assert.ok(
      new RegExp(`& \\[data-ag-cs-pane-camp="${camp}"\\][^{]*\\{[^}]*--ag-ui-accent:${hex};`).test(paneLightBlock),
      `Per-pane light accent for ${camp} must be ${hex}`
    );
  }

  // Per-pane recomputation of soft/border so split panes with different models do not inherit parent's resolved accent-soft
  assert.ok(
    block.includes('& [data-ag-cs-pane-camp]{--ag-ui-accent-soft:color-mix(in srgb,var(--ag-ui-accent) 12%,transparent);--ag-ui-accent-border:color-mix(in srgb,var(--ag-ui-accent) 32%,transparent);}'),
    'Per-pane [data-ag-cs-pane-camp] must recompute --ag-ui-accent-soft and --ag-ui-accent-border from pane --ag-ui-accent'
  );

  // 6) Zero colored glow in Direction A token block
  const shadowDecls = [...block.matchAll(/--ag-ui-shadow-[a-z0-9-]+:([^;]+);/g)].map((m) => m[1]);
  assert.ok(shadowDecls.length >= 2, 'Direction A must define dark and light neutral pop shadow');
  for (const s of shadowDecls) {
    assert.ok(/^0 \d+px \d+px rgba\(0,0,0,\.\d+\)$/.test(s.trim()), `Shadow must be neutral black only (zero colored glow), got: ${s}`);
  }

  // 7) WCAG contrast gates
  assert.ok(contrastRatio('#8E8E97', '#17171B') >= 4.5, 'Dark fg-muted on surface-1 must be >= 4.5:1');
  assert.ok(contrastRatio('#8E8E97', '#1C1C21') >= 4.5, 'Dark fg-muted on surface-2 must be >= 4.5:1');
  assert.ok(contrastRatio('#6B6B74', '#FFFFFF') >= 4.5, 'Light fg-muted on surface-1 must be >= 4.5:1');
  for (const [camp, hex] of Object.entries(lightCamps)) {
    const ratio = contrastRatio(hex, '#FFFFFF');
    assert.ok(ratio >= 3.0, `Light accent ${camp} (${hex}) on #FFFFFF must be >= 3:1, got ${ratio.toFixed(2)}`);
  }
  for (const [camp, hex] of Object.entries(darkCamps)) {
    const ratio = contrastRatio(hex, '#0E0E11');
    assert.ok(ratio >= 4.5, `Dark accent ${camp} (${hex}) with fg #0E0E11 must be >= 4.5:1, got ${ratio.toFixed(2)}`);
  }

  // 8) minifyCss preserves Direction A tokens cleanly
  const minified = cdp.minifyCss(css);
  assert.ok(minified.includes('--ag-ui-bg:#0E0E11'), 'minifyCss must preserve --ag-ui-bg');
  assert.ok(minified.includes('color-mix(in srgb,var(--ag-ui-accent) 12%,transparent)'), 'minifyCss must preserve color-mix spaces');
  assert.ok(minified.includes('data-ag-cs-model-camp="deepseek"'), 'minifyCss must preserve model camp selectors');
});

function createCampHarness() {
  class MiniEl {
    constructor(tag = 'div', attrs = {}, text = '') {
      this.nodeType = 1;
      this.tagName = tag.toUpperCase();
      this.attrs = new Map();
      this.children = [];
      this.childNodes = [];
      this.parentElement = null;
      this.parentNode = null;
      this.hidden = false;
      this._text = text;
      this.style = {
        _m: new Map(),
        setProperty(k, v) { this._m.set(k, String(v)); },
        getPropertyValue(k) { return this._m.get(k) || ''; },
        removeProperty(k) { this._m.delete(k); },
      };
      this.classList = {
        _s: new Set(),
        add: (...cs) => { cs.forEach((c) => c && this.classList._s.add(c)); this._syncCls(); },
        remove: (...cs) => { cs.forEach((c) => this.classList._s.delete(c)); this._syncCls(); },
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
      while (cur) {
        if (cur === doc.documentElement) return true;
        cur = cur.parentElement;
      }
      return false;
    }
    get textContent() {
      return this.children.length ? this.children.map((c) => c.textContent).join('') : this._text;
    }
    set textContent(v) { this._text = String(v ?? ''); this.children = []; this.childNodes = []; }
    get firstChild() { return this.childNodes[0] || null; }
    get firstElementChild() { return this.children[0] || null; }
    get lastElementChild() { return this.children[this.children.length - 1] || null; }
    get innerHTML() { return this._html || ''; }
    set innerHTML(v) {
      this._html = String(v ?? '');
      this.children = [];
      this.childNodes = [];
      if (this._html.trim()) this.appendChild(new MiniEl('span'));
    }
    cloneNode() { return new MiniEl(this.tagName.toLowerCase(), Object.fromEntries(this.attrs), this._text); }
    setAttribute(k, v) {
      const s = String(v);
      this.attrs.set(k, s);
      if (k === 'class') {
        this.classList._s.clear();
        s.split(/\s+/).filter(Boolean).forEach((c) => this.classList._s.add(c));
      }
    }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    hasAttribute(k) { return this.attrs.has(k); }
    removeAttribute(k) { this.attrs.delete(k); }
    appendChild(child) {
      if (child.parentElement) child.remove();
      child.parentElement = this;
      child.parentNode = this;
      this.children.push(child);
      this.childNodes.push(child);
      return child;
    }
    insertBefore(child, ref) {
      if (!ref) return this.appendChild(child);
      if (child.parentElement) child.remove();
      child.parentElement = this;
      child.parentNode = this;
      const idx = this.children.indexOf(ref);
      if (idx < 0) { this.children.push(child); this.childNodes.push(child); }
      else { this.children.splice(idx, 0, child); this.childNodes.splice(idx, 0, child); }
      return child;
    }
    prepend(child) {
      if (child.parentElement) child.remove();
      child.parentElement = this;
      child.parentNode = this;
      this.children.unshift(child);
      this.childNodes.unshift(child);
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
    getBoundingClientRect() { return { left: 0, top: 0, width: 640, height: 120, right: 640, bottom: 120 }; }
    getClientRects() { return [this.getBoundingClientRect()]; }
    addEventListener() {}
    removeEventListener() {}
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
      while (cur) { if (cur.matches(sel)) return cur; cur = cur.parentElement; }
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
  }

  function matchSimple(el, part) {
    if (!part) return false;
    let rest = part;
    const tagM = rest.match(/^[a-zA-Z0-9_-]+/);
    if (tagM) {
      if (el.tagName !== tagM[0].toUpperCase()) return false;
      rest = rest.slice(tagM[0].length);
    }
    for (const m of rest.matchAll(/#([a-zA-Z0-9_-]+)/g)) {
      if (el.id !== m[1]) return false;
    }
    for (const m of rest.matchAll(/\.([a-zA-Z0-9_-]+)/g)) {
      if (!el.classList.contains(m[1])) return false;
    }
    for (const m of rest.matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/g)) {
      const attr = m[1].trim();
      if (m[2] !== undefined) {
        if (el.getAttribute(attr) !== m[2]) return false;
      } else if (!el.hasAttribute(attr)) {
        return false;
      }
    }
    return true;
  }

  const docListeners = new Map();
  const winListeners = new Map();
  const html = new MiniEl('html');
  const head = new MiniEl('head');
  const body = new MiniEl('body');
  html.appendChild(head);
  html.appendChild(body);

  const doc = {
    documentElement: html,
    head,
    body,
    hidden: false,
    activeElement: null,
    createElement: (t) => new MiniEl(t),
    getElementById: (id) => html.querySelector('#' + id),
    querySelector: (s) => html.querySelector(s),
    querySelectorAll: (s) => html.querySelectorAll(s),
    hasFocus: () => true,
    addEventListener: (ev, fn) => {
      if (!docListeners.has(ev)) docListeners.set(ev, new Set());
      docListeners.get(ev).add(fn);
    },
    removeEventListener: (ev, fn) => { docListeners.get(ev)?.delete(fn); },
  };

  const sandbox = {
    window: null,
    globalThis: null,
    document: doc,
    CSS: { supports: () => true },
    location: { pathname: '/conv-1' },
    navigator: { language: 'en-US' },
    performance: { now: () => 1000 },
    Date,
    Math,
    Set,
    Map,
    WeakMap,
    WeakSet,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    Promise,
    JSON,
    console,
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    MutationObserver: class { observe() {} disconnect() {} takeRecords() { return []; } },
    ResizeObserver: class { observe() {} disconnect() {} },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    addEventListener: (ev, fn) => {
      if (!winListeners.has(ev)) winListeners.set(ev, new Set());
      winListeners.get(ev).add(fn);
    },
    removeEventListener: (ev, fn) => { winListeners.get(ev)?.delete(fn); },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  const makePane = (id, modelLabel) => {
    const tilingPane = new MiniEl('div', { 'data-tiling-pane': id });
    const cv = new MiniEl('div', { 'data-testid': 'conversation-view', 'data-cascade-id': id });
    const ib = new MiniEl('div', { 'data-testid': 'agent-input-box' });
    const card = new MiniEl('div', { class: 'surface-composer-card' });
    const btn = new MiniEl('button', { 'data-testid': 'model-selector-trigger' });
    const lbl = new MiniEl('span', {}, modelLabel);
    btn.appendChild(lbl);
    card.appendChild(btn);
    ib.appendChild(card);
    cv.appendChild(ib);
    tilingPane.appendChild(cv);
    return { tilingPane, cv, ib, card, btn, lbl };
  };

  return { sandbox, doc, html, body, docListeners, makePane };
}

test('ui-runtime syncComposers stamps html[data-ag-cs-model-camp] for all 5 camps, keeps split panes independent, and cleans up on destroy & REMOVE_EXPRESSION', () => {
  const { sandbox, doc, html, body, docListeners, makePane } = createCampHarness();
  const expr = cdp.buildInjectExpression({
    ...cdp.DEFAULT_CONFIG,
    mascot: 'off',
    homeLayout: 'off',
    telemetryBar: 'off',
    smoothCaret: false,
    effortSliderModule: 'off',
    thoughtTranslate: 'off',
    omniModule: 'off',
    sidebarStudio: 'off',
    hostLocalization: 'off',
  });

  const p1 = makePane('pane-1', 'Gemini 4 Neon (High)');
  const p2 = makePane('pane-2', 'Claude Opus 4.6 (Thinking)');
  body.appendChild(p1.tilingPane);
  body.appendChild(p2.tilingPane);

  vm.runInContext(expr, sandbox);
  const api = sandbox.window.__agPrism;
  assert.ok(api, 'Prism runtime must mount');

  // Initial split view: pane 1 is primary (gemini), pane 2 is claude
  assert.equal(html.getAttribute('data-ag-cs-model-camp'), 'gemini', 'html must track primary pane camp (gemini)');
  assert.equal(p1.cv.getAttribute('data-ag-cs-pane-camp'), 'gemini', 'Left pane carries gemini camp');
  assert.equal(p1.tilingPane.getAttribute('data-ag-cs-pane-camp'), 'gemini', 'Left tiling pane carries gemini camp');
  assert.equal(p2.cv.getAttribute('data-ag-cs-pane-camp'), 'claude', 'Right pane carries claude camp');
  assert.equal(p2.tilingPane.getAttribute('data-ag-cs-pane-camp'), 'claude', 'Right tiling pane carries claude camp');

  // Focusing/clicking pane 2 switches html global camp to claude while preserving left pane gemini
  doc.activeElement = p2.card;
  for (const fn of docListeners.get('pointerdown') || []) fn({ target: p2.card, clientX: 10, clientY: 10 });
  api.sync();
  assert.equal(html.getAttribute('data-ag-cs-model-camp'), 'claude', 'Switching active pane to right pane updates html model camp to claude');
  assert.equal(p1.cv.getAttribute('data-ag-cs-pane-camp'), 'gemini', 'Left pane stays gemini');
  assert.equal(p2.cv.getAttribute('data-ag-cs-pane-camp'), 'claude', 'Right pane stays claude');

  // Verify remaining 3 camps: openai, deepseek, antigravity
  const cases = [
    ['GPT-5.4 (High)', 'openai'],
    ['DeepSeek R1', 'deepseek'],
    ['Orchestrator (Auto)', 'antigravity'],
  ];
  for (const [label, expected] of cases) {
    p2.lbl.textContent = label;
    api.sync();
    assert.equal(html.getAttribute('data-ag-cs-model-camp'), expected, `Label "${label}" must map html model camp to "${expected}"`);
    assert.equal(p2.cv.getAttribute('data-ag-cs-pane-camp'), expected, `Label "${label}" must map pane camp to "${expected}"`);
  }

  // destroy() clears data-ag-cs-model-camp and data-ag-cs-pane-camp
  api.destroy();
  assert.equal(html.hasAttribute('data-ag-cs-model-camp'), false, 'destroy() must remove data-ag-cs-model-camp from <html>');
  assert.equal(p1.cv.hasAttribute('data-ag-cs-pane-camp'), false, 'destroy() must remove data-ag-cs-pane-camp from pane 1');
  assert.equal(p2.cv.hasAttribute('data-ag-cs-pane-camp'), false, 'destroy() must remove data-ag-cs-pane-camp from pane 2');

  // REMOVE_EXPRESSION also cleans stale data-ag-cs-model-camp
  html.setAttribute('data-ag-cs-model-camp', 'deepseek');
  vm.runInContext(cdp.REMOVE_EXPRESSION, sandbox);
  assert.equal(html.hasAttribute('data-ag-cs-model-camp'), false, 'REMOVE_EXPRESSION must strip data-ag-cs-model-camp');
});
