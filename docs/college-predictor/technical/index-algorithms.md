# Index algorithms

The predictor index holds one row per seat pool. A seat pool is an institute's program with one degree, duration, seat type, quota and gender. Each row carries a forecast of the pool's final closing rank and the width of the uncertainty around it, and the live API only scores those rows against a rank.

| index | algorithm | built by | command | output |
| --- | --- | --- | --- | --- |
| JoSAA (JEE Main, JEE Advanced) | `jam-josaa-v5` | `packages/predictor-model` (Python, run through uv) | `pnpm build:predictor-index` | `data/tools/college-predictor/josaa/predictor-index.parquet` |
| CSAB | `jam-csab-v3` | DuckDB SQL in `packages/data-cli` | `pnpm build:csab-index` | `data/tools/college-predictor/csab/predictor-index.parquet` |
| MHT-CET (Maharashtra CAP) | empirical error model | `packages/data-cli` | `pnpm mht-cet:build-index` | `data/tools/college-predictor/maharashtra-cap/predictor-index.parquet` |

On the 2022-2026 seasons, each forecast from earlier seasons only, the JoSAA index covers 99.98 % of the programs that ran. Before counselling 61-71 % of its forecasts land within 20 % of the real final closing rank. After round 2 it is 91-97 %. The method is in [backtest](backtest.md).

## The canonical key

The key is institute, program, degree, duration, seat type, quota and gender. Degree and duration are part of it because one program id can run as a B.Tech and a dual degree with different cutoffs. IIT Bombay electrical closes near rank 470 as a B.Tech and near 970 as a dual degree.

Gender `NA` in 2016 and 2017 is gender-neutral, because female-only seats started in 2018.

Scrapes sometimes rename a program, as when `electrical-and-electronics-engineering` became `electricaland-electronics` in 2026. The builder links old and new slugs so the history stays in one place. It links them by name only and never by cutoff. An old slug links to a new one at the same institute, degree and duration when the old one ends at most two years before the new one starts and one of these holds.

| rule | example |
| --- | --- |
| normalised names are equal | `civil-engineering` and `civilengineering` |
| the word sets are equal once stop words are dropped | word order changes |
| the two are each other's best fuzzy match, ratio at least 0.9 | spelling fixes |
| one abbreviation-expanded token set contains the other | `metallurgical-engineering-and-materials-science` and `metallurgical-materials` |

The containment rule refuses a link when the extra tokens name a specialisation, so "computer science" never becomes "computer science (AI)".

## Own-history level

Each key first gets a level from its own history. The yearly anchor is the final closing rank plus a tenth of the last round's rise. Four seasons of anchors are averaged with recency weights 0.5, 0.3, 0.15 and 0.05. A Huber guard shrinks the weight of a season far from the median of the others, down to a tenth.

A weighted trend is capped at 3 % of the level per year and applied at 0.7 of its size. On top sits a drift of 4.29 % a year, close to the yearly growth in JoSAA seats (57,063 in 2023 to 67,323 in 2026). More seats push every closing rank deeper.

## Sibling pooling

The seat pools of one program move together. OPEN, OBC-NCL, SC, ST, EWS, PwD, female-only and home-state pools of one branch at one institute share the branch's demand.

Their log cutoffs sit on stable lines against the program's base pool, OPEN gender-neutral on quota AI or OS. For pool $c$ the offset is

$$
f_c(L) = a_c + b_c\,(L - 8)
$$

where $L$ is the base pool's log cutoff. The lines are fitted by Huber regression per pool and institute type over the last five seasons, then shrunk toward the pool-wide line with weight $n / (n + 50)$. An institute-by-pool deviation $\delta$ comes from the institute's other programs.

Every key implies a base level for its program. The leave-one-out average of the levels implied by the program's other keys gives a sibling forecast $\text{sib}_k$, and the point is

$$
\ln \hat{c}_k = \text{own}_k + \lambda_c \cdot \text{clip}(\text{sib}_k - \text{own}_k,\ \pm 1)
$$

$\lambda_c$ lies in $[0, 1]$ and is fitted each season on the five previous seasons, separately by years of history and by OPEN, other and PwD pools. PwD pools have one or two seats, so they lean on their siblings the most.

## The scale model

The final closing rank $A$ of a key follows

$$
\ln A = \ln \hat{c} + s\,\varepsilon,\qquad \varepsilon \sim t_4,\qquad \ln s = \theta \cdot x
$$

$\theta$ minimises the closed-form t(4) crps of the point's out-of-sample errors in 2017 to T-1. Each of those seasons is forecast from data before it. Season $y$ gets weight $0.55^{T-1-y}$, with equal total weight per season.

The covariates $x$ are all known before season T.

