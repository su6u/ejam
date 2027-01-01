#!/usr/bin/env tsx
/**
 * builds csab predictor index using josaa anchor and csab trends
 **/

import { execSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  resolveManifestVersionForBuild,
  writeIndexLineageSidecar,
} from "../../lib/index-lineage.js";
import { REPO_ROOT as ROOT } from "../../repo-root.js";
import {
  CSAB_TUNED,
  CSAB_V3_TUNED,
  categoryEbKSql,
  csabEnsemblePredictedRankSql,
  JAM_CSAB_V3,
} from "./model-config.js";

const CSAB_CUTOFFS = path.join(
  ROOT,
  "data",
  "datasets",
  "engineering",
  "jee",
  "csab",
  "cutoffs",
);
const JOSAA_CUTOFFS = path.join(
  ROOT,
  "data",
  "datasets",
  "engineering",
  "jee",
  "josaa",
  "cutoffs",
);
const OUTPUT_DIR = path.join(
  ROOT,
  "data",
  "tools",
  "college-predictor",
  "csab",
);
const OUTPUT_FILE = path.join(OUTPUT_DIR, "predictor-index.parquet");

function resolvePredictionYear(): number {
  const raw = process.env.EJAM_PREDICTION_YEAR;
  if (!raw) return new Date().getFullYear();
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 2000 || parsed > 2100) {
    throw new Error(`EJAM_PREDICTION_YEAR must be a 4-digit year, got: ${raw}`);
  }
  return parsed;
}

function findAllCutoffParquets(baseDir: string): string[] {
  const files: string[] = [];
  if (!fs.existsSync(baseDir)) return files;
  const years = fs.readdirSync(baseDir).filter((d) => d.startsWith("year="));
  for (const yearDir of years) {
    const rounds = fs
      .readdirSync(path.join(baseDir, yearDir))
      .filter((d) => d.startsWith("round="));
    for (const roundDir of rounds) {
      const parquetPath = path.join(
        baseDir,
        yearDir,
        roundDir,
        "cutoffs.parquet",
      );
      if (fs.existsSync(parquetPath)) files.push(parquetPath);
    }
  }
  return files;
}

