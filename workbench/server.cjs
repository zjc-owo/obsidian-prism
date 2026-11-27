const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const WORKBENCH_DIR = __dirname;
const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_TOKENS_PATH = path.join(WORKBENCH_DIR, 'design-tokens.json');
const SIDEBAR_STATE_MACHINE_PATH = path.join(REPO_ROOT, 'vendor', 'sidebar-studio', 'state-machine.mjs');
const SIDEBAR_SERVICE_PATH = path.join(REPO_ROOT, 'vendor', 'sidebar-studio', 'sidebar-service.mjs');

const DEFAULT_TOKENS = {
  palette: 'obsidian',
  theme: 'dark',
  lightPreset: 'crystal',
  radiusBase: 6,
  specularAlpha: 0.095,
  borderAlpha: 0.115,
  glassBlur: 20,
  proseLineHeight: 1.7,
  editorialSerif: true,
  grainAlpha: 0.022,
  prismStrength: 1,
};

const VENDOR_EFFORT_CORE_PATH = path.join(REPO_ROOT, 'vendor', 'effort-slider', 'effort-core.js');
const VENDOR_SLIDER_PATH = path.join(REPO_ROOT, 'vendor', 'effort-slider', 'upstream-client.js');
const CDP_MODULE_PATH = path.join(REPO_ROOT, 'cdp.js');
const HOST_MIRROR_DIR = path.join(REPO_ROOT, '.antigravity', 'host-mirror');

const ROOT_WATCH_FILES = [
  'style.css',
  'ui-runtime.js',
  'dual-mascot-rig.js',
  'host-workbench-enhancer.js',
  'stream-choreography.js',
  'pulse-vial-bridge.js',
  'settings-panel.js',
  'home-studio-panel.js',
  path.join('vendor', 'inline-diff', 'inline-diff-client.js'),
];

const PRISM_CACHE_SOURCE_PATHS = Array.from(
  new Set([
    CDP_MODULE_PATH,
    ...ROOT_WATCH_FILES.map((rel) => path.join(REPO_ROOT, rel)),
    VENDOR_EFFORT_CORE_PATH,
    VENDOR_SLIDER_PATH,
    path.join(REPO_ROOT, 'vendor', 'effort-slider', 'slider-coexist.js'),
    path.join(REPO_ROOT, 'i18n-locales.js'),
    path.join(REPO_ROOT, 'context-menu-btw.js'),
    path.join(REPO_ROOT, 'motion-engine.js'),
    path.join(REPO_ROOT, 'animated-icons.js'),
    path.join(REPO_ROOT, 'model-glyph-crystal.js'),
    path.join(REPO_ROOT, 'vendor', 'omni-viewer', 'omni-client.js'),
    path.join(REPO_ROOT, 'vendor', 'omni-viewer', 'workbench-page.mjs'),
  ])
);

const MAX_PRISM_CACHE_ENTRIES = 24;
let cachedPrismSig = '';
let cachedCdpMod = null;
const prismCompileCache = new Map();

function computePrismSourceSig() {
  const parts = [];
  for (let i = 0; i < PRISM_CACHE_SOURCE_PATHS.length; i++) {
    const p = PRISM_CACHE_SOURCE_PATHS[i];
    try {
      const st = fs.statSync(p);
      parts.push(`${Math.trunc(st.mtimeMs)}:${st.size}`);
    } catch {
      parts.push('0:0');
    }
  }
  return parts.join('|');
}

function getCachedCdpAndCache() {
  const sig = computePrismSourceSig();
  if (!cachedCdpMod || sig !== cachedPrismSig) {
    cachedCdpMod = loadFreshCdp();
    cachedPrismSig = sig;
    prismCompileCache.clear();
  }
  return { cdpMod: cachedCdpMod, cache: prismCompileCache };
}

function putPrismCache(cache, key, val) {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, val);
  while (cache.size > MAX_PRISM_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
}

function loadFreshCdp() {
  try {
    const resolved = require.resolve(CDP_MODULE_PATH);
    delete require.cache[resolved];
  } catch {}
  return require(CDP_MODULE_PATH);
}

