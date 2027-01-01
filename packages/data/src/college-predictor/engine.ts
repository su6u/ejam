/**
 * college predictor probability engine: admission chances per round and by the final round,
 * from precomputed index rows and a student rank, as pure functions
 * the law depends on the row: v4 rows use the rank-space sigma_effective, v5 rows log_scale,
 * and v5 rows with a published round of the season their drift laws
 **/

export interface CollegePredictorIndexRow {
  institute_id: string;
  program_id: string;
  program_name?: string;
  seat_type: string;
  quota: string;
  gender: string;
  instype: string;
  state?: string;
  degree: string;
  duration_years: number;
  weighted_mean: number;
  weighted_std: number;
  trend_slope: number;
  sigma_base: number;
  sigma_effective: number;
  predicted_closing_rank: number;
  data_quality: "sufficient" | "inferred" | "pooled";
  years_of_data: number;
  last_data_year: number;
  min_closing_rank: number;
  max_closing_rank: number;
  round1_mean: number | null;
  round2_mean: number | null;
  round3_mean: number | null;
  round4_mean: number | null;
  round5_mean: number | null;
  round6_mean: number | null;
  fill_round: number;
  /** latest published round of the prediction year; null once the season is over */
  anchor_round?: number | null;
  /** closing rank of that round, the in-season anchor behind predicted_closing_rank */
  anchor_closing_rank?: number | null;
  /**
   * jam-josaa-v5: scale s of the Student-t(4) law of log(A / predicted_closing_rank).
   * When present, chances are computed in log rank space from this scale; rows without it
   * (older indexes, CSAB) use the rank-space sigma_effective.
   */
  log_scale?: number | null;
  /**
   * jam-josaa-v5, female-only rows: the gender-neutral sibling's predicted closing rank and
   * log scale. JoSAA considers a female candidate for gender-neutral seats too, so her chance
   * is the larger of the two pools' chances.
   */
  union_closing_rank?: number | null;
  union_log_scale?: number | null;
  /**
   * jam-josaa-v5 in season (rows with a published round of the prediction year): the law of
   * "admitted by round j" for each round still to come, at index j - 1. With
   * x = ln(rank / anchor_closing_rank), P = 1 for x <= 0 and pi * exp(-(x / scale)^shape)
   * above: the cutoff stays put with 1 - pi, else rises by a Weibull amount in log rank.
   * The entry at fill_round - 1 is the final law; published rounds use their observed
   * running-maximum closing rank in round{j}_mean.
   */
  drift_pi?: (number | null)[] | null;
  drift_scale?: (number | null)[] | null;
  drift_shape?: (number | null)[] | null;
  /** female-only rows in season: the gender-neutral sibling's final law in the same form */
  union_anchor_closing_rank?: number | null;
  union_drift_pi?: number | null;
  union_drift_scale?: number | null;
  union_drift_shape?: number | null;
}

export type ProbabilityBand = "safe" | "iffy" | "delulu" | "doesnt-matter";

/** delulu band floor, below this is hidden by default */
export const DELULU_BAND_MIN_PROBABILITY = 0.1;

export const DEFAULT_PROBABILITY_DISPLAY_THRESHOLD =
  DELULU_BAND_MIN_PROBABILITY;

export interface ProgramPrediction {
  institute_id: string;
  program_id: string;
  program_name?: string;
  seat_type: string;
  quota: string;
  gender: string;
  instype: string;
  state?: string;
  degree: string;
  duration_years: number;
  weighted_mean: number;
  predicted_closing_rank: number;
  sigma_effective: number;
  /** chance of being admitted by the final round (the last active round bar) */
  cumulative_probability: number;
  band: ProbabilityBand;
  data_quality: "sufficient" | "inferred" | "pooled";
  years_of_data: number;
  last_data_year: number;
  fill_round: number;
  round_probs: number[];
  /** nirf rank when known, used for balanced score */
  nirf_rank?: number | null;
  /** 0-100 institute quality */
  institute_score?: number;
  /** 0-100 branch desirability */
  branch_score?: number;
  /** composite pick score, higher is better */
  balanced_score?: number;
}

