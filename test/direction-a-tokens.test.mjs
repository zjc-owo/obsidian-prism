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

function shouldRequireBrowser(env = process.env) {
  const ci = String(env?.CI ?? '').trim();
  const ciTruthy = ci.length > 0 && !/^(0|false)$/i.test(ci);
  return ciTruthy || String(env?.PRISM_REQUIRE_BROWSER ?? '').trim() === '1';
}

function findChromiumBinary({
  env = process.env,
  platform = process.platform,
  existsFn = (p) => {
    try {
      return fs.statSync(p).isFile();
    } catch {
      return false;
    }
  },
} = {}) {
  // 1) Explicit CHROME_PATH override
  const explicit = String(env?.CHROME_PATH || '').trim();
  if (explicit && existsFn(explicit)) return explicit;

  // 2) PATH lookup for chrome / chromium / google-chrome / msedge
  const isWin = platform === 'win32';
  const pathDelim = isWin ? ';' : ':';
  const pathJoin = isWin ? path.win32.join : path.posix.join;
  const rawPath = String((isWin ? env?.PATH || env?.Path : env?.PATH) || '');
  const pathDirs = rawPath.split(pathDelim).map((d) => d.trim()).filter(Boolean);
  const pathNames = isWin
    ? ['chrome.exe', 'chromium.exe', 'google-chrome.exe', 'msedge.exe', 'chrome', 'chromium', 'google-chrome', 'msedge']
    : ['chrome', 'chromium', 'google-chrome', 'msedge'];
  for (const dir of pathDirs) {
    for (const name of pathNames) {
      const candidate = pathJoin(dir, name);
      if (existsFn(candidate)) return candidate;
    }
  }

  // 3) Standard installation locations across macOS, Linux, and Windows
  const standardCandidates = [];
  if (platform === 'darwin') {
    standardCandidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
    );
  } else if (isWin) {
    const roots = [
      env?.PROGRAMFILES || env?.ProgramFiles || 'C:\\Program Files',
      env?.['PROGRAMFILES(X86)'] || env?.['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
      env?.LOCALAPPDATA || '',
    ].filter(Boolean);
    const rels = [
      'Google\\Chrome\\Application\\chrome.exe',
      'Microsoft\\Edge\\Application\\msedge.exe',
      'Chromium\\Application\\chrome.exe',
    ];
    for (const r of roots) {
      for (const rel of rels) standardCandidates.push(path.win32.join(r, rel));
    }
  } else {
    standardCandidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge',
      '/snap/bin/chromium'
    );
  }
  for (const p of standardCandidates) {
    if (existsFn(p)) return p;
  }
  return null;
}

async function runInHeadlessChromium(evalFnSource, chromeBin, { launchTimeoutMs = 12000, requestTimeoutMs = 8000 } = {}) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-prism-dir-a-chrome-'));
  const proc = spawn(
    chromeBin,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-background-networking',
      '--no-first-run',
      '--no-default-browser-check',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' }
  );
  let procExited = false;
  let procExitCode = null;
  const procExitPromise = new Promise((resolve) => {
    proc.once('exit', (code, signal) => {
      procExited = true;
      procExitCode = code ?? signal;
      resolve();
    });
    proc.once('error', () => {
      procExited = true;
      resolve();
    });
  });

  let ws = null;
  try {
    // Wait for DevToolsActivePort written by --remote-debugging-port=0
    const activePortFile = path.join(userDataDir, 'DevToolsActivePort');
    const launchDeadline = Date.now() + launchTimeoutMs;
    let port = 0;
    while (Date.now() < launchDeadline) {
      if (procExited) {
        throw new Error(`Headless browser exited prematurely (code=${procExitCode})`);
      }
      try {
        const raw = fs.readFileSync(activePortFile, 'utf8').trim();
        const firstLine = raw.split(/\r?\n/)[0]?.trim();
        const parsed = Number(firstLine);
        if (Number.isInteger(parsed) && parsed > 0 && parsed < 65536) {
          port = parsed;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 60));
    }
    assert.ok(port > 0, `Timed out (${launchTimeoutMs}ms) waiting for DevToolsActivePort`);

    // Discover page WebSocket debugger URL (with bounded per-fetch timeout)
    let wsUrl = '';
    while (Date.now() < launchDeadline) {
      if (procExited) {
        throw new Error(`Headless browser exited before CDP attach (code=${procExitCode})`);
      }
      try {
        const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
          signal: AbortSignal.timeout(Math.min(3500, requestTimeoutMs)),
        });
        const pages = await res.json();
        const page = Array.isArray(pages) ? pages.find((p) => p.type === 'page' && p.webSocketDebuggerUrl) : null;
        if (page) {
          wsUrl = page.webSocketDebuggerUrl;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 60));
    }
    assert.ok(wsUrl, `Timed out (${launchTimeoutMs}ms) waiting for page target on port ${port}`);

    ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      const tm = setTimeout(() => reject(new Error(`WebSocket connect timed out after ${requestTimeoutMs}ms`)), requestTimeoutMs);
      ws.addEventListener('open', () => { clearTimeout(tm); resolve(); }, { once: true });
      ws.addEventListener('error', (err) => { clearTimeout(tm); reject(err instanceof Error ? err : new Error('WebSocket error')); }, { once: true });
    });

    let seq = 0;
    const pending = new Map();
    const rejectAllPending = (err) => {
      for (const [id, item] of [...pending.entries()]) {
        clearTimeout(item.tm);
        pending.delete(id);
        item.reject(err);
      }
    };
    ws.addEventListener('close', () => rejectAllPending(new Error('CDP WebSocket closed unexpectedly')));
    ws.addEventListener('error', () => rejectAllPending(new Error('CDP WebSocket error')));
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject, tm } = pending.get(msg.id);
        clearTimeout(tm);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
    const send = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = ++seq;
        const tm = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`CDP request ${method} timed out after ${requestTimeoutMs}ms`));
        }, requestTimeoutMs);
        pending.set(id, { resolve, reject, tm });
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
    if (!procExited) {
      try { proc.kill('SIGTERM'); } catch {}
      await Promise.race([procExitPromise, new Promise((r) => setTimeout(r, 1200))]);
      if (!procExited) {
        try { proc.kill('SIGKILL'); } catch {}
        await Promise.race([procExitPromise, new Promise((r) => setTimeout(r, 800))]);
      }
    }
    try { fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch {}
  }
}

