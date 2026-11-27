import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const BRIDGE_PATH = path.join(ROOT, 'pulse-vial-bridge.js');
const INLINE_FALLBACK_PATH = path.join(ROOT, 'vendor', 'pulse-dashboard', 'inline-fallback.js');
const bridgeMod = require(BRIDGE_PATH);
const inlineFallbackMod = require(INLINE_FALLBACK_PATH);
const cdp = require(path.join(ROOT, 'cdp.js'));
const locales = require(path.join(ROOT, 'i18n-locales.js'));
const usageCore = require(path.join(ROOT, 'usage-core.js'));

function createPulseMockEnv({
  lang = 'en',
  percent = '46%',
  cardOpen = true,
  speedOpen = false,
  nativeCard = false,
  inlineWidgetDom = false,
} = {}) {
  const attrs = new WeakMap();
  const styles = new WeakMap();
  const listeners = new WeakMap();
  const winListeners = new Map();
  const docListeners = new Map();
  let clipboardText = '';

  const makeEl = (tag) => {
    const a = new Map();
    const s = new Map();
    const l = new Map();
    const kids = [];
    let text = '';
    const el = {
      nodeType: 1,
      tagName: String(tag || 'DIV').toUpperCase(),
      parentNode: null,
      get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; },
      children: kids,
      get firstChild() { return kids[0] || null; },
      get nextSibling() {
        if (!this.parentNode) return null;
        const i = this.parentNode.children.indexOf(this);
        return i >= 0 ? this.parentNode.children[i + 1] || null : null;
      },
      get isConnected() {
        let cur = this;
        while (cur) { if (cur._root || cur._shadow) return true; cur = cur.parentNode; }
        return false;
      },
      hidden: false,
      shadowRoot: null,
      get id() { return a.get('id') || ''; },
      set id(v) { if (v) a.set('id', String(v)); else a.delete('id'); },
      get className() { return a.get('class') || ''; },
      set className(v) { a.set('class', String(v || '')); },
      classList: {
        contains(c) { return String(a.get('class') || '').split(/\s+/).includes(c); },
        add(...cs) {
          const cur = new Set(String(a.get('class') || '').split(/\s+/).filter(Boolean));
          for (const c of cs) cur.add(c);
          a.set('class', [...cur].join(' '));
        },
      },
      style: {
        setProperty(k, v) { s.set(k, String(v)); },
        getPropertyValue(k) { return s.get(k) || ''; },
        removeProperty(k) { s.delete(k); },
        get width() { return s.get('width') || ''; },
        set width(v) { s.set('width', String(v)); },
        get display() { return s.get('display') || ''; },
        set display(v) { s.set('display', String(v)); },
        get left() { return s.get('left') || ''; },
        set left(v) { s.set('left', String(v)); },
        get right() { return s.get('right') || ''; },
        set right(v) { s.set('right', String(v)); },
      },
      get textContent() { return kids.length ? kids.map((c) => c.textContent).join('') : text; },
      set textContent(v) { kids.length = 0; text = String(v ?? ''); },
      setAttribute(k, v) { a.set(k, String(v)); },
      getAttribute(k) { return a.has(k) ? a.get(k) : null; },
      hasAttribute(k) { return a.has(k); },
      removeAttribute(k) { a.delete(k); },
      appendChild(c) {
        if (!c) return c;
        if (c.parentNode) c.remove();
        c.parentNode = el;
        kids.push(c);
        return c;
      },
      insertBefore(c, ref) {
        if (!c) return c;
        if (c.parentNode) c.remove();
        c.parentNode = el;
        const idx = ref ? kids.indexOf(ref) : -1;
        if (idx >= 0) kids.splice(idx, 0, c);
        else kids.push(c);
        return c;
      },
      remove() {
        if (!el.parentNode) return;
        const idx = el.parentNode.children.indexOf(el);
        if (idx >= 0) el.parentNode.children.splice(idx, 1);
        el.parentNode = null;
      },
      attachShadow() {
        const sr = makeEl('shadow-root');
        sr._shadow = true;
        el.shadowRoot = sr;
        return sr;
      },
      addEventListener(ev, fn) { if (!l.has(ev)) l.set(ev, new Set()); l.get(ev).add(fn); },
      removeEventListener(ev, fn) { l.get(ev)?.delete(fn); },
      dispatchEvent(ev) {
        const e = typeof ev === 'string' ? { type: ev, target: el, preventDefault() {}, stopPropagation() {} } : ev;
        if (!e.target) e.target = el;
        for (const fn of [...(l.get(e.type) || [])]) fn(e);
        return true;
      },
      contains(other) { let c = other; while (c) { if (c === el) return true; c = c.parentNode; } return false; },
      matches(sel) {
        return String(sel).split(',').map((p) => p.trim()).filter(Boolean).some((p) => {
          if (p.startsWith('#')) return el.id === p.slice(1);
          if (p.startsWith('.')) return el.classList.contains(p.slice(1));
          const dotM = p.match(/^([a-z0-9_-]+)\.([a-z0-9_.-]+)$/i);
          if (dotM) {
            return el.tagName === dotM[1].toUpperCase() && dotM[2].split('.').every((c) => el.classList.contains(c));
          }
          const notM = p.match(/^([a-z0-9_-]*):not\(\.([a-z0-9_-]+)\)$/i);
          if (notM) {
            if (notM[1] && el.tagName !== notM[1].toUpperCase()) return false;
            return !el.classList.contains(notM[2]);
          }
          const m = p.match(/^([a-z0-9_-]*)\[([^\]=^]+)(\^?="([^"]*)")?\]$/i);
          if (m) {
            if (m[1] && el.tagName !== m[1].toUpperCase()) return false;
            if (!el.hasAttribute(m[2])) return false;
            if (!m[3]) return true;
            return m[3].startsWith('^=') ? String(el.getAttribute(m[2])).startsWith(m[4]) : el.getAttribute(m[2]) === m[4];
          }
          return el.tagName === p.toUpperCase();
        });
      },
      closest(sel) { let c = el; while (c) { if (c.matches?.(sel)) return c; c = c.parentNode; } return null; },
      querySelectorAll(sel) {
        const out = [];
        const parts = String(sel).split(',').map((p) => p.trim()).filter(Boolean);
        const matchChain = (node, chain) => {
          const tokens = chain.replace(/\s*>\s*/g, ' > ').split(/\s+/).filter(Boolean);
          const last = tokens[tokens.length - 1];
          if (last !== '*' && !node.matches?.(last)) return false;
          let cur = node, idx = tokens.length - 2;
          while (idx >= 0) {
            if (tokens[idx] === '>') {
              idx -= 1;
              cur = cur.parentNode;
              if (!cur || (tokens[idx] !== '*' && !cur.matches?.(tokens[idx]))) return false;
              idx -= 1;
            } else {
              let ok = false;
              cur = cur.parentNode;
              while (cur) { if (tokens[idx] === '*' || cur.matches?.(tokens[idx])) { ok = true; break; } cur = cur.parentNode; }
              if (!ok) return false;
              idx -= 1;
            }
          }
          return true;
        };
        const walk = (r) => { for (const c of r.children) { if (parts.some((p) => matchChain(c, p))) out.push(c); walk(c); } };
        walk(el);
        return out;
      },
      querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
      getElementById(id) { return el.querySelector(`#${id}`); },
      getBoundingClientRect: () => ({ left: 100, right: 420, top: 200, bottom: 232, width: 320, height: 32 }),
    };
    attrs.set(el, a);
    styles.set(el, s);
    listeners.set(el, l);
    return el;
  };

  const html = makeEl('html');
  html._root = true;
  if (lang) html.setAttribute('data-ag-cs-lang', lang);
  const body = makeEl('body');
  html.appendChild(body);
  const conv = makeEl('div');
  conv.setAttribute('data-testid', 'conversation-view');
  conv.setAttribute('data-cascade-id', '11111111-2222-4333-8444-555555555555');
  body.appendChild(conv);

  const box = makeEl('div');
  box.setAttribute('data-testid', 'agent-input-box');
  box.className = 'surface-composer-card';
  const editor = makeEl('textarea');
  box.appendChild(editor);
  const footer = makeEl('div');
  footer.className = 'agy-composer-footer';
  box.appendChild(footer);
  conv.appendChild(box);

  const buildHost = (hostId, extraAttrs = {}) => {
    const h = makeEl('div');
    if (hostId) h.id = hostId;
    for (const [k, v] of Object.entries(extraAttrs)) h.setAttribute(k, v);
    const sr = h.attachShadow({ mode: 'open' });

    const bar = makeEl('div');
    bar.className = 'bar';
    const spdChip = makeEl('button');
    spdChip.className = 'chip';
    spdChip.setAttribute('data-card', 'speed');
    if (inlineWidgetDom) {
      const catBadge = makeEl('svg');
      catBadge.className = 'cat-badge';
      spdChip.appendChild(catBadge);
    }
    const tpsEl = makeEl('strong');
    tpsEl.id = 'tps';
    tpsEl.textContent = '71.9';
    const unitEl = makeEl('span');
    if (!inlineWidgetDom) unitEl.className = 'speed-unit';
    unitEl.textContent = 'tok/s';
    spdChip.appendChild(tpsEl);
    spdChip.appendChild(unitEl);

    const ctxChip = makeEl('button');
    ctxChip.className = 'chip';
    ctxChip.setAttribute('data-card', 'context');
    const ring = makeEl('span');
    ring.id = 'context-ring';
    ring.className = 'context-ring';
    const pctEl = makeEl('strong');
    pctEl.id = 'context-percent';
    pctEl.textContent = percent;
    ctxChip.appendChild(ring);
    ctxChip.appendChild(pctEl);
    bar.appendChild(spdChip);
    bar.appendChild(ctxChip);
    sr.appendChild(bar);

    const ctxCard = makeEl('section');
    ctxCard.id = 'context-card';
    ctxCard.className = 'card context-card';
    ctxCard.hidden = !cardOpen;
    if (nativeCard) ctxCard.setAttribute('data-ag-ui-ctx-card', '1');

    if (inlineWidgetDom) {
      const hero = makeEl('div');
      hero.className = 'heading context-hero';
      const cm = makeEl('span');
      cm.id = 'context-model';
      cm.textContent = 'Gemini 4 Neon';
      hero.appendChild(cm);
      const heroRow = makeEl('div');
      heroRow.className = 'context-hero-row';
      const sum = makeEl('strong');
      sum.id = 'context-summary';
      sum.textContent = percent;
      const toks = makeEl('span');
      toks.id = 'context-tokens';
      toks.textContent = '238.1k / 512k';
      heroRow.appendChild(sum);
      heroRow.appendChild(toks);
      const trk = makeEl('div');
      trk.id = 'context-track';
      trk.className = 'track';
      const fl = makeEl('i');
      fl.id = 'context-fill';
      trk.appendChild(fl);
      const qbh = makeEl('div');
      qbh.className = 'quota-bar-head';
      const qd = makeEl('div');
      qd.className = 'quota-details';
      const fiveSec = makeEl('section');
      fiveSec.id = 'five-quota-section';
      const weekSec = makeEl('section');
      weekSec.id = 'week-quota-section';
      qd.appendChild(fiveSec);
      qd.appendChild(weekSec);
      const sib = makeEl('div');
      sib.id = 'quota-siblings';
      const note = makeEl('p');
      note.id = 'context-note';
      ctxCard.appendChild(hero);
      ctxCard.appendChild(heroRow);
      ctxCard.appendChild(trk);
      ctxCard.appendChild(qbh);
      ctxCard.appendChild(qd);
      ctxCard.appendChild(sib);
      ctxCard.appendChild(note);
    } else {
      const hd = makeEl('div');
      hd.className = 'heading';
      const cm = makeEl('span');
      cm.id = 'context-model';
      cm.textContent = 'Gemini 4 Neon';
      hd.appendChild(cm);
      const sum = makeEl('strong');
      sum.id = 'context-summary';
      sum.textContent = percent;
      const toks = makeEl('span');
      toks.id = 'context-tokens';
      toks.textContent = '238.1k / 512k';
      const trk = makeEl('div');
      trk.id = 'context-track';
      trk.className = 'track';
      const fl = makeEl('i');
      fl.id = 'context-fill';
      trk.appendChild(fl);
      const note = makeEl('p');
      note.id = 'context-note';
      ctxCard.appendChild(hd);
      ctxCard.appendChild(sum);
      ctxCard.appendChild(toks);
      ctxCard.appendChild(trk);
      ctxCard.appendChild(note);
    }
    sr.appendChild(ctxCard);

    const spdCard = makeEl('section');
    spdCard.id = 'speed-card';
    spdCard.className = 'card';
    spdCard.hidden = !speedOpen;
    if (inlineWidgetDom) {
      const sh = makeEl('div');
      sh.className = 'heading speed-hero';
      const lr = makeEl('strong');
      lr.id = 'latest-rate';
      lr.textContent = '71.9';
      const lu = makeEl('span');
      lu.id = 'latest-unit';
      lu.className = 'speed-unit';
      lu.textContent = 'tok/s';
      sh.appendChild(lr);
      sh.appendChild(lu);
      const stDl = makeEl('dl');
      stDl.className = 'stats-grid speed-stats';
      const cell1 = makeEl('div');
      const srVal = makeEl('strong');
      srVal.id = 'session-rate';
      srVal.textContent = '74.0';
      cell1.appendChild(srVal);
      const cell2 = makeEl('div');
      cell2.id = 'ttft-cell';
      const ttVal = makeEl('strong');
      ttVal.id = 'ttft';
      ttVal.textContent = '0.45s';
      cell2.appendChild(ttVal);
      const cell3 = makeEl('div');
      const pkVal = makeEl('strong');
      pkVal.id = 'peak-rate';
      pkVal.textContent = '99.0';
      cell3.appendChild(pkVal);
      stDl.appendChild(cell1);
      stDl.appendChild(cell2);
      stDl.appendChild(cell3);
      const meta = makeEl('div');
      meta.id = 'speed-meta';
      meta.className = 'speed-meta';
      const foot = makeEl('div');
      foot.id = 'speed-foot';
      foot.className = 'speed-foot';
      spdCard.appendChild(sh);
      spdCard.appendChild(stDl);
      spdCard.appendChild(meta);
      spdCard.appendChild(foot);
    } else {
      const sh = makeEl('div');
      sh.className = 'heading';
      const shT = makeEl('span');
      shT.setAttribute('data-fb-i18n', 'speedTitle');
      sh.appendChild(shT);
      const dl = makeEl('dl');
      const dt1 = makeEl('dt');
      dt1.setAttribute('data-fb-i18n', 'speedTpsLabel');
      const dd1 = makeEl('dd');
      dd1.id = 'latest-rate';
      const dt2 = makeEl('dt');
      dt2.setAttribute('data-fb-i18n', 'speedTtftLabel');
      const dd2 = makeEl('dd');
      dd2.id = 'ttft';
      dl.appendChild(dt1);
      dl.appendChild(dd1);
      dl.appendChild(dt2);
      dl.appendChild(dd2);
      spdCard.appendChild(sh);
      spdCard.appendChild(dl);
    }
    sr.appendChild(spdCard);
    return h;
  };

  const host = buildHost('ag-pulse-status-bar');
  footer.appendChild(host);

  let rafCount = 0;
  const doc = {
    hidden: false,
    documentElement: html,
    body,
    activeElement: null,
    createElement: makeEl,
    createElementNS: (_ns, t) => makeEl(t),
    getElementById: (id) => html.getElementById(id),
    querySelector: (sel) => html.querySelector(sel),
    querySelectorAll: (sel) => html.querySelectorAll(sel),
    addEventListener(ev, fn) { if (!docListeners.has(ev)) docListeners.set(ev, new Set()); docListeners.get(ev).add(fn); },
    removeEventListener(ev, fn) { docListeners.get(ev)?.delete(fn); },
    dispatch(ev, pl = {}) { for (const fn of [...(docListeners.get(ev) || [])]) fn({ type: ev, ...pl }); },
  };
  const win = {
    document: doc,
    innerWidth: 1280,
    location: { pathname: '/c/11111111-2222-4333-8444-555555555555' },
    navigator: { language: lang || 'en', clipboard: { writeText: (t) => { clipboardText = String(t); } } },
    Event: class { constructor(type, opts) { this.type = type; Object.assign(this, opts); } },
    __agPulseRuntimeVersion: 'pulse-runtime-v091-intact',
    __agCsUsageCore: usageCore,
    __agCsLocales: locales,
    requestAnimationFrame() { rafCount += 1; return rafCount; },
    cancelAnimationFrame() {},
    addEventListener(ev, fn) { if (!winListeners.has(ev)) winListeners.set(ev, new Set()); winListeners.get(ev).add(fn); },
    removeEventListener(ev, fn) { winListeners.get(ev)?.delete(fn); },
    dispatch(ev, pl = {}) { for (const fn of [...(winListeners.get(ev) || [])]) fn({ type: ev, ...pl }); },
  };

  return {
    html, body, conv, box, editor, footer, host, doc, win,
    makeEl, buildHost,
    getPulseHost: () => host,
    getRafCount: () => rafCount,
    getClipboard: () => clipboardText,
  };
}

