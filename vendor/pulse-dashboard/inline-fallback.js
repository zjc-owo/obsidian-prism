(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(root);
  } else {
    try { root.__agPrismTelemetry?.destroy?.(); } catch {}
    if (typeof window !== 'undefined' && window !== root) {
      try { window.__agPrismTelemetry?.destroy?.(); } catch {}
    }
    const api = factory(root);
    root.__agPrismTelemetry = api;
    if (typeof window !== 'undefined') window.__agPrismTelemetry = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function (globalRoot) {
  'use strict';
  const isFn = (v) => typeof v === 'function';

  const BAR_ID = 'ag-pulse-status-bar';
  const PRISM_BAR_ID = 'ag-prism-pulse-bar';
  const PRISM_BAR_ATTR = 'data-ag-prism-pulse-bar';
  const FALLBACK_ATTR = 'data-ag-prism-fallback';
  const HID_ATTR = 'data-ag-prism-hidden';
  const METRICS_BINDING = '__agPrismMetricsCall';
  const WAIT_MS = 1500;
  const GRACE_MS = 3500;
  const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const RING_R = 5;
  const RING_C = 2 * Math.PI * RING_R;
  const DASH = '\u2014';

  const FT_TIER_ATTR = 'data-t';
  const BAR_TIER_ATTR = 'data-ag-ui-tier';
  const TIER_STYLE_ATTR = 'data-pt';
  const FT_TIER_VALS = ['0', '1', '1 2', '1 2 3', '1 2 3 4', '1 2 3 4 5'];
  const BAR_TIER_VALS = ['0', '1', '1 2'];

  const TIER_CSS = `
[hidden] { display: none !important; }
.bar > :is([data-card="cache"], [data-card="five"], [data-card="week"], .dot),
.bar .chip > :is(.rounds, .context-label, .sub-badge, .cat-badge) { display: none !important; }
:host([data-ag-ui-tier~="1"]) .bar > [data-card="speed"] { display: none !important; }
:host([data-ag-ui-tier~="2"]) .bar > [data-card="context"] {
  width: 26px !important;
  min-width: 26px !important;
  padding: 0 !important;
  gap: 0 !important;
  justify-content: center !important;
}
:host([data-ag-ui-tier~="2"]) .bar > [data-card="context"] > :not(.context-ring) { display: none !important; }
`;

  // Readable Direction A Shadow DOM CSS using --ag-ui-* card tokens (16px radius, 248px card shell, soft meter glow).
  const CSS = `
:host, *, ::before, ::after { box-sizing: border-box; }
:host {
  --s2: var(--ag-ui-surface-2, #1C1C21);
  --bd: var(--ag-ui-border, rgba(255, 255, 255, .08));
  --bs: var(--ag-ui-border-strong, rgba(255, 255, 255, .14));
  --hv: var(--ag-ui-hover, rgba(255, 255, 255, .06));
  --fg: var(--ag-ui-fg, #EDEDEF);
  --f2: var(--ag-ui-fg-secondary, #A1A1AA);
  --fm: var(--ag-ui-fg-muted, #8E8E97);
  --ac: var(--ag-ui-accent, #6EA0F7);
  --wn: var(--ag-ui-warn, #E2A336);
  --dg: var(--ag-ui-danger, #E06C65);
  --mc: var(--ac);
  --gk: var(--ag-ui-glow-k, 1);
  --tr: color-mix(in srgb, var(--fg) 8%, transparent);
  --ft: var(--ag-ui-fs-title, 12.5px);
  --fb: var(--ag-ui-fs-body, 12px);
  --fx: var(--ag-ui-fs-meta, 11px);
  --ws: var(--ag-ui-fw-strong, 550);
  --wm: var(--ag-ui-fw-medium, 450);
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  position: relative;
  font-family: var(--ag-ui-font-sans, 'Google Sans Flex', 'Google Sans', 'PingFang SC', 'Noto Sans SC', 'Inter', -apple-system, system-ui, sans-serif);
  font-variant-numeric: var(--ag-ui-font-num, tabular-nums);
  color: var(--fg);
  user-select: none;
  z-index: 20;
}
:host([data-pv-warn="1"]) { --mc: var(--wn); }
:host([data-pv-crit="1"]) { --mc: var(--dg); }
:host([hidden]), .card[hidden], :host([data-layout="blocked"]) > .bar { display: none !important; }
:host([data-layout="blocked"]) {
  position: fixed !important; left: -9999px !important; top: -9999px !important;
  width: 0 !important; height: 0 !important; margin: 0 !important; padding: 0 !important;
  overflow: hidden !important; visibility: hidden !important; pointer-events: none !important;
}
.bar { display: inline-flex; align-items: center; gap: 8px; flex: 0 0 auto; }
.bar .chip {
  display: inline-flex; align-items: center; flex: 0 0 auto; white-space: nowrap;
  border: 0; background-image: none; box-shadow: none; font-family: inherit;
  font-variant-numeric: tabular-nums; cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}
.bar .chip ~ .chip { margin-left: 0; }
.bar .chip ~ .chip::before { content: none; display: none; }
.bar .chip[data-card="speed"] {
  gap: 4px; height: 26px; padding: 0 6px; border-radius: var(--ag-ui-r-sm, 8px);
  background-color: transparent; color: var(--fm);
  font-size: var(--fx); line-height: 15px; font-weight: 400;
}
.bar .chip[data-card="speed"] :is(strong, span) { font: inherit; color: inherit; opacity: 1; }
.bar .chip[data-card="speed"]:is(:hover, [aria-expanded="true"]) {
  background-color: var(--hv); color: var(--f2);
}
.bar .chip[data-card="context"] {
  justify-content: center; gap: 6px; height: 26px; min-height: 26px;
  padding: 0 8px 0 6px; border-radius: 13px;
  background-color: var(--hv); color: var(--fg);
  font-size: var(--fb); line-height: 16px; font-weight: 500;
}
.bar .chip[data-card="context"] #context-percent {
  font: inherit; color: var(--fg); font-variant-numeric: tabular-nums;
}
.bar .chip[data-card="context"]:is(:hover, [aria-expanded="true"]) {
  background-color: color-mix(in srgb, var(--fg) 10%, transparent);
}
.bar .chip:focus-visible { outline: 1.5px solid var(--bs); outline-offset: -1.5px; }
.context-ring {
  width: 13px; height: 13px; display: inline-flex; align-items: center; justify-content: center;
  flex: 0 0 auto; background-color: transparent; background-image: none; mask: none; border-radius: 0;
}
.context-ring::after { content: none; display: none; }
.context-ring > svg { width: 13px; height: 13px; display: block; overflow: visible; }
.context-ring .ag-ring-track { fill: none; stroke: var(--bd); stroke-width: 1.6; }
.context-ring .ag-ring-fill {
  fill: none; stroke: var(--mc); stroke-width: 1.6; stroke-linecap: round;
  transform: rotate(-90deg); transform-origin: 6.5px 6.5px;
}
.card {
  position: absolute; right: 0; left: auto; bottom: calc(100% + 10px);
  width: min(248px, calc(100vw - 24px)); padding: 8px 10px 10px;
  border: 1px solid var(--bd); border-radius: var(--ag-ui-r-xl, 16px);
  background-color: var(--s2); background-image: none; backdrop-filter: none;
  box-shadow: var(--ag-ui-shadow-card, 0 16px 40px rgba(0, 0, 0, .5));
  color: var(--fg); font-family: inherit; font-variant-numeric: tabular-nums;
  z-index: 9999; transform: translateX(var(--pv-cx, 0px));
}
.card:not([hidden]) { display: flex; flex-direction: column; gap: 8px; }
.ctx-h, .spd-h { display: grid; grid-template-columns: 24px 1fr 24px; align-items: center; }
.c-ico {
  appearance: none; width: 24px; height: 24px; padding: 0; border: 0; border-radius: 7px;
  background-color: transparent; background-image: none; box-shadow: none;
  color: var(--fm); display: grid; place-items: center; cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}
.c-ico:hover { background-color: var(--hv); color: var(--fg); }
.c-ico:focus-visible { outline: 1.5px solid var(--bs); outline-offset: -1.5px; }
.c-ico > svg { width: 14px; height: 14px; display: block; pointer-events: none; }
:host([data-pv-warn="1"]) .ctx-cmp-ico,
:host([data-pv-crit="1"]) .ctx-cmp-ico,
.ctx-cmp-ico[data-hot="1"] {
  color: var(--mc);
  background-color: color-mix(in srgb, var(--mc) 14%, transparent);
}
.ctx-tg, .spd-tg { display: flex; flex-direction: column; align-items: center; text-align: center; min-width: 0; }
.ctx-p, .spd-big { font-size: 14px; font-weight: var(--ws); line-height: 18px; font-variant-numeric: tabular-nums; }
.ctx-p { color: var(--mc); }
.spd-big { color: var(--ac); }
.spd-u { font-size: var(--fx); font-weight: var(--wm); color: var(--f2); margin-left: 2px; }
.ctx-subline, .spd-sub {
  font-size: var(--fb); line-height: 16px; color: var(--f2); font-variant-numeric: tabular-nums;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%;
}
.track {
  position: relative; display: block; width: 100%; height: 8px; margin: 0; padding: 0;
  border: 0; border-radius: 999px; background-color: var(--tr); background-image: none;
  box-shadow: none; overflow: visible;
}
.track > i {
  position: absolute; left: 0; top: 0; bottom: 0; width: 0%; max-width: 100%; border-radius: 999px;
  background-color: transparent;
  background-image: linear-gradient(90deg, color-mix(in srgb, var(--mc) 78%, transparent), var(--mc));
  box-shadow: 0 0 10px color-mix(in srgb, var(--mc) calc(35% * var(--gk)), transparent);
  transition: width 160ms ease;
}
.ctx-sub { text-align: center; font-size: var(--fx); line-height: 14px; color: var(--fm); font-variant-numeric: tabular-nums; margin-top: -2px; }
.ctx-s { height: 1px; background-color: var(--bd); margin: 0 2px; flex: 0 0 auto; }
.q-sec, .q-l { display: flex; flex-direction: column; gap: 8px; }
.q-h { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding: 0 2px; }
.q-t, .q-c, .q-w { font-size: var(--fx); font-weight: 400; line-height: 14px; color: var(--fm); font-variant-numeric: tabular-nums; }
.q-c { white-space: nowrap; }
.q-i { display: flex; flex-direction: column; gap: 4px; padding: 0 2px; }
.q-rh { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 8px; font-size: var(--fb); line-height: 16px; }
.q-n { font-weight: 500; color: var(--fg); white-space: nowrap; }
.q-m { flex: 0 0 auto; max-width: 100%; margin-left: auto; text-align: right; color: var(--f2); font-variant-numeric: tabular-nums; white-space: normal; overflow-wrap: break-word; overflow: visible; text-overflow: clip; }
.q-b { position: relative; width: 100%; height: 3px; border-radius: 999px; background-color: var(--tr); overflow: hidden; }
.q-f { display: block; height: 100%; border-radius: inherit; background-color: var(--f2); }
:host([data-pv-warn="1"]) .bar .chip[data-card="context"] #context-percent,
:host([data-pv-crit="1"]) .bar .chip[data-card="context"] #context-percent { color: var(--mc); }
.q-i[data-quota-low="1"] .q-m { color: var(--wn); }
.q-i[data-quota-low="1"] .q-f { background-color: var(--wn); }
.pv-cmp {
  appearance: none; display: inline-flex; align-items: center; justify-content: center;
  width: 100%; height: 26px; padding: 0 10px; border: 0; border-radius: var(--ag-ui-r-sm, 8px);
  background-color: color-mix(in srgb, var(--mc) 12%, transparent); background-image: none; box-shadow: none;
  color: var(--mc); font-family: inherit; font-size: var(--fb); font-weight: 500; line-height: 16px;
  cursor: pointer; transition: background-color 120ms ease, color 120ms ease;
}
.pv-cmp:hover { background-color: color-mix(in srgb, var(--mc) 18%, transparent); }
.pv-cmp:focus-visible { outline: 1.5px solid var(--bs); outline-offset: -1.5px; }
.heading { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin: 0; font-size: var(--ft); font-weight: var(--ws); line-height: 17px; color: var(--fg); }
.heading > span:first-child { white-space: nowrap; }
dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; margin: 0; padding: 0 2px; font-size: var(--fb); line-height: 16px; font-variant-numeric: tabular-nums; }
dt { color: var(--f2); font-weight: 400; }
dd { margin: 0; text-align: right; color: var(--fg); font-weight: 500; font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
${TIER_CSS}
`;

  // Appended by pulse-vial-bridge when attaching to an external Pulse Dashboard host
  // (e.g. inline-widget.cjs) so native context-hero / quota-details yield without duplicating UI.
  const EXTERNAL_OVERRIDE_CSS = `
#context-card:not([data-ag-ui-ctx-card="1"]) > :not([data-ag-cs-pulse-injected="1"]):not(#context-track) { display: none !important; }
#speed-card:not([data-ag-ui-spd-card="1"]) > :not([data-ag-cs-pulse-injected="1"]) { display: none !important; }
#speed-card dl.spd-dl { display: grid !important; grid-template-columns: auto 1fr !important; gap: 6px 12px !important; margin: 0 !important; padding: 0 2px !important; font-size: var(--fb) !important; line-height: 16px !important; font-variant-numeric: tabular-nums !important; }
#speed-card dl.spd-dl dt { margin: 0 !important; color: var(--f2) !important; font-weight: 400 !important; font-size: inherit !important; }
#speed-card dl.spd-dl dd { margin: 0 !important; text-align: right !important; color: var(--fg) !important; font-weight: 500 !important; font-size: inherit !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; font-variant-numeric: tabular-nums !important; }
.bar .chip[data-card="speed"] { gap: 4px !important; height: 26px !important; padding: 0 6px !important; border: 0 !important; background-color: transparent !important; color: var(--fm) !important; font-size: var(--fx) !important; box-shadow: none !important; }
.bar .chip[data-card="context"] { gap: 6px !important; height: 26px !important; min-height: 26px !important; padding: 0 8px 0 6px !important; border: 0 !important; border-radius: 13px !important; background-color: var(--hv) !important; color: var(--fg) !important; font-size: var(--fb) !important; font-weight: 500 !important; box-shadow: none !important; }
.context-ring { width: 13px !important; height: 13px !important; background: none !important; mask: none !important; }
#context-card, #speed-card { width: min(248px, calc(100vw - 24px)) !important; padding: 8px 10px 10px !important; border: 1px solid var(--bd) !important; border-radius: var(--ag-ui-r-xl, 16px) !important; background-color: var(--s2) !important; background-image: none !important; backdrop-filter: none !important; box-shadow: var(--ag-ui-shadow-card, 0 16px 40px rgba(0, 0, 0, .5)) !important; color: var(--fg) !important; transform: translateX(var(--pv-cx, 0px)) !important; }
#context-card:not([hidden]), #speed-card:not([hidden]) { display: flex !important; flex-direction: column !important; gap: 8px !important; }
#context-track { width: 100% !important; height: 8px !important; margin: 0 !important; padding: 0 !important; border: 0 !important; border-radius: 999px !important; background-color: var(--tr) !important; background-image: none !important; box-shadow: none !important; overflow: visible !important; position: relative !important; }
#context-fill { position: absolute !important; left: 0 !important; top: 0 !important; bottom: 0 !important; max-width: 100% !important; border-radius: 999px !important; background-color: transparent !important; background-image: linear-gradient(90deg, color-mix(in srgb, var(--mc) 78%, transparent), var(--mc)) !important; box-shadow: 0 0 10px color-mix(in srgb, var(--mc) calc(35% * var(--gk)), transparent) !important; }
:host([data-pv-warn="1"]) .context-ring .ag-ring-fill, :host([data-pv-crit="1"]) .context-ring .ag-ring-fill { stroke: var(--mc) !important; }
:host([data-pv-warn="1"]) .bar .chip[data-card="context"] #context-percent, :host([data-pv-crit="1"]) .bar .chip[data-card="context"] #context-percent, :host([data-pv-warn="1"]) .ctx-p, :host([data-pv-crit="1"]) .ctx-p { color: var(--mc) !important; }
.q-i[data-quota-low="1"] .q-m { color: var(--wn) !important; }
.q-i[data-quota-low="1"] .q-f { background-color: var(--wn) !important; }
`;

  const isFin = (v) => typeof v === 'number' && Number.isFinite(v);

  // 8-language fallback strings aligned with i18n-locales.js UI_TABLE (yue -> zh-CN)
  const FB_KEYS = [
    ['ctxTitle', 'composerCtxTitle'],
    ['ctxAriaTpl', 'composerCtxAriaTpl'],
    ['quota5hTitle', 'composerQuota5hTitle'],
    ['compactBtn', 'composerCompactBtn'],
    ['refreshBtn', 'composerRefreshBtn'],
    ['speedTitle', 'composerSpeedTitle'],
    ['speedLatestLabel', 'composerSpeedLatestLabel'],
    ['speedAvgLabel', 'composerSpeedAvgLabel'],
    ['speedEffortLabel', 'composerSpeedEffortLabel'],
    ['speedTpsLabel', 'composerSpeedTpsLabel'],
    ['speedTtftLabel', 'composerSpeedTtftLabel'],
    ['speedModelLabel', 'composerSpeedModelLabel'],
  ];
  const FB_ROWS = {
    'zh-CN': ['上下文', '上下文已用 {0}%', '5 小时额度', '压缩上下文（/compact）', '刷新用量', '生成速度', '最近一轮', '平均速度', '推理强度', '输出速度', '首字延迟', '当前模型'],
    'zh-TW': ['上下文', '上下文已用 {0}%', '5 小時額度', '壓縮上下文（/compact）', '重新整理用量', '生成速度', '最近一輪', '平均速度', '推理強度', '輸出速度', '首字延遲', '目前模型'],
    en: ['Context', 'Context used {0}%', '5-hour quota', 'Compact context (/compact)', 'Refresh usage', 'Generation speed', 'Latest turn', 'Average speed', 'Reasoning effort', 'Speed', 'TTFT', 'Active model'],
    ja: ['コンテキスト', 'コンテキスト使用率 {0}%', '5時間クォータ', '/compact でコンテキストを圧縮', '使用量を更新', '生成速度', '直近のターン', '平均速度', '推論強度', '速度', '初回応答', '現在のモデル'],
    ko: ['컨텍스트', '컨텍스트 사용량 {0}%', '5시간 할당량', '/compact로 컨텍스트 압축', '사용량 새로고침', '생성 속도', '최근 턴', '평균 속도', '추론 강도', '속도', '첫 토큰 지연', '현재 모델'],
    es: ['Contexto', 'Contexto usado {0}%', 'Cuota de 5 horas', 'Compactar contexto (/compact)', 'Actualizar uso', 'Velocidad', 'Último turno', 'Velocidad media', 'Esfuerzo', 'Velocidad', 'TTFT', 'Modelo activo'],
    fr: ['Contexte', 'Contexte utilisé {0}%', 'Quota 5 heures', 'Compacter le contexte (/compact)', "Actualiser l'usage", 'Débit', 'Dernier tour', 'Vitesse moyenne', 'Effort', 'Débit', 'TTFT', 'Modèle actif'],
    de: ['Kontext', 'Kontext belegt {0}%', '5-Stunden-Kontingent', 'Kontext komprimieren (/compact)', 'Nutzung aktualisieren', 'Geschwindigkeit', 'Letzte Runde', 'Durchschnitt', 'Denkaufwand', 'Rate', 'TTFT', 'Aktives Modell'],
  };

  function normFbLang(raw, win) {
    let v = String(raw || '').trim();
    if (!v || v.toLowerCase() === 'auto') {
      const navObj = win && 'navigator' in win ? win.navigator : (typeof navigator !== 'undefined' ? navigator : null);
      v = String(navObj?.languages?.[0] || navObj?.language || '').trim();
    }
    const core = (win && win.__agCsI18nCore) || globalRoot.__agCsI18nCore;
    if (isFn(core?.normalizeLanguage)) return core.normalizeLanguage(v, 'en');
    const s = v.toLowerCase().replace(/_/g, '-').split(/[.@]/)[0];
    if (!s || s === 'auto') return 'en';
    if (s === 'yue' || s.startsWith('yue-') || s === 'zh-yue' || s.includes('cantonese')) return 'zh-CN';
    if (/^zh-(tw|hant|hk|mo)/.test(s) || s === 'tw' || s === 'hant') return 'zh-TW';
    if (/^zh/.test(s)) return 'zh-CN';
    if (/^(ja|jp)/.test(s) || s === 'japanese') return 'ja';
    if (/^(ko|kr)/.test(s) || s === 'korean') return 'ko';
    if (/^es/.test(s) || s === 'spanish') return 'es';
    if (/^fr/.test(s) || s === 'french') return 'fr';
    if (/^de/.test(s) || s === 'german') return 'de';
    return 'en';
  }

  function resolveFbStrings(lang, win) {
    const norm = normFbLang(lang, win);
    const row = FB_ROWS[norm] || FB_ROWS.en;
    const loc = (win && win.__agCsLocales) || globalRoot.__agCsLocales || null;
    let ui = null;
    if (isFn(loc?.getUiStrings)) {
      try { ui = loc.getUiStrings(norm); } catch {}
    }
    const out = {};
    for (let i = 0; i < FB_KEYS.length; i++) {
      out[FB_KEYS[i][0]] = (ui && ui[FB_KEYS[i][1]]) || row[i];
    }
    return out;
  }

  function fmtTok(n) {
    if (!isFin(n) || n < 0) return DASH;
    if (n >= 1e9) return `${(n / 1e9).toFixed(1).replace(/\.0$/, '')}B`;
    if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
    if (n >= 1e3) return `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}k`;
    return String(Math.round(n));
  }

  function mk(doc, tag, attrs, kids) {
    const el = doc.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null) continue;
        if (k === 'text') el.textContent = String(v);
        else if (k === 'cls') el.className = String(v);
        else if (k === 'hidden') el.hidden = !!(v);
        else el.setAttribute(k, String(v));
      }
    }
    if (kids) for (const c of kids) if (c) el.appendChild(c);
    return el;
  }

  function mkSvgIcon(doc, paths) {
    const mkSvg = (t, a) => {
      const n = isFn(doc.createElementNS) ? doc.createElementNS(SVG_NS, t) : doc.createElement(t);
      for (const [k, v] of Object.entries(a)) n.setAttribute?.(k, String(v));
      return n;
    };
    const svg = mkSvg('svg', { viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
    for (let i = 0; i < paths.length; i++) svg.appendChild(mkSvg('path', { d: paths[i] }));
    return svg;
  }

  function mkSvgRing(doc) {
    const mkSvg = (t, a) => {
      const n = isFn(doc.createElementNS) ? doc.createElementNS(SVG_NS, t) : doc.createElement(t);
      for (const [k, v] of Object.entries(a)) n.setAttribute?.(k, String(v));
      return n;
    };
    const svg = mkSvg('svg', { width: 13, height: 13, viewBox: '0 0 13 13', 'aria-hidden': 'true' });
    svg.appendChild(mkSvg('circle', { class: 'ag-ring-track', cx: 6.5, cy: 6.5, r: RING_R }));
    svg.appendChild(mkSvg('circle', {
      class: 'ag-ring-fill', cx: 6.5, cy: 6.5, r: RING_R,
      'stroke-dasharray': RING_C.toFixed(2), 'stroke-dashoffset': RING_C.toFixed(2),
    }));
    return svg;
  }

  const NO_TR_HOST_ATTRS = {
    cls: 'notranslate',
    translate: 'no',
    'data-translate': 'no',
    'data-no-translate': 'true',
    'data-ag-no-i18n': '',
    'data-ag-i18n-skip': '1',
    'data-ag-no-tr': '1',
    'data-ag-localization-skip': 'true',
    'data-agy-no-translate': 'true',
    'data-antigravity-zh-skip': '1',
    'data-ag-owned': '1',
  };

  let reqSeq = 0;

  function createTelemetryController(envOpts) {
    const gW = () => (envOpts && envOpts.window) || (typeof window !== 'undefined' ? window : globalRoot);
    const gD = () => (envOpts && envOpts.document) || gW()?.document || null;

    let mode = 'auto', waitTm = null, rescTm = null, pollTm = null;
    let hasHost = false, yielded = false, lastSig = '', detAt = 0;
    let docOff = null, popOff = null, winResOff = null, lastSnap = null, mApi = null, mRes = null, seatObs = null, healTm = null;
    let expLang = '', activeHost = null, winBlur = false, pollSusp = false, blurOff = null, blurObs = null, extGuardHeld = false;
    const pend = new Map(), insts = new Map(), instByHost = new WeakMap(), extTiers = new Map(), snapByCid = new Map(), locSnaps = new WeakMap();

    // Two decoupled tier ladders:
    // - Footer host toolbar (data-t): preserves main's 5-tier ladder [640, 515, 450, 395, 345]
    //   (<640 folds model label, <515 folds permissions / side-question labels, <345 tightens footer gap via data-t~="5")
    // - Pulse bar inside Shadow DOM (data-ag-ui-tier): <450px hides speed text, <345px collapses context pill to ring-only
    const FT_TIER_CUTS = [640, 515, 450, 395, 345], BAR_TIER_CUTS = [450, 345];
    const FT_SEL = '.agy-composer-footer,[data-testid="input-box-bottom-toolbar"]';
    const isConn = (doc, el) => {
      if (!el || el.isConnected === false) return false;
      if (el.isConnected === true) return true;
      if (!el.parentNode && !el.parentElement) return false;
      if (doc && isFn(doc.getElementById) && el.id && typeof doc.querySelectorAll !== 'function') {
        const b = doc.getElementById(el.id);
        if (b && b !== el) return false;
      }
      return true;
    };

    const getPrimaryInst = () => {
      const doc = gD();
      let first = null;
      for (const it of insts.values()) {
        if (!isConn(doc, it.host)) continue;
        if (!first) first = it;
        if (it.host.id === PRISM_BAR_ID) return it;
      }
      return first;
    };

    const isCardOpen = (it) => !!(it && ((it.xCard && !it.xCard.hidden) || (it.sCard && !it.sCard.hidden)));

    const resolveActiveInst = () => {
      const doc = gD();
      for (const it of insts.values()) {
        if (isConn(doc, it.host) && isCardOpen(it)) return it;
      }
      if (activeHost && isConn(doc, activeHost)) {
        const hit = instByHost.get(activeHost);
        if (hit) return hit;
      }
      const actEl = doc?.activeElement;
      if (actEl) {
        const actCv = actEl.closest?.('[data-testid="conversation-view"],[data-testid="agent-input-box"]');
        if (actCv) {
          for (const it of insts.values()) {
            if (isConn(doc, it.host) && (actCv === it.anc || actCv.contains?.(it.anc))) return it;
          }
        }
      }
      return getPrimaryInst();
    };

    const syncPrimaryId = () => {
      const doc = gD();
      let primary = null;
      for (const it of insts.values()) {
        if (!isConn(doc, it.host)) continue;
        if (!primary) primary = it;
        if (it.host.id === PRISM_BAR_ID) { primary = it; break; }
      }
      for (const it of insts.values()) {
        if (it === primary) {
          if (it.host.id !== PRISM_BAR_ID) it.host.setAttribute('id', PRISM_BAR_ID);
        } else if (it.host.id) {
          it.host.removeAttribute?.('id');
          if (it.host.id) it.host.id = '';
        }
      }
    };

    const computeTier = (cur, w, cuts) => {
      let t = cur;
      while (t < cuts.length && w < cuts[t]) t++;
      while (t > 0 && w >= cuts[t - 1] + 12) t--;
      return t;
    };

    const applyTierRec = (rec, force = false) => {
      const doc = gD(), ft = mode !== 'off' && rec.anc && isConn(doc, rec.anc) ? rec.anc : null;
      const w = rec.hasPendW ? rec.pendW : ft?.getBoundingClientRect?.().width;
      rec.pendW = 0;
      rec.hasPendW = false;
      if (!ft || !isFin(w) || w <= 0) return;
      const ftT = computeTier(rec.curFtTier || 0, w, FT_TIER_CUTS);
      const barT = computeTier(rec.curBarTier || 0, w, BAR_TIER_CUTS);
      const ftTv = FT_TIER_VALS[(rec.curFtTier = ftT)] || '0';
      const barTv = BAR_TIER_VALS[(rec.curBarTier = barT)] || '0';
      if (force || ftTv !== rec.lastFtTv || ft.getAttribute?.(FT_TIER_ATTR) !== ftTv) {
        rec.lastFtTv = ftTv;
        if (ft.getAttribute?.(FT_TIER_ATTR) !== ftTv) ft.setAttribute?.(FT_TIER_ATTR, ftTv);
      }
      if (rec.host) {
        if (rec.host.getAttribute?.(HID_ATTR) !== '1' && (force || barTv !== rec.lastBarTv || rec.host.getAttribute?.(BAR_TIER_ATTR) !== barTv)) {
          rec.lastBarTv = barTv;
          if (rec.host.getAttribute?.(BAR_TIER_ATTR) !== barTv) rec.host.setAttribute?.(BAR_TIER_ATTR, barTv);
        }
        return;
      }
      const exts = findExtBars(doc);
      const localExts = exts.filter((b) => b && (ft.contains?.(b) || b.parentElement === ft));
      const targets = localExts.length ? localExts : extTiers.size <= 1 ? exts : [];
      rec.lastBarTv = barTv;
      for (const b of targets) {
        if (!b || b.getAttribute?.(HID_ATTR) === '1') continue;
        if (b.getAttribute?.(BAR_TIER_ATTR) !== barTv) b.setAttribute?.(BAR_TIER_ATTR, barTv);
        if (b.shadowRoot && !b.shadowRoot.querySelector?.(`style[${TIER_STYLE_ATTR}="1"]`)) {
          try { const st = doc.createElement('style'); st.setAttribute(TIER_STYLE_ATTR, '1'); st.textContent = TIER_CSS; b.shadowRoot.appendChild(st); } catch {}
        }
      }
    };

    const cancelTierFrame = (rec) => {
      if (!rec) return;
      const w = gW();
      if (rec.rafId != null) { try { w?.cancelAnimationFrame?.(rec.rafId); } catch {} rec.rafId = null; }
      if (rec.tmId != null) { clearTimeout(rec.tmId); rec.tmId = null; }
    };

    const flushTierRec = (rec) => {
      rec.rafId = null;
      rec.tmId = null;
      if (mode !== 'off') applyTierRec(rec, false);
    };

    const schedTierRec = (rec, entries) => {
      if (entries && typeof entries.length === 'number') {
        let rw = NaN;
        for (let i = entries.length - 1; i >= 0; i--) {
          const w0 = entries[i]?.contentRect?.width;
          if (isFin(w0) && w0 >= 0) { rw = w0; break; }
        }
        if (isFin(rw)) { rec.pendW = rw; rec.hasPendW = true; }
      } else {
        rec.hasPendW = false;
      }
      if (mode === 'off') return;
      const w = gW();
      if (w && isFn(w.requestAnimationFrame)) {
        if (rec.rafId == null) rec.rafId = w.requestAnimationFrame(() => flushTierRec(rec));
        return;
      }
      if (!entries) {
        if (rec.tmId == null) {
          rec.tmId = setTimeout(() => flushTierRec(rec), 0);
          rec.tmId?.unref?.();
        }
        return;
      }
      applyTierRec(rec, false);
    };

    const ensWinResize = () => {
      const w = gW();
      if (!winResOff && w && isFn(w.addEventListener)) {
        const onR = () => {
          for (const it of insts.values()) schedTierRec(it, null);
          for (const et of extTiers.values()) schedTierRec(et, null);
        };
        w.addEventListener('resize', onR, { passive: true });
        winResOff = () => w.removeEventListener?.('resize', onR);
      }
    };

    const attachTierRec = (rec) => {
      const w = gW();
      if (!w || !rec?.anc || mode === 'off') return;
      if (!rec.ro && isFn(w.ResizeObserver)) {
        try {
          rec.ro = new w.ResizeObserver((entries) => schedTierRec(rec, entries));
          rec.ro.observe(rec.anc);
        } catch {}
      }
      ensWinResize();
      if (!rec.lastFtTv || !rec.lastBarTv || !rec.ro) applyTierRec(rec, true);
    };

    const detachTierRec = (rec) => {
      if (!rec) return;
      cancelTierFrame(rec);
      try {
        rec.ro?.disconnect?.();
        rec.anc?.removeAttribute?.(FT_TIER_ATTR);
        rec.host?.removeAttribute?.(BAR_TIER_ATTR);
      } catch {}
      rec.ro = null; rec.curFtTier = 0; rec.curBarTier = 0; rec.pendW = 0; rec.hasPendW = false; rec.lastFtTv = ''; rec.lastBarTv = '';
    };

    const clrExtTiers = () => {
      for (const et of extTiers.values()) detachTierRec(et);
      extTiers.clear();
    };

    const clrTier = () => {
      for (const it of insts.values()) detachTierRec(it);
      clrExtTiers();
      try { winResOff?.(); } catch {}
      winResOff = null;
      for (const b of gD()?.querySelectorAll?.(`#${PRISM_BAR_ID},[${PRISM_BAR_ATTR}],#${BAR_ID},[id^="${BAR_ID}"],[data-ag-pulse-bar]`) || []) {
        try {
          b.removeAttribute?.(BAR_TIER_ATTR);
          b.removeAttribute?.(FT_TIER_ATTR);
          b.shadowRoot?.querySelector?.(`style[${TIER_STYLE_ATTR}="1"]`)?.remove?.();
        } catch {}
      }
    };

    const ensTierObs = () => {
      const doc = gD();
      if (!doc || mode === 'off') return;
      if (insts.size > 0) {
        clrExtTiers();
        for (const it of insts.values()) attachTierRec(it);
        return;
      }
      const fts = findAnchors(doc, true);
      const ftSet = new Set(fts);
      for (const [anc, et] of extTiers) {
        if (!ftSet.has(anc) || !isConn(doc, anc)) { detachTierRec(et); extTiers.delete(anc); }
      }
      for (const ft of fts) {
        let et = extTiers.get(ft);
        if (!et) {
          et = { anc: ft, host: null, ro: null, curFtTier: 0, curBarTier: 0, pendW: 0, hasPendW: false, lastFtTv: '', lastBarTv: '', rafId: null, tmId: null };
          extTiers.set(ft, et);
        }
        attachTierRec(et);
      }
    };

    const retainSnapshotFields = (snap, prev) => {
      const keepSpeed = !snap.speed && prev?.speed;
      const keepConvs = !snap.conversations?.length && prev?.conversations?.length;
      return keepSpeed || keepConvs
        ? { ...snap, ...(keepSpeed ? { speed: prev.speed } : {}), ...(keepConvs ? { conversations: prev.conversations } : {}) }
        : snap;
    };

    const bindHook = () => {
      const w = gW();
      if (!w) return;
      if (!mRes) {
        mRes = (id, pl) => {
          const it = pend.get(id);
          if (!it) return;
          clearTimeout(it.timer);
          pend.delete(id);
          it.resolve(pl);
        };
      }
      if (w.__agPrismMetricsResolve !== mRes) w.__agPrismMetricsResolve = mRes;
    };

    const clrWait = () => {
      if (waitTm !== null) { clearTimeout(waitTm); waitTm = null; }
      if (rescTm !== null) { clearTimeout(rescTm); rescTm = null; }
    };
    const clrPoll = () => {
      if (pollTm !== null) { clearInterval(pollTm); pollTm = null; }
    };
    const isBlur = () => { const d = gD(); return !!(d?.hidden || d?.documentElement?.getAttribute?.('data-ag-cs-win-blur') === '1' || winBlur); };
    const clrBlur = () => { try { blurOff?.(); blurObs?.disconnect?.(); } catch {} blurOff = blurObs = null; winBlur = pollSusp = false; };
    const startPoll = () => {
      clrPoll();
      if (insts.size === 0 || mode === 'off') return;
      if (isBlur()) { pollSusp = true; return; }
      pollSusp = false;
      pollTm = setInterval(() => { isBlur() ? (pollSusp = true, clrPoll()) : void refresh(); }, 4000);
      pollTm?.unref?.();
    };
    const syncBlur = (res) => {
      if (insts.size === 0 || mode === 'off') { clrPoll(); pollSusp = false; return; }
      if (isBlur()) { pollSusp = true; clrPoll(); return; }
      const was = pollSusp; pollSusp = false;
      if (pollTm === null) startPoll();
      if (was && res) void refresh();
    };
    const ensBlur = () => {
      const w = gW(), d = gD();
      if (!w || !d) return;
      if (!blurOff && isFn(w.addEventListener)) {
        const onB = () => { winBlur = true; syncBlur(false); }, onF = () => { winBlur = false; syncBlur(true); }, onV = () => { if (!gD()?.hidden) winBlur = false; syncBlur(!gD()?.hidden); };
        w.addEventListener('blur', onB); w.addEventListener('focus', onF); d.addEventListener?.('visibilitychange', onV);
        blurOff = () => { w.removeEventListener?.('blur', onB); w.removeEventListener?.('focus', onF); d.removeEventListener?.('visibilitychange', onV); };
      }
      if (!blurObs && isFn(w.MutationObserver) && d.documentElement) {
        try { blurObs = new w.MutationObserver(() => { const b = gD()?.documentElement?.getAttribute?.('data-ag-cs-win-blur') === '1'; if (!b) winBlur = false; syncBlur(!b); }); blurObs.observe(d.documentElement, { attributes: true, attributeFilter: ['data-ag-cs-win-blur'] }); } catch {}
      }
    };
    const clrSeat = () => {
      if (healTm !== null) { clearTimeout(healTm); healTm = null; }
      if (seatObs) { try { seatObs.disconnect(); } catch {} seatObs = null; }
      if (popOff) { try { popOff(); } catch {} popOff = null; }
      clrTier();
    };

    const isConv = (doc, w, anc) => {
      if (!doc || anc?.closest?.('.agy-home') || doc.querySelector?.('.agy-home, [data-testid="home-greeting"]')) return false;
      const pn = w?.location?.pathname;
      if (typeof pn === 'string' && pn && !/\/c\/[0-9a-f-]{8,}/i.test(pn)) {
        if (!doc.querySelector?.('[data-testid="conversation-view"]') && !anc?.closest?.('[data-cascade-id]') && !doc.querySelector?.('[data-cascade-id]')) {
          return false;
        }
      }
      return true;
    };

    const HIDE_PROPS = 'position:fixed|left:-9999px|top:-9999px|width:1px|height:1px|opacity:0|pointer-events:none|visibility:hidden|overflow:hidden'.split('|').map((s) => s.split(':'));

    const findExtBars = (doc) => {
      if (!doc) return [];
      const seen = new Set(), out = [], add = (el) => { if (el && !seen.has(el)) { seen.add(el); out.push(el); } };
      if (isFn(doc.querySelectorAll)) {
        try {
          const s = doc.querySelectorAll('#' + BAR_ID + ',[id^="' + BAR_ID + '"],[data-ag-pulse-bar="true"]');
          for (let i = 0; i < s.length; i++) add(s[i]);
        } catch {}
      }
      if (isFn(doc.getElementById)) add(doc.getElementById(BAR_ID));
      return out;
    };

    const purgeOrphans = (doc) => {
      if (!doc || typeof doc.querySelectorAll !== 'function') return;
      const live = new Set();
      for (const it of insts.values()) live.add(it.host);
      const list = doc.querySelectorAll('[' + FALLBACK_ATTR + '="1"], #' + PRISM_BAR_ID + ', [' + PRISM_BAR_ATTR + ']');
      for (let i = 0; i < list.length; i++) {
        if (!live.has(list[i])) try { list[i].remove(); } catch {}
      }
    };

    const usableExt = (doc, b) => {
      if (!b || b.getAttribute?.(FALLBACK_ATTR) === '1' || !isConn(doc, b)) return false;
      if (b.getAttribute?.(HID_ATTR) === '1' || b.getAttribute?.('data-layout') === 'blocked' || b.hidden === true) return false;
      if (b.style && b.style.display === 'none') return false;
      if (doc && doc.body && (b.parentElement === doc.body || b.parentNode === doc.body)) return false;
      if (b.closest?.('.agy-home')) return false;
      return true;
    };

    const hasExt = (barsArg, knownConv = false) => {
      const w = gW(), doc = gD();
      if (!w || !doc || (!knownConv && !isConv(doc, w))) return false;
      const bars = barsArg || findExtBars(doc);
      let sawDead = false;
      for (let i = 0; i < bars.length; i++) {
        const b = bars[i];
        if (!b || b.getAttribute?.(FALLBACK_ATTR) === '1' || !isConn(doc, b) || b.getAttribute?.(HID_ATTR) === '1') continue;
        if (usableExt(doc, b)) { detAt = 0; return true; }
        sawDead = true;
      }
      if (sawDead) return false;
      const sig = [
        w.__agPulseRuntimeOwner ? String(w.__agPulseRuntimeOwner) : '',
        w.__agPulseRuntimeBridge ? 'b' : '',
        w.__agPulseInlineInstalled && !extGuardHeld ? '1' : '',
        w.agPulseHost && !w.agPulseHost.__prismFallback ? 'h' : '',
      ].join('|');
      if (sig !== '|||') {
        const now = Date.now();
        if (sig !== lastSig) { lastSig = sig; detAt = now; return true; }
        if (!detAt) detAt = now;
        return now - detAt < GRACE_MS;
      }
      lastSig = '';
      detAt = 0;
      return false;
    };

    const showExt = () => {
      if (extGuardHeld) {
        extGuardHeld = false;
        const w = gW();
        if (w && !w.__agPulseDispose) w.__agPulseInlineInstalled = false;
      }
      const bars = findExtBars(gD());
      for (let i = 0; i < bars.length; i++) {
        const b = bars[i];
        if (b && b.getAttribute?.(HID_ATTR) === '1') {
          b.removeAttribute(HID_ATTR);
          if (b.style) {
            if (isFn(b.style.removeProperty)) {
              b.style.removeProperty('display');
              for (let j = 0; j < HIDE_PROPS.length; j++) b.style.removeProperty(HIDE_PROPS[j][0]);
            } else {
              b.style.opacity = '';
              b.style.position = '';
              b.style.pointerEvents = '';
            }
          }
        }
      }
    };

    const hideExt = (disposeExt = false) => {
      if (disposeExt) {
        const w = gW();
        if (w) {
          try { w.__agPulseDispose?.(); } catch {}
          w.__agPulseInlineInstalled = true;
          extGuardHeld = true;
        }
      }
      const bars = findExtBars(gD());
      for (let i = 0; i < bars.length; i++) {
        const b = bars[i];
        if (b && b.getAttribute?.(FALLBACK_ATTR) !== '1') {
          b.setAttribute(HID_ATTR, '1');
          if (b.style) {
            b.style.removeProperty?.('display');
            if (isFn(b.style.setProperty)) {
              for (let j = 0; j < HIDE_PROPS.length; j++) b.style.setProperty(HIDE_PROPS[j][0], HIDE_PROPS[j][1], 'important');
            } else {
              b.style.position = 'fixed';
              b.style.left = '-9999px';
              b.style.opacity = '0';
              b.style.pointerEvents = 'none';
            }
          }
        }
      }
    };

    const ensBridge = () => {
      const w = gW();
      if (!w) return;
      bindHook();
      if (!mApi) {
        mApi = { __prismOwned: true, getMetrics: (inp) => reqSnap(inp), getLatestSnapshot: () => getSnapshotForBar() };
      }
      w.__agPrismMetricsBridge = mApi;
    };

    const rmHost = () => {
      const w = gW();
      if (hasHost && w?.agPulseHost?.__prismFallback) delete w.agPulseHost;
      hasHost = false;
    };

    const ensHost = () => {
      const w = gW();
      if (!w) return;
      ensBridge();
      if (!w.agPulseHost || typeof w.agPulseHost.getMetrics !== 'function') {
        w.agPulseHost = {
          __prismFallback: true,
          getMetrics: (inp) => reqSnap(inp),
          getLatestSnapshot: () => getSnapshotForBar(),
          getPreferences: () => Promise.resolve({ language: resolveCurLang() }),
          setPreferences: (v) => Promise.resolve(v || {}),
          report: () => {},
        };
        hasHost = true;
      }
    };

    const disposeInst = (it, notifyBridge = true) => {
      if (!it) return;
      detachTierRec(it);
      try {
        if (it.xCard) it.xCard.hidden = true;
        if (it.sCard) it.sCard.hidden = true;
        if (notifyBridge) gW()?.__agPulseExternalBridge?.({ event: 'dispose', host: it.host });
      } catch {}
      try { it.host.remove(); } catch {}
      if (activeHost === it.host) activeHost = null;
      instByHost.delete(it.host);
      insts.delete(it.anc);
    };

    const unmountFb = (keepBridge = false) => {
      clrWait();
      clrPoll();
      clrBlur();
      if (docOff) { try { docOff(); } catch {} docOff = null; }
      if (!keepBridge) {
        clrSeat();
        for (const it of pend.values()) { clearTimeout(it.timer); it.resolve(null); }
        pend.clear();
        rmHost();
      }
      const list = Array.from(insts.values());
      for (let i = 0; i < list.length; i++) disposeInst(list[i], false);
      if (list.length > 0) {
        try { gW()?.__agPulseExternalBridge?.({ event: 'dispose' }); } catch {}
      }
      purgeOrphans(gD());
      activeHost = null;
    };

    const detCid = (node, multiPane = false) => {
      try {
        const cid = node?.closest?.('[data-cascade-id]')?.getAttribute?.('data-cascade-id');
        if (cid && GUID_RE.test(cid)) return cid;
        const cv = node?.closest?.('[data-testid="conversation-view"]');
        const cvCid = cv?.getAttribute?.('data-cascade-id') || cv?.querySelector?.('[data-cascade-id]')?.getAttribute?.('data-cascade-id');
        if (cvCid && GUID_RE.test(cvCid)) return cvCid;
        if (!multiPane) {
          const m = gW()?.location?.pathname?.match?.(/\/c\/([0-9a-f-]{36})/i);
          if (m) return m[1];
        }
        return null;
      } catch { return null; }
    };

    const estSnap = (node = null) => {
      const doc = gD();
      const scope = node?.closest?.('[data-testid="conversation-view"]') || doc;
      const now = Date.now();
      const cached = scope ? locSnaps.get(scope) : null;
      if (cached && now - cached.at < 5000) return cached.snap;
      let model = 'Gemini 4', chars = 0;
      try {
        const tr = scope?.querySelector?.('[data-testid="model-selector-trigger"]') || doc?.querySelector?.('[data-testid="model-selector-trigger"]');
        const lb = tr?.getAttribute?.('aria-label') || tr?.textContent?.trim();
        if (lb) model = lb;
        const vw = scope && scope !== doc ? scope : doc?.querySelector?.('[data-testid="conversation-view"]');
        if (vw && isFn(vw.querySelectorAll)) {
          const ts = vw.querySelectorAll('[data-testid="planner-response-text"],[data-testid="agent-response"],[data-testid="user-message-bubble"]');
          if (ts?.length > 0) {
            const n = Math.min(4, ts.length);
            let s = 0;
            for (let i = ts.length - n; i < ts.length; i++) s += (ts[i].textContent || '').length;
            chars = Math.round((s / n) * ts.length);
          }
        } else if (typeof vw?.textContent === 'string') chars = vw.textContent.length;
      } catch {}
      const maxTokens = 512000, usedTokens = Math.max(4200, Math.min(maxTokens, Math.round(chars / 3.2) + 8400));
      const usedFraction = Math.min(0.98, usedTokens / maxTokens);
      const snap = {
        connection: 'local-estimate',
        speed: { model, tps: null, latestTps: null, ttftSeconds: null, rounds: 0, cacheHitRate: null, totalTokens: usedTokens, context: { model, usedTokens, maxTokens, usedFraction, sampledAt: now } },
        groups: [],
      };
      if (scope) locSnaps.set(scope, { at: now, snap });
      return snap;
    };

    const reqSnap = (inp, scopeNode = null) => {
      const w = gW();
      bindHook();
      const si = inp && typeof inp === 'object' ? { ...inp } : {};
      if (si.usageSync) delete si.usageSync;
      const cid = typeof si.conversationId === 'string' ? si.conversationId : null;
      const fallbackSnap = () => (cid && snapByCid.get(cid)?.snap) || (!cid && lastSnap) || estSnap(scopeNode);
      const id = ++reqSeq;
      // Every scoped reply can update its pane, including calls made through
      // agPulseHost and replies that arrive after the composer's own timeout.
      const publish = (snap) => {
        if (!snap) return snap;
        const responseCid = snap.speed?.conversationId || snap.conversationId;
        if (cid && responseCid && responseCid !== cid) return null;
        const cached = snapByCid.get(cid);
        if (cached && cached.id > id) return cached.snap;
        const merged = retainSnapshotFields(snap, cid ? cached?.snap : lastSnap);
        let displayed = false;
        for (const it of insts.values()) {
          if ((!cid && it.host !== scopeNode) || id <= (it.appliedRequest || 0) ||
              !isConn(gD(), it.host) || detCid(it.host, insts.size > 1) !== cid) continue;
          const result = cid ? merged : retainSnapshotFields(snap, it.cid === cid ? it.snap : null);
          it.appliedRequest = id;
          it.cid = cid;
          displayed = true;
          applySnapToInst(it, result);
        }
        const hasLiveQuota = snap.connection !== 'local-estimate' && snap.groups?.length > 0;
        if (cid && (displayed || hasLiveQuota)) {
          snapByCid.set(cid, { id, snap: merged });
          if (snapByCid.size > 32) snapByCid.delete(snapByCid.keys().next().value);
        }
        if (!displayed && hasLiveQuota && (!lastSnap || !cid)) lastSnap = merged;
        return displayed && cid ? merged : snap;
      };
      if (w && typeof w[METRICS_BINDING] === 'function') {
        return new Promise((resolve) => {
          const cap = Math.max(8, insts.size * 3);
          if (pend.size >= cap) { resolve(fallbackSnap()); return; }
          const timeoutMs = si.force || si.quotaRefresh ? 10000 : 4500;
          const timer = setTimeout(() => { pend.delete(id); resolve(fallbackSnap()); }, timeoutMs);
          pend.set(id, { resolve, timer });
          try {
            w[METRICS_BINDING](JSON.stringify({ id, input: si }));
          } catch {
            clearTimeout(timer);
            pend.delete(id);
            resolve(fallbackSnap());
          }
        }).then(publish);
      }
      return Promise.resolve(estSnap(scopeNode)).then(publish);
    };

    const resolveCurLang = () => {
      const attr = gD()?.documentElement?.getAttribute?.('data-ag-cs-lang');
      const cand = (attr && attr !== 'auto' ? attr : '') || (expLang && expLang !== 'auto' ? expLang : '');
      return normFbLang(cand, gW());
    };
    const gStr = () => resolveFbStrings(resolveCurLang(), gW());
    const syncLblsFor = (sr) => {
      if (!sr) return;
      const t = gStr(), ns = sr.querySelectorAll?.('[data-fb-i18n]') || [];
      for (let i = 0; i < ns.length; i++) {
        const k = ns[i].getAttribute('data-fb-i18n');
        if (k && typeof t[k] === 'string' && ns[i].textContent !== t[k]) ns[i].textContent = t[k];
      }
      const ts = sr.querySelectorAll?.('[data-fb-i18n-title]') || [];
      for (let i = 0; i < ts.length; i++) {
        const k = ts[i].getAttribute('data-fb-i18n-title');
        if (k && typeof t[k] === 'string') {
          if (ts[i].getAttribute?.('title') !== t[k]) ts[i].setAttribute?.('title', t[k]);
          if (ts[i].getAttribute?.('aria-label') !== t[k]) ts[i].setAttribute?.('aria-label', t[k]);
        }
      }
    };

    const readTrigEffort = (hostEl) => {
      if (!hostEl) return '';
      const TRIG_SEL = '[data-testid="model-selector-trigger"]';
      const conv = hostEl.closest?.('[data-testid="conversation-view"]') || hostEl.closest?.('[data-cascade-id]');
      const owner = hostEl.closest?.('[data-testid="agent-input-box"]')
        || hostEl.closest?.('.surface-composer-card')
        || hostEl.closest?.('.agy-composer-footer,[data-testid="input-box-bottom-toolbar"]');
      let tr = null;
      if (conv) {
        tr = (owner && conv.contains?.(owner) ? owner.querySelector?.(TRIG_SEL) : null) || conv.querySelector?.(TRIG_SEL) || null;
      } else if (owner) {
        tr = owner.querySelector?.(TRIG_SEL) || null;
      }
      if (!tr) return '';
      const d = tr.getAttribute?.('data-ces-eff-label') || tr.getAttribute?.('data-ces-orch-eff-label');
      if (d && String(d).trim()) return String(d).trim();
      const sp = tr.querySelector?.('[data-ces-eff-label],[data-ces-orch-eff-label]');
      return String(sp?.getAttribute?.('data-ces-eff-label') || sp?.getAttribute?.('data-ces-orch-eff-label') || '').trim();
    };

    const applySnapToInst = (it, snap) => {
      if (!it || !it.sr || !it.host) return;
      if (snap && typeof snap === 'object') {
        it.snap = snap;
        const act = resolveActiveInst();
        if (!lastSnap || !act || act === it) lastSnap = snap;
      }
      const sr = it.sr, fbEl = it.host;
      const sp = snap?.speed || {}, ctx = sp.context || {};
      const maxTok = ctx.maxTokens > 0 ? ctx.maxTokens : 512000;
      const uf = isFin(ctx.usedFraction) ? Math.max(0, Math.min(1, ctx.usedFraction)) : 0.04;
      const uTok = isFin(ctx.usedTokens) ? ctx.usedTokens : Math.round(uf * maxTok);
      const pct = Math.round(uf * 100);
      const model = ctx.model || sp.model || DASH;
      const proc = snap?.collection?.state === 'processing';

      if (proc) fbEl.setAttribute('data-collection', 'processing');
      else fbEl.removeAttribute('data-collection');

      const t = gStr();
      syncLblsFor(sr);
      const byId = (id) => (isFn(sr.getElementById) ? sr.getElementById(id) : sr.querySelector?.('#' + id) || null);
      const sT = (id, v) => { const e = byId(id), s = String(v); if (e && e.textContent !== s) e.textContent = s; };

      const barTps = isFin(sp.tps) && sp.tps > 0 ? sp.tps : (isFin(sp.latestTps) && sp.latestTps > 0 ? sp.latestTps : null);
      const cardTps = isFin(sp.latestTps) && sp.latestTps > 0 ? sp.latestTps : barTps;
      sT('tps', barTps !== null ? barTps.toFixed(1) : DASH);
      const unitEl = sr.querySelector?.('[data-card="speed"] .speed-unit');
      if (unitEl) unitEl.hidden = barTps === null;

      sT('context-percent', `${pct}%`);
      if (it.xChip?.setAttribute) {
        it.xChip.setAttribute('aria-label', String(t.ctxAriaTpl || 'Context used {0}%').replace(/\{0\}/g, String(pct)));
      }
      sT('ttft', isFin(sp.ttftSeconds) && sp.ttftSeconds >= 0 ? `${sp.ttftSeconds.toFixed(sp.ttftSeconds < 10 ? 2 : 1)}s` : DASH);
      sT('latest-rate', cardTps !== null ? cardTps.toFixed(1) : DASH);
      const spdUnit = sr.querySelector?.('[data-ag-pulse-spd-unit="1"]');
      if (spdUnit) spdUnit.hidden = cardTps === null;
      sT('avg-rate', barTps !== null ? `${barTps.toFixed(1)} tok/s` : DASH);
      sT('speed-model', model);
      const eff = readTrigEffort(fbEl);
      const effLbl = sr.querySelector?.('[data-ag-pulse-effort-lbl="1"]');
      const effVal = byId('speed-effort');
      if (effLbl && effVal) {
        const showEff = Boolean(eff);
        effLbl.hidden = !showEff;
        effVal.hidden = !showEff;
        if (effVal.textContent !== eff) effVal.textContent = eff;
      }
      sT('context-summary', `${pct}%`);
      sT('context-tokens', `${fmtTok(uTok)} / ${fmtTok(maxTok)}`);

      const fl = byId('context-fill');
      if (fl?.style) fl.style.width = `${(uf * 100).toFixed(1)}%`;
      const rg = byId('context-ring');
      rg?.style?.setProperty?.('--used-angle', `${Math.round(uf * 360)}deg`);
      const ringFill = rg?.querySelector?.('.ag-ring-fill');
      if (ringFill?.setAttribute) {
        ringFill.setAttribute('stroke-dasharray', RING_C.toFixed(2));
        ringFill.setAttribute('stroke-dashoffset', (RING_C * (1 - uf)).toFixed(2));
      }

      try { gW()?.__agPulseExternalBridge?.({ event: 'render', data: snap, host: fbEl, conversationId: it.cid }); } catch {}
    };

    const isHidAnc = (el) =>
      !el ||
      el.hidden === true ||
      el.style?.display === 'none' ||
      !!(el.closest?.('.agy-home, aside, [data-testid="conversation-list-sidebar"], [data-testid="conversation-row-sidebar"], [hidden], [inert]'));
    const isTopWrap = (p) => {
      if (!p) return true;
      const c = String(p.className || '').trim();
      return !!(c && /\bmin-w-0\b/.test(c) && !/\b(?:flex|inline-flex|agy-composer-footer)\b/.test(c));
    };

    const findAnchors = (doc, knownConv = false) => {
      if (!doc) return [];
      const w = gW();
      if (!knownConv && !isConv(doc, w)) return [];
      const out = [], seen = new Set();
      let rawFts = isFn(doc.querySelectorAll) ? Array.from(doc.querySelectorAll(FT_SEL)) : [];
      if (rawFts.length === 0 && isFn(doc.querySelector)) {
        const oneFt = doc.querySelector(FT_SEL);
        if (oneFt) rawFts = [oneFt];
      }
      const boxMap = new Map();
      for (let i = 0; i < rawFts.length; i++) {
        const ft = rawFts[i];
        if (!ft || seen.has(ft) || isHidAnc(ft) || (!knownConv && !isConv(doc, w, ft))) continue;
        const box = ft.closest?.('[data-testid="agent-input-box"]') || null;
        if (box) {
          const prev = boxMap.get(box);
          if (prev) {
            if (/\bagy-composer-footer\b/.test(String(ft.className || '')) && !/\bagy-composer-footer\b/.test(String(prev.className || ''))) {
              const idx = out.indexOf(prev);
              if (idx >= 0) out[idx] = ft;
              seen.delete(prev);
              seen.add(ft);
              boxMap.set(box, ft);
            }
            continue;
          }
          boxMap.set(box, ft);
        }
        seen.add(ft);
        out.push(ft);
      }
      if (out.length > 0) return out;
      let mbs = isFn(doc.querySelectorAll) ? Array.from(doc.querySelectorAll('[data-testid="model-selector-trigger"]')) : [];
      if (mbs.length === 0 && isFn(doc.querySelector)) {
        const oneMb = doc.querySelector('[data-testid="model-selector-trigger"]');
        if (oneMb) mbs = [oneMb];
      }
      for (let i = 0; i < mbs.length; i++) {
        const mb = mbs[i], anc = mb?.parentElement;
        if (anc && !seen.has(anc) && !isHidAnc(mb) && !isTopWrap(anc) && (knownConv || isConv(doc, w, mb))) {
          seen.add(anc);
          out.push(anc);
        }
      }
      return out;
    };

    const hasAnyAnchor = (doc, knownConv = false) => {
      if (!doc) return false;
      const w = gW();
      if (!knownConv && !isConv(doc, w)) return false;
      const ft = doc.querySelector?.(FT_SEL);
      if (ft && !isHidAnc(ft) && (knownConv || isConv(doc, w, ft))) return true;
      const mb = doc.querySelector?.('[data-testid="model-selector-trigger"]');
      const anc = mb?.parentElement;
      return !!(anc && !isHidAnc(mb) && !isTopWrap(anc) && (knownConv || isConv(doc, w, mb)));
    };

    const seatIn = (anc, el) => {
      if (!anc || !el) return false;
      const kids = anc.children || [];
      if (/\bagy-composer-footer\b/.test(String(anc.className || '')) && kids.length >= 2 && isFn(anc.insertBefore)) {
        const last = kids[kids.length - 1];
        if (last && last !== el) { anc.insertBefore(el, last); return true; }
      }
      anc.appendChild(el);
      return true;
    };

    const syncOpenAttr = () => {
      const h = gD()?.documentElement;
      if (!h || typeof h.setAttribute !== 'function' || typeof h.removeAttribute !== 'function') return;
      let any = false;
      for (const it of insts.values()) {
        if ((it.xCard && !it.xCard.hidden) || (it.sCard && !it.sCard.hidden)) { any = true; break; }
      }
      if (any) h.setAttribute('data-ag-cs-pulse-card-open', '1');
      else h.removeAttribute('data-ag-cs-pulse-card-open');
    };

    const closeCards = (it, notify = false) => {
      if (!it || (!it.xCard || it.xCard.hidden) && (!it.sCard || it.sCard.hidden)) return false;
      if (it.xCard) it.xCard.hidden = true;
      if (it.sCard) it.sCard.hidden = true;
      it.xChip?.setAttribute('aria-expanded', 'false');
      it.sChip?.setAttribute('aria-expanded', 'false');
      syncOpenAttr();
      if (notify) {
        try { gW()?.__agPulseExternalBridge?.({ event: 'card', host: it.host, open: false }); } catch {}
      }
      return true;
    };

    const ensDocClick = (doc) => {
      if (docOff || !doc || typeof doc.addEventListener !== 'function') return;
      const onDoc = (ev) => {
        for (const it of insts.values()) {
          if (ev?.target === it.host || it.host.contains?.(ev?.target)) continue;
          closeCards(it, true);
        }
      };
      doc.addEventListener('click', onDoc);
      docOff = () => doc.removeEventListener('click', onDoc);
    };

    const refreshInst = async (it) => {
      const doc = gD();
      if (!it || !doc || !isConn(doc, it.host) || mode === 'off') return null;
      const cid = detCid(it.host, insts.size > 1);
      return reqSnap({ conversationId: cid, force: false }, it.host);
    };

    const createBarInst = (doc, anc) => {
      const w = gW();
      const E = (t, a, k) => mk(doc, t, a, k);
      const host = E('div', {
        ...NO_TR_HOST_ATTRS,
        [FALLBACK_ATTR]: '1',
        [PRISM_BAR_ATTR]: 'true',
      });
      if (typeof host.attachShadow !== 'function') return null;
      const sr = host.attachShadow({ mode: 'open' });
      sr.appendChild(E('style', { 'data-ag-ui-shadow': '1', text: CSS }));

      const t0 = gStr();
      const sChip = E('button', { type: 'button', cls: 'chip', 'data-card': 'speed', 'aria-expanded': 'false' }, [
        E('span', { id: 'tps', text: DASH }),
        E('span', { cls: 'speed-unit', hidden: true, text: 'tok/s' }),
      ]);
      const xChip = E('button', {
        type: 'button',
        cls: 'chip',
        'data-card': 'context',
        'aria-expanded': 'false',
        'aria-label': String(t0.ctxAriaTpl || 'Context used {0}%').replace(/\{0\}/g, '0'),
      }, [
        E('span', { cls: 'context-ring', id: 'context-ring' }, [mkSvgRing(doc)]),
        E('span', { id: 'context-percent', text: '0%' }),
      ]);

      const sCard = E('section', { cls: 'card', id: 'speed-card', 'data-ag-ui-spd-card': '1', hidden: true }, [
        E('div', { cls: 'spd-h' }, [
          E('span', { 'aria-hidden': 'true' }),
          E('div', { cls: 'spd-tg' }, [
            E('span', { cls: 'spd-big' }, [
              E('span', { id: 'latest-rate', text: DASH }),
              E('small', { cls: 'spd-u', 'data-ag-pulse-spd-unit': '1', hidden: true, text: 'tok/s' }),
            ]),
            E('span', { cls: 'spd-sub' }, [
              E('span', { cls: 'spd-lat', 'data-fb-i18n': 'speedLatestLabel', text: t0.speedLatestLabel }),
              E('span', { cls: 'spd-dot', 'aria-hidden': 'true', text: ' \u00b7 ' }),
              E('span', { id: 'speed-model', text: DASH }),
            ]),
          ]),
          E('span', { 'aria-hidden': 'true' }),
        ]),
        E('dl', null, [
          E('dt', { 'data-fb-i18n': 'speedAvgLabel', text: t0.speedAvgLabel }),
          E('dd', { id: 'avg-rate', text: DASH }),
          E('dt', { 'data-fb-i18n': 'speedTtftLabel', text: t0.speedTtftLabel }),
          E('dd', { id: 'ttft', text: DASH }),
          E('dt', { 'data-fb-i18n': 'speedEffortLabel', 'data-ag-pulse-effort-lbl': '1', hidden: true, text: t0.speedEffortLabel }),
          E('dd', { id: 'speed-effort', 'data-ag-pulse-effort-val': '1', hidden: true, text: '' }),
        ]),
      ]);

      const cmpIcoBtn = E('button', {
        ...NO_TR_HOST_ATTRS,
        type: 'button',
        cls: 'c-ico ctx-cmp-ico notranslate',
        'data-ag-pulse-compact-icon': '1',
        'data-fb-i18n-title': 'compactBtn',
        title: t0.compactBtn,
        'aria-label': t0.compactBtn,
      }, [mkSvgIcon(doc, ['M2.5 6.5h4v-4M13.5 9.5h-4v4M6.5 6.5L2 2M9.5 9.5L14 14'])]);

      const refIcoBtn = E('button', {
        ...NO_TR_HOST_ATTRS,
        type: 'button',
        cls: 'c-ico ctx-ref-ico notranslate',
        'data-ag-pulse-refresh': '1',
        'data-fb-i18n-title': 'refreshBtn',
        title: t0.refreshBtn,
        'aria-label': t0.refreshBtn,
      }, [mkSvgIcon(doc, ['M13 8a5 5 0 1 1-1.6-3.7', 'M13 2.5v2.8h-2.8'])]);

      const cmpBtn = E('button', {
        ...NO_TR_HOST_ATTRS,
        type: 'button',
        cls: 'pv-cmp notranslate',
        'data-ag-pulse-compact': '1',
        hidden: true,
        text: t0.compactBtn,
      });

      const xCard = E('section', {
        cls: 'card context-card',
        id: 'context-card',
        'data-ag-ui-ctx-card': '1',
        hidden: true,
      }, [
        E('div', { cls: 'ctx-h' }, [
          cmpIcoBtn,
          E('div', { cls: 'ctx-tg' }, [
            E('span', { cls: 'ctx-p', id: 'context-summary', 'data-ag-pulse-ctx-pct': '1', text: '0%' }),
            E('span', { cls: 'ctx-subline' }, [
              E('span', { cls: 'ctx-t', 'data-ag-ui-ctx-title': '1', 'data-fb-i18n': 'ctxTitle', text: t0.ctxTitle }),
              E('span', { cls: 'ctx-dot', 'aria-hidden': 'true', text: ' \u00b7 ' }),
              E('span', { cls: 'ctx-k', id: 'context-tokens', 'data-ag-pulse-capacity': '1', text: `${DASH} / 512k` }),
            ]),
          ]),
          refIcoBtn,
        ]),
        E('div', { cls: 'track', id: 'context-track' }, [E('i', { id: 'context-fill' })]),
        E('div', { cls: 'ctx-sub', 'data-ag-pulse-subagents': '1', hidden: true }),
        cmpBtn,
        E('div', { cls: 'ctx-s', 'data-ag-pulse-sep': '1', hidden: true }),
        E('section', { cls: 'q-sec', 'data-ag-pulse-quotas': '1', hidden: true }, [
          E('div', { cls: 'q-h' }, [
            E('span', { cls: 'q-t', 'data-ag-pulse-quota-title': '1', 'data-fb-i18n': 'quota5hTitle', text: t0.quota5hTitle }),
            E('span', { cls: 'q-c', 'data-ag-pulse-cache': '1', hidden: true, text: '' }),
          ]),
          E('div', { cls: 'q-l', 'data-ag-pulse-qrows': '1' }),
        ]),
      ]);

      sr.appendChild(E('div', { cls: 'bar' }, [sChip, xChip]));
      sr.appendChild(sCard);
      sr.appendChild(xCard);

      const it = {
        anc, host, sr, sChip, xChip, sCard, xCard,
        ro: null, curFtTier: 0, curBarTier: 0, pendW: 0, hasPendW: false, lastFtTv: '', lastBarTv: '', rafId: null, tmId: null, cid: null, snap: null,
      };

      refIcoBtn.addEventListener('click', (e) => {
        e?.preventDefault?.();
        e?.stopPropagation?.();
        if (!w.__agCsPulseBridgeInst) void refreshInst(it);
      });

      const markAct = () => { activeHost = host; };
      host.addEventListener?.('pointerdown', markAct);
      host.addEventListener?.('focusin', markAct);

      const tog = (card, btn) => {
        const nx = !!(card.hidden);
        activeHost = host;
        for (const other of insts.values()) {
          if (other !== it) closeCards(other, false);
        }
        sCard.hidden = xCard.hidden = true;
        sChip.setAttribute('aria-expanded', 'false');
        xChip.setAttribute('aria-expanded', 'false');
        card.hidden = !nx;
        btn.setAttribute('aria-expanded', String(nx));
        syncOpenAttr();
        if (nx) void refreshInst(it);
        const data = it.cid === detCid(host, insts.size > 1) ? it.snap : null;
        try { w.__agPulseExternalBridge?.({ event: 'card', host, open: nx, data }); } catch {}
      };
      xChip.addEventListener('click', (e) => { e?.stopPropagation?.(); tog(xCard, xChip); });
      sChip.addEventListener('click', (e) => { e?.stopPropagation?.(); tog(sCard, sChip); });

      seatIn(anc, host);
      insts.set(anc, it);
      instByHost.set(host, it);
      attachTierRec(it);
      return it;
    };

    const reconcileBars = (doc) => {
      const w = gW();
      if (!doc || !w) return { mounted: false, added: [], reseated: [] };
      const anchors = findAnchors(doc, true);
      const ancSet = new Set(anchors);
      for (const [anc, it] of Array.from(insts.entries())) {
        if (!ancSet.has(anc) || !isConn(doc, anc)) disposeInst(it, true);
      }
      const added = [], reseated = [];
      for (let i = 0; i < anchors.length; i++) {
        const anc = anchors[i];
        const existing = insts.get(anc);
        if (existing) {
          if (!isConn(doc, existing.host) || existing.host.parentElement !== anc) {
            try {
              seatIn(anc, existing.host);
              reseated.push(existing);
            } catch {}
          }
          attachTierRec(existing);
        } else {
          const created = createBarInst(doc, anc);
          if (created) added.push(created);
        }
      }
      syncPrimaryId();
      purgeOrphans(doc);
      if (insts.size > 0) {
        clrExtTiers();
        ensDocClick(doc);
        yielded = false;
      } else {
        if (docOff) { try { docOff(); } catch {} docOff = null; }
        clrPoll();
      }
      for (let i = 0; i < added.length; i++) {
        try { w.__agPulseExternalBridge?.({ event: 'mount', host: added[i].host }); } catch {}
      }
      for (let i = 0; i < reseated.length; i++) {
        try { w.__agPulseExternalBridge?.({ event: 'mount', host: reseated[i].host }); } catch {}
      }
      return { mounted: insts.size > 0, added, reseated };
    };

    let lastHealAt = 0;
    const HC_A = 'data-hover-card-popup';
    const SB_SEL = 'aside,[data-testid="sidebar-split"]>div:first-child,[data-testid="conversation-row-sidebar"],[data-testid="project-header"],[data-hover-card-popup]';
    const IGN_STREAM_SEL =
      '[data-testid="autoscroll-viewport"],[data-testid="planner-response-text"],[data-testid="agent-response"],[data-markdown-root],[data-testid="background-task-command"],[data-testid="running-items-card"],' + SB_SEL + ',[data-op-thought="1"],.ag-prism-thought-overlay,.ag-cs-crab,.ag-anim-icon,.ag-cs-thinking-spark,[data-agy-hans-ui],#agy-theme-switcher,#agy-theme-menu,#antigravity-quota-widget,#antigravity-translation-audit';
    const isHcPortal = (el) => {
      if (!el || el.tagName === 'BODY' || el.tagName === 'HTML') return false;
      const h = (n, k) => !!n?.hasAttribute?.(k), f = el.firstElementChild;
      return h(el, HC_A) || h(f, HC_A) || h(f?.firstElementChild, HC_A) || (h(el, 'data-base-ui-portal') && !!el.querySelector?.('[data-hover-card-popup]'));
    };
    const isIgnoredStreamNode = (t) => {
      const el = t?.nodeType === 1 ? t : t?.parentElement;
      return !!(el && (isHcPortal(el) || (el.closest && !el.closest('.agy-composer-footer,[data-testid="input-box-bottom-toolbar"]') && el.closest(IGN_STREAM_SEL))));
    };

    const anchorsChanged = (doc) => {
      const ancs = findAnchors(doc, true);
      if (ancs.length !== insts.size) return true;
      for (let i = 0; i < ancs.length; i++) {
        const it = insts.get(ancs[i]);
        if (!it || !isConn(doc, it.host) || it.host.parentElement !== ancs[i]) return true;
      }
      return false;
    };

    const ensSeatObs = () => {
      const w = gW(), doc = gD();
      if (!w || !doc || mode === 'off') return;
      const runHeal = () => {
        healTm = null;
        lastHealAt = Date.now();
        if (mode === 'off') return;
        const d = gD(), wn = gW();
        if (!d || !wn) return;
        if (!isConv(d, wn)) {
          yielded = false;
          if (insts.size > 0) unmountFb(true);
          hideExt(false);
          return;
        }
        if (mode === 'on') {
          hideExt(true);
        } else {
          showExt();
          if (hasExt(null, true)) { yielded = true; if (insts.size > 0) unmountFb(true); ensTierObs(); return; }
        }
        if (insts.size > 0) {
          const res = reconcileBars(d);
          if (res.added.length > 0) void refresh();
          else if (insts.size > 0) ensTierObs();
        } else if ((mode === 'on' || waitTm === null) && findAnchors(d, true).length > 0) {
          mountFb();
        }
      };
      const schedHeal = (fast = false) => {
        if (mode === 'off' || healTm !== null) return;
        const wait = fast || Date.now() - lastHealAt >= 180 ? 45 : 180;
        healTm = setTimeout(runHeal, wait);
        healTm?.unref?.();
      };
      if (!seatObs && isFn(w.MutationObserver) && (doc.body || doc.documentElement)) {
        seatObs = new w.MutationObserver((recs) => {
          if (mode === 'off' || healTm !== null) return;
          if (Array.isArray(recs) && recs.length > 0) {
            const ignAll = (l) => { if (l) for (let j = 0; j < l.length; j++) if (!isIgnoredStreamNode(l[j])) return false; return true; };
            let rel = false;
            for (let i = 0; i < recs.length; i++) {
              const r = recs[i], a = r?.addedNodes, rm = r?.removedNodes;
              if (isIgnoredStreamNode(r?.target) || (((a?.length || 0) + (rm?.length || 0)) && ignAll(a) && ignAll(rm))) continue;
              rel = true; break;
            }
            if (!rel) return;
          }
          const inC = isConv(doc, w);
          let bars = null;
          const gB = () => bars || (bars = findExtBars(doc)), visB = (b) => b && b.getAttribute?.(HID_ATTR) !== '1';
          if (!inC) {
            if (insts.size > 0 || gB().some(visB)) schedHeal(true);
            return;
          }
          if (insts.size > 0) {
            if (anchorsChanged(doc)) { schedHeal(false); return; }
          } else if (waitTm === null && !hasExt(gB(), true) && hasAnyAnchor(doc, true)) {
            schedHeal(true); return;
          }
          const extMissingTier = gB().some((b) => visB(b) && b.shadowRoot && !b.shadowRoot.querySelector?.(`style[${TIER_STYLE_ATTR}="1"]`));
          let deadExtTier = false;
          for (const anc of extTiers.keys()) { if (!isConn(doc, anc)) { deadExtTier = true; break; } }
          if (deadExtTier || extMissingTier || (mode === 'on' && gB().some((b) => visB(b) && b.getAttribute?.(FALLBACK_ATTR) !== '1'))) {
            schedHeal(false);
          }
        });
        try { seatObs.observe(doc.body || doc.documentElement, { childList: true, subtree: true }); } catch {}
      }
      if (!popOff && isFn(w.addEventListener)) {
        const onPop = () => schedHeal(true);
        w.addEventListener('popstate', onPop);
        popOff = () => w.removeEventListener?.('popstate', onPop);
      }
    };

    async function refresh() {
      const w = gW(), doc = gD();
      if (!envOpts && w?.__agPrismTelemetry && w.__agPrismTelemetry !== api) { unmountFb(); return null; }
      if (!isConv(doc, w)) {
        yielded = false;
        unmountFb(true);
        if (mode !== 'off') hideExt();
        return null;
      }
      if (mode === 'on') hideExt(true);
      else {
        showExt();
        if (hasExt(null, true)) { yielded = true; unmountFb(true); ensTierObs(); return null; }
      }
      if (mode !== 'off') {
        if (insts.size > 0 || ((mode === 'on' || !hasExt(null, true)) && waitTm === null && findAnchors(doc, true).length > 0)) {
          reconcileBars(doc);
        }
      }
      if (insts.size === 0) return null;
      ensTierObs();
      const live = Array.from(insts.values()).filter((it) => isConn(doc, it.host));
      if (live.length === 0) return null;
      const multi = live.length > 1;
      const reqByKey = new Map();
      for (let i = 0; i < live.length; i++) {
        const it = live[i];
        const cid = detCid(it.host, multi);
        const key = cid || `__pane_${i}`;
        if (!reqByKey.has(key)) reqByKey.set(key, reqSnap({ conversationId: cid, force: false }, it.host));
      }
      await Promise.all(reqByKey.values());
      return getSnapshotForBar();
    }

    function mountFb() {
      const w = gW(), doc = gD();
      if (!w || !doc || (typeof doc.attachShadow === 'undefined' && typeof doc.createElement !== 'function')) return false;
      if (!envOpts && w.__agPrismTelemetry && w.__agPrismTelemetry !== api) { unmountFb(); return false; }
      if (mode === 'off') return false;
      if (!isConv(doc, w)) {
        yielded = false;
        unmountFb(true);
        hideExt();
        ensSeatObs();
        return false;
      }
      if (mode === 'on') hideExt(true);
      else if (hasExt(null, true)) { yielded = true; unmountFb(true); ensSeatObs(); return false; }

      const res = reconcileBars(doc);
      ensSeatObs();
      if (!res.mounted) return false;
      ensHost();
      ensTierObs();
      ensBlur();
      if (res.added.length > 0 || pollTm === null) {
        void refresh();
        startPoll();
      }
      return true;
    }

    const getBars = () => {
      const doc = gD(), out = [];
      for (const it of insts.values()) if (isConn(doc, it.host)) out.push(it.host);
      return out;
    };

    const getBarForView = (node) => {
      const doc = gD();
      if (!node || !doc) return null;
      const direct = instByHost.get(node);
      if (direct && isConn(doc, direct.host)) return direct.host;
      const cvSel = '[data-testid="conversation-view"],[data-testid="agent-input-box"],.agy-composer-footer';
      const cv = node.matches?.(cvSel) ? node : node.closest?.(cvSel);
      if (cv) {
        for (const it of insts.values()) {
          if (isConn(doc, it.host) && (cv === it.anc || cv.contains?.(it.anc) || it.anc.contains?.(cv))) return it.host;
        }
        const ext = cv.querySelector?.('#' + BAR_ID + ',[data-ag-pulse-bar="true"]');
        if (ext && usableExt(doc, ext)) return ext;
      }
      return null;
    };

    const setActiveBar = (target) => {
      const doc = gD();
      if (!target) { activeHost = null; return null; }
      const h = instByHost.has(target) ? target : getBarForView(target);
      if (!h || !isConn(doc, h)) return null;
      activeHost = h;
      const it = instByHost.get(h);
      const data = it?.cid === detCid(h, insts.size > 1) ? it?.snap : null;
      try { gW()?.__agPulseExternalBridge?.({ event: 'focus', host: h, data }); } catch {}
      return h;
    };

    const getSnapshotForBar = (hostOrCid) => {
      if (typeof hostOrCid === 'string') return snapByCid.get(hostOrCid)?.snap || null;
      const it = hostOrCid ? instByHost.get(hostOrCid) || instByHost.get(getBarForView(hostOrCid)) : resolveActiveInst();
      if (!it) return hostOrCid ? null : lastSnap;
      const cid = detCid(it.host, insts.size > 1);
      return (it.cid === cid && it.snap) || (cid && snapByCid.get(cid)?.snap) || null;
    };

    const getState = () => {
      const doc = gD();
      let mountedCount = 0;
      for (const it of insts.values()) if (isConn(doc, it.host)) mountedCount++;
      const mounted = mountedCount > 0;
      const blurred = isBlur();
      if (mounted && blurred && pollTm !== null) { pollSusp = true; clrPoll(); }
      return {
        mode,
        mountedFallback: mounted,
        mountedCount,
        waitingForExternal: waitTm !== null,
        yieldedToExternal: !!(mode === 'auto' && (yielded || hasExt())),
        hasExternal: hasExt(),
        pollSuspended: !!(mounted && (pollSusp || blurred)),
      };
    };

    function sync(cfg) {
      if (cfg && typeof cfg.language === 'string' && cfg.language) {
        expLang = cfg.language.trim().toLowerCase() === 'auto' ? '' : normFbLang(cfg.language, gW());
      }
      const raw = cfg && cfg.telemetryModule;
      mode = raw === 'on' || raw === 'off' ? raw : 'auto';
      if (insts.size > 0 && mode !== 'off') {
        for (const it of insts.values()) {
          syncLblsFor(it.sr);
          if (it.snap && it.cid === detCid(it.host, insts.size > 1)) applySnapToInst(it, it.snap);
        }
      }
      if (mode === 'off') {
        yielded = false;
        unmountFb();
        hideExt();
        return getState();
      }
      ensBridge();
      ensSeatObs();
      const doc = gD(), w = gW();
      if (!isConv(doc, w)) {
        yielded = false;
        unmountFb(true);
        hideExt();
        ensHost();
        return getState();
      }
      if (mode === 'on') {
        yielded = false;
        clrWait();
        hideExt(true);
        ensHost();
        mountFb();
        return getState();
      }
      showExt();
      if (hasExt()) {
        yielded = true;
        unmountFb(true);
        ensHost();
        ensTierObs();
        if (detAt > 0 && rescTm === null) {
          rescTm = setTimeout(() => {
            rescTm = null;
            if (mode !== 'off' && !hasExt()) mountFb();
          }, GRACE_MS + 60);
          rescTm?.unref?.();
        }
        return getState();
      }
      if (insts.size > 0) {
        reconcileBars(doc);
        if (insts.size > 0) return getState();
      }
      if (findExtBars(doc).some((b) => b && b.getAttribute?.(FALLBACK_ATTR) !== '1' && isConn(doc, b) && !usableExt(doc, b))) {
        clrWait();
        mountFb();
        return getState();
      }
      if (waitTm === null) {
        const ms = isFin(cfg?.__fallbackDelayMs) && cfg.__fallbackDelayMs >= 0 ? cfg.__fallbackDelayMs : WAIT_MS;
        waitTm = setTimeout(waitTimerDone, ms);
        waitTm?.unref?.();
      }
      return getState();
    }

    function waitTimerDone() {
      waitTm = null;
      if (mode !== 'auto') return;
      if (!isConv(gD(), gW())) { unmountFb(true); hideExt(); return; }
      if (hasExt()) { yielded = true; unmountFb(true); ensHost(); ensTierObs(); return; }
      mountFb();
    }

    function destroy() {
      clrWait();
      clrSeat();
      unmountFb();
      syncOpenAttr();
      showExt();
      snapByCid.clear();
      const w = gW();
      if (w) {
        if (mApi && w.__agPrismMetricsBridge === mApi) delete w.__agPrismMetricsBridge;
        if (mRes && w.__agPrismMetricsResolve === mRes) delete w.__agPrismMetricsResolve;
      }
      yielded = false;
      lastSig = '';
      detAt = 0;
    }

    const api = {
      BAR_ID,
      PRISM_BAR_ID,
      PRISM_BAR_ATTR,
      FALLBACK_ATTR,
      METRICS_BINDING,
      DIRECTION_A_CSS: CSS,
      EXTERNAL_OVERRIDE_CSS,
      FB_KEYS,
      FB_ROWS,
      resolveFbStrings,
      sync,
      destroy,
      refresh,
      getLatestSnapshot: () => getSnapshotForBar(),
      getSnapshotForBar,
      getBars,
      getPrimaryBar: () => getPrimaryInst()?.host || null,
      getActiveBar: () => resolveActiveInst()?.host || null,
      setActiveBar,
      getBarForView,
      getState,
      createTelemetryController,
    };
    return api;
  }

  return createTelemetryController();
});