export interface CollegePredictionResult {
  programs: ProgramPrediction[];
  metadata: {
    total_matching: number;
    total_above_threshold: number;
    threshold_used: number;
    hidden_count: number;
    total_matching_programs: number;
    displayed_programs: number;
    hidden_programs: number;
    active_filters: CollegePredictorFilters;
  };
  grouped_by_band: Record<ProbabilityBand, ProgramPrediction[]>;
  ews_comparison?: {
    base: CollegePredictionResult;
    ews: CollegePredictionResult;
    // caveat shown when user asserts an ews certificate
    caveat?: string;
  };
}

// abramowitz and stegun 7.1.26 erf approximation
export function normalCDF(x: number): number {
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;

  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + p * absX);
  const erf =
    1 -
    ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-absX * absX);

  return 0.5 * (1 + sign * erf);
}

/**
 * standardized student-t cdf with df=4 (unit variance)
 * closed-form algebraic formula avoiding transcendental functions
 */
export function studentT4CDF(z: number): number {
  const z2 = z * z;
  const term = (z * (12 + z2)) / (2 * (8 + z2) ** 1.5);
  return Math.min(Math.max(0.5 + term, 0), 1);
}

/**
 * two-piece skewness of the rank-space law; 1 is the symmetric t(4). the earlier 1.286 skewed
 * right while the residuals are slightly left-skewed, which made the chances less calibrated
 */
export const DEFAULT_SKEWNESS_GAMMA = 1;

/**
 * skewed student-t cdf with df=4 using fernandez & steel two-piece split
 * pure algebraic form using sqrt instead of transcendental pow/exp
 */
export function skewedStudentT4CDF(
  z: number,
  gamma: number = DEFAULT_SKEWNESS_GAMMA,
): number {
  if (gamma === 1.0) {
    return studentT4CDF(z);
  }
  const g2 = gamma * gamma;
  const inv = 1 / (1 + g2);
  if (z < 0) {
    const u = gamma * z;
    const u2 = u * u;
    const b = 8 + u2;
    const R = (u * (12 + u2)) / (b * Math.sqrt(b));
    return Math.min(Math.max(inv * (1 + R), 0), 1);
  }
  const u = z / gamma;
  const u2 = u * u;
  const b = 8 + u2;
  const R = (u * (12 + u2)) / (b * Math.sqrt(b));
  return Math.min(Math.max(1 - g2 * inv * (1 - R), 0), 1);
}

/**
 * median-calibrated skewed student-t4 cdf
 * shifts z so P(Z = 0) = 0.50 while keeping the reach tail
 */
export function centeredSkewedStudentT4CDF(
  z: number,
  gamma: number = DEFAULT_SKEWNESS_GAMMA,
): number {
  if (gamma === 1.0) {
    return studentT4CDF(z);
  }
  const zMed =
    gamma === DEFAULT_SKEWNESS_GAMMA
      ? 0.4864356
      : computeSkewedMedianOffset(gamma);
  return skewedStudentT4CDF(z + zMed, gamma);
}

function computeSkewedMedianOffset(gamma: number): number {
  if (gamma <= 1.0) return 0;
  const g2 = gamma * gamma;
  const targetR = (g2 - 1) / (2 * g2);
  let lo = 0;
  let hi = 5;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    const mid2 = mid * mid;
    const b = 8 + mid2;
    const R = (mid * (12 + mid2)) / (b * Math.sqrt(b));
    if (R < targetR) lo = mid;
    else hi = mid;
  }
  return gamma * ((lo + hi) / 2);
}

export function computeProbability(
  studentRank: number,
  predictedClosingRank: number,
  sigmaEffective: number,
  gamma: number = DEFAULT_SKEWNESS_GAMMA,
): number {
  const sigma = Math.max(sigmaEffective, 1);
  const z = (predictedClosingRank - studentRank) / sigma;
  return centeredSkewedStudentT4CDF(z, gamma);
}

/** smallest log scale accepted, so a corrupt row can never divide by zero */
const MIN_LOG_SCALE = 1e-3;

