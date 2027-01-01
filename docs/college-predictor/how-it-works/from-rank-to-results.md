# From rank to results

Every row is one seat pool, an institute's program with one seat type, quota and gender. The chance on the row is the probability that the student's rank is within that pool's closing rank after the final round of this season. On 2022-2026 backtests, rows shown as Safe were reached 96.2 % of the time, Iffy rows 63.2 % and Delulu rows 19.6 %.

## The index row

The heavy work happens before anyone opens the site. An offline builder reads every past closing rank and writes one row per seat pool with two numbers, a forecast of where the pool closes this season and how wide the uncertainty around it is. The forecast uses the pool's own history, the other seat pools of the same program, and for new programs the institute and the branch. The live API reads the row and does the arithmetic.

The builder is described in [index algorithms](../technical/index-algorithms.md).

## The chance

The engine puts the student's rank $r$ on the pool's forecast curve. With $\hat{c}$ the forecast closing rank and $s$ the uncertainty in log rank,

$$
P = F_{t_4}\!\left(\frac{\ln \hat{c} - \ln r}{s}\right)
$$

A rank equal to the forecast gives 50 %. A better rank (a smaller number) gives more, and a pool with a wide uncertainty moves more slowly from 100 % to 0 %. $F_{t_4}$ is a t distribution with four degrees of freedom, whose tails are heavier than a normal curve's, because closing ranks sometimes jump.

MHT-CET rows use no fitted curve. Their chance is the share of past forecast errors under which the pool's latest closing rank would still admit the rank.

The headline chance is the chance of being admitted by the final round, the last round bar.

## The round bars

The bars show the chance of being admitted by round 1, by round 2 and so on. A seat held in one round is kept in the next unless the student moves up, so the bars never go down, and the last active bar is the headline chance. After the round where a program usually stops moving, the later bars stay at the final chance.

During counselling the index is rebuilt after each published round. A round already published is known, so its bar is 100 % if the rank is within that round's closing rank and 0 % if it is not. Only the rounds still to come carry uncertainty. In 2026, 71 % of forecasts were within 20 % of the real final cutoff before counselling, 87 % after round 1 and 97 % after round 2.

## The bands

| band | chance | reading |
| --- | --- | --- |
| Safe | 85 % or more | high chance at this rank |
| Iffy | 40 % to 85 % | possible, not locked |
| Delulu | 10 % to 40 % | a long shot |
| Doesn't matter yaar | under 10 % | hidden by default |

The filter **Doesn't matter yaar → Show** brings back the rows under 10 %. The URL and API parameter is `include_all=true`.

## The closing rank column

The predicted closing rank is where the forecast puts the pool's final closing rank, the rank with a 50 % chance. It is not last year's cutoff. For a female-only row it is the larger of the female-only and gender-neutral forecasts, because a female candidate is considered for both pools.

## Sorting

The default sort is balanced, institute score times branch score times chance, described in [balanced ranking](../technical/balanced-ranking.md). The other sorts are best chance, closing rank and institute. MHT-CET has no balanced sort. Filters and sorts run in the browser on the result already loaded.

## Data quality

| tag | years of history | reading |
| --- | --- | --- |
| `sufficient` | 3 or more | the steadiest forecasts |
| `inferred` | 2 | noisier |
| `pooled` | 0 or 1 | leans on the program's other pools or on similar programs, with a wider uncertainty |

The detail panel shows the tag and the round chart. A program new this season gets a forecast from its other seat pools or from the same branch at similar institutes, with a wider uncertainty.

[Back to getting started](../learn/getting-started.md)
