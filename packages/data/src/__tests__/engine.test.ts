/**
 * probability engine tests
 *
 * tests assert observable outputs for known inputs — not implementation details.
 * the normalCDF approximation (Abramowitz & Stegun 7.1.26) has a max error of
 * ~5e-5, so tolerances are set to 3 decimal places throughout.
 **/

import { describe, expect, it } from "vitest";
import {
  type CollegePredictorIndexRow,
  centeredSkewedStudentT4CDF,
  classifyBand,
  computeAverageRoundProbability,
  computeDriftProbability,
  computeFinalProbability,
  computeHeadlineProbability,
  computeLogProbability,
  computeProbability,
  computeRoundProbs,
  DEFAULT_SKEWNESS_GAMMA,
  DELULU_BAND_MIN_PROBABILITY,
  effectiveClosingRank,
  evaluateSafetyCushion,
  normalCDF,
  type ProgramPrediction,
  predictPrograms,
  skewedStudentT4CDF,
  sortByChance,
  sortByClosingRank,
  studentT4CDF,
} from "../college-predictor/engine";

describe("studentT4CDF", () => {
  it("returns 0.5 at z=0", () => {
    expect(studentT4CDF(0)).toBeCloseTo(0.5, 8);
  });

  it("satisfies F(z) + F(-z) = 1 (exact symmetry)", () => {
    for (const z of [0.25, 0.5, 1.0, 1.5, 2.0, 3.0, 5.0]) {
      expect(studentT4CDF(z) + studentT4CDF(-z)).toBeCloseTo(1, 10);
    }
  });

  it("is monotonically increasing", () => {
    const zs = [-4, -2, -1, -0.5, 0, 0.5, 1, 2, 4];
    for (let i = 0; i < zs.length - 1; i++) {
      const cur = zs[i];
      const nxt = zs[i + 1];
      if (cur !== undefined && nxt !== undefined) {
        expect(studentT4CDF(cur)).toBeLessThan(studentT4CDF(nxt));
      }
    }
  });

  it("matches analytical standardized t4 values", () => {
    // at z=1: F(1) = 20/27, at z=-1: F(-1) = 7/27
    expect(studentT4CDF(1)).toBeCloseTo(20 / 27, 8);
    expect(studentT4CDF(-1)).toBeCloseTo(7 / 27, 8);
  });

  it("bounds output strictly within [0, 1]", () => {
    expect(studentT4CDF(-100)).toBeGreaterThanOrEqual(0);
    expect(studentT4CDF(100)).toBeLessThanOrEqual(1);
    expect(studentT4CDF(10)).toBeGreaterThan(0.99);
    expect(studentT4CDF(-10)).toBeLessThan(0.01);
  });
});

describe("skewedStudentT4CDF", () => {
  it("degenerates to symmetric studentT4CDF when gamma = 1.0", () => {
    for (const z of [-3, -1.5, 0, 1.5, 3]) {
      expect(skewedStudentT4CDF(z, 1.0)).toBeCloseTo(studentT4CDF(z), 10);
    }
  });

  it("satisfies origin identity: F(0; gamma) = 1 / (1 + gamma^2)", () => {
    const gamma = DEFAULT_SKEWNESS_GAMMA;
    const expectedOrigin = 1 / (1 + gamma * gamma);
    expect(skewedStudentT4CDF(0, gamma)).toBeCloseTo(expectedOrigin, 10);
  });

  it("is strictly monotonic for arbitrary z values", () => {
    const gamma = DEFAULT_SKEWNESS_GAMMA;
    const zs = [-5, -2, -0.5, 0, 0.5, 2, 5];
    for (let i = 0; i < zs.length - 1; i++) {
      expect(skewedStudentT4CDF(zs[i], gamma)).toBeLessThan(
        skewedStudentT4CDF(zs[i + 1], gamma),
      );
    }
  });

  it("bounds output strictly within [0, 1]", () => {
    const gamma = DEFAULT_SKEWNESS_GAMMA;
    expect(skewedStudentT4CDF(-100, gamma)).toBeGreaterThanOrEqual(0);
    expect(skewedStudentT4CDF(100, gamma)).toBeLessThanOrEqual(1);
  });
});