/**
 * P(admit) when log(closing rank) = log(predicted) + s * e with e ~ Student-t(4).
 * studentT4CDF(z) is the t(4) cdf at z / sqrt(2), so the standard t(4) cdf at x is
 * studentT4CDF(sqrt(2) * x).
 */
export function computeLogProbability(
  studentRank: number,
  predictedClosingRank: number,
  logScale: number,
): number {
  const s = Math.max(logScale, MIN_LOG_SCALE);
  const x =
    (Math.log(Math.max(predictedClosingRank, 1)) -
      Math.log(Math.max(studentRank, 1))) /
    s;
  return studentT4CDF(Math.SQRT2 * x);
}

function hasLogScale(
  row: CollegePredictorIndexRow,
): row is CollegePredictorIndexRow & { log_scale: number } {
  return (
    typeof row.log_scale === "number" &&
    Number.isFinite(row.log_scale) &&
    row.log_scale > 0
  );
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** smallest Weibull shape accepted, so a corrupt row cannot blow up the power */
const MIN_DRIFT_SHAPE = 0.05;

/**
 * P(admitted) when the cutoff stays at the anchor closing rank with probability 1 - pi and
 * otherwise rises by D with D / scale ~ Weibull(shape): 1 at or below the anchor,
 * pi * exp(-(ln(rank / anchor) / scale)^shape) above it.
 */
export function computeDriftProbability(
  studentRank: number,
  anchorClosingRank: number,
  pi: number,
  scale: number,
  shape: number,
): number {
  const x =
    Math.log(Math.max(studentRank, 1)) -
    Math.log(Math.max(anchorClosingRank, 1));
  if (x <= 0) return 1;
  const p = Math.min(Math.max(pi, 0), 1);
  if (p === 0) return 0;
  const s = Math.max(scale, MIN_LOG_SCALE);
  const k = Math.max(shape, MIN_DRIFT_SHAPE);
  return p * Math.exp(-((x / s) ** k));
}

interface DriftLaw {
  pi: number;
  scale: number;
  shape: number;
}

type InSeasonRow = CollegePredictorIndexRow & {
  log_scale: number;
  anchor_round: number;
  anchor_closing_rank: number;
};

function hasDriftLaw(row: CollegePredictorIndexRow): row is InSeasonRow {
  return (
    hasLogScale(row) &&
    Array.isArray(row.drift_pi) &&
    isFiniteNumber(row.anchor_round) &&
    row.anchor_round >= 1 &&
    isFiniteNumber(row.anchor_closing_rank) &&
    row.anchor_closing_rank > 0
  );
}

function driftLawAt(
  row: CollegePredictorIndexRow,
  roundIndex: number,
): DriftLaw | null {
  const pi = row.drift_pi?.[roundIndex];
  const scale = row.drift_scale?.[roundIndex];
  const shape = row.drift_shape?.[roundIndex];
  if (!isFiniteNumber(pi) || !isFiniteNumber(scale) || !isFiniteNumber(shape))
    return null;
  return { pi, scale, shape };
}

function driftChance(
  studentRank: number,
  anchorClosingRank: number,
  law: DriftLaw | null,
): number {
  // no law: the cutoff is taken as final
  if (!law) return studentRank <= anchorClosingRank ? 1 : 0;
  return computeDriftProbability(
    studentRank,
    anchorClosingRank,
    law.pi,
    law.scale,
    law.shape,
  );
}

/** the gender-neutral sibling's final chance for a v5 female-only row, null when absent */
function unionProbability(
  studentRank: number,
  row: CollegePredictorIndexRow,
): number | null {
  if (!hasLogScale(row)) return null;
  const anchor = row.union_anchor_closing_rank;
  const pi = row.union_drift_pi;
  const scale = row.union_drift_scale;
  const shape = row.union_drift_shape;
  if (
    isFiniteNumber(anchor) &&
    anchor > 0 &&
    isFiniteNumber(pi) &&
    isFiniteNumber(scale) &&
    isFiniteNumber(shape)
  ) {
    return computeDriftProbability(studentRank, anchor, pi, scale, shape);
  }
  const unionRank = row.union_closing_rank;
  const unionScale = row.union_log_scale;
  if (
    isFiniteNumber(unionRank) &&
    isFiniteNumber(unionScale) &&
    unionScale > 0
  ) {
    return computeLogProbability(studentRank, unionRank, unionScale);
  }
  return null;
}

/**
 * closing rank a student of this row's pool effectively faces: for v5 female-only rows the
 * larger of the female-only and gender-neutral predictions (where the shown chance is 50 %)
 */
export function effectiveClosingRank(row: CollegePredictorIndexRow): number {
  const unionRank = row.union_closing_rank;
  if (
    hasLogScale(row) &&
    typeof unionRank === "number" &&
    Number.isFinite(unionRank)
  ) {
    return Math.max(row.predicted_closing_rank, unionRank);
  }
  return row.predicted_closing_rank;
}

/** chance that a program's cutoff at one round (given its predicted rank) admits the student */
function roundChance(
  studentRank: number,
  roundClosingRank: number,
  row: CollegePredictorIndexRow,
): number {
  return hasLogScale(row)
    ? computeLogProbability(studentRank, roundClosingRank, row.log_scale)
    : computeProbability(studentRank, roundClosingRank, row.sigma_effective);
}

/**
 * chance of being admitted by the final round. For v5 female-only rows this is the larger of
 * the female-only and gender-neutral pool chances (a female candidate is considered for both).
 */
export function computeFinalProbability(
  studentRank: number,
  row: CollegePredictorIndexRow,
): number {
  const own = hasDriftLaw(row)
    ? driftChance(
        studentRank,
        row.anchor_closing_rank,
        driftLawAt(row, activeFillRound(row) - 1),
      )
    : roundChance(studentRank, row.predicted_closing_rank, row);
  const union = unionProbability(studentRank, row);
  return union === null ? own : Math.max(own, union);
}

export function classifyBand(probability: number): ProbabilityBand {
  if (probability >= 0.85) return "safe";
  if (probability >= 0.4) return "iffy";
  if (probability >= DELULU_BAND_MIN_PROBABILITY) return "delulu";
  return "doesnt-matter";
}

export interface CollegePredictorFilters {
  institute_type?: string[];
  state?: string[];
  branch_name?: string | string[];
  band?: ProbabilityBand[];
}

const BAND_ORDER: Record<ProbabilityBand, number> = {
  safe: 0,
  iffy: 1,
  delulu: 2,
  "doesnt-matter": 3,
};

const BRANCH_ALIASES: Record<string, string[]> = {
  cse: ["computer science", "cse", "cs", "computer-science"],
  ece: ["electronics communication", "electronics and communication", "ece"],
  ee: ["electrical", "ee"],
  me: ["mechanical", "me", "mech"],
  ce: ["civil", "ce"],
};

function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, " ")
    .trim();
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values.filter(Boolean)));
}

