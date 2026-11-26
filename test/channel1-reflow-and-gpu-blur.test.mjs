import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('upstream-client skips checkVisibility() on single trigger and filters sidebar/hover-card mutations in memoryOnly mode', () => {
  const upSrc = fs.readFileSync(path.join(ROOT, 'vendor/effort-slider/upstream-client.js'), 'utf8');
  let moCb = null;
  let queries = 0;
  let trigCheckVis = 0;
  const singleTrig = {
    nodeType: 1, isConnected: true, hidden: false, style: {},
    matches: () => true, closest: () => null, getAttribute: () => null, hasAttribute: () => false,
    checkVisibility() { trigCheckVis++; return true; },
  };
  const fakeDoc = {
    body: { nodeType: 1, querySelector: () => { queries++; return null; }, querySelectorAll: () => [], appendChild() {} },
    head: { appendChild() {} },
    documentElement: { getAttribute: () => null },
    getElementById: () => null,
    createElement: () => ({ id: '', textContent: '', style: {}, setAttribute() {}, appendChild() {}, classList: { add() {}, remove() {} } }),
    querySelector: () => { queries++; return null; },
    querySelectorAll: (sel) => (String(sel).includes('model-selector-trigger') ? [singleTrig] : []),
    addEventListener() {}, removeEventListener() {},
  };
  const sb = {
    window: null, document: fakeDoc, __agCodexEffortSliderDisableAutoBoot: true,
    MutationObserver: class { constructor(cb) { moCb = cb; } observe() {} disconnect() {} },
    Set, Map, WeakMap, Array, Object, Math, Number, String, Boolean, Date, Promise, RegExp, JSON,
  };
  sb.window = sb; sb.globalThis = sb;
  vm.runInNewContext(upSrc, sb);

  assert.equal(sb.AntigravityCodexEffortSlider.findAntigravityTrigger(fakeDoc), singleTrig);
  assert.equal(trigCheckVis, 0, 'Single-trigger findAntigravityTrigger must skip synchronous checkVisibility() reflow');

  const obs = sb.AntigravityCodexEffortSlider.installEffortMemoryGuard({ document: fakeDoc, window: sb, MutationObserver: sb.MutationObserver });
  const baseQ = queries;
  const hoverCard = { nodeType: 1, closest: (s) => (s.includes('data-hover-card-popup') ? {} : null) };
  const asideRow = { nodeType: 1, closest: (s) => (s.includes('aside') ? {} : null) };
  moCb([{ type: 'childList', target: hoverCard }, { type: 'childList', target: asideRow }]);
  assert.equal(queries, baseQ, 'installEffortMemoryGuard must skip hover-card and aside mutations with 0 scan() queries');
  obs.stop();
});

test('crystal-prism-core and sidebar-client enforce ForcedReflow and heavy GPU blur guards', () => {
  const sbClient = fs.readFileSync(path.join(ROOT, 'vendor/sidebar-studio/sidebar-client.js'), 'utf8');
  assert.equal(sbClient.includes('feGaussianBlur'), false, 'sidebar-client.js must not ship 11-filter feGaussianBlur brand SVG');
  assert.equal(sbClient.includes('blur(96px)'), false, 'sidebar-client.js must not use blur(96px) aura orbs');

  const crystalCore = require(path.join(ROOT, 'crystal-prism-core.js'));
  let rectCalls = 0;
  const mockCv = {
    width: 240, height: 28,
    getBoundingClientRect() { rectCalls++; return { left: 100, top: 200, width: 240, height: 28 }; },
    getContext: (t) => (t === '2d' ? { save() {}, restore() {}, clearRect() {}, beginPath() {}, roundRect() {}, clip() {}, fillRect() {}, stroke() {}, moveTo() {}, lineTo() {}, arc() {}, setTransform() {}, createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }) } : null),
    addEventListener() {}, removeEventListener() {},
  };
  const bar = crystalCore.mountCrystalPrismBar(mockCv, { force2D: true, getState: () => ({ isDark: true }) });
  const baseRectCalls = rectCalls;
  for (let i = 0; i < 20; i++) bar.setPointerClient(120 + i * 2, 210);
  assert.equal(rectCalls, baseRectCalls, 'mountCrystalPrismBar.setPointerClient must reuse cached rect across rapid pointer moves');
  bar.dispose();
});

