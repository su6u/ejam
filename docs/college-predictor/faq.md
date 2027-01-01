# FAQs

ejam is a hobby project and no official NTA, JoSAA, CSAB or CET Cell service. Confirm ranks, eligibility and seat counts on the official portals before locking choices.

## Predictions

### Does a Safe band mean a guaranteed seat?

No. Safe means the chance of admission by the final round is at least 85 %. On 2022-2026 backtests Safe rows were reached 96.2 % of the time, so about one Safe row in 26 was missed. Seats, categories and choice-filling order all move cutoffs from one season to the next.

### How accurate are the numbers?

On the 2022-2026 backtests the shown chances match what happened to within about 2 points on average. Safe rows were reached 96.2 % of the time, Iffy rows 63.2 % and Delulu rows 19.6 %. Before counselling, 6 to 7 in 10 predicted closing ranks land within 20 % of the real one. Accuracy varies by season. In 2024 a shown 50 % was reached only 29 % of the time, while in 2026 it was reached 53 % of the time. The details are in the [2026 complete-season report](technical/2026-complete-accuracy-report.md).

### Why do the numbers change during counselling?

The index is rebuilt after each published round. A round already published is known exactly, so its bar becomes 0 % or 100 %, and only the rounds still to come stay uncertain. In 2026 the predicted closing rank was within 20 % of the real final cutoff for 71 % of programs before counselling, 87 % after round 1 and 97 % after round 2. The [rounds report](technical/2026-rounds-accuracy-report.md) has every round.

### Why might results differ from other predictors?

Many predictors copy last year's closing rank as a hard cutoff. ejam forecasts this season's closing rank from several seasons of history and from the program's other seat pools, and gives a chance instead of a yes or no. Matching on degree, duration, category and quota also changes which rows appear.

### Why are some colleges missing?

A row appears only when the program runs this season in the chosen seat type, gender and quota. Between seasons that means it ran last season, or ran in one of the last four seasons while the same program ran last season. Home-state filtering removes HS rows of other states and OS rows of the home state. A program that appears for the first time shows up once the season's seat matrix or first round lists it.

### What are the rank limits?

| exam | accepted range |
| --- | --- |
| JEE Main | 1 to 500,000 |
| CSAB | 1 to 500,000 |
| JEE Advanced | 1 to 50,000 |
| MHT-CET | 1 to 1,000,000 |

These are not official caps. They are the ranges where the tool has seat pools to score. JoSAA and CSAB cutoffs for NITs, IIITs and GFTIs end well before 500,000, and the limit leaves room for edge cases. IIT counselling draws on a few tens of thousands of qualified candidates, so JEE Advanced stops at 50,000. Outside these ranges the app rejects the rank instead of returning empty results.

### What do Safe, Iffy, Delulu and Doesn't matter yaar mean?

| band | chance |
| --- | --- |
| Safe | 85 % or more |
| Iffy | 40 % to 85 % |
| Delulu | 10 % to 40 % |
| Doesn't matter yaar | under 10 % |

The bands are fixed thresholds on the chance, for scanning the table. The maths is in [from rank to results](how-it-works/from-rank-to-results.md).

### Why are Doesn't matter yaar rows hidden by default?

Under 10 % they mostly clutter the list. The filter **Doesn't matter yaar → Show** brings them back, and so does `include_all=true` in the URL or API.

### What is the predicted closing rank on each row?

It is the forecast of where the pool closes after the final round this season, the rank at which the chance is 50 %. It comes from weighted history, a capped trend, a yearly drift of 4.29 % and the program's other seat pools. It is not last year's cutoff copied forward.

### What do the round bars mean?

Each bar is the chance of being admitted by that round. The bars never go down, because a seat held in one round is kept in the next unless the student moves up. The last active bar is the headline chance, and later bars stay at it.

### Why is the Predict button disabled after a run?

It turns on again when a main input changes, the rank, category, gender, quota, home state, exam or counselling body. Sidebar filters run in the browser and need no new prediction.

## Categories and quotas

### Why does the tool ask for a home state?

For HS and OS quotas in JEE Main and CSAB, the seat pools that apply depend on whether the institute is in the student's home state. HS seats are for students domiciled there and OS seats are for everyone else. AI ignores the home state. The default quota is OS.

### How does EWS work?

Gen-EWS in the category list predicts against the EWS seat pools. `ews=true` in a JEE link runs a second pass on EWS pools for a General student who is weighing an EWS certificate. Both assume the student really qualifies for EWS at counselling.

### Are GFTI and CFI the same?

Yes. JoSAA documents say GFTI, and ejam's index and badges say CFI.

### How do female-only seats work?

JoSAA considers a female candidate for both the gender-neutral and the female-only seats of a program. A female-only row shows the larger of the two pools' chances, and its closing rank is the larger of the two forecasts.

### How are JEE Main, JEE Advanced and CSAB different in the app?

JEE Main with JoSAA covers NITs, IIITs and CFIs through the JoSAA rounds. JEE Advanced covers IITs on the All India quota from the same JoSAA index. CSAB is the supplementary counselling after JoSAA for vacant seats, with its own index, and its closing ranks usually sit at higher rank numbers.

## Share links

### How do share links work?

The main inputs sync to the URL (`rank`, `exam`, `counselling`, `category`, `gender`, `quota`, `state`, `ews`, `include_all`, and the `mht_*` keys for MHT-CET). A complete URL runs the prediction when it opens. Old links to `/` with these parameters redirect to `/college-predictor`.

## Data and the project

### Where does the data come from?

Public JoSAA and CSAB opening and closing ranks and seat matrices, and Maharashtra CET Cell cutoff PDFs. The files are under `data/datasets/engineering/`, the official source URLs in `data/sources/engineering/jee.json` and `data/sources/engineering/mht-cet.json`, and institute details with NIRF ranks in `data/reference/engineering/`.

### Can the data be trusted?

The cutoffs are transcribed from official pages and PDFs, and transcription errors and gaps happen. Some scraped seasons stop before the last round. Every API response carries provenance, the catalog version and the datasets behind the prediction, and the release checksums are described in [DATA.md](../DATA.md).

### Is ejam free?

Yes. There is no account and no paywall, and the source is AGPL. ejam is not affiliated with NTA, JoSAA, CSAB, the CET Cell or any institute.

### What does the Balanced sort do?

It multiplies the chance by an institute score and a branch score, $\frac{I}{100} \cdot \frac{B}{100} \cdot P$. It is a navigation aid and no official ranking. Best chance and Closing rank sort by chance or competitiveness alone. The formula is in [balanced ranking](technical/balanced-ranking.md).

## More reading

| page | what it covers |
| --- | --- |
| [From rank to results](how-it-works/from-rank-to-results.md) | the chance, bands and round bars |
| [Prediction engine](technical/prediction-engine.md) | the runtime maths |
| [Index algorithms](technical/index-algorithms.md) | the offline index build |
| [DATA.md](../DATA.md) | fetching, verifying and rebuilding the data |
