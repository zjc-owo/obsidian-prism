"use strict";
/**
 * Obsidian Prism — Effort Core (vendor/effort-slider/effort-core.js)
 * Pure host-bridge contract: React Fiber reading (_rdAgFiber), model/effort
 * committing (_commitAgOpt), effortMemory persistence, 5-level slot mapping,
 * i18n resolution, and React 19 HostText-preserving DOM helpers.
 */
(function (root, factory) {
  try {
    var api = factory(root);
    if (typeof module === "object" && module && typeof module.exports === "object") {
      module.exports = api;
    }
    if (root && typeof root === "object") {
      root.__agPrismEffortCore = api;
    }
  } catch (err) {}
})(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : this, function (globalRoot) {
  var AG_EFFORT_ORDER = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
  var AG_EFFORT_LABELS = {
    auto: "Auto",
    off: "Off",
    minimal: "Minimal",
    low: "Low",
    medium: "Medium",
    high: "High",
    xhigh: "Extra",
    max: "Max"
  };
  var FIVE_EFFORT_SLOTS = ["auto", "low", "medium", "high", "max"];
  var AG_MODEL_LABEL_RE = /^(.*?)\s*\((auto|off|minimal|low|medium|high|xhigh|extra|max)(?:\s+thinking)?\)\s*$/i;
  var EFFORT_MEMORY_KEY = "ag.prism.effortMemory.v1";

  var _EFF_V = Object.create(null);
  _EFF_V.auto = 1;
  for (var _ei = 0; _ei < AG_EFFORT_ORDER.length; _ei += 1) _EFF_V[AG_EFFORT_ORDER[_ei]] = 1;

  var _EFF_ALIAS = Object.create(null);
  "xhigh:xhigh|extra|extra high|超高|极高|極高|特高|很高;high:high|高;medium:medium|med|中|中等;low:low|低;minimal:minimal|极低|極低|最小|最低|极简|極簡;max:max|最高|最大|极限|極限;off:off|关闭|關閉|关|關|不推理|无|無|none|disabled;auto:auto|自动|自動;adaptive:adaptive|自适应|自適應;thinking:thinking|深度思考|思考中|思考;fixed:fixed|固定".split(";").forEach(function (g) {
    var p = g.split(":"), k = p[0], vs = p[1].split("|");
    for (var i = 0; i < vs.length; i += 1) _EFF_ALIAS[vs[i]] = k;
  });

  function _normEffTxt(raw) {
    var s = String(raw || "").trim().replace(/^[(\uff08]+|[)\uff09]+$/g, "").trim().replace(/\s+thinking$/i, "").toLowerCase();
    return _EFF_ALIAS[s] || _EFF_ALIAS[s.replace(/(.+?)(?:思考|推理|强度|強度)$/, "$1")] || "";
  }

  function _sameEffTxt(a, b) {
    if (a === b) return true;
    var ka = _normEffTxt(a), kb = _normEffTxt(b);
    return ka && kb ? ka === kb : Boolean(a && b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase());
  }

  var _NO_TR_A = {
    "data-ag-i18n-skip": "1",
    "data-ag-no-tr": "1",
    "data-no-translate": "1",
    "data-translate": "no",
    translate: "no",
    "data-ag-localization-skip": "true",
    "data-agy-no-translate": "true",
    "data-antigravity-zh-skip": "1",
    "data-ag-no-i18n": ""
  };

  function markNoTranslate(el) {
    if (!el) return el;
    var hc = el.classList && el.classList.contains
      ? el.classList.contains("notranslate")
      : (typeof el.className === "string" && /(?:^|\s)notranslate(?:\s|$)/.test(el.className));
    if (hc && el.getAttribute && el.getAttribute("data-ag-i18n-skip") === "1" && el.getAttribute("data-antigravity-zh-skip") === "1" && el.getAttribute("data-ag-no-i18n") === "") {
      return el;
    }
    if (el.setAttribute) {
      for (var k in _NO_TR_A) {
        if (!el.getAttribute || el.getAttribute(k) !== _NO_TR_A[k]) el.setAttribute(k, _NO_TR_A[k]);
      }
    }
    if (!hc) {
      if (el.classList && el.classList.add) el.classList.add("notranslate");
      else if (typeof el.className === "string") el.className += (el.className ? " " : "") + "notranslate";
    }
    return el;
  }

  function _win(w) {
    return w || (typeof window !== "undefined" ? window : globalRoot);
  }

  function resolveStorage(win) {
    try {
      var w = _win(win);
      return (w && w.localStorage) || null;
    } catch (e) {
      return null;
    }
  }

  function getPrismRootAttr(doc, win, attr) {
    try {
      var d = doc || (win && win.document) || (typeof document !== "undefined" ? document : null);
      var r = d && d.documentElement;
      return (r && r.getAttribute && r.getAttribute(attr)) || "";
    } catch (e) {
      return "";
    }
  }

  function _normSliderLang(raw, win) {
    var v = String(raw || "").trim();
    if (!v || v.toLowerCase() === "auto") {
      var navObj = win ? win.navigator : (typeof navigator !== "undefined" ? navigator : null);
      v = String((navObj && navObj.language) || "").trim();
    }
    var s = v.toLowerCase().replace(/_/g, "-");
    if (!s || s === "auto") return "en";
    if (s === "yue" || s.startsWith("yue-") || s === "zh-yue" || s.includes("cantonese")) return "zh-CN";
    if (/^zh-(tw|hant|hk|mo)/.test(s) || s === "tw" || s === "hant") return "zh-TW";
    if (/^zh/.test(s)) return "zh-CN";
    if (/^(ja|jp)/.test(s) || s === "japanese") return "ja";
    if (/^(ko|kr)/.test(s) || s === "korean") return "ko";
    if (/^es/.test(s) || s === "spanish") return "es";
    if (/^fr/.test(s) || s === "french") return "fr";
    if (/^de/.test(s) || s === "german") return "de";
    return "en";
  }

  var EFFORT_STRINGS_I18N = {
    "zh-CN": {
      title: "推理等级",
      cardTitle: "推理强度",
      selectModel: "选择模型",
      auto: "自动",
      autoTooltip: "自动：让模型自己决定",
      autoUnsupported: "该模型不支持自动",
      resetDefault: "恢复默认",
      hintAuto: "由模型自己决定，点滑轨可改成手动",
      hintFixed: "这个模型的强度是固定的",
      minimal: "最低",
      low: "低",
      medium: "中",
      high: "高",
      xhigh: "超高",
      max: "极高",
      off: "关闭",
      fixed: "固定",
      unsupported: "该模型不支持"
    },
    "zh-TW": {
      title: "推理等級",
      cardTitle: "推理強度",
      selectModel: "選擇模型",
      auto: "自動",
      autoTooltip: "自動：讓模型自行決定",
      autoUnsupported: "此模型不支援自動",
      resetDefault: "恢復預設",
      hintAuto: "由模型自行決定，點擊滑軌可改為手動",
      hintFixed: "此模型的強度為固定值",
      minimal: "最低",
      low: "低",
      medium: "中",
      high: "高",
      xhigh: "超高",
      max: "極高",
      off: "關閉",
      fixed: "固定",
      unsupported: "此模型不支援"
    },
    en: {
      title: "Reasoning effort",
      cardTitle: "Reasoning effort",
      selectModel: "Select model",
      auto: "Auto",
      autoTooltip: "Auto: let the model decide",
      autoUnsupported: "Auto is not supported by this model",
      resetDefault: "Reset to default",
      hintAuto: "Decided by the model; click the track to set manually",
      hintFixed: "Reasoning effort is fixed for this model",
      minimal: "Minimal",
      low: "Low",
      medium: "Medium",
      high: "High",
      xhigh: "Extra high",
      max: "Max",
      off: "Off",
      fixed: "Fixed",
      unsupported: "Not supported by this model"
    },
    ja: {
      title: "推論レベル",
      cardTitle: "推論強度",
      selectModel: "モデルを選択",
      auto: "自動",
      autoTooltip: "自動：モデルに任せる",
      autoUnsupported: "このモデルは自動に非対応",
      resetDefault: "デフォルトに戻す",
      hintAuto: "モデルが自動決定します。トラックをクリックで手動切替",
      hintFixed: "このモデルの推論強度は固定です",
      minimal: "最小",
      low: "低",
      medium: "中",
      high: "高",
      xhigh: "特高",
      max: "最高",
      off: "オフ",
      fixed: "固定",
      unsupported: "このモデルでは非対応"
    },
    ko: {
      title: "추론 강도",
      cardTitle: "추론 강도",
      selectModel: "모델 선택",
      auto: "자동",
      autoTooltip: "자동: 모델이 스스로 결정",
      autoUnsupported: "이 모델은 자동을 지원하지 않음",
      resetDefault: "기본값으로 재설정",
      hintAuto: "모델이 스스로 결정합니다. 트랙을 클릭해 수동으로 전환",
      hintFixed: "이 모델의 추론 강도는 고정되어 있습니다",
      minimal: "최소",
      low: "낮음",
      medium: "중간",
      high: "높음",
      xhigh: "매우 높음",
      max: "최대",
      off: "끄기",
      fixed: "고정",
      unsupported: "이 모델에서 지원하지 않음"
    },
    es: {
      title: "Nivel de razonamiento",
      cardTitle: "Intensidad de razonamiento",
      selectModel: "Seleccionar modelo",
      auto: "Auto",
      autoTooltip: "Auto: dejar que el modelo decida",
      autoUnsupported: "Este modelo no admite automático",
      resetDefault: "Restablecer predeterminado",
      hintAuto: "Lo decide el modelo; haz clic en la barra para ajustar manualmente",
      hintFixed: "La intensidad de este modelo es fija",
      minimal: "Mínimo",
      low: "Bajo",
      medium: "Medio",
      high: "Alto",
      xhigh: "Muy alto",
      max: "Máx",
      off: "Desactivado",
      fixed: "Fijo",
      unsupported: "No compatible con este modelo"
    },
    fr: {
      title: "Effort de raisonnement",
      cardTitle: "Effort de raisonnement",
      selectModel: "Choisir un modèle",
      auto: "Auto",
      autoTooltip: "Auto : laisser le modèle décider",
      autoUnsupported: "Ce modèle ne prend pas en charge Auto",
      resetDefault: "Réinitialiser par défaut",
      hintAuto: "Décidé par le modèle ; cliquez sur la barre pour régler manuellement",
      hintFixed: "L’effort de ce modèle est fixe",
      minimal: "Minimal",
      low: "Faible",
      medium: "Moyen",
      high: "Élevé",
      xhigh: "Très élevé",
      max: "Max",
      off: "Désactivé",
      fixed: "Fixe",
      unsupported: "Non pris en charge par ce modèle"
    },
    de: {
      title: "Denktiefe",
      cardTitle: "Denktiefe",
      selectModel: "Modell wählen",
      auto: "Auto",
      autoTooltip: "Auto: Modell entscheiden lassen",
      autoUnsupported: "Auto wird von diesem Modell nicht unterstützt",
      resetDefault: "Auf Standard zurücksetzen",
      hintAuto: "Vom Modell gewählt; Leiste klicken für manuelle Wahl",
      hintFixed: "Die Denktiefe dieses Modells ist festgelegt",
      minimal: "Minimal",
      low: "Niedrig",
      medium: "Mittel",
      high: "Hoch",
      xhigh: "Sehr hoch",
      max: "Max",
      off: "Aus",
      fixed: "Fest",
      unsupported: "Von diesem Modell nicht unterstützt"
    }
  };

  function resolveEffortStrings(doc, win) {
    var lang = _normSliderLang(getPrismRootAttr(doc, win, "data-ag-cs-lang"), win);
    var fb = EFFORT_STRINGS_I18N[lang] || EFFORT_STRINGS_I18N.en;
    try {
      var loc = (win && win.__agCsLocales) || (globalRoot && globalRoot.__agCsLocales);
      var ui = loc && typeof loc.getUiStrings === "function" ? loc.getUiStrings(lang) : null;
      if (ui && typeof ui === "object") {
        return {
          lang: lang,
          title: ui.effortTitle || fb.title,
          cardTitle: ui.effortCardTitle || fb.cardTitle,
          selectModel: ui.effortSelectModel || fb.selectModel,
          auto: ui.effortAuto || fb.auto,
          autoTooltip: ui.effortAutoTooltip || fb.autoTooltip,
          autoUnsupported: ui.effortAutoUnsupported || fb.autoUnsupported,
          resetDefault: ui.effortResetDefault || fb.resetDefault,
          hintAuto: ui.effortHintAuto || fb.hintAuto,
          hintFixed: ui.effortHintFixed || fb.hintFixed,
          minimal: ui.effortMinimal || fb.minimal,
          low: ui.effortLow || fb.low,
          medium: ui.effortMedium || fb.medium,
          high: ui.effortHigh || fb.high,
          xhigh: ui.effortXHigh || fb.xhigh,
          max: ui.effortMax || fb.max,
          off: ui.effortOff || fb.off,
          fixed: ui.effortFixed || fb.fixed,
          unsupported: ui.effortUnsupported || fb.unsupported
        };
      }
    } catch (e) {}
    return Object.assign({ lang: lang }, fb);
  }

  function resolveEffortTitle(doc, win) {
    return resolveEffortStrings(doc, win).title;
  }

  function formatEffortLabel(effortKey, strings, fallbackRaw) {
    var st = strings || EFFORT_STRINGS_I18N.en;
    var k = String(effortKey || "").trim().toLowerCase();
    if (k === "extra") k = "xhigh";
    if (k === "auto") return st.auto || "Auto";
    if (k === "minimal") return st.minimal || "Minimal";
    if (k === "low") return st.low || "Low";
    if (k === "medium") return st.medium || "Medium";
    if (k === "high") return st.high || "High";
    if (k === "xhigh") return st.xhigh || "Extra high";
    if (k === "max") return st.max || "Max";
    if (k === "off") return st.off || "Off";
    if (k === "fixed") return st.fixed || "Fixed";
    return fallbackRaw || AG_EFFORT_LABELS[k] || effortKey || st.fixed || "Fixed";
  }

  function isClaudeModel(name) {
    if (!name || typeof name !== "string") return false;
    return /claude/i.test(name);
  }

  function isOffLevel(text) {
    if (text === null || text === undefined) return false;
    if (typeof text === "object") return isOffLevel(text.id || text.name || text.effort || text.label || "");
    return /^(?:off|none|disabled|0|关闭|关|不推理|无)$/.test(String(text).trim().toLowerCase());
  }

  function parseModelLabel(label) {
    if (!label || typeof label !== "string") return null;
    var match = AG_MODEL_LABEL_RE.exec(label.trim());
    if (!match) return null;
    var base = match[1].trim();
    var effort = match[2].toLowerCase();
    if (effort === "extra") effort = "xhigh";
    return {
      base: base,
      effort: effort,
      effortLabel: AG_EFFORT_LABELS[effort] || match[2]
    };
  }

  function _slug(s) {
    return String(s || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }

  function _isOrch(m) {
    if (!m) return false;
    if (typeof m === "string") return /\borchestrator\b|编排/i.test(m);
    return /\borchestrator\b|编排/i.test(String(m.label || "")) || /orchestrator/i.test(String(m.modelId || ""));
  }

  var _AG_TRIG_SEL = '[data-testid="model-selector-trigger"],button[aria-label^="Select model"]';
  var _AG_PANE_SEL = '[data-testid="agent-input-box"],[data-testid="conversation-view"],.surface-composer-card,[data-tiling-pane]';
  var _lastTrigStateByDoc = typeof WeakMap === "function" ? new WeakMap() : null;

  function _isSubTrigger(el) {
    return Boolean(el && el.closest && el.closest('[data-testid="subagent-tab-conversation"]'));
  }

  function _isTrigVisible(el) {
    if (!el || el.isConnected === false || el.hidden === true) return false;
    if (el.style && (el.style.display === "none" || el.style.visibility === "hidden")) return false;
    if (el.closest && el.closest("[hidden], .hidden")) return false;
    if (el.checkVisibility) {
      try { if (!el.checkVisibility()) return false; } catch (e) {}
    }
    return true;
  }

  function _isTrigExpanded(el) {
    if (!el || !el.getAttribute) return false;
    return el.getAttribute("aria-expanded") === "true"
      || el.getAttribute("data-state") === "open"
      || (el.hasAttribute && el.hasAttribute("data-popup-open") && el.getAttribute("data-popup-open") !== "false");
  }

  function _rememberActiveTrigger(doc, triggerEl, paneEl) {
    if (!doc || !_lastTrigStateByDoc) return;
    var prev = _lastTrigStateByDoc.get(doc) || { trigger: null, pane: null };
    if (triggerEl !== undefined) prev.trigger = triggerEl;
    if (paneEl !== undefined) prev.pane = paneEl;
    _lastTrigStateByDoc.set(doc, prev);
  }

  function _mainTrigs(sc) {
    var l = sc && sc.querySelectorAll ? sc.querySelectorAll(_AG_TRIG_SEL) : null;
    var o = [];
    if (l) for (var i = 0; i < l.length; i += 1) if (l[i] && !_isSubTrigger(l[i])) o.push(l[i]);
    return o;
  }

  function _findTriggerInNode(scope) {
    if (!scope) return null;
    if (scope.matches && scope.matches(_AG_TRIG_SEL) && !_isSubTrigger(scope) && scope.isConnected !== false) return scope;
    if (scope.querySelectorAll) {
      var cs = _mainTrigs(scope), fb = null;
      if (cs.length <= 1) return cs[0] || null;
      for (var j = 0; j < cs.length; j += 1) {
        if (_isTrigVisible(cs[j])) return cs[j];
        if (!fb) fb = cs[j];
      }
      return fb;
    }
    var q = scope.querySelector && scope.querySelector(_AG_TRIG_SEL);
    return q && !_isSubTrigger(q) ? q : null;
  }

  function findAntigravityPanel(doc) {
    var d = doc || (typeof document !== "undefined" ? document : null);
    return d && d.querySelector ? d.querySelector('[data-testid="model-selector-panel"]') : null;
  }

  function findAntigravityTrigger(doc, hintEl) {
    var d = doc || (typeof document !== "undefined" ? document : null);
    if (!d) return null;
    if (hintEl && hintEl.isConnected !== false) {
      var hHit = _findTriggerInNode(hintEl) || _findTriggerInNode(hintEl.closest && hintEl.closest(_AG_PANE_SEL));
      if (hHit) return hHit;
    }
    var visList = [], firstHidden = null;
    if (d.querySelectorAll) {
      var cands = _mainTrigs(d);
      if (cands.length === 1) return cands[0];
      for (var j = 0; j < cands.length; j += 1) {
        var cEl = cands[j];
        if (_isTrigVisible(cEl)) {
          if (_isTrigExpanded(cEl)) return cEl;
          visList.push(cEl);
        } else if (!firstHidden) {
          firstHidden = cEl;
        }
      }
    }
    if (visList.length > 1) {
      var openPanel = findAntigravityPanel(d);
      if (openPanel) {
        var pCtx = _rdAgFiber(openPanel);
        if (pCtx && pCtx.conversationId) {
          for (var pIdx = 0; pIdx < visList.length; pIdx += 1) {
            var tCtx = _rdAgFiber(visList[pIdx]);
            if (tCtx && tCtx.conversationId === pCtx.conversationId) return visList[pIdx];
          }
        }
      }
      var rec = _lastTrigStateByDoc ? _lastTrigStateByDoc.get(d) : null;
      if (rec) {
        if (rec.trigger && rec.trigger.isConnected !== false && !_isSubTrigger(rec.trigger) && _isTrigVisible(rec.trigger)) return rec.trigger;
        if (rec.pane && rec.pane.isConnected !== false && !_isSubTrigger(rec.pane)) {
          var fromRecPane = _findTriggerInNode(rec.pane);
          if (fromRecPane && _isTrigVisible(fromRecPane)) return fromRecPane;
        }
      }
      var actEl = d.activeElement;
      if (actEl && actEl !== d.body && actEl !== d.documentElement) {
        var actDirect = _findTriggerInNode(actEl);
        if (actDirect && _isTrigVisible(actDirect)) return actDirect;
        var actPane = actEl.closest && actEl.closest(_AG_PANE_SEL);
        if (actPane && !_isSubTrigger(actPane)) {
          var fromActPane = _findTriggerInNode(actPane);
          if (fromActPane && _isTrigVisible(fromActPane)) return fromActPane;
        }
      }
    }
    if (visList.length > 0) return visList[0];
    if (firstHidden) return firstHidden;
    var q = d.querySelector && (d.querySelector('[data-testid="model-selector-trigger"]') || d.querySelector('button[aria-label^="Select model"]'));
    return q && !_isSubTrigger(q) ? q : null;
  }

  function _isTrigLocked(doc, hintEl) {
    var tr = (hintEl && hintEl.isConnected !== false && hintEl.matches && hintEl.matches(_AG_TRIG_SEL) && !_isSubTrigger(hintEl))
      ? hintEl
      : findAntigravityTrigger(doc, hintEl);
    if (!tr) return false;
    if (tr.disabled === true || (tr.hasAttribute && tr.hasAttribute("disabled")) || (tr.getAttribute && tr.getAttribute("aria-disabled") === "true")) return true;
    var dd = tr.getAttribute && tr.getAttribute("data-disabled");
    return dd !== null && dd !== undefined && dd !== "false";
  }

  function getReactFiber(el) {
    if (!el || typeof el !== "object") return null;
    var raw = null, ks = Object.keys(el);
    for (var i = 0; i < ks.length; i += 1) {
      if (ks[i].indexOf("__reactFiber$") === 0 || ks[i].indexOf("__reactInternalInstance$") === 0) {
        raw = el[ks[i]];
        break;
      }
    }
    if (!raw) return null;
    if (raw.alternate) {
      var root = raw, g = 0;
      while (root.return && g < 80) { root = root.return; g += 1; }
      if (root && root.stateNode && root.stateNode.current && root.stateNode.current !== root) return raw.alternate;
    }
    return raw;
  }

  function buildEffortIndexFromOptions(list) {
    var out = new Map();
    if (!Array.isArray(list)) return out;
    for (var i = 0; i < list.length; i += 1) {
      var o = list[i];
      if (!o || o.isCustom || typeof o.label !== "string" || _isOrch(o)) continue;
      var p = parseModelLabel(o.label);
      if (!p) continue;
      var m = out.get(p.base);
      if (!m) { m = new Map(); out.set(p.base, m); }
      if (!m.has(p.effort)) m.set(p.effort, o);
    }
    return out;
  }

  function normalizeEffortIndex(raw, opts) {
    var out = buildEffortIndexFromOptions(opts);
    if (!(raw instanceof Map)) return out;
    raw.forEach(function (inn, rk) {
      if (!(inn instanceof Map) || !inn.size) return;
      var db = "";
      inn.forEach(function (o) {
        if (db || !o || typeof o.label !== "string") return;
        var p = parseModelLabel(o.label);
        if (p && p.base) db = p.base;
      });
      var k = db || String(rk || "");
      if (!k) return;
      var mg = out.get(k) || new Map();
      inn.forEach(function (o, ek) {
        var nk = String(ek || "").toLowerCase();
        if (nk === "extra") nk = "xhigh";
        if (nk && o && !mg.has(nk)) mg.set(nk, o);
      });
      if (mg.size) out.set(k, mg);
    });
    return out;
  }

  function _luEff(idx, base) {
    if (!base || !(idx instanceof Map)) return null;
    var d = idx.get(base);
    if (d instanceof Map && d.size) return d;
    var w = _slug(base), hit = w ? idx.get(w) : null;
    if (!(hit instanceof Map && hit.size) && w) {
      hit = null;
      idx.forEach(function (v, k) {
        if (!hit && v instanceof Map && v.size && _slug(k) === w) hit = v;
      });
    }
    return hit;
  }

  function _resOrch(ctx, ovr) {
    var pk = ctx && (ctx.orchPick || ctx.orchestratorPick);
    var ps = ctx && (ctx.orchPlanners || ctx.orchestratorPlanners);
    if (!pk || typeof pk.select !== "function" || !Array.isArray(ps) || !ps.length) return null;
    var f = function (r) {
      if (!r) return null;
      if (typeof r === "object" && typeof r.label === "string") return r;
      for (var i = 0; i < ps.length; i += 1) {
        if (ps[i] && (ps[i].value === r || ps[i].modelId === r || ps[i].label === r)) return ps[i];
      }
      return null;
    };
    var def = f(ctx.orchDef || ctx.orchestratorDefaultPlanner) || ps[0] || null;
    var act = f(ovr) || f(pk.model) || def;
    var oi = ctx.orchIdx || ctx.orchestratorPlannerIndex;
    return act ? { opt: act, def: def, idx: oi instanceof Map && oi.size ? oi : ctx.effortIndex } : null;
  }

  function _rdAgFiber(el) {
    var cur = getReactFiber(el);
    if (!cur) return null;
    var sc = null, ip = null, op = null, cid, hasC = false, gm = null;
    for (var step = 0; cur && step < 500; step += 1, cur = cur.return) {
      var props = cur.memoizedProps;
      if (!props || typeof props !== "object") continue;
      var val = props.value;
      if (!sc && val && typeof val === "object" && val.effortIndex instanceof Map && Array.isArray(val.modelOptions)) sc = val;
      if (typeof props.setIsOpen === "function" && typeof props.setSelectedModel === "function" && Array.isArray(props.modelOptions)) {
        if (!ip) ip = props;
        op = props;
      }
      if (!hasC && ("conversationId" in props) && ("placement" in props)) {
        hasC = true;
        cid = props.conversationId;
      }
      if (!gm && val && typeof val === "object" && typeof val.setModelConfigByLabelForConversation === "function") gm = val;
      if (sc && op && hasC && gm) break;
    }
    if (!sc && !ip && !op && !gm) return null;
    var mos = (op && op.modelOptions) || (ip && ip.modelOptions) || (sc && sc.modelOptions) || (gm && gm.visibleModelConfigs) || [];
    var sel = (op && op.selectedModel) || (ip && ip.selectedModel) || (sc && sc.selectedModel)
      || (gm && (hasC && typeof gm.getModelConfigForConversation === "function" ? gm.getModelConfigForConversation(cid) : gm.currentModelConfig))
      || null;
    var _fn = function (o, k) { return o && typeof o[k] === "function" ? o[k] : null; };
    var ops = Array.isArray(sc && sc.orchestratorPlanners) ? sc.orchestratorPlanners : [];
    return {
      effortIndex: normalizeEffortIndex(sc && sc.effortIndex, mos),
      modelOptions: mos,
      selectedModel: sel,
      orchPlanners: ops,
      orchIdx: normalizeEffortIndex(sc && sc.orchestratorPlannerIndex, ops),
      orchDef: (sc && sc.orchestratorDefaultPlanner) || null,
      orchPick: sc && sc.orchestratorPick && typeof sc.orchestratorPick === "object" ? sc.orchestratorPick : null,
      groups: (sc && sc.groups) || [],
      conversationId: cid,
      hasConversationSelector: hasC,
      setModelConfigByLabelForConversation: _fn(gm, "setModelConfigByLabelForConversation"),
      setCurrentModelConfigByLabel: _fn(gm, "setCurrentModelConfigByLabel"),
      unwrappedSetSelectedModel: _fn(op, "setSelectedModel") || _fn(ip, "setSelectedModel") || _fn(sc, "setSelectedModel"),
      setIsOpen: _fn(op, "setIsOpen") || _fn(ip, "setIsOpen") || _fn(sc, "setIsOpen"),
      isOpen: Boolean((op && op.open) || (ip && ip.open))
    };
  }

  var _SORT_ORDER = ["auto"].concat(AG_EFFORT_ORDER);

  function resolveModelEffortProfile(ctx, targetModelOrBase, _effMap, planOvr, doc, win) {
    if (!ctx) return null;
    var selected = ctx.selectedModel, modelObj = null, baseName = "", activeEffort = "";
    if (typeof targetModelOrBase === "string" && targetModelOrBase) baseName = targetModelOrBase;
    else if (targetModelOrBase && typeof targetModelOrBase === "object") modelObj = targetModelOrBase;
    else modelObj = selected;
    var isOrch = _isOrch(modelObj || baseName), idx = ctx.effortIndex, orchTune = false;
    if (isOrch) {
      var pi = _resOrch(ctx, planOvr);
      if (pi && pi.opt) { modelObj = pi.opt; idx = pi.idx || ctx.effortIndex; orchTune = true; }
    }
    if (typeof (modelObj && modelObj.label) === "string") {
      var parsed = parseModelLabel(modelObj.label);
      if (parsed) { baseName = parsed.base; activeEffort = parsed.effort; }
      else baseName = modelObj.label;
    }
    var byEffort = _luEff(idx, baseName);
    if (byEffort && byEffort.size >= 2) {
      var sortedKeys = _SORT_ORDER.filter(function (k) { return byEffort.has(k); });
      if (!activeEffort) {
        var rem = _effMap && _effMap.get(baseName);
        if (rem && byEffort.has(rem)) activeEffort = rem;
        else {
          var selParsed = selected && parseModelLabel(selected.label);
          activeEffort = (selParsed && selParsed.base === baseName && byEffort.has(selParsed.effort))
            ? selParsed.effort
            : byEffort.has("medium") ? "medium" : (sortedKeys[0] || "");
        }
      }
      var levels = sortedKeys.map(function (k) {
        return { effort: k, label: AG_EFFORT_LABELS[k] || k, modelOption: byEffort.get(k) };
      });
      var currentIndex = Math.max(0, sortedKeys.indexOf(activeEffort));
      var isClaude = isClaudeModel(baseName), ck = sortedKeys[currentIndex];
      return {
        baseName: baseName,
        isOrchestrator: isOrch,
        orchestratorTunable: orchTune,
        isClaude: isClaude,
        theme: isClaude ? "claude" : "codex",
        locked: false,
        levels: levels,
        currentIndex: currentIndex,
        currentEffort: ck || activeEffort,
        currentLabel: AG_EFFORT_LABELS[ck] || activeEffort,
        modelOption: byEffort.get(ck) || modelObj
      };
    }
    var sP = modelObj && parseModelLabel(modelObj.label), sE = sP ? sP.effort : "fixed";
    var strings = resolveEffortStrings(doc, win);
    var sL = sP ? sP.effortLabel : strings.fixed;
    var bn = baseName || (modelObj && modelObj.label) || "", sC = isClaudeModel(bn);
    return {
      baseName: bn,
      isOrchestrator: isOrch,
      orchestratorTunable: false,
      isClaude: sC,
      theme: sC ? "claude" : "codex",
      locked: true,
      levels: [{ effort: sE, label: sL, modelOption: modelObj }],
      currentIndex: 0,
      currentEffort: sE,
      currentLabel: sL,
      modelOption: modelObj
    };
  }

  function extractEffortKey(item) {
    return item == null
      ? ""
      : typeof item === "object"
        ? String(item.effort || item.id || item.value || item.key || item.label || "")
        : String(item);
  }

  function _extEffLbl(item, effortKey, seat) {
    if (typeof (item && item.label) === "string" && item.label) return item.label;
    if (seat && typeof seat.formatEffortLabel === "function") {
      try { var f = seat.formatEffortLabel(effortKey); if (f) return String(f); } catch (e) {}
    }
    return AG_EFFORT_LABELS[String(effortKey || "").toLowerCase()] || String(effortKey || "");
  }

  /**
   * Direction A 5-slot reasoning effort mapper:
   * - auto   -> auto (disabled when unsupported)
   * - low    -> low, falling back to minimal ONLY when low is unsupported
   * - medium -> medium
   * - high   -> high
   * - max    -> highest tier above high (max preferred, then xhigh)
   * - off never appears as a segment; out-of-range active tiers select 0 segments
   *   and show the host tier label faithfully on the right.
   * - fixed-only models disable all 5 segments and display localized Fixed on the right.
   */
  function mapEffortProfileTo5Slots(profile, strings, opts) {
    var st = strings || EFFORT_STRINGS_I18N.en;
    var triggerLocked = Boolean(opts && opts.triggerLocked);
    var rawLevels = Array.isArray(profile && profile.levels) ? profile.levels : [];
    var byKey = new Map();
    for (var i = 0; i < rawLevels.length; i += 1) {
      var lv = rawLevels[i];
      var rk = String(extractEffortKey(lv) || "").trim().toLowerCase();
      if (rk === "extra") rk = "xhigh";
      if (rk && !byKey.has(rk)) byKey.set(rk, lv);
    }

    var curEffRaw = String((profile && profile.currentEffort) || "").trim().toLowerCase();
    var curEff = curEffRaw === "extra" ? "xhigh" : curEffRaw;
    var curLevel = (curEff && byKey.get(curEff)) || (typeof (profile && profile.currentIndex) === "number" ? rawLevels[profile.currentIndex] : null) || null;
    var curRawLabel = (profile && typeof profile.currentLabel === "string" && profile.currentLabel)
      || (curLevel && typeof curLevel.label === "string" && curLevel.label)
      || (AG_EFFORT_LABELS[curEff] || "");

    var locked = Boolean((profile && profile.locked) || rawLevels.length <= 1);
    var isOrch = Boolean(profile && profile.isOrchestrator);
    var orchTunable = Boolean(profile && profile.orchestratorTunable);
    var isOrchAutoOnly = Boolean(isOrch && !orchTunable && locked && !triggerLocked && (curEff === "fixed" || curEff === "auto" || !curEff));
    var isFixedOnly = Boolean(!isOrchAutoOnly && (curEff === "fixed" || (byKey.size === 1 && byKey.has("fixed")) || (locked && !triggerLocked && byKey.size === 0)));

    var targets = {
      auto: null,
      low: null,
      medium: null,
      high: null,
      max: null
    };
    if (!isFixedOnly && !isOrchAutoOnly) {
      targets.auto = byKey.has("auto") ? "auto" : null;
      targets.low = byKey.has("low") ? "low" : byKey.has("minimal") ? "minimal" : null;
      targets.medium = byKey.has("medium") ? "medium" : null;
      targets.high = byKey.has("high") ? "high" : null;
      targets.max = byKey.has("max") ? "max" : byKey.has("xhigh") ? "xhigh" : null;
    }

    var rawLblKey = _normEffTxt(curRawLabel);
    var isCustomLabel = Boolean(
      curRawLabel &&
      ((rawLblKey && rawLblKey !== curEff && !(rawLblKey === "xhigh" && curEff === "max")) ||
        (!rawLblKey && curEff && !_sameEffTxt(curRawLabel, curEff)))
    );

    var groupDisabled = Boolean(locked || triggerLocked || isFixedOnly || isOrchAutoOnly);
    var activeSlotId = null;
    var displayValue = "";

    if (isOrchAutoOnly) {
      activeSlotId = "auto";
      displayValue = st.auto;
    } else if (isFixedOnly) {
      activeSlotId = null;
      displayValue = st.fixed;
    } else {
      if (!isCustomLabel && curEff) {
        for (var si = 0; si < FIVE_EFFORT_SLOTS.length; si += 1) {
          var sid = FIVE_EFFORT_SLOTS[si];
          if (targets[sid] && targets[sid] === curEff) {
            activeSlotId = sid;
            break;
          }
        }
      }
      if (!isCustomLabel && curEff) {
        displayValue = formatEffortLabel(curEff, st, curRawLabel);
      } else {
        displayValue = curRawLabel || AG_EFFORT_LABELS[curEff] || curEff || st.fixed;
      }
    }

    var slots = [];
    for (var j = 0; j < FIVE_EFFORT_SLOTS.length; j += 1) {
      var id = FIVE_EFFORT_SLOTS[j];
      var tEff = targets[id];
      var supported = isOrchAutoOnly ? id === "auto" : Boolean(tEff && byKey.has(tEff));
      var active = activeSlotId === id;
      var disabled = Boolean(!supported || groupDisabled);
      var unsupported = !supported;
      slots.push({
        id: id,
        label: st[id] || AG_EFFORT_LABELS[id] || id,
        targetEffort: isOrchAutoOnly && id === "auto" ? "auto" : tEff,
        supported: supported,
        disabled: disabled,
        unsupported: unsupported,
        active: active,
        title: unsupported ? st.unsupported : "",
        levelItem: supported && tEff ? byKey.get(tEff) || null : null
      });
    }

    return {
      slots: slots,
      activeSlotId: activeSlotId,
      displayValue: displayValue,
      displayKey: (!isCustomLabel && curEff) || activeSlotId || rawLblKey || String(displayValue || "").trim().toLowerCase(),
      groupDisabled: groupDisabled,
      isFixedOnly: isFixedOnly,
      isOrchAutoOnly: isOrchAutoOnly
    };
  }

  function _commitAgOpt(ctx, targetOption, isOrchPlan, keepOpen, triggerEl) {
    if (!ctx || !(targetOption && targetOption.label)) return false;
    var shouldKeep = keepOpen !== false;
    try {
      var pk = ctx.orchPick || ctx.orchestratorPick;
      if (isOrchPlan && typeof (pk && pk.select) === "function") {
        var def = ctx.orchDef || ctx.orchestratorDefaultPlanner;
        pk.select(def && def.value === targetOption.value ? 0 : targetOption.value);
        if (shouldKeep) {
          try { ctx.setIsOpen && ctx.setIsOpen(true); } catch (e) {}
        }
        return true;
      }
      if (typeof ctx.setModelConfigByLabelForConversation === "function") {
        ctx.setModelConfigByLabelForConversation(targetOption.label, ctx.conversationId, shouldKeep);
        return true;
      }
      if (typeof ctx.unwrappedSetSelectedModel === "function") {
        var d = typeof document !== "undefined" ? document : null;
        var pScope = triggerEl && triggerEl.closest ? triggerEl.closest('[data-testid="agent-input-box"],[data-testid="conversation-view"]') : null;
        var ed = (pScope && pScope.querySelector && pScope.querySelector('[contenteditable="true"]')) || (d && d.querySelector && d.querySelector('[contenteditable="true"]'));
        var prevFocus = d && d.activeElement;
        var onFocus = function (ev) {
          ev && ev.stopPropagation && ev.stopPropagation();
          try { ed && ed.blur && ed.blur(); } catch (e) {}
        };
        ed && ed.addEventListener && ed.addEventListener("focus", onFocus, true);
        try {
          ctx.unwrappedSetSelectedModel(targetOption);
          if (ed && d && d.activeElement === ed) {
            try { ed.blur && ed.blur(); } catch (e) {}
            if (prevFocus && prevFocus !== ed) {
              try { prevFocus.focus && prevFocus.focus(); } catch (e) {}
            }
          }
        } finally {
          ed && ed.removeEventListener && ed.removeEventListener("focus", onFocus, true);
        }
        if (shouldKeep) {
          try { ctx.setIsOpen && ctx.setIsOpen(true); } catch (e) {}
        }
        return true;
      }
      if (typeof ctx.setCurrentModelConfigByLabel === "function") {
        ctx.setCurrentModelConfigByLabel(targetOption.label);
        return true;
      }
    } catch (err) {}
    return false;
  }

  function _loadEffMem(w) {
    var o = { models: new Map(), orch: new Map() }, s = resolveStorage(w);
    if (!s) return o;
    try {
      var p = JSON.parse(s.getItem(EFFORT_MEMORY_KEY) || "null");
      var f = function (src, dst) {
        if (!src || typeof src !== "object") return;
        var keys = Object.keys(src);
        for (var i = 0; i < keys.length; i += 1) {
          if (dst.size >= 64) break;
          var kk = keys[i].trim(), v = String(src[keys[i]] || "").trim().toLowerCase();
          if (kk && _EFF_V[v]) dst.set(kk, v);
        }
      };
      if (p && typeof p === "object") { f(p.models, o.models); f(p.orch, o.orch); }
    } catch (e) {}
    return o;
  }

  function _saveEffMem(w, m1, m2) {
    var s = resolveStorage(w);
    if (!s) return;
    try {
      var d = function (m) {
        var o = Object.create(null), a = m ? Array.from(m.entries()) : [];
        for (var i = Math.max(0, a.length - 64); i < a.length; i += 1) {
          var k = String(a[i][0] || "").trim(), v = String(a[i][1] || "").trim().toLowerCase();
          if (k && _EFF_V[v]) o[k] = v;
        }
        return o;
      };
      s.setItem(EFFORT_MEMORY_KEY, JSON.stringify({ v: 1, models: d(m1), orch: d(m2) }));
    } catch (e) {}
  }

  function _setTxtNode(el, s, fd) {
    var txt = String(s == null ? "" : s);
    if (!el || el.textContent === txt) return;
    var tNodes = [], cn = el.childNodes;
    if (cn && cn.length) {
      for (var i = 0; i < cn.length; i += 1) if (cn[i] && cn[i].nodeType === 3) tNodes.push(cn[i]);
    } else if (el.firstChild && el.firstChild.nodeType === 3) {
      tNodes.push(el.firstChild);
    }
    if (tNodes.length === 1) { tNodes[0].nodeValue = txt; return; }
    if (tNodes.length >= 2) {
      var last = tNodes.length - 1, lead = txt[0] === " " && /^\s*$/.test(tNodes[0].nodeValue || "");
      if (lead && tNodes[0].nodeValue !== " ") tNodes[0].nodeValue = " ";
      for (var k = lead ? 1 : 0; k < (txt ? last : tNodes.length); k += 1) {
        if (tNodes[k].nodeValue !== "") tNodes[k].nodeValue = "";
      }
      if (txt) {
        var tail = lead ? txt.slice(1) : txt;
        if (tNodes[last].nodeValue !== tail) tNodes[last].nodeValue = tail;
      }
      return;
    }
    if (!txt) {
      if (!(cn && cn.length) && !(el.children && el.children.length)) el.textContent = "";
      return;
    }
    var d = el.ownerDocument || fd;
    if (d && d.createTextNode && el.appendChild) el.appendChild(d.createTextNode(txt));
    else if (!(el.children && el.children.length)) el.textContent = txt;
  }

  function _setEffTxtNode(el, s, fd) {
    if (!el) return;
    var txt = String(s == null ? "" : s), cur = el.textContent || "", ka = _normEffTxt(cur), kb = _normEffTxt(txt);
    if (!txt.trim()) {
      el.__cesLastText = txt;
      if (cur !== txt) _setTxtNode(el, txt, fd);
      return;
    }
    if (cur.trim() && ((ka && kb && ka === kb) || (el.__cesLastText === txt && !(ka && kb && ka !== kb)))) {
      el.__cesLastText = txt;
      return;
    }
    el.__cesLastText = txt;
    _setTxtNode(el, txt, fd);
  }

  return {
    AG_EFFORT_ORDER: AG_EFFORT_ORDER,
    AG_EFFORT_LABELS: AG_EFFORT_LABELS,
    FIVE_EFFORT_SLOTS: FIVE_EFFORT_SLOTS,
    AG_MODEL_LABEL_RE: AG_MODEL_LABEL_RE,
    EFFORT_MEMORY_KEY: EFFORT_MEMORY_KEY,
    EFFORT_STRINGS_I18N: EFFORT_STRINGS_I18N,
    _EFF_V: _EFF_V,
    _AG_TRIG_SEL: _AG_TRIG_SEL,
    _AG_PANE_SEL: _AG_PANE_SEL,
    _lastTrigStateByDoc: _lastTrigStateByDoc,
    _normEffTxt: _normEffTxt,
    _sameEffTxt: _sameEffTxt,
    markNoTranslate: markNoTranslate,
    resolveStorage: resolveStorage,
    getPrismRootAttr: getPrismRootAttr,
    _normSliderLang: _normSliderLang,
    resolveEffortStrings: resolveEffortStrings,
    resolveEffortTitle: resolveEffortTitle,
    formatEffortLabel: formatEffortLabel,
    isClaudeModel: isClaudeModel,
    isOffLevel: isOffLevel,
    parseModelLabel: parseModelLabel,
    _slug: _slug,
    _isOrch: _isOrch,
    _isSubTrigger: _isSubTrigger,
    _isTrigVisible: _isTrigVisible,
    _isTrigExpanded: _isTrigExpanded,
    _rememberActiveTrigger: _rememberActiveTrigger,
    _mainTrigs: _mainTrigs,
    _findTriggerInNode: _findTriggerInNode,
    findAntigravityTrigger: findAntigravityTrigger,
    findAntigravityPanel: findAntigravityPanel,
    _isTrigLocked: _isTrigLocked,
    getReactFiber: getReactFiber,
    buildEffortIndexFromOptions: buildEffortIndexFromOptions,
    normalizeEffortIndex: normalizeEffortIndex,
    _luEff: _luEff,
    _resOrch: _resOrch,
    _rdAgFiber: _rdAgFiber,
    resolveModelEffortProfile: resolveModelEffortProfile,
    extractEffortKey: extractEffortKey,
    _extEffLbl: _extEffLbl,
    mapEffortProfileTo5Slots: mapEffortProfileTo5Slots,
    _commitAgOpt: _commitAgOpt,
    _loadEffMem: _loadEffMem,
    _saveEffMem: _saveEffMem,
    _setTxtNode: _setTxtNode,
    _setEffTxtNode: _setEffTxtNode
  };
});