test('pulse-vial-bridge stays <= 50,000 B (Direction A card redesign, top-row buttons, standalone external speed-card takeover CSS, and split-pane trigger scoping; Ch1 < 450,000 B), avoids innerHTML, and supports UMD + CJS', () => {
  const src = fs.readFileSync(BRIDGE_PATH, 'utf8');
  const byteSize = Buffer.byteLength(src, 'utf8');
  assert.ok(
    byteSize <= 50_000,
    `pulse-vial-bridge.js must stay <= 50,000 B (Direction A card redesign, standalone external speed-card takeover CSS, and split-pane trigger scoping while Ch1 stays < 450,000 B), got ${byteSize} B`
  );
  const ch1Bytes = Buffer.byteLength(cdp.buildInjectExpression(cdp.DEFAULT_CONFIG), 'utf8');
  assert.ok(ch1Bytes < 450_000, `Ch1 default bundle must stay < 450,000 B after retiring vial-core.js, got ${ch1Bytes} B`);
  assert.equal(/innerHTML|outerHTML|insertAdjacentHTML/.test(src), false, 'Must never use innerHTML');
  assert.equal(/\brequestAnimationFrame\b/.test(src), false, 'Must never schedule rAF loops');
  assert.equal(typeof bridgeMod.mountPulseVialBridge, 'function');
  assert.equal(typeof bridgeMod.resolveComposerStrings, 'function');

  const sandbox = {};
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  vm.runInNewContext(src, sandbox);
  assert.equal(typeof sandbox.__agCsPulseVialBridge?.mountPulseVialBridge, 'function');
});

