"use strict";
/**
 * Obsidian Prism — Direction A 5-Level Reasoning Effort Segmented Control
 * & Antigravity Native Model Selector Bridge (vendor/effort-slider/upstream-client.js)
 *
 * Host React Fiber / commit / effortMemory / 5-slot mapping lives in effort-core.js.
 * Styling lives strictly in style.css using --ag-ui-* tokens (zero inline <style>,
 * zero canvas/WebGL, zero glow, zero innerHTML, 0fps idle).
 */
(function (root, factory) {
  try {
    var exportsObj = factory(root);
    if (typeof module === "object" && module && typeof module.exports === "object") {
      module.exports = exportsObj;
    }
    if (root && typeof root === "object") {
      root.AntigravityCodexEffortSlider = exportsObj;
    }
  } catch (err) {}
})(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : this, function (globalRoot) {
  var core = (globalRoot && globalRoot.__agPrismEffortCore)
    || (typeof window !== "undefined" && window.__agPrismEffortCore)
    || (typeof require === "function" ? require("./effort-core.js") : null);

  if (!core) return {};

  var AG_EFFORT_ORDER = core.AG_EFFORT_ORDER;
  var AG_EFFORT_LABELS = core.AG_EFFORT_LABELS;
  var FIVE_EFFORT_SLOTS = core.FIVE_EFFORT_SLOTS;
  var _EFF_V = core._EFF_V;
  var _AG_TRIG_SEL = core._AG_TRIG_SEL;
  var _AG_PANE_SEL = core._AG_PANE_SEL;
  var _lastTrigStateByDoc = core._lastTrigStateByDoc;
  var _normEffTxt = core._normEffTxt;
  var _sameEffTxt = core._sameEffTxt;
  var markNoTranslate = core.markNoTranslate;
  var resolveEffortStrings = core.resolveEffortStrings;
  var resolveEffortTitle = core.resolveEffortTitle;
  var formatEffortLabel = core.formatEffortLabel;
  var isClaudeModel = core.isClaudeModel;
  var parseModelLabel = core.parseModelLabel;
  var _slug = core._slug;
  var _isOrch = core._isOrch;
  var _isSubTrigger = core._isSubTrigger;
  var _isTrigVisible = core._isTrigVisible;
  var _isTrigExpanded = core._isTrigExpanded;
  var _rememberActiveTrigger = core._rememberActiveTrigger;
  var _mainTrigs = core._mainTrigs;
  var _findTriggerInNode = core._findTriggerInNode;
  var findAntigravityTrigger = core.findAntigravityTrigger;
  var findAntigravityPanel = core.findAntigravityPanel;
  var _isTrigLocked = core._isTrigLocked;
  var normalizeEffortIndex = core.normalizeEffortIndex;
  var _luEff = core._luEff;
  var _resOrch = core._resOrch;
  var _rdAgFiber = core._rdAgFiber;
  var resolveModelEffortProfile = core.resolveModelEffortProfile;
  var extractEffortKey = core.extractEffortKey;
  var _extEffLbl = core._extEffLbl;
  var mapEffortProfileTo5Slots = core.mapEffortProfileTo5Slots;
  var _commitAgOpt = core._commitAgOpt;
  var _loadEffMem = core._loadEffMem;
  var _saveEffMem = core._saveEffMem;
  var _setTxtNode = core._setTxtNode;
  var _setEffTxtNode = core._setEffTxtNode;

  // Resolve a UI slot against the full set of committable host tiers.
  // A null result leaves the row on the native click path (including fixed-only).
  function resolveCarryOverEffort(activeSlot, available, remembered, hostDefault) {
    if (available.size === 1 && available.has("fixed")) return null;

    var anchor = activeSlot;
    if (activeSlot === "auto" && available.has("auto")) return "auto";
    if (activeSlot === "low" && !available.has("low") && available.has("minimal")) return "minimal";
    if (!activeSlot || activeSlot === "auto") {
      if (available.has(remembered)) return remembered;
      if (available.has(hostDefault)) return hostDefault;
      anchor = "medium";
    }

    // Searching from the top makes ties favor higher tiers. With a Max anchor,
    // the nearest tier is also the highest available tier.
    var anchorIndex = AG_EFFORT_ORDER.indexOf(anchor);
    var firstRank = available.size === 1 ? 0 : 1;
    var best = null, bestDistance = Infinity;
    for (var i = AG_EFFORT_ORDER.length - 1; i >= firstRank; i -= 1) {
      var key = AG_EFFORT_ORDER[i];
      var distance = Math.abs(i - anchorIndex);
      if (available.has(key) && distance < bestDistance) {
        best = key;
        bestDistance = distance;
      }
    }
    return best;
  }

  function _clearChildren(el) {
    if (!el) return;
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function findValueElement(row) {
    if (!row || typeof row.querySelector !== "function") return null;
    return row.querySelector('[data-ces-part="value"], .ces-ag-effort-value');
  }

  function _clrSibs(r) {
    var list = (r && r.querySelectorAll && r.querySelectorAll('[data-testid="model-selector-effort-group"]')) || [];
    for (var i = 0; i < list.length; i += 1) {
      if (list[i] && list[i].nextElementSibling) delete list[i].nextElementSibling.__cesLastText;
    }
  }

  var _PANEL_CLEAN_ATTRS = [
    "data-ces-model-selected",
    "data-ces-card-open",
    "data-ces-card-hide-tip",
    "data-ag-ui-model-row",
    "data-ag-ui-effort-group-row",
    "data-ag-ui-row-check",
    "data-ag-ui-row-chevron",
    "data-ag-ui-model-list",
    "data-ag-ui-host-heading-hidden",
    "data-ag-cs-effort-submenu",
    "data-ag-cs-model-submenu",
    "data-ag-cs-orch-l2",
    "data-ag-cs-orch-l3",
    "data-ces-orch-row",
    "data-ces-orch-b",
    "data-ces-orch-tunable",
    "data-ag-cs-orch-active"
  ];

  var _SVG_NS = "http://www.w3.org/2000/svg";
  var _HOST_HEADING_RE = /^(?:model|models|\u6a21\u578b|\u9009\u62e9\u6a21\u578b|\u9078\u64c7\u6a21\u578b)$/i;

  function _mkSvgIcon(doc, paths, strokeWidth, linecap) {
    var svg = doc && typeof doc.createElementNS === "function"
      ? doc.createElementNS(_SVG_NS, "svg")
      : doc.createElement("svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", String(strokeWidth || "1.5"));
    if (linecap) svg.setAttribute("stroke-linecap", linecap);
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    for (var i = 0; i < paths.length; i += 1) {
      var p = doc && typeof doc.createElementNS === "function"
        ? doc.createElementNS(_SVG_NS, "path")
        : doc.createElement("path");
      p.setAttribute("d", paths[i]);
      svg.appendChild(p);
    }
    return svg;
  }

  function _cardEffortLabel(effortKey, strings, fallbackRaw) {
    if (typeof formatEffortLabel === "function") return formatEffortLabel(effortKey, strings, fallbackRaw);
    var st = strings || {};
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

  function _isSvgEl(el) {
    return Boolean(el && String(el.tagName || "").toUpperCase() === "SVG");
  }

  function _getIconSvg(sp) {
    if (!sp) return null;
    if (_isSvgEl(sp)) return sp;
    return sp.querySelector ? sp.querySelector("svg") : (sp.children && _isSvgEl(sp.children[0]) ? sp.children[0] : null);
  }

  function _getIconClasses(sp, svg) {
    var cls = String((sp && ((sp.getAttribute && sp.getAttribute("class")) || (typeof sp.className === "string" ? sp.className : ""))) || "");
    var sCls = String((svg && svg !== sp && ((svg.getAttribute && svg.getAttribute("class")) || (typeof svg.className === "string" ? svg.className : ""))) || "");
    return (cls + " " + sCls).toLowerCase();
  }

  function _getSvgShapes(svg) {
    if (!svg) return [];
    if (svg.querySelectorAll) {
      var list = svg.querySelectorAll("path,polyline,polygon,rect,circle,ellipse,line");
      if (list && list.length) return list;
    }
    var out = [], ch = svg.children || [];
    for (var i = 0; i < ch.length; i += 1) {
      var t = String((ch[i] && ch[i].tagName) || "").toUpperCase();
      if (/^(?:PATH|POLYLINE|POLYGON|RECT|CIRCLE|ELLIPSE|LINE)$/.test(t)) out.push(ch[i]);
    }
    return out;
  }

  function _isTrailIconSpan(el) {
    if (!el) return false;
    if (el.getAttribute && el.getAttribute("data-testid")) return false;
    if (_isSvgEl(el)) return true;
    if (String(el.tagName || "").toUpperCase() !== "SPAN") return false;
    if (String(el.textContent || "").trim()) return false;
    var ch = el.children || [];
    if (ch.length === 1 && _isSvgEl(ch[0])) return true;
    var svgs = el.querySelectorAll ? el.querySelectorAll("svg") : [];
    return svgs.length === 1 && ch.length <= 1;
  }

  function _classifyIconSpan(sp) {
    if (!sp) return "";
    var svg = _getIconSvg(sp);
    var allCls = _getIconClasses(sp, svg);
    var dataIcon = String((svg && svg.getAttribute && svg.getAttribute("data-icon")) || "").toLowerCase();
    if (allCls.indexOf("chevron") >= 0 || dataIcon.indexOf("chevron") >= 0) return "chevron";
    if (/\blucide-check(?![\w-])/.test(allCls) || dataIcon === "check") return "check";
    if (/\blucide-(?!check(?![\w-])|chevron)[a-z0-9-]+/.test(allCls)) return "other";
    if (dataIcon && dataIcon !== "check" && dataIcon.indexOf("chevron") < 0) return "other";
    if (/\b(?:lock|warn|warning|alert|error|info|external|link|shield|star|sparkle|crown|badge|ban|prohibit)\b/.test(allCls)) return "other";
    var hasHoverHide = allCls.indexOf("group-hover:hidden") >= 0 || allCls.indexOf("group-focus:hidden") >= 0;
    var hasHoverShow = allCls.indexOf("group-hover:flex") >= 0 || allCls.indexOf("group-focus:flex") >= 0;
    if (hasHoverHide && !hasHoverShow) return "check";
    if (hasHoverShow && !hasHoverHide) return "chevron";
    var shapes = _getSvgShapes(svg);
    if (shapes.length > 1) return "other";
    var shape = shapes.length === 1 ? shapes[0] : (svg && svg.querySelector ? svg.querySelector("path,polyline") : null);
    var sTag = String((shape && shape.tagName) || "").toUpperCase();
    if (sTag && sTag !== "PATH" && sTag !== "POLYLINE") return "other";
    if (sTag === "POLYLINE") {
      var pts = String((shape.getAttribute && shape.getAttribute("points")) || "").trim().replace(/\s+/g, " ");
      if (/^9[\s,]+(?:18|6)[\s,]+15[\s,]+12[\s,]+9[\s,]+(?:6|18)$/.test(pts)) return "chevron";
      if (/^20[\s,]+6[\s,]+9[\s,]+17[\s,]+4[\s,]+12$/.test(pts)) return "check";
      return "";
    }
    var d = String((shape && shape.getAttribute && shape.getAttribute("d")) || "").trim();
    if (d) {
      var moves = d.match(/[Mm]/g);
      if (moves && moves.length > 1) return "other";
      if (/^M\s*517(?:\.\d+)?-480|^M\s*504-480|^M\s*400-280|^m\s*9\s+18\s+6-6-6-6|^M\s*9\s+(?:18|6)\b/i.test(d)) return "chevron";
      if (/^M\s*382-339|^M\s*382-240|^M\s*20\s+6\b|^M\s*5\s+13\b|^M\s*3\.5\s+8\.5/i.test(d)) return "check";
    }
    return "";
  }

  function _isMaterialOrLucideIcon(sp) {
    var svg = _getIconSvg(sp);
    if (!svg) return false;
    var allCls = _getIconClasses(sp, svg);
    if (/\blucide-(?!check(?![\w-])|chevron)[a-z0-9-]+/.test(allCls)) return false;
    if (/\b(?:lock|warn|warning|alert|error|info|external|link|shield|star|sparkle|crown|badge|ban|prohibit)\b/.test(allCls)) return false;
    var shapes = _getSvgShapes(svg);
    if (shapes.length !== 1) return false;
    var sTag = String(shapes[0].tagName || "").toUpperCase();
    if (sTag !== "PATH" && sTag !== "POLYLINE") return false;
    if (sTag === "PATH") {
      var d = String((shapes[0].getAttribute && shapes[0].getAttribute("d")) || "").trim();
      if (!d) return false;
      var moves = d.match(/[Mm]/g);
      if (moves && moves.length > 1) return false;
      if (/\b(?:lucide|material-symbols|material-icons)\b/.test(allCls)) return true;
      var vb = String((svg.getAttribute && svg.getAttribute("viewBox")) || "").trim();
      if (vb === "0 -960 960 960" && /^M\s*\d+(?:\.\d+)?-\d+/i.test(d)) return true;
      return false;
    }
    return /\b(?:lucide|material-symbols|material-icons)\b/.test(allCls);
  }

  function _tagRowIcons(row, isSelected, hasSubmenu, keepHostCheck) {
    if (!row) return false;
    var ch = row.children || [];
    var trail = [];
    for (var i = ch.length - 1; i >= 1; i -= 1) {
      if (_isTrailIconSpan(ch[i])) trail.unshift(ch[i]);
      else break;
    }
    var checkEl = null, chevEl = null;
    if (trail.length === 2) {
      var a = trail[0], b = trail[1];
      var ka = _classifyIconSpan(a), kb = _classifyIconSpan(b);
      if (ka === "other" || kb === "other") {
        if (ka === "check") checkEl = a;
        else if (ka === "chevron") chevEl = a;
        if (kb === "check") checkEl = b;
        else if (kb === "chevron") chevEl = b;
      } else if ((ka === "check" || ka === "chevron" || kb === "check" || kb === "chevron") && ka !== kb) {
        if (ka === "chevron" && kb === "check") {
          checkEl = b;
          chevEl = a;
        } else if (ka === "check" && kb === "chevron") {
          checkEl = a;
          chevEl = b;
        } else if (ka === "check" && !kb) {
          checkEl = a;
          if (hasSubmenu) chevEl = b;
        } else if (kb === "chevron" && !ka) {
          chevEl = b;
          if (isSelected) checkEl = a;
        } else if (ka === "chevron" && !kb) {
          chevEl = a;
          if (isSelected) checkEl = b;
        } else if (kb === "check" && !ka) {
          checkEl = b;
          if (hasSubmenu) chevEl = a;
        }
      }
    } else if (trail.length > 2) {
      var checks = [], chevs = [];
      for (var ti = 0; ti < trail.length; ti += 1) {
        var kt = _classifyIconSpan(trail[ti]);
        if (kt === "check") checks.push(trail[ti]);
        else if (kt === "chevron") chevs.push(trail[ti]);
      }
      if (checks.length === 1) checkEl = checks[0];
      if (chevs.length === 1) chevEl = chevs[0];
    } else if (trail.length === 1) {
      var only = trail[0];
      var ko = _classifyIconSpan(only);
      if (ko === "check") {
        checkEl = only;
      } else if (ko === "chevron") {
        chevEl = only;
      } else if (!ko && _isMaterialOrLucideIcon(only)) {
        if (!isSelected && hasSubmenu) chevEl = only;
        else if (isSelected && !hasSubmenu) checkEl = only;
      }
    }
    var prev = row.querySelectorAll ? row.querySelectorAll("[data-ag-ui-row-check],[data-ag-ui-row-chevron]") : [];
    for (var pi = 0; pi < prev.length; pi += 1) {
      if (prev[pi] !== checkEl && prev[pi].removeAttribute) prev[pi].removeAttribute("data-ag-ui-row-check");
      if (prev[pi] !== chevEl && prev[pi].removeAttribute) prev[pi].removeAttribute("data-ag-ui-row-chevron");
    }
    if (checkEl) {
      if (checkEl.getAttribute("data-ag-ui-row-check") !== "1") checkEl.setAttribute("data-ag-ui-row-check", "1");
      if (row.getAttribute("data-ag-ui-row-check") !== "host") row.setAttribute("data-ag-ui-row-check", "host");
    } else if (isSelected && keepHostCheck) {
      if (row.getAttribute("data-ag-ui-row-check") !== "host") row.setAttribute("data-ag-ui-row-check", "host");
    } else if (row.removeAttribute && row.hasAttribute && row.hasAttribute("data-ag-ui-row-check")) {
      row.removeAttribute("data-ag-ui-row-check");
    }
    if (chevEl) {
      if (chevEl.getAttribute("data-ag-ui-row-chevron") !== "1") chevEl.setAttribute("data-ag-ui-row-chevron", "1");
    }
    return Boolean(checkEl);
  }

  function _effSrcKey(txt) {
    var raw = String(txt || "").replace(/\s+/g, " ").trim();
    return _normEffTxt(raw) || raw.toLowerCase();
  }

  function _clrTrigLbl(el) {
    if (!el || !el.removeAttribute) return;
    el.removeAttribute("data-ces-eff-label");
    el.removeAttribute("data-ces-orch-eff-label");
    el.removeAttribute("data-ces-eff-src");
  }

  function _clrAgDom(doc) {
    if (!doc || !doc.querySelectorAll) return;
    var sps = doc.querySelectorAll('[data-ces-part="trigger-effort"], [data-ces-eff-label], [data-ces-orch-eff-label], [data-ces-eff-src], [data-testid="model-selector-trigger"] span[style]');
    for (var i = 0; i < sps.length; i += 1) {
      var sp = sps[i];
      if (sp.style) sp.style.color = sp.style.opacity = sp.style.fontWeight = "";
      sp.removeAttribute && sp.removeAttribute("data-ces-part");
      _clrTrigLbl(sp);
      delete sp.__cesLastText;
    }
    var trs = doc.querySelectorAll(_AG_TRIG_SEL);
    for (var j = 0; j < trs.length; j += 1) {
      var te = trs[j] && trs[j].querySelector && trs[j].querySelector("span.opacity-70, [data-ces-part='trigger-effort']");
      if (te) delete te.__cesLastText;
    }
    _clrSibs(doc);
    var vs = doc.querySelectorAll('[data-ces-part="value"], .ces-ag-effort-value, .ces-eff-lv');
    for (var k = 0; k < vs.length; k += 1) {
      delete vs[k].__cesLastLabel;
      delete vs[k].__cesLastKey;
      delete vs[k].__cesLastLang;
    }
    var ps = doc.querySelectorAll(".ces-ag-panel-enhanced");
    for (var p = 0; p < ps.length; p += 1) ps[p].classList && ps[p].classList.remove("ces-ag-panel-enhanced");
    var owned = doc.querySelectorAll(".ces-eff-card, .ces-menu-heading");
    for (var oi = 0; oi < owned.length; oi += 1) {
      if (owned[oi] && owned[oi].parentNode) owned[oi].parentNode.removeChild(owned[oi]);
    }
    for (var a = 0; a < _PANEL_CLEAN_ATTRS.length; a += 1) {
      var attr = _PANEL_CLEAN_ATTRS[a];
      var ms = doc.querySelectorAll("[" + attr + "]");
      for (var m = 0; m < ms.length; m += 1) ms[m].removeAttribute(attr);
    }
    doc.documentElement && doc.documentElement.removeAttribute && doc.documentElement.removeAttribute("data-ces-slider-ready");
    doc.documentElement && doc.documentElement.removeAttribute && doc.documentElement.removeAttribute("data-ces-card-open");
  }

  /**
   * Mount Direction A 5-level segmented control (Auto / Low / Medium / High / Max)
   * with sliding glowing thumb and one-shot sweep on user switches.
   * Zero inline <style>, zero innerHTML, zero forced reflow, zero rAF/timers.
   */
  var SLOT_LEVEL_V = { auto: "0", low: "0.15", medium: "0.33", high: "0.67", max: "1" };

  function mountEffortSegmentedControl(options) {
    var opts = options || {};
    var container = opts.container;
    var seat = opts.seat;
    var doc = opts.document || (container && container.ownerDocument) || (typeof document !== "undefined" ? document : null);
    var win = opts.window || (doc && doc.defaultView) || (typeof window !== "undefined" ? window : globalRoot);
    if (!container || !doc) return { unmount: function () {}, refresh: function () {} };

    _clearChildren(container);
    var _sa = function (el, k, v) {
      if (el && typeof el.setAttribute === "function" && el.getAttribute(k) !== v) el.setAttribute(k, v);
    };
    var _ra = function (el, k) {
      if (el && typeof el.removeAttribute === "function" && (!el.hasAttribute || el.hasAttribute(k))) el.removeAttribute(k);
    };
    var _ce = function (tag, cls, part, parent) {
      var el = doc.createElement(tag);
      if (cls) el.className = cls;
      if (part) el.setAttribute("data-ces-part", part);
      markNoTranslate(el);
      if (parent) parent.appendChild(el);
      return el;
    };

    var rootEl = _ce("div", "ces-root ces-seg-group", "seg-group");
    rootEl.setAttribute("role", "radiogroup");
    rootEl.setAttribute("tabindex", "-1");
    rootEl.setAttribute("data-ag-owned", "1");

    var thumbEl = _ce("span", "ces-seg-thumb", "seg-thumb", rootEl);
    thumbEl.setAttribute("aria-hidden", "true");
    thumbEl.setAttribute("data-ag-owned", "1");

    var buttons = [];
    var latestMapped = null;
    var destroyed = false;
    var sweepFlip = false;
    var activeSweepName = "";
    var inUserCommit = false;
    var hasRenderedOnce = false;
    var lastRenderedSlotId = null;
    var lastRenderedModelKey = "";

    function _isReducedMotion() {
      try {
        return Boolean(win && typeof win.matchMedia === "function" && win.matchMedia("(prefers-reduced-motion: reduce)").matches);
      } catch (e) {
        return false;
      }
    }

    function _isElemHidden(el) {
      if (!el) return false;
      if (el.hidden === true) return true;
      if (el.getAttribute && (el.getAttribute("aria-hidden") === "true" || el.getAttribute("data-state") === "closed")) return true;
      if (el.style && (el.style.display === "none" || el.style.visibility === "hidden")) return true;
      if (el.closest && el.closest('[hidden],.hidden,[data-state="closed"]')) return true;
      return false;
    }

    function clearSweep() {
      activeSweepName = "";
      if (thumbEl.classList && thumbEl.classList.remove) thumbEl.classList.remove("is-sweeping");
      _ra(thumbEl, "data-ces-sweep");
    }

    function triggerSweep() {
      if (destroyed || thumbEl.hidden || _isReducedMotion() || _isElemHidden(opts.panel) || _isElemHidden(container)) return;
      sweepFlip = !sweepFlip;
      activeSweepName = sweepFlip ? "ces-seg-sweep" : "ces-seg-sweep-b";
      _sa(thumbEl, "data-ces-sweep", sweepFlip ? "a" : "b");
      if (thumbEl.classList && thumbEl.classList.add) thumbEl.classList.add("is-sweeping");
    }

    function onThumbAnimEnd(ev) {
      if (ev) {
        if (ev.target && ev.target !== thumbEl) return;
        var pe = ev.pseudoElement;
        if (pe && pe !== "::after" && pe !== ":after") return;
        var name = ev.animationName;
        if (name) {
          if (name !== "ces-seg-sweep" && name !== "ces-seg-sweep-b") return;
          if (activeSweepName && name !== activeSweepName) return;
        }
      }
      clearSweep();
    }
    thumbEl.addEventListener("animationend", onThumbAnimEnd);
    thumbEl.addEventListener("animationcancel", onThumbAnimEnd);

    function _rowEl() {
      return opts.row || (container.closest && container.closest('.ces-ag-effort-row,[data-ces-effort-row="true"],[role="menuitem"]'));
    }

    function readSeatSnapshot() {
      var _p = seat && typeof seat._read === "function" ? seat._read() : null;
      var _s = _p || seat || {};
      var rawLevels = (
        Array.isArray(_s.effortLevels) ? _s.effortLevels
        : Array.isArray(_s.levels) ? _s.levels
        : Array.isArray(_s.options) ? _s.options
        : typeof _s.getLevels === "function" ? (_s.getLevels() || [])
        : []
      ).slice();
      var levels = rawLevels.map(function (item) {
        var key = extractEffortKey(item);
        return {
          raw: item,
          effort: key,
          label: _extEffLbl(item, key, _s),
          modelOption: item && item.modelOption ? item.modelOption : null
        };
      });
      var count = levels.length;
      var curEffort = extractEffortKey(_s.currentEffort);
      var officialIndex = 0;
      if (!curEffort && typeof _s.getIndex === "function") {
        var gi = Number(_s.getIndex());
        if (isFinite(gi) && gi >= 0 && gi < count) {
          officialIndex = gi;
          curEffort = levels[gi].effort;
        }
      } else if (!curEffort && typeof _s.selectedIndex === "number" && _s.selectedIndex >= 0 && _s.selectedIndex < count) {
        officialIndex = _s.selectedIndex;
        curEffort = levels[officialIndex].effort;
      } else {
        for (var i = 0; i < count; i += 1) {
          if (String(levels[i].effort).toLowerCase() === String(curEffort).toLowerCase()) {
            officialIndex = i;
            break;
          }
        }
      }
      var curItem = levels[officialIndex] || null;
      var curLabel = (typeof _s.currentLabel === "string" && _s.currentLabel) || (curItem && curItem.label) || "";
      var baseName = _s.baseName || _s.modelName || "";
      var isClaude = Boolean(_s.isClaude || isClaudeModel(baseName));
      return {
        baseName: baseName,
        isClaude: isClaude,
        isOrchestrator: Boolean(_s.isOrchestrator),
        orchestratorTunable: Boolean(_s.orchestratorTunable),
        triggerLocked: Boolean(_s.triggerLocked),
        levels: levels,
        count: count,
        officialIndex: officialIndex,
        currentIndex: officialIndex,
        currentEffort: curEffort || (curItem && curItem.effort) || "",
        currentLabel: curLabel,
        locked: Boolean(_s.locked || count <= 1)
      };
    }

    function commitSlot(slot, reason) {
      if (destroyed || !slot || slot.disabled || !slot.supported || slot.active || !slot.levelItem) return false;
      var prevSlotId = latestMapped && latestMapped.activeSlotId;
      var raw = slot.levelItem.raw !== undefined ? slot.levelItem.raw : slot.levelItem;
      var slotIdx = FIVE_EFFORT_SLOTS.indexOf(slot.id);
      inUserCommit = true;
      try {
        if (seat && typeof seat.selectEffort === "function") {
          try { seat.selectEffort(raw, slotIdx); } catch (err) {}
        } else if (seat && typeof seat.setIndex === "function") {
          try {
            var snapNow = readSeatSnapshot();
            var rawIdx = snapNow.levels.findIndex(function (lv) { return lv.effort === slot.levelItem.effort; });
            if (rawIdx >= 0) seat.setIndex(rawIdx);
          } catch (err) {}
        } else if (seat && typeof seat.onSelect === "function") {
          try { seat.onSelect(raw, slotIdx); } catch (err) {}
        }
        if (typeof opts.onCommit === "function") {
          try { opts.onCommit(slot.levelItem, slotIdx, reason || "click"); } catch (err) {}
        }
        render();
      } finally {
        inUserCommit = false;
      }
      if (!destroyed && latestMapped && latestMapped.activeSlotId && latestMapped.activeSlotId !== prevSlotId) {
        triggerSweep();
      }
      return true;
    }

    function swallow(ev) {
      if (!ev) return;
      if (typeof ev.stopPropagation === "function") ev.stopPropagation();
    }

    function makeBtnClickHandler(slotIndex) {
      return function onBtnClick(ev) {
        swallow(ev);
        if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
        var slot = latestMapped && latestMapped.slots ? latestMapped.slots[slotIndex] : null;
        commitSlot(slot, "click");
      };
    }

    var btnListeners = [];
    for (var bi = 0; bi < FIVE_EFFORT_SLOTS.length; bi += 1) {
      var sid = FIVE_EFFORT_SLOTS[bi];
      var btn = _ce("button", "ces-seg-btn", "seg-btn", rootEl);
      btn.type = "button";
      btn.setAttribute("role", "radio");
      btn.setAttribute("data-ces-slot", sid);
      btn.setAttribute("data-ag-owned", "1");
      var onClick = makeBtnClickHandler(bi);
      btn.addEventListener("click", onClick);
      btn.addEventListener("pointerdown", swallow);
      btn.addEventListener("mousedown", swallow);
      btn.addEventListener("pointerup", swallow);
      btn.addEventListener("mouseup", swallow);
      buttons.push(btn);
      btnListeners.push(onClick);
    }

    function onKeyDown(ev) {
      if (destroyed || !latestMapped || latestMapped.groupDisabled) return;
      var key = ev && ev.key;
      var enabled = [];
      var curPos = -1;
      for (var i = 0; i < latestMapped.slots.length; i += 1) {
        var s = latestMapped.slots[i];
        if (!s.disabled && s.supported) {
          if (s.active) curPos = enabled.length;
          enabled.push({ slot: s, idx: i });
        }
      }
      if (!enabled.length) return;
      var nextEntry = null;
      if (key === "ArrowLeft" || key === "ArrowDown") {
        nextEntry = enabled[curPos > 0 ? curPos - 1 : 0];
      } else if (key === "ArrowRight" || key === "ArrowUp") {
        nextEntry = enabled[curPos < 0 ? 0 : (curPos < enabled.length - 1 ? curPos + 1 : enabled.length - 1)];
      } else if (key === "Home") {
        nextEntry = enabled[0];
      } else if (key === "End") {
        nextEntry = enabled[enabled.length - 1];
      } else {
        return;
      }
      swallow(ev);
      if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
      commitSlot(nextEntry.slot, "key");
      var nextBtn = buttons[nextEntry.idx];
      if (nextBtn && typeof nextBtn.focus === "function") {
        try { nextBtn.focus(); } catch (e) {}
      }
    }
    rootEl.addEventListener("keydown", onKeyDown);

    function _sameDisplayVal(a, b) {
      return _sameEffTxt(a, b);
    }

    function syncValueLabel(mapped, lang) {
      var rowEl = _rowEl();
      if (rowEl) {
        _sa(rowEl, "data-ces-effort-row", "true");
        _sa(rowEl, "data-ces-locked", mapped.groupDisabled ? "true" : "false");
        _ra(rowEl, "data-ces-max");
      }
      var valEl = opts.valueElement || (rowEl && findValueElement(rowEl));
      if (!valEl) return;
      var label = mapped.displayValue || "";
      var had = typeof valEl.__cesLastLabel === "string";
      var langChanged = Boolean(lang && typeof valEl.__cesLastLang === "string" && valEl.__cesLastLang !== lang);
      var curVal = valEl.textContent || "";
      var nk = mapped.displayKey || _normEffTxt(label) || String(label).trim().toLowerCase();
      var keyChanged = Boolean(valEl.__cesLastKey && nk && valEl.__cesLastKey !== nk);
      var chg = langChanged || keyChanged || (Boolean(label) && !(had && (_sameDisplayVal(valEl.__cesLastLabel, label) || (valEl.__cesLastKey && nk && valEl.__cesLastKey === nk))));
      var ka = _normEffTxt(curVal);
      if (chg || (label && (!curVal.trim() || (ka && !_sameDisplayVal(curVal, label))))) {
        valEl.__cesLastLabel = label;
        valEl.__cesLastKey = nk;
        if (lang) valEl.__cesLastLang = lang;
        if ((langChanged || keyChanged) ? curVal !== label : !_sameDisplayVal(curVal, label)) valEl.textContent = label;
      }
      if (valEl.style && valEl.style.color) valEl.style.color = "";
    }

    function render() {
      if (destroyed) return;
      var snap = readSeatSnapshot();
      var strings = resolveEffortStrings(doc, win);
      var mapped = mapEffortProfileTo5Slots(snap, strings, { triggerLocked: snap.triggerLocked });
      latestMapped = mapped;

      var modelKey = (snap.isOrchestrator ? "orch:" : "model:") + String(snap.baseName || "");
      var hostStateChanged = hasRenderedOnce && (mapped.activeSlotId !== lastRenderedSlotId || modelKey !== lastRenderedModelKey);
      if (!inUserCommit && (hostStateChanged || _isElemHidden(opts.panel) || _isElemHidden(container))) {
        clearSweep();
      }
      lastRenderedSlotId = mapped.activeSlotId || null;
      lastRenderedModelKey = modelKey;
      hasRenderedOnce = true;

      _sa(rootEl, "aria-label", strings.title);
      _sa(rootEl, "aria-disabled", mapped.groupDisabled ? "true" : "false");
      _sa(rootEl, "data-ces-locked", mapped.groupDisabled ? "true" : "false");
      _sa(rootEl, "data-ces-active-slot", mapped.activeSlotId || "");

      var activeIdx = mapped.activeSlotId ? FIVE_EFFORT_SLOTS.indexOf(mapped.activeSlotId) : -1;
      var hasThumb = activeIdx >= 0 && !mapped.isFixedOnly;
      if (hasThumb) {
        thumbEl.hidden = false;
        _ra(thumbEl, "hidden");
        _ra(thumbEl, "data-hidden");
        var idxStr = String(activeIdx);
        var lvStr = SLOT_LEVEL_V[mapped.activeSlotId] || "0";
        if (rootEl.style && typeof rootEl.style.setProperty === "function") {
          if (typeof rootEl.style.getPropertyValue !== "function" || rootEl.style.getPropertyValue("--ces-seg-i") !== idxStr) {
            rootEl.style.setProperty("--ces-seg-i", idxStr);
          }
          if (typeof rootEl.style.getPropertyValue !== "function" || rootEl.style.getPropertyValue("--lv") !== lvStr) {
            rootEl.style.setProperty("--lv", lvStr);
          }
        }
      } else {
        thumbEl.hidden = true;
        _sa(thumbEl, "hidden", "");
        _sa(thumbEl, "data-hidden", "true");
        clearSweep();
        if (rootEl.style && typeof rootEl.style.removeProperty === "function") {
          rootEl.style.removeProperty("--ces-seg-i");
          rootEl.style.removeProperty("--lv");
        }
      }

      var firstEnabledIdx = -1;
      for (var fi = 0; fi < mapped.slots.length; fi += 1) {
        if (!mapped.slots[fi].disabled && mapped.slots[fi].supported) {
          firstEnabledIdx = fi;
          break;
        }
      }

      for (var i = 0; i < buttons.length; i += 1) {
        var btn = buttons[i];
        var slot = mapped.slots[i];
        if (btn.textContent !== slot.label) btn.textContent = slot.label;
        btn.disabled = slot.disabled;
        if (slot.disabled) _sa(btn, "disabled", "");
        else _ra(btn, "disabled");
        _sa(btn, "aria-disabled", slot.disabled ? "true" : "false");
        _sa(btn, "aria-checked", slot.active ? "true" : "false");
        _sa(btn, "data-active", slot.active ? "true" : "false");
        var isTabStop = !mapped.groupDisabled && (mapped.activeSlotId ? slot.active : i === firstEnabledIdx);
        _sa(btn, "tabindex", isTabStop ? "0" : "-1");
        if (slot.targetEffort) _sa(btn, "data-target-effort", slot.targetEffort);
        else _ra(btn, "data-target-effort");
        if (slot.title) _sa(btn, "title", slot.title);
        else _ra(btn, "title");
        if (btn.classList) {
          if (typeof btn.classList.toggle === "function") {
            btn.classList.toggle("is-active", slot.active);
            btn.classList.toggle("is-disabled", slot.disabled);
          } else {
            if (slot.active) btn.classList.add && btn.classList.add("is-active");
            else btn.classList.remove && btn.classList.remove("is-active");
            if (slot.disabled) btn.classList.add && btn.classList.add("is-disabled");
            else btn.classList.remove && btn.classList.remove("is-disabled");
          }
        }
      }

      syncValueLabel(mapped, strings.lang);

      if (typeof opts.onVisualChange === "function") {
        try {
          opts.onVisualChange({
            index: snap.officialIndex,
            count: snap.count,
            label: mapped.displayValue,
            effort: snap.currentEffort,
            activeSlotId: mapped.activeSlotId,
            locked: mapped.groupDisabled
          });
        } catch (err) {}
      }
    }

    render();
    container.appendChild(rootEl);
    var offSeat = seat && typeof seat.subscribe === "function"
      ? seat.subscribe(function () { render(); })
      : function () {};

    return {
      unmount: function () {
        destroyed = true;
        clearSweep();
        thumbEl.removeEventListener("animationend", onThumbAnimEnd);
        thumbEl.removeEventListener("animationcancel", onThumbAnimEnd);
        var valEl = opts.valueElement || findValueElement(_rowEl());
        if (valEl) {
          delete valEl.__cesLastLabel;
          delete valEl.__cesLastKey;
          delete valEl.__cesLastLang;
        }
        if (typeof offSeat === "function") offSeat();
        rootEl.removeEventListener("keydown", onKeyDown);
        for (var i = 0; i < buttons.length; i += 1) {
          buttons[i].removeEventListener("click", btnListeners[i]);
          buttons[i].removeEventListener("pointerdown", swallow);
          buttons[i].removeEventListener("mousedown", swallow);
          buttons[i].removeEventListener("pointerup", swallow);
          buttons[i].removeEventListener("mouseup", swallow);
        }
        if (rootEl.parentNode === container) container.removeChild(rootEl);
      },
      refresh: render
    };
  }

  function installAntigravityObserver(options) {
    var opts = options || {};
    var doc = opts.document || (typeof document !== "undefined" ? document : null);
    var win = opts.window || (doc && doc.defaultView) || (typeof window !== "undefined" ? window : globalRoot);
    var memOnly = Boolean(opts.memoryOnly);
    if (!doc || !doc.body) {
      return { stop: function () {}, rescan: function () {}, setRememberEffort: function () {}, getMemory: function () { return { models: {}, orch: {} }; } };
    }

    var rememberEffort = memOnly ? true : opts.rememberEffort !== false;
    var _loadedMem = rememberEffort ? _loadEffMem(win) : { models: new Map(), orch: new Map() };
    var _effMap = _loadedMem.models, _orchEffMap = _loadedMem.orch;
    var _curEffMap = function () { return rememberEffort ? _effMap : null; };
    var _recEff = function (m, b, e) {
      if (!rememberEffort || !b || !e || !_EFF_V[e] || m.get(b) === e) return;
      m.set(b, e);
      _saveEffMem(win, _effMap, _orchEffMap);
    };
    var lk = null;
    var qM = typeof queueMicrotask === "function" ? queueMicrotask : function (fn) { Promise.resolve().then(fn); };
    var activePanel = null;
    var activeMenuHeading = null;
    var _hiddenHostHeading = null;
    var activeCard = null;
    var cardTrigger = null;
    var cardSetIsOpen = null;
    var cardConvId = undefined;
    var cardHref = "";
    var cardCtrl = null;
    var _pendingReopen = null;
    var _pendingBlurFocusTrig = null;
    var _blurFocusListener = null;
    var _outsideFocusTrig = null;
    var _outsideFocusTimer = null;
    var _outsideFocusListener = null;
    var _triggerPointers = new Map();
    var _compatTriggerPointer = null;
    var _triggerKeys = new Map();
    var _releasedTriggerKey = null;
    var _nativeTriggerEvents = new WeakSet();
    var _pointerDownInsideCard = false;
    var _winDelegBound = false;
    var _winDelegTarget = null;
    var _cardLastManual = new Map();
    var _cardOrchLastManual = new Map();
    var _seatLs = new Set();
    var activeBaseOverride = null;
    var _actOptOvr = null;
    var _orchPlanOvr = null;
    var _lastHostLbl = "";
    var _panelHasHostCheck = false;
    var _boundSubs = new Set();
    var _hiddenL3 = new Map();
    var _hiddenEffSubs = new Map();
    var _hiddenCardTips = new Set();
    var observer = null;
    var _intMut = false;
    var trackedTrigger = null;
    var trackedPane = null;

    function _trackTarget(ev) {
      try {
        var t = ev && ev.target;
        if (!t || typeof t.closest !== "function") return;
        var trig = t.closest(_AG_TRIG_SEL);
        if (trig && !_isSubTrigger(trig)) {
          trackedTrigger = trig;
          var p0 = trig.closest(_AG_PANE_SEL);
          if (p0 && !_isSubTrigger(p0)) trackedPane = p0;
          _rememberActiveTrigger(doc, trackedTrigger, trackedPane);
          return;
        }
        var pane = t.closest(_AG_PANE_SEL);
        if (pane && !_isSubTrigger(pane)) {
          trackedPane = pane;
          var innerTrig = _findTriggerInNode(pane);
          if (innerTrig) trackedTrigger = innerTrig;
          _rememberActiveTrigger(doc, trackedTrigger, trackedPane);
        }
      } catch (e) {}
    }

    var _trackOpts = { capture: true, passive: true };
    doc.addEventListener && doc.addEventListener("pointerdown", _trackTarget, _trackOpts);
    doc.addEventListener && doc.addEventListener("focusin", _trackTarget, _trackOpts);

    function _resolveCurTrigger() {
      var allM = _mainTrigs(doc);
      if (allM.length === 1) { trackedTrigger = allM[0]; return allM[0]; }
      var p = findAntigravityPanel(doc);
      if (p) {
        var fromOpen = findAntigravityTrigger(doc);
        if (fromOpen && _isTrigExpanded(fromOpen)) { trackedTrigger = fromOpen; return fromOpen; }
        var pCtx = _rdAgFiber(p);
        if (pCtx && pCtx.conversationId && doc.querySelectorAll) {
          var allTr = doc.querySelectorAll(_AG_TRIG_SEL);
          for (var i = 0; i < allTr.length; i += 1) {
            var cTr = allTr[i];
            if (!cTr || _isSubTrigger(cTr) || !_isTrigVisible(cTr)) continue;
            var tc = _rdAgFiber(cTr);
            if (tc && tc.conversationId === pCtx.conversationId) { trackedTrigger = cTr; return cTr; }
          }
        }
      }
      if (trackedTrigger && trackedTrigger.isConnected !== false && !_isSubTrigger(trackedTrigger) && _isTrigVisible(trackedTrigger)) {
        return trackedTrigger;
      }
      if (trackedPane && trackedPane.isConnected !== false && !_isSubTrigger(trackedPane)) {
        var pt = _findTriggerInNode(trackedPane);
        if (pt && _isTrigVisible(pt)) { trackedTrigger = pt; return pt; }
      }
      return findAntigravityTrigger(doc);
    }

    function _setTxt(el, s) { _setTxtNode(el, s, doc); }
    function _setEffTxt(el, s) { _setEffTxtNode(el, s, doc); }
    function notifySeatListeners() { _seatLs.forEach(function (fn) { try { fn(); } catch (e) {} }); }
    function _withMut(fn) {
      _intMut = true;
      try { return fn(); }
      finally { try { if (observer && observer.takeRecords) observer.takeRecords(); } catch (e) {} _intMut = false; }
    }
    function _hasValidCtx(c) {
      return Boolean(c && ((c.effortIndex && c.effortIndex.size > 0) || (c.orchPlanners && c.orchPlanners.length > 0)));
    }
    function _setReady(on) {
      var r = doc && doc.documentElement;
      if (!r) return;
      if (on) {
        if (r.setAttribute && r.getAttribute("data-ces-slider-ready") !== "1") r.setAttribute("data-ces-slider-ready", "1");
      } else if (r.removeAttribute && (!r.hasAttribute || r.hasAttribute("data-ces-slider-ready"))) {
        r.removeAttribute("data-ces-slider-ready");
      }
    }
    function getLiveContext() {
      var p = findAntigravityPanel(doc), t = _resolveCurTrigger();
      return (p && _rdAgFiber(p)) || (t && _rdAgFiber(t)) || null;
    }
    function getActiveProfile(ctx) {
      return ctx ? resolveModelEffortProfile(ctx, _actOptOvr || activeBaseOverride || ctx.selectedModel, _curEffMap(), _orchPlanOvr, doc, win) : null;
    }

    function _syncAgDom(ctx, activeProfile) {
      var profile = ctx && (activeProfile || getActiveProfile(ctx));
      if (!profile) return;
      if (!profile.locked && profile.baseName && profile.currentEffort) {
        if (profile.isOrchestrator) _recEff(_orchEffMap, profile.baseName, profile.currentEffort);
        else _recEff(_effMap, profile.baseName, profile.currentEffort);
      }
      var _sa = function (el, k, v) { if (el && el.getAttribute(k) !== v) el.setAttribute(k, v); };
      var triggerBtn = _resolveCurTrigger();
      if (triggerBtn) {
        if (profile.isOrchestrator && profile.orchestratorTunable) _sa(triggerBtn, "data-ces-orch-b", profile.isClaude ? "claude" : "gemini");
        else triggerBtn.removeAttribute("data-ces-orch-b");
        var outerSpan = !profile.isOrchestrator && triggerBtn.querySelector("span.min-w-0");
        if (outerSpan) {
          var effortSpan = outerSpan.querySelector("span.opacity-70, [data-ces-part='trigger-effort']");
          var firstNode = outerSpan.firstChild, expBase = "", expEff = "", hasExp = false;
          if (!profile.locked && profile.baseName) {
            expBase = profile.baseName;
            expEff = " " + profile.currentLabel;
            hasExp = true;
          } else if (profile.locked) {
            var lp = profile.modelOption && parseModelLabel(profile.modelOption.label);
            expBase = lp ? lp.base : (profile.modelOption && profile.modelOption.label) || profile.baseName || "";
            expEff = lp ? " " + lp.effortLabel : "";
            hasExp = true;
          }
          if (hasExp) {
            var selMatch = !_actOptOvr && !activeBaseOverride && ctx.selectedModel && (
              ((!expBase || (firstNode && firstNode.nodeType === 3 && firstNode.nodeValue.trim() === expBase.trim())) &&
                (!effortSpan || _sameEffTxt(effortSpan.textContent, expEff))) ||
              String(outerSpan.textContent || "").replace(/\s+/g, " ").trim() === (expBase + expEff).replace(/\s+/g, " ").trim()
            );
            if (selMatch) {
              if (effortSpan) effortSpan.__cesLastText = expEff;
            } else {
              if (expBase && firstNode && firstNode.nodeType === 3 && firstNode.nodeValue !== expBase) firstNode.nodeValue = expBase;
              if (effortSpan) _setEffTxt(effortSpan, expEff);
            }
          }
        }
        var trigEffSpan = triggerBtn.querySelector("span.opacity-70, [data-ces-part='trigger-effort']");
        var trigOuterSpan = triggerBtn.querySelector("span.min-w-0");
        var effStrs = resolveEffortStrings(doc, win);
        var trigLockedNow = _isTrigLocked(doc, triggerBtn);
        var profEff = String(profile.currentEffort || "").trim().toLowerCase();
        if (profEff === "extra") profEff = "xhigh";
        var effDisp = "";
        if (!profile.locked) {
          effDisp = _cardEffortLabel(profEff, effStrs, profile.currentLabel);
        } else if (profile.isOrchestrator) {
          var orchParsed = profile.modelOption && parseModelLabel(profile.modelOption.label);
          if (orchParsed && orchParsed.effort) {
            effDisp = _cardEffortLabel(orchParsed.effort, effStrs, orchParsed.effortLabel);
          } else if (!profile.orchestratorTunable && !trigLockedNow && (profEff === "fixed" || profEff === "auto" || !profEff)) {
            effDisp = effStrs.auto || "Auto";
          }
        } else if (profile.modelOption) {
          var lockedParsed = parseModelLabel(profile.modelOption.label);
          if (lockedParsed && lockedParsed.effort) {
            effDisp = _cardEffortLabel(lockedParsed.effort, effStrs, lockedParsed.effortLabel);
          }
        }
        if (trigOuterSpan && trigOuterSpan !== trigEffSpan) {
          _clrTrigLbl(trigOuterSpan);
        }
        if (trigEffSpan) {
          _sa(trigEffSpan, "data-ces-part", "trigger-effort");
          if (trigEffSpan.style) {
            if (trigEffSpan.style.color) trigEffSpan.style.color = "";
            if (trigEffSpan.style.opacity) trigEffSpan.style.opacity = "";
            if (trigEffSpan.style.fontWeight) trigEffSpan.style.fontWeight = "";
          }
          var rawEffTxt = String(trigEffSpan.textContent || "").trim();
          var isPureEff = Boolean(rawEffTxt && _normEffTxt(rawEffTxt));
          var hasTailEff = /(?:^|[\s(])(?:auto|off|minimal|low|medium|high|xhigh|extra(?:\s+high)?|max|\u81ea\u52a8|\u5173\u95ed|\u95dc\u9589|\u6700\u4f4e|\u4f4e|\u4e2d|\u9ad8|\u6781\u9ad8|\u8d85\u9ad8)\)?$/i;
          if (!profile.isOrchestrator) {
            trigEffSpan.removeAttribute && trigEffSpan.removeAttribute("data-ces-orch-eff-label");
            if (effDisp && (rawEffTxt || !profile.locked)) {
              _sa(trigEffSpan, "data-ces-eff-label", effDisp);
              _sa(trigEffSpan, "data-ces-eff-src", _effSrcKey(rawEffTxt));
            } else {
              _clrTrigLbl(trigEffSpan);
            }
          } else if (isPureEff && effDisp) {
            trigEffSpan.removeAttribute && trigEffSpan.removeAttribute("data-ces-orch-eff-label");
            _sa(trigEffSpan, "data-ces-eff-label", effDisp);
            _sa(trigEffSpan, "data-ces-eff-src", _effSrcKey(rawEffTxt));
          } else if (effDisp && rawEffTxt && !hasTailEff.test(rawEffTxt)) {
            trigEffSpan.removeAttribute && trigEffSpan.removeAttribute("data-ces-eff-label");
            _sa(trigEffSpan, "data-ces-orch-eff-label", effDisp);
            _sa(trigEffSpan, "data-ces-eff-src", _effSrcKey(rawEffTxt));
          } else {
            _clrTrigLbl(trigEffSpan);
          }
        } else if (profile.isOrchestrator && effDisp && trigOuterSpan) {
          var outerRaw = String(trigOuterSpan.textContent || "").trim();
          if (outerRaw && !/(?:^|[\s(])(?:auto|off|minimal|low|medium|high|xhigh|extra(?:\s+high)?|max|\u81ea\u52a8|\u5173\u95ed|\u95dc\u9589|\u6700\u4f4e|\u4f4e|\u4e2d|\u9ad8|\u6781\u9ad8|\u8d85\u9ad8)\)?$/i.test(outerRaw)) {
            _sa(trigOuterSpan, "data-ces-orch-eff-label", effDisp);
            _sa(trigOuterSpan, "data-ces-eff-src", _effSrcKey(outerRaw));
          } else {
            _clrTrigLbl(trigOuterSpan);
          }
        }
      }

      var panel = findAntigravityPanel(doc);
      if (!panel) return;
      var isOptimistic = Boolean(_actOptOvr || activeBaseOverride);
      var _mkSel = function (el, on) {
        if (!el) return;
        _sa(el, "data-ag-ui-model-row", "1");
        _sa(el, "data-ces-model-selected", String(on));
        if (el.classList) {
          el.classList.toggle("text-foreground", on);
          el.classList.toggle("text-secondary-foreground", !on);
        }
        var hasSub = Boolean(
          el.getAttribute("data-ag-ui-effort-group-row") === "1"
          || el.getAttribute("aria-haspopup") === "menu"
          || el.getAttribute("data-testid") === "model-selector-orchestrator"
          || (el.querySelector && el.querySelector('[data-testid="model-selector-orchestrator"]'))
        );
        if (_tagRowIcons(el, Boolean(on), hasSub, isOptimistic && _panelHasHostCheck)) {
          _panelHasHostCheck = true;
        }
      };
      var ot = Boolean(profile.isOrchestrator && profile.orchestratorTunable && !profile.locked);
      if (ot) _sa(panel, "data-ces-orch-tunable", "true");
      else panel.removeAttribute("data-ces-orch-tunable");
      panel.removeAttribute("data-ag-cs-orch-active");

      var oRows = panel.querySelectorAll('[data-testid="model-selector-orchestrator"]');
      for (var oi = 0; oi < oRows.length; oi += 1) {
        var oRow = oRows[oi];
        var oM = (oRow.closest && oRow.closest('[role^="menuitem"]')) || oRow;
        _mkSel(oM, Boolean(profile.isOrchestrator));
        if (oM !== oRow) _sa(oRow, "data-ces-model-selected", String(Boolean(profile.isOrchestrator)));
      }

      var gSpans = panel.querySelectorAll('[data-testid="model-selector-effort-group"]');
      for (var gi = 0; gi < gSpans.length; gi += 1) {
        var gSpan = gSpans[gi];
        var base = gSpan.getAttribute("data-model-base") || (gSpan.textContent || "").trim();
        var rowProf = resolveModelEffortProfile(ctx, base, _curEffMap(), null, doc, win);
        if (!rowProf) continue;
        var sel = !profile.isOrchestrator && profile.baseName === base;
        var sib = gSpan.nextElementSibling;
        var rowItem = gSpan.closest('[role="menuitem"]');
        if (rowItem) {
          _sa(rowItem, "data-ag-ui-effort-group-row", "1");
          _mkSel(rowItem, sel);
        }
        if (sib && sib.tagName === "SPAN") {
          var dE = sel ? profile.currentLabel : rowProf.currentLabel;
          _setEffTxt(sib, dE);
          if (sib.style) {
            if (sib.style.color) sib.style.color = "";
            if (sib.style.opacity) sib.style.opacity = "";
            if (sib.style.fontWeight) sib.style.fontWeight = "";
          }
        }
      }

      var sItems = panel.querySelectorAll('[data-testid="model-selector-item"]');
      for (var si = 0; si < sItems.length; si += 1) {
        var sItem = sItems[si];
        var sLabel = sItem.getAttribute("data-model-label") || (sItem.textContent || "").trim();
        var sRow = (sItem.closest && sItem.closest('[role="menuitem"]')) || sItem;
        _mkSel(sRow, !profile.isOrchestrator && ((profile.modelOption && profile.modelOption.label === sLabel) || profile.baseName === sLabel));
        if (sRow !== sItem) _sa(sItem, "data-ces-model-selected", sRow.getAttribute("data-ces-model-selected") || "false");
      }
    }

    function _curProf() { return getActiveProfile(getLiveContext()); }
    function _syP() { try { win && win.__agPrism && win.__agPrism.sync && win.__agPrism.sync(); } catch (e) {} }

    var agSeatAdapter = {
      _read: function () {
        var p = _curProf();
        if (!p) return null;
        var trigLocked = _isTrigLocked(doc, _resolveCurTrigger());
        return trigLocked ? Object.assign({}, p, { locked: true, triggerLocked: true }) : Object.assign({}, p, { triggerLocked: false });
      },
      get effortLevels() { var p = _curProf(); return (p && p.levels) || []; },
      get currentEffort() { var p = _curProf(); return (p && p.currentEffort) || ""; },
      get locked() { var p = _curProf(); return _isTrigLocked(doc, _resolveCurTrigger()) || (p ? p.locked : true); },
      get baseName() { var p = _curProf(); return (p && p.baseName) || ""; },
      get isClaude() { var p = _curProf(); return Boolean(p && p.isClaude); },
      get isOrchestrator() { var p = _curProf(); return Boolean(p && p.isOrchestrator); },
      get orchestratorTunable() { var p = _curProf(); return Boolean(p && p.orchestratorTunable); },
      selectEffort: function (levelItem) {
        var curTrig = _resolveCurTrigger();
        if (_isTrigLocked(doc, curTrig)) return;
        var ctx = getLiveContext();
        var targetOpt = levelItem && (levelItem.modelOption || (levelItem.raw && levelItem.raw.modelOption));
        if (!ctx || !targetOpt) return;
        var curProf = getActiveProfile(ctx);
        if (curProf && curProf.isOrchestrator && curProf.orchestratorTunable) {
          var opP = parseModelLabel(targetOpt.label);
          if (opP) _recEff(_orchEffMap, opP.base, opP.effort);
          _orchPlanOvr = targetOpt;
          _commitAgOpt(ctx, targetOpt, true, true, curTrig);
          _withMut(function () {
            var np = resolveModelEffortProfile(ctx, _actOptOvr || ctx.selectedModel, _curEffMap(), targetOpt, doc, win);
            _syncAgDom(ctx, np);
            _sySubs(activePanel, ctx, np);
            notifySeatListeners();
            _syP();
          });
          return;
        }
        var parsed = parseModelLabel(targetOpt.label);
        if (parsed) { _recEff(_effMap, parsed.base, parsed.effort); activeBaseOverride = parsed.base; }
        _actOptOvr = targetOpt;
        _lastHostLbl = (ctx.selectedModel && ctx.selectedModel.label) || "";
        _orchPlanOvr = null;
        _commitAgOpt(ctx, targetOpt, false, true, curTrig);
        var postEffCtx = getLiveContext();
        var postEffLbl = (postEffCtx && postEffCtx.selectedModel && postEffCtx.selectedModel.label) || "";
        if (postEffLbl === targetOpt.label) {
          activeBaseOverride = null;
          _actOptOvr = null;
          _lastHostLbl = postEffLbl;
        }
        _withMut(function () {
          _syncAgDom(ctx, resolveModelEffortProfile(ctx, targetOpt, _curEffMap(), null, doc, win));
          notifySeatListeners();
          _syP();
        });
      },
      subscribe: function (fn) {
        _seatLs.add(fn);
        return function () { _seatLs.delete(fn); };
      }
    };

    function _stp(ev) {
      ev.stopPropagation();
      if (typeof ev.stopImmediatePropagation === "function") ev.stopImmediatePropagation();
    }
    function _okOpt(o) { return Boolean(o && !o.disabled && !o.isCustom && o.label); }
    function _canCm(c) {
      return Boolean(c && (typeof c.setModelConfigByLabelForConversation === "function" || typeof c.unwrappedSetSelectedModel === "function" || typeof c.setCurrentModelConfigByLabel === "function"));
    }
    function _hasOrch(c) {
      return Boolean(c && c.orchPick && typeof c.orchPick.select === "function" && Array.isArray(c.orchPlanners) && c.orchPlanners.length);
    }
    function _fOrch(c) {
      if (!c) return null;
      if (_okOpt(c.selectedModel) && _isOrch(c.selectedModel)) return c.selectedModel;
      var os = Array.isArray(c.modelOptions) ? c.modelOptions : [], f = null;
      var dp = c.orchDef && parseModelLabel(c.orchDef.label);
      var dt = dp ? (_slug(dp.base).split("-").pop() || "") : "";
      for (var i = 0; i < os.length; i += 1) {
        var o = os[i];
        if (!_okOpt(o) || !_isOrch(o)) continue;
        if (!f) f = o;
        if (dt && _slug(o.label).indexOf(dt) !== -1) return o;
      }
      return f;
    }
    function _isDis(t, it) {
      if (!t || typeof t.closest !== "function") return true;
      if (t.closest('[aria-disabled="true"],[disabled]')) return true;
      var d = t.closest("[data-disabled]");
      return Boolean((d && d.getAttribute("data-disabled") !== "false") || (it && it.disabled));
    }
    function _isBox(e) {
      return !e || /^(?:menu|listbox|presentation|group|dialog|status)$/.test((e.getAttribute && e.getAttribute("role")) || "") || Boolean(e.classList && e.classList.contains("agy-overlay"));
    }
    function _mPlan(it, c) {
      if (!it || !_hasOrch(c)) return null;
      var g = it.querySelector && it.querySelector('[data-testid="model-selector-effort-group"]');
      var raw = (g && (g.getAttribute("data-model-base") || g.textContent)) || it.getAttribute("data-model-label") || it.getAttribute("data-model-base") || it.textContent || "";
      var cl = String(raw).replace(/\b(?:new|notice|beta|preview|recommended|default)\b|默认|自动/gi, " ").replace(/\s+/g, " ").trim();
      if (_isOrch(cl) || cl.length > 80) return null;
      if (!cl) {
        if (!/^(?:default|auto|默认|自动)\b/i.test(String(raw).trim())) return null;
        var d = c.orchDef || c.orchPlanners[0];
        return _okOpt(d) ? { opt: d, base: (parseModelLabel(d.label) || {}).base || d.label, fam: true } : null;
      }
      var ps = c.orchPlanners, es = _slug(cl), bp = parseModelLabel(cl), bc = bp ? bp.base : cl, sp;
      if (!bp) {
        while ((sp = bc.lastIndexOf(" ")) > 0 && /^(?:auto|off|minimal|low|medium|high|xhigh|extra|max)$/i.test(bc.slice(sp + 1))) {
          bc = bc.slice(0, sp).trim();
        }
      }
      var bs = _slug(bc);
      var mb = "", bl = 0, fb = null, i, p, ep;
      for (i = 0; i < ps.length; i += 1) {
        p = ps[i];
        if (!_okOpt(p)) continue;
        ep = parseModelLabel(p.label);
        var ob = ep ? ep.base : p.label;
        if (p.label === cl || _slug(p.label) === es) return { opt: p, base: ob, fam: false };
        var os = _slug(ob);
        if (os && (os === bs || (os.length > bl && (es === os || es.indexOf(os) === 0)))) {
          bl = os === bs ? 999 : os.length;
          mb = ob;
          fb = p;
        }
      }
      if (!mb) return null;
      var by = _luEff(c.orchIdx instanceof Map && c.orchIdx.size ? c.orchIdx : c.effortIndex, mb);
      if (by && by.size) {
        var ok = function (k) { return k && by.has(k) && _okOpt(by.get(k)); };
        var cur = getActiveProfile(c), dp2 = c.orchDef && parseModelLabel(c.orchDef.label), ek = "";
        if (bp && ok(bp.effort)) ek = bp.effort;
        else if (rememberEffort && ok(_orchEffMap.get(mb))) ek = _orchEffMap.get(mb);
        else if (cur && cur.isOrchestrator && ok(cur.currentEffort)) ek = cur.currentEffort;
        else if (dp2 && _slug(dp2.base) === _slug(mb) && ok(dp2.effort)) ek = dp2.effort;
        else if (ok("medium")) ek = "medium";
        for (i = 0; !ek && i < AG_EFFORT_ORDER.length; i += 1) if (ok(AG_EFFORT_ORDER[i])) ek = AG_EFFORT_ORDER[i];
        if (!ek && ok("auto")) ek = "auto";
        p = ek ? by.get(ek) : fb;
        return _okOpt(p) ? { opt: p, base: mb, fam: true } : null;
      }
      return _okOpt(fb) ? { opt: fb, base: mb, fam: true } : null;
    }

    var _SUB_BOX = '[role="menu"],[role="listbox"],[data-testid="context-menu-submenu-popup"],.agy-overlay,[data-side]';
    var _SUB_IT = '[role^="menuitem"],[role="option"],.agy-overlay-item';
    var _S_ML = '[role="menu"],[role="listbox"]';
    var _S_OV = '.agy-overlay,[data-radix-popper-content-wrapper],[role="presentation"],[data-side]';
    var _OP_R = "orchestrator-picker-row";
    var _OP_E = "orchestrator-picker-effort";
    var _S_OR = '[data-testid="' + _OP_R + '"]';
    var _S_OE = '[data-testid="' + _OP_E + '"]';
    var _S_EO = '[data-testid="model-selector-effort-option"]';
    var _L3_RE = /^(?:auto|off|minimal|low|medium|high|xhigh|extra|max)(?:\s+thinking)?$|^(?:自动|关闭|关|极低|最低|最小|低|中|中等|高|超高|极高|特高|最高|最大)(?:思考|推理|强度)?$/i;

    function _subIts(m) {
      if (!m || !m.querySelectorAll) return [];
      var raw = m.querySelectorAll(_SUB_IT);
      if (!raw.length) raw = m.querySelectorAll("button,[tabindex]");
      var out = [], i, j, el, mr = m.getAttribute && m.getAttribute("role"), isM = mr === "menu" || mr === "listbox", ef;
      for (i = 0; i < raw.length; i += 1) {
        el = raw[i];
        if (!el || el === m || _isBox(el) || (el.closest && (el.closest(".ces-ag-section") || ((ef = el.closest(_S_OE)) && ef !== m) || (isM && el.closest(_S_ML) !== m))) || !String(el.textContent || "").trim()) continue;
        for (j = 0; j < out.length; j += 1) if (out[j].contains && out[j].contains(el)) { el = null; break; }
        if (el) out.push(el);
      }
      return out;
    }

    function _badBox(m) {
      return !m || !activePanel || m === activePanel
        || Boolean(m.contains && m.contains(activePanel))
        || Boolean(m.querySelector && m.querySelector('[data-testid="model-selector-panel"],[data-testid="model-selector-orchestrator"],[data-testid="quota-progress-circle"],.ces-ag-section'));
    }

    function _isSub(m, c) {
      if (_badBox(m) || !_hasOrch(c)) return false;
      var its = _subIts(m), n = 0;
      for (var i = 0; i < its.length; i += 1) if (_mPlan(its[i], c)) n += 1;
      return n >= 1 && n * 2 >= its.length;
    }

    function _isL3(m, c) {
      if (_badBox(m) || !_hasOrch(c)) return false;
      var mt = m.getAttribute && m.getAttribute("data-testid");
      if (mt === _OP_R || (m.querySelector && m.querySelector(_S_OR)) || (m.getAttribute && m.getAttribute("data-ag-cs-orch-l2") === "1")) return false;
      if (mt === _OP_E || (m.matches && m.matches(_S_OE)) || (m.querySelector && m.querySelector(_S_OE))) return true;
      var its = _subIts(m);
      if (its.length < 2 || its.length > 7) return false;
      for (var i = 0; i < its.length; i += 1) {
        if (!_L3_RE.test(String(its[i].textContent || "").replace(/[✓✔•·]/g, " ").replace(/\s+/g, " ").trim())) return false;
      }
      return true;
    }

    function _isEffSub(m) {
      if (_badBox(m)) return false;
      return Boolean(m.querySelector && m.querySelector(_S_EO));
    }

    function _wrapOv(m, strict) {
      var p = m.parentElement && m.parentElement !== doc.body ? m.parentElement : null;
      var o = (p && p.closest && p.closest(_S_OV)) || (!strict && p && p.id !== "root" && !(m.matches && m.matches('.agy-overlay,[role="presentation"],[data-side]')) ? p : null);
      if (!o || o === activePanel || (o.contains && o.contains(activePanel)) || (o.querySelector && o.querySelector('[data-testid="model-selector-panel"]'))) return null;
      if ((o.getAttribute && o.getAttribute("data-ag-cs-orch-l2") === "1") || (o.querySelector && o.querySelector('[data-ag-cs-orch-l2="1"]'))) return null;
      var hasL2 = false;
      _boundSubs.forEach(function (b) { if (b && (b === o || (o.contains && o.contains(b)))) hasL2 = true; });
      return hasL2 ? null : o;
    }

    function _ubSub(m) {
      if (m) {
        try { if (typeof m.__cesSubUb === "function") m.__cesSubUb(); } catch (e) {}
        _boundSubs.delete(m);
      }
    }

    function _clrL3(ov, m) {
      try {
        m && m.removeAttribute("data-ag-cs-orch-l3");
        if (ov && ov !== m) ov.removeAttribute("data-ag-cs-orch-l3");
      } catch (e) {}
      _hiddenL3.delete(m);
    }

    function _clrEffSub(ov, m) {
      try {
        m && m.removeAttribute("data-ag-cs-effort-submenu");
        if (ov && ov !== m) ov.removeAttribute("data-ag-cs-effort-submenu");
      } catch (e) {}
      _hiddenEffSubs.delete(m);
    }

    function _sySubDom(m, c, p) {
      if (!m || !c || !p) return;
      var its = _subIts(m);
      for (var i = 0; i < its.length; i += 1) {
        var h = _mPlan(its[i], c);
        if (!h) continue;
        if (its[i].getAttribute("data-ces-orch-row") !== "1") its[i].setAttribute("data-ces-orch-row", "1");
        var v = p.isOrchestrator && p.baseName && _slug(p.baseName) === _slug(h.base) ? "true" : "false";
        if (its[i].getAttribute("data-ces-model-selected") !== v) its[i].setAttribute("data-ces-model-selected", v);
        _tagRowIcons(its[i], v === "true", Boolean(h.fam || its[i].getAttribute("aria-haspopup") === "menu"));
      }
    }

    function _bdSub(m) {
      if (!m || m.__cesSubBd) return;
      m.__cesSubBd = true;
      var ov = _wrapOv(m), ov2 = ov ? _wrapOv(ov, 1) : null, ovs = [ov, ov2];
      try {
        m.setAttribute("data-ag-cs-model-submenu", "1");
        m.setAttribute("data-ag-cs-orch-l2", "1");
        for (var wi = 0; wi < ovs.length; wi += 1) {
          var w = ovs[wi];
          if (w && w !== m) {
            w.setAttribute("data-ag-cs-model-submenu", "1");
            if (w.getAttribute && w.getAttribute("data-ag-cs-orch-l3") === "1") w.removeAttribute("data-ag-cs-orch-l3");
          }
        }
      } catch (e) {}

      function rAct(t) {
        if (_isTrigLocked(doc) || !t || typeof t.closest !== "function" || t.closest('button[aria-label="Edit Model"],a[href]')) return null;
        var it = t.closest(_SUB_IT);
        if (!it || !m.contains(it)) it = t.closest("button,[tabindex]");
        if (!it || it === m || _isBox(it) || !m.contains(it) || _isDis(t, it)) return null;
        var c = getLiveContext() || _rdAgFiber(m), h = _mPlan(it, c);
        if (!h || !h.opt) return null;
        var cur = getActiveProfile(c), need = !cur || !cur.isOrchestrator;
        var oo = need ? _fOrch(c) : (_actOptOvr || c.selectedModel || _fOrch(c));
        if (need && (!_canCm(c) || !oo)) return null;
        if (!need && cur && cur.baseName && _slug(cur.baseName) === _slug(h.base) && (h.fam || (cur.modelOption && cur.modelOption.value === h.opt.value))) return null;
        return { ctx: c, oo: oo, po: h.opt, need: need };
      }

      function onUp(ev) { if (rAct(ev.target)) _stp(ev); }
      function onMd(ev) { if (rAct(ev.target)) { ev.preventDefault(); _stp(ev); } }
      function onCk(ev) {
        var a = rAct(ev.target);
        if (!a || (a.need && !_commitAgOpt(a.ctx, a.oo, false)) || !_commitAgOpt(a.ctx, a.po, true)) return;
        ev.preventDefault();
        _stp(ev);
        activeBaseOverride = null;
        _actOptOvr = a.oo;
        _lastHostLbl = (a.ctx.selectedModel && a.ctx.selectedModel.label) || "";
        _orchPlanOvr = a.po;
        _withMut(function () {
          var p = resolveModelEffortProfile(a.ctx, a.oo, _curEffMap(), a.po, doc, win);
          _syncAgDom(a.ctx, p);
          _sySubDom(m, a.ctx, p);
          _sySubs(activePanel, a.ctx, p);
          notifySeatListeners();
          _syP();
        });
      }

      var evs = [["pointerdown", onUp], ["mousedown", onMd], ["pointerup", onUp], ["mouseup", onUp], ["click", onCk]];
      for (var i = 0; i < evs.length; i += 1) m.addEventListener(evs[i][0], evs[i][1], true);
      m.__cesSubUb = function () {
        for (var u = 0; u < evs.length; u += 1) m.removeEventListener(evs[u][0], evs[u][1], true);
        try {
          m.removeAttribute("data-ag-cs-model-submenu");
          m.removeAttribute("data-ag-cs-orch-l2");
          for (var wj = 0; wj < ovs.length; wj += 1) {
            if (ovs[wj] && ovs[wj] !== m) ovs[wj].removeAttribute("data-ag-cs-model-submenu");
          }
          var rs = m.querySelectorAll ? m.querySelectorAll("[data-ces-orch-row]") : [];
          for (var r = 0; r < rs.length; r += 1) {
            rs[r].removeAttribute("data-ces-orch-row");
            rs[r].removeAttribute("data-ces-model-selected");
            rs[r].removeAttribute("data-ag-ui-row-check");
          }
          var rIcons = m.querySelectorAll ? m.querySelectorAll("[data-ag-ui-row-check],[data-ag-ui-row-chevron]") : [];
          for (var ri = 0; ri < rIcons.length; ri += 1) {
            rIcons[ri].removeAttribute("data-ag-ui-row-check");
            rIcons[ri].removeAttribute("data-ag-ui-row-chevron");
          }
        } catch (e) {}
        delete m.__cesSubUb;
        delete m.__cesSubBd;
      };
      _boundSubs.add(m);
    }

    function _sySubs(panel, c, p) {
      _boundSubs.forEach(function (m) { if (!m || m.isConnected === false || !panel || !_isSub(m, c)) _ubSub(m); });
      _hiddenL3.forEach(function (ov, m) { if (!m || m.isConnected === false || !panel || !_isL3(m, c)) _clrL3(ov, m); });
      _hiddenEffSubs.forEach(function (ov, m) { if (!m || m.isConnected === false || !panel || !_isEffSub(m)) _clrEffSub(ov, m); });
      if (!panel) return;

      var seen = new Set(), cands = [];
      var qm = (doc && doc.querySelectorAll && doc.querySelectorAll(_SUB_BOX + "," + _S_OE)) || [];
      var mis = (doc && doc.querySelectorAll && doc.querySelectorAll(_SUB_IT)) || [];
      var i, j;
      for (i = 0; i < qm.length; i += 1) if (!seen.has(qm[i])) { seen.add(qm[i]); cands.push(qm[i]); }
      for (i = 0; i < mis.length; i += 1) {
        var pr = mis[i].parentElement;
        if (pr && !seen.has(pr) && !_badBox(pr)) { seen.add(pr); cands.push(pr); }
      }

      // Hide native normal-model effort submenus via JS-stamped attribute (zero :has() in style.css)
      for (i = 0; i < cands.length; i += 1) {
        var me = cands[i];
        if (!_isEffSub(me)) continue;
        var ovE = _wrapOv(me);
        try {
          if (me.getAttribute("data-ag-cs-effort-submenu") !== "1") me.setAttribute("data-ag-cs-effort-submenu", "1");
          if (ovE && ovE !== me && ovE.getAttribute("data-ag-cs-effort-submenu") !== "1") ovE.setAttribute("data-ag-cs-effort-submenu", "1");
        } catch (e) {}
        _hiddenEffSubs.set(me, ovE);
      }

      if (!_hasOrch(c)) return;
      var l2 = cands.filter(function (x) { return _isSub(x, c); });
      for (i = 0; i < l2.length; i += 1) {
        for (j = 0; j < l2.length; j += 1) if (i !== j && l2[i].contains && l2[i].contains(l2[j])) { l2[i] = null; break; }
        if (l2[i]) { _bdSub(l2[i]); _sySubDom(l2[i], c, p); }
      }
      if (_boundSubs.size > 0 || panel.getAttribute("data-ces-orch-tunable") === "true") {
        for (i = 0; i < cands.length; i += 1) {
          var m3 = cands[i], inL2 = false;
          if (_boundSubs.has(m3) || !_isL3(m3, c)) continue;
          var isEff = (m3.getAttribute && m3.getAttribute("data-testid") === _OP_E) || Boolean(m3.querySelector && m3.querySelector(_S_OE));
          _boundSubs.forEach(function (b) { if (b === m3 || (m3.contains && m3.contains(b)) || (!isEff && b.contains && b.contains(m3))) inL2 = true; });
          if (inL2) continue;
          var ov3 = _wrapOv(m3);
          if (ov3 && ov3 !== m3 && ov3.querySelector && ov3.querySelector(_S_OR)) ov3 = null;
          try {
            if (m3.getAttribute("data-ag-cs-orch-l3") !== "1") m3.setAttribute("data-ag-cs-orch-l3", "1");
            if (ov3 && ov3 !== m3 && ov3.getAttribute("data-ag-cs-orch-l3") !== "1") ov3.setAttribute("data-ag-cs-orch-l3", "1");
          } catch (e) {}
          _hiddenL3.set(m3, ov3);
        }
      }
    }

    function _canCloseMenu(c) {
      return Boolean(c && typeof c.setIsOpen === "function");
    }

    function _resolveHostDefaultEffort(ctx, baseName, avail, isOrch) {
      var hostDefKey = "";
      if (isOrch && ctx && ctx.orchDef && typeof ctx.orchDef.label === "string") {
        var odp = parseModelLabel(ctx.orchDef.label);
        if (odp && odp.effort && (!baseName || _slug(odp.base) === _slug(baseName)) && avail.has(odp.effort)) {
          return odp.effort;
        }
      }
      if (ctx && Array.isArray(ctx.groups) && baseName) {
        var baseSlug = _slug(baseName);
        for (var gi = 0; gi < ctx.groups.length; gi += 1) {
          var g = ctx.groups[gi];
          if (!g || typeof g !== "object") continue;
          var gBase = g.baseName || g.base || g.name || g.label || "";
          if (!gBase || (gBase !== baseName && _slug(gBase) !== baseSlug)) continue;
          var dOpt = g.defaultOption || g.defaultModel || null;
          var dEff = "";
          if (typeof g.defaultEffort === "string" && g.defaultEffort) {
            dEff = g.defaultEffort.trim().toLowerCase();
          } else if (dOpt && typeof dOpt.label === "string") {
            var dp = parseModelLabel(dOpt.label);
            if (dp && dp.effort) dEff = dp.effort;
          }
          if (dEff === "extra") dEff = "xhigh";
          if (avail.has(dEff)) {
            hostDefKey = dEff;
            break;
          }
        }
      }
      if (!hostDefKey) {
        avail.forEach(function (opt, ek) {
          if (!hostDefKey && opt && (opt.isDefault === true || opt.default === true)) hostDefKey = ek;
        });
      }
      return hostDefKey;
    }

    function _pickCarryOverOpt(ctx, baseName, curProf) {
      var byEffort = _luEff(ctx.effortIndex, baseName);
      if (!byEffort) return null;

      var modelOptions = ctx.modelOptions;
      var hasOpts = Array.isArray(modelOptions) && modelOptions.length > 0;
      var avail = new Map();
      byEffort.forEach(function (opt, key) {
        if (!_EFF_V[key] || !_okOpt(opt)) return;
        if (!hasOpts || modelOptions.some(function (o) { return _okOpt(o) && (o === opt || o.label === opt.label); })) {
          avail.set(key, opt);
        }
      });
      if (!avail.size) return null;

      var curMapped = curProf
        ? mapEffortProfileTo5Slots(curProf, resolveEffortStrings(doc, win), { triggerLocked: _isTrigLocked(doc) })
        : null;
      var activeSlot = curMapped && !curMapped.isFixedOnly ? curMapped.activeSlotId : null;
      var remembered = rememberEffort ? _effMap.get(baseName) : null;
      var hostDefault = _resolveHostDefaultEffort(ctx, baseName, avail);
      var effort = resolveCarryOverEffort(activeSlot, avail, remembered, hostDefault);
      return avail.get(effort) || null;
    }

    function _bindPnl(panel) {
      if (!panel || panel.__cesAgBound) return;
      panel.__cesAgBound = true;
      function rKeep(target) {
        if (_isTrigLocked(doc) || !target || typeof target.closest !== "function" || target.closest('.ces-ag-section,.ces-set,button[aria-label="Edit Model"]')) return null;
        var menuItem = target.closest('[role^="menuitem"]');
        if (_isDis(target, menuItem)) return null;
        var oe = target.closest('[data-testid="model-selector-orchestrator"]') || (menuItem && menuItem.querySelector && menuItem.querySelector('[data-testid="model-selector-orchestrator"]'));
        if (!oe && menuItem && panel.contains(menuItem) && !menuItem.querySelector('[data-testid="model-selector-effort-group"],[data-testid="model-selector-item"]') && _isOrch(menuItem.textContent)) oe = menuItem;
        if (oe && panel.contains(oe)) {
          var oc = getLiveContext();
          if (!_canCm(oc)) return null;
          var oCur = getActiveProfile(oc);
          if (oCur && oCur.isOrchestrator) return null;
          var oo = _fOrch(oc);
          return oo ? { ctx: oc, base: null, targetOption: oo, isOrch: true } : null;
        }
        if (target.closest('[data-testid="model-selector-item"]')) return null;
        var gs = menuItem && panel.contains(menuItem) && menuItem.querySelector('[data-testid="model-selector-effort-group"]');
        if (!gs) return null;
        var base = (gs.getAttribute("data-model-base") || gs.textContent || "").trim(), bp = parseModelLabel(base);
        if (bp && bp.base) base = bp.base;
        if (!base || _isOrch(base)) return null;
        var ctx = getLiveContext();
        if (!_canCm(ctx) || !_canCloseMenu(ctx)) return null;
        var cur = getActiveProfile(ctx);
        if (cur && !cur.isOrchestrator && cur.baseName === base) return null;
        var opt = _pickCarryOverOpt(ctx, base, cur);
        if (!_okOpt(opt)) return null;
        return { ctx: ctx, base: base, targetOption: opt, isOrch: false };
      }
      function onUpC(ev) { if (rKeep(ev.target)) _stp(ev); }
      function onCkC(ev) {
        var act = rKeep(ev.target);
        var keepOpen = Boolean(act && act.isOrch);
        if (!act || !_commitAgOpt(act.ctx, act.targetOption, false, keepOpen, _resolveCurTrigger())) return;
        ev.preventDefault();
        _stp(ev);
        if (!act.isOrch) {
          var cp = parseModelLabel(act.targetOption.label);
          if (cp && cp.base && cp.effort) _recEff(_effMap, cp.base, cp.effort);
        }
        var postCtx = getLiveContext();
        var postLbl = (postCtx && postCtx.selectedModel && postCtx.selectedModel.label) || "";
        if (postLbl === act.targetOption.label) {
          activeBaseOverride = null;
          _actOptOvr = null;
          _lastHostLbl = postLbl;
        } else {
          activeBaseOverride = act.isOrch ? null : act.base;
          _actOptOvr = act.targetOption;
          _lastHostLbl = (act.ctx.selectedModel && act.ctx.selectedModel.label) || "";
        }
        _orchPlanOvr = null;
        _withMut(function () {
          var nextProf = resolveModelEffortProfile(act.ctx, act.targetOption, _curEffMap(), null, doc, win);
          _syncAgDom(act.ctx, nextProf);
          _sySubs(panel, act.ctx, nextProf);
          notifySeatListeners();
          _syP();
        });
        if (!act.isOrch && typeof act.ctx.setIsOpen === "function") {
          var reopenTrig = _resolveCurTrigger();
          _armPendingReopen(reopenTrig, panel, act.ctx);
          var closedOk = false;
          try { act.ctx.setIsOpen(false); closedOk = true; } catch (e) {}
          if (closedOk) {
            _checkPendingReopen();
          } else {
            _cancelPendingReopen();
          }
        }
      }

      var uTm = null, uEl = null, uOk = false, uSyn = false;
      function fUsg(target) {
        if (!target || typeof target.closest !== "function") return null;
        var item = target.closest('[role="menuitem"],.agy-overlay-item,button'), uRe = /View Usage|查看用量|\bUsage\b/;
        if (!item) {
          var div = target.closest("div"), dt = div && div !== panel && panel.contains(div) ? (div.textContent || "").trim() : "";
          if (dt && /^(?:View Usage|Usage$|查看用量)/.test(dt) && !/Claude|Gemini|GPT/.test(dt)) item = div;
        }
        return item && item !== panel && panel.contains(item) && uRe.test((item.textContent || "").trim()) ? item : null;
      }
      function rstUsg() {
        if (uTm) { clearTimeout(uTm); uTm = null; }
        uOk = false;
        uEl = null;
      }
      function onPeC(ev) {
        if (uSyn) return;
        var trigger = fUsg(ev.target);
        if (!trigger) { rstUsg(); return; }
        if (uOk && uEl === trigger) return;
        _stp(ev);
        rstUsg();
        uEl = trigger;
        try {
          trigger.addEventListener("pointerleave", rstUsg, { once: true });
          trigger.addEventListener("mouseleave", rstUsg, { once: true });
        } catch (e) {}
        var cx = ev.clientX, cy = ev.clientY, pid = ev.pointerId || 1, pt = ev.pointerType || "mouse";
        uTm = setTimeout(function () {
          uTm = null;
          if (trigger && panel.contains(trigger)) {
            uOk = true;
            uSyn = true;
            try {
              var PE = (win && win.PointerEvent) || (typeof PointerEvent !== "undefined" ? PointerEvent : null);
              var ME = (win && win.MouseEvent) || (typeof MouseEvent !== "undefined" ? MouseEvent : null);
              var EV = (win && win.Event) || (typeof Event !== "undefined" ? Event : null);
              if (typeof PE === "function") {
                [["pointerenter", false], ["pointerover", true], ["pointermove", true]].forEach(function (it) {
                  trigger.dispatchEvent(new PE(it[0], { bubbles: it[1], cancelable: true, pointerId: pid, pointerType: pt, clientX: cx, clientY: cy }));
                });
              } else if (typeof ME === "function") trigger.dispatchEvent(new ME("mouseenter", { bubbles: false, cancelable: true, clientX: cx, clientY: cy }));
              else if (typeof EV === "function") trigger.dispatchEvent(new EV("pointerenter", { bubbles: false, cancelable: true }));
            } catch (err) {} finally { uSyn = false; }
          }
        }, 300);
      }
      function onPoC(ev) {
        if (uSyn) return;
        var trigger = fUsg(ev.target);
        if (!trigger) { if (uOk || uTm) rstUsg(); return; }
        if (!uOk) _stp(ev);
      }
      function onPouC(ev) {
        if (uSyn) return;
        var trigger = fUsg(ev.target);
        if (trigger && (!ev.relatedTarget || !trigger.contains(ev.relatedTarget))) rstUsg();
      }
      function onPmC(ev) {
        if (uSyn) return;
        if (fUsg(ev.target) && !uOk) _stp(ev);
      }
      function onPlC(ev) {
        if (!ev.relatedTarget || !panel.contains(ev.relatedTarget)) rstUsg();
      }

      var evPairs = [
        ["pointerenter", onPeC],
        ["pointerover", onPoC],
        ["pointerout", onPouC],
        ["pointerleave", onPlC],
        ["pointermove", onPmC],
        ["pointerup", onUpC],
        ["mouseup", onUpC],
        ["click", onCkC]
      ];
      for (var ei = 0; ei < evPairs.length; ei += 1) panel.addEventListener(evPairs[ei][0], evPairs[ei][1], true);
      panel.__cesAgResetUsageHover = rstUsg;
      panel.__cesAgUnbindPanel = function () {
        for (var ui = 0; ui < evPairs.length; ui += 1) panel.removeEventListener(evPairs[ui][0], evPairs[ui][1], true);
        delete panel.__cesAgResetUsageHover;
        delete panel.__cesAgUnbindPanel;
        delete panel.__cesAgBound;
      };
    }

    function _restoreHiddenHostHeading() {
      if (_hiddenHostHeading) {
        try { _hiddenHostHeading.removeAttribute && _hiddenHostHeading.removeAttribute("data-ag-ui-host-heading-hidden"); } catch (e) {}
        _hiddenHostHeading = null;
      }
    }

    function _syncHostHeadingVisibility(panel) {
      _restoreHiddenHostHeading();
      if (!panel || !activeMenuHeading) return;
      var listEl = _findModelListContainer(panel);
      var first = listEl ? listEl.firstElementChild : activeMenuHeading.nextElementSibling;
      if (!first || first === activeMenuHeading) return;
      var role = first.getAttribute && first.getAttribute("role");
      if (role === "menuitem" || role === "menuitemradio" || role === "menuitemcheckbox" || role === "separator") return;
      if (first.querySelector && first.querySelector('[role^="menuitem"],[data-testid="model-selector-effort-group"],[data-testid="model-selector-orchestrator"],[data-testid="model-selector-item"]')) return;
      var txt = String(first.textContent || "").trim();
      if (txt && _HOST_HEADING_RE.test(txt)) {
        try { first.setAttribute("data-ag-ui-host-heading-hidden", "1"); } catch (e) {}
        _hiddenHostHeading = first;
      }
    }

    function _unmntSec(keepCardOverrides) {
      _setReady(false);
      _boundSubs.forEach(_ubSub);
      _boundSubs.clear();
      _hiddenL3.forEach(_clrL3);
      _hiddenL3.clear();
      _hiddenEffSubs.forEach(_clrEffSub);
      _hiddenEffSubs.clear();
      _restoreHiddenHostHeading();
      if (activePanel) {
        try { if (typeof activePanel.__cesAgResetUsageHover === "function") activePanel.__cesAgResetUsageHover(); } catch (e) {}
        try { if (typeof activePanel.__cesAgUnbindPanel === "function") activePanel.__cesAgUnbindPanel(); } catch (e) {}
        try { activePanel.classList && activePanel.classList.remove("ces-ag-panel-enhanced"); } catch (e) {}
        for (var pa = 0; pa < _PANEL_CLEAN_ATTRS.length; pa += 1) {
          var pAttr = _PANEL_CLEAN_ATTRS[pa];
          if (keepCardOverrides && pAttr === "data-ces-card-open") continue;
          try { activePanel.removeAttribute && activePanel.removeAttribute(pAttr); } catch (e) {}
          var pNodes = activePanel.querySelectorAll ? activePanel.querySelectorAll("[" + pAttr + "]") : [];
          for (var pm = 0; pm < pNodes.length; pm += 1) {
            try { pNodes[pm].removeAttribute && pNodes[pm].removeAttribute(pAttr); } catch (e) {}
          }
        }
      }
      _clrSibs(activePanel);
      if (activeMenuHeading && activeMenuHeading.parentNode) activeMenuHeading.parentNode.removeChild(activeMenuHeading);
      activeMenuHeading = activePanel = null;
      if (!keepCardOverrides) {
        activeBaseOverride = _actOptOvr = _orchPlanOvr = null;
      }
      _panelHasHostCheck = false;
    }

    function _findModelListContainer(panel) {
      if (!panel) return null;
      var cand = panel.firstElementChild;
      while (cand && (
        (cand.classList && (cand.classList.contains("ces-ag-section") || cand.classList.contains("ces-menu-heading")))
        || (cand.getAttribute && cand.getAttribute("data-ag-owned") === "1")
      )) {
        cand = cand.nextElementSibling;
      }
      if (!cand) return null;
      var role = cand.getAttribute && cand.getAttribute("role");
      if (role === "menuitem" || role === "menuitemradio" || role === "menuitemcheckbox" || role === "separator") return null;
      if (cand.getAttribute && (cand.getAttribute("data-ag-owned") === "1" || cand.getAttribute("data-testid") === "model-selector-orchestrator")) return null;
      var hasRows = cand.querySelector && Boolean(
        cand.querySelector('[data-testid="model-selector-effort-group"], [data-testid="model-selector-orchestrator"], [data-testid="model-selector-item"], [role="menuitem"]')
      );
      return hasRows ? cand : null;
    }

    function _syncModelList(panel) {
      if (!panel) return null;
      var listEl = _findModelListContainer(panel);
      var prev = panel.querySelectorAll ? panel.querySelectorAll('[data-ag-ui-model-list]') : [];
      for (var i = 0; i < prev.length; i += 1) {
        if (prev[i] !== listEl && prev[i].removeAttribute) prev[i].removeAttribute("data-ag-ui-model-list");
      }
      if (listEl) {
        if (listEl.getAttribute("data-ag-ui-model-list") !== "1") listEl.setAttribute("data-ag-ui-model-list", "1");
        if (panel.getAttribute("data-ag-ui-model-list") !== "host") panel.setAttribute("data-ag-ui-model-list", "host");
      } else if (panel.removeAttribute && panel.hasAttribute && panel.hasAttribute("data-ag-ui-model-list")) {
        panel.removeAttribute("data-ag-ui-model-list");
      }
      return listEl;
    }

    function _pruneStaleTrigLabels(clearAll) {
      if (!doc || !doc.querySelectorAll) return;
      var nodes = doc.querySelectorAll("[data-ces-eff-label], [data-ces-orch-eff-label], [data-ces-eff-src]");
      for (var i = 0; i < nodes.length; i += 1) {
        var el = nodes[i];
        if (clearAll) {
          _clrTrigLbl(el);
          continue;
        }
        var exp = el.getAttribute && el.getAttribute("data-ces-eff-src");
        var cur = _effSrcKey(el.textContent);
        if (exp == null || cur !== exp) {
          _clrTrigLbl(el);
        }
      }
    }

    function _mntSec(panel) {
      panel.classList.add("ces-ag-panel-enhanced");
      _syncModelList(panel);
      _bindPnl(panel);

      var heading = doc.createElement("div");
      heading.className = "ces-menu-heading";
      heading.setAttribute("data-ces-part", "menu-heading");
      heading.setAttribute("data-ag-owned", "1");
      markNoTranslate(heading);
      heading.textContent = resolveEffortStrings(doc, win).selectModel;

      if (panel.firstChild) {
        panel.insertBefore(heading, panel.firstChild);
      } else {
        panel.appendChild(heading);
      }

      activePanel = panel;
      activeMenuHeading = heading;
      _syncHostHeadingVisibility(panel);
    }

    function _matchMainTrigger(target) {
      var el = target && target.nodeType === 3 ? target.parentElement : target;
      if (!el || typeof el.closest !== "function") return null;
      var trig = el.closest(_AG_TRIG_SEL);
      if (!trig || trig.isConnected === false || _isSubTrigger(trig)) return null;
      return trig;
    }

    function _swallowEv(ev) {
      if (!ev) return;
      if (typeof ev.preventDefault === "function") ev.preventDefault();
      if (typeof ev.stopImmediatePropagation === "function") ev.stopImmediatePropagation();
      if (typeof ev.stopPropagation === "function") ev.stopPropagation();
    }

    function _panelOverlay(panel) {
      if (!panel) return null;
      var p = panel.parentElement && panel.parentElement !== doc.body ? panel.parentElement : null;
      if (p && p.closest) {
        var ov = p.closest('.agy-overlay,[data-radix-popper-content-wrapper],[data-side]');
        if (ov && ov !== doc.body && ov !== doc.documentElement) return ov;
      }
      return p && p.classList && p.classList.contains("agy-overlay") ? p : null;
    }

    function _hasClosedAttrOrHidden(el) {
      if (!el) return false;
      if (el.hidden === true) return true;
      if (el.hasAttribute) {
        if (el.hasAttribute("hidden")) return true;
        if (el.hasAttribute("data-closed") && el.getAttribute("data-closed") !== "false") return true;
      }
      if (el.getAttribute) {
        if (el.getAttribute("data-state") === "closed") return true;
        if (el.getAttribute("aria-hidden") === "true") return true;
      }
      if (el.style && (el.style.display === "none" || el.style.visibility === "hidden")) return true;
      return false;
    }

    function _hasRunningAnim(el) {
      if (!el || typeof el.getAnimations !== "function") return false;
      try {
        var anims = el.getAnimations();
        for (var i = 0; i < anims.length; i += 1) {
          if (anims[i] && anims[i].playState === "running") return true;
        }
      } catch (e) {}
      return false;
    }

    function _hasClosingAnimation(el) {
      if (!el) return false;
      if (el.hasAttribute && el.hasAttribute("data-ending-style") && el.getAttribute("data-ending-style") !== "false") return true;
      if (el.getAttribute) {
        if (el.getAttribute("data-state") === "closing") return true;
        if (el.getAttribute("data-closing") === "true") return true;
      }
      return _hasRunningAnim(el);
    }

    function _isPanelVisuallyOpen(panel) {
      if (!panel || panel.isConnected === false) return false;
      var ov = _panelOverlay(panel);
      if (_hasClosedAttrOrHidden(panel) || _hasClosedAttrOrHidden(ov)) return false;
      return true;
    }

    function isHostMenuClosed(panel) {
      if (!panel || panel.isConnected === false) return true;
      var ov = _panelOverlay(panel);
      return (_hasClosedAttrOrHidden(panel) || _hasClosedAttrOrHidden(ov))
        && !_hasRunningAnim(panel) && !_hasRunningAnim(ov);
    }

    function _cancelPendingReopen() {
      var req = _pendingReopen;
      if (!req) return;
      _pendingReopen = null;
      if (req.timer) { clearTimeout(req.timer); req.timer = null; }
      if (typeof req.cleanup === "function") {
        try { req.cleanup(); } catch (e) {}
      }
    }

    function _checkPendingReopen() {
      var req = _pendingReopen;
      if (!req) return;
      var liveHref = (win && win.location && win.location.href) || "";
      var trigCtx = null;
      try { trigCtx = req.trig && req.trig.isConnected !== false ? _rdAgFiber(req.trig) : null; } catch (e) { trigCtx = null; }
      var convChanged = Boolean(req.convId !== undefined && trigCtx && trigCtx.conversationId !== undefined && trigCtx.conversationId !== req.convId);
      var hrefChanged = Boolean(req.href && liveHref && liveHref !== req.href);
      if (convChanged || hrefChanged || !req.trig || req.trig.isConnected === false) {
        _cancelPendingReopen();
        return;
      }
      var liveRawPanel = findAntigravityPanel(doc);
      if (liveRawPanel && liveRawPanel !== req.panel && !isHostMenuClosed(liveRawPanel)) {
        _cancelPendingReopen();
        return;
      }

      if (!isHostMenuClosed(req.panel)) {
        var closing = _hasClosedAttrOrHidden(req.panel) || _hasClosedAttrOrHidden(req.ov)
          || _hasClosingAnimation(req.panel) || _hasClosingAnimation(req.ov);
        if (closing) req.sawClosing = true;
        var hostClosed = (trigCtx && trigCtx.isOpen === false) || req.trig.getAttribute("aria-expanded") === "false";
        if (hostClosed) req.sawOpenFalse = true;
        if (!closing && (req.sawClosing || (req.sawOpenFalse && ((trigCtx && trigCtx.isOpen === true) || _isTrigExpanded(req.trig))))) {
          _cancelPendingReopen();
        }
        return;
      }

      var reopenTrig = req.trig;
      _cancelPendingReopen();
      if (!activeCard && _triggerCardGate(reopenTrig)) {
        _openEffortCard(reopenTrig);
      }
    }

    function _armPendingReopen(trig, panel, ctx) {
      _cancelPendingReopen();
      if (!trig || !panel) return;
      var ov = _panelOverlay(panel);
      var onAnimDone = function (ev) {
        if (!ev || ev.target === panel || (ov && ev.target === ov)) {
          _checkPendingReopen();
        }
      };
      var onReopenNav = function () { _cancelPendingReopen(); };
      var animEvs = ["animationend", "animationcancel", "transitionend", "transitioncancel"];
      for (var i = 0; i < animEvs.length; i += 1) {
        panel.addEventListener && panel.addEventListener(animEvs[i], onAnimDone);
        if (ov && ov !== panel && ov.addEventListener) ov.addEventListener(animEvs[i], onAnimDone);
      }
      win && win.addEventListener && win.addEventListener("popstate", onReopenNav);
      win && win.addEventListener && win.addEventListener("hashchange", onReopenNav);
      var req = {
        trig: trig,
        panel: panel,
        ov: ov,
        convId: ctx && ctx.conversationId,
        href: (win && win.location && win.location.href) || "",
        sawClosing: false,
        sawOpenFalse: false,
        timer: setTimeout(function () { _cancelPendingReopen(); }, 1500),
        cleanup: function () {
          for (var u = 0; u < animEvs.length; u += 1) {
            panel.removeEventListener && panel.removeEventListener(animEvs[u], onAnimDone);
            if (ov && ov !== panel && ov.removeEventListener) ov.removeEventListener(animEvs[u], onAnimDone);
          }
          win && win.removeEventListener && win.removeEventListener("popstate", onReopenNav);
          win && win.removeEventListener && win.removeEventListener("hashchange", onReopenNav);
        }
      };
      _pendingReopen = req;
    }

    function _focusTriggerIfVisible(trig) {
      if (!trig || trig.isConnected === false || !_isTrigVisible(trig) || typeof trig.focus !== "function") return false;
      try { trig.focus({ preventScroll: true }); return true; }
      catch (e) { try { trig.focus(); return true; } catch (e2) { return false; } }
    }

    function _clearBlurFocusRestore() {
      _pendingBlurFocusTrig = null;
      if (_blurFocusListener && win && typeof win.removeEventListener === "function") {
        win.removeEventListener("focus", _blurFocusListener);
      }
      _blurFocusListener = null;
    }

    function _armBlurFocusRestore(trig) {
      _clearBlurFocusRestore();
      if (!trig || !win || typeof win.addEventListener !== "function") return;
      _pendingBlurFocusTrig = trig;
      _blurFocusListener = function () {
        var t = _pendingBlurFocusTrig;
        _clearBlurFocusRestore();
        var focused = doc.activeElement;
        if (!activeCard && isHostMenuClosed(findAntigravityPanel(doc))
            && (focused === doc.body || (focused && focused.isConnected === false))) {
          _focusTriggerIfVisible(t);
        }
      };
      win.addEventListener("focus", _blurFocusListener);
    }

    function _resolveCardState(ctx, trig) {
      if (!ctx || !_hasValidCtx(ctx) || !ctx.selectedModel || typeof ctx.setIsOpen !== "function") return null;
      var prof = getActiveProfile(ctx);
      if (!prof || !prof.baseName || !Array.isArray(prof.levels) || !prof.levels.length || !prof.currentEffort) return null;
      var isOrch = Boolean(prof.isOrchestrator);
      if (isOrch) {
        if (prof.orchestratorTunable) {
          if (!_hasOrch(ctx)) return null;
        } else if (!_hasOrch(ctx) && !_canCm(ctx)) {
          return null;
        }
      } else if (!_canCm(ctx)) {
        return null;
      }

      var avail = new Map();
      var modelDisplay = prof.baseName;
      var byEffort = null;
      var modelOptions = ctx.modelOptions;
      var hasOpts = Array.isArray(modelOptions) && modelOptions.length > 0;
      if (isOrch) {
        var pi = _resOrch(ctx, _orchPlanOvr);
        var pLabel = pi && pi.opt && typeof pi.opt.label === "string" ? pi.opt.label : "";
        var pParsed = pLabel ? parseModelLabel(pLabel) : null;
        var plannerName = (pParsed && pParsed.base) || pLabel || (!_isOrch(prof.baseName) ? prof.baseName : "");
        modelDisplay = plannerName && !_isOrch(plannerName) ? ("Orchestrator \u00B7 " + plannerName) : "Orchestrator";
        if (prof.orchestratorTunable && pi) {
          var planners = Array.isArray(ctx.orchPlanners) ? ctx.orchPlanners : [];
          var hasPlanners = planners.length > 0;
          var orchBy = _luEff(pi.idx || ctx.effortIndex, prof.baseName);
          if (orchBy) {
            orchBy.forEach(function (opt, key) {
              if (!_EFF_V[key] || !_okOpt(opt)) return;
              if (!hasPlanners || planners.some(function (o) { return _okOpt(o) && (o === opt || (o.value !== undefined && o.value === opt.value) || o.label === opt.label); })) {
                avail.set(key, opt);
              }
            });
          }
        }
      } else {
        byEffort = _luEff(ctx.effortIndex, prof.baseName);
        if (byEffort) {
          byEffort.forEach(function (opt, key) {
            if (!_EFF_V[key] || !_okOpt(opt)) return;
            if (!hasOpts || modelOptions.some(function (o) { return _okOpt(o) && (o === opt || o.label === opt.label); })) {
              avail.set(key, opt);
            }
          });
        }
      }

      var supportsAuto = avail.has("auto");
      var trackTiers = [];
      for (var ti = 0; ti < AG_EFFORT_ORDER.length; ti += 1) {
        var tk = AG_EFFORT_ORDER[ti];
        if (tk === "off") continue;
        if (avail.has(tk)) trackTiers.push(tk);
      }

      var curEff = String(prof.currentEffort || "").trim().toLowerCase();
      if (curEff === "extra") curEff = "xhigh";
      var isExplicitFixed = false;
      if (!isOrch) {
        var rawFixedOpt = byEffort && byEffort.get("fixed");
        var selObj = _actOptOvr || ctx.selectedModel;
        var selInOpts = Boolean(selObj && hasOpts && modelOptions.some(function (o) {
          return _okOpt(o) && (o === selObj || (selObj.modelId && o.modelId === selObj.modelId) || o.label === selObj.label);
        }));
        var selParsed = selObj && typeof selObj.label === "string" ? parseModelLabel(selObj.label) : null;
        isExplicitFixed = Boolean(
          (rawFixedOpt && _okOpt(rawFixedOpt))
          || (selObj && (selObj.effort === "fixed" || selObj.reasoningEffort === "fixed" || selObj.fixedEffort === true))
          || (curEff === "fixed" && !selParsed && selInOpts && avail.size === 0)
        );
        if (!isExplicitFixed && (avail.size === 0 || (trackTiers.length === 0 && !supportsAuto))) {
          return null;
        }
      }

      var trigLocked = _isTrigLocked(doc, trig);
      var isOrchNonTunable = Boolean(isOrch && (!prof.orchestratorTunable || (trackTiers.length === 0 && !supportsAuto)));
      var isOrchAutoOnly = Boolean(isOrchNonTunable && (curEff === "auto" || curEff === "fixed" || !curEff) && /\bauto\b|\u81ea\u52a8|\u81ea\u52d5/i.test(String(prof.baseName || "") + " " + String(prof.currentLabel || "")));
      var isFixedOnly = Boolean(!isOrchNonTunable && isExplicitFixed);
      if (isFixedOnly || isOrchNonTunable) trackTiers = [];
      var isLocked = Boolean(trigLocked || isFixedOnly || isOrchNonTunable);
      var isAuto = Boolean(!isFixedOnly && !isOrchNonTunable && curEff === "auto");
      var activeTrackIdx = (!isFixedOnly && !isOrchNonTunable && !isAuto) ? trackTiers.indexOf(curEff) : -1;
      var defaultEffort = (!isFixedOnly && !isOrchNonTunable) ? _resolveHostDefaultEffort(ctx, prof.baseName, avail, isOrch) : "";

      return {
        ctx: ctx,
        prof: prof,
        isOrch: isOrch,
        isOrchNonTunable: isOrchNonTunable,
        isOrchAutoOnly: isOrchAutoOnly,
        isFixedOnly: isFixedOnly,
        isLocked: isLocked,
        trigLocked: trigLocked,
        baseName: prof.baseName,
        modelDisplay: modelDisplay,
        curEff: curEff,
        curRawLabel: prof.currentLabel || "",
        avail: avail,
        supportsAuto: supportsAuto,
        trackTiers: trackTiers,
        isAuto: isAuto,
        activeTrackIdx: activeTrackIdx,
        defaultEffort: defaultEffort
      };
    }

    function _replayHostTrigger(trig) {
      if (!trig || trig.isConnected === false || !win || typeof win.MouseEvent !== "function") return false;
      var r = trig.getBoundingClientRect();
      var events = ["pointerdown", "mousedown", "pointerup", "mouseup", "click"];
      for (var i = 0; i < events.length; i += 1) {
        var type = events[i];
        var isPointer = i === 0 || i === 2 || type === "click";
        var EventType = isPointer && typeof win.PointerEvent === "function" ? win.PointerEvent : win.MouseEvent;
        var ev = new EventType(type, {
          bubbles: true, cancelable: true, composed: true, view: win,
          button: 0, buttons: i < 2 ? 1 : 0, detail: i === 0 || i === 2 ? 0 : 1,
          pointerId: 1, pointerType: "mouse", isPrimary: true,
          clientX: r.left + r.width / 2, clientY: r.top + r.height / 2
        });
        _nativeTriggerEvents.add(ev);
        trig.dispatchEvent(ev);
      }
      return true;
    }

    function _openHostModelMenu(trig, fallbackSetter) {
      var t = trig || cardTrigger;
      var setter = typeof fallbackSetter === "function" ? fallbackSetter : cardSetIsOpen;
      try { if (!t) t = _resolveCurTrigger(); } catch (e) {}
      var ctx = null;
      try { ctx = (t && _rdAgFiber(t)) || null; } catch (e) { ctx = null; }
      if (!ctx) {
        try { ctx = getLiveContext(); } catch (e) { ctx = null; }
      }
      var liveSetter = (ctx && typeof ctx.setIsOpen === "function") ? ctx.setIsOpen : setter;
      _cancelPendingReopen();
      _clearBlurFocusRestore();
      try { _closeEffortCard({ restoreFocus: false }); } catch (e) {}
      if (typeof liveSetter === "function") {
        try {
          liveSetter(true);
          return true;
        } catch (e) {
          if (_isTrigExpanded(t) || _isPanelVisuallyOpen(findAntigravityPanel(doc))) return true;
        }
      }
      return _replayHostTrigger(t);
    }

    function _fallbackCardToHostMenu(trig, fallbackSetter) {
      var setter = typeof fallbackSetter === "function" ? fallbackSetter : cardSetIsOpen;
      try { _openHostModelMenu(trig, setter); } catch (e) {}
    }

    function _positionCard(card, trig) {
      if (!card || !trig) return;
      try {
        var paneCampEl = trig.closest ? trig.closest("[data-ag-ui-camp]") : null;
        var paneCamp = paneCampEl && paneCampEl.getAttribute ? paneCampEl.getAttribute("data-ag-ui-camp") : "";
        if (paneCamp) {
          if (card.getAttribute("data-ag-ui-camp") !== paneCamp) card.setAttribute("data-ag-ui-camp", paneCamp);
        } else if (card.hasAttribute && card.hasAttribute("data-ag-ui-camp")) {
          card.removeAttribute("data-ag-ui-camp");
        }
        var tr = typeof trig.getBoundingClientRect === "function" ? trig.getBoundingClientRect() : null;
        if (!tr || (tr.width === 0 && tr.height === 0 && tr.top === 0 && tr.left === 0)) return;
        var vw = (win && win.innerWidth) || (doc.documentElement && doc.documentElement.clientWidth) || 1024;
        var vh = (win && win.innerHeight) || (doc.documentElement && doc.documentElement.clientHeight) || 768;
        var cardW = Math.min(248, Math.max(160, vw - 16));
        var left = Math.round(Math.max(8, Math.min(tr.left, vw - cardW - 8)));
        var bottom = Math.round(Math.max(8, vh - tr.top + 8));
        if (card.style) {
          card.style.left = left + "px";
          card.style.bottom = bottom + "px";
          card.style.top = "";
          card.style.right = "";
          var cr = typeof card.getBoundingClientRect === "function" ? card.getBoundingClientRect() : null;
          if (cr && cr.height > 0 && (tr.top - 8 - cr.height) < 8) {
            if (vh - tr.bottom - 8 >= cr.height) {
              card.style.top = Math.round(tr.bottom + 8) + "px";
              card.style.bottom = "";
            } else {
              card.style.top = "8px";
              card.style.bottom = "";
            }
          }
        }
      } catch (e) {}
    }

    function _findTooltipElsById(tipId) {
      var out = [];
      if (!tipId || !doc) return out;
      try {
        var byId = typeof doc.getElementById === "function" ? doc.getElementById(tipId) : null;
        if (byId) out.push(byId);
      } catch (e) {}
      try {
        var tips = doc.querySelectorAll ? doc.querySelectorAll('[role="tooltip"],.react-tooltip,.reactTooltipComponenttooltip') : [];
        for (var i = 0; i < tips.length; i += 1) {
          var el = tips[i];
          if (el && el.id === tipId && out.indexOf(el) === -1) out.push(el);
        }
      } catch (e) {}
      return out;
    }

    function _collectTriggerTooltipIds(trig) {
      var ids = [];
      if (!trig) return ids;
      var add = function (raw) {
        var s = String(raw || "").trim();
        if (s && ids.indexOf(s) === -1) ids.push(s);
      };
      var direct = trig.getAttribute && trig.getAttribute("data-tooltip-id");
      if (direct) {
        add(direct);
      } else {
        var childTip = trig.querySelector && trig.querySelector("[data-tooltip-id]");
        if (childTip) {
          add(childTip.getAttribute && childTip.getAttribute("data-tooltip-id"));
        } else if (trig.closest) {
          var wrap = trig.closest("[data-tooltip-id]");
          if (wrap && wrap !== doc.body && wrap !== doc.documentElement) {
            var btns = wrap.querySelectorAll ? wrap.querySelectorAll("button") : [];
            if (btns.length <= 1) add(wrap.getAttribute("data-tooltip-id"));
          }
        }
      }
      var desc = trig.getAttribute && trig.getAttribute("aria-describedby");
      if (desc) {
        var parts = String(desc).trim().split(/\s+/);
        for (var i = 0; i < parts.length; i += 1) {
          var tid = parts[i];
          if (!tid) continue;
          var els = _findTooltipElsById(tid);
          for (var j = 0; j < els.length; j += 1) {
            var el = els[j];
            var role = el && el.getAttribute && el.getAttribute("role");
            var cls = String((el && el.className) || "");
            if (role === "tooltip" || /tooltip/i.test(cls)) add(tid);
          }
        }
      }
      return ids;
    }

    function _restoreCardHiddenTooltips() {
      _hiddenCardTips.forEach(function (el) {
        try { el && el.removeAttribute && el.removeAttribute("data-ces-card-hide-tip"); } catch (e) {}
      });
      _hiddenCardTips.clear();
    }

    function _syncCardHiddenTooltips(trig) {
      var nextSet = new Set();
      if (activeCard && trig) {
        var ids = _collectTriggerTooltipIds(trig);
        for (var i = 0; i < ids.length; i += 1) {
          var els = _findTooltipElsById(ids[i]);
          for (var j = 0; j < els.length; j += 1) {
            var el = els[j];
            if (!el || el === trig || (el.contains && el.contains(trig))) continue;
            if (activeCard && (el === activeCard || (activeCard.contains && activeCard.contains(el)))) continue;
            nextSet.add(el);
          }
        }
      }
      _hiddenCardTips.forEach(function (prev) {
        if (!nextSet.has(prev)) {
          try { prev && prev.removeAttribute && prev.removeAttribute("data-ces-card-hide-tip"); } catch (e) {}
          _hiddenCardTips.delete(prev);
        }
      });
      nextSet.forEach(function (el) {
        try {
          if (el.getAttribute && el.getAttribute("data-ces-card-hide-tip") !== "1") {
            el.setAttribute("data-ces-card-hide-tip", "1");
          }
        } catch (e) {}
        _hiddenCardTips.add(el);
      });
    }

    function _closeEffortCard(closeOpts) {
      var restoreFocus = Boolean(closeOpts && closeOpts.restoreFocus);
      var prevTrig = cardTrigger;
      var ctrl = cardCtrl;
      var card = activeCard;
      cardCtrl = null;
      activeCard = null;
      cardTrigger = null;
      cardSetIsOpen = null;
      cardConvId = undefined;
      cardHref = "";
      _pointerDownInsideCard = false;
      if (ctrl && typeof ctrl.destroy === "function") {
        try { ctrl.destroy(); } catch (e) {}
      }
      _withMut(function () {
        _restoreCardHiddenTooltips();
        if (doc && doc.documentElement && doc.documentElement.removeAttribute) {
          try { doc.documentElement.removeAttribute("data-ces-card-open"); } catch (e) {}
        }
        if (prevTrig && prevTrig.removeAttribute) {
          try { prevTrig.removeAttribute("data-ces-card-open"); } catch (e) {}
        }
        if (card && card.parentNode) {
          try { card.parentNode.removeChild(card); } catch (e) {}
        }
      });
      if (restoreFocus) {
        _focusTriggerIfVisible(prevTrig);
      }
    }

    function _commitCardTier(targetKey, wantSweep) {
      var trig = cardTrigger;
      var fallbackSetter = cardSetIsOpen;
      if (!trig || !activeCard) return false;
      try {
        var ctx = _rdAgFiber(trig) || getLiveContext();
        var st = _resolveCardState(ctx, trig);
        if (!st) {
          _fallbackCardToHostMenu(trig, fallbackSetter);
          return false;
        }
        if (typeof ctx.setIsOpen === "function") {
          fallbackSetter = ctx.setIsOpen;
          cardSetIsOpen = ctx.setIsOpen;
        }
        if (st.trigLocked || st.isFixedOnly || st.isOrchNonTunable) return false;
        var targetOpt = st.avail.get(targetKey);
        if (!targetOpt || targetKey === st.curEff) return false;

        var keepHostOpen = _isPanelVisuallyOpen(findAntigravityPanel(doc));
        if (st.isOrch) {
          if (!_commitAgOpt(ctx, targetOpt, true, keepHostOpen, trig)) {
            _fallbackCardToHostMenu(trig, fallbackSetter);
            return false;
          }
          if (targetKey === "auto" && st.curEff && st.curEff !== "auto" && st.avail.has(st.curEff)) {
            _cardOrchLastManual.set(st.baseName, st.curEff);
          }
          var opP = parseModelLabel(targetOpt.label);
          if (opP) _recEff(_orchEffMap, opP.base, opP.effort);
          _orchPlanOvr = targetOpt;
          var postOrchCtx = _rdAgFiber(trig) || getLiveContext();
          var postOrch = postOrchCtx ? _resOrch(postOrchCtx) : null;
          if (postOrch && postOrch.opt && postOrch.opt.value === targetOpt.value) {
            _orchPlanOvr = null;
          }
          _withMut(function () {
            var np = resolveModelEffortProfile(ctx, _actOptOvr || ctx.selectedModel, _curEffMap(), targetOpt, doc, win);
            _syncAgDom(ctx, np);
            if (activePanel) _sySubs(activePanel, ctx, np);
            notifySeatListeners();
            _syP();
          });
        } else {
          if (!_commitAgOpt(ctx, targetOpt, false, keepHostOpen, trig)) {
            _fallbackCardToHostMenu(trig, fallbackSetter);
            return false;
          }
          if (targetKey === "auto" && st.curEff && st.curEff !== "auto" && st.avail.has(st.curEff)) {
            _cardLastManual.set(st.baseName, st.curEff);
          }
          var parsed = parseModelLabel(targetOpt.label);
          if (parsed) {
            _recEff(_effMap, parsed.base, parsed.effort);
            activeBaseOverride = parsed.base;
          }
          _actOptOvr = targetOpt;
          _lastHostLbl = (ctx.selectedModel && ctx.selectedModel.label) || "";
          _orchPlanOvr = null;
          var postCtx = _rdAgFiber(trig) || getLiveContext();
          var postLbl = (postCtx && postCtx.selectedModel && postCtx.selectedModel.label) || "";
          if (postLbl === targetOpt.label) {
            activeBaseOverride = null;
            _actOptOvr = null;
            _lastHostLbl = postLbl;
          }
          _withMut(function () {
            _syncAgDom(ctx, resolveModelEffortProfile(ctx, targetOpt, _curEffMap(), null, doc, win));
            notifySeatListeners();
            _syP();
          });
        }

        if (cardCtrl && typeof cardCtrl.render === "function") {
          cardCtrl.render(Boolean(wantSweep && targetKey !== "auto"), true);
        }
        return true;
      } catch (err) {
        _fallbackCardToHostMenu(trig, fallbackSetter);
        return false;
      }
    }

    function _pickAutoExitTier(st) {
      var memMap = st.isOrch ? _cardOrchLastManual : _cardLastManual;
      var rem = memMap.get(st.baseName);
      if (rem && rem !== "auto" && st.avail.has(rem)) return rem;
      if (st.defaultEffort && st.defaultEffort !== "auto" && st.avail.has(st.defaultEffort)) return st.defaultEffort;
      if (!st.trackTiers.length) return "";
      var best = st.trackTiers[0], bestDist = Infinity;
      var medIdx = AG_EFFORT_ORDER.indexOf("medium");
      for (var i = st.trackTiers.length - 1; i >= 0; i -= 1) {
        var k = st.trackTiers[i];
        var d = Math.abs(AG_EFFORT_ORDER.indexOf(k) - medIdx);
        if (d < bestDist) {
          bestDist = d;
          best = k;
        }
      }
      return best;
    }

    function _openEffortCard(trig, openOpts) {
      if (!trig || trig.isConnected === false || _isSubTrigger(trig)) return false;
      var cachedSetIsOpen = (openOpts && typeof openOpts.fallbackSetter === "function") ? openOpts.fallbackSetter : null;
      try {
        var ctx = _rdAgFiber(trig);
        if (ctx && typeof ctx.setIsOpen === "function") cachedSetIsOpen = ctx.setIsOpen;
        var initSt = _resolveCardState(ctx, trig);
        if (!initSt) {
          if (openOpts && openOpts.fallbackOnInvalid && cachedSetIsOpen) {
            _fallbackCardToHostMenu(trig, cachedSetIsOpen);
          }
          return false;
        }
        _cancelPendingReopen();
        _clearBlurFocusRestore();
        if (activeCard) _closeEffortCard({ restoreFocus: false });

        var _sa = function (el, k, v) {
          if (el && typeof el.setAttribute === "function" && el.getAttribute(k) !== v) el.setAttribute(k, v);
        };
        var _ra = function (el, k) {
          if (el && typeof el.removeAttribute === "function" && (!el.hasAttribute || el.hasAttribute(k))) el.removeAttribute(k);
        };
        var _mk = function (tag, cls, part, parent) {
          var el = doc.createElement(tag);
          if (cls) el.className = cls;
          if (part) el.setAttribute("data-ces-part", part);
          el.setAttribute("data-ag-owned", "1");
          markNoTranslate(el);
          if (parent) parent.appendChild(el);
          return el;
        };

        var card = _mk("div", "ces-eff-card", "effort-card");
        card.setAttribute("role", "dialog");
        card.setAttribute("data-testid", "prism-effort-card");

        var topRow = _mk("div", "ces-eff-top", "card-top", card);

        var btnAuto = _mk("button", "ces-eff-icon-btn", "card-auto", topRow);
        btnAuto.type = "button";
        btnAuto.setAttribute("aria-pressed", "false");
        btnAuto.appendChild(_mkSvgIcon(doc, ["M9 1.8L3.6 9h4l-1 5.2L12.4 7h-4l.6-5.2z"], "1.5"));

        var titleBox = _mk("div", "ces-eff-title", "card-title", topRow);
        var lvEl = _mk("span", "ces-eff-lv", "card-level", titleBox);
        var modelBtn = _mk("button", "ces-eff-model-link", "card-model-link", titleBox);
        modelBtn.type = "button";
        var modelNameEl = _mk("span", "", "card-model-name", modelBtn);
        modelBtn.appendChild(_mkSvgIcon(doc, ["M6 3.5L10.5 8 6 12.5"], "1.8", "round"));

        var btnReset = _mk("button", "ces-eff-icon-btn", "card-reset", topRow);
        btnReset.type = "button";
        btnReset.appendChild(_mkSvgIcon(doc, ["M3 8a5 5 0 1 0 1.6-3.7", "M3 2.5v2.8h2.8"], "1.5", "round"));

        var trackEl = _mk("div", "ces-root ces-seg-group", "seg-group", card);
        trackEl.setAttribute("role", "radiogroup");
        trackEl.setAttribute("data-ces-dynamic", "1");
        trackEl.setAttribute("tabindex", "-1");

        var thumbEl = _mk("span", "ces-seg-thumb", "seg-thumb", trackEl);
        thumbEl.setAttribute("aria-hidden", "true");

        var hintEl = _mk("div", "ces-eff-hint", "card-hint", card);
        hintEl.hidden = true;

        var destroyed = false;
        var segButtons = [];
        var segBtnListeners = [];
        var lastTierSig = "";
        var latestState = initSt;
        var sweepFlip = false;
        var activeSweepName = "";
        var hasRenderedOnce = false;
        var lastRenderedEff = "";
        var lastRenderedModelKey = "";
        var drag = null;
        var dragWinBound = false;
        var justDragged = false;
        var justDraggedTimer = null;
        var lastDragUpX = 0;

        function _isReducedMotion() {
          try {
            return Boolean(win && typeof win.matchMedia === "function" && win.matchMedia("(prefers-reduced-motion: reduce)").matches);
          } catch (e) {
            return false;
          }
        }

        function _isHiddenNode(el) {
          if (!el) return false;
          if (el.hidden === true) return true;
          if (el.style && (el.style.display === "none" || el.style.visibility === "hidden")) return true;
          if (el.closest && el.closest("[hidden],.hidden")) return true;
          return false;
        }

        function clearSweep() {
          activeSweepName = "";
          if (thumbEl.classList && thumbEl.classList.remove) thumbEl.classList.remove("is-sweeping");
          _ra(thumbEl, "data-ces-sweep");
        }

        function triggerSweep() {
          if (destroyed || thumbEl.hidden || _isReducedMotion() || _isHiddenNode(card)) return;
          sweepFlip = !sweepFlip;
          activeSweepName = sweepFlip ? "ces-seg-sweep" : "ces-seg-sweep-b";
          _sa(thumbEl, "data-ces-sweep", sweepFlip ? "a" : "b");
          if (thumbEl.classList && thumbEl.classList.add) thumbEl.classList.add("is-sweeping");
        }

        function onThumbAnimEnd(ev) {
          if (ev) {
            if (ev.target && ev.target !== thumbEl) return;
            var pe = ev.pseudoElement;
            if (pe && pe !== "::after" && pe !== ":after") return;
            var name = ev.animationName;
            if (name) {
              if (name !== "ces-seg-sweep" && name !== "ces-seg-sweep-b") return;
              if (activeSweepName && name !== activeSweepName) return;
            }
          }
          clearSweep();
        }
        thumbEl.addEventListener("animationend", onThumbAnimEnd);
        thumbEl.addEventListener("animationcancel", onThumbAnimEnd);

        function clearSegButtons() {
          for (var i = 0; i < segButtons.length; i += 1) {
            segButtons[i].removeEventListener("click", segBtnListeners[i]);
            if (segButtons[i].parentNode === trackEl) trackEl.removeChild(segButtons[i]);
          }
          segButtons = [];
          segBtnListeners = [];
        }

        function segFrac(clientX) {
          var tiers = latestState ? latestState.trackTiers : [];
          var n = tiers.length;
          if (n <= 1) return 0;
          var r = typeof trackEl.getBoundingClientRect === "function" ? trackEl.getBoundingClientRect() : null;
          if (!r || !r.width || r.width <= 4) return 0;
          var w = (r.width - 4 - (n - 1) * 2) / n;
          if (w <= 0) return 0;
          return Math.max(0, Math.min(n - 1, (clientX - r.left - 2 - w / 2) / (w + 2)));
        }

        function rebuildButtonsIfNeeded(st, strings) {
          var isSingleDisabled = st.isFixedOnly || st.isOrchNonTunable || st.trackTiers.length === 0;
          var sig = isSingleDisabled ? ("__locked__:" + (st.isOrchAutoOnly ? "auto" : "fixed")) : st.trackTiers.join(",");
          if (sig === lastTierSig) return;
          lastTierSig = sig;
          clearSegButtons();
          if (isSingleDisabled) {
            var lb = _mk("button", "ces-seg-btn", "seg-btn", trackEl);
            lb.type = "button";
            lb.setAttribute("role", "radio");
            lb.setAttribute("data-ces-tier", st.isOrchAutoOnly ? "auto" : "fixed");
            lb.textContent = st.isOrchAutoOnly ? strings.auto : strings.fixed;
            var noop = function (ev) { if (ev) { ev.stopPropagation(); ev.preventDefault(); } };
            lb.addEventListener("click", noop);
            segButtons.push(lb);
            segBtnListeners.push(noop);
            return;
          }
          for (var i = 0; i < st.trackTiers.length; i += 1) {
            (function (tierKey) {
              var b = _mk("button", "ces-seg-btn", "seg-btn", trackEl);
              b.type = "button";
              b.setAttribute("role", "radio");
              b.setAttribute("data-ces-tier", tierKey);
              b.setAttribute("data-target-effort", tierKey);
              var onClick = function (ev) {
                if (ev) {
                  ev.stopPropagation();
                  ev.preventDefault();
                  if (justDragged && (ev.isTrusted === true || (typeof ev.clientX === "number" && Math.abs(ev.clientX - lastDragUpX) < 4))) {
                    justDragged = false;
                    return;
                  }
                }
                _commitCardTier(tierKey, true);
              };
              b.addEventListener("click", onClick);
              segButtons.push(b);
              segBtnListeners.push(onClick);
            })(st.trackTiers[i]);
          }
        }

        function renderCard(wantSweep, fromUserCommit, throwOnError) {
          if (destroyed) return;
          try {
            var liveCtx = _rdAgFiber(trig) || getLiveContext();
            var st = _resolveCardState(liveCtx, trig);
            if (!st) {
              if (throwOnError) throw new Error("effort-card-invalid-state");
              _fallbackCardToHostMenu(trig, cachedSetIsOpen);
              return;
            }
            if (typeof liveCtx.setIsOpen === "function") {
              cachedSetIsOpen = liveCtx.setIsOpen;
              cardSetIsOpen = liveCtx.setIsOpen;
            }
            latestState = st;
            var strings = resolveEffortStrings(doc, win);
            var modelKey = (st.isOrch ? "orch:" : "model:") + String(st.baseName || "");
            var hostChanged = hasRenderedOnce && (st.curEff !== lastRenderedEff || modelKey !== lastRenderedModelKey);
            if (!fromUserCommit && (hostChanged || _isHiddenNode(card))) {
              clearSweep();
            }
            lastRenderedEff = st.curEff;
            lastRenderedModelKey = modelKey;
            hasRenderedOnce = true;
            var hasThumb = st.activeTrackIdx >= 0 && !st.isFixedOnly && !st.isOrchNonTunable && !st.isAuto;

            _withMut(function () {
              _sa(card, "aria-label", strings.cardTitle);
              _sa(trackEl, "aria-label", strings.cardTitle);
              var lockedTrack = Boolean(st.isLocked || st.isFixedOnly || st.isOrchNonTunable || st.trackTiers.length === 0);
              _sa(trackEl, "aria-disabled", lockedTrack ? "true" : "false");
              _sa(trackEl, "data-ces-locked", lockedTrack ? "true" : "false");
              _sa(trackEl, "data-ces-active-tier", st.activeTrackIdx >= 0 ? st.trackTiers[st.activeTrackIdx] : "");

              var titleText = st.isFixedOnly
                ? strings.fixed
                : st.isOrchAutoOnly
                  ? strings.auto
                  : _cardEffortLabel(st.curEff, strings, st.curRawLabel);
              var titleKey = st.isFixedOnly ? "fixed" : st.isOrchAutoOnly ? "auto" : (st.curEff || _normEffTxt(titleText) || String(titleText).trim().toLowerCase());
              var hadLv = typeof lvEl.__cesLastLabel === "string";
              var langChanged = Boolean(strings.lang && typeof lvEl.__cesLastLang === "string" && lvEl.__cesLastLang !== strings.lang);
              var curLvTxt = lvEl.textContent || "";
              var keyChanged = Boolean(lvEl.__cesLastKey && titleKey && lvEl.__cesLastKey !== titleKey);
              var lvChanged = langChanged || keyChanged || (Boolean(titleText) && !(hadLv && (_sameEffTxt(lvEl.__cesLastLabel, titleText) || (lvEl.__cesLastKey && titleKey && lvEl.__cesLastKey === titleKey))));
              var curLvKey = _normEffTxt(curLvTxt);
              if (lvChanged || (titleText && (!curLvTxt.trim() || (curLvKey && !_sameEffTxt(curLvTxt, titleText))))) {
                lvEl.__cesLastLabel = titleText;
                lvEl.__cesLastKey = titleKey;
                if (strings.lang) lvEl.__cesLastLang = strings.lang;
                if ((langChanged || keyChanged) ? curLvTxt !== titleText : !_sameEffTxt(curLvTxt, titleText)) lvEl.textContent = titleText;
              }
              if (st.isFixedOnly || (st.isOrchNonTunable && !st.isOrchAutoOnly)) _sa(lvEl, "data-fixed", "true");
              else _ra(lvEl, "data-fixed");

              if (modelNameEl.textContent !== st.modelDisplay) modelNameEl.textContent = st.modelDisplay;

              var canAuto = Boolean(st.supportsAuto && !st.trigLocked && !st.isFixedOnly && !st.isOrchNonTunable);
              btnAuto.disabled = !canAuto;
              if (!canAuto) _sa(btnAuto, "disabled", "");
              else _ra(btnAuto, "disabled");
              _sa(btnAuto, "aria-pressed", st.isAuto ? "true" : "false");
              var autoTip = st.supportsAuto ? strings.autoTooltip : strings.autoUnsupported;
              _sa(btnAuto, "title", autoTip);
              _sa(btnAuto, "aria-label", autoTip);

              var canReset = Boolean(!st.trigLocked && !st.isFixedOnly && !st.isOrchNonTunable && st.defaultEffort && st.avail.has(st.defaultEffort) && st.defaultEffort !== st.curEff);
              btnReset.disabled = !canReset;
              if (!canReset) _sa(btnReset, "disabled", "");
              else _ra(btnReset, "disabled");
              _sa(btnReset, "title", strings.resetDefault);
              _sa(btnReset, "aria-label", strings.resetDefault);

              rebuildButtonsIfNeeded(st, strings);
              var n = Math.max(1, segButtons.length);
              if (trackEl.style && typeof trackEl.style.setProperty === "function") {
                trackEl.style.setProperty("--ces-seg-n", String(n));
              }

              if (hasThumb) {
                thumbEl.hidden = false;
                _ra(thumbEl, "hidden");
                _ra(thumbEl, "data-hidden");
                var idxStr = String(st.activeTrackIdx);
                var singleTierLv = st.trackTiers.length === 1 ? (SLOT_LEVEL_V[st.trackTiers[0]] || "0.5") : "1";
                var lvStr = st.trackTiers.length > 1
                  ? String(Number((st.activeTrackIdx / (st.trackTiers.length - 1)).toFixed(2)))
                  : singleTierLv;
                if (trackEl.style && typeof trackEl.style.setProperty === "function") {
                  if (typeof trackEl.style.getPropertyValue !== "function" || trackEl.style.getPropertyValue("--ces-seg-i") !== idxStr) {
                    trackEl.style.setProperty("--ces-seg-i", idxStr);
                  }
                  if (typeof trackEl.style.getPropertyValue !== "function" || trackEl.style.getPropertyValue("--lv") !== lvStr) {
                    trackEl.style.setProperty("--lv", lvStr);
                  }
                }
              } else {
                thumbEl.hidden = true;
                _sa(thumbEl, "hidden", "");
                _sa(thumbEl, "data-hidden", "true");
                clearSweep();
                if (trackEl.style && typeof trackEl.style.removeProperty === "function") {
                  trackEl.style.removeProperty("--ces-seg-i");
                  trackEl.style.removeProperty("--lv");
                }
              }

              for (var bi = 0; bi < segButtons.length; bi += 1) {
                var sb = segButtons[bi];
                var tk = st.trackTiers[bi] || "";
                var lbl = tk ? _cardEffortLabel(tk, strings) : (st.isOrchAutoOnly ? strings.auto : strings.fixed);
                if (sb.textContent !== lbl) sb.textContent = lbl;
                var isAct = hasThumb && bi === st.activeTrackIdx;
                var isDis = Boolean(lockedTrack);
                sb.disabled = isDis;
                if (isDis) _sa(sb, "disabled", "");
                else _ra(sb, "disabled");
                _sa(sb, "aria-disabled", isDis ? "true" : "false");
                _sa(sb, "aria-checked", isAct ? "true" : "false");
                _sa(sb, "data-active", isAct ? "true" : "false");
                var isTabStop = !isDis && (hasThumb ? isAct : bi === 0);
                _sa(sb, "tabindex", isTabStop ? "0" : "-1");
                if (sb.classList) {
                  if (typeof sb.classList.toggle === "function") {
                    sb.classList.toggle("is-active", isAct);
                    sb.classList.toggle("is-disabled", isDis);
                  } else {
                    if (isAct) sb.classList.add && sb.classList.add("is-active");
                    else sb.classList.remove && sb.classList.remove("is-active");
                    if (isDis) sb.classList.add && sb.classList.add("is-disabled");
                    else sb.classList.remove && sb.classList.remove("is-disabled");
                  }
                }
              }

              var hintText = st.isFixedOnly || (st.isOrchNonTunable && !st.isOrchAutoOnly)
                ? strings.hintFixed
                : st.isAuto
                  ? strings.hintAuto
                  : "";
              if (hintEl.textContent !== hintText) hintEl.textContent = hintText;
              hintEl.hidden = !hintText;
              if (!hintText) _sa(hintEl, "hidden", "");
              else _ra(hintEl, "hidden");
            });

            if (wantSweep && hasThumb) triggerSweep();
          } catch (err) {
            if (throwOnError) throw err;
            _fallbackCardToHostMenu(trig, cachedSetIsOpen);
          }
        }

        function onAutoClick(ev) {
          if (ev) { ev.stopPropagation(); ev.preventDefault(); }
          try {
            var st = latestState;
            if (!st || !st.supportsAuto || st.trigLocked || st.isFixedOnly || st.isOrchNonTunable) return;
            if (st.isAuto) {
              var backTier = _pickAutoExitTier(st);
              if (backTier) _commitCardTier(backTier, true);
              else _fallbackCardToHostMenu(trig, cachedSetIsOpen);
            } else {
              _commitCardTier("auto", false);
            }
          } catch (err) {
            _fallbackCardToHostMenu(trig, cachedSetIsOpen);
          }
        }

        function onResetClick(ev) {
          if (ev) { ev.stopPropagation(); ev.preventDefault(); }
          try {
            var st = latestState;
            if (!st || st.trigLocked || st.isFixedOnly || st.isOrchNonTunable || !st.defaultEffort || st.defaultEffort === st.curEff) return;
            _commitCardTier(st.defaultEffort, st.defaultEffort !== "auto");
          } catch (err) {
            _fallbackCardToHostMenu(trig, cachedSetIsOpen);
          }
        }

        function onModelLinkClick(ev) {
          if (ev) { ev.stopPropagation(); ev.preventDefault(); }
          _openHostModelMenu(trig, cachedSetIsOpen);
        }

        function onTrackClick(ev) {
          if (!ev) return;
          ev.stopPropagation();
          if (justDragged && (ev.isTrusted === true || (typeof ev.clientX === "number" && Math.abs(ev.clientX - lastDragUpX) < 4))) {
            justDragged = false;
            return;
          }
          if (ev.target && ev.target.closest && ev.target.closest(".ces-seg-btn")) return;
          try {
            var st = latestState;
            if (!st || st.isLocked || st.isFixedOnly || st.isOrchNonTunable || !st.trackTiers.length) return;
            var idx = Math.round(segFrac(ev.clientX || 0));
            var tk = st.trackTiers[Math.max(0, Math.min(st.trackTiers.length - 1, idx))];
            if (tk) _commitCardTier(tk, true);
          } catch (err) {
            _fallbackCardToHostMenu(trig, cachedSetIsOpen);
          }
        }

        function _dragTarget() {
          return (win && typeof win.addEventListener === "function") ? win : trackEl;
        }

        function _unbindDragListeners() {
          if (!dragWinBound) return;
          dragWinBound = false;
          var dt = _dragTarget();
          if (dt && typeof dt.removeEventListener === "function") {
            dt.removeEventListener("pointermove", onTrackPointerMove, true);
            dt.removeEventListener("pointerup", onTrackPointerUp, true);
            dt.removeEventListener("pointercancel", onTrackPointerCancel, true);
          }
        }

        function _bindDragListeners() {
          if (dragWinBound) return;
          var dt = _dragTarget();
          if (dt && typeof dt.addEventListener === "function") {
            dragWinBound = true;
            dt.addEventListener("pointermove", onTrackPointerMove, true);
            dt.addEventListener("pointerup", onTrackPointerUp, true);
            dt.addEventListener("pointercancel", onTrackPointerCancel, true);
          }
        }

        function onTrackPointerDown(ev) {
          if (!ev) return;
          ev.stopPropagation();
          if (ev.button != null && ev.button !== 0) return;
          justDragged = false;
          if (justDraggedTimer) { clearTimeout(justDraggedTimer); justDraggedTimer = null; }
          var st = latestState;
          if (!st || st.isLocked || st.isFixedOnly || st.isOrchNonTunable || st.trackTiers.length < 2) return;
          var pid = ev.pointerId != null ? ev.pointerId : 1;
          var captured = false;
          if (typeof trackEl.setPointerCapture === "function" && ev.pointerId != null) {
            try { trackEl.setPointerCapture(ev.pointerId); captured = true; } catch (e) {}
          }
          drag = { id: pid, x0: ev.clientX || 0, y0: ev.clientY || 0, moved: false, captured: captured };
          _bindDragListeners();
        }

        function onTrackPointerMove(ev) {
          if (!drag || !ev) return;
          var pid = ev.pointerId != null ? ev.pointerId : 1;
          if (drag.id !== pid) return;
          var st = latestState;
          if (!st || st.trackTiers.length < 2) return;
          var cx = ev.clientX || 0;
          var cy = ev.clientY || 0;
          if (!drag.moved && Math.abs(cx - drag.x0) < 4 && Math.abs(cy - drag.y0) < 4) return;
          try {
            if (!drag.moved) {
              drag.moved = true;
              if (trackEl.classList && trackEl.classList.add) trackEl.classList.add("is-dragging");
              thumbEl.hidden = false;
              _ra(thumbEl, "hidden");
              _ra(thumbEl, "data-hidden");
            }
            var f = segFrac(cx);
            var snappedIdx = Math.round(f);
            var n = st.trackTiers.length;
            var lvNum = n > 1 ? Number((snappedIdx / (n - 1)).toFixed(2)) : 1;
            if (trackEl.style && typeof trackEl.style.setProperty === "function") {
              trackEl.style.setProperty("--ces-seg-i", f.toFixed(3));
              trackEl.style.setProperty("--lv", String(lvNum));
            }
            var strings = resolveEffortStrings(doc, win);
            var previewTier = st.trackTiers[Math.max(0, Math.min(n - 1, snappedIdx))];
            var previewLbl = _cardEffortLabel(previewTier, strings);
            lvEl.__cesLastLabel = previewLbl;
            lvEl.__cesLastKey = previewTier;
            if (lvEl.textContent !== previewLbl) lvEl.textContent = previewLbl;
          } catch (err) {
            drag = null;
            _unbindDragListeners();
            _fallbackCardToHostMenu(trig, cachedSetIsOpen);
          }
        }

        function onTrackPointerUp(ev) {
          if (!drag || !ev) return;
          var pid = ev.pointerId != null ? ev.pointerId : 1;
          if (drag.id !== pid) return;
          var d = drag;
          drag = null;
          _unbindDragListeners();
          if (trackEl.classList && trackEl.classList.remove) trackEl.classList.remove("is-dragging");
          if (d.captured && typeof trackEl.releasePointerCapture === "function" && ev.pointerId != null) {
            try { trackEl.releasePointerCapture(ev.pointerId); } catch (e) {}
          }
          if (!d.moved) return;
          try {
            var st = latestState;
            if (!st || !st.trackTiers.length) return;
            var cx = ev.clientX || 0;
            var snappedIdx = Math.max(0, Math.min(st.trackTiers.length - 1, Math.round(segFrac(cx))));
            var tk = st.trackTiers[snappedIdx];
            justDragged = true;
            lastDragUpX = cx;
            if (justDraggedTimer) clearTimeout(justDraggedTimer);
            justDraggedTimer = setTimeout(function () { justDragged = false; justDraggedTimer = null; }, 50);
            if (tk && tk !== st.curEff) {
              _commitCardTier(tk, true);
            } else {
              renderCard(false, false);
            }
          } catch (err) {
            _fallbackCardToHostMenu(trig, cachedSetIsOpen);
          }
        }

        function onTrackPointerCancel(ev) {
          if (!drag) return;
          if (ev && ev.pointerId != null && drag.id !== ev.pointerId) return;
          var d = drag;
          drag = null;
          _unbindDragListeners();
          if (trackEl.classList && trackEl.classList.remove) trackEl.classList.remove("is-dragging");
          if (d.captured && typeof trackEl.releasePointerCapture === "function") {
            try { trackEl.releasePointerCapture(d.id); } catch (e) {}
          }
          renderCard(false, false);
        }

        function onTrackKeyDown(ev) {
          if (destroyed || !ev) return;
          var st = latestState;
          if (!st || st.isLocked || st.isFixedOnly || st.isOrchNonTunable || !st.trackTiers.length) return;
          var key = ev.key;
          var enabled = [];
          var curPos = -1;
          for (var i = 0; i < segButtons.length; i += 1) {
            var sb = segButtons[i];
            if (!sb.disabled && sb.getAttribute("aria-disabled") !== "true" && st.trackTiers[i]) {
              if (i === st.activeTrackIdx) curPos = enabled.length;
              enabled.push({ idx: i, tier: st.trackTiers[i] });
            }
          }
          if (!enabled.length) return;
          var nextEntry = null;
          if (key === "ArrowLeft" || key === "ArrowDown") {
            nextEntry = enabled[curPos > 0 ? curPos - 1 : 0];
          } else if (key === "ArrowRight" || key === "ArrowUp") {
            nextEntry = enabled[curPos < 0 ? 0 : (curPos < enabled.length - 1 ? curPos + 1 : enabled.length - 1)];
          } else if (key === "Home") {
            nextEntry = enabled[0];
          } else if (key === "End") {
            nextEntry = enabled[enabled.length - 1];
          } else {
            return;
          }
          ev.stopPropagation();
          if (typeof ev.preventDefault === "function") ev.preventDefault();
          _commitCardTier(nextEntry.tier, true);
          var nextBtn = segButtons[nextEntry.idx];
          if (nextBtn && typeof nextBtn.focus === "function") {
            try { nextBtn.focus({ preventScroll: true }); } catch (e) { try { nextBtn.focus(); } catch (e2) {} }
          }
        }

        function onWinBlur() {
          var prevTrig = cardTrigger;
          var hadCardFocus = card.contains(doc.activeElement);
          _closeEffortCard({ restoreFocus: false });
          if (prevTrig && hadCardFocus) _armBlurFocusRestore(prevTrig);
        }
        function onWinResize() { _positionCard(card, trig); }
        function onNav() {
          _cancelPendingReopen();
          _clearBlurFocusRestore();
          _closeEffortCard({ restoreFocus: false });
          if (!_isPanelVisuallyOpen(findAntigravityPanel(doc))) {
            _focusTriggerIfVisible(_resolveCurTrigger());
          }
        }
        function onVisChange() { if (doc && doc.hidden) _closeEffortCard({ restoreFocus: false }); }

        btnAuto.addEventListener("click", onAutoClick);
        btnReset.addEventListener("click", onResetClick);
        modelBtn.addEventListener("click", onModelLinkClick);
        trackEl.addEventListener("click", onTrackClick);
        trackEl.addEventListener("pointerdown", onTrackPointerDown);
        trackEl.addEventListener("keydown", onTrackKeyDown);
        win && win.addEventListener && win.addEventListener("blur", onWinBlur);
        win && win.addEventListener && win.addEventListener("resize", onWinResize, { passive: true });
        win && win.addEventListener && win.addEventListener("popstate", onNav);
        win && win.addEventListener && win.addEventListener("hashchange", onNav);
        doc && doc.addEventListener && doc.addEventListener("visibilitychange", onVisChange);

        activeCard = card;
        cardTrigger = trig;
        cardSetIsOpen = cachedSetIsOpen;
        cardConvId = ctx && ctx.conversationId;
        cardHref = (win && win.location && win.location.href) || "";
        cardCtrl = {
          render: renderCard,
          position: function () { _positionCard(card, trig); },
          clearSweep: clearSweep,
          destroy: function () {
            destroyed = true;
            drag = null;
            _unbindDragListeners();
            if (justDraggedTimer) { clearTimeout(justDraggedTimer); justDraggedTimer = null; }
            delete lvEl.__cesLastLabel;
            delete lvEl.__cesLastKey;
            delete lvEl.__cesLastLang;
            clearSweep();
            clearSegButtons();
            thumbEl.removeEventListener("animationend", onThumbAnimEnd);
            thumbEl.removeEventListener("animationcancel", onThumbAnimEnd);
            btnAuto.removeEventListener("click", onAutoClick);
            btnReset.removeEventListener("click", onResetClick);
            modelBtn.removeEventListener("click", onModelLinkClick);
            trackEl.removeEventListener("click", onTrackClick);
            trackEl.removeEventListener("pointerdown", onTrackPointerDown);
            trackEl.removeEventListener("keydown", onTrackKeyDown);
            win && win.removeEventListener && win.removeEventListener("blur", onWinBlur);
            win && win.removeEventListener && win.removeEventListener("resize", onWinResize, { passive: true });
            win && win.removeEventListener && win.removeEventListener("popstate", onNav);
            win && win.removeEventListener && win.removeEventListener("hashchange", onNav);
            doc && doc.removeEventListener && doc.removeEventListener("visibilitychange", onVisChange);
          }
        };

        // Pre-compute layout vars and labels before DOM insertion (frame-1 snap, 0 sweep; single fallback on throw)
        renderCard(false, false, true);
        if (destroyed) return false;
        _withMut(function () {
          doc.body.appendChild(card);
          if (doc.documentElement) _sa(doc.documentElement, "data-ces-card-open", "1");
          _sa(trig, "data-ces-card-open", "1");
          _syncCardHiddenTooltips(trig);
          _positionCard(card, trig);
        });
        if (openOpts && openOpts.focusInitial) {
          var initFocus = null;
          for (var fi = 0; fi < segButtons.length; fi += 1) {
            if (!segButtons[fi].disabled && segButtons[fi].getAttribute("tabindex") === "0") {
              initFocus = segButtons[fi];
              break;
            }
          }
          if (!initFocus) initFocus = modelBtn;
          if (initFocus && typeof initFocus.focus === "function") {
            try { initFocus.focus({ preventScroll: true }); } catch (e) { try { initFocus.focus(); } catch (e2) {} }
          }
        }
        return true;
      } catch (err) {
        _fallbackCardToHostMenu(trig, cachedSetIsOpen);
        return false;
      }
    }

    function _clearOutsideFocus() {
      _outsideFocusTrig = null;
      if (_outsideFocusTimer) { clearTimeout(_outsideFocusTimer); _outsideFocusTimer = null; }
      var target = _winDelegTarget || ((win && typeof win.removeEventListener === "function") ? win : doc);
      if (_outsideFocusListener && target && target.removeEventListener) {
        target.removeEventListener("click", _outsideFocusListener, true);
      }
      _outsideFocusListener = null;
    }

    function _cancelReopenOutside(target) {
      if (!_pendingReopen || _pendingReopen.trig.contains(target)) return;
      if (!activeCard || !activeCard.contains(target)) _cancelPendingReopen();
    }

    function _onWinFocusIn(ev) {
      if (ev.target !== doc.body && ev.target !== doc.documentElement) _cancelReopenOutside(ev.target);
    }

    function _isFocusableTarget(t) {
      var el = t && t.nodeType === 3 ? t.parentElement : t;
      if (!el || typeof el.closest !== "function") return false;
      var hit = el.closest('input,textarea,select,button,a[href],[contenteditable="true"],[contenteditable=""],[tabindex]:not([tabindex="-1"])');
      if (!hit) return false;
      if (hit.disabled === true || (hit.hasAttribute && hit.hasAttribute("disabled")) || (hit.getAttribute && hit.getAttribute("aria-disabled") === "true")) return false;
      return true;
    }

    function _armOutsideFocusRestore(prevTrig) {
      _clearOutsideFocus();
      var target = _winDelegTarget || ((win && typeof win.addEventListener === "function") ? win : doc);
      if (!prevTrig || !target || !target.addEventListener) return;
      _outsideFocusTrig = prevTrig;
      _outsideFocusListener = function (ev) {
        var restoreT = _outsideFocusTrig;
        _clearOutsideFocus();
        var t = ev && ev.target;
        var actEl = doc && doc.activeElement;
        var focusedOther = Boolean(actEl && actEl !== doc.body && actEl !== doc.documentElement && actEl !== restoreT && _isFocusableTarget(actEl));
        if (!activeCard && !_isPanelVisuallyOpen(findAntigravityPanel(doc)) && !focusedOther && !_isFocusableTarget(t)) {
          _focusTriggerIfVisible(restoreT);
        }
      };
      target.addEventListener("click", _outsideFocusListener, true);
      _outsideFocusTimer = setTimeout(_clearOutsideFocus, 400);
    }

    function _triggerCardGate(trig) {
      if (!_isTrigVisible(trig) || _isSubTrigger(trig) || _isTrigLocked(doc, trig)
          || !isHostMenuClosed(findAntigravityPanel(doc))) return null;
      try {
        var ctx = _rdAgFiber(trig);
        return _resolveCardState(ctx, trig) ? ctx.setIsOpen : null;
      } catch (e) {
        return null;
      }
    }

    function _triggerCardSwitch(ev, trig, setter, focusInitial) {
      _swallowEv(ev);
      _cancelPendingReopen();
      _clearBlurFocusRestore();
      if (activeCard && cardTrigger === trig) {
        _closeEffortCard({ restoreFocus: true });
      } else {
        _openEffortCard(trig, { focusInitial: focusInitial, fallbackOnInvalid: true, fallbackSetter: setter });
      }
    }

    function _isPlainTriggerEvent(ev) {
      return (ev.button == null || ev.button === 0) && !ev.metaKey && !ev.ctrlKey && !ev.altKey;
    }

    function _onWinTriggerDown(ev) {
      if (_nativeTriggerEvents.has(ev) || (ev.button != null && ev.button !== 0)) return;
      var target = ev.target;
      var trig = _matchMainTrigger(target);
      var isPointer = ev.type === "pointerdown";
      if (isPointer) {
        // A new down supersedes a completed press that produced no click.
        _triggerPointers.forEach(function (press, id) {
          if (press.released) _triggerPointers.delete(id);
        });
        _triggerPointers.delete(ev.pointerId);
        if (ev.isPrimary !== false) _compatTriggerPointer = null;
      } else if (_compatTriggerPointer && (!_compatTriggerPointer.released
          || (_compatTriggerPointer.pointerType !== "mouse" && _compatTriggerPointer.trig === trig))) {
        if (_compatTriggerPointer.owned) _swallowEv(ev);
        return;
      } else {
        _compatTriggerPointer = null;
      }

      _cancelReopenOutside(target);
      _pointerDownInsideCard = Boolean(activeCard && activeCard.contains(target));
      if (trig) {
        var setter = _isPlainTriggerEvent(ev) && _triggerCardGate(trig);
        var press = { trig: trig, owned: Boolean(setter), pointerType: ev.pointerType, pointerId: ev.pointerId };
        if (isPointer) _triggerPointers.set(ev.pointerId, press);
        if (!isPointer || ev.isPrimary !== false) _compatTriggerPointer = press;
        if (setter) _triggerCardSwitch(ev, trig, setter, false);
        else if (activeCard && cardTrigger !== trig) _closeEffortCard({ restoreFocus: false });
      } else if (activeCard && !_pointerDownInsideCard) {
        var hitFocusable = _isFocusableTarget(target);
        var prevTrig = cardTrigger;
        _closeEffortCard({ restoreFocus: !hitFocusable });
        if (!hitFocusable && prevTrig) _armOutsideFocusRestore(prevTrig);
      }
    }

    function _forgetTriggerPointer(press) {
      if (_triggerPointers.get(press.pointerId) === press) _triggerPointers.delete(press.pointerId);
      if (_compatTriggerPointer === press) _compatTriggerPointer = null;
    }

    function _onWinTriggerRelease(ev) {
      if (_nativeTriggerEvents.has(ev) || (ev.type !== "pointercancel" && ev.button != null && ev.button !== 0)) return;
      var press = ev.type === "mouseup" ? _compatTriggerPointer : _triggerPointers.get(ev.pointerId);
      if (!press) return;
      if (press.owned) _swallowEv(ev);
      if (ev.type === "pointercancel") _forgetTriggerPointer(press);
      else press.released = true;
    }

    function _onWinClick(ev) {
      if (_nativeTriggerEvents.has(ev)) return;
      var target = ev.target;
      var trig = _matchMainTrigger(target);
      var wasInsideCard = _pointerDownInsideCard;
      _pointerDownInsideCard = false;
      var press = ev.detail === 0 ? null : ev.pointerId >= 0 ? _triggerPointers.get(ev.pointerId) : _compatTriggerPointer;
      if (press && (ev.pointerId >= 0 || trig === press.trig || ev.detail > 0)) {
        _forgetTriggerPointer(press);
        if (press.owned) _swallowEv(ev);
        return;
      }
      if (trig && ev.detail === 0) {
        var keyPress = _releasedTriggerKey;
        if (!keyPress || keyPress.trig !== trig) {
          keyPress = Array.from(_triggerKeys.values()).find(function (p) { return p.trig === trig; });
        }
        if (keyPress) {
          if (_releasedTriggerKey === keyPress) _releasedTriggerKey = null;
          if (keyPress.owned) _swallowEv(ev);
          return;
        }
      }

      _cancelReopenOutside(target);
      if (trig) {
        // Standalone clicks also support assistive technology and programmatic activation.
        if (wasInsideCard || !_isPlainTriggerEvent(ev)) return;
        var setter = _triggerCardGate(trig);
        if (setter) _triggerCardSwitch(ev, trig, setter, false);
      } else if (activeCard && !wasInsideCard && !activeCard.contains(target)) {
        _closeEffortCard({ restoreFocus: !_isFocusableTarget(target) });
      }
    }

    function _triggerKeyCode(ev) {
      if (ev.key === "Enter") return ev.code || "Enter";
      if (ev.key === " " || ev.key === "Spacebar") return ev.code || "Space";
      return ev.code || "";
    }

    function _onWinKeyDown(ev) {
      if (ev.key === "Escape") {
        _cancelPendingReopen();
        if (activeCard) {
          _swallowEv(ev);
          _closeEffortCard({ restoreFocus: true });
        }
        return;
      }
      var code = _triggerKeyCode(ev);
      if (ev.repeat) {
        var press = _triggerKeys.get(code);
        if (press && press.owned) _swallowEv(ev);
        return;
      }
      if (ev.key !== "Enter" && ev.key !== " " && ev.key !== "Spacebar") return;
      _triggerKeys.delete(code);
      _releasedTriggerKey = null;
      var trig = _matchMainTrigger(ev.target);
      if (!trig) return;
      var setter = _isPlainTriggerEvent(ev) && _triggerCardGate(trig);
      _triggerKeys.set(code, { trig: trig, owned: Boolean(setter), space: ev.key !== "Enter" });
      if (setter) _triggerCardSwitch(ev, trig, setter, true);
    }

    function _onWinKeyUp(ev) {
      var code = _triggerKeyCode(ev);
      var press = _triggerKeys.get(code);
      if (!press) return;
      _triggerKeys.delete(code);
      if (press.owned) _swallowEv(ev);
      // Space's default click follows keyup in the same input task.
      if (!press.space) return;
      _releasedTriggerKey = press;
      setTimeout(function () {
        if (_releasedTriggerKey === press) _releasedTriggerKey = null;
      }, 0);
    }

    var _winDelegPairs = [
      ["pointerdown", _onWinTriggerDown],
      ["mousedown", _onWinTriggerDown],
      ["pointerup", _onWinTriggerRelease],
      ["mouseup", _onWinTriggerRelease],
      ["pointercancel", _onWinTriggerRelease],
      ["click", _onWinClick],
      ["keydown", _onWinKeyDown],
      ["keyup", _onWinKeyUp],
      ["focusin", _onWinFocusIn]
    ];

    function _bindWinDelegation() {
      if (memOnly || _winDelegBound) return;
      var target = (win && typeof win.addEventListener === "function") ? win : doc;
      if (!target || typeof target.addEventListener !== "function") return;
      _winDelegTarget = target;
      _winDelegBound = true;
      for (var i = 0; i < _winDelegPairs.length; i += 1) {
        target.addEventListener(_winDelegPairs[i][0], _winDelegPairs[i][1], true);
      }
    }

    function _unbindWinDelegation() {
      if (!_winDelegBound || !_winDelegTarget || typeof _winDelegTarget.removeEventListener !== "function") return;
      for (var i = 0; i < _winDelegPairs.length; i += 1) {
        _winDelegTarget.removeEventListener(_winDelegPairs[i][0], _winDelegPairs[i][1], true);
      }
      _winDelegBound = false;
      _winDelegTarget = null;
    }

    _bindWinDelegation();

    function scan() {
      if (_intMut) return;
      _withMut(function () {
        var ctx = getLiveContext();
        if (memOnly) {
          if (!ctx) return;
          var sel = ctx.selectedModel, isO = _isOrch(sel);
          if (lk && Date.now() > lk.u) lk = null;
          var pi = isO ? _resOrch(ctx) : null;
          var mp = isO ? (pi && pi.opt && parseModelLabel(pi.opt.label)) : (sel && sel.label && parseModelLabel(sel.label));
          var lbl = isO ? (pi && pi.opt && pi.opt.label) : (sel && sel.label);
          if (mp && mp.base && mp.effort && (isO || ((_luEff(ctx.effortIndex, mp.base) && _luEff(ctx.effortIndex, mp.base).size) || 0) >= 2)) {
            var dst = isO ? _orchEffMap : _effMap;
            if (lk && lk.o === isO && lk.b === mp.base) {
              if (lbl === lk.t.label) { lk = null; _recEff(dst, mp.base, mp.effort); }
            } else {
              _recEff(dst, mp.base, mp.effort);
            }
          }
          var p0 = findAntigravityPanel(doc);
          if (!p0) return;
          var sB = !isO && sel && sel.label ? ((parseModelLabel(sel.label) && parseModelLabel(sel.label).base) || sel.label) : "";
          var gs0 = p0.querySelectorAll('[data-testid="model-selector-effort-group"]');
          for (var g0i = 0; g0i < gs0.length; g0i += 1) {
            var g = gs0[g0i];
            var gb = g.getAttribute("data-model-base") || (g.textContent || "").trim();
            var gp = parseModelLabel(gb);
            if (gp && gp.base) gb = gp.base;
            var gr = gb && (isO || gb !== sB) ? _effMap.get(gb) : "";
            var gIdx = gr ? _luEff(ctx.effortIndex, gb) : null;
            if (gr && gIdx && gIdx.has(gr) && g.nextElementSibling && g.nextElementSibling.tagName === "SPAN") {
              _setEffTxt(g.nextElementSibling, AG_EFFORT_LABELS[gr] || gr);
            }
          }
          if (!isO && _orchEffMap.size) {
            var oi = ctx.orchIdx instanceof Map && ctx.orchIdx.size ? ctx.orchIdx : ctx.effortIndex;
            var orows = doc.querySelectorAll('[data-testid="orchestrator-picker-row"][data-model-base]');
            for (var ori = 0; ori < orows.length; ori += 1) {
              var row = orows[ori];
              var ob = (row.getAttribute("data-model-base") || "").trim();
              var orVal = ob ? _orchEffMap.get(ob) : "";
              var oIdx = orVal ? _luEff(oi, ob) : null;
              var os = orVal && oIdx && oIdx.has(orVal) && row.querySelector("span.opacity-70");
              if (os) _setEffTxt(os, AG_EFFORT_LABELS[orVal] || orVal);
            }
          }
          return;
        }

        var curLbl = (ctx && ctx.selectedModel && ctx.selectedModel.label) || "";
        if ((_actOptOvr || activeBaseOverride) && (!curLbl || (_actOptOvr && curLbl === _actOptOvr.label) || curLbl !== _lastHostLbl)) {
          _actOptOvr = activeBaseOverride = null;
        }
        _lastHostLbl = curLbl;
        if (_orchPlanOvr) {
          var effModel = _actOptOvr || (ctx && ctx.selectedModel);
          var lp = ctx && _isOrch(effModel) ? _resOrch(ctx) : null;
          if (!ctx || !_isOrch(effModel) || (lp && lp.opt && lp.opt.value === _orchPlanOvr.value)) _orchPlanOvr = null;
        }
        _pruneStaleTrigLabels(!ctx);
        _checkPendingReopen();
        var rawPanel = findAntigravityPanel(doc);
        var panel = _isPanelVisuallyOpen(rawPanel) ? rawPanel : null;

        if (activeCard) {
          var liveHref = (win && win.location && win.location.href) || "";
          var trigCtx = null;
          try { trigCtx = cardTrigger && cardTrigger.isConnected !== false ? _rdAgFiber(cardTrigger) : null; } catch (e) { trigCtx = null; }
          var convChanged = Boolean(cardConvId !== undefined && trigCtx && trigCtx.conversationId !== undefined && trigCtx.conversationId !== cardConvId);
          var hrefChanged = Boolean(cardHref && liveHref && liveHref !== cardHref);
          var newPanelOpened = Boolean(panel);
          if (!cardTrigger || cardTrigger.isConnected === false || !_isTrigVisible(cardTrigger) || !trigCtx || !_hasValidCtx(trigCtx) || convChanged || hrefChanged || newPanelOpened) {
            _closeEffortCard({ restoreFocus: false });
            if ((convChanged || hrefChanged) && !newPanelOpened) {
              _focusTriggerIfVisible(_resolveCurTrigger());
            }
          } else {
            _syncCardHiddenTooltips(cardTrigger);
            if (cardCtrl && typeof cardCtrl.render === "function") cardCtrl.render(false, false);
            if (cardCtrl && typeof cardCtrl.position === "function") cardCtrl.position();
          }
        }

        if (!panel) {
          activeMenuHeading || activePanel ? _unmntSec(Boolean(activeCard || _pendingReopen)) : _setReady(false);
          if (ctx) _syncAgDom(ctx, getActiveProfile(ctx));
          return;
        }
        if (!_hasValidCtx(ctx)) {
          _pruneStaleTrigLabels(true);
          activeMenuHeading || activePanel ? _unmntSec(false) : _setReady(false);
          return;
        }
        if (activePanel !== panel || !activeMenuHeading || !panel.contains(activeMenuHeading)) {
          _unmntSec(Boolean(activeCard || _pendingReopen));
          _mntSec(panel);
        } else {
          _syncModelList(panel);
          _setTxt(activeMenuHeading, resolveEffortStrings(doc, win).selectModel);
          _syncHostHeadingVisibility(panel);
        }
        _setReady(Boolean(activePanel && activeMenuHeading));
        var liveProf = getActiveProfile(ctx);
        _syncAgDom(ctx, liveProf);
        _sySubs(panel, ctx, liveProf);
        notifySeatListeners();
      });
    }

    var onMemCk = null;
    if (memOnly) {
      var qOrch = function (c, ob) {
        var orVal = ob ? _orchEffMap.get(ob) : "";
        var oi = c ? (c.orchIdx instanceof Map && c.orchIdx.size ? c.orchIdx : c.effortIndex) : null;
        var oby = oi && orVal ? _luEff(oi, ob) : null;
        var ot = oby && oby.get(orVal);
        var dp = c && c.orchDef && parseModelLabel(c.orchDef.label);
        var defEff = dp && _slug(dp.base) === _slug(ob) && oby && oby.has(dp.effort) ? dp.effort : "";
        if (ot && _okOpt(ot) && orVal !== defEff) {
          lk = { o: true, b: ob, t: ot, u: Date.now() + 300 };
          qM(function () { if (!_isTrigLocked(doc)) _commitAgOpt(c, ot, true, false); });
        }
      };
      onMemCk = function (ev) {
        var t = ev && ev.target;
        if (!t || !t.closest || _isTrigLocked(doc) || _isDis(t)) return;
        if (t.closest('[data-testid="model-selector-effort-option"],[data-testid="orchestrator-picker-effort"]')) { lk = null; return; }
        if (t.closest('button[aria-label="Edit Model"],a[href]')) return;
        var oRow = t.closest('[data-testid="orchestrator-picker-row"][data-model-base]');
        if (oRow) { qOrch(getLiveContext(), (oRow.getAttribute("data-model-base") || "").trim()); return; }
        var pnl = findAntigravityPanel(doc);
        if (pnl && !pnl.contains(t)) {
          var sm = t.closest(_SUB_BOX);
          if (sm && sm !== pnl) {
            var sc = getLiveContext() || _rdAgFiber(sm);
            if (sc && _hasOrch(sc)) {
              var it3 = t.closest(_SUB_IT) || t.closest("button,[tabindex]");
              if (it3 && _L3_RE.test(String(it3.textContent || "").replace(/[✓✔•·]/g, " ").replace(/\s+/g, " ").trim())) { lk = null; return; }
              if (it3 && !_isBox(it3) && !_isDis(t, it3)) {
                var hm = _mPlan(it3, sc);
                if (hm) { if (hm.fam && hm.base) qOrch(sc, hm.base); else lk = null; return; }
              }
            }
          }
        }
        var mi = pnl && pnl.contains(t) && t.closest('[role^="menuitem"]');
        if (!mi || !pnl.contains(mi) || t.closest('[data-testid="model-selector-item"],[data-testid="model-selector-orchestrator"]')) return;
        var g = mi.querySelector('[data-testid="model-selector-effort-group"]');
        if (!g) return;
        var b = (g.getAttribute("data-model-base") || g.textContent || "").trim();
        var bp0 = parseModelLabel(b);
        if (bp0 && bp0.base) b = bp0.base;
        var r = b ? _effMap.get(b) : "", c = r ? getLiveContext() : null;
        if (!c) return;
        var curP = c.selectedModel && !_isOrch(c.selectedModel) ? parseModelLabel(c.selectedModel.label) : null;
        if (curP && curP.base === b) return;
        var by = _luEff(c.effortIndex, b), tgt = by && by.get(r);
        if (tgt && _okOpt(tgt)) {
          lk = { o: false, b: b, t: tgt, u: Date.now() + 300 };
          qM(function () {
            if (_isTrigLocked(doc)) { lk = null; return; }
            var live = getLiveContext() || c;
            if (live && live.selectedModel && live.selectedModel.label === tgt.label) { lk = null; return; }
            _commitAgOpt(live, tgt, false, false);
          });
        }
      };
      doc.addEventListener && doc.addEventListener("click", onMemCk, true);
    }

    scan();
    var MO = opts.MutationObserver || (win && win.MutationObserver) || (typeof MutationObserver === "function" ? MutationObserver : null);
    if (typeof MO === "function") {
      var ctrlSel = '[data-testid="model-selector-trigger"],button[aria-label^="Select model"],[data-testid="model-selector-panel"],[role="menu"]';
      var noiseSel = '[data-testid="autoscroll-viewport"],.toast-viewport,[data-testid="sidebar-split"]>div:first-child,aside,[data-hover-card-popup]';
      observer = new MO(function (recs) {
        if (_intMut) return;
        if (Array.isArray(recs) && recs.length) {
          if (!memOnly && recs.every(function (sr) {
            var st = sr && sr.target;
            var sel = st && (st.nodeType === 1 ? st : st.parentElement);
            return Boolean(sel && (
              (activeCard && activeCard.contains && activeCard.contains(sel))
              || (activeMenuHeading && activePanel && activePanel.contains(activeMenuHeading) && activeMenuHeading.contains(sel))
            ));
          })) return;
          if (!activePanel && !_pendingReopen) {
            var rel = recs.some(function (r) {
              var t = r && r.target, el = t && (t.nodeType === 1 ? t : t.parentElement);
              if (!el || !el.closest) return true;
              return (r.type === "characterData" || r.type === "attributes")
                ? Boolean(el.closest(ctrlSel))
                : Boolean(el.closest(ctrlSel) || !el.closest(noiseSel));
            });
            if (!rel) return;
          }
        }
        scan();
      });
      observer.observe(doc.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["aria-expanded", "aria-describedby", "data-tooltip-id", "data-state", "hidden", "data-closed", "data-ending-style", "data-closing", "data-open", "aria-hidden", "style", "data-selected", "disabled", "aria-disabled", "data-disabled"]
      });
    }

    return {
      stop: function () {
        observer && observer.disconnect();
        observer = null;
        doc.removeEventListener && doc.removeEventListener("pointerdown", _trackTarget, _trackOpts);
        doc.removeEventListener && doc.removeEventListener("focusin", _trackTarget, _trackOpts);
        trackedTrigger = trackedPane = null;
        if (_lastTrigStateByDoc) _lastTrigStateByDoc.delete(doc);
        if (memOnly) {
          if (onMemCk && doc.removeEventListener) doc.removeEventListener("click", onMemCk, true);
          lk = null;
          _clrSibs(doc);
        } else {
          _unbindWinDelegation();
          _triggerPointers.clear();
          _compatTriggerPointer = null;
          _triggerKeys.clear();
          _releasedTriggerKey = null;
          _cancelPendingReopen();
          _clearBlurFocusRestore();
          _clearOutsideFocus();
          _closeEffortCard({ restoreFocus: false });
          _unmntSec(false);
          _clrAgDom(doc);
        }
      },
      rescan: scan,
      setRememberEffort: function (on) {
        var next = on !== false;
        if (next === rememberEffort) return;
        rememberEffort = next;
        if (next) {
          var ld = _loadEffMem(win);
          ld.models.forEach(function (v, k) { if (!_effMap.has(k)) _effMap.set(k, v); });
          ld.orch.forEach(function (v, k) { if (!_orchEffMap.has(k)) _orchEffMap.set(k, v); });
        } else {
          _effMap.clear();
          _orchEffMap.clear();
        }
        scan();
      },
      getMemory: function () {
        return { models: Object.fromEntries(_effMap), orch: Object.fromEntries(_orchEffMap) };
      },
      _bindPnl: _bindPnl
    };
  }

  function installEffortMemoryGuard(options) {
    return installAntigravityObserver(Object.assign({}, options, { memoryOnly: true, rememberEffort: true }));
  }

  function installCodexEffortSlider(options) {
    var o = options || {};
    var d = o.document || (typeof document !== "undefined" ? document : null);
    var w = o.window || (d && d.defaultView) || (typeof window !== "undefined" ? window : globalRoot);
    if (!d || !d.body) return null;
    try { w && w.__agCodexEffortSliderInstance && w.__agCodexEffortSliderInstance.stop && w.__agCodexEffortSliderInstance.stop(); } catch (e) {}
    var agObs = installAntigravityObserver({
      document: d,
      window: w,
      MutationObserver: o.MutationObserver,
      rememberEffort: o.rememberEffort
    });
    var inst = {
      stop: function () {
        agObs.stop();
        if (w && w.__agCodexEffortSliderInstance === inst) delete w.__agCodexEffortSliderInstance;
      },
      rescan: function () { agObs.rescan(); },
      setRememberEffort: function (on) { agObs.setRememberEffort && agObs.setRememberEffort(on); }
    };
    if (w) w.__agCodexEffortSliderInstance = inst;
    return inst;
  }

  if (
    typeof window !== "undefined" &&
    typeof document !== "undefined" &&
    !window.__agCodexEffortSliderDisableAutoBoot &&
    !(globalRoot && globalRoot.__agCodexEffortSliderDisableAutoBoot)
  ) {
    var boot = function () {
      if (document.body) installCodexEffortSlider({ document: document, window: window });
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot, { once: true });
    } else {
      boot();
    }
  }

  return {
    mountCodexEffortSlider: mountEffortSegmentedControl,
    mountEffortSegmentedControl: mountEffortSegmentedControl,
    installAntigravityObserver: installAntigravityObserver,
    installEffortMemoryGuard: installEffortMemoryGuard,
    installCodexEffortSlider: installCodexEffortSlider,
    findAntigravityTrigger: findAntigravityTrigger,
    findAntigravityPanel: findAntigravityPanel,
    resolveModelEffortProfile: resolveModelEffortProfile,
    normalizeEffortIndex: normalizeEffortIndex,
    mapEffortProfileTo5Slots: mapEffortProfileTo5Slots,
    resolveCarryOverEffort: resolveCarryOverEffort,
    resolveEffortStrings: resolveEffortStrings,
    markNoTranslate: markNoTranslate,
    _rdAgFiber: _rdAgFiber,
    _commitAgOpt: _commitAgOpt,
    AG_EFFORT_ORDER: AG_EFFORT_ORDER,
    AG_EFFORT_LABELS: AG_EFFORT_LABELS,
    FIVE_EFFORT_SLOTS: FIVE_EFFORT_SLOTS
  };
});
