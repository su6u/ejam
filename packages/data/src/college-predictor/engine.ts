/**
 * college predictor probability engine - pure functions, no side effects
 * computes admission chances from precomputed index rows and student rank
 * supports per-round probabilities with fill_round freeze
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
  /** mean cumulative chance across rounds 1..fill_round */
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
 * skewness of the squared-residual map. the old 1.286 was fitted on a version of
 * the model whose residuals were right-skewed; walk-forward 2022-2026 shows the
 * current residuals are left-skewed (Bowley -0.16), so the two-piece split was
 * pointing the wrong way. gamma = 1 is the symmetric t(4): Brier 0.1288 -> 0.1279
 * and ECE 0.0435 -> 0.0343 with identical rank accuracy (paired cluster
 * bootstrap CI excludes zero), and it wins in 4 of 5 held-out years.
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
 * checks if list has at least 3 safe choices (p >= 0.85) to avoid zero seats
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

/** highest average round chance first, closing rank breaks ties */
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

/**
 * cumulative round probabilities across rounds 1..6
 * rounds are nested subsets, so P(by round r) = max(P_{cum, r-1}, P_r)
 * frozen after fill_round
 */
export function computeRoundProbs(
  studentRank: number,
  row: CollegePredictorIndexRow,
): number[] {
  const roundMeans = getRoundMeans(row);
  const sigma = row.sigma_effective;
  const fillRound = row.fill_round;
  const result: number[] = [];
  let cumProb = 0;

  for (let r = 0; r < 6; r++) {
    const roundNum = r + 1;
    if (
      roundNum > fillRound ||
      roundMeans[r] === null ||
      roundMeans[r] === undefined
    ) {
      // freeze at last cumulative value after fill_round
      result.push(Math.round(cumProb * 10000) / 10000);
      continue;
    }

    const roundMean = roundMeans[r];
    if (roundMean === null || roundMean === undefined) continue;

    const roundProb = computeProbability(studentRank, roundMean, sigma);
    cumProb = Math.max(cumProb, roundProb);
    result.push(Math.round(cumProb * 10000) / 10000);
  }

  return result;
}

/** mean cumulative chance across rounds 1..fill_round */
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

  const allPredictions: ProgramPrediction[] = [];

  for (const row of filtered) {
    const roundProbs = computeRoundProbs(opts.studentRank, row);
    const probability = computeAverageRoundProbability(
      roundProbs,
      row.fill_round,
    );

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
      predicted_closing_rank: row.predicted_closing_rank,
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