test('peaceful coexistence: preserves #ag-pulse-status-bar, __agPulseRuntimeVersion, and all 8 original render IDs', async () => {
  const env = createPulseMockEnv({ lang: 'en', percent: '52%', cardOpen: true });
  const originalHost = env.getPulseHost();
  const sr = originalHost.shadowRoot;
  let lastInput = null;
  env.win.agPulseHost = {
    getMetrics: async (input) => {
      lastInput = input;
      return {
        connection: 'live',
        speed: {
          tps: 58.6,
          latestTps: 64.2,
          ttftSeconds: 0.76,
          rounds: 3,
          context: { usedTokens: 133120, maxTokens: 256000, usedFraction: 0.52, model: 'Claude Opus 4.6', sampledAt: new Date().toISOString() },
        },
      };
    },
  };

  const bridge = bridgeMod.mountPulseVialBridge({ win: env.win, doc: env.doc, autoPoll: false, allowMultiple: true });
  try {
    const st = await bridge.sync();
    assert.equal(env.doc.getElementById('ag-pulse-status-bar'), originalHost, 'Host node must not be replaced');
    assert.equal(env.win.__agPulseRuntimeVersion, 'pulse-runtime-v091-intact', 'Runtime version must remain untouched');
    assert.equal(lastInput?.conversationId, '11111111-2222-4333-8444-555555555555', 'Must pass valid conversationId GUID');

    const requiredIds = [
      'context-percent', 'context-ring', 'context-summary', 'context-tokens',
      'context-model', 'context-note', 'context-fill', 'context-track',
    ];
    for (const id of requiredIds) {
      const node = sr.getElementById(id);
      assert.ok(node, `Original #${id} must never be deleted from shadowRoot`);
      node.style.setProperty('--test-noop', '1');
    }
    assert.equal(st.attached, true);
    assert.equal(st.camp, 'claude');
    assert.equal(st.critical, false);
    assert.equal(st.streaming, true);
    assert.equal(st.rafActive, false);
  } finally {
    bridge.destroy();
  }
});

test('composer polls at 3s closed and 2s open despite repeated DOM mutations', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const env = createPulseMockEnv({ percent: '84%', cardOpen: false });
  const observers = [];
  env.win.MutationObserver = class {
    constructor(cb) { observers.push(cb); }
    observe() {}
    disconnect() {}
  };
  let calls = 0, fraction = 0.843, reply;
  env.win.agPulseHost = { getMetrics: () => {
    calls++;
    return new Promise(resolve => { reply = () => resolve({
      speed: { context: { usedFraction: fraction, usedTokens: Math.round(fraction * 512000), maxTokens: 512000 } },
    }); });
  } };
  const bridge = bridgeMod.mountPulseVialBridge({ win: env.win, doc: env.doc, allowMultiple: true });
  const flush = async () => { const pending = bridge.sync(); reply(); await pending; };
  try {
    const sr = env.host.shadowRoot;
    const pct = sr.getElementById('context-percent');
    const card = sr.getElementById('context-card');
    await flush();
    assert.equal(calls, 1);
    fraction = 0.785;
    for (let i = 0; i < 5; i++) { t.mock.timers.tick(500); observers[0](); }
    assert.equal(calls, 1);
    t.mock.timers.tick(500);
    assert.equal(calls, 2, 'DOM churn does not delay the closed-bar deadline');
    await flush();
    assert.equal(pct.textContent, '79%');
    pct.textContent = '84%';
    observers[1]();
    assert.equal(pct.textContent, '79%', 'Old or rounded DOM text cannot overwrite the scoped API reading');
    assert.equal(bridge.getDebugState().usedFraction, 0.785);

    card.hidden = false;
    observers[0]();
    assert.equal(calls, 3, 'Opening refreshes immediately');
    await flush();
    fraction = 0.852;
    for (let i = 0; i < 3; i++) { t.mock.timers.tick(500); observers[0](); }
    assert.equal(calls, 3);
    t.mock.timers.tick(500);
    assert.equal(calls, 4, 'The open card retains its 2s deadline');
    await flush();
    assert.equal(pct.textContent, '85%');
    assert.equal(card.querySelector('.ctx-p').textContent, '85%');
  } finally {
    bridge.destroy();
  }
});

test('scoped binding replies paint a paused native bar and popover immediately and ignore older or switched replies', async () => {
  const env = createPulseMockEnv({ percent: '84%' });
  const cid = env.conv.getAttribute('data-cascade-id');
  const other = '00000000-0000-4000-8000-000000000001';
  const requests = [];
  const send = (request, fraction) => env.win.__agPrismMetricsResolve(request.id, {
    connection: 'live', groups: [],
    speed: {
      conversationId: request.input.conversationId,
      context: { usedFraction: fraction, usedTokens: Math.round(fraction * 512000), maxTokens: 512000 },
    },
  });
  let deferred = false;
  env.win.__agPrismMetricsCall = (raw) => {
    const request = JSON.parse(raw);
    requests.push(request);
    if (!deferred) send(request, 0.843);
  };
  const ctrl = inlineFallbackMod.createTelemetryController({ window: env.win, document: env.doc });
  ctrl.sync({ telemetryModule: 'on' });
  await ctrl.refresh();
  const sr = ctrl.getPrimaryBar().shadowRoot;
  const card = sr.getElementById('context-card');
  card.hidden = false;
  const bridge = bridgeMod.mountPulseVialBridge({ win: env.win, doc: env.doc, allowMultiple: true });
  const read = () => sr.getElementById('context-percent').textContent;
  const query = conversationId => env.win.agPulseHost.getMetrics({ conversationId });
  try {
    await bridge.sync();
    assert.equal(read(), '84%');
    env.html.setAttribute('data-ag-cs-win-blur', '1');
    env.win.dispatch('blur');
    assert.equal(bridge.getDebugState().pollIntervalMs, 0);
    deferred = true;
    const earlier = query(cid), earlierRequest = requests.at(-1);
    const latest = query(cid);
    send(requests.at(-1), 0.785);
    await latest;
    assert.equal(env.win.agPulseHost.getLatestSnapshot().speed.context.usedFraction, 0.785);
    assert.equal(read(), '79%');
    assert.equal(card.querySelector('.ctx-p').textContent, '79%');
    send(earlierRequest, 0.843);
    await earlier;
    assert.equal(read(), '79%', 'A delayed lower-sequence response cannot repaint the bar');

    const previousConversation = query(cid), previousRequest = requests.at(-1);
    env.conv.setAttribute('data-cascade-id', other);
    env.win.location.pathname = '/c/' + other;
    assert.equal(env.win.agPulseHost.getLatestSnapshot(), null, 'The new conversation has no reading yet');
    const currentConversation = query(other);
    send(requests.at(-1), 0.32);
    await currentConversation;
    send(previousRequest, 0.852);
    await previousConversation;
    assert.equal(read(), '32%');
    assert.equal(card.querySelector('.ctx-p').textContent, '32%');
  } finally {
    bridge.destroy();
    ctrl.destroy();
  }
});

