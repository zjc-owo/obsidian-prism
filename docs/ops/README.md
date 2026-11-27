# Obsidian Prism — Direction A Redesign Ops & Foundation

This repository is a personal fork of upstream `RMvdesi/obsidian-prism` for the **Direction A ("Native Blend")** redesign.

## Design Principles (Direction A)

1. **One Neutral Material**: UI surfaces sit on clean neutral layers (`--ag-ui-bg` / `--ag-ui-surface-1` / `--ag-ui-surface-2`) separated by 1px hairline borders and neutral pop shadows — zero rainbow borders, zero colored glows (explicit single-component exception below: the reasoning-effort segmented control thumb `.ces-seg-thumb`), zero ambient background shaders.
2. **One Model-Camp Accent**: Each active model family maps to a single restrained accent (`--ag-ui-accent`, 12% `--ag-ui-accent-soft`, 32% `--ag-ui-accent-border`), written globally to `<html data-ag-cs-model-camp>` and per split pane to `[data-ag-ui-camp]` (leaving legacy `[data-ag-cs-pane-camp]` untouched for existing thinking-spark compatibility).
3. **Tabular Numerals**: Metrics, counters, and telemetry figures align cleanly via `--ag-ui-font-num: tabular-nums` and `.ag-ui-tabular`.
4. **Never Block Prose**: Overlays, menus, status bars, and mascots never obscure conversation text or composer input.

## `--ag-ui-*` Design Tokens

Defined in [style.css](../../style.css) (after the root palette block, before business rules), supporting `html[data-ag-cs-theme="light"]`, `html>body:is(.theme-light,.light-theme,.light)`, and `data-ag-cs-palette="host"` (`color-mix` derived from host `--background` / `--card` / `--foreground` on both `html` and `body` with fallback values):

| Token | Dark Default | Light Default | Notes |
| --- | --- | --- | --- |
| `--ag-ui-bg` | `#0E0E11` | `#F7F7F8` | Canvas background (`host`: `--background`) |
| `--ag-ui-surface-1` | `#17171B` | `#FFFFFF` | Primary surface (`host`: `--card`) |
| `--ag-ui-surface-2` | `#1C1C21` | `#FFFFFF` | Elevated surface (`host`: `color-mix` card + fg) |
| `--ag-ui-border` | `rgba(255,255,255,.08)` | `rgba(0,0,0,.08)` | 1px subtle border |
| `--ag-ui-border-strong` | `rgba(255,255,255,.14)` | `rgba(0,0,0,.14)` | Interactive/focus hairline |
| `--ag-ui-hover` | `rgba(255,255,255,.06)` | `rgba(0,0,0,.04)` | Neutral hover wash |
| `--ag-ui-fg` | `#EDEDEF` | `#18181B` | Primary text |
| `--ag-ui-fg-secondary` | `#A1A1AA` | `#52525B` | Secondary text |
| `--ag-ui-fg-muted` | `#8E8E97` | `#6B6B74` | Muted text (`>= 4.5:1` on `surface-1`) |
| `--ag-ui-accent-soft` | `12%` `color-mix` | `12%` `color-mix` | Recomputed per `[data-ag-ui-camp]` |
| `--ag-ui-accent-border` | `32%` `color-mix` | `32%` `color-mix` | Recomputed per `[data-ag-ui-camp]` |
| `--ag-ui-accent-fg` | `#0E0E11` | `#FFFFFF` | High-contrast text on solid accent |
| `--ag-ui-warn` | `#E2A336` | `#A86200` | Restrained amber warning (`>= 4.5:1` on surface-2 / `#FFFFFF`) |
| `--ag-ui-danger` | `#E06C65` | `#C93B3B` | Restrained critical red (`>= 4.5:1` on surface-2 / `#FFFFFF`) |
| `--ag-ui-font-sans` | `'Google Sans Flex','Google Sans','PingFang SC','Noto Sans SC','Inter',-apple-system,system-ui,sans-serif` | same | Matches Antigravity host UI font (`Google Sans Flex`, lower x-height than `Inter`) |
| `--ag-ui-font-num` | `tabular-nums` | same | Plus `.ag-ui-tabular` helper class |
| `--ag-ui-fs-title` | `12.5px` | same | Popover / section titles (paired with `--ag-ui-fw-strong`) |
| `--ag-ui-fs-body` | `12px` | same | Body text, rows, controls, buttons (paired with `--ag-ui-fw-medium`; names use `500`) |
| `--ag-ui-fs-meta` | `11px` | same | Secondary metadata (weekly remaining, subagent row, cache hit, model descriptions, `tok/s`) |
| `--ag-ui-fs-micro` | `10.5px` | same | Reserved micro label token |
| `--ag-ui-fw-strong` | `550` | same | Restrained title weight matching host Google Sans Flex hierarchy |
| `--ag-ui-fw-medium` | `450` | same | Medium UI button / action weight (names use `500`) |
| `--ag-ui-r-sm / md / lg` | `8px / 12px / 14px` | same | Border radii |
| `--ag-ui-shadow-pop` | `0 12px 32px rgba(0,0,0,.45)` | `0 12px 32px rgba(0,0,0,.12)` | Neutral popover elevation (zero glow) |

