import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { findChromiumBinary, runInHeadlessChromium, toRgb } from './helpers/chromium.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const cdp = require(path.join(ROOT, 'cdp.js'));
const i18nLocales = require(path.join(ROOT, 'i18n-locales.js'));
const styleCss = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
const thoughtClientSrc = fs.readFileSync(path.join(ROOT, 'vendor', 'thought-translator', 'thought-client.js'), 'utf8');
const thoughtSettingsSrc = fs.readFileSync(path.join(ROOT, 'vendor', 'thought-translator', 'thought-settings-ui.js'), 'utf8');
const CHROMIUM_BIN = findChromiumBinary();

const NO_TRANSLATE_ATTRS = [
  ['translate', 'no'],
  ['data-no-translate', 'true'],
  ['data-ag-localization-skip', 'true'],
  ['data-agy-no-translate', 'true'],
  ['data-antigravity-zh-skip', '1'],
];

test('Direction A Thought static redlines: style.css hygiene, Ch1 budget, zero innerHTML, retired spark/comet cleanup sync', () => {
  assert.equal(styleCss.charCodeAt(0) === 0xfeff, false, 'style.css must have no BOM');
  assert.equal(styleCss.includes('\r'), false, 'style.css must use LF line endings only');
  assert.equal(/[^\x00-\x7f]/.test(styleCss), false, 'style.css must be 100% ASCII');
  assert.equal(styleCss.includes(':has('), false, 'style.css must contain zero :has() selectors');
  assert.equal((styleCss.match(/content-visibility:\s*auto/g) || []).length, 3, 'style.css must keep exactly 3 content-visibility:auto rules');
  assert.equal(/background\s*:\s*var\(--ag-ui-/.test(styleCss), false, 'style.css must avoid background: var(--ag-ui-*) shorthand trap');

  for (const retired of [
    '.ag-cs-thinking-spark',
    'ag-cs-spark-orbit',
    'ag-cs-comet-tip',
    'data-ag-cs-pane-camp',
    'data-ag-cs-thought-streaming',
    'data-ag-cs-spark-streaming',
    'data-ag-thought-streaming',
  ]) {
    assert.equal(styleCss.includes(retired), false, `style.css must have zero visual rules for ${retired}`);
  }

  assert.equal(thoughtClientSrc.includes('innerHTML'), false, 'thought-client.js must contain zero innerHTML');
  assert.equal(thoughtSettingsSrc.includes('innerHTML'), false, 'thought-settings-ui.js must contain zero innerHTML');

  // M4 + M6: workbench has zero legacy comet drawing and replica thought demo builds DOM without innerHTML sourceHtml
  const wbCss = fs.readFileSync(path.join(ROOT, 'workbench', 'styles', 'v2-components.css'), 'utf8');
  const wbApp = fs.readFileSync(path.join(ROOT, 'workbench', 'app.js'), 'utf8');
  const wbReplica = fs.readFileSync(path.join(ROOT, 'workbench', 'replica.js'), 'utf8');
  assert.equal(wbCss.includes('data-ag-cs-thought-streaming'), false, 'workbench v2-components.css must remove legacy comet styling');
  assert.equal(wbApp.includes('data-ag-cs-thought-streaming="1"'), false, 'workbench app.js must stop stamping legacy comet attr');
  assert.equal(wbReplica.includes('sourceHtml'), false, 'workbench replica.js must build thought demo via createElement, not sourceHtml');
  assert.ok(wbReplica.includes('populateThoughtDemoDom'), 'workbench replica.js must populate thought demo via DOM builder');

  // M5: LEGACY_RETIRED_CLEANUP & REMOVE_EXPRESSION must scope .ag-cs-thinking-spark strictly to Prism-owned nodes
  assert.ok(
    cdp.LEGACY_RETIRED_CLEANUP.selectors.includes('.ag-cs-thinking-spark[data-ag-owned="1"]'),
    'LEGACY_RETIRED_CLEANUP.selectors must scope .ag-cs-thinking-spark to [data-ag-owned="1"]'
  );
  assert.equal(
    /\.ag-cs-thinking-spark(?![\[])/.test(cdp.LEGACY_RETIRED_CLEANUP.selectors),
    false,
    'LEGACY_RETIRED_CLEANUP.selectors must not remove unmarked host .ag-cs-thinking-spark nodes'
  );
  for (const attr of ['data-ag-cs-pane-camp', 'data-ag-cs-spark-streaming', 'data-ag-cs-thought-streaming']) {
    assert.ok(cdp.LEGACY_RETIRED_CLEANUP.nodeAttrs.includes(attr), `LEGACY_RETIRED_CLEANUP.nodeAttrs includes ${attr}`);
    const shortKey = attr.replace(/^data-ag-cs-/, '');
    assert.ok(cdp.REMOVE_EXPRESSION.includes(attr) || cdp.REMOVE_EXPRESSION.includes(shortKey), `REMOVE_EXPRESSION cleans ${attr}`);
  }
  assert.ok(
    cdp.REMOVE_EXPRESSION.includes('.ag-cs-thinking-spark[data-ag-owned="1"]'),
    'REMOVE_EXPRESSION must scope .ag-cs-thinking-spark to [data-ag-owned="1"]'
  );
  assert.equal(
    /\.ag-cs-thinking-spark(?![\[])/.test(cdp.REMOVE_EXPRESSION),
    false,
    'REMOVE_EXPRESSION must not remove unmarked host .ag-cs-thinking-spark nodes'
  );
  assert.ok(cdp.REMOVE_EXPRESSION.includes('data-ag-thought-streaming'), 'REMOVE_EXPRESSION cleans semantic data-ag-thought-streaming');
  assert.ok(cdp.REMOVE_EXPRESSION.includes('data-op-card-view'), 'REMOVE_EXPRESSION cleans data-op-card-view');

  const ch1Bytes = Buffer.byteLength(cdp.buildInjectExpression(cdp.DEFAULT_CONFIG), 'utf8');
  assert.ok(ch1Bytes < 450000, `Ch1 bundle must remain < 450,000 B, got ${ch1Bytes}`);
});

test('Direction A Thought i18n: 8 locales + yue alias parity across i18n-locales.js and thought-client.js', () => {
  const newKeys = [
    'thoughtCardTitle',
    'thoughtTabCompare',
    'thoughtTabTranslated',
    'thoughtTabOriginal',
    'thoughtTranslating',
  ];
  for (const key of newKeys) {
    assert.ok(Array.isArray(i18nLocales.UI_TABLE[key]), `UI_TABLE.${key} must exist`);
    assert.equal(i18nLocales.UI_TABLE[key].length, 8, `UI_TABLE.${key} must define all 8 languages`);
    for (let i = 0; i < 8; i++) {
      assert.ok(String(i18nLocales.UI_TABLE[key][i] || '').trim().length > 0, `UI_TABLE.${key}[${i}] must be non-empty`);
    }
  }

  const zh = i18nLocales.getUiStrings('zh-CN');
  const yue = i18nLocales.getUiStrings('yue');
  assert.equal(zh.thoughtCardTitle, '思考过程');
  assert.equal(zh.thoughtTabCompare, '对照');
  assert.equal(zh.thoughtTabTranslated, '译文');
  assert.equal(zh.thoughtTabOriginal, '原文');
  assert.equal(zh.thoughtTranslating, '翻译中…');
  for (const key of newKeys) {
    assert.equal(yue[key], zh[key], `yue alias must match zh-CN for ${key}`);
  }
});

test('Direction A Thought translator-service code protection: inline code and fenced code blocks are never translated', async () => {
  const modUrl = pathToFileURL(path.join(ROOT, 'vendor', 'thought-translator', 'translator-service.mjs')).href;
  const { ThoughtTranslatorService } = await import(modUrl);
  const service = new ThoughtTranslatorService({ storePath: path.join(ROOT, '.tmp-never-written-thought-test.json') });

  const sampleInput = [
    'First inspect `buildInjectExpression()` inside `cdp.js` to verify channel budgets.',
    '',
    '```js',
    'const tokenLimit = 450000;',
    'function keepCodeUntranslated(value) { return value + 1; }',
    '```',
    '',
    'Finally confirm `data-thought-card-view` switches cleanly.',
  ].join('\n');

  const seenBodies = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    const q = u.searchParams.get('q') || '';
    seenBodies.push(q);
    // Simulate a machine translator that replaces English prose words with Chinese while keeping placeholders intact
    const translated = q
      .replace(/First inspect/gi, '首先检查')
      .replace(/inside/gi, '位于')
      .replace(/to verify channel budgets\./gi, '以验证通道体积预算。')
      .replace(/Finally confirm/gi, '最后确认')
      .replace(/switches cleanly\./gi, '切换流畅。');
    return {
      ok: true,
      status: 200,
      async json() {
        return [[[translated, q]]];
      },
    };
  };

  try {
    const out = await service.translateMachine(sampleInput, { targetLang: 'zh-CN' });
    assert.ok(out.includes('首先检查'), 'Prose before inline code should be translated');
    assert.ok(out.includes('`buildInjectExpression()`'), 'Inline code must stay untranslated verbatim');
    assert.ok(out.includes('`cdp.js`'), 'Inline file token must stay untranslated verbatim');
    assert.ok(out.includes('`data-thought-card-view`'), 'Inline attr code must stay untranslated verbatim');
    assert.ok(out.includes('const tokenLimit = 450000;'), 'Fenced code line 1 must stay untranslated verbatim');
    assert.ok(
      out.includes('function keepCodeUntranslated(value) { return value + 1; }'),
      'Fenced code line 2 must stay untranslated verbatim'
    );
    assert.equal(
      seenBodies.some((b) => b.includes('keepCodeUntranslated') || b.includes('buildInjectExpression')),
      false,
      'Code tokens and fenced code blocks must be masked before hitting MT endpoint'
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

test(
  'Direction A Thought Chromium E2E: 2-col row alignment, 3-way view toggle, streaming dot & pending text, narrow < 520px stack, untranslated code scroll, light/dark computed styles, idle 0 rAF, reduced-motion',
  { skip: !CHROMIUM_BIN },
  async () => {
    const evalSrc = `(async () => {
      const cssText = ${JSON.stringify(styleCss)};
      const clientSrc = ${JSON.stringify(thoughtClientSrc)};
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const waitFor = async (pred, timeoutMs = 4000) => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          if (pred()) return true;
          await wait(25);
        }
        return Boolean(pred());
      };

      const html = document.documentElement;
      html.setAttribute('data-ag-cs-style', '1');
      html.setAttribute('data-ag-cs-palette', 'obsidian');
      html.setAttribute('data-ag-cs-theme', 'dark');
      html.setAttribute('data-ag-cs-lang', 'zh-CN');
      html.setAttribute('data-ag-cs-cjk', '1');

      const stMain = document.createElement('style');
      stMain.textContent = cssText;
      document.head.appendChild(stMain);

      const stHost = document.createElement('style');
      stHost.textContent = [
        'body{margin:0;padding:16px;background:var(--ag-ui-bg);color:var(--ag-ui-fg);font-family:var(--ag-ui-font-sans);}',
        '#host-wrap{width:760px;box-sizing:border-box;}',
        '.prose p{margin:18px 0 !important;padding:9px !important;color:rgb(255,0,128) !important;}',
        '.prose li{margin:14px 0 !important;padding:7px !important;color:rgb(255,0,128) !important;}',
        '.prose blockquote{margin:16px 0 !important;padding:14px !important;border-left:6px solid rgb(255,0,128) !important;background-color:rgb(255,0,128) !important;font-style:italic !important;}',
        '.prose blockquote p::before,.prose blockquote p::after{content:"\\"" !important;}',
        '.prose pre{margin:20px 0 !important;padding:24px !important;background-color:rgb(255,0,128) !important;}',
      ].join('');
      document.head.appendChild(stHost);

      const hostWrap = document.createElement('div');
      hostWrap.id = 'host-wrap';
      const conv = document.createElement('div');
      conv.setAttribute('data-testid', 'conversation-view');
      const agentResp = document.createElement('div');
      agentResp.setAttribute('data-testid', 'agent-response');
      const proseWrap = document.createElement('div');
      proseWrap.className = 'prose';
      const trig = document.createElement('button');
      trig.type = 'button';
      trig.setAttribute('data-testid', 'thinking-collapsible-trigger');
      trig.setAttribute('aria-expanded', 'true');
      trig.textContent = 'Thought for 4s';

      const panel = document.createElement('div');
      panel.id = 'thought-panel';

      const p1 = document.createElement('p');
      p1.append('First inspect ');
      const c1 = document.createElement('code');
      c1.textContent = 'buildInjectExpression()';
      p1.append(c1, ' to confirm Channel 1 stays under budget.');
      panel.appendChild(p1);

      const ul = document.createElement('ul');
      for (const item of ['Check dark and light tokens for neutral contrast.', 'Verify narrow viewport stacking under 520px.']) {
        const li = document.createElement('li');
        li.textContent = item;
        ul.appendChild(li);
      }
      panel.appendChild(ul);

      const bq = document.createElement('blockquote');
      bq.textContent = 'Keep original reasoning on the left and translated text on the right in the exact same grid row.';
      panel.appendChild(bq);

      const pre = document.createElement('pre');
      const preCode = document.createElement('code');
      preCode.textContent = 'const ultraLongIdentifierForHorizontalOverflowCheck = computeDeterministicLayoutMatrix({ width: 760, columns: 2, gap: 16, preserveMono: true, allowHorizontalScroll: true });';
      pre.appendChild(preCode);
      panel.appendChild(pre);

      const p2 = document.createElement('p');
      p2.textContent = 'Finally verify streaming indicator disappears immediately after completion.';
      panel.appendChild(p2);

      proseWrap.append(trig, panel);
      agentResp.append(proseWrap);
      conv.append(agentResp);
      hostWrap.appendChild(conv);
      document.body.appendChild(hostWrap);

      window.__streamCallbacks = [];
      window.__agPrismThoughtBridge = {
        call: async () => ({ ok: true, stylePreset: 'technical', viewMode: 'bilingual', entries: {} }),
        translateStream: (req, onPartial) => new Promise((resolve) => {
          window.__streamCallbacks.push({ req, onPartial, resolve });
        }),
      };

      const sc = document.createElement('script');
      sc.textContent = clientSrc;
      document.head.appendChild(sc);

      const api = window.__agPrismThought;
      api.sync({ thoughtTranslate: 'ai', thoughtView: 'bilingual', thoughtTrigger: 'expand', language: 'zh-CN' });
      api.scanImmediate();
      await wait(80);
      await waitFor(() => window.__streamCallbacks.length > 0, 2000);

      const ov = panel.querySelector('.ag-prism-thought-overlay');
      const head = ov.querySelector('.ag-prism-thought-head');
      const titleEl = ov.querySelector('.ag-prism-thought-title');
      const seg = ov.querySelector('.ag-prism-thought-seg');
      const segBtns = Array.from(seg.querySelectorAll('.ag-prism-thought-seg-btn'));
      const dot = ov.querySelector('.ag-prism-thought-stream-dot');
      const grid = ov.querySelector('.ag-prism-thought-grid');
      const bodyEl = ov.querySelector('.ag-prism-thought-body');

      const checkNoTr = (el) => ({
        translate: el.getAttribute('translate'),
        noTr: el.getAttribute('data-no-translate'),
        locSkip: el.getAttribute('data-ag-localization-skip'),
        agySkip: el.getAttribute('data-agy-no-translate'),
        zhSkip: el.getAttribute('data-antigravity-zh-skip'),
        noI18n: el.hasAttribute('data-ag-no-i18n'),
      });
      const ownedNoTr = {
        ov: checkNoTr(ov),
        head: checkNoTr(head),
        title: checkNoTr(titleEl),
        seg: checkNoTr(seg),
        dot: checkNoTr(dot),
        grid: checkNoTr(grid),
        body: checkNoTr(bodyEl),
        panelUntagged: !panel.hasAttribute('translate') && !panel.hasAttribute('data-no-translate'),
      };

      // Emit partial streaming text on the latest active flight (after get-cache settles styleTag)
      const job = window.__streamCallbacks[window.__streamCallbacks.length - 1];
      const partialZh = [
        '首先检查 \`buildInjectExpression()\`，确认通道 1 体积控制在预算以内。',
        '- 检查暗色与亮色令牌的中性对比度。',
        '- 验证 520px 以下窄宽度时的上下堆叠布局。',
      ].join('\\n');
      job.onPartial(partialZh);
      await waitFor(() => grid.querySelectorAll('.ag-prism-thought-cell-dst p').length >= 1 && grid.querySelectorAll('.ag-prism-thought-cell-pending').length >= 1, 3000);

      const streamingDotCs = getComputedStyle(dot);
      const pendingEls = Array.from(grid.querySelectorAll('.ag-prism-thought-cell-pending'));
      const pendingCs = pendingEls[0] ? getComputedStyle(pendingEls[0]) : null;
      const streamingSnapshot = {
        reqText: job.req.text,
        dataStreaming: ov.getAttribute('data-streaming'),
        dotHidden: dot.hidden,
        dotDisplay: streamingDotCs.display,
        dotBg: streamingDotCs.backgroundColor,
        dotShadow: streamingDotCs.boxShadow,
        dotAnimName: streamingDotCs.animationName,
        pendingCount: pendingEls.length,
        pendingText: pendingEls[0]?.textContent || '',
        pendingFontSize: pendingCs?.fontSize || '',
        pendingColor: pendingCs?.color || '',
        pendingAnimName: pendingCs?.animationName || '',
        pendingBgImg: pendingCs?.backgroundImage || '',
      };

      // Resolve final full translation
      const fullZh = [
        '首先检查 \`buildInjectExpression()\`，确认通道 1 体积控制在预算以内。',
        '- 检查暗色与亮色令牌的中性对比度。',
        '- 验证 520px 以下窄宽度时的上下堆叠布局。',
        '> 将原文推理保留在左侧，译文放在右侧，并在同一网格行中自然对齐。',
        '\`\`\`js',
        'const ultraLongIdentifierForHorizontalOverflowCheck = computeDeterministicLayoutMatrix({ width: 760, columns: 2, gap: 16, preserveMono: true, allowHorizontalScroll: true });',
        '\`\`\`',
        '最后确认翻译完成后流式呼吸指示点立即消失。',
      ].join('\\n');
      job.resolve({ ok: true, text: fullZh, engine: 'ai' });
      await waitFor(() => !ov.hasAttribute('data-streaming') && grid.querySelectorAll('.ag-prism-thought-cell-dst pre').length === 1, 5000);
      await wait(400);

      const finishedDotCs = getComputedStyle(dot);
      const finishedDotSnapshot = {
        dataStreaming: ov.hasAttribute('data-streaming'),
        hidden: dot.hidden,
        display: finishedDotCs.display,
        pendingRemaining: grid.querySelectorAll('.ag-prism-thought-cell-pending').length,
      };
      const srcCells = Array.from(grid.querySelectorAll('.ag-prism-thought-cell-src'));
      const dstCells = Array.from(grid.querySelectorAll('.ag-prism-thought-cell-dst'));
      const gridRect = grid.getBoundingClientRect();
      const rowPairs = srcCells.map((s, idx) => {
        const d = dstCells[idx];
        const sr = s.getBoundingClientRect();
        const dr = d.getBoundingClientRect();
        return {
          idx,
          srcTop: Math.round(sr.top),
          dstTop: Math.round(dr.top),
          srcHeight: Math.round(sr.height),
          dstHeight: Math.round(dr.height),
          srcRight: Math.round(sr.right),
          dstLeft: Math.round(dr.left),
          gap: Math.round(dr.left - sr.right),
          srcWidth: Math.round(sr.width),
          dstWidth: Math.round(dr.width),
        };
      });

      const preSrc = grid.querySelector('.ag-prism-thought-cell-src pre');
      const preDst = grid.querySelector('.ag-prism-thought-cell-dst pre');
      const inlineCodeSrc = grid.querySelector('.ag-prism-thought-cell-src code.ag-prism-thought-code');
      const inlineCodeDst = grid.querySelector('.ag-prism-thought-cell-dst code.ag-prism-thought-code');
      const preSrcCs = getComputedStyle(preSrc);
      const preDstCs = getComputedStyle(preDst);
      const inlineCs = getComputedStyle(inlineCodeDst);

      const bqDst = grid.querySelector('.ag-prism-thought-cell-dst blockquote');
      const bqDstCs = getComputedStyle(bqDst);
      const bqDstBeforeCs = getComputedStyle(bqDst, '::before');

      const readThemeStyles = () => {
        const ovCs = getComputedStyle(ov);
        const titleCs = getComputedStyle(titleEl);
        const gridCs = getComputedStyle(grid);
        const dividerCs = getComputedStyle(grid, '::before');
        const srcCs = getComputedStyle(srcCells[0].querySelector('p'));
        const dstCs = getComputedStyle(dstCells[0].querySelector('p'));
        const liDst = grid.querySelector('.ag-prism-thought-cell-dst li');
        const liDstCs = getComputedStyle(liDst);
        const bqCurCs = getComputedStyle(bqDst);
        const preCurCs = getComputedStyle(preDst);
        const activeBtn = seg.querySelector('.ag-prism-thought-seg-btn[data-active="1"]');
        const activeBtnCs = getComputedStyle(activeBtn);
        return {
          ovBorderWidth: ovCs.borderTopWidth,
          ovBorderColor: ovCs.borderTopColor,
          ovRadius: ovCs.borderTopLeftRadius,
          ovPaddingTop: ovCs.paddingTop,
          ovPaddingLeft: ovCs.paddingLeft,
          ovBg: ovCs.backgroundColor,
          ovBgImg: ovCs.backgroundImage,
          ovShadow: ovCs.boxShadow,
          titleFontSize: titleCs.fontSize,
          titleColor: titleCs.color,
          segHeight: activeBtnCs.height,
          segFontSize: activeBtnCs.fontSize,
          segActiveBg: activeBtnCs.backgroundColor,
          segActiveShadow: activeBtnCs.boxShadow,
          segActiveBgImg: activeBtnCs.backgroundImage,
          gridDisplay: gridCs.display,
          gridColGap: gridCs.columnGap,
          dividerDisplay: dividerCs.display,
          dividerWidth: dividerCs.width,
          dividerBg: dividerCs.backgroundColor,
          srcFontSize: srcCs.fontSize,
          srcLineHeight: srcCs.lineHeight,
          srcColor: srcCs.color,
          srcFontFamily: srcCs.fontFamily,
          srcMarginTop: srcCs.marginTop,
          srcPaddingTop: srcCs.paddingTop,
          dstFontSize: dstCs.fontSize,
          dstLineHeight: dstCs.lineHeight,
          dstColor: dstCs.color,
          dstFontFamily: dstCs.fontFamily,
          dstMarginTop: dstCs.marginTop,
          dstPaddingTop: dstCs.paddingTop,
          liMarginTop: liDstCs.marginTop,
          liPaddingLeft: liDstCs.paddingLeft,
          liColor: liDstCs.color,
          bqBgImg: bqCurCs.backgroundImage,
          bqBgColor: bqCurCs.backgroundColor,
          bqBorderLeftWidth: bqCurCs.borderLeftWidth,
          bqFontStyle: bqCurCs.fontStyle,
          bqMarginTop: bqCurCs.marginTop,
          preMarginTop: preCurCs.marginTop,
          prePaddingTop: preCurCs.paddingTop,
          preBgColor: preCurCs.backgroundColor,
          hostPDisplay: getComputedStyle(panel.querySelector(':scope > p')).display,
        };
      };

      const darkStyles = readThemeStyles();

      html.classList.add('no-transitions');
      html.setAttribute('data-ag-cs-theme', 'light');
      await wait(40);
      const lightStyles = readThemeStyles();
      html.setAttribute('data-ag-cs-theme', 'dark');
      await wait(40);
      html.classList.remove('no-transitions');

      const views = {};
      views.bilingual = {
        cardView: ov.getAttribute('data-thought-card-view'),
        title: titleEl.textContent,
        gridDisplay: getComputedStyle(grid).display,
        bodyDisplay: getComputedStyle(bodyEl).display,
        checkedSeg: segBtns.find((b) => b.getAttribute('aria-checked') === 'true')?.getAttribute('data-thought-seg'),
      };

      segBtns[1].click();
      await wait(20);
      views.immersive = {
        cardView: ov.getAttribute('data-thought-card-view'),
        title: titleEl.textContent,
        gridDisplay: getComputedStyle(grid).display,
        bodyDisplay: getComputedStyle(bodyEl).display,
        checkedSeg: segBtns.find((b) => b.getAttribute('aria-checked') === 'true')?.getAttribute('data-thought-seg'),
      };

      segBtns[2].click();
      await wait(20);
      views.raw = {
        cardView: ov.getAttribute('data-thought-card-view'),
        title: titleEl.textContent,
        gridDisplay: getComputedStyle(grid).display,
        bodyDisplay: getComputedStyle(bodyEl).display,
        dstDisplay: getComputedStyle(dstCells[0]).display,
        srcDisplay: getComputedStyle(srcCells[0]).display,
        checkedSeg: segBtns.find((b) => b.getAttribute('aria-checked') === 'true')?.getAttribute('data-thought-seg'),
      };

      segBtns[0].click();
      await wait(20);

      hostWrap.style.width = '420px';
      await wait(40);
      const narrowGridCs = getComputedStyle(grid);
      const narrowDividerCs = getComputedStyle(grid, '::before');
      const narrowColGap = narrowGridCs.columnGap;
      const narrowDividerDisplay = narrowDividerCs.display;
      const narrowPairs = srcCells.map((s, idx) => {
        const d = dstCells[idx];
        const sr = s.getBoundingClientRect();
        const dr = d.getBoundingClientRect();
        const dcs = getComputedStyle(d);
        return {
          idx,
          srcLeft: Math.round(sr.left),
          dstLeft: Math.round(dr.left),
          srcBottom: Math.round(sr.bottom),
          dstTop: Math.round(dr.top),
          dstBorderLeftWidth: dcs.borderLeftWidth,
          dstBorderLeftColor: dcs.borderLeftColor,
          dstShadow: dcs.boxShadow,
        };
      });

      hostWrap.style.width = '760px';
      await wait(40);

      const localeSnapshots = {};
      for (const lc of ['zh-CN', 'zh-TW', 'en', 'ja', 'ko', 'es', 'fr', 'de', 'yue']) {
        html.setAttribute('data-ag-cs-lang', lc);
        api.sync({ thoughtTranslate: 'ai', thoughtView: 'bilingual', thoughtTrigger: 'expand', language: lc });
        localeSnapshots[lc] = {
          title: titleEl.textContent,
          tabs: segBtns.map((b) => b.textContent),
        };
      }
      html.setAttribute('data-ag-cs-lang', 'zh-CN');
      api.sync({ thoughtTranslate: 'ai', thoughtView: 'bilingual', thoughtTrigger: 'expand', language: 'zh-CN' });

      let idleRafCount = 0;
      const origRaf = window.requestAnimationFrame;
      window.requestAnimationFrame = function patchedRaf(cb) {
        idleRafCount++;
        return origRaf.call(window, cb);
      };
      await wait(420);
      window.requestAnimationFrame = origRaf;

      dot.hidden = false;
      dot.style.display = '';
      html.setAttribute('data-ag-cs-motion', 'off');
      await wait(20);
      const motionOffDotCs = getComputedStyle(dot);
      const motionOffDot = {
        animationName: motionOffDotCs.animationName,
        opacity: motionOffDotCs.opacity,
      };
      html.removeAttribute('data-ag-cs-motion');

      return {
        ownedNoTr,
        streamingSnapshot,
        finishedDot: finishedDotSnapshot,
        gridWidth: Math.round(gridRect.width),
        rowPairs,
        codeCheck: {
          preSrcText: preSrc.textContent,
          preDstText: preDst.textContent,
          preSrcFont: preSrcCs.fontFamily,
          preDstFont: preDstCs.fontFamily,
          preDstOverflowX: preDstCs.overflowX,
          preDstScrollWidth: preDst.scrollWidth,
          preDstClientWidth: preDst.clientWidth,
          preCellWidth: Math.round(preDst.parentElement.getBoundingClientRect().width),
          inlineCodeSrc: inlineCodeSrc.textContent,
          inlineCodeDst: inlineCodeDst.textContent,
          inlineFont: inlineCs.fontFamily,
          hasUlInBoth: Boolean(grid.querySelector('.ag-prism-thought-cell-src ul') && grid.querySelector('.ag-prism-thought-cell-dst ul')),
          hasBqInBoth: Boolean(grid.querySelector('.ag-prism-thought-cell-src blockquote') && grid.querySelector('.ag-prism-thought-cell-dst blockquote')),
          bqBgImg: bqDstCs.backgroundImage,
          bqShadow: bqDstCs.boxShadow,
          bqBeforeContent: bqDstBeforeCs.content,
          preDstShadow: preDstCs.boxShadow,
        },
        darkStyles,
        lightStyles,
        views,
        narrow: {
          colGap: narrowColGap,
          dividerDisplay: narrowDividerDisplay,
          pairs: narrowPairs,
        },
        localeSnapshots,
        idleRafCount,
        motionOffDot,
      };
    })()`;

    const res = await runInHeadlessChromium(evalSrc, CHROMIUM_BIN, {
      requestTimeoutMs: 15000,
      async onCdp(send, value) {
        await send('Emulation.setEmulatedMedia', {
          features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
        });
        const rmOut = await send('Runtime.evaluate', {
          expression: `(() => {
            const dot = document.querySelector('.ag-prism-thought-stream-dot');
            const cs = getComputedStyle(dot);
            return { animationName: cs.animationName, opacity: cs.opacity };
          })()`,
          returnByValue: true,
        });
        value.reducedMotionDot = rmOut.result?.value;
        return value;
      },
    });

    // 1) Anti-translation attributes on owned DOM roots; host panel untagged
    for (const key of ['ov', 'head', 'title', 'seg', 'dot', 'grid', 'body']) {
      const rec = res.ownedNoTr[key];
      assert.equal(rec.translate, 'no', `${key} must carry translate="no"`);
      assert.equal(rec.noTr, 'true', `${key} must carry data-no-translate="true"`);
      assert.equal(rec.locSkip, 'true', `${key} must carry data-ag-localization-skip="true"`);
      assert.equal(rec.agySkip, 'true', `${key} must carry data-agy-no-translate="true"`);
      assert.equal(rec.zhSkip, '1', `${key} must carry data-antigravity-zh-skip="1"`);
      assert.equal(rec.noI18n, true, `${key} must carry data-ag-no-i18n`);
    }
    assert.equal(res.ownedNoTr.panelUntagged, true, 'Host thought panel must remain untagged');

    // 2) Streaming state: breathing dot visible, monochrome accent, no glow, pending cells show 11px muted "翻译中…" with no shimmer
    assert.equal(res.streamingSnapshot.dataStreaming, '1');
    assert.equal(res.streamingSnapshot.dotHidden, false);
    assert.notEqual(res.streamingSnapshot.dotDisplay, 'none');
    assert.deepEqual(toRgb(res.streamingSnapshot.dotBg), [110, 160, 247], 'Dark streaming dot must use --ag-ui-accent (#6EA0F7)');
    assert.equal(res.streamingSnapshot.dotShadow, 'none', 'Streaming dot must have zero glow');
    assert.equal(res.streamingSnapshot.dotAnimName, 'ag-cs-run-breath', 'Streaming dot must share running-indicator breathing keyframe');
    assert.ok(res.streamingSnapshot.pendingCount >= 1, 'Untranslated trailing blocks must render pending placeholder');
    assert.equal(res.streamingSnapshot.pendingText, '翻译中…');
    assert.equal(res.streamingSnapshot.pendingFontSize, '11px');
    assert.deepEqual(toRgb(res.streamingSnapshot.pendingColor), [142, 142, 151], 'Pending text must use --ag-ui-fg-muted');
    assert.equal(res.streamingSnapshot.pendingAnimName, 'none', 'Pending text must have zero skeleton shimmer animation');
    assert.equal(res.streamingSnapshot.pendingBgImg, 'none', 'Pending text must have zero shimmer gradient');

    // 3) Finished state: breathing dot disappears and zero pending placeholders remain
    assert.equal(res.finishedDot.dataStreaming, false);
    assert.equal(res.finishedDot.hidden, true);
    assert.equal(res.finishedDot.display, 'none');
    assert.equal(res.finishedDot.pendingRemaining, 0);

    // 4) 2-column grid alignment: every left/right pair shares exact grid row top & height with 16px column gap
    assert.equal(res.rowPairs.length, 5, 'Expected 5 aligned block pairs (p, ul, blockquote, pre, p)');
    for (const pair of res.rowPairs) {
      assert.equal(pair.srcTop, pair.dstTop, `Pair ${pair.idx} left & right cells must start on the exact same grid row`);
      assert.equal(pair.srcHeight, pair.dstHeight, `Pair ${pair.idx} left & right cells must naturally match row height`);
      assert.ok(pair.dstLeft > pair.srcRight, `Pair ${pair.idx} right cell must be to the right of left cell`);
      assert.ok(Math.abs(pair.gap - 16) <= 1, `Pair ${pair.idx} column gap must be 16px, got ${pair.gap}`);
    }

    // 5) Lists, quotes, inline code, and overflowing code block stay aligned, monospace, untranslated, and self-scrolling
    assert.equal(res.codeCheck.hasUlInBoth, true, 'List must render in both columns');
    assert.equal(res.codeCheck.hasBqInBoth, true, 'Blockquote must render in both columns');
    assert.equal(res.codeCheck.bqBgImg, 'none', 'Card blockquote must not inherit host prose gradient wash');
    assert.equal(res.codeCheck.bqShadow, 'none', 'Card blockquote must have zero glow');
    assert.equal(res.codeCheck.bqBeforeContent, 'none', 'Card blockquote must not inherit host prose glowing ::before bar');
    assert.equal(res.codeCheck.preDstShadow, 'none', 'Card code block must not inherit host prose shadow');
    assert.equal(res.codeCheck.inlineCodeSrc, 'buildInjectExpression()');
    assert.equal(res.codeCheck.inlineCodeDst, 'buildInjectExpression()', 'Inline code must stay untranslated');
    assert.equal(res.codeCheck.preSrcText, res.codeCheck.preDstText, 'Code block must stay verbatim untranslated');
    assert.match(res.codeCheck.preDstFont, /mono|code|consolas/i, 'Code block must remain monospace');
    assert.match(res.codeCheck.inlineFont, /mono|code|consolas/i, 'Inline code must remain monospace');
    assert.equal(res.codeCheck.preDstOverflowX, 'auto', 'Code block must scroll horizontally on overflow');
    assert.ok(res.codeCheck.preDstScrollWidth > res.codeCheck.preDstClientWidth, 'Wide code block must overflow within its own scroll container');
    assert.ok(res.codeCheck.preCellWidth <= res.gridWidth / 2, 'Overflowing code block must not blow out its grid column');

    // 6) Dark & Light computed styles
    for (const [label, st, expFg, expFgSec, expMuted] of [
      ['dark', res.darkStyles, [237, 237, 239], [161, 161, 170], [142, 142, 151]],
      ['light', res.lightStyles, [24, 24, 27], [82, 82, 91], [107, 107, 116]],
    ]) {
      assert.equal(st.ovBorderWidth, '1px', `${label} outer card border width`);
      assert.equal(st.ovRadius, '12px', `${label} outer card border-radius (--ag-ui-r-md)`);
      assert.equal(st.ovPaddingTop, '10px', `${label} outer card vertical padding`);
      assert.equal(st.ovPaddingLeft, '12px', `${label} outer card horizontal padding`);
      assert.equal(st.ovBgImg, 'none', `${label} outer card must have zero gradient`);
      assert.equal(st.ovShadow, 'none', `${label} outer card must have zero glow/shadow`);
      assert.equal(st.titleFontSize, '11px', `${label} header title font-size`);
      assert.deepEqual(toRgb(st.titleColor), expMuted, `${label} header title muted color`);
      assert.equal(st.segHeight, '24px', `${label} segmented control height`);
      assert.equal(st.segFontSize, '11.5px', `${label} segmented control font-size`);
      assert.equal(st.segActiveShadow, 'none', `${label} active segment must have zero glow`);
      assert.equal(st.segActiveBgImg, 'none', `${label} active segment must have zero sweep/gradient`);
      assert.equal(st.gridDisplay, 'grid', `${label} comparison body must be CSS grid`);
      assert.equal(st.gridColGap, '16px', `${label} comparison column gap`);
      assert.equal(st.dividerDisplay, 'block', `${label} center vertical divider visible`);
      assert.equal(st.dividerWidth, '1px', `${label} center vertical divider width`);
      assert.equal(st.srcFontSize, '12px', `${label} left original font-size (--ag-ui-fs-body)`);
      assert.equal(st.dstFontSize, '12px', `${label} right translated font-size (--ag-ui-fs-body)`);
      assert.ok(Math.abs(parseFloat(st.srcLineHeight) - 19.8) <= 0.6, `${label} left line-height ~1.65 (19.8px), got ${st.srcLineHeight}`);
      assert.ok(Math.abs(parseFloat(st.dstLineHeight) - 19.8) <= 0.6, `${label} right line-height ~1.65 (19.8px), got ${st.dstLineHeight}`);
      assert.deepEqual(toRgb(st.srcColor), expFgSec, `${label} left original must use --ag-ui-fg-secondary`);
      assert.deepEqual(toRgb(st.dstColor), expFg, `${label} right translated must use --ag-ui-fg`);
      assert.match(st.srcFontFamily, /Google Sans Flex/i, `${label} left original must use --ag-ui-font-sans`);
      assert.match(st.dstFontFamily, /Google Sans Flex/i, `${label} right translated must use --ag-ui-font-sans`);
      assert.equal(st.srcMarginTop, '0px', `${label} M3: .prose !important margin must not bleed into card p`);
      assert.equal(st.srcPaddingTop, '0px', `${label} M3: .prose !important padding must not bleed into card p`);
      assert.equal(st.dstMarginTop, '0px', `${label} M3: .prose !important margin must not bleed into card dst p`);
      assert.equal(st.dstPaddingTop, '0px', `${label} M3: .prose !important padding must not bleed into card dst p`);
      assert.equal(st.liMarginTop, '0px', `${label} M3: .prose !important margin must not bleed into first card li`);
      assert.equal(st.liPaddingLeft, '0px', `${label} M3: .prose !important padding must not bleed into card li`);
      assert.deepEqual(toRgb(st.liColor), expFg, `${label} M3: .prose !important color must not override card li`);
      assert.equal(st.bqBgImg, 'none', `${label} card blockquote must have zero gradient wash`);
      assert.notDeepEqual(toRgb(st.bqBgColor), [255, 0, 128], `${label} M3: .prose !important blockquote bg must not bleed`);
      assert.equal(st.bqBorderLeftWidth, '2px', `${label} card blockquote must keep 2px neutral left border`);
      assert.equal(st.bqFontStyle, 'normal', `${label} M3: .prose !important italic must not bleed into card blockquote`);
      assert.equal(st.bqMarginTop, '0px', `${label} M3: .prose !important margin must not bleed into card blockquote`);
      assert.equal(st.preMarginTop, '0px', `${label} M3: .prose !important margin must not bleed into card pre`);
      assert.equal(st.prePaddingTop, '8px', `${label} M3: .prose !important padding must not override card pre`);
      assert.notDeepEqual(toRgb(st.preBgColor), [255, 0, 128], `${label} M3: .prose !important pre bg must not bleed`);
      assert.equal(st.hostPDisplay, 'none', `${label} duplicate host paragraph hidden while card active`);
    }
    assert.notEqual(res.darkStyles.ovBg, res.lightStyles.ovBg, 'Dark & light card backgrounds must adapt to theme');
    assert.notEqual(res.darkStyles.segActiveBg, res.lightStyles.segActiveBg, 'Dark & light active segment fills must adapt to theme');

    // 7) 3-way view toggle (对照 / 译文 / 原文)
    assert.equal(res.views.bilingual.cardView, 'bilingual');
    assert.equal(res.views.bilingual.title, '思考过程 · 对照');
    assert.equal(res.views.bilingual.gridDisplay, 'grid');
    assert.equal(res.views.bilingual.bodyDisplay, 'none');
    assert.equal(res.views.bilingual.checkedSeg, 'bilingual');

    assert.equal(res.views.immersive.cardView, 'immersive');
    assert.equal(res.views.immersive.title, '思考过程 · 译文');
    assert.equal(res.views.immersive.gridDisplay, 'none');
    assert.equal(res.views.immersive.bodyDisplay, 'block');
    assert.equal(res.views.immersive.checkedSeg, 'immersive');

    assert.equal(res.views.raw.cardView, 'raw');
    assert.equal(res.views.raw.title, '思考过程 · 原文');
    assert.equal(res.views.raw.gridDisplay, 'grid');
    assert.equal(res.views.raw.bodyDisplay, 'none');
    assert.equal(res.views.raw.dstDisplay, 'none');
    assert.notEqual(res.views.raw.srcDisplay, 'none');
    assert.equal(res.views.raw.checkedSeg, 'raw');

    // 8) Narrow width (< 520px): vertical stacking, divider hidden, 2px accent bar on translated cells with zero glow
    assert.equal(res.narrow.dividerDisplay, 'none', 'Narrow container must hide center vertical divider');
    for (const pair of res.narrow.pairs) {
      assert.equal(pair.srcLeft, pair.dstLeft, `Narrow pair ${pair.idx} must stack in a single column`);
      assert.ok(pair.dstTop >= pair.srcBottom, `Narrow pair ${pair.idx} translated cell must stack below original`);
      assert.equal(pair.dstBorderLeftWidth, '2px', `Narrow pair ${pair.idx} translated cell must have 2px accent bar`);
      assert.deepEqual(toRgb(pair.dstBorderLeftColor), [110, 160, 247], `Narrow pair ${pair.idx} accent bar must use --ag-ui-accent`);
      assert.equal(pair.dstShadow, 'none', `Narrow pair ${pair.idx} accent bar must have zero glow`);
    }

    // 9) 8 locales + yue live switching
    assert.deepEqual(res.localeSnapshots['zh-CN'].tabs, ['对照', '译文', '原文']);
    assert.deepEqual(res.localeSnapshots.yue.tabs, ['对照', '译文', '原文']);
    assert.equal(res.localeSnapshots.yue.title, '思考过程 · 对照');
    assert.deepEqual(res.localeSnapshots['zh-TW'].tabs, ['對照', '譯文', '原文']);
    assert.deepEqual(res.localeSnapshots.en.tabs, ['Compare', 'Translated', 'Original']);
    assert.deepEqual(res.localeSnapshots.ja.tabs, ['対照', '訳文', '原文']);
    assert.deepEqual(res.localeSnapshots.ko.tabs, ['대조', '번역', '원문']);
    assert.deepEqual(res.localeSnapshots.es.tabs, ['Comparar', 'Traducción', 'Original']);
    assert.deepEqual(res.localeSnapshots.fr.tabs, ['Comparé', 'Traduction', 'Original']);
    assert.deepEqual(res.localeSnapshots.de.tabs, ['Vergleich', 'Übersetzung', 'Original']);

    // 10) Idle 0 rAF, motion-off & prefers-reduced-motion: reduce
    assert.equal(res.idleRafCount, 0, 'Idle thought card must schedule strictly 0 rAF frames');
    assert.equal(res.motionOffDot.animationName, 'none', 'motion=off must disable breathing animation');
    assert.equal(res.motionOffDot.opacity, '1', 'motion=off streaming dot must stay statically visible at opacity 1');
    assert.equal(res.reducedMotionDot.animationName, 'none', 'prefers-reduced-motion: reduce must disable streaming dot animation');
    assert.equal(res.reducedMotionDot.opacity, '1', 'prefers-reduced-motion: reduce must keep streaming dot visible at opacity 1');
  }
);

test(
  'B1 + B2 + M1 + M2 + M5 regressions: main@191aba2 exact request/sig & old-cache hit, lossless fence-mismatch alignment, partial diff preserves selection & skips hidden side, cancel cleanup, owned-only spark removal',
  { skip: !CHROMIUM_BIN },
  async () => {
    const injectExpr = cdp.buildInjectExpression(cdp.DEFAULT_CONFIG);
    const removeExpr = cdp.REMOVE_EXPRESSION;
    const evalSrc = `(async () => {
      const clientSrc = ${JSON.stringify(thoughtClientSrc)};
      const injectSrc = ${JSON.stringify(injectExpr)};
      const removeSrc = ${JSON.stringify(removeExpr)};
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const waitFor = async (pred, timeoutMs = 4000) => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          if (pred()) return true;
          await wait(20);
        }
        return Boolean(pred());
      };

      // --- M5: owned-only .ag-cs-thinking-spark cleanup (LEGACY_RETIRED_CLEANUP via inject & REMOVE_EXPRESSION) ---
      const makeSparkPair = () => {
        const hostSpark = document.createElement('span');
        hostSpark.className = 'ag-cs-thinking-spark';
        hostSpark.id = 'host-spark-' + Math.random().toString(36).slice(2);
        const ownedSpark = document.createElement('span');
        ownedSpark.className = 'ag-cs-thinking-spark';
        ownedSpark.setAttribute('data-ag-owned', '1');
        ownedSpark.id = 'owned-spark-' + Math.random().toString(36).slice(2);
        document.body.append(hostSpark, ownedSpark);
        return { hostSpark, ownedSpark };
      };
      const pairInject = makeSparkPair();
      (0, eval)(injectSrc);
      const m5AfterInject = {
        hostKept: pairInject.hostSpark.isConnected,
        ownedRemoved: !pairInject.ownedSpark.isConnected,
      };
      pairInject.hostSpark.remove();

      const pairRemove = makeSparkPair();
      (0, eval)(removeSrc);
      const m5AfterRemove = {
        hostKept: pairRemove.hostSpark.isConnected,
        ownedRemoved: !pairRemove.ownedSpark.isConnected,
      };
      pairRemove.hostSpark.remove();

      // Use immediate partials here. The previous Chromium test exercises animated delivery.
      document.documentElement.setAttribute('data-ag-cs-motion', 'off');

      // --- B1: Exact main@191aba2 request text, _v3_ signatures, distinct code keys, and old-cache hit ---
      const makeB1Panel = (codeBody) => {
        const trig = document.createElement('button');
        trig.setAttribute('data-testid', 'thinking-collapsible-trigger');
        trig.setAttribute('aria-expanded', 'true');
        trig.textContent = 'Thought for 4s';
        const panel = document.createElement('div');
        const p1 = document.createElement('p');
        p1.append('Inspect ');
        const ic = document.createElement('code');
        ic.textContent = 'buildInjectExpression()';
        p1.append(ic, ' first.');
        const ol = document.createElement('ol');
        for (const x of ['Read cache key.', 'Check ordering.']) {
          const li = document.createElement('li');
          li.textContent = x;
          ol.appendChild(li);
        }
        const bq = document.createElement('blockquote');
        bq.textContent = 'Keep signatures stable.';
        const pre = document.createElement('pre');
        const pc = document.createElement('code');
        pc.textContent = codeBody;
        pre.appendChild(pc);
        const p2 = document.createElement('p');
        p2.textContent = 'Done checking.';
        panel.append(p1, ol, bq, pre, p2);
        document.body.append(trig, panel);
        return { trig, panel };
      };

      const b1Reqs = [];
      window.__agPrismThoughtBridge = {
        call: async () => ({
          ok: true,
          stylePreset: 'technical',
          viewMode: 'bilingual',
          entries: {
            // Pre-seeded cache entry computed by main@191aba2 for b1Cached
            ai_technical_v3_mrc3cq_113: '检查 \`buildInjectExpression()\`。\\n1. 读取缓存键。\\n2. 检查顺序。\\n> 保持签名稳定。\\n\`\`\`js\\n  const alpha = 1;\\n\\n  return alpha + 2;\\n\`\`\`\\n检查完成。',
          },
        }),
        translateStream: (req) => {
          if (String(req?.mode || '').startsWith('tool-batch')) return Promise.resolve({ ok: true, items: [] });
          b1Reqs.push(req);
          return Promise.resolve({ ok: true, text: '译文B1', engine: 'ai' });
        },
      };

      const sc = document.createElement('script');
      sc.textContent = clientSrc;
      document.head.appendChild(sc);
      const api = window.__agPrismThought;
      api.sync({ thoughtTranslate: 'ai', thoughtView: 'bilingual', thoughtTrigger: 'expand', language: 'zh-CN' });
      await wait(60); // wait for get-cache hydration (activeStyleTag = ai_technical)

      const b1Cached = makeB1Panel('  const alpha = 1;\\n\\n  return alpha + 2;');
      const b1Fresh = makeB1Panel('  const beta = 99;\\n\\n  return beta * 3;');
      api.scanImmediate();
      await waitFor(() => b1Cached.panel.getAttribute('data-op-zh-ready') === '1' && b1Fresh.panel.getAttribute('data-op-zh-ready') === '1', 3000);
      await wait(80);

      const b1Res = {
        reqCount: b1Reqs.length,
        freshReqText: b1Reqs[0]?.text || '',
        cachedSig: b1Cached.panel.getAttribute('data-op-zh-sig'),
        freshSig: b1Fresh.panel.getAttribute('data-op-zh-sig'),
        cachedHasOl: Boolean(b1Cached.panel.querySelector('.ag-prism-thought-cell-src ol')),
        cachedHasBq: Boolean(b1Cached.panel.querySelector('.ag-prism-thought-cell-src blockquote')),
        cachedPreText: b1Cached.panel.querySelector('.ag-prism-thought-cell-src pre')?.textContent || '',
      };

      b1Cached.trig.remove(); b1Cached.panel.remove();
      b1Fresh.trig.remove(); b1Fresh.panel.remove();

      // --- B2: Omitted fences, extra fences, and unequal paragraph counts (zero lost translations) ---
      const makeCustomPanel = (blocks) => {
        const trig = document.createElement('button');
        trig.setAttribute('data-testid', 'thinking-collapsible-trigger');
        trig.setAttribute('aria-expanded', 'true');
        trig.textContent = 'Thought for 4s';
        const panel = document.createElement('div');
        for (const blk of blocks) {
          if (blk.k === 'pre') {
            const pre = document.createElement('pre');
            const code = document.createElement('code');
            code.textContent = blk.x;
            pre.appendChild(code);
            panel.appendChild(pre);
          } else {
            const p = document.createElement('p');
            p.textContent = blk.x;
            panel.appendChild(p);
          }
        }
        document.body.append(trig, panel);
        return { trig, panel };
      };

      const b2Replies = new Map();
      window.__agPrismThoughtBridge = {
        call: async () => ({ ok: true, stylePreset: 'technical', viewMode: 'bilingual', entries: {} }),
        translateStream: (req) => {
          if (String(req?.mode || '').startsWith('tool-batch')) return Promise.resolve({ ok: true, items: [] });
          for (const [needle, reply] of b2Replies.entries()) {
            if (String(req.text || '').includes(needle)) {
              return Promise.resolve({ ok: true, text: reply, engine: 'ai' });
            }
          }
          return Promise.resolve({ ok: true, text: '默认译文', engine: 'ai' });
        },
      };

      // Case 2a: Omitted fences (Source: P_A, PRE, P_B -> AI returns only Tr_A, Tr_B)
      b2Replies.set('B2_OMIT_A', '译文A：先确认入口。\\n\\n译文B：再验证尾段绝不丢失。');
      const pOmit = makeCustomPanel([
        { k: 'p', x: 'B2_OMIT_A inspect entry point.' },
        { k: 'pre', x: 'const keepVerbatim = 123;' },
        { k: 'p', x: 'B2_OMIT_B verify tail paragraph survives.' },
      ]);

      // Case 2b: Extra fence in AI output (Source: P_A, P_B -> AI returns Tr_A, EXTRA_PRE, Tr_B)
      b2Replies.set('B2_EXTRA_A', '译文一：分析逻辑。\\n\\n\`\`\`js\\nconst extraFromAi = 777;\\n\`\`\`\\n\\n译文二：收尾确认。');
      const pExtra = makeCustomPanel([
        { k: 'p', x: 'B2_EXTRA_A analyze core logic.' },
        { k: 'p', x: 'B2_EXTRA_B confirm final check.' },
      ]);

      // Case 2c: Unequal prose counts (Source: 2 paras -> AI returns 4 paras)
      b2Replies.set('B2_UNEQUAL_A', '段1译文\\n\\n段2译文\\n\\n段3补充译文\\n\\n段4尾声译文');
      const pUnequal = makeCustomPanel([
        { k: 'p', x: 'B2_UNEQUAL_A first source paragraph.' },
        { k: 'p', x: 'B2_UNEQUAL_B second source paragraph.' },
      ]);

      api.scanImmediate();
      const isSettled = (p) =>
        p.getAttribute('data-op-zh-ready') === '1' &&
        !p.querySelector('.ag-prism-thought-overlay')?.hasAttribute('data-streaming');
      await waitFor(() => isSettled(pOmit.panel) && isSettled(pExtra.panel) && isSettled(pUnequal.panel), 4000);
      await wait(40);

      const dumpPairs = (panel) => {
        const srcs = Array.from(panel.querySelectorAll('.ag-prism-thought-cell-src'));
        const dsts = Array.from(panel.querySelectorAll('.ag-prism-thought-cell-dst'));
        return srcs.map((s, i) => ({
          src: (s.textContent || '').trim(),
          dst: (dsts[i]?.textContent || '').trim(),
          dstHasPre: Boolean(dsts[i]?.querySelector('pre')),
        }));
      };
      const b2Res = {
        omit: dumpPairs(pOmit.panel),
        extra: dumpPairs(pExtra.panel),
        unequal: dumpPairs(pUnequal.panel),
      };

      for (const item of [pOmit, pExtra, pUnequal]) { item.trig.remove(); item.panel.remove(); }

      const addB2 = (name, code, reply) => {
        const needle = 'B2_' + name;
        b2Replies.set(needle, reply);
        return makeCustomPanel([
          { k: 'p', x: needle + ' source paragraph before the code.' },
          { k: 'pre', x: code },
          { k: 'p', x: 'Source paragraph after the code.' },
        ]);
      };
      const tails = (body) => '译甲\\n\\n' + body + '\\n\\n译乙';
      const fence = (code) => '\`\`\`js\\n' + code + '\\n\`\`\`';
      const code = '    const original = 123;\\n\\n    return original;';
      const b2Cases = {
        twoUnknown: addB2('TWO_UNKNOWN', code, tails(fence('first unknown block') + '\\n' + fence('second unknown block'))),
        oneUnknown: addB2('ONE_UNKNOWN', code, tails(fence('only unknown block'))),
        bare: addB2('BARE', code, tails('const original = 123;\\n\\nreturn original;')),
        similar: addB2('SIMILAR', code, tails(fence('const original = 124;\\nreturn original;'))),
        unknownInline: addB2('INLINE', code, tails('\`unverifiedCall()\`')),
      };
      api.scanImmediate();
      await waitFor(() => Object.values(b2Cases).every((item) => isSettled(item.panel)), 4000);
      for (const [key, item] of Object.entries(b2Cases)) {
        b2Res[key] = dumpPairs(item.panel);
        if (key === 'unknownInline') b2Res.unverifiedInlineCodeCount = item.panel
          .querySelectorAll('.ag-prism-thought-cell-dst p code').length;
        item.trig.remove();
        item.panel.remove();
      }

      // The original review fixture. main@191aba2 requests these exact bytes.
      const originalCode = '    const alpha = 1;\\n\\n    const beta = 2;';
      const makeParityPanel = (sourceCode) => {
        const result = makeCustomPanel([
          { k: 'p', x: 'Read the fixture before running validation.' },
          { k: 'pre', x: sourceCode },
          { k: 'p', x: 'After code keep the result.' },
        ]);
        const ol = document.createElement('ol');
        ol.start = 5;
        ol.type = 'A';
        ol.reversed = true;
        ol.appendChild(document.createElement('li')).textContent = 'Verify the cache.';
        const bq = document.createElement('blockquote');
        bq.appendChild(document.createElement('p')).textContent = 'Quote the result.';
        result.panel.querySelector('pre').before(ol, bq);
        return result;
      };
      const parityRequests = [];
      const parityReply = '检查夹具。\\n1. 验证缓存。\\n> 引用结果。\\n' + fence(originalCode) + '\\n保留结果。';
      window.__agPrismThoughtBridge.translateStream = async (req) => {
        if (String(req?.mode || '').startsWith('tool-batch')) return { ok: true, items: [] };
        parityRequests.push(req.text);
        return { ok: true, text: parityReply, engine: 'ai' };
      };
      const parity = makeParityPanel(originalCode);
      api.scanImmediate();
      await waitFor(() => isSettled(parity.panel), 4000);
      const sharedCacheCode = originalCode.replace('alpha = 1', 'alpha += 1');
      const sharedCache = makeParityPanel(sharedCacheCode);
      api.scanImmediate();
      await waitFor(() => isSettled(sharedCache.panel), 4000);
      const previewList = parity.panel.querySelector('.ag-prism-thought-cell-src ol');
      const parityResult = {
        requests: parityRequests,
        signature: parity.panel.getAttribute('data-op-zh-sig'),
        reusedSignature: sharedCache.panel.getAttribute('data-op-zh-sig'),
        reusedDstCode: sharedCache.panel.querySelector('.ag-prism-thought-cell-dst pre')?.textContent,
        originalList: [previewList?.start, previewList?.type, previewList?.reversed],
      };
      for (const item of [parity, sharedCache]) { item.trig.remove(); item.panel.remove(); }

      // --- M1: Partial incremental diff preserves src DOM nodes, user selection, unchanged pending nodes, and skips hidden views ---
      const m1Flights = [];
      window.__agPrismThoughtBridge = {
        call: async () => ({ ok: true, stylePreset: 'technical', viewMode: 'bilingual', entries: {} }),
        translateStream: (req, onPartial) => {
          if (String(req?.mode || '').startsWith('tool-batch')) return Promise.resolve({ ok: true, items: [] });
          return new Promise((resolve) => m1Flights.push({ req, onPartial, resolve }));
        },
      };

      const pM1 = makeCustomPanel([
        { k: 'p', x: 'M1_ALPHA Keep user selection stable across streaming partials.' },
        { k: 'p', x: 'M1_BETA Second paragraph awaiting translation.' },
        { k: 'p', x: 'M1_GAMMA Third paragraph stays pending.' },
      ]);
      api.scanImmediate();
      await waitFor(() => m1Flights.length > 0, 2000);
      const flight1 = m1Flights[m1Flights.length - 1];
      const m1Ov = pM1.panel.querySelector('.ag-prism-thought-overlay');
      const m1Body = m1Ov.querySelector('.ag-prism-thought-body');
      const m1Grid = m1Ov.querySelector('.ag-prism-thought-grid');

      // Watch hidden body mutations during bilingual partial streaming
      let hiddenBodyMutations = 0;
      const bodyObs = new MutationObserver((muts) => { hiddenBodyMutations += muts.length; });
      bodyObs.observe(m1Body, { childList: true, subtree: true, characterData: true });

      flight1.onPartial('第一段已到达译文。');
      await waitFor(() => (m1Grid.querySelectorAll('.ag-prism-thought-cell-dst')[0]?.textContent || '').includes('第一段已到达'), 3000);

      const srcP0 = m1Grid.querySelector('.ag-prism-thought-cell-src p');
      const srcTextNode0 = srcP0.firstChild;
      const pendingNodeRow2 = m1Grid.querySelectorAll('.ag-prism-thought-cell-dst')[2].querySelector('.ag-prism-thought-cell-pending');

      // User selects "Keep user selection" in left original column
      const sel = window.getSelection();
      const range = document.createRange();
      range.setStart(srcTextNode0, 9);
      range.setEnd(srcTextNode0, 28);
      sel.removeAllRanges();
      sel.addRange(range);
      const selectedBefore = sel.toString();

      // Emit partial #2 (row 1 updates, row 0 and row 2 unchanged)
      flight1.onPartial('第一段已到达译文。\\n\\n第二段流式译文更新。');
      await waitFor(() => (m1Grid.querySelectorAll('.ag-prism-thought-cell-dst')[1]?.textContent || '').includes('第二段流式'), 3000);

      const m1AfterPartial2 = {
        selectedBefore,
        selectedAfter: window.getSelection().toString(),
        sameAnchorNode: window.getSelection().anchorNode === srcTextNode0,
        sameSrcP0: m1Grid.querySelector('.ag-prism-thought-cell-src p') === srcP0,
        samePendingRow2: m1Grid.querySelectorAll('.ag-prism-thought-cell-dst')[2].querySelector('.ag-prism-thought-cell-pending') === pendingNodeRow2,
        hiddenBodyMutations,
      };

      // Switch to raw view and verify hidden dst cells do not mutate on partial #3
      m1Ov.querySelector('[data-thought-seg="raw"]').click();
      await wait(20);
      let hiddenDstMutations = 0;
      const dstObs = new MutationObserver((muts) => { hiddenDstMutations += muts.length; });
      for (const c of m1Grid.querySelectorAll('.ag-prism-thought-cell-dst')) {
        dstObs.observe(c, { childList: true, subtree: true, characterData: true });
      }
      flight1.onPartial('第一段已到达译文。\\n\\n第二段流式译文更新。\\n\\n第三段译文在原文模式下不刷新隐藏列。');
      await wait(120);
      m1AfterPartial2.hiddenDstMutationsInRaw = hiddenDstMutations;
      bodyObs.disconnect();
      dstObs.disconnect();

      // Switch back to bilingual and resolve final so we can test M2 cancel-on-retranslate next
      m1Ov.querySelector('[data-thought-seg="bilingual"]').click();
      flight1.resolve({ ok: true, text: '第一段终版旧译文。\\n\\n第二段终版旧译文。\\n\\n第三段终版旧译文。',
        engine: 'machine-fallback', truncated: true, originalLength: 16000, translatedLength: 8000 });
      await waitFor(() => !m1Ov.hasAttribute('data-streaming') && (m1Grid.querySelectorAll('.ag-prism-thought-cell-dst')[2]?.textContent || '').includes('第三段终版旧译文'), 3000);

      // --- M2a: Cancel during Retranslate on already-ready panel preserves old translation, clears dot, re-enables button ---
      const rb = m1Ov.querySelector('.ag-prism-thought-retranslate-btn');
      const dot1 = m1Ov.querySelector('.ag-prism-thought-stream-dot');
      const fallbackBadge = m1Ov.querySelector('[data-testid="thought-fallback-badge"]');
      const truncBadge = m1Ov.querySelector('[data-testid="thought-truncated-badge"]');
      const sigBeforeRetry = pM1.panel.getAttribute('data-op-zh-sig');
      const prevFlightLen = m1Flights.length;
      rb.click();
      const getRetryFlight = () => m1Flights.slice(prevFlightLen)
        .find((flight) => flight.req.force && flight.req.text.includes('M1_ALPHA'));
      await waitFor(getRetryFlight, 2000);
      const retryFlight = getRetryFlight();
      const duringRetry = { dotHidden: dot1.hidden, rbDisabled: rb.disabled };
      retryFlight.onPartial('半截被取消的新译文');
      const retryPartialRendered = await waitFor(() => fallbackBadge.hidden && m1Grid.textContent.includes('半截被取消的新译文'));
      const fallbackDuringPartial = pM1.panel.hasAttribute('data-op-zh-fallback');
      retryFlight.resolve({ ok: false, cancelled: true });
      await wait(80);
      const m2RetranslateCancel = {
        duringRetry,
        fallbackDuringPartial,
        retryPartialRendered,
        fallbackBadgeVisible: !fallbackBadge.hidden && getComputedStyle(fallbackBadge).display !== 'none',
        fallbackAttr: pM1.panel.getAttribute('data-op-zh-fallback'),
        truncation: [truncBadge.hidden, truncBadge.getAttribute('data-sent-k'), truncBadge.getAttribute('data-total-k')],
        signatureRestored: pM1.panel.getAttribute('data-op-zh-sig') === sigBeforeRetry && sigBeforeRetry.endsWith(':fallback'),
        dotHiddenAfter: dot1.hidden,
        dataStreamingAfter: m1Ov.hasAttribute('data-streaming'),
        rbDisabledAfter: rb.disabled,
        preservedOldDst0: m1Grid.querySelectorAll('.ag-prism-thought-cell-dst')[0]?.textContent || '',
        preservedOldDst2: m1Grid.querySelectorAll('.ag-prism-thought-cell-dst')[2]?.textContent || '',
      };

      // --- M2b: Cancel on fresh panel after partial already marked data-op-zh-ready="1" ---
      const pM2 = makeCustomPanel([
        { k: 'p', x: 'M2_FRESH_A First paragraph streamed before cancel.' },
        { k: 'p', x: 'M2_FRESH_B Second paragraph never finished.' },
      ]);
      const getFreshCancelFlight = () => m1Flights.find((flight) => flight.req.text.includes('M2_FRESH_A'));
      api.scanImmediate();
      await waitFor(getFreshCancelFlight, 2000);
      const freshCancelFlight = getFreshCancelFlight();
      const ov2 = pM2.panel.querySelector('.ag-prism-thought-overlay');
      const dot2 = ov2.querySelector('.ag-prism-thought-stream-dot');
      const rb2 = ov2.querySelector('.ag-prism-thought-retranslate-btn');
      freshCancelFlight.onPartial('首段流式已到。');
      await waitFor(
        () =>
          pM2.panel.getAttribute('data-op-zh-ready') === '1' &&
          (ov2.querySelectorAll('.ag-prism-thought-cell-dst')[0]?.textContent || '').includes('首段流式已到'),
        3000
      );
      freshCancelFlight.resolve({ ok: false, cancelled: true });
      await wait(80);
      const m2PartialCancel = {
        dotHiddenAfter: dot2.hidden,
        dataStreamingAfter: ov2.hasAttribute('data-streaming'),
        rbDisabledAfter: rb2.disabled,
        rbHiddenAfter: rb2.hidden,
        pendingAfter: ov2.querySelectorAll('.ag-prism-thought-cell-pending').length,
        keptPartialDst0: ov2.querySelectorAll('.ag-prism-thought-cell-dst')[0]?.textContent || '',
      };

      pM2.trig.remove();
      pM2.panel.remove();
      const reflow = makeCustomPanel([
        { k: 'p', x: 'M1_REFLOW_FIRST Original paragraph before the inserted row.' },
        { k: 'p', x: 'M1_REFLOW_SECOND The selection survives an inserted row.' },
      ]);
      const getReflowFlight = () => m1Flights.find((flight) => flight.req.text.includes('M1_REFLOW_FIRST'));
      api.scanImmediate();
      await waitFor(getReflowFlight, 2000);
      const reflowFlight = getReflowFlight();
      const firstPartial = '第一段译文。\\n' + fence('extra fenced text');
      reflowFlight.onPartial(firstPartial);
      const firstReflowSettled = await waitFor(() => dumpPairs(reflow.panel)[2]?.dst === 'extra fenced text');
      const beforeRows = dumpPairs(reflow.panel);
      const selectedCell = reflow.panel.querySelectorAll('.ag-prism-thought-cell-src')[1];
      const selectedNode = selectedCell.querySelector('p').firstChild;
      const reflowRange = document.createRange();
      reflowRange.selectNodeContents(selectedNode);
      sel.removeAllRanges();
      sel.addRange(reflowRange);
      const beforeSelection = sel.toString();
      reflowFlight.onPartial(firstPartial + '\\n第二段译文。');
      const secondReflowSettled = await waitFor(() => dumpPairs(reflow.panel)[2]?.dst === '第二段译文。');
      const m1Insertion = {
        firstReflowSettled,
        secondReflowSettled,
        beforeRows,
        afterRows: dumpPairs(reflow.panel),
        beforeSelection,
        afterSelection: sel.toString(),
        sameAnchor: sel.anchorNode === selectedNode,
        sameCell: reflow.panel.querySelectorAll('.ag-prism-thought-cell-src')[2] === selectedCell,
        extraRow: dumpPairs(reflow.panel)[1],
      };
      reflowFlight.resolve({ ok: true, text: firstPartial + '\\n第二段译文。', engine: 'ai' });
      return { m5AfterInject, m5AfterRemove, b1Res, parityResult, b2Res, m1AfterPartial2, m1Insertion, m2RetranslateCancel, m2PartialCancel };
    })()`;

    const res = await runInHeadlessChromium(evalSrc, CHROMIUM_BIN, { requestTimeoutMs: 20000 });

    // M5 assertions
    assert.equal(res.m5AfterInject.hostKept, true, 'M5: inject cleanup must preserve unmarked host .ag-cs-thinking-spark');
    assert.equal(res.m5AfterInject.ownedRemoved, true, 'M5: inject cleanup must remove .ag-cs-thinking-spark[data-ag-owned="1"]');
    assert.equal(res.m5AfterRemove.hostKept, true, 'M5: REMOVE_EXPRESSION must preserve unmarked host .ag-cs-thinking-spark');
    assert.equal(res.m5AfterRemove.ownedRemoved, true, 'M5: REMOVE_EXPRESSION must remove .ag-cs-thinking-spark[data-ag-owned="1"]');

    // B1 assertions (hardcoded main@191aba2 exact outputs)
    const EXPECTED_MAIN_REQ_B =
      'Inspect buildInjectExpression() first.\nRead cache key.\nCheck ordering.\nKeep signatures stable.\nconst beta = 99;\nreturn beta * 3;\nDone checking.';
    assert.equal(res.b1Res.reqCount, 1, 'B1: pre-seeded main@191aba2 cache entry must hit with 0 translateStream calls');
    assert.equal(res.b1Res.freshReqText, EXPECTED_MAIN_REQ_B, 'B1: translateStream request text must match main@191aba2 byte-for-byte');
    assert.equal(res.b1Res.cachedSig, 'ai_technical:sig_v3_mrc3cq_113', 'B1: cached source signature must match main@191aba2');
    assert.equal(res.b1Res.freshSig, 'ai_technical:sig_v3_1hglstq_112', 'B1: fresh source signature must match main@191aba2');
    assert.notEqual(res.b1Res.cachedSig, res.b1Res.freshSig, 'B1: identical prose with different <pre> code must not share cache key');
    assert.equal(res.b1Res.cachedHasOl, true, 'B1: presentation layer must still read <ol> from host DOM');
    assert.equal(res.b1Res.cachedHasBq, true, 'B1: presentation layer must still read <blockquote> from host DOM');
    assert.equal(res.b1Res.cachedPreText, '  const alpha = 1;\n\n  return alpha + 2;', 'B1: presentation layer must preserve indented <pre> & blank lines verbatim');

    assert.deepEqual(res.parityResult.requests, [
      'Read the fixture before running validation.\nVerify the cache.\nQuote the result.\nconst alpha = 1;\nconst beta = 2;\nAfter code keep the result.',
    ], 'B1: original fixture must send the main request and reuse its cache for the operator-only edit');
    assert.equal(res.parityResult.signature, 'ai_technical:sig_v3_1l07ekj_108');
    assert.equal(res.parityResult.reusedSignature, res.parityResult.signature);
    assert.equal(res.parityResult.reusedDstCode, '    const alpha += 1;\n\n    const beta = 2;');
    assert.deepEqual(res.parityResult.originalList, [5, 'A', true], 'Source ordered list must preserve start, type and reversed');

    // B2 assertions
    assert.equal(res.b2Res.omit.length, 3, 'B2 omitted fence: expected 3 aligned rows');
    assert.ok(res.b2Res.omit[0].dst.includes('译文A'), 'B2 omitted fence: row 0 aligns P_A with Tr_A');
    assert.equal(res.b2Res.omit[1].dstHasPre, true, 'B2 omitted fence: row 1 preserves verbatim code block');
    assert.equal(res.b2Res.omit[1].dst, 'const keepVerbatim = 123;', 'B2 omitted fence: code block verbatim');
    assert.ok(res.b2Res.omit[2].dst.includes('译文B'), 'B2 omitted fence: row 2 preserves Tr_B without being overwritten by code block');

    const extraAllDst = res.b2Res.extra.map((r) => r.dst).join('\n');
    assert.ok(extraAllDst.includes('译文一'), 'B2 extra fence: Tr_A preserved');
    assert.ok(extraAllDst.includes('const extraFromAi = 777;'), 'B2 extra fence: extra AI code block preserved');
    assert.ok(extraAllDst.includes('译文二'), 'B2 extra fence: Tr_B preserved');

    assert.equal(res.b2Res.unequal.length, 4, 'B2 unequal counts: all 4 translated paragraphs rendered');
    assert.equal(res.b2Res.unequal[2].src, '', 'B2 unequal counts: extra dst row 2 has empty left cell');
    assert.equal(res.b2Res.unequal[2].dst, '段3补充译文');
    assert.equal(res.b2Res.unequal[3].dst, '段4尾声译文');

    for (const [name, extra] of [
      ['twoUnknown', ['first unknown block', 'second unknown block']],
      ['oneUnknown', ['only unknown block']],
      ['bare', []],
      ['similar', []],
    ]) {
      const rows = res.b2Res[name];
      assert.deepEqual(rows.map((row) => row.dst), [
        '译甲', 'const original = 123;\n\n    return original;', ...extra, '译乙',
      ], name);
      assert.equal(rows[1].dstHasPre, true, name + ' uses the source DOM code');
      assert.equal(rows.at(-1).src, 'Source paragraph after the code.', name);
      for (const row of rows.slice(2, -1)) {
        assert.equal(row.src, '', name);
        assert.equal(row.dstHasPre, false, name + ' preserves unknown fence as plain text');
      }
    }
    assert.ok(res.b2Res.unknownInline.some((row) => row.dst.includes('unverifiedCall()')));
    assert.equal(res.b2Res.unverifiedInlineCodeCount, 0);

    // M1 assertions
    assert.equal(res.m1AfterPartial2.selectedBefore, 'Keep user selection');
    assert.equal(res.m1AfterPartial2.selectedAfter, 'Keep user selection', 'M1: partial update must preserve user selection in original column');
    assert.equal(res.m1AfterPartial2.sameAnchorNode, true, 'M1: original column TextNode must not be recreated on partial');
    assert.equal(res.m1AfterPartial2.sameSrcP0, true, 'M1: stable original paragraph DOM node must be reused');
    assert.equal(res.m1AfterPartial2.samePendingRow2, true, 'M1: unchanged pending cell DOM node must be reused');
    assert.equal(res.m1AfterPartial2.hiddenBodyMutations, 0, 'M1: hidden immersive body must not mutate during bilingual partials');
    assert.equal(res.m1AfterPartial2.hiddenDstMutationsInRaw, 0, 'M1: hidden dst column must not mutate during raw-view partials');

    assert.equal(res.m1Insertion.firstReflowSettled, true, JSON.stringify(res.m1Insertion.beforeRows));
    assert.equal(res.m1Insertion.secondReflowSettled, true, JSON.stringify(res.m1Insertion.afterRows));
    assert.equal(res.m1Insertion.beforeSelection, 'M1_REFLOW_SECOND The selection survives an inserted row.');
    assert.equal(res.m1Insertion.afterSelection, res.m1Insertion.beforeSelection);
    assert.equal(res.m1Insertion.sameAnchor, true);
    assert.equal(res.m1Insertion.sameCell, true, JSON.stringify(res.m1Insertion));
    assert.deepEqual(res.m1Insertion.extraRow, { src: '', dst: 'extra fenced text', dstHasPre: false });

    // M2 assertions
    assert.equal(res.m2RetranslateCancel.duringRetry.dotHidden, false);
    assert.equal(res.m2RetranslateCancel.duringRetry.rbDisabled, true);
    assert.equal(res.m2RetranslateCancel.retryPartialRendered, true, JSON.stringify(res.m2RetranslateCancel));
    assert.equal(res.m2RetranslateCancel.fallbackDuringPartial, false);
    assert.equal(res.m2RetranslateCancel.fallbackBadgeVisible, true);
    assert.equal(res.m2RetranslateCancel.fallbackAttr, '1');
    assert.equal(res.m2RetranslateCancel.signatureRestored, true);
    assert.deepEqual(res.m2RetranslateCancel.truncation, [false, '8', '16']);
    assert.equal(res.m2RetranslateCancel.dotHiddenAfter, true, 'M2: cancel on retranslate must hide breathing dot');
    assert.equal(res.m2RetranslateCancel.dataStreamingAfter, false, 'M2: cancel on retranslate must clear data-streaming');
    assert.equal(res.m2RetranslateCancel.rbDisabledAfter, false, 'M2: cancel on retranslate must re-enable retranslate button');
    assert.ok(res.m2RetranslateCancel.preservedOldDst0.includes('第一段终版旧译文'), 'M2: cancel on retranslate must preserve previous translation row 0');
    assert.ok(res.m2RetranslateCancel.preservedOldDst2.includes('第三段终版旧译文'), 'M2: cancel on retranslate must preserve previous translation row 2');

    assert.equal(res.m2PartialCancel.dotHiddenAfter, true, 'M2: cancel after partial-ready must hide breathing dot');
    assert.equal(res.m2PartialCancel.dataStreamingAfter, false, 'M2: cancel after partial-ready must clear data-streaming');
    assert.equal(res.m2PartialCancel.rbDisabledAfter, false, 'M2: cancel after partial-ready must re-enable retranslate button');
    assert.equal(res.m2PartialCancel.rbHiddenAfter, false, 'M2: cancel after partial-ready must expose retranslate button');
    assert.equal(res.m2PartialCancel.pendingAfter, 0, 'M2: cancel after partial-ready must clear pending placeholders');
    assert.ok(res.m2PartialCancel.keptPartialDst0.includes('首段流式已到'), 'M2: cancel after partial-ready must retain partial text');
  }
);