describe("centeredSkewedStudentT4CDF", () => {
  it("satisfies the median calibration invariant: F_centered(0) = 0.50", () => {
    expect(centeredSkewedStudentT4CDF(0, DEFAULT_SKEWNESS_GAMMA)).toBeCloseTo(
      0.5,
      4,
    );
  });

  it("matches studentT4CDF when gamma = 1.0", () => {
    for (const z of [-2, 0, 2]) {
      expect(centeredSkewedStudentT4CDF(z, 1.0)).toBeCloseTo(
        studentT4CDF(z),
        10,
      );
    }
  });
});

describe("evaluateSafetyCushion", () => {
  it("identifies when candidate lacks adequate safety cushion (< 3 safe choices)", () => {
    const choices = [
      { cumulative_probability: 0.95 },
      { cumulative_probability: 0.4 },
      { cumulative_probability: 0.1 },
    ];
    const result = evaluateSafetyCushion(choices, 0.85);
    expect(result.safeChoiceCount).toBe(1);
    expect(result.hasAdequateCushion).toBe(false);
    expect(result.recommendedCushionCount).toBe(2);
    expect(result.zeroSeatRisk).toBeCloseTo(0.05, 4);
  });

  it("confirms k >= 3 safe choices reduces zero seat risk to < 0.1%", () => {
    const choices = [
      { cumulative_probability: 0.95 },
      { cumulative_probability: 0.92 },
      { cumulative_probability: 0.9 },
      { cumulative_probability: 0.3 },
    ];
    const result = evaluateSafetyCushion(choices, 0.85);
    expect(result.safeChoiceCount).toBe(3);
    expect(result.hasAdequateCushion).toBe(true);
    expect(result.recommendedCushionCount).toBe(0);
    // joint risk = 0.05 * 0.08 * 0.10 = 0.0004
    expect(result.zeroSeatRisk).toBeLessThan(0.001);
  });
});

describe("normalCDF", () => {
  it("returns 0.5 at x=0", () => {
    expect(normalCDF(0)).toBeCloseTo(0.5, 4);
  });

  it("returns ~0.8413 at x=1", () => {
    expect(normalCDF(1)).toBeCloseTo(0.8413, 3);
  });

  it("returns ~0.1587 at x=-1 (symmetry)", () => {
    expect(normalCDF(-1)).toBeCloseTo(0.1587, 3);
  });

  it("returns ~0.9750 at x=1.96 (95% CI boundary)", () => {
    expect(normalCDF(1.96)).toBeCloseTo(0.975, 3);
  });

  it("returns ~0.9987 at x=3", () => {
    expect(normalCDF(3)).toBeCloseTo(0.9987, 3);
  });

  it("returns ~0.0013 at x=-3 (symmetry)", () => {
    expect(normalCDF(-3)).toBeCloseTo(0.0013, 3);
  });

  it("satisfies Φ(x) + Φ(-x) = 1 for arbitrary x", () => {
    for (const x of [0.5, 1.2, 2.5, -0.8]) {
      expect(normalCDF(x) + normalCDF(-x)).toBeCloseTo(1, 10);
    }
  });

  it("is monotonically increasing", () => {
    const xs = [-3, -2, -1, 0, 1, 2, 3];
    for (let i = 0; i < xs.length - 1; i++) {
      const current = xs[i];
      const next = xs[i + 1];
      expect(current).toBeDefined();
      expect(next).toBeDefined();
      if (current === undefined || next === undefined) continue;
      expect(normalCDF(current)).toBeLessThan(normalCDF(next));
    }
  });
});