test('Direction A popover rendering: single progress bar, remaining quota labels, weekly-only group, low-quota warn attr, cache hit toggle, subagent row show/hide, and 0 rAF', async () => {
  const env = createPulseMockEnv({ lang: 'zh-CN', percent: '46%', cardOpen: true, speedOpen: true });
  const now = Date.now();
  let payload = {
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
          '5h': { available: true, remaining: 0.12, resetAt: now + 3600 * 1000 },
        },
      },
      {
        id: 'weekly-only-pool',
        name: 'OpenAI Weekly',
        windows: {
          weekly: { available: true, remaining: 0.55, resetAt: now + 3 * 86400 * 1000 },
        },
      },
    ],
  };
  env.win.agPulseHost = { getMetrics: async () => payload };

  const bridge = bridgeMod.mountPulseVialBridge({ win: env.win, doc: env.doc, autoPoll: false, allowMultiple: true });
  try {
    const st = await bridge.sync();
    assert.equal(st.attached, true);
    assert.equal(st.rafActive, false);
    assert.equal(env.getRafCount(), 0);
    const sr = env.host.shadowRoot;
    const card = sr.getElementById('context-card');

    assert.equal(card.querySelector('.ctx-t')?.textContent, '上下文');
    assert.equal(card.querySelector('.ctx-p')?.textContent, '46%');
    assert.equal(card.querySelector('.ctx-k')?.textContent, '238.1k / 512k');
    assert.equal(sr.getElementById('context-fill').style.width, '46.0%');
    assert.equal(card.querySelectorAll('#context-track > *').length, 1);

    // Subagent row visible when subagents > 0
    const subEl = card.querySelector('[data-ag-pulse-subagents="1"]');
    assert.equal(subEl.hidden, false);
    assert.equal(subEl.textContent, '主会话 1.2M · 子代理(6) 440k');

    // Quotas: remaining labels ("剩"), low-quota warn attr (<=15%), and weekly-only group labeling
    assert.equal(card.querySelector('.q-t')?.textContent, '5 小时额度');
    assert.equal(card.querySelector('.q-c')?.textContent, '缓存命中 90.1%');
    const qRows = card.querySelectorAll('[data-ag-pulse-qgroup]');
    assert.equal(qRows.length, 3);
    assert.equal(qRows[0].hasAttribute('data-quota-low'), false);
    assert.ok(qRows[0].querySelector('.q-m').textContent.startsWith('剩 82%'));
    assert.equal(qRows[0].querySelector('[data-ag-pulse-weekly="1"]').textContent, '本周剩 64%');
    assert.equal(qRows[1].getAttribute('data-quota-low'), '1', 'Remaining 12% (<= 15%) must stamp data-quota-low="1"');
    assert.ok(qRows[1].querySelector('.q-m').textContent.startsWith('剩 12%'));
    assert.equal(qRows[2].getAttribute('data-window'), 'weekly');
    assert.ok(qRows[2].querySelector('.q-m').textContent.startsWith('本周剩 55%'), 'Weekly-only group must label row with weekly template');

    // Fallback delegated calculation (total - own when delegated omitted) & subagent hidden when subagents === 0
    payload = {
      ...payload,
      speed: {
        ...payload.speed,
        cacheHitRate: null,
        taskUsage: { subagents: 3, own: { totalTokens: 500000 }, total: { totalTokens: 820000 } },
      },
      groups: [payload.groups[2]],
    };
    await bridge.sync();
    assert.equal(card.querySelector('.q-c').hidden, true);
    assert.equal(card.querySelector('.q-t').textContent, '周额度', 'When all groups are weekly-only, section title switches to weekly quota');
    assert.equal(subEl.textContent, '主会话 500k · 子代理(3) 320k');

    // 2c: Payload omitting taskUsage must preserve previous taskUsage (aligns with main)
    payload = { ...payload, speed: { ...payload.speed, taskUsage: undefined } };
    await bridge.sync();
    assert.equal(subEl.hidden, false, 'Payload omitting taskUsage must preserve previous subagent row');
    assert.equal(subEl.textContent, '主会话 500k · 子代理(3) 320k');

    // 2c: subagents > 0 with own=0 and delegated=0 renders short "子代理 · N" / "Subagents · N" form
    payload = { ...payload, speed: { ...payload.speed, taskUsage: { subagents: 4, own: { totalTokens: 0 }, delegated: { totalTokens: 0 } } } };
    await bridge.sync();
    assert.equal(subEl.hidden, false);
    assert.equal(subEl.textContent, '子代理 · 4', 'Zero-token subagent payload must render short localized count');
    env.html.setAttribute('data-ag-cs-lang', 'en');
    await bridge.sync();
    assert.equal(subEl.textContent, 'Subagents · 4');
    env.html.setAttribute('data-ag-cs-lang', 'zh-CN');

    payload = { ...payload, speed: { ...payload.speed, taskUsage: { subagents: 0, own: { totalTokens: 500000 } } } };
    await bridge.sync();
    assert.equal(subEl.hidden, true, 'Subagent row must hide when subagents === 0');

    // Speed card: centered latest-turn header, average speed, TTFT, and optional reasoning effort
    assert.equal(sr.getElementById('speed-model')?.textContent, 'Gemini 4 Neon');
    assert.equal(sr.querySelector('.spd-rate')?.textContent, '71.9');
    assert.equal(sr.querySelector('.spd-lat')?.textContent, '最近一轮');
    assert.equal(sr.getElementById('avg-rate')?.textContent, '71.9 tok/s');
    assert.equal(sr.getElementById('speed-effort')?.hidden, true, 'Reasoning effort row hides when model trigger has no effort label');

    const trig = env.makeEl('button');
    trig.setAttribute('data-testid', 'model-selector-trigger');
    const effSpan = env.makeEl('span');
    effSpan.setAttribute('data-ces-eff-label', '超高');
    trig.appendChild(effSpan);
    env.footer.appendChild(trig);
    await bridge.sync();
    assert.equal(sr.getElementById('speed-effort')?.hidden, false, 'Reasoning effort row shows when trigger carries data-ces-eff-label');
    assert.equal(sr.getElementById('speed-effort')?.textContent, '超高');

    // Top-row refresh button immediately triggers sync(); top-row compact icon button works below 80% and highlights >= 80%
    let syncHits = 0;
    const origGet = env.win.agPulseHost.getMetrics;
    env.win.agPulseHost.getMetrics = async (...args) => { syncHits += 1; return origGet(...args); };
    const refBtn = card.querySelector('[data-ag-pulse-refresh="1"]');
    const cmpIcoBtn = card.querySelector('[data-ag-pulse-compact-icon="1"]');
    assert.ok(refBtn && cmpIcoBtn, 'Context card top row must include compact and refresh icon buttons');
    assert.equal(cmpIcoBtn.hasAttribute('data-hot'), false, 'Compact icon button must not be highlighted below 80%');
    cmpIcoBtn.dispatchEvent('click');
    assert.equal(env.editor.value, '/compact', 'Compact icon button must trigger runCompact even below 80%');
    refBtn.dispatchEvent('click');
    await new Promise((r) => setTimeout(r, 10));
    assert.ok(syncHits >= 1, 'Refresh icon button must trigger sync() immediately');

    payload = {
      ...payload,
      speed: { ...payload.speed, context: { ...payload.speed.context, usedTokens: 450560, usedFraction: 0.88 } },
    };
    await bridge.sync();
    assert.equal(cmpIcoBtn.getAttribute('data-hot'), '1', 'Compact icon button must highlight at >= 80%');
    assert.equal(card.querySelector('.pv-cmp')?.hidden, false, 'Full-width compact button must appear at >= 80%');
  } finally {
    bridge.destroy();
  }
});

test('__agPulseExternalBridge contract: mount, render, card, focus host switch, dispose fallback, and prior hook chaining/restore', async () => {
  const env = createPulseMockEnv({ lang: 'en', cardOpen: false });
  let priorCalls = 0;
  const priorHook = () => { priorCalls += 1; };
  env.win.__agPulseExternalBridge = priorHook;

  const hostB = env.buildHost('ag-prism-pulse-bar', { 'data-ag-prism-pulse-bar': 'true' });
  env.footer.appendChild(hostB);

  const bridge = bridgeMod.mountPulseVialBridge({ win: env.win, doc: env.doc, autoPoll: false, allowMultiple: true });
  try {
    await bridge.sync();
    assert.equal(bridge.getActiveHost(), hostB, 'Usable Prism bar takes priority over external bar');

    // Focus switches active host when cards are closed
    env.win.__agPulseExternalBridge({
      event: 'focus',
      host: env.host,
      data: {
        speed: {
          tps: 88.2,
          latestTps: 88.2,
          ttftSeconds: 0.31,
          context: { usedTokens: 192000, maxTokens: 256000, usedFraction: 0.75, model: 'Claude Sonnet 4.6' },
        },
      },
    });
    assert.equal(priorCalls, 1, 'Prior __agPulseExternalBridge hook must be chained');
    assert.equal(bridge.getActiveHost(), env.host, 'focus event must switch active host');
    assert.equal(bridge.getDebugState().camp, 'claude');

    // Render updates metrics on active host
    env.win.__agPulseExternalBridge({
      event: 'render',
      host: env.host,
      data: {
        speed: {
          tps: 61.5,
          latestTps: 61.5,
          ttftSeconds: 0.5,
          context: { usedTokens: 100000, maxTokens: 256000, usedFraction: 0.39, model: 'GPT-5' },
        },
      },
    });
    assert.equal(bridge.getDebugState().camp, 'openai');

    // Card event opens & paints context popover on targeted host
    const cardB = hostB.shadowRoot.getElementById('context-card');
    cardB.hidden = false;
    env.win.__agPulseExternalBridge({
      event: 'card',
      host: hostB,
      open: true,
      data: {
        speed: {
          tps: 55.0,
          context: { usedTokens: 128000, maxTokens: 512000, usedFraction: 0.25, model: 'Gemini 4 Carbon' },
        },
      },
    });
    assert.equal(bridge.getActiveHost(), hostB);
    assert.equal(cardB.querySelector('.ctx-p')?.textContent, '25%');

    // Dispose detaches active host and falls back to remaining connected host
    hostB.remove();
    env.win.__agPulseExternalBridge({ event: 'dispose', host: hostB });
    assert.equal(bridge.getActiveHost(), env.host, 'dispose on active host must detach and attach remaining host');

    bridge.destroy();
    assert.equal(env.win.__agPulseExternalBridge, priorHook, 'destroy() must restore prior __agPulseExternalBridge hook');
    assert.equal(env.host.shadowRoot.querySelector('[data-ag-cs-pulse-style="1"]'), null);
  } finally {
    bridge.destroy();
  }
});

test('cross-closure hot re-injection idempotence: purges legacy orphan nodes and hands off __agCsPulseBridgeInst cleanly without duplicating injected elements', async () => {
  const env = createPulseMockEnv({ lang: 'zh-CN', cardOpen: true });
  const sr = env.host.shadowRoot;
  const card = sr.getElementById('context-card');

  // Seed legacy orphan nodes from an older closure
  const legacyStyle = env.makeEl('style');
  legacyStyle.setAttribute('data-ag-cs-pulse-style', '1');
  sr.appendChild(legacyStyle);
  const legacyBtn = env.makeEl('button');
  legacyBtn.className = 'pv-btn';
  legacyBtn.setAttribute('data-ag-cs-pulse-injected', '1');
  card.appendChild(legacyBtn);
  const legacyRail = env.makeEl('aside');
  legacyRail.className = 'pv-rail';
  legacyRail.setAttribute('data-ag-cs-pulse-injected', '1');
  card.appendChild(legacyRail);

  const src = fs.readFileSync(BRIDGE_PATH, 'utf8');
  const sandbox = { window: env.win, globalThis: env.win, setTimeout, clearTimeout, Date, Math, Number };
  let lastInst = null;
  try {
    for (let run = 0; run < 3; run++) {
      vm.runInNewContext(src, sandbox);
      lastInst = env.win.__agCsPulseVialBridge.mountPulseVialBridge({ win: env.win, doc: env.doc, autoPoll: false });
      await lastInst.sync();
      assert.equal(sr.querySelectorAll('style[data-ag-cs-pulse-style="1"]').length, 1, `Run #${run + 1}: strictly 1 bridge style`);
      assert.equal(card.querySelectorAll('.ctx-h').length, 1, `Run #${run + 1}: strictly 1 .ctx-h`);
      assert.equal(card.querySelectorAll('.q-sec').length, 1, `Run #${run + 1}: strictly 1 .q-sec`);
      assert.equal(card.querySelectorAll('.pv-cmp').length, 1, `Run #${run + 1}: strictly 1 .pv-cmp`);
      assert.equal(card.querySelectorAll('.pv-btn').length, 0, `Run #${run + 1}: legacy .pv-btn purged`);
      assert.equal(card.querySelectorAll('.pv-rail').length, 0, `Run #${run + 1}: legacy .pv-rail purged`);
      assert.equal(env.win.__agCsPulseBridgeInst, lastInst, 'Singleton handle must point to latest instance');
    }
    lastInst.destroy();
    assert.equal(env.win.__agCsPulseBridgeInst, undefined, 'destroy() must clear __agCsPulseBridgeInst');
    assert.equal(card.querySelectorAll('.ctx-h').length, 0);
  } finally {
    lastInst?.destroy?.();
  }
});

