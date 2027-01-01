# 2026 complete-season accuracy

This report checks the forecast the predictor made before the 2026 counselling started against the real 2026 final closing ranks. The forecast saw seasons up to 2025 only. The round-by-round results are in the [rounds report](2026-rounds-accuracy-report.md).

| 2026 JoSAA, forecast before counselling | result |
| --- | --- |
| programs scored | 13,235 |
| within 10 % of the real closing rank | 47.0 % |
| within 20 % | 71.4 % |
| median error | 10.8 % |
| crps | 0.1388 |

## Shown chance against what happened

For this check students were spread log-uniformly over ranks 300 to 200,000 in five large seat pools (OPEN gender-neutral AI and OS, OBC-NCL OS, OPEN female-only OS and SC OS). Each program's chance for each student was paired with whether the student's rank was within the real cutoff. An isotonic fit of outcome on chance gives the realised share at each shown chance.

| shown | 0.1 | 0.3 | 0.5 | 0.7 | 0.9 |
| --- | --- | --- | --- | --- | --- |
| realised 2026 | 0.084 | 0.311 | 0.527 | 0.628 | 0.866 |
| realised 2025 | 0.072 | 0.307 | 0.515 | 0.699 | 0.905 |
| realised 2024 | 0.034 | 0.159 | 0.288 | 0.518 | 0.853 |

In 2025 and 2026 the shown chances match what happened closely. In 2024 cutoffs came in tighter than forecast across the whole range, so the realised share sits below the shown chance.

## Accuracy by season

The table gives the share of pre-season forecasts within 20 % of the real final closing rank.

| 2022 | 2023 | 2024 | 2025 | 2026 |
| --- | --- | --- | --- | --- |
| 60.8 % | 70.7 % | 66.1 % | 71.1 % | 71.4 % |

## CSAB

The CSAB headline is the chance of admission by the last special round, from the `jam-csab-v3` index. Scored on the 2026 CSAB finals, its crps is 0.14. The 2026 CSAB scrape is partial, with 687 round-1 programs against 5,200-6,000 in 2023 and 2024.

## MHT-CET

The Maharashtra CAP data starts in 2024, so its check forecasts 2025 from 2024. 65.3 % of 48,171 matched records land within 20 % of the real cutoff and 34.5 % within 10 %, with a median error of 11,830 ranks. The 50 %, 80 % and 95 % intervals cover 49.5 %, 79.2 % and 94.4 % in a five-fold institute-grouped check.