describe("computeProbability", () => {
  it("returns ~0.5 when student rank equals predicted closing rank", () => {
    // boundary student is 50/50 by definition — this is the calibration invariant
    expect(computeProbability(1000, 1000, 100)).toBeCloseTo(0.5, 2);
  });

  it("returns > 0.5 when student rank is better than predicted closing rank", () => {
    expect(computeProbability(800, 1000, 100)).toBeGreaterThan(0.5);
  });

  it("returns < 0.5 when student rank is worse than predicted closing rank", () => {
    expect(computeProbability(1200, 1000, 100)).toBeLessThan(0.5);
  });

  it("approaches 1 when student rank is far better than closing rank", () => {
    expect(computeProbability(100, 1000, 100)).toBeGreaterThan(0.99);
  });

  it("approaches 0 when student rank is far worse than closing rank", () => {
    expect(computeProbability(5000, 1000, 100)).toBeLessThan(0.01);
  });

  it("uses sigma floor of 1 to avoid division by zero", () => {
    // sigma=0 would produce NaN without the floor; this guards that invariant
    const p = computeProbability(1000, 1000, 0);
    expect(Number.isFinite(p)).toBe(true);
  });
});

describe("classifyBand", () => {
  it("classifies ≥ 0.85 as safe", () => {
    expect(classifyBand(0.85)).toBe("safe");
    expect(classifyBand(1.0)).toBe("safe");
  });

  it("classifies 0.40–0.84 as iffy", () => {
    expect(classifyBand(0.4)).toBe("iffy");
    expect(classifyBand(0.84)).toBe("iffy");
  });

  it("classifies 0.10–0.39 as delulu", () => {
    expect(classifyBand(0.1)).toBe("delulu");
    expect(classifyBand(0.39)).toBe("delulu");
  });

  it("classifies < 0.10 as doesnt-matter", () => {
    expect(classifyBand(0.09)).toBe("doesnt-matter");
    expect(classifyBand(0)).toBe("doesnt-matter");
  });
});

function makeRow(
  overrides: Partial<CollegePredictorIndexRow> = {},
): CollegePredictorIndexRow {
  return {
    institute_id: "test-inst",
    program_id: "test-prog",
    seat_type: "OPEN",
    quota: "AI",
    gender: "Gender-Neutral",
    instype: "NIT",
    degree: "B.Tech",
    duration_years: 4,
    weighted_mean: 1000,
    weighted_std: 100,
    trend_slope: 0,
    sigma_base: 100,
    sigma_effective: 100,
    predicted_closing_rank: 1000,
    data_quality: "sufficient",
    years_of_data: 4,
    last_data_year: 2024,
    min_closing_rank: 800,
    max_closing_rank: 1200,
    round1_mean: 900,
    round2_mean: 950,
    round3_mean: 980,
    round4_mean: 1000,
    round5_mean: 1010,
    round6_mean: 1020,
    fill_round: 6,
    ...overrides,
  };
}

describe("computeRoundProbs", () => {
  it("always returns an array of length 6", () => {
    expect(computeRoundProbs(1000, makeRow())).toHaveLength(6);
  });

  it("probabilities are non-decreasing across rounds (cumulative)", () => {
    const probs = computeRoundProbs(800, makeRow());
    for (let i = 0; i < probs.length - 1; i++) {
      const current = probs[i];
      const next = probs[i + 1];
      expect(current).toBeDefined();
      expect(next).toBeDefined();
      if (current === undefined || next === undefined) continue;
      expect(current).toBeLessThanOrEqual(next + 0.0001);
    }
  });

  it("freezes at fill_round value for subsequent rounds", () => {
    // fill_round=3 means rounds 4–6 must equal round 3's cumulative value
    const probs = computeRoundProbs(1000, makeRow({ fill_round: 3 }));
    const round3 = probs[2];
    expect(round3).toBeDefined();
    if (round3 === undefined) return;
    expect(probs[3]).toBeCloseTo(round3, 4);
    expect(probs[4]).toBeCloseTo(round3, 4);
    expect(probs[5]).toBeCloseTo(round3, 4);
  });

  it("all values are in [0, 1]", () => {
    for (const p of computeRoundProbs(1000, makeRow())) {
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(1);
    }
  });

  it("handles null round means by freezing at the last known cumulative value", () => {
    const row = makeRow({
      round3_mean: null,
      round4_mean: null,
      round5_mean: null,
      round6_mean: null,
      fill_round: 2,
    });
    const probs = computeRoundProbs(1000, row);
    expect(probs).toHaveLength(6);
    const round2 = probs[1];
    expect(round2).toBeDefined();
    if (round2 === undefined) return;
    expect(probs[2]).toBeCloseTo(round2, 4);
  });
});