function buildSQL(
  csabParquets: string[],
  josaaParquets: string[],
  predictionYear: number,
): string {
  const csabUnion = csabParquets
    .map((f) => `SELECT * FROM read_parquet('${f}')`)
    .join("\nUNION ALL\n");

  const josaaUnion = josaaParquets
    .map((f) => `SELECT * FROM read_parquet('${f}')`)
    .join("\nUNION ALL\n");

  const [w1, w2] = CSAB_TUNED.yearWeights;
  const og = CSAB_TUNED.outlierGuardMultiplier;
  const windowSize = CSAB_TUNED.windowSize;
  const predictedRankHist = csabEnsemblePredictedRankSql(predictionYear, "s");

  return `
CREATE TEMP TABLE raw_cutoffs AS
${csabUnion};

CREATE TEMP TABLE raw_josaa AS
SELECT * FROM (
${josaaUnion}
) WHERE instype != 'IIT';

-- normalize rounds and instype for CSAB
CREATE TEMP TABLE normalized AS
SELECT
  institute_id, program_id, seat_type, quota, gender,
  CASE WHEN instype = '3IT' THEN 'IIIT' ELSE instype END AS instype,
  degree, duration_years,
  year,
  LEAST(round, 6) AS round,
  closing_rank
FROM raw_cutoffs;

-- deduped max closing rank per program/year/round
CREATE TEMP TABLE deduped AS
SELECT
  institute_id, program_id, seat_type, quota, gender,
  instype, degree, duration_years,
  year, round,
  MAX(closing_rank) AS closing_rank
FROM normalized
GROUP BY institute_id, program_id, seat_type, quota, gender,
         instype, degree, duration_years, year, round;

-- last-round closing rank per year for CSAB
CREATE TEMP TABLE last_round AS
WITH ranked AS (
  SELECT *,
    ROW_NUMBER() OVER (
      PARTITION BY institute_id, program_id, seat_type, quota, gender, year
      ORDER BY round DESC
    ) AS rn
  FROM deduped
)
SELECT * FROM ranked WHERE rn = 1;

-- 2-year window for CSAB
CREATE TEMP TABLE year_weights AS
WITH windowed AS (
  SELECT
    institute_id, program_id, seat_type, quota, gender, year, closing_rank,
    ROW_NUMBER() OVER (
      PARTITION BY institute_id, program_id, seat_type, quota, gender
      ORDER BY year DESC
    ) AS yr
  FROM last_round
  QUALIFY yr <= ${windowSize}
),
group_std AS (
  SELECT
    institute_id, program_id, seat_type, quota, gender,
    STDDEV_POP(closing_rank) AS inter_year_std
  FROM windowed
  GROUP BY institute_id, program_id, seat_type, quota, gender
),
median_others AS (
  SELECT
    a.institute_id, a.program_id, a.seat_type, a.quota, a.gender, a.year,
    MEDIAN(b.closing_rank) AS med_others
  FROM windowed a
  JOIN windowed b
    ON a.institute_id = b.institute_id
    AND a.program_id = b.program_id
    AND a.seat_type = b.seat_type
    AND a.quota = b.quota
    AND a.gender = b.gender
    AND a.year != b.year
  GROUP BY a.institute_id, a.program_id, a.seat_type, a.quota, a.gender, a.year
)
SELECT
  w.institute_id, w.program_id, w.seat_type, w.quota, w.gender,
  w.year, w.yr,
  CASE
    WHEN gs.inter_year_std IS NOT NULL
      AND gs.inter_year_std > 0
      AND mo.med_others IS NOT NULL
      AND ABS(w.closing_rank - mo.med_others) > ${og} * gs.inter_year_std
    THEN 0.01
    ELSE CASE w.yr WHEN 1 THEN ${w1} WHEN 2 THEN ${w2} ELSE 0.05 END
  END AS w
FROM windowed w
LEFT JOIN group_std gs USING (institute_id, program_id, seat_type, quota, gender)
LEFT JOIN median_others mo USING (institute_id, program_id, seat_type, quota, gender, year);

-- round stats for CSAB
CREATE TEMP TABLE round_stats AS
SELECT
  d.institute_id, d.program_id, d.seat_type, d.quota, d.gender,
  d.round,
  ROUND(SUM(d.closing_rank * yw.w) / SUM(yw.w))::INTEGER AS round_weighted_mean
FROM deduped d
JOIN year_weights yw
  ON d.institute_id = yw.institute_id
  AND d.program_id = yw.program_id
  AND d.seat_type = yw.seat_type
  AND d.quota = yw.quota
  AND d.gender = yw.gender
  AND d.year = yw.year
GROUP BY d.institute_id, d.program_id, d.seat_type, d.quota, d.gender, d.round;

CREATE TEMP TABLE round_pivot AS
SELECT
  institute_id, program_id, seat_type, quota, gender,
  MAX(CASE WHEN round = 1 THEN round_weighted_mean END) AS round1_mean,
  MAX(CASE WHEN round = 2 THEN round_weighted_mean END) AS round2_mean,
  MAX(CASE WHEN round = 3 THEN round_weighted_mean END) AS round3_mean,
  MAX(CASE WHEN round = 4 THEN round_weighted_mean END) AS round4_mean,
  MAX(CASE WHEN round = 5 THEN round_weighted_mean END) AS round5_mean,
  MAX(CASE WHEN round = 6 THEN round_weighted_mean END) AS round6_mean
FROM round_stats
GROUP BY institute_id, program_id, seat_type, quota, gender;

CREATE TEMP TABLE fill_rounds AS
WITH last_rounds AS (
  SELECT
    institute_id, program_id, seat_type, quota, gender, year,
    MAX(round) AS last_round
  FROM deduped
  GROUP BY institute_id, program_id, seat_type, quota, gender, year
)
SELECT
  lr.institute_id, lr.program_id, lr.seat_type, lr.quota, lr.gender,
  ROUND(SUM(lr.last_round * yw.w) / SUM(yw.w))::INTEGER AS fill_round
FROM last_rounds lr
JOIN year_weights yw
  ON lr.institute_id = yw.institute_id
  AND lr.program_id = yw.program_id
  AND lr.seat_type = yw.seat_type
  AND lr.quota = yw.quota
  AND lr.gender = yw.gender
  AND lr.year = yw.year
GROUP BY lr.institute_id, lr.program_id, lr.seat_type, lr.quota, lr.gender;

CREATE TEMP TABLE weighted AS
SELECT
  lr.institute_id, lr.program_id, lr.seat_type, lr.quota, lr.gender,
  lr.instype, lr.degree, lr.duration_years,
  lr.year, lr.closing_rank,
  yw.w, yw.yr
FROM last_round lr
JOIN year_weights yw
  ON lr.institute_id = yw.institute_id
  AND lr.program_id = yw.program_id
  AND lr.seat_type = yw.seat_type
  AND lr.quota = yw.quota
  AND lr.gender = yw.gender
  AND lr.year = yw.year;

CREATE TEMP TABLE wmean AS
SELECT
  institute_id, program_id, seat_type, quota, gender,
  SUM(closing_rank * w) / SUM(w) AS wm,
  MEDIAN(closing_rank) AS mm
FROM weighted
GROUP BY institute_id, program_id, seat_type, quota, gender;

CREATE TEMP TABLE csab_stats AS
SELECT
  d.institute_id, d.program_id, d.seat_type, d.quota, d.gender,
  ANY_VALUE(d.instype) AS instype,
  ANY_VALUE(d.degree) AS degree,
  ANY_VALUE(d.duration_years) AS duration_years,
  ROUND(ANY_VALUE(m.wm))::INTEGER AS weighted_mean,
  ROUND(ANY_VALUE(m.mm))::INTEGER AS median_mean,
  ROUND(SQRT(SUM(d.w * POWER(d.closing_rank - m.wm, 2)) / SUM(d.w)))::INTEGER AS weighted_std,
  CASE
    WHEN (SUM(d.w * d.year * d.year) - POWER(SUM(d.w * d.year), 2) / SUM(d.w)) = 0 THEN 0
    ELSE ROUND(
      (SUM(d.w * d.year * d.closing_rank) - SUM(d.w * d.year) * SUM(d.w * d.closing_rank) / SUM(d.w))
      / (SUM(d.w * d.year * d.year) - POWER(SUM(d.w * d.year), 2) / SUM(d.w))
    )::INTEGER
  END AS trend_slope,
  COUNT(*)::INTEGER AS years_of_data,
  MAX(d.year)::INTEGER AS last_data_year,
  MIN(d.closing_rank)::INTEGER AS min_closing_rank,
  MAX(d.closing_rank)::INTEGER AS max_closing_rank,
  ANY_VALUE(rp.round1_mean) AS round1_mean,
  ANY_VALUE(rp.round2_mean) AS round2_mean,
  ANY_VALUE(rp.round3_mean) AS round3_mean,
  ANY_VALUE(rp.round4_mean) AS round4_mean,
  ANY_VALUE(rp.round5_mean) AS round5_mean,
  ANY_VALUE(rp.round6_mean) AS round6_mean,
  COALESCE(ANY_VALUE(fr.fill_round), 2)::INTEGER AS fill_round
FROM weighted d
JOIN wmean m
  ON d.institute_id = m.institute_id
  AND d.program_id = m.program_id
  AND d.seat_type = m.seat_type
  AND d.quota = m.quota
  AND d.gender = m.gender
LEFT JOIN round_pivot rp
  ON d.institute_id = rp.institute_id
  AND d.program_id = rp.program_id
  AND d.seat_type = rp.seat_type
  AND d.quota = rp.quota
  AND d.gender = rp.gender
LEFT JOIN fill_rounds fr
  ON d.institute_id = fr.institute_id
  AND d.program_id = fr.program_id
  AND d.seat_type = fr.seat_type
  AND d.quota = fr.quota
  AND d.gender = fr.gender
GROUP BY d.institute_id, d.program_id, d.seat_type, d.quota, d.gender;

-- =========================================================================
-- CROSS-SYSTEM COUPLING WITH JOSAA (jam-csab-v3 Coupled Hybrid Engine)
-- =========================================================================

-- Final-round JoSAA closing ranks
CREATE TEMP TABLE josaa_final AS
WITH max_r AS (
  SELECT year, institute_id, program_id, seat_type, quota, gender, MAX(round) as mr
  FROM raw_josaa
  GROUP BY year, institute_id, program_id, seat_type, quota, gender
)
SELECT j.year, j.institute_id, j.program_id, j.seat_type, j.quota, j.gender,
  CASE WHEN j.instype = '3IT' THEN 'IIIT' ELSE j.instype END AS instype,
  MAX(j.closing_rank) as josaa_final_cr,
  ANY_VALUE(j.degree) as degree,
  ANY_VALUE(j.duration_years) as duration_years
FROM raw_josaa j
JOIN max_r m ON j.year = m.year AND j.institute_id = m.institute_id AND j.program_id = m.program_id
  AND j.seat_type = m.seat_type AND j.quota = m.quota AND j.gender = m.gender AND j.round = m.mr
GROUP BY j.year, j.institute_id, j.program_id, j.seat_type, j.quota, j.gender, j.instype;

-- Classify programs into branch desirability clusters
CREATE TEMP TABLE josaa_classified AS
SELECT *,
  CASE
    WHEN program_id IN (
      'computer-science', 'computer-engineering', 'information-technology',
      'artificial-intelligence', 'artificial-intelligence-data-science',
      'artificial-intelligence-and-machine-learning', 'data-science',
      'mathematics-computing', 'computer-science-and-engineering-data-science',
      'computer-science-and-engineering-artificial-intelligence', 'cse-data-science-analytics',
      'information-technology-business'
    ) THEN 'CSE_TECH'
    WHEN program_id IN (
      'mechanical', 'civil', 'chemical', 'metallurgical-materials',
      'mining-engineering', 'production-industrial', 'biotechnology',
      'industrial-and-production-engineering', 'materials-science-engineering',
      'textile-technology', 'ceramic-engineering', 'bio-engineering',
      'mechatronics-engineering'
    ) THEN 'CORE'
    WHEN program_id IN (
      'electronics-communication', 'electrical', 'electrical-and-electronics-engineering',
      'electronics-instrumentation', 'instrumentation-control'
    ) THEN 'ECE_EE'
    ELSE 'OTHER'
  END as branch_group
FROM josaa_final;

-- Historical CSAB-to-JoSAA expansion ratio R across overlapping years
CREATE TEMP TABLE coupled_hist AS
SELECT
  c.year, c.institute_id, c.program_id, c.seat_type, c.quota, c.gender, c.instype,
  j.branch_group,
  c.closing_rank as csab_cr,
  j.josaa_final_cr,
  c.closing_rank::DOUBLE / j.josaa_final_cr::DOUBLE as r_ratio
FROM last_round c
JOIN josaa_classified j
  ON c.year = j.year AND c.institute_id = j.institute_id AND c.program_id = j.program_id
  AND c.seat_type = j.seat_type AND c.quota = j.quota AND c.gender = j.gender AND c.instype = j.instype;

CREATE TEMP TABLE grp_priors AS
SELECT seat_type, instype, branch_group,
  MEDIAN(r_ratio) as group_med_r,
  COUNT(*) as group_n
FROM coupled_hist GROUP BY seat_type, instype, branch_group;

CREATE TEMP TABLE tier_priors AS
SELECT seat_type, instype,
  MEDIAN(r_ratio) as tier_med_r
FROM coupled_hist GROUP BY seat_type, instype;

CREATE TEMP TABLE cat_priors AS
SELECT seat_type,
  MEDIAN(r_ratio) as cat_med_r
FROM coupled_hist GROUP BY seat_type;

CREATE TEMP TABLE seat_priors AS
SELECT institute_id, program_id, seat_type, quota, gender,
  MEDIAN(r_ratio) as seat_med_r,
  COUNT(*) as seat_n
FROM coupled_hist GROUP BY institute_id, program_id, seat_type, quota, gender;

-- Latest JoSAA final cutoff anchor
CREATE TEMP TABLE latest_josaa AS
WITH max_year AS (
  SELECT institute_id, program_id, seat_type, quota, gender, MAX(year) as my
  FROM josaa_classified GROUP BY institute_id, program_id, seat_type, quota, gender
)
SELECT j.*
FROM josaa_classified j
JOIN max_year m ON j.year = m.my AND j.institute_id = m.institute_id AND j.program_id = m.program_id
  AND j.seat_type = m.seat_type AND j.quota = m.quota AND j.gender = m.gender;

-- Coupled predicted rank using Empirical Bayes shrunk expansion multiplier
CREATE TEMP TABLE coupled_pred AS
SELECT
  j.institute_id, j.program_id, j.seat_type, j.quota, j.gender,
  j.instype, j.degree, j.duration_years,
  j.year as josaa_anchor_year,
  j.josaa_final_cr,
  ROUND(j.josaa_final_cr * (
    CASE
      WHEN s.seat_n IS NOT NULL AND s.seat_n >= 1 THEN
        (s.seat_n * s.seat_med_r + (${categoryEbKSql("j.seat_type")}) * COALESCE(g.group_med_r, t.tier_med_r, c.cat_med_r, 1.25)) / (s.seat_n + (${categoryEbKSql("j.seat_type")}))
      ELSE
        COALESCE(g.group_med_r, t.tier_med_r, c.cat_med_r, 1.25)
    END
  ))::INTEGER as coupled_predicted_rank
FROM latest_josaa j
LEFT JOIN seat_priors s ON j.institute_id = s.institute_id AND j.program_id = s.program_id AND j.seat_type = s.seat_type AND j.quota = s.quota AND j.gender = s.gender
LEFT JOIN grp_priors g ON j.seat_type = g.seat_type AND j.instype = g.instype AND j.branch_group = g.branch_group
LEFT JOIN tier_priors t ON j.seat_type = t.seat_type AND j.instype = t.instype
LEFT JOIN cat_priors c ON j.seat_type = c.seat_type;

-- Historical CSAB extrapolation
CREATE TEMP TABLE hist_pred AS
SELECT
  s.*,
  ${predictedRankHist}::INTEGER as hist_predicted_rank
FROM csab_stats s;

-- Merged hybrid index combining Coupled Engine (70%) + Historical Extrapolation (30%)
CREATE TEMP TABLE merged_index AS
SELECT
  COALESCE(s.institute_id, cp.institute_id) as institute_id,
  COALESCE(s.program_id, cp.program_id) as program_id,
  COALESCE(s.seat_type, cp.seat_type) as seat_type,
  COALESCE(s.quota, cp.quota) as quota,
  COALESCE(s.gender, cp.gender) as gender,
  COALESCE(s.instype, cp.instype) as instype,
  COALESCE(s.degree, cp.degree) as degree,
  COALESCE(s.duration_years, cp.duration_years) as duration_years,
  COALESCE(s.weighted_mean, cp.josaa_final_cr)::INTEGER as weighted_mean,
  COALESCE(s.weighted_std, ROUND(cp.josaa_final_cr * 0.15)::INTEGER)::INTEGER as weighted_std,
  COALESCE(s.trend_slope, 0)::INTEGER as trend_slope,
  CASE
    WHEN cp.coupled_predicted_rank IS NOT NULL AND s.hist_predicted_rank IS NOT NULL
      THEN ROUND(${CSAB_V3_TUNED.coupledWeight} * cp.coupled_predicted_rank + ${CSAB_V3_TUNED.historicalWeight} * s.hist_predicted_rank)::INTEGER
    WHEN cp.coupled_predicted_rank IS NOT NULL
      THEN cp.coupled_predicted_rank::INTEGER
    ELSE s.hist_predicted_rank::INTEGER
  END as predicted_closing_rank,
  CASE
    WHEN s.years_of_data >= 3 THEN 'sufficient'
    WHEN s.years_of_data = 2 THEN 'inferred'
    ELSE 'pooled'
  END as data_quality,
  COALESCE(s.years_of_data, 1)::INTEGER as years_of_data,
  COALESCE(s.last_data_year, cp.josaa_anchor_year)::INTEGER as last_data_year,
  COALESCE(s.min_closing_rank, cp.josaa_final_cr)::INTEGER as min_closing_rank,
  COALESCE(s.max_closing_rank, cp.coupled_predicted_rank)::INTEGER as max_closing_rank,
  s.round1_mean,
  s.round2_mean,
  s.round3_mean,
  s.round4_mean,
  s.round5_mean,
  s.round6_mean,
  COALESCE(s.fill_round, 2)::INTEGER as fill_round
FROM hist_pred s
FULL OUTER JOIN coupled_pred cp
  ON s.institute_id = cp.institute_id AND s.program_id = cp.program_id AND s.seat_type = cp.seat_type
  AND s.quota = cp.quota AND s.gender = cp.gender;

-- Final output index (jam-csab-v3) with heteroscedastic sigma floor
COPY (
  SELECT
    institute_id, program_id, seat_type, quota, gender,
    instype, degree, duration_years,
    weighted_mean,
    weighted_std,
    trend_slope,
    GREATEST(${CSAB_V3_TUNED.heteroSigmaMin}, ROUND(${CSAB_V3_TUNED.heteroSigmaK} * POWER(predicted_closing_rank, ${CSAB_V3_TUNED.heteroSigmaGamma})))::INTEGER AS sigma_base,
    CASE
      WHEN years_of_data < ${CSAB_V3_TUNED.sparseYearsThreshold}
        THEN ROUND(GREATEST(${CSAB_V3_TUNED.heteroSigmaMin}, ROUND(${CSAB_V3_TUNED.heteroSigmaK} * POWER(predicted_closing_rank, ${CSAB_V3_TUNED.heteroSigmaGamma}))) * ${CSAB_V3_TUNED.sigmaInflation})::INTEGER
      ELSE GREATEST(${CSAB_V3_TUNED.heteroSigmaMin}, ROUND(${CSAB_V3_TUNED.heteroSigmaK} * POWER(predicted_closing_rank, ${CSAB_V3_TUNED.heteroSigmaGamma})))::INTEGER
    END AS sigma_effective,
    predicted_closing_rank,
    data_quality,
    years_of_data,
    last_data_year,
    min_closing_rank,
    max_closing_rank,
    round1_mean,
    round2_mean,
    round3_mean,
    round4_mean,
    round5_mean,
    round6_mean,
    fill_round
  FROM merged_index
  WHERE predicted_closing_rank IS NOT NULL AND predicted_closing_rank > 0
  ORDER BY instype, institute_id, program_id, seat_type, quota, gender
) TO '${OUTPUT_FILE}' (FORMAT PARQUET, COMPRESSION ZSTD);
`;
}