### Model-Camp Accents (`data-ag-cs-model-camp` & `data-ag-ui-camp`)

| Camp | Dark `--ag-ui-accent` | Light `--ag-ui-accent` (`>= 3:1` on `#FFFFFF`) |
| --- | --- | --- |
| `gemini` | `#6EA0F7` | `#2F6BD8` |
| `claude` | `#E08A5F` | `#C2603A` |
| `openai` | `#5FB98E` | `#2E8B62` |
| `deepseek` | `#8B96F8` | `#4F5BD5` |
| `antigravity` (default/other) | `#6EA0F7` | `#2F6BD8` |

## Redesign Batch Roadmap

- **Batch 1 (Done — Foundation)**: Removed Periodic Model Picker (Ch8) and ambient background shader/canvas effects, reclaimed ~95 KB of Ch1 headroom, introduced the `--ag-ui-*` token layer, and synced `data-ag-cs-model-camp` / `[data-ag-ui-camp]` in [ui-runtime.js](../../ui-runtime.js).
- **Batch 2 (Done — Model Menu & 5-Level Reasoning Effort)**: Extracted the core bridge helpers (`_rdAgFiber`, `_commitAgOpt`, `effortMemory`, 5-slot mapping, i18n, and HostText utilities) into [vendor/effort-slider/effort-core.js](../../vendor/effort-slider/effort-core.js) while keeping panel and submenu interception (`_bindPnl`, `_bdSub`) in [vendor/effort-slider/upstream-client.js](../../vendor/effort-slider/upstream-client.js); replaced the slider, inline `<style>` tags, and WebGL crystal bar ([crystal-prism-core.js](../../crystal-prism-core.js) deleted) with a neutral Direction A model list and 5-level segmented control in [style.css](../../style.css); removed the visible trigger glyph/dot in the composer model button (`.ag-cs-model-glyph{display:none !important;}` while preserving `model-glyph-crystal.js`'s API and camp accent syncing on `<html>` for popovers/menus); retired `ambientIntensity`.
- **Batch 3 (Done — Composer Bottom Bar & Context Popover)**: Rewrote [pulse-vial-bridge.js](../../pulse-vial-bridge.js) as a readable, uncompressed data adapter and redesigned [vendor/pulse-dashboard/inline-fallback.js](../../vendor/pulse-dashboard/inline-fallback.js) to Direction A; retired [vial-core.js](../../vial-core.js), estimated 3-segment context splits (`computeLayerRatios`), dead `data-ag-cs-prism-box` / `data-ag-cs-prism-mirror` stamping, and `agCs.pulseVialMode.v1`; tightened Batch 2 model-menu live-DOM heuristics.
- **Batch 3.5 (Done — Typography, Trigger Dot, Quota Label & Model Menu Spacing Calibration)**: Aligned `--ag-ui-font-sans` to lead with Antigravity's native `'Google Sans Flex'` (avoiding `Inter`'s larger x-height and heavier optical weight vs host UI); added shared dark/light typography tokens (`--ag-ui-fs-title` `12.5px`, `--ag-ui-fs-body` `12px`, `--ag-ui-fs-meta` `11px`, `--ag-ui-fs-micro` `10.5px`, `--ag-ui-fw-strong` `550`, `--ag-ui-fw-medium` `450`); migrated Batch 1–3 UI rules in [style.css](../../style.css), [vendor/pulse-dashboard/inline-fallback.js](../../vendor/pulse-dashboard/inline-fallback.js), [pulse-vial-bridge.js](../../pulse-vial-bridge.js), and the home studio panel typography (`.ag-cs-home-*`, switching numerals/ticks from monospace to `--ag-ui-font-sans` + `tabular-nums`, tightening `.ag-cs-home-stat` padding/gap by 2px) onto these tokens; tightened compact geometry (popover `280px` / `12px` padding / `8px` gap / `4px` quota item gap / `5px` context bar / `3px` quota bar; bottom bar `26px` pill / `13px` ring at `1.6px` stroke; model menu `30px` model & host action rows with `3px 10px` padding and `0px` inter-row gap/margin, `4px` vertical padding on `"Model"` group headings, tightened `2px/3px` separators, `24px` segmented buttons at `11.5px` / `15px` header line-height / `12px` checkmark; `28px` composer model trigger with hidden `.ag-cs-model-glyph` and symmetric `10px` left / `8px` right padding); updated `quotaGroupLabel` in [usage-core.js](../../usage-core.js) and [pulse-vial-bridge.js](../../pulse-vial-bridge.js) to inspect `group.id` and `group.name` first so general Gemini pools whose windows/descriptions mention Argon display as `Gemini` rather than `Gemini (Argon)` while keeping `quotaGroupKind` intact for `chooseQuotaGroup`.
- **Effort Glow & Codex Click Interaction (Done — Sliding Thumb A "Slide-Glow" + Click-to-Select)**: Upgraded the 5-level reasoning-effort segmented control (`role="radiogroup"` / `role="radio"`, roving `tabindex`) in [vendor/effort-slider/upstream-client.js](../../vendor/effort-slider/upstream-client.js) and [style.css](../../style.css) to use an independent `aria-hidden="true"` sliding thumb (`.ces-seg-thumb`) positioned purely via CSS variables (`--ces-seg-i`, `width: calc((100% - 12px) / 5)`, `translateX(calc(var(--ces-seg-i) * (100% + 2px)))`, zero forced reflow, 0 idle rAF/timers), scaling a 3-layer camp-accent glow by `--lv` (`0 / 0.15 / 0.33 / 0.67 / 1`, light theme `0.6x` opacity) with a one-shot 700ms sweep (`::after`, removed on `animationend`) strictly on user click/keyboard changes; switched normal multi-effort model rows to Codex-style click-and-close that carries the currently selected 5-level slot over to the target model (using the full set of committable host tiers) in a single `_commitAgOpt(..., keepOpen=false)` + `setIsOpen(false)`, while keeping Orchestrator row clicks open for L2 planner selection.
- **Batch 4**: Side-by-side thought translation card.
- **Batch 5**: Home studio dashboard.
- **Batch 6**: Single mascot cleanup & anti-occlusion geometry.

