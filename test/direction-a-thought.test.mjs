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
  ]) {
    assert.equal(styleCss.includes(retired), false, `style.css must retire ${retired}`);
  }

  assert.equal(thoughtClientSrc.includes('innerHTML'), false, 'thought-client.js must contain zero innerHTML');
  assert.equal(thoughtSettingsSrc.includes('innerHTML'), false, 'thought-settings-ui.js must contain zero innerHTML');

  // LEGACY_RETIRED_CLEANUP & REMOVE_EXPRESSION must stay synced for retired spark/pane-camp/streaming artifacts
  assert.ok(cdp.LEGACY_RETIRED_CLEANUP.selectors.includes('.ag-cs-thinking-spark'), 'LEGACY_RETIRED_CLEANUP.selectors includes .ag-cs-thinking-spark');
  for (const attr of ['data-ag-cs-pane-camp', 'data-ag-cs-spark-streaming', 'data-ag-cs-thought-streaming']) {
    assert.ok(cdp.LEGACY_RETIRED_CLEANUP.nodeAttrs.includes(attr), `LEGACY_RETIRED_CLEANUP.nodeAttrs includes ${attr}`);
    const shortKey = attr.replace(/^data-ag-cs-/, '');
    assert.ok(cdp.REMOVE_EXPRESSION.includes(attr) || cdp.REMOVE_EXPRESSION.includes(shortKey), `REMOVE_EXPRESSION cleans ${attr}`);
  }
  assert.ok(cdp.REMOVE_EXPRESSION.includes('.ag-cs-thinking-spark'), 'REMOVE_EXPRESSION removes .ag-cs-thinking-spark');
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
      stHost.textContent = 'body{margin:0;padding:16px;background:var(--ag-ui-bg);color:var(--ag-ui-fg);font-family:var(--ag-ui-font-sans);}#host-wrap{width:760px;box-sizing:border-box;}';
      document.head.appendChild(stHost);

      const hostWrap = document.createElement('div');
      hostWrap.id = 'host-wrap';
      const conv = document.createElement('div');
      conv.setAttribute('data-testid', 'conversation-view');
      const agentResp = document.createElement('div');
      agentResp.setAttribute('data-testid', 'agent-response');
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

      agentResp.append(trig, panel);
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
        const srcCs = getComputedStyle(srcCells[0]);
        const dstCs = getComputedStyle(dstCells[0]);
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
          dstFontSize: dstCs.fontSize,
          dstLineHeight: dstCs.lineHeight,
          dstColor: dstCs.color,
          dstFontFamily: dstCs.fontFamily,
          bqBgImg: getComputedStyle(bqDst).backgroundImage,
          bqBorderLeftWidth: getComputedStyle(bqDst).borderLeftWidth,
          hostPDisplay: getComputedStyle(panel.querySelector(':scope > p')).display,
        };
      };

      const darkStyles = readThemeStyles();

      html.setAttribute('data-ag-cs-theme', 'light');
      await wait(30);
      const lightStyles = readThemeStyles();
      html.setAttribute('data-ag-cs-theme', 'dark');
      await wait(30);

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
      assert.equal(st.bqBgImg, 'none', `${label} card blockquote must have zero gradient wash`);
      assert.equal(st.bqBorderLeftWidth, '2px', `${label} card blockquote must keep 2px neutral left border`);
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
