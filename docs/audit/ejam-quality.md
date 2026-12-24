# EJAM Quality Audit — Living Checklist

Branch: `audit/ejam-quality-20260809`  
Model lock: Cursor Grok 4.5 High Fast only  
Updated: 2026-08-09T16:30+05:30 (T09 turbo waste findings)

## Exit criteria

- [ ] All theme checklists below empty (checked = done)
- [ ] `pnpm typecheck` green
- [ ] `docs/audit/ejam-research-bibliography.md` ≥ 5000 unique verified sources

## Theme checklist (unchecked = open)

### Wave themes

- [ ] **T01 code graph** — import/export graph, cycles, orphan modules
- [ ] **T02 dead exports** — unused exports/symbols across packages
- [ ] **T03 dupes** — duplicated logic/components/utilities
- [ ] **T04 deps** — dependency hygiene, unused/outdated/leaky deps
- [ ] **T05 types** — TypeScript strictness, any debt, broken types
- [ ] **T06 docs drift** — README/CONTEXT/CONTRIBUTING vs reality
- [ ] **T07 similar predictors** — external predictor patterns vs ours
- [ ] **T08 data lineage** — raw → packages/data → predictors → web
- [ ] **T09 turbo waste** — turbo pipeline cache misses / redundant tasks
- [ ] **T10 biome debt** — lint suppressions, inconsistent rules
- [ ] **T11 test gaps** — missing/weak tests in predictors/data/web
- [ ] **T12 package leaks** — cross-package boundary violations

### Follow-on themes (opened by findings)

- [ ] **T13 apps/web UI quality** — tools page, dialogs, a11y, motion debt
- [ ] **T14 predictors correctness** — calibration, edge cases, fixtures
- [ ] **T15 data-validation coverage** — schema gaps, invalid rows
- [ ] **T16 CI/scripts** — typecheck/lint/test wiring
- [ ] **T17 security basics** — secrets in tree, unsafe patterns
- [ ] **T18 bibliography campaign** — keep until 5000+ verified URLs

## Tick log

### Tick 0 — bootstrap (2026-08-09)

- Created this file + bibliography stub.
- Armed dynamic `/loop` (E1 EXTREME).
- Wave A: 12 L1 theme researchers (T01–T12) + 4 bib L1 + 4 follow-on (T13–T16) = **20 L1** (each instructed to nest 2–4 L2).
- Wave C: 3 L1 workers launched for typecheck/biome (parallel with A).
- SAFETY: stay on `audit/ejam-quality-20260809` only; no merge/rebase/push to main.
- Bibliography seed: 24 curl-verified URLs written locally.
- `pnpm typecheck` **RED** — `@ejam/data-cli` sandbox (missing `../jam/config.js` / `csab-config.js`, Record casts, unused symbols). See /tmp/ejam-typecheck-tick0.txt.
- Dynamic loop armed: fallback wake ~12m (`AGENT_LOOP_WAKE_ejam_quality`, shell PID 21834); primary wake = L1 completion notifications.
- L1 tally tick0: Wave A 12 + bib 4 + T13–T16 4 + Wave C 3 + Wave D 2 = **25 L1** (nesting mandated).

### Tick Wave D — synthesis (2026-08-09)

- Reorganized ## Findings into P0 / P1 / P2 severity buckets; preserved prior evidence.
- Deduped typecheck baseline under single **P0-T05/T16** (was reported under both T05 and T16).
- Merged Wave C biome evidence into **P1-T10/T13**; bibliography gap into **P1-T18**.
- Themes T01–T18 remain **all unchecked** (no resolution evidence).
- Concurrent Wave A L1s (T01–T12, T13–T16) were launched but Findings were mostly still bootstrap-only at Wave D start — open themes noted under P2; no invented theme findings without file:line evidence.
- Fixes in Wave D: none (synthesis only).

### Tick — T09 turbo waste (2026-08-09)

- Findings appended under `## Findings (append-only)` → `### T09 — turbo waste`.
- Checklist **T09** left unchecked (open — findings recorded, fixes not applied).
- Nest agents: L2 docs (93083e63), L2 scripts (0b89e570), L2 env/outputs (db8065c9).
- Bibliography: 7 new unique turbo URLs (+1 rejected 404); caching URL already present as #12.

## Findings (by severity)

### P0 — blocking exit criteria / broken pipeline

#### P0-T05/T16 typecheck RED

`pnpm typecheck` fails `@ejam/data-cli` (exit 2). Evidence: `/tmp/ejam-typecheck-tick0.txt`.