function branchNeedles(branchName: string | string[] | undefined): string[] {
  if (!branchName) return [];
  const raw = Array.isArray(branchName) ? branchName : [branchName];
  return unique(
    raw.flatMap((value) => {
      const normalized = normalizeSearch(value);
      return [normalized, ...(BRANCH_ALIASES[normalized] ?? [])].map(
        normalizeSearch,
      );
    }),
  );
}

export function applyCollegePredictorFilters(
  rows: CollegePredictorIndexRow[],
  filters: CollegePredictorFilters = {},
): CollegePredictorIndexRow[] {
  const instituteTypes = new Set(filters.institute_type ?? []);
  const states = new Set(filters.state ?? []);
  const branches = branchNeedles(filters.branch_name);

  return rows.filter((row) => {
    if (instituteTypes.size > 0 && !instituteTypes.has(row.instype))
      return false;
    if (states.size > 0 && (!row.state || !states.has(row.state))) return false;

    if (branches.length > 0) {
      const haystack = normalizeSearch(
        `${row.program_id} ${row.program_name ?? ""}`,
      );
      if (!branches.some((branch) => haystack.includes(branch))) return false;
    }

    return true;
  });
}

export function groupProgramsByBand(
  programs: ProgramPrediction[],
): Record<ProbabilityBand, ProgramPrediction[]> {
  return {
    safe: programs.filter((program) => program.band === "safe"),
    iffy: programs.filter((program) => program.band === "iffy"),
    delulu: programs.filter((program) => program.band === "delulu"),
    "doesnt-matter": programs.filter(
      (program) => program.band === "doesnt-matter",
    ),
  };
}

