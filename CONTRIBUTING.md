# Contributing to ejam

ejam is a personal hobby project, open source under [AGPL-3.0-or-later](LICENSE). Code, data fixes, docs and bug reports are all welcome. Read [NOTICE](NOTICE) before touching datasets, because the official JoSAA, CSAB, NTA and CET Cell data stays theirs and this repo ships processed copies.

Today ejam covers JEE (JoSAA and CSAB) and MHT-CET. I do not know how NEET or other counselling bodies work, from MCC and state quotas to round rules and where the official cutoffs live. If you do, I would love help, whether as docs on the process, data sources or a sketch of what the tool should do. [Open an issue](https://github.com/su6u/ejam/issues/new).

## Setup

You need Node 22 or later, pnpm 11 (pinned in `packageManager`) and [uv](https://docs.astral.sh/uv/) for the Python packages that build the JoSAA index and validate data.

```bash
git clone https://github.com/su6u/ejam.git && cd ejam
pnpm install
pnpm data:fetch --download
pnpm dev
```

The app is `apps/web`, and the predictor runs at `/college-predictor`.

| package | what it holds |
| --- | --- |
| `apps/web` | the Next.js site and the `/api/predict/{exam_id}` route |
| `packages/data` | the probability engine, parquet reader, dataset resolver and schemas |
| `packages/predictors` | one predictor per exam, with input validation and quota rules |
| `packages/predictor-model` | the Python model that builds the JoSAA index (`jam-josaa-v5`) |
| `packages/data-cli` | index builders for CSAB and MHT-CET, catalog and release scripts |
| `packages/data-validation` | Python validators and the MHT-CET PDF extractors |

## Before a PR

```bash
pnpm typecheck
pnpm check
pnpm test
pnpm build
```

`pnpm check:write` applies the lint fixes it can. If you touched the model in `packages/predictor-model`, run its tests too.

```bash
uv run --package ejam-predictor-model pytest packages/predictor-model/tests
```

If you touched `data/` or an index builder, verify the data.

```bash
pnpm data:fetch
pnpm verify:index-lineage
pnpm validate:data
pnpm --filter @ejam/data test
```

A change to the engine or the predictors must keep the golden test in `packages/predictors` byte-identical, or come with a refreshed fixture when the change to results is intended. Refresh it with `GOLDEN_UPDATE=1 pnpm --filter @ejam/predictors test`. A change to the model needs a backtest, described in [backtest.md](docs/college-predictor/technical/backtest.md).

CI runs the typecheck, lint and web build when app code changes, and the data checks and `@ejam/data` tests when data or data tooling changes.

Match the style of the file you edit, and keep one concern per PR where you can. [docs/DATA.md](docs/DATA.md) covers data, and [docs/college-predictor/](docs/college-predictor/) covers the predictor.

## Data PRs

Official cutoffs only, with the source URL in the PR. No fabricated cutoffs and nothing that cannot be redistributed. The full walkthrough is in [docs/DATA.md](docs/DATA.md#adding-data), and the short version follows.

1. `pnpm data:fetch --download`
2. Add or fix parquet files locally, and rebuild the indexes whose history changed.
3. `pnpm generate:manifest --version=vX.Y.Z`, then the verification commands above.
4. Open a PR with the catalog release, reference changes and sources only.

## Bugs

Share the rank and profile or the share link, what you expected and what you got, and the data version from the results footer if you have it. For a wrong cutoff, a link to the official opening and closing rank page beats a screenshot.

## Security

Report anything serious to the maintainer privately instead of in a public issue.