async function main(): Promise<void> {
  const predictionYear = resolvePredictionYear();
  console.log("Building CSAB predictor index (jam-csab-v3)...");
  console.log(`algorithm=${JAM_CSAB_V3}  prediction_year=${predictionYear}`);

  const csabParquets = findAllCutoffParquets(CSAB_CUTOFFS);
  const josaaParquets = findAllCutoffParquets(JOSAA_CUTOFFS);
  console.log(
    `Found ${csabParquets.length} CSAB cutoff parquets and ${josaaParquets.length} JoSAA cutoff parquets`,
  );

  if (csabParquets.length === 0) {
    console.error("No CSAB cutoff parquet files found");
    process.exit(1);
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const sql = buildSQL(csabParquets, josaaParquets, predictionYear);
  const sqlFile = path.join(OUTPUT_DIR, "_build_csab_index.sql");
  fs.writeFileSync(sqlFile, sql, "utf-8");

  console.log("Running DuckDB...");
  try {
    execSync(`duckdb < "${sqlFile}"`, { cwd: ROOT, stdio: "inherit" });
  } catch (err) {
    console.error("DuckDB build failed:", err);
    process.exit(1);
  }

  if (fs.existsSync(OUTPUT_FILE)) {
    const stat = fs.statSync(OUTPUT_FILE);
    const manifestVersion = await resolveManifestVersionForBuild();
    const sidecar = writeIndexLineageSidecar({
      indexParquetPath: OUTPUT_FILE,
      indexDataset: "predictor_index",
      sourceCutoffPaths: [...csabParquets, ...josaaParquets],
      manifestVersion,
    });
    console.log(
      `Index built: ${OUTPUT_FILE} (${(stat.size / 1024).toFixed(1)} KB)`,
    );
    console.log(
      `Lineage sidecar: ${sidecar} (${csabParquets.length + josaaParquets.length} cutoffs consumed)`,
    );
  } else {
    console.error("Output file not created");
    process.exit(1);
  }

  fs.unlinkSync(sqlFile);
  console.log("Done");
}

main();