function parseReplicaPrismConfig(searchParams) {
  const cfg = {
    enabled: true,
    sidebarStudio: 'off',
    thoughtTranslateMode: 'off',
    omniViewer: 'off',
  };
  const allow = {
    palette: ['obsidian', 'warm', 'host'],
    lightPreset: ['crystal', 'alabaster'],
    cornerStyle: ['sharp', 'balanced', 'soft'],
    sidebarNavFold: ['off', 'on'],
    scrollBottomMotion: ['smooth', 'instant'],
    motionLevel: ['off', 'subtle', 'standard', 'ultra'],
    accentTone: ['follow', 'mono', 'cobalt', 'iris', 'amber'],
    homeLayout: ['studio', 'classic', 'off'],
    telemetryModule: ['auto', 'on', 'off'],
    effortSliderModule: ['auto', 'on', 'off'],
    thoughtTranslateMode: ['off', 'machine', 'ai'],
    thoughtView: ['immersive', 'bilingual'],
    language: ['zh-CN', 'zh-TW', 'yue', 'en', 'ja'],
    codeFont: ['default', 'jetbrains', 'cascadia', 'sfmono'],
  };
  for (const [k, vals] of Object.entries(allow)) {
    const v = searchParams.get(k);
    if (v && vals.includes(v)) cfg[k] = v;
  }
  const cornersAlias = searchParams.get('corners');
  if (!cfg.cornerStyle && cornersAlias) {
    const mapped = cornersAlias === 'crisp' ? 'sharp' : cornersAlias;
    if (['sharp', 'balanced', 'soft'].includes(mapped)) cfg.cornerStyle = mapped;
  }
  const mascotRaw = searchParams.get('mascot');
  if (mascotRaw && /^(off|crab|dual|minis|quad(?:-minis)?|r:[ckdw0-4,+m]+)$/.test(mascotRaw)) {
    cfg.mascot = mascotRaw;
  }
  const boolKeys = ['mascotMiniPile', 'sidebarCompact', 'composerRestyle', 'sidebarEnhanced'];
  for (const bk of boolKeys) {
    const v = searchParams.get(bk);
    if (v === '1' || v === 'true') cfg[bk] = true;
    else if (v === '0' || v === 'false') cfg[bk] = false;
  }
  return cfg;
}

const SHARED_MODULE_MAP = {
  '/shared/style.css': path.join(REPO_ROOT, 'style.css'),
  '/shared/motion-engine.js': path.join(REPO_ROOT, 'motion-engine.js'),
  '/shared/animated-icons.js': path.join(REPO_ROOT, 'animated-icons.js'),
  '/shared/dual-mascot-rig.js': path.join(REPO_ROOT, 'dual-mascot-rig.js'),
  '/shared/effort-core.js': VENDOR_EFFORT_CORE_PATH,
  '/shared/effort-slider-client.js': VENDOR_SLIDER_PATH,
  '/shared/inline-diff-client.js': path.join(REPO_ROOT, 'vendor', 'inline-diff', 'inline-diff-client.js'),
  '/shared/thought-client.js': path.join(REPO_ROOT, 'vendor', 'thought-translator', 'thought-client.js'),
  '/shared/sidebar-state-machine.mjs': SIDEBAR_STATE_MACHINE_PATH,
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const LOOPBACK_HOST_RE = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i;
const MAX_BODY_BYTES = 65536;

function getAllowedStudioHosts(server) {
  const addr = server && typeof server.address === 'function' ? server.address() : null;
  const port = addr && typeof addr === 'object' && addr.port ? String(addr.port) : '';
  const hosts = new Set();
  const baseNames = ['127.0.0.1', 'localhost', '[::1]'];
  if (addr && typeof addr === 'object' && addr.address) {
    const rawAddr = String(addr.address);
    const formatted = rawAddr.includes(':') ? `[${rawAddr}]` : rawAddr;
    if (LOOPBACK_HOST_RE.test(formatted)) baseNames.push(formatted);
  }
  for (const name of baseNames) {
    if (port) hosts.add(`${name}:${port}`.toLowerCase());
    else hosts.add(name.toLowerCase());
  }
  return hosts;
}

function verifyLoopbackHostAndOrigin(req, server, { requireOrigin = false } = {}) {
  const remoteAddr = req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : '';
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remoteAddr)) {
    return { ok: false, status: 403, error: 'Workbench is local only' };
  }
  const rawHost = String(req.headers.host || '').trim().toLowerCase();
  if (!rawHost || !LOOPBACK_HOST_RE.test(rawHost)) {
    return { ok: false, status: 403, error: 'Forbidden host' };
  }
  const allowedHosts = getAllowedStudioHosts(server);
  if (allowedHosts.size > 0 && !allowedHosts.has(rawHost)) {
    return { ok: false, status: 403, error: 'Host does not match bound loopback address' };
  }

  const secFetchSite = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return { ok: false, status: 403, error: 'Forbidden cross-site request' };
  }

  const rawOrigin = String(req.headers.origin || '').trim();
  if (!rawOrigin) {
    if (requireOrigin) {
      return { ok: false, status: 403, error: 'Missing Origin header' };
    }
    return { ok: true };
  }
  try {
    const parsed = new URL(rawOrigin);
    if (parsed.protocol !== 'http:' || parsed.origin.toLowerCase() !== rawOrigin.toLowerCase() || parsed.host.toLowerCase() !== rawHost) {
      return { ok: false, status: 403, error: 'Origin mismatch' };
    }
  } catch {
    return { ok: false, status: 403, error: 'Malformed Origin header' };
  }
  return { ok: true };
}

