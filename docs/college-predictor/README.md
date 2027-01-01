# College Predictor

The college predictor turns past closing ranks into a chance of admission for every program at a student's rank. It covers JEE Main through JoSAA or CSAB, JEE Advanced through JoSAA, and MHT-CET through the Maharashtra CAP rounds. It runs at `/college-predictor`, and it is a planning aid, not an official allotment.

Tested on the 2022-2026 seasons, programs it marked Safe came through 96.2 % of the time. During counselling the index is rebuilt after each round, and in 2026 the predicted closing rank was within 20 % of the real final cutoff for 97 % of programs after round 2.

## Learn

| page | what it covers |
| --- | --- |
| [Getting started](learn/getting-started.md) | opening the tool, picking an exam, the first prediction, share links |
| [What you need to know](learn/what-you-need-to-know.md) | which rank to enter, categories, quotas, EWS, GFTI and CFI |

## How it works

| page | what it covers |
| --- | --- |
| [From rank to results](how-it-works/from-rank-to-results.md) | the chance, the bands, round bars, the closing rank column, sorting |

## Nerd stuff

| page | what it covers |
| --- | --- |
| [Prediction engine](technical/prediction-engine.md) | the runtime maths, round bars, female-only seats, band thresholds |
| [Index algorithms](technical/index-algorithms.md) | how the JoSAA, CSAB and MHT-CET indexes are built |
| [Mathematical foundations](technical/admissions-mathematical-foundations.md) | the structure of counselling that the model relies on |
| [Backtest](technical/backtest.md) | how accuracy is measured and how to run it |
| [2026 complete-season accuracy](technical/2026-complete-accuracy-report.md) | the pre-season forecast against the 2026 finals, CSAB and MHT-CET |
| [2026 accuracy, round by round](technical/2026-rounds-accuracy-report.md) | the forecast after each published 2026 round |
| [Balanced ranking](technical/balanced-ranking.md) | the default sort, institute score times branch score times chance |

## FAQs

| page | what it covers |
| --- | --- |
| [FAQs](faq.md) | short answers to common questions |

[Back to the ejam docs](../README.md)
