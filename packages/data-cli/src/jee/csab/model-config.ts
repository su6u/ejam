export const JAM_CSAB_V3 = "jam-csab-v3";

/**
 * @deprecated replaced by jam-csab-v3. retained for baseline comparison
 */
export const JAM_CSAB_V2 = "jam-csab-v2";

/** active csab algorithm id for index build and backtest */
export const JAM_CSAB = JAM_CSAB_V3;

export const CSAB_TUNED = {
  windowSize: 2 as const,
  yearWeights: [0.7, 0.3, 0, 0, 0] as const,
  trendCapPct: 0.06,
  trendGapMultiplier: 1.0,
  sigmaFloorPct: 0.03,
  sigmaInflation: 1.5,
  outlierGuardMultiplier: 2.5,
  medianBlend: 0.35,
  sparseYearsThreshold: 3,
};

export const CSAB_V3_TUNED = {
  ...CSAB_TUNED,
  /** weight of josaa-anchored model in hybrid ensemble */
  coupledWeight: 0.7,
  /** weight of historical extrapolation in hybrid ensemble */
  historicalWeight: 0.3,
  /** category-specific shrinkage ratio */
  categoryEbK: {
    OPEN: 0.4,
    "OBC-NCL": 0.62,
    EWS: 0.87,
    SC: 0.94,
    ST: 1.79,
  } as Record<string, number>,
  defaultEbK: 0.8,
  /** legacy empirical bayes shrinkage parameter */
  empiricalBayesK: 2.0,
  /** power-law sigma floor parameters */
  heteroSigmaK: 0.3,
  heteroSigmaGamma: 0.85,
  heteroSigmaMin: 50,
};

export function categoryEbKSql(seatTypeCol: string): string {
  return `CASE ${seatTypeCol}
    WHEN 'OPEN' THEN 0.40
    WHEN 'OBC-NCL' THEN 0.62
    WHEN 'EWS' THEN 0.87
    WHEN 'SC' THEN 0.94
    WHEN 'ST' THEN 1.79
    ELSE 0.80
  END`;
}

export type CsabInstype = "NIT" | "CFI" | "IIIT";

export type CsabInstypeProfile = Partial<
  Record<CsabInstype, { medianBlend?: number; trendCapPct?: number }>
>;

export const CSAB_PROFILE_BEST_SPLIT: CsabInstypeProfile = {
  NIT: { medianBlend: 0.35 },
  CFI: { medianBlend: 0.6 },
  IIIT: { medianBlend: 0.4 },
};

export const CSAB_PROFILE_CAP_CFI10: CsabInstypeProfile = {
  NIT: { medianBlend: 0.35 },
  CFI: { medianBlend: 0.55, trendCapPct: 0.1 },
  IIIT: { medianBlend: 0.45, trendCapPct: 0.06 },
};

export const CSAB_PRODUCTION = {
  ensemble: [
    { label: "best-split", profile: CSAB_PROFILE_BEST_SPLIT, weight: 0.5 },
    { label: "cap-cfi10", profile: CSAB_PROFILE_CAP_CFI10, weight: 0.5 },
  ] as const,
};

function blendedMeanForProfileSql(
  profile: CsabInstypeProfile,
  alias: string,
): string {
  const defaultBlend = CSAB_TUNED.medianBlend;
  const defaultExpr = `(1-${defaultBlend})*${alias}.weighted_mean + ${defaultBlend}*${alias}.median_mean`;
  const cases: string[] = [];
  for (const instype of ["NIT", "CFI", "IIIT"] as const) {
    const blend = profile[instype]?.medianBlend;
    if (blend === undefined) continue;
    cases.push(
      `WHEN '${instype}' THEN (1-${blend})*${alias}.weighted_mean + ${blend}*${alias}.median_mean`,
    );
  }
  if (cases.length === 0) return defaultExpr;
  return `CASE ${alias}.instype ${cases.join(" ")} ELSE ${defaultExpr} END`;
}

function trendDeltaForProfileSql(
  profile: CsabInstypeProfile,
  predictionYear: number,
  alias: string,
): string {
  const { trendCapPct, trendGapMultiplier } = CSAB_TUNED;
  const defaultTrend = `GREATEST(LEAST(COALESCE(${alias}.trend_slope,0), ${alias}.weighted_mean*${trendCapPct}), -${alias}.weighted_mean*${trendCapPct}) * ${trendGapMultiplier} * (${predictionYear} - ${alias}.last_data_year)`;
  const cases: string[] = [];
  for (const instype of ["NIT", "CFI", "IIIT"] as const) {
    const cap = profile[instype]?.trendCapPct;
    if (cap === undefined) continue;
    cases.push(
      `WHEN '${instype}' THEN GREATEST(LEAST(COALESCE(${alias}.trend_slope,0), ${alias}.weighted_mean*${cap}), -${alias}.weighted_mean*${cap}) * ${trendGapMultiplier} * (${predictionYear} - ${alias}.last_data_year)`,
    );
  }
  if (cases.length === 0) return defaultTrend;
  return `CASE ${alias}.instype ${cases.join(" ")} ELSE ${defaultTrend} END`;
}

export function csabPredictedRankForProfileSql(
  profile: CsabInstypeProfile,
  predictionYear: number,
  alias = "s",
): string {
  const mean = blendedMeanForProfileSql(profile, alias);
  const trend = trendDeltaForProfileSql(profile, predictionYear, alias);
  return `ROUND(${mean} + ${trend})`;
}

export function csabEnsemblePredictedRankSql(
  predictionYear: number,
  alias = "s",
): string {
  const members = CSAB_PRODUCTION.ensemble;
  const totalWeight = members.reduce((sum, member) => sum + member.weight, 0);
  const weighted = members.map(
    (member) =>
      `(${csabPredictedRankForProfileSql(member.profile, predictionYear, alias)}) * ${member.weight}`,
  );
  return `ROUND((${weighted.join(" + ")}) / ${totalWeight}.0)`;
}