| group | covariates |
| --- | --- |
| level and history | log point, years of data, gap since the last season, the own-history spread |
| volatility | log-cutoff volatility, last change, mean yearly change, trend size |
| round structure | opening-to-closing spreads in round 1 and the final round, round-1-to-final movement, a flag for a partial scrape |
| past errors | the key's, the program's and the institute's shrunk past error size |
| seat signatures | whether the final opening rank equalled the closing rank last season, and how often |
| pool | category, quota, institute type, PwD, female-only |

A pool with one seat opens and closes at the same rank, and its cutoff is a single candidate's rank, which makes it the noisiest kind of pool. The seat-signature covariates give those pools a wider scale. [Mathematical foundations](admissions-mathematical-foundations.md#small-seat-pools) explains why.

## Programs without history

A program that runs in the target season with no history gets its point from a tier.

| tier | point from |
| --- | --- |
| A | the program's level implied by its other pools that have history |
| B | an additive ridge model of rank exam by institute type, institute, branch and degree, at a known institute |
| C | the same model at a new institute |

Each tier and PwD class gets a median bias and a t(4) scale fitted on the previous three seasons' new programs, from 0.24 to 0.64 log units. Tiers switch on when the target season's seat matrix or round data lists the program.

## Round profiles

`round{j}_mean` is the predicted closing rank after round $j$, the final's point times the key's round profile $e^{\rho_j}$. $\rho_j$ is the recency-weighted mean of $\ln(\text{running max closing rank by round } j / \text{final})$ over the key's past seasons, shrunk toward its group with weight $n_\text{eff} / (n_\text{eff} + 2)$. The group is institute type, category, PwD, gender pool and quota class.

Seasons have five, six or seven rounds. Round 1 matches round 1, and later rounds match by the number of rounds still to come, because the number of rounds is announced before counselling starts. A season where the key is missing from the last round is a scrape gap and is skipped. Every round uses the final's scale.

## Which programs are published

Between seasons a key is published when it ran in T-1, or ran in the last four seasons while the same program, in any seat pool, ran in T-1. When the target season's seat matrix exists, keys listed in it are published too. During counselling the published rounds decide.

The seat matrix can only add keys, so a matrix with the wrong program slugs drops keys without an error. Check how many of a new matrix's programs match the cutoffs before a build uses it.

## Female-only seats

JoSAA considers a female candidate for the gender-neutral seats of a program and for its female-only supernumerary seats, on the same rank list. She holds the program when her rank is within either cutoff. Female-only rows therefore carry the gender-neutral sibling's forecast in `union_closing_rank` and `union_log_scale`, and the engine takes the larger of the two chances.

## Prediction year

`EJAM_PREDICTION_YEAR` sets the season to forecast. Without it the builder forecasts the calendar year until August and the next year from September, once the finished season's data is in.

## The in-season nowcast

Once rounds of the prediction year are published, rebuild the index after each round. A key's latest published round $a$ fixes most of the answer. Its closing rank $c_a$ is known and only the movement still to come is uncertain.

Let $D = \ln(\text{final} / c_a)$. $D$ has an atom at 0, because 25-55 % of cutoffs never move again, and a right-skewed positive part. It gets a hurdle model

$$
P(\text{admitted by the end} \mid r) =
\begin{cases}
1 & r \le c_a \\
\pi(x)\, \exp\!\big(-(\ln(r/c_a) / s(x))^{k}\big) & r > c_a
\end{cases}
$$

$\pi(x) = P(D > 0)$ is a ridge logistic regression. $s(x) = \lambda\,\mu(x)$, where $\mu$ is the gamma-GLM mean of $D$ given $D > 0$, and $(k, \lambda)$ is a Weibull fitted to the pooled law of $D/\mu$ by minimum Cramér distance.

The covariates are institute type, category, PwD, gender pool, quota, degree and $\ln c_a$. They also include the key's past drift from the same round, its round-$a$ surprise against the pre-season forecast net of the season's group shock, the opening-to-closing spread of round $a$, the round-count difference and the movement over the last published rounds.

The fit uses the previous five seasons with weights $0.7^\text{age}$. The season's own movement so far, from round $k-1$ to $k$ against the model, shifts every law by half of its surprise. Each round still to come gets its own $(\pi_j, s_j, k_j)$ with target $\ln(\text{running max closing rank by round } j / c_a)$. Published rounds are known exactly. The model needs no seat matrix.

A key with no published round is kept only when its whole institute is missing from the round, which marks a gap in the scrape. It keeps the pre-season forecast, moved by the season's group shock. An unpublished key of an institute that did publish is dropped.

The table gives the share of forecasts within 20 % of the real final closing rank. Each season is forecast from earlier seasons and its own published rounds.