test('style.css Direction A --ag-ui-* tokens cover dark/light dual selectors, host color-mix (html & body), 5 model camps (global + data-ag-ui-camp), WCAG contrast, and redline gates', () => {
  const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');

  // 1) Global style.css hygiene gates
  assert.equal(css.charCodeAt(0) === 0xfeff, false, 'style.css must have 0 UTF-8 BOM');
  assert.equal(css.includes('\r'), false, 'style.css must use LF line endings only');
  assert.equal(/[^\x00-\x7F]/.test(css), false, 'style.css must remain 100% pure ASCII');
  assert.equal(/:has\(/.test(css), false, 'style.css must contain 0 :has() selectors');
  assert.equal(css.includes('-webkit-mask:var(--_m0)'), false, 'style.css must not contain CSSOM-dropped -webkit-mask');
  assert.equal(css.includes('background:var(--_x0)'), false, 'style.css must not contain background:var(--_x0) CSSOM trap');
  assert.equal(/\bbackground\s*:\s*var\(--ag-ui-/.test(css), false, 'Direction A rules must not use background:var(--ag-ui-*) shorthand trap');
  const cvMatches = css.match(/content-visibility\s*:\s*auto\b/g) || [];
  assert.equal(cvMatches.length, 3, 'style.css must retain exactly 3 content-visibility:auto rules');

  const ch1Bytes = Buffer.byteLength(cdp.buildInjectExpression(cdp.DEFAULT_CONFIG), 'utf8');
  assert.ok(ch1Bytes < 547_500, `Default Ch1 must stay < 547,500 B, got ${ch1Bytes}`);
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

test('Browser discovery order (CHROME_PATH -> PATH -> macOS/Linux/Windows standard paths) and CI/PRISM_REQUIRE_BROWSER fail policy', () => {
  // 1) CHROME_PATH wins over PATH and standard locations
  assert.equal(
    findChromiumBinary({
      env: { CHROME_PATH: '/custom/chrome', PATH: '/usr/local/bin' },
      platform: 'linux',
      existsFn: (p) => p === '/custom/chrome' || p === '/usr/local/bin/chrome' || p === '/usr/bin/google-chrome',
    }),
    '/custom/chrome'
  );

  // 2) PATH lookup resolves chrome / chromium / google-chrome / msedge before OS standard paths
  assert.equal(
    findChromiumBinary({
      env: { PATH: '/opt/bin:/usr/local/bin' },
      platform: 'linux',
      existsFn: (p) => p === '/usr/local/bin/msedge' || p === '/usr/bin/google-chrome',
    }),
    '/usr/local/bin/msedge'
  );

  // 3) Windows standard Program Files / Program Files (x86) Chrome & Edge discovery
  assert.equal(
    findChromiumBinary({
      env: { PATH: '', PROGRAMFILES: 'C:\\Program Files', 'PROGRAMFILES(X86)': 'C:\\Program Files (x86)' },
      platform: 'win32',
      existsFn: (p) => p === 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    }),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
  );
  assert.equal(
    findChromiumBinary({
      env: { PATH: '', PROGRAMFILES: 'C:\\Program Files', 'PROGRAMFILES(X86)': 'C:\\Program Files (x86)' },
      platform: 'win32',
      existsFn: (p) => p === 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    }),
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  );

  // 4) Local skip vs CI / PRISM_REQUIRE_BROWSER=1 hard fail policy
  assert.equal(shouldRequireBrowser({}), false);
  assert.equal(shouldRequireBrowser({ CI: 'false' }), false);
  assert.equal(shouldRequireBrowser({ CI: '0' }), false);
  assert.equal(shouldRequireBrowser({ CI: 'true' }), true);
  assert.equal(shouldRequireBrowser({ PRISM_REQUIRE_BROWSER: '1' }), true);
});

test('Chromium computed styles verify html-attr-only light, body-class-only light, body-scoped palette="host", and split-pane data-ag-ui-camp vs legacy spark color', async (t) => {
  const chromeBin = findChromiumBinary();
  if (!chromeBin) {
    const reason = 'No Chromium/Chrome/Edge binary found (checked CHROME_PATH, PATH, and macOS/Linux/Windows standard paths)';
    if (shouldRequireBrowser()) {
      assert.fail(`${reason}; refusing to skip because CI or PRISM_REQUIRE_BROWSER=1 is enabled`);
    }
    t.skip(`${reason}; set CHROME_PATH or PRISM_REQUIRE_BROWSER=1 to enforce`);
    return;
  }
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

    const runningRow = document.createElement('div');
    runningRow.setAttribute('data-ag-cs-row-running', '1');
    body.appendChild(runningRow);
    html.setAttribute('data-ag-cs-win-blur', '1');
    const blurredAnimation = getComputedStyle(runningRow, '::before').animationPlayState;
    html.removeAttribute('data-ag-cs-win-blur');
    const awakeAnimation = getComputedStyle(runningRow, '::before').animationPlayState;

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
      blurredAnimation,
      awakeAnimation,
    };
  })()`;

  const res = await runInHeadlessChromium(script, chromeBin);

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
  assert.equal(res.blurredAnimation, 'paused');
  assert.equal(res.awakeAnimation, 'running');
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

  p2.btn.remove();
  api.sync();
  assert.equal(p2.cv.hasAttribute('data-ag-ui-camp'), false);
  assert.equal(p2.tilingPane.hasAttribute('data-ag-ui-camp'), false);
  assert.equal(p2.cv.getAttribute('data-ag-cs-pane-camp'), 'claude');
  assert.equal(p1.cv.getAttribute('data-ag-ui-camp'), 'gemini');
  assert.equal(html.getAttribute('data-ag-cs-model-camp'), 'antigravity');
  p2.card.appendChild(p2.btn);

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

test('In-memory old daemon hot-upgrade with leftover vendor/periodic-picker files revokes Ch8 via Page.removeScriptToEvaluateOnNewDocument using new cdp compat probe', async () => {
  assert.equal(cdp.shouldEnablePeriodicPicker({}), false, 'Compat probe shouldEnablePeriodicPicker must return false');
  assert.equal(cdp.buildPeriodicPickerExpression({}), '', 'Compat probe buildPeriodicPickerExpression must return empty string');
  assert.deepEqual(cdp.PERIODIC_PICKER_MODULE_FILES, [], 'Compat probe PERIODIC_PICKER_MODULE_FILES must be empty');

  // Create temp install dir that still has leftover vendor/periodic-picker/periodic-picker.js
  // (reproducing copyUpdatedRuntimeFromRepo overwrite behavior on hot upgrade)
  const tmpInstallDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-prism-old-daemon-hot-'));
  try {
    const leftoverPath = path.join(tmpInstallDir, 'vendor', 'periodic-picker', 'periodic-picker.js');
    fs.mkdirSync(path.dirname(leftoverPath), { recursive: true });
    fs.writeFileSync(leftoverPath, '// leftover legacy picker file from previous version\n', 'utf8');

    // Verbatim method slice from main (41cc481) sidecars/daemon/main.mjs lines 5163-5335
    class OldInMemoryDaemonSlice {
      constructor(rootDir, loadedCdp) {
        this.rootDir = rootDir;
        this.cdp = loadedCdp;
        this.periodicPickerExpr = '';
        this._periodicPickerHashSource = '';
        this.periodicPickerCodeHash = '';
      }
      _hasPeriodicPickerFile() {
        try {
          return fs.existsSync(path.join(this.rootDir, 'vendor', 'periodic-picker', 'periodic-picker.js'));
        } catch {
          return false;
        }
      }
      _isPeriodicPickerEnabled(cfgOverride = null) {
        try {
          const cfg = cfgOverride || this.cdp?.readConfig?.();
          if (typeof this.cdp?.shouldEnablePeriodicPicker === 'function') {
            return Boolean(this.cdp.shouldEnablePeriodicPicker(cfg));
          }
          return cfg?.periodicModelPicker !== 'off' && cfg?.periodicModelPicker !== false;
        } catch {
          return true;
        }
      }
      _getPeriodicPickerCfgSig(cfgOverride = null) {
        try {
          const cfg = cfgOverride || this.cdp?.readConfig?.() || {};
          return cfg.periodicModelPicker === 'off' || cfg.periodicModelPicker === false ? 'off' : 'on';
        } catch {
          return 'on';
        }
      }
      _buildPeriodicPickerExprForConfig(cfgOverride = null) {
        const cfg = cfgOverride || (typeof this.cdp?.readConfig === 'function' ? this.cdp.readConfig() : null);
        if (
          typeof this.cdp?.buildPeriodicPickerExpression !== 'function' ||
          !this._hasPeriodicPickerFile() ||
          !this._isPeriodicPickerEnabled(cfg)
        ) {
          this.periodicPickerExpr = '';
          return '';
        }
        this.periodicPickerExpr = this.cdp.buildPeriodicPickerExpression(cfg);
        return this.periodicPickerExpr;
      }
      _getPeriodicPickerCleanupExpression() {
        return (
          this.cdp?.PERIODIC_PICKER_REMOVE_EXPRESSION ||
          "(() => ({ ok: true, status: 'off' }))()"
        );
      }
      async _syncPeriodicPickerOnEntry(entry, cfgNow, { expr = null, enabled = null, probe = null, runCleanup = false } = {}) {
        if (!entry || entry.session.closed) return;
        const isEnabled = enabled !== null ? Boolean(enabled) : this._hasPeriodicPickerFile() && this._isPeriodicPickerEnabled(cfgNow);
        if (isEnabled) {
          const activeExpr = expr || this.periodicPickerExpr || this._buildPeriodicPickerExprForConfig(cfgNow);
          if (!activeExpr) return;
          const ppAdd = await entry.session.send('Page.addScriptToEvaluateOnNewDocument', { source: activeExpr });
          if (ppAdd && ppAdd.identifier) entry.periodicPickerScriptId = ppAdd.identifier;
          return;
        }
        const hadBefore = Boolean(entry.periodicPickerScriptId || entry.periodicPickerMounted);
        if (entry.periodicPickerScriptId) {
          await entry.session
            .send('Page.removeScriptToEvaluateOnNewDocument', { identifier: entry.periodicPickerScriptId })
            .catch(() => {});
          entry.periodicPickerScriptId = null;
        }
        if ((runCleanup || hadBefore || probe?.hasPeriodicPicker) && !entry.session.closed) {
          await entry.session.evaluate(this._getPeriodicPickerCleanupExpression()).catch(() => null);
        }
        entry.periodicPickerMounted = false;
      }
    }

    const oldDaemon = new OldInMemoryDaemonSlice(tmpInstallDir, cdp);
    assert.equal(oldDaemon._hasPeriodicPickerFile(), true, 'Leftover picker file must exist in install dir');

    const env = createRuntimeHarness();
    let pickerDestroyed = 0;
    env.sandbox.__agPrismPeriodicPicker = { destroy() { pickerDestroyed++; } };
    env.body.appendChild(new env.MiniEl('div', { id: 'ag-prism-periodic-picker-root' }));

    const sent = [];
    const entry = {
      periodicPickerScriptId: 'ch8-old-doc-script-42',
      periodicPickerMounted: true,
      session: {
        closed: false,
        async send(method, params) {
          sent.push({ method, params });
          return { ok: true };
        },
        async evaluate(expression) {
          return vm.runInContext(expression, env.sandbox);
        },
      },
    };

    // New config has NO periodicModelPicker key at all (same open CDP session)
    await oldDaemon._syncPeriodicPickerOnEntry(entry, { palette: 'obsidian', motionLevel: 'standard' });

    assert.deepEqual(
      sent,
      [{ method: 'Page.removeScriptToEvaluateOnNewDocument', params: { identifier: 'ch8-old-doc-script-42' } }],
      'Old in-memory daemon must issue Page.removeScriptToEvaluateOnNewDocument on the existing open CDP session'
    );
    assert.equal(entry.periodicPickerScriptId, null);
    assert.equal(entry.periodicPickerMounted, false);
    assert.equal(pickerDestroyed, 1, 'Cleanup expression must destroy mounted periodic picker');
    assert.equal(env.doc.getElementById('ag-prism-periodic-picker-root'), null);
  } finally {
    fs.rmSync(tmpInstallDir, { recursive: true, force: true });
  }
});

test('Legacy migration runs the old runtime teardown before shrinking and releasing orphan canvases', () => {
  const seedOrphans = (env, { withLiveInstances }) => {
    const order = [];
    const W = env.sandbox;
    // Main exposes factories and a utility object. The controllers belong to the runtime closure.
    W.__agPrismHomeRippleHost = {
      createHomeRippleController: () => ({ unmount() { order.push('homeRipple:unmount'); } }),
    };
    W.__agPrismConvAura = {
      createConvAuraController: () => ({ unmount() { order.push('convAura:unmount'); } }),
      isConvRunning: () => false,
    };
    W.__agPrismRimCanvas = {
      createPrismRimCanvasController: () => ({ teardown() { order.push('rimCanvas:teardown'); } }),
    };
    W.__agCsRippleCore = { createWaveField() {}, createGlyphField() {}, mountBrandHorizonGlow() {} };
    W.__agPrismPeriodicPickerFactory = { mountPeriodicPicker() {} };
    if (withLiveInstances) {
      const ripple = W.__agPrismHomeRippleHost.createHomeRippleController();
      const aura = W.__agPrismConvAura.createConvAuraController();
      const rim = W.__agPrismRimCanvas.createPrismRimCanvasController();
      W.__agPrism = W.__agClaudeStyle = {
        version: cdp.PLUGIN_VERSION,
        codeHash: 'old-runtime',
        destroy() {
          assert.ok(W.__agPrismRimCanvas && W.__agPrismHomeRippleHost && W.__agPrismConvAura);
          assert.ok(env.doc.querySelector('.ag-cs-ripple-host'), 'orphan cleanup ran before old runtime destroy');
          order.push('runtime:destroy');
          rim.teardown();
          ripple.unmount();
          aura.unmount();
        },
      };
    }
    env.sandbox.__agPeriodicBentoUi = { mountBentoUi() {} };

    for (const attr of cdp.LEGACY_RETIRED_CLEANUP.htmlAttrs) {
      env.html.setAttribute(attr, '1');
    }
    env.html.setAttribute('data-ag-cs-conv-ripple', '1');

    const hostEl = new env.MiniEl('div', {
      'data-ag-cs-conv-ripple': '1',
      'data-ag-cs-conv-ripple-host': '1',
      'data-ag-cs-prism-cv': '1',
    });
    env.body.appendChild(hostEl);

    const makeOrphanCanvas = (cls, glType) => {
      const cv = new env.MiniEl('canvas', cls ? { class: cls } : {});
      cv.width = 640;
      cv.height = 480;
      const state = { widthBeforeRemove: 640, heightBeforeRemove: 480, loseCalls: 0 };
      cv.getContext = (type) => {
        if (glType && type === glType) {
          return {
            getExtension: (ext) =>
              ext === 'WEBGL_lose_context'
                ? { loseContext() {
                    state.loseCalls++;
                    state.sizeAtLoss = [cv.width, cv.height];
                    order.push(glType + ':lose');
                  } }
                : null,
          };
        }
        return null;
      };
      const origRemove = cv.remove.bind(cv);
      cv.remove = () => {
        state.widthBeforeRemove = cv.width;
        state.heightBeforeRemove = cv.height;
        origRemove();
      };
      return { cv, state };
    };

    const glNested = makeOrphanCanvas('', 'webgl2');
    const rippleHost = new env.MiniEl('div', { class: 'ag-cs-ripple-host' });
    rippleHost.appendChild(glNested.cv);

    const glAura = makeOrphanCanvas('', 'webgl');
    const auraHost = new env.MiniEl('div', { class: 'ag-cs-conv-aura-host' });
    auraHost.appendChild(glAura.cv);

    const rim2d = makeOrphanCanvas('ag-cs-prism-rim-cv', null);

    const nodes = [
      new env.MiniEl('style', { id: 'ag-prism-periodic-picker-css' }),
      new env.MiniEl('div', { id: 'ag-prism-periodic-picker-root' }),
      new env.MiniEl('div', { class: 'ag-pp-hold-ring' }),
      new env.MiniEl('span', { class: 'ag-pp-mini-keycap' }),
      new env.MiniEl('div', { class: 'ag-cs-ripple-layer' }),
      rippleHost,
      auraHost,
      rim2d.cv,
    ];
    for (const n of nodes) env.body.appendChild(n);
    return { order, hostEl, glNested, glAura, rim2d };
  };

  const assertOrphansGone = (env, ctx, pathLabel, { withLiveInstances }) => {
    assert.deepEqual(ctx.order, [
      ...(withLiveInstances ? ['runtime:destroy', 'rimCanvas:teardown', 'homeRipple:unmount', 'convAura:unmount'] : []),
      'webgl2:lose', 'webgl:lose',
    ], pathLabel);
    assert.deepEqual(ctx.glNested.state.sizeAtLoss, [0, 0], pathLabel);
    assert.deepEqual(ctx.glAura.state.sizeAtLoss, [0, 0], pathLabel);
    for (const k of cdp.LEGACY_RETIRED_CLEANUP.deleteGlobals) {
      assert.equal(k in env.sandbox, false, `${pathLabel}: must delete global ${k}`);
    }
    for (const attr of cdp.LEGACY_RETIRED_CLEANUP.htmlAttrs) {
      assert.equal(env.html.hasAttribute(attr), false, `${pathLabel}: must remove html attr ${attr}`);
    }
    assert.equal(env.html.hasAttribute('data-ag-cs-conv-ripple'), false, `${pathLabel}: must remove html data-ag-cs-conv-ripple`);
    for (const attr of cdp.LEGACY_RETIRED_CLEANUP.nodeAttrs) {
      assert.equal(ctx.hostEl.hasAttribute(attr), false, `${pathLabel}: must remove host attr ${attr}`);
    }
    assert.equal(ctx.glNested.state.loseCalls, 1, `${pathLabel}: must call WEBGL_lose_context on WebGL2 orphan canvas`);
    assert.equal(ctx.glNested.cv.width, 0, `${pathLabel}: must shrink WebGL2 orphan canvas width to 0`);
    assert.equal(ctx.glNested.cv.height, 0, `${pathLabel}: must shrink WebGL2 orphan canvas height to 0`);
    assert.equal(ctx.glAura.state.loseCalls, 1, `${pathLabel}: must call WEBGL_lose_context on WebGL orphan canvas`);
    assert.equal(ctx.glAura.cv.width, 0, `${pathLabel}: must shrink WebGL orphan canvas width to 0`);
    assert.equal(ctx.glAura.cv.height, 0, `${pathLabel}: must shrink WebGL orphan canvas height to 0`);
    assert.equal(ctx.rim2d.state.widthBeforeRemove, 0, `${pathLabel}: must shrink 2D rim canvas width to 0 BEFORE remove()`);
    assert.equal(ctx.rim2d.state.heightBeforeRemove, 0, `${pathLabel}: must shrink 2D rim canvas height to 0 BEFORE remove()`);
    assert.equal(
      env.doc.querySelectorAll(cdp.LEGACY_RETIRED_CLEANUP.selectors).length,
      0,
      `${pathLabel}: must remove all retired DOM nodes`
    );
  };

  for (const withLiveInstances of [true, false]) {
    const modeTag = withLiveInstances ? 'live-instance' : 'fallback-no-instance';
    // Path 1: REMOVE_EXPRESSION
    {
      const env = createRuntimeHarness();
      const ctx = seedOrphans(env, { withLiveInstances });
      vm.runInContext(cdp.REMOVE_EXPRESSION, env.sandbox);
      assertOrphansGone(env, ctx, `REMOVE_EXPRESSION[${modeTag}]`, { withLiveInstances });
    }

    // Path 2: stripForeign (non-host external page)
    {
      const env = createRuntimeHarness({ href: 'https://example.com/unrelated' });
      const ctx = seedOrphans(env, { withLiveInstances });
      const expr = cdp.buildInjectExpression(cdp.DEFAULT_CONFIG);
      const res = vm.runInContext(expr, env.sandbox);
      assert.equal(res.status, 'skipped-non-host');
      assertOrphansGone(env, ctx, `stripForeign[${modeTag}]`, { withLiveInstances });
    }

    // Path 3: old Ch8 registration cleanup.
    {
      const env = createRuntimeHarness();
      const ctx = seedOrphans(env, { withLiveInstances });
      vm.runInContext(cdp.PERIODIC_PICKER_REMOVE_EXPRESSION, env.sandbox);
      assertOrphansGone(env, ctx, `Ch8 removal[${modeTag}]`, { withLiveInstances });
    }

    // Path 4: accepted host injection cleans the first document before starting its runtime.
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
      const ctx = seedOrphans(env, { withLiveInstances });
      assert.equal(vm.runInContext(expr, env.sandbox).status, 'ok');
      assertOrphansGone(env, ctx, `first inject[${modeTag}]`, { withLiveInstances });
      vm.runInContext(cdp.REMOVE_EXPRESSION, env.sandbox);
    }
  }
});

test('Same-hash refresh probes document state and only migrates when retired markers are present', () => {
  const env = createRuntimeHarness();
  const boot = cdp.buildInjectExpression({
    ...cdp.DEFAULT_CONFIG, mascot: 'off', homeLayout: 'off', telemetryBar: 'off',
    effortSliderModule: 'off', thoughtTranslate: 'off', hostLocalization: 'off',
  });
  assert.equal(vm.runInContext(boot, env.sandbox).status, 'ok');
  const api = env.sandbox.__agPrism;
  const expr = cdp.buildConfigRefreshExpression({ palette: 'warm' });
  assert.doesNotMatch(expr, /WEBGL_lose_context|ag-prism-periodic-picker-root/);
  const queryAll = env.doc.querySelectorAll;
  let cleanupScans = 0;
  env.doc.querySelectorAll = (selector) => {
    if (selector === cdp.LEGACY_RETIRED_CLEANUP.selectors) cleanupScans++;
    return queryAll(selector);
  };
  assert.equal(vm.runInContext(expr, env.sandbox).refreshed, true);
  assert.equal(cleanupScans, 0);

  // A stray node or html attribute can outlive the registration ID and all retired globals.
  const orphan = new env.MiniEl('div', { class: 'ag-cs-ripple-host' });
  env.body.appendChild(orphan);
  assert.equal(vm.runInContext(expr, env.sandbox).refreshed, true);
  assert.equal(cleanupScans, 1);
  assert.equal(orphan.isConnected, false);
  env.html.setAttribute('data-ag-pp-open', '1');
  assert.equal(vm.runInContext(expr, env.sandbox).refreshed, true);
  assert.equal(cleanupScans, 2);
  assert.equal(env.html.hasAttribute('data-ag-pp-open'), false);
  assert.equal(env.sandbox.__agPrism, api);
  assert.equal(vm.runInContext(expr, env.sandbox).refreshed, true);
  assert.equal(cleanupScans, 2);
  vm.runInContext(cdp.REMOVE_EXPRESSION, env.sandbox);
  assert.equal(env.doc.__agPrismRetiredCleanup, undefined);
});

test('Config refresh budgets cover a small fixture and full config with the largest locale slice and ack', () => {
  const small = Buffer.byteLength(cdp.buildConfigRefreshExpression({ palette: 'warm' }), 'utf8');
  assert.ok(small < 4_096, `Small config refresh exceeds budget: ${small} B`);

  const originalLocale = process.env.LC_ALL;
  let largest = 0;
  try {
    for (const locale of ['zh-CN', 'zh-TW', 'en', 'ja', 'ko', 'es', 'fr', 'de']) {
      process.env.LC_ALL = locale;
      for (const language of [locale, 'auto']) {
        const full = cdp.buildConfigRefreshExpression(
          { ...cdp.DEFAULT_CONFIG, language }, { __ackEpoch: Number.MAX_SAFE_INTEGER },
        );
        largest = Math.max(largest, Buffer.byteLength(full, 'utf8'));
      }
    }
  } finally {
    if (originalLocale === undefined) delete process.env.LC_ALL;
    else process.env.LC_ALL = originalLocale;
  }
  // Measured 6,234 B for auto with ja and the en fallback.
  // Keep 6,600 B as the Batch 1 ratchet; raise it deliberately when later batches add config keys or locale entries.
  assert.ok(largest < 6_600, `Full config refresh exceeds budget: ${largest} B`);
});

test('ui-runtime pointermove respects real document.hasFocus(), hidden, drag, 2500ms throttle; blurred pointermove clears the UI pause while the rig stays dozing; pointerleave unbinds symmetrically', () => {
  // Part A: Spy rig verifies the shared power sync, activity guard and throttle.
  const env = createRuntimeHarness({ hasFocus: false });
  const mascotEvents = [];
  let syncPowerCalls = 0;
  env.sandbox.__agDualMascotRig = {
    mountDualMascotStage: () => ({
      update() {},
      setState() {},
      syncPowerState() { syncPowerCalls++; },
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

  // Trigger blur debounce (>1200ms) -> BLUR_ATTR becomes '1'
  for (const fn of env.winListeners.get('blur') || []) fn({});
  env.advanceNow(1300);
  assert.equal(env.html.getAttribute('data-ag-cs-win-blur'), '1', 'Window blur >1200ms must stamp data-ag-cs-win-blur="1"');

  // 1) Sustained blur: pointermove wakes the UI and suppresses mascot activity.
  mascotEvents.length = 0;
  syncPowerCalls = 0;
  env.advanceNow(3000);
  firePointerMove(120, 240);
  firePointerMove(128, 248);
  assert.equal(env.html.getAttribute('data-ag-cs-win-blur'), null, 'Blurred pointermove must clear data-ag-cs-win-blur');
  assert.equal(syncPowerCalls, 1, 'Shared power state changed once');
  assert.equal(mascotEvents.filter((e) => e.type === 'activity').length, 0, 'Sustained blur must not dispatch mascot activity');

  // 2) Document hidden: even if focused, hidden must NOT wake mascot
  env.doc.hidden = true;
  env.advanceNow(3000);
  env.setFocused(true);
  syncPowerCalls = 0;
  firePointerMove(180, 260);
  assert.equal(env.html.getAttribute('data-ag-cs-win-blur'), '1');
  assert.equal(syncPowerCalls, 0, 'Hidden pointermove must NOT call msRig.syncPowerState()');
  assert.equal(mascotEvents.filter((e) => e.type === 'activity').length, 0, 'Hidden document must not dispatch mascot activity');

  // 3) Focus restored & visible: clears BLUR_ATTR, syncs power state, wakes mascot once, throttles within 2500ms, wakes again after >= 2500ms
  env.doc.hidden = false;
  env.setFocused(true);
  for (const fn of env.winListeners.get('focus') || []) fn({});
  assert.equal(env.html.getAttribute('data-ag-cs-win-blur'), null, 'Focus event must clear data-ag-cs-win-blur');
  assert.equal(syncPowerCalls, 1, 'Focus event must invoke msRig.syncPowerState() to resume heartbeat');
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

  // Part B: Real dual-mascot-rig mounted via ui-runtime stays dozing at 0fps across blurred pointermoves and resumes 100ms on focus
  const rig = require(path.join(ROOT, 'dual-mascot-rig.js'));
  const realEnv = createRuntimeHarness({ hasFocus: true });
  realEnv.doc.defaultView = realEnv.sandbox;
  let mountedStage = null;
  let mountedHostEl = null;
  realEnv.sandbox.__agDualMascotRig = {
    mountDualMascotStage: (hostEl, initState) => {
      mountedHostEl = hostEl;
      mountedStage = rig.mountDualMascotStage(hostEl, { ...initState, reducedMotion: false, miniPileEnabled: false });
      return mountedStage;
    },
  };
  const rp = realEnv.makePane('pane-real-rig', 'Gemini 4 Neon (High)');
  realEnv.body.appendChild(rp.tilingPane);
  vm.runInContext(expr, realEnv.sandbox);
  assert.ok(mountedStage && mountedHostEl, 'Real dual-mascot-rig must mount inside ui-runtime');
  try {
    mountedStage.triggerDemo('doze');
    assert.equal(mountedStage.getLayoutSnapshot().dozing, true, 'Mascot enters dozing state');

    // Blur window -> after 1200ms BLUR_ATTR='1' and timerIntervalMs===0
    realEnv.setFocused(false);
    for (const fn of realEnv.winListeners.get('blur') || []) fn({});
    realEnv.advanceNow(1300);
    assert.equal(realEnv.html.getAttribute('data-ag-cs-win-blur'), '1');
    assert.equal(mountedStage.getLayoutSnapshot().perf.timerIntervalMs, 0, 'Blurred mascot must pause heartbeat to 0fps');
    assert.equal(mountedStage.getLayoutSnapshot().dozing, true);

    // Move mouse over blurred window & directly hover the mascot host -> UI blur clears, rig stays dozing at 0fps
    for (let i = 0; i < 5; i++) {
      realEnv.advanceNow(500);
      for (const fn of realEnv.winListeners.get('pointermove') || []) fn({ clientX: 100 + i * 20, clientY: 150 });
    }
    mountedHostEl.dispatch('pointerenter', { clientX: 180, clientY: 150 });
    mountedHostEl.dispatch('pointermove', { clientX: 184, clientY: 150 });
    const stillBlurSnap = mountedStage.getLayoutSnapshot();
    assert.equal(realEnv.html.getAttribute('data-ag-cs-win-blur'), null, 'Blurred pointermove must clear the sidebar animation pause');
    assert.equal(stillBlurSnap.dozing, true, 'Blurred pointermove and hover must NOT wake dozing mascot');
    assert.equal(stillBlurSnap.perf.timerIntervalMs, 0, 'Blurred pointermove and hover must NOT restore mascot heartbeat');
    assert.equal(stillBlurSnap.perf.timerPaused, true);

    realEnv.doc.hidden = true;
    realEnv.advanceNow(1300);
    for (const fn of realEnv.winListeners.get('pointermove') || []) fn({ clientX: 10, clientY: 20 });
    assert.equal(realEnv.html.getAttribute('data-ag-cs-win-blur'), '1');
    assert.equal(mountedStage.getLayoutSnapshot().dozing, true);
    assert.equal(mountedStage.getLayoutSnapshot().perf.timerIntervalMs, 0);
    realEnv.doc.hidden = false;

    // Restore window focus -> clears BLUR_ATTR, exits dozing, restores 100ms heartbeat
    realEnv.setFocused(true);
    for (const fn of realEnv.winListeners.get('focus') || []) fn({});
    const focusedSnap = mountedStage.getLayoutSnapshot();
    assert.equal(realEnv.html.getAttribute('data-ag-cs-win-blur'), null);
    assert.equal(focusedSnap.dozing, false, 'Window focus must wake dozing mascot');
    assert.equal(focusedSnap.perf.timerIntervalMs, 100, 'Window focus must restore 100ms heartbeat');
    assert.equal(focusedSnap.perf.timerPaused, false);
  } finally {
    realEnv.sandbox.__agPrism.destroy();
  }
});

function createRealRigFocusEnv({ withHasFocus = true, initialFocused = true } = {}) {
  let focused = initialFocused;
  const winListeners = new Map();
  const docListeners = new Map();
  const htmlAttrs = new Map();
  let moCb = null;

  const mockHtml = {
    getAttribute: (k) => (htmlAttrs.has(k) ? htmlAttrs.get(k) : null),
    hasAttribute: (k) => htmlAttrs.has(k),
    setAttribute(k, v) {
      htmlAttrs.set(k, String(v));
      if (moCb) moCb([{ type: 'attributes', attributeName: k }]);
    },
    removeAttribute(k) {
      htmlAttrs.delete(k);
      if (moCb) moCb([{ type: 'attributes', attributeName: k }]);
    },
  };

  const mockWin = {
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: false }),
    MutationObserver: class {
      constructor(cb) { moCb = cb; }
      observe() {}
      disconnect() { moCb = null; }
    },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { winListeners.get(type)?.delete(fn); },
    dispatch(type, evt = {}) {
      for (const fn of [...(winListeners.get(type) || [])]) fn({ type, ...evt });
    },
  };

  const makeCtx = () => ({
    imageSmoothingEnabled: false,
    fillStyle: '',
    save() {}, restore() {}, setTransform() {}, clearRect() {},
    beginPath() {}, rect() {}, clip() {}, translate() {}, scale() {}, rotate() {},
    fillRect() {}, drawImage() {},
  });

  const makeEl = (tag, docRef) => {
    const attrs = new Map();
    const listeners = new Map();
    const children = [];
    const el = {
      tagName: String(tag).toUpperCase(),
      ownerDocument: docRef,
      parentNode: null,
      isConnected: true,
      clientWidth: 720,
      width: 96,
      height: 84,
      className: '',
      dataset: {},
      style: { display: '', zIndex: '', transform: '', transition: '', cursor: '', pointerEvents: '' },
      children,
      get firstChild() { return children[0] || null; },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      hasAttribute(k) { return attrs.has(k); },
      removeAttribute(k) { attrs.delete(k); },
      appendChild(c) { c.parentNode = el; children.push(c); return c; },
      removeChild(c) { const i = children.indexOf(c); if (i >= 0) children.splice(i, 1); return c; },
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 720, bottom: 84, width: 720, height: 84 }),
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
      dispatch(type, evt = {}) {
        for (const fn of [...(listeners.get(type) || [])]) fn({ type, ...evt });
      },
      getContext: (kind) => (kind === '2d' ? makeCtx() : null),
    };
    return el;
  };

  const mockDoc = {
    hidden: false,
    documentElement: mockHtml,
    defaultView: mockWin,
    createElement(tag) { return makeEl(tag, mockDoc); },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { docListeners.get(type)?.delete(fn); },
    dispatch(type, evt = {}) {
      for (const fn of [...(docListeners.get(type) || [])]) fn({ type, ...evt });
    },
  };
  if (withHasFocus) {
    mockDoc.hasFocus = () => focused;
  }

  const rig = require(path.join(ROOT, 'dual-mascot-rig.js'));
  const hostEl = mockDoc.createElement('div');
  const stage = rig.mountDualMascotStage(hostEl, {
    camp: 'gemini',
    streaming: false,
    miniPileEnabled: false,
    reducedMotion: false,
  });

  return {
    stage,
    hostEl,
    mockDoc,
    mockHtml,
    mockWin,
    setFocused: (v) => { focused = Boolean(v); },
  };
}

test('dual-mascot-rig focus latch wb reconciles across missing focus events, no-hasFocus fallback, focus/blur-attr race, initial unfocused mount + visibilitychange, and stays dozing on unfocused hover', () => {
  // 1) Real focus restored (doc.hasFocus() === true) WITHOUT window.focus event:
  //    syncPowerState, MutationObserver blur-attr removal, and host hover/markActivity must all clear wb and wake mascot.
  {
    const env = createRealRigFocusEnv({ withHasFocus: true, initialFocused: true });
    try {
      // 1a) syncPowerState path (e.g. clearWinBlur -> syncPowerState)
      env.stage.triggerDemo('doze');
      env.setFocused(false);
      env.mockWin.dispatch('blur');
      env.mockHtml.setAttribute('data-ag-cs-win-blur', '1');
      assert.equal(env.stage.getLayoutSnapshot().dozing, true);
      assert.equal(env.stage.getLayoutSnapshot().perf.timerIntervalMs, 0);

      env.setFocused(true); // no window.focus dispatched
      env.stage.syncPowerState();
      let snap = env.stage.getLayoutSnapshot();
      assert.equal(snap.dozing, false, 'syncPowerState must reset wb and wake mascot when doc.hasFocus() is true');
      assert.equal(snap.perf.timerIntervalMs, 100);
      assert.equal(snap.perf.timerPaused, false);

      // 1b) MutationObserver removal of data-ag-cs-win-blur path
      env.stage.triggerDemo('doze');
      env.setFocused(false);
      env.mockWin.dispatch('blur');
      env.mockHtml.setAttribute('data-ag-cs-win-blur', '1');
      assert.equal(env.stage.getLayoutSnapshot().perf.timerIntervalMs, 0);

      env.setFocused(true); // no window.focus dispatched
      env.mockHtml.removeAttribute('data-ag-cs-win-blur');
      snap = env.stage.getLayoutSnapshot();
      assert.equal(snap.dozing, false, 'MutationObserver blur-attr removal must reset wb when doc.hasFocus() is true');
      assert.equal(snap.perf.timerIntervalMs, 100);
      assert.equal(snap.perf.timerPaused, false);

      // 1c) markActivity / onApproach path (host pointerenter)
      env.stage.triggerDemo('doze');
      env.setFocused(false);
      env.mockWin.dispatch('blur');
      assert.equal(env.stage.getLayoutSnapshot().perf.timerIntervalMs, 0);

      env.setFocused(true); // no window.focus dispatched
      env.hostEl.dispatch('pointerenter');
      snap = env.stage.getLayoutSnapshot();
      assert.equal(snap.dozing, false, 'onApproach / markActivity must reset wb when doc.hasFocus() is true');
      assert.equal(snap.perf.timerIntervalMs, 100);
      assert.equal(snap.perf.timerPaused, false);
    } finally {
      env.stage.dispose();
    }
  }

  // 2) Environment without doc.hasFocus: falls back to !isAttrB() so onWBlur does not permanently trap the mascot
  {
    const env = createRealRigFocusEnv({ withHasFocus: false });
    try {
      assert.equal(env.mockDoc.hasFocus, undefined);
      assert.equal(env.stage.getLayoutSnapshot().perf.timerIntervalMs, 100);

      env.stage.triggerDemo('doze');
      env.mockWin.dispatch('blur');
      env.mockHtml.setAttribute('data-ag-cs-win-blur', '1');
      assert.equal(env.stage.getLayoutSnapshot().dozing, true);
      assert.equal(env.stage.getLayoutSnapshot().perf.timerIntervalMs, 0);

      // While blur attr is still present, hover/syncPowerState must stay dozing at 0Hz
      env.hostEl.dispatch('pointerenter');
      env.stage.syncPowerState();
      assert.equal(env.stage.getLayoutSnapshot().dozing, true);
      assert.equal(env.stage.getLayoutSnapshot().perf.timerIntervalMs, 0);

      // Removing blur attr without window.focus must reset wb and wake mascot
      env.mockHtml.removeAttribute('data-ag-cs-win-blur');
      let snap = env.stage.getLayoutSnapshot();
      assert.equal(snap.dozing, false, 'No-hasFocus fallback must reset wb when blur attr is removed');
      assert.equal(snap.perf.timerIntervalMs, 100);
      assert.equal(snap.perf.timerPaused, false);

      // After onWBlur with no blur attr set, markActivity / onApproach also clears wb
      env.stage.triggerDemo('doze');
      env.mockWin.dispatch('blur');
      assert.equal(env.stage.getLayoutSnapshot().perf.timerIntervalMs, 0);
      env.hostEl.dispatch('pointermove');
      snap = env.stage.getLayoutSnapshot();
      assert.equal(snap.dozing, false, 'No-hasFocus markActivity must reset wb when blur attr is absent');
      assert.equal(snap.perf.timerIntervalMs, 100);
      assert.equal(snap.perf.timerPaused, false);
    } finally {
      env.stage.dispose();
    }
  }

  // 3) Race: native focus fired (and doc.hasFocus() === true) while data-ag-cs-win-blur="1" has not cleared yet
  {
    const env = createRealRigFocusEnv({ withHasFocus: true, initialFocused: true });
    try {
      env.stage.triggerDemo('doze');
      env.setFocused(false);
      env.mockWin.dispatch('blur');
      env.mockHtml.setAttribute('data-ag-cs-win-blur', '1');
      assert.equal(env.stage.getLayoutSnapshot().dozing, true);
      assert.equal(env.stage.getLayoutSnapshot().perf.timerIntervalMs, 0);

      // Native focus arrives before ui-runtime clears data-ag-cs-win-blur
      env.setFocused(true);
      env.mockWin.dispatch('focus');
      assert.equal(env.mockHtml.getAttribute('data-ag-cs-win-blur'), '1');
      const snap = env.stage.getLayoutSnapshot();
      assert.equal(snap.dozing, false, 'Native focus with doc.hasFocus()===true must wake mascot even if blur attr is still set');
      assert.equal(snap.perf.timerIntervalMs, 100);
      assert.equal(snap.perf.timerPaused, false);
    } finally {
      env.stage.dispose();
    }
  }

  // 4) Initial mount while already unfocused (!doc.hasFocus()) + visibilitychange delegates to syncPwr()
  {
    const env = createRealRigFocusEnv({ withHasFocus: true, initialFocused: false });
    try {
      // Initial wb must be true from !doc.hasFocus() even without window.blur or blur attr
      let snap = env.stage.getLayoutSnapshot();
      assert.equal(snap.perf.timerIntervalMs, 0, 'Unfocused initial mount must start paused at 0Hz');
      assert.equal(snap.perf.timerPaused, true);

      env.stage.triggerDemo('doze');
      env.mockDoc.hidden = true;
      env.mockDoc.dispatch('visibilitychange');
      assert.equal(env.stage.getLayoutSnapshot().perf.timerIntervalMs, 0);

      // Document becomes visible while still unfocused -> stays dozing at 0Hz
      env.mockDoc.hidden = false;
      env.mockDoc.dispatch('visibilitychange');
      snap = env.stage.getLayoutSnapshot();
      assert.equal(snap.dozing, true, 'Visible transition while still unfocused must stay dozing');
      assert.equal(snap.perf.timerIntervalMs, 0);
      assert.equal(snap.perf.timerPaused, true);

      // Document regains real focus without window.focus and transitions hidden -> visible -> wakes via syncPwr()
      env.mockDoc.hidden = true;
      env.mockDoc.dispatch('visibilitychange');
      env.setFocused(true);
      env.mockDoc.hidden = false;
      env.mockDoc.dispatch('visibilitychange');
      snap = env.stage.getLayoutSnapshot();
      assert.equal(snap.dozing, false, 'visibilitychange to visible with doc.hasFocus()===true must clear wb and wake mascot');
      assert.equal(snap.perf.timerIntervalMs, 100);
      assert.equal(snap.perf.timerPaused, false);
    } finally {
      env.stage.dispose();
    }
  }

  // 5) Regression: unfocused hover on mascot host keeps mascot dozing at 0Hz even after blur attr clears
  {
    const env = createRealRigFocusEnv({ withHasFocus: true, initialFocused: true });
    try {
      env.stage.triggerDemo('doze');
      env.setFocused(false);
      env.mockWin.dispatch('blur');
      env.mockHtml.setAttribute('data-ag-cs-win-blur', '1');
      assert.equal(env.stage.getLayoutSnapshot().dozing, true);
      assert.equal(env.stage.getLayoutSnapshot().perf.timerIntervalMs, 0);

      // Shared UI clears blur attr on pointermove, and pointer hovers mascot stage directly
      env.mockHtml.removeAttribute('data-ag-cs-win-blur');
      env.hostEl.dispatch('pointerenter');
      env.hostEl.dispatch('pointermove');
      env.stage.notify('activity');

      const snap = env.stage.getLayoutSnapshot();
      assert.equal(env.mockHtml.getAttribute('data-ag-cs-win-blur'), null);
      assert.equal(snap.dozing, true, 'Hovering mascot in an unfocused window must keep mascot dozing');
      assert.equal(snap.perf.timerIntervalMs, 0, 'Hovering mascot in an unfocused window must not resume heartbeat');
      assert.equal(snap.perf.timerPaused, true);
    } finally {
      env.stage.dispose();
    }
  }

  // 6) Regression: child iframe focus triggers window.blur while doc.hasFocus() remains true -> must NOT latch wb=true or pause heartbeat
  {
    const env = createRealRigFocusEnv({ withHasFocus: true, initialFocused: true });
    try {
      assert.equal(env.stage.getLayoutSnapshot().perf.timerIntervalMs, 100);
      env.setFocused(true);
      env.mockWin.dispatch('blur');
      const snap = env.stage.getLayoutSnapshot();
      assert.equal(snap.dozing, false, 'window.blur while doc.hasFocus()===true (child iframe focus) must not doze');
      assert.equal(snap.perf.timerIntervalMs, 100, 'window.blur while doc.hasFocus()===true must keep heartbeat running');
      assert.equal(snap.perf.timerPaused, false, 'window.blur while doc.hasFocus()===true must not pause timer');
    } finally {
      env.stage.dispose();
    }
  }
});

test('stream-choreography emits streamDone({ error: true }) for legacy error selectors and reused banners without stale pollution, while ignoring hidden/subagent errors', () => {
  const env = createRuntimeHarness();
  const events = [];
  const observedErrors = new Map();
  const queuedErrorRecords = [];
  let observeCalls = 0;
  let disconnectCalls = 0;
  env.sandbox.MutationObserver = class {
    observe(node, options) { observeCalls++; observedErrors.set(node, options); }
    disconnect() { disconnectCalls++; observedErrors.clear(); queuedErrorRecords.length = 0; }
    takeRecords() { return queuedErrorRecords.splice(0); }
  };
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

  // 3) Reused error banner lifecycle:
  //    Fail #1 -> banner stays visible (next normal run must emit complete, not error!)
  //    -> banner hidden -> normal run emits complete -> SAME banner shown again -> Fail #2 emits streamDone({ error: true })!
  const reusedBanner = new env.MiniEl('div', { 'data-testid': 'agent-error-banner' }, 'Rate limit');
  reusedBanner.hidden = true;
  conv.appendChild(reusedBanner);

  // Run A: Fail #1
  events.length = 0;
  running = true;
  ctl.syncHeroCCaustics([]);
  reusedBanner.hidden = false;
  env.advanceNow(1000);
  running = false;
  ctl.syncHeroCCaustics([]);
  assert.ok(events.some((e) => e.type === 'streamDone' && e.payload?.error === true), 'First failure on reused banner must emit streamDone(error:true)');

  // Run B: Stale visible banner untouched -> normal completion must emit complete (no historical error pollution)
  events.length = 0;
  running = true;
  ctl.syncHeroCCaustics([]);
  env.advanceNow(1000);
  running = false;
  ctl.syncHeroCCaustics([]);
  assert.equal(events.some((e) => e.type === 'streamDone' && e.payload?.error === true), false, 'Unchanged historical banner must NOT pollute subsequent normal run');
  assert.ok(events.some((e) => e.type === 'complete'), 'Subsequent normal run with stale visible banner must emit complete');

  // Run C: Banner hidden/cleared -> normal run emits complete
  reusedBanner.hidden = true;
  events.length = 0;
  running = true;
  ctl.syncHeroCCaustics([]);
  env.advanceNow(1000);
  running = false;
  ctl.syncHeroCCaustics([]);
  assert.equal(events.some((e) => e.type === 'streamDone' && e.payload?.error === true), false);
  assert.ok(events.some((e) => e.type === 'complete'), 'Normal run after clearing banner must emit complete');

  // Run D: SAME reused banner shown again -> Fail #2 MUST emit streamDone({ error: true })!
  events.length = 0;
  running = true;
  ctl.syncHeroCCaustics([]);
  reusedBanner.hidden = false;
  env.advanceNow(1000);
  running = false;
  ctl.syncHeroCCaustics([]);
  assert.ok(events.some((e) => e.type === 'streamDone' && e.payload?.error === true), 'Second failure reusing same banner DOM node must emit streamDone(error:true)');

  // Run E: The same banner hides and reappears between syncs in one mutation batch.
  events.length = 0;
  running = true;
  ctl.syncHeroCCaustics([]); // starts while banner still visible
  assert.equal(observedErrors.get(reusedBanner)?.attributeOldValue, true);
  for (const hide of [true, false]) {
    queuedErrorRecords.push({
      type: 'attributes', target: reusedBanner, attributeName: 'hidden',
      oldValue: reusedBanner.getAttribute('hidden'),
    });
    if (hide) reusedBanner.setAttribute('hidden', '');
    else reusedBanner.removeAttribute('hidden');
  }
  env.advanceNow(1000);
  running = false;
  ctl.syncHeroCCaustics([]);
  assert.ok(events.some((e) => e.type === 'streamDone' && e.payload?.error === true), 'Mid-run clear followed by re-show on reused banner must emit streamDone(error:true)');
  // Run F: A replacement banner was already visible at the first running sync.
  events.length = 0;
  running = true;
  reusedBanner.remove();
  const replacement = new env.MiniEl('div', { 'data-testid': 'agent-error-banner' }, 'Rate limit');
  conv.appendChild(replacement);
  ctl.syncHeroCCaustics([]);
  running = false;
  ctl.syncHeroCCaustics([]);
  assert.ok(events.some((e) => e.type === 'streamDone' && e.payload?.error === true), 'First running sync must preserve the idle baseline');

  // Run G: A still-visible banner reports a different error.
  events.length = 0;
  running = true;
  ctl.syncHeroCCaustics([]);
  replacement.textContent = 'Connection lost';
  running = false;
  ctl.syncHeroCCaustics([]);
  assert.ok(events.some((e) => e.type === 'streamDone' && e.payload?.error === true));
  replacement.remove();

  // 4) Hidden pane error must NOT trigger error:true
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

  conv.hidden = false;
  hiddenPaneErr.hidden = false;
  ctl.syncHeroCCaustics([]);
  assert.ok(observedErrors.size > 0);

  // 5) Idle syncs with unchanged historical error banners skip disconnect and re-observe
  const obsBeforeIdle = observeCalls;
  const discBeforeIdle = disconnectCalls;
  ctl.syncHeroCCaustics([]);
  ctl.syncHeroCCaustics([]);
  assert.equal(disconnectCalls, discBeforeIdle, 'Unchanged idle historical banners must skip errorObserver.disconnect()');
  assert.equal(observeCalls, obsBeforeIdle, 'Unchanged idle historical banners must skip errorObserver.observe()');
  hiddenPaneErr.remove();
  ctl.syncHeroCCaustics([]);
  assert.equal(observedErrors.size, 0, 'Removing all banners must disconnect errorObserver');

  // 6) visibility: collapse is treated as invisible by isVisibleErrNode (symmetric with wasHidden)
  events.length = 0;
  const collapsedErr = new env.MiniEl('div', { 'data-testid': 'agent-error-banner' }, 'Collapsed error');
  collapsedErr.style.visibility = 'collapse';
  conv.appendChild(collapsedErr);
  running = true;
  ctl.syncHeroCCaustics([]);
  env.advanceNow(1000);
  running = false;
  ctl.syncHeroCCaustics([]);
  assert.equal(
    events.some((e) => e.type === 'streamDone' && e.payload?.error === true),
    false,
    'visibility:collapse error banner must be treated as invisible'
  );

  // Uncollapsing the banner during a run triggers streamDone({ error: true })
  events.length = 0;
  running = true;
  ctl.syncHeroCCaustics([]);
  collapsedErr.style.visibility = '';
  env.advanceNow(1000);
  running = false;
  ctl.syncHeroCCaustics([]);
  assert.ok(
    events.some((e) => e.type === 'streamDone' && e.payload?.error === true),
    'Revealing a previously visibility:collapse banner must emit streamDone({ error: true })'
  );
  assert.ok(observedErrors.size > 0);
  ctl.clearTransientTimers();
  assert.equal(observedErrors.size, 0, 'Teardown must release the error observer targets');

  // 7) Idle hidden-add / hidden-remove records between two idle syncs (unchanged signature) must be drained by snapshotIdleErrors so the next clean run emits complete
  {
    events.length = 0;
    const idleBanner = new env.MiniEl('div', { 'data-testid': 'agent-error-banner' }, 'Stale rate limit');
    conv.appendChild(idleBanner);
    running = false;
    ctl.syncHeroCCaustics([]); // idle sync #1: establishes baseline + observes idleBanner
    assert.ok(observedErrors.has(idleBanner));

    // Between idle sync #1 and idle sync #2, enqueue hidden-add and hidden-remove records while final signature stays identical
    queuedErrorRecords.push(
      { type: 'attributes', target: idleBanner, attributeName: 'hidden', oldValue: null },
      { type: 'attributes', target: idleBanner, attributeName: 'hidden', oldValue: '' }
    );
    ctl.syncHeroCCaustics([]); // idle sync #2: takeRecords + trackErrorEdges must drain & rebuild clean baseline

    running = true;
    ctl.syncHeroCCaustics([]);
    env.advanceNow(1000);
    running = false;
    ctl.syncHeroCCaustics([]);
    assert.equal(
      events.some((e) => e.type === 'streamDone' && e.payload?.error === true),
      false,
      'Idle hidden-add/remove records drained before a clean run must NOT cause streamDone({ error: true })'
    );
    assert.ok(
      events.some((e) => e.type === 'complete'),
      'Clean run after idle hidden-add/remove records must emit complete'
    );
    idleBanner.remove();
    ctl.clearTransientTimers();
  }

  // 8) Mid-run controller mount (hot re-inject / upgrade) with an already-visible historical banner must snapshot baseline on first running sync and emit complete
  {
    const midEnv = createRuntimeHarness();
    const midEvents = [];
    midEnv.sandbox.MutationObserver = class {
      observe() {}
      disconnect() {}
      takeRecords() { return []; }
    };
    let midRunning = true;
    vm.runInContext(scSrc, midEnv.sandbox);
    const midCtl = midEnv.sandbox.__agPrismStreamChoreography.createStreamChoreographyController({
      motionEngine: null,
      isDestroyed: () => false,
      isMotionStandardOrUltra: () => true,
      isMotionUltra: () => true,
      isConvRunning: () => midRunning,
      isThoughtIsolatedNode: () => false,
      isThoughtMutationRecord: () => false,
      setAttrIfChanged: (el, k, v) => el?.setAttribute?.(k, v),
      runGuardedMut: (fn) => fn(),
      applySingleHostIcon: () => {},
      notifyMascot: (type, payload) => midEvents.push({ type, payload }),
    });
    const midConv = new midEnv.MiniEl('div', { 'data-testid': 'conversation-view' });
    const histBanner = new midEnv.MiniEl('div', { 'data-testid': 'agent-error-banner' }, 'Previous turn error');
    midConv.appendChild(histBanner);
    midEnv.body.appendChild(midConv);

    // First sync ever happens mid-run (no prior idle sync)
    midCtl.syncHeroCCaustics([]);
    midEnv.advanceNow(1000);
    midRunning = false;
    midCtl.syncHeroCCaustics([]);
    assert.equal(
      midEvents.some((e) => e.type === 'streamDone' && e.payload?.error === true),
      false,
      'Mid-run mount with pre-existing visible historical banner must NOT emit streamDone({ error: true })'
    );
    assert.ok(
      midEvents.some((e) => e.type === 'complete'),
      'Mid-run mount with pre-existing visible historical banner must emit complete on normal finish'
    );

    // After teardown (clearTransientTimers), baselineReady resets so a subsequent mid-run sync also snapshots safely
    midEvents.length = 0;
    midCtl.clearTransientTimers();
    midRunning = true;
    midCtl.syncHeroCCaustics([]);
    midEnv.advanceNow(1000);
    midRunning = false;
    midCtl.syncHeroCCaustics([]);
    assert.equal(
      midEvents.some((e) => e.type === 'streamDone' && e.payload?.error === true),
      false,
      'Post-teardown mid-run sync must reset baselineReady and snapshot historical banner'
    );
    assert.ok(midEvents.some((e) => e.type === 'complete'));
    midCtl.clearTransientTimers();
  }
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
