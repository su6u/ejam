# Quality audit

On 2027-01-01 the repo typechecks, lints with no errors and passes every test suite it has. Checked on branch `audit/ejam-quality-20260809`.

| gate | result |
| --- | --- |
| `pnpm typecheck` | green in all four packages |
| `pnpm check` | 0 errors, 5 warnings |
| `pnpm verify:index-lineage` | all three lineage sidecars match |
| `@ejam/data` tests | 117 passed |
| `@ejam/predictors` tests | 13 passed, 1 skipped, golden output byte-identical on 1,843 inputs |
| `@ejam/data-cli` tests | 7 passed |
| `@ejam/web` tests | 35 passed |
| `packages/predictor-model` tests | 15 passed |

The five warnings are `noImgElement`, one in `apps/web/src/components/ui/static-picture.tsx` and four in `apps/web/src/components/ui/tools-card.tsx`. Every asset under `public/` is already sized and encoded and `next.config.ts` sets `images.unoptimized`, so `<Image />` would add nothing there.

## Open issues

Each item was checked against the files named in it.

### Build and CI

- [ ] The turbo build hash ignores `data/`. `turbo.json` gives `build` no `inputs` for data and lists only `**/.env.*local` in `globalDependencies`, while the predict route reads `data/` at runtime. With the remote cache on, a change to data alone can replay a build made from older data.
- [ ] `EJAM_MANIFEST_ROOT`, `EJAM_REGISTRY_ROOT`, `EJAM_TAXONOMY_ROOT` and `EJAM_DIST_DATA_ROOT` change where `packages/data` reads from, and none of them is in `globalEnv`. Only `NODE_ENV`, `EJAM_DATA_ROOT` and `MHT_CET_ENABLED` are.
- [ ] CI runs no web, predictor or Python tests. The app job in `.github/workflows/ci.yml` runs the typecheck, lint and build. The data job runs only the `@ejam/data` tests, so the golden test and the model's tests never run in CI.
- [ ] The root turbo tasks `//#data:fetch`, `//#verify:index-lineage` and `//#validate:data` never run. The root scripts call `pnpm --filter` and `uv` directly, and CI, Vercel and CONTRIBUTING use those scripts.
- [ ] `packages/data-cli` has no lint script, so `turbo run lint` skips it. `pnpm check` at the root still lints it.

### Data

- [ ] The seat matrices do not share the cutoffs' program identity. The 2023 and 2024 JoSAA matrices list quota AI only and match 191 of 706 and 239 of 845 cutoff programs. The 2025 matrix matches 698 of 927. The JoSAA build passes the prediction year's matrix to the model, which only adds programs from it, so a bad matrix drops programs without an error.
- [ ] `data/catalog/latest.json` names v0.2.0 while the releases go up to v0.2.3. No script reads it, because every consumer picks the highest version in `data/catalog/releases/`.
- [ ] The CSAB 2025 and 2026 scrapes are partial, with 520 and 687 round-1 programs against 5,202 and 6,021 in 2023 and 2024.

### Code structure

- [ ] `packages/predictors/src/jee-main`, `jee-advanced` and `csab` repeat the same registry loading, row enrichment, quota filter, result cache and EWS pass. A fix to quota handling has to be made three times.
- [ ] The `@ejam/data` root re-exports every module. One of them is `src/reader.ts`, the browser DuckDB reader, which nothing imports, and its dependency `@duckdb/duckdb-wasm` is only a devDependency.
- [ ] `packages/data/src/college-predictor/engine.ts` holds three probability laws (v4 rank space, v5 log space, v5 in season) behind type guards on one 40-field row type.
- [ ] `evaluateSafetyCushion` in `engine.ts` multiplies failure chances as if a student's options were independent. On 2022 and 2024-2026 backtests that understates the risk of no seat five- to eight-fold. Nothing in `apps/web` calls it.

### Model

- [ ] CSAB has no in-season update. The JoSAA hurdle law would lower the CSAB crps after special round 1 by 52 % to 63 % (2023-2026), but the CSAB index comes from the DuckDB builder in `packages/data-cli`.