describe("computeLogProbability", () => {
  it("is 0.5 when the student rank equals the predicted closing rank", () => {
    expect(computeLogProbability(1000, 1000, 0.2)).toBeCloseTo(0.5, 10);
  });

  it("matches the standard t(4) cdf at one log scale: F(1) = 1/2 + 7 / (2 * 5^1.5)", () => {
    const s = 0.2;
    const rank = 1000 / Math.exp(s);
    expect(computeLogProbability(rank, 1000, s)).toBeCloseTo(
      0.5 + 7 / (2 * 5 ** 1.5),
      10,
    );
  });

  it("is decreasing in the student rank and bounded in [0, 1]", () => {
    const ranks = [1, 100, 500, 900, 1000, 1100, 2000, 10000];
    const ps = ranks.map((r) => computeLogProbability(r, 1000, 0.15));
    for (let i = 0; i < ps.length - 1; i++) {
      expect(ps[i]).toBeGreaterThan(ps[i + 1] as number);
    }
    for (const p of ps) {
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(1);
    }
  });

  it("is finite for a zero or negative scale", () => {
    expect(Number.isFinite(computeLogProbability(900, 1000, 0))).toBe(true);
    expect(Number.isFinite(computeLogProbability(900, 1000, -1))).toBe(true);
  });
});

describe("headline = admitted by the final round", () => {
  it("v5 rows: the last active bar equals the final-round chance", () => {
    const row = makeRow({
      log_scale: 0.18,
      predicted_closing_rank: 1000,
      round1_mean: 850,
      round2_mean: 920,
      round3_mean: 960,
      round4_mean: 985,
      round5_mean: 1000,
      round6_mean: null,
      fill_round: 5,
    });
    for (const rank of [600, 900, 1000, 1200, 3000]) {
      const probs = computeRoundProbs(rank, row);
      const final = computeFinalProbability(rank, row);
      expect(probs[4]).toBeCloseTo(final, 4);
      expect(probs[5]).toBeCloseTo(final, 4);
      expect(computeHeadlineProbability(probs, row.fill_round)).toBeCloseTo(
        final,
        4,
      );
    }
  });

  it("a row with no round means is not 0 % at every rank (CSAB fix)", () => {
    const row = makeRow({
      round1_mean: null,
      round2_mean: null,
      round3_mean: null,
      round4_mean: null,
      round5_mean: null,
      round6_mean: null,
      fill_round: 2,
    });
    const probs = computeRoundProbs(500, row);
    expect(probs[0]).toBe(0);
    expect(probs[1]).toBeGreaterThan(0.9);
    expect(computeHeadlineProbability(probs, row.fill_round)).toBeCloseTo(
      computeProbability(500, row.predicted_closing_rank, row.sigma_effective),
      4,
    );
  });

  it("predictPrograms reports the final-round chance as cumulative_probability", () => {
    // v5 rows: round means are cumulative predictions <= the final, the fill round is the final
    const row = makeRow({
      log_scale: 0.2,
      fill_round: 6,
      round4_mean: 990,
      round5_mean: 995,
      round6_mean: 1000,
    });
    const result = predictPrograms({
      indexRows: [row],
      studentRank: 1000,
      seatType: "OPEN",
      gender: "Gender-Neutral",
      includeAll: true,
    });
    const program = result.programs[0];
    expect(program?.cumulative_probability).toBeCloseTo(0.5, 4);
    expect(program?.round_probs[5]).toBeCloseTo(0.5, 4);
  });
});