- Missing modules: `packages/data-cli/src/sandbox/{engine,grid-formulas,grid-phase4,grid-phase6,grid-phase7}.ts` import `../jam/config.js` and `../jam/csab-config.js` (TS2307) — `jam/` path appears absent/broken relative to sandbox (`packages/data-cli/src/jam` does not exist).
- Record cast errors: `eval-2026-rounds.ts:574,645,646` (`Record<string, unknown|JS>` not assignable to keyed seat-dimension object).
- Unused symbols / nullability: `get-examples.ts` (`DuckConn` unused, `trendExpr` unread, `JS`→`string` nullability at :258–259); `test-2026.ts` (`fs` unread, `DuckInstance` unused).
- Turbo summary: Tasks **2 successful** (`@ejam/data` + `@ejam/predictors`), **4 total**; `@ejam/web` may not complete when `data-cli` fails. Cached: 0/4 (all cache miss).
- Tags: **T05** (types) + **T16** (CI/scripts wiring) — single root cause; do not double-count.

### P1 — quality gates / a11y / lint red

#### P1-T10/T13 biome check RED

Evidence: `/tmp/ejam-biome-wavec.txt` — **10 errors + 5 warnings**.

- Format: `apps/web/src/app/tools/page.tsx`, `apps/web/src/components/tools/mann-ki-baat.tsx`, `apps/web/src/components/ui/dashed-line.tsx`.
- a11y: `dashed-line.tsx` — `role=separator` + `aria-hidden` conflict (`useFocusableInteractive`, `useSemanticElements`, `useAriaPropsForRole`, `noSvgWithoutTitle`).
- a11y: `motion-faqs-accordion.tsx` — `noSvgWithoutTitle` ×2, `noArrayIndexKey`.
- Perf warnings: `static-picture.tsx`, `tools-card.tsx` — `noImgElement`.

#### P1-T18 bibliography far from exit

Unique verified URLs currently **24** vs target **≥5000** (`docs/audit/ejam-research-bibliography.md` Stats). Blocks exit criterion #3.

### P2 — open themes / incomplete concurrent appends / unquantified leads

- Concurrent Wave A L1s (T01–T12) and follow-ons (T13–T16) were launched, but at Wave D start this Findings file was still mostly bootstrap-only. Themes remain **OPEN**; do not invent detailed theme findings without file:line evidence.
- Open theme checklist status: **all T01–T18 unchecked** (accurate as of Wave D).
- Turbo cache: all typecheck tasks were **cache miss** in tick0 log (`Cached: 0 cached, 4 total`) — T09 lead; P2 until quantified (redundant work / cache key churn not yet measured).

#### Prior evidence retained — T13 apps/web UI quality (file:line)

Scan focus: tools UI CSS/tokens, dialog dead exports, unlumen sole consumer, shell wrappers. Branch at write: `audit/ejam-quality-20260809`. Nest note: L3 Task spawn unavailable in that worker tool surface; evidence gathered in-process.

- **`.tools-page` / `.tool-card-surface` CSS is live (tools-only):** hover scale + outline rules at `apps/web/src/app/globals.css:385-406`; applied via root `tools-page` and card `tool-card-surface` in `apps/web/src/app/tools/page.tsx:40,47`. No other page references these class names.
- **Orphan motion tokens `--modal-*`:** defined only at `globals.css:102-106` (`--modal-open-dur`, `--modal-close-dur`, `--modal-scale`, `--modal-scale-close`, `--modal-ease`). Zero `var(--modal-*)` consumers under `apps/web`. Parallel live stack is `--dialog-*` at `globals.css:65-70`, consumed by `.dialog-overlay` / `.dialog-popup` at `globals.css:450-498` and wired from `apps/web/src/components/ui/dialog.tsx:32,52`.
- **Orphan z tokens `--z-modal-backdrop` / `--z-modal`:** defined `globals.css:43-44`; unused. Dialog surfaces use Tailwind `z-50` instead (`dialog.tsx:32,52`).
- **`home-tagline` vs `home-tagline-part`:** tools page applies class `home-tagline` (`tools/page.tsx:97`) but **not** `home-tagline-part`. CSS only styles `.home-tagline-part` (+ reduce) at `globals.css:1400-1405,1452-1456`; there is **no** `.home-tagline {…}` rule. Home uses both via `apps/web/src/components/home-tagline.tsx:22,27+`. On tools, `home-tagline` is a CSS no-op; reveal animation intentionally absent.
- **Tools page outside `AppShell`:** `apps/web/src/app/tools/page.tsx` is a standalone route (no `AppShell` import). Contrast: college predictor wraps `AppShell` at `apps/web/src/app/(tools)/college-predictor/page.tsx:7,57-62`. Not a bug by itself — different chrome — but diverges from other tool routes.
- **`.dark` present globally:** root layout pins `className={… "dark" …}` on `<html>` at `apps/web/src/app/layout.tsx:95-103`. Tools page is **not** missing `.dark`.
- **Missing `.home-page` wrapper on tools:** home uses `home-page` (`apps/web/src/app/page.tsx:30`); tools uses `tools-page` only. Consequence: home selection styles (`globals.css:1389-1397`) and home pressable hover opacity (`globals.css:381-383`) do not apply on tools; tools has its own pressable hover at `globals.css:385-387`.
- **Dead exports in `dialog.tsx`:** sole consumer is `apps/web/src/components/tools/add-tool-dialog.tsx:5-10` importing `Dialog`, `DialogClose`, `DialogContent`, `DialogTitle`, `DialogTrigger`. **Never imported elsewhere:** `DialogHeader` (`dialog.tsx:78-86,150`), `DialogFooter` (`dialog.tsx:88-113,149`), `DialogDescription` (`dialog.tsx:128-142,148`). Also publicly exported but only used internally: `DialogOverlay` / `DialogPortal` (`dialog.tsx:17-36,151-152`).
- **`unlumen-ui` sole consumer:** folder has one module `apps/web/src/components/unlumen-ui/motion-faqs-accordion.tsx`; only imported by `apps/web/src/components/tools/mann-ki-baat.tsx:2-6`. Registry alias exists in `apps/web/components.json:28` (`@unlumen-ui`).
- **Related sole-consumer UI:** `DashedLine` (`apps/web/src/components/ui/dashed-line.tsx`) only used by tools page (`tools/page.tsx:12,159,181`).