test('external [data-ag-pulse-bar="true"][data-scope="main"] host selection, inline-widget.cjs non-duplication CSS override (even with DIRECTION_A_CSS present), NO_TR_ATTRS, and data-layout="blocked" guard', async () => {
  const env = createPulseMockEnv({ lang: 'zh-CN', cardOpen: true, inlineWidgetDom: true });
  env.host.remove();

  // Mount secondary external bar first (with card closed), then data-scope="main" external bar second
  const subBar = env.buildHost('', { 'data-ag-pulse-bar': 'true', 'data-scope': 'subagent' });
  subBar.shadowRoot.getElementById('context-card').hidden = true;
  const mainBar = env.buildHost('', { 'data-ag-pulse-bar': 'true', 'data-scope': 'main' });
  env.footer.appendChild(subBar);
  env.footer.appendChild(mainBar);

  // Simulate runtime where inline-fallback.js is loaded on window.__agPrismTelemetry
  env.win.__agPrismTelemetry = inlineFallbackMod;
  env.win.agPulseHost = {
    getMetrics: async () => ({
      connection: 'live',
      speed: {
        tps: 66.4,
        latestTps: 66.4,
        ttftSeconds: 0.45,
        cacheHitRate: 0.88,
        context: { usedTokens: 158720, maxTokens: 256000, usedFraction: 0.62, model: 'Gemini 4 Carbon' },
      },
      groups: [
        { id: 'gemini', name: 'Gemini', windows: { '5h': { available: true, remaining: 0.72, resetAt: Date.now() + 3600e3 } } },
      ],
    }),
  };

  const bridge = bridgeMod.mountPulseVialBridge({ win: env.win, doc: env.doc, autoPoll: false, allowMultiple: true });
  try {
    const st = await bridge.sync();
    assert.equal(st.attached, true);
    assert.equal(bridge.getActiveHost() === mainBar, true, 'Must prefer [data-ag-pulse-bar="true"][data-scope="main"] over subagent bar');

    const sr = mainBar.shadowRoot;
    const styleEl = sr.querySelector('style[data-ag-cs-pulse-style="1"]');
    assert.ok(styleEl, 'External host must receive bridge style element');
    assert.ok(
      styleEl.textContent.includes('#context-card:not([data-ag-ui-ctx-card="1"]) > :not([data-ag-cs-pulse-injected="1"]):not(#context-track) { display: none !important; }'),
      'External host style must include non-native yield rule even when window.__agPrismTelemetry.DIRECTION_A_CSS is loaded'
    );
    assert.ok(
      styleEl.textContent.includes('#speed-card:not([data-ag-ui-spd-card="1"]) > :not([data-ag-cs-pulse-injected="1"]) { display: none !important; }'),
      'External host style must include non-native speed-card yield rule so legacy stats/meta/foot hide cleanly'
    );
    assert.ok(styleEl.textContent.includes('#context-card, #speed-card { width: min(248px'), 'External host style must include 248px card sizing overrides');

    // Verify NO_TR_ATTRS on injected .ctx-h, .ctx-sub, .ctx-s, .q-sec, .pv-cmp and speed .spd-h / dl.spd-dl
    const card = sr.getElementById('context-card');
    for (const sel of ['.ctx-h', '.ctx-sub', '.ctx-s', '.q-sec', '.pv-cmp']) {
      const node = card.querySelector(sel);
      assert.ok(node, `Injected ${sel} must exist`);
      assert.equal(node.getAttribute('translate'), 'no', `${sel} must carry translate="no"`);
      assert.equal(node.getAttribute('data-ag-i18n-skip'), '1', `${sel} must carry data-ag-i18n-skip="1"`);
      assert.equal(node.getAttribute('data-ag-owned'), '1', `${sel} must carry data-ag-owned="1"`);
    }

    const spdCard = sr.getElementById('speed-card');
    spdCard.hidden = false;
    await bridge.sync();
    for (const sel of ['.spd-h', 'dl.spd-dl']) {
      const node = spdCard.querySelector(sel);
      assert.ok(node, `Injected speed ${sel} must exist`);
      assert.equal(node.getAttribute('translate'), 'no', `${sel} must carry translate="no"`);
      assert.equal(node.getAttribute('data-ag-i18n-skip'), '1', `${sel} must carry data-ag-i18n-skip="1"`);
      assert.equal(node.getAttribute('data-ag-owned'), '1', `${sel} must carry data-ag-owned="1"`);
    }
    assert.equal(spdCard.querySelector('.spd-rate')?.textContent, '66.4');
    assert.equal(spdCard.querySelector('dl.spd-dl .spd-avg')?.textContent, '66.4 tok/s');
    assert.equal(spdCard.querySelector('dl.spd-dl .spd-ttft')?.textContent, '0.45s');
    // Host-owned speed nodes remain intact in DOM (hidden via CSS, never deleted)
    for (const hostId of ['latest-rate', 'session-rate', 'ttft', 'peak-rate', 'speed-meta', 'speed-foot']) {
      assert.ok(sr.getElementById(hostId), `External host #${hostId} must remain intact in DOM`);
    }
    assert.equal(spdCard.querySelector('dl.stats-grid.speed-stats') != null, true, 'Host stats-grid must stay intact in DOM');

    // Native inline-widget.cjs elements remain in DOM (never deleted) while Direction A injected nodes are present
    assert.ok(card.querySelector('.context-hero'));
    assert.ok(card.querySelector('.quota-details'));
    assert.equal(card.querySelector('.q-sec').hidden, false);

    // data-layout="blocked" treats card as closed
    mainBar.setAttribute('data-layout', 'blocked');
    assert.equal(bridge.getDebugState().cardOpen, false, 'data-layout="blocked" must report cardOpen=false');
  } finally {
    bridge.destroy();
  }
});

test('#209 live resilience: 1800ms agPulseHost timeout fallback to __agPrismMetricsBridge and hidden-host skip', async () => {
  const env = createPulseMockEnv({ lang: 'zh-CN', cardOpen: true });
  // Hide external host first in DOM order
  env.host.setAttribute('data-ag-prism-hidden', '1');
  env.host.style.display = 'none';

  const visibleFallback = env.buildHost('ag-prism-pulse-bar', { 'data-ag-prism-fallback': '1', 'data-ag-prism-pulse-bar': 'true' });
  env.footer.appendChild(visibleFallback);

  // Hanging agPulseHost triggers 1800ms timeout fallback to __agPrismMetricsBridge
  env.win.agPulseHost = { getMetrics: () => new Promise(() => {}) };
  let fallbackCalls = 0;
  env.win.__agPrismMetricsBridge = {
    getMetrics: async () => {
      fallbackCalls += 1;
      return {
        connection: 'ok',
        speed: {
          tps: 92.4,
          latestTps: 98.1,
          ttftSeconds: 0.35,
          taskUsage: { subagents: 2, own: { totalTokens: 80000 }, delegated: { totalTokens: 40000 }, total: { totalTokens: 120000 } },
          context: { usedTokens: 204800, maxTokens: 256000, usedFraction: 0.8, model: 'Gemini 4 Carbon High' },
        },
        groups: [
          { id: 'gemini', name: 'Gemini', windows: { '5h': { available: true, remaining: 0.64, resetAt: Date.now() + 7200e3 } } },
        ],
      };
    },
  };

  const bridge = bridgeMod.mountPulseVialBridge({ win: env.win, doc: env.doc, autoPoll: false, allowMultiple: true });
  try {
    const t0 = Date.now();
    const st = await bridge.sync();
    const elapsed = Date.now() - t0;

    assert.equal(st.attached, true);
    assert.ok(fallbackCalls >= 1, 'Must fall back to __agPrismMetricsBridge when agPulseHost stalls');
    assert.ok(elapsed >= 1700 && elapsed < 3500, `Expected ~1800ms race fallback, got ${elapsed}ms`);
    assert.equal(bridge.getActiveHost(), visibleFallback, 'Must skip hidden external host and attach to visible fallback bar');
    assert.equal(env.host.hasAttribute('data-pv-warn'), false, 'Hidden external host must remain untouched');
    assert.equal(visibleFallback.getAttribute('data-pv-warn'), '1');
    assert.equal(st.usedFraction, 0.8);
    assert.equal(st.quotaGroups, 1);
    assert.equal(visibleFallback.shadowRoot.querySelector('[data-ag-pulse-subagents="1"]')?.textContent, '主会话 80k · 子代理(2) 40k');
  } finally {
    bridge.destroy();
  }
});

