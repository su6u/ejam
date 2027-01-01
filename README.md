<p align="center">
  <img src="docs/assets/readme-logo.png" alt="ejam" width="600">
</p>

---

<p align="center">
  <a href="docs/README.md">Documentation</a>
  ·
  <a href="CONTRIBUTING.md">Contributing</a>
  ·
  <a href="LICENSE">License</a>
  ·
  <a href="NOTICE">Notice</a>
</p>

<br>

<p align="center">
  <img src="apps/web/public/media/og.png" alt="ejam" width="700">
</p>

<br>

## rant (#`^´)／

Somewhere along the way, helping students became a remarkably lucrative affair.

Nearly every tool I came across was closed-source, littered with ads and perpetually trying to sell me something.

And then there's the rather intimate relationship these platforms wish to establish with you.

**Alakh sir, do you really need my date of birth, phone number, and address??**

Papa mummy ka bhi DOB dedu? Time of birth bhi chahiye kya? Blood group? Aadhaar bhi le lo sir. 😭

*oh my fucking god.*

I was under the impression that *I* was the one asking the questions.

So I built what I wish existed.

**For students. From students.**

<br><br><br>

## tools (˶˃ ᵕ ˂˶) .ᐟ.ᐟ

<p align="center">
  <code>ejam</code> / <code>tools</code> / <code>college predictor</code>
</p>

<br>

A college predictor for JEE Main (JoSAA and CSAB), JEE Advanced and MHT-CET. Enter your rank and category, and it shows every program you could get with your chance of getting it by the last round.

<br>

### how it works?

A model reads every JoSAA closing rank since 2016 and writes one row per seat pool with a guess for this year's closing rank and how unsure that guess is. During counselling it runs again after every round. When you enter your rank, the site scores those rows in a couple of milliseconds.

A seat pool is one program for one category, quota and gender. IIT Bombay CSE for OBC-NCL female-only is one pool, and its OPEN gender-neutral seats are another.

<br>

#### 1. the forecast

A pool's guess starts from its own past cutoffs, with recent years counting more. Every cutoff also drifts 4.29 % deeper a year, because JoSAA keeps adding seats (57,063 in 2023, 67,323 in 2026).

Then the guess gets pulled toward the pool's siblings. The OPEN, OBC, SC, ST, EWS, PwD and female-only cutoffs of one branch rise and fall together, since they all track how badly students want that branch. λ sets how hard the pull is. It's refitted every season and capped at ±1 in log rank, about a factor of 2.7. A PwD pool has one or two seats, so its cutoff swings with whoever takes them, and it leans on its siblings the most.

A program running for the first time gets its guess from its other pools, or from the same branch at similar institutes.

<br>

<p align="center">
  <img src="docs/assets/figures/forecast-point.svg" alt="ln c-hat = own + λ · clip(sib − own, ±1)" width="46%" style="vertical-align:middle">
  &nbsp;&nbsp;
  <img src="docs/assets/figures/sibling-pooling.svg" alt="sibling seat pools move together, and a PwD pool is pulled toward them" width="46%" style="vertical-align:middle">
</p>

<br>

#### 2. the chance

ejam measures the gap between the guess ĉ and your rank r in log rank, so missing by 10 % means the same at rank 300 and at rank 30,000. The gap, divided by the pool's spread s, goes through a t(4) curve. It has fatter tails than a bell curve, because cutoffs sometimes jump way more than anyone expects. A rank equal to the guess gets 50 %.

**Safe** is 85 % or more, **Iffy** is 40 % to 85 % and **Delulu** is 10 % to 40 %. Anything under 10 % stays hidden unless you turn on **Doesn't matter yaar**.

<br>

<p align="center">
  <img src="docs/assets/figures/round-chance.svg" alt="P = F_t4((ln c-hat − ln r) / s)" width="46%" style="vertical-align:middle">
  &nbsp;&nbsp;
  <img src="docs/assets/figures/rank-to-chance.svg" alt="your rank read off the chance curve, with the safe, iffy and delulu bands" width="46%" style="vertical-align:middle">
</p>

<br>

For a female candidate, JoSAA checks both the gender-neutral and the female-only seats of a program, so ejam shows the better of the two chances.

<br>

#### 3. the rounds and the sort

JoSAA runs five to seven rounds, and a seat you get in one round stays yours unless you move up. So each round bar is the best chance up to that round, and the bars only go up. The bar at the last round the program usually appears in is the chance you see.

Once a round is published, its closing rank c<sub>a</sub> is a fact. A rank at or better than c<sub>a</sub> is at 100 %. A rank past it needs the cutoff to rise. 25 % to 55 % of cutoffs never move again, so the chance drops to π right past c<sub>a</sub>, and the rest of the curve comes from how far cutoffs rose in the last five seasons.

<br>