describe("female-only rows: union with the gender-neutral pool", () => {
  const female = makeRow({
    gender: "Female-only (including Supernumerary)",
    log_scale: 0.2,
    predicted_closing_rank: 1000,
    union_closing_rank: 1500,
    union_log_scale: 0.15,
  });

  it("takes the larger of the two pools' chances", () => {
    const own = computeLogProbability(1300, 1000, 0.2);
    const neutral = computeLogProbability(1300, 1500, 0.15);
    expect(neutral).toBeGreaterThan(own);
    expect(computeFinalProbability(1300, female)).toBeCloseTo(neutral, 10);
  });

  it("shows the closing rank at which the union chance is 50 %", () => {
    expect(effectiveClosingRank(female)).toBe(1500);
    expect(computeFinalProbability(1500, female)).toBeCloseTo(0.5, 10);
  });

  it("is ignored for rows without a log scale", () => {
    const legacy = makeRow({
      union_closing_rank: 5000,
      union_log_scale: 0.2,
    });
    expect(effectiveClosingRank(legacy)).toBe(legacy.predicted_closing_rank);
    expect(computeFinalProbability(900, legacy)).toBeCloseTo(
      computeProbability(900, 1000, 100),
      10,
    );
  });
});

describe("in-season rows: published rounds are known, rounds to come follow a drift law", () => {
  // round 2 of 6 published: running max 950 after round 1, 1000 after round 2 (the anchor)
  const inSeason = makeRow({
    log_scale: 0.05,
    predicted_closing_rank: 1040,
    anchor_round: 2,
    anchor_closing_rank: 1000,
    round1_mean: 950,
    round2_mean: 1000,
    round3_mean: 1010,
    round4_mean: 1020,
    round5_mean: 1030,
    round6_mean: 1040,
    fill_round: 6,
    drift_pi: [null, null, 0.3, 0.4, 0.5, 0.6],
    drift_scale: [null, null, 0.02, 0.03, 0.04, 0.05],
    drift_shape: [null, null, 1.5, 1.5, 1.5, 1.6],
  });

  it("is a Weibull hurdle: 1 at or below the anchor, pi * exp(-(x / scale)^shape) above", () => {
    expect(computeDriftProbability(900, 1000, 0.6, 0.05, 1.6)).toBe(1);
    expect(computeDriftProbability(1000, 1000, 0.6, 0.05, 1.6)).toBe(1);
    const r = 1000 * Math.exp(0.05);
    expect(computeDriftProbability(r, 1000, 0.6, 0.05, 1.6)).toBeCloseTo(
      0.6 * Math.exp(-1),
      10,
    );
    expect(computeDriftProbability(1001, 1000, 0, 0.05, 1.6)).toBe(0);
  });

  it("published rounds are 1 within their running-max cutoff and 0 beyond it", () => {
    expect(computeRoundProbs(940, inSeason).slice(0, 2)).toEqual([1, 1]);
    const between = computeRoundProbs(980, inSeason);
    expect(between[0]).toBe(0);
    expect(between[1]).toBe(1);
  });

  it("rounds to come use their own law, capped by the final, and end at the final chance", () => {
    const rank = 1030;
    const probs = computeRoundProbs(rank, inSeason);
    const x = Math.log(rank / 1000);
    const law = (pi: number, s: number, k: number) =>
      pi * Math.exp(-((x / s) ** k));
    expect(probs[2]).toBeCloseTo(law(0.3, 0.02, 1.5), 4);
    expect(probs[5]).toBeCloseTo(law(0.6, 0.05, 1.6), 4);
    expect(computeFinalProbability(rank, inSeason)).toBeCloseTo(
      law(0.6, 0.05, 1.6),
      10,
    );
    for (let i = 0; i < 5; i++) {
      expect(probs[i]).toBeLessThanOrEqual((probs[i + 1] as number) + 1e-9);
    }
  });

  it("a round without its own law uses the final law, and none above the final", () => {
    const row = {
      ...inSeason,
      drift_pi: [null, null, 0.9, null, null, 0.6],
      drift_scale: [null, null, 0.5, null, null, 0.05],
      drift_shape: [null, null, 1.5, null, null, 1.6],
    };
    const probs = computeRoundProbs(1030, row);
    const final = computeFinalProbability(1030, row);
    expect(probs[2]).toBeCloseTo(final, 4);
    expect(probs[3]).toBeCloseTo(final, 4);
  });

  it("the headline is the final-round chance, and 1 once a published round admits", () => {
    for (const rank of [500, 990, 1000, 1030, 1200]) {
      const probs = computeRoundProbs(rank, inSeason);
      expect(
        computeHeadlineProbability(probs, inSeason.fill_round),
      ).toBeCloseTo(
        Math.max(computeFinalProbability(rank, inSeason), rank <= 1000 ? 1 : 0),
        4,
      );
    }
  });

  it("female rows take the larger of their own and the gender-neutral final law", () => {
    const female = {
      ...inSeason,
      gender: "Female-only (including Supernumerary)",
      union_closing_rank: 1300,
      union_log_scale: 0.05,
      union_anchor_closing_rank: 1250,
      union_drift_pi: 0.5,
      union_drift_scale: 0.04,
      union_drift_shape: 1.4,
    };
    expect(computeFinalProbability(1200, female)).toBe(1);
    const neutral = computeDriftProbability(1280, 1250, 0.5, 0.04, 1.4);
    expect(computeFinalProbability(1280, female)).toBeCloseTo(neutral, 10);
    expect(computeRoundProbs(1280, female)[5]).toBeCloseTo(neutral, 4);
  });

  it("rows without drift lists keep the cold log-space path", () => {
    const cold = makeRow({ log_scale: 0.18, anchor_round: null });
    expect(computeFinalProbability(1000, cold)).toBeCloseTo(0.5, 10);
  });

  it("female round bars count the gender-neutral pool's published rounds too", () => {
    const FEMALE = "Female-only (including Supernumerary)";
    const female = {
      ...inSeason,
      gender: FEMALE,
      round1_mean: 700,
      round2_mean: 800,
      anchor_closing_rank: 800,
    };
    const neutral = { ...inSeason };
    const other = { ...inSeason, program_id: "other-prog" };
    const predict = (rows: CollegePredictorIndexRow[]) =>
      predictPrograms({
        indexRows: rows,
        studentRank: 960,
        seatType: "OPEN",
        quota: "AI",
        gender: FEMALE,
        includeAll: true,
      }).programs[0]?.round_probs;
    // rank 960: beyond the female pool's 700 / 800, within the neutral 950 (no) / 1000 (yes)
    const alone = predict([female, other]);
    expect(alone?.slice(0, 2)).toEqual([0, 0]);
    const paired = predict([female, neutral, other]);
    expect(paired?.slice(0, 2)).toEqual([0, 1]);
    for (let i = 2; i < 6; i++) expect(paired?.[i]).toBe(1);
    // a legacy (rank-space) female row keeps its own bars
    const legacyRow = { ...female, log_scale: undefined, drift_pi: undefined };
    expect(predict([legacyRow, neutral])).toEqual(
      computeRoundProbs(960, legacyRow),
    );
  });
});

