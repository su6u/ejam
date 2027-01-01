/**
 * josaa index hyperparameters for build and backtest
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const JOSAA_MODEL_DIR = path.dirname(fileURLToPath(import.meta.url));

/**
 * jam-josaa-v5: sibling-pooled location, minimum-CRPS t(4) log scale and round profiles,
 * built by packages/predictor-model
 */
export const JAM_JOSAA_V5 = "jam-josaa-v5";
/**
 * @deprecated replaced by jam-josaa-v5 (EJAM_JOSAA_MODEL=v4 still builds it)
 */
export const JAM_JOSAA_V4 = "jam-josaa-v4";

/**
 * @deprecated replaced by jam-josaa-v4. retained for baseline comparison
 */
export const JAM_JOSAA_V3 = "jam-josaa-v3";

/**
 * @deprecated replaced by jam-josaa-v3. retained for baseline comparison
 */
export const JAM_JOSAA_V2 = "jam-josaa-v2";

/** active josaa algorithm id for index build and backtest */
export const JAM_JOSAA = JAM_JOSAA_V5;

export const POOL_STATS_PATH = path.join(
  JOSAA_MODEL_DIR,
  "nta-pool-stats.json",
);

/**
 * yearly upward drift of closing ranks, taken from the JEE Main candidate growth in
 * nta-pool-stats.json; national JoSAA seats grow at a similar rate, and more seats is what
 * pushes rank cutoffs deeper. a 3 % shift under-forecast every season
 */
export const JAM_POOL_SHIFT_PCT = 0.0429;

/** @deprecated legacy pool shift (+1%/yr) */
export const JAM_V2_POOL_SHIFT_PCT = 0.01;

export const JAM_TUNED = {
  outlierGuardMultiplier: 2.5,
  /** @deprecated linear sigma floor percentage in v3 */
  sigmaFloorPct: 0.025,
  /** power-law sigma floor exponent: sigma = max(sigmaMin, k * r^gamma) */
  heteroSigmaGamma: 0.85,
  heteroSigmaK: 0.25,
  heteroSigmaMin: 8,
  /** rank scale for elastic pool shift: poolShift(r) = base * (1 - exp(-r / r0)) */
  elasticR0: 1500,
  /** velocity weight for monotonic round progression */
  monotonicAnchorAlpha: 0.1,
  /** huber loss tuning constant and floor */
  huberK: 1.8,
  huberMinFloor: 0.1,
  trendGapMultiplier: 0.7,
  trendCapPct: 0.03,
  windowSize: 4,
  yearWeights: [0.5, 0.3, 0.15, 0.05] as const,
  sigmaInflation: 1.5,
  sparseYearsThreshold: 3,
};

/**
 * round weights where later rounds dominate (round 6 at 60%)
 */
export const JAM_ROUND_WEIGHTS = {
  1: 0.01,
  2: 0.02,
  3: 0.05,
  4: 0.1,
  5: 0.22,
  6: 0.6,
} as const;

/**
 * @deprecated legacy round weights
 */
export const JAM_V2_ROUND_WEIGHTS = {
  1: 0.05,
  2: 0.08,
  3: 0.12,
  4: 0.15,
  5: 0.22,
  6: 0.38,
} as const;

/** last month (1-12) in which the calendar year's JoSAA season can still be in progress */
export const SEASON_LAST_MONTH = 8;

/**
 * the season being forecast when EJAM_PREDICTION_YEAR is not set. JoSAA ends by August,
 * so from September the index forecasts next year's season; a finished season's cutoffs are
 * a poor forecast of the next one
 */
export function defaultPredictionYear(
  latestDataYear: number,
  now: Date = new Date(),
): number {
  const year = now.getFullYear();
  if (latestDataYear < year) return year;
  return now.getMonth() + 1 > SEASON_LAST_MONTH ? latestDataYear + 1 : year;
}

