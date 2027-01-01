# Data

All counselling data lives as parquet under `data/`, and git tracks none of the parquet. Each catalog release in `data/catalog/releases/vX.Y.Z.json` pins every file by path, sha256 and size, and the files themselves ship as `data-X.Y.Z.tar.gz` on GitHub Releases. Every API response names the catalog version it used and the datasets behind the prediction.

The official data stays the property of NTA, JoSAA, CSAB and the Maharashtra CET Cell. This repo ships processed copies. Read [NOTICE](../NOTICE) before touching datasets.

## What is in `data/`

| dataset | path | used by |
| --- | --- | --- |
| JoSAA cutoffs, 2016-2026 | `datasets/engineering/jee/josaa/cutoffs/year=YYYY/round=R/cutoffs.parquet` | the JoSAA index build |
| CSAB cutoffs, 2021-2026 | `datasets/engineering/jee/csab/cutoffs/year=YYYY/round=R/cutoffs.parquet` | the CSAB index build |
| JoSAA seat matrices, 2023-2025 | `datasets/engineering/jee/josaa/seat-matrix/year=YYYY/seat-matrix.parquet` | the JoSAA build, when a matrix exists for the prediction year |
| CSAB seat matrices, 2023-2025 | `datasets/engineering/jee/csab/seat-matrix/year=YYYY/seat-matrix.parquet` | reference only, no build reads them |
| MHT-CET cutoffs, 2024-2025 | `datasets/engineering/mht-cet/maharashtra-cap/cutoffs/year=YYYY/round=R/cutoffs.parquet` | the MHT-CET index build |
| predictor indexes | `tools/college-predictor/{josaa,csab,maharashtra-cap}/predictor-index.parquet` | the live API |
| index lineage | `tools/college-predictor/*/predictor-index.lineage.json` | provenance, the cutoff files each index was built from |
| institute and program registry | `reference/engineering/{institutes,programs}.json` | state and name lookups, NIRF ranks |
| MHT-CET reference | `reference/engineering/mht-cet/` | seat pools, allocation rules, model configuration |
| exam configuration | `reference/taxonomy/` | each exam's categories, quotas and data dependencies |
| official sources | `sources/engineering/{jee,mht-cet}.json` | source attribution |

Paths in the table and in catalog releases omit the `data/` prefix. The registry lists 142 institutes and 223 programs. Row schemas are in `packages/data/src/schema.ts` and `packages/data/src/mht-cet/schema.ts`.

At request time the API loads only the predictor index. It reads the exam's `data_dependencies` from `reference/taxonomy/exams/<exam>.yaml`, resolves them against the highest catalog release, checks the index's sha256 and then reads it. Cutoff files appear in the response as linked provenance through the lineage sidecar.

## Getting the data

```bash
pnpm data:fetch --download
```

`data:fetch` verifies every file of a catalog release against its sha256. It uses the highest version in `data/catalog/releases/`, or the one given by `--version=vX.Y.Z` or `EJAM_MANIFEST_VERSION`. With `--download` it first pulls `data-X.Y.Z.tar.gz` from the `su6u/ejam` releases and extracts it into `data/`. `EJAM_DATA_REPO`, `EJAM_DATA_RELEASE_TAG` and `EJAM_DATA_RELEASE_URL` override the download location.

## Building the indexes

| index | command | notes |
| --- | --- | --- |
| JoSAA | `pnpm build:predictor-index` | runs `packages/predictor-model` through uv, so uv must be on PATH |
| CSAB | `pnpm build:csab-index` | DuckDB SQL in `packages/data-cli` |
| MHT-CET | `pnpm mht-cet:build-index` | after `pnpm mht-cet:normalize` when the extracted cutoffs change |

The JoSAA build reads these environment variables.

| variable | effect |
| --- | --- |
| `EJAM_PREDICTION_YEAR` | the season to forecast, otherwise the calendar year until August and the next year from September |
| `EJAM_JOSAA_MODEL` | `v5` by default, `v4` builds the legacy DuckDB index |
| `EJAM_JOSAA_ROUNDS` | the announced number of rounds for the season, otherwise the schedule or last season's count |
| `EJAM_POOL_SHIFT_PCT` | v4 only, the yearly drift |

Each build writes a lineage sidecar next to the index. When the prediction year's seat matrix exists, the JoSAA build passes it to the model, which publishes programs listed in it. The matrix can only add programs, so a matrix whose program slugs differ from the cutoffs' drops programs without an error. Check how many of its programs match the cutoffs before building with it.

## During counselling

After each JoSAA round, add `year=T/round=k/cutoffs.parquet`, rebuild the JoSAA index and publish a data release. The index then carries the in-season laws described in [index algorithms](college-predictor/technical/index-algorithms.md#the-in-season-nowcast). The CSAB index has no in-season update.

## Adding data

Only official cutoffs go in, with the JoSAA, CSAB or CET Cell URL cited in the PR. A new source also goes into `data/sources/engineering/jee.json` or `mht-cet.json`. No fabricated cutoffs and no files that cannot be redistributed.

1. Start from the current release with `pnpm data:fetch --download`.
2. Add or fix parquet files at the paths above. New institute or program ids go into `data/reference/engineering/`.
3. Rebuild the indexes whose history changed.
4. Create a catalog release with `pnpm generate:manifest --version=vX.Y.Z`. It inherits the latest release, so a partial local checkout cannot drop files that were published before. `--base-version=vX.Y.Z` starts from another release, and `--replace` writes a full replacement instead.
5. Verify.

   ```bash
   pnpm data:fetch --version=vX.Y.Z
   pnpm verify:index-lineage
   pnpm validate:data
   pnpm --filter @ejam/data test
   ```

6. Package and publish the tarball with `pnpm package:data-release --version=vX.Y.Z` and `pnpm publish:data-release -- --version=vX.Y.Z`. Pushing the tag `data-X.Y.Z` runs the release verification workflow.
7. Open a PR with the catalog release, reference changes and source attribution. The parquet files stay out of git, because the catalog already lists every path and sha256.

| commit in the PR | keep local |
| --- | --- |
| `data/catalog/releases/vX.Y.Z.json` | `data/datasets/**/*.parquet` |
| `data/reference/**` when ids changed | `data/tools/**/*.parquet` |
| `data/sources/engineering/*.json` when sources changed | `data/tools/**/*.lineage.json` |
| docs you touched | `_cache/` and `_scratch/` |

## Deployment

The Vercel build runs `pnpm data:fetch --download`, copies `data/` into `apps/web/data` and builds the web app, and `next.config.ts` traces that folder into the predict function. A missing data file shows up as a 503 or 500 from the API at runtime, not as a build error.
