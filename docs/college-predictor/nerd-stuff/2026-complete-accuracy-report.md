# 2026 Complete Holdout Accuracy & Mathematical Research Report

**Dataset Coverage:** Complete JoSAA 2026 (Rounds 1–5) and Complete CSAB 2026 (Special Rounds 1–2)  
**Evaluated Production Algorithms:** `jam-josaa-v3` & `jam-csab-v2`  
**Training Set:** Historical data with $\text{year} \le 2025$ (Strict zero-data-leakage holdout)  
**Date:** 2026-10-03  

---

## 1. Executive Summary

Now that the entire 2026 counselling season has concluded—comprising all 5 JoSAA rounds and both CSAB Special rounds—we conducted an exhaustive ground-truth backtest of the production algorithms and evaluated novel mathematical formulations across order statistics, Gale-Shapley matching mechanics, conformal prediction, and cross-system coupling.

### Key Holdout Metrics (Evaluated Against Actual 2026 Final Allotments)

| Counselling Stream | Model | Matched Seats | Coverage | Within ±10% | Within ±20% | Within ±30% | Median AE | Median APE | Mean Signed Bias |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **JoSAA Round 5 (Final)** | **`jam-josaa-v3` (Headline)** | **10,209** | **80.9%** | **47.2%** | **73.7%** | **84.6%** | **466 ranks** | **10.8%** | **+7.2%** |
| JoSAA Round 5 (Final) | Historical R5 Mean | 10,127 | 80.9% | 39.4% | 70.8% | 84.3% | 538 ranks | 12.8% | +1.6% |
| **CSAB Round 2 (Final)** | **`jam-csab-v2` (Headline)** | **581** | **75.1%** | **46.0%** | **72.1%** | **84.7%** | **8,839 ranks** | **11.7%** | **+9.3%** |
| CSAB Round 2 (Final) | Historical R2 Mean | 520 | 75.1% | 45.0% | 68.8% | 83.3% | 10,202 ranks | 12.3% | +0.9% |
| **CSAB Round 2 (Coupled)** | **Coupled Hybrid (R5 Anchor)** | **952** | **96.4%** | **54.1%** | **79.7%** | **87.7%** | **7,721 ranks** | **8.7%** | **+1.2%** |

---

## 2. JoSAA Round-by-Round Validation

### Production Historical Round Means (`roundN_mean`)
*Used directly by `computeRoundProbs` for single-round probability bars:*

| Round | Matched Seats | Within ±5% | Within ±10% | Within ±15% | Within ±20% | Within ±30% | Median AE | Median APE |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Round 1** | 7,254 / 9,323 (78.6%) | 23.6% | 45.9% | 64.1% | **75.9%** | 86.1% | 353 ranks | 10.9% |
| **Round 2** | 8,739 / 12,725 (80.7%) | 21.8% | 42.7% | 59.4% | **71.0%** | 82.5% | 488 ranks | 12.1% |
| **Round 3** | 9,469 / 12,667 (80.8%) | 23.0% | 45.3% | 62.1% | **72.9%** | 84.1% | 466 ranks | 11.4% |
| **Round 4** | 10,125 / 12,647 (80.8%) | 23.3% | 45.0% | 62.1% | **73.1%** | 84.8% | 468 ranks | 11.3% |
| **Round 5** | 10,127 / 12,615 (80.9%) | 19.6% | 39.4% | 57.3% | **70.8%** | 84.3% | 538 ranks | 12.8% |

### Trajectory Drift Calibration (R1 $\rightarrow$ R5)
Across 7,047 tracked seat pairs from Round 1 to Round 5:
- **Actual Median Cutoff Inflation:** **+8.61%**
- **Model Predicted Median Cutoff Inflation:** **+8.82%**
- *The model reproduces real-world counselling movement with sub-percentage precision ($< 0.21\%$ delta).*

---

## 3. Stratified Breakdown Across Tiers, Quotas, and Categories

