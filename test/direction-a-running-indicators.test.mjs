import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  findChromiumBinary,
  runInHeadlessChromium,
  shouldRequireBrowser,
  toRgb,
} from './helpers/chromium.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const CHROME_BIN = findChromiumBinary();
const REQUIRE_BROWSER = shouldRequireBrowser();

test('Direction A running indicators static CSS/JS contract: monochrome accent, zero rainbow gradients/hexes, opacity/transform-only keyframes, zero stray will-change', () => {
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  const sidebarClient = fs.readFileSync(path.join(ROOT, 'vendor', 'sidebar-studio', 'sidebar-client.js'), 'utf8');

  // Redlines on style.css
  assert.equal(/[^\x00-\x7F]/.test(css), false, 'style.css must remain 100% pure ASCII');
  assert.equal(/:has\(/.test(css), false, 'style.css must have 0 :has()');
  assert.equal(css.includes('\r'), false, 'style.css must be LF only');
  assert.equal(css.charCodeAt(0) === 0xfeff, false, 'style.css must have 0 BOM');
  assert.equal(/\bbackground\s*:\s*var\(--ag-ui-/.test(css), false, 'style.css must not use background:var(--ag-ui-*) shorthand trap');

  // Legacy rainbow tokens & rotating rainbow orbit removed
  for (const dead of ['--_rr', '--_rb', '--_x4', 'ag-cs-orbit-spin', 'conic-gradient(']) {
    assert.equal(css.includes(dead), false, `style.css must remove legacy rainbow token/effect: ${dead}`);
  }
  assert.equal(sidebarClient.includes('conic-gradient('), false, 'sidebar-client.js must remove conic-gradient halo');
  assert.equal(sidebarClient.includes('ag-sb-halo'), false, 'sidebar-client.js must remove rotating conic halo keyframes');

  // Running indicator rules must use var(--ag-ui-accent) and contain zero Google 4-color hexes or will-change
  const rainbowHexRe = /#(4285F4|EA4335|FBBC04|34A853)/i;
  const lines = css.split('\n');
  const ruleMatchers = [
    ['input-cancel-button', (l) => l.includes('[data-testid="input-cancel-button"]{')],
    ['status-loading-spinner', (l) => l.startsWith('html[data-ag-cs-style] [data-testid="status-loading-spinner"]{')],
    ['sidebar running row', (l) => l.includes('&[data-ag-cs-row-running="1"]{')],
    ['sidebar glide running', (l) => l.includes('.ag-cs-sidebar-glide-pill[data-ag-cs-glide-running="1"]::after{')],
    ['liftoff ring', (l) => l.includes('& .ag-cs-liftoff-ring,')],
    ['caustic sweep', (l) => l.includes('& [data-ag-cs-caustic="1"]::after{')],
    ['fiber camp ring', (l) => l.includes('& [data-ag-cs-fiber-camp]::after{')],
    ['subagent running row', (l) => l.includes('[data-ag-sub-running="1"]{')],
  ];
  for (const [label, pred] of ruleMatchers) {
    const matched = lines.filter(pred);
    assert.ok(matched.length >= 1, `Expected rule for ${label} in style.css`);
    for (const line of matched) {
      assert.ok(line.includes('var(--ag-ui-accent)'), `${label} must derive color from var(--ag-ui-accent)`);
      assert.equal(rainbowHexRe.test(line), false, `${label} must not contain rainbow 4-color hexes`);
      assert.equal(line.includes('conic-gradient'), false, `${label} must not contain conic-gradient`);
    }
  }

  // Stop button & spinner must not leave unused will-change
  const stopLine = lines.find((l) => l.includes('[data-testid="input-cancel-button"]{')) || '';
  const spinLine = lines.find((l) => l.startsWith('html[data-ag-cs-style] [data-testid="status-loading-spinner"]{')) || '';
  assert.equal(stopLine.includes('will-change'), false, 'Stop button must not carry unused will-change');
  assert.equal(spinLine.includes('will-change'), false, 'Running spinner must not carry unused will-change');

  // Breathing & monochrome running keyframes may animate ONLY opacity and transform
  const compositorOnlyKeyframes = [
    'ag-cs-run-breath',
    'ag-cs-run-breath-glow',
    'ag-cs-run-bar-breath',
    'ag-cs-liftoff-ring',
    'ag-c-sw',
    'ag-f-ob',
  ];
  for (const kfName of compositorOnlyKeyframes) {
    const m = css.match(new RegExp(`@keyframes\\s+${kfName}\\{([^\\n]+)\\}`));
    assert.ok(m, `Expected @keyframes ${kfName} in style.css`);
    const body = m[1];
    // Extract every CSS property inside keyframe stops
    const propMatches = [...body.matchAll(/[{;]\s*([a-z-]+)\s*:/gi)].map((x) => x[1].toLowerCase());
    assert.ok(propMatches.length > 0, `@keyframes ${kfName} must declare properties`);
    for (const prop of propMatches) {
      assert.ok(
        prop === 'opacity' || prop === 'transform',
        `@keyframes ${kfName} must animate ONLY opacity/transform, found "${prop}"`
      );
    }
  }
});

test(
  'Chromium verification: monochrome breathing running indicators follow camp accent, honor prefers-reduced-motion, and leave 0 animations when idle',
  async (t) => {
    if (!CHROME_BIN) {
      if (REQUIRE_BROWSER) assert.fail('Chromium binary required when CI or PRISM_REQUIRE_BROWSER=1 is set');
      t.skip('No local Chromium binary found');
      return;
    }

    const styleCss = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');

    const evalScript = `(async () => {
      const styleEl = document.createElement('style');
      styleEl.id = 'ag-prism-css';
      styleEl.textContent = ${JSON.stringify(styleCss)};
      document.head.appendChild(styleEl);

      const html = document.documentElement;
      html.setAttribute('data-ag-cs-style', '1');
      html.setAttribute('data-ag-cs-theme', 'dark');
      html.setAttribute('data-ag-cs-palette', 'obsidian');
      html.setAttribute('data-ag-cs-composer', 'on');
      html.setAttribute('data-ag-cs-sidebar', 'on');
      html.setAttribute('data-ag-cs-motion', 'standard');
      html.setAttribute('data-ag-cs-model-camp', 'gemini');

      document.body.innerHTML = '';

      const composer = document.createElement('div');
      composer.className = 'surface-composer-card';
      const stopBtn = document.createElement('button');
      stopBtn.setAttribute('data-testid', 'input-cancel-button');
      const stopSq = document.createElement('span');
      stopBtn.appendChild(stopSq);
      composer.appendChild(stopBtn);
      document.body.appendChild(composer);

      const spin = document.createElement('span');
      spin.setAttribute('data-testid', 'status-loading-spinner');
      const dot1 = document.createElement('span');
      dot1.setAttribute('data-agent-state-dot', '1');
      const dot2 = document.createElement('span');
      dot2.setAttribute('data-agent-state-dot', '2');
      spin.append(dot1, dot2);
      document.body.appendChild(spin);

      const sbRow = document.createElement('div');
      sbRow.setAttribute('data-testid', 'conversation-row-sidebar');
      sbRow.setAttribute('data-ag-cs-row-running', '1');
      const sbSpin = document.createElement('span');
      sbSpin.setAttribute('data-testid', 'status-loading-spinner');
      sbRow.appendChild(sbSpin);
      document.body.appendChild(sbRow);

      const readAll = () => {
        const csStop = getComputedStyle(stopBtn);
        const csStopBefore = getComputedStyle(stopBtn, '::before');
        const csSpin = getComputedStyle(spin);
        const csSpinBefore = getComputedStyle(spin, '::before');
        const csSpinAfter = getComputedStyle(spin, '::after');
        const csRowBefore = getComputedStyle(sbRow, '::before');
        return {
          stopBoxShadow: csStop.boxShadow,
          stopBgImage: csStop.backgroundImage,
          stopWillChange: csStop.willChange,
          stopBeforeAnim: csStopBefore.animationName,
          stopBeforeDur: csStopBefore.animationDuration,
          stopBeforeBoxShadow: csStopBefore.boxShadow,
          stopBeforeOpacity: csStopBefore.opacity,
          stopSqWidth: getComputedStyle(stopSq).width,
          spinWidth: csSpin.width,
          spinHeight: csSpin.height,
          spinBorderColor: csSpin.borderTopColor,
          spinBorderWidth: csSpin.borderTopWidth,
          spinBgImage: csSpin.backgroundImage,
          spinAnim: csSpin.animationName,
          spinDur: csSpin.animationDuration,
          spinOpacity: csSpin.opacity,
          spinWillChange: csSpin.willChange,
          spinBeforeAnim: csSpinBefore.animationName,
          spinBeforeOpacity: csSpinBefore.opacity,
          spinAfterBg: csSpinAfter.backgroundColor,
          spinAfterInset: csSpinAfter.top,
          dot1Display: getComputedStyle(dot1).display,
          dot2Display: getComputedStyle(dot2).display,
          rowBarWidth: csRowBefore.width,
          rowBarBg: csRowBefore.backgroundColor,
          rowBarBgImage: csRowBefore.backgroundImage,
          rowBarShadow: csRowBefore.boxShadow,
          rowBarAnim: csRowBefore.animationName,
          rowBarDur: csRowBefore.animationDuration,
          rowBarOpacity: csRowBefore.opacity,
          runningAnimCount: document.getAnimations().length,
        };
      };

      const geminiDark = readAll();

      html.setAttribute('data-ag-cs-model-camp', 'claude');
      const claudeDark = readAll();

      html.setAttribute('data-ag-cs-model-camp', 'openai');
      const openaiDark = readAll();

      html.setAttribute('data-ag-cs-theme', 'light');
      html.setAttribute('data-ag-cs-model-camp', 'claude');
      const claudeLight = readAll();

      return { geminiDark, claudeDark, openaiDark, claudeLight };
    })()`;

    const res = await runInHeadlessChromium(evalScript, CHROME_BIN, {
      onCdp: async (send, evalVal) => {
        // Switch back to dark Gemini and verify prefers-reduced-motion: reduce via CDP media emulation
        await send('Emulation.setEmulatedMedia', {
          features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
        });
        const redEval = await send('Runtime.evaluate', {
          expression: `(() => {
            const html = document.documentElement;
            html.setAttribute('data-ag-cs-theme', 'dark');
            html.setAttribute('data-ag-cs-model-camp', 'gemini');
            const stopBtn = document.querySelector('[data-testid="input-cancel-button"]');
            const spin = document.querySelector('[data-testid="status-loading-spinner"]');
            const sbRow = document.querySelector('[data-testid="conversation-row-sidebar"]');
            const reduced = {
              stopBoxShadow: getComputedStyle(stopBtn).boxShadow,
              stopBeforeAnim: getComputedStyle(stopBtn, '::before').animationName,
              stopBeforeOpacity: getComputedStyle(stopBtn, '::before').opacity,
              spinAnim: getComputedStyle(spin).animationName,
              spinOpacity: getComputedStyle(spin).opacity,
              spinBeforeAnim: getComputedStyle(spin, '::before').animationName,
              spinBeforeOpacity: getComputedStyle(spin, '::before').opacity,
              rowBarAnim: getComputedStyle(sbRow, '::before').animationName,
              rowBarOpacity: getComputedStyle(sbRow, '::before').opacity,
            };
            // End running state: remove running button/spinners and clear running attr
            stopBtn.remove();
            for (const s of document.querySelectorAll('[data-testid="status-loading-spinner"]')) s.remove();
            sbRow.removeAttribute('data-ag-cs-row-running');
            const idleCssAnimCount = document.getAnimations().filter((a) => a instanceof CSSAnimation).length;
            return { reduced, idleCssAnimCount };
          })()`,
          returnByValue: true,
        });
        // Also verify idle with normal motion (no reduced-motion) produces 0 CSSAnimations
        await send('Emulation.setEmulatedMedia', {
          features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
        });
        const idleNormalEval = await send('Runtime.evaluate', {
          expression: `document.getAnimations().filter((a) => a instanceof CSSAnimation).length`,
          returnByValue: true,
        });
        return {
          ...evalVal,
          reduced: redEval.result.value.reduced,
          idleReducedAnimCount: redEval.result.value.idleCssAnimCount,
          idleNormalAnimCount: idleNormalEval.result.value,
        };
      },
    });

    // Gemini dark (#6EA0F7 -> rgb(110, 160, 247))
    const g = res.geminiDark;
    assert.equal(g.stopBgImage, 'none', 'Stop button must have no background gradient');
    assert.equal(g.stopWillChange, 'auto', 'Stop button must have no unused will-change');
    assert.equal(g.stopBeforeAnim, 'ag-cs-run-breath-glow');
    assert.equal(g.stopBeforeDur, '1.6s');
    assert.ok(g.stopBeforeBoxShadow.includes('rgb(110, 160, 247)'), `Stop button glow must follow Gemini accent, got ${g.stopBeforeBoxShadow}`);
    assert.equal(g.stopSqWidth, '8.5px', 'Stop button inner white square must stay intact');

    assert.equal(g.spinWidth, '14px');
    assert.equal(g.spinHeight, '14px');
    assert.ok(parseFloat(g.spinBorderWidth) >= 1 && parseFloat(g.spinBorderWidth) <= 1.6, `Spinner border width must be 1.5px (snaps to 1px at 1x DPR), got ${g.spinBorderWidth}`);
    assert.deepEqual(toRgb(g.spinBorderColor), [110, 160, 247], 'Spinner ring must use Gemini --ag-ui-accent');
    assert.equal(g.spinBgImage, 'none', 'Spinner must have no conic-gradient');
    assert.equal(g.spinAnim, 'ag-cs-run-breath');
    assert.equal(g.spinDur, '1.6s');
    assert.equal(g.spinWillChange, 'auto', 'Spinner must have no unused will-change');
    assert.equal(g.spinBeforeAnim, 'ag-cs-run-breath-glow');
    assert.deepEqual(toRgb(g.spinAfterBg), [110, 160, 247], 'Spinner center dot must use Gemini --ag-ui-accent');
    assert.equal(g.spinAfterInset, '3px', 'Spinner center dot must be inset 3px');
    assert.equal(g.dot1Display, 'none', 'Native host agent-state dots must stay hidden');
    assert.equal(g.dot2Display, 'none');

    assert.equal(g.rowBarWidth, '2px', 'Sidebar running bar must be 2px wide');
    assert.deepEqual(toRgb(g.rowBarBg), [110, 160, 247], 'Sidebar running bar must use Gemini --ag-ui-accent');
    assert.equal(g.rowBarBgImage, 'none', 'Sidebar running bar must have no rainbow gradient');
    assert.equal(g.rowBarShadow, 'none', 'Sidebar running bar must have no glow box-shadow');
    assert.equal(g.rowBarAnim, 'ag-cs-run-bar-breath');
    assert.equal(g.rowBarDur, '1.6s');
    assert.ok(g.runningAnimCount > 0, 'Active running indicators must have running animations');

    // Camp following: Claude dark (#E08A5F -> 224,138,95), OpenAI dark (#5FB98E -> 95,185,142), Claude light (#C2603A -> 194,96,58)
    assert.deepEqual(toRgb(res.claudeDark.spinBorderColor), [224, 138, 95], 'Spinner must follow Claude dark accent');
    assert.deepEqual(toRgb(res.claudeDark.rowBarBg), [224, 138, 95], 'Sidebar bar must follow Claude dark accent');
    assert.deepEqual(toRgb(res.openaiDark.spinBorderColor), [95, 185, 142], 'Spinner must follow OpenAI dark accent');
    assert.deepEqual(toRgb(res.openaiDark.rowBarBg), [95, 185, 142], 'Sidebar bar must follow OpenAI dark accent');
    assert.deepEqual(toRgb(res.claudeLight.spinBorderColor), [194, 96, 58], 'Spinner must follow Claude light accent');
    assert.deepEqual(toRgb(res.claudeLight.rowBarBg), [194, 96, 58], 'Sidebar bar must follow Claude light accent');

    // prefers-reduced-motion: reduce -> zero breathing animations, static 1.5px accent stroke on stop button, static opacity 1 on spinner & bar
    const r = res.reduced;
    assert.equal(r.stopBeforeAnim, 'none', 'reduced-motion must disable stop button breathing');
    assert.equal(r.stopBeforeOpacity, '0', 'reduced-motion must suppress pulsing outer glow');
    assert.ok(r.stopBoxShadow.includes('rgb(110, 160, 247)'), `reduced-motion stop button must keep static 1.5px accent stroke, got ${r.stopBoxShadow}`);
    assert.equal(r.spinAnim, 'none', 'reduced-motion must disable spinner breathing');
    assert.equal(r.spinOpacity, '1', 'reduced-motion spinner must stay at static opacity 1');
    assert.equal(r.spinBeforeAnim, 'none');
    assert.equal(r.spinBeforeOpacity, '0');
    assert.equal(r.rowBarAnim, 'none', 'reduced-motion must disable sidebar bar breathing');
    assert.equal(r.rowBarOpacity, '1', 'reduced-motion sidebar bar must stay at static opacity 1');

    // Idle after running ends -> strictly 0 running animations (0 fps)
    assert.equal(res.idleReducedAnimCount, 0, 'Idle page under reduced-motion must have 0 animations');
    assert.equal(res.idleNormalAnimCount, 0, 'Idle page after running finishes must have strictly 0 animations');
  }
);