test('style.css enforces GPU compositor offloading, dual daylight presets (Crystal & Alabaster), and core specificity guards', () => {
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  let cssBraces = 0;
  for (const ch of css) {
    if (ch === '{') cssBraces++;
    else if (ch === '}') cssBraces--;
    assert.ok(cssBraces >= 0, 'style.css must never close an unopened brace');
  }
  assert.equal(cssBraces, 0, 'style.css curly braces must be 100% balanced');

  // 1) Composer & home panel disable backdrop-filter; transient popovers keep moderate blur(16px)
  const composerBlock = css.match(/& \.surface-composer-card\{[\s\S]*?\n\}/)?.[0] || '';
  assert.ok(composerBlock.includes('backdrop-filter:none !important'), '.surface-composer-card must force backdrop-filter:none !important');
  assert.equal(composerBlock.includes('blur('), false, '.surface-composer-card must not apply any blur()');

  const homePanelLine = css.split('\n').find((l) => l.startsWith('.ag-cs-home-panel{')) || '';
  assert.ok(homePanelLine.includes('backdrop-filter:none'), '.ag-cs-home-panel must disable backdrop-filter');
  assert.equal(homePanelLine.includes('blur('), false, '.ag-cs-home-panel must not apply any blur()');

  assert.ok(css.includes('backdrop-filter:blur(16px)'), 'Transient popovers (.agy-overlay / overview-panel) should retain moderate blur(16px)');
  assert.equal(css.includes('blur(20px)'), false);
  assert.equal(css.includes('blur(24px)'), false);

  // 2) Stream chunk keyframes use pure GPU translate3d and never animate filter/blur
  const streamKeyframe = css.split('\n').find((l) => l.startsWith('@keyframes ag-cs-stream-chunk')) || '';
  assert.ok(streamKeyframe.includes('translate3d(0,2.5px,0)'), 'ag-cs-stream-chunk must use pure GPU translate3d(0, 2.5px, 0)');
  assert.equal(streamKeyframe.includes('filter'), false, 'ag-cs-stream-chunk must never animate filter/blur');
  assert.equal(css.includes('ag-cs-row-aurora'), false, 'Expensive background-position row-aurora loop must be removed');
  assert.equal(css.includes('ag-cs-pill-breath'), false, 'Expensive filter:brightness pill-breath loop must be removed');

  // 3) Viewport mask removal, thinking collapsible specificity, warm palette & Thought Translator raw-toggle anti-flicker
  assert.ok(css.includes('[data-testid="autoscroll-viewport"]{-webkit-mask-image:none !important;mask-image:none !important;}'));
  assert.ok(css.includes('&[data-ag-cs-style][data-ag-cs-style] [data-testid="thinking-collapsible-trigger"]+div{'));
  assert.ok(css.includes('&[data-ag-cs-style][data-ag-cs-style] [data-testid="thinking-collapsible-trigger"][aria-expanded="true"]+div{'));
  assert.ok(css.includes('[data-ag-cs-palette="warm"]'));
  assert.ok(css.includes('.ag-prism-thought-raw-toggle{') && css.includes('animation:none !important'));

  // 4) Dual daylight presets (Crystal & Alabaster) & high-contrast light assets
  for (const token of [
    '--sidebar:#E8EEF6 !important',
    '--background:#F4F7FB !important',
    '--ag-cs-bubble:#EAF1FB',
    'data-ag-cs-light-preset="alabaster"',
    '--sidebar:#EBE6DC !important',
    '--background:#F6F4EE !important',
    '--ag-cs-bubble:#EFECE2',
    '--ag-cs-run-core:#FFFFFF',
    '--ag-cs-run-star:#2563EB',
    '--ag-cs-thought-rule:rgba(37,99,235,.45)',
    '@keyframes ag-cs-sonar-pulse-light',
    'rgba(37,99,235,.065)',
  ]) {
    assert.ok(css.includes(token), `Expected style.css to include daylight optical token: ${token}`);
  }
  assert.equal(css.includes('rgba(255,255,255,.98)'), false, 'Light Hero C caustic must not sweep white-on-white rgba(255,255,255,.98)');

  // 5) Wave 2 settings accordion & about card selectors
  for (const w2Token of [
    '.ag-cs-settings-fold-head',
    '.ag-cs-settings-fold-body',
    '.ag-cs-settings-fold-chevron',
    '.ag-cs-about-box',
    '.ag-cs-repo-chip',
    '.ag-cs-repo-sync-btn',
    '.ag-cs-about-disclaimer',
  ]) {
    assert.ok(css.includes(w2Token), `Expected Wave 2 settings/about CSS selector: ${w2Token}`);
  }
});
