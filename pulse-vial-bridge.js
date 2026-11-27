'use strict';
// Obsidian Prism — Direction A Composer Telemetry & Context Popover Bridge (0fps idle/blurred)
(function (root, factory) {
  if (typeof module === 'object' && module && typeof module.exports === 'object') module.exports = factory(root);
  else root.__agCsPulseVialBridge = factory(root);
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function (G) {
  const HOST_ID = 'ag-pulse-status-bar', PRISM_HOST_ID = 'ag-prism-pulse-bar';
  const INST_KEY = '__agCsPulseBridgeInst', EXT_KEY = '__agPulseExternalBridge';
  const STYLE_ATTR = 'data-ag-cs-pulse-style', INJ_ATTR = 'data-ag-cs-pulse-injected';
  const COMPACT_CMD = '/compact', DASH = '\u2014', DEFAULT_MAX = 512000;
  const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const RING_R = 5, RING_C = 2 * Math.PI * RING_R;

  const NO_TR_ATTRS = Object.freeze({
    translate: 'no', 'data-translate': 'no', 'data-no-translate': 'true',
    'data-ag-no-i18n': '', 'data-ag-i18n-skip': '1', 'data-ag-no-tr': '1',
    'data-ag-localization-skip': 'true', 'data-agy-no-translate': 'true',
    'data-antigravity-zh-skip': '1', 'data-ag-owned': '1',
  });

  // 8-language fallback strings aligned with i18n-locales.js UI_TABLE (yue -> zh-CN)
  const STR_KEYS = [
    'ctxTitle', 'ctxAriaTpl', 'quota5hTitle', 'quotaWeeklyTitle', 'quotaLeftTpl', 'cacheHitTpl',
    'resetInTpl', 'resetSoon', 'weeklyTpl', 'subagentTpl', 'subagentCountTpl', 'compactBtn', 'compactInserted',
    'compactCopied', 'speedTitle', 'speedTpsLabel', 'speedTtftLabel', 'speedModelLabel', 'quotaFallback',
  ];
  const FALLBACK_ROWS = {
    'zh-CN': ['上下文', '上下文已用 {0}%', '5 小时额度', '周额度', '剩 {0}%', '缓存命中 {0}%', '{0}后重置', '即将重置', '本周剩 {0}%', '主会话 {0} · 子代理({1}) {2}', '子代理 · {0}', '使用 /compact 压缩上下文', '已填入 /compact', '已复制 /compact', '生成速度', '输出速度', '首字延迟', '当前模型', '模型配额'],
    'zh-TW': ['上下文', '上下文已用 {0}%', '5 小時額度', '週額度', '剩 {0}%', '快取命中 {0}%', '{0}後重設', '即將重設', '本週剩 {0}%', '主會話 {0} · 子代理({1}) {2}', '子代理 · {0}', '使用 /compact 壓縮上下文', '已填入 /compact', '已複製 /compact', '生成速度', '輸出速度', '首字延遲', '目前模型', '模型配額'],
    en: ['Context', 'Context used {0}%', '5-hour quota', 'Weekly quota', '{0}% left', 'Cache hit {0}%', 'resets in {0}', 'Resetting soon', 'Weekly {0}% left', 'Main {0} · Subagents({1}) {2}', 'Subagents · {0}', 'Compact context (/compact)', 'Inserted /compact', 'Copied /compact', 'Generation speed', 'Speed', 'TTFT', 'Active model', 'Quota'],
    ja: ['コンテキスト', 'コンテキスト使用率 {0}%', '5時間クォータ', '週間クォータ', '残り {0}%', 'キャッシュ命中 {0}%', '{0}後にリセット', 'まもなくリセット', '今週残り {0}%', 'メイン {0} · サブ({1}) {2}', 'サブ · {0}', '/compact でコンテキストを圧縮', '/compact を入力済み', '/compact をコピー済み', '生成速度', '速度', '初回応答', '現在のモデル', 'クォータ'],
    ko: ['컨텍스트', '컨텍스트 사용량 {0}%', '5시간 할당량', '주간 할당량', '남음 {0}%', '캐시 적중 {0}%', '{0} 후 초기화', '곧 초기화', '이번 주 남음 {0}%', '메인 {0} · 서브({1}) {2}', '서브 · {0}', '/compact로 컨텍스트 압축', '/compact 입력됨', '/compact 복사됨', '생성 속도', '속도', '첫 토큰 지연', '현재 모델', '할당량'],
    es: ['Contexto', 'Contexto usado {0}%', 'Cuota de 5 horas', 'Cuota semanal', '{0}% restante', 'Caché {0}%', 'reinicio en {0}', 'Pronto', 'Semanal {0}% restante', 'Principal {0} · Sub({1}) {2}', 'Sub · {0}', 'Compactar contexto (/compact)', '/compact insertado', '/compact copiado', 'Velocidad', 'Velocidad', 'TTFT', 'Modelo activo', 'Cuota'],
    fr: ['Contexte', 'Contexte utilisé {0}%', 'Quota 5 heures', 'Quota hebdo', '{0} % restant', 'Cache {0} %', 'reset dans {0}', 'Bientôt', 'Semaine {0} % restant', 'Principal {0} · Sous({1}) {2}', 'Sous · {0}', 'Compacter le contexte (/compact)', '/compact inséré', '/compact copié', 'Débit', 'Débit', 'TTFT', 'Modèle actif', 'Quota'],
    de: ['Kontext', 'Kontext belegt {0}%', '5-Stunden-Kontingent', 'Wochenkontingent', '{0}% übrig', 'Cache-Treffer {0}%', 'Reset in {0}', 'Bald', 'Woche {0}% übrig', 'Haupt {0} · Sub({1}) {2}', 'Sub · {0}', 'Kontext komprimieren (/compact)', '/compact eingefügt', '/compact kopiert', 'Geschwindigkeit', 'Rate', 'TTFT', 'Aktives Modell', 'Kontingent'],
  };

  // Standalone Direction A CSS fallback (external hosts reuse inline-fallback.js CSS).
  const CSS = `
:host{--s2:var(--ag-ui-surface-2,#1C1C21);--bd:var(--ag-ui-border,rgba(255,255,255,.08));--hv:var(--ag-ui-hover,rgba(255,255,255,.06));--fg:var(--ag-ui-fg,#EDEDEF);--f2:var(--ag-ui-fg-secondary,#A1A1AA);--fm:var(--ag-ui-fg-muted,#8E8E97);--ac:var(--ag-ui-accent,#6EA0F7);--wn:var(--ag-ui-warn,#E2A336);--dg:var(--ag-ui-danger,#E06C65);--tr:color-mix(in srgb,var(--fg) 8%,transparent);--ft:var(--ag-ui-fs-title,12.5px);--fb:var(--ag-ui-fs-body,12px);--fx:var(--ag-ui-fs-meta,11px);--ws:var(--ag-ui-fw-strong,550);--wm:var(--ag-ui-fw-medium,450);font-family:var(--ag-ui-font-sans,'Google Sans Flex','Google Sans','PingFang SC','Noto Sans SC','Inter',-apple-system,system-ui,sans-serif)!important;font-variant-numeric:var(--ag-ui-font-num,tabular-nums);color:var(--fg)}
[hidden],:host([data-layout="blocked"])>.bar,.bar>:is([data-card="cache"],[data-card="five"],[data-card="week"],.dot),.bar .chip>:is(.rounds,.context-label,.sub-badge,.cat-badge),.bar .chip~.chip::before,.context-ring::after{display:none!important;content:none!important}
.bar{display:inline-flex;align-items:center;gap:8px}
.bar .chip{border:0!important;box-shadow:none!important}
.bar .chip[data-card="speed"]{gap:4px!important;color:var(--fm)!important;background-color:transparent!important;font-size:var(--fx)!important}
.bar .chip[data-card="context"]{height:26px!important;padding:0 8px 0 6px!important;border-radius:13px!important;background-color:var(--hv)!important;color:var(--fg)!important;font-size:var(--fb)!important;font-weight:500!important;gap:6px}
.context-ring{width:13px!important;height:13px!important;display:inline-flex!important;background-color:transparent!important;background-image:none!important}
.context-ring>svg{width:13px;height:13px;display:block;overflow:visible}
.ag-ring-track{fill:none;stroke:var(--bd);stroke-width:1.6}
.ag-ring-fill{fill:none;stroke:var(--ac);stroke-width:1.6;stroke-linecap:round;transform:rotate(-90deg);transform-origin:6.5px 6.5px}
:host([data-ag-ui-tier~="1"]) .bar>[data-card="speed"],:host([data-ag-ui-tier~="2"]) .bar>[data-card="context"]>:not(.context-ring){display:none!important}
:host([data-ag-ui-tier~="2"]) .bar>[data-card="context"]{width:26px!important;min-width:26px!important;padding:0!important;gap:0!important}
#context-card,#speed-card{width:min(280px,calc(100vw - 24px))!important;padding:12px!important;border:1px solid var(--bd)!important;border-radius:var(--ag-ui-r-md,12px)!important;background-color:var(--s2)!important;background-image:none!important;backdrop-filter:none!important;box-shadow:var(--ag-ui-shadow-pop,0 12px 32px rgba(0,0,0,.45))!important;color:var(--fg)!important;transform:translateX(var(--pv-cx,0px))!important}
#context-card:not([hidden]),#speed-card:not([hidden]){display:flex!important;flex-direction:column!important;gap:8px!important}
#context-card:not([data-ag-ui-ctx-card="1"])>:not([data-ag-cs-pulse-injected="1"]):not(#context-track){display:none!important}
.ctx-h,.q-h,.q-rh{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.ctx-tg,.q-t,.heading{font-size:var(--ft);font-weight:var(--ws);line-height:17px}
.ctx-tg{display:inline-flex;align-items:baseline;gap:6px}
.ctx-p{color:var(--ac)}
.ctx-k,.q-rh,#speed-card dl{font-size:var(--fb);line-height:16px}
.ctx-k,.q-m,#speed-card dt{color:var(--f2)}
.q-n{font-weight:500;color:var(--fg)}
#context-track{width:100%!important;height:5px!important;border-radius:2.5px!important;background-color:var(--tr)!important;overflow:hidden}
#context-fill{display:block!important;height:100%!important;border-radius:2.5px!important;background-color:var(--ac)!important}
.ctx-sub,.q-c,.q-w{font-size:var(--fx);line-height:15px;color:var(--fm)}
.ctx-s{height:1px;background-color:var(--bd)}
.q-sec,.q-l,.q-i{display:flex;flex-direction:column;gap:8px}
.q-i{gap:4px}
.q-b{width:100%;height:3px;border-radius:1.5px;background-color:var(--tr);overflow:hidden}
.q-f{display:block;height:100%;border-radius:1.5px;background-color:var(--f2)}
:host([data-pv-warn="1"]) .ag-ring-fill{stroke:var(--wn)!important}
:host([data-pv-warn="1"]) :is(#context-percent,.ctx-p){color:var(--wn)!important}
:host([data-pv-warn="1"]) #context-fill{background-color:var(--wn)!important}
:host([data-pv-crit="1"]) .ag-ring-fill{stroke:var(--dg)!important}
:host([data-pv-crit="1"]) :is(#context-percent,.ctx-p){color:var(--dg)!important}
:host([data-pv-crit="1"]) #context-fill{background-color:var(--dg)!important}
.q-i[data-quota-low="1"] .q-m{color:var(--wn)!important}
.q-i[data-quota-low="1"] .q-f{background-color:var(--wn)!important}
.pv-cmp{appearance:none;width:100%;height:28px;border:0;border-radius:var(--ag-ui-r-sm,8px);background-color:transparent;color:var(--f2);font-family:inherit;font-size:var(--fb);font-weight:var(--wm);line-height:16px;cursor:pointer}
.pv-cmp:hover{background-color:var(--hv);color:var(--fg)}
`;

  const safe = (fn) => { try { return fn(); } catch { return undefined; } };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const isFin = (v, lo = 0) => typeof v === 'number' && Number.isFinite(v) && v >= lo;
  const numOrNull = (v, lo = 0) => (isFin(v, lo) ? v : null);
  const fmtTpl = (tpl, ...vals) => String(tpl || '').replace(/\{(\d+)\}/g, (_, i) => (vals[i] != null ? String(vals[i]) : ''));

  const normalizeLang = (raw, win) => {
    let v = String(raw || '').trim();
    if (!v || v.toLowerCase() === 'auto') {
      const nav = (win && 'navigator' in win ? win.navigator : typeof navigator !== 'undefined' ? navigator : null);
      v = String(nav?.languages?.[0] || nav?.language || '').trim();
    }
    const core = (win && win.__agCsI18nCore) || G.__agCsI18nCore;
    if (typeof core?.normalizeLanguage === 'function') return core.normalizeLanguage(v, 'en');
    const s = v.toLowerCase().replace(/_/g, '-').split(/[.@]/)[0];
    if (/^(yue|zh-yue)/.test(s) || s.includes('cantonese')) return 'zh-CN';
    if (/^(zh-(tw|hant|hk|mo)|tw|hant)/.test(s)) return 'zh-TW';
    if (/^zh/.test(s)) return 'zh-CN';
    const m = s.match(/^(ja|jp|ko|kr|es|fr|de)(?:$|-)/);
    return !m ? 'en' : m[1] === 'jp' ? 'ja' : m[1] === 'kr' ? 'ko' : m[1];
  };

  function resolveComposerStrings(doc, win) {
    const lang = normalizeLang(doc?.documentElement?.getAttribute?.('data-ag-cs-lang') || '', win || G);
    const row = FALLBACK_ROWS[lang] || FALLBACK_ROWS.en;
    const loc = (win && win.__agCsLocales) || G.__agCsLocales;
    const ui = typeof loc?.getUiStrings === 'function' ? safe(() => loc.getUiStrings(lang)) : null;
    const out = { lang };
    for (let i = 0; i < STR_KEYS.length; i++) {
      const k = STR_KEYS[i];
      out[k] = (ui && ui[`composer${k[0].toUpperCase()}${k.slice(1)}`]) || row[i];
    }
    return out;
  }

  function detectCamp(name) {
    const s = String(name || '').toLowerCase();
    return /claude|anthropic|sonnet|opus|haiku/.test(s) ? 'claude'
      : /gpt|openai|\bo1\b|\bo3\b|\bo4\b/.test(s) ? 'openai'
      : /deepseek/.test(s) ? 'deepseek' : 'gemini';
  }

  function formatTokens(n) {
    if (!isFin(n, 0)) return DASH;
    if (n >= 1e9) return `${(n / 1e9).toFixed(1).replace(/\.0$/, '')}B`;
    if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
    if (n >= 1e3) return `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}k`;
    return String(Math.round(n));
  }

  const DUR_UNITS = {
    'zh-CN': [' 天', ' 小时', ' 分', ' 分钟', ' '], 'zh-TW': [' 天', ' 小時', ' 分', ' 分鐘', ' '],
    ja: ['日', '時間', '分', '分', ''], ko: ['일', '시간', '분', '분', ' '],
    fr: [' j', ' h', ' min', ' min', ' '], de: [' T', ' Std.', ' Min.', ' Min.', ' '], en: ['d', 'h', 'm', 'm', ' '],
  };

  function formatResetDuration(ms, lang) {
    if (!isFin(ms, 1)) return '';
    const sec = Math.max(1, Math.round(ms / 1000)), d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
    const [du, hu, mu, mOnly, sep] = DUR_UNITS[lang] || DUR_UNITS.en;
    if (d > 0) return h > 0 ? `${d}${du}${sep}${h}${hu}` : `${d}${du}`;
    if (h > 0) return m > 0 ? `${h}${hu}${sep}${m}${mu}` : `${h}${hu}`;
    return `${Math.max(1, m)}${mOnly}`;
  }

  const readRem = (b) => (!b || typeof b !== 'object' || b.available === false || b.disabled === true ? null : b.expired === true ? 1 : Number.isFinite(Number(b.remaining ?? b.remainingFraction)) ? clamp(Number(b.remaining ?? b.remainingFraction), 0, 1) : null);
  const readWins = (g, uc) => (!g || typeof g !== 'object' ? [] : typeof uc?.quotaWindows === 'function' ? uc.quotaWindows(g) : [['5h', g.windows?.['5h'] || g.fiveHour], ['weekly', g.windows?.weekly || g.weekly]].filter(([, b]) => readRem(b) !== null));
  const readForecast = (b, k, uc, now) => {
    if (typeof uc?.quotaForecast === 'function') return uc.quotaForecast(b, k, now);
    const remaining = readRem(b);
    if (remaining === null) return null;
    const raw = b?.resetAt ?? b?.resetTime, ms = typeof raw === 'number' ? (raw > 1e11 ? raw : raw * 1000) : typeof raw === 'string' ? Date.parse(raw) : NaN;
    const resetAtMs = Number.isFinite(ms) ? ms : null;
    return { window: k, remaining, resetAtMs, resetInMs: resetAtMs !== null ? Math.max(0, resetAtMs - now) : 0 };
  };

  const setAttrs = (el, map) => { if (el?.setAttribute) for (const [k, v] of Object.entries(map)) if (v != null && el.getAttribute?.(k) !== String(v)) el.setAttribute(k, String(v)); };
  const setProp = (el, k, v) => { if (el?.style?.setProperty && el.style.getPropertyValue?.(k) !== v) el.style.setProperty(k, v); };
  const setText = (el, v) => { if (el && el.textContent !== v) el.textContent = v; };

  function makeEl(doc, tag, cls, attrs, kids) {
    const el = doc.createElement(tag);
    if (cls) el.className = cls;
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null) continue;
      if (k === 'text') el.textContent = String(v);
      else if (k === 'hidden') el.hidden = Boolean(v);
      else el.setAttribute(k, String(v));
    }
    if (kids) for (const c of kids) if (c) el.appendChild(c);
    return el;
  }

  function updateSvgRing(ringEl, fraction, doc) {
    if (!ringEl) return;
    const f = clamp(Number(fraction) || 0, 0, 1);
    setProp(ringEl, '--used-angle', `${Math.round(f * 360)}deg`);
    let fill = ringEl.querySelector?.('.ag-ring-fill') || null;
    if (!fill && doc) {
      const mk = (t, a) => { const n = doc.createElementNS ? doc.createElementNS('http://www.w3.org/2000/svg', t) : doc.createElement(t); setAttrs(n, a); return n; };
      const svg = mk('svg', { width: '13', height: '13', viewBox: '0 0 13 13', 'aria-hidden': 'true', [INJ_ATTR]: '1' });
      svg.appendChild(mk('circle', { class: 'ag-ring-track', cx: '6.5', cy: '6.5', r: String(RING_R) }));
      fill = mk('circle', { class: 'ag-ring-fill', cx: '6.5', cy: '6.5', r: String(RING_R) });
      svg.appendChild(fill);
      while (ringEl.firstChild) ringEl.firstChild.remove();
      ringEl.appendChild(svg);
    }
    if (fill?.setAttribute) { fill.setAttribute('stroke-dasharray', RING_C.toFixed(2)); fill.setAttribute('stroke-dashoffset', (RING_C * (1 - f)).toFixed(2)); }
  }

  let singleton = null;

  function mountPulseVialBridge(options = {}) {
    const win = options.win || G;
    if (!options.allowMultiple) {
      if (singleton) { void singleton.sync(); return singleton; }
      safe(() => win?.[INST_KEY]?.destroy?.());
      safe(() => G?.[INST_KEY]?.destroy?.());
    }
    const doc = options.doc || win.document;
    const openPollMs = Math.max(250, Number(options.pollIntervalMs) || 2000), idlePollMs = Math.max(openPollMs, 3000);
    const rootAttr = (k) => doc?.documentElement?.getAttribute?.(k) || null;
    const isTelOff = () => rootAttr('data-ag-cs-telemetry') === 'off';

    let destroyed = false, winBlur = false, pollTimer = null, pollMs = 0, compactTm = null, pendingSync = null, reqSeq = 0;
    let host = null, prefHost = null, sr = null, refs = null, cardObs = null, textObs = null, lastDomSig = '', lastPayload = null;
    const hostOffs = [], globOffs = [];
    const st = {
      camp: 'gemini', critical: false, warn: false, streaming: false, usedFraction: 0, usedTokens: null,
      maxTokens: DEFAULT_MAX, model: '', tps: null, latestTps: null, ttftSeconds: null, cacheHitRate: null, sampledAt: null, taskUsage: null, groups: [], sig: '',
    };

    const CONV_SEL = '[data-testid="conversation-view"]', P_SEL = '[data-ag-prism-pulse-bar],[data-ag-prism-fallback="1"]', E_SEL = '[data-ag-pulse-bar="true"]';
    const ALL_SEL = `#${PRISM_HOST_ID},${P_SEL},#${HOST_ID},${E_SEL}`, ED_SEL = '[data-lexical-editor="true"],[contenteditable="true"],textarea';
    const WATCH_IDS = ['context-percent', 'tps', 'context-tokens', 'context-model', 'context-summary'];

    const isPaused = () => Boolean(doc?.hidden || winBlur || rootAttr('data-ag-cs-win-blur') === '1');
    const isInactive = () => destroyed || isTelOff();
    const isConn = (n) => Boolean(n && n.isConnected !== false);
    const byId = (r, id) => (!r ? null : typeof r.getElementById === 'function' ? r.getElementById(id) : r.querySelector?.(`#${id}`) || null);
    const isCardOpen = (h, c) => Boolean(c && !c.hidden && h?.getAttribute?.('data-layout') !== 'blocked' && (c.getAttribute?.('popover') == null || safe(() => c.matches?.(':popover-open')) !== false));
    const ctxOpen = () => isCardOpen(host, refs?.ctxCard), anyOpen = () => ctxOpen() || isCardOpen(host, refs?.spdCard);
    const convOf = (n) => n?.closest?.(CONV_SEL) || n?.closest?.('[data-cascade-id]') || null;
    const isHome = () => Boolean(doc?.querySelector?.('.agy-home,[data-testid="home-greeting"]') || (win.location?.pathname && !/\/c\/[0-9a-f-]{8,}/i.test(win.location.pathname) && !doc?.querySelector?.(`${CONV_SEL},[data-cascade-id]`)));
    const isUsable = (n) => Boolean(n?.shadowRoot && isConn(n) && n.getAttribute?.('data-ag-prism-hidden') !== '1' && n.getAttribute?.('data-layout') !== 'blocked' && n.style?.display !== 'none');
    const collect = (id, sel) => { const a = Array.from(doc?.querySelectorAll?.(`#${id},${sel}`) || []), g = byId(doc, id); if (g && !a.includes(g)) a.unshift(g); return a; };

    const resolveBar = (t) => {
      if (!t) return null;
      const d = t.matches?.(ALL_SEL) ? t : t.closest?.(ALL_SEL);
      if (isUsable(d)) return d;
      const cv = convOf(t);
      return cv ? [...collect(PRISM_HOST_ID, P_SEL), ...collect(HOST_ID, E_SEL)].find((n) => isUsable(n) && cv.contains?.(n)) || null : null;
    };
    const findHost = () => {
      if (!doc || isHome()) return null;
      const prism = collect(PRISM_HOST_ID, P_SEL), ext = collect(HOST_ID, E_SEL), all = [...prism, ...ext], ok = (n) => isUsable(n) && all.includes(n);
      return all.find((n) => isUsable(n) && (isCardOpen(n, byId(n.shadowRoot, 'context-card')) || isCardOpen(n, byId(n.shadowRoot, 'speed-card'))))
        || (ok(prefHost) ? prefHost : null) || resolveBar(doc.activeElement) || (ok(host) ? host : null)
        || prism.find(isUsable) || ext.find((n) => isUsable(n) && n.getAttribute?.('data-scope') === 'main') || ext.find(isUsable) || ext.find((n) => Boolean(n?.shadowRoot)) || null;
    };
    const on = (t, ev, fn, cap, arr) => { if (t?.addEventListener) { t.addEventListener(ev, fn, cap); arr.push(() => t.removeEventListener?.(ev, fn, cap)); } };
    const clrPoll = () => { if (pollTimer !== null) { clearTimeout(pollTimer); pollTimer = null; } pollMs = 0; };
    const clrCompact = () => { if (compactTm !== null) { clearTimeout(compactTm); compactTm = null; } };
    const schedulePoll = () => {
      clrPoll();
      if (isInactive() || options.autoPoll === false || isPaused()) return;
      pollMs = anyOpen() ? openPollMs : idlePollMs;
      pollTimer = setTimeout(async () => { pollTimer = null; if (!isInactive() && !isPaused()) await sync(); schedulePoll(); }, pollMs);
      pollTimer?.unref?.();
    };
    const resetShift = () => { refs?.ctxCard?.style?.removeProperty?.('--pv-cx'); refs?.spdCard?.style?.removeProperty?.('--pv-cx'); };

    const clampCard = (cardEl) => {
      if (!cardEl || !isCardOpen(host, cardEl)) {
        if (cardEl?.style?.getPropertyValue?.('--pv-cx')) cardEl.style.removeProperty('--pv-cx');
        return;
      }
      safe(() => {
        const vw = Number(win.innerWidth) || 0;
        if (vw <= 0) return;
        const cw = Math.min(280, vw - 24);
        const cr = host?.closest?.('.surface-composer-card,[data-testid="agent-input-box"]')?.getBoundingClientRect?.();
        const maxR = cr?.right > 0 ? Math.min(vw - 12, cr.right) : vw - 12;
        const curRaw = String(cardEl.style?.getPropertyValue?.('--pv-cx') || '').trim();
        const curDx = parseFloat(curRaw) || 0;
        let lx = parseFloat(cardEl.style?.left);
        if (!Number.isFinite(lx)) {
          const rx = parseFloat(cardEl.style?.right), r = Number.isFinite(rx) ? null : cardEl.getBoundingClientRect?.();
          lx = Number.isFinite(rx) ? vw - rx - cw : r?.width > 0 && (r.left || r.top || r.height > 0) ? r.left - curDx : NaN;
        }
        if (!Number.isFinite(lx)) return;
        let shift = Math.round(lx + cw > maxR ? maxR - lx - cw : lx < 12 ? 12 - lx : 0);
        if (lx + shift < 12) shift = Math.round(12 - lx);
        if (shift === 0) {
          if (curRaw && curRaw !== '0px') cardEl.style?.removeProperty?.('--pv-cx');
          return;
        }
        const nextVal = `${shift}px`;
        if (curRaw !== nextVal) setProp(cardEl, '--pv-cx', nextVal);
      });
    };

    const domSig = () => (sr ? WATCH_IDS.map((id) => byId(sr, id)?.textContent || '').join('|') : '');

    function runCompact() {
      const ed = (convOf(host) || doc)?.querySelector?.(ED_SEL) || doc?.querySelector?.(ED_SEL);
      let ok = false;
      if (ed) safe(() => {
        ed.focus?.();
        if (/TEXT|INP/.test(String(ed.tagName || '').toUpperCase())) {
          ed.value = COMPACT_CMD; ed.dispatchEvent?.(new (win.Event || Event)('input', { bubbles: true })); ok = true;
        } else if (doc.execCommand?.('insertText', false, COMPACT_CMD)) ok = true;
        else { ed.textContent = COMPACT_CMD; ok = true; }
      });
      safe(() => win.navigator?.clipboard?.writeText?.(COMPACT_CMD));
      if (!refs?.cmpBtn) return;
      const strs = resolveComposerStrings(doc, win);
      clrCompact();
      setText(refs.cmpBtn, ok ? strs.compactInserted : strs.compactCopied);
      compactTm = setTimeout(() => { compactTm = null; if (refs?.cmpBtn && !destroyed) setText(refs.cmpBtn, resolveComposerStrings(doc, win).compactBtn); }, 1400);
      compactTm?.unref?.();
    }

    function renderQuotas(strs) {
      if (!refs?.qSec || !refs?.qList || !doc) return false;
      const uc = (win && win.__agCsUsageCore) || G.__agCsUsageCore || null;
      const groups = Array.isArray(st.groups) ? st.groups.filter((g) => readWins(g, uc).length > 0) : [];
      const hasCache = isFin(st.cacheHitRate, 0);
      if (!groups.length && !hasCache) { refs.qSec.hidden = true; return false; }

      const hasAny5h = groups.some((g) => readWins(g, uc).some(([k]) => k === '5h'));
      refs.qSec.hidden = false;
      if (refs.qTitle) { refs.qTitle.hidden = !groups.length; setText(refs.qTitle, hasAny5h ? strs.quota5hTitle : strs.quotaWeeklyTitle); }
      if (refs.qCache) { refs.qCache.hidden = !hasCache; setText(refs.qCache, hasCache ? fmtTpl(strs.cacheHitTpl, (st.cacheHitRate * 100).toFixed(1)) : ''); }
      while (refs.qList.firstChild) refs.qList.firstChild.remove();
      refs.qList.hidden = !groups.length;

      const now = Date.now();
      const activeG = groups.length && typeof uc?.chooseQuotaGroup === 'function' ? safe(() => uc.chooseQuotaGroup(groups, st.model)) : null;
      const el = (t, c, a, k) => makeEl(doc, t, c, a, k);
      for (let i = 0; i < groups.length; i++) {
        const g = groups[i], wins = readWins(g, uc);
        const w5 = wins.find(([k]) => k === '5h'), ww = wins.find(([k]) => k === 'weekly'), pri = w5 || wins[0];
        const fc = pri ? readForecast(pri[1], pri[0], uc, now) : null;
        if (!fc) continue;
        const pct = Math.round(clamp(fc.remaining * 100, 0, 100));
        const dur = fc.resetInMs > 0 ? formatResetDuration(fc.resetInMs, strs.lang) : '';
        const resetTxt = dur ? fmtTpl(strs.resetInTpl, dur) : fc.resetAtMs !== null ? strs.resetSoon : '';
        const pctTxt = pri[0] === 'weekly' ? fmtTpl(strs.weeklyTpl, pct) : fmtTpl(strs.quotaLeftTpl, pct);
        const fill = el('i', 'q-f', { 'data-ag-pulse-quota-fill': pri[0] });
        fill.style.width = `${pct}%`;
        const wFc = w5 && ww ? readForecast(ww[1], 'weekly', uc, now) : null;
        const gid = String(g.id || '').trim(), gnm = String(g.name || '').trim(), hay = `${gid} ${gnm}`;
        const label = typeof uc?.quotaGroupLabel === 'function' ? uc.quotaGroupLabel(g, strs.lang)
          : /argon|wtu/i.test(hay) ? 'Gemini (Argon)' : /^gemini$/i.test(gid) || /^gemini\b/i.test(gnm) ? 'Gemini' : /claude|anthropic|gpt|openai/i.test(hay) ? 'Claude / GPT' : /gemini|google/i.test(hay) ? 'Gemini' : gnm || gid || strs.quotaFallback;
        const attrs = { 'data-ag-pulse-qgroup': g.id || g.name || String(i), 'data-window': pri[0] };
        if (pct <= 15) attrs['data-quota-low'] = '1';
        if (activeG && g === activeG) attrs['data-active-group'] = '1';
        refs.qList.appendChild(el('div', 'q-i', attrs, [
          el('div', 'q-rh', null, [el('span', 'q-n', { text: label }), el('span', 'q-m', { text: resetTxt ? `${pctTxt} \u00b7 ${resetTxt}` : pctTxt })]),
          el('div', 'q-b', null, [fill]),
          wFc ? el('div', 'q-w', { 'data-ag-pulse-weekly': '1', text: fmtTpl(strs.weeklyTpl, Math.round(clamp(wFc.remaining * 100, 0, 100))) }) : null,
        ]));
      }
      return true;
    }

    function paint() {
      if (destroyed || !host || !sr || !refs?.ctxCard) return;
      const strs = resolveComposerStrings(doc, win), frac = clamp(st.usedFraction || 0, 0, 1), pct = Math.round(frac * 100);
      setAttrs(host, { 'data-pv-crit': st.critical ? '1' : '0' });
      if (st.warn) setAttrs(host, { 'data-pv-warn': '1' }); else host.removeAttribute?.('data-pv-warn');
      setProp(host, '--pv-pct', `${(frac * 100).toFixed(1)}%`);

      const ctxChip = sr.querySelector?.('[data-card="context"]');
      if (ctxChip) setAttrs(ctxChip, { 'aria-label': fmtTpl(strs.ctxAriaTpl, pct) });
      updateSvgRing(byId(sr, 'context-ring'), frac, doc);
      setText(byId(sr, 'context-percent'), `${pct}%`);

      const barTps = st.tps ?? st.latestTps, cardTps = st.latestTps ?? st.tps;
      const tpsEl = byId(sr, 'tps');
      const unitEl = sr.querySelector?.('[data-card="speed"] .speed-unit') || sr.querySelector?.('[data-card="speed"] > span:not(.rounds)');
      if (tpsEl) { const has = isFin(barTps, 1e-6); setText(tpsEl, has ? barTps.toFixed(1) : DASH); if (unitEl) unitEl.hidden = !has; }

      if (ctxOpen()) {
        setText(refs.ctxTitle, strs.ctxTitle);
        setText(refs.ctxPct, `${pct}%`);
        setText(refs.ctxTokens, `${st.usedTokens !== null ? formatTokens(st.usedTokens) : `${pct}%`} / ${formatTokens(st.maxTokens || DEFAULT_MAX)}`);
        const fillEl = byId(sr, 'context-fill');
        if (fillEl?.style) fillEl.style.width = `${(frac * 100).toFixed(1)}%`;

        const tu = st.taskUsage, sN = Number(tu?.subagents || 0);
        if (refs.ctxSub) {
          if (sN > 0) {
            const tt = (x) => (isFin(Number(x?.totalTokens), 0) ? Number(x.totalTokens) : 0);
            const own = tt(tu?.own), del = tu?.delegated ? tt(tu.delegated) : Math.max(0, tt(tu?.total) - own);
            refs.ctxSub.hidden = false;
            setText(
              refs.ctxSub,
              own + del > 0
                ? fmtTpl(strs.subagentTpl, formatTokens(own), sN, formatTokens(del))
                : fmtTpl(strs.subagentCountTpl, sN)
            );
          } else {
            refs.ctxSub.hidden = true;
            setText(refs.ctxSub, '');
          }
        }

        const hasQuotas = renderQuotas(strs), showCmp = frac >= 0.8;
        if (refs.cmpBtn) { refs.cmpBtn.hidden = !showCmp; setAttrs(refs.cmpBtn, { title: COMPACT_CMD }); if (!compactTm) setText(refs.cmpBtn, strs.compactBtn); }
        if (refs.ctxSep) refs.ctxSep.hidden = !hasQuotas && !showCmp;
        clampCard(refs.ctxCard);
      }

      if (refs.spdCard && isCardOpen(host, refs.spdCard)) {
        setText(refs.spdTitle, strs.speedTitle); setText(refs.spdTpsLbl, strs.speedTpsLabel);
        setText(refs.spdTtftLbl, strs.speedTtftLabel); setText(refs.spdModelLbl, strs.speedModelLabel);
        setText(byId(sr, 'latest-rate'), isFin(cardTps, 1e-6) ? `${cardTps.toFixed(1)} tok/s` : DASH);
        setText(byId(sr, 'ttft'), isFin(st.ttftSeconds, 0) ? `${st.ttftSeconds.toFixed(st.ttftSeconds < 10 ? 2 : 1)}s` : DASH);
        setText(refs.spdModelVal, st.model || DASH);
        clampCard(refs.spdCard);
      }

      lastDomSig = domSig();
    }

    function ingest(pl) {
      if (pl) lastPayload = pl;
      const src = pl || lastPayload, sp = src?.speed || null, ctx = sp?.context || null, scope = convOf(host) || doc;
      const numOf = (id) => { const m = (byId(sr, id)?.textContent || '').match(/(\d+(?:\.\d+)?)/); return m ? Number(m[1]) : null; };
      const pm = (byId(sr, 'context-percent')?.textContent || '').match(/(\d+(?:\.\d+)?)\s*%/) || (byId(sr, 'context-fill')?.style?.width || '').match(/(\d+(?:\.\d+)?)\s*%/);
      const domF = pm ? Number(pm[1]) / 100 : null, apiF = numOrNull(ctx?.usedFraction, 0);
      const uf = (pl ? apiF ?? domF : domF ?? apiF) ?? st.usedFraction;
      const maxT = ctx?.maxTokens > 0 ? ctx.maxTokens : DEFAULT_MAX, apiU = numOrNull(ctx?.usedTokens, 0);
      const usedT = apiU !== null && (pl || domF === null || apiF === null || Math.round(domF * 100) === Math.round(apiF * 100))
        ? apiU : (pl ? apiF : domF) !== null ? Math.round(uf * maxT) : apiU;
      const mb = (scope || doc)?.querySelector?.('[data-testid="model-selector-trigger"]') || doc?.querySelector?.('[data-testid="model-selector-trigger"]');
      const okS = (s) => (s && s !== DASH ? s : '');
      const model = okS(ctx?.model) || okS(sp?.model) || okS(byId(sr, 'context-model')?.textContent?.trim()) || okS(mb?.getAttribute?.('aria-label')) || okS(mb?.textContent?.trim()) || st.model || '';
      const pick = (v, id) => (pl ? numOrNull(v, 0) ?? numOf(id) : numOf(id) ?? numOrNull(v, 0));
      const tps = pick(sp?.tps, 'tps'), latestTps = pick(sp?.latestTps, 'latest-rate') ?? tps, ttftSeconds = pick(sp?.ttftSeconds, 'ttft');
      const cacheHitRate = isFin(sp?.cache?.hitRate, 0) ? sp.cache.hitRate : numOrNull(sp?.cacheHitRate, 0);
      const taskUsage = sp?.taskUsage || st.taskUsage || null;
      const groups = Array.isArray(src?.groups) ? src.groups : st.groups, sampledAt = ctx?.sampledAt || sp?.savedAt || null;
      const sig = `${sampledAt || ''}|${usedT ?? ''}|${sp?.rounds ?? ''}|${uf.toFixed(4)}|${tps ?? ''}`;
      const changed = Boolean(st.sig && st.sig !== sig);
      st.sig = sig;
      const ts = sampledAt ? Number(sampledAt) || Date.parse(sampledAt) : NaN;
      const stopBtn = Boolean(scope?.querySelector?.('[data-testid="stop-button"],[data-testid="cancel-button"],[data-testid="input-cancel-button"]'));

      Object.assign(st, {
        usedFraction: uf, usedTokens: usedT, maxTokens: maxT, model, camp: detectCamp(model),
        critical: uf >= 0.85, warn: st.warn ? uf > 0.78 : uf >= 0.8,
        tps, latestTps, ttftSeconds, cacheHitRate, sampledAt, taskUsage, groups,
        streaming: Boolean((latestTps > 0 && ((Number.isFinite(ts) && Math.abs(Date.now() - ts) <= 12000) || changed)) || stopBtn),
      });
      paint();
    }

    function detach() {
      clrCompact();
      cardObs?.disconnect?.(); textObs?.disconnect?.();
      cardObs = textObs = null;
      while (hostOffs.length) safe(hostOffs.pop());
      for (const n of sr?.querySelectorAll?.(`[${STYLE_ATTR}="1"],[${INJ_ATTR}="1"]`) || []) safe(() => n.remove());
      resetShift();
      if (host) { host.removeAttribute?.('data-pv-warn'); host.removeAttribute?.('data-pv-crit'); host.style?.removeProperty?.('--pv-pct'); }
      host = sr = refs = lastPayload = null;
      st.sig = '';
    }

    function attach(targetHost) {
      if (destroyed || !doc) return false;
      const h = isUsable(targetHost) ? targetHost : findHost(), rootShadow = h?.shadowRoot || null;
      if (!rootShadow) { if (host) detach(); return false; }
      if (h === host && rootShadow === sr && isConn(refs?.ctxCard)) return true;

      detach();
      const card = byId(rootShadow, 'context-card');
      if (!card) return false;
      for (const n of rootShadow.querySelectorAll?.(`[${STYLE_ATTR}="1"],[${INJ_ATTR}="1"]`) || []) safe(() => n.remove());

      host = h; sr = rootShadow;
      const spdCard = byId(sr, 'speed-card');
      const isNativeCard = card.getAttribute?.('data-ag-ui-ctx-card') === '1';
      const tel = win.__agPrismTelemetry || G.__agPrismTelemetry || null;
      if (!isNativeCard) {
        const extCss = tel?.DIRECTION_A_CSS && tel?.EXTERNAL_OVERRIDE_CSS
          ? `${tel.DIRECTION_A_CSS}\n${tel.EXTERNAL_OVERRIDE_CSS}`
          : CSS;
        sr.appendChild(makeEl(doc, 'style', '', { [STYLE_ATTR]: '1', text: extCss }));
      } else if (!sr.querySelector?.('style[data-ag-ui-shadow="1"]')) {
        sr.appendChild(makeEl(doc, 'style', '', { [STYLE_ATTR]: '1', text: tel?.DIRECTION_A_CSS || CSS }));
      }

      if (!isNativeCard) {
        const head = makeEl(doc, 'div', 'ctx-h notranslate', { ...NO_TR_ATTRS, [INJ_ATTR]: '1' }, [
          makeEl(doc, 'div', 'ctx-tg', null, [makeEl(doc, 'span', 'ctx-t'), makeEl(doc, 'span', 'ctx-p', { 'data-ag-pulse-ctx-pct': '1' })]),
          makeEl(doc, 'span', 'ctx-k', { 'data-ag-pulse-capacity': '1' }),
        ]);
        const trk = byId(sr, 'context-track');
        card.insertBefore(head, trk && trk.parentNode === card ? trk : card.firstChild || null);
        const subRow = makeEl(doc, 'div', 'ctx-sub notranslate', { ...NO_TR_ATTRS, [INJ_ATTR]: '1', 'data-ag-pulse-subagents': '1', hidden: true });
        if (trk && trk.parentNode === card) card.insertBefore(subRow, trk.nextSibling || null);
        else card.appendChild(subRow);
        card.appendChild(makeEl(doc, 'div', 'ctx-s notranslate', { ...NO_TR_ATTRS, [INJ_ATTR]: '1', hidden: true }));
        card.appendChild(makeEl(doc, 'section', 'q-sec notranslate', { ...NO_TR_ATTRS, [INJ_ATTR]: '1', 'data-ag-pulse-quotas': '1', hidden: true }, [
          makeEl(doc, 'div', 'q-h', null, [makeEl(doc, 'span', 'q-t'), makeEl(doc, 'span', 'q-c', { 'data-ag-pulse-cache': '1', hidden: true })]),
          makeEl(doc, 'div', 'q-l', { 'data-ag-pulse-qrows': '1' }),
        ]));
        const cmp = makeEl(doc, 'button', 'pv-cmp notranslate', { ...NO_TR_ATTRS, type: 'button', [INJ_ATTR]: '1', 'data-ag-pulse-compact': '1', hidden: true });
        card.appendChild(cmp);
      }

      const q = (s) => card.querySelector?.(s) || null;
      refs = {
        ctxCard: card, spdCard, ctxTitle: q('.ctx-t'), ctxPct: q('.ctx-p') || byId(sr, 'context-summary'),
        ctxTokens: q('.ctx-k') || byId(sr, 'context-tokens'), ctxSub: q('.ctx-sub'), ctxSep: q('.ctx-s'),
        qSec: q('.q-sec'), qTitle: q('.q-t'), qCache: q('.q-c'), qList: q('.q-l'), cmpBtn: q('.pv-cmp'),
      };

      if (spdCard) {
        const qs = (s) => spdCard.querySelector?.(s) || null;
        Object.assign(refs, {
          spdTitle: qs('[data-fb-i18n="speedTitle"]') || qs('.heading > span:first-child'),
          spdTpsLbl: qs('[data-fb-i18n="speedTpsLabel"]'), spdTtftLbl: qs('[data-fb-i18n="speedTtftLabel"]'),
          spdModelLbl: qs('[data-fb-i18n="speedModelLabel"]'), spdModelVal: byId(sr, 'speed-model'),
        });
        if (!refs.spdModelVal && qs('dl')) {
          refs.spdModelLbl = makeEl(doc, 'dt', 'notranslate', { ...NO_TR_ATTRS, [INJ_ATTR]: '1' });
          refs.spdModelVal = makeEl(doc, 'dd', 'notranslate', { ...NO_TR_ATTRS, id: 'speed-model', [INJ_ATTR]: '1', text: DASH });
          qs('dl').appendChild(refs.spdModelLbl); qs('dl').appendChild(refs.spdModelVal);
        }
      }

      on(refs.cmpBtn, 'click', (e) => { e?.preventDefault?.(); e?.stopPropagation?.(); runCompact(); }, false, hostOffs);
      on(sr.querySelector?.('[data-card="context"]'), 'click', () => { void sync(); }, false, hostOffs);
      on(sr.querySelector?.('[data-card="speed"]'), 'click', () => { paint(); }, false, hostOffs);
      on(card, 'toggle', () => { if (ctxOpen()) { paint(); void sync(); } else resetShift(); schedulePoll(); }, false, hostOffs);
      on(spdCard, 'toggle', () => { if (isCardOpen(host, spdCard)) paint(); else resetShift(); schedulePoll(); }, false, hostOffs);

      if (typeof win.MutationObserver === 'function') {
        let wasOpen = anyOpen(), wasOff = isTelOff();
        cardObs = new win.MutationObserver(() => {
          if (rootAttr('data-ag-cs-win-blur') !== '1') winBlur = false;
          if (isTelOff()) { clrPoll(); wasOff = true; return; }
          const openNow = anyOpen();
          if (isPaused()) {
            clrPoll();
            if (openNow && !wasOpen) paint();
            wasOpen = openNow;
            wasOff = true;
            return;
          }
          paint();
          if ((openNow && !wasOpen) || wasOff) void sync();
          wasOpen = openNow; wasOff = false;
          schedulePoll();
        });
        for (const [t, f] of [
          [card, ['hidden']], [spdCard, ['hidden']], [host, ['data-layout', 'data-ag-ui-tier', 'data-t', 'class']],
          [doc.documentElement, ['data-ag-cs-telemetry', 'data-ag-cs-lang', 'data-ag-cs-win-blur', 'data-ag-cs-theme', 'data-ag-cs-model-camp', 'class']],
          [doc.body, ['class']],
        ]) if (t) safe(() => cardObs.observe(t, { attributes: true, attributeFilter: f }));

        lastDomSig = domSig();
        textObs = new win.MutationObserver(() => { if (!isInactive() && host) { const ns = domSig(); if (ns !== lastDomSig) { lastDomSig = ns; ingest(null); } } });
        for (const id of WATCH_IDS) { const el = byId(sr, id); if (el) safe(() => textObs.observe(el, { childList: true, characterData: true, subtree: true })); }
      }

      paint();
      lastDomSig = domSig();
      return true;
    }

    const race = (p, ms) => new Promise((r) => { const k = setTimeout(() => r(null), ms); k?.unref?.(); const d = (v) => { clearTimeout(k); r(v || null); }; Promise.resolve(p).then(d, () => d(null)); });
    const fetchBridge = (cid) => {
      const m = win.__agPrismMetricsBridge, input = { conversationId: cid, force: false };
      if (typeof m?.getMetrics === 'function') return race(safe(() => m.getMetrics(input)), 2000);
      const callFn = win.__agPrismMetricsCall;
      if (typeof callFn !== 'function') return Promise.resolve(null);
      return race(new Promise((resolve) => {
        const id = 9e8 + ++reqSeq, prev = win.__agPrismMetricsResolve;
        const cb = (rId, data) => { if (rId === id) { if (win.__agPrismMetricsResolve === cb) win.__agPrismMetricsResolve = prev; resolve(data); } else if (typeof prev === 'function') prev(rId, data); };
        win.__agPrismMetricsResolve = cb;
        safe(() => callFn(JSON.stringify({ id, input })));
      }), 2000);
    };
    const resolveCid = () => safe(() => {
      const c = host?.closest?.('[data-cascade-id]')?.getAttribute?.('data-cascade-id') || host?.closest?.(CONV_SEL)?.querySelector?.('[data-cascade-id]')?.getAttribute?.('data-cascade-id');
      return (c && GUID_RE.test(c)) ? c : win.location?.pathname?.match?.(/\/c\/([0-9a-f-]{36})/i)?.[1] || null;
    }) || null;

    async function sync() {
      if (isInactive()) { clrPoll(); return getDebugState(); }
      if (!attach()) return getDebugState();
      if (pendingSync) return pendingSync;
      const ah = win.agPulseHost, cid = resolveCid();
      pendingSync = (async () => {
        let res = null, err = false;
        if (typeof ah?.getMetrics === 'function') {
          res = await race((async () => ah.getMetrics({ conversationId: cid, force: false }))().catch(() => { err = true; return null; }), 1800);
          if (!res && err) res = await race(safe(() => ah.getMetrics()), 600);
        }
        if ((!res || !res.groups?.length) && !ah?.__prismFallback) {
          const fb = await fetchBridge(cid);
          if (fb) res = res ? { ...fb, ...res, groups: res.groups?.length ? res.groups : fb.groups, speed: { ...fb.speed, ...res.speed, taskUsage: res.speed?.taskUsage || fb.speed?.taskUsage } } : fb;
        }
        if (!isInactive() && host) ingest(res || null);
        pendingSync = null;
        return getDebugState();
      })();
      return pendingSync;
    }

    const setActiveHost = (target) => {
      if (destroyed) return host || null;
      const hit = resolveBar(target);
      if (!hit) return host || null;
      prefHost = hit;
      if (hit !== host) { attach(hit); void sync(); }
      return hit;
    };

    const getDebugState = () => ({
      ...st,
      attached: Boolean(host && sr && isConn(host)), rafActive: false,
      pollSuspended: Boolean(isPaused() || isTelOff() || options.autoPoll === false), pollIntervalMs: pollMs,
      cardOpen: ctxOpen(), speedCardOpen: isCardOpen(host, refs?.spdCard),
      quotaGroups: Array.isArray(st.groups) ? st.groups.length : 0,
    });

    const onVis = () => { if (!destroyed) { if (isPaused()) clrPoll(); else if (!isTelOff()) { void sync(); schedulePoll(); } } };
    const onInteract = (e) => {
      if (isInactive()) return;
      const hit = resolveBar(e?.target);
      if (hit && hit !== host) { prefHost = hit; if (!anyOpen() || hit === e?.target || hit.contains?.(e?.target)) { attach(hit); void sync(); } }
    };
    for (const [t, ev, fn, cap] of [
      [doc, 'visibilitychange', onVis, false], [doc, 'pointerdown', onInteract, true], [doc, 'focusin', onInteract, true],
      [win, 'blur', () => { winBlur = true; onVis(); }, false], [win, 'focus', () => { winBlur = false; onVis(); }, false],
      [doc, 'keydown', () => { winBlur = false; }, true],
    ]) on(t, ev, fn, cap, globOffs);

    const prevExt = win[EXT_KEY];
    const extHandler = (ev) => {
      safe(() => prevExt?.(ev));
      if (isInactive() || !ev) return;
      const eh = isUsable(ev.host) ? ev.host : null, t = ev.event;
      if (t === 'dispose') { if (eh && eh !== host) { if (prefHost === eh) prefHost = null; return; } detach(); if (findHost()) attach(); return; }
      if (t === 'focus') { if (eh) { prefHost = eh; if (eh !== host && !anyOpen()) { attach(eh); ingest(ev.data || null); } else if (anyOpen()) { if (ev.data) ingest(ev.data); else paint(); } } return; }
      if (t === 'card') { if (eh) { prefHost = eh; if (eh !== host) attach(eh); } if (anyOpen()) { if (ev.data) ingest(ev.data); else paint(); } else resetShift(); schedulePoll(); return; }
      if (t === 'mount' || t === 'render') { if (!eh || !host || eh === host || (!anyOpen() && !prefHost)) { if (eh && !prefHost) prefHost = eh; attach(eh || undefined); ingest(ev.data || null); } }
    };
    safe(() => { win[EXT_KEY] = extHandler; });

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      clrPoll();
      while (globOffs.length) safe(globOffs.pop());
      safe(() => {
        if (win[EXT_KEY] === extHandler) { if (prevExt) win[EXT_KEY] = prevExt; else delete win[EXT_KEY]; }
        if (win[INST_KEY] === api) delete win[INST_KEY];
        if (G[INST_KEY] === api) delete G[INST_KEY];
      });
      detach();
      prefHost = null;
      if (singleton === api) singleton = null;
    }

    const api = { sync, setVialEnabled() {}, setActiveHost, getActiveHost: () => host || null, getDebugState, destroy };
    if (!options.allowMultiple) { singleton = api; safe(() => { win[INST_KEY] = api; G[INST_KEY] = api; }); }
    if (!isTelOff()) void sync();
    schedulePoll();
    return api;
  }

  return { HOST_ID, PRISM_HOST_ID, detectCamp, formatTokens, formatResetDuration, resolveComposerStrings, mountPulseVialBridge };
});