| after round | 2022 | 2023 | 2024 | 2025 | 2026 |
| --- | --- | --- | --- | --- | --- |
| before counselling | 60.8 % | 70.7 % | 66.1 % | 71.1 % | 71.4 % |
| 1 | 86.2 % | 86.7 % | 88.6 % | 88.0 % | 86.5 % |
| 2 | 93.9 % | 91.4 % | 94.5 % | 92.1 % | 97.0 % |
| 3 | 94.7 % | 94.9 % | 97.6 % | 96.2 % | 98.1 % |
| 4 | 96.9 % | 98.0 % | 98.3 % | 97.2 % | 98.7 % |

## Index columns

| column | meaning |
| --- | --- |
| `predicted_closing_rank` | median forecast of the final closing rank |
| `log_scale` | t(4) scale $s$ of $\ln(A / \hat{c})$ |
| `round1_mean` to `round6_mean` | predicted cumulative closing rank after each round, the observed running maximum for published rounds |
| `fill_round` | the round whose bar is the final chance |
| `sigma_effective` | rank-space spread $\hat{c}\,s/\sqrt{2}$, for consumers that read sigma |
| `union_closing_rank`, `union_log_scale` | female-only rows, the gender-neutral sibling's forecast |
| `anchor_round`, `anchor_closing_rank` | in season, the latest published round and its closing rank $c_a$ |
| `drift_pi`, `drift_scale`, `drift_shape` | in season, lists of six laws, one per round still to come, with entry `fill_round - 1` the final law |
| `union_anchor_closing_rank`, `union_drift_pi`, `union_drift_scale`, `union_drift_shape` | in season, the gender-neutral sibling's final law |
| `data_quality` | `sufficient` for 3 or more years of history, `inferred` for 2, `pooled` for fewer |

In season `predicted_closing_rank` is the median of the final law, and `log_scale` is a t(4) stand-in with the same 16-84 % width for consumers that do not read the law. The builder writes the file uncompressed, because the site decodes it on every cold start and pure-JS zstd costs about 45 ms there.

## jam-csab-v3

CSAB fills seats that JoSAA leaves vacant, and its candidates are the ones JoSAA did not place, so CSAB keeps a separate index. Its forecast blends two parts.

| part | weight | forecast |
| --- | --- | --- |
| coupled | 0.7 | the key's latest final JoSAA cutoff times its CSAB-to-JoSAA ratio |
| historical | 0.3 | CSAB's own last-round history over two seasons (weights 0.7 and 0.3), averaged over two profiles of median blend and trend cap |

The ratio is the key's median past ratio shrunk toward its group median (seat type by institute type by branch group, then coarser groups, then 1.25). The shrinkage constant is 0.40 for OPEN, 0.62 for OBC-NCL, 0.87 for EWS, 0.94 for SC and 1.79 for ST.

The spread is $\max(50,\ 0.3\,\hat{c}^{0.85})$, times 1.5 below three years of data. `fill_round` defaults to 2. The CSAB index has no in-season update, so it keeps its pre-season forecast through the special rounds.

## MHT-CET index

The Maharashtra CAP index comes from the 2024 and 2025 CET Cell cutoff PDFs, extracted by `packages/data-validation`. Each offering and seat pool stores, per CAP round, the latest closing rank and the relative errors a forecast of that kind made in past seasons. The engine's chance for a round is the share of those errors under which the closing rank would still admit the rank.

## Data flow

```mermaid
%%{init: {'theme': 'base', 'themeVariables': { 'primaryColor': '#0A0A0A', 'primaryTextColor': '#FFFFFF', 'primaryBorderColor': '#FFFFFF', 'lineColor': '#F45611', 'nodeBorder': '#FFFFFF', 'mainBkg': '#0A0A0A', 'edgeLabelBackground': 'transparent', 'clusterBkg': 'transparent', 'clusterBorder': 'transparent'}}}%%
flowchart LR
    classDef data fill:#0A0A0A,stroke:#888,stroke-width:1px,stroke-dasharray: 4 4,color:#FFF,rx:5px,ry:5px;
    classDef engine fill:#1A1A1A,stroke:#FFF,stroke-width:1.5px,color:#FFF,rx:5px,ry:5px;
    classDef out fill:#0A0A0A,stroke:#FFF,stroke-width:2px,color:#FFF,rx:15px,ry:15px;

    J[(JoSAA cutoffs)]:::data --> K[Canonical keys + renames]:::engine
    K --> O[Own-history level]:::engine --> S[Sibling pooling]:::engine --> E[t4 scale]:::engine
    E --> R[Round profiles + retention]:::engine
    K --> N[In-season nowcast]:::engine
    R --> I1[josaa index]:::data
    N --> I1
    C[(CSAB cutoffs)]:::data --> V[jam-csab-v3 SQL]:::engine --> I2[csab index]:::data
    J --> V
    I1 --> Live([Live engine]):::out
    I2 --> Live
```
