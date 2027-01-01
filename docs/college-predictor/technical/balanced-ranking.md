# Balanced ranking

Sorting by chance alone puts near-certain seats in branches few students want at the top of the list. The balanced sort, the site's default for JEE, multiplies the chance by an institute score and a branch score, so a well-known institute at 70 % can rank above an unknown one at 95 %. It runs after the engine, on the rows of the current result. The code is `packages/data/src/college-predictor/balanced-ranking.ts`.

## Composite score

$$
\text{score} = \frac{I}{100} \cdot \frac{B}{100} \cdot P
$$

$I$ is the institute score from 0 to 100, $B$ the branch score from 0 to 100, and $P$ the headline chance of being admitted by the final round. When a branch-name filter is active, $B$ is set to 100 for every row, because the filter has already chosen the branch.

## Institute score

The base score comes from the institute type.

| type | base |
| --- | --- |
| IIT | 95 |
| NIT | 75 |
| IIIT | 65 |
| CFI | 55 |
| GFTI | 50 |
| any other | 40 |

When the registry has a NIRF rank $n$, the score gains up to five points, the full five at rank 1 and none from rank 200.

$$
I = \min\!\left(100,\ I_\text{base} + \max\!\left(0,\ 5\left(1 - \frac{n - 1}{199}\right)\right)\right)
$$

Without a NIRF rank, the score blends the base with how competitive the program is against the highest predicted closing rank $\hat{c}_\max$ in the current result.

$$
I = \min\!\left(100,\ 0.7\,I_\text{base} + 30 \cdot \max\!\left(0,\ 1 - \frac{\hat{c}}{\hat{c}_\max}\right)\right)
$$

A lower closing rank means more students wanted the seat. The fallback uses the current result's ceiling, so filtering the list changes these scores.

## Branch score

The branch score matches keywords in the program id and name. The first tier that matches wins.

| branch keywords | score |
| --- | --- |
| cse, cs, computer science, computer | 100 |
| ai, aiml, artificial intelligence, data science, machine learning | 92 |
| ece, electronics, communication | 85 |
| ee, electrical | 80 |
| me, mech, mechanical | 72 |
| ce, civil | 68 |
| chemical, chem | 65 |
| no match | 50 |

The tiers are a rough popularity proxy and use no placement or salary data.

## Ties

Equal scores are broken by the higher institute score, then the higher branch score, then the higher chance, then the lower predicted closing rank.

## Other sorts

| sort | order |
| --- | --- |
| Balanced | the composite score, the default for JEE |
| Best chance | highest chance first, then lowest closing rank |
| Closing rank | lowest predicted closing rank first |
| Institute | alphabetical by institute, then program |

MHT-CET offers every sort except Balanced.
