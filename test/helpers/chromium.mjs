import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

export function shouldRequireBrowser(env = process.env) {
  const ci = String(env?.CI ?? '').trim();
  const ciTruthy = ci.length > 0 && !/^(0|false)$/i.test(ci);
  return ciTruthy || String(env?.PRISM_REQUIRE_BROWSER ?? '').trim() === '1';
}

export function findChromiumBinary({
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

export function toRgb(cssColor) {
  const rgbM = String(cssColor || '').match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgbM) return [Math.round(Number(rgbM[1])), Math.round(Number(rgbM[2])), Math.round(Number(rgbM[3]))];
  const srgbM = String(cssColor || '').match(/color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/i);
  if (srgbM) return [Math.round(Number(srgbM[1]) * 255), Math.round(Number(srgbM[2]) * 255), Math.round(Number(srgbM[3]) * 255)];
  throw new Error(`Unrecognized computed color format: ${cssColor}`);
}

export function toAlpha(cssColor) {
  const rgbaM = String(cssColor || '').match(/rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)/i);
  if (rgbaM) return Number(rgbaM[1]);
  const srgbM = String(cssColor || '').match(/color\(\s*srgb\s+[\d.]+\s+[\d.]+\s+[\d.]+\s*\/\s*([\d.]+)\s*\)/i);
  if (srgbM) return Number(srgbM[1]);
  if (/^rgb\(/i.test(String(cssColor || '').trim()) || /^color\(\s*srgb\s+[\d.]+\s+[\d.]+\s+[\d.]+\s*\)$/i.test(String(cssColor || '').trim())) {
    return 1;
  }
  return NaN;
}

export const DISABLE_TRANSITIONS_ATTR = 'data-ag-test-disable-transitions';

export const DISABLE_TRANSITIONS_CSS =
  '*,*::before,*::after,' +
  '*:not(#__ag_nt0):not(#__ag_nt1):not(#__ag_nt2),' +
  '*:not(#__ag_nt0):not(#__ag_nt1):not(#__ag_nt2)::before,' +
  '*:not(#__ag_nt0):not(#__ag_nt1):not(#__ag_nt2)::after{' +
  'transition:none!important;' +
  'transition-duration:0s!important;' +
  'transition-delay:0s!important;' +
  'animation:none!important;' +
  'animation-duration:0s!important;' +
  'animation-delay:0s!important;' +
  '}';

export const DISABLE_TRANSITIONS_SHADOW_CSS =
  ':host,:host::before,:host::after,' +
  ':host(:not(#__ag_nt0):not(#__ag_nt1):not(#__ag_nt2)),' +
  ':host(:not(#__ag_nt0):not(#__ag_nt1):not(#__ag_nt2))::before,' +
  ':host(:not(#__ag_nt0):not(#__ag_nt1):not(#__ag_nt2))::after{' +
  'transition:none!important;' +
  'transition-duration:0s!important;' +
  'transition-delay:0s!important;' +
  'animation:none!important;' +
  'animation-duration:0s!important;' +
  'animation-delay:0s!important;' +
  '}' +
  DISABLE_TRANSITIONS_CSS;

export function buildDisableTransitionsHelper(fnName = 'disableTransitions') {
  return `const ${fnName} = (...roots) => {
    const ATTR = ${JSON.stringify(DISABLE_TRANSITIONS_ATTR)};
    const DOC_CSS = ${JSON.stringify(DISABLE_TRANSITIONS_CSS)};
    const SHADOW_CSS = ${JSON.stringify(DISABLE_TRANSITIONS_SHADOW_CSS)};
    const targets = new Set();
    const visit = (root) => {
      if (!root) return;
      if (root.nodeType === 9) {
        targets.add(root);
        for (const el of root.querySelectorAll ? root.querySelectorAll('*') : []) {
          if (el.shadowRoot) visit(el.shadowRoot);
        }
        return;
      }
      if (typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot) {
        targets.add(root);
        for (const el of root.querySelectorAll ? root.querySelectorAll('*') : []) {
          if (el.shadowRoot) visit(el.shadowRoot);
        }
        return;
      }
      if (root.shadowRoot) {
        visit(root.shadowRoot);
        return;
      }
      if (root.ownerDocument) targets.add(root.ownerDocument);
    };
    if (roots.length === 0) visit(document);
    else for (const r of roots) visit(r);
    const created = [];
    for (const root of targets) {
      const isShadow = typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot;
      const container = isShadow ? root : (root.head || root.documentElement);
      if (!container) continue;
      let styleEl = null;
      for (const child of container.children || []) {
        if (child.tagName === 'STYLE' && child.getAttribute(ATTR) === '1') {
          styleEl = child;
          break;
        }
      }
      if (!styleEl) {
        const doc = root.ownerDocument || (root.nodeType === 9 ? root : document);
        styleEl = doc.createElement('style');
        styleEl.setAttribute(ATTR, '1');
        styleEl.textContent = isShadow ? SHADOW_CSS : DOC_CSS;
        container.appendChild(styleEl);
        created.push(styleEl);
      } else if (container.lastElementChild !== styleEl) {
        container.appendChild(styleEl);
      }
    }
    if (document.documentElement) void document.documentElement.offsetHeight;
    for (const root of targets) {
      if (root.host) void root.host.offsetHeight;
      try {
        if (typeof root.getAnimations === 'function') {
          for (const anim of root.getAnimations()) {
            try { anim.finish(); } catch { try { anim.cancel(); } catch {} }
          }
        }
      } catch {}
    }
    if (document.documentElement) void document.documentElement.offsetHeight;
    return () => {
      for (const el of created) {
        try { el.remove(); } catch {}
      }
      if (document.documentElement) void document.documentElement.offsetHeight;
    };
  };`;
}

export async function runInHeadlessChromium(evalFnSource, chromeBin, { launchTimeoutMs = 12000, requestTimeoutMs = 8000, onCdp = null } = {}) {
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
    if (typeof onCdp === 'function') {
      return await onCdp(send, out.result?.value);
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
