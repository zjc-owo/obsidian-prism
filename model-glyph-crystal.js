// Obsidian Prism — Model Recognition, 6px Camp Dot & Label Normalization (model-glyph-crystal.js)
// Direction A: replaces legacy SVG/WebGL crystal bar with a restrained 6px model-camp dot
// while keeping public label/brand helpers required by ui-runtime.js & stream-choreography.js.

(function (root) {
  'use strict';
  const G = root || (typeof globalThis !== 'undefined' ? globalThis : window);
  if (!G) return;

  const BRAND_PATHS = {
    gemini:
      'M24 12.024c-6.437.388-11.59 5.539-11.977 11.976h-.047C11.588 17.563 6.436 12.412 0 12.024v-.047C6.437 11.588 11.588 6.437 11.976 0h.047c.388 6.437 5.54 11.588 11.977 11.977z',
    claude:
      'm4.714 15.956l4.718-2.648l.079-.23l-.08-.128h-.23l-.79-.048l-2.695-.073l-2.337-.097l-2.265-.122l-.57-.121l-.535-.704l.055-.353l.48-.321l.685.06l1.518.104l2.277.157l1.651.098l2.447.255h.389l.054-.158l-.133-.097l-.103-.098l-2.356-1.596l-2.55-1.688l-1.336-.972l-.722-.491L2 6.223l-.158-1.008l.656-.722l.88.06l.224.061l.893.686l1.906 1.476l2.49 1.833l.364.304l.146-.104l.018-.072l-.164-.274l-1.354-2.446l-1.445-2.49l-.644-1.032l-.17-.619a3 3 0 0 1-.103-.729L6.287.133L6.7 0l.995.134l.42.364l.619 1.415L9.735 4.14l1.555 3.03l.455.898l.243.832l.09.255h.159V9.01l.127-1.706l.237-2.095l.23-2.695l.08-.76l.376-.91l.747-.492l.583.28l.48.685l-.067.444l-.286 1.851l-.558 2.903l-.365 1.942h.213l.243-.242l.983-1.306l1.652-2.064l.728-.82l.85-.904l.547-.431h1.032l.759 1.129l-.34 1.166l-1.063 1.347l-.88 1.142l-1.263 1.7l-.79 1.36l.074.11l.188-.02l2.853-.606l1.542-.28l1.84-.315l.832.388l.09.395l-.327.807l-1.967.486l-2.307.462l-3.436.813l-.043.03l.049.061l1.548.146l.662.036h1.62l3.018.225l.79.522l.473.638l-.08.485l-1.213.62l-1.64-.389l-3.825-.91l-1.31-.329h-.183v.11l1.093 1.068l2.003 1.81l2.508 2.33l.127.578l-.321.455l-.34-.049l-2.204-1.657l-.85-.747l-1.925-1.62h-.127v.17l.443.649l2.343 3.521l.122 1.08l-.17.353l-.607.213l-.668-.122l-1.372-1.924l-1.415-2.168l-1.141-1.943l-.14.08l-.674 7.254l-.316.37l-.728.28l-.607-.461l-.322-.747l.322-1.476l.388-1.924l.316-1.53l.285-1.9l.17-.632l-.012-.042l-.14.018l-1.432 1.967l-2.18 2.945l-1.724 1.845l-.413.164l-.716-.37l.066-.662l.401-.589l2.386-3.036l1.439-1.882l.929-1.086l-.006-.158h-.055L4.138 18.56l-1.13.146l-.485-.456l.06-.746l.231-.243l1.907-1.312Z',
    openai:
      'M20.562 10.188c.25-.688.313-1.376.25-2.063c-.062-.687-.312-1.375-.625-2c-.562-.937-1.375-1.687-2.312-2.125c-1-.437-2.063-.562-3.125-.312c-.5-.5-1.063-.938-1.688-1.25S11.687 2 11 2a5.17 5.17 0 0 0-3 .938c-.875.624-1.5 1.5-1.813 2.5c-.75.187-1.375.5-2 .875c-.562.437-1 1-1.375 1.562c-.562.938-.75 2-.625 3.063a5.44 5.44 0 0 0 1.25 2.874a4.7 4.7 0 0 0-.25 2.063c.063.688.313 1.375.625 2c.563.938 1.375 1.688 2.313 2.125c1 .438 2.062.563 3.125.313c.5.5 1.062.937 1.687 1.25S12.312 22 13 22a5.17 5.17 0 0 0 3-.937c.875-.625 1.5-1.5 1.812-2.5a4.54 4.54 0 0 0 1.938-.875c.562-.438 1.062-.938 1.375-1.563c.562-.937.75-2 .625-3.062c-.125-1.063-.5-2.063-1.188-2.876m-7.5 10.5c-1 0-1.75-.313-2.437-.875c0 0 .062-.063.125-.063l4-2.312a.5.5 0 0 0 .25-.25a.57.57 0 0 0 .062-.313V11.25l1.688 1v4.625a3.685 3.685 0 0 1-3.688 3.813M5 17.25c-.438-.75-.625-1.625-.438-2.5c0 0 .063.063.125.063l4 2.312a.56.56 0 0 0 .313.063c.125 0 .25 0 .312-.063l4.875-2.812v1.937l-4.062 2.375A3.7 3.7 0 0 1 7.312 19c-1-.25-1.812-.875-2.312-1.75M3.937 8.563a3.8 3.8 0 0 1 1.938-1.626v4.751c0 .124 0 .25.062.312a.5.5 0 0 0 .25.25l4.875 2.813l-1.687 1l-4-2.313a3.7 3.7 0 0 1-1.75-2.25c-.25-.937-.188-2.062.312-2.937M17.75 11.75l-4.875-2.812l1.687-1l4 2.312c.625.375 1.125.875 1.438 1.5s.5 1.313.437 2.063a3.7 3.7 0 0 1-.75 1.937c-.437.563-1 1-1.687 1.25v-4.75c0-.125 0-.25-.063-.312c0 0-.062-.126-.187-.188m1.687-2.5s-.062-.062-.125-.062l-4-2.313c-.125-.062-.187-.062-.312-.062s-.25 0-.313.062L9.812 9.688V7.75l4.063-2.375c.625-.375 1.312-.5 2.062-.5c.688 0 1.375.25 2 .688c.563.437 1.063 1 1.313 1.625s.312 1.375.187 2.062m-10.5 3.5l-1.687-1V7.063c0-.688.187-1.438.562-2C8.187 4.438 8.75 4 9.375 3.688a3.37 3.37 0 0 1 2.062-.313c.688.063 1.375.375 1.938.813c0 0-.063.062-.125.062l-4 2.313a.5.5 0 0 0-.25.25c-.063.125-.063.187-.063.312zm.875-2L12 9.5l2.187 1.25v2.5L12 14.5l-2.188-1.25z',
  };

  const ZH_EFFORT_PAREN_RE = /\s*[（(]\s*(超高|极高|超深|高思考|中思考|低思考|极低|最低|深度思考|思考中?|中等|高|中|低|自动)\s*[)）]/g;

  const stripTranslatedEffortSuffix = (rawText) => {
    return String(rawText || '').replace(ZH_EFFORT_PAREN_RE, '').trim();
  };

  const normalizeModelEffortLabel = (rawText) =>
    String(rawText || '').replace(ZH_EFFORT_PAREN_RE, (_, t) =>
      /超高|极高|超深/.test(t) ? ' (xhigh)' : t[0] === '中' ? ' (medium)' : t.includes('低') ? ' (low)' : t === '自动' ? ' (auto)' : ' (high)'
    );

  const readButtonLabelWithoutGlyph = (el) => {
    if (!el) return '';
    const parts = [], isG = (n) => n?.classList?.contains?.('ag-cs-model-glyph');
    const collect = (node) => {
      if (!node || isG(node)) return;
      if (node.nodeType === 3) { parts.push(node.nodeValue || ''); return; }
      if (node.childNodes?.length > 0) { for (const cn of node.childNodes) collect(cn); return; }
      if (node.children?.length > 0) {
        let nonG = 0;
        for (const ch of node.children) if (!isG(ch)) { nonG++; collect(ch); }
        if (!nonG && typeof node._text === 'string' && node._text) parts.push(node._text);
        return;
      }
      parts.push(node.textContent || '');
    };
    collect(el);
    return parts.join(' ').trim() || (el.getAttribute?.('data-model-label') || '').trim() || (el.getAttribute?.('aria-label') || '').replace(/,\s*(?:model )?cannot be changed.*$/i, '').trim();
  };

  const RE_CL = /\b(claude|anthropic|sonnet|opus|haiku)\b/;
  const RE_GPT = /\b(gpt|openai|o[134]|codex)\b/;
  const RE_DS = /\bdeepseek\b/;

  const parseModelLabelInfo = (rawText) => {
    const norm = normalizeModelEffortLabel(rawText).toLowerCase();
    const base = stripTranslatedEffortSuffix(rawText).toLowerCase();
    const isOrchestrator = /\borchestrator\b|编排|调度器/.test(base);
    let brand = 'gemini';
    if (RE_CL.test(base)) brand = 'claude';
    else if (RE_GPT.test(base) || RE_DS.test(base)) brand = 'openai';
    else if (isOrchestrator || (/\bantigravity\b/.test(base) && !/\b(gemini|neon|argon|carbon|hydrogen|flash)\b/.test(base))) brand = 'antigravity';

    const tier = /\b(gpt-oss|fixed)\b|固定/.test(norm) ? 'fixed'
      : /\b(xhigh|extra)\b|超高|极高|超深/.test(norm) ? 'xhigh'
      : /\b(high|max|thinking)\b|深度思考|高思考|思考|高/.test(norm) ? 'high'
      : /\b(low|lite|minimal)\b|低思考|极低|最低|低/.test(norm) ? 'low'
      : /\b(medium|med)\b|中思考|中等|中/.test(norm) ? 'medium'
      : isOrchestrator ? 'auto' : 'medium';
    return { brand, tier, isOrchestrator, camp: brand === 'claude' ? 'claude' : 'gemini' };
  };

  const resolveMascotCamp = (rawText) => {
    const b = stripTranslatedEffortSuffix(rawText).toLowerCase();
    return RE_CL.test(b) ? 'claude' : RE_DS.test(b) || b.includes('深度求索') ? 'deepseek' : RE_GPT.test(b) ? 'gpt' : 'gemini';
  };

  const MODEL_MENU_CAND_SEL =
    '[data-testid="model-selector-panel"], [data-ag-cs-model-submenu="1"], [data-ag-cs-orch-l2="1"], [data-testid="context-menu-submenu-popup"]';
  const MODEL_TRIG_SEL =
    '[data-testid="model-selector-trigger"], [data-testid="model-selector-orchestrator"], [data-testid="orchestrator-picker-row"], [data-ag-ui-model-row="1"], [data-ces-orch-row="1"]';
  const MODEL_FLOAT_ROOT_SEL =
    '.agy-overlay, [data-radix-popper-content-wrapper], [role="menu"], [role="listbox"]';
  const DOC_MODEL_SCAN_SEL =
    MODEL_TRIG_SEL + ', ' + MODEL_MENU_CAND_SEL + ', ' + MODEL_FLOAT_ROOT_SEL;
  const INNER_MENU_BOX_SEL =
    '[data-testid="model-selector-panel"], [data-ag-cs-model-submenu="1"], [data-ag-cs-orch-l2="1"], [data-testid="context-menu-submenu-popup"], [role="menu"], [role="listbox"]';

  const isBodyPortalRoot = (el) => {
    if (!el || el.nodeType !== 1) return false;
    const tid = String(el.getAttribute?.('data-testid') || '');
    if (tid.includes('model-selector')) return tid !== 'model-selector-trigger';
    for (const a of ['data-base-ui-portal', 'data-radix-portal', 'data-floating-ui-portal', 'data-portal', 'data-radix-popper-content-wrapper', 'data-side']) {
      if (el.hasAttribute?.(a)) return true;
    }
    const role = el.getAttribute?.('role');
    if (role === 'presentation' || role === 'menu' || role === 'listbox') return true;
    const cls = typeof el.className === 'string' ? el.className : '';
    return /\b(?:agy-overlay|portal)\b/i.test(cls);
  };

  const isModelMenuNodeVisible = (el, doc, win) => {
    if (!el || el.isConnected === false) return false;
    const view = win || doc?.defaultView || (typeof getComputedStyle === 'function' ? G : null);
    const getCs =
      typeof view?.getComputedStyle === 'function'
        ? (n) => {
            try { return view.getComputedStyle(n); } catch { return null; }
          }
        : null;
    const elVis = el.style?.getPropertyValue?.('visibility') || el.style?.visibility || '';
    for (let cur = el; cur && cur !== doc?.documentElement; cur = cur.parentElement) {
      if (cur.hidden === true || cur.hasAttribute?.('hidden') || cur.classList?.contains?.('hidden')) return false;
      if (cur !== doc?.body) {
        if (cur.getAttribute?.('aria-hidden') === 'true' || cur.getAttribute?.('data-state') === 'closed') return false;
        if (cur.hasAttribute?.('data-closed') && cur.getAttribute?.('data-closed') !== 'false') return false;
      }
      const sd = cur.style?.getPropertyValue?.('display') || cur.style?.display || '';
      const sv = cur.style?.getPropertyValue?.('visibility') || cur.style?.visibility || '';
      if (sd === 'none' || (sv === 'hidden' && (cur === el || elVis !== 'visible'))) return false;
      const cs = getCs ? getCs(cur) : null;
      if (cs) {
        if (cs.display === 'none') return false;
        if (cur === el && (cs.visibility === 'hidden' || cs.visibility === 'collapse')) return false;
      }
      if (cur === doc?.body) break;
    }
    return true;
  };

  const isModelTriggerNode = (el) => {
    if (!el) return false;
    const tid = String(el.getAttribute?.('data-testid') || '');
    if (tid.includes('model-selector') || tid === 'orchestrator-picker-row') return true;
    if (el.getAttribute?.('data-ag-ui-model-row') === '1' || el.getAttribute?.('data-ces-orch-row') === '1') return true;
    return Boolean(el.closest?.('[data-testid="model-selector-panel"], [data-ag-cs-model-submenu="1"], [data-ag-cs-orch-l2="1"]'));
  };

  const resolveNodeById = (doc, id) => {
    if (!doc || !id) return null;
    if (typeof doc.getElementById === 'function') {
      const hit = doc.getElementById(id);
      if (hit) return hit;
    }
    if (!/^[A-Za-z0-9_.:-]+$/.test(id)) return null;
    return doc.querySelector?.(`[id="${id}"]`) || null;
  };

  const belongsToModelSelector = (el, controlledTargets, doc) => {
    if (!el) return false;
    const tid = String(el.getAttribute?.('data-testid') || '');
    if (tid.includes('model-selector')) return true;
    if (el.getAttribute?.('data-ag-cs-model-submenu') === '1' || el.getAttribute?.('data-ag-cs-orch-l2') === '1') return true;
    for (let i = 0; i < controlledTargets.length; i++) {
      const t = controlledTargets[i];
      if (t === el || el.contains?.(t) || t.contains?.(el)) return true;
    }
    const lblIds = String(el.getAttribute?.('aria-labelledby') || '').trim();
    if (lblIds) {
      for (const id of lblIds.split(/\s+/)) {
        if (id && isModelTriggerNode(resolveNodeById(doc, id))) return true;
      }
    }
    if (typeof el.querySelectorAll === 'function') {
      if (el.querySelector?.('[data-ag-ui-model-row="1"], [data-ces-orch-row="1"], .ces-ag-section')) return true;
      for (const n of el.querySelectorAll('[data-testid]')) {
        const ct = String(n.getAttribute?.('data-testid') || '');
        if (ct.includes('model-selector') || ct === 'orchestrator-picker-row' || ct === 'orchestrator-picker-effort') return true;
      }
      for (const n of el.querySelectorAll('[aria-labelledby]')) {
        for (const id of String(n.getAttribute?.('aria-labelledby') || '').trim().split(/\s+/)) {
          if (id && isModelTriggerNode(resolveNodeById(doc, id))) return true;
        }
      }
    }
    return false;
  };

  const findOpenModelMenus = (doc, win) => {
    const d = doc || (typeof document !== 'undefined' ? document : null);
    if (!d || typeof d.querySelectorAll !== 'function') return { panel: null, anyMenu: null, candidates: [] };
    const controlledTargets = [];
    const collectCtrlFrom = (trig) => {
      const raw = `${trig?.getAttribute?.('aria-controls') || ''} ${trig?.getAttribute?.('aria-owns') || ''}`.trim();
      if (!raw) return;
      for (const id of raw.split(/\s+/)) {
        const t = resolveNodeById(d, id);
        if (t && !controlledTargets.includes(t)) controlledTargets.push(t);
      }
    };
    const candidates = [], floatRoots = [];
    const pushCand = (n) => { if (n && !candidates.includes(n)) candidates.push(n); };
    const pushFloat = (r) => { if (r && !floatRoots.includes(r)) floatRoots.push(r); };
    for (const el of d.querySelectorAll(DOC_MODEL_SCAN_SEL)) {
      const tid = String(el.getAttribute?.('data-testid') || '');
      const role = el.getAttribute?.('role');
      const isSubMark = el.getAttribute?.('data-ag-cs-model-submenu') === '1' || el.getAttribute?.('data-ag-cs-orch-l2') === '1';
      if (
        tid === 'model-selector-trigger' ||
        tid === 'model-selector-orchestrator' ||
        tid === 'orchestrator-picker-row' ||
        el.getAttribute?.('data-ag-ui-model-row') === '1' ||
        el.getAttribute?.('data-ces-orch-row') === '1'
      ) {
        collectCtrlFrom(el);
      }
      if (tid === 'model-selector-panel' || tid === 'context-menu-submenu-popup' || isSubMark) {
        pushCand(el);
        if (tid === 'model-selector-panel' || isSubMark) {
          for (const subTrig of el.querySelectorAll?.('[aria-controls], [aria-owns]') || []) collectCtrlFrom(subTrig);
        }
      }
      if (el.classList?.contains?.('agy-overlay') || el.hasAttribute?.('data-radix-popper-content-wrapper') || role === 'menu' || role === 'listbox') {
        pushFloat(el);
      }
    }
    for (const ch of d.body?.children || []) if (isBodyPortalRoot(ch)) pushFloat(ch);

    for (const r of floatRoots) {
      const rTid = String(r.getAttribute?.('data-testid') || '');
      const rRole = r.getAttribute?.('role');
      if (
        ((rTid.includes('model-selector') && rTid !== 'model-selector-trigger') || rRole === 'menu' || rRole === 'listbox') &&
        !r.querySelector?.(INNER_MENU_BOX_SEL)
      ) {
        pushCand(r);
      }
      for (const n of r.querySelectorAll?.('[data-testid], [role="menu"], [role="listbox"]') || []) {
        const tid = String(n.getAttribute?.('data-testid') || '');
        if (tid.includes('model-selector') && tid !== 'model-selector-trigger' && !n.closest?.('[data-testid="agent-input-box"]') && !n.closest?.('[data-testid="model-selector-panel"]')) {
          pushCand(n);
        } else {
          const nr = n.getAttribute?.('role');
          if ((nr === 'menu' || nr === 'listbox') && !n.querySelector?.(INNER_MENU_BOX_SEL)) pushCand(n);
        }
      }
    }

    for (const t of controlledTargets) {
      const inner = t.querySelector?.(INNER_MENU_BOX_SEL);
      pushCand(inner || t);
    }

    let panel = null, anyMenu = null;
    const retained = [];
    for (const c of candidates) {
      if (!belongsToModelSelector(c, controlledTargets, d)) continue;
      retained.push(c);
      if (!isModelMenuNodeVisible(c, d, win)) continue;
      if (!anyMenu) anyMenu = c;
      if (!panel && String(c.getAttribute?.('data-testid') || '') === 'model-selector-panel') panel = c;
    }
    return { panel, anyMenu, candidates: retained };
  };

  const createModelGlyphCrystalController = ({
    animatedIcons,
    isComposerRestyleEnabled,
    setAttrIfChanged,
  } = {}) => {
    let mOv = null;
    const svgProto = new Map();
    const K_CL = 'classList';
    const ga = (e, k) => e?.getAttribute?.(k);
    const sa = (e, k, v = '') => e?.setAttribute?.(k, String(v));
    const ra = (e, k) => e?.removeAttribute?.(k);
    const qs = (e, s) => e?.querySelector?.(s) || null;
    const qa = (e, s) => e?.querySelectorAll?.(s) || [];
    const cl = (e, s) => e?.closest?.(s) || null;
    const docOf = () => (typeof document !== 'undefined' ? document : null);
    const mk = (tag, cls) => {
      const e = docOf().createElement(tag);
      if (cls) e.className = cls;
      return e;
    };
    const setAttr = (el, k, v) => {
      if (!el) return;
      if (typeof setAttrIfChanged === 'function') setAttrIfChanged(el, k, v);
      else if (ga(el, k) !== v) sa(el, k, v);
    };
    const markNoTr = (el) => {
      if (!el) return el;
      const fn = G.AntigravityCodexEffortSlider?.markNoTranslate || G.__agPrismEffortCore?.markNoTranslate;
      if (fn) return fn(el);
      for (const k of ['data-ag-i18n-skip', 'data-ag-no-tr', 'data-no-translate']) sa(el, k, '1');
      sa(el, 'data-translate', 'no');
      sa(el, 'translate', 'no');
      sa(el, 'data-ag-no-i18n', '');
      el[K_CL]?.add?.('notranslate');
      return el;
    };
    const getRootHtml = () => docOf()?.documentElement || null;
    const readRootAccentTone = () => ga(getRootHtml(), 'data-ag-cs-accent') || 'follow';

    const syncModelMenuAttrs = (panel, anyMenu = panel) => {
      const h = getRootHtml(), ov = panel ? cl(panel, '.agy-overlay') : null;
      if (anyMenu) {
        h && setAttr(h, 'data-ag-cs-model-menu', '1');
        if (ov) {
          mOv && mOv !== ov && ra(mOv, 'data-ag-cs-model-overlay');
          setAttr(ov, 'data-ag-cs-model-overlay', '1');
          mOv = ov;
        } else {
          ra(mOv, 'data-ag-cs-model-overlay');
          mOv = null;
          qa(docOf(), '[data-ag-cs-model-overlay]').forEach((e) => ra(e, 'data-ag-cs-model-overlay'));
        }
      } else {
        ra(h, 'data-ag-cs-model-menu');
        ra(mOv, 'data-ag-cs-model-overlay');
        mOv = null;
        qa(docOf(), '[data-ag-cs-model-overlay]').forEach((e) => ra(e, 'data-ag-cs-model-overlay'));
      }
    };

    const cloneCachedSvgElement = (cacheKey, htmlStr) => {
      if (!htmlStr) return null;
      if (typeof HTMLTemplateElement !== 'undefined' && typeof docOf()?.createElement === 'function') {
        let proto = svgProto.get(cacheKey);
        if (!proto) {
          const tpl = mk('template');
          tpl.innerHTML = htmlStr;
          proto = tpl.content ? tpl.content.firstElementChild || tpl.content.firstChild : null;
          if (proto?.cloneNode) {
            if (svgProto.size > 64) svgProto.clear();
            svgProto.set(cacheKey, proto);
          }
        }
        if (proto?.cloneNode) return proto.cloneNode(true);
      }
      const tmp = mk('span');
      tmp.innerHTML = htmlStr;
      return tmp.firstElementChild || tmp.firstChild || null;
    };

    const parseModelTriggerInfo = (btn) => {
      const raw = readButtonLabelWithoutGlyph(btn);
      const info = parseModelLabelInfo(raw);
      info.mascotCamp = resolveMascotCamp(raw);
      if (info.isOrchestrator && ga(btn, 'data-ces-orch-b') === 'claude') {
        info.brand = info.camp = info.mascotCamp = 'claude';
      }
      return info;
    };

    const svgW = (cls, sz, vb, inner) =>
      `<svg${cls ? ` class="${cls}"` : ''} width="${sz}" height="${sz}" viewBox="${vb}" fill="none" aria-hidden="true">${inner}</svg>`;

    const renderSparkSvg = (size = 16, tier = 'auto', monochrome = false, className = '') => {
      const extSvg = animatedIcons?.renderGoogleSparkOrbitSvg?.({ size, tier, monochrome, className });
      if (extSvg) return extSvg;
      return svgW(
        className,
        size,
        '0 0 24 24',
        `<path d="M12 1.2c.25 0 .47.17.53.41c.21.79.48 1.56.8 2.31c1.23 2.86 3.39 5.02 6.25 6.25c.75.32 1.52.59 2.31.8c.24.06.41.28.41.53s-.17.47-.41.53a16 16 0 0 0-2.31.8c-2.86 1.23-5.02 3.39-6.25 6.25c-.32.75-.59 1.52-.8 2.31a.55.55 0 0 1-.53.41a.55.55 0 0 1-.53-.41a16 16 0 0 0-.8-2.31c-1.23-2.86-3.39-5.02-6.25-6.25a16 16 0 0 0-2.31-.8A.55.55 0 0 1 1.2 12c0-.25.17-.47.41-.53c.79-.21 1.56-.48 2.31-.8c2.86-1.23 5.02-3.39 6.25-6.25c.32-.75.59-1.52.8-2.31c.06-.24.28-.41.53-.41Z" fill="${monochrome ? 'currentColor' : '#669DF6'}"/>`
      );
    };

    const buildBrandMarkSvg = (brand, size = 14, tier = 'auto', monochrome = false) => {
      const useMono = !!(monochrome || readRootAccentTone() === 'mono');
      if (brand === 'antigravity') return renderSparkSvg(size, tier, useMono, '');
      return svgW('', size, '0 0 24 24', `<path d="${BRAND_PATHS[brand] || BRAND_PATHS.gemini}" fill="currentColor" fill-rule="evenodd"/>`);
    };

    const syncModelGlyphOnButton = (modelBtn) => {
      if (!modelBtn) return null;
      qa(modelBtn, '.ag-cs-effort-badge, [data-ag-cs-effort]').forEach((el) => {
        ra(el, 'data-ag-cs-effort');
        el[K_CL]?.remove?.('ag-cs-effort-badge');
      });

      const info = parseModelTriggerInfo(modelBtn);
      if (typeof isComposerRestyleEnabled === 'function' && !isComposerRestyleEnabled()) {
        qa(modelBtn, '.ag-cs-model-glyph').forEach((n) => n.remove());
        return info;
      }

      let glyph = qs(modelBtn, '.ag-cs-model-glyph');
      if (!glyph) {
        glyph = mk('span', 'ag-cs-model-glyph');
        sa(glyph, 'data-icon', '1');
        sa(glyph, 'aria-hidden', 'true');
        sa(glyph, 'data-ag-owned', '1');
        markNoTr(glyph);
      } else {
        while (glyph.firstChild) glyph.removeChild(glyph.firstChild);
        glyph[K_CL]?.remove?.('is-pulsing');
        ra(glyph, 'data-mono');
        markNoTr(glyph);
      }
      setAttr(glyph, 'data-brand', info.brand);
      setAttr(glyph, 'data-tier', info.tier);
      if (modelBtn.firstChild !== glyph) modelBtn.insertBefore(glyph, modelBtn.firstChild);
      return info;
    };

    const clearPanelRowGlyphs = (rootNode = docOf()) => {
      qa(rootNode, '.ag-cs-panel-row-glyph, [data-testid="orchestrator-effort-bar"], canvas[data-orch-crystal-canvas="true"]').forEach((n) => n.remove());
    };

    const syncPanelRowGlyphs = (panel) => {
      if (panel) clearPanelRowGlyphs(panel);
    };

    const teardownCrystalMount = () => {
      clearPanelRowGlyphs();
      syncModelMenuAttrs(null);
      mOv = null;
    };

    const syncModelSelectorPanel = () => {
      const d = docOf();
      const { panel, anyMenu } = findOpenModelMenus(d, d?.defaultView || G);
      syncModelMenuAttrs(panel, anyMenu);
      const rawPanel = panel || qs(d, '[data-testid="model-selector-panel"]');
      if (!rawPanel) {
        clearPanelRowGlyphs();
        return;
      }
      ra(rawPanel, 'data-ag-cs-orch-active');
      clearPanelRowGlyphs(rawPanel);
    };

    return {
      readButtonLabelWithoutGlyph,
      stripTranslatedEffortSuffix,
      normalizeModelEffortLabel,
      parseModelLabelInfo,
      resolveMascotCamp,
      findOpenModelMenus,
      parseModelTriggerInfo,
      renderSparkSvg,
      buildBrandMarkSvg,
      cloneCachedSvgElement,
      syncModelGlyphOnButton,
      syncPanelRowGlyphs,
      clearPanelRowGlyphs,
      teardownCrystalMount,
      syncModelSelectorPanel,
      getActiveCrystalTrack: () => null,
      setCrystalPointerClient: () => {},
    };
  };

  const api = {
    BRAND_PATHS,
    readButtonLabelWithoutGlyph,
    stripTranslatedEffortSuffix,
    normalizeModelEffortLabel,
    parseModelLabelInfo,
    resolveMascotCamp,
    findOpenModelMenus,
    createModelGlyphCrystalController,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  G.__agPrismModelGlyphCrystal = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