test('#219 inline-fallback mounts isolated #ag-prism-pulse-bar invisible to external orphan sweeper and auto-reattaches via MutationObserver', async () => {
  const env = createPulseMockEnv({ lang: 'zh-CN' });
  const mutObservers = [];
  env.win.MutationObserver = class {
    constructor(cb) { this.cb = cb; mutObservers.push(this); }
    observe() {}
    disconnect() {}
  };
  env.win.__agPrismMetricsCall = (raw) => {
    const { id } = JSON.parse(raw);
    env.win.__agPrismMetricsResolve?.(id, {
      connection: 'live',
      speed: { tps: 50, context: { usedTokens: 100000, maxTokens: 512000, usedFraction: 0.2, model: 'Gemini 4 Neon' } },
      groups: [],
    });
  };

  // Seat leftSlot + sendBtn in .agy-composer-footer and move external host to body as blocked collision
  const extBar = env.host;
  extBar.setAttribute('data-ag-pulse-bar', 'true');
  extBar.setAttribute('data-layout', 'blocked');
  env.body.appendChild(extBar);
  const leftSlot = env.makeEl('div');
  const sendBtn = env.makeEl('button');
  env.footer.appendChild(leftSlot);
  env.footer.appendChild(sendBtn);

  const ctrl = inlineFallbackMod.createTelemetryController({ window: env.win, document: env.doc });
  try {
    ctrl.sync({ telemetryModule: 'on', language: 'zh-CN' });
    const prismBar = env.doc.getElementById('ag-prism-pulse-bar');
    assert.ok(prismBar, 'Must mount isolated #ag-prism-pulse-bar');
    assert.equal(extBar.getAttribute('data-ag-prism-hidden'), '1', 'External bar must be suppressed in telemetryModule=on');
    assert.equal(env.footer.children[1], prismBar, 'Must seat #ag-prism-pulse-bar right before trailing send button');

    const externalOrphanQuery = env.doc.querySelectorAll('[id^="ag-pulse-status-bar"],[data-ag-pulse-bar]');
    assert.equal(externalOrphanQuery.includes(prismBar), false, 'External orphan sweeper query must NOT match Prism bar');

    // Simulate accidental removal (React footer re-render) -> seatObs reattaches within 80ms
    prismBar.remove();
    assert.equal(prismBar.parentElement, null);
    for (const obs of [...mutObservers]) obs.cb([]);
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(prismBar.parentElement, env.footer, 'seatObs must auto-reattach #ag-prism-pulse-bar into .agy-composer-footer');

    // Route switch to New Conversation (.agy-home + '/') unmounts bar & keeps external bar hidden; returning to /c/<uuid> restores it
    const homeEl = env.makeEl('div');
    homeEl.className = 'agy-home';
    env.body.appendChild(homeEl);
    env.win.location.pathname = '/';
    for (const obs of [...mutObservers]) obs.cb([]);
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(ctrl.getState().mountedFallback, false, 'Must unmount on .agy-home');
    assert.equal(env.doc.getElementById('ag-prism-pulse-bar'), null);
    assert.equal(extBar.getAttribute('data-ag-prism-hidden'), '1', 'External bar must stay data-ag-prism-hidden=1 on .agy-home');

    homeEl.remove();
    env.win.location.pathname = '/c/11111111-2222-4333-8444-555555555555';
    for (const obs of [...mutObservers]) obs.cb([]);
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(ctrl.getState().mountedFallback, true, 'Must auto-restore when entering /c/<uuid>');
    assert.ok(env.doc.getElementById('ag-prism-pulse-bar'));
  } finally {
    ctrl.destroy();
  }
});

test('WO-MAIN-001B + M1: data-pv-warn hysteresis (80% in / 78% out) drives BOTH compact icon highlight AND full-width /compact button, plus data-pv-crit (>=85%) and blur pause', async () => {
  const env = createPulseMockEnv({ lang: 'zh-CN', cardOpen: true });
  let frac = 0.79;
  env.win.agPulseHost = {
    getMetrics: async () => ({
      connection: 'live',
      speed: {
        tps: 52.0,
        latestTps: 52.0,
        ttftSeconds: 0.4,
        context: { usedTokens: Math.round(512000 * frac), maxTokens: 512000, usedFraction: frac, model: 'Gemini 4 Carbon' },
      },
    }),
  };

  const bridge = bridgeMod.mountPulseVialBridge({ win: env.win, doc: env.doc, autoPoll: false, allowMultiple: true });
  try {
    const card = env.host.shadowRoot.getElementById('context-card');
    const getCmpIco = () => card.querySelector('.ctx-cmp-ico');
    const getCmpBtn = () => card.querySelector('.pv-cmp');

    // Initial 79% (< 80% entry): warn off, icon unhighlighted, full-width button hidden
    await bridge.sync();
    assert.equal(env.host.hasAttribute('data-pv-warn'), false, 'initial 0.79 must not enter warn');
    assert.equal(getCmpIco().hasAttribute('data-hot'), false, 'initial 0.79 must not highlight compact icon');
    assert.equal(getCmpBtn().hidden, true, 'initial 0.79 must keep full-width /compact hidden');

    // Enter 81% (>= 80%): warn on, BOTH icon highlighted AND full-width button visible
    frac = 0.81;
    await bridge.sync();
    assert.equal(env.host.getAttribute('data-pv-warn'), '1', '0.81 (>= 0.80) stamps data-pv-warn="1"');
    assert.equal(env.host.getAttribute('data-pv-crit'), '0', '0.81 (< 0.85) keeps data-pv-crit="0"');
    assert.equal(getCmpIco().getAttribute('data-hot'), '1', '0.81 must highlight compact icon');
    assert.equal(getCmpBtn().hidden, false, '0.81 must show full-width /compact button');

    // Hysteresis band (0.79, between 78% and 80%): BOTH stay active in lockstep
    frac = 0.79;
    await bridge.sync();
    assert.equal(env.host.getAttribute('data-pv-warn'), '1', '0.79 inside hysteresis band preserves data-pv-warn="1"');
    assert.equal(getCmpIco().getAttribute('data-hot'), '1', '0.79 inside hysteresis band keeps compact icon highlighted');
    assert.equal(getCmpBtn().hidden, false, '0.79 inside hysteresis band MUST keep full-width /compact button visible');

    // Exit <= 0.78: BOTH clear in lockstep
    frac = 0.78;
    await bridge.sync();
    assert.equal(env.host.hasAttribute('data-pv-warn'), false, '0.78 clears data-pv-warn');
    assert.equal(getCmpIco().hasAttribute('data-hot'), false, '0.78 clears compact icon highlight');
    assert.equal(getCmpBtn().hidden, true, '0.78 hides full-width /compact button');

    // >= 0.85 sets both warn and crit, icon highlighted and full-width button visible
    frac = 0.88;
    await bridge.sync();
    assert.equal(env.host.getAttribute('data-pv-warn'), '1');
    assert.equal(env.host.getAttribute('data-pv-crit'), '1', '0.88 stamps data-pv-crit="1"');
    assert.equal(getCmpIco().getAttribute('data-hot'), '1');
    assert.equal(getCmpBtn().hidden, false);

    // Window blur gate suspends polling & keeps 0fps
    env.html.setAttribute('data-ag-cs-win-blur', '1');
    env.win.dispatch('blur');
    assert.equal(bridge.getDebugState().pollSuspended, true, 'data-ag-cs-win-blur="1" must suspend polling');
    assert.equal(bridge.getDebugState().rafActive, false);
  } finally {
    bridge.destroy();
  }
});

test('B2 lazy closed-card rendering & textObs self-write no-bounce guard (preserves 46.5% without redundant paint)', async () => {
  const env = createPulseMockEnv({ lang: 'zh-CN', percent: '10%', cardOpen: false, speedOpen: false });
  const observers = [];
  env.win.MutationObserver = class {
    constructor(cb) { this.cb = cb; this.targets = []; observers.push(this); }
    observe(t) { this.targets.push(t); }
    disconnect() {}
  };
  env.win.agPulseHost = {
    getMetrics: async () => ({
      connection: 'live',
      speed: {
        tps: 71.9,
        latestTps: 71.9,
        ttftSeconds: 0.42,
        cacheHitRate: 0.901,
        context: { usedTokens: 238100, maxTokens: 512000, usedFraction: 0.465, model: 'Gemini 4 Neon' },
      },
      groups: [
        { id: 'gemini', name: 'Gemini', windows: { '5h': { available: true, remaining: 0.82, resetAt: Date.now() + 3600e3 } } },
      ],
    }),
  };

  const bridge = bridgeMod.mountPulseVialBridge({ win: env.win, doc: env.doc, autoPoll: false, allowMultiple: true });
  try {
    await bridge.sync();
    const sr = env.host.shadowRoot;
    const card = sr.getElementById('context-card');

    // Bottom bar is updated while card is closed, but quota rows are NOT rebuilt yet
    assert.equal(sr.getElementById('context-percent').textContent, '47%');
    assert.equal(card.querySelectorAll('[data-ag-pulse-qgroup]').length, 0, 'Closed context card must skip rebuilding quota rows');
    assert.equal(bridge.getDebugState().usedFraction, 0.465);

    // Firing textObs right after paint() must be a no-op (lastDomSig already synced, 0.465 must NOT bounce to 0.47)
    const textObserver = observers[1];
    assert.ok(textObserver, 'textObs must be registered');
    textObserver.cb([]);
    assert.equal(bridge.getDebugState().usedFraction, 0.465, 'Self-write textObs tick must NOT re-ingest and round 0.465 -> 0.47');

    // Opening card immediately triggers lazy popover rendering — even while isPaused() (data-ag-cs-win-blur="1")!
    env.html.setAttribute('data-ag-cs-win-blur', '1');
    card.hidden = false;
    observers[0].cb([]);
    assert.equal(card.querySelectorAll('[data-ag-pulse-qgroup]').length, 1, 'Opening card while win-blur=1 must still paint immediately');
    assert.equal(card.querySelector('.ctx-k').textContent, '238.1k / 512k');
    assert.equal(bridge.getDebugState().pollSuspended, true, 'Opening card while paused must keep polling suspended');
    assert.equal(bridge.getDebugState().pollIntervalMs, 0);

    // Closing & reopening speed card via external card event while paused also paints immediately without starting polling
    card.hidden = true;
    observers[0].cb([]);
    const spdCard = sr.getElementById('speed-card');
    spdCard.hidden = false;
    env.win.__agPulseExternalBridge({ event: 'card', host: env.host, open: true });
    assert.equal(sr.getElementById('speed-model').textContent, 'Gemini 4 Neon', 'External card event while paused must paint speed popover');
    assert.equal(bridge.getDebugState().pollIntervalMs, 0);
  } finally {
    bridge.destroy();
  }
});

