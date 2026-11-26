# Obsidian Prism — Direction A Redesign Ops & Foundation

This repository is a personal fork of upstream `RMvdesi/obsidian-prism` for the **Direction A ("Native Blend")** redesign.

## Design Principles (Direction A)

1. **One Neutral Material**: UI surfaces sit on clean neutral layers (`--ag-ui-bg` / `--ag-ui-surface-1` / `--ag-ui-surface-2`) separated by 1px hairline borders and neutral pop shadows — zero rainbow borders, zero colored glows, zero ambient background shaders.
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
| `--ag-ui-font-sans` | `'Inter','PingFang SC',...` | same | UI sans stack |
| `--ag-ui-font-num` | `tabular-nums` | same | Plus `.ag-ui-tabular` helper class |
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
- **Batch 2 (Done — Model Menu & 5-Level Reasoning Effort)**: Extracted the core bridge helpers (`_rdAgFiber`, `_commitAgOpt`, `effortMemory`, 5-slot mapping, i18n, and HostText utilities) into [vendor/effort-slider/effort-core.js](../../vendor/effort-slider/effort-core.js) while keeping panel and submenu interception (`_bindPnl`, `_bdSub`) in [vendor/effort-slider/upstream-client.js](../../vendor/effort-slider/upstream-client.js); replaced the slider, inline `<style>` tags, and WebGL crystal bar ([crystal-prism-core.js](../../crystal-prism-core.js) deleted) with a neutral Direction A model list and 5-level segmented control in [style.css](../../style.css); replaced the composer crystal glyph with a 6px `--ag-ui-accent` dot; retired `ambientIntensity`.
- **Batch 3**: Composer bottom bar & context usage popover.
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
- Orchestrator planners (`orchestrator-picker-effort` / `orchestratorPlanners`) share the exact same 5-level segmented control. Switching a tier takes effect immediately without closing the menu and persists via `localStorage['ag.prism.effortMemory.v1']`.
- **Intentional bottom-layer deviations vs `main`**:
  - `_EFF_V`, `AG_MODEL_LABEL_RE`, `_L3_RE`, and `_mPlan` now recognize `auto` so models exposing `(Auto)` group into their model family and participate in the 5-level `Auto` slot (instead of being treated as standalone ungrouped items).
  - `localStorage['ag.prism.effortMemory.v1']` now accepts and persists `'auto'` alongside legacy effort keys while staying backwards-compatible with pre-Batch-2 entries without `'auto'`.
  - `_commitAgOpt`'s catch block no longer calls `tracePush` (keeps `effort-core.js` free of runtime telemetry globals).
  - Trigger button localized effort labels (`模型名 · 高`) are rendered purely in the presentation layer via `data-ces-eff-label` / `data-ces-orch-eff-label` + CSS `::after` (`\0020\00B7\0020` with empty alt text `/ ""`), never writing localized text into host DOM text nodes; only `main`'s existing optimistic English sync (`AG_EFFORT_LABELS`) is preserved for `selMatch`, `readButtonLabelWithoutGlyph`, and React 19 HostText safety.
  - Model row trailing icons are tagged in JS (`data-ag-ui-row-check="1"` / `data-ag-ui-row-chevron="1"`, with `data-ag-ui-row-check="host"` on the row when the host provides a check span) rather than relying on fragile Tailwind `can-hover:` or `lucide-*` class names. On effort-group rows, the dead submenu chevron is hidden and the host checkmark stays visible on hover/focus/highlighted in `--ag-ui-accent` (the `::after` checkmark is only a fallback when no host check span exists). On selected Orchestrator rows, both the accent checkmark (left) and the planner submenu chevron `>` (right) remain visible side-by-side in native host DOM order.

## Local Verification & Workbench Preview

```bash
# Fast hygiene gates & unit tests
npm run test:gates
npm run test:fast

# Direction A token, model-camp, and model-menu contract tests
node --test test/direction-a-tokens.test.mjs test/direction-a-model-menu.test.mjs

# Full test suite (note: v107-beta2-thought-proxy SOCKS5 test may fail under local proxy env)
npm test

# Local UI workbench preview (open http://127.0.0.1:4319/replica.html or /model-menu-mock.html)
npm run workbench
```

## Runtime Focus and Upgrade

- Pointer movement over a visible unfocused window clears `data-ag-cs-win-blur` immediately so sidebar activity can animate. While the window stays unfocused, movement re-arms the 1.2 s blur timer at most once per 400 ms. The mascot rig checks document focus (`document.hasFocus()` when available, falling back to `data-ag-cs-win-blur` otherwise) and native focus events independently, keeps its heartbeat paused while dozing in an unfocused window (including on hover), and reconciles its focus latch when focus or visibility returns. Hidden documents ignore pointer wakeups.
- Legacy Ch8, background effects, crystal bar (`crystal-prism-core.js`), inline effort slider styles, and `data-ag-cs-ambient` are cleaned up during injection, including the first injection in each document, during uninstall, and when revoking the old Ch8 registration. Injection installs a document-local check for same-hash refreshes. The check runs cleanup when it detects a retired global, DOM node or attribute, including when the old script registration ID is already missing. The old main runtime's `destroy()` releases its closed-over controllers before orphan cleanup. Orphan canvases shrink to zero before WebGL context release.
- A same-hash config refresh carries the document-local check call. The UTF-8 payload budget is under 4,096 B for a small config and under 6,600 B for the full default config with the largest runtime locale slice and a maximum safe integer ack epoch (6,600 B is kept as the Batch 1/2 ratchet; raise it deliberately when later batches add new config keys or locale strings). After Batch 2, the fixtures measured 2,631 B and 6,459 B respectively, with Japanese and the English fallback producing the largest payload in auto mode.

## Known Tradeoffs

- **Crystal bar & near-field hover glow (`crystal-prism-core.js`, `setCrystalPointerClient`)**: Retired in Batch 2; the Orchestrator crystal bar and WebGL shader were deleted and replaced by the neutral 5-level segmented control.
- **Mascot composer rim light (`setRimLight`)**: Not restored (Direction A removes glow); `dual-mascot-rig` stays in a zero-rim-light state with zero errors until Batch 6 mascot cleanup.
- **Native macOS / Windows installers (`installer/macos/Common/CdpClient.swift`, `installer/common/CdpClient.cs`)**: Left untouched even though they still normalize retired keys; JS config reconciliation silently drops retired keys so residual entries are harmless.
- **`ambientIntensity`**: Retired in Batch 2 (removed from `DEFAULT_CONFIG`, settings UI, `ui-runtime.js`, and `style.css`; legacy configs silently drop it via `reconcileConfigAliases` and `LEGACY_RETIRED_CLEANUP` clears `data-ag-cs-ambient`).
- **`host-i18n` performance timing assertion**: Occasional flake under parallel test execution is pre-existing and left untouched.

## Safety Guardrails

- Do **not** run `tools/install-plugin.cjs` from development worktrees.
- Do **not** modify the user's live installed copy under `~/.gemini/config/plugins/obsidian-prism` or the Antigravity app bundle directly.
- Keep new test files domain-named (never `v10x-*` or `issueXX-*`) and keep [style.css](../../style.css) 100% ASCII with 0 `:has()` selectors and 0 CSSOM traps.