describe("computeAverageRoundProbability", () => {
  it("averages only active rounds up to fill_round", () => {
    const probs = [0.3, 0.5, 0.7, 0.7, 0.7, 0.7];
    expect(computeAverageRoundProbability(probs, 3)).toBeCloseTo(0.5, 4);
  });

  it("includes all rounds when fill_round is 6", () => {
    const probs = [0.2, 0.4, 0.5, 0.6, 0.65, 0.7];
    expect(computeAverageRoundProbability(probs, 6)).toBeCloseTo(0.5083, 3);
  });

  it("returns 0 for empty round probs", () => {
    expect(computeAverageRoundProbability([], 3)).toBe(0);
  });
});

function makePrediction(
  overrides: Partial<ProgramPrediction> = {},
): ProgramPrediction {
  return {
    institute_id: "nit-a",
    program_id: "cse",
    seat_type: "OPEN",
    quota: "AI",
    gender: "Gender-Neutral",
    instype: "NIT",
    degree: "B.Tech",
    duration_years: 4,
    weighted_mean: 2000,
    predicted_closing_rank: 2000,
    sigma_effective: 200,
    cumulative_probability: 0.5,
    band: "iffy",
    data_quality: "sufficient",
    years_of_data: 4,
    last_data_year: 2024,
    fill_round: 6,
    round_probs: [0.4, 0.5, 0.6],
    ...overrides,
  };
}

