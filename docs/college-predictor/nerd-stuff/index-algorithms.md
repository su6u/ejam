# index algorithms

the predictor index is built offline. each builder reads cutoff parquets, aggregates years of history, and writes one parquet the live API loads.

- **`jam-josaa-v5`** for JoSAA cutoffs (JEE Main + JEE Advanced). **production** since 2026-12. built by `packages/predictor-model` (Python, run through `uv` by `pnpm build:predictor-index`). see [jam-josaa-v5](#jam-josaa-v5-josaa).
- **`jam-csab-v3`** for CSAB cutoffs (supplementary counselling, DuckDB)

> `jam-josaa-v4` (the DuckDB SQL described further down as v3 plus the 2026-12 accuracy pass) still builds with `EJAM_JOSAA_MODEL=v4`. v5 uses it as each program's own-history level.

## jam-josaa-v5 (JoSAA)

all numbers below: walk-forward backtests 2022-2026 (each year forecast from earlier years only, 2026 never used for any choice), scored with the continuous ranked probability score in log rank (crps, lower is better) on the programs as they really ran.

| | shipped v4 index + old headline | **v5** |
| --- | --- | --- |
| crps (2022-26 mean) | 0.1760 | **0.1492** (paired on shared programs: −12 % to −29 % every year) |
| expected calibration error | 0.070 | **0.021** |
| programs covered | 84.7 % | **99.98 %** |
| Delulu band: shown / admitted | 0.234 / 0.362 | 0.228 / 0.196 |

### 1. one program, one history

the key is institute | program | **degree | duration** | seat type | quota | gender. v4 merged a program's B.Tech and dual-degree rows (MAX closing rank), mixing two cutoffs for ~800 keys (IIT Bombay EE: ~470 B.Tech vs ~970 dual). 2016-17 `NA` gender is gender-neutral (female-only seats started in 2018). renamed program slugs are linked by names only (never by cutoffs): an old slug that stops before a new one starts at the same institute, degree and duration links when the normalised names match or one abbreviation-expanded token set contains the other without adding a specialisation (so "computer science" never becomes "computer science (AI)"). 101 links, e.g. `electrical-and-electronics-engineering` → `electricaland-electronics` (2026 scrape), `metallurgical-engineering-and-materials-science` → `metallurgical-materials`.

### 2. location: own history + the program's other seat pools

own level = the v4 forecast below (recency weights .5/.3/.15/.05, Huber guard, capped trend, 4.29 %/yr drift). a local-level Kalman fit to these data gives gain 0.576, i.e. weights .58/.24/.10/.04, so v4's weights are already the best own-history filter.

the seat pools of one program (OPEN, OBC, SC, ST, EWS, PwD, female, home state …) move together. their log cutoffs sit on stable offset lines relative to the program's OPEN gender-neutral pool, `f(L) = a + b (L − 8)` per pool × institute type (Huber, shrunk to the pool line), plus an institute × pool deviation learnt from the institute's other programs. every key implies a level for its program; the leave-one-out average over the program's other keys gives a sibling forecast, and

$$
\ln \hat{c}_k = \text{own}_k + \lambda_c \cdot \text{clip}(\text{sib}_k - \text{own}_k, \pm 1)
$$

with λ in [0, 1] per (years of history × OPEN / other / PwD), estimated each year from the five previous seasons. PwD pools (1-2 seats, ~4× the noise) lean on their siblings the most.

### 3. uncertainty: a scale per program, fitted for calibration

$$
\ln A = \ln \hat{c} + s\,\varepsilon,\quad \varepsilon \sim t_4,\qquad \ln s = \theta \cdot x
$$

θ minimises the closed-form t(4) crps of the location's own out-of-sample errors in 2017 … T−1 (each year forecast from data before it; year weights 0.55^(T−1−y)). `x`: predicted level, years of data, gap, v4's sigma ratio, log-cutoff volatility, last change, mean yearly change, opening/closing spreads, round-1 → final movement, partial-scrape flag, trend size, PwD, female, the key's / program's / institute's past error size, one-seat signatures (final opening rank = closing rank), category, quota, institute type. 25 of the 26 sizeable coefficients keep their sign in every refit 2023-2026.

one-seat pools are where the error lives (44 % of the remaining crps in 2025-26). a closing rank is the n-th of the n seats' takers: with takers arriving along the rank line as a Poisson process, `a C^β ~ Gamma(n, 1)`, so the log-cutoff variance is ψ′(n)/β². the official 2025/26 seat matrices confirm it (one-seat pools: opening = closing rank for 99.4 %; year-to-year variance tracks 2ψ′(n)/β²), which is why the one-seat signature is in `x`.

### 4. programs without history

programs that run in the target year with no history get the program's level from its other pools (tier A), else an additive model of institute + branch + degree effects (tier B: known institute; tier C: new institute), with a t(4) scale per tier fitted on the previous three seasons' new programs (0.24-0.64 log units, calibrated: safe 0.904 admitted / 0.907 shown). needs the target year's seat matrix (`data/datasets/engineering/jee/josaa/seat-matrix/year=T/`), so it switches on when that is published.

### 5. round bars

`round{j}_mean` = predicted closing rank × the program's round profile, `exp(ρ_j)`, where ρ_j is the shrunk recency-weighted mean of log(closing rank by round j / final) over the program's past seasons, rounds aligned by rounds remaining. the fill round is the final. per-round crps vs v4's bars: −14 % to −29 % (2022-25), −17 % to −34 % (2026).

### 6. what is shown

programs last seen in T−1, or in T−2/T−3 while the same program ran in T−1, or listed in the year-T seat matrix (v4 kept rows since 2016: 25-39 % of what it showed no longer ran). female-only rows also carry their gender-neutral sibling (`union_closing_rank`, `union_log_scale`), because a female candidate is considered for both pools.

### prediction year

`EJAM_PREDICTION_YEAR` overrides. by default the builder forecasts the season being prepared for: the calendar year until August, the next year from September once the season's data is in. an index built in December with the old default anchored on the finished season and scored 22-30 % worse as a forecast of the next one.

### in-season

once rounds of the prediction year are published (rebuild the index after each round), a program's latest published round `a` fixes most of the answer: the cutoff after round `a`, `c_a`, is known, and only the movement still to come is uncertain. let `D = ln(final / c_a)`. `D` has an atom at 0 (the cutoff never moves again: 25-55 % of programs) and a right-skewed positive part, so it gets a hurdle model (`packages/predictor-model/src/ejam_model/inseason.py`):

$$
P(\text{admitted by the end}\mid r) =
\begin{cases}
1 & r \le c_a \\
\pi(x)\, \exp\!\big(-(\ln(r/c_a) / s(x))^{k}\big) & r > c_a
\end{cases}
$$

- π(x) = P(D > 0): ridge logistic regression; s(x) = λ·μ(x), μ the Gamma-GLM (log link) mean of D given D > 0; (k, λ) a Weibull fitted to the pooled law of D / μ by minimum Cramér distance (the crps-optimal projection; it costs < 0.0003 crps against the empirical law).
- x: institute type, category, PwD, gender, quota, degree, ln c_a, the program's past drift from the same round (recency weighted), its round-a surprise against the pre-season forecast net of the season's group shock, the opening/closing spread of round a, the round-count difference, and the movement over the last published rounds.
- fitted on the previous five seasons only (weights 0.7^age). seasons have 5, 6 or 7 rounds; round 1 matches round 1 and later rounds match by rounds still to come.
- the season's own movement so far (round k−1 → k against the model) shifts every law by half its surprise.
- every round still to come gets its own (π_j, s_j, k_j) with target ln(running max closing rank by round j / c_a); published rounds are known exactly.
- programs with no published round: kept only when their whole institute is missing (a scrape gap: 66-88 % of those run), with the pre-season forecast moved by the season's group shock; an unpublished program of an institute that did publish almost never runs (≤ 1.5 %).

index columns (in-season rows): `anchor_round`, `anchor_closing_rank` (= c_a), `round{j}_mean` = published running maximum for published rounds and the median of the round's law after, `fill_round` after the anchor, `drift_pi` / `drift_scale` / `drift_shape` (lists of 6: the law of each round still to come, the fill round's entry the final law), and for female-only rows the gender-neutral sibling's final law (`union_anchor_closing_rank`, `union_drift_pi`, `union_drift_scale`, `union_drift_shape`). `predicted_closing_rank` is the final law's median and `log_scale` a t(4) stand-in (16-84 % width), for consumers that do not read the law.