function verifyStudioRequestSecurity(req, server, studioToken, requireWriteAuth) {
  const baseCheck = verifyLoopbackHostAndOrigin(req, server, { requireOrigin: Boolean(requireWriteAuth) });
  if (!baseCheck.ok) return baseCheck;
  if (!requireWriteAuth) return { ok: true };

  const presented = String(req.headers['x-studio-token'] || '');
  const expectedBuf = Buffer.from(studioToken, 'utf8');
  const actualBuf = Buffer.from(presented, 'utf8');
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return { ok: false, status: 403, error: 'Invalid or missing X-Studio-Token' };
  }

  const ctype = String(req.headers['content-type'] || '').split(';', 1)[0].trim().toLowerCase();
  if (ctype !== 'application/json') {
    return { ok: false, status: 400, error: 'Content-Type must be application/json' };
  }

  return { ok: true };
}

function mapStudioErrorStatus(result) {
  if (result && result.ok) return 200;
  const code = String(result && result.error && result.error.code ? result.error.code : '');
  if (code === 'INVALID_ARGUMENT' || code === 'UNSUPPORTED_SCHEMA') return 400;
  if (code === 'NOT_FOUND') return 404;
  if (
    code === 'STALE_STATE' ||
    code === 'STALE_NAVIGATION' ||
    code === 'STALE_DRAFT' ||
    code === 'BADGE_STALE' ||
    code === 'BUSY' ||
    code === 'IDEMPOTENCY_CONFLICT' ||
    code === 'PROJECT_SCOPE_CONFLICT' ||
    code === 'NEEDS_RECONCILIATION' ||
    code === 'LIMIT_EXCEEDED'
  ) {
    return 409;
  }
  if (code === 'CAPABILITY_UNAVAILABLE' || code === 'PERSISTENCE_FAILED' || code === 'MIGRATION_FAILED') {
    return 503;
  }
  return 400;
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;
    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        const err = new Error('Payload too large');
        err.statusCode = 413;
        chunks.length = 0;
        reject(err);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error('Malformed JSON payload');
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num * 1000) / 1000));
}

function validateAndNormalizeTokens(raw, current = DEFAULT_TOKENS) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Tokens payload must be a plain JSON object');
  }
  const palette = raw.palette !== undefined ? raw.palette : current.palette;
  if (palette !== 'obsidian' && palette !== 'titanium' && palette !== 'warm') {
    throw new Error('palette must be "obsidian", "titanium", or "warm"');
  }
  const theme = raw.theme !== undefined ? raw.theme : current.theme;
  if (theme !== 'dark' && theme !== 'light') {
    throw new Error('theme must be "dark" or "light"');
  }
  const lightPreset = raw.lightPreset !== undefined ? raw.lightPreset : current.lightPreset || 'crystal';
  if (lightPreset !== 'crystal' && lightPreset !== 'alabaster') {
    throw new Error('lightPreset must be "crystal" or "alabaster"');
  }
  const editorialSerif =
    raw.editorialSerif !== undefined ? Boolean(raw.editorialSerif) : Boolean(current.editorialSerif);

  return {
    palette,
    theme,
    lightPreset,
    radiusBase: clampNumber(raw.radiusBase ?? current.radiusBase, 0, 14, DEFAULT_TOKENS.radiusBase),
    specularAlpha: clampNumber(raw.specularAlpha ?? current.specularAlpha, 0, 0.25, DEFAULT_TOKENS.specularAlpha),
    borderAlpha: clampNumber(raw.borderAlpha ?? current.borderAlpha, 0.02, 0.25, DEFAULT_TOKENS.borderAlpha),
    glassBlur: clampNumber(raw.glassBlur ?? current.glassBlur, 0, 36, DEFAULT_TOKENS.glassBlur),
    proseLineHeight: clampNumber(raw.proseLineHeight ?? current.proseLineHeight, 1.35, 2.0, DEFAULT_TOKENS.proseLineHeight),
    editorialSerif,
    grainAlpha: clampNumber(raw.grainAlpha ?? current.grainAlpha, 0, 0.08, DEFAULT_TOKENS.grainAlpha),
    prismStrength: clampNumber(raw.prismStrength ?? current.prismStrength, 0, 1, DEFAULT_TOKENS.prismStrength),
  };
}