test('quota group labeling keeps general Gemini pool as Gemini (even with argon window/description) with or without usage-core', async () => {
  const now = Date.now();
  const sampleGroups = [
    {
      id: 'gemini',
      name: 'Gemini Models',
      description: 'Includes Argon and Neon models',
      windows: {
        '5h': { available: true, id: 'gemini-argon-5h', remaining: 0.82, resetAt: now + 3600e3 },
        weekly: { available: true, id: 'gemini-wtu-weekly', remaining: 0.64, resetAt: now + 4 * 86400e3 },
      },
    },
    {
      id: '3p',
      name: 'Claude and GPT models',
      windows: {
        '5h': { available: true, id: '3p-5h', remaining: 0.74, resetAt: now + 7200e3 },
      },
    },
    {
      id: 'gemini-argon-wtu',
      name: 'Gemini (Argon)',
      windows: {
        weekly: { available: true, id: 'gemini-argon-wtu-weekly', remaining: 0.5, resetAt: now + 5 * 86400e3 },
      },
    },
  ];

  for (const withUsageCore of [true, false]) {
    const env = createPulseMockEnv({ lang: 'zh-CN', cardOpen: true });
    if (!withUsageCore) env.win.__agCsUsageCore = null;
    env.win.agPulseHost = {
      getMetrics: async () => ({
        connection: 'live',
        speed: { tps: 70, latestTps: 70, context: { usedTokens: 100000, maxTokens: 512000, usedFraction: 0.2, model: 'Gemini 4 Neon' } },
        groups: sampleGroups,
      }),
    };
    const bridge = bridgeMod.mountPulseVialBridge({ win: env.win, doc: env.doc, autoPoll: false, allowMultiple: true });
    try {
      await bridge.sync();
      const labels = env.host.shadowRoot
        .getElementById('context-card')
        .querySelectorAll('[data-ag-pulse-qgroup]')
        .map((row) => row.querySelector('.q-n')?.textContent);
      assert.deepEqual(
        labels,
        ['Gemini', 'Claude / GPT', 'Gemini (Argon)'],
        `Expected exact quota group labels (withUsageCore=${withUsageCore})`
      );
    } finally {
      bridge.destroy();
    }
  }
});

test('M2 split-pane effort isolation: bridge never leaks another pane trigger effort and hides row when ownership is ambiguous', async () => {
  const env = createPulseMockEnv({ lang: 'zh-CN', cardOpen: false, speedOpen: true, inlineWidgetDom: true });
  // Pane A (env.conv) gets a model trigger with effort "超高"
  const trigA = env.makeEl('button');
  trigA.setAttribute('data-testid', 'model-selector-trigger');
  trigA.setAttribute('data-ces-eff-label', '超高');
  env.footer.appendChild(trigA);
  // Remove host from Pane A and create Pane B WITHOUT a model trigger
  env.host.remove();
  const convB = env.makeEl('div');
  convB.setAttribute('data-testid', 'conversation-view');
  convB.setAttribute('data-cascade-id', '22222222-3333-4444-8555-666666666666');
  const boxB = env.makeEl('div');
  boxB.setAttribute('data-testid', 'agent-input-box');
  const footerB = env.makeEl('div');
  footerB.className = 'agy-composer-footer';
  const hostB = env.buildHost('ag-pulse-status-bar', { 'data-ag-pulse-bar': 'true', 'data-scope': 'main' });
  hostB.shadowRoot.getElementById('speed-card').hidden = false;
  footerB.appendChild(hostB);
  boxB.appendChild(footerB);
  convB.appendChild(boxB);
  env.body.appendChild(convB);

  env.win.agPulseHost = {
    getMetrics: async () => ({
      connection: 'live',
      speed: { tps: 74.0, latestTps: 61.1, ttftSeconds: 0.42, context: { usedTokens: 100000, maxTokens: 512000, usedFraction: 0.2, model: 'Gemini 4 Neon' } },
    }),
  };

  const bridge = bridgeMod.mountPulseVialBridge({ win: env.win, doc: env.doc, autoPoll: false, allowMultiple: true });
  try {
    await bridge.sync();
    const sCardB = hostB.shadowRoot.getElementById('speed-card');
    const effLbl = sCardB.querySelector('[data-ag-pulse-effort-lbl="1"]');
    const effVal = sCardB.querySelector('[data-ag-pulse-effort-val="1"]');
    assert.equal(effLbl.hidden, true, 'Pane B without model trigger must hide reasoning effort label (never leak Pane A)');
    assert.equal(effVal.hidden, true, 'Pane B without model trigger must hide reasoning effort value');
    assert.equal(effVal.textContent, '', 'Pane B must NOT display Pane A effort "超高"');

    // Adding a trigger inside Pane B shows Pane B's own effort ("低"), NOT Pane A's ("超高")
    const trigB = env.makeEl('button');
    trigB.setAttribute('data-testid', 'model-selector-trigger');
    trigB.setAttribute('data-ces-eff-label', '低');
    footerB.appendChild(trigB);
    await bridge.sync();
    assert.equal(effLbl.hidden, false);
    assert.equal(effVal.hidden, false);
    assert.equal(effVal.textContent, '低');

    // Unowned host mounted directly under body (no conversation-view and no composer ancestor) must hide effort
    sCardB.hidden = true;
    const unownedHost = env.buildHost('', { 'data-ag-pulse-bar': 'true', 'data-scope': 'main' });
    unownedHost.shadowRoot.getElementById('speed-card').hidden = false;
    env.body.appendChild(unownedHost);
    bridge.setActiveHost(unownedHost);
    await bridge.sync();
    const sCardU = unownedHost.shadowRoot.getElementById('speed-card');
    assert.equal(sCardU.querySelector('[data-ag-pulse-effort-lbl="1"]').hidden, true, 'Unowned host must hide effort row');
    assert.equal(sCardU.querySelector('[data-ag-pulse-effort-val="1"]').hidden, true, 'Unowned host must hide effort value');

    // Standalone composer box (no conversation-view) resolves strictly its own composer trigger ("中")
    sCardU.hidden = true;
    const soloBox = env.makeEl('div');
    soloBox.setAttribute('data-testid', 'agent-input-box');
    const soloTrig = env.makeEl('button');
    soloTrig.setAttribute('data-testid', 'model-selector-trigger');
    soloTrig.setAttribute('data-ces-eff-label', '中');
    const soloHost = env.buildHost('', { 'data-ag-pulse-bar': 'true', 'data-scope': 'main' });
    soloHost.shadowRoot.getElementById('speed-card').hidden = false;
    soloBox.appendChild(soloTrig);
    soloBox.appendChild(soloHost);
    env.body.appendChild(soloBox);
    bridge.setActiveHost(soloHost);
    await bridge.sync();
    const sCardS = soloHost.shadowRoot.getElementById('speed-card');
    assert.equal(sCardS.querySelector('[data-ag-pulse-effort-val="1"]').hidden, false);
    assert.equal(sCardS.querySelector('[data-ag-pulse-effort-val="1"]').textContent, '中');
  } finally {
    bridge.destroy();
  }
});