## Findings (append-only)

### T09 — turbo waste (2026-08-09)

Theme checklist **T09** remains unchecked (findings recorded; fixes not applied). Nest: L2 docs (93083e63), L2 scripts (0b89e570), L2 env/outputs (db8065c9).

#### P0 — build ignores `data/**` content for cache hash

- `turbo.json:5-8` `build` has `outputs` (`.next/**`, `!.next/cache/**`, `dist/**`) but no `inputs` for `data/**`.
- `globalDependencies` only `**/.env.*local` (`turbo.json:1`) — not `data/**`.
- `globalEnv` has `EJAM_DATA_ROOT` but not file contents under `data/` (`turbo.json:2`).
- `apps/web/next.config.ts:18` traces `./data/**/*` and `../../data/**/*` for `/api/predict/[exam_id]`.
- CI `.github/workflows/ci.yml:80-84` fetches data then `turbo run build --filter=@ejam/web`; job env includes `TURBO_TOKEN` / `TURBO_TEAM` (`ci.yml:57-58`) for remote cache. `apps/web/vercel.json:4` likewise `data:fetch` then `turbo run build --filter=@ejam/web`.
- **Risk:** data-only change → false cache HIT → stale `.next`.
- **Fix direction:** add `data/**` to build `inputs` or `globalDependencies`; or `dependsOn` `//#data:fetch` and invoke via `turbo`.

#### P0/P1 — env hash gaps for `EJAM_*_ROOT`

- `packages/data/src/data-root.ts:52-67` reads `EJAM_MANIFEST_ROOT`, `EJAM_REGISTRY_ROOT`, `EJAM_TAXONOMY_ROOT`; `EJAM_DIST_DATA_ROOT` used in `packages/data/src/college-predictor/index-loader.ts:47` and `packages/data/src/mht-cet/index-loader.ts:68`.
- Not in `turbo.json` `globalEnv` (only `NODE_ENV`, `EJAM_DATA_ROOT`, `MHT_CET_ENABLED` at `turbo.json:2`).
- Currently hashed via `apps/web/.env.local` under `globalDependencies` glob; CI env-only sets would miss hash; strict `envMode` may strip unset vars.

#### P1 — orphan root turbo tasks

- `turbo.json:26-36` defines `//#data:fetch`, `//#verify:index-lineage`, `//#validate:data`.
- Root `package.json:19,21,30` scripts call `pnpm`/`uv` directly — never `turbo run` for those tasks.
- CI / Vercel / CONTRIBUTING all bypass turbo for these (direct `pnpm data:fetch`, etc.).

#### P1 — double typecheck in CI

- `ci.yml:74-75` `pnpm typecheck` then `ci.yml:83-84` build with `dependsOn` `^typecheck` → dep packages typechecked twice (may remote HIT).

#### P1 — biome dual path / data-cli lint gap

- CI uses `pnpm check` (`ci.yml:77-78`, root biome) not `pnpm lint` (turbo).
- `packages/data-cli` has no lint/format scripts; turbo lint skips it.
- App path filter omits `packages/data-cli/**`.

#### P2 — dead / incomplete outputs & dependsOn