export interface SafetyCushionAnalysis {
  safeChoiceCount: number;
  zeroSeatRisk: number;
  hasAdequateCushion: boolean;
  recommendedCushionCount: number;
}

/**
 * checks if a list has at least 3 safe choices (p >= 0.85) to avoid ending without a seat.
 * zeroSeatRisk multiplies (1 - p) as if the outcomes were independent; a student's options
 * share the season's shock, so the real risk is several times higher
 */
export function evaluateSafetyCushion(
  selectedPrograms: Array<{ cumulative_probability: number }>,
  safeThreshold: number = 0.85,
): SafetyCushionAnalysis {
  const safePrograms = selectedPrograms.filter(
    (p) => p.cumulative_probability >= safeThreshold,
  );
  const safeChoiceCount = safePrograms.length;
  const zeroSeatRisk = safePrograms.reduce(
    (risk, p) => risk * (1 - p.cumulative_probability),
    1.0,
  );
  return {
    safeChoiceCount,
    zeroSeatRisk: Math.round(zeroSeatRisk * 10000) / 10000,
    hasAdequateCushion: safeChoiceCount >= 3,
    recommendedCushionCount: Math.max(0, 3 - safeChoiceCount),
  };
}

/** highest chance first, closing rank breaks ties */
export function sortByChance(
  programs: ProgramPrediction[],
): ProgramPrediction[] {
  return [...programs].sort((a, b) => {
    const probDiff = b.cumulative_probability - a.cumulative_probability;
    if (probDiff !== 0) return probDiff;
    return compareClosingRank(a, b);
  });
}

/** lower predicted closing rank first */
export function sortByClosingRank(
  programs: ProgramPrediction[],
): ProgramPrediction[] {
  return [...programs].sort(compareClosingRank);
}

function compareClosingRank(
  a: ProgramPrediction,
  b: ProgramPrediction,
): number {
  const rankDiff = a.predicted_closing_rank - b.predicted_closing_rank;
  if (rankDiff !== 0) return rankDiff;
  const instituteDiff = a.institute_id.localeCompare(b.institute_id);
  if (instituteDiff !== 0) return instituteDiff;
  const programDiff = a.program_id.localeCompare(b.program_id);
  if (programDiff !== 0) return programDiff;
  const seatDiff = a.seat_type.localeCompare(b.seat_type);
  if (seatDiff !== 0) return seatDiff;
  const quotaDiff = a.quota.localeCompare(b.quota);
  if (quotaDiff !== 0) return quotaDiff;
  return a.gender.localeCompare(b.gender);
}

function getRoundMeans(row: CollegePredictorIndexRow): (number | null)[] {
  return [
    row.round1_mean,
    row.round2_mean,
    row.round3_mean,
    row.round4_mean,
    row.round5_mean,
    row.round6_mean,
  ];
}

function activeFillRound(row: CollegePredictorIndexRow): number {
  const fill = Number.isFinite(row.fill_round) ? Math.round(row.fill_round) : 6;
  return Math.min(Math.max(fill, 1), 6);
}

/**
 * cumulative round probabilities across rounds 1..6: "admitted by round j".
 * rounds are nested subsets, so P(by round j) = max(P(by round j-1), P_j);
 * the fill round (last active round) is the final round, so its bar is the final-round
 * chance and every later slot is frozen at it. a round without a mean carries the
 * previous value forward; it never reads as 0 % when the final round is known.
 */
export function computeRoundProbs(
  studentRank: number,
  row: CollegePredictorIndexRow,
): number[] {
  if (hasDriftLaw(row)) return computeInSeasonRoundProbs(studentRank, row);
  const roundMeans = getRoundMeans(row);
  const fillRound = activeFillRound(row);
  const result: number[] = [];
  let cumProb = 0;

  for (let r = 0; r < 6; r++) {
    const roundNum = r + 1;
    if (roundNum <= fillRound) {
      const roundMean = roundMeans[r];
      if (roundMean !== null && roundMean !== undefined) {
        cumProb = Math.max(cumProb, roundChance(studentRank, roundMean, row));
      }
      if (roundNum === fillRound) {
        cumProb = Math.max(cumProb, computeFinalProbability(studentRank, row));
      }
    }
    result.push(Math.round(cumProb * 10000) / 10000);
  }

  return result;
}