test('per-conversation & per-host warn hysteresis: split-pane switch (A 81% -> B 79%) never leaks warn across panes, and reused host resets on conversation change', async () => {
  const CID_A = '11111111-2222-4333-8444-555555555555';
  const CID_B = '22222222-3333-4444-8555-666666666666';

  // 1) Dual split-pane regression (tested on BOTH CSS paths: with inline-fallback loaded AND bridge-only)
  for (const withFallbackCss of [true, false]) {
    const env = createPulseMockEnv({ lang: 'zh-CN', percent: '81%', cardOpen: true, inlineWidgetDom: true });
    env.win.__agPrismTelemetry = withFallbackCss ? inlineFallbackMod : undefined;
    const hostA = env.host;
    const cardA = hostA.shadowRoot.getElementById('context-card');

    // Pane B with its own conversationId and host, currently at 79% (never reached 80%)
    const convB = env.makeEl('div');
    convB.setAttribute('data-testid', 'conversation-view');
    convB.setAttribute('data-cascade-id', CID_B);
    const boxB = env.makeEl('div');
    boxB.setAttribute('data-testid', 'agent-input-box');
    const footerB = env.makeEl('div');
    footerB.className = 'agy-composer-footer';
    const hostB = env.buildHost('', { 'data-ag-pulse-bar': 'true', 'data-scope': 'main' });
    hostB.shadowRoot.getElementById('context-percent').textContent = '79%';
    hostB.shadowRoot.getElementById('context-summary').textContent = '79%';
    const cardB = hostB.shadowRoot.getElementById('context-card');
    cardB.hidden = true;
    footerB.appendChild(hostB);
    boxB.appendChild(footerB);
    convB.appendChild(boxB);
    env.body.appendChild(convB);

    const fracByCid = { [CID_A]: 0.81, [CID_B]: 0.79 };
    env.win.agPulseHost = {
      getMetrics: async ({ conversationId } = {}) => {
        const f = fracByCid[conversationId] ?? 0.5;
        return {
          connection: 'live',
          speed: {
            tps: 60,
            latestTps: 60,
            ttftSeconds: 0.4,
            context: { usedTokens: Math.round(512000 * f), maxTokens: 512000, usedFraction: f, model: 'Gemini 4 Carbon' },
          },
        };
      },
    };

    const bridge = bridgeMod.mountPulseVialBridge({ win: env.win, doc: env.doc, autoPoll: false, allowMultiple: true });
    try {
      const tag = withFallbackCss ? 'with-inline-fallback' : 'bridge-only';

      // Pane A enters warn at 81%
      await bridge.sync();
      assert.equal(bridge.getActiveHost(), hostA, `${tag}: Pane A should be active`);
      assert.equal(hostA.getAttribute('data-pv-warn'), '1', `${tag}: Pane A at 81% enters warn`);
      assert.equal(cardA.querySelector('.ctx-cmp-ico').getAttribute('data-hot'), '1', `${tag}: Pane A icon highlighted`);
      assert.equal(cardA.querySelector('.pv-cmp').hidden, false, `${tag}: Pane A full-width /compact visible`);

      // Close Pane A context card, then open Pane B context card for the first time at 79%
      cardA.hidden = true;
      cardB.hidden = false;
      await bridge.sync();
      await bridge.sync(); // repeated 79% sync must stay clean
      assert.equal(bridge.getActiveHost(), hostB, `${tag}: Pane B should become active`);
      assert.equal(hostB.hasAttribute('data-pv-warn'), false, `${tag}: Pane B at 79% must NOT inherit Pane A warn`);
      assert.equal(cardB.querySelector('.ctx-cmp-ico').hasAttribute('data-hot'), false, `${tag}: Pane B icon must NOT highlight`);
      assert.equal(cardB.querySelector('.pv-cmp').hidden, true, `${tag}: Pane B full-width /compact must stay hidden`);

      // Raise Pane B to 81% -> enters warn
      fracByCid[CID_B] = 0.81;
      await bridge.sync();
      assert.equal(hostB.getAttribute('data-pv-warn'), '1', `${tag}: Pane B at 81% enters warn`);
      assert.equal(cardB.querySelector('.ctx-cmp-ico').getAttribute('data-hot'), '1');
      assert.equal(cardB.querySelector('.pv-cmp').hidden, false);

      // Drop Pane B to 79% -> stays in warn (own hysteresis band)
      fracByCid[CID_B] = 0.79;
      await bridge.sync();
      assert.equal(hostB.getAttribute('data-pv-warn'), '1', `${tag}: Pane B at 79% after 81% preserves warn`);
      assert.equal(cardB.querySelector('.ctx-cmp-ico').getAttribute('data-hot'), '1');
      assert.equal(cardB.querySelector('.pv-cmp').hidden, false);

      // Drop Pane B to 78% -> exits warn
      fracByCid[CID_B] = 0.78;
      await bridge.sync();
      assert.equal(hostB.hasAttribute('data-pv-warn'), false, `${tag}: Pane B at 78% clears warn`);
      assert.equal(cardB.querySelector('.ctx-cmp-ico').hasAttribute('data-hot'), false);
      assert.equal(cardB.querySelector('.pv-cmp').hidden, true);

      // Returning to Pane A at 79% still honors Pane A's own stored hysteresis (was 81%)
      cardB.hidden = true;
      cardA.hidden = false;
      fracByCid[CID_A] = 0.79;
      hostA.shadowRoot.getElementById('context-percent').textContent = '79%';
      await bridge.sync();
      assert.equal(bridge.getActiveHost(), hostA);
      assert.equal(hostA.getAttribute('data-pv-warn'), '1', `${tag}: Pane A retains its own warn hysteresis at 79%`);
      assert.equal(cardA.querySelector('.ctx-cmp-ico').getAttribute('data-hot'), '1');
      assert.equal(cardA.querySelector('.pv-cmp').hidden, false);
    } finally {
      bridge.destroy();
    }
  }

  // 2) Dual hosts with NO conversationId (falls back to host-node WeakMap isolation)
  {
    const env = createPulseMockEnv({ lang: 'zh-CN', percent: '81%', cardOpen: true });
    env.conv.removeAttribute('data-cascade-id');
    env.win.location.pathname = '/';
    const hostA = env.host;
    const cardA = hostA.shadowRoot.getElementById('context-card');

    const convB = env.makeEl('div');
    convB.setAttribute('data-testid', 'conversation-view');
    const footerB = env.makeEl('div');
    footerB.className = 'agy-composer-footer';
    const hostB = env.buildHost('', { 'data-ag-pulse-bar': 'true', 'data-scope': 'main' });
    hostB.shadowRoot.getElementById('context-percent').textContent = '79%';
    const cardB = hostB.shadowRoot.getElementById('context-card');
    cardB.hidden = true;
    footerB.appendChild(hostB);
    convB.appendChild(footerB);
    env.body.appendChild(convB);

    let activeFrac = 0.81;
    env.win.agPulseHost = {
      getMetrics: async () => ({
        connection: 'live',
        speed: { tps: 50, context: { usedTokens: Math.round(512000 * activeFrac), maxTokens: 512000, usedFraction: activeFrac } },
      }),
    };
    const bridge = bridgeMod.mountPulseVialBridge({ win: env.win, doc: env.doc, autoPoll: false, allowMultiple: true });
    try {
      await bridge.sync();
      assert.equal(hostA.getAttribute('data-pv-warn'), '1');

      cardA.hidden = true;
      cardB.hidden = false;
      activeFrac = 0.79;
      await bridge.sync();
      assert.equal(bridge.getActiveHost(), hostB);
      assert.equal(hostB.hasAttribute('data-pv-warn'), false, 'Host B without conversationId must isolate via host node WeakMap');
      assert.equal(cardB.querySelector('.ctx-cmp-ico').hasAttribute('data-hot'), false);
      assert.equal(cardB.querySelector('.pv-cmp').hidden, true);
    } finally {
      bridge.destroy();
    }
  }

  // 3) Reused single host node switching conversations (same DOM bar switches CID_A -> CID_B -> CID_A)
  {
    const env = createPulseMockEnv({ lang: 'zh-CN', percent: '81%', cardOpen: true });
    const host = env.host;
    const card = host.shadowRoot.getElementById('context-card');
    const fracByCid = { [CID_A]: 0.81, [CID_B]: 0.79 };
    env.win.agPulseHost = {
      getMetrics: async ({ conversationId } = {}) => {
        const f = fracByCid[conversationId] ?? 0.5;
        return {
          connection: 'live',
          speed: {
            tps: 55,
            latestTps: 55,
            ttftSeconds: 0.4,
            context: { usedTokens: Math.round(512000 * f), maxTokens: 512000, usedFraction: f, model: 'Gemini 4 Neon' },
          },
        };
      },
    };
    const bridge = bridgeMod.mountPulseVialBridge({ win: env.win, doc: env.doc, autoPoll: false, allowMultiple: true });
    try {
      // Session A hits 81% on reused host
      await bridge.sync();
      assert.equal(host.getAttribute('data-pv-warn'), '1');
      assert.equal(card.querySelector('.ctx-cmp-ico').getAttribute('data-hot'), '1');
      assert.equal(card.querySelector('.pv-cmp').hidden, false);

      // Same host switches to Session B (never reached 80%, currently 79%), even if DOM still had stale "81%"
      card.hidden = true;
      env.conv.setAttribute('data-cascade-id', CID_B);
      env.win.location.pathname = `/c/${CID_B}`;
      card.hidden = false;
      // Trigger card toggle paint BEFORE async sync completes: must NOT leak Session A warn or pollute Session B history
      card.dispatchEvent('toggle');
      assert.equal(host.hasAttribute('data-pv-warn'), false, 'Reused host pre-sync paint on Session B must clear Session A warn');
      assert.equal(card.querySelector('.ctx-cmp-ico').hasAttribute('data-hot'), false);
      assert.equal(card.querySelector('.pv-cmp').hidden, true);

      // Async sync arrives with 79% -> Session B stays clean (even across repeated syncs)
      await bridge.sync();
      await bridge.sync();
      assert.equal(bridge.getActiveHost(), host, 'Same host DOM node must remain attached');
      assert.equal(host.hasAttribute('data-pv-warn'), false, 'Reused host on Session B (79%) must stay free of warn');
      assert.equal(card.querySelector('.ctx-cmp-ico').hasAttribute('data-hot'), false);
      assert.equal(card.querySelector('.pv-cmp').hidden, true);

      // Session B enters 81% -> holds at 79% -> clears at 78%
      fracByCid[CID_B] = 0.81;
      await bridge.sync();
      assert.equal(host.getAttribute('data-pv-warn'), '1');
      assert.equal(card.querySelector('.pv-cmp').hidden, false);
      fracByCid[CID_B] = 0.79;
      await bridge.sync();
      assert.equal(host.getAttribute('data-pv-warn'), '1');
      assert.equal(card.querySelector('.pv-cmp').hidden, false);
      fracByCid[CID_B] = 0.78;
      await bridge.sync();
      assert.equal(host.hasAttribute('data-pv-warn'), false);
      assert.equal(card.querySelector('.pv-cmp').hidden, true);

      // Same host switches back to Session A at 79% -> preserves Session A's own hysteresis
      env.conv.setAttribute('data-cascade-id', CID_A);
      env.win.location.pathname = `/c/${CID_A}`;
      fracByCid[CID_A] = 0.79;
      await bridge.sync();
      assert.equal(host.getAttribute('data-pv-warn'), '1', 'Returning reused host to Session A (79%) preserves Session A hysteresis');
      assert.equal(card.querySelector('.ctx-cmp-ico').getAttribute('data-hot'), '1');
      assert.equal(card.querySelector('.pv-cmp').hidden, false);
    } finally {
      bridge.destroy();
    }
  }
});