### Batch 2: 5-Level Reasoning Effort Mapping

The host exposes `off / minimal / low / medium / high / xhigh / max` plus `auto / fixed` depending on model:

- **Auto (`自动`)** -> `auto`; disabled when the model does not support `auto`.
- **Low (`低`)** -> `low`; falls back to `minimal` only when `low` is unsupported.
- **Medium (`中`)** -> `medium`.
- **High (`高`)** -> `high`.
- **Max (`极高`)** -> highest tier above `high` supported by the model (`max` preferred, then `xhigh`).
- Unsupported segments render disabled (`disabled` + `aria-disabled="true"`) with a localized "Not supported by this model" tooltip (`该模型不支持`). `off` never appears as a segment.
- `fixed`-only models disable all 5 segments and display localized `Fixed` (`固定`) on the right.
- If the host is currently on a tier outside the 5 mapped slots (e.g. `off`, or `minimal` when `low` is also supported), the right-hand label displays the host tier faithfully and no segment is highlighted.
- Orchestrator planners (`orchestrator-picker-effort` / `orchestratorPlanners`) share the exact same 5-level segmented control. Switching a tier via click or keyboard (`role="radiogroup"`, `ArrowLeft`/`ArrowRight`/`Home`/`End` skipping unsupported tiers) takes effect immediately without closing the menu and persists via `localStorage['ag.prism.effortMemory.v1']`.
- **Sliding Thumb A ("Slide-Glow") & Direction A Glow Exception**:
  - **Direction A Exception**: While Direction A enforces zero colored glow across general surfaces, cards, popovers, and borders, the user explicitly approved a single localized exception **strictly on the reasoning-effort segmented control's active thumb (`.ces-seg-thumb`)** (shared by both normal models and Orchestrator).
  - **Geometry & Zero-Reflow Positioning**: Preserves Batch 3.5 dimensions (`2px` track padding, `2px` gap, `24px` height, `11.5px` font, `6px` thumb radius). An `aria-hidden="true"` `.ces-seg-thumb` sits at `z-index: 0` beneath transparent `.ces-seg-btn` labels (`z-index: 1`), sized `calc((100% - 12px) / 5)` and translated by `translateX(calc(var(--ces-seg-i) * (100% + 2px)))` (`420ms cubic-bezier(.22,1.25,.36,1)` transform, `300ms ease` box-shadow). Initial render computes `--ces-seg-i` and `--lv` before DOM insertion so opening the menu snaps directly into position on frame 1 (zero slide-in from index 0).
  - **3-Layer Camp-Accent Glow (`--lv`)**: Dark thumb surface `rgba(255,255,255,.12)` (light `#FFFFFF`), `--lv` takes `0` (`auto`), `0.15` (`low`), `0.33` (`medium`), `0.67` (`high`), `1` (`max`). Box-shadow combines (1) `inset 0 1px 0 rgba(255,255,255,.10)`, (2) 1px `--ag-ui-accent` outline at `18% + 22% * var(--lv)`, and (3) bottom soft glow `0 4px 14px -4px` at `25% + 45% * var(--lv)`. Light theme multiplies layers 2 & 3 alpha by `0.6` (`--ces-glow-k: .6`).
  - **One-Shot Sweep & 0fps Idle**: `.ces-seg-thumb::after` (`linear-gradient(105deg, transparent 35%, color-mix(in srgb, #fff 32%, var(--ag-ui-accent)) 50%, transparent 65%)`, `background-size: 260% 100%`) plays a single `700ms` right-to-left sweep (`opacity: 0 -> .55 -> 0`, `iteration 1`, zero `infinite`, zero rAF/timers) **only** on user-initiated click/keyboard switches (never on menu open, host external sync, or model switches) and clears `.is-sweeping` on `animationend`, `animationcancel` (pseudo-element `::after` / active sweep name matched), host sync / model switch, or menu hide/close. Under `prefers-reduced-motion: reduce`, slide transition and sweep animation are disabled (`transition: none; animation: none`) while the static 3-layer glow remains.
  - **Hidden/Locked States**: `.ces-seg-thumb` hides (`display: none` / `hidden`) whenever the active tier is outside the 5 slots or the model is `fixed`-only (with all 5 buttons disabled).