/**
 * in-season bars. A published round j (<= anchor_round) is known: admitted by round j iff
 * the rank is within that round's running-maximum closing rank (round{j}_mean). A round
 * still to come uses its own law (the final law when it has none), the fill round the final
 * law with the female union; bars to come are capped by the final one (backward running
 * min), then made cumulative (running max).
 */
function computeInSeasonRoundProbs(
  studentRank: number,
  row: InSeasonRow,
): number[] {
  const roundMeans = getRoundMeans(row);
  const fillRound = activeFillRound(row);
  const anchor = Math.min(Math.max(Math.round(row.anchor_round), 1), 6);
  const finalLaw = driftLawAt(row, fillRound - 1);
  const raw: (number | null)[] = [];
  for (let roundNum = 1; roundNum <= fillRound; roundNum++) {
    let chance: number | null;
    if (roundNum <= anchor) {
      const published = roundMeans[roundNum - 1];
      chance =
        published === null || published === undefined
          ? null
          : studentRank <= published
            ? 1
            : 0;
    } else {
      const law =
        roundNum === fillRound
          ? finalLaw
          : (driftLawAt(row, roundNum - 1) ?? finalLaw);
      chance = driftChance(studentRank, row.anchor_closing_rank, law);
    }
    if (roundNum === fillRound) {
      chance = Math.max(chance ?? 0, computeFinalProbability(studentRank, row));
    }
    raw.push(chance);
  }
  for (let roundNum = fillRound - 1; roundNum > anchor; roundNum--) {
    const current = raw[roundNum - 1];
    const next = raw[roundNum];
    if (
      current !== null &&
      current !== undefined &&
      next !== null &&
      next !== undefined
    ) {
      raw[roundNum - 1] = Math.min(current, next);
    }
  }
  const result: number[] = [];
  let cumProb = 0;
  for (let r = 0; r < 6; r++) {
    const chance = r < fillRound ? raw[r] : null;
    if (chance !== null && chance !== undefined) {
      cumProb = Math.max(cumProb, chance);
    }
    result.push(Math.round(cumProb * 10000) / 10000);
  }
  return result;
}

const GENDER_NEUTRAL = "Gender-Neutral";

/** a female-only row and its gender-neutral sibling share program, seat type and quota */
function siblingKey(row: CollegePredictorIndexRow): string {
  return `${row.institute_id}|${row.program_id}|${row.degree}|${row.duration_years}|${row.seat_type}|${row.quota}`;
}

/**
 * a female candidate is also considered for the gender-neutral seats of the same program, so
 * "admitted by round j" is the union of the two pools' events: the larger bar of each round,
 * kept cumulative. without it a published round reads 0 % for a student the gender-neutral
 * cutoff admitted
 */
function unionRoundProbs(own: number[], neutral: number[]): number[] {
  let cumProb = 0;
  return own.map((p, i) => {
    cumProb = Math.max(cumProb, p, neutral[i] ?? 0);
    return cumProb;
  });
}

/** the headline chance: admitted by the final round, i.e. the last active round bar */
export function computeHeadlineProbability(
  roundProbs: number[],
  fillRound: number,
): number {
  if (roundProbs.length === 0) return 0;
  const fill = Number.isFinite(fillRound) ? Math.round(fillRound) : 6;
  const index = Math.min(Math.max(fill, 1), roundProbs.length) - 1;
  return roundProbs[index] ?? 0;
}

/**
 * mean cumulative chance across rounds 1..fill_round.
 * @deprecated the headline is computeHeadlineProbability; an average of round chances
 * understates the chance of being admitted by the end
 */
