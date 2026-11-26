import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import os from 'node:os';
import { spawn } from 'node:child_process';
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

function findChromiumBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

async function runInHeadlessChromium(evalFnSource) {
  const chromeBin = findChromiumBinary();
  assert.ok(chromeBin, 'Chromium/Chrome binary is required for computed-style verification');
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-prism-dir-a-chrome-'));
  const port = 14400 + Math.floor(Math.random() * 500);
  const proc = spawn(
    chromeBin,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-background-networking',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' }
  );
  let ws = null;
  try {
    let wsUrl = '';
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/json/list`);
        const pages = await res.json();
        const page = pages.find((p) => p.type === 'page' && p.webSocketDebuggerUrl);
        if (page) {
          wsUrl = page.webSocketDebuggerUrl;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 80));
    }
    assert.ok(wsUrl, 'Failed to attach to headless Chromium DevTools');
    ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    let seq = 0;
    const pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++seq;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });
    await send('Runtime.enable');
    const out = await send('Runtime.evaluate', {
      expression: evalFnSource,
      returnByValue: true,
      awaitPromise: true,
    });
    if (out.exceptionDetails) {
      throw new Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text || 'Chromium eval error');
    }
    return out.result?.value;
  } finally {
    try { ws?.close(); } catch {}
    try { proc.kill('SIGKILL'); } catch {}
    await new Promise((r) => setTimeout(r, 120));
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

test('style.css Direction A --ag-ui-* tokens cover dark/light dual selectors, host color-mix (html & body), 5 model camps (global + data-ag-ui-camp), WCAG contrast, and redline gates', () => {
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');

  // 1) Global style.css hygiene gates
  assert.equal(css.charCodeAt(0) === 0xfeff, false, 'style.css must have 0 UTF-8 BOM');
  assert.equal(css.includes('\r\n'), false, 'style.css must use LF line endings only');
  assert.equal(/[^\x00-\x7F]/.test(css), false, 'style.css must remain 100% pure ASCII');
  assert.equal(/:has\(/.test(css), false, 'style.css must contain 0 :has() selectors');
  assert.equal(css.includes('-webkit-mask:var(--_m0)'), false, 'style.css must not contain CSSOM-dropped -webkit-mask');
  assert.equal(css.includes('background:var(--_x0)'), false, 'style.css must not contain background:var(--_x0) CSSOM trap');
  assert.equal(/\bbackground\s*:\s*var\(--ag-ui-/.test(css), false, 'Direction A rules must not use background:var(--ag-ui-*) shorthand trap');
  const cvMatches = css.match(/content-visibility\s*:\s*(?:auto|hidden)/g) || [];
  assert.ok(cvMatches.length >= 3, `style.css must retain >= 3 content-visibility rules, got ${cvMatches.length}`);

  // pulse-vial-bridge.js budget redline (< 31,000 B)
  const pvbBytes = fs.statSync(path.join(ROOT, 'pulse-vial-bridge.js')).size;
  assert.ok(pvbBytes < 31000, `pulse-vial-bridge.js must stay < 31,000 B, got ${pvbBytes}`);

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

  // 4) palette="host" color-mix derivation in dark & light (including html-attr-only light >body!)
  assert.ok(
    block.includes('&[data-ag-cs-palette="host"],&[data-ag-cs-palette="host"]>body{'),
    'Direction A must derive dark tokens for palette="host"'
  );
  assert.ok(
    block.includes(
      '&[data-ag-cs-palette="host"][data-ag-cs-theme="light"],&[data-ag-cs-palette="host"][data-ag-cs-theme="light"]>body,&[data-ag-cs-palette="host"]>body:is(.theme-light,.light-theme,.light){'
    ),
    'Direction A must derive light tokens for palette="host" on html, html[light]>body, and body.light'
  );

  // 5) All 5 model camps for both global html[data-ag-cs-model-camp] and per-pane [data-ag-ui-camp] (decoupled from legacy data-ag-cs-pane-camp)
  assert.equal(block.includes('data-ag-cs-pane-camp'), false, 'Direction A token block must read data-ag-ui-camp, not legacy data-ag-cs-pane-camp');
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
      new RegExp(`& \\[data-ag-ui-camp="${camp}"\\][^{]*\\{[^}]*--ag-ui-accent:${hex};`).test(block),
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
      new RegExp(`& \\[data-ag-ui-camp="${camp}"\\][^{]*\\{[^}]*--ag-ui-accent:${hex};`).test(paneLightBlock),
      `Per-pane light accent for ${camp} must be ${hex}`
    );
  }

  assert.ok(
    block.includes('& [data-ag-ui-camp]{--ag-ui-accent-soft:color-mix(in srgb,var(--ag-ui-accent) 12%,transparent);--ag-ui-accent-border:color-mix(in srgb,var(--ag-ui-accent) 32%,transparent);}'),
    'Per-pane [data-ag-ui-camp] must recompute --ag-ui-accent-soft and --ag-ui-accent-border'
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

  // 8) Studio home layout selectors dropped retired :not(.ag-cs-ripple-host) cleanly
  assert.ok(css.includes('&>div>div:first-child{justify-content:flex-start !important;'), 'Studio home layout must drop retired :not(...) wrapper');
  assert.equal(css.includes('&>div:not([data-testid*="home-wallpaper"])>div:first-child'), false, 'Studio home layout must not add unwarranted home-wallpaper exclusion');

  // 9) minifyCss preserves Direction A tokens cleanly
  const minified = cdp.minifyCss(css);
  assert.ok(minified.includes('--ag-ui-bg:#0E0E11'), 'minifyCss must preserve --ag-ui-bg');
  assert.ok(minified.includes('color-mix(in srgb,var(--ag-ui-accent) 12%,transparent)'), 'minifyCss must preserve color-mix spaces');
  assert.ok(minified.includes('data-ag-ui-camp="deepseek"'), 'minifyCss must preserve data-ag-ui-camp selectors');
});

test('Chromium computed styles verify html-attr-only light, body-class-only light, body-scoped palette="host", and split-pane data-ag-ui-camp vs legacy spark color', async () => {
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
  const script = `(() => {
    const style = document.createElement('style');
    style.textContent = ${JSON.stringify(css)};
    document.head.appendChild(style);

    const probe = document.createElement('div');
    probe.style.backgroundColor = 'var(--ag-ui-bg)';
    probe.style.color = 'var(--ag-ui-accent)';
    probe.style.borderColor = 'var(--ag-ui-surface-1)';
    document.body.appendChild(probe);

    const p1 = document.createElement('div');
    p1.setAttribute('data-ag-cs-pane-camp', 'gemini');
    p1.setAttribute('data-ag-ui-camp', 'gemini');
    const p1Probe = document.createElement('div');
    p1Probe.style.color = 'var(--ag-ui-accent)';
    p1Probe.style.backgroundColor = 'var(--ag-ui-accent-soft)';
    p1.appendChild(p1Probe);
    document.body.appendChild(p1);

    const p2 = document.createElement('div');
    p2.setAttribute('data-ag-cs-pane-camp', 'openai');
    p2.setAttribute('data-ag-ui-camp', 'deepseek');
    const p2Probe = document.createElement('div');
    p2Probe.style.color = 'var(--ag-ui-accent)';
    p2Probe.style.backgroundColor = 'var(--ag-ui-accent-soft)';
    const p2Spark = document.createElement('span');
    p2Spark.className = 'ag-cs-thinking-spark';
    p2Spark.style.transition = 'none';
    p2.appendChild(p2Probe);
    p2.appendChild(p2Spark);
    document.body.appendChild(p2);

    const html = document.documentElement;
    const body = document.body;
    const read = (el) => {
      const cs = getComputedStyle(el);
      return {
        bg: cs.backgroundColor,
        accent: cs.color,
        surface1: cs.borderColor,
        uiBgVar: cs.getPropertyValue('--ag-ui-bg').trim(),
        uiS1Var: cs.getPropertyValue('--ag-ui-surface-1').trim(),
        uiMutedVar: cs.getPropertyValue('--ag-ui-fg-muted').trim(),
        uiAccentVar: cs.getPropertyValue('--ag-ui-accent').trim(),
        uiAccentFgVar: cs.getPropertyValue('--ag-ui-accent-fg').trim(),
      };
    };

    // Case 1: HTML-attr-only light (no body class)
    html.setAttribute('data-ag-cs-style', '1');
    html.setAttribute('data-ag-cs-palette', 'obsidian');
    html.setAttribute('data-ag-cs-theme', 'light');
    html.setAttribute('data-ag-cs-model-camp', 'claude');
    body.className = '';
    const htmlAttrLight = read(probe);

    // Case 2: Body-class-only light (no html data-ag-cs-theme="light")
    html.removeAttribute('data-ag-cs-theme');
    html.setAttribute('data-ag-cs-model-camp', 'openai');
    body.className = 'theme-light';
    const bodyClassLight = read(probe);

    // Case 3a: palette="host" + HTML-attr-only light + host CSS vars defined ONLY on body
    html.setAttribute('data-ag-cs-palette', 'host');
    html.setAttribute('data-ag-cs-theme', 'light');
    body.className = '';
    body.style.setProperty('--background', '#faf0e6');
    body.style.setProperty('--card', '#fffaf0');
    body.style.setProperty('--foreground', '#222233');
    const hostHtmlAttrLightBodyVars = read(probe);

    // Case 3b: palette="host" + Body-class-only light + host CSS vars defined ONLY on body
    html.removeAttribute('data-ag-cs-theme');
    body.className = 'theme-light';
    const hostBodyClassLightBodyVars = read(probe);

    // Case 3c: palette="host" + dark + host CSS vars defined ONLY on body
    body.className = '';
    body.style.setProperty('--background', '#101820');
    body.style.setProperty('--card', '#182430');
    body.style.setProperty('--foreground', '#e6eef8');
    const hostDarkBodyVars = read(probe);

    // Case 4: Dual split panes (p1 gemini, p2 DeepSeek: legacy pane-camp=openai + new ui-camp=deepseek)
    body.style.removeProperty('--background');
    body.style.removeProperty('--card');
    body.style.removeProperty('--foreground');
    html.setAttribute('data-ag-cs-palette', 'obsidian');
    html.removeAttribute('data-ag-cs-theme');
    const darkP1 = { accent: getComputedStyle(p1Probe).color, soft: getComputedStyle(p1Probe).backgroundColor };
    const darkP2 = { accent: getComputedStyle(p2Probe).color, soft: getComputedStyle(p2Probe).backgroundColor, spark: getComputedStyle(p2Spark).color };
    html.setAttribute('data-ag-cs-theme', 'light');
    const lightP1 = { accent: getComputedStyle(p1Probe).color, soft: getComputedStyle(p1Probe).backgroundColor };
    const lightP2 = { accent: getComputedStyle(p2Probe).color, soft: getComputedStyle(p2Probe).backgroundColor, spark: getComputedStyle(p2Spark).color };

    return {
      htmlAttrLight,
      bodyClassLight,
      hostHtmlAttrLightBodyVars,
      hostBodyClassLightBodyVars,
      hostDarkBodyVars,
      darkP1,
      darkP2,
      lightP1,
      lightP2,
    };
  })()`;

  const res = await runInHeadlessChromium(script);

  const toRgb = (cssColor) => {
    const rgbM = String(cssColor || '').match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
    if (rgbM) return [Math.round(Number(rgbM[1])), Math.round(Number(rgbM[2])), Math.round(Number(rgbM[3]))];
    const srgbM = String(cssColor || '').match(/color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/i);
    if (srgbM) return [Math.round(Number(srgbM[1]) * 255), Math.round(Number(srgbM[2]) * 255), Math.round(Number(srgbM[3]) * 255)];
    throw new Error(`Unrecognized computed color format: ${cssColor}`);
  };

  // Case 1: HTML-attr-only light
  assert.deepEqual(toRgb(res.htmlAttrLight.bg), [247, 247, 248], 'HTML-attr-only light --ag-ui-bg must be #F7F7F8');
  assert.deepEqual(toRgb(res.htmlAttrLight.surface1), [255, 255, 255], 'HTML-attr-only light --ag-ui-surface-1 must be #FFFFFF');
  assert.deepEqual(toRgb(res.htmlAttrLight.accent), [194, 96, 58], 'HTML-attr-only light Claude accent must be #C2603A');
  assert.equal(res.htmlAttrLight.uiAccentFgVar.toUpperCase(), '#FFFFFF');

  // Case 2: Body-class-only light
  assert.deepEqual(toRgb(res.bodyClassLight.bg), [247, 247, 248], 'Body-class-only light --ag-ui-bg must be #F7F7F8');
  assert.deepEqual(toRgb(res.bodyClassLight.surface1), [255, 255, 255], 'Body-class-only light --ag-ui-surface-1 must be #FFFFFF');
  assert.deepEqual(toRgb(res.bodyClassLight.accent), [46, 139, 98], 'Body-class-only light OpenAI accent must be #2E8B62');
  assert.equal(res.bodyClassLight.uiAccentFgVar.toUpperCase(), '#FFFFFF');

  // Case 3a: palette="host" + HTML-attr-only light + host vars on body only (must NOT fall back to dark!)
  assert.deepEqual(toRgb(res.hostHtmlAttrLightBodyVars.bg), [250, 240, 230], 'host + html-attr-only light must derive --ag-ui-bg from body --background');
  assert.deepEqual(toRgb(res.hostHtmlAttrLightBodyVars.surface1), [255, 250, 240], 'host + html-attr-only light must derive --ag-ui-surface-1 from body --card');
  assert.ok(
    res.hostHtmlAttrLightBodyVars.uiMutedVar.includes('64%') || res.hostHtmlAttrLightBodyVars.uiMutedVar.includes('247'),
    `host + html-attr-only light must use light host color-mix on body, got ${res.hostHtmlAttrLightBodyVars.uiMutedVar}`
  );

  // Case 3b: palette="host" + body-class-only light + host vars on body only
  assert.deepEqual(toRgb(res.hostBodyClassLightBodyVars.bg), [250, 240, 230], 'host + body-class-only light must derive --ag-ui-bg from body --background');
  assert.deepEqual(toRgb(res.hostBodyClassLightBodyVars.surface1), [255, 250, 240], 'host + body-class-only light must derive --ag-ui-surface-1 from body --card');

  // Case 3c: palette="host" + dark + host vars on body only
  assert.deepEqual(toRgb(res.hostDarkBodyVars.bg), [16, 24, 32], 'host + dark must derive --ag-ui-bg from body --background');
  assert.deepEqual(toRgb(res.hostDarkBodyVars.surface1), [24, 36, 48], 'host + dark must derive --ag-ui-surface-1 from body --card');

  // Case 4: Dual split panes + DeepSeek legacy spark color separation
  assert.deepEqual(toRgb(res.darkP1.accent), [110, 160, 247], 'Dark left pane Gemini accent must be #6EA0F7');
  assert.deepEqual(toRgb(res.darkP2.accent), [139, 150, 248], 'Dark right pane DeepSeek accent must be #8B96F8');
  assert.notEqual(res.darkP1.soft, res.darkP2.soft, 'Dark per-pane --ag-ui-accent-soft must recompute independently');
  assert.deepEqual(toRgb(res.darkP2.spark), [116, 170, 156], 'Dark legacy thinking spark for DeepSeek (pane-camp=openai) must stay #74AA9C');

  assert.deepEqual(toRgb(res.lightP1.accent), [47, 107, 216], 'Light left pane Gemini accent must be #2F6BD8');
  assert.deepEqual(toRgb(res.lightP2.accent), [79, 91, 213], 'Light right pane DeepSeek accent must be #4F5BD5');
  assert.notEqual(res.lightP1.soft, res.lightP2.soft, 'Light per-pane --ag-ui-accent-soft must recompute independently');
  assert.deepEqual(toRgb(res.lightP2.spark), [13, 148, 136], 'Light legacy thinking spark for DeepSeek (pane-camp=openai) must stay #0D9488');
});

function createRuntimeHarness({ href = 'vscode-file://vscode-app/index.html', pathname = '/conv-1', hasFocus = true } = {}) {
  let focused = hasFocus;
  let fakeNow = 10000;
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
      this._listeners = new Map();
      this._visible = true;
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
    checkVisibility() { return this._visible && !this.hidden; }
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
    prepend(child) { return this.insertBefore(child, this.children[0] || null); }
    remove() {
      if (!this.parentElement) return;
      this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
      this.parentElement.childNodes = this.parentElement.childNodes.filter((c) => c !== this);
      this.parentElement = null;
      this.parentNode = null;
    }
    removeChild(child) {
      if (child && child.parentElement === this) child.remove();
      return child;
    }
    contains(el) {
      let cur = el;
      while (cur) { if (cur === this) return true; cur = cur.parentElement; }
      return false;
    }
    getBoundingClientRect() { return { left: 0, top: 0, width: 640, height: 120, right: 640, bottom: 120 }; }
    getClientRects() { return [this.getBoundingClientRect()]; }
    addEventListener(ev, fn) {
      if (!this._listeners.has(ev)) this._listeners.set(ev, new Set());
      this._listeners.get(ev).add(fn);
    }
    removeEventListener(ev, fn) { this._listeners.get(ev)?.delete(fn); }
    dispatch(ev, payload = {}) {
      for (const fn of [...(this._listeners.get(ev) || [])]) fn(payload);
    }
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

  const makeStubCanvas2d = () => ({
    save() {}, restore() {}, clearRect() {}, fillRect() {}, strokeRect() {}, beginPath() {},
    roundRect() {}, clip() {}, moveTo() {}, lineTo() {}, arc() {}, closePath() {}, fill() {},
    stroke() {}, translate() {}, scale() {}, setTransform() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  });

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
    readyState: 'complete',
    title: 'Antigravity',
    activeElement: null,
    createElement: (t) => {
      const el = new MiniEl(t);
      el.ownerDocument = doc;
      el.dataset = {};
      if (String(t).toLowerCase() === 'canvas') {
        el.width = 0;
        el.height = 0;
        el.getContext = (kind) => (kind === '2d' ? makeStubCanvas2d() : null);
      }
      return el;
    },
    getElementById: (id) => html.querySelector('#' + id),
    querySelector: (s) => html.querySelector(s),
    querySelectorAll: (s) => html.querySelectorAll(s),
    hasFocus: () => focused,
    addEventListener: (ev, fn) => {
      if (!docListeners.has(ev)) docListeners.set(ev, new Set());
      docListeners.get(ev).add(fn);
    },
    removeEventListener: (ev, fn) => { docListeners.get(ev)?.delete(fn); },
  };
  html.ownerDocument = doc;
  head.ownerDocument = doc;
  body.ownerDocument = doc;

  let timerSeq = 1;
  const timers = new Map();
  const sandbox = {
    window: null,
    globalThis: null,
    document: doc,
    CSS: { supports: () => true },
    location: { href, pathname },
    navigator: { language: 'en-US' },
    performance: { now: () => fakeNow },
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
    setTimeout: (fn, ms = 0) => {
      const id = timerSeq++;
      timers.set(id, { fn, due: fakeNow + ms });
      return id;
    },
    clearTimeout: (id) => { timers.delete(id); },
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

  return {
    MiniEl,
    sandbox,
    doc,
    html,
    body,
    docListeners,
    winListeners,
    makePane,
    setFocused: (v) => { focused = Boolean(v); },
    getNow: () => fakeNow,
    advanceNow: (ms) => {
      fakeNow += ms;
      for (const [id, t] of [...timers.entries()]) {
        if (t.due <= fakeNow) {
          timers.delete(id);
          t.fn();
        }
      }
    },
  };
}

test('ui-runtime separates data-ag-ui-camp from legacy data-ag-cs-pane-camp (DeepSeek, unknown brand, dual pane) and cleans up on teardown', () => {
  const { sandbox, doc, html, body, docListeners, makePane } = createRuntimeHarness();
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
  assert.equal(html.getAttribute('data-ag-cs-model-camp'), 'gemini');
  assert.equal(p1.cv.getAttribute('data-ag-cs-pane-camp'), 'gemini');
  assert.equal(p1.cv.getAttribute('data-ag-ui-camp'), 'gemini');
  assert.equal(p2.cv.getAttribute('data-ag-cs-pane-camp'), 'claude');
  assert.equal(p2.cv.getAttribute('data-ag-ui-camp'), 'claude');

  // Focusing pane 2 updates html global camp to claude while preserving pane 1
  doc.activeElement = p2.card;
  for (const fn of docListeners.get('pointerdown') || []) fn({ target: p2.card, clientX: 10, clientY: 10 });
  api.sync();
  assert.equal(html.getAttribute('data-ag-cs-model-camp'), 'claude');
  assert.equal(p1.cv.getAttribute('data-ag-ui-camp'), 'gemini');
  assert.equal(p2.cv.getAttribute('data-ag-ui-camp'), 'claude');

  // DeepSeek: legacy data-ag-cs-pane-camp stays 'openai' (brand), Direction A data-ag-ui-camp & html camp become 'deepseek'
  p2.lbl.textContent = 'DeepSeek R1';
  api.sync();
  assert.equal(p2.cv.getAttribute('data-ag-cs-pane-camp'), 'openai', 'Legacy data-ag-cs-pane-camp must keep mInfo.brand ("openai") for DeepSeek');
  assert.equal(p2.tilingPane.getAttribute('data-ag-cs-pane-camp'), 'openai');
  assert.equal(p2.cv.getAttribute('data-ag-ui-camp'), 'deepseek', 'Direction A data-ag-ui-camp must be "deepseek"');
  assert.equal(p2.tilingPane.getAttribute('data-ag-ui-camp'), 'deepseek');
  assert.equal(html.getAttribute('data-ag-cs-model-camp'), 'deepseek');

  // Unknown brand: legacy pane-camp stays 'gemini' (mInfo.brand default), Direction A ui-camp & html camp become 'antigravity'
  p2.lbl.textContent = 'Custom Mystery Model';
  api.sync();
  assert.equal(p2.cv.getAttribute('data-ag-cs-pane-camp'), 'gemini', 'Legacy data-ag-cs-pane-camp stays mInfo.brand ("gemini") for unknown model');
  assert.equal(p2.cv.getAttribute('data-ag-ui-camp'), 'antigravity', 'Direction A data-ag-ui-camp falls back to "antigravity"');
  assert.equal(html.getAttribute('data-ag-cs-model-camp'), 'antigravity');

  // GPT / Orchestrator
  p2.lbl.textContent = 'GPT-5.4 (High)';
  api.sync();
  assert.equal(p2.cv.getAttribute('data-ag-cs-pane-camp'), 'openai');
  assert.equal(p2.cv.getAttribute('data-ag-ui-camp'), 'openai');
  assert.equal(html.getAttribute('data-ag-cs-model-camp'), 'openai');

  p2.lbl.textContent = 'Orchestrator (Auto)';
  api.sync();
  assert.equal(p2.cv.getAttribute('data-ag-cs-pane-camp'), 'antigravity');
  assert.equal(p2.cv.getAttribute('data-ag-ui-camp'), 'antigravity');
  assert.equal(html.getAttribute('data-ag-cs-model-camp'), 'antigravity');

  // destroy() clears data-ag-cs-model-camp, data-ag-ui-camp, and data-ag-cs-pane-camp
  api.destroy();
  assert.equal(html.hasAttribute('data-ag-cs-model-camp'), false);
  assert.equal(p1.cv.hasAttribute('data-ag-ui-camp'), false);
  assert.equal(p2.cv.hasAttribute('data-ag-ui-camp'), false);
  assert.equal(p2.tilingPane.hasAttribute('data-ag-ui-camp'), false);

  // REMOVE_EXPRESSION also cleans stale data-ag-cs-model-camp and data-ag-ui-camp
  html.setAttribute('data-ag-cs-model-camp', 'deepseek');
  p2.cv.setAttribute('data-ag-ui-camp', 'deepseek');
  vm.runInContext(cdp.REMOVE_EXPRESSION, sandbox);
  assert.equal(html.hasAttribute('data-ag-cs-model-camp'), false);
  assert.equal(p2.cv.hasAttribute('data-ag-ui-camp'), false);
});

test('Legacy migration cleanup destroys and strips orphaned picker/ripple/aura/rim globals, DOM nodes, and attrs across REMOVE_EXPRESSION, stripForeign, and same-hash refresh', () => {
  const seedOrphans = (env) => {
    const destroyed = [];
    for (const k of cdp.LEGACY_RETIRED_CLEANUP.destroyGlobals) {
      env.sandbox[k] = { destroy() { destroyed.push(k); } };
    }
    env.sandbox.__agPeriodicBentoUi = { legacy: true };
    for (const attr of cdp.LEGACY_RETIRED_CLEANUP.htmlAttrs) {
      env.html.setAttribute(attr, '1');
    }
    const nodes = [
      new env.MiniEl('style', { id: 'ag-prism-periodic-picker-css' }),
      new env.MiniEl('div', { id: 'ag-prism-periodic-picker-root' }),
      new env.MiniEl('div', { class: 'ag-pp-hold-ring' }),
      new env.MiniEl('span', { class: 'ag-pp-mini-keycap' }),
      new env.MiniEl('div', { class: 'ag-cs-ripple-layer' }),
      new env.MiniEl('div', { class: 'ag-cs-ripple-host' }),
      new env.MiniEl('div', { class: 'ag-cs-conv-aura-host' }),
      new env.MiniEl('canvas', { class: 'ag-cs-prism-rim-cv' }),
    ];
    for (const n of nodes) env.body.appendChild(n);
    return { destroyed, nodes };
  };

  const assertOrphansGone = (env, destroyed, pathLabel) => {
    for (const k of cdp.LEGACY_RETIRED_CLEANUP.destroyGlobals) {
      assert.ok(destroyed.includes(k), `${pathLabel}: must call destroy() on ${k}`);
    }
    for (const k of cdp.LEGACY_RETIRED_CLEANUP.deleteGlobals) {
      assert.equal(k in env.sandbox, false, `${pathLabel}: must delete global ${k}`);
    }
    for (const attr of cdp.LEGACY_RETIRED_CLEANUP.htmlAttrs) {
      assert.equal(env.html.hasAttribute(attr), false, `${pathLabel}: must remove html attr ${attr}`);
    }
    assert.equal(
      env.doc.querySelectorAll(cdp.LEGACY_RETIRED_CLEANUP.selectors).length,
      0,
      `${pathLabel}: must remove all retired DOM nodes`
    );
  };

  // Path 1: REMOVE_EXPRESSION
  {
    const env = createRuntimeHarness();
    const { destroyed } = seedOrphans(env);
    vm.runInContext(cdp.REMOVE_EXPRESSION, env.sandbox);
    assertOrphansGone(env, destroyed, 'REMOVE_EXPRESSION');
  }

  // Path 2: stripForeign (non-host external page)
  {
    const env = createRuntimeHarness({ href: 'https://example.com/unrelated' });
    const { destroyed } = seedOrphans(env);
    const expr = cdp.buildInjectExpression(cdp.DEFAULT_CONFIG);
    const res = vm.runInContext(expr, env.sandbox);
    assert.equal(res.status, 'skipped-non-host');
    assertOrphansGone(env, destroyed, 'stripForeign');
  }

  // Path 3a: same-hash config refresh (buildConfigRefreshExpression)
  {
    const env = createRuntimeHarness();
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
    vm.runInContext(expr, env.sandbox);
    const { destroyed } = seedOrphans(env);
    const refreshExpr = cdp.buildConfigRefreshExpression({ palette: 'warm' });
    const r = vm.runInContext(refreshExpr, env.sandbox);
    assert.equal(r.refreshed, true);
    assertOrphansGone(env, destroyed, 'buildConfigRefreshExpression');
    vm.runInContext(cdp.REMOVE_EXPRESSION, env.sandbox);
  }

  // Path 3b: same-hash wrapper re-inject
  {
    const env = createRuntimeHarness();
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
    vm.runInContext(expr, env.sandbox);
    const { destroyed } = seedOrphans(env);
    vm.runInContext(expr, env.sandbox);
    assertOrphansGone(env, destroyed, 'same-hash inject');
    vm.runInContext(cdp.REMOVE_EXPRESSION, env.sandbox);
  }
});

test('ui-runtime pointermove respects real document.hasFocus(), hidden, drag, 2500ms throttle; pointerleave on documentElement resets pointer & unbinds symmetrically', () => {
  const env = createRuntimeHarness({ hasFocus: false });
  const mascotEvents = [];
  env.sandbox.__agDualMascotRig = {
    mountDualMascotStage: () => ({
      update() {},
      syncPowerState() {},
      notify(type, payload) { mascotEvents.push({ type, payload }); },
      dispose() {},
    }),
  };

  const p1 = env.makePane('pane-focus', 'Gemini 4 Neon (High)');
  env.body.appendChild(p1.tilingPane);

  const expr = cdp.buildInjectExpression({
    ...cdp.DEFAULT_CONFIG,
    mascot: 'clawd',
    homeLayout: 'off',
    telemetryBar: 'off',
    smoothCaret: false,
    effortSliderModule: 'off',
    thoughtTranslate: 'off',
    omniModule: 'off',
    sidebarStudio: 'off',
    hostLocalization: 'off',
  });
  vm.runInContext(expr, env.sandbox);

  const firePointerMove = (clientX, clientY) => {
    for (const fn of env.winListeners.get('pointermove') || []) fn({ clientX, clientY });
  };

  // 1) Sustained blur (hasFocus() === false): must NOT wake mascot
  mascotEvents.length = 0;
  env.advanceNow(3000);
  firePointerMove(120, 240);
  assert.equal(mascotEvents.filter((e) => e.type === 'activity').length, 0, 'Sustained blur must not dispatch mascot activity');

  // 2) Document hidden: even if focused, hidden must NOT wake mascot
  env.setFocused(true);
  env.doc.hidden = true;
  env.advanceNow(3000);
  firePointerMove(180, 260);
  assert.equal(mascotEvents.filter((e) => e.type === 'activity').length, 0, 'Hidden document must not dispatch mascot activity');

  // 3) Focus restored & visible: wakes mascot once, throttled within 2500ms, wakes again after >= 2500ms
  env.doc.hidden = false;
  for (const fn of env.winListeners.get('focus') || []) fn({});
  env.advanceNow(3000);
  firePointerMove(220, 320);
  assert.equal(mascotEvents.filter((e) => e.type === 'activity').length, 1, 'Restored focus must dispatch mascot activity');

  env.advanceNow(1000);
  firePointerMove(230, 330);
  assert.equal(mascotEvents.filter((e) => e.type === 'activity').length, 1, 'Activity must be throttled within 2500ms');

  env.advanceNow(2600);
  firePointerMove(240, 340);
  assert.equal(mascotEvents.filter((e) => e.type === 'activity').length, 2, 'Activity must fire again after >= 2500ms');

  // 4) Dragging suspended root: skips mascot activity
  env.html.setAttribute('data-ag-cs-mascot-drag', '1');
  env.advanceNow(3000);
  firePointerMove(250, 350);
  assert.equal(mascotEvents.filter((e) => e.type === 'activity').length, 2, 'Dragging must suppress mascot activity');
  env.html.removeAttribute('data-ag-cs-mascot-drag');

  // 5) pointerleave bound on documentElement and symmetrically unbound on destroy
  assert.ok((env.html._listeners.get('pointerleave')?.size || 0) >= 1, 'pointerleave must bind on documentElement');
  env.html.dispatch('pointerleave', {});
  env.sandbox.__agPrism.destroy();
  assert.equal(env.html._listeners.get('pointerleave')?.size || 0, 0, 'destroy() must symmetrically unbind pointerleave from documentElement');
});

test('stream-choreography emits streamDone({ error: true }) for legacy error selectors while ignoring hidden nodes, hidden panes, and subagent errors', () => {
  const env = createRuntimeHarness();
  const events = [];
  let running = false;

  const scSrc = fs.readFileSync(path.join(ROOT, 'stream-choreography.js'), 'utf8');
  vm.runInContext(scSrc, env.sandbox);
  const mod = env.sandbox.__agPrismStreamChoreography;
  const ctl = mod.createStreamChoreographyController({
    motionEngine: null,
    isDestroyed: () => false,
    isMotionStandardOrUltra: () => true,
    isMotionUltra: () => true,
    isConvRunning: () => running,
    isThoughtIsolatedNode: () => false,
    isThoughtMutationRecord: () => false,
    setAttrIfChanged: (el, k, v) => el?.setAttribute?.(k, v),
    runGuardedMut: (fn) => fn(),
    applySingleHostIcon: () => {},
    notifyMascot: (type, payload) => events.push({ type, payload }),
  });

  const conv = new env.MiniEl('div', { 'data-testid': 'conversation-view' });
  env.body.appendChild(conv);

  // Initialize idle -> running
  running = false;
  ctl.syncHeroCCaustics([]);
  running = true;
  ctl.syncHeroCCaustics([]);

  // 1) Hidden error + subagent error must NOT trigger error:true
  const hiddenErr = new env.MiniEl('div', { 'data-testid': 'agent-error' });
  hiddenErr.hidden = true;
  conv.appendChild(hiddenErr);
  const subTab = new env.MiniEl('div', { 'data-testid': 'subagent-tab-conversation' });
  const subErr = new env.MiniEl('div', { role: 'alert', 'data-error': 'true' });
  subTab.appendChild(subErr);
  conv.appendChild(subTab);

  env.advanceNow(1000);
  running = false;
  ctl.syncHeroCCaustics([]);
  assert.equal(events.some((e) => e.type === 'streamDone' && e.payload?.error === true), false, 'Hidden/subagent errors must not emit streamDone(error:true)');

  // 2) Each legacy visible error selector triggers streamDone({ error: true })
  const legacySelectors = [
    () => new env.MiniEl('span', { class: 'ag-cs-thinking-spark', 'data-state': 'error' }),
    () => new env.MiniEl('div', { 'data-testid': 'agent-error' }),
    () => new env.MiniEl('div', { role: 'alert', 'data-error': 'true' }),
  ];
  for (const makeErr of legacySelectors) {
    events.length = 0;
    running = true;
    ctl.syncHeroCCaustics([]);
    const errNode = makeErr();
    conv.appendChild(errNode);
    env.advanceNow(1200);
    running = false;
    ctl.syncHeroCCaustics([]);
    assert.ok(
      events.some((e) => e.type === 'streamDone' && e.payload?.error === true),
      `Legacy error node (${errNode.className || errNode.getAttribute('data-testid') || errNode.getAttribute('role')}) must emit streamDone({ error: true })`
    );
    errNode.remove();
  }

  // 3) Hidden pane error must NOT trigger error:true
  events.length = 0;
  conv.hidden = true;
  const hiddenPaneErr = new env.MiniEl('div', { 'data-testid': 'agent-error' });
  conv.appendChild(hiddenPaneErr);
  running = true;
  ctl.syncHeroCCaustics([]);
  env.advanceNow(1000);
  running = false;
  ctl.syncHeroCCaustics([]);
  assert.equal(events.some((e) => e.type === 'streamDone' && e.payload?.error === true), false, 'Error inside hidden pane must not emit streamDone(error:true)');

  ctl.clearTransientTimers();
});

test('Known tradeoffs verification: crystal-prism-core settles at 0fps without setCrystalPointerClient and dual-mascot-rig runs cleanly with zero rim light', () => {
  const crystalCore = require(path.join(ROOT, 'crystal-prism-core.js'));
  const mockCv = {
    width: 240,
    height: 28,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 240, height: 28 }),
    getContext: (t) =>
      t === '2d'
        ? {
            save() {}, restore() {}, clearRect() {}, beginPath() {}, roundRect() {}, clip() {},
            fillRect() {}, strokeRect() {}, fill() {}, stroke() {}, closePath() {},
            moveTo() {}, lineTo() {}, arc() {}, translate() {}, scale() {}, setTransform() {},
            createLinearGradient: () => ({ addColorStop() {} }),
            createRadialGradient: () => ({ addColorStop() {} }),
          }
        : null,
    addEventListener() {},
    removeEventListener() {},
  };
  const bar = crystalCore.mountCrystalPrismBar(mockCv, { force2D: true, reduceMotion: true, getState: () => ({ isDark: true }) });
  bar.step(0.016);
  assert.equal(bar.isIdle(), true, 'Idle crystal bar must settle at 0fps without errors');
  assert.equal(bar.getDebugState().idle, true);
  bar.dispose();

  // Verify dual-mascot-rig stays in zero-rim-light state with zero errors when setRimLight is never called
  const rig = require(path.join(ROOT, 'dual-mascot-rig.js'));
  const env = createRuntimeHarness();
  const makeRigCanvasCtx = () => ({
    save() {}, restore() {}, clearRect() {}, fillRect() {}, strokeRect() {}, beginPath() {},
    moveTo() {}, lineTo() {}, arc() {}, closePath() {}, fill() {}, stroke() {}, translate() {},
    scale() {}, setTransform() {}, createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  });
  const origCreateEl = env.doc.createElement.bind(env.doc);
  env.doc.defaultView = env.sandbox;
  env.doc.createElement = (tag) => {
    const el = origCreateEl(tag);
    el.ownerDocument = env.doc;
    if (String(tag).toLowerCase() === 'canvas') {
      el.width = 0;
      el.height = 0;
      el.getContext = (t) => (t === '2d' ? makeRigCanvasCtx() : null);
    }
    return el;
  };
  const host = env.doc.createElement('div');
  env.body.appendChild(host);
  const stage = rig.mountDualMascotStage(host, {
    camp: 'gemini',
    streaming: false,
    miniPileEnabled: false,
    reducedMotion: true,
  });
  try {
    const snap = stage.getLayoutSnapshot();
    assert.equal(snap.rimLight.active, false, 'dual-mascot-rig must stay in zero-rim-light state');
    assert.equal(snap.rimLight.strength, 0, 'dual-mascot-rig rimLight strength must remain 0');
  } finally {
    stage.dispose();
  }
});