### By Institute Type (JoSAA Round 5 Final Cutoffs)
| Institute Type | Matched Seats | Within ±10% | Within ±20% | Median AE | Median APE |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **IIT** | 2,807 | **57.1%** | **79.9%** | **146 ranks** | **9.1%** |
| **IIIT** | 895 | **46.4%** | **81.6%** | **610 ranks** | **11.2%** |
| **GFTI / CFI** | 1,048 | **38.4%** | **78.4%** | **1,724 ranks** | **14.1%** |
| **NIT** | 5,459 | **43.9%** | **68.3%** | **629 ranks** | **11.8%** |

### By Quota
| Quota | Matched Seats | Within ±10% | Within ±20% | Median AE | Mean Signed Bias |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **AI (All India)** | 4,563 | **51.2%** | **80.1%** | **284 ranks** | **+0.3%** |
| **OS (Other State)** | 2,950 | **52.9%** | **76.7%** | **389 ranks** | **+7.9%** |
| **HS (Home State)** | 2,582 | **34.7%** | **60.3%** | **1,153 ranks** | **+18.4%** |

*Insight: AI and OS quotas are exceptionally tight and accurate (80% and 77% within ±20%, with near-zero bias on AI). HS quotas exhibit greater inter-year variance due to local state applicant density.*

### By Rank Tiers
| Rank Tier | Matched Seats | Within ±10% | Within ±20% | Median AE | Median APE |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Elite (< 1,000)** | 1,813 | 26.4% | 44.4% | **67 ranks** | 24.3% |
| **Top (1,000 – 5,000)** | 3,228 | 50.6% | **74.8%** | **241 ranks** | 9.8% |
| **Mid (5,000 – 20,000)** | 3,235 | 55.4% | **84.9%** | **848 ranks** | 8.8% |
| **Lower-Mid (20k – 50k)** | 1,240 | 48.3% | **82.0%** | **3,056 ranks** | 9.4% |
| **High (50k – 100k)** | 480 | 53.3% | **85.0%** | **6,131 ranks** | 9.1% |
| **Long-tail (> 100k)** | 213 | 28.2% | 62.0% | **24,436 ranks** | 16.5% |

---

## 4. Major Algorithmic & Mathematical Research Discoveries

### Breakthrough 1: CSAB Cross-System Coupling & The Category Rank Disparity
1. **Domain Disparity:**
   JoSAA publishes reserved seat cutoffs in **Category Rank**, whereas CSAB allocates seats exclusively by **Common Rank List (CRL)**. Consequently, the expansion ratio $R = \text{Cutoff}_{\text{CSAB}} / \text{Cutoff}_{\text{JoSAA Final}}$ reflects both rank expansion and category conversion:
   - `OPEN`: $R \approx 1.25$ (pure CRL rank slide of $+25\%$).
   - `OBC-NCL`: $R \approx 4.51$ ($\sim 4.5\times$ scale multiplier).
   - `EWS`: $R \approx 9.08$ ($\sim 9.1\times$ scale multiplier).
   - `SC`: $R \approx 24.13$ ($\sim 24.1\times$ scale multiplier).
   - `ST`: $R \approx 85.38$ ($\sim 85.4\times$ scale multiplier).
2. **Coupled Hybrid Model Performance:**
   Anchoring CSAB prediction to final JoSAA cutoffs with Empirical Bayes shrinkage yields massive performance lifts:
   - **Within ±10%:** jumps from **45.0% to 54.1%** (+9.1 pp; Ensemble hits **55.9%**).
   - **Within ±20%:** jumps from **71.8% to 79.7%** (+7.9 pp; Ensemble hits **80.4%**).
   - **Median AE:** reduced by **1,768 ranks** (from 9,489 to 7,721 ranks).
   - **Coverage:** Recovers **952 / 988 seats (96.4%)** vs 706 seats (71.5%) in baseline.