describe("sortByChance", () => {
  it("orders by cumulative_probability descending within the same band", () => {
    const sorted = sortByChance([
      makePrediction({
        institute_id: "nit-a",
        cumulative_probability: 0.45,
        band: "iffy",
        predicted_closing_rank: 1000,
      }),
      makePrediction({
        institute_id: "nit-b",
        cumulative_probability: 0.8,
        band: "iffy",
        predicted_closing_rank: 9000,
      }),
    ]);

    expect(sorted.map((p) => p.institute_id)).toEqual(["nit-b", "nit-a"]);
  });

  it("puts higher-chance bands before lower-chance bands", () => {
    const sorted = sortByChance([
      makePrediction({
        institute_id: "reach",
        cumulative_probability: 0.15,
        band: "delulu",
      }),
      makePrediction({
        institute_id: "safe",
        cumulative_probability: 0.9,
        band: "safe",
      }),
    ]);

    expect(sorted.map((p) => p.institute_id)).toEqual(["safe", "reach"]);
  });

  it("breaks equal probabilities by ascending closing rank", () => {
    const sorted = sortByChance([
      makePrediction({
        institute_id: "later",
        cumulative_probability: 0.6,
        predicted_closing_rank: 5000,
      }),
      makePrediction({
        institute_id: "earlier",
        cumulative_probability: 0.6,
        predicted_closing_rank: 3000,
      }),
    ]);

    expect(sorted.map((p) => p.institute_id)).toEqual(["earlier", "later"]);
  });
});

describe("sortByClosingRank", () => {
  it("orders by predicted_closing_rank ascending (lower rank is better)", () => {
    const sorted = sortByClosingRank([
      makePrediction({
        institute_id: "nit-b",
        predicted_closing_rank: 5000,
      }),
      makePrediction({
        institute_id: "iit-a",
        predicted_closing_rank: 300,
      }),
      makePrediction({
        institute_id: "nit-a",
        predicted_closing_rank: 2000,
      }),
    ]);

    expect(sorted.map((p) => p.institute_id)).toEqual([
      "iit-a",
      "nit-a",
      "nit-b",
    ]);
  });

  it("ignores band and cumulative_probability", () => {
    const sorted = sortByClosingRank([
      makePrediction({
        institute_id: "safe-far",
        band: "safe",
        cumulative_probability: 0.95,
        predicted_closing_rank: 8000,
      }),
      makePrediction({
        institute_id: "reach-close",
        band: "delulu",
        cumulative_probability: 0.15,
        predicted_closing_rank: 500,
      }),
    ]);

    expect(sorted.map((p) => p.institute_id)).toEqual([
      "reach-close",
      "safe-far",
    ]);
  });

  it("breaks equal closing ranks by institute then program", () => {
    const sorted = sortByClosingRank([
      makePrediction({
        institute_id: "nit-b",
        program_id: "cse",
        predicted_closing_rank: 2000,
      }),
      makePrediction({
        institute_id: "nit-a",
        program_id: "ece",
        predicted_closing_rank: 2000,
      }),
    ]);

    expect(sorted.map((p) => p.institute_id)).toEqual(["nit-a", "nit-b"]);
  });
});

function makeIndexRows(): CollegePredictorIndexRow[] {
  return [
    makeRow({
      institute_id: "iit-a",
      program_id: "cse",
      predicted_closing_rank: 100,
      sigma_effective: 10,
      instype: "IIT",
    }),
    makeRow({
      institute_id: "iit-b",
      program_id: "cse",
      predicted_closing_rank: 300,
      sigma_effective: 30,
      instype: "IIT",
    }),
    makeRow({
      institute_id: "nit-a",
      program_id: "cse",
      predicted_closing_rank: 2000,
      sigma_effective: 200,
      instype: "NIT",
    }),
    makeRow({
      institute_id: "nit-b",
      program_id: "electronics",
      predicted_closing_rank: 5000,
      sigma_effective: 500,
      instype: "NIT",
    }),
    makeRow({
      institute_id: "nit-c",
      program_id: "civil",
      predicted_closing_rank: 9000,
      sigma_effective: 900,
      instype: "NIT",
    }),
  ];
}

