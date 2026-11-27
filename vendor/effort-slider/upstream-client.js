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
  var isClaudeModel = core.isClaudeModel;
  var isOffLevel = core.isOffLevel;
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
    "data-ag-ui-model-row",
    "data-ag-ui-effort-group-row",
    "data-ag-ui-row-check",
    "data-ag-ui-row-chevron",
    "data-ag-ui-model-list",
    "data-ag-cs-effort-submenu",
    "data-ag-cs-model-submenu",
    "data-ag-cs-orch-l2",
    "data-ag-cs-orch-l3",
    "data-ces-orch-row",
    "data-ces-orch-b",
    "data-ces-orch-tunable",
    "data-ag-cs-orch-active"
  ];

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
    var vs = doc.querySelectorAll('[data-ces-part="value"], .ces-ag-effort-value');
    for (var k = 0; k < vs.length; k += 1) {
      delete vs[k].__cesLastLabel;
      delete vs[k].__cesLastKey;
    }
    var ps = doc.querySelectorAll(".ces-ag-panel-enhanced");
    for (var p = 0; p < ps.length; p += 1) ps[p].classList && ps[p].classList.remove("ces-ag-panel-enhanced");
    for (var a = 0; a < _PANEL_CLEAN_ATTRS.length; a += 1) {
      var attr = _PANEL_CLEAN_ATTRS[a];
      var ms = doc.querySelectorAll("[" + attr + "]");
      for (var m = 0; m < ms.length; m += 1) ms[m].removeAttribute(attr);
    }
    doc.documentElement && doc.documentElement.removeAttribute && doc.documentElement.removeAttribute("data-ces-slider-ready");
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

    function _sameDisplayVal(a, b, activeSlotId) {
      if (_sameEffTxt(a, b)) return true;
      if (activeSlotId === "max") {
        var ka = _normEffTxt(a), kb = _normEffTxt(b);
        if ((ka === "max" || ka === "xhigh") && (kb === "max" || kb === "xhigh")) return true;
      }
      return false;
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
      var chg = langChanged || (Boolean(label) && !(had && (_sameDisplayVal(valEl.__cesLastLabel, label, mapped.activeSlotId) || (valEl.__cesLastKey && nk && valEl.__cesLastKey === nk))));
      var ka = _normEffTxt(curVal);
      if (chg || (label && (!curVal.trim() || (ka && !_sameDisplayVal(curVal, label, mapped.activeSlotId))))) {
        valEl.__cesLastLabel = label;
        valEl.__cesLastKey = nk;
        if (lang) valEl.__cesLastLang = lang;
        if (langChanged ? curVal !== label : !_sameDisplayVal(curVal, label, mapped.activeSlotId)) valEl.textContent = label;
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
    var activeMount = null;
    var activePanel = null;
    var activeSection = null;
    var activeRow = null;
    var activeValueEl = null;
    var activeHostEl = null;
    var _seatLs = new Set();
    var activeBaseOverride = null;
    var _actOptOvr = null;
    var _orchPlanOvr = null;
    var _lastHostLbl = "";
    var _panelHasHostCheck = false;
    var _boundSubs = new Set();
    var _hiddenL3 = new Map();
    var _hiddenEffSubs = new Map();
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
        var trigMapped = mapEffortProfileTo5Slots(profile, effStrs, { triggerLocked: _isTrigLocked(doc, triggerBtn) });
        var effDisp = "";
        if (!profile.locked && trigMapped && trigMapped.displayValue) {
          effDisp = trigMapped.displayValue;
        } else if (profile.isOrchestrator && trigMapped && trigMapped.isOrchAutoOnly && trigMapped.displayValue) {
          effDisp = trigMapped.displayValue;
        } else if (profile.locked && profile.modelOption) {
          var lockedParsed = parseModelLabel(profile.modelOption.label);
          if (lockedParsed && lockedParsed.effort) {
            effDisp = effStrs[lockedParsed.effort] || lockedParsed.effortLabel || "";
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
          var hasTailEff = /(?:^|[\s(])(?:auto|off|minimal|low|medium|high|xhigh|extra|max|\u81ea\u52a8|\u4f4e|\u4e2d|\u9ad8|\u6781\u9ad8|\u8d85\u9ad8)\)?$/i;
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
          if (outerRaw && !/(?:^|[\s(])(?:auto|off|minimal|low|medium|high|xhigh|extra|max|\u81ea\u52a8|\u4f4e|\u4e2d|\u9ad8|\u6781\u9ad8|\u8d85\u9ad8)\)?$/i.test(outerRaw)) {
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

    var _EFF_LADDER = ["minimal", "low", "medium", "high", "xhigh", "max"];

    function _canCloseMenu(c) {
      return Boolean(c && typeof c.setIsOpen === "function");
    }

    function _resolveHostDefaultEffort(ctx, baseName, avail) {
      var hostDefKey = "";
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
          if (dEff && dEff !== "off" && !isOffLevel(dEff) && avail.has(dEff)) {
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
      if (!hostDefKey && avail.has("medium")) hostDefKey = "medium";
      return hostDefKey;
    }

    function _pickCarryOverOpt(ctx, prof, curProf) {
      if (!prof || prof.locked || !Array.isArray(prof.levels) || prof.levels.length < 2) return null;
      var hasOpts = Array.isArray(ctx && ctx.modelOptions) && ctx.modelOptions.length > 0;
      var inModelOpts = function (opt) {
        if (!_okOpt(opt)) return false;
        if (!hasOpts) return true;
        return ctx.modelOptions.some(function (o) { return _okOpt(o) && (o === opt || o.label === opt.label); });
      };
      var avail = new Map();
      for (var i = 0; i < prof.levels.length; i += 1) {
        var lv = prof.levels[i];
        var ek = String((lv && lv.effort) || "").trim().toLowerCase();
        if (ek === "extra") ek = "xhigh";
        if (!ek || ek === "off" || isOffLevel(ek)) continue;
        if (inModelOpts(lv.modelOption) && !avail.has(ek)) avail.set(ek, lv.modelOption);
      }
      if (!avail.size) return null;

      var remRaw = rememberEffort && prof.baseName ? String(_effMap.get(prof.baseName) || "").trim().toLowerCase() : "";
      var rem = remRaw === "extra" ? "xhigh" : remRaw;
      if (rem === "off" || isOffLevel(rem)) rem = "";

      var fiveSlotKeys = [];
      var slotLow = avail.has("low") ? "low" : avail.has("minimal") ? "minimal" : "";
      var slotMed = avail.has("medium") ? "medium" : "";
      var slotHigh = avail.has("high") ? "high" : "";
      var slotMax = avail.has("max") ? "max" : avail.has("xhigh") ? "xhigh" : "";
      if (slotLow) fiveSlotKeys.push(slotLow);
      if (slotMed) fiveSlotKeys.push(slotMed);
      if (slotHigh) fiveSlotKeys.push(slotHigh);
      if (slotMax) fiveSlotKeys.push(slotMax);

      function pickNearest(anchorIdx, candidates) {
        var bestKey = "";
        var bestDist = 999;
        var list = candidates && candidates.length ? candidates : _EFF_LADDER;
        for (var j = 0; j < list.length; j += 1) {
          var k = list[j];
          if (!avail.has(k)) continue;
          var ladderIdx = _EFF_LADDER.indexOf(k);
          if (ladderIdx < 0) continue;
          var d = Math.abs(ladderIdx - anchorIdx);
          if (d < bestDist || (d === bestDist && rem && k === rem)) {
            bestDist = d;
            bestKey = k;
          }
        }
        return bestKey ? avail.get(bestKey) : null;
      }

      // Fixed fallback order (never selects off):
      // 1) Target model's remembered effort (if committable & not off)
      // 2) Target model's host default tier (if committable & not off)
      // 3) Closest committable 5-slot tier to "medium"
      function pickFallback() {
        if (rem && avail.has(rem)) return avail.get(rem);
        var hostDef = _resolveHostDefaultEffort(ctx, prof.baseName, avail);
        if (hostDef && avail.has(hostDef)) return avail.get(hostDef);
        var nearMed = pickNearest(2, fiveSlotKeys) || pickNearest(2, null);
        if (nearMed) return nearMed;
        if (avail.has("auto")) return avail.get("auto");
        return null;
      }

      var curMapped = curProf
        ? mapEffortProfileTo5Slots(curProf, resolveEffortStrings(doc, win), { triggerLocked: _isTrigLocked(doc) })
        : null;
      var activeSlot = curMapped && !curMapped.isFixedOnly ? curMapped.activeSlotId : null;
      if (!activeSlot) return pickFallback();

      if (activeSlot === "auto") {
        return avail.has("auto") ? avail.get("auto") : pickFallback();
      }
      if (activeSlot === "low") {
        if (slotLow) return avail.get(slotLow);
        return pickNearest(1, fiveSlotKeys) || pickNearest(1, null) || pickFallback();
      }
      if (activeSlot === "max") {
        if (slotMax) return avail.get(slotMax);
        return pickNearest(4, fiveSlotKeys) || pickNearest(4, null) || pickFallback();
      }
      if (activeSlot === "medium") {
        if (slotMed) return avail.get(slotMed);
        return pickNearest(2, fiveSlotKeys) || pickNearest(2, null) || pickFallback();
      }
      if (activeSlot === "high") {
        if (slotHigh) return avail.get(slotHigh);
        return pickNearest(3, fiveSlotKeys) || pickNearest(3, null) || pickFallback();
      }
      return pickFallback();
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
        var prof = resolveModelEffortProfile(ctx, base, _curEffMap(), null, doc, win);
        if (!prof || prof.locked || !prof.levels || prof.levels.length < 2) return null;
        var cur = getActiveProfile(ctx);
        if (cur && !cur.isOrchestrator && cur.baseName === prof.baseName) return null;
        var opt = _pickCarryOverOpt(ctx, prof, cur);
        if (!_okOpt(opt)) return null;
        return { ctx: ctx, base: prof.baseName || base, targetOption: opt, isOrch: false };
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
          try { act.ctx.setIsOpen(false); } catch (e) {}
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

    function _unmntSec() {
      _setReady(false);
      _boundSubs.forEach(_ubSub);
      _boundSubs.clear();
      _hiddenL3.forEach(_clrL3);
      _hiddenL3.clear();
      _hiddenEffSubs.forEach(_clrEffSub);
      _hiddenEffSubs.clear();
      if (activePanel) {
        try { if (typeof activePanel.__cesAgResetUsageHover === "function") activePanel.__cesAgResetUsageHover(); } catch (e) {}
        try { if (typeof activePanel.__cesAgUnbindPanel === "function") activePanel.__cesAgUnbindPanel(); } catch (e) {}
        try { activePanel.classList && activePanel.classList.remove("ces-ag-panel-enhanced"); } catch (e) {}
        for (var pa = 0; pa < _PANEL_CLEAN_ATTRS.length; pa += 1) {
          var pAttr = _PANEL_CLEAN_ATTRS[pa];
          try { activePanel.removeAttribute && activePanel.removeAttribute(pAttr); } catch (e) {}
          var pNodes = activePanel.querySelectorAll ? activePanel.querySelectorAll("[" + pAttr + "]") : [];
          for (var pm = 0; pm < pNodes.length; pm += 1) {
            try { pNodes[pm].removeAttribute && pNodes[pm].removeAttribute(pAttr); } catch (e) {}
          }
        }
      }
      if (doc && doc.activeElement && activeSection && activeSection.contains(doc.activeElement)) {
        try { doc.activeElement.blur(); } catch (e) {}
      }
      if (activeValueEl) { delete activeValueEl.__cesLastLabel; delete activeValueEl.__cesLastKey; }
      _clrSibs(activePanel);
      if (activeMount) { activeMount.unmount(); activeMount = null; }
      if (activeSection && activeSection.parentNode) activeSection.parentNode.removeChild(activeSection);
      activeSection = activeRow = activeValueEl = activeHostEl = activePanel = activeBaseOverride = _actOptOvr = _orchPlanOvr = null;
      _panelHasHostCheck = false;
    }

    function _findModelListContainer(panel) {
      if (!panel) return null;
      var cand = panel.firstElementChild;
      if (cand && cand.classList && cand.classList.contains("ces-ag-section")) {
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

    function _mntSec(panel, ctx) {
      panel.classList.add("ces-ag-panel-enhanced");
      _syncModelList(panel);
      _bindPnl(panel);
      var mk = function (t, c, p) {
        var e = doc.createElement(t);
        e.className = c;
        if (p) e.setAttribute("data-ces-part", p);
        e.setAttribute("data-ag-owned", "1");
        return markNoTranslate(e);
      };
      var section = mk("div", "ces-ag-section", "ag-section");
      var _stopProp = function (ev) { if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation(); };
      ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach(function (evName) {
        section.addEventListener(evName, _stopProp);
      });

      var row = mk("div", "ces-ag-effort-row");
      row.setAttribute("data-ces-effort-row", "true");
      // Explicit visibility marker: keeps the 5-level section visible under Orchestrator Auto planners
      row.setAttribute("data-row-hidden", "false");
      var head = mk("div", "ces-ag-effort-head");
      var title = mk("span", "ces-ag-effort-title");
      var strings = resolveEffortStrings(doc, win);
      title.textContent = strings.title;
      var valueEl = mk("span", "ces-ag-effort-value", "value");
      var initProf = getActiveProfile(ctx);
      var initMapped = initProf ? mapEffortProfileTo5Slots(initProf, strings, { triggerLocked: _isTrigLocked(doc, _resolveCurTrigger()) }) : null;
      if (initMapped && initMapped.displayValue) {
        valueEl.textContent = initMapped.displayValue;
        valueEl.__cesLastLabel = initMapped.displayValue;
        valueEl.__cesLastKey = initMapped.displayKey || _normEffTxt(initMapped.displayValue) || String(initMapped.displayValue).trim().toLowerCase();
        valueEl.__cesLastLang = strings.lang;
      }
      head.appendChild(title);
      head.appendChild(valueEl);
      row.appendChild(head);
      var hostEl = mk("div", "ces-inline", "host");
      row.appendChild(hostEl);
      section.appendChild(row);

      var sep = doc.createElement("div");
      sep.setAttribute("role", "separator");
      sep.setAttribute("aria-orientation", "horizontal");
      sep.setAttribute("data-ag-owned", "1");
      sep.className = "ag-ui-menu-sep";
      markNoTranslate(sep);
      section.appendChild(sep);

      // Direction A: mount reasoning effort section at the TOP of the model menu,
      // followed by a 1px separator, then the native model list.
      if (panel.firstChild) {
        panel.insertBefore(section, panel.firstChild);
      } else {
        panel.appendChild(section);
      }

      activePanel = panel;
      activeSection = section;
      activeRow = row;
      activeValueEl = valueEl;
      activeHostEl = hostEl;
      activeMount = mountEffortSegmentedControl({
        container: hostEl,
        panel: panel,
        row: row,
        valueElement: valueEl,
        seat: agSeatAdapter,
        document: doc,
        window: win,
        onVisualChange: function () {
          _withMut(function () {
            var liveCtx = getLiveContext();
            if (liveCtx) _syncAgDom(liveCtx, getActiveProfile(liveCtx));
          });
        }
      });
    }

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
        var panel = findAntigravityPanel(doc);
        if (!panel) {
          activeSection || activePanel ? _unmntSec() : _setReady(false);
          if (ctx) _syncAgDom(ctx, getActiveProfile(ctx));
          return;
        }
        if (!_hasValidCtx(ctx)) {
          _pruneStaleTrigLabels(true);
          activeSection || activePanel ? _unmntSec() : _setReady(false);
          return;
        }
        if (activePanel !== panel || !activeSection || !panel.contains(activeSection)) {
          _unmntSec();
          _mntSec(panel, ctx);
        } else {
          _syncModelList(panel);
          _setTxt(activeSection.querySelector(".ces-ag-effort-title"), resolveEffortTitle(doc, win));
          activeMount && activeMount.refresh && activeMount.refresh();
        }
        _setReady(Boolean(activeMount && activeSection));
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
          if (!memOnly && activeSection && activePanel && activePanel.contains(activeSection) && recs.every(function (sr) {
            var st = sr && sr.target;
            var sel = st && (st.nodeType === 1 ? st : st.parentElement);
            return sel && activeSection.contains(sel);
          })) return;
          if (!activePanel) {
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
        attributeFilter: ["aria-expanded", "data-state", "hidden", "data-selected", "disabled", "aria-disabled", "data-disabled"]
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
          _unmntSec();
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
    resolveEffortStrings: resolveEffortStrings,
    markNoTranslate: markNoTranslate,
    _rdAgFiber: _rdAgFiber,
    _commitAgOpt: _commitAgOpt,
    AG_EFFORT_ORDER: AG_EFFORT_ORDER,
    AG_EFFORT_LABELS: AG_EFFORT_LABELS,
    FIVE_EFFORT_SLOTS: FIVE_EFFORT_SLOTS
  };
});