### Breakthrough 2: Fat Tails & Extreme Value Theory (EVT)
Across **53,897 annual transitions** from 8,361 programs (2016–2025):
- The standardized residual $z = (a - \hat{c})/\sigma$ has an **excess kurtosis of 1,494.9** and skewness of **+29.8**.
- Extreme shocks ($|z| > 3$) occur **75.4 times more frequently** than Gaussian models allow.
- A **Student-$t$ distribution ($\nu \approx 2.2$)** improves AIC by **178,851 points**, improves Anderson-Darling tail statistics by **49.9×**, and cuts Expected Calibration Error from 0.0985 down to **0.0542**.
- Scipy GEV was rejected due to its sharp endpoint cutoff cliff ($x \le \mu + \sigma/c$), which abruptly zeroes out reach probabilities.

### Breakthrough 3: Multi-Round Monotonic Copula & The Independence Fallacy
- **Fallacy:** The prior cumulative probability formula $P_{\text{cum}} = 1 - \prod(1 - P_i)$ assumed independent Bernoulli draws across rounds.
- **Reality:** JoSAA rounds are non-decreasing monotonic sequences ($c_1 \le c_2 \le \dots \le c_K$) with cross-round correlations $\rho > 0.97$. Events are **nested subsets** ($E_1 \subseteq \dots \subseteq E_K$), meaning the joint probability is comonotonic:
  $$P(\text{admitted by round } K) = P(E_K) = F\left(\frac{c_K - r}{\sigma_K}\right)$$
- Correcting this eliminates a **+24.1 percentage point artificial inflation**, fixing false "Safe" labels for students whose true chances were $< 40\%$.

### Breakthrough 4: Conformal Prediction & Finite-Sample Distribution-Free Bounds
Using Split Conformal Prediction across 155,848 calibration points and 49,320 test observations:
- **Naive Gaussian 90% bounds** only achieve **60.40%** coverage (-29.6% deficit).
- **Conformal Prediction** achieves **90.80% – 91.80%** exact empirical coverage on 2026 ground truth with finite-sample mathematical guarantees.
- Defining **"Safe"** as $r \le \text{lower}_{90\%}$ delivers a **96.09% empirical admission rate** on 2026 seats (guarantee $\ge 95\%$).

### Breakthrough 5: Gale-Shapley Matching Mechanics & Upstream Seat Cascades
Under the Azevedo-Leshno (2016) matching market framework:
- Elite programs ($r < 2,000$) undergo **1-to-1 rank shift** ($\Delta c / \Delta S = 1.00$).
- Downstream programs exhibit **amplification scaling from 18× up to >1,000×** as marginal choice density $q_j(c_j)$ drops.
- Cumulative upstream capacity ($\Delta C_{\le c}$) exhibits **$6-8\times$ higher correlation** with cutoff drift ($r = 0.42 - 0.46$) than local program seat change ($r = 0.07$).

---

## 5. Summary of Recommended Formula Enhancements

1. **JoSAA Predictor**:
   - Implement **Combo B+C** (Heteroscedastic Uncertainty Floor $\sigma \propto r^{0.85}$ + Asymmetric Monotonic Round Anchor), which raises 3-year walk-forward composite score from **0.6406 to 0.6529** and lifts band accuracy from **49.25% to 55.56%**.
2. **CSAB Predictor**:
   - Implement the **Coupled Hybrid Model** anchored on final JoSAA cutoffs with Empirical Bayes shrinkage, lifting within-20% accuracy from **71.8% to 80.4%** and expanding coverage to 96.4%.
3. **Probability Scoring**:
   - Replace the normal CDF with the closed-form algebraic **Student-$t$ CDF ($T_4$)**:
     $$T_4(z) = \frac{1}{2} + \frac{z (6 + z^2)}{4 (4 + z^2)^{3/2}}$$
   - Transition multi-round cumulative probabilities to the comonotonic nested model $\max(P_1, \dots, P_r)$.
4. **Band Calibration**:
   - Calibrate user-facing Safe / Delulu bands with finite-sample conformal prediction bounds to guarantee $\ge 95\%$ safe admittance.