function readTokensFile(tokensPath) {
  try {
    const raw = JSON.parse(fs.readFileSync(tokensPath, 'utf8'));
    return validateAndNormalizeTokens(raw, DEFAULT_TOKENS);
  } catch {
    return { ...DEFAULT_TOKENS };
  }
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function serveFile(res, filePath, extraHeaders = {}, allowedRoot = null) {
  let targetPath = filePath;
  if (allowedRoot) {
    try {
      const realRoot = fs.realpathSync(allowedRoot);
      const realFile = fs.realpathSync(filePath);
      if (realFile !== realRoot && !realFile.startsWith(realRoot + path.sep)) {
        res.writeHead(403, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end('Forbidden');
        return;
      }
      targetPath = realFile;
    } catch (err) {
      const isNotFound = err && (err.code === 'ENOENT' || err.code === 'ENOTDIR');
      res.writeHead(isNotFound ? 404 : 500, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(isNotFound ? 'Not Found' : 'Internal Server Error');
      return;
    }
  }
  fs.readFile(targetPath, (err, buf) => {
    if (err) {
      res.writeHead(err.code === 'ENOENT' ? 404 : 500, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(err.code === 'ENOENT' ? 'Not Found' : 'Internal Server Error');
      return;
    }
    const ext = path.extname(targetPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    });
    res.end(buf);
  });
}

function createWorkbenchServer(options = {}) {
  const tokensPath = options.tokensPath || DEFAULT_TOKENS_PATH;
  const enableWatch = options.watch !== false;
  const sseClients = new Set();
  let watcher = null;
  const rootWatchers = [];
  let reloadTimer = null;

  // 每实例独立随机 Token 与严格 mkdtemp 私有沙盒（绝不触碰 ~/.gemini/config）
  const studioToken = crypto.randomBytes(24).toString('hex');
  let studioSandboxRoot = null;
  let studioService = null;
  let studioServicePromise = null;
  let closing = false;

  const ensureStudioService = () => {
    if (closing) {
      return Promise.reject(Object.assign(new Error('Studio server is closing'), { statusCode: 503 }));
    }
    if (studioService) return Promise.resolve(studioService);
    if (!studioServicePromise) {
      studioServicePromise = (async () => {
        const mod = await import(pathToFileURL(SIDEBAR_SERVICE_PATH).href);
        const factory = mod.createStudioSandboxService;
        if (typeof factory !== 'function') {
          throw new Error('createStudioSandboxService export not found');
        }
        let tmpRoot = null;
        try {
          tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-prism-studio-'));
          const svc = factory({ sandboxRoot: tmpRoot });
          if (closing) {
            await svc.dispose();
            throw Object.assign(new Error('Studio server closed during init'), { statusCode: 503 });
          }
          studioSandboxRoot = tmpRoot;
          studioService = svc;
          return svc;
        } catch (initErr) {
          if (tmpRoot) {
            try {
              fs.rmSync(tmpRoot, { recursive: true, force: true });
            } catch {
              // 忽略临时目录清理异常
            }
          }
          throw initErr;
        }
      })().catch((err) => {
        studioServicePromise = null;
        throw err;
      });
    }
    return studioServicePromise;
  };

  const buildStudioEnvelope = (svc, payload) => {
    const audit = typeof svc.getPermissionAudit === 'function' ? svc.getPermissionAudit() : null;
    const catalog =
      svc.hostAdapter && typeof svc.hostAdapter.getCatalog === 'function'
        ? svc.hostAdapter.getCatalog()
        : null;
    return {
      ...payload,
      audit,
      catalog,
    };
  };

  const broadcastReload = () => {
    for (const client of sseClients) {
      try {
        client.write('event: reload\ndata: {"ts":' + Date.now() + '}\n\n');
      } catch {
        sseClients.delete(client);
      }
    }
  };

  if (enableWatch) {
    try {
      watcher = fs.watch(WORKBENCH_DIR, { recursive: true }, (_evt, filename) => {
        if (!filename || filename.endsWith('design-tokens.json')) return;
        clearTimeout(reloadTimer);
        reloadTimer = setTimeout(broadcastReload, 120);
      });
    } catch {
      watcher = null;
    }
    for (const rel of ROOT_WATCH_FILES) {
      try {
        const w = fs.watch(path.join(REPO_ROOT, rel), () => {
          clearTimeout(reloadTimer);
          reloadTimer = setTimeout(broadcastReload, 140);
        });
        rootWatchers.push(w);
      } catch {
        // 忽略单个文件监听失败
      }
    }
  }

  const server = http.createServer((req, res) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');

    let pathname;
    try {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      pathname = decodeURIComponent(reqUrl.pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    const loopSec = verifyLoopbackHostAndOrigin(req, server, { requireOrigin: false });
    if (!loopSec.ok) {
      sendJson(res, loopSec.status, { ok: false, error: loopSec.error });
      return;
    }

    // ── Studio API 路由（独立回环校验 + 每实例 Token + 隔离沙盒服务） ──
    if (pathname.startsWith('/api/studio/')) {
      const isWrite = req.method === 'POST';
      const sec = verifyStudioRequestSecurity(req, server, studioToken, isWrite);
      if (!sec.ok) {
        sendJson(res, sec.status, { ok: false, error: { code: 'FORBIDDEN', message: sec.error, retryable: false } });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/studio/state') {
        void ensureStudioService()
          .then((svc) => {
            const stateRes = svc.getState();
            const status = stateRes.ok ? 200 : mapStudioErrorStatus(stateRes);
            sendJson(res, status, buildStudioEnvelope(svc, stateRes), {
              'X-Studio-Token': studioToken,
            });
          })
          .catch((err) => {
            sendJson(res, 503, {
              ok: false,
              error: { code: 'PERSISTENCE_FAILED', message: 'Studio sandbox unavailable', retryable: true },
            });
          });
        return;
      }

      if (req.method === 'POST' && (
        pathname === '/api/studio/rpc' ||
        pathname === '/api/studio/fixture' ||
        pathname === '/api/studio/reset' ||
        pathname === '/api/studio/wsl-challenge'
      )) {
        void Promise.all([ensureStudioService(), readJsonBody(req, MAX_BODY_BYTES)])
          .then(async ([svc, body]) => {
            if (pathname === '/api/studio/rpc') {
              const rpcRes = await svc.handleRpc(body);
              sendJson(res, mapStudioErrorStatus(rpcRes), buildStudioEnvelope(svc, rpcRes));
              return;
            }
            if (pathname === '/api/studio/fixture') {
              const fixRes = await svc.applyFixture(body);
              sendJson(res, mapStudioErrorStatus(fixRes), buildStudioEnvelope(svc, fixRes));
              return;
            }
            if (pathname === '/api/studio/reset') {
              const rstRes = await svc.resetSandbox();
              sendJson(res, mapStudioErrorStatus(rstRes), buildStudioEnvelope(svc, rstRes));
              return;
            }
            // 可信弹窗模拟专用：按 operationId 读取一次性 WSL challenge
            const opId = body && typeof body.operationId === 'string' ? body.operationId.trim() : '';
            if (!opId) {
              sendJson(res, 400, { ok: false, error: { code: 'INVALID_ARGUMENT', message: 'Missing operationId', retryable: false } });
              return;
            }
            const info = typeof svc.getTrustedWslChallenge === 'function' ? svc.getTrustedWslChallenge(opId) : null;
            if (!info) {
              sendJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: 'No active WSL challenge for operation', retryable: false } });
              return;
            }
            sendJson(res, 200, { ok: true, challenge: info });
          })
          .catch((err) => {
            const st = err && (err.statusCode === 413 || err.statusCode === 400) ? err.statusCode : 503;
            const safeMsg =
              st === 413
                ? 'Payload too large'
                : st === 400
                  ? 'Malformed JSON payload'
                  : 'Studio sandbox unavailable';
            sendJson(res, st, {
              ok: false,
              error: {
                code: st === 413 ? 'LIMIT_EXCEEDED' : st === 400 ? 'INVALID_ARGUMENT' : 'PERSISTENCE_FAILED',
                message: safeMsg,
                retryable: st >= 500,
              },
            });
          });
        return;
      }

      sendJson(res, req.method === 'GET' || req.method === 'POST' ? 404 : 405, {
        ok: false,
        error: { code: 'NOT_FOUND', message: 'Studio route not found', retryable: false },
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      res.write(': connected\n\n');
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }

    if (pathname === '/api/tokens') {
      if (req.method === 'GET') {
        sendJson(res, 200, readTokensFile(tokensPath));
        return;
      }
      if (req.method === 'POST') {
        const ctype = String(req.headers['content-type'] || '').toLowerCase();
        if (ctype && !ctype.includes('application/json')) {
          sendJson(res, 415, { ok: false, error: 'Content-Type must be application/json' });
          return;
        }
        const chunks = [];
        let total = 0;
        let aborted = false;
        req.on('data', (chunk) => {
          total += chunk.length;
          if (total > MAX_BODY_BYTES) {
            aborted = true;
            sendJson(res, 413, { ok: false, error: 'Payload too large' });
            req.destroy();
            return;
          }
          chunks.push(chunk);
        });
        req.on('end', () => {
          if (aborted) return;
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            const current = readTokensFile(tokensPath);
            const normalized = validateAndNormalizeTokens(parsed, current);
            fs.mkdirSync(path.dirname(tokensPath), { recursive: true });
            fs.writeFileSync(tokensPath, JSON.stringify(normalized, null, 2) + '\n', 'utf8');
            sendJson(res, 200, { ok: true, tokens: normalized });
          } catch (err) {
            sendJson(res, 400, { ok: false, error: err && err.message ? err.message : 'Invalid tokens' });
          }
        });
        return;
      }
      sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    if (req.method === 'GET' && pathname === '/api/host-mirror/native.css') {
      const cssFile = path.join(HOST_MIRROR_DIR, 'native.css');
      if (fs.existsSync(cssFile)) {
        serveFile(res, cssFile, { 'X-Host-Mirror': 'live' }, HOST_MIRROR_DIR);
      } else {
        const fallbackCss = [
          '/* Host mirror cache absent; standalone Antigravity layout + token fallback */',
          '*,*::before,*::after{box-sizing:border-box;}',
          ':root,.dark,body.theme-dark{--background:#101010;--shell:#101010;--content:#101010;--body-background:#101010;--foreground:#e6edf3;--secondary:#1f232a;--secondary-foreground:#b4bcc8;--muted:#161920;--muted-foreground:#8b949e;--placeholder:#6e7681;--border:rgba(255,255,255,.10);--card:#16181e;--card-border:rgba(255,255,255,.10);--sidebar:#0d0e12;--sidebar-secondary:#1a1d24;--sidebar-muted:#16181f;--primary:#4c8df6;--primary-foreground:#ffffff;--accent:#4c8df6;--link:#669df6;--success:#3fb950;--warning:#d29922;--error:#f85149;--code-foreground:#f0a37e;}',
          'body{font-family:"Google Sans","Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-size:14px;line-height:1.5;}',
          'button,input{font:inherit;}',
          '.relative{position:relative;}.absolute{position:absolute;}.fixed{position:fixed;}',
          '.inset-0{inset:0;}.inset-y-0{top:0;bottom:0;}.left-0{left:0;}.right-0{right:0;}',
          '.w-screen{width:100vw;}.h-\\[100dvh\\]{height:100dvh;}.w-full{width:100%;}.h-full{height:100%;}',
          '.w-5{width:20px;}.h-5{height:20px;}.w-6{width:24px;}.h-6{height:24px;}.w-7{width:28px;}.h-7{height:28px;}.h-8{height:32px;}.h-10{height:40px;}.h-px{height:1px;}.w-\\[1px\\]{width:1px;}.w-\\[200px\\]{width:200px;}.w-\\[560px\\]{width:560px;}.w-\\[860px\\]{width:860px;}.h-\\[170px\\]{height:170px;}.h-\\[660px\\]{height:660px;}',
          '.flex{display:flex;}.inline-flex{display:inline-flex;}.grid{display:grid;}.hidden,[hidden]{display:none !important;}',
          '.flex-col{flex-direction:column;}.flex-row{flex-direction:row;}.flex-1{flex:1 1 0%;}.flex-auto{flex:1 1 auto;}.flex-grow{flex-grow:1;}.shrink-0,.flex-shrink-0{flex-shrink:0;}',
          '.min-h-0{min-height:0;}.min-w-0{min-width:0;}.max-w-full{max-width:100%;}',
          '.items-center{align-items:center;}.items-start{align-items:flex-start;}.justify-between{justify-content:space-between;}.justify-center{justify-content:center;}.justify-start{justify-content:flex-start;}.justify-end{justify-content:flex-end;}',
          '.overflow-hidden{overflow:hidden;}.overflow-y-auto{overflow-y:auto;}.overflow-x-auto{overflow-x:auto;}',
          '.gap-0{gap:0;}.gap-px{gap:1px;}.gap-0\\.5{gap:2px;}.gap-1{gap:4px;}.gap-1\\.5{gap:6px;}.gap-2{gap:8px;}.gap-2\\.5{gap:10px;}.gap-3{gap:12px;}.gap-4{gap:16px;}',
          '.p-px{padding:1px;}.p-0\\.5{padding:2px;}.p-1{padding:4px;}.p-1\\.5{padding:6px;}.p-2{padding:8px;}.p-2\\.5{padding:10px;}.p-3{padding:12px;}.p-4{padding:16px;}.p-6{padding:24px;}',
          '.px-0\\.5{padding-left:2px;padding-right:2px;}.px-1{padding-left:4px;padding-right:4px;}.px-1\\.5{padding-left:6px;padding-right:6px;}.px-2{padding-left:8px;padding-right:8px;}.px-2\\.5{padding-left:10px;padding-right:10px;}.px-3{padding-left:12px;padding-right:12px;}.px-3\\.5{padding-left:14px;padding-right:14px;}',
          '.py-0\\.5{padding-top:2px;padding-bottom:2px;}.py-1{padding-top:4px;padding-bottom:4px;}.py-1\\.5{padding-top:6px;padding-bottom:6px;}.py-2{padding-top:8px;padding-bottom:8px;}',
          '.pt-0\\.5{padding-top:2px;}.pt-1{padding-top:4px;}.pt-2{padding-top:8px;}.pt-3{padding-top:12px;}.pb-px{padding-bottom:1px;}.pb-1{padding-bottom:4px;}.pb-2{padding-bottom:8px;}.pl-2{padding-left:8px;}.pl-4{padding-left:16px;}.pr-1\\.5{padding-right:6px;}',
          '.m-0{margin:0;}.mx-auto{margin-left:auto;margin-right:auto;}.ml-auto{margin-left:auto;}.mt-auto{margin-top:auto;}.my-1{margin-top:4px;margin-bottom:4px;}.mt-2{margin-top:8px;}.mt-4{margin-top:16px;}.mb-1{margin-bottom:4px;}.ml-1{margin-left:4px;}.ml-1\\.5{margin-left:6px;}.-mr-2{margin-right:-8px;}.-my-1{margin-top:-4px;margin-bottom:-4px;}',
          '.z-10{z-index:10;}.z-\\[1\\]{z-index:1;}.z-30{z-index:30;}',
          '.rounded{border-radius:4px;}.rounded-sm{border-radius:3px;}.rounded-md{border-radius:6px;}.rounded-lg{border-radius:8px;}.rounded-xl{border-radius:12px;}.rounded-2xl{border-radius:16px;}.rounded-full{border-radius:9999px;}',
          '.border{border:1px solid var(--border);}.border-none{border:none;}.border-t{border-top:1px solid var(--border);}.border-b{border-bottom:1px solid var(--border);}.border-r{border-right:1px solid var(--border);}.border-l{border-left:1px solid var(--border);}.border-border{border-color:var(--border);}.border-card-border{border-color:var(--card-border);}',
          '.bg-transparent{background:transparent;}.bg-background{background-color:var(--background);}.bg-shell{background-color:var(--shell);}.bg-sidebar{background-color:var(--sidebar);}.bg-card{background-color:var(--card);}.bg-secondary{background-color:var(--secondary);}.bg-muted{background-color:var(--muted);}.bg-border{background-color:var(--border);}.bg-primary{background-color:var(--primary);}.bg-foreground{background-color:var(--foreground);}.bg-sidebar-secondary{background-color:var(--sidebar-secondary);}',
          '.text-foreground{color:var(--foreground);}.text-secondary-foreground{color:var(--secondary-foreground);}.text-muted-foreground{color:var(--muted-foreground);}.text-primary{color:var(--primary);}.text-primary-foreground{color:var(--primary-foreground);}.text-success{color:var(--success);}',
          '.text-\\[10px\\]{font-size:10px;}.text-\\[11px\\]{font-size:11px;}.text-xs{font-size:12px;line-height:1.4;}.text-sm{font-size:13px;line-height:1.45;}.text-lg{font-size:16px;line-height:1.4;}',
          '.font-normal{font-weight:400;}.font-medium{font-weight:500;}.font-semibold{font-weight:600;}.tabular-nums{font-variant-numeric:tabular-nums;}.text-left{text-align:left;}.text-center{text-align:center;}.no-underline{text-decoration:none;}',
          '.truncate{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}.whitespace-nowrap{white-space:nowrap;}.select-none{user-select:none;}.pointer-events-none{pointer-events:none;}.pointer-events-auto{pointer-events:auto;}.cursor-pointer{cursor:pointer;}.outline-none{outline:none;}',
          '.opacity-50{opacity:.5;}.opacity-55{opacity:.55;}.opacity-60{opacity:.6;}.opacity-65{opacity:.65;}.opacity-70{opacity:.7;}.opacity-75{opacity:.75;}.opacity-80{opacity:.8;}.opacity-85{opacity:.85;}',
          '.space-y-2>*+*{margin-top:8px;}.divide-y>*+*{border-top:1px solid var(--border);}',
        ].join('\n');
        res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-store', 'X-Host-Mirror': 'fallback' });
        res.end(fallbackCss + '\n');
      }
      return;
    }

    if (req.method === 'GET' && pathname === '/api/host-mirror/blueprint.json') {
      const bpFile = path.join(HOST_MIRROR_DIR, 'blueprint.json');
      if (fs.existsSync(bpFile)) {
        serveFile(res, bpFile, { 'X-Host-Mirror': 'live' }, HOST_MIRROR_DIR);
      } else {
        sendJson(res, 200, { meta: { fallback: true }, parts: { svgIcons: {} } });
      }
      return;
    }

    if (req.method === 'GET' && pathname.startsWith('/api/host-mirror/fonts/')) {
      const safeName = path.basename(pathname.slice('/api/host-mirror/fonts/'.length));
      const fontsDir = path.join(HOST_MIRROR_DIR, 'fonts');
      if (safeName && fs.existsSync(path.join(fontsDir, safeName))) {
        serveFile(res, path.join(fontsDir, safeName), {}, fontsDir);
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
      }
      return;
    }

    if (req.method === 'GET' && pathname === '/api/prism-inject.js') {
      try {
        const reqUrl = new URL(req.url || '/api/prism-inject.js', 'http://127.0.0.1');
        const cfg = parseReplicaPrismConfig(reqUrl.searchParams);
        const { cdpMod, cache } = getCachedCdpAndCache();
        const cacheKey = `inject|${JSON.stringify(cfg)}`;
        let expr = cache.get(cacheKey);
        if (expr === undefined) {
          expr = cdpMod.buildInjectExpression(cfg);
          if (typeof cdpMod.buildInlineDiffInjectExpression === 'function') {
            const ch6 = cdpMod.buildInlineDiffInjectExpression(cfg);
            if (ch6) expr = `${expr};\n${ch6}`;
          }
          if (typeof cdpMod.buildMascotChannelExpression === 'function') {
            const ch10 = cdpMod.buildMascotChannelExpression(cfg);
            if (ch10) expr = `${expr};\n${ch10}`;
          }
          putPrismCache(cache, cacheKey, expr);
        }
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(expr);
      } catch {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('Failed to compile Prism bundle');
      }
      return;
    }

    if (req.method === 'GET' && pathname === '/api/prism-inline-diff.js') {
      try {
        const reqUrl = new URL(req.url || '/api/prism-inline-diff.js', 'http://127.0.0.1');
        const cfg = parseReplicaPrismConfig(reqUrl.searchParams);
        const { cdpMod, cache } = getCachedCdpAndCache();
        const cacheKey = `inline-diff|${JSON.stringify(cfg)}`;
        let expr = cache.get(cacheKey);
        if (expr === undefined) {
          expr =
            typeof cdpMod.buildInlineDiffInjectExpression === 'function'
              ? String(cdpMod.buildInlineDiffInjectExpression(cfg) || '')
              : '';
          putPrismCache(cache, cacheKey, expr);
        }
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(expr);
      } catch {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('Failed to compile Prism Channel 6 bundle');
      }
      return;
    }

    if (req.method === 'GET' && pathname === '/api/prism-remove.js') {
      try {
        const { cdpMod, cache } = getCachedCdpAndCache();
        const cacheKey = 'remove';
        let expr = cache.get(cacheKey);
        if (expr === undefined) {
          expr = String(cdpMod.REMOVE_EXPRESSION || '');
          putPrismCache(cache, cacheKey, expr);
        }
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(expr);
      } catch {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('Failed to read REMOVE_EXPRESSION');
      }
      return;
    }

    if (pathname === '/studio' || pathname === '/studio/') {
      const sec = verifyStudioRequestSecurity(req, server, studioToken, false);
      if (!sec.ok) {
        sendJson(res, sec.status, { ok: false, error: sec.error });
        return;
      }
      serveFile(res, path.join(WORKBENCH_DIR, 'studio.html'), { 'X-Studio-Token': studioToken }, WORKBENCH_DIR);
      return;
    }

    if (pathname === '/legacy' || pathname === '/legacy/') {
      serveFile(res, path.join(WORKBENCH_DIR, 'index.html'), {}, WORKBENCH_DIR);
      return;
    }

    if (pathname.startsWith('/c/')) {
      serveFile(res, path.join(WORKBENCH_DIR, 'replica.html'), {}, WORKBENCH_DIR);
      return;
    }

    if (SHARED_MODULE_MAP[pathname]) {
      serveFile(res, SHARED_MODULE_MAP[pathname], {}, REPO_ROOT);
      return;
    }

    const relPath = pathname === '/' ? 'replica.html' : pathname.replace(/^\/+/, '');
    const resolved = path.resolve(WORKBENCH_DIR, relPath);
    if (resolved !== WORKBENCH_DIR && !resolved.startsWith(WORKBENCH_DIR + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    serveFile(res, resolved, {}, WORKBENCH_DIR);
  });

  server.getStudioToken = () => studioToken;
  server.getStudioSandboxRoot = () => studioSandboxRoot;

  const origClose = server.close.bind(server);
  server.close = (cb) => {
    closing = true;
    clearTimeout(reloadTimer);
    if (watcher) {
      try {
        watcher.close();
      } catch {}
      watcher = null;
    }
    while (rootWatchers.length) {
      const w = rootWatchers.pop();
      try {
        w.close();
      } catch {}
    }
    for (const client of sseClients) {
      try {
        client.end();
      } catch {}
    }
    sseClients.clear();

    const cleanupStudio = async () => {
      try {
        if (studioServicePromise) {
          const svc = await studioServicePromise.catch(() => null);
          if (svc && typeof svc.dispose === 'function') {
            await svc.dispose();
          }
        } else if (studioService && typeof studioService.dispose === 'function') {
          await studioService.dispose();
        }
      } catch {
        // 忽略关闭期间排空异常
      }
      if (studioSandboxRoot) {
        const rootToClean = studioSandboxRoot;
        studioSandboxRoot = null;
        try {
          fs.rmSync(rootToClean, { recursive: true, force: true });
        } catch {
          // 忽略临时目录清理异常
        }
      }
    };

    return origClose((closeErr) => {
      void cleanupStudio().finally(() => {
        if (typeof cb === 'function') cb(closeErr);
      });
    });
  };

  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 4321);
  const host = process.env.HOST || '127.0.0.1';
  const server = createWorkbenchServer();
  server.listen(port, host, () => {
    const addr = server.address();
    console.log(`Obsidian Prism v1.0.8-beta.3 Workbench listening on http://${host}:${addr.port}`);
    console.log(`  · Optical Workbench: http://${host}:${addr.port}/`);
    console.log(`  · Bipolar Studio:    http://${host}:${addr.port}/studio`);
  });
}

module.exports = {
  DEFAULT_TOKENS,
  validateAndNormalizeTokens,
  createWorkbenchServer,
};
