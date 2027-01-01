# Prediction engine

At request time the engine does closed-form arithmetic on index rows. A row already holds a forecast of the pool's closing rank and a scale, and the student's rank goes into a t(4) distribution function. Scoring the 1,164 rows of the largest JEE Main seat pool for one rank takes about 2 ms on a laptop.

The headline chance is the probability of being admitted by the final round. Each program is scored on its own, and the engine does not simulate choice filling. The code is `packages/data/src/college-predictor/engine.ts`.

```mermaid
%%{init: {'theme': 'base', 'themeVariables': { 'primaryColor': '#0A0A0A', 'primaryTextColor': '#FFFFFF', 'primaryBorderColor': '#FFFFFF', 'lineColor': '#F45611', 'nodeBorder': '#FFFFFF', 'mainBkg': '#0A0A0A', 'edgeLabelBackground': 'transparent', 'clusterBkg': 'transparent', 'clusterBorder': 'transparent'}}}%%
flowchart LR
    classDef data fill:#0A0A0A,stroke:#888,stroke-width:1px,stroke-dasharray: 4 4,color:#FFF,rx:5px,ry:5px;
    classDef engine fill:#1A1A1A,stroke:#FFF,stroke-width:1.5px,color:#FFF,rx:5px,ry:5px;
    classDef out fill:#0A0A0A,stroke:#FFF,stroke-width:2px,color:#FFF,rx:15px,ry:15px;
    Row[/Index row/]:::data --> CDF[Per-round chance]:::engine
    CDF --> Cum[Running max]:::engine
    Cum --> Final[Final round]:::engine
    Final --> Band([Safe / Iffy / Delulu]):::out
    Final --> Sort[Balanced sort]:::engine
```

## Single-round probability

A JoSAA row carries `log_scale` $s$. The closing rank is modelled in log rank as $\ln A = \ln \hat{c} + s\,\varepsilon$ with $\varepsilon \sim t_4$, so a student with rank $r$ clears a round whose predicted closing rank is $c$ with

$$
P(\text{admit}) = F_{t_4}\!\left(\frac{\ln c - \ln r}{s}\right),\qquad
F_{t_4}(x) = \frac12 + \frac{x\,(x^2 + 6)}{2\,(x^2 + 4)^{3/2}}
$$

At $r = c$ the chance is exactly 50 %. In log rank a 10 % miss counts the same at rank 300 and at rank 30,000, which matches how cutoffs move. `computeLogProbability` computes it as `studentT4CDF(√2 · x)`, because `studentT4CDF` is the unit-variance t(4) distribution function.

Rows without `log_scale` use the same law in rank space. Those are CSAB rows and rows of a JoSAA index built with `EJAM_JOSAA_MODEL=v4`.

```typescript
const sigma = Math.max(sigmaEffective, 1);
const z = (predictedClosingRank - studentRank) / sigma;
return studentT4CDF(z);
```

## Round bars

JoSAA runs five to seven rounds, folded into six slots, and CSAB runs two. A row stores a predicted closing rank per round in `round1_mean` to `round6_mean` and the round `fill_round` whose bar is the final chance.

Each bar is the chance of being admitted by round $j$

$$
\text{bar}_j = \max_{i \le j} P_i(\text{admit})
$$

A seat allotted in round $i$ stays with the student in later rounds unless they move up, so admission by round $i$ implies admission by every later round. The events are nested and the running maximum is their probability.

At `fill_round` the bar is the final chance, and later slots keep that value. A round with no stored rank carries the previous bar forward.

## Rounds during counselling

A row built after a round is published carries `anchor_round`, `anchor_closing_rank` $c_a$ and the lists `drift_pi`, `drift_scale` and `drift_shape`. The model behind them is in [index algorithms](index-algorithms.md#the-in-season-nowcast).

A published round $j \le$ `anchor_round` is known. Its bar is 1 when the rank is within that round's running-maximum closing rank in `round{j}_mean`, and 0 otherwise.

A round still to come uses its own law, computed by `computeDriftProbability`

$$
P_j(r) = \begin{cases} 1 & r \le c_a \\ \pi_j \exp\!\big(-(\ln(r/c_a)/s_j)^{k_j}\big) & r > c_a \end{cases}
$$

The cutoff stays where it is with probability $1 - \pi_j$ and otherwise rises by a Weibull amount in log rank. A round without its own law uses the final law. The fill round uses the final law together with the female-only union below. Bars still to come are capped by the final bar and then made cumulative.

Rows without the lists use the log-scale law. That covers every row between seasons and every CSAB row.

## The headline chance

The number next to the bars, the band and every sort use the chance of being admitted by the final round, which is the bar at `fill_round`.

```typescript
const roundProbs = computeRoundProbs(rank, row);
const chance = computeHeadlineProbability(roundProbs, row.fill_round);
```

## Female-only seats

JoSAA considers a female candidate for the gender-neutral seats of a program and for its female-only supernumerary seats, on the same rank list. So a female-only row takes the larger of two chances at each step.

| step | union |
| --- | --- |
| final chance | the larger of the row's own chance and the gender-neutral sibling's, from `union_closing_rank` and `union_log_scale`, or in season from `union_anchor_closing_rank` and `union_drift_*` |
| round bars | the larger of the female-only row's and the gender-neutral row's bar in each round, kept cumulative |
| shown closing rank | the larger of the two predictions, where the union chance is 50 % |

A published round therefore reads 100 % when either pool's cutoff covers the rank.

## Band labels

| band | threshold |
| --- | --- |
| Safe | $P \ge 0.85$ |
| Iffy | $0.40 \le P < 0.85$ |
| Delulu | $0.10 \le P < 0.40$ |
| Doesn't matter yaar | $P < 0.10$ |

The thresholds are fixed in code. On the 2022-2026 backtests, Safe rows were reached 96.2 % of the time, Iffy rows 63.2 % and Delulu rows 19.6 %. Rows below 10 % are hidden unless the filter **Doesn't matter yaar → Show** is on, which is the same as `include_all=true` in the URL or API.

## Ordering

The API sorts by band, Safe first, and inside a band by the shown closing rank, lowest first. The site's default sort is balanced, which reorders by institute and branch scores as described in [balanced ranking](balanced-ranking.md).

## EWS comparison

With `has_ews_certificate` (URL `ews=true`) the JEE predictors run a second pass on EWS seat rows and return it next to the OPEN result, with a caveat that both assume real EWS eligibility. The site asks for the lean view (`?view=lean`), which leaves that copy and the by-band copy out, because the page reads only the main result.

## MHT-CET

The Maharashtra CAP engine uses no distribution function. For each CAP round a row holds the latest closing rank $c$ and the relative errors $e_i$ of past forecasts of the same kind. The round chance is the share of errors with $c\,(1 + e_i) \ge r$.

An offering is scored over every seat pool the student is eligible for, and the shown chance is the best round in the best pool. The bands use the same thresholds as JoSAA.