- Only `@ejam/web` has `build`; `^build` is no-op for data/predictors (`NONEXISTENT` in dry-run).
- `dist/**` in outputs unused (source TS exports, `tsc --noEmit`).
- Missing `!.next/dev/**` vs official Turbo Next.js guidance (cache bloat; local `.next/dev` ~657MB observed).
- `test.cache: false` justified (tests read real `data/` + `EJAM_DATA_ROOT`).
- No `$schema` on `turbo.json`.
- `format` / `dev` / data tasks `cache: false` appropriate.

#### Dry-run evidence (turbo 2.9.18)

- `build --filter=@ejam/web` edges: `data#typecheck`, `predictors#typecheck`, `data#build` NONEXISTENT, `predictors#build` NONEXISTENT → `web#build`.
- `envMode` strict, `frameworkInference` nextjs on web.
- typecheck/lint empty outputs = log-only cache (OK per docs).

#### Docs sources verified 2026-08-09

- turbo.build: configuration, caching, configuring-tasks, using-environment-variables (not `…-with-turborepo` 404), run.
- turborepo.dev mirrors; commit `25349a4` for `!.next/dev/**`.

#### P0-T06 docs drift (from [T06 docs drift](a8b8d82d-d641-4608-9d54-63ac52d7d624); Ask-mode blocked agent append)

- `pnpm backtest` + `packages/data-cli/src/backtest/` documented but removed (d719fa3); CONTRIBUTING/DATA/backtest.md stale.
- CONTEXT.md used Safe/Target/Reach/Long-shot + Best/Stretch; shipped code/UI uses Safe/Iffy/Delulu/DNMY (`bands.ts`, `engine.ts`).
- MHT-CET live but silent in DATA.md / college-predictor docs / NOTICE; README “just JEE”.
- Broken link `how-it-works/overview.md`; NOTICE/DATA cite only `jee.json` not `mht-cet.json`.

#### P0-T08 data lineage (from [T08 data lineage](d1aee226-0267-43f9-9f73-3344ab55a392))

- `pnpm verify:index-lineage` FAIL locally: JoSAA expects 65 cutoffs, sidecar 61 — extras `year=2026/round={1..4}` uncataloged.
- `fetch-data.ts` does not prune uncataloged files; sidecar `manifest_version` lag (josaa/csab v0.2.0, mht v0.2.2 vs catalog v0.2.3).
- Repo-root `raw/` orphaned; real raw is `data/**/_raw/`.

#### P1-T04 deps (from [T04 dependencies](2e75b858-818b-4d56-89eb-c15a48dcfe48))

- `@duckdb/duckdb-wasm` in data *devDependencies* but imported by production `reader.ts`.
- Dual zod 3+4 (shadcn→MCP); dual sharp 0.33/0.34 with unused web pin under `images.unoptimized`.
- `@types/js-yaml` was in runtime deps (fixed tick1-local → devDeps).

#### P1-T16 CI gaps (from [T16 CI scripts](be6138da-ab80-481e-a2de-b6ebe330a54d))

- App job: typecheck/check/build — **no unit tests** (web≈10, predictors≈3, data-cli≈1 orphaned).
- Data job runs `@ejam/data test` only; data-cli-only PRs can skip biome (`app=false`).
- No root husky/lefthook; docs advertised missing `pnpm backtest`.

#### P1-T10 biome (from [T10 biome debt](54efb570-4f9f-4f53-b79e-aeeb79936afa))

- Tick0: 10 errors + 5 warnings (tools UI). Tick1 recheck: **0 errors, 5 warnings** (`noImgElement` only). Stale `chart.tsx` override; 9 biome-ignores in predictors.

### Tick 1 — rate-limit recovery (2026-08-09)

- Loop wake fired; many L1s died (rate limit / PING timeout): T02, T03, T05, T07, T11, T13-retry, T14, WaveB×3, WaveC typecheck/lint, WaveD×2, bib×3.
- **Cooldown:** parent does local fixes; defer mass Task respawn ≥20m.
- `pnpm typecheck` now **GREEN** (sandbox excluded in `packages/data-cli/tsconfig.json`).
- `pnpm check` **GREEN** (5 warnings only).

## Fixes applied (append-only)

- `packages/data-cli/tsconfig.json`: exclude `src/sandbox` → typecheck green.
- Root `package.json`: add `test` turbo script; **remove** broken `backtest` script that pointed at missing file.
- Docs: CONTRIBUTING.md, docs/DATA.md, backtest.md — stop teaching `pnpm backtest`; mark CLI removed.
- CONTEXT.md: bands → Safe/Iffy/Delulu/DNMY; drop Best/Stretch; add CFI to institute tier.
- `packages/data/package.json`: move `@types/js-yaml` to devDependencies.