describe("predictPrograms", () => {
  it("returns programs sorted safe → iffy → delulu → doesnt-matter", () => {
    const result = predictPrograms({
      indexRows: makeIndexRows(),
      studentRank: 2500,
      seatType: "OPEN",
      gender: "Gender-Neutral",
      includeAll: true,
    });
    const bands = result.programs.map((p) => p.band);
    const bandOrder = { safe: 0, iffy: 1, delulu: 2, "doesnt-matter": 3 };
    for (let i = 0; i < bands.length - 1; i++) {
      const current = bands[i];
      const next = bands[i + 1];
      expect(current).toBeDefined();
      expect(next).toBeDefined();
      if (current === undefined || next === undefined) continue;
      expect(bandOrder[current]).toBeLessThanOrEqual(bandOrder[next]);
    }
  });

  it("hides doesnt-matter programs below delulu band by default", () => {
    const result = predictPrograms({
      indexRows: makeIndexRows(),
      studentRank: 50000,
      seatType: "OPEN",
      gender: "Gender-Neutral",
    });
    expect(result.metadata.threshold_used).toBe(DELULU_BAND_MIN_PROBABILITY);
    for (const p of result.programs) {
      expect(p.cumulative_probability).toBeGreaterThanOrEqual(
        DELULU_BAND_MIN_PROBABILITY,
      );
      expect(p.band).not.toBe("doesnt-matter");
    }
  });

  it("includes all programs when includeAll=true", () => {
    const result = predictPrograms({
      indexRows: makeIndexRows(),
      studentRank: 50000,
      seatType: "OPEN",
      gender: "Gender-Neutral",
      includeAll: true,
    });
    expect(result.programs.length).toBe(makeIndexRows().length);
  });

  it("filters by institute_type", () => {
    const result = predictPrograms({
      indexRows: makeIndexRows(),
      studentRank: 2500,
      seatType: "OPEN",
      gender: "Gender-Neutral",
      includeAll: true,
      filters: { institute_type: ["IIT"] },
    });
    for (const p of result.programs) {
      expect(p.instype).toBe("IIT");
    }
  });

  it("filters by branch_name — only programs matching the branch are returned", () => {
    const result = predictPrograms({
      indexRows: makeIndexRows(),
      studentRank: 2500,
      seatType: "OPEN",
      gender: "Gender-Neutral",
      includeAll: true,
      filters: { branch_name: "civil" },
    });
    expect(result.programs).toHaveLength(1);
    expect(result.programs[0]?.program_id).toBe("civil");
  });

  it("returns empty programs when no rows match seat_type/gender", () => {
    const result = predictPrograms({
      indexRows: makeIndexRows(),
      studentRank: 1000,
      seatType: "SC",
      gender: "Gender-Neutral",
    });
    expect(result.programs).toHaveLength(0);
  });

  it("grouped_by_band contains the same programs as programs array", () => {
    const result = predictPrograms({
      indexRows: makeIndexRows(),
      studentRank: 2500,
      seatType: "OPEN",
      gender: "Gender-Neutral",
      includeAll: true,
    });
    const fromGroups = [
      ...result.grouped_by_band.safe,
      ...result.grouped_by_band.iffy,
      ...result.grouped_by_band.delulu,
      ...result.grouped_by_band["doesnt-matter"],
    ];
    expect(fromGroups.length).toBe(result.programs.length);
  });

  it("metadata counts are consistent", () => {
    const result = predictPrograms({
      indexRows: makeIndexRows(),
      studentRank: 2500,
      seatType: "OPEN",
      gender: "Gender-Neutral",
    });
    expect(result.metadata.displayed_programs).toBe(result.programs.length);
    expect(result.metadata.total_matching_programs).toBeGreaterThanOrEqual(
      result.programs.length,
    );
    expect(result.metadata.hidden_programs).toBe(
      result.metadata.total_matching_programs -
        result.metadata.displayed_programs,
    );
  });
});