- **Codex-Style Click Interaction**:
  - **Click Effort Segment**: Commits the new tier for the current model immediately (`keepOpen=true`), keeps the menu open, slides the thumb, plays one sweep, and updates `effortMemory`.
  - **Click Normal Model Row** switches the model and carries over the selected effort in **one** `_commitAgOpt(..., keepOpen=false)` call. After a successful commit, it records the submitted tier in `effortMemory` and closes the menu with `setIsOpen(false)`.
    - **Carry-over.** Low uses `low`, then `minimal`, then the closest tier to `low`. Medium and High use the closest tier to `medium` and `high` respectively. Max uses the highest committable tier above `high` (`max` before `xhigh)), or the highest committable non-`off` tier on the ladder. Auto uses `auto` when committable.
    - **Fallback order.** When the source is outside the five slots or the target lacks `auto` for an Auto source, use (1) the target model's remembered tier, (2) its host group or option default, then (3) the closest tier to `medium`. The remembered and host default tiers are eligible whenever committable, including `off`.
    - **Nearest tier.** Measure index distance in `AG_EFFORT_ORDER` across all committable ladder tiers, excluding disabled options, and favor the higher tier on a tie. Automatic ladder selection skips `off` unless it is the only committable tier.
    - **Fail-open gate.** Effort group rows require a host model-write function (`_canCm`), a menu close callback (`setIsOpen`) and a committable tier. Missing prerequisites and synchronous commit errors leave the native click path available. Disabled and already selected rows pass through. A fixed-only model switches through the native handler without an effort tier.
  - **Click Orchestrator Row**: Preserves existing behavior (switches to Orchestrator with `keepOpen=true` so its L2 planner submenu stays accessible).
- **Intentional bottom-layer deviations vs `main`**:
  - `_EFF_V`, `AG_MODEL_LABEL_RE`, `_L3_RE`, and `_mPlan` now recognize `auto` so models exposing `(Auto)` group into their model family and participate in the 5-level `Auto` slot (instead of being treated as standalone ungrouped items).
  - `localStorage['ag.prism.effortMemory.v1']` now accepts and persists `'auto'` alongside legacy effort keys while staying backwards-compatible with pre-Batch-2 entries without `'auto'`.
  - `_commitAgOpt`'s catch block no longer calls `tracePush` (keeps `effort-core.js` free of runtime telemetry globals).
  - Trigger button localized effort labels (`模型名 · 高`) are rendered purely in the presentation layer via `data-ces-eff-label` / `data-ces-orch-eff-label` + CSS `::after` (`\0020\00B7\0020` with empty alt text `/ ""`), never writing localized text into host DOM text nodes; only `main`'s existing optimistic English sync (`AG_EFFORT_LABELS`) is preserved for `selMatch`, `readButtonLabelWithoutGlyph`, and React 19 HostText safety.
  - Model row trailing icons are tagged in JS (`data-ag-ui-row-check="1"` / `data-ag-ui-row-chevron="1"`, with `data-ag-ui-row-check="host"` on the row when the host provides a check span) rather than relying on fragile Tailwind `can-hover:` or `lucide-*` class names. Heuristics only infer by position/state when trailing icons match known Material/lucide check/chevron geometry or class signatures (using `/\blucide-check(?![\w-])/` so compound Lucide classes such as `lucide-circle-check`, `lucide-check-circle`, `lucide-check-check`, and `lucide-circle-check-big` are classified as `"other"` and never hidden or recolored; locks/warnings/external links are likewise untouched), and direct child `<svg>` chevrons on L2 planner rows are accepted alongside wrapped `<span>` chevrons. On all selected model rows (including single-model items and L2 planner rows), the host checkmark stays visible on hover/focus/highlighted in `--ag-ui-accent` at `12px`, while optimistic selection preserves `data-ag-ui-row-check="host"` on rows with existing host checkmark geometry to prevent a transient `10px -> 34px` padding jump before React commits. The live Orchestrator title (`[data-testid="model-selector-orchestrator"]>span>span.shrink-0:first-child`) shares the `--ag-ui-fs-body` (`12px`) / `500` / `--ag-ui-fg` weight of regular model rows while its secondary model subtitle uses `--ag-ui-fs-meta` (`11px`) / `--ag-ui-fg-secondary`.

### Batch 3 & 3.5: Composer Bottom Bar, Context Popover & Typography Calibration

- **Data Layer Unchanged**: Daemon/sidecar `MetricsStore`, `AntigravityClient`, `renderer-rpc-adapter`, `__agPrismMetricsCall`, polling cadence (`4s` fallback, `2s` popover open, `3s` popover closed, suspended on blur/hidden), and [usage-core.js](../../usage-core.js) (`chooseQuotaGroup`, `quotaWindows`, `quotaForecast`) remain intact.
- **Bottom Bar & Decoupled Narrow Collapse**: Mounted in `.agy-composer-footer` / `[data-testid="input-box-bottom-toolbar"]` (hidden on `.agy-home`). Retains only two controls:
  - **Speed**: plain `--ag-ui-fs-meta` (`11px`) `--ag-ui-fg-muted` `tabular-nums` text (`71.9 tok/s`, or `—` when idle), clicking opens the speed popover.
  - **Context pill**: `26px` tall, `13px` radius, `0 8px 0 6px` padding, borderless `--ag-ui-hover` background, containing a `13px` SVG ring (`1.6px` stroke, `--ag-ui-accent` fill over `--ag-ui-border` track) + `--ag-ui-fs-body` (`12px`) / `500` `--ag-ui-fg` tabular percentage and localized `aria-label` (`上下文已用 46%`). Clicking opens the context popover.
  - Legacy cache / 5-hour / weekly chips are removed from the bottom bar and moved into the context popover. Two decoupled tier ladders with `+12px` hysteresis and single-frame `requestAnimationFrame` resize coalescing (0 rAF when idle/blurred):
    - **Host toolbar (`footer[data-t]`)**: preserves `main`'s 5-tier ladder `[640, 515, 450, 395, 345]` (`< 640px` `data-t~="1"` folds model label; `< 515px` `data-t~="2"` folds permissions / side-question labels; `< 345px` `data-t~="5"` tightens footer gap). Cleaned exclusively by `inline-fallback.js`'s `clrTier`/`detachTierRec` (not `REMOVE_EXPRESSION` global attr sweep so unrelated host `data-t` attributes are spared).
    - **Pulse bar (`bar[data-ag-ui-tier]`)**: consumed strictly inside Shadow DOM — `< 450px` (`data-ag-ui-tier="1"`) hides `tok/s`; `< 345px` (`data-ag-ui-tier="1 2"`) collapses the context pill to the `26x26` ring alone (`min-width: 26px`).
- **Context & Speed Popovers**: Rendered in open Shadow DOM consuming `--ag-ui-*` tokens directly (`--ag-ui-surface-2`, `1px` `--ag-ui-border`, `--ag-ui-r-md`, `--ag-ui-shadow-pop`, `12px` padding, `8px` gap, `min(280px, calc(100vw - 24px))`, `--ag-ui-font-sans`, `tabular-nums`, zero monospace, zero `innerHTML`, lazy closed-card rendering that still paints immediately on popover open even when paused/blurred, self-write `textObs` suppression, 0fps idle/blurred):
  - **Context popover**: header (`上下文 46%` at `--ag-ui-fs-title` `12.5px` / `--ag-ui-fw-strong` `550` with `--ag-ui-accent` percent + `238.1k / 512k` right-aligned at `--ag-ui-fs-body` `12px`) -> single `5px`/`2.5px`-radius `--ag-ui-accent` bar (no estimated 3-segment split or legend) -> optional `--ag-ui-fs-meta` (`11px`) `--ag-ui-fg-muted` subagent usage line (`主会话 1.2M · 子代理(6) 440k` / `Main 1.2M · Subagents(6) 440k`, or short `子代理 · N` / `Subagents · N` when token totals are `0`, preserving previous `taskUsage` if omitted and shown only when `taskUsage.subagents > 0`) -> `1px` divider -> `5 小时额度` header at `--ag-ui-fs-title`/`550` (switches to `周额度` / `Weekly quota` when all groups are weekly-only) + optional `--ag-ui-fs-meta` `缓存命中 xx.x%` (hidden when absent) -> per-group rows at `--ag-ui-fs-body` (`4px` inner gap, `name` weight `500` + explicit remaining wording `剩 82% · 1 小时 48 分后重置` / `82% left · resets in 1h 48m`, neutral `3px` `--ag-ui-fg-secondary` bar, optional `--ag-ui-fs-meta` muted `本周剩 64%` / `Weekly 64% left`; weekly-only groups label rows with the weekly template and `data-window="weekly"`) -> low-key `/compact` text button at `--ag-ui-fs-body`/`--ag-ui-fw-medium` (`450`) when `>= 80%` preserving original insert/clipboard behavior.
  - **`clampCard` Infinite Loop Fix (pre-existing on `main`)**: Opening a popover in a narrow composer previously caused a renderer hang because `clampCard()` read `getBoundingClientRect().left` (which already included `translateX(var(--pv-cx))`) and wrote `--pv-cx` on `style`, which re-triggered `cardObs` observing `style` in an infinite microtask loop. Fixed by subtracting the current `--pv-cx` before clamping, skipping no-op writes, and removing `'style'` from `cardObs`'s `attributeFilter` (keeping `['hidden']` + `toggle` / `card` events).
  - **Semantic Reminder Colors (zero glow/animation)**: Context `data-pv-warn="1"` (`>= 80%` in / `<= 78%` out hysteresis) switches ring fill, pill `%`, title `%`, and bar fill to `--ag-ui-warn`; `data-pv-crit="1"` (`>= 85%`) switches them to `--ag-ui-danger`. Quota rows at `<= 15%` remaining stamp `data-quota-low="1"` and switch their right-hand text and `3px` bar fill to `--ag-ui-warn` (all other rows stay neutral).
  - **External Pulse Dashboard Host Compatibility**: For non-native `[data-ag-pulse-bar="true"]` hosts (`vendor/pulse-dashboard/compat/inline-widget.cjs`), [pulse-vial-bridge.js](../../pulse-vial-bridge.js) appends `EXTERNAL_OVERRIDE_CSS` so native `.context-hero` / `.context-hero-row` / `.quota-bar-head` / `.quota-details` yield cleanly without deleting external DOM nodes or duplicating popover content, and stamps full anti-translation attributes on injected `.ctx-h`, `.ctx-sub`, `.ctx-s`, `.q-sec`, and `.pv-cmp`.
  - **Speed popover**: title at `--ag-ui-fs-title`/`550` and 2-column `<dl>` at `--ag-ui-fs-body` (`tok/s`, `TTFT`, active model).
  - **i18n & `getUiStrings` normalization**: All composer strings are localized across all 8 languages + `yue -> zh-CN` in [i18n-locales.js](../../i18n-locales.js) with parity-tested built-in fallback tables in [pulse-vial-bridge.js](../../pulse-vial-bridge.js) and [vendor/pulse-dashboard/inline-fallback.js](../../vendor/pulse-dashboard/inline-fallback.js) (keeping `CH1_RUNTIME_UI_KEYS` unchanged so same-hash hot-refresh stays within the `6,600 B` ratchet). Note: `getUiStrings(lang)` in [i18n-locales.js](../../i18n-locales.js) now normalizes language IDs via `resolveLangId()` (so aliases like `zh`, `yue`, and `zh-Hans` resolve to `zh-CN` rather than falling back to English).
- **Retired Modules, Attributes, and Keys**:
  - Deleted `vial-core.js` (WebGL2/2D fluid vial) and `test/vial-core.test.mjs`; removed from Ch1 `RUNTIME_PARTS`; added `__agVialCore`, shadow-root-only `shadowSelectors` (`canvas[data-vial-canvas="true"]`, `.pv-rail`, `.pv-bw`, `.pv-btn` — never queried against document-level DOM to avoid colliding with host/extension classes), and retired attributes to `LEGACY_RETIRED_CLEANUP` in [cdp.js](../../cdp.js) (covering inject, same-hash refresh, and uninstall); `REMOVE_EXPRESSION` also cleans `data-pv-crit`, `data-ag-ui-tier`, and inline `--pv-pct`.
  - Removed estimated 3-segment context breakdown (`computeLayerRatios` / `cR`).
  - Removed dead `data-ag-cs-prism-box` and `data-ag-cs-prism-mirror` stamping from [stream-choreography.js](../../stream-choreography.js), [ui-runtime.js](../../ui-runtime.js), and [style.css](../../style.css) (cleanup retained in `REMOVE_EXPRESSION` / `LEGACY_RETIRED_CLEANUP`).
  - Retired `localStorage['agCs.pulseVialMode.v1']` (silently ignored in runtime; key remains in `PRISM_STORAGE_KEYS` so uninstall `purgeData` still removes legacy entries).
- **Budgets & Measurements**:
  - After Batch 3.5 typography, home-panel font alignment, trigger-dot removal, quota-label, and model-menu spacing calibration, [pulse-vial-bridge.js](../../pulse-vial-bridge.js) measures **`44,858 B`** (`<= 45,000 B` cap, readable uncompressed rewrite with external override CSS, warn/danger colors, and subagent row).
  - Total Ch1 (`buildInjectExpression`) measures **`395,793 B`** after Effort Glow + Codex click-interaction (up `+5,293 B` from Batch 3.5's `390,500 B`, well under the tightened **`< 450,000 B`** cap).
  - Same-hash config refresh payloads remain **`2,631 B`** (small, `< 4,096 B`) and **`6,459 B`** (full default config max `ja/auto`, `< 6,600 B`).

## Local Verification & Workbench Preview

```bash
# Fast hygiene gates & unit tests
npm run test:gates
npm run test:fast

# Direction A token, model-camp, model-menu, and composer contract tests
node --test test/direction-a-tokens.test.mjs test/direction-a-model-menu.test.mjs test/direction-a-composer.test.mjs

# Full test suite (note: v107-beta2-thought-proxy SOCKS5 test may fail under local proxy env)
npm test

# Local UI workbench preview (open http://127.0.0.1:4319/replica.html or /model-menu-mock.html)
npm run workbench
```

## Runtime Focus and Upgrade

- Pointer movement over a visible unfocused window clears `data-ag-cs-win-blur` immediately so sidebar activity can animate. While the window stays unfocused, movement re-arms the 1.2 s blur timer at most once per 400 ms. The mascot rig checks document focus (`document.hasFocus()` when available, falling back to `data-ag-cs-win-blur` otherwise) and native focus events independently, keeps its heartbeat paused while dozing in an unfocused window (including on hover), and reconciles its focus latch when focus or visibility returns. Hidden documents ignore pointer wakeups.
- Legacy Ch8, background effects, crystal bar (`crystal-prism-core.js`), fluid vial (`vial-core.js`, `__agVialCore`, shadow `canvas[data-vial-canvas="true"]`, `.pv-rail`/`.pv-bw`/`.pv-btn`), inline effort slider styles, `data-ag-cs-ambient`, and dead `data-ag-cs-prism-box`/`data-ag-cs-prism-mirror` attributes are cleaned up during injection, including the first injection in each document (probing open shadow roots of telemetry bars as well), during uninstall, and when revoking the old Ch8 registration. Injection installs a document-local check for same-hash refreshes. The check runs cleanup when it detects a retired global, DOM node or attribute, including when the old script registration ID is already missing. The old main runtime's `destroy()` releases its closed-over controllers before orphan cleanup. Orphan canvases shrink to zero before WebGL context release.
- A same-hash config refresh carries the document-local check call. The UTF-8 payload budget is under 4,096 B for a small config and under 6,600 B for the full default config with the largest runtime locale slice and a maximum safe integer ack epoch (6,600 B is kept as the Batch 1–3 ratchet; raise it deliberately when later batches add new config keys or locale strings). After Batch 3, the fixtures measured 2,631 B and 6,459 B respectively, with Japanese and the English fallback producing the largest payload in auto mode.

## Known Tradeoffs

- **Crystal bar & near-field hover glow (`crystal-prism-core.js`, `setCrystalPointerClient`)**: Retired in Batch 2; the Orchestrator crystal bar and WebGL shader were deleted and replaced by the neutral 5-level segmented control.
- **Fluid vial & estimated 3-segment context breakdown (`vial-core.js`, `computeLayerRatios`, `agCs.pulseVialMode.v1`)**: Retired in Batch 3; replaced by the neutral 16px SVG ring, single-bar context meter, and real quota/cache rows in the context popover. Legacy `agCs.pulseVialMode.v1` values are silently ignored in runtime and removed on uninstall `purgeData`.
- **Mascot composer rim light (`setRimLight`)**: Not restored (Direction A removes glow); `dual-mascot-rig` stays in a zero-rim-light state with zero errors until Batch 6 mascot cleanup.
- **Native macOS / Windows installers (`installer/macos/Common/CdpClient.swift`, `installer/common/CdpClient.cs`)**: Left untouched even though they still normalize retired keys; JS config reconciliation silently drops retired keys so residual entries are harmless.
- **`ambientIntensity`**: Retired in Batch 2 (removed from `DEFAULT_CONFIG`, settings UI, `ui-runtime.js`, and `style.css`; legacy configs silently drop it via `reconcileConfigAliases` and `LEGACY_RETIRED_CLEANUP` clears `data-ag-cs-ambient`).
- **`host-i18n` performance timing assertion**: Occasional flake under parallel test execution is pre-existing and left untouched.

## Safety Guardrails

- Do **not** run `tools/install-plugin.cjs` from development worktrees.
- Do **not** modify the user's live installed copy under `~/.gemini/config/plugins/obsidian-prism` or the Antigravity app bundle directly.
- Keep new test files domain-named (never `v10x-*` or `issueXX-*`) and keep [style.css](../../style.css) 100% ASCII with 0 `:has()` selectors and 0 CSSOM traps.