export function loadNtaPoolShiftPct(): number {
  if (!fs.existsSync(POOL_STATS_PATH)) return JAM_POOL_SHIFT_PCT;
  const j = JSON.parse(fs.readFileSync(POOL_STATS_PATH, "utf8")) as {
    pool_calibration?: {
      sandbox_p7_super_a_default?: number;
      unique_appeared_yoy?: { implied_pool_shift_if_literal?: number };
    };
  };
  return (
    j.pool_calibration?.unique_appeared_yoy?.implied_pool_shift_if_literal ??
    j.pool_calibration?.sandbox_p7_super_a_default ??
    JAM_POOL_SHIFT_PCT
  );
}

/** pool shift percentage from env or nta stats */
export function resolvePoolShiftPct(): number {
  const raw = process.env.EJAM_POOL_SHIFT_PCT;
  if (raw !== undefined && raw !== "") {
    const n = Number.parseFloat(raw);
    if (Number.isFinite(n) && n >= 0) return n;
    throw new Error(
      `EJAM_POOL_SHIFT_PCT must be a non-negative number, got: ${raw}`,
    );
  }
  return loadNtaPoolShiftPct();
}

/** weights each round for the anchor CTE */
export function roundWeightCaseSql(
  weights: Record<number, number> = JAM_ROUND_WEIGHTS,
): string {
  return `CASE round
    WHEN 1 THEN ${weights[1]}
    WHEN 2 THEN ${weights[2]}
    WHEN 3 THEN ${weights[3]}
    WHEN 4 THEN ${weights[4]}
    WHEN 5 THEN ${weights[5]}
    WHEN 6 THEN ${weights[6]}
    ELSE 0.1
  END`;
}

/** maps year recency rank to weights */
export function yearWeightsCaseSql(): string {
  return JAM_TUNED.yearWeights
    .map((weight, index) => `WHEN ${index + 1} THEN ${weight}`)
    .join(" ");
}

/**
 * the same drift at every rank: damping it at small ranks under-forecast IIT cutoffs, which
 * drift about as fast as the rest
 */
export function poolMultiplierSql(
  basePoolShiftPct: number,
  gapExpr: string,
): string {
  return `POWER(1.0 + ${basePoolShiftPct}, ${gapExpr})`;
}

/**
 * v4 in-season anchor: from round 2 on, the final cutoff is the latest published cutoff plus
 * a small drift; after round 1 alone the cutoff still moves too much, so it keeps the cold model
 */
export const JAM_INSEASON = {
  /** log drift still expected between the anchor round and the final round */
  logDriftByRound: { 1: 0.3, 2: 0.1, 3: 0, 4: 0, 5: 0, 6: 0 } as Record<
    number,
    number
  >,
  /** residual sigma as a fraction of the predicted rank */
  sigmaRatioByRound: {
    1: 0.172,
    2: 0.09,
    3: 0.071,
    4: 0.063,
    5: 0.042,
    6: 0.042,
  } as Record<number, number>,
  minAnchorRound: 2,
};

/** case expression keyed on the published round of the current season */
export function inSeasonCaseSql(column: "logDrift" | "sigmaRatio"): string {
  const table =
    column === "logDrift"
      ? JAM_INSEASON.logDriftByRound
      : JAM_INSEASON.sigmaRatioByRound;
  const branches = Object.entries(table)
    .map(([round, value]) => `WHEN ${round} THEN ${value}`)
    .join(" ");
  const fallback = column === "logDrift" ? 0 : 0.042;
  return `CASE cs.anchor_round ${branches} ELSE ${fallback} END`;
}

/**
 * power-law floor so sigma scales with rank size
 */
export function heteroSigmaFloorSql(meanRankExpr: string): string {
  return `GREATEST(${JAM_TUNED.heteroSigmaMin}, ROUND(${JAM_TUNED.heteroSigmaK} * POWER(${meanRankExpr}, ${JAM_TUNED.heteroSigmaGamma})))::INTEGER`;
}