backtests: the served index (built by the package with only rounds ≤ k of the season, scored through the engine maths, the student's event — female rows: either pool), every season 2022-2026, paired against the shipped site on the same programs:

| after round | crps v5 / shipped (mean) | change per season 2022 … 2026 |
| --- | --- | --- |
| 1 | 0.072 / 0.144 | −54 %, −50 %, −50 %, −49 %, −47 % |
| 2 | 0.044 / 0.123 | −63 %, −58 %, −62 %, −56 %, −78 % |
| 3 | 0.032 / 0.110 | −65 %, −69 %, −70 %, −73 %, −79 % |
| 4 | 0.026 / 0.106 | −72 %, −80 %, −74 %, −75 %, −78 % |

the female-only union is most of the late-round gain for female rows (2026 after round 4: 0.021 with it, 0.030 without).

## data flow

```mermaid
%%{init: {'theme': 'base', 'themeVariables': { 'primaryColor': '#0A0A0A', 'primaryTextColor': '#FFFFFF', 'primaryBorderColor': '#FFFFFF', 'lineColor': '#F45611', 'nodeBorder': '#FFFFFF', 'mainBkg': '#0A0A0A', 'edgeLabelBackground': 'transparent', 'clusterBkg': 'transparent', 'clusterBorder': 'transparent'}}}%%
flowchart LR
    classDef data fill:#0A0A0A,stroke:#888,stroke-width:1px,stroke-dasharray: 4 4,color:#FFF,rx:5px,ry:5px;
    classDef engine fill:#1A1A1A,stroke:#FFF,stroke-width:1.5px,color:#FFF,rx:5px,ry:5px;
    classDef out fill:#0A0A0A,stroke:#FFF,stroke-width:2px,color:#FFF,rx:15px,ry:15px;

    subgraph Sources [ Cutoffs ]
        J[(JoSAA)]:::data
        C[(CSAB)]:::data
    end

    subgraph Build [ Offline DuckDB ]
        U[Union + dedupe]:::engine
        W[Weights + outlier guard]:::engine
        R[Round means + fill_round]:::engine
        P[pred + sigma]:::engine
        U --> W --> R --> P
    end

    subgraph Index [ Index parquets ]
        I1[josaa/…]:::data
        I2[csab/…]:::data
    end

    subgraph Live [ Live ]
        F{Exam filter}:::engine
        Out([API rows + bands]):::out
    end

    J --> U
    C --> U
    P --> I1
    P --> I2
    I1 --> F
    I2 --> F
    F --> Out
```

## shared preprocessing

both builders:

1. union all cutoff parquet files.
2. cap rounds above 6 into round 6.
3. rewrite raw `3IT` institute type to canonical `IIIT`.
4. dedupe: keep the **max** closing rank per program, year, and round (worst closing rank wins ties).
5. year weights with a COVID-style **outlier guard**: if a year's closing rank is more than `2.5 * sigma_inter` away from the median of other years in the window, that year's weight drops to `0.01`.
6. per-round weighted means for the round trajectory columns.
7. `fill_round` as a weighted average of each year's last round with data.
8. sigma floor (see below).
9. inflate `sigma_eff ← 1.5 * sigma_base` when years of data is below 3.

data quality labels:

| years of history | label |
| --- | --- |
| 1 | `pooled` |
| 2 | `inferred` |
| 3+ | `sufficient` |

## jam-josaa-v3 (JoSAA)

**source:** `data/datasets/engineering/jee/josaa/cutoffs/`

**output:** `data/tools/college-predictor/josaa/predictor-index.parquet`

### anchor closing rank per year

before year-level stats, each year gets one anchor closing rank. rounds inside that year are combined with fixed weights (later rounds dominate more than v2):

| round | weight |
| --- | --- |
| 1 | 0.01 |
| 2 | 0.02 |
| 3 | 0.05 |
| 4 | 0.10 |
| 5 | 0.22 |
| 6 | 0.60 |

later rounds count more because that's where seats actually settled. v3 shifts weight toward the final round (R6) compared to v2.

### year weights (4-year window)

most recent year first:

| recency (`yr`) | year weight |
| --- | --- |
| 1 (latest) | 0.50 |
| 2 | 0.30 |
| 3 | 0.15 |
| 4 | 0.05 |

<p align="center">
  <img src="../../../apps/web/public/tools/p/formulas/recency-weighted-mean.svg" alt="recency-weighted mean" width="50%">
</p>

### weighted statistics

from the anchor series:

- **`weighted_mean`**: weighted average closing rank
- **`weighted_std`**: weighted standard deviation
- **`trend_slope`**: weighted linear regression slope (rank change per year)

### predicted closing rank

let `g = prediction_year - last_data_year`.

trend is capped to ±3% of `weighted_mean` per year, then scaled by `0.7` before applying the gap:

<p align="center">
  <img src="../../../apps/web/public/tools/p/formulas/trend-delta.svg" alt="trend delta" width="55%">
</p>

<p align="center">
  <img src="../../../apps/web/public/tools/p/formulas/predicted-closing-rank.svg" alt="predicted closing rank" width="70%">
</p>

`m` = `trend_slope`, `w_bar` = `weighted_mean`, `s` = pool shift.

**pool shift** models rank inflation as more candidates appear. production default **+3% per year** (`JAM_POOL_SHIFT_PCT` in `config.ts`, mirrored in `nta-pool-stats.json`). literal year-on-year unique appeared growth (~4.3% for 2025→2026) was backtested but not used as-is; it may overshoot. override: `EJAM_POOL_SHIFT_PCT`.

**prediction year** defaults to calendar year. override: `EJAM_PREDICTION_YEAR`.

same formula in SQL:

```sql
ROUND(
  (weighted_mean + capped_trend * 0.7 * gap)
  * POWER(1 + pool_shift, gap)
)
```

### sigma floor

<p align="center">
  <img src="../../../apps/web/public/tools/p/formulas/sigma-floor.svg" alt="sigma floor" width="50%">
</p>

uncertainty scales with how high the typical cutoff rank is, instead of a flat ±50 for everyone.

### walk-forward backtest (2023–2025 avg)

| config | avg ±20% | worst year ±20% |
| --- | --- | --- |
| **v3 (wf-rw-soft-p30)** | **72.3%** | **69.9%** |
| v2 baseline | 70.8% | 69.8% |

2025 holdout alone: v3 reaches ~73.9% ±20% vs v2 ~72.8%.

## deprecated: jam-josaa-v2

> **do not use for new index builds.** retained in code as `JAM_JOSAA_V2` / `JAM_V2_*` constants for historical comparison only.

| change v2 → v3 | v2 (deprecated) | v3 (production) |
| --- | --- | --- |
| pool shift | +1%/yr | **+3%/yr** |
| round weights (R1…R6) | 5%, 8%, 12%, 15%, 22%, 38% | **1%, 2%, 5%, 10%, 22%, 60%** |
| all other hyperparams | unchanged | unchanged |

v2 anchor weights for reference:

| round | weight |
| --- | --- |
| 1 | 0.05 |
| 2 | 0.08 |
| 3 | 0.12 |
| 4 | 0.15 |
| 5 | 0.22 |
| 6 | 0.38 |

v2 pool shift default was +1%/yr from `nta-pool-stats.json`.

## jam-csab-v2 (CSAB)

**source:** `data/datasets/engineering/jee/csab/cutoffs/`

**output:** `data/tools/college-predictor/csab/predictor-index.parquet`

CSAB cutoffs are worse (numerically higher rank) than JoSAA late rounds because strong candidates already took JoSAA seats. CSAB stays in a separate index, not blended into JoSAA.

### differences from JoSAA

| aspect | JoSAA | CSAB |
| --- | --- | --- |
| year window | 4 years | 2 years |
| year weights | 0.50, 0.30, 0.15, 0.05 | 0.70, 0.30 |
| anchor series | round-weighted blend | last round of each year |
| pool shift | yes (+3%/yr default) | no |
| default `fill_round` | weighted from history | 2 |
| predicted rank | single formula | 50/50 ensemble of two profiles |

### blended mean (per profile)

each profile mixes weighted mean and median:

$$
\bar{w}_{\mathrm{blend}} = (1 - \beta)\,\bar{w} + \beta\,\tilde{w}
$$

$\beta$ = `median_blend`, $\tilde{w}$ = median. `median_blend` varies by institute type (`NIT`, `IIIT`, `CFI`). CFI gets a higher blend because CSAB CFI cutoffs are noisier.

### production ensemble

two profiles averaged 50/50:

1. **best-split** (default blends per instype)
2. **cap-cfi10** (tighter trend caps, especially for CFI at 10%)

$$
\hat{c} = \mathrm{round}\!\left(\frac{\hat{c}_a + \hat{c}_b}{2}\right)
$$

trend cap default ±6% of `w_bar` per year (instype-specific overrides in the cap profile). trend gap multiplier `1.0` (full gap, unlike JoSAA's `0.7`).

sigma floor for CSAB uses `0.03 * w_bar` instead of JoSAA's `0.025`.

## 2026-12 accuracy pass

Three changes, each measured on a walk-forward backtest (train `year <= target-1`,
holdouts 2022-2026, 2026 never tuned). Baseline: `within_20%` 0.7063, `within_10%`
0.4573, median APE 0.1129, Brier 0.1288, ECE 0.0435, composite score 0.5821.

### uniform pool drift

`pool_shift` no longer decays with rank:

```sql
-- before:  (1 + s * (1 - exp(-w_bar / 1500))) ^ gap
-- after:   (1 + s) ^ gap
```

the damping term was ~0 for the smallest ranks, which is where the residuals were
largest (+5% on IIT programs): the JEE Advanced pool is administratively capped and
flat while IIT cutoffs still drift ~4%/yr, so drift is not a function of rank.
`s` defaults to the measured year-on-year growth in unique appeared candidates
(4.29%, `nta-pool-stats.json` → `unique_appeared_yoy.implied_pool_shift_if_literal`),
overridable with `EJAM_POOL_SHIFT_PCT`.

### in-season anchoring

once two or more rounds of the prediction year are published, the settled cutoff is
essentially that round's cutoff plus a small residual drift, so the index anchors on
it instead of averaging the partial season into the 4-year window:

| published round | predicted | sigma |
| --- | --- | --- |
| 1 | cold model (a first round is still a forecast) | cold model |
| 2 | `c_2 · e^0.10` | `0.090 · pred` |
| 3 | `c_3` | `0.071 · pred` |
| 4 | `c_4` | `0.063 · pred` |
| 5+ | `c_5` | `0.042 · pred` |

`c_k` is that round's closing rank for the same program/seat/quota/gender, and both
`anchor_round` and `anchor_closing_rank` are written to the index. The index therefore
has to be rebuilt after each counselling round for this branch to fire.

| published round | within 20% | within 10% | median APE | coverage (90%) |
| --- | --- | --- | --- | --- |
| cold | 0.7063 | 0.4573 | 0.1129 | 0.717 |
| 1 | 0.4070 | 0.1737 | 0.2411 | 0.965 |
| 2 | 0.9780 | 0.4880 | 0.1016 | 0.959 |
| 3 | 0.9781 | 0.8888 | 0.0036 | 0.899 |
| 4 | 0.9835 | 0.9177 | 0.0008 | 0.906 |

### probability map

the two-piece skewed Student-t used `gamma = 1.286`. the residuals of the current
model are *left*-skewed (Bowley -0.16), so the split pointed the wrong way; `gamma = 1`
(symmetric t(4)) lowers Brier 0.1288 → 0.1279 and ECE 0.0435 → 0.0343 with identical
rank accuracy, winning four of five held-out years. A learned monotone quantile map is
the next step (Brier 0.1280, ECE 0.0337, score 0.6001 on 2026) but needs an annual refit.

## after the index loads

exam-specific predictors filter and enrich rows:

### JEE Main

drop IIT rows. attach state and program names from `institutes.json` / `programs.json`. filter by quota: HS (home state matches institute), OS (different state), AI (all), or special quotas (Goa, J&K, Ladakh, Andhra Pradesh) when passed via API.

seat type `Gen-EWS` from the category dropdown maps to index label `EWS`. optional `has_ews_certificate` (URL param `ews=true`) runs a second prediction pass on EWS seat rows for side-by-side OPEN vs EWS comparison.

### JEE Advanced

keep IIT rows only. quota fixed to AI.

### CSAB

load CSAB index only. same quota rules as JEE Main.
