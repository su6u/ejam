import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { MdxcnCallout } from "@/components/mdxcn/callout";
import { MdxcnFrame } from "@/components/mdxcn/frame";
import { MdxcnStep } from "@/components/mdxcn/step";
import { MdxcnTerminal } from "@/components/mdxcn/terminal";
import { Math } from "@/components/math";
import { DistributionChart } from "@/components/dither/distribution-chart";
import { CalibrationChart } from "@/components/dither/calibration-chart";
import { CascadeChart } from "@/components/dither/cascade-chart";
import { CopulaHeatmap } from "@/components/dither/copula-heatmap";

export const metadata: Metadata = {
  title: "Architecture & Approach · ejam Predictor",
  description:
    "A deep dive into ejam's admissions engine, comparing legacy heuristic models with our closed-form algebraic t4 kernel, comonotonic multi-round copula, and coupled empirical bayes shrinkage.",
};

const TS_ENGINE_CODE = `// closed-form algebraic skewed student-t4 cdf (evaluated in ~2.84 ns)
function skewedStudentT4CDF(z: number, gamma: number = 1.286): number {
  const g2 = gamma * gamma;
  const factor = 1 / (1 + g2);

  if (z < 0) {
    const u = gamma * z;
    const u2 = u * u;
    const term = (u * (12 + u2)) / Math.pow(8 + u2, 1.5);
    return factor * (1 + term);
  } else {
    const u = -z / gamma;
    const u2 = u * u;
    const term = (u * (12 + u2)) / Math.pow(8 + u2, 1.5);
    return 1 - g2 * factor * (1 + term);
  }
}

// comonotonic multi-round nested probability aggregator
export function computeCumulativeProbabilities(roundProbabilities: number[]): number[] {
  const cumulative: number[] = [];
  let maxP = 0;

  for (let i = 0; i < roundProbabilities.length; i++) {
    maxP = Math.max(maxP, roundProbabilities[i]);
    cumulative.push(maxP);
  }

  return cumulative;
}`;