<p align="center">
  <img src="docs/assets/figures/nested-round-bars.svg" alt="each round bar is the best chance so far" width="46%" style="vertical-align:middle">
  &nbsp;&nbsp;
  <img src="docs/assets/figures/in-season-hurdle.svg" alt="the chance after a published round" width="46%" style="vertical-align:middle">
</p>

<br>

Then your list gets sorted. A 99 % seat in a branch you'd never pick shouldn't sit at the top, so the default sort multiplies your chance by an institute score and a branch score. A good NIT's CSE seat at 70 % scores 0.53 and beats an unknown college's CSE seat at 95 %, which scores 0.38. **Best chance** sorts by the chance alone.

<br>

<p align="center">
  <img src="docs/assets/figures/balanced-score.svg" alt="score = I/100 · B/100 · P" width="46%" style="vertical-align:middle">
  &nbsp;&nbsp;
  <img src="docs/assets/figures/balanced-sort.svg" alt="score contours over chance and quality, where the NIT at 70 % beats the unknown college at 95 %" width="46%" style="vertical-align:middle">
</p>

<br>

#### 4. CSAB and MHT-CET

CSAB fills the seats JoSAA leaves empty, so it gets its own forecast. 70 % comes from the program's final JoSAA cutoff and 30 % from CSAB's own last two seasons.

MHT-CET has no curve. Your chance is the share of past forecast misses under which the cutoff would still reach your rank.

<br>

### TL;DR

```mermaid
%%{init: {'theme': 'base', 'themeVariables': { 'primaryColor': '#0A0A0A', 'primaryTextColor': '#FFFFFF', 'primaryBorderColor': '#FFFFFF', 'lineColor': '#F45611', 'nodeBorder': '#FFFFFF', 'mainBkg': '#0A0A0A', 'edgeLabelBackground': 'transparent', 'clusterBkg': 'transparent', 'clusterBorder': 'transparent'}}}%%
flowchart LR
    classDef data fill:#0A0A0A,stroke:#888,stroke-width:1px,stroke-dasharray: 4 4,color:#FFF,rx:5px,ry:5px;
    classDef engine fill:#1A1A1A,stroke:#FFF,stroke-width:1.5px,color:#FFF,rx:5px,ry:5px;
    classDef output fill:#0A0A0A,stroke:#FFF,stroke-width:2px,color:#FFF,rx:15px,ry:15px;

    subgraph Offline [ Offline Build ]
        Data[(Past cutoffs)]:::data -->|Forecast| Index[Predictor Index]:::engine
    end

    subgraph Live ["Live Predictor&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;"]
        User[/Your Rank Input/]:::data -.-> Engine{Prediction Engine}:::engine
        Index ==> Engine
        Engine -->|Round bars + final chance| Out([Safe / Iffy / Delulu]):::output
    end
```

<br>

<p align="left">
  <a href="docs/README.md"><code><b>Read the full documentation ↗</b></code></a>
</p>

<br><br><br>

## credits [^._.^]ﾉ彡

<p align="center">
  Dashboard layout adapted from <a href="https://efferd.com/">Efferd</a> by <a href="https://x.com/shabanhr">Shaban</a><br>
  Charts adapted from <a href="https://evilcharts.com/">EvilCharts</a> by <a href="https://x.com/legionsdev">Gurbinder</a><br>
  A few illustrations from <a href="https://icons8.com/">Icons8</a>
</p>

<br><br><br>

## sponsors /ᐠ. ｡.ᐟ\ᵐᵉᵒʷˎˊ˗

<p align="center">
  <a href="https://github.com/sponsors/su6u"><img src="docs/assets/sponsor.png" alt="No sponsors yet" width="30%"></a>
</p>

Sponsorships keep the site alive. If you're a student, pretend you never saw this :)

<p align="center">
  <a href="https://github.com/sponsors/su6u"><code><b>Sponsor the project 💖</b></code></a>
</p>

<br><br><br>

<p align="center">
  <strong>→ <a href="docs/README.md">Documentation</a></strong>
  ·
  <strong><a href="https://ejam.in/college-predictor">Try College Predictor</a></strong>
  ·
  <strong><a href="https://github.com/su6u/ejam/issues/new?labels=tool-request&title=Tool+request%3A+&body=%23%23+Tool+name%0A%3C%21--+e.g.+NEET+college+predictor+--%3E%0A%0A%0A%23%23+What+should+it+do%3F%0A%3C%21--+What+problem+would+it+solve%3F+A+few+sentences+is+enough.+--%3E%0A%0A%0A%23%23+Who+is+it+for%3F%0A%3C%21--+e.g.+JEE+Main%2C+NEET+UG%2C+counselling+season+--%3E%0A%0A%0A%23%23+Anything+else%3F+%28optional%29%0A%3C%21--+Links%2C+screenshots%2C+or+similar+tools+you+like+--%3E%0A">Request a tool</a></strong>
</p>
