'use strict';
// Obsidian Prism — Direction A Composer Bridge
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
    translate: 'no', 'data-translate': 'no', 'data-no-translate': 'true', 'data-ag-no-i18n': '',
    'data-ag-i18n-skip': '1', 'data-ag-no-tr': '1', 'data-ag-localization-skip': 'true',
    'data-agy-no-translate': 'true', 'data-antigravity-zh-skip': '1', 'data-ag-owned': '1',
  });

  // 8-language fallback strings aligned with i18n-locales.js UI_TABLE (yue -> zh-CN)
  const STR_KEYS = [
    'ctxTitle','ctxAriaTpl','quota5hTitle','quotaWeeklyTitle','quotaLeftTpl','cacheHitTpl',
    'resetInTpl','resetSoon','weeklyTpl','subagentTpl','subagentCountTpl','compactBtn','refreshBtn',
    'compactInserted','compactCopied','speedTitle','speedLatestLabel','speedAvgLabel','speedEffortLabel',
    'speedTpsLabel','speedTtftLabel','speedModelLabel','quotaFallback',
  ];
  const FALLBACK_ROWS = {
    'zh-CN': ['上下文','上下文已用 {0}%','5 小时额度','周额度','剩 {0}%','缓存命中 {0}%','{0}后重置','即将重置','本周剩 {0}%','主会话 {0} · 子代理({1}) {2}','子代理 · {0}','压缩上下文（/compact）','刷新用量','已填入 /compact','已复制 /compact','生成速度','最近一轮','平均速度','推理强度','输出速度','首字延迟','当前模型','模型配额'],
    'zh-TW': ['上下文','上下文已用 {0}%','5 小時額度','週額度','剩 {0}%','快取命中 {0}%','{0}後重設','即將重設','本週剩 {0}%','主會話 {0} · 子代理({1}) {2}','子代理 · {0}','壓縮上下文（/compact）','重新整理用量','已填入 /compact','已複製 /compact','生成速度','最近一輪','平均速度','推理強度','輸出速度','首字延遲','目前模型','模型配額'],
    en: ['Context','Context used {0}%','5-hour quota','Weekly quota','{0}% left','Cache hit {0}%','resets in {0}','Resetting soon','Weekly {0}% left','Main {0} · Subagents({1}) {2}','Subagents · {0}','Compact context (/compact)','Refresh usage','Inserted /compact','Copied /compact','Generation speed','Latest turn','Average speed','Reasoning effort','Speed','TTFT','Active model','Quota'],
    ja: ['コンテキスト','コンテキスト使用率 {0}%','5時間クォータ','週間クォータ','残り {0}%','キャッシュ命中 {0}%','{0}後にリセット','まもなくリセット','今週残り {0}%','メイン {0} · サブ({1}) {2}','サブ · {0}','/compact でコンテキストを圧縮','使用量を更新','/compact を入力済み','/compact をコピー済み','生成速度','直近のターン','平均速度','推論強度','速度','初回応答','現在のモデル','クォータ'],
    ko: ['컨텍스트','컨텍스트 사용량 {0}%','5시간 할당량','주간 할당량','남음 {0}%','캐시 적중 {0}%','{0} 후 초기화','곧 초기화','이번 주 남음 {0}%','메인 {0} · 서브({1}) {2}','서브 · {0}','/compact로 컨텍스트 압축','사용량 새로고침','/compact 입력됨','/compact 복사됨','생성 속도','최근 턴','평균 속도','추론 강도','속도','첫 토큰 지연','현재 모델','할당량'],
    es: ['Contexto','Contexto usado {0}%','Cuota de 5 horas','Cuota semanal','{0}% restante','Caché {0}%','reinicio en {0}','Pronto','Semanal {0}% restante','Principal {0} · Sub({1}) {2}','Sub · {0}','Compactar contexto (/compact)','Actualizar uso','/compact insertado','/compact copiado','Velocidad','Último turno','Velocidad media','Esfuerzo','Velocidad','TTFT','Modelo activo','Cuota'],
    fr: ['Contexte','Contexte utilisé {0}%','Quota 5 heures','Quota hebdo','{0} % restant','Cache {0} %','reset dans {0}','Bientôt','Semaine {0} % restant','Principal {0} · Sous({1}) {2}','Sous · {0}','Compacter le contexte (/compact)',"Actualiser l'usage",'/compact inséré','/compact copié','Débit','Dernier tour','Vitesse moyenne','Effort','Débit','TTFT','Modèle actif','Quota'],
    de: ['Kontext','Kontext belegt {0}%','5-Stunden-Kontingent','Wochenkontingent','{0}% übrig','Cache-Treffer {0}%','Reset in {0}','Bald','Woche {0}% übrig','Haupt {0} · Sub({1}) {2}','Sub · {0}','Kontext komprimieren (/compact)','Nutzung aktualisieren','/compact eingefügt','/compact kopiert','Geschwindigkeit','Letzte Runde','Durchschnitt','Denkaufwand','Rate','TTFT','Aktives Modell','Kontingent'],
  };

  // Standalone Direction A CSS fallback.
  const CSS = `:host{--s2:var(--ag-ui-surface-2,#1C1C21);--bd:var(--ag-ui-border,rgba(255,255,255,.08));--hv:var(--ag-ui-hover,rgba(255,255,255,.06));--fg:var(--ag-ui-fg,#EDEDEF);--f2:var(--ag-ui-fg-secondary,#A1A1AA);--fm:var(--ag-ui-fg-muted,#8E8E97);--ac:var(--ag-ui-accent,#6EA0F7);--wn:var(--ag-ui-warn,#E2A336);--dg:var(--ag-ui-danger,#E06C65);--mc:var(--ac);--gk:var(--ag-ui-glow-k,1);--tr:color-mix(in srgb,var(--fg) 8%,transparent);--fb:var(--ag-ui-fs-body,12px);--fx:var(--ag-ui-fs-meta,11px);font-family:var(--ag-ui-font-sans,'Google Sans Flex',system-ui,sans-serif)!important;font-variant-numeric:tabular-nums;color:var(--fg)}
:host([data-pv-warn="1"]){--mc:var(--wn)}:host([data-pv-crit="1"]){--mc:var(--dg)}
[hidden],:host([data-layout="blocked"])>.bar,:host([data-ag-ui-tier~="1"]) .bar>[data-card="speed"],:host([data-ag-ui-tier~="2"]) .bar>[data-card="context"]>:not(.context-ring),.bar>:is([data-card="cache"],[data-card="five"],[data-card="week"],.dot),.chip>:is(.rounds,.context-label,.sub-badge,.cat-badge),.chip~.chip::before,.context-ring::after,#context-card:not([data-ag-ui-ctx-card="1"])>:not([data-ag-cs-pulse-injected="1"]):not(#context-track),#speed-card:not([data-ag-ui-spd-card="1"])>:not([data-ag-cs-pulse-injected="1"]){display:none!important;content:none!important}
.bar{display:inline-flex;align-items:center;gap:8px}.chip{border:0!important;box-shadow:none!important}
.chip[data-card="speed"]{gap:4px!important;color:var(--fm)!important;background:0 0!important;font-size:var(--fx)!important}
.chip[data-card="context"]{height:26px!important;padding:0 8px 0 6px!important;border-radius:13px!important;background:var(--hv)!important;color:var(--fg)!important;font-size:var(--fb)!important;font-weight:500!important;gap:6px}
.context-ring{width:13px!important;height:13px!important;display:inline-flex!important;background:none!important;mask:none!important}.context-ring>svg{width:13px;height:13px;display:block;overflow:visible}
.ag-ring-track,.ag-ring-fill{fill:none;stroke-width:1.6}.ag-ring-track{stroke:var(--bd)}.ag-ring-fill{stroke:var(--mc);stroke-linecap:round;transform:rotate(-90deg);transform-origin:6.5px 6.5px}
:host([data-ag-ui-tier~="2"]) .bar>[data-card="context"]{width:26px!important;min-width:26px!important;padding:0!important;gap:0!important}
#context-card,#speed-card{width:min(248px,calc(100vw - 24px))!important;padding:8px 10px 10px!important;border:1px solid var(--bd)!important;border-radius:var(--ag-ui-r-xl,16px)!important;background:var(--s2)!important;backdrop-filter:none!important;box-shadow:var(--ag-ui-shadow-card,0 16px 40px rgba(0,0,0,.5))!important;color:var(--fg)!important;transform:translateX(var(--pv-cx,0px))!important}
:is(#context-card,#speed-card,.q-sec,.q-l):not([hidden]),.q-i{display:flex!important;flex-direction:column!important;gap:8px!important}.q-i{gap:4px!important}
.ctx-h,.spd-h{display:grid;grid-template-columns:24px 1fr 24px;align-items:center}
.c-ico{appearance:none;width:24px;height:24px;padding:0;border:0;border-radius:7px;background:0 0;color:var(--fm);display:grid;place-items:center;cursor:pointer}
.c-ico:hover{background:var(--hv);color:var(--fg)}.c-ico>svg{width:14px;height:14px;display:block;pointer-events:none}
.ctx-cmp-ico[data-hot="1"]{color:var(--mc);background:color-mix(in srgb,var(--mc) 14%,transparent)}
.ctx-tg,.spd-tg{display:flex;flex-direction:column;align-items:center;text-align:center;min-width:0}
.ctx-p,.spd-big{font-size:14px;font-weight:var(--ag-ui-fw-strong,550);line-height:18px;color:var(--mc)}.spd-big{color:var(--ac)}
.spd-u{font-size:var(--fx);font-weight:450;color:var(--f2);margin-left:2px}
.ctx-subline,.spd-sub,.q-rh,#speed-card .spd-dl{font-size:var(--fb);line-height:16px}
.ctx-subline,.spd-sub{color:var(--f2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.q-h,.q-rh{display:flex;align-items:baseline;justify-content:space-between;gap:8px}.q-rh{flex-wrap:wrap;gap:2px 8px}.q-h,.q-i,#speed-card .spd-dl{padding:0 2px}
.q-m{flex:0 0 auto;max-width:100%;margin-left:auto;text-align:right;color:var(--f2);overflow-wrap:break-word}
.q-t,.q-c,.q-w,.ctx-sub{font-size:var(--fx);font-weight:400;line-height:14px;color:var(--fm)}.ctx-sub{text-align:center;margin-top:-2px}
#speed-card .spd-dl{display:grid!important;grid-template-columns:auto 1fr!important;gap:6px 12px!important;margin:0!important}
#speed-card .spd-dl :is(dt,dd){margin:0!important}#speed-card .spd-dl dt{color:var(--f2)!important;font-weight:400!important}
#speed-card .spd-dl dd{text-align:right!important;color:var(--fg)!important;font-weight:500!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important}
.q-n{font-weight:500;color:var(--fg);white-space:nowrap}
#context-track{position:relative!important;width:100%!important;height:8px!important;border-radius:999px!important;background:var(--tr)!important;overflow:visible!important}
#context-fill{position:absolute!important;inset:0 auto 0 0!important;max-width:100%!important;border-radius:999px!important;background:linear-gradient(90deg,color-mix(in srgb,var(--mc) 78%,transparent),var(--mc))!important;box-shadow:0 0 10px color-mix(in srgb,var(--mc) calc(35% * var(--gk)),transparent)!important}
.ctx-s{height:1px;background:var(--bd);margin:0 2px}.q-b{width:100%;height:3px;border-radius:999px;background:var(--tr);overflow:hidden}.q-f{display:block;height:100%;border-radius:inherit;background:var(--f2)}
:host(:is([data-pv-warn="1"],[data-pv-crit="1"])) #context-percent{color:var(--mc)!important}.q-i[data-quota-low="1"] .q-m{color:var(--wn)!important}.q-i[data-quota-low="1"] .q-f{background:var(--wn)!important}
.pv-cmp{appearance:none;width:100%;height:26px;border:0;border-radius:8px;background:color-mix(in srgb,var(--mc) 12%,transparent);color:var(--mc);font:500 var(--fb)/16px inherit;cursor:pointer}.pv-cmp:hover{background:color-mix(in srgb,var(--mc) 18%,transparent)}`;

  const isFn = (v) => typeof v === 'function';
  const safe = (fn) => { try { return fn(); } catch { return undefined; } };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const isFin = (v, lo = 0) => typeof v === 'number' && Number.isFinite(v) && v >= lo;
  const numOrNull = (v, lo = 0) => (isFin(v, lo) ? v : null);
  const fmtTpl = (tpl, ...vals) => String(tpl || '').replace(/\{(\d+)\}/g, (_, i) => (vals[i] != null ? String(vals[i]) : ''));
  const ga = (el, k) => el?.getAttribute?.(k) ?? null;
  const q1 = (r, s) => r?.querySelector?.(s) || null;
  const setAttrs = (el, map) => { if (el?.setAttribute) for (const [k, v] of Object.entries(map)) if (v != null && ga(el, k) !== String(v)) el.setAttribute(k, String(v)); };
  const setFlag = (el, k, on) => { if (on) setAttrs(el, { [k]: '1' }); else el?.removeAttribute?.(k); };
  const setProp = (el, k, v) => { if (el?.style?.setProperty && el.style.getPropertyValue?.(k) !== v) el.style.setProperty(k, v); };
  const setText = (el, v) => { if (el && el.textContent !== v) el.textContent = v; };
  const mkSvg = (doc, t, a) => { const n = doc.createElementNS ? doc.createElementNS('http://www.w3.org/2000/svg', t) : doc.createElement(t); setAttrs(n, a); return n; };

  const normalizeLang = (raw, win) => {
    let v = String(raw || '').trim();
    if (!v || v.toLowerCase() === 'auto') {
      const nav = (win && 'navigator' in win ? win.navigator : typeof navigator !== 'undefined' ? navigator : null);
      v = String(nav?.languages?.[0] || nav?.language || '').trim();
    }
    const core = (win && win.__agCsI18nCore) || G.__agCsI18nCore;
    if (isFn(core?.normalizeLanguage)) return core.normalizeLanguage(v, 'en');
    const s = v.toLowerCase().replace(/_/g, '-').split(/[.@]/)[0];
    if (/^(yue|zh-yue)/.test(s) || s.includes('cantonese')) return 'zh-CN';
    if (/^(zh-(tw|hant|hk|mo)|tw|hant)/.test(s)) return 'zh-TW';
    if (/^zh/.test(s)) return 'zh-CN';
    const m = s.match(/^(ja|jp|ko|kr|es|fr|de)(?:$|-)/);
    return !m ? 'en' : m[1] === 'jp' ? 'ja' : m[1] === 'kr' ? 'ko' : m[1];
  };

  function resolveComposerStrings(doc, win) {
    const lang = normalizeLang(ga(doc?.documentElement, 'data-ag-cs-lang') || '', win || G);
    const row = FALLBACK_ROWS[lang] || FALLBACK_ROWS.en;
    const loc = (win && win.__agCsLocales) || G.__agCsLocales;
    const ui = isFn(loc?.getUiStrings) ? safe(() => loc.getUiStrings(lang)) : null;
    const out = { lang };
    for (let i = 0; i < STR_KEYS.length; i++) {
      const k = STR_KEYS[i];
      out[k] = (ui && ui[`composer${k[0].toUpperCase()}${k.slice(1)}`]) || row[i];
    }
    return out;
  }

  function detectCamp(name) {
    const s = String(name || '').toLowerCase();
    return /claude|anthropic|sonnet|opus|haiku/.test(s) ? 'claude' : /gpt|openai|\bo1\b|\bo3\b|\bo4\b/.test(s) ? 'openai' : /deepseek/.test(s) ? 'deepseek' : 'gemini';
  }

  function formatTokens(n) {
    if (!isFin(n, 0)) return DASH;
    if (n >= 1e9) return `${(n / 1e9).toFixed(1).replace(/\.0$/, '')}B`;
    if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
    if (n >= 1e3) return `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}k`;
    return String(Math.round(n));
  }

  const DUR_UNITS = {
    'zh-CN': [' 天',' 小时',' 分',' 分钟',' '], 'zh-TW': [' 天',' 小時',' 分',' 分鐘',' '],
    ja: ['日','時間','分','分',''], ko: ['일','시간','분','분',' '],
    fr: [' j',' h',' min',' min',' '], de: [' T',' Std.',' Min.',' Min.',' '], en: ['d','h','m','m',' '],
  };

  function formatResetDuration(ms, lang) {
    if (!isFin(ms, 1)) return '';
    const sec = Math.max(1, Math.round(ms / 1000)), d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
    const [du, hu, mu, mOnly, sep] = DUR_UNITS[lang] || DUR_UNITS.en;
    return d > 0 ? (h > 0 ? `${d}${du}${sep}${h}${hu}` : `${d}${du}`) : h > 0 ? (m > 0 ? `${h}${hu}${sep}${m}${mu}` : `${h}${hu}`) : `${Math.max(1, m)}${mOnly}`;
  }

  const readRem = (b) => (!b || typeof b !== 'object' || b.available === false || b.disabled === true ? null : b.expired === true ? 1 : Number.isFinite(Number(b.remaining ?? b.remainingFraction)) ? clamp(Number(b.remaining ?? b.remainingFraction), 0, 1) : null);
  const readWins = (g, uc) => (!g || typeof g !== 'object' ? [] : isFn(uc?.quotaWindows) ? uc.quotaWindows(g) : [['5h', g.windows?.['5h'] || g.fiveHour], ['weekly', g.windows?.weekly || g.weekly]].filter(([, b]) => readRem(b) !== null));
  const readForecast = (b, k, uc, now) => {
    if (isFn(uc?.quotaForecast)) return uc.quotaForecast(b, k, now);
    const remaining = readRem(b);
    if (remaining === null) return null;
    const raw = b?.resetAt ?? b?.resetTime, ms = typeof raw === 'number' ? (raw > 1e11 ? raw : raw * 1000) : typeof raw === 'string' ? Date.parse(raw) : NaN;
    const resetAtMs = Number.isFinite(ms) ? ms : null;
    return { window: k, remaining, resetAtMs, resetInMs: resetAtMs !== null ? Math.max(0, resetAtMs - now) : 0 };
  };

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

  function makeSvgIcon(doc, paths) {
    const svg = mkSvg(doc, 'svg', { viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
    for (const d of paths) svg.appendChild(mkSvg(doc, 'path', { d }));
    return svg;
  }

  function updateSvgRing(ringEl, fraction, doc) {
    if (!ringEl) return;
    const f = clamp(Number(fraction) || 0, 0, 1);
    setProp(ringEl, '--used-angle', `${Math.round(f * 360)}deg`);
    let fill = q1(ringEl, '.ag-ring-fill');
    if (!fill && doc) {
      const svg = mkSvg(doc, 'svg', { width: '13', height: '13', viewBox: '0 0 13 13', 'aria-hidden': 'true', [INJ_ATTR]: '1' });
      svg.appendChild(mkSvg(doc, 'circle', { class: 'ag-ring-track', cx: '6.5', cy: '6.5', r: String(RING_R) }));
      fill = mkSvg(doc, 'circle', { class: 'ag-ring-fill', cx: '6.5', cy: '6.5', r: String(RING_R) });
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
    const rootAttr = (k) => ga(doc?.documentElement, k), isTelOff = () => rootAttr('data-ag-cs-telemetry') === 'off';
    const getStrs = () => resolveComposerStrings(doc, win);

    let dead = false, winBlur = false, pollTm = null, pollMs = 0, cmpTm = null, pSync = null, reqSeq = 0;
    let host = null, prefHost = null, sr = null, refs = null, cardObs = null, textObs = null, lastDomSig = '', lastPl = null, activeWarnKey = null;
    const hostOffs = [], globOffs = [], warnByCid = new Map(), warnByHost = new WeakMap();
    const st = {
      camp: 'gemini', critical: false, warn: false, streaming: false, usedFraction: 0, usedTokens: null,
      maxTokens: DEFAULT_MAX, model: '', tps: null, latestTps: null, ttftSeconds: null, cacheHitRate: null, sampledAt: null, taskUsage: null, groups: [], sig: '',
    };

    const CONV_SEL = '[data-testid="conversation-view"]', P_SEL = '[data-ag-prism-pulse-bar],[data-ag-prism-fallback="1"]', E_SEL = '[data-ag-pulse-bar="true"]';
    const ALL_SEL = `#${PRISM_HOST_ID},${P_SEL},#${HOST_ID},${E_SEL}`, ED_SEL = '[data-lexical-editor="true"],[contenteditable="true"],textarea';
    const TRIG_SEL = '[data-testid="model-selector-trigger"]', WATCH_IDS = ['context-percent', 'tps', 'context-tokens', 'context-model', 'context-summary'];

    const paused = () => Boolean(doc?.hidden || winBlur || rootAttr('data-ag-cs-win-blur') === '1');
    const inact = () => dead || isTelOff();
    const isConn = (n) => Boolean(n && n.isConnected !== false);
    const byId = (r, id) => (!r ? null : isFn(r.getElementById) ? r.getElementById(id) : q1(r, `#${id}`));
    const bid = (id) => byId(sr, id);
    const isOpen = (h, c) => Boolean(c && !c.hidden && ga(h, 'data-layout') !== 'blocked' && (ga(c, 'popover') == null || safe(() => c.matches?.(':popover-open')) !== false));
    const ctxOpen = () => isOpen(host, refs?.ctxCard), anyOpen = () => ctxOpen() || isOpen(host, refs?.spdCard);
    const convOf = (n) => n?.closest?.(CONV_SEL) || n?.closest?.('[data-cascade-id]') || null;
    const domCid = (h) => String(ga(h?.closest?.('[data-cascade-id]') || q1(h?.closest?.(CONV_SEL), '[data-cascade-id]'), 'data-cascade-id') || '').trim();
    const urlCid = () => win.location?.pathname?.match?.(/\/c\/([0-9a-f-]{36})/i)?.[1] || '';
    const resolveCid = (h = host) => {
      const cid = domCid(h);
      return (GUID_RE.test(cid) ? cid : (doc.querySelectorAll?.(CONV_SEL)?.length || 0) <= 1 ? urlCid() : '') || null;
    };
    const payloadCid = (pl) => pl?.conversationId || pl?.speed?.conversationId || pl?.speed?.context?.conversationId;
    const warnKey = (h, pl) => resolveCid(h) || payloadCid(pl) || h;
    const readWarn = (k) => Boolean(typeof k === 'string' ? warnByCid.get(k) : k && warnByHost.get(k));
    const writeWarn = (k, on) => {
      if (typeof k !== 'string') return void (k && warnByHost.set(k, on));
      warnByCid.delete(k); warnByCid.set(k, on);
      if (warnByCid.size > 64) warnByCid.delete(warnByCid.keys().next().value);
    };
    const resetSession = () => {
      lastPl = null; st.sig = ''; st.warn = false; st.critical = false;
      st.usedFraction = 0; st.usedTokens = null;
    };
    const syncScope = (h, pl) => {
      const k = warnKey(h, pl);
      if (k !== activeWarnKey) { activeWarnKey = k; resetSession(); st.warn = readWarn(k); }
      return k;
    };
    const isHome = () => Boolean(q1(doc, '.agy-home,[data-testid="home-greeting"]') || (win.location?.pathname && !/\/c\/[0-9a-f-]{8,}/i.test(win.location.pathname) && !q1(doc, `${CONV_SEL},[data-cascade-id]`)));
    const isUsable = (n) => Boolean(n?.shadowRoot && isConn(n) && ga(n, 'data-ag-prism-hidden') !== '1' && ga(n, 'data-layout') !== 'blocked' && n.style?.display !== 'none');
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
      const pr = collect(PRISM_HOST_ID, P_SEL), ex = collect(HOST_ID, E_SEL), all = [...pr, ...ex], ok = (n) => isUsable(n) && all.includes(n);
      return all.find((n) => isUsable(n) && (isOpen(n, byId(n.shadowRoot, 'context-card')) || isOpen(n, byId(n.shadowRoot, 'speed-card'))))
        || (ok(prefHost) ? prefHost : null) || resolveBar(doc.activeElement) || (ok(host) ? host : null)
        || pr.find(isUsable) || ex.find((n) => isUsable(n) && ga(n, 'data-scope') === 'main') || ex.find(isUsable) || ex.find((n) => Boolean(n?.shadowRoot)) || null;
    };
    const on = (t, ev, fn, cap, arr) => { if (t?.addEventListener) { t.addEventListener(ev, fn, cap); arr.push(() => t.removeEventListener?.(ev, fn, cap)); } };
    const onH = (t, ev, fn) => on(t, ev, fn, false, hostOffs);
    const clrPoll = () => { if (pollTm !== null) { clearTimeout(pollTm); pollTm = null; } pollMs = 0; };
    const clrCmp = () => { if (cmpTm !== null) { clearTimeout(cmpTm); cmpTm = null; } };
    const schedPoll = () => {
      if (inact() || options.autoPoll === false || paused()) return clrPoll();
      const ms = anyOpen() ? openPollMs : idlePollMs;
      if (pollTm !== null && ms === pollMs) return;
      clrPoll(); pollMs = ms;
      pollTm = setTimeout(() => { pollTm = null; schedPoll(); if (pollMs) void sync(); }, pollMs);
      pollTm?.unref?.();
    };
    const resetShift = () => { refs?.ctxCard?.style?.removeProperty?.('--pv-cx'); refs?.spdCard?.style?.removeProperty?.('--pv-cx'); };

    const clampCard = (el) => {
      if (!el || !isOpen(host, el)) return void (el?.style?.getPropertyValue?.('--pv-cx') && el.style.removeProperty('--pv-cx'));
      safe(() => {
        const vw = Number(win.innerWidth) || 0;
        if (vw <= 0) return;
        const cw = Math.min(248, vw - 24), cr = host?.closest?.('.surface-composer-card,[data-testid="agent-input-box"]')?.getBoundingClientRect?.();
        const maxR = cr?.right > 0 ? Math.min(vw - 12, cr.right) : vw - 12, cur = String(el.style?.getPropertyValue?.('--pv-cx') || '').trim();
        let lx = parseFloat(el.style?.left);
        if (!Number.isFinite(lx)) {
          const rx = parseFloat(el.style?.right), r = Number.isFinite(rx) ? null : el.getBoundingClientRect?.();
          lx = Number.isFinite(rx) ? vw - rx - cw : r?.width > 0 && (r.left || r.top || r.height > 0) ? r.left - (parseFloat(cur) || 0) : NaN;
        }
        if (!Number.isFinite(lx)) return;
        let s = Math.round(lx + cw > maxR ? maxR - lx - cw : lx < 12 ? 12 - lx : 0);
        if (lx + s < 12) s = Math.round(12 - lx);
        if (!s) { if (cur && cur !== '0px') el.style?.removeProperty?.('--pv-cx'); return; }
        if (cur !== `${s}px`) setProp(el, '--pv-cx', `${s}px`);
      });
    };

    const domSig = () => (sr ? WATCH_IDS.map((id) => bid(id)?.textContent || '').join('|') : '');

    function readEffort(hostEl) {
      if (!hostEl) return '';
      const conv = convOf(hostEl);
      const owner = hostEl.closest?.('[data-testid="agent-input-box"]') || hostEl.closest?.('.surface-composer-card') || hostEl.closest?.('.agy-composer-footer,[data-testid="input-box-bottom-toolbar"]');
      const tr = conv ? ((owner && conv.contains?.(owner) ? q1(owner, TRIG_SEL) : null) || q1(conv, TRIG_SEL)) : (owner ? q1(owner, TRIG_SEL) : null);
      if (!tr) return '';
      const n = ga(tr, 'data-ces-eff-label') || ga(tr, 'data-ces-orch-eff-label') ? tr : q1(tr, '[data-ces-eff-label],[data-ces-orch-eff-label]');
      return String(ga(n, 'data-ces-eff-label') || ga(n, 'data-ces-orch-eff-label') || '').trim();
    }

    function runCompact() {
      const ed = q1(convOf(host) || doc, ED_SEL) || q1(doc, ED_SEL);
      let ok = false;
      if (ed) safe(() => {
        ed.focus?.();
        if (/TEXT|INP/.test(String(ed.tagName || '').toUpperCase())) {
          ed.value = COMPACT_CMD; ed.dispatchEvent?.(new (win.Event || Event)('input', { bubbles: true })); ok = true;
        } else if (doc.execCommand?.('insertText', false, COMPACT_CMD)) ok = true;
        else { ed.textContent = COMPACT_CMD; ok = true; }
      });
      safe(() => win.navigator?.clipboard?.writeText?.(COMPACT_CMD));
      const setLbl = (m) => { if (refs?.cmpBtn) setText(refs.cmpBtn, m); if (refs?.cmpIcoBtn) setAttrs(refs.cmpIcoBtn, { title: m, 'aria-label': m }); };
      const strs = getStrs();
      clrCmp();
      setLbl(ok ? strs.compactInserted : strs.compactCopied);
      cmpTm = setTimeout(() => { cmpTm = null; if (!dead) setLbl(getStrs().compactBtn); }, 1400);
      cmpTm?.unref?.();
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

      const now = Date.now(), actG = groups.length && isFn(uc?.chooseQuotaGroup) ? safe(() => uc.chooseQuotaGroup(groups, st.model)) : null;
      const el = (t, c, a, k) => makeEl(doc, t, c, a, k);
      for (let i = 0; i < groups.length; i++) {
        const g = groups[i], wins = readWins(g, uc), w5 = wins.find(([k]) => k === '5h'), ww = wins.find(([k]) => k === 'weekly'), pri = w5 || wins[0];
        const fc = pri ? readForecast(pri[1], pri[0], uc, now) : null;
        if (!fc) continue;
        const pct = Math.round(clamp(fc.remaining * 100, 0, 100)), dur = fc.resetInMs > 0 ? formatResetDuration(fc.resetInMs, strs.lang) : '';
        const resetTxt = dur ? fmtTpl(strs.resetInTpl, dur) : fc.resetAtMs !== null ? strs.resetSoon : '';
        const pctTxt = pri[0] === 'weekly' ? fmtTpl(strs.weeklyTpl, pct) : fmtTpl(strs.quotaLeftTpl, pct);
        const fill = el('i', 'q-f', { 'data-ag-pulse-quota-fill': pri[0] });
        fill.style.width = `${pct}%`;
        const wFc = w5 && ww ? readForecast(ww[1], 'weekly', uc, now) : null;
        const gid = String(g.id || '').trim(), gnm = String(g.name || '').trim(), hay = `${gid} ${gnm}`;
        const label = isFn(uc?.quotaGroupLabel) ? uc.quotaGroupLabel(g, strs.lang)
          : /argon|wtu/i.test(hay) ? 'Gemini (Argon)' : /^gemini$/i.test(gid) || /^gemini\b/i.test(gnm) ? 'Gemini' : /claude|anthropic|gpt|openai/i.test(hay) ? 'Claude / GPT' : /gemini|google/i.test(hay) ? 'Gemini' : gnm || gid || strs.quotaFallback;
        const a = { 'data-ag-pulse-qgroup': g.id || g.name || String(i), 'data-window': pri[0] };
        if (pct <= 15) a['data-quota-low'] = '1';
        if (actG && g === actG) a['data-active-group'] = '1';
        refs.qList.appendChild(el('div', 'q-i', a, [
          el('div', 'q-rh', null, [el('span', 'q-n', { text: label }), el('span', 'q-m', { text: resetTxt ? `${pctTxt} \u00b7 ${resetTxt}` : pctTxt })]),
          el('div', 'q-b', null, [fill]),
          wFc ? el('div', 'q-w', { 'data-ag-pulse-weekly': '1', text: fmtTpl(strs.weeklyTpl, Math.round(clamp(wFc.remaining * 100, 0, 100))) }) : null,
        ]));
      }
      return true;
    }

    function paint() {
      if (dead || !host || !sr || !refs?.ctxCard) return;
      syncScope(host, lastPl);
      const strs = getStrs(), frac = clamp(st.usedFraction || 0, 0, 1), pct = Math.round(frac * 100);
      setAttrs(host, { 'data-pv-crit': st.critical ? '1' : '0' });
      setFlag(host, 'data-pv-warn', st.warn);
      setProp(host, '--pv-pct', `${(frac * 100).toFixed(1)}%`);

      setAttrs(q1(sr, '[data-card="context"]'), { 'aria-label': fmtTpl(strs.ctxAriaTpl, pct) });
      updateSvgRing(bid('context-ring'), frac, doc);
      setText(bid('context-percent'), `${pct}%`);

      const barTps = st.tps ?? st.latestTps, cardTps = st.latestTps ?? st.tps;
      const tpsEl = bid('tps'), unitEl = q1(sr, '[data-card="speed"] .speed-unit') || q1(sr, '[data-card="speed"] > span:not(.rounds)');
      if (tpsEl) { const has = isFin(barTps, 1e-6); setText(tpsEl, has ? barTps.toFixed(1) : DASH); if (unitEl) unitEl.hidden = !has; }

      if (ctxOpen()) {
        setText(refs.ctxTitle, strs.ctxTitle);
        setText(refs.ctxPct, `${pct}%`);
        setText(refs.ctxTokens, `${st.usedTokens !== null ? formatTokens(st.usedTokens) : `${pct}%`} / ${formatTokens(st.maxTokens || DEFAULT_MAX)}`);
        const fillEl = bid('context-fill');
        if (fillEl?.style) fillEl.style.width = `${(frac * 100).toFixed(1)}%`;

        const tu = st.taskUsage, sN = Number(tu?.subagents || 0);
        if (refs.ctxSub) {
          if (sN > 0) {
            const tt = (x) => (isFin(Number(x?.totalTokens), 0) ? Number(x.totalTokens) : 0);
            const own = tt(tu?.own), del = tu?.delegated ? tt(tu.delegated) : Math.max(0, tt(tu?.total) - own);
            refs.ctxSub.hidden = false;
            setText(refs.ctxSub, own + del > 0 ? fmtTpl(strs.subagentTpl, formatTokens(own), sN, formatTokens(del)) : fmtTpl(strs.subagentCountTpl, sN));
          } else { refs.ctxSub.hidden = true; setText(refs.ctxSub, ''); }
        }

        const hasQ = renderQuotas(strs), warnOn = Boolean(st.warn || st.critical);
        if (refs.cmpIcoBtn) {
          setFlag(refs.cmpIcoBtn, 'data-hot', warnOn);
          if (!cmpTm) setAttrs(refs.cmpIcoBtn, { title: strs.compactBtn, 'aria-label': strs.compactBtn });
        }
        setAttrs(refs.refBtn, { title: strs.refreshBtn, 'aria-label': strs.refreshBtn });
        if (refs.cmpBtn) { refs.cmpBtn.hidden = !warnOn; setAttrs(refs.cmpBtn, { title: COMPACT_CMD }); if (!cmpTm) setText(refs.cmpBtn, strs.compactBtn); }
        if (refs.ctxSep) refs.ctxSep.hidden = !hasQ;
        clampCard(refs.ctxCard);
      }

      if (refs.spdCard && isOpen(host, refs.spdCard)) {
        const hasL = isFin(cardTps, 1e-6), avgTps = st.tps ?? st.latestTps, mdl = st.model || DASH;
        setText(refs.spdRate, hasL ? cardTps.toFixed(1) : DASH);
        if (refs.spdUnit) refs.spdUnit.hidden = !hasL;
        setText(refs.spdLatLbl, strs.speedLatestLabel);
        setText(refs.spdModelVal, mdl);
        setText(bid('speed-model'), mdl);
        setText(refs.spdAvgLbl, strs.speedAvgLabel);
        setText(refs.spdAvgVal, isFin(avgTps, 1e-6) ? `${avgTps.toFixed(1)} tok/s` : DASH);
        setText(refs.spdTtftLbl, strs.speedTtftLabel);
        setText(refs.spdTtftVal, isFin(st.ttftSeconds, 0) ? `${st.ttftSeconds.toFixed(st.ttftSeconds < 10 ? 2 : 1)}s` : DASH);
        const eff = readEffort(host);
        if (refs.spdEffLbl && refs.spdEffVal) {
          refs.spdEffLbl.hidden = refs.spdEffVal.hidden = !eff;
          setText(refs.spdEffLbl, strs.speedEffortLabel);
          setText(refs.spdEffVal, eff);
        }
        clampCard(refs.spdCard);
      }

      lastDomSig = domSig();
    }

    function ingest(pl) {
      const prevKey = activeWarnKey, cid = resolveCid();
      if (payloadCid(pl) && cid && payloadCid(pl) !== cid) return paint();
      const wk = syncScope(host, pl || lastPl);
      if (pl) lastPl = pl;
      const src = pl || lastPl, sp = src?.speed || null, ctx = sp?.context || null, scope = convOf(host) || doc;
      const numOf = (id) => { const m = (bid(id)?.textContent || '').match(/(\d+(?:\.\d+)?)/); return m ? Number(m[1]) : null; };
      const pm = (bid('context-percent')?.textContent || '').match(/(\d+(?:\.\d+)?)\s*%/) || (bid('context-fill')?.style?.width || '').match(/(\d+(?:\.\d+)?)\s*%/);
      const domF = pm ? Number(pm[1]) / 100 : null, apiF = numOrNull(ctx?.usedFraction, 0);
      const rawF = apiF ?? (prevKey && prevKey !== wk ? null : domF), hasFrac = rawF !== null, uf = rawF ?? st.usedFraction;
      const maxT = ctx?.maxTokens > 0 ? ctx.maxTokens : DEFAULT_MAX, apiU = numOrNull(ctx?.usedTokens, 0);
      const usedT = apiU ?? (hasFrac ? Math.round(uf * maxT) : null);
      const mb = q1(scope || doc, TRIG_SEL) || q1(doc, TRIG_SEL), okS = (s) => (s && s !== DASH ? s : '');
      const model = okS(ctx?.model) || okS(sp?.model) || okS(bid('context-model')?.textContent?.trim()) || okS(ga(mb, 'aria-label')) || okS(mb?.textContent?.trim()) || st.model || '';
      const pick = (v, id) => (pl ? numOrNull(v, 0) ?? numOf(id) : numOf(id) ?? numOrNull(v, 0));
      const tps = pick(sp?.tps, 'tps'), latestTps = pick(sp?.latestTps, 'latest-rate') ?? tps, ttftSeconds = pick(sp?.ttftSeconds, 'ttft');
      const cacheHitRate = isFin(sp?.cache?.hitRate, 0) ? sp.cache.hitRate : numOrNull(sp?.cacheHitRate, 0);
      const taskUsage = sp?.taskUsage || st.taskUsage || null;
      const groups = Array.isArray(src?.groups) ? src.groups : st.groups, sampledAt = ctx?.sampledAt || sp?.savedAt || null;
      const sig = `${sampledAt || ''}|${usedT ?? ''}|${sp?.rounds ?? ''}|${uf.toFixed(4)}|${tps ?? ''}`, changed = Boolean(st.sig && st.sig !== sig);
      st.sig = sig;
      const ts = sampledAt ? Number(sampledAt) || Date.parse(sampledAt) : NaN;
      const stopBtn = Boolean(q1(scope, '[data-testid="stop-button"],[data-testid="cancel-button"],[data-testid="input-cancel-button"]'));
      const prevWarn = readWarn(wk);
      const nextWarn = hasFrac ? (prevWarn ? uf > 0.78 : uf >= 0.8) : prevWarn;
      if (hasFrac) writeWarn(wk, nextWarn);

      Object.assign(st, {
        usedFraction: uf, usedTokens: usedT, maxTokens: maxT, model, camp: detectCamp(model),
        critical: uf >= 0.85, warn: nextWarn,
        tps, latestTps, ttftSeconds, cacheHitRate, sampledAt, taskUsage, groups,
        streaming: Boolean((latestTps > 0 && ((Number.isFinite(ts) && Math.abs(Date.now() - ts) <= 12000) || changed)) || stopBtn),
      });
      paint();
    }

    function detach() {
      clrCmp(); cardObs?.disconnect?.(); textObs?.disconnect?.(); cardObs = textObs = null;
      while (hostOffs.length) safe(hostOffs.pop());
      for (const n of sr?.querySelectorAll?.(`[${STYLE_ATTR}="1"],[${INJ_ATTR}="1"]`) || []) safe(() => n.remove());
      resetShift();
      if (host) { host.removeAttribute?.('data-pv-warn'); host.removeAttribute?.('data-pv-crit'); host.style?.removeProperty?.('--pv-pct'); }
      host = sr = refs = activeWarnKey = null; resetSession();
    }

    function attach(th) {
      if (dead || !doc) return false;
      const h = isUsable(th) ? th : findHost(), sh = h?.shadowRoot || null;
      if (!sh) { if (host) detach(); return false; }
      if (h === host && sh === sr && isConn(refs?.ctxCard)) return true;

      detach();
      const card = byId(sh, 'context-card');
      if (!card) return false;
      for (const n of sh.querySelectorAll?.(`[${STYLE_ATTR}="1"],[${INJ_ATTR}="1"]`) || []) safe(() => n.remove());

      host = h; sr = sh;
      const spdCard = bid('speed-card'), isNat = ga(card, 'data-ag-ui-ctx-card') === '1';
      const tel = win.__agPrismTelemetry || G.__agPrismTelemetry || null;
      const cssTxt = !isNat
        ? (tel?.DIRECTION_A_CSS && tel?.EXTERNAL_OVERRIDE_CSS ? `${tel.DIRECTION_A_CSS}\n${tel.EXTERNAL_OVERRIDE_CSS}` : CSS)
        : (!q1(sr, 'style[data-ag-ui-shadow="1"]') ? (tel?.DIRECTION_A_CSS || CSS) : '');
      if (cssTxt) sr.appendChild(makeEl(doc, 'style', '', { [STYLE_ATTR]: '1', text: cssTxt }));

      const el = (t, c, a, k) => makeEl(doc, t, c, a, k);
      const inj = (t, c, a, k) => el(t, c ? `${c} notranslate` : 'notranslate', { ...NO_TR_ATTRS, [INJ_ATTR]: '1', ...a }, k);
      const AH = { 'aria-hidden': 'true' };

      if (!isNat) {
        const head = inj('div', 'ctx-h', null, [
          inj('button', 'c-ico ctx-cmp-ico', { type: 'button', 'data-ag-pulse-compact-icon': '1' }, [makeSvgIcon(doc, ['M2.5 6.5h4v-4M13.5 9.5h-4v4M6.5 6.5L2 2M9.5 9.5L14 14'])]),
          el('div', 'ctx-tg', null, [
            el('span', 'ctx-p', { 'data-ag-pulse-ctx-pct': '1' }),
            el('span', 'ctx-subline', null, [el('span', 'ctx-t'), el('span', 'ctx-dot', { ...AH, text: ' \u00b7 ' }), el('span', 'ctx-k', { 'data-ag-pulse-capacity': '1' })]),
          ]),
          inj('button', 'c-ico ctx-ref-ico', { type: 'button', 'data-ag-pulse-refresh': '1' }, [makeSvgIcon(doc, ['M13 8a5 5 0 1 1-1.6-3.7', 'M13 2.5v2.8h-2.8'])]),
        ]);
        const trk = bid('context-track'), sub = inj('div', 'ctx-sub', { 'data-ag-pulse-subagents': '1', hidden: true });
        const cmp = inj('button', 'pv-cmp', { type: 'button', 'data-ag-pulse-compact': '1', hidden: true });
        card.insertBefore(head, trk?.parentNode === card ? trk : card.firstChild || null);
        if (trk?.parentNode === card) { card.insertBefore(sub, trk.nextSibling || null); card.insertBefore(cmp, sub.nextSibling || null); }
        else { card.appendChild(sub); card.appendChild(cmp); }
        card.appendChild(inj('div', 'ctx-s', { hidden: true }));
        card.appendChild(inj('section', 'q-sec', { 'data-ag-pulse-quotas': '1', hidden: true }, [
          el('div', 'q-h', null, [el('span', 'q-t'), el('span', 'q-c', { 'data-ag-pulse-cache': '1', hidden: true })]),
          el('div', 'q-l', { 'data-ag-pulse-qrows': '1' }),
        ]));
      }

      const q = (s) => q1(card, s);
      refs = {
        ctxCard: card, spdCard, cmpIcoBtn: q('.ctx-cmp-ico'), refBtn: q('.ctx-ref-ico'),
        ctxTitle: q('.ctx-t'), ctxPct: q('.ctx-p') || bid('context-summary'),
        ctxTokens: q('.ctx-k') || bid('context-tokens'), ctxSub: q('.ctx-sub'), ctxSep: q('.ctx-s'),
        qSec: q('.q-sec'), qTitle: q('.q-t'), qCache: q('.q-c'), qList: q('.q-l'), cmpBtn: q('.pv-cmp'),
      };

      if (spdCard) {
        const qs = (s) => q1(spdCard, s), isNatSpd = ga(spdCard, 'data-ag-ui-spd-card') === '1';
        const idA = (id, a) => (bid(id) ? a : { id, ...a });
        if (!isNatSpd) {
          const head = inj('div', 'spd-h', null, [
            el('span', '', AH),
            el('div', 'spd-tg', null, [
              el('span', 'spd-big', null, [el('span', 'spd-rate', { text: DASH }), el('small', 'spd-u', { 'data-ag-pulse-spd-unit': '1', hidden: true, text: 'tok/s' })]),
              el('span', 'spd-sub', null, [el('span', 'spd-lat'), el('span', 'spd-dot', { ...AH, text: ' \u00b7 ' }), el('span', 'spd-mdl', idA('speed-model', { text: DASH }))]),
            ]),
            el('span', '', AH),
          ]);
          const dl = inj('dl', 'spd-dl', { 'data-ag-pulse-spd-dl': '1' }, [
            el('dt', '', { 'data-fb-i18n': 'speedAvgLabel' }),
            el('dd', 'spd-avg', idA('avg-rate', { text: DASH })),
            el('dt', '', { 'data-fb-i18n': 'speedTtftLabel' }),
            el('dd', 'spd-ttft', { text: DASH }),
            el('dt', '', { 'data-ag-pulse-effort-lbl': '1', hidden: true }),
            el('dd', 'spd-eff', idA('speed-effort', { 'data-ag-pulse-effort-val': '1', hidden: true })),
          ]);
          spdCard.insertBefore(head, spdCard.firstChild || null);
          spdCard.insertBefore(dl, head.nextSibling || null);
        }
        const dlScope = isNatSpd ? spdCard : (qs('dl.spd-dl') || spdCard);
        const sp = (id, sel, sc = spdCard) => (isNatSpd ? bid(id) : q1(sc, sel) || bid(id));
        Object.assign(refs, {
          spdRate: sp('latest-rate', '.spd-rate'), spdUnit: qs('[data-ag-pulse-spd-unit="1"]'),
          spdLatLbl: qs('.spd-lat,[data-fb-i18n="speedLatestLabel"]'),
          spdAvgLbl: q1(dlScope, '[data-fb-i18n="speedAvgLabel"]'), spdAvgVal: sp('avg-rate', '.spd-avg', dlScope) || bid('latest-rate'),
          spdTtftLbl: q1(dlScope, '[data-fb-i18n="speedTtftLabel"]'), spdTtftVal: sp('ttft', '.spd-ttft', dlScope),
          spdModelVal: sp('speed-model', '.spd-mdl'),
          spdEffLbl: q1(dlScope, '[data-ag-pulse-effort-lbl="1"]'), spdEffVal: sp('speed-effort', '.spd-eff', dlScope),
        });
      }

      const onCmp = (e) => { e?.preventDefault?.(); e?.stopPropagation?.(); runCompact(); };
      onH(refs.cmpIcoBtn, 'click', onCmp);
      onH(refs.cmpBtn, 'click', onCmp);
      onH(refs.refBtn, 'click', (e) => { e?.preventDefault?.(); e?.stopPropagation?.(); void sync(); });
      onH(q1(sr, '[data-card="context"]'), 'click', () => { void sync(); });
      onH(q1(sr, '[data-card="speed"]'), 'click', () => { paint(); });
      onH(card, 'toggle', () => { if (ctxOpen()) { paint(); void sync(); } else resetShift(); schedPoll(); });
      onH(spdCard, 'toggle', () => { if (isOpen(host, spdCard)) paint(); else resetShift(); schedPoll(); });

      if (isFn(win.MutationObserver)) {
        let wasOpen = anyOpen(), wasOff = isTelOff();
        cardObs = new win.MutationObserver(() => {
          if (rootAttr('data-ag-cs-win-blur') !== '1') winBlur = false;
          if (isTelOff()) { clrPoll(); wasOff = true; return; }
          const openNow = anyOpen();
          if (paused()) { clrPoll(); if (openNow && !wasOpen) paint(); wasOpen = openNow; wasOff = true; return; }
          paint();
          if ((openNow && !wasOpen) || wasOff) void sync();
          wasOpen = openNow; wasOff = false; schedPoll();
        });
        for (const [t, f] of [
          [card, ['hidden']], [spdCard, ['hidden']], [host, ['data-layout', 'data-ag-ui-tier', 'data-t', 'class']],
          [doc.documentElement, ['data-ag-cs-telemetry', 'data-ag-cs-lang', 'data-ag-cs-win-blur', 'data-ag-cs-theme', 'data-ag-cs-model-camp', 'class']],
          [doc.body, ['class']],
        ]) if (t) safe(() => cardObs.observe(t, { attributes: true, attributeFilter: f }));

        lastDomSig = domSig();
        textObs = new win.MutationObserver(() => { if (!inact() && host) { const ns = domSig(); if (ns !== lastDomSig) { lastDomSig = ns; ingest(null); } } });
        for (const id of WATCH_IDS) { const n = bid(id); if (n) safe(() => textObs.observe(n, { childList: true, characterData: true, subtree: true })); }
      }

      ingest(null); return true;
    }

    const race = (p, ms) => new Promise((r) => { const k = setTimeout(() => r(null), ms); k?.unref?.(); const d = (v) => { clearTimeout(k); r(v || null); }; Promise.resolve(p).then(d, () => d(null)); });
    const fetchBridge = (cid) => {
      const m = win.__agPrismMetricsBridge, input = { conversationId: cid, force: false };
      if (isFn(m?.getMetrics)) return race(safe(() => m.getMetrics(input)), 2000);
      const callFn = win.__agPrismMetricsCall;
      if (!isFn(callFn)) return Promise.resolve(null);
      return race(new Promise((resolve) => {
        const id = 9e8 + ++reqSeq, prev = win.__agPrismMetricsResolve;
        const cb = (rId, data) => { if (rId === id) { if (win.__agPrismMetricsResolve === cb) win.__agPrismMetricsResolve = prev; resolve(data); } else if (isFn(prev)) prev(rId, data); };
        win.__agPrismMetricsResolve = cb;
        safe(() => callFn(JSON.stringify({ id, input })));
      }), 2000);
    };

    async function sync() {
      if (inact()) { clrPoll(); return getDebugState(); }
      if (!attach()) return getDebugState();
      if (pSync) return pSync;
      const ah = win.agPulseHost, reqHost = host, cid = resolveCid(reqHost);
      pSync = (async () => {
        let res = null, err = false;
        if (isFn(ah?.getMetrics)) {
          res = await race((async () => ah.getMetrics({ conversationId: cid, force: false }))().catch(() => { err = true; return null; }), 1800);
          if (!res && err) res = await race(safe(() => ah.getMetrics()), 600);
        }
        if ((!res || !res.groups?.length) && !ah?.__prismFallback) {
          const fb = await fetchBridge(cid);
          if (fb) res = res ? { ...fb, ...res, groups: res.groups?.length ? res.groups : fb.groups, speed: { ...fb.speed, ...res.speed, taskUsage: res.speed?.taskUsage || fb.speed?.taskUsage } } : fb;
        }
        if (!inact() && host === reqHost && resolveCid(reqHost) === cid) ingest(res || null);
        pSync = null;
        return getDebugState();
      })();
      return pSync;
    }

    const setActiveHost = (t) => {
      if (dead) return host || null;
      const hit = resolveBar(t);
      if (!hit) return host || null;
      prefHost = hit;
      if (hit !== host) { attach(hit); void sync(); }
      return hit;
    };

    const getDebugState = () => ({
      ...st, attached: Boolean(host && sr && isConn(host)), rafActive: false,
      pollSuspended: Boolean(paused() || isTelOff() || options.autoPoll === false), pollIntervalMs: pollMs,
      cardOpen: ctxOpen(), speedCardOpen: isOpen(host, refs?.spdCard),
      quotaGroups: Array.isArray(st.groups) ? st.groups.length : 0,
    });

    const onVis = () => { if (!dead) { if (paused()) clrPoll(); else if (!isTelOff()) { void sync(); schedPoll(); } } };
    const onAct = (e) => {
      if (inact()) return;
      const hit = resolveBar(e?.target);
      if (hit && hit !== host) { prefHost = hit; if (!anyOpen() || hit === e?.target || hit.contains?.(e?.target)) { attach(hit); void sync(); } }
    };
    for (const [t, ev, fn, cap] of [
      [doc, 'visibilitychange', onVis, false], [doc, 'pointerdown', onAct, true], [doc, 'focusin', onAct, true],
      [win, 'blur', () => { winBlur = true; onVis(); }, false], [win, 'focus', () => { winBlur = false; onVis(); }, false],
      [doc, 'keydown', () => { winBlur = false; }, true],
    ]) on(t, ev, fn, cap, globOffs);

    const prevExt = win[EXT_KEY];
    const extHandler = (ev) => {
      safe(() => prevExt?.(ev));
      if (inact() || !ev) return;
      const eh = isUsable(ev.host) ? ev.host : null, t = ev.event;
      if (t === 'dispose') { if (eh && eh !== host) { if (prefHost === eh) prefHost = null; return; } detach(); if (findHost()) attach(); return; }
      if (t === 'focus') { if (eh) { prefHost = eh; if (eh !== host && !anyOpen()) { attach(eh); ingest(ev.data || null); } else if (anyOpen()) { if (ev.data) ingest(ev.data); else paint(); } } return; }
      if (t === 'card') { if (eh) { prefHost = eh; if (eh !== host) attach(eh); } if (anyOpen()) { if (ev.data) ingest(ev.data); else paint(); } else resetShift(); schedPoll(); return; }
      if (t === 'mount' || t === 'render') { if (!eh || !host || eh === host || (!anyOpen() && !prefHost)) { if (eh && !prefHost) prefHost = eh; attach(eh || undefined); ingest(ev.data || null); } }
    };
    safe(() => { win[EXT_KEY] = extHandler; });

    function destroy() {
      if (dead) return;
      dead = true; clrPoll();
      while (globOffs.length) safe(globOffs.pop());
      safe(() => {
        if (win[EXT_KEY] === extHandler) { if (prevExt) win[EXT_KEY] = prevExt; else delete win[EXT_KEY]; }
        if (win[INST_KEY] === api) delete win[INST_KEY];
        if (G[INST_KEY] === api) delete G[INST_KEY];
      });
      detach(); prefHost = null; warnByCid.clear();
      if (singleton === api) singleton = null;
    }

    const api = { sync, setVialEnabled() {}, setActiveHost, getActiveHost: () => host || null, getDebugState, destroy };
    if (!options.allowMultiple) { singleton = api; safe(() => { win[INST_KEY] = api; G[INST_KEY] = api; }); }
    if (!isTelOff()) void sync();
    schedPoll();
    return api;
  }

  return { HOST_ID, PRISM_HOST_ID, detectCamp, formatTokens, formatResetDuration, resolveComposerStrings, mountPulseVialBridge };
});
