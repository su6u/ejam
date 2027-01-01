# Backtest

Every accuracy number in these docs comes from a walk-forward backtest over the 2022-2026 JoSAA seasons. Season T is forecast from seasons before T only, exactly as the live index forecasts a season it has not seen. 2026 was never used to choose a setting.

| measure, 2022-2026 | JoSAA index |
| --- | --- |
| programs covered | 99.98 % of the programs that ran |
| forecasts within 20 % of the real final closing rank, before counselling | 61-71 % per season |
| expected calibration error | 0.021 |
| crps, mean | 0.1492 |

| band | realised | shown, mean |
| --- | --- | --- |
| Safe | 96.2 % | 96.2 % |
| Iffy | 63.2 % | 64.9 % |
| Delulu | 19.6 % | 22.8 % |

## The score

For a key with realised final closing rank $A$, the forecast gives a chance $P(r)$ for every student rank $r$. The main score is the continuous ranked probability score in log rank, the squared error of that curve against the outcome, integrated over log rank

$$
\text{crps} = \int \big(P(r) - \mathbf{1}\{r \le A\}\big)^2 \, d\ln r
$$

over $\pm 3.5$ log units around the key's last final cutoff before T. It is the Brier score of the chance averaged over students spread evenly in log rank, so it scores the number students see at every rank at once. Lower is better, and a forecast scores well when its 50 % point is on the right rank and its width is right.

The other measures are the share of forecasts within 10 % and 20 % of the realised cutoff, expected calibration error (shown chance against realised share in ten bins), and band calibration (realised share against mean shown chance per band).

## Truth

The truth is the canonical panel described in [index algorithms](index-algorithms.md#the-canonical-key). Degrees stay separate, renamed programs are linked, and 2016-2017 `NA` gender is gender-neutral. A female-only row is scored against the student's real event, admission through either the female-only or the gender-neutral pool.

Some scraped seasons stop before the last round for some programs. On those keys the "final" is an early round.

## Running it

The model package scores any holdout season from the real cutoffs.

```bash
uv run --package ejam-predictor-model ejam-build-josaa \
  --cutoffs data/datasets/engineering/jee/josaa/cutoffs \
  --backtest 2024,2025,2026
```

Each season prints one JSON line with the keys scored, coverage, `crps_log` overall, `crps_hist` for keys with history, `crps_cold` for new programs and `w20`, the share within 20 %.

The model's unit tests run on synthetic panels in a few seconds.

```bash
uv run --package ejam-predictor-model pytest packages/predictor-model/tests
```

## Golden test

`packages/predictors/src/shared/golden` runs 1,843 JoSAA and CSAB inputs through the registered predictors and hashes each result as its exact JSON, so a match means byte-identical API payloads. It skips itself when the local index or registry files differ from the ones it was recorded against.

After an intended change to results, refresh it.

```bash
GOLDEN_UPDATE=1 pnpm --filter @ejam/predictors test
```

`GOLDEN_DUMP_DIR=/tmp/golden-a pnpm --filter @ejam/predictors test` writes every case's full JSON, and a diff of two dumps shows what moved.