export function computeAverageRoundProbability(
  roundProbs: number[],
  fillRound: number,
): number {
  const activeRoundCount = Math.min(Math.max(fillRound, 1), roundProbs.length);
  const activeProbs = roundProbs.slice(0, activeRoundCount);
  if (activeProbs.length === 0) return 0;
  const sum = activeProbs.reduce((acc, prob) => acc + prob, 0);
  return Math.round((sum / activeProbs.length) * 10000) / 10000;
}

// index uses "EWS"; callers might pass "Gen-EWS"
function normalizeSeatTypeForIndex(seatType: string): string {
  return seatType === "Gen-EWS" ? "EWS" : seatType;
}

export function predictPrograms(opts: {
  indexRows: CollegePredictorIndexRow[];
  studentRank: number;
  seatType: string;
  quota?: string;
  gender: string;
  probabilityThreshold?: number;
  includeAll?: boolean;
  filters?: CollegePredictorFilters;
}): CollegePredictionResult {
  const threshold =
    opts.probabilityThreshold ?? DEFAULT_PROBABILITY_DISPLAY_THRESHOLD;
  const seatType = normalizeSeatTypeForIndex(opts.seatType);

  const matching = opts.indexRows.filter(
    (row) =>
      row.seat_type === seatType &&
      (opts.quota === undefined || row.quota === opts.quota) &&
      row.gender === opts.gender,
  );
  const filtered = applyCollegePredictorFilters(matching, opts.filters);
  // v5 only: legacy rows keep their own-pool bars
  const neutralSiblings =
    opts.gender === GENDER_NEUTRAL
      ? null
      : new Map(
          opts.indexRows
            .filter(
              (row) =>
                row.gender === GENDER_NEUTRAL &&
                row.seat_type === seatType &&
                (opts.quota === undefined || row.quota === opts.quota) &&
                hasLogScale(row),
            )
            .map((row) => [siblingKey(row), row]),
        );

  const allPredictions: ProgramPrediction[] = [];

  for (const row of filtered) {
    let roundProbs = computeRoundProbs(opts.studentRank, row);
    const sibling = hasLogScale(row)
      ? neutralSiblings?.get(siblingKey(row))
      : undefined;
    if (sibling) {
      roundProbs = unionRoundProbs(
        roundProbs,
        computeRoundProbs(opts.studentRank, sibling),
      );
    }
    const probability = computeHeadlineProbability(roundProbs, row.fill_round);

    allPredictions.push({
      institute_id: row.institute_id,
      program_id: row.program_id,
      ...(row.program_name ? { program_name: row.program_name } : {}),
      seat_type: row.seat_type,
      quota: row.quota,
      gender: row.gender,
      instype: row.instype,
      ...(row.state ? { state: row.state } : {}),
      degree: row.degree,
      duration_years: row.duration_years,
      weighted_mean: row.weighted_mean,
      predicted_closing_rank: effectiveClosingRank(row),
      sigma_effective: row.sigma_effective,
      cumulative_probability: probability,
      band: classifyBand(probability),
      data_quality: row.data_quality,
      years_of_data: row.years_of_data,
      last_data_year: row.last_data_year,
      fill_round: row.fill_round,
      round_probs: roundProbs,
    });
  }

  const bandFiltered = opts.filters?.band?.length
    ? allPredictions.filter((program) =>
        opts.filters?.band?.includes(program.band),
      )
    : allPredictions;
  const predictions = opts.includeAll
    ? bandFiltered
    : bandFiltered.filter(
        (program) => program.cumulative_probability >= threshold,
      );

  // sort by band first, then by closing rank
  predictions.sort((a, b) => {
    if (a.band !== b.band) return BAND_ORDER[a.band] - BAND_ORDER[b.band];
    return compareClosingRank(a, b);
  });

  return {
    programs: predictions,
    metadata: {
      total_matching: bandFiltered.length,
      total_above_threshold: predictions.length,
      threshold_used: threshold,
      hidden_count: bandFiltered.length - predictions.length,
      total_matching_programs: bandFiltered.length,
      displayed_programs: predictions.length,
      hidden_programs: bandFiltered.length - predictions.length,
      active_filters: opts.filters ?? {},
    },
    grouped_by_band: groupProgramsByBand(predictions),
  };
}
