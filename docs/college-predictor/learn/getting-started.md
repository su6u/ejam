# Getting started

A prediction needs a rank, a category, a gender and, for JEE Main and CSAB, a quota and home state. The tool matches that profile against the seat pools it applies to and returns every program with its chance of admission by the final round. A JEE profile asked again within ten minutes answers from the tab's cache without a network request.

## Counselling bodies

| body | when | institutes |
| --- | --- | --- |
| JoSAA | after JEE Main and JEE Advanced results, five to seven rounds | IITs on the Advanced rank, NITs, IIITs and GFTIs on the Main rank |
| CSAB | after JoSAA, for seats left vacant, two special rounds | NITs, IIITs and GFTIs, with separate cutoffs |
| Maharashtra CAP | after MHT-CET results, four rounds | Maharashtra engineering colleges |

Allotment uses the counselling rank, never the percentile or the marks.

## Exam routing

```mermaid
%%{init: {'theme': 'base', 'themeVariables': { 'primaryColor': '#0A0A0A', 'primaryTextColor': '#FFFFFF', 'primaryBorderColor': '#FFFFFF', 'lineColor': '#F45611', 'nodeBorder': '#FFFFFF', 'mainBkg': '#0A0A0A', 'edgeLabelBackground': 'transparent', 'clusterBkg': 'transparent', 'clusterBorder': 'transparent'}}}%%
flowchart LR
    classDef step fill:#1A1A1A,stroke:#FFF,stroke-width:1.5px,color:#FFF,rx:5px,ry:5px;
    classDef choice fill:#0A0A0A,stroke:#888,stroke-width:1px,stroke-dasharray: 4 4,color:#FFF,rx:5px,ry:5px;
    classDef out fill:#0A0A0A,stroke:#FFF,stroke-width:2px,color:#FFF,rx:15px,ry:15px;

    Open[Open tool]:::step --> Exam{Exam}:::choice
    Exam -->|JEE Main| Body{JoSAA / CSAB}:::choice
    Exam -->|JEE Advanced| IIT[IITs]:::step
    Exam -->|MHT-CET| CAP[Maharashtra CAP]:::step
    Body -->|JoSAA| NIT[NIT / IIIT / GFTI]:::step
    Body -->|CSAB| Vacant[Vacant seats]:::step
    NIT --> Rank[Rank + profile]:::step
    Vacant --> Rank
    IIT --> Rank
    CAP --> Rank
    Rank --> Predict[Predict colleges]:::step
    Predict --> Results([Filter / sort]):::out
```

## Steps

1. Open `/college-predictor`. Share links with predictor parameters land here too, and so do old links to `/`.
2. Pick the exam. JEE Main asks for the counselling body, JoSAA or CSAB. JEE Advanced covers IITs on the All India quota and hides the quota and home-state fields. MHT-CET asks for the CAP candidature type and the eligibility fields of the Maharashtra rules.
3. Enter the rank and the profile.
4. Click **Predict colleges**. The inputs sync to the URL, and a complete URL runs the prediction when it opens.
5. Filter and sort. The sidebar filters by institute type and band and shows or hides the long shots. The table sorts by Balanced, Best chance, Closing rank or Institute. A row opens a detail panel with the round-by-round chart.

| input | JEE Main and CSAB | JEE Advanced | MHT-CET |
| --- | --- | --- | --- |
| rank | 1 to 500,000 | 1 to 50,000 | 1 to 1,000,000 |
| category | General, Gen-EWS, OBC-NCL, SC, ST | same | the CAP categories |
| gender | Neutral or Female | same | ladies-seat eligibility |
| quota | OS, HS or AI, OS by default | All India | CAP candidature type and home university |
| home state | needed for OS and HS | not used | not used |

The rank limits are explained in the [FAQ](../faq.md#what-are-the-rank-limits).

## Share links

| parameter | meaning |
| --- | --- |
| `rank` | the counselling rank |
| `exam` | `jee-main`, `jee-advanced` or `mht-cet` |
| `counselling` | `josaa` or `csab`, for JEE Main |
| `category` | `gen`, `gen-ews`, `obc`, `sc` or `st` |
| `gender` | `neutral` or `female` |
| `quota` | `os`, `hs` or `ai` |
| `state` | the home state, as spelled in the institute registry |
| `ews` | `true` adds an EWS comparison pass for a General student |
| `include_all` | `true` shows programs below a 10 % chance |

MHT-CET links use their own keys (`mht_candidature`, `mht_category`, `mht_ladies`, `mht_home_university`, `mht_tfws`, `mht_pwd`, `mht_orphan`, `mht_minority`) next to `rank`, `ews` and `include_all`.

## Next

| page | what it covers |
| --- | --- |
| [What you need to know](what-you-need-to-know.md) | which rank to enter, categories, quotas, EWS |
| [From rank to results](../how-it-works/from-rank-to-results.md) | what the chance, the bands and the bars mean |
