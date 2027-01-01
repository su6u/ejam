# 2026 JoSAA accuracy, round by round

The predictor was tested on the 2026 JoSAA season as if it were running live. For each point in the season it saw only the seasons before 2026 and the 2026 rounds published by then, and its forecasts were checked against the real 2026 final closing ranks.

| forecast made | programs | within 10 % of the real cutoff | within 20 % | median error |
| --- | --- | --- | --- | --- |
| before counselling | 13,235 | 47.0 % | 71.4 % | 10.8 % |
| after round 1 | 12,773 | 69.5 % | 86.5 % | 5.5 % |
| after round 2 | 13,238 | 91.2 % | 97.0 % | 1.4 % |
| after round 3 | 13,238 | 94.1 % | 98.1 % | 0.7 % |
| after round 4 | 13,238 | 94.7 % | 98.7 % | 0.3 % |

2026 had five rounds. These numbers describe how close the predicted closing rank came to the real one. They do not promise any student a seat.

## How the test ran

For each round $k$, the index was built by `packages/predictor-model` from all seasons before 2026 and only rounds 1 to $k$ of 2026, the same build that runs when the live index is rebuilt after a round. The predicted closing rank of each seat pool was compared with the pool's real 2026 final closing rank.

The accuracy jumps after round 2 because published rounds are known exactly. A student inside a published round's cutoff holds that seat, so the bar for that round is 0 % or 100 %, and only the rounds still to come carry uncertainty.

## Other seasons

The same test ran on every season from 2022. The table gives the share of forecasts within 20 % of the real final closing rank.

| forecast made | 2022 | 2023 | 2024 | 2025 | 2026 |
| --- | --- | --- | --- | --- | --- |
| before counselling | 60.8 % | 70.7 % | 66.1 % | 71.1 % | 71.4 % |
| after round 1 | 86.2 % | 86.7 % | 88.6 % | 88.0 % | 86.5 % |
| after round 2 | 93.9 % | 91.4 % | 94.5 % | 92.1 % | 97.0 % |
| after round 3 | 94.7 % | 94.9 % | 97.6 % | 96.2 % | 98.1 % |
| after round 4 | 96.9 % | 98.0 % | 98.3 % | 97.2 % | 98.7 % |

## Chances after round 1

Across 2022-2026, after round 1, rows shown as Safe were reached 99.0-99.5 % of the time. Rows shown as Delulu, with a mean shown chance of 22.5 %, were reached 12-25 % of the time.

Rows shown as Iffy were reached 47-68 % of the time against 61-63 % shown. Part of that spread is in the data. The 2024 and 2025 scrapes stop before the last round for some programs, and on programs present in the season's last round the Iffy band was reached 57-65 % of the time against 59-63 % shown.

## Female candidates

A female candidate holds a program when her rank is within either the female-only or the gender-neutral cutoff. The bars and chances on female-only rows use both pools, so a round already published reads 100 % when either pool admitted the rank.

## CSAB

The CSAB index does not update during the special rounds. Its chances stay at the pre-season forecast until the next season's build.