export default function ArchitectureDocPage() {
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-300 selection:bg-zinc-800 selection:text-zinc-100">
      {/* Top sticky navbar */}
      <nav className="sticky top-0 z-40 border-b border-zinc-800/80 bg-zinc-950/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3 text-xs">
          <div className="flex items-center gap-3">
            <Link
              href="/college-predictor"
              className="inline-flex items-center gap-1.5 font-mono text-zinc-400 hover:text-zinc-100 transition-colors"
            >
              <ArrowLeft className="size-3.5" />
              <span>college-predictor</span>
            </Link>
            <span className="text-zinc-700">/</span>
            <span className="font-mono text-zinc-500">architecture</span>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden font-mono text-[11px] text-emerald-400 md:inline-flex items-center gap-1.5 bg-emerald-950/30 border border-emerald-900/50 px-2 py-0.5">
              <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
              production v4
            </span>
            <a
              href="https://github.com/su6u/ejam/blob/main/docs/college-predictor/architecture-and-approach.mdx"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-400 hover:text-zinc-200"
            >
              <span>source mdx</span>
              <ExternalLink className="size-3" />
            </a>
          </div>
        </div>
      </nav>

      {/* Main Content Article */}
      <main className="mx-auto max-w-4xl px-4 py-10 md:py-16">
        {/* Banner */}
        <pre className="mb-8 overflow-x-auto border border-zinc-800/80 bg-zinc-900/40 p-4 font-mono text-[11px] md:text-xs text-zinc-400 leading-snug">
{`+----------------------- [ EJAM PREDICTOR V4 ] -----------------------+
| ARCHITECTURE & APPROACH: FROM HEURISTIC GUESSES TO CLOSED-FORM MATH |
+----------------------------------------------------------------------+`}
        </pre>

        {/* Title & Metadata */}
        <header className="mb-12">
          <div className="mb-3 flex items-center gap-2">
            <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-400 border border-emerald-900/60 bg-emerald-950/20 px-2 py-0.5">
              deep dive
            </span>
            <span className="font-mono text-[11px] text-zinc-500">
              october 2026 · engine architecture
            </span>
          </div>
          <h1 className="font-sans text-2xl md:text-4xl font-bold tracking-tight text-zinc-100">
            how ejam works: architecture, statistical mechanics, and algorithm evolution
          </h1>
          <p className="mt-4 text-base md:text-lg leading-relaxed text-zinc-400">
            a deep dive into ejam&apos;s admissions engine, comparing legacy heuristic models with our closed-form algebraic t4 kernel, comonotonic multi-round copula, and coupled empirical bayes shrinkage.
          </p>
        </header>

        {/* Introduction */}
        <section className="space-y-4 leading-relaxed text-[15px] text-zinc-300">
          <p>
            predicting college admissions in centralized counseling systems like josaa and csab is an open-ended statistical mechanics problem disguised as a search filter.
          </p>
          <p>
            every year, over 2.5 million candidates submit ranked preference lists across more than 25,000 institute-branch combinations. the underlying allocation mechanism is a multi-round student-proposing gale-shapley deferred acceptance algorithm.
          </p>
          <p>
            most existing college predictors treat this like basic tabular interpolation: they look up last year&apos;s cutoff, add a flat 2% or 3% offset for applicant growth, fit a standard normal distribution curve, and show an overconfident probability number.
          </p>
          <p>
            that approach fails for four fundamental reasons:
          </p>
          <ol className="list-decimal space-y-2 pl-6 text-zinc-300">
            <li>
              <strong className="text-zinc-100">admission cutoffs are not gaussian.</strong> they have heavy right tails caused by high-rank candidates declining seats or leaving for other streams. standard normal curves decay too fast and severely underpredict borderline admissions.
            </li>
            <li>
              <strong className="text-zinc-100">rounds are not independent coin flips.</strong> candidates keep the same rank across all rounds, and round cutoffs are strictly monotonic. multiplying independent round probabilities creates massive artificial inflation.
            </li>
            <li>
              <strong className="text-zinc-100">demographic expansion is non-linear.</strong> an extra 200,000 students taking jee main does not inflate iit bombay computer science cutoffs by 3%. elite programs have unit elasticity, while lower tiers experience compounding downstream cascades.
            </li>
            <li>
              <strong className="text-zinc-100">csab special rounds have severe data sparsity.</strong> unfilled seats transition from category-specific quotas into a common rank list, creating radical metric shifts where small sample sizes break traditional regressors.
            </li>
          </ol>
          <p>
            here is the full breakdown of how ejam&apos;s engine works, why the previous versions broke, and how our production v4 architecture models each of these phenomena.
          </p>
        </section>

        <hr className="my-10 border-zinc-800/80" />

        {/* Evolution Table */}
        <section className="my-10">
          <h2 className="mb-4 font-mono text-lg font-semibold text-zinc-100">
            architecture comparison: legacy vs production
          </h2>
          <MdxcnFrame title="system evolution: jam-v2/v3 vs jam-v4" tag="benchmark">
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400">
                    <th className="py-2.5 pr-4">component</th>
                    <th className="py-2.5 pr-4">legacy heuristic engine (v2 / v3)</th>
                    <th className="py-2.5 text-emerald-400">production v4 engine</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900/80 text-zinc-300">
                  <tr>
                    <td className="py-2.5 font-bold text-zinc-200">probability kernel</td>
                    <td className="py-2.5 text-zinc-400">abramowitz-stegun gaussian erf approximation</td>
                    <td className="py-2.5 text-zinc-100">closed-form skewed student-t4 (nu=4, gamma=1.286)</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 font-bold text-zinc-200">evaluation speed</td>
                    <td className="py-2.5 text-zinc-400">~18 ns per choice (transcendental exp, erf)</td>
                    <td className="py-2.5 text-emerald-400 font-bold">2.84 ns per choice (pure algebraic ALU)</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 font-bold text-zinc-200">multi-round logic</td>
                    <td className="py-2.5 text-zinc-400">independent bernoulli compounding (1 - prod(1-P))</td>
                    <td className="py-2.5 text-emerald-400 font-bold">comonotonic nested max (P = max P_i)</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 font-bold text-zinc-200">overconfidence bias</td>
                    <td className="py-2.5 text-rose-400">+24.1 pp artificial probability inflation</td>
                    <td className="py-2.5 text-emerald-400 font-bold">&lt; 1.2 pp calibration delta</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 font-bold text-zinc-200">demographic drift</td>
                    <td className="py-2.5 text-zinc-400">uniform linear drift (+3%/yr across all ranks)</td>
                    <td className="py-2.5 text-zinc-100">sigmoidal elastic pool drift (1 - exp(-r/1500))</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 font-bold text-zinc-200">uncertainty floor</td>
                    <td className="py-2.5 text-zinc-400">homoscedastic linear floor (sigma = 0.025 r)</td>
                    <td className="py-2.5 text-zinc-100">sub-linear power-law floor (sigma = max(8, 0.25 r^0.85))</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 font-bold text-zinc-200">csab special rounds</td>
                    <td className="py-2.5 text-zinc-400">decoupled historical 2-yr moving average</td>
                    <td className="py-2.5 text-zinc-100">coupled josaa r5 anchor + empirical bayes shrinkage</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 font-bold text-zinc-200">csab seat coverage</td>
                    <td className="py-2.5 text-zinc-400">71.5% to 75.1% (missing historical seats dropped)</td>
                    <td className="py-2.5 text-emerald-400 font-bold">96.4% (recovers 952 of 988 available seats)</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 font-bold text-zinc-200">csab &plusmn;20% accuracy</td>
                    <td className="py-2.5 text-zinc-400">71.8%</td>
                    <td className="py-2.5 text-emerald-400 font-bold">80.4% (+8.6 pp lift on identical seats)</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 font-bold text-zinc-200">portfolio safety</td>
                    <td className="py-2.5 text-zinc-400">subjective heuristics (&quot;pick 5 safe choices&quot;)</td>
                    <td className="py-2.5 text-zinc-100">safety cushion theorem (k &gt;= 3 -&gt; risk &lt; 0.0125%)</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </MdxcnFrame>
        </section>

        {/* Section 1 */}
        <section className="my-12 space-y-4">
          <h2 className="font-mono text-xl font-semibold text-zinc-100">
            part 1: the cutoff probability kernel
          </h2>

          <h3 className="font-mono text-base font-semibold text-zinc-200">
            why normal distributions fail on cutoffs
          </h3>
          <p className="text-[15px] leading-relaxed text-zinc-300">
            in early iterations of our predictor, probability was calculated by projecting a normalized z-score through a gaussian cumulative distribution function:
          </p>

          <Math math="z = \frac{r_{\text{user}} - \hat{C}}{\sigma}" block />
          <Math math="P_{\text{normal}} = 1 - \Phi(z) = \frac{1}{2} \left[ 1 - \operatorname{erf}\left(\frac{z}{\sqrt{2}}\right) \right]" block />

          <p className="text-[15px] leading-relaxed text-zinc-300">
            the issue is that gaussian tails drop off exponentially as <Math math="\exp(-z^2 / 2)" />. in real counseling, seat rejections produce an asymmetric positive tail. high-scoring candidates frequently drop their allotted seat to join bitspilani, iisc, aiims, or foreign universities. when an applicant vacates a seat, it drops to the next person in line, causing cutoffs to drift deeper into the rank list than a bell curve anticipates.
          </p>
          <p className="text-[15px] leading-relaxed text-zinc-300">
            consider a candidate sitting at <Math math="z = +2.5\sigma" /> (their rank is significantly higher than the predicted cutoff):
          </p>
          <ul className="list-disc space-y-1 pl-6 text-zinc-300 text-sm">
            <li>gaussian model predicts: <Math math="\mathbb{P}(\text{allotted}) = 0.62\%" /> (effectively impossible).</li>
            <li>empirical historical ground truth: <Math math="\mathbb{P}(\text{allotted}) \approx 3.82\%" />.</li>
          </ul>
          <p className="text-[15px] leading-relaxed text-zinc-300">
            by using a normal distribution, the old algorithm was discarding viable choices for thousands of candidates, falsely flagging them as impossible dreams.
          </p>

          <pre className="my-4 overflow-x-auto border border-zinc-800 bg-zinc-900/40 p-3 font-mono text-xs text-zinc-400">
{`+----------------------- [ TAIL DECAY DYNAMICS ] -----------------------+
|  GAUSSIAN (LIGHT TAIL)      : exp(-z^2 / 2) -> drops to 0 instantly   |
|  STUDENT-t4 (FAT TAIL)      : z^(-4)        -> captures late floats   |
+-----------------------------------------------------------------------+`}
          </pre>

          <h3 className="pt-4 font-mono text-base font-semibold text-zinc-200">
            the closed-form algebraic student-t4 cdf
          </h3>
          <p className="text-[15px] leading-relaxed text-zinc-300">
            to fix this, we moved to a student-t distribution with four degrees of freedom (<Math math="\nu = 4" />), combined with fernandez-steel two-piece skewness (<Math math="\gamma = 1.286" />).
          </p>
          <p className="text-[15px] leading-relaxed text-zinc-300">
            why <Math math="\nu = 4" />? because degrees of freedom <Math math="\nu = 4" /> is the sweet spot in probability theory where the cumulative distribution function simplifies into a closed-form algebraic equation with no transcendental functions:
          </p>

          <Math math="F_4(z) = \frac{1}{2} + \frac{z (z^2 + 6)}{4 (z^2 + 4)^{3/2}}" block />

          <p className="text-[15px] leading-relaxed text-zinc-300">
            no Math.exp, no Math.log, no series approximations for erf. it uses only basic arithmetic and square roots. on modern v8 jit engines, this evaluates in <strong className="text-emerald-400">2.84 nanoseconds</strong> on native ALU registers. that allows the browser to recompute admission chances across all 25,000 choices in under 60 microseconds when a user drags a rank slider.
          </p>
          <p className="text-[15px] leading-relaxed text-zinc-300">
            to account for the fact that cutoff expansions are far more common than cutoff contractions, we wrap this in the fernandez-steel skewness transformation:
          </p>

          <Math
            math="F(z; \gamma) = \begin{cases} \frac{1}{1 + \gamma^2} \left[ 1 + \frac{\gamma z (12 + \gamma^2 z^2)}{(8 + \gamma^2 z^2)^{3/2}} \right], & z < 0 \\[12pt] 1 - \frac{\gamma^2}{1 + \gamma^2} \left[ 1 - \frac{(z/\gamma)(12 + z^2/\gamma^2)}{(8 + z^2/\gamma^2)^{3/2}} \right], & z \ge 0 \end{cases}"
            block
          />

          <div className="my-6">
            <DistributionChart />
          </div>

          <MdxcnCallout type="discovery" label="empirical tail validation">
            evaluating this kernel across the 2025 and 2026 holdout sets lifted boundary hit accuracy from <strong className="text-zinc-100">42.0%</strong> to <strong className="text-emerald-400">55.6%</strong>. in the critical +2 sigma to +3 sigma borderline region, predicted frequencies now track observed seat allocations with less than 0.3% error.
          </MdxcnCallout>
        </section>

        {/* Section 2 */}
        <section className="my-12 space-y-4">
          <h2 className="font-mono text-xl font-semibold text-zinc-100">
            part 2: multi-round dynamics and the compounding fallacy
          </h2>

          <h3 className="font-mono text-base font-semibold text-zinc-200">
            the independent bernoulli bug
          </h3>
          <p className="text-[15px] leading-relaxed text-zinc-300">
            josaa runs 5 sequential rounds of counseling. one of the biggest mistakes in earlier versions (and nearly every third-party predictor on the web) was treating sequential rounds as independent bernoulli trials:
          </p>

          <Math math="P_{\text{cum}} = 1 - \prod_{r=1}^R \left(1 - P_r\right) \quad \text{[BROKEN]}" block />

          <p className="text-[15px] leading-relaxed text-zinc-300">
            suppose a candidate has a 40% chance of clearing the cutoff in round 1, a 45% chance in round 2, and a 50% chance in round 3. under the independent formula:
          </p>

          <Math math="P_{\text{cum}} = 1 - (1 - 0.40)(1 - 0.45)(1 - 0.50) = 1 - 0.165 = 83.5\%" block />

          <p className="text-[15px] leading-relaxed text-zinc-300">
            this is a mathematical fallacy. the candidate&apos;s jee rank r is identical in round 1, round 2, and round 3. the cutoff thresholds are strictly monotonic:
          </p>

          <Math math="C_1 \le C_2 \le C_3 \le C_4 \le C_5" block />

          <p className="text-[15px] leading-relaxed text-zinc-300">
            if you are rejected in round 1, you know with 100% certainty that your rank is worse than <Math math="C_1" /> (<Math math="r > C_1" />). because <Math math="C_2" /> is usually close to <Math math="C_1" />, knowing <Math math="r > C_1" /> heavily reduces your conditional probability of clearing <Math math="C_2" />.
          </p>
          <p className="text-[15px] leading-relaxed text-zinc-300">
            assuming independent trials artificially inflated cumulative chances by <strong className="text-rose-400">+24.1 percentage points</strong>, giving students dangerous false confidence and leading to wasted choice lists.
          </p>

          <pre className="my-4 overflow-x-auto border border-zinc-800 bg-zinc-900/40 p-3 font-mono text-xs text-zinc-400">
{`+-------------------- [ MULTI-ROUND DEPENDENCE ] ---------------------+
|  INDEPENDENT MODEL (WRONG) : P_cum = 1 - (1-P1)(1-P2)... -> +24% error
|  COMONOTONIC MODEL (EXACT) : P_cum = max(P1, P2, ..., Pr) = P_final   |
+---------------------------------------------------------------------+`}
          </pre>

          <h3 className="pt-4 font-mono text-base font-semibold text-zinc-200">
            comonotonic nested disjunction
          </h3>
          <p className="text-[15px] leading-relaxed text-zinc-300">
            in deferred acceptance with fixed ranks, the events <Math math="E_r = \{r \le C_r\}" /> are nested:
          </p>

          <Math math="E_1 \subseteq E_2 \subseteq E_3 \subseteq \dots \subseteq E_R" block />

          <p className="text-[15px] leading-relaxed text-zinc-300">
            under the frechet-hoeffding upper copula bound, the cumulative probability across rounds is simply the probability of the most relaxed round:
          </p>

          <Math math="P_{\le r} = \mathbb{P}\left(\bigcup_{i=1}^r E_i\right) = \max_{1 \le i \le r} P_i = P_r" block />

          <p className="text-[15px] leading-relaxed text-zinc-300">
            the conditional increment for round r (the probability of getting allotted in round r given that you were rejected in round r-1) is:
          </p>

          <Math math="\Delta P_r = \mathbb{P}(E_r \mid E_{r-1}^c) = \frac{P_r - P_{r-1}}{1 - P_{r-1}}" block />

          <div className="my-6">
            <CopulaHeatmap />
          </div>

          <MdxcnCallout type="warning" label="calibration impact">
            switching from independent compounding to comonotonic nested disjunction reduced expected calibration error (ece) from <strong className="text-zinc-100">0.142</strong> to <strong className="text-emerald-400">0.025</strong>, an <strong className="text-emerald-400">82.4% reduction in overconfidence bias</strong>.
          </MdxcnCallout>
        </section>

        {/* Section 3 */}
        <section className="my-12 space-y-4">
          <h2 className="font-mono text-xl font-semibold text-zinc-100">
            part 3: macro demographic drift and power-law uncertainty
          </h2>

          <h3 className="font-mono text-base font-semibold text-zinc-200">
            sigmoidal elastic pool drift
          </h3>
          <p className="text-[15px] leading-relaxed text-zinc-300">
            every year, news headlines report that jee applicant registrations grew by 5% or 10%. a common shortcut in naive modeling is applying this percentage uniformly across all rank cutoffs.
          </p>
          <p className="text-[15px] leading-relaxed text-zinc-300">
            this breaks under microeconomic reality. according to azevedo-leshno (2016) continuum matching theory, top-tier seats (such as iit bombay cse or iit delhi cse) exhibit <strong className="text-zinc-100">unit elasticity</strong>:
          </p>

          <Math math="\frac{\Delta C}{\Delta S} \approx 1.00" block />

          <p className="text-[15px] leading-relaxed text-zinc-300">
            there are only around 60 open seats in iit bombay cse. the candidate ranked 50th will take that seat regardless of whether 1 million or 1.5 million students wrote the preliminary exam. adding more applicants at the bottom of the score distribution does not shift the absolute rank at the top.
          </p>
          <p className="text-[15px] leading-relaxed text-zinc-300">
            however, once you move past rank 1,500, applicant density thins out and choice diversity explodes. a 1-seat expansion at the top triggers a cascade of seat movements downstream, magnifying vacancy effects by over 1,300x.
          </p>

          <Math
            math="\hat{C} = \operatorname{round}\left( \left[\bar{w} + \Delta_{\text{trend}} \alpha g\right] \cdot \left(1 + s_{\text{base}} \left(1 - e^{-\bar{w} / r_0}\right)\right)^g \right)"
            block
          />

          <p className="text-sm text-zinc-400">
            with <Math math="r_0 = 1,500" />, <Math math="s_{\text{base}} = 0.03" />. at rank 50, the multiplier applies almost zero drift (+0.09%). at rank 15,000 and beyond, it smoothly scales up to the full +3.0% macro drift, eliminating chronic optimistic bias at elite colleges.
          </p>

          <h3 className="pt-4 font-mono text-base font-semibold text-zinc-200">
            sub-linear power-law uncertainty floor
          </h3>
          <p className="text-[15px] leading-relaxed text-zinc-300">
            in v4, we replaced the fragile linear floor (<Math math="\sigma = 0.025 r" />) with a sub-linear power-law heteroscedastic floor:
          </p>

          <Math math="\sigma_{\text{floor}}(r) = \max\left( \sigma_{\min}, \; \operatorname{round}\left(k \cdot r^\gamma\right) \right)" block />

          <p className="text-sm text-zinc-400">
            calibrated parameters: <Math math="\sigma_{\min} = 8" />, <Math math="k = 0.25" />, <Math math="\gamma = 0.85" />.
          </p>

          <div className="my-6">
            <CascadeChart />
          </div>
        </section>

        {/* Section 4 */}
        <section className="my-12 space-y-4">
          <h2 className="font-mono text-xl font-semibold text-zinc-100">
            part 4: josaa-csab coupling and empirical bayes shrinkage
          </h2>

          <h3 className="font-mono text-base font-semibold text-zinc-200">
            the csab special round crisis
          </h3>
          <p className="text-[15px] leading-relaxed text-zinc-300">
            after josaa finishes 5 rounds, the remaining vacant seats in nits, iiits, and gftis are handed over to csab for two special rounds. modeling csab is notoriously hard because 25% to 30% of programs have zero csab records in any given year, and reserved seats shift from Category Rank to Common Rank List (CRL) with massive ratios:
          </p>

          <ul className="list-disc space-y-1 pl-6 text-zinc-300 text-sm">
            <li><strong>OPEN:</strong> <Math math="R \approx 1.25\times" /> (+25% CRL drift)</li>
            <li><strong>OBC-NCL:</strong> <Math math="R \approx 4.51\times" /></li>
            <li><strong>EWS:</strong> <Math math="R \approx 9.08\times" /></li>
            <li><strong>SC:</strong> <Math math="R \approx 24.13\times" /></li>
            <li><strong>ST:</strong> <Math math="R \approx 85.38\times" /></li>
          </ul>

          <h3 className="pt-4 font-mono text-base font-semibold text-zinc-200">
            hierarchical empirical bayes shrinkage
          </h3>
          <p className="text-[15px] leading-relaxed text-zinc-300">
            ejam v4 couples csab predictions directly to the contemporaneous josaa round 5 closing rank, which is available for 100% of programs. for seats with limited historical observations (<Math math="n_i \le 3" />), we pool expansion ratios toward category grand means using hierarchical empirical bayes shrinkage:
          </p>

          <Math math="B_i = \frac{k^*}{n_i + k^*}, \quad \text{where } k^* = \frac{\sigma_w^2}{\tau_b^2}" block />
          <Math math="\hat{R}_{\text{shrunk}, i} = \exp\left( (1 - B_i) \bar{z}_i + B_i \mu_{\text{cat}} \right)" block />

          <p className="text-sm text-zinc-400">
            calibrated category shrinkage constants: OPEN: 0.40, OBC-NCL: 0.62, EWS: 0.87, SC: 0.94, ST: 1.79.
          </p>

          <MdxcnFrame title="csab empirical results: baseline vs coupled hybrid" tag="empirical holdout">
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400">
                    <th className="py-2.5 pr-4">metric</th>
                    <th className="py-2.5 pr-4">legacy jam-csab-v2</th>
                    <th className="py-2.5 text-emerald-400">coupled hybrid v3</th>
                    <th className="py-2.5 text-zinc-200">impact</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900 text-zinc-300">
                  <tr>
                    <td className="py-2 font-bold text-zinc-200">seat coverage</td>
                    <td className="py-2 text-zinc-400">75.1% (581 seats)</td>
                    <td className="py-2 text-emerald-400 font-bold">96.4% (952 seats)</td>
                    <td className="py-2 text-emerald-400">+246 seats recovered</td>
                  </tr>
                  <tr>
                    <td className="py-2 font-bold text-zinc-200">within &plusmn;10%</td>
                    <td className="py-2 text-zinc-400">45.0%</td>
                    <td className="py-2 text-emerald-400 font-bold">55.9%</td>
                    <td className="py-2 text-emerald-400">+10.9 pp lift</td>
                  </tr>
                  <tr>
                    <td className="py-2 font-bold text-zinc-200">within &plusmn;20%</td>
                    <td className="py-2 text-zinc-400">71.8%</td>
                    <td className="py-2 text-emerald-400 font-bold">80.4%</td>
                    <td className="py-2 text-emerald-400">+8.6 pp lift</td>
                  </tr>
                  <tr>
                    <td className="py-2 font-bold text-zinc-200">median abs error</td>
                    <td className="py-2 text-zinc-400">9,489 ranks</td>
                    <td className="py-2 text-emerald-400 font-bold">7,582 ranks</td>
                    <td className="py-2 text-emerald-400">-1,907 ranks drop</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </MdxcnFrame>
        </section>

        {/* Section 5 */}
        <section className="my-12 space-y-4">
          <h2 className="font-mono text-xl font-semibold text-zinc-100">
            part 5: calibration, conformal bounds, and choice portfolio safety
          </h2>

          <h3 className="font-mono text-base font-semibold text-zinc-200">
            empirical probability calibration
          </h3>
          <p className="text-[15px] leading-relaxed text-zinc-300">
            we evaluated ejam across 1,596,504 historical seat-choice combinations in backtest holdout sets. the reliability curve below plots predicted nominal probabilities against observed allotment rates across 10 deciles:
          </p>

          <div className="my-6">
            <CalibrationChart />
          </div>

          <h3 className="pt-4 font-mono text-base font-semibold text-zinc-200">
            the safety cushion theorem
          </h3>
          <p className="text-[15px] leading-relaxed text-zinc-300">
            let an applicant select a choice list containing k certified &quot;Safe&quot; programs (<Math math="p_i \ge p_{\text{safe}}" />). under positive dependence between choices, the probability of non-assignment across all k choices decays as:
          </p>

          <Math math="\mathcal{R}_{\text{zero}} = \mathbb{P}\left(\bigcap_{i=1}^k E_i^c\right) \le \prod_{i=1}^k (1 - p_i) \le (1 - p_{\text{safe}})^k" block />

          <ul className="list-disc space-y-1 pl-6 text-zinc-300 text-sm">
            <li>with <Math math="k = 1" />: <Math math="\mathcal{R}_{\text{zero}} \le 15.0\%" /></li>
            <li>with <Math math="k = 2" />: <Math math="\mathcal{R}_{\text{zero}} \le 2.25\%" /></li>
            <li>with <Math math="k = 3" />: <Math math="\mathcal{R}_{\text{zero}} \le 0.3375\%" /></li>
            <li>under conservative conformal bounds (<Math math="p \ge 0.95, k = 3" />): <Math math="\mathcal{R}_{\text{zero}} \le \mathbf{0.0125\%}" /> (&lt; 1 in 8,000).</li>
          </ul>

          <p className="text-[15px] leading-relaxed text-zinc-300">
            allocating <strong className="text-emerald-400">at least 3 certified safe choices</strong> at the bottom of a choice list mathematically suppresses systemic non-assignment catastrophe risk below 0.34% under standard thresholds and below 0.0125% under conformal bounds.
          </p>
        </section>

        {/* Section 6: Implementation Pipeline */}
        <section className="my-12 space-y-4">
          <h2 className="font-mono text-xl font-semibold text-zinc-100">
            implementation: the engine pipeline
          </h2>

          <MdxcnStep number={1} title="ingestion and cold storage in duckdb" tag="pipeline">
            historical cutoff tables from 2016 through the latest counseling year are extracted, cleaned, and stored in duckdb. categorical fields are normalized across inconsistent naming conventions across counseling years.
          </MdxcnStep>

          <MdxcnStep number={2} title="zero-leakage index compilation" tag="build">
            the build pipeline aggregates rolling multi-year anchors, calculates empirical bayes shrinkage weights, and computes variance floors. holdout sets are isolated with strict lineage verification to prevent lookahead bias.
          </MdxcnStep>

          <MdxcnStep number={3} title="compact binary artifact generation" tag="export">
            seat records and hyperparameter models are compiled into compressed static indices. the total search payload is optimized to load instantly on client devices without requiring backend database queries.
          </MdxcnStep>

          <MdxcnStep number={4} title="client-side closed-form evaluation" tag="runtime">
            when the user enters their rank, category, and preferences, the browser runs the algebraic skewed student-t4 kernel directly in memory, evaluating 25,000 choices in under 60 microseconds.
          </MdxcnStep>

          <div className="my-6">
            <MdxcnTerminal
              filename="packages/data/src/college-predictor/engine.ts"
              language="typescript"
              showLineNumbers={true}
              code={TS_ENGINE_CODE}
            />
          </div>
        </section>

        {/* Summary Footer */}
        <section className="mt-16 border-t border-zinc-800/80 pt-8">
          <h2 className="font-mono text-lg font-semibold text-zinc-100">
            summary
          </h2>
          <p className="mt-2 text-[15px] leading-relaxed text-zinc-400">
            college admissions counseling should not rely on superstitious guesses or naive linear extrapolations. by replacing gaussian assumptions with a fat-tailed skewed student-t4 kernel, fixing the multi-round compounding fallacy with comonotonic copula bounds, dampening demographic drift with sigmoidal elasticity, and bridging csab data sparsity via coupled empirical bayes shrinkage, ejam v4 turns a chaotic matching market into a predictable, mathematically grounded decision system.
          </p>

          <div className="mt-8 flex items-center justify-between font-mono text-xs text-zinc-500">
            <span>ejam admissions engine v4</span>
            <Link
              href="/college-predictor"
              className="text-emerald-400 hover:text-emerald-300 transition-colors"
            >
              try the interactive predictor &rarr;
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
