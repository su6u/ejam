# Mathematical foundations

JoSAA allots seats by multi-round deferred acceptance, and each program's closing rank is the rank at which its seats run out. This page explains the structure of that process that the model relies on. The model itself is in [index algorithms](index-algorithms.md) and the runtime maths in [prediction engine](prediction-engine.md).

| property of the process | where the model uses it |
| --- | --- |
| admission by one round implies admission by every later round | round bars combine by a running maximum |
| closing ranks move with seats and demand | a yearly drift close to the growth in seats |
| pools of one program share its demand | sibling pooling |
| a small pool's cutoff is one candidate's rank | the seat-signature covariates of the scale |
| a female candidate competes in two pools | the union of the two chances |
| many cutoffs never move after a round | the atom of the in-season hurdle model |

## Nested rounds

A student allotted a seat in round $i$ keeps it in later rounds unless they move up to a program they prefer. Let $E_j$ be the event that the student holds the program by round $j$. Then $E_1 \subseteq E_2 \subseteq \dots$, and

$$
P(E_1 \cup \dots \cup E_j) = P(E_j)
$$

The engine computes per-round chances and takes their running maximum, which equals $P(E_j)$. Multiplying failure chances, $1 - \prod_i (1 - P_i)$, would treat the rounds as independent and add probability that is not there. Averaging the round chances would always come out below the final chance.

## Cutoffs, seats and demand

A program's cutoff clears its seats. Every program fills its seats with the students above its cutoff who prefer it to everything else they can get.

In rank space, if the share of students at each rank who would take a program stays the same, the program's closing rank is its seats divided by that share. So closing ranks move when seats change, at the program or at its close substitutes, and when preferences move between programs. The number of students sitting the exam does not enter.

JoSAA seats grew 4.9 %, 5.0 % and 7.1 % a year from 2023 to 2026, and the model's yearly drift of 4.29 % sits in that range.

## Seat pools of one program

The OPEN, OBC-NCL, SC, ST, EWS, PwD, female-only and home-state pools of one branch at one institute draw on the same demand for that branch. When the branch becomes more popular, all its cutoffs tighten together. Their log cutoffs therefore sit on stable lines against the OPEN gender-neutral pool, and a pool with a thin history can borrow its level from its siblings.

## Small seat pools

Think of the students who would take a seat pool as arriving along the rank line as a Poisson process with intensity $\Lambda(r) = a r^\beta$. The closing rank $C$ of a pool with $n$ seats is the $n$-th arrival, so

$$
a\,C^\beta \sim \text{Gamma}(n, 1),\qquad \mathbb{E}[\ln C] = \frac{\psi(n) - \ln a}{\beta},\qquad \operatorname{Var}[\ln C] = \frac{\psi'(n)}{\beta^2}
$$

The variance falls fast with $n$, so a one-seat pool is the noisiest kind of pool. Its cutoff is a single candidate's rank, and it opens and closes at the same rank, which holds for 99.4 % of one-seat pools in the 2025 and 2026 seat matrices. The model reads that signature from past seasons and widens the scale of those pools.

The same law gives the effect of a seat change, $(\psi(n_T) - \psi(n_{T-1}))/\beta$ on the expected log cutoff.

## Female supernumerary seats

Female-only seats are supernumerary and share the rank list with the gender-neutral seats. A female candidate with rank $r$ holds program $p$ when $r \le \max(A_F, A_{GN})$, where $A_F$ and $A_{GN}$ are the two pools' closing ranks. The engine shows $\max(P_F, P_{GN})$, in every round and at the final, which is exact when the two cutoffs move together.

## Movement during counselling

During counselling a cutoff rises when seats come free and the pool's queue moves down. If each of $n$ seats is vacated with probability $w$, the cutoff does not move at all with probability $(1 - w)^n$. That is why the remaining movement $D = \ln(\text{final}/c_a)$ has an atom at zero, and why the in-season model is a hurdle, a probability of moving times a law for how far.

## The t(4) law

The model writes the final closing rank as $\ln A = \ln \hat{c} + s\,\varepsilon$ with $\varepsilon \sim t_4$. Closing ranks sometimes jump, so the tails need to be heavier than a normal law's. Four degrees of freedom have a closed-form distribution function

$$
F_{t_4}(x) = \frac12 + \frac{x\,(x^2 + 6)}{2\,(x^2 + 4)^{3/2}}
$$

so a chance costs a few arithmetic operations. On out-of-sample errors from 2020 to 2026, 0.7-6 % of standardised errors fall beyond three scales, against 4 % for t(4) and 0.3 % for a normal law.

## The score

A forecast of a closing rank is a distribution, and the student sees it as a curve of chances over rank. The continuous ranked probability score integrates the squared error of that curve over rank,

$$
\text{crps}(F, A) = \int \big(F(r) - \mathbf{1}\{r \le A\}\big)^2\, d\ln r
$$

It is a proper score, so a forecast scores best in expectation when its chances are the true ones. The scale model is fitted by minimising it directly.
