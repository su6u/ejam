# prediction engine

once the index row exists, runtime is just math. no ML at request time. each program already has a predicted closing rank and an uncertainty width; your rank plugs into a curve.

## probability pipeline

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

## single-round probability

jam-josaa-v5 indexes carry a `log_scale` s per program. the closing rank is modelled in log rank space as

$$
\ln A = \ln \hat{c} + s\,\varepsilon,\qquad \varepsilon \sim t_4
$$

so for a student with rank `r` and a round whose predicted closing rank is `c`:

$$
P(\text{admit}) = F_{t_4}\!\left(\frac{\ln c - \ln r}{s}\right),\qquad
F_{t_4}(x) = \frac12 + \frac{x\,(x^2 + 6)}{2\,(x^2 + 4)^{3/2}}
$$

closed form, a handful of flops per program. at `r = c` the chance is exactly 50 %. working in log rank means a 10 % miss counts the same at rank 300 and rank 30 000, which is how cutoffs actually move.

`computeLogProbability` implements it (via `studentT4CDF(√2 · x)`, since `studentT4CDF` is the t(4) cdf at z/√2). rows without `log_scale` (older indexes, CSAB) fall back to the rank-space formula

```typescript
const sigma = Math.max(sigmaEffective, 1);
const z = (predictedClosingRank - studentRank) / sigma;
return studentT4CDF(z);
```

## round-by-round chance

JoSAA runs 5-6 rounds; CSAB usually two. the index stores a predicted closing rank per round (`round1_mean` … `round6_mean`; in v5 these are the predicted *cumulative* closing ranks, the final's prediction times the program's round profile) and `fill_round`, the last round where seats move.

each bar is "admitted by round j":

$$
\text{bar}_j = \max_{i \le j} P_i(\text{admit})
$$

rounds are nested (a seat you hold after round 2 is yours unless you float up), so the running max is the right combination, not `1 − ∏(1 − P_i)`. at `fill_round` the bar is the chance of being admitted by the final round, and later slots freeze at it. a round with no stored closing rank carries the previous bar forward; it never reads as 0 % once the final round is known.

### during counselling

rows built after a round is published carry `anchor_round`, `anchor_closing_rank` (c_a) and the drift law lists `drift_pi`, `drift_scale`, `drift_shape` (see [in-season](index-algorithms.md#in-season)). for those rows:

- a published round j ≤ `anchor_round` is known: the bar is 1 if your rank is within that round's running-maximum closing rank (`round{j}_mean`), else 0.
- a round still to come uses its own law (`computeDriftProbability`):

$$
P_j(r) = \begin{cases} 1 & r \le c_a \\ \pi_j \exp\!\big(-(\ln(r/c_a)/s_j)^{k_j}\big) & r > c_a \end{cases}
$$

  the cutoff stays put with probability 1 − π_j, else rises by a Weibull amount in log rank. a round without its own law uses the final one.
- the fill round uses the final law (with the female-only union, below); bars still to come are capped by the final bar, then the running max as above.

rows without the lists (between seasons, older indexes, CSAB) use the log-scale law above.

## headline chance

the number next to the bars, the band, and every sort use **the chance of being admitted by the final round** — the last active bar:

```typescript
const roundProbs = computeRoundProbs(rank, row);
const chance = computeHeadlineProbability(roundProbs, row.fill_round);
```

> before 2026-12 the headline was the *average* of the bars. an average of "admitted by round j" chances under-states the chance of being admitted at all: on 2022-2026 backtests a shown 40 % was really ~53 %, and programs shown in the Delulu band (10-40 %) were reached 36 % of the time. CSAB was worse: half its rows had no round means, so the average was 0 % at every rank.

### female-only seats

JoSAA considers a female candidate for gender-neutral seats first and then for female-only (supernumerary) seats, on the same rank list. so for female-only rows v5 stores the gender-neutral sibling's prediction (`union_closing_rank`, `union_log_scale`; during counselling its final drift law, `union_anchor_closing_rank` and `union_drift_*`) and the final-round chance is the larger of the two; the shown closing rank is the larger of the two predictions (where that chance is 50 %).

the round bars use the same union: when the index also holds the gender-neutral row of the same program, seat type and quota, each round's bar for a female-only row is the larger of the two rows' bars, kept cumulative. so a published round reads 100 % when either pool's cutoff covers the rank. on 2022, 2024 and 2026 female rows after round 3 this cut the round-bar crps from 0.02-0.04 to 0 on published rounds and from 0.032-0.041 to 0.005-0.006 on round 4.

## band labels

fixed thresholds in code:

| band | threshold |
| --- | --- |
| **safe** | P ≥ 0.85 |
| **iffy** | 0.40 ≤ P < 0.85 |
| **delulu** | 0.10 ≤ P < 0.40 |
| **doesn't matter yaar** | P < 0.10 |

on 2022-2026 backtests (v5, P shown vs share admitted): safe 0.962 / 0.962, iffy 0.649 / 0.632, delulu 0.228 / 0.196.

programs below 10% are hidden by default. flip **Doesn't matter yaar → Show** in the UI, or pass `include_all=true` (URL / API).

## default ordering (before sort picker)

API sorts by band first (safe → iffy → delulu → doesn't matter yaar). inside a band, lower `predicted_closing_rank` first (more competitive).

UI default is **balanced**, which reorders with institute + branch scores ([balanced ranking](balanced-ranking.md)).

## what the engine does not do

- **choice filling / float logic.** no simulation of what happens if a higher choice is picked elsewhere.
- **board marks / bonus points.** only rank (and category inputs) for matching index rows.
- **live vacancies.** the seat matrix is used offline (which programs run this year); live vacant seats during counselling are not folded in.
